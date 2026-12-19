// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// A queue restored from disk can sit full of jobs that failed before writing a byte, and then no
// download starts at all -- reported as "nothing downloads", with only a generic "downloads
// finished" on screen. Those empty failures must not hold the queue, and the notice must say why.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

const ROOT = '/data';
const STATE = ROOT + '/padrino-store';
const QUEUE_FILE = STATE + '/downloads.json';

function harness({saved, answers = ['ok'], bytes = 4096} = {}) {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', ROOT + '/downloads/files', STATE]);
  if (saved) files.set(QUEUE_FILE, JSON.stringify(saved));
  const fs = {
    exists: (path) => dirs.has(path) || files.has(path),
    stat: (path) => dirs.has(path) ? {isDirectory: true, device: 'dev1', inode: 'root', modified: 0} :
      files.has(path) ? {isFile: true, size: String(files.get(path)).length, modified: 0} : null,
    diskUsage: () => ({free: 1024 ** 4}),
    mkdir: (path) => { dirs.add(path); },
    writeFile: (path, data) => { files.set(path, data); },
    readFile: (path) => files.get(path) ?? '',
    rename: (source, target) => { if (files.has(source)) { files.set(target, files.get(source)); files.delete(source); } },
    readDir: () => [],
    remove: (path) => { files.delete(path); },
    removeAsync: async (path) => { files.delete(path); dirs.delete(path); },
  };
  let attempts = 0;
  const seen = [];
  const downloads = {
    enqueue({destination}) {
      const answer = answers[Math.min(attempts++, answers.length - 1)];
      if (answer === 'busy') {
        return {done: Promise.reject(new Error('HTTP 429 Too Many Requests')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      }
      files.set(destination, 'x'.repeat(bytes));
      return {done: Promise.resolve({written: bytes}), snapshot: {state: 'completed'},
        subscribe: () => () => {}, cancel: () => {}};
    },
  };
  const formats = {artifact: (release, where) => ({
    directory: where + '/downloads/files',
    destination: where + '/downloads/files/' + release.filename,
    nextAction: 'downloaded',
  })};
  const queue = createDownloadQueue({
    fs, downloads, formats, dataDir: ROOT, platform: 'desktop',
    busyRetryDelays: [40, 40],
    notifications: {show(message) { seen.push(message); }},
    power: {keepAwake() {}},
    sources: {resolve: async () => ({url: 'https://filekeeper.net/file/abc'})},
  });
  return {queue, files, seen, attempts: () => attempts};
}

const game = {id: 'PPSA28000', title: 'Demo'};
const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', format: 'pkg', sizeBytes: 4096};

/** A queue saved from an earlier session: `count` jobs that failed before a byte was written. */
function stuckQueue(count) {
  return {
    version: 1,
    jobs: Array.from({length: count}, (_, index) => ({
      id: `PPSA2800${index}/source-${index}`,
      gameId: 'PPSA28000',
      title: `Game ${index}`,
      titleId: `PPSA2800${index}`,
      release: {id: `source-${index}`, filename: `game-${index}.pkg`, url: 'https://filekeeper.net/file/abc', sizeBytes: 4096},
      root: ROOT,
      artifact: {destination: ROOT + '/downloads/files/game-' + index + '.pkg', directory: ROOT + '/downloads/files'},
      state: 'failed',
      written: 0,
      total: 4096,
      error: 'Source unavailable: HTTP 404. Choose another source.',
    })),
  };
}

async function settled(queue, id, states, until = 5000) {
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find((item) => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find((item) => item.id === id)));
}

test('a queue restored full of empty failures still accepts a download', async () => {
  const {queue} = harness({saved: stuckQueue(32)});
  assert.equal(queue.snapshot().length, 32, 'the stuck queue came back from disk');

  // Before: this threw "Queue has 32 unfinished downloads" and nothing could ever download again.
  const id = queue.enqueue(game, {...release, filename: 'fresh.pkg'}, ROOT);
  const job = await settled(queue, id, ['file-downloaded', 'downloaded', 'failed']);
  assert.equal(job.state, 'file-downloaded', job.error);
});

test('the queue-done notice names the failure instead of hiding it', async () => {
  const {queue, seen} = harness({answers: ['busy'], bytes: 4096});
  const id = queue.enqueue(game, release, ROOT);
  const job = await settled(queue, id, ['failed']);
  assert.equal(job.state, 'failed');

  // The queue has gone quiet: its notice must carry the reason the player would otherwise never see.
  await new Promise((resolve) => setTimeout(resolve, 50));
  const done = seen.filter((message) => message.includes('downloads.notice.queueDone'));
  assert.ok(done.length, `no queue-done notice among ${JSON.stringify(seen)}`);
  assert.match(done[0], /HTTP 429/,
    'the notice must carry the failure the player needs to act on');
});
