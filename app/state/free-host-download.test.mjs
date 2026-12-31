import assert from 'node:assert/strict';
import test from 'node:test';

import { BrowserRequired, createSourceResolver } from './download-sources.js';
import { SourceCooldown } from './retry-policy.js';

// The free host's own page, as it answered on 2026-12-30: /<code> redirects to /download?f=, whose
// markup carries the countdown element with every field its button posts, and no <form> at all.
const CODE = 'abc123def456';
const PAGE = `https://filekeeper.net/${CODE}`;
const LANDING = 'https://filekeeper.net/download?f=fgwhixsuycfkxj3ip3qmgly';
const FILE = 'https://edge01.fetchio.cc/f/signed-link?sig=abc&ex=1798786281';
const page = (extra = '') => `<html><body>
  <div id="download-countdown" class="w-full"
       data-countdown="5"
       data-code="${CODE}"
       data-referer=""
       data-rand=""
       data-dl-token="1798670960.5.2f60c8ec27f3e41916b4cc61"
       data-method=""
       data-has-password="false"
       data-has-captcha="false">${extra}</div>
  <script>const widget = '<div class="cf-turnstile"></div>';</script>
</body></html>`;

const html = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, url: LANDING, headers: { 'content-type': 'text/html' }, text: async () => body });
const redirect = (location) => ({ ok: false, status: 302, url: PAGE, headers: { location }, text: async () => '' });
const head = (headers = {}) => ({ ok: true, status: 200, url: FILE, headers: { 'content-type': 'application/octet-stream', 'content-length': '15739387904', ...headers }, text: async () => '' });

function fixture(handler, { wait } = {}) {
  const calls = [], waits = [];
  const resolver = createSourceResolver({
    http: { request: async (url, options = {}) => { calls.push({ url, ...options }); return handler(url, options, calls.length); } },
    wait: wait || (async (ms) => { waits.push(ms); }),
  });
  return { calls, waits, resolve: (signal) => resolver.resolve({ url: PAGE }, { signal }) };
}

test("the page's own fields are read, its countdown waited out, and its link proved a file", async () => {
  const f = fixture((url, options) => {
    if ((options.method || 'GET') === 'POST') {
      assert.equal(url, PAGE, "the form goes to the file's own address, which needs no cookie");
      assert.match(options.body, /^op=download2/);
      assert.match(options.body, /id=abc123def456/);
      assert.match(options.body, /dl_token=1798670960\.5\.2f60c8ec27f3e41916b4cc61/);
      assert.match(options.body, /method_free=Free%20download/, "the page's own default when it names none");
      assert.match(options.body, /down_direct=1/);
      assert.equal(options.headers.Origin, 'https://filekeeper.net');
      assert.equal(options.headers.Referer, PAGE);
      return redirect(FILE);
    }
    if (options.method === 'HEAD') return head();
    return html(page());
  });
  const out = await f.resolve();
  assert.equal(out.url, FILE);
  assert.equal(out.expectedBytes, 15739387904, "the file's own length replaces the catalog's rounded size");
  assert.equal(out.rejectHtml, true);
  assert.deepEqual(f.waits, [5000], 'the countdown the page itself shows');
  assert.ok(f.calls.every((call) => !('Cookie' in (call.headers || {}))), 'no cookie of the browser is ever sent');
  assert.ok(f.calls.every((call) => !/<script/i.test(JSON.stringify(call))), 'no script of the page runs');
});

test('a file behind a password is the browser’s, and no form is posted for it', async () => {
  const f = fixture(() => html(page().replace('data-has-password="false"', 'data-has-password="true"')));
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired && /password/.test(error.message));
  assert.equal(f.calls.length, 1, 'the page was read and nothing was posted');
  assert.deepEqual(f.waits, []);
});

test('a file behind a human check is the browser’s, and no form is posted for it', async () => {
  const f = fixture(() => html(page().replace('data-has-captcha="false"', 'data-has-captcha="true"')));
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired && /human check/.test(error.message));
  assert.equal(f.calls.length, 1);
});

test('a page with no form of its own is the browser’s, not a guess', async () => {
  const f = fixture(() => html('<html><body>Just a page</body></html>'));
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired);
  assert.equal(f.calls.length, 1, 'nothing was posted to a page that showed no form');
});

test('a countdown longer than a minute is the browser’s to wait out', async () => {
  const f = fixture(() => html(page().replace('data-countdown="5"', 'data-countdown="120"')));
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired);
  assert.deepEqual(f.waits, [], 'the app does not sit through it');
  assert.equal(f.calls.length, 1);
});

test('the page speaking for another file is not the file that was asked for', async () => {
  const f = fixture(() => html(page().replace(`data-code="${CODE}"`, 'data-code="zzzzzzzzzzzz"')));
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired);
  assert.equal(f.calls.length, 1);
});

test('cancelling during the countdown stops before the form is posted', async () => {
  const signal = { aborted: false, addEventListener() {}, removeEventListener() {} };
  const f = fixture(() => html(page()), {
    wait: () => { signal.aborted = true; },
  });
  await assert.rejects(f.resolve(signal), /Cancelled/);
  assert.equal(f.calls.length, 1, 'no form left after the cancel');
});

test('a gateway that refuses HEAD is proven with one bounded byte', async () => {
  const f = fixture((url, options) => {
    if (!options.method) return html(page());
    if (options.method === 'POST') return redirect(FILE);
    if (options.method === 'HEAD') return { ok: false, status: 405, url: FILE, headers: {}, text: async () => '' };
    assert.equal(options.headers.Range, 'bytes=0-0', 'the bounded range');
    assert.equal(options.maxBytes, 8192, 'and only a byte of it is read');
    return { ok: true, status: 206, url: FILE, headers: { 'content-type': 'application/octet-stream', 'content-range': 'bytes 0-0/15739387904', 'content-length': '1' }, text: async () => 'x' };
  });
  const out = await f.resolve();
  assert.equal(out.url, FILE);
  assert.equal(out.expectedBytes, 15739387904, 'the total size the range names');
});

test('an answer that is a page is never handed to the queue as a file', async () => {
  const f = fixture((url, options) => {
    if ((options.method || 'GET') === 'POST') return redirect(FILE);
    return head({ 'content-type': 'text/html' });
  });
  await assert.rejects(f.resolve(), (error) => error instanceof BrowserRequired);
});

test('a range that names no file, and a HEAD that named no length, stop at the browser', async () => {
  const noTotal = fixture((url, options) => {
    if (!options.method) return html(page());
    if (options.method === 'POST') return redirect(FILE);
    if (options.method === 'HEAD') return { ok: false, status: 405, url: FILE, headers: {}, text: async () => '' };
    return { ok: true, status: 206, url: FILE, headers: { 'content-type': 'application/octet-stream', 'content-length': '1' }, text: async () => 'x' };
  });
  await assert.rejects(noTotal.resolve(), (error) => error instanceof BrowserRequired);
  const silent = fixture((url, options) => {
    if (!options.method) return html(page());
    if (options.method === 'POST') return redirect(FILE);
    if (options.method === 'HEAD') return { ok: true, status: 200, url: FILE, headers: { 'content-type': 'application/octet-stream' }, text: async () => '' };
    return { ok: false, status: 405, url: FILE, headers: {}, text: async () => '' };
  });
  // The file was served and only its length is missing: it is had without it, as it was before.
  assert.equal((await silent.resolve()).url, FILE);
});

test('a file the host no longer has is a dead link, not a check to sit through', async () => {
  const f = fixture(() => ({ ok: false, status: 404, url: PAGE, headers: {}, text: async () => 'File removed' }));
  await assert.rejects(f.resolve(), /Source unavailable: HTTP 404/);
  assert.equal(f.calls.length, 1);
});

test("the host's own words when it hands no file over", async () => {
  const f = fixture((url, options) => (options.method || 'GET') === 'POST' ? html('<html><body>No file</body></html>') : html(page()));
  await assert.rejects(f.resolve(), /Source unavailable: FileKeeper gave no file\. Choose another source\./);
});

test('an answer naming the file in JSON is followed to it', async () => {
  const f = fixture((url, options) => {
    if ((options.method || 'GET') === 'POST') return { ok: true, status: 200, url: PAGE, headers: { 'content-type': 'application/json' }, text: async () => JSON.stringify({ url: encodeURIComponent(FILE) }) };
    if (options.method === 'HEAD') return head();
    return html(page());
  });
  assert.equal((await f.resolve()).url, FILE, 'the wrapper comes off once, the escapes inside stay');
});

test('a rate limit that never lifts hands the source its own cooldown', async () => {
  const f = fixture((url, options) => {
    if ((options.method || 'GET') === 'POST') return { ok: false, status: 429, url: PAGE, headers: { 'retry-after': '600' }, text: async () => 'Too many requests' };
    return html(page());
  }, { wait: async () => {} });
  await assert.rejects(f.resolve(), (error) => error instanceof SourceCooldown && error.kind === 'filekeeper' && error.seconds === 605);
});
