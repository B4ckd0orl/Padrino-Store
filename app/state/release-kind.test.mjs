// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// What a release row is. The labels below are the real ones from the catalog — the store showed them
// all as one flat list of "sources", and hid the DLC it could not name. The rule for "Game + DLC"
// is the one release-sets.js already uses, so the two never disagree.
import assert from 'node:assert/strict';
import test from 'node:test';

import { bundlesDlc, kindOf } from './release-kind.js';

const row = (label, extra = {}) => ({ label, ...extra });

test('the scene names what a file is, and the store now reads it', () => {
  assert.equal(kindOf(row('UPDATE - AkiraBox')), 'update');
  assert.equal(kindOf(row('DLC - AkiraBox')), 'dlc');
  assert.equal(kindOf(row('DLCs FPKG - FileKeeper')), 'dlc');
  assert.equal(kindOf(row('PATCH - AkiraBox')), 'patch');
  assert.equal(kindOf(row('GAME v1.01 - AkiraBox')), 'base', 'the game with its version named is the game');
  assert.equal(kindOf(row('Game (v01.004) (DLC Deluxe Edition) - Vikingfile')), 'base');
  assert.equal(kindOf(row('USA Update v1.03 - Vikingfile')), 'update');
});

test('a backport is the game, not an add-on', () => {
  assert.equal(kindOf(row('4.xx BackPort - DataNodes')), 'base');
  assert.equal(kindOf(row('USA 12.xx BackPort 4.xx - Akirabox')), 'base');
  assert.equal(kindOf(row('EXFAT v01.013 · BackPort 4.xx - FileKeeper')), 'base');
  assert.equal(kindOf(row('Fpkg Backport - VikingFile')), 'base');
});

test('a label naming the game is the game, even with DLC in it', () => {
  // The rule release-sets.js uses: "Game + DLC", "Game (DLCs)", "… incl" name the game itself.
  assert.equal(kindOf(row('Archive (Game + DLC)')), 'base');
  assert.equal(kindOf(row('USA 7.xx Game (v01.004) (DLC Deluxe Edition) - Vikingfile')), 'base');
  assert.equal(kindOf(row('exFAT v01.023 · DLCs Merged · BackPort 4.xx - FileKeeper')), 'base');
});

test('an update that is also a backport is still an update', () => {
  assert.equal(kindOf(row('EUR Update v1.02 BackPort 5.05 - AkiraBox')), 'update');
  assert.equal(kindOf(row('USA Update v1.01 BackPort 5.05/6.72/7.xx - FileKeeper')), 'update');
});

test('a plain file is the game', () => {
  assert.equal(kindOf(row('VikingFile')), 'base');
  assert.equal(kindOf(row('Phantom Blade Zero Deluxe Edition - PPSA34579 (v01.304.642) BKP5.xx+ RJF.pkg')), 'base');
});

test('the version field decides when the label says nothing', () => {
  assert.equal(kindOf({ label: '', filename: 'game.pkg', version: '01.304.642' }), 'base');
  assert.equal(kindOf({ label: '', filename: 'update.pkg', version: '01.304.642' }), 'update');
});

test('every kind the catalog carries is named, one row at a time', () => {
  // Grouping is the sheet's job (game/sources.js sourceSections); what this module owes is that
  // each row is named right, which is what a group is made of.
  const rows = [row('DLC - AkiraBox'), row('UPDATE - VikingFile'), row('VikingFile'), row('PATCH - AkiraBox')];
  assert.deepEqual(rows.map(kindOf), ['dlc', 'update', 'base', 'patch']);
});

// The card's "DLC included" badge (ui/GameCard.jsx, tools/dlc-index.mjs): only a row that says the
// add-ons come with it marks the game, and a row that is a DLC never does.
test('a download that carries the DLCs says so, and only that one does', () => {
  assert.equal(bundlesDlc(row('Game DUMP · v01.002 · DLCs Merged · Backport 4.xx - Akirabox')), true);
  assert.equal(bundlesDlc(row('Game + Update 1.21 + DLC')), true);
  assert.equal(bundlesDlc(row('EUR Base v7.04 5.05+ DLC Included - FileKeeper')), true);
  assert.equal(bundlesDlc(row('USA Update v1.21 All DLC Merged - FileKeeper')), true);
  assert.equal(bundlesDlc(row('Archive (Game + DLC)')), true, 'the archive holds the game and its DLC');
  assert.equal(bundlesDlc(row('DLC - AkiraBox')), false, 'a DLC row adds the add-ons, it does not hold them');
  assert.equal(bundlesDlc(row('DLCs FPKG - FileKeeper')), false);
  assert.equal(bundlesDlc(row('All DLC Merged - VikingFile')), false, 'a pack of add-ons is not the game');
  assert.equal(bundlesDlc(row('UPDATE - AkiraBox')), false);
  assert.equal(bundlesDlc(row('USA 7.xx Game (v01.004) (DLC Deluxe Edition) - Vikingfile')), false, 'the edition is not a bundle the label names');
  assert.equal(bundlesDlc(row('')), false, 'no label, no claim');
});
