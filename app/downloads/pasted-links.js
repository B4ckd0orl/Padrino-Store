// The file links a player pastes into the URL dialog: one paste can carry a whole block from a
// host's page (up to MAX_LINKS). The first link continues the download; the rest wait in the
// job's own reserve — the queue never spends them by itself (the automatic switch to an
// "equivalent" source was removed on 2026-10-16), so replacing an expired link stays a press
// the player makes (DownloadsScreen's "Replace link" row action).

  var MAX_LINKS = 20;
  // Punctuation the paste carries around a link — a comma between two, a quote around one —
  // belongs to the text, not to the address.
  var LEADING = /^["'([{<\s]+/;
  var TRAILING = /[.,;:!?)\]}'">]+$/;
  // A comma the text carries between two links with no space after it splits them apart here:
  // only when what follows starts another address, so a URL whose own path holds a comma
  // (https://host.example/a,b.pkg) stays the one link it is.
  var BETWEEN = /,(?=https?:\/\/)/i;
  function extractLinks(text) {
    const links = [];
    for (const token of String(text ?? "").split(/\s+/)) {
      for (const piece of token.split(BETWEEN)) {
        const link = piece.replace(LEADING, "").replace(TRAILING, "");
        if (!/^https?:\/\//i.test(link)) continue;
        if (!links.includes(link)) links.push(link);
        if (links.length >= MAX_LINKS) break;
      }
      if (links.length >= MAX_LINKS) break;
    }
    // A single link typed without its scheme is still the link it always was: webURL judges it.
    if (!links.length) {
      const plain = String(text ?? "").trim();
      return plain ? [plain] : [];
    }
    return links;
  }
  // What a dialog's submit means for the job's reserve: a fresh block takes the reserve over,
  // while a single link joins the front of it — the rest of the pasted links keep waiting.
  function nextLinks(reserve, submitted) {
    const pool = Array.isArray(reserve) ? reserve : [];
    const list = (Array.isArray(submitted) ? submitted : [submitted]).filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim());
    if (!list.length) return [];
    const rest = list.length > 1 ? list.slice(1) : pool.filter((item) => item !== list[0]);
    return [list[0], ...rest].slice(0, MAX_LINKS);
  }

export { extractLinks, MAX_LINKS, nextLinks };
