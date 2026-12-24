// Mods & cheats: the PS5 cheat files the community repositories publish for each title id
// (data/cheats-snapshot.js holds their index), matched to the games in the store and to the
// games installed on this console. A cheat file is a small JSON document (name, title id,
// version, mods[] with the code lines); etaHEN reads them from /data/etaHEN/cheats/json/ and
// matches them to a game by title id + version + file name, so the repository's own file name
// and text are kept exactly as they are.
//
// The pure helpers take their lists (games, installed ids, file entries) as arguments, so the
// node tests run them without a console; the install path takes its Http/FileSystem through
// `options` and defaults to @ps5-react/core's when the app calls it.

import { FileSystem, Http } from '@ps5-react/core';
import { useEffect, useState } from 'react';
import { CHEAT_FILES, CHEAT_SOURCES } from '../data/cheats-snapshot.js';
import { loadList, saveList } from './saved.js';
import { installedIds } from './installed.js';

var CHEAT_DIR = "/data/etaHEN/cheats/json";
var SETTINGS = "settings.json";
var BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var TITLE_ID = /^[A-Z]{4}\d{5}$/;

function titleIdOf(game) {
  return String((game && (game.titleId || game.id)) || "").toUpperCase();
}

// The file name a repository serves, made safe for a local path; etaHEN's own names only use
// letters, digits, dot, dash and underscore, so a real name passes unchanged.
function cheatFileName(file) {
  return String(file || "").replace(/[^A-Za-z0-9._-]/g, "");
}

// "PPSA01284_03.000.005_c25bb643.json" -> { titleId: "PPSA01284", version: "03.000.005" }
function parseCheatFileName(file) {
  var parts = String(file || "").replace(/\.json$/i, "").split("_");
  var titleId = String(parts[0] || "").toUpperCase();
  return { titleId: TITLE_ID.test(titleId) ? titleId : "", version: String(parts[1] || "") };
}

function cheatFiles() {
  return CHEAT_FILES;
}

function filesForTitle(titleId, files) {
  var wanted = String(titleId || "").toUpperCase();
  var list = Array.isArray(files) ? files : CHEAT_FILES;
  return list.filter(function (entry) {
    return String((entry && entry.titleId) || "").toUpperCase() === wanted;
  }).slice().sort(function (a, b) {
    // Newest version first; the same title and version from both repositories keeps a fixed order.
    return String(b.version || "").localeCompare(String(a.version || "")) || String(a.file || "").localeCompare(String(b.file || ""));
  });
}

function cheatFileUrl(entry) {
  var base = CHEAT_SOURCES[entry && entry.source] || CHEAT_SOURCES.rdx;
  return base + encodeURIComponent(cheatFileName(entry && entry.file));
}

// A downloaded cheat file as the section shows it. The repositories' JSON carries `mods` (also
// written `cheats` in some files), each with a name and its memory lines; anything else is kept
// out of the way. Bad JSON or a non-object throws, so a broken file is reported, not installed.
function parseCheatFile(text) {
  var data = JSON.parse(String(text == null ? "" : text));
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Cheat file is not a JSON object.");
  var raw = Array.isArray(data.mods) ? data.mods : Array.isArray(data.cheats) ? data.cheats : [];
  var cheats = [];
  for (var i = 0; i < raw.length; i++) {
    var mod = raw[i] || {};
    var name = String(mod.name || "").trim();
    if (!name) continue;
    var memory = Array.isArray(mod.memory) ? mod.memory : [];
    cheats.push({
      name: name,
      hint: typeof mod.hint === "string" && mod.hint.trim() ? mod.hint.trim() : "",
      type: String(mod.type || ""),
      codes: memory.length
    });
  }
  var id = String(data.id || "").toUpperCase();
  return {
    name: String(data.name || "").trim(),
    titleId: TITLE_ID.test(id) ? id : "",
    version: String(data.version || ""),
    process: String(data.process || ""),
    cheats: cheats,
    credits: Array.isArray(data.credits) ? data.credits.map(String) : []
  };
}

function groupByTitle(files) {
  var list = Array.isArray(files) ? files : CHEAT_FILES;
  var byTitle = {};
  for (var i = 0; i < list.length; i++) {
    var entry = list[i];
    if (!entry || !entry.titleId || !entry.file) continue;
    var key = String(entry.titleId).toUpperCase();
    (byTitle[key] || (byTitle[key] = [])).push(entry);
  }
  for (var title in byTitle) {
    if (Object.prototype.hasOwnProperty.call(byTitle, title)) {
      byTitle[title] = filesForTitle(title, byTitle[title]);
    }
  }
  return byTitle;
}

// Every game in the store that has at least one cheat file, in the catalog's own order when
// `options.order` is not given (the caller sorts). One row per title id: a catalog that lists
// two editions of the same title id shares the one row. `options.hidden(game)` drops hidden
// entries, as the store does.
function gamesWithCheats(games, files, options) {
  var byTitle = groupByTitle(files);
  var skip = options && typeof options.hidden === "function" ? options.hidden : null;
  var rows = [];
  var seen = {};
  var list = Array.isArray(games) ? games : [];
  for (var i = 0; i < list.length; i++) {
    var game = list[i];
    if (!game || (skip && skip(game))) continue;
    var titleId = titleIdOf(game);
    var entries = byTitle[titleId];
    if (!entries || !entries.length) continue;
    if (seen[titleId]) {
      seen[titleId].games.push(game);
      continue;
    }
    seen[titleId] = {
      titleId: titleId,
      name: entries[0].name || game.title || titleId,
      title: game.title || entries[0].name || titleId,
      count: entries.length,
      files: entries,
      game: game,
      games: [game]
    };
    rows.push(seen[titleId]);
  }
  return rows;
}

// The installed title ids (state/installed.js reads /user/app) that have cheat files. Games on
// the console that the store does not list are kept: their name comes from the cheat index.
function installedWithCheats(ids, files) {
  var byTitle = groupByTitle(files);
  var values = [];
  if (ids && typeof ids.forEach === "function") ids.forEach(function (id) { values.push(id); });
  else if (Array.isArray(ids)) values = ids;
  var rows = [];
  var seen = {};
  for (var i = 0; i < values.length; i++) {
    var titleId = String(values[i] || "").toUpperCase();
    if (!TITLE_ID.test(titleId) || seen[titleId]) continue;
    var entries = byTitle[titleId];
    if (!entries || !entries.length) continue;
    seen[titleId] = true;
    rows.push({
      titleId: titleId,
      name: entries[0].name || titleId,
      title: entries[0].name || titleId,
      count: entries.length,
      files: entries
    });
  }
  return rows.sort(function (a, b) {
    return String(a.title || a.name).localeCompare(String(b.title || b.name)) || a.titleId.localeCompare(b.titleId);
  });
}

// A game's own rows: the store's list and the installed list checked against the same index.
function cheatsForGame(game, files) {
  return filesForTitle(titleIdOf(game), files);
}

// ---- reading the repositories -------------------------------------------------------------

// One bounded GET that follows redirects by hand (custom headers turn the transport's own
// redirect handling off, the same way state/web-games.js does it).
async function requestText(http, url) {
  var current = url;
  for (var hop = 0; hop <= 5; hop++) {
    var response = await http.request(current, {
      maxBytes: 2 * 1024 * 1024,
      followRedirects: false,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept": "application/json, text/plain, */*"
      }
    });
    if ([301, 302, 303, 307, 308].indexOf(response.status) >= 0) {
      var location = response.headers && (response.headers.location || response.headers.Location);
      if (!location) throw new Error(`HTTP ${response.status}`);
      if (/^https?:\/\//i.test(location)) current = location;
      else if (location.charAt(0) === "/") current = current.replace(/^(https?:\/\/[^/]+).*$/i, "$1") + location;
      else throw new Error("Invalid redirect.");
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  }
  throw new Error("Too many redirects.");
}

// One cheat file's text and parsed contents. Throws with a readable message on a network or
// format failure so the screen can show it and offer a retry.
async function fetchCheatFile(http, entry) {
  if (!entry || !entry.file) throw new Error("No cheat file.");
  var text = await requestText(http, cheatFileUrl(entry));
  var parsed = parseCheatFile(text);
  return { entry: entry, text: text, name: parsed.name, version: parsed.version || entry.version || "", cheats: parsed.cheats, credits: parsed.credits };
}

// ---- installing to the console ------------------------------------------------------------

var installs = {};
var installListeners = new Set();
var activeInstalls = {};

function installState(titleId) {
  return installs[titleIdOf({ id: titleId })] || null;
}

function setInstall(titleId, next) {
  var key = String(titleId || "").toUpperCase();
  installs[key] = next;
  installListeners.forEach(function (listener) {
    try {
      listener(next);
    } catch (error) {
      console.log(`[cheats] listener failed: ${error.message}`);
    }
  });
}

function subscribeInstalls(listener) {
  installListeners.add(listener);
  return function () {
    installListeners.delete(listener);
  };
}

function useInstallState(titleId) {
  var key = String(titleId || "").toUpperCase();
  var pair = useState(installState(key));
  var state = pair[0];
  var setState = pair[1];
  useEffect(function () {
    setState(installState(key));
    return subscribeInstalls(function (next) {
      if (!next || next.titleId === key) setState(installState(key));
    });
  }, [key]);
  return state;
}

// The cheat files already on the console for a title (the json folder etaHEN reads).
function installedCheatFiles(titleId, fs) {
  var store = fs || FileSystem;
  var found = [];
  var entries = filesForTitle(titleId);
  for (var i = 0; i < entries.length; i++) {
    var name = cheatFileName(entries[i].file);
    if (!name) continue;
    try {
      if (store.exists(CHEAT_DIR + "/" + name)) found.push(entries[i].file);
    } catch (error) {
      // A store without exists (or a path it cannot probe) reads as not installed.
    }
  }
  return found;
}

// Downloads the cheat files of one title and writes them to /data/etaHEN/cheats/json/. Each file
// is written beside its final name and renamed over it, so a stopped install never leaves a
// half-written cheat file for etaHEN to read. `options` may carry `files`, `http`, `fs`; a call
// while the same title is installing shares that run. The result always names what landed and
// what failed: `{ ok, titleId, installed, failed, cheats, cheatCount, error }`.
function installCheats(titleId, options) {
  var opts = options || {};
  var key = String(titleId || "").toUpperCase();
  if (!key || !TITLE_ID.test(key)) {
    return Promise.resolve({ ok: false, titleId: key, installed: [], failed: [], cheats: [], cheatCount: 0, error: "Unknown title id." });
  }
  if (activeInstalls[key]) return activeInstalls[key];
  var entries = Array.isArray(opts.files) ? opts.files : filesForTitle(key, opts.allFiles);
  if (!entries.length) {
    return Promise.resolve({ ok: false, titleId: key, installed: [], failed: [], cheats: [], cheatCount: 0, error: "No cheat files for this game." });
  }
  var http = opts.http || Http;
  var fs = opts.fs || FileSystem;
  setInstall(key, { titleId: key, state: "installing", installed: [], failed: [], cheatCount: 0, error: "", at: Date.now() });
  var run = (async function () {
    var installed = [];
    var failed = [];
    var cheats = [];
    try {
      fs.mkdir(CHEAT_DIR, { recursive: true });
    } catch (error) {
      // The folder may already be there; a real failure shows on the write below.
    }
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var name = cheatFileName(entry && entry.file);
      try {
        if (!name) throw new Error("Bad cheat file name.");
        var text = await requestText(http, cheatFileUrl(entry));
        var parsed = parseCheatFile(text);
        if (!parsed.cheats.length) throw new Error("No cheats in this file.");
        var dest = CHEAT_DIR + "/" + name;
        var temp = dest + ".tmp";
        fs.writeFile(temp, text, { sync: true });
        fs.rename(temp, dest);
        installed.push(name);
        cheats.push(parsed);
      } catch (error) {
        failed.push({ file: (entry && entry.file) || "", error: String((error && error.message) || error) });
      }
    }
    var cheatCount = cheats.reduce(function (total, file) {
      return total + file.cheats.length;
    }, 0);
    var result = {
      ok: installed.length > 0,
      titleId: key,
      installed: installed,
      failed: failed,
      cheats: cheats,
      cheatCount: cheatCount,
      error: failed.length && !installed.length ? failed[0].error : ""
    };
    setInstall(key, {
      titleId: key,
      state: installed.length && !failed.length ? "done" : installed.length ? "partial" : "failed",
      installed: installed,
      failed: failed,
      cheatCount: cheatCount,
      error: result.error,
      at: Date.now()
    });
    delete activeInstalls[key];
    return result;
  })();
  activeInstalls[key] = run;
  return run;
}

// The game page's "download mods & cheats with this game": installs the title's cheat files in
// the background when the setting is on, and never fails the game download that started it.
function installModsFor(game, options) {
  var titleId = titleIdOf(game);
  if (!titleId || !filesForTitle(titleId).length) return Promise.resolve(null);
  return installCheats(titleId, options).catch(function (error) {
    return { ok: false, titleId: titleId, installed: [], failed: [], cheats: [], cheatCount: 0, error: String((error && error.message) || error) };
  });
}

// ---- the "mods with game" setting ---------------------------------------------------------

var modsOn = loadList(SETTINGS, "settings").modsWithGame === true;
var modsListeners = new Set();

function modsWithGame() {
  return modsOn;
}

function setModsWithGame(on) {
  modsOn = Boolean(on);
  var settings = loadList(SETTINGS, "settings");
  var next = {};
  for (var name in settings) {
    if (Object.prototype.hasOwnProperty.call(settings, name)) next[name] = settings[name];
  }
  if (modsOn) next.modsWithGame = true;
  else delete next.modsWithGame;
  saveList(SETTINGS, "settings", next);
  modsListeners.forEach(function (listener) {
    try {
      listener(modsOn);
    } catch (error) {
      console.log(`[cheats] mods listener failed: ${error.message}`);
    }
  });
}

function useModsWithGame() {
  var pair = useState(modsOn);
  var on = pair[0];
  var setOn = pair[1];
  useEffect(function () {
    modsListeners.add(setOn);
    setOn(modsOn);
    return function () {
      modsListeners.delete(setOn);
    };
  }, []);
  return on;
}

// The installed title ids known to state/installed.js, for the screen's "on this PS5" list.
function consoleInstalledIds() {
  return installedIds();
}

export {
  CHEAT_DIR,
  cheatFileUrl,
  cheatFiles,
  cheatFileName,
  cheatsForGame,
  consoleInstalledIds,
  fetchCheatFile,
  filesForTitle,
  gamesWithCheats,
  installCheats,
  installModsFor,
  installState,
  installedCheatFiles,
  installedWithCheats,
  modsWithGame,
  parseCheatFile,
  parseCheatFileName,
  setModsWithGame,
  subscribeInstalls,
  titleIdOf,
  useInstallState,
  useModsWithGame
};
