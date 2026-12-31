// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// The pad belongs to the framework: it walks the focus scopes, and the app only says where each
// press should land, by key. A key no element declares leaves focus where it was - a screen a
// player cannot leave; two elements sharing one key send it to the wrong place; a tab L1/R1 stops
// on with no name or no handler is a stop that goes nowhere. The names are checked here, and the
// tab row is walked too, because that walk is the part a player feels and it has so far only ever
// run on a console. No screen handles a key itself: the D-pad is the framework's.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Every .js/.jsx of the app that is not a test, as paths. */
const sources = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (['node_modules', '.deps', '.build', 'data', 'assets'].includes(entry)) continue;
      walk(path);
    } else if (/\.(js|jsx)$/.test(entry) && !entry.endsWith('.test.mjs')) sources.push(path);
  }
})(app);

const lines = (path) => readFileSync(path, 'utf8').split(/\r?\n/);
const rel = (path) => path.slice(app.length + 1);

// Where focus goes: an element naming a key, as focusKey does, or a neighbour it points at
// (nextFocusUp), or the tab row's own names in useSections.js.
const DECLARED = /\b(?:focusKey|\w+Key|\w+Up|\w+Down|\w+Left|\w+Right):\s*"([^"$]+)"/g;
const TAB_KEYS = /^\s*(?:search|discover|catalog|top|homebrew|favorites|downloads|files|compress):\s*"(nav:[a-z]+)",?$/;
// Where the app sends it: focusLater(key) and nav.push(screen, key)/nav.home(screen, key).
const INVOKED = [/focusLater\(\s*"([^"]+)"/g, /(?:push|home)\(\s*\{[^}]*\}\s*,\s*"([^"]+)"/g];

test('no screen handles a key itself: the pad stays with the framework', () => {
  const bad = [];
  for (const path of sources) {
    for (const [index, line] of lines(path).entries()) {
      if (/\bonKey(?:Down|Up|Press)\b/.test(line)) bad.push(`${rel(path)}:${index + 1}  ${line.trim().slice(0, 90)}`);
    }
  }
  assert.deepEqual(bad, [],
    'the focus manager reads the pad and calls onFocus; a handler here would run alongside it and win some presses');
});

test('every key the app moves focus to is one an element declares', () => {
  const declared = new Set();
  const invoked = new Map();
  for (const path of sources) {
    for (const [index, line] of lines(path).entries()) {
      for (const match of line.matchAll(DECLARED)) declared.add(match[1]);
      if (TAB_KEYS.test(line)) declared.add(line.match(TAB_KEYS)[1]);
      for (const pattern of INVOKED) {
        for (const match of line.matchAll(pattern)) {
          if (!invoked.has(match[1])) invoked.set(match[1], []);
          invoked.get(match[1]).push(`${rel(path)}:${index + 1}`);
        }
      }
    }
  }
  const nowhere = [...invoked].filter(([key]) => !declared.has(key));
  assert.deepEqual(nowhere.map(([key, where]) => `${key} <- ${where.join(', ')}`), [],
    'focusLater or push names a key no element answers to: focus would stay where it was');
});

test('two elements of one screen never share a focus key', () => {
  const bad = [];
  for (const path of sources) {
    const seen = new Set();
    for (const [index, line] of lines(path).entries()) {
      for (const match of line.matchAll(/\bfocusKey:\s*"([^"$]+)"/g)) {
        if (seen.has(match[1])) bad.push(`${rel(path)}:${index + 1}  ${match[1]}`);
        seen.add(match[1]);
      }
    }
  }
  assert.deepEqual(bad, [],
    'one key, one element: the scope remembers where focus was by key and would restore it onto the other one');
});

// The tab row and its names, as useSections.js declares them.
const sections = readFileSync(join(app, 'ui/useSections.js'), 'utf8');
const TABS = (sections.match(/var TABS = \[([^\]]+)\]/)?.[1] ?? '')
  .split(',').map((entry) => entry.trim().replace(/["']/g, '')).filter(Boolean);
const KEYS = [...sections.matchAll(/^\s*([a-z]+):\s*"(nav:[a-z]+)",?$/gm)].map((match) => [match[1], match[2]]);
const HANDLERS = (sections.match(/const \[on\] = \(0, useState\)\(\(\) => \(\{([\s\S]*?)\}\)\);/)?.[1] ?? '')
  .split('\n').map((line) => line.match(/^\s*([a-z]+):/)?.[1]).filter(Boolean);

test('every tab L1/R1 stops on has a name to focus and a way to open it', () => {
  assert.ok(TABS.length > 1 && KEYS.length > 1 && HANDLERS.length > 1,
    'the tab row, its keys and its handlers are read from useSections.js; if one of them is written differently this says so');
  const named = new Set(KEYS.map(([tab]) => tab));
  const handled = new Set(HANDLERS);
  // step() returns before the handler when the walk lands on Browse, so that tab needs no handler.
  const withoutName = TABS.filter((tab) => !named.has(tab));
  const withoutHandler = TABS.filter((tab) => tab !== 'catalog' && !handled.has(tab));
  assert.deepEqual(withoutName, [], 'keyOf and step name a tab KEYS2 has no key for: focus would go nowhere');
  assert.deepEqual(withoutHandler, [], 'step calls on[tab]() for this tab and there is no such handler');
  const values = KEYS.map(([, key]) => key);
  assert.equal(new Set(values).size, values.length, 'two tabs under one key: L1/R1 would focus the wrong item');
});

// The walk itself, taken from the source like game-detection.test.mjs takes findGame: step is a
// closure of useSections, so its own variables are the parameters it is rebuilt with here.
const START = sections.indexOf('const step = (forward) => {');
const END = sections.indexOf('    return {', START);
const step = (state) => {
  assert.ok(START !== -1 && END > START, 'the tab walk lives in useSections; it moved, so this slice has to follow it');
  const build = new Function('TABS', 'KEYS2', 'onBrowse', 'top', 'underneath', 'section', 'setStopped', 'nav', 'store', 'on',
    `${sections.slice(START, END)}\nreturn step;`);
  const calls = [];
  const nav = { focusLater: (key) => calls.push(['focusLater', key]), home: () => calls.push(['home']) };
  const store = { setQuery: (query) => calls.push(['setQuery', query]) };
  const on = {};
  // No catalog handler on purpose: step must return before reaching one, as it does on the console.
  for (const tab of TABS) if (tab !== 'catalog') on[tab] = () => calls.push(['on', tab]);
  const run = build(TABS, Object.fromEntries(KEYS), state.onBrowse ?? false, { name: state.top ?? 'game' },
    state.underneath ?? 'discover', state.section ?? null, (stopped) => calls.push(['setStopped', stopped]),
    nav, store, on);
  return { run, calls };
};

test('L1/R1 walks the tab row and wraps around at both ends', () => {
  const forward = step({ underneath: 'homebrew', section: 'homebrew' });
  forward.run(true); // Homebrew -> Favorites
  assert.deepEqual(forward.calls, [['setStopped', false], ['on', 'favorites']],
    'forward from Homebrew lands on Favorites');

  const backward = step({ underneath: 'discover', section: 'discover' });
  backward.run(false); // Discover -> Search
  assert.deepEqual(backward.calls, [['setStopped', false], ['on', 'search']],
    'backward from Discover lands on Search');

  const offTheEnd = step({ underneath: 'compress', section: 'compress' });
  offTheEnd.run(true); // Compress -> Search, past the end
  assert.deepEqual(offTheEnd.calls, [['setStopped', false], ['on', 'search']],
    'forward past Compress wraps to Search');

  const offTheStart = step({ top: 'search', underneath: 'compress', section: 'search' });
  offTheStart.run(false); // Search -> Compress, past the start
  assert.deepEqual(offTheStart.calls, [['setStopped', false], ['setQuery', ''], ['home'], ['on', 'compress']],
    'backward from Search wraps to Compress');
});

test('landing on Browse stops the walk and moves focus to its item', () => {
  const ontoBrowse = step({ underneath: 'discover', section: 'discover' });
  ontoBrowse.run(true); // Discover -> Browse
  assert.deepEqual(ontoBrowse.calls, [['setStopped', true], ['focusLater', 'nav:browse']],
    'the walk stops on Browse and hands focus to its item; no handler runs, the page stays where it was');

  const leavingBrowse = step({ onBrowse: true, underneath: 'discover', section: 'discover' });
  leavingBrowse.run(true); // Browse -> Top charts, the walk no longer stopped
  assert.deepEqual(leavingBrowse.calls, [['setStopped', false], ['on', 'top']],
    'from the Browse item L1/R1 moves on to the next tab');
});

test('landing on a screen clears the search and opens the page', () => {
  const ontoFiles = step({ underneath: 'downloads', section: 'downloads' });
  ontoFiles.run(true); // Downloads -> Files
  assert.deepEqual(ontoFiles.calls, [['setStopped', false], ['setQuery', ''], ['home'], ['on', 'files']],
    'a screen takes the query with it, or the old search would filter the new page');

  const ontoTop = step({ underneath: 'downloads', section: 'downloads' });
  ontoTop.run(false); // Downloads -> Favorites
  assert.deepEqual(ontoTop.calls, [['setStopped', false], ['on', 'favorites']],
    'a library tab keeps the query: the page behind it is the one being filtered');
});

test('from the search screen the walk starts at Search, wherever the page is', () => {
  const searching = step({ top: 'search', underneath: 'compress', section: 'search' });
  searching.run(true);
  assert.deepEqual(searching.calls, [['setStopped', false], ['on', 'discover']],
    'Search is the anchor while the search screen is open, not the section underneath it');
});
