// The background service worker. library.js and playback.js add their
// handlers to this namespace, and router.js, loaded last, routes runtime
// messages to them. window.js answers openPlayerWindow on its own.
globalThis.MinecraftJukeboxBackground = {};

// setup.js must stay first: it initializes analytics before anything else runs.
importScripts(
    '/src/background/setup.js',
    '/src/shared.js',
    '/src/background/library.js',
    '/src/background/playback.js',
    '/src/background/window.js',
    '/src/background/router.js'
);
