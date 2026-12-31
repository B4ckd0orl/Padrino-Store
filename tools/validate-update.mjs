// The app's own check for a generated catalog update: state/catalog-update.js's valid(), the
// exact function a console runs before it keeps a published file. The publisher calls this
// before anything goes to the catalog branch, because one entry the check refuses would make
// every console refuse the whole file.
//
//   validate-update.mjs <update.json>            exit 0 when valid, 1 when not
//   validate-update.mjs <update.json> --pinpoint  print the entries that fail on their own:
//                                                {"games":[indices],"removed":[ids],
//                                                 "releases":[ids],"pages":[ids]}
//   validate-update.mjs <index.json>             an index (format 2) with its part files beside
//                                                it: the parts are assembled and checked as the
//                                                console assembles them, so a part the console
//                                                would refuse is caught here, not there.
//   validate-update.mjs <feed.json> --feed        the release feed mirror (update-feed.json):
//                                                {tag_name, body, assets:[{name,size,digest,
//                                                browser_download_url}]} as build.yml writes it
// The checks are per entry (no constraint spans two of them), so testing one at a time finds
// exactly the ones to drop while the rest of the update still ships.
//
// A file of any other shape is reported as such (exit 1), never crashed on: this runs in CI
// against whatever it is handed.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { register } from 'node:module';

register(new URL('../app/state/download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { assemble, valid, validIndex } = await import('../app/state/catalog-update.js');

const [file, mode] = process.argv.slice(2);
if (!file || (mode && mode !== '--pinpoint' && mode !== '--feed')) {
  console.error('usage: validate-update.mjs <update.json> [--pinpoint] | <feed.json> --feed');
  process.exit(2);
}

function parse(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    console.error(`${path} is not readable JSON: ${error.message}`);
    process.exit(1);
  }
}
const document = parse(file);

// The update's own shape, checked before anything reads a field off it.
const isUpdate = (value) => value !== null && typeof value === 'object' &&
  Array.isArray(value.games) && Array.isArray(value.removed) &&
  typeof value.releases === 'object' && value.releases !== null &&
  typeof value.pages === 'object' && value.pages !== null;

if (mode === '--feed') {
  // What build.yml's mirror step writes from the release API, and what state/updater.js and
  // forge/auto-start.js read: a missing or malformed digest means the console can never
  // verify an update, so it is refused here rather than on the console.
  const bad = (message) => { console.error(`the feed failed its checks: ${message}`); process.exit(1); };
  if (document === null || typeof document !== 'object' || Array.isArray(document)) bad('not an object');
  if (typeof document.tag_name !== 'string' || !/^v\d+\.\d+$/.test(document.tag_name)) bad('tag_name');
  if (typeof document.body !== 'string') bad('body');
  if (!Array.isArray(document.assets) || document.assets.length === 0) bad('assets');
  for (const asset of document.assets) {
    if (asset === null || typeof asset !== 'object') bad('an asset is not an object');
    if (typeof asset.name !== 'string' || asset.name.length === 0) bad('asset name');
    if (!Number.isInteger(asset.size) || asset.size < 0) bad(`asset ${asset.name} size`);
    if (!/^sha256:[0-9a-f]{64}$/i.test(asset.digest || '')) bad(`asset ${asset.name} digest`);
    if (typeof asset.browser_download_url !== 'string' || !/^https:\/\//.test(asset.browser_download_url)) bad(`asset ${asset.name} url`);
  }
  console.log(`valid: ${document.tag_name}, ${document.assets.length} assets with sha256 digests`);
  process.exit(0);
}

// Format 2 is the index naming part files that sit beside it (a delta too big for one 4 MB
// request): the parts are assembled into the format-1 update the console keeps and checked as
// one, exactly as state/catalog-update.js's fetchUpdate assembles them.
let update = document;
let partCount = 0;
if (document !== null && typeof document === 'object' && !Array.isArray(document) && document.format === 2) {
  if (!validIndex(document)) {
    console.error('the index failed the checks of state/catalog-update.js');
    process.exit(1);
  }
  const bodies = [];
  for (const part of document.parts) {
    const path = join(dirname(file), part);
    if (!existsSync(path)) {
      console.error(`missing part: ${path}`);
      process.exit(1);
    }
    bodies.push(readFileSync(path, 'utf8'));
  }
  try {
    update = assemble(document, bodies);
  } catch (error) {
    console.error(`the parts do not assemble: ${error.message}`);
    process.exit(1);
  }
  partCount = document.parts.length;
}

if (!isUpdate(update)) {
  console.error('not a catalog update: expected {format, games, removed, releases, pages}');
  process.exit(1);
}

if (mode !== '--pinpoint') {
  if (!valid(update)) {
    console.error('the update failed the checks of state/catalog-update.js');
    process.exit(1);
  }
  console.log(`valid: ${update.games.length} entries, ${update.removed.length} removed, ` +
    `${Object.keys(update.releases).length} releases, ${Object.keys(update.pages).length} pages` +
    (partCount ? ` in ${partCount} parts` : ''));
  process.exit(0);
}

const alone = (patch) => valid({ ...update, games: [], removed: [], releases: {}, pages: {}, ...patch });
const bad = { games: [], removed: [], releases: [], pages: [] };
update.games.forEach((entry, index) => {
  if (!alone({ games: [entry] })) bad.games.push(index);
});
update.removed.forEach((id) => {
  if (!alone({ removed: [id] })) bad.removed.push(id);
});
for (const [id, value] of Object.entries(update.releases)) {
  if (!alone({ releases: { [id]: value } })) bad.releases.push(id);
}
for (const [id, value] of Object.entries(update.pages)) {
  if (!alone({ pages: { [id]: value } })) bad.pages.push(id);
}
console.log(JSON.stringify(bad));
