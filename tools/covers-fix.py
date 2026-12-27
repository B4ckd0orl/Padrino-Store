#!/usr/bin/env python3
"""Give every game a cover of its own, in a format the console can decode.

The image loader reads JPEG and PNG only (native/shared/image_loader.cpp compiles stb_image
with STBI_ONLY_JPEG and STBI_ONLY_PNG), so a cover served as WebP is downloaded, checked and
thrown away by the app and the game shows no art at all. This keeps each game's own art as
covers/<title-id>.jpg and points the catalog there.

What makes this safe to run over the whole catalog: the image written is the very one the
entry already showed. Nothing is chosen, matched or guessed, so a game cannot end up with
another game's art. The naming then makes it impossible later too -- covers/<title-id>.jpg
can only belong to that title id.

The one case refused is an entry whose cover URL names a different title id: that one is
left exactly as it is and printed, because deciding what its art really is belongs to the
audit, not to a bulk copy.

    python3 tools/covers-fix.py [--apply] [--limit N] [--only-missing]
"""
import argparse
import io
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"

# What the console's decoder takes.
DECODEABLE = {".jpg", ".jpeg", ".png"}
ID_IN_URL = re.compile(r"(CUSA\d{5}|PPSA\d{5})", re.I)
LINE = re.compile(r'^(\s*\{ "id": ")([^"]+)(".*"cover": ")([^"]*)(".*)$')


def extension(url):
    name = (url or "").split("?")[0].split("#")[0].rstrip("/")
    tail = name.rsplit("/", 1)[-1]
    return os.path.splitext(tail)[1].lower() if "." in tail else ""


def names_another(url, title_id):
    """A URL carrying a title id at all has to carry this game's; anything else is the audit's."""
    named = {n.upper() for n in ID_IN_URL.findall(url or "")}
    return bool(named) and named != {title_id.upper()}


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def as_jpeg(body):
    from PIL import Image
    image = Image.open(io.BytesIO(body))
    if "A" in image.getbands():
        flat = Image.new("RGB", image.size, (255, 255, 255))
        flat.paste(image, mask=image.split()[-1])
        image = flat
    return image.convert("RGB")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write covers/ and the catalog")
    parser.add_argument("--limit", type=int, default=0, help="only the first N games (0 = all)")
    parser.add_argument("--only-missing", action="store_true",
                        help="only games with no usable art today (undecodable, or a cover/ file that is gone)")
    args = parser.parse_args()

    os.makedirs(COVERS, exist_ok=True)
    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.readlines()

    jobs, audit, untouched = [], [], 0
    for index, line in enumerate(lines):
        match = LINE.match(line.rstrip("\n"))
        if not match:
            continue
        title_id, cover = match.group(2), match.group(4)
        local = os.path.join(COVERS, f"{title_id}.jpg")
        own = cover.startswith(RAW_COVER) and cover == f"{RAW_COVER}{title_id}.jpg"
        if own and os.path.exists(local) and os.path.getsize(local) > 0:
            untouched += 1
            continue
        if names_another(cover, title_id):
            audit.append((title_id, cover))
            continue
        broken = (not cover) or (extension(cover) not in DECODEABLE) or \
                 (("/covers/" in cover) and not os.path.exists(local))
        if args.only_missing and not broken:
            untouched += 1
            continue
        if not cover:
            untouched += 1
            continue
        jobs.append((index, match, title_id, cover, local))

    if args.limit:
        jobs = jobs[: args.limit]
    print(f"covers: {len(jobs)} to keep as covers/<id>.jpg  ({untouched} already fine)")
    if audit:
        print(f"covers: {len(audit)} name another game's title id -> left alone for the audit")

    written = already = failed = 0
    for index, match, title_id, cover, local in jobs:
        if os.path.exists(local) and os.path.getsize(local) > 0:
            already += 1
        else:
            try:
                jpeg = as_jpeg(fetch(cover))
                if min(jpeg.size) < 60:
                    raise ValueError(f"implausibly small art {jpeg.size}")
            except Exception as error:
                print(f"  FAIL  {title_id}: {error}")
                failed += 1
                continue
            if args.apply:
                jpeg.save(local, "JPEG", quality=88, optimize=True)
            written += 1
        if args.apply:
            lines[index] = (f"{match.group(1)}{title_id}{match.group(3)}"
                            f"{RAW_COVER}{title_id}.jpg{match.group(5)}\n")

    if args.apply:
        with open(CATALOG, "w", encoding="utf-8") as handle:
            handle.writelines(lines)
        print("catalog written")
    print(f"covers: {written} downloaded, {already} already had their file, {failed} could not be fetched")
    for title_id, cover in audit[:20]:
        print(f"  audit {title_id}: {cover[:88]}")


if __name__ == "__main__":
    main()
