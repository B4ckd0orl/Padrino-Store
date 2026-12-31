# Copyright (C) 2026 half144 and PS5 React contributors
# SPDX-License-Identifier: GPL-3.0-or-later
# Additional attribution term: see LICENSE-ATTRIBUTION.
"""Run the pinned community client's mocked protocol tests without a console."""
from pathlib import Path
import json
import sys

from common import ROOT, run


def main():
    client, build = map(Path, sys.argv[1:])
    build.mkdir(parents=True, exist_ok=True)
    source = (client / "tests/test_elevation.cpp").read_text()
    implementation = client / "examples/sandbox-elevation/src/elevation.cpp"
    source = source.replace('"../examples/sandbox-elevation/src/elevation.cpp"',
                            json.dumps(str(implementation.resolve())))
    if sys.platform == "darwin":
        # macOS POSIX headers omit noexcept on functions mocked by the Linux
        # fixture. Adapt only the generated test copy, never the pinned client.
        source = source.replace(" noexcept", "")
    fixture = build / "test-elevation.cpp"
    fixture.write_text(source)
    executable = build / "test-elevation"
    run(["clang++", "-std=c++20", "-Wall", "-Wextra", "-Werror", fixture, "-o", executable])
    run([executable])
    print("PASS: resident/helper selection, partial transfers, rejection and data proof")
    headers = build / "root-test-headers"
    (headers / "platform/ps5").mkdir(parents=True, exist_ok=True)
    (headers / "app_config.hpp").write_text('#define PS5_REACT_CONSOLE_FILESYSTEM 1\n#define PS5_REACT_TITLE "PPSA99059"\n')
    (headers / "platform/ps5/system.hpp").write_text(
        '#pragma once\nnamespace hui::sys { template<class... T> void log(const char*, T...) {} }\n')
    root_test = build / "test-filesystem-roots"
    # filesystem_access.cpp is compiled into this test as-is, and since the console's WebKit work
    # it pulls web_browser.hpp, which lives in native/shared - the same include root the PS5 build
    # passes (build_ps5.py's `includes`). Without it the host compile cannot find the header.
    run(["clang++", "-std=c++20", "-Wall", "-Wextra", "-Werror", "-I", headers,
         "-I", ROOT / "native/shared",
         "-I", client / "examples/sandbox-elevation", ROOT / "tools/test_filesystem_roots.cpp", "-o", root_test])
    run([root_test])
    # The enabler request: a process the console has not freed must never be told it was, and
    # asking must never cost the seconds it used to. Both went wrong at once and took every cover
    # and every download with them, on every firmware.
    jailbreak_test = build / "test-hen-jailbreak"
    run(["clang++", "-std=c++20", "-Wall", "-Wextra", "-Werror", "-I", headers,
         ROOT / "tools/test_hen_jailbreak.cpp", "-o", jailbreak_test])
    run([jailbreak_test])


if __name__ == "__main__":
    main()
