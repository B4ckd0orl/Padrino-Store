import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// The automatic switch the player approved (2026-12-28): a source that is certainly gone —
// HTTP 404/410 or Archive.org's own refusal — moves the job to its next equivalent source by
// itself; anything else (a dropped connection, a busy host, a browser check) still stops the
// job so the player picks. Nothing is switched once a byte has been written.
const ROOT = '/data';

function harness({answers, resolve}) {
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
      if (answer === 'gone')
        return {done: Promise.reject(new Error('HTTP 404 Not Found')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      if (answer === 'reset')
        // A dropped connection says nothing about the file: the player decides (2026-10-16).
        return {done: Promise.reject(new Error('connection reset by peer')), snapshot: {state: 'failed'},
          subscribe: () => () => {}, cancel: () => {}};
      if (answer === 'half-then-gone')
        // Bytes reach the disk before the host says it is gone: the switch must not run, the file
        // on disk belongs to this source.
        return {done: Promise.reject(new Error('HTTP 404 Not Found')), snapshot: {state: 'failed'},
          subscribe: (onProgress) => { onProgress({state: 'downloading', completedBytes: 512}); return () => {}; },
          cancel: () => {}};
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
  const notices = [];
  const queue = createDownloadQueue({
    fs, downloads, formats, dataDir: ROOT, platform: 'desktop',
    notifications: {show: (text) => notices.push(text)}, power: {keepAwake() {}},
    // The resolver is the default pass-through unless a test hands in its own: the two below have
    // the source die while it is being resolved, which is where Mocha's and AkiraBox's hosts say
    // a link is gone, before any transfer begins.
    sources: {resolve: resolve ?? (async (entry) => ({url: entry.url}))},
  });
  return {queue, files, dirs, notices, attempts: () => attempts};
}

const release = {id: 'source-1', filename: 'game.pkg', url: 'https://filekeeper.net/file/abc', provider: 'filekeeper.net', format: 'pkg', sizeBytes: 4096};
const alternative = {id: 'source-2', filename: 'game.pkg', url: 'https://archive.org/download/x/game.pkg', provider: 'archive.org', format: 'pkg', sizeBytes: 4096};
const game = {id: 'PPSA28000', title: 'Demo'};

async function settled(queue, id, states, until = 5000) {
  for (const end = Date.now() + until; Date.now() < end;) {
    const job = queue.snapshot().find(item => item.id === id);
    if (states.includes(job?.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error('Queue did not settle: ' + JSON.stringify(queue.snapshot().find(item => item.id === id)));
}

test('a source that answers 404 moves the job to its next equivalent source', async () => {
  const {queue, notices, attempts} = harness({answers: ['gone', 'ok']});
  const id = queue.enqueue(game, release, ROOT, {alternatives: [alternative]});
  const job = await settled(queue, id, ['file-downloaded', 'failed']);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.equal(job.release.provider, 'archive.org', 'the job now runs on the other host');
  assert.equal(job.error, '');
  assert.equal(attempts(), 2, 'the dead source once, then its equivalent');
  assert.equal(job.message, 'downloads.switchedSource', 'the row says what happened');
  assert.ok(notices.includes('downloads.switchedSource'), 'the player is told about the switch');
  assert.equal(job.fallbacks.length, 0, 'the list it walked is spent');
});

test('equivalents that are gone too fail the job after they were all tried', async () => {
  const {queue, attempts} = harness({answers: ['gone']});
  const id = queue.enqueue(game, release, ROOT, {alternatives: [alternative]});
  const job = await settled(queue, id, ['failed']);
  assert.equal(job.state, 'failed');
  assert.match(job.error, /HTTP 404/, 'the last source’s own words stay');
  assert.equal(job.release.provider, 'archive.org', 'it died on the source it switched to');
  assert.equal(job.fallbacks.length, 0, 'every equivalent was tried');
  assert.equal(attempts(), 2, 'the original source, then its equivalent');
});

test('an equivalent whose filename is taken is skipped, not overwritten', async () => {
  const {queue, files, attempts} = harness({answers: ['gone', 'ok']});
  // The alternative points at a file another download already owns on disk: the switch walks past
  // it and, with nothing left, the job fails on its own source.
  files.set(ROOT + '/downloads/files/other.pkg', 'x'.repeat(10));
  const taken = {...alternative, id: 'source-3', filename: 'other.pkg'};
  const id = queue.enqueue(game, release, ROOT, {alternatives: [taken]});
  const job = await settled(queue, id, ['failed']);
  assert.equal(job.state, 'failed');
  assert.equal(job.release.provider, 'filekeeper.net', 'the only equivalent was unusable, so nothing moved');
  assert.equal(job.fallbacks.length, 0, 'it was looked at and passed over');
  assert.equal(attempts(), 1, 'the job was asked once, on its own source');
});

test('a failure that is not a confirmed death never switches the source', async () => {
  const {queue, attempts} = harness({answers: ['reset']});
  const id = queue.enqueue(game, release, ROOT, {alternatives: [alternative]});
  const job = await settled(queue, id, ['failed']);
  assert.equal(job.state, 'failed');
  assert.match(job.error, /connection reset by peer/);
  assert.equal(job.release.provider, 'filekeeper.net', 'the source stayed the player’s choice');
  assert.equal(job.fallbacks.length, 1, 'the alternative was not spent on an unconfirmed failure');
  assert.equal(attempts(), 1, 'it did not retry by itself either');
});

test('a source gone after bytes were written does not switch', async () => {
  const {queue} = harness({answers: ['half-then-gone']});
  const id = queue.enqueue(game, release, ROOT, {alternatives: [alternative]});
  const job = await settled(queue, id, ['failed']);
  assert.equal(job.state, 'failed', 'half a file on disk stays with the source that wrote it');
  assert.equal(job.release.provider, 'filekeeper.net');
  assert.equal(job.fallbacks.length, 1);
});

// Mocha's own API answers HTTP 410 {"error":"Share link is inactive"} for a share the host has let
// go, and its resolver words that "Source unavailable: HTTP 410. Choose another source." before a
// byte is asked for (the answer given to every Mocha share asked on 2026-12-29). That is
// a confirmed death like a transfer's own 404, so the player's switch (2026-12-28) has to run from
// the resolve as well — and nothing above exercised that: every switch there had the host refuse
// during the transfer, never while the source was still being resolved. AkiraBox's resolver says
// the same words on HTTP 404, so this is the path both hosts' dead links take.
const mochaShare = {id: 'source-mocha', filename: 'game.pkg', url: 'https://mocha.my/share/GONE0000', provider: 'mocha.my', format: 'pkg', sizeBytes: 4096};

test('a source the resolver says is gone moves the job to its next equivalent source', async () => {
  const {queue, notices, attempts} = harness({
    answers: ['ok'],
    resolve: async (entry) => {
      if (/mocha\.my/.test(entry.url)) throw new Error('Source unavailable: HTTP 410. Choose another source.');
      return {url: entry.url};
    },
  });
  const id = queue.enqueue(game, mochaShare, ROOT, {alternatives: [alternative]});
  const job = await settled(queue, id, ['file-downloaded', 'failed']);
  assert.equal(job.state, 'file-downloaded', job.error);
  assert.equal(job.release.provider, 'archive.org', 'the job now runs on the other host');
  assert.equal(job.message, 'downloads.switchedSource', 'the row says what happened');
  assert.ok(notices.includes('downloads.switchedSource'), 'the player is told about the switch');
  assert.equal(attempts(), 1, 'the dead source never transferred: its word came while it was resolved');
  assert.equal(job.fallbacks.length, 0, 'the list it walked is spent');
});

test('a source the resolver says is gone with nothing to switch to fails, never at the browser', async () => {
  // The 185 games whose every row is a Mocha share end here: the host says the link is gone, the
  // job says so in the same words, and no browser is opened for a link that is not there.
  const {queue} = harness({
    answers: ['ok'],
    resolve: async () => {
      throw new Error('Source unavailable: HTTP 410. Choose another source.');
    },
  });
  const id = queue.enqueue(game, mochaShare, ROOT, {});
  const job = await settled(queue, id, ['failed', 'awaiting-browser']);
  assert.equal(job.state, 'failed', 'a link the host says is gone is not a check to sit through');
  assert.match(job.error, /HTTP 410/, 'the host’s own words stay on the job');
});
