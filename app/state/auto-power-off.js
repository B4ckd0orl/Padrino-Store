import { useEffect, useState } from 'react';
import { loadList, saveList } from './saved.js';

  // The console turning itself off once the download queue has been busy and goes quiet
  // (download-queue.js asks Power.requestOff after its own delay). Off unless turned on in
  // settings; kept in settings.json as autoPowerOff only while it is on, like keepPackages.
  var SETTINGS = "settings.json";
  var on = loadList(SETTINGS, "settings").autoPowerOff === true;
  var listeners = /* @__PURE__ */ new Set();
  function autoPowerOff() {
    return on;
  }
  function setAutoPowerOff(value) {
    on = value;
    const { autoPowerOff: _old, ...settings } = loadList(SETTINGS, "settings");
    saveList(SETTINGS, "settings", value ? { ...settings, autoPowerOff: true } : settings);
    for (const listener of listeners) listener(value);
  }
  function useAutoPowerOff() {
    const [current, setCurrent] = (0, useState)(on);
    (0, useEffect)(() => {
      listeners.add(setCurrent);
      return () => {
        listeners.delete(setCurrent);
      };
    }, []);
    return current;
  }

export { autoPowerOff, setAutoPowerOff, useAutoPowerOff };
