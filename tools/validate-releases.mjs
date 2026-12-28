// Validates release JSON files after link repairs: schema consistency and
// dead-link statistics. No network access.
// Usage: node tools/validate-releases.mjs

import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASES = join(dirname(fileURLToPath(import.meta.url)), "..", "app", "data", "releases");

// The extensions the download engine routes on, in its own order
// (ps5-react/runtime/js/download-formats.js, EXTENSIONS): only one of these, at the very end of
// the filename, can disagree with the declared format. Hosts hand out opaque tokens with no
// extension at all ("s4n5elci0…", "mocha.my", "file.pl#&af=…"), and reading the whole name — or
// the host — as one flagged 3381 sources the engine itself accepts without complaint (2026-12-28).
const EXTENSIONS = ["ffpkg", "exfat", "ffpfs", "ffpfsc", "pkg", "fpkg", "zip", "rar", "7z", "tar", "tar.gz", "tgz", "tar.bz2", "tar.xz", "tar.zst"];

async function main() {
  const files = (await readdir(RELEASES)).filter((f) => f.endsWith(".json"));
  let parseErrors = 0;
  let schemaErrors = 0;
  let deadSources = 0;
  let fullyDeadFiles = 0;
  let partialDeadFiles = 0;
  let filesChecked = 0;
  let emptyFiles = 0;
  const problems = [];

  for (const file of files) {
    let data;
    try {
      data = JSON.parse(await readFile(join(RELEASES, file), "utf8"));
    } catch (e) {
      parseErrors++;
      problems.push(`${file}: PARSE ERROR ${e.message}`);
      continue;
    }
    if (!Array.isArray(data)) {
      schemaErrors++;
      problems.push(`${file}: not an array`);
      continue;
    }
    filesChecked++;
    // Empty [] is a valid end state: drops every source of a broken set on
    // purpose, and the app resolves a missing file to [] anyway.
    if (!data.length) emptyFiles++;
    let dead = 0;
    for (const rel of data) {
      if (rel.unavailableReason) { deadSources++; dead++; }
      if (!rel.url || !rel.format || !rel.id) {
        schemaErrors++;
        problems.push(`${file} [${rel.id}]: missing url/format/id`);
        continue;
      }
      const lower = rel.filename ? rel.filename.toLowerCase() : "";
      const extension = EXTENSIONS.find((type) => lower.endsWith(`.${type}`));
      const equivalent = (x) => (x === "fpkg" ? "pkg" : x);
      const declared = String(rel.format).toLowerCase().replace(/^\./, "");
      if (extension && equivalent(declared) !== equivalent(extension)) {
        schemaErrors++;
        problems.push(`${file} [${rel.id}]: filename .${extension} disagrees with format ${rel.format}`);
      }
      if (rel.unavailableReason && !/Source unavailable|Invalid volume|Ambiguous|missing volumes/i.test(rel.unavailableReason)) {
        schemaErrors++;
        problems.push(`${file} [${rel.id}]: odd unavailableReason: ${rel.unavailableReason}`);
      }
    }
    const anyAlive = data.some((r) => !r.unavailableReason && r.url);
    if (dead > 0 && !anyAlive) fullyDeadFiles++;
    else if (dead > 0) partialDeadFiles++;
  }

  console.log(`Files: ${filesChecked} ok (${emptyFiles} empty), ${parseErrors} parse errors, ${schemaErrors} schema errors`);
  console.log(`Sources with unavailableReason: ${deadSources}`);
  console.log(`Fully dead files: ${fullyDeadFiles}, partially dead: ${partialDeadFiles}`);
  if (problems.length) {
    console.log(`\nProblems (${problems.length}):`);
    for (const p of problems.slice(0, 50)) console.log(`  ${p}`);
    if (problems.length > 50) console.log(`  ... +${problems.length - 50} more`);
  } else {
    console.log(`\nNo problems found.`);
  }
  process.exit(parseErrors || schemaErrors ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
