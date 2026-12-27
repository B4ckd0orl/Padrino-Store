// The catalog's incremental update, published as catalog-update.json on the repository's "catalog"
// branch (tools/catalog-update.py). It is read once a launch, in the background, and kept on disk;
// the next launch applies it before any list is made (state/catalog.js), so no list changes under
// the player. An update for another version, or one that fails a check, is never applied: the last
// good one stays, and without one the catalog is the build's own. A release folds the updates into
// its own catalog, and the next update starts again from it. Without a published file the fetch
// finds a 404 and the catalog stays the build's.

import { VERSION } from '../version.js';
import { isRecord, readJSON } from './read-json.js';
import { bounded } from './bounded.js';
import { legacyStateDir, readFrom, stateDir } from './state-dir.js';
import { FileSystem, Http } from '@ps5-react/core';

  // The catalog's own branch first, then the mirrors that serve GitHub's raw content when GitHub
  // itself is unreachable: a catalog that cannot be read leaves the app at the build's own, and one
  // host is one block away from that. Each is tried in turn until one answers.
  var URLS = [
    "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/catalog/catalog-update.json",
    "https://cdn.jsdelivr.net/gh/B4ckd0orl/Padrino-Store@catalog/catalog-update.json",
    "https://fastly.jsdelivr.net/gh/B4ckd0orl/Padrino-Store@catalog/catalog-update.json",
    "https://gcore.jsdelivr.net/gh/B4ckd0orl/Padrino-Store@catalog/catalog-update.json",
    "https://cdn.statically.io/gh/B4ckd0orl/Padrino-Store/catalog/catalog-update.json"
  ];
  var DIR = stateDir();
  var FILE = `${DIR}/catalog-update.json`;
  var TAG = `${DIR}/catalog-update.etag`;
  // The most network.request reads (native network_api.cpp: more is refused before any request);
  // the publisher writes nothing bigger.
  var MAX_BYTES = 4 * 1024 * 1024;
  var ID = /^[A-Z]{4}\d{5}$/;
  var log = (message) => console.log(`[catalog-update] ${message}`);
  var isText = (value, max = 4096) => typeof value === "string" && value.length <= max;
  var isTextList = (value) => Array.isArray(value) && value.length <= 64 && value.every((item) => isText(item, 200));
  var optional = (value, test) => value === void 0 || test(value);
  var isNumber = (value) => typeof value === "number" && Number.isFinite(value);
  // A game with no art of its own has none or null.
  var isArt = (value) => value === null || isText(value);
  // What the screens read from a catalog entry, with the types they read it as: a sort compares
  // releaseDate as text and recommendations as a number, the filters walk genres and features.
  function validGame(line) {
    return isRecord(line) && ID.test(line.id ?? "") && isText(line.title, 300) && line.title.length > 0 &&
      (line.platform === "ps4" || line.platform === "ps5") && isTextList(line.providers) && isTextList(line.genres) &&
      isTextList(line.features) && isText(line.releaseDate, 10) && isText(line.developer, 300) && isText(line.publisher, 300) &&
      isNumber(line.recommendations) && isRecord(line.art) && optional(line.art.cover, isArt) && optional(line.art.hero, isArt) &&
      optional(line.art.tint, (tint) => /^#[0-9a-f]{6}$/i.test(tint)) && optional(line.year, isNumber) &&
      optional(line.sizeGb, (size) => size === null || isNumber(size)) && optional(line.work, Number.isSafeInteger) &&
      optional(line.vr, isTextList) && optional(line.added, (added) => isText(added, 10)) && optional(line.updated, (updated) => isText(updated, 10)) && optional(line.direct, (direct) => typeof direct === "boolean");
  }
  var validRelease = (record) => isRecord(record) && isText(record.id, 200) && isText(record.filename, 220) && isText(record.format, 20);
  var validPage = (page) => isRecord(page) && Array.isArray(page.about) && Array.isArray(page.shots);
  function valid(update) {
    if (!isRecord(update) || update.format !== 1 || !isText(update.version, 20) || !Array.isArray(update.games) || !Array.isArray(update.removed)) return false;
    if (!update.games.every((game) => isRecord(game) && (game.block === "games" || game.block === "twins") && validGame(game.line))) return false;
    if (!update.removed.every((id) => ID.test(id))) return false;
    for (const [field, check] of [["releases", (rows) => Array.isArray(rows) && rows.every(validRelease)], ["pages", validPage]]) {
      if (!isRecord(update[field])) return false;
      for (const [id, value] of Object.entries(update[field])) if (!ID.test(id) || value !== null && !check(value)) return false;
    }
    return true;
  }
  // The update kept by the last launch, for this version only.
  function loadUpdate() {
    // Wherever an earlier version kept it: a moved folder must not drop the update it already had.
    const update = readJSON(FileSystem, readFrom([FILE, `${legacyStateDir()}/catalog-update.json`], (path) => FileSystem.exists(path)), null, valid, log);
    if (!update) return null;
    if (update.version !== VERSION) {
      log(`kept update is for ${update.version}, this is ${VERSION}: not applied`);
      return null;
    }
    return update;
  }
  // Into the data module's own arrays, before state/catalog.js makes anything of them: an entry the
  // update names replaces the build's (in whichever block it is now), a removed one goes. Returns the
  // release and page files the update replaces, by their data path; null for a file it removed.
  function applyUpdate(update, games, twins) {
    const named = new Set([...update.games.map((game) => game.line.id), ...update.removed]);
    for (const list of [games, twins])
      for (let index = list.length - 1; index >= 0; index--) if (named.has(list[index].id)) list.splice(index, 1);
    for (const game of update.games) (game.block === "twins" ? twins : games).push(game.line);
    const files = /* @__PURE__ */ new Map();
    for (const [folder, field] of [["releases", "releases"], ["pages", "pages"]])
      for (const [id, value] of Object.entries(update[field])) files.set(`data/${folder}/${encodeURIComponent(id)}.json`, value === null ? null : JSON.stringify(value));
    const added = update.games.filter((game) => game.line.added).length;
    log(`applied the update of ${update.generated}: ${update.games.length} entries (${added} dated), ${update.removed.length} removed, ${files.size} files`);
    return files;
  }
  // A request that never answers holds the app offline with nothing to show for it: it is bounded
  // here, and reaching the bound aborts it so no socket is left behind. The player's own
  // cancellation (state/net-turn.js) is forwarded to the same signal.
  const FETCH_TIMEOUT_MS = 15000;

  // Once a launch, after the start: the update for the next one. Unchanged (the same ETag) it is not
  // read again; one that fails a check is not kept, nor one for another version. Without anything
  // published the 404 leaves the catalog the build's own. The signal a resolution holds cancels it
  // (state/net-turn.js), so the player's link never waits behind this request.
  async function fetchUpdate(signal, retry = true) {
    // A kept ETag the server no longer honours can refuse the update for good, so a failure with one
    // drops it and reads again without: a stale tag must not keep the app offline.
    const etag = FileSystem.exists(FILE) && FileSystem.exists(TAG) ? FileSystem.readFile(TAG).trim() : "";
    const request = bounded(FETCH_TIMEOUT_MS, signal);
    try {
      // Every mirror in turn: one that cannot be reached is the next one's business, not the end of
      // the update. A mirror that answers carries the whole verdict (304, 404, the body).
      let response = null;
      for (const url of URLS) {
        if (request.cancelled()) return;
        try {
          response = await Http.request(url, { headers: { Accept: "application/json", "User-Agent": "Padrino Store", ...etag ? { "If-None-Match": etag } : {} }, maxBytes: MAX_BYTES, signal: request.signal });
          if (response.status !== 599) break;
          response = null;
        } catch (error2) {
          // No URL object here: the engine builds in far less of the web platform than a browser.
          log(`${/^https?:\/\/([^/?#]+)/.exec(url)?.[1] || url} did not answer (${error2.message}); trying the next`);
          response = null;
        }
      }
      if (!response) throw new Error("no mirror answered");
      if (response.status === 304) {
        log("no change since the kept update");
        return;
      }
      if (response.status === 404) {
        log("no update published");
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.text();
      const update = JSON.parse(body);
      if (!valid(update)) throw new Error("it failed its checks");
      if (update.version !== VERSION) {
        log(`the published update is for ${update.version}, this is ${VERSION}: not kept`);
        return;
      }
      FileSystem.mkdir(DIR, { recursive: true });
      FileSystem.writeFile(`${FILE}.tmp`, body);
      FileSystem.rename(`${FILE}.tmp`, FILE);
      if (response.headers.etag) FileSystem.writeFile(TAG, response.headers.etag);
      log(`kept the update of ${update.generated} (${update.games.length} entries) for the next launch`);
    } catch (error2) {
      log(`not read: ${error2.message}`);
      // The player's own request cancelled this one: nothing to recover from. A deadline that ran
      // out is not a cancellation, and the read is worth one more try without the kept ETag.
      if (retry && etag && !request.cancelled()) {
        try {
          await FileSystem.removeAsync(TAG);
        } catch {
          // A tag that cannot be dropped is still not sent again this round.
        }
        log("dropped the kept ETag and read again without it");
        await fetchUpdate(signal, false);
      }
    } finally {
      request.cancel();
    }
  }

export { applyUpdate, fetchUpdate, loadUpdate, valid };
