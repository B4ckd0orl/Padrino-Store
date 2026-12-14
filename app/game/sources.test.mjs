import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('../state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { batchReleases, describeSource, preferredRelease, sourceSections } = await import('./sources.js');

// Two sources every safety check passes (state/game/sources.js ranked) — same host, same group,
// same health — the plain one first in the list, so only the format can move the recommendation.
const plain = {
  id: 'plain',
  provider: 'Padrino CDN',
  url: 'https://cdn.padrino.example/games/Fixture.zip',
  label: 'USA 10.xx',
  version: 'v1.00',
  sizeBytes: 1073741824,
};
const image = {
  id: 'image',
  provider: 'Padrino CDN',
  url: 'https://cdn.padrino.example/games/Fixture.exfat',
  label: 'USA 10.xx',
  version: 'v1.00',
  sizeBytes: 1073741824,
};

test('an exFAT image is the recommended source over a plain download of the same host', () => {
  assert.equal(describeSource(image).exfat, true, 'the row knows it carries an image');
  assert.equal(describeSource(plain).exfat, false);
  assert.equal(preferredRelease([plain, image]), 1, 'the exFAT row wins from second place');
});

test('the recommendation never crosses a safety gate for the format', () => {
  // A dead exFAT link is dead first: unavailable loses to a live source whatever its format.
  const dead = { ...image, id: 'dead', unavailableReason: 'Removed by the host' };
  assert.equal(preferredRelease([plain, dead]), 0);
  // A backport of the game, or only its files to copy over an install, stays behind the game.
  const backport = { ...image, id: 'backport', label: 'USA 10.xx BackPort 4.xx' };
  assert.equal(preferredRelease([plain, backport]), 0);
});

test('sections list exFAT images first and leave the rest in their own order', () => {
  const third = { ...plain, id: 'third', url: 'https://cdn.padrino.example/games/Other.rar' };
  const direct = sourceSections([plain, image, third]).find((section) => section.group === 'direct');
  assert.deepEqual(direct.items.map((item) => item.index), [1, 0, 2],
    'the image first, the others where the list had them');
});

test('browser rows keep their parts order behind an exFAT image', () => {
  const many = { id: 'many', provider: 'Vikingfile', url: 'https://vikingfile.com/f/many', parts: [{ sources: [{}] }, { sources: [{}] }] };
  const few = { id: 'few', provider: 'Vikingfile', url: 'https://vikingfile.com/f/few' };
  const mirror = { id: 'mirror', provider: 'Vikingfile', url: 'https://vikingfile.com/f/mirror.exfat' };
  const browser = sourceSections([many, few, mirror]).find((section) => section.group === 'browser');
  assert.deepEqual(browser.items.map((item) => item.index), [2, 1, 0],
    'the image first, then the fewest parts, then the place each row had');
});

// A source whose grant the app resolves on its own (sharer.sh) never needs the console's browser;
// VikingFile's file is taken out of the browser, so that row still does. The app recommends the
// first ahead of the second, whatever order the two are listed in.
const sharer = {
  id: 'r-sharer',
  provider: 'Sharer',
  url: 'https://sharer.sh/S57TbVp',
  label: 'Sharer.sh (v01.002)',
  version: '01.002',
  sizeBytes: 222278521051,
  requiresBrowser: false,
};
const viking = {
  id: 'r-gtavi-vikingfile',
  provider: 'VikingFile',
  url: 'https://vik1ngf1le.online/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  label: 'VikingFile (v01.002)',
  version: '01.002',
  sizeBytes: 205850000000,
  requiresBrowser: true,
};

test('sharer.sh is the recommended source of a game VikingFile also carries', () => {
  assert.equal(describeSource(sharer).group, 'page', 'the app reaches its file itself');
  assert.equal(describeSource(viking).group, 'browser', 'that one waits for the capture');
  assert.equal(preferredRelease([viking, sharer]), 1, 'sharer wins from second place, whatever order they are listed in');
  assert.equal(preferredRelease([sharer, viking]), 0, 'and stays first when it is already there');
});

// The game + add-ons press: the game's source, then one source per add-on, ready to queue.
const g1 = { id: 'g1', provider: 'AkiraBox', url: 'https://akirabox.com/f/base', label: 'EUR Base (v01.00)' };
const g2 = { id: 'g2', provider: 'VikingFile', url: 'https://vikingfile.com/f/base2', label: 'USA Base (v01.00)' };
const dead = { id: 'gd', provider: 'AkiraBox', url: 'https://akirabox.com/f/gone', label: 'EUR Base (v01.00)', unavailableReason: 'Removed by the host' };
const dlcA1 = { id: 'd1', provider: 'AkiraBox', url: 'https://akirabox.com/f/dlc1', label: 'DLC - AkiraBox' };
const dlcA2 = { id: 'd2', provider: 'AkiraBox', url: 'https://akirabox.com/f/dlc2', label: 'DLC - AkiraBox' };
const dlcB = { id: 'd3', provider: 'Romhunter', url: 'https://mediafire.com/file/dlc3', label: 'USA DLC (@Romhunter) - MediaFire' };

test('a game without add-ons has nothing to batch', () => {
  assert.deepEqual(batchReleases([g1, g2], 0), []);
  assert.deepEqual(batchReleases([g1, dead], 0), []);
});

test('the batch takes the picked game source and one source per add-on', () => {
  const all = [g1, g2, dlcA1, dlcA2, dlcB];
  assert.deepEqual(batchReleases(all, 1), [1, 2, 4],
    'the picked base first, then each add-on collapsed to one row');
  assert.deepEqual(batchReleases(all, 3), [1, 2, 4],
    'an add-on picked as the selection falls back to the recommended game source');
});

test('the batch never queues a dead source', () => {
  const all = [g1, dead, dlcA1, { ...dlcB, unavailableReason: 'Link expired' }];
  assert.deepEqual(batchReleases(all, 0), [0, 2],
    'the dead base and the dead add-on drop out; one live add-on remains');
  assert.deepEqual(batchReleases([dead, dlcA1], 0), [], 'with no live game source there is no batch');
});
