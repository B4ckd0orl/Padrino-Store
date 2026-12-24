// A link the player pastes (the Downloads screen's link box; the phone's control page builds its
// own job the same way in remote-control.js): a download that belongs to no catalog entry, named
// and routed by the address alone.
//
// The file name routes the file: download-formats.js reads the kind from it, and .pkg and .fpkg
// are the same to it — both go to the console's installer. Where a package goes follows the
// player's PKG setting (pkg-mode.js), mapped exactly as the game page maps it; any other file is
// downloaded here. The drive is the one the player picked in settings when it is mounted, else
// the first one there. No size is known until the host answers with one.

import { t } from '../i18n/core.js';
import { MAX_LINKS } from '../downloads/pasted-links.js';

var ADDRESS = /^https?:\/\/[^\s]{1,2048}$/i;

// The last path segment of an http(s) address, as the file the queue will write. No URL
// parser: the runtime may not carry one, and the address came from a phone's keyboard or a paste.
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

// The job's game key, made from the address: the same link pressed twice is the same job, while
// another link gets its own key, so two addresses that end in the same file name are two
// downloads and the queue refuses the second name as it does for any other game.
function linkKey(url) {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `link:${(hash >>> 0).toString(36)}`;
}

// Queues the first pasted link as a download; the links after it wait as the job's spares for
// "Replace link" (the same reserve a pasted block fills on a failed catalog download). Throws a
// message the dialog can show when there is nothing to download or the first link is not an
// http(s) address.
function enqueueLink(queue, { links, root, streamMode }) {
  const list = (Array.isArray(links) ? links : [links])
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
  if (!list.length) throw new Error(t("downloads.addLinkEmpty"));
  if (!ADDRESS.test(list[0])) throw new Error(t("downloads.addLinkInvalid"));
  const url = list[0];
  const filename = fileNameOf(url);
  const id = queue.enqueue({ id: linkKey(url), title: filename }, { id: url, url, filename, provider: "Link" }, root, { streamMode });
  const spares = list.slice(1).filter((item) => ADDRESS.test(item) && item !== url).slice(0, MAX_LINKS - 1);
  if (spares.length && typeof queue.holdLinks === "function") queue.holdLinks(id, spares);
  return id;
}

// A job from the store's online sources (state/web-games.js): the game key is made from the
// source and the address, so pressing the same mirror twice is the same job. Every job is a
// direct download: clicking a mirror queues it and the queue resolves it with its own HTTP,
// without opening the console browser or waiting for a page check (state/download-queue.js,
// resolveWeb). `mirrors` carries the other download buttons of the same row; the queue tries
// them in turn when the chosen one cannot be read without a browser.
function webKey(provider, url) {
  const text = `${provider || "Web"}:${url}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `web:${(hash >>> 0).toString(36)}`;
}

// The name a web download is saved as: the game's title made safe for a file name, with the
// extension that routes it (pkg for the FPKG sites, bin for a page whose file is not known:
// the queue's header check then sorts an archive from a package).
function safeFileName(name, extension) {
  let base = String(name || "").replace(/[^\w\- .()+\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120).trim();
  if (!base || base === "." || base === "..") base = "Game";
  return `${base}.${extension || "bin"}`;
}

function enqueueWeb(queue, { url, filename, title, titleId, provider, root, streamMode, mirrors }) {
  if (!ADDRESS.test(String(url || ""))) throw new Error(t("downloads.addLinkInvalid"));
  const release = { id: url, url, filename: filename || fileNameOf(url), provider: provider || "Web", web: true };
  if (titleId) release.titleId = String(titleId).toUpperCase();
  // The other mirrors of the row, as { url, provider } (a plain string keeps this job's provider):
  // the first four, no duplicates, never the job's own address. They are spares the queue tries by
  // itself, not links the player has to paste.
  const spares = [];
  const seen = new Set([url]);
  for (const item of Array.isArray(mirrors) ? mirrors : []) {
    const entry = typeof item === "string" ? { url: item } : (item || {});
    const spare = String(entry.url || "").trim();
    if (!ADDRESS.test(spare) || seen.has(spare)) continue;
    seen.add(spare);
    spares.push({ url: spare, provider: entry.provider || release.provider });
    if (spares.length >= 4) break;
  }
  if (spares.length) release.mirrors = spares;
  return queue.enqueue(
    { id: webKey(provider || "Web", url), title: title || release.filename, titleId: release.titleId || "" },
    release,
    root,
    { streamMode }
  );
}

export { enqueueLink, enqueueWeb, fileNameOf, linkKey, safeFileName, webKey };
