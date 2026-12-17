import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { statsOf } from './list-stats.js';
import { configure } from '../i18n/core.js';

// The app wires i18n in app/i18n/index.js: the packaged English catalog as the source, every other
// language read from disk. Node can't import the JSON statically (the bundler adds the attribute),
// so the same wiring is done here by hand.
const localesDir = new URL('../i18n/locales/', import.meta.url);
const english = JSON.parse(fs.readFileSync(new URL('en.json', localesDir), 'utf8'));
configure((code) => JSON.parse(fs.readFileSync(new URL(`${code}.json`, localesDir), 'utf8')), english);

// Browse's list view (L3) puts one stats line under each title: platform, region and size, the
// same numbers a card spreads over its caption. A game the catalog recorded less of simply shows
// fewer stats, never "undefined".
test('statsOf devuelve platform, region y size como una linea', () => {
  assert.deepEqual(statsOf({ platform: 'ps5', region: 'USA', sizeGb: 41.2 }), ['PS5', 'USA', '41.2 GB']);
  assert.deepEqual(statsOf({ platform: 'ps4', region: 'EUR', sizeGb: 0.4 }), ['PS4', 'EUR', '400 MB']);
  assert.deepEqual(statsOf({ platform: 'ps5' }), ['PS5']);
  assert.deepEqual(statsOf({ platform: 'ps4', sizeGb: 18 }), ['PS4', '18 GB']);
  assert.equal(statsOf({ platform: 'ps5', region: 'JPN', sizeGb: 41.2 }).join(' \u00B7 '), 'PS5 \u00B7 JPN \u00B7 41.2 GB');
});

// The facet's own region (state/catalog.js regionOf) is what the row shows when the catalog
// passes it: a twin edition's region is what the region filter counts the game in, so it is what
// the row names too. Without one — a plain game object — the game's own field is the line's.
test('statsOf muestra la region que pasa el catalogo, y si no, la propia', () => {
  assert.deepEqual(statsOf({ platform: 'ps5', region: 'EUR' }, 'USA'), ['PS5', 'USA']);
  assert.deepEqual(statsOf({ platform: 'ps5' }, 'USA'), ['PS5', 'USA']);
  assert.deepEqual(statsOf({ platform: 'ps5', region: 'EUR' }, ''), ['PS5'],
    'a group the filter counts as unknown shows no region, as the facet counts it');
});

// The hint bar's L3 label names the view it switches to (browse/PageHints.jsx, ui/Legend.jsx):
// every language carries both words, so the bar never falls back to English mid-sentence.
test('every language carries the view-toggle hints', () => {
  const dir = new URL('../i18n/locales/', import.meta.url);
  const locales = fs.readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['hints.grid', 'hints.list']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
    }
  }
});
