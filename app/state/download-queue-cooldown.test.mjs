import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');
const {SourceCooldown} = await import('./retry-policy.js');

// A source with a policy of its own (retry-policy.js) is left alone for the seconds it asked for:
// the job stays in line on the queue's clock, asks again by itself when it runs out, and fails past
// the policy's maxWaits instead of waiting for ever. The waits are one second here so the test runs
// in seconds; the words the player reads still come from the source's own answer.
const ROOT = '/data';

function harness({cooldown, answers}) {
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
      const answer = answers[Math.min(attempts - 1, answers.length - 1)];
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
  const queue = createDownloadQueue({
    fs, downloads, formats, dataDir: ROOT, platform: 'desktop',
    notifications: {show() {}}, power: {keepAwake() {}},
    sources: {resolve: async () => {
      attempts += 1;
      if (cooldown && attempts <= cooldown.until) throw (cooldown.error || cooling)();
      return {url: 'https://filekeeper.net/file/abc'};
    }},
  });
  return {queue, attempts: () => attempts};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', format: 'pkg', sizeBytes: 4096};
const game = {id: 'PPSA28000', title: 'Demo'};
const cooling = () => new SourceCooldown({status: 429, seconds: 1, kind: 'rootz'});

async function settled(queue, id, states, until = 20000) {
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

// The wait itself, as the player sees it: still queued, with the countdown in the error line.
async function waiting(queue, id) {
  for (const end = Date.now() + 5000; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (job?.state === 'queued' && job.retryAt) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('The job never waited for the source to cool down: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

test('a source cooling down holds the job in line on its own clock and then finishes', async () => {
  const {queue, attempts} = harness({cooldown: {until: 1}, answers: ['ok']});
  const id = queue.enqueue(game, release, ROOT);
  const wait = await waiting(queue, id);
  assert.match(wait.error, /HTTP 429/);
  assert.match(wait.error, /Asking again in 1 second\./);
  assert.equal(wait.cooldownWaits, 1, 'the wait is counted against the policy');
  const job = await settled(queue, id, ['file-downloaded', 'failed']);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.equal(job.error, '');
  assert.equal(attempts(), 2, 'it asked the source again without the player');
  assert.equal(job.cooldownWaits, undefined, 'the count of waits ends with the wait');
  assert.equal(job.retryAt, undefined, 'the clock of the wait ends with the wait');
});

test("past the policy's maxWaits the source fails for the player to pick another", async () => {
  const {queue, attempts} = harness({cooldown: {until: Infinity}, answers: ['busy']});
  const id = queue.enqueue(game, release, ROOT);
  const job = await settled(queue, id, ['failed'], 60000);
  assert.equal(job.state, 'failed');
  assert.match(job.error, /HTTP 429/, "the source's own words stay, without the countdown");
  assert.doesNotMatch(job.error, /Asking again/);
  assert.equal(job.cooldownWaits, 6, "the policy's maxWaits is where the waiting ends");
  assert.equal(attempts(), 7, 'six waits, then the refusal that fails');
});

test('pausing a job that waits for a source to cool down stops its wait', async () => {
  const {queue, attempts} = harness({cooldown: {until: 1}, answers: ['ok']});
  const id = queue.enqueue(game, release, ROOT);
  await waiting(queue, id);
  queue.pause(id);
  await new Promise(resolve => setTimeout(resolve, 300));
  const job = queue.snapshot().find(item => item.id === id);
  assert.equal(job.state, 'paused');
  assert.equal(job.retryAt, undefined, 'no clock of a wait outlives the pause');
  assert.equal(attempts(), 1, 'nothing asked the source again while paused');
  // The player's Resume goes at once and the count of waits starts again.
  queue.resume(id);
  const done = await settled(queue, id, ['file-downloaded', 'failed']);
  assert.equal(done.state, 'file-downloaded', done.error);
  assert.equal(attempts(), 2);
});
