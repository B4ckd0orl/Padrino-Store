import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// While the engine that draws pages inside the app came up, a source's check opens as a page
// (captureState "page", downloads/PageBrowser.jsx): no capture is armed on the PS5's browser and
// none is opened there — the page's own events carry the links back. The PS5's browser stays what
// opens when the engine is not up (the default) and when the page asks for it (fallback), and
// arming the capture is what those paths always did.
const ROOT = '/data';
const TITLE = 'CUSA12345';

function engine(status) {
  if (status === undefined) delete globalThis.__webBrowserStatus;
  else globalThis.__webBrowserStatus = status;
}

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
  let attempts = 0;
  const firstPress = new Set();
  const downloads = {
    enqueue({destination}) {
      attempts++;
      // The first press of each file fails so its job stops in a state where a check can open.
      if (!firstPress.has(destination)) {
        firstPress.add(destination);
        return {done: Promise.reject(new Error('connection reset by peer')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      }
      files.set(destination, 'x'.repeat(4096));
      return {done: Promise.resolve({written: 4096}), snapshot: {state: 'completed'},
        subscribe: () => () => {}, cancel: () => {}};
    },
  };
  const http = {request: async () => ({status: 200, ok: true, headers: {'content-length': '4096', 'content-type': 'application/octet-stream'}})};
  const opened = [];
  const armed = [];
  const tasks = [];
  const browserCapture = {
    capture(options) {
      armed.push(options);
      let release;
      const done = new Promise((resolve) => { release = resolve; });
      const task = {
        done, options, cancel() {},
        subscribe(callback) { callback({state: 'queued'}); return () => {}; },
        release: (result) => release(result),
      };
      tasks.push(task);
      return task;
    },
  };
  const linking = {openURL(url) { opened.push(url); return true; }};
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
    linking, browserCapture,
  });
  return {queue, opened, armed, tasks, attempts: () => attempts};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096, titleId: TITLE};
const release2 = {id: 'source-2', filename: 'game2.pkg', url: 'https://filekeeper.net/file/def', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096, titleId: TITLE};
const game = {id: TITLE, title: 'Demo'};

// A job stopped where a check can open: it failed once, and the queue is asked for the browser.
// The address the check opens comes from the failure itself (state/download-queue.js sets it from
// the error, the source or the release), as it would after a BrowserRequired.
async function waitingForLink(queue, id) {
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.jobs().find((item) => item.id === id);
    if (job?.state === 'failed') {
      job.state = 'awaiting-browser';
      job.browserUrl = job.release.url;
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('the job never stopped');
}

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

test('while the engine is up the check opens as a page, and nothing opens the console browser', async () => {
  engine({state: 'ready', detail: ''});
  try {
    const {queue, opened, armed} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    assert.equal(job.captureState, 'page', 'the dialog becomes the page');
    assert.deepEqual(armed, [], 'no capture is armed on the PS5 browser: nothing there reads');
    assert.deepEqual(opened, [], 'the PS5 browser was not opened');
    assert.equal(job.captureError, undefined);
  } finally {
    engine();
  }
});

test('one page at a time: a second download waits for the first to close', async () => {
  engine({state: 'ready', detail: ''});
  try {
    const {queue} = harness();
    const first = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(first.id);
    const second = await waitingForLink(queue, queue.enqueue(game, release2, ROOT));
    assert.throws(() => queue.openBrowser(second.id), /Another download's page/);
    assert.equal(second.captureState, undefined, 'the second job was not claimed');
  } finally {
    engine();
  }
});

test('without the engine the console path arms the capture, as it always did', async () => {
  engine();
  try {
    const {queue, opened, armed} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    assert.equal(job.captureState, 'preparing');
    assert.equal(armed.length, 1, 'the capture is armed before anything opens');
    assert.deepEqual(opened, [], 'the page opens only once the first pass has settled');
    assert.equal(armed[0].suffix, `/${TITLE}`, 'it hunts this game’s own file');
  } finally {
    engine();
  }
});

test('the page closes on request and the fallback opens the console browser with its capture', async () => {
  engine({state: 'ready', detail: ''});
  try {
    const {queue, opened, armed, tasks} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    assert.equal(job.captureState, 'page');
    // What the page does when its engine cannot show the page (downloads/PageBrowser.jsx): close
    // this capture, then ask again with fallback — which must take the console path even though
    // the engine still says ready.
    queue.cancelBrowserCapture(job.id);
    assert.equal(job.captureState, undefined, 'closing the page clears its state');
    queue.openBrowser(job.id, {fallback: true});
    assert.equal(job.captureState, 'preparing', 'the console path was taken');
    assert.equal(armed.length, 1, 'its capture is armed');
    assert.deepEqual(opened, [], 'the browser opens only after the first pass');
    tasks[0].release({url: 'https://files.example/other'});
    await tick();
    assert.equal(opened.length, 1, 'the PS5 browser opened with the page’s address');
  } finally {
    engine();
  }
});
