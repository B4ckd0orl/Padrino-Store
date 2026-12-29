import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { sourceKind } from './download-sources.js';
import { describeVikingCapture, validateVikingCapture, vikingFilePage, vikingLinkPage } from './viking-capture.js';

// GTA VI's page moved to a mirror host (vik1ngf1le.online): without it in every allowlist the
// engine read the captcha page as the file and failed with "notGameFile" before opening a browser.
const release = {
  url: 'https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  browserUrl: 'https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  requiresBrowser: true,
  label: 'VikingFile (v01.002)',
};
const filename = 'Grand Theft Auto VI [PPSA38500] [v01.002].pkg';
const page = '<div id="filename">Grand Theft Auto VI [PPSA38500] [v01.002].pkg</div><div id="size">205.85 GB</div>';
const bytes = 205850000000;

test('GTA VI is a vikingfile source that waits for the browser capture', () => {
  assert.equal(sourceKind(release), 'vikingfile');
  assert.equal(vikingLinkPage(release), false, 'it is not a vault page: the public metadata is read first');
});

test('the catalog entry carries the capture setup', () => {
  const entries = JSON.parse(readFileSync(new URL('../data/releases/PPSA38500.json', import.meta.url), 'utf8'));
  const viking = entries.find((entry) => sourceKind(entry) === 'vikingfile');
  assert.ok(viking, 'the VikingFile source is still one of the game’s sources');
  assert.equal(viking.requiresBrowser, true, 'the file is taken in the browser, never by a direct probe');
  assert.ok(viking.url.includes('#'), 'the link keeps its #fragment naming the file');
  assert.equal(viking.url, viking.browserUrl);
  assert.equal(viking.filename, filename, 'the catalog names the file the page itself names');
  assert.equal(viking.sizeBytes, bytes, 'the size the page shows, which the capture is held to');
});

test('the mirror host page is read for its file metadata', async () => {
  const http = {
    async request(url) {
      assert.equal(url, release.url.split('#')[0], 'the fragment is never sent to the server');
      return { status: 200, ok: true, url, headers: {}, text: async () => page };
    },
  };
  const metadata = await describeVikingCapture(http, release);
  assert.equal(metadata.filename, filename);
  assert.deepEqual(metadata.displaySize, { value: 205.85, precision: 2, unit: 'GB' });
});

test('a page on any other host is never read as a Vikingfile page', async () => {
  const http = { async request() { throw new Error('the page must not be fetched'); } };
  await assert.rejects(describeVikingCapture(http, { url: 'https://evil.example/f/JbQIQC9EMm' }), /Unsupported Vikingfile page/);
  await assert.rejects(describeVikingCapture(http, { url: 'https://vik1ngf1le.online/g/JbQIQC9EMm' }), /Unsupported Vikingfile page/);
});

test('a link captured on the mirror host is accepted', async () => {
  const url = `https://vik1ngf1le.online/d/JbQIQC9EMm/${encodeURIComponent(filename)}`;
  const http = {
    async request(target, options) {
      assert.equal(target, url);
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Range, 'bytes=0-0');
      return {
        status: 206,
        ok: true,
        url: target,
        headers: {
          'content-range': `bytes 0-0/${bytes}`,
          'content-length': '1',
          'content-type': 'application/octet-stream',
          etag: '"viking"',
        },
        text: async () => 'x',
      };
    },
  };
  const out = await validateVikingCapture(http, url, {
    filename,
    expectedBytes: null,
    displaySize: { value: 205.85, precision: 2, unit: 'GB' },
    catalogBytes: null,
  });
  assert.deepEqual(out, { url, expectedBytes: bytes });
});

test('a link on a host outside the allowlists is refused before any request', async () => {
  const metadata = { filename, expectedBytes: null, displaySize: null, catalogBytes: null };
  const http = { async request() { throw new Error('no request must be made'); } };
  await assert.rejects(
    validateVikingCapture(http, `https://evil.example/d/JbQIQC9EMm/${encodeURIComponent(filename)}`, metadata),
    /Captured link does not match the selected file/
  );
  await assert.rejects(
    validateVikingCapture(http, `https://vik1ngf1le.online/f/JbQIQC9EMm`, metadata),
    /Captured link does not match the selected file/
  );
});

// The page writes the name, the link serves it and the server's header names it, each with its own
// case and its own runs of spaces. Compared as they read, so a spelling of the same name is never
// read as another file (and never as this one when it really is another).
const probe = (headers) => ({
  async request(target, options) {
    assert.equal(options.headers.Range, 'bytes=0-0');
    return {
      status: 206,
      ok: true,
      url: target,
      headers: { 'content-range': `bytes 0-0/${bytes}`, 'content-length': '1', 'content-type': 'application/octet-stream', etag: '"viking"', ...headers },
      text: async () => 'x',
    };
  },
});
const metadata = { filename, expectedBytes: null, displaySize: { value: 205.85, precision: 2, unit: 'GB' }, catalogBytes: null };

test('the same name spelled another way in the link is the same file', async () => {
  const spaced = 'https://vik1ngf1le.online/d/JbQIQC9EMm/grand%20theft%20auto%20vi%20%5BPPSA38500%5D%20%5Bv01.002%5D.pkg';
  assert.deepEqual(await validateVikingCapture(probe({}), spaced, metadata), { url: spaced, expectedBytes: bytes });
  const plus = 'https://vik1ngf1le.online/d/JbQIQC9EMm/Grand+Theft+Auto+VI+[PPSA38500]+[v01.002].pkg';
  assert.deepEqual(await validateVikingCapture(probe({}), plus, metadata), { url: plus, expectedBytes: bytes });
});

test('a response header naming the file another way is still this file', async () => {
  const url = `https://vik1ngf1le.online/d/JbQIQC9EMm/${encodeURIComponent(filename)}`;
  const out = await validateVikingCapture(probe({ 'content-disposition': 'attachment; filename="grand theft auto vi  [PPSA38500] [v01.002].pkg"' }), url, metadata);
  assert.deepEqual(out, { url, expectedBytes: bytes });
});

test('a response header naming another file is refused', async () => {
  const url = `https://vik1ngf1le.online/d/JbQIQC9EMm/${encodeURIComponent(filename)}`;
  await assert.rejects(
    validateVikingCapture(probe({ 'content-disposition': 'attachment; filename="Some.Other.Game.pkg"' }), url, metadata),
    /Captured response names a different file/
  );
});

// Each check of the capture's validation says which one refused: they were one sentence between
// them, so a capture that failed on the console could not say whether the link was gone, the page
// had answered instead of the file, or the response carried no size at all (2026-12-29). The
// catalogue's own /d/ routes answered 404 to every one of five asked that day, and "failed
// validation or expired, reopen the page" sent the player back to a page that was never the
// problem: a status the host gives is read as that status, the way it is everywhere else.
const answer = (status, headers = {}, body = 'x') => ({
  async request(target, options) {
    assert.equal(options.headers.Range, 'bytes=0-0');
    return { status, ok: status >= 200 && status < 300, url: target, headers, text: async () => body };
  },
});
const link = `https://vik1ngf1le.online/d/JbQIQC9EMm/${encodeURIComponent(filename)}`;
const OK = {
  'content-range': `bytes 0-0/${bytes}`,
  'content-length': '1',
  'content-type': 'application/octet-stream',
  etag: '"viking"',
};

test('a link the host no longer serves says so as a status, not as a retry', async () => {
  await assert.rejects(validateVikingCapture(answer(404, { 'content-type': 'text/html' }, '<html>404</html>'), link, metadata), /HTTP 404/);
  await assert.rejects(validateVikingCapture(answer(410, { 'content-type': 'application/json' }, '{}'), link, metadata), /HTTP 410/);
});

test('a page answering where the file should be says it is a page', async () => {
  await assert.rejects(
    validateVikingCapture(answer(200, { 'content-type': 'text/html; charset=utf-8' }, '<html>check</html>'), link, metadata),
    /opens a web page, not the file/,
    'named before the range, which a page served with 200 also lacks'
  );
  await assert.rejects(
    validateVikingCapture(answer(200, { 'content-type': 'application/json' }, '{}'), link, metadata),
    /answered a document, not the file/
  );
});

test('each remaining check says which one refused', async () => {
  await assert.rejects(validateVikingCapture(answer(200, { 'content-type': 'application/octet-stream', 'content-length': '1' }), link, metadata), /does not serve a byte range/);
  await assert.rejects(validateVikingCapture(answer(206, { ...OK, 'content-length': '9' }, 'ninebytes'), link, metadata), /did not serve the byte/);
  await assert.rejects(validateVikingCapture(answer(206, { 'content-range': 'bytes 0-0/*', 'content-length': '1', 'content-type': 'application/octet-stream', etag: '"viking"' }), link, metadata), /did not say how large/);
  await assert.rejects(validateVikingCapture(answer(206, { ...OK, 'content-range': 'bytes 0-0/12345' }), link, metadata), /not the size of the selected release/);
  await assert.rejects(validateVikingCapture(answer(206, { ...OK, etag: '', 'last-modified': '' }), link, metadata), /no stable identity/);
});

// A vault may open any of Vikingfile's mirrors: the capture's page mode recognizes the /f/ page URL
// in browser memory only when the payload knows the host, so every mirror has to be on both lists.
test('a Vikingfile file page is recognized on every mirror', () => {
  assert.equal(vikingFilePage('https://vikingfile.com/f/JbQIQC9EMm'), true);
  assert.equal(vikingFilePage('https://vik1ngfile.site/f/JbQIQC9EMm'), true);
  assert.equal(vikingFilePage('https://vik1ngf1le.online/f/JbQIQC9EMm'), true, 'the mirror GTA VI uses');
  assert.equal(vikingFilePage('https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg'), true, 'the fragment never reaches the page');
  assert.equal(vikingFilePage('https://vik1ngf1le.online/d/JbQIQC9EMm/Grand%20Theft%20Auto%20VI.pkg'), false, 'a file link is no page');
  assert.equal(vikingFilePage('https://vik1ngf1le.online/f/short'), false, 'the id is ten characters');
  assert.equal(vikingFilePage('https://evil.example/f/JbQIQC9EMm'), false, 'another host serves no Vikingfile page');
  assert.equal(vikingFilePage('https://link-vault.org/c/oeSJ8lHw#VikingFile'), false, 'a vault is not the page it opens');
  assert.equal(vikingFilePage(''), false, 'no url is no page');
});

// Vikingfile hands each file to one of its own servers (ar., am., zo. ... .vikingfile.com, seen
// 2026-10-18): a link a download node served matched none of the /d/ prefixes and was refused as
// another file's, so whichever node served a file decided whether it could be captured at all
// (2026-12-20). A node's own address is Vikingfile's own now, encoded or not.
test("a download node's file link is accepted like the host's own", async () => {
  const metadata = {filename, expectedBytes: null, displaySize: {value: 205.85, precision: 2, unit: 'GB'}, catalogBytes: bytes};
  const probe = {
    request: async () => ({
      status: 206, ok: true, url: '', headers: {
        'content-range': `bytes 0-0/${bytes}`, 'content-length': '1',
        'content-type': 'application/octet-stream', etag: '"test"',
      }, text: async () => 'x',
    }),
  };
  const routes = [
    `https://vikingfile.com/d/Ab01234567/${encodeURIComponent(filename)}`,
    `https://ar.vikingfile.com/d/Ab01234567/${encodeURIComponent(filename)}`,
    `https://zo.vikingfile.com/d/Ab01234567/${filename.replace(/ /g, '+')}`,
  ];
  for (const route of routes) {
    await assert.doesNotReject(() => validateVikingCapture(probe, route, metadata, {aborted: false, addEventListener() {}, removeEventListener() {}}), route);
  }
  await assert.rejects(() => validateVikingCapture(probe, `https://evil.example/d/Ab01234567/${filename}`, metadata, {aborted: false, addEventListener() {}, removeEventListener() {}}),
    /does not match/, "another host's link is still refused");
});
