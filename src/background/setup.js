// Loaded first by index.js so Moderok initializes in the worker's first
// synchronous run, in time to see install and update events.
//
// The worker must stay a classic script: as an ES module worker, an extension
// update can leave the old and new workers running side by side, with
// messages going unanswered. The SDK ships only ESM and CommonJS builds, so
// the CommonJS one is loaded through a minimal `module` shim.
// src/vendor/moderok.cjs.js is @moderok/sdk 1.0.1's dist/moderok.cjs, unmodified.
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
