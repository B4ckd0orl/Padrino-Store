// What the download button draws for every state a job can be in. Kept out of DownloadLabel's JSX
// so a test can check this list against the states the queue itself uses (status-content.test.mjs):
// a state with no entry here used to take the game page down with it, which is how a game the
// console had already installed closed the store the moment it was opened.

var DISABLED = ["coming-soon", "unavailable", "no-space", "removing"];
var CONTENT = {
  idle: { icon: "download", text: "download.button.idle" },
  unavailable: { icon: "download", text: "download.button.unavailable" },
  // A game the store has no file for yet: said plainly, never offered as a button.
  "coming-soon": { icon: "info", text: "download.button.comingSoon" },
  "awaiting-browser": { icon: "external", text: "download.button.awaiting-browser" },
  "no-space": { icon: "download", text: "download.button.no-space" },
  queued: { icon: "pause", text: "download.button.queued" },
  resolving: { icon: "pause", text: "download.button.pause" },
  connecting: { icon: "pause", text: "download.button.pause" },
  downloading: { icon: "pause", text: "download.button.pause" },
  verifying: { icon: "pause", text: "download.button.verifying" },
  pausing: { icon: "pause", text: "download.button.pausing" },
  extracting: { icon: "pause", text: "download.button.extracting" },
  // The engine writes the last files to disk: nothing left to count, so no percentage either.
  finishing: { icon: "pause", text: "download.button.finishing" },
  extracted: { icon: "circleCheck", text: "download.button.extracted" },
  paused: { icon: "play", text: "download.button.paused" },
  failed: { icon: "download", text: "download.button.failed" },
  // A failure whose saved progress no longer matches the file: only starting over recovers it.
  stale: { icon: "download", text: "download.button.stale" },
  "file-downloaded": { icon: "circleCheck", text: "download.button.file-downloaded" },
  downloaded: { icon: "circleCheck", text: "download.button.downloaded" },
  "installer-required": { icon: "download", text: "download.button.installer-required" },
  installing: { icon: "download", text: "download.button.installing" },
  installed: { icon: "circleCheck", text: "download.button.installed" },
  // A package the console took and installed on its own: the row under it already says so, and the
  // button has to as well — without an entry here the game page crashed on opening it.
  streamed: { icon: "circleCheck", text: "download.button.streamed" },
  "extraction-required": { icon: "circleCheck", text: "download.button.extraction-required" },
  removing: { icon: "delete", text: "download.button.removing" }
};

export { CONTENT, DISABLED, contentFor };

// The entry the button draws for a state: one with no entry of its own (a job an older build left
// on disk) falls back to the plain button, so the game page never closes over a missing state.
function contentFor(status) {
  return CONTENT[status] ?? CONTENT.idle;
}
