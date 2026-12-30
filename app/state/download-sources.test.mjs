import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';

import { BrowserRequired, RESOLVED_KINDS, createSourceResolver, sourceKind } from './download-sources.js';
import { SourceCooldown } from './retry-policy.js';
import { pausedFilter, pausedSource } from './paused-hosts.js';
import { turnBusy } from './net-turn.js';

// The catalog's own release files, read straight from disk: the classification is judged against
// every address the data holds, not against the handful a unit test could spell out.
const RELEASES = new URL('../data/releases/', import.meta.url);
function catalogSources() {
  const out = [];
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (Array.isArray(releases)) out.push(...releases.filter((release) => release && typeof release === 'object').map((release) => ({ file, release })));
  }
  return out;
}
// An address that was asked on 2026-12-29 and answered with the host's own page instead of a
// file. Every one of them was called a direct source, so the app wrote that page where the file
// belongs: Mocha's /share/ carries a Turnstile check, AkiraBox's /<id>/file a sessionStorage hop
// to /downloads, 1fichier's /?token a countdown, Keeplinks' /p41/ the next host's page inside its
// own ads, and FileDitch's /<id>/<file> a 302 to ?fdg=1 with HTML after it.
const PAGE_ROUTES = [
  [/^mocha\.my$/, /^\/share\//],
  [/^akirabox\.(?:com|to)$/, /\/(?:file|download)$/],
  [/^1fichier\.com$/, /^\?/],
  [/^(?:www\.)?keeplinks\.org$/, /^\/p\d+\//],
  [/^(?:fileditchfiles\.st|theditch\.st)$/, /./],
];

// Rootz's page only sends the browser to its proxy address, which redirects straight to the CDN
// file: the resolver asks for it, so a Rootz source never waits for a browser check.
const release = { url: 'https://www.rootz.so/d/1UOSVE', requiresBrowser: true, provider: 'Rootz' };

function mockHttp(routes) {
  const asked = [];
  return {
    asked,
    async request(url, options = {}) {
      asked.push([options.method || 'GET', url, options.followRedirects, options.headers?.Referer]);
      const route = routes.find((entry) => (entry.match instanceof RegExp ? entry.match.test(url) : entry.match === url));
      if (!route) return { status: 404, ok: false, url, headers: {} };
      return {
        status: route.status,
        ok: route.status >= 200 && route.status < 300,
        url,
        headers: route.headers || {},
        text: async () => route.text ?? '',
        json: async () => route.json,
      };
    },
  };
}

test('a Rootz source is a resolved kind, not a browser one', () => {
  assert.equal(sourceKind(release), 'rootz');
  assert.ok(RESOLVED_KINDS.has('rootz'));
  assert.equal(pausedSource(release), false, 'the resolver reaches its file, so it is never paused');
  assert.equal(pausedFilter('rootz.so'), false, 'Rootz stays in the host filter');
});

test('Rootz resolves to the CDN file without the browser', async () => {
  const http = mockHttp([
    { match: 'https://www.rootz.so/api/files/proxy-download/1UOSVE', status: 302, headers: { location: 'https://cdn-files.alcyone.so/users/u/1-PPSA21564.rar?filename=PPSA21564.rar' } },
    { match: /^https:\/\/cdn-files\.alcyone\.so\//, status: 200, headers: { 'content-type': 'application/x-compressed', 'content-length': '39992984669' } },
  ]);
  const out = await createSourceResolver({ http }).resolve(release, {});
  assert.equal(out.url, 'https://cdn-files.alcyone.so/users/u/1-PPSA21564.rar?filename=PPSA21564.rar');
  assert.equal(out.expectedBytes, 39992984669);
  assert.equal(out.rejectHtml, true);
  assert.deepEqual(http.asked[0], ['GET', 'https://www.rootz.so/api/files/proxy-download/1UOSVE', false, release.url]);
  assert.equal(http.asked[1][0], 'HEAD', 'the file itself is checked before the download starts');
});

test('a Rootz file the host no longer has is unavailable, not a browser check', async () => {
  const http = mockHttp([]);
  await assert.rejects(createSourceResolver({ http }).resolve({ url: 'https://rootz.so/d/GONE00' }, {}), /Source unavailable: HTTP 404/);
});

test('a Rootz burst answered 429 is asked once more before the browser takes over', async () => {
  let asks = 0;
  const http = {
    async request(url, options = {}) {
      if (url.startsWith('https://www.rootz.so/api/files/proxy-download/')) {
        asks += 1;
        return asks === 1
          ? { status: 429, ok: false, url, headers: {} }
          : { status: 302, ok: false, url, headers: { location: 'https://cdn-files.alcyone.so/users/u/1-PPSA00001.rar' } };
      }
      if (url.startsWith('https://cdn-files.alcyone.so/')) return { status: 200, ok: true, url, headers: { 'content-type': 'application/x-compressed', 'content-length': '1024' } };
      return { status: 404, ok: false, url, headers: {} };
    },
  };
  const out = await createSourceResolver({ http }).resolve(release, {});
  assert.equal(asks, 2, 'the rate-limited ask is repeated');
  assert.equal(out.url, 'https://cdn-files.alcyone.so/users/u/1-PPSA00001.rar');
});

test('Rootz with no id in its address opens the browser check', async () => {
  await assert.rejects(createSourceResolver({ http: mockHttp([]) }).resolve({ url: 'https://www.rootz.so/files' }, {}), (error) => error instanceof BrowserRequired);
});

test('Rootz behind a DDoS-Guard challenge (403) falls back to the browser check', async () => {
  const http = mockHttp([{ match: /^https:\/\/www\.rootz\.so\/api\/files\/proxy-download\//, status: 403 }]);
  await assert.rejects(createSourceResolver({ http }).resolve(release, {}), (error) => error instanceof BrowserRequired);
});

// The rate limit is on this connection (one download start every two minutes), so a browser check
// would meet the same answer: the source cools down on the queue's clock instead, for the fallback
// its policy names, and the queue asks again by itself when it runs out.
test('a Rootz rate limit that never lifts cools the source down instead of opening the browser', async () => {
  const http = {
    async request(url) {
      if (url.startsWith('https://www.rootz.so/api/files/proxy-download/'))
        return { status: 429, ok: false, url, headers: {} };
      return { status: 404, ok: false, url, headers: {} };
    },
  };
  await assert.rejects(createSourceResolver({ http }).resolve(release, {}), (error) =>
    error instanceof SourceCooldown && error.kind === 'rootz' && error.seconds === 125 && /HTTP 429/.test(error.message));
});

// FileKeeper's own answer names the seconds left (Retry-After 600 past 2-3 GB): the wait is that
// number with the margin, on the queue's clock rather than this resolver's holds.
test('a FileKeeper rate limit cools the source down for the time it names', async () => {
  const countdown = '<div id="download-countdown" data-countdown="5" data-code="abcdefghijkl" data-rand="" data-referer="" data-dl-token="t" data-method="" data-has-password="false" data-has-captcha="false"></div>';
  const http = {
    async request(url, options = {}) {
      if ((options.method || 'GET') === 'POST')
        return { status: 429, ok: false, url, headers: { 'retry-after': '600' }, text: async () => 'Too many requests' };
      return { status: 200, ok: true, url, headers: { 'content-type': 'text/html' }, text: async () => countdown };
    },
  };
  await assert.rejects(createSourceResolver({ http, wait: async () => {} }).resolve({ url: 'https://filekeeper.net/abcdefghijkl' }, {}), (error) =>
    error instanceof SourceCooldown && error.kind === 'filekeeper' && error.seconds === 605);
});

// sharer.sh hands its file out through a grant: one POST to its own API with the page's origin
// header answers the file's address at once, or asks to be asked again, or says the file is gone.
const SHARER = { url: 'https://sharer.sh/S57TbVp', browserUrl: 'https://sharer.sh/S57TbVp', requiresBrowser: false, provider: 'Sharer' };
const GRANT = 'https://sharer.sh/api/v1/download-grants';
const FILE = 'https://dl.sharer.sh/d/tok/GTA_VI_Ultimate_PPSA38500_01.002.001_FW4.XX_ALL_DLCs_ALL_Fixes.pkg';
const BYTES = 222278521051;

function sharerHttp(answer) {
  const posts = [];
  const heads = [];
  return {
    posts,
    heads,
    async request(url, options = {}) {
      if (url === GRANT) {
        const body = JSON.parse(options.body);
        posts.push({ body, headers: options.headers });
        return { status: 200, ok: true, url, headers: {}, json: async () => answer(body, posts.length) };
      }
      heads.push([options.method || 'GET', url]);
      if (url.startsWith('https://dl.sharer.sh/')) return { status: 200, ok: true, url, headers: { 'content-length': String(BYTES) } };
      return { status: 404, ok: false, url, headers: {} };
    },
  };
}
const sharerAnswer = (state, extra = {}) => () => ({ state, ...extra });

// PadrinoWeb's page carries no link of its own: its index (datos/fuentes/<title-id>.json) names
// the sources of the game, and the first one this app can reach is resolved as the source it is.
const PADRINOWEB = { url: 'https://b4ckd0orl.github.io/padrinoweb/juego/PPSA38500/', requiresBrowser: false, provider: 'PadrinoWeb' };
const INDEX = 'https://b4ckd0orl.github.io/padrinoweb/datos/fuentes/PPSA38500.json';
const VIKING_PAGE = 'https://vik1ngf1le.online/f/JbQIQC9EMm';
const VIKING_FILE = 'https://cdn.vik1ngf1le.online/Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg';

function padriHttp(sources) {
  return mockHttp([
    { match: INDEX, status: 200, json: { id: 'PPSA38500', sources } },
    { match: VIKING_PAGE, status: 200, headers: { 'content-type': 'text/html' }, text: `<html><a id="download-link" href="${VIKING_FILE}">download</a></html>` },
    { match: /^https:\/\/cdn\.vik1ngf1le\.online\//, status: 200, headers: { 'content-length': '205850000000' } },
  ]);
}
const askedUrls = (http) => http.asked.map(([, url]) => url);

// Datanodes' own pages: the landing carries the Continue form, its answer the countdown element,
// and the second post the gateway's address for the file. Nothing of this needs the browser unless
// the host says a human check is asked for (2026-12-28).
const DN_PAGE = 'https://datanodes.to/8c5x96d8amgi';
const DN_ORIGIN = 'https://datanodes.to';
const DN_FILE = 'https://edge01.dlproxy.uk/f/token1/[DLPS]-CUSA52773.rar';
const DN_BYTES = 39992984669;
// The landing as it answers (2026-12-28): TWO fields are called fname, one in the search form
// with the value "Download", one in the Continue form holding the file's name. Reading the first
// one makes download1 answer with the site's home page instead of the countdown, so the fields
// have to come from the Continue form alone.
const DN_LANDING = `<html><body>
<form method="GET" action="/search"><input type="hidden" name="fname" value="Download"><input name="q"></form>
<form method="POST" action='' id="downloadForm" class="m-0 w-full">
<input type="hidden" name="op" value="download1">
<input type="hidden" name="usr_login" value="">
<input type="hidden" name="id" value="8c5x96d8amgi">
<input type="hidden" name="fname" value="[DLPS]-CUSA52773.rar">
<input type="hidden" name="referer" value="">
<button class="btn" type="submit" id="method_free" name="method_free" disabled value="Free Download &gt;&gt;">Continue</button>
</form></body></html>`;
const DN_COUNTDOWN = ({ captcha = false } = {}) => `<div class="dl-slot dl-slot-lanes has-check">
        <download-countdown :countdown="0"
                code="8c5x96d8amgi" referer="https://datanodes.to/8c5x96d8amgi" rand="mo3s22efokbqzveohwnxi7lmvsp6gvabdrij6i3lcm"
                free-method="Free Download &gt;&gt;" premium-method=""
                :has-captcha="${captcha}" captcha-html="${captcha ? DN_CAPTCHA_HTML : ''}"
                :has-countdown="true" dl-token="1798502176.5.9ada297168c2b315f4fcb1a2"
                name="[DLPS]-CUSA52773.rar" :is-premium="false"></download-countdown>
      </div>`;
const DN_CAPTCHA_HTML = '&lt;script src=&quot;https://challenges.cloudflare.com/turnstile/v0/api.js&quot; defer&gt;&lt;/script&gt;&lt;div class=&quot;cf-turnstile&quot; data-sitekey=&quot;0x4AAAAAAG6qXHCuCEeFPmQ-&quot;&gt;&lt;/div&gt;';

// A Datanodes flow in full: GET the landing, POST download1 for the countdown, POST download2 for
// the file, HEAD the file. The answers are the host's own words, kept as they were seen.
function datanodesHttp({ countdown = DN_COUNTDOWN(), answer = { status: 302, headers: { location: DN_FILE } } } = {}) {
  const posts = [];
  const heads = [];
  return {
    posts,
    heads,
    async request(url, options = {}) {
      const method = options.method || 'GET';
      if (url === DN_PAGE && method === 'GET') return { status: 200, ok: true, url, headers: {}, text: async () => DN_LANDING };
      if (url === `${DN_ORIGIN}/download` && method === 'POST') {
        posts.push({ body: options.body, headers: options.headers, follow: options.followRedirects });
        if (/(^|&)op=download1&/.test(options.body) || /(^|&)op=download1$/.test(options.body))
          return { status: 200, ok: true, url, headers: {}, text: async () => countdown };
        return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, url, headers: answer.headers || {}, text: async () => answer.text ?? '' };
      }
      if (method === 'HEAD') {
        heads.push(url);
        return { status: 200, ok: true, url, headers: { 'content-type': 'application/x-compressed', 'content-length': String(DN_BYTES) } };
      }
      return { status: 404, ok: false, url, headers: {} };
    },
  };
}
const dnRelease = { url: DN_PAGE, requiresBrowser: true, provider: 'DataNodes' };
const bodyField = (body, key) => new RegExp(`(?:^|&)${key}=([^&]*)`).exec(body)?.[1];

test('a Datanodes source is a resolved kind, not a browser one', () => {
  assert.equal(sourceKind(dnRelease), 'datanodes');
  assert.ok(RESOLVED_KINDS.has('datanodes'));
  assert.equal(pausedSource(dnRelease), false, 'the resolver reaches its file, so it is never paused');
  assert.equal(pausedFilter('datanodes.to'), false, 'Datanodes stays in the host filter');
});

test('Datanodes posts its own form and gets the gateway file without the browser', async () => {
  const http = datanodesHttp();
  const out = await createSourceResolver({ http }).resolve(dnRelease, {});
  assert.equal(out.url, DN_FILE);
  assert.equal(out.expectedBytes, DN_BYTES);
  assert.equal(out.rejectHtml, true);
  assert.equal(http.posts.length, 2, 'download1 for the countdown, download2 for the file');
  assert.equal(bodyField(http.posts[0].body, 'op'), 'download1');
  assert.equal(decodeURIComponent(bodyField(http.posts[0].body, 'fname')), '[DLPS]-CUSA52773.rar', 'the Continue form’s own file name, not the search form’s “Download”');
  assert.equal(decodeURIComponent(bodyField(http.posts[0].body, 'method_free')), 'Free Download >>', 'the page’s own button value, read as the browser reads it');
  assert.equal(bodyField(http.posts[1].body, 'op'), 'download2');
  assert.equal(bodyField(http.posts[1].body, 'rand'), 'mo3s22efokbqzveohwnxi7lmvsp6gvabdrij6i3lcm');
  assert.equal(bodyField(http.posts[1].body, 'dl_token'), '1798502176.5.9ada297168c2b315f4fcb1a2');
  assert.equal(bodyField(http.posts[1].body, 'g_captch__a'), '1');
  assert.equal(http.posts[1].headers['X-Dn-Dl'], '1', 'the host’s own marker for a direct ask');
  assert.equal(http.posts[1].follow, false, 'the gateway’s redirect is read, not followed blind');
  assert.deepEqual(http.heads, [DN_FILE], 'the file itself is checked before the download starts');
});

test('a Datanodes file behind a human check opens the browser, and no second post leaves', async () => {
  const http = datanodesHttp({ countdown: DN_COUNTDOWN({ captcha: true }) });
  await assert.rejects(createSourceResolver({ http }).resolve(dnRelease, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.posts.length, 1, 'only the countdown was asked; the check belongs to the browser');
});

test("Datanodes' refusal of the second post falls back to the browser check", async () => {
  const http = datanodesHttp({ answer: { status: 200, headers: {}, text: '{"error":"The robot check did not go through. The page reloads for a new one.","reload":1}' } });
  await assert.rejects(createSourceResolver({ http }).resolve(dnRelease, {}), (error) => error instanceof BrowserRequired);
});

// The host's own success answer, as its page reads it: JSON with the file's address inside,
// percent-encoded, on HTTP 200 (its own script posts with redirect:"manual" and decodes A.url,
// so a redirect could never reach it — read off that script, 2026-12-28).
test('Datanodes answers the second post with JSON carrying the file address', async () => {
  const http = datanodesHttp({ answer: { status: 200, headers: { 'content-type': 'application/json' }, text: JSON.stringify({ url: encodeURIComponent(DN_FILE) }) } });
  const out = await createSourceResolver({ http }).resolve(dnRelease, {});
  assert.equal(out.url, DN_FILE, 'the address, decoded the way the host’s own page decodes it');
  assert.equal(out.expectedBytes, DN_BYTES);
  assert.equal(out.rejectHtml, true);
  assert.deepEqual(http.heads, [DN_FILE]);
});

test('a Datanodes rate limit that never lifts opens the browser: it has no policy of its own', async () => {
  const http = datanodesHttp();
  const inner = http.request;
  http.request = async (url, options = {}) => {
    if (url === `${DN_ORIGIN}/download` && (options.method || 'GET') === 'POST' && /op=download2/.test(options.body || ''))
      return { status: 429, ok: false, url, headers: { 'retry-after': '1' }, text: async () => 'Too many requests' };
    return inner(url, options);
  };
  await assert.rejects(createSourceResolver({ http }).resolve(dnRelease, {}), (error) => error instanceof BrowserRequired);
});

test('a Datanodes page without its countdown form opens the browser', async () => {
  const http = datanodesHttp({ countdown: '<html><body>Verify you are human</body></html>' });
  await assert.rejects(createSourceResolver({ http }).resolve(dnRelease, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.posts.length, 1);
});

test('a Datanodes address without a file code opens the browser', async () => {
  const http = datanodesHttp();
  await assert.rejects(createSourceResolver({ http }).resolve({ url: 'https://datanodes.to/files', requiresBrowser: true }, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.posts.length, 0, 'nothing was asked without a code');
});

test('a busy Datanodes answer is waited out before the browser is told anything', async () => {
  const http = datanodesHttp();
  let asked = 0;
  const inner = http.request;
  http.request = async (url, options = {}) => {
    if (url === `${DN_ORIGIN}/download` && (options.method || 'GET') === 'POST' && /op=download2/.test(options.body || '')) {
      asked += 1;
      if (asked <= 2) return { status: 429, ok: false, url, headers: { 'retry-after': '1' }, text: async () => '' };
    }
    return inner(url, options);
  };
  const out = await createSourceResolver({ http }).resolve(dnRelease, {});
  assert.equal(asked, 3, 'the rate-limited asks wait out their own Retry-After, then the file is asked once more');
  assert.equal(out.url, DN_FILE);
});

// A busy answer on the way to a file is a wait, not a verdict, for every host the resolver reaches
// without the browser (BUSY_WAITS_MS): 5 s, 15 s and 30 s on the console, milliseconds here, and
// the host's own Retry-After when it sends one. Only a third refusal goes on to what the status
// means for that source.
const MF_PAGE = 'https://www.mediafire.com/file/abc/game.pkg';
const MF_FILE = 'https://download123.mediafire.com/abc/game.pkg';

test('a busy answer while resolving is waited out and the link asked again', async () => {
  let asks = 0;
  const http = {
    async request(url) {
      if (url === MF_PAGE) {
        asks += 1;
        if (asks <= 2) return { status: 503, ok: false, url, headers: {}, text: async () => 'busy' };
        return { status: 200, ok: true, url, headers: { 'content-type': 'text/html' }, text: async () => `<html><a id="downloadButton" href="${MF_FILE}">download</a></html>` };
      }
      return { status: 200, ok: true, url, headers: { 'content-length': '4096' } };
    },
  };
  const out = await createSourceResolver({ http, busyWaits: [5, 5] }).resolve({ url: MF_PAGE }, {});
  assert.equal(asks, 3, 'the two waits, then the page that carries the file');
  assert.equal(out.url, MF_FILE, 'the file itself, checked like any other source');
});

test('a busy answer that never lifts means what the status meant', async () => {
  let asks = 0;
  const http = {
    async request(url) {
      if (url === MF_PAGE) {
        asks += 1;
        return { status: 429, ok: false, url, headers: {}, text: async () => 'Too many requests' };
      }
      return { status: 200, ok: true, url, headers: {} };
    },
  };
  await assert.rejects(
    createSourceResolver({ http, busyWaits: [5, 5] }).resolve({ url: MF_PAGE }, {}),
    (error) => error instanceof BrowserRequired,
    'a rate limit that outlived the waits is still the browser`s way past it'
  );
  assert.equal(asks, 3, 'the two waits, then the refusal');
});

// A source the app reads as its own file has to be one. The catalog holds addresses that are the
// host's page, and calling them direct is what put the host's HTML in the file's place: this reads
// every release file, so a host joining the data later cannot slip in as a direct source either.
test('a catalog address that is the host’s page is never classified as a direct file', () => {
  const wrong = [];
  for (const { file, release } of catalogSources()) {
    const url = release.browserUrl || release.url || '';
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    const isPage = PAGE_ROUTES.some(([host, path]) => host.test(parsed.host) && path.test(`${parsed.pathname}${parsed.search}`));
    if (!isPage) continue;
    let kind;
    try {
      kind = sourceKind(release);
    } catch (failure) {
      kind = `threw ${failure.message}`;
    }
    if (kind === 'direct') wrong.push(`${file}: ${url}`);
  }
  assert.deepEqual(wrong, [], `${wrong.length} page addresses still read as a direct file`);
});

// An address the parser refuses throws out of sourceKind, and every caller that reads a kind has
// to catch it or a single malformed record takes a whole screen down with it. Two FileKeeper
// records did exactly that (2026-12-29): one with a raw space in its file name, one with two
// addresses written into the same field.
test('every catalog source has an address the URL parser accepts', () => {
  const broken = [];
  for (const { file, release } of catalogSources()) {
    try {
      sourceKind(release);
    } catch (failure) {
      broken.push(`${file}: ${release.browserUrl || release.url || '<no address>'}`);
    }
  }
  assert.deepEqual(broken, [], `${broken.length} sources still carry an unreadable address`);
});

// Mocha's share page is never its file: its own API says which of the two the share is, and only
// the browser, past the Cloudflare check, comes away from a live one holding the file. A share the
// host has let go is said in words instead, so the row reads as a dead link rather than as a
// check the player could sit through (asked 2026-12-29: {"error":"Share link is inactive"}).
test('a Mocha share the host still holds is the browser’s, behind its check', async () => {
  const live = mockHttp([
    { match: 'https://mocha.my/api/shares/AbC123XyZ', status: 200, json: { publicShare: { token: 'AbC123XyZ' } } },
  ]);
  await assert.rejects(
    createSourceResolver({ http: live }).resolve({ url: 'https://mocha.my/share/AbC123XyZ' }, {}),
    (error) => error instanceof BrowserRequired,
    'a live share is a check only the browser passes'
  );
  assert.equal(live.asked.length, 1, 'the share is asked once, for its own word and nothing else');
  assert.equal(live.asked[0][0], 'GET', 'its API is read, never posted to');
  assert.equal(sourceKind({ url: 'https://mocha.my/share/AbC123XyZ' }), 'mocha');
  assert.equal(sourceKind({ url: 'https://mocha.my/share/AbC123XyZ', flow: 'mocha' }), 'mocha');
  assert.ok(!RESOLVED_KINDS.has('mocha'), 'the resolver never reaches this file on its own');
  assert.equal(pausedSource({ url: 'https://mocha.my/share/AbC123XyZ' }), false, 'the page stays in the catalog the way Vikingfile’s does');
  assert.equal(pausedFilter('mocha.my'), false, 'Mocha stays in the host filter');
});

test('a Mocha share the host has let go is a link that no longer works, not a check', async () => {
  // The answer the host actually gives to every share in the catalog (asked 2026-12-29).
  const gone = mockHttp([
    { match: 'https://mocha.my/api/shares/GONE0000', status: 410, json: { error: 'Share link is inactive', signedNotice: null } },
  ]);
  await assert.rejects(
    createSourceResolver({ http: gone }).resolve({ url: 'https://mocha.my/share/GONE0000' }, {}),
    /HTTP 410/,
    'the host’s own status for a share it no longer holds'
  );
  assert.equal(gone.asked.length, 1, 'one ask decides it, so no browser is opened for a dead link');
  // The words read the same if the host ever sends them on a 200 instead of a status.
  const said = mockHttp([
    { match: 'https://mocha.my/api/shares/GONE0001', status: 200, json: { error: 'Share link is inactive' } },
  ]);
  await assert.rejects(
    createSourceResolver({ http: said }).resolve({ url: 'https://mocha.my/share/GONE0001' }, {}),
    /no longer works/
  );
});

test('a Mocha address without a share token opens the browser rather than guessing', async () => {
  const none = mockHttp([]);
  await assert.rejects(
    createSourceResolver({ http: none }).resolve({ url: 'https://mocha.my/share/' }, {}),
    (error) => error instanceof BrowserRequired
  );
  assert.equal(none.asked.length, 0, 'nothing is asked of an address that names no share');
});

// AkiraBox's /<id>/file page carries a Cloudflare Turnstile widget: the page's own button posts
// /api/files/<id>/download with the widget's token, and every ask without one is refused with
// HTTP 403 {"ok":false,"error":"Please complete the check below the button.","captcha":true} —
// small files and large ones alike, with the page's own cookie and referer (asked 2026-12-29) —
// so only the console's browser, past the check, comes away from a live one holding the file.
// The same API says what the share is without any check: GET /api/files/<id> names the file (or
// the folder) it is and answers HTTP 404 {"ok":false,"error":"File not found."} for one the host
// has let go — 39 of the 150 ids sampled in the catalog were gone. Both domains answer from the
// same store, so a .to row is asked at akirabox.to, which knows the same files.
const AKIRA = { url: 'https://akirabox.com/RMKGJOk2m1oP/file', browserUrl: 'https://akirabox.com/RMKGJOk2m1oP/file', requiresBrowser: true, provider: 'AkiraBox' };
const AKIRA_API = 'https://akirabox.com/api/files/RMKGJOk2m1oP';

test('an AkiraBox source is its own kind and still ends at the browser', () => {
  assert.equal(sourceKind(AKIRA), 'akirabox');
  assert.ok(!RESOLVED_KINDS.has('akirabox'), 'the resolver never reaches this file on its own');
  assert.equal(pausedSource(AKIRA), false, 'its host is in the console test list, so its rows stay');
  assert.equal(pausedFilter('akirabox.com'), false, 'AkiraBox stays in the host filter');
});

test('a live AkiraBox share is asked once, then left to the browser and its check', async () => {
  const http = mockHttp([{ match: AKIRA_API, status: 200, json: { ok: true, file: { id: 'RMKGJOk2m1oP', kind: 'file' } } }]);
  await assert.rejects(createSourceResolver({ http }).resolve(AKIRA, {}), (error) => error instanceof BrowserRequired);
  assert.deepEqual(http.asked, [['GET', AKIRA_API, undefined, undefined]], 'its own API, never the file page');
});

test('an AkiraBox file the host no longer has is a dead link, not a browser check', async () => {
  const http = mockHttp([{ match: AKIRA_API, status: 404, json: { ok: false, error: 'File not found.' } }]);
  await assert.rejects(createSourceResolver({ http }).resolve(AKIRA, {}), /HTTP 404/);
  assert.equal(http.asked.length, 1, 'one ask decides it, so no browser is opened for a link that is gone');
});

test('an AkiraBox refusal the host words itself reads as a dead link too', async () => {
  // The host's own word on HTTP 200, where a status would have said it — Mocha's own pattern.
  const http = mockHttp([{ match: AKIRA_API, status: 200, json: { ok: false, error: 'File not found.' } }]);
  await assert.rejects(createSourceResolver({ http }).resolve(AKIRA, {}), /no longer works/);
  assert.equal(http.asked.length, 1);
});

test('an AkiraBox folder the host still holds is the browser’s, like a file', async () => {
  const folder = { ...AKIRA, url: 'https://akirabox.com/Pbe3PJd1JGlX/folder', browserUrl: 'https://akirabox.com/Pbe3PJd1JGlX/folder' };
  const http = mockHttp([{ match: 'https://akirabox.com/api/files/Pbe3PJd1JGlX', status: 200, json: { ok: true, file: { id: 'Pbe3PJd1JGlX', kind: 'folder' } } }]);
  await assert.rejects(createSourceResolver({ http }).resolve(folder, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked.length, 1, 'the folder is named, and a folder is not a file to download');
});

test('an AkiraBox address that names no file route is the browser’s without being asked', async () => {
  const http = mockHttp([]);
  await assert.rejects(createSourceResolver({ http }).resolve({ url: 'https://akirabox.com/downloads' }, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked.length, 0, 'nothing is asked of an address that names no file: a bare path read as an id could be called dead');
});

test('an AkiraBox answer that is a page rather than its JSON leaves the check to the browser', async () => {
  const http = {
    asked: [],
    async request(url, options = {}) {
      this.asked.push([options.method || 'GET', url]);
      return { status: 200, ok: true, url, headers: {}, json: async () => { throw new SyntaxError('Unexpected token <'); } };
    },
  };
  await assert.rejects(createSourceResolver({ http }).resolve(AKIRA, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked.length, 1, 'its own API is asked; a page back is not a verdict about the file');
});

test('an AkiraBox .to row asks its own origin, which shares the same files', async () => {
  const row = { ...AKIRA, url: 'https://akirabox.to/EL73g7nxy39B/file', browserUrl: 'https://akirabox.to/EL73g7nxy39B/file' };
  const http = mockHttp([{ match: 'https://akirabox.to/api/files/EL73g7nxy39B', status: 200, json: { ok: true, file: { id: 'EL73g7nxy39B', kind: 'file' } } }]);
  await assert.rejects(createSourceResolver({ http }).resolve(row, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked[0][1], 'https://akirabox.to/api/files/EL73g7nxy39B');
});

// 1fichier's /?token address is the page that waits out a countdown over a form this app never
// posts, so only the console's browser comes away from a live one holding the file. The address
// says what the share is before that: HTTP 404, whose page says the file is not there, for one the
// host has let go — the dead link, said here instead of sent to the browser to look at — and its
// countdown page for one it still holds. Asked on 2026-12-29 for 100 of the catalog's 3.250
// addresses twice each: 32 answered 404 both times, 63 answered the IP restriction this host puts
// in front of the app's own network, 5 answered a countdown, and no address changed its answer
// between the two asks. Every answer but the host's own 404 stays the browser's to look at: the
// restriction says nothing about the file.
const FICHIER = { url: 'https://1fichier.com/?wjakc3dgin5aa5rze4co', browserUrl: 'https://1fichier.com/?wjakc3dgin5aa5rze4co', requiresBrowser: true, provider: '1fichier.com' };
const FICHIER_PAGE = { status: 200, text: '<html><head><title>1fichier.com: Cloud Storage</title></head><body>var ct = 60;</body></html>' };

test('a 1fichier source is its own kind and still ends at the browser', () => {
  assert.equal(sourceKind(FICHIER), 'fichier');
  assert.ok(!RESOLVED_KINDS.has('fichier'), 'the resolver never reaches this file on its own');
  assert.equal(pausedSource(FICHIER), false, 'its host is in the console test list, so its rows stay');
  assert.equal(pausedFilter('1fichier.com'), false, '1fichier stays in the host filter');
});

test('a 1fichier link the host still holds is the browser’s, behind its countdown', async () => {
  const http = mockHttp([{ match: FICHIER.url, ...FICHIER_PAGE }]);
  await assert.rejects(createSourceResolver({ http }).resolve(FICHIER, {}), (error) => error instanceof BrowserRequired);
  assert.deepEqual(http.asked, [['GET', FICHIER.url, undefined, undefined]], 'the address itself is asked once, and only to hear the host');
});

test('a 1fichier link the host has let go is a dead link, not a browser check', async () => {
  // mockHttp answers HTTP 404 to an address it holds no route for: the host's own answer to a
  // file it no longer has (asked twice each on 2026-12-29 — "The requested file does not exist"
  // and "Fichier introuvable … supprimé" are the two wordings its 404 page carries).
  const http = mockHttp([]);
  const gone = { ...FICHIER, url: 'https://1fichier.com/?xjcfgyu1me4x9p3leyav', browserUrl: 'https://1fichier.com/?xjcfgyu1me4x9p3leyav' };
  await assert.rejects(createSourceResolver({ http }).resolve(gone, {}), /HTTP 404/);
  assert.equal(http.asked.length, 1, 'one ask decides it, so no browser is opened for a link that is gone');
});

test('a 1fichier address the host tags with its own is still its share', async () => {
  // 261 rows of the catalog carry the host's own &af= tag after the token, and 18 a stray ? of
  // its own before it: the share is the same, and both are asked for it.
  const share = (url) => ({ ...FICHIER, url, browserUrl: url });
  const route = [{ match: /^https:\/\/1fichier\.com\/\?/, ...FICHIER_PAGE }];
  for (const url of ['https://1fichier.com/?7ks75h9e10d5iv52teod&af=4186346', 'https://1fichier.com/?mfdjl9xwxofq7r40q21p?&af=795144']) {
    const http = mockHttp(route);
    await assert.rejects(createSourceResolver({ http }).resolve(share(url), {}), (error) => error instanceof BrowserRequired);
    assert.equal(http.asked.length, 1, `the tag after the token does not hide the share from the ask (${url})`);
  }
});

test('a 1fichier address that names no share is the browser’s without being asked', async () => {
  const http = mockHttp([]);
  // The site's own routes: a /dir/ path read as a share could be called dead by mistake, and the
  // catalog holds 21 of them (the three asked on 2026-12-29 answered 200 with a listing).
  await assert.rejects(createSourceResolver({ http }).resolve({ ...FICHIER, url: 'https://1fichier.com/dir/73uVeCjq', browserUrl: 'https://1fichier.com/dir/73uVeCjq' }, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked.length, 0, 'nothing is asked of an address that names no share');
});

test('1fichier’s generated file address is the file itself, had directly', async () => {
  // The address the browser comes away with on a live one: the file, not its wait page, so it is
  // never asked — and never sent back to the browser it came from.
  const file = { url: 'https://a-18.1fichier.com/AbCdEfGhIj', browserUrl: 'https://a-18.1fichier.com/AbCdEfGhIj', requiresBrowser: true, provider: '1fichier.com' };
  assert.equal(sourceKind(file), 'direct');
  const http = mockHttp([]);
  const resolved = await createSourceResolver({ http }).resolve(file, {});
  assert.equal(resolved.url, file.url);
  assert.equal(http.asked.length, 0, 'a direct address is handed over, never asked');
});

// FileCrypt answers every address the same way: HTTP 403 with Cloudflare's own "Just a moment..."
// page behind it, whatever the user agent — 40 of the catalog's 334 addresses asked on 2026-12-29
// with two user agents, plus two addresses no catalog row could name and two routes of an API the
// host might have had, every one of the 44 the same wall. Nothing behind it says whether the file
// is there, so unlike Mocha's API, AkiraBox's and 1fichier's own 404 there is no word of its own
// to read without the browser: the 403 is the host's check and never a dead link, and `request`'s
// own answer to it — BrowserRequired, never "Source unavailable" — is the right one. Its rows are
// paused besides (state/paused-hosts.js PAUSED_FILTERS): out of every game and out of Browse's
// host filter, and nothing here unpauses them.
const FILECRYPT = { url: 'https://filecrypt.cc/Container/D6A7AE08FE.html', browserUrl: 'https://filecrypt.cc/Container/D6A7AE08FE.html', requiresBrowser: true, provider: 'Filecrypt' };
const FILECRYPT_WALL = { match: /^https:\/\/filecrypt\.cc\//, status: 403, text: '<title>Just a moment...</title>' };

test('a FileCrypt source is a browser row and stays out of the catalog', () => {
  assert.equal(sourceKind(FILECRYPT), 'browser', 'the catalog’s own flag speaks for it, and the host is never asked');
  assert.equal(pausedSource(FILECRYPT), true, 'its host is paused, so its rows are out of every game');
  assert.equal(pausedFilter('filecrypt'), true, 'and out of Browse’s host filter');
});

test('a FileCrypt address goes to the browser, and its wall is never a dead link', async () => {
  const http = mockHttp([FILECRYPT_WALL]);
  await assert.rejects(createSourceResolver({ http }).resolve(FILECRYPT, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.asked.length, 0, 'nothing is asked of a host whose answer says nothing about the file');
  // Asked anyway — a final address pasted by hand — its 403 still reads as the check it is.
  const pasted = mockHttp([FILECRYPT_WALL]);
  await assert.rejects(
    createSourceResolver({ http: pasted }).resolve(FILECRYPT, { directURL: FILECRYPT.url }),
    (error) => error instanceof BrowserRequired,
    'a wall is the browser’s to pass, never a link that stopped working'
  );
  assert.deepEqual(pasted.asked, [['HEAD', FILECRYPT.url, undefined, undefined]], 'one head asks, and the answer is a check');
});

