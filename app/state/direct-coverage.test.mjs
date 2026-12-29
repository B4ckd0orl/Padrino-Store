import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { describeSource } = await import('../game/sources.js');

// The catalog's own line, taken with tools/direct-audit.mjs on 2026-12-29: 2.547 of the 5.087
// games list a source the app takes without the console's browser — a direct address, or a host
// page it reads itself. Every phase that makes another host resolvable raises this number; a
// change that takes one away fails here instead of quietly handing the sheet back to the browser.
// It counts games, not URLs, so a host losing links does not move it.
const LINE = 2547;

test('the catalog keeps its line of sources taken without the browser', () => {
  const RELEASES = new URL('../data/releases/', import.meta.url);
  let games = 0;
  let covered = 0;
  for (const file of readdirSync(RELEASES).filter((name) => name.endsWith('.json'))) {
    let releases;
    try {
      releases = JSON.parse(readFileSync(new URL(file, RELEASES), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(releases) || !releases.length) continue;
    games += 1;
    const hasOne = releases.some((release) => {
      try {
        const group = describeSource(release).group;
        return group === 'direct' || group === 'page';
      } catch {
        // A row the app's own reader refuses is not a source anything can be had from.
        return false;
      }
    });
    if (hasOne) covered += 1;
  }
  assert.ok(games > 5000, `the catalog is on disk (${games} games)`);
  assert.ok(covered >= LINE, `${covered} of ${games} games list a source taken without the browser, below the line of ${LINE}`);
});
