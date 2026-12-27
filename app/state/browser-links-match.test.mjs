import assert from 'node:assert/strict';
import test from 'node:test';

const {matchingLink} = await import('./browser-links.js');

// What the capture has to accept: the shapes the catalog actually holds. A capture that rejects
// them finds nothing and the source reads as broken - the report that started this (issue: the
// store captures nothing but Vikingfile).
const anchor = 'PPSA04288';

test('a host whose link is a route rather than a name is still the file', () => {
  // The three shapes with no extension and no name to carry the title id.
  assert.equal(matchingLink('https://akirabox.com/0KezkANM2/file', anchor), true, 'akirabox file route');
  assert.equal(matchingLink('https://akirabox.to/0KezkANM2/download', anchor), true, 'akirabox download route');
  assert.equal(matchingLink('https://mocha.my/share/abc123XYZ', anchor), true, 'mocha share route');
  assert.equal(matchingLink('https://1fichier.com/?juu91om4wb0yrtvcsfq1', anchor), true, '1fichier token');
  assert.equal(matchingLink('https://gofile.io/d/WaWuZQ', anchor), true, 'gofile route');
});

test("a host's own page is never its file", () => {
  assert.equal(matchingLink('https://akirabox.com/0KezkANM2', anchor), false, 'akirabox bare route');
  assert.equal(matchingLink('https://akirabox.com/0KezkANM2/folder', anchor), false, 'akirabox folder page');
  assert.equal(matchingLink('https://www.mediafire.com/file/abc/game.pkg/file', anchor), false, 'mediafire page');
  assert.equal(matchingLink('https://link-vault.org/x/abc', anchor), false, 'link-vault page');
});

test('a named file still has to carry the game, or sit on a known file host', () => {
  assert.equal(matchingLink(`https://filekeeper.net/yehpvmfgw4k6/[SuperPSX]-Beneath-${anchor}-EUR.rar`, anchor), true, 'name carries the title id');
  assert.equal(matchingLink('https://filekeeper.net/yehpvmfgw4k6/Something-Else.rar', anchor), true, 'known file host');
  assert.equal(matchingLink('https://random.example.com/game.rar', anchor), false, 'an unknown host is nobody');
});

test('a page, a fragment or a non-https link is never the file', () => {
  assert.equal(matchingLink('http://akirabox.com/0KezkANM2/file', anchor), false, 'not https');
  assert.equal(matchingLink('https://akirabox.com/0KezkANM2/file#top', anchor), false, 'a fragment');
  assert.equal(matchingLink('https://vikingfile.com/f/46CIidzyYP', anchor), false, 'vikingfile /f/ is its page');
});
