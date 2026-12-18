// The full-screen notice that stands between launch and the store: Padrino's message to the
// community, on the flat canvas the old welcome gate used. The Gate in index.jsx mounts it
// instead of the app, so nothing behind it can take focus; CONTINUAR is the only way in.
// The copy lives in the i18n catalogs (notice.*), so the same screen greets the player in
// their own language; the URLs stay plain text because the D-pad has no pointer to click them.
//
// Layout: brand and one greeting line, the two Telegram channels as cards, the community art
// with the closing line under it, then CONTINUAR. One paragraph per node, every one uniform:
// the engine takes that path whole (255 bytes), while a nested span would split it into
// 63-byte pieces.

import '../assets/Inter-Regular.ttf';
import '../assets/JetBrainsMono-Regular.ttf';
import artwork from '../assets/dlps.jpg';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import { Button2 } from './Button.jsx';
import { FocusScope, Image, Text, View } from '@ps5-react/core';

var LOGO = { fontFamily: "JetBrainsMono-Regular", fontSize: 54, lineHeight: 66, color: "#e09f3e", textAlign: "center", writingDirection: "ltr" };
var TAG = { fontFamily: "Inter-Regular", fontSize: 24, lineHeight: 34, color: "#b8b0a4", textAlign: "center", width: 1400 };
var ROW = { flexDirection: "row", gap: 32 };
var CARD = { width: 640, borderWidth: 1, borderColor: "#3a352e", borderRadius: 18, backgroundColor: "#191715", paddingVertical: 24, paddingHorizontal: 36, flexDirection: "row", alignItems: "center", gap: 24 };
var ICON = { width: 84, height: 84, borderRadius: 16, alignItems: "center", justifyContent: "center" };
var ICON_TEXT = { fontFamily: "JetBrainsMono-Regular", fontSize: 34, lineHeight: 44, color: "#121110" };
var BODY = { flex: 1, gap: 6 };
var NAME = { fontFamily: "JetBrainsMono-Regular", fontSize: 27, lineHeight: 36, color: "#f5f1ea" };
var DESC = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30, color: "#b8b0a4" };
var LINK = { fontFamily: "JetBrainsMono-Regular", fontSize: 21, lineHeight: 30, color: "#e09f3e", writingDirection: "ltr" };
var LINK_TG = { fontFamily: "JetBrainsMono-Regular", fontSize: 21, lineHeight: 30, color: "#4ea8de", writingDirection: "ltr" };
var ART = { width: 440, height: 440, borderRadius: 20 };
var CLOSING = { fontFamily: "Inter-Regular", fontSize: 21, lineHeight: 30, color: "#b8b0a4", textAlign: "center", width: 1400 };
function StartupNotice({ onDone }) {
  const t = useT();
  return /* @__PURE__ */ (0, jsx)(
    FocusScope,
    {
      trap: true,
      autoFocus: true,
      onBack: () => true,
      onAction: () => true,
      children: /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 60, backgroundColor: "#121110", direction: "ltr", alignItems: "center", justifyContent: "center", paddingVertical: 32 }, children: /* @__PURE__ */ (0, jsxs)(View, { style: { width: 1400, alignItems: "center", gap: 22 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: LOGO, children: "PADRINO STORE" }),
        /* @__PURE__ */ (0, jsx)(Text, { style: TAG, children: t("notice.tagline") }),
        /* @__PURE__ */ (0, jsxs)(View, { style: ROW, children: [
          /* @__PURE__ */ (0, jsxs)(View, { style: CARD, children: [
            /* @__PURE__ */ (0, jsxs)(View, { style: [ICON, { backgroundColor: "#e09f3e" }], children: [
              /* @__PURE__ */ (0, jsx)(Text, { style: ICON_TEXT, children: "CH" })
            ] }),
            /* @__PURE__ */ (0, jsxs)(View, { style: BODY, children: [
              /* @__PURE__ */ (0, jsx)(Text, { style: NAME, children: t("notice.card.chat") }),
              /* @__PURE__ */ (0, jsx)(Text, { style: DESC, children: t("notice.chat.desc") }),
              /* @__PURE__ */ (0, jsx)(Text, { style: LINK, children: t("notice.chat.link") })
            ] })
          ] }),
          /* @__PURE__ */ (0, jsxs)(View, { style: CARD, children: [
            /* @__PURE__ */ (0, jsxs)(View, { style: [ICON, { backgroundColor: "#4ea8de" }], children: [
              /* @__PURE__ */ (0, jsx)(Text, { style: ICON_TEXT, children: "TG" })
            ] }),
            /* @__PURE__ */ (0, jsxs)(View, { style: BODY, children: [
              /* @__PURE__ */ (0, jsx)(Text, { style: NAME, children: t("notice.card.tg") }),
              /* @__PURE__ */ (0, jsx)(Text, { style: DESC, children: t("notice.tg.desc") }),
              /* @__PURE__ */ (0, jsx)(Text, { style: LINK_TG, children: t("notice.tg.link") })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { alignItems: "center", gap: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Image, { source: artwork, resizeMode: "contain", style: ART }),
          /* @__PURE__ */ (0, jsx)(Text, { style: CLOSING, children: t("notice.closing") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Button2, { variant: "primary", size: "lg", label: t("notice.continue"), autoFocus: true, onPress: onDone })
      ] }) })
    }
  );
}

export { StartupNotice };
