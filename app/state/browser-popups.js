import { webURL } from './download-sources.js';
import { matchingLink } from './browser-links.js';

  // The engine never opens a window: every window the page asks for arrives as a popup event with
  // its address (ps5-react WebBrowser, native/ps5/web_browser.cpp), and this is what the app does
  // with it. A popup naming the game's own file is the download the click was after, taken like a
  // download event. A window on the page's own origin is that site asking to show itself, so it is
  // followed here: one page stays open, nothing new appears. Everything else is blocked - an
  // advertisement never gets a window - and the address is kept, newest first and bounded, so the
  // screen can offer it to the player by hand.
  var POPUP_LOG_LIMIT = 8;

  function popupDecision(value, options = {}) {
    const { anchor = "", current = "" } = options;
    let address;
    try {
      address = webURL(String(value || ""));
    } catch {
      // An address the parser refuses (javascript:, data:, a stray character) reaches no page and
      // no capture: blocked with nothing to show, since there is nothing safe to offer.
      return { action: "block", url: "" };
    }
    if (matchingLink(address.url, anchor)) return { action: "capture", url: address.url };
    let page;
    try {
      page = webURL(String(current || ""));
    } catch {
      // Without a page to compare against the origin is unknown, and an unknown origin is never
      // followed: the safe reading of a popup is the one that opens nothing.
      return { action: "block", url: address.url };
    }
    if (address.origin === page.origin) return { action: "navigate", url: address.url };
    return { action: "block", url: address.url };
  }

  // The blocked addresses of one page session, newest first, each kept once, at most
  // POPUP_LOG_LIMIT of them: an ad loop cannot grow the list without bound.
  function createPopupLog(limit = POPUP_LOG_LIMIT) {
    const urls = [];
    return {
      record(url) {
        if (typeof url !== "string" || !url) return urls.slice();
        const at = urls.indexOf(url);
        if (at > 0) urls.splice(at, 1);
        if (at !== 0) urls.unshift(url);
        while (urls.length > limit) urls.pop();
        return urls.slice();
      },
      urls: () => urls.slice(),
      clear: () => { urls.length = 0; },
    };
  }

export { POPUP_LOG_LIMIT, createPopupLog, popupDecision };
