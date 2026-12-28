// The files screen's grid view (FilesScreen.jsx): the same file the row shows, standing as a tile
// — thumb on the left, name and state on the right. It keeps the row's focus key (fileKey in
// FilesScreen.jsx), so switching views leaves the file under the cursor and square/triangle still
// act on it; the wording of its states is the row's (FileRow.jsx).

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { memo } from 'react';
import { Thumb, detail, installReason } from './FileRow.jsx';
import { formatPercent2 } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { formatBytes } from '../state/size.js';
import { ButtonGlyph } from '../ui/ButtonHints.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { PlatformBadge } from '../ui/PlatformBadge.jsx';
import { ProgressBar } from '../ui/ProgressBar.jsx';
import { colors } from '../ui/colors.js';
import { HAIRLINE, HAIRLINE_FOCUS, RADIUS_CARD } from '../ui/tokens.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  // Four tiles across the screen's content width (1808 = 1920 − 2 × GUTTER), with the gap between
  // them: 4 × 434 + 3 × 24 = 1808. The thumb keeps the cover's 3:4 box, 120 × 160.
  var TILE_W = 434;
  var TILE_H = 192;
  var THUMB_W = 120;
  function TileFace({ file, armed, installing, shadowMount }) {
    const t2 = useT();
    const focused = useIsFocused();
    const busy = installing && !installing.done && !installing.error;
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      armed ? null : /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(Thumb, { file, dark: armed, size: THUMB_W }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 6 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
          file.platform ? /* @__PURE__ */ (0, jsx)(PlatformBadge, { platforms: [file.platform] }) : null,
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 600, color: armed ? colors.accentInk : colors.fg, numberOfLines: 1, ellipsizeMode: "tail" }, children: file.game?.title ?? file.name })
        ] }),
        // The row's state line, minus the name the tile already shows above it: the delete to
        // confirm, the install running, or what the file is.
        armed ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 8 }, children: [
          /* @__PURE__ */ (0, jsx)(ButtonGlyph, { button: "square", size: 14 }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: colors.accentInk, numberOfLines: 1, ellipsizeMode: "tail" }, children: t2("files.confirmDelete", { size: formatBytes(file.size) }) })
        ] }) : busy ? /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 10 }, children: [
          /* @__PURE__ */ (0, jsx)(ProgressBar, { fraction: installing.fraction, width: 120, active: true }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 18, color: colors.fg, numberOfLines: 1, ellipsizeMode: "tail" }, children: t2("files.installing", { percent: formatPercent2(Math.round(installing.fraction * 100)) }) })
        ] }) : /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, color: installing?.error ? colors.fg : focused ? colors.muted : colors.subtle, numberOfLines: 1, ellipsizeMode: "tail" }, children: installing?.error ? installReason(t2, installing.error) : installing?.done ? t2("files.installDone") : detail(t2, file, shadowMount) }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 18, fontWeight: 600, color: armed ? colors.accentInk : colors.muted, numberOfLines: 1 }, children: formatBytes(file.size) })
      ] })
    ] });
  }
  var FileTile = (0, memo)(function FileTile2({ file, armed, installing, shadowMount, autoFocus, focusKey, onPress, onFocus }) {
    return /* @__PURE__ */ (0, jsx)(View, { focusKey, autoFocus, onPress, onFocus, style: (_state) => armed ? { width: TILE_W, height: TILE_H, flexDirection: "row", alignItems: "center", gap: 18, borderRadius: RADIUS_CARD, backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 16 } : [{ width: TILE_W, height: TILE_H, flexDirection: "row", alignItems: "center", gap: 18, borderRadius: RADIUS_CARD, backgroundColor: colors.surface, borderWidth: 1, borderColor: HAIRLINE, paddingHorizontal: 16, paddingVertical: 16 }, _state.focused ? { backgroundColor: colors.surface2, borderColor: HAIRLINE_FOCUS } : null], children: /* @__PURE__ */ (0, jsx)(TileFace, { file, armed, installing, shadowMount }) });
  });

export { FileTile };
