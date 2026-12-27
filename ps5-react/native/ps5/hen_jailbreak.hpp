// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
#pragma once

namespace hen_jailbreak {
// Asks a loaded homebrew enabler (etaHEN, OnionHEN or a Lapy-style daemon) to free this process
// from the app sandbox, which is what gives it the console's own filesystem. True once the
// console's /data is visible. It is one way to get there and never the only one: with no daemon
// up, the caller falls back to the helper it ships itself, so a failure here costs only the time
// it spends waiting.
bool request();
}
