// MODIFIED: flat console row — neutral border, no lift/shine/gold bar, subtle focus.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { memo, useEffect, useState } from 'react';
import { RowProgress } from './RowProgress.jsx';
import { StatsStrip } from './StatsStrip.jsx';
import { STALE_PARTIAL, cause, explainError } from './errors.js';
import { WAITING, clearAction, shownState, stateLabel } from './labels.js';
import { shapeOf } from './useQueue.js';
import { formatLabel, inferFormat, isStoreCdn } from '../game/sources.js';
import { focusEnd, useLocale, useT } from '../i18n/index.js';
import { getGame } from '../state/catalog.js';
import { BUSY, COMPLETE } from '../state/download-queue.js';
import { Button2 } from '../ui/Button.jsx';
import { CdnSpark } from '../ui/CdnAura.jsx';
import { Cover } from '../ui/Cover.jsx';
import { colors } from '../ui/colors.js';
import { HAIRLINE, RADIUS_CARD } from '../ui/tokens.js';
import { px } from '../ui/scale.js';
import { Text, View } from '@ps5-react/core';

  var THUMB2 = { width: px(78), height: px(104), borderRadius: px(8) };
  var PRIMARY = { width: 210 };
  var ARM_MS = 3e3;
  var primaryKey = (id) => `downloads:${id}`;
  // The detail panel's keys, named beside the row's so the two halves of the split can point at
  // each other: a row's buttons reach across for the panel's primary, the panel reaches back.
  // Which way "across" is mirrors with the layout (focusEnd/focusStart in i18n/index.js).
  var detailPrimary = (id) => `downloads-detail-primary:${id}`;
  var detailPage = (id) => `downloads-detail-page:${id}`;
  var detailCancel = (id) => `downloads-detail-cancel:${id}`;
  var FILE_KIND = /\.(exfat|ffpfsc|ffpfs|ffpkg|fpkg|pkg|rar|7z|zip)$/i;
  function shownFormat(job2, release) {
    const format = job2.artifact?.format || release.format;
    if (format && format !== "binary") return format;
    // Else what the archive's headers said while downloading, the name of the file itself, or
    // the format the link and label name.
    return job2.inspected || FILE_KIND.exec(job2.fileName || "")?.[1] || inferFormat(release) || format || null;
  }
  var NEEDS_PASSWORD = /archive password|RAR5 password|passphrase/i;
  function primary({ state, error: error2 }, run, openGame) {
    if (state === "pausing") return { icon: "pause", label: "downloads.action.pausing", onPress: () => {
    } };
    if (BUSY.includes(state)) return { icon: "pause", label: "downloads.action.pause", onPress: () => run("pause") };
    if (["paused", "failed"].includes(state) && STALE_PARTIAL.test(cause(error2))) return { icon: "download", label: "downloads.action.restart", onPress: () => run("restart") };
    if (state === "failed" && NEEDS_PASSWORD.test(cause(error2))) return { icon: "play", label: "downloads.action.enterPassword", onPress: () => run("password") };
    if (state === "paused") return { icon: "play", label: "downloads.action.resume", onPress: () => run("resume") };
    if (state === "failed") return { icon: "download", label: "downloads.action.retry", onPress: () => run("resume") };
    if (state === "awaiting-browser") return { icon: "play", label: "downloads.action.continueOnPage", onPress: openGame, page: true };
    if (state === "downloaded") return { icon: "circleCheck", label: "downloads.action.install", onPress: () => run("register") };
    return { icon: "chevronRight", label: "downloads.action.gamePage", onPress: openGame, page: true };
  }
  // The row's buttons, by the key the D-pad moves to. A row outside the catalog, or one whose
  // primary already opens the game page, has no info button; the replace-link button shows on a
  // failed download (its link may have expired in the queue) and folds into the primary key else.
  var keyFor = (id, kind) => kind === "info" ? `downloads-info:${id}` : kind === "delete" ? `downloads-cancel:${id}` : kind === "replace" ? `downloads-replace:${id}` : primaryKey(id);
  var infoShown = (job2) => Boolean(getGame(job2.gameId)) && !primary(job2).page;
  var replaceShown = (job2) => job2.state === "failed";
  // Where Up or Down lands in a neighbouring row, by the button it leaves from: the same button, or the
  // primary one where that row has no info button. Plain keys, so a row redraws only when they change:
  // the jobs themselves are new objects on every progress update.
  var linksOf = (job2) => ({ info: keyFor(job2.id, infoShown(job2) ? "info" : "primary"), primary: primaryKey(job2.id), replace: keyFor(job2.id, replaceShown(job2) ? "replace" : "primary"), delete: keyFor(job2.id, "delete") });
  var sameLinks = (a, b) => a === b || Boolean(a && b) && a.info === b.info && a.primary === b.primary && a.replace === b.replace && a.delete === b.delete;
  // `focusKey` and `onFocus` let the detail panel reuse this button under its own key and keep
  // the panel pointed at the job it belongs to; the row's own key stays the default.
  function DeleteButton({ id, action, run, onBlur, vertical, onFocus, focusKey }) {
    const [armed, setArmed] = (0, useState)(false);
    (0, useEffect)(() => {
      if (!armed) return void 0;
      const timer = setTimeout(() => setArmed(false), ARM_MS);
      return () => clearTimeout(timer);
    }, [armed]);
    return /* @__PURE__ */ (0, jsx)(
      Button2,
      {
        variant: armed ? "primary" : "secondary",
        size: "icon",
        icon: armed ? "delete" : "x",
        focusKey: focusKey ?? `downloads-cancel:${id}`,
        ...vertical,
        onFocus,
        onBlur: () => {
          setArmed(false);
          onBlur?.();
        },
        onPress: () => {
          if (action === "remove") {
            run(action);
            return;
          }
          setArmed(!armed);
          if (armed) run(action);
        }
      }
    );
  }
  function InfoButton({ id, onPress, onFocus, vertical }) {
    return /* @__PURE__ */ (0, jsx)(
      Button2,
      {
        variant: "secondary",
        size: "icon",
        icon: "info",
        focusKey: `downloads-info:${id}`,
        ...vertical,
        onFocus,
        onPress
      }
    );
  }
  function DownloadRowView({ job: job2, game, autoFocus, up, down, run, onOpenGame, onFocusRow, onFocusDetail }) {
    const t2 = useT();
    const { rtl } = useLocale();
    const { state, release } = job2;
    const shown = shownState(job2);
    const complete = COMPLETE.includes(state);
    const openGame = () => onOpenGame(job2);
    const main = primary(job2, (name) => run(job2, name), openGame);
    // A job outside the catalog has no page to open, and a primary button that already leads there
    // (continue on page) needs no second one; the triangle shortcut opens it either way.
    const infoPage = infoShown(job2) ? () => openGame() : null;
    // Up and Down go from a button to the same button of the row above or below, instead of letting
    // the D-pad pick whatever is nearest: the summary panel sits right of the list and won, so Up from
    // the first row's X landed on the storage block (2026-10-25). Across goes to the detail panel's
    // primary for this job — Right in left-to-right, mirrored in the three right-to-left languages —
    // which every button of the row can reach.
    const vertical = (kind) => ({ nextFocusUp: up?.[kind], nextFocusDown: down?.[kind], ...focusEnd(rtl, detailPrimary(job2.id)) });
    // Focusing any button of the row also brings its job up in the detail panel, so the key across
    // points at is always mounted by the time it is pressed.
    const onFocus = () => {
      onFocusRow(job2);
      onFocusDetail(job2);
    };
    // This line shares 285 px with the host and the path, so it stays the bare code: whatever the
    // bytes already revealed, else the format the link itself names.
    const meta = [formatLabel(shownFormat(job2, release)), `${release.provider} ${release.version || ""}`.trim(), job2.root].join(" \xB7 ");
    const problem = job2.error && explainError(job2.error, Boolean(release.parts));
    // The files' own title id differs from the game chosen: said before anything else but an error.
    const mismatch = job2.titleMismatch ? t2("downloads.titleMismatch", { found: job2.titleMismatch, expected: job2.titleId }) : "";
    const note = problem ? problem.action ? t2("downloads.problem", { title: problem.title, action: problem.action }) : problem.title : mismatch || (state === "downloaded" ? job2.message || t2("downloads.installHint") : state === "extracted" || job2.streamed ? job2.message || "" : "");
    const cdn = isStoreCdn(release.provider);
    const busy = BUSY.includes(state);
    return /* @__PURE__ */ (0, jsxs)(
      View,
      {
        style: [
          { position: "relative", overflow: "hidden", borderRadius: RADIUS_CARD, backgroundColor: colors.surface, borderWidth: 1, borderColor: busy ? "#45e82b40" : HAIRLINE }
        ],
        children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 30, paddingHorizontal: 30, paddingVertical: 24 }, children: [
            /* @__PURE__ */ (0, jsx)(Cover, { game, label: false, style: THUMB2 }),
            /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 15 }, children: [
              /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }, children: [
                /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 27, fontWeight: 600, color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 42, letterSpacing: -0.68 }, children: job2.title }),
                /* @__PURE__ */ (0, jsxs)(View, { style: { width: 285, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 9 }, children: [
                  cdn ? /* @__PURE__ */ (0, jsx)(CdnSpark, { size: 13 }) : null,
                  /* @__PURE__ */ (0, jsx)(Text, { style: cdn ? { maxWidth: 285, fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 } : { width: 285, textAlign: "end", fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: meta })
                ] })
              ] }),
              /* @__PURE__ */ (0, jsx)(
                RowProgress,
                {
                  id: job2.id,
                  label: stateLabel(shown),
                  moving: busy && state !== "pausing",
                  // An extraction of unknown length has nothing to count: the bar shows full until
                  // the total arrives.
                  waiting: WAITING.includes(shown) || (shown === "extracting" && !job2.total),
                  open: shown === "extracting" && !job2.total,
                  complete,
                  detail: shown === "finishing" ? t2("downloads.writingToDisk") : null
                }
              ),
              note ? /* @__PURE__ */ (0, jsx)(Text, { style: problem ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: mismatch ? "#fbbf24" : "#98a4a0", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: note }) : null
            ] }),
            /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 12 }, children: [
              infoPage ? /* @__PURE__ */ (0, jsx)(InfoButton, { id: job2.id, onPress: infoPage, onFocus, vertical: vertical("info") }) : null,
              /* @__PURE__ */ (0, jsx)(
                Button2,
                {
                  variant: "secondary",
                  icon: main.icon,
                  label: t2(main.label),
                  style: PRIMARY,
                  autoFocus,
                  focusKey: primaryKey(job2.id),
                  ...vertical("primary"),
                  onFocus,
                  onPress: main.onPress
                }
              ),
              replaceShown(job2) ? /* @__PURE__ */ (0, jsx)(
                Button2,
                {
                  variant: "secondary",
                  icon: "external",
                  label: t2("downloads.action.replaceLink"),
                  focusKey: `downloads-replace:${job2.id}`,
                  ...vertical("replace"),
                  onFocus: () => onFocusDetail(job2),
                  onPress: () => run(job2, "replaceLink")
                }
              ) : null,
              /* @__PURE__ */ (0, jsx)(
                DeleteButton,
                {
                  id: job2.id,
                  action: clearAction(state),
                  run: (name) => run(job2, name),
                  onFocus: () => onFocusDetail(job2),
                  vertical: vertical("delete")
                }
              )
            ] })
          ] }),
          state === "downloading" ? /* @__PURE__ */ (0, jsx)(StatsStrip, { id: job2.id }) : null
        ]
      }
    );
  }
  var DownloadRow = (0, memo)(
    DownloadRowView,
    (a, b) => shapeOf(a.job) === shapeOf(b.job) && a.autoFocus === b.autoFocus && sameLinks(a.up, b.up) && sameLinks(a.down, b.down)
  );

export { DeleteButton, DownloadRow, detailCancel, detailPage, detailPrimary, infoShown, linksOf, primaryKey, primary, shownFormat };
