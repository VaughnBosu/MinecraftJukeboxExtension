// The offscreen document that plays the audio, so music keeps playing after
// the popup closes. It plays what the background sends and reports progress,
// and each track that ends or fails, back to it.
(() => {
    const { clampVolume, isRemoteSource, readBlobFromCache, sendMessageSafe } = globalThis.MinecraftJukeboxShared;

    const PROGRESS_THROTTLE_MS = 1000;
    // A stream that can't start playing within this much time unpaused counts
    // as failed, so the background moves on to the track's next source.
    const STREAM_LOAD_TIMEOUT_MS = 15000;
    const MEDIA_ERROR_NAMES = {
        1: 'MEDIA_ERR_ABORTED',
        2: 'MEDIA_ERR_NETWORK',
        3: 'MEDIA_ERR_DECODE',
        4: 'MEDIA_ERR_SRC_NOT_SUPPORTED'
    };

    let currentAudio = null;
    let currentDiscId = null;
    let currentVolume = 1;
    let currentBlobUrl = null;
    let lastProgressSentAt = 0;
    let latestPlayRequest = 0;

    function getDuration(audio) {
        const duration = audio?.duration;
        return Number.isFinite(duration) && duration > 0 ? duration : 0;
    }

    function sendProgressUpdate() {
        lastProgressSentAt = Date.now();
        sendMessageSafe({
            type: 'progress',
            currentTime: currentAudio ? currentAudio.currentTime : 0,
            duration: getDuration(currentAudio),
            isPlaying: Boolean(currentAudio && !currentAudio.paused),
            discId: currentDiscId || undefined
        });
    }

    function throttledProgressUpdate() {
        if (Date.now() - lastProgressSentAt >= PROGRESS_THROTTLE_MS) {
            sendProgressUpdate();
        }
    }

    function notifyTrackStopped(reason, details = {}) {
        sendMessageSafe({ type: 'playbackStopped', reason, discId: currentDiscId, ...details });
        currentDiscId = null;
    }

    function describeFailure(audio, kind, error) {
        const mediaError = audio?.error;
        const details = { errorKind: kind };
        if (mediaError) {
            details.errorCode = mediaError.code;
            details.errorName = MEDIA_ERROR_NAMES[mediaError.code];
        }
        if (error instanceof Error) {
            details.errorName = error.name;
        }

        const message = mediaError?.message || (error instanceof Error ? error.message : '');
        if (message) {
            details.errorMessage = message;
        }
        return details;
    }

    // Stops the current element for good. Dropping its source also ends any
    // download in progress, so a slow stream can't start playing later over
    // whatever plays next. Events from a released element are ignored.
    function releaseAudio() {
        const audio = currentAudio;
        currentAudio = null;
        if (audio) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
        }
        if (currentBlobUrl) {
            URL.revokeObjectURL(currentBlobUrl);
            currentBlobUrl = null;
        }
    }

    function failPlayback(audio, kind, error = null) {
        if (audio !== currentAudio) {
            return;
        }

        // Read the error before releasing: load() clears audio.error.
        const details = describeFailure(audio, kind, error);
        console.error('[MinecraftJukebox Offscreen] Playback failed for', currentDiscId, details);
        notifyTrackStopped('error', details);
        releaseAudio();
    }

    function handleEnded() {
        sendProgressUpdate();
        releaseAudio();
        notifyTrackStopped('ended');
    }

    function watchAudio(audio) {
        const on = (type, handler) => audio.addEventListener(type, () => {
            if (audio === currentAudio) handler();
        });
        on('timeupdate', throttledProgressUpdate);
        on('play', sendProgressUpdate);
        on('pause', sendProgressUpdate);
        on('loadedmetadata', sendProgressUpdate);
        on('ended', handleEnded);
        on('error', () => failPlayback(audio, 'media_error'));
    }

    function watchLoadTime(audio) {
        let timer = null;
        const stopTimer = () => clearTimeout(timer);
        audio.addEventListener('play', () => {
            stopTimer();
            if (audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
                timer = setTimeout(() => failPlayback(audio, 'timeout'), STREAM_LOAD_TIMEOUT_MS);
            }
        });
        audio.addEventListener('pause', stopTimer);
        audio.addEventListener('canplay', stopTimer);
    }

    function startPlayback(audio) {
        audio.play().catch(error => {
            // Pausing or switching tracks interrupts play(). That isn't a failure.
            if (error?.name !== 'AbortError') {
                failPlayback(audio, 'play_rejected', error);
            }
        });
    }

    // Plays the stream at `source`, or else the uploaded disc stored in
    // IndexedDB under `cacheKey`, from `startTime` seconds in.
    async function playAudio({ source, volume, discId, cacheKey, startTime }) {
        const request = ++latestPlayRequest;
        releaseAudio();
        currentDiscId = discId;
        currentVolume = clampVolume(volume);

        let src = typeof source === 'string' ? source : null;
        if (!src && typeof cacheKey === 'string') {
            const blob = await readBlobFromCache(cacheKey).catch(() => null);
            if (request !== latestPlayRequest) {
                // A newer play command took over during the lookup.
                return;
            }
            if (blob) {
                src = currentBlobUrl = URL.createObjectURL(blob);
            }
        }

        if (!src) {
            notifyTrackStopped('error', { errorKind: 'no_source' });
            return;
        }

        const audio = new Audio();
        audio.preload = 'auto';
        audio.volume = currentVolume;
        watchAudio(audio);
        if (isRemoteSource(src)) watchLoadTime(audio);
        if (startTime > 0) {
            audio.addEventListener('loadedmetadata', () => {
                audio.currentTime = startTime;
            }, { once: true });
        }
        currentAudio = audio;
        audio.src = src;

        sendProgressUpdate();
        startPlayback(audio);
    }

    function togglePlayback() {
        if (!currentAudio) {
            return;
        }

        if (currentAudio.paused) {
            startPlayback(currentAudio);
        } else {
            currentAudio.pause();
        }
    }

    function stopAudio() {
        // Also cancels a play command still looking up its file.
        latestPlayRequest += 1;
        if (!currentAudio) {
            return;
        }

        releaseAudio();
        notifyTrackStopped('stopped');
    }

    function seekTo(time) {
        if (!currentAudio || !Number.isFinite(time)) {
            return;
        }

        const duration = getDuration(currentAudio);
        currentAudio.currentTime = Math.max(0, duration ? Math.min(time, duration) : time);
        sendProgressUpdate();
    }

    function setVolume(volume) {
        currentVolume = clampVolume(volume);
        if (currentAudio) {
            currentAudio.volume = currentVolume;
        }
    }

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (msg.play) {
            // Reply once a local file lookup finishes, so the background can't
            // send a newer play command that overtakes it. Buffering continues
            // after the reply.
            playAudio(msg.play).then(() => sendResponse({ ok: true }), error => {
                console.error('[MinecraftJukebox Offscreen] Failed to prepare audio', error);
                notifyTrackStopped('error', describeFailure(null, 'setup_failed', error));
                sendResponse({ ok: false });
            });
            return true;
        }

        if (msg.toggle) {
            togglePlayback();
        } else if (msg.stop) {
            stopAudio();
        } else if (typeof msg.seekRelative === 'number') {
            seekTo((currentAudio?.currentTime ?? 0) + msg.seekRelative);
        } else if (typeof msg.seekTo === 'number') {
            seekTo(msg.seekTo);
        } else if (typeof msg.setVolume === 'number') {
            setVolume(msg.setVolume);
        }
        return false;
    });
})();
