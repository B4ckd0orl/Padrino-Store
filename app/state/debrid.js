// Debrid services: a hoster's page link goes to the service the player pays for (Real-Debrid,
// AllDebrid, TorBox or Premiumize), which answers a direct link from its own servers, and the
// download takes that link instead of the hoster's slow or gated one. The resolver here is asked
// before any host's own rules (download-sources.js resolveCore): with no key set, a host the service
// does not carry, or a service that says no, it answers null and the download goes on as it always
// did. It throws only for a cancel. The key travels in one place, the service's own API over HTTPS,
// and never reaches a log line.
//
// API shapes checked against the services' own documentation on 2026-12-13:
//   Real-Debrid  https://api.real-debrid.com/        REST 1.0: POST /unrestrict/link, GET /user, GET /hosts/domains
//   AllDebrid    https://docs.alldebrid.com/          v4: POST /link/unlock, POST /link/delayed, GET /user, GET /hosts/domains
//   TorBox       https://api-docs.torbox.app/         v1: POST /webdl/createwebdownload, GET /webdl/mylist, GET /webdl/requestdl, GET /user/me, GET /webdl/hosters
//   Premiumize   https://www.premiumize.me/api        POST /transfer/directdl, GET /account/info, GET /services/list

import { webURL } from './download-sources.js';

  var FORM = "application/x-www-form-urlencoded";
  var JSON_BYTES = 1024 * 1024;
  var encode = (fields) => Object.entries(fields).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
  var isHost = (host, domain) => host === domain || host.endsWith(`.${domain}`);
  var hostOf = (url) => webURL(url).host.replace(/^www\./, "");
  // Hosts the store already downloads from at full speed: a service in between would only add a wait.
  var FAST = ["github.com", "githubusercontent.com", "b4ckd0orl.github.io"];

  // Why the service said no. `retryable` marks an answer that may change in a while (a busy host, a
  // file still being fetched); the download falls back to the hoster's own link either way.
  // Where an error that is not the service's own answer came from (a TypeError in this code on the
  // console's engine, say): its message and the first frame of its stack, for the row and the log.
  function describeFailure(error) {
    const frame = String(error?.stack || "").split("\n").map((line) => line.trim()).find((line) => line.startsWith("at "));
    return `${error?.message || error}${frame && !(error instanceof DebridError) ? ` (${frame})` : ""}`;
  }
  var DebridError = class extends Error {
    constructor(message, { code = null, retryable = false } = {}) {
      super(message);
      this.name = "DebridError";
      this.code = code;
      this.retryable = retryable;
    }
  };

  var defaultPause = (ms, signal) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  var cancelled = (signal) => {
    if (signal?.aborted) throw new Error("Cancelled.");
  };
  var bytes = (value) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 ? n : void 0;
  };
  // The day a premium account runs out, as "YYYY-MM-DD", from the seconds since the epoch the services
  // give (AllDebrid, Premiumize) or the ISO date string (Real-Debrid, TorBox). Date's own formatting is
  // not used: the console's engine ships without Date.prototype.toISOString (a 1.57.1 key check failed
  // on it), so the civil date is worked out from the day count by hand (Howard Hinnant's algorithm).
  var civilDate = (seconds) => {
    const days = Math.floor(seconds / 86400) + 719468;
    const era = Math.floor(days / 146097);
    const doe = days - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const month = mp < 10 ? mp + 3 : mp - 9;
    const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
    const pad = (n) => String(n).padStart(2, "0");
    return `${year}-${pad(month)}-${pad(day)}`;
  };
  var timestamp = (value) => {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return civilDate(n);
    return null;
  };
  // Whether a moment the services name (seconds since the epoch, or an ISO date) is still ahead.
  var ahead = (value) => {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n * 1e3 > Date.now();
    const day = timestamp(value);
    return Boolean(day) && day > civilDate(Date.now() / 1e3);
  };

  async function json(http, url, options) {
    const response = await http.request(url, { maxBytes: JSON_BYTES, ...options });
    let body = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, ok: response.ok, body };
  }

  // Real-Debrid: HTTP 4xx with {error, error_code}; the numeric codes name the cause.
  var RD = "https://api.real-debrid.com/rest/1.0";
  var RD_CODES = {
    8: ["The Real-Debrid key was refused.", false],
    9: ["Real-Debrid refused: permission denied (account locked?).", false],
    16: ["Real-Debrid does not support this host.", false],
    17: ["Real-Debrid: this host is in maintenance.", true],
    18: ["Real-Debrid: the daily limit for this host is reached.", true],
    19: ["Real-Debrid: this host is temporarily unavailable.", true],
    20: ["Real-Debrid: this host needs a premium account.", false],
    21: ["Real-Debrid: too many active downloads.", true],
    22: ["Real-Debrid: this IP address is not allowed.", false],
    23: ["Real-Debrid: traffic exhausted.", true],
    24: ["Real-Debrid: the file is unavailable on the host.", false],
    34: ["Real-Debrid: too many requests.", true],
    35: ["Real-Debrid refused the file.", false],
    36: ["Real-Debrid: fair usage limit reached.", true]
  };
  var realdebrid = {
    id: "realdebrid",
    name: "Real-Debrid",
    site: "real-debrid.com/apitoken",
    domains: ["1fichier.com", "mediafire.com", "rapidgator.net", "rg.to", "mega.nz", "turbobit.net"],
    auth: (key) => ({ Authorization: `Bearer ${key}` }),
    async hosts(http) {
      const { body } = await json(http, `${RD}/hosts/domains`);
      return Array.isArray(body) ? body : [];
    },
    refusal(status, body) {
      const code = Number(body?.error_code);
      const known = RD_CODES[code];
      if (known) return new DebridError(known[0], { code, retryable: known[1] });
      if (status === 401) return new DebridError("The Real-Debrid key was refused.", { code: 401 });
      if (status === 403) return new DebridError("Real-Debrid refused: permission denied.", { code: 403 });
      return new DebridError(`Real-Debrid answered HTTP ${status}${body?.error ? ` (${body.error})` : ""}.`, { code: status, retryable: status === 429 || status >= 500 });
    },
    async unlock(http, key, url, { signal }) {
      const { status, ok, body } = await json(http, `${RD}/unrestrict/link`, {
        method: "POST",
        signal,
        headers: { ...this.auth(key), "Content-Type": FORM },
        body: encode({ link: url })
      });
      if (!ok || !body?.download) throw this.refusal(status, body);
      return { url: webURL(body.download).url, filename: body.filename || null, expectedBytes: bytes(body.filesize) };
    },
    async account(http, key, { signal } = {}) {
      const { status, ok, body } = await json(http, `${RD}/user`, { signal, headers: this.auth(key) });
      if (!ok || !body?.username) throw this.refusal(status, body);
      return { user: body.username, premium: body.type === "premium" && Number(body.premium) > 0, until: body.type === "premium" ? timestamp(body.expiration) : null };
    }
  };

  // AllDebrid: HTTP 200 with {status: "error", error: {code, message}}; a link that takes time comes
  // back as a delayed id to poll, five seconds apart as the docs ask.
  var AD = "https://api.alldebrid.com/v4";
  var AD_RETRYABLE = /* @__PURE__ */ new Set(["LINK_HOST_UNAVAILABLE", "LINK_TOO_MANY_DOWNLOADS", "LINK_HOST_FULL", "LINK_HOST_LIMIT_REACHED", "LINK_TEMPORARY_UNAVAILABLE", "MAINTENANCE"]);
  var AD_DELAY_MS = 5e3;
  var alldebrid = {
    id: "alldebrid",
    name: "AllDebrid",
    site: "alldebrid.com/apikeys",
    domains: ["1fichier.com", "mediafire.com", "rapidgator.net", "rg.to", "mega.nz", "turbobit.net"],
    auth: (key) => ({ Authorization: `Bearer ${key}` }),
    async hosts(http) {
      const { body } = await json(http, `${AD}/hosts/domains`);
      return Array.isArray(body?.data?.hosts) ? body.data.hosts : [];
    },
    refusal(status, body) {
      const code = body?.error?.code;
      if (code) return new DebridError(`AllDebrid: ${body.error.message || code}`, { code, retryable: AD_RETRYABLE.has(code) });
      return new DebridError(`AllDebrid answered HTTP ${status}.`, { code: status, retryable: status === 429 || status >= 500 });
    },
    async call(http, key, path, fields, signal) {
      const { status, ok, body } = await json(http, `${AD}/${path}`, { method: "POST", signal, headers: { ...this.auth(key), "Content-Type": FORM }, body: encode(fields) });
      if (!ok || body?.status !== "success" || !body.data) throw this.refusal(status, body);
      return body.data;
    },
    async unlock(http, key, url, { signal, pause, now, deadline }) {
      const data = await this.call(http, key, "link/unlock", { link: url }, signal);
      const filename = data.filename || null;
      const expectedBytes = bytes(data.filesize);
      let link = data.link;
      if (!link && data.delayed) {
        for (;;) {
          if (now() >= deadline) throw new DebridError("AllDebrid is still preparing the link.", { code: "DELAYED", retryable: true });
          await pause(AD_DELAY_MS, signal);
          cancelled(signal);
          const delayed = await this.call(http, key, "link/delayed", { id: data.delayed }, signal);
          if (delayed.status === 2 && delayed.link) {
            link = delayed.link;
            break;
          }
          if (delayed.status === 3) throw new DebridError("AllDebrid could not generate the link.", { code: "DELAYED_FAILED" });
        }
      }
      if (!link) throw new DebridError("AllDebrid answered without a link.", { code: "NO_LINK" });
      return { url: webURL(link).url, filename, expectedBytes };
    },
    async account(http, key, { signal } = {}) {
      const { status, ok, body } = await json(http, `${AD}/user`, { signal, headers: this.auth(key) });
      const user = body?.data?.user;
      if (!ok || body?.status !== "success" || !user?.username) throw this.refusal(status, body);
      return { user: user.username, premium: Boolean(user.isPremium), until: user.isPremium ? timestamp(user.premiumUntil) : null };
    }
  };

  // TorBox fetches the file onto its own servers first: the request answers an id, the list says when
  // the file is present, then a link is asked for it. A file TorBox already holds (someone asked for it
  // before) is present at once; one it has to fetch takes as long as the hoster gives it, and past the
  // wait here the download falls back to the hoster while TorBox goes on fetching, so the next ask
  // finds it ready.
  var TB = "https://api.torbox.app/v1/api";
  var TB_POLL_MS = 3e3;
  var TB_RETRYABLE = /* @__PURE__ */ new Set(["ACTIVE_LIMIT", "DOWNLOAD_LIMIT_REACHED", "DAILY_BANDWIDTH_LIMIT_EXCEEDED", "RATE_LIMIT_EXCEEDED", "COOLDOWN_LIMIT", "MONTHLY_LIMIT", "TEMPORARILY_DISABLED", "DOWNLOAD_SERVER_ERROR", "DOWNLOAD_SERVER_OFFLINE", "NO_SERVERS_AVAILABLE_ERROR", "AUTH_UNAVAILABLE", "DATABASE_ERROR", "UNKNOWN_ERROR"]);
  var TB_FAILED = /fail|error|cancel|missing|deleted|expired/i;
  // Creating a web download is limited to 60 an hour per key, and a link asked for twice answers
  // "already queued" (DIFF_ISSUE) instead of the item: the list is read for it then, so a download that
  // fell back while TorBox was still fetching picks the finished item up on its next try.
  var TB_LIST_PAGE = 500;
  var torbox = {
    id: "torbox",
    name: "TorBox",
    site: "torbox.app/settings",
    domains: ["vikingfile.com", "vik1ngfile.site", "akirabox.com", "akirabox.to", "1fichier.com", "mediafire.com", "datanodes.to", "buzzheavier.com", "archive.org", "datavaults.co", "gofile.io", "filecrypt.cc", "rapidgator.net", "rg.to", "mega.nz", "transfer.it", "1024terabox.com"],
    auth: (key) => ({ Authorization: `Bearer ${key}` }),
    async hosts(http) {
      const { body } = await json(http, `${TB}/webdl/hosters`);
      const list = Array.isArray(body?.data) ? body.data : [];
      return list.flatMap((hoster) => Array.isArray(hoster?.domains) ? hoster.domains : []);
    },
    // What TorBox says of each host beside its domains: whether it is up, and the biggest file it takes
    // from it (AkiraBox: 20 GB), so a file the catalog knows to be bigger is not even asked about.
    async limits(http) {
      const { body } = await json(http, `${TB}/webdl/hosters`);
      const list = Array.isArray(body?.data) ? body.data : [];
      const limits = /* @__PURE__ */ new Map();
      for (const hoster of list) {
        for (const domain of Array.isArray(hoster?.domains) ? hoster.domains : []) {
          limits.set(String(domain).toLowerCase().replace(/^www\./, ""), { up: hoster.status !== false, maxBytes: Number(hoster.per_link_size_limit) > 0 ? Number(hoster.per_link_size_limit) : null, note: typeof hoster.note === "string" ? hoster.note : null });
        }
      }
      return limits;
    },
    refusal(status, body) {
      const code = typeof body?.error === "string" ? body.error : null;
      if (code) return new DebridError(`TorBox: ${body.detail || code}`, { code, retryable: TB_RETRYABLE.has(code) });
      if (status === 401 || status === 403) return new DebridError("The TorBox key was refused.", { code: status });
      return new DebridError(`TorBox answered HTTP ${status}.`, { code: status, retryable: status === 429 || status >= 500 });
    },
    async call(http, key, path, options, signal) {
      const { status, ok, body } = await json(http, `${TB}/${path}`, { signal, ...options, headers: { ...this.auth(key), ...options.headers || {} } });
      if (!ok || body?.success !== true) throw this.refusal(status, body);
      return body.data;
    },
    async unlock(http, key, url, { signal, pause, now, deadline, onProgress }) {
      let id;
      try {
        const created = await this.call(http, key, "webdl/createwebdownload", { method: "POST", headers: { "Content-Type": FORM }, body: encode({ link: url }) }, signal);
        id = created?.webdownload_id ?? created?.id;
      } catch (error) {
        if (!(error instanceof DebridError) || !(error.code === "DIFF_ISSUE" && /already/i.test(error.message))) throw error;
        const listed = await this.call(http, key, `webdl/mylist?bypass_cache=true&files=false&limit=${TB_LIST_PAGE}`, {}, signal);
        const match = (Array.isArray(listed) ? listed : []).find((item) => item?.original_url === url);
        if (!match) throw new DebridError("TorBox says the link is already queued but does not list it.", { code: "DIFF_ISSUE", retryable: true });
        id = match.id;
      }
      if (id === void 0 || id === null) throw new DebridError("TorBox answered without a download id.", { code: "NO_ID" });
      let entry = null;
      for (;;) {
        entry = await this.call(http, key, `webdl/mylist?id=${encodeURIComponent(id)}&bypass_cache=true`, {}, signal);
        if (Array.isArray(entry)) entry = entry.find((item) => String(item?.id) === String(id)) ?? entry[0] ?? null;
        if (entry?.download_present || entry?.download_finished) break;
        // How far TorBox is with the file, for the download row while the wait lasts.
        if (entry && onProgress) onProgress({ progress: Math.max(0, Math.min(1, Number(entry.progress) || 0)), eta: Number.isFinite(Number(entry.eta)) && Number(entry.eta) > 0 ? Number(entry.eta) : null, state: entry.download_state || null });
        if (TB_FAILED.test(String(entry?.download_state || ""))) throw new DebridError(`TorBox could not fetch the file (${entry.download_state}).`, { code: "FETCH_FAILED" });
        if (now() >= deadline) throw new DebridError("TorBox is still fetching the file; it will be ready for a later try.", { code: "FETCHING", retryable: true });
        await pause(TB_POLL_MS, signal);
        cancelled(signal);
      }
      const files = Array.isArray(entry?.files) ? entry.files : [];
      // A page names one file; a bundle's biggest one is the game, the rest its notes.
      const file = files.slice().sort((a, b) => (Number(b?.size) || 0) - (Number(a?.size) || 0))[0];
      if (!file || file.id === void 0) throw new DebridError("TorBox lists no file for this link.", { code: "NO_FILE" });
      const link = await this.call(http, key, `webdl/requestdl?token=${encodeURIComponent(key)}&web_id=${encodeURIComponent(id)}&file_id=${encodeURIComponent(file.id)}&zip_link=false`, {}, signal);
      if (typeof link !== "string") throw new DebridError("TorBox answered without a link.", { code: "NO_LINK" });
      const name = typeof file.name === "string" ? file.name.split("/").pop() : null;
      return { url: webURL(link).url, filename: name || null, expectedBytes: bytes(file.size) };
    },
    async account(http, key, { signal } = {}) {
      const data = await this.call(http, key, "user/me", {}, signal);
      const paid = Number(data?.plan) > 0 || data?.is_subscribed === true;
      return { user: data?.email || data?.customer || "TorBox", premium: paid, until: paid ? timestamp(data?.premium_expires_at) : null };
    }
  };

  // Premiumize: HTTP 200 with {status: "error", message, code}; directdl answers the file's links at once.
  var PM = "https://www.premiumize.me/api";
  var PM_RETRYABLE = /* @__PURE__ */ new Set(["link_generation_failed", "transient_error", "service_down", "semi_permanent_error", "rate_limit_reached", "account_limit_reached", "service_limit_reached"]);
  var premiumize = {
    id: "premiumize",
    name: "Premiumize",
    site: "premiumize.me/account",
    domains: ["1fichier.com", "mediafire.com", "rapidgator.net", "rg.to", "mega.nz", "gofile.io"],
    auth: (key) => ({ Authorization: `Bearer ${key}` }),
    async hosts(http) {
      const { body } = await json(http, `${PM}/services/list`);
      const names = Array.isArray(body?.directdl) ? body.directdl : [];
      const aliases = body?.aliases && typeof body.aliases === "object" ? names.flatMap((name) => Array.isArray(body.aliases[name]) ? body.aliases[name] : []) : [];
      return [...names, ...aliases];
    },
    refusal(status, body) {
      if (body?.status === "error") return new DebridError(`Premiumize: ${body.message || body.code || "refused"}`, { code: body.code || "error", retryable: PM_RETRYABLE.has(body.code) });
      if (status === 401 || status === 403) return new DebridError("The Premiumize key was refused.", { code: status });
      return new DebridError(`Premiumize answered HTTP ${status}.`, { code: status, retryable: status === 429 || status >= 500 });
    },
    async unlock(http, key, url, { signal }) {
      const { status, ok, body } = await json(http, `${PM}/transfer/directdl`, { method: "POST", signal, headers: { ...this.auth(key), "Content-Type": FORM }, body: encode({ src: url }) });
      if (!ok || body?.status !== "success") throw this.refusal(status, body);
      const content = Array.isArray(body.content) ? body.content : [];
      const file = content.filter((item) => typeof item?.link === "string").sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0))[0];
      if (!file) throw new DebridError("Premiumize answered without a link.", { code: "NO_LINK" });
      const name = typeof file.path === "string" ? file.path.split("/").pop() : null;
      return { url: webURL(file.link).url, filename: name || null, expectedBytes: bytes(file.size) };
    },
    async account(http, key, { signal } = {}) {
      const { status, ok, body } = await json(http, `${PM}/account/info`, { signal, headers: this.auth(key) });
      if (!ok || body?.status !== "success") throw this.refusal(status, body);
      const premium = ahead(body.premium_until);
      return { user: String(body.customer_id ?? "Premiumize"), premium, until: premium ? timestamp(body.premium_until) : null };
    }
  };

  var PROVIDERS = { realdebrid, alldebrid, torbox, premiumize };
  // What a refusal means to the player, for the download row (downloads.debrid.<kind>): the key itself
  // was refused, the host is not one the service carries, a limit or a busy service that may answer
  // later, TorBox still fetching the file, or any other no.
  var KEY_CODES = /* @__PURE__ */ new Set([8, 9, 14, 22, 401, 403, "AUTH_MISSING_APIKEY", "AUTH_BAD_APIKEY", "AUTH_BLOCKED", "AUTH_USER_BANNED", "NO_AUTH", "BAD_TOKEN", "AUTH_ERROR", "PLAN_RESTRICTED_FEATURE", "UPGRADE_REQUIRED", "MUST_BE_PREMIUM", "FREE_TRIAL_LIMIT_REACHED", "authentication_failed", "permission_denied", 20]);
  var UNSUPPORTED_CODES = /* @__PURE__ */ new Set([16, "LINK_HOST_NOT_SUPPORTED", "LINK_NOT_SUPPORTED", "UNSUPPORTED_SITE", "URL_NOT_ALLOWED", "service_unsupported"]);
  var SIZE_CODES = /* @__PURE__ */ new Set(["DOWNLOAD_TOO_LARGE", "SIZE_LIMIT"]);
  function noteKind(error) {
    if (error?.code === "FETCHING") return "fetching";
    if (SIZE_CODES.has(error?.code) || /too (?:big|large)|size limit/i.test(String(error?.message || ""))) return "size";
    if (KEY_CODES.has(error?.code)) return "key";
    if (UNSUPPORTED_CODES.has(error?.code)) return "unsupported";
    return error?.retryable ? "limit" : "refused";
  }
  var providerInfo = (id) => PROVIDERS[id] ? { id, name: PROVIDERS[id].name, site: PROVIDERS[id].site, domains: PROVIDERS[id].domains.slice() } : null;

  // How long a resolve waits for a service that is still preparing the file before the download takes
  // the hoster's own link: a minute and a half when the host has a path of its own, and as long as a
  // big file takes TorBox (`patient`) when the host's own path is the console's browser, since its
  // check by hand is the worse wait. The row shows the service's progress the whole time.
  var UNLOCK_WAIT_MS = 90e3;
  var PATIENT_WAIT_MS = 45 * 60e3;
  var HOSTS_TTL_MS = 6 * 3600e3;
  var HOSTS_RETRY_MS = 5 * 60e3;

  // `settings` answers {provider, key} on each call (state/debrid-settings.js debridSettings), so a key
  // typed while a download waits in the queue counts for the next resolve.
  function createDebridResolver({ http, settings, pause = defaultPause, now = Date.now, log = console.log, waitMs = UNLOCK_WAIT_MS, patientMs = PATIENT_WAIT_MS }) {
    const live = /* @__PURE__ */ new Map();
    const active = () => {
      const { provider, key } = settings() || {};
      const service = PROVIDERS[provider];
      return service && key ? { service, key } : null;
    };
    // The service's own list of hosts, asked for once and kept for the session; until it answers, and
    // when it does not, the list written here stands.
    function hosts(service) {
      const cached = live.get(service.id);
      if (cached?.domains && now() - cached.at < HOSTS_TTL_MS) return cached.domains;
      if (cached?.pending) return cached.pending;
      if (cached && !cached.domains && now() - cached.at < HOSTS_RETRY_MS) return Promise.resolve(service.domains);
      const pending = service.hosts(http).then((list) => {
        const domains = [...new Set([...service.domains, ...list.filter((item) => typeof item === "string").map((item) => item.toLowerCase().replace(/^www\./, ""))])];
        live.set(service.id, { at: now(), domains });
        log(`[debrid] ${service.name} lists ${domains.length} hosts`);
        return domains;
      }).catch((error) => {
        live.set(service.id, { at: now(), domains: null });
        log(`[debrid] ${service.name} host list not read (${error.message}); using the built-in one`);
        return service.domains;
      });
      live.set(service.id, { at: cached?.at ?? 0, domains: cached?.domains ?? null, pending });
      return pending;
    }
    const known = (domains, host) => !FAST.some((fast) => isHost(host, fast)) && domains.some((domain) => isHost(host, domain));
    // The service's own word on a host before the ask, for one that keeps limits (TorBox): down, or a
    // file the catalog knows to be bigger than the host's cap. Null when nothing stands in the way.
    const limitsCache = /* @__PURE__ */ new Map();
    async function limitOn(service, host, sizeBytes) {
      if (typeof service.limits !== "function") return null;
      let limits = limitsCache.get(service.id);
      if (!limits || now() - limits.at > HOSTS_TTL_MS) {
        limits = { at: now(), map: await service.limits(http).catch(() => null) };
        limitsCache.set(service.id, limits);
      }
      if (!limits.map) return null;
      const found = [...limits.map.entries()].find(([domain]) => isHost(host, domain))?.[1];
      if (!found) return null;
      if (!found.up) return new DebridError(`${service.name} lists ${host} as down right now${found.note ? ` (${found.note})` : ""}.`, { code: "HOST_DOWN", retryable: true });
      if (found.maxBytes && Number(sizeBytes) > found.maxBytes) return new DebridError(`${service.name} takes files up to ${Math.round(found.maxBytes / 1e9)} GB from ${host}; this one is ${Math.round(Number(sizeBytes) / 1e9)} GB.`, { code: "SIZE_LIMIT" });
      return null;
    }
    // Whether the service set up would be asked about this link, from what is known right now: the
    // built-in list plus the live one once it has arrived (asked for here if it has not).
    function wants(url) {
      const found = active();
      if (!found) return false;
      let host;
      try {
        host = hostOf(url);
      } catch {
        return false;
      }
      const listed = hosts(found.service);
      return known(listed instanceof Promise ? found.service.domains : listed, host) ? found.service.name : false;
    }
    // The service's link for a hoster's page ({url, ...}), or null when it is not asked: not set up, or
    // a host it does not carry. A refusal is logged and answered as {refused: {kind, provider, reason}}
    // for the download row to say why the host's own link is used. Only a cancel is thrown. `patient`
    // waits the long wait; `onProgress` hears how far the service is with the file meanwhile.
    async function resolve(url, { signal, patient = false, onProgress, sizeBytes = null } = {}) {
      const found = active();
      if (!found) return null;
      const { service, key } = found;
      // The catalog's link may carry a #fragment naming the file (VikingFile): cosmetic for the host,
      // and not part of the link the service is asked about.
      url = String(url).split("#")[0];
      let host;
      try {
        host = hostOf(url);
      } catch {
        return null;
      }
      if (!known(await hosts(service), host)) return null;
      cancelled(signal);
      try {
        const blocked = await limitOn(service, host, sizeBytes);
        if (blocked) throw blocked;
        cancelled(signal);
        log(`[debrid] asking ${service.name} for ${host}${patient ? " (waiting as long as it takes)" : ""}`);
        const result = await service.unlock(http, key, url, { signal, pause, now, deadline: now() + (patient ? patientMs : waitMs), onProgress });
        log(`[debrid] ${service.name} answered a link for ${host}${result.expectedBytes ? ` (${result.expectedBytes} bytes)` : ""}`);
        return { ...result, provider: service.name };
      } catch (error) {
        cancelled(signal);
        if (/^Cancelled\.$/.test(error.message)) throw error;
        log(`[debrid] ${service.name} did not unlock ${host}: ${describeFailure(error)}${error.retryable ? " (may work later)" : ""}; using the hoster's own link`);
        // The row names the service itself: a message that starts with "<Service>: " or "<Service> answered " loses that head.
        const reason = describeFailure(error).replace(new RegExp(`^${service.name}(?::|\\s+answered)\\s*`, "i"), "").replace(/\.$/, "");
        return { refused: { kind: noteKind(error), provider: service.name, reason: reason.slice(0, 120) } };
      }
    }
    // The account the key opens, for the settings screen to show; a refusal is thrown with its reason.
    async function check({ signal } = {}) {
      const found = active();
      if (!found) throw new DebridError("No debrid service or key is set.", { code: "UNSET" });
      try {
        const account = await found.service.account(http, found.key, { signal });
        return { provider: found.service.name, ...account };
      } catch (error) {
        log(`[debrid] ${found.service.name} key check failed: ${describeFailure(error)}`);
        if (error instanceof DebridError) throw error;
        throw new Error(describeFailure(error));
      }
    }
    return { wants, resolve, check, hosts: () => {
      const found = active();
      return found ? Promise.resolve(hosts(found.service)) : Promise.resolve([]);
    } };
  }

export { DebridError, PATIENT_WAIT_MS, describeFailure, PROVIDERS, UNLOCK_WAIT_MS, createDebridResolver, noteKind, providerInfo };
