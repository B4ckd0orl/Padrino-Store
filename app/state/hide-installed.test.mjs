import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register(new URL("./download-queue-test-loader.mjs", import.meta.url), import.meta.url);

const { NO_FILTERS, activeCount, editionsOf, facetSummary, filterGames, isInstalledGame, sortGames } = await import("./catalog.js");
const { setInstalledIds } = await import("./installed.js");
const { isSavedFilters } = { isSavedFilters: (await import("./read-json.js")).SAVED_FILES["filters.json"] };

const all = filterGames({ filters: NO_FILTERS, query: "", wishlist: [] });
const [first, second] = all;

test("the flag counts as one filter and nothing is installed off the console", () => {
  setInstalledIds(null);
  assert.equal(activeCount(NO_FILTERS), 0);
  assert.equal(activeCount({ ...NO_FILTERS, hideInstalled: true }), 1);
  assert.equal(isInstalledGame(first), false);
});

test("hide-installed takes the installed titles out of the list and the counts", () => {
  setInstalledIds([first.id]);
  const filters = { ...NO_FILTERS, hideInstalled: true };
  const shown = filterGames({ filters, query: "", wishlist: [] });
  assert.equal(shown.some((game) => game.id === first.id), false);
  assert.equal(shown.length, all.length - 1);
  assert.equal(isInstalledGame(second), false);
  assert.equal(facetSummary({ filters, query: "", wishlist: [] }).total, all.length - 1);
  assert.equal(facetSummary({ filters: NO_FILTERS, query: "", wishlist: [] }).total, all.length);
});

test("an installed edition marks every edition of the game", () => {
  const withEdition = all.find((game) => editionsOf(game).length > 1);
  assert.ok(withEdition, "the catalog has a game with editions");
  const other = editionsOf(withEdition).find((edition) => edition.id !== withEdition.id);
  setInstalledIds([other.id]);
  assert.equal(isInstalledGame(withEdition), true);
});

test("installed first puts the installed titles at the front", () => {
  setInstalledIds([second.id]);
  const sorted = sortGames([first, second], "installed");
  assert.deepEqual(sorted.map((game) => game.id), [second.id, first.id]);
});

test("a saved set may carry the flag, and only the flag", () => {
  assert.equal(isSavedFilters([{ ...NO_FILTERS, hideInstalled: true }]), true);
  assert.equal(isSavedFilters([{ ...NO_FILTERS, extra: true }]), false);
});
