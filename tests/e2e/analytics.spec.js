const { test, expect } = require('@playwright/test');
const {
    closeExtension,
    expandDiscMenu,
    getDiscSources,
    launchExtension,
    openPopupPage,
    waitForNowPlaying,
    waitForProgressToAdvance
} = require('./helpers/extension');

// The test launcher blocks api.moderok.dev, so delivery fails and every event
// stays in the SDK's persisted queue. Returns the first queued event's
// properties once an event with this name appears.
async function waitForEvent(context, name) {
    const [worker] = context.serviceWorkers();
    let event;
    await expect.poll(async () => {
        const events = await worker.evaluate(async () => {
            await globalThis.Moderok.flush().catch(() => {});
            return (await chrome.storage.local.get('__moderok__')).__moderok__?.pendingEvents || [];
        });
        event = events.find(item => item.name === name);
        return Boolean(event);
    }, { message: `${name} event is queued` }).toBe(true);
    return event.properties;
}

async function playBlocks(popup) {
    await expandDiscMenu(popup);
    await popup.locator('[data-disc-id="blocks"]').click();
    await waitForNowPlaying(popup, 'blocks');
}

test('analytics queues install, popup, and playback events from every page', async () => {
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        await playBlocks(popup);

        await waitForEvent(launch.context, '__install');
        expect(await waitForEvent(launch.context, 'popup_opened')).toMatchObject({ view: 'popup' });
        expect(await waitForEvent(launch.context, 'disc_played')).toMatchObject({
            disc: 'blocks',
            source: 'stream',
            queued: false
        });
    } finally {
        await closeExtension(launch);
    }
});

test('a failed stream reports which source failed and which backup played', async () => {
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        // Only the first source (Mojang's copy) fails, so the next one takes over.
        const [first, backup] = await getDiscSources(popup, 'blocks');
        launch.audioFixture.failSources.add(first);
        await playBlocks(popup);
        await waitForProgressToAdvance(popup, { minimumDelta: 1 });

        const failed = await waitForEvent(launch.context, 'playback_failed');
        expect(failed).toMatchObject({
            track: 'blocks',
            source: 'stream',
            reason: 'audio_error',
            error_kind: 'media_error',
            error_code: expect.any(Number),
            error_name: expect.any(String),
            has_fallback: true,
            host: '127.0.0.1',
            attempt: 1
        });
        expect(decodeURIComponent(failed.url)).toContain(first);

        const recovered = await waitForEvent(launch.context, 'playback_recovered');
        expect(recovered).toMatchObject({ track: 'blocks', attempt: 2, failed_host: '127.0.0.1' });
        expect(decodeURIComponent(recovered.url)).toContain(backup);
    } finally {
        await closeExtension(launch);
    }
});

test('a stream that never loads times out and moves to the backup source', async () => {
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        const [first] = await getDiscSources(popup, 'blocks');
        launch.audioFixture.hangSources.add(first);
        await playBlocks(popup);
        await waitForProgressToAdvance(popup, { minimumDelta: 1, timeout: 35_000 });

        expect(await waitForEvent(launch.context, 'playback_failed')).toMatchObject({
            track: 'blocks',
            error_kind: 'timeout',
            has_fallback: true,
            attempt: 1
        });
        expect(await waitForEvent(launch.context, 'playback_recovered')).toMatchObject({ track: 'blocks', attempt: 2 });
    } finally {
        await closeExtension(launch);
    }
});
