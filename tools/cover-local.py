#!/usr/bin/env python3
"""Ids whose own cover is in the repository while the catalog shows the game elsewhere.

state/catalog.js turns this list into fallback copies (C1): covers/<id>.jpg and its jsDelivr
mirror, added to the chain of every game whose art points at another host. An id is listed only
when the file really exists under that exact name, so the derived copy can never be a 404.

Regenerate after an importer saves new covers (dry run prints what would change):

    python3 tools/cover-local.py           # dry run
    python3 tools/cover-local.py --apply   # writes app/data/cover-local.js
"""
import argparse
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
OUT = os.path.join(ROOT, "app", "data", "cover-local.js")
RAW = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/"
DARK = "archive.org/download/ps4-fpkg-collection-english-icons/"

ID = re.compile(r'"id":\s*"([^"]+)"')
COVER = re.compile(r'"cover":\s*"([^"]*)"')
FALLBACKS = re.compile(r'"coverFallbacks":\s*\[([^\]]*)\]')
STEAM = re.compile(r"/steam/apps/\d+/")

HEADER = """// Padrino Store — ids whose own cover (covers/<id>.jpg) is in the repository while the
// catalog's art points at another host for that game. state/catalog.js derives those copies
// as fallbacks from this list; regenerate it with tools/cover-local.py after an importer
// saves new covers.

"""


def entries():
    with open(CATALOG, encoding="utf-8") as handle:
        for line in handle:
            if '"cover":' not in line:
                continue
            id_match, cover_match = ID.search(line), COVER.search(line)
            if not id_match or not cover_match:
                continue
            yield id_match.group(1), cover_match.group(1), line


def wanted():
    """The ids to list: own cover present, and not already what the catalog shows."""
    ids = []
    for game_id, cover, _line in entries():
        if cover == f"{RAW}covers/{game_id}.jpg":
            continue
        if os.path.isfile(os.path.join(COVERS, f"{game_id}.jpg")):
            ids.append(game_id)
    return sorted(set(ids))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write app/data/cover-local.js")
    args = parser.parse_args()

    if not os.path.exists(CATALOG):
        print(f"cover-local: no catalog at {CATALOG}", file=sys.stderr)
        return 1

    ids = wanted()

    # What the list buys, so a dry run says whether it is still worth regenerating.
    by_id = {game_id: (cover, line) for game_id, cover, line in entries()}
    dark = sum(1 for i in ids if DARK in by_id[i][0])
    no_fallback = sum(
        1 for i in ids
        if not [u for u in FALLBACKS.findall(by_id[i][1]) if DARK not in u]
    )
    print(f"cover-local: {len(ids)} ids (of which {dark} show a dark primary, "
          f"{no_fallback} have no live fallback)")

    # A file git does not hold yet serves no one over raw.githubusercontent or jsDelivr: said out
    # loud, because verify-covers only checks the disk and would pass it.
    tracked = set(subprocess.run(
        ["git", "-C", ROOT, "ls-files", "covers"], capture_output=True, text=True
    ).stdout.split())
    missing = [i for i in ids if f"covers/{i}.jpg" not in tracked]
    if missing:
        print(f"cover-local: {len(missing)} of them not committed yet: "
              f"{', '.join(missing[:8])}{'…' if len(missing) > 8 else ''}")

    if not args.apply:
        print("cover-local: dry run, nothing written (--apply to write)")
        return 0

    rows = [", ".join(f'"{ids[i]}' + '"' for i in range(start, min(start + 8, len(ids))))
            for start in range(0, len(ids), 8)]
    body = ",\n".join("  " + row for row in rows)
    with open(OUT, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(f"{HEADER}var coverLocal = [\n{body}\n];\n\nexport {{ coverLocal }};\n")
    print(f"cover-local: wrote {OUT} ({len(ids)} ids)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
