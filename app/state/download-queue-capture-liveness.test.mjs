// The capture is the store's one door to a host's file link, and it died in the quietest way
// possible: the job sat on "loading the link" and nothing ever happened again. Three holes fed
// it (2026-12-18): the diagnosis log in captureBrowser's catch named variables declared inside
// its own try (a ReferenceError that killed the cleanup and left the session in the map for
// good), the map kept such dead sessions and refused every later capture with "Another
// download's verification is open.", and no wait in the flow had a deadline of its own. These
// tests hold the line on all three, and on the dialog now following the download across screens.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');
const {BrowserRequired} = await import('./download-sources.js');

const state = resolve(dirname(fileURLToPath(import.meta.url)));
const QUEUE = join(state, 'download-queue.js');
const LAYER = join(state, '..', 'downloads', 'CaptureLayer.jsx');
const GAME = join(state, '..', 'game', 'index.jsx');
const APP = join(state, '..', 'index.jsx');

// The Vikingfile page the capture reads before it arms: the same one viking-capture.test.mjs uses.
const page = '<div id="filename">Grand Theft Auto VI [PPSA38500] [v01.002].pkg</div><div id="size">205.85 GB</div>';

function harness() {
  const ROOT = '/data';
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
  // A payload that reports in and then fails, as one with no matching link does: the flow must
  // clean up after it instead of leaving the job and the map mid-capture.
  let captures = 0;
  const browserCapture = {
    capture() {
      captures++;
      return {
        subscribe: (callback) => { callback({state: 'failed'}); return () => {}; },
        done: Promise.reject(new Error('No matching link found in browser memory.')),
        cancel: () => {},
      };
    },
  };
  const queue = createDownloadQueue({
    fs, dataDir: ROOT, platform: 'desktop',
    downloads: {
      enqueue({destination}) {
        files.set(destination, 'x'.repeat(4096));
        return {done: Promise.resolve({written: 4096}), snapshot: {state: 'completed'},
          subscribe: () => () => {}, cancel: () => {}};
      },
    },
    formats: {artifact: (release, where) => ({
      directory: where + '/downloads/files',
      destination: where + '/downloads/files/' + release.filename,
      nextAction: 'downloaded',
    })},
    http: {
      async request(url) {
        assert.equal(url, 'https://vikingfile.com/f/JbQIQC9EMm', 'the fragment is never sent');
        return {status: 200, ok: true, url, headers: {}, text: async () => page};
      },
    },
    notifications: {show() {}}, power: {keepAwake() {}},
    linking: {openURL: () => true},
    sources: {resolve: async () => { throw new BrowserRequired('https://vikingfile.com/f/JbQIQC9EMm'); }},
    browserCapture,
  });
  return {queue, ROOT, captures: () => captures};
}

const release = (id) => ({
  id, filename: id + '.pkg',
  url: 'https://vikingfile.com/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  browserUrl: 'https://vikingfile.com/f/JbQIQC9EMm#Grand%20Theft%20Auto%20VI%20[PPSA38500]%20[v01.002].pkg',
  requiresBrowser: true, format: 'pkg', sizeBytes: 205850000000,
});

async function settles(queue, id, check, until = 5000) {
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (check(job)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('The capture never settled: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

test('a capture that fails cleans up after itself instead of loading for good', async () => {
  const {queue, ROOT} = harness();
  const id = queue.enqueue({id: 'PPSA38500', title: 'Demo'}, release('source-1'), ROOT);
  await settles(queue, id, job => job?.state === 'awaiting-browser');
  queue.openBrowser(id);
  // Before the fix the catch died on a ReferenceError and this stayed on "preparing" or
  // "capturing" forever -- the player's "it loads the link and never takes it".
  const job = await settles(queue, id, job => job?.captureState === 'failed');
  assert.equal(job.state, 'awaiting-browser');
  assert.match(job.captureError, /No matching link found/, 'the reason reaches the dialog');
});

test('a second press starts a fresh capture, not a silent no-op', async () => {
  const {queue, ROOT, captures} = harness();
  const id = queue.enqueue({id: 'PPSA38500', title: 'Demo'}, release('source-2'), ROOT);
  await settles(queue, id, job => job?.state === 'awaiting-browser');
  queue.openBrowser(id);
  await settles(queue, id, job => job?.captureState === 'failed');
  const before = captures();
  queue.openBrowser(id);
  // Wait on the arm itself: captureState is "failed" from the first try already, so waiting on the
  // job's fields would return before the second flow had done anything.
  for (const end = Date.now() + 5000; Date.now() < end;) {
    if (captures() > before) break;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.ok(captures() > before, 'the dead session must not swallow the press');
});

test('a dead session never blocks another download', async () => {
  const {queue, ROOT} = harness();
  const first = queue.enqueue({id: 'PPSA38500', title: 'Demo'}, release('source-3'), ROOT);
  const second = queue.enqueue({id: 'PPSA38501', title: 'Other'}, release('source-4'), ROOT);
  await settles(queue, first, job => job?.state === 'awaiting-browser');
  await settles(queue, second, job => job?.state === 'awaiting-browser');
  queue.openBrowser(first);
  await settles(queue, first, job => job?.captureState === 'failed');
  // Before the fix the map kept the dead session and this threw
  // "Another download's verification is open. Finish or cancel it first." for good.
  assert.doesNotThrow(() => queue.openBrowser(second));
  await settles(queue, second, job => job?.captureState === 'failed');
});

// --- contracts on the source, as download-queue-capture.test.mjs keeps them -----------------

const text = readFileSync(QUEUE, 'utf8');
const between = (from, to) => text.slice(text.indexOf(from), text.indexOf(to));

test('the diagnosis sees the names it prints: both are declared before the try', () => {
  const body = between('async function captureBrowser(', '// A file that names no game');
  const declarations = body.indexOf('let metadata = null;');
  assert.ok(declarations >= 0 && declarations < body.indexOf('try {'),
    'metadata must be in scope where the catch can name it (it died on a ReferenceError)');
  const anchor = body.indexOf('let anchor = "";');
  assert.ok(anchor >= 0 && anchor < body.indexOf('try {'),
    'anchor must be in scope where the catch can name it');
});

test('a press sweeps dead sessions before it consults the map', () => {
  const body = between('openBrowser(id) {', '/** The player');
  assert.ok(body.indexOf('pruneCaptures()') >= 0 && body.indexOf('pruneCaptures()') < body.indexOf('captures.has(id)'),
    'the sweep must run first, or the phantom keeps swallowing presses');
});

test('every wait in the capture has a deadline', () => {
  assert.equal([...text.matchAll(/await session\.task\.done/g)].length, 0,
    'the payload task is always awaited through withDeadline, never raw');
  assert.match(text, /const timer = setTimeout/, 'arming the capture is bounded too');
  assert.match(text, /withDeadline\(describeVikingCapture/, 'the metadata read is bounded');
  assert.match(text, /withDeadline\(validateVikingCapture/, 'the probe is bounded');
  assert.match(text, /withDeadline\(validateCapturedLink/, 'the link probe is bounded');
});

test('the captured-file question answers itself if nobody does', () => {
  const body = between('function confirmCapturedFile(', '/** The same capture');
  assert.match(body, /setTimeout/, 'a question left open must not hold every later capture');
});

test('a wait that runs out never spends a refusal', () => {
  // 2026-12-19: a network silence was counted like a host's answer and burned the six refusals.
  assert.match(text, /failure\.timeout = true/, 'withDeadline marks its own error');
  assert.match(text, /if \(error2\.timeout\) \{[\s\S]{0,200}?spends no[\s\S]{0,60}?refusal/, 'timeouts are told apart from refusals');
});

test('the capture holds the HTTP turn, and the browser opens whatever the reads say', () => {
  // 2026-12-19: background fetches starved the capture's reads past their deadline and the flow
  // aborted before linking.openURL — the link never opened at all.
  assert.match(text, /function onTurn\(work\)/, 'the capture takes the store HTTP turn');
  assert.match(text, /function onTurn\(work\) \{[\s\S]{0,80}?turnBegin\(\)/, 'the turn is taken before the read is fired');
  assert.ok((text.match(/onTurn\(\(\) => withDeadline/g) || []).length >= 5, 'every capture read holds the turn');
  const opens = (text.match(/linking\?\.openURL/g) || []).length;
  assert.ok(opens >= 4, 'each capture path still reaches openURL');
});

test('a payload that starts slowly never costs the download', () => {
  // 2026-12-20: a hard give-up aborted the download when the capture payload was slow to report in
  // ("it does not grab the URL"). A link that carries this game's file is accepted however old, so
  // a slow start may cost time, never the download.
  assert.doesNotMatch(text, /The capture could not start/, 'a slow payload must not fail the flow');
  assert.match(text, /the payload has not reported in; opening the browser anyway/,
    'the page opens and the scan goes on');
});

test('both capture routes share the long window', () => {
  // 2026-12-20: the direct Vikingfile route ran out at 180 s while a page's own countdown (with its
  // rate-limit backoff) can eat minutes before its Download button appears.
  assert.doesNotMatch(text, /timeoutSeconds: 180/, "the direct route keeps the link route's window");
  assert.match(text, /const deadline = Date\.now\(\) \+ LINK_CAPTURE_SECONDS \* 1e3;/, 'one window for both routes');
  assert.match(text, /still be counting down/, 'a window that runs out says what the page may be doing');
});

test('a source that is already a file page is never a vault', () => {
  // 2026-12-20: capturing the /f/ page a source already names could never fire again on a retry
  // (a page seen before is stamped old), so no retry ever started the download.
  assert.match(text, /vikingLinkPage\(source2\) && !vikingFilePage\(sourceURL\)/, 'a /f/ page needs no discovering');
  assert.match(text, /job2\.vaultPage/, 'the page a vault opened is kept for the next press');
});

test("a file whose name carries the game's id is captured by that id", () => {
  // 2026-12-20: Vikingfile serves each file from a node of its own (ar., am., zo.) and those match
  // none of the /d/ prefixes -- a file a node served could never be captured ("it does not grab the
  // URL"). Anchor mode takes the file on whatever server it comes from, as long as its name carries
  // the game's title id; the exact name is still checked after the capture.
  assert.match(text, /const named = anchor && metadata\.filename\.toUpperCase\(\)\.includes\(anchor\)/);
  assert.match(text, /\{ prefix: "https:\/\/", suffix: `\/\$\{anchor\}`, timeoutSeconds: seconds \}/);
});

test('a download service is asked before the browser is', () => {
  // 2026-12-20: the capture is the fallback now, not the only route -- a service the player set up
  // (Real-Debrid, TorBox, Premiumize) prepares the link on its own servers (state/link-resolvers.js).
  assert.match(text, /from '\.\/link-resolvers\.js'/, 'the queue knows the services');
  assert.ok((text.match(/await preparedLink\(source2, session\)/g) || []).length >= 2,
    'both capture routes try the service first');
  assert.match(text, /falling back to the browser capture/, 'a refused service never costs the capture');
  assert.ok((text.match(/continueJob\(job2, prepared\.url[\s\S]{0,200}?sha256: source2\.sha256/g) || []).length >= 2,
    'a prepared link is handed over with the release\'s own checksum');
});

test('the capture dialog follows the download across screens', () => {
  assert.match(readFileSync(LAYER, 'utf8'), /export \{ CaptureLayer \}/);
  assert.match(readFileSync(APP, 'utf8'), /CaptureLayer/, 'the layer is mounted app-wide');
  assert.doesNotMatch(readFileSync(GAME, 'utf8'), /BrowserCaptureDialog/,
    'the game page must not draw a second dialog of its own');
});
