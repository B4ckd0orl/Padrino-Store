#!/usr/bin/env python3
"""Import BlackBox's catalogue into Padrino Store's catalog.

    python -P tools/blackbox-import.py fetch [--cache <dir>]
    python -P tools/blackbox-import.py import [--cache <dir>] [--new] [--apply] [--force] [--report <file>]

BlackBox (github.com/D3ATHLY/blackbox) publishes catalog/catalogue-v2.json: a revisioned list
of package releases {id, titleId, sizeBytes, provider, format, version, filename, url, sha256,
title, genre, publisher, releaseDate, cover, ...}. fetch downloads a copy into --cache (default
../.blackbox-cache, outside the repository); one that arrives cut or broken keeps the last good
copy.

import reads only the cache. It keeps the links on hosts the app downloads from (VikingFile's
domains and archive.org), leaves out links whose file another source already lists (the same
file on its host, whatever the URL's spelling), verifies every candidate link, and rebuilds the
catalog's "blackbox" records from what answers: a link gone upstream, or dead at its host, goes
away and a fresh one comes in. Only links that answer are written, so nothing dead enters or
stays. --new adds the games the catalog lacks, with BlackBox's own title, date, genre and cover
saved into covers/ so the art does not depend on their CDN; the other platform's edition of a
catalog game is its twin (tools/catalog_editions.py), never a second game. A run that would
take away more than 5% of the live "blackbox" records stops unless --force: a feed that shrank
by mistake must not empty the catalog. Without --apply it only prints, and --report saves,
what it would change.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # this folder's own modules, under -P too
import catalog_editions as editions  # noqa: E402
from catalog_editions import edition_key  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "app", "data")
CATALOG = os.path.join(DATA, "catalog.js")
RELEASES = os.path.join(DATA, "releases")
COVERS = os.path.join(ROOT, "covers")
SOURCE = "blackbox"
FEED = "https://raw.githubusercontent.com/D3ATHLY/blackbox/main/catalog/catalogue-v2.json"
UA = "Mozilla/5.0 (Padrino Store catalog tool)"
BRAKE = 0.05
TITLE_ID = re.compile(r"^(?:CUSA|PPSA)\d{5}$")
VIKING = ("vikingfile.com", "vik1ngfile.site", "vik1ngf1le.online")
# BlackBox's format names as the app writes them.
FORMATS = {"ffpfsc": "ffpfsc", "exfat": "exfat", "pkg": "pkg", "zip": "zip", "rar": "rar"}
# Its provider display names as the app writes them.
PROVIDERS = {"vikingfile": "VikingFile", "archive.org": "Archive.org"}
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"

LINE = re.compile(r'^\s*\{ "id": "([^"]+)", "title": "((?:[^"\\]|\\.)*)", "platform": "(\w+)", "providers": \[([^\]]*)\]')
PROVIDERS_FIELD = re.compile(r'"providers": \[([^\]]*)\]')
GENRES_FIELD = re.compile(r'"genres": \[([^\]]*)\]')


# --- Fetch ----------------------------------------------------------------------


def fetch(url, timeout=90, attempts=3):
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            if attempt == attempts - 1:
                raise
            print(f"  {url}: {error}; again", file=sys.stderr)
            time.sleep(5 * (attempt + 1))


def fetch_feed(args):
    os.makedirs(args.cache, exist_ok=True)
    try:
        body = fetch(FEED)
        feed = json.loads(body)
        releases = feed.get("releases")
        if not isinstance(releases, list) or not releases:
            raise ValueError("no releases list")
    except Exception as error:  # cut, broken or gone: the last good copy stays
        print(f"  catalogue-v2: {error}; its last copy stays", file=sys.stderr)
        return
    path = os.path.join(args.cache, "catalogue-v2.json")
    with open(path + ".partial", "wb") as handle:
        handle.write(body)
    os.replace(path + ".partial", path)
    print(f"  catalogue-v2: revision {feed.get('revision')}, {len(releases)} releases, {len(body)} bytes")


# --- The catalog ----------------------------------------------------------------


def title_key(title):
    title = editions.html.unescape(title)
    title = re.sub(r"[™®©]", "", title)
    title = re.sub(r"\s+(?:PS4|PS5)\s*$", "", title, flags=re.I)
    return re.sub(r"[^a-z0-9]", "", title.lower())


def catalog_games():
    games, genres = {}, set()
    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.read().split("\n")
    for index, line in enumerate(lines):
        match = LINE.match(line)
        if not match:
            continue
        title = json.loads('"%s"' % re.sub(r"\\(?![\x22\\/bfnrtu])", "", match.group(2)))
        providers = [item.strip().strip('"') for item in match.group(4).split(",") if item.strip()]
        games[match.group(1)] = {"title": title, "platform": match.group(3), "providers": providers, "index": index,
                                 "ours": bool(re.search(r'"source": "%s" \},?$' % SOURCE, line.rstrip()))}
        found = GENRES_FIELD.search(line)
        if found:
            genres.update(item.strip().strip('"') for item in found.group(1).split(",") if item.strip())
    return games, lines, genres


def read_releases():
    out = {}
    for name in sorted(os.listdir(RELEASES)):
        if name.endswith(".json"):
            with open(os.path.join(RELEASES, name), encoding="utf-8") as handle:
                out[name[:-5]] = json.load(handle)
    return out


def ours(record):
    return record.get("source") == SOURCE


# --- Links ----------------------------------------------------------------------


def host_of(url):
    match = re.match(r"https?://([^/?#]+)(/[^?#]*)?", url, re.I)
    return (match.group(1).lower().removeprefix("www."), match.group(2) or "/") if match else ("", "")


def kind_of(url):
    host, _ = host_of(url)
    if any(host == domain or host.endswith("." + domain) for domain in VIKING):
        return "vikingfile"
    if host == "archive.org" or host.endswith(".archive.org"):
        return "archive.org"
    return None


def file_id(url):
    """The file a URL names, so the same file on its host is listed once."""
    host, path = host_of(url)
    if any(host == domain or host.endswith("." + domain) for domain in VIKING):
        found = re.match(r"^/[fd]/([A-Za-z0-9]+)", path)
        if found:
            return "vikingfile.com:" + found.group(1)
    if host == "archive.org" or host.endswith(".archive.org"):
        found = re.match(r"^/download/([^/]+)/(.+)$", path)
        if found:
            return "archive.org:" + urllib.parse.unquote(found.group(1)) + "/" + urllib.parse.unquote(found.group(2))
    return url.split("#")[0].rstrip("/")


def known_files(releases):
    """Files any source but BlackBox's own already lists, live or not: one row per file."""
    seen = set()
    for records in releases.values():
        for record in records:
            if ours(record):
                continue
            for item in [record] + [s for part in record.get("parts") or [] for s in part.get("sources") or [part]]:
                for field in ("url", "browserUrl"):
                    if isinstance(item.get(field), str):
                        seen.add(file_id(item[field]))
    return seen


ARCHIVE_LOCK = threading.Lock()
ARCHIVE_LAST = [0.0]


def verify(url, kind):
    """True when the link answers now. A page that exists is a link that opens.

    archive.org throttles bursts with 401/403 walls that say nothing about the file, so its
    requests run one at a time with a gap and a wall is retried: only 404/410 is a dead link,
    anything still unanswered stays unknown and is written by nothing.
    """
    headers = {"User-Agent": UA}
    if kind == "archive.org":
        headers["Range"] = "bytes=0-15"
    for attempt in range(3):
        try:
            if kind == "archive.org":
                with ARCHIVE_LOCK:
                    wait = 1.2 - (time.time() - ARCHIVE_LAST[0])
                    if wait > 0:
                        time.sleep(wait)
                    try:
                        request = urllib.request.Request(url, headers=headers, method="GET")
                        with urllib.request.urlopen(request, timeout=45) as response:
                            ARCHIVE_LAST[0] = time.time()
                            if response.status in (200, 206):
                                ctype = (response.headers.get("content-type") or "").lower()
                                return "html" not in ctype  # an error page answers 200
                            return False
                    except urllib.error.HTTPError as error:
                        ARCHIVE_LAST[0] = time.time()
                        if error.code in (401, 403, 429, 503):
                            if attempt < 2:
                                time.sleep(15 * (attempt + 1))
                                continue
                            return None  # a wall still stands: unknown, written by nothing
                        if error.code in (404, 410):
                            return False  # the file itself is gone: dead
                        return None  # any other answer says nothing about the file: unknown
            request = urllib.request.Request(url, headers=headers, method="HEAD")
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.status in (200, 206)
        except urllib.error.HTTPError as error:
            if error.code in (401, 403, 429, 503):
                if attempt < 2:
                    time.sleep(8)
                    continue
                return None  # a wall still stands: unknown, written by nothing
            if error.code in (404, 410):
                return False  # the file itself is gone: dead
            return None  # any other answer says nothing about the file: unknown
        except Exception:
            if attempt < 2:
                time.sleep(4)
                continue
            return None  # unknown: transient network trouble, written by nothing
    return None


# --- Plan -----------------------------------------------------------------------


def record_for(game_id, release):
    title_id = release["titleId"]
    url = release["url"]
    kind = kind_of(url)
    format_name = FORMATS.get(str(release.get("format") or "").lower(), "binary")
    release_id = "r" + hashlib.sha256(("%s|%s" % (game_id, url)).encode("utf-8")).hexdigest()[:12]
    row = {
        "id": release_id,
        "format": format_name,
        "filename": release.get("filename") or ("%s.%s" % (title_id, format_name)),
        "url": url,
        "browserUrl": url,
        "requiresBrowser": kind == "vikingfile",
        "sizeBytes": release.get("sizeBytes"),
        "version": release.get("version") or "",
        "category": "game",
        "provider": PROVIDERS.get(kind, kind),
        "source": SOURCE,
        "flow": "vikingfile" if kind == "vikingfile" else "direct",
        "platform": "ps5" if title_id.startswith("PPSA") else "ps4",
        "record": "%s-%s" % (SOURCE, release.get("id") or release_id),
    }
    if release.get("sha256"):
        row["sha256"] = release["sha256"]
    if title_id != game_id:
        row["titleId"] = title_id
    return row


def new_line(game_id, game, rows, genres, work=None):
    """A catalog entry with BlackBox's own metadata; covers are saved by apply_cover()."""
    release = game["release"]
    year = ""
    date = str(release.get("releaseDate") or "")
    if re.match(r"^\d{4}", date):
        year = int(date[:4])
    fields = [("id", game_id), ("title", game["title"]), ("platform", game["platform"]),
              ("providers", sorted({row_key(row) for row in rows})), ("direct", False),
              ("developer", ""), ("publisher", release.get("publisher") or ""),
              ("releaseDate", date)]
    if year:
        fields.append(("year", year))
    genre = release.get("genre") or ""
    fields.append(("genres", [genre] if genre in genres else []))
    fields += [("features", []), ("recommendations", 0)]
    art = {}
    if game.get("cover"):
        art["cover"] = game["cover"]
    if art:
        fields.append(("art", art))
    fields += [("added", editions.today()), ("source", SOURCE)]
    return editions.render_line(editions.with_work(fields, work))


def row_key(row):
    kind = kind_of(row.get("browserUrl") or row.get("url") or "")
    return kind or "archive.org"


def build_plan(args):
    with open(os.path.join(args.cache, "catalogue-v2.json"), encoding="utf-8") as handle:
        feed = json.load(handle)
    releases = feed.get("releases") or []
    games, lines, genres = catalog_games()
    by_title, by_edition = {}, {}
    for game_id, game in games.items():
        by_title.setdefault((game["platform"], title_key(game["title"])), []).append(game_id)
        by_edition.setdefault((game["platform"], edition_key(game["title"])), []).append(game_id)
    known = known_files(read_releases())
    skipped = {}
    skip = lambda why: skipped.__setitem__(why, skipped.get(why, 0) + 1)
    candidates, new_games = [], {}
    for release in releases:
        title_id = str(release.get("titleId") or "").strip().upper()
        release["titleId"] = title_id
        url = str(release.get("url") or "").strip()
        if not TITLE_ID.match(title_id):
            skip("no title id")
            continue
        kind = kind_of(url)
        if not kind:
            skip("other host")
            continue
        if file_id(url) in known:
            skip("known")
            continue
        known.add(file_id(url))
        platform = "ps5" if title_id.startswith("PPSA") else "ps4"
        title = str(release.get("title") or title_id).strip()
        same = by_title.get((platform, title_key(title)), [])
        if len(same) != 1 and len(by_edition.get((platform, edition_key(title)), [])) == 1:
            same = by_edition[(platform, edition_key(title))]
        target = title_id if title_id in games or title_id in new_games else (same[0] if len(same) == 1 else None)
        if not target:
            if not args.new or len(same) > 1:
                skip("no catalog game")
                continue
            target = title_id
            by_title[(platform, title_key(title))] = [target]
            by_edition[(platform, edition_key(title))] = [target]
            other = by_edition.get(("ps4" if platform == "ps5" else "ps5", edition_key(title)), [])
            new_games[target] = {"title": title, "platform": platform, "release": release, "slug": SOURCE,
                                 "cover": None, "twin": other[0] if len(other) == 1 and other[0] in games else None}
        candidates.append((target, release, kind))
    return {"games": games, "lines": lines, "genres": genres, "releases": read_releases(), "candidates": candidates,
            "new": new_games, "skipped": skipped, "revision": feed.get("revision")}


def verify_all(plan):
    """Every candidate once, six at a time. Progress prints as answers land: a run that stops
    moving says where it stopped instead of leaving an empty stream for hours."""
    answers = [None] * len(plan["candidates"])
    with ThreadPoolExecutor(max_workers=6) as pool:
        pending = {pool.submit(verify, item[1]["url"], item[2]): index
                   for index, item in enumerate(plan["candidates"])}
        for done, future in enumerate(as_completed(pending), 1):
            answers[pending[future]] = future.result()
            if done % 25 == 0 or done == len(pending):
                print(f"verified {done}/{len(pending)}", flush=True)
    live, dead, unknown = {}, 0, 0
    for (target, release, _), answer in zip(plan["candidates"], answers):
        if answer is True:
            live.setdefault(target, []).append(release)
        elif answer is None:
            unknown += 1
        else:
            dead += 1
    return live, dead, unknown


def apply_cover(game_id, url):
    """Save BlackBox's cover into covers/ so the entry does not depend on their CDN."""
    if not url:
        return None
    try:
        body = fetch(url, timeout=60, attempts=2)
        extension = ".png" if body[:8] == b"\x89PNG\r\n\x1a\n" else ".jpg"
        if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
            extension = ".webp"
        if len(body) < 1000:
            return url
        os.makedirs(COVERS, exist_ok=True)
        with open(os.path.join(COVERS, game_id + extension), "wb") as handle:
            handle.write(body)
        return RAW_COVER + game_id + extension
    except Exception:
        return url  # the CDN's own URL still works; a later art sweep can re-host it


def apply_plan(plan, live):
    changed = []
    touched = set(live) | {tid for tid, rows in plan["releases"].items() if any(ours(r) for r in rows)}
    final = {}
    for title_id in sorted(touched):
        kept = [r for r in plan["releases"].get(title_id, []) if not ours(r)]
        rows = kept + [record_for(title_id, release) for release in live.get(title_id, [])]
        final[title_id] = rows
        body = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
        path = os.path.join(RELEASES, title_id + ".json")
        old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
        if old != body:
            with open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(body)
            changed.append(title_id)
    lines = plan["lines"]
    for title_id, rows in final.items():
        game = plan["games"].get(title_id)
        if not game:
            continue
        keys = sorted({row_key(r) for r in rows}) if game["ours"] else sorted(set(game["providers"]) | {row_key(r) for r in rows if ours(r)})
        if keys != game["providers"]:
            rendered = "[" + ", ".join(json.dumps(key) for key in keys) + "]"
            lines[game["index"]] = PROVIDERS_FIELD.sub('"providers": ' + rendered, lines[game["index"]], count=1)
    new = plan["new"]
    twins, plain = [], []
    for tid in sorted(new):
        new[tid]["cover"] = apply_cover(tid, new[tid]["release"].get("cover"))
        line = new_line(tid, new[tid], live[tid], plan["genres"],
                        editions.work_of(lines, new[tid]["twin"]) if new[tid]["twin"] else None)
        (twins if new[tid]["twin"] else plain).append(line)
    editions.insert(lines, "twins", twins)
    editions.insert(lines, "games", plain)
    with open(CATALOG, "w", encoding="utf-8", newline="") as handle:
        handle.write("\n".join(lines))
    return changed


def run_import(args):
    plan = build_plan(args)
    live, dead, unknown = verify_all(plan)
    # A new game whose links all died is not a game to add.
    plan["new"] = {tid: game for tid, game in plan["new"].items() if live.get(tid)}
    before = sum(1 for rows in plan["releases"].values() for r in rows if ours(r) and not r.get("unavailableReason"))
    after = sum(len(rows) for rows in live.values())
    by_host, by_fmt = {}, {}
    for rows in live.values():
        for release in rows:
            by_host[PROVIDERS.get(kind_of(release["url"]), "?")] = by_host.get(PROVIDERS.get(kind_of(release["url"]), "?"), 0) + 1
            key = FORMATS.get(str(release.get("format") or "").lower(), "binary")
            by_fmt[key] = by_fmt.get(key, 0) + 1
    print(f"catalogue revision: {plan['revision']}")
    print(f"games with live BlackBox links: {len(live)} (new to the catalog: {len(plan['new'])})")
    print(f"records: {after} (live now {before}) by host {by_host}, by format {by_fmt}")
    print(f"verification: {dead} dead, {unknown} unknown (written by nothing)")
    print("links left out:", plan["skipped"])
    print(f"  of which other platforms' editions of a catalog game (twins): {sum(1 for g in plan['new'].values() if g['twin'])}")
    for tid in sorted(plan["new"]):
        twin = f", edition of {plan['new'][tid]['twin']} {plan['games'][plan['new'][tid]['twin']]['title']}" if plan["new"][tid]["twin"] else ""
        print(f"  new: {tid} {plan['new'][tid]['title']} ({plan['new'][tid]['platform']}, {len(live[tid])} links{twin})")
    if args.report:
        with open(args.report, "w", encoding="utf-8") as handle:
            json.dump({"new": {tid: g["title"] for tid, g in sorted(plan["new"].items())},
                       "live": {tid: [r["url"] for r in rows] for tid, rows in sorted(live.items())},
                       "skipped": plan["skipped"], "dead": dead, "unknown": unknown}, handle,
                      ensure_ascii=False, indent=1)
    if args.apply:
        if before and after < before * (1 - BRAKE) and not args.force:
            raise SystemExit(f"stopped: {before - after} of {before} live BlackBox records would go "
                             f"(more than {BRAKE:.0%}); check the feed, or run again with --force")
        changed = apply_plan(plan, live)
        print(f"wrote {len(changed)} release files and the catalog")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    default_cache = os.path.join(os.path.dirname(ROOT), ".blackbox-cache")
    f = sub.add_parser("fetch")
    f.add_argument("--cache", default=default_cache)
    i = sub.add_parser("import")
    i.add_argument("--cache", default=default_cache)
    i.add_argument("--new", action="store_true", help="add the games the catalog lacks")
    i.add_argument("--apply", action="store_true")
    i.add_argument("--force", action="store_true", help="write even when more than 5%% of the live records would go")
    i.add_argument("--report")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    fetch_feed(args) if args.command == "fetch" else run_import(args)


if __name__ == "__main__":
    main()
