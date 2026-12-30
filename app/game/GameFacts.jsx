// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: the fact labels stay in English; Title ID and the minimum firmware are added.

import '../assets/Inter-Regular.ttf';
import { jsx, jsxs } from 'react/jsx-runtime';
import { formatDetail, inferFormat, preferredRelease, requiredFirmware } from './sources.js';
import { useT } from '../i18n/index.js';
import en from '../i18n/locales/en.json';
import { formatDate3 } from '../state/catalog.js';
import { detailsOf } from '../state/homebrew.js';
import { formatBytes, formatSize } from '../state/size.js';
import { PlatformBadge } from '../ui/PlatformBadge.jsx';
import { Text, View } from '@ps5-react/core';

  // A label gets 144 px beside its 264 px value, and every translation but English runs longer
  // (“Dimensione del download” is 253 px), pushing the value out of the panel. The labels stay
  // in English, the shortest; the title and the values (dates, sizes) follow the language.
  var label = (key) => en[key];
  // MODIFIED (R4): the panel takes the rail card's width and can drop its own heading, which the
  // rail's mono eyebrow (`// DETAILS`) replaces.
  function GameFacts({ game, width = 432, heading = true }) {
    const t2 = useT();
    const releases = game.releases || [];
    const preferred = releases[preferredRelease(releases)];
    const bytes = preferred?.sizeBytes;
    // The firmware the recommended source needs (issue #13); shown only where its label names one.
    const firmware = preferred ? requiredFirmware(preferred) : null;
    const size = bytes ? [label("game.facts.downloadSize"), formatBytes(bytes)] : [label("game.facts.installSize"), game.sizeGb ? formatSize(game.sizeGb) : "\u2014"];
    const platform = /* @__PURE__ */ (0, jsx)(PlatformBadge, { platforms: game.platforms });
    // HowLongToBeat's estimate (state/catalog.js): the main story and the completionist run, in
    // hours; a run the site has no figure for leaves its row out of the panel.
    const estimate = game.playtime;
    const hours = (seconds) => seconds < 10 * 3600 ? Math.round(seconds / 360) / 10 : Math.round(seconds / 3600);
    const mainStory = !estimate || estimate[0] <= 0 ? null : t2("game.facts.hours", { n: hours(estimate[0]) });
    const completion = !estimate || estimate[1] <= 0 ? null : t2("game.facts.hours", { n: hours(estimate[1]) });
    // A homebrew app has a developer, a version, a license and a sandbox verdict, not a publisher.
    const app = game.homebrew;
    const rows = app ? [
      [label("game.facts.platform"), platform],
      [label("game.facts.titleId"), game.titleId],
      [label("game.facts.developer"), game.developer || "\u2014"],
      [label("game.facts.version"), detailsOf(game)?.version || app.version || "\u2014"],
      [label("game.facts.releaseDate"), formatDate3(game.releaseDate)],
      [label("game.facts.license"), detailsOf(game)?.license || "\u2014"],
      app.sandbox ? [label("game.facts.sandbox"), t2(`homebrew.sandbox.${app.sandbox}`)] : null,
      size
    ].filter(Boolean) : [
      [label("game.facts.platform"), platform],
      [label("game.facts.titleId"), game.id],
      [label("game.facts.publisher"), game.publisher || "\u2014"],
      [label("game.facts.releaseDate"), formatDate3(game.releaseDate)],
      firmware === null ? null : [label("game.facts.firmware"), `${firmware}.xx`],
      preferred ? [label("game.facts.format"), formatDetail(inferFormat(preferred))] : null,
      mainStory === null ? null : [label("game.facts.mainStory"), mainStory],
      completion === null ? null : [label("game.facts.completion"), completion],
      size
    ].filter(Boolean);
    return /* @__PURE__ */ (0, jsxs)(View, { style: { width }, children: [
      heading ? /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 30, fontWeight: 600, color: "#f2f6f4", lineHeight: 42, letterSpacing: -0.75 }, children: t2("game.details") }) : null,
      /* @__PURE__ */ (0, jsx)(View, { style: { marginTop: heading ? 24 : 0, borderBottomWidth: 1, borderColor: "#45e82b33" }, children: rows.map(
        ([label, value]) => /* @__PURE__ */ (0, jsxs)(View, { style: { flexDirection: "row", justifyContent: "space-between", gap: 24, borderTopWidth: 1, borderColor: "#45e82b33", paddingVertical: 18 }, children: [
          /* @__PURE__ */ (0, jsx)(Text, { style: { fontFamily: "Inter-Regular", fontSize: 21, color: "#5f6d68", lineHeight: 30 }, children: label }),
          typeof value === "string" ? /* @__PURE__ */ (0, jsx)(Text, { style: { width: 264, fontFamily: "Inter-Regular", fontSize: 21, color: "#f2f6f4", textAlign: "end", numberOfLines: 1, ellipsizeMode: "tail", lineHeight: 30 }, children: value }) : value
        ] }, label)
      ) })
    ] });
  }

export { GameFacts };
