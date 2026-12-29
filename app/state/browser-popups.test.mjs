import assert from 'node:assert/strict';
import test from 'node:test';

import { createPopupLog, popupDecision } from './browser-popups.js';

// A popup naming the game's own file is the download the click was after: taken like a download
// event, never opened.
test('a popup that is the file itself is taken as the link', () => {
  const file = 'https://dl.datanodes.to/dl/PPSA12345/game.pkg';
  assert.deepEqual(popupDecision(file, { anchor: 'PPSA12345' }), { action: 'capture', url: file });
  const opaque = 'https://a-18.1fichier.com/AbCdEfGhIj';
  assert.equal(popupDecision(opaque, {}).action, 'capture');
});

// A window on the page's own origin is that site asking to show itself: followed in the page that
// is already open, so one page stays open and nothing new appears.
test('a popup of the page itself is followed here', () => {
  const decision = popupDecision('https://host.example/next-step', { current: 'https://host.example/landing' });
  assert.deepEqual(decision, { action: 'navigate', url: 'https://host.example/next-step' });
  const other = popupDecision('https://www.host.example/next', { current: 'https://host.example/now' });
  assert.equal(other.action, 'block', 'a different host is not the page itself');
});

// Anything else is blocked: an advertisement never gets a window, and the address is kept so the
// screen can offer it by hand.
test('a popup on another origin is blocked with its address', () => {
  const ad = 'https://ads.example.net/push?x=1';
  assert.deepEqual(popupDecision(ad, { current: 'https://host.example/landing' }), { action: 'block', url: ad });
});

// An address no web page can open, or a page to compare against that cannot be read, opens
// nothing: the safe reading of a popup is the one that opens nothing.
test('an unreadable popup or an unknown page opens nothing', () => {
  assert.deepEqual(popupDecision('javascript:alert(1)', { current: 'https://host.example/' }), { action: 'block', url: '' });
  assert.deepEqual(popupDecision('data:text/html,<script>', { current: 'https://host.example/' }), { action: 'block', url: '' });
  const held = popupDecision('https://ads.example.net/x', { current: '' });
  assert.equal(held.action, 'block');
  assert.equal(held.url, 'https://ads.example.net/x', 'the address is still kept to offer');
});

// A file link without a page to compare against is still the file: the capture rules need no
// origin, so the download is taken even where the current page cannot be read.
test('the file is taken even when the page cannot be read', () => {
  const file = 'https://files.rootz.so/abc123/game.pkg';
  assert.equal(popupDecision(file, { current: '' }).action, 'capture');
});

// The blocked list of one page session: newest first, each address once, bounded so an ad loop
// cannot grow it without end, and clearable when the page closes.
test('the blocked list stays newest first, once each and bounded', () => {
  const log = createPopupLog(3);
  log.record('https://ads.example.net/a');
  log.record('https://ads.example.net/b');
  log.record('https://ads.example.net/c');
  assert.deepEqual(log.urls(), ['https://ads.example.net/c', 'https://ads.example.net/b', 'https://ads.example.net/a']);
  log.record('https://ads.example.net/b');
  assert.deepEqual(log.urls(), ['https://ads.example.net/b', 'https://ads.example.net/c', 'https://ads.example.net/a'], 'an address already listed moves to the front, not twice');
  log.record('https://ads.example.net/d');
  assert.deepEqual(log.urls(), ['https://ads.example.net/d', 'https://ads.example.net/b', 'https://ads.example.net/c'], 'the oldest falls off');
  log.record('');
  log.record(undefined);
  assert.equal(log.urls().length, 3, 'nothing unreadable is recorded');
  log.clear();
  assert.deepEqual(log.urls(), []);
});

test('the default list holds eight addresses', () => {
  const log = createPopupLog();
  for (let i = 0; i < 12; i++) log.record(`https://ads.example.net/${i}`);
  assert.equal(log.urls().length, 8);
  assert.equal(log.urls()[0], 'https://ads.example.net/11');
});
