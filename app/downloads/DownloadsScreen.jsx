// MODIFIED: KPI strip on top, segmented filter bar (no pills), full-width list.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { DownloadRow, linksOf, primaryKey } from './DownloadRow.jsx';
import { SummaryPanel } from './SummaryPanel.jsx';
import { PasswordDialog } from './PasswordDialog.jsx';
import { URLDialog } from './URLDialog.jsx';
import { nextLinks } from './pasted-links.js';
import { cause, explainError } from './errors.js';
import { useJobs } from './useQueue.js';
import { formatNumber2, t } from '../i18n/core.js';
import { SPAN_MAX, fitBytes } from '../i18n/fit.js';
import { useT } from '../i18n/index.js';
import { getGame } from '../state/catalog.js';
import { BUSY, COMPLETE } from '../state/download-queue.js';
import { downloadQueue, storageRoots } from '../state/downloads.js';
import { useDownloadRoot } from '../state/download-root.js';
import { enqueueLink } from '../state/link-download.js';
import { usePkgMode } from '../state/pkg-mode.js';
import { useNavActions } from '../state/nav.jsx';
import { Button2 } from '../ui/Button.jsx';
import { ButtonHints } from '../ui/ButtonHints.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { HINT } from '../ui/Legend.jsx';
import { colors } from '../ui/colors.js';
import { EASE_OUT } from '../ui/ease.js';
import { GUTTER, HAIRLINE, RADIUS_PILL, SEGMENT_H } from '../ui/tokens.js';
import { FocusScope, ScrollView, Text, View, motion, useIsFocused, transitions } from '@ps5-react/core';

  var LIST_HINTS = [
    HINT.select,
    { button: "square", label: "hints.pauseResume" },
    { button: "triangle", label: "hints.gamePage" },
    HINT.back
  ];
  var EMPTY_HINTS = [HINT.select, HINT.back];
  var EMPTY_KEY = "downloads:empty";
  // The filter bar's right-hand segment, the one above a row's buttons.
  var STRIP_KEY = "downloads-filter:completed";
  // The link box button above the list ("Download from link").
  var ADD_KEY = "downloads:addlink";
  var listAnim = { hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.08 } } };
  var rowAnim = { hidden: { opacity: 0, y: 16 }, shown: { opacity: 1, y: 0, transition: transitions.panel } };
  var headerAnim = { hidden: { opacity: 0, y: 10 }, shown: { opacity: 1, y: 0, transition: { type: "tween", duration: 0.3, ease: EASE_OUT } } };
  function summary(jobs) {
    const count = (states) => jobs.filter((job2) => states.includes(job2.state)).length;
    return [
      [count(BUSY), "inProgress"],
      [count(["paused", "awaiting-browser"]), "paused"],
      [count(["failed"]), "failed"],
      [count(COMPLETE), "completed"]
    ].filter(([n]) => n > 0).map(([n, key]) => t(`downloads.summary.${key}`, { count: n })).join(" \xB7 ");
  }
  function Segment({ label, count, current, focusKey, autoFocus, nextFocusDown, onPress }) {
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, autoFocus, onPress, nextFocusDown, style: (_state) => [{ height: SEGMENT_H, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, borderRadius: RADIUS_PILL }, current ? { backgroundColor: colors.accent } : focused ? { backgroundColor: colors.surface2 } : null], children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: current ? "#1a1408" : focused ? "#eef3ff" : "#9fb2e2", lineHeight: 26 }, children: label }),
      count > 0 ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: current ? "#1a1408b3" : "#5f72a8", lineHeight: 26 }, children: formatNumber2(count) }) : null
    ] });
  }
  // An action's own failure, said as the rows say it (downloads/errors.js): ShadowMount's HTTP
  // status is only a status and reads as what to check instead; its other wording already carries
  // the advice and stays as written, and so does every other error (issue #12: the raw line was
  // shown here as it came).
  function shadowFailure(message) {
    if (!/ShadowMount/.test(message)) return message;
    const { title, action } = explainError(message);
    return action ? `${title}. ${action}` : title;
  }
  function Empty({ error: error2, onBrowse }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 144 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: "download", size: 32, color: colors.subtle }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { marginTop: 24, fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#eef3ff", lineHeight: 42 }, children: t2(error2 ? "downloads.unavailable" : "downloads.empty") }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { marginTop: 6, width: 720, textAlign: "center", fontFamily: "Inter-Regular", fontSize: 24, color: "#9fb2e2", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 36 }, children: error2 || t2("downloads.emptyDetail") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 36 }, children: /* @__PURE__ */ (0, jsx)(Button2, { variant: "outline", label: t2("downloads.browseGames"), focusKey: EMPTY_KEY, autoFocus: true, onPress: onBrowse }) })
    ] });
  }
  function DownloadsScreen({ onBack, onBrowse, onOpenGame }) {
    const t2 = useT();
    const { jobs, error: error2 } = useJobs();
    (0, useEffect)(() => {
      try {
        void downloadQueue().syncInstalls();
      } catch {
      }
    }, []);
    const [failure, setFailure] = (0, useState)("");
    const [filter, setFilter] = (0, useState)("all");
    const [asking, setAsking] = (0, useState)(null);
    // A failed download whose link expired in the queue gets its new one pasted here: the dialog
    // opens on the reserve's next link when the player pasted several at once.
    const [replacing, setReplacing] = (0, useState)(null);
    // The link box ("Download from link"): a .pkg, .fpkg or any other file link pasted into URLDialog.
    const [adding, setAdding] = (0, useState)(false);
    const chosenRoot = useDownloadRoot();
    const pkgSetting = usePkgMode();
    // A download that fails on its archive password while this page is open asks for it at once; one that
    // was already failed when the page opened keeps its "Enter password" button instead.
    const seen = (0, useRef)(null);
    (0, useEffect)(() => {
      const before = seen.current;
      seen.current = new Map(jobs.map((job2) => [job2.id, job2.state]));
      if (!before || asking || replacing || adding) return;
      const failed = jobs.find((job2) => job2.state === "failed" && before.has(job2.id) && before.get(job2.id) !== "failed" && /archive password|RAR5 password|passphrase/i.test(cause(job2.error || "")));
      if (failed) setAsking(failed);
    }, [jobs]);
    const { focusLater } = useNavActions();
    const focused = (0, useRef)(null);
    const latest2 = (0, useRef)(jobs);
    latest2.current = jobs;
    const filterRef = (0, useRef)("all");
    filterRef.current = filter;
    const groupOf = (job2) => BUSY.includes(placed(job2)) ? "active" : ["paused", "failed", "awaiting-browser"].includes(placed(job2)) ? "stopped" : COMPLETE.includes(placed(job2)) ? "completed" : null;
    const neighbor = (job2) => {
      const list = latest2.current;
      const index = list.findIndex((item) => item.id === job2.id);
      for (const step of [1, -1]) {
        for (let i = index + step; i >= 0 && i < list.length; i += step) {
          if (filterRef.current === "all" || groupOf(list[i]) === filterRef.current) return primaryKey(list[i].id);
        }
      }
      return list.length > 1 ? `downloads-filter:${filterRef.current}` : EMPTY_KEY;
    };
    const [handlers] = (0, useState)(() => ({
      run(job2, name) {
        setFailure("");
        if (name === "password") {
          setAsking(job2);
          return;
        }
        if (name === "replaceLink") {
          setReplacing(job2);
          return;
        }
        const target = ["remove", "cancel"].includes(name) ? neighbor(job2) : null;
        try {
          void Promise.resolve(downloadQueue()[name](job2.id)).catch((caught) => setFailure(caught.message));
          if (target) focusLater(target);
        } catch (caught) {
          setFailure(caught.message);
        }
      },
      openGame: (job2) => {
        if (getGame(job2.gameId)) {
          onOpenGame(job2.gameId, primaryKey(job2.id));
          return;
        }
        // A job outside the catalog (a link box download, or a game from an online source):
        // "Continue on page" opens the page it waits on, or starts the browser capture.
        try {
          void Promise.resolve(downloadQueue().openBrowser(job2.id)).catch((caught) => setFailure(caught.message));
        } catch (caught) {
          setFailure(caught.message);
        }
      },
      focusRow: (job2) => {
        focused.current = job2;
      }
    }));
    const back2 = () => {
      onBack();
      return true;
    };
    // The link box: the first pasted link starts a download at once and the links after it wait as
    // spares (link-download.js). A .pkg or .fpkg goes where the PKG setting says (pkg-mode.js:
    // "here" keeps it in the app, "console" hands it to the PS5, "ask" tries the PS5 first); any
    // other file is downloaded here by the queue's own format rules. The drive is the one picked in
    // settings when it is mounted, else the first one there.
    const addLink = (links) => {
      let root = null;
      try {
        const roots = storageRoots();
        root = roots.includes(chosenRoot) ? chosenRoot : roots[0];
      } catch {}
      if (!root) throw new Error(t2("downloads.addLinkNoDrive"));
      const streamMode = pkgSetting === "app" ? "here" : pkgSetting === "console" ? "console" : void 0;
      setFailure("");
      enqueueLink(downloadQueue(), { links, root, streamMode });
    };
    const onAction = (action) => {
      const job2 = focused.current && jobs.find((item) => item.id === focused.current.id);
      if (!job2) return false;
      if (action === "triangle") handlers.openGame(job2);
      else if (action === "square" && BUSY.includes(job2.state)) handlers.run(job2, "pause");
      else if (action === "square" && ["paused", "failed"].includes(job2.state)) handlers.run(job2, "resume");
      else
        return false;
      return true;
    };
    const placed = (job2) => job2.removingFrom ?? job2.state;
    const active2 = jobs.filter((job2) => BUSY.includes(placed(job2)));
    const stopped = jobs.filter((job2) => ["paused", "failed", "awaiting-browser"].includes(placed(job2)));
    const done = jobs.filter((job2) => COMPLETE.includes(placed(job2)));
    const groups = { all: [...active2, ...stopped, ...done], active: active2, stopped, completed: done };
    const filtered = groups[filter];
    const first = filtered[0];
    // The rows in the order they are drawn: Up and Down go from a row to the one above or below it in
    // this list, and Down from the filter bar's segments goes to the first of them. Up from the first
    // row goes to the bar's right-hand segment, not to the summary panel above, which the D-pad found
    // nearer (2026-10-25).
    const near = filtered.map(linksOf);
    const strip = { info: STRIP_KEY, primary: STRIP_KEY, replace: STRIP_KEY, delete: STRIP_KEY };
    const links = new Map(filtered.map((job2, index) => [job2.id, { up: index ? near[index - 1] : strip, down: near[index + 1] }]));
    const firstRowKey = filtered.length ? primaryKey(filtered[0].id) : EMPTY_KEY;
    const FILTERS = [
      ["all", "downloads.filter.all", groups.all.length],
      ["active", "downloads.section.active", active2.length],
      ["stopped", "downloads.section.stopped", stopped.length],
      ["completed", "downloads.section.completed", done.length]
    ];
    return /* @__PURE__ */ (0, jsx)(FocusScope, { autoFocus: true, onBack: back2, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1 }, children: [
      /* @__PURE__ */ (0, jsxs)(motion.View, { variants: listAnim, initial: "hidden", animate: "shown", style: { gap: 14 }, children: [
        /* @__PURE__ */ (0, jsxs)(motion.View, { variants: headerAnim, style: { flexDirection: "row", alignItems: "flex-end", gap: 48, paddingHorizontal: GUTTER, paddingTop: 40, paddingBottom: 4 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 4 }, children: [
            /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 14 }, children: [
              /* @__PURE__ */ (0, jsx)(Icon, { name: "download", size: 22, color: colors.accent }),
              /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 36, fontWeight: 600, color: "#eef3ff", lineHeight: 48, letterSpacing: -1 }, children: fitBytes(t2("downloads.title"), SPAN_MAX) })
            ] }),
            jobs.length ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, color: "#5f72a8", lineHeight: 28 }, children: fitBytes(summary(jobs), SPAN_MAX) }) : null
          ] }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { width: 420, fontFamily: "Inter-Regular", fontSize: 20, color: "#eef3ff", numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 28 }, children: shadowFailure(failure) })
        ] }),
        /* @__PURE__ */ (0, jsx)(View, { style: { height: 1, marginHorizontal: GUTTER, backgroundColor: HAIRLINE } }),
        /* @__PURE__ */ (0, jsx)(SummaryPanel, { error: error2, onFocus: () => {
          focused.current = null;
        } }),
        /* @__PURE__ */ (0, jsxs)(motion.View, { variants: headerAnim, style: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: GUTTER, paddingBottom: 14 }, children: [
          jobs.length > 0 ? /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 4, padding: 4, borderRadius: RADIUS_PILL, backgroundColor: colors.surface, borderWidth: 1, borderColor: HAIRLINE }, children: FILTERS.map(
            ([key, labelKey, count]) => /* @__PURE__ */ (0, jsx)(Segment, { label: t2(labelKey), count, current: filter === key, focusKey: `downloads-filter:${key}`, nextFocusDown: firstRowKey, onPress: () => setFilter(key) }, key)
          ) }) : null,
          /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }),
          // The link box: a .pkg, .fpkg or any other file link the player pastes (URLDialog).
          /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", icon: "globe", label: t2("downloads.addLink"), focusKey: ADD_KEY, nextFocusDown: firstRowKey, onPress: () => {
            setFailure("");
            setAdding(true);
          } })
        ] })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1, paddingHorizontal: GUTTER }, children: jobs.length > 0 ? /* @__PURE__ */ (0, jsx)(ScrollView, { style: { flex: 1 }, children: filtered.length ? /* @__PURE__ */ (0, jsx)(motion.View, { variants: listAnim, initial: "hidden", animate: "shown", style: { gap: 14, paddingBottom: 60 }, children: filtered.map(
        (job2) => /* @__PURE__ */ (0, jsx)(
          motion.View,
          {
            variants: rowAnim,
            style: { position: "relative" },
            children: /* @__PURE__ */ (0, jsx)(
              DownloadRow,
              {
                job: job2,
                game: getGame(job2.gameId) ?? { title: job2.title, art: {} },
                autoFocus: job2 === first,
                up: links.get(job2.id).up,
                down: links.get(job2.id).down,
                run: handlers.run,
                onOpenGame: handlers.openGame,
                onFocusRow: handlers.focusRow
              }
            )
          },
          job2.id
        )
      ) }) : /* @__PURE__ */ (0, jsx)(View, { style: { paddingTop: 96, alignItems: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 24, color: "#5f72a8" }, children: t2("downloads.empty") }) }) }) : /* @__PURE__ */ (0, jsx)(Empty, { error: error2, onBrowse }) }),
      /* @__PURE__ */ (0, jsx)(ButtonHints, { hints: jobs.length > 0 ? LIST_HINTS : EMPTY_HINTS }),
      asking ? /* @__PURE__ */ (0, jsx)(PasswordDialog, { title: t2("downloads.passwordTitle", { title: asking.title }), detail: t2("downloads.passwordDetail"), submit: (value) => downloadQueue().retryWithPassword(asking.id, value), onClose: () => {
        const key = primaryKey(asking.id);
        setAsking(null);
        focusLater(key);
      } }) : null,
      replacing ? /* @__PURE__ */ (0, jsx)(URLDialog, { title: t2("downloads.replaceTitle"), detail: t2("downloads.replaceDetail"), initial: replacing.linkPool?.[0] ?? "https://", submit: (links) => downloadQueue().continueWithLinks(replacing.id, nextLinks(replacing.linkPool, links)), onClose: () => {
        const key = primaryKey(replacing.id);
        setReplacing(null);
        focusLater(key);
      } }) : null,
      adding ? /* @__PURE__ */ (0, jsx)(URLDialog, { title: t2("downloads.addLinkTitle"), detail: t2("downloads.addLinkDetail"), initial: "https://", submit: addLink, onClose: () => {
        setAdding(false);
        focusLater(ADD_KEY);
      } }) : null
    ] }) });
  }

export { DownloadsScreen };
