import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const { FACETS, NO_FILTERS, filterGames, getGame, vrOf } = await import('./catalog.js');
const { addonIds, dlcIds } = await import('../data/dlc.js');

// The card's VR mark and the drawer's VR facet read the same reach — the entry's own vr or any
// edition's (state/catalog.js vrOf, FACETS "vr") — so a game the filter finds is marked on its
// card, and a marked card is one the filter returns (Fase 10, 2026-12-29).
test('the VR mark shows exactly the games the VR facet finds', () => {
  const facet = FACETS.find((entry) => entry.key === 'vr');
  assert.ok(facet, 'the VR facet exists');
  const games = filterGames({ filters: NO_FILTERS, query: '', wishlist: [] });
  let marked = 0;
  for (const game of games) {
    const found = facet.has(game, 'psvr') || facet.has(game, 'psvr2');
    assert.equal(vrOf(game), found, `${game.id}: the mark and the facet disagree`);
    if (found) marked += 1;
  }
  assert.ok(marked > 100, `${marked} listed games play in VR`);
  assert.ok(vrOf(getGame('PPSA24864')), 'The Midnight Walk is PS VR2');
  assert.ok(!vrOf(getGame('MWIV00001')), 'Modern Warfare IV is not');
});

// data/dlc.js's second index (tools/dlc-index.mjs): the games whose release files list add-on
// rows at all — what the card's "DLC" mark names. The first index is what "DLC included" reads;
// a game in both is marked once, by the badge that says the download already carries them.
test('the add-on index names the games whose releases carry add-on rows', () => {
  assert.ok(addonIds.size > 300, `${addonIds.size} games with add-on rows`);
  assert.ok(addonIds.has('CUSA00004'), 'its release file lists add-on rows');
  assert.ok(!addonIds.has('CUSA00002'), 'its release file lists none');
  assert.ok(dlcIds.size < addonIds.size, 'the bundled index is the smaller claim');
  const both = [...addonIds].filter((id) => dlcIds.has(id));
  assert.ok(both.length > 0, `${both.length} games carry both marks' inputs`);
  const chip = [...addonIds].filter((id) => !dlcIds.has(id));
  assert.ok(chip.length > 300, `${chip.length} games draw the DLC mark`);
});
