// The services that prepare a file link on their own servers (Real-Debrid, TorBox, Premiumize): a
// page that needs the console's browser for the player alone (Vikingfile's own ad wall, a host's
// check) becomes a direct link the queue downloads like any other, with no capture at all. This
// is how Overdrive resolves its gated sources; the flows follow each service's documented API,
// written from its realdebrid.js, torbox.js and premiumize.js (2026-12-20).
//
// The token is the player's own, typed once in Settings and kept in settings.json on the console
// (state/saved.js); the link goes to the service the player chose and nowhere else. With no
// service set up, `unrestricted` resolves to null and the browser capture runs as it always did.
//
// A service that cannot prepare the link throws a message worth showing; the callers log it and
// fall back to the capture, so a refused token never costs the download its one working route.

import { FileSystem } from '@ps5-react/core';
import { isRecord, readJSON } from './read-json.js';

  var API = {
    realdebrid: "https://api.real-debrid.com/rest/1.0",
    torbox: "https://api.torbox.app/v1/api",
    premiumize: "https://www.premiumize.me/api"
  };
  var SERVICES = ["realdebrid", "torbox", "premiumize"];
  // A cached file is ready in seconds; one the service has to fetch gets this long before the
  // capture takes the download back (it keeps fetching in the meantime, so a later press is quick).
  var WAIT_MS = 60e3;
  var FIRST_MS = 2e3;
  var THEN_MS = 5e3;
  var MAX_BYTES = 256 * 1024;

  // The player's own setup, beside the other rows in settings.json. Read and written the way
  // state/saved.js keeps that file (one atomic replace), so a settings file from before this
  // existed reads as no service at all.
  function loadResolver() {
    const settings = readJSON(FileSystem, `${FileSystem.dataDir}/padrino-store/settings.json`, {}, isRecord,
      (message) => console.log(`padrino: settings: ${message}`));
    return settings.resolver && typeof settings.resolver === "object" ? settings.resolver : {};
  }
  function saveResolver(next) {
    const settings = readJSON(FileSystem, `${FileSystem.dataDir}/padrino-store/settings.json`, {}, isRecord, () => {});
    const { resolver, ...rest } = settings;
    // A service switched off keeps its token: turning it on again is one press, not a re-type
    // (2026-12-20).
    const kept = next ? { ...rest, resolver: next } : rest;
    try {
      FileSystem.mkdir(`${FileSystem.dataDir}/padrino-store`, { recursive: true });
      FileSystem.writeFile(`${FileSystem.dataDir}/padrino-store/settings.json.tmp`, JSON.stringify(kept));
      FileSystem.rename(`${FileSystem.dataDir}/padrino-store/settings.json.tmp`, `${FileSystem.dataDir}/padrino-store/settings.json`);
    } catch (error) {
      console.log(`padrino: settings not saved: ${error.message}`);
    }
    return next || {};
  }

  function baseName(value) {
    const text = String(value ?? "");
    return text.slice(text.lastIndexOf("/") + 1) || text;
  }

  // Real-Debrid answers HTTP errors with { error, error_code }, TorBox with { error, detail } and
  // Premiumize with { status, message }: one message per service's own words, so a user's log
  // names the call that failed and why.
  function message(service, json, status) {
    const error = String(json?.error ?? "").trim();
    const detail = String(json?.detail ?? "").trim();
    const words = `${error} ${detail} ${String(json?.message ?? "")}`;
    if (service === "realdebrid") {
      const code = Number(json?.error_code) || 0;
      if (status === 401 || code === 8 || /bad_token/i.test(error))
        return "Real-Debrid rejected the token. Enter it again in Settings.";
      if (code === 9 || code === 14 || /permission_denied|account_locked/i.test(error))
        return "Real-Debrid refused the account: it is locked or not premium.";
      if (code === 24 || /unavailable_file|file_unavailable/i.test(error))
        return "Real-Debrid has that file unavailable.";
      if (status === 429 || code === 34 || /too_many_requests/i.test(error))
        return "Real-Debrid is rate limiting the token. Try again in a minute.";
      return error ? `Real-Debrid: ${error}${code ? ` (code ${code})` : ""}.` : `Real-Debrid answered HTTP ${status}.`;
    }
    if (service === "torbox") {
      if (/BAD_TOKEN|AUTH_ERROR|BAD_API_KEY|INVALID_TOKEN/i.test(words))
        return "TorBox rejected the API key. Enter it again in Settings.";
      // A free plan gets 403 PLAN_RESTRICTED from web downloads: the key is good, so asking for it
      // again would send the player in a circle.
      if (/PLAN_RESTRICTED|not available on your plan/i.test(words))
        return "TorBox's web downloads need a paid plan. Use another service or source.";
      if (/TOO_MANY|RATE_LIMIT/i.test(words)) return "TorBox is rate limiting the key. Try again in a minute.";
      return detail || (error ? `TorBox: ${error}.` : `TorBox answered HTTP ${status}.`);
    }
    if (status === 401 || status === 403 || /authentication failed|invalid api|api key/i.test(words))
      return "Premiumize rejected the API key. Enter it again in Settings.";
    if (/rate ?limit|too many requests/i.test(words))
      return "Premiumize is rate limiting the key. Try again in a minute.";
    const text = String(json?.message ?? "").trim().replace(/\.$/, "");
    return text ? `Premiumize: ${text}.` : `Premiumize answered HTTP ${status}.`;
  }

  // The service's own answer, as the record it is, or the error it names.
  async function call(http, service, token, path, { method = "GET", form, signal } = {}) {
    const response = await http.request(API[service] + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {})
      },
      body: form,
      maxBytes: MAX_BYTES,
      signal
    });
    let json = null;
    try {
      json = JSON.parse(await response.text());
    } catch {
      // A plain-text refusal is still a refusal; the status speaks for it below.
    }
    if (!response.ok || (json && (json.success === false || json.status === "error" || json.error))) {
      throw new Error(message(service, json, response.status));
    }
    return { json, status: response.status };
  }

  // The file to keep: the largest one a multi-file answer names, so a release's own .nfo or sample
  // is passed over.
  function pickContent(content) {
    let best = null;
    for (const item of Array.isArray(content) ? content : []) {
      const link = String(item?.link ?? item?.download ?? "");
      if (!/^https?:\/\//.test(link)) continue;
      const size = Number(item?.size ?? item?.sizeBytes ?? 0);
      if (!best || size > best.sizeBytes) best = { url: link, filename: baseName(item.name || item.filename), sizeBytes: size };
    }
    return best;
  }

  async function realdebrid(http, token, url, { signal } = {}) {
    const { json } = await call(http, "realdebrid", token, "/unrestrict/link", {
      method: "POST", form: `link=${encodeURIComponent(url)}`, signal
    });
    const direct = String(json?.download ?? "");
    if (!/^https?:\/\//.test(direct)) throw new Error("Real-Debrid gave no download link for the file.");
    return { url: direct, filename: baseName(json?.filename), sizeBytes: Number(json?.filesize) || 0 };
  }

  async function premiumize(http, token, url, { signal } = {}) {
    // directdl is Premiumize's own instant check: what it already holds comes back at once, and a
    // link it has not fetched says so (the capture takes the download back).
    const { json } = await call(http, "premiumize", token, "/directdl", {
      method: "POST", form: `src=${encodeURIComponent(url)}`, signal
    });
    const pick = pickContent(json?.content);
    if (pick) return pick;
    const reason = String(json?.message ?? (String(json?.status) === "success" ? "no file in the answer" : json?.status ?? "no reason"));
    throw new Error(`Premiumize is not ready for the file yet (${reason}). Try again in a minute.`);
  }

  // TorBox fetches what it is given and then hands out the link: create, wait for its own flag,
  // ask for the download address.
  async function torbox(http, token, url, { signal, wait, now } = {}) {
    const sleep = wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    const clock = now ?? Date.now;
    const created = await call(http, "torbox", token, "/webdl/createwebdownload", {
      method: "POST", form: `link=${encodeURIComponent(url)}`, signal
    });
    const item = Array.isArray(created.json?.data) ? created.json.data[0] : created.json?.data;
    const id = Number(item?.web_id ?? item?.webdownload_id ?? item?.id) || 0;
    if (!(id > 0)) throw new Error("TorBox took the link but named no download.");
    const end = clock() + WAIT_MS;
    let pause = FIRST_MS;
    let fileId = 0, ready = false;
    for (;;) {
      const { json } = await call(http, "torbox", token, `/webdl/mylist?id=${id}`, { signal });
      const list = Array.isArray(json?.data) ? json.data : [];
      const found = list.find((entry) => entry && (entry.id ?? entry.web_id ?? entry.webdownload_id) != null) ?? (list[0] || json?.data);
      const state = String(found?.download_state ?? found?.state ?? "");
      if (/^(error|failed|missingfiles|uploaderror|downloaderror)$/i.test(state))
        throw new Error(`TorBox could not fetch the file (${state}).`);
      fileId = Number(found?.file_id ?? (Array.isArray(found?.files) ? found.files[0]?.id : 0)) || 0;
      ready = Boolean(found?.download || found?.download_state === "completed" || /finish|done|complete/i.test(state));
      if (fileId && ready) break;
      if (clock() >= end) throw new Error("TorBox is still fetching the file. Try again in a minute.");
      await sleep(pause);
      pause = THEN_MS;
    }
    const { json } = await call(http, "torbox", token, `/webdl/requestdl?token=${encodeURIComponent(token)}&id=${id}&file_id=${fileId}`, { signal });
    const direct = String(json?.data?.download ?? json?.data?.url ?? "");
    if (!/^https?:\/\//.test(direct)) throw new Error("TorBox gave no download link for the file.");
    return { url: direct, filename: baseName(json?.data?.filename ?? json?.data?.name), sizeBytes: Number(json?.data?.size) || 0 };
  }

  var FLOW = { realdebrid, torbox, premiumize };

  /**
   * The link a service prepares, or null when the player set none up. A service that refuses or
   * cannot prepare the file throws its own message; the callers decide what to show.
   */
  async function unrestricted(source, settings = loadResolver(), { http, signal, wait, now } = {}) {
    const service = String(settings?.service ?? "");
    const token = String(settings?.token ?? "").trim();
    if (!SERVICES.includes(service) || !token || !http) return null;
    const link = source?.browserUrl || source?.url;
    if (!link) return null;
    const prepared = await FLOW[service](http, token, link, { signal, wait, now });
    console.log(`[link-resolver] ${service} prepared ${prepared.filename || "-"} (${prepared.sizeBytes || 0} bytes)`);
    return prepared;
  }

export { loadResolver, saveResolver, SERVICES, unrestricted };
