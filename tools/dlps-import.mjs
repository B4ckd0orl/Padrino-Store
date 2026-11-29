#!/usr/bin/env node
// Imports download links for games whose release files carry no live source, from
// dlpsgame.com - the listing our oldest "source: dlpsgame" rows came from. The site
// publishes one page per game with a base64 download block per release: that block
// holds direct host links (AkiraBox, 1fichier, Filecrypt, VikingFile, MediaFire ...)
// and downloadgameps3.net /archives/ pages that only the console's browser opens.
//
// Usage:
//   node tools/dlps-import.mjs --scan [--limit N]   # search dlpsgame for each target (slow, resumable)
//   node tools/dlps-import.mjs --report             # print what the scan found
//   node tools/dlps-import.mjs --apply --dry        # verify candidates, report what would change
//   node tools/dlps-import.mjs --apply              # verify candidates, then write the data files
//
// Targets: release files whose every entry is marked unavailable (or that hold no
// entry at all). Nothing already in the data is removed: a candidate rewrites the
// first dead entry it finds, or becomes a new entry when there is none.
//
// Every candidate is probed over HTTP before it is written. Hosts a plain request
// cannot check (1fichier, Filecrypt, VikingFile, downloadgameps3 ...) are imported
// with requiresBrowser, the way the store's existing dlpsgame rows behave.
// The catalog's "providers" list gains each host that becomes live.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const RELEASES_DIR = join(ROOT, "app", "data", "releases");
const CATALOG = join(ROOT, "app", "data", "catalog.js");
const CACHE_PATH = join(tmpdir(), "dlps-cache.json");
const SITE = "https://dlpsgame.com";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const SCAN = has("--scan");
const APPLY = has("--apply");
const DRY = has("--dry");
const REPORT = has("--report");
const limitIdx = args.indexOf("--limit");
const LIMIT = limitIdx >= 0 && args[limitIdx + 1] ? parseInt(args[limitIdx + 1], 10) : Infinity;

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Hosts a plain HTTP request cannot check (same list tools/check-links.mjs skips);
// they are imported with requiresBrowser instead of a probe.
const BROWSER_ONLY = /(^|\.)((?:www\.)?(?:1fichier\.com|filecrypt\.cc|vikingfile\.com|vik1ngfile\.site|downloadgameps3\.(?:net|com)|buzzheavier\.com|link-vault\.org|fileditchfiles\.st|theditch\.st|qiwi\.gg))$/i;

// Names the catalog already uses for hosts (app/state/catalog.js HOST_NAMES).
const HOST_NAMES = {
  "vikingfile.com": "VikingFile", "vik1ngfile.site": "VikingFile",
  "mediafire.com": "MediaFire", "akirabox.com": "AkiraBox", "akirabox.to": "AkiraBox",
  "datanodes.co": "DataNodes", "datanodes.to": "DataNodes",
  "datavaults.co": "DataVaults", "filekeeper.net": "FileKeeper",
  "gofile.io": "Gofile", "rootz.so": "Rootz", "filecrypt.cc": "Filecrypt",
  "1fichier.com": "1fichier", "fileditchfiles.st": "FileDitch", "theditch.st": "FileDitch",
  "buzzheavier.com": "Buzzheavier", "archive.org": "Archive.org",
  "downloadgameps3.net": "DLPSGame", "downloadgameps3.com": "DLPSGame",
  "mega.nz": "Mega", "link-vault.org": "LinkVault"
};

const providerName = (host) => HOST_NAMES[host.replace(/^www\./, "").toLowerCase()] ?? host.replace(/^www\./, "");
const providerToken = (host) => host.replace(/^www\./, "").toLowerCase().replace(/\.(com|to|net|co)$/, "");
const hostOf = (url) => { try { return new URL(url).host.toLowerCase(); } catch { return ""; } };

const decodeEntities = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
  if (name[0] === "#") {
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
  }
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™" };
  return named[name] ?? (name.length === 1 && name[0] === "e" ? whole : named[name.toLowerCase()] ?? whole);
});
const stripTags = (text) => decodeEntities(String(text).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

// One search page: the list of games as <h2 class="post-title entry-title"><a href=...>.
function searchList(html) {
  const out = [];
  const re = /<h2[^>]*class=["'][^"']*post-title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/g;
  for (let m; (m = re.exec(html)); ) {
    const href = /href=["']([^"']+)["']/.exec(m[1]);
    if (!href) continue;
    const title = stripTags(m[1]);
    if (title && href[1].startsWith("http")) out.push({ url: href[1], title });
  }
  return out;
}

const TITLE_ID = /\b([A-Z]{4}\d{5})\b/;
const ARCHIVE_PAGE = /^https?:\/\/(?:www\.)?downloadgameps3\.(?:net|com)\/archives\/\d+/i;
const GUIDE = /downloadgameps3\.(?:net|com)\/guide-/i;

function decodeBase64(text) {
  try { return Buffer.from(String(text), "base64").toString("utf8"); } catch { return ""; }
}

// One download block: its payload (the paragraphs inside the spoiler) and the heading
// above it. A link is a downloadgameps3 /archives/ page or a host's own address; the
// guides and the "Tested with" lines are left out.
function parseRelease(payload, heading) {
  const html = decodeBase64(payload);
  const paragraphs = (html.match(/<p>[\s\S]*?<\/p>/g) ?? []).map((p) => ({
    text: stripTags(p),
    links: [...p.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ url: decodeEntities(m[1]), label: stripTags(m[2]) }))
  }));
  const links = [];
  for (const { text, links: found } of paragraphs) {
    const colon = text.indexOf(":");
    const group = colon > 0 ? text.slice(0, colon).trim() : null;
    for (const { url, label } of found) {
      if (!/^https?:\/\//i.test(url) || GUIDE.test(url)) continue;
      if (/^Tested with/i.test(text)) continue;
      if (links.some((l) => l.url === url && l.group === group)) continue;
      links.push({ label, url, group, site: ARCHIVE_PAGE.test(url) });
    }
  }
  const find = (pattern) => paragraphs.map(({ text }) => pattern.exec(text)?.[1]?.trim()).find(Boolean) ?? null;
  const headingText = stripTags(heading ?? "");
  const id = TITLE_ID.exec(headingText)?.[1] ?? TITLE_ID.exec(paragraphs.map(({ text }) => text).join(" "))?.[1] ?? null;
  const region = find(/^REGION:\s*(.+)$/i) ?? (id ? find(new RegExp(`^${id}\\s*[–-]\\s*(.+)$`)) : null);
  const gameLine = paragraphs.find(({ text }) => /^Game\b/i.test(text))?.text ?? paragraphs.find(({ text }) => /\(v[\d.]+\)/i.test(text))?.text ?? "";
  return {
    id,
    region,
    version: /\((v?[\d.]+(?:\/[^)]*)?)\)/i.exec(gameLine)?.[1] ?? null,
    size: find(/^SIZE:\s*(.+)$/i),
    password: find(/^Password:\s*(.+)$/i),
    links
  };
}

function headingBefore(html, index) {
  const before = stripTags(html.slice(Math.max(0, index - 1500), index).replace(/<script[\s\S]*?<\/script>/g, " "));
  const matches = [...before.matchAll(/[A-Z]{4}\d{5}\s*[–-][^\n]*?(?=\s*Link Download|$)/g)];
  return matches.length ? matches[matches.length - 1][0].trim() : "";
}

// A game's page: every download block, in page order.
function parseGame(html) {
  return [...html.matchAll(/data-payload="([^"]+)"/g)].map((m) => parseRelease(m[1], headingBefore(html, m.index)));
}

const normalize = (title) => String(title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[®™]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 25000);
    try {
      const r = await fetch(url, { signal: c.signal, headers: { "User-Agent": UA } });
      clearTimeout(t);
      if (r.status === 429) { await sleep(8000 * (i + 1)); continue; }
      return { status: r.status, html: r.ok ? await r.text() : "" };
    } catch {
      clearTimeout(t);
      await sleep(3000);
    }
  }
  return { status: 0, html: "" };
}

// Probe a link the way tools/check-links.mjs does: any answer below 400 is alive.
async function probe(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch(url, { signal: c.signal, headers: { "User-Agent": UA }, redirect: "follow" });
    clearTimeout(t);
    return r.status;
  } catch {
    clearTimeout(t);
    return 0;
  }
}

function loadCache() {
  try { return JSON.parse(readFileSync(CACHE_PATH, "utf8")); } catch { return {}; }
}

// Release files worth a search: every entry dead, or no entry at all.
function targets() {
  const out = [];
  for (const file of readdirSync(RELEASES_DIR).sort()) {
    if (!file.endsWith(".json")) continue;
    let data;
    try { data = JSON.parse(readFileSync(join(RELEASES_DIR, file), "utf8")); } catch { continue; }
    const entries = Array.isArray(data) ? data : [];
    if (entries.length === 0 || entries.every((e) => e.unavailableReason && e.url)) {
      out.push({ file, id: file.replace(/\.json$/, ""), entries, allDead: entries.length > 0 });
    }
  }
  return out;
}

// Find the game's own page: the id search first (the site indexes title ids in the
// body), then the title with a normalized comparison - the ® and the accents that
// break a plain contains() are what made earlier probes miss real pages.
async function findPage(id, title) {
  const queries = [id, String(title || "").slice(0, 60)];
  const seen = new Set();
  for (const q of queries) {
    if (!q) continue;
    const { status, html } = await get(`${SITE}/?s=${encodeURIComponent(q).replace(/%20/g, "+")}`);
    await sleep(2500);
    if (!html) continue;
    const list = searchList(html);
    if (!list.length) continue;
    const wanted = normalize(title);
    const ranked = list
      .map((g, i) => ({ ...g, i, hit: g.url.toLowerCase().includes(id.toLowerCase()) || (wanted && normalize(g.title) === wanted) ? 2 : normalize(g.title).includes(wanted.slice(0, 25)) ? 1 : 0 }))
      .sort((a, b) => b.hit - a.hit || a.i - b.i);
    for (const cand of ranked.slice(0, 3)) {
      if (seen.has(cand.url)) continue;
      seen.add(cand.url);
      const page = await get(cand.url);
      await sleep(2500);
      if (!page.html) continue;
      const blocks = parseGame(page.html);
      const mine = blocks.filter((b) => b.id === id);
      // A page whose blocks name our id is the right one; a single-block page with a
      // mismatched id is usually another region of the same game - kept only when the
      // search itself was the id.
      if (mine.length || (q === id && blocks.length === 1 && blocks[0].links.length)) {
        return { url: cand.url, blocks: mine.length ? mine : blocks, matched: mine.length > 0 };
      }
      if (mine.length === 0 && ranked.length === 1 && list.length === 1) continue;
    }
  }
  return null;
}

async function scan() {
  const cache = loadCache();
  const list = targets();
  console.log(`Targets: ${list.length} release files with no live source (${list.filter((t) => t.allDead).length} fully dead, ${list.filter((t) => !t.allDead).length} empty)`);
  let done = 0, found = 0;
  for (const t of list) {
    if (cache[t.id]) { done++; continue; }
    if (done >= LIMIT) break;
    const game = await findPage(t.id, catalogTitle(t.id));
    const links = [];
    if (game) {
      const seen = new Set();
      for (const block of game.blocks) {
        for (const l of block.links) {
          if (seen.has(l.url)) continue;
          seen.add(l.url);
          const host = hostOf(l.url);
          if (!host) continue;
          links.push({
            url: l.url,
            host,
            provider: providerName(host),
            token: providerToken(host),
            label: [block.region, l.group].filter(Boolean).join(" "),
            version: block.version ?? "",
            browserOnly: BROWSER_ONLY.test(host)
          });
        }
      }
      if (links.length) found++;
    }
    cache[t.id] = { page: game?.url ?? null, links, at: new Date().toISOString() };
    done++;
    console.log(`${links.length ? "OK " : "-- "} ${t.id} | ${catalogTitle(t.id).slice(0, 46)} | ${links.length} link(s)${game ? " | " + game.url.slice(0, 60) : ""} [${done}/${list.length}]`);
    writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 1));
    await sleep(1500);
  }
  writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 1));
  console.log(`\nScanned ${done} games, ${found} with links. Cache: ${CACHE_PATH}`);
}

let catalogTitles = null;
function catalogTitle(id) {
  if (!catalogTitles) {
    catalogTitles = new Map();
    const text = readFileSync(CATALOG, "utf8");
    for (const m of text.matchAll(/\{ "id": "([A-Z]{4}\d{5})", "title": "([^"]+)"/g)) catalogTitles.set(m[1], m[2]);
  }
  return catalogTitles.get(id) ?? id;
}

// Pick what to import for one game: probed-alive links first (two at most, preferring
// the base game over updates/DLC and two different hosts over two of one), then
// browser-only pages when nothing alive was found (the store's own dlpsgame rows are
// all requiresBrowser, so this stays the proven behaviour). The index's own pages
// (guides on dlpsgame.com) are never download links.
const BASE_RE = /\b(update|dlc|fix|patch|back\s?port|bonus|demo|soundtrack|mod)\b/i;
const isBase = (l) => !BASE_RE.test(l.label ?? "");
// qiwi.gg and the bit.ly shorteners are outside every host list the console browser
// knows (FILE_HOSTS/SOURCE_HOSTS in state/browser-links.js): a link there is opened
// and never recognised as the file, so it is not worth a slot.
const usable = (l) => !/(^|\.)dlpsgame\.com$/i.test(l.host)
  && !/\/guide-/i.test(l.url)
  && !/(^|\.)qiwi\.gg$|^bit\.ly$|^t\.co$|^tinyurl\.com$|^urlvanish\.com$/i.test(l.host);

function pickTwo(list) {
  const chosen = [];
  const usedHosts = new Set();
  for (const pass of [0, 1]) {
    for (const l of list) {
      if (chosen.length >= 2) return chosen;
      if (chosen.includes(l)) continue;
      if (pass === 0 && usedHosts.has(l.host)) continue;
      chosen.push(l);
      usedHosts.add(l.host);
      if (chosen.length >= 2) return chosen;
    }
  }
  return chosen;
}

function pickLinks(cached) {
  const links = (cached.links ?? []).filter(usable);
  const rank = (l) => (l.probed === 200 ? 0 : 10) + (isBase(l) ? 0 : 5);
  const alive = links.filter((l) => l.probed === 200).sort((a, b) => rank(a) - rank(b));
  const browserOnly = links.filter((l) => l.browserOnly).sort((a, b) => rank(a) - rank(b));
  const chosen = pickTwo(alive.length ? alive : browserOnly);
  return chosen;
}

function entryFor(t, link, index, keepId) {
  const token = keepId ?? `r${randomBytes(6).toString("hex")}`;
  const base = `${t.id}-game-${link.version || "unknown"}-${token}`;
  const ext = /(?:^|\.)([a-z0-9]{2,5})$/i.exec(new URL(link.url).pathname.split("/").pop() ?? "")?.[1]?.toLowerCase();
  const known = ["ffpfsc", "ffpfs", "ffpkg", "exfat", "pkg", "fpkg", "zip", "rar", "7z", "tar", "tgz", "lz4"];
  const format = ext && known.includes(ext) ? ext : "pkg";
  return {
    id: token,
    format,
    filename: `${base}.${format}`,
    url: link.url,
    browserUrl: link.url,
    requiresBrowser: true,
    sizeBytes: null,
    version: link.version ?? "",
    category: "game",
    provider: link.provider,
    source: "dlpsgame",
    flow: link.token,
    label: (link.label || "Base").replace(/\s+/g, " ").trim() + " - " + link.provider,
    platform: t.id.startsWith("PPSA") ? "ps5" : "ps4",
    record: `dlpsgame-${t.id}-${index}`
  };
}

function patchCatalog(text, id, tokens) {
  const twinsIdx = text.indexOf("var twins");
  const closeIdx = twinsIdx >= 0 ? text.lastIndexOf("\n  ];", twinsIdx) : text.lastIndexOf("\n  ];");
  const head = text.slice(0, closeIdx);
  const at = head.indexOf(`"id": "${id}"`);
  if (at < 0) return { text, patched: false };
  const lineStart = head.lastIndexOf("\n", at) + 1;
  let lineEnd = head.indexOf("\n", at);
  if (lineEnd < 0) lineEnd = closeIdx;
  const line = head.slice(lineStart, lineEnd);
  const pm = line.match(/"providers": \[([^\]]*)\]/);
  if (!pm) return { text, patched: false };
  const current = pm[1].trim() ? pm[1].split(",").map((s) => s.trim()) : [];
  const merged = [...current];
  let changed = false;
  for (const p of tokens) {
    const q = `"${p}"`;
    if (!merged.includes(q)) { merged.push(q); changed = true; }
  }
  if (!changed) return { text, patched: false };
  const newLine = line.replace(pm[0], `"providers": [${merged.join(", ")}]`);
  return { text: text.slice(0, lineStart) + newLine + text.slice(lineEnd), patched: true };
}

async function apply() {
  const cache = loadCache();
  const list = targets();
  let probed = 0, changed = 0, patchedCatalog = false;
  let catText = readFileSync(CATALOG, "utf8");
  const report = [];

  // 1. Probe every candidate once; the cache remembers the answer across runs.
  for (const t of list) {
    const cached = cache[t.id];
    if (!cached?.links?.length) continue;
    for (const l of cached.links) {
      if (l.probed) continue;
      if (l.browserOnly) { l.probed = "browser"; continue; }
      l.probed = await probe(l.url);
      probed++;
      if (probed % 25 === 0) console.log(`  probed ${probed} links...`);
      await sleep(700);
    }
  }
  writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 1));

  // 2. Rewrite or create entries, one candidate per dead entry.
  for (const t of list) {
    const cached = cache[t.id];
    if (!cached?.links?.length) continue;
    const chosen = pickLinks(cached);
    if (!chosen.length) continue;
    const entries = [...t.entries];
    let index = 0;
    const added = [];
    for (const link of chosen) {
      const deadIdx = entries.findIndex((e) => e.unavailableReason && e.url);
      const keepId = deadIdx >= 0 ? entries[deadIdx].id : undefined;
      const keepRecord = deadIdx >= 0 ? entries[deadIdx].record : undefined;
      const entry = entryFor(t, link, index++, keepId);
      if (deadIdx >= 0) {
        // Rebuild the row from the candidate: the dead one can carry a password or a
        // parts list that belong to its old host, and none of that fits the new link.
        entries[deadIdx] = { ...entry, record: keepRecord ?? entry.record };
      } else {
        entries.push(entry);
      }
      added.push({ url: link.url, provider: link.provider, probed: link.probed });
    }
    report.push({ id: t.id, title: catalogTitle(t.id), page: cached.page, links: added });
    if (DRY) {
      console.log(`[dry] ${t.id}: ${added.map((a) => `${a.provider}${a.probed === 200 ? "" : " (browser)"}`).join(", ")}`);
      continue;
    }
    writeFileSync(join(RELEASES_DIR, t.file), JSON.stringify(entries));
    changed++;
    const tokens = [...new Set(added.map((a) => providerToken(a.url ? hostOf(a.url) : a.provider)))];
    const patched = patchCatalog(catText, t.id, tokens);
    if (patched.patched) { catText = patched.text; patchedCatalog = true; }
    console.log(`Updated ${t.file}: ${added.length} source(s)`);
  }

  if (!DRY && patchedCatalog) {
    writeFileSync(CATALOG, catText);
    console.log("Catalog providers patched");
  }
  console.log(`\n=== ${DRY ? "[dry] " : ""}candidates: ${report.length} games | files updated: ${changed} | probes made: ${probed}`);
  writeFileSync(join(tmpdir(), "dlps-report.json"), JSON.stringify({ applied: !DRY, report }, null, 1));
  console.log(`Report: ${join(tmpdir(), "dlps-report.json")}`);
}

function reportOnly() {
  const cache = loadCache();
  const ids = Object.keys(cache).sort();
  let withLinks = 0, browserOnly = 0;
  console.log(`Cached games: ${ids.length}`);
  for (const id of ids) {
    const c = cache[id];
    if (!c.links?.length) continue;
    withLinks++;
    const hosts = [...new Set(c.links.map((l) => l.provider))];
    if (c.links.every((l) => l.browserOnly)) browserOnly++;
    console.log(`  ${id} | ${catalogTitle(id).slice(0, 44)} | ${c.links.length} link(s) | ${hosts.join(", ")} | ${c.page ?? ""}`);
  }
  console.log(`\nWith links: ${withLinks} | only browser pages: ${browserOnly}`);
}

if (SCAN) await scan();
else if (APPLY) await apply();
else if (REPORT) reportOnly();
else console.log("Usage: --scan [--limit N] | --report | --apply [--dry]");
