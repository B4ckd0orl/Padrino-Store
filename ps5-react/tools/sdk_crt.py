# Copyright (C) 2026 half144 and PS5 React contributors
# SPDX-License-Identifier: GPL-3.0-or-later
# Additional attribution term: see LICENSE-ATTRIBUTION.
"""Rebuilds the payload SDK's crt1.o with the firmware 14.xx kernel offsets.

The SDK release archive ships target/lib/crt1.o prebuilt and carries no crt/ sources. Its
firmware switch (crt/kernel.c, __kernel_init) ends at 13.60, so on 14.00-14.42 it returns
-ENOSYS and the CRT traps before main(): every payload the engine sends to the ELF loader
there (filesystem elevation, browser capture, archive extraction, package install) dies
without running a line of its own, and the app is left with no native networking at all.

The startup code comes from the pinned SDK tree (lock entry `payloadSdkCrt`, carrying
patches/ps5-payload-sdk-042-fw14-offsets.patch) and is rebuilt the way crt/Makefile does.
Only the stock crt1.o of that pinned release is ever replaced; anything else is refused.

    python3 tools/sdk_crt.py [--sdk <extracted sdk>]
"""
import argparse
import os
from pathlib import Path
import re
import shutil

from common import DEPS, LOCK, ROOT, dependency, digest, run

# crt/Makefile's object list, in link order; _start.S is the only assembly unit.
UNITS = ["crt.c", "syscall.c", "klog.c", "nid.c", "kernel.c", "rtld.c", "rtld_so.c",
         "rtld_sprx.c", "rtld_payload.c", "rtld_dlfcn.c", "mdbg.c", "patch.c",
         "kernel_procio.c", "_start.S"]

# crt/Makefile's CFLAGS for the startup code.
CFLAGS = ["-ffreestanding", "-fno-builtin", "-nostdlib", "-fPIC", "-target", "x86_64-sie-ps5",
          "-fno-plt", "-fno-stack-protector", "-fvisibility-nodllstorageclass=default",
          "-Wall", "-Werror", "-fms-extensions", "-Wno-microsoft-anon-tag", "-O1"]

# The kernel layout each firmware group resolves to (crt/kernel.c), the values a switch arm stores.
# 13.60 is kept as a regression guard: the arms for it must not have gone anywhere. Read from the
# source rather than from the compiled object: the text base is a subtraction, and a compiler is
# free to encode it as a negative displacement, so scanning the object for the bytes of the literal
# can turn a perfectly good build into a false alarm.
FIRMWARE_GROUPS = {
    "13.40-13.42": ["case 0x13400000", "case 0x13420000",
                    0x28C9E80, 0x0D99064, 0x3137510, 0x0CB0000],
    "13.60": ["case 0x13600000", 0x28C9E80, 0x0D9C064, 0x314B510, 0x0CC0000],
    "14.00-14.42": ["case 0x14000000", "case 0x14100000", "case 0x14200000", "case 0x14220000",
                    "case 0x14230000", "case 0x14400000", "case 0x14420000",
                    0x28D9EA0, 0x0DA4064, 0x315B510, 0x0CE0000],
}


def covers(kernel_c):
    """The firmware groups this CRT source supports, as its case labels and kernel offsets.

    Both halves are checked: a case label without its offsets leaves the kernel addresses at zero
    and an offset without its label is reached by no firmware at all.
    """
    text = Path(kernel_c).read_text(encoding="utf-8", errors="replace")
    literals = {int(value, 16) for value in re.findall(r"0x([0-9A-Fa-f]+)", text)}
    lowered = text.lower()

    def has(entry):
        return entry.lower() in lowered if isinstance(entry, str) else entry in literals

    return {name: all(has(entry) for entry in entries) for name, entries in FIRMWARE_GROUPS.items()}


def assert_coverage(kernel_c):
    """A CRT that knows no firmware past 13.60 leaves every payload dead on 14.00+."""
    state = covers(kernel_c)
    missing = [name for name, ok in state.items() if not ok]
    if missing:
        raise RuntimeError(
            f"{kernel_c} does not support firmware {', '.join(missing)}: every payload dies there. "
            "The patch patches/ps5-payload-sdk-042-fw14-offsets.patch must be applied to the CRT "
            "sources (lock entry payloadSdkCrt) before they are rebuilt.")
    print("payload CRT: firmware groups " + ", ".join(state), flush=True)


def build(sdk):
    """crt1.o from the patched CRT sources, following crt/Makefile's own recipe."""
    sources = dependency("payloadSdkCrt") / "crt"
    missing = [unit for unit in UNITS if not (sources / unit).exists()]
    if missing:
        raise RuntimeError(f"payload CRT sources are incomplete: {', '.join(missing)}")
    # Checked before a single object is compiled: a CRT that stops at 13.60 would build fine and
    # only die at runtime, on the consoles it was supposed to fix.
    assert_coverage(sources / "kernel.c")
    work = ROOT / ".build" / "sdk-crt"
    work.mkdir(parents=True, exist_ok=True)
    objects = []
    for unit in UNITS:
        obj = work / (Path(unit).stem + ".o")
        flags = CFLAGS + (["-masm=intel"] if unit.endswith(".S") else [])
        run([sdk / "bin/prospero-clang", "-c", *flags, "-o", obj, sources / unit],
            log=work / f"compile-{Path(unit).stem}.log")
        objects.append(obj)
    crt1 = work / "crt1.o"
    run([sdk / "bin/prospero-lld", "-m", "elf_x86_64", "-r", "-o", crt1, *objects],
        log=work / "link.log")
    return crt1


def install(sdk):
    """Rebuilds crt1.o and puts it where the toolchain looks for it.

    The SDK's own startup object is replaced only when it is byte for byte the one the pinned
    release ships (lock's sdk.crt1Sha256) or the one this script produced; any other file is
    left untouched and the build stops instead of writing over something it cannot account for.
    """
    sdk = Path(sdk)
    target = sdk / "target/lib/crt1.o"
    built = build(sdk)
    if target.exists():
        current = digest(target)
        if current == digest(built):
            print("payload CRT already installed", flush=True)
            return built
        if current != LOCK["sdk"]["crt1Sha256"]:
            raise RuntimeError(
                f"{target} is neither the pinned SDK's crt1.o ({LOCK['sdk']['crt1Sha256']}) nor the "
                f"rebuilt one ({digest(built)}); refusing to replace a file this build cannot "
                f"account for. Copy {built} over it yourself if that is what you want.")
    temporary = target.with_name(target.name + ".tmp")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(built, temporary)
    os.replace(temporary, target)
    print(f"payload CRT: {target.name} rebuilt with the firmware 14.xx offsets", flush=True)
    return built


def main():
    parser = argparse.ArgumentParser(description="Rebuild the payload SDK's crt1.o for firmware 14.xx.")
    parser.add_argument("--sdk", type=Path, default=DEPS / "sdk/ps5-payload-sdk",
                        help="extracted ps5-payload-sdk release to install the rebuilt crt1.o into")
    args = parser.parse_args()
    install(args.sdk.resolve())


if __name__ == "__main__":
    main()
