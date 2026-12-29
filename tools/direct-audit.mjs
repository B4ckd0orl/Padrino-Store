#!/usr/bin/env node
// Reports how the catalog's sources are had: every URL read through the app's own code
// (game/sources.js describeSource) and counted into the three groups the picker shows — direct,
// page, browser — with the games each group and each host covers, and how many games the sheet
// is left recommending a source the console's browser has to open.
//
// Usage: node tools/direct-audit.mjs [--live] [--per-host N] [--out FILE]
//   --live        ask a sample of every host what it answers for one of its files (read-only:
//                 one GET, the first bytes only, nothing written anywhere)
//   --per-host N  URLs to ask per host with --live (default 3)
//   --out FILE    write the whole report as JSON
//
// This tool only reads. Marking a link dead is tools/check-links.mjs --mark's job, and no rule in
// app/ changes because of anything reported here: a host's answer today is evidence for the next
// phase to read, not a verdict the store acts on by itself.
import { register } from 'node:module';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = resolve(root, 'app');
const args = process.argv.slice(2);
const LIVE = args.includes('--live');
const after = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};
const OUT = after('--out', '');
const PER_HOST = Math.max(1, parseInt(after('--per-host', '3'), 10) || 3);

// The app modules import @ps5-react/core for native APIs this tool never calls: the tests' loader
// stubs it out. Everything else is the app's own code, unchanged.
register(pathToFileURL(resolve(app, 'state/download-queue-test-loader.mjs')).href, pathToFileURL(`${root}/`).href);
const { describeSource, preferredRelease } = await import(pathToFileURL(resolve(app, 'game/sources.js')).href);

const files = readdirSync(resolve(app, 'data/releases')).filter((name) => name.endsWith('.json')).sort();
const groups = { direct: 0, page: 0, browser: 0, unavailable: 0 };
const recommend = { direct: 0, page: 0, browser: 0, unavailable: 0 };
const hosts = new Map();
const samples = new Map();
let games = 0;
let urls = 0;
let withoutBrowser = 0;

const groupOf = (release) => {
  try {
    return describeSource(release).group;
  } catch {
    // A row the app's own reader refuses is a row nothing can be had from: it counts as browser.
    return 'browser';
  }
};
const hostOf = (release) => String(release.provider || '(none)').toLowerCase().replace(/^www\./, '');

for (const name of files) {
  let releases;
  try {
    releases = JSON.parse(readFileSync(resolve(app, 'data/releases', name), 'utf8'));
  } catch {
    continue;
  }
  if (!Array.isArray(releases) || !releases.length) continue;
  games += 1;
  let usable = false;
  for (const release of releases) {
    const group = groupOf(release);
    groups[group] = (groups[group] || 0) + 1;
    urls += 1;
    if (group === 'direct' || group === 'page') usable = true;
    const host = hostOf(release);
    const entry = hosts.get(host) || { urls: 0, games: new Set(), groups: {} };
    entry.urls += 1;
    entry.games.add(name);
    entry.groups[group] = (entry.groups[group] || 0) + 1;
    hosts.set(host, entry);
    const address = release.browserUrl || release.url;
    if (address && LIVE) {
      const list = samples.get(host) || [];
      if (list.length < PER_HOST) list.push(address);
      samples.set(host, list);
    }
  }
  if (usable) withoutBrowser += 1;
  let top = releases[0];
  try {
    top = releases[preferredRelease(releases)];
  } catch {
    // A list the ranking refuses falls back to its first row, as the sheet would.
  }
  recommend[groupOf(top)] = (recommend[groupOf(top)] || 0) + 1;
}

const share = (value) => `${(value / Math.max(games, 1) * 100).toFixed(1)}%`;
const report = {
  generated: new Date().toISOString().slice(0, 10),
  games,
  urls,
  groups,
  gamesWithoutBrowserSource: withoutBrowser,
  recommendation: recommend,
  hosts: [...hosts].map(([host, entry]) => ({
    host,
    urls: entry.urls,
    games: entry.games.size,
    groups: entry.groups,
  })).sort((a, b) => b.urls - a.urls),
};

console.log(`direct-audit: ${games} games, ${urls} sources`);
console.log(`  sources taken without the console's browser: ${withoutBrowser} games (${share(withoutBrowser)}) have at least one`);
console.log('  sources by group:');
for (const group of ['direct', 'page', 'browser', 'unavailable']) {
  console.log(`    ${group.padEnd(11)} ${String(groups[group]).padStart(6)} urls`);
}
console.log('  the sheet recommends:');
for (const group of ['direct', 'page', 'browser']) {
  console.log(`    ${group.padEnd(11)} ${String(recommend[group]).padStart(6)} games (${share(recommend[group])})`);
}
console.log('  hosts by volume:');
for (const entry of report.hosts.slice(0, 20)) {
  const best = Object.entries(entry.groups).sort((a, b) => b[1] - a[1]).map(([group, count]) => `${group}:${count}`).join(' ');
  console.log(`    ${entry.host.padEnd(28)} urls=${String(entry.urls).padStart(5)} games=${String(entry.games).padStart(4)}  ${best}`);
}

// What the host answers when it is asked for one of its own files. A page where the file should
// be is a host a resolver has to read; an answer the file itself is a host already had directly;
// 404/410 says the link is gone rather than gated. Nothing is written to the catalog either way.
const UA = 'Mozilla/5.0 (PlayStation 5/14.42) PadrinoStore/1.0 (link audit; one GET per sample)';
async function probe(address) {
  const started = Date.now();
  try {
    const response = await fetch(address, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': UA, Accept: '*/*', Range: 'bytes=0-1023' },
    });
    let head = '';
    if (response.body) {
      const reader = response.body.getReader();
      const { value } = await reader.read();
      await reader.cancel().catch(() => {});
      head = new TextDecoder().decode(value || new Uint8Array()).slice(0, 400);
    }
    const type = String(response.headers.get('content-type') || '');
    let verdict;
    if (response.status === 404 || response.status === 410) verdict = 'gone';
    else if (response.status === 401 || response.status === 403) verdict = 'wall';
    else if (response.status === 429) verdict = 'busy';
    else if (response.status >= 500) verdict = 'error';
    else if (/text\/html|application\/xhtml/i.test(type) || /^\s*<(!doctype|html|head|body)/i.test(head)) verdict = 'page';
    else verdict = 'file';
    return { verdict, status: response.status, ms: Date.now() - started, host: new URL(response.url).host };
  } catch (failure) {
    const timedOut = failure?.name === 'TimeoutError' || failure?.name === 'AbortError';
    return { verdict: timedOut ? 'timeout' : 'error', ms: Date.now() - started, error: String(failure?.message || failure) };
  }
}

if (LIVE) {
  const tasks = [];
  for (const [host, list] of samples) for (const address of list.slice(0, PER_HOST)) tasks.push({ host, address });
  const answers = new Map();
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const { host, address } = tasks[next++];
      const answer = await probe(address);
      const entry = answers.get(host) || {};
      entry[answer.verdict] = (entry[answer.verdict] || 0) + 1;
      answers.set(host, entry);
      console.log(`  ${host.padEnd(28)} ${answer.verdict.padEnd(8)} ${String(answer.status ?? '-').padStart(4)} ${answer.ms} ms`);
    }
  };
  console.log(`  asking ${tasks.length} addresses on ${answers.size || hosts.size} hosts (one GET each, first bytes only)…`);
  await Promise.all(Array.from({ length: 6 }, () => worker()));
  report.live = [...answers].map(([host, verdicts]) => ({ host, verdicts })).sort((a, b) => b.host.localeCompare(a.host));
  console.log('  what the hosts answered:');
  for (const entry of report.live) {
    console.log(`    ${entry.host.padEnd(28)} ${Object.entries(entry.verdicts).map(([verdict, count]) => `${verdict}:${count}`).join(' ')}`);
  }
}

if (OUT) {
  writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`direct-audit: wrote ${OUT}`);
}
