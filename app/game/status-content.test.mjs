import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

import {CONTENT, DISABLED, contentFor} from './status-content.js';

// The queue and the state line reach React and the PS5 host: the loader stubs them, as the other
// state tests do.
register(new URL('../state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {BUSY, COMPLETE} = await import('../state/download-queue.js');
const {LABELED} = await import('../downloads/labels.js');

// Every state a job can hold (the queue's own lists, which the row and the state line read), plus
// the ones the game page makes up when there is no job or the drive is short. A state missing here
// took the game page down with it: a package the console had installed was shown as "streamed",
// which had no entry, so opening that game closed the store (issue #1).
const STATES = [...new Set([
  ...LABELED,
  ...BUSY,
  ...COMPLETE,
  'idle',
  'coming-soon',
  'unavailable',
  'no-space',
  'stale'
])];

test('every state the download button can show has its own entry', () => {
  for (const state of STATES) {
    const entry = CONTENT[state];
    assert.ok(entry, `CONTENT has no entry for "${state}"`);
    assert.equal(typeof entry.icon, 'string', `icon of "${state}"`);
    assert.equal(typeof entry.text, 'string', `text of "${state}"`);
  }
});

test('a state the queue reaches is drawn even when it is not a label of its own', () => {
  // "streamed" is the one a job restored from disk shows after the console installed the package.
  assert.ok(LABELED.has('streamed'));
  assert.equal(contentFor('streamed'), CONTENT.streamed);
});

test('every disabled state is one the button knows how to draw', () => {
  for (const state of DISABLED) assert.ok(CONTENT[state], `"${state}" is disabled but never drawn`);
});

test('a state with no entry falls back to the plain button', () => {
  const unknown = 'a-state-an-older-build-saved';
  assert.equal(CONTENT[unknown], undefined, 'the state really has no entry');
  assert.equal(contentFor(unknown), CONTENT.idle);
});
