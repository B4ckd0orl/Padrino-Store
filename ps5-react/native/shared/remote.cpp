// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
#include "remote.hpp"
#include "network.hpp"
#include "thread_name.hpp"
#include "worker_thread.hpp"
#include <arpa/inet.h>
#include <atomic>
#include <cerrno>
#include <chrono>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <list>
#include <memory>
#include <mutex>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
#include <vector>
#ifdef __APPLE__
#include <stdlib.h>
#else
#include <openssl/rand.h>
#endif

namespace remote {
namespace {
using Clock = std::chrono::steady_clock;
#ifdef MSG_NOSIGNAL
constexpr int kSendFlags = MSG_NOSIGNAL;
#else
constexpr int kSendFlags = 0;
#endif
// A phone, maybe two: the page, its state and a command or two at a time.
constexpr unsigned kMaxConnections = 8;
// A request line and its headers; a phone's are a few hundred bytes.
constexpr std::size_t kMaxRequest = 8192;
// A command's body: one action, at most 4 KiB.
constexpr std::size_t kMaxBody = 4096;
// What the app may publish as state: the queue's snapshot and the texts the page shows.
constexpr std::size_t kMaxState = 64 * 1024;
// Things the page did that the app has not read yet; past this the oldest are dropped.
constexpr std::size_t kMaxEvents = 128;
// The page asks for state every two seconds, so this long without any request means it is
// gone: a phone's browser stops fetching when its screen does, and without this the console
// would show the player a phone that left hours ago.
constexpr auto kGoneAfter = std::chrono::seconds(45);

struct Connection {
  int fd = -1;
  std::atomic<bool> done{false};
  WorkerThread thread;
};

std::mutex mutex;
std::list<std::unique_ptr<Connection>> connections;
WorkerThread acceptor;
int listener = -1;
std::uint16_t port = 0;
std::atomic<bool> stopping{false};
std::string served_token;   // the 64 hex digits every answer's path carries
std::string served_url;     // the page's URL for the phone, empty with no network address
std::string state = "{}";   // what a page receives as state: the app's own JSON, last publish wins
std::deque<std::string> events;
bool opened = false;        // a page is on it now: the next load is not another "open"
Clock::time_point last_asked = Clock::now();

void log(const std::string& line) { network::platform_log(("remote: " + line).c_str()); }

bool send_all(int fd, const char* data, std::size_t size) {
  while (size) {
    const auto count = send(fd, data, size, kSendFlags);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) return false;
    data += count;
    size -= static_cast<std::size_t>(count);
  }
  return true;
}

// One answer, always closing the connection: the page fetches a few times a minute and a
// fresh connection each time costs it nothing worth keeping a thread around for.
bool reply_head(int fd, int status, const char* reason, const char* type, std::size_t size) {
  char head[300];
  const int count = std::snprintf(head, sizeof head,
                                  "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nCache-Control: no-store\r\n"
                                  "Connection: close\r\nContent-Length: %zu\r\n\r\n",
                                  status, reason, type, size);
  return send_all(fd, head, static_cast<std::size_t>(count));
}

bool reply_body(int fd, int status, const char* reason, const char* type, const std::string& body) {
  return reply_head(fd, status, reason, type, body.size()) && send_all(fd, body.data(), body.size());
}

// The request line and headers, up to the blank line, from what the connection holds (`pending`,
// which keeps whatever follows); false when the client hangs up, stays quiet or sends too much.
bool read_request(int fd, std::string& pending, std::string& out, int wait_ms) {
  char buffer[4096];
  for (;;) {
    const auto end = pending.find("\r\n\r\n");
    if (end != std::string::npos) {
      out = pending.substr(0, end + 4);
      pending.erase(0, end + 4);
      return true;
    }
    pollfd ready{fd, POLLIN, 0};
    if (stopping || poll(&ready, 1, wait_ms) <= 0) return false;
    const auto count = recv(fd, buffer, sizeof buffer, 0);
    if (count <= 0 || pending.size() + static_cast<std::size_t>(count) > kMaxRequest) return false;
    pending.append(buffer, static_cast<std::size_t>(count));
  }
}

// The value of `name` (lower case) among the request's headers, empty when it has none.
std::string header(const std::string& request, const char* name) {
  std::size_t at = request.find("\r\n");
  while (at != std::string::npos && at + 2 < request.size()) {
    const auto start = at + 2, end = request.find("\r\n", start);
    const auto colon = request.find(':', start);
    if (end == std::string::npos || end == start) break;
    if (colon != std::string::npos && colon < end) {
      std::string key = request.substr(start, colon - start);
      for (auto& c : key) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
      if (key == name) {
        auto value = request.substr(colon + 1, end - colon - 1);
        while (!value.empty() && value.front() == ' ') value.erase(0, 1);
        return value;
      }
    }
    at = end;
  }
  return {};
}

// A command's body after the headers, at most 4 KiB; false when there is none to be read.
bool read_body(int fd, const std::string& request, std::string& body) {
  const auto end = request.find("\r\n\r\n") + 4;
  body = request.substr(end);
  const auto length = std::strtoull(header(request, "content-length").c_str(), nullptr, 10);
  if (length > kMaxBody) return false;
  char buffer[1024];
  while (body.size() < length) {
    pollfd ready{fd, POLLIN, 0};
    if (poll(&ready, 1, 5000) <= 0) return false;
    const auto count = recv(fd, buffer, sizeof buffer, 0);
    if (count <= 0) return false;
    body.append(buffer, static_cast<std::size_t>(count));
  }
  body.resize(length);
  return true;
}

// The app's JSON as an event's `body`: quoted and escaped, so the app parses one string
// instead of reading a half-quoted request back out of the event.
std::string quoted(const std::string& text) {
  std::string out = "\"";
  for (unsigned char c : text) {
    if (c == '"' || c == '\\') { out.push_back('\\'); out.push_back(static_cast<char>(c)); }
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else if (c < 0x20) {
      char escaped[7];
      std::snprintf(escaped, sizeof escaped, "\\u%04x", c);
      out += escaped;
    } else out.push_back(static_cast<char>(c));
  }
  out.push_back('"');
  return out;
}

// One thing the page did, for the app to read in poll(); the caller holds `mutex`.
void push_event(const std::string& event) {
  if (events.size() >= kMaxEvents) events.pop_front();
  events.push_back(event);
}

// The phone's page: one screen, dark like the console's, every word it shows arriving with the
// state (the app owns those texts, so they are the player's own language). It asks for state
// every two seconds and posts what the player presses.
constexpr const char* kPage = R"HTML(<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Padrino Store</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#121110;color:#f5f1ea;font:16px/1.5 system-ui,-apple-system,sans-serif}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #e09f3e33}
h1{margin:0;font-size:17px;font-weight:600;letter-spacing:.02em}
#status{font-size:13px;color:#a39c92}
main{display:grid;gap:10px;max-width:560px;margin:0 auto;padding:12px}
.job{background:#1c1a17;border:1px solid #e09f3e33;border-radius:12px;padding:12px 14px}
.job h2{margin:0 0 6px;font-size:15px;font-weight:600;overflow-wrap:anywhere}
.bar{height:6px;background:#2a2723;border-radius:3px;overflow:hidden}
.fill{height:100%;background:#e09f3e;transition:width .4s}
.meta{display:flex;justify-content:space-between;gap:12px;margin-top:6px;font-size:13px;color:#a39c92}
.meta span:last-child{white-space:nowrap}
.actions{display:flex;gap:8px;margin-top:10px}
button{padding:10px 12px;border-radius:8px;border:1px solid #e09f3e55;background:#221f1b;color:#f5f1ea;font:600 14px system-ui,sans-serif;cursor:pointer}
button.primary{background:#e09f3e;color:#121110;border-color:#e09f3e}
.actions button{flex:1}
form{display:grid;gap:10px;max-width:560px;margin:0 auto;padding:4px 12px 12px}
input[type=url]{width:100%;padding:12px;border-radius:8px;border:1px solid #3a352e;background:#1c1a17;color:#f5f1ea;font-size:15px}
.empty{color:#a39c92;text-align:center;padding:44px 16px}
footer{max-width:560px;margin:0 auto;padding:0 12px 24px}
footer button{width:100%;background:transparent}
</style></head>
<body>
<header><h1 id="title"></h1><span id="status"></span></header>
<main id="list"></main>
<form id="send"><input id="link" type="url" placeholder="https://" autocomplete="off" spellcheck="false"><button id="sendBtn" class="primary" type="submit"></button></form>
<footer><button id="bye" type="button"></button></footer>
<script>
(function(){
var base=location.pathname.replace(/\/+$/,''),texts={},jobs=[];
function t(k){return texts[k]||''}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function post(path,body){return fetch(base+path,{method:'POST',body:body||'',headers:{'Content-Type':'application/json'}})}
function render(){
document.getElementById('title').textContent=t('title');
document.getElementById('status').textContent=t('status');
document.getElementById('sendBtn').textContent=t('send');
document.getElementById('bye').textContent=t('disconnect');
var list=document.getElementById('list');
if(!jobs.length){list.innerHTML='<div class="empty">'+esc(t('empty'))+'</div>';return}
list.innerHTML=jobs.map(function(job){
var pct=Math.round((job.progress||0)*100);
var buttons='';
if(job.running)buttons+='<button data-act="pause" data-id="'+esc(job.id)+'">'+esc(t('pause'))+'</button>';
else if(job.paused)buttons+='<button data-act="resume" data-id="'+esc(job.id)+'">'+esc(t('resume'))+'</button>';
if(job.canRemove)buttons+='<button data-act="remove" data-id="'+esc(job.id)+'">'+esc(t('remove'))+'</button>';
return'<div class="job"><h2>'+esc(job.title)+'</h2>'+
(job.progress!=null?'<div class="bar"><div class="fill" style="width:'+pct+'%"></div></div>':'')+
'<div class="meta"><span>'+esc(job.stateText||'')+'</span><span>'+esc(job.detail||'')+'</span></div>'+
(buttons?'<div class="actions">'+buttons+'</div>':'')+'</div>';
}).join('')}
function refresh(){fetch(base+'/state',{cache:'no-store'}).then(function(r){return r.json()}).then(function(data){texts=data.texts||{};jobs=data.jobs||[];render()}).catch(function(){})}
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('button[data-act]');if(b)post('/action',JSON.stringify({action:b.dataset.act,id:b.dataset.id}))});
document.getElementById('send').addEventListener('submit',function(e){e.preventDefault();var input=document.getElementById('link'),value=input.value.trim();if(!value)return;post('/action',JSON.stringify({action:'add',url:value}));input.value=''});
document.getElementById('bye').addEventListener('click',function(){post('/bye');document.body.innerHTML='<div class="empty">'+esc(t('bye'))+'</div>'});
window.addEventListener('pagehide',function(){navigator.sendBeacon(base+'/bye')});
refresh();setInterval(refresh,2000);
})();
</script>
</body></html>
)HTML";

// One request on the connection; false when the connection closes after it (always: the
// answers carry `Connection: close`).
bool serve_request(Connection& connection, std::string& pending) {
  const int fd = connection.fd;
  std::string request;
  if (!read_request(fd, pending, request, 30000)) return false;
  const auto line_end = request.find("\r\n");
  const auto first_space = request.find(' ');
  const auto second_space = first_space == std::string::npos ? std::string::npos : request.find(' ', first_space + 1);
  if (second_space == std::string::npos || second_space > line_end) {
    reply_body(fd, 400, "Bad Request", "text/plain", "Bad Request\n");
    return false;
  }
  const std::string method = request.substr(0, first_space);
  std::string path = request.substr(first_space + 1, second_space - first_space - 1);
  const auto query = path.find('?');
  if (query != std::string::npos) path.erase(query);
  // Only the page's own token is ever answered; anything else is 404, so the port's presence
  // is all a stranger on the network learns from it.
  const std::string prefix = "/" + served_token;
  if (path.compare(0, prefix.size(), prefix) != 0) {
    reply_body(fd, 404, "Not Found", "text/plain", "Not Found\n");
    return false;
  }
  std::string rest = path.substr(prefix.size());
  while (!rest.empty() && rest.front() == '/') rest.erase(0, 1);
  {
    std::lock_guard lock(mutex);
    last_asked = Clock::now();
  }
  if (rest.empty() && (method == "GET" || method == "HEAD")) {
    {
      std::lock_guard lock(mutex);
      if (!opened) {
        opened = true;
        push_event("{\"type\":\"open\"}");
      }
    }
    if (method == "HEAD") reply_head(fd, 200, "OK", "text/html; charset=utf-8", std::strlen(kPage));
    else reply_body(fd, 200, "OK", "text/html; charset=utf-8", kPage);
    return false;
  }
  if (rest == "state" && (method == "GET" || method == "HEAD")) {
    std::string snapshot;
    {
      std::lock_guard lock(mutex);
      snapshot = state;
    }
    if (method == "HEAD") reply_head(fd, 200, "OK", "application/json; charset=utf-8", snapshot.size());
    else reply_body(fd, 200, "OK", "application/json; charset=utf-8", snapshot);
    return false;
  }
  if (rest == "action" && method == "POST") {
    std::string body;
    if (!read_body(fd, request, body) || body.empty()) {
      reply_body(fd, 400, "Bad Request", "text/plain", "Bad Request\n");
      return false;
    }
    {
      std::lock_guard lock(mutex);
      push_event("{\"type\":\"action\",\"body\":" + quoted(body) + "}");
    }
    reply_body(fd, 200, "OK", "text/plain", "ok\n");
    return false;
  }
  if (rest == "bye" && method == "POST") {
    {
      std::lock_guard lock(mutex);
      if (opened) {
        opened = false;
        push_event("{\"type\":\"close\"}");
      }
    }
    reply_body(fd, 200, "OK", "text/plain", "ok\n");
    return false;
  }
  reply_body(fd, 404, "Not Found", "text/plain", "Not Found\n");
  return false;
}

void serve_connection(Connection& connection) {
  name_thread("remote");
  std::string pending;
  while (!stopping && serve_request(connection, pending)) {}
}

// Joins the connections that have finished; the caller holds `mutex`.
void reap() {
  for (auto it = connections.begin(); it != connections.end();) {
    if ((*it)->done) { (*it)->thread.join(); it = connections.erase(it); }
    else ++it;
  }
}

void accept_loop() {
  name_thread("remote-accept");
  while (!stopping) {
    pollfd ready{listener, POLLIN, 0};
    if (poll(&ready, 1, 250) <= 0) continue;
    sockaddr_in peer{};
    socklen_t peer_length = sizeof peer;
    const int fd = accept(listener, reinterpret_cast<sockaddr*>(&peer), &peer_length);
    if (fd < 0) continue;
#ifdef SO_NOSIGPIPE
    const int on = 1;
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, sizeof on);
#endif
    std::lock_guard lock(mutex);
    reap();
    // A full house is asked to come back in a second, as a busy server would.
    if (stopping || connections.size() >= kMaxConnections) {
      reply_body(fd, 503, "Service Unavailable", "text/plain", "Service Unavailable\n");
      close(fd);
      continue;
    }
    auto connection = std::make_unique<Connection>();
    connection->fd = fd;
    Connection* raw = connection.get();
    if (!raw->thread.start([raw] { serve_connection(*raw); shutdown(raw->fd, SHUT_RDWR); close(raw->fd); raw->done = true; }, 256 * 1024)) {
      reply_body(fd, 503, "Service Unavailable", "text/plain", "Service Unavailable\n");
      close(fd);
      continue;
    }
    connections.push_back(std::move(connection));
  }
}

// Binds every interface on a port the system picks; the caller holds `mutex`.
bool listen_on(std::string& error) {
  if (listener >= 0) return true;
  const int fd = socket(AF_INET, SOCK_STREAM, 0);
  if (fd < 0) { error = std::string("socket: ") + std::strerror(errno); return false; }
  const int on = 1;
  setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);
  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_addr.s_addr = htonl(INADDR_ANY);
  socklen_t length = sizeof address;
  if (bind(fd, reinterpret_cast<sockaddr*>(&address), sizeof address) != 0 || listen(fd, 8) != 0 ||
      getsockname(fd, reinterpret_cast<sockaddr*>(&address), &length) != 0) {
    error = std::string("listen: ") + std::strerror(errno);
    close(fd);
    return false;
  }
  listener = fd;
  port = ntohs(address.sin_port);
  stopping = false;
  last_asked = Clock::now();
  if (!acceptor.start(accept_loop, 256 * 1024)) {
    error = "Cannot start the remote server thread.";
    close(fd);
    listener = -1;
    return false;
  }
  log("listening on port " + std::to_string(port));
  return true;
}

// The console's address on its network: the one a UDP socket "connected" to a public address
// would send from. Nothing is sent; empty when the console has no route out. The same probe
// pkg_proxy makes for its package links.
std::string lan_address() {
  const int fd = socket(AF_INET, SOCK_DGRAM, 0);
  if (fd < 0) return {};
  sockaddr_in to{};
  to.sin_family = AF_INET;
  to.sin_port = htons(53);
  inet_pton(AF_INET, "1.1.1.1", &to.sin_addr);
  sockaddr_in local{};
  socklen_t length = sizeof local;
  std::string out;
  if (connect(fd, reinterpret_cast<sockaddr*>(&to), sizeof to) == 0 &&
      getsockname(fd, reinterpret_cast<sockaddr*>(&local), &length) == 0 && local.sin_addr.s_addr != htonl(INADDR_ANY)) {
    char text[INET_ADDRSTRLEN] = {};
    if (inet_ntop(AF_INET, &local.sin_addr, text, sizeof text) && std::strncmp(text, "127.", 4)) out = text;
  }
  close(fd);
  return out;
}

// 32 random bytes as 64 hex digits: the server answers anyone on the network, and the page is
// only as private as its token.
bool new_token(std::string& out) {
  unsigned char bytes[32];
#ifdef __APPLE__
  arc4random_buf(bytes, sizeof bytes);
#else
  if (RAND_bytes(bytes, sizeof bytes) != 1) return false;
#endif
  static const char digits[] = "0123456789abcdef";
  out.clear();
  for (unsigned char byte : bytes) { out.push_back(digits[byte >> 4]); out.push_back(digits[byte & 15]); }
  return true;
}
} // namespace

bool start(std::string& url, std::string& token, std::string& error) {
  std::lock_guard lock(mutex);
  if (listener >= 0) {
    url = served_url;
    token = served_token;
    return true;
  }
  if (!new_token(served_token)) { error = "no random bytes for the page's token"; return false; }
  if (!listen_on(error)) return false;
  const std::string lan = lan_address();
  served_url = lan.empty() ? std::string() : "http://" + lan + ":" + std::to_string(port) + "/" + served_token + "/";
  state = "{}";
  events.clear();
  opened = false;
  last_asked = Clock::now();
  url = served_url;
  token = served_token;
  log(served_url.empty() ? "no network address; the page is on 127.0.0.1 only"
                         : "the phone's page at " + served_url);
  return true;
}

void publish(const std::string& body) {
  if (body.size() > kMaxState) {
    log("state of " + std::to_string(body.size()) + " bytes is over the " + std::to_string(kMaxState) + " byte limit; not published");
    return;
  }
  std::lock_guard lock(mutex);
  state = body;
}

std::vector<std::string> poll() {
  std::lock_guard lock(mutex);
  // A page that left without its bye is noticed here: it asks for state every two seconds,
  // so this long without a request means the phone is gone.
  if (opened && Clock::now() - last_asked > kGoneAfter) {
    opened = false;
    push_event("{\"type\":\"close\"}");
  }
  std::vector<std::string> out(events.begin(), events.end());
  events.clear();
  return out;
}

void stop() {
  {
    std::lock_guard lock(mutex);
    if (listener < 0) return;
    stopping = true;
    for (auto& connection : connections) if (!connection->done) shutdown(connection->fd, SHUT_RDWR);
  }
  acceptor.join();
  std::lock_guard lock(mutex);
  for (auto& connection : connections) connection->thread.join();
  connections.clear();
  close(listener);
  listener = -1;
  port = 0;
  served_token.clear();
  served_url.clear();
  state = "{}";
  events.clear();
  opened = false;
  log("stopped");
}
} // namespace remote
