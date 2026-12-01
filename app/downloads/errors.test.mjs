import assert from 'node:assert/strict';
import test from 'node:test';

import {explainError} from './errors.js';

// The engine words the page hiding a file as a browser check; the row has to say what the link really
// is, named before that wording matches (issue #1).
test('a link that answered with a page is named for what it is', () => {
  const {title, action} = explainError('This link opens a web page, not the file. Choose another source.');
  assert.equal(title, 'errors.linkIsPage');
  assert.equal(action, 'errors.action.otherSource');
});

test('the engine\'s own wording of the same page still reads as a browser check', () => {
  const {title} = explainError('provider returned a web page; browser verification required');
  assert.equal(title, 'errors.needsBrowser');
});

// ShadowMount's HTTP statuses are only statuses: "no such file or directory" says nothing about
// what to do, so 404/410 read as what to check instead, and a busy answer as the wait it is
// (issues #12 and #15: the raw line was shown on the downloads and files screens).
test('ShadowMount\'s 404 says what to check instead of the status alone', () => {
  const {title, action} = explainError('ShadowMount HTTP 404: no such file or directory.');
  assert.equal(title, 'errors.shadowMount404');
  assert.equal(action, 'errors.action.shadowMountCheck');
  // The queue prefixes its own task before the message; the prefix is read past.
  const {title: prefixed} = explainError('games.unregister /data/gta6: ShadowMount HTTP 404: no such file or directory.');
  assert.equal(prefixed, 'errors.shadowMount404');
});

test('ShadowMount asking again on a busy answer reads as a wait', () => {
  const {title, action} = explainError('ShadowMount HTTP 429: too many requests.');
  assert.equal(title, 'errors.serverBusy');
  assert.equal(action, 'errors.action.retryLater');
});

test('a ShadowMount with no rescan route says so and points at its scan', () => {
  const {title, action} = explainError('This ShadowMount version has no rescan API. Use its automatic scan.');
  assert.equal(title, 'errors.shadowMountNoRescan');
  assert.equal(action, 'errors.action.shadowMountScan');
});

// Any other ShadowMount wording carries its own advice and is shown as written.
test('ShadowMount\'s own advice is shown as it is written', () => {
  const {title, action} = explainError('ShadowMount could not read the game\'s files.');
  assert.equal(title, 'ShadowMount could not read the game\'s files.');
  assert.equal(action, '');
});
