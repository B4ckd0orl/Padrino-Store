import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const { NO_FILTERS, filterGames, getGame } = await import('./catalog.js');
const { coverLocal } = await import('../data/cover-local.js');

const DARK = 'archive.org/download/ps4-fpkg-collection-english-icons/';
const RAW = 'https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/';
const MIRROR = 'https://cdn.jsdelivr.net/gh/B4ckd0orl/Padrino-Store@main/covers/';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// The chain every card walks (ui/Cover.jsx): the settled art can never hold the archive.org
// icon collection that answers 403, a copy can appear only once, and the width the store
// decided (coverSize) is on every PlayStation URL that carries one.
test('every listed game shows live art, each copy once and at the store width', () => {
  const games = filterGames({ filters: NO_FILTERS, query: '', wishlist: [] });
  assert.ok(games.length > 3500, `${games.length} juegos listados`);
  for (const game of games) {
    const copies = game.art.coverFallbacks;
    assert.ok(Array.isArray(copies), `${game.id}: coverFallbacks no es lista`);
    const chain = [game.art.cover, ...copies].filter(Boolean);
    for (const url of chain) {
      assert.ok(!url.includes(DARK), `${game.id}: arte oscuro en la cadena: ${url}`);
      if (url.startsWith('https://image.api.playstation.com/') && url.includes('w=')) {
        assert.ok(url.includes('w=440'), `${game.id}: ancho sin fijar: ${url}`);
      }
    }
    assert.equal(new Set(chain).size, chain.length, `${game.id}: copias repetidas en la cadena`);
  }
});

// A cover the repository hosts is mirrored to jsDelivr (the same file, another CDN) before any
// different art is tried, so a raw.githubusercontent outage changes nothing the player sees.
test('a repository cover is mirrored first, without repeating the primary', () => {
  const game = getGame('MWIV00001');
  assert.equal(game.art.cover, `${RAW}MWIV00001.jpg`);
  assert.equal(game.art.coverFallbacks[0], `${MIRROR}MWIV00001.jpg`);
  assert.ok(!game.art.coverFallbacks.includes(game.art.cover));
});

// 73 games still pointed their primary at the dark archive.org icon collection while the
// repository holds their own cover: the dead copy leaves, the own file takes its place.
test('a dark primary leaves the game its own cover from the repository', () => {
  const game = getGame('CUSA07123');
  assert.equal(game.art.cover, `${RAW}CUSA07123.jpg`);
  assert.equal(game.art.coverFallbacks[0], `${MIRROR}CUSA07123.jpg`);
  assert.ok(![game.art.cover, ...game.art.coverFallbacks].some((url) => url.includes(DARK)));
});

// Steam's portrait is derived from the app id the entry already names (its hero, often): added
// once when Steam publishes it, never for an id whose portrait answers 404 (the checked set in
// state/catalog.js), and never doubling a copy the catalog already holds.
test('the steam portrait is derived from the app id, once and only when it exists', () => {
  const aeterna = getGame('PPSA04109');
  const portrait = 'https://cdn.cloudflare.steamstatic.com/steam/apps/1517970/library_600x900.jpg';
  assert.ok(aeterna.art.coverFallbacks.includes(portrait), 'retrato derivado del id del hero');
  // 3357650 (PRAGMATA's hero) is one of the 35 apps Steam serves no portrait for: no dead copy.
  const pragmata = getGame('PPSA02530');
  assert.ok(!pragmata.art.coverFallbacks.some((url) => url.includes('/3357650/library_600x900.jpg')));
  const riftbreaker = getGame('PPSA03753');
  const own = 'https://cdn.cloudflare.steamstatic.com/steam/apps/780310/library_600x900.jpg';
  assert.equal(riftbreaker.art.coverFallbacks.filter((url) => url === own).length, 1);
});

// The hero the entry already names is the last copy in the chain (Fase 10): the listed games whose
// cover had no second copy at all fall back to their own banner, cropped to the card, instead of
// the title box — and a PlayStation banner still carries the store's width like every other
// PlayStation URL in the chain.
test('the hero is the last copy a card falls back to', () => {
  const games = filterGames({ filters: NO_FILTERS, query: '', wishlist: [] });
  const heroLast = games.filter((game) => game.art.hero && game.art.coverFallbacks.at(-1) === game.art.hero);
  assert.ok(heroLast.length > 500, `${heroLast.length} juegos con el hero al final de la cadena`);
  const game = getGame('PPSA19591');
  assert.notEqual(game.art.cover, game.art.hero, 'la portada sigue siendo la portada');
  assert.equal(game.art.coverFallbacks.at(-1), game.art.hero, 'el hero cierra la cadena');
  assert.ok(!game.art.cover.includes(game.art.hero), 'el hero nunca ocupa la portada');
  const psn = getGame('PPSA34579');
  const banner = psn.art.hero.replace(/([?&]w=)\d+/, '$1440');
  assert.equal(psn.art.coverFallbacks.at(-1), banner, 'el banner de PlayStation con el ancho de la tienda');
  assert.ok(!psn.art.coverFallbacks.includes(psn.art.hero), 'sin el ancho original en la cadena');
});

// The derivation leans on data/cover-local.js for files that exist: every id it names has to
// really have covers/<id>.jpg, or the derived copy would be a 404 the tools never check.
test('the local-cover list only names files the repository holds', () => {
  assert.ok(coverLocal.length > 100, `${coverLocal.length} ids`);
  for (const id of coverLocal) {
    assert.ok(fs.existsSync(path.join(ROOT, 'covers', `${id}.jpg`)), `${id}: falta covers/${id}.jpg`);
  }
});
