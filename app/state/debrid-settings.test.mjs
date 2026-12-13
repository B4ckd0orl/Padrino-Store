import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./download-queue-test-loader.mjs', import.meta.url), import.meta.url);
const { PROVIDERS, debridSettings, importKeyFile, maskKey, readKeyFile, setDebridKey, setDebridProvider, validKey } = await import('./debrid-settings.js');

test('the four services are offered and the feature starts off', () => {
  assert.deepEqual(PROVIDERS, ['realdebrid', 'alldebrid', 'torbox', 'premiumize']);
  assert.deepEqual(debridSettings(), { provider: null, key: '' });
});

test('a key is one token: spaces and control characters are refused, a copy\'s edges trimmed', () => {
  assert.equal(validKey('ABCDEF0123456789abcdef'), true);
  assert.equal(validKey('has space'), false);
  assert.equal(validKey('tab\tin'), false);
  assert.equal(validKey(''), false);
  assert.equal(validKey('x'.repeat(257)), false);
  setDebridProvider('torbox');
  setDebridKey('  12345678-abcd-ef01-2345-67890abcdef0 \n');
  assert.deepEqual(debridSettings(), { provider: 'torbox', key: '12345678-abcd-ef01-2345-67890abcdef0' });
  assert.throws(() => setDebridKey('two words'), /characters a key never has/);
  setDebridKey('');
  assert.equal(debridSettings().key, '');
  setDebridProvider(null);
  assert.equal(debridSettings().provider, null);
  setDebridProvider('nope');
  assert.equal(debridSettings().provider, null, 'an unknown service is ignored');
});

test('the key is shown masked', () => {
  assert.equal(maskKey(''), '');
  assert.equal(maskKey('short'), '•••••');
  assert.equal(maskKey('ABCDEFGHIJKLMNOP'), 'ABCD…MNOP');
});

test('a key file holds the key alone, or a JSON object naming the service too', () => {
  assert.deepEqual(readKeyFile('﻿MYKEY123\n'), { key: 'MYKEY123', provider: null });
  assert.deepEqual(readKeyFile('MYKEY123\r\nsecond line ignored'), { key: 'MYKEY123', provider: null });
  assert.deepEqual(readKeyFile('{"provider": "Real-Debrid", "key": "RDKEY"}'), { key: 'RDKEY', provider: 'realdebrid' });
  assert.deepEqual(readKeyFile('{"provider": "TorBox", "token": "TBKEY"}'), { key: 'TBKEY', provider: 'torbox' });
  assert.deepEqual(readKeyFile('{"key": "K"}'), { key: 'K', provider: null });
  assert.throws(() => readKeyFile(''), /empty/);
  assert.throws(() => readKeyFile('{broken'), /not valid JSON/);
  assert.throws(() => readKeyFile('{"key": ""}'), /names no key/);
  assert.throws(() => readKeyFile('two words here'), /does not hold a key/);
});

test('the first drive with a key file wins, and it sets the service it names', () => {
  const files = { '/mnt/usb1/padrino-debrid.txt': '{"provider":"alldebrid","key":"ADKEY"}' };
  const fs = { exists: (path) => path in files, readFile: (path) => files[path] };
  assert.equal(importKeyFile(fs, ['/mnt/usb0']), null);
  assert.deepEqual(importKeyFile(fs, ['/mnt/usb0', '/mnt/usb1']), { path: '/mnt/usb1/padrino-debrid.txt', key: 'ADKEY', provider: 'alldebrid' });
  assert.deepEqual(debridSettings(), { provider: 'alldebrid', key: 'ADKEY' });
  const broken = { exists: () => { throw new Error('unplugged'); }, readFile: () => '' };
  assert.equal(importKeyFile(broken, ['/mnt/usb0']), null, 'a drive that cannot be asked is passed over');
});
