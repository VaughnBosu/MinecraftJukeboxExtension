// Use Local Minecraft Audio: reads disc audio from the user's Minecraft
// assets folder and saves it for the background to play. Also shows the
// popup's status line.
(() => {
    const shared = globalThis.MinecraftJukeboxShared;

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

    const statusRow = document.querySelector('.assets-status-row');
    const statusLabel = document.getElementById('assets-status');
    const uploadButton = document.getElementById('select-assets-btn');
    const folderInput = document.getElementById('assets-directory-input');

    let statusClearTimer = null;
    // Asset keys of the discs with saved audio. The background plays those
    // from the saved file; every other disc streams.
    let savedDiscs = new Set();

    function setAssetsStatus(message = '', variant = null, { autoClear = false, clearDelay = 4000 } = {}) {
        const text = String(message).trim();
        statusLabel.textContent = text;
        statusLabel.classList.remove(...STATUS_VARIANTS);
        if (variant) statusLabel.classList.add(variant);
        statusRow.hidden = !text;

        clearTimeout(statusClearTimer);
        statusClearTimer = autoClear ? setTimeout(setAssetsStatus, clearDelay) : null;
    }

    function hasSavedDisc(assetKey) {
        return savedDiscs.has(assetKey);
    }

    // Asks the background to reload the list of discs with saved audio.
    async function loadSavedDiscs() {
        const response = await chrome.runtime.sendMessage({ type: 'loadSavedDiscs' }).catch(() => null);
        savedDiscs = new Set(Array.isArray(response?.discs) ? response.discs : []);
    }

    // Resolves with the files in the chosen folder, or none if the picker was
    // dismissed.
    function pickFolder() {
        return new Promise(resolve => {
            const finish = () => {
                folderInput.removeEventListener('change', finish);
                folderInput.removeEventListener('cancel', finish);
                const files = Array.from(folderInput.files);
                folderInput.value = '';
                resolve(files);
            };
            folderInput.addEventListener('change', finish);
            folderInput.addEventListener('cancel', finish);
            folderInput.click();
        });
    }

    // Trims a selected file's path to start at indexes/ or objects/, so it
    // does not matter which folder above them (assets or .minecraft) was picked.
    function normalizeRelativePath(path) {
        const segments = String(path).replace(/^[.\\/]+/, '').replace(/\\/g, '/').split('/').filter(Boolean);
        const start = segments.findIndex(segment => ['indexes', 'objects'].includes(segment.toLowerCase()));
        return segments.slice(Math.max(start, 0)).join('/');
    }

    function collectAssetFiles(files) {
        const indexFiles = [];
        const objectFiles = new Map();
        for (const file of files) {
            const path = normalizeRelativePath(file.webkitRelativePath || file.name);
            if (path.startsWith('indexes/') && path.endsWith('.json')) {
                indexFiles.push({ file, path });
            } else if (path.startsWith('objects/')) {
                objectFiles.set(path, file);
            }
        }

        // Most recently written first. It only decides which copy wins when a
        // disc's audio differs between versions and both files are on disk.
        indexFiles.sort((a, b) => (b.file.lastModified - a.file.lastModified)
            || (a.path < b.path ? 1 : a.path > b.path ? -1 : 0));
        return { indexFiles: indexFiles.map(({ file }) => file), objectFiles };
    }

    // Every Minecraft version the user has launched leaves its own index.
    // The most recently launched one is often an old version (1.8.9 for PvP,
    // an old modpack) that lacks newer discs, so all of them are read. Each
    // disc uses the first of its hashes, newest index first, whose object
    // file was selected.
    function resolveDiscs(indexes, objectFiles) {
        const hashesByDisc = new Map();
        for (const index of indexes) {
            for (const [assetPath, meta] of Object.entries(index?.objects || {})) {
                const assetKey = ASSET_RECORD_PATTERN.exec(assetPath)?.[1];
                if (!assetKey || typeof meta?.hash !== 'string' || meta.hash.length < 6) continue;
                if (!hashesByDisc.has(assetKey)) hashesByDisc.set(assetKey, []);
                hashesByDisc.get(assetKey).push(meta.hash);
            }
        }

        const resolved = [];
        const missing = [];
        for (const [assetKey, hashes] of hashesByDisc) {
            const file = hashes.map(hash => objectFiles.get(`objects/${hash.slice(0, 2)}/${hash}`)).find(Boolean);
            if (file) {
                resolved.push({ assetKey, file });
            } else {
                missing.push(assetKey);
            }
        }
        return { resolved, missing };
    }

    // Replaces the discs of any earlier upload. Each disc is saved on its own
    // and plays from its saved file right away, so an upload cut short (the
    // popup closed midway) keeps the discs saved so far. Returns how many
    // discs were saved.
    async function saveDiscs(discs) {
        await shared.withBlobStore('readwrite', store => store.clear()).catch(() => {});
        await loadSavedDiscs();

        let savedCount = 0;
        for (const { assetKey, file } of discs) {
            // Minecraft's sounds are Ogg Vorbis; the hash-named files carry no type.
            const blob = new Blob([file], { type: 'audio/ogg' });
            const saved = await shared.withBlobStore('readwrite', store => store.put({ key: assetKey, blob }))
                .then(() => true, () => false);
            if (saved) {
                savedCount += 1;
                await loadSavedDiscs();
            }
        }
        return savedCount;
    }

    async function uploadAssetsFolder() {
        uploadButton.disabled = true;
        // One analytics event per attempt, sent from finally, so every exit
        // path reports how far the upload got.
        const report = { result: 'error' };

        try {
            setAssetsStatus(`Choose your Minecraft assets folder to play discs from your own game files (${FOLDER_HINTS[PLATFORM]}). ${HIDDEN_TIPS[PLATFORM] || ''}`, 'warning');
            const files = await pickFolder();
            if (!files.length) {
                report.result = 'cancelled';
                setAssetsStatus('No folder was picked. Try again when you’re ready.', 'warning');
                return;
            }

            report.files_selected = files.length;
            // Sent on its own so uploads abandoned midway (popup closed) still
            // show up as started without a matching assets_upload.
            shared.track('assets_upload_started', { files_selected: files.length });

            setAssetsStatus('Preparing discs…', 'warning');
            const { indexFiles, objectFiles } = collectAssetFiles(files);
            report.indexes = indexFiles.length;
            if (!indexFiles.length) {
                report.result = 'no_index';
                setAssetsStatus('No assets index JSON files were found in the selected folder.', 'error');
                return;
            }

            const indexes = [];
            for (const file of indexFiles) {
                try {
                    indexes.push(JSON.parse(await file.text()));
                } catch (error) {
                    // Skip unreadable or partial indexes; the others may still work.
                }
            }
            if (!indexes.length) {
                report.result = 'bad_index';
                setAssetsStatus('Failed to parse the selected assets index JSON.', 'error');
                return;
            }

            const { resolved, missing } = resolveDiscs(indexes, objectFiles);
            report.discs_missing = missing.length;
            if (missing.length) report.missing_discs = missing.join(',');
            if (!resolved.length) {
                report.result = missing.length ? 'no_disc_files' : 'no_discs_in_index';
                setAssetsStatus(missing.length
                    ? 'Unable to resolve any music discs from the selected assets.'
                    : 'No music discs were found in the selected assets indexes.', 'error');
                return;
            }

            report.discs_loaded = resolved.length;
            setAssetsStatus('Saving discs… Keep this window open until it finishes.', 'warning');
            const savedCount = await saveDiscs(resolved);
            const failedCount = resolved.length - savedCount;
            report.discs_saved = savedCount;
            report.discs_failed = failedCount;

            if (!savedCount) {
                report.result = 'not_saved';
                setAssetsStatus('Couldn’t save your discs. They will stream instead. Upload again to retry.', 'error');
            } else if (failedCount) {
                report.result = 'partial_save';
                setAssetsStatus(`Saved ${savedCount} discs, but ${failedCount} couldn’t be saved. Upload again to retry.`, 'warning');
            } else if (missing.length) {
                report.result = 'tracks_missing';
                setAssetsStatus('Loaded discs. Any missing from your game files will stream instead.', 'warning');
            } else {
                report.result = 'success';
                setAssetsStatus('Disc upload successful.', 'success', { autoClear: true, clearDelay: 6000 });
            }
        } catch (error) {
            shared.captureError(error, { context: 'assets_upload' });
            console.error('Failed to upload assets directory', error);
            setAssetsStatus('Failed to upload assets directory.', 'error');
        } finally {
            uploadButton.disabled = false;
            shared.track('assets_upload', report);
        }
    }

    function initialize() {
        uploadButton.addEventListener('click', uploadAssetsFolder);

        // Problems the background reports, such as a track that failed to play.
        chrome.runtime.onMessage.addListener(message => {
            if (message?.type === 'minecraftAssetsStatus' && typeof message.message === 'string') {
                setAssetsStatus(message.message, STATUS_VARIANTS.includes(message.level) ? message.level : 'error');
            }
        });

        loadSavedDiscs();
    }

    globalThis.MinecraftJukeboxAssets = {
        initialize,
        setAssetsStatus,
        hasSavedDisc
    };
})();
