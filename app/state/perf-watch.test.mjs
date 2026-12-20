// The stall alarm (state/perf-watch.js): a timer that measures its own lateness tells an
// interface thread starved of CPU from one waiting on the network, whose timers fire on time.
// "The store hangs and the music stops" now leaves a line naming the hold and its length.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {watchPerf} = await import('./perf-watch.js');

test('the alarm names the holds the player feels, and only those', () => {
  const logged = [];
  const timers = [];
  let at = 0;
  const stop = watchPerf({
    now: () => at,
    every: (fn, ms) => { timers.push({fn, ms}); return timers.length; },
    log: (message) => logged.push(message),
  });
  assert.equal(timers.length, 1, 'one watch, and it ticks once a second');
  assert.equal(timers[0].ms, 1000);

  // A timer that fires on time: the network may be busy, the interface is not held.
  at += 1000;
  timers[0].fn();
  assert.deepEqual(logged, []);

  // A hold the player feels: the log names it and its length, as the anchor for the other lines.
  at += 1700;
  timers[0].fn();
  assert.equal(logged.length, 1);
  assert.match(logged[0], /held 700 ms/);

  // A second watch never joins the first one: the clock stays the one that is already running.
  watchPerf({now: () => 0, every: () => { throw new Error('two watches at once'); }, log: () => {}});
  assert.equal(timers.length, 1);

  stop();
});
