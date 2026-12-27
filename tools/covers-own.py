#!/usr/bin/env python3
"""Give a game its own cover, fetched by its own title id.

A catalog entry whose art names another title id is usually the same game under a sibling id
(another region, or the other platform of a pair). It may also be a mistake, and neither can be
told from here. What can be told is what the console's own store serves for that title id: the
poster at <title id>_00/image. Where it answers, the game gets its own art at last and the naming
guarantee - covers/<title-id>.jpg - holds.

Where the store has nothing, the entry is left exactly as it was and printed: no art is better
than another game's, and a cover the catalog has always shown is not taken away on a guess.

    python3 tools/covers-own.py [--apply] [--limit N]
"""
import argparse
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"
CHIHIRO = ("https://store.playstation.com/store/api/chihiro/00_09_000/"
           "titlecontainer/SE/en/999/{title}_{suffix}/image?w=600&h=600")
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=25) as response:
        return response.read(), response.headers.get("content-type", "")


def is_image(body):
    return len(body) > 2000 and (body[:2] == b"\xff\xd8" or body[:4] == b"\x89PNG")


def own_cover(title_id):
    """The store's poster for this title id, or None when it has none."""
    for suffix in ("00", "01"):
        try:
            body, _ = fetch(CHIHIRO.format(title=title_id, suffix=suffix))
        except Exception:
            continue
        if is_image(body):
            return body
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write covers/ and the catalog")
    parser.add_argument("--limit", type=int, default=0, help="only the first N (0 = all)")
    args = parser.parse_args()

    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.readlines()

    import re
    id_in_url = re.compile(r"(CUSA\d{5}|PPSA\d{5})", re.I)
    line_of = re.compile(r'^(\s*\{ "id": ")([^"]+)(".*"cover": ")([^"]*)(".*)$')

    work = []
    for index, line in enumerate(lines):
        match = line_of.match(line.rstrip("\n"))
        if not match:
            continue
        title_id, cover = match.group(2), match.group(4)
        if cover == f"{RAW_COVER}{title_id}.jpg":
            continue
        named = {n.upper() for n in id_in_url.findall(cover)} - {title_id.upper()}
        if named or not cover:
            work.append((index, match, title_id, cover))
    if args.limit:
        work = work[: args.limit]

    print(f"covers-own: {len(work)} games whose art is not their own")
    took = left = failed = 0
    for index, match, title_id, cover in work:
        body = own_cover(title_id)
        if not body:
            left += 1
            print(f"  leave {title_id}  the store has no poster for it")
            continue
        try:
            from PIL import Image
            import io
            image = Image.open(io.BytesIO(body))
            if "A" in image.getbands():
                flat = Image.new("RGB", image.size, (255, 255, 255))
                flat.paste(image, mask=image.split()[-1])
                image = flat
            if args.apply:
                image.convert("RGB").save(os.path.join(COVERS, f"{title_id}.jpg"), "JPEG", quality=88, optimize=True)
        except Exception as error:
            failed += 1
            print(f"  FAIL  {title_id}: {error}")
            continue
        if args.apply:
            lines[index] = (f"{match.group(1)}{title_id}{match.group(3)}"
                            f"{RAW_COVER}{title_id}.jpg{match.group(5)}\n")
        took += 1
        print(f"  own   {title_id}  its own poster from the store")

    if args.apply:
        with open(CATALOG, "w", encoding="utf-8") as handle:
            handle.writelines(lines)
        print("catalog written")
    print(f"covers-own: {took} given their own art, {left} left as they were, {failed} failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
