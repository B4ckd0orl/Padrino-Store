import assert from 'node:assert/strict';
import test from 'node:test';

import { MARGIN, SourceCooldown, cooldownFor, decideRetry, kindForHost, policyFor } from './retry-policy.js';

// A source without a policy, or a status its policy leaves out, gets no decision: the resolver and
// the queue go on with the rules they already have (a browser check, a busy wait, a dead link).
test('a source or a status with no entry gets no decision', () => {
  assert.equal(policyFor('datanodes'), null);
  assert.equal(policyFor('vikingfile'), null);
  assert.equal(policyFor(null), null);
  assert.equal(decideRetry(policyFor('rootz'), { status: 503 }), null);
  assert.equal(decideRetry(policyFor('rootz'), { status: 404 }), null);
  assert.equal(decideRetry(null, { status: 429 }), null);
  assert.equal(cooldownFor('datanodes', 429, {}), null);
  assert.equal(cooldownFor('rootz', 404, {}), null);
});

// The wait is the seconds the host asked for. Only a long one gets the margin that covers the round
// trip of its own answer, and no wait is stretched past an hour.
test('the wait is the seconds the host asked for, with the margin only on a long one', () => {
  assert.equal(decideRetry(policyFor('rootz'), { status: 429, retryAfter: 30 }).seconds, 30);
  assert.equal(decideRetry(policyFor('rootz'), { status: 429, retryAfter: 120 }).seconds, 125);
  assert.equal(decideRetry(policyFor('rootz'), { status: 429 }).seconds, 125, 'the fallback when it named none');
  assert.equal(decideRetry(policyFor('filekeeper'), { status: 429 }).seconds, 605);
  assert.equal(decideRetry(policyFor('filekeeper'), { status: 429, retryAfter: 600 }).seconds, 605);
  assert.equal(decideRetry(policyFor('filekeeper'), { status: 429, retryAfter: 99999 }).seconds, 3600 + MARGIN);
});

// Waits in a row that bring nothing (the policy's progressBytes) are counted; past maxWaits the
// decision is to fail, so a source that keeps refusing stops the waiting.
test("past the policy's maxWaits the decision is to fail, not to wait", () => {
  assert.equal(decideRetry(policyFor('rootz'), { status: 429, waits: 5 }).action, 'wait');
  assert.equal(decideRetry(policyFor('rootz'), { status: 429, waits: 6 }).action, 'fail');
  assert.equal(decideRetry(policyFor('filekeeper'), { status: 429, waits: 6 }).action, 'fail');
});

// The cooldown carries everything the queue needs to hold the job in line (download-queue.js).
test('the cooldown carries what the queue needs to hold the job', () => {
  const cooling = cooldownFor('rootz', 429, {});
  assert.ok(cooling instanceof SourceCooldown, 'the queue matches on the class itself');
  assert.equal(cooling.name, 'SourceCooldown');
  assert.equal(cooling.kind, 'rootz');
  assert.equal(cooling.seconds, 125);
  assert.equal(cooling.status, 429);
  assert.match(cooling.message, /HTTP 429/, "the source's own words stay in the message");
  assert.ok(cooldownFor('filekeeper', 429, { 'retry-after': '600' }) instanceof SourceCooldown);
});

// A policy covers a host by the domains the catalog lists it under, and nothing else: the CDN a
// resolved link points at has no policy of its own.
test('a policy covers its host by the domains the catalog lists', () => {
  assert.equal(kindForHost('rootz.so'), 'rootz');
  assert.equal(kindForHost('www.rootz.so'), 'rootz');
  assert.equal(kindForHost('filekeeper.net'), 'filekeeper');
  assert.equal(kindForHost('www.filekeeper.net'), 'filekeeper');
  assert.equal(kindForHost('cdn-files.alcyone.so'), null);
  assert.equal(kindForHost('datanodes.to'), null);
  assert.equal(kindForHost(''), null);
  assert.equal(kindForHost(null), null);
});
