// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { Text, View } from '@ps5-react/core';

  // MODIFIED (R4): the rows stretch to the rail card's width (the hero's fixed 408 px is gone);
  // the text inside takes the room a chevron leaves beside it.
  function Choice({ focusKey, nextFocusDown, onPress, text }) {
    if (!onPress) {
      return /* @__PURE__ */ (0, jsx)(View, { style: { paddingVertical: 12 }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: text }) });
    }
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, nextFocusDown, onPress, style: (_state2) => [{ position: "relative", flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: "#45e82b33", paddingHorizontal: 18, paddingVertical: 12 }, _state2.focused ? { backgroundColor: "#12171b" } : null], children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { style: { flex: 1, fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: text }),
      /* @__PURE__ */ (0, jsx)(Icon, { name: "chevronRight", size: 14, color: colors.muted })
    ] });
  }
  function TextAction({ focusKey, nextFocusDown, onPress, text }) {
    return /* @__PURE__ */ (0, jsxs)(View, { focusKey, nextFocusDown, onPress, style: (_state3) => [{ position: "relative", borderRadius: 12, borderWidth: 1, borderColor: "#45e82b33", paddingHorizontal: 18, paddingVertical: 12 }, _state3.focused ? { backgroundColor: "#12171b" } : null], children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, {}),
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", lineHeight: 30 }, children: text })
    ] });
  }

export { Choice, TextAction };
