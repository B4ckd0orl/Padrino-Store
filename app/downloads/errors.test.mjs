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

// A share the host has let go is said in words: Mocha's own API answered HTTP 410 with
// {"error":"Share link is inactive"} to every share in the catalog (asked 2026-12-29), so the row
// reads as a dead link and not as a check the player could sit through.
test('a share the host has let go reads as a link that no longer works', () => {
  const {title, action} = explainError('Source unavailable: HTTP 410. Choose another source.');
  assert.equal(title, 'errors.linkGone', 'the status the host actually answers with');
  assert.equal(action, 'errors.action.otherSource');
  // The capture's own sentence for the same status (Fase 9), read the same way.
  assert.equal(explainError('Captured link answered HTTP 404. Choose another source.').title, 'errors.linkGone');
  const words = explainError('Source unavailable: this share link no longer works. Choose another source.');
  assert.equal(words.title, 'errors.linkGone', 'the same answer in words');
  assert.equal(words.action, 'errors.action.otherSource');
  // The queue's task prefix before the same wording is read past.
  const {title: prefixed} = explainError('sources.resolve /share/GONE0000: Source unavailable: this share link no longer works. Choose another source.');
  assert.equal(prefixed, 'errors.linkGone');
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
  assert.equal(action, 'errors.action.busyWait');
});

// The network never starting because the console refused its filesystem is not the player's
// internet: it is sent to the loader/HEN instead of at their connection.
test('a console that granted no filesystem access says so, not "check your internet"', () => {
  const {title, action} = explainError('Http.request https://raw.githubusercontent.com/x: native networking requires successful console filesystem elevation');
  assert.equal(title, 'errors.noConsoleAccess');
  assert.equal(action, 'errors.action.noConsoleAccess');
  const stopped = explainError('Http.request https://x/y: networking is not initialized');
  assert.equal(stopped.title, 'errors.noConsoleAccess');
  // A real network failure still reads as a connection problem.
  assert.equal(explainError('Http.request https://x/y: Could not resolve host').title, 'errors.noConnection');
});

// A folder the console refuses to write is a permissions problem, not a disk or network one.
test('a data folder the console refuses to write says so and how to fix it', () => {
  const {title, action} = explainError('Http.request https://x/y: Permission denied');
  assert.equal(title, 'errors.dataNotWritable');
  assert.equal(action, 'errors.action.dataFix');
  assert.equal(explainError('downloads.enqueue /data/z: EACCES').title, 'errors.dataNotWritable');
  assert.equal(explainError('Read-only file system').title, 'errors.dataNotWritable');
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
