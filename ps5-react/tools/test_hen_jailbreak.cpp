// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// The homebrew-enabler request, on a host, with a filesystem the test decides the shape of.
//
// What must hold whatever the console is doing: a process the console has NOT freed must never be
// told it was, and asking must never cost the seconds it used to. Both went wrong once and took
// every cover and every download with them, on every firmware.
#include <cassert>
#include <cerrno>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fcntl.h>
#include <map>
#include <string>
#include <sys/stat.h>
#include <unistd.h>

namespace fixture {
// Whether the title may write at all. A sandboxed process can see folders it cannot use, which is
// exactly the reading that used to be mistaken for freedom.
bool writable = false;
// The names daemons watch, and which of them a daemon has taken.
std::map<std::string, std::string> files;

int open(const char* path, int flags, ...) {
  const std::string name = path;
  const bool create = (flags & O_CREAT) != 0;
  if (create) {
    if (!writable) { errno = EACCES; return -1; }
    if (files.count(name)) { errno = EEXIST; return -1; }
    files[name] = "";
  }
  if (!files.count(name)) { errno = ENOENT; return -1; }
  return 1;
}
ssize_t write(int, const void* data, size_t size) {
  if (!writable) { errno = EACCES; return -1; }
  // Whatever was written last is what a later read finds; one handle is enough for the probe.
  files.rbegin()->second.assign(static_cast<const char*>(data), size);
  return static_cast<ssize_t>(size);
}
ssize_t read(int, void* out, size_t size) {
  const std::string& last = files.rbegin()->second;
  const size_t take = last.size() < size ? last.size() : size;
  std::memcpy(out, last.data(), take);
  return static_cast<ssize_t>(take);
}
int close(int) { return 0; }
int unlink(const char* path) { return files.erase(path) ? 0 : -1; }
int access(const char* path, int) { return files.count(path) ? 0 : -1; }
pid_t getpid() { return 4242; }
}

// The console-only calls: none of them ever reach a socket here.
extern "C" {
int sceNetSocket(const char*, int, int, int) { return -1; }
int sceNetSocketClose(int) { return 0; }
int sceNetConnect(int, const void*, std::uint32_t) { return -1; }
int sceNetSend(int, const void*, std::size_t, int) { return -1; }
int sceNetRecv(int, void*, std::size_t, int) { return -1; }
int sceNetSetsockopt(int, int, int, const void*, std::uint32_t) { return 0; }
// The clock the wait is measured against: charged as wall time, so the budget is a budget.
unsigned slept = 0;
int sceKernelUsleep(unsigned microseconds) { slept += microseconds; return 0; }
}

#define open fixture::open
#define close fixture::close
#define write fixture::write
#define read fixture::read
#define unlink fixture::unlink
#define access fixture::access
#define getpid fixture::getpid

#include "../native/ps5/hen_jailbreak.cpp"

int main() {
  // A process the console has not freed: folders may well be visible, but nothing is writable.
  fixture::writable = false;
  slept = 0;
  const auto started = std::chrono::steady_clock::now();
  assert(!hen_jailbreak::request());
  const auto elapsed = std::chrono::steady_clock::now() - started;

  // Asking must cost a glance. It used to be four rounds of sixty polls at 16.7 ms: eight to
  // sixteen seconds at every start, on every firmware, before anything else could happen.
  assert(slept <= 300'000);
  assert(std::chrono::duration_cast<std::chrono::seconds>(elapsed).count() < 2);

  // Whatever an attempt wrote goes away: nothing is left behind for the next one, or for the
  // title's own state.
  assert(fixture::files.empty());

  // Now a console that really did free the process: the same call believes it, because a write
  // lands and reads back.
  fixture::writable = true;
  slept = 0;
  assert(hen_jailbreak::request());
  assert(slept == 0);
  assert(fixture::files.empty());

  std::puts("PASS: an unfreed process is never told it was freed, asking is bounded, and a freed one is believed");
  return 0;
}
