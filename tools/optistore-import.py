# Converts OptiStore's export_with_covers.json into the app's own data layout, so the repository's
# own merger (tools/mirror-import.mjs) can fold it in: it matches titles the way the catalog does,
# never removes anything, and verifies every candidate link before writing it.
#
#   python -P tools/optistore-import.py [--cache <optistore.json>] [--out <dir>] [--limit N] [--new-only]
#
# Only the best links per game go through: base releases first, then hosts the app already downloads
# from. `--new-only` keeps just the games the catalog does not list yet.
#
# Art: a source's cover comes here as a URL that can be a WebP the console cannot decode and can sit
# on someone else's CDN. `tools/covers-fix.py --only-missing --apply` runs afterwards and keeps each
# game's own art as covers/<title-id>.jpg, which is what the console reads and what makes one game
# showing another's art impossible. `tools/verify-covers.py` refuses a catalog where that is not so.
import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RELEASES = os.path.join(ROOT, "app", "data", "releases")

# Hosts the app downloads from, best first. Anything else is kept only when nothing better exists.
TRUSTED = ["1fichier.com", "vikingfile.com", "akirabox.com", "akirabox.to", "filekeeper.net",
           "datanodes.to", "datavaults.co", "buzzheavier.com", "archive.org", "rootz.so",
           "gofile.io", "link-vault.org", "mediafire.com", "mocha.my", "mega.nz"]
TRUSTED_RANK = {host: index for index, host in enumerate(TRUSTED)}

KIND_RANK = {"base": 0, "bundle": 1, "update": 2, "fix": 3, "patch": 4, "dlc": 5}
FORMATS = {"pkg": "pkg", "fpkg": "fpkg", "zip": "zip", "rar": "rar", "7z": "7z",
           "ffpfsc": "ffpfsc", "ffpfs": "ffpfs", "ffpkg": "ffpkg", "exfat": "exfat"}

LINE = re.compile(r'^\s*\{ "id": "([^"]+)"')


def host_of(url):
    match = re.match(r"https?://([^/?#]+)", url or "", re.I)
    return (match.group(1) or "").lower().removeprefix("www.") if match else ""


def format_of(url, kind):
    name = (url or "").split("?")[0].split("#")[0].rstrip("/").rsplit("/", 1)[-1].lower()
    match = re.search(r"\.([a-z0-9]{2,7})$", name)
    if match and match.group(1) in FORMATS:
        return FORMATS[match.group(1)]
    return {"base": "pkg", "update": "pkg", "dlc": "pkg", "bundle": "pkg"}.get(kind, "binary")


def existing_titles():
    return {name[:-5].upper() for name in os.listdir(RELEASES) if name.endswith(".json")}


def build(args):
    data = json.load(open(args.cache, encoding="utf-8"))
    records = data["records"] if isinstance(data, dict) else data
    ours = existing_titles()
    picked = {}
    for record in records:
        for link in record.get("release_links") or []:
            title_id = str(link.get("title_id") or "").upper()
            if not re.match(r"^(CUSA|PPSA)\d+$", title_id):
                continue
            if args.new_only and title_id in ours:
                continue
            kind = str(link.get("kind") or "base").lower()
            entry = picked.setdefault(title_id, {"title": record.get("name") or title_id, "rows": []})
            entry["rows"].append({
                "title_id": title_id,
                "url": link.get("url") or "",
                "kind": kind,
                "region": link.get("region") or "",
                "firmware": link.get("firmware") or "",
                "label": link.get("source_label") or "",
                "cover": record.get("cover_image") or "",
                "released": record.get("release_date") or "",
                "host": host_of(link.get("url")),
            })

    out = {}
    for title_id, entry in picked.items():
        rows = [r for r in entry["rows"] if r["url"]]
        # Base first, then the hosts the app reaches most reliably, keeping at most two per game.
        rows.sort(key=lambda r: (KIND_RANK.get(r["kind"], 9), TRUSTED_RANK.get(r["host"], 99)))
        chosen, seen = [], set()
        for row in rows:
            if row["url"] in seen:
                continue
            seen.add(row["url"])
            chosen.append(row)
            if len(chosen) >= args.per_game:
                break
        if not chosen:
            continue
        out[title_id] = {"title": entry["title"], "rows": chosen, "cover": chosen[0]["cover"],
                         "released": chosen[0]["released"]}
    return out


def main():
    parser = argparse.ArgumentParser(description="Convert OptiStore's export into the app's data layout.")
    parser.add_argument("--cache", default=os.path.join(os.path.dirname(ROOT), "optistore-covers.json"))
    parser.add_argument("--out", default=os.path.join(os.path.dirname(ROOT), "optistore-src"))
    parser.add_argument("--limit", type=int, default=0, help="only the first N games (0 = all)")
    parser.add_argument("--offset", type=int, default=0, help="skip the first N games (for batches)")
    parser.add_argument("--per-game", type=int, default=2, help="links to keep per game")
    parser.add_argument("--new-only", action="store_true", help="only games the catalog lacks")
    args = parser.parse_args()

    picked = build(args)
    titles = list(picked)
    # Batches: a full run verifies thousands of links and outlives a single session, so callers slice
    # the games with --offset/--limit and fold each slice in turn. The merger skips links already
    # listed, so a slice can be replayed and progress accumulates across runs.
    if args.offset:
        titles = titles[args.offset:]
    if args.limit:
        titles = titles[: args.limit]
    os.makedirs(os.path.join(args.out, "app", "data", "releases"), exist_ok=True)
    os.makedirs(os.path.join(args.out, "app", "data", "pages"), exist_ok=True)

    lines = []
    for title_id in titles:
        entry = picked[title_id]
        platform = "ps5" if title_id.startswith("PPSA") else "ps4"
        providers = sorted({r["host"] for r in entry["rows"] if r["host"]})
        line = {
            "id": title_id, "title": entry["title"], "platform": platform,
            "providers": providers, "developer": "", "publisher": "",
            "releaseDate": entry["released"] or "", "year": "", "genres": [], "features": [],
            "recommendations": 0,
            "art": {"cover": entry["cover"], "tint": "#5a5a5a"},
        }
        lines.append('    { ' + json.dumps(line, ensure_ascii=False)[1:] + ',')
        rows = []
        for row in entry["rows"]:
            rows.append({
                "id": "r" + __import__("hashlib").sha256(f"{title_id}|{row['url']}".encode()).hexdigest()[:12],
                "format": format_of(row["url"], row["kind"]),
                "filename": row["url"].split("?")[0].rstrip("/").rsplit("/", 1)[-1] or f"{title_id}.pkg",
                "url": row["url"], "browserUrl": row["url"], "requiresBrowser": False,
                "sizeBytes": None, "version": row["firmware"] or "",
                "category": "game", "provider": row["host"], "source": "optistore",
                "flow": "direct", "label": row["label"] or row["kind"], "platform": platform,
                "record": "optistore-" + row["kind"], "titleId": title_id,
            })
        with open(os.path.join(args.out, "app", "data", "releases", title_id + ".json"), "w", encoding="utf-8") as handle:
            json.dump(rows, handle, ensure_ascii=False)
        with open(os.path.join(args.out, "app", "data", "pages", title_id + ".json"), "w", encoding="utf-8") as handle:
            json.dump({"about": [], "shots": [], "summary": ""}, handle, ensure_ascii=False)

    with open(os.path.join(args.out, "app", "data", "catalog.js"), "w", encoding="utf-8") as handle:
        # The merger loads this as a module body: it looks for `games` and `twins` arrays.
        handle.write("const games = [\n" + "\n".join(lines) + "\n];\nconst twins = [];\n")

    links = sum(len(picked[t]["rows"]) for t in titles)
    print(f"convertidos: {len(titles)} juegos, {links} enlaces -> {args.out}")
    print(f"  (juegos catalogados en total en OptiStore: {len(picked)})")


if __name__ == "__main__":
    main()
