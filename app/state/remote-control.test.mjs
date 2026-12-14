import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';

// The queue behind the page (via labels.js) pulls in the native modules; stub them like the
// other state tests do.
register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {createRemoteControl, pageTexts} = await import('./remote-control.js');

// The phone's control loop (feature 4.3), with the server, the queue, the words and the
// clock handed in: what it publishes while the page watches, which of the page's commands
// reach the queue, and what a pasted link becomes.

function fakeRemote() {
  return {
    published: [],
    events: [],
    stopped: 0,
    start() {
      return {url: 'http://192.168.1.9:41234/abc/', token: 'abc'};
    },
    publish(body) {
      this.published.push(body);
    },
    poll() {
      const out = this.events;
      this.events = [];
      return out;
    },
    stop() {
      this.stopped += 1;
    },
  };
}

function fakeQueue(jobs) {
  return {
    jobs,
    calls: [],
    snapshot() {
      return this.jobs.map((job) => ({...job}));
    },
    pause(id) {
      this.calls.push(['pause', id]);
    },
    resume(id) {
      this.calls.push(['resume', id]);
    },
    remove(id) {
      this.calls.push(['remove', id]);
    },
    enqueue(game, release, root, options) {
      this.calls.push(['enqueue', game, release, root, options]);
      return 'made';
    },
  };
}

const TEXTS = {title: 'Phone', pause: 'Pause'};
const job = (over = {}) => ({
  id: 'g1/r1',
  title: 'A Game',
  state: 'downloading',
  written: 2.5e9,
  total: 1e10,
  error: '',
  ...over,
});

function harness(jobs = [job()], over = {}) {
  const remote = over.remote || fakeRemote();
  const queue = over.queue || fakeQueue(jobs);
  const scheduled = [];
  const cleared = [];
  const timers = {
    setInterval(fn, ms) {
      scheduled.push({fn, ms});
      return 7;
    },
    clearInterval(id) {
      cleared.push(id);
    },
  };
  const logs = [];
  const control = createRemoteControl({
    remote,
    queue: () => queue,
    texts: () => TEXTS,
    chosen: over.chosen || (() => null),
    pkgMode: over.pkgMode || (() => 'ask'),
    roots: over.roots || (() => (over.noRoot ? [] : ['/data/ps5-react/PPSA99059/queue'])),
    log: (line) => logs.push(line),
    timers,
    tickMs: 1000,
  });
  return {remote, queue, scheduled, cleared, logs, control};
}

test('remote control serves the page its queue and its words', () => {
  const {remote, scheduled, control} = harness();
  const first = control.start();
  assert.equal(first.on, true);
  assert.equal(first.url, 'http://192.168.1.9:41234/abc/');
  assert.equal(first.status, 'waiting');
  assert.equal(first.error, '');
  assert.equal(scheduled.length, 1, 'one turn loop');
  assert.equal(scheduled[0].ms, 1000);
  assert.equal(remote.published.length, 1, 'published at start');

  const body = JSON.parse(remote.published[0]);
  assert.deepEqual(body.texts, TEXTS);
  assert.equal(body.jobs.length, 1);
  assert.equal(body.jobs[0].title, 'A Game');
  assert.equal(body.jobs[0].progress, 0.25);
  assert.equal(body.jobs[0].running, true);
  assert.equal(body.jobs[0].paused, false);
  assert.equal(body.jobs[0].canRemove, false);
  assert.match(body.jobs[0].detail, / \/ /, 'written / total, in the player\u2019s units');
  assert.equal(typeof body.jobs[0].stateText, 'string');
});

test('remote control follows the page coming and going', () => {
  const {remote, control} = harness();
  control.start();
  const seen = [];
  control.subscribe((snapshot) => seen.push(snapshot.status));

  remote.events.push({type: 'open'});
  control.tick();
  assert.equal(control.snapshot().status, 'connected');

  control.tick();
  remote.events.push({type: 'close'});
  control.tick();
  assert.equal(control.snapshot().status, 'waiting');
  assert.deepEqual(seen, ['waiting', 'connected', 'waiting']);
});

test('remote control republishes only when the state changed', () => {
  const jobs = [job()];
  const {remote, queue, control} = harness(jobs);
  control.start();
  control.tick();
  control.tick();
  assert.equal(remote.published.length, 1, 'unchanged state is not resent');

  jobs[0] = job({written: 5e9});
  control.tick();
  assert.equal(remote.published.length, 2);
  assert.equal(JSON.parse(remote.published[1]).jobs[0].progress, 0.5);
  assert.equal(queue.calls.length, 0);
});

test('remote control carries the page commands to the queue', () => {
  const {remote, queue, control} = harness();
  control.start();
  remote.events.push({type: 'action', body: JSON.stringify({action: 'pause', id: 'g1/r1'})});
  remote.events.push({type: 'action', body: JSON.stringify({action: 'resume', id: 'g1/r1'})});
  remote.events.push({type: 'action', body: JSON.stringify({action: 'remove', id: 'g1/r1'})});
  control.tick();
  assert.deepEqual(queue.calls, [['pause', 'g1/r1'], ['resume', 'g1/r1'], ['remove', 'g1/r1']]);
});

test('remote control ignores commands it does not carry', () => {
  const {remote, queue, logs, control} = harness();
  control.start();
  remote.events.push({type: 'action', body: 'not json'});
  remote.events.push({type: 'action', body: 'null'});
  remote.events.push({type: 'action', body: JSON.stringify({action: 'pause'})});
  remote.events.push({type: 'action', body: JSON.stringify({action: 'format', id: 'x'})});
  remote.events.push({type: 'action', body: 42});
  remote.events.push({type: 'ping'});
  control.tick();
  assert.deepEqual(queue.calls, []);
  assert.deepEqual(logs, [], 'a dropped command is not an error');
});

test('remote control turns a pasted link into a queued download', () => {
  const {remote, queue, control} = harness();
  control.start();
  remote.events.push({
    type: 'action',
    body: JSON.stringify({action: 'add', url: 'http://192.168.1.5/files/My%20Game.pkg?x=1'}),
  });
  control.tick();
  assert.equal(queue.calls.length, 1);
  const [action, game, release, root] = queue.calls[0];
  assert.equal(action, 'enqueue');
  assert.deepEqual(game, {id: 'remote', title: 'My Game.pkg'});
  assert.deepEqual(release, {
    id: 'http://192.168.1.5/files/My%20Game.pkg?x=1',
    url: 'http://192.168.1.5/files/My%20Game.pkg?x=1',
    filename: 'My Game.pkg',
  });
  assert.equal(root, '/data/ps5-react/PPSA99059/queue');
  // "ask" has no answer a phone can give: the queue takes its own default (try the console).
  assert.deepEqual(queue.calls[0][4], {streamMode: undefined});

  const where = (mode) => {
    const run = harness([], {pkgMode: () => mode});
    run.control.start();
    run.remote.events.push({type: 'action', body: JSON.stringify({action: 'add', url: 'http://host/a.pkg'})});
    run.control.tick();
    return run.queue.calls[0][4];
  };
  assert.deepEqual(where('console'), {streamMode: 'console'});
  assert.deepEqual(where('app'), {streamMode: 'here'});
});

test('remote control writes the pasted link to the drive the player picked', () => {
  const add = (over, url) => {
    const {remote, queue, control} = harness([], over);
    control.start();
    remote.events.push({type: 'action', body: JSON.stringify({action: 'add', url})});
    control.tick();
    return queue.calls[0]?.[3];
  };
  const url = 'http://192.168.1.5/My%20Game.pkg';
  assert.equal(add({chosen: () => '/mnt/usb0', roots: () => ['/data', '/mnt/usb0']}, url), '/mnt/usb0');
  // A remembered drive that is not mounted must not be chosen: the first one there is.
  assert.equal(add({chosen: () => '/mnt/usb9', roots: () => ['/data', '/mnt/usb0']}, url), '/data');
});

test('remote control declines links it cannot write', () => {
  const bad = [
    'ftp://example.com/a.pkg',
    'http://example.com/a b.pkg',
    'example.com/a.pkg',
    `http://example.com/${'a'.repeat(2100)}.pkg`,
    '   ',
  ];
  for (const url of bad) {
    const {remote, queue, control} = harness();
    control.start();
    remote.events.push({type: 'action', body: JSON.stringify({action: 'add', url})});
    control.tick();
    assert.deepEqual(queue.calls, [], `refused: ${url.slice(0, 40)}`);
  }
  const noRoot = harness([], {noRoot: true});
  noRoot.control.start();
  noRoot.remote.events.push({type: 'action', body: JSON.stringify({action: 'add', url: 'http://x/a.pkg'})});
  noRoot.control.tick();
  assert.deepEqual(noRoot.queue.calls, [], 'no disk to write to');
});

test('remote control names the file a link carries', () => {
  const nameOf = (url) => {
    const {remote, queue, control} = harness();
    control.start();
    remote.events.push({type: 'action', body: JSON.stringify({action: 'add', url})});
    control.tick();
    return queue.calls[0]?.[2].filename;
  };
  assert.equal(nameOf('http://host/d/game.pkg'), 'game.pkg');
  assert.equal(nameOf('http://host/d/game.pkg?sig=abc'), 'game.pkg');
  assert.equal(nameOf('http://host/d/'), 'd');
  assert.equal(nameOf('http://host/d/%E2%9C%93.pkg'), '\u2713.pkg');
  assert.equal(nameOf('http://host/d/bad%ZZ.pkg'), 'bad%ZZ.pkg');
  assert.equal(nameOf('http://host/d/..'), 'download');
});

test('remote control reports a server that will not start', () => {
  const {scheduled, logs, control} = harness([], {
    remote: {
      start() {
        throw new Error('bind: address in use');
      },
      publish() {},
      poll() {
        return [];
      },
      stop() {},
    },
  });
  const first = control.start();
  assert.equal(first.on, false);
  assert.match(first.error, /address in use/);
  assert.equal(scheduled.length, 0, 'no turn loop without a server');
  assert.equal(logs.length, 1);
  assert.match(logs[0], /start failed/);
  control.tick();
  assert.equal(control.snapshot().on, false);
});

test('remote control stops cleanly and twice is still clean', () => {
  const {remote, cleared, control} = harness();
  control.start();
  const after = control.stop();
  assert.equal(after.on, false);
  assert.equal(after.url, '');
  assert.equal(remote.stopped, 1);
  assert.deepEqual(cleared, [7]);
  assert.equal(control.stop().on, false);
  assert.equal(remote.stopped, 1, 'stopping again does not stop twice');
  control.tick();
  assert.equal(remote.published.length, 1, 'nothing runs after stopping');
});

test('pageTexts hands the page its words', () => {
  const texts = pageTexts();
  for (const key of ['title', 'status', 'send', 'disconnect', 'empty', 'pause', 'resume', 'remove', 'bye']) {
    assert.equal(typeof texts[key], 'string', key);
    assert.ok(texts[key].length > 0, key);
  }
});
