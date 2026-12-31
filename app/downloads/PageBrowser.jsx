// A source's check opened as a page the console's WebKit draws and the controller drives
// (WebBrowser), in the app's own frame: the player passes the check here instead of the PS5's
// browser, and every link the page offers goes to the queue, which takes it like the player's own
// pasted link — named for this game, the file rather than a page, the size this download waits for
// (state/download-queue.js checkPastedLink). A window the page asks for never opens: the engine
// only reports its address, and state/browser-popups.js says which is the file, which is the page
// itself and which is an advertisement. When the engine cannot show the page at all, the PS5's
// browser takes the check over (queue.openBrowser with fallback), as it did before this page.

import '../assets/Inter-Regular.ttf';
import { useEffect, useRef, useState } from 'react';
import { FocusScope, Image, Path, Svg, Text, View, WebBrowser, useControllerEvents } from '@ps5-react/core';
import { useT } from '../i18n/index.js';
import { debug } from '../state/debug-log.js';
import { captureAnchor, eventLinks, matchingLink } from '../state/browser-links.js';
import { createPopupLog, popupDecision } from '../state/browser-popups.js';
import { webURL } from '../state/download-sources.js';
import { downloadQueue } from '../state/downloads.js';
import { ButtonHints } from '../ui/ButtonHints.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Spinner } from '../ui/Spinner.jsx';
import { colors } from '../ui/colors.js';

  var FONT = { fontFamily: "Inter-Regular" };
  var FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 };
  // The page is 1280x720 and shown at 1600x900 between the header and the button hints: the
  // screen is 1920x1080, so 160 of margin sits on each side and 96 above, 84 below (96 + 900).
  var PAGE = { left: 160, top: 96, width: 1600, height: 900 };
  // Pointer speed at full stick, in page pixels per second: slow near the centre for a checkbox,
  // quick at the edge for the other side of the page (curve below).
  var SPEED = 900;
  var SCROLL = 1300;
  var STEP = 240;
  // A frame that took longer than this slows the pointer for a moment instead of making it jump.
  var LONGEST = 34;
  // How often the page hears where the pointer is: each time it may repaint what is under it.
  var TELL = 33;
  var HINTS = [
    { button: "ls", label: "hints.pointer" },
    { button: "cross", label: "hints.select" },
    { button: "rs", label: "hints.scroll" },
    { button: "l1", label: "hints.back" },
    { button: "triangle", label: "hints.reload" },
    { button: "circle", label: "hints.close" }
  ];
  var curve = (value) => value * Math.abs(value);
  var hostOf = (url) => {
    try {
      return webURL(url).host;
    } catch {
      return "";
    }
  };

  // The pointer moves every frame on its own, so the page's frame around it is not rendered again.
  function Cursor({ control }) {
    const [at, setAt] = useState({ x: 640, y: 360, down: false });
    control.current = setAt;
    const scale = PAGE.width / 1280;
    return (
      <View style={{ position: "absolute", left: Math.round(at.x * scale) - 5, top: Math.round(at.y * scale) - 4, width: 36, height: 40, opacity: at.down ? 0.75 : 1 }}>
        <Svg width={36} height={40} viewBox="0 0 18 20">
          <Path d="M1 1v14l3.6-3.2 2.5 5.4 2.5-1.1-2.5-5.3h4.9Z" fill={colors.fg} stroke={colors.accent} strokeWidth={1.4} strokeLinejoin="round" />
        </Svg>
      </View>
    );
  }

  function PageBrowser({ job }) {
    const t = useT();
    const [image, setImage] = useState("");
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [note, setNote] = useState("");
    const [host, setHost] = useState(() => hostOf(job.browserUrl));
    const [blocked, setBlocked] = useState(0);
    // The page handle WebBrowser.open returned, the address popups are judged against, the links
    // already offered to the queue (taken or refused once each) and the offers running now: all
    // refs, so the listener and the controller drive the same page this render opened.
    const open = useRef(null);
    const current = useRef(job.browserUrl);
    const offered = useRef(new Set());
    const chain = useRef(Promise.resolve());
    const log = useRef(createPopupLog()).current;
    const pointer = useRef(null);
    const anchor = captureAnchor(job.titleId);
    // Where the pointer stands in the page's own 1280x720, and what the page has heard of it.
    const at = useRef({ x: 640, y: 360, scroll: 0, down: false, told: true, since: 0 });
    const show = () => pointer.current?.({ x: at.current.x, y: at.current.y, down: at.current.down });

    // Links the page offers go to the queue one at a time: the first it takes wins (the job leaves
    // "awaiting-browser" and this layer unmounts, closing the page), a refusal just passes on to
    // the next link and shows what the queue said.
    const offer = (links) => {
      const fresh = links.filter((link) => typeof link === "string" && link && !offered.current.has(link));
      for (const link of fresh) offered.current.add(link);
      if (!fresh.length) return;
      chain.current = chain.current.then(async () => {
        for (const link of fresh) {
          if (!open.current) return;
          try {
            await downloadQueue().continueWithLinks(job.id, [link]);
            return;
          } catch (error) {
            debug(`[page-browser] the page offered a link the queue refused: ${error.message}`);
            if (open.current) setNote(error.message);
          }
        }
      });
    };
    // The PS5's browser takes the check over when this one cannot show the page: the capture armed
    // there reads the link out of it, as it did before this page existed.
    const fallback = (reason) => {
      debug(`[page-browser] ${reason}; the PS5's browser takes the check`);
      const page = open.current;
      open.current = null;
      try {
        page?.close();
      } catch (error) {
        debug(`[page-browser] the page would not close: ${error.message}`);
      }
      try {
        downloadQueue().cancelBrowserCapture(job.id);
        downloadQueue().openBrowser(job.id, { fallback: true });
      } catch (error) {
        debug(`[page-browser] the PS5's browser did not open: ${error.message}`);
      }
    };

    useEffect(() => {
      const seen = (event) => {
        if (event.type === "frame") return setImage(event.image);
        if (event.type === "loading") {
          setNote("");
          setLoading(true);
          return setFailed(false);
        }
        if (event.type === "loaded") return setLoading(false);
        if (event.type === "failed") {
          setLoading(false);
          return setFailed(true);
        }
        if (event.type === "page") {
          // The newest address is the page's own (native/ps5/web_browser.cpp): popups are judged
          // against it from now on, and the page itself is offered only when it is a file link —
          // an ordinary page is just where the player has arrived.
          // An event without its list is no links, never a throw (browser-links.js): the bridge
          // is allowed to deliver a page or download event with none.
          const [own, ...trail] = eventLinks(event);
          if (!own) return;
          current.current = own;
          setHost(hostOf(own));
          if (matchingLink(own, anchor)) offer([own, ...trail]);
          return;
        }
        if (event.type === "download") return offer([event.url, ...eventLinks(event)]);
        if (event.type === "popup") {
          const decision = popupDecision(event.url, { anchor, current: current.current });
          if (decision.action === "capture") return offer([decision.url]);
          // One page stays open: a window of the page itself is followed in it, not beside it.
          if (decision.action === "navigate") {
            current.current = decision.url;
            setHost(hostOf(decision.url));
            return open.current?.navigate(decision.url);
          }
          if (decision.url) log.current.record(decision.url);
          return setBlocked((count) => count + 1);
        }
        if (event.type === "crashed") return void fallback(event.error || "its process ended");
      };
      try {
        // The listener runs on the frame, where the host treats an exception as a dead loop: one
        // event that refuses is dropped and said, never fatal (offer, navigate and the rest).
        open.current = WebBrowser.open(job.browserUrl, (event) => {
          try {
            seen(event);
          } catch (error) {
            debug(`[page-browser] the page event failed: ${error.message}`);
          }
        });
      } catch (error) {
        fallback(error.message);
      }
      return () => {
        const page = open.current;
        open.current = null;
        // Same frame, same rule as the fallback above: a page that refuses to close is said and
        // skipped, never a reason for the host to quit.
        try {
          page?.close();
        } catch (error) {
          debug(`[page-browser] the page would not close: ${error.message}`);
        }
      };
    }, []);

    // The controller drives the page: the left stick moves the pointer, cross clicks it, the right
    // stick and the d-pad scroll, L1 goes back and triangle reloads. Circle is left to the focus
    // scope below, which closes the page; a press over the header or a dialog is not a click in it.
    const drive = (event) => {
      const page = open.current;
      if (!page) return;
      if (event.type === "press") {
        if (event.button === "cross") {
          at.current.down = true;
          // The page may not have heard of the last step yet.
          if (!at.current.told) page.move(at.current.x, at.current.y);
          at.current.told = true;
          page.press(true, at.current.x, at.current.y);
          show();
        } else if (event.button === "triangle") page.reload();
        else if (event.button === "l1") page.back();
        else if (event.button === "up" || event.button === "down") page.scroll(at.current.x, at.current.y, 0, event.button === "down" ? STEP : -STEP);
        return;
      }
      if (event.type === "release") {
        if (event.button === "cross" && at.current.down) {
          at.current.down = false;
          page.press(false, at.current.x, at.current.y);
          show();
        }
        return;
      }
      if (event.type !== "frame") return;
      const seconds = Math.min(event.elapsedMs, LONGEST) / 1e3;
      const x = Math.max(0, Math.min(page.width - 1, at.current.x + curve(event.state.leftX) * SPEED * seconds));
      const y = Math.max(0, Math.min(page.height - 1, at.current.y + curve(event.state.leftY) * SPEED * seconds));
      if (x !== at.current.x || y !== at.current.y) {
        at.current.x = x;
        at.current.y = y;
        at.current.told = false;
        show();
      }
      at.current.since += event.elapsedMs;
      if (!at.current.told && at.current.since >= TELL) {
        at.current.told = true;
        at.current.since = 0;
        page.move(at.current.x, at.current.y);
      }
      at.current.scroll += curve(event.state.rightY) * SCROLL * seconds;
      if (Math.abs(at.current.scroll) >= 4) {
        const step = Math.trunc(at.current.scroll);
        at.current.scroll -= step;
        page.scroll(at.current.x, at.current.y, 0, step);
      }
    };
    // A refusal from the page handle runs on the frame, and the host treats an exception there as a
    // dead loop it has to quit: the page drives itself, so one call that fails is skipped, not
    // fatal, and the reason is said (state/debug-log.js debug).
    useControllerEvents((event) => {
      try {
        drive(event);
      } catch (error) {
        debug(`[page-browser] the controller event failed: ${error.message}`);
      }
    }, { frames: true });

    // The queue can be gone by the time the page closes (find() refuses a job no longer queued),
    // and this runs on the frame: a refusal here is said and skipped, never fatal.
    const close = () => {
      try {
        downloadQueue().cancelBrowserCapture(job.id);
      } catch (error) {
        debug(`[page-browser] the capture could not be cancelled: ${error.message}`);
      }
    };
    return (
      <FocusScope trap autoFocus onBack={() => {
        close();
        return true;
      }}>
        <View focusable autoFocus onPress={() => {}} style={{ ...FILL, zIndex: 60, backgroundColor: colors.canvas }}>
          <View style={{ position: "absolute", left: PAGE.left, top: 16, width: PAGE.width, height: 72, flexDirection: "row", alignItems: "center", gap: 24 }}>
            <View style={{ width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface2 }}>
              <Icon name="globe" size={26} color={colors.fg} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ ...FONT, fontSize: 24, fontWeight: 600, color: colors.fg, lineHeight: 32, numberOfLines: 1, ellipsizeMode: "tail" }}>{job.title}</Text>
              <Text style={{ ...FONT, fontSize: 20, color: note || failed ? colors.warn : colors.muted, lineHeight: 28, numberOfLines: 1, ellipsizeMode: "tail" }}>
                {note || (failed ? t("browser.failed") : t("browser.help"))}
              </Text>
            </View>
            {blocked ? <Text style={{ ...FONT, fontSize: 20, color: colors.subtle, lineHeight: 28 }}>{t("browser.blocked", { count: blocked })}</Text> : null}
            <View style={{ height: 48, maxWidth: 420, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 9, paddingHorizontal: 18, backgroundColor: colors.surface }}>
              {loading && !failed ? <Spinner size={14} /> : <Icon name="external" size={14} color={colors.muted} />}
              <Text style={{ ...FONT, fontSize: 20, color: colors.fg, lineHeight: 28, numberOfLines: 1, ellipsizeMode: "tail" }}>{host}</Text>
            </View>
          </View>
          <View style={{ position: "absolute", left: PAGE.left, top: PAGE.top, width: PAGE.width, height: PAGE.height, overflow: "hidden", backgroundColor: colors.surface }}>
            {image
              ? <Image imageName={image} layer resizeMode="stretch" style={{ position: "absolute", left: 0, top: 0, width: PAGE.width, height: PAGE.height }} />
              : <View style={{ ...FILL, alignItems: "center", justifyContent: "center", gap: 24 }}>
                <Spinner size={32} />
                <Text style={{ ...FONT, fontSize: 24, color: colors.muted, lineHeight: 36 }}>{t("browser.help")}</Text>
              </View>}
            {image ? <Cursor control={pointer} /> : null}
          </View>
          <View style={{ position: "absolute", left: PAGE.left - 2, top: PAGE.top - 2, width: PAGE.width + 4, height: PAGE.height + 4, borderWidth: 2, borderColor: "#2a2a2f" }} />
          <View style={{ position: "absolute", left: 0, right: 0, bottom: 4 }}>
            <ButtonHints hints={HINTS} />
          </View>
        </View>
      </FocusScope>
    );
  }

export { PageBrowser };
