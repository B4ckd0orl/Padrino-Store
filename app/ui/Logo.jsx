// The store brand: the round EL NIÑO badge (assets/logo.png, cut from the sticker art) beside the name.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import brandIcon from '../assets/logo.png';
import { Text, View, Image } from '@ps5-react/core';
import { colors } from './colors.js';
import { px } from './scale.js';

  // `compact` is the round badge on its own, at `size` px where it sits beside something else.
  function Logo({ color = colors.fg, compact = false, size = 30 }) {
    if (compact) {
      const mark = { width: px(size), height: px(size) };
      return /* @__PURE__ */ (0, jsx)(Image, { source: brandIcon, resizeMode: "contain", style: mark });
    }
    return /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
      /* @__PURE__ */ (0, jsx)(Image, { source: brandIcon, resizeMode: "contain", style: { width: px(42), height: px(42) } }),
      /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, letterSpacing: -0.85 }, { color }], children: "EL NIÑO" })
    ] });
  }

export { Logo };
