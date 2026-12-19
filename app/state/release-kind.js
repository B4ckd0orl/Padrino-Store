// What a release row actually is. The catalog carried this in `label` all along — "UPDATE - …",
// "DLC - …", "PATCH - …", "4.xx BackPort - …" — while `category` says "game" for every one of the
// 38.726 rows, so the store showed a flat list of links and hid the DLC it could not name.
//
// Pure logic: no React, no fs. The game sheet groups by what this returns.

// Backport / patch words: the same game, made to run on older firmware. Never a separate install
// the player has to choose — it is a property of the file.
var BACKPORT = /\bbackport\b|\bback\s*port\b/i;
var PATCH = /\bpatch\b|\bfix\b|\binfo\s*fix\b/i;
var UPDATE = /\bupdate\b/i;
var DLC = /\bdlc(?:s)?\b/i;
// The rule release-sets.js already uses: a label naming the game as well ("Game (DLCs)",
// "Game + DLC", "… incl") is the game, so it is not a DLC of it. Kept identical on purpose.
var NAMES_THE_GAME = /\b(?:game|full)\b|\+\s*(?:all\s+)?DLCs?\b|\bwith\s+(?:all\s+)?DLCs?\b|\bincl/i;

/**
 * @param {{label?: string, filename?: string, version?: string, category?: string}} release
 * @returns {'base' | 'update' | 'dlc' | 'patch'}
 */
function kindOf(release = {}) {
  const label = String(release.label || '');
  // The label is where the scene names what a file is; the filename is the fallback.
  const text = [label, release.filename, release.version].filter(Boolean).join(' ');
  if (BACKPORT.test(text) && !UPDATE.test(text)) return 'base';
  if (DLC.test(label || text) && !NAMES_THE_GAME.test(label || text)) return 'dlc';
  // "GAME v1.01" is the game with its version named, not an update: only the word "Update" says so.
  if (UPDATE.test(text)) return 'update';
  if (PATCH.test(text)) return 'patch';
  return 'base';
}

export { kindOf };
