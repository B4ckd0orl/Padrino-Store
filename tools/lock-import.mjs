#!/usr/bin/env node
// Imports games and release links from a JSON feed whose links are sealed with a public
// password (an AES-256-GCM envelope carried in the sealed page's fragment): the tool unseals
// them offline and imports the real host urls, so the app never needs the password.
//
//   node tools/lock-import.mjs --feed <file.json> --password <pw>            # dry run
//   node tools/lock-import.mjs --feed <file.json> --password <pw> --apply    # verify, then write
//   (the password may also come from the LOCK_PASSWORD environment variable)
//
// What one run does (every section is additive; nothing the repo already has is removed):
//   1. Sections: only the feed's game sections are taken - the links every mirror carries
//      (keys ending _url), the dump mirrors (dump_*) and the package mirrors (fpkg_*).
//      Patches, DLCs, standards, fixes and metadata keys are never imported. When one sealed
//      url serves two sections, the first section wins (files, then dump, then fpkg).
//   2. Sealed links are unsealed with the password (PBKDF2-SHA256 600k + AES-GCM-256, the
//      envelope's own salt): a link that does not open with this password is skipped and
//      counted. The imported url is the real host, never the sealed page.
//   3. New titles: feed ids we lack, matched by product instead of by exact id. A title we
//      already list under another id takes its rows into that game; a title here on the other
//      platform enters as a twin edition of it; a title we don't have enters as a game with the
//      feed's title, region, size and cover (covers the feed serves only as avif are left for
//      the metadata backfill, which fetches a store tile instead).
//   4. Mirror links: urls absent from our release files, added to the games that have them.
//      Rows follow this source's own shape in the data: binary format (the queue reads the real
//      type from the file's first bytes), the host's own flow, record <tag>-<id>-<group> and a
//      label of "<region> <firmware> <group> - <mirror>".
//
// Every written link is verified first with --apply (HEAD for normal hosts, archive.org's
// metadata for its items); a url that does not answer 200/206 is not imported.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const RELEASES = join(ROOT, "app", "data", "releases");
const CATALOG = join(ROOT, "app", "data", "catalog.js");
const PAGES = join(ROOT, "app", "data", "pages");
const REPORT = join(tmpdir(), "lock-import-report.json");

const args = process.argv.slice(2);
const FEED = args.includes("--feed") ? args[args.indexOf("--feed") + 1] : null;
const APPLY = args.includes("--apply");
const PASSWORD = args.includes("--password") ? args[args.indexOf("--password") + 1] : process.env.LOCK_PASSWORD ?? "";
if (!FEED || !existsSync(FEED) || !PASSWORD) {
  console.error("usage: node tools/lock-import.mjs --feed <file.json> --password <pw> [--apply]");
  process.exit(1);
}

const ADDED = new Date().toLocaleDateString("sv-SE"); // the date a game imported today joins "recently added" with
const TAG = "pippo"; // the source tag this feed's rows and entries carry in the data
const AGENT = "PadrinoStore-LockImport/1.0";

// --- our data ---

const { games: ourGames, twins: ourTwins } = await import(new URL("../app/data/catalog.js", import.meta.url));
const entries = [...ourGames, ...ourTwins];
const byId = new Map(entries.map((game) => [String(game.id).toUpperCase(), game]));
const normTitle = (text) =>
  String(text ?? "").toLowerCase().replace(/[^\x20-\x7e]/g, " ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(ps4|ps5)\b/g, " ").replace(/\s+/g, " ").trim();
// "same product" for two normalized titles: equal, or one of them adds only edition words
// (remastered, deluxe, ...). A number added is another product, and so is any other extra word:
// those enter as their own games instead of joining the similar one.
const EDITION_WORDS = new Set(["remastered", "remaster", "deluxe", "premium", "edition", "definitive", "ultimate", "goty"]);
function sameProduct(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const A = a.split(" "), B = b.split(" ");
  for (const [short, long] of [[A, B], [B, A]]) {
    if (!short.length || !long.length) continue;
    let index = 0;
    for (const word of long) if (word === short[index]) index++;
    if (index < short.length) continue;
    const rest = [...long];
    for (const word of short) { const at = rest.indexOf(word); if (at >= 0) rest.splice(at, 1); }
    if (!rest.length) continue;
    if (rest.some((word) => /\d/.test(word))) continue;
    if (rest.every((word) => EDITION_WORDS.has(word))) return true;
  }
  return false;
}

const ourFiles = new Set(readdirSync(RELEASES).filter((name) => name.endsWith(".json")));
const ourRows = new Map(); // id -> rows on disk
const ourUrls = new Set(); // every url we already list, normalized
const norm = (url) => String(url ?? "").replace(/\/+$/, "").toLowerCase();
const md5 = (value) => createHash("md5").update(value).digest("hex");
const sourceId = (url) => `r${md5(url).slice(0, 12)}`;
for (const name of ourFiles) {
  const id = name.slice(0, -5).toUpperCase();
  let list = [];
  try { list = JSON.parse(readFileSync(join(RELEASES, name), "utf8")); } catch { continue; }
  if (!Array.isArray(list)) continue;
  ourRows.set(id, list);
  for (const row of list) if (row?.url) ourUrls.add(norm(row.url));
}

const providerToken = (provider) => String(provider).toLowerCase().replace(/\.(com|to|net|co)$/, "");
const platformOf = (id) => (String(id).toUpperCase().startsWith("CUSA") ? "ps4" : "ps5");

// --- the feed ---

// The feed's sections: the links every mirror carries, the dump mirrors and the package
// mirrors. Everything else (patches, DLCs, standards, fixes, metadata) stays out.
const SECTION_RANK = { files: 0, dump: 1, fpkg: 2 };
const SECTION_GROUP = { files: "files", dump: "dump", fpkg: "fpkg" };
const SECTION_KIND = { files: "Base", dump: "Dump", fpkg: "Fpkg" };
function sectionOf(key) {
  const k = String(key).toLowerCase();
  if (k.startsWith("dlc_") || k.startsWith("standard_") || k.startsWith("backport") || k.startsWith("fix_")) return null;
  if (k.startsWith("fpkg_")) {
    const rest = k.slice("fpkg_".length);
    // fpkg_backport_* / fpkg_standard_* are their own sections, not the package mirror list.
    if (rest.startsWith("backport") || rest.startsWith("standard") || rest.startsWith("dlc") || rest.startsWith("fix")) return null;
    return "fpkg";
  }
  if (k.startsWith("dump_")) return "dump";
  if (k.endsWith("_url")) return "files";
  return null;
}

const feed = JSON.parse(readFileSync(FEED, "utf8"));
if (!Array.isArray(feed)) { console.error(`${FEED}: expected a JSON array of entries`); process.exit(1); }

const metaByTitleId = new Map(); // id -> {title, region, firmware, version, size, fpkgSize, image}
let sealedTried = 0, sealedOk = 0, sealedFail = 0, noTitleId = 0;
for (const item of feed) {
  const tags = Array.isArray(item?.tags) ? item.tags : [];
  const id = String(tags[0] ?? "").toUpperCase();
  if (!/^[A-Z]{4}\d{5}$/.test(id)) { noTitleId++; continue; }
  if (metaByTitleId.has(id)) continue;
  // Firmware lives in tags[3] on four-element tags, in tags[4] on five-element ones (the fourth
  // slot then holds notes like "DLCs Merged"): take the first slot past the region that has one.
  const firmware = tags.slice(3).map((slot) => /\d+\.x+/.exec(String(slot ?? ""))?.[1]).find(Boolean) ?? "";
  metaByTitleId.set(id, {
    title: String(item.title ?? id),
    region: typeof tags[2] === "string" ? tags[2] : "",
    firmware,
    version: String(tags[1] ?? "").replace(/^v/i, ""),
    size: typeof item.size === "string" ? item.size : "",
    fpkgSize: typeof item.fpkg_size === "string" ? item.fpkg_size : "",
    image: typeof item.image === "string" ? item.image : "",
    raw: item,
  });
}

// --- unsealing ---

const b64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const keyCache = new Map();
async function deriveKey(saltB64) {
  if (keyCache.has(saltB64)) return keyCache.get(saltB64);
  const salt = saltB64 ? b64(saltB64) : new Uint8Array(16);
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(PASSWORD), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
  keyCache.set(saltB64, key);
  return key;
}
// The sealed page's fragment is a base64 envelope {v, e, s, i}: the key is derived from the
// password and the envelope's own salt (a fixed salt when it carries none), the iv is the
// envelope's (twelve zero bytes when it carries none), and the plaintext is the real url -
// sometimes as a {"u": ...} object, sometimes bare.
async function unseal(hash) {
  sealedTried++;
  try {
    const payload = JSON.parse(atob(hash));
    const salt = payload.s && payload.s !== "AAAAAAAAAAAAAAAAAAAAAA" ? payload.s : null;
    const iv = payload.i && payload.i !== "AAAAAAAAAAAAAAAAAAAA" ? b64(payload.i) : new Uint8Array(12);
    const key = await deriveKey(salt);
    const plain = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, b64(payload.e)));
    let url = plain;
    try { const parsed = JSON.parse(plain); if (typeof parsed?.u === "string") url = parsed.u; } catch { /* bare url */ }
    if (!/^https?:\/\//i.test(url)) throw new Error("plaintext is not a url");
    sealedOk++;
    return url;
  } catch {
    sealedFail++;
    return null;
  }
}
const isSealedPage = (url) => url.includes("decrypt-public.html#") || url.includes("link-lock-pippo/#");

// --- candidate rows ---

const HOSTS = {
  "vikingfile.com": { provider: "VikingFile", flow: "vikingfile", browser: true },
  "vik1ngfile.site": { provider: "VikingFile", flow: "vikingfile", browser: true },
  "akirabox.com": { provider: "AkiraBox", flow: "akirabox", browser: true },
  "akirabox.to": { provider: "AkiraBox", flow: "akirabox", browser: true },
  "datanodes.to": { provider: "DataNodes", flow: "datanodes", browser: true },
  "datanodes.co": { provider: "DataNodes", flow: "datanodes", browser: true },
  "filekeeper.net": { provider: "filekeeper.net", flow: "browser", browser: true },
  "datavaults.co": { provider: "datavaults.co", flow: "browser", browser: true },
  "rootz.so": { provider: "Rootz", flow: "browser", browser: false },
  "archive.org": { provider: "archive.org", flow: "direct", browser: false },
};
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const classify = (url) => {
  const name = hostOf(url);
  if (name === "archive.org" || name.endsWith(".archive.org")) return { provider: "archive.org", flow: "direct", browser: false };
  return HOSTS[name] ?? { provider: name, flow: "browser", browser: true };
};

const parseSize = (text) => {
  const match = /^\s*([\d.,]+)\s*(TB|GB|MB|KB)?/i.exec(String(text ?? ""));
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = (match[2] ?? "").toUpperCase();
  return Math.round(value * ({ TB: 1e12, GB: 1e9, MB: 1e6, KB: 1e3, "": 1 }[unit]));
};

// One row per unsealed url, in section order (a url two sections share stays with the first):
// the shape this source's own rows already have in the data.
function buildRow(id, section, url, meta) {
  const cls = classify(url);
  const short = sourceId(url);
  const version = meta.version ? `-${meta.version}` : "";
  const fragment = url.includes("#")
    ? (() => { try { return decodeURIComponent(url.split("#").slice(1).join("#")); } catch { return url.split("#").slice(1).join("#"); } })()
    : "";
  const mirror = fragment || cls.provider;
  const label = [meta.region, meta.firmware, SECTION_KIND[section]].filter(Boolean).join(" ") + ` - ${mirror}`;
  const row = {
    id: short,
    format: "binary", // the queue reads the real type from the file's first bytes
    filename: `${id}-game${version}-${short}.binary`,
    url,
    requiresBrowser: cls.browser,
    sizeBytes: section === "fpkg" ? parseSize(meta.fpkgSize) : parseSize(meta.size),
    version: meta.version,
    category: "game",
    provider: cls.provider,
    source: TAG,
    flow: cls.flow,
    label,
    record: `${TAG}-${id}-${SECTION_GROUP[section]}`,
    platform: platformOf(id),
  };
  if (cls.browser) row.browserUrl = url;
  return row;
}

const rowsById = new Map(); // id -> Map(norm url -> row)
let skippedDup = 0, skippedSealed = 0;
for (const [id, meta] of metaByTitleId) {
  const keys = Object.keys(meta.raw)
    .map((key) => ({ key, section: sectionOf(key) }))
    .filter((entry) => entry.section)
    .sort((a, b) => SECTION_RANK[a.section] - SECTION_RANK[b.section]);
  const perUrl = rowsById.get(id) ?? new Map();
  for (const { key, section } of keys) {
    const value = meta.raw[key];
    if (typeof value !== "string" || !value.startsWith("http")) continue;
    let url = value;
    if (isSealedPage(value)) {
      url = await unseal(value.split("#").slice(1).join("#"));
      if (!url) { skippedSealed++; continue; }
    }
    const key2 = norm(url);
    if (ourUrls.has(key2) || perUrl.has(key2)) { skippedDup++; continue; }
    perUrl.set(key2, buildRow(id, section, url, meta));
  }
  if (perUrl.size) rowsById.set(id, perUrl);
}
console.log(`feed: ${feed.length} entries | ${metaByTitleId.size} title ids | sealed: ${sealedOk} unsealed, ${sealedFail} failed with this password`);

// --- candidate ids: new titles, twins, redirects ---

// An id whose release file exists but holds no rows (a set another source could not fill) is
// still a new title here: only a file with rows, or a catalog line, keeps it out of the plan.
const missing = [...rowsById.keys()].filter((id) => !byId.has(id) && !(ourRows.get(id)?.length));
const pickTarget = (list, key) =>
  [...list].sort((a, b) =>
    Number(normTitle(b.title) === key) - Number(normTitle(a.title) === key) ||
    entries.indexOf(a) - entries.indexOf(b) ||
    Number(typeof b.work === "number") - Number(typeof a.work === "number"))[0];
const plan = { games: [], twins: [], redirects: [] };
const redirectInto = new Map(); // feed id -> the game whose rows take its links
const planned = []; // the new games chosen so far, joinable by ids that arrive later
for (const id of missing.sort()) {
  const list = [...rowsById.get(id).values()];
  const meta = metaByTitleId.get(id);
  const title = meta?.title ?? id;
  const key = normTitle(title);
  const platform = platformOf(id);
  const near = entries.filter((game) => sameProduct(key, normTitle(game.title)));
  const here = near.filter((game) => game.platform === platform);
  if (here.length) {
    const target = pickTarget(here, key);
    redirectInto.set(id, target.id);
    plan.redirects.push({ id, title, into: target.id, rows: list.length, why: "already listed here on " + platform });
    continue;
  }
  const joinFeed = planned.filter((game) => sameProduct(key, game.key));
  const joinHere = joinFeed.filter((game) => game.platform === platform);
  if (joinHere.length) {
    const target = joinHere[0];
    for (const row of list) if (!target.list.some((kept) => norm(kept.url) === norm(row.url))) target.list.push(row);
    plan.redirects.push({ id, title, into: target.id, rows: list.length, why: `feed duplicate of ${target.id}` });
    continue;
  }
  const twin = joinFeed[0] ?? (near.length ? pickTarget(near, key) : null);
  if (twin) plan.twins.push({ id, title, key, match: twin, list });
  else {
    const item = { id, title, key, platform, list };
    plan.games.push(item);
    planned.push(item);
  }
}

// Mirror rows for the games we do have, including a redirected id's rows (under its target).
const mirrors = new Map(); // id -> rows
for (const [id, perUrl] of rowsById) {
  const target = redirectInto.get(id) ?? id;
  if (!byId.has(target)) continue;
  const kept = mirrors.get(target) ?? [];
  for (const row of perUrl.values()) {
    if (ourRows.get(target)?.some((own) => norm(own.url) === norm(row.url))) continue;
    if (kept.some((have) => norm(have.url) === norm(row.url))) continue;
    kept.push(row);
  }
  if (kept.length) mirrors.set(target, kept);
}
const mirrorRows = [...mirrors.values()].reduce((sum, list) => sum + list.length, 0);

// --- verification (same verdicts the link importer asks for) ---

const archiveTarget = (url) => {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    if (parts[0] !== "download" || parts.length < 3) return null;
    return { item: decodeURIComponent(parts[1]), file: decodeURIComponent(parts.slice(2).join("/")) };
  } catch { return null; }
};
// link-vault.org answers 403 to any automated request while its links open fine in a browser:
// a 403 from that host counts as alive instead of dropping every vault row.
const isLinkVault = (url) => hostOf(url) === "link-vault.org";

async function verifyOnce(url) {
  const target = archiveTarget(url);
  if (target) {
    try {
      const response = await fetch(`https://archive.org/metadata/${encodeURIComponent(target.item)}`, {
        headers: { "User-Agent": AGENT },
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 404) return false;
      if (response.status === 429 || response.status === 503) return "retry";
      if (!response.ok) return null;
      const meta = await response.json();
      if (meta.error || !Array.isArray(meta.files)) return false;
      const hit = meta.files.find((file) => file.name === target.file || decodeURIComponent(file.name) === target.file);
      if (!hit) return false;
      if (hit.private === "1" || meta.access === "restricted") return false;
      return true;
    } catch { return null; }
  }
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 200 || response.status === 206) return true;
    if (isLinkVault(url) && response.status === 403) return true;
    if (response.status === 429 || response.status === 503) return "retry";
    if (response.status === 405) {
      const ranged = await fetch(url, { headers: { Range: "bytes=0-15", "User-Agent": AGENT }, signal: AbortSignal.timeout(20000) });
      await ranged.arrayBuffer();
      if (ranged.status === 200 || ranged.status === 206) return true;
      if (isLinkVault(url) && ranged.status === 403) return true;
      if (ranged.status === 429 || ranged.status === 503) return "retry";
      return false;
    }
    return false;
  } catch { return null; }
}
async function verify(url) {
  let verdict = await verifyOnce(url);
  if (verdict === "retry") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    verdict = await verifyOnce(url);
  }
  return verdict === "retry" ? null : verdict;
}
// Artwork is judged by a stricter rule than links: only 404/410 (certainly gone) drops it.
async function verifyGone(url) {
  try {
    const response = await fetch(url, { method: "HEAD", headers: { "User-Agent": AGENT }, redirect: "follow", signal: AbortSignal.timeout(15000) });
    return response.status === 404 || response.status === 410;
  } catch { return false; }
}
async function pool(items, worker, size = 6) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}
async function liveOnly(list) {
  const verdicts = await pool(list, (row) => verify(row.url));
  return {
    alive: list.filter((_, index) => verdicts[index] === true),
    unknown: list.filter((_, index) => verdicts[index] === null).length,
  };
}

// --- catalog.js surgery (same shape the catalog keeps: one entry per line) ---

const escapeAscii = (text) => JSON.stringify(text).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
function stringifyValue(value) {
  if (Array.isArray(value)) return `[${value.map(stringifyValue).join(", ")}]`;
  if (value && typeof value === "object") return `{ ${Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => `${escapeAscii(key)}: ${stringifyValue(item)}`).join(", ")} }`;
  return escapeAscii(value);
}
const stringifyEntry = (entry) =>
  `{ ${Object.entries(entry).filter(([, value]) => value !== undefined).map(([key, value]) => `${escapeAscii(key)}: ${stringifyValue(value)}`).join(", ")} }`;

function patchEntryLine(catText, id, mutate) {
  const idToken = `"id": "${id}"`;
  const at = catText.indexOf(idToken);
  if (at < 0) return { text: catText, patched: false };
  const lineStart = catText.lastIndexOf("\n", at) + 1;
  let lineEnd = catText.indexOf("\n", at);
  if (lineEnd < 0) lineEnd = catText.length;
  const line = catText.slice(lineStart, lineEnd);
  if (!line.startsWith(`    { "id": "${id}"`)) return { text: catText, patched: false };
  const next = mutate(line);
  if (next == null || next === line) return { text: catText, patched: false };
  return { text: catText.slice(0, lineStart) + next + catText.slice(lineEnd), patched: true };
}
function patchProviders(catText, id, tokens, direct) {
  return patchEntryLine(catText, id, (line) => {
    let changed = false;
    const providers = line.match(/"providers": \[([^\]]*)\]/);
    if (providers && tokens.length) {
      const current = providers[1].trim() ? providers[1].split(",").map((part) => part.trim()) : [];
      const merged = [...current];
      for (const token of tokens) {
        const quoted = `"${token}"`;
        if (!merged.includes(quoted)) { merged.push(quoted); changed = true; }
      }
      if (changed) line = line.replace(providers[0], `"providers": [${merged.join(", ")}]`);
    }
    if (direct && /"direct": false/.test(line)) {
      line = line.replace(`"direct": false`, `"direct": true`);
      changed = true;
    }
    return changed ? line : null;
  });
}
// An entry whose line carries no "work" cannot join the matched edition's group (editions only
// group by work): the pair then gets a fresh work number, and the matched line receives it too.
function giveWork(catText, id, work) {
  let existing = null;
  const result = patchEntryLine(catText, id, (line) => {
    if (/"work":/.test(line)) {
      const found = /"work": (\d+)/.exec(line);
      existing = found ? Number(found[1]) : null;
      return null;
    }
    const close = line.lastIndexOf("}");
    if (close < 0) return null;
    const before = line.slice(0, close).replace(/\s*$/, "");
    const suffix = line.slice(close);
    if (before.endsWith("{")) return null;
    return `${before}, "work": ${work} ${suffix}`;
  });
  return { ...result, existing };
}
function appendEntries(catText, block, entriesToAdd) {
  const twinsAt = catText.indexOf("var twins");
  const anchor = block === "twins" ? catText.lastIndexOf("\n  ];") : catText.lastIndexOf("\n  ];", twinsAt);
  let head = catText.slice(0, anchor);
  const tail = catText.slice(anchor);
  if (!head.trimEnd().endsWith(",")) head = head.trimEnd() + ",";
  const lines = entriesToAdd.map((entry) => "    " + stringifyEntry(entry));
  return head + "\n" + lines.join(",\n") + tail;
}

// --- build the entries ---

// A new entry from this feed is thin where the feed is silent (no genres, dates or credits
// here: the metadata backfill fills those from public store data later) and full where it
// speaks: title, region, size, cover and the links that survived verification. An avif cover
// is left off - the engine's image support for it is unproven - for the backfill to replace.
function buildEntry(item, aliveRows) {
  const meta = metaByTitleId.get(item.id) ?? {};
  const cover = /^https?:/i.test(meta.image ?? "") && !/\.avif(?:$|\?)/i.test(meta.image) ? meta.image : "";
  const entry = {
    id: item.id,
    title: meta.title ?? item.title ?? item.id,
    platform: platformOf(item.id),
    providers: [...new Set(aliveRows.map((row) => providerToken(row.provider)))].sort(),
    direct: aliveRows.some((row) => row.flow === "direct"),
    developer: "",
    publisher: "",
    releaseDate: "",
    genres: [],
    features: [],
    recommendations: 0,
    art: cover ? { cover } : {},
    added: ADDED,
    source: TAG,
  };
  if (meta.region) entry.region = meta.region;
  const sizeBytes = aliveRows.reduce((max, row) => Math.max(max, Number(row.sizeBytes) || 0), 0);
  if (sizeBytes > 0) entry.sizeGb = Math.round((sizeBytes / 1e9) * 1000) / 1000;
  return entry;
}

// A twin edition inherits the matched game's metadata (this feed is silent on genres, dates and
// credits): only its identity, its links and its cover are its own.
function buildTwinEntry(item, aliveRows, matchEntry) {
  const meta = metaByTitleId.get(item.id) ?? {};
  const entry = {
    ...matchEntry,
    id: item.id,
    platform: platformOf(item.id),
    providers: [...new Set(aliveRows.map((row) => providerToken(row.provider)))].sort(),
    direct: aliveRows.some((row) => row.flow === "direct"),
    added: ADDED,
    source: TAG,
  };
  if (typeof matchEntry.work === "number") entry.work = matchEntry.work;
  else delete entry.work;
  const art = { ...(matchEntry.art ?? {}) };
  const cover = /^https?:/i.test(meta.image ?? "") && !/\.avif(?:$|\?)/i.test(meta.image) ? meta.image : "";
  if (cover && !art.cover) art.cover = cover;
  entry.art = art;
  return entry;
}

// A row id is this file's own key (the download queue keys on game id + row id): two feed
// files joined into one game, or a row already on disk, can repeat it, and the repeat gets a
// fresh id derived from its url.
function fitIds(list, existingIds = []) {
  const seen = new Set(existingIds);
  return list.map((row) => {
    let id = row.id;
    if (typeof id !== "string" || !id || seen.has(id)) {
      id = sourceId(row.url);
      let suffix = 1;
      while (seen.has(id)) id = `${sourceId(row.url)}${suffix++}`;
      row = { ...row, id };
    }
    seen.add(id);
    return row;
  });
}

// --- main ---

async function main() {
  console.log(`lock-import: ${APPLY ? "APPLY" : "dry-run"} | feed: ${FEED}`);
  console.log(`plan: ${plan.games.length} new games, ${plan.twins.length} twin editions, ${plan.redirects.length} ids whose rows join another game, ${mirrors.size} games with mirror rows (${mirrorRows} rows), ${skippedDup} urls already listed, ${skippedSealed} sealed links that failed, ${noTitleId} entries without a title id`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    feed: FEED,
    counts: {
      feedEntries: feed.length, titleIds: metaByTitleId.size,
      sealedTried, sealedOk, sealedFail, noTitleId,
      newGames: plan.games.length, twins: plan.twins.length, redirects: plan.redirects.length,
      mirrorGames: mirrors.size, mirrorRows,
      skippedDuplicates: skippedDup, skippedSealedFailed: skippedSealed,
    },
    newGames: plan.games.map((item) => ({ id: item.id, title: item.title, rows: item.list.length })),
    twins: plan.twins.map((item) => ({ id: item.id, title: item.title, like: item.match.id, platform: platformOf(item.id), rows: item.list.length })),
    redirects: plan.redirects,
    mirrors: [...mirrors.entries()].map(([id, list]) => ({ id, rows: list.map((row) => `${row.url} | ${row.label ?? ""}`) })),
    preview: [...plan.games.slice(0, 3), ...plan.twins.slice(0, 2)].map((item) =>
      item.match && !item.match.list && item.match.id
        ? buildTwinEntry(item, item.list, item.match)
        : buildEntry(item, item.list)),
    applied: false,
  };

  if (!APPLY) {
    writeFileSync(REPORT, JSON.stringify(report, null, 1));
    console.log(`Dry run. Report: ${REPORT}`);
    return;
  }

  // 1. Every candidate link is verified before anything is written.
  const verified = new Map();
  let unknownTotal = 0;
  const wanted = [
    ...plan.games.map((item) => ({ id: item.id, list: item.list })),
    ...plan.twins.map((item) => ({ id: item.id, list: item.list })),
    ...[...mirrors.entries()].map(([id, list]) => ({ id, list })),
  ];
  let done = 0;
  for (const group of wanted) {
    const { alive, unknown } = await liveOnly(group.list);
    unknownTotal += unknown;
    verified.set(group.id, alive);
    done += group.list.length;
    if (done % 40 === 0) console.log(`  verified ${done} urls (kept so far: ${[...verified.values()].reduce((sum, list) => sum + list.length, 0)})`);
  }
  console.log(`verified ${done} urls | unknown skipped: ${unknownTotal}`);

  const newGames = [];
  const twinsToAdd = [];
  const dropped = [];
  const notes = [];
  const builtByPlanId = new Map();
  for (const item of plan.games) {
    const alive = verified.get(item.id) ?? [];
    if (!alive.length) { dropped.push(`${item.id} | ${item.title} | no live link`); continue; }
    const built = { item, entry: buildEntry(item, alive), sources: fitIds(alive) };
    newGames.push(built);
    builtByPlanId.set(item.id, built.entry);
  }
  for (const item of plan.twins) {
    const alive = verified.get(item.id) ?? [];
    if (!alive.length) { dropped.push(`${item.id} | ${item.title} | no live link`); continue; }
    const plannedMatch = Boolean(item.match.list);
    const matchEntry = plannedMatch ? builtByPlanId.get(item.match.id) : item.match;
    if (plannedMatch && !matchEntry) {
      const built = { item, entry: buildEntry(item, alive), sources: fitIds(alive) };
      newGames.push(built);
      builtByPlanId.set(item.id, built.entry);
      notes.push(`${item.id} | ${item.title} | join target ${item.match.id} had no live link: kept as its own game`);
      continue;
    }
    twinsToAdd.push({ item, entry: buildTwinEntry(item, alive, matchEntry), sources: fitIds(alive), matchEntry, plannedMatch });
  }
  const mirrorAdditions = [...mirrors.entries()]
    .map(([id, list]) => ({ id, alive: verified.get(id) ?? [] }))
    .filter((group) => group.alive.length);

  // 2. Artwork of the new entries: only a 404/410 (certainly gone) leaves a url off.
  let artDropped = 0;
  await pool([...newGames, ...twinsToAdd], async (added) => {
    const art = added.entry.art ?? {};
    for (const key of ["cover", "hero", "logo"]) {
      const url = art[key];
      if (typeof url === "string" && /^https?:/i.test(url) && (await verifyGone(url))) {
        delete art[key];
        artDropped++;
      }
    }
  });
  if (artDropped) console.log(`artwork left off (404/410): ${artDropped}`);

  // 3. Mirror rows appended to the games that have them (existing rows untouched).
  const providerPatches = [];
  let rowsWritten = 0;
  for (const group of mirrorAdditions) {
    const existing = ourRows.get(group.id) ?? [];
    const have = new Set(existing.map((row) => norm(row.url)));
    const additions = fitIds(group.alive.filter((row) => !have.has(norm(row.url))), existing.map((row) => row.id));
    if (!additions.length) continue;
    const list = [...existing, ...additions];
    ourRows.set(group.id, list);
    writeFileSync(join(RELEASES, `${group.id}.json`), JSON.stringify(list));
    rowsWritten += additions.length;
    const game = byId.get(group.id);
    if (game && Array.isArray(game.providers) && game.providers.length) {
      providerPatches.push({
        id: group.id,
        tokens: [...new Set(additions.map((row) => providerToken(row.provider)))].filter((token) => !game.providers.includes(token)),
        direct: additions.some((row) => row.flow === "direct"),
      });
    }
  }

  // 4. New games and twin editions: release files, then their catalog lines.
  for (const added of [...newGames, ...twinsToAdd]) {
    writeFileSync(join(RELEASES, `${added.item.id}.json`), JSON.stringify(added.sources));
    ourRows.set(added.item.id, added.sources);
  }

  // 5. catalog.js in one pass: providers for mirrored games, work for the matched editions of a
  //    twin pair that had none, then the new lines in their blocks.
  let catText = readFileSync(CATALOG, "utf8");
  let patched = 0;
  for (const patch of providerPatches) {
    const result = patchProviders(catText, patch.id, patch.tokens, patch.direct);
    catText = result.text;
    if (result.patched) patched++;
  }
  let worksGiven = 0;
  const usedWork = new Set(entries.map((game) => game.work).filter((work) => typeof work === "number"));
  let nextWork = Math.max(0, ...usedWork) + 1;
  for (const added of twinsToAdd) {
    if (typeof added.entry.work === "number") continue;
    if (added.plannedMatch) {
      const work = nextWork++;
      added.entry.work = work;
      added.matchEntry.work = work;
      worksGiven++;
      continue;
    }
    const result = giveWork(catText, added.item.match.id, nextWork);
    if (result.existing != null) {
      added.entry.work = result.existing;
      worksGiven++;
    } else if (result.patched) {
      catText = result.text;
      added.entry.work = nextWork;
      worksGiven++;
      nextWork++;
    }
  }
  const gamesWritten = newGames.map((added) => added.entry);
  const twinsWritten = twinsToAdd.map((added) => added.entry);
  if (gamesWritten.length) catText = appendEntries(catText, "games", gamesWritten);
  if (twinsWritten.length) catText = appendEntries(catText, "twins", twinsWritten);
  writeFileSync(CATALOG, catText);

  report.applied = true;
  report.dropped = dropped;
  report.notes = notes;
  report.result = {
    newGames: newGames.length, twins: twinsWritten.length, mirrorRows: rowsWritten,
    mirrorGames: mirrorAdditions.length, providerPatches: patched, workAssigned: worksGiven,
    artDropped, verifiedUnknown: unknownTotal,
  };
  writeFileSync(REPORT, JSON.stringify(report, null, 1));
  console.log(`Applied: ${JSON.stringify(report.result)}`);
  if (dropped.length) console.log(`Dropped without live links:\n${dropped.join("\n")}`);
  console.log(`Report: ${REPORT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
