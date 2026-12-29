import { useEffect, useState } from 'react';
import { loadList, saveList } from './saved.js';

  // How many parallel connections one download opens (the engine takes 1 to 64): 64 moves a big
  // file fastest, and a console or router that struggles with so many at once can be brought down
  // to 32, 16 or 8 from Settings. Kept in settings.json beside the speed limit, and read by the
  // queue the moment a job is enqueued, so a change applies to the downloads after it and never
  // takes one already running to a different number of ranges in flight.
  var CONNECTIONS = [64, 32, 16, 8];
  var SETTINGS = "settings.json";
  var saved = loadList(SETTINGS, "settings").connections;
  var connections = CONNECTIONS.includes(saved) ? saved : 64;
  var listeners = /* @__PURE__ */ new Set();
  function setConnections(value) {
    if (!CONNECTIONS.includes(value)) return;
    connections = value;
    const { connections: _old, ...settings } = loadList(SETTINGS, "settings");
    // 64 is what the app opens every download with, so choosing it again takes the key out:
    // settings.json holds only a choice the player actually made, like the speed limit's 0.
    saveList(SETTINGS, "settings", value === 64 ? settings : { ...settings, connections: value });
    for (const listener of listeners) listener(value);
  }
  // What the queue hands to the engine at the next enqueue.
  function currentConnections() {
    return connections;
  }
  function useConnections() {
    const [value, setValue] = (0, useState)(connections);
    (0, useEffect)(() => {
      listeners.add(setValue);
      return () => {
        listeners.delete(setValue);
      };
    }, []);
    return value;
  }

export { CONNECTIONS, currentConnections, setConnections, useConnections };
