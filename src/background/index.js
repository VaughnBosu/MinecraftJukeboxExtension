globalThis.MinecraftJukeboxBackground = globalThis.MinecraftJukeboxBackground || {};

// setup.js must stay first: it initializes analytics before anything else runs.
importScripts(
    '/src/background/setup.js',
    '/src/shared.js',
    '/src/background/library.js',
    '/src/background/playback.js',
    '/src/background/window.js',
    '/src/background/router.js'
);
