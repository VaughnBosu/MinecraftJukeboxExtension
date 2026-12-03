const { test, expect } = require('@playwright/test');
const {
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
} = require('./helpers/extension');

async function storedVolume(page) {
    return (await readStorage(page, ['volumeLevel'])).volumeLevel;
}

test.describe('Popup Playback', () => {
    test('jukebox starts playback and populates the queue', async () => {
        const launch = await launchExtension();

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);

            await expect(page.locator('#now-playing')).toHaveText('Now Playing:');
            await page.locator('.hero-disc').click();
            await expect(page.locator('#now-playing')).not.toHaveText('Now Playing:');

            // The jukebox plays one shuffled track and queues nine more.
            await expect(page.locator('.queue-item')).toHaveCount(9);
            await waitForProgressToAdvance(page, { minimumDelta: 1 });
            await expect(page.locator('#duration-time')).toHaveText('1:30');

            const { playbackState } = await readStorage(page, ['playbackState']);
            expect(playbackState.currentTrack).toBeTruthy();
            expect(playbackState.queue).toHaveLength(9);
        } finally {
            await closeExtension(launch);
        }
    });

    test('stream discs can be queued, skipped, reordered, and cleared', async () => {
        const launch = await launchExtension();

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            await expandDiscMenu(page);

            await page.locator('[data-disc-id="blocks"]').click();
            await waitForNowPlaying(page, 'blocks');

            await page.locator('[data-disc-id="chirp"]').click({ button: 'right' });
            await page.locator('[data-disc-id="ward"]').click({ button: 'right' });
            await expect.poll(() => getQueueTitles(page)).toEqual(['chirp', 'ward']);

            await page.locator('.queue-move-down[data-index="0"]').click();
            await expect.poll(() => getQueueTitles(page)).toEqual(['ward', 'chirp']);

            await page.locator('#skip-next-btn').click();
            await waitForNowPlaying(page, 'ward');

            await page.locator('#skip-prev-btn').click();
            await waitForNowPlaying(page, 'blocks');

            await page.locator('.queue-remove[data-index="0"]').click();
            await expect.poll(() => getQueueTitles(page)).toEqual(['chirp']);

            await page.locator('#clear-queue-btn').click();
            await expect(page.locator('.empty-queue')).toHaveText('Queue is empty');
        } finally {
            await closeExtension(launch);
        }
    });

    test('volume mute and seek controls update playback state', async () => {
        const launch = await launchExtension();

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            await expandDiscMenu(page);
            await page.locator('[data-disc-id="blocks"]').click();

            await waitForNowPlaying(page, 'blocks');
            await waitForProgressToAdvance(page, { minimumDelta: 0.5 });
            await expect(page.locator('#duration-time')).toHaveText('1:30');

            await page.locator('#volume-slider').fill('50');
            await expect.poll(() => storedVolume(page)).toBeCloseTo(0.5, 1);

            await page.locator('.volume-icon').click();
            await expect(page.locator('.volume-icon')).toHaveClass(/muted/);
            await expect.poll(() => storedVolume(page)).toBe(0);

            await page.locator('.volume-icon').click();
            await expect.poll(() => storedVolume(page)).toBeCloseTo(0.5, 1);

            // Volume tops out at 100%, whatever a message asks for.
            await page.evaluate(() => chrome.runtime.sendMessage({ type: 'setVolume', volume: 1.5 }).catch(() => {}));
            await expect.poll(() => storedVolume(page)).toBe(1);
            await expect(page.locator('#volume-slider')).toHaveValue('100');

            const beforeForward = await getProgressValue(page);
            await page.locator('#forward-btn').click();
            await expect.poll(() => getProgressValue(page)).toBeGreaterThan(beforeForward + 8);

            await page.locator('#rewind-btn').click();
            await expect.poll(() => getProgressValue(page)).toBeLessThan(beforeForward + 4);
        } finally {
            await closeExtension(launch);
        }
    });

    test('play and unmute pick up where the track stopped after Chrome closes the player', async () => {
        const launch = await launchExtension();
        const closePlayer = () => launch.context.serviceWorkers()[0].evaluate(() => chrome.offscreen.closeDocument());

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            await expandDiscMenu(page);
            await page.locator('[data-disc-id="blocks"]').click();
            await waitForProgressToAdvance(page, { minimumDelta: 0.5 });
            await page.locator('#forward-btn').click();
            await page.locator('#forward-btn').click();
            await expect.poll(() => getProgressValue(page)).toBeGreaterThan(20);

            // Chrome closes the player 30 seconds into a pause.
            await page.locator('#play-pause-btn').click();
            await expect(page.locator('#play-pause-btn')).toHaveText('Play');
            const pausedAt = await getProgressValue(page);
            await closePlayer();
            await page.locator('#play-pause-btn').click();
            await expect(page.locator('#play-pause-btn')).toHaveText('Pause');
            await waitForProgressToAdvance(page, { minimumDelta: 0.5 });
            expect(await getProgressValue(page)).toBeGreaterThan(pausedAt);

            // And 30 seconds into a mute.
            await page.locator('.volume-icon').click();
            const mutedAt = await getProgressValue(page);
            await closePlayer();
            await page.locator('.volume-icon').click();
            await waitForProgressToAdvance(page, { minimumDelta: 0.5 });
            expect(await getProgressValue(page)).toBeGreaterThan(mutedAt);
            await expect(page.locator('#now-playing')).toContainText('blocks');
        } finally {
            await closeExtension(launch);
        }
    });

    test('a failed stream does not interrupt a song selected during error recovery', async () => {
        const launch = await launchExtension();

        try {
            const page = await openPopupPage(launch.context, launch.extensionId);
            const sources = await getDiscSources(page, 'blocks');
            sources.forEach(source => launch.audioFixture.failSources.add(source));

            await expandDiscMenu(page);
            await page.locator('[data-disc-id="blocks"]').click();
            await expect(page.locator('#assets-status')).toContainText('Streaming is unavailable');
            // Every source was tried, in order, before giving up.
            const tried = new Set(launch.audioFixture.requests.map(request => request.source));
            expect(Array.from(tried)).toEqual(sources);

            await page.locator('[data-disc-id="chirp"]').click();
            await waitForNowPlaying(page, 'chirp');
            await waitForProgressToAdvance(page, { minimumDelta: 1 });
            await expect(page.locator('#duration-time')).toHaveText('1:30');
            await expect(page.locator('#play-pause-btn')).toBeEnabled();
            const { playbackState } = await readStorage(page, ['playbackState']);
            expect(playbackState.currentTrack?.discId).toBe('chirp');
        } finally {
            await closeExtension(launch);
        }
    });
});
