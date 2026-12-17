import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);

const {MAX_SAVED, addSaved, applySaved, sameFilters, savedFilters} = await import('./saved-filters.js');
const {SAVED_FILES} = await import('./read-json.js');
const {NO_FILTERS, filterGames} = await import('./catalog.js');

// The filter drawer's saved sets (browse/FilterDrawer.jsx): what a saved file may hold, when two
// sets are one, how many are kept, and how a set applies over the catalog's filters now.

const set = (picked) => ({...NO_FILTERS, ...picked});

test('a saved file holds filters and nothing else', () => {
  const valid = SAVED_FILES['filters.json'];
  assert.equal(typeof valid, 'function', 'filters.json queda registrado para loadList');
  assert.equal(valid([]), true, 'una lista vacía es una lista de filtros');
  assert.equal(valid([set({genre: ['Action']})]), true);
  assert.equal(valid([{genre: ['Action'], wishlist: true}]), true, 'un set sin todas las facetas sigue siendo un filtro');
  assert.equal(valid([set({genre: ['Action']}), {platform: ['ps5'], wishlist: false}]), true);
  assert.equal(valid('Action'), false, 'una lista de textos no es un filtro');
  assert.equal(valid({genre: ['Action']}), false, 'un objeto suelto no es una lista de filtros');
  assert.equal(valid([{genre: 'Action'}]), false, 'una faceta que no es lista');
  assert.equal(valid([{genre: ['Action'], wishlist: 'yes'}]), false, 'favoritos que no es booleano');
  assert.equal(valid([{genre: [1]}]), false, 'valores que no son texto');
});

test('the same picks in any order are the same saved set', () => {
  const one = set({genre: ['Action', 'Adventure'], platform: ['ps5']});
  const same = set({platform: ['ps5'], genre: ['Adventure', 'Action']});
  assert.equal(sameFilters(one, same), true, 'ni el orden de las facetas ni el de sus valores cuenta');
  assert.equal(sameFilters(one, one), true);
  assert.equal(sameFilters(one, set({genre: ['Action']})), false, 'otros picks son otro set');
  assert.equal(sameFilters(one, {...one, wishlist: true}), false, 'favoritos también es un pick');
});

test('saving keeps one entry per set and only as many as fit', () => {
  const first = set({genre: ['Action']});
  const second = set({genre: ['Adventure']});
  assert.deepEqual(addSaved([], first), [first], 'se guarda');
  assert.equal(addSaved([first], first).length, 1, 'ya guardado no se duplica');
  assert.equal(addSaved([first, second], set({genre: ['Adventure']})).length, 2, 'ni en otro orden de valores');
  let list = [];
  for (let index = 0; index < MAX_SAVED + 5; index++) list = addSaved(list, set({genre: [`Genre ${index}`]}));
  assert.equal(list.length, MAX_SAVED, 'la lista no crece sin límite');
  assert.equal(list[0].genre[0], 'Genre 5', 'se cae el más antiguo');
  assert.equal(list[list.length - 1].genre[0], `Genre ${MAX_SAVED + 4}`, 'el último en guardarse se queda');
});

test('a saved set applies over the shape the catalog has now', () => {
  const applied = applySaved({genre: ['Action']});
  assert.deepEqual(applied.genre, ['Action']);
  assert.deepEqual(applied.platform, [], 'una faceta que el set no toca queda vacía');
  assert.equal(applied.wishlist, false, 'igual que dejan los favoritos');
  const state = (filters) => ({filters, query: '', wishlist: []});
  const kept = filterGames(state(applySaved({genre: ['Action'], retired: ['x']}))).map((game) => game.id);
  const plain = filterGames(state(set({genre: ['Action']}))).map((game) => game.id);
  assert.deepEqual(kept, plain, 'una faceta que ya no existe no cambia qué se enseña');
});

test('the list on disk starts empty and reads back what was saved', () => {
  assert.deepEqual(savedFilters.get(), [], 'sin archivo, nada guardado');
  const entry = set({genre: ['Action']});
  savedFilters.set([entry]);
  assert.deepEqual(savedFilters.get(), [entry], 'lo guardado se lee de vuelta');
  savedFilters.set([]);
  assert.deepEqual(savedFilters.get(), [], 'y se puede vaciar');
});
