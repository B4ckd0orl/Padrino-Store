// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
#pragma once
#include <cstdint>
#include <string>
#include <vector>
// The phone's control server: the page a player opens on the phone from the URL the console shows
// lists the app's queue and commands it over HTTP on the local network. Every path the server
// answers carries a 256-bit token in it, since the server listens on every interface; anything
// else is answered 404, so a stranger on the network learns nothing from probing the port.
namespace remote {
// Starts the server on first use. `url` is the page for the phone — empty when the console has
// no address on its network — and `token` the 64 hex digits its path carries. False with `error`
// set when it cannot listen; a second start answers with what the first one bound.
bool start(std::string& url, std::string& token, std::string& error);
// The JSON the page shows as state, at most 64 KiB: what a page receives is the last publish.
// The app owns the shape; this server only hands it over.
void publish(const std::string& body);
// One thing the page did since the last call, as JSON: {"type":"open"} when the page was
// loaded, {"type":"close"} when it left (or went quiet for 45 seconds), and
// {"type":"action","body":"…"} for anything it posted, the body kept as the page wrote it.
std::vector<std::string> poll();
// Closes the server and every connection it holds.
void stop();
}
