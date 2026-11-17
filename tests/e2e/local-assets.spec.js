const fs = require('node:fs/promises');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const {
    closeExtension,
    launchExtension,
    openPopupPage,
    waitForNowPlaying,
    waitForProgressToAdvance
} = require('./helpers/extension');
const {
    cleanupFixture,
    createLocalAssetsFixture
} = require('./helpers/local-assets');

async function expandDiscMenu(page) {
    const toggle = page.locator('#disc-menu-toggle');
    const panel = page.locator('#disc-menu-panel');

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        await toggle.click();
    }

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
}

const DISABLE_DIRECTORY_PICKERS = () => {
    try {
        Object.defineProperty(window, 'showDirectoryPicker', {
            configurable: true,
            value: undefined
        });
        Object.defineProperty(window, 'showOpenFilePicker', {
            configurable: true,
            value: undefined
        });
    } catch (error) {
        window.showDirectoryPicker = undefined;
        window.showOpenFilePicker = undefined;
    }
};

test('local asset upload enables local-only discs and survives relaunch', async () => {
    const fixture = await createLocalAssetsFixture(['13', 'stal']);
    const launch = await launchExtension();

    try {
        const firstPopup = await openPopupPage(launch.context, launch.extensionId, {
            initScripts: [DISABLE_DIRECTORY_PICKERS]
        });

        await firstPopup.waitForTimeout(500);
        await expandDiscMenu(firstPopup);
        await expect(firstPopup.locator('[data-disc-id="13"]')).toHaveClass(/disabled/);
        await expect(firstPopup.locator('#select-assets-btn')).toBeVisible();

        const chooserPromise = firstPopup.waitForEvent('filechooser');
        await firstPopup.locator('#select-assets-btn').click();
        const chooser = await chooserPromise;
        await chooser.setFiles(fixture.root);

        await expect(firstPopup.locator('#assets-status')).toContainText(/Disc upload successful|Loaded discs|Your discs are ready/i);
        await expect(firstPopup.locator('[data-disc-id="13"]')).not.toHaveClass(/disabled/);

        await firstPopup.locator('[data-disc-id="13"]').click();
        await waitForNowPlaying(firstPopup, '13');
        await waitForProgressToAdvance(firstPopup, { minimumDelta: 0.5 });

        await launch.context.close();

        const relaunch = await launchExtension({ userDataDir: launch.userDataDir });
        try {
            const secondPopup = await openPopupPage(relaunch.context, relaunch.extensionId, {
                initScripts: [DISABLE_DIRECTORY_PICKERS]
            });

            await secondPopup.waitForTimeout(1000);
            await expandDiscMenu(secondPopup);
            await expect(secondPopup.locator('[data-disc-id="13"]')).not.toHaveClass(/disabled/);

            await secondPopup.locator('[data-disc-id="13"]').click();
            await waitForNowPlaying(secondPopup, '13');
            await waitForProgressToAdvance(secondPopup, { minimumDelta: 0.5 });
        } finally {
            await relaunch.context.close();
        }
    } finally {
        await closeExtension(launch);
        await cleanupFixture(fixture);
    }
});

test('discs missing from the most recently launched version still load from older indexes', async () => {
    // The newest index (an old version launched last) only lists 13. Before the
    // fix, stal resolved to "No local audio found" even though its file exists.
    const fixture = await createLocalAssetsFixture(['13', 'stal'], {
        extraIndexes: [{ name: '1.8.json', discKeys: ['13'], mtime: new Date(Date.now() + 60_000) }]
    });
    const launch = await launchExtension();

    try {
        const popup = await openPopupPage(launch.context, launch.extensionId, {
            initScripts: [DISABLE_DIRECTORY_PICKERS]
        });

        await popup.waitForTimeout(500);
        await expandDiscMenu(popup);

        const chooserPromise = popup.waitForEvent('filechooser');
        await popup.locator('#select-assets-btn').click();
        const chooser = await chooserPromise;
        await chooser.setFiles(fixture.root);

        await expect(popup.locator('#assets-status')).toContainText(/Disc upload successful|Loaded discs/i);

        await popup.locator('[data-disc-id="stal"]').click();
        await waitForNowPlaying(popup, 'stal');
        await waitForProgressToAdvance(popup, { minimumDelta: 0.5 });

        // Other local-only discs (relic, 5, ...) are still missing, so the
        // button must stay available for a later re-upload.
        await expect(popup.locator('#select-assets-btn')).toBeVisible();
    } finally {
        await closeExtension(launch);
        await cleanupFixture(fixture);
    }
});

test('an upload cut short by closing the popup does not freeze playback', async () => {
    const sampleBase64 = (await fs.readFile(path.join(__dirname, 'fixtures', 'disc-sample.ogg'))).toString('base64');
    const launch = await launchExtension();

    try {
        // Mimic a popup that closed mid-upload: the index and one disc were
        // sent, but the other disc and the completion message never arrive.
        const uploadPopup = await openPopupPage(launch.context, launch.extensionId);
        await uploadPopup.evaluate(async base64Data => {
            const hash = 'aa00000000000000000000000000000000000000';
            await chrome.runtime.sendMessage({
                type: 'minecraftAssetsUploadedIndex',
                assets: { discIndex: [['13', hash], ['stal', hash]] }
            });
            await chrome.runtime.sendMessage({ type: 'minecraftAssetBlob', key: '13', base64Data, mimeType: 'audio/ogg' });
        }, sampleBase64);
        await uploadPopup.close();

        const popup = await openPopupPage(launch.context, launch.extensionId, {
            initScripts: [DISABLE_DIRECTORY_PICKERS]
        });
        await expandDiscMenu(popup);

        // The saved disc plays, and the button stays so the upload can be redone.
        await expect(popup.locator('#select-assets-btn')).toBeVisible();
        await popup.locator('[data-disc-id="13"]').click();
        await waitForNowPlaying(popup, '13');
        await waitForProgressToAdvance(popup, { minimumDelta: 0.5 });

        // The disc whose audio never arrived is not offered as playable.
        await popup.locator('[data-disc-id="stal"]').click();
        await expect(popup.locator('#assets-status')).toContainText('No local audio found for "Stal"');
    } finally {
        await closeExtension(launch);
    }
});
