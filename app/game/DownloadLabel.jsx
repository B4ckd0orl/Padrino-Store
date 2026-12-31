// reconstructed from the esbuild bundle in eboot.bin

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { hasStateLabel, stateLabel } from '../downloads/labels.js';
import { DISABLED, contentFor } from './status-content.js';
import { t } from '../i18n/core.js';
import { useT } from '../i18n/index.js';
import { BUSY, COMPLETE } from '../state/download-queue.js';
import { formatSize } from '../state/size.js';
import { Icon } from '../ui/Icon.jsx';
import { colors } from '../ui/colors.js';
import { Text, View } from '@ps5-react/core';

  var INK = { dark: { color: "#04120a" }, light: { color: "#f2f6f4" }, disabled: { color: "#f2f6f4" } };
  function statusLine(status, progress, sizeGb) {
    if (status === "unavailable") return [t("download.status.unavailable"), null];
    if (status === "coming-soon") return [t("download.status.comingSoon"), null];
    if (status === "awaiting-browser") return [t("download.status.awaitingLink"), null];
    if (status === "finishing") return [stateLabel(status), t("downloads.writingToDisk")];
    if (status === "no-space") return [t("download.status.noSpace"), sizeGb && t("download.status.needs", { size: formatSize(sizeGb) })];
    if (COMPLETE.includes(status)) return [stateLabel(status), sizeGb && formatSize(sizeGb)];
    const of = sizeGb && t("download.status.progress", { done: formatSize(sizeGb * progress), total: formatSize(sizeGb) });
    if (hasStateLabel(status)) return [stateLabel(status), of];
    return [t("download.status.ready"), sizeGb && formatSize(sizeGb)];
  }
  function DownloadLabel({ status, amount, dark }) {
    const t2 = useT();
    const { icon, text } = contentFor(status);
    const inProgress = BUSY.includes(status) || status === "paused";
    const disabled = DISABLED.includes(status);
    const ink2 = dark ? INK.dark : disabled ? INK.disabled : INK.light;
    // MODIFIED (R4): the label fills the rail's CTA (64 px tall, card-width) instead of the
    // 408x72 button the hero used to draw.
    return /* @__PURE__ */ (0, jsxs)(View, { style: [{ height: 64, alignSelf: "stretch", flexDirection: "row", alignItems: "center", paddingHorizontal: 30 }, inProgress ? { justifyContent: "space-between" } : { justifyContent: "center" }], children: [
      /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", alignItems: "center", gap: 12 }, children: [
        /* @__PURE__ */ (0, jsx)(Icon, { name: icon, size: 16, color: dark ? colors.accentFg : disabled ? colors.muted : colors.fg }),
        /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 23 }, ink2], children: t2(text) })
      ] }),
      inProgress && /* @__PURE__ */ (0, jsx)(Text, { style: [{ fontFamily: "Inter-Regular", fontSize: 23 }, ink2], children: amount })
    ] });
  }

export { DISABLED, DownloadLabel, statusLine };
