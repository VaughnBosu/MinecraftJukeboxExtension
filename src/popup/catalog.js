// The discs and soundtrack tracks the popup offers, with the URLs each one
// streams from.
(() => {
    const shared = globalThis.MinecraftJukeboxShared;

    const JUKEBOX_DISC_ID = 'the_jukebox';
    const JUKEBOX_AUTOPLAY_COUNT = 10;

    // Stream sources are tried in order. Each disc starts with Mojang's own
    // copy of the in-game file, addressed by content hash so it never changes.
    // Any sources after it are archive.org copies of the same track, played
    // when an earlier source fails or stalls. An uploaded local file plays
    // instead of all of them.
    const DISC_CATALOG = Object.freeze([
        { discId: '13', label: '13', imagePath: '/assets/images/13.webp', streamSources: [
            'https://resources.download.minecraft.net/b0/b0ed9fc4ce57b96c05c956b92fe077e8d7c448a6',
            'https://archive.org/download/minecraft-volume-alpha-2011/16.%20Thirteen.mp3'
        ] },
        { discId: 'cat', label: 'Cat', imagePath: '/assets/images/cat.webp', streamSources: [
            'https://resources.download.minecraft.net/d4/d4313530b3100f824e2f0b2adeed165b0b816267',
            'https://archive.org/download/08-minecraft_202302/19%20-%20Cat.mp3',
            'https://archive.org/download/minecraft-volume-alpha-2011/19.%20Cat.mp3'
        ] },
        { discId: 'blocks', label: 'Blocks', imagePath: '/assets/images/blocks.webp', streamSources: [
            'https://resources.download.minecraft.net/cd/cde65556718d191e30d48fd625bad1381f1fcd06',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/28.%20Blocks.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/28.%20Blocks.mp3'
        ] },
        { discId: 'chirp', label: 'Chirp', imagePath: '/assets/images/chirp.webp', streamSources: [
            'https://resources.download.minecraft.net/8b/8bd9484e2bc85bfa2c1c4c6dd84d102c9a7f86c0',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/20.%20Chirp.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/20.%20Chirp.mp3'
        ] },
        { discId: 'far', label: 'Far', imagePath: '/assets/images/far.webp', streamSources: [
            'https://resources.download.minecraft.net/28/28912fd79cfe0e4e9465503809465ec400b0926b',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/29.%20Far.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/29.%20Far.mp3'
        ] },
        { discId: 'mall', label: 'Mall', imagePath: '/assets/images/mall.webp', streamSources: [
            'https://resources.download.minecraft.net/62/62ef4f7c2da1d0ebf50c9462c9bfe7b27e865b0f',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/27.%20Mall.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/27.%20Mall.mp3'
        ] },
        { discId: 'mellohi', label: 'Mellohi', imagePath: '/assets/images/mellohi.webp', streamSources: [
            'https://resources.download.minecraft.net/1f/1f86ddd8bc02fb96c27583c0b38ebd0dcdaf271a',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/22.%20Mellohi.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/22.%20Mellohi.mp3'
        ] },
        { discId: 'stal', label: 'Stal', imagePath: '/assets/images/stal.webp', streamSources: [
            'https://resources.download.minecraft.net/d8/d826bdcc7a5cf8a276d9dec67c71775c55d1f924',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/23%20Stal.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/23%20Stal.mp3'
        ] },
        { discId: 'strad', label: 'Strad', imagePath: '/assets/images/strad.webp', streamSources: [
            'https://resources.download.minecraft.net/8d/8d5b13c57c0689a009a5857219a2700009495afe',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/24.%20Strad.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/24.%20Strad.mp3'
        ] },
        { discId: 'ward', label: 'Ward', imagePath: '/assets/images/ward.webp', streamSources: [
            'https://resources.download.minecraft.net/7b/7b2c4354cb259a4ed7bf7dcf317012aa54bceb06',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/26.%20Ward.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/26.%20Ward.mp3'
        ] },
        { discId: '11', label: '11', imagePath: '/assets/images/11.webp', streamSources: [
            'https://resources.download.minecraft.net/b4/b406e1c10c0cf34fd943dddd2cea5106dab53ee9',
            'https://minecraft.wiki/images/11.ogg',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/25.%20Eleven.mp3'
        ] },
        { discId: 'wait', label: 'Wait', imagePath: '/assets/images/wait.webp', streamSources: [
            'https://resources.download.minecraft.net/aa/aa57d2ca2d029c3b042adac9e66838d981145606',
            'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/21.%20Wait.mp3',
            'https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/21.%20Wait.mp3'
        ] },
        { discId: 'otherside', label: 'Otherside', imagePath: '/assets/images/otherside.webp', streamSources: [
            'https://resources.download.minecraft.net/60/60f3cb6da0dedefb50015b883c98e32357134231',
            'https://archive.org/download/minecraft-caves-cliffs-original-game-soundtrack/Minecraft%20Caves%20%26%20Cliffs%20%28Original%20Game%20Soundtrack%29/7%20otherside.mp3',
            'https://archive.org/download/minecraft-caves-and-cliffs-2021/07.%20otherside.mp3'
        ] },
        { discId: '5', label: '5', imagePath: '/assets/images/5.webp', streamSources: [
            'https://resources.download.minecraft.net/58/584ac8cfca1f68b5e1eb6d0c3554dd52f31bbec5',
            'https://archive.org/download/minecraft-the-wild-update-2022/04.%20Five.mp3',
            'https://archive.org/download/minecraft-the-wild-updateoriginal-game-soundtrack/Minecraft%20The%20Wild%20Update%28Original%20Game%20Soundtrack%29/4%20Five.mp3'
        ] },
        { discId: 'pigstep', label: 'Pigstep', imagePath: '/assets/images/pigstep.webp', streamSources: [
            'https://resources.download.minecraft.net/12/12174a8a8332a4156d57d57f370932ad28789df0',
            'https://archive.org/download/minecraft-nether-update-original-game-soundtrack-flac/04.%20Lena%20Raine%20-%20Pigstep%20%28Mono%20Mix%29.mp3',
            'https://archive.org/download/minecraft-nether-update-original-game-soundtrack/Minecraft%20Nether%20Update%20%28Original%20Game%20Soundtrack%29/4%20Pigstep%20%28Mono%20Mix%29.mp3'
        ] },
        { discId: 'relic', label: 'Relic', imagePath: '/assets/images/relic.webp', streamSources: [
            'https://resources.download.minecraft.net/18/180d3c12b20c806ad7da82a77c32238547f68214',
            'https://archive.org/download/minecraft-trails-tales-original-game-soundtrack/Minecraft%20Trails%20%26%20Tales%20%28Original%20Game%20Soundtrack%29/5%20Relic.mp3'
        ] },
        { discId: 'creator', label: 'Creator', imagePath: '/assets/images/Creator.webp', streamSources: [
            'https://resources.download.minecraft.net/1b/1b62b6e66e47b1cf034ec3ac54bb7c6baff74780',
            'https://archive.org/download/minecraft-tricky-trials-original-game-soundtrack/Minecraft%20Tricky%20Trials%20%28Original%20Game%20Soundtrack%29/10%20Creator.mp3'
        ] },
        { discId: 'creator_music_box', label: 'Creator (Music Box)', imagePath: '/assets/images/Creator(Music-Box).webp', streamSources: [
            'https://resources.download.minecraft.net/e1/e1b4726cf75e5d6db25fc22204ceb83279f69498',
            'https://archive.org/download/minecraft-tricky-trials-original-game-soundtrack/Minecraft%20Tricky%20Trials%20%28Original%20Game%20Soundtrack%29/11%20Creator%20%28Music%20Box%20Version%29.mp3'
        ] },
        { discId: 'precipice', label: 'Precipice', imagePath: '/assets/images/Precipice.webp', streamSources: [
            'https://resources.download.minecraft.net/04/043067183af1d374857b0210fc281535fcf64665',
            'https://archive.org/download/minecraft-tricky-trials-original-game-soundtrack/Minecraft%20Tricky%20Trials%20%28Original%20Game%20Soundtrack%29/12%20Precipice.mp3'
        ] },
        { discId: 'tears', label: 'Tears', imagePath: '/assets/images/Tears.webp', streamSources: [
            'https://resources.download.minecraft.net/fc/fcfacc37f008476785db7bd0b95d1e00836697c0',
            'https://archive.org/download/minecraft-game-drop-2-2025-original-game-soundtrack-ep/Minecraft%20Game%20Drop%202%20-%202025%20%28Original%20Game%20Soundtrack%29%20-%20EP/Tears.mp3',
            'https://archive.org/download/tears-mc-disk/Tears%20%28MC%20Disk%29.mp3'
        ] },
        { discId: 'lava_chicken', label: 'Lava Chicken', imagePath: '/assets/images/Lava-Chicken.webp', streamSources: [
            'https://resources.download.minecraft.net/3f/3fad13f1e9f4fa6eedcab98ca691c6c112087b07'
        ] },
        { discId: 'bounce', label: 'Bounce', imagePath: '/assets/images/Bounce.webp', streamSources: [
            'https://resources.download.minecraft.net/e1/e107e8f61f480575f3e8c18ffb3d42bf0f0ed7e5',
            'https://archive.org/download/minecraft-chaos-cubed-original-game-soundtrack-ep_202605/Minecraft%20Chaos%20Cubed%20%28Original%20Game%20Soundtrack%29%20-%20EP/Bounce.mp3'
        ] },
        { discId: 'flurry', label: 'Flurry', imagePath: '/assets/images/Flurry.webp', streamSources: [
            'https://resources.download.minecraft.net/72/72de8fe781ed5367dd66d9253ac7e15cebe30f98'
        ] }
    ]);

    // The Jukebox shuffle and the Other Tracks list play these. Each track
    // streams from archive.org, with a second archive.org copy as its backup.
    const JUKEBOX_ALBUMS = [
        { album: 'Volume Alpha', artist: 'C418', tracks: [
            { title: 'Key', url: 'https://archive.org/download/08-minecraft_202302/01%20-%20Key.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/01.%20Key.mp3'] },
            { title: 'Door', url: 'https://archive.org/download/08-minecraft_202302/02%20-%20Door.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/02.%20Door.mp3'] },
            { title: 'Subwoofer Lullaby', url: 'https://archive.org/download/08-minecraft_202302/03%20-%20Subwoofer%20Lullaby.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/03.%20Subwoofer%20Lullaby.mp3'] },
            { title: 'Death', url: 'https://archive.org/download/08-minecraft_202302/04%20-%20Death.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/04.%20Death.mp3'] },
            { title: 'Living Mice', url: 'https://archive.org/download/08-minecraft_202302/05%20-%20Living%20Mice.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/05.%20Living%20Mice.mp3'] },
            { title: 'Moog City', url: 'https://archive.org/download/08-minecraft_202302/06%20-%20Moog%20City.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/06.%20Moog%20City.mp3'] },
            { title: 'Haggstrom', url: 'https://archive.org/download/08-minecraft_202302/07%20-%20Haggstrom.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/07.%20Haggstrom.mp3'] },
            { title: 'Minecraft', url: 'https://archive.org/download/08-minecraft_202302/08%20-%20Minecraft.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/08.%20Minecraft.mp3'] },
            { title: 'Oxygene', url: 'https://archive.org/download/08-minecraft_202302/09%20-%20Oxyg%C3%A8ne.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/09.%20Oxyg%C3%A8ne.mp3'] },
            { title: 'Equinoxe', url: 'https://archive.org/download/08-minecraft_202302/10%20-%20%C3%89quinoxe.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/10.%20%C3%89quinoxe.mp3'] },
            { title: 'Mice on Venus', url: 'https://archive.org/download/08-minecraft_202302/11%20-%20Mice%20on%20Venus.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/11.%20Mice%20on%20Venus.mp3'] },
            { title: 'Dry Hands', url: 'https://archive.org/download/08-minecraft_202302/12%20-%20Dry%20Hands.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/12.%20Dry%20Hands.mp3'] },
            { title: 'Wet Hands', url: 'https://archive.org/download/08-minecraft_202302/13%20-%20Wet%20Hands.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/13.%20Wet%20Hands.mp3'] },
            { title: 'Clark', url: 'https://archive.org/download/08-minecraft_202302/14%20-%20Clark.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/14.%20Clark.mp3'] },
            { title: 'Chris', url: 'https://archive.org/download/08-minecraft_202302/15%20-%20Chris.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/15.%20Chris.mp3'] },
            { title: 'Thirteen', url: 'https://archive.org/download/08-minecraft_202302/16%20-%20Thirteen.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/16.%20Thirteen.mp3'] },
            { title: 'Excuse', url: 'https://archive.org/download/08-minecraft_202302/17%20-%20Excuse.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/17.%20Excuse.mp3'] },
            { title: 'Sweden', url: 'https://archive.org/download/08-minecraft_202302/18%20-%20Sweden.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/18.%20Sweden.mp3'] },
            { title: 'Cat', url: 'https://archive.org/download/08-minecraft_202302/19%20-%20Cat.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/19.%20Cat.mp3'] },
            { title: 'Dog', url: 'https://archive.org/download/08-minecraft_202302/20%20-%20Dog.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/20.%20Dog.mp3'] },
            { title: 'Danny', url: 'https://archive.org/download/08-minecraft_202302/21%20-%20Danny.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/21.%20Danny.mp3'] },
            { title: 'Beginning', url: 'https://archive.org/download/08-minecraft_202302/22%20-%20Beginning.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/22.%20Beginning.mp3'] },
            { title: 'Droopy Likes Ricochet', url: 'https://archive.org/download/08-minecraft_202302/23%20-%20Droopy%20Likes%20Ricochet.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/23.%20Droopy%20Likes%20Ricochet.mp3'] },
            { title: 'Droopy Likes Your Face', url: 'https://archive.org/download/08-minecraft_202302/24%20-%20Droopy%20Likes%20Your%20Face.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-alpha-2011/24.%20Droopy%20Likes%20Your%20Face.mp3'] }
        ] },
        { album: 'Volume Beta', artist: 'C418', tracks: [
            { title: 'Ki', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/01.%20Ki.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/01.%20Ki.mp3'] },
            { title: 'Alpha', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/02.%20Alpha.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/02.%20Alpha.mp3'] },
            { title: 'Dead Voxel', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/03.%20Dead%20Voxel.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/03.%20Dead%20Voxel.mp3'] },
            { title: 'Blind Spots', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/04.%20Blind%20Spots.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/04.%20Blind%20Spots.mp3'] },
            { title: 'Flake', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/05.%20Flake.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/05.%20Flake.mp3'] },
            { title: 'Moog City 2', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/06.%20Moog%20City%202.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/06.%20Moog%20City%202.mp3'] },
            { title: 'Concrete Halls', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/07.%20Concrete%20Halls.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/07.%20Concrete%20Halls.mp3'] },
            { title: 'Biome Fest', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/08.%20Biome%20Fest.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/08.%20Biome%20Fest.mp3'] },
            { title: 'Mutation', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/09.%20Mutation.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/09.%20Mutation.mp3'] },
            { title: 'Haunt Muskie', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/10.%20Haunt%20Muskie.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/10.%20Haunt%20Muskie.mp3'] },
            { title: 'Warmth', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/11.%20Warmth.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/11.%20Warmth.mp3'] },
            { title: 'Floating Trees', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/12.%20Floating%20Trees.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/12.%20Floating%20Trees.mp3'] },
            { title: 'Aria Math', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/13.%20Aria%20Math.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/13.%20Aria%20Math.mp3'] },
            { title: 'Kyoto', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/14.%20Kyoto.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/14.%20Kyoto.mp3'] },
            { title: 'Ballad of the Cats', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/15.%20Ballad%20of%20the%20Cats.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/15.%20Ballad%20of%20the%20Cats.mp3'] },
            { title: 'Taswell', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/16.%20Taswell.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/16.%20Taswell.mp3'] },
            { title: 'Beginning 2', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/17.%20Beginning%202.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/17.%20Beginning%202.mp3'] },
            { title: 'Dreiton', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/18.%20Dreiton.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/18.%20Dreiton.mp3'] },
            { title: 'The End', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/19.%20The%20End.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/19.%20The%20End.mp3'] },
            { title: 'Chirp', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/20.%20Chirp.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/20.%20Chirp.mp3'] },
            { title: 'Wait', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/21.%20Wait.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/21.%20Wait.mp3'] },
            { title: 'Mellohi', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/22.%20Mellohi.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/22.%20Mellohi.mp3'] },
            { title: 'Stal', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/23%20Stal.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/23%20Stal.mp3'] },
            { title: 'Strad', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/24.%20Strad.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/24.%20Strad.mp3'] },
            { title: 'Eleven', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/25.%20Eleven.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/25.%20Eleven.mp3'] },
            { title: 'Ward', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/26.%20Ward.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/26.%20Ward.mp3'] },
            { title: 'Mall', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/27.%20Mall.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/27.%20Mall.mp3'] },
            { title: 'Blocks', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/28.%20Blocks.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/28.%20Blocks.mp3'] },
            { title: 'Far', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/29.%20Far.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/29.%20Far.mp3'] },
            { title: 'Intro', url: 'https://archive.org/download/Minecraftostvolumebeta/C418-Minecraft%20Soundtrack%20Volume%20Beta/30.%20Intro.mp3', fallbacks: ['https://archive.org/download/minecraft-volume-beta/Minecraft%20Volume%20Beta/30.%20Intro.mp3'] }
        ] },
        { album: 'Nether Update', artist: 'Lena Raine', tracks: [
            { title: 'Chrysopoeia', url: 'https://archive.org/download/minecraft-nether-update-original-game-soundtrack-flac/01.%20Lena%20Raine%20-%20Chrysopoeia.mp3', fallbacks: ['https://archive.org/download/minecraft-nether-update-original-game-soundtrack/Minecraft%20Nether%20Update%20%28Original%20Game%20Soundtrack%29/1%20Chrysopoeia.mp3'] },
            { title: 'Rubedo', url: 'https://archive.org/download/minecraft-nether-update-original-game-soundtrack-flac/02.%20Lena%20Raine%20-%20Rubedo.mp3', fallbacks: ['https://archive.org/download/minecraft-nether-update-original-game-soundtrack/Minecraft%20Nether%20Update%20%28Original%20Game%20Soundtrack%29/2%20Rubedo.mp3'] },
            { title: 'So Below', url: 'https://archive.org/download/minecraft-nether-update-original-game-soundtrack-flac/03.%20Lena%20Raine%20-%20So%20Below.mp3', fallbacks: ['https://archive.org/download/minecraft-nether-update-original-game-soundtrack/Minecraft%20Nether%20Update%20%28Original%20Game%20Soundtrack%29/3%20So%20Below.mp3'] },
            { title: 'Pigstep', url: 'https://archive.org/download/minecraft-nether-update-original-game-soundtrack-flac/04.%20Lena%20Raine%20-%20Pigstep%20%28Mono%20Mix%29.mp3', fallbacks: ['https://archive.org/download/minecraft-nether-update-original-game-soundtrack/Minecraft%20Nether%20Update%20%28Original%20Game%20Soundtrack%29/4%20Pigstep%20%28Mono%20Mix%29.mp3'] }
        ] }
    ];

    const DISC_BY_KEY = new Map(DISC_CATALOG.map(entry => [entry.discId, entry]));

    // A track carries the fields of a playDisc/queueDisc message. Its asset
    // key is unique and never matches a disc's, so these tracks always stream.
    const BACKGROUND_TRACKS = Object.freeze(JUKEBOX_ALBUMS.flatMap(({ album, artist, tracks }) =>
        tracks.map(({ title, url, fallbacks }) => Object.freeze({
            title,
            album,
            artist,
            discId: title,
            assetKey: shared.toAssetKey(`${JUKEBOX_DISC_ID} ${album} ${title}`),
            objectUrl: url,
            streamFallbacks: fallbacks
        }))));

    function isJukeboxDisc(discId) {
        return shared.toAssetKey(discId) === JUKEBOX_DISC_ID;
    }

    function getStreamingSources(discId) {
        return DISC_BY_KEY.get(shared.toAssetKey(discId))?.streamSources || [];
    }

    // A random pick of tracks for one press of the jukebox (Fisher-Yates).
    function buildJukeboxTrackPayloads() {
        const tracks = BACKGROUND_TRACKS.slice();
        for (let i = tracks.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
        }
        return tracks.slice(0, JUKEBOX_AUTOPLAY_COUNT);
    }

    globalThis.MinecraftJukeboxCatalog = {
        getPopupDiscs: () => DISC_CATALOG,
        getBackgroundTracks: () => BACKGROUND_TRACKS,
        getStreamingSources,
        isJukeboxDisc,
        buildJukeboxTrackPayloads
    };
})();
