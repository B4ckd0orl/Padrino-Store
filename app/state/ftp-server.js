// The FTP server (ftpsrv.elf, bundled in the app folder next to the app): the player turns it on
// from Settings and the payload serves the console's drives on port 2121 with anonymous login, so
// a computer on the same network can copy files to the console while the store is open or after.
//
// The payload is its own process. The store starts it through the payload loader on port 9021
// (Payloads.send) and asks it to stop by leaving a stop file where both processes can see it
// (/data/ps5-react/PPSA99059/ftp.stop). While it serves, the payload keeps ftp.status there with
// the port and every address it answers on, so the row shows where the server really is — and
// the payload takes both files away again when it stops, also when a client kills it with SITE
// KILL. Kept in settings.json as `ftp` only while it is on, like the phone's control page.

import { useEffect, useState } from 'react';
import { FileSystem, Payloads, Platform } from '@ps5-react/core';
import { loadList, saveList } from './saved.js';

const DIR = "/data/ps5-react/PPSA99059";
const STATUS = `${DIR}/ftp.status`;
const STOP = `${DIR}/ftp.stop`;
const PROGRAM = "ftpsrv.elf";
const PORT = 2121;
const SETTINGS = "settings.json";
// How long a start may take before the row says it failed, and a stop before the row lets go.
const START_WAIT_MS = 8000;
const STOP_WAIT_MS = 8000;
const POLL_MS = 1000;

// want: what the player asked for; phase: where the server is in following that wish.
var want = loadList(SETTINGS, "settings").ftp === true;
var phase = want ? "idle" : "off"; // off | idle | starting | running | stopping | error
var hosts = [];
var error = ""; // no-loader | no-answer | failed | stopped
var since = 0; // when the current wait began
var listeners = /* @__PURE__ */ new Set();
var timer = null;

// What ftp.status says, or null when the payload is not serving (no file, or not one it wrote).
function readStatus() {
  try {
    if (!FileSystem.exists(STATUS)) return null;
    const text = String(FileSystem.readFile(STATUS) ?? "");
    const fields = {};
    const list = [];
    for (const line of text.split(/\r?\n/)) {
      const mark = line.indexOf("=");
      if (mark < 1) continue;
      const key = line.slice(0, mark).trim();
      const value = line.slice(mark + 1).trim();
      if (key === "ip" && value) list.push(value);
      else fields[key] = value;
    }
    return { state: fields.state || "", error: fields.error || "", port: Number(fields.port) || PORT, hosts: list };
  } catch {
    return null;
  }
}

// Where a computer on the network opens the server: a LAN address first, never the link-local
// one Windows gives a cable with no network behind it.
function addressOf(list, port) {
  const usable = list.filter((ip) => !ip.startsWith("169.254."));
  const pick = usable.find((ip) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) || usable[0] || "";
  return pick ? `ftp://${pick}:${port}` : "";
}

function notify() {
  for (const listener of listeners) listener();
}

function snapshot() {
  return { enabled: want, phase, url: phase === "running" ? addressOf(hosts, PORT) : "", error };
}

function writeStop() {
  try {
    FileSystem.mkdir(DIR, { recursive: true });
    FileSystem.writeFile(STOP, String(Date.now()), { sync: false });
  } catch (cause) {
    console.log(`[ftp] stop file not written: ${cause.message}`);
  }
}

// Asks the payload loader to run ftpsrv.elf. The old status is taken away first: a status file
// left by a console that was switched off is not a server, and the new payload writes its own as
// soon as it listens. The payload sends any earlier copy of itself away before it serves, so a
// fresh start always ends with one server, the one this store started.
function start() {
  error = "";
  try {
    FileSystem.mkdir(DIR, { recursive: true });
    if (FileSystem.exists(STOP)) FileSystem.remove(STOP);
    if (FileSystem.exists(STATUS)) FileSystem.remove(STATUS);
  } catch (cause) {
    console.log(`[ftp] old status not cleared: ${cause.message}`);
  }
  if (Platform.OS !== "ps5") {
    phase = "error";
    error = "no-loader";
    notify();
    return;
  }
  try {
    Payloads.send({ program: PROGRAM });
  } catch (cause) {
    console.log(`[ftp] payload not sent: ${cause.message}`);
    phase = "error";
    error = "no-loader";
    notify();
    return;
  }
  phase = "starting";
  since = Date.now();
  hosts = [];
  notify();
}

// Leaves the stop file where the payload looks every second. A server that is still starting may
// take the file away once when it begins, so the wish to stop is written again by tick() until
// the server is gone or the wait runs out.
function stop() {
  error = "";
  const existing = readStatus();
  if (!existing && phase !== "starting") {
    phase = "off";
    hosts = [];
    notify();
    return;
  }
  phase = "stopping";
  since = Date.now();
  writeStop();
  notify();
}

function tick() {
  if (!want) {
    if (phase !== "stopping") return;
    const existing = readStatus();
    if (existing) {
      writeStop();
      if (Date.now() - since > STOP_WAIT_MS) {
        // The payload did not answer the stop file: take its files back so the row is not stuck.
        try {
          FileSystem.remove(STATUS);
          FileSystem.remove(STOP);
        } catch {}
        hosts = [];
        phase = "off";
        notify();
      }
    } else if (Date.now() - since > 3000) {
      hosts = [];
      phase = "off";
      notify();
    }
    return;
  }
  // Only the first tick after launch starts the server by itself. A start that failed, or a
  // server that was killed, waits for the player (Off then On, or On again on the error) so a
  // console without the payload loader is not asked every second.
  if (phase === "idle") {
    start();
    return;
  }
  const existing = readStatus();
  if (phase === "starting") {
    if (existing?.state === "running") {
      hosts = existing.hosts;
      phase = "running";
      error = "";
      notify();
      return;
    }
    if (existing?.state === "error") {
      phase = "error";
      error = "failed";
      notify();
      return;
    }
    if (Date.now() - since > START_WAIT_MS) {
      phase = "error";
      error = "no-answer";
      notify();
    }
    return;
  }
  if (phase === "running") {
    if (existing?.state === "running") {
      hosts = existing.hosts;
    } else {
      // Killed by a client (SITE KILL) or gone: the row says so, and Off then On starts it again.
      hosts = [];
      phase = "error";
      error = "stopped";
      notify();
    }
  }
}

function setFtpServer(value) {
  value = Boolean(value);
  // The same wish again does nothing: a second press on On while the server runs must not send
  // the payload a second time (the new copy sends the old one away and drops its transfers).
  // On over an error is the player's retry, and that one goes through.
  if (value === want && !(value && phase === "error")) return;
  want = value;
  const { ftp: _old, ...settings } = loadList(SETTINGS, "settings");
  saveList(SETTINGS, "settings", value ? { ...settings, ftp: true } : settings);
  for (const listener of listeners) listener(value);
  if (value) start();
  else stop();
}

function useFtpServer() {
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    const listener = () => setState(snapshot());
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return state;
}

// The server comes up at launch when the player left it on, and the files are watched for as
// long as the store is open: one look a second at a small file.
if (!timer) timer = setInterval(tick, POLL_MS);
if (want) tick();

export { setFtpServer, useFtpServer };
