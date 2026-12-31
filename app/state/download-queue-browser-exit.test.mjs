import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// The console browser's capture barely spoke when it stopped: a capture cancelled while the first
// pass settled closed with no line at all, and a failure that arrived after the session ended was
// dropped without one — a v1.90 log with three captures the app cancelled and no "failed:" line
// between them. Each quiet exit now says itself (state/debug-log.js debug, on with
// padrino.debug=1).
const ROOT = '/data';
const TITLE = 'CUSA12345';

function harness({capture = true} = {}) {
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
      let release, reject;
      const done = new Promise((resolve, fail) => { release = resolve; reject = fail; });
      const listeners = [];
      const task = {
        done, options, cancel() {},
        subscribe(callback) { listeners.push(callback); callback({state: 'queued'}); return () => listeners.splice(listeners.indexOf(callback), 1); },
        release: result => release(result),
        fail: error => reject(error),
        // The payload reports its first pass over: armedCapture settles while done stays pending,
        // which is the window a cancel lands in.
        pass: () => listeners.slice().forEach(callback => callback({state: 'capturing'})),
      };
      tasks.push(task);
      return task;
    },
  };
  let refuses = false;
  const linking = {openURL(url) { opened.push(url); return !refuses; }};
  const queue = createDownloadQueue({
    fs, downloads, http,
    formats: {artifact: (release2, where) => ({
      directory: where + '/downloads/files',
      destination: where + '/downloads/files/' + release2.filename,
      nextAction: 'downloaded',
    })},
    dataDir: ROOT, platform: 'desktop',
    notifications: {show() {}}, power: {keepAwake() {}},
    sources: {resolve: async entry => ({url: entry.url})},
    linking, browserCapture: capture ? browserCapture : undefined,
  });
  return {queue, opened, armed, tasks, attempts: () => attempts, failOpen: () => { refuses = true; }};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096, titleId: TITLE};
const release2 = {id: 'source-2', filename: 'game2.pkg', url: 'https://filekeeper.net/file/def', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096, titleId: TITLE};
const game = {id: TITLE, title: 'Demo'};

// A job stopped where a check can open: it failed once, and the queue is asked for the browser.
async function waitingForLink(queue, id) {
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const job = queue.jobs().find(item => item.id === id);
    if (job?.state === 'failed') {
      job.state = 'awaiting-browser';
      job.browserUrl = job.release.url;
      return job;
    }
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('the job never stopped');
}

const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));

// Everything debug() prints with the flag on, and everything the queue prints to the console,
// gathered while `run` goes (state/debug-log.js debug prints only with padrino.debug=1).
async function watching(run) {
  const said = [];
  const original = console.log;
  globalThis.__padrinoDebug = '1';
  console.log = (...parts) => said.push(parts.map(String).join(' '));
  try {
    await run(said);
  } finally {
    console.log = original;
    delete globalThis.__padrinoDebug;
  }
  return said;
}

test('a capture cancelled before the browser opens says why nothing opened', async () => {
  await watching(async said => {
    const {queue, opened, tasks} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    assert.equal(job.captureState, 'preparing');
    queue.cancelBrowserCapture(job.id); // the session ends while the first pass settles
    tasks[0].pass();
    await tick();
    assert.deepEqual(opened, [], 'the browser never opened');
    assert.ok(said.some(line => line.includes('went stale before the browser opened')), said.join('\n'));
  });
});

test('a failure from a capture that already ended is said instead of vanishing', async () => {
  await watching(async said => {
    const {queue, opened, tasks} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    tasks[0].pass(); // the first pass settles: the browser opens and the capture waits
    await tick();
    assert.equal(opened.length, 1, 'the browser opened for the capture');
    assert.equal(job.captureState, 'capturing');
    queue.cancelBrowserCapture(job.id); // the session ends...
    tasks[0].fail(new Error('the payload gave up')); // ...and then its task fails
    await tick();
    assert.ok(said.some(line => line.includes('no longer current')), said.join('\n'));
    assert.ok(!said.some(line => line.includes('[browser-capture] failed:')), 'a dead session is not reported as a live one');
    assert.equal(job.captureState, undefined, 'the ended capture left no state behind');
  });
});

test('stopping a capture says which path stopped it', async () => {
  await watching(async said => {
    const {queue, tasks} = harness();
    const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
    queue.openBrowser(job.id);
    tasks[0].pass();
    await tick();
    assert.equal(job.captureState, 'capturing');
    // The queue taking the captured link is one caller of stopCapture...
    await queue.continueWithLinks(job.id, ['https://filekeeper.net/file/abc']);
    await tick();
    assert.ok(said.some(line => line.includes('capture stopped: the link was taken')), said.join('\n'));
    // ...and with no session left there is nothing to stop and nothing to say.
    const stops = said.filter(line => line.includes('capture stopped')).length;
    queue.cancelBrowserCapture(job.id);
    assert.equal(said.filter(line => line.includes('capture stopped')).length, stops, 'a stop with no capture says nothing');
    // The dialog or the page closing its capture is another caller, named as itself.
    const second = await waitingForLink(queue, queue.enqueue(game, release2, ROOT));
    queue.openBrowser(second.id);
    queue.cancelBrowserCapture(second.id);
    assert.ok(said.some(line => line.includes('capture stopped: the dialog or the page closed it')), said.join('\n'));
  });
});

test('a browser that refuses to open leaves the dialog in failed, not silent', async () => {
  // A host with no capture API opens the console's browser itself (state/download-queue.js
  // openBrowser): its refusal used to throw with the job carrying no state at all, so the player
  // saw nothing happen.
  const {queue, opened, failOpen} = harness({capture: false});
  const job = await waitingForLink(queue, queue.enqueue(game, release, ROOT));
  failOpen();
  assert.throws(() => queue.openBrowser(job.id), /The browser could not open/);
  assert.equal(opened.length, 1, 'the open was attempted');
  assert.equal(job.captureState, 'failed', 'the dialog shows the failure');
  assert.match(job.captureError, /browser could not open/);
});
