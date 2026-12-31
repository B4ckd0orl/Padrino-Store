import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {applyUpdate, fetchUpdate, loadUpdate, valid} = await import('./catalog-update.js');
const {FileSystem, Http} = await import('@ps5-react/core');
const {VERSION} = await import('../version.js');

const line = (id, extra = {}) => ({
  id, title: 'Demo ' + id, platform: id.startsWith('PPSA') ? 'ps5' : 'ps4', providers: ['vikingfile'], direct: false,
  developer: '', publisher: '', releaseDate: '2026-10-21', genres: ['Action'], features: [], recommendations: 0,
  art: {cover: 'https://example.com/c.png', tint: '#112233'}, added: '2026-10-21', source: 'superpsx', ...extra,
});
const update = (extra = {}) => ({
  format: 1, version: VERSION, base: 'abc', generated: '2026-10-22T02:00:00Z',
  games: [{block: 'games', line: line('CUSA00001')}, {block: 'twins', line: line('PPSA00002', {work: 7})}],
  removed: ['CUSA00009'],
  releases: {CUSA00001: [{id: 'r1', filename: 'CUSA00001-game-1-r1.pkg', format: 'pkg', url: 'https://example.com'}], CUSA00003: null},
  pages: {CUSA00001: {about: ['Text'], shots: [], summary: ''}},
  ...extra,
});

test('a well-formed update passes its checks', () => {
  assert.equal(valid(update()), true);
});

test('an update a screen could trip on is refused', () => {
  const broken = [
    update({format: 2}),
    update({games: [{block: 'games', line: line('CUSA00001', {releaseDate: null})}]}),
    update({games: [{block: 'games', line: line('CUSA00001', {genres: 'Action'})}]}),
    update({games: [{block: 'menu', line: line('CUSA00001')}]}),
    update({games: [{block: 'games', line: line('../etc')}]}),
    update({games: [{block: 'games', line: line('CUSA00001', {art: null})}]}),
    update({releases: {'CUSA00001/../x': []}}),
    update({releases: {CUSA00001: [{id: 'r1'}]}}),
    update({pages: {CUSA00001: {about: 'Text'}}}),
    update({removed: ['nope']}),
  ];
  for (const item of broken) assert.equal(valid(item), false, JSON.stringify(item).slice(0, 120));
});

test('applying replaces entries in whichever block, adds new ones and removes the gone', () => {
  const games = [{id: 'CUSA00001', title: 'Old'}, {id: 'CUSA00009', title: 'Gone'}, {id: 'CUSA00005', title: 'Kept'}];
  const twins = [{id: 'PPSA00002', title: 'Old twin'}];
  const files = applyUpdate(update(), games, twins);
  assert.deepEqual(games.map((game) => game.id), ['CUSA00005', 'CUSA00001']);
  assert.equal(games[1].title, 'Demo CUSA00001');
  assert.deepEqual(twins.map((game) => game.id), ['PPSA00002']);
  assert.equal(twins[0].work, 7);
  assert.equal(JSON.parse(files.get('data/releases/CUSA00001.json'))[0].id, 'r1');
  assert.equal(files.get('data/releases/CUSA00003.json'), null);
  assert.deepEqual(JSON.parse(files.get('data/pages/CUSA00001.json')).about, ['Text']);
});

// A file the catalog publisher wrote, when one is given (CATALOG_UPDATE=path): the app takes it.
test('an update the tool wrote passes the app\'s checks', {skip: !process.env.CATALOG_UPDATE}, () => {
  assert.equal(valid(JSON.parse(readFileSync(process.env.CATALOG_UPDATE, 'utf8'))), true);
});

// The console's network.request refuses a maxBytes over 4 MiB before it sends anything
// (native/shared/network_api.cpp): an 8 MiB ask left every launch with "not read".
const NATIVE_MAX_BYTES = 4 * 1024 * 1024;

test('a published update is fetched within the native limit, kept, and applied the next launch', async () => {
  const files = new Map();
  Object.assign(FileSystem, {
    exists: (path) => files.has(path),
    readFile: (path) => files.get(path),
    writeFile: (path, text) => { files.set(path, text); },
    rename: (from, to) => { files.set(to, files.get(from)); files.delete(from); },
    mkdir: () => {},
  });
  const body = JSON.stringify(update());
  const asked = [];
  Http.request = async (url, options) => {
    if (!(options.maxBytes >= 1 && options.maxBytes <= NATIVE_MAX_BYTES)) throw new TypeError('network.request: invalid method/body/maxBytes');
    asked.push(options.headers['If-None-Match']);
    if (options.headers['If-None-Match'] === '"v1"') return {status: 304, ok: false, headers: {}, text: async () => ''};
    return {status: 200, ok: true, headers: {etag: '"v1"'}, text: async () => body};
  };
  const logs = [];
  const log = console.log;
  console.log = (line) => logs.push(String(line));
  try {
    await fetchUpdate();
    await fetchUpdate();
  } finally {
    console.log = log;
  }
  assert.deepEqual(asked, [undefined, '"v1"'], logs.join('\n'));
  assert.match(logs[0], /kept the update/);
  assert.match(logs[1], /no change since the kept update/);
  const games = [{id: 'CUSA00009', title: 'Gone'}];
  applyUpdate(loadUpdate(), games, []);
  assert.deepEqual(games.map((game) => game.id), ['CUSA00001']);
});

// A delta over the native 4 MiB cap is published as an index (format 2) naming part files; the
// app fetches them in turn and keeps the assembled format-1 update, never the index itself. An
// index of a format this app does not know is refused whole and the last good update stays.
test('a split update is assembled into the format-1 update that is kept', async () => {
  const files = new Map();
  Object.assign(FileSystem, {
    exists: (path) => files.has(path),
    readFile: (path) => files.get(path),
    writeFile: (path, text) => { files.set(path, text); },
    rename: (from, to) => { files.set(to, files.get(from)); files.delete(from); },
    mkdir: () => {},
  });
  const one = (id) => JSON.stringify({...update(), games: [{block: 'games', line: line(id)}]});
  const index = {
    format: 2, version: VERSION, base: 'abc', generated: '2026-10-22T02:00:00Z',
    parts: ['catalog-update.1.json', 'catalog-update.2.json'],
  };
  const bodies = {'catalog-update.json': JSON.stringify(index), 'catalog-update.1.json': one('CUSA00001'), 'catalog-update.2.json': one('CUSA00002')};
  const asked = [];
  Http.request = async (url, options) => {
    if (!(options.maxBytes >= 1 && options.maxBytes <= NATIVE_MAX_BYTES)) throw new TypeError('network.request: invalid method/body/maxBytes');
    const name = url.slice(url.lastIndexOf('/') + 1);
    asked.push(name);
    const body = bodies[name];
    if (body === undefined) return {status: 404, ok: false, headers: {}, text: async () => ''};
    return {status: 200, ok: true, headers: {}, text: async () => body};
  };
  const logs = [];
  const log = console.log;
  console.log = (line2) => logs.push(String(line2));
  try {
    await fetchUpdate();
  } finally {
    console.log = log;
  }
  assert.deepEqual(asked, ['catalog-update.json', 'catalog-update.1.json', 'catalog-update.2.json'], logs.join('\n'));
  assert.match(logs.join('\n'), /arrives in 2 parts/);
  const kept = loadUpdate();
  assert.equal(kept.format, 1, 'what is kept is the assembled update, not the index');
  assert.deepEqual(kept.games.map((entry) => entry.line.id), ['CUSA00001', 'CUSA00002']);

  // A format this build does not know: refused whole, the last good update stays.
  const good = kept;
  Http.request = async (url, options) => {
    if (!(options.maxBytes >= 1 && options.maxBytes <= NATIVE_MAX_BYTES)) throw new TypeError('network.request: invalid method/body/maxBytes');
    if (options.headers['If-None-Match'] === '"v1"') return {status: 304, ok: false, headers: {}, text: async () => ''};
    return {status: 200, ok: true, headers: {etag: '"v1"'}, text: async () => JSON.stringify({...index, format: 3})};
  };
  try {
    await fetchUpdate();
  } finally {
    console.log = log;
  }
  assert.deepEqual(loadUpdate(), good, 'the kept update is untouched');
  assert.equal([...files.keys()].some((key) => key.endsWith('catalog-update.etag')), false,
    'an unknown format is never marked current');
});
