import assert from 'node:assert/strict';
import test from 'node:test';

import {fold, forgetHaystack, haystackOf, matchesQuery, queryWords, warmSearchIndex} from './query.js';

// query.js reads nothing: how a phrase is folded, the words it is split into and the match itself,
// which Browse's filters (state/catalog.js matching) and the search screen (app/search/match.js)
// both go through, so one phrase means the same games on both.

test('fold lowercases and drops the accents and the punctuation a title spells its name with', () => {
  assert.equal(fold('  ŌKAMI  '), 'okami');
  assert.equal(fold("Assassin's Creed IV"), 'assassins creed iv');
  assert.equal(fold('Assassin’s Creed'), 'assassins creed');
  assert.equal(fold('Spider-Man'), 'spiderman');
  assert.equal(fold('Café  AU LAIT'), 'cafe au lait');
  assert.equal(fold('Kyoei Toshi 巨影都市'), 'kyoei toshi 巨影都市', 'a script fold leaves alone');
  assert.equal(fold(undefined), '', 'a field a game does not have is empty, not an error');
});

test('queryWords splits a phrase into the words that all have to match', () => {
  assert.deepEqual(queryWords('  SONIC  the  '), ['sonic', 'the']);
  assert.deepEqual(queryWords("assassin's creed"), ['assassins', 'creed']);
  assert.deepEqual(queryWords('spider-man'), ['spiderman']);
  assert.deepEqual(queryWords(''), []);
  assert.deepEqual(queryWords('   '), []);
});

const game = {
  title: 'Grand Theft Auto VI',
  developer: 'Rockstar Games',
  publisher: 'Rockstar Games',
  genres: ['Action', 'Adventure'],
  features: ['Single-player'],
  shortDescription: 'A crime saga set in the state of Leonida.'
};

test('a game matches only when every word of the phrase is in it', () => {
  assert.equal(matchesQuery(game, queryWords('grand theft')), true);
  assert.equal(matchesQuery(game, queryWords('theft grand')), true, 'the order of the words is the player’s');
  assert.equal(matchesQuery(game, queryWords('theft auto vi')), true, 'adjacent words too');
  assert.equal(matchesQuery(game, queryWords('gta vi')), false, 'an abbreviation the text does not hold');
  assert.equal(matchesQuery(game, queryWords('theft racing')), false, 'one word out and the game is out');
  assert.equal(matchesQuery(game, []), true, 'an empty phrase matches everything');
});

test('the haystack holds every field a search should reach', () => {
  assert.equal(matchesQuery(game, queryWords('rockstar')), true, 'the developer');
  assert.equal(matchesQuery(game, queryWords('adventure')), true, 'the genres');
  assert.equal(matchesQuery(game, queryWords('singleplayer')), true, 'a feature, its hyphen folded away');
  assert.equal(matchesQuery(game, queryWords('leonida')), true, 'the description');
  assert.equal(matchesQuery({title: 'ŌKAMI'}, queryWords('okami')), true, 'a title with a macron');
  assert.equal(matchesQuery({}, ['word']), false, 'a game with nothing to match still answers');
});

test('a haystack is built once and then kept', () => {
  const hay = haystackOf(game);
  assert.equal(haystackOf(game), hay, 'the second call does not build it again');
  assert.ok(hay.includes('grand theft auto vi'));
  assert.ok(hay.includes('leonida'), 'the description is folded in');
});

test('forgetHaystack matches a game again once its text has changed', () => {
  const app = {title: 'My App', developer: '', publisher: '', genres: [], features: []};
  assert.equal(matchesQuery(app, queryWords('notes')), false, 'the description has not been read yet');
  app.shortDescription = 'Release notes for the app';
  assert.equal(matchesQuery(app, queryWords('notes')), false, 'what was built first is kept');
  forgetHaystack(app);
  assert.equal(matchesQuery(app, queryWords('notes')), true, 'built again with the description in it');
});

test('warmSearchIndex builds every haystack a lot at a time, before any query', async () => {
  const list = Array.from({length: 700}, (_, index) => ({title: `Game ${index}`, developer: '', publisher: '', genres: [], features: []}));
  await warmSearchIndex(list);
  // A haystack built by the warm keeps the words the game had when it was warmed.
  for (const item of list) item.title = 'changed';
  assert.equal(matchesQuery(list[699], queryWords('game 699')), true, 'built by the warm, not by this query');
  assert.equal(matchesQuery(list[699], queryWords('changed')), false);
});
