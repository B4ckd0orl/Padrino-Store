// reconstructed from the esbuild bundle in eboot.bin
// MODIFIED: an Archive.org refusal fails over or fails as a dead link instead of asking for the browser.
// MODIFIED: an archive the catalog's password doesn't open is tried with the known release passwords.
// MODIFIED: any provider that needs the console browser (LinkVault's mirrors, Akirabox, Datanodes)
// has its file link captured from the browser, like Vikingfile's.
// MODIFIED: a source that answers HTTP 429 or 5xx (rate-limited or busy, not gone) is asked again by
// itself, 3 minutes later and then 10, instead of failing at once; only a third refusal fails.
// MODIFIED: a file under 1 KB is refused with what the source sent: no game ever comes that small.
// MODIFIED: how many parallel connections a download opens comes from Settings (state/connections.js,
// 64 by default, what this always used here), read when the job is enqueued.

import { INCOMPLETE_PART, STALE_PARTIAL, cause } from '../downloads/errors.js';
import { MAX_LINKS } from '../downloads/pasted-links.js';
import { t } from '../i18n/core.js';
import { archivePassword } from './archive-password.js';
import { currentConnections } from './connections.js';
import { debug } from './debug-log.js';
import { BrowserRequired, archiveRefusal, cancellation, createSourceResolver, sourceKind, webURL } from './download-sources.js';
import { SourceCooldown, policyFor } from './retry-policy.js';
import { LINK_PREFIX, captureAnchor, linkForLog, otherSourceLink, validateCapturedLink } from './browser-links.js';
import { builtInBrowser } from './browser-engine.js';
import { readJSON } from './read-json.js';
import { releaseAwake, requestAwake } from './keep-awake.js';
import { finishedHeaders, inspectHeaders, optionalHeaders } from './archive-headers.js';
import { mountedImages, shadowRequest, within2 } from './shadowmount.js';
import { MARGIN2, spaceShortfall, stillNeeded } from './space.js';
import { deletesPackages } from './package-cleanup.js';
import { formatBytes } from './size.js';
import { VIKING_PAGE_PREFIX, describeVikingCapture, linkPageMetadata, requirePart, validateVikingCapture, vikingLinkPage } from './viking-capture.js';

  var ACTIVE = ["resolving", "connecting", "downloading", "verifying", "extracting", "installing", "pausing"];
  var BUSY = ["queued", ...ACTIVE];
  var COMPLETE = ["downloaded", "file-downloaded", "installer-required", "installed", "extraction-required", "extracted"];
  // A busy answer is a wait, not a dead link: the host is rate-limiting (429) or briefly failing
  // (5xx), so the queue asks again by itself after BUSY_RETRY_DELAYS, and only a third refusal
  // fails for the player to pick another source. The wait itself is "queued" with a retryAt clock.
  var BUSY_ANSWER = /HTTP (?:429|5\d\d)\b/;
  var BUSY_RETRY_DELAYS = [3 * 60e3, 10 * 60e3];
  // No game, archive or package of any kind is this small: a file under it is the host's error page,
  // an empty body or a redirect stub, and it is refused with the raw answer instead of finishing.
  var TINY_FILE_BYTES = 1024;
  var ADOPTED = "A partial download from another source holds this name. Retry starts over and replaces it, or resume it from its original source.";
  var DELETED = "Its partial files were deleted. Restart to download it again, or remove it.";
  var REMOVAL_CUT = "The app closed while deleting its files. Delete it again.";
  // Datanodes' dlproxy.uk gateway (FileKeeper's files too) can answer every range HTTP 503 with
  // Retry-After: 60 for a while. The engine honours it, with its connections down to a few, and the
  // download sits at 0 MB/s for minutes; a new transfer of the same link, which Pause and Resume
  // start, goes on at full speed at once (issue #77). So a download from it that gets nothing for
  // STALL_MS starts over by itself, from what it has written. A third start in a row with nothing
  // received asks the source for a new link; past STALL_RESTARTS the engine's own retries decide.
  var STALL_MS = 9e4;
  var STALL_RESTARTS = 10;
  // The passwords the catalog's archives are published with. Some entries name none or the wrong one,
  // so after the catalog's own (or none) these are tried in turn. A wrong or missing password is caught
  // on the archive's headers before anything is written ("RAR archive password is missing.",
  // "Incorrect RAR archive password.", "Incorrect RAR5 archive password."), and a failed attempt leaves
  // no staging behind, so each one costs a moment. They are checked on the console: nothing counts them.
  var KNOWN_PASSWORDS = ["DLPSGAME.COM", "[DLPSGAME.COM]", "www.DLPSGAME.COM", "SuperPSX", "downloadgameps3.com", "hako"];
  var PASSWORD_FAILURE = /archive password|RAR5 password|passphrase/i;
  // A LinkVault page adds its own check and a mirror page before the host's, so a link capture gets
  // the payload's longest window.
  var LINK_CAPTURE_SECONDS = 300;
  // The folder an extraction is written to, and its game's under homebrew: the source's file name
  // without the ".binary" a source of unknown format downloads under. Jobs extracted before used it
  // with that suffix, so ownedPaths claims both.
  var legacyFolderName = (release) => release.filename.replace(/[^a-z0-9_.-]/gi, "_");
  var folderName = (release) => legacyFolderName({ filename: release.filename.replace(/[.](?:binary|bin)$/i, "") });
  // The payload's first pass, before the page opens, fingerprints the links the browser already
  // holds; the task turns "capturing" when it ends (or settles if it fails), and only then may the
  // page open, so no link the page makes is counted as old.
  function armedCapture(task) {
    return new Promise((resolve) => {
      let off = null, settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        off?.();
        resolve();
      };
      off = task.subscribe((snapshot) => {
        if (snapshot.state !== "queued") finish();
      });
      if (settled) off();
      task.done.then(finish, finish);
    });
  }
  // Which source opened the browser, for the log: its provider, and the vault or host it opens.
  function sourceForLog(source2, browserUrl) {
    let host = "?";
    try {
      host = webURL(browserUrl).host;
    } catch {
    }
    return `${source2.provider || sourceKind(source2) || "?"} at ${host}${host.endsWith("link-vault.org") ? " (LinkVault)" : ""}`;
  }
  // A host's web page is kilobytes; a file this big with no known headers is the game itself.
  var WEB_PAGE_BYTES = 4 * 1024 ** 2;
  function durable(fs, stateDir2) {
    try {
      // A folder an earlier run left behind with another credential is not writable once the console
      // frees the process, and then the queue has nowhere to live outside the app's own area. Opening
      // the chain up first is the same repair the download destination gets, and it is what turned
      // "Permission denied" here into a queue that survives a restart.
      for (let depth = 0, at = stateDir2; depth < 4 && at && at !== "/"; depth += 1, at = at.replace(/\/[^/]+$/, "")) {
        try {
          fs.chmod(at, 511);
        } catch {
          // A path we cannot reach is left alone; the probe below says what it means.
        }
      }
      fs.mkdir(stateDir2, { recursive: true });
      // A folder that exists but takes no files (issue #9: every download failed with "Permission
      // denied" before it started) leaves the queue in the app data instead.
      const probe = `${stateDir2}/downloads.probe`;
      fs.writeFile(probe, "", { sync: false });
      fs.remove(probe);
      return true;
    } catch (error2) {
      console.log(`[download-queue] ${stateDir2} unavailable, queue kept in the app data: ${error2.message}`);
      return false;
    }
  }
  function restore(saved) {
    return saved.jobs.slice(0, 32).filter((job2) => {
      const valid = job2?.release?.id && job2.root && job2.artifact?.destination;
      if (!valid) console.log(`[download-queue] dropped an invalid queue entry ${job2?.id ?? ""}`);
      return valid;
    }).map((job2) => {
      delete job2.captureState;
      delete job2.captureError;
      delete job2.captureFile;
      delete job2.fallbacks;
      // Closed while the console was being handed its link: resumed, it downloads here.
      if (job2.state === "installing" && !job2.streaming) return { ...job2, state: "installer-required" };
      delete job2.streaming;
      if (job2.state === "extracting") job2.written = job2.total ?? job2.written;
      if (job2.state === "removing") {
        job2.state = job2.removingFrom ?? "failed";
        job2.error = REMOVAL_CUT;
      }
      delete job2.phase;
      delete job2.removingFrom;
      const interrupted = BUSY.includes(job2.state);
      // A wait for a busy host, or for a source with a policy of its own, starts over when the app
      // opens again (its own clock is not kept): the job is queued as any other is, and busyRetries
      // and cooldownWaits carry how many waits they already had.
      delete job2.retryAt;
      return {
        ...job2,
        state: interrupted ? "paused" : job2.state,
        error: interrupted ? "Interrupted. Resume to continue." : job2.error,
        ...interrupted && job2.state !== "pausing" && { restore: job2.state === "queued" ? "queued" : "running" }
      };
    });
  }
  function createDownloadQueue({
    fs,
    downloads,
    http,
    formats,
    dataDir,
    stateDir: stateDir2 = `${dataDir}/padrino-store`,
    platform,
    notifications,
    power,
    linking,
    sources,
    archives,
    packages,
    releasesOf,
    browserCapture,
    stallMs = STALL_MS,
    // The waits for a busy host (429/5xx), injectable like stallMs so a test can pass seconds.
    busyRetryDelays = BUSY_RETRY_DELAYS,
    // The package helper (pkg-helper.js), whose links keep working once the app has closed; without
    // one, a package the console takes from the app is served by the app itself.
    helper = null,
    wait = (ms) => new Promise((resolve2) => setTimeout(resolve2, ms))
  }) {
    // An older build kept the queue under dataDir/overdrive; its file is still read once and moved.
    const legacy = `${dataDir}/overdrive/downloads.json`;
    const directory = stateDir2 === `${dataDir}/padrino-store` || durable(fs, stateDir2) ? stateDir2 : `${dataDir}/padrino-store`;
    const file = `${directory}/downloads.json`;
    const listeners4 = /* @__PURE__ */ new Set();
    sources ?? (sources = createSourceResolver({ http }));
    const captures = /* @__PURE__ */ new Map();
    // The packages this session serves to the console's own download: rest mode would suspend the app
    // and cut them, so the console stays awake while the app runs with one.
    const serving = /* @__PURE__ */ new Set();
    let jobs = [];
    let active2 = null;
    // The clocks of the waits for a busy host (BUSY_RETRY_DELAYS): each waiting job has one, and it
    // asks the queue to start that job again when its own wait is over.
    const retryTimers = /* @__PURE__ */ new Map();
    let ticks = 0;
    let awake2 = false;
    const modified = (path) => {
      try {
        return fs.stat(path)?.modified ?? 0;
      } catch {
        return 0;
      }
    };
    const candidates = [.../* @__PURE__ */ new Set([file, `${file}.tmp`, legacy])].filter((path) => {
      try {
        return fs.exists(path);
      } catch {
        return false;
      }
    }).sort((a, b) => modified(b) - modified(a));
    let stored = null;
    for (const path of candidates) {
      const saved = readJSON(
        fs,
        path,
        null,
        (value) => value?.version === 1 && Array.isArray(value.jobs),
        (message) => console.log(`[download-queue] ${message}`)
      );
      if (saved) {
        jobs = restore(saved);
        stored = path;
        break;
      }
    }
    const snapshot = () => jobs.map((job2) => ({ ...job2 }));
    const emit2 = () => {
      const busy = captures.size > 0 || serving.size > 0 || jobs.some((job2) => BUSY.includes(job2.state));
      if (busy !== awake2) {
        awake2 = busy;
        // The switch is shared with the compression engine: state the queue's reason through the
        // coordinator so a job finishing elsewhere cannot sleep the console under this one.
        if (busy) requestAwake("downloads", power);
        else releaseAwake("downloads", power);
      }
      const value = snapshot();
      for (const listener of listeners4) listener(value);
    };
    const save = ({ sync = true } = {}) => {
      fs.mkdir(directory, { recursive: true });
      fs.writeFile(`${file}.tmp`, JSON.stringify({ version: 1, jobs }), { sync });
      fs.rename(`${file}.tmp`, file);
    };
    const change = () => {
      save();
      emit2();
    };
    // The packages served to the console's own download (see streamed). Each job keeps its link's token
    // and port, so a later session serves the same URL again and the console's queue, which retries
    // it, reconnects without a second install. What the console has fetched shows on the row; once it
    // has every byte, or after a week, nothing more is served for it.
    const SERVE_FOR_MS = 7 * 24 * 3600e3;
    // id -> "helper" (the payload, which outlives the app) or "app" (the server in this process, which
    // rest mode would cut: the console stays awake for it, see emit2).
    const watched = /* @__PURE__ */ new Map();
    const sentBefore = /* @__PURE__ */ new Map();
    let serveTimer = null, looks = 0;
    const watch = (id, where) => {
      watched.set(id, where);
      if (where === "app") serving.add(id);
    };
    const unwatch = (id) => {
      watched.delete(id);
      serving.delete(id);
      sentBefore.delete(id);
    };
    // The links' progress by token, from each server that serves one; a server that did not answer is
    // left out, and its jobs wait for the next look instead of being dropped.
    const readStats = async () => {
      const byToken = /* @__PURE__ */ new Map(), answered = /* @__PURE__ */ new Set();
      const wanted = new Set(watched.values());
      if (wanted.has("app")) {
        try {
          for (const item of packages.proxyStats()) byToken.set(item.token, item);
          answered.add("app");
        } catch (error2) {
          // The console's own proxy did not answer: its jobs wait for the next look instead of
          // being dropped (same treatment the helper gets below).
          if (looks % 20 === 0) console.log(`[download-queue] the package proxy did not answer: ${error2.message}`);
        }
      }
      if (wanted.has("helper") && helper) {
        try {
          for (const item of await helper.stats()) byToken.set(item.token, item);
          answered.add("helper");
        } catch (error2) {
          if (looks % 20 === 0) console.log(`[download-queue] the package helper did not answer: ${error2.message}`);
        }
      }
      return { byToken, answered };
    };
    const look = async () => {
      const { byToken, answered } = await readStats();
      looks++;
      let shown = false, settled = false;
      for (const [id, where] of [...watched]) {
        if (!answered.has(where)) continue;
        const job2 = jobs.find((item) => item.id === id);
        const entry = job2?.proxy && byToken.get(job2.proxy.token);
        if (!entry) {
          unwatch(id);
          settled = true;
          continue;
        }
        const fetched = Math.min(entry.delivered, entry.total);
        // Every 30 s, how fast the console takes it: the one number that compares this with a
        // download in Padrino Store.
        if (looks % 10 === 0) {
          const before = sentBefore.get(id) ?? { delivered: 0, gets: 0, asked: 0 };
          sentBefore.set(id, { delivered: entry.delivered, gets: entry.gets || 0, asked: entry.asked || 0 });
          // The size of the console's ranges says whether reading ahead of it would help.
          const ranges = (entry.gets || 0) - before.gets;
          const size = ranges > 0 ? `, ${ranges} ranges of ${Math.round(((entry.asked || 0) - before.asked) / ranges / 1024)} KiB on average` : "";
          if (entry.delivered > before.delivered) debug(`[download-queue] ${id}: the console fetched ${formatBytes(entry.delivered - before.delivered)} in 30 s (${((entry.delivered - before.delivered) / 30 / 1048576).toFixed(1)} MB/s) from the ${where === "helper" ? "helper" : "app"}, ${Math.floor(fetched / entry.total * 100)}%${size}`);
        }
        if (fetched >= entry.total) {
          job2.proxy.done = true;
          unwatch(id);
          job2.message = t("downloads.proxyDone");
          debug(`[download-queue] ${id}: the console has fetched every byte (${entry.requests} requests); it installs the rest by itself`);
          settled = true;
          continue;
        }
        const values = { done: formatBytes(fetched), total: formatBytes(entry.total), percent: String(Math.floor(fetched / entry.total * 100)) };
        const message = t(where === "helper" ? "downloads.helperProgress" : "downloads.proxyProgress", values);
        if (message !== job2.message) {
          job2.message = message;
          shown = true;
        }
      }
      if (!watched.size) {
        clearInterval(serveTimer);
        serveTimer = null;
      }
      // Progress is only shown; what changes the job for good is saved.
      if (settled) change();
      else if (shown) emit2();
    };
    const watchServing = () => {
      if (serveTimer || !watched.size) return;
      let busy = false;
      serveTimer = setInterval(() => {
        if (busy) return;
        busy = true;
        look().catch((error2) => console.log(`[download-queue] serving watch: ${error2.message}`)).finally(() => {
          busy = false;
        });
      }, 3e3);
      serveTimer.unref?.();
    };
    // After a restart: every link still being fetched is served again, on its own token and port, by
    // the helper that may still be running, or by a new one, or by the app for a link it served itself.
    const resumeServing = async () => {
      if (platform !== "ps5") return;
      for (const job2 of jobs) {
        const proxy = job2.proxy;
        if (!proxy || proxy.done) continue;
        if (Date.now() - (proxy.since || 0) > SERVE_FOR_MS) {
          proxy.done = true;
          continue;
        }
        try {
          if (proxy.background && helper) {
            const running = await helper.alive();
            const again = await helper.add({ url: proxy.origin, total: proxy.total, file: proxy.file, token: proxy.token });
            if (again.port !== proxy.port) console.log(`[download-queue] ${job2.id}: served again on port ${again.port}, not ${proxy.port}: the console's download cannot reconnect, so Retry it in the PS5's Downloads or download it again`);
            else console.log(`[download-queue] ${job2.id}: ${running ? "the helper is still serving it to the console" : "the helper serves it to the console again after a restart"} (${formatBytes(proxy.total)})`);
            watch(job2.id, "helper");
            job2.message = t("downloads.streamedBackground");
          } else if (!proxy.background) {
            // The app's own server is gone: it was the piece that kept failing. A job this one served is
            // not resumable - the console is fetching an address nothing answers on - so it is dropped
            // from serving and the player is told to start it again, instead of waiting at zero bytes.
            console.log(`[download-queue] ${job2.id}: it was served by the app itself, which no longer serves; start it again`);
            proxy.done = true;
            delete job2.proxy;
            job2.state = "failed";
            job2.error = "This download was handed to the console by an earlier session and cannot be resumed. Start it again.";
            change();
          }
        } catch (error2) {
          console.log(`[download-queue] ${job2.id}: not served again: ${error2.message}`);
        }
      }
      emit2();
      watchServing();
    };
    if (legacy !== file && fs.exists(legacy)) {
      try {
        if (stored === legacy) save();
        fs.rename(legacy, `${legacy}.moved`);
      } catch (error2) {
        console.log(`[download-queue] queue not moved to ${file}: ${error2.message}`);
      }
    }
    if (stored === `${file}.tmp`) {
      try {
        save();
      } catch (error2) {
        console.log(`[download-queue] queue not saved to ${file}: ${error2.message}`);
      }
    }
    void resumeServing();
    // A finished download that stayed a ".binary" before its header check knew PS5 packages and its
    // name was read (issues #24, #42) is routed now, once at launch, as a new one would be: a game
    // image to the homebrew folder for ShadowMount+, a PKG to the packages folder to install. One
    // still unknown, or one an archive after all, is left where it is. A file the host named with no
    // extension at all is in the same case: whatever its type, it is sitting under a name the console
    // cannot route by, so it is offered to the header check too.
    const needsItsType = (path) => {
      const name = String(path || "").split("/").pop();
      if (!name) return false;
      if (/[.](?:binary|bin)$/i.test(name)) return true;
      // Not every dot ends a type: "Juego (v1.02)" carries none the console can route by. Only a
      // short alphanumeric suffix counts as one.
      const suffix = name.includes(".") ? name.split(".").pop() : "";
      return !/^[a-z0-9]{1,7}$/i.test(suffix);
    };
    for (const job2 of jobs) {
      if (job2.state !== "file-downloaded" || job2.artifact?.nextAction !== "downloaded" || !needsItsType(job2.downloadDestination)) continue;
      const before = job2.artifact;
      try {
        if (!fs.exists(job2.downloadDestination)) continue;
        // At launch nothing is downloading yet, so the synchronous read does not wait on the drive.
        route(job2, archives?.inspect?.([job2.downloadDestination]));
        if (!["shadowmount", "installer-required"].includes(job2.artifact.nextAction)) {
          job2.artifact = before;
          continue;
        }
        job2.state = job2.artifact.nextAction === "shadowmount" ? "downloaded" : "installer-required";
        debug(`[download-queue] ${job2.id}: a finished file awaiting its type is now ${job2.downloadDestination}`);
        change();
      } catch (error2) {
        if (!job2.routing) job2.artifact = before;
        console.log(`[download-queue] ${job2.id}: a finished file awaiting its type stays as it is: ${error2.message}`);
      }
    }
    // An archive's image published before 1.0.7 stayed inside "<homebrew>/<name>-extracted/", where
    // ShadowMount+ never looks (issue #42): it moves to the homebrew folder itself, once at launch.
    for (const job2 of jobs) {
      const folder = job2.publishTo;
      const image = job2.artifact?.destination;
      if (job2.state !== "downloaded" || job2.artifact?.nextAction !== "shadowmount" || job2.published || !folder?.endsWith("-extracted") || !image?.startsWith(`${folder}/`)) continue;
      try {
        if (!fs.exists(image)) continue;
        const [target] = publishedImages(job2, [image]);
        if (fs.exists(target)) throw new Error(`${target} already exists`);
        storageIdentity(job2);
        fs.rename(image, target);
        job2.published = [target];
        job2.artifact.destination = target;
        debug(`[download-queue] ${job2.id}: the image moved out of its extraction folder to ${target}`);
        change();
      } catch (error2) {
        console.log(`[download-queue] ${job2.id}: an extracted image stays where it is: ${error2.message}`);
      }
    }
    const find = (id) => {
      const job2 = jobs.find((item) => item.id === id);
      if (!job2) throw new Error("Download is no longer in the queue.");
      return job2;
    };
    // A folder an earlier run created with another credential is not writable once the console frees
    // the process, and every file made under it is refused. Opening the folder up is cheap and turns
    // "Permission denied" into a download; it is what the update already does for the app's own files.
    function openUpPath(directory) {
      for (let depth = 0, at = directory; depth < 4 && at && at !== "/"; depth += 1, at = at.replace(/\/[^/]+$/, "")) {
        try {
          fs.chmod(at, 511);
        } catch {
          // A path we cannot reach is left alone; the caller says what it means.
        }
      }
    }
    const artifactFor = (release, root2) => release.parts ? {
      directory: `${root2}/downloads/sets/${release.filename}`,
      destination: `${root2}/downloads/extracted/${release.filename}`,
      nextAction: "extracted"
    } : formats.artifact(release, root2);
    function restartsAfterStall(job2) {
      // The hosts whose gateway answers every range HTTP 503 for a while: DataNodes and FileKeeper
      // both. Named by kind too, since the resolved URL of a captured link need not be the gateway.
      const source2 = job2.parts ? job2.currentSource : job2.release;
      if (source2 && ["filekeeper", "datanodes"].includes(sourceKind(source2))) return true;
      try {
        return /(?:^|\.)dlproxy\.uk$/.test(webURL(job2.options?.url).host);
      } catch {
        return false;
      }
    }
    function stallWatch(job2, task) {
      const began = Date.now();
      let moved = began, best = -1, gaps = [];
      // A gateway that sends a few seconds and then asks a minute's wait, over and over, never stays
      // quiet for the stall time: FileKeeper's edge01.fetchio.cc sent 6-8 s at 30 MB/s, then HTTP 503
      // with Retry-After 60, and averaged 2.7 MB/s for 106 minutes (issue #77, Elefantex's log). A
      // transfer idle for three quarters of the last 300 s (with the stall time at 90 s) is restarted too.
      const idleWindow = stallMs * 10 / 3, idleGap = stallMs * 2 / 9;
      // FileKeeper's gateway still answered 503 with Retry-After 60 after 96 s at 11 MB/s on sixteen
      // connections, and the download sat out 52 s of it (2026-10-25). Its form gives a new link after a
      // five-second countdown, so 12 s of nothing asks for one instead of waiting the minute; when the
      // first new link brings nothing back either, this download waits the gateway out as before.
      const quickMs = stallMs * 2 / 15;
      const filekeeper = sourceKind(job2.release) === "filekeeper" && !job2.parts;
      const restart = (relink, line) => {
        console.log(`[download-queue] ${job2.id}: ${line}${relink ? ", with a new link from the source" : ""}`);
        if (relink) delete job2.options;
        active2.restarting = true;
        task.cancel();
      };
      return (progress) => {
        const bytes = (progress.received || 0) + (progress.completedBytes ?? progress.written ?? 0);
        // Only a new high counts: a range the engine retries drops `received` back to what the file
        // already holds, and with a plain "changed" test every one of those reset the wait, so a
        // download 503-ing range after range never reached it (issue #77, Narci115's 4.7 MB log).
        if (bytes > best) {
          if (best >= 0 && job2.stalls) {
            debug(`[download-queue] ${job2.id}: receiving again after ${job2.stalls} restart(s)`);
            delete job2.stalls;
          }
          if (best >= 0 && job2.quickRelinkAt) {
            console.log(`[download-queue] ${job2.id}: the new link brought it back ${Math.round((Date.now() - job2.quickRelinkAt) / 1e3)} s after it was asked for`);
            delete job2.quickRelinkAt;
          }
          const now = Date.now();
          if (best >= 0 && now - moved >= idleGap) gaps.push({ at: now, gap: now - moved });
          gaps = gaps.filter((item) => now - item.at < idleWindow);
          best = bytes;
          moved = now;
          const idle = gaps.reduce((sum, item) => sum + item.gap, 0);
          if (active2?.restarting || now - began < idleWindow || idle < idleWindow * 0.75 || !restartsAfterStall(job2)) return;
          if ((job2.idleRestarts || 0) >= STALL_RESTARTS) return;
          job2.idleRestarts = (job2.idleRestarts || 0) + 1;
          // Every second one asks FileKeeper's form for a new link: whether a fresh link or a fresh
          // transfer is what the gateway wants is not known yet, and app.log shows which one helped.
          const relink = job2.idleRestarts % 2 === 0 && sourceKind(job2.release) === "filekeeper";
          restart(relink, `idle ${Math.round(idle / 1e3)} s of the last ${Math.round(idleWindow / 1e3)} s in bursts and waits (${gaps.length} waits); restart ${job2.idleRestarts} of ${STALL_RESTARTS}`);
          return;
        }
        const quiet = Date.now() - moved;
        if (filekeeper && !active2?.restarting && progress.state === "downloading" && quiet >= quickMs && job2.quickRelink !== false) {
          // A new link that went quiet as well: the gateway is not refusing the link, so another one
          // will not help either, and this download waits it out with the rules below.
          if (job2.quickRelinkAt) {
            if (Date.now() - job2.quickRelinkAt >= quickMs * 4) {
              console.log(`[download-queue] ${job2.id}: a new link did not bring it back; waiting FileKeeper's gateway out instead`);
              job2.quickRelink = false;
              delete job2.quickRelinkAt;
            }
          } else if ((job2.quickRelinks || 0) < 30) {
            job2.quickRelinks = (job2.quickRelinks || 0) + 1;
            job2.quickRelinkAt = Date.now();
            restart(true, `nothing received for ${Math.round(quiet / 1e3)} s on FileKeeper's gateway; a new link instead of waiting its minute out (${job2.quickRelinks} of 30)`);
            return;
          }
        }
        if (active2?.restarting || quiet < stallMs || !["connecting", "downloading"].includes(progress.state) || !restartsAfterStall(job2)) return;
        if ((job2.stalls || 0) >= STALL_RESTARTS) return;
        job2.stalls = (job2.stalls || 0) + 1;
        // Only FileKeeper's link comes from a form the app posts again; DataNodes' needs the browser.
        const relink = job2.stalls % 3 === 0 && sourceKind(job2.release) === "filekeeper";
        restart(relink, `nothing received for ${Math.round((Date.now() - moved) / 1e3)} s (connections ${progress.connections || 0}, retries ${progress.retries || 0}); restart ${job2.stalls} of ${STALL_RESTARTS}`);
      };
    }
    // The automatic switch, approved 2026-12-28 — narrower than the one removed on 2026-10-16: it
    // runs only for a source that is certainly gone (HTTP 404/410, or Archive.org's own refusal of
    // a removed item), never for a timeout, a busy host or a browser check, which still stop here
    // for the player to pick. Nothing moves once a byte is on disk, and never for a full drive:
    // the job keeps its own filename and only the source changes (job.fallbacks, game/sources.js
    // fallbacks). Returns true when the job was re-queued on its next equivalent source.
    function failOver(job2, error2) {
      if (job2.written || job2.parts?.some((part) => part.written) || /space|storage|drive|disconnected/i.test(cause(error2.message))) return false;
      while (job2.fallbacks?.length) {
        const next = job2.fallbacks.shift();
        const artifact2 = artifactFor(next, job2.root);
        // Another job (or this one's own files) already owns the name: that row is no way out.
        if (fs.exists(artifact2.destination) || fs.exists(`${artifact2.destination}.part`) || jobs.some((other) => other !== job2 && other.artifact.destination === artifact2.destination)) continue;
        job2.message = t("downloads.switchedSource", { failed: job2.release.provider, next: next.provider });
        job2.release = { ...next };
        job2.artifact = artifact2;
        job2.total = next.sizeBytes || null;
        // Everything the old source resolved or captured belongs to it: the options, the browser
        // route, the part layout (executeSet rebuilds it from the new release) and the retry arms.
        for (const key of ["options", "browserUrl", "directURL", "parts", "partIndex", "currentSource", "downloadDestination", "inspected", "adopted", "capturedLink", "reresolved", "busyRetries", "cooldownWaits", "retryAt", "stalls"]) delete job2[key];
        job2.error = "";
        job2.state = "queued";
        return true;
      }
      return false;
    }
    function reresolve(job2) {
      const source2 = job2.parts ? job2.currentSource : job2.release;
      if ((job2.reresolved || 0) >= 2 || ["direct", "browser", "mocha", "akirabox", "fichier", "datanodes", "buzzheavier", "manifest", "unavailable"].includes(sourceKind(source2))) return false;
      job2.reresolved = (job2.reresolved || 0) + 1;
      delete job2.options;
      if (job2.parts) delete job2.parts[job2.partIndex].options;
      job2.error = "";
      job2.state = "queued";
      return true;
    }
    // Deletes the PKGs the console installed, when settings ask it (on by default): the ones it refused
    // stay to be installed by hand. An archive's extraction folder goes whole once every package in it
    // is installed, its other files with it. Returns the bytes freed; a file that won't go stays.
    async function deleteInstalled(job2, paths, installed) {
      if (!deletesPackages() || !installed.length) return 0;
      const size = (path) => fs.stat(path)?.size || 0;
      const freed = installed.reduce((sum, path) => sum + size(path), 0);
      const folder = job2.packages && installed.length === paths.length && job2.output?.startsWith(`${job2.root}/downloads/extracted/`) ? job2.output : null;
      try {
        if (folder) await fs.removeAsync(folder);
        else for (const path of installed) await Promise.all([path, `${path}.complete`].map((item) => fs.removeAsync(item)));
        console.log(`[download-queue] ${job2.id}: installed, so ${folder || installed.join(", ")} deleted (${freed} bytes)`);
        return freed;
      } catch (error2) {
        console.log(`[download-queue] ${job2.id}: installed, but the PKG was not deleted: ${error2.message}`);
        return 0;
      }
    }
    // Why the console said no: its code is the only thing that names the cause, and its error arrives as
    // "Packages.install <url>: <reason> (0x<code>)". app.log cuts a line at 382 characters, so a signed
    // CDN link filled the line and both the reason and the code went missing exactly when they were
    // wanted (a Wolverine fPKG, 2026-10-25). The link is logged already, masked, on the line before.
    var consoleFailure = (message) => {
      const text = String(message || "");
      const code = text.match(/\(0x([0-9a-zA-Z]+)\)/)?.[1];
      const reason = text.replace(/^Packages\.install\s+\S+:?\s*/i, "").replace(/\s*\(0x[0-9a-zA-Z]+\)\s*$/i, "").trim();
      return `code=0x${code || "none"}${reason ? ` ${reason}` : ""}`;
    };
    async function install(job2) {
      const paths = job2.packages ?? [job2.downloadDestination || job2.artifact.destination];
      const backport = (path) => /backport/i.test(path);
      const installed = [];
      try {
        for (const path of [...paths.filter((path2) => !backport(path2)), ...paths.filter(backport)]) {
          job2.state = "installing";
          job2.written = 0;
          job2.total = null;
          job2.error = "";
          job2.message = "";
          change();
          const task = packages.install({ path, name: job2.title });
          active2.task = task;
          const off = task.subscribe((progress) => {
            job2.written = progress.written || 0;
            job2.total = progress.total ?? null;
            emit2();
          });
          try {
            await task.done;
            installed.push(path);
          } catch (error2) {
            console.log(`[download-queue] install refused ${path}: ${consoleFailure(error2.message)}`);
            if (!backport(path) || paths.every(backport)) throw error2;
          } finally {
            off();
          }
        }
        job2.state = "installed";
        const freed = await deleteInstalled(job2, paths, installed);
        if (freed) job2.packagesDeleted = true;
        job2.message = freed ? t("downloads.installedFreed", { size: formatBytes(freed) }) : t("downloads.installed");
        notifications.show(t("downloads.notice.installed"), job2.title);
      } catch (error2) {
        job2.state = "installer-required";
        // The install's own reason is shown as it is (issue #44): putting the 11.60 limit in its place
        // blamed the firmware on an 11.60 console, whose jailbreak reports a higher one to the title,
        // and hid the usual cause, no payload loader on port 9021, which errors.js turns into "install
        // it by hand". The 11.60 limit is told before the download, in its tips.
        job2.error = error2.message;
        job2.message = t("downloads.installFailed");
      }
      job2.bytesPerSecond = 0;
      delete job2.install;
      change();
    }
    const canInstall = () => Boolean(packages) && platform === "ps5";
    // PKG streaming (issue #50): a plain PKG goes by its link to the console's own download queue, which
    // installs it in the background, with Padrino Store closed too, and with no copy on the drive first.
    // Archives and game images stay here, as does anything the console refuses: that downloads as before.
    // The format is read from the file's first bytes, since most sources name none ("binary").
    var STREAMABLE = ["pkg", "fpkg", "binary"];
    var PKG_PROBE_BYTES = 4096;
    var PS4_CONTENT_ID = /[A-Z]{2}\d{4}-[A-Z]{4}\d{5}_\d{2}-[A-Z0-9]{16}/;
    // How long the console has to start fetching the link before the app leaves it to the console.
    var STREAM_WATCH_MS = 3e4;
    // How big the package is, from the range the host answered with: next to the internal drive's free
    // space, it is the one line that says whether the console had room to take the link at all.
    var packageSize = (headers) => Number(String(headers?.["content-range"] || "").split("/")[1]) || 0;
    async function pkgLink(job2, signal) {
      let url = job2.options.url;
      for (let hop = 0; hop < 5; hop++) {
        const response = await http.request(url, { headers: { Range: `bytes=0-${PKG_PROBE_BYTES - 1}` }, maxBytes: 64 * 1024, signal });
        const location = response.headers.location;
        if (response.status >= 300 && response.status < 400 && /^https?:\/\//i.test(location || "")) {
          url = location;
          continue;
        }
        // A host that ignores the range sends the whole file: the console's downloader needs ranges too.
        if (response.status !== 206) {
          console.log(`[download-queue] ${job2.id}: not streamed, the host answered ${response.status} instead of a range`);
          return null;
        }
        const head = await response.text();
        const ps4 = head.startsWith("\x7FCNT"), ps5 = head.startsWith("\x7FFIH");
        const contentId = ps4 ? head.slice(0, 256).match(PS4_CONTENT_ID)?.[0] : "";
        // Said out loud: a silent decline leaves "downloading it here instead" with no reason next to it.
        if (!ps4 && !ps5) {
          console.log(`[download-queue] ${job2.id}: not streamed, its first bytes are not a PKG`);
          return null;
        }
        if (contentId === void 0) {
          console.log(`[download-queue] ${job2.id}: not streamed, its PS4 header names no content ID`);
          return null;
        }
        return { url, contentId, kind: ps4 ? "PS4" : "PS5", total: packageSize(response.headers), headers: response.headers };
      }
      return null;
    }
    // Why the console said no: its code is the only thing that names the cause, and its error arrives as
    // "Packages.install <url>: <reason> (0x<code>)". app.log cuts a line at 382 characters, so a signed
    // CDN link filled the line and both the reason and the code went missing exactly when they were
    // wanted (a Wolverine fPKG, 2026-10-25). The link is logged already, masked, on the line before.
    var consoleFailure = (message) => {
      const text = String(message || "");
      const code = text.match(/\(0x([0-9a-zA-Z]+)\)/)?.[1];
      // The frame says it as "Packages.install: <url>: <reason> (0x<code>)": the last piece before the
      // code is the reason, and reading it from there keeps a signed CDN link out of app.log's 382
      // characters, which are not enough for both.
      const parts = text.replace(/\(0x[0-9a-zA-Z]+\)\s*$/, "").split(": ");
      const reason = parts[parts.length - 1].replace(/https?:\/\/\S+/g, "").trim();
      return `code=0x${code || "none"}${reason ? ` ${reason}` : ""}`;
    };
    // What the console's own install has to work with: it installs to the internal drive, not to this
    // job's, and a full one is refused before anything is fetched.
    var internalFree = () => {
      try {
        return formatBytes(fs.diskUsage("/data").free);
      } catch {
        return "unknown";
      }
    };
    // The ways the console is offered the package, in order. First the link as it came, which the
    // console fetches by itself, also once the app has closed. Then the same file served by the app:
    // the console asks a HEAD before it fetches, and a pre-signed link (Vikingfile's S3 storage) signs
    // only the GET it was made for, so the HEAD got 403 and the console refused it with 0x80B22403
    // whatever shape the link had (".pkg" on the end and a sorted query were tried and refused alike,
    // 2026-10-25). The app's link names the console's LAN address, which its queue treats as any other
    // origin (Pegasus DL+ serves its packages the same way), and 127.0.0.1 after it. The first shape the
    // console takes is the one it installs.
    var linkShapes = (link) => {
      const shapes = [{ name: "as it came", url: link.url }];
      // Only the helper serves a package here. The app's own server on 127.0.0.1 did the same job as a
      // fallback, and it was the piece that kept failing: a listener that never came up left the console
      // fetching an address nothing answered on, at zero bytes, for as long as the job stayed queued.
      // With no helper the console installs from the link itself, which is what it does for any host.
      if (helper && link.total) shapes.push({ name: "through Padrino Store", proxied: "url" });
      return shapes;
    };
    // Padrino Store's own link to the package, or null when it cannot serve one. The helper's link keeps
    // working once the app closes, which is the point of handing the package to the console. With no
    // helper there is nothing to hand over and the console takes the link as it came.
    var proxyLink = async (job2, link) => {
      const file = job2.release.filename || job2.title;
      if (!helper) return null;
      try {
        return await helper.add({ url: link.url, total: link.total, file });
      } catch (error2) {
        console.log(`[download-queue] ${job2.id}: the package helper did not start (${error2.message}); the console installs the link itself`);
        return null;
      }
    };
    // Stops serving a link. Not "forget": that one deletes a job's files and drops it from the queue, and
    // a second function of that name replaced it, so Delete removed nothing (2026-10-25).
    var unserve = (served) => served.background ? helper?.remove(served.token) : undefined;
    // What the host answers: the console's refusal names no cause, and this is the response it would have
    // had in front of it. A one-byte range, because a host that serves 85 GB will not answer a plain
    // request at all ("response exceeds maxBytes", 2026-10-25).
    var describeHost = async (job2, url) => {
      const header = (response, key) => String(response?.headers?.[key] ?? "-").slice(0, 70);
      try {
        const response = await http.request(url, { headers: { Range: "bytes=0-0" }, maxBytes: 8 * 1024 });
        console.log(`[download-queue] ${job2.id}: the host answers ${response.status} to a one-byte range, ${header(response, "content-type")}, ${header(response, "content-range") || header(response, "content-length")} bytes, ${header(response, "content-disposition")}`);
        // A HEAD is what a downloader may ask before it fetches, and a pre-signed URL signs the method
        // it was made for: a 403 here would be a refusal no shape of the link can cure (2026-10-25).
        try {
          const head = await http.request(url, { method: "HEAD", maxBytes: 8 * 1024 });
          console.log(`[download-queue] ${job2.id}: the host answers ${head.status} to a HEAD, ${header(head, "content-length") || header(head, "content-range")} bytes, ${header(head, "etag")}`);
        } catch (error2) {
          console.log(`[download-queue] ${job2.id}: the HEAD failed: ${error2.message}`);
        }
        // Names only: a signed CDN's values alone are longer than the line app.log keeps.
        const mark = url.indexOf("?");
        if (mark > 0) console.log(`[download-queue] ${job2.id}: its query names ${url.slice(mark + 1).split("&").map(part => part.split("=")[0]).join(", ")}`);
      } catch (error2) {
        console.log(`[download-queue] ${job2.id}: a one-byte range of the host failed: ${error2.message}`);
      }
    };
    // One ask of the console: it either takes the link or says no.
    var handOver = async (job2, url, link) => {
      let task;
      // How long the console took to say no: an immediate no never tried to fetch, a late one did.
      const asked = Date.now();
      const accepted = await new Promise((resolve) => {
        let settled = false, off = null, timer = null;
        const settle = (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          off?.();
          resolve(value);
        };
        try {
          task = packages.install({ url, name: job2.title, contentId: link.contentId });
        } catch (error2) {
          console.log(`[download-queue] ${job2.id}: the console was not asked: ${error2.message}`);
          settle(false);
          return;
        }
        active2.task = task;
        // Accepted once the console reports bytes, or has said nothing against it within the watch.
        off = task.subscribe((progress) => {
          if (progress.written > 0) settle(true);
        });
        if (settled) off();
        task.done.then(() => settle(true), (error2) => {
          const text = String(error2?.message || "");
          const why = consoleFailure(text);
          // The app stops the task itself once the console has taken the link: that is not a failure,
          // and neither is a task closed without a code of its own ("the installer stopped answering",
          // which is the app letting go of it, logged after every accepted link, 2026-10-25).
          if (!/cancel/i.test(text) && !(settled && why.startsWith("code=0xnone"))) console.log(settled
            ? `[download-queue] ${job2.id}: the install failed after the console took the link: ${why}`
            : `[download-queue] ${job2.id}: the console refused the link after ${Date.now() - asked} ms: ${why}`);
          settle(false);
        });
        timer = setTimeout(() => settle(task.snapshot.state === "installing"), STREAM_WATCH_MS);
      });
      return { task, accepted };
    };
    async function streamed(job2, signal) {
      const options = job2.options;
      const format = String(job2.release.format || "binary").toLowerCase();
      if (!canInstall() || job2.streamTried || job2.written || job2.output || !STREAMABLE.includes(format) || !options?.url || options.pieces || Object.keys(options.headers || {}).length) return false;
      // A part file means this job already began downloading here: the console would start from zero.
      if (fs.exists(`${job2.downloadDestination}.part`)) {
        console.log(`[download-queue] ${job2.id}: not streamed, it already has a part file here`);
        return false;
      }
      // The player asked for it in Padrino Store, with pause, resume and the install at the end.
      if (job2.streamMode === "here") {
        debug(`[download-queue] ${job2.id}: downloading it in Padrino Store, as asked`);
        return false;
      }
      let link;
      try {
        link = await pkgLink(job2, signal);
      } catch (error2) {
        if (!signal.aborted) console.log(`[download-queue] ${job2.id}: not streamed, its first bytes were not read: ${error2.message}`);
        return false;
      }
      if (!link) return false;
      job2.streamTried = true;
      job2.streaming = true;
      job2.state = "installing";
      job2.written = 0;
      job2.message = "";
      change();
      console.log(`[download-queue] ${job2.id}: a ${link.kind} PKG${link.total ? ` of ${formatBytes(link.total)}` : ""}, handed to the console's downloads${link.contentId ? ` as ${link.contentId}` : ""}: ${linkForLog(link.url)}`);
      // How the host served the bytes the console was offered: the same line for a link it takes and one
      // it refuses is the only way to see what the two hosts do differently (2026-10-25).
      console.log(`[download-queue] ${job2.id}: the host serves it as ${String(link.headers?.["content-type"] || "-").slice(0, 60)}, ${String(link.headers?.["content-disposition"] || "-").slice(0, 90)}`);
      // The install goes to the internal drive: a full one is a refusal that looks like any other.
      console.log(`[download-queue] ${job2.id}: internal drive free ${internalFree()}`);
      const shapes = linkShapes(link);
      let task = null, accepted = false, taken = null, served;
      for (let attempt = 0; attempt < shapes.length && !accepted && job2.state !== "pausing"; attempt++) {
        const shape = shapes[attempt];
        // Served once, offered on each address: a console without a LAN address skips that one.
        if (shape.proxied && served === void 0) served = await proxyLink(job2, link);
        if (shape.proxied && !served) break;
        const url = shape.proxied ? served[shape.proxied] : shape.url;
        if (!url) continue;
        // The app's own link names no secret: it goes to app.log whole.
        if (attempt) debug(`[download-queue] ${job2.id}: offered it again ${shape.name} to the console: ${shape.proxied ? url : linkForLog(url)}`);
        const answer = await handOver(job2, url, link);
        task = answer.task;
        accepted = answer.accepted;
        if (accepted) taken = shape;
        else if (attempt === 0) await describeHost(job2, url);
      }
      delete job2.streaming;
      // The console goes on by itself with what it took: the app stops listening, and waits until the
      // installer has let go, since it takes one package at a time (the next one, or this one's
      // download here, would be turned away).
      if (task) {
        task.cancel();
        await task.done.catch(() => {});
      }
      // A link the console never took is not served.
      if (served && !taken?.proxied) void unserve(served);
      if (job2.state === "pausing") return true;
      if (!accepted) {
        job2.state = "resolving";
        job2.written = 0;
        change();
        console.log(`[download-queue] ${job2.id}: downloading it here instead`);
        return false;
      }
      debug(`[download-queue] ${job2.id}: the console took it ${taken.name}`);
      job2.state = "installed";
      job2.streamed = true;
      job2.written = job2.total || 0;
      job2.bytesPerSecond = 0;
      // Served by the app, the console's download lasts as long as the app does, or until a later
      // session serves it again from what is kept here.
      if (taken.proxied) {
        job2.proxied = true;
        job2.proxy = { token: served.token, port: served.port, origin: link.url, total: link.total, file: job2.release.filename || job2.title, since: Date.now(), background: Boolean(served.background) };
        watch(job2.id, served.background ? "helper" : "app");
        watchServing();
      }
      job2.message = t(!taken.proxied ? "downloads.streamed" : served.background ? "downloads.streamedBackground" : "downloads.streamedProxy");
      notifications.show(t("downloads.notice.streamed"), job2.title);
      return true;
    }
    async function execute(job2) {
      let task;
      let unsubscribe;
      if (job2.install) {
        try {
          await install(job2);
        } finally {
          active2 = null;
          pump();
        }
        return;
      }
      try {
        active2.cancel = cancellation();
        const signal = active2.cancel.signal;
        job2.state = "resolving";
        job2.error = "";
        change();
        if (job2.release.parts) {
          await executeSet(job2, signal);
          // Its source answered: however many waits it had for busy hosts, they are over.
          delete job2.busyRetries;
          delete job2.cooldownWaits;
          delete job2.retryAt;
          return;
        }
        job2.downloadDestination || (job2.downloadDestination = job2.artifact.destination);
        if (job2.routing) finishRouting(job2);
        if (!job2.options) {
          if (job2.release.manifestUrl) {
            const response = await http.request(job2.release.manifestUrl, { maxBytes: 4 * 1024 * 1024, signal });
            if (!response.ok) throw new Error(`Manifest HTTP ${response.status}. Choose another source or retry.`);
            job2.options = formats.manifest(await response.json());
          } else {
            if (!job2.release.url && !job2.release.browserUrl) throw new Error("This release has no download URL.");
            // A pasted link may come from a service of the user's own (a qBittorrent's WebUI), whose
            // file is behind its password: the release carries the headers for it (link-download.js).
            const resolved = job2.directURL || sourceKind(job2.release) !== "direct" ? await sources.resolve(job2.release, { signal, directURL: job2.directURL }) : { url: webURL(job2.release.url).url, headers: job2.release.headers };
            job2.options = {
              ...resolved,
              rejectHtml: true,
              // A source that reads its file's real length (FileKeeper) outweighs the catalog's.
              expectedBytes: resolved.expectedBytes || job2.release.sizeBytes || void 0,
              sha256: job2.release.sha256 || void 0
            };
            delete job2.directURL;
          }
          // No check of `expectedBytes` here: the catalog's own sizeBytes are often placeholders,
          // and a refusal belongs to what the source actually sent (checked after the transfer).
          job2.total = job2.options.expectedBytes || null;
          change();
        }
        if (job2.state === "pausing") return;
        if (await streamed(job2, signal) || job2.state === "pausing") return;
        const root2 = storageIdentity(job2);
        if (!job2.rootIdentity) {
          job2.rootIdentity = root2;
          change();
        }
        const held = Math.max(job2.written, fs.stat(`${job2.downloadDestination}.part`)?.size || 0);
        if (!fs.exists(job2.downloadDestination)) {
          // A drive the console would not let us measure is not a full one: only a real figure can
          // say a game does not fit, and an unreadable stat used to do exactly that.
          let free = null;
          try {
            free = fs.diskUsage(job2.root).free;
          } catch {
            free = null;
          }
          if (Number.isFinite(free) && free < stillNeeded({ ...job2, written: held }) + MARGIN2)
            throw new Error("Not enough space on the selected drive. Free space and retry.");
        }
        fs.mkdir(job2.artifact.directory, { recursive: true });
        // The folder an earlier run left behind can be owned by another credential, and then the file
        // is refused before it exists ("Permission denied" when starting a download). Opening it up
        // first is what turns that into a download instead of a dead end.
        openUpPath(job2.artifact.directory);
        // A link the app itself served is only alive for the session that made it: a job restored from
        // an earlier one points at 127.0.0.1, where nothing listens any more, and every retry bounces
        // off it for ever. The host's own link is what was being served, so the job is rebuilt around
        // that instead - or said plainly that it has to be started again.
        if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:[/?#]|$)/i.test(job2.options?.url || "")) {
          const origin = job2.proxy?.origin;
          if (!origin)
            throw new Error("This download was handed to the console by an earlier session and cannot be resumed. Start it again.");
          job2.options = { ...job2.options, url: origin, browserUrl: origin };
          console.log(`[download-queue] ${job2.id}: a link served by an earlier session was rebuilt from ${origin}`);
        }
        active2.transferring = true;
        const rangeBytes = fs.exists(job2.downloadDestination + ".part")
          ? job2.checkpointRangeBytes || job2.options.rangeBytes || 16 * 1024 * 1024
          : 4 * 1024 * 1024;
        if (job2.options.rangeBytes !== rangeBytes || job2.checkpointRangeBytes !== rangeBytes) {
          job2.options.rangeBytes = job2.checkpointRangeBytes = rangeBytes;
          change();
        }
        task = downloads.enqueue({ ...job2.options, rejectHtml: true, mirrors: void 0, connections: currentConnections(), adaptive: true, rangeBytes: job2.options.rangeBytes, destination: job2.downloadDestination, storageRoot: job2.root, recoverCompleted: true });
        active2.task = task;
        const stalled = stallWatch(job2, task);
        unsubscribe = task.subscribe((progress) => {
          if (job2.state === "pausing") return;
          if (ACTIVE.includes(progress.state)) job2.state = progress.state;
          stalled(progress);
          const completedBytes = progress.completedBytes ?? progress.written ?? 0;
          if (completedBytes > 0 || !job2.written) job2.written = completedBytes;
          job2.total = progress.total ?? job2.total;
          job2.received = progress.received || 0;
          job2.connections = progress.connections || 0;
          job2.bytesPerSecond = progress.bytesPerSecond || 0;
          if (job2.written > 0) delete job2.adopted;
          if (++ticks % 20 === 0) {
            delete job2.launches;
            try {
              save({ sync: false });
            } catch (error2) {
              job2.error = `Queue save failed: ${error2.message}`;
              task.cancel();
            }
            if (["extraction-required", "downloaded"].includes(job2.artifact.nextAction)) checkHeaders(job2, `${job2.downloadDestination}.part`, task);
          }
          emit2();
        });
        await task.done;
        // What the host actually sent: under 1 KB it is not a file of any game, and it is refused
        // with the raw answer instead of finishing (the headers of a normal file are far larger).
        const sent = tinyTransfer(job2.downloadDestination);
        if (sent !== null) throw new Error(refusedTransfer(sent));
        // A "binary" source is what its headers say it is: those it must have (finishedHeaders).
        if (job2.artifact.nextAction === "downloaded") route(job2, archives?.inspect && await (job2.release.format === "binary" ? finishedHeaders : optionalHeaders)(archives, [job2.downloadDestination], "downloaded"));
        job2.state = job2.artifact.nextAction === "shadowmount" ? "downloaded" : job2.artifact.nextAction === "downloaded" ? "file-downloaded" : job2.artifact.nextAction;
        job2.written = job2.total || job2.written;
        job2.bytesPerSecond = 0;
        if ((job2.artifact.nextAction === "extraction-required" || job2.output) && archives) await extract(job2, [job2.downloadDestination]);
        delete job2.reresolved;
        // Its source answered: however many waits it had for busy hosts, they are over.
        delete job2.busyRetries;
        delete job2.cooldownWaits;
        delete job2.retryAt;
        notifications.show(t("downloads.notice.complete"), job2.title);
        if (job2.state === "installer-required" && canInstall()) await install(job2);
      } catch (error2) {
        console.log("[download-queue] transfer stopped:", error2.message);
        // Stopped by stallWatch: it starts over at once, as Pause and Resume would.
        if (active2.restarting && job2.state !== "pausing" && !job2.cancelling) {
          job2.state = "queued";
          job2.error = "";
          return;
        }
        // The engine words every 401/403 as a possible browser check; from Archive.org it is a
        // restricted or removed item, so it reads as a dead link.
        const refused = archiveRefusal(job2.parts ? job2.currentSource : job2.release, cause(error2.message));
        if (refused) error2 = new Error(`Source unavailable: HTTP ${refused}. Choose another source.`);
        // The engine words a transfer it dropped as "cancelled" and names no cause. On its own that
        // reads as nothing anyone can act on, so it says what is actually known: the file did not
        // finish, and why is not known - which is what Retry or another source is for.
        if (!job2.cancelling && /\bcancelled\b/i.test(cause(error2.message)))
          error2 = new Error("The transfer stopped before it finished and the console did not say why. Retry, or choose another source.");
        // A link captured from the browser may wait in the queue past its life: refused before a byte
        // was written, it asks for the page's check again instead of reading as a dead source.
        const unwritten = !(job2.parts ? job2.parts[job2.partIndex]?.written : job2.written);
        const expired = !refused && job2.capturedLink && unwritten && /HTTP (?:401|403|404|410)/.test(cause(error2.message));
        if (expired) console.log("[download-queue] the captured link expired while queued; asking for the check again");
        const browser = !refused && (expired || error2 instanceof BrowserRequired || /browser verification required/i.test(cause(error2.message)));
        const retried = job2.state !== "pausing" && !job2.cancelling && browser && active2.transferring && reresolve(job2);
        // A source with a policy of its own (retry-policy.js) waits on its own clock: the seconds it
        // asked for, counted per job, so a source that keeps refusing fails past the policy's
        // maxWaits instead of waiting for ever.
        const cooling = !refused && !browser && !retried && error2 instanceof SourceCooldown && job2.state !== "pausing" && !job2.cancelling;
        const cooldown = cooling && cooldownWait(job2, error2);
        // A busy host (429/5xx) still has the file: the wait arms itself and the queue asks again,
        // 3 minutes later and then 10 (BUSY_RETRY_DELAYS). Past those, it fails as any source does.
        const busy = !refused && !browser && !retried && !cooling && job2.state !== "pausing" && !job2.cancelling && BUSY_ANSWER.test(cause(error2.message)) && (job2.busyRetries || 0) < busyRetryDelays.length;
        if (busy) busyWait(job2, error2);
        // A source that fails stays failed: the player picks another. The one exception the player
        // approved (2026-12-28) is a source certainly gone — HTTP 404/410, or Archive.org's own
        // refusal — where the job moves to its next equivalent source by itself (failOver); the
        // automatic switch was otherwise removed on 2026-10-16 at the player's request.
        if (!retried && !busy && !cooldown && job2.state !== "pausing") {
          const gone = Boolean(refused) || /\bHTTP (?:404|410)\b/.test(cause(error2.message));
          const switched = !browser && !job2.cancelling && gone && failOver(job2, error2);
          if (switched) {
            console.log(`[download-queue] ${job2.id}: source gone, switched to ${job2.release.provider} (${job2.message})`);
            notifications.show(job2.message, job2.title);
          } else {
            job2.state = browser ? "awaiting-browser" : "failed";
            job2.error || (job2.error = job2.adopted && STALE_PARTIAL.test(cause(error2.message)) ? ADOPTED : error2.message);
            if (browser) {
              delete job2.capturedLink;
              if (expired) job2.error = "The captured link expired while it waited in the queue. Open the source and pass its check again.";
              job2.browserUrl = (expired ? null : error2.url) || job2.currentSource?.browserUrl || job2.currentSource?.url || job2.release.browserUrl || job2.release.url;
              delete job2.options;
              if (job2.parts) delete job2.parts[job2.partIndex].options;
            } else if (!job2.cancelling) notifications.show(t("downloads.notice.failed"), job2.title);
          }
        }
      } finally {
        unsubscribe?.();
        if (job2.state === "pausing") job2.state = "paused";
        if (COMPLETE.includes(job2.state)) delete job2.launches;
        const restarted = active2.restarting && job2.state === "queued";
        active2 = null;
        // A cancelled download's files are deleted after the queue moves on: deleting tens of GB from a
        // USB drive can take long, and the next download sat "queued" at 0 MB the whole time.
        if (job2.cancelling) void forgetCancelled(job2);
        try {
          change();
        } catch (error2) {
          job2.error = `Queue save failed: ${error2.message}`;
          emit2();
        }
        pump(restarted ? job2 : void 0);
      }
    }
    // archive headers can take minutes with disk writes -- never synchronously inspect
    // them during download even if the native worker is failing, or if host doesn't support ABI v19
    const headers = (sources, why) => inspectHeaders(archives, sources, why);
    const inspections = /* @__PURE__ */ new WeakMap();
    const checking = /* @__PURE__ */ new WeakSet();
    // While the file downloads, so a refused archive stops early; the download goes on meanwhile. A
    // result that comes once the transfer has ended is left to the check after it.
    function checkHeaders(job2, path, task) {
      const tries = inspections.get(job2) || 0;
      if (job2.inspected || checking.has(job2) || tries >= 3 || !archives?.inspectAsync || archives.supportsAsyncInspection === false || !fs.exists(path)) return;
      inspections.set(job2, tries + 1);
      checking.add(job2);
      headers([path], "while downloading").then(({ kind, refusal, title }) => {
        if (!kind || ["completed", "failed", "cancelled"].includes(task.snapshot.state)) return;
        job2.inspected = kind;
        noteTitle(job2, title);
        if (refusal) {
          job2.error = refusal;
          task.cancel();
        }
      }, (error2) => console.log(`[download-queue] header check failed: ${error2.message}`)).finally(() => checking.delete(job2));
    }
    // `found`: the finished file's headers, or nothing without the archives module.
    function route(job2, found) {
      if (!found) return;
      const { kind, refusal, title } = found;
      if (refusal) throw new Error(refusal);
      noteTitle(job2, title);
      // A source listed without a format is kept only for what its headers turn out to be: when they
      // are none the extractor knows, the host sent something else, usually a web page. Leaving it as a
      // downloaded ".binary" (issue #8) told the user nothing. Only a small file reads as one, though:
      // gigabytes the headers don't name are still the game, in a format not checked (issue #24).
      // A pasted link is the user's own file, not a catalog entry: whatever it is, it is kept.
      if (!kind && !job2.release.link && job2.release.format === "binary" && (fs.stat(job2.downloadDestination)?.size || 0) < WEB_PAGE_BYTES) throw new Error("Not a game file: the host sent something else.");
      const named = kind ? null : namedKind(job2);
      if (!kind && !named) return;
      if (named) console.log(`[download-queue] headers name no format; the file's name says ${named}`);
      const artifact2 = formats.detected(job2.release, job2.root, kind || named);
      if (artifact2.nextAction === "extraction-required") {
        job2.artifact = { ...job2.artifact, format: kind, nextAction: artifact2.nextAction };
        return;
      }
      if (fs.exists(artifact2.destination)) throw new Error("Destination already exists. Choose another release or inspect the existing file.");
      fs.mkdir(artifact2.directory, { recursive: true });
      job2.routing = artifact2;
      change();
      finishRouting(job2);
    }
    // A game image or package whose first bytes the header check does not know (a .ffpfsc that does
    // not open on "PFSC", a PS5 package) would stay a ".binary" ShadowMount+ never sees (issues #24,
    // #42). Its name still tells: the one the host gave it, the link's own path, else the format the
    // same link has in another listing of this game. Archives are left to their headers, which name
    // every kind the extractor handles.
    function namedKind(job2) {
      const kinds = [...formats.images, "pkg", "fpkg"];
      const kindOf = (name) => {
        const lower = String(name || "").toLowerCase().replace(/[?#].*$/, "");
        const found = kinds.find((kind) => lower.endsWith(`.${kind}`));
        return found === "fpkg" ? "pkg" : found;
      };
      const segments = (url) => {
        try {
          return webURL(url).path.replace(/[?#].*$/, "").split("/").map((part) => {
            try {
              return decodeURIComponent(part);
            } catch {
              return part;
            }
          });
        } catch {
          return [];
        }
      };
      const fromName = kindOf(job2.fileName) || [job2.options?.url, job2.release.url].flatMap(segments).map(kindOf).find(Boolean);
      if (fromName) return fromName;
      if (!releasesOf) return null;
      const urls = new Set([job2.release.url, job2.release.browserUrl].filter(Boolean));
      const listed = releasesOf(job2.gameId).flatMap((release) => release.parts ? release.parts.flatMap((part) => part.sources) : [release]);
      return listed.filter((item) => urls.has(item.url) || urls.has(item.browserUrl)).map((item) => kindOf(`.${item.format}`) || kindOf(item.filename)).find(Boolean) || null;
    }
    function finishRouting(job2) {
      const from = job2.downloadDestination, to = job2.routing.destination;
      if (fs.exists(from)) fs.rename(from, to);
      if (fs.exists(`${from}.complete`)) fs.rename(`${from}.complete`, `${to}.complete`);
      job2.artifact = job2.routing;
      job2.downloadDestination = to;
      delete job2.routing;
      change();
    }
    // A dump can hold its game beside a patch, an update or an optional backport, each a folder with
    // its own eboot.bin (issue #76). gameFolder follows a lone folder down and takes it whatever its
    // name: a backported game's folder is often named so, and a merged dump "(Base + Update)". When
    // it gives up beside a second folder, every folder holding a game is listed. One is taken as it
    // was before (unless named a patch or an update); among several, patches, updates and backports
    // are left out by the names below the folder that holds them all (it may name a backport for
    // every one of them), then the chosen game's title id decides. Only one left is taken, else
    // nothing moves.
    var PATCH_FOLDER = /(?:^|[-_ .(\[])(?:patch|update|upd)(?:$|[-_ .)\]\d])/i;
    var BACKPORT_FOLDER = /(?:^|[-_ .(\[])backport(?:$|[-_ .)\]\d])/i;
    function gameFolders(output) {
      const found = [];
      const queue = [{ path: output, depth: 0 }];
      for (let visited = 0; queue.length && visited < 2e3 && found.length < 16; visited++) {
        const { path, depth } = queue.shift();
        if (fs.exists(`${path}/eboot.bin`) && fs.exists(`${path}/sce_sys/param.json`)) {
          found.push(path);
          continue;
        }
        if (depth >= 6) continue;
        let children;
        try {
          children = fs.readDir(path).filter((entry2) => entry2.isDirectory && !entry2.name.startsWith(".ps5-react"));
        } catch {
          continue;
        }
        for (const child of children) queue.push({ path: `${path}/${child.name}`, depth: depth + 1 });
      }
      return found;
    }
    function findGame(job2, output) {
      const lone = gameFolder(output);
      if (lone) return { folder: lone, beside: false };
      const found = gameFolders(output);
      const shown = (path) => path.slice(output.length) || "/";
      if (found.length) console.log(`[download-queue] game folders in ${output}: ${found.map(shown).join(", ")}`);
      const name = (path) => path.slice(path.lastIndexOf("/") + 1);
      let games;
      if (found.length > 1) {
        const parts = found.map((path) => path.split("/"));
        let shared = 0;
        while (parts.every((list) => shared < list.length - 1 && list[shared] === parts[0][shared])) shared++;
        const supplemental = (list) => list.slice(shared).some((segment) => PATCH_FOLDER.test(segment) || BACKPORT_FOLDER.test(segment));
        games = found.filter((path, index) => !supplemental(parts[index]));
      } else games = found.filter((path) => !PATCH_FOLDER.test(name(path)));
      const titled = games.filter((path) => String(titleIn(path) || "").toUpperCase() === String(job2.titleId || "").toUpperCase());
      if (titled.length) games = titled;
      if (games.length !== 1) {
        if (found.length) console.log(`[download-queue] none of them is plainly the game; left where they were extracted`);
        return { folder: null, beside: false };
      }
      console.log(`[download-queue] taking ${shown(games[0])} as the game`);
      return { folder: games[0], beside: true };
    }
    function gameFolder(output) {
      for (let depth = 0; depth <= 16; depth++) {
        if (fs.exists(`${output}/eboot.bin`) && fs.exists(`${output}/sce_sys/param.json`)) return output;
        let children;
        try {
          children = fs.readDir(output).filter((entry2) => entry2.isDirectory && !entry2.name.startsWith(".ps5-react"));
        } catch {
          return null;
        }
        if (children.length !== 1) return null;
        output = `${output}/${children[0].name}`;
      }
      return null;
    }
    // The extractor writes files 0666, without execute: ShadowMount mounts the folder, but its
    // eboot.bin won't launch (CE-107750-0, issue #11) until everything is opened up, as the updater
    // does for the app's own folder. A frame every 256 entries keeps a large game from stalling the UI.
    async function openUp(path) {
      let count = 0;
      const visit = async (dir2) => {
        fs.chmod(dir2, 511);
        for (const entry2 of fs.readDir(dir2)) {
          if (++count % 256 === 0) await wait(0);
          if (entry2.isDirectory) await visit(`${dir2}/${entry2.name}`);
          else fs.chmod(`${dir2}/${entry2.name}`, 511);
        }
      };
      try {
        await visit(path);
      } catch (error2) {
        console.log("[download-queue] permissions not opened up:", error2.message);
      }
    }
    function extraction(job2, files) {
      if (!archives) throw new Error("Archive extraction requires the updated PS5 React runtime.");
      if (releasesOf) {
        const stored2 = job2.release.parts ? job2.release.parts.flatMap((part) => part.sources) : [job2.release];
        const current = releasesOf(job2.gameId).flatMap((release) => release.parts ? release.parts.flatMap((part) => part.sources) : [release]);
        for (const source2 of stored2) {
          const match = current.find((item) => item.url && item.url === source2.url && item.browserUrl === source2.browserUrl);
          if (source2.archivePassword == null && match?.archivePassword) source2.archivePassword = match.archivePassword;
        }
      }
      // A password the player typed on the Downloads page outranks the catalog's.
      const password = job2.manualPassword || archivePassword(job2.release);
      storageIdentity(job2);
      const directory2 = `${job2.root}/downloads/extracted`;
      fs.mkdir(directory2, { recursive: true });
      job2.output || (job2.output = `${directory2}/${folderName(job2.release)}`);
      if (job2.publishTo && fs.exists(job2.publishTo)) job2.output = job2.publishTo;
      return {
        sources: files,
        destination: job2.output,
        ...password !== void 0 ? { password } : {},
        maxBytes: fs.exists(job2.output) ? 1024 ** 4 : Math.min(1024 ** 4, Math.max(1, fs.diskUsage(job2.root).free - MARGIN2))
      };
    }
    const STREAM_FAILURE = /RAR worker|Only a RAR set|extraction thread|archive task is already running|^RAR extraction failed|^Extraction cancelled/;
    async function forgetPart(job2, error2) {
      const part = job2.parts?.[Number(INCOMPLETE_PART.exec(error2.message)?.[1]) - 1];
      if (!part) return false;
      try {
        await Promise.all(["", ".complete"].map((suffix) => fs.removeAsync(part.destination + suffix)));
      } catch (failure) {
        console.log("[download-queue] incomplete volume not deleted:", failure.message);
        return false;
      }
      part.completed = false;
      part.written = 0;
      delete part.options;
      return true;
    }
    async function extract(job2, files, streamed) {
      const options = extraction(job2, files);
      const downloaded = { written: job2.written, total: job2.total };
      let estimate = files.reduce((sum, path) => sum + (fs.stat(path)?.size || 0), 0) || null;
      // The archive's own size stands in for what it unpacks to until the engine reads that from its headers.
      // Games unpack to far more (issue #54: a 107.9 GB set to over 160 GB): past the guess the row counts
      // what is written, with no total, instead of holding at 99%.
      let guessed = true;
      job2.state = "extracting";
      job2.extractedFiles = 0;
      job2.written = 0;
      job2.total = estimate;
      job2.bytesPerSecond = 0;
      change();
      let sample = { at: Date.now(), bytes: 0 };
      const report = (bytes) => {
        const now = Date.now();
        if (guessed && estimate && bytes > estimate * 0.99) job2.total = estimate = null;
        job2.written = estimate ? Math.min(bytes, estimate * 0.99) : bytes;
        if (now - sample.at >= 1e3) {
          const speed = (bytes - sample.bytes) * 1e3 / (now - sample.at);
          job2.bytesPerSecond = job2.bytesPerSecond ? job2.bytesPerSecond * 0.7 + speed * 0.3 : speed;
          sample = { at: now, bytes };
        }
        emit2();
      };
      const follow = (progress) => {
        job2.extractedFiles = progress.entries || 0;
        // A total at the extraction's cap is the space free, not the files' size: they are bigger.
        if (progress.total && progress.total !== estimate && progress.total < options.maxBytes) {
          job2.total = estimate = progress.total;
          guessed = false;
        }
        if (progress.phase !== "finishing") {
          report(progress.written || 0);
          return;
        }
        if (job2.phase === "finishing") return;
        job2.phase = "finishing";
        job2.bytesPerSecond = 0;
        if (job2.total) job2.written = job2.total;
        emit2();
      };
      let result;
      try {
        if (streamed) {
          active2.task = streamed.task;
          sample = { at: Date.now(), bytes: streamed.written };
          report(streamed.written);
          const off = streamed.task.subscribe(follow);
          const outcome = await streamed.done;
          off();
          if (outcome.error && (job2.state === "pausing" || job2.cancelling)) throw outcome.error;
          // A password the stream couldn't use gets the known ones below, once every volume is here.
          if (outcome.error && !STREAM_FAILURE.test(cause(outcome.error.message)) && !PASSWORD_FAILURE.test(cause(outcome.error.message))) throw outcome.error;
          if (outcome.error) {
            console.log("[download-queue] extraction during download stopped, extracting again:", outcome.error.message);
            job2.written = 0;
            job2.extractedFiles = 0;
            delete job2.phase;
            sample = { at: Date.now(), bytes: 0 };
            emit2();
          }
          result = outcome.result;
        }
        if (!result) {
          // As at download start: a drive the console would not let us measure is not a full one.
          let free = null;
          try {
            free = fs.diskUsage(job2.root).free;
          } catch {
            free = null;
          }
          if (!fs.exists(job2.output) && Number.isFinite(free) && free < (estimate || 0) + MARGIN2)
            throw new Error("Not enough space to extract this download. Free space and retry.");
          const { password: listed, ...unlocked } = options;
          const passwords = [listed, ...KNOWN_PASSWORDS.filter((password) => password !== listed)];
          for (let index = 0; !result; index++) {
            const task = archives.extract(passwords[index] === void 0 ? unlocked : { ...unlocked, password: passwords[index] });
            active2.task = task;
            const off = task.subscribe(follow);
            try {
              result = await task.done;
            } catch (error2) {
              const last = index + 1 >= passwords.length;
              if (last || job2.state === "pausing" || job2.cancelling || !PASSWORD_FAILURE.test(cause(error2.message))) throw error2;
              console.log(`[download-queue] archive password ${index + 1} of ${passwords.length} did not open it, trying the next`);
              job2.written = 0;
              job2.extractedFiles = 0;
              sample = { at: Date.now(), bytes: 0 };
              emit2();
            } finally {
              off();
            }
          }
        }
      } catch (error2) {
        if (await forgetPart(job2, error2)) downloaded.written = job2.parts.reduce((sum, part) => sum + part.written, 0);
        throw error2;
      } finally {
        Object.assign(job2, downloaded, { bytesPerSecond: 0 });
        delete job2.extractedFiles;
        delete job2.phase;
      }
      const images = (result.artifacts || []).filter((path) => /\.(ffpfsc|ffpfs|ffpkg|exfat)$/i.test(path));
      if (images.length) {
        // ShadowMount+ finds an image only directly in the homebrew folder (issue #42: one left in a
        // "-extracted" folder there was never mounted), so the image file itself is published there,
        // named as a downloaded image would be; the archive's other files stay where it was extracted.
        const targets = publishedImages(job2, images);
        // A target already there while its image is still in the extraction is another file: kept.
        if (targets.some((target, index) => fs.exists(target) && fs.exists(`${job2.output}/${images[index]}`)))
          throw new Error("Extracted destination already exists; preserve it and inspect before retrying.");
        fs.mkdir(`${job2.root}/homebrew`, { recursive: true });
        storageIdentity(job2);
        images.forEach((image, index) => fs.exists(`${job2.output}/${image}`) && fs.rename(`${job2.output}/${image}`, targets[index]));
        job2.published = targets;
        job2.artifact.nextAction = "shadowmount";
        job2.artifact.destination = targets[0];
        job2.state = "downloaded";
        job2.message = t("downloads.extractedReady", { parts: job2.parts ? "all" : "one" });
      } else {
        job2.state = "extracted";
        job2.message = t("downloads.extractedTo", { path: job2.output });
        const packaged = (result.artifacts || []).filter((path) => /\.(pkg|fpkg)$/i.test(path));
        const { folder, beside } = packaged.length ? { folder: null, beside: false } : findGame(job2, job2.output);
        if (packaged.length) {
          job2.packages = packaged.map((path) => `${job2.output}/${path}`);
          job2.state = "installer-required";
          job2.message = t("downloads.packagesExtracted", { path: job2.output });
        } else if (folder) {
          noteTitle(job2, titleIn(folder));
          const destination = `${job2.root}/homebrew/${folderName(job2.release)}-app`;
          fs.mkdir(`${job2.root}/homebrew`, { recursive: true });
          if (fs.exists(destination)) throw new Error("Extracted destination already exists; preserve it and inspect before retrying.");
          storageIdentity(job2);
          const extracted = job2.output;
          fs.rename(folder, destination);
          // Whatever the wider search found the game beside (a patch, DLC, another game) stays where
          // it was extracted; a lone folder's leftovers are only the archive's loose files.
          if (folder !== extracted && !beside) await fs.removeAsync(extracted);
          await openUp(destination);
          job2.output = destination;
          job2.publishTo = destination;
          job2.artifact.nextAction = "shadowmount";
          job2.artifact.destination = destination;
          job2.state = "downloaded";
          job2.message = t("downloads.extractedReady", { parts: job2.parts ? "all" : "one" });
          if (beside) job2.message = `${job2.message} ${t("downloads.extractedLeft", { path: extracted })}`;
        } else {
          // No PKG and no game folder (a source holding something else): said, not left silent.
          job2.message = t("downloads.extractedNothing", { path: job2.output });
          console.log(`[download-queue] ${job2.id}: extracted to ${job2.output}, nothing in it to install`);
        }
      }
      change();
      try {
        await Promise.all(files.flatMap((path) => [path, `${path}.complete`]).map((path) => fs.removeAsync(path)));
        if (job2.release.parts) await fs.removeAsync(setDirectory(job2));
      } catch (error2) {
        console.log("[download-queue] archive not deleted:", error2.message);
        job2.message = `${job2.message} ${t("downloads.archiveNotDeleted", { error: error2.message })}`;
      }
    }
    async function streamSet(job2) {
      const first = job2.parts[0].destination;
      if (!archives?.streams || job2.parts.length < 2 || (await optionalHeaders(archives, [first], "streamed set"))?.kind !== "rar") return null;
      let task;
      try {
        const options = extraction(job2, job2.parts.map((part) => part.destination));
        if (fs.exists(options.destination)) return null;
        change();
        task = archives.extract({ ...options, stream: true });
      } catch (error2) {
        console.log("[download-queue] extraction during download not started:", error2.message);
        return null;
      }
      const streamed = { task, written: 0 };
      const off = task.subscribe((progress) => {
        streamed.written = progress.written || 0;
      });
      streamed.done = task.done.then((result) => ({ result }), (error2) => ({ error: error2 })).finally(off);
      return streamed;
    }
    const setDirectory = (job2) => `${job2.root}/downloads/sets/${job2.release.filename}`;
    function setNeed(job2, extracted = 0) {
      const sizes = job2.parts.map((item) => item.total ?? item.options?.expectedBytes ?? null);
      const largest = Math.max(0, ...sizes.filter(Boolean));
      const size = (index) => sizes[index] ?? largest;
      return Math.max(0, job2.parts.reduce((sum, item, index) => sum + size(index) + (item.completed ? 0 : Math.max(0, size(index) - item.written)), 0) - extracted);
    }
    // Where an archive's images are published: the homebrew folder itself, under the name a
    // downloaded image of this release takes (a second image gets "-2", and so on).
    function publishedImages(job2, images) {
      return images.map((image, index) => `${job2.root}/homebrew/${folderName(job2.release)}${index ? `-${index + 1}` : ""}.${image.split(".").pop().toLowerCase()}`);
    }
    function ownedPaths(job2) {
      const managed = (path) => {
        const parts = path.startsWith(`${job2.root}/`) ? path.slice(job2.root.length + 1).split("/") : [];
        return !parts.some((part) => ["", ".", ".."].includes(part)) && (parts[0] === "homebrew" && parts.length >= 2 || parts[0] === "downloads" && parts.length >= 3);
      };
      const extracted = job2.output && [folderName(job2.release), legacyFolderName(job2.release)].map((name) => `${job2.root}/downloads/extracted/${name}`);
      const paths = [
        job2.artifact.destination,
        job2.downloadDestination,
        job2.output,
        job2.publishTo,
        ...job2.published || [],
        ...extracted || [],
        job2.release.parts && setDirectory(job2)
      ].filter(Boolean).flatMap((path) => [path, ...[".complete", ".complete.tmp", ".part", ".resume", ".resume.tmp"].map((suffix) => path + suffix)]);
      return [...new Set(paths)].filter((path) => managed(path) && !jobs.some((other) => other !== job2 && [other.artifact.destination, other.downloadDestination, other.output, other.publishTo].some((owned2) => owned2 && (owned2 === path || owned2.startsWith(`${path}/`)))));
    }
    async function executeSet(job2, signal) {
      if (job2.release.unavailableReason) throw new Error(job2.release.unavailableReason);
      const root2 = storageIdentity(job2);
      if (!job2.rootIdentity) job2.rootIdentity = root2;
      fs.mkdir(job2.artifact.directory, { recursive: true });
      job2.parts || (job2.parts = job2.release.parts.map((part) => ({
        number: part.number,
        destination: `${job2.artifact.directory}/part-${part.number}.bin`,
        written: 0,
        completed: false
      })));
      let streamed = null;
      try {
        for (let index = 0; index < job2.parts.length; index++) {
          if (!streamed && index > 0 && job2.parts[0].completed && fs.exists(job2.parts[0].destination)) streamed = active2.streamed = await streamSet(job2);
          job2.partIndex = index;
          const part = job2.parts[index];
          if (job2.state === "pausing") return;
          if (part.completed && fs.exists(part.destination)) continue;
          if (part.completed) {
            part.completed = false;
            part.written = 0;
            delete part.options;
          }
          job2.state = "resolving";
          job2.message = t("downloads.part", { part: index + 1, parts: job2.parts.length });
          active2.transferring = false;
          change();
          const source2 = job2.release.parts[index].sources[part.sourceIndex || 0];
          job2.currentSource = source2;
          if (!part.options) {
            const resolved = await sources.resolve(source2, { signal, directURL: job2.directURL });
            part.options = { ...resolved, expectedBytes: resolved.expectedBytes || source2.sizeBytes || void 0, sha256: source2.sha256 || void 0 };
            delete job2.directURL;
            change();
          }
          if (job2.state === "pausing") return;
          storageIdentity(job2);
          if (!fs.exists(part.destination) && fs.diskUsage(job2.root).free < setNeed(job2, streamed?.written) + MARGIN2)
            throw new Error("Not enough space for the remaining volumes and their extraction. Free space and resume.");
          active2.transferring = true;
          const rangeBytes = fs.exists(part.destination + ".part")
            ? part.checkpointRangeBytes || part.options.rangeBytes || 32 * 1024 * 1024
            : 4 * 1024 * 1024;
          if (part.options.rangeBytes !== rangeBytes || part.checkpointRangeBytes !== rangeBytes) {
            part.options.rangeBytes = part.checkpointRangeBytes = rangeBytes;
            change();
          }
          const task = downloads.enqueue({
            ...part.options,
            rejectHtml: true,
            connections: currentConnections(),
            adaptive: true,
            destination: part.destination,
            storageRoot: job2.root,
            recoverCompleted: true
          });
          active2.task = task;
          const off = task.subscribe((progress) => {
            if (job2.state === "pausing") return;
            if (ACTIVE.includes(progress.state)) job2.state = progress.state;
            const completedBytes = progress.completedBytes ?? progress.written ?? 0;
            if (completedBytes > 0 || !part.written) part.written = completedBytes;
            part.total = progress.total;
            job2.written = job2.parts.reduce((sum, item) => sum + item.written, 0);
            job2.total = job2.parts.every((item) => item.total != null) ? job2.parts.reduce((sum, item) => sum + item.total, 0) : null;
            job2.received = progress.received || 0;
            job2.connections = progress.connections || 0;
            job2.bytesPerSecond = progress.bytesPerSecond || 0;
            if (++ticks % 20 === 0) {
              delete job2.launches;
              try {
                save({ sync: false });
              } catch (error2) {
                job2.error = `Queue save failed: ${error2.message}`;
                task.cancel();
              }
              if (index === 0) checkHeaders(job2, `${part.destination}.part`, task);
            }
            emit2();
          });
          let result;
          try {
            result = await task.done;
          } finally {
            off();
          }
          part.written = result.written ?? part.total ?? part.written;
          job2.written = job2.parts.reduce((sum, item) => sum + item.written, 0);
          // The same refusal a single file gets: a volume the host left under 1 KB is not one.
          const sent = tinyTransfer(part.destination);
          if (sent !== null) throw new Error(refusedTransfer(sent));
          part.completed = true;
          change();
          const refusal = index === 0 && archives?.inspect && (await optionalHeaders(archives, [part.destination], "first part"))?.refusal;
          if (refusal) throw new Error(refusal);
        }
      } finally {
        delete active2.streamed;
        if (streamed && (job2.state === "pausing" || job2.parts.some((part) => !part.completed))) {
          streamed.task.cancel();
          await streamed.done;
          streamed = null;
        }
      }
      if (job2.state === "pausing") return;
      await extract(job2, job2.parts.map((part) => part.destination), streamed);
      notifications.show(t("downloads.notice.complete"), job2.title);
      if (job2.state === "installer-required" && canInstall()) await install(job2);
    }
    function lostPartial(job2) {
      const kept = (path) => fs.exists(path) || fs.exists(`${path}.part`);
      if (job2.parts) return job2.parts.some((part) => (part.written || part.completed) && !kept(part.destination));
      return job2.written > 0 && !kept(job2.downloadDestination || job2.artifact.destination);
    }
    function holding(root2) {
      const lost = jobs.filter((job2) => job2.root === root2 && ["paused", "failed"].includes(job2.state) && lostPartial(job2));
      const unmarked = lost.filter((job2) => job2.error !== DELETED);
      for (const job2 of unmarked) job2.error = DELETED;
      if (unmarked.length) change();
      return jobs.filter((job2) => job2.root === root2 && (BUSY.includes(job2.state) || job2.state === "paused") && !lost.includes(job2));
    }
    // What a finished transfer left: under TINY_FILE_BYTES no game, archive or package ever comes, so
    // it is the host's error page, an empty body or a stub. The byte count of the file itself, else of
    // the partial the engine may still hold; null when neither can be read (then nothing is claimed).
    function tinyTransfer(path) {
      const bytes = (target) => {
        try {
          return fs.stat(target)?.size ?? null;
        } catch {
          return null;
        }
      };
      const sizes = [bytes(path), bytes(`${path}.part`)].filter((size) => size !== null);
      if (!sizes.length) return null;
      const size = Math.max(...sizes);
      return size < TINY_FILE_BYTES ? size : null;
    }
    function refusedTransfer(size) {
      return size ? `The source sent ${size} bytes instead of the file (under 1 KB). Choose another source.` : "The source sent no file at all. Choose another source.";
    }
    // A wait for a busy host (BUSY_RETRY_DELAYS): armed when the wait begins, and it hands the job
    // back to the queue when its own wait is over. Paused, removed or finished meanwhile, it does
    // nothing; if another download still runs, that one's own end picks the job up again.
    function forgetRetry(job2) {
      const timer = retryTimers.get(job2.id);
      if (timer) clearTimeout(timer);
      retryTimers.delete(job2.id);
    }
    function armRetry(job2) {
      forgetRetry(job2);
      const left = Math.max(0, (job2.retryAt || 0) - Date.now());
      retryTimers.set(job2.id, setTimeout(() => {
        retryTimers.delete(job2.id);
        if (!jobs.includes(job2) || job2.state !== "queued") return;
        // The timer and the wait's own clock are two clocks: the timer can run out a hair before
        // retryAt. Sending the job away there would leave it queued for ever with nobody left to
        // pick it up, so the wait simply arms itself again for what is left of it.
        if ((job2.retryAt || 0) > Date.now()) return armRetry(job2);
        debug(`[download-queue] ${job2.id}: its wait for the busy host is over; asking again`);
        try {
          change();
        } catch (failure) {
          job2.error = `Queue save failed: ${failure.message}`;
          emit2();
        }
        pump(job2);
      }, left));
    }
    // The busy answer itself: how many waits this job has had decides the next one's length, and
    // past them all it fails as any other source does (the message stays the source's own).
    function busyWait(job2, error2) {
      const attempt = (job2.busyRetries || 0) + 1;
      const delay = busyRetryDelays[attempt - 1];
      job2.busyRetries = attempt;
      job2.retryAt = Date.now() + delay;
      // Back to the queue's waiting line: the row keeps its Pause, and pump() skips it until the
      // clock runs out (ready()). The wait is said in the words its length deserves.
      job2.state = "queued";
      const span = delay >= 60000 ? `${Math.round(delay / 60000)} minutes` : `${Math.max(1, Math.round(delay / 1000))} ${delay < 2000 ? "second" : "seconds"}`;
      job2.error = `${cause(error2.message).replace(/[.\s]+$/, "")}. Asking again in ${span}.`;
      console.log(`[download-queue] ${job2.id}: ${cause(error2.message)} - waiting ${span} (wait ${attempt} of ${busyRetryDelays.length})`);
      armRetry(job2);
      try {
        change();
      } catch (failure) {
        job2.error = `Queue save failed: ${failure.message}`;
        emit2();
      }
    }
    // A source with a policy of its own (retry-policy.js): the wait is the seconds it asked for,
    // read from its own answer, and the policy's maxWaits is how many of them may come in a row
    // before the source fails as any other does and the player picks another. A wait that has
    // brought real progress (the policy's progressBytes) starts the count over.
    function cooldownWait(job2, error2) {
      const policy = policyFor(error2.kind);
      if (!policy) return false;
      if ((job2.written || 0) >= policy.progressBytes) delete job2.cooldownWaits;
      const attempt = (job2.cooldownWaits || 0) + 1;
      if (attempt > policy.maxWaits) return false;
      job2.cooldownWaits = attempt;
      const delay = Math.max(1, Number(error2.seconds) || 0) * 1e3;
      job2.retryAt = Date.now() + delay;
      // Back to the queue's waiting line, as a busy host's wait does (busyWait above): the row keeps
      // its Pause, and pump() skips it until the clock runs out (ready()).
      job2.state = "queued";
      const span = delay >= 60000 ? `${Math.round(delay / 60000)} minutes` : `${Math.max(1, Math.round(delay / 1000))} ${delay < 2000 ? "second" : "seconds"}`;
      job2.error = `${cause(error2.message).replace(/[.\s]+$/, "")}. Asking again in ${span}.`;
      debug(`[download-queue] ${job2.id}: ${error2.kind} asked to be left alone for ${span} (wait ${attempt} of ${policy.maxWaits})`);
      armRetry(job2);
      try {
        change();
      } catch (failure) {
        job2.error = `Queue save failed: ${failure.message}`;
        emit2();
      }
      return true;
    }
    // Queued, or waiting out a busy host with its own wait already over.
    function ready(job2) {
      return job2.state === "queued" && (!(job2.retryAt || 0) || (job2.retryAt || 0) <= Date.now());
    }
    function pump(first) {
      // An open verification no longer holds the queue: what is queued downloads meanwhile.
      if (active2) return;
      const job2 = first && ready(first) ? first : jobs.find(ready);
      if (!job2) return;
      forgetRetry(job2);
      active2 = { job: job2, task: null };
      void execute(job2);
    }
    // A drive is the id in its downloads/.drive-id, written the first time a download uses it: the
    // root's device:inode changes with every boot on a USB drive, the file stays.
    function storageIdentity(job2) {
      const info = fs.stat(job2.root);
      if (!info?.isDirectory) throw new Error("Storage disconnected. Reconnect the selected drive.");
      const file = `${job2.root}/downloads/.drive-id`;
      let identity = fs.exists(file) ? String(fs.readFile(file)).trim() : "";
      const named = job2.rootIdentity?.startsWith("drive:");
      if (!identity) {
        if (named && job2.root !== "/data") throw new Error("Storage changed. Reconnect the original drive.");
        identity = `drive:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
        fs.mkdir(`${job2.root}/downloads`, { recursive: true });
        fs.writeFile(file, identity, { sync: true });
      }
      if (job2.rootIdentity && job2.rootIdentity !== identity) {
        // A task from before the id file holds device:inode instead; its partial files still on this drive vouch for it.
        if (job2.root !== "/data" && (named || lostPartial(job2))) throw new Error("Storage changed. Reconnect the original drive.");
        job2.rootIdentity = identity;
      }
      return identity;
    }
    function partialFiles(job2) {
      storageIdentity(job2);
      if (!job2.rootIdentity) throw new Error("This older task has no storage identity. Preserve and inspect its partial files.");
      if (fs.exists(job2.parts?.[job2.partIndex]?.destination || job2.downloadDestination || job2.artifact.destination)) throw new Error("A final file exists. Retry to verify and recover it.");
      const destination = job2.parts?.[job2.partIndex]?.destination || job2.downloadDestination || job2.artifact.destination;
      const paths = [".part", ".resume", ".resume.tmp", ".complete", ".complete.tmp"].map((suffix) => destination + suffix);
      for (const path of paths) {
        const info = fs.stat(path);
        if (info && !info.isFile) throw new Error(`Cannot discard a non-file: ${path}`);
      }
      return paths;
    }
    function setFiles(job2) {
      storageIdentity(job2);
      if (!job2.rootIdentity) throw new Error("This older task has no storage identity. Preserve and inspect its partial files.");
      const extracted = job2.output?.startsWith(`${job2.root}/downloads/extracted/`) && !job2.publishTo ? [job2.output] : [];
      return [setDirectory(job2), ...extracted].filter((path) => !jobs.some((other) => other !== job2 && [other.release.parts && setDirectory(other), other.output, other.publishTo, other.artifact.destination, other.downloadDestination].some((owned2) => owned2 && (owned2 === path || owned2.startsWith(`${path}/`)))));
    }
    const removePath = (path) => fs.removeAsync(path).catch((error2) => {
      throw new Error(`Its files were not deleted: ${error2.message}`);
    });
    const removeAll = (paths) => Promise.all(paths.map(removePath));
    async function removing(job2, work) {
      const state = job2.state;
      job2.state = "removing";
      job2.removingFrom = state;
      try {
        change();
      } catch {
        emit2();
      }
      let result;
      try {
        result = await work();
      } catch (error2) {
        console.log(`[download-queue] ${job2.id} not deleted:`, error2.message);
        job2.state = state;
        delete job2.removingFrom;
        job2.error = error2.message;
        try {
          change();
        } catch {
          emit2();
        }
        throw error2;
      }
      job2.state = state;
      delete job2.removingFrom;
      return result;
    }
    const onOriginalStorage = (job2) => {
      try {
        storageIdentity(job2);
        return true;
      } catch {
        return false;
      }
    };
    async function forgetCancelled(job2) {
      const started = Date.now();
      debug(`[download-queue] ${job2.id} cancelled; deleting its files`);
      try {
        await forget(job2);
        debug(`[download-queue] ${job2.id} files deleted in ${Math.round((Date.now() - started) / 1e3)} s`);
      } catch (error2) {
        delete job2.cancelling;
        job2.error = error2.message;
        console.log(`[download-queue] ${job2.id} files not deleted:`, error2.message);
      }
      try {
        change();
      } catch {
        emit2();
      }
      pump();
    }
    async function forget(job2) {
      if ((job2.rootIdentity || job2.written) && !job2.adopted && onOriginalStorage(job2)) {
        const paths = job2.release.parts ? setFiles(job2) : partialFiles(job2);
        if (job2.state === "queued") job2.state = "paused";
        await removing(job2, () => removeAll(paths));
      }
      const previous = jobs;
      jobs = jobs.filter((item) => item !== job2);
      try {
        save();
      } catch (error2) {
        jobs = previous;
        throw error2;
      }
    }
    async function shadowRequest2(route2, body = {}) {
      if (platform !== "ps5") throw new Error("ShadowMount registration requires a PS5.");
      return shadowRequest(http, route2, body);
    }
    async function registered3(job2) {
      const paths = [job2.artifact.destination, job2.output, job2.publishTo, ...job2.published || []].filter(Boolean);
      const info = (title) => shadowRequest2("games/info", { title_id: title }).catch((error2) => {
        if (/HTTP 404/.test(error2.message)) return null;
        throw error2;
      });
      const listed2 = await info(job2.consoleTitleId ?? job2.titleId);
      if (within2(listed2?.path, paths, job2.root)) return listed2;
      for (const image of await mountedImages(shadowRequest2, paths, job2.root).catch(() => null) ?? []) {
        const title = mountedTitle(image);
        if (!title || title === listed2?.title_id) continue;
        const game = await info(title);
        if (within2(game?.path, paths, job2.root)) {
          job2.consoleTitleId = title;
          noteTitle(job2, title);
          return game;
        }
      }
      return !fs.exists(job2.artifact.destination) && listed2?.managed ? listed2 : null;
    }
    function titleIn(folder) {
      try {
        return JSON.parse(fs.readFile(`${folder}/sce_sys/param.json`)).titleId || null;
      } catch {
        return null;
      }
    }
    // The title id the files themselves carry (a PKG's header, an extracted or mounted game's
    // param.json) against the game the player chose. A link can bring another game's file past
    // every check before it downloads; this is the one that reads the game itself. Another region
    // of the same game has its own id too, so a difference is shown on the row, never acted on.
    function noteTitle(job2, title) {
      if (!title || !job2.titleId || job2.titleMismatch || String(title).toUpperCase() === String(job2.titleId).toUpperCase()) return;
      job2.titleMismatch = String(title).toUpperCase();
      console.log(`[download-queue] ${job2.id}: the files are ${job2.titleMismatch}, the game chosen is ${job2.titleId}`);
      change();
    }
    function mountedTitle(image) {
      let folders = [];
      try {
        folders = fs.readDir(image.mount_point).filter((entry2) => entry2.isDirectory).map((entry2) => `${image.mount_point}/${entry2.name}`);
      } catch {
      }
      for (const folder of [image.mount_point, ...folders]) {
        const title = titleIn(folder);
        if (title) return title;
      }
      return null;
    }
    async function logStorage(log2) {
      try {
        const { mounts = [] } = await shadowRequest2("storage");
        for (const mount of mounts) {
          log2(`statfs ${mount.mount_point} (${mount.source}, ${mount.filesystem}): total ${mount.total_bytes}, free ${mount.free_bytes}, available ${mount.available_bytes}, used ${mount.used_bytes}`);
        }
      } catch (error2) {
        log2(`storage not read: ${error2.message}`);
      }
    }
    const deletions = /* @__PURE__ */ new WeakMap();
    async function deleteJob(job2) {
      const log2 = (message) => console.log(`[download-queue] delete ${job2.id}: ${message}`);
      const paths = ownedPaths(job2);
      let uninstall = null;
      if (job2.artifact.nextAction === "shadowmount" && platform === "ps5") {
        const check = () => mountedImages(shadowRequest2, paths, job2.root).catch((error2) => {
          throw new Error(`ShadowMount could not say whether the image is mounted, so its files were kept: ${error2.message}`);
        });
        let mounted = await check();
        if (mounted === null) log2("ShadowMount is not running, so none of its files is mounted");
        else {
          let released = false;
          const game = await registered3(job2).catch((error2) => {
            log2(`game info failed: ${error2.message}`);
            return void 0;
          });
          log2(game ? `ShadowMount game ${game.title_id} at ${game.path}, runtime ${game.runtime_path || "none"}, installed ${game.installed}, managed ${game.managed}, mounted ${game.mounted}` : `ShadowMount ${game === null ? "has no game" : "was not asked about the game"} of ${job2.titleId}`);
          log2(mounted.length ? `mounted: ${mounted.map((image) => image.path).join(", ")}` : "none of its files is mounted");
          if (game !== null) {
            try {
              await shadowRequest2("games/uninstall", { title_id: game?.title_id ?? job2.installedTitleId ?? job2.titleId });
              log2("uninstalled");
              released = true;
            } catch (error2) {
              log2(`uninstall failed: ${error2.message}`);
              const unknown = /HTTP 404/.test(error2.message);
              if (game?.installed || game === void 0 && !unknown) throw new Error(`ShadowMount did not uninstall it, so its files were kept: ${error2.message}`);
              if (!unknown) uninstall = error2;
            }
          }
          const titles = new Set(mounted.map((image) => game && within2(game.path, [image.path], job2.root) ? game.title_id : mountedTitle(image)));
          if (game?.mounted) titles.add(game.title_id);
          titles.delete(null);
          for (const title of titles) {
            await shadowRequest2("games/unmount", { title_id: title }).then(() => {
              log2(`unmounted ${title}`);
              released = true;
            }, (error2) => log2(`unmount of ${title} failed: ${error2.message}`));
          }
          for (let attempt = 0; mounted.length && released && attempt < 5; attempt++) {
            if (attempt) await wait(1e3);
            mounted = await check() ?? [];
          }
          if (mounted.length) {
            log2(`still mounted: ${mounted.map((image) => image.path).join(", ")}`);
            throw new Error(`ShadowMount still has ${mounted[0].path} mounted, so its files were kept. Close any game and try again; if it stays mounted, delete the game from ShadowMount's web page (port 10101), which unmounts it first.`);
          }
        }
      }
      const before = fs.diskUsage(job2.root).free;
      for (const path of paths) {
        if (!fs.exists(path)) continue;
        const info = fs.stat(path);
        await removePath(path);
        log2(`deleted ${path}${info?.isDirectory ? " (folder)" : `, ${info?.size || 0} bytes`}`);
      }
      const after = fs.diskUsage(job2.root).free;
      log2(`${job2.root} free went from ${before} to ${after} bytes (${after - before} freed)`);
      if (platform === "ps5") void logStorage(log2);
      const previous = jobs;
      jobs = jobs.filter((item) => item !== job2);
      try {
        save();
      } catch (error2) {
        jobs = previous;
        throw error2;
      }
      emit2();
      return uninstall;
    }
    async function markInstalled(candidates2) {
      let found = false;
      let learned = false;
      for (const job2 of candidates2) {
        const known = job2.consoleTitleId;
        const game = await registered3(job2);
        learned || (learned = job2.consoleTitleId !== known);
        if (!game?.installed || !jobs.includes(job2) || job2.state !== "downloaded") continue;
        job2.state = "installed";
        job2.message = t("downloads.installed");
        job2.error = "";
        job2.installedTitleId = game.title_id;
        found = true;
      }
      if (found || learned) change();
      return found;
    }
    async function checkInstalls(id) {
      const candidates2 = jobs.filter((job2) => job2.state === "downloaded" && job2.artifact.nextAction === "shadowmount" && (id === void 0 || job2.id === id));
      if (platform !== "ps5" || !candidates2.length) return false;
      try {
        return await markInstalled(candidates2);
      } catch (error2) {
        console.log("[download-queue] ShadowMount install check failed:", error2.message);
        return false;
      }
    }
    let syncing = null;
    const syncInstalls = (id) => syncing ?? (syncing = checkInstalls(id).finally(() => {
      syncing = null;
    }));
    let running;
    for (const job2 of jobs.filter((item) => item.restore)) {
      const was = job2.restore;
      delete job2.restore;
      try {
        storageIdentity(job2);
        fs.diskUsage(job2.root);
      } catch {
        continue;
      }
      if (was === "running" && (job2.launches || 0) >= 2) continue;
      if (was === "running") {
        job2.launches = (job2.launches || 0) + 1;
        running = job2;
      }
      job2.state = "queued";
      job2.error = "";
    }
    if (jobs.some((job2) => job2.state === "queued")) {
      change();
      pump(running);
    }
    // `why` names the path that stopped the capture: with a session alive, the stop says itself and
    // who asked for it (state/debug-log.js debug, on with padrino.debug=1) — from the outside every
    // stop used to look identical, so a log could not tell a taken link from a closed dialog.
    function stopCapture(job2, why) {
      const session = captures.get(job2.id);
      if (session) {
        captures.delete(job2.id);
        session.cancel.cancel();
        session.task?.cancel();
        debug(`[browser-capture] ${job2.id}'s capture stopped: ${why}`);
      }
      delete job2.captureState;
      delete job2.captureError;
      delete job2.captureMode;
      delete job2.captureFile;
    }
    // A pasted link is the player's own, and it takes the job over: before it does, it must name
    // this download's game and look like the file this download is waiting for (approved
    // 2026-12-28). What comes back here is thrown to the URL dialog, which shows it beside the
    // field and keeps it open, so a wrong paste is corrected where it was made. A refusal never
    // rewrites or deletes anything.
    var PASTED_TITLE_ID = /\b((?:CUSA|PPSA)\d{5})\b/i;
    async function checkPastedLink(job2, url) {
      // The id the file must name, when the game has one this pattern can read: a link that names
      // another title id is another game or another region — the same words the console's own files
      // raise when they do not match the row they landed on (downloads.titleMismatch).
      const expected = PASTED_TITLE_ID.exec(String(job2.titleId || ""))?.[1]?.toUpperCase();
      const named = [...String(url).matchAll(/\b((?:CUSA|PPSA)\d{5})\b/gi)].map((match) => match[1].toUpperCase());
      if (expected && named.some((id) => id !== expected))
        throw new Error(t("downloads.titleMismatch", { found: [...new Set(named)].join(", "), expected }));
      // What the host says the file is: a page is not the file, a 404/410 is a link that no longer
      // works, and a file of another size is another file. Every answer is best-effort — a host
      // that refuses a HEAD, sends no length or never answers lets the link through, as it always
      // did. The timeout only bounds the wait: the console's own HEAD has no deadline of its own.
      const asked = http.request(url, { method: "HEAD", maxBytes: 8 * 1024 });
      asked.catch(() => {}); // a refusal after the race below is answered by it, not left hanging
      let head;
      try {
        head = await Promise.race([
          asked,
          new Promise((done) => {
            const timer = setTimeout(() => done(null), 8e3);
            timer.unref?.();
          })
        ]);
      } catch (failure) {
        console.log(`[download-queue] ${job2.id}: the pasted link could not be checked: ${failure.message}`);
        return;
      }
      if (!head) {
        console.log(`[download-queue] ${job2.id}: the pasted link's host did not answer a HEAD in 8 s; the link is taken as given`);
        return;
      }
      if (head.status === 404 || head.status === 410) throw new Error(t("errors.linkGone"));
      if (/text\/html/i.test(String(head.headers?.["content-type"] || ""))) throw new Error(t("errors.linkIsPage"));
      const length = Number(head.headers?.["content-length"]);
      const wanted = job2.parts ? job2.parts[job2.partIndex]?.total : job2.total;
      if (Number.isFinite(length) && length > 0 && wanted > 0 && Math.abs(length - wanted) > 1024 ** 3)
        throw new Error(t("downloads.linkWrongSize", { found: formatBytes(length), expected: formatBytes(wanted) }));
    }
    function continueJob(job2, url, verifiedOptions) {
      if (job2.state !== "awaiting-browser" || active2?.job === job2) return;
      webURL(url);
      if (!(job2.parts?.[job2.partIndex]?.written ?? job2.written) && job2.rootIdentity && !job2.adopted) {
        for (const path of partialFiles(job2)) if (fs.exists(path)) fs.remove(path);
      }
      if (job2.parts) job2.parts[job2.partIndex].options = verifiedOptions;
      job2.options = job2.parts ? void 0 : verifiedOptions;
      job2.directURL = verifiedOptions ? void 0 : url;
      // Captured from the browser: if it waits in the queue too long, its refusal means expired.
      job2.capturedLink = Boolean(verifiedOptions);
      stopCapture(job2, "the link was taken");
      delete job2.reresolved;
      job2.message = "";
      job2.error = "";
      job2.state = "queued";
      change();
      pump(job2);
    }
    // A multi-volume archive's last volume is smaller than the others. When a Vikingfile set's last
    // listed volume is as big as its first, the archive goes on past it and can never be extracted
    // (issue #42: 100 GB downloaded for nothing): checked from both pages' public sizes before the
    // first volume downloads. A page that can't be read lets the download go on, as before.
    const SIZE_UNITS = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4, KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3, TIB: 1024 ** 4 };
    const pageBytes = (metadata) => metadata?.displaySize ? metadata.displaySize.value * (SIZE_UNITS[metadata.displaySize.unit] ?? 0) : 0;
    async function lastVolumeIsFull(job2, first, signal) {
      if (!job2.parts || job2.parts.length < 2 || job2.partIndex !== 0) return false;
      const lastPart = job2.release.parts?.at(-1);
      const last = lastPart?.sources?.[job2.parts.at(-1)?.sourceIndex || 0];
      if (!last || vikingLinkPage(last) || !/vik[i1]ngfile\.(?:com|site)\/f\//.test(last.browserUrl || last.url || "")) return false;
      try {
        const lastMetadata = await describeVikingCapture(http, last, signal);
        const [firstBytes, lastBytes] = [pageBytes(first), pageBytes(lastMetadata)];
        // The pages round sizes ("9.90 GB"): only a last volume shown at least as big as the first
        // counts as full, as all 30 cut sets found on 2026-10-18 were.
        return firstBytes > 0 && lastBytes >= firstBytes;
      } catch (error2) {
        console.log("[browser-capture] the last volume's page could not be read:", error2.message);
        return false;
      }
    }
    async function captureBrowser(job2, source2, session) {
      const current = () => captures.get(job2.id) === session && jobs.includes(job2) && job2.state === "awaiting-browser";
      let handingOff = false;
      try {
        const linkPage = vikingLinkPage(source2);
        console.log("[browser-capture] source:", sourceForLog(source2, job2.browserUrl));
        const deadline = Date.now() + LINK_CAPTURE_SECONDS * 1e3;
        let metadata = null;
        if (linkPage) {
          // A vault hides which Vikingfile page it opens, so the capture first takes that page; its
          // public metadata then names the file exactly, as a direct Vikingfile source's does.
          session.task = browserCapture.capture({ prefix: VIKING_PAGE_PREFIX, suffix: "/", timeoutSeconds: LINK_CAPTURE_SECONDS });
          await armedCapture(session.task);
          if (!current()) return;
          job2.captureState = "capturing";
          change();
          debug("[browser-capture] capture armed; opening browser");
          if (!linking?.openURL(webURL(job2.browserUrl).url)) throw new Error("The browser could not open. Retry or enter the final file link.");
          const page = await session.task.done;
          if (!current()) return;
          console.log("[browser-capture] the vault opened", page.url, "- reading its public file metadata");
          metadata = await describeVikingCapture(http, { ...source2, url: page.url, browserUrl: page.url }, session.cancel.signal);
          if (!current()) return;
          requirePart(linkPageMetadata(source2).part, metadata.filename);
          console.log("[browser-capture] Vikingfile names", metadata.filename, "- capturing that file");
        } else {
          debug("[browser-capture] reading public file metadata");
          metadata = await describeVikingCapture(http, source2, session.cancel.signal);
          if (!current()) return;
          if (await lastVolumeIsFull(job2, metadata, session.cancel.signal)) {
            if (!current()) return;
            console.log("[browser-capture] the set's last volume is as big as the first: the archive goes on past it");
            captures.delete(job2.id);
            job2.state = "failed";
            job2.error = "Incomplete RAR archive or missing volume.";
            delete job2.captureState;
            change();
            pump();
            return;
          }
        }
        // The file's name carries the game's title id: capture by that id (anchor mode), which
        // takes the file from whatever server Vikingfile serves it from — the download nodes
        // (ar., am., zo.) match none of the /d/ prefixes, so a node's link could never be
        // captured (general for every game, 2026-12-20). A name without the id anchors on its own
        // whole spelling, which the payload decodes from the link's percent-encoding. The exact
        // name is still checked after the capture.
        const id = captureAnchor(job2.titleId);
        const anchor = id && metadata.filename.toUpperCase().includes(id) ? id : metadata.filename;
        // A link the probe takes and the check refuses (an expired route, another volume, another
        // host's copy of the same file) does not end the session: the payload scans on past it
        // until the deadline, up to six refusals, and a restart resumes from the fingerprints the
        // fresh pass reported — so a link a previous attempt left in memory is never taken twice
        // (the other hosts' route keeps the same list).
        const rejected = [];
        let validated = null;
        while (!validated) {
          const seconds = Math.floor((deadline - Date.now()) / 1e3);
          if (seconds < 5) throw new Error("The verification ran out of time. Reopen the page and retry.");
          // The vault's page session already fingerprinted what memory held before it opened, so
          // its file capture resumes from that; a direct source's first pass runs fresh, before
          // the page opens, and only a refusal restarts it with the same fingerprints.
          const resume = linkPage || rejected.length > 0;
          session.task = browserCapture.capture({ prefix: "https://", suffix: `/${anchor}`, timeoutSeconds: seconds, rejected, resume });
          if (!resume) {
            await armedCapture(session.task);
            if (!current()) return;
            debug("[browser-capture] capture armed; opening browser");
            if (!linking?.openURL(webURL(job2.browserUrl).url)) throw new Error("The browser could not open. Retry or enter the final file link.");
          }
          job2.captureState = "capturing";
          change();
          const result = await session.task.done;
          if (!current()) return;
          job2.captureState = "validating";
          change();
          console.log("[browser-capture] link captured:", linkForLog(result.url), "- validating one-byte range");
          try {
            validated = await validateVikingCapture(http, result.url, metadata, session.cancel.signal);
          } catch (error2) {
            if (!current() || rejected.length >= 6) throw error2;
            console.log("[browser-capture] refused", linkForLog(result.url), "and scanning on:", error2.message);
            rejected.push(result.url);
          }
        }
        if (!current()) return;
        if (metadata.filename) job2.fileName = metadata.filename;
        source2.sizeBytes = validated.expectedBytes;
        if (!job2.parts) job2.total = validated.expectedBytes;
        notifications.show(t("downloads.notice.captured"), job2.title);
        debug("[browser-capture] file validated; handing off to queue");
        handingOff = true;
        continueJob(job2, validated.url, {
          url: validated.url,
          expectedBytes: validated.expectedBytes,
          sha256: source2.sha256 || void 0,
          rejectHtml: true
        });
        debug(`[browser-capture] handoff finished; state: ${job2.state}`);
      } catch (error2) {
        if (!current() && !(handingOff && jobs.includes(job2) && job2.state === "queued" && active2?.job !== job2)) return;
        console.log("[browser-capture] failed:", error2.message);
        session.cancel.cancel();
        session.task?.cancel();
        captures.delete(job2.id);
        job2.state = "awaiting-browser";
        job2.captureState = "failed";
        job2.captureError = error2.message;
        change();
        pump();
      }
    }
    // A file that names no game waits for the player's word, shown in the capture dialog.
    function confirmCapturedFile(job2, session, found) {
      return new Promise((resolve) => {
        session.decide = (accepted) => {
          delete session.decide;
          delete job2.captureFile;
          resolve(accepted);
        };
        session.cancel.signal.addEventListener("abort", () => session.decide?.(false));
        job2.captureState = "confirm";
        job2.captureFile = { name: found.filename, bytes: found.expectedBytes };
        // The player is in the browser: the console's notification says a file waits for their word.
        notifications.show(t("downloads.notice.confirm"), job2.title);
        change();
      });
    }
    /** The same capture for a host whose check only the browser can pass: the vault's mirrors,
     * Akirabox, Datanodes. The file link appears on the page, or when its download starts, and the
     * browser's memory is read for it: the human never types it. */
    async function captureBrowserLink(job2, source2, session) {
      const current = () => captures.get(job2.id) === session && jobs.includes(job2) && job2.state === "awaiting-browser";
      let handingOff = false;
      try {
        const anchor = captureAnchor(job2.titleId);
        // A LinkVault record's catalog size is the whole vault's, not the file's: compared with the
        // captured file it refused the right one every time. Only a direct host's size is evidence.
        const vaulted = webURL(job2.browserUrl).host === "link-vault.org";
        const catalogBytes = vaulted ? null : source2.sizeBytes || null;
        // What is being hunted is named here on purpose: when a capture comes back empty this is the
        // only place that says what it was looking for and where, and "near misses 0" on its own
        // cannot tell a wrong anchor from a page that never showed the link.
        console.log("[browser-capture] source:", sourceForLog(source2, job2.browserUrl),
          "- watching any file link carrying", anchor || "(any file link)",
          "- part", linkPageMetadata(source2).part || "-", "size", catalogBytes || "unknown");
        const akiraBox = /(?:^|\.)akirabox\.(?:com|to)$/.test(webURL(job2.browserUrl).host) || vaulted && /#AkiraBox$/.test(job2.browserUrl);
        const akiraPart = akiraBox ? linkPageMetadata(source2).part : null;
        // A link the probe refuses (a page, an expired route) does not end the session: the payload
        // scans on past it until the deadline, as upstream store 1.3.5 does, up to six refusals. The
        // restart resumes from the first pass's fingerprints, so the links that appeared since stay new.
        const deadline = Date.now() + LINK_CAPTURE_SECONDS * 1e3;
        const rejected = [];
        let validated = null;
        while (!validated) {
          const seconds = Math.floor((deadline - Date.now()) / 1e3);
          if (seconds < 5) throw new Error("Captured file failed validation or expired. Reopen the page and retry.");
          const resume = rejected.length > 0;
          session.task = browserCapture.capture({ prefix: LINK_PREFIX, suffix: `/${anchor}`, timeoutSeconds: seconds, rejected, resume });
          if (!resume) {
            await armedCapture(session.task);
            if (!current()) {
              // Nobody ever said why the browser stayed closed: the session ended while the first
              // pass settled (stopCapture names who ended it), so this exit says it too.
              debug(`[browser-capture] the capture went stale before the browser opened (${job2.id} is ${job2.state})`);
              return;
            }
            debug("[browser-capture] capture armed; opening browser");
            if (!linking?.openURL(webURL(job2.browserUrl).url)) throw new Error("The browser could not open. Retry or enter the final file link.");
          }
          job2.captureState = "capturing";
          change();
          const result = await session.task.done;
          if (!current()) return;
          job2.captureState = "validating";
          change();
          if (otherSourceLink(result.url, source2)) {
            if (rejected.length >= 6) throw new Error("Captured link belongs to another source. Reopen the page and retry.");
            console.log("[browser-capture] passed over", linkForLog(result.url), "- another source's link, scanning on");
            rejected.push(result.url);
            continue;
          }
          console.log("[browser-capture] link captured:", linkForLog(result.url), "- validating one-byte range");
          let found;
          try {
            // The page it was captured from goes along as the Referer: a CDN that refuses a bare
            // probe (AkiraBox and similar) answers once the page it serves is named.
            found = await validateCapturedLink(http, result.url, { anchor, sizeBytes: catalogBytes, referer: job2.browserUrl }, session.cancel.signal);
            // An AkiraBox set's parts are captured one by one, and the part before is still in the
            // browser's memory, on the same host and named for the same game: the file has to be the
            // part this source is.
            if (akiraPart) requirePart(akiraPart, found.filename);
          } catch (error2) {
            if (!current() || rejected.length >= 6) throw error2;
            console.log("[browser-capture] refused", linkForLog(result.url), "and scanning on:", error2.message);
            rejected.push(result.url);
            continue;
          }
          if (found.unbound) {
            console.log(`[browser-capture] ${linkForLog(result.url)} names no game (${found.filename || "no file name"}, ${found.expectedBytes} bytes); asking the player`);
            const accepted = await confirmCapturedFile(job2, session, found);
            if (!current()) return;
            console.log("[browser-capture] player", accepted ? "accepted it" : "refused it");
            if (!accepted) {
              if (rejected.length >= 6) throw new Error("None of the captured files was this game's. Reopen the page and retry.");
              rejected.push(result.url);
              continue;
            }
          }
          validated = found;
        }
        if (!current()) return;
        if (validated.filename) job2.fileName = validated.filename;
        // The file's real length replaces the one the catalog could not know, as for Vikingfile.
        source2.sizeBytes = validated.expectedBytes;
        if (!job2.parts) job2.total = validated.expectedBytes;
        notifications.show(t("downloads.notice.captured"), job2.title);
        debug("[browser-capture] file validated; handing off to queue");
        handingOff = true;
        continueJob(job2, validated.url, {
          url: validated.url,
          expectedBytes: validated.expectedBytes,
          sha256: source2.sha256 || void 0,
          rejectHtml: true
        });
        debug(`[browser-capture] handoff finished; state: ${job2.state}`);
      } catch (error2) {
        if (!current() && !(handingOff && jobs.includes(job2) && job2.state === "queued" && active2?.job !== job2)) {
          // The session ended while this failure was in flight, so the report below would name a
          // capture that is already gone: dropped silently, the failure said nothing at all (a log
          // with no "failed:" line and a capture that stopped on its own).
          debug(`[browser-capture] ${job2.id}: dropping a failure from a capture that is no longer current: ${error2.message}`);
          return;
        }
        console.log("[browser-capture] failed:", error2.message);
        session.cancel.cancel();
        session.task?.cancel();
        captures.delete(job2.id);
        job2.state = "awaiting-browser";
        job2.captureState = "failed";
        job2.captureError = error2.message;
        change();
        pump();
      }
    }
    return {
      snapshot,
      // The queue's own list, at the moment it is asked for (Repair, Start over, Settings).
      jobs: () => jobs,
      // Take some jobs out and keep the rest, saving at once (Start over).
      prune(keep) {
        const before = jobs.length;
        jobs = jobs.filter((job) => keep(job));
        const dropped = before - jobs.length;
        if (dropped) save();
        return dropped;
      },
      subscribe(listener) {
        listeners4.add(listener);
        listener(snapshot());
        return () => listeners4.delete(listener);
      },
      // `streamMode`: "console" hands a PKG to the PS5's own Downloads, "here" keeps it in Padrino Store;
      // none tries the console first, as before the question existed.
      enqueue(game, release, root2, { streamMode, alternatives } = {}) {
        const id = `${game.id}/${release.id}`;
        const existing = jobs.find((job2) => job2.id === id);
        if (existing) return existing.id;
        if (release.unavailableReason) throw new Error(release.unavailableReason);
        const artifact2 = artifactFor(release, root2);
        if (fs.exists(artifact2.destination)) throw new Error("Destination already exists. Choose another release or inspect the existing file.");
        // The same game's own earlier attempt can hold the file's name (a renamed row from a
        // catalog update): it stands down when dead, answers for the press when alive, and
        // another game's name is still refused.
        const owned = jobs.find((job2) => job2.artifact.destination === artifact2.destination && job2.id !== id);
        if (owned) {
          if (!owned.id.startsWith(`${game.id}/`)) throw new Error("Another queued release owns this filename.");
          if (!["failed", "cancelled", "completed"].includes(owned.state)) {
            owned.requestedId = release.id;
            save();
            return owned.id;
          }
          jobs.splice(jobs.indexOf(owned), 1);
          save();
        }
        const orphan = fs.exists(`${artifact2.destination}.part`);
        if (jobs.length === 32) jobs = jobs.filter((job2) => !COMPLETE.includes(job2.state));
        if (jobs.length === 32) throw new Error("Queue has 32 unfinished downloads. Finish or remove one first.");
        if (release.sizeBytes) {
          const pending2 = holding(root2);
          const held = orphan ? Math.min(fs.stat(`${artifact2.destination}.part`)?.size || 0, release.sizeBytes) : 0;
          const need = stillNeeded({ release, artifact: artifact2, total: release.sizeBytes, written: held });
          // A drive the console would not let us measure is not a full one: only a real figure can
          // say a game does not fit.
          let free = null;
          try {
            free = fs.diskUsage(root2).free;
          } catch {
            free = null;
          }
          const shortfall = spaceShortfall(root2, need, free, pending2);
          if (shortfall) throw new Error(shortfall);
        }
        jobs.push({
          id,
          gameId: game.id,
          ...streamMode === "console" || streamMode === "here" ? { streamMode } : {},
          // A source of another region or edition names its file's own title id as foreignTitleId
          // (never as titleId: titleId is this game's id, set by release-cache from the file):
          // the capture looks for it, and the files carry it, so it is no "another game?" warning.
          titleId: release.foreignTitleId || release.titleId || game.titleId || game.id,
          title: game.title,
          release: { ...release },
          requestedId: release.id,
          root: root2,
          artifact: artifact2,
          state: "queued",
          written: 0,
          total: release.sizeBytes || null,
          error: "",
          // The same game's other rows that are the same file on another host (game/sources.js
          // fallbacks): where failOver moves the job when this source turns out to be gone. At
          // most four, and none of them once a byte has been written.
          ...(alternatives?.length ? { fallbacks: alternatives.slice(0, 4) } : {})
        });
        try {
          if (orphan) Object.assign(jobs.at(-1), { rootIdentity: storageIdentity(jobs.at(-1)), adopted: true });
          change();
        } catch (error2) {
          jobs.pop();
          throw error2;
        }
        if (active2) debug(`[download-queue] ${id} queued behind ${active2.job.id} (${active2.job.state})`);
        pump();
        return id;
      },
      pause(id) {
        const job2 = find(id);
        if (job2.state === "queued") {
          // A job waiting out a busy host stops waiting when it is paused, as any queued job does.
          forgetRetry(job2);
          delete job2.retryAt;
          job2.state = "paused";
        } else if (active2?.job === job2 && ACTIVE.includes(job2.state)) {
          job2.state = "pausing";
          active2.cancel?.cancel();
          active2.task?.cancel();
        }
        change();
      },
      /** Installs a downloaded PKG again, after the console refused it or the app closed while installing. */
      install(id) {
        const job2 = find(id);
        if (job2.state !== "installer-required" || !canInstall()) return;
        job2.install = true;
        job2.state = "queued";
        job2.error = "";
        change();
        pump();
      },
      get installs() {
        return canInstall();
      },
      resume(id) {
        const job2 = find(id);
        if (job2.state !== "paused" && job2.state !== "failed") return;
        delete job2.reresolved;
        // The player asks to go now: no wait for a busy host stands in the way, and the count of
        // them starts again (the source may well answer this time).
        forgetRetry(job2);
        delete job2.retryAt;
        delete job2.busyRetries;
        delete job2.cooldownWaits;
        job2.state = "queued";
        job2.error = "";
        change();
        pump();
      },
      // The player's own password for an archive the known ones did not open.
      retryWithPassword(id, password) {
        const job2 = find(id);
        if (typeof password !== "string" || !password || password.length > 1024 || password.includes("\0")) throw new Error("Invalid archive password.");
        job2.manualPassword = password;
        this.resume(id);
      },
      async restart(id) {
        const job2 = find(id);
        if (!["paused", "failed", "awaiting-browser"].includes(job2.state) || active2?.job === job2) return;
        // A partial this app did not write ("adopted", left by an earlier session) is what the last
        // attempt stopped on: its checkpoint names another run and can never be resumed. Retry is the
        // player asking to start over, so that partial goes with the rest; refusing here left the task
        // failed for good, with no way to resume it or begin it again (issue #111).
        const adopted = job2.adopted;
        delete job2.adopted;
        const paths = !job2.parts?.[job2.partIndex]?.completed && (adopted || job2.options || job2.rootIdentity || job2.written || fs.exists(job2.artifact.destination + ".part") || fs.exists(job2.artifact.destination + ".resume")) ? partialFiles(job2) : [];
        stopCapture(job2, "restart");
        if (paths.length) await removing(job2, () => removeAll(paths));
        delete job2.directURL;
        delete job2.reresolved;
        forgetRetry(job2);
        delete job2.retryAt;
        delete job2.busyRetries;
        delete job2.cooldownWaits;
        if (job2.parts?.[job2.partIndex] && !job2.parts[job2.partIndex].completed) {
          job2.parts[job2.partIndex].written = 0;
          delete job2.parts[job2.partIndex].options;
          delete job2.parts[job2.partIndex].checkpointRangeBytes;
        }
        job2.written = job2.parts ? job2.parts.reduce((sum, part) => sum + part.written, 0) : 0;
        job2.bytesPerSecond = 0;
        delete job2.options;
        delete job2.checkpointRangeBytes;
        delete job2.inspected;
        job2.state = "queued";
        job2.error = "";
        change();
        pump();
      },
      remove(id) {
        const job2 = find(id);
        if (!["paused", "failed", "awaiting-browser", ...COMPLETE].includes(job2.state) || active2?.job === job2) return;
        stopCapture(job2, "remove");
        // A removed row stops serving its package: the console's download of it stops too.
        if (job2.proxy && !job2.proxy.done) {
          unwatch(job2.id);
          void unserve(job2.proxy);
        }
        const previous = jobs;
        jobs = jobs.filter((item) => item !== job2);
        try {
          save();
        } catch (error2) {
          jobs = previous;
          throw error2;
        }
        emit2();
        pump();
      },
      /**
       * Uninstalls a finished game from ShadowMount and, once ShadowMount's image list shows none of the
       * task's paths mounted, deletes everything the task put on its drive and forgets it. A ShadowMount
       * that does not answer mounts nothing, so the files go. Each step is logged.
       */
      async deleteFromDisk(id) {
        const job2 = find(id);
        if (deletions.has(job2)) return deletions.get(job2);
        if (!COMPLETE.includes(job2.state)) return;
        const deletion = (async () => {
          storageIdentity(job2);
          const uninstall = await removing(job2, () => deleteJob(job2));
          if (uninstall) throw new Error(`Deleted from disk, but ShadowMount did not uninstall it: ${uninstall.message}`);
        })().finally(() => deletions.delete(job2));
        deletions.set(job2, deletion);
        return deletion;
      },
      // `fallback` opens the PS5's browser instead of the page inside the app: the page asks for it
      // when its engine cannot show the page (downloads/PageBrowser.jsx), and it counts from there.
      openBrowser(id, { fallback = false } = {}) {
        const job2 = find(id);
        if (job2.state !== "awaiting-browser") return;
        const source2 = job2.parts ? job2.currentSource : job2.release;
        const viking = sourceKind(source2) === "vikingfile" || vikingLinkPage(source2);
        const anchor = viking ? "" : captureAnchor(job2.titleId);
        // The page inside the app takes the check when its engine came up: no capture is armed on
        // the PS5's browser (nothing there reads), the page's own events carry the links — offered
        // back here one by one, taken like the player's own pasted link (continueWithLinks) — and
        // the dialog becomes the page (captureState "page", downloads/CaptureLayer.jsx).
        if (!fallback && builtInBrowser()) {
          if (jobs.some((other) => other !== job2 && other.captureState === "page"))
            throw new Error("Another download's page is open. Close it first.");
          stopCapture(job2, "the page took the check");
          job2.captureState = "page";
          delete job2.captureError;
          change();
          return;
        }
        if (browserCapture && (viking || anchor)) {
          if (captures.has(id)) return;
          // A verification may be done while another download runs: the captured link waits in the
          // queue for its turn, and if it expired by then the download asks for the check again. The
          // console's browser is read for one capture at a time.
          if (captures.size) throw new Error("Another download's verification is open. Finish or cancel it first.");
          const session = { cancel: cancellation(), task: null };
          captures.set(id, session);
          job2.captureState = "preparing";
          delete job2.captureError;
          // A vault's Vikingfile capture takes the vault's longer window, and says so.
          if (viking && !vikingLinkPage(source2)) delete job2.captureMode;
          else job2.captureMode = "link";
          change();
          if (viking) void captureBrowser(job2, source2, session);
          else void captureBrowserLink(job2, source2, session);
          return;
        }
        if (!linking?.openURL(webURL(job2.browserUrl).url)) {
          // The dialog has to show this: a refused open used to throw with the job carrying no
          // capture state at all, so nothing told the player why nothing opened — the failed
          // capture's dialog is what offers the file link by hand (downloads/BrowserCaptureDialog.jsx).
          job2.captureState = "failed";
          job2.captureError = "The browser could not open. Open this source on another device.";
          change();
          throw new Error(job2.captureError);
        }
        job2.message = t("downloads.afterVerification");
        change();
      },
      /** The player's answer about a captured file that names no game: download it, or scan on. */
      confirmCapturedFile(id, accepted) {
        captures.get(id)?.decide?.(Boolean(accepted));
      },
      cancelBrowserCapture(id, { manual = false } = {}) {
        const job2 = find(id);
        stopCapture(job2, manual ? "the player chose to type the file link" : "the dialog or the page closed it");
        if (manual) job2.captureState = "failed";
        change();
        pump();
      },
      continueWithURL(id, url) {
        return continueWithLinks(id, [url]);
      },
      // The player's own links for one download (pasted-links.js): the first continues it, but not
      // before it looks like this download's own file (checkPastedLink). A refusal is thrown to
      // the URL dialog, which shows it and keeps the field (2026-12-28).
      async continueWithLinks(id, links) {
        const list = (Array.isArray(links) ? links : [links]).filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()).slice(0, MAX_LINKS);
        if (!list.length) return;
        const job2 = find(id);
        if (job2.state === "awaiting-browser") await checkPastedLink(job2, list[0]);
        if (list.length > 1) job2.linkPool = list.slice(1);
        else delete job2.linkPool;
        continueJob(job2, list[0]);
      },
      /** Marks finished images (all, or job `id`'s) ShadowMount has installed since as installed; false when none or it can't be asked. */
      syncInstalls,
      /** A package the Files screen installed by itself: the download it came from no longer offers "Install
       * PKG" (testers, 2026-10-18). Only a download still waiting for its install moves. */
      packageInstalled(path) {
        let found = false;
        for (const job2 of jobs) {
          const paths = [job2.artifact?.destination, job2.downloadDestination, job2.output, ...job2.packages ?? []];
          if (job2.state !== "installer-required" || !paths.includes(path)) continue;
          job2.state = "installed";
          job2.message = t("downloads.installed");
          job2.error = "";
          found = true;
        }
        if (found) change();
        return found;
      },
      /** Frees the engine's one archive task, for the updater: a set extracting while it downloads extracts after its download instead. */
      async yieldArchives() {
        const streamed = active2?.streamed;
        if (streamed) {
          streamed.task.cancel();
          await streamed.done;
        }
      },
      /** Whether the queue keeps the console awake: some download is queued or running. */
      get awake() {
        return awake2;
      },
      /** Discards the partial file and forgets the task; an active one is paused first. */
      async cancel(id) {
        const job2 = find(id);
        if (COMPLETE.includes(job2.state) || job2.state === "removing") return;
        if (active2?.job === job2) {
          job2.cancelling = true;
          this.pause(id);
          return;
        }
        stopCapture(job2, "the download was cancelled");
        forgetRetry(job2);
        delete job2.retryAt;
        await forget(job2);
        emit2();
        pump();
      },
      async register(id) {
        const job2 = find(id);
        if (job2.artifact.nextAction !== "shadowmount" || !COMPLETE.includes(job2.state)) return;
        try {
          if (await markInstalled([job2]).catch(() => false)) return;
          const version2 = await shadowRequest2("version");
          if (!version2.capabilities?.includes("rescan")) throw new Error("This ShadowMount version has no rescan API. Use its automatic scan.");
          await shadowRequest2("scan", { reset_attempts: false });
          job2.message = t("downloads.installRequested");
          job2.error = "";
        } catch (error2) {
          job2.error = error2.message;
        }
        change();
      },
      /**
       * Moves a finished homebrew image to another drive via ShadowMount games/move.
       * Rewrites the job's root and owned paths so delete/sync keep working, then persists.
       */
      async relocate(id, newRoot) {
        const job2 = find(id);
        if (!COMPLETE.includes(job2.state)) throw new Error("Only a finished download can be moved.");
        if (newRoot === job2.root) throw new Error("It is already on that drive.");
        storageIdentity(job2);
        const info = fs.stat(newRoot);
        if (!info?.isDirectory) throw new Error("The destination drive is not connected.");
        const size = job2.total || 0;
        const free = (() => {
          try {
            return fs.diskUsage(newRoot).free;
          } catch {
            return null;
          }
        })();
        if (free !== null && free < size + MARGIN2) throw new Error("Not enough space on the destination drive.");
        fs.mkdir(`${newRoot}/homebrew`, { recursive: true });
        const oldRoot = job2.root;
        const prefix = (path) => path?.startsWith(`${oldRoot}/`) ? `${newRoot}${path.slice(oldRoot.length)}` : path;
        job2.artifact = {
          ...job2.artifact,
          directory: prefix(job2.artifact.directory),
          destination: prefix(job2.artifact.destination)
        };
        if (job2.output) job2.output = prefix(job2.output);
        if (job2.publishTo) job2.publishTo = prefix(job2.publishTo);
        if (job2.downloadDestination) job2.downloadDestination = prefix(job2.downloadDestination);
        job2.root = newRoot;
        job2.state = "moving";
        job2.error = "";
        job2.message = t("downloads.moving");
        change();
        requestAwake("move", power);
        try {
          const reply = await shadowRequest2("games/move", {
            title_id: job2.consoleTitleId ?? job2.titleId,
            destination_dir: `${newRoot}/homebrew`
          });
          const jobId = reply.job_id;
          if (!jobId) throw new Error("ShadowMount did not accept the move.");
          for (;;) {
            await wait(700);
            const status = await shadowRequest2("games/storage/status", { job_id: jobId });
            if (status.total_bytes) {
              job2.written = status.processed_bytes || 0;
              job2.total = status.total_bytes;
              emit2();
            }
            if (status.phase === "done" || status.phase === "completed") break;
            if (status.phase === "failed" || status.phase === "error") throw new Error(status.error || "Move failed.");
            if (status.phase === "cancelled") throw new Error("Move cancelled.");
          }
          job2.rootIdentity = storageIdentity(job2);
          job2.state = COMPLETE.includes(job2.state) ? job2.state : "downloaded";
          job2.message = t("downloads.moved");
          job2.error = "";
        } catch (error2) {
          job2.root = oldRoot;
          job2.artifact = {
            ...job2.artifact,
            directory: prefix(job2.artifact.directory)?.replace(newRoot, oldRoot) ?? job2.artifact.directory,
            destination: prefix(job2.artifact.destination)?.replace(newRoot, oldRoot) ?? job2.artifact.destination
          };
          if (job2.output) job2.output = job2.output.replace(newRoot, oldRoot);
          if (job2.publishTo) job2.publishTo = job2.publishTo.replace(newRoot, oldRoot);
          if (job2.downloadDestination) job2.downloadDestination = job2.downloadDestination.replace(newRoot, oldRoot);
          job2.error = error2.message;
          job2.message = "";
          throw error2;
        } finally {
          releaseAwake("move", power);
          change();
        }
      }
    };
  }

export { BUSY, COMPLETE, createDownloadQueue };
