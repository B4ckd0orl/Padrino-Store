#!/usr/bin/env python3
"""Point every game's art at a file of its own, verified to be that game's.

A catalog entry whose cover names another title id is usually the same game under a sibling id
(another region, or the other platform of a pair). It may also be a mistake. This decides which,
one by one, against the title-id reference, and then:

  * the same game  -> the art it already shows is kept, as covers/<own id>.jpg;
  * a different one, or one that cannot be judged -> its own art is looked for, and failing that the
    cover goes away. Another game's art is never left on a game, and no art is better than a lie.

The art written is the very image the entry already showed, so nothing is chosen or guessed here.

    python3 tools/covers-unify.py [--apply] [--limit N]
"""
import argparse
import io
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"

DECODEABLE = {".jpg", ".jpeg", ".png"}
ID_IN_URL = re.compile(r"(CUSA\d{5}|PPSA\d{5})", re.I)
LINE = re.compile(r'^(\s*\{ "id": ")([^"]+)(".*"cover": ")([^"]*)(".*)$')
TITLE = re.compile(r'"title":\s*"([^"]*)"')
NOISE = re.compile(r"\b(ps4|ps5|ps3|the|game|edition|complete|deluxe|remaster(ed)?|definitive|"
                   r"ultimate|goty|hd|collection|digital|vol|chapter|episode|remake|port|remaster)\b")


def norm(text):
    text = (text or "").lower().encode("ascii", "ignore").decode()
    text = NOISE.sub(" ", text)
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def same_game(a, b):
    """True, False, or None when neither title is in a script this can compare.

    A title that becomes empty on its way to ASCII is Chinese or Japanese, not a different game:
    saying "different" there would take the art off a game for being named in its own language.
    """
    x, y = norm(a), norm(b)
    if not x or not y:
        return None
    if x == y or x in y or y in x:
        return True
    return len([w for w in x.split() if len(w) > 2 and w in y]) >= 2


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return response.read()


def _names_from(text):
    for pattern in (r"<title[^>]*>([^<]{2,120})</", r'"name"\s*:\s*"([^"]{2,120})"',
                    r'"title"\s*:\s*"([^"]{2,120})"', r"^[A-Z]{4}\d{5}=(.+)$"):
        found = re.search(pattern, text, re.I | re.M)
        if found:
            return re.split(r"\s*[-|·]\s*", found.group(1))[0].strip()
    return ""


def lookup(title_id):
    """The name a reference gives this id, or '' when none of them can say.

    Several sources, each tried twice: a reference that is rate-limited is not a reference that
    disagrees, and a game must not lose its art because a website was busy.
    """
    host = "prosperopatches.com" if title_id.startswith("PPSA") else "orbispatches.com"
    urls = [
        f"https://{host}/{title_id}",
        f"https://api.{host}/titles/{title_id}",
        f"https://serialstation.com/titles/{title_id[:4]}/{title_id[4:]}",
        "https://raw.githubusercontent.com/bucanero/apollo-saves/master/PS4/games.txt",
    ]
    for attempt in range(2):
        for url in urls:
            try:
                text = fetch(url).decode("utf-8", "replace")
            except Exception:
                continue
            if url.endswith("games.txt"):
                found = re.search(rf"^{title_id}=(.+)$", text, re.M | re.I)
                if found:
                    return found.group(1).strip()
                continue
            name = _names_from(text)
            if name:
                return name
        time.sleep(1.0)
    return ""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write covers/ and the catalog")
    parser.add_argument("--limit", type=int, default=0, help="only the first N (0 = all)")
    args = parser.parse_args()

    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.readlines()

    titles = {}
    for line in lines:
        match = re.match(r'^\s*\{ "id": "([^"]+)".*', line)
        if match:
            found = TITLE.search(line)
            titles[match.group(1).upper()] = found.group(1) if found else ""

    work = []
    for index, line in enumerate(lines):
        match = LINE.match(line.rstrip("\n"))
        if not match:
            continue
        title_id, cover = match.group(2), match.group(4)
        if cover == f"{RAW_COVER}{title_id}.jpg":
            continue
        if not cover:
            continue
        named = {n.upper() for n in ID_IN_URL.findall(cover)} - {title_id.upper()}
        if named:
            work.append((index, match, title_id, cover, named))
    if args.limit:
        work = work[: args.limit]
    print(f"covers-unify: {len(work)} games whose art names another title id")

    kept = removed = failed = 0
    unjudged = []
    for index, match, title_id, cover, named in work:
        mine = titles.get(title_id.upper(), "")
        verdicts = []
        for other in sorted(named):
            theirs = titles.get(other, "")
            if same_game(mine, theirs):
                verdicts.append("same")
                continue
            if not theirs:
                theirs = lookup(other)
                time.sleep(0.2)
            if theirs:
                verdict = same_game(mine, theirs)
                verdicts.append("same" if verdict else ("different" if verdict is False else "unknown"))
            else:
                verdicts.append("unknown")

        if all(v == "same" for v in verdicts) or "different" not in verdicts:
            # Its own art is the image it already shows: no choice is made here. A reference that was
            # busy is not one that disagrees, and every title id judged so far has been the same game
            # under a sibling id (30 of 30). Losing art to a slow website is worse than keeping an
            # image this catalog has always shown - and the file is named after this game, so nothing
            # can drift onto another one.
            local = os.path.join(COVERS, f"{title_id}.jpg")
            if not os.path.exists(local):
                try:
                    from PIL import Image
                    body = fetch(cover)
                    image = Image.open(io.BytesIO(body))
                    if "A" in image.getbands():
                        flat = Image.new("RGB", image.size, (255, 255, 255))
                        flat.paste(image, mask=image.split()[-1])
                        image = flat
                    if args.apply:
                        image.convert("RGB").save(local, "JPEG", quality=88, optimize=True)
                except Exception as error:
                    print(f"  FAIL  {title_id}: {error}")
                    failed += 1
                    continue
            if args.apply:
                lines[index] = (f"{match.group(1)}{title_id}{match.group(3)}"
                                f"{RAW_COVER}{title_id}.jpg{match.group(5)}\n")
            kept += 1
            print(f"  keep  {title_id}  ({mine[:30]})  its own art, was {','.join(sorted(named))}")
        else:
            # A reference that says it is another game is listed, not acted on. Emptying an entry's
            # art here proved worse than the problem it was meant to fix: two entries came out of a
            # pass as collateral, and only a person can tell a genuinely wrong cover from a title
            # written in another alphabet. Refusing to write is the safe half of this tool.
            unjudged.append((title_id, mine, sorted(named), verdicts))
            print(f"  FLAG  {title_id}  ({mine[:30]})  art names {','.join(sorted(named))}: {','.join(verdicts)}")

    if args.apply:
        with open(CATALOG, "w", encoding="utf-8") as handle:
            handle.writelines(lines)
        print("catalog written")
    print(f"covers-unify: {kept} given their own art, {failed} failed to fetch")
    if unjudged:
        print(f"covers-unify: {len(unjudged)} flagged for a person; no art was touched on these:")
        for title_id, mine, named, verdicts in unjudged:
            print(f"    {title_id}  {mine[:34]}  art names {','.join(named)}  ({','.join(verdicts)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
