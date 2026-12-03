// Starts the popup. The same page also runs as the player window, opened
// with ?window=1.
(() => {
    const shared = globalThis.MinecraftJukeboxShared;
    const catalog = globalThis.MinecraftJukeboxCatalog;
    const assets = globalThis.MinecraftJukeboxAssets;

    const SCALE_OPTIONS = ['small', 'medium', 'large'];
    const isPlayerWindow = new URLSearchParams(location.search).get('window') === '1';
    document.body.classList.toggle('player-window', isPlayerWindow);

    const scaleSelect = document.getElementById('ui-scale-select');
    const popoutBtn = document.getElementById('popout-btn');
    // Collapsible sections remember whether they were left open.
    const menus = [
        ['disc-menu-toggle', 'disc-menu-panel', 'discMenuExpanded'],
        ['songs-menu-toggle', 'songs-menu-panel', 'songsMenuExpanded']
    ].map(([toggleId, panelId, storageKey]) => ({
        toggle: document.getElementById(toggleId),
        panel: document.getElementById(panelId),
        storageKey
    }));

    function applyScale(scale, { persist = false } = {}) {
        const normalized = SCALE_OPTIONS.includes(scale) ? scale : 'small';
        document.body.classList.remove(...SCALE_OPTIONS.map(option => `scale-${option}`));
        document.body.classList.add(`scale-${normalized}`);
        scaleSelect.value = normalized;
        if (persist) chrome.storage.local.set({ uiScale: normalized }).catch(() => {});
    }

    function setMenuExpanded({ toggle, panel, storageKey }, expanded, { persist = true } = {}) {
        panel.hidden = !expanded;
        toggle.setAttribute('aria-expanded', String(expanded));
        if (persist) chrome.storage.local.set({ [storageKey]: expanded }).catch(() => {});
    }

    function createDiscButton({ discId, label, imagePath }) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'disc';
        button.dataset.discId = discId;
        // Shown by the CSS hover label.
        button.dataset.discLabel = label;
        button.setAttribute('aria-label', `Play ${label}`);
        button.title = label;

        const artwork = document.createElement('img');
        artwork.className = 'disc-image';
        artwork.src = imagePath;
        artwork.alt = '';
        artwork.width = 64;
        artwork.height = 64;
        artwork.draggable = false;
        button.appendChild(artwork);
        return button;
    }

    // The window opens on the popup's display. Sending the screen's available
    // area means no display permission is needed.
    async function openPlayerWindow() {
        popoutBtn.disabled = true;
        const result = await chrome.runtime.sendMessage({
            type: 'openPlayerWindow',
            screen: { left: screen.availLeft, top: screen.availTop, width: screen.availWidth, height: screen.availHeight }
        }).catch(() => null);
        if (result?.ok) {
            shared.track('player_window_opened');
        } else {
            assets.setAssetsStatus('Could not open the player window. Please try again.', 'error');
        }
        popoutBtn.disabled = false;
    }

    shared.track('popup_opened', { view: isPlayerWindow ? 'window' : 'popup' });
    document.getElementById('discs').replaceChildren(...catalog.getPopupDiscs().map(createDiscButton));

    assets.initialize();
    globalThis.MinecraftJukeboxPlayer.initialize();
    globalThis.MinecraftJukeboxSongs.initialize();
    const popupResize = globalThis.MinecraftJukeboxResize.initialize({ scaleSelect, isPlayerWindow });

    scaleSelect.addEventListener('change', () => applyScale(scaleSelect.value, { persist: true }));
    for (const menu of menus) {
        menu.toggle.addEventListener('click', () => setMenuExpanded(menu, menu.panel.hidden));
    }
    popoutBtn.hidden = isPlayerWindow;
    popoutBtn.addEventListener('click', openPlayerWindow);

    chrome.storage.local.get(['uiScale', 'popupSize', ...menus.map(menu => menu.storageKey)], data => {
        applyScale(data?.uiScale);
        for (const menu of menus) {
            setMenuExpanded(menu, Boolean(data?.[menu.storageKey]), { persist: false });
        }
        popupResize.restore(data?.popupSize);
    });
})();
