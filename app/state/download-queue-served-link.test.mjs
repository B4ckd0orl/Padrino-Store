import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// A link the app itself served lives only for the session that made it. A job saved before a restart
// still names 127.0.0.1, where nothing listens any more, and the transfer then bounced off it for
// ever - 707 retries in one app.log, at 0 bytes. The host's own link is what was being served, so the
// job is rebuilt around that instead (and without one it says so instead of retrying a dead address).
const ROOT = '/data';

function console_() {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', ROOT + '/downloads/packages']);
  const fs = {
    exists: path => dirs.has(path) || files.has(path),
    stat: path => dirs.has(path) ? {isDirectory: true, device: 'dev1', inode: 'root', modified: 0} :
      files.has(path) ? {isFile: true, size: String(files.get(path)).length, modified: 0} : null,
    diskUsage: () => ({free: 1024 ** 4}),
    mkdir: path => { dirs.add(path); },
    chmod: () => {},
    writeFile: (path, data) => { files.set(path, data); },
    readFile: path => files.get(path) ?? '',
    rename: (source, target) => { if (files.has(source)) { files.set(target, files.get(source)); files.delete(source); } },
    readDir: () => [],
    remove: path => { files.delete(path); },
    removeAsync: async path => { files.delete(path); dirs.delete(path); },
  };
  return {files, dirs, fs};
}

function boot(machine, enqueue) {
  const formats = {artifact: (release, where) => ({
    directory: where + '/downloads/packages',
    destination: where + '/downloads/packages/' + release.filename,
    nextAction: 'installer-required',
  })};
  return createDownloadQueue({
    fs: machine.fs, downloads: {enqueue}, formats, dataDir: ROOT, platform: 'desktop',
    notifications: {show() {}}, power: {keepAwake() {}},
    sources: {resolve: async () => ({url: 'https://host.invalid/file.pkg', total: 1000})},
  });
}

const game = {id: 'CUSA00001', title: 'Demo'};

// A job as an earlier session left it: the app was serving it on 127.0.0.1 when it closed. The queue
// reads it back from its own saved file, so that is where the test puts it.
const servedBefore = (origin) => ({
  id: 'CUSA00001/source-1',
  gameId: 'CUSA00001',
  title: 'Demo',
  state: 'queued',
  root: ROOT,
  rootIdentity: 'dev1:root',
  release: {id: 'source-1', filename: 'game.pkg', url: 'http://127.0.0.1:8095/t/abc', format: 'pkg', sizeBytes: 1000},
  artifact: {directory: ROOT + '/downloads/packages', destination: ROOT + '/downloads/packages/game.pkg', nextAction: 'installer-required'},
  downloadDestination: ROOT + '/downloads/packages/game.pkg',
  options: {url: 'http://127.0.0.1:8095/t/abc'},
  proxy: origin ? {token: 'abc', port: 8095, origin, total: 1000, file: 'game.pkg', since: 1, background: false} : undefined,
  written: 0,
});

function saved(machine, origin) {
  machine.dirs.add(ROOT + '/padrino-store');
  machine.files.set(ROOT + '/padrino-store/downloads.json',
    JSON.stringify({version: 1, jobs: [servedBefore(origin)]}));
}

async function settled(queue, id, states, until = 8000) {
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

test('a job served by an earlier session is rebuilt from the host link it was serving', async () => {
  const machine = console_();
  saved(machine, 'https://host.invalid/file.pkg');
  const seen = [];
  const queue = boot(machine, (options) => {
    seen.push(options.url);
    return {
      done: Promise.resolve({written: 1000}),
      snapshot: {state: 'downloading'},
      subscribe(listener) { listener({state: 'completed', written: 1000, total: 1000}); return () => {}; },
      cancel() {},
    };
  });

  const id = 'CUSA00001/source-1';
  queue.resume(id);

  const job = await settled(queue, id, ['downloaded', 'file-downloaded', 'installer-required', 'failed']);
  assert.notEqual(job.state, 'failed', 'it must not fail: ' + (job.error || ''));
  assert.ok(seen.length > 0, 'the download must have started');
  // The point: the engine is sent the host's own link, never the dead local address.
  assert.equal(seen[0], 'https://host.invalid/file.pkg');
  assert.ok(!String(seen[0]).includes('127.0.0.1'), 'the dead local link must not be fetched');
});

test('a served link with nothing to rebuild from says so instead of retrying for ever', async () => {
  const machine = console_();
  saved(machine, null);
  const seen = [];
  const queue = boot(machine, (options) => {
    seen.push(options.url);
    return {
      done: Promise.resolve({written: 1000}),
      snapshot: {state: 'downloading'},
      subscribe() { return () => {}; },
      cancel() {},
    };
  });

  const id = 'CUSA00001/source-1';
  queue.resume(id);

  const job = await settled(queue, id, ['failed']);
  assert.ok(seen.length === 0, 'nothing must be fetched from a dead local address');
  assert.match(job.error || '', /earlier session|cannot be resumed/i, 'it has to name the cause: ' + (job.error || ''));
});
