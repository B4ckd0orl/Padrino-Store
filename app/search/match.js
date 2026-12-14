// The search screen's own list: the catalog's games, minus the ones curation hides, matched the way
// Browse's filters match them (state/query.js). One folding, one set of words, one haystack for
// both, so a phrase finds the same games in the results as in the facet counts beside them.
import { games } from '../data/catalog.js';
import { isHidden } from '../state/catalog.js';
import { matchesQuery, queryWords } from '../state/query.js';

function searchGames(query) {
  const words = queryWords(query);
  return games.filter((game) => !isHidden(game) && matchesQuery(game, words));
}

export { searchGames };
