#!/usr/bin/env python3
"""Know which catalog links are still alive, and take a new one when one is not.

A link a file host hands out is signed and expires - two days, a week - and a game with only that
is a game that stops downloading with no warning. Another store keeps a pool of these and checks it
hourly; this is the same idea here: walk the catalog, mark what each link answers, and say plainly
which games have nothing left.

    python3 tools/link-pool.py [--check] [--limit N] [--timeout S]   what answers today
    python3 tools/link-pool.py --report                                the same, as JSON

Only links that are signed carry an expiry; a page link and an archive.org link do not age. Those
are listed too, because a link can die for other reasons than time.

Nothing is written: this is a report. A link that comes back is a person's job - pasting one into
the game's release row is what the tool is for finding.
"""
import argparse
import concurrent.futures
import json
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RELEASES = os.path.join(ROOT, "app", "data", "releases")
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

# What a signed link carries: a timestamp its host will stop honouring.
EXPIRES = [
    (re.compile(r"[?&]expires=(\d{10})"), "token"),
    (re.compile(r"X-Amz-Expires=(\d+)"), "s3"),
    (re.compile(r"X-Amz-Date=(\d{8}T\d{6}Z)"), "s3-date"),
    (re.compile(r"[?&]token="), "token"),
]


def signed(url):
    for pattern, kind in EXPIRES:
        if pattern.search(url or ""):
            return kind
    return None


def head(url, timeout):
    """What the host says about this link today."""
    try:
        request = urllib.request.Request(url, method="HEAD", headers={"user-agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, int(response.headers.get("content-length") or 0)
    except Exception as error:
        code = getattr(error, "code", None)
        return (code if isinstance(code, int) else 0), 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="ask every link what it answers")
    parser.add_argument("--report", action="store_true", help="print the same as JSON")
    parser.add_argument("--limit", type=int, default=0, help="only the first N rows (0 = all)")
    parser.add_argument("--timeout", type=int, default=20)
    args = parser.parse_args()

    rows = []
    for name in sorted(os.listdir(RELEASES)):
        if not name.endswith(".json"):
            continue
        title_id = name[:-5]
        try:
            for row in json.load(open(os.path.join(RELEASES, name), encoding="utf-8")):
                url = row.get("url") or ""
                if not url.startswith("http"):
                    continue
                rows.append({"title": title_id, "id": row.get("id"), "url": url,
                             "provider": row.get("provider"), "signed": signed(url)})
        except Exception:
            continue
    if args.limit:
        rows = rows[: args.limit]

    print(f"link-pool: {len(rows)} links in {len({r['title'] for r in rows})} games")
    kinds = {}
    for r in rows:
        kinds[r["signed"] or "sin caducidad"] = kinds.get(r["signed"] or "sin caducidad", 0) + 1
    for k, n in sorted(kinds.items(), key=lambda kv: -kv[1]):
        print(f"   {n:>6}  {k}")

    if not args.check:
        return 0

    print("")
    print("link-pool: asking every link...")
    alive, dead, unsure = [], [], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
        answers = list(pool.map(lambda r: head(r["url"], args.timeout), rows))
    for row, (status, size) in zip(rows, answers):
        row["status"] = status
        row["bytes"] = size
        if status and status < 400:
            alive.append(row)
        elif status in (404, 410, 403, 401):
            dead.append(row)
        else:
            unsure.append(row)

    print(f"   vivos {len(alive)}   muertos {len(dead)}   sin respuesta {len(unsure)}")

    # The games left with nothing: those are the ones a player will complain about.
    by_game = {}
    for r in alive:
        by_game[r["title"]] = by_game.get(r["title"], 0) + 1
    all_games = {r["title"] for r in rows}
    nothing = sorted(g for g in all_games if not by_game.get(g))
    print("")
    print(f"link-pool: {len(nothing)} games with no link that answers")
    for g in nothing[:25]:
        was = [r for r in rows if r["title"] == g]
        print(f"   {g}  {len(was)} links, all " + ("dead" if all(r["status"] in (404, 410, 403, 401) for r in was) else "silent"))

    if args.report:
        print("")
        print(json.dumps({"alive": len(alive), "dead": len(dead), "unsure": len(unsure),
                          "games_without_a_live_link": nothing}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
