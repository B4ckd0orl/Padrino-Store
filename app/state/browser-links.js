
import { webURL } from './download-sources.js';

  // A host whose check only the console browser can pass: the app arms a capture on the page's
  // own URL and takes the file link out of the browser once it appears. The link is the game's
  // own file when its name carries the title id, or when it sits on a host known to serve files.
  var LINK_PREFIX = "https://";
  var FILE_HOSTS = [
    "akirabox.com", "akirabox.to", "buzzheavier.com", "datanodes.co", "datanodes.to",
    "datavaults.co", "fileditchfiles.st", "filekeeper.net", "gofile.io", "mediafire.com", "rootz.so",
    "vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online", "io.cloud.ovh.net", "r2.cloudflarestorage.com"
  ];
  var FILE_EXTENSIONS = /\.(?:7z|rar|zip|pkg|exfat|ffpkg|ffpfsc|ffpfs|bin|iso|img)(?=[?#&/]|$)/i;
  var CATALOG_SLACK = 2 ** 30;
  var plainLink = (url) => url.replace(/&amp;/gi, "&").replace(/&#0*38;/g, "&");
  function captureAnchor(titleId) {
    const anchor = String(titleId || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return anchor.length >= 4 && anchor.length <= 32 ? anchor : "";
  }
  // The link list a browser event carries, or none. The bridge may deliver a page or download
  // event without one (native/ps5/web_browser.cpp), and destructuring or spreading an undefined
  // list threw inside the event callback — the kind of failure that reached the frame and closed
  // the app before the boundary existed (ui/ErrorBoundary.jsx). A malformed list is treated as
  // no links: the page is shown, nothing is offered.
  function eventLinks(event) {
    return Array.isArray(event?.links) ? event.links : [];
  }
  function knownFileHost(host) {
    return FILE_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  }
  // Generated file routes with no file name of their own (upstream store 1.3.5): 1fichier's
  // a-<n>.1fichier.com/<token> and Datanodes' tunnel<n>.dlproxy.uk gateway. The payload's
  // browser_url.c holds the same rules.
  function opaqueFileRoute(host, path) {
    if (/^a-[a-z0-9-]+\.1fichier\.com$/.test(host)) return /^\/[A-Za-z0-9]{10,256}$/.test(path);
    // The hosts whose link is a route rather than a name: without this a capture could never take
    // one, since there is no extension to find and no name to carry the title id (issue #6 again).
    if (host === "1fichier.com") return /^\/\?[A-Za-z0-9_-]{8,256}$/.test(path);
    if (host === "akirabox.com" || host === "akirabox.to") return /^\/[A-Za-z0-9_-]{4,64}\/(?:file|download)$/.test(path);
    // Its share page is the browser's and never its file (it answers HTML, 2026-12-29): the address
    // the browser's own download click ends on, /api/shares/<token>/download?ticket=..., is the file
    // the click was after — a route with no name of its own, so without it the capture could never
    // take one, and with the page accepted the capture would have taken the page instead.
    if (host === "mocha.my") return /^\/api\/shares\/[A-Za-z0-9._-]{4,128}\/download(?:[?#]|$)/.test(path);
    if (host === "gofile.io") return /^\/d\/[A-Za-z0-9]{4,64}$/.test(path);
    if (host === "rootz.so") return /^\/[A-Za-z0-9_-]{4,128}\/?$/.test(path);
    // Buzzheavier's file server, as its Download button's hx-redirect names it.
    if (/^[a-z0-9-]+\.buzzheavier\.com$/.test(host) && !host.startsWith("www.")) return /^\/d\/[A-Za-z0-9]{8,32}\?v=[A-Za-z0-9_-]{32,1024}$/.test(path);
    if (/^tunnel\d+\.dlproxy\.uk$/.test(host)) return /^\/[^/?]{8}\/[^/?]{32,1024}\?sig=[^&]+$/.test(path) && /^[!-~]+$/.test(path) && !path.includes("\\");
    return false;
  }
  // A host's own page is never its file, even when it names the archive: LinkVault lists the
  // mirrors' pages and each page links itself, so a page address would end the capture early.
  function hostPage(host, path) {
    const bare = host.replace(/^www\./, "");
    if (bare === "link-vault.org" || host.endsWith(".link-vault.org") || bare === "mediafire.com") return true;
    // Its file lives at /<id>/file or /<id>/download; the bare route and /<id>/folder are its pages.
    if (bare === "akirabox.com" || bare === "akirabox.to") return !/^\/[A-Za-z0-9_-]{4,64}\/(?:file|download)$/.test(path);
    if (bare === "vikingfile.com" || bare === "vik1ngfile.site" || bare === "vik1ngf1le.online") return path.startsWith("/f/");
    // Mocha's share page is its page; only the address its own download click ends on is the file.
    if (bare === "mocha.my") return !/^\/api\/shares\/[A-Za-z0-9._-]{4,128}\/download(?:[?#]|$)/.test(path);
    if (["datanodes.to", "datanodes.co", "filekeeper.net", "datavaults.co"].includes(bare)) {
      // Their page is the bare 12-character route; the same route with a file under it is the file
      // itself (FileKeeper and Datanodes serve it there), so only the bare route is the page —
      // otherwise the capture refused every one of their file links (issue #6).
      return /^\/[a-z0-9]{12}\/?(?:[?#]|$)/.test(path);
    }
    return false;
  }
  // The hosts the catalog's sources come from, each with its own domains. A link on one of them is
  // that source's file: on a capture for another source it is an earlier download's link still in
  // the browser's memory (a Vikingfile link for the same game, taken on a DataVaults capture), never
  // the chosen host's file. A host's own link is kept however old, so a capture restarted on the same
  // host takes the link it hands out again. Shared gateways (dlproxy.uk) and unknown CDNs belong to none.
  var SOURCE_HOSTS = [
    ["vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online"], ["mediafire.com"], ["archive.org"], ["akirabox.com", "akirabox.to"],
    ["datanodes.to", "datanodes.co"], ["datavaults.co"], ["filekeeper.net"], ["buzzheavier.com"], ["1fichier.com"],
    ["fileditchfiles.st", "theditch.st"], ["gofile.io"], ["rootz.so"]
  ];
  // A vault's link names its mirror (#DataNodes), or its label does ("Dump - Filek").
  var VAULT_MIRRORS = { VikingFile: "vikingfile.com", AkiraBox: "akirabox.com", DataNodes: "datanodes.to", DataVaults: "datavaults.co", FileKeeper: "filekeeper.net", Filek: "filekeeper.net", FileDitch: "fileditchfiles.st" };
  var hostFamily = (host) => SOURCE_HOSTS.find((domains) => domains.some((domain) => host === domain || host.endsWith(`.${domain}`)));
  function otherSourceLink(url, source) {
    try {
      const family = hostFamily(webURL(plainLink(url)).host.toLowerCase());
      if (!family) return false;
      const page = source.browserUrl || source.url;
      let host = webURL(page).host.toLowerCase();
      if (host === "link-vault.org") host = VAULT_MIRRORS[page.split("#")[1] || (source.label || "").split(" - ").pop()] || "";
      const chosen = hostFamily(host);
      return Boolean(chosen) && chosen !== family;
    } catch (failure) {
      // A URL neither side can parse is not a match: said here, so a malformed link never reads
      // silently as "same family, pass it".
      console.log(`[browser-links] the two links could not be compared: ${failure.message}`);
      return false;
    }
  }
  function matchingLink(url, anchor) {
    try {
      const parsed = webURL(url);
      const host = parsed.host.toLowerCase();
      if (!url.startsWith("https://") || parsed.origin !== `https://${parsed.host}` || url.includes("#") ||
          !host.includes("."))
        return false;
      if (opaqueFileRoute(host, parsed.path)) return true;
      if (hostPage(host, parsed.path) || !FILE_EXTENSIONS.test(url)) return false;
      const name = parsed.path.split("?")[0].split("/").pop() || "";
      if (name && FILE_EXTENSIONS.test(name) && anchor && name.toLowerCase().includes(anchor.toLowerCase())) return true;
      return knownFileHost(parsed.host);
    } catch (failure) {
      console.log(`[browser-links] the link could not be read as a file link: ${failure.message}`);
      return false;
    }
  }
  async function rangeProbe(http, url, signal, referer) {
    // A CDN that refuses a bare probe answers once the page it serves is named (AkiraBox and
    // similar), so the page goes along as the Referer.
    const headers = { Range: "bytes=0-0", ...(referer ? { Referer: referer } : {}) };
    for (let redirects = 0; redirects <= 5; redirects++) {
      const response = await http.request(url, {
        method: "GET",
        headers,
        signal,
        maxBytes: 8192,
        followRedirects: false
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) return response;
      const location2 = response.headers?.location;
      if (!location2 || redirects === 5) throw new Error("Captured file exceeded its redirect limit.");
      url = location2.startsWith("/") && !location2.startsWith("//") ? webURL(url).origin + location2 : location2;
      if (!url.startsWith("https://")) throw new Error("Captured file redirected to an unsupported download host.");
    }
  }
  // A host that refuses ranges outright is asked with HEAD instead, and asked twice: only a pair
  // that agrees is a file rather than a fluke of the first request.
  async function headProbe(http, url, signal, referer) {
    const ask = () => http.request(url, {
      method: "HEAD",
      headers: referer ? { Referer: referer } : {},
      signal,
      maxBytes: 8192,
      followRedirects: true
    });
    const first = await ask();
    const second = await ask();
    if (first.status !== second.status || first.headers?.["content-length"] !== second.headers?.["content-length"])
      throw new Error("Captured file failed validation or expired. Reopen the page and retry.");
    return second;
  }
  // The file name a server declares: RFC 6266's filename*, else filename.
  function dispositionName(value) {
    const encoded = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(value || "");
    if (encoded) {
      try {
        return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ""));
      } catch {
      }
    }
    const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(value || "");
    return (plain?.[1] ?? plain?.[2] ?? "").trim();
  }
  function decodedName(name) {
    try {
      return decodeURIComponent(name.replace(/\+/g, " "));
    } catch {
      return name;
    }
  }
  // What the log says about a captured link: its host and file name, never a token or signature,
  // so a log can be pasted into an issue.
  function linkForLog(url) {
    try {
      const { host, path } = webURL(plainLink(url));
      const segments = path.split("?")[0].split("/").filter(Boolean);
      const name = segments.pop() || "";
      const shown = FILE_EXTENSIONS.test(name) ? name : `<${name.length} characters>`;
      return `${host}/${segments.length ? ".../" : ""}${shown}${path.includes("?") ? " (+query)" : ""}`;
    } catch {
      return "<unreadable link>";
    }
  }
  async function validateCapturedLink(http, url, metadata, signal) {
    const link = plainLink(url);
    if (!matchingLink(link, metadata.anchor))
      throw new Error("Captured link does not name this game's file. Enter the final file link.");
    // First the one-byte range, naming the page it came from. A host that answers with a page
    // instead of the file, or with nothing at all, is asked with HEAD instead.
    let response;
    try {
      response = await rangeProbe(http, link, signal, metadata.referer);
    } catch (error) {
      if (signal?.aborted) throw error;
      response = null;
    }
    if (!response || !response.ok || /html|json|xml|text\//i.test(response.headers?.["content-type"] || ""))
      response = await headProbe(http, link, signal, metadata.referer);
    const ranged = response.status === 206;
    const range = /^bytes 0-0\/(\d+)$/i.exec(response.headers?.["content-range"] || "");
    const length = Number(response.headers?.["content-length"]);
    const bytes = Number(range?.[1]) || length;
    if (!response.ok || !Number.isInteger(length) || length <= 0 || ranged && length !== 1 ||
        /html|json|xml|text\//i.test(response.headers?.["content-type"] || "") ||
        ranged && (await response.text()).length !== 1 || !Number.isSafeInteger(bytes) || bytes <= 0)
      throw new Error("Captured file failed validation or expired. Reopen the page and retry.");
    // Bound to the game when its own name, or the one the server declares, carries the title id:
    // that outweighs the catalog's size, which is rounded on FileKeeper, the whole vault's on
    // LinkVault and the extracted game's on some Datanodes sources (Black Myth Wukong: 168 GB for a
    // 90 GB archive). Only a file that names no game is held to that size, and one with no size to
    // compare could be any file the browser fetched, so the player confirms it before it downloads.
    const urlName = webURL(link).path.split("?")[0].split("/").pop() || "";
    const filename = dispositionName(response.headers?.["content-disposition"]) || (FILE_EXTENSIONS.test(urlName) ? decodedName(urlName) : "");
    const anchor = (metadata.anchor || "").toLowerCase();
    const bound = Boolean(anchor) && [urlName, filename].some((name) => name.toLowerCase().includes(anchor));
    if (!bound && metadata.sizeBytes && (bytes + CATALOG_SLACK < metadata.sizeBytes || bytes > metadata.sizeBytes + CATALOG_SLACK))
      throw new Error("Captured file is not the size of the selected release. Reopen the page and retry.");
    return { url: link, expectedBytes: bytes, filename, unbound: !bound && !metadata.sizeBytes };
  }

export { LINK_PREFIX, captureAnchor, eventLinks, linkForLog, matchingLink, otherSourceLink, validateCapturedLink };
