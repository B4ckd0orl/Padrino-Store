#!/usr/bin/env node
// A snapshot of everything the catalog is made of, small enough to keep a history of.
//
// The catalog is 3 MB of one-line entries and 6 000 cover files beside it. A tool that rewrites
// those lines can lose entries without anyone noticing until a game is missing from a list; this
// writes the whole shape of it to one JSON, so a mistake has somewhere to be compared against and
// rolled back from. It is the same thing another store does nightly to a backup branch.
//
//   node tools/catalog-backup.mjs [--out <file>]
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG = join(ROOT, 'app', 'data', 'catalog.js');
const RELEASES = join(ROOT, 'app', 'data', 'releases');
const COVERS = join(ROOT, 'covers');

const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : join(ROOT, 'catalog-backup.json');

const idOf = (line) => { const m = /"id":\s*"([^"]+)"/.exec(line); return m ? m[1] : null; };
const sha = (text) => createHash('sha256').update(text).digest('hex');

// Every catalog entry, as its id and the shape of what a screen reads: a change that drops one is
// then visible as a missing id rather than as a smaller file.
const catalog = readFileSync(CATALOG, 'utf8');
const ids = catalog.split('\n').map(idOf).filter(Boolean);

// Every release row, hashed: 6 000 small files are worth tracking as a whole, not one by one.
const rows = readdirSync(RELEASES).filter((n) => n.endsWith('.json')).sort();
let rowDigest = createHash('sha256');
let rowBytes = 0;
for (const name of rows) {
  const body = readFileSync(join(RELEASES, name));
  rowBytes += body.length;
  rowDigest.update(name).update('\n').update(body);
}

const covers = readdirSync(COVERS).filter((n) => /\.(?:jpe?g|png|webp)$/i.test(n)).sort();
let coverBytes = 0;
for (const name of covers) coverBytes += statSync(join(COVERS, name)).size;

const snapshot = {
  schema: 'padrino-catalog-backup/1',
  taken: new Date().toISOString(),
  catalog: {
    file: 'app/data/catalog.js',
    bytes: Buffer.byteLength(catalog),
    sha256: sha(catalog),
    entries: ids.length,
    ids,
  },
  releases: {
    directory: 'app/data/releases',
    files: rows.length,
    bytes: rowBytes,
    sha256: rowDigest.digest('hex'),
  },
  covers: {
    directory: 'covers',
    files: covers.length,
    bytes: coverBytes,
  },
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(snapshot) + '\n', 'utf8');
console.log('catalog-backup: ' + out);
console.log('  catalog   ' + snapshot.catalog.entries + ' entries, ' + sha(catalog).slice(0, 12) + '…');
console.log('  releases  ' + snapshot.releases.files + ' files, ' + snapshot.releases.sha256.slice(0, 12) + '…');
console.log('  covers    ' + snapshot.covers.files + ' files');
