// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED (R4): the download lives in the game page's right rail (plan-descargas.md,
// mockups/game-h.html). It renders two cards — the download itself (CTA, note, actions,
// destination and space gauge) and the list of the game's sources — and the focus chain the
// rail's rows follow, top to bottom. Queue and download logic are untouched.

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { STALE_PARTIAL, cause, explainError } from '../downloads/errors.js';
import { WAITING, shownState } from '../downloads/labels.js';
import { nextLinks } from '../downloads/pasted-links.js';
import { Choice, TextAction } from './Choice.jsx';
import { DISABLED, DownloadLabel, statusLine } from './DownloadLabel.jsx';
import { MoreOptions, ProblemNote } from './DownloadProblem.jsx';
import { CARD, CARD_HL, RAIL_INNER, RailLabel } from './Rail.jsx';
import { canDownload, spaceAdvice, spaceNeeded } from './releases.js';
import { describeSource, preferredRelease, sourceSections } from './sources.js';
import { useDownload } from './useDownload.js';
import { useFreeSpace } from './useFreeSpace.js';
import { useShadowMount } from './useShadowMount.js';
import { formatPercent2 } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { colors } from '../ui/colors.js';
import { HAIRLINE } from '../ui/tokens.js';
import { editionsOf, listedId } from '../state/catalog.js';
import { BUSY, COMPLETE } from '../state/download-queue.js';
import { downloadRoot, setDownloadRoot, storageIndex } from '../state/download-root.js';
import { downloadQueue, driveName, freeBytes, storageRoots } from '../state/downloads.js';
import { useNavActions } from '../state/nav.jsx';
import { formatBytes } from '../state/size.js';
import { MARGIN2 } from '../state/space.js';
import { useStoreActions, useWishlist } from '../state/store.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { glide } from '../ui/ProgressBar.jsx';
import { ShimmerText } from '../ui/ShimmerText.jsx';
import { Shine } from '../ui/Shine.jsx';
import { EASE_OUT } from '../ui/ease.js';
import { logical } from '../ui/scale.js';
import { pkgMode } from '../state/pkg-mode.js';
import { Button2 } from '../ui/Button.jsx';
import { WishHeart } from '../ui/WishHeart.jsx';
import { DownloadFormats, Platform, Text, View, motion } from '@ps5-react/core';

  // Motion and Shine read design units (the engine scales them to the screen); the CTA itself is
  // laid out in screen px, so the rail's inner width crosses between both.
  var WIDTH6 = logical(RAIL_INNER);
  var GB2 = 1e9;
  var STATUS = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30 };
  var MONO = { fontFamily: "JetBrainsMono-Regular", fontSize: 16, lineHeight: 22 };
  // How a source is had, said once under the CTA and again as the dot on its row in the card
  // below: green in Padrino Store, cyan from a host page the app reads, amber only in the
  // console's own browser. Sources in other groups (add-ons, updates, patches, unavailable)
  // have no line here; they are listed in the picker.
  var ACCESS = {
    direct: { text: "sources.section.direct", color: "#86ff6a" },
    page: { text: "sources.section.page", color: "#00d2ef" },
    browser: { text: "errors.needsBrowser", color: "#fbbf24" }
  };
  // The badge the eyebrow and the source rows carry, by the same group.
  var BADGE = {
    direct: { text: "tips.badge.direct", box: { backgroundColor: "#45e82b24", borderColor: "#45e82b73", color: "#86ff6a" } },
    page: { text: "sources.section.page", box: { backgroundColor: "#00d2ef1f", borderColor: "#00d2ef66", color: "#00d2ef" } },
    browser: { text: "tips.badge.browser", box: { backgroundColor: "#fbbf241f", borderColor: "#fbbf2466", color: "#fbbf24" } }
  };
  var DOT = { direct: "#45e82b", page: "#00d2ef", browser: "#fbbf24" };
  function DownloadButton({ game, start, onDownloaded, nextDown, onRequestDialog }) {
    const t2 = useT();
    const releases = game.releases || [];
    const [selected, setSelected] = (0, useState)(() => {
      let jobs = [];
      try {
        jobs = downloadQueue().snapshot().filter((job3) => job3.gameId === game.id);
      } catch {
      }
      const owned2 = jobs.map((job3) => releases.findIndex((release2) => release2.id === (job3.requestedId ?? job3.release.id))).find((index) => index >= 0);
      return owned2 ?? preferredRelease(releases);
    });
    const [roots] = (0, useState)(() => {
      try {
        return storageRoots();
      } catch {
        return ["/data"];
      }
    });
    const [storage, setStorage] = (0, useState)(() => {
      const first = releases[preferredRelease(releases)];
      // The drive picked last time (issue #103), unless it went away or has no room for this release.
      return storageIndex(roots, downloadRoot(), (root2) => {
        const need2 = spaceNeeded(first, root2);
        // Unknown is not "does not fit": a drive the console would not let us measure still has
        // room, and refusing it is what put "this drive does not fit" on games with space to spare.
        const free2 = freeBytes(root2);
        return !need2 || free2 === null || free2 >= need2 + MARGIN2;
      });
    });
    const release = releases[selected];
    const download = useDownload(game, release, roots[storage]);
    const { progress, restart, remove, deleteFromDisk, job: job2, error: error2 } = download;
    const free = useFreeSpace(roots, download.status, !job2);
    const need = spaceNeeded(release, roots[storage]);
    const lacking = download.status === "idle" && need && free[storage] !== null && free[storage] < need + MARGIN2;
    const stale = ["paused", "failed"].includes(download.status) && STALE_PARTIAL.test(cause(error2));
    // A PKG the PS5's Downloads took is theirs to install: "Installed" here said what had not happened.
    const streamedOut = job2?.state === "installed" && job2.streamed;
    const status = lacking ? "no-space" : stale ? "stale" : streamedOut ? "streamed" : download.status;
    // A new download first shows what the chosen source is and how to use it (DownloadTipsDialog);
    // resuming, installing or pausing one already queued goes straight on.
    // A PKG goes to the PS5's own Downloads, in the background, or stays in Padrino Store: the player says
    // which before it starts, or once for every PKG (pkg-mode.js). A file that may turn out to be a PKG
    // (a ".binary") follows what was remembered, and tries the console first otherwise.
    const startNew = () => {
      const mode = pkgMode();
      const pkg = Platform.OS === "ps5" && ["pkg", "fpkg"].includes(String(release?.format || "").toLowerCase()) && !release?.parts;
      if (pkg && mode === "ask") onRequestDialog({ kind: "stream", game, release, submit: (choice) => download.advance(choice) });
      else download.advance(mode === "app" ? "here" : mode === "console" ? "console" : void 0);
    };
    // "Use the better alternative" in the tips dialog: the pick is remembered, the source changes,
    // and once the re-render carries it the download starts with it — the same press the main
    // button would do, one dialog sooner.
    const pendingAlternative = (0, useRef)(null);
    (0, useEffect)(() => {
      if (pendingAlternative.current !== null && pendingAlternative.current === selected) {
        pendingAlternative.current = null;
        startNew();
      }
    }, [selected]);
    const begin = () => {
      if (stale) restart();
      else if (lacking) return;
      // A homebrew app has one source, its developer's GitHub release: the tips are about choosing hosts.
      else if (status === "idle" && release && !game.homebrew) onRequestDialog({
        kind: "tips",
        game,
        release,
        submit: startNew,
        changeSource: () => chooseSource(),
        space: { need, free: free[storage] ?? null },
        useAlternative: (other) => {
          pendingAlternative.current = other;
          pick2(other);
        }
      });
      else if (status === "idle") startNew();
      else download.advance();
    };
    // The picker's game + add-ons press: every source the press picked, the PKG question asked
    // once for the whole batch when it is still open, then queued in order — the game first,
    // its add-ons behind it (sources.js batchReleases).
    const startAll = (indices) => {
      const mode = pkgMode();
      const pkg = (index) => Platform.OS === "ps5" && ["pkg", "fpkg"].includes(String(releases[index]?.format || "").toLowerCase()) && !releases[index]?.parts;
      if (indices.some(pkg) && mode === "ask") onRequestDialog({ kind: "stream", game, release: releases[indices[0]], submit: (choice) => download.enqueueMany(indices.map((index) => releases[index]), choice) });
      else download.enqueueMany(indices.map((index) => releases[index]), mode === "app" ? "here" : mode === "console" ? "console" : void 0);
    };
    const { openEdition, focusLater, push } = useNavActions();
    const editions = editionsOf(game);
    const advance = () => {
      if (status !== "idle" || editions.length < 2) {
        begin();
        return;
      }
      onRequestDialog({
        kind: "version",
        title: game.title,
        editions,
        current: game.id,
        submit: (edition2) => {
          if (edition2.id === game.id) begin();
          else openEdition(edition2.id, true);
        }
      });
    };
    const latest2 = (0, useRef)(null);
    latest2.current = { status, begin };
    (0, useEffect)(() => {
      if (!start) return void 0;
      const id = setTimeout(() => {
        if (latest2.current.status === "idle") latest2.current.begin();
      }, 0);
      return () => clearTimeout(id);
    }, []);
    const shadowMount = useShadowMount(DownloadFormats.images.includes(release?.format));
    const browser = status === "awaiting-browser";
    const step = job2?.parts ? { part: job2.partIndex + 1, parts: job2.parts.length } : null;
    const requestFile = () => onRequestDialog({
      title: step ? t2("download.partFileLink", step) : t2("download.fileLink"),
      detail: t2("download.fileLinkDetail"),
      initial: job2?.linkPool?.[0] ?? "https://",
      submit: (links) => downloadQueue().continueWithLinks(job2.id, nextLinks(job2.linkPool, links))
    });
    const written = (job2?.parts?.[job2.partIndex]?.written ?? job2?.written) > 0;
    const recoverable = ["paused", "failed", "stale"].includes(status) || browser;
    const choosing = !job2 || browser && !written;
    const sizeGb = job2?.total ? job2.total / GB2 : release?.sizeBytes ? release.sizeBytes / GB2 : game.sizeGb;
    const inProgress = BUSY.includes(status) || status === "paused";
    const sizeless = inProgress && !job2?.total;
    const amount = sizeless ? formatBytes(job2?.written || 0) : formatPercent2(Math.round(progress * 100));
    const shown = job2 && shownState(job2) === "finishing" ? "finishing" : status;
    const [state, line] = statusLine(stale ? download.status : shown, progress, sizeGb);
    const detail2 = sizeless ? t2("download.soFar", { size: formatBytes(job2?.written || 0) }) : line;
    // ShadowMount is only worth naming once there is a download to mount: a page with no job at
    // all (idle) would carry a system warning the player cannot act on yet.
    const problem = browser ? {
      title: step ? t2("download.browser.partTitle", step) : t2("download.browser.title"),
      action: t2("download.browser.action")
    } : error2 ? explainError(error2, Boolean(job2?.release.parts)) : lacking ? { title: t2("download.noFit"), action: spaceAdvice(roots, free, storage, need) } : shadowMount || status === "idle" || status === "installed" || status === "streamed" ? null : { title: t2("shadowMount.offTitle"), action: t2("shadowMount.offAction") };
    const notice = job2?.message;
    const pick2 = (index) => {
      if (index !== selected && job2 && !written && ["awaiting-browser", "failed", "paused"].includes(job2.state)) downloadQueue().remove(job2.id);
      setSelected(index);
    };
    const chooseSource = (from) => onRequestDialog({
      kind: "source",
      title: game.title,
      releases,
      selected,
      submit: pick2,
      submitAll: startAll,
      from,
      editions,
      current: game.id,
      onEdition: (id) => openEdition(id)
    });
    const saved = job2?.written ? formatBytes(job2.written) : null;
    const removal = { icon: "x", label: t2("download.remove.label"), detail: t2("download.remove.detail"), onSelect: remove };
    const deletion = job2 && {
      icon: "trash",
      label: t2("hints.delete"),
      detail: job2.artifact.destination,
      onSelect: deleteFromDisk,
      armed: { label: t2("hints.confirmDelete"), detail: t2("files.confirmDelete", { size: formatBytes(job2.total || 0) }) }
    };
    const moveItem = job2 && roots.length > 1 && {
      icon: "folder",
      label: t2("download.move.label"),
      detail: t2("download.move.detail", { drive: driveName(roots[(roots.indexOf(job2.root) + 1) % roots.length]) }),
      onSelect: () => {
        const nextRoot = roots[(roots.indexOf(job2.root) + 1) % roots.length];
        if (nextRoot && nextRoot !== job2.root) {
          downloadQueue().relocate(job2.id, nextRoot).catch(() => {});
        }
      },
      next: true
    };
    const options = COMPLETE.includes(status) ? [moveItem, removal, deletion].filter(Boolean) : recoverable ? [
      stale ? null : {
        icon: "restart",
        label: t2("download.restart.label"),
        detail: saved ? t2("download.restart.detailSaved", { size: saved }) : t2("download.restart.detail"),
        onSelect: restart
      },
      removal,
      releases.length > 1 ? {
        icon: "list",
        label: t2("download.otherSource.label"),
        detail: t2("download.otherSource.detail"),
        onSelect: () => chooseSource(moreFocus),
        next: true
      } : null
    ].filter(Boolean) : [];
    const openOptions = () => onRequestDialog({ kind: "options", title: game.title, items: options });
    const [pulse3, setPulse] = (0, useState)(false);
    const hidden = (1 - progress) * WIDTH6;
    const favoriteFocus = `favorite:${game.id}`;
    const sourceFocus = `download-source:${game.id}`;
    const storageFocus = `download-storage:${game.id}`;
    const moreFocus = `download-more:${game.id}`;
    const browserFocus = `download-continue:${game.id}`;
    const queueFocus = `download-queue:${game.id}`;
    const mainFocus = `download:${game.id}`;
    const srcFocus = (index) => `download-src:${game.id}:${index}`;
    const disabled = DISABLED.includes(status);
    const sourceChoice = releases.length > 1 || editions.length > 1;
    // What the cards say: the selected source's line under the CTA, and every base source the
    // rail lists (add-ons, updates, patches and unavailable rows stay in the picker).
    const described = release ? describeSource(release) : null;
    const access = described ? ACCESS[described.group] ?? null : null;
    const srcItems = sourceSections(releases)
      .filter((section) => BADGE[section.group])
      .flatMap((section) => section.items.map((item) => ({ ...item, group: section.group })));
    // The sources card's eyebrow opens the full picker — only while a pick is possible: with a
    // download running the source row used to be gone, and it stays gone (nothing here may
    // swap the release under a job).
    const sourceHeader = Boolean(choosing && release && sourceChoice && releases.length);
    const chain = [
      mainFocus,
      favoriteFocus,
      options.length > 0 && moreFocus,
      // Only while the row is focusable: with one drive Choice renders its plain branch (no
      // focusKey), and a chain entry for a key that was never registered stops the D-pad dead.
      !job2 && release && roots.length > 1 && storageFocus,
      browser && browserFocus,
      job2 && queueFocus,
      sourceHeader && sourceFocus,
      ...(choosing ? srcItems.map((item) => srcFocus(item.index)) : [])
    ].filter(Boolean);
    const after = (key) => chain[chain.indexOf(key) + 1] ?? nextDown;
    const wished = useWishlist().includes(listedId(game.id));
    const { toggleWish } = useStoreActions();
    (0, useEffect)(() => {
      if (canDownload(game) && disabled) focusLater(`favorite:${game.id}`);
    }, []);
    // The queue already holds a finished job when the page opens, so status starts COMPLETE for
    // an installed title: the toast and its sound belong to the completion that just happened,
    // not to every visit of a download that finished long ago.
    const wasComplete = (0, useRef)(COMPLETE.includes(status));
    (0, useEffect)(() => {
      const complete = COMPLETE.includes(status);
      const finished = complete && !wasComplete.current;
      wasComplete.current = complete;
      if (!finished) return;
      setPulse(true);
      onDownloaded();
    }, [status]);
    const eyebrow = [t2("tips.eyebrow"), described?.name, described && BADGE[described.group] ? t2(BADGE[described.group].text) : null].filter(Boolean).join(" · ");
    // The gauge shows how much of the picked drive's free space this download takes: the bar is
    // the free space, the segment what the game needs (amber when it does not fit). The console
    // reports free bytes, not the drive's total, so there is no "of 931 GB" figure to draw.
    const room = free[storage];
    const fill = !need || room === null ? 0 : room <= 0 ? 1 : Math.min(need / room, 1);
    const gaugeNote = !need ? null : lacking ? { text: t2("download.noFit"), color: "#fbbf24" } : { text: t2("download.status.needs", { size: formatBytes(need) }), color: "#5eead4" };
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* --- Card 1: the download --- */
      /* @__PURE__ */ (0, jsxs)(View, { style: [CARD, CARD_HL], children: [
        /* @__PURE__ */ (0, jsx)(RailLabel, { title: eyebrow }),
        /* @__PURE__ */ (0, jsxs)(
          View,
          {
            onPress: advance,
            autoFocus: canDownload(game) && !disabled,
            focusKey: mainFocus,
            nextFocusDown: after(mainFocus),
            style: (_state) => [
              { position: "relative", height: 64, width: RAIL_INNER, borderRadius: 12 },
              disabled ? { borderWidth: 1, borderColor: "#45e82b33" } : inProgress ? { backgroundColor: "#12171b" } : [{ backgroundColor: "#45e82b" }, _state.focused ? { backgroundColor: "#86ff6a" } : null]
            ],
            children: [
              /* @__PURE__ */ (0, jsxs)(
                motion.View,
                {
                  style: { overflow: "hidden", borderRadius: 12 },
                  initial: false,
                  animate: { scale: pulse3 ? 1.035 : 1 },
                  transition: { duration: 0.225, ease: EASE_OUT },
                  onAnimationComplete: () => setPulse(false),
                  children: [
                    /* @__PURE__ */ (0, jsx)(DownloadLabel, { status: shown, amount, dark: !inProgress && !disabled }),
                    inProgress && /* @__PURE__ */ (0, jsx)(
                      motion.View,
                      {
                        style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden", backgroundColor: "#45e82b" },
                        initial: { x: -WIDTH6 },
                        animate: { x: -hidden },
                        transition: glide,
                        children: /* @__PURE__ */ (0, jsx)(motion.View, { initial: { x: WIDTH6 }, animate: { x: hidden }, transition: glide, children: /* @__PURE__ */ (0, jsx)(DownloadLabel, { status: shown, amount, dark: true }) })
                      }
                    ),
                    /* @__PURE__ */ (0, jsx)(Shine, { width: WIDTH6 })
                  ]
                }
              ),
              /* @__PURE__ */ (0, jsx)(FocusRing, {})
            ]
          }
        ),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between" }, children: [
          WAITING.includes(shown) ? /* @__PURE__ */ (0, jsx)(ShimmerText, { textStyle: STATUS, children: state }) : /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 }, children: state }),
          detail2 ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 }, children: detail2 }) : null
        ] }),
        // How the picked source is had, in the group's own colour (direct/page/browser only).
        access ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 9 }, children: [
          /* @__PURE__ */ (0, jsx)(View, { style: { width: 7, height: 7, borderRadius: 4, backgroundColor: access.color } }),
          /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: access.color, numberOfLines: 1, ellipsizeMode: "tail", flex: 1 }], children: t2(access.text) })
        ] }) : null,
        problem ? /* @__PURE__ */ (0, jsx)(ProblemNote, { title: problem.title, action: problem.action }) : notice ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 30 }, children: notice.slice(0, 160) }) : null,
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 10, alignItems: "stretch" }, children: [
          /* @__PURE__ */ (0, jsx)(
            Button2,
            {
              variant: "outline",
              size: "sm",
              label: t2("hints.favorite"),
              onPress: () => toggleWish(game.id),
              focusKey: favoriteFocus,
              nextFocusDown: after(favoriteFocus),
              autoFocus: !canDownload(game),
              style: { flex: 1 },
              children: /* @__PURE__ */ (0, jsx)(WishHeart, { active: wished })
            }
          ),
          options.length > 0 ? /* @__PURE__ */ (0, jsx)(MoreOptions, { focusKey: moreFocus, nextFocusDown: after(moreFocus), onPress: openOptions }) : null
        ] }),
        !job2 && release ? /* @__PURE__ */ (0, jsx)(
          Choice,
          {
            focusKey: storageFocus,
            nextFocusDown: after(storageFocus),
            onPress: roots.length > 1 ? () => {
              // Picking a drive here picks it for the games after this one too (issue #103).
              const next = (storage + 1) % roots.length;
              setDownloadRoot(roots[next]);
              setStorage(next);
            } : null,
            text: [t2("download.saveTo", { drive: driveName(roots[storage]) }), free[storage] !== null && t2("download.free", { size: formatBytes(free[storage]) })].filter(Boolean).join(" \xB7 ")
          }
        ) : null,
        // The space gauge: free space on the picked drive as the bar, this download as the
        // segment on it (the mockup's "412 / 931 GB" needs a total the console does not report).
        !job2 && release ? /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 8 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", gap: 12 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail" }], children: driveName(roots[storage]) }),
            room !== null ? /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail" }], children: t2("download.free", { size: formatBytes(room) }) }) : null
          ] }),
          /* @__PURE__ */ (0, jsx)(View, { style: { height: 12, borderRadius: 7, backgroundColor: "#12171b", borderWidth: 1, borderColor: HAIRLINE, overflow: "hidden", flexDirection: "row" }, children: fill > 0 ? /* @__PURE__ */ (0, jsx)(
            View,
            {
              style: lacking ? { width: Math.round((RAIL_INNER - 2) * fill), backgroundColor: "#fbbf24" } : { width: Math.round((RAIL_INNER - 2) * fill), backgroundGradient: { type: "linear", to: "right", stops: [{ color: "#45e82b", offset: 0 }, { color: "#86ff6a", offset: 1 }] } }
            }
          ) : null }),
          gaugeNote ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 9 }, children: [
            /* @__PURE__ */ (0, jsx)(View, { style: { width: 7, height: 7, borderRadius: 4, backgroundColor: gaugeNote.color } }),
            /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: gaugeNote.color, numberOfLines: 1, ellipsizeMode: "tail", flex: 1 }], children: gaugeNote.text })
          ] }) : null
        ] }) : null,
        browser ? /* @__PURE__ */ (0, jsx)(
          TextAction,
          {
            focusKey: browserFocus,
            nextFocusDown: after(browserFocus),
            onPress: requestFile,
            text: step ? t2("download.enterPartLink", step) : t2("download.enterLink")
          }
        ) : null,
        job2 ? /* @__PURE__ */ (0, jsx)(
          TextAction,
          {
            focusKey: queueFocus,
            nextFocusDown: after(queueFocus),
            text: t2("download.openQueue"),
            onPress: () => push({ name: "downloads" }, queueFocus)
          }
        ) : null
      ] }),
      /* --- Card 2: the game's sources --- (skipped when the picker holds them all and the
         eyebrow would have nothing to label) */
      srcItems.length > 0 || sourceHeader ? /* @__PURE__ */ (0, jsxs)(View, { style: CARD, children: [
        /* @__PURE__ */ (0, jsx)(RailLabel, { title: t2("sources.title"), focusKey: sourceHeader ? sourceFocus : void 0, nextFocusDown: sourceHeader ? after(sourceFocus) : void 0, onPress: sourceHeader ? () => chooseSource(sourceFocus) : void 0 }),
        srcItems.map((item) => {
          const info = describeSource(item.release);
          const chosen = item.index === selected;
          const key = srcFocus(item.index);
          const focusable = choosing;
          return /* @__PURE__ */ (0, jsxs)(
            View,
            {
              ...(focusable ? { focusKey: key, nextFocusDown: after(key), onPress: () => pick2(item.index) } : {}),
              style: (_state) => [
                { position: "relative", backgroundColor: colors.surface, borderWidth: 1, borderColor: chosen ? colors.accent : HAIRLINE, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 7 },
                _state.focused ? { backgroundColor: "#12171b" } : null
              ],
              children: [
                /* @__PURE__ */ (0, jsx)(FocusRing, {}),
                /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 10 }, children: [
                  /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 700, color: "#f2f6f4", lineHeight: 26, numberOfLines: 1, ellipsizeMode: "tail" }, children: info.name }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "JetBrainsMono-Regular", fontSize: 16, lineHeight: 22, letterSpacing: 1.5, numberOfLines: 1, ellipsizeMode: "tail", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 7, borderWidth: 1 }, BADGE[item.group].box], children: t2(BADGE[item.group].text).toLocaleUpperCase() }),
                  /* @__PURE__ */ (0, jsx)(View, { style: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: chosen ? "#45e82b" : "#5f6d68", alignItems: "center", justifyContent: "center" }, children: chosen ? /* @__PURE__ */ (0, jsx)(View, { style: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#45e82b" } }) : null })
                ] }),
                /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 9 }, children: [
                  /* @__PURE__ */ (0, jsx)(View, { style: { width: 7, height: 7, borderRadius: 4, backgroundColor: DOT[item.group] } }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: "#f2f6f4", flex: 1, numberOfLines: 1, ellipsizeMode: "tail" }], children: info.detail })
                ] }),
                info.size ? /* @__PURE__ */ (0, jsx)(Text, { style: [MONO, { color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail" }], children: info.size }) : null
              ]
            },
            key
          );
        })
      ] }) : null
    ] });
  }

export { DownloadButton };
