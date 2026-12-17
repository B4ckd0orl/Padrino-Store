// The titles the console already holds in /user/app: one set of folder names (which are title
// ids), read from the disk the first time something asks and kept until an install or an
// uninstall says otherwise, so a list of thousands of games reads the directory once instead of
// once per card. Off the console (the preview, the tests) the directory is not there: nothing
// reads as installed, and a test primes the set through setInstalledIds.
import { FileSystem } from '@ps5-react/core';

  var ids = null;

  function readInstalled() {
    try {
      return new Set(FileSystem.readDir("/user/app").map((entry) => entry.name));
    } catch {
      return /* @__PURE__ */ new Set();
    }
  }
  // The installed title ids, cached. The first answer off the console is an empty set.
  function installedIds() {
    if (!ids) ids = readInstalled();
    return ids;
  }
  var isInstalledId = (id) => installedIds().has(id);
  // Drops the cache, so the next ask reads the disk again: after the queue installs a package,
  // or when the filter drawer opens and something may have been installed since the last visit.
  function refreshInstalled() {
    ids = null;
  }
  // What a test puts in front of the disk read: null clears it back to the disk.
  function setInstalledIds(names) {
    ids = names == null ? null : new Set(names);
  }

export { installedIds, isInstalledId, refreshInstalled, setInstalledIds };
