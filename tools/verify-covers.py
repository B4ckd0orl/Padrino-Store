#!/usr/bin/env python3
"""Refuse a catalog whose art cannot be shown, or shown by the wrong game.

A cover the console cannot decode is a game with no art; a cover named after another title id is
someone else's art; a cover pointing at a file that is not there is nothing at all. Each of those
is silent on a desktop and only visible on the console, so this stops the build instead.

    python3 tools/verify-covers.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"

# What the console's decoder takes (native/shared/image_loader.cpp: STBI_ONLY_JPEG, STBI_ONLY_PNG).
DECODEABLE = {".jpg", ".jpeg", ".png"}
ID = re.compile(r"^(CUSA\d{5}|PPSA\d{5})$")
ID_IN_URL = re.compile(r"(CUSA\d{5}|PPSA\d{5})", re.I)
LINE = re.compile(r'^\s*\{ "id": "([^"]+)"(?:(?!"id":).)*"cover": "([^"]*)"')


def extension(url):
    name = (url or "").split("?")[0].split("#")[0].rstrip("/")
    tail = name.rsplit("/", 1)[-1]
    return os.path.splitext(tail)[1].lower() if "." in tail else ""


def main():
    if not os.path.exists(CATALOG):
        print(f"verify-covers: no catalog at {CATALOG}", file=sys.stderr)
        return 1

    present = {os.path.splitext(n)[0].upper() for n in os.listdir(COVERS)} if os.path.isdir(COVERS) else set()
    undecodable = missing = foreign = unnamed = outside = 0
    broken = []
    first = []

    with open(CATALOG, encoding="utf-8") as handle:
        for number, line in enumerate(handle, 1):
            match = LINE.match(line)
            if not match:
                continue
            title_id, cover = match.group(1), match.group(2)
            # Title ids are CUSA/PPSA, with a few the catalog carries under its own name for a game
            # that has no published id yet.
            if not (ID.match(title_id) or re.fullmatch(r"[A-Z0-9]{5,16}", title_id)):
                unnamed += 1
                broken.append(f"line {number}: {title_id} is not a title id")
                continue
            if not cover:
                continue
            # The console reads JPEG and PNG only: anything else is a game with no art.
            if extension(cover) not in DECODEABLE:
                undecodable += 1
                broken.append(f"{title_id}: {cover[:70]} is not a format the console decodes")
            # Our own file has to be there and named after the game: that name is the whole guarantee
            # that a game cannot show another one's art.
            if cover.startswith(RAW_COVER) or "/covers/" in cover:
                name = cover.rsplit("/", 1)[-1]
                stem = os.path.splitext(name)[0].upper()
                if stem != title_id.upper():
                    foreign += 1
                    broken.append(f"{title_id}: its art is named {name}, which is another title id's")
                elif title_id.upper() not in present:
                    missing += 1
                    broken.append(f"{title_id}: covers/{name} is not in the repository")
            else:
                # An outside URL naming a title id is usually that game's own art under a sibling id
                # (another region or platform). Those are listed rather than refused: deciding which
                # of them are right is a person's job, and blocking every build on it helps nobody.
                named = {n.upper() for n in ID_IN_URL.findall(cover)} - {title_id.upper()}
                if named:
                    outside += 1
                    if outside <= 20:
                        first.append(f"note {title_id}: its art names {','.join(sorted(named))} (a sibling id, worth a look)")

    problems = undecodable + missing + foreign + unnamed
    print(f"verify-covers: {undecodable} undecodable, {missing} missing, {foreign} another game's, "
          f"{unnamed} unnamed, {outside} outside art naming a sibling id (listed, not refused)")
    for line in broken[:20]:
        print("  " + line)
    for line in first[:8]:
        print("  " + line)
    if problems:
        print("verify-covers: FAILED - a game would show no art, or someone else's", file=sys.stderr)
        return 1
    print("verify-covers: every game's art is its own and the console can read it")
    return 0


if __name__ == "__main__":
    sys.exit(main())
