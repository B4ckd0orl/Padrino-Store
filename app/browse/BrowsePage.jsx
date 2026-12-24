// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import '../assets/JetBrainsMono-Regular.ttf';
import brandLogo from '../assets/logo.png';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo, useState } from 'react';
import { AddedRail } from './AddedRail.jsx';
import { HeroBanner } from './HeroBanner.jsx';
import { Catalog } from './Catalog.jsx';
import { CdnRail } from './CdnRail.jsx';
import { ContinueRow } from './ContinueRow.jsx';
import { FilterDrawer } from './FilterDrawer.jsx';
import { GenreRail } from './GenreRail.jsx';
import { PageHints } from './PageHints.jsx';
import { PopularRail } from './PopularRail.jsx';
import { RecentRow } from './RecentRow.jsx';
import { FocusedSection, NearSection } from './near.js';
import { Spotlight } from './Spotlight.jsx';
import { TopCharts } from './TopCharts.jsx';
import { useT } from '../i18n/index.js';
import { StoreFreeze } from '../state/store.jsx';
import { useFavoriteAction } from '../ui/GameCard.jsx';
import { Logo } from '../ui/Logo.jsx';
import { colors } from '../ui/colors.js';
import { FocusScope, Image, ScrollView, Text, View } from '@ps5-react/core';

  // The single-file install guide: the fork's GitHub repo replaces the old upstream link.
  var MIGRATE_GUIDE = "github.com/crazycoco1002-star/EL-NINO-STORE";
  function Footer() {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { marginHorizontal: -48, marginTop: 120, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderColor: "#ffc43d33", paddingHorizontal: 48, paddingVertical: 48 }, children: [
      /* @__PURE__ */ (0, jsx)(Logo, { color: colors.muted }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { alignItems: "flex-end", gap: 2 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f72a8", lineHeight: 30 }, children: t2("browse.footer") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: "#9fb2e2", lineHeight: 28 }, children: t2("browse.folderInstall") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "JetBrainsMono-Regular", fontSize: 19, color: "#ffc43d", lineHeight: 28, writingDirection: "ltr" }, children: MIGRATE_GUIDE })
      ] })
    ] });
  }
    // The store's masthead above the hero art: the round badge, the name and the tagline.
  function Brand() {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 20, paddingTop: 8 }, children: [
      /* @__PURE__ */ (0, jsx)(Image, { source: brandLogo, resizeMode: "contain", style: { width: 96, height: 96 } }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 2 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 54, fontWeight: 700, letterSpacing: 2, color: colors.fg, lineHeight: 60 }, children: "EL NI\xD1O" }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, letterSpacing: 5, color: colors.accent, lineHeight: 28 }, children: "THE WORLD IS YOURS" })
      ] })
    ] });
  }
var Sections = (0, memo)(function Sections2({ onOpenFilters }) {
    const onAction = useFavoriteAction();
    return /* @__PURE__ */ (0, jsx)(FocusScope, { onAction, children: /* @__PURE__ */ (0, jsxs)(ScrollView, { style: { flex: 1, gap: 60, paddingHorizontal: 48 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusedSection, {}),
      // Each section keeps its images in use only while focus is in it or the next one (near.js).
      /* @__PURE__ */ (0, jsx)(NearSection, { index: 0, children: /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, style: { gap: 24, paddingTop: 36 }, children: [
        /* @__PURE__ */ (0, jsx)(Brand, {}),
        /* @__PURE__ */ (0, jsx)(HeroBanner, {}),
        /* @__PURE__ */ (0, jsx)(Spotlight, {})
      ] }) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 1, children: /* @__PURE__ */ (0, jsx)(PopularRail, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 2, children: /* @__PURE__ */ (0, jsx)(AddedRail, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 3, children: /* @__PURE__ */ (0, jsx)(CdnRail, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 4, children: /* @__PURE__ */ (0, jsx)(ContinueRow, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 5, children: /* @__PURE__ */ (0, jsx)(RecentRow, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 6, children: /* @__PURE__ */ (0, jsx)(TopCharts, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 7, children: /* @__PURE__ */ (0, jsx)(GenreRail, {}) }),
/* @__PURE__ */ (0, jsx)(NearSection, { index: 8, children: /* @__PURE__ */ (0, jsx)(Catalog, { onOpenFilters }) }),
      /* @__PURE__ */ (0, jsx)(Footer, {})
    ] }) });
  });
  var BrowsePage = (0, memo)(function BrowsePage2() {
    const [open, setOpen] = (0, useState)(false);
    const [frozen, setFrozen] = (0, useState)(false);
    const [drawer] = (0, useState)(() => ({
      open: () => {
        setOpen(true);
        setFrozen(true);
      },
      close: () => setOpen(false),
      closed: () => setFrozen(false)
    }));
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(StoreFreeze, { frozen, children: /* @__PURE__ */ (0, jsx)(Sections, { onOpenFilters: drawer.open }) }),
      /* @__PURE__ */ (0, jsx)(FilterDrawer, { open, onClose: drawer.close, onClosed: drawer.closed }),
      /* @__PURE__ */ (0, jsx)(PageHints, {})
    ] });
  });

export { BrowsePage };
