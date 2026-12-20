// The download services that prepare a gated link on their own servers (state/link-resolvers.js):
// with one set up the queue takes its direct URL and no page ever opens; with none, `unrestricted`
// says null and the browser capture runs as it always did. A refused token never costs the
// download its fallback -- it names the service and the way back, and the caller logs it.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const {SERVICES, unrestricted} = await import('./link-resolvers.js');

const source = {
  url: 'https://vikingfile.com/f/JbQIQC9EMm',
  browserUrl: 'https://vikingfile.com/f/JbQIQC9EMm',
};

function httpWith(routes) {
  const asked = [];
  return {
    asked,
    async request(url, options = {}) {
      asked.push({url, options});
      for (const [match, answer] of routes) {
        if (match.test(url))
          return {status: 200, ok: true, url, headers: {}, text: async () => JSON.stringify(answer)};
      }
      throw new Error('unexpected request: ' + url);
    },
  };
}

test('no service set up says nothing and the capture runs', async () => {
  const http = httpWith([]);
  assert.equal(await unrestricted(source, {}, {http}), null);
  assert.equal(await unrestricted(source, {service: 'realdebrid', token: ' '}, {http}), null);
  assert.equal(await unrestricted(source, {service: 'not-a-service', token: 'tok'}, {http}), null);
  assert.equal(http.asked.length, 0, 'nothing is sent when the player set nothing up');
});

test('Real-Debrid unrestricts the link in one call', async () => {
  const http = httpWith([[/unrestrict\/link/, {
    download: 'https://download.real-debrid.com/d/ABC/file.pkg', filename: 'file.pkg', filesize: 42,
  }]]);
  const prepared = await unrestricted(source, {service: 'realdebrid', token: 'tok'}, {http});
  assert.deepEqual(prepared, {
    url: 'https://download.real-debrid.com/d/ABC/file.pkg', filename: 'file.pkg', sizeBytes: 42,
  });
  assert.equal(http.asked[0].options.method, 'POST');
  assert.match(http.asked[0].options.body, /link=/);
  assert.equal(http.asked[0].options.headers.Authorization, 'Bearer tok');
});

test('Premiumize keeps the largest file it holds', async () => {
  const http = httpWith([[/directdl/, {status: 'success', content: [
    {name: 'game.nfo', size: 10, link: 'https://files.example/nfo'},
    {name: 'game.pkg', size: 99, link: 'https://files.example/pkg'},
  ]}]]);
  const prepared = await unrestricted(source, {service: 'premiumize', token: 'tok'}, {http});
  assert.equal(prepared.url, 'https://files.example/pkg');
  assert.equal(prepared.filename, 'game.pkg');
  assert.equal(prepared.sizeBytes, 99);
});

test('TorBox waits for its own flag and then hands out the link', async () => {
  let calls = 0;
  const http = {
    async request(url) {
      calls++;
      if (/createwebdownload/.test(url))
        return {status: 200, ok: true, text: async () => JSON.stringify({success: true, data: {web_id: 7}})};
      if (/mylist/.test(url))
        return {status: 200, ok: true, text: async () => JSON.stringify({success: true,
          data: [{id: 7, file_id: 3, download_state: calls > 2 ? 'completed' : 'downloading'}]})};
      if (/requestdl/.test(url))
        return {status: 200, ok: true, text: async () => JSON.stringify({success: true,
          data: {download: 'https://cdn.torbox.example/file.pkg', filename: 'file.pkg'}})};
      throw new Error('unexpected request: ' + url);
    },
  };
  const prepared = await unrestricted(source, {service: 'torbox', token: 'tok'}, {http, wait: async () => {}});
  assert.equal(prepared.url, 'https://cdn.torbox.example/file.pkg');
  assert.ok(calls >= 4, 'create, a poll or two, then the download address');
});

test('a refused token names the service and the way back', async () => {
  const refused = httpWith([[/unrestrict\/link/, {error: 'bad_token', error_code: 8}]]);
  await assert.rejects(() => unrestricted(source, {service: 'realdebrid', token: 'bad'}, {http: refused}),
    /rejected the token/);
  const locked = httpWith([[/directdl/, {status: 'error', message: 'authentication failed'}]]);
  await assert.rejects(() => unrestricted(source, {service: 'premiumize', token: 'bad'}, {http: locked}),
    /rejected the API key/);
});

test('the service list is the three the plan names', () => {
  assert.deepEqual([...SERVICES].sort(), ['premiumize', 'realdebrid', 'torbox']);
});
