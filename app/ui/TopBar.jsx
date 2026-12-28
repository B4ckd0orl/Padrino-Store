// Padrino Store — top bar (Option F): brand sticker + store name, the store search,
// the online LED and the language pill. Solid background (no blur: the renderer has none).

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useLocale, useT } from '../i18n/index.js';
import { useIsImmersive } from '../state/nav.jsx';
import { FocusRing } from './FocusRing.jsx';
import { Icon } from './Icon.jsx';
import { Logo } from './Logo.jsx';
import { useSections } from './useSections.js';
import { colors } from './colors.js';
import { HAIRLINE, TOPBAR_H } from './tokens.js';
import { Text, View, motion } from '@ps5-react/core';

  var BLINK = { duration: 0.5, ease: "easeInOut", repeat: Infinity, repeatType: "reverse" };
  function TopBar() {
    const t2 = useT();
    const { locale } = useLocale();
    const immersive = useIsImmersive();
    const { on } = useSections();
    return /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute", top: 0, right: 0, left: 0, height: TOPBAR_H, zIndex: 45, flexDirection: "row", alignItems: "center", gap: 24, paddingHorizontal: 44, backgroundColor: "#080a0cf2", borderBottomWidth: 1, borderBottomColor: "#ffffff12" }, immersive ? { display: "none" } : null], children: [
      // The mockup's topline: a green breath across the very top edge, decoration only.
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, left: 0, height: 2, backgroundGradient: { type: "linear", to: "right", stops: [{ color: "transparent", offset: 0 }, { color: "#45e82b99", offset: 0.5 }, { color: "transparent", offset: 1 }] } } }),
      // The brand: the sticker beside the store's own name (never translated).
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 14 }, children: [
        /* @__PURE__ */ (0, jsx)(Logo, { compact: true }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, letterSpacing: -0.85, color: colors.fg }, children: "Padrino Store" })
      ] }),
      // Fills the middle so search and pills sit at the end in both directions (RTL flips the row).
      /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }),
      // The store search: opens the search screen, like the sidebar's item.
      /* @__PURE__ */ (0, jsxs)(View, { focusKey: "topbar:search", onPress: on.search, style: { width: 440, height: 46, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: "#45e82b47" }, children: [
        /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
        /* @__PURE__ */ (0, jsx)(Icon, { name: "search", size: 18, color: colors.subtle }),
        /* @__PURE__ */ (0, jsx)(Text, { numberOfLines: 1, style: { flex: 1, fontFamily: "JetBrainsMono-Regular", fontSize: 16, color: colors.subtle }, children: t2("search.placeholder") }),
        /* @__PURE__ */ (0, jsx)(motion.View, { style: { width: 9, height: 22, backgroundColor: colors.accent }, initial: { opacity: 1 }, animate: { opacity: 0 }, transition: BLINK })
      ] }),
      // The online LED: the halo carries the glow (the style engine draws no shadows), no words.
      /* @__PURE__ */ (0, jsx)(View, { style: { height: 42, paddingHorizontal: 16, borderRadius: 10, flexDirection: "row", alignItems: "center", backgroundColor: "#45e82b1a", borderWidth: 1, borderColor: "#45e82b66" }, children: /* @__PURE__ */ (0, jsx)(View, { style: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#45e82b26", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(View, { style: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent } }) }) }),
      // The language pill: the locale's own code — codes are never translated.
      /* @__PURE__ */ (0, jsx)(View, { style: { height: 42, paddingHorizontal: 18, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: HAIRLINE }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "JetBrainsMono-Regular", fontSize: 16, letterSpacing: 1.5, color: colors.muted }, children: locale.toUpperCase() }) })
    ] });
  }

export { TopBar };
