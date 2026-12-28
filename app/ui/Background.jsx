// Padrino Store — the backdrop behind every screen (Option F): grid lines and two green orbs,
// baked into one opaque 1920x1080 PNG (generated with Python from the mockup's own values) and
// drawn at its decoded size — the engine's plain copy path (ps5-react docs/IMAGES.md). If the
// image ever fails to draw, the same backdrop comes back as plain Views over the canvas colour.

import { jsx, jsxs } from 'react/jsx-runtime';
import { useState } from 'react';
import backdrop from '../assets/bg.png';
import { Image, View } from '@ps5-react/core';

  var GRID_STEP = 72;
  var GRID_LINE = "#45e82b0a";
  // The mockup's orbs: {560px, left -200, top -160} and {520px, right -160, bottom -140}.
  var ORBS = [
    { key: "g", style: { left: -200, top: -160, width: 560, height: 560 }, color: "#45e82b1f" },
    { key: "g2", style: { right: -160, bottom: -140, width: 520, height: 520 }, color: "#17a81421" }
  ];
  function Fallback() {
    const lines = [];
    for (let x = 0; x < 1920; x += GRID_STEP) lines.push(/* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, bottom: 0, left: x, width: 1, backgroundColor: GRID_LINE } }, `v${x}`));
    for (let y = 0; y < 1080; y += GRID_STEP) lines.push(/* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", right: 0, left: 0, top: y, height: 1, backgroundColor: GRID_LINE } }, `h${y}`));
    return /* @__PURE__ */ (0, jsxs)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden", backgroundColor: "#06080a" }, children: [
      lines,
      ORBS.map((orb) => /* @__PURE__ */ (0, jsx)(View, { style: [{ position: "absolute" }, orb.style, { backgroundGradient: { type: "radial", stops: [{ color: orb.color, offset: 0 }, { color: orb.color.slice(0, 7) + "00", offset: 1 }] } }] }, orb.key))
    ] });
  }
  function Background() {
    const [failed, setFailed] = (0, useState)(false);
    if (failed) return /* @__PURE__ */ (0, jsx)(Fallback, {});
    return /* @__PURE__ */ (0, jsx)(Image, { source: backdrop, resizeMode: "cover", style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#06080a" }, onError: () => setFailed(true) });
  }

export { Background };
