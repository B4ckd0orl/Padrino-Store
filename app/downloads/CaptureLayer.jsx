// The capture dialog follows the download, not the screen it was started from. It used to be
// drawn by the game page alone, so a verification that began there vanished the moment the player
// went to Downloads or anywhere else: the job sat on "loading the link" with no dialog, no way out
// and nothing happening (2026-12-18). This layer watches the queue from the app's root and draws
// the dialog of whichever job is in the middle of a capture, whatever screen is on top.

import '../assets/Inter-Regular.ttf';
import { jsx } from 'react/jsx-runtime';
import { useEffect, useState } from 'react';
import { BrowserCaptureDialog } from './BrowserCaptureDialog.jsx';
import { PageBrowser } from './PageBrowser.jsx';
import { downloadQueue } from '../state/downloads.js';

  // A capture the console is holding the browser for outranks a job waiting for a typed link: the
  // live one is what the player has to see first. The page inside the app (captureState "page") is
  // the live one of its own kind: it is where the check is being passed right now.
  var ACTIVE = ["preparing", "capturing", "validating", "confirm", "page"];
  function captureJobOf(jobs) {
    for (const state of ACTIVE) {
      const found = jobs.find((job) => job.captureState === state);
      if (found) return found;
    }
    return jobs.find((job) => job.captureState) || null;
  }
  function CaptureLayer() {
    const [job, setJob] = (0, useState)(null);
    (0, useEffect)(() => {
      try {
        return downloadQueue().subscribe((jobs) => setJob(captureJobOf(jobs)));
      } catch (failure) {
        // The queue could not be reached: without this line the dialog simply never appears and a
        // capture sits on "preparing" with no visible way out (2026-12-28).
        console.log(`[capture-layer] the queue is not watching captures: ${failure.message}`);
        return void 0;
      }
    }, []);
    return job ? job.captureState === "page" ? /* @__PURE__ */ (0, jsx)(PageBrowser, { job }, job.id) : /* @__PURE__ */ (0, jsx)(BrowserCaptureDialog, { job }, job.id) : null;
  }

export { CaptureLayer };
