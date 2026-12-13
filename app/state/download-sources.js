// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: archiveRefusal, so an Archive.org 401/403 is a dead link, not a browser check.

import { turnBegin, turnEnd } from './net-turn.js';


  function webURL(value) {
    if (typeof value !== "string" || value.length > 8192 || /[\s\\\x00-\x1f]/.test(value)) throw new Error("Invalid HTTP URL.");
    const match = /^(https?):\/\/([a-z0-9.-]+)(:\d{1,5})?([/?#].*)?$/i.exec(value);
    if (!match || !match[2] || match[2].startsWith(".")) throw new Error("Invalid HTTP URL.");
    return { url: value, host: match[2].toLowerCase(), origin: `${match[1].toLowerCase()}://${match[2]}${match[3] || ""}`, path: match[4] || "/" };
  }
  var hosts2 = {
    mediafire: ["mediafire.com"],
    buzzheavier: ["buzzheavier.com"],
    vikingfile: ["vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online"],
    datanodes: ["datanodes.to"],
    filekeeper: ["filekeeper.net"],
    rootz: ["rootz.so"],
    sharer: ["sharer.sh"],
    padrinoweb: ["b4ckd0orl.github.io"]
  };
  // The hosts this resolver reaches the file of without the browser, whatever the catalog says.
  // PadrinoWeb is not among them: its index names a host's page, which the console's browser has to
  // open and pass (state/download-sources.js, padrinoweb).
  var RESOLVED_KINDS = /* @__PURE__ */ new Set(["filekeeper", "rootz", "sharer"]);
  var isHost = (host2, domain) => host2 === domain || host2.endsWith(`.${domain}`);
  // Archive.org answers 401 for a restricted item and 403 for one taken down. Neither is a
  // check a browser can pass: a login there gives the app no access, it only stays in the
  // console's browser. The status, when it is that refusal, else null.
  function archiveRefusal(release, message) {
    try {
      if (!isHost(webURL(release.browserUrl || release.url).host, "archive.org")) return null;
    } catch {
      return null;
    }
    return /\bHTTP (401|403)\b/.exec(message)?.[1] ?? null;
  }
  function sourceKind(release) {
    if (release.manifestUrl) return "manifest";
    const value = release.browserUrl || release.url;
    if (!value) return "unavailable";
    const { host: host2, path } = webURL(value);
    const provider = Object.keys(hosts2).find((name) => hosts2[name].some((domain) => isHost(host2, domain)));
    if (provider === "mediafire" && host2.startsWith("download")) return "direct";
    if (provider === "vikingfile" && /^\/d\//.test(path) && !release.browserUrl) return "direct";
    if (provider) return provider;
    if (host2 === "archive.org" && path.startsWith("/download/") || host2 === "github.com" && path.includes("/releases/download/") || /\.(?:ffpfsc|ffpfs|ffpkg|exfat|pkg|zip|rar|7z)(?:[?#]|$)/i.test(path)) return "direct";
    if (release.requiresBrowser || release.source?.startsWith("pegasus")) return "browser";
    return "direct";
  }
  var decode = (value) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  function absolute(value, base) {
    value = decode(value);
    if (value.startsWith("//")) value = `${webURL(base).origin.split(":")[0]}:${value}`;
    else if (value.startsWith("/")) value = webURL(base).origin + value;
    else if (!/^https?:/i.test(value)) value = base.split(/[?#]/)[0].replace(/[^/]*$/, "") + value;
    webURL(value);
    if (base.startsWith("https:") && !value.startsWith("https:")) throw new Error("Provider attempted an insecure redirect.");
    return value;
  }
  function attribute(tag, key) {
    return new RegExp(`(?:^|\\s)${key}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
  }
  function anchor(html, id) {
    const tag = (html.match(/<a\b[^>]*>/gi) || []).find((value) => attribute(value, "id") === id);
    return tag && attribute(tag, "href");
  }
  var BrowserRequired = class extends Error {
    constructor(url, message = "Browser verification required. Open the source, then enter its final file URL.") {
      super(message);
      this.name = "BrowserRequired";
      this.url = webURL(url).url;
    }
  };
  var htmlResponse = (response) => /(?:text\/html|application\/xhtml)/i.test(response.headers?.["content-type"] || "");
  // A wait the queue's cancel ends early: FileKeeper's countdown.
  var pause = (ms, signal) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  var FILEKEEPER_COUNTDOWN_MS = 5e3;
  // Rootz answers a burst of asks with 429 (a set's parts resolve one after another), so one waits
  // and asks once more before its check goes to the browser.
  var ROOTZ_RETRY_MS = 3e3;
  // `debrid`: the player's debrid service (state/debrid.js createDebridResolver), asked for a direct
  // link before any host's own rules; null when the store runs without one.
  function createSourceResolver({ http, debrid = null }) {
    async function request(url, options = {}) {
      webURL(url);
      const response = await http.request(url, { maxBytes: 1024 * 1024, ...options });
      if (response.status === 404 || response.status === 410) throw new Error(`Source unavailable: HTTP ${response.status}. Choose another source.`);
      if ([401, 403, 429].includes(response.status)) throw new BrowserRequired(url);
      if (!response.ok && !(response.status >= 300 && response.status < 400)) throw new Error(`Provider HTTP ${response.status}.`);
      return response;
    }
    async function direct(url, signal, headers) {
      webURL(url);
      const response = await request(url, { method: "HEAD", signal, headers });
      if (htmlResponse(response)) throw new BrowserRequired(url);
      if (response.status >= 300) throw new BrowserRequired(url, "The final file redirects with custom headers. Choose another source.");
      return { url: webURL(response.url || url).url, headers, rejectHtml: true };
    }
    // FileKeeper's page has no human check: a five-second countdown, then its Free Download button
    // posts op=download2 with the file's code, and the answer redirects to the file on Datanodes'
    // dlproxy.uk gateway. The page itself keeps the file in a cookie the engine never hands to the
    // app, so the app posts the same form to the file's own address, /<code>, which needs none,
    // after waiting the countdown out.
    async function fileKeeper(url, signal) {
      const code = /^\/([a-z0-9]{12})(?:[/?]|$)/i.exec(webURL(url).path)?.[1];
      if (!code) throw new BrowserRequired(url);
      console.log("[sources] filekeeper", code, "- waiting its countdown, then posting its form");
      await pause(FILEKEEPER_COUNTDOWN_MS, signal);
      if (signal?.aborted) throw new Error("Cancelled.");
      const next = await request(url, {
        signal,
        method: "POST",
        followRedirects: false,
        headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: url },
        body: `op=download2&id=${code}&rand=&referer=&method_free=&down_direct=1`
      });
      const location2 = next.headers?.location;
      console.log("[sources] filekeeper answered HTTP", next.status, location2 ? `with ${webURL(absolute(location2, url)).host}` : "without a file");
      if (!location2) throw new Error("Source unavailable: FileKeeper gave no file. Choose another source.");
      // The catalog's FileKeeper sizes are rounded (1 GiB for a 1.6 GB file), and the engine holds a
      // download to its expected size exactly: the file's own length, from the same HEAD, replaces it.
      const file = absolute(location2, url);
      const head = await request(file, { method: "HEAD", signal });
      if (htmlResponse(head) || head.status >= 300) throw new BrowserRequired(url);
      const bytes = Number(head.headers?.["content-length"]);
      return { url: webURL(head.url || file).url, rejectHtml: true, ...Number.isSafeInteger(bytes) && bytes > 0 ? { expectedBytes: bytes } : {} };
    }
    // Rootz's page (/d/<id>) is only a script that sends the browser to /api/files/proxy-download/<id>,
    // which redirects to the file on its CDN (cdn-files.alcyone.so) with no check of any kind; the
    // address is asked for here instead. A missing file answers 404, a burst of asks 429 (asked once
    // more after a short wait), and a DDoS-Guard challenge (403) falls back to the browser.
    async function rootz(url, signal) {
      const id = /^\/d\/([A-Za-z0-9_-]{4,32})(?:[/?#]|$)/.exec(webURL(url).path)?.[1];
      if (!id) throw new BrowserRequired(url);
      const ask = () => http.request(`https://www.rootz.so/api/files/proxy-download/${id}`, { maxBytes: 1024 * 1024, signal, followRedirects: false, headers: { Referer: url } });
      let next = await ask();
      if (next.status === 429) {
        console.log("[sources] rootz rate-limited (429); waiting 3 s and asking once more");
        await pause(ROOTZ_RETRY_MS, signal);
        if (signal?.aborted) throw new Error("Cancelled.");
        next = await ask();
      }
      if (next.status === 404 || next.status === 410) throw new Error(`Source unavailable: HTTP ${next.status}. Choose another source.`);
      if ([401, 403, 429].includes(next.status)) throw new BrowserRequired(url);
      const location2 = next.headers?.location;
      console.log("[sources] rootz", id, "answered HTTP", next.status, location2 ? `with ${webURL(absolute(location2, url)).host}` : "without a file");
      if (!(next.status >= 300 && next.status < 400)) throw new Error(`Provider HTTP ${next.status}.`);
      if (!location2) throw new BrowserRequired(url);
      const file = absolute(location2, url);
      const head = await request(file, { method: "HEAD", signal });
      if (htmlResponse(head) || head.status >= 300) throw new BrowserRequired(url);
      const bytes = Number(head.headers?.["content-length"]);
      return { url: webURL(head.url || file).url, rejectHtml: true, ...Number.isSafeInteger(bytes) && bytes > 0 ? { expectedBytes: bytes } : {} };
    }
    // sharer.sh hands its file out through a grant: POSTing its download-grants API with the page's
    // own origin header answers a direct link at once (ready), asks to be asked again after a hint
    // it gives (preparing), needs one new intent when its grant expired, or says the file is gone
    // (not_found, retired), password-locked (locked, member_locked), paused or failed. No browser,
    // no cookie and no check of any kind: the address it returns is the file itself, probed here
    // like any other host's before the download starts.
    var SHARER_ORIGIN = "https://sharer.sh";
    var SHARER_GRANT = `${SHARER_ORIGIN}/api/v1/download-grants`;
    var SHARER_HINT_MS = 2e3;
    var SHARER_HINT_MAX_MS = 15e3;
    // The site itself waits up to half an hour for a file this big to prepare. The queue has its
    // own waits for a busy host, so this asks a few times, then fails as a host to retry later.
    var SHARER_POLLS = 8;
    // The intent id is a UUID v4 the app makes up: the console's runtime has no crypto.randomUUID.
    function intentId() {
      let hex = "";
      for (let index = 0; index < 32; index++) hex += Math.floor(Math.random() * 16).toString(16);
      const variant = (parseInt(hex[16], 16) % 4 + 8).toString(16);
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    }
    async function sharer(url, signal) {
      const slug = /^\/([A-Za-z0-9]{4,32})(?:[/?#]|$)/.exec(webURL(url).path)?.[1];
      if (!slug) throw new BrowserRequired(url);
      console.log("[sources] sharer", slug, "- asking for its download grant");
      let intent = intentId();
      let renewed = false;
      let polls = 0;
      let hint = SHARER_HINT_MS;
      for (;;) {
        const response = await http.request(SHARER_GRANT, {
          method: "POST",
          signal,
          maxBytes: 1024 * 1024,
          headers: { "Content-Type": "application/json", origin: SHARER_ORIGIN, Referer: `${SHARER_ORIGIN}/${slug}` },
          body: JSON.stringify({ slug, intentId: intent, ...polls ? { poll: true } : {} })
        });
        if (!response.ok) {
          // A gone file is a dead link, a busy host a wait the queue makes on its own (429/5xx),
          // and a refusal only the console's browser could pass.
          if (response.status === 404 || response.status === 410) throw new Error(`Source unavailable: HTTP ${response.status}. Choose another source.`);
          if (response.status === 400 || response.status === 403) throw new BrowserRequired(url);
          if (response.status === 429 || response.status >= 500) throw new Error(`Sharer answered HTTP ${response.status}. Try again later.`);
          throw new Error(`Provider HTTP ${response.status}.`);
        }
        const grant = await response.json().catch(() => null);
        const state = grant?.state;
        if (state === "ready" && grant.url) {
          const file = webURL(grant.url).url;
          console.log("[sources] sharer ready - checking the file it names");
          const head = await request(file, { method: "HEAD", signal });
          if (htmlResponse(head)) throw new BrowserRequired(url);
          if (head.status >= 300) throw new BrowserRequired(url, "The final file redirects with custom headers. Choose another source.");
          const bytes = Number(head.headers?.["content-length"]);
          return { url: webURL(head.url || file).url, rejectHtml: true, ...Number.isSafeInteger(bytes) && bytes > 0 ? { expectedBytes: bytes } : {} };
        }
        if (state === "preparing") {
          if (++polls > SHARER_POLLS) throw new Error("Sharer is still preparing the file. Try again later.");
          const given = Number(grant.hintMs);
          const wait = Number.isFinite(given) && given > 0 ? Math.min(given, SHARER_HINT_MAX_MS) : hint;
          console.log("[sources] sharer preparing - waiting", wait, "ms and asking again");
          await pause(wait, signal);
          if (signal?.aborted) throw new Error("Cancelled.");
          hint = Math.min(Math.round(wait * 1.5), SHARER_HINT_MAX_MS);
          continue;
        }
        if (state === "expired") {
          // One grant expires while it is being asked for: a new intent asks again, twice over is
          // the link itself going away.
          if (renewed) throw new Error("Source unavailable: Sharer has no file for this link. Choose another source.");
          renewed = true;
          intent = intentId();
          console.log("[sources] sharer grant expired - asking once more with a new intent");
          continue;
        }
        if (state === "locked" || state === "member_locked") throw new Error("Sharer needs this file's download password. Choose another source.");
        if (state === "paused") throw new Error("Sharer's downloads are paused right now. Try again later.");
        if (state === "not_found" || state === "retired") throw new Error("Source unavailable: Sharer has no file for this link. Choose another source.");
        if (state === "failed") throw new Error("Sharer could not prepare this file. Choose another source.");
        throw new Error("Source unavailable: Sharer has no file for this link. Choose another source.");
      }
    }
    // PadrinoWeb's own page carries no link of its own: its index (datos/fuentes/<title-id>.json)
    // names the sources of the game, and the first one this app can reach is resolved as the source
    // it is — its host's own rules, its own group — so the row downloads by itself whatever the
    // index says. An index naming PadrinoWeb again is passed over, and the depth stops one that
    // does anyway: two hops is as far as this follows. The page itself has no file link to capture,
    // so nothing is captured here: a source only the console's browser could open passes its
    // BrowserRequired up unchanged, and the queue takes the job to the console's browser instead
    // of failing it.
    var PADRINOWEB_ORIGIN = "https://b4ckd0orl.github.io";
    var PADRINOWEB_MAX_DEPTH = 2;
    async function padrinoweb(url, signal, depth) {
      const id = /^\/padrinoweb\/juego\/([A-Za-z0-9_-]+)\/?$/.exec(webURL(url).path)?.[1];
      if (!id || depth >= PADRINOWEB_MAX_DEPTH) throw new Error("PadrinoWeb has no source for this game right now. Choose another source.");
      console.log("[sources] padrinoweb", id, "- asking its index for a source");
      const response = await request(`${PADRINOWEB_ORIGIN}/padrinoweb/datos/fuentes/${id}.json`, { signal });
      const data = await response.json().catch(() => null);
      const sources = Array.isArray(data?.sources) ? data.sources : [];
      const chosen = sources.find((entry) => {
        if (typeof entry?.url !== "string" || !entry.url) return false;
        try {
          return sourceKind({ url: entry.url }) !== "padrinoweb";
        } catch {
          return false;
        }
      });
      if (!chosen) throw new Error("PadrinoWeb's index names no source this app can reach. Choose another source.");
      console.log("[sources] padrinoweb", id, "-", chosen.provider || "its index's source", "- resolved from the index");
      // The index's own flow names a plain file address as "direct"; every other row is a page
      // its host's own rules take the file out of.
      return await resolveCore({ url: chosen.url, requiresBrowser: chosen.flow !== "direct" }, { signal }, depth + 1);
    }
    // The debrid service's link for a hoster's page, checked like any host's file before the download
    // starts; null when the service is not set up, does not carry the host, or said no (logged in
    // debrid.js), and the host's own rules take over. The service's CDN answers HEAD as a file; one
    // that will not take HEAD (405) is still trusted, since the engine probes the file itself.
    // The hosts whose own path is the console's browser: a debrid service is waited for as long as
    // it takes with these, and the store's HTTP turn is given up meanwhile (the polls are small, and
    // a catalog update should not wait on a half-hour fetch).
    var BROWSER_GATED = /* @__PURE__ */ new Set(["browser", "datanodes", "buzzheavier", "vikingfile"]);
    async function viaDebrid(url, signal, { patient = false, onProgress, sizeBytes = null } = {}) {
      let found;
      if (patient) turnEnd();
      try {
        found = await debrid.resolve(url, { signal, patient, onProgress, sizeBytes });
      } finally {
        if (patient) turnBegin();
      }
      if (!found) return null;
      if (found.refused) return found;
      try {
        const response = await http.request(found.url, { method: "HEAD", maxBytes: 1024 * 1024, signal });
        if (htmlResponse(response)) throw new Error("the link answers a web page");
        if (response.status >= 300 && response.status !== 405) throw new Error(`the link answers HTTP ${response.status}`);
        const bytes = Number(response.headers?.["content-length"]);
        const expectedBytes = Number.isSafeInteger(bytes) && bytes > 0 ? bytes : found.expectedBytes;
        return { url: webURL(response.url || found.url).url, rejectHtml: true, debrid: found.provider, ...expectedBytes ? { expectedBytes } : {} };
      } catch (error) {
        if (signal?.aborted) throw new Error("Cancelled.");
        console.log(`[debrid] ${found.provider}'s link was not taken: ${error.message}; using the hoster's own link`);
        return { refused: { kind: "refused", provider: found.provider, reason: error.message } };
      }
    }
    // Every request this makes holds the store's HTTP turn (state/net-turn.js): the native thread
    // runs one request at a time, so the player's link goes first and the background fetches wait
    // or give theirs up, whatever this resolution costs — a countdown, a retry, a redirect chain.
    // `debridOnly`: answer the debrid service's link or null, never the host's own (the queue keeps its
    // own path for a plain file link, and asks here only when the service would take it).
    async function resolveCore(release, { signal, directURL, debridOnly, onDebridProgress } = {}, depth = 0) {
      if (directURL) return direct(directURL, signal);
      const url = release.browserUrl || release.url;
      const kind = sourceKind(release);
      if (kind === "unavailable") throw new Error("Source unavailable: no download URL.");
      if (kind === "manifest") throw new Error("Split manifests must be resolved by the queue.");
      let refused = null;
      if (debrid && kind !== "padrinoweb") {
        const fast = await viaDebrid(url, signal, { patient: BROWSER_GATED.has(kind), onProgress: onDebridProgress, sizeBytes: release.sizeBytes ?? null });
        if (fast && !fast.refused) return fast;
        refused = fast?.refused ?? null;
      }
      if (debridOnly) return refused ? { refused } : null;
      if (!refused) return resolveHost(release, kind, url, signal, depth);
      // The host's own path, with the service's refusal riding along for the download row: on the
      // answer, or on the browser check it ends in.
      try {
        return { ...await resolveHost(release, kind, url, signal, depth), debridRefused: refused };
      } catch (error) {
        if (error instanceof BrowserRequired) error.debridRefused = refused;
        throw error;
      }
    }
    async function resolveHost(release, kind, url, signal, depth) {
      if (kind === "direct") return { url: webURL(url).url, rejectHtml: true };
      // Buzzheavier's pages sit behind a Cloudflare check only a browser passes (403 to the app,
      // 2026-10-17): its file link is captured from the console's browser, as Datanodes' is.
      if (kind === "browser" || kind === "datanodes" || kind === "buzzheavier") throw new BrowserRequired(url);
      if (kind === "padrinoweb") return padrinoweb(url, signal, depth);
      if (kind === "filekeeper") return fileKeeper(url, signal);
      if (kind === "rootz") return rootz(url, signal);
      if (kind === "sharer") return sharer(url, signal);
      // The catalog's link may carry a #fragment naming the file: it is cosmetic, never sent to
      // the server that serves the page.
      const response = await request(url.split("#")[0], { signal });
      const base = response.url || url;
      if (response.headers?.["content-disposition"]?.includes("attachment")) return direct(base, signal);
      const html = await response.text();
      let candidate;
      if (kind === "mediafire") candidate = anchor(html, "downloadButton");
      if (kind === "vikingfile") candidate = anchor(html, "download-link");
      if (!candidate) throw new BrowserRequired(url);
      return direct(absolute(candidate, base), signal);
    }
    async function resolve2(release, options = {}) {
      turnBegin();
      try {
        return await resolveCore(release, options, 0);
      } finally {
        turnEnd();
      }
    }
    // The debrid service that would be asked about this release's link, by name, or false (debrid.js wants).
    function wants(release) {
      if (!debrid) return false;
      const url = release?.browserUrl || release?.url;
      return typeof url === "string" ? debrid.wants(url) : false;
    }
    return { resolve: resolve2, wants };
  }
  function cancellation() {
    const listeners4 = /* @__PURE__ */ new Set();
    const signal = { aborted: false, addEventListener: (_, fn) => listeners4.add(fn), removeEventListener: (_, fn) => listeners4.delete(fn) };
    return { signal, cancel() {
      signal.aborted = true;
      for (const fn of listeners4) fn();
      listeners4.clear();
    } };
  }

export { archiveRefusal, BrowserRequired, cancellation, createSourceResolver, RESOLVED_KINDS, sourceKind, webURL };
