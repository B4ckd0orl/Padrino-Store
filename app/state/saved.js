// reconstructed from the esbuild bundle in eboot.bin

import { useEffect, useState } from 'react';
import { SAVED_FILES, isRecord, isStringList, readJSON } from './read-json.js';
import { legacyStateDir, readFrom, stateDir } from './state-dir.js';
import { FileSystem } from '@ps5-react/core';

  var dir = stateDir();
  function loadList(name, what) {
    const valid = SAVED_FILES[name] ?? isStringList;
    // Read wherever an earlier version left it: moving the folder must not cost anyone their
    // settings, their wishlist or their recent games.
    return readJSON(
      FileSystem,
      readFrom([`${dir}/${name}`, `${legacyStateDir()}/${name}`], (path) => FileSystem.exists(path)),
      valid === isRecord ? {} : [],
      valid,
      (message) => console.log(`padrino: ${what}: ${message}`)
    );
  }
  // The marker decides whether the startup notice shows on the next launch, so its write is one
  // of the sync'd ones: a crash right after CONTINUAR must not lose it.
  var SYNCED = /* @__PURE__ */ new Set(["settings.json", "wishlist.json", "notice.json"]);
  // Nothing the screens make comes near this: recent keeps 12 entries, searches 8, saved filters a
  // handful. This is the last gate before the file, so a runaway array (a bug, a corrupt read) is
  // cut to size instead of being written with no end — far above any list a player can build.
  var MAX_LIST = 1000;
  var capped = (list) => Array.isArray(list) && list.length > MAX_LIST ? list.slice(0, MAX_LIST) : list;
  function saveList(name, what, list) {
    try {
      FileSystem.mkdir(dir, { recursive: true });
      FileSystem.writeFile(`${dir}/${name}.tmp`, JSON.stringify(capped(list)), { sync: SYNCED.has(name) });
      FileSystem.rename(`${dir}/${name}.tmp`, `${dir}/${name}`);
    } catch (error2) {
      console.log(`padrino: ${what} not saved: ${error2.message}`);
    }
  }
  function savedList(name, what) {
    let list = capped(loadList(name, what));
    const listeners4 = /* @__PURE__ */ new Set();
    return {
      get: () => list,
      set: (next) => {
        list = capped(next);
        saveList(name, what, list);
        for (const listener of listeners4) listener(list);
      },
      useList: () => {
        const [value, setValue] = (0, useState)(list);
        (0, useEffect)(() => {
          listeners4.add(setValue);
          setValue(list);
          return () => {
            listeners4.delete(setValue);
          };
        }, []);
        return value;
      }
    };
  }

export { loadList, saveList, savedList };
