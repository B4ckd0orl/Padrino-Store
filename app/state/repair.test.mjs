// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// Repair mode: the store fixes what it can by itself. The line that matters most is that a partial
// file whose job is still in the queue is never touched — losing a download in progress to a
// "repair" would be worse than the problem it fixes. The second is that everything it reports as
// cleaned is something it really did delete, so the number the player reads means one thing.
import assert from 'node:assert/strict';
import test from 'node:test';

import { inspect, repair } from './repair.js';

const ROOT = '/data';
const DIR = ROOT + '/downloads/files';
const SETS = ROOT + '/downloads/sets';
const STATE = ROOT + '/padrino-store';

function fakeFs() {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', DIR, SETS, STATE]);
  return {
    files, dirs,
    exists: (path) => dirs.has(path) || files.has(path),
    stat: (path) => dirs.has(path) ? { isDirectory: true, modified: 0 }
      : files.has(path) ? { isFile: true, size: String(files.get(path)).length, modified: 0 } : null,
    mkdir: (path) => { dirs.add(path); },
    writeFile: (path, data) => { files.set(path, data); },
    readFile: (path) => files.get(path) ?? '',
    // Direct children only, the way a real directory listing works.
    readDir: (path) => dirs.has(path)
      ? [...dirs, ...files.keys()]
        .filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/'))
        .map((k) => ({ name: k.slice(path.length + 1) }))
      : [],
    remove: (path) => { files.delete(path); dirs.delete(path); },
    removeAsync: async (path) => { files.delete(path); dirs.delete(path); },
  };
}

test('a partial file the queue still owns is never an orphan', () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/game.pkg.part', 'x'.repeat(500));
  fs.files.set(DIR + '/game.pkg', 'y'.repeat(500));
  const jobs = [{ id: 'game', state: 'downloading', downloadDestination: DIR + '/game.pkg' }];

  const found = inspect({ fs, dirs: [DIR], sets: [SETS], jobs, stateDir: STATE });
  assert.deepEqual(found.orphaned, [], 'a job in progress owns its .part; a repair must not take it');
});

test('a partial file whose job is gone is an orphan', () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/gone.pkg.part', 'x'.repeat(500));
  fs.files.set(DIR + '/gone.pkg.resume', 'x'.repeat(500));
  fs.files.set(DIR + '/gone.pkg.complete.tmp', 'x'.repeat(100));

  const found = inspect({ fs, dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE });
  assert.deepEqual(found.orphaned.map((item) => item.path).sort(), [
    DIR + '/gone.pkg.complete.tmp',
    DIR + '/gone.pkg.part',
    DIR + '/gone.pkg.resume',
  ]);
  assert.equal(found.freedBytes, 1100);
});

test('startup keeps interrupted package pairs when recovery cannot pick a source', async () => {
  const fs = fakeFs();
  const dir = ROOT + '/downloads/packages';
  fs.dirs.add(dir);
  const pkg = dir + '/PPSA38500.pkg';
  fs.files.set(pkg + '.part', 'data');
  fs.files.set(pkg + '.resume', 'checkpoint');
  fs.files.set(dir + '/gone.pkg.part', 'x');
  fs.files.set(dir + '/other.pkg.resume', 'y');
  fs.files.set(dir + '/done.pkg', 'complete');
  fs.files.set(dir + '/done.pkg.part', 'x');
  fs.files.set(dir + '/done.pkg.resume', 'y');
  const done = await repair({ fs, dirs: [dir], preservePackagePairs: true });
  assert.deepEqual(done.removed.sort(), [dir + '/done.pkg.part', dir + '/done.pkg.resume',
    dir + '/gone.pkg.part', dir + '/other.pkg.resume']);
  assert.equal(done.freedBytes, 4);
  const manual = await repair({ fs, dirs: [dir] });
  assert.deepEqual(manual.removed.sort(), [pkg + '.part', pkg + '.resume']);
});

test('every suffix a download writes beside its destination is swept', () => {
  // Written out longhand on purpose: asserting against the module's own list would only prove the
  // list agrees with itself.
  const suffixes = ['.part', '.resume', '.resume.tmp', '.complete', '.complete.tmp'];
  const fs = fakeFs();
  for (const suffix of suffixes) fs.files.set(DIR + '/leftover.bin' + suffix, 'x');
  assert.equal(inspect({ fs, dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE }).orphaned.length,
    suffixes.length);
});

test('a set that died is swept whole, parts and all', () => {
  // The staging folder of a split download is `downloads/sets/<release>/part-1.bin`…, outside the
  // folders a partial is written to, so no sweep ever looked in it and it was the biggest thing a
  // dead download left behind (2026-12-18).
  const fs = fakeFs();
  const folder = SETS + '/Big.Game.PKG';
  fs.dirs.add(folder);
  fs.files.set(folder + '/part-1.bin', 'x'.repeat(4096));
  fs.files.set(folder + '/part-2.bin', 'x'.repeat(2048));

  const found = inspect({ fs, dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE });
  assert.deepEqual(found.staging.map((item) => item.path), [folder]);
  assert.equal(found.freedBytes, 6144, 'the parts are counted, not just the folder name');
});

test('a set being assembled keeps its folder and its parts', () => {
  const fs = fakeFs();
  const folder = SETS + '/Big.Game.PKG';
  const part = folder + '/part-1.bin';
  fs.dirs.add(folder);
  fs.files.set(part, 'x'.repeat(4096));
  const jobs = [{
    id: 'set', state: 'downloading',
    artifact: { directory: folder, destination: ROOT + '/downloads/extracted/Big.Game.PKG' },
    parts: [{ number: 1, destination: part }],
  }];

  const found = inspect({ fs, dirs: [DIR], sets: [SETS], jobs, stateDir: STATE });
  assert.deepEqual(found.staging, [], 'the parts a job is assembling are its own');
  assert.deepEqual(found.orphaned, []);
});

test('inspect reports what it found and how much it would free', () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/left.pkg.part', 'x'.repeat(2048));
  fs.files.set(STATE + '/settings.json.unreadable-1', '{}');

  const found = inspect({ fs, dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE });
  assert.equal(found.orphaned.length, 1);
  assert.equal(found.unreadable.length, 1);
  assert.equal(found.freedBytes, 2048);
  assert.equal(found.any, true);
});

test('repair removes what it found and reports the space it gave back', async () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/left.pkg.part', 'x'.repeat(2048));
  fs.files.set(STATE + '/filters.json.unreadable-1', '{}');
  fs.files.set(STATE + '/wishlist.json', '["a"]');
  const folder = SETS + '/Dead.Set';
  fs.dirs.add(folder);
  fs.files.set(folder + '/part-1.bin', 'x'.repeat(512));

  const done = await repair({ fs, dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE });

  assert.equal(done.freedBytes, 2560);
  assert.equal(fs.files.has(DIR + '/left.pkg.part'), false, 'the orphan is gone');
  assert.equal(fs.files.has(STATE + '/filters.json.unreadable-1'), false, 'the unreadable state is gone');
  assert.equal(fs.files.has(folder + '/part-1.bin'), false, 'the dead set is emptied');
  assert.equal(fs.dirs.has(folder), false, 'and its folder is gone too');
  assert.equal(fs.files.has(STATE + '/wishlist.json'), true, 'a kept file is untouched');
  assert.equal(done.removed.length, 3);
});

test('everything repair reports as cleaned is something it deleted', () => {
  // The count used to mix file paths with job ids, so "3 cleaned" meant three different things
  // depending on what was lying around (2026-12-18).
  return repair({ fs: fakeFs(), dirs: [DIR], sets: [SETS], jobs: [], stateDir: STATE }).then((done) => {
    assert.deepEqual(done.removed, [], 'nothing found, nothing claimed');
  });
});

test('repair leaves a file with real bytes alone even when its job failed', async () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/half.pkg.part', 'x'.repeat(4096));
  const jobs = [{ id: 'half', state: 'failed', written: 4096, artifact: { destination: DIR + '/half.pkg' } }];

  const done = await repair({ fs, dirs: [DIR], sets: [SETS], jobs, stateDir: STATE });
  assert.equal(done.removed.length, 0, 'a partial with the player’s bytes in it is not auto-dropped');
  assert.equal(fs.files.has(DIR + '/half.pkg.part'), true);
});
