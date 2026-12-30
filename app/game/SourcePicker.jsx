// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useState } from 'react';
import { VersionFace } from './VersionSheet.jsx';
import { batchReleases, describeSource, isStoreCdn, preferredRelease, sourceSections } from './sources.js';
import { useT } from '../i18n/index.js';
import { CdnAura, CdnSpark } from '../ui/CdnAura.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { SideSheet } from '../ui/SideSheet.jsx';
import { colors } from '../ui/colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  var SECTION = {
    direct: { title: "sources.section.direct", icon: "download" },
    page: { title: "sources.section.page", icon: "download", note: "sources.section.pageNote" },
    browser: { title: "sources.section.browser", icon: "external" },
    dlc: { title: "sources.section.dlc", icon: "download", note: "sources.section.dlcNote" },
    update: { title: "sources.section.update", icon: "restart", note: "sources.section.updateNote" },
    patch: { title: "sources.section.patch", icon: "download", note: "sources.section.patchNote" },
    // A set whose volumes are missing or unreadable (state/release-sets.js): named here so a sheet
    // that would otherwise open with nothing in it still lists what there is. The rows are shown,
    // never queued — the queue refuses them.
    unavailable: { title: "downloads.panel.unavailable", icon: "alert" }
  };
  // Whether the source suits this console: a tinted icon and words, readable without the colour.
  function StatusLine({ status }) {
    // A DLC is neither: a neutral note, not a pass or a warning.
    const tint = status.tone === "ok" ? colors.ok : status.tone === "info" ? colors.muted : colors.warn;
    const icon = status.tone === "ok" ? "circleCheck" : status.tone === "info" ? "package" : "alert";
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 9 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 18, color: tint }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { width: 423, fontFamily: "Inter-Regular", fontSize: 20, color: tint, numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 28 }, children: status.text })
    ] });
  }
  function RowFace({ icon, name, detail: detail2, size, recommended, current, cdn, status, zstd }) {
    const t2 = useT();
    const focused = useIsFocused();
    const ink2 = focused ? colors.fg : colors.muted;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      cdn ? /* @__PURE__ */ (0, jsx)(CdnAura, { radius: 8, width: 492 }) : null,
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      cdn ? /* @__PURE__ */ (0, jsx)(CdnSpark, { size: 18 }) : /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 18, color: ink2 }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4" }, children: name }),
          recommended ? /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: "#45e82b", paddingHorizontal: 9, paddingVertical: 2 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: "#04120a", lineHeight: 24 }, children: t2("sources.recommended") }) }) : null,
          // A row of the community ZSTD catalog, beside the host's name as the recommended mark is.
          zstd ? /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 3, backgroundColor: colors.accent, paddingHorizontal: 9, paddingVertical: 2 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: colors.accentFg, lineHeight: 24 }, children: "ZSTD" }) }) : null
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 450, fontFamily: "Inter-Regular", fontSize: 21, numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, { color: ink2 }], children: detail2 || t2("sources.noDetails") }),
        status ? /* @__PURE__ */ (0, jsx)(StatusLine, { status }) : null
      ] }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 108, fontFamily: "Inter-Regular", fontSize: 21, textAlign: "end", lineHeight: 30 }, { color: ink2 }], children: size ?? "" }),
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 27, alignItems: "flex-end" }, children: current ? /* @__PURE__ */ (0, jsx)(Icon, { name: "check", size: 18, color: colors.fg }) : null })
    ] });
  }
  function Section2({ group, items, selected, recommended, revealed, onPick }) {
    const t2 = useT();
    const { title, icon, note } = SECTION[group];
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 6 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { marginBottom: 6, gap: 3, paddingHorizontal: 18 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#5f6d68" }, children: `${t2(title)} \xB7 ${items.length}` }),
        note ? /* @__PURE__ */ (0, jsx)(Text, { style: { width: 660, fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, children: t2(note) }) : null
      ] }),
      items.map(({ release, index }, row) => {
        const { name, detail: detail2, size, status, zstd, exfat } = describeSource(release);
        // A row with no picker behind it (an unavailable set) is listed but never queued: without
        // onPress and without autoFocus it is not focusable, so the D-pad passes straight over it.
        return /* @__PURE__ */ (0, jsx)(View, { ...(onPick ? { onPress: () => onPick(index) } : {}), autoFocus: Boolean(onPick) && (index === selected || revealed && row === 0), style: (_state) => [{ position: "relative", minHeight: 84, flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12 }, _state.focused ? { backgroundColor: "#12171b" } : null], children: /* @__PURE__ */ (0, jsx)(
          RowFace,
          {
            icon,
            name,
            detail: detail2,
            size,
            status,
            zstd,
            cdn: isStoreCdn(release.provider),
            // The recommended mark never sat on a browser row — the player opens a page for it —
            // except an exFAT image, which is the format this list puts first (sources.js).
            recommended: index === recommended && (group !== "browser" || exfat),
            current: index === selected
          }
        ) }, release.id);
      })
    ] });
  }
  function RevealFace({ count }) {
    const t2 = useT();
    const focused = useIsFocused();
    const ink2 = focused ? colors.fg : colors.muted;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "external", size: 18, color: ink2 }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4" }, children: t2("sources.showBrowser", { count }) }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 570, fontFamily: "Inter-Regular", fontSize: 21, numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, { color: ink2 }], children: t2("sources.browserNote") })
      ] }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "chevronDown", size: 18, color: ink2 })
    ] });
  }
  // The game + add-ons row: one press queues the game's source and every add-on behind it
  // (sources.js batchReleases), instead of picking each out of the list one download at a time.
  function AllFace() {
    const t2 = useT();
    const focused = useIsFocused();
    const ink2 = focused ? colors.fg : colors.muted;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "download", size: 18, color: ink2 }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 23, fontWeight: 600, color: "#f2f6f4" }, children: t2("sources.downloadAll") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ width: 570, fontFamily: "Inter-Regular", fontSize: 21, numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, { color: ink2 }], children: t2("sources.downloadAllNote") })
      ] }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "chevronDown", size: 18, color: ink2 })
    ] });
  }
  function Versions({ editions, current, onEdition }) {
    const t2 = useT();
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 6 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { marginBottom: 6, paddingHorizontal: 18, fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: "#5f6d68" }, children: `${t2("sources.section.versions")} \xB7 ${editions.length}` }),
      editions.map(
        (edition2, index) => /* @__PURE__ */ (0, jsx)(View, { onPress: () => onEdition(edition2), style: (_state2) => [{ position: "relative", flexDirection: "row", alignItems: "center", gap: 24, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 18 }, _state2.focused ? { backgroundColor: "#12171b" } : null], children: /* @__PURE__ */ (0, jsx)(
          VersionFace,
          {
            edition: edition2,
            here: edition2.id === current,
            recommended: index === 0 && edition2.platform === "ps5",
            twin: editions.some((other) => other !== edition2 && other.platform === edition2.platform)
          }
        ) }, edition2.id)
      )
    ] });
  }
  function SourcePicker({ title, releases, selected, submit, submitAll, editions = [], current, onEdition, onClose }) {
    const recommended = preferredRelease(releases);
    const sections = sourceSections(releases);
    const count = (group) => sections.find((section) => section.group === group)?.items.length ?? 0;
    // The game + add-ons press, with the game's source first and one source per add-on; nothing
    // to batch (no add-on, or no live source of the game) leaves the row out of the sheet.
    const batch = batchReleases(releases, selected);
    // The browser rows are a last resort, so they start open only when nothing can be had any other
    // way. An update or a patch is a way: without counting them here a game whose only live source
    // is one of those opened the sheet empty (2026-12-18).
    const [browser, setBrowser] = (0, useState)(() => !count("direct") && !count("page") && !count("update") && !count("patch") || describeSource(releases[selected]).group === "browser");
    const [revealed, setRevealed] = (0, useState)(false);
    const pick2 = (index) => {
      submit(index);
      onClose();
    };
    const t2 = useT();
    return /* @__PURE__ */ (0, jsx)(SideSheet, { title: t2("sources.title"), subtitle: title, onClose, children: /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 42, padding: 9, paddingBottom: 48 }, children: [
      editions.length > 1 ? /* @__PURE__ */ (0, jsx)(
        Versions,
        {
          editions,
          current,
          onEdition: (edition2) => {
            onClose();
            if (edition2.id !== current) onEdition(edition2.id);
          }
        }
      ) : null,
      sections.filter(({ group }) => group === "direct" || group === "page" || browser && group === "browser").map(
        ({ group, items }) => /* @__PURE__ */ (0, jsx)(
          Section2,
          {
            group,
            items,
            selected,
            recommended,
            revealed: revealed && group === "browser",
            onPick: pick2
          },
          group
        )
      ),
      !browser && count("browser") ? /* @__PURE__ */ (0, jsx)(View, { onPress: () => {
        setBrowser(true);
        setRevealed(true);
      }, style: (_state3) => [{ position: "relative", flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 18 }, _state3.focused ? { backgroundColor: "#12171b" } : null], children: /* @__PURE__ */ (0, jsx)(RevealFace, { count: count("browser") }) }) : null,
      count("dlc") ? /* @__PURE__ */ (0, jsx)(
        Section2,
        {
          group: "dlc",
          items: sections.find(({ group }) => group === "dlc").items,
          selected,
          recommended: -1,
          revealed: false,
          onPick: pick2
        }
      ) : null,
      // An update and a patch are not the game: they are listed under their own heading, below the
      // add-ons and never marked as the one to get (state/release-kind.js). Until this was written
      // the groups were built and then dropped on the floor, so every update and patch was missing
      // from the sheet (2026-12-18).
      count("update") ? /* @__PURE__ */ (0, jsx)(
        Section2,
        {
          group: "update",
          items: sections.find(({ group }) => group === "update").items,
          selected,
          recommended: -1,
          revealed: false,
          onPick: pick2
        }
      ) : null,
      count("patch") ? /* @__PURE__ */ (0, jsx)(
        Section2,
        {
          group: "patch",
          items: sections.find(({ group }) => group === "patch").items,
          selected,
          recommended: -1,
          revealed: false,
          onPick: pick2
        }
      ) : null,
      // Listed, never queued: these rows have no source to press, and without them a game whose
      // whole set is broken opened a sheet with a header and nothing under it.
      count("unavailable") ? /* @__PURE__ */ (0, jsx)(
        Section2,
        {
          group: "unavailable",
          items: sections.find(({ group }) => group === "unavailable").items,
          selected,
          recommended: -1,
          revealed: false,
          onPick: null
        }
      ) : null,
      batch.length > 1 && submitAll ? /* @__PURE__ */ (0, jsx)(View, { onPress: () => {
        submitAll(batch);
        onClose();
      }, style: (_state4) => [{ position: "relative", flexDirection: "row", alignItems: "center", gap: 18, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 18 }, _state4.focused ? { backgroundColor: "#12171b" } : null], children: /* @__PURE__ */ (0, jsx)(AllFace, {}) }) : null
    ] }) });
  }

export { SourcePicker };
