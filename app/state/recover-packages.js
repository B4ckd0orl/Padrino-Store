// Rebuild queue rows from native download sidecars after a power loss. The source is selected only
// when its catalog match is unambiguous; the native worker validates the checkpoint on Resume.
import { checkpointProgress } from './checkpoint-progress.js';
import { vikingFilePage } from './viking-capture.js';

function uniqueRelease(matches) {
  if (matches.length < 2) return matches[0];
  // Manual and imported listings can point to the same VikingFile page. Only the filename
  // fragment is cosmetic. Keep the row with size metadata for the checkpoint fallback.
  const release = matches.find(item => item.sizeBytes) || matches[0];
  const page = String(release.browserUrl || release.url).split('#')[0];
  if (!vikingFilePage(page)) return null;
  return matches.every(item => item.filename === release.filename && item.format === release.format &&
    item.version === release.version && item.category === release.category &&
    (!item.sizeBytes || item.sizeBytes === release.sizeBytes) &&
    [item.url, item.browserUrl].every(url => !url || String(url).split('#')[0] === page)) ? release : null;
}

export function refreshPackageJobs(fs, jobs) {
  let refreshed = false;
  for (const job of jobs) {
    const destination = job.downloadDestination || job.artifact?.destination;
    // A saved row may have incomplete or stale release metadata after a power loss. The actual
    // sidecar pair, rather than the row's former state, determines whether progress can be read.
    if (job.parts || !/\.(?:f?pkg)$/i.test(destination || '') || fs.exists(destination)) continue;
    const progress = checkpointProgress(fs, destination,
      reason => console.log(`[download-queue] checkpoint ${destination}: ${reason}`));
    if (!progress) continue;
    if (job.written !== progress.written || job.total !== progress.total ||
        job.checkpointRangeBytes !== progress.rangeBytes) {
      job.written = progress.written;
      job.total = progress.total;
      job.checkpointRangeBytes = progress.rangeBytes;
      refreshed = true;
      console.log(`[download-queue] restored checkpoint ${destination}: ${progress.written}/${progress.total}`);
    }
  }
  return refreshed;
}

export function recoverPackageJobs({ fs, jobs, gameOf, releasesOf, formats }) {
  const folder = '/data/downloads/packages';
  let entries;
  try {
    entries = fs.readDir(folder);
  } catch {
    return [];
  }
  const recovered = [];
  for (const entry of entries.slice(0, 512)) {
    if (jobs.length + recovered.length >= 32 || !/\.pkg\.part$/i.test(entry.name || '')) continue;
    const filename = entry.name.slice(0, -5);
    const titleId = /(?:^|[^A-Z0-9])((?:PPSA|CUSA|PCSA)\d{5})(?=[^A-Z0-9]|$)/i.exec(filename)?.[1]?.toUpperCase();
    const game = titleId && gameOf(titleId);
    if (!game) continue;
    const destination = `${folder}/${filename}`;
    if ([...jobs, ...recovered].some(job => job.downloadDestination === destination || job.artifact?.destination === destination || job.gameId === game.id)) continue;
    let partial, checkpoint, exists;
    try {
      partial = fs.stat(`${destination}.part`);
      checkpoint = fs.stat(`${destination}.resume`);
      exists = fs.exists(destination);
    } catch {
      continue;
    }
    if (!partial?.isFile || !checkpoint?.isFile || exists) continue;
    const candidates = releasesOf(game.id).filter(release => !release.parts && !release.unavailableReason &&
      ['pkg', 'fpkg'].includes(release.format) && (release.url || release.browserUrl));
    const exact = candidates.filter(release => release.filename === filename);
    const release = uniqueRelease(exact.length ? exact : candidates);
    if (!release) continue;
    let artifact;
    try {
      artifact = formats.artifact({ ...release, filename }, '/data');
    } catch {
      continue;
    }
    if (artifact.destination !== destination) continue;
    // sizeof(native Checkpoint) is 96, followed by one byte for each range. The catalog's
    // reported size may differ slightly from the host's; use it only to identify the range width.
    // Native still checks the checkpoint's exact size, validator and identity before resuming.
    const total = release.sizeBytes;
    const ranges = Number.isSafeInteger(checkpoint.size) && checkpoint.size > 96 ? checkpoint.size - 96 : 0;
    const widths = [4, 16, 32].map(mb => mb * 1024 * 1024);
    const closest = Number.isSafeInteger(total) && total > 0 && ranges ? widths.reduce((best, bytes) =>
      Math.abs(total / bytes - ranges) < Math.abs(total / best - ranges) ? bytes : best) : null;
    const rangeBytes = closest && Math.abs(total / closest - ranges) / ranges < 0.25 ? closest : null;
    const progress = checkpointProgress(fs, destination);
    recovered.push({
      id: `${game.id}/${release.id}`, gameId: game.id, titleId: release.titleId || game.titleId || game.id,
      title: game.title, release: { ...release }, requestedId: release.id, root: '/data',
      artifact, downloadDestination: destination, streamMode: 'here', state: 'paused',
      written: progress?.written ?? 0, total: progress?.total ?? total ?? null, error: '', adopted: true,
      ...((progress?.rangeBytes || rangeBytes) ? { checkpointRangeBytes: progress?.rangeBytes || rangeBytes } : {})
    });
  }
  return recovered;
}
