import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./cheats-test-loader.mjs', import.meta.url), import.meta.url);

const {
  CHEAT_DIR, cheatFileUrl, cheatFiles, cheatFileName, cheatsForGame, consoleInstalledIds, fetchCheatFile,
  filesForTitle, gamesWithCheats, installCheats, installModsFor, installState, installedCheatFiles,
  installedWithCheats, modsWithGame, parseCheatFile, parseCheatFileName, setModsWithGame, titleIdOf,
  useInstallState,
} = await import('./cheats.js');
const { CHEAT_FILES, CHEAT_SOURCES } = await import('../data/cheats-snapshot.js');
const { setInstalledIds, refreshInstalled } = await import('./installed.js');

// A real cheat file in the repositories' format (etaHEN/GoldHEN JSON: name, id, version, mods[]).
const RETURNAL = JSON.stringify({
  name: 'Returnal',
  id: 'PPSA01284',
  version: '03.000.005',
  process: 'eboot.bin',
  mods: [
    { name: 'God Mode', hint: null, type: 'checkbox', memory: [{ offset: '2777E7E', on: '9090909090', off: 'E83D3B8600' }, { offset: '2FD3300', on: '9090909090', off: 'E85B0F7BFF' }] },
    { name: 'Max Obolites', hint: 'Sets the currency', type: 'checkbox', memory: [{ offset: '61D7C00', on: '90', off: '00' }] },
    { name: '', type: 'checkbox', memory: [] },
  ],
  credits: ['EchoStretch'],
});

function httpStub(routes) {
  const calls = [];
  return {
    calls,
    async request(url, options) {
      calls.push(url);
      const route = routes[url];
      if (!route) return { status: 404, ok: false, headers: {}, text: async () => '' };
      if (route.redirect) return { status: 302, ok: false, headers: { location: route.redirect }, text: async () => '' };
      if (route.status && route.status !== 200) return { status: route.status, ok: false, headers: {}, text: async () => route.body || '' };
      return { status: 200, ok: true, headers: {}, text: async () => route.body };
    },
  };
}

function fakeFs() {
  const files = {};
  const dirs = [];
  return {
    files, dirs,
    mkdir: (path) => { dirs.push(path); },
    writeFile: (path, text) => { files[path] = String(text); },
    rename: (from, to) => { assert.ok(from in files, `rename from missing ${from}`); files[to] = files[from]; delete files[from]; },
    exists: (path) => Object.prototype.hasOwnProperty.call(files, path),
  };
}

test('a cheat JSON file parses into its cheats, hints and credits', () => {
  const parsed = parseCheatFile(RETURNAL);
  assert.equal(parsed.name, 'Returnal');
  assert.equal(parsed.titleId, 'PPSA01284');
  assert.equal(parsed.version, '03.000.005');
  assert.deepEqual(parsed.cheats, [
    { name: 'God Mode', hint: '', type: 'checkbox', codes: 2 },
    { name: 'Max Obolites', hint: 'Sets the currency', type: 'checkbox', codes: 1 },
  ]);
  assert.deepEqual(parsed.credits, ['EchoStretch']);
});

test('a cheat file written with cheats[] instead of mods[] still parses', () => {
  const parsed = parseCheatFile(JSON.stringify({ id: 'PPSA01628', version: '1.026.000', cheats: [{ name: 'Infinite Ammo' }] }));
  assert.equal(parsed.titleId, 'PPSA01628');
  assert.equal(parsed.cheats[0].name, 'Infinite Ammo');
  assert.equal(parsed.cheats[0].codes, 0);
});

test('bad JSON and non-object files are refused, not installed', () => {
  assert.throws(() => parseCheatFile('{not json'), /JSON|Unexpected|Expected/i);
  assert.throws(() => parseCheatFile('[]'), /JSON object/);
  assert.throws(() => parseCheatFile(''), /JSON|Unexpected|end of/i);
});

test('file names split into title id and version', () => {
  assert.deepEqual(parseCheatFileName('PPSA01284_03.000.005_c25bb643.json'), { titleId: 'PPSA01284', version: '03.000.005' });
  assert.deepEqual(parseCheatFileName('PPSA01628_1.026.000.json'), { titleId: 'PPSA01628', version: '1.026.000' });
  assert.deepEqual(parseCheatFileName('notes.json'), { titleId: '', version: '' });
  assert.equal(cheatFileName('PPSA01284_03.000.005_c25bb643.json'), 'PPSA01284_03.000.005_c25bb643.json');
  assert.equal(cheatFileName('../evil/x.json'), '..evilx.json');
});

test('the bundled snapshot holds the PS5 cheat index from both repositories', () => {
  assert.ok(CHEAT_FILES.length > 300, `entries ${CHEAT_FILES.length}`);
  assert.equal(cheatFiles(), CHEAT_FILES);
  for (const entry of CHEAT_FILES) {
    assert.match(entry.titleId, /^[A-Z]{4}\d{5}$/);
    assert.match(entry.file, /\.json$/);
    assert.ok(entry.source === 'rdx' || entry.source === 'etahen');
    assert.ok(entry.name && entry.name.length > 0);
  }
  const returnal = filesForTitle('PPSA01284');
  assert.equal(returnal.length, 1);
  assert.equal(returnal[0].file, 'PPSA01284_03.000.005_c25bb643.json');
  assert.equal(returnal[0].name, 'Returnal');
  const coldWar = filesForTitle('ppsa01628');
  assert.equal(coldWar.length, 2);
  assert.deepEqual(new Set(coldWar.map((entry) => entry.source)), new Set(['rdx', 'etahen']));
  assert.equal(returnal[0].name, 'Returnal');
  assert.equal(cheatsForGame({ id: 'PPSA01284' }, CHEAT_FILES).length, 1);
  assert.equal(cheatsForGame({ id: 'MWIV00001' }, CHEAT_FILES).length, 0);
  assert.equal(titleIdOf({ titleId: 'ppsa01628' }), 'PPSA01628');
});

test('each cheat file URL is its repository raw address with a safe name', () => {
  const entry = filesForTitle('PPSA01284')[0];
  assert.equal(cheatFileUrl(entry), CHEAT_SOURCES.rdx + 'PPSA01284_03.000.005_c25bb643.json');
  assert.equal(cheatFileUrl({ source: 'etahen', file: 'PPSA01628_1.026.000.json' }), CHEAT_SOURCES.etahen + 'PPSA01628_1.026.000.json');
  assert.equal(cheatFileUrl({ source: 'nope', file: 'a b.json' }).startsWith(CHEAT_SOURCES.rdx), true);
});

test('every store game with cheats becomes one row, hidden games dropped and editions shared', () => {
  const games = [
    { id: 'PPSA01284', title: 'Returnal', platform: 'ps5' },
    { id: 'CUSA00001', title: 'A PS4 game', platform: 'ps4' },
    { id: 'PPSA01628', title: 'Call of Duty Black Ops Cold War', platform: 'ps5' },
    { id: 'PPSA01628', title: 'Call of Duty Black Ops Cold War (edition)', platform: 'ps5' },
    { id: 'PPSA99999', title: 'No cheats here', platform: 'ps5' },
  ];
  const rows = gamesWithCheats(games, CHEAT_FILES);
  assert.deepEqual(rows.map((row) => row.titleId), ['PPSA01284', 'PPSA01628']);
  assert.equal(rows[0].title, 'Returnal');
  assert.equal(rows[0].count, 1);
  assert.equal(rows[1].count, 2);
  assert.equal(rows[1].games.length, 2);
  const shown = gamesWithCheats(games, CHEAT_FILES, { hidden: (game) => game.id === 'PPSA01284' });
  assert.deepEqual(shown.map((row) => row.titleId), ['PPSA01628']);
  assert.deepEqual(gamesWithCheats(null, CHEAT_FILES), []);
});

test('installed games with cheats are found by title id, catalog or not', () => {
  const files = [
    { titleId: 'PPSA01284', version: '03.000.005', file: 'PPSA01284_03.000.005_c25bb643.json', name: 'Returnal', source: 'rdx' },
    { titleId: 'PPSA01628', version: '01.026.000', file: 'PPSA01628_01.026.000_0842825b.json', name: 'Call of Duty: Black Ops Cold War', source: 'rdx' },
  ];
  const rows = installedWithCheats(new Set(['PPSA01284', 'CUSA00000', 'PPSA99999', 'PPSA01628', 'PPSA01284']), files);
  assert.deepEqual(rows.map((row) => row.titleId), ['PPSA01628', 'PPSA01284']);
  assert.equal(rows[1].name, 'Returnal');
  assert.equal(rows[0].name, 'Call of Duty: Black Ops Cold War');
  assert.deepEqual(installedWithCheats([], files), []);
  assert.deepEqual(installedWithCheats(undefined, files), []);
});

test('the console installed list feeds the section through state/installed.js', () => {
  setInstalledIds(['PPSA01284', 'CUSA00000']);
  assert.deepEqual(installedWithCheats(consoleInstalledIds(), CHEAT_FILES).map((row) => row.titleId), ['PPSA01284']);
  setInstalledIds(null);
  refreshInstalled();
  assert.equal(installedWithCheats(consoleInstalledIds(), CHEAT_FILES).length, 0);
});

test('fetchCheatFile reads the raw file and follows a redirect', async () => {
  const base = CHEAT_SOURCES.rdx + 'PPSA01284_03.000.005_c25bb643.json';
  const http = httpStub({ 'https://mirror.example/returnal.json': { body: RETURNAL }, [base]: { redirect: 'https://mirror.example/returnal.json' } });
  const file = await fetchCheatFile(http, filesForTitle('PPSA01284')[0]);
  assert.equal(file.name, 'Returnal');
  assert.equal(file.version, '03.000.005');
  assert.deepEqual(file.cheats.map((cheat) => cheat.name), ['God Mode', 'Max Obolites']);
  assert.deepEqual(http.calls, [base, 'https://mirror.example/returnal.json']);
});

test('fetchCheatFile reports an HTTP error and a bad file', async () => {
  const entry = filesForTitle('PPSA01284')[0];
  await assert.rejects(() => fetchCheatFile(httpStub({}), entry), /HTTP 404/);
  await assert.rejects(() => fetchCheatFile(httpStub({ [cheatFileUrl(entry)]: { body: 'oops' } }), entry), /JSON|Unexpected|Expected/i);
});

test('installCheats writes each cheat file to the etaHEN folder with its own name', async () => {
  const entry = filesForTitle('PPSA01284')[0];
  const http = httpStub({ [cheatFileUrl(entry)]: { body: RETURNAL } });
  const fs = fakeFs();
  const result = await installCheats('ppsa01284', { http, fs });
  assert.equal(result.ok, true);
  assert.deepEqual(result.installed, [entry.file]);
  assert.deepEqual(result.failed, []);
  assert.equal(result.cheatCount, 2);
  assert.equal(fs.dirs[0], CHEAT_DIR);
  assert.equal(fs.files[CHEAT_DIR + '/' + entry.file], RETURNAL);
  assert.equal(fs.files[CHEAT_DIR + '/' + entry.file + '.tmp'], undefined);
  assert.deepEqual(installedCheatFiles('PPSA01284', fs), [entry.file]);
  const state = installState('PPSA01284');
  assert.equal(state.state, 'done');
  assert.equal(state.cheatCount, 2);
  assert.equal(useInstallState('PPSA01284').state, 'done');
});

test('a failing file is reported and a good file still installs (partial install)', async () => {
  const entries = filesForTitle('PPSA01628');
  assert.equal(entries.length, 2);
  const [first, second] = entries;
  const http = httpStub({ [cheatFileUrl(first)]: { body: JSON.stringify({ name: 'Cold War', id: 'PPSA01628', version: first.version, mods: [{ name: 'Infinite Health' }] }) } });
  const fs = fakeFs();
  const result = await installCheats('PPSA01628', { http, fs, files: entries });
  assert.equal(result.ok, true);
  assert.deepEqual(result.installed, [first.file]);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].file, second.file);
  assert.match(result.failed[0].error, /HTTP 404/);
  assert.equal(result.cheatCount, 1);
  assert.equal(installState('PPSA01628').state, 'partial');
  assert.equal(fs.files[CHEAT_DIR + '/' + second.file], undefined);
});

test('a file with no cheats, an unknown title and a total failure install nothing', async () => {
  const entry = filesForTitle('PPSA01284')[0];
  const fs = fakeFs();
  const empty = await installCheats('PPSA01284', { http: httpStub({ [cheatFileUrl(entry)]: { body: JSON.stringify({ id: 'PPSA01284', mods: [] }) } }), fs, files: [entry] });
  assert.equal(empty.ok, false);
  assert.match(empty.failed[0].error, /No cheats/);
  assert.deepEqual(Object.keys(fs.files), []);
  const dead = await installCheats('PPSA01284', { http: httpStub({}), fs, files: [entry] });
  assert.equal(dead.ok, false);
  assert.match(dead.error, /HTTP 404/);
  assert.equal(installState('PPSA01284').state, 'failed');
  const unknown = await installCheats('nope', { http: httpStub({}), fs });
  assert.equal(unknown.ok, false);
  assert.match(unknown.error, /title id/i);
  const none = await installCheats('PPSA99999', { http: httpStub({}), fs });
  assert.equal(none.ok, false);
  assert.match(none.error, /No cheat files/);
});

test('two installs of the same title share one run and one download', async () => {
  const entry = filesForTitle('PPSA01284')[0];
  const http = httpStub({ [cheatFileUrl(entry)]: { body: RETURNAL } });
  const fs = fakeFs();
  const [a, b] = await Promise.all([installCheats('PPSA01284', { http, fs, files: [entry] }), installCheats('PPSA01284', { http, fs, files: [entry] })]);
  assert.equal(a, b);
  assert.equal(http.calls.length, 1);
  assert.equal(fs.files[CHEAT_DIR + '/' + entry.file], RETURNAL);
});

test('installModsFor skips games without cheat files and never throws', async () => {
  assert.equal(await installModsFor({ id: 'MWIV00001' }), null);
  const entry = filesForTitle('PPSA01284')[0];
  const fs = fakeFs();
  const result = await installModsFor({ id: 'PPSA01284' }, { http: httpStub({ [cheatFileUrl(entry)]: { body: RETURNAL } }), fs, files: [entry] });
  assert.equal(result.ok, true);
  const failed = await installModsFor({ id: 'PPSA01284' }, { http: httpStub({}), fs, files: [entry] });
  assert.equal(failed.ok, false);
});

test('the mods-with-game setting is saved in settings.json and read back', () => {
  const fs = globalThis.__cheatsFs;
  assert.equal(modsWithGame(), false);
  setModsWithGame(true);
  assert.equal(modsWithGame(), true);
  const savedOn = JSON.parse(fs.files['/data/padrino-store/settings.json']);
  assert.equal(savedOn.modsWithGame, true);
  setModsWithGame(false);
  assert.equal(modsWithGame(), false);
  const savedOff = JSON.parse(fs.files['/data/padrino-store/settings.json']);
  assert.equal('modsWithGame' in savedOff, false);
});
