import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

// The ids are snapshotted before state/catalog.js loads: loading it splices the games it hides out
// of data/catalog.js's own arrays, and the estimate file still names those.
const {games: built, twins} = await import('../data/catalog.js');
const catalogIds = new Set([...built, ...twins].map((game) => game.id));

const {FACETS, NO_FILTERS, facetSummary, filterGames} = await import('./catalog.js');
const {hltb} = await import('../data/hltb.js');

const HOUR = 3600;
const time = FACETS.find((facet) => facet.key === 'time');
const allGames = filterGames({filters: NO_FILTERS, query: '', wishlist: []});
const state = (filters = {}) => ({filters: {...NO_FILTERS, ...filters}, query: '', wishlist: []});

// The play-time facet is HowLongToBeat's (data/hltb.js, written by tools/hltb-import.mjs): the four
// length groups plus "unknown", OR'd like the size and release facets and counted like all of them.

test('the play-time facet sits between region and provider and is OR', () => {
  const keys = FACETS.map((facet) => facet.key);
  assert.equal(keys.includes('time'), true);
  assert.equal(keys.indexOf('time') > keys.indexOf('region'), true, 'va tras region');
  assert.equal(keys.indexOf('time') < keys.indexOf('provider'), true, 'va antes de provider');
  assert.equal(time.any, true);
  assert.deepEqual(NO_FILTERS.time, []);
});

test('every game is in exactly one play-time group', () => {
  for (const game of allGames) {
    const groups = time.options.filter((option) => time.has(game, option.value));
    assert.equal(groups.length, 1, `${game.title} landed in ${groups.length} groups`);
  }
});

test('an estimate picks its group by the main story, no estimate says unknown', () => {
  const estimate = (seconds) => ({playtime: [seconds, 0, 0]});
  assert.equal(time.has(estimate(5 * HOUR), 'short'), true);
  assert.equal(time.has(estimate(10 * HOUR), 'medium'), true);
  assert.equal(time.has(estimate(29 * HOUR + 59 * 60), 'medium'), true);
  assert.equal(time.has(estimate(30 * HOUR), 'long'), true);
  assert.equal(time.has(estimate(59 * HOUR), 'long'), true);
  assert.equal(time.has(estimate(60 * HOUR), 'huge'), true);
  assert.equal(time.has(estimate(5 * HOUR), 'unknown'), false);
  assert.equal(time.has({}, 'unknown'), true);
  assert.equal(time.has({}, 'short'), false);
});

test('filtering by a group returns only the games of that group', () => {
  const short = filterGames(state({time: ['short']}));
  assert.ok(short.length > 0, 'the catalog has short games');
  for (const game of short) assert.ok(game.playtime[0] > 0 && game.playtime[0] < 10 * HOUR, game.title);
  const unknown = filterGames(state({time: ['unknown']}));
  for (const game of unknown) assert.ok(!game.playtime || game.playtime[0] <= 0, game.title);
  assert.equal(short.length + filterGames(state({time: ['medium', 'long', 'huge']})).length + unknown.length, allGames.length);
});

test('the drawer counts the groups exactly like the filter selects them', () => {
  const {total, counts} = facetSummary(state());
  assert.equal(total, allGames.length);
  // The data is in seconds (a wrong unit would leave every game "short") and HowLongToBeat has no
  // figure at all for part of the list, so both ends of the facet are counted.
  assert.ok(counts.time.huge > 0, 'long games are counted');
  assert.ok(counts.time.unknown > 0, 'games without an estimate are counted');
  let sum = 0;
  for (const option of time.options) {
    assert.equal(counts.time[option.value], filterGames(state({time: [option.value]})).length, option.value);
    sum += counts.time[option.value];
  }
  assert.equal(sum, total, 'the groups cover the whole list');
});

// The file itself: tools/hltb-import.mjs writes [main, 100%, votes] in seconds, only for titles the
// catalog holds, and only where HowLongToBeat has a main-story figure to give.

test('the estimate file only names catalog titles, in seconds', () => {
  for (const [id, estimate] of Object.entries(hltb)) {
    assert.ok(catalogIds.has(id), `${id} is not in the catalog`);
    assert.ok(Array.isArray(estimate) && estimate.length === 3, id);
    const [main, full, votes] = estimate;
    assert.ok(main > 0, `${id} has no main-story figure`);
    assert.ok(full >= 0 && votes >= 0, id);
    // The figure is seconds: a main story below ten seconds, or above four hundred hours, means
    // the tool wrote the wrong unit.
    assert.ok(main >= 10 && main < 400 * HOUR, `${id} main story (${main}) looks mis-scaled`);
  }
});

test('a game with an estimate shows it on the entry', () => {
  const withEstimate = allGames.filter((game) => game.playtime);
  assert.ok(withEstimate.length > 0, 'some games carry an estimate');
  for (const game of withEstimate) assert.deepEqual(game.playtime, hltb[game.id]);
});
