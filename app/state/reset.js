// Start over, without losing what matters. A store that has been used for months ends up with a
// stuck queue, partial files and state the reader could not read, and there was no clean way out
// short of deleting everything and losing the library with it. That is this clean way: what stays,
// what goes, and a backup taken before anything is touched.
//
// Pure logic, like backup.js: no React. The UI passes fs and gets a report back.

import { inspect, removeTree } from './repair.js';

// What a player would be angry to lose: their list, their history, their searches and their
// settings. Everything here survives a reset.
var KEEP = ['wishlist.json', 'recent.json', 'searches.json', 'filters.json', 'notice.json', 'settings.json'];

// What holds the store back: the queue and the state the reader had to move aside.
var REMOVE = ['downloads.json'];

var BACKUP_KIND = 'padrino-store/reset';

// A job the console is writing right now, or one holding bytes the player has already spent the
// bandwidth on: a reset never gives up either. A paused download is every bit as much in progress as
// one that is moving — it held 40 GB just the same, and dropping it from the queue left the sweep
// free to delete them a half minute later (2026-12-18). Losing 100 GB to a "start over" would be
// worse than everything it fixes.
var RUNNING = ['queued', 'resolving', 'connecting', 'downloading', 'verifying', 'extracting', 'installing'];

/**
 * Whether a job is worth more than the tidying up it is in the way of.
 */
function worthKeeping(job) {
  if (!job) return false;
  if (RUNNING.includes(job.state)) return true;
  if (Number(job.written) > 0) return true;
  return (job.parts ?? []).some((part) => Number(part && part.written) > 0);
}

/**
 * What a reset does. The files it gives up are the ones the store's own sweep would give up
 * (state/repair.js), so a reset and a repair never disagree about what is an orphan.
 * @returns {{keep: string[], remove: string[], orphaned: {path: string, bytes: number}[], staging: {path: string, bytes: number}[], freedBytes: number}}
 */
function resetPlan({ fs, stateDir, dirs = [], sets = [], owned = [], jobs = [] }) {
  const present = (name) => fs.exists(`${stateDir}/${name}`);
  const keep = KEEP.filter(present).map((name) => `${stateDir}/${name}`);
  const remove = REMOVE.filter(present).map((name) => `${stateDir}/${name}`);
  const found = inspect({ fs, dirs, sets, owned, jobs, stateDir });
  return {
    keep,
    remove,
    orphaned: found.orphaned,
    staging: found.staging,
    unreadable: found.unreadable,
    jobs: (jobs ?? []).length,
    freedBytes: found.freedBytes
  };
}

/**
 * The reset itself. `kept` is written back as a backup file first, so even a reset that goes wrong
 * leaves the player's list behind. Nothing in `keep` is ever deleted here, and a download the
 * console is writing right now keeps its files.
 */
async function reset({ fs, stateDir, dirs = [], sets = [], owned = [], jobs = [], queue, now = Date.now() }) {
  // The queue first, and the plan afterwards with what is left. What survives decides what counts as
  // an orphan from here: the files a dropped job held are given up in this same pass rather than
  // left for the next sweep to find. `queue.prune` is the queue's own way to take jobs out and it
  // writes its file at once; splicing the list by hand leaves that file holding what was dropped
  // until the next save, and a crash in between brings it all back -- which is how "start over" used
  // to undo itself (2026-12-18).
  const survivors = (jobs ?? []).filter(worthKeeping);
  const kept = survivors.length;
  if (queue && typeof queue.prune === 'function') {
    queue.prune(worthKeeping);
  } else {
    for (const job of [...(jobs ?? [])]) {
      if (worthKeeping(job)) continue;
      const index = jobs.indexOf(job);
      if (index >= 0) jobs.splice(index, 1);
    }
  }

  const plan = resetPlan({ fs, stateDir, dirs, sets, owned, jobs: survivors });
  const saved = {};
  for (const path of plan.keep) {
    try {
      saved[path.slice(stateDir.length + 1)] = fs.readFile(path);
    } catch (failure) {
      // A kept file that cannot be read is missing from the backup without a word: the reset then
      // restores less than it claims to, so the gap is named here.
      console.log(`[reset] kept file not backed up (${path}): ${failure.message}`);
    }
  }
  const backup = `${stateDir}/padrino-reset-${now}.json`;
  fs.mkdir(stateDir, { recursive: true });
  fs.writeFile(backup, JSON.stringify({ kind: BACKUP_KIND, version: 1, saved }));

  for (const item of plan.orphaned) await fs.removeAsync(item.path);
  // A staging folder is emptied before it goes, the same way state/repair.js does it (removeTree):
  // the parts are the whole point of the folder, and a half-removed one would be an orphan of a new
  // kind.
  for (const item of plan.staging) await removeTree(fs, item.path);
  for (const path of plan.unreadable) await fs.removeAsync(path);

  // `downloads.json` is the queue's own file. With a queue there it has just written what survived,
  // and taking the file out from under it would lose a kept download to a crash before the next
  // save. It is taken only when there was no queue to ask: clearing the file is then the only way
  // left to clear the queue.
  const tookFile = !queue;
  if (tookFile) for (const path of plan.remove) await fs.removeAsync(path);

  return {
    ...plan,
    backup,
    kept,
    removed: (tookFile ? plan.remove.length : 0) + plan.orphaned.length + plan.staging.length + plan.unreadable.length
  };
}

export { reset };
