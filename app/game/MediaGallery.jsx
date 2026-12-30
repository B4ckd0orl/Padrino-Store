// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useEffect, useRef, useState } from 'react';
import { SHOT, THUMB } from './art.js';
import { useT, useLocale } from '../i18n/index.js';
import { FocusFrame } from '../ui/FocusRing.jsx';
import { HINT, useHints } from '../ui/Legend.jsx';
import { FocusScope, Image, Text, View, motion } from '@ps5-react/core';

  var HINTS6 = [{ button: "cross", label: "hints.view" }, HINT.back, HINT.favorite, HINT.sections];
  function MainShot({ shots, index }) {
    const t2 = useT();
    const { rtl } = useLocale();
    return /* @__PURE__ */ (0, jsxs)(View, { style: [{ position: "relative", overflow: "hidden", borderRadius: 18, backgroundColor: "#12171b" }, SHOT], children: [
      /* @__PURE__ */ (0, jsx)(Image, { source: { uri: shots[index].url }, style: [{ borderRadius: 18 }, SHOT], resizeMode: "cover" }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", ...(rtl ? { left: 24 } : { right: 24 }), bottom: 24, borderRadius: 14999, backgroundColor: "#06080ab3", paddingHorizontal: 15, paddingVertical: 6 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 }, children: t2("game.shotPosition", { index: index + 1, total: shots.length }) }) })
    ] });
  }
  function MediaGallery({ shots, nextDown, onOpen }) {
    const [index, setIndex] = (0, useState)(0);
    const [inside, setInside] = (0, useState)(false);
    useHints(inside ? HINTS6 : null);
    // Only the shots beside the one on screen are fetched ahead (±2): opening the gallery used to
    // fetch every shot at once — megabytes for pictures the player may never open. The shot on
    // screen and the strip's own thumbnails are rendered by themselves, so nothing visible waits
    // on this, and a shot is fetched once however often the window passes over it (2026-12-28).
    const fetched = (0, useRef)(/* @__PURE__ */ new Set());
    (0, useEffect)(() => {
      for (let delta = -2; delta <= 2; delta++) {
        if (!delta) continue;
        const shot = shots[(index + delta + shots.length) % shots.length];
        if (!shot || fetched.current.has(shot.url)) continue;
        fetched.current.add(shot.url);
        Image.prefetch(shot.url, SHOT).catch(() => fetched.current.delete(shot.url));
      }
    }, [shots, index]);
    return /* @__PURE__ */ (0, jsxs)(View, { scrollAnchor: true, style: { flex: 1 }, children: [
      /* @__PURE__ */ (0, jsx)(MainShot, { shots, index }),
      /* @__PURE__ */ (0, jsx)(FocusScope, { focusKey: "game:shots", children: /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: 18, flexDirection: "row", flexWrap: "wrap", gap: 12 }, children: shots.map(
        (shot, i) => /* @__PURE__ */ (0, jsxs)(
          View,
          {
            focusKey: `game:shot:${i}`,
            onPress: () => onOpen(i),
            onFocus: () => {
              setIndex(i);
              setInside(true);
            },
            onBlur: () => setInside(false),
            nextFocusDown: nextDown,
            style: { position: "relative", width: 192, height: 108 },
            children: [
              /* @__PURE__ */ (0, jsx)(
                motion.View,
                {
                  style: { width: 192, height: 108, overflow: "hidden", borderRadius: 9 },
                  initial: false,
                  animate: { opacity: i === index ? 1 : 0.45 },
                  transition: { duration: 0.2 },
                  children: /* @__PURE__ */ (0, jsx)(Image, { source: { uri: shot.thumb }, style: [{ borderRadius: 9, backgroundColor: "#12171b" }, THUMB], resizeMode: "cover" })
                }
              ),
              /* @__PURE__ */ (0, jsx)(FocusFrame, {})
            ]
          },
          shot.url
        )
      ) }) })
    ] });
  }

export { MediaGallery };
