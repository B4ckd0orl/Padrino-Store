// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  // MODIFIED (R4): both notes stretch to the rail card's width instead of the hero's 408 px.
  function ProblemNote({ title, action }) {
    return /* @__PURE__ */ (0, jsxs)(View, { style: { alignSelf: "stretch", flexDirection: "row", gap: 15 }, children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: "alert", size: 16, color: colors.fg }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flex: 1, gap: 3 }, children: [
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, fontWeight: 600, color: "#f2f6f4", numberOfLines: 2, ellipsizeMode: "tail", lineHeight: 30 }, children: title }),
        action ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", numberOfLines: 3, ellipsizeMode: "tail", lineHeight: 30 }, children: action }) : null
      ] })
    ] });
  }
  function TriggerFace() {
    const t2 = useT();
    const focused = useIsFocused();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { style: focused ? { fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", lineHeight: 30 } : { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: t2("download.moreOptions") }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "chevronRight", size: 14, color: focused ? colors.fg : colors.muted })
    ] });
  }
  // MODIFIED (R4): one of the two sub-actions under the CTA — half the card's row, 48 px tall
  // (mockup `.subacts .sa`), where it used to be a full-width row of its own.
  function MoreOptions({ focusKey, nextFocusDown, onPress }) {
    return /* @__PURE__ */ (0, jsx)(View, { focusKey, nextFocusDown, onPress, style: (_state) => [{ position: "relative", height: 48, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: "#45e82b66", backgroundColor: "#06080a99", paddingHorizontal: 18 }, _state.focused ? { backgroundColor: "#0c1014" } : null], children: /* @__PURE__ */ (0, jsx)(TriggerFace, {}) });
  }

export { MoreOptions, ProblemNote };
