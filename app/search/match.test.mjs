import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('../state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const {searchGames} = await import('./match.js');
const {NO_FILTERS, filterGames, isHidden} = await import('../state/catalog.js');
const {fold, queryWords} = await import('../state/query.js');
const {games} = await import('../data/catalog.js');

const pageOf = (id) => JSON.parse(readFileSync(new URL(`../data/pages/${encodeURIComponent(id)}.json`, import.meta.url), 'utf8'));

// The haystack a game is matched on holds its description too, which comes from its page file; the
// host's file reads are stubbed for Node, so the page under test is served here. This has to run
// first: the haystacks are built on the first query and kept after it.
test('a game is found by a word that only appears in its description', async () => {
  const ownWords = (game, page) => {
    const base = fold([game.title, game.developer, game.publisher, ...(game.genres ?? []), ...(game.features ?? [])].join(' '));
    return fold(page.summary ?? '').split(' ').filter((word) => word.length >= 8 && /^[a-z0-9]+$/.test(word) && !base.includes(word));
  };
  const target = games.find((game) => {
    if (isHidden(game)) return false;
    try {
      return ownWords(game, pageOf(game.id)).length > 0;
    } catch {
      return false;
    }
  });
  assert.ok(target, 'a game has a description word its title does not');
  const page = pageOf(target.id);
  const [word] = ownWords(target, page);
  const core = await import('@ps5-react/core');
  const {readFile} = core.FileSystem;
  core.FileSystem.readFile = (path) => path === `/app0/data/pages/${encodeURIComponent(target.id)}.json`
    ? JSON.stringify(page)
    : '{"about":[],"shots":[]}';
  try {
    assert.ok(searchGames(word).some((game) => game.id === target.id), 'the description is part of what a game is matched on');
  } finally {
    core.FileSystem.readFile = readFile;
  }
});

test('curation hides a game from the search as it does from Browse', () => {
  const results = searchGames('');
  assert.ok(results.length > 0);
  assert.ok(results.every((game) => !isHidden(game)), 'a hidden game is still in the list');
  const hidden = games.find((game) => isHidden(game));
  assert.ok(hidden, 'the catalog still holds a hidden game for this to mean anything');
  assert.ok(!searchGames(hidden.title).some((game) => game.id === hidden.id), 'its own title does not bring it back');
});

test('every word of the phrase has to match, in any order', () => {
  const target = games.find((game) => !isHidden(game) && queryWords(game.title).length >= 3);
  assert.ok(target, 'a title of at least three words');
  const words = queryWords(target.title);
  const first = words[0];
  const last = words[words.length - 1];
  assert.ok(searchGames(`${first} ${last}`).some((game) => game.id === target.id), 'both words are in the title');
  assert.ok(searchGames(`${last} ${first}`).some((game) => game.id === target.id), 'the order of the words is the player’s');
  assert.equal(searchGames(`${first} zzzqqq`).length, 0, 'one word out and no game matches');
});

test('a title that folds is found with and without its accents', () => {
  const accented = /[À-ÿĀ-ſ]/;
  const target = games.find((game) => !isHidden(game) && accented.test(game.title) && fold(game.title) !== game.title.toLowerCase());
  assert.ok(target, 'the catalog holds a game whose title folds differently from its lowercase');
  assert.ok(searchGames(fold(target.title)).some((game) => game.id === target.id), 'searching without the accent finds it');
  assert.ok(searchGames(target.title).some((game) => game.id === target.id), 'searching with it too');
});

test('the search screen and Browse agree on every phrase', () => {
  for (const query of ['', '  action  ', 'SONIC', 'grand theft', 'okami', 'a string that matches nothing']) {
    const search = searchGames(query).map((game) => game.id);
    const browse = filterGames({filters: NO_FILTERS, query, wishlist: []}).map((game) => game.id);
    assert.deepEqual(search, browse, `query ${JSON.stringify(query)}`);
  }
});
