// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useMemo, useState } from 'react';
import { URLDialog } from '../downloads/URLDialog.jsx';
import { DownloadTipsDialog } from './DownloadTipsDialog.jsx';
import { StreamChoiceDialog } from './StreamChoiceDialog.jsx';
import { About } from './About.jsx';
import { DownloadButton } from './DownloadButton.jsx';
import { GameFacts } from './GameFacts.jsx';
import { GameHero } from './GameHero.jsx';
import { InstallToast, TOAST_MS } from './InstallToast.jsx';
import { MediaGallery } from './MediaGallery.jsx';
import { OptionsSheet } from './OptionsSheet.jsx';
import { CARD, RAIL_INNER, RAIL_W, RailLabel } from './Rail.jsx';
import { ShotViewer } from './ShotViewer.jsx';
import { SourcePicker } from './SourcePicker.jsx';
import { VersionSheet } from './VersionSheet.jsx';
import { useT } from '../i18n/index.js';
import { featureLabel, relatedGames } from '../state/catalog.js';
import { downloadQueue } from '../state/downloads.js';
import { useNavActions } from '../state/nav.jsx';
import { useStoreState } from '../state/store.jsx';
import { GameCard, useFavoriteAction } from '../ui/GameCard.jsx';
import { SectionHeader } from '../ui/SectionHeader.jsx';
import { lightGame, unlight } from '../ui/lightBar.js';
import { playNotify } from '../ui/sounds.js';
import { AnimatePresence, FocusScope, ScrollView, Text, View } from '@ps5-react/core';

  var CARD_WIDTH2 = 189;
  function Features({ features: features2 }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f6f4", lineHeight: 42, letterSpacing: -0.75 }, children: t2("game.features") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 24, flexDirection: "row", flexWrap: "wrap", gap: 12 }, children: features2.map(
        (feature) => /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 9, backgroundColor: "#12171b", paddingHorizontal: 18, paddingVertical: 9 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4e6", lineHeight: 30 }, children: featureLabel(feature) }) }, feature)
      ) })
    ] });
  }
  function Related({ games: games2, onOpenGame }) {
    const t2 = useT();
    // MODIFIED (R4): Related lives in the page's left column now; the rail took the old right
    // column out of the row, so the 120 px lead-in above it is the column's 30 px gap.
    return /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, children: [
      /* @__PURE__ */ (0, jsx)(SectionHeader, { title: t2("game.moreLikeThis") }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", columnGap: 24 }, children: games2.slice(0, 5).map(
        (other) => /* @__PURE__ */ (0, jsx)(GameCard, { game: other, width: CARD_WIDTH2, onPress: () => onOpenGame(other) }, other.id)
      ) })
    ] });
  }
  function GameScreen({ game, download, onBack, onOpenGame }) {
    const [dialog, setDialog] = (0, useState)(null);
    const [toast, setToast] = (0, useState)(null);
    const [viewing, setViewing] = (0, useState)(null);
    const { focusLater } = useNavActions();
    const Dialog = { source: SourcePicker, options: OptionsSheet, version: VersionSheet, tips: DownloadTipsDialog, stream: StreamChoiceDialog }[dialog?.kind] ?? URLDialog;
    // relatedGames scans every game in the catalog (state/catalog.js): one pass per render of
    // this screen is what a page used to cost. The store's feed tick is the only thing that
    // changes its result — a ZSTD merge that added games — so the pass runs for this game and
    // for each such merge, not for every focus or dialog change.
    const { feedTick } = useStoreState();
    const related = (0, useMemo)(() => relatedGames(game), [game, feedTick]);
    const about = game.about.filter((text) => text.trim());
    (0, useEffect)(() => {
      const key = `page:${game.id}`;
      lightGame(key, game);
      return () => unlight(key);
    }, [game.id]);
    (0, useEffect)(() => {
      if (!toast) return void 0;
      playNotify();
      const timer = setTimeout(() => setToast(null), TOAST_MS);
      return () => clearTimeout(timer);
    }, [toast]);
    (0, useEffect)(() => {
      let known;
      const queued = (jobs) => jobs.filter((job2) => job2.gameId === game.id).length;
      try {
        return downloadQueue().subscribe((jobs) => {
          // The capture dialog is drawn app-wide now (downloads/CaptureLayer.jsx): this screen only
          // counts its own downloads for the toast (2026-12-18).
          const count = queued(jobs);
          if (known !== void 0 && count > known) setToast("started");
          known = count;
        });
      } catch {
        return void 0;
      }
    }, [game.id]);
    const onAction = useFavoriteAction(game);
    const t2 = useT();
    const back2 = () => {
      onBack();
      return true;
    };
    // Down from the rail goes to the screenshots, or else to the description's Show more: without
    // either named, focus took the nearest card of "More like this" past the description.
    const nextDown = game.shots.length > 0 ? "game:shots" : about.length > 0 ? "game:about" : void 0;
    return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: back2, onAction, children: /* @__PURE__ */ (0, jsxs)(View, { style: { position: "relative", flex: 1 }, children: [
      // MODIFIED (R4): a fixed band over a content row — the left column scrolls the page, the
      // right rail keeps the download, its sources and the facts always in view
      // (plan-descargas.md, mockups/game-h.html).
      /* @__PURE__ */ (0, jsx)(GameHero, { game, onBack }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, minHeight: 0, flexDirection: "row", gap: 34, paddingHorizontal: 48, paddingTop: 26, paddingBottom: 32 }, children: [
        /* @__PURE__ */ (0, jsx)(ScrollView, { style: { flex: 1 }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 30 }, children: [
          game.shots.length > 0 ? /* @__PURE__ */ (0, jsx)(MediaGallery, { shots: game.shots, nextDown: about.length > 0 ? "game:about" : void 0, onOpen: setViewing }) : null,
          about.length > 0 ? /* @__PURE__ */ (0, jsx)(About, { paragraphs: about }) : null,
          game.features.length > 0 ? /* @__PURE__ */ (0, jsx)(Features, { features: game.features }) : null,
          related.length > 0 ? /* @__PURE__ */ (0, jsx)(Related, { games: related, onOpenGame }) : null
        ] }) }),
        /* @__PURE__ */ (0, jsx)(View, { style: { width: RAIL_W, flexShrink: 0 }, children: /* @__PURE__ */ (0, jsx)(ScrollView, { style: { flex: 1 }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(DownloadButton, { onRequestDialog: setDialog, game, start: download, onDownloaded: () => setToast("complete"), nextDown }),
          /* @__PURE__ */ (0, jsxs)(View, { style: CARD, children: [
            /* @__PURE__ */ (0, jsx)(RailLabel, { title: t2("game.details") }),
            /* @__PURE__ */ (0, jsx)(GameFacts, { game, heading: false, width: RAIL_INNER })
          ] })
        ] }) }) })
      ] }),
      viewing === null ? null : /* @__PURE__ */ (0, jsx)(ShotViewer, { shots: game.shots, start: viewing, onClose: (index) => {
        setViewing(null);
        focusLater(`game:shot:${index}`);
      } }),
      dialog ? /* @__PURE__ */ (0, jsx)(Dialog, { ...dialog, onClose: () => {
        setDialog(null);
        focusLater(dialog.from ?? `download:${game.id}`);
      } }) : null,
      /* @__PURE__ */ (0, jsx)(AnimatePresence, { children: toast ? /* @__PURE__ */ (0, jsx)(InstallToast, { game, started: toast === "started" }, toast) : null })
    ] }) });
  }

export { GameScreen };
