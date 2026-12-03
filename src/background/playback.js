// The player: the current track, queue and history, and the offscreen
// document that plays the audio. Every change is saved to storage and
// broadcast to open popups and player windows.
(() => {
    const bg = globalThis.MinecraftJukeboxBackground;
    const {
        sanitizeTrack,
        sanitizeTrackList,
        clampVolume,
        isRemoteSource,
        sourceHost,
        sendMessageSafe,
        toAssetKey,
        // Aliased because `track` in this file means the track being played.
        track: trackEvent
    } = globalThis.MinecraftJukeboxShared;

    const MAX_CONSECUTIVE_ERRORS = 3;
    const ERROR_ADVANCE_DELAY_MS = 500;
    const MAX_HISTORY = 100;

    const resetProgress = () => ({ currentTime: 0, duration: 0, isPlaying: false });

    const state = {
        currentTrack: null,
        queue: [],
        history: [],
        progress: resetProgress()
    };
    let volumeLevel = 1;
    // Whether the offscreen player has the current track loaded.
    let hasActiveAudioSession = false;
    // Tracks that failed in a row. A track counts once, however many of its
    // sources failed.
    let consecutiveErrors = 0;
    // The current track's sources, which one is playing (1 = its first), and
    // the host of the first source that failed, until a later source plays.
    let currentSources = [];
    let currentAttempt = 1;
    let failedHost = null;
    let creatingOffscreen = null;

    async function loadState() {
        try {
            const stored = await chrome.storage.local.get(['playbackState', 'volumeLevel']);
            const { currentTrack, queue, history } = stored.playbackState || {};
            state.currentTrack = sanitizeTrack(currentTrack);
            state.queue = sanitizeTrackList(queue);
            state.history = sanitizeTrackList(history).slice(-MAX_HISTORY);
            volumeLevel = clampVolume(stored.volumeLevel);
        } catch (error) {
            // Start with an empty player if storage can't be read.
        }
    }

    async function createOffscreen() {
        if (!creatingOffscreen) {
            creatingOffscreen = (async () => {
                if (await chrome.offscreen.hasDocument()) return;
                await chrome.offscreen.createDocument({
                    url: 'src/offscreen/offscreen.html',
                    reasons: ['AUDIO_PLAYBACK'],
                    justification: 'Used to continue playing music after popup is closed.'
                });
            })().finally(() => {
                creatingOffscreen = null;
            });
        }
        await creatingOffscreen;
    }

    function getStateSnapshot() {
        return { ...state, volume: volumeLevel };
    }

    function broadcastState() {
        sendMessageSafe({ type: 'stateUpdate', state: getStateSnapshot() });
    }

    async function commitState() {
        const { currentTrack, queue, history } = state;
        await chrome.storage.local.set({ playbackState: { currentTrack, queue, history } }).catch(() => {});
        broadcastState();
    }

    // Shown in the popup's status line.
    function notifyStatus(message, level) {
        sendMessageSafe({ type: 'minecraftAssetsStatus', message, level });
    }

    function pushHistory(track) {
        state.history.push(track);
        if (state.history.length > MAX_HISTORY) state.history.shift();
    }

    function isCurrent(discId) {
        return Boolean(state.currentTrack) && discId === state.currentTrack.discId;
    }

    // Where a track can play from, in the order they are tried: its saved
    // upload, then its objectUrl, then its stream fallbacks.
    function getSources(track) {
        const sources = [];
        if (bg.savedDiscs.has(track.assetKey)) sources.push({ cacheKey: track.assetKey });
        if (track.objectUrl) sources.push({ source: track.objectUrl });
        for (const source of track.streamFallbacks || []) sources.push({ source });
        return sources;
    }

    // Makes a track the current one and plays its first source, from
    // `startTime` seconds in. Returns false, and reports the failure, when the
    // track has no source.
    async function playTrack(requested, { pushCurrentToHistory = true, startTime = 0 } = {}) {
        const track = sanitizeTrack(requested);
        if (!track) return false;

        const sources = getSources(track);
        if (!sources.length) {
            console.error(`[MinecraftJukebox] No audio source found for ${track.discId}`);
            trackEvent('playback_failed', { track: track.discId, source: 'local', reason: 'no_audio_source' });
            notifyStatus(`Unable to load audio for ${track.discId}.`, 'error');
            return false;
        }

        if (pushCurrentToHistory && state.currentTrack) pushHistory(state.currentTrack);
        state.currentTrack = track;
        currentSources = sources;
        failedHost = null;
        await playSource(1, startTime);
        return true;
    }

    // Plays source number `attempt` of the current track.
    async function playSource(attempt, startTime = 0) {
        const track = state.currentTrack;
        const from = currentSources[attempt - 1];
        currentAttempt = attempt;
        // Describes the source being played, whatever the request asked for.
        track.isStream = isRemoteSource(from.source);
        state.progress = { ...resetProgress(), currentTime: startTime };
        hasActiveAudioSession = true;

        await createOffscreen();
        await sendMessageSafe({ play: { discId: track.discId, volume: volumeLevel, startTime, ...from } });
        await commitState();
    }

    // Chrome closes the offscreen document after 30 seconds without sound,
    // such as while paused or muted, and its audio with it.
    async function isTrackLoaded() {
        return hasActiveAudioSession && await chrome.offscreen.hasDocument();
    }

    // Plays the current track again from where it stopped.
    function resumeCurrentTrack() {
        return playTrack(state.currentTrack, { pushCurrentToHistory: false, startTime: state.progress.currentTime });
    }

    // Plays the first queued track that has audio. With none left, the
    // player empties; `stop` also halts the offscreen player.
    async function advanceQueue({ stop = false } = {}) {
        while (state.queue.length) {
            if (await playTrack(state.queue.shift())) return;
        }

        if (state.currentTrack) pushHistory(state.currentTrack);
        state.currentTrack = null;
        state.progress = resetProgress();
        hasActiveAudioSession = false;
        if (stop) sendMessageSafe({ stop: true });
        await commitState();
    }

    function trackFromMessage(message) {
        return sanitizeTrack({ ...message, assetKey: toAssetKey(message.assetKey) });
    }

    function isQueueIndex(value) {
        return Number.isInteger(value) && value >= 0 && value < state.queue.length;
    }

    bg.getStateSnapshot = getStateSnapshot;

    bg.handlePlayDisc = async function handlePlayDisc(message) {
        const track = trackFromMessage(message);
        if (track) {
            // Restarting the current disc doesn't add it to the history.
            await playTrack(track, { pushCurrentToHistory: !isCurrent(track.discId) });
        }
    };

    bg.handleQueueDisc = async function handleQueueDisc(message) {
        const track = trackFromMessage(message);
        if (!track) return;
        if (!getSources(track).length) {
            notifyStatus(`Unable to load audio for ${track.discId}.`, 'error');
            return;
        }

        state.queue.push(track);
        if (state.currentTrack) {
            await commitState();
        } else {
            await advanceQueue();
        }
    };

    bg.handleRemoveFromQueue = async function handleRemoveFromQueue({ index }) {
        if (!isQueueIndex(index)) return;
        state.queue.splice(index, 1);
        await commitState();
    };

    bg.handleReorderQueue = async function handleReorderQueue({ fromIndex, toIndex }) {
        if (!isQueueIndex(fromIndex) || !isQueueIndex(toIndex) || fromIndex === toIndex) return;
        state.queue.splice(toIndex, 0, ...state.queue.splice(fromIndex, 1));
        await commitState();
    };

    bg.handleSkipNext = async function handleSkipNext() {
        if (state.currentTrack || state.queue.length) {
            await advanceQueue({ stop: true });
        }
    };

    // The current track goes back to the head of the queue.
    bg.handleSkipPrevious = async function handleSkipPrevious() {
        const previous = state.history.pop();
        if (!previous) return;

        const current = state.currentTrack;
        if (current) state.queue.unshift(current);
        if (await playTrack(previous, { pushCurrentToHistory: false })) return;

        if (current) state.queue.shift();
        state.history.push(previous);
        await commitState();
    };

    bg.handleClearQueue = async function handleClearQueue() {
        if (!state.queue.length) return;
        state.queue = [];
        await commitState();
    };

    bg.handleControl = async function handleControl({ command, value }) {
        if (command === 'toggle') {
            if (!state.currentTrack) return;
            if (await isTrackLoaded()) {
                sendMessageSafe({ toggle: true });
            } else {
                await resumeCurrentTrack();
            }
        } else if (command === 'seekRelative' || command === 'seekTo') {
            sendMessageSafe({ [command]: value });
        }
    };

    bg.handleSetVolume = async function handleSetVolume({ volume }) {
        const level = clampVolume(volume);
        if (level === volumeLevel) return;
        const wasMuted = volumeLevel === 0;
        volumeLevel = level;
        chrome.storage.local.set({ volumeLevel: level }).catch(() => {});
        broadcastState();

        // A track muted for 30 seconds lost its offscreen document.
        if (wasMuted && state.progress.isPlaying && !(await isTrackLoaded())) {
            await resumeCurrentTrack();
        } else {
            sendMessageSafe({ setVolume: level });
        }
    };

    bg.handleProgressUpdate = function handleProgressUpdate({ discId, currentTime = 0, duration = 0, isPlaying = false }) {
        if (!isCurrent(discId)) return;
        state.progress = { currentTime, duration, isPlaying };
        hasActiveAudioSession = true;
        if (!isPlaying || currentTime <= 0) return;

        consecutiveErrors = 0;
        if (failedHost) {
            const url = currentSources[currentAttempt - 1]?.source;
            trackEvent('playback_recovered', {
                track: discId,
                url,
                host: sourceHost(url) || 'unknown',
                attempt: currentAttempt,
                failed_host: failedHost
            });
            failedHost = null;
        }
    };

    function describePlaybackFailure(track, message) {
        const url = currentSources[currentAttempt - 1]?.source;
        const isStream = isRemoteSource(url);
        const properties = {
            track: track.discId,
            source: isStream ? 'stream' : 'local',
            reason: 'audio_error',
            has_fallback: currentSources.length > currentAttempt,
            error_kind: typeof message.errorKind === 'string' ? message.errorKind : 'unknown'
        };
        if (isStream) {
            Object.assign(properties, { url, host: sourceHost(url) || 'unknown', attempt: currentAttempt });
        }
        if (Number.isFinite(message.errorCode)) {
            properties.error_code = message.errorCode;
        }
        if (typeof message.errorName === 'string') {
            properties.error_name = message.errorName;
        }
        if (typeof message.errorMessage === 'string') {
            properties.error_message = message.errorMessage.slice(0, 200);
        }
        return properties;
    }

    // The offscreen player reports a track that ended or failed. A track it
    // stopped on request is already handled by the command that stopped it.
    bg.handlePlaybackStopped = function handlePlaybackStopped(message) {
        if (!isCurrent(message.discId)) return;

        if (message.reason === 'ended') {
            advanceQueue().catch(() => {});
            return;
        }
        if (message.reason !== 'error') return;

        const track = state.currentTrack;
        const failure = describePlaybackFailure(track, message);
        trackEvent('playback_failed', failure);

        if (failure.has_fallback) {
            failedHost = failedHost || failure.host || 'local';
            playSource(currentAttempt + 1).catch(() => {});
            return;
        }

        if (failure.source === 'stream') {
            notifyStatus('Streaming is unavailable right now.', 'warning');
        }

        failedHost = null;
        consecutiveErrors += 1;
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            consecutiveErrors = 0;
            notifyStatus('Multiple tracks failed to play. Check your connection or try local assets.', 'warning');
            state.progress = resetProgress();
            hasActiveAudioSession = false;
            commitState();
            return;
        }

        // A track picked during the delay replaces the failed one, and the
        // queue stays where it is.
        setTimeout(() => {
            if (state.currentTrack === track) advanceQueue().catch(() => {});
        }, ERROR_ADVANCE_DELAY_MS);
    };

    bg.stateReady = loadState();
})();
