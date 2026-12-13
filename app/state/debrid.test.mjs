import assert from 'node:assert/strict';
import test from 'node:test';

import { DebridError, PROVIDERS, createDebridResolver, noteKind, providerInfo } from './debrid.js';
import { createSourceResolver } from './download-sources.js';

// An HTTP stub: `routes` maps a URL prefix (method and URL) to an answer or a function of the
// request; every call is kept so a test can read what the service was sent, and what it was not.
function fakeHttp(routes) {
  const calls = [];
  return {
    calls,
    async request(url, options = {}) {
      const method = options.method || 'GET';
      calls.push({ method, url, options });
      const key = Object.keys(routes).find((route) => `${method} ${url}`.startsWith(route));
      if (!key) throw new Error(`unexpected request ${method} ${url}`);
      const answer = typeof routes[key] === 'function' ? await routes[key]({ method, url, options }) : routes[key];
      const { status = 200, body = null, headers = {}, text = null, url: finalUrl } = answer;
      return {
        status,
        ok: status >= 200 && status < 300,
        url: finalUrl || url,
        headers: Object.freeze({ ...headers }),
        json: async () => {
          if (body === null) throw new Error('no JSON');
          return body;
        },
        text: async () => text ?? (body === null ? '' : JSON.stringify(body)),
      };
    },
  };
}
const noPause = async () => {};
const quiet = () => {};
const settingsOf = (provider, key) => () => ({ provider, key });
const head = (bytes, extra = {}) => ({ status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes) }, ...extra });

test('every provider is described for the settings screen', () => {
  for (const id of Object.keys(PROVIDERS)) {
    const info = providerInfo(id);
    assert.equal(info.id, id);
    assert.ok(info.name && info.site && info.domains.length, id);
  }
  assert.equal(providerInfo('nope'), null);
});

test('without a service set, nothing is asked and nothing is wanted', async () => {
  const http = fakeHttp({});
  const debrid = createDebridResolver({ http, settings: () => ({ provider: null, key: '' }), pause: noPause, log: quiet });
  assert.equal(debrid.wants('https://1fichier.com/?abc'), false);
  assert.equal(await debrid.resolve('https://1fichier.com/?abc'), null);
  assert.deepEqual(http.calls, []);
  await assert.rejects(debrid.check(), DebridError);
});

test('a key without a provider, or a provider without a key, is off', async () => {
  const http = fakeHttp({});
  for (const settings of [settingsOf('torbox', ''), settingsOf(null, 'abc'), settingsOf('unknown', 'abc')]) {
    const debrid = createDebridResolver({ http, settings, pause: noPause, log: quiet });
    assert.equal(debrid.wants('https://vikingfile.com/f/x'), false);
    assert.equal(await debrid.resolve('https://vikingfile.com/f/x'), null);
  }
  assert.deepEqual(http.calls, []);
});

test('Real-Debrid: a supported host is unrestricted with the bearer key, the key never in a log', async () => {
  const logged = [];
  const http = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['1fichier.com', 'mediafire.com'] },
    'POST https://api.real-debrid.com/rest/1.0/unrestrict/link': ({ options }) => {
      assert.equal(options.headers.Authorization, 'Bearer RDKEY123');
      assert.equal(options.headers['Content-Type'], 'application/x-www-form-urlencoded');
      assert.equal(options.body, `link=${encodeURIComponent('https://1fichier.com/?abc&af=1')}`);
      return { body: { download: 'https://dl.real-debrid.com/d/XYZ/Game.pkg', filename: 'Game.pkg', filesize: 123456 } };
    },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('realdebrid', 'RDKEY123'), pause: noPause, log: (line) => logged.push(line) });
  const found = await debrid.resolve('https://1fichier.com/?abc&af=1');
  assert.deepEqual(found, { url: 'https://dl.real-debrid.com/d/XYZ/Game.pkg', filename: 'Game.pkg', expectedBytes: 123456, provider: 'Real-Debrid' });
  assert.ok(logged.length >= 2);
  assert.ok(logged.every((line) => !line.includes('RDKEY123')), 'the key stays out of the log');
});

test('Real-Debrid: a refusal is logged and answers null, so the download falls back', async () => {
  const logged = [];
  const http = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['1fichier.com'] },
    'POST https://api.real-debrid.com/rest/1.0/unrestrict/link': { status: 403, body: { error: 'hoster_not_free', error_code: 20 } },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('realdebrid', 'k'), pause: noPause, log: (line) => logged.push(line) });
  assert.deepEqual(await debrid.resolve('https://1fichier.com/?abc'), { refused: { kind: 'key', provider: 'Real-Debrid', reason: 'this host needs a premium account' } });
  assert.match(logged.at(-1), /premium account.*hoster's own link/);
});

test('a host the service does not list is never sent to it', async () => {
  const http = fakeHttp({ 'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['1fichier.com'] } });
  const debrid = createDebridResolver({ http, settings: settingsOf('realdebrid', 'k'), pause: noPause, log: quiet });
  assert.equal(await debrid.resolve('https://filekeeper.net/abcdefghijkl'), null);
  assert.equal(http.calls.filter((call) => call.url.includes('unrestrict')).length, 0);
});

test('the built-in host list stands until the live one arrives, and when it cannot be read', async () => {
  let release;
  const http = fakeHttp({
    'GET https://api.torbox.app/v1/api/webdl/hosters': () => new Promise((resolve) => { release = resolve; }),
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet });
  assert.equal(debrid.wants('https://vikingfile.com/f/abc'), 'TorBox', 'the built-in list knows VikingFile, and the row learns who is asked');
  assert.equal(debrid.wants('https://filekeeper.net/abc'), false);
  assert.equal(debrid.wants('https://github.com/x/y/releases/download/v1/a.zip'), false, 'GitHub is fast already');
  assert.equal(http.calls.length, 1, 'the live list is asked for once');
  release({ body: { success: true, data: [{ name: 'FileKeeper', domains: ['filekeeper.net'] }] } });
  assert.deepEqual((await debrid.hosts()).includes('filekeeper.net'), true);
  assert.equal(debrid.wants('https://filekeeper.net/abc'), 'TorBox', 'the live list adds hosts');
  assert.equal(http.calls.length, 1, 'kept for the session');

  const failing = fakeHttp({ 'GET https://api.torbox.app/v1/api/webdl/hosters': { status: 500 } });
  const fallback = createDebridResolver({ http: failing, settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet });
  assert.ok((await fallback.hosts()).includes('vikingfile.com'));
});

test('AllDebrid: a delayed link is polled until it is ready', async () => {
  let polls = 0;
  const http = fakeHttp({
    'GET https://api.alldebrid.com/v4/hosts/domains': { body: { status: 'success', data: { hosts: ['mediafire.com'] } } },
    'POST https://api.alldebrid.com/v4/link/unlock': ({ options }) => {
      assert.equal(options.headers.Authorization, 'Bearer ADKEY');
      return { body: { status: 'success', data: { link: '', filename: 'Game.rar', filesize: 999, delayed: 4242 } } };
    },
    'POST https://api.alldebrid.com/v4/link/delayed': ({ options }) => {
      assert.equal(options.body, 'id=4242');
      polls++;
      return polls < 3 ? { body: { status: 'success', data: { status: 1, time_left: 10 } } } : { body: { status: 'success', data: { status: 2, time_left: 0, link: 'https://x.debrid.it/dl/abc/Game.rar' } } };
    },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('alldebrid', 'ADKEY'), pause: noPause, log: quiet });
  const found = await debrid.resolve('https://www.mediafire.com/file/abc/Game.rar/file');
  assert.equal(found.url, 'https://x.debrid.it/dl/abc/Game.rar');
  assert.equal(found.expectedBytes, 999);
  assert.equal(polls, 3);
});

test('AllDebrid: an error envelope with HTTP 200 is a refusal', async () => {
  const http = fakeHttp({
    'GET https://api.alldebrid.com/v4/hosts/domains': { body: { status: 'success', data: { hosts: ['mediafire.com'] } } },
    'POST https://api.alldebrid.com/v4/link/unlock': { body: { status: 'error', error: { code: 'AUTH_BAD_APIKEY', message: 'The auth apikey is invalid' } } },
    'GET https://api.alldebrid.com/v4/user': { body: { status: 'error', error: { code: 'AUTH_BAD_APIKEY', message: 'The auth apikey is invalid' } } },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('alldebrid', 'bad'), pause: noPause, log: quiet });
  assert.deepEqual(await debrid.resolve('https://www.mediafire.com/file/abc/Game.rar/file'), { refused: { kind: 'key', provider: 'AllDebrid', reason: 'The auth apikey is invalid' } });
  await assert.rejects(debrid.check(), /AllDebrid: The auth apikey is invalid/);
});

function torboxHttp({ readyAfter = 0, created = { webdownload_id: 77, hash: 'h' }, createStatus = 200, createBody = null } = {}) {
  let polls = 0;
  const http = fakeHttp({
    'GET https://api.torbox.app/v1/api/webdl/hosters': { body: { success: true, data: [{ name: 'VikingFile', domains: ['vikingfile.com'], status: true, per_link_size_limit: 107374182400 }, { name: 'AkiraBox', domains: ['akirabox.com'], status: true, per_link_size_limit: 21474836480 }, { name: 'Rapidgator', domains: ['rapidgator.net'], status: false, per_link_size_limit: 0 }] } },
    'POST https://api.torbox.app/v1/api/webdl/createwebdownload': ({ options }) => {
      assert.equal(options.headers.Authorization, 'Bearer TBKEY');
      assert.equal(options.headers['Content-Type'], 'application/x-www-form-urlencoded');
      assert.equal(options.body, `link=${encodeURIComponent('https://vikingfile.com/f/abc')}`);
      return createBody ? { status: createStatus, body: createBody } : { body: { success: true, error: null, detail: 'started', data: created } };
    },
    'GET https://api.torbox.app/v1/api/webdl/mylist?id=77': () => {
      polls++;
      const ready = polls > readyAfter;
      return { body: { success: true, data: { id: 77, download_state: ready ? 'completed' : 'downloading', download_present: ready, download_finished: ready, files: ready ? [{ id: 1, name: 'folder/notes.txt', size: 10 }, { id: 2, name: 'folder/Game.pkg', size: 5000 }] : [] } } };
    },
    'GET https://api.torbox.app/v1/api/webdl/mylist?bypass_cache=true&files=false': { body: { success: true, data: [{ id: 77, original_url: 'https://vikingfile.com/f/abc' }] } },
    'GET https://api.torbox.app/v1/api/webdl/requestdl?token=TBKEY&web_id=77&file_id=2&zip_link=false': { body: { success: true, data: 'https://store-001.torbox.app/dl/Game.pkg?sig=1' } },
  });
  return { http, polls: () => polls };
}

test('TorBox: create, wait for the file, then take the biggest file\'s link; the link\'s #fragment stays home', async () => {
  const { http, polls } = torboxHttp({ readyAfter: 2 });
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'TBKEY'), pause: noPause, log: quiet });
  const found = await debrid.resolve('https://vikingfile.com/f/abc#Game%20Name.pkg');
  assert.deepEqual(found, { url: 'https://store-001.torbox.app/dl/Game.pkg?sig=1', filename: 'Game.pkg', expectedBytes: 5000, provider: 'TorBox' });
  assert.equal(polls(), 3);
});

test('TorBox: a file still being fetched past the wait falls back, and the link already queued is found again', async () => {
  let clock = 0;
  const now = () => clock;
  const pause = async (ms) => { clock += ms; };
  const { http } = torboxHttp({ readyAfter: 1000 });
  const logged = [];
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'TBKEY'), pause, now, log: (line) => logged.push(line), waitMs: 10000 });
  assert.deepEqual(await debrid.resolve('https://vikingfile.com/f/abc'), { refused: { kind: 'fetching', provider: 'TorBox', reason: 'TorBox is still fetching the file; it will be ready for a later try' } });
  assert.match(logged.at(-1), /still fetching.*may work later/);

  const again = torboxHttp({ readyAfter: 0, createStatus: 400, createBody: { success: false, error: 'DIFF_ISSUE', detail: 'Download already queued.', data: null } });
  const second = createDebridResolver({ http: again.http, settings: settingsOf('torbox', 'TBKEY'), pause: noPause, log: quiet });
  const found = await second.resolve('https://vikingfile.com/f/abc');
  assert.equal(found?.url, 'https://store-001.torbox.app/dl/Game.pkg?sig=1');
});

test('TorBox: a plan refusal is a refusal, not a wait', async () => {
  const { http, polls } = torboxHttp({ createStatus: 403, createBody: { success: false, error: 'PLAN_RESTRICTED_FEATURE', detail: 'Upgrade.', data: null } });
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'TBKEY'), pause: noPause, log: quiet });
  assert.equal((await debrid.resolve('https://vikingfile.com/f/abc')).refused.kind, 'key', 'a plan refusal points at the account');
  assert.equal(polls(), 0);
});

test('Premiumize: directdl answers the file\'s link; an error envelope is a refusal', async () => {
  const http = fakeHttp({
    'GET https://www.premiumize.me/api/services/list': { body: { status: 'success', directdl: ['1fichier.com'], aliases: { '1fichier.com': ['1fichier.net'] } } },
    'POST https://www.premiumize.me/api/transfer/directdl': ({ options }) => {
      assert.equal(options.headers.Authorization, 'Bearer PMKEY');
      assert.equal(options.body, `src=${encodeURIComponent('https://1fichier.net/?abc')}`);
      return { body: { status: 'success', content: [{ path: 'Game.rar', size: 42, link: 'https://pm.example/dl/Game.rar' }] } };
    },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('premiumize', 'PMKEY'), pause: noPause, log: quiet });
  const found = await debrid.resolve('https://1fichier.net/?abc');
  assert.deepEqual(found, { url: 'https://pm.example/dl/Game.rar', filename: 'Game.rar', expectedBytes: 42, provider: 'Premiumize' });

  const refusing = fakeHttp({
    'GET https://www.premiumize.me/api/services/list': { body: { status: 'success', directdl: ['1fichier.com'] } },
    'POST https://www.premiumize.me/api/transfer/directdl': { body: { status: 'error', message: 'service down', code: 'service_down' } },
  });
  const other = createDebridResolver({ http: refusing, settings: settingsOf('premiumize', 'PMKEY'), pause: noPause, log: quiet });
  assert.deepEqual(await other.resolve('https://1fichier.com/?abc'), { refused: { kind: 'limit', provider: 'Premiumize', reason: 'service down' } });
});

test('check() names the account, or throws the service\'s refusal', async () => {
  const http = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/user': { body: { username: 'ridwan', type: 'premium', premium: 86400, expiration: '2027-01-01T00:00:00.000Z' } },
    'GET https://api.torbox.app/v1/api/user/me': { body: { success: true, data: { email: 'r@example.com', plan: 2, is_subscribed: true, premium_expires_at: '2027-02-02T00:00:00Z' } } },
    'GET https://api.alldebrid.com/v4/user': { body: { status: 'success', data: { user: { username: 'rid', isPremium: false, premiumUntil: 0 } } } },
    'GET https://www.premiumize.me/api/account/info': { status: 200, body: { status: 'error', message: 'bad key', code: 'authentication_failed' } },
  });
  const rd = await createDebridResolver({ http, settings: settingsOf('realdebrid', 'k'), log: quiet }).check();
  assert.deepEqual(rd, { provider: 'Real-Debrid', user: 'ridwan', premium: true, until: '2027-01-01' });
  const tb = await createDebridResolver({ http, settings: settingsOf('torbox', 'k'), log: quiet }).check();
  assert.deepEqual(tb, { provider: 'TorBox', user: 'r@example.com', premium: true, until: '2027-02-02' });
  const ad = await createDebridResolver({ http, settings: settingsOf('alldebrid', 'k'), log: quiet }).check();
  assert.deepEqual(ad, { provider: 'AllDebrid', user: 'rid', premium: false, until: null });
  // The services' seconds since the epoch become a day without Date's own formatting, which the
  // console's engine lacks: AllDebrid's documented example, and Premiumize's premium_until.
  const dated = fakeHttp({
    'GET https://api.alldebrid.com/v4/user': { body: { status: 'success', data: { user: { username: 'rid', isPremium: true, premiumUntil: '1545757200' } } } },
    'GET https://www.premiumize.me/api/account/info': { body: { status: 'success', customer_id: '42', premium_until: 4102444800 } },
  });
  assert.equal((await createDebridResolver({ http: dated, settings: settingsOf('alldebrid', 'k'), log: quiet }).check()).until, '2018-12-25');
  assert.deepEqual(await createDebridResolver({ http: dated, settings: settingsOf('premiumize', 'k'), log: quiet }).check(), { provider: 'Premiumize', user: '42', premium: true, until: '2100-01-01' });
  await assert.rejects(createDebridResolver({ http, settings: settingsOf('premiumize', 'k'), log: quiet }).check(), /bad key/);
});

test('a cancel while the service is asked is thrown, not swallowed', async () => {
  const signal = { aborted: false, addEventListener() {}, removeEventListener() {} };
  const http = fakeHttp({
    'GET https://api.torbox.app/v1/api/webdl/hosters': { body: { success: true, data: [] } },
    'POST https://api.torbox.app/v1/api/webdl/createwebdownload': () => {
      signal.aborted = true;
      throw new Error('aborted');
    },
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet });
  await assert.rejects(debrid.resolve('https://vikingfile.com/f/abc', { signal }), /Cancelled/);
});

// The source resolver with a debrid service in front of it: what the queue sees.
test('the source resolver takes the debrid link first, checked with HEAD, and falls back to the host otherwise', async () => {
  const http = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['mediafire.com'] },
    'POST https://api.real-debrid.com/rest/1.0/unrestrict/link': { body: { download: 'https://dl.real-debrid.com/d/XYZ/Game.pkg', filename: 'Game.pkg', filesize: 0 } },
    'HEAD https://dl.real-debrid.com/d/XYZ/Game.pkg': head(777),
  });
  const debrid = createDebridResolver({ http, settings: settingsOf('realdebrid', 'k'), pause: noPause, log: quiet });
  const sources = createSourceResolver({ http, debrid });
  const release = { url: 'https://www.mediafire.com/file/abc/Game.pkg/file', requiresBrowser: false };
  assert.equal(sources.wants(release), 'Real-Debrid');
  const resolved = await sources.resolve(release);
  assert.deepEqual(resolved, { url: 'https://dl.real-debrid.com/d/XYZ/Game.pkg', rejectHtml: true, debrid: 'Real-Debrid', expectedBytes: 777 });
  assert.equal(http.calls.filter((call) => call.url.includes('mediafire.com')).length, 0, 'the host page was never fetched');

  // The service refuses: MediaFire's own page is read as before.
  const fallback = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['mediafire.com'] },
    'POST https://api.real-debrid.com/rest/1.0/unrestrict/link': { status: 503, body: { error: 'file_unavailable', error_code: 24 } },
    'GET https://www.mediafire.com/file/abc/Game.pkg/file': { status: 200, headers: { 'content-type': 'text/html' }, text: '<a id="downloadButton" href="https://download1234.mediafire.com/x/Game.pkg">Download</a>' },
    'HEAD https://download1234.mediafire.com/x/Game.pkg': head(888),
  });
  const plain = createSourceResolver({ http: fallback, debrid: createDebridResolver({ http: fallback, settings: settingsOf('realdebrid', 'k'), pause: noPause, log: quiet }) });
  const own = await plain.resolve(release);
  assert.equal(own.url, 'https://download1234.mediafire.com/x/Game.pkg');
  assert.equal(own.debrid, undefined);
  assert.deepEqual(own.debridRefused, { kind: 'refused', provider: 'Real-Debrid', reason: 'the file is unavailable on the host' }, 'the row learns why the host was used');
});

test('a debrid link that answers a web page is not taken', async () => {
  const http = fakeHttp({
    'GET https://api.real-debrid.com/rest/1.0/hosts/domains': { body: ['mediafire.com'] },
    'POST https://api.real-debrid.com/rest/1.0/unrestrict/link': { body: { download: 'https://dl.real-debrid.com/d/XYZ/Game.pkg', filesize: 1 } },
    'HEAD https://dl.real-debrid.com/d/XYZ/Game.pkg': { status: 200, headers: { 'content-type': 'text/html' } },
    'GET https://www.mediafire.com/file/abc/Game.pkg/file': { status: 200, headers: { 'content-type': 'text/html' }, text: '<a id="downloadButton" href="https://download1234.mediafire.com/x/Game.pkg">Download</a>' },
    'HEAD https://download1234.mediafire.com/x/Game.pkg': head(888),
  });
  const sources = createSourceResolver({ http, debrid: createDebridResolver({ http, settings: settingsOf('realdebrid', 'k'), pause: noPause, log: quiet }) });
  const own = await sources.resolve({ url: 'https://www.mediafire.com/file/abc/Game.pkg/file' });
  assert.equal(own.url, 'https://download1234.mediafire.com/x/Game.pkg');
  assert.equal(own.debridRefused.kind, 'refused');
  assert.match(own.debridRefused.reason, /web page/);
});

test('debridOnly answers null when the service does not take the link, so the queue keeps its own path', async () => {
  const http = fakeHttp({
    'GET https://api.torbox.app/v1/api/webdl/hosters': { body: { success: true, data: [] } },
    'POST https://api.torbox.app/v1/api/webdl/createwebdownload': { status: 503, body: { success: false, error: 'LINK_OFFLINE', detail: 'offline', data: null } },
  });
  const sources = createSourceResolver({ http, debrid: createDebridResolver({ http, settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet }) });
  const release = { url: 'https://archive.org/download/item/Game.pkg' };
  assert.equal(sources.wants(release), 'TorBox', 'Archive.org is a host TorBox carries');
  assert.deepEqual(await sources.resolve(release, { debridOnly: true }), { refused: { kind: 'refused', provider: 'TorBox', reason: 'offline' } });
  const silent = createSourceResolver({ http: fakeHttp({}), debrid: createDebridResolver({ http: fakeHttp({}), settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet }) });
  assert.equal(await silent.resolve({ url: 'https://filekeeper.net/abcdefghijkl' }, { debridOnly: true }), null, 'a host the service does not carry: nothing to say');
  const without = createSourceResolver({ http: fakeHttp({}) });
  assert.equal(without.wants(release), false);
  assert.deepEqual(await without.resolve(release), { url: 'https://archive.org/download/item/Game.pkg', rejectHtml: true });
});

test('a browser-only host still waits for the browser when the service says no', async () => {
  const http = fakeHttp({
    'GET https://api.torbox.app/v1/api/webdl/hosters': { body: { success: true, data: [] } },
    'POST https://api.torbox.app/v1/api/webdl/createwebdownload': { status: 400, body: { success: false, error: 'UNSUPPORTED_SITE', detail: 'no', data: null } },
  });
  const sources = createSourceResolver({ http, debrid: createDebridResolver({ http, settings: settingsOf('torbox', 'k'), pause: noPause, log: quiet }) });
  await assert.rejects(sources.resolve({ url: 'https://buzzheavier.com/abc', requiresBrowser: true }), (error) => error.name === 'BrowserRequired' && error.debridRefused.kind === 'unsupported' && error.debridRefused.provider === 'TorBox');
});

test('a refusal is sorted for the row: key, unsupported, limit, fetching or refused', () => {
  assert.equal(noteKind(new DebridError('x', { code: 'BAD_TOKEN' })), 'key');
  assert.equal(noteKind(new DebridError('x', { code: 8 })), 'key');
  assert.equal(noteKind(new DebridError('x', { code: 'UNSUPPORTED_SITE' })), 'unsupported');
  assert.equal(noteKind(new DebridError('x', { code: 16 })), 'unsupported');
  assert.equal(noteKind(new DebridError('x', { code: 'ACTIVE_LIMIT', retryable: true })), 'limit');
  assert.equal(noteKind(new DebridError('x', { code: 'FETCHING', retryable: true })), 'fetching');
  assert.equal(noteKind(new DebridError('x', { code: 'LINK_DOWN' })), 'refused');
});

test('TorBox: a browser-gated host waits the long wait and reports the fetch progress', async () => {
  let clock = 0;
  const now = () => clock;
  const pause = async (ms) => { clock += ms; };
  const { http, polls } = torboxHttp({ readyAfter: 50 });
  const seen = [];
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'TBKEY'), pause, now, log: quiet, waitMs: 10000, patientMs: 600000 });
  const found = await debrid.resolve('https://vikingfile.com/f/abc', { patient: true, onProgress: (p) => seen.push(p) });
  assert.equal(found.url, 'https://store-001.torbox.app/dl/Game.pkg?sig=1', 'the long wait outlasts 50 polls of 3 s');
  assert.equal(polls(), 51);
  assert.equal(seen.length, 50, 'every poll before the file was present reported progress');
  assert.deepEqual(seen[0], { progress: 0, eta: null, state: 'downloading' });

  // The same file, impatient: the short wait gives up.
  const short = torboxHttp({ readyAfter: 50 });
  clock = 0;
  const other = createDebridResolver({ http: short.http, settings: settingsOf('torbox', 'TBKEY'), pause, now, log: quiet, waitMs: 10000, patientMs: 600000 });
  assert.equal((await other.resolve('https://vikingfile.com/f/abc')).refused.kind, 'fetching');
});

test('the source resolver is patient with the browser-gated hosts only', async () => {
  const asked = [];
  const debrid = { wants: () => 'TorBox', resolve: async (url, options) => { asked.push({ url, patient: options.patient }); return { refused: { kind: 'refused', provider: 'TorBox', reason: 'no' } }; } };
  const sources = createSourceResolver({ http: fakeHttp({}), debrid });
  await assert.rejects(sources.resolve({ url: 'https://akirabox.com/abc/file', requiresBrowser: true }), (error) => error.name === 'BrowserRequired');
  await assert.rejects(sources.resolve({ url: 'https://datanodes.to/abc' }), (error) => error.name === 'BrowserRequired');
  assert.deepEqual(await sources.resolve({ url: 'https://archive.org/download/item/Game.pkg' }), { url: 'https://archive.org/download/item/Game.pkg', rejectHtml: true, debridRefused: { kind: 'refused', provider: 'TorBox', reason: 'no' } });
  assert.deepEqual(asked.map((item) => item.patient), [true, true, false]);
});

test('TorBox: a file the catalog knows to be over the host\'s cap, or a host TorBox lists as down, is not asked about', async () => {
  const { http, polls } = torboxHttp();
  const debrid = createDebridResolver({ http, settings: settingsOf('torbox', 'TBKEY'), pause: noPause, log: quiet });
  const big = await debrid.resolve('https://akirabox.com/abc/file', { sizeBytes: 60 * 1e9 });
  assert.equal(big.refused.kind, 'size');
  assert.match(big.refused.reason, /up to 21 GB from akirabox.com; this one is 60 GB/);
  const down = await debrid.resolve('https://rapidgator.net/file/abc', {});
  assert.equal(down.refused.kind, 'limit');
  assert.match(down.refused.reason, /lists rapidgator.net as down/);
  assert.equal(http.calls.filter((call) => call.url.includes('createwebdownload')).length, 0, 'TorBox was never asked to create either');
  assert.equal(polls(), 0);
  // Under the cap, or a size the catalog does not know: asked as usual.
  const ok = await debrid.resolve('https://vikingfile.com/f/abc', { sizeBytes: 60 * 1e9 });
  assert.equal(ok.url, 'https://store-001.torbox.app/dl/Game.pkg?sig=1');
  assert.equal(noteKind(new DebridError('File size is too big. AkiraBox files over 20 GB are not supported', { code: 'DOWNLOAD_TOO_LARGE' })), 'size');
  assert.equal(noteKind(new DebridError('File size is too big.', { code: 'UNKNOWN_ERROR', retryable: true })), 'size', 'the words decide when the code does not');
});
