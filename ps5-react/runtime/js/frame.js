// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
const callbacks = new Set();
let batch = run => run();

// A callback that throws must not end the console. __ps5ReactFrame is called from
// ps5_react_frame (native/shared/host_api.cpp), which treats an exception as a dead loop and
// asks the host to quit — the shutdown every v1.90 crash report ends in, with "frame callback
// exception" and the message itself dropped by the host. Each callback therefore runs behind a
// catch that writes the failure to the log sink instead of letting it ride out, and the batch
// (React's unstable_batchedUpdates, which flushes queued render work when run() returns) is
// wrapped too: a screen that throws with no boundary above it fails inside that flush.
// A callback failing every frame would bury the line under 60 copies a second, so only the
// first three occurrences of the same failure are printed.
const failures = new Map();
function report(where, error) {
  const message = String((error && error.message) || error);
  const count = (failures.get(message) || 0) + 1;
  failures.set(message, count);
  if (count <= 3) console.error(`[frame] ${where} callback failed (${count}/3): ${message}`);
}

// Hosts call this once per frame, after the pump and before the commit, with the time the frame
// advances: on the PS5 a whole number of vblanks. Motion stepped here moves once per presented frame;
// a timer drifts against the display and skips or doubles frames.
// Batched callbacks share one render. Unbatched callbacks split that batch and run after it, which
// lets image delivery measure each synchronous React commit before deciding whether to continue.
// The frame always ends in a batch, even an empty one: leaving it flushes React work the pump left
// queued, and without it a press waits a frame (the starter self-test fails).
globalThis.__ps5ReactFrame = elapsedMs => {
  let pending = [];
  const flush = () => {
    const callbacksToRun = pending;
    pending = [];
    try {
      batch(() => {
        for (const callback of callbacksToRun) {
          try {
            callback(elapsedMs);
          } catch (error) {
            report('frame', error);
          }
        }
      });
    } catch (error) {
      report('frame', error);
    }
  };
  for (const entry of callbacks) {
    if (entry.batched) pending.push(entry.callback);
    else {
      if (pending.length) flush();
      try {
        entry.callback(elapsedMs);
      } catch (error) {
        report('unbatched frame', error);
      }
    }
  }
  flush();
};

/** Internal: runs each frame's callbacks inside `batcher(run)`; index.js installs React's. */
export function setFrameBatcher(batcher) {
  batch = batcher;
}

/**
 * Internal: call `callback(elapsedMs)` every frame until the returned function is called.
 * @param {(elapsedMs: number) => void} callback
 */
export function onFrame(callback) {
  return subscribe(callback, true);
}

/** Internal: call outside the React frame batch so synchronous work can be measured. */
export function onFrameUnbatched(callback) {
  return subscribe(callback, false);
}

function subscribe(callback, batched) {
  const entry = {callback, batched};
  callbacks.add(entry);
  return () => { callbacks.delete(entry); };
}
