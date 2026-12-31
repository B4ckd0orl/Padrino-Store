// reconstructed from the esbuild bundle in eboot.bin

import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { AppRegistry, FileSystem, FocusScope, ReleaseImages, View } from '@ps5-react/core';
import { BrowsePage } from './browse/BrowsePage.jsx';
import { DownloadsScreen } from './downloads/DownloadsScreen.jsx';
import { FilesScreen } from './files/FilesScreen.jsx';
import { ForgeScreen } from './forge/ForgeScreen.jsx';
import { GameScreen } from './game/index.jsx';
import { HomebrewGame, HomebrewScreen } from './homebrew/HomebrewScreen.jsx';
import { LocaleProvider, useLocale } from './i18n/index.js';
import { SearchScreen } from './search/index.jsx';
import { NO_FILTERS, getGame, mergeZstdNow, warmCovers } from './state/catalog.js';
import { fetchUpdate } from './state/catalog-update.js';
import { debug } from './state/debug-log.js';
import { cancellation } from './state/download-sources.js';
import { backgroundHold, backgroundRelease } from './state/net-turn.js';
import { downloadQueue, storageRoots } from './state/downloads.js';
import { repair } from './state/repair.js';
import { fetchZstdFeed } from './state/zstd-feed.js';
import { forgeEngine } from './state/forge-live.js';
import { isHomebrewId } from './state/homebrew.js';
import { NavProvider, useIsImmersive, useNavActions, useNavState } from './state/nav.jsx';
import { loadList, saveList } from './state/saved.js';
import { StoreFreeze, StoreProvider, useStoreActions, useStoreState } from './state/store.jsx';
import { Sidebar, SIDEBAR_W } from './ui/Sidebar.jsx';
import { SettingsScreen } from './ui/SettingsScreen.jsx';
import { TopBar } from './ui/TopBar.jsx';
import { Background } from './ui/Background.jsx';
import { ErrorBoundary } from './ui/ErrorBoundary.jsx';
import { TOPBAR_H } from './ui/tokens.js';
  import { Legend } from './ui/Legend.jsx';
  import { Bgm } from './ui/Bgm.jsx';
  import { UpdateDialog } from './ui/UpdateDialog.jsx';
  import { CaptureLayer } from './downloads/CaptureLayer.jsx';
  import { StartupNotice } from './ui/StartupNotice.jsx';
  import { useInterfaceHaptics } from './ui/haptics.js';
  import { useInterfaceSounds } from './ui/sounds.js';
  import { useShowLibrary } from './ui/useSections.js';
  import { games, twins } from './data/catalog.js';
  import { VERSION } from './version.js';
  import { BUILD } from './build.js';

  function Screen({ screen: screen2 }) {
    const { openGame, pop } = useNavActions();
    // The store's state, its feed tick among it: a feed merged while a game page or the search
    // screen is on top redraws it here — the page's rows and ZSTD mark, the search's cards.
    useStoreState();
    // "Browse games" on an empty Downloads opens the store front as Discover does, whatever section
    // (Favorites, Top rated) the store was left on.
    const showLibrary = useShowLibrary();
    const openCard = (game) => openGame(game.id, `card:${game.id}`);
    // A screen that throws while it is drawn must leave the player a working app instead of a
    // closed one: the boundary rebuilds the screen once and writes what failed to app.log, with
    // no notice and no buttons (ui/ErrorBoundary.jsx). It mounts inside this component, so the
    // key on the wrapper below remounts it with every screen and a caught failure never leaks
    // into the next one.
    let content;
    // A homebrew app's page reads its file from the catalog first, and says so when the app is gone.
    if (screen2.name === "game" && isHomebrewId(screen2.id)) content = /* @__PURE__ */ (0, jsx)(HomebrewGame, { game: getGame(screen2.id), download: screen2.download, onBack: pop, onOpenGame: openCard });
    else if (screen2.name === "game") content = /* @__PURE__ */ (0, jsx)(GameScreen, { game: getGame(screen2.id), download: screen2.download, onBack: pop, onOpenGame: openCard });
    else if (screen2.name === "downloads") content = /* @__PURE__ */ (0, jsx)(DownloadsScreen, { onBack: pop, onBrowse: () => showLibrary(NO_FILTERS, "newest", "spotlight:cta", "discover"), onOpenGame: openGame });
    else if (screen2.name === "files") content = /* @__PURE__ */ (0, jsx)(FilesScreen, { onBack: pop });
    else if (screen2.name === "compress") content = /* @__PURE__ */ (0, jsx)(ForgeScreen, { onBack: pop });
    else if (screen2.name === "settings") content = /* @__PURE__ */ (0, jsx)(SettingsScreen, { onBack: pop });
    else content = /* @__PURE__ */ (0, jsx)(SearchScreen, { onBack: pop, onOpenGame: openCard });
    return /* @__PURE__ */ (0, jsx)(ErrorBoundary, { name: `screen:${screen2.name}`, children: content });
  }
  function BrowseLayer({ shown }) {
    const { rtl } = useLocale();
    const side = rtl ? { left: 0, right: SIDEBAR_W } : { left: SIDEBAR_W, right: 0 };
    // The store front stays mounted under every other screen; while hidden it lets its images go (the
    // decoded cache keeps them until another screen needs the room), so a game page or the Homebrew page
    // is not left fighting a full cache for its own.
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute", top: TOPBAR_H, bottom: 60, ...side }, shown ? null : { display: "none" }], children: /* @__PURE__ */ (0, jsx)(ReleaseImages, { when: !shown, children: /* @__PURE__ */ (0, jsx)(StoreFreeze, { frozen: !shown, children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "page", autoFocus: true, inert: !shown, children: /* @__PURE__ */ (0, jsx)(BrowsePage, {}) }) }) }) });
  }
  // The Homebrew page stays mounted while an app opened from it is on top, hidden like the store front,
  // so Back finds it as it was left: its filter, its scroll and the card focus came from.
  function HomebrewLayer({ shown }) {
    const { rtl } = useLocale();
    const { pop } = useNavActions();
    const side = rtl ? { left: 0, right: SIDEBAR_W } : { left: SIDEBAR_W, right: 0 };
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute", top: TOPBAR_H, bottom: 60, ...side }, shown ? null : { display: "none" }], children: /* @__PURE__ */ (0, jsx)(ReleaseImages, { when: !shown, children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "homebrew-page", inert: !shown, children: /* @__PURE__ */ (0, jsx)(HomebrewScreen, { onBack: pop }) }) }) });
  }
  // When the store took its first breath, so its start is measured rather than guessed at: a change
  // that makes it slower should show up in this line.
  var STARTED = Date.now();
  // The cover warm starts once the first screens are up but well before they are scrolled through:
  // the covers the player sees on Discover are fetched while they are still looking at the splash
  // (state/catalog.js warmCovers warms those first).
  var WARM_DELAY_MS = 2.5e3;
  // The store's own tidy-up, once the screens are up (frente 5.1).
  var SWEEP_DELAY_MS = 3e4;
  var UPDATE_DELAY_MS = 2e4;
  // A background fetch fired again after a resolution cancelled it (state/net-turn.js).
  var TURN_RETRY_MS = 3e3;
  // The startup notice's marker: the version that saw it, in its own file under /data.
  var NOTICE_FILE = "notice.json";
  function App() {
    useInterfaceSounds();
    useInterfaceHaptics();
    const { bumpFeed } = useStoreActions();
    (0, useEffect)(() => {
      debug(`[startup] first screen after ${Date.now() - STARTED} ms`);
      // The cover warm starts once the first screens are up (state/catalog.js warmCovers), so its
      // background connections do not compete with the very first frames, while the covers the
      // player is looking at are already on their way.
      const id = setTimeout(warmCovers, WARM_DELAY_MS);
      // The catalog's update for the next launch, read once the app has settled: no list changes
      // under the player. The ZSTD feed comes after it, so the two requests never overlap (native
      // network_api.cpp refuses a burst). Both take their turn (state/net-turn.js): fired late
      // while a link resolution runs, and cancelled to be fired again if one starts mid-request,
      // so a download the player begins never queues behind them.
      const background = (run, delay) => {
        let timer = 0;
        const arm = (ms) => {
          timer = setTimeout(fire, ms);
        };
        const fire = async () => {
          const { signal, cancel } = cancellation();
          if (!backgroundHold(cancel)) return arm(TURN_RETRY_MS);
          try {
            await run(signal);
          } catch {
            // The fetch logs its own failure; only an abort fires it again.
          } finally {
            backgroundRelease(cancel);
          }
          if (signal.aborted) arm(TURN_RETRY_MS);
        };
        arm(delay);
        return () => clearTimeout(timer);
      };
      const update = background((signal) => fetchUpdate(signal), UPDATE_DELAY_MS);
      const zstd = background(async (signal) => {
        await fetchZstdFeed(signal);
        // The feed kept for the next launch joins this session's lists too: whatever it changed
        // (state/catalog.js mergeZstdNow) is announced with the store's feed tick, and every list
        // that reads the store's state draws the rows, chips and games it gained. Nothing new in
        // the feed means nothing is redrawn.
        if (!signal.aborted && mergeZstdNow()) bumpFeed();
      }, UPDATE_DELAY_MS + 5e3);
      // The store's own tidy-up (frente 5.1): partial files of downloads that are gone, and state the
      // reader had to move aside (state/repair.js). It only touches what no job in the queue owns, so
      // a download in progress keeps its files however old they are.
      const sweep = background(async () => {
        const roots = storageRoots();
        const dirs = roots.flatMap((root) =>
          ["downloads/files", "downloads/packages", "downloads/extracted"].map((sub) => `${root}/${sub}`));
        // Where a split download stages its parts before they are assembled (state/repair.js). They
        // are not in the folders above, so a sweep that knew only those left every dead set behind.
        const sets = roots.map((root) => `${root}/downloads/sets`);
        let owned = [];
        let jobs = [];
        try {
          // The queue's own list, not a snapshot: a copy would swallow the jobs the repair takes out
          // of it, which is why this used to pass `jobs: []` and clean half of nothing.
          jobs = downloadQueue().jobs();
          owned = jobs.flatMap((job) =>
            [job.artifact?.destination, job.downloadDestination].filter(Boolean));
        } catch (failure) {
          // Without the queue's list the sweep sees no owner and could take a live download's
          // partials: said out loud instead of sweeping blind.
          console.log(`[startup] the queue could not be asked what it owns: ${failure.message}`);
        }
        const done = await repair({ fs: FileSystem, dirs, sets, owned, jobs, stateDir: `${roots[0]}/padrino-store` });
        if (done.any) debug(`[startup] swept ${done.removed.length} leftover file(s), ${done.freedBytes} bytes`);
      }, SWEEP_DELAY_MS);
      return () => {
        clearTimeout(id);
        update();
        zstd();
        sweep();
      };
    }, []);
    // poll gives back the original when the engine is done with it, keeps forge.json honest and
    // lets the console sleep again. The screen subscribes for its progress; this subscription is
    // what keeps that one loop running for as long as the store is open.
    (0, useEffect)(() => forgeEngine().subscribe(() => {}), []);
    const { stack, top } = useNavState();
    const onBrowse = top.name === "browse";
    const onHomebrew = top.name === "homebrew";
    const keepHomebrew = stack.some((screen2) => screen2.name === "homebrew");
    const key = top.name === "game" ? `game:${top.id}` : top.name;
    const immersive = useIsImmersive();
    const { rtl } = useLocale();
    const side = rtl ? { left: 0, right: SIDEBAR_W } : { left: SIDEBAR_W, right: 0 };
    return (
      // Arabic and Urdu mirror every row and right-align every paragraph from here.
      /* @__PURE__ */ (0, jsxs)(View, { style: [{ width: 1920, height: 1080, backgroundColor: "#06080a" }, { direction: rtl ? "rtl" : "ltr" }], children: [
        /* @__PURE__ */ (0, jsx)(Background, {}),
        /* @__PURE__ */ (0, jsxs)(Sidebar, { children: [
          /* @__PURE__ */ (0, jsx)(TopBar, {}),
          /* @__PURE__ */ (0, jsx)(BrowseLayer, { shown: onBrowse }),
          keepHomebrew ? /* @__PURE__ */ (0, jsx)(HomebrewLayer, { shown: onHomebrew }) : null,
          onBrowse || onHomebrew ? null : (
            // No background of its own: the root's canvas shows through, so a screen change does not
            // fill the whole screen twice. `screen` lets the sidebar's Into return to where it was left.
            /* @__PURE__ */ (0, jsx)(View, { style: immersive ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } : top.name === "downloads" || top.name === "files" || top.name === "compress" || top.name === "settings" ? [{ position: "absolute", top: TOPBAR_H, bottom: 0 }, side] : [{ position: "absolute", top: TOPBAR_H, bottom: 60 }, side], children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "screen", children: /* @__PURE__ */ (0, jsx)(Screen, { screen: top }) }) }, key)
          ),
          immersive ? null : /* @__PURE__ */ (0, jsx)(Legend, { screen: top.name, style: side }),
          /* @__PURE__ */ (0, jsx)(UpdateDialog, {}),
          // The capture dialog is the app's, not the game page's: it follows the download across
          // screens (downloads/CaptureLayer.jsx, 2026-12-18).
          /* @__PURE__ */ (0, jsx)(CaptureLayer, {})
        ] })
      ] })
    );
  }
  // The notice stands before the store itself: it mounts instead of the app, so nothing behind it —
  // the update dialog among it, which mounts a few seconds in — can take focus while it is up.
  // Shown when there is no marker (a fresh install) or the marker holds another version (an
  // update); the CI stamps a new VERSION on every release, so each install and each update shows
  // it exactly once and the relaunch after CONTINUAR goes straight in.
  function Gate() {
    const [shown, setShown] = (0, useState)(() => loadList(NOTICE_FILE, "startup notice").version !== VERSION);
    if (!shown) return /* @__PURE__ */ (0, jsx)(App, {});
    return /* @__PURE__ */ (0, jsx)(StartupNotice, { onDone: () => {
      saveList(NOTICE_FILE, "startup notice", { seen: true, version: VERSION });
      setShown(false);
    } });
  }
  // The console shows sce_sys/pic0.png during launch, so this is the only screen the player
  // ever waits on: the Gate shows the startup notice while this build has not been seen, and
  // mounts the store straight after.
  function Boot() {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: 1920, height: 1080, backgroundColor: "#06080a" }, children: [
      // The music lives above the Gate: it plays while the startup notice is up and never unmounts
      // on the way into the store (Bgm.jsx: unmounting closes the player).
      /* @__PURE__ */ (0, jsx)(Bgm, {}),
      // The store-wide boundary: whatever throws before the first screen — or under it, where no
      // screen's own boundary stands — is logged and rebuilt instead of closing the app, and it
      // guards every provider under it — StoreProvider, NavProvider and the Gate — together
      // (ui/ErrorBoundary.jsx).
      /* @__PURE__ */ (0, jsx)(LocaleProvider, { children: /* @__PURE__ */ (0, jsx)(ErrorBoundary, { name: "store", children: /* @__PURE__ */ (0, jsx)(StoreProvider, { children: /* @__PURE__ */ (0, jsx)(NavProvider, { children: /* @__PURE__ */ (0, jsx)(Gate, {}) }) }) }) })
    ] });
  }
  // Which build wrote this session of app.log: a draft rebuilt with the same version is otherwise
  // indistinguishable from the one before it.
  console.log(`[padrino] version ${VERSION} build ${BUILD.commit}${BUILD.built ? ` ${BUILD.built}` : ""}`);
  // The same files at another cluster size make an image of another size, so what app.log says about
  // the image is how a console test tells two drafts of one version apart. The free space is the
  // image's own slack, and the app reads its catalog files from this volume.
  try {
    const image = FileSystem.diskUsage(FileSystem.appDir);
    console.log(`[padrino] image ${FileSystem.appDir}: ${(image.total / 1048576).toFixed(0)} MiB total, ` +
      `${((image.total - image.free) / 1048576).toFixed(0)} MiB in use, ${(image.free / 1048576).toFixed(0)} MiB free`);
  } catch (error) {
    console.log(`[padrino] image ${FileSystem.appDir}: usage not read: ${error.message}`);
  }
  // What the lists hold after the nightly update, if one was kept: a build whose catalog did not
  // arrive intact otherwise looks like a working one with games missing.
  console.log(`[padrino] catalog: ${games.length} games, ${twins.length} editions`);
  AppRegistry.registerComponent("padrino-store", () => () => /* @__PURE__ */ (0, jsx)(Boot, {}));
