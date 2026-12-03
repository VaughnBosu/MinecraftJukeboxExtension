// Routes runtime messages from the popup, the player window and the
// offscreen player to the background's handlers.
(() => {
    const bg = globalThis.MinecraftJukeboxBackground;

    // Requests answered with the handler's result.
    const requests = new Map([
        ['requestState', bg.getStateSnapshot],
        ['loadSavedDiscs', bg.loadSavedDiscs]
    ]);
    // Player commands run one at a time, in the order they arrive, so several
    // open player views can't interleave changes while audio is loading.
    const commands = new Map([
        ['playDisc', bg.handlePlayDisc],
        ['queueDisc', bg.handleQueueDisc],
        ['removeFromQueue', bg.handleRemoveFromQueue],
        ['reorderQueue', bg.handleReorderQueue],
        ['skipNext', bg.handleSkipNext],
        ['skipPrevious', bg.handleSkipPrevious],
        ['clearQueue', bg.handleClearQueue],
        ['control', bg.handleControl],
        ['setVolume', bg.handleSetVolume]
    ]);
    // Reports from the offscreen player, handled as they arrive.
    const reports = new Map([
        ['progress', bg.handleProgressUpdate],
        ['playbackStopped', bg.handlePlaybackStopped]
    ]);

    // Handlers run once the saved player state and disc library have loaded.
    const ready = Promise.all([bg.stateReady, bg.libraryReady]);
    let lastCommand = Promise.resolve();

    // Pages forward analytics here (see track and captureError in shared.js).
    function handleAnalyticsMessage(message) {
        const properties = message.properties && typeof message.properties === 'object' ? message.properties : {};
        if (message.type === 'analyticsTrack') {
            if (typeof message.name === 'string' && message.name) {
                globalThis.Moderok.track(message.name, properties);
            }
            return;
        }

        const details = message.error || {};
        const error = new Error(typeof details.message === 'string' ? details.message : 'Unknown error');
        if (typeof details.name === 'string') error.name = details.name;
        if (typeof details.stack === 'string') error.stack = details.stack;
        globalThis.Moderok.captureError(error, properties);
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const type = message?.type;
        if (type === 'analyticsTrack' || type === 'analyticsError') {
            handleAnalyticsMessage(message);
            return false;
        }

        const handler = requests.get(type) || commands.get(type) || reports.get(type);
        if (!handler) return false;

        const run = () => ready.then(() => handler(message));
        let operation;
        if (commands.has(type)) {
            operation = lastCommand.then(run);
            lastCommand = operation.catch(() => {});
        } else {
            operation = run();
        }

        const expectsResponse = requests.has(type);
        operation.then(response => {
            if (expectsResponse) sendResponse(response);
        }, error => {
            console.error('[MinecraftJukebox] Failed to process message type:', type, error);
            globalThis.Moderok.captureError(error, { context: 'message_router', message_type: type });
            if (expectsResponse) sendResponse({ ok: false });
        });
        return expectsResponse;
    });
})();
