#!/usr/bin/env node
// Writes app/data/hltb.js: each game's HowLongToBeat estimate, [main, 100%, votes] in seconds.
//
// HowLongToBeat answers a search API behind a per-session token, and turns down Node's own HTTP
// client on its fingerprint: every call here goes through curl with browser headers, one request
// per catalog title, matched by name against the ten results the API returns. A title whose best
// match scores under --min-score, or that HowLongToBeat has no entry for, is left out of the file,
// and the drawer calls it "Unknown".
//
// The file is rewritten as the run goes, so an interrupted run keeps what it found: run the tool
// again to continue where it stopped. Run it after the importers, before a build.
//
//   node tools/hltb-import.mjs [--limit N] [--filter TEXT] [--min-score 0.6] [--dry-run]
import {execFile} from 'node:child_process';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {games, twins} from '../app/data/catalog.js';

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'app/data/hltb.js');
const CURL = process.platform === 'win32' ? 'curl.exe' : 'curl';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const SEARCH = 'https://howlongtobeat.com/api/search/site';
const HEADERS = [
  '-A', UA,
  '-H', 'Accept: */*',
  '-H', 'Accept-Language: en-US,en;q=0.9',
  '-H', 'Referer: https://howlongtobeat.com/',
  '-H', 'Sec-Fetch-Site: same-origin',
  '-H', 'Sec-Fetch-Mode: cors',
  '-H', 'Sec-Fetch-Dest: empty'
];

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const LIMIT = Number(flag('--limit', Infinity));
const FILTER = flag('--filter', '');
const MIN_SCORE = Number(flag('--min-score', '0.6'));
const DRY_RUN = args.includes('--dry-run');

// One call to curl: the response lands in a file of its own (its body is JSON, the status comes
// back on stdout), so a body with quotes or @ never goes through a shell.
async function curl(url, {body = null, token = null} = {}) {
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  const file = join(tmpdir(), `hltb-${stamp}.json`);
  const request = ['--silent', '--show-error', '--max-time', '30', ...HEADERS];
  if (token) request.push('-H', `x-auth-token: ${token}`);
  if (body) {
    const payload = join(tmpdir(), `hltb-${stamp}.req`);
    writeFileSync(payload, body);
    request.push('-H', 'Content-Type: application/json', '-H', 'Origin: https://howlongtobeat.com', '-X', 'POST', '--data-binary', `@${payload}`);
    try {
      const {status, text} = await curlOut(url, [...request, '-o', file, '-w', '%{http_code}'], file);
      return {status, text};
    } finally {
      rmSync(join(tmpdir(), `hltb-${stamp}.req`), {force: true});
    }
  }
  return curlOut(url, [...request, '-o', file, '-w', '%{http_code}'], file);
}

async function curlOut(url, request, file) {
  let status = '000';
  try {
    ({stdout: status} = await run(CURL, [...request, url], {maxBuffer: 1 << 20, windowsHide: true}));
  } catch (error) {
    status = String(error.stdout ?? '').trim() || '000';
  }
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {}
  rmSync(file, {force: true});
  return {status: status.trim(), text};
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const jitter = (base) => base + Math.floor(Math.random() * 400);

// Titles HowLongToBeat carries under their own spelling: the catalog's edition words come off both
// sides before they are compared, so "Ghost of Tsushima Director's Cut" meets "Ghost of Tsushima".
const PHRASES = [
  [/\bgame of the year\b/gi, ' '],
  [/\bdirector'?s? cut\b/gi, ' '],
  [/\bremastered\b/gi, ' '],
  [/\bremaster\b/gi, ' ']
];
const TAIL_WORDS = new Set([
  'edition', 'editions', 'deluxe', 'premium', 'ultimate', 'definitive', 'complete',
  'anthology', 'collection', 'collections', 'bundle', 'anniversary', 'standard', 'goty', 'hd'
]);
const STOP_WORDS = new Set(['the', 'of', 'a', 'an', 'and']);

function normalize(title) {
  let text = title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  for (const [pattern, space] of PHRASES) text = text.replace(pattern, space);
  return text.replace(/&/g, ' and ').replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// The words left after the edition words come off the end: what the two sides of a match share.
function core(title) {
  let words = normalize(title).split(' ').filter(Boolean);
  while (words.length > 1 && TAIL_WORDS.has(words[words.length - 1])) words.pop();
  return words;
}

// How alike two titles are: the share of words they share, or how much of the shorter one the
// longer holds ("The Legend of Zelda: Breath of the Wild" against a plainer spelling of it).
function similarity(left, right) {
  const a = new Set(left);
  const b = new Set(right);
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  const union = a.size + b.size - shared;
  return Math.max(shared / union, (shared / Math.min(a.size, b.size)) * 0.95);
}

function payload(terms) {
  return JSON.stringify({
    searchType: 'games',
    searchTerms: terms,
    searchPage: 1,
    size: 10,
    searchOptions: {
      games: {
        userId: 0,
        platform: {mode: 'include', values: []},
        sortCategory: 'popular',
        rangeCategory: 'main',
        rangeTime: {},
        gameplay: {
          perspective: {mode: 'include', values: []},
          flow: {mode: 'include', values: []},
          genre: {mode: 'include', values: []}
        },
        year: {mode: 'include', values: []},
        modifier: ''
      },
      users: {sortCategory: 'postcount'},
      lists: {sortCategory: 'follows'},
      filter: '',
      sort: 0,
      randomizer: 0
    },
    useCache: true
  });
}

// The session token is minted per init call and answers "Session expired" when it goes stale, so
// every failure asks for a fresh one before the request is tried again.
let token = null;
async function mint() {
  const {status, text} = await curl(`https://howlongtobeat.com/api/search/site/init?t=${Date.now()}`);
  if (status !== '200' || !text.includes('token')) throw new Error(`init ${status}: ${text.slice(0, 120)}`);
  token = JSON.parse(text).token;
  return token;
}

async function search(terms) {
  for (let attempt = 0; ; attempt++) {
    if (!token) await mint();
    const {status, text} = await curl(SEARCH, {body: payload(terms), token});
    if (status === '200') {
      try {
        return JSON.parse(text);
      } catch {
        throw new Error(`search: unreadable body (${text.slice(0, 80)})`);
      }
    }
    // The token went stale: mint another and ask once more. A refused or throttled client waits
    // out its cooldown instead, and the run stops with its matches on disk when it never clears.
    if (status === '403' && text.includes('Session expired') && attempt < 2) {
      await mint();
      continue;
    }
    if ((status === '403' || status === '429') && attempt < 3) {
      const wait = 60_000 * (attempt + 1);
      console.log(`[hltb] ${status} from the search API, waiting ${wait / 1000}s (${text.slice(0, 60)})`);
      await sleep(wait);
      await mint();
      continue;
    }
    if (attempt < 2) {
      await sleep(jitter(2_000));
      continue;
    }
    throw new Error(`search ${status}: ${text.slice(0, 120)}`);
  }
}

// The best result for a title: first the names that agree, then the right year, the game itself
// rather than its DLC, a PlayStation entry and the crowd behind the estimate.
function bestMatch(words, rows, year) {
  const ranked = rows
    .map((row) => {
      const candidate = core(row.game_name);
      const score = similarity(words, candidate);
      const found = Number.parseInt(row.release_world, 10);
      return {row, score, yearError: Number.isFinite(found) ? Math.abs(found - year) : 2};
    })
    .filter((match) => match.score >= MIN_SCORE)
    .sort((a, b) =>
      b.score - a.score ||
      a.yearError - b.yearError ||
      Number(b.row.game_type === 'game') - Number(a.row.game_type === 'game') ||
      Number((b.row.profile_platform ?? '').includes('PlayStation')) - Number((a.row.profile_platform ?? '').includes('PlayStation')) ||
      (b.row.comp_main_count ?? 0) - (a.row.comp_main_count ?? 0)
    );
  return ranked[0] ?? null;
}

function loadIndex() {
  if (!existsSync(out)) return {};
  const match = readFileSync(out, 'utf8').match(/var hltb = (\{[\s\S]*?\});/);
  return match ? JSON.parse(match[1]) : {};
}

function writeIndex(index) {
  const text = `// Generated by tools/hltb-import.mjs: each game's HowLongToBeat estimate, [main, 100%, votes]
// in seconds. A game HowLongToBeat has no estimate for is left out: the drawer calls it "Unknown".

var hltb = ${JSON.stringify(index)};

export { hltb };
`;
  writeFileSync(out, text);
}

// One query per title and year: the editions of a game share it, and two games that share a name
// ("Resident Evil" in 2002 and in 2019) keep their own estimates apart.
const groups = new Map();
for (const game of [...games, ...twins]) {
  const words = core(game.title);
  if (!words.length) continue;
  const key = `${words.join(' ')}|${game.year ?? ''}`;
  const group = groups.get(key) ?? {words, year: game.year ?? 0, ids: [], title: game.title};
  group.ids.push(game.id);
  groups.set(key, group);
}

const index = loadIndex();
const before = Object.keys(index).length;
let done = 0;
let matched = 0;
let skipped = 0;

for (const group of groups.values()) {
  if (LIMIT <= done) break;
  const held = group.ids.filter((id) => index[id]);
  if (held.length === group.ids.length) continue;
  if (FILTER && !group.title.toLowerCase().includes(FILTER.toLowerCase())) continue;
  done++;
  // A title already matched for one edition answers for the rest of its group without a request.
  if (held.length) {
    for (const id of group.ids) index[id] = index[held[0]];
    matched++;
    continue;
  }
  const terms = group.words.filter((word) => !STOP_WORDS.has(word));
  let result;
  try {
    result = await search((terms.length >= 2 ? terms : group.words).slice(0, 6));
  } catch (error) {
    if (!DRY_RUN) writeIndex(index);
    console.error(`[hltb] stopped: ${error.message}`);
    console.error(`[hltb] ${matched} matched, ${skipped} without estimate, kept in app/data/hltb.js: re-run to continue`);
    process.exit(1);
  }
  await sleep(jitter(450));
  const match = bestMatch(group.words, result.data ?? [], group.year);
  if (match) {
    const {row} = match;
    const main = Math.max(0, Number(row.comp_main) || 0);
    const full = Math.max(0, Number(row.comp_100) || 0);
    const votes = Math.max(0, Number(row.comp_main_count) || 0);
    if (main > 0) {
      for (const id of group.ids) index[id] = [main, full, votes];
      matched++;
    } else {
      skipped++;
    }
    if (process.argv.includes('--verbose')) {
      console.log(`  ${match.score.toFixed(2)} ${group.title} -> ${row.game_name} [${row.game_type}] ${main}s`);
    }
  } else {
    skipped++;
    if (process.argv.includes('--verbose')) console.log(`  ---- ${group.title} (no match)`);
  }
  if (!DRY_RUN && done % 10 === 0) writeIndex(index);
  if (done % 100 === 0) console.log(`[hltb] ${done} queried, ${matched} matched, ${skipped} without estimate`);
}

if (!DRY_RUN) writeIndex(index);
const total = Object.keys(index).length;
console.log(`[hltb] ${matched} matched, ${skipped} without estimate in this run (${done} queried)`);
console.log(`[hltb] app/data/hltb.js holds ${total} games (${before} before)`);
