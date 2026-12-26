# Copyright (C) 2026 half144 and PS5 React contributors
# SPDX-License-Identifier: GPL-3.0-or-later
# Additional attribution term: see LICENSE-ATTRIBUTION.
"""The payload SDK an app's helpers are built with, and the check that each helper starts on every firmware.

The SDK's start code compares the console's firmware with each version it knows and returns before main() on any
other. The app itself is a title and starts through the console's own loader, but its helpers (lapy, the PKG
installer and server, the RAR unpacker, the relauncher, the browser capture) are payloads: built with v0.42, which
stops at 13.60, each one quit on 14.23 without a word. Without lapy the app has no filesystem access there.

  python3 tools/helper_sdk.py <elf or folder>...     the check alone
"""
import shutil
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

from common import DEPS, LOCK, fetch

PIN = LOCK["helperSdk"]


def folder(override=None):
    """The pinned SDK's folder, fetched once."""
    if override:
        sdk = Path(override).expanduser().resolve()
    else:
        ready = DEPS / f"helper-sdk-{PIN['version']}"
        sdk = ready / "ps5-payload-sdk"
        if not sdk.is_dir():
            package = fetch(PIN["url"], DEPS / f"helper-sdk-{PIN['version']}.zip", PIN["sha256"])
            work = Path(tempfile.mkdtemp(prefix=".helper-sdk-", dir=DEPS))
            try:
                with zipfile.ZipFile(package) as archive:
                    for item in archive.infolist():
                        path = Path(archive.extract(item, work / "out"))
                        mode = item.external_attr >> 16
                        if (mode & 0o170000) == 0o120000:   # a link is stored as a file holding its target
                            target = path.read_text()
                            path.unlink()
                            path.symlink_to(target)
                        elif mode & 0o777 and not item.is_dir():
                            path.chmod(mode & 0o777)
                (work / "out").rename(ready)
            finally:
                shutil.rmtree(work, ignore_errors=True)
    if not (sdk / "bin/prospero-clang").exists():
        raise RuntimeError(f"No bin/prospero-clang in {sdk}")
    return sdk


def missing(data):
    """The firmware versions (dependencies.lock.json, helperSdk) a helper's start code never compares with."""
    table, size, count = struct.unpack_from("<Q", data, 32)[0], *struct.unpack_from("<HH", data, 54)
    code = []
    for i in range(count):
        kind, flags, start = struct.unpack_from("<IIQ", data, table + i * size)
        if kind == 1 and flags & 1:
            code.append(data[start:start + struct.unpack_from("<Q", data, table + i * size + 32)[0]])

    def compared(part, value):   # cmp eax, value (3d) or cmp r32, value (81 /7)
        wanted, at = struct.pack("<I", value), -1
        while (at := part.find(wanted, at + 1)) >= 0:
            if (at >= 1 and part[at - 1] == 0x3d) or (at >= 2 and part[at - 2] == 0x81 and part[at - 1] >> 3 == 0x1f):
                return True
        return False

    def number(name):   # "14.23" -> 0x14230000, the kernel's own form
        major, minor = name.split(".")
        return int(major, 16) << 24 | int(minor, 16) << 16
    return [name for name in PIN["firmware"] if not any(compared(part, number(name)) for part in code)]


def check(paths):
    """Stops the build when a helper under `paths` doesn't start on every listed firmware."""
    files = [file for path in map(Path, paths) for file in (sorted(path.rglob("*.elf")) if path.is_dir() else [path])]
    late = {file.name: lacks for file in files if (lacks := missing(file.read_bytes()))}
    if not files or late:
        raise RuntimeError("Helpers that quit before main(): " + ("; ".join(
            f"{name} on {', '.join(lacks)}" for name, lacks in late.items()) or "no helper found"))
    print(f"Helpers start on {PIN['firmware'][0]} to {PIN['firmware'][-1]}: {', '.join(file.name for file in files)}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    check(sys.argv[1:])
