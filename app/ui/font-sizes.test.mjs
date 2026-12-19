// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// The engine registers 16 font sizes and ignores the rest, and the baker can only fold a size it can
// read at build time. A size arriving through a prop was never baked (the keyboard's labels snapped
// to a neighbouring size) and a 17th size was baked and then dropped (the update dialog's version
// number drew at 54 instead of 66). This holds the line on both.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const sources = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (['node_modules', '.deps', '.build', 'data', 'assets'].includes(entry)) continue;
      walk(path);
    } else if (/\.(js|jsx)$/.test(entry)) {
      sources.push(path);
    }
  }
})(app);

// fontSize must always be a literal, so the baker sees the size it has to bake.
const LITERAL = /\bfontSize:\s*(\d+)\b/g;
const UNTRACEABLE = /\bfontSize:\s*([A-Za-z_$][\w$.]*)\b/;

test('every fontSize is a literal the font baker can fold', () => {
  const bad = [];
  for (const path of sources) {
    const text = readFileSync(path, 'utf8');
    for (const [index, line] of text.split('\n').entries()) {
      if (UNTRACEABLE.test(line) && !LITERAL.test(line)) {
        bad.push(`${path.slice(app.length + 1)}:${index + 1}  ${line.trim().slice(0, 90)}`);
        LITERAL.lastIndex = 0;
      }
      LITERAL.lastIndex = 0;
    }
  }
  assert.deepEqual(bad, [],
    'a font size the baker cannot read is never baked and the text snaps to a neighbouring size');
});

test('the app stays within the 16 font sizes the engine registers', () => {
  const used = new Set();
  for (const path of sources) {
    const text = readFileSync(path, 'utf8');
    for (const match of text.matchAll(LITERAL)) used.add(Number(match[1]));
    LITERAL.lastIndex = 0;
  }
  const sizes = [...used].sort((a, b) => a - b);
  assert.ok(sizes.length <= 16,
    `the engine registers 16 sizes and ignores the rest; the app uses ${sizes.length}: ${sizes.join(', ')}`);
});

test('the set of sizes is the one that was decided on', () => {
  // Being under 16 is not enough: swapping a size keeps the count and silently moves what the
  // screens draw at. 54 is the version number in the update dialog and the store's own logo, 27 is
  // the keyboard's small keys; both were wrong for a while because of a swap like this. Changing a
  // size is a decision, so it is made here rather than by accident (2026-12-18).
  const DECIDED = [16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27, 30, 34, 36, 40, 54];
  const used = new Set();
  for (const path of sources) {
    const text = readFileSync(path, 'utf8');
    for (const match of text.matchAll(LITERAL)) used.add(Number(match[1]));
    LITERAL.lastIndex = 0;
  }
  const sizes = [...used].sort((a, b) => a - b);
  assert.deepEqual(sizes, DECIDED,
    'a size added or taken away changes what every screen draws at; say so here when it is meant to');
});
