// A request that never answers holds the app offline with nothing to show for it. bounded() wraps
// one with a deadline: reaching it aborts the request, so no socket is left behind, and the
// caller's own cancellation is forwarded to the same signal. The handle is cancelled when the
// request settles either way, so a fast answer never leaves a timer holding the process open.
function bounded(ms, outer) {
  const listeners = new Set();
  const signal = {
    aborted: false,
    addEventListener: (_type, fn) => listeners.add(fn),
    removeEventListener: (_type, fn) => listeners.delete(fn)
  };
  const abort = () => {
    if (signal.aborted) return;
    signal.aborted = true;
    for (const fn of listeners) fn();
    listeners.clear();
  };
  const wait = setTimeout(abort, ms);
  outer?.addEventListener?.("abort", abort);
  return {
    signal,
    cancelled: () => Boolean(outer && outer.aborted),
    cancel: () => {
      clearTimeout(wait);
      outer?.removeEventListener?.("abort", abort);
    }
  };
}

export { bounded };
