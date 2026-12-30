// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED (R4): the right rail of the game page (plan-descargas.md, mockups/game-h.html). The
// three cards share one vocabulary here — the card box, its mono eyebrow and the width a card's
// rows lay out at — so DownloadButton's cards and the facts card measure the same rail.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { FocusRing } from '../ui/FocusRing.jsx';
import { colors } from '../ui/colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  // The rail is 520 px wide; a card's 1 px border and 24 px padding leave 470 for its rows —
  // the width the CTA, Choice and the space gauge are sized to (.rail/.card in the mockup).
  var RAIL_W = 520;
  var CARD_BORDER = 1;
  var CARD_PAD = 24;
  var RAIL_INNER = RAIL_W - CARD_BORDER * 2 - CARD_PAD * 2;
  var CARD = { backgroundColor: colors.surface, borderWidth: CARD_BORDER, borderColor: "#ffffff17", borderRadius: 16, padding: CARD_PAD, gap: 12 };
  // The download card is the one the mockup highlights: border rgba(69,232,43,.3).
  var CARD_HL = { borderColor: "#45e82b4d" };
  var LABEL = { fontFamily: "JetBrainsMono-Regular", fontSize: 16, lineHeight: 22, letterSpacing: 1.5, color: colors.subtle, numberOfLines: 1, ellipsizeMode: "tail" };
  // "// DOWNLOAD · PKGi · DIRECT DOWNLOAD": the mockup's card eyebrow. The "//" is decoration and
  // the line is uppercased at the call, never with a style flag (font-sizes.test.mjs bans it).
  var line = (title) => `// ${title}`.toLocaleUpperCase();
  // The eyebrow reads the focus of the card it labels only when the eyebrow itself is focusable:
  // as a plain row it must not light up with whatever else in the rail has focus.
  function LabelText({ title }) {
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsx)(Text, { style: [LABEL, focused ? { color: colors.fg } : null], children: line(title) });
  }
  function RailLabel({ title, focusKey, nextFocusDown, onPress }) {
    if (!focusKey) return /* @__PURE__ */ (0, jsx)(Text, { style: [LABEL, { marginBottom: 4 }], children: line(title) });
    // The sources card's eyebrow is the row that opens the full picker: it carries the focus the
    // source Choice used to have, so the sheet is still one press away from the page itself.
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, nextFocusDown, onPress, style: (_state) => [
      { position: "relative", alignSelf: "flex-start", maxWidth: "100%", borderRadius: 6, paddingVertical: 3, paddingHorizontal: 6, marginTop: -3, marginBottom: 1, marginHorizontal: -6 },
      _state.focused ? { backgroundColor: colors.surface2 } : null
    ], children: [
      /* @__PURE__ */ (0, jsx)(LabelText, { title }),
      /* @__PURE__ */ (0, jsx)(FocusRing, {})
    ] });
  }

export { CARD, CARD_HL, RAIL_INNER, RAIL_W, RailLabel };
