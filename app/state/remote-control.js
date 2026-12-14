import { formatBytes } from './size.js';
import { hasStateLabel, shownState, stateLabel } from '../downloads/labels.js';
import { t } from '../i18n/core.js';

// The phone's control page (feature 4.3): while it is on, the console runs the small HTTP
// server `Remote` gives it, publishes what the page shows — the queue's jobs and the page's
// own words, in the player's language — and carries the page's commands back to the queue.
// Everything the page can ask for is a command the console's own screens already run, so the
// page never reaches a file or a setting the player could not reach here. The wiring (which
// server, which queue) lives with the settings row that turns it on; this file takes them.

// What a phone may pause, resume or remove: the same sets the console's own rows work with
// (download-queue.js keeps them as BUSY and COMPLETE), written out here because the queue
// does not export them. A job the console is actively writing is none of the three.
var RUNNING = ["queued", "resolving", "connecting", "downloading", "verifying", "extracting", "installing"];
var RESUMABLE = ["paused", "failed"];
var REMOVABLE = ["paused", "failed", "awaiting-browser", "downloaded", "file-downloaded",
  "installer-required", "installed", "extraction-required", "extracted"];

// The words the page itself shows, read from its own HTML (native/shared/remote.cpp). The
// app owns them, so they arrive in the state it publishes and change with the language.
export function pageTexts() {
  return {
    title: t("remote.pageTitle"),
    status: t("remote.pageStatus"),
    send: t("remote.pageSend"),
    disconnect: t("remote.pageDisconnect"),
    empty: t("remote.pageEmpty"),
    pause: t("remote.pagePause"),
    resume: t("remote.pageResume"),
    remove: t("remote.pageRemove"),
    bye: t("remote.pageBye")
  };
}

// The last path segment of an http(s) address, as the file the queue will write. No URL
// parser: the runtime may not carry one, and the address came from a phone's keyboard.
function fileNameOf(url) {
  const path = /^https?:\/\/[^/?#]+(\/[^?#]*)?(?:[?#]|$)/i.exec(url)?.[1] || "";
  const last = path.split("/").filter(Boolean).pop() || "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // A malformed escape is still a usable file name; the raw segment is taken instead.
  }
  name = name.replace(/[\x00-\x1f/\\]/g, "").trim().slice(0, 200);
  if (!name || name === "." || name === "..") name = "download";
  return name;
}

// One job as the page shows it: its own id and title, how far it is, which of its three
// buttons apply, and the words for where it stands. `progress` is null while the total is
// unknown, and the page draws no bar for it.
function jobView(job) {
  const shown = shownState(job);
  return {
    id: job.id,
    title: job.title,
    progress: job.total ? Math.max(0, Math.min(1, job.written / job.total)) : null,
    running: RUNNING.includes(job.state),
    paused: RESUMABLE.includes(job.state),
    canRemove: REMOVABLE.includes(job.state),
    stateText: hasStateLabel(shown) ? stateLabel(shown) : "",
    detail: job.total ? `${formatBytes(job.written)} / ${formatBytes(job.total)}` :
      job.state === "failed" ? job.error || "" : ""
  };
}

/**
 * The running control: one per process, started and stopped by the settings row.
 * @param {{remote: {start: Function, publish: Function, poll: Function, stop: Function},
 *   queue: () => {snapshot: Function, pause: Function, resume: Function, remove: Function, enqueue: Function},
 *   texts: () => object, roots: () => string[], chosen?: () => string|null,
 *   pkgMode?: () => string, log?: Function,
 *   timers?: {setInterval: Function, clearInterval: Function}, tickMs?: number}} deps
 */
export function createRemoteControl({remote, queue, texts, roots, chosen, pkgMode, log = (line) => console.log(line),
  timers = globalThis, tickMs = 1000}) {
  var served = null;      // {url, token} once the server is listening
  var timer = null;
  var last = "";          // the last JSON published: a page is republished only when it changed
  var status = "waiting"; // waiting: no page on it; connected: one loaded and asking for state
  var error = "";
  var listeners = new Set();

  function snapshot() {
    return {on: Boolean(served), url: served ? served.url : "", status, error};
  }

  function notify() {
    for (const listener of listeners) listener(snapshot());
  }

  // What the page shows now. The queue's own snapshot and the page's words, both gathered at
  // the moment of publishing, so a job never appears with another job's progress.
  function publish() {
    if (!served) return;
    let body;
    try {
      body = JSON.stringify({texts: texts(), jobs: queue().snapshot().map(jobView)});
    } catch (cause) {
      log(`remote control: state not published: ${cause && cause.message}`);
      return;
    }
    if (body === last) return;
    last = body;
    try {
      remote.publish(body);
    } catch (cause) {
      log(`remote control: publish failed: ${cause && cause.message}`);
    }
  }

  // The phone's own commands: the queue methods the console's rows call, with the id the page
  // was given. Anything else — a stranger's probe, a body that is not JSON — is dropped here.
  function act(body) {
    let action;
    try {
      action = JSON.parse(body);
    } catch {
      return;
    }
    if (!action || typeof action !== "object") return;
    const q = queue();
    const id = typeof action.id === "string" ? action.id : "";
    if (action.action === "pause" && id) q.pause(id);
    else if (action.action === "resume" && id) q.resume(id);
    else if (action.action === "remove" && id) q.remove(id);
    else if (action.action === "add") add(q, action.url);
  }

  // A link pasted on the phone becomes the job the Downloads screen would make of it: a
  // one-game "catalog" the queue writes from the address alone. The filename routes the file
  // (download-formats.js reads it from there), so no format is declared to disagree with it,
  // and no size is known until the download answers with one. The drive is the one the player
  // picks in settings when it is mounted, else the first one there — the size is unknown, so
  // the room check the Downloads screen does cannot be made here.
  function add(q, value) {
    if (typeof value !== "string") return;
    const url = value.trim();
    if (!/^https?:\/\/[^\s]{1,2048}$/i.test(url)) return;
    const filename = fileNameOf(url);
    const mounted = roots();
    const wanted = typeof chosen === "function" ? chosen() : null;
    const root = mounted.includes(wanted) ? wanted : mounted[0];
    if (!root) return;
    // Where the PKG goes follows the player's own setting (pkg-mode.js), mapped exactly as the
    // Downloads screen maps it. "ask" has no answer to give from a phone, so it takes the
    // queue's own default: try the console first.
    const mode = typeof pkgMode === "function" ? pkgMode() : "";
    const streamMode = mode === "app" ? "here" : mode === "console" ? "console" : void 0;
    q.enqueue({id: "remote", title: filename}, {id: url, url, filename}, root, {streamMode});
  }

  function handle(event) {
    if (event.type === "open") {
      status = "connected";
      notify();
    } else if (event.type === "close") {
      if (status !== "waiting") {
        status = "waiting";
        notify();
      }
    } else if (event.type === "action" && typeof event.body === "string") {
      act(event.body);
    }
  }

  // One turn: whatever the page did since the last turn, then the state it would be served.
  // The page polls every two seconds, so a second of delay on a queue change is invisible.
  function tick() {
    if (!served) return;
    let events;
    try {
      events = remote.poll();
    } catch (cause) {
      log(`remote control: poll failed: ${cause && cause.message}`);
      return;
    }
    for (const event of events) {
      try {
        handle(event);
      } catch (cause) {
        log(`remote control: command failed: ${cause && cause.message}`);
      }
    }
    publish();
  }

  return {
    /** Starts the server and the turn loop; safe to call while already on. */
    start() {
      if (served) return snapshot();
      try {
        served = remote.start();
      } catch (cause) {
        error = String((cause && cause.message) || cause);
        log(`remote control: start failed: ${error}`);
        notify();
        return snapshot();
      }
      error = "";
      status = "waiting";
      last = "";
      timer = timers.setInterval(tick, tickMs);
      publish();
      notify();
      return snapshot();
    },
    /** Stops the server and forgets the page; safe to call while off. */
    stop() {
      if (!served) return snapshot();
      if (timer !== null) timers.clearInterval(timer);
      timer = null;
      served = null;
      status = "waiting";
      last = "";
      error = "";
      try {
        remote.stop();
      } catch (cause) {
        log(`remote control: stop failed: ${cause && cause.message}`);
      }
      notify();
      return snapshot();
    },
    /** The current {on, url, status, error}, handed to every listener now and on each change. */
    snapshot,
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot());
      return () => listeners.delete(listener);
    },
    tick
  };
}
