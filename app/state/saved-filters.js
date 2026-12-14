// The filter drawer's saved sets: a combination of picks the player makes often (a console, a
// genre, a host) kept on disk, so it is one press away instead of a dozen. A set is stored as the
// filters alone, never as a name: the drawer writes the label from the facets the set holds, in the
// language of the moment rather than the one it happened to be saved in.
import { NO_FILTERS } from './catalog.js';
import { savedList } from './saved.js';

// The most sets kept; saving one more drops the oldest, so the file cannot grow without bound.
var MAX_SAVED = 10;
var saved = savedList('filters.json', 'saved filters');

// The same picks in the same order, however the facets were toggled in and out to get there, so
// two ways of arriving at one set are one set.
var normalize = (entry) => Object.fromEntries(Object.keys(entry).sort().map((key) => [
  key, Array.isArray(entry[key]) ? [...entry[key]].sort() : entry[key]
]));
var sameFilters = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
// Saving a set already saved keeps it where it is instead of listing it twice.
var addSaved = (list, entry) => list.some((current) => sameFilters(current, entry)) ? list : [...list, entry].slice(-MAX_SAVED);
// A saved set applied over the shape the catalog has now: a facet a build dropped is ignored, one it
// added keeps its empty default, so a set saved by an older build still applies.
var applySaved = (entry) => ({ ...NO_FILTERS, ...entry });

export { MAX_SAVED, addSaved, applySaved, sameFilters, saved as savedFilters };
