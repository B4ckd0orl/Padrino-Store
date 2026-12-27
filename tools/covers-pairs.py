#!/usr/bin/env python3
"""Give a game its own cover file where the catalog points at its pair's.

A PS4 game and its PS5 edition share one art file: correct to look at, but the catalog then
names another title id's file, and the exactness rule is that a game's art is named after the
game. This copies the shared file to covers/<own id>.jpg for each one, only where the two ids
are the same game - a title pair nobody can argue about. Anything that is not is left alone
and printed.

    python3 tools/covers-pairs.py [--apply]
"""
import argparse
import json
import os
import re
import shutil
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"
LINE = re.compile(r'^(\s*\{ "id": ")([^"]+)(".*"cover": ")([^"]*)(".*)$')
TITLE = re.compile(r'"title":\s*"([^"]*)"')
ID_IN_URL = re.compile(r"(CUSA\d{5}|PPSA\d{5})", re.I)


def norm(text):
    text = (text or "").lower().encode("ascii", "ignore").decode()
    for word in ("ps4", "ps5", "the", "game", "edition", "complete", "deluxe", "remastered",
                 "definitive", "ultimate", "goty", "hd", "collection", "digital", "deluxe"):
        text = re.sub(r"\b" + word + r"\b", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def same_game(a, b):
    a, b = norm(a), norm(b)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    return len([w for w in a.split() if len(w) > 2 and w in b]) >= 2


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write covers/ and the catalog")
    args = parser.parse_args()

    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.readlines()

    titles = {}
    for line in lines:
        match = re.match(r'^\s*\{ "id": "([^"]+)".*', line)
        if match:
            found = TITLE.search(line)
            titles[match.group(1).upper()] = found.group(1) if found else ""

    jobs, refused = [], []
    for index, line in enumerate(lines):
        match = LINE.match(line.rstrip("\n"))
        if not match:
            continue
        title_id, cover = match.group(2), match.group(4)
        own = f"{RAW_COVER}{title_id}.jpg"
        if cover == own:
            continue
        named = {n.upper() for n in ID_IN_URL.findall(cover)} - {title_id.upper()}
        if not named:
            continue
        # Only a pair of one game is taken: the same art for the same game under another id.
        if all(same_game(titles.get(title_id, ""), titles.get(n, "")) for n in named):
            jobs.append((index, match, title_id, cover, own, named))
        else:
            refused.append((title_id, cover))

    print(f"covers: {len(jobs)} pairs to give their own file; {len(refused)} left alone")
    for title_id, cover in refused[:20]:
        print(f"  refuse {title_id}: {cover[:80]}")

    for index, match, title_id, cover, own, named in jobs:
        local = os.path.join(COVERS, f"{title_id}.jpg")
        if not os.path.exists(local):
            body = cover
            if cover.startswith("http"):
                try:
                    body = fetch(cover)
                except Exception as error:
                    print(f"  FAIL  {title_id}: {error}")
                    continue
            else:
                body = open(os.path.join(COVERS, cover.rsplit("/", 1)[-1]), "rb").read()
            if args.apply:
                with open(local, "wb") as out:
                    out.write(body)
        if args.apply:
            lines[index] = f"{match.group(1)}{title_id}{match.group(3)}{own}{match.group(5)}\n"
        print(f"  ok    {title_id}  (was {','.join(sorted(named))})  ->  covers/{title_id}.jpg")

    if args.apply:
        with open(CATALOG, "w", encoding="utf-8") as handle:
            handle.writelines(lines)
        print("catalog written")


if __name__ == "__main__":
    main()
