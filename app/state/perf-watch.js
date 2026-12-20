// The store's own stall alarm (2026-12-20): "the store hangs and the music stops" left nothing in
// the log to say what held the interface. This watch fires once a second and measures how late its
// own timer came -- the one number that tells a thread starved of CPU from one waiting on the
// network, whose timers all fire on time. When the interface thread is held past a blink, the log
// names the moment and for how long: the anchor every other log line is read against.

  var TICK_MS = 1e3;
  // Longer than a blink and the player feels the store stutter; a hand on the pad that gets no
  // answer is a hold of seconds, which this never misses.
  var HELD_MS = 500;

  var watching = false;
  function watchPerf({ now = Date.now, every = setInterval, log = (message) => console.log(message) } = {}) {
    if (watching) return () => {};
    watching = true;
    let expected = now() + TICK_MS;
    const timer = every(() => {
      const at = now();
      const held = at - expected;
      if (held > HELD_MS) log(`[perf] the interface thread was held ${held} ms`);
      expected = at + TICK_MS;
    }, TICK_MS);
    return () => {
      watching = false;
      clearInterval(timer);
    };
  }

export { watchPerf };
