// The console is the only place Padrino Store can print to on the PS5, so every line it prints has
// to earn the space: a failure, a refusal and the trail of a download stay where they are, and the
// lines that only repeat a number the screen already shows (a boot counter, "deleted", a speed
// re-printed every 30 s) come through here instead. They print only while the app data carries
// `padrino.debug = "1"`, which is how the same lines come back for one session of looking for
// something without every player paying for them.
export function debug(message) {
  let on = false;
  try {
    on = globalThis.localStorage?.getItem("padrino.debug") === "1";
  } catch {
    on = false;
  }
  // Where the app data is not there to hold the flag (the preview's devtools, a host that can set a
  // global), the same switch reads from the global: `__padrinoDebug = "1"` brings the lines back for
  // one session of looking for something without every player paying for them.
  if (!on) on = globalThis.__padrinoDebug === "1";
  if (on) console.log(message);
}
