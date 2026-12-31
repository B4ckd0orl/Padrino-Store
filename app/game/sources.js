// reconstructed from the esbuild bundle in eboot.bin

import { t } from '../i18n/core.js';
import { sourceKind, webURL } from '../state/download-sources.js';
import { isPs5Package } from '../state/firmware.js';
import { isPatchOnly } from '../state/release-sets.js';
import { kindOf } from '../state/release-kind.js';
import { formatBytes } from '../state/size.js';

  // The format a source carries, shown before downloading ("FFPFSC", "EXFAT", "PKG", "ZIP"...).
  // Formats are technical identifiers, identical in every language; only the unknown case
  // is translated. archive-set is a multi-part bundle, not a file extension.
  function formatLabel(format) {
    if (!format || format === "binary") return t("sources.format.unknown");
    if (format === "archive-set") return t("sources.kind.archive");
    return format.toUpperCase();
  }
  // The extensions a console recognizes, the ones the download engine routes on
  // (ps5-react/runtime/js/download-formats.js).
  var FMT = /^(?:ffpfsc|ffpfs|ffpkg|exfat|pkg|fpkg|lz4|zip|rar|7z|tar|tgz)$/i;
  // The format the host's own link names: the last path segment ending in one of them, reading
  // right to left so "…/file.part01.rar/file" yields "rar" and a bare "file" is skipped.
  function pathFormat(value) {
    if (!value) return null;
    let path;
    try {
      path = webURL(value).path;
    } catch {
      return null;
    }
    const segments = path.split("/").filter(Boolean);
    for (let index = segments.length - 1; index >= 0; index--) {
      let name = segments[index];
      try {
        name = decodeURIComponent(name);
      } catch {
      }
      const found = /\.([a-z0-9]{1,10})$/i.exec(name)?.[1];
      if (found && FMT.test(found)) return found.toLowerCase();
    }
    return null;
  }
  // The edition's label when it says the format outright. Only tokens no game title can carry
  // (exFAT, ffpfs, ffpkg) or a dotted extension: a bare "zip" inside a name would be a guess.
  function labelFormat(label) {
    const text = String(label || "");
    const exotic = /\b(ffpfs|ffpkg|exfat|lz4)\b/i.exec(text);
    if (exotic) return exotic[1].toLowerCase();
    return /\.(zip|rar|7z|pkg|tar|tgz)\b/i.exec(text)?.[1]?.toLowerCase() ?? null;
  }
  // What the catalog could not name, the link and the label still can. Display only: the queue
  // keeps detecting the real kind from the bytes it receives (download-formats.js detectedArtifact).
  function inferFormat(release) {
    if (!release) return null;
    if (release.format && release.format !== "binary") return release.format;
    return pathFormat(release.browserUrl) || pathFormat(release.url) || labelFormat(release.label) || release.format || null;
  }
  // What the console does with the file, beside its technical name ("RAR · Extract").
  var ACTION = {
    pkg: "sources.action.install",
    fpkg: "sources.action.install",
    zip: "sources.action.extract",
    rar: "sources.action.extract",
    "7z": "sources.action.extract",
    tar: "sources.action.extract",
    tgz: "sources.action.extract",
    "archive-set": "sources.action.extract",
    exfat: "sources.action.image",
    ffpfs: "sources.action.image",
    ffpfsc: "sources.action.image",
    ffpkg: "sources.action.image",
    lz4: "sources.action.image"
  };
  function formatAction(format) {
    const key = format && ACTION[String(format).toLowerCase()];
    return key ? t(key) : "";
  }
  // For the panels with room beside the value (game details, the edition picker, a source row):
  // the code and what happens to it. A format nobody declared stays short — there is no action
  // to promise yet.
  function formatDetail(format) {
    const action = formatAction(format);
    if (!action) return t("sources.format.unknown");
    return [formatLabel(format), action].join(" \xB7 ");
  }
  function edition({ label, provider }) {
    const text = (label || "").replace(/\s*·\s*\d+ parts$/, "").trim();
    const split = text.lastIndexOf(" - ");
    const host2 = provider.toLowerCase().replace(/^www\./, "").slice(0, 4);
    const edition2 = split >= 0 && text.slice(split + 3).toLowerCase().startsWith(host2) ? text.slice(0, split) : text;
    return provider.toLowerCase().startsWith(edition2.toLowerCase()) ? "" : edition2;
  }
  // A source only the browser gets the file out of: the page waits on a human check (Vikingfile's
  // and Mocha's Cloudflare widgets, Buzzheavier's own, AkiraBox's Turnstile) or on a countdown whose
  // form only the browser posts (1fichier), so the row says so before it is picked — and never
  // reads as a page the app takes on its own.
  var GATED = /* @__PURE__ */ new Set(["vikingfile", "buzzheavier", "mocha", "akirabox", "fichier"]);
  function access(release) {
    const first = release.parts?.[0]?.sources[0] ?? release;
    let kind;
    try {
      kind = sourceKind(first);
    } catch {
      return "browser";
    }
    if (kind === "direct" || kind === "manifest") return "direct";
    // A source whose own page the app posts itself (FileKeeper, Rootz, Sharer, Datanodes) is a page
    // read in the app, not one the console's browser has to open: only a host the app cannot reach
    // the file of on its own is a browser row.
    return kind === "browser" || kind === "unavailable" || GATED.has(kind) ? "browser" : "page";
  }
  // The firmware a source needs, from its label ("USA 10.xx Base", "10.xx BackPort 4.xx"): a backport
  // runs from the lowest firmware it names, anything else needs the highest. Null when it names none.
  function requiredFirmware(release) {
    const named = [...(release.label || "").matchAll(/\b(\d{1,2})\.xx\b/gi)].map((match) => Number(match[1]));
    if (!named.length) return null;
    return isBackport(release) ? Math.min(...named) : Math.max(...named);
  }
  // A line under the source for what it is beyond a game image (issue #13). Nothing reads the
  // console's firmware here: the jailbreak can raise what the title is told (13.59 on a 13.20
  // console), so a "works on your firmware" verdict could be wrong either way. The firmware a source
  // needs is shown where the player checks it themselves (game details, the download tips).
  function compatibility(release) {
    if (isPatchOnly(release)) return { tone: "warn", text: t("sources.status.patch") };
    // No firmware verdict for a package: whether one installs depends on kstuff being loaded, not on
    // a number the console reports (and the jailbreak raises what it reports). The row already says
    // what the file is, so a warning here only talked people out of a source that works.
    if (isDlc(release)) return { tone: "info", text: t("sources.status.dlc") };
    return null;
  }
  var SPEED = { "archive.org": "sources.speed.archive", mediafire: "sources.speed.mediafire", "padrino cdn": "sources.cdnFastest" };
  var isStoreCdn = (provider) => /^(?:overdrive|padrino)\s*cdn$/i.test(provider ?? "");
  function describeSource(release) {
    const parts = release.parts?.length;
    const format = inferFormat(release);
    const detail2 = [
      edition(release),
      release.version ? `v${release.version.replace(/^v/i, "")}` : null,
      isPatchOnly(release) ? t("sources.kind.patch") : formatDetail(format),
      parts ? t("sources.parts", { count: parts }) : null
    ].filter(Boolean).join(" \xB7 ");
    const reach = access(release);
    const speed = SPEED[release.provider.toLowerCase()];
    return {
      name: release.provider.replace(/^www\./, ""),
      detail: speed ? [detail2, t(speed)].filter(Boolean).join(" \xB7 ") : detail2,
      // Over 2 TB is not a game's size (a host pack's bytes): shown as unknown, not as 20 TB (AUD-04).
      size: release.sizeBytes && release.sizeBytes <= 2 * 1024 ** 4 ? formatBytes(release.sizeBytes) : null,
      group: release.unavailableReason ? "unavailable" : reach,
      reason: release.unavailableReason ?? null,
      status: release.unavailableReason ? null : compatibility(release),
      // A row of the community ZSTD catalog (state/zstd-feed.js): the chip beside its name.
      zstd: release.source === "zstd-catalog",
      // An exFAT image, the format the console installs straight from a USB drive: what marks
      // this row the recommended one to download (ranked, sourceSections).
      exfat: format === "exfat"
    };
  }
  var isDlc = ({ label }) => /\bDLCs?\b/i.test(label || "") && !/\b(?:game|full)\b|\+\s*(?:all\s+)?DLCs?\b|\bwith\s+(?:all\s+)?DLCs?\b|\bincl/i.test(label);
  var GROUP_RANK = { direct: 0, page: 1, browser: 2, unavailable: 3 };
  var HEALTH_RANK = { ok: 0, flaky: 2 };
  var isBackport = ({ label }) => /\bback\s*port\b/i.test(label || "");
  // The browser hosts in the order their links held up when every one of them was asked
  // (2026-12-30): AkiraBox and Sharer.sh first (2), because AkiraBox's files were there when
  // asked and Sharer.sh resolves its grant in the app; then DataNodes and FileKeeper (3), whose
  // gateways serve the file but make the queue wait. Then the rest (4): MediaFire, whose files
  // are often removed (most of the PS4 ones went with their source in October 2026) and which
  // answers a busy address with HTTP 429, and the hosts still being tried, a vault's other
  // mirrors among them. VikingFile comes last (5): its own API confirmed 1,149 of the 12,760
  // files this store links to it gone, on that same day.
  var FIRST_TIER = /^(?:akirabox|sharer)$/i;
  var SECOND_TIER = /^(?:datanodes|filekeeper(?:\.net)?)$/i;
  var hostRank = ({ provider }) => isStoreCdn(provider) ? 0 : provider.toLowerCase() === "archive.org" ? 1 : FIRST_TIER.test(provider) ? 2 : SECOND_TIER.test(provider) ? 3 : /^vik[i1]ngfile$/i.test(provider) ? 5 : 4;
  var ranked = (release, index) => ({ release, index, rank: [
    isDlc(release) ? 1 : 0,
    release.unavailableReason ? 1 : 0,
    isPatchOnly(release) ? 1 : 0,
    isPs5Package(release) ? 1 : 0,
    // A backport is the game fixed for older firmware, or only the files to copy over it (a 40 MB
    // download, issue #47): the full game comes first whatever its host.
    isBackport(release) ? 1 : 0,
    // How the file is had outranks both how it is carried and who carries it: a source the app
    // takes without the console's browser — a direct address, or a host page it reads itself —
    // is the recommended one whenever the game has one, and neither an image format nor a host's
    // rank moves it down (2026-12-29). The safety gates above still decide first, so a package
    // the console refuses, a backport or an add-on is never recommended for being easy to get.
    GROUP_RANK[describeSource(release).group],
    // An exFAT image installs straight onto a USB drive: among the sources of one group, the
    // console's own image format comes before any other, whatever host carries it.
    inferFormat(release) === "exfat" ? 0 : 1,
    hostRank(release),
    HEALTH_RANK[release.health] ?? 1,
    release.source === "orbit" ? 0 : 1,
    release.requiresBrowser ? 1 : 0
  ] });
  var compare = (a, b) => a.rank.reduce((order, value, i) => order || value - b.rank[i], 0) || a.index - b.index;
  function preferredRelease(releases) {
    return releases.map(ranked).sort(compare)[0]?.index ?? 0;
  }
  function sourceSections(releases) {
    const sections = ["direct", "page", "browser", "dlc", "update", "patch", "unavailable"].map((group) => ({ group, items: [] }));
    releases.forEach((release, index) => {
      const { group } = describeSource(release);
      // What a row IS outranks how you get it: the game is listed by how its link opens, while an
      // add-on, an update or a patch is listed under its own heading (state/release-kind.js).
      const kind = kindOf(release);
      const into = group === "unavailable" ? "unavailable" : isDlc(release) ? "dlc"
        : kind === "update" ? "update" : kind === "patch" ? "patch" : group;
      sections.find((section) => section.group === into).items.push({ release, index });
    });
    const links = ({ release }) => release.parts?.length ?? 1;
    // Every section lists its exFAT images first — the same priority preferredRelease gives them
    // — then what the section ordered on: the browser rows by how many parts they carry, the
    // rest straight by the release's own place, which is the order they had before.
    const image = ({ release }) => inferFormat(release) === "exfat" ? 0 : 1;
    for (const section of sections) {
      section.items.sort((a, b) => image(a) - image(b) || (section.group === "browser" ? links(a) - links(b) : 0) || a.index - b.index);
    }
    return sections.filter((section) => section.items.length);
  }
  // The one press that queues the game and its add-ons together (the picker's game + add-ons
  // button): the game's own source first — the picked one when the pick sits on the game, the
  // recommended one when it sits on an add-on — then one source per add-on, so an add-on waits
  // behind the game it needs. Labels a host writes into its own name ("DLC - AkiraBox",
  // "DLC - VikingFile") collapse to one add-on, so the same content is not queued twice. Nothing
  // unavailable goes in; an empty list means there is no add-on to press this for.
  function batchReleases(releases, selected) {
    const game = [];
    const addons = /* @__PURE__ */ new Map();
    releases.forEach((release, index) => {
      if (release.unavailableReason) return;
      const kind = kindOf(release);
      // "Game + add-ons" means exactly that. An update or a patch of the game is neither: being
      // counted as the game meant one could be queued in its place, leaving the player with an
      // update and no game to put it on (state/release-kind.js, 2026-12-18).
      if (kind === "update" || kind === "patch") return;
      if (kind === "dlc") {
        const key = String(release.label || "").replace(/\s+-\s+.*$/, "").trim().toLowerCase();
        const list = addons.get(key) ?? [];
        list.push({ release, index });
        addons.set(key, list);
      } else {
        game.push({ release, index });
      }
    });
    if (!game.length || !addons.size) return [];
    const picked = releases[selected];
    const base = picked && kindOf(picked) === "base" && !picked.unavailableReason ? selected : game[preferredRelease(game.map((item) => item.release))].index;
    // Two groups can still name the same file: a row queued once, its URL never queued twice.
    const seen = new Set([releases[base]?.url]);
    const rest = [...addons.values()]
      .map((list) => list[preferredRelease(list.map((item) => item.release))].index)
      .filter((index) => {
        const url = releases[index]?.url;
        if (!url || seen.has(url)) return false;
        seen.add(url);
        return true;
      });
    return [base, ...rest];
  }
  // --- The automatic switch to an equivalent source (approved 2026-12-28) ---
  var version = (value) => {
    const parts = (value || "").replace(/^v/i, "").split(".").map(Number);
    while (parts.length > 1 && parts.at(-1) === 0) parts.pop();
    return parts.join(".");
  };
  var sameSize = (a, b) => Boolean(a && b) && Math.abs(a - b) <= a * 0.01;
  var partOf = ({ label, filename }) => /\bpart\s*(\d+)\b/i.exec(`${label || ""} ${filename || ""}`)?.[1] ?? "";
  var recordOf = (release) => (release.parts?.[0].sources[0] ?? release).record;
  var sameFormat = (a, b) => a.format === b.format || a.format === "binary" || b.format === "binary";
  // Two rows are the same download under another host when their files are the same: same parts,
  // same kind (DLC/patch), same edition, same version and a size within 1%. A checksum that both
  // carry settles it outright; without one, the same edition and the same catalog record do.
  function equivalent(a, b) {
    if (!a || !b) return false;
    if (Boolean(a.parts) !== Boolean(b.parts) || a.parts?.length !== b.parts?.length || isDlc(a) !== isDlc(b) || isPatchOnly(a) !== isPatchOnly(b)) return false;
    if (a.sha256 && b.sha256) return a.sha256 === b.sha256;
    const [ea, eb] = [edition(a).toLowerCase(), edition(b).toLowerCase()];
    if (ea && eb && ea !== eb) return false;
    if (a.version && b.version && version(a.version) !== version(b.version)) return false;
    if (a.sizeBytes && b.sizeBytes && !sameSize(a.sizeBytes, b.sizeBytes)) return false;
    if (!a.parts && (!sameFormat(a, b) || partOf(a) !== partOf(b))) return false;
    return sameSize(a.sizeBytes, b.sizeBytes) || Boolean(ea) && ea === eb && recordOf(a) !== void 0 && recordOf(a) === recordOf(b);
  }
  // Where a job whose source is gone can go instead: the game's other rows that are the same file
  // on another host, ordered the way the picker orders them (ranked/compare) and limited to rows
  // the console opens without a browser check, since a dead link must not land on a page that
  // needs the player's hands again. The queue takes at most four of them (download-queue.js).
  function fallbacks(releases, selected) {
    const picked = releases[selected];
    if (!picked) return [];
    return releases.map(ranked).filter(({ release, index }) => index !== selected && GROUP_RANK[describeSource(release).group] <= GROUP_RANK.page && equivalent(picked, release)).sort(compare).map(({ release }) => release);
  }

export { batchReleases, compare, describeSource, fallbacks, formatAction, formatDetail, formatLabel, inferFormat, isDlc, isStoreCdn, preferredRelease, ranked, requiredFirmware, sourceSections };
