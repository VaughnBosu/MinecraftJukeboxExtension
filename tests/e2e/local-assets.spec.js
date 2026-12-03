const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const {
    closeExtension,
    expandDiscMenu,
    launchExtension,
    openPopupPage,
    readStorage,
    waitForNowPlaying,
    waitForProgressToAdvance
} = require('./helpers/extension');

const SAMPLE_AUDIO_PATH = path.join(__dirname, 'fixtures', 'disc-sample.ogg');
const SAMPLE_HASH = 'aa00000000000000000000000000000000000000';

// Builds a minimal Minecraft assets folder: one object file holding the sample
// audio, and an index that maps each listed disc to it. Extra indexes stand in
// for other installed versions; a later mtime makes one look like the most
// recently launched.
async function createAssetsFolder(discKeys, extraIndexes = []) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'minecraft-jukebox-assets-'));
    const objectPath = path.join(root, 'objects', SAMPLE_HASH.slice(0, 2), SAMPLE_HASH);
    await fs.mkdir(path.dirname(objectPath), { recursive: true });
    await fs.mkdir(path.join(root, 'indexes'));
    await fs.copyFile(SAMPLE_AUDIO_PATH, objectPath);
    const { size } = await fs.stat(objectPath);

    for (const index of [{ name: 'test-index.json', discKeys }, ...extraIndexes]) {
        const objects = Object.fromEntries(index.discKeys.map(key => [
            `minecraft/sounds/records/${key}.ogg`, { hash: SAMPLE_HASH, size }
        ]));
        const indexPath = path.join(root, 'indexes', index.name);
        await fs.writeFile(indexPath, JSON.stringify({ objects }));
        if (index.mtime) {
            await fs.utimes(indexPath, index.mtime, index.mtime);
        }
    }

    return root;
}

async function uploadAssetsFolder(page, root) {
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('#select-assets-btn').click();
    await (await chooserPromise).setFiles(root);
    await expect(page.locator('#assets-status')).toContainText('Disc upload successful');
}

// Lists the discs the background plays from saved audio.
async function expectSavedDiscs(page, discIds) {
    const { discs } = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'loadSavedDiscs' }));
    expect(discs.sort()).toEqual(discIds.slice().sort());
}

// Plays a disc and checks whether it came from its saved local file or a stream.
async function expectDiscPlays(page, discId, { isStream }) {
    await page.locator(`[data-disc-id="${discId}"]`).click();
    await expect.poll(async () => {
        const { playbackState } = await readStorage(page, ['playbackState']);
        const current = playbackState?.currentTrack;
        return current?.discId === discId ? Boolean(current.isStream) : null;
    }).toBe(isStream);
    await waitForNowPlaying(page, discId);
    await waitForProgressToAdvance(page, { minimumDelta: 0.5 });
}

test('uploaded local discs play from local files and survive relaunch', async () => {
    const root = await createAssetsFolder(['13', 'stal']);
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        await expandDiscMenu(popup);
        await uploadAssetsFolder(popup, root);
        await expectDiscPlays(popup, '13', { isStream: false });
        await launch.context.close();
        // Saved discs play without the folder they were uploaded from.
        await fs.rm(root, { recursive: true, force: true });

        const relaunch = await launchExtension({ userDataDir: launch.userDataDir });
        try {
            const reopened = await openPopupPage(relaunch.context, relaunch.extensionId);
            await expect(reopened.locator('#disc-menu-toggle')).toHaveAttribute('aria-expanded', 'true');
            await expectSavedDiscs(reopened, ['13', 'stal']);
            await expectDiscPlays(reopened, '13', { isStream: false });
        } finally {
            await relaunch.context.close();
        }
    } finally {
        await closeExtension(launch);
        await fs.rm(root, { recursive: true, force: true });
    }
});

test('discs missing from the most recently launched version still load from older indexes', async () => {
    // The newest index belongs to an old version that only lists 13, so stal
    // has to come from the older index.
    const root = await createAssetsFolder(['13', 'stal'], [
        { name: '1.8.json', discKeys: ['13'], mtime: new Date(Date.now() + 60_000) }
    ]);
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        await expandDiscMenu(popup);
        await uploadAssetsFolder(popup, root);
        await expectDiscPlays(popup, 'stal', { isStream: false });
    } finally {
        await closeExtension(launch);
        await fs.rm(root, { recursive: true, force: true });
    }
});

test('an upload cut short by closing the popup keeps the discs saved so far', async () => {
    const base64Data = (await fs.readFile(SAMPLE_AUDIO_PATH)).toString('base64');
    const launch = await launchExtension();

    try {
        // Mimic a popup that closed mid-upload: 13 was saved, stal never was.
        const uploadPopup = await openPopupPage(launch.context, launch.extensionId);
        await uploadPopup.evaluate(async audio => {
            const { withBlobStore } = globalThis.MinecraftJukeboxShared;
            const bytes = Uint8Array.from(atob(audio), char => char.charCodeAt(0));
            const blob = new Blob([bytes], { type: 'audio/ogg' });
            await withBlobStore('readwrite', store => store.clear());
            await withBlobStore('readwrite', store => store.put({ key: '13', blob }));
            await chrome.runtime.sendMessage({ type: 'loadSavedDiscs' });
        }, base64Data);
        await uploadPopup.close();

        const popup = await openPopupPage(launch.context, launch.extensionId);
        await expectSavedDiscs(popup, ['13']);
        await expandDiscMenu(popup);
        await expectDiscPlays(popup, '13', { isStream: false });
        // The disc whose audio never arrived streams instead.
        await expectDiscPlays(popup, 'stal', { isStream: true });
    } finally {
        await closeExtension(launch);
    }
});
