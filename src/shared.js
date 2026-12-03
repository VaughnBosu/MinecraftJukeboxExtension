// Helpers loaded by the background worker, the offscreen player and the popup.
(() => {
    const shared = globalThis.MinecraftJukeboxShared || (globalThis.MinecraftJukeboxShared = {});

    // Uploaded disc audio is stored in IndexedDB as { key: assetKey, blob }.
    // The popup writes it, and the background and offscreen player read it.
    const BLOB_DB_NAME = 'minecraftJukeboxAssets';
    const BLOB_DB_VERSION = 1;
    const BLOB_STORE_NAME = 'discBlobs';

    function toAssetKey(value) {
        if (value == null) {
            return null;
        }

        const key = String(value)
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '_')
            .replace(/[^a-z0-9_]/g, '');

        return key || null;
    }

    function isRemoteSource(url) {
        return typeof url === 'string' && /^https?:\/\//i.test(url);
    }

    function sourceHost(url) {
        try {
            return isRemoteSource(url) ? new URL(url).hostname : null;
        } catch (error) {
            return null;
        }
    }

    // Volume runs from 0 to 1 (100%), the range an audio element accepts.
    function clampVolume(value) {
        return Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 1;
    }

    function sendMessageSafe(payload) {
        return chrome.runtime.sendMessage(payload).catch(() => {});
    }

    function openBlobDb() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(BLOB_DB_NAME, BLOB_DB_VERSION);
            request.onupgradeneeded = () => {
                request.result.createObjectStore(BLOB_STORE_NAME, { keyPath: 'key' });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Runs one request on the store and resolves with its result once the
    // transaction commits. A failed request or commit (such as running out of
    // storage) aborts the transaction and rejects.
    async function withBlobStore(mode, makeRequest) {
        const db = await openBlobDb();
        try {
            const transaction = db.transaction(BLOB_STORE_NAME, mode);
            const request = makeRequest(transaction.objectStore(BLOB_STORE_NAME));
            return await new Promise((resolve, reject) => {
                transaction.oncomplete = () => resolve(request.result);
                transaction.onabort = () => reject(transaction.error);
            });
        } finally {
            db.close();
        }
    }

    async function readBlobFromCache(key) {
        const record = await withBlobStore('readonly', store => store.get(key));
        return record?.blob instanceof Blob ? record.blob : null;
    }

    // Normalizes a track from a message or from storage. The background plays
    // a track from the first of these that works: the uploaded disc saved
    // under its assetKey, its objectUrl, then each of its streamFallbacks.
    // isStream tells whether the source playing is a remote stream.
    function sanitizeTrack(track) {
        if (!track || typeof track !== 'object') {
            return null;
        }

        const discId = typeof track.discId === 'string' ? track.discId : null;
        if (!discId) {
            return null;
        }

        const objectUrl = typeof track.objectUrl === 'string' && isRemoteSource(track.objectUrl.trim())
            ? track.objectUrl.trim()
            : null;
        const assetKey = (typeof track.assetKey === 'string' && track.assetKey)
            ? track.assetKey
            : toAssetKey(discId);
        if (!assetKey) {
            return null;
        }

        const streamFallbacks = [];
        for (const candidate of Array.isArray(track.streamFallbacks) ? track.streamFallbacks : []) {
            const url = typeof candidate === 'string' ? candidate.trim() : '';
            if (isRemoteSource(url) && url !== objectUrl && !streamFallbacks.includes(url)) {
                streamFallbacks.push(url);
            }
        }

        const sanitized = { discId, assetKey };
        if (objectUrl) {
            sanitized.objectUrl = objectUrl;
        }
        if (streamFallbacks.length) {
            sanitized.streamFallbacks = streamFallbacks;
        }
        if (track.isStream === true) {
            sanitized.isStream = true;
        }

        return sanitized;
    }

    function sanitizeTrackList(list) {
        if (!Array.isArray(list)) {
            return [];
        }

        return list.map(sanitizeTrack).filter(Boolean);
    }

    // Moderok runs once, in the background worker. Pages forward their events
    // and errors there, so every event shares one install id and config.
    function track(name, properties = {}) {
        if (globalThis.Moderok) {
            globalThis.Moderok.track(name, properties);
        } else {
            sendMessageSafe({ type: 'analyticsTrack', name, properties });
        }
    }

    function captureError(error, properties = {}) {
        if (globalThis.Moderok) {
            globalThis.Moderok.captureError(error, properties);
            return;
        }

        const details = error instanceof Error
            ? { name: error.name, message: error.message, stack: error.stack }
            : { name: 'Error', message: String(error) };
        sendMessageSafe({ type: 'analyticsError', error: details, properties });
    }

    if (typeof window !== 'undefined') {
        const page = location.pathname.split('/').pop().replace(/\.html$/, '');
        window.addEventListener('error', event => {
            captureError(event.error || new Error(event.message), { context: 'uncaught', page });
        });
        window.addEventListener('unhandledrejection', event => {
            captureError(event.reason, { context: 'unhandled_rejection', page });
        });
    }

    Object.assign(shared, {
        track,
        captureError,
        toAssetKey,
        isRemoteSource,
        sourceHost,
        clampVolume,
        sendMessageSafe,
        withBlobStore,
        readBlobFromCache,
        sanitizeTrack,
        sanitizeTrackList
    });
})();
