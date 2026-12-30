// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import { getGame } from '../state/catalog.js';
import { useNavState } from '../state/nav.jsx';
import { FocusRing } from '../ui/FocusRing.jsx';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { Text, View, useIsFocused } from '@ps5-react/core';

  // The screens whose back label has no game.back.* key of its own: their section title already
  // exists in every locale, so the label is built from it and no new key is added.
  var SECTION_KEY = { files: "nav.files", compress: "nav.compress", settings: "settings.title" };
  function useOrigin() {
    const t2 = useT();
    const { stack } = useNavState();
    const previous = stack[stack.length - 2];
    if (!previous) return t2("game.back.browse");
    // A page can outlive its game in the catalog: the title is then gone, and naming the library
    // would point at a screen Back does not go to. The label falls back to just "back".
    if (previous.name === "game") return getGame(previous.id)?.title ?? t2("hints.back");
    const key = SECTION_KEY[previous.name] ?? `game.back.${previous.name}`;
    const label = t2(key);
    // t() hands back the key itself when a catalog has no entry: the player never sees that.
    return label === key ? t2("game.back.browse") : label;
  }
  function Label2() {
    const focused = useIsFocused();
    const origin = useOrigin();
    return /* @__PURE__ */ (0, jsxs)(Fragment, { children: [
      /* @__PURE__ */ (0, jsx)(Icon, { name: "chevronLeft", size: 16, color: focused ? colors.fg : colors.muted }),
      /* @__PURE__ */ (0, jsx)(Text, { focused, style: [{ maxWidth: 720, fontFamily: "Inter-Regular", fontSize: 21, color: "#98a4a0", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, focused ? { color: "#f2f6f4" } : null], children: origin })
    ] });
  }
  function BackLink({ onPress }) {
    return /* @__PURE__ */ (0, jsxs)(View, { onPress, nextFocusUp: "nav:search", style: { position: "relative", alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 6 }, children: [
      /* @__PURE__ */ (0, jsx)(Label2, {}),
      /* @__PURE__ */ (0, jsx)(FocusRing, {})
    ] });
  }

export { BackLink };
