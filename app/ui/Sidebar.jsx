// Padrino Store — icon rail sidebar (88px) with flyout labels, console-native.
// MODIFIED: settings opens as a full screen (SettingsScreen), not a SideSheet.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useRef } from 'react';
import { focusEnd, useLocale, useT } from '../i18n/index.js';
import { getGame } from '../state/catalog.js';
import { useIsImmersive, useNavActions, useNavState } from '../state/nav.jsx';
import { useWishlist } from '../state/store.jsx';
import { DownloadToast } from './DownloadToast.jsx';
import { DownloadsBadge } from './DownloadsBadge.jsx';
import { FocusRing } from './FocusRing.jsx';
import { Logo } from './Logo.jsx';
import { NavItem } from './NavItem.jsx';
import { useSections } from './useSections.js';
import { colors } from './colors.js';
import { HAIRLINE, SIDEBAR_W } from './tokens.js';
import { FocusScope, Text, View } from '@ps5-react/core';

  var BADGE = /* @__PURE__ */ (0, jsx)(DownloadsBadge, {});
  function Sidebar({ children }) {
    const t2 = useT();
    const { rtl } = useLocale();
    const { section, on, preview, step, keyOf } = useSections();
    const wishlist = useWishlist();
    const favorites = wishlist.filter((id) => getGame(id)).length;
    const nav = useNavActions();
    const { top } = useNavState();
    const immersive = useIsImmersive();
    const down = top.name === "browse" ? "page" : "screen";
    const toastAction = (0, useRef)(null);
    const into = focusEnd(rtl, down);
    const onAction = (action) => {
      if (action === "r2" && toastAction.current) {
        toastAction.current();
        return true;
      }
      if (action !== "l1" && action !== "r1") return false;
      step(action === "r1");
      return true;
    };
    const onBack = () => {
      if (!nav.pop()) nav.focusLater("spotlight:cta");
      return true;
    };
    const side = rtl ? { right: 0 } : { left: 0 };
    const hover = (name) => ({ onFocus: () => preview(name) });
    return /* @__PURE__ */ (0, jsxs)(FocusScope, { onAction, onBack, children: [
      children,
      /* @__PURE__ */ (0, jsx)(DownloadToast, { actionRef: toastAction }),
      /* @__PURE__ */ (0, jsx)(View, { style: [immersive ? { display: "none" } : null, { position: "absolute", top: 0, bottom: 0, width: SIDEBAR_W, zIndex: 40, backgroundColor: "#0a1130e6", borderRightWidth: 1, borderRightColor: "#9db8ff1f" }, side], children: /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "sidebar", inert: immersive, children: /* @__PURE__ */ (0, jsxs)(View, { style: { width: SIDEBAR_W, height: 1080, paddingTop: 22, paddingBottom: 24, alignItems: "center", gap: 6 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { focusKey: "nav:home", onPress: on.discover, ...into, onFocus: () => preview("discover"), style: { position: "relative", marginBottom: 14 }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { alignItems: "center", justifyContent: "center", width: 66, height: 66, borderRadius: 33 }, children: [
          /* @__PURE__ */ (0, jsx)(FocusRing, { round: "full" }),
          /* @__PURE__ */ (0, jsx)(Logo, { compact: true, size: 62 })
        ] }) }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("search"), icon: "search", label: t2("nav.search"), current: section === "search", onPress: on.search, ...into }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("discover"), icon: "globe", label: t2("nav.discover"), current: section === "discover", onPress: on.discover, ...into, ...hover("discover") }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("catalog"), icon: "list", label: t2("nav.browse"), current: section === "catalog", onPress: () => nav.home("catalog:sort"), ...into, ...hover("catalog") }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("top"), icon: "star", label: t2("nav.top"), current: section === "top", onPress: on.top, ...into, ...hover("top") }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("homebrew"), icon: "cpu", label: t2("nav.homebrew"), current: section === "homebrew", onPress: on.homebrew, ...into }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("web"), icon: "cloud", label: t2("nav.web"), current: top.name === "web", onPress: on.web, ...into }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("cheats"), icon: "package", label: t2("nav.cheats"), current: top.name === "cheats", onPress: on.cheats, ...into }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("favorites"), icon: "heart", label: t2("nav.favorites"), current: section === "favorites", onPress: on.favorites, ...into, ...hover("favorites"), children: favorites ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: colors.accent }, children: String(favorites) }) : null }),
        /* @__PURE__ */ (0, jsx)(View, { style: { height: 1, width: 40, marginVertical: 8, backgroundColor: HAIRLINE } }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("downloads"), icon: "download", label: t2("downloads.title"), current: section === "downloads", onPress: on.downloads, ...into, children: BADGE }),
/* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("files"), icon: "folder", label: t2("nav.files"), current: section === "files", onPress: on.files, ...into }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: keyOf("compress"), icon: "layers", label: t2("nav.compress"), current: section === "compress", onPress: on.compress, ...into }),
        /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }),
        /* @__PURE__ */ (0, jsx)(NavItem, { focusKey: "nav:settings", icon: "settings", label: t2("settings.title"), current: top.name === "settings", onPress: () => nav.push({ name: "settings" }, "nav:settings"), ...into })
      ] }) }) })
    ] });
  }

export { Sidebar, SIDEBAR_W };
