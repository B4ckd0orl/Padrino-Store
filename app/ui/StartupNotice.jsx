// The full-screen notice that stands between launch and the store: Padrino's message to the
// community, on the flat canvas the old welcome gate used. The Gate in index.jsx mounts it
// instead of the app, so nothing behind it can take focus; CONTINUAR is the only way in.
// The copy lives in the i18n catalogs (notice.*), so the same screen greets the player in
// their own language; the URLs stay plain text because the D-pad has no pointer to click them.
//
// Layout: brand over a signal rule, the two Telegram channels as tiles, and the BlackBox
// alert as a sunk block carrying the store's green bar. One Text per paragraph: the engine
// takes that path whole (255 bytes), while a nested span would split it into 63-byte pieces.
// The green glow and the vignette are full-screen layers, so the light reaches every edge.

import '../assets/Inter-Regular.ttf';
import '../assets/JetBrainsMono-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import { Button2 } from './Button.jsx';
import { FocusScope, Text, View } from '@ps5-react/core';

var GREEN_EDGE = "#45e82b99";
var GLOW = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundGradient: { type: "radial", stops: [{ color: "#45e82b1f", offset: 0 }, { color: "#45e82b00", offset: 0.68 }] } };
var VIGNETTE = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundGradient: { type: "radial", stops: [{ color: "#00000000", offset: 0.42 }, { color: "#000000a0", offset: 1 }] } };
var FRAME = { width: 1580, paddingVertical: 46, paddingHorizontal: 90, alignItems: "center" };
var CONTENT = { width: 1400, alignItems: "center", gap: 26 };
var CORNER = { position: "absolute", width: 46, height: 46 };
var LOGO = { fontFamily: "JetBrainsMono-Regular", fontSize: 54, lineHeight: 66, color: "#45e82b", textAlign: "center", letterSpacing: 8, paddingLeft: 8, writingDirection: "ltr" };
var SIGNAL = { flexDirection: "row", alignItems: "center", gap: 16 };
var SIGNAL_LN = { width: 170, height: 1, backgroundGradient: { type: "linear", to: "right", stops: [{ color: "#45e82b00", offset: 0 }, { color: "#45e82bab", offset: 1 }] } };
var SIGNAL_LN_R = { width: 170, height: 1, backgroundGradient: { type: "linear", to: "left", stops: [{ color: "#45e82b00", offset: 0 }, { color: "#45e82bab", offset: 1 }] } };
var SIGNAL_SQ = { width: 10, height: 10, borderRadius: 2, backgroundColor: "#45e82b" };
var TAG = { fontFamily: "Inter-Regular", fontSize: 24, lineHeight: 34, color: "#f2f6f4", textAlign: "center", width: 1400, letterSpacing: 1, writingDirection: "ltr" };
var ROW = { flexDirection: "row", gap: 32, width: "100%" };
var TILE = { flex: 1, borderWidth: 1, borderColor: "#1a2126", borderRadius: 18, backgroundColor: "#12171b", paddingVertical: 24, paddingHorizontal: 30, flexDirection: "row", alignItems: "center", gap: 24 };
var ICON = { width: 76, height: 76, borderRadius: 16, alignItems: "center", justifyContent: "center" };
var ICON_TEXT = { fontFamily: "JetBrainsMono-Regular", fontSize: 34, lineHeight: 44, color: "#06080a" };
var BODY = { flex: 1, gap: 6 };
var NAME = { fontFamily: "JetBrainsMono-Regular", fontSize: 27, lineHeight: 36, color: "#f2f6f4" };
var DESC = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30, color: "#f2f6f4" };
var LINK = { fontFamily: "JetBrainsMono-Regular", fontSize: 21, lineHeight: 30, color: "#45e82b", writingDirection: "ltr" };
var LINK_TG = { fontFamily: "JetBrainsMono-Regular", fontSize: 21, lineHeight: 30, color: "#00d2ef", writingDirection: "ltr" };
var ALERT = { width: "100%", flexDirection: "row", overflow: "hidden", borderWidth: 1, borderColor: "#1a2126", borderRadius: 18, backgroundColor: "#06080a" };
var ALERT_BAR = { width: 8, backgroundColor: "#45e82b" };
var ALERT_BLEED = { position: "absolute", top: 0, bottom: 0, left: 8, width: 560, backgroundGradient: { type: "radial", stops: [{ color: "#45e82b26", offset: 0 }, { color: "#45e82b00", offset: 0.75 }] } };
var ALERT_BODY = { flex: 1, paddingVertical: 30, paddingHorizontal: 40, gap: 12 };
var ALERT_TITLE = { fontFamily: "JetBrainsMono-Regular", fontSize: 27, lineHeight: 36, color: "#f2f6f4", letterSpacing: 2 };
var ALERT_P = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30, color: "#f2f6f4" };
var CLOSING = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30, color: "#f2f6f4", textAlign: "center", width: 1400 };
function StartupNotice({ onDone }) {
  const t = useT();
  return /* @__PURE__ */ (0, jsx)(
    FocusScope,
    {
      trap: true,
      autoFocus: true,
      onBack: () => true,
      onAction: () => true,
      children: /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, backgroundColor: "#06080a", direction: "ltr", alignItems: "center", justifyContent: "center", paddingVertical: 32, overflow: "hidden" }, children: [
        /* @__PURE__ */ (0, jsx)(View, { style: GLOW }),
        /* @__PURE__ */ (0, jsx)(View, { style: VIGNETTE }),
        /* @__PURE__ */ (0, jsxs)(View, { style: FRAME, children: [
          /* @__PURE__ */ (0, jsx)(View, { style: [CORNER, { top: 0, left: 0, borderTopWidth: 2, borderTopColor: GREEN_EDGE, borderLeftWidth: 2, borderLeftColor: GREEN_EDGE }] }),
          /* @__PURE__ */ (0, jsx)(View, { style: [CORNER, { top: 0, right: 0, borderTopWidth: 2, borderTopColor: GREEN_EDGE, borderRightWidth: 2, borderRightColor: GREEN_EDGE }] }),
          /* @__PURE__ */ (0, jsx)(View, { style: [CORNER, { bottom: 0, left: 0, borderBottomWidth: 2, borderBottomColor: GREEN_EDGE, borderLeftWidth: 2, borderLeftColor: GREEN_EDGE }] }),
          /* @__PURE__ */ (0, jsx)(View, { style: [CORNER, { bottom: 0, right: 0, borderBottomWidth: 2, borderBottomColor: GREEN_EDGE, borderRightWidth: 2, borderRightColor: GREEN_EDGE }] }),
          /* @__PURE__ */ (0, jsxs)(View, { style: CONTENT, children: [
            /* @__PURE__ */ (0, jsxs)(View, { style: { alignItems: "center", gap: 16 }, children: [
              /* @__PURE__ */ (0, jsx)(Text, { style: LOGO, children: "PADRINO STORE" }),
              /* @__PURE__ */ (0, jsxs)(View, { style: SIGNAL, children: [
                /* @__PURE__ */ (0, jsx)(View, { style: SIGNAL_LN }),
                /* @__PURE__ */ (0, jsx)(View, { style: SIGNAL_SQ }),
                /* @__PURE__ */ (0, jsx)(View, { style: SIGNAL_LN_R })
              ] }),
              /* @__PURE__ */ (0, jsx)(Text, { style: TAG, children: t("notice.tagline") })
            ] }),
            /* @__PURE__ */ (0, jsxs)(View, { style: ROW, children: [
              /* @__PURE__ */ (0, jsxs)(View, { style: TILE, children: [
                /* @__PURE__ */ (0, jsxs)(View, { style: [ICON, { backgroundColor: "#45e82b" }], children: [
                  /* @__PURE__ */ (0, jsx)(Text, { style: ICON_TEXT, children: "CH" })
                ] }),
                /* @__PURE__ */ (0, jsxs)(View, { style: BODY, children: [
                  /* @__PURE__ */ (0, jsx)(Text, { style: NAME, children: t("notice.card.chat") }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: DESC, children: t("notice.chat.desc") }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: LINK, children: t("notice.chat.link") })
                ] })
              ] }),
              /* @__PURE__ */ (0, jsxs)(View, { style: TILE, children: [
                /* @__PURE__ */ (0, jsxs)(View, { style: [ICON, { backgroundColor: "#00d2ef" }], children: [
                  /* @__PURE__ */ (0, jsx)(Text, { style: ICON_TEXT, children: "TG" })
                ] }),
                /* @__PURE__ */ (0, jsxs)(View, { style: BODY, children: [
                  /* @__PURE__ */ (0, jsx)(Text, { style: NAME, children: t("notice.card.tg") }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: DESC, children: t("notice.tg.desc") }),
                  /* @__PURE__ */ (0, jsx)(Text, { style: LINK_TG, children: t("notice.tg.link") })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ (0, jsxs)(View, { style: ALERT, children: [
              /* @__PURE__ */ (0, jsx)(View, { style: ALERT_BAR }),
              /* @__PURE__ */ (0, jsx)(View, { style: ALERT_BLEED }),
              /* @__PURE__ */ (0, jsxs)(View, { style: ALERT_BODY, children: [
                /* @__PURE__ */ (0, jsx)(Text, { style: ALERT_TITLE, children: t("notice.alert.title") }),
                /* @__PURE__ */ (0, jsx)(Text, { style: ALERT_P, children: t("notice.alert.p1") }),
                /* @__PURE__ */ (0, jsx)(Text, { style: ALERT_P, children: t("notice.alert.p2") }),
                /* @__PURE__ */ (0, jsx)(Text, { style: ALERT_P, children: t("notice.alert.p3") })
              ] })
            ] }),
            /* @__PURE__ */ (0, jsx)(Text, { style: CLOSING, children: t("notice.closing") }),
            /* @__PURE__ */ (0, jsx)(Button2, { variant: "primary", size: "lg", label: t("notice.continue"), autoFocus: true, onPress: onDone })
          ] })
        ] })
      ] })
    }
  );
}

export { StartupNotice };
