import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// A link the player pastes takes the job over, so it is looked at first (approved 2026-12-28):
// it must name this download's game, must be the file itself rather than a page, and must be the
// size this download is waiting for (±1 GiB). A refusal is thrown to the URL dialog, which shows
// it and keeps the field open; a host that cannot be asked lets the link through, as it always did.
const ROOT = '/data';
const TITLE = 'CUSA12345';

function harness({head}) {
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
      attempts++;
      if (attempts === 1)
        // The first press fails so the job stops in a state where a link can be pasted at all.
        return {done: Promise.reject(new Error('connection reset by peer')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      files.set(destination, 'x'.repeat(4096));
      return {done: Promise.resolve({written: 4096}), snapshot: {state: 'completed'},
        subscribe: () => () => {}, cancel: () => {}};
    },
  };
  const http = {request: async () => typeof head === 'function' ? head() : head};
  const queue = createDownloadQueue({
    fs, downloads, http,
    formats: {artifact: (release, where) => ({
      directory: where + '/downloads/files',
      destination: where + '/downloads/files/' + release.filename,
      nextAction: 'downloaded',
    })},
    dataDir: ROOT, platform: 'desktop',
    notifications: {show() {}}, power: {keepAwake() {}},
    sources: {resolve: async (entry) => ({url: entry.url})},
  });
  return {queue, attempts: () => attempts};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096, titleId: TITLE};
const game = {id: TITLE, title: 'Demo'};

// A job stopped where a link can be pasted: it failed once, and the player is being asked for the
// file link (state is set on the queue's own job, the same object every subscriber sees).
async function waitingForLink(queue) {
  const id = queue.enqueue(game, release, ROOT);
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.jobs().find((item) => item.id === id);
    if (job?.state === 'failed') { job.state = 'awaiting-browser'; return id; }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('the job never stopped');
}

test('a link that names another game is refused and the dialog keeps the field', async () => {
  const {queue, attempts} = harness({head: {status: 200, ok: true, headers: {'content-length': '4096', 'content-type': 'application/octet-stream'}}});
  const id = await waitingForLink(queue);
  await assert.rejects(() => queue.continueWithLinks(id, ['https://host.example/CUSA99999-game.pkg']), /downloads\.titleMismatch/);
  const job = queue.jobs().find((item) => item.id === id);
  assert.equal(job.state, 'awaiting-browser', 'the job still waits for a correct link');
  assert.equal(job.directURL, undefined, 'the refused link was never handed to the queue');
  assert.equal(attempts(), 1, 'nothing was downloaded from it');
});

test('a link that names this game passes and continues the download', async () => {
  const {queue, attempts} = harness({head: {status: 200, ok: true, headers: {'content-length': '4096', 'content-type': 'application/octet-stream'}}});
  const id = await waitingForLink(queue);
  await queue.continueWithLinks(id, [`https://host.example/${TITLE}-game.pkg`]);
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.jobs().find((item) => item.id === id);
    if (['file-downloaded', 'failed'].includes(job?.state)) {
      assert.equal(job.state, 'file-downloaded', job.error);
      assert.equal(attempts(), 2, 'the pasted link was downloaded');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('the pasted link never continued the job');
});

test('a link to a file of another size is refused', async () => {
  // The catalog says 4 KB, the host says 100 GB: ±1 GiB of slack still calls that another file.
  const {queue, attempts} = harness({head: {status: 200, ok: true, headers: {'content-length': String(100 * 1024 ** 3), 'content-type': 'application/octet-stream'}}});
  const id = await waitingForLink(queue);
  await assert.rejects(() => queue.continueWithLinks(id, [`https://host.example/${TITLE}-game.pkg`]), /downloads\.linkWrongSize/);
  const job = queue.jobs().find((item) => item.id === id);
  assert.equal(job.state, 'awaiting-browser');
  assert.equal(attempts(), 1);
});

test('a link that opens a page instead of the file is refused', async () => {
  const {queue, attempts} = harness({head: {status: 200, ok: true, headers: {'content-type': 'text/html; charset=utf-8'}}});
  const id = await waitingForLink(queue);
  await assert.rejects(() => queue.continueWithLinks(id, ['https://host.example/file']), /errors\.linkIsPage/);
  assert.equal(queue.jobs().find((item) => item.id === id).state, 'awaiting-browser');
  assert.equal(attempts(), 1);
});

test('a link the host will not answer a HEAD for goes through, as it always did', async () => {
  const {queue, attempts} = harness({head: () => { throw new Error('Could not resolve host'); }});
  const id = await waitingForLink(queue);
  await queue.continueWithLinks(id, [`https://host.example/${TITLE}-game.pkg`]);
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.jobs().find((item) => item.id === id);
    if (['file-downloaded', 'failed'].includes(job?.state)) {
      assert.equal(job.state, 'file-downloaded', job.error);
      assert.equal(attempts(), 2, 'the link was taken without an answer from its host');
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('the pasted link never continued the job');
});
