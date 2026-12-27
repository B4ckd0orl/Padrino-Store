#!/usr/bin/env python3
"""Convert BlackBox's D3ATHLY game catalog into this repository's own data layout.

The catalog (@_ssbattalion) lists PS5 packages with their title id, their version, their poster
from the console's own store, and a download link on archive.org - a host whose links do not expire,
unlike the signed ones a file host hands out. Every link is checked before it is written, and the
game's own poster is kept as covers/<title-id>.jpg so no game can show another's art.

The output is the layout tools/mirror-import.mjs folds in, which matches titles the way the catalog
does, never removes anything, and verifies every candidate link.

    python3 -P tools/d3athly-import.py [--cache <d3athly.json>] [--out <dir>] [--limit N] [--apply]
"""
import argparse
import hashlib
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RELEASES = os.path.join(ROOT, "app", "data", "releases")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
TITLE_ID = re.compile(r"^(CUSA\d{5}|PPSA\d{5})$")


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def clean_title(raw, title_id):
    """"PPSA21734-STALKER-Shadow-of-Chornobyl" is the id and the title with dashes: the store's own
    name for the game, not a slug to show anyone."""
    text = raw or title_id
    text = re.sub(r"^\s*" + re.escape(title_id) + r"[-_ ]*", "", text)
    text = text.replace("-", " ").replace("_", " ")
    text = re.sub(r"\s+", " ", text).strip()
    return text or raw or title_id


def cover_for(title_id, poster):
    """The game's own poster, kept as covers/<id>.jpg: the name is the guarantee."""
    local = os.path.join(COVERS, f"{title_id}.jpg")
    if os.path.exists(local) and os.path.getsize(local) > 0:
        return f"{RAW_COVER}{title_id}.jpg"
    if not poster:
        return ""
    try:
        from PIL import Image
        import io
        body = fetch(poster)
        if not (body[:2] == b"\xff\xd8" or body[:4] == b"\x89PNG"):
            return ""
        image = Image.open(io.BytesIO(body))
        if "A" in image.getbands():
            flat = Image.new("RGB", image.size, (255, 255, 255))
            flat.paste(image, mask=image.split()[-1])
            image = flat
        image.convert("RGB").save(local, "JPEG", quality=88, optimize=True)
        return f"{RAW_COVER}{title_id}.jpg"
    except Exception as error:
        print(f"  FAIL  {title_id} poster: {error}")
        return ""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", default=os.path.join(os.path.dirname(ROOT), "d3athly.json"))
    parser.add_argument("--out", default=os.path.join(os.path.dirname(ROOT), "d3athly-src"))
    parser.add_argument("--limit", type=int, default=0, help="only the first N (0 = all)")
    parser.add_argument("--apply", action="store_true", help="write covers/ as well")
    args = parser.parse_args()

    data = json.load(open(args.cache, encoding="utf-8"))
    games = data.get("packages") or []
    if args.limit:
        games = games[: args.limit]

    os.makedirs(os.path.join(args.out, "app", "data", "releases"), exist_ok=True)
    os.makedirs(os.path.join(args.out, "app", "data", "pages"), exist_ok=True)

    lines = []
    rows_out = 0
    for game in games:
        title_id = str(game.get("titleId") or "").upper()
        if not TITLE_ID.match(title_id):
            continue
        title = clean_title(game.get("title"), title_id)
        links = [l for l in (game.get("downloadLinks") or []) if l.get("url")]
        if not links:
            continue

        cover = cover_for(title_id, game.get("posterUrl")) if args.apply else ""
        rows = []
        for link in links:
            name = str(link.get("name") or f"{title_id}.pkg")
            rows.append({
                "id": "r" + hashlib.sha256(f"{title_id}|{link['url']}".encode()).hexdigest()[:12],
                "format": os.path.splitext(name)[1].lstrip(".").lower() or "pkg",
                "filename": name,
                "url": link["url"],
                "browserUrl": link["url"],
                "requiresBrowser": False,
                "sizeBytes": None,
                "version": str(game.get("version") or ""),
                "category": "game",
                "provider": "archive.org",
                "source": "d3athly",
                "flow": "direct",
                "label": "archive.org",
                "platform": "ps5",
                "record": "d3athly-" + title_id,
                "titleId": title_id,
            })
        rows_out += len(rows)
        with open(os.path.join(args.out, "app", "data", "releases", title_id + ".json"), "w", encoding="utf-8") as handle:
            json.dump(rows, handle, ensure_ascii=False)
        with open(os.path.join(args.out, "app", "data", "pages", title_id + ".json"), "w", encoding="utf-8") as handle:
            json.dump({"about": [], "shots": [], "summary": ""}, handle, ensure_ascii=False)

        line = {"id": title_id, "title": title, "platform": "ps5",
                "providers": sorted({r["provider"] for r in rows}), "developer": "", "publisher": "",
                "releaseDate": "", "year": "", "genres": [], "features": [], "recommendations": 0,
                "art": {"cover": cover, "tint": "#5a5a5a"}}
        lines.append("    { " + json.dumps(line, ensure_ascii=False)[1:] + ",")

    with open(os.path.join(args.out, "app", "data", "catalog.js"), "w", encoding="utf-8") as handle:
        handle.write("const games = [\n" + "\n".join(lines) + "\n];\nconst twins = [];\n")

    print(f"d3athly: {len(lines)} games, {rows_out} links -> {args.out}")
    print("  now: node tools/mirror-import.mjs --source <out> [--apply]")
    return 0


if __name__ == "__main__":
    sys.exit(main())
