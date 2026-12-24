// reconstructed from the esbuild bundle in eboot.bin

import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { AppRegistry, FileSystem, FocusScope, Image, ReleaseImages, View } from '@ps5-react/core';
import { BrowsePage } from './browse/BrowsePage.jsx';
import { DownloadsScreen } from './downloads/DownloadsScreen.jsx';
import { FilesScreen } from './files/FilesScreen.jsx';
import { ForgeScreen } from './forge/ForgeScreen.jsx';
import { GameScreen } from './game/index.jsx';
import { HomebrewGame, HomebrewScreen } from './homebrew/HomebrewScreen.jsx';
import { WebScreen } from './web/WebScreen.jsx';
import { CheatsScreen } from './cheats/CheatsScreen.jsx';
import { LocaleProvider, useLocale } from './i18n/index.js';
import { SearchScreen } from './search/index.jsx';
import { NO_FILTERS, getGame, mergeZstdNow, warmCovers } from './state/catalog.js';
import { fetchUpdate } from './state/catalog-update.js';
import { cancellation } from './state/download-sources.js';
import { backgroundHold, backgroundRelease } from './state/net-turn.js';
import { downloadQueue, storageRoots } from './state/downloads.js';
import { repair } from './state/repair.js';
import { fetchZstdFeed } from './state/zstd-feed.js';
import { forgeEngine } from './state/forge-live.js';
import { isHomebrewId } from './state/homebrew.js';
import { NavProvider, useIsImmersive, useNavActions, useNavState } from './state/nav.jsx';
import { StoreFreeze, StoreProvider, useStoreActions, useStoreState } from './state/store.jsx';
import { Sidebar, SIDEBAR_W } from './ui/Sidebar.jsx';
import { SettingsScreen } from './ui/SettingsScreen.jsx';
  import { Legend } from './ui/Legend.jsx';
  import { Ambient } from './ui/Ambient.jsx';
  import { UpdateDialog } from './ui/UpdateDialog.jsx';
  import { CaptureLayer } from './downloads/CaptureLayer.jsx';
  import { LaunchScreen } from './ui/LaunchScreen.jsx';
  import galaxyBg from './assets/galaxy-bg.png';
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
    // A homebrew app's page reads its file from the catalog first, and says so when the app is gone.
    if (screen2.name === "game" && isHomebrewId(screen2.id)) return /* @__PURE__ */ (0, jsx)(HomebrewGame, { game: getGame(screen2.id), download: screen2.download, onBack: pop, onOpenGame: openCard });
    if (screen2.name === "game") return /* @__PURE__ */ (0, jsx)(GameScreen, { game: getGame(screen2.id), download: screen2.download, onBack: pop, onOpenGame: openCard });
    if (screen2.name === "downloads") return /* @__PURE__ */ (0, jsx)(DownloadsScreen, { onBack: pop, onBrowse: () => showLibrary(NO_FILTERS, "newest", "spotlight:cta", "discover"), onOpenGame: openGame });
    if (screen2.name === "web") return /* @__PURE__ */ (0, jsx)(WebScreen, { onBack: pop });
    if (screen2.name === "cheats") return /* @__PURE__ */ (0, jsx)(CheatsScreen, { onBack: pop, onOpenGame: openCard });
    if (screen2.name === "files") return /* @__PURE__ */ (0, jsx)(FilesScreen, { onBack: pop });
    if (screen2.name === "compress") return /* @__PURE__ */ (0, jsx)(ForgeScreen, { onBack: pop });
    if (screen2.name === "settings") return /* @__PURE__ */ (0, jsx)(SettingsScreen, { onBack: pop });
    return /* @__PURE__ */ (0, jsx)(SearchScreen, { onBack: pop, onOpenGame: openCard });
  }
  function BrowseLayer({ shown }) {
    const { rtl } = useLocale();
    const side = rtl ? { left: 0, right: SIDEBAR_W } : { left: SIDEBAR_W, right: 0 };
    // The store front stays mounted under every other screen; while hidden it lets its images go (the
    // decoded cache keeps them until another screen needs the room), so a game page or the Homebrew page
    // is not left fighting a full cache for its own.
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute", top: 0, bottom: 60, ...side }, shown ? null : { display: "none" }], children: /* @__PURE__ */ (0, jsx)(ReleaseImages, { when: !shown, children: /* @__PURE__ */ (0, jsx)(StoreFreeze, { frozen: !shown, children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "page", autoFocus: true, inert: !shown, children: /* @__PURE__ */ (0, jsx)(BrowsePage, {}) }) }) }) });
  }
  // The Homebrew page stays mounted while an app opened from it is on top, hidden like the store front,
  // so Back finds it as it was left: its filter, its scroll and the card focus came from.
  function HomebrewLayer({ shown }) {
    const { rtl } = useLocale();
    const { pop } = useNavActions();
    const side = rtl ? { left: 0, right: SIDEBAR_W } : { left: SIDEBAR_W, right: 0 };
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute", top: 0, bottom: 60, ...side }, shown ? null : { display: "none" }], children: /* @__PURE__ */ (0, jsx)(ReleaseImages, { when: !shown, children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "homebrew-page", inert: !shown, children: /* @__PURE__ */ (0, jsx)(HomebrewScreen, { onBack: pop }) }) }) });
  }
  // When the store took its first breath, so its start is measured rather than guessed at: a change
  // that makes it slower should show up in this line.
  var STARTED = Date.now();
  var WARM_DELAY_MS = 1e4;
  // The store's own tidy-up, once the screens are up (frente 5.1).
  var SWEEP_DELAY_MS = 3e4;
  var UPDATE_DELAY_MS = 2e4;
  // A background fetch fired again after a resolution cancelled it (state/net-turn.js).
  var TURN_RETRY_MS = 3e3;
  // The startup notice's marker: the version that saw it, in its own file under /data.
  // The loading screen stands before the store itself: it runs once per launch and mounts the app
  // when its bar is full (ui/LaunchScreen.jsx).
  function Gate() {
    const [ready, setReady] = (0, useState)(false);
    return ready ? /* @__PURE__ */ (0, jsx)(App, {}) : /* @__PURE__ */ (0, jsx)(LaunchScreen, { onDone: () => setReady(true) });
  }
  // The console shows sce_sys/pic1 while the app starts; this is the first frame: the blue galaxy
  // behind every screen, the idle ambience above the Gate, and then the loading screen.
  function Boot() {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: 1920, height: 1080, backgroundColor: "#070b22" }, children: [
      /* @__PURE__ */ (0, jsx)(Image, { source: galaxyBg, resizeMode: "cover", style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#070b2273" } }),
      // The idle ambience lives above the Gate (ui/Ambient.jsx): it starts after a few seconds without
      // input and stops on the first button press.
      /* @__PURE__ */ (0, jsx)(Ambient, {}),
      /* @__PURE__ */ (0, jsx)(LocaleProvider, { children: /* @__PURE__ */ (0, jsx)(StoreProvider, { children: /* @__PURE__ */ (0, jsx)(NavProvider, { children: /* @__PURE__ */ (0, jsx)(Gate, {}) }) }) })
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
