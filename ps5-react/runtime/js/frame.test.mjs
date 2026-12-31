// A frame callback that throws must not reach ps5_react_frame (native/shared/host_api.cpp):
// there the exception ends the loop and the host quits the app — the shutdown every v1.90 crash
// report ends in. These tests pin the guard that keeps the failure inside the runtime: the frame
// returns, the other callbacks still run, and the message lands in the log sink.
import test from 'node:test';
import assert from 'node:assert/strict';
import {onFrame, onFrameUnbatched, setFrameBatcher} from './frame.js';

function captureLogs(run) {
  const lines = [];
  const original = console.error;
  console.error = (line) => lines.push(String(line));
  try {
    run();
  } finally {
    console.error = original;
  }
  return lines;
}

test('a throwing callback does not stop the frame or the callbacks after it', () => {
  const ran = [];
  const offFail = onFrame(() => {
    throw new Error('boom: the frame keeps going');
  });
  const offAfter = onFrame(() => ran.push('after'));
  const offUnbatched = onFrameUnbatched(() => ran.push('unbatched'));
  try {
    const lines = captureLogs(() => assert.doesNotThrow(() => globalThis.__ps5ReactFrame(16)));
    assert.deepEqual(ran, ['after', 'unbatched'], 'the callbacks behind the failure still ran');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /\[frame\] frame callback failed \(1\/3\): boom: the frame keeps going/);
  } finally {
    offFail();
    offAfter();
    offUnbatched();
  }
});

test('a failure inside the batch flush itself is caught too', () => {
  // React's unstable_batchedUpdates runs the callbacks and then flushes the render work they
  // queued: an error from a screen with no boundary above it surfaces in that flush, outside
  // any single callback, so the batch call itself is wrapped as well.
  const ran = [];
  const off = onFrame(() => ran.push('callback'));
  setFrameBatcher((run) => {
    run();
    throw new Error('flush: React could not commit the frame');
  });
  try {
    const lines = captureLogs(() => assert.doesNotThrow(() => globalThis.__ps5ReactFrame(16)));
    assert.deepEqual(ran, ['callback'], 'the callbacks ran before the flush failed');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /\[frame\] frame callback failed \(1\/3\): flush: React could not commit the frame/);
  } finally {
    off();
    setFrameBatcher((run) => run());
  }
});

test('the same failure is printed three times, then stays quiet', () => {
  const off = onFrame(() => {
    throw new Error('repeat: same message every frame');
  });
  try {
    const lines = captureLogs(() => {
      for (let frame = 0; frame < 10; frame += 1) assert.doesNotThrow(() => globalThis.__ps5ReactFrame(16));
    });
    assert.equal(lines.length, 3, `se imprimieron ${lines.length} líneas, no 3`);
    assert.match(lines[2], /\(3\/3\)/);
  } finally {
    off();
  }
});
