// MODIFIED: the detail panel beside the list (Design A) — the job the rows point at, with its
// hero, big percent, track, stats grid, speed chart and actions.

import '../assets/Inter-Regular.ttf';
import '../assets/JetBrainsMono-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { DeleteButton, detailCancel, detailPage, detailPrimary, infoShown, primaryKey, primary, shownFormat } from './DownloadRow.jsx';
import { formatDuration, formatSpeed } from './format.js';
import { clearAction, hasStateLabel, shownState, stateLabel } from './labels.js';
import { SpeedChart } from './SpeedChart.jsx';
import { fractionOf, useProgress } from './useQueue.js';
import { useThroughput } from './useThroughput.js';
import { formatLabel } from '../game/sources.js';
import { formatNumber2 } from '../i18n/core.js';
import { focusStart, useLocale, useT } from '../i18n/index.js';
import { BUSY, COMPLETE } from '../state/download-queue.js';
import { formatBytes } from '../state/size.js';
import { Button2 } from '../ui/Button.jsx';
import { Cover } from '../ui/Cover.jsx';
import { colors } from '../ui/colors.js';
import { HAIRLINE } from '../ui/tokens.js';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { Text, View } from '@ps5-react/core';

  // The panel is laid out in screen pixels like the rest of the screen, but ProgressBar and
  // SpeedChart take design units and multiply them by px() themselves: their inputs here are the
  // screen size divided by SCALE (1.5), so the track lands on the panel's 414 px inner width and
  // the chart on the chart box's 384 px.
  var TRACK = 276;
  var CHART_W = 256;
  var CHART_H = 37;
  var PANEL_W = 472;
  var MONO = "JetBrainsMono-Regular";
  var META = { fontFamily: MONO, fontSize: 16, lineHeight: 26, color: colors.subtle, numberOfLines: 1, ellipsizeMode: "tail" };
  var CHART_TEXT = { fontFamily: MONO, fontSize: 16, lineHeight: 20, letterSpacing: 1.5, color: colors.subtle, numberOfLines: 1, ellipsizeMode: "tail" };
  var latest = (samples) => samples[samples.length - 1] ?? 0;
  // The state as a pill: a job on the move glows, a failed one warns, everything else sits quiet.
  function Chip({ state, shown }) {
    const box = BUSY.includes(state) ? { background: "#45e82b1f", border: "#45e82b73", ink: "#86ff6a", dot: colors.accent } : state === "failed" ? { background: "#fbbf241f", border: "#fbbf2473", ink: "#fbbf24", dot: colors.warn } : { background: "#ffffff0d", border: "#ffffff1f", ink: "#98a4a0", dot: "#5f6d68" };
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8, height: 30, paddingHorizontal: 13, borderRadius: 8, backgroundColor: box.background, borderWidth: 1, borderColor: box.border }, children: [
      /* @__PURE__ */ (0, jsx)(View, { style: { width: 7, height: 7, borderRadius: 4, backgroundColor: box.dot } }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: MONO, fontSize: 16, lineHeight: 20, letterSpacing: 1.5, color: box.ink, numberOfLines: 1 }, children: (hasStateLabel(shown) ? stateLabel(shown) : shown).toLocaleUpperCase() })
    ] });
  }
  // One cell of the 2x2: a mono caption over the value, the download's own speed in green.
  function Cell({ label, value, accent }) {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: HAIRLINE, borderRadius: 10, paddingHorizontal: 15, paddingVertical: 8, gap: 3 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: MONO, fontSize: 16, lineHeight: 18, letterSpacing: 1.5, color: colors.subtle, numberOfLines: 1 }, children: label.toLocaleUpperCase() }),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: MONO, fontSize: 20, lineHeight: 24, color: accent ? colors.accentBright : colors.fg, numberOfLines: 1, ellipsizeMode: "tail" }, children: value })
    ] });
  }
  function JobDetail({ job, game, run, onOpenGame, onFocus }) {
    const t2 = useT();
    const { rtl } = useLocale();
    const { id, state, release } = job;
    const shown = shownState(job);
    const complete = COMPLETE.includes(state);
    const busy = BUSY.includes(state);
    // An extraction of unknown length has nothing to count: the track reads full until the total
    // arrives, the same way the row's does.
    const open = shown === "extracting" && !job.total;
    const progress = useProgress(id);
    const written = progress?.written ?? job.written ?? 0;
    const total = progress?.total ?? job.total ?? null;
    const bps = progress?.bytesPerSecond ?? 0;
    const fraction = complete || open ? 1 : fractionOf(progress);
    const live = (busy && state !== "pausing") || complete;
    const { network, disk } = useThroughput(id);
    const max = Math.max(...network, ...disk, 1);
    const main = primary(job, (name) => run(job, name), () => onOpenGame(job));
    const top = detailPrimary(id);
    const page = infoShown(job) ? detailPage(id) : null;
    const cancel = detailCancel(id);
    const left = primaryKey(id);
    const fmt = shownFormat(job, release);
    // Whatever the bytes already revealed, as the row's own line says it.
    const span = complete ? formatBytes(total || written) : total ? t2("download.status.progress", { done: formatBytes(written), total: formatBytes(total) }) : written ? t2("download.soFar", { size: formatBytes(written) }) : "";
    const leftText = total && bps ? formatDuration(Math.max(0, total - written) / bps) : t2("downloads.panel.unavailable");
    const meta1 = release.version ? `${release.provider} \xB7 v${release.version}` : release.provider;
    const meta2 = [total ? formatBytes(total) : null, fmt ? formatLabel(fmt) : null].filter(Boolean).join(" \xB7 ");
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width: PANEL_W, flexShrink: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: "#ffffff17", borderRadius: 16, paddingTop: 24, paddingBottom: 24, paddingHorizontal: 28, gap: 12, overflow: "hidden" }, children: [
      // Hero: the cover in its green ring, then the pill, the title and three mono lines.
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 20 }, children: [
        /* @__PURE__ */ (0, jsx)(View, { style: { borderRadius: 12, borderWidth: 2, borderColor: "#45e82b59", padding: 2 }, children: /* @__PURE__ */ (0, jsx)(Cover, { game, label: false, style: { width: 130, height: 176, borderRadius: 8, borderWidth: 1, borderColor: "#45e82b80" } }) }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, minWidth: 0, gap: 10 }, children: [
          /* @__PURE__ */ (0, jsx)(Chip, { state, shown }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 700, lineHeight: 34, letterSpacing: -0.6, color: colors.fg, numberOfLines: 1, ellipsizeMode: "tail" }, children: job.title }),
          /* @__PURE__ */ (0, jsxs)(View, { children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: META, children: meta1 }),
            meta2 ? /* @__PURE__ */ (0, jsx)(Text, { style: META, children: meta2 }) : null,
            job.root ? /* @__PURE__ */ (0, jsx)(Text, { style: META, children: job.root }) : null
          ] })
        ] })
      ] }),
      // The percent, and beside it how many bytes it stands on.
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-end", gap: 14 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: MONO, fontSize: 54, lineHeight: 60, letterSpacing: -2, color: live ? colors.accentBright : colors.muted, numberOfLines: 1 }, children: `${Math.round(fraction * 100)}%` }),
        span ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: MONO, fontSize: 16, lineHeight: 24, paddingBottom: 8, color: colors.subtle, numberOfLines: 1, ellipsizeMode: "tail", flexShrink: 1 }, children: span }) : null
      ] }),
      /* @__PURE__ */ (0, jsx)(ProgressBar, { fraction, width: TRACK, active: live }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 10 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Cell, { label: t2("downloads.stats.download"), value: formatSpeed(latest(network)), accent: true }),
          /* @__PURE__ */ (0, jsx)(Cell, { label: t2("downloads.panel.timeLeft"), value: leftText })
        ] }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Cell, { label: t2("downloads.stats.write"), value: formatSpeed(latest(disk)) }),
          /* @__PURE__ */ (0, jsx)(Cell, { label: t2("downloads.panel.connections"), value: job.connections ? formatNumber2(job.connections) : "\u2014" })
        ] })
      ] }),
      // Network over disk: the two series share one box so they read against the same scale.
      /* @__PURE__ */ (0, jsxs)(View, { style: { backgroundColor: colors.surface, borderWidth: 1, borderColor: HAIRLINE, borderRadius: 10, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 14 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: CHART_TEXT, children: t2("downloads.stats.download").toLocaleUpperCase() }),
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: CHART_TEXT, children: t2("downloads.panel.peak").toLocaleUpperCase() }),
            /* @__PURE__ */ (0, jsx)(Text, { style: [CHART_TEXT, { color: colors.accentBright }], children: formatSpeed(Math.max(...network, 0)).toLocaleUpperCase() })
          ] })
        ] }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { position: "relative", height: 56, marginTop: 8 }, children: [
          /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, left: 0 }, children: /* @__PURE__ */ (0, jsx)(SpeedChart, { samples: disk, max, width: CHART_W, height: CHART_H, color: colors.subtle }) }),
          /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, left: 0 }, children: /* @__PURE__ */ (0, jsx)(SpeedChart, { samples: network, max, width: CHART_W, height: CHART_H, color: colors.accent }) })
        ] }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }, children: [
          /* @__PURE__ */ (0, jsx)(View, { style: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.subtle } }),
          /* @__PURE__ */ (0, jsx)(Text, { style: CHART_TEXT, children: t2("downloads.stats.write").toLocaleUpperCase() })
        ] })
      ] }),
      // Back toward the list (Left in left-to-right, mirrored in right-to-left) lands on the row's
      // primary; Down walks the column.
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 10 }, children: [
        /* @__PURE__ */ (0, jsx)(Button2, { variant: "primary", size: "md", icon: main.icon, label: t2(main.label), style: { flex: 1 }, focusKey: top, nextFocusDown: page ?? cancel, ...focusStart(rtl, left), onFocus, onPress: main.onPress }),
        page ? /* @__PURE__ */ (0, jsx)(Button2, { variant: "secondary", size: "md", icon: "external", label: t2("downloads.action.gamePage"), style: { flex: 1 }, focusKey: page, nextFocusUp: top, nextFocusDown: cancel, ...focusStart(rtl, left), onFocus, onPress: () => onOpenGame(job) }) : null,
        /* @__PURE__ */ (0, jsx)(DeleteButton, { id, action: clearAction(state), run: (name) => run(job, name), focusKey: cancel, onFocus, vertical: { nextFocusUp: page ?? top, ...focusStart(rtl, left) } })
      ] })
    ] });
  }

export { JobDetail };
