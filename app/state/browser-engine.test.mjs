import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { builtInBrowser, engineStatus } = await import('./browser-engine.js');

// The engine answers for itself: only its own "ready" opens a source's check as a page inside the
// app. Anything else — the player's choice of the PS5's browser, a start that never finished, an
// engine that failed, a host that cannot even answer — leaves the check on the path it always had.
test('a check opens as a page only while the engine says ready', () => {
  const set = (status) => { globalThis.__webBrowserStatus = status; };
  try {
    set({ state: 'ready', detail: '' });
    assert.equal(builtInBrowser(), true, 'ready is the one state that opens a page');
    assert.deepEqual(engineStatus(), { state: 'ready', detail: '' });
    for (const state of ['off', 'guard', 'failed', 'unsupported']) {
      set({ state, detail: 'the step that stopped it' });
      assert.equal(builtInBrowser(), false, state);
      assert.equal(engineStatus().state, state);
    }
    delete globalThis.__webBrowserStatus;
    assert.equal(builtInBrowser(), false, 'a host with no answer at all');
  } finally {
    delete globalThis.__webBrowserStatus;
  }
});

// A status() that throws (a host that answers wrongly) is read as a failed engine, not thrown at
// the queue: the check still opens the PS5's browser.
test('an engine that cannot be asked leaves the check on the console path', () => {
  try {
    globalThis.__webBrowserStatus = new Error('no such host function');
    assert.equal(builtInBrowser(), false);
    assert.equal(engineStatus().state, 'failed');
    assert.equal(engineStatus().detail, 'no such host function');
  } finally {
    delete globalThis.__webBrowserStatus;
  }
});
