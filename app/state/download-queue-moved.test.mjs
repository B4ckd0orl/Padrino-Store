import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createDownloadQueue} = await import('./download-queue.js');

// On 14.23 the queue lived in the app data while the console refused /data; with filesystem access back
// it moves to stateDir, and the failed download the player wants to retry has to come along.
const STATE = '/data/ps5-react/PPSA99059/queue';
const APP_DATA = '/download0/padrino-store/downloads.json';
const queueOf = title => JSON.stringify({version: 1, jobs: [{
  id: title, root: '/data', state: 'failed', error: 'inspect destination: Operation not permitted',
  release: {id: title, title, filename: title + '.pkg'}, artifact: {destination: `/data/downloads/packages/${title}.pkg`},
}]});

function boot(files, {writable}) {
  const fs = {
    exists: path => files.has(path),
    stat: path => files.has(path) ? {isFile: true, size: 1, modified: files.get(path).modified} : null,
    diskUsage: () => ({total: 1e12, free: 1e12}),
    mkdir() {},
    writeFile(path, data) {
      if (!writable && path.startsWith('/data/')) throw new Error(`fs.writeFile ${path}: Permission denied`);
      files.set(path, {data, modified: Date.now()});
    },
    readFile: path => files.get(path)?.data ?? '',
    rename(from, to) { files.set(to, files.get(from)); files.delete(from); },
    readDir: () => [],
    remove: path => { files.delete(path); },
    removeAsync: async path => { files.delete(path); },
  };
  return createDownloadQueue({
    fs, downloads: {}, formats: {}, dataDir: '/download0', stateDir: STATE, platform: 'desktop',
    notifications: {show() {}}, power: {keepAwake() {}}, sources: {},
  }).snapshot().map(job => job.release.title);
}

test('the queue kept in the app data is read once the state folder can be written', () => {
  const files = new Map([[APP_DATA, {data: queueOf('kept in the app data'), modified: 1}]]);
  assert.deepEqual(boot(files, {writable: false}), ['kept in the app data']);
  assert.deepEqual(boot(files, {writable: true}), ['kept in the app data']);
});

test('the newer of the two queues wins', () => {
  const files = new Map([
    [APP_DATA, {data: queueOf('old'), modified: 1}],
    [`${STATE}/downloads.json`, {data: queueOf('new'), modified: 2}],
  ]);
  assert.deepEqual(boot(files, {writable: true}), ['new']);
});
