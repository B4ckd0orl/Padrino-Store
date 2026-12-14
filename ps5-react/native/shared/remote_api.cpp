// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
#include "host_api.hpp"
#include "remote.hpp"
#include <string>

namespace {
JSValue start(JSContext* ctx, JSValueConst, int, JSValueConst*) {
  std::string url, token, error;
  if (!remote::start(url, token, error)) return JS_ThrowPlainError(ctx, "remote.start: %s", error.c_str());
  JSValue out = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, out, "url", JS_NewString(ctx, url.c_str()));
  JS_SetPropertyStr(ctx, out, "token", JS_NewString(ctx, token.c_str()));
  return out;
}

JSValue publish(JSContext* ctx, JSValueConst, int argc, JSValueConst* argv) {
  if (!argc || !JS_IsString(argv[0])) return JS_ThrowTypeError(ctx, "remote.publish: expected a JSON string");
  std::size_t size = 0;
  const char* text = JS_ToCStringLen(ctx, &size, argv[0]);
  if (!text) return JS_EXCEPTION;
  const std::string body(text, size);
  JS_FreeCString(ctx, text);
  remote::publish(body);
  return JS_UNDEFINED;
}

JSValue poll(JSContext* ctx, JSValueConst, int, JSValueConst*) {
  JSValue out = JS_NewArray(ctx);
  std::uint32_t at = 0;
  for (const std::string& event : remote::poll())
    JS_SetPropertyUint32(ctx, out, at++, JS_NewStringLen(ctx, event.data(), event.size()));
  return out;
}

JSValue stop(JSContext* ctx, JSValueConst, int, JSValueConst*) {
  remote::stop();
  return JS_UNDEFINED;
}
} // namespace

JSValue ps5_react_remote_api(JSContext* ctx) {
  JSValue api = JS_NewObject(ctx);
  JS_SetPropertyStr(ctx, api, "start", JS_NewCFunction(ctx, start, "start", 0));
  JS_SetPropertyStr(ctx, api, "publish", JS_NewCFunction(ctx, publish, "publish", 1));
  JS_SetPropertyStr(ctx, api, "poll", JS_NewCFunction(ctx, poll, "poll", 0));
  JS_SetPropertyStr(ctx, api, "stop", JS_NewCFunction(ctx, stop, "stop", 0));
  return api;
}
