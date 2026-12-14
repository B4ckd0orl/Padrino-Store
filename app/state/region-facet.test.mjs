import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const { FACETS, NO_FILTERS, activeCount, facetLabel, facetSummary, facetTitle, filterGames } = await import('./catalog.js');
const { configure, t } = await import('../i18n/core.js');
const fs = await import('node:fs');

// The app wires i18n in app/i18n/index.js: the packaged English catalog as the source, every other
// language read from disk. Node can't import the JSON statically (the bundler adds the attribute),
// so the same wiring is done here by hand.
const localesDir = new URL('../i18n/locales/', import.meta.url);
const english = JSON.parse(fs.readFileSync(new URL('en.json', localesDir), 'utf8'));
configure((code) => JSON.parse(fs.readFileSync(new URL(`${code}.json`, localesDir), 'utf8')), english);

test('la facet region existe, es OR y va antes de format', () => {
  const keys = FACETS.map((facet) => facet.key);
  assert.equal(keys.includes('region'), true);
  assert.equal(keys.indexOf('region') < keys.indexOf('format'), true, 'format sigue siendo la última');
  assert.equal(keys.indexOf('region') > keys.indexOf('size'), true, 'va tras size');
  assert.equal(FACETS.find((facet) => facet.key === 'region').any, true);
});

test('sus opciones y etiquetas resuelven en los 28 idiomas', () => {
  const facet = FACETS.find((item) => item.key === 'region');
  const values = facet.options.map((option) => option.value);
  assert.deepEqual(values, ['EUR', 'USA', 'JPN', 'ASIA', 'HK', 'KOR', 'unknown']);

  // In English (the packaged source): the title and every option are real words, never the raw key.
  assert.equal(facetTitle('region'), 'Region');
  assert.equal(t('filters.facet.region'), 'Region');
  for (const value of values) {
    const label = facetLabel('region', value);
    assert.notEqual(label, `filters.region.${value}`, `${value} no resuelve`);
  }
  assert.equal(facetLabel('region', 'unknown'), 'Unknown');
  assert.equal(facetLabel('region', 'USA'), 'USA', 'los códigos se quedan como están');

  // Every locale file carries both keys, so no language falls back mid-sentence.
  const dir = new URL('../i18n/locales/', import.meta.url);
  const locales = fs.readdirSync(dir).filter((file) => file.endsWith('.json'));
  for (const file of locales) {
    const catalog = JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8'));
    for (const key of ['filters.facet.region', 'filters.region.unknown']) {
      assert.equal(typeof catalog[key], 'string', `${file} falta ${key}`);
      assert.ok(catalog[key].length > 0, `${file} ${key} vacía`);
    }
  }
  assert.ok(locales.length >= 28, `${locales.length} idiomas`);
});

test('NO_FILTERS lo deja vacío y activeCount lo cuenta', () => {
  assert.deepEqual(NO_FILTERS.region, []);
  assert.equal(activeCount(NO_FILTERS), 0);
  assert.equal(activeCount({ ...NO_FILTERS, region: ['USA'] }), 1);
});

test('el filtro reparte el catálogo: cada juego cae en algún grupo', () => {
  const summary = facetSummary({ filters: NO_FILTERS, query: '', wishlist: [] });
  const counts = summary.counts.region;
  console.log('  total:', summary.total, '| counts:', JSON.stringify(counts));
  for (const [value, count] of Object.entries(counts)) {
    const filtered = filterGames({ filters: { ...NO_FILTERS, region: [value] }, query: '', wishlist: [] });
    assert.equal(filtered.length, count, `conteo de ${value}`);
  }
  // The options are exclusive (a game has one region), but the union still has to cover
  // everything: a game with no recorded region lands in "unknown", never between the groups.
  const union = new Set();
  for (const value of Object.keys(counts)) {
    for (const game of filterGames({ filters: { ...NO_FILTERS, region: [value] }, query: '', wishlist: [] })) union.add(game.id);
  }
  assert.equal(union.size, summary.total, 'los grupos cubren todo el catálogo');
  const sum = Object.values(counts).reduce((total, count) => total + count, 0);
  assert.equal(sum, summary.total, 'sin solape: un juego tiene una sola región');
});
