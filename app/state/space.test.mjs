import assert from 'node:assert/strict';
import test from 'node:test';

import {spaceShortfall, stillNeeded} from './space.js';

// The console installs a package to the internal drive, where the file itself also sits until the
// install ends: the two together are what the drive has to have room for (issue #1, the double space).
test('a package installing from the internal drive is counted twice', () => {
  const job = {root: '/data', state: 'downloading', total: 100e9, written: 0, release: {format: 'pkg', sizeBytes: 100e9}};
  assert.equal(stillNeeded(job), 200e9);
  assert.equal(stillNeeded({...job, written: 50e9}), 150e9, 'what it already downloaded counts once');
  assert.equal(stillNeeded({...job, state: 'installing'}), 0, 'the console takes it from there');
  assert.equal(stillNeeded({...job, root: '/mnt/usb'}), 100e9, 'another drive holds only the file');
  assert.equal(stillNeeded({...job, release: {format: 'iso', sizeBytes: 100e9}}), 100e9, 'a source the console does not install keeps one');
});

test('queued downloads reserve the room they will still take, twice for those that install', () => {
  const pending = [{title: 'Game', root: '/data', state: 'downloading', total: 40e9, written: 0, release: {format: 'pkg'}}];
  assert.match(spaceShortfall('/data', 10e9, 70e9, pending), /Not enough space on \/data/);
  assert.equal(spaceShortfall('/data', 10e9, 100e9, pending), '');
  assert.equal(spaceShortfall('/data', 10e9, 70e9, [{...pending[0], root: '/mnt/usb'}]), '', 'the same file on another drive reserves once');
});
