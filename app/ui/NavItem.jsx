// Padrino Store — sidebar row (Option F): icon + label on one line, the current section carries
// the accent bar and the bright tint. The rail's flyout label is gone: the label is always on.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { memo } from 'react';
import { useLocale } from '../i18n/index.js';
import { FocusRing } from './FocusRing.jsx';
import { Icon } from './Icon.jsx';
import { colors } from './colors.js';
import { RADIUS_PILL } from './tokens.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  function NavItem2({ label, icon, current = false, children, ...rest2 }) {
    const focused = useIsFocused();
    const { rtl } = useLocale();
    const tint = current ? colors.accentBright : focused ? colors.fg : colors.subtle;
    // The accent bar sits at the sidebar's own edge, outside the row (mockup F).
    const bar = rtl ? { right: -16 } : { left: -16 };
    return /* @__PURE__ */ (0, jsxs)(View, { ...rest2, style: [{ position: "relative", height: 50, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, borderRadius: RADIUS_PILL }, current ? { backgroundColor: "#45e82b1a" } : null], children: [
      current ? /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 12, bottom: 12, ...bar, width: 3, borderRadius: 2, backgroundColor: colors.accent } }) : null,
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      icon ? /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 22, color: tint, fill: "none" }) : null,
      label ? /* @__PURE__ */ (0, jsx)(Text, { numberOfLines: 1, style: { fontFamily: "Inter-Regular", fontSize: 17, fontWeight: current ? 600 : 400, color: tint }, children: label }) : null,
      // Pushes the count/badge to the row's end in both directions (RTL flips the row).
      /* @__PURE__ */ (0, jsx)(View, { style: { flex: 1 } }),
      children
    ] });
  }
  var NavItem = (0, memo)(NavItem2);

export { NavItem };
