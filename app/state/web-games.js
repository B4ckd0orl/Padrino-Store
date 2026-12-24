// Online game sources: the store's "Web" screen reads three PS5 game sites (PSPKG, DLPSGame and
// SuperPSX) and hands their downloads to the download queue.
//
// The parsers are pure functions over the sites' HTML, so the node tests run them on saved pages.
// The fetch helpers take the engine's Http module as an argument: the app passes @ps5-react/core's
// Http, the tests pass a fake. Every request carries a desktop browser User-Agent and Accept
// headers, and a Referer, because DLPSGame answers 403 to anything without one; custom headers
// disable the transport's own redirects, so redirects are followed here.
//
// A download goes straight to the queue and starts: no console browser opens and no page check is
// waited on. Every mirror the game's row lists is kept with the job (state/link-download.js), and
// the queue reads the page the press named with its own HTTP, takes the file links it holds
// (parseMirrorLinks / parsePspkgDownloadPage) and tries them and the row's other mirrors in turn
// (state/download-queue.js, resolveWeb). A host that answers with a verification page (Cloudflare,
// Turnstile) cannot be read here; the next mirror is tried and, when none is left, the job fails
// with the reason instead of waiting for a browser.

var WEB_SITES = [
  { id: "pspkg", name: "PSPKG", list: "https://pspkg.com/ps5/", referer: "https://www.google.com/" },
  { id: "dlpsgame", name: "DLPSGame", list: "https://dlpsgame.com/category/ps5/", referer: "https://dlpsgame.com/category/ps5/" },
  { id: "superpsx", name: "SuperPSX", list: "https://www.superpsx.com/category/ps5/", referer: "https://www.google.com/" }
];

var BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var HOST_NAMES = { mocha: "MoCha", filek: "FileK", viki: "Viki", onefile: "OneFile", akira: "AkiraBox", rootz: "Rootz", data: "DataNodes" };

function siteOf(id) {
  return WEB_SITES.find((site) => site.id === id) || WEB_SITES[0];
}

var NAMED = {
  amp: "&", quot: "\"", apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "-", mdash: "-",
  rsquo: "'", lsquo: "'", ldquo: "\"", rdquo: "\"", hellip: "..."
};

function decode(text) {
  return String(text == null ? "" : text).replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]{1,9});/g, (all, name) => {
    if (name[0] === "#") {
      var hex = name[1] === "x" || name[1] === "X";
      var code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) && code > 0 && code <= 1114111 ? String.fromCodePoint(code) : all;
    }
    var named = NAMED[name.toLowerCase()];
    return named === void 0 ? all : named;
  });
}

// The readable text of a piece of HTML: scripts and styles dropped, tags as spaces, entities decoded.
function clean(html) {
  return decode(String(html == null ? "" : html)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag, name) {
  var match = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i").exec(tag || "");
  return match ? decode(match[1]) : "";
}

function originOf(url) {
  var match = /^(https?:\/\/[^/?#]+)/i.exec(url || "");
  return match ? match[1] : "";
}

function absolute(href, base) {
  var value = decode(String(href || "").trim());
  if (!value) return "";
  if (value.indexOf("//") === 0) value = originOf(base).split(":")[0] + ":" + value;
  else if (value[0] === "/") value = originOf(base) + value;
  else if (!/^https?:/i.test(value)) value = base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + value;
  return /^https?:\/\//i.test(value) ? value : "";
}

function clip(text, limit) {
  var value = String(text || "").trim();
  return value.length > limit ? value.slice(0, limit - 3).replace(/\s+\S*$/, "") + "..." : value;
}

function slugId(url) {
  var match = /\/([^/?#]+)\/?(?:[?#].*)?$/.exec(String(url || "").replace(/^https?:\/\/[^/]+/i, ""));
  return match ? match[1].replace(/\.html?$/i, "") : String(url || "");
}

function normalizeDllUrl(href) {
  return decode(String(href || "")).replace(/^https?:\/\/(?:www\.)?superpsx\.com/i, "https://www.superpsx.com");
}

// The next page a listing links to: rel="next" first (the category pages carry it in the head),
// else the smallest page number past this one that the pager prints, in the site's own spelling
// (`<base>page/N/` on the two WordPress sites, `<base>?page=N` on PSPKG). Null on the last page.
function nextPage(html, currentUrl, base, pagePattern) {
  var tags = String(html || "").match(/<(?:a|link)\b[^>]*>/gi) || [];
  for (var i = 0; i < tags.length; i++) {
    if (!/\brel\s*=\s*["'][^"']*\bnext\b/i.test(tags[i])) continue;
    var href = attr(tags[i], "href");
    if (!href || href[0] === "#") continue;
    var url = absolute(href, currentUrl);
    if (url && url !== currentUrl) return url;
  }
  var current = Number((new RegExp(pagePattern).exec(currentUrl) || [])[1] || 1);
  var best = 0;
  var finder = new RegExp(pagePattern, "g");
  var found;
  while ((found = finder.exec(html))) {
    var number = Number(found[1]);
    if (number > current && (!best || number < best)) best = number;
  }
  if (!best) return null;
  if (/\?page=$/.test(base)) return `${base}${best}`;
  return `${base}page/${best}/`;
}

// ---- PSPKG -------------------------------------------------------------------------------------

function parsePspkgList(html, url) {
  var items = [];
  var cards = String(html || "").match(/<a\b[^>]*class="[^"]*\bgcard\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi) || [];
  for (var i = 0; i < cards.length; i++) {
    var card = cards[i];
    var open = card.slice(0, card.indexOf(">") + 1);
    var href = attr(open, "href");
    var img = /<img\b[^>]*\bsrc="([^"]+)"/i.exec(card);
    var title = /class="gtitle"[^>]*>([\s\S]*?)<\/span>/i.exec(card);
    var meta = "";
    // Two numbers in the card's footer: downloads and rating, each after a small icon.
    var metaBlock = /class="gmeta"[^>]*>([\s\S]*?)<\/span><\/span>/i.exec(card) || /class="gmeta"[^>]*>([\s\S]*?)<\/span>/i.exec(card);
    if (metaBlock) {
      var parts = clean(metaBlock[1].replace(/<[^>]*>/g, " ")).split(" ").filter(Boolean);
      meta = parts.slice(0, 2).join(" \xB7 ");
    }
    var link = absolute(href, url || "https://pspkg.com/");
    var name = clean(title ? title[1] : "");
    if (!link || !name) continue;
    items.push({
      id: attr(open, "data-id") || slugId(link),
      title: name,
      url: link,
      art: img ? absolute(img[1], link) : "",
      meta
    });
  }
  return { items, next: nextPage(html, url || "https://pspkg.com/ps5/", "https://pspkg.com/ps5/?page=", "\\?page=(\\d+)") };
}

var INFO_RE = /<span class="info-label">[\s\S]*?<\/svg>([^<]+)<\/span>\s*<span class="info-value"([^>]*)>([^<]*)<\/span>/g;

function parsePspkgPost(html, url) {
  var page = String(html || "");
  var title = clean((/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page) || [])[1] || "");
  var og = /<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(page) || /<meta\b[^>]*content="([^"]+)"[^>]*property="og:image"/i.exec(page);
  var art = og ? absolute(og[1], url) : "";
  var info = [];
  var match;
  INFO_RE.lastIndex = 0;
  while ((match = INFO_RE.exec(page))) {
    var label = clean(match[1]);
    // The value is repeated in the title attribute (full text when the cell is cut short).
    var value = clean(attr("<span " + match[2] + ">", "title") || match[3] || "");
    if (label && value) info.push([label, value]);
  }
  var version = info.find((pair) => /^version$/i.test(pair[0]));
  var titleId = (/(?:PPSA|PPS[AE])\d{5}/i.exec(version ? version[1] : "") || [""])[0].toUpperCase();
  var descBlock = /<div class="description-content"[^>]*>([\s\S]*?)<\/div>/i.exec(page);
  var desc = clip(descBlock ? clean(descBlock[1]) : "", 520);
  var button = /<a\b[^>]*id="dlBtn"[^>]*>/i.exec(page) || /<a\b[^>]*class="[^"]*\bgp-dl\b[^"]*"[^>]*>/i.exec(page);
  var downloadUrl = button ? absolute(attr(button[0], "href"), url) : "";
  var pageUrl = downloadUrl || url;
  return {
    title,
    art,
    desc,
    info,
    titleId,
    files: [{
      label: "",
      note: version ? version[1] : "",
      version: "",
      titleId,
      hosts: [{ host: "pspkg", name: "PSPKG", url: pageUrl, kind: "browser" }]
    }],
    pageUrl
  };
}

// ---- DLPSGame ----------------------------------------------------------------------------------

function parseDlpsList(html, url) {
  var page = String(html || "");
  var items = [];
  var head = /<h2\s+class="post-title entry-title">\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/gi;
  var matches = [];
  var match;
  while ((match = head.exec(page))) matches.push({ href: match[1], title: match[2], at: match.index, end: head.lastIndex });
  for (var i = 0; i < matches.length; i++) {
    var link = absolute(matches[i].href, url || "https://dlpsgame.com/");
    var name = clean(matches[i].title);
    if (!link || !name) continue;
    // DLPSGame's own cover images answer 403 to a request without its Referer, which the console's
    // image loader never sends: the card draws its own tile and keeps art empty.
    items.push({ id: slugId(link), title: name, url: link, art: "", meta: "" });
  }
  return { items, next: nextPage(page, url || "https://dlpsgame.com/category/ps5/", "https://dlpsgame.com/category/ps5/", "/page/(\\d+)/?") };
}

var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64Bytes(text) {
  var clean2 = String(text || "").replace(/[^A-Za-z0-9+/=]/g, "");
  var bytes = [];
  for (var i = 0; i < clean2.length; i += 4) {
    var a = B64.indexOf(clean2[i]);
    var b = B64.indexOf(clean2[i + 1]);
    var c = clean2[i + 2] === "=" ? -1 : B64.indexOf(clean2[i + 2]);
    var d = clean2[i + 3] === "=" ? -1 : B64.indexOf(clean2[i + 3]);
    if (a < 0 || b < 0) continue;
    bytes.push((a << 2) | (b >> 4));
    if (c >= 0) bytes.push(((b & 15) << 4) | (c >> 2));
    if (c >= 0 && d >= 0) bytes.push(((c & 3) << 6) | d);
  }
  return bytes;
}

// UTF-8 from bytes, so text that is not the sites' own ASCII still reads correctly.
function utf8(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length;) {
    var b = bytes[i++];
    if (b < 128) { out += String.fromCharCode(b); continue; }
    var need = b >= 240 ? 3 : b >= 224 ? 2 : b >= 192 ? 1 : 0;
    var code = need === 3 ? b & 7 : need === 2 ? b & 15 : need === 1 ? b & 31 : b;
    for (var n = 0; n < need && i < bytes.length; n++) code = (code << 6) | (bytes[i++] & 63);
    if (need && code > 0 && code <= 1114111) out += String.fromCodePoint(code);
  }
  return out;
}

function decodeBase64(text) {
  return utf8(base64Bytes(text));
}

function parseDlpsPost(html, url) {
  var page = String(html || "");
  var title = clean((/<h1\b[^>]*class="[^"]*\bentry-title\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i.exec(page) || [])[1] || "");
  var payload = /class="[^"]*\bsecure-data\b[^"]*"[^>]*data-payload="([^"]+)"/i.exec(page);
  var decoded = payload ? decodeBase64(payload[1]) : "";
  var plain = clean(decoded);
  var info = [];
  var titleId = (/(?:PPSA|PPS[AE])\d{5}/i.exec(plain) || [""])[0].toUpperCase();
  var region = /(?:PPSA|PPS[AE])\d{5}\s*[-\u2013]\s*([A-Za-z]{3,4})\b/i.exec(plain);
  var regionName = region ? region[1].toUpperCase() : "";
  if (titleId) info.push(["Title ID", regionName ? `${titleId} - ${regionName}` : titleId]);
  var version = /\(v(\d{2}\.\d{3}\.\d{3})\)/i.exec(plain);
  if (version) info.push(["Version", `v${version[1]}`]);
  var group = /<p>\s*by\s+([^<]{1,40}?)\s*<\/p>/i.exec(decoded);
  if (group) info.push(["Group", clean(group[1])]);
  var archive = /<a\b[^>]*href="(https?:\/\/(?:www\.)?downloadgameps3\.(?:net|com)\/archives\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(decoded);
  var downloadUrl = archive ? decode(archive[1]) : "";
  var linkLabel = archive ? clean(archive[2]) : "";
  var desc = plain
    .replace(/^.*?\((?:Guide Download|Tool Download)[^)]*\)\s*/i, "")
    .replace(/\bGuide Download\b.*$/i, "")
    .trim();
  var pageUrl = downloadUrl || url;
  return {
    title,
    art: "",
    desc: clip(desc, 520),
    info,
    titleId,
    files: [{
      label: linkLabel,
      note: "",
      version: "",
      titleId,
      hosts: [{ host: "dlpsgame", name: "DLPSGame", url: pageUrl, kind: "browser" }]
    }],
    pageUrl
  };
}

// ---- SuperPSX ----------------------------------------------------------------------------------

function parseSuperpsxList(html, url) {
  var page = String(html || "");
  var items = [];
  var blocks = page.split(/<article\b[^>]*class="[^"]*\bhentry\b[^"]*"[^>]*>/i).slice(1);
  for (var i = 0; i < blocks.length; i++) {
    var block = blocks[i].split(/<\/article>/i)[0];
    var heading = /<h2\b[^>]*class="[^"]*entry-title[^"]*"[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!heading) continue;
    var link = absolute(heading[1], url || "https://www.superpsx.com/");
    var name = clean(heading[2]);
    if (!link || !name) continue;
    var bg = /data-bgset="([^"]+)"/i.exec(block) || /data-src="([^"]+)"/i.exec(block);
    var art = bg ? absolute(decode(bg[1]).split(/\s+/)[0].replace(/,$/, ""), link) : "";
    items.push({ id: slugId(link), title: name, url: link, art, meta: "" });
  }
  return { items, next: nextPage(page, url || "https://www.superpsx.com/category/ps5/", "https://www.superpsx.com/category/ps5/", "/page/(\\d+)/?") };
}

function hostName(host) {
  return HOST_NAMES[host] || host.charAt(0).toUpperCase() + host.slice(1);
}

// The /dll-<code>/ page's download rows: per version ("PPSA01575 - EUR") the files it lists
// ("Game", "DLCs") and each file's mirror links.
function parseDll(html) {
  var rows = [];
  var sections = String(html || "").split(/<section\b[^>]*class="[^"]*\bspsx-ver\b[^"]*"[^>]*>/i).slice(1);
  for (var s = 0; s < sections.length; s++) {
    var section = sections[s].split(/<\/section>/i)[0];
    var version = clean((/class="spsx-ver-t"[^>]*>([\s\S]*?)<\/span>/i.exec(section) || [])[1] || "");
    var credit = clean((/class="spsx-ver-credit"[^>]*>([\s\S]*?)<\/span>/i.exec(section) || [])[1] || "");
    var titleId = (/(?:PPSA|PPS[AE])\d{5}/i.exec(version) || [""])[0].toUpperCase();
    var files = section.split(/<div\b[^>]*class="spsx-file"[^>]*>/i).slice(1);
    for (var f = 0; f < files.length; f++) {
      var file = files[f];
      var rawName = (/class="spsx-file-name"[^>]*>([\s\S]*?)<\/div>/i.exec(file) || [])[1] || "";
      var label = clean(rawName.replace(/<span[\s\S]*$/i, ""));
      var note = clean((/class="spsx-file-note"[^>]*>([\s\S]*?)<\/div>/i.exec(file) || [])[1] || "");
      var hosts = [];
      var tags = file.match(/<a\b[^>]*>/gi) || [];
      for (var t = 0; t < tags.length; t++) {
        if (!/\bdata-host\s*=/i.test(tags[t])) continue;
        var host = attr(tags[t], "data-host").toLowerCase();
        var href = attr(tags[t], "href");
        if (!host || !href) continue;
        hosts.push({ host, name: hostName(host), url: absolute(href, "https://www.superpsx.com/") });
      }
      if (hosts.length) rows.push({ label: label || "Game", note, version, credit, titleId, hosts });
    }
  }
  return rows;
}

function parseSuperpsxPost(html, url) {
  var page = String(html || "");
  var title = clean((/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page) || [])[1] || "");
  var og = /<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/i.exec(page) || /<meta\b[^>]*content="([^"]+)"[^>]*property="og:image"/i.exec(page);
  var art = og ? absolute(og[1], url) : "";
  var info = [];
  var pair = /<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/gi;
  var match;
  while ((match = pair.exec(page))) {
    var label = clean(match[1]);
    var value = clean(match[2]);
    if (label && value) info.push([label, value]);
  }
  var version = info.find((entry) => /^version$/i.test(entry[0]));
  var update = info.find((entry) => /^update$/i.test(entry[0]));
  var content = /id="penci-post-entry-inner"[^>]*>([\s\S]{0,6000})/i.exec(page);
  var contentText = content ? clean(content[1]) : "";
  var titleId = (/(?:PPSA|PPS[AE])\d{5}/i.exec(version ? version[1] : "") || /(?:PPSA|PPS[AE])\d{5}/i.exec(contentText) || [""])[0].toUpperCase();
  var descText = contentText.replace(/^\d+(?:\.\d+)?K\s+/, "");
  var cut = descText.search(/\sDetails\s/);
  if (cut > 60) descText = descText.slice(0, cut);
  var dll = /href="((?:https?:\/\/)?(?:www\.)?superpsx\.com\/dll-[a-z0-9-]+\/?)"/i.exec(page);
  var files = [];
  if (dll) {
    files.push({
      label: "",
      note: [update ? update[1] : "", version ? version[1] : ""].filter(Boolean).join(" \xB7 "),
      version: version ? version[1] : "",
      titleId,
      hosts: [{ host: "superpsx", name: "Open download page", url: normalizeDllUrl(dll[1]), kind: "page" }]
    });
  }
  return { title, art, desc: clip(descText, 520), info, titleId, files, dllUrl: dll ? normalizeDllUrl(dll[1]) : "", pageUrl: url };
}

// ---- Direct download links (no console browser) -------------------------------------------------

// Hosts that hand out files or a mirror page the queue can resolve with its own HTTP. A link on
// one of them is kept by parseMirrorLinks even when its path has no file extension.
var MIRROR_HOSTS = [
  "filekeeper.net", "rootz.so", "vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online",
  "akirabox.com", "akirabox.to", "datanodes.to", "datanodes.co", "datavaults.co",
  "1fichier.com", "gofile.io", "mediafire.com", "buzzheavier.com", "fileditchfiles.st",
  "mega.nz", "pixeldrain.com", "archive.org"
];
var FILE_PATH_RE = /\.(?:pkg|fpkg|ffpkg|ffpfsc|ffpfs|exfat|rar|zip|7z|iso|img|bin)(?:[?#]|$)/i;
var OWN_PAGES_RE = /(?:^|\.)(?:pspkg\.com|dlpsgame\.com|downloadgameps3\.(?:net|com)|superpsx\.com|google\.com|googleusercontent\.com|gstatic\.com|facebook\.com|twitter\.com|x\.com|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|t\.me|telegram\.me|discord\.gg|discord\.com|cloudflare\.com|w3\.org)$/i;

function hostOf(url) {
  var match = /^https?:\/\/([^\/?#:]+)/i.exec(String(url || ""));
  return match ? match[1].toLowerCase() : "";
}

function pathOf(url) {
  var match = /^https?:\/\/[^\/?#]+([^?#]*)/i.exec(String(url || ""));
  return match ? match[1] || "/" : "";
}

function isMirrorHost(host) {
  return MIRROR_HOSTS.some((domain) => host === domain || host.endsWith("." + domain));
}

// A file or mirror link on a page: never the page's own site, its social links or its scripts.
function isMirrorLink(url, pageUrl) {
  if (!/^https?:\/\//i.test(url)) return false;
  var host = hostOf(url);
  var pageHost = hostOf(pageUrl);
  if (!host) return false;
  // SuperPSX mirror buttons go through its own /go/<host>/ redirect, on its own /dll- page too.
  if (/(?:^|\.)superpsx\.com$/i.test(host)) return /^\/go\//i.test(pathOf(url)) || FILE_PATH_RE.test(pathOf(url));
  if (host === pageHost) return FILE_PATH_RE.test(pathOf(url));
  if (OWN_PAGES_RE.test(host)) return false;
  if (isMirrorHost(host)) return true;
  return FILE_PATH_RE.test(pathOf(url));
}

// The file / mirror links an HTML page offers (a DLPSGame archive page, a mirror's own page, a
// SuperPSX /go/ redirect): anchors in page order, no duplicates.
function parseMirrorLinks(html, baseUrl) {
  var links = [];
  var seen = {};
  var tags = String(html || "").match(/<a\b[^>]*>/gi) || [];
  for (var i = 0; i < tags.length; i++) {
    var raw = attr(tags[i], "href");
    if (!raw || raw[0] === "#" || /^(?:javascript|mailto|magnet):/i.test(raw)) continue;
    var url = absolute(raw, baseUrl);
    if (!url || seen[url] || !isMirrorLink(url, baseUrl)) continue;
    seen[url] = true;
    links.push(url);
  }
  return links;
}

// A PSPKG download page: the edition links sit behind a Turnstile check, so a page read without a
// browser has no dpx-dl-btn button yet. Returns the buttons it does hold and whether the page is
// still gated.
function parsePspkgDownloadPage(html, baseUrl) {
  var page = String(html || "");
  var links = [];
  var seen = {};
  var buttons = page.match(/<a\b[^>]*\bdpx-dl-btn\b[^>]*>/gi) || [];
  for (var i = 0; i < buttons.length; i++) {
    var href = attr(buttons[i], "href");
    var url = href ? absolute(href, baseUrl) : "";
    if (url && !seen[url]) {
      seen[url] = true;
      links.push(url);
    }
  }
  return { links, gated: /class="[^"]*\bdpx-gate\b/i.test(page) };
}

// A host's verification page (Cloudflare's "Just a moment...", a Turnstile widget): nothing on it
// names a file, and the app does not try to pass it.
function isChallengePage(html) {
  var page = String(html || "");
  return /<title>\s*(?:Just a moment|Attention Required|Access denied|Checking your browser)/i.test(page) ||
    /cf_chl_opt|challenge-platform|\bcf-turnstile\b|\bturnstile\.render\b|id="dpTurnstile"/i.test(page);
}

// ---- Entry points ------------------------------------------------------------------------------

function parseList(siteId, html, url) {
  if (siteId === "pspkg") return parsePspkgList(html, url);
  if (siteId === "dlpsgame") return parseDlpsList(html, url);
  return parseSuperpsxList(html, url);
}

function parsePost(siteId, html, url) {
  if (siteId === "pspkg") return parsePspkgPost(html, url);
  if (siteId === "dlpsgame") return parseDlpsPost(html, url);
  return parseSuperpsxPost(html, url);
}

// One bounded request with browser headers; redirects are followed by hand because custom headers
// turn the transport's own redirect handling off (docs/NETWORKING.md).
async function fetchPage(http, url, referer) {
  var current = url;
  for (var hop = 0; hop <= 5; hop++) {
    var response = await http.request(current, {
      maxBytes: 4 * 1024 * 1024,
      followRedirects: false,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": referer || "https://www.google.com/"
      }
    });
    if ([301, 302, 303, 307, 308].indexOf(response.status) >= 0) {
      var location = response.headers && response.headers.location;
      if (!location) throw new Error(`HTTP ${response.status}`);
      var next = absolute(location, current);
      if (!next) throw new Error("Invalid redirect.");
      current = next;
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { html: await response.text(), url: current };
  }
  throw new Error("Too many redirects.");
}

async function fetchList(http, siteId, pageUrl) {
  var site = siteOf(siteId);
  var result = await fetchPage(http, pageUrl || site.list, site.referer);
  var parsed = parseList(site.id, result.html, result.url);
  parsed.url = result.url;
  return parsed;
}

async function fetchDetail(http, siteId, url) {
  var site = siteOf(siteId);
  var result = await fetchPage(http, url, site.referer);
  var post = parsePost(site.id, result.html, result.url);
  if (site.id === "superpsx" && post.dllUrl) {
    var dll = await fetchPage(http, post.dllUrl, "https://www.superpsx.com/");
    var rows = parseDll(dll.html);
    var titleId = post.titleId;
    post.files = rows.map((row) => ({
      label: row.label,
      note: [row.note, row.credit].filter(Boolean).join(" \xB7 "),
      version: row.version,
      titleId: row.titleId || titleId,
      hosts: row.hosts
    }));
  }
  return post;
}

export { WEB_SITES, siteOf, parseList, parsePost, parseDll, parseSuperpsxPost, parseDlpsPost, parsePspkgPost, base64Bytes, decodeBase64, clean, decode, nextPage, fetchPage, fetchList, fetchDetail, MIRROR_HOSTS, parseMirrorLinks, parsePspkgDownloadPage, isChallengePage, isMirrorLink, hostOf, pathOf };
