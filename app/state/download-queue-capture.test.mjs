// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// A browser capture is armed against the payload's own contract (docs/NATIVE-API.md): the prefix is
// the exact Vikingfile download host and the suffix is "/" plus a file name. Passing a generic
// "https://" prefix and a title id as the suffix meant the capture never matched a download route,
// and the job sat on "Preparing the file verification" for good. That regression shipped in v1.57
// and is what this holds the line on.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

const state = resolve(dirname(fileURLToPath(import.meta.url)));
const QUEUE = join(state, 'download-queue.js');
const VIKING = join(state, 'viking-capture.js');

// Every armCapture({...}) literal in the queue.
const specs = (text) => [...text.matchAll(/armCapture\(\s*\{([^}]*)\}\s*\)/g)].map((match) => match[1]);

test('the Vikingfile prefix is the exact download host the payload permits', () => {
  const text = readFileSync(VIKING, 'utf8');
  const declared = /VIKING_PREFIX\s*=\s*"([^"]+)"/.exec(text);
  assert.ok(declared, 'viking-capture.js must declare VIKING_PREFIX');
  assert.equal(declared[1], 'https://vikingfile.com/d/',
    'docs/NATIVE-API.md: "the only permitted prefix is the exact Vikingfile HTTPS download host"');
});

test('every capture armed with a file name uses that host', () => {
  const text = readFileSync(QUEUE, 'utf8');
  const bad = [];
  for (const spec of specs(text)) {
    const byName = /suffix:\s*`\/\$\{metadata\.filename\}`/.test(spec);
    const prefix = /prefix:\s*([A-Z_]+)/.exec(spec)?.[1];
    if (byName && prefix !== 'VIKING_PREFIX') bad.push(spec.trim().slice(0, 90));
  }
  assert.deepEqual(bad, [],
    'a suffix that names a file must be armed against the Vikingfile download host');
});

test('no capture is armed with a bare title id where a file name belongs', () => {
  const text = readFileSync(QUEUE, 'utf8');
  const bad = [];
  for (const spec of specs(text)) {
    // A capture that names a file must name a FILE: an id suffix matched no download route.
    const byName = /suffix:\s*`\/\$\{metadata\.filename\}`/.test(spec);
    const byId = /suffix:\s*fileSuffix\(|suffix:\s*`\/\$\{metadata\.(id|titleId)\}`/.test(spec);
    if (byId) bad.push(spec.trim().slice(0, 90));
    if (byName) assert.match(spec, /metadata\.filename/, 'the suffix must be the file name');
  }
  assert.deepEqual(bad, [], 'a title id is not a suffix the payload can match');
});
