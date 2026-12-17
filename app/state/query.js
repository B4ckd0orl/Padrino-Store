// The one place a search phrase becomes something a game can be matched against. Browse's filters
// (state/catalog.js matching) and the search screen (app/search/match.js) fold a query and a game
// the same way here, so one phrase means the same games everywhere and the facet counts can never
// disagree with the list they number.
//
// A game's haystack is made the first time it is matched and kept beside it in a WeakMap: nothing
// is indexed for a catalog nobody searches, and the first query never builds thousands of strings
// in one frame. warmSearchIndex spreads that build over timeouts once the first screens are up
// (state/catalog.js warmCovers), so a search starts warm.

// Lowercase, drop the accents and the punctuation a title spells its name with, and collapse the
// spaces: "Assassin's Creed" and "spider-man" are found as "assassins creed" and "spiderman", and
// "ŌKAMI" as "okami".
var STRIPPED = /['‘’“”´`‐‑–—-]/gu;
var fold = (value) => String(value ?? "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(STRIPPED, "")
  .replace(/\s+/g, " ")
  .trim();

// The words of a phrase, every one of which a game has to hold to match it.
var queryWords = (query) => fold(query).split(" ").filter(Boolean);

// What a game is matched against: its own words plus what the store says about it, folded once.
// The description comes from the game's page file (Entry shortDescription), read the first time
// the game is matched and then kept, so a search never re-reads a page.
var haystacks = new WeakMap();
function haystackOf(game) {
  let hay = haystacks.get(game);
  if (hay === undefined) {
    hay = fold([
      game.title,
      game.developer,
      game.publisher,
      ...(game.genres ?? []),
      ...(game.features ?? []),
      game.shortDescription ?? ""
    ].join(" "));
    haystacks.set(game, hay);
  }
  return hay;
}

// No words (an empty query) matches everything; otherwise every word has to be in the haystack.
// The words may come in any order and needn't be adjacent: "theft grand" finds "Grand Theft Auto".
var matchesQuery = (game, words) => {
  if (!words.length) return true;
  const hay = haystackOf(game);
  for (const word of words)
    if (!hay.includes(word)) return false;
  return true;
};

// Drops what was built for a game whose text changed after it was first matched: a homebrew app's
// description, read when its page opens (state/homebrew.js loadDetails), is matched from then on.
var forgetHaystack = (game) => haystacks.delete(game);

// Builds the haystacks of a list a lot at a time, yielding between lots, so warming never holds
// the frame the player is watching. Resolves once the whole list is warm; nothing has to await it.
var WARM_LOT = 300;
function warmSearchIndex(list) {
  return new Promise((resolve) => {
    let index = 0;
    const step = () => {
      const end = Math.min(index + WARM_LOT, list.length);
      for (; index < end; index++) haystackOf(list[index]);
      if (index < list.length) setTimeout(step, 0);
      else resolve(index);
    };
    setTimeout(step, 0);
  });
}

export { fold, forgetHaystack, haystackOf, matchesQuery, queryWords, warmSearchIndex };
