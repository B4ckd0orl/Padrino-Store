// reconstructed from the esbuild bundle in eboot.bin

import { t } from '../i18n/core.js';

  // "partial download" is the queue's own wording for a partial it adopted from an earlier session
  // (issue #111): its Retry is the one that deletes it and starts over.
  var STALE_PARTIAL = /partial (?:file|download)|checkpoint/i;
  var TASK = /^\w+\.\w+ \/.*?: /;
  var cause = (message) => message.replace(TASK, "");
  var INCOMPLETE_PART = /Volume (\d+) of \d+ looks incomplete/;
  var SHORTFALL = /^Not enough space on (\S+): needs (.+?), (.+?) free(?:( after queued downloads)(?:: (.+))?)?$/;
  var CASES = [
    // Before STALE_PARTIAL: a full disk fails "write partial file".
    [/no space left|ENOSPC/i, "noSpace", "freeThenResume"],
    // An extraction is capped at the space free when it starts: its files outgrew it.
    [/extraction size limit/i, "noSpaceExtract", "freeThenRetryExtract"],
    [/partial files were deleted/i, "partialDeleted", "restart"],
    [STALE_PARTIAL, "staleProgress", "restart"],
    [/file changed since this partial/i, "fileChanged", "restart"],
    [/needs more memory to extract/i, "archiveTooLarge", "otherSource"],
    // A 7z too large for the app's heap extracts in rar-extract (a payload): with the console short of free
    // memory it stops before decoding, and without a payload loader it cannot start.
    [/too little free memory/i, "consoleMemoryBusy", "closeAppsRetry"],
    [/needs the payload loader to extract/i, "archiveNoLoader", "startLoaderRetry"],
    // The engine's heap had no room for the extraction; a fresh launch frees it.
    [/not enough memory to extract/i, "noMemory", "reopenApp"],
    // The console refused the app's own folder: one an earlier run left behind with other
    // credentials can be unwritable once the process is freed. Not a space problem, and not
    // something the player can fix from their internet connection.
    [/permission denied|EACCES|read-only file system|EROFS/i, "dataNotWritable", "dataFix"],
    // Every known password was tried before this shows (download-queue.js), and the downloaded files stay:
    // cancelling would delete them (issue #54).
    [/password is missing|passphrase required/i, "archivePasswordMissing", "passwordKeepFiles"],
    [/archive password|RAR5 password|passphrase/i, "archivePasswordUnknown", "passwordKeepFiles"],
    [/not a game file/i, "notGameFile", "otherSource"],
    [/fake PKGs install only/i, "pkgFirmware", "otherSource"],
    // The package installer is sent to the payload loader (etaHEN, an elfldr): without one the PKG is
    // ready on the drive and only needs installing by hand.
    [/payload loader on port 9021/i, "pkgNoLoader", "installByHand"],
    // A set's last volume ends where the archive goes on, or its first is not where it starts: the source lists
    // too few volumes, and downloading them again fails the same way. A lone archive the worker cannot open
    // fails with the same words; that one is downloaded again.
    [/^(?:Incomplete RAR archive or missing volume|Missing first RAR volume)\.$/, "missingParts", "otherSource", "set"],
    [/missing volume|damaged RAR|cannot read the RAR/i, "damaged", "restartFromZero"],
    // A direct link that answered with a page (a host's check where the file should be): named
    // before "browser verification", which it would otherwise read as (issue #1).
    [/opens a web page, not the file/i, "linkIsPage", "otherSource"],
    [/browser verification/i, "needsBrowser", "openSource"],
    [/interrupted/i, "interrupted", "resume"],
    // sharer.sh's own states, said as the queue words any host's: a file it no longer has, one its
    // download password no longer opens, and its pauses, which are a wait and not a dead link.
    [/Sharer has no file for this link|Sharer could not prepare this file/i, "linkGone", "otherSource"],
    [/Sharer needs this file's download password/i, "sharerLocked", "otherSource"],
    [/Sharer (?:is still preparing|'s downloads are paused)/i, "serverBusy", "busyWait"],
    // A share the host has let go is said in words: Mocha's own API answered HTTP 410 with
    // {"error":"Share link is inactive"} to every share in the catalog (asked 2026-12-29), and a
    // status code already reads as a dead link below — these words are read too, so a host that
    // moves them onto a 200 reads the same, instead of as a check the browser could pass.
    [/share link no longer works/i, "linkGone", "otherSource"],
    // A host that turns free players away in words rather than a status: "server overloaded, upgrade
    // to premium for priority access". Waiting does not open it and the file is not gone - the way
    // out is another source, which is what the game now has.
    [/server overloaded|upgrade to (?:a )?premium|priority access/i, "serverBusy", "otherSource"],
    [/space/i, "noSpace", "freeThenRetry"],
    [/storage (disconnected|changed|identity)|reconnect|original storage root/i, "driveDisconnected", "reconnect"],
    [/HTTP (404|410|403|401)\b/, "linkGone", "otherSource"],
    [/HTTP (429|5\d\d)\b/, "serverBusy", "busyWait"],
    // Before the connection catch-all below: this is not the player's internet, it is the console
    // refusing the app its filesystem, so no request can start at all (firmware 14.00+ is the case
    // that leaves the title here). Telling them to check their connection sends them the wrong way.
    [/console filesystem elevation|networking is not initialized/i, "noConsoleAccess", "noConsoleAccess"],
    [/resolve|connect|timeout|timed out|unreachable|receiving data|SSL|network/i, "noConnection", "checkConnection"],
    [/SHA|hash|verification|mismatch|changed the resource|truncated/i, "damaged", "restartFromZero"]
  ];
  // Shown as it is written: the queue's own wording (a captured link's, a busy host's countdown).
  var PLAIN = /ShadowMount|from another source holds this name|Asking again in/;
  // ShadowMount's own wording is shown as it is too, because it carries what to do next — except
  // where it only names a status. Its HTTP 404 is "there is nothing here" (a game it never
  // registered, a scan root that is gone), which tells the player nothing: said as what to check
  // instead (issue #12). Checked before PLAIN, which would show the raw line.
  var SHADOW_CASES = [
    [/^ShadowMount HTTP (?:404|410)\b/, "shadowMount404", "shadowMountCheck"],
    [/^ShadowMount HTTP (?:429|5\d\d)\b/, "serverBusy", "busyWait"],
    [/^This ShadowMount version has no rescan API/, "shadowMountNoRescan", "shadowMountScan"]
  ];
  function explainError(error2, set = false) {
    const message = cause(error2);
    const shadow = SHADOW_CASES.find(([pattern]) => pattern.test(message));
    if (shadow) return { title: t(`errors.${shadow[1]}`), action: t(`errors.action.${shadow[2]}`) };
    if (PLAIN.test(message)) return { title: message, action: "" };
    const part = INCOMPLETE_PART.exec(message);
    if (part) return { title: t("errors.partIncomplete", { part: part[1] }), action: t("errors.action.retryPart") };
    const shortfall = SHORTFALL.exec(message);
    if (shortfall) {
      const [, root2, need, free, queued, holders] = shortfall;
      const action = t("errors.action.freeOrOtherDrive");
      return {
        title: t("errors.noSpaceOn", { root: root2, need, free, queued: queued ? "yes" : "no" }),
        action: holders ? `${action} ${holders}` : action
      };
    }
    const known = CASES.find(([pattern, , , only]) => (!only || set) && pattern.test(message));
    if (!known) return { title: message, action: t("errors.action.retryOrOtherSource") };
    return { title: t(`errors.${known[1]}`), action: t(`errors.action.${known[2]}`) };
  }

export { INCOMPLETE_PART, STALE_PARTIAL, cause, explainError };
