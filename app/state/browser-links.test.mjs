import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

// browser-links pulls the queue's own dependencies: the loader stubs them, as the state tests do.
register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {eventLinks, matchingLink} = await import('./browser-links.js');

// The bridge may deliver a page or download event without its link list (native/ps5/web_browser.cpp):
// destructuring or spreading that undefined list threw inside the event callback, and a throw there
// reached the frame callback that closed the app. An event with no usable list is no links — the
// page is shown and nothing is offered, never a throw.
test('an event without a link list carries none instead of throwing', () => {
  assert.deepEqual(eventLinks({type: 'page'}), []);
  assert.deepEqual(eventLinks({type: 'download', links: undefined}), []);
  assert.deepEqual(eventLinks({type: 'page', links: 'not-an-array'}), []);
  assert.deepEqual(eventLinks(null), []);
  assert.deepEqual(eventLinks({type: 'page', links: ['https://host/file.pkg']}), ['https://host/file.pkg']);
});

// FileKeeper and Datanodes serve the file under the same 12-character route their page sits on.
// The route alone is the page; the file under it is the file — while the page rule also claimed
// the file, the capture refused every link of both hosts and waited until it expired (issue #6).
test('a file under the host route is the file, not the page', () => {
  assert.equal(
    matchingLink('https://filekeeper.net/z5ujep5224w3/[SPSX]-Call.of.Duty.Ghosts-CUSA00018-USA-Game-(5.05+)-PS4.pkg', 'CUSA00018'),
    true,
    'FileKeeper serves the file at /<code>/<name>.pkg'
  );
  assert.equal(
    matchingLink('https://datanodes.to/aohzuk62um2s/[DLPSGAME.COM]-CUSA01458.rar', 'CUSA01458'),
    true,
    'Datanodes serves the file at /<code>/<name>.rar'
  );
});

test('the bare route is the host page and never the file', () => {
  assert.equal(matchingLink('https://filekeeper.net/z5ujep5224w3', 'CUSA00018'), false);
  assert.equal(matchingLink('https://filekeeper.net/z5ujep5224w3/', 'CUSA00018'), false);
  assert.equal(matchingLink('https://filekeeper.net/z5ujep5224w3?x=1', 'CUSA00018'), false);
  assert.equal(matchingLink('https://datanodes.to/l1tu8gsybqas', 'CUSA01458'), false);
  assert.equal(matchingLink('https://datavaults.co/0zjep07pfoyg', 'PPSA01285'), false);
});

test('a route too short or too long to be one of their codes is no file', () => {
  assert.equal(matchingLink('https://filekeeper.net/short', 'CUSA00018'), false);
  assert.equal(matchingLink('https://filekeeper.net/z5ujep5224w333/not-a-code', 'CUSA00018'), false);
});

test('the pages of the other hosts are still never the file', () => {
  assert.equal(matchingLink('https://vikingfile.com/f/JbQIQC9EMm', 'PPSA38500'), false, "Vikingfile's own /f/ page");
  assert.equal(matchingLink('https://vik1ngf1le.online/f/JbQIQC9EMm', 'PPSA38500'), false, 'its third mirror serves pages too');
  assert.equal(matchingLink('https://mediafire.com/file/abc123/game.pkg', 'CUSA00018'), false, 'Mediafire is a page until it is captured');
  assert.equal(matchingLink('https://akirabox.com/file/abc123/game.pkg', 'CUSA00018'), false);
});

test('a file on a known host carries this game to be accepted', () => {
  assert.equal(matchingLink('https://filekeeper.net/z5ujep5224w3/Some.Other.Game-CUSA99999.pkg', 'CUSA00018'), true, 'the host serves files');
  assert.equal(matchingLink('https://vik1ngf1le.online/d/Ab01234567/Some.Other.Game.rar', 'PPSA01285'), true, "Vikingfile's third mirror serves files too");
  assert.equal(matchingLink('https://example.com/z5ujep5224w3/game.pkg', 'CUSA00018'), false, 'an unknown host is no evidence');
});
