// A screen that throws while React draws it must not take the console down with it. Without a
// boundary the exception rides the frame callback out to the host (native/shared/host_api.cpp
// ps5_react_frame), which closes the loop and quits the app: the shutdown every crash report of
// v1.90 describes, ending in "frame callback exception" with the message itself dropped by the
// host. React catches the error before it escapes when a boundary stands above the screen, so
// this component keeps the tree alive — silently, because the player asked for the app to keep
// working, not for a screen offering to retry (2026-12-31).
//
// What failed goes to app.log with the first frames of the component stack: the host discards
// the exception it rethrows, so that console.error line is the only trace of the cause. Then the
// screen is rebuilt once, on the spot — a failure that was about a temporary state (a link that
// vanished mid-render, an image that went away) disappears and the player sees nothing. If it
// fails again immediately the boundary stops and renders nothing: the app stays alive around the
// hole, and the screen is made afresh when the player navigates (index.jsx keys the wrapper, so
// every screen change mounts a new boundary). Two attempts per screen, never a synchronous loop:
// the second failure lands here and stays.
//
// index.jsx mounts one around every screen and one around the store under LocaleProvider.

import { Component } from 'react';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    // Attempts are never reset: a screen that failed twice stays a hole until the player moves,
    // and a moving screen gets a fresh boundary anyway.
    this.attempts = 0;
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // app.log is the only place this lands: the host frees the frame callback's exception without
    // printing it (host_api.cpp), so without this line the shutdown has no named cause.
    const stack = String(info?.componentStack ?? "").trim().split("\n").slice(0, 4).map((line) => line.trim()).filter(Boolean).join(" <- ");
    console.error(`[crash] ${this.props.name ?? "screen"}: ${error?.message ?? error}${stack ? ` | ${stack}` : ""}`);
    // One rebuild, on the spot. The second failure does not retry: React would render, fail and
    // re-enter here forever inside one frame, which is worse than the hole it started from.
    if (this.attempts < 1) {
      this.attempts += 1;
      this.setState({ error: null });
    }
  }

  render() {
    return this.state.error ? null : this.props.children;
  }
}

export { ErrorBoundary };
