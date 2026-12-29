// Padrino Store — Settings screen: full-width rail (categories) + detail pane.
// Replaces the old SideSheet overlay with a console-native layout.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { chooseLanguage, languageChoice, systemLocale, useT } from '../i18n/index.js';
import { formatPercent2 } from '../i18n/core.js';
import { LOCALES } from '../i18n/locales.js';
import { exportBackup } from '../state/backup.js';
import { inspect, repair } from '../state/repair.js';
import { reset } from '../state/reset.js';
import { formatBytes } from '../state/size.js';
import { setDownloadRoot, useDownloadRoot } from '../state/download-root.js';
import { downloadQueue, driveShortName, storageRoots } from '../state/downloads.js';
import { replaceRecent, useRecent } from '../state/recent.js';
import { replaceSearches, useSearchHistory } from '../search/history.js';
import { useStoreActions, useWishlist } from '../state/store.jsx';
import { BackupList } from './BackupSheet.jsx';
import { setBgm, useBgm } from './Bgm.jsx';
import { FocusRing } from './FocusRing.jsx';
import { Icon } from './Icon.jsx';
import { colors } from './colors.js';
import { EASE_OUT } from './ease.js';
import { LEVELS, setVibrationLevel, useVibrationLevel } from './haptics.js';
import { setLightBarEnabled, useLightBarEnabled } from './lightBar.js';
import { LIMITS, setSpeedLimit, useSpeedLimit } from '../state/speed-limit.js';
import { CONNECTIONS, setConnections, useConnections } from '../state/connections.js';
import { setDeletePackages, useDeletePackages } from '../state/package-cleanup.js';
import { MODES, setPkgMode, usePkgMode } from '../state/pkg-mode.js';
import { setAutoPowerOff, useAutoPowerOff } from '../state/auto-power-off.js';
import { ASKS, ORIGINAL, setForgeAsk, setForgeOriginal, useForgeState } from '../state/forge-ask.js';
import { playError, playNotify } from './sounds.js';
import { GUTTER, HAIRLINE, HAIRLINE_FOCUS, RADIUS_CARD, RADIUS_PILL, ROW_H, SEGMENT_H } from './tokens.js';
import { ButtonHints } from './ButtonHints.jsx';
import { HINT } from './Legend.jsx';
import { FileSystem, FocusScope, Linking, ScrollView, Text, View, motion, transitions, useIsFocused } from '@ps5-react/core';

  var nameOf = (code) => LOCALES.find((locale2) => locale2.code === code).name;
  var listAnim = { hidden: {}, shown: { transition: { staggerChildren: 0.04, delayChildren: 0.08 } } };
  var itemAnim = { hidden: { opacity: 0, y: 12 }, shown: { opacity: 1, y: 0, transition: transitions.panel } };
  var SETTINGS_HINTS = [HINT.select, HINT.back];
  // The broken-link report: the settings screen cannot know which link failed, so it opens the
  // store's own form straight away and the form asks for the game and the address.
  var REPORT_URL = "https://github.com/B4ckd0orl/Padrino-Store/issues/new?template=broken-link.yml&title=%5BBroken%20link%5D%20";

  // A row of the left rail. `armed` serves the one rail row that is an action rather than a
  // category -- "repair the store", now in the rail -- and has to say, in the same two-press way
  // "start over" does, that the next press will actually do something.
  function CategoryRow({ icon, label, detail: detail2, current, focusKey, autoFocus, onPress, onBlur, armed }) {
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, autoFocus, onPress, onBlur, style: (_state) => [
      { position: "relative", height: ROW_H, flexDirection: "row", alignItems: "center", gap: 14, borderRadius: RADIUS_CARD, paddingHorizontal: 18, marginHorizontal: 12, marginBottom: 4 },
      current ? { backgroundColor: colors.surface2 } : null,
      _state.focused && !current ? { backgroundColor: colors.surface } : null,
      armed ? { backgroundColor: colors.accent } : null
    ], children: [
      current && !armed ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 14, bottom: 14, left: 0, width: 3, borderRadius: 2, backgroundColor: colors.accent } }) : null,
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 20, color: armed ? colors.accentFg : current || focused ? colors.accent : colors.subtle }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 2 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: armed ? colors.accentFg : current ? colors.fg : focused ? colors.fg : colors.muted, numberOfLines: 1 }, children: label }),
        detail2 ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 17, color: armed ? "#04120acc" : colors.subtle, numberOfLines: 1 }, children: detail2 }) : null
      ] })
    ] });
  }

  // How long a press of "start over" stays armed to press again. The same shape as the downloads'
  // own delete (downloads/DownloadRow.jsx ARM_MS): long enough to press twice, short enough that a
  // player who walks away and comes back is asked again.
  var ARM_RESET_MS = 3e3;

  function FlatRow({ focusKey, autoFocus, onPress, onBlur, children, armed }) {
    return /* @__PURE__ */ (0, jsx)(View, { focusKey, autoFocus, onPress, onBlur, style: (_state) => [
      { position: "relative", minHeight: ROW_H, flexDirection: "row", alignItems: "center", borderRadius: RADIUS_CARD, paddingHorizontal: 18, paddingVertical: 14, borderWidth: 1, borderColor: armed ? colors.accent : HAIRLINE },
      _state.focused ? { backgroundColor: colors.surface2, borderColor: HAIRLINE_FOCUS } : null,
      armed ? { backgroundColor: colors.accent } : null
    ], children: [/* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }), children] });
  }

  function LanguageFace({ name, detail: detail2, checked, onAccent }) {
    const focused = useIsFocused();
    const nameInk = onAccent ? colors.accentFg : "#f2f6f4";
    const detailInk = onAccent ? "#04120acc" : focused ? colors.fg : colors.muted;
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 2 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: nameInk }, children: name }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 19, lineHeight: 26 }, { color: detailInk }], children: detail2 })
      ] }),
      checked ? /* @__PURE__ */ (0, jsx)(Icon, { name: "check", color: onAccent ? colors.accentFg : colors.accent }) : /* @__PURE__ */ (0, jsx)(View, { style: { width: 24, height: 24 } })
    ] });
  }

  function LanguageRow({ code, name, detail: detail2, checked, onPress }) {
    return /* @__PURE__ */ (0, jsx)(FlatRow, { focusKey: `language:${code}`, onPress, armed: checked, children: /* @__PURE__ */ (0, jsx)(LanguageFace, { name, detail: detail2, checked, onAccent: checked }) });
  }

  function SpeedSegment({ limit, chosen }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:speed:${limit}`, autoFocus: chosen, onPress: () => setSpeedLimit(limit), style: { position: "relative", flex: limit ? 1 : 2, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: limit ? String(limit) : t2("settings.speedUnlimited") }) })
    ] });
  }

  function SpeedLimit() {
    const t2 = useT();
    const limit = useSpeedLimit();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.speedLimit") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: limit ? t2("units.speed", { n: String(limit) }) : t2("settings.speedUnlimited") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.speedLimitDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: LIMITS.map((value) => /* @__PURE__ */ (0, jsx)(SpeedSegment, { limit: value, chosen: value === limit }, value)) })
    ] });
  }

  // One value of the connections selector (state/connections.js): the four the engine takes, the
  // chosen one on the accent, written to settings.json the moment it is pressed.
  function ConnectionsSegment({ value, chosen }) {
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:connections:${value}`, autoFocus: chosen, onPress: () => setConnections(value), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: String(value) }) })
    ] });
  }

  // How many parallel connections one download opens (state/connections.js), laid out like the
  // speed limit beside it: the four values in view, the current one on the right of the heading.
  function Connections() {
    const t2 = useT();
    const value = useConnections();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.connections") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: String(value) })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.connectionsDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: CONNECTIONS.map((option) => /* @__PURE__ */ (0, jsx)(ConnectionsSegment, { value: option, chosen: option === value }, option)) })
    ] });
  }

  function PackagesSegment({ on, chosen }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:packages:${on ? "on" : "off"}`, autoFocus: chosen, onPress: () => setDeletePackages(on), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: t2(on ? "settings.on" : "settings.off") }) })
    ] });
  }

  function DeletePackages() {
    const t2 = useT();
    const on = useDeletePackages();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.deletePackages") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: on ? t2("settings.on") : t2("settings.off") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.deletePackagesDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: [true, false].map((value) => /* @__PURE__ */ (0, jsx)(PackagesSegment, { on: value, chosen: value === on }, String(value))) })
    ] });
  }

  // What happens to a game folder once its pack has been verified (forge-ask.js): removed, kept,
  // or asked about each time -- the same three-way row as the PKG downloads one above it.
  function OriginalSegment({ mode, chosen }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:original:${mode}`, autoFocus: chosen, onPress: () => setForgeOriginal(mode), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: t2(mode === "on" ? "settings.on" : mode === "off" ? "settings.off" : "settings.original.ask") }) })
    ] });
  }

  function DeleteOriginal() {
    const t2 = useT();
    const { original } = useForgeState();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.original") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.originalDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: ORIGINAL.map((value) => /* @__PURE__ */ (0, jsx)(OriginalSegment, { mode: value, chosen: value === original }, value)) })
    ] });
  }

  // What a finished download is offered (forge-ask.js): asked about each time, packed at once
  // with zstd or LZ4, or left alone -- four answers in one row, like the three-way ones above.
  function AskSegment({ mode, chosen }) {
    const t2 = useT();
    const label = mode === "ask" ? "settings.original.ask" : `forge.ask.${mode}`;
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:ask:${mode}`, autoFocus: chosen, onPress: () => setForgeAsk(mode), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: t2(label) }) })
    ] });
  }

  function AfterDownload() {
    const t2 = useT();
    const { ask } = useForgeState();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.afterDownload") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: t2(ask === "ask" ? "settings.original.ask" : `forge.ask.${ask}`) })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.afterDownloadDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: ASKS.map((value) => /* @__PURE__ */ (0, jsx)(AskSegment, { mode: value, chosen: value === ask }, value)) })
    ] });
  }

  // Where a PKG downloads (pkg-mode.js): asked each time, in Padrino Store, or in the background on the PS5.
  function PkgModeSegment({ mode, chosen }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:pkg:${mode}`, autoFocus: chosen, onPress: () => setPkgMode(mode), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: t2(`settings.pkgMode.${mode}`) }) })
    ] });
  }

  function PkgMode() {
    const t2 = useT();
    const mode = usePkgMode();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.pkgMode") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.pkgModeDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: MODES.map((value) => /* @__PURE__ */ (0, jsx)(PkgModeSegment, { mode: value, chosen: value === mode }, value)) })
    ] });
  }

  // The console turning itself off once the download queue has been busy and goes quiet, like the
  // other on/off rows: written to settings.json the moment it is pressed (state/auto-power-off.js).
  function AutoPowerOff() {
    const t2 = useT();
    const on = useAutoPowerOff();
    return /* @__PURE__ */ (0, jsx)(ToggleRow, { name: "autooff", label: t2("settings.autoPowerOff"), detail: t2("settings.autoPowerOffDetail"), on, onChange: setAutoPowerOff });
  }

  // The drive downloads go to (issue #103), laid out like the speed limit: every drive in view,
  // plus Automatic for the app's own pick. It shows only when there is more than one drive.
  function DiskSegment({ root, label, chosen }) {
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:disk:${root ?? "auto"}`, autoFocus: chosen, onPress: () => setDownloadRoot(root), style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: label }) })
    ] });
  }

  function DiskForDownloads() {
    const t2 = useT();
    const root2 = useDownloadRoot();
    const [roots] = (0, useState)(() => {
      try {
        return storageRoots();
      } catch {
        return ["/data"];
      }
    });
    if (roots.length < 2) return null;
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.disk") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.diskDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: [null, ...roots].map((value) => /* @__PURE__ */ (0, jsx)(DiskSegment, { root: value, chosen: value === root2, label: value ? driveShortName(value) : t2("settings.diskAuto") }, value ?? "auto")) })
    ] });
  }

  function VibrationSegment({ level, chosen }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:vibration:${level}`, onPress: () => setVibrationLevel(level), style: { position: "relative", flex: level ? 1 : 2, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: level ? formatPercent2(level) : t2("settings.vibrationOff") }) })
    ] });
  }

  function VibrationLevel() {
    const t2 = useT();
    const level = useVibrationLevel();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("settings.vibration") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: level ? formatPercent2(level) : t2("settings.vibrationOff") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t2("settings.vibrationDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: LEVELS.map((value) => /* @__PURE__ */ (0, jsx)(VibrationSegment, { level: value, chosen: value === level }, value)) })
    ] });
  }

  // On or off for one setting, laid out like the PKG downloads row: two segments, the chosen one
  // on the accent, and the value written to settings.json the moment it is pressed.
  function OnOffSegment({ name, on, chosen, onPress }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey: `settings:${name}:${on ? "on" : "off"}`, autoFocus: chosen, onPress, style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: t2(on ? "settings.on" : "settings.off") }) })
    ] });
  }

  function ToggleRow({ name, label, detail: detail2, on, onChange }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: label }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: t2(on ? "settings.on" : "settings.off") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: detail2 })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: [true, false].map((value) => /* @__PURE__ */ (0, jsx)(OnOffSegment, { name, on: value, chosen: value === on, onPress: () => onChange(value) }, String(value))) })
    ] });
  }

  function Music() {
    const t2 = useT();
    const on = useBgm();
    return /* @__PURE__ */ (0, jsx)(ToggleRow, { name: "music", label: t2("settings.music"), detail: t2("settings.musicDetail"), on, onChange: setBgm });
  }

  function LightBar() {
    const t2 = useT();
    const on = useLightBarEnabled();
    return /* @__PURE__ */ (0, jsx)(ToggleRow, { name: "lightbar", label: t2("settings.lightBar"), detail: t2("settings.lightBarDetail"), on, onChange: setLightBarEnabled });
  }

  function SectionLabel({ icon, title, detail: detail2 }) {
    const text = /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 2 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 600, color: colors.subtle, letterSpacing: 1.5 }, children: title }),
      detail2 ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 17, color: colors.muted, lineHeight: 24 }, children: detail2 }) : null
    ] });
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingTop: 20, paddingBottom: 8 }, children: [
      icon ? /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 22, color: colors.accent }) : null,
      text
    ] });
  }

  function StatusRow({ status }) {
    if (!status) return null;
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 4, paddingBottom: 6 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: status.kind === "error" ? "alert" : "circleCheck", size: 20, color: status.kind === "error" ? colors.warn : colors.ok }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 18, color: "#98a4a0", lineHeight: 26 }, children: status.text })
    ] });
  }

  function SettingsScreen({ onBack }) {
    const t2 = useT();
    const choice2 = languageChoice();
    const [category, setCategory] = (0, useState)("general");
    const [status, setStatus] = (0, useState)(null);
    const [view, setView] = (0, useState)("settings");
    const [armedReset, setArmedReset] = (0, useState)(false);
    const [armedRepair, setArmedRepair] = (0, useState)(false);
    // The repair's own feedback lives on its rail row, not in the detail pane's status row: the rail
    // is on screen whatever category is open, so the answer to a press is read where it was pressed.
    // `pending` marks the "press again" prompt, which is dropped when the arming is given up; a
    // result ("cleaned 3 items") is kept, because that is not a prompt any more.
    const [repairNote, setRepairNote] = (0, useState)(null);
    const disarmRepair = () => {
      setArmedRepair(false);
      setRepairNote((note) => note && note.pending ? null : note);
    };
    // The most destructive press in the store is the only one that never gave its arming up again:
    // it stayed armed while the player browsed the other rows, so a single press much later was
    // enough to start over. Every other armed state here times out (downloads/DownloadRow.jsx) or
    // lets go on blur (ui/OptionsSheet.jsx); this one now does both (2026-12-18).
    (0, useEffect)(() => {
      if (!armedReset) return void 0;
      const timer = setTimeout(() => setArmedReset(false), ARM_RESET_MS);
      return () => clearTimeout(timer);
    }, [armedReset]);
    // A repair is a two-press as well, for the same reason: the first press only says what it would
    // take, so nothing is cleared by a single stray press on the rail.
    (0, useEffect)(() => {
      if (!armedRepair) return void 0;
      const timer = setTimeout(disarmRepair, ARM_RESET_MS);
      return () => clearTimeout(timer);
    }, [armedRepair]);
    const wishlist = useWishlist();
    const recent = useRecent();
    const searches = useSearchHistory();
    const actions = useStoreActions();
    const pick2 = (code) => {
      chooseLanguage(code);
      onBack();
    };
    const exportNow = () => {
      try {
        const result = exportBackup({
          fs: FileSystem,
          roots: storageRoots(),
          data: { wishlist, recent, searches },
          now: Date.now()
        });
        setStatus({ kind: "ok", text: t2("backup.exported", { name: result.name }) });
        playNotify();
      } catch (error) {
        setStatus({ kind: "error", text: t2("backup.exportFailed", { error: error.message }) });
        playError();
      }
    };
    const openReport = () => {
      try {
        if (!Linking.openURL(REPORT_URL)) throw new Error("the browser did not open");
        playNotify();
      } catch {
        setStatus({ kind: "error", text: t2("settings.reportFailed") });
      }
    };
    const applyImport = (parsed) => {
      if (parsed.wishlist) actions.replaceWishlist(parsed.wishlist);
      if (parsed.recent) replaceRecent(parsed.recent);
      if (parsed.searches) replaceSearches(parsed.searches);
    };
    const back2 = () => {
      if (view === "backup") {
        setView("settings");
        return true;
      }
      onBack();
      return true;
    };
    const CATEGORIES = [
      { key: "general", icon: "download", label: t2("settings.downloads") },
      { key: "language", icon: "languages", label: t2("language.title") },
      { key: "data", icon: "hardDrive", label: t2("settings.data") }
    ];
    const general = /* @__PURE__ */ (0, jsxs)(motion.View, { variants: listAnim, initial: "hidden", animate: "shown", style: { gap: 4 }, children: [
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(SpeedLimit, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(Connections, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(DiskForDownloads, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(DeletePackages, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(DeleteOriginal, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(AfterDownload, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(PkgMode, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(AutoPowerOff, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(SectionLabel, { title: t2("settings.controller") }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(VibrationLevel, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(LightBar, {}) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(SectionLabel, { title: t2("settings.sound") }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(Music, {}) })
    ] });
    const language = /* @__PURE__ */ (0, jsxs)(motion.View, { variants: listAnim, initial: "hidden", animate: "shown", style: { gap: 4 }, children: [
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(LanguageRow, { code: "system", name: t2("language.system"), detail: nameOf(systemLocale()), checked: choice2 === null, onPress: () => pick2(null) }) }),
      LOCALES.map(
        ({ code, name }) => /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(LanguageRow, { code, name, detail: t2(`language.name.${code}`), checked: choice2 === code, onPress: () => pick2(code) }) }, code)
      )
    ] });
    // What the store can put right by itself: partial files of downloads that are gone, state the
    // reader had to move aside. Ownership comes from the queue, so a download in progress keeps its
    // files however old they are (state/repair.js).
    const scanDirs = () => storageRoots().flatMap((root) =>
      ["downloads/files", "downloads/packages", "downloads/extracted"].map((sub) => `${root}/${sub}`));
    // Where a split download stages its parts before they are assembled (state/repair.js): not in
    // the folders above, so a sweep that knew only those left every dead set behind.
    const scanSets = () => storageRoots().map((root) => `${root}/downloads/sets`);
    // The queue itself and its own list. Not a snapshot: a copy would swallow the jobs a repair or a
    // reset takes out of it, which is why both used to be called with `jobs: []` and did half of
    // nothing. The queue object is handed over so a reset can let the queue write its own file
    // (state/reset.js) instead of taking it out from under it.
    const queueOf = () => {
      try {
        return downloadQueue();
      } catch {
        return null;
      }
    };
    const queueJobs = () => queueOf()?.jobs() ?? [];
    const ownedPaths = () => {
      try {
        return downloadQueue().snapshot().flatMap((job) =>
          [job.artifact?.destination, job.downloadDestination].filter(Boolean));
      } catch {
        return [];
      }
    };
    const stateDirOf = () => `${storageRoots()[0]}/padrino-store`;
    const runRepair = async () => {
      try {
        // Nothing is deleted on the first press. inspect() only looks (state/repair.js) and returns
        // the plan, so the player is told what a repair would take before anything is taken: a
        // single press used to clear files with no word said about which.
        const found = inspect({ fs: FileSystem, dirs: scanDirs(), sets: scanSets(), owned: ownedPaths(), jobs: queueJobs(), stateDir: stateDirOf() });
        if (!found.any) {
          setArmedRepair(false);
          setRepairNote({ text: t2("settings.repairNothing") });
          playNotify();
          return;
        }
        const count = String(found.orphaned.length + found.staging.length + found.unreadable.length);
        const size = formatBytes(found.freedBytes);
        if (!armedRepair) {
          setArmedRepair(true);
          setRepairNote({ pending: true, text: t2("settings.repairConfirm", { count, size }) });
          return;
        }
        setArmedRepair(false);
        const done = await repair({ fs: FileSystem, dirs: scanDirs(), sets: scanSets(), owned: ownedPaths(), jobs: queueJobs(), stateDir: stateDirOf() });
        setRepairNote({
          text: done.any
            ? t2("settings.repairDone", { count: String(done.removed.length), size: formatBytes(done.freedBytes) })
            : t2("settings.repairNothing")
        });
        playNotify();
      } catch (error) {
        setRepairNote({ text: t2("backup.exportFailed", { error: error.message }) });
        playError();
      }
    };
    // Two presses: the first only says what a reset keeps, the second does it.
    const startOver = async () => {
      if (!armedReset) {
        setArmedReset(true);
        setStatus({ kind: "ok", text: t2("settings.resetConfirm") });
        return;
      }
      setArmedReset(false);
      try {
        const done = await reset({ fs: FileSystem, dirs: scanDirs(), sets: scanSets(), owned: ownedPaths(), jobs: queueJobs(), queue: queueOf(), stateDir: stateDirOf(), now: Date.now() });
        setStatus({ kind: "ok", text: t2("settings.resetDone", { count: String(done.removed) }) });
        playNotify();
      } catch (error) {
        setStatus({ kind: "error", text: t2("backup.exportFailed", { error: error.message }) });
        playError();
      }
    };
    const data = /* @__PURE__ */ (0, jsxs)(motion.View, { variants: listAnim, initial: "hidden", animate: "shown", style: { gap: 4 }, children: [
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(SectionLabel, { icon: "hardDrive", title: t2("settings.data"), detail: t2("settings.dataDetail") }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(StatusRow, { status }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(FlatRow, { focusKey: "settings:export", onPress: exportNow, children: /* @__PURE__ */ (0, jsx)(LanguageFace, { name: t2("backup.export"), detail: t2("backup.exportDetail"), checked: false }) }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(FlatRow, { focusKey: "settings:import", onPress: () => {
        setStatus(null);
        setView("backup");
      }, children: /* @__PURE__ */ (0, jsx)(LanguageFace, { name: t2("backup.import"), detail: t2("backup.importDetail"), checked: false }) }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(FlatRow, { focusKey: "settings:report", onPress: openReport, children: /* @__PURE__ */ (0, jsx)(LanguageFace, { name: t2("settings.reportBrokenLink"), detail: t2("settings.reportBrokenLinkDetail"), checked: false }) }) }),
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: itemAnim, children: /* @__PURE__ */ (0, jsx)(FlatRow, { focusKey: "settings:startover", armed: armedReset, onPress: startOver, onBlur: () => setArmedReset(false), children: /* @__PURE__ */ (0, jsx)(LanguageFace, { name: t2("settings.reset"), detail: t2("settings.resetDetail"), checked: false }) }) })
    ] });
    const detail2 = view === "backup" ? /* @__PURE__ */ (0, jsx)(BackupList, { onImport: applyImport, onBack: () => setView("settings") }) : category === "general" ? general : category === "language" ? language : data;
    return /* @__PURE__ */ (0, jsx)(FocusScope, { autoFocus: true, onBack: back2, onAction: () => true, children: /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: GUTTER, paddingTop: 40, paddingBottom: 20 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 4 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 14 }, children: [
            /* @__PURE__ */ (0, jsx)(Icon, { name: "settings", size: 22, color: colors.accent }),
            /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 36, fontWeight: 600, color: "#f2f6f4", lineHeight: 48, letterSpacing: -1 }, children: t2("settings.title") })
          ] }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, color: "#5f6d68", lineHeight: 28 }, children: view === "backup" ? t2("backup.title") : t2("settings.subtitle") })
        ] })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { height: 1, marginHorizontal: GUTTER, backgroundColor: HAIRLINE } }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, flexDirection: "row", paddingHorizontal: GUTTER, paddingTop: 20 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { width: 320, gap: 4 }, children: [
          CATEGORIES.map(
            (item) => /* @__PURE__ */ (0, jsx)(
              CategoryRow,
              {
                icon: item.icon,
                label: item.label,
                current: category === item.key && view === "settings",
                focusKey: `settings-cat:${item.key}`,
                autoFocus: item.key === "general" && view === "settings",
                onPress: () => {
                  setCategory(item.key);
                  setView("settings");
                }
              },
              item.key
            )
          ),
          // "Repair the store" sits in the rail, under the categories and apart from them: it is an
          // action, not a place, so it does not open a pane. state/repair.js does nothing on the
          // first press -- it only says what a repair would take -- and that answer goes on the
          // wrapping line below the row rather than in the row's own detail line: that one is a
          // single 226px line wide and cut the message off at half (320px rail, ROW_H is fixed).
          /* @__PURE__ */ (0, jsx)(View, { style: { height: 1, backgroundColor: HAIRLINE, marginHorizontal: 12, marginVertical: 10 } }),
          /* @__PURE__ */ (0, jsx)(CategoryRow, {
            icon: "restart",
            label: t2("settings.repair"),
            armed: armedRepair,
            focusKey: "settings:repair",
            onPress: runRepair,
            onBlur: disarmRepair
          }),
          repairNote ? /* @__PURE__ */ (0, jsx)(Text, {
            style: { marginHorizontal: 30, marginTop: -2, marginBottom: 8, fontFamily: "Inter-Regular", fontSize: 17, lineHeight: 24, color: repairNote.pending ? colors.muted : colors.fg },
            children: repairNote.text
          }) : null
        ] }),
        /* @__PURE__ */ (0, jsx)(View, { style: { width: 1, backgroundColor: HAIRLINE, marginRight: 36 } }),
        /* @__PURE__ */ (0, jsx)(ScrollView, { style: { flex: 1 }, children: detail2 })
      ] }),
      /* @__PURE__ */ (0, jsx)(ButtonHints, { hints: SETTINGS_HINTS })
    ] }) });
  }

export { SettingsScreen };
