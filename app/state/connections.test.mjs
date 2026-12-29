import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');
const {CONNECTIONS, currentConnections, setConnections} = await import('./connections.js');

// The connections row in Settings (state/connections.js): the four values the engine takes, 64 the
// number the queue has always opened a download with, and nothing outside them accepted.
test('a download opens 64 connections until the player picks another', () => {
  assert.deepEqual(CONNECTIONS, [64, 32, 16, 8], 'the selector offers exactly these');
  assert.equal(currentConnections(), 64, 'the number this always used here');
});

test('a chosen value is the number the next enqueue gets', () => {
  setConnections(16);
  assert.equal(currentConnections(), 16);
  setConnections(8);
  assert.equal(currentConnections(), 8);
  setConnections(64);
  assert.equal(currentConnections(), 64, 'back to the default');
});

test('a value the engine does not take leaves the choice alone', () => {
  setConnections(32);
  for (const bad of [100, 0, 31.5, 65, '64', null]) setConnections(bad);
  assert.equal(currentConnections(), 32, 'the choice stays what it was');
  setConnections(64);
});

// The queue hands the chosen number to the engine when it enqueues: 64 while nothing was chosen,
// the chosen one for the jobs after it, and never a change under a download already running.
const ROOT = '/data';

function harness() {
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
  const asked = [];
  const downloads = {
    enqueue(options) {
      asked.push(options.connections);
      files.set(options.destination, 'x'.repeat(4096));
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
    sources: {resolve: async entry => ({url: entry.url})},
  });
  return {queue, asked};
}

const game = {id: 'PPSA28000', title: 'Demo'};
const releaseOf = (name) => ({id: 'source-' + name, filename: name, url: 'https://filekeeper.net/file/' + name, format: 'pkg', sizeBytes: 4096});

async function settled(queue, id) {
  for (const end = Date.now() + 5000; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (job && ['file-downloaded', 'failed'].includes(job.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

test('the queue opens the connections Settings chose, job by job', async () => {
  const {queue, asked} = harness();
  const first = queue.enqueue(game, releaseOf('first.pkg'), ROOT);
  const done = await settled(queue, first);
  assert.equal(done.state, 'file-downloaded', done.error);
  assert.equal(asked[0], 64, 'the default, what the queue always passed');
  setConnections(16);
  const second = queue.enqueue(game, releaseOf('second.pkg'), ROOT);
  const done2 = await settled(queue, second);
  assert.equal(done2.state, 'file-downloaded', done2.error);
  assert.equal(asked[1], 16, 'the choice made in Settings reaches the engine');
  setConnections(64);
});
