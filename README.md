<p align="center">
  <img src="app/sce_sys/pic0.png" alt="EL NIÑO STORE" width="100%">
</p>

<p align="center">
  <b>EL NIÑO STORE — a PS5 homebrew game store with a blue-galaxy look, live download sources, PS4-style sounds and a Mods &amp; Cheats section.</b>
</p>

<p align="center">
  <a href="https://github.com/crazycoco1002-star/EL-NINO-STORE">Repo</a> ·
  <a href="https://crazycoco1002-star.github.io/EL-NINO-STORE/">Landing page</a> ·
  <a href="#install">Install</a> ·
  <a href="#build-from-source">Build</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#status--known-issues">Status</a>
</p>

---

## What this is

**EL NIÑO STORE** is a fork of [Padrino Store](https://github.com/B4ckd0orl/Padrino-Store), a PS5
homebrew game store built on [ps5-react](https://github.com/half144/ps5-react).

- Title ID: `PPSA99059`
- Content ID: `UP9000-PPSA99059_00-PADRINOSTORE0000`
- Internal app name: `padrino-store`
- Install folder: `/data/homebrew/PPSA99059`
- Version in this fork: `01.075.000` (`1.75.0` in `app/version.js`)

The fork keeps the upstream catalog, downloads, Files, Forge and Settings features. It changes the
branding, the UI, the online sources, the sounds and adds Mods & Cheats.

> **Homebrew / jailbreak use only.** This repo hosts no game files. The app only links to sources
> that are already public on the internet, and it needs a jailbroken PS5 (firmware 14.23 was the
> test console). Not affiliated with or endorsed by Sony Interactive Entertainment.

---

## What is new in this fork

### Look and feel
- **Blue-galaxy UI**: dark navy canvas (`#070b22`), gold (`#ffc43d`) and ice-blue (`#7fd7ff`) accents.
- **Round EL NIÑO logo** in the sidebar (top-left) and on the brand row.
- **Winter-photo loading screen** (`app/ui/LaunchScreen.jsx`) with the EL NIÑO art, a progress bar and a
  short tagline before the store opens.
- **Store hero banner** at the top of the Discover page.
- **PS5 home screen art**: `app/sce_sys/icon0.png` (512x512), `pic0.dds` / `pic1.dds`
  (3840x2160 BC7) and `pic0.png` / `pic1.png`; the title shown on the home screen is **EL NIÑO STORE**
  (`app/sce_sys/param.json`, `app/app.json`).
- 28 UI languages stay in sync (`app/i18n/locales/*.json`).

### Web sources (PSPKG, DLPSGame, SuperPSX)
- New **Web** section (`app/web/WebScreen.jsx`, `app/state/web-games.js`) that reads:
  - `https://pspkg.com/ps5/`
  - `https://dlpsgame.com/category/ps5/`
  - `https://www.superpsx.com/category/ps5/`
- **One click, no verification step in the app**: pressing Download on a mirror puts the job
  straight into the download queue. The queue resolves the page on the console itself, tries the
  row's other mirrors in order, and never opens the console browser for a web job.
- **What to expect from the sites (checked 2026-12-24)**: the lists and game pages of all three
  sites load fine, but the file hosts are often gated. PSPKG download pages answered with a
  Cloudflare Turnstile check, DLPSGame's `downloadgameps3.net` links returned HTTP 403, and in the
  sampled SuperPSX rows the MoCha / 1fichier pages gave no direct link, Viki returned 403 and the
  FileKeeper mirror returned 404. In those cases the job ends as **failed** with a short message
  (`downloads.webVerify`); it never opens a browser. A mirror that works without a browser
  downloads normally.
- Web downloads show in the app's **Downloads** screen like catalog downloads; `.pkg` / `.fpkg`
  packages are handed to the console's Downloads/installer as before.

### Sounds
- Background music is removed (no `assets/bgm`, no music setting).
- New short PS4-style UI sounds in `app/assets/sounds/`: move/focus tick, click/confirm, back/cancel,
  L1/R1 page, error and notify.
- A quiet **idle ambient loop** (`app/ui/Ambient.jsx`) plays on the home screen after a few seconds
  without input and stops on the next button press.

### Mods & Cheats
- New **Mods & Cheats** section (`app/cheats/CheatsScreen.jsx`, `app/state/cheats.js`).
- It reads every game in the catalog plus every game installed on the console (`/user/app`) and
  finds cheat files by title ID and version.
- Cheat data comes from two public repositories:
  - [RDX-Sci01/HEN-PPSA-Cheats](https://github.com/RDX-Sci01/HEN-PPSA-Cheats) (PPSA-filtered JSON collection)
  - [etaHEN/PS5_Cheats](https://github.com/etaHEN/PS5_Cheats) (JSON index and files)
- A bundled index (`app/data/cheats-snapshot.js`) lists the files. Cheat names are fetched on demand
  and installed as JSON files to `/data/etaHEN/cheats/json/<file>` (the etaHEN path, original file
  name kept so title ID + version matching works).
- The game page has an **Include mods &amp; cheats** option (saved as `modsWithGame` in
  `settings.json`). When it is on and the title has cheats, the cheat files are installed along with
  the game download. A cheat failure never blocks the game download.

### Other
- Kept from earlier builds: paste-a-link box, FTP server in Settings (port 2121), `ftpsrv.elf`,
  `linkKey` URL hashing, settings backup/restore, 28 locales.
- **Upstream self-update is disabled** (`app/state/update.js`): upstream releases would overwrite
  this fork. Get new builds of EL NIÑO STORE from this repo's releases and install them by hand.
- The old in-store notice ("Folder installs will stop getting updates soon. Install the single-file
  version by hand") now points to this repo:
  `github.com/crazycoco1002-star/EL-NINO-STORE` (i18n key `browse.folderInstall`).

---

## Install

Requirements: a jailbroken PS5, and one of:
- **ShadowMount+** for the `.exfat` image method, or
- FTP / PS5Upload access to `/data/homebrew/` for the folder method.

### Method A — `.exfat` image with ShadowMount+ (recommended)
1. Get `PadrinoStore.exfat` from this repo's Releases (or from a local build, see below).
2. Copy it to an exFAT USB stick in a folder named `homebrew` at the root
   (`homebrew/PadrinoStore.exfat`).
3. Plug the stick into the PS5. ShadowMount+ mounts it and installs the app.
4. Open **EL NIÑO STORE** from the home screen.

### Method B — folder install (FTP / PS5Upload)
1. Get `update-app.zip` from Releases, or upload the local build folder
   `ps5-react/dist/PPSA99059`.
2. Put it at `/data/homebrew/PPSA99059` so that `eboot.bin`, `sce_sys/`, `data/`, `i18n/`,
   `assets/` sit inside `/data/homebrew/PPSA99059/`.
3. Keep `sce_sys/pic0.dds` and `sce_sys/pic1.dds` in place. Do not remove them.
4. Open **EL NIÑO STORE** from the home screen.

Notes:
- Files should be readable by the app; `chmod -R 0777 /data/homebrew/PPSA99059` is safe.
- Do not use the PS5Upload "restart home screen" action on firmware 14.23 to fix a stuck launch.
  The home screen does not come back by itself there. Reboot the console instead.
- Data written by the app lives in `/data/ps5-react/PPSA99059/` (`app.log`, `queue/`, `cache/`).

---

## Updates

Self-update from the upstream repository is disabled on purpose. To update, replace the app with a
new build from this repo:

- **Image install**: overwrite `PadrinoStore.exfat` on the USB stick, then let ShadowMount+ mount
  it again (remove the old home-screen icon first if it does not refresh).
- **Folder install**: close the app, replace `/data/homebrew/PPSA99059` with the new
  `update-app.zip` contents (or the new `dist/PPSA99059` folder).
- Existing settings, queue and cache in `/data/ps5-react/PPSA99059/` are kept.

---

## Status & known issues

Be honest with testers: **build11** (the build of this source) has **not** been verified on a console.

- **build8** (an earlier build of this fork) worked on the owner's PS5 (firmware 14.23): it opened,
  downloaded and ran for hours.
- **build9** did **not** start on that console: 16 launch attempts each timed out after 60 s, no
  `eboot.bin` process appeared and `app.log` had no new session. Engine logs and the ELF layout
  point to the cause: the bigger build moved the last LOAD segment past `0x08000000`
  (`eboot.elf` was 79 MB, LOAD5 at `0x88e5650`), and the installed copy had also lost
  `sce_sys/pic0.dds` and `sce_sys/pic1.dds`. The console refused the title before `main()` ran.
- After that failed launch, the console went into **Safe Mode** with error **CE-100016-8**. That
  followed remote **helper-stop / payload-restore / home-screen-restart** commands sent by the
  assistant, not anything in the store app. On 14.23, killing the home screen (`SceShellUI`) leaves
  the console without a home screen. Never use `home/restart` there.
- **build10** fixed the size and DDS defects, but its bundle had a broken `app/index.jsx`: the
  `App` shell was missing, so the loading screen would have handed over to an undefined `App`.
  **build11** restores the shell from upstream (with the Web and Mods & Cheats screens wired in)
  and carries these fixes:
  - `galaxy-bg.png` and `loading-bg.png` are resized to 1600x900, and the five large images
    (`galaxy-bg`, `loading-bg`, `ascii-dial`, `hero`, `cdn-card`) are baked as RGB565 instead of
    ARGB8888 (`app/assets.config.js`). `logo.png` keeps its alpha channel.
  - `sce_sys/pic0.dds` and `sce_sys/pic1.dds` now carry a valid DDS header (same fields as a
    stock PS5 store DDS) and are included in the build again.
  - Background music is removed from the bundle, so no `assets/bgm` folder ships.
  - Result: `eboot.bin` is 65.5 MB (build9: 77.7 MB, build8: 63.1 MB); the bundle contains `App`,
    `BrowseLayer`, `CheatsScreen` and the loading-screen gate. The last LOAD segment ends at
    `0x7ea71f8`, below `0x08000000` with about 1.35 MB of margin. `tools/verify.py` passes.
  - **On-console launch is still untested.** Install it on a spare console first and check
    `/data/ps5-react/PPSA99059/app.log` for a new session. If a folder install still hangs, make
    sure `sce_sys/pic0.dds` and `sce_sys/pic1.dds` exist under `/data/homebrew/PPSA99059/sce_sys/`.
- Cheat files are tied to **exact title ID + game version**. A cheat file for another version will
  not load in etaHEN. The app lists the versions it has.
- Only titles present in the two cheat repositories have cheats; many catalog games have none.
- Web mirrors can be blocked by Cloudflare. If a mirror cannot be resolved without a browser, the
  job fails with a message instead of opening the console browser. Try another mirror.

---

## Repository layout

| Path | What it is |
| --- | --- |
| `app/` | The store app: JSX screens, state modules, `data/` catalog, `assets/`, `sce_sys/` art and `app.json` |
| `app/state/web-games.js` | Parsers and fetchers for PSPKG, DLPSGame and SuperPSX |
| `app/state/link-download.js` | Builds download jobs from links and web mirrors |
| `app/state/download-queue.js` | The download queue (resolving, mirrors, installs) |
| `app/state/cheats.js`, `app/data/cheats-snapshot.js` | Mods & Cheats data: snapshot index, fetch, install helpers |
| `app/cheats/CheatsScreen.jsx` | Mods & Cheats screen |
| `app/ui/sounds.js`, `app/ui/Ambient.jsx`, `app/assets/sounds/` | PS4-style UI sounds and idle ambient |
| `app/ui/LaunchScreen.jsx`, `app/ui/Sidebar.jsx`, `app/ui/Logo.jsx`, `app/ui/Icon.jsx` | Branding and shell |
| `app/i18n/locales/*.json` | 28 locale files; keep the same keys in every file (`i18n/locales.test.mjs` checks this) |
| `ps5-react/` | The framework (native host, embedded React runtime, build tools) |
| `packaging/` | `make-exfat.sh`, `build.sh`, `setup.sh` |
| `docs/` | Static landing page for GitHub Pages |
| `tools/` | Catalog, link and snapshot helper scripts |
| `.github/workflows/build.yml` | CI: builds, packages and publishes releases on every push to `main` |

---

## Build from source

The build runs on Linux (Ubuntu 24.04 is what CI and the owner's WSL use) with LLVM 18.

```sh
# once: packages and the framework's Python deps
sudo apt-get install -y clang-18 llvm-18 llvm-18-dev cmake ninja-build nodejs npm python3-venv \
  zlib1g-dev build-essential pkg-config unzip zip curl zstd exfatprogs exfat-fuse nasm
python3 -m venv .venv && .venv/bin/pip install -r ps5-react/requirements.txt

# PS5 build (about 4-5 minutes the first time; downloads toolchains on the first run)
cd ps5-react
python3 tools/build_ps5.py --app-dir ../app --llvm /usr/bin

# package the .exfat image (optional; needs sudo for the loop mount)
sudo ../packaging/make-exfat.sh dist/PPSA99059 PadrinoStore.exfat PADRINO
```

On the owner's WSL setup the app source is synced to `/root/padrino/app` and the framework lives in
`/root/padrino/ps5-react`; the same command is used with `--app-dir /root/padrino/app`.

Useful checks:

```sh
# app tests (no toolchain needed). Node 18: --experimental-default-type=module makes .js files ESM.
# run from the app/ directory:
node --experimental-default-type=module --test \
  state/web-games.test.mjs state/link-download.test.mjs \
  state/remote-control.test.mjs state/cheats.test.mjs i18n/locales.test.mjs
# or all of the app's tests (the shell expands the globs):
node --experimental-default-type=module --test state/*.test.mjs downloads/*.test.mjs i18n/*.test.mjs ui/*.test.mjs game/*.test.mjs

# verify the built title (metadata, icon, ELF segments, SELF integrity, hashes, ZIP)
cd ps5-react && python3 tools/verify.py PPSA99059
```

> Keep `app/package.json` out of the sync if you mirror the owner's WSL tree; it must stay
> `{"type":"module","private":true}` there for the bundler. Write JSON files as UTF-8 **without**
> a BOM and with LF line endings.

CI: every push to `main` builds, packages and publishes a release (tag `v1.<run>`), with
`PadrinoStore.exfat`, `update.zip` and `update-app.zip`. A manual run from the Actions tab builds any
branch. Pushing to this fork's `main` will therefore publish releases from this fork's CI.

---

## Contributing

This fork is meant to be easy for a friend to pick up.

1. Fork or branch from `main`: `git checkout -b feature/<short-name>`.
2. Change code under `app/` (screens are `app/<section>/`, state logic is `app/state/`).
3. Run the tests above. For i18n changes, add the new keys to **all 28** files in
   `app/i18n/locales/` (English is the source of truth; `locales.test.mjs` checks parity).
4. Open a pull request against `crazycoco1002-star/EL-NINO-STORE`'s `main` with a short note of what
   you tested (and on which firmware, if on a console).

Common edits:
- **Add or fix a web source**: `app/state/web-games.js` (parsers/fetchers, with saved-page fixtures
  in `app/state/web-games.test.mjs`) and `app/state/link-download.js` for how jobs are enqueued.
- **Download queue behavior**: `app/state/download-queue.js` and its `state/download-queue-*.test.mjs`.
- **Mods & Cheats list**: regenerate `app/data/cheats-snapshot.js` from the two cheat repos (see the
  header of `app/state/cheats.js`) and adjust `app/cheats/CheatsScreen.jsx` for UI.
- **Colors / branding**: `app/ui/colors.js`, `app/ui/tokens.js`, `app/assets/logo.png`,
  `app/sce_sys/*`.
- **Sounds**: replace WAV files in `app/assets/sounds/` (keep the same format; see
  `ui/sounds.js` for the file names) — they are baked into the binary at build time.
- **Home-screen text/art**: `app/sce_sys/param.json`, `app/sce_sys/icon0.png`, `pic0.dds`, `pic1.dds`.

Please do not commit build output (`dist/`, `.build/`, `.deps/`, `*.exfat`, `*.zip` are ignored).

---

## Credits

- **Padrino Store** — [B4ckd0orl](https://github.com/B4ckd0orl/Padrino-Store), the upstream project
  this fork is based on (catalog, downloads, updater, 28 locales).
- **ps5-react** — [half144 and contributors](https://github.com/half144/ps5-react), the framework the
  app runs on (native PS5 host, embedded React runtime, build toolchain).
- **Cheat data** — [RDX-Sci01/HEN-PPSA-Cheats](https://github.com/RDX-Sci01/HEN-PPSA-Cheats) (PPSA
  mirror of the HEN cheat collection), [etaHEN/PS5_Cheats](https://github.com/etaHEN/PS5_Cheats),
  [GoldHEN/GoldHEN_Cheat_Repository](https://github.com/GoldHEN/GoldHEN_Cheat_Repository) and
  [TeeKay87/HEN-Cheats-Collection](https://github.com/TeeKay87/HEN-Cheats-Collection). Cheats belong
  to their authors; the app only downloads the public JSON files.
- **Testers** of the owner's console and everyone in the PS5 homebrew scene.
- Background music "Morning Coffee" was used in earlier builds and has been removed from this fork.

## License

The fork keeps the upstream license: **GPL-3.0-or-later**, with the additional attribution term in
`LICENSE-ATTRIBUTION` (see `ps5-react/LICENSE`). Files carry the upstream copyright headers
(`half144 and PS5 React contributors`, Padrino Store authors). Keep those headers in files you edit.

<p align="center">
  <img src="app/sce_sys/icon0.png" width="72" alt="EL NIÑO STORE">
</p>
<p align="center">
  <sub>EL NIÑO STORE is a non-profit homebrew project. PlayStation and PS5 are trademarks of Sony
  Interactive Entertainment. This project is not affiliated with or endorsed by Sony.</sub>
</p>
