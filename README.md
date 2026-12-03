# The Jukebox — Minecraft Music Player
A Chrome extension that adds a Minecraft Jukebox straight into your browser! Click discs, queue tracks, shuffle the soundtrack, and optionally play the discs from your own Java Edition game files.

*Not affiliated with Mojang Studios or Microsoft.*

## Background
In Minecraft, the jukebox is one of the most iconic blocks — drop in a music disc and your world comes alive with C418's ambient masterpieces. But what if you didn't have to be in-game to enjoy them? This extension brings that experience to your browser. Browse over 20 music discs, queue up tracks, shuffle the soundtrack, and optionally play the discs from your own Minecraft Java Edition game files.

## How does it work?
1. Click the jukebox icon in your browser toolbar to open the popup.
2. Click the big jukebox for a **shuffled mix** of ten soundtrack tracks: the first plays and the rest join the queue.
3. Expand **Music Discs** to browse every disc. Left-click a disc to play it; right-click or Shift-click to add it to the queue.
4. Expand **Other Tracks** to search the soundtrack albums by title, album or artist, then play a track or add it to the queue with **+**.
5. Control playback with play/pause, the seek bar, rewind/forward 10 seconds, previous/next track, and a volume slider (up to 100%) with mute. Space plays or pauses and the left and right arrow keys seek 10 seconds, unless a button or field has focus.
6. The **Queue** shows what plays next. Move tracks up or down, remove them, or clear it.
7. Click **Pop out** for a player window you can move and resize. It reopens where you left it.
8. Choose a **Size** (Small, Medium or Large), or drag the popup's bottom-left corner to a custom size.

Music keeps playing after the popup closes, and the popup and player window always show the same track and queue.

## Supported Discs
Each disc plays its authentic Minecraft track:

**13** · **Cat** · **Blocks** · **Chirp** · **Far** · **Mall** · **Mellohi** · **Stal** · **Strad** · **Ward** · **11** · **Wait** · **Otherside** · **5** · **Pigstep** · **Relic** · **Creator** · **Creator (Music Box)** · **Precipice** · **Tears** · **Lava Chicken** · **Bounce** · **Flurry**

Plus **The Jukebox** — a shuffled mix of tracks from the Minecraft soundtrack albums.

## Where the audio comes from
Every disc streams from Mojang's own servers (`resources.download.minecraft.net`), the same files the Minecraft launcher downloads. Most discs also have backup copies on archive.org: if a source fails, or can't start playing within 15 seconds, the player moves on to the next one.

Other Tracks and the jukebox mix stream from archive.org, each track with a second archive.org copy as its backup.

## Local Minecraft Audio
Loading local audio is optional. Discs loaded from your own game install play from a copy saved inside the extension instead of streaming, so they keep working offline and on networks that block Minecraft's servers. Discs missing from your game files keep streaming. Loading a folder again replaces the discs saved before.

Open the popup, expand **Music Discs**, click **Use Local Minecraft Audio**, and select your `assets` folder:

- **Windows:** `%AppData%\.minecraft\assets`
- **macOS:** `~/Library/Application Support/minecraft/assets`
- **Linux:** `~/.minecraft/assets`

The **Info** button next to it opens a step-by-step guide. Chrome's dialog says "Upload", but your files never leave your device.


## Development

### Installation
```bash
git clone https://github.com/VaughnBosu/MinecraftJukeboxExtension.git
```

### Running the Extension
No build step required — load the unpacked extension directly:
- **Chrome**: `chrome://extensions` → Enable **Developer mode** → **Load unpacked** → select project root

### Testing
The end-to-end tests use Playwright and load the unpacked extension in Chromium.

```bash
npm install
npm run pw:install          # download Playwright's Chromium
npm run test:e2e            # UI suite; streams are served from a local test fixture
npm run test:e2e:headed     # the same, with a visible browser
npm run test:e2e:live       # checks every stream source and link over the network
```

Set `PW_CHROMIUM_EXECUTABLE` to run the tests with a different Chromium build.


## Contributing
Like the project? Please consider contributing to this project, lots of improvements and optimizations can be made.

[![Available in the Chrome Web Store](https://user-images.githubusercontent.com/19192015/132961666-64cf372a-ad35-47ad-b378-4de4b4a07d6d.png)](https://chromewebstore.google.com/detail/the-jukebox-minecraft-mus/mbibfcflbmlbcbnejgalgeijlpnjjgjc)
