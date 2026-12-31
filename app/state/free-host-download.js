// A free host's own page carries the form its button posts: the file's code, the nonce the host gave
// it and the wait it counts down. This walks that published form for the app — no script of the page
// runs here and no cookie of the browser's is ever sent — and what only a person can do (a password,
// a captcha, a page with no form at all) is left to the console's browser, which has the page in
// front of it and can do it there.
//
// Written for this store from the host's own pages (asked 2026-12-30): FileKeeper answers /<code>
// with /download?f=, whose markup carries #download-countdown with data-code, data-rand,
// data-dl-token, data-referer, data-method, data-countdown and the two data-has-* flags, and the
// page's own script builds op=download2 out of exactly those fields.

import { debug } from "./debug-log.js";

// The wait the page counts down itself, and the longest one the app sits through: a countdown longer
// than this is the browser's to wait out, where the player can see what it is waiting for.
var WAIT_LIMIT_S = 60;
// How many times a link may lead to another address before the app stops following it.
var REDIRECT_HOPS = 5;

function createFreeHostResolver({ request, wait, label, webURL, absolute, attribute, decode, htmlResponse, BrowserRequired }) {
  // The countdown element the page renders for its own button, read from the markup itself: a page
  // that only assembles the widget in its scripts has nothing this resolver posts.
  function published(body) {
    const tag = (body.match(/<[a-z][^>]*>/gi) || []).find((value) => attribute(value, "id") === "download-countdown");
    if (!tag) return null;
    return {
      code: attribute(tag, "data-code") || "",
      rand: decode(attribute(tag, "data-rand") || ""),
      token: attribute(tag, "data-dl-token") || "",
      referer: decode(attribute(tag, "data-referer") || ""),
      method: decode(attribute(tag, "data-method") || ""),
      password: attribute(tag, "data-has-password") === "true",
      captcha: attribute(tag, "data-has-captcha") === "true",
      seconds: Number(attribute(tag, "data-countdown")) || 0,
    };
  }
  // Where an answer says the file is: its redirect, its JSON, or the anchor its own script would
  // click. An anchor pointing at "#" is the page's placeholder for a button, not a file.
  function candidate(body, base) {
    try {
      const said = JSON.parse(body);
      const value = typeof said?.url === "string" ? said.url : "";
      // The host's own JSON wraps the whole address in percent escapes; only that wrapper comes off,
      // so the escapes inside an ordinary signed address stay exactly as they are.
      if (value) return absolute(/^https%3a/i.test(value) ? decodeURIComponent(value) : value, base);
    } catch {
      // Not JSON: the answer is read as the page it is, below.
    }
    for (const tag of body.match(/<a\b[^>]*>/gi) || []) {
      const href = attribute(tag, "href");
      const id = attribute(tag, "id") || "";
      if (href && !href.startsWith("#") && /^(?:download-link|downloadbtn|downloadButton|direct-link)$/i.test(id))
        return absolute(href, base);
    }
    return null;
  }
  // The link has to prove it serves a file before the queue starts on it. A HEAD first: its own
  // length becomes the expected size, which the catalog's rounded sizes are not, and the engine holds
  // a download to that number exactly. A gateway that refuses the method (405) proves itself with
  // one bounded byte instead — 206 with the total size in Content-Range — and a page of HTML in
  // either answer is the browser's to look at, never a file to start downloading.
  async function validate(file, signal) {
    let target = file;
    for (let hop = 0; hop <= REDIRECT_HOPS; hop++) {
      let head = null;
      let held = null;
      try {
        head = await request(target, { method: "HEAD", signal });
      } catch (error) {
        // A refusal of the method itself is answered below with a ranged GET; every other answer
        // (a dead file, the host's own check, a source left alone) stands as it was said.
        if (error instanceof BrowserRequired || !/\bHTTP (?:405|501)\b/.test(String(error.message))) throw error;
      }
      if (head) {
        const place = head.headers?.location;
        if (head.status >= 300 && head.status < 400 && place) {
          target = absolute(place, target);
          continue;
        }
        if (head.ok) {
          if (htmlResponse(head)) throw new BrowserRequired(file);
          const bytes = Number(head.headers?.["content-length"]);
          if (Number.isSafeInteger(bytes) && bytes > 0)
            return { url: webURL(head.url || target).url, rejectHtml: true, expectedBytes: bytes };
          // The file itself, but named no length: the range below asks for it, and when no answer
          // gives it either, the file is had without it, as it was before.
          held = { url: webURL(head.url || target).url, rejectHtml: true };
        }
      }
      let ranged = null;
      try {
        ranged = await request(target, { method: "GET", signal, maxBytes: 8192, headers: { Range: "bytes=0-0" } });
      } catch (error) {
        // The same rule as the HEAD above: a refusal of the method is not the file's answer.
        if (error instanceof BrowserRequired || !/\bHTTP (?:405|501)\b/.test(String(error.message))) throw error;
      }
      if (ranged) {
        const place = ranged.headers?.location;
        if (ranged.status >= 300 && ranged.status < 400 && place) {
          target = absolute(place, target);
          continue;
        }
        const total = Number(/^bytes 0-0\/(\d+)$/i.exec(ranged.headers?.["content-range"] || "")?.[1]);
        const body = await ranged.text();
        if (ranged.ok && ranged.status === 206 && !htmlResponse(ranged) && Number.isSafeInteger(total) && total > 0 && body.length === 1)
          return { url: webURL(ranged.url || target).url, rejectHtml: true, expectedBytes: total };
      }
      if (held) return held;
      throw new BrowserRequired(file);
    }
    throw new BrowserRequired(file, "The host kept sending the app to another address. Choose another source.");
  }
  async function resolve(url, signal) {
    const page = webURL(url);
    const code = /^\/([a-z0-9]{12})(?:[/?]|$)/i.exec(page.path)?.[1];
    if (!code) throw new BrowserRequired(url);
    // The page itself, read for what its own button posts. Nothing of its scripts runs here and no
    // cookie of the browser's is sent: the form goes to the file's own address, which needs none.
    const landing = await request(url, { signal });
    const said = published(await landing.text());
    // A page without that element is a page for a person: what it wants, the browser can say while
    // it is looking at the page, and nothing of it is guessed here.
    if (!said) throw new BrowserRequired(url);
    // The page speaks for the file the app asked for, or it speaks for another one.
    if (said.code && said.code !== code) throw new BrowserRequired(url);
    if (said.password || said.captcha)
      throw new BrowserRequired(url, `${label} keeps this file behind ${said.password ? "a password" : "a human check"}. Open the source, then enter its final file URL.`);
    if (said.seconds > WAIT_LIMIT_S) throw new BrowserRequired(url);
    if (said.seconds > 0) {
      debug(`[sources] ${label} ${code} - waiting its ${said.seconds} s countdown`);
      await wait(said.seconds * 1e3, signal);
      if (signal?.aborted) throw new Error("Cancelled.");
    }
    // The fields the page's own script builds, in its own words: a nonce or a token the host has
    // added to the form since is read here rather than left out of a body written by hand.
    const fields = {
      op: "download2",
      id: code,
      rand: said.rand,
      dl_token: said.token,
      referer: said.referer,
      method_free: said.method || "Free download",
      down_direct: "1",
    };
    const next = await request(url, {
      signal,
      method: "POST",
      followRedirects: false,
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: page.origin, Referer: url },
      body: Object.entries(fields).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value ?? "")}`).join("&"),
    });
    const place = next.headers?.location;
    const file = place ? absolute(place, url) : candidate(await next.text(), url) || "";
    debug(`[sources] ${label} ${code} - answered HTTP ${next.status} ${file ? `with ${webURL(file).host}` : "without a file"}`);
    if (!file) throw new Error(`Source unavailable: ${label} gave no file. Choose another source.`);
    return validate(file, signal);
  }
  return resolve;
}

export { createFreeHostResolver };
