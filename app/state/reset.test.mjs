// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// Start over without losing what matters. The lines that matter: the player's list and settings
// survive a reset, a backup is written before anything is deleted, and a download that already cost
// the player bandwidth is never given up — however it stands at the time.
import assert from 'node:assert/strict';
import test from 'node:test';

import { inspect } from './repair.js';
import { reset } from './reset.js';

const ROOT = '/data';
const STATE = ROOT + '/padrino-store';
const DIR = ROOT + '/downloads/files';
const SETS = ROOT + '/downloads/sets';

// Written out longhand: the point of the test is that these names survive, so reading them from the
// module would only prove the module agrees with itself.
const WHAT_KEEPS = ['wishlist.json', 'recent.json', 'searches.json', 'filters.json', 'notice.json', 'settings.json'];

function fakeFs() {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', STATE, DIR, SETS]);
  return {
    files, dirs,
    exists: (path) => dirs.has(path) || files.has(path),
    stat: (path) => dirs.has(path) ? { isDirectory: true, modified: 0 }
      : files.has(path) ? { isFile: true, size: String(files.get(path)).length, modified: 0 } : null,
    mkdir: (path) => { dirs.add(path); },
    writeFile: (path, data) => { files.set(path, data); },
    readFile: (path) => files.get(path) ?? '',
    readDir: (path) => dirs.has(path)
      ? [...dirs, ...files.keys()]
        .filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/'))
        .map((k) => ({ name: k.slice(path.length + 1) }))
      : [],
    remove: (path) => { files.delete(path); dirs.delete(path); },
    removeAsync: async (path) => { files.delete(path); dirs.delete(path); },
  };
}

// The queue's own shape (download-queue.js): `jobs()` hands out the live list, `prune` takes some
// out and writes the file at once. `saves` counts the writes so a test can say there was one.
function fakeQueue(initial = []) {
  const state = { jobs: [...initial], saves: 0 };
  return {
    state,
    jobs: () => state.jobs,
    prune(keep) {
      const before = state.jobs.length;
      state.jobs = state.jobs.filter(keep);
      const dropped = before - state.jobs.length;
      if (dropped) state.saves++;
      return dropped;
    },
  };
}

test('a reset keeps the player’s files and takes the store’s', async () => {
  const fs = fakeFs();
  for (const name of WHAT_KEEPS) fs.files.set(`${STATE}/${name}`, 'keep me');
  fs.files.set(STATE + '/downloads.json', '{"version":1,"jobs":[]}');

  await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs: [], now: 1 });

  for (const name of WHAT_KEEPS) {
    assert.equal(fs.files.has(`${STATE}/${name}`), true, `${name} must survive a reset`);
  }
  assert.equal(fs.files.has(STATE + '/downloads.json'), false,
    'with no queue to ask, clearing the file is the only way to clear the queue');
});

test('a reset takes a backup before it touches anything', async () => {
  const fs = fakeFs();
  fs.files.set(STATE + '/wishlist.json', '["PPSA1"]');
  fs.files.set(STATE + '/downloads.json', '{"version":1,"jobs":[]}');

  const done = await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs: [], now: 1234 });

  assert.equal(done.backup, STATE + '/padrino-reset-1234.json');
  const saved = JSON.parse(fs.files.get(done.backup));
  assert.equal(saved.kind, 'padrino-store/reset');
  assert.equal(saved.saved['wishlist.json'], '["PPSA1"]', 'the player’s list is in the backup');
});

test('a reset clears the queue and the orphaned partials', async () => {
  const fs = fakeFs();
  fs.files.set(STATE + '/downloads.json', '{"version":1,"jobs":[]}');
  fs.files.set(DIR + '/left.pkg.part', 'x'.repeat(2048));
  const jobs = [{ id: 'a', state: 'failed', written: 0 }];

  const done = await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs, now: 1 });

  assert.equal(fs.files.has(STATE + '/downloads.json'), false);
  assert.equal(fs.files.has(DIR + '/left.pkg.part'), false);
  assert.deepEqual(jobs, [], 'the queue the player was stuck with is gone');
  assert.equal(done.removed, 2);
});

test('a download holding bytes is never given up, however it stands', () => {
  // The line that was broken: `paused` was not among the states a reset spared, so a download the
  // player had paused with 40 GB fetched was dropped from the queue — and its .part went at the next
  // sweep. A paused download is every bit as much in progress as one that is moving (2026-12-18).
  const jobs = [
    { id: 'moving', state: 'downloading', written: 100 },
    { id: 'paused', state: 'paused', written: 40_000_000_000 },
    { id: 'paused-parts', state: 'paused', written: 0, parts: [{ written: 7_000_000_000 }] },
    { id: 'failed-with-bytes', state: 'failed', written: 2048 },
    { id: 'queued', state: 'queued', written: 0 },
    { id: 'empty-failure', state: 'failed', written: 0 },
    { id: 'stale', state: 'file-downloaded', written: 0 },
  ];
  const queue = fakeQueue(jobs);
  const fs = fakeFs();

  return reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs, queue, now: 1 }).then((done) => {
    assert.deepEqual(queue.state.jobs.map((job) => job.id).sort(), [
      'failed-with-bytes', 'moving', 'paused', 'paused-parts', 'queued',
    ], 'anything running or holding bytes stays; only what never cost anything goes');
    assert.equal(done.kept, 5);
    assert.equal(queue.state.saves, 1, 'the queue wrote its own file at once');
  });
});

test('the queue writes its own file, so a kept download is not lost to a crash', async () => {
  // `downloads.json` used to be deleted while the jobs stayed in memory, so a crash before the next
  // save lost them — and the .part they owned went at the next sweep with them (2026-12-18).
  const fs = fakeFs();
  fs.files.set(STATE + '/downloads.json', '{"version":1,"jobs":[]}');
  const jobs = [{ id: 'paused', state: 'paused', written: 4096 }];
  const queue = fakeQueue(jobs);

  await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs, queue, now: 1 });

  assert.equal(fs.files.has(STATE + '/downloads.json'), true,
    'the queue’s own file is left to the queue: it has just written what survived');
  assert.equal(queue.state.saves, 0, 'nothing was dropped, so nothing needed writing');
});

test('a kept download keeps its files and a dropped one gives them up, in the same pass', async () => {
  // The whole point of keeping the job: the sweep only spares what a job in the queue owns, so a job
  // dropped by a reset takes its .part with it. It used to happen half a minute later at the next
  // sweep; it happens now, while the player is being told what was cleaned (state/repair.js).
  const fs = fakeFs();
  fs.files.set(DIR + '/paused.pkg.part', 'x'.repeat(4096));
  fs.files.set(DIR + '/abandoned.pkg.part', 'x'.repeat(512));
  const jobs = [
    { id: 'paused', state: 'paused', written: 4096, downloadDestination: DIR + '/paused.pkg' },
    { id: 'abandoned', state: 'failed', written: 0, downloadDestination: DIR + '/abandoned.pkg' },
  ];
  const queue = fakeQueue(jobs);

  const done = await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs, queue, now: 1 });

  assert.deepEqual(queue.state.jobs.map((job) => job.id), ['paused']);
  assert.equal(fs.files.has(DIR + '/paused.pkg.part'), true, 'the bytes the player paid for are kept');
  assert.equal(fs.files.has(DIR + '/abandoned.pkg.part'), false, 'the job that goes takes its files');
  assert.equal(done.removed, 1);

  // What the startup sweep would do next, with the queue as the reset left it: nothing.
  const owned = queue.state.jobs.flatMap((job) => [job.artifact?.destination, job.downloadDestination].filter(Boolean));
  const after = inspect({ fs, dirs: [DIR], sets: [SETS], owned, jobs: queue.state.jobs, stateDir: STATE });
  assert.deepEqual(after.orphaned, [], 'nothing left behind for the sweep to find');
});

test('a partial belonging to a live job survives a reset', async () => {
  const fs = fakeFs();
  fs.files.set(DIR + '/live.pkg.part', 'x'.repeat(2048));
  const jobs = [{ id: 'live', state: 'downloading', written: 2048, downloadDestination: DIR + '/live.pkg' }];

  await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [DIR + '/live.pkg'], jobs, now: 1 });

  assert.equal(fs.files.has(DIR + '/live.pkg.part'), true, 'a download in progress is never taken');
  assert.equal(jobs.length, 1);
});

test('a dead set goes and a set being assembled stays', async () => {
  const fs = fakeFs();
  const dead = SETS + '/Dead.Set';
  const live = SETS + '/Live.Set';
  fs.dirs.add(dead);
  fs.dirs.add(live);
  fs.files.set(dead + '/part-1.bin', 'x'.repeat(512));
  fs.files.set(live + '/part-1.bin', 'x'.repeat(512));
  const jobs = [{
    id: 'set', state: 'downloading',
    artifact: { directory: live, destination: ROOT + '/downloads/extracted/Live.Set' },
    parts: [{ number: 1, destination: live + '/part-1.bin' }],
  }];

  const done = await reset({ fs, stateDir: STATE, dirs: [DIR], sets: [SETS], owned: [], jobs, now: 1 });

  assert.equal(fs.dirs.has(dead), false, 'a set no job reaches is given up');
  assert.equal(fs.files.has(dead + '/part-1.bin'), false);
  assert.equal(fs.files.has(live + '/part-1.bin'), true, 'the parts being assembled are kept');
  assert.equal(done.freedBytes, 512);
});
