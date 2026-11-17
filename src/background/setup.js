import { Moderok } from '../vendor/moderok.js';

// Imported first by index.js. Module imports run before index.js's own code,
// so the shared namespace has to exist here, and Moderok must initialize in
// the worker's first synchronous run to catch install and update events.
globalThis.MinecraftJukeboxBackground = globalThis.MinecraftJukeboxBackground || {};
globalThis.Moderok = Moderok;

const UNINSTALL_SURVEY_URL = 'https://forms.gle/7uGTedirTb5FxJT69';

// Baseline survey link in case Moderok's async setup never finishes. Moderok
// replaces it with a tracked redirect that still ends at the same survey.
chrome.runtime.setUninstallURL(UNINSTALL_SURVEY_URL).catch(() => {});

// @moderok/sdk 1.0.1, vendored unmodified in src/vendor/moderok.js.
Moderok.init({
    appKey: 'mk_2MV1igFOe6Hi1VJ17es9',
    trackUninstalls: true,
    uninstallUrl: UNINSTALL_SURVEY_URL
});
