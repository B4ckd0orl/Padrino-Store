// reconstructed from the esbuild bundle in eboot.bin

import { sourceKind, webURL } from './download-sources.js';

  var VIKING_PREFIX = "https://vikingfile.com/d/";
  // The file page a LinkVault vault opens; the capture's page mode returns it.
  var VIKING_PAGE_PREFIX = "https://vikingfile.com/f/";
  var VIKING_PREFIXES = [VIKING_PREFIX, "https://vik1ngfile.site/d/", "https://vik1ngf1le.online/d/"];
  // Vikingfile hands each file to one of its own servers (ar., am., zo. ... .vikingfile.com, seen
  // 2026-10-18): a route on any of their subdomains is their own. A link a download node served
  // matched none of the /d/ prefixes above and was refused as another file's -- which node serves a
  // file is Vikingfile's own choice, so some files captured and their twins never did (2026-12-20).
  var VIKING_HOSTS = ["vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online"];
  var vikingHost = (host) => VIKING_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  var vikingPath = (url) => {
    const prefix = VIKING_PREFIXES.find((item) => url.startsWith(item));
    if (prefix) return url.slice(prefix.length);
    try {
      const { host, path } = webURL(url);
      return vikingHost(host) && path.startsWith("/d/") ? path.slice(3) : "";
    } catch {
      return "";
    }
  };
  function entity(text) {
    return text.replace(/&(?:amp|quot|apos|lt|gt|#39|#(\d+)|#x([a-f0-9]+));/gi, (all, decimal, hex) => {
      if (decimal || hex) {
        const code = parseInt(decimal || hex, decimal ? 10 : 16);
        return code <= 1114111 ? String.fromCodePoint(code) : all;
      }
      return { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&#39;": "'", "&lt;": "<", "&gt;": ">" }[all.toLowerCase()] ?? all;
    });
  }
  function element(html, id) {
    const pattern = new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/\\1\\s*>`, "i");
    return entity(pattern.exec(html)?.[2].replace(/<[^>]*>/g, "").trim() || "");
  }
  var usableFilename = (filename) => Boolean(filename) && encodeURIComponent(filename).replace(/%[a-f0-9]{2}|./gi, "x").length <= 160 && !/[\/\\\x00-\x1f\x7f]/.test(filename) && !filename.includes("..");
  function vikingMetadata(html, expectedBytes) {
    const filename = element(html, "filename");
    if (!usableFilename(filename))
      throw new Error("Vikingfile did not expose a usable filename. Enter the final file link.");
    const size = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|TB|KiB|MiB|GiB|TiB)$/i.exec(element(html, "size"));
    if (!size && !expectedBytes) throw new Error("Vikingfile did not expose a file size. Enter the final file link.");
    return { filename, expectedBytes: size ? null : expectedBytes || null, displaySize: size ? {
      value: Number(size[1]),
      precision: (size[1].split(".")[1] || "").length,
      unit: size[2].toUpperCase()
    } : null };
  }
  // Two spellings of one file name are the same file: the page writes it, the link serves it and
  // the server's own header names it with their own case and their own runs of spaces, never a
  // different file. Compared as they read, not as they are written.
  var sameName = (a, b) => String(a ?? "").trim().replace(/\s+/g, " ").toLowerCase() === String(b ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  function matchingVikingURL(url, filename) {
    try {
      webURL(url);
      const path = vikingPath(url);
      if (!/^[a-z0-9]{10}\/[^/?#]+$/i.test(path)) return false;
      const name = path.slice(11);
      // A form encoding writes a space as a literal "+" (the capture accepts it the same way); an
      // encoded plus, %2B, stays a plus either way.
      return sameName(decodeURIComponent(name), filename) || sameName(decodeURIComponent(name.replace(/\+/g, "%20")), filename);
    } catch {
      return false;
    }
  }
  var CATALOG_SLACK = 2 ** 30;
  function matchingSize(bytes, metadata) {
    // A declared size that is a little off is not a different file: hosts round it and pages carry
    // a stale one. Only a size far from what was declared is refused.
    if (metadata.expectedBytes) return Math.abs(bytes - metadata.expectedBytes) <= Math.max(2 ** 21, metadata.expectedBytes / 100);
    if (!metadata.displaySize) return !metadata.catalogBytes || Math.abs(bytes - metadata.catalogBytes) <= CATALOG_SLACK;
    const { value, precision, unit } = metadata.displaySize;
    const power = { B: 0, KB: 1, KIB: 1, MB: 2, MIB: 2, GB: 3, GIB: 3, TB: 4, TIB: 4 }[unit];
    return (unit.includes("I") ? [1024] : [1e3, 1024]).some((base) => Math.abs(bytes / base ** power - value) <= 0.5 * 10 ** -precision);
  }
  function transferURL(url) {
    const parsed = webURL(url);
    // Vikingfile hands each file to one of its own servers (ar., am., zo. ... .vikingfile.com, seen
    // 2026-10-18): any of its subdomains is its own. Its files also sit on OVH S3 in whichever
    // region Vikingfile serves from (bhs until 2026-12-20, sbg after): the bucket's region is
    // Vikingfile's own choice, so any io.cloud.ovh.net host serves its file.
    const own = ["vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online"].some((domain) => parsed.host === domain || parsed.host.endsWith(`.${domain}`));
    if (!url.startsWith("https://") || parsed.origin !== `https://${parsed.host}` || parsed.path.includes("#") || !(own || parsed.host.endsWith(".io.cloud.ovh.net") || parsed.host.endsWith(".r2.cloudflarestorage.com"))) {
      // The host only, never the path or query: those carry the file's signed token.
      console.log("[browser-capture] download host refused:", parsed.origin);
      throw new Error("Captured file redirected to an unsupported download host.");
    }
    return url;
  }
  async function rangeProbe(http, url, signal) {
    for (let redirects = 0; redirects <= 5; redirects++) {
      const response = await http.request(transferURL(url), {
        method: "GET",
        headers: { Range: "bytes=0-0" },
        signal,
        maxBytes: 8192,
        followRedirects: false
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) return response;
      const location2 = response.headers?.location;
      if (!location2 || redirects === 5) throw new Error("Captured file exceeded its redirect limit.");
      url = location2.startsWith("/") && !location2.startsWith("//") ? webURL(url).origin + location2 : location2;
    }
  }
  async function validateVikingCapture(http, url, metadata, signal) {
    // Five checks, each saying which one refused: they were one sentence between them, so a capture
    // that failed on the console could not say whether the link was gone, the page had answered
    // instead of the file, the size was another file's or the response carried no identity at all
    // (2026-12-29). Every sentence is one the queue already words elsewhere, so the row reads the
    // same as it does for the same answer from any other host.
    if (!matchingVikingURL(url, metadata.filename)) throw new Error("Captured link does not match the selected file.");
    const response = await rangeProbe(http, url, signal);
    // A link the host no longer serves: the catalog's own /d/ routes all answered 404 when asked
    // (five of five, 2026-12-29), and "failed validation or expired, reopen the page" sent the
    // player back to a page that was never the problem. The status says what to do, as it does
    // everywhere else: gone is another source, a busy host is a wait.
    if (!response.ok) throw new Error(`Captured link answered HTTP ${response.status}. Choose another source.`);
    const type = String(response.headers?.["content-type"] || "");
    // The page answering where the file should be, named before the range: a host that serves its
    // page does it with 200, and "does not serve a byte range" would have pointed the wrong way.
    if (/html/i.test(type)) throw new Error("This link opens a web page, not the file. Choose another source.");
    if (/json|xml|text\//i.test(type)) throw new Error("Captured link answered a document, not the file. Reopen the page and retry.");
    if (response.status !== 206) throw new Error("Captured file does not serve a byte range. Reopen the page and retry.");
    if (Number(response.headers?.["content-length"]) !== 1) throw new Error("Captured file did not serve the byte it was asked for. Reopen the page and retry.");
    if ((await response.text()).length !== 1) throw new Error("Captured file did not serve the byte it was asked for. Reopen the page and retry.");
    const range = /^bytes 0-0\/(\d+)$/i.exec(response.headers?.["content-range"] || "");
    const bytes = Number(range?.[1]);
    if (!Number.isSafeInteger(bytes) || bytes <= 0) throw new Error("Captured file did not say how large it is. Reopen the page and retry.");
    if (!matchingSize(bytes, metadata)) throw new Error("Captured file is not the size of the selected release. Reopen the page and retry.");
    const disposition = response.headers?.["content-disposition"];
    if (disposition) {
      const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
      const plain2 = /filename=(?:"([^"]+)"|([^;]+))/i.exec(disposition);
      const filename = encoded ? decodeURIComponent(encoded) : plain2?.[1] || plain2?.[2]?.trim();
      if (filename && !sameName(filename, metadata.filename)) throw new Error("Captured response names a different file.");
    }
    const etag = response.headers?.etag;
    const lastModified = response.headers?.["last-modified"];
    // A last-modified that does not parse as a date is not one: the identity check needs a real
    // value, not just a header of any length.
    if (!/^"[^"\x00-\x20\x7f]*"$/.test(etag || "") && !(typeof lastModified === "string" && Number.isFinite(Date.parse(lastModified))))
      throw new Error("Captured file has no stable identity. Reopen the page and retry.");
    return { url, expectedBytes: bytes };
  }
  async function describeVikingCapture(http, release, signal) {
    // The catalog's link carries a #fragment naming the file: it is cosmetic, never part of the
    // address the page is read from.
    const url = (release.browserUrl || release.url || "").split("#")[0];
    const page2 = webURL(url);
    if (!vikingHost(page2.host) || !/^\/f\/[a-z0-9]{10}$/i.test(page2.path))
      throw new Error("Unsupported Vikingfile page. Enter the final file link.");
    const response = await http.request(url, { signal, maxBytes: 1024 * 1024 });
    if (!response.ok) throw new Error(`Vikingfile metadata HTTP ${response.status}. Enter the final file link.`);
    return vikingMetadata(await response.text(), release.sizeBytes);
  }
  // A Vikingfile file page, /f/<10-character id>, on any of its mirrors: the page a LinkVault vault
  // opens, whose public metadata then names the file.
  function vikingFilePage(url) {
    try {
      const page2 = webURL(String(url || "").split("#")[0]);
      return vikingHost(page2.host) && /^\/f\/[a-z0-9]{10}$/i.test(page2.path);
    } catch {
      return false;
    }
  }
  function vikingLinkPage(release) {
    const url = release.browserUrl || release.url || "";
    return sourceKind(release) === "browser" && /viki/i.test(`${release.label || ""} ${url.includes("#") ? url.slice(url.indexOf("#")) : ""}`);
  }
  function linkPageMetadata(release) {
    return {
      filename: "",
      part: Number(/\bpart\s*(\d+)\b/i.exec(release.label || release.volume || "")?.[1]) || null,
      expectedBytes: null,
      displaySize: null,
      catalogBytes: release.sizeBytes || null
    };
  }
  // A vault's record may stand for one part of a set; the page it opened has to be that part.
  function requirePart(part, filename) {
    if (part && !new RegExp(`part[\\s._-]*0*${part}(?!\\d)`, "i").test(filename))
      throw new Error(`Captured file is not part ${part}. Reopen the page and download that part.`);
  }

export { VIKING_PAGE_PREFIX, VIKING_PREFIX, describeVikingCapture, linkPageMetadata, requirePart, validateVikingCapture, vikingFilePage, vikingLinkPage };
