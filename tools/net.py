"""One way to fetch for the importers, with the fallback a blocked runner needs.

Cloudflare answers a script with 403 while the same page loads in a browser and often in curl, and
another store works around exactly that by falling back to curl when its fetch is refused. This does
the same: try the normal request, and on a refusal or a page that pretends to be a browser check,
ask curl instead. Both paths return the same bytes.

    from net import get
    body = get("https://example.com/page")
"""
import subprocess
import urllib.request

# A real browser's agent: a script's own name is what many checks refuse first.
USER_AGENT = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
# What a check looks like rather than the page that was asked for.
CHECKS = ("just a moment", "checking your browser", "attention required", "cf-browser-verification",
          "turnstile", "challenges.cloudflare.com", "access denied")


def _looks_blocked(body, status):
    if status in (403, 503, 429):
        return True
    head = body[:4000].lower()
    return any(marker in head for marker in CHECKS)


def _curl(url):
    """curl's own stack, which a check often lets through when it refuses a script."""
    result = subprocess.run(
        ["curl", "-sSL", "--compressed", "--max-time", "60", "-A", USER_AGENT,
         "-H", "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
         "-H", "Accept-Language: en-US,en;q=0.9", url],
        capture_output=True, timeout=90)
    if result.returncode != 0 or not result.stdout:
        raise RuntimeError(f"curl could not read it: {result.stderr.decode('utf-8', 'replace')[:120]}")
    return result.stdout


def get(url, timeout=60):
    """The bytes at this URL, by the way that gets them."""
    request = urllib.request.Request(url, headers={
        "user-agent": USER_AGENT,
        "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
    })
    status = 0
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = response.status
            body = response.read()
    except Exception as error:
        # A refusal is worth the other way in before it is worth giving up.
        try:
            return _curl(url)
        except Exception:
            raise error

    if _looks_blocked(body, status):
        try:
            return _curl(url)
        except Exception:
            pass
    return body
