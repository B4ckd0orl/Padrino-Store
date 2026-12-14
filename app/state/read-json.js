// reconstructed from the esbuild bundle in eboot.bin


  function readJSON(fs, path, fallback, valid = () => true, log2 = console.log) {
    let text;
    try {
      if (!fs.exists(path)) return fallback;
      text = fs.readFile(path);
    } catch (error2) {
      log2(`[saved] ${path} not read: ${error2.message}`);
      return fallback;
    }
    try {
      const value = JSON.parse(text);
      if (!valid(value)) throw new Error("unexpected contents");
      return value;
    } catch (error2) {
      const aside = `${path}.unreadable-${Date.now()}`;
      log2(`[saved] ${path} unreadable (${error2.message}); kept as ${aside}`);
      try {
        fs.rename(path, aside);
      } catch (failure) {
        log2(`[saved] ${path} not moved aside: ${failure.message}`);
      }
      return fallback;
    }
  }
  var isStringList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
  var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  // A saved filter is the catalog's own filters shape (state/catalog.js NO_FILTERS): one list of
  // values per facet and the flags (favorites, hide installed). A facet a later build drops is kept
  // and ignored, one it adds is simply missing; anything else is moved aside like any other
  // unreadable file.
  var isSavedFilters = (value) => Array.isArray(value) && value.every((entry) => isRecord(entry) && Object.entries(entry).every(([key, picked]) => key === "wishlist" || key === "hideInstalled" ? typeof picked === "boolean" : Array.isArray(picked) && picked.every((item) => typeof item === "string")));
  var SAVED_FILES = {
    "settings.json": isRecord,
    "wishlist.json": isStringList,
    "recent.json": isStringList,
    "searches.json": isStringList,
    // The filter drawer's own saved sets (state/saved-filters.js).
    "filters.json": isSavedFilters,
    // The startup notice's own marker: a record with the version that saw it. Registered so
    // loadList accepts it, the same way the old welcome gate kept "qr.json".
    "notice.json": isRecord
  };

export { SAVED_FILES, isRecord, isStringList, readJSON };
