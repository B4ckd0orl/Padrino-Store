#!/usr/bin/env node
// Imports games, release links and pages from an external source checkout: a directory with the
// same data layout this app keeps (app/data/catalog.js, app/data/releases/, app/data/pages/).
//
//   node tools/mirror-import.mjs --source <dir>            # dry run: report what would change
//   node tools/mirror-import.mjs --source <dir> --apply    # verify every candidate link, then write
//
// What one run does (every section is additive; nothing the repo already has is removed):
//   1. New titles: source ids we lack, matched by product instead of by exact id. A title we
//      already list under another id takes its rows into that game; a title here on the other
//      platform enters as a twin edition of it; a title we don't have enters as a game. Ids whose
//      links are all dead, or that carry no title to match by, are skipped and reported.
//   2. Mirror links: source urls absent from our release files, added to the games that have them.
//      Rows are imported exactly as the source stores them - provider, flow, format, sizes,
//      labels and record untouched - only a row id that would repeat inside one file is
//      regenerated. Rows the source marks unavailable are never imported.
//   3. Format corrections: a row we store as "binary" whose url the source knows as an image
//      format (exfat/ffpfsc/ffpfs/ffpkg) gets that format, so the download flow treats it as an
//      image. Rows whose path or label already resolve a format, or whose label claims a
//      package, stay.
//   4. Pages: a game with an empty or missing page takes the source's page, and a new game gets
//      its source page. A paragraph longer than the engine's text node is split at sentence
//      boundaries; a summary longer than the node is left off.
//   5. Covers: a new entry's cover/hero/logo that answers 404/410 (certainly gone) is left off.
//      A wall answer or a timeout keeps it: those say nothing about the image in a browser.
//
// Every written link is verified first with --apply (HEAD for normal hosts, archive.org's
// metadata for its items); a url that does not answer 200/206 is not imported.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const RELEASES = join(ROOT, "app", "data", "releases");
const CATALOG = join(ROOT, "app", "data", "catalog.js");
const PAGES = join(ROOT, "app", "data", "pages");
const REPORT = join(tmpdir(), "mirror-import-report.json");

const args = process.argv.slice(2);
const SOURCE = args.includes("--source") ? args[args.indexOf("--source") + 1] : null;
const APPLY = args.includes("--apply");
if (!SOURCE || !existsSync(join(SOURCE, "app", "data", "catalog.js"))) {
  console.error("usage: node tools/mirror-import.mjs --source <dir with app/data> [--apply]");
  process.exit(1);
}

// The date a game imported today joins "recently added" with: the local date (toISOString
// would name tomorrow's date whenever the clock is behind UTC).
const ADDED = new Date().toLocaleDateString("sv-SE");
const DEAD_COLLECTION = "ps4-fpkg-collection"; // known dead collection: never imported
const AGENT = "PadrinoStore-MirrorImport/1.0";

// --- our data ---

const { games: ourGames, twins: ourTwins } = await import(new URL("../app/data/catalog.js", import.meta.url));
const entries = [...ourGames, ...ourTwins];
const byId = new Map(entries.map((game) => [String(game.id).toUpperCase(), game]));
const normTitle = (text) =>
  String(text ?? "").toLowerCase().replace(/[^\x20-\x7e]/g, " ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(ps4|ps5)\b/g, " ").replace(/\s+/g, " ").trim();
// "same product" for two normalized titles: equal, or one of them adds only edition words
// (remastered, deluxe, ...). A number added is another product ("PaRappa" vs "PaRappa 2",
// "NASCAR 21"), and so is any other extra word ("Green Hell" vs "Green Hell VR"): those enter
// as their own games instead of joining the similar one.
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

// The filter's provider tokens are short names ("filekeeper", "rootz.so"): the display provider
// of a row drops its generic suffix so one host is one option in the provider filter.
const providerToken = (provider) => String(provider).toLowerCase().replace(/\.(com|to|net|co)$/, "");
const platformOf = (id) => (String(id).toUpperCase().startsWith("CUSA") ? "ps4" : "ps5");

// --- source ---

// The source catalog is a module (it imports artwork and exports its arrays): its text is read,
// the module plumbing is dropped, and the arrays come out of the result.
function loadSourceEntries(dir) {
  const text = readFileSync(join(dir, "app", "data", "catalog.js"), "utf8");
  const imported = [...text.matchAll(/^import\s+(\w+)\s+from\s[^;]*;?$/gm)].map((match) => match[1]);
  const body = text.replace(/^import\s.*$/gm, "").replace(/export\s*\{[^}]*\}\s*;?/g, "");
  const shim = imported.map((name) => `const ${name} = "";`).join("\n");
  const load = new Function(
    `${shim}\n${body}\nreturn { games: typeof games === "undefined" ? [] : games, twins: typeof twins === "undefined" ? [] : twins };`
  );
  const { games, twins } = load();
  if (!Array.isArray(games) || !Array.isArray(twins)) throw new Error("source catalog: games/twins arrays not found");
  return [...games, ...twins];
}

const metaByTitleId = new Map(); // id -> the source entry: title and every field new entries are built from
for (const entry of loadSourceEntries(SOURCE)) {
  const id = String(entry?.id ?? "").toUpperCase();
  if (/^[A-Z]{4}\d{5}$/.test(id) && !metaByTitleId.has(id)) metaByTitleId.set(id, entry);
}

// Source release rows, grouped by the id their file is named for. Rows the source marks
// unavailable, rows of the known dead collection and urls we already list never become
// candidates; the format knowledge of every row is kept either way (step 3).
const IMAGE_FORMATS = new Set(["exfat", "ffpfsc", "ffpfs", "ffpkg"]);
const imageFormatByUrl = new Map();
const rowsById = new Map();
let skippedDup = 0, skippedDead = 0, skippedUnavailable = 0;
const sourceReleaseDir = join(SOURCE, "app", "data", "releases");
for (const name of readdirSync(sourceReleaseDir).filter((file) => file.endsWith(".json"))) {
  const id = name.slice(0, -5).toUpperCase();
  let list;
  try { list = JSON.parse(readFileSync(join(sourceReleaseDir, name), "utf8")); } catch { continue; }
  if (!Array.isArray(list)) continue;
  const perUrl = new Map();
  for (const row of list) {
    if (!row || typeof row.url !== "string" || !/^https?:\/\//i.test(row.url)) continue;
    const format = String(row.format ?? "").toLowerCase();
    if (IMAGE_FORMATS.has(format) && !imageFormatByUrl.has(norm(row.url))) imageFormatByUrl.set(norm(row.url), format);
    if (row.unavailableReason) { skippedUnavailable++; continue; }
    if (row.url.includes(DEAD_COLLECTION)) { skippedDead++; continue; }
    if (ourUrls.has(norm(row.url))) { skippedDup++; continue; }
    if (!perUrl.has(norm(row.url))) perUrl.set(norm(row.url), row);
  }
  if (perUrl.size) rowsById.set(id, perUrl);
}

// --- candidate ids: new titles, twins, redirects ---

const missing = [...rowsById.keys()].filter((id) => !byId.has(id) && !ourFiles.has(`${id}.json`));
const pickTarget = (list, key) =>
  [...list].sort((a, b) =>
    Number(normTitle(b.title) === key) - Number(normTitle(a.title) === key) ||
    entries.indexOf(a) - entries.indexOf(b) ||
    Number(typeof b.work === "number") - Number(typeof a.work === "number"))[0];
const plan = { games: [], twins: [], redirects: [] };
const noMeta = []; // ids with links but no source entry: no title to match by, never a card of their own
const redirectInto = new Map(); // source id -> the game whose rows take its links
const planned = []; // the new games chosen so far, joinable by ids that arrive later
for (const id of missing.sort()) {
  const list = [...rowsById.get(id).values()];
  const meta = metaByTitleId.get(id);
  if (!meta) { noMeta.push(id); continue; }
  const title = meta.title ?? id;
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
    plan.redirects.push({ id, title, into: target.id, rows: list.length, why: `source duplicate of ${target.id}` });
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

// The source's format per url, for the binary -> image correction.
const FMT_RE = /^(?:ffpfsc|ffpfs|ffpkg|exfat|pkg|fpkg|lz4|zip|rar|7z|tar|tgz)$/i;
const pathFormat = (value) => {
  let path;
  try { path = new URL(value).pathname; } catch { return null; }
  const parts = path.split("/").filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index--) {
    let name = parts[index];
    try { name = decodeURIComponent(name); } catch { /* keep raw */ }
    const ext = /\.([a-z0-9]{1,10})$/i.exec(name)?.[1];
    if (ext && FMT_RE.test(ext)) return ext.toLowerCase();
  }
  return null;
};
const labelFormat = (label) => {
  const text = String(label ?? "");
  const exotic = /\b(ffpfs|ffpkg|exfat|lz4)\b/i.exec(text);
  if (exotic) return exotic[1].toLowerCase();
  return /\.(zip|rar|7z|pkg|tar|tgg|tgz)\b/i.exec(text)?.[1]?.toLowerCase() ?? null;
};
const relabels = []; // {id, url, to, row}: row is the exact object to rewrite — a file can hold
// the same url twice, so looking the row up by url later would mutate the other copy instead.
for (const [id, list] of ourRows) {
  for (const row of list) {
    if (String(row?.format ?? "").toLowerCase() !== "binary" || !row.url) continue;
    if (pathFormat(row.url) || labelFormat(row.label)) continue;
    if (/\bf?pkg\b/i.test(row.label ?? "")) continue;
    const to = imageFormatByUrl.get(norm(row.url));
    if (to) relabels.push({ id, url: row.url, to, row });
  }
}

// --- pages ---

const pagePath = (id) => join(PAGES, `${encodeURIComponent(id)}.json`);
const pageHasContent = (page) =>
  Boolean(page && ((Array.isArray(page.about) && page.about.some((text) => text?.trim())) ||
    (Array.isArray(page.shots) && page.shots.length) || String(page.summary ?? "").trim()));
// One node per paragraph: the engine takes a text whole up to 255 bytes, so a long description
// is split at sentence boundaries into paragraphs that fit.
function paragraphs(description) {
  const out = [];
  for (const sentence of String(description).split(/(?<=[.!?])\s+/)) {
    const words = sentence.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (Buffer.byteLength(next, "utf8") > 240) {
        if (current) out.push(current);
        current = word;
      } else current = next;
    }
    if (current) out.push(current);
  }
  return out.filter((text) => text.trim());
}
function sourcePage(id) {
  try {
    const page = JSON.parse(readFileSync(join(SOURCE, "app", "data", "pages", `${encodeURIComponent(id)}.json`), "utf8"));
    if (!page || !Array.isArray(page.about) || !Array.isArray(page.shots)) return null;
    return page;
  } catch { return null; }
}
// The source's page in this app's shape: paragraphs that fit the engine's text node, the shots
// as they are, and a summary only when it fits (a whole text longer than the node is dropped).
function cleanPage(page) {
  const about = page.about.filter((text) => typeof text === "string" && text.trim()).flatMap((text) => paragraphs(text));
  const shots = page.shots.filter((shot) => shot && typeof shot.url === "string");
  const summary = typeof page.summary === "string" && Buffer.byteLength(page.summary, "utf8") <= 240 ? page.summary : "";
  return { about, shots, summary };
}
const pagePlan = [];
for (const game of entries) {
  let current = null;
  try { current = JSON.parse(readFileSync(pagePath(game.id), "utf8")); } catch { current = null; }
  if (pageHasContent(current)) continue;
  const source = sourcePage(game.id);
  if (!source || !pageHasContent(source)) continue;
  pagePlan.push({ id: game.id, value: cleanPage(source) });
}

// --- verification ---

const archiveTarget = (url) => {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    if (parts[0] !== "download" || parts.length < 3) return null;
    return { item: decodeURIComponent(parts[1]), file: decodeURIComponent(parts.slice(2).join("/")) };
  } catch { return null; }
};

// link-vault.org answers 403 to any automated request (HEAD or ranged GET) while its links open
// fine in a browser: a 403 from that host counts as alive instead of dropping every vault row.
const isLinkVault = (url) => {
  try { return new URL(url).hostname === "link-vault.org"; } catch { return false; }
};

async function verifyOnce(url) {
  const target = archiveTarget(url);
  if (target) {
    try {
      const response = await fetch(`https://archive.org/metadata/${encodeURIComponent(target.item)}`, {
        headers: { "User-Agent": AGENT },
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 404) return false;
      if (response.status === 429 || response.status === 503) return "retry"; // rate limited: ask once more
      if (!response.ok) return null; // unknown: rate limited or transient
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
    if (response.status === 429 || response.status === 503) return "retry"; // rate limited: ask once more
    if (response.status === 405) { // some hosts reject HEAD: ask for the first bytes instead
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

// A rate-limited host gets one retry after a short pause before the verdict is settled.
async function verify(url) {
  let verdict = await verifyOnce(url);
  if (verdict === "retry") {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    verdict = await verifyOnce(url);
  }
  return verdict === "retry" ? null : verdict;
}

// Artwork is judged by a stricter rule than links: only 404/410 (certainly gone) drops it. A
// wall answer or a timeout keeps the url, because those say nothing about a browser's request.
async function verifyGone(url) {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": AGENT },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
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

// Only urls that answer 200/206 (or link-vault's 403, which its bot protection gives every
// automated request) are imported: a dead one is dropped, an unknown one (timeout, rate limit
// after its retry) is skipped too and counted in the report, so a title never enters with a link
// that cannot open.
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
  // A mutate that returns null means "nothing to change": the line stays as it is. (Writing it
  // anyway would splice the literal text "null" over the entry.)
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
// A line that already carries one reports it (existing) so the twin can join that group instead.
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

// Artwork with nothing in it drops out: an empty string is what a stripped artwork import
// leaves behind, and the gray title card beats a broken image.
function cleanArt(art) {
  if (!art || typeof art !== "object" || Array.isArray(art)) return {};
  const out = {};
  for (const [key, value] of Object.entries(art)) {
    if (value == null) continue;
    if (typeof value === "string") { if (value.trim()) out[key] = value; continue; }
    if (Array.isArray(value)) { const list = value.filter((item) => typeof item === "string" && item.trim()); if (list.length) out[key] = list; continue; }
    out[key] = value;
  }
  return out;
}

// A new entry is the source's own entry, verbatim, with the fields that belong to this catalog
// replaced: today's date, this import's marker, and no work group (group numbers belong to this
// catalog; a twin pair gets one fresh number below, a lone game needs none). Providers and the
// direct flag come from the links that survived verification, so an entry never lists a source
// whose row did not make it in.
function buildEntry(item, aliveRows) {
  const meta = metaByTitleId.get(item.id) ?? {};
  const entry = { ...meta };
  delete entry.work;
  entry.id = item.id;
  entry.title = String(meta.title ?? item.title ?? item.id);
  entry.platform = platformOf(item.id);
  entry.providers = [...new Set(aliveRows.map((row) => providerToken(row.provider)))].sort();
  entry.direct = aliveRows.some((row) => row.flow === "direct");
  entry.added = ADDED;
  entry.source = "mirror-import";
  entry.releaseDate = String(meta.releaseDate ?? "").slice(0, 10);
  entry.developer = String(meta.developer ?? "");
  entry.publisher = String(meta.publisher ?? "");
  entry.genres = Array.isArray(meta.genres) ? meta.genres.filter((genre) => typeof genre === "string" && genre.trim()) : [];
  entry.features = Array.isArray(meta.features) ? meta.features.filter((feature) => typeof feature === "string" && feature.trim()) : [];
  entry.recommendations = Number.isFinite(meta.recommendations) ? meta.recommendations : 0;
  entry.art = cleanArt(meta.art);
  if (Number.isFinite(meta.year)) entry.year = meta.year; else delete entry.year;
  if (Number.isFinite(meta.sizeGb)) entry.sizeGb = meta.sizeGb; else delete entry.sizeGb;
  if (entry.vr !== undefined && !Array.isArray(entry.vr)) delete entry.vr;
  if (entry.contentKind !== undefined && typeof entry.contentKind !== "string") delete entry.contentKind;
  if (entry.metacritic !== undefined && typeof entry.metacritic !== "number") delete entry.metacritic;
  return entry;
}

// A row id is this file's own key (the download queue keys on game id + row id): two source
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
  console.log(`mirror-import: ${APPLY ? "APPLY" : "dry-run"} | source: ${SOURCE}`);
  console.log(`source: ${metaByTitleId.size} catalog entries | ${rowsById.size} ids with candidate rows`);
  console.log(`plan: ${plan.games.length} new games, ${plan.twins.length} twin editions, ${plan.redirects.length} ids whose rows join another game, ${mirrors.size} games with mirror rows (${mirrorRows} rows), ${relabels.length} format corrections, ${pagePlan.length} page texts`);
  if (skippedDup || skippedDead || skippedUnavailable || noMeta.length) {
    console.log(`skipped: ${skippedDup} urls already listed, ${skippedDead} dead collection, ${skippedUnavailable} unavailable rows, ${noMeta.length} ids without a source entry`);
  }

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    source: SOURCE,
    counts: {
      sourceEntries: metaByTitleId.size, sourceIdsWithRows: rowsById.size,
      newGames: plan.games.length, twins: plan.twins.length, redirects: plan.redirects.length,
      mirrorGames: mirrors.size, mirrorRows, relabels: relabels.length, pages: pagePlan.length,
      skippedDuplicates: skippedDup, skippedDeadCollection: skippedDead,
      skippedUnavailable, noMeta: noMeta.length,
    },
    newGames: plan.games.map((item) => ({ id: item.id, title: item.title, rows: item.list.length })),
    twins: plan.twins.map((item) => ({ id: item.id, title: item.title, like: item.match.id, platform: platformOf(item.id), rows: item.list.length })),
    redirects: plan.redirects,
    noMeta,
    pages: pagePlan.map((page) => `${page.id}`),
    mirrors: [...mirrors.entries()].map(([id, list]) => ({ id, rows: list.map((row) => `${row.url} | ${row.label ?? ""}`) })),
    // The exact catalog lines the run would append, so a dry run shows what is written, not
    // only how much: the first new games and twins, built from their candidate rows.
    preview: [...plan.games.slice(0, 3), ...plan.twins.slice(0, 2)].map((item) =>
      buildEntry(item, item.list)),
    applied: false,
  };

  if (!APPLY) {
    writeFileSync(REPORT, JSON.stringify(report, null, 1));
    console.log(`Dry run. Report: ${REPORT}`);
    return;
  }

  // 1. Every candidate link is verified before anything is written.
  const verified = new Map(); // id -> alive rows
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
  const builtByPlanId = new Map(); // a planned game's entry: a later twin may join it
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
    const plannedMatch = Boolean(item.match.list); // a planned game carries its source rows; our entries never do
    const matchEntry = plannedMatch ? builtByPlanId.get(item.match.id) : item.match;
    if (plannedMatch && !matchEntry) {
      // The game it was to join kept no live link either: this id's own links stand as their own
      // game, so a working id is not lost to a dead twin target.
      const built = { item, entry: buildEntry(item, alive), sources: fitIds(alive) };
      newGames.push(built);
      builtByPlanId.set(item.id, built.entry);
      notes.push(`${item.id} | ${item.title} | join target ${item.match.id} had no live link: kept as its own game`);
      continue;
    }
    twinsToAdd.push({ item, entry: buildEntry(item, alive), sources: fitIds(alive), matchEntry, plannedMatch });
  }
  const mirrorAdditions = [...mirrors.entries()]
    .map(([id, list]) => ({ id, alive: verified.get(id) ?? [] }))
    .filter((group) => group.alive.length);

  // 2. Artwork of the new entries: only a 404/410 (certainly gone) leaves a url off.
  let artDropped = 0;
  const artTargets = [...newGames, ...twinsToAdd];
  await pool(artTargets, async (added) => {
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

  // 3. Format corrections first: they rewrite the rows as they are now. The file extension follows
  //    the format (the releases validator checks extension === format), so ".binary" becomes the
  //    image extension the source knows the url by.
  const touchedRelabel = new Set();
  for (const relabel of relabels) {
    const list = ourRows.get(relabel.id);
    // The row object itself, never a lookup by url: the same url twice in one file would make a
    // search rewrite the other copy (once already correct, so nothing at all would change).
    const row = relabel.row;
    if (!list || !list.includes(row)) continue;
    row.format = relabel.to;
    const name = String(row.filename ?? "");
    const lower = name.toLowerCase();
    if (lower.endsWith(".binary")) row.filename = `${name.slice(0, -7)}.${relabel.to}`;
    else if (lower === "binary") row.filename = `${relabel.id}.${relabel.to}`;
    else if (name && !lower.endsWith(`.${relabel.to}`)) {
      const dot = name.lastIndexOf(".");
      row.filename = `${dot > 0 ? name.slice(0, dot) : name}.${relabel.to}`;
    }
    touchedRelabel.add(relabel.id);
  }
  for (const id of touchedRelabel) writeFileSync(join(RELEASES, `${id}.json`), JSON.stringify(ourRows.get(id)));

  // 4. Mirror rows appended to the games that have them (existing rows untouched).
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
    // The provider filter walks an entry's providers: only an entry that keeps one lists gains
    // one (an entry with none is the pattern whose sources are its release file alone).
    const game = byId.get(group.id);
    if (game && Array.isArray(game.providers) && game.providers.length) {
      providerPatches.push({
        id: group.id,
        tokens: [...new Set(additions.map((row) => providerToken(row.provider)))].filter((token) => !game.providers.includes(token)),
        direct: additions.some((row) => row.flow === "direct"),
      });
    }
  }

  // 5. New games and twin editions: release files, then their catalog lines.
  for (const added of [...newGames, ...twinsToAdd]) {
    writeFileSync(join(RELEASES, `${added.item.id}.json`), JSON.stringify(added.sources));
    ourRows.set(added.item.id, added.sources);
  }

  // 6. Page texts for pages with nothing in them: the existing games the source describes, then
  //    the games this run adds.
  let pagesWritten = 0;
  for (const page of pagePlan) {
    const path = pagePath(page.id);
    let current = null;
    try { current = JSON.parse(readFileSync(path, "utf8")); } catch { current = null; }
    if (pageHasContent(current)) continue;
    writeFileSync(path, JSON.stringify(page.value));
    pagesWritten++;
  }
  for (const added of [...newGames, ...twinsToAdd]) {
    const path = pagePath(added.item.id);
    let current = null;
    try { current = JSON.parse(readFileSync(path, "utf8")); } catch { current = null; }
    if (pageHasContent(current)) continue;
    const source = sourcePage(added.item.id);
    if (!source || !pageHasContent(source)) continue;
    writeFileSync(path, JSON.stringify(cleanPage(source)));
    pagesWritten++;
  }

  // 7. catalog.js in one pass: providers for mirrored games, work for the matched editions of a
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
      // Both lines are appended in this run: the pair takes one fresh group number in memory,
      // no line to patch (the target line does not exist in the file yet).
      const work = nextWork++;
      added.entry.work = work;
      added.matchEntry.work = work;
      worksGiven++;
      continue;
    }
    const result = giveWork(catText, added.item.match.id, nextWork);
    if (result.existing != null) {
      // The matched line already carries a group number: the twin joins it (a fresh one would
      // leave the pair ungrouped).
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
    relabelFiles: touchedRelabel.size, pages: pagesWritten, artDropped, verifiedUnknown: unknownTotal,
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
