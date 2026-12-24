// Shown before a new download starts: what the chosen source is, where it sits among the game's
// sources, whether this console's firmware and free space take it, what to watch for with it, and
// behind a dropdown the tips for choosing a source — so the provider's browser page opens only
// once the player has read it and pressed Continue. The firmware verdicts read the console's own
// version (state/firmware.js) instead of asking the player to check it, the space line reads the
// drive the download would go to, and "use the better alternative" jumps straight to the source
// ranked above this one. Padrino Store skin: warm gold hairlines, source-type badge.

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { archivePassword } from '../state/archive-password.js';
import { compare, describeSource, formatAction, inferFormat, isDlc, ranked, requiredFirmware } from './sources.js';
import { useT } from '../i18n/index.js';
import { RESOLVED_KINDS, sourceKind } from '../state/download-sources.js';
import { consoleFirmware, fakePackagesInstall, isPs5Package } from '../state/firmware.js';
import { useNavActions } from '../state/nav.jsx';
import { isPatchOnly } from '../state/release-sets.js';
import { kindOf } from '../state/release-kind.js';
import { formatBytes } from '../state/size.js';
import { MARGIN2 } from '../state/space.js';
import { Button2 } from '../ui/Button.jsx';
import { Cover } from '../ui/Cover.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { HAIRLINE } from '../ui/tokens.js';
import { FocusScope, ScrollView, Text, View, useIsFocused } from '@ps5-react/core';

  var LABEL = { fontFamily: "Inter-Regular", fontSize: 17, fontWeight: 600, color: colors.subtle, letterSpacing: 2 };
  var BODY = { fontFamily: "Inter-Regular", fontSize: 21, color: colors.muted, lineHeight: 30 };
  var TINT = { warn: [colors.warn, "#fde68a18"], info: [colors.info, "#a5f3fc14"] };
  var CHIP_INK = { ok: colors.ok, warn: colors.warn, info: colors.info };
  var CHIP_WASH = { ok: "#a7f3d018", warn: "#fde68a18", info: "#a5f3fc14" };
  var NOTE_TEXT = 1200 - 44 - 18;
  var TIP_WIDTH = (1200 - 44) / 2;
  var TIP_TEXT = TIP_WIDTH - 9 - 16;
  function accessKind(release) {
    try {
      return sourceKind(release.parts?.[0]?.sources[0] ?? release);
    } catch {
      return "direct";
    }
  }
  // The badge's own halves: a source the resolver reaches the file of never opens the browser.
  var isDirectKind = (kind) => kind === "direct" || kind === "manifest" || RESOLVED_KINDS.has(kind);
  function notesFor(release) {
    const notes = [];
    if (isDlc(release)) notes.push({ tone: "warn", icon: "package", key: "dlc" });
    if (isPatchOnly(release)) notes.push({ tone: "warn", icon: "fileMinus", key: "patch" });
    // The two firmware verdicts read the console's own version: without it (the desktop preview,
    // an old runtime) only the static note can be said.
    const consoleFw = consoleFirmware();
    if (isPs5Package(release)) {
      if (consoleFw) {
        const installs = fakePackagesInstall();
        notes.push({ tone: installs ? "info" : "warn", icon: "cpu", key: installs ? "packageOk" : "packageBad", values: { console: consoleFw.text } });
      } else notes.push({ tone: "warn", icon: "alert", key: "package" });
    }
    const need = requiredFirmware(release);
    if (need !== null && !isDlc(release)) {
      if (consoleFw) {
        const fits = consoleFw.major >= need;
        notes.push({ tone: fits ? "info" : "warn", icon: "cpu", key: fits ? "firmwareOk" : "firmwareBad", values: { need: `${need}.xx`, console: consoleFw.text } });
      } else notes.push({ tone: "info", icon: "cpu", key: "firmware", values: { need: `${need}.xx` } });
    }
    if (!formatAction(inferFormat(release))) notes.push({ tone: "info", icon: "download", key: "format" });
    // The password the archive asks for, told here instead of at the dialog mid-file. Volumes
    // with conflicting passwords throw: the queue reports that itself, so the dialog shrugs off.
    let password;
    try {
      password = archivePassword(release);
    } catch {
      password = void 0;
    }
    if (password) notes.push({ tone: "info", icon: "archive", key: "password", values: { password } });
    return notes;
  }
  function TypeBadge({ kind }) {
    const t2 = useT();
    // A source the resolver reaches the file of on its own (FileKeeper, Rootz, Sharer) never opens
    // the browser, so it is a direct download however the catalog words its page.
    const direct = isDirectKind(kind);
    const key = direct ? "tips.badge.direct" : "tips.badge.browser";
    const ink = direct ? colors.ok : colors.info;
    const wash = direct ? "#a7f3d018" : "#a5f3fc14";
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, height: 36, borderRadius: 8, backgroundColor: wash, borderWidth: 1, borderColor: `${ink}33` }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: direct ? "download" : "globe", size: 18, color: ink }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 17, fontWeight: 600, color: ink, letterSpacing: 0.5 }, children: t2(key) })
    ] });
  }
  function Note({ tone, icon, text }) {
    const [ink, wash] = TINT[tone];
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-start", gap: 16 }, children: [
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: wash, borderWidth: 1, borderColor: `${ink}22` }, children: /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 22, color: ink }) }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [BODY, { width: NOTE_TEXT, paddingTop: 5 }], children: text })
    ] });
  }
  // One numbered action of the browser flow: prose said what to do, a list is what the player
  // does with the controller in hand.
  function Step({ number, text }) {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-start", gap: 14 }, children: [
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface3, borderWidth: 1, borderColor: HAIRLINE }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 17, fontWeight: 600, color: colors.accent }, children: number }) }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [BODY, { flex: 1, paddingTop: 3 }], children: text })
    ] });
  }
  function Chip({ icon, text, tone }) {
    const ink = CHIP_INK[tone] ?? CHIP_INK.info;
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, height: 34, borderRadius: 8, backgroundColor: CHIP_WASH[tone] ?? CHIP_WASH.info, borderWidth: 1, borderColor: `${ink}33` }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 16, color: ink }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 16, fontWeight: 600, color: ink, letterSpacing: 0.3 }, children: text })
    ] });
  }
  function Tip({ title, body }) {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: TIP_WIDTH, flexDirection: "row", alignItems: "flex-start", gap: 14, padding: 16, borderRadius: 12, backgroundColor: colors.surface2, borderWidth: 1, borderColor: HAIRLINE }, children: [
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 8, height: 8, borderRadius: 4, marginTop: 10, backgroundColor: colors.accent } }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 4 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: [BODY, { width: TIP_TEXT - 32, fontWeight: 600, color: colors.fg, fontSize: 20 }], children: title }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [BODY, { width: TIP_TEXT - 32, fontSize: 19, lineHeight: 27 }], children: body })
      ] })
    ] });
  }
  function ToggleFace({ open }) {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface3 }, children: /* @__PURE__ */ (0, jsx)(Icon, { name: "lightbulb", size: 22, color: colors.accent }) }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t2("tips.toggle") }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: open ? "chevronUp" : "chevronDown", size: 24, color: focused ? colors.fg : colors.muted })
    ] });
  }
  function DownloadTipsDialog({ game, release, submit, changeSource, onClose, space, useAlternative }) {
    const t2 = useT();
    const [open, setOpen] = (0, useState)(false);
    const { focusLater } = useNavActions();
    (0, useEffect)(() => {
      focusLater("tips:toggle");
    }, []);
    const { name, detail: detail2, size } = describeSource(release);
    const notes = notesFor(release);
    const kind = accessKind(release);
    const releases = game.releases || [];
    const index = releases.findIndex((item) => item.id === release.id);
    // The chosen source's place among the game's sources, and the one worth jumping to: ranked
    // above this one and the same thing to install. "The same thing" is what was missing -- an
    // update of the game passed every check an add-on or a patch file failed, so the press could
    // hand over an update in place of the game (state/release-kind.js, 2026-12-18).
    const order = releases.map((_, position) => position).sort((a, b) => compare(ranked(releases[a], a), ranked(releases[b], b)));
    const position = index >= 0 && releases.length > 1 ? order.indexOf(index) + 1 : null;
    const alternative = position !== null && position > 1 && !isDlc(release) && !isPatchOnly(release) && typeof useAlternative === "function" ? order.find((other) => other !== index && kindOf(releases[other]) === kindOf(releases[index]) && !isDlc(releases[other]) && !isPatchOnly(releases[other]) && !releases[other].unavailableReason && (!isPs5Package(releases[other]) || fakePackagesInstall()) && compare(ranked(releases[other], other), ranked(releases[index], index)) < 0) ?? null : null;
    // The chips under the source: its place, the health the checks left it in, and the drive's
    // room for it (the same margin the download itself waits for).
    const health = release.health === "ok" ? { tone: "ok", key: "tips.health.ok" } : release.health === "flaky" ? { tone: "warn", key: "tips.health.flaky" } : null;
    const fits = space?.need != null && space.free != null ? space.free >= space.need + MARGIN2 : null;
    const chips = [];
    if (position !== null) chips.push(/* @__PURE__ */ (0, jsx)(Chip, { icon: "list", tone: "info", text: t2("tips.position", { index: position, count: releases.length }) }, "position"));
    if (health) chips.push(/* @__PURE__ */ (0, jsx)(Chip, { icon: health.tone === "ok" ? "circleCheck" : "alert", tone: health.tone, text: t2(health.key) }, "health"));
    if (fits !== null) chips.push(/* @__PURE__ */ (0, jsx)(Chip, { icon: "space", tone: fits ? "ok" : "warn", text: fits ? t2("tips.space.ok", { free: formatBytes(space.free) }) : t2("tips.space.bad", { need: formatBytes(space.need), free: formatBytes(space.free) }) }, "space"));
    // The browser flow as numbered steps: a verification host waits, passes and captures by
    // itself; the rest ask for the file's link back in the app.
    const stepSet = isDirectKind(kind) ? null : kind === "vikingfile" ? "viking" : "browser";
    const steps = stepSet ? Array.from({ length: stepSet === "viking" ? 4 : 3 }, (_, i) => i + 1) : [];
    // The generic tips, only where they say something about this download.
    const tipKeys = [];
    if (requiredFirmware(release) !== null || isPs5Package(release)) tipKeys.push("firmware");
    if (releases.some((item) => isDlc(item) || isPatchOnly(item))) tipKeys.push("fullGame");
    if (releases.length > 1) tipKeys.push("top", "retry");
    const proceed = () => {
      onClose();
      submit();
    };
    // "Use the better alternative": close, switch to it, and start — the queue begins with the
    // source the pick left selected (DownloadButton's pending pick).
    const jump = () => {
      onClose();
      useAlternative(alternative);
    };
    const pick = () => {
      changeSource();
    };
    const cancel = () => {
      onClose();
      return true;
    };
    return (
      /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: cancel, onAction: () => true, children: /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, alignItems: "center", justifyContent: "center", backgroundColor: "#070b22e0" }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { width: 1340, maxHeight: 920, gap: 0, borderRadius: 20, borderWidth: 1, borderColor: "#ffc43d40", backgroundColor: colors.canvas, overflow: "hidden" }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 48, paddingTop: 36, paddingBottom: 20, borderBottomWidth: 1, borderColor: HAIRLINE, backgroundColor: colors.surface }, children: [
          /* @__PURE__ */ (0, jsx)(Icon, { name: "download", size: 24, color: colors.accent }),
          /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 2 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: LABEL, children: t2("tips.eyebrow").toLocaleUpperCase() }),
            /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 36, fontWeight: 600, color: colors.fg, letterSpacing: -0.9, lineHeight: 44 }, children: t2("tips.title") })
          ] }),
          /* @__PURE__ */ (0, jsx)(TypeBadge, { kind })
        ] }),
        /* @__PURE__ */ (0, jsx)(ScrollView, { style: { maxHeight: 700 }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { paddingHorizontal: 48, paddingTop: 28, paddingBottom: 24, gap: 28 }, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 12 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: LABEL, children: t2("tips.downloading").toLocaleUpperCase() }),
            /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 20, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 20, paddingVertical: 16, borderWidth: 1, borderColor: HAIRLINE }, children: [
              /* @__PURE__ */ (0, jsx)(Cover, { game, label: false, style: { width: 72, height: 72, borderRadius: 8, overflow: "hidden" } }),
              /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 4 }, children: [
                /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 24, fontWeight: 600, color: colors.fg, numberOfLines: 1, ellipsizeMode: "tail" }, children: game.title }),
                /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, numberOfLines: 1, ellipsizeMode: "tail" }, children: [detail2, name].filter(Boolean).join(" \xB7 ") })
              ] }),
              size ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 20, fontWeight: 600, color: colors.accent }, children: size }) : null
            ] }),
            chips.length ? /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", flexWrap: "wrap", gap: 10 }, children: chips }) : null
          ] }),
          notes.length ? /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 12 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: LABEL, children: t2("tips.about").toLocaleUpperCase() }),
            /* @__PURE__ */ (0, jsx)(View, { style: { gap: 10 }, children: notes.map((note) => /* @__PURE__ */ (0, jsx)(Note, { tone: note.tone, icon: note.icon, text: t2(`tips.note.${note.key}`, note.values) }, note.key)) })
          ] }) : null,
          steps.length ? /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 12 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: LABEL, children: t2("tips.howto").toLocaleUpperCase() }),
            /* @__PURE__ */ (0, jsx)(View, { style: { gap: 10 }, children: steps.map((number) => /* @__PURE__ */ (0, jsx)(Step, { number, text: t2(`tips.steps.${stepSet}.${number}`) }, number)) })
          ] }) : null,
          tipKeys.length ? /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 12 }, children: [
            /* @__PURE__ */ (0, jsx)(View, { focusKey: "tips:toggle", nextFocusDown: alternative !== null ? "tips:alternative" : "tips:continue", onPress: () => setOpen(!open), style: (_state) => [{ position: "relative", flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 12, marginHorizontal: -12, paddingHorizontal: 12, paddingVertical: 10 }, _state.focused ? { backgroundColor: colors.surface2 } : null], children: /* @__PURE__ */ (0, jsx)(ToggleFace, { open }) }),
            open ? /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", flexWrap: "wrap", rowGap: 14, columnGap: 16 }, children: tipKeys.map((key) => /* @__PURE__ */ (0, jsx)(Tip, { title: t2(`tips.tip.${key}.title`), body: t2(`tips.tip.${key}.body`) }, key)) }) : null
          ] }) : null
        ] }) }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 48, paddingTop: 22, paddingBottom: 32, borderTopWidth: 1, borderColor: HAIRLINE, backgroundColor: colors.surface }, children: [
          /* @__PURE__ */ (0, jsx)(Button2, { variant: "primary", size: "lg", icon: "download", label: t2("tips.continue"), halo: false, focusKey: "tips:continue", onPress: proceed }),
          alternative !== null ? /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", size: "lg", icon: "star", label: t2("tips.alternative"), focusKey: "tips:alternative", onPress: jump }) : null,
          /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", size: "lg", icon: "layers", label: t2("tips.changeSource"), focusKey: "tips:source", onPress: pick })
        ] })
      ] }) }) })
    );
  }

export { DownloadTipsDialog };
