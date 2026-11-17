(() => {
    const shared = globalThis.MinecraftJukeboxShared;
    const catalog = globalThis.MinecraftJukeboxCatalog;

    // Modern indexes use minecraft/sounds/records/<disc>.ogg. Older legacy and
    // pre-1.6 indexes drop the namespace and sometimes the sounds/ folder.
    const ASSET_RECORD_PATTERN = /^(?:minecraft\/)?(?:sounds\/)?records\/([^/]+)\.ogg$/;
    const STATUS_VARIANTS = ['error', 'success', 'warning'];

    const PLATFORM = ['mac', 'win', 'linux']
        .find(p => (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase().includes(p)) || 'other';
    const FOLDER_HINTS = {
        mac: '~/Library/Application Support/minecraft/assets',
        win: '%AppData%\\.minecraft\\assets',
        linux: '~/.minecraft/assets',
        other: '.minecraft/assets'
    };
    const HIDDEN_TIPS = {
        mac: 'Press Command+Shift+. to reveal hidden folders such as Library.',
        win: 'Enable "Show hidden items" in File Explorer if the folder is hidden.',
        linux: 'Enable viewing hidden files (Ctrl+H) if needed.'
    };

    const state = {
        dom: null,
        onLibraryReady: () => {},
        assetsStatusClearTimer: null,
        isDiscLibraryReady: false,
        hasPersistedDiscLibrary: false,
        assetsControlsLocked: true,
        backgroundLibraryStatus: 'unknown',
        discHashIndex: new Map(),
        discObjectUrlRegistry: new Map(),
        isLoadingAssets: false
    };

    function withHint(baseMessage, hint) {
        if (!hint) return baseMessage;
        const trimmed = baseMessage.trimEnd();
        return trimmed.endsWith('.')
            ? `${trimmed.slice(0, -1)} (${hint}).`
            : `${baseMessage} (${hint})`;
    }

    function setAssetsStatus(message = '', variant = null, { autoClear = false, clearDelay = 4000 } = {}) {
        const trimmedMessage = String(message ?? '').trim();
        state.dom.assetsStatusLabel.textContent = trimmedMessage;
        state.dom.assetsStatusLabel.classList.remove(...STATUS_VARIANTS);
        state.dom.assetsStatusRow.classList.toggle('hidden', trimmedMessage.length === 0);

        if (variant) {
            state.dom.assetsStatusLabel.classList.add(variant);
        }

        clearTimeout(state.assetsStatusClearTimer);
        state.assetsStatusClearTimer = autoClear ? setTimeout(() => setAssetsStatus(), clearDelay) : null;
    }

    function hasExpectedLocalLibrary() {
        return state.hasPersistedDiscLibrary
            || state.backgroundLibraryStatus === 'present'
            || state.discHashIndex.size > 0;
    }

    function updateDiscAvailabilityIndicators() {
        const expectLocalLibrary = hasExpectedLocalLibrary();
        state.dom.getDiscElements().forEach(disc => {
            const shouldDisable = !state.isDiscLibraryReady
                && !expectLocalLibrary
                && !catalog.canDiscStreamWithoutLibrary(disc.dataset.discId);
            disc.classList.toggle('disabled', shouldDisable);
            if (shouldDisable) {
                disc.setAttribute('aria-disabled', 'true');
            } else {
                disc.removeAttribute('aria-disabled');
            }
        });
    }

    function hasMissingLocalOnlyDiscs() {
        if (!state.discHashIndex.size) return false;
        return catalog.getPopupDiscs().some(({ discId }) => !catalog.canDiscStreamWithoutLibrary(discId)
            && !state.discHashIndex.has(shared.toAssetKey(discId)));
    }

    function refreshAssetsControlsLock() {
        const hasReadyLocalAudio = state.isDiscLibraryReady && state.discHashIndex.size > 0;

        if (hasReadyLocalAudio || state.backgroundLibraryStatus === 'present') {
            state.hasPersistedDiscLibrary = true;
            state.assetsControlsLocked = false;
        } else {
            state.hasPersistedDiscLibrary = false;
            state.assetsControlsLocked = state.backgroundLibraryStatus === 'unknown';
        }

        // Keep the button while any disc still has no audio, so a partial or
        // outdated upload can be redone (the status messages ask for that).
        const shouldHide = state.assetsControlsLocked
            || (state.hasPersistedDiscLibrary && !hasMissingLocalOnlyDiscs());
        state.dom.selectAssetsBtn.hidden = shouldHide;
        state.dom.assetsInfoBtn.hidden = shouldHide;
        updateDiscAvailabilityIndicators();
    }

    function releaseDiscObjectUrls() {
        for (const url of state.discObjectUrlRegistry.values()) {
            URL.revokeObjectURL(url);
        }
        state.discObjectUrlRegistry.clear();
    }

    function markDiscLibraryReady(ready) {
        state.isDiscLibraryReady = Boolean(ready);
        if (state.isDiscLibraryReady) {
            state.hasPersistedDiscLibrary = true;
        } else if (state.discHashIndex.size === 0) {
            state.hasPersistedDiscLibrary = false;
        }

        refreshAssetsControlsLock();
        state.onLibraryReady(state.isDiscLibraryReady);
    }

    function resetDiscLibraryState() {
        releaseDiscObjectUrls();
        state.discHashIndex = new Map();
        state.hasPersistedDiscLibrary = false;
        state.backgroundLibraryStatus = 'absent';
        markDiscLibraryReady(false);
        setAssetsStatus();
    }

    function showDiscLibraryMissingWarning() {
        setAssetsStatus(withHint('Local Minecraft discs not found. Choose your Minecraft assets folder again.', FOLDER_HINTS[PLATFORM]), 'warning');
    }

    function normalizeRelativePath(path) {
        if (!path) return '';
        const segments = String(path).replace(/^[.\\/]+/, '').replace(/\\/g, '/').split('/').filter(Boolean);
        const targetIndex = segments.findIndex(segment => {
            const lower = segment.toLowerCase();
            return lower === 'indexes' || lower === 'objects';
        });
        return targetIndex > 0 ? segments.slice(targetIndex).join('/') : segments.join('/');
    }

    function waitForDirectoryUploadSelection(input) {
        return new Promise((resolve, reject) => {
            const handleChange = () => {
                input.removeEventListener('cancel', handleCancel);
                const files = Array.from(input.files);
                input.value = '';
                resolve(files);
            };

            const handleCancel = () => {
                input.removeEventListener('change', handleChange);
                input.value = '';
                reject(new DOMException('Selection cancelled.', 'AbortError'));
            };

            input.addEventListener('change', handleChange, { once: true });
            input.addEventListener('cancel', handleCancel, { once: true });
            input.click();
        });
    }

    // Every Minecraft version the player has launched leaves its own index.
    // The most recently modified one is often an old version (1.8.9 for PvP,
    // an old modpack), which lacks newer discs, so all of them are read.
    function collectIndexFiles(files) {
        const indexes = [];
        for (const file of files) {
            const path = normalizeRelativePath(file.webkitRelativePath || file.name);
            if (path.startsWith('indexes/') && path.endsWith('.json')) {
                indexes.push({ file, path });
            }
        }
        // Most recently written first. It only decides which copy wins when a
        // disc's audio differs between versions and both files are on disk.
        return indexes.sort((a, b) => (b.file.lastModified - a.file.lastModified)
            || (a.path < b.path ? 1 : a.path > b.path ? -1 : 0));
    }

    function collectObjectFiles(files) {
        const objectFiles = new Map();
        for (const file of files) {
            const path = normalizeRelativePath(file.webkitRelativePath || file.name);
            if (path.startsWith('objects/')) {
                objectFiles.set(path, file);
            }
        }
        return objectFiles;
    }

    function extractDiscEntriesFromIndex(indexData) {
        const objects = indexData?.objects;
        if (!objects || typeof objects !== 'object') return [];

        const discs = [];
        for (const [assetPath, meta] of Object.entries(objects)) {
            const match = ASSET_RECORD_PATTERN.exec(assetPath);
            if (!match) continue;
            if (typeof meta?.hash !== 'string' || meta.hash.length < 6) continue;
            discs.push({ assetKey: match[1], hash: meta.hash });
        }
        return discs;
    }

    function objectPathForHash(hash) {
        return `objects/${hash.slice(0, 2)}/${hash}`;
    }

    // Merges the discs of every parsed index (newest index first). Each disc
    // uses the first hash whose object file was actually selected, so a disc
    // listed only in an older index, or missing from the newest one's
    // downloads, still resolves.
    // Outcomes caused by the chosen folder rather than a bug. The code is
    // reported to analytics as the upload result.
    function folderProblem(message, code, details = {}) {
        return Object.assign(new Error(message), { code }, details);
    }

    function resolveDiscEntriesFromIndexes(indexDataList, objectFileMap) {
        const candidates = new Map();
        for (const indexData of indexDataList) {
            for (const { assetKey, hash } of extractDiscEntriesFromIndex(indexData)) {
                if (!candidates.has(assetKey)) candidates.set(assetKey, []);
                const hashes = candidates.get(assetKey);
                if (!hashes.includes(hash)) hashes.push(hash);
            }
        }

        if (!candidates.size) {
            throw folderProblem('No music discs were found in the selected assets indexes.', 'no_discs_in_index');
        }

        const resolved = [];
        const missing = [];
        for (const [assetKey, hashes] of candidates) {
            const hash = hashes.find(candidate => objectFileMap.has(objectPathForHash(candidate)));
            if (hash) {
                resolved.push({ assetKey, hash, file: objectFileMap.get(objectPathForHash(hash)) });
            } else {
                missing.push(assetKey);
            }
        }
        return { resolved, missing };
    }

    function runtimeSendMessage(payload) {
        return new Promise(resolve => {
            chrome.runtime.sendMessage(payload, response => {
                if (chrome.runtime.lastError) {
                    console.warn('Failed to send message to background:', chrome.runtime.lastError.message);
                    resolve({ ok: false, response: null });
                    return;
                }
                resolve({ ok: true, response });
            });
        });
    }

    async function sendBlobFile(key, file) {
        const base64Data = await shared.blobToBase64(file);
        if (!base64Data) return false;
        const { ok, response } = await runtimeSendMessage({
            type: 'minecraftAssetBlob',
            key,
            base64Data,
            mimeType: file.type || 'audio/ogg'
        });
        return ok && response?.ok === true;
    }

    async function sendUploadedAssetsToBackground(discIndex, blobEntries) {
        const indexMessage = await runtimeSendMessage({
            type: 'minecraftAssetsUploadedIndex',
            assets: { discIndex: Array.from(discIndex.entries()) }
        });

        if (!indexMessage.ok || indexMessage.response?.ok !== true) {
            return { savedCount: 0, failedCount: blobEntries.size };
        }

        const uploadedKeys = [];
        for (const [key, file] of blobEntries) {
            if (await sendBlobFile(key, file)) {
                uploadedKeys.push(key);
            }
        }

        await runtimeSendMessage({ type: 'minecraftAssetsUploadComplete', keys: uploadedKeys });
        return { savedCount: uploadedKeys.length, failedCount: blobEntries.size - uploadedKeys.length };
    }

    async function buildDiscLibraryFromFiles(indexDataList, objectFileMap) {
        const newHashIndex = new Map();
        const newObjectUrls = new Map();
        const blobEntries = new Map();
        const { resolved, missing } = resolveDiscEntriesFromIndexes(indexDataList, objectFileMap);
        const missingCount = missing.length;

        for (const { assetKey, hash, file } of resolved) {
            newHashIndex.set(assetKey, hash);
            newObjectUrls.set(assetKey, URL.createObjectURL(file));
            blobEntries.set(assetKey, file);
        }

        if (!newObjectUrls.size) {
            throw folderProblem('Unable to resolve any music discs from the selected assets.', 'no_disc_files', { missingDiscs: missing });
        }

        releaseDiscObjectUrls();
        state.discHashIndex = newHashIndex;
        state.discObjectUrlRegistry = newObjectUrls;
        markDiscLibraryReady(true);

        const { savedCount, failedCount } = await sendUploadedAssetsToBackground(newHashIndex, blobEntries);
        return { loadedCount: newHashIndex.size, missingCount, missingDiscs: missing, savedCount, failedCount };
    }

    function resolveDiscEntry(discId, { allowStreaming = true } = {}) {
        const desiredKey = shared.toAssetKey(discId);
        if (!desiredKey) return null;

        if (state.discHashIndex.has(desiredKey)) {
            return {
                assetKey: desiredKey,
                objectUrl: state.discObjectUrlRegistry.get(desiredKey) || null
            };
        }

        if (!allowStreaming) return null;
        const [primary, ...fallbacks] = catalog.getStreamingSources(desiredKey);
        if (!primary) return null;
        return { assetKey: desiredKey, objectUrl: primary, streamFallbacks: fallbacks, isStream: true };
    }

    async function handleFileUploadAssetsSelection() {
        if (state.isLoadingAssets) return;

        state.isLoadingAssets = true;
        state.dom.selectAssetsBtn.disabled = true;
        markDiscLibraryReady(false);

        // One analytics event per attempt, sent from finally, so every exit
        // path reports how far the upload got.
        const report = { result: 'error' };

        try {
            let statusMessage = withHint('Choose your Minecraft assets folder to unlock every classic disc.', FOLDER_HINTS[PLATFORM]);
            const hiddenTip = HIDDEN_TIPS[PLATFORM];
            if (hiddenTip) {
                statusMessage = `${statusMessage} ${hiddenTip}`;
            }
            setAssetsStatus(statusMessage, 'warning');

            const files = await waitForDirectoryUploadSelection(state.dom.assetsDirectoryInput);
            if (!files.length) {
                report.result = 'cancelled';
                setAssetsStatus('Selection cancelled.', 'warning');
                return;
            }

            report.files_selected = files.length;
            // Sent on its own so uploads abandoned midway (popup closed) still
            // show up as started without a matching assets_upload.
            shared.track('assets_upload_started', { files_selected: files.length });

            setAssetsStatus('Preparing discs…', 'warning');
            const indexFiles = collectIndexFiles(files);
            report.indexes = indexFiles.length;
            if (!indexFiles.length) {
                report.result = 'no_index';
                setAssetsStatus('No assets index JSON files were found in the selected folder.', 'error');
                return;
            }

            const parsedIndexes = [];
            for (const { file } of indexFiles) {
                try {
                    parsedIndexes.push(JSON.parse(await file.text()));
                } catch (error) {
                    /* skip unreadable or partial indexes; others may still work */
                }
            }
            if (!parsedIndexes.length) {
                report.result = 'bad_index';
                setAssetsStatus('Failed to parse the selected assets index JSON.', 'error');
                return;
            }

            setAssetsStatus('Saving discs… Keep this window open until it finishes.', 'warning');
            const results = await buildDiscLibraryFromFiles(parsedIndexes, collectObjectFiles(files));
            Object.assign(report, {
                discs_loaded: results.loadedCount,
                discs_missing: results.missingCount,
                discs_saved: results.savedCount,
                discs_failed: results.failedCount,
                local_discs_missing: hasMissingLocalOnlyDiscs()
            });
            if (results.missingDiscs.length) report.missing_discs = results.missingDiscs.join(',');

            if (results.missingCount) {
                report.result = 'tracks_missing';
                setAssetsStatus(results.loadedCount > 0 ? 'Loaded discs, but some tracks are missing.' : 'Couldn’t load those discs. Please try again.', 'warning');
            } else if (!results.savedCount) {
                report.result = 'not_saved';
                setAssetsStatus('Discs ready now, but upload again to save them.', 'warning');
            } else if (results.failedCount) {
                report.result = 'partial_save';
                setAssetsStatus(`Saved ${results.savedCount} discs, but ${results.failedCount} couldn’t be saved. Upload again to retry.`, 'warning');
            } else {
                report.result = 'success';
                setAssetsStatus('Disc upload successful.', 'success', { autoClear: true, clearDelay: 6000 });
            }
        } catch (error) {
            if (error?.name === 'AbortError') {
                report.result = 'cancelled';
                setAssetsStatus('No folder was picked. Try again when you’re ready.', 'warning');
            } else {
                if (error?.code) {
                    report.result = error.code;
                    if (error.missingDiscs?.length) report.missing_discs = error.missingDiscs.join(',');
                } else {
                    shared.captureError(error, { context: 'assets_upload' });
                }
                console.error('Failed to upload assets directory', error);
                setAssetsStatus(error?.message || 'Failed to upload assets directory.', 'error');
            }
        } finally {
            state.isLoadingAssets = false;
            state.dom.selectAssetsBtn.disabled = false;
            shared.track('assets_upload', report);
        }
    }

    function hydrateDiscLibraryFromBackground(assets) {
        if (state.discObjectUrlRegistry.size > 0 || state.isLoadingAssets) return;
        if (!assets.hasBlobLibrary || !Array.isArray(assets.discIndex) || !assets.discIndex.length) return;

        state.discHashIndex = new Map(assets.discIndex);
        markDiscLibraryReady(true);
        setAssetsStatus();
    }

    function requestAssetsFromBackground() {
        if (state.discObjectUrlRegistry.size > 0 || state.isLoadingAssets) return;

        chrome.runtime.sendMessage({ type: 'requestMinecraftAssets' }, response => {
            if (chrome.runtime.lastError) {
                state.backgroundLibraryStatus = 'absent';
                refreshAssetsControlsLock();
                return;
            }

            const hadPersistedLibrary = hasExpectedLocalLibrary();
            const assets = response?.assets;
            if (assets && (assets.discIndex?.length || assets.hasBlobLibrary)) {
                if (assets.discIndex?.length) {
                    state.hasPersistedDiscLibrary = true;
                }
                state.backgroundLibraryStatus = 'present';
                refreshAssetsControlsLock();
                hydrateDiscLibraryFromBackground(assets);
            } else {
                state.backgroundLibraryStatus = 'absent';
                resetDiscLibraryState();
                if (hadPersistedLibrary) {
                    showDiscLibraryMissingWarning();
                }
            }
        });
    }

    function openDiscHelpPage() {
        window.open(chrome.runtime.getURL('src/pages/disc-help.html'), '_blank', 'noopener,noreferrer');
    }

    function handleRuntimeMessage(message) {
        if (message.type === 'minecraftAssetsStatus' && typeof message.message === 'string') {
            const variant = STATUS_VARIANTS.includes(message.level) ? message.level : 'error';
            setAssetsStatus(message.message, variant);
        }
    }

    function initialize({ dom, onLibraryReady }) {
        state.dom = dom;
        state.onLibraryReady = onLibraryReady;

        setAssetsStatus();
        refreshAssetsControlsLock();

        dom.selectAssetsBtn.addEventListener('click', () => {
            handleFileUploadAssetsSelection().catch(() => {});
        });
    }

    globalThis.MinecraftJukeboxAssets = {
        initialize,
        setAssetsStatus,
        withAssetsHint: baseMessage => withHint(baseMessage, FOLDER_HINTS[PLATFORM]),
        hasExpectedLocalLibrary,
        isReady: () => state.isDiscLibraryReady,
        hasDiscLibrary: () => state.discHashIndex.size > 0,
        resolveDiscEntry,
        requestAssetsFromBackground,
        openDiscHelpPage,
        handleRuntimeMessage
    };
})();
