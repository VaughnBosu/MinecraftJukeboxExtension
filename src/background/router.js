(() => {
    const bg = globalThis.MinecraftJukeboxBackground;

    const blobLibraryWaitTypes = new Set([
        'playDisc',
        'queueDisc',
        'requestMinecraftAssets'
    ]);
    const playbackCommandTypes = new Set([
        'playDisc', 'queueDisc', 'removeFromQueue', 'reorderQueue',
        'skipNext', 'skipPrevious', 'clearQueue', 'control', 'setVolume'
    ]);
    let playbackCommands = Promise.resolve();

    function rebuildError(details) {
        const error = new Error(typeof details?.message === 'string' ? details.message : 'Unknown error');
        if (typeof details?.name === 'string') error.name = details.name;
        if (typeof details?.stack === 'string') error.stack = details.stack;
        return error;
    }

    function handleAnalyticsMessage(message) {
        const properties = message.properties && typeof message.properties === 'object' ? message.properties : {};
        if (message.type === 'analyticsTrack' && typeof message.name === 'string' && message.name) {
            globalThis.Moderok.track(message.name, properties);
        } else if (message.type === 'analyticsError') {
            globalThis.Moderok.captureError(rebuildError(message.error), properties);
        }
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        // Analytics never waits on playback state or the disc library.
        if (message?.type === 'analyticsTrack' || message?.type === 'analyticsError') {
            handleAnalyticsMessage(message);
            return false;
        }

        const expectsResponse = bg.messageTypesExpectingResponse.has(message?.type);
        let didSendResponse = false;

        const safeSendResponse = response => {
            if (didSendResponse) {
                return;
            }

            didSendResponse = true;
            try {
                sendResponse(response);
            } catch (error) {
                console.error('[MinecraftJukebox] Failed to send response for message type:', message?.type, error);
            }
        };

        const handleMessage = async () => {
            await bg.stateReady;
            await bg.discLibraryReady;

            if (blobLibraryWaitTypes.has(message?.type)) {
                await bg.blobLibraryReady.catch(() => {});
            }

            switch (message?.type) {
                case 'minecraftAssetsUploadedIndex':
                    safeSendResponse(await bg.handleUploadedIndex(message));
                    return;
                case 'minecraftAssetBlob':
                    safeSendResponse(await bg.handleAssetBlob(message));
                    return;
                case 'minecraftAssetsUploadComplete':
                    safeSendResponse(await bg.handleUploadComplete(message));
                    return;
                case 'requestMinecraftAssets':
                    safeSendResponse(bg.getAssetsResponse());
                    return;
                case 'playDisc':
                    await bg.handlePlayDisc(message);
                    break;
                case 'queueDisc':
                    await bg.handleQueueDisc(message);
                    break;
                case 'removeFromQueue':
                    await bg.handleRemoveFromQueue(message.index);
                    break;
                case 'reorderQueue':
                    await bg.handleReorderQueue(message.fromIndex, message.toIndex);
                    break;
                case 'skipNext':
                    await bg.handleSkipNext();
                    break;
                case 'skipPrevious':
                    await bg.handleSkipPrevious();
                    break;
                case 'clearQueue':
                    await bg.handleClearQueue();
                    break;
                case 'control':
                    await bg.handleControl(message.command, message.value);
                    break;
                case 'setVolume':
                    bg.applyVolumeLevel(message.volume);
                    break;
                case 'requestState':
                    safeSendResponse(bg.getStateSnapshot());
                    return;
                case 'progress':
                    bg.handleProgressUpdate(message);
                    break;
                case 'playbackStopped':
                    bg.handlePlaybackStopped(message);
                    break;
                default:
                    break;
            }
        };

        // Multiple player views can issue commands while audio is still being
        // initialized. Preserve their order without delaying progress updates.
        const isPlaybackCommand = playbackCommandTypes.has(message?.type);
        const operation = isPlaybackCommand ? playbackCommands.then(handleMessage) : handleMessage();
        if (isPlaybackCommand) playbackCommands = operation.catch(() => {});
        operation.catch(error => {
            console.error('[MinecraftJukebox] Failed to process message type:', message?.type, error);
            globalThis.Moderok.captureError(error, { context: 'message_router', message_type: String(message?.type || 'unknown') });
            if (expectsResponse && !didSendResponse) {
                safeSendResponse({ ok: false });
            }
        });

        return expectsResponse;
    });
})();
