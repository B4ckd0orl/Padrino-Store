// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// Asking a loaded homebrew enabler to free this process from the app sandbox.
//
// etaHEN, OnionHEN and Lapy-style daemons watch the title's own area for a request file naming the
// process to free, and etaHEN also answers a command on a localhost port. That is what makes a title
// work on firmware 14.00+, where the helper payload this build ships can die before its main() runs
// and leave the app with no filesystem access at all - and so no networking, no covers and no
// downloads. The request is one option among several: with no daemon up, the caller keeps using the
// helper it ships, exactly as before.
//
// The protocol is the etaHEN jailbreak-on-demand API:
//   1. {"PID":<pid>} written atomically (through a .tmp) to three names in /download0. Whichever
//      daemon is up consumes its own name and frees the process; a daemon deletes what it watches.
//   2. Failing that, the command servers on 127.0.0.1 (9028 etaHEN, 9069 SharpProspero): magic
//      0xDEADBEEF, command 5 (jailbreak this pid), a zero return in the same struct.
#include "hen_jailbreak.hpp"
#include "app_config.hpp"
#if PS5_REACT_CONSOLE_FILESYSTEM
#include "platform/ps5/system.hpp"
#include <cerrno>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <initializer_list>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

extern "C" {
int sceNetSocket(const char* name, int domain, int type, int protocol);
int sceNetSocketClose(int socket);
int sceNetConnect(int socket, const void* address, std::uint32_t length);
int sceNetSend(int socket, const void* data, std::size_t length, int flags);
int sceNetRecv(int socket, void* data, std::size_t length, int flags);
int sceNetSetsockopt(int socket, int level, int option, const void* value, std::uint32_t size);
int sceKernelUsleep(unsigned microseconds);
}

namespace hen_jailbreak {
namespace {
// The names daemons watch for, in the title's own area: etaHEN and an old Lapy take the first,
// OnionHEN the second as well, and the Lapy owned-root daemon the third from a process that cloned
// its own credential first. Each round publishes all three; whoever is up takes its own.
const char* const kRequests[] = {
  "/download0/etahen_jailbreak",
  "/download0/onionhen_jailbreak",
  "/download0/elevate_proc",
};
constexpr int kRequestCount = int(sizeof kRequests / sizeof kRequests[0]);
// A daemon can start a moment after the title (a cold launch from the home screen), and the first
// bump can lose a timing race, so the request is repeated rather than made once.
constexpr unsigned kBudgetUs = 250'000;
constexpr unsigned kPollUs = 8'333;
constexpr std::uint32_t kCommandMagic = 0xDEADBEEF;
constexpr int kCommandJailbreak = 5;

// The same layout the loader's transport uses, so a port is addressed the way the rest of the code
// already does.
struct NetAddress {
  std::uint8_t length, family;
  std::uint16_t port;
  std::uint32_t address;
  std::uint16_t virtual_port;
  std::uint8_t zero[6];
};

// The command servers' message: magic, command, the process to free, its answer.
struct Command {
  std::uint32_t magic;
  std::int32_t command;
  std::int32_t pid;
  std::int32_t ret;
  char message1[0x500];
  char message2[0x500];
};

// Seeing a folder is not being able to use it: a sandboxed process can stat /data/homebrew on almost
// any jailbroken console while every write there is refused, and that false reading used to hand the
// title a filesystem it did not have. Only a write that lands, and reads back as written, proves a
// daemon really freed this process.
bool usable(const char* root) {
  char path[128];
  std::snprintf(path, sizeof path, "%s/.ps5-react-jailbreak-%ld", root, static_cast<long>(getpid()));
  const int out = open(path, O_WRONLY | O_CREAT | O_EXCL, 0600);
  if (out < 0) return false;
  static const char probe[] = "probe";
  const std::size_t want = sizeof probe - 1;
  const bool wrote = write(out, probe, want) == static_cast<ssize_t>(want);
  (void)!close(out);
  char back[sizeof probe] = {};
  const int in = open(path, O_RDONLY);
  std::size_t got = 0;
  if (in >= 0) {
    got = static_cast<std::size_t>(read(in, back, want));
    (void)!close(in);
  }
  (void)!unlink(path);
  return wrote && got == want && std::memcmp(back, probe, want) == 0;
}

// Two roots, not one: a single accidental permission must not be taken for the whole console.
bool freed() {
  return usable("/data") && usable("/download0");
}

// {"PID":n} to one request path, through a .tmp so a daemon never reads a half file.
bool publish(const char* path, int pid) {
  char staged[64];
  std::snprintf(staged, sizeof staged, "%s.tmp", path);
  (void)!unlink(staged);
  (void)!unlink(path);
  const int fd = open(staged, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0666);
  if (fd < 0) return false;
  (void)!fchmod(fd, 0666);
  char body[32];
  const int length = std::snprintf(body, sizeof body, "{\"PID\":%d}\n", pid);
  const ssize_t wrote = length > 0 ? write(fd, body, static_cast<std::size_t>(length)) : ssize_t(-1);
  const bool written = wrote == length && fsync(fd) == 0;
  (void)!close(fd);
  if (!written || rename(staged, path) != 0) {
    (void)!unlink(staged);
    return false;
  }
  return true;
}

// Publishes every name, once; a daemon deletes the name it watches. The caller polls for one to be
// taken and clears them afterwards either way, so nothing is left behind for the next attempt.
bool publish_requests() {
  const int pid = static_cast<int>(getpid());
  int published = 0;
  for (int i = 0; i < kRequestCount; ++i)
    if (publish(kRequests[i], pid)) ++published;
  return published > 0;
}

// A daemon takes its request by deleting it, so a missing name is the answer coming back.
bool requests_taken() {
  for (int i = 0; i < kRequestCount; ++i)
    if (access(kRequests[i], F_OK) != 0) return true;
  return false;
}

void requests_clear() {
  for (int i = 0; i < kRequestCount; ++i) (void)!unlink(kRequests[i]);
}

// The legacy command servers on localhost. A server that takes the connection but never answers
// must not hold up the start, so both directions are bounded.
bool request_port() {
  for (int port : {9028, 9069}) {
    Command command {};
    command.magic = kCommandMagic;
    command.command = kCommandJailbreak;
    command.pid = static_cast<std::int32_t>(getpid());
    command.ret = -1337;
    const int socket = sceNetSocket("ps5-react-jailbreak", 2, 1, 6);
    if (socket < 0) return false;
    // Bounded in both directions: a server that takes the connection and says nothing must not hold
    // up the start, and this runs inside the caller's budget.
    constexpr int wait_us = 200'000, level = 0xffff;
    (void)!sceNetSetsockopt(socket, level, 0x1105, &wait_us, sizeof wait_us);
    (void)!sceNetSetsockopt(socket, level, 0x1106, &wait_us, sizeof wait_us);
    const NetAddress address{sizeof(NetAddress), 2,
                             static_cast<std::uint16_t>((port << 8) | (port >> 8)), 0x0100007f, 0, {}};
    bool answered = false;
    if (sceNetConnect(socket, &address, sizeof address) == 0 &&
        sceNetSend(socket, &command, sizeof command, 0) == static_cast<int>(sizeof command)) {
      std::size_t got = 0;
      while (got < sizeof command) {
        const int count = sceNetRecv(socket, reinterpret_cast<char*>(&command) + got, sizeof command - got, 0);
        if (count <= 0) break;
        got += static_cast<std::size_t>(count);
      }
      answered = got == sizeof command && command.ret == 0;
    }
    (void)!sceNetSocketClose(socket);
    if (answered) return true;
  }
  return false;
}
}

bool request() {
  if (freed()) return true;
  hui::sys::log("[PS5-REACT] jailbreak: the console's /data is not visible; asking a loaded HEN");
  // One pass at each route, then a short wait for one of them to take effect. With no daemon up
  // this has to cost a glance, not the seconds a fixed number of polls used to add up to at every
  // start. No credential is touched either: the helper this build ships decides first and must see
  // the process exactly as it always did.
  const bool published = publish_requests();
  if (!published) hui::sys::log("[PS5-REACT] jailbreak: no request path is writable here");
  if (request_port()) {
    requests_clear();
    hui::sys::log("[PS5-REACT] jailbreak: freed by a command server");
    return true;
  }
  unsigned waited = 0;
  bool taken = false;
  while (waited <= kBudgetUs) {
    if (freed() || (published && requests_taken())) {
      taken = true;
      break;
    }
    sceKernelUsleep(kPollUs);
    waited += kPollUs;
  }
  // Whatever happened, the names this attempt wrote go away: nothing is left for the next one.
  requests_clear();
  hui::sys::log("[PS5-REACT] jailbreak: %s after %u us",
                taken ? "freed by a HEN" : "no daemon took the request", waited);
  return taken;
}
}
#endif
