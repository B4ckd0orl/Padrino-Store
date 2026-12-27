#!/usr/bin/env python3
"""Import JB_STORE's homebrew catalogue into Padrino Store's catalog.

    python -P tools/jbstore-import.py fetch [--cache <dir>]
    python -P tools/jbstore-import.py import [--cache <dir>] [--apply] [--report <file>]

JB_STORE (github.com/Yahballon/JB_STORE_REPO) lists the community's native PS5 homebrew under
repo/{games,apps,emu,tools}: one JSON per package {name, title_id, format, version, size_bytes,
sha256, author, cover_image, download_url, git, status}. fetch copies those files into --cache
(default ../.jbstore-cache, outside the repository); a file that arrives cut keeps the last good
copy.

import reads only the cache. It keeps the packages prospero's index (the Homebrew section's own
list) does not name, whose file answers now, and whose title id the catalog lacks, and writes each
one as a homebrew entry (contentKind "homebrew") with its own release row and its cover saved into
covers/, so the entry shows without anyone's CDN: an app the Homebrew section already lists must
not become a second card. Only links that answer are written, so nothing dead enters: a package
whose repository is gone, or whose host wants a login for the file JB_STORE pinned, is left out
and reported. Without --apply it only prints what it would change.
"""
import argparse
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # this folder's own modules, under -P too
import catalog_editions as editions  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "app", "data")
CATALOG = os.path.join(DATA, "catalog.js")
RELEASES = os.path.join(DATA, "releases")
COVERS = os.path.join(ROOT, "covers")
REPO = "Yahballon/JB_STORE_REPO"
TREE = "https://api.github.com/repos/%s/git/trees/main?recursive=1" % REPO
RAW = "https://raw.githubusercontent.com/%s/main/" % REPO
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"
PROSPERO = "https://prosperostore.net/api/v1/index.json"
PROSPERO_FILE = "prosperostore-index.json"
UA = "Mozilla/5.0 (Padrino Store catalog tool)"
TITLE_ID = re.compile(r"^[A-Z]{4}\d{5}$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
DIRS = ("games", "apps", "emu", "tools")
# JB_STORE pins a file its host now guards with a login; the host's own current file is open.
OVERRIDES = {
    "LAPY20011": {"url": "https://pkg-zone.com/download/ps5/LAPY20011/latest", "version": "01.007.001"},
}
ID_LINE = re.compile(r'^\s*\{ "id": "([^"]+)"')
TITLE_IN_LINE = re.compile(r'"title": "((?:[^"\\]|\\.)*)"')


# --- Fetch ----------------------------------------------------------------------

def fetch(url, timeout=60, attempts=3):
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            if attempt == attempts - 1:
                raise
            print("  %s: %s; again" % (url, error), file=sys.stderr)
            time.sleep(3 * (attempt + 1))


def fetch_files(args):
    os.makedirs(args.cache, exist_ok=True)
    try:
        tree = json.loads(fetch(TREE, attempts=2))
        blobs = [item for item in tree.get("tree", [])
                 if item.get("type") == "blob"
                 and re.match(r"^repo/(?:%s)/[^/]+\.json$" % "|".join(DIRS), item.get("path", ""))]
    except Exception as error:  # rate limit or network: the last good copy stays
        print("  tree: %s; the cache's last copy stays" % error, file=sys.stderr)
        return
    added = 0
    for item in blobs:
        name = item["path"].replace("/", "__")
        path = os.path.join(args.cache, name)
        if os.path.exists(path) and os.path.getsize(path) == item.get("size", -1):
            continue
        try:
            body = fetch(RAW + urllib.parse.quote(item["path"]))
            json.loads(body)  # a cut or broken file is not kept
        except Exception as error:
            print("  %s: %s; the cache's copy stays" % (item["path"], error), file=sys.stderr)
            continue
        with open(path + ".partial", "wb") as handle:
            handle.write(body)
        os.replace(path + ".partial", path)
        added += 1
    print("  %d packages in the cache (%d new)" % (len(blobs), added))
    # The Homebrew section's own list: what it already shows must not be imported a second time.
    try:
        body = fetch(PROSPERO, attempts=2)
        index = json.loads(body)
        apps = index.get("apps") if isinstance(index, dict) else index
        if not isinstance(apps, list) or not apps:
            raise ValueError("no apps list")
        with open(os.path.join(args.cache, PROSPERO_FILE) + ".partial", "wb") as handle:
            handle.write(body)
        os.replace(os.path.join(args.cache, PROSPERO_FILE) + ".partial", os.path.join(args.cache, PROSPERO_FILE))
        print("  prospero's index: %d apps" % len(apps))
    except Exception as error:
        present = os.path.exists(os.path.join(args.cache, PROSPERO_FILE))
        print("  prospero's index: %s; %s" % (error, "the cache's copy stays" if present else "NO COPY: import needs it"),
              file=sys.stderr)


# --- The catalog -----------------------------------------------------------------

def catalog_titles():
    ids, titles = set(), {}
    with open(CATALOG, encoding="utf-8") as handle:
        for line in handle:
            found = ID_LINE.match(line)
            if found:
                ids.add(found.group(1).upper())
                title = TITLE_IN_LINE.search(line)
                if title:
                    titles[found.group(1).upper()] = json.loads('"%s"' % title.group(1))
    return ids, titles


def read_cache(args):
    packages = []
    for name in sorted(os.listdir(args.cache)):
        if not name.endswith(".json") or name == PROSPERO_FILE:
            continue
        with open(os.path.join(args.cache, name), encoding="utf-8") as handle:
            try:
                item = json.load(handle)
            except Exception:
                continue
        item["_file"] = name
        packages.append(item)
    return packages


def homebrew_names(args):
    """The Homebrew section's list: its title ids and its names, as the section reads them."""
    path = os.path.join(args.cache, PROSPERO_FILE)
    if not os.path.exists(path):
        raise SystemExit("no prospero index in the cache: run fetch first; it tells the apps the "
                         "Homebrew section already lists, and importing those again would double them")
    with open(path, encoding="utf-8") as handle:
        index = json.load(handle)
    apps = index.get("apps") if isinstance(index, dict) else index
    normalize = lambda value: re.sub(r"\s+", " ", str(value or "")).strip().lower()
    ids = {str(app.get("titleid") or app.get("id") or "").upper() for app in apps}
    names = {normalize(app.get("name")) for app in apps}
    return ids, names


# --- Links -----------------------------------------------------------------------

def host_of(url):
    match = re.match(r"https?://([^/?#]+)", url or "", re.I)
    return match.group(1).lower().removeprefix("www.") if match else ""


def provider_key(url):
    host = host_of(url)
    if not host:
        return None
    return "github" if host == "github.com" or host.endswith(".github.com") else host


def verify(url):
    """(alive, filename, size) from the answer itself: the file's own name and length when given.

    Only 404/410 is a file gone. A 401/403/429 wall or a timeout says nothing about it, so it
    stays unknown and is written by nothing.
    """
    headers = {"User-Agent": UA, "Range": "bytes=0-15"}
    for attempt in range(3):
        retry = False
        for method in ("HEAD", "GET"):
            try:
                request = urllib.request.Request(url, headers=headers, method=method)
                with urllib.request.urlopen(request, timeout=45) as response:
                    if response.status in (200, 206):
                        disposition = response.headers.get("content-disposition") or ""
                        named = re.search(r'filename="?([^";]+)"?', disposition)
                        total = response.headers.get("content-range", "").split("/")[-1]
                        length = response.headers.get("content-length") or ""
                        size = int(total) if total.isdigit() else (int(length) if length.isdigit() else None)
                        name = urllib.parse.unquote(named.group(1)).strip() if named else None
                        return True, name, size
                    return False, None, None
            except urllib.error.HTTPError as error:
                if error.code in (405, 501) and method == "HEAD":
                    continue  # the host only answers GET
                if error.code in (401, 403, 429, 503) and attempt < 2:
                    retry = True
                    time.sleep(8 * (attempt + 1))
                    break
                return (False, None, None) if error.code in (404, 410) else (None, None, None)
            except Exception:
                if attempt < 2:
                    retry = True
                    time.sleep(4)
                    break
                return None, None, None
        if not retry:
            return None, None, None
    return None, None, None


def save_cover(game_id, url):
    """The package's cover as covers/<id>.jpg, and its average color as the tint."""
    if not url:
        return None, None
    try:
        body = fetch(url, timeout=60, attempts=2)
        if len(body) < 1000:
            return None, None
        image = Image.open(io.BytesIO(body))
        if "A" in image.getbands():
            flat = Image.new("RGB", image.size, (255, 255, 255))
            flat.paste(image, mask=image.split()[-1])
            image = flat
        else:
            image = image.convert("RGB")
        if max(image.size) > 1200:
            image.thumbnail((1200, 1200))
        small = image.copy()
        small.thumbnail((32, 32))
        pixels = list(small.getdata())
        average = tuple(sum(pixel[i] for pixel in pixels) // len(pixels) for i in range(3))
        os.makedirs(COVERS, exist_ok=True)
        image.save(os.path.join(COVERS, game_id + ".jpg"), "JPEG", quality=88)
        return RAW_COVER + game_id + ".jpg", "#%02x%02x%02x" % average
    except Exception:
        return None, None  # a package without a cover is not imported: the entry would show bare


# --- Plan and apply --------------------------------------------------------------

def url_of(package):
    return OVERRIDES.get(package["title_id"], {}).get("url") or str(package.get("download_url") or "").strip()


def row_for(package, url, filename, size):
    title_id = package["title_id"]
    digest = hashlib.sha256(("%s|%s" % (title_id, url)).encode("utf-8")).hexdigest()[:12]
    provider = provider_key(url)
    kind = "game" if str(package.get("type") or "") == "game" else "app"
    row = {
        "id": "r" + digest,
        "format": str(package.get("format") or "zip").lower(),
        "filename": filename,
        "url": url,
        "requiresBrowser": False,
        "sizeBytes": size if size is not None else package.get("size_bytes"),
        "version": str(OVERRIDES.get(title_id, {}).get("version") or package.get("version") or ""),
        "category": "game",
        "provider": "github.com" if provider == "github" else provider,
        "source": "jbstore",
        "flow": "direct",
        "label": ("Native PS5 %s - GitHub release" % kind) if provider == "github" else "PS5 package - PKG-Zone",
        "platform": "ps5",
        "record": "jbstore-" + package["_file"].removesuffix(".json"),
    }
    sha = str(package.get("sha256") or "").lower()
    if SHA256.match(sha):
        row["sha256"] = sha
    return row


def line_for(package, url, cover, tint):
    author = str(package.get("author") or "").strip()
    fields = [
        ("id", package["title_id"]),
        ("title", str(package.get("name") or package["title_id"]).strip()),
        ("platform", "ps5"),
        ("contentKind", "homebrew"),
        ("providers", [provider_key(url)]),
        ("direct", True),
        ("developer", author),
        ("publisher", author),
        ("releaseDate", ""),
        ("genres", []),
        ("features", []),
        ("recommendations", 0),
        ("art", {"cover": cover, "tint": tint} if cover else {}),
        ("added", editions.today()),
        ("source", "jbstore"),
    ]
    return editions.render_line(fields)


def build_plan(args):
    packages = read_cache(args)
    ids, titles = catalog_titles()
    listed_ids, listed_names = homebrew_names(args)
    candidates, skipped = [], {}
    skip = lambda why: skipped.__setitem__(why, skipped.get(why, 0) + 1)
    seen = set()
    for package in packages:
        title_id = str(package.get("title_id") or "").strip().upper()
        package["title_id"] = title_id
        if str(package.get("status") or "") != "available":
            skip("not available")
            continue
        if not TITLE_ID.match(title_id):
            skip("no title id")
            continue
        if title_id in ids or title_id in seen:
            skip("already in the catalog" if title_id in ids else "duplicate")
            continue
        name = re.sub(r"\s+", " ", str(package.get("name") or "")).strip().lower()
        if title_id in listed_ids or name in listed_names:
            skip("the Homebrew section lists it")
            continue
        url = url_of(package)
        if not url.startswith("https://") or not provider_key(url):
            skip("no usable link")
            continue
        seen.add(title_id)
        candidates.append((package, url))
    return {"candidates": candidates, "skipped": skipped, "titles": titles}


def verify_all(plan):
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda item: verify(item[1]), plan["candidates"]))
    alive, gone, unknown = [], [], []
    for (package, url), (answer, filename, size) in zip(plan["candidates"], results):
        if answer is True:
            alive.append((package, url, filename, size))
        elif answer is None:
            unknown.append(package["title_id"])
        else:
            gone.append(package["title_id"])
    return alive, gone, unknown


def run_import(args):
    plan = build_plan(args)
    alive, gone, unknown = verify_all(plan)
    print("packages: %d candidates (%d already in the catalog skipped)" %
          (len(plan["candidates"]), plan["skipped"].get("already in the catalog", 0)))
    print("verification: %d alive, %d gone, %d unknown (written by nothing)" % (len(alive), len(gone), len(unknown)))
    print("links left out:", plan["skipped"])
    for title_id in gone:
        print("  gone: %s (404/410)" % title_id)
    for title_id in unknown:
        print("  unknown: %s (no answer that says anything; written by nothing)" % title_id)
    for package, url, _, _ in alive:
        override = " (host's current file: JB's pinned one wants a login)" if package["title_id"] in OVERRIDES else ""
        print("  new: %s %s (%s, %s%s)" % (package["title_id"], package.get("name"),
                                           package.get("format"), url, override))
    # A title the catalog already lists under another id stays one entry: the ids tell them apart.
    for package, _, _, _ in alive:
        for known_id, known_title in plan["titles"].items():
            if editions.edition_key(known_title) == editions.edition_key(str(package.get("name") or "")):
                print("  note: %s shares a title with %s (%s); both stay" %
                      (package["title_id"], known_id, known_title))
                break
    if args.report:
        with open(args.report, "w", encoding="utf-8") as handle:
            json.dump({"new": {package["title_id"]: package.get("name") for package, _, _, _ in alive},
                       "gone": gone, "unknown": unknown, "skipped": plan["skipped"]},
                      handle, ensure_ascii=False, indent=1)
    if not args.apply:
        print("Dry run. Re-run with --apply to write the catalog.")
        return
    entries, written = [], 0
    for package, url, filename, size in alive:
        title_id = package["title_id"]
        cover, tint = save_cover(title_id, package.get("cover_image") or "")
        if not cover:
            print("  %s: no cover; left out" % title_id, file=sys.stderr)
            continue
        entries.append((package, url, cover, tint))
        row = row_for(package, url, filename or "%s.%s" % (title_id, package.get("format") or "zip"), size)
        path = os.path.join(RELEASES, title_id + ".json")
        rows = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else []
        if not any(existing.get("id") == row["id"] for existing in rows):
            rows.append(row)
            with open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(json.dumps(rows, ensure_ascii=False, separators=(",", ":")))
        written += 1
    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.read().split("\n")
    ids = {match.group(1) for line in lines if (match := ID_LINE.match(line))}
    new_lines = [line_for(package, url, cover, tint)
                 for package, url, cover, tint in entries if package["title_id"] not in ids]
    editions.insert(lines, "games", new_lines)
    with open(CATALOG, "w", encoding="utf-8", newline="") as handle:
        handle.write("\n".join(lines))
    print("wrote %d release files and %d catalog entries" % (written, len(new_lines)))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    default_cache = os.path.join(os.path.dirname(ROOT), ".jbstore-cache")
    f = sub.add_parser("fetch")
    f.add_argument("--cache", default=default_cache)
    i = sub.add_parser("import")
    i.add_argument("--cache", default=default_cache)
    i.add_argument("--apply", action="store_true")
    i.add_argument("--report")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    fetch_files(args) if args.command == "fetch" else run_import(args)


if __name__ == "__main__":
    main()
