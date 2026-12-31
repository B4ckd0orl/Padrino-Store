import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('../state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { batchReleases, describeSource, isDlc, preferredRelease, sourceSections } = await import('./sources.js');
const { kindOf } = await import('../state/release-kind.js');
const { isPatchOnly } = await import('../state/release-sets.js');
const { isPs5Package } = await import('../state/firmware.js');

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

// How the file is had outranks how it is carried and who carries it (sources.js ranked): a source
// the app takes without the console's browser is the recommended one whenever the game has one —
// neither an exFAT image on a browser host nor a host's own rank moves it down (2026-12-29).
const browserImage = { id: 'vf-image', provider: 'VikingFile', url: 'https://vikingfile.com/f/Fixture.exfat', label: 'USA', sizeBytes: 1073741824 };
const directFile = { id: 'mirror-pkg', provider: 'Mirror', url: 'https://mirror.example.com/games/Fixture.pkg', label: 'USA', sizeBytes: 1073741824 };

test('a source taken without the browser is recommended over an exFAT image that needs it', () => {
  assert.equal(describeSource(browserImage).group, 'browser', 'the image row is still a browser row');
  assert.equal(describeSource(browserImage).exfat, true, 'and it is an image');
  assert.equal(describeSource(directFile).group, 'direct');
  assert.equal(preferredRelease([browserImage, directFile]), 1, 'the direct row is recommended');
});

test('a page the app reads itself is recommended over a browser row of a better-ranked host', () => {
  const confirmed = { id: 'vf-page', provider: 'VikingFile', url: 'https://vikingfile.com/f/Fixture.pkg', label: 'USA' };
  const ownPage = { id: 'rootz-page', provider: 'Rootz', url: 'https://www.rootz.so/d/abc123', label: 'USA' };
  assert.equal(describeSource(confirmed).group, 'browser');
  assert.equal(describeSource(ownPage).group, 'page');
  assert.equal(preferredRelease([confirmed, ownPage]), 1, 'the page row wins on the group, not on the host');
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
  assert.deepEqual(batchReleases(all, 3), [0, 2, 4],
    'an add-on picked as the selection falls back to the recommended game source, which since the 2026-12-30 audit is the AkiraBox row, its host ranking first among the browser hosts');
});

test('the batch never queues a dead source', () => {
  const all = [g1, dead, dlcA1, { ...dlcB, unavailableReason: 'Link expired' }];
  assert.deepEqual(batchReleases(all, 0), [0, 2],
    'the dead base and the dead add-on drop out; one live add-on remains');
  assert.deepEqual(batchReleases([dead, dlcA1], 0), [], 'with no live game source there is no batch');
});

// "Game + add-ons" means the game, never an update or a patch of it. These two are named by the
// scene in the same label field as everything else (state/release-kind.js).
const upd = { id: 'u1', provider: 'AkiraBox', url: 'https://akirabox.com/f/update', label: 'UPDATE - AkiraBox' };
const pat = { id: 'p1', provider: 'AkiraBox', url: 'https://akirabox.com/f/patch', label: 'PATCH - AkiraBox' };

test('an update is never queued as if it were the game', () => {
  // The update reaches the player sooner than the base game does, so it won the ranking and the
  // press queued an update with nothing to put it on (2026-12-18).
  const all = [g2, upd, dlcA1];
  assert.deepEqual(batchReleases(all, 1), [0, 2],
    'even with the update selected, the batch goes and gets the game');
  assert.deepEqual(batchReleases(all, 0), [0, 2]);
});

test('a patch is never queued as if it were the game', () => {
  const all = [g2, pat, dlcA1];
  assert.deepEqual(batchReleases(all, 1), [0, 2]);
});

test('a game with only updates and add-ons has nothing to batch', () => {
  assert.deepEqual(batchReleases([upd, dlcA1], 0), [],
    'no game source, no batch: an update is not a game to hang add-ons on');
});

test('an update and a patch are listed under their own heading', () => {
  // Until this was written the groups were built and then dropped on the floor, so every update and
  // patch was missing from the sheet entirely (2026-12-18).
  const sections = sourceSections([plain, upd, pat, dlcA1]);
  const at = (group) => sections.find((section) => section.group === group).items.map((item) => item.index);
  assert.deepEqual(at('direct'), [0], 'the game is under the game');
  assert.deepEqual(at('update'), [1]);
  assert.deepEqual(at('patch'), [2]);
  assert.deepEqual(at('dlc'), [3]);
});

// The catalog's own release files, read straight from disk: the ranking is judged against every
// game the data holds, not against the handful a unit test could spell out.
const RELEASES = new URL('../data/releases/', import.meta.url);
// A source of the game the console can have without opening the browser: a direct address or a
// host page the app reads itself, alive, and carrying the game rather than an add-on, an update
// or a patch. The gates ranked() puts ahead of the group — a dead link, a backport, a package the
// console refuses — are left out here for the same reason they are left out there.
const withoutBrowser = (release) => {
  if (describeSource(release).group !== 'direct' && describeSource(release).group !== 'page') return false;
  if (release.unavailableReason) return false;
  if (['dlc', 'update', 'patch'].includes(kindOf(release))) return false;
  return !isDlc(release) && !isPatchOnly(release) && !isPs5Package(release) && !/\bback\s*port\b/i.test(release.label || '');
};

test('the recommendation never needs the browser while the game has a source that does not', () => {
  let games = 0;
  let withSource = 0;
  const wrong = [];
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases) || !releases.length) continue;
    games += 1;
    if (!releases.some(withoutBrowser)) continue;
    withSource += 1;
    // What is recommended may still be a row ranked() puts ahead of the group — an update, a
    // backport, a package the console refuses — but never one the console's browser has to open.
    const top = releases[preferredRelease(releases)];
    if (describeSource(top).group !== 'browser') continue;
    wrong.push(`${file}: ${top.provider}`);
  }
  assert.ok(games > 5000, `the catalog is on disk (${games} games)`);
  assert.ok(withSource > 2000, `${withSource} games have a source the app takes without the browser`);
  assert.equal(wrong.length, 0, `${wrong.length} games recommend a browser source anyway: ${wrong.slice(0, 5).join(', ')}`);
});

// AkiraBox's file page waits on a Turnstile check only the console's browser passes
// (state/download-sources.js akirabox), so its rows are browser rows however the kind is spelled:
// never a page the app reads itself, and so never a row the sheet can put above a source it can
// have. The kind lives in GATED for the same reason (game/sources.js access).
test('every AkiraBox row of the catalog is a browser row', () => {
  const wrong = [];
  let rows = 0;
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases)) continue;
    for (const release of releases) {
      let host;
      try {
        host = new URL(release.browserUrl || release.url || '').host.replace(/^www\./, '');
      } catch {
        continue;
      }
      if (!/(?:^|\.)akirabox\.(?:com|to)$/.test(host)) continue;
      rows += 1;
      const group = describeSource(release).group;
      if (group === 'browser') continue;
      wrong.push(`${file}: ${release.url} (${group})`);
    }
  }
  assert.ok(rows > 10000, `${rows} AkiraBox rows are on disk`);
  assert.deepEqual(wrong, [], `${wrong.length} AkiraBox rows are not browser rows: ${wrong.slice(0, 3).join(', ')}`);
});

// Mocha's share page waits on a Cloudflare check only the console's browser passes, and its own
// API says which of its shares the host still holds (state/download-sources.js mocha): a share it
// has let go answers HTTP 410 and reads as the dead link it is, a live one goes on to the browser.
// Either way the row is a browser row — never a page the app reads itself, and so never a row the
// sheet can put above a source it can have. The kind lives in GATED for the same reason
// (game/sources.js access): 2.578 rows across 1.157 games, counted with tools/direct-audit.mjs
// on 2026-12-29.
test('every Mocha row of the catalog is a browser row', () => {
  const wrong = [];
  let rows = 0;
  let games = 0;
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases)) continue;
    let mine = 0;
    for (const release of releases) {
      let host;
      try {
        host = new URL(release.browserUrl || release.url || '').host.replace(/^www\./, '');
      } catch {
        continue;
      }
      if (!/(?:^|\.)mocha\.my$/.test(host)) continue;
      rows += 1;
      mine += 1;
      const group = describeSource(release).group;
      if (group === 'browser') continue;
      wrong.push(`${file}: ${release.url} (${group})`);
    }
    if (mine) games += 1;
  }
  assert.ok(rows > 2500, `${rows} Mocha rows are on disk`);
  assert.ok(games > 1100, `${games} games carry one`);
  assert.deepEqual(wrong, [], `${wrong.length} Mocha rows are not browser rows: ${wrong.slice(0, 3).join(', ')}`);
});

// 1fichier's /?token address is the page that waits out a countdown over a form this app never
// posts, and its own address says what the share is before that: HTTP 404 for a file the host has
// let go, its wait page for one it still holds (state/download-sources.js fichier). Either way the
// row is a browser row — never a page the app reads itself, and so never a row the sheet can put
// above a source it can have. The kind lives in GATED for the same reason (game/sources.js access):
// 3.279 rows across 1.241 games, read from the catalog's own release files on 2026-12-29. The
// file's own a-<n>.1fichier.com address is the file itself and stays direct, so it is left out
// here the way the resolver leaves it out.
test('every 1fichier row of the catalog is a browser row', () => {
  const wrong = [];
  let rows = 0;
  let games = 0;
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases)) continue;
    let mine = 0;
    for (const release of releases) {
      let host;
      try {
        host = new URL(release.browserUrl || release.url || '').host.replace(/^www\./, '');
      } catch {
        continue;
      }
      if (!/(?:^|\.)1fichier\.com$/.test(host) || /^a-[a-z0-9-]+\.1fichier\.com$/.test(host)) continue;
      rows += 1;
      mine += 1;
      const group = describeSource(release).group;
      if (group === 'browser') continue;
      wrong.push(`${file}: ${release.url} (${group})`);
    }
    if (mine) games += 1;
  }
  assert.ok(rows > 3000, `${rows} 1fichier rows are on disk`);
  assert.ok(games > 1100, `${games} games carry one`);
  assert.deepEqual(wrong, [], `${wrong.length} 1fichier rows are not browser rows: ${wrong.slice(0, 3).join(', ')}`);
});

// FileCrypt's /Container/<id>.html is the host's own check page: HTTP 403 with Cloudflare's "Just
// a moment..." behind it for every address asked on 2026-12-29, including two no catalog row could
// name and two routes of an API the host might have had, all 44 of them the same wall. Nothing
// behind it says whether the file is there, so the row is the browser's for that reason alone —
// never a page the app reads itself, and never a direct file whose place the challenge page would
// take (state/download-sources.js PAGE_HOSTS). The kind comes from the catalog's own
// requiresBrowser flag today; this guard holds the group however it is spelled: 334 rows across
// 274 games, read from the catalog's own release files on 2026-12-29. The rows are paused besides
// (state/paused-hosts.js), out of every game and out of Browse's host filter.
test('every FileCrypt row of the catalog is a browser row', () => {
  const wrong = [];
  let rows = 0;
  let games = 0;
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases)) continue;
    let mine = 0;
    for (const release of releases) {
      let host;
      try {
        host = new URL(release.browserUrl || release.url || '').host.replace(/^www\./, '');
      } catch {
        continue;
      }
      if (!/(?:^|\.)filecrypt\.cc$/.test(host)) continue;
      rows += 1;
      mine += 1;
      const group = describeSource(release).group;
      if (group === 'browser') continue;
      wrong.push(`${file}: ${release.url} (${group})`);
    }
    if (mine) games += 1;
  }
  assert.ok(rows > 300, `${rows} FileCrypt rows are on disk`);
  assert.ok(games > 250, `${games} games carry one`);
  assert.deepEqual(wrong, [], `${wrong.length} FileCrypt rows are not browser rows: ${wrong.slice(0, 3).join(', ')}`);
});
