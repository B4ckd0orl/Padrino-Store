// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useState } from 'react';
import { extractLinks } from './pasted-links.js';
import { useT } from '../i18n/index.js';
import { Keyboard } from '../search/Keyboard.jsx';
import { Button2 } from '../ui/Button.jsx';
import { EASE_OUT } from '../ui/ease.js';
import { FocusScope, Text, View, motion } from '@ps5-react/core';

  var dialogEnter = { type: "tween", duration: 0.3, ease: EASE_OUT };
  function URLDialog({ title, detail: detail2, initial = "https://", submit, onClose }) {
    const t2 = useT();
    const [value, setValue] = (0, useState)(initial);
    const [error2, setError] = (0, useState)("");
    // The field takes a whole pasted block, not only one address: the links it holds (up to 20,
    // pasted-links.js) all go with the press, the first continuing this download.
    const links = extractLinks(value);
    const done = async () => {
      try {
        // Awaited: a link the queue refuses (another game's file, a page, a file of another size)
        // keeps this dialog open with the reason beside the field, instead of closing over it —
        // the player corrects the paste where it was made (2026-12-28).
        await submit(links);
        onClose();
      } catch (failure) {
        setError(failure.message);
      }
    };
    return (
      // A modal: actions the keyboard leaves (L1/R1, Square outside it) stop here instead of reaching the page.
      /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: () => {
        onClose();
        return true;
      }, onAction: (action) => {
        if (action === "r2") done();
        return true;
      }, children: /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, alignItems: "center", justifyContent: "center", backgroundColor: "#06080af2" }, children: /* @__PURE__ */ (0, jsxs)(motion.View, { initial: { opacity: 0, y: 28 }, animate: { opacity: 1, y: 0 }, transition: dialogEnter, style: { width: 1380, gap: 30, borderRadius: 18, borderWidth: 1, borderColor: "#45e82b33", backgroundColor: "#0c1014", padding: 48 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 36, color: "#f2f6f4", lineHeight: 48 }, children: title }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 48 }, children: [
          /* @__PURE__ */ (0, jsx)(Keyboard, { url: true, onChange: setValue, onSubmit: done }),
          /* @__PURE__ */ (0, jsxs)(View, { style: { width: 600, gap: 30 }, children: [
            /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 24, color: "#f2f6f4", numberOfLines: 5, ellipsizeMode: "tail", lineHeight: 36 }, children: detail2 }),
            /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 24, color: "#f2f6f4", numberOfLines: 5, ellipsizeMode: "tail", lineHeight: 36 }, children: value.slice(-180) || t2("urlDialog.empty") }),
          links.length > 1 ? /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 21, color: "#45e82b", lineHeight: 30 }, children: t2("urlDialog.links", { count: links.length }) }) : null,
            error2 ? /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 30 }, children: error2 }) : null,
            /* @__PURE__ */ (0, jsx)(Button2, { label: t2("urlDialog.confirm"), onPress: done }),
            /* @__PURE__ */ (0, jsx)(Button2, { label: t2("urlDialog.cancel"), variant: "outline", onPress: onClose }),
            /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 }, children: t2("urlDialog.controls") })
          ] })
        ] })
      ] }) }) })
    );
  }

export { URLDialog };
