#!/usr/bin/env python3
"""Take the published catalog tree of another store built on this framework and fold it in.

Overdrive is built on the same engine, so its app/data is already this repository's own layout:
catalog.js, releases/ and pages/. Downloading it is one request, and everything after that is the
repository's own merger (tools/mirror-import.mjs) matching titles the way the catalog does, never
removing anything, and verifying every candidate link before it is written.

    python3 tools/overdrive-sync.py [--repo MyLuxy/overdrive] [--branch main] [--out <dir>] [--limit N]
then
    node tools/mirror-import.mjs --source <dir> [--apply]

Every link is checked by the merger; a source that answers nothing contributes nothing.
"""
import argparse
import io
import os
import shutil
import sys
import tarfile
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USER_AGENT = "Padrino-Store-catalog-sync"
TARBALL = "https://codeload.github.com/{repo}/tar.gz/refs/heads/{branch}"


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=600) as response:
        return response.read()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default="MyLuxy/overdrive")
    parser.add_argument("--branch", default="main")
    parser.add_argument("--out", default=os.path.join(os.path.dirname(ROOT), "overdrive-src"))
    parser.add_argument("--limit", type=int, default=0, help="copy at most N releases (0 = all)")
    args = parser.parse_args()

    url = TARBALL.format(repo=args.repo, branch=args.branch)
    print(f"overdrive-sync: {url}")
    blob = fetch(url)
    print(f"overdrive-sync: {len(blob)} bytes")

    wanted = ("/app/data/catalog.js", "/app/data/releases/", "/app/data/pages/")
    staging = args.out + ".staging"
    shutil.rmtree(staging, ignore_errors=True)
    kept = 0
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        for member in tar.getmembers():
            # The tarball's first path segment is "<repo>-<branch>": the tree we want is under it.
            parts = member.name.split("/", 1)
            relative = "/" + (parts[1] if len(parts) > 1 else "")
            if not any(relative.startswith(w) or relative == w for w in wanted):
                continue
            if not member.isfile():
                continue
            if args.limit and "/releases/" in relative and kept >= args.limit:
                continue
            if "/releases/" in relative:
                kept += 1
            destination = os.path.join(staging, relative.lstrip("/"))
            os.makedirs(os.path.dirname(destination), exist_ok=True)
            source = tar.extractfile(member)
            if source is None:
                continue
            with open(destination, "wb") as out:
                shutil.copyfileobj(source, out)

    # mirror-import expects the layout this repository keeps, with app/ at the top.
    shutil.rmtree(args.out, ignore_errors=True)
    shutil.move(staging, args.out)
    releases = os.path.join(args.out, "app", "data", "releases")
    pages = os.path.join(args.out, "app", "data", "pages")
    count = len(os.listdir(releases)) if os.path.isdir(releases) else 0
    print(f"overdrive-sync: {count} releases, "
          f"{len(os.listdir(pages)) if os.path.isdir(pages) else 0} pages -> {args.out}")
    print("  next: node tools/mirror-import.mjs --source " + args.out + " --apply")
    return 0


if __name__ == "__main__":
    sys.exit(main())
