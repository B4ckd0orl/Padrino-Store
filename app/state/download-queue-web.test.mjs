// Online game sources (state/web-games.js) download directly: clicking a mirror queues the job
// and the queue resolves it with its own HTTP, tries the row's other mirrors when one cannot be
// read without a browser, and never waits in "awaiting-browser" or opens the console browser.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {BrowserRequired} = await import('./download-sources.js');
const {createDownloadQueue} = await import('./download-queue.js');

const ROOT = '/data';

function harness({title = 'Demo', release, routes = {}, failFirst = false}) {
  const files = new Map();
  const dirs = new Set([ROOT, ROOT + '/downloads', ROOT + '/downloads/files']);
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
  const pageRequests = [];
  const http = {
    async request(url) {
      pageRequests.push(url);
      const route = routes[url];
      if (!route) return {status: 404, ok: false, url, headers: {}, text: async () => ''};
      const status = route.status ?? 200;
      return {
        status, ok: status >= 200 && status < 300, url: route.finalUrl || url, headers: route.headers || {},
        text: async () => route.body ?? '',
      };
    },
  };
  const enqueued = [];
  let attempts = 0;
  const downloads = {
    enqueue(options) {
      enqueued.push(options);
      if (failFirst && attempts++ === 0) {
        const failed = Promise.reject(new Error('The host opens a web page, not the file.'));
        failed.catch(() => {});
        return {done: failed, snapshot: {state: 'failed'}, subscribe: () => () => {}, cancel: () => {}};
      }
      files.set(options.destination, 'x'.repeat(4096));
      return {done: Promise.resolve({written: 4096}), snapshot: {state: 'completed'}, subscribe: () => () => {}, cancel: () => {}};
    },
  };
  const formats = {artifact: (release2, where) => ({
    directory: where + '/downloads/files',
    destination: where + '/downloads/files/' + release2.filename,
    nextAction: 'downloaded',
  })};
  const opened = [];
  const resolved = [];
  const sources = {
    async resolve(entry) {
      resolved.push(entry.url);
      if (/^https:\/\/(?:www\.)?filekeeper\.net\//.test(entry.url)) return {url: 'https://cdn.example/' + encodeURIComponent(entry.url.split('/').pop()) + '.pkg', rejectHtml: true};
      throw new BrowserRequired(entry.url);
    },
  };
  const queue = createDownloadQueue({
    fs, http, downloads, formats, dataDir: ROOT, platform: 'desktop', sources,
    linking: {openURL(url) { opened.push(url); return true; }},
    browserCapture: {capture() { throw new Error('the browser capture must never be used for a web source'); }},
    notifications: {show() {}}, power: {keepAwake() {}},
  });
  const id = queue.enqueue({id: 'PPSA12345', title}, release, ROOT);
  return {queue, id, opened, enqueued, resolved, pageRequests};
}

async function settled(queue, id, until = 5000) {
  const states = ['file-downloaded', 'downloaded', 'failed', 'installer-required', 'extracted'];
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find((item) => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find((item) => item.id === id)));
}

const PAGE_RELEASE = (mirrors) => ({
  id: 'page-1', filename: 'Avatar.pkg', url: 'https://www.superpsx.com/go/mocha/abc/', provider: 'SuperPSX MoCha',
  web: true, ...(mirrors ? {mirrors} : {}),
});

const ROUTES = {
  'https://www.superpsx.com/go/mocha/abc/': {status: 302, headers: {location: 'https://mocha.my/share/xyz'}},
  'https://mocha.my/share/xyz': {status: 200, headers: {'content-type': 'text/html'}, body: '<html><head><title>File Download | Mocha</title></head><body>File Download</body></html>'},
};

test('a mirror that needs a browser is skipped for the next mirror of the row, and the download starts', async () => {
  const fixture = harness({
    release: PAGE_RELEASE([{url: 'https://filekeeper.net/ltf8a18ug0yk', provider: 'SuperPSX FileK'}]),
    routes: ROUTES,
  });
  const job = await settled(fixture.queue, fixture.id);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.deepEqual(fixture.resolved, ['https://filekeeper.net/ltf8a18ug0yk']);
  assert.equal(fixture.enqueued.length, 1);
  assert.equal(fixture.enqueued[0].url, 'https://cdn.example/ltf8a18ug0yk.pkg');
  assert.deepEqual(fixture.opened, [], 'the console browser never opens');
  assert.equal(job.browserUrl, undefined);
  assert.deepEqual(fixture.pageRequests, [
    'https://www.superpsx.com/go/mocha/abc/',
    'https://mocha.my/share/xyz',
  ]);
});

test('a gated page with no working mirror fails with the reason and never waits in awaiting-browser', async () => {
  const fixture = harness({
    release: {id: 'pspkg-1', filename: 'Split Fiction.pkg', url: 'https://pspkg.com/ps5/download-sf-7521.html', provider: 'PSPKG', web: true},
    routes: {
      'https://pspkg.com/ps5/download-sf-7521.html': {
        status: 200, headers: {'content-type': 'text/html'},
        body: '<html><head><title>Download - Split Fiction | PSPKG</title></head><body><div class="cf-turnstile" id="dpTurnstile"></div><div class="dpx-gate" data-field-id="1">Awaiting verification</div></body></html>',
      },
    },
  });
  const job = await settled(fixture.queue, fixture.id);
  assert.equal(job.state, 'failed');
  assert.match(job.error, /browser check/i);
  assert.equal(job.browserUrl, undefined);
  assert.equal(job.captureState, undefined);
  assert.deepEqual(fixture.opened, []);
  assert.equal(fixture.enqueued.length, 0);
});

test('a page the app can read hands its file link straight to the download', async () => {
  const fixture = harness({
    release: {id: 'pspkg-2', filename: 'Split Fiction.pkg', url: 'https://pspkg.com/ps5/download-sf-7521.html', provider: 'PSPKG', web: true},
    routes: {
      'https://pspkg.com/ps5/download-sf-7521.html': {
        status: 200, headers: {'content-type': 'text/html'},
        body: '<html><head><title>Download - Split Fiction | PSPKG</title></head><body><a class="dpx-dl-btn btn" href="https://dl.pspkg.com/files/Split%20Fiction.pkg">Download</a></body></html>',
      },
    },
  });
  const job = await settled(fixture.queue, fixture.id);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.equal(fixture.enqueued[0].url, 'https://dl.pspkg.com/files/Split%20Fiction.pkg');
});

test('a mirror whose file answers with a web page fails over to the next mirror and starts', async () => {
  const fixture = harness({
    release: PAGE_RELEASE([
      {url: 'https://filekeeper.net/ltf8a18ug0yk', provider: 'SuperPSX FileK'},
      {url: 'https://filekeeper.net/7yu0az03l2nr', provider: 'SuperPSX FileK 2'},
    ]),
    routes: {
      ...ROUTES,
      'https://filekeeper.net/ltf8a18ug0yk': {},
      'https://filekeeper.net/7yu0az03l2nr': {},
    },
    failFirst: true,
  });
  const job = await settled(fixture.queue, fixture.id);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.equal(fixture.enqueued.length, 2);
  assert.equal(fixture.enqueued[0].url, 'https://cdn.example/ltf8a18ug0yk.pkg');
  assert.equal(fixture.enqueued[1].url, 'https://cdn.example/7yu0az03l2nr.pkg');
  assert.deepEqual(fixture.opened, []);
});
