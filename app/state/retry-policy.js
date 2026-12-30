// What a source's temporary refusals mean, for the two sources configured here. A source without an
// entry, or a status its entry leaves out, gets no decision (null): the resolver, the queue and the
// engine go on with the rules they already have.
//
// `wait`: the block is on this client, so no link gets past it; the source is left alone for as long
// as it asked, or `fallback` seconds when it did not say. The wait lives on the queue's clock
// (download-queue.js), so the job stays in line and asks again by itself when it runs out.

const POLICIES = {
  // Its gateways answer every range with 429 and Retry-After 600 once a download passes 2-3 GB, and
  // no link gets past that (measured 2026-12): the source is left alone for the time it names.
  filekeeper: {
    statuses: { 429: { action: "wait", fallback: 600 } },
    // Waits in a row that may bring less than `progressBytes` before the download fails.
    maxWaits: 6,
    progressBytes: 32 * 1024 * 1024,
  },
  // One download start every two minutes for each connection; its answer names the seconds left.
  rootz: {
    statuses: { 429: { action: "wait", fallback: 120 } },
    maxWaits: 6,
    progressBytes: 32 * 1024 * 1024,
  },
};

// A wait of a minute or less is short enough to keep as the host said it. A longer one gets the
// margin that covers the round trip of its own answer (asking again right on the second may be
// refused once more), and no wait is stretched past an hour.
var SHORT_WAIT = 60;
var LONGEST_WAIT = 3600;
var MARGIN = 5;

// The source has to be left alone for `seconds`: the queue holds the download in line and asks
// again by itself when the clock runs out. Past the policy's maxWaits the source fails as any
// other does, and the player picks another one.
class SourceCooldown extends Error {
  constructor({ status, seconds, kind }) {
    super(`Provider HTTP ${status}: its server is busy.`);
    this.name = "SourceCooldown";
    this.status = status;
    this.seconds = seconds;
    this.kind = kind;
  }
}

// The policy that covers a source, by the name its releases carry.
const policyFor = (kind) => (kind && Object.hasOwn(POLICIES, kind) ? POLICIES[kind] : null);

// The policy that covers a host, by the domains the catalog lists it under.
const HOST_KINDS = [
  ["filekeeper.net", "filekeeper"],
  ["rootz.so", "rootz"],
];
function kindForHost(host) {
  const name = String(host || "").toLowerCase().replace(/^www\./, "");
  const hit = HOST_KINDS.find(([domain]) => name === domain || name.endsWith(`.${domain}`));
  return hit ? hit[1] : null;
}

// `waits`: how many waits in a row this job has already had for this source, so a source that keeps
// refusing fails instead of waiting for ever.
function decideRetry(policy, { status, retryAfter = 0, waits = 0 }) {
  const rule = policy?.statuses[status];
  if (!rule) return null;
  if (rule.action !== "wait") return { action: rule.action, seconds: 0 };
  const asked = retryAfter > 0 ? retryAfter : rule.fallback;
  const seconds = asked > SHORT_WAIT ? Math.min(LONGEST_WAIT, asked) + MARGIN : asked;
  return { action: waits >= policy.maxWaits ? "fail" : "wait", seconds };
}

// The cooldown this answer asks of a source with a policy of its own, or null when the source has
// no entry or its entry leaves the status out (the caller goes on with its own rules).
function cooldownFor(kind, status, headers) {
  const policy = policyFor(kind);
  if (!policy) return null;
  const rule = decideRetry(policy, { status, retryAfter: Number(headers?.["retry-after"]) || 0 });
  if (rule?.action !== "wait") return null;
  return new SourceCooldown({ status, seconds: rule.seconds, kind });
}

export { LONGEST_WAIT, MARGIN, POLICIES, SHORT_WAIT, SourceCooldown, cooldownFor, decideRetry, kindForHost, policyFor };
