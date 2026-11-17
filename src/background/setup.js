// Loaded first by index.js so Moderok initializes in the worker's first
// synchronous run, in time to see install and update events.
//
// The worker stays a classic script on purpose. Switching it to an ES module
// left Chrome running the old and new workers side by side when updating
// from 2026.10.3, and the extension stopped answering messages. The SDK only
// ships ESM and CommonJS builds, so load the CommonJS one through a minimal
// module shim. src/vendor/moderok.cjs.js is @moderok/sdk 1.0.1's
// dist/moderok.cjs, unmodified.
globalThis.module = { exports: {} };
importScripts('/src/vendor/moderok.cjs.js');
globalThis.Moderok = globalThis.module.exports.Moderok;
delete globalThis.module;

const UNINSTALL_SURVEY_URL = 'https://forms.gle/7uGTedirTb5FxJT69';

// Baseline survey link in case Moderok's async setup never finishes. Moderok
// replaces it with a tracked redirect that still ends at the same survey.
chrome.runtime.setUninstallURL(UNINSTALL_SURVEY_URL).catch(() => {});

globalThis.Moderok.init({
    appKey: 'mk_2MV1igFOe6Hi1VJ17es9',
    trackUninstalls: true,
    uninstallUrl: UNINSTALL_SURVEY_URL
});
