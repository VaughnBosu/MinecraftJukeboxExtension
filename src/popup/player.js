// The playback controls, queue and disc buttons. Each action is sent to the
// background, and the view redraws from the state it broadcasts.
(() => {
    const shared = globalThis.MinecraftJukeboxShared;
    const catalog = globalThis.MinecraftJukeboxCatalog;
    const assets = globalThis.MinecraftJukeboxAssets;

    const SEEK_STEP_SECONDS = 10;

    const nowPlayingLabel = document.getElementById('now-playing');
    const playPauseBtn = document.getElementById('play-pause-btn');
    const rewindBtn = document.getElementById('rewind-btn');
    const forwardBtn = document.getElementById('forward-btn');
    const skipPrevBtn = document.getElementById('skip-prev-btn');
    const skipNextBtn = document.getElementById('skip-next-btn');
    const clearQueueBtn = document.getElementById('clear-queue-btn');
    const progressBar = document.getElementById('progress-bar');
    const currentTimeLabel = document.getElementById('current-time');
    const durationLabel = document.getElementById('duration-time');
    const queueList = document.getElementById('queue-list');
    const volumeSlider = document.getElementById('volume-slider');
    const volumeIcon = document.querySelector('.volume-icon');

    // The background owns playback. Every open popup and player window shows
    // the same state, which it broadcasts after each change.
    const state = {
        hasTrack: false,
        queue: [],
        history: [],
        isSeeking: false,
        volume: 1,
        unmutedVolume: 1
    };

    function formatTime(seconds) {
        const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
        return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    }

    function setNowPlaying(discId) {
        nowPlayingLabel.textContent = discId ? `Now Playing: ${discId}` : 'Now Playing:';
    }

    function updateControls() {
        for (const button of [playPauseBtn, rewindBtn, forwardBtn]) {
            button.disabled = !state.hasTrack;
        }
        progressBar.disabled = !state.hasTrack || Number(progressBar.max) === 0;
        skipPrevBtn.disabled = !state.history.length;
        skipNextBtn.disabled = !state.queue.length;
        clearQueueBtn.disabled = !state.queue.length;
    }

    // Progress comes from the offscreen player while audio loads and plays,
    // and from the background with each state update. A duration of 0 means
    // the current source has not loaded yet.
    function applyProgress({ currentTime = 0, duration = 0, isPlaying = false, discId } = {}) {
        if (discId) setNowPlaying(discId);

        const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
        progressBar.max = total;
        durationLabel.textContent = formatTime(total);
        if (!state.isSeeking) {
            const time = Number.isFinite(currentTime) ? (total ? Math.min(currentTime, total) : currentTime) : 0;
            progressBar.value = time;
            currentTimeLabel.textContent = formatTime(time);
        }

        playPauseBtn.textContent = isPlaying ? 'Pause' : 'Play';
        updateControls();
    }

    function renderQueue() {
        const items = state.queue.map((item, index) => {
            const listItem = document.createElement('li');
            listItem.className = 'queue-item';

            const title = document.createElement('span');
            title.className = 'queue-item-title';
            title.textContent = item.discId;

            const controls = document.createElement('div');
            controls.className = 'queue-item-controls';
            for (const [className, glyph, action, disabled] of [
                ['queue-move-up', '⬆', 'Move up', index === 0],
                ['queue-move-down', '⬇', 'Move down', index === state.queue.length - 1],
                ['queue-remove', '✖', 'Remove', false]
            ]) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = className;
                button.dataset.index = String(index);
                button.textContent = glyph;
                button.setAttribute('aria-label', `${action} ${item.discId}`);
                button.disabled = disabled;
                controls.appendChild(button);
            }

            listItem.append(title, controls);
            return listItem;
        });

        if (!items.length) {
            const emptyItem = document.createElement('li');
            emptyItem.className = 'empty-queue';
            emptyItem.textContent = 'Queue is empty';
            items.push(emptyItem);
        }
        queueList.replaceChildren(...items);
    }

    function applyVolume(volume, { send = false } = {}) {
        state.volume = volume;
        if (volume > 0) state.unmutedVolume = volume;
        volumeSlider.value = String(Math.round(volume * 100));

        const muted = volume === 0;
        volumeIcon.classList.toggle('muted', muted);
        volumeIcon.setAttribute('aria-pressed', String(muted));
        volumeIcon.title = muted ? 'Unmute' : 'Mute';

        if (send) shared.sendMessageSafe({ type: 'setVolume', volume });
    }

    function applyState({ currentTrack = null, queue = [], history = [], progress, volume } = {}) {
        state.queue = Array.isArray(queue) ? queue : [];
        state.history = Array.isArray(history) ? history : [];
        state.hasTrack = Boolean(currentTrack?.discId);
        setNowPlaying(currentTrack?.discId);
        renderQueue();
        applyProgress(progress);
        if (typeof volume === 'number') applyVolume(volume);
    }

    function control(command, value) {
        if (state.hasTrack) shared.sendMessageSafe({ type: 'control', command, value });
    }

    // Plays a track now, or adds it to the end of the queue. Starting a track
    // clears any earlier status message.
    function sendTrack({ discId, assetKey, objectUrl, streamFallbacks }, queueOnly) {
        if (!queueOnly) assets.setAssetsStatus('');
        chrome.runtime.sendMessage({
            type: queueOnly ? 'queueDisc' : 'playDisc',
            discId,
            assetKey,
            objectUrl,
            streamFallbacks
        }).catch(() => {
            assets.setAssetsStatus('Couldn’t reach the music player. Reopen the extension and try again.', 'error');
        });
    }

    // The jukebox plays a shuffled set of tracks: the first now, the rest queued.
    function playJukebox(queueOnly) {
        const tracks = catalog.buildJukeboxTrackPayloads();
        tracks.forEach((track, index) => sendTrack(track, queueOnly || index > 0));
        shared.track('disc_played', { disc: 'the_jukebox', source: 'stream', queued: queueOnly });
        if (queueOnly) {
            assets.setAssetsStatus(`Queued ${tracks.length} tracks from The Jukebox.`, 'success', { autoClear: true });
        }
    }

    function selectDisc(discId, queueOnly) {
        if (catalog.isJukeboxDisc(discId)) {
            playJukebox(queueOnly);
            return;
        }

        // The background plays a disc's saved upload when it has one, and
        // otherwise its catalog stream sources, in order.
        const assetKey = shared.toAssetKey(discId);
        const [objectUrl, ...streamFallbacks] = catalog.getStreamingSources(assetKey);
        sendTrack({ discId, assetKey, objectUrl, streamFallbacks }, queueOnly);
        const source = assets.hasSavedDisc(assetKey) ? 'local' : 'stream';
        shared.track('disc_played', { disc: discId, source, queued: queueOnly });
    }

    function handleDiscEvent(event, queueOnly) {
        const disc = event.target instanceof Element ? event.target.closest('.disc') : null;
        if (!disc?.dataset.discId) return;
        if (event.type === 'contextmenu') event.preventDefault();
        selectDisc(disc.dataset.discId, queueOnly);
    }

    function handleQueueClick(event) {
        const button = event.target;
        if (!(button instanceof HTMLButtonElement) || button.disabled) return;
        const index = Number(button.dataset.index);

        if (button.classList.contains('queue-remove')) {
            shared.sendMessageSafe({ type: 'removeFromQueue', index });
        } else {
            const offset = button.classList.contains('queue-move-up') ? -1 : 1;
            shared.sendMessageSafe({ type: 'reorderQueue', fromIndex: index, toIndex: index + offset });
        }
    }

    function bindEvents() {
        playPauseBtn.addEventListener('click', () => control('toggle'));
        rewindBtn.addEventListener('click', () => control('seekRelative', -SEEK_STEP_SECONDS));
        forwardBtn.addEventListener('click', () => control('seekRelative', SEEK_STEP_SECONDS));
        skipNextBtn.addEventListener('click', () => shared.sendMessageSafe({ type: 'skipNext' }));
        skipPrevBtn.addEventListener('click', () => shared.sendMessageSafe({ type: 'skipPrevious' }));
        clearQueueBtn.addEventListener('click', () => shared.sendMessageSafe({ type: 'clearQueue' }));
        queueList.addEventListener('click', handleQueueClick);

        // Progress updates leave the thumb alone while the user drags it.
        progressBar.addEventListener('input', () => {
            state.isSeeking = true;
            currentTimeLabel.textContent = formatTime(Number(progressBar.value));
        });
        progressBar.addEventListener('change', () => {
            state.isSeeking = false;
            control('seekTo', Number(progressBar.value));
        });

        volumeSlider.addEventListener('input', () => {
            applyVolume(Number(volumeSlider.value) / 100, { send: true });
        });
        volumeIcon.addEventListener('click', () => {
            applyVolume(state.volume > 0 ? 0 : state.unmutedVolume, { send: true });
        });

        // Space plays or pauses and the left and right arrow keys seek, unless
        // a field, button or link has focus and needs the key itself.
        window.addEventListener('keydown', event => {
            if (event.defaultPrevented) return;
            if (event.target instanceof Element && event.target.closest('input, select, button, a')) return;

            const actions = {
                Space: () => control('toggle'),
                ArrowLeft: () => control('seekRelative', -SEEK_STEP_SECONDS),
                ArrowRight: () => control('seekRelative', SEEK_STEP_SECONDS)
            };
            const action = actions[event.code];
            if (action) {
                event.preventDefault();
                action();
            }
        });

        // Clicking a disc plays it. Right-click, or a click with Shift, Alt or
        // Command held, queues it instead.
        document.addEventListener('click', event => {
            handleDiscEvent(event, event.shiftKey || event.altKey || event.metaKey);
        });
        document.addEventListener('contextmenu', event => handleDiscEvent(event, true));

        chrome.runtime.onMessage.addListener(message => {
            if (message?.type === 'progress') {
                applyProgress(message);
            } else if (message?.type === 'stateUpdate') {
                applyState(message.state);
            }
        });
    }

    function initialize() {
        bindEvents();
        applyState();
        chrome.runtime.sendMessage({ type: 'requestState' }).then(applyState, () => {});
    }

    globalThis.MinecraftJukeboxPlayer = { initialize, sendTrack };
})();
