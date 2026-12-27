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
  function saveList(name, what, list) {
    try {
      FileSystem.mkdir(dir, { recursive: true });
      FileSystem.writeFile(`${dir}/${name}.tmp`, JSON.stringify(list), { sync: SYNCED.has(name) });
      FileSystem.rename(`${dir}/${name}.tmp`, `${dir}/${name}`);
    } catch (error2) {
      console.log(`padrino: ${what} not saved: ${error2.message}`);
    }
  }
  function savedList(name, what) {
    let list = loadList(name, what);
    const listeners4 = /* @__PURE__ */ new Set();
    return {
      get: () => list,
      set: (next) => {
        list = next;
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
