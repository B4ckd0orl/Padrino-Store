// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED (R4): the top of the game page is a fixed band above the content row
// (plan-descargas.md, mockups/game-h.html): back link, cover, title and meta only. The download
// button, the favorite and the details panel moved to the right rail, so nothing here scrolls.

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useState } from 'react';
import { BackLink } from './BackLink.jsx';
import { SPAN_MAX, fitBytes } from '../i18n/fit.js';
import { latin, useLocale, useT } from '../i18n/index.js';
import { genreLabel, formatCount } from '../state/catalog.js';
import { Cover } from '../ui/Cover.jsx';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { EASE_OUT } from '../ui/ease.js';
import { Image, Text, View, motion } from '@ps5-react/core';

  var column = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.22 } } };
  var rise = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE_OUT } } };
  function Backdrop({ game }) {
    const [failed, setFailed] = (0, useState)([]);
    const uri = [game.art.hero, ...game.shots.map((shot) => shot.url)].find((url) => url && !failed.includes(url));
    return uri ? /* @__PURE__ */ (0, jsx)(
      Image,
      {
        source: { uri },
        // The band is 352 px tall; the art bleeds past its top edge (mockup `.band .bg`).
        style: [{ position: "absolute", left: 0, right: 0, top: -40, height: 420, backgroundColor: "#12171b" }, game.art.tint ? { backgroundColor: game.art.tint } : null],
        resizeMode: "cover",
        onError: () => setFailed((previous) => [...previous, uri])
      },
      uri
    ) : null;
  }
  function Meta({ game }) {
    const t2 = useT();
    const { rtl } = useLocale();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(motion.View, { variants: rise, style: { marginTop: 12 }, children: /* @__PURE__ */ (0, jsxs)(Text, { style: { width: 960, fontFamily: "Inter-Regular", fontSize: 23, color: "#98a4a0", numberOfLines: 1, ellipsizeMode: "tail" }, children: [
        latin(rtl, fitBytes(game.developer, SPAN_MAX - 3)),
        game.developer && game.genres.length > 0 ? /* @__PURE__ */ (0, jsx)(Text, { style: { color: "#5f6d68" }, children: "  \xB7  " }) : null,
        fitBytes(game.genres.map(genreLabel).join(", "), SPAN_MAX)
      ] }) }),
      /* @__PURE__ */ (0, jsxs)(motion.View, { variants: rise, style: { marginTop: 24, flexDirection: "row", alignItems: "center", gap: 36 }, children: [
        // The store's star rating: the number of the stars it averages, then how many rated it.
        game.ratingCount ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 3, backgroundColor: "#ffffff1a", paddingHorizontal: 9 }, children: [
            /* @__PURE__ */ (0, jsx)(Icon, { name: "star", size: 20, color: "#fbbf24", fill: "#fbbf24" }),
            /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 700, color: "#f2f6f4", lineHeight: 30 }, children: game.stars.toFixed(2) })
          ] }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("browse.reviews", { count: formatCount(game.ratingCount) }) })
        ] }) : null,
        game.metacritic ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
          /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: "#ffffff1a", paddingHorizontal: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 700, color: "#f2f6f4", lineHeight: 30 }, children: String(game.metacritic) }) }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("game.metacritic") })
        ] }) : null,
        game.year ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("game.released", { year: String(game.year) }) }) : null,
        // The community ZSTD catalog's mark on the game's own page, as on its card.
        game.zstd ? /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 2 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: colors.accentFg, lineHeight: 24 }, children: "ZSTD" }) }) : null,
        // A game the store has no file for yet, said on the page itself.
        game.comingSoon ? /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 2 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: colors.accentFg, lineHeight: 24 }, children: t2("game.comingSoon") }) }) : null
      ] })
    ] });
  }
  function GameHero({ game, onBack }) {
    const { rtl } = useLocale();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { height: 352, flexShrink: 0, position: "relative", overflow: "hidden", borderBottomWidth: 1, borderColor: "#45e82b33" }, children: [
      /* @__PURE__ */ (0, jsx)(Backdrop, { game }, game.id),
      /* @__PURE__ */ (0, jsx)(View, { style: rtl ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundGradient: { type: "linear", to: "left", stops: [{ color: "#000000", offset: 0 }, { color: "#ffffffd9", offset: 0.45 }, { color: "#ffffff40", offset: 1 }] } } : { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundGradient: { type: "linear", to: "right", stops: [{ color: "#000000", offset: 0 }, { color: "#ffffffd9", offset: 0.45 }, { color: "#ffffff40", offset: 1 }] } } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundGradient: { type: "linear", to: "top", stops: [{ color: "#000000", offset: 0 }, { color: "transparent", offset: 0.4 }, { color: "#ffffff66", offset: 1 }] } } }),
      // The back link sits above the art, on the band's start side (left in LTR, right in RTL).
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 24, left: rtl ? void 0 : 48, right: rtl ? 48 : void 0 }, children: /* @__PURE__ */ (0, jsx)(BackLink, { onPress: onBack }) }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { position: "absolute", top: 88, left: rtl ? void 0 : 0, right: rtl ? 0 : void 0, paddingHorizontal: 48, flexDirection: "row", alignItems: "flex-end", gap: 32 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { style: { width: 180, height: 240, overflow: "hidden", borderRadius: 12, backgroundColor: "#0c1014", borderWidth: 1, borderColor: "#ffffff24" }, children: /* @__PURE__ */ (0, jsx)(Cover, { game, style: { width: 180, height: 240, borderRadius: 12 } }) }),
        /* @__PURE__ */ (0, jsxs)(motion.View, { variants: column, initial: "hidden", animate: "show", style: { flex: 1 }, children: [
          /* @__PURE__ */ (0, jsx)(motion.View, { variants: rise, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 40, fontWeight: 700, color: "#f2f6f4", lineHeight: 44, numberOfLines: 1, ellipsizeMode: "tail" }, children: game.title }) }),
          /* @__PURE__ */ (0, jsx)(Meta, { game })
        ] })
      ] })
    ] });
  }

export { GameHero };
