// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveFilters } from './ActiveFilters.jsx';
import { EmptyState } from './EmptyState.jsx';
import { SortSelect } from './SortSelect.jsx';
import { SPAN_MAX, fitBytes } from '../i18n/fit.js';
import { focusEnd, focusStart, latin, useLocale, useT } from '../i18n/index.js';
import { activeCount, filterGames, isInstalledGame, regionOf, sortGames } from '../state/catalog.js';
import { FAVORITE_KINDS, matchesFavoriteKind } from '../state/favorite-kinds.js';
import { prefetchWhenSettled } from '../game/art.js';
import { useNavActions } from '../state/nav.jsx';
import { useStore } from '../state/store.jsx';
import { ButtonGlyph } from '../ui/ButtonHints.jsx';
import { colors } from '../ui/colors.js';
import { Cover } from '../ui/Cover.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { DETAILED_CAPTION, GameCard, trackCard } from '../ui/GameCard.jsx';
import { Icon } from '../ui/Icon.jsx';
import { px } from '../ui/scale.js';
import { statsOf } from './list-stats.js';
import { FocusScope, Image, Text, View, VirtualList, useControllerEvents, useIsFocused } from '@ps5-react/core';

  var STAGGER = 0.03;
  var COLUMNS = 5;
  var BATCH = COLUMNS * 8;
  var CARD_WIDTH = 196;
  var CARD_HEIGHT = 261 + DETAILED_CAPTION;
  // The list view's rows (L3): one cover thumbnail, the title and one stats line per row.
  var ROW_HEIGHT = 162;
  var ROW_GAP = 16;
  var THUMB_WIDTH = 104;
  var THUMB_HEIGHT = 138;
  var FIRST = COLUMNS * 3;
  var STEP = 3;
  var AHEAD = [2, 5];
  var SETTLE_MS2 = 200;
  var fetched = /* @__PURE__ */ new Set();
  var settle2 = null;
  var coverBox = { width: px(CARD_WIDTH), height: px(Math.round(CARD_WIDTH * 4 / 3)), resizeMode: "cover" };
  function prefetchBelow(games2, index) {
    clearTimeout(settle2);
    settle2 = setTimeout(() => prefetchRows(games2, index), SETTLE_MS2);
  }
  function prefetchRows(games2, index) {
    const row = Math.floor(index / COLUMNS);
    for (const game of games2.slice((row + AHEAD[0]) * COLUMNS, (row + AHEAD[1]) * COLUMNS)) {
      if (!game.art.cover || fetched.has(game.id)) continue;
      fetched.add(game.id);
      Image.prefetch(game.art.cover, coverBox).catch(() => fetched.delete(game.id));
    }
  }
  var sameGrid = (a, b) => a.signature === b.signature && a.feedTick === b.feedTick && a.enter === b.enter && a.list === b.list && (a.games === b.games || (a.games.length === b.games.length && a.games.every((game, i) => game === b.games[i])));
  // One row of the list view: thumbnail, title, and the stats a card spreads over its caption
  // (list-stats.js). It keeps the grid card's `card:` focus key, so square favorites the game under
  // the cursor (ui/GameCard.jsx's focus registry), the hint bar keeps naming the card shortcuts, and
  // focus lands back on the same game when the view flips. One column: every row is its own left
  // and right edge, so the D-pad never wanders off the page sideways.
  function ListRow({ game, openGame }) {
    const { rtl } = useLocale();
    const untrack = (0, useRef)(null);
    (0, useEffect)(() => () => untrack.current?.(), []);
    const focusKey = `card:${game.id}`;
    return (0, jsxs)(
      View,
      {
        focusKey,
        onPress: () => openGame(game.id, focusKey),
        onFocus: () => {
          untrack.current?.();
          untrack.current = trackCard(game, focusKey);
          prefetchWhenSettled(game);
        },
        onBlur: () => {
          untrack.current?.();
          untrack.current = null;
        },
        ...focusEnd(rtl, focusKey),
        ...focusStart(rtl, focusKey),
        style: (state) => [
          { height: ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: 20, borderRadius: 12, backgroundColor: "#0c1014", padding: 12 },
          state.focused ? { backgroundColor: "#1a2126" } : null
        ],
        children: [
          (0, jsx)(Cover, { game, style: { width: px(THUMB_WIDTH), height: px(THUMB_HEIGHT), borderRadius: px(8) } }),
          (0, jsxs)(View, { style: { flex: 1, gap: 6 }, children: [
            // A child of the focusable row, so useIsFocused reads this row's focus and not the
            // page's: the title brightens while the row sits under the cursor.
            (0, jsx)(ListRowTitle, { game }),
            (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 24 }, children: statsOf(game, regionOf(game)).join(" \xB7 ") })
          ] }),
          // The console already holds it (state/installed.js, as the cards' badge): at the row's far
          // edge, so rows with and without it keep their text aligned.
          isInstalledGame(game) ? /* @__PURE__ */ (0, jsx)(Icon, { name: "circleCheck", size: 26, color: colors.ok }) : null
        ]
      }
    );
  }
  function ListRowTitle({ game }) {
    const { rtl } = useLocale();
    const focused = (0, useIsFocused)();
    return (0, jsx)(Text, { focused, style: [{ fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4e6", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, focused ? { color: "#f2f6f4" } : null], children: latin(rtl, game.title) });
  }
  var Grid = (0, memo)(function Grid2({ games: games2, enter: enter3, list }) {
    const { openGame } = useNavActions();
    const [limit, setLimit] = (0, useState)(BATCH);
    const [filled, setFilled] = (0, useState)(STEP);
    const entering = (0, useRef)(enter3);
    (0, useEffect)(() => {
      if (filled >= FIRST) {
        entering.current = false;
        return void 0;
      }
      const id = setTimeout(() => setFilled((count) => count + STEP), 0);
      return () => clearTimeout(id);
    }, [filled]);
    const all = (0, useRef)(games2);
    all.current = games2;
    const renderItem = (0, useCallback)(
      ({ item: game, index }) => list ? /* @__PURE__ */ (0, jsx)(
        ListRow,
        { game, openGame }
      ) : /* @__PURE__ */ (0, jsx)(
        GameCard,
        {
          game,
          width: CARD_WIDTH,
          detailed: true,
          rowEnd: index % COLUMNS === COLUMNS - 1 || index === all.current.length - 1,
          rowStart: index % COLUMNS === 0,
          enterDelay: entering.current ? index * STAGGER : void 0,
          onFocus: () => prefetchBelow(all.current, index),
          onPress: () => openGame(game.id, `card:${game.id}`)
        }
      ),
      [openGame, list]
    );
    // One array per real change, not per render: the window only moves when the list or the batch
    // limit does, and a stable identity lets VirtualList keep its rows reconciled (2026-12-28).
    const visible = (0, useMemo)(
      () => games2.slice(0, filled < FIRST ? filled : limit),
      [games2, filled, limit]
    );
    const grow = (0, useCallback)(() => setLimit((count) => count + BATCH), []);
    return /* @__PURE__ */ (0, jsx)(
      VirtualList,
      {
        style: { marginTop: 36 },
        data: visible,
        numColumns: list ? 1 : COLUMNS,
        itemHeight: list ? ROW_HEIGHT : CARD_HEIGHT,
        rowGap: list ? ROW_GAP : 40,
        columnGap: list ? 0 : 24,
        initialNumRows: 3,
        keyExtractor: (game) => game.id,
        onEndReached: grow,
        renderItem
      }
    );
  }, sameGrid);
  function FiltersLabel({ count }) {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { focused, style: [{ fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4d9", lineHeight: 30 }, focused ? { color: "#f2f6f4" } : null], children: t2("filters.title") }),
      count > 0 && /* @__PURE__ */ (0, jsx)(View, { style: { height: 30, minWidth: 30, alignItems: "center", justifyContent: "center", borderRadius: 14999, backgroundColor: "#45e82b", paddingHorizontal: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: "#04120a", lineHeight: 24 }, children: String(count) }) }),
      /* @__PURE__ */ (0, jsx)(ButtonGlyph, { button: "triangle", size: 18 })
    ] });
  }
  // The favorites view's kind chips (games, apps, emulators, tools): the catalog already lists every
  // kind the store knows, and these narrow the kept games to one of them. Warm palette, like the row.
  var chosenKind = "all";
  // L3 flips Browse's catalog between the card grid and the list of rows with stats. Module-level
  // like chosenKind, so the view survives a visit to a game's page for the session; subscribed, so
  // the hint bar's L3 label (browse/PageHints.jsx) names the view it switches to.
  var listView = false;
  var listListeners = new Set();
  var setListView = (next) => {
    listView = next;
    listListeners.forEach((listener) => listener(next));
  };
  function useListView() {
    const [value, setValue] = (0, useState)(listView);
    (0, useEffect)(() => {
      listListeners.add(setValue);
      return () => listListeners.delete(setValue);
    }, []);
    return value;
  }
  function KindLabel({ label, count, current }) {
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { focused, style: [{ fontFamily: "Inter-Regular", fontSize: 21, color: current ? "#04120a" : "#f2f6f4d9", lineHeight: 30 }, focused && !current ? { color: "#f2f6f4" } : null], children: label }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: current ? "#04120a99" : "#f2f6f4", lineHeight: 30 }, children: String(count) })
    ] });
  }
  function KindChip({ id, label, count, current, onPress }) {
    return /* @__PURE__ */ (0, jsx)(View, { focusKey: `favorites-kind:${id}`, onPress, style: (state) => [
      { height: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14999, paddingHorizontal: 24, backgroundColor: current ? "#45e82b" : "#0c1014" },
      state.focused && !current ? { backgroundColor: "#1a2126" } : null
    ], children: /* @__PURE__ */ (0, jsx)(KindLabel, { label, count, current }) });
  }
  function Catalog({ onOpenFilters }) {
    const t2 = useT();
    const { rtl } = useLocale();
    const store = useStore();
    const { filters, query } = store;
    // L3 arrives as a GamepadState press (the host dispatches no action for it), not through the
    // FocusScope's onAction below.
    const list = useListView();
    useControllerEvents((event) => {
      if (event.type === "press" && event.button === "l3") setListView(!listView);
    });
    const results = (0, useMemo)(
      // The feed tick is a dep so a feed merged mid-session re-filters (a game it added or marked
      // ZSTD), even when every game in the list is one that was already there.
      () => sortGames(filterGames(store), store.sort),
      [filters, query, store.wishlist, store.sort, store.feedTick]
    );
    // The favorites view can be narrowed to one kind (games, apps, emulators, tools); the choice
    // survives a visit to a game's page, like the Homebrew screen's own chips.
    const [kind, setKind] = (0, useState)(chosenKind);
    const chooseKind = (next) => {
      chosenKind = next;
      setKind(next);
    };
    const favorites = filters.wishlist && !query;
    const counts = (0, useMemo)(
      () => favorites ? Object.fromEntries(FAVORITE_KINDS.map(({ id }) => [id, results.filter((game) => matchesFavoriteKind(game, id)).length])) : null,
      [favorites, results]
    );
    // Memoized so the narrowed list keeps its identity between renders: the grid's equality check
    // then short-circuits on the reference instead of walking every entry again (2026-12-28).
    const shown = (0, useMemo)(
      () => favorites && kind !== "all" ? results.filter((game) => matchesFavoriteKind(game, kind)) : results,
      [favorites, kind, results]
    );
    const settled = (0, useRef)(false);
    (0, useEffect)(() => {
      settled.current = true;
    }, []);
    const signature = JSON.stringify([filters, query, store.sort]);
    const title = query ? t2("catalog.resultsFor", { query }) : filters.wishlist ? t2("catalog.favorites") : t2("catalog.library");
    const filtersCount = activeCount(filters) - Number(filters.wishlist);
    const onAction = (action) => {
      if (action !== "triangle" && action !== "options") return false;
      onOpenFilters();
      return true;
    };
    return /* @__PURE__ */ (0, jsx)(FocusScope, { restoreFocus: false, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { style: { width: 4, height: 26, borderRadius: 14999, backgroundColor: "#45e82b" } }),
        /* @__PURE__ */ (0, jsxs)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f6f4", lineHeight: 42, letterSpacing: -0.75 }, children: [
          fitBytes(title, SPAN_MAX),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontWeight: 400, color: "#f2f6f4" }, children: fitBytes(`  ${t2("catalog.gameCount", { count: results.length })}`, SPAN_MAX) })
        ] })
      ] }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { zIndex: 10, marginTop: 24, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { focusKey: "catalog:filters", onPress: onOpenFilters, style: (_state) => [
          { height: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14999, backgroundColor: "#0c1014" },
          rtl ? { paddingRight: 24, paddingLeft: 18 } : { paddingLeft: 24, paddingRight: 18 },
          _state.focused ? { backgroundColor: "#1a2126" } : null
        ], children: /* @__PURE__ */ (0, jsx)(FiltersLabel, { count: filtersCount }) }),
        /* @__PURE__ */ (0, jsx)(SortSelect, {}),
        /* @__PURE__ */ (0, jsx)(ActiveFilters, {})
      ] }),
      favorites && counts && results.length > 0 ? /* @__PURE__ */ (0, jsx)(FocusScope, { row: true, children: /* @__PURE__ */ (0, jsx)(View, { style: { zIndex: 10, marginTop: 12, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }, children: FAVORITE_KINDS.filter(({ id }) => id === "all" || counts[id] > 0).map(
        ({ id, label }) => /* @__PURE__ */ (0, jsx)(KindChip, { id, label: t2(label), count: counts[id], current: kind === id, onPress: () => chooseKind(id) }, id)
      ) }) }) : null,
      shown.length > 0 ? /* @__PURE__ */ (0, jsx)(Grid, { games: shown, signature, feedTick: store.feedTick, enter: settled.current, list }, signature) : /* @__PURE__ */ (0, jsx)(
        EmptyState,
        {
          query,
          onlyWishlist: filters.wishlist && activeCount(filters) === 1,
          onClear: store.clearFilters
        }
      )
    ] }) });
  }

export { Catalog, useListView };
