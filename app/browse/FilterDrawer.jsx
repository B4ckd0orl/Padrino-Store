// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo, useMemo, useRef, useState } from 'react';
import { formatNumber2 } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { FACETS, activeCount, facetLabel, facetSummary, facetTitle, filterGames, isInstalledGame, optionLabel } from '../state/catalog.js';
import { refreshInstalled } from '../state/installed.js';
import { useNavActions } from '../state/nav.jsx';
import { addSaved, applySaved, savedFilters, sameFilters } from '../state/saved-filters.js';
import { useStore } from '../state/store.jsx';
import { Button2 } from '../ui/Button.jsx';
import { CdnAura, CdnSpark } from '../ui/CdnAura.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { useHints } from '../ui/Legend.jsx';
import { PlatformBadge } from '../ui/PlatformBadge.jsx';
import { SheetPanel } from '../ui/SideSheet.jsx';
import { EASE_OUT } from '../ui/ease.js';
import { AnimatePresence, FocusScope, ScrollView, Text, View, useIsFocused } from '@ps5-react/core';

  var WIDTH3 = 480;
  var slide = { type: "tween", duration: 0.24, ease: EASE_OUT };
  var TILE_LIMIT = 3;
  var PILL_LIMIT = 12;
  function TileFace({ facet, value, label, count, active: active2 }) {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
facet === "platform" ? /* @__PURE__ */ (0, jsx)(PlatformBadge, { platforms: [value] }) : /* @__PURE__ */ (0, jsx)(Text, { style: active2 ? { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#04120a" } : { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4" }, children: label }),
    /* @__PURE__ */ (0, jsx)(Text, { style: active2 ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#04120ab3", lineHeight: 30 } : count === 0 ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d6899", lineHeight: 30 } : focused ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", lineHeight: 30 }, children: t2("catalog.gameCount", { count }) })
    ] });
  }
  var reachable2 = ({ count, active: active2 }) => count > 0 || active2;
  function Tile({ focusKey, autoFocus, onFocus, ...props }) {
    const { active: active2, onPress } = props;
    return /* @__PURE__ */ (0, jsx)(View, { focusKey, autoFocus, onFocus, focusable: reachable2(props), onPress, style: (_state) => active2 ? { height: 108, flex: 1, justifyContent: "center", gap: 9, borderRadius: 12, backgroundColor: "#45e82b", paddingHorizontal: 24 } : [{ height: 108, flex: 1, justifyContent: "center", gap: 9, borderRadius: 12, backgroundColor: "#0c1014", paddingHorizontal: 24 }, _state.focused ? { backgroundColor: "#12171b" } : null], children: /* @__PURE__ */ (0, jsx)(TileFace, { ...props }) });
  }
  function PillFace({ label, count, active: active2 }) {
    const focused = useIsFocused();
    const empty = count === 0 && !active2;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "full" }),
/* @__PURE__ */ (0, jsx)(Text, { style: active2 ? { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 600, color: "#04120a", lineHeight: 30 } : empty ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d6899", lineHeight: 30 } : focused ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4d9", lineHeight: 30 }, children: label }),
    /* @__PURE__ */ (0, jsx)(Text, { style: active2 ? { fontFamily: "Inter-Regular", fontSize: 20, color: "#04120a99" } : { fontFamily: "Inter-Regular", fontSize: 20, color: "#5f6d68" }, children: formatNumber2(count) })
    ] });
  }
  function Pill({ label, count, active: active2, onPress, focusKey, autoFocus, onFocus, value, focusable }) {
    const cdn = value === "padrino cdn" && !active2;
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, autoFocus, onFocus, focusable: focusable ?? reachable2({ count, active: active2 }), onPress, style: (_state2) => active2 ? { height: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14999, backgroundColor: "#45e82b", paddingHorizontal: 24 } : cdn ? { position: "relative", height: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14999, backgroundColor: "#0c1014", paddingHorizontal: 24 } : [{ height: 60, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14999, backgroundColor: "#0c1014", paddingHorizontal: 24 }, _state2.focused ? { backgroundColor: "#1a2126" } : null], children: [
      cdn ? /* @__PURE__ */ (0, jsx)(CdnAura, { radius: 20, width: 170 }) : null,
      cdn ? /* @__PURE__ */ (0, jsx)(CdnSpark, { size: 14 }) : null,
      /* @__PURE__ */ (0, jsx)(PillFace, { label, count, active: active2 })
    ] });
  }
  function More({ count, onPress }) {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(View, { onPress, style: (_state3) => [{ height: 60, flexDirection: "row", alignItems: "center", borderRadius: 14999, backgroundColor: "#0c1014", paddingHorizontal: 24 }, _state3.focused ? { backgroundColor: "#1a2126" } : null], children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "full" }),
      /* @__PURE__ */ (0, jsx)(Text, { style: focused ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("filters.more", { count }) })
    ] });
  }
  function ClearFacet({ onPress }) {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(View, { onPress, style: { borderRadius: 6, paddingHorizontal: 6 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { style: focused ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("filters.clearFacet") })
    ] });
  }
  function Facet({ facet, store, counts, autoFocus, cursor, register, onOption }) {
    const t2 = useT();
    const [expanded, setExpanded] = (0, useState)(false);
    const { focusLater } = useNavActions();
    const picked = store.filters[facet.key];
    const tiles = facet.options.length <= TILE_LIMIT;
    const folded = !tiles && !expanded && facet.options.length > PILL_LIMIT;
    const shown = folded ? facet.options.filter((option, index) => index < PILL_LIMIT || picked.includes(option.value)) : facet.options;
    // What L1/R1 and L2/R2 walk (Panel): a section starts at the first option it can actually take,
    // and the walk steps only over options with a game behind them, so a shoulder press never lands
    // on a pill that will not take focus.
    const keyOf = (option, index) => index === 0 ? `filters:${facet.key}` : `filters:${facet.key}:${option.value}`;
    const walk = shown.map((option, index) => ({ option, index })).filter(({ option }) => (counts[option.value] ?? 0) > 0 || picked.includes(option.value));
    register(facet.key, {
      first: walk.length ? keyOf(walk[0].option, walk[0].index) : `filters:${facet.key}`,
      step: (delta) => {
        if (!walk.length) return;
        const at = Math.min(Math.max(cursor.current.option, 0), walk.length - 1);
        const next = (at + delta + walk.length) % walk.length;
        cursor.current.option = next;
        focusLater(keyOf(walk[next].option, walk[next].index));
      }
    });
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 18, borderBottomWidth: 1, borderColor: "#45e82b33", paddingVertical: 30 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { height: 36, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#98a4a0", letterSpacing: 1.6 }, children: facetTitle(facet.key).toUpperCase() }),
        picked.length > 0 && /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 }, children: t2("filters.selected", { count: picked.length }) }),
          /* @__PURE__ */ (0, jsx)(ClearFacet, { onPress: () => {
            store.setFilters({ ...store.filters, [facet.key]: [] });
            focusLater(`filters:${facet.key}`);
          } })
        ] })
      ] }),
      /* @__PURE__ */ (0, jsxs)(View, { style: tiles ? { flexDirection: "row", gap: 18 } : { flexDirection: "row", flexWrap: "wrap", gap: 12 }, children: [
        shown.map((option, index) => {
          const { value } = option;
          const props = {
            facet: facet.key,
            value,
            label: optionLabel(option),
            count: counts[value],
            active: picked.includes(value),
            onPress: () => store.toggleFilter(facet.key, value),
            focusKey: index === 0 ? `filters:${facet.key}` : `filters:${facet.key}:${value}`,
            autoFocus: index === 0 && autoFocus,
            onFocus: () => onOption(facet.key, walk.findIndex((entry) => entry.index === index))
          };
          return tiles ? /* @__PURE__ */ (0, jsx)(Tile, { ...props }, value) : /* @__PURE__ */ (0, jsx)(Pill, { value, ...props }, value);
        }),
        folded && /* @__PURE__ */ (0, jsx)(More, { count: facet.options.length - shown.length, onPress: () => {
          setExpanded(true);
          focusLater(`filters:${facet.key}:${facet.options[PILL_LIMIT].value}`);
        } })
      ] })
    ] });
  }
  // A saved set's own name, written from the facets it holds in the language of the moment: the
  // file keeps the picks alone, so a set saved in one language is not named in it forever.
  function savedLabel(entry, t2) {
    const parts = [];
    for (const facet of FACETS)
      for (const value of entry[facet.key] ?? []) parts.push(facetLabel(facet.key, value));
    if (entry.wishlist) parts.push(t2("filters.favorites"));
    if (entry.hideInstalled) parts.push(t2("filters.hideInstalled"));
    if (!parts.length) return t2("filters.title");
    return parts.length > 3 ? `${parts.slice(0, 3).join(" · ")} ${t2("filters.more", { count: parts.length - 3 })}` : parts.join(" · ");
  }
  // Drops a saved set. Always reachable: a set whose games are all filtered out right now is still
  // one the player has to be able to take off the list.
  function Drop({ onPress, focusKey, onFocus }) {
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsx)(View, { focusKey, onFocus, onPress, style: (_state2) => [{ height: 60, width: 60, alignItems: "center", justifyContent: "center", borderRadius: 14999, backgroundColor: "#0c1014" }, _state2.focused ? { backgroundColor: "#1a2126" } : null], children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "full" }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 26, color: focused ? "#f2f6f4" : "#98a4a0", lineHeight: 30 }, children: "\u00D7" })
    ] });
  }
  // L1/R1 walk the drawer's own sections and L2/R2 the options of the one under the cursor (Panel):
  // it is a modal, so the shoulder buttons have nothing else to spend themselves on here.
  var HINTS3 = [{ button: "cross", label: "hints.toggle" }, { button: "l1r1", label: "hints.sections" }, { button: "l2r2", label: "hints.previousNext" }, { button: "circle", label: "hints.close" }];
  function Panel({ onClose }) {
    useHints(HINTS3);
    const t2 = useT();
    const store = useStore();
    const { filters, clearFilters } = store;
    const { focusLater } = useNavActions();
    // The drawer re-reads what the console holds each time it opens: a game installed since the
    // last visit has to be counted, hidden and saved with the rest.
    (0, useState)(() => refreshInstalled());
    const count = activeCount(filters);
    const { total, counts } = facetSummary(store);
    const saved = savedFilters.useList();
    // What each saved set would show right now: its own picks with the query in front of them, so a
    // set reads like the facet pills beside it.
    // The favorites list rides with the count: a set saved with Favorites on numbers the games
    // the player actually holds, the same list the catalog beside the drawer counts them from.
    const savedCounts = (0, useMemo)(() => saved.map((entry) => filterGames({ filters: applySaved(entry), query: store.query, wishlist: store.wishlist }).length), [saved, store.query, store.wishlist]);
    // Games the hide-installed toggle would take out of the list right now: counted with the flag
    // off, since the flag itself removes them from every count the drawer shows.
    const hideable = (0, useMemo)(
      () => filterGames({ filters: { ...filters, hideInstalled: false }, query: store.query, wishlist: store.wishlist }).filter(isInstalledGame).length,
      [filters, store.query, store.wishlist]
    );
    const opened = (0, useRef)(JSON.stringify(filters));
    // Drops a set: focus goes to the one that took its place, or back to the facets when the section
    // is gone with it.
    const drop = (index) => {
      const next = saved.filter((_, position) => position !== index);
      savedFilters.set(next);
      focusLater(next.length ? `filters:saved:${Math.min(index, next.length - 1)}` : `filters:${FACETS[0].key}`);
    };
    // Keeps the set on the drawer: already saved, it stays where it was, and the focus lands on it.
    const save = () => {
      const next = addSaved(saved, filters);
      savedFilters.set(next);
      focusLater(`filters:saved:${next.findIndex((entry) => sameFilters(entry, filters))}`);
    };
    const close = () => {
      if (JSON.stringify(filters) !== opened.current) focusLater("catalog:filters");
      onClose();
      return true;
    };
    // The shoulder buttons inside the drawer: L1/R1 walk the sections it is drawn in, L2/R2 the
    // options of the one under the cursor. The sections are found again from the focused key rather
    // than kept as a position, since saving or dropping a set rewrites them under the cursor.
    const cursor = (0, useRef)({ section: 0, option: 0 });
    const facets = (0, useRef)({});
    facets.current = {};
    const sections = [];
    if (saved.length > 0 || count > 0) sections.push(saved.length ? `filters:saved:0` : "filters:save");
    sections.push("filters:hideInstalled");
    for (const facet of FACETS) sections.push(`facet:${facet.key}`);
    const at = (index) => Math.min(Math.max(index, 0), sections.length - 1);
    const onSection = (key) => {
      const index = sections.findIndex((entry) => entry === key);
      if (index >= 0) cursor.current.section = index;
    };
    const onOption = (key, position) => {
      const index = sections.findIndex((entry) => entry === `facet:${key}`);
      if (index >= 0) {
        cursor.current.section = index;
        cursor.current.option = Math.max(position, 0);
      }
    };
    const register = (key, entry) => {
      facets.current[key] = entry;
    };
    const stepSection = (delta) => {
      if (!sections.length) return;
      const next = (at(cursor.current.section) + delta + sections.length) % sections.length;
      cursor.current.section = next;
      const key = sections[next];
      focusLater(key.startsWith("facet:") ? facets.current[key.slice(6)]?.first ?? `filters:${key.slice(6)}` : key);
    };
    const stepOption = (delta) => {
      const key = sections[at(cursor.current.section)] ?? "";
      if (key.startsWith("facet:")) facets.current[key.slice(6)]?.step(delta);
    };
    const onAction = (action) => {
      if (action === "triangle" || action === "options") return close();
      if (action === "l1" || action === "r1") stepSection(action === "r1" ? 1 : -1);
      else if (action === "l2" || action === "r2") stepOption(action === "r2" ? 1 : -1);
      // Every other action stops here too: the shoulder buttons would otherwise switch the header's
      // section under the drawer.
      return true;
    };
    return (
      /* @__PURE__ */ (0, jsxs)(FocusScope, { trap: true, onBack: close, onAction, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { height: 96, flexDirection: "row", alignItems: "center", gap: 18, borderBottomWidth: 1, borderColor: "#45e82b33" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f6f4", lineHeight: 42, letterSpacing: -0.75 }, children: t2("filters.title") }),
          count > 0 && /* @__PURE__ */ (0, jsx)(View, { style: { height: 36, minWidth: 36, alignItems: "center", justifyContent: "center", borderRadius: 14999, backgroundColor: "#45e82b", paddingHorizontal: 12 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#04120a" }, children: String(count) }) }),
          /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("catalog.gameCount", { count: total }) })
        ] }),
        /* @__PURE__ */ (0, jsxs)(ScrollView, { style: { marginHorizontal: -24, flex: 1, paddingHorizontal: 24 }, children: [
          // The saved sets, and the way to keep the one on screen: hidden while there is neither
          // something saved nor something to save.
          (saved.length > 0 || count > 0) && /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 18, borderBottomWidth: 1, borderColor: "#45e82b33", paddingVertical: 30 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#98a4a0", letterSpacing: 1.6 }, children: t2("filters.saved").toUpperCase() }),
            /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" }, children: [
              saved.map((entry, index) => /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 10 }, children: [
                /* @__PURE__ */ (0, jsx)(Pill, { label: savedLabel(entry, t2), count: savedCounts[index], active: sameFilters(entry, filters), focusable: true, onFocus: () => onSection(`filters:saved:${index}`), onPress: () => store.setFilters(applySaved(entry)), focusKey: `filters:saved:${index}` }),
                /* @__PURE__ */ (0, jsx)(Drop, { onFocus: () => onSection(`filters:saved:${index}`), onPress: () => drop(index), focusKey: `filters:saved:${index}:drop` })
              ] }, `saved:${index}`)),
              count > 0 && /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", size: "md", label: t2("filters.save"), focusKey: "filters:save", onFocus: () => onSection("filters:save"), onPress: save })
            ] })
          ] }),
          // What the hide-installed toggle takes out of the list right now: a section like the
          // facets', holding the one press that hides (or brings back) the console's own games.
          (0, jsxs)(View, { style: { gap: 18, borderBottomWidth: 1, borderColor: "#45e82b33", paddingVertical: 30 }, children: [
            (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#98a4a0", letterSpacing: 1.6 }, children: t2("filters.installed").toUpperCase() }),
            (0, jsx)(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 12 }, children: [
              (0, jsx)(Pill, { label: t2("filters.hideInstalled"), count: hideable, active: filters.hideInstalled, onFocus: () => onSection("filters:hideInstalled"), onPress: () => store.setFilters({ ...filters, hideInstalled: !filters.hideInstalled }), focusKey: "filters:hideInstalled" })
            ] })
          ] }),
          FACETS.map((facet, index) => /* @__PURE__ */ (0, jsx)(Facet, { facet, store, counts: counts[facet.key], autoFocus: index === 0, cursor, register, onOption }, facet.key)),
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 18, paddingBottom: 36, paddingTop: 30 }, children: [
            count > 0 && /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", size: "lg", label: t2("filters.clearAll"), onPress: () => {
              clearFilters();
              focusLater(`filters:${FACETS[0].key}`);
            } }),
            /* @__PURE__ */ (0, jsx)(Button2, { variant: "primary", size: "lg", style: { flex: 1 }, label: t2("filters.show", { count: total }), onPress: close })
          ] })
        ] })
      ] })
    );
  }
  var FilterDrawer = (0, memo)(function FilterDrawer2({ open, onClose, onClosed }) {
    return /* @__PURE__ */ (0, jsx)(AnimatePresence, { onExitComplete: onClosed, children: open && /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 30 }, children: /* @__PURE__ */ (0, jsx)(
      SheetPanel,
      {
        style: { width: 720, paddingHorizontal: 36 },
        initial: { x: WIDTH3 },
        animate: { x: 0 },
        exit: { x: WIDTH3, transition: { ...slide, duration: 0.16 } },
        transition: slide,
        children: /* @__PURE__ */ (0, jsx)(Panel, { onClose })
      }
    ) }, "drawer") });
  });

export { FilterDrawer };
