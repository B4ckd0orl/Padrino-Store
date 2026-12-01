import assert from 'node:assert/strict';
import test from 'node:test';

import { BrowserRequired, RESOLVED_KINDS, createSourceResolver, sourceKind } from './download-sources.js';
import { pausedFilter, pausedSource } from './paused-hosts.js';
import { turnBusy } from './net-turn.js';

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

test('a resolution holds the network turn while it runs, and lets go when it settles', async () => {
  const http = mockHttp([]);
  const request = http.request.bind(http);
  let during = null;
  http.request = (url, options) => {
    during = turnBusy();
    return request(url, options);
  };
  await assert.rejects(createSourceResolver({ http }).resolve({ url: 'https://rootz.so/d/GONE00' }, {}),
    /Source unavailable: HTTP 404/);
  assert.equal(during, true, 'the turn is held while the resolution makes its requests');
  assert.equal(turnBusy(), false, 'and released when it settles');
});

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

test('the Vikingfile mirror host opens the browser check instead of reading the captcha as the file', async () => {
  const page = {
    url: 'https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
    browserUrl: 'https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
    requiresBrowser: true,
  };
  assert.equal(sourceKind(page), 'vikingfile');
  // The page answers 200 with a captcha and no download-link href: the engine must ask for the
  // browser, never hand the HTML to the downloader as if it were the package (issue notGameFile).
  const asked = [];
  const http = {
    async request(url) {
      asked.push(url);
      return { status: 200, ok: true, url, headers: { 'content-type': 'text/html' }, text: async () => '<html><div id="download-link"></div></html>' };
    },
  };
  await assert.rejects(createSourceResolver({ http }).resolve(page, {}), (error) => error instanceof BrowserRequired);
  assert.equal(asked[0], page.url.split('#')[0], 'the fragment stays out of the request');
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

test('sharer.sh is a source the app reaches the file of on its own', () => {
  assert.equal(sourceKind(SHARER), 'sharer');
  assert.ok(RESOLVED_KINDS.has('sharer'));
  assert.equal(pausedSource(SHARER), false, 'the resolver reaches its file, so it is never paused');
  assert.equal(pausedFilter('sharer.sh'), false, 'sharer.sh stays in the host filter');
});

test('a ready grant hands over the file itself, checked before the download starts', async () => {
  const http = sharerHttp(sharerAnswer('ready', { url: FILE }));
  const out = await createSourceResolver({ http }).resolve(SHARER, {});
  assert.equal(out.url, FILE);
  assert.equal(out.expectedBytes, BYTES, 'the file’s own length replaces the catalog’s');
  assert.equal(out.rejectHtml, true);
  assert.equal(http.posts.length, 1);
  assert.equal(http.posts[0].headers.origin, 'https://sharer.sh', 'the API answers only its own page’s origin');
  assert.equal(http.posts[0].headers.Referer, SHARER.url);
  assert.equal(http.posts[0].body.slug, 'S57TbVp');
  assert.match(http.posts[0].body.intentId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'a UUID v4 the console can make without crypto.randomUUID');
  assert.deepEqual(http.heads, [['HEAD', FILE]], 'the file itself is probed, not the page');
});

test('a file still preparing is asked again with the same intent', async () => {
  const http = sharerHttp((body, n) => (n === 1 ? { state: 'preparing', hintMs: 1 } : { state: 'ready', url: FILE }));
  const out = await createSourceResolver({ http }).resolve(SHARER, {});
  assert.equal(out.url, FILE);
  assert.equal(http.posts.length, 2, 'the hint it gave is waited out and it is asked again');
  assert.equal(http.posts[1].body.poll, true, 'the second ask says it is a poll');
  assert.equal(http.posts[1].body.intentId, http.posts[0].body.intentId, 'the same intent carries on');
});

test('a grant that expired asks once more with a new intent', async () => {
  const http = sharerHttp((body, n) => (n === 1 ? { state: 'expired' } : { state: 'ready', url: FILE }));
  const out = await createSourceResolver({ http }).resolve(SHARER, {});
  assert.equal(out.url, FILE);
  assert.notEqual(http.posts[1].body.intentId, http.posts[0].body.intentId, 'an expired grant is renewed once');
  assert.equal(http.posts.length, 2, 'twice over is the link itself going away');
});

test('a file sharer never prepares fails as a host to come back to', async () => {
  const http = sharerHttp(sharerAnswer('preparing', { hintMs: 1 }));
  await assert.rejects(createSourceResolver({ http }).resolve(SHARER, {}), /still preparing the file\. Try again later/);
  assert.ok(http.posts.length > 8, 'it is asked its whole set of times first');
});

test('sharer says plainly when it has no file for the link', async () => {
  for (const state of ['not_found', 'retired']) {
    const http = sharerHttp(sharerAnswer(state));
    await assert.rejects(createSourceResolver({ http }).resolve(SHARER, {}), /Source unavailable: Sharer has no file for this link/);
  }
});

test('a password-locked sharer file says so instead of opening the browser', async () => {
  const http = sharerHttp(sharerAnswer('locked'));
  await assert.rejects(createSourceResolver({ http }).resolve(SHARER, {}), /download password/);
});

test('a busy sharer is a wait the queue makes, not a dead link', async () => {
  const http = { async request() { return { status: 429, ok: false, url: GRANT, headers: {} }; } };
  await assert.rejects(createSourceResolver({ http }).resolve(SHARER, {}), /Sharer answered HTTP 429\. Try again later\./);
});

test('a refused sharer answer opens the browser check, a gone one is a dead link', async () => {
  const refused = { async request() { return { status: 403, ok: false, url: GRANT, headers: {} }; } };
  await assert.rejects(createSourceResolver({ http: refused }).resolve(SHARER, {}), (error) => error instanceof BrowserRequired);
  const gone = { async request() { return { status: 404, ok: false, url: GRANT, headers: {} }; } };
  await assert.rejects(createSourceResolver({ http: gone }).resolve(SHARER, {}), /Source unavailable: HTTP 404\. Choose another source\./);
});

test('a sharer address with no slug opens the browser check', async () => {
  const http = sharerHttp(sharerAnswer('ready', { url: FILE }));
  await assert.rejects(createSourceResolver({ http }).resolve({ url: 'https://sharer.sh/' }, {}), (error) => error instanceof BrowserRequired);
  assert.equal(http.posts.length, 0, 'nothing is asked without a file to ask for');
});
