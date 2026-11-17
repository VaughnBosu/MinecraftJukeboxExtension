const { test, expect } = require('@playwright/test');
const {
    closeExtension,
    launchExtension,
    openPopupPage,
    waitForNowPlaying
} = require('./helpers/extension');

// The test launcher blocks api.moderok.dev, so delivery fails and every event
// stays in the SDK's persisted queue for inspection.
async function readQueuedEvents(context) {
    const [worker] = context.serviceWorkers();
    return worker.evaluate(async () => {
        await globalThis.Moderok.flush().catch(() => {});
        const stored = (await chrome.storage.local.get('__moderok__')).__moderok__;
        return (stored?.pendingEvents || []).map(({ name, properties }) => ({ name, properties }));
    });
}

test('analytics queues install, popup, and playback events from every page', async () => {
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId);
        await popup.locator('#disc-menu-toggle').click();
        await expect(popup.locator('#disc-menu-panel')).toBeVisible();
        await popup.locator('[data-disc-id="blocks"]').click();
        await waitForNowPlaying(popup, 'blocks');

        await expect.poll(async () => (await readQueuedEvents(launch.context)).map(event => event.name), {
            timeout: 15_000
        }).toEqual(expect.arrayContaining(['__install', 'popup_opened', 'disc_played']));

        const events = await readQueuedEvents(launch.context);
        expect(events.find(event => event.name === 'popup_opened').properties).toMatchObject({ view: 'popup' });
        expect(events.find(event => event.name === 'disc_played').properties).toMatchObject({
            disc: 'blocks',
            source: 'stream',
            queued: false
        });
    } finally {
        await closeExtension(launch);
    }
});
