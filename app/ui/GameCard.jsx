// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { prefetchWhenSettled } from '../game/art.js';
import { focusEnd, focusStart, latin, useLocale, useT } from '../i18n/index.js';
import { genreLabel, isInstalledGame, onCdn, vrOf } from '../state/catalog.js';
import { addonIds, dlcIds } from '../data/dlc.js';
import { formatSize } from '../state/size.js';
import { useStoreActions, useStoreState, useWishlist } from '../state/store.jsx';
import { CardFocus } from './CardFocus.jsx';
import { CdnMark } from './CdnAura.jsx';
import { Cover } from './Cover.jsx';
import { Icon } from './Icon.jsx';
import { colors } from './colors.js';
import { EASE_OUT } from './ease.js';
import { lightGame, unlight } from './lightBar.js';
import { canScale, px } from './scale.js';
import { Text, View, motion, transitions, useIsFocused } from '@ps5-react/core';

  var focusMotion = { type: "tween", duration: 0.3, ease: EASE_OUT };
  var CAPTION = 54;
  // Matches Details' rendered height (15 + 24 + 6 + 60 + 9 + 30 = 144); with 96 every row
  // bled 48px past its itemHeight and ate into the next row's gap.
  var DETAILED_CAPTION = 144;
  var press = { scale: 0.95 };
  var rest = { y: 0 };
  var lift = { y: -6 };
  var focusedCard = null;
  function useFavoriteAction(fallback = null) {
    const { toggleWish } = useStoreActions();
    return (action) => {
      const game = action === "square" && (focusedCard?.game ?? fallback);
      if (!game) return false;
      toggleWish(game.id);
      return true;
    };
  }
  // A row outside GameCard — Browse's list view — registers itself exactly as GameCard's own focus
  // handlers do: square favorites the game under the cursor, the light bar follows it, and the
  // returned cleanup runs on blur or unmount. The row keeps it and calls it once.
  function trackCard(game, key) {
    const card = { game, key };
    focusedCard = card;
    lightGame(key, game);
    return () => {
      if (focusedCard === card) focusedCard = null;
      unlight(key);
    };
  }
  function WishBadge({ id }) {
    const wished = useWishlist().includes(id);
    const added = (0, useRef)(0);
    const last = (0, useRef)(wished);
    if (wished && !last.current) added.current += 1;
    last.current = wished;
    if (!wished) return null;
    return /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", right: 12, top: 12, width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14999, backgroundColor: "#06080abf" }, children: /* @__PURE__ */ (0, jsx)(
      motion.View,
      {
        initial: added.current ? { scale: 1.7 } : false,
        animate: { scale: 1 },
        transition: transitions.pop,
        children: /* @__PURE__ */ (0, jsx)(Icon, { name: "heart", size: 14, color: colors.fg, fill: colors.fg })
      },
      added.current
    ) });
  }
  var boxes = /* @__PURE__ */ new Map();
  function boxOf(width, detailed) {
    const id = detailed ? -width : width;
    if (!boxes.has(id)) {
      const height = Math.round(width * 4 / 3);
      boxes.set(id, {
        height,
        card: { width: px(width) },
        tile: { height: px(height) },
        text: { width: px(width) },
        cover: { width: px(width), height: px(height), borderRadius: px(8) }
      });
    }
    return boxes.get(id);
  }
  function Details({ game, focused, box }) {
    const { rtl } = useLocale();
    return /* @__PURE__ */ (0, jsxs)(View, { style: [{ height: 144, paddingTop: 15 }, box.text], children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, color: "#5f6d68", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 24 }, children: game.genres[0] ? genreLabel(game.genres[0]) : game.platform.toUpperCase() }),
      /* @__PURE__ */ (0, jsx)(Text, { focused, style: [{ marginTop: 6, height: 60, paddingRight: 6, fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4e6", numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, focused ? { color: "#86ff6a" } : null], children: latin(rtl, game.title) }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { marginTop: 9, height: 30, flexDirection: "row", alignItems: "center", gap: 12 }, children: [
        game.stars != null && /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 3, backgroundColor: "#ffffff1a", paddingHorizontal: 9 }, children: [
          /* @__PURE__ */ (0, jsx)(Icon, { name: "star", size: 15, color: "#fbbf24", fill: "#fbbf24" }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 700, color: "#f2f6f4", lineHeight: 24 }, children: game.stars.toFixed(1) })
        ] }),
        game.metacritic != null && /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: "#ffffff1a", paddingHorizontal: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 700, color: "#f2f6f4", lineHeight: 24 }, children: String(game.metacritic) }) }),
        game.sizeGb != null && /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, color: "#98a4a0" }, children: formatSize(game.sizeGb) })
      ] })
    ] });
  }
  function Body({ game, width, caption, detailed, deferArt }) {
    const { rtl } = useLocale();
    const t2 = useT();
    const focused = useIsFocused();
    const box = boxOf(width, detailed);
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsxs)(
        motion.View,
        {
          style: [{ borderRadius: 12, backgroundColor: "#0c1014" }, box.tile],
          initial: false,
          animate: focused ? lift : rest,
          transition: focusMotion,
          children: [
            /* @__PURE__ */ (0, jsx)(Cover, { game, style: box.cover, defer: deferArt }),
            /* @__PURE__ */ (0, jsx)(WishBadge, { id: game.id }),
            // The community ZSTD catalog's mark, opposite the wishlist's: a game whose rows carry
            // source "zstd-catalog" (state/catalog.js sets the flag).
            game.zstd ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 12, top: 12, borderRadius: 4, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentFg, lineHeight: 20 }, children: "ZSTD" }) }) : null,
            // A game the store has no file for yet: marked on the card so the press explains itself.
            game.comingSoon ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 12, top: game.zstd ? 44 : 12, borderRadius: 4, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentFg, lineHeight: 20 }, children: t2("game.comingSoon") }) }) : null,
            // The scene's own label says this download already carries the game's DLCs
            // (data/dlc.js, tools/dlc-index.mjs): it takes the next slot down, so no two marks
            // land on the same corner.
            dlcIds.has(game.id) ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 12, top: 12 + (game.zstd ? 32 : 0) + (game.comingSoon ? 32 : 0), borderRadius: 4, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentFg, lineHeight: 20 }, children: t2("game.dlcIncluded") }) }) : null,
            // The console already holds it (state/installed.js): a mint badge at the cover's lower
            // corner, clear of the heart at the upper right. The queue drops the installed cache on
            // every install, and the card reads it fresh whenever focus or a screen brings it back.
            isInstalledGame(game) ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", left: 12, bottom: 12, borderRadius: 4, backgroundColor: colors.ok, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentInk, lineHeight: 20 }, children: t2("game.installed") }) }) : null,
            // Add-ons the store lists for the game that its download does not already carry
            // (data/dlc.js): the "DLC included" badge along the top says the download carries
            // them, so the two marks never stand on one card for the same add-ons.
            addonIds.has(game.id) && !dlcIds.has(game.id) ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", right: 12, bottom: 44, borderRadius: 4, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentFg, lineHeight: 20 }, children: "DLC" }) }) : null,
            // The VR the catalog records for the game or for an edition of it (state/catalog.js
            // vrOf, the reach the VR facet filters by): read before anything is opened, in the
            // corner the wishlist and the marks along the top leave free.
            vrOf(game) ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", right: 12, bottom: 12, borderRadius: 4, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 3 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 700, color: colors.accentFg, lineHeight: 20 }, children: "VR" }) }) : null,
            onCdn(game) ? /* @__PURE__ */ (0, jsx)(CdnMark, {}) : null,
            /* @__PURE__ */ (0, jsx)(CardFocus, { focused, width, height: box.height, platforms: game.platforms })
          ]
        }
      ),
      caption ?? (detailed ? /* @__PURE__ */ (0, jsx)(Details, { game, focused, box }) : /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
        /* @__PURE__ */ (0, jsx)(Text, { focused, style: [[{ marginTop: 18, fontFamily: "Inter-Regular", fontSize: 23, color: "#f2f6f4d9", numberOfLines: 1, ellipsizeMode: "tail" }, focused ? { color: "#86ff6a" } : null], box.text], children: latin(rtl, game.title) }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ marginTop: 3, fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", numberOfLines: 1, ellipsizeMode: "tail" }, box.text], children: game.genres.slice(0, 2).map(genreLabel).join(" \xB7 ") })
      ] }))
    ] });
  }
  function GameCard({
    game,
    onPress,
    width = 150,
    focusKey = `card:${game.id}`,
    rowEnd,
    rowStart,
    enterDelay,
    caption,
    detailed,
    deferArt,
    onFocus,
    ...rest2
  }) {
    const { rtl } = useLocale();
    // The store's state, feed tick among it: the lists memoize their rows and cache their cards
    // by item identity, so a card whose game only gained its ZSTD mark when a feed merged is
    // reached as a context consumer — the mark repaints where the card stands.
    useStoreState();
    const box = boxOf(width, detailed);
    const scales = canScale(width, box.height + (detailed ? DETAILED_CAPTION : CAPTION));
    const [entering, setEntering] = (0, useState)(enterDelay != null);
    const card = (0, useRef)({}).current;
    card.game = game;
    card.key = focusKey;
    (0, useEffect)(() => () => {
      if (focusedCard !== card) return;
      focusedCard = null;
      unlight(card.key);
    }, []);
    const entrance = entering && {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { ...focusMotion, duration: 0.4, delay: enterDelay },
      onAnimationComplete: () => setEntering(false)
    };
    return /* @__PURE__ */ (0, jsx)(
      motion.View,
      {
        ...focusEnd(rtl, rowEnd ? focusKey : void 0),
        // A grid's first column: Left stops there instead of looking up the page for something to its left,
        // or goes where rowStart names (Search's keyboard).
        ...focusStart(rtl, typeof rowStart === "string" ? rowStart : rowStart ? focusKey : void 0),
        ...rest2,
        focusKey,
        onPress,
        onFocus: () => {
          focusedCard = card;
          prefetchWhenSettled(game);
          lightGame(focusKey, game);
          onFocus?.();
        },
        onBlur: () => {
          if (focusedCard === card) focusedCard = null;
          unlight(focusKey);
        },
        whilePress: scales ? press : void 0,
        transition: focusMotion,
        ...entrance,
        style: box.card,
        children: /* @__PURE__ */ (0, jsx)(Body, { game, width, caption, detailed, deferArt })
      }
    );
  }

export { DETAILED_CAPTION, GameCard, trackCard, useFavoriteAction };
