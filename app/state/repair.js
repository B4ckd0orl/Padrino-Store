// Repair mode: everything the store can put right by itself. A download that died, a queue that
// came back from disk holding jobs that never wrote a byte, a state file the reader had to move
// aside. Each of these was reported as "nothing downloads" or "it stays loading"; all of them are
// things the player should not have to fix by hand.
//
// Pure logic, like backup.js: no React, no contexts. The UI passes fs and gets a report back.

// The files a download writes beside its destination (download-queue.js partialFiles): a finished
// destination is a job's, not an orphan's. The staging files of a split download live in their own
// folder and are handled by orphanedSets below, so they carry no suffix from this list.
var PART_SUFFIXES = ['.part', '.resume', '.resume.tmp', '.complete', '.complete.tmp'];

function entries(fs, dir) {
  try {
    return (fs.readDir(dir) ?? []).map((entry) => (entry && entry.name) || entry).filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * The destinations a job still writes to. Every job in the queue owns its files, whatever state it
 * is in: a repair never second-guesses which jobs are worth keeping. A job the queue has dropped
 * owns nothing, and the next sweep takes its files -- which is the order things happen in, since
 * the queue drops a stuck job before any sweep runs (download-queue.js enqueue).
 */
function ownedOf(jobs) {
  const paths = [];
  for (const job of jobs ?? []) {
    if (!job) continue;
    if (job.downloadDestination) paths.push(job.downloadDestination);
    if (job.artifact && job.artifact.destination) paths.push(job.artifact.destination);
    for (const part of job.parts ?? []) if (part && part.destination) paths.push(part.destination);
  }
  return paths;
}

/**
 * The partial files no job owns any more. `owned` is every destination the queue still writes to,
 * so its own `.part` is never touched however old it is.
 * @returns {{path: string, bytes: number}[]}
 */
function orphanedPartials(fs, dirs, owned = []) {
  const keep = new Set();
  for (const path of owned) {
    keep.add(path);
    for (const suffix of PART_SUFFIXES) keep.add(path + suffix);
  }
  const found = [];
  for (const dir of dirs) {
    for (const name of entries(fs, dir)) {
      const path = `${dir}/${name}`;
      if (keep.has(path)) continue;
      if (!PART_SUFFIXES.some((suffix) => name.endsWith(suffix))) continue;
      let info = null;
      try {
        info = fs.stat(path);
      } catch {}
      if (!info || !info.isFile) continue;
      found.push({ path, bytes: Number(info.size) || 0 });
    }
  }
  return found.sort((a, b) => b.bytes - a.bytes);
}

/**
 * The staging folders of a download split in parts: `downloads/sets/<release>/part-1.bin` and
 * friends, assembled and removed when the set succeeds (download-queue.js artifactFor). They sit
 * outside the folders a partial is written to, so no sweep ever looked in them — a set that died
 * left every part it had fetched behind, which is the largest thing a dead download leaves
 * (2026-12-18).
 * @returns {{path: string, bytes: number}[]}
 */
function orphanedSets(fs, sets, owned = []) {
  const found = [];
  for (const dir of sets ?? []) {
    for (const name of entries(fs, dir)) {
      const path = `${dir}/${name}`;
      let info = null;
      try {
        info = fs.stat(path);
      } catch {}
      if (!info || !info.isDirectory) continue;
      // A job assembling a set holds `part-N.bin` inside it and the folder itself (ownedOf), so
      // only the folders no job reaches any more are given up.
      if (owned.some((held) => held === path || held.startsWith(`${path}/`))) continue;
      let bytes = 0;
      for (const inner of entries(fs, path)) {
        try {
          bytes += Number(fs.stat(`${path}/${inner}`)?.size) || 0;
        } catch {}
      }
      found.push({ path, bytes });
    }
  }
  return found.sort((a, b) => b.bytes - a.bytes);
}

/**
 * A staging folder and everything in it. `removeAsync` is not counted on to take a directory with
 * its contents, so it is emptied by hand first — the parts are the whole point of the folder, and
 * a half-removed one would be an orphan of a new kind. Shared with state/reset.js on purpose.
 */
async function removeTree(fs, path) {
  for (const name of entries(fs, path)) await fs.removeAsync(`${path}/${name}`);
  await fs.removeAsync(path);
}

/**
 * State files the reader had to move aside as unreadable (<name>.unreadable-<timestamp>).
 */
function unreadableState(fs, dir) {
  return entries(fs, dir)
    .filter((name) => /\.unreadable-\d+$/.test(name))
    .map((name) => `${dir}/${name}`);
}

/**
 * One pass over everything repairable. Nothing is deleted here: the caller decides, and reports
 * what it did, so a repair never happens behind the player's back.
 *
 * There is no "stuck job" in the report any more. The queue clears those itself as it takes a new
 * download in (download-queue.js enqueue), so a repair that also claimed to fix them was claiming
 * work it never did -- and never could, since a caller outside the queue only ever gets copies of
 * the job list (2026-12-18).
 */
function inspect({ fs, dirs = [], sets = [], owned = [], jobs = [], stateDir }) {
  const orphaned = orphanedPartials(fs, dirs, [...owned, ...ownedOf(jobs)]);
  const staging = orphanedSets(fs, sets, [...owned, ...ownedOf(jobs)]);
  const unreadable = stateDir ? unreadableState(fs, stateDir) : [];
  const freedBytes = orphaned.reduce((sum, item) => sum + item.bytes, 0)
    + staging.reduce((sum, item) => sum + item.bytes, 0);
  return {
    orphaned,
    staging,
    unreadable,
    freedBytes,
    any: Boolean(orphaned.length || staging.length || unreadable.length)
  };
}

/**
 * The repair itself: drop the partials, the staging folders and the unreadable state. Every path in
 * `removed` is a file or folder on disk that is gone, so the count the UI shows counts one thing
 * only. A partial whose job is still in the queue is never here, so nothing in progress is lost.
 * One file that refuses to go (locked, already gone) no longer stops the sweep: it is logged, left
 * in place, and left out of the count — the number the player reads never includes it (2026-12-28).
 */
async function repair({ fs, dirs = [], sets = [], owned = [], jobs = [], stateDir }) {
  const found = inspect({ fs, dirs, sets, owned, jobs, stateDir });
  const removed = [];
  let failedBytes = 0;
  for (const item of found.orphaned) {
    try {
      await fs.removeAsync(item.path);
      removed.push(item.path);
    } catch (failure) {
      failedBytes += item.bytes;
      console.log(`[repair] partial not removed (${item.path}): ${failure.message}`);
    }
  }
  for (const item of found.staging) {
    try {
      await removeTree(fs, item.path);
      removed.push(item.path);
    } catch (failure) {
      failedBytes += item.bytes;
      console.log(`[repair] staging folder not removed (${item.path}): ${failure.message}`);
    }
  }
  for (const path of found.unreadable) {
    try {
      await fs.removeAsync(path);
      removed.push(path);
    } catch (failure) {
      console.log(`[repair] unreadable state file not removed (${path}): ${failure.message}`);
    }
  }
  return { ...found, removed, freedBytes: found.freedBytes - failedBytes };
}

export { inspect, removeTree, repair };
