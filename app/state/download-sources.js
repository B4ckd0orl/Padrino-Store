// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: archiveRefusal, so an Archive.org 401/403 is a dead link, not a browser check.
// ADDED: dataNodes, written from the host's own pages after observing them (2026-12-28).
// ADDED: akirabox, from its own API, which says what a share is without the page's check (2026-12-29).
// ADDED: fichier, from the host's own 404, which says the file is gone before its countdown (2026-12-29).
// MODIFIED: PAGE_HOSTS, with filecrypt.cc, whose address is the host's own check page (2026-12-29).

import { debug } from "./debug-log.js";
import { cooldownFor, kindForHost } from "./retry-policy.js";


  function webURL(value) {
    if (typeof value !== "string" || value.length > 8192 || /[\s\\\x00-\x1f]/.test(value)) throw new Error("Invalid HTTP URL.");
    // A link on VikingFile's older addresses is the same file: the host moved to vikingfile.com, and
    // the old names answer for nobody now. Rewritten here, so every caller opens the working one.
    value = value.replace(/^(https?:\/\/)(?:www\.)?(?:vik1ngfile\.site|vik1ngf1le\.online)\//i, "$1vikingfile.com/");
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
    mocha: ["mocha.my"],
    akirabox: ["akirabox.com", "akirabox.to"],
    fichier: ["1fichier.com"]
  };
  // The hosts this resolver reaches the file of without the browser, whatever the catalog says.
  var RESOLVED_KINDS = /* @__PURE__ */ new Set(["filekeeper", "rootz", "datanodes"]);
  var isHost = (host2, domain) => host2 === domain || host2.endsWith(`.${domain}`);
  // A host whose catalog address is its page and never its file, so the address says nothing about
  // what asking for it answers: all five were asked on 2026-12-29 and every one returned the
  // host's own HTML. AkiraBox's /<id>/file carries a sessionStorage hop to /downloads, 1fichier's
  // /?token is the page that waits out a countdown, Keeplinks' /p41/ wraps the next host's page
  // inside its own ads, and FileCrypt's /Container/<id>.html the host's own check (HTTP 403, "Just
  // a moment..."), which answered the same for an address no catalog row could name — so nothing
  // behind it says whether the file is there at all. Only the browser comes away from any of them
  // holding the file. AkiraBox's row and 1fichier's are the two of the five with a kind of their
  // own (akirabox, fichier): each asks the host whether the share is still there before the
  // browser is opened — AkiraBox at its API, 1fichier at its own address — and the address here
  // still names its page rather than its file. FileCrypt's rows carry the catalog's own
  // requiresBrowser flag; this list is what keeps one that did not from reading as a direct file.
  // 1fichier.com keeps its place for the same reason: without a key of its own in hosts2 above,
  // its addresses would read as a browser page again rather than as a share with a verdict.
  var PAGE_HOSTS = ["akirabox.com", "akirabox.to", "keeplinks.org", "1fichier.com", "filecrypt.cc"];
  function pageHost(host2) {
    // 1fichier's generated a-<n>.1fichier.com/<token> is the file itself, not its wait page.
    if (/^a-[a-z0-9-]+\.1fichier\.com$/.test(host2)) return false;
    return PAGE_HOSTS.some((domain) => host2 === domain || host2.endsWith(`.${domain}`));
  }
  // Archive.org answers 401 for a restricted item and 403 for one taken down. Neither is a
  // check a browser can pass: a login there gives the app no access, it only stays in the
  // console's browser. The status, when it is that refusal, else null.
  function archiveRefusal(release, message) {
    try {
      if (!isHost(webURL(release.browserUrl || release.url).host, "archive.org")) return null;
    } catch (failure) {
      // An URL the parser refuses says nothing about the host: the verdict stays "not an archive
      // refusal", and here is where that reading is made.
      console.log(`[sources] the source's URL could not be read: ${failure.message}`);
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
    // 1fichier's generated a-<n>.1fichier.com/<token> is the file itself, not its wait page —
    // the same reading pageHost makes below — so a row on one of those is had directly.
    if (provider === "fichier" && /^a-[a-z0-9-]+\.1fichier\.com$/.test(host2)) return "direct";
    if (provider) return provider;
    // The catalog's own word that a source needs the browser comes before any address of its own:
    // FileDitch's address ends in .exfat and is still its page — a 302 to ?fdg=1 and HTML after,
    // seen 2026-12-29 — so the extension test below could never have reached the flag.
    if (release.requiresBrowser) return "browser";
    if (pageHost(host2)) return "browser";
    if (host2 === "archive.org" && path.startsWith("/download/") || host2 === "github.com" && path.includes("/releases/download/") || /\.(?:ffpfsc|ffpfs|ffpkg|exfat|pkg|zip|rar|7z)(?:[?#]|$)/i.test(path)) return "direct";
    if (release.source?.startsWith("pegasus")) return "browser";
    return "direct";
  }
  // The page's own entities, read as the browser reads them: the Continue button's value arrives as
  // "Free Download &gt;&gt;" and is posted back as "Free Download >>".
  var decode = (value) => value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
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
  // A server asking for a pause — a rate limit, a full gateway — or briefly failing is not a human
  // check: the browser would meet the same answer. So a busy status (408, 425, 429 or any 5xx) on
  // the way to a file is a wait, not a verdict: the link is asked again after 5 s, 15 s and 30 s —
  // the host's own Retry-After up to five minutes when it sends one — and only a third refusal goes
  // on to what the status means for that source (the browser check, or the dead link).
  var BUSY_WAITS_MS = [5e3, 15e3, 3e4];
  var busyAnswer = (status) => status === 408 || status === 425 || status === 429 || status >= 500;
  var FILEKEEPER_COUNTDOWN_MS = 5e3;
  // Rootz answers a burst of asks with 429 (a set's parts resolve one after another), so one waits
  // and asks once more before its check goes to the browser.
  var ROOTZ_RETRY_MS = 3e3;
  // `busyWaits` is injectable like the queue's own waits, so a test passes milliseconds instead of
  // seconds; the console always gets the [5, 15, 30] above.
  function createSourceResolver({ http, busyWaits = BUSY_WAITS_MS }) {
    async function request(url, options = {}) {
      webURL(url);
      const ask = () => http.request(url, { maxBytes: 1024 * 1024, ...options });
      let response = await ask();
      // A source with a policy of its own decides first (retry-policy.js): its block is on this
      // client, so the wait belongs on the queue's clock, where the job stays in line and asks again
      // by itself, instead of this resolver holding it open for as long as the host asked.
      const cooling = cooldownFor(kindForHost(webURL(url).host), response.status, response.headers);
      if (cooling) throw cooling;
      // The pause, asked again each time (see BUSY_WAITS_MS above). The host's own Retry-After wins
      // over the clock: a gateway that says "60" is not asked again at 5 s.
      for (let attempt = 0; busyAnswer(response.status) && attempt < busyWaits.length; attempt += 1) {
        const said = Number(response.headers?.["retry-after"]);
        const wait = said > 0 ? Math.min(said, 300) * 1e3 : busyWaits[attempt];
        await pause(wait, options.signal);
        if (options.signal?.aborted) throw new Error("Cancelled.");
        response = await ask();
      }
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
    // Mocha's share page carries no file link of its own: the address that speaks for the share is
    // its own API, and its answer says which of the two the source is. A share the host has let go
    // answered HTTP 410 with {"error":"Share link is inactive"} to every share in the catalog
    // (asked 2026-12-29), which `request` turns into the dead link it is — the page standing in for
    // the file is no longer written into it, and no browser is opened for a link that is gone. A
    // share it still holds answers behind a Cloudflare check only the browser passes, so the page
    // goes to the browser and its file link is taken there (the API's own order: /api/shares/<token>,
    // then /api/turnstile/verify, then /download?ticket=). The host's words are read as well, so
    // the same answer on a 200 still reads as a dead link rather than as a check to sit through.
    async function mocha(url, signal) {
      const token = /^\/share\/([A-Za-z0-9._-]{4,128})$/.exec(webURL(url).path)?.[1];
      if (!token) throw new BrowserRequired(url);
      const answer = await request(`https://mocha.my/api/shares/${token}`, { signal, headers: { Accept: "application/json" } });
      let body;
      try {
        body = await answer.json();
      } catch {
        // The address answered a page rather than its JSON: opening it is the browser's work.
        throw new BrowserRequired(url);
      }
      // The host's own word for a share it no longer holds, sent on HTTP 200 where a status code
      // would have said it. Anything else the app reads — a share it holds, an answer it cannot
      // make out — is left to the browser, which can say what it is once it is looking at the page.
      if (/inactive|not\s*found|expired|deleted|removed/i.test(String(body?.error || body?.message || "")))
        throw new Error("Source unavailable: this share link no longer works. Choose another source.");
      throw new BrowserRequired(url);
    }
    // AkiraBox's /<id>/file page is the host's own page: its download button renders a Cloudflare
    // Turnstile widget (sitekey 0x4AAAAAAFCEoSHFCWK4n32K) and only with the widget's token posts
    // /api/files/<id>/download, which answers the file's address. Every ask without one is refused
    // with HTTP 403 {"ok":false,"error":"Please complete the check below the button.",
    // "captcha":true} — small files and large ones alike, with the page's own cookie and referer
    // (asked 2026-12-29) — so only the console's browser, past the check, comes away from a live
    // one holding the file. The same API says what the share is without any check:
    // GET /api/files/<id> names the file (or the folder) it is and answers HTTP 404
    // {"ok":false,"error":"File not found."} for one the host has let go — which is the dead link
    // it is, said here instead of sent to the browser to look at; on that word the job moves to its
    // next source like any other 404 (asked for 150 of the catalog's 10.719 ids: 111 there, 39
    // gone). A live one goes on to the browser exactly as it did before, its check and all. Only
    // the file's own route is read as a share: a bare address could name anything, and called
    // dead it would hide a source that is there.
    async function akirabox(url, signal) {
      const page = webURL(url);
      const id = /^\/([A-Za-z0-9]{4,64})\/(?:file|download|folder)(?:[/?#]|$)/.exec(page.path)?.[1];
      if (!id) throw new BrowserRequired(url);
      const answer = await request(`${page.origin}/api/files/${id}`, { signal, headers: { Accept: "application/json" } });
      let body;
      try {
        body = await answer.json();
      } catch {
        // The address answered a page rather than its JSON — a check of its own, a page that is
        // not the API: what it is, the browser can say once it is looking at it.
        throw new BrowserRequired(url);
      }
      // The host's own word for a file it no longer holds, on HTTP 200 where a status would have
      // said it (Mocha answers the same way). Anything else the app reads — a file it holds, a
      // folder, an answer that makes no sense — is left to the browser.
      if (body?.ok === false || /not\s*found|no longer|expired|removed|deleted/i.test(String(body?.error || body?.message || "")))
        throw new Error("Source unavailable: this link no longer works. Choose another source.");
      throw new BrowserRequired(url);
    }
    // 1fichier's own address carries the verdict: HTTP 404, whose page says the file is not there
    // ("The requested file does not exist", or the host's own "Fichier introuvable … supprimé"),
    // which `request` turns into the dead link it is — the job moves to its next source instead of
    // opening the browser for a file that is not there. Asked on 2026-12-29 for 100 of the
    // catalog's 3.250 addresses, twice each: 32 answered 404 both times, 63 answered the IP
    // restriction this host puts in front of the app's own network, 5 answered the countdown page
    // of a file it still holds, and no address changed its answer between the two asks. So only the
    // host's own 404 is read as a verdict here: every other answer is the browser's to look at, as
    // it was before — the restriction says nothing about the file, and the countdown page waits on
    // a form this app never posts. The site's own routes (/dir/, /console, /remove/) name no share
    // at all and go to the browser without being asked: a path read as a share could be called dead
    // by mistake.
    async function fichier(url, signal) {
      const page = webURL(url);
      if (!/^\/\?[A-Za-z0-9]{6,32}(?:[?&#]|$)/.test(page.path)) throw new BrowserRequired(url);
      await request(page.url, { signal });
      throw new BrowserRequired(url);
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
      // Still rate-limited: the block is on this connection (one download start every two minutes),
      // so the source cools down on the queue's clock (retry-policy.js) instead of the browser being
      // opened for a check that would meet the same answer here.
      const cooling = next.status === 429 && cooldownFor("rootz", next.status, next.headers);
      if (cooling) throw cooling;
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
    // Datanodes' own page carries the form its Continue button posts: op=download1 with the file's
    // code and name, whose answer holds the countdown element with every field the second post
    // needs (rand, dl-token, the free method). The countdown runs out on its own and that post
    // answers with the file's address on the dlproxy gateway, which is validated with a HEAD like
    // the other resolved hosts. A file behind a human check says so in the same element: it names
    // a Cloudflare widget in its html, and that check is passed in the console's browser, as it is
    // today, with nothing of it guessed here (2026-12-28).
    var DATANODES_MAX_WAIT_S = 60;
    var CAPTCHA_WIDGET = /cf-turnstile|g-recaptcha|h-captcha/i;
    // The page's own form fields, encoded the way a browser submits them.
    function formBody(fields) {
      return Object.entries(fields).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value ?? "")}`).join("&");
    }
    // The value of a named field in one tag of the page: hidden inputs and buttons alike.
    function fieldValue(html, name) {
      const tag = (html.match(/<(?:input|button)\b[^>]*>/gi) || []).find((value) => attribute(value, "name") === name);
      return tag ? decode(attribute(tag, "value") || "") : "";
    }
    // The landing carries two fields called fname: one in the search form with the value "Download",
    // one in the Continue form the file's own page posts, holding the file's name (seen 2026-12-28).
    // Only the second is the one download1 wants, so the fields are read from that form alone; a
    // landing without it is a page for a person, not a form the app can post.
    function continueForm(html) {
      const forms = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/gi) || [];
      return forms.find((value) => /id=["']downloadForm["']/i.test(value)) || forms.find((value) => /name=["']op["'][^>]*value=["']download1["']/i.test(value)) || "";
    }
    async function dataNodes(url, signal) {
      const page = webURL(url);
      const code = /^\/([a-z0-9]{12})(?:[/?]|$)/i.exec(page.path)?.[1];
      if (!code) throw new BrowserRequired(url);
      debug(`[sources] datanodes ${code} - posting its own form for the file`);
      const landing = await request(url, { signal });
      const html = await landing.text();
      const form = continueForm(html);
      const fname = fieldValue(form, "fname");
      if (!fname) throw new BrowserRequired(url);
      const start = await request(`${page.origin}/download`, {
        signal,
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: page.origin, Referer: url },
        body: formBody({ op: "download1", usr_login: "", id: code, fname, referer: url, method_free: fieldValue(form, "method_free") || "Free Download >>" })
      });
      const answer = await start.text();
      const count = /<download-countdown\b[^>]*>/i.exec(answer)?.[0];
      // No countdown element: the page wants a person, not a form.
      if (!count) throw new BrowserRequired(url);
      const widget = CAPTCHA_WIDGET.test(decode(attribute(count, "captcha-html") || "")) || /name=["'](?:cf-turnstile-response|g-recaptcha-response|h-captcha-response)/i.test(answer);
      if (attribute(count, ":has-captcha") === "true" && widget)
        throw new BrowserRequired(url, "Datanodes asks a human check. Open the source, then enter its final file URL.");
      const seconds = Math.min(Math.max(Number(attribute(count, ":countdown")) || 0, 0), DATANODES_MAX_WAIT_S);
      if (seconds) {
        debug(`[sources] datanodes ${code} - waiting its ${seconds} s countdown`);
        await pause(seconds * 1e3, signal);
        if (signal?.aborted) throw new Error("Cancelled.");
      }
      const fields = {
        op: "download2",
        id: code,
        rand: attribute(count, "rand") || "",
        referer: attribute(count, "referer") || url,
        method_free: decode(attribute(count, "free-method") || ""),
        method_premium: decode(attribute(count, "premium-method") || ""),
        g_captch__a: "1"
      };
      const token = attribute(count, "dl-token");
      if (token) fields.dl_token = token;
      // The second post is asked here rather than through request(): a busy answer is the host
      // asking for a wait, not a check, so it is waited out (5 s, 15 s, 30 s, or its own
      // Retry-After) before the browser is told anything.
      const ask = () => http.request(`${page.origin}/download`, {
        maxBytes: 1024 * 1024,
        signal,
        method: "POST",
        followRedirects: false,
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "*/*", Origin: page.origin, Referer: `${page.origin}/download`, "X-Dn-Dl": "1" },
        body: formBody(fields)
      });
      const busy = busyAnswer;
      let next = await ask();
      for (let attempt = 0; busy(next.status) && attempt < BUSY_WAITS_MS.length; attempt += 1) {
        const said = Number(next.headers?.["retry-after"]);
        const wait = said > 0 ? Math.min(said, 300) * 1e3 : BUSY_WAITS_MS[attempt];
        console.log("[sources] datanodes", code, `- the host is busy (HTTP ${next.status}); waiting ${wait / 1e3} s`);
        await pause(wait, signal);
        if (signal?.aborted) throw new Error("Cancelled.");
        next = await ask();
      }
      if (next.status === 404 || next.status === 410) throw new Error(`Source unavailable: HTTP ${next.status}. Choose another source.`);
      // A refusal and a rate limit that outlived the waits read the same here as on FileKeeper's
      // and Rootz's pages: the console's browser is the way past them.
      if (next.status === 401 || next.status === 403 || next.status === 429) throw new BrowserRequired(url);
      const gateway = `${page.origin}/download`;
      const location2 = next.headers?.location;
      let file = "";
      if (location2) {
        try {
          file = absolute(location2, gateway);
        } catch {
          // An address the parser refuses (or an insecure one) is not followed: the answer below
          // says so, and the browser stays the way out.
          file = "";
        }
      }
      console.log("[sources] datanodes", code, `answered HTTP ${next.status}`, file ? `with ${webURL(file).host}` : location2 ? "with an address the app will not follow" : "without a file");
      if (!file) {
        const body = await next.text();
        // The host's own success answer is JSON with the file's address percent-encoded inside,
        // which its page reads with decodeURIComponent before going to the file (read off the
        // host's own script, 2026-12-28): a name with a space in it comes back as %20, which is
        // the address the file is served at.
        try {
          const said = JSON.parse(body);
          if (said?.url) file = absolute(decodeURIComponent(said.url).replace(/ /g, "%20"), gateway);
        } catch {
          // Not JSON, or an address the parser refuses: the answer is read as the page it is, below.
        }
        const candidate = anchor(body, "download-link") || anchor(body, "downloadbtn") || anchor(body, "downloadButton") || anchor(body, "direct-link");
        if (!file && candidate) {
          try {
            file = absolute(candidate, gateway);
          } catch {
            file = "";
          }
        }
        // The host's own refusal, in JSON: the check was required and not passed, or the token
        // ran out. Either way the browser can answer it and this resolver cannot.
        if (!file && /"error"\s*:/.test(body)) throw new BrowserRequired(url, "Datanodes refused the request. Open the source, then enter its final file URL.");
        if (!file && !(next.status >= 200 && next.status < 400)) throw new Error(`Provider HTTP ${next.status}.`);
        if (!file) throw new Error("Source unavailable: Datanodes gave no file. Choose another source.");
      }
      const head = await request(file, { method: "HEAD", signal });
      if (htmlResponse(head) || head.status >= 300) throw new BrowserRequired(url);
      const bytes = Number(head.headers?.["content-length"]);
      return { url: webURL(head.url || file).url, rejectHtml: true, ...Number.isSafeInteger(bytes) && bytes > 0 ? { expectedBytes: bytes } : {} };
    }
    async function resolve2(release, { signal, directURL } = {}) {
      if (directURL) return direct(directURL, signal);
      const url = release.browserUrl || release.url;
      const kind = sourceKind(release);
      if (kind === "unavailable") throw new Error("Source unavailable: no download URL.");
      if (kind === "direct") return { url: webURL(url).url, rejectHtml: true };
      if (kind === "manifest") throw new Error("Split manifests must be resolved by the queue.");
      // Buzzheavier's pages sit behind a Cloudflare check only a browser passes (403 to the app,
      // 2026-10-17): its file link is captured from the console's browser.
      if (kind === "browser" || kind === "buzzheavier") throw new BrowserRequired(url);
      if (kind === "datanodes") return dataNodes(url, signal);
      if (kind === "filekeeper") return fileKeeper(url, signal);
      if (kind === "rootz") return rootz(url, signal);
      if (kind === "mocha") return mocha(url, signal);
      if (kind === "akirabox") return akirabox(url, signal);
      if (kind === "fichier") return fichier(url, signal);
      const response = await request(url, { signal });
      const base = response.url || url;
      if (response.headers?.["content-disposition"]?.includes("attachment")) return direct(base, signal);
      const html = await response.text();
      let candidate;
      if (kind === "mediafire") candidate = anchor(html, "downloadButton");
      if (kind === "vikingfile") candidate = anchor(html, "download-link");
      if (!candidate) throw new BrowserRequired(url);
      return direct(absolute(candidate, base), signal);
    }
    return { resolve: resolve2 };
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
