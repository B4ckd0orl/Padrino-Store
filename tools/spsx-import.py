#!/usr/bin/env python3
"""Import SuperPSX's feed into Padrino Store: revive dead release rows and add the games it names.

    python -P tools/spsx-import.py [--feed <file>] [--apply] [--report <file>] [--refresh]

The feed is BlackBox's offline copy of superpsx.com's catalogue (the source URL when it can be
fetched, a copy in the temp dir otherwise). Only links are copied: the app never reads the feed,
so a store that closes cannot take Padrino down with it.

Every candidate link is checked here before it is written and only a link that answers is
written: a dead row is rewritten in place, keeping its id and record, with one verified
substitute (never a URL without a verified replacement), a row whose host has no DNS anymore is
swapped to the domain that host moved to (the same file id answers there) or marked gone, and a
title the catalog lacks becomes a game with its cover saved into covers/. Checks are host by
host: a 404/410 or a form that gives no file says dead, an answer that says nothing is
inconclusive and written by nothing.

Link-vault's pages serve a Cloudflare Turnstile challenge, which cannot be answered here, so its
links are reported and left out rather than guessed.

Reports and caches go to the system temp dir: nothing temporary is written inside the repository.
Dry run by default; --apply is what writes releases, the catalog and covers.
"""
import argparse
import concurrent.futures
import hashlib
import html
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # this folder's own modules, under -P too
import catalog_editions as editions  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RELEASES = os.path.join(ROOT, "app", "data", "releases")
CATALOG = os.path.join(ROOT, "app", "data", "catalog.js")
COVERS = os.path.join(ROOT, "covers")
RAW_COVER = "https://raw.githubusercontent.com/B4ckd0orl/Padrino-Store/main/covers/"
SOURCE = "superpsx"

FEED_URL = "https://raw.githubusercontent.com/D3ATHLY/blackbox/main/catalog/spsx.json"
TMP = tempfile.gettempdir()
FEED_CACHE = os.path.join(TMP, "spsx-feed.json")
LINK_CACHE = os.path.join(TMP, "spsx-link-cache.json")
REPORT_PATH = os.path.join(TMP, "spsx-report.json")

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
TITLE_ID = re.compile(r"^(?:PPSA|CUSA)\d{5}$")
ID_LINE = re.compile(r'^\s*\{ "id": "([^"]+)"')
TITLE_IN_LINE = re.compile(r'"title": "((?:[^"\\]|\\.)*)"')
PAGE_BYTES = "bytes=0-262143"  # a page's title and anchor live in its first quarter-megabyte

# Only these hosts can be answered without a human, so only their links are candidates: what each
# needs to be asked, the name the store's rows give it, and its polite pause between asks.
HOSTS = {
    "vikingfile": {"rx": re.compile(r"https://(?:www\.)?(?:vikingfile\.com|vik1ngfile\.site|"
                                    r"vik1ngf1le\.online)/", re.I),
                   "provider": "VikingFile", "flow": "vikingfile", "browser": True,
                   "display": "Vikingfile", "gap": 0.4},
    "filekeeper": {"rx": re.compile(r"https://(?:www\.)?filekeeper\.net/", re.I),
                   "provider": "filekeeper.net", "flow": "browser", "browser": True,
                   "display": "FileKeeper", "gap": 0.6},
    "rootz": {"rx": re.compile(r"https://(?:www\.)?rootz\.so/", re.I),
              "provider": "Rootz", "flow": "browser", "browser": False,
              "display": "Rootz", "gap": 1.0},
    "akirabox": {"rx": re.compile(r"https://(?:www\.)?akirabox\.(?:to|com)/", re.I),
                 "provider": "AkiraBox", "flow": "akirabox", "browser": True,
                 "display": "AkiraBox", "gap": 0.8},
    "datanodes": {"rx": re.compile(r"https://(?:www\.)?datanodes\.(?:to|co)/", re.I),
                  "provider": "DataNodes", "flow": "datanodes", "browser": True,
                  "display": "DataNodes", "gap": 1.0},
}
HOST_ORDER = {name: index for index, name in enumerate(HOSTS)}
# Its /c/ pages serve an interactive Turnstile challenge: not answerable here, never guessed.
LINK_VAULT = re.compile(r"link-vault\.org", re.I)
# The hosts' own index pages (/download, /downloads) are not files and answer 200 for anything.
GENERIC_PATH = re.compile(r"^/(?:downloads?|files?)?/?$", re.I)

KNOWN_FORMATS = ("pkg", "exfat", "rar", "7z", "zip", "ffpfsc", "ffpfs")
FORMAT_IN_NAME = (("exfat", "exfat"), (r"\bfpkg\b", "pkg"), (r"\bpkg\b", "pkg"),
                  (r"\brar\b", "rar"), (r"\b7z\b", "7z"), (r"\bzip\b", "zip"),
                  (r"\bdump\b", "binary"), (r"\bffpfs\b", "ffpfsc"))
# The feed's id for a game the catalog answers under another id: the edition key cannot tell its
# title apart (the catalog's own line adds no edition word), so the pair is said here.
SAME_GAME_AS = {"PPSA99078": "PPSA30528"}
# Vikingfile's old domain has had no DNS for a while (NXDOMAIN at a public resolver): a row there
# is rotten where it stands, while the same file id answers on the host the store also names
# (hosts2 in state/download-sources.js). Such a row is swapped to that host first, and only an id
# the new domain does not know is replaced or marked.
SWAPPED_HOSTS = {"vik1ngfile.site": "vikingfile.com"}
# What a row with no verified substitute is marked with, in the wording the app's own refusals use.
MARK_TEXT = "Source unavailable: the host no longer answers. Choose another source."


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """An opener that shows the redirect instead of following it (the check some hosts need)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def ask(url, method="GET", data=None, headers=None, byte_range=None, follow=True,
        timeout=25, limit=262144):
    """One answer as (status, lowercase headers, body prefix); status None means no answer."""
    hdrs = {"User-Agent": UA}
    if byte_range:
        hdrs["Range"] = byte_range
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=timeout) as res:
            body = res.read(limit)
            # A check answers instead of the page; curl's own stack is usually let past it.
            if method == "GET" and looks_blocked(res.status, body):
                other = curl(url, limit, timeout)
                if other[0] is not None:
                    return other
            return res.status, {k.lower(): v for k, v in res.headers.items()}, body
    except urllib.error.HTTPError as err:  # includes the 3xx a NoRedirect opener shows
        try:
            body = err.read(limit)
        except Exception:
            body = b""
        return err.code, {k.lower(): v for k, v in err.headers.items()}, body
    except Exception as err:  # DNS gone, timeout, reset: nothing the check can conclude from
        return None, {"error": str(err)}, b""

# What a browser check answers with instead of the page that was asked for. A runner's IP is refused
# by Cloudflare while the same page loads in a browser, and curl's own stack is usually let through.
BLOCKED = ("just a moment", "checking your browser", "attention required",
           "cf-browser-verification", "turnstile", "challenges.cloudflare.com")


def looks_blocked(status, body):
    return status in (403, 503, 429) or any(m in body[:4000].decode("utf-8", "replace").lower() for m in BLOCKED)


def curl(url, limit=262144, timeout=60):
    """The same bytes by curl's stack, when the ordinary request was refused."""
    result = subprocess.run(
        ["curl", "-sSL", "--compressed", "--max-time", str(timeout), "-A", UA,
         "-H", "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
         "-H", "Accept-Language: en-US,en;q=0.9", url],
        capture_output=True, timeout=timeout + 20)
    if result.returncode != 0 or not result.stdout:
        return None, {"error": "curl: " + result.stderr.decode("utf-8", "replace")[:120]}, b""
    return 200, {}, result.stdout[:limit]


def page_title(body):
    text = body.decode("utf-8", "replace")
    found = re.search(r"<title>([^<]*)", text, re.I)
    return html.unescape(found.group(1)).strip() if found else ""


def format_of(filename="", name=""):
    """The format a name states: its extension first, then the words its label uses."""
    for text in (str(filename or ""), str(name or "")):
        text = urllib.parse.unquote(text)
        for ext in reversed(re.findall(r"\.([A-Za-z0-9]{2,6})\b", text)):
            ext = ext.lower()
            if ext == "bin":
                return "binary"
            if ext in KNOWN_FORMATS:
                return ext
    words = urllib.parse.unquote("%s %s" % (name or "", filename or "")).lower()
    for pattern, fmt in FORMAT_IN_NAME:
        if re.search(pattern, words):
            return fmt
    return None


def file_name_from(path):
    name = os.path.basename(urllib.parse.unquote(path or "").rstrip("/"))
    return name if format_of(name) else None


# --- The checks, one per host ----------------------------------------------------
# True says the file answers now, False says it is gone (404/410 or a form that yields no file),
# None says the answer said nothing: inconclusive, written by nothing.

def check_vikingfile(url):
    for attempt in range(3):
        status, hdr, body = ask(url, byte_range=PAGE_BYTES)
        if status in (404, 410):
            return {"alive": False, "why": "HTTP %s" % status}
        if status is None or status == 429 or (status or 0) >= 500:
            time.sleep(2.0 + attempt)
            continue
        if status not in (200, 206):
            return None
        title = page_title(body)
        if "file not found" in title.lower():
            return {"alive": False, "why": "its page says file not found"}
        text = body.decode("utf-8", "replace")
        if not re.search(r"id=[\"']download-link[\"']", text):
            time.sleep(1.5)  # a busy page fills the anchor late; ask once more before giving up
            continue
        out = {"alive": True, "why": "200 with its download anchor"}
        if format_of(title):
            out["filename"] = title
            out["format"] = format_of(title)
        size = re.search(r"id=[\"']size[\"'][^>]*>([^<]+)<", text, re.I)
        if size:
            amount = re.match(r"\s*([\d.,]+)\s*(TB|GB|GiB|MB)", size.group(1).strip(), re.I)
            if amount:
                out["sizeGb"] = float(amount.group(1).replace(",", "."))
        return out
    return None


def form_check(url, ident):
    """The Free-Download form FileKeeper and DataNodes share: a live file answers with a
    Location, a missing one answers 200 without a file."""
    data = ("op=download2&id=%s&rand=&referer=&method_free=&down_direct=1" % ident).encode("ascii")
    headers = {"Content-Type": "application/x-www-form-urlencoded", "Referer": url}
    for attempt in range(3):
        status, hdr, _ = ask(url, method="POST", data=data, headers=headers, follow=False)
        if (status or 0) in (301, 302, 303, 307, 308) and hdr.get("location"):
            return {"alive": True, "why": "its form redirected to a file"}
        if status in (200, 404, 410):
            return {"alive": False, "why": "its form gave no file" if status == 200
                    else "HTTP %s" % status}
        if status is None or status == 429 or (status or 0) >= 500:
            time.sleep(2.0 + 2 * attempt)
            continue
        return None
    return None


def check_filekeeper(url):
    match = re.match(r"^/([A-Za-z0-9]{12})(?:/|$)", urllib.parse.urlparse(url).path)
    if not match:
        return None
    result = form_check(url, match.group(1))
    name = file_name_from(urllib.parse.urlparse(url).path)
    if result and result.get("alive") and name:
        result["filename"] = name
        result["format"] = format_of(name)
    return result


def check_datanodes(url):
    path = urllib.parse.urlparse(url).path
    match = re.match(r"^/([A-Za-z0-9]{4,32})/?$", path)
    if not match:
        return None
    result = form_check(url, match.group(1))
    name = file_name_from(path)
    if result and result.get("alive") and name:
        result["filename"] = name
        result["format"] = format_of(name)
    return result


def check_rootz(url):
    match = re.match(r"^/d/([A-Za-z0-9_-]{4,32})/?$", urllib.parse.urlparse(url).path)
    if not match:
        return None
    api = "https://www.rootz.so/api/files/proxy-download/" + match.group(1)
    for attempt in range(4):
        status, hdr, _ = ask(api, byte_range="bytes=0-0", headers={"Referer": url})
        if status is None or status == 429:
            time.sleep(3.0)  # a burst of asks answers 429: wait, then ask once more (as the app does)
            continue
        if status in (404, 410):
            return {"alive": False, "why": "HTTP %s" % status}
        if status == 403:
            return None  # a DDoS-Guard challenge: not answerable here
        if status == 206:
            total = re.search(r"/(\d+)$", hdr.get("content-range", ""))
            if total:  # the file's own length: bytes are being served
                return {"alive": True, "why": "its API sends the file",
                        "sizeBytes": int(total.group(1))}
            return None
        if status == 200:
            kind = hdr.get("content-type", "")
            length = int(hdr.get("content-length") or 0)
            if length > 1_000_000 and "html" not in kind and "json" not in kind:
                return {"alive": True, "why": "its API sends the file", "sizeBytes": length}
            return None  # a page, not the file: nothing the check can conclude
        if (status or 0) >= 500:
            time.sleep(2.0 + attempt)
            continue
        return None
    return None


def check_akirabox(url):
    if GENERIC_PATH.match(urllib.parse.urlparse(url).path or "/"):
        return None  # the host's own index page, which answers 200 for anything
    for attempt in range(3):
        status, _, body = ask(url, byte_range=PAGE_BYTES)
        if status in (404, 410):
            return {"alive": False, "why": "HTTP %s" % status}
        if status is None or status == 429 or (status or 0) >= 500:
            time.sleep(2.0 + attempt)
            continue
        if status not in (200, 206):
            return None
        named = re.match(r"^(.+?)\s*·\s*AkiraBox", page_title(body))
        if not named:
            return None  # 200, but a page that names no file: nothing to conclude
        out = {"alive": True, "why": "its page names the file"}
        name = named.group(1).strip()
        if format_of(name):
            out["filename"] = name
            out["format"] = format_of(name)
        return out
    return None


CHECKS = {"vikingfile": check_vikingfile, "filekeeper": check_filekeeper,
          "rootz": check_rootz, "akirabox": check_akirabox, "datanodes": check_datanodes}


def host_of(url):
    for name, spec in HOSTS.items():
        if spec["rx"].search(url):
            return name
    return None


# --- Feed and catalog ------------------------------------------------------------

def load_feed(args):
    """The feed from --feed, else fetched into the temp dir, else its last copy there."""
    if args.feed:
        with open(args.feed, encoding="utf-8") as handle:
            return json.load(handle), args.feed
    try:
        status, _, body = ask(FEED_URL, timeout=40, limit=8 << 20)
        if status == 200:
            feed = json.loads(body.decode("utf-8"))
            with open(FEED_CACHE, "w", encoding="utf-8") as handle:
                json.dump(feed, handle, ensure_ascii=False)
            return feed, FEED_URL
    except Exception:
        pass
    if os.path.exists(FEED_CACHE):
        with open(FEED_CACHE, encoding="utf-8") as handle:
            return json.load(handle), FEED_CACHE
    raise SystemExit("the feed is nowhere: tried %s and %s" % (FEED_URL, FEED_CACHE))


def read_catalog():
    """The catalog's ids, titles and lines, as the importers read them."""
    with open(CATALOG, encoding="utf-8") as handle:
        lines = handle.read().split("\n")
    ids, titles = set(), {}
    for line in lines:
        found = ID_LINE.match(line)
        if not found:
            continue
        ids.add(found.group(1).upper())
        title = TITLE_IN_LINE.search(line)
        if title:
            titles[found.group(1).upper()] = json.loads('"%s"' % title.group(1))
    return lines, ids, titles


def load_rows(title_id):
    path = os.path.join(RELEASES, title_id + ".json")
    if not os.path.exists(path):
        return path, None
    with open(path, encoding="utf-8") as handle:
        raw = handle.read()
    return path, (raw, json.loads(raw))


def save_rows(path, rows, raw=None):
    """The file's own serialization: compact unless it was pretty."""
    pretty = raw is not None and "\n  " in raw
    body = json.dumps(rows, ensure_ascii=False, indent=2 if pretty else None,
                      separators=None if pretty else (",", ":"))
    with open(path, "w", encoding="utf-8", newline="") as handle:
        handle.write(body)


def save_cover(game_id, url):
    """The poster as covers/<id>.jpg, and its average color as the tint (as JB_STORE's importer)."""
    if not url:
        return None, None
    try:
        from PIL import Image
        status, _, body = ask(url, timeout=60, limit=8 << 20,
                              headers={"Referer": "https://www.superpsx.com/"})
        if status != 200 or len(body) < 1000:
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
        return None, None


# --- Candidates ------------------------------------------------------------------

def feed_links(package):
    """The package's links this store can check, in the order they are worth asking."""
    links = []
    for link in package.get("downloadLinks") or []:
        url = str(link.get("url") or "").strip()
        if not url:
            continue
        host = host_of(url)
        if host is None or GENERIC_PATH.match(urllib.parse.urlparse(url).path or "/"):
            continue  # counted as unverifiable by the caller
        links.append({"host": host, "url": url, "name": str(link.get("name") or ""),
                      "fileName": link.get("fileName"), "sizeBytes": link.get("sizeBytes")})
    links.sort(key=lambda item: (HOST_ORDER[item["host"]], item["url"]))
    return links


def label_for(name, display, fmt):
    """The row's label: the feed's own words (its host tag and password note removed) over the
    host's name, as the store's other rows write it."""
    clean = re.sub(r"\s*\(pw:[^)]*\)", "", str(name or "")).strip()
    clean = re.sub(r"\s*\[[^\]]+\]\s*$", "", clean).strip(" ·-\t")
    if not clean:
        clean = (fmt or "file").upper()
    return "%s - %s" % (clean, display)


def password_of(name):
    found = re.search(r"\(pw:\s*([^)]+?)\s*\)", str(name or ""), re.I)
    return found.group(1) if found else None


def provider_token(provider):
    return re.sub(r"\.(com|to|net|co)$", "", re.sub(r"^www\.", "", str(provider).lower()))


def identity_of(filename, title_id):
    """Whether a file names this game: its own id passes, another game's id fails (the check that
    told PPSA08033's link, whose file says PPSA08035, away)."""
    ids = set(re.findall(r"(?:PPSA|CUSA)\d{5}", str(filename or ""), re.I))
    if not ids:
        return None  # no id in the name: nothing that contradicts it
    return title_id.upper() in {value.upper() for value in ids}


def swap_url(url):
    """The same address on the domain its dead host moved to, or None when no move applies."""
    found = re.match(r"^https?://([^/]+)(/.*)$", str(url or ""))
    if not found:
        return None
    moved = SWAPPED_HOSTS.get(found.group(1).lower().removeprefix("www."))
    return "https://%s%s" % (moved, found.group(2)) if moved else None


def score_substitute(link, row, results):
    """A feed link as a substitute for this row: the same stated format first, unknown next, and a
    differently-formatted file last (still worth reviving the row with, if nothing better exists)."""
    found = results[link["url"]]
    fmt = found.get("format") or format_of(link.get("fileName"), link.get("name"))
    row_fmt = row.get("format")
    if fmt and row_fmt and fmt == row_fmt:
        return 3
    if fmt and (not row_fmt or row_fmt == "binary"):
        return 2
    if not fmt:
        return 1
    return 0


# --- Plan ------------------------------------------------------------------------

def verify_all(urls, cache, refresh):
    """Every URL once: hosts in parallel, one host's asks serially behind its own pause. The cache
    is written as answers land (a run that dies at hour two keeps hour one), under the lock that
    also guards the cache itself, so a save never reads a dictionary another thread is growing."""
    results, pending = {}, {}
    for url in sorted(set(urls)):
        if not refresh and url in cache:
            results[url] = cache[url]
        else:
            pending.setdefault(host_of(url), []).append(url)

    lock = threading.Lock()

    def save():
        with open(LINK_CACHE, "w", encoding="utf-8") as handle:
            json.dump(cache, handle, ensure_ascii=False, indent=1)

    def work(host):
        out = {}
        asks = pending[host]
        gap = HOSTS[host]["gap"]
        for index, url in enumerate(asks):
            found = CHECKS[host](url) or {"alive": None, "why": "no answer that says anything"}
            out[url] = found
            with lock:
                if found.get("alive") is not None:
                    cache[url] = found
                if (index + 1) % 20 == 0:
                    save()
            if (index + 1) % 20 == 0 or index + 1 == len(asks):
                print("%s %d/%d" % (host, index + 1, len(asks)), flush=True)
            if index + 1 < len(asks):
                time.sleep(gap)
        with lock:
            save()
        return out

    if pending:
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(pending)) as pool:
            futures = [pool.submit(work, host) for host in sorted(pending)]
            for future in concurrent.futures.as_completed(futures):
                results.update(future.result())
        with lock:
            save()
    return results


def build_plan(args, feed):
    lines, cat_ids, titles = read_catalog()
    plan = {"repairs": [], "newGames": [], "skipped": {}, "notes": [],
            "verified": {"alive": 0, "dead": 0, "inconclusive": 0},
            "unverifiable": {"link-vault": 0, "unsupported": 0}}
    skip = lambda why: plan["skipped"].__setitem__(why, plan["skipped"].get(why, 0) + 1)

    packages = {}
    for package in feed.get("packages") or []:
        title_id = str(package.get("titleId") or "").strip().upper()
        if not TITLE_ID.match(title_id):
            skip("feed entry with no title id")
            continue
        for link in package.get("downloadLinks") or []:
            url = str(link.get("url") or "").strip()
            if not url or host_of(url) is not None and \
                    not GENERIC_PATH.match(urllib.parse.urlparse(url).path or "/"):
                continue
            plan["unverifiable"]["link-vault" if LINK_VAULT.search(url)
                                  else "unsupported"] += 1
        packages[title_id] = (package, feed_links(package))

    # What is worth asking: each file that needs a look gets its rows' count in feed candidates
    # plus two spare; a missing game gets every link it has (a source or two to offer). A row needs
    # a look when it is marked unavailable, or when its host no longer resolves (swap candidates).
    queued, scan, new_setup = [], {}, {}
    for title_id, (package, links) in packages.items():
        rows_pack = load_rows(title_id)
        exists = rows_pack[1] is not None
        if title_id in cat_ids:
            if not exists:
                skip("in the catalog with no release file")
                continue
            raw, rows = rows_pack[1]
            needs = [row for row in rows
                     if row.get("unavailableReason") or swap_url(row.get("url"))]
            if not needs:
                continue
            existing = {row.get("url") for row in rows}
            fresh = [link for link in links if link["url"] not in existing]
            swaps = [swap_url(row.get("url")) for row in needs if swap_url(row.get("url"))]
            if not fresh and not swaps:
                skip("dead rows with no fresh link in the feed")
                continue
            taken = fresh[:len(needs) + 2]
            scan[rows_pack[0]] = {"titleId": title_id, "raw": raw, "needs": needs,
                                  "taken": taken}
            queued += swaps + [link["url"] for link in taken]
        else:
            if not links:
                skip("a title the catalog lacks with no checkable link")
                continue
            # The same game under another id is not a second game: skip before asking anything.
            # One id the edition key cannot tell (its title adds no edition word), said so here.
            if title_id in SAME_GAME_AS:
                similar = [SAME_GAME_AS[title_id]]
            else:
                similar = [known for known, title in titles.items()
                           if known != title_id and editions.edition_key(title)
                           == editions.edition_key(str(package.get("title") or title_id))]
                similar.sort(key=lambda known: 0 if known[:4] == title_id[:4] else 1)
            if similar:
                alive = []
                for known in similar:
                    pack = load_rows(known)
                    if pack[1] and any(not row.get("unavailableReason") for row in pack[1][1]):
                        alive.append(known)
                if alive:
                    skip("the catalog already answers it as %s" % alive[0])
                    plan["notes"].append("%s left out: the catalog lists the same game as %s"
                                         % (title_id, alive[0]))
                    continue
            new_setup[title_id] = {"package": package, "links": links,
                                   "workFrom": similar[0] if similar else None}
            queued += [link["url"] for link in links]

    # The move off a dead domain reaches every file, not only the feed's games: a row of a game the
    # feed does not name keeps its swap too (there is no feed link for it, only its host's new home).
    for name in sorted(os.listdir(RELEASES)):
        if not name.endswith(".json"):
            continue
        title_id = name[:-len(".json")]
        path = os.path.join(RELEASES, name)
        if path in scan or not TITLE_ID.match(title_id.upper()):
            continue
        try:
            pack = load_rows(title_id)
            raw, rows = pack[1]
        except Exception:
            continue
        needs = [row for row in rows if swap_url(row.get("url"))]
        if not needs:
            continue
        scan[path] = {"titleId": title_id.upper(), "raw": raw, "needs": needs, "taken": []}
        queued += [swap_url(row.get("url")) for row in needs]

    results = verify_all(queued, load_link_cache(), args.refresh)
    for found in results.values():
        plan["verified"]["alive" if found.get("alive") is True else
                          "dead" if found.get("alive") is False else "inconclusive"] += 1

    # One row, one edit, in order of fidelity: the same file on its host's new domain, then a
    # verified feed link of the same format, then a mark, so that nothing rotten is ever offered.
    for path, setup in scan.items():
        alive = [link for link in setup["taken"] if results[link["url"]].get("alive")]
        edits, used = [], set()
        for row in setup["needs"]:
            swap = swap_url(row.get("url"))
            if swap and results.get(swap, {}).get("alive"):
                edits.append({"row": row, "kind": "swap", "to": swap})
                continue
            pick = None
            for link in alive:
                if link["url"] in used:
                    continue
                if pick is None or score_substitute(link, row, results) > \
                        score_substitute(pick, row, results):
                    pick = link
            if pick is not None:
                used.add(pick["url"])
                edits.append({"row": row, "kind": "replace", "link": pick,
                              "found": results[pick["url"]]})
            elif not row.get("unavailableReason"):
                edits.append({"row": row, "kind": "mark"})
        if edits:
            plan["repairs"].append({"titleId": setup["titleId"], "path": path,
                                    "raw": setup["raw"], "edits": edits})
        unmatched = len(setup["needs"]) - len(edits)
        if unmatched:
            plan["notes"].append("%s: %d row(s) already marked with no verified substitute "
                                 "(kept marked)" % (setup["titleId"], unmatched))

    # Missing games: only links whose file names this id (or names no id) may become its rows.
    for title_id, setup in new_setup.items():
        package, links = setup["package"], setup["links"]
        usable = []
        for link in links:
            found = results[link["url"]]
            if not found.get("alive"):
                continue
            filename = found.get("filename") or link.get("fileName") or \
                file_name_from(urllib.parse.urlparse(link["url"]).path)
            verdict = identity_of(filename, title_id)
            if verdict is False:
                plan["notes"].append("%s: left out, its file names another id (%s)" %
                                     (link["url"], filename))
                continue
            usable.append({"link": link, "found": found})
        if not usable:
            skip("a title the catalog lacks whose links do not answer it")
            continue
        plan["newGames"].append({"titleId": title_id, "package": package,
                                 "rows": usable, "workFrom": setup["workFrom"]})
    return plan


def load_link_cache():
    if os.path.exists(LINK_CACHE):
        try:
            with open(LINK_CACHE, encoding="utf-8") as handle:
                return json.load(handle)
        except Exception:
            return {}
    return {}


# --- Apply -----------------------------------------------------------------------

def row_fields(title_id, entry):
    """The rewritten row's new values: the substitute's own address and what its check proved."""
    link, found = entry["link"], entry["found"]
    spec = HOSTS[link["host"]]
    fmt = found.get("format") or format_of(link.get("fileName"), link.get("name"))
    filename = found.get("filename") or link.get("fileName")
    size = found.get("sizeBytes")
    if size is None:  # the same file named elsewhere in the feed carries its exact length
        size = same_file_size(link, filename) or None
    fields = {"url": link["url"], "browserUrl": link["url"],
              "requiresBrowser": spec["browser"], "provider": spec["provider"],
              "flow": spec["flow"], "label": label_for(link["name"], spec["display"], fmt),
              "sizeBytes": size, "health": "ok"}
    if fmt:
        fields["format"] = fmt
    if filename:
        fields["filename"] = filename
    elif fmt:
        fields["filename"] = fmt  # only the extension changes; applied below on the old base
    password = password_of(link["name"])
    if password:
        fields["archivePassword"] = password
    else:
        fields["archivePassword"] = None  # the feed names no password for this file: none needed
    return fields


def same_file_size(link, filename):
    """The length of the very file another feed link names by that exact name."""
    if not filename:
        return None
    wanted = os.path.basename(str(filename)).lower()
    for sibling in FEED_SIBLINGS:
        name = str(sibling.get("fileName") or "")
        if name and os.path.basename(name).lower() == wanted and sibling.get("sizeBytes"):
            return sibling["sizeBytes"]
    return None


FEED_SIBLINGS = []


def apply_row(row, fields):
    for key, value in fields.items():
        if key == "sizeBytes":
            # The substitute's own length, or null: a stale size from the dead file would hold
            # the engine to a number the new file may not have.
            row["sizeBytes"] = value
            continue
        if value is None:
            row.pop(key, None)
            continue
        if key == "filename" and value in {"pkg", "exfat", "rar", "7z", "zip", "ffpfsc", "binary"}:
            base = re.sub(r"\.[A-Za-z0-9]+$", "", str(row.get("filename") or row.get("id") or "file"))
            row["filename"] = "%s.%s" % (base, "bin" if value == "binary" else value)
            continue
        row[key] = value
    row.pop("unavailableReason", None)


def new_row(title_id, entry, index):
    link, found = entry["link"], entry["found"]
    spec = HOSTS[link["host"]]
    fmt = found.get("format") or format_of(link.get("fileName"), link.get("name")) or "binary"
    filename = found.get("filename") or link.get("fileName") or \
        "%s-game-unknown.%s" % (title_id, "bin" if fmt == "binary" else fmt)
    digest = hashlib.sha256(("%s|%s" % (title_id, link["url"])).encode("utf-8")).hexdigest()[:12]
    size = found.get("sizeBytes") or same_file_size(link, found.get("filename") or link.get("fileName"))
    row = {"id": "r" + digest, "format": fmt, "filename": filename, "url": link["url"],
           "browserUrl": link["url"], "requiresBrowser": spec["browser"],
           "sizeBytes": size, "version": "", "category": "game", "provider": spec["provider"],
           "source": SOURCE, "flow": spec["flow"],
           "label": label_for(link["name"], spec["display"], fmt),
           "platform": "ps5" if title_id.startswith("PPSA") else "ps4",
           "record": "%s-%s-%d" % (SOURCE, title_id, index)}
    password = password_of(link["name"])
    if password:
        row["archivePassword"] = password
    return row


def new_catalog_line(plan_game, rows_entries):
    """The catalog entry, in the field order the catalog's own lines carry."""
    package = plan_game["package"]
    title_id = plan_game["titleId"]
    title = re.sub(r"\s+PS[45]$", "", str(package.get("title") or title_id).strip())
    date = str(package.get("releaseDate") or "")
    providers = sorted({provider_token(HOSTS[entry["link"]["host"]]["provider"])
                        for entry in rows_entries})
    fields = [("id", title_id), ("title", title),
              ("platform", "ps5" if title_id.startswith("PPSA") else "ps4"),
              ("providers", providers), ("direct", False),
              ("developer", ""), ("publisher", ""), ("releaseDate", date)]
    if re.match(r"^\d{4}", date):
        fields.append(("year", int(date[:4])))
    fields += [("genres", []), ("features", []), ("recommendations", 0)]
    sizes = [entry["found"].get("sizeBytes") for entry in rows_entries
             if entry["found"].get("sizeBytes")]
    if sizes:
        fields.append(("sizeGb", round(max(sizes) / 1e9 * 1000) / 1000))
    art = {}
    if plan_game.get("cover"):
        art["cover"] = plan_game["cover"]
        if plan_game.get("tint"):
            art["tint"] = plan_game["tint"]
    if art:
        fields.append(("art", art))
    fields += [("added", now_today()), ("source", SOURCE)]
    return fields


def now_today():
    import datetime
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d")


def patch_providers(lines, title_id, tokens):
    """A host that becomes live again joins the entry's providers list (as dlps-import does)."""
    for index, line in enumerate(lines):
        if not (ID_LINE.match(line) or [None, None])[1] == title_id:
            continue
        found = re.search(r'"providers": \[([^\]]*)\]', line)
        if not found:
            return False
        current = [item.strip() for item in found.group(1).split(",") if item.strip()]
        merged = list(current)
        for token in tokens:
            quoted = '"%s"' % token
            if quoted not in merged:
                merged.append(quoted)
        if merged == current:
            return False
        lines[index] = line.replace(found.group(0), '"providers": [%s]' % ", ".join(merged))
        return True
    return False


def apply_plan(plan, args):
    written = {"rows": 0, "swapped": 0, "replaced": 0, "marked": 0, "files": 0,
               "games": 0, "covers": 0, "providers": 0}
    tokens_by_game = {}

    for block in plan["repairs"]:
        path, raw = block["path"], block["raw"]
        rows = json.loads(raw)
        by_id = {row.get("id"): row for row in rows}
        urls = {row.get("url") for row in rows}
        changed = False
        for edit in block["edits"]:
            row = by_id.get(edit["row"].get("id"))
            if row is None:
                continue
            kind = edit["kind"]
            if kind == "swap":
                # The same file on the domain its host moved to: only url fields change, and a row
                # whose address another row already carries is marked instead of duplicated.
                if edit["to"] in urls:
                    if not row.get("unavailableReason"):
                        row["unavailableReason"] = MARK_TEXT
                        written["marked"] += 1
                        changed = True
                    continue
                old = row.get("url")
                row["url"] = edit["to"]
                row["browserUrl"] = edit["to"]
                row["health"] = "ok"
                row.pop("unavailableReason", None)
                urls.discard(old)
                urls.add(edit["to"])
                tokens_by_game.setdefault(block["titleId"], set()).add("vikingfile")
                written["rows"] += 1
                written["swapped"] += 1
                changed = True
                continue
            if kind == "mark":
                if row.get("unavailableReason"):
                    continue  # already marked: a re-run changes nothing (idempotent)
                row["unavailableReason"] = MARK_TEXT
                written["marked"] += 1
                changed = True
                continue
            # replace: only a row still marked dead is replaced (idempotent on a re-run)
            if not row.get("unavailableReason"):
                continue
            fields = row_fields(block["titleId"], edit)
            if fields["url"] in urls:
                continue  # the store already has this URL somewhere in the file
            apply_row(row, fields)
            urls.add(fields["url"])
            tokens_by_game.setdefault(block["titleId"], set()).add(
                provider_token(fields["provider"]))
            written["rows"] += 1
            written["replaced"] += 1
            changed = True
        if changed:
            save_rows(path, rows, raw)
            written["files"] += 1

    lines = None
    if plan["newGames"]:
        with open(CATALOG, encoding="utf-8") as handle:
            lines = handle.read().split("\n")
    for game in plan["newGames"]:
        title_id = game["titleId"]
        entries = game["rows"]
        rows, existing = [], set()
        pack = load_rows(title_id)
        if pack[1]:
            existing = {row.get("url") for row in pack[1][1]}
            rows = pack[1][1]
        new_rows = [new_row(title_id, entry, index)
                    for index, entry in enumerate(entries)
                    if entry["link"]["url"] not in existing]
        if new_rows:
            rows += new_rows
            save_rows(pack[0], rows, pack[1][0] if pack[1] else None)
            written["rows"] += len(new_rows)
            written["files"] += 1
        known = {ID_LINE.match(line).group(1) for line in lines if ID_LINE.match(line)}
        if title_id in known:
            continue
        cover, tint = save_cover(title_id, str(game["package"].get("posterUrl") or ""))
        if cover:
            written["covers"] += 1
        else:
            print("  %s: no cover; the entry shows bare until one is added" % title_id,
                  file=sys.stderr)
        game["cover"], game["tint"] = cover, tint
        fields = new_catalog_line(game, entries)
        if game.get("workFrom"):
            work = editions.work_of(lines, game["workFrom"])
            fields = editions.with_work(fields, work)
        editions.insert(lines, "games", [editions.render_line(fields)])
        for entry in entries:
            tokens_by_game.setdefault(title_id, set()).add(
                provider_token(HOSTS[entry["link"]["host"]]["provider"]))
        written["games"] += 1

    if lines is not None:
        with open(CATALOG, "w", encoding="utf-8", newline="") as handle:
            handle.write("\n".join(lines))
    for title_id, tokens in tokens_by_game.items():
        with open(CATALOG, encoding="utf-8") as handle:
            text = handle.read()
        lines = text.split("\n")
        if patch_providers(lines, title_id, sorted(tokens)):
            written["providers"] += 1
            with open(CATALOG, "w", encoding="utf-8", newline="") as handle:
                handle.write("\n".join(lines))
    return written


# --- Report ----------------------------------------------------------------------

def report_of(plan, feed, written, applied, feed_path):
    def edit_row(edit):
        row = {"id": edit["row"].get("id"), "kind": edit["kind"],
               "from": edit["row"].get("url")}
        if edit["kind"] == "swap":
            row["to"] = edit["to"]
        elif edit["kind"] == "replace":
            row["to"] = edit["link"]["url"]
            row["label"] = label_for(edit["link"]["name"],
                                     HOSTS[edit["link"]["host"]]["display"],
                                     edit["found"].get("format"))
            row["format"] = edit["found"].get("format") or edit["row"].get("format")
        else:
            row["mark"] = MARK_TEXT
        return row

    return {
        "applied": applied,
        "feed": feed_path,
        "generatedAt": feed.get("generatedAt"),
        "verified": plan["verified"],
        "unverifiable": plan["unverifiable"],
        "repairs": [{"titleId": block["titleId"],
                     "rows": [edit_row(edit) for edit in block["edits"]]}
                    for block in plan["repairs"]],
        "newGames": [{"id": game["titleId"], "title": game["package"].get("title"),
                      "links": [entry["link"]["url"] for entry in game["rows"]]}
                     for game in plan["newGames"]],
        "written": written,
        "notes": plan["notes"],
        "skipped": plan["skipped"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--feed", help="an offline copy of the feed")
    parser.add_argument("--apply", action="store_true", help="write releases, catalog and covers")
    parser.add_argument("--report", default=REPORT_PATH)
    parser.add_argument("--refresh", action="store_true", help="ignore the link check cache")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    feed, feed_path = load_feed(args)
    packages = feed.get("packages") or []
    FEED_SIBLINGS[:] = [link for package in packages
                        for link in (package.get("downloadLinks") or [])]
    print("feed: %s (%d packages, generated %s)"
          % (feed_path, len(packages), feed.get("generatedAt")))

    plan = build_plan(args, feed)
    print("checked %d link(s): %d alive, %d gone, %d inconclusive"
          % (sum(plan["verified"].values()), plan["verified"]["alive"],
             plan["verified"]["dead"], plan["verified"]["inconclusive"]))
    unver = plan["unverifiable"]
    if any(unver.values()):
        print("left out unasked: %d link-vault link(s) (its pages serve Turnstile), "
              "%d on hosts this store cannot check" % (unver["link-vault"], unver["unsupported"]))
    kinds = {"swap": 0, "replace": 0, "mark": 0}
    for block in plan["repairs"]:
        for edit in block["edits"]:
            kinds[edit["kind"]] += 1
    print("repairs: %d file(s): %d row(s) swapped to their host's new domain, "
          "%d replaced with a verified link, %d marked gone"
          % (len(plan["repairs"]), kinds["swap"], kinds["replace"], kinds["mark"]))
    shown = 0
    for block in plan["repairs"]:
        for edit in block["edits"]:
            if shown >= 40:
                break
            if edit["kind"] == "swap":
                detail = "%s -> %s" % (edit["row"].get("url"), edit["to"])
            elif edit["kind"] == "replace":
                detail = "%s -> %s" % (edit["row"].get("url"), edit["link"]["url"])
            else:
                detail = "%s marked gone" % edit["row"].get("url")
            print("  %s: %s (%s)" % (block["titleId"], detail, edit["kind"]))
            shown += 1
    total_edits = sum(len(block["edits"]) for block in plan["repairs"])
    if total_edits > shown:
        print("  ... %d more edit(s) in the report" % (total_edits - shown))
    print("new games: %d" % len(plan["newGames"]))
    for game in plan["newGames"]:
        print("  %s %s (%s)" % (game["titleId"], game["package"].get("title"),
                                ", ".join(entry["link"]["url"] for entry in game["rows"])))
    for note in plan["notes"]:
        print("  note: %s" % note)
    if plan["skipped"]:
        print("skipped:", plan["skipped"])

    written = {"rows": 0, "swapped": 0, "replaced": 0, "marked": 0, "files": 0,
               "games": 0, "covers": 0, "providers": 0}
    if args.apply:
        written = apply_plan(plan, args)
        print("written: %d row(s) in %d file(s) (%d swapped, %d replaced, %d marked), "
              "%d catalog entr(ies), %d cover(s), %d provider list(s)"
              % (written["rows"], written["files"], written["swapped"], written["replaced"],
                 written["marked"], written["games"], written["covers"], written["providers"]))
    else:
        print("Dry run. Re-run with --apply to write the store.")

    with open(args.report, "w", encoding="utf-8") as handle:
        json.dump(report_of(plan, feed, written, args.apply, feed_path), handle,
                  ensure_ascii=False, indent=1)
    print("report: %s" % args.report)


if __name__ == "__main__":
    main()
