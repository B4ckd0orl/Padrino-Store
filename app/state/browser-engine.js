// Which surface a source's check opens: the page drawn inside the app by the console's own WebKit
// (WebBrowser, ps5-react ABI v24) when the engine that draws it came up with the app's start, or the
// PS5's own browser with the capture that reads the link out of it. The engine loads only while the
// app starts (ps5-react native/ps5/web_browser.cpp): a start that could not load it leaves it off
// until the next one, and a start that ended badly leaves it guarded, so until then the check opens
// the PS5's browser by itself and nothing has to be chosen.

import { WebBrowser } from '@ps5-react/core';

  /** The engine's own answer: {state: 'ready' | 'off' | 'guard' | 'failed' | 'unsupported', detail}. */
  function engineStatus() {
    try {
      return WebBrowser.status();
    } catch (error) {
      return { state: 'failed', detail: error.message };
    }
  }
  /** Whether a check can open as a page inside the app right now. */
  function builtInBrowser() {
    return engineStatus().state === 'ready';
  }

export { builtInBrowser, engineStatus };
