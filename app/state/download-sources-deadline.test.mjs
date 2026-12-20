// The store's rule since 2026-12-18: a host that answers nothing must not hold a download still.
// The resolution had no deadline at all -- one hung read left the job on "loading the link" for
// good, with no error anywhere ("it does not grab the URL", 2026-12-20). A read that runs out goes
// to the browser like a refused one, so the player always has a way on.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {BrowserRequired, createSourceResolver} = await import('./download-sources.js');
const {withDeadline} = await import('./deadline.js');

const hung = {request: () => new Promise(() => {})};
const release = {
  url: 'https://vikingfile.com/f/JbQIQC9EMm',
  browserUrl: 'https://vikingfile.com/f/JbQIQC9EMm',
  requiresBrowser: true,
};

test('a host that answers nothing goes to the browser instead of loading for good', async () => {
  const resolver = createSourceResolver({http: hung, readMs: 40});
  await assert.rejects(() => resolver.resolve(release, {signal: {addEventListener() {}, removeEventListener() {}}}),
    (error) => error instanceof BrowserRequired);
});

test('a deadline that runs out is marked as the network\'s silence', async () => {
  await assert.rejects(() => withDeadline(new Promise(() => {}), 20, 'too slow'),
    (error) => error.timeout === true && /too slow/.test(error.message));
  // A host's own answer is never marked: only the wait that ran out is.
  await assert.rejects(() => withDeadline(Promise.reject(new Error('HTTP 500')), 1000),
    (error) => !error.timeout && /HTTP 500/.test(error.message));
});
