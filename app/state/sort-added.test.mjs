import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import fs from 'node:fs';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const { NO_FILTERS, addedAt, filterGames, sortGames, sortLabel } = await import('./catalog.js');
const { configure } = await import('../i18n/core.js');

// The library's "Recently added" order (state/catalog.js SORTS "added", browse/AddedRail.jsx):
// newest import date first, the same day settled by release date, games the importers never dated
// last, so the rail and the sort menu's entry always agree on what "recent" means.
test('added sorts newest import first and undated games last', () => {
  const all = filterGames({ filters: NO_FILTERS, query: '', wishlist: [] });
  const dated = all.filter((game) => addedAt(game));
  assert.ok(dated.length > 100, `${dated.length} juegos con fecha added`);
  const sorted = sortGames(all, 'added');
  const dates = sorted.map(addedAt);
  // Dates never increase as the list walks on.
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(dates[i - 1] >= dates[i], `${dates[i - 1]} antes que ${dates[i]} en ${i}`);
  }
  // A tie on the import date falls back to the release date, newest first.
  for (let i = 1; i < sorted.length; i++) {
    if (dates[i - 1] !== dates[i]) continue;
    assert.ok(sorted[i - 1].releaseDate >= sorted[i].releaseDate, `releaseDate ${sorted[i - 1].releaseDate} antes que ${sorted[i].releaseDate}`);
  }
  // Everything with a date comes before everything without one.
  const firstUndated = dates.findIndex((date) => date === '');
  assert.notEqual(firstUndated, -1, 'hay juegos sin fecha (los antiguos)');
  assert.ok(dates.slice(0, firstUndated).every(Boolean), 'las fechas cubren el principio de la lista');
  assert.ok(firstUndated >= dated.length, `${firstUndated} >= ${dated.length}`);
});

// The sort menu and the rail title read sort.added through sortLabel (state/catalog.js): every
// language carries the words, so the entry never falls back to English on a non-English console.
test('every language carries the recently-added sort label', () => {
  const dir = new URL('../i18n/locales/', import.meta.url);
  const locales = fs.readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
  for (const file of locales) {
    const catalog = JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8'));
    assert.equal(typeof catalog['sort.added'], 'string', `${file} falta sort.added`);
    assert.ok(catalog['sort.added'].length > 0, `${file} sort.added vacía`);
  }
  const english = JSON.parse(fs.readFileSync(new URL('en.json', dir), 'utf8'));
  configure(() => english, english);
  assert.equal(sortLabel('added'), 'Recently added');
});
