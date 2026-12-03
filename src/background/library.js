// Discs uploaded from the user's Minecraft assets folder. The popup saves
// their audio in IndexedDB under each disc's asset key, where the offscreen
// player reads it, and asks the background to reload the list after each
// change.
(() => {
    const bg = globalThis.MinecraftJukeboxBackground;
    const { withBlobStore } = globalThis.MinecraftJukeboxShared;

    // Asset keys of the discs with saved audio.
    bg.savedDiscs = new Set();

    bg.loadSavedDiscs = async function loadSavedDiscs() {
        try {
            bg.savedDiscs = new Set(await withBlobStore('readonly', store => store.getAllKeys()));
        } catch (error) {
            console.warn('[MinecraftJukebox] Failed to load saved discs', error);
        }
        return { discs: Array.from(bg.savedDiscs) };
    };

    bg.libraryReady = bg.loadSavedDiscs();
})();
