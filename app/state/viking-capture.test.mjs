import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { sourceKind } from './download-sources.js';
import { describeVikingCapture, validateVikingCapture, vikingLinkPage } from './viking-capture.js';

// GTA VI's page moved to a mirror host (vik1ngf1le.online): without it in every allowlist the
// engine read the captcha page as the file and failed with "notGameFile" before opening a browser.
const release = {
  url: 'https://vik1ngf1le.online/f/JbQIQC9EMm#GrandTheft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  browserUrl: 'https://vik1ngf1le.online/f/JbQIQC9EMm#GrandTheft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  requiresBrowser: true,
  label: 'VikingFile (v01.002)',
};
const filename = 'Grand Theft Auto VI [PPSA38500] [v01.002].pkg';
const page = '<div id="filename">Grand Theft Auto VI [PPSA38500] [v01.002].pkg</div><div id="size">205.85 GB</div>';

test('GTA VI is a vikingfile source that waits for the browser capture', () => {
  assert.equal(sourceKind(release), 'vikingfile');
  assert.equal(vikingLinkPage(release), false, 'it is not a vault page: the public metadata is read first');
});

test('the catalog entry carries the capture setup', () => {
  const entries = JSON.parse(readFileSync(new URL('../data/releases/PPSA38500.json', import.meta.url), 'utf8'));
  assert.equal(entries.length, 1);
  assert.equal(sourceKind(entries[0]), 'vikingfile', 'the mirror host is recognised');
  assert.equal(entries[0].requiresBrowser, true, 'the file is taken in the browser, never by a direct probe');
  assert.ok(entries[0].url.includes('#'), 'the link keeps its #fragment naming the file');
  assert.equal(entries[0].url, entries[0].browserUrl);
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
  const bytes = 205850000000;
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
