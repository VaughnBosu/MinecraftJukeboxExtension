const fs = require('node:fs/promises');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const {
    closeExtension,
    expandDiscMenu,
    launchExtension,
    openPopupPage,
    waitForNowPlaying,
    waitForProgressToAdvance
} = require('./helpers/extension');

const SOURCE_DIR = path.resolve(__dirname, '../../src');
// The catalog's audio is checked by loading it in the extension instead, and
// the analytics SDK's URLs are upload endpoints, not pages.
const SKIPPED_PATHS = ['popup/catalog.js', 'vendor/'];
const URL_PATTERN = /https?:\/\/[^\s"'<>)]+/g;
// The shortest real track (Volume Alpha's "Death") is about 40 seconds. A
// shorter file is a preview clip, not the full song.
const MIN_TRACK_SECONDS = 35;

// Every link in the extension's pages and scripts, with the files using it.
async function findLinks() {
    const files = (await fs.readdir(SOURCE_DIR, { recursive: true }))
        .map(file => file.split(path.sep).join('/'))
        .filter(file => /\.(html|js)$/.test(file) && !SKIPPED_PATHS.some(skipped => file.startsWith(skipped)));
    const links = new Map();
    for (const file of files) {
        const contents = await fs.readFile(path.join(SOURCE_DIR, file), 'utf8');
        for (const [url] of contents.matchAll(URL_PATTERN)) {
            const usedIn = links.get(url) || [];
            if (!usedIn.includes(file)) links.set(url, [...usedIn, file]);
        }
    }
    return Array.from(links, ([url, usedIn]) => ({ url, usedIn }));
}

async function mapWithConcurrency(items, limit, iteratee) {
    const results = [];
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await iteratee(items[index]);
        }
    }));
    return results;
}

// Loads a source the way the offscreen player does, so a loading or decoding
// problem fails here exactly as it would for a listener. Runs in the page.
function loadAudioMetadata({ name, url }) {
    return new Promise(resolve => {
        const audio = new Audio();
        audio.preload = 'metadata';
        const done = result => {
            clearTimeout(timer);
            audio.removeAttribute('src');
            audio.load();
            resolve({ name, url, ...result });
        };
        const timer = setTimeout(() => done({ error: 'timeout' }), 45_000);
        audio.addEventListener('loadedmetadata', () => done({ duration: audio.duration }));
        audio.addEventListener('error', () => done({ error: `media error ${audio.error?.code}` }));
        audio.src = url;
    });
}

test.describe('Live Runtime URLs', () => {
    test.setTimeout(180_000);

    test('every stream source loads as full-length audio in the extension', async () => {
        test.setTimeout(600_000);
        const launch = await launchExtension({ mockAudio: false });

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            const sources = await page.evaluate(() => {
                const catalog = globalThis.MinecraftJukeboxCatalog;
                const discs = catalog.getPopupDiscs().flatMap(disc => disc.streamSources
                    .map((url, index) => ({ name: `${disc.discId} #${index + 1}`, url })));
                const songs = catalog.getBackgroundTracks().flatMap(track => [track.objectUrl, ...track.streamFallbacks]
                    .map((url, index) => ({ name: `${track.title} #${index + 1}`, url })));
                return [...discs, ...songs];
            });

            const results = await mapWithConcurrency(sources, 6, source => page.evaluate(loadAudioMetadata, source));
            const failures = results.filter(result => result.error || !(result.duration >= MIN_TRACK_SECONDS));
            expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
        } finally {
            await closeExtension(launch);
        }
    });

    test('a disc streamed from Mojang plays through the real player', async () => {
        const launch = await launchExtension({ mockAudio: false });

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            await expandDiscMenu(page);
            await page.locator('[data-disc-id="lava_chicken"]').click();
            await waitForNowPlaying(page, 'lava_chicken');
            await waitForProgressToAdvance(page, { minimumDelta: 1, timeout: 30_000 });
            await expect(page.locator('#duration-time')).toHaveText('2:14');
        } finally {
            await closeExtension(launch);
        }
    });

    test('every link in the extension responds successfully', async () => {
        const links = await findLinks();
        expect(links.length).toBeGreaterThan(0);

        const results = await mapWithConcurrency(links, 6, async link => {
            try {
                const response = await fetch(link.url, { signal: AbortSignal.timeout(15_000) });
                await response.body?.cancel();
                return { ...link, ok: response.ok, status: response.status };
            } catch (error) {
                return { ...link, ok: false, error: String(error) };
            }
        });

        const failures = results.filter(result => !result.ok);
        expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
    });
});
