const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium, expect } = require('@playwright/test');

const EXTENSION_PATH = path.resolve(__dirname, '../../..');

const BROWSER_OPTIONS = {
    channel: 'chromium',
    executablePath: process.env.PW_CHROMIUM_EXECUTABLE || undefined,
    headless: process.env.PW_HEADFUL !== '1'
};

// A real, silent PCM stream keeps playback/seek tests independent of third-party
// availability while still exercising Chromium's audio decoder and offscreen page.
function createAudioFixture() {
    const sampleRate = 8000;
    const dataLength = sampleRate * 2 * 90;
    const buffer = Buffer.alloc(44 + dataLength);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + dataLength, 4);
    buffer.write('WAVEfmt ', 8);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataLength, 40);
    return buffer;
}

const AUDIO_FIXTURE = createAudioFixture();
const audioFixtures = new Map();

// Serves the fixture in place of every remote stream and records each request.
// Tests add part of a stream URL to failSources (answered with an HTTP error)
// or hangSources (headers arrive, audio never does). No CORS headers are sent,
// so playback must not depend on them.
async function getAudioFixture(userDataDir) {
    if (audioFixtures.has(userDataDir)) return audioFixtures.get(userDataDir);

    const fixture = { failSources: new Set(), hangSources: new Set(), requests: [] };
    const matches = (parts, source) => Array.from(parts).some(part => source.includes(part));
    fixture.server = http.createServer((request, response) => {
        const source = new URL(request.url, 'http://localhost').searchParams.get('source') || '';
        const failed = matches(fixture.failSources, source);
        fixture.requests.push({ source, failed });
        if (failed) {
            response.writeHead(503, { 'content-type': 'text/plain' });
            response.end();
        } else if (matches(fixture.hangSources, source)) {
            response.writeHead(200, { 'content-type': 'audio/wav' });
            response.flushHeaders();
        } else {
            // Answers range requests, as the real hosts do, so seeking works.
            const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
            const start = range ? Number(range[1]) : 0;
            const end = range && range[2] ? Math.min(Number(range[2]), AUDIO_FIXTURE.length - 1) : AUDIO_FIXTURE.length - 1;
            const headers = { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': end - start + 1 };
            if (range) headers['content-range'] = `bytes ${start}-${end}/${AUDIO_FIXTURE.length}`;
            response.writeHead(range ? 206 : 200, headers);
            response.end(AUDIO_FIXTURE.subarray(start, end + 1));
        }
    });
    await new Promise((resolve, reject) => {
        fixture.server.once('error', reject);
        fixture.server.listen(0, '127.0.0.1', resolve);
    });
    fixture.url = `http://127.0.0.1:${fixture.server.address().port}/audio.wav`;
    audioFixtures.set(userDataDir, fixture);
    return fixture;
}

async function launchExtension(options = {}) {
    const userDataDir = options.userDataDir
        || await fs.mkdtemp(path.join(os.tmpdir(), 'minecraft-jukebox-pw-'));

    const context = await chromium.launchPersistentContext(userDataDir, {
        ...BROWSER_OPTIONS,
        viewport: options.viewport,
        args: [
            `--disable-extensions-except=${EXTENSION_PATH}`,
            `--load-extension=${EXTENSION_PATH}`,
            // Keep test runs out of production analytics. Events still queue
            // locally, where the analytics test reads them.
            '--host-resolver-rules=MAP api.moderok.dev ~NOTFOUND'
        ]
    });

    let audioFixture;
    if (options.mockAudio !== false) {
        audioFixture = await getAudioFixture(userDataDir);
        // Playwright routes do not intercept Chrome's offscreen-document media.
        // Substitute only remote media inputs at the popup message boundary;
        // the real background/offscreen transport and audio decoder still run.
        await context.addInitScript(fixtureUrl => {
            if (!globalThis.chrome?.runtime?.sendMessage) return;
            const sendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
            const fixtureSource = source => /^https?:\/\//i.test(source || '')
                ? `${fixtureUrl}?source=${encodeURIComponent(source)}` : source;
            chrome.runtime.sendMessage = (...args) => {
                const message = args[0];
                if (['playDisc', 'queueDisc'].includes(message?.type)) {
                    args[0] = {
                        ...message,
                        objectUrl: fixtureSource(message.objectUrl),
                        ...(message.streamFallbacks ? { streamFallbacks: message.streamFallbacks.map(fixtureSource) } : {})
                    };
                }
                return sendMessage(...args);
            };
        }, audioFixture.url);
    }

    const serviceWorker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const extensionId = new URL(serviceWorker.url()).host;

    return { context, extensionId, userDataDir, audioFixture };
}

async function closeExtension({ context, userDataDir }) {
    await context.close();
    const fixture = audioFixtures.get(userDataDir);
    if (fixture) {
        audioFixtures.delete(userDataDir);
        await new Promise(resolve => {
            fixture.server.close(resolve);
            fixture.server.closeAllConnections();
        });
    }
    await fs.rm(userDataDir, { recursive: true, force: true });
}

async function openPopupPage(context, extensionId) {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    return page;
}

function readStorage(page, keys) {
    return page.evaluate(storageKeys => chrome.storage.local.get(storageKeys), keys);
}

// A disc's stream sources from the catalog, in the order the player tries them.
function getDiscSources(page, discId) {
    return page.evaluate(id => globalThis.MinecraftJukeboxCatalog.getPopupDiscs()
        .find(disc => disc.discId === id).streamSources, discId);
}

async function expandDiscMenu(page) {
    const toggle = page.locator('#disc-menu-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') {
        await toggle.click();
    }
    await expect(page.locator('#disc-menu-panel')).toBeVisible();
}

function getQueueTitles(page) {
    return page.locator('.queue-item-title').allTextContents();
}

function getProgressValue(page) {
    return page.locator('#progress-bar').evaluate(element => Number(element.value));
}

async function waitForNowPlaying(page, expectedText) {
    await expect(page.locator('#now-playing')).toContainText(expectedText);
}

async function waitForProgressToAdvance(page, { minimumDelta = 0.5, timeout = 20_000 } = {}) {
    const startValue = await getProgressValue(page);
    await expect.poll(() => getProgressValue(page), { timeout }).toBeGreaterThan(startValue + minimumDelta);
}

module.exports = {
    BROWSER_OPTIONS,
    closeExtension,
    expandDiscMenu,
    getDiscSources,
    getProgressValue,
    getQueueTitles,
    launchExtension,
    openPopupPage,
    readStorage,
    waitForNowPlaying,
    waitForProgressToAdvance
};
