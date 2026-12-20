// The download service rows (Settings): the player's own Real-Debrid, TorBox or Premiumize account
// prepares a gated link on the service's own servers (state/link-resolvers.js), so a download
// starts without the console's browser and its capture at all. The token is typed once here and
// kept in settings.json on the console (state/saved.js's file); nothing is sent anywhere but the
// service the player chose.

import '../assets/Inter-Regular.ttf';
import { useState } from 'react';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useT } from '../i18n/index.js';
import { Keyboard } from '../search/Keyboard.jsx';
import { loadResolver, saveResolver } from '../state/link-resolvers.js';
import { Button2 } from './Button.jsx';
import { FocusRing } from './FocusRing.jsx';
import { colors } from './colors.js';
import { EASE_OUT } from './ease.js';
import { RADIUS_PILL, SEGMENT_H } from './tokens.js';
import { FocusScope, Text, View, motion } from '@ps5-react/core';

  // The services beside the off switch. The names are the services' own, spelled the same in
  // every language; only "off" is the store's word.
  var SERVICES = [
    { id: "" },
    { id: "realdebrid", label: "Real-Debrid" },
    { id: "torbox", label: "TorBox" },
    { id: "premiumize", label: "Premiumize" }
  ];
  var dialogEnter = { type: "tween", duration: 0.3, ease: EASE_OUT };

  function ServiceSegment({ service, chosen, onPress }) {
    const t = useT();
    return /* @__PURE__ */ (0, jsx)(View, { focusKey: `settings:resolver:${service.id || "off"}`, autoFocus: chosen, onPress, style: { position: "relative", flex: 1, height: SEGMENT_H, borderRadius: RADIUS_PILL, backgroundColor: colors.surface2 }, children: [
      /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
      /* @__PURE__ */ (0, jsx)(motion.View, { initial: false, animate: { opacity: chosen ? 1 : 0 }, transition: { type: "tween", duration: 0.22, ease: EASE_OUT }, style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.accent, borderRadius: RADIUS_PILL } }),
      /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: chosen ? colors.accentFg : colors.muted, numberOfLines: 1 }, children: service.id ? service.label : t("settings.off") }) })
    ] });
  }

  // The token, typed on the same keyboard the URL dialog uses: masked to its own tail once saved,
  // the way a player recognizes their key without the store printing it on screen.
  function TokenDialog({ initial, submit, onClose }) {
    const t = useT();
    const [value, setValue] = (0, useState)(initial);
    const done = () => {
      submit(value.trim());
      onClose();
    };
    return /* @__PURE__ */ (0, jsx)(FocusScope, { trap: true, autoFocus: true, onBack: () => {
      onClose();
      return true;
    }, onAction: (action) => {
      if (action === "r2") done();
      return true;
    }, children: /* @__PURE__ */ (0, jsx)(View, { style: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 50, alignItems: "center", justifyContent: "center", backgroundColor: "#121110f2" }, children: /* @__PURE__ */ (0, jsxs)(motion.View, { initial: { opacity: 0, y: 28 }, animate: { opacity: 1, y: 0 }, transition: dialogEnter, style: { width: 1380, gap: 30, borderRadius: 18, borderWidth: 1, borderColor: "#e09f3e33", backgroundColor: "#1c1a17", padding: 48 }, children: [
      /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 36, color: "#f5f1ea", lineHeight: 48 }, children: t("settings.resolverToken") }),
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", gap: 48 }, children: [
        /* @__PURE__ */ (0, jsx)(Keyboard, { onChange: setValue, onSubmit: done }),
        /* @__PURE__ */ (0, jsxs)(View, { style: { width: 600, gap: 30 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 24, color: "#a39c92", numberOfLines: 5, ellipsizeMode: "tail", lineHeight: 36 }, children: t("settings.resolverTokenDetail") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { width: 600, fontFamily: "Inter-Regular", fontSize: 24, color: "#f5f1ea", numberOfLines: 5, ellipsizeMode: "tail", lineHeight: 36 }, children: value.slice(-24) }),
          /* @__PURE__ */ (0, jsx)(Button2, { label: t("urlDialog.confirm"), onPress: done }),
          /* @__PURE__ */ (0, jsx)(Button2, { label: t("urlDialog.cancel"), variant: "outline", onPress: onClose })
        ] })
      ] })
    ] }) }) });
  }

  function DownloadService() {
    const t = useT();
    const [resolver, setResolver] = (0, useState)(() => loadResolver());
    const [editing, setEditing] = (0, useState)(false);
    const choose = (service) => {
      // Off keeps the token: turning the service on again is one press, not a re-type (2026-12-20).
      const next = saveResolver(service ? { ...resolver, service } : { service: "", token: resolver.token || "" });
      setResolver({ ...next });
    };
    const keep = (token) => {
      const next = saveResolver({ service: resolver.service, token });
      setResolver({ ...next });
    };
    const tail = resolver.token ? `…${String(resolver.token).slice(-8)}` : "—";
    return /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 14, paddingTop: 6, paddingBottom: 18 }, children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { gap: 3 }, children: [
        /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 22, fontWeight: 600, color: colors.fg }, children: t("settings.resolver") }),
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: resolver.service ? SERVICES.find((item) => item.id === resolver.service)?.label ?? resolver.service : t("settings.off") })
        ] }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.muted, lineHeight: 26 }, children: t("settings.resolverDetail") })
      ] }),
      /* @__PURE__ */ (0, jsx)(View, { style: { flexDirection: "row", gap: 8 }, children: SERVICES.map((service) => /* @__PURE__ */ (0, jsx)(ServiceSegment, { service, chosen: service.id === (resolver.service || ""), onPress: () => choose(service.id) }, service.id || "off")) }),
      resolver.service ? /* @__PURE__ */ (0, jsx)(View, { focusKey: "settings:resolver:token", onPress: () => setEditing(true), style: { position: "relative", height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 14, backgroundColor: colors.surface2, paddingHorizontal: 20 }, children: [
        /* @__PURE__ */ (0, jsx)(FocusRing, { round: "md" }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, fontWeight: 600, color: colors.fg }, children: t("settings.resolverToken") }),
        /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 19, color: colors.accent, fontWeight: 600 }, children: tail })
      ] }) : null,
      editing ? /* @__PURE__ */ (0, jsx)(TokenDialog, { initial: resolver.token || "", submit: keep, onClose: () => setEditing(false) }) : null
    ] });
  }

export { DownloadService };
