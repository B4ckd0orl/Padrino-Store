// The list view's row stats (Browse's catalog, L3): what a card spreads over its caption, as one
// line — platform, region and size — so a row reads at a glance and the test can assert the copy.

import { formatSize } from '../state/size.js';

// `region` is the facet's own resolution of the game's region (state/catalog.js regionOf): the
// row shows the group the region filter counts it in, so the two can never disagree. A plain
// game object without one — the tests' — falls back to its own field.
function statsOf(game, region = game.region ?? "") {
  const parts = [game.platform.toUpperCase()];
  if (region) parts.push(region);
  if (game.sizeGb != null) parts.push(formatSize(game.sizeGb));
  return parts;
}

export { statsOf };
