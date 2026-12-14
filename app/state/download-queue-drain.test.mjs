import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');
const {setAutoPowerOff} = await import('./auto-power-off.js');
const {t} = await import('../i18n/core.js');

// The queue's own end (feature 4.8): once the queue has been busy and goes quiet, one notice
// covers the whole queue — each job already sent its own — and, when the player asked for it in
// settings, the console turns itself off a moment later. A job that starts again before that
// moment cancels the clock, and a paused job means its player is still around, so both hold the
// power-off back. The delay is injected in milliseconds so the test runs in a second.

const ROOT = '/data';
const DONE = () => t('downloads.notice.queueDone');

function harness({answers, delays = [60, 90], powerOffDelayMs = 30}) {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', ROOT + '/downloads/files']);
  const fs = {
    exists: path => dirs.has(path) || files.has(path),
    stat: path => dirs.has(path) ? {isDirectory: true, device: 'dev1', inode: 'root', modified: 0} :
      files.has(path) ? {isFile: true, size: String(files.get(path)).length, modified: 0} : null,
    diskUsage: () => ({free: 1024 ** 4}),
    mkdir: path => { dirs.add(path); },
    writeFile: (path, data) => { files.set(path, data); },
    readFile: path => files.get(path) ?? '',
    rename: (source, target) => { if (files.has(source)) { files.set(target, files.get(source)); files.delete(source); } },
    readDir: () => [],
    remove: path => { files.delete(path); },
    removeAsync: async path => { files.delete(path); dirs.delete(path); },
  };
  let attempts = 0;
  const downloads = {
    enqueue({destination}) {
      const answer = answers[Math.min(attempts++, answers.length - 1)];
      if (answer === 'busy')
        return {done: Promise.reject(new Error('HTTP 429 Too Many Requests')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      files.set(destination, 'x'.repeat(4096));
      return {done: Promise.resolve({written: 4096}), snapshot: {state: 'completed'},
        subscribe: () => () => {}, cancel: () => {}};
    },
  };
  const formats = {artifact: (release, where) => ({
    directory: where + '/downloads/files',
    destination: where + '/downloads/files/' + release.filename,
    nextAction: 'downloaded',
  })};
  const shown = [];
  const off = [];
  const queue = createDownloadQueue({
    fs, downloads, formats, dataDir: ROOT, platform: 'desktop',
    busyRetryDelays: delays, powerOffDelayMs,
    notifications: {show: (...args) => shown.push(args)},
    power: {keepAwake() {}, requestOff: () => { off.push(true); return true; }},
    sources: {resolve: async () => ({url: 'https://filekeeper.net/file/abc'})},
  });
  const notices = () => shown.filter(([message]) => message === DONE()).length;
  return {queue, shown, notices, off, attempts: () => attempts};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', format: 'pkg', sizeBytes: 4096};
const game = {id: 'PPSA28000', title: 'Demo'};

async function settled(queue, id, states, untilMs = 5000) {
  for (const end = Date.now() + untilMs; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

async function until(done, untilMs = 3000) {
  for (const end = Date.now() + untilMs; Date.now() < end;) {
    if (done()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Condition never met');
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

test('the end of the queue is one notice for the whole queue', async () => {
  const {queue, notices, off} = harness({answers: ['ok']});
  const id = queue.enqueue(game, release, ROOT);
  await settled(queue, id, ['file-downloaded']);
  await until(() => notices() > 0);
  assert.equal(notices(), 1, 'one notice, whatever the jobs themselves said');
  await sleep(80);
  assert.equal(off.length, 0, 'the setting is off by default: nothing powers the console off');
});

test('with the setting on, the console turns itself off after the delay', async () => {
  setAutoPowerOff(true);
  try {
    const {queue, notices, off} = harness({answers: ['ok']});
    const id = queue.enqueue(game, release, ROOT);
    await settled(queue, id, ['file-downloaded']);
    await until(() => notices() > 0);
    assert.equal(off.length, 0, 'not at once: the notice comes first');
    await until(() => off.length > 0);
    assert.equal(off.length, 1);
  } finally {
    setAutoPowerOff(false);
  }
});

test('a job that starts again before the delay is over cancels the power-off', async () => {
  setAutoPowerOff(true);
  try {
    const {queue, notices, off} = harness({answers: ['ok', 'busy'], delays: [150, 150], powerOffDelayMs: 200});
    const first = queue.enqueue(game, release, ROOT);
    await settled(queue, first, ['file-downloaded']);
    await until(() => notices() > 0);
    const second = queue.enqueue(game, {...release, id: 'source-2', filename: 'game2.pkg'}, ROOT);
    assert.equal(off.length, 0, 'the queue went busy again before the delay was over');
    await sleep(100);
    assert.equal(off.length, 0, 'the clock of the first drain stayed cancelled');
    const job = await settled(queue, second, ['failed'], 5000);
    assert.equal(job.state, 'failed', job.error);
    await until(() => off.length > 0, 3000);
    assert.equal(off.length, 1, 'only the second drain announced a power-off');
  } finally {
    setAutoPowerOff(false);
  }
});

test('a paused job holds the notice back until it finishes', async () => {
  const {queue, notices, off} = harness({answers: ['busy', 'ok'], delays: [120, 120]});
  const id = queue.enqueue(game, release, ROOT);
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (job?.state === 'queued' && job.retryAt) break;
    await sleep(5);
  }
  queue.pause(id);
  await sleep(150);
  assert.equal(notices(), 0, 'a paused job means its player is still around');
  assert.equal(off.length, 0);
  queue.resume(id);
  await settled(queue, id, ['file-downloaded']);
  await until(() => notices() > 0);
  assert.equal(notices(), 1);
});
