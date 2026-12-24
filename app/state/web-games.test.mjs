import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseList, parsePost, parseDll, decodeBase64, fetchPage, fetchList, fetchDetail, nextPage,
  parseMirrorLinks, parsePspkgDownloadPage, isChallengePage,
} from './web-games.js';

// Fixtures cut from the three sites' real pages (December 2026): the card and post markup, the
// base64 download payload of a DLPSGame post and the /dll-<code>/ mirror rows of SuperPSX.

const PSPKG_LIST = `
<a class="gcard" href="/ps5/gtavig6-14552.html" data-id="14552" data-plat="ps5"><span class="gimg"><img src="https://img.pspkg.com/ps5/image/6b2961f5ef643.webp" alt="CODENAMEVI Ultimate Edition" width="300" height="400" onerror="this.onerror=null;this.src='https://pspkg.com/images/placeholder.jpg'"><span class="bdgs"><span class="bdg bdg-pop"><svg class="ic"><use href="#i-fire"></use></svg>Popular</span></span></span><span class="gbody"><span class="gtitle">CODENAMEVI Ultimate Edition</span><span class="gmeta"><span><svg class="ic"><use href="#i-download"></use></svg>633,674</span><span class="gstar"><svg class="ic"><use href="#i-star"></use></svg>4.6</span></span></span></a>
<a class="gcard" href="/ps5/sf-7521.html" data-id="7521" data-plat="ps5"><span class="gimg"><img src="https://img.pspkg.com/ps5/image/Split%20Fiction-1.webp" alt="Split Fiction"><span class="bdgs"></span></span><span class="gbody"><span class="gtitle">Split Fiction</span><span class="gmeta"><span>12,481</span><span>4.7</span></span></span></a>
<span class="pg on" aria-current="page">1</span><a class="pg" href="/ps5/?page=2">2</a><a class="pg" href="/ps5/?page=3">3</a><a class="pg ends" href="/ps5/?page=2">next</a>
`;

const PSPKG_POST = `
<h1 class="gp-title" dir="auto">Split Fiction</h1>
<meta property="og:image" content="https://img.pspkg.com/ps5/image/Split%20Fiction-1.webp">
<div class="info-row"><span class="info-label"><svg class="ic"><use href="#i-tag"></use></svg>Version</span><span class="info-value" dir="auto" title="PPSA08560 – USA">PPSA08560 – USA</span></div>
<div class="info-row"><span class="info-label"><svg class="ic"><use href="#i-save"></use></svg>Size</span><span class="info-value" dir="auto" title="75GB">75GB</span></div>
<div class="info-row"><span class="info-label"><svg class="ic"><use href="#i-palette"></use></svg>Genre</span><span class="info-value" dir="auto" title="Action, Adventure">Action, Adventure</span></div>
<a href="/ps5/download-sf-7521.html" class="btn btn-main btn-lg gp-dl" id="dlBtn"><svg class="ic"><use href="#i-download"></use></svg>Download Now</a>
<div class="description-content" dir="auto"><p>Split Fiction is a boundary-pushing co-op action adventure for PlayStation 5.</p></div>
`;

const DLPS_LIST = `
<link rel="next" href="https://dlpsgame.com/category/ps5/page/2/" />
<div class="post bar hentry"><h2 class="post-title entry-title"><a href="https://dlpsgame.com/planet-of-lana-2-ps5/">Planet of Lana 2</a></h2><div class="post-body entry-content"><a href="https://dlpsgame.com/planet-of-lana-2-ps5/"><img width="155px" height="190px" src="https://dlpsgame.com/wp-content/uploads/2026/12/4-vvd.jpg"></a></div></div>
<div class="post bar hentry"><h2 class="post-title entry-title"><a href="https://dlpsgame.com/remote-life/">REMOTE LIFE</a></h2></div>
`;

const DLPS_PAYLOAD = 'PHA+YnkgRFVQTEVYPC9wPgo8cD5QUFNBMjM2NzcgJiM4MjExOyBFVVI8L3A+CjxwPkdhbWUgKHYwMi4wMDAuMDAwKSA6IDxhIGhyZWY9Imh0dHBzOi8vZG93bmxvYWRnYW1lcHMzLm5ldC9hcmNoaXZlcy81NzY4NyIgdGFyZ2V0PSJfYmxhbmsiIHJlbD0ibm9vcGVuZXIiPkFraWEgJiM4MjExOyBSb290eiAmIzgyMTE7IFZpa2kgJiM4MjExOyBEYXRhPC9hPjwvcD4KPHA+Vm9pY2U6IEVuZ2xpc2g8L3A+Cg==';

const DLPS_POST = `
<h1 class="post-title entry-title"> Planet of Lana 2 </h1>
<div class="secure-data" data-payload="${DLPS_PAYLOAD}"></div>
`;

const SUPERPSX_LIST = `
<ul class="penci-wrapper-data penci-grid"><li class="grid-style"><article id="post-166582" class="item hentry"><div class="thumbnail"><a data-bgset="https://www.superpsx.com/wp-content/uploads/2026/02/Avatar-Frontiers-of-Pandora-PS5.webp" class="penci-lazy penci-image-holder" href="https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/" title="Avatar Frontiers of Pandora Complete Edition PS5"></a></div><div class="grid-header-box"><h2 class="penci-entry-title entry-title grid-title"><a href="https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/">Avatar Frontiers of Pandora Complete Edition PS5</a></h2></div></article></li></ul>
<link rel="next" href="https://www.superpsx.com/category/ps5/page/2/"/>
`;

const SUPERPSX_POST = `
<h1 class="spsx-ph-title">Avatar Frontiers of Pandora Complete Edition PS5</h1>
<meta property="og:image" content="https://www.superpsx.com/wp-content/uploads/2026/02/Avatar-Frontiers-of-Pandora-PS5.webp">
<div id="penci-post-entry-inner"><p>Avatar: Frontiers of Pandora is an open-world action-adventure set on Pandora.</p><dl><dt>Game Name</dt><dd>Avatar: Frontiers of Pandora Complete Edition</dd><dt>Platform</dt><dd>PlayStation 5</dd><dt>Genre</dt><dd>Action, Adventure, Open World</dd><dt>Size</dt><dd>93 GB</dd><dt>Version</dt><dd>PPSA01576 – USA</dd><dt>Update</dt><dd>v01.020.000</dd></dl></div>
<p>Get it: <a href="https://superpsx.com/dll-sfpps5/">Download</a></p>
`;

const SUPERPSX_DLL = `
<section class="spsx-ver" id="spsx-v1-0"><div class="spsx-ver-head"><span class="spsx-ver-t">PPSA01575 – EUR</span><span class="spsx-ver-credit">BY Pippo26442999</span></div><div class="spsx-files"><div class="spsx-file" data-fmt="fpkg"><div class="spsx-file-info"><div class="spsx-file-name">Game <span class="spsx-fmt is-fpkg">FPKG</span></div><div class="spsx-file-note">v01.020.000 · 4.xx+</div></div><div class="spsx-file-hosts"><a href="https://www.superpsx.com/go/mocha/DEppHNmYEAzV3m3fdAEDdyX-totPr_Tl/" class="spsx-btn spsx-host" data-host="mocha"><span class="spsx-ico"></span>MoCha</a><a href="https://filekeeper.net/ltf8a18ug0yk" class="spsx-btn spsx-host" data-host="filek"><span class="spsx-ico"></span>FileK</a><a href="https://vikingfile.com/f/ulDmab4j0N" class="spsx-btn spsx-host" data-host="viki"><span class="spsx-ico"></span>Viki</a><a href="https://1fichier.com/?4mijf8em0kuoe6aoeksl&amp;af=4186346" class="spsx-btn spsx-host" data-host="onefile"><span class="spsx-ico"></span>OneFile</a></div></div><div class="spsx-file" data-fmt="fpkg"><div class="spsx-file-info"><div class="spsx-file-name">DLCs <span class="spsx-fmt is-fpkg">FPKG</span></div></div><div class="spsx-file-hosts"><a href="https://filekeeper.net/7yu0az03l2nr" class="spsx-btn spsx-host" data-host="filek"><span class="spsx-ico"></span>FileK</a></div></div></div></section>
`;

test('PSPKG cards become list items with art and page number', () => {
  const page = parseList('pspkg', PSPKG_LIST, 'https://pspkg.com/ps5/');
  assert.equal(page.items.length, 2);
  assert.deepEqual(page.items[0], {
    id: '14552',
    title: 'CODENAMEVI Ultimate Edition',
    url: 'https://pspkg.com/ps5/gtavig6-14552.html',
    art: 'https://img.pspkg.com/ps5/image/6b2961f5ef643.webp',
    meta: '633,674 · 4.6',
  });
  assert.equal(page.items[1].url, 'https://pspkg.com/ps5/sf-7521.html');
  assert.equal(page.items[1].art, 'https://img.pspkg.com/ps5/image/Split%20Fiction-1.webp');
  assert.equal(page.next, 'https://pspkg.com/ps5/?page=2');
});

test('a PSPKG post gives its cover, fields, title id and download page', () => {
  const post = parsePost('pspkg', PSPKG_POST, 'https://pspkg.com/ps5/sf-7521.html');
  assert.equal(post.title, 'Split Fiction');
  assert.equal(post.art, 'https://img.pspkg.com/ps5/image/Split%20Fiction-1.webp');
  assert.deepEqual(post.info, [['Version', 'PPSA08560 – USA'], ['Size', '75GB'], ['Genre', 'Action, Adventure']]);
  assert.equal(post.titleId, 'PPSA08560');
  assert.match(post.desc, /boundary-pushing co-op/);
  const host = post.files[0].hosts[0];
  assert.equal(host.url, 'https://pspkg.com/ps5/download-sf-7521.html');
  assert.equal(host.kind, 'browser');
});

test('the base64 decoder reads UTF-8 payloads', () => {
  assert.equal(decodeBase64(DLPS_PAYLOAD), '<p>by DUPLEX</p>\n<p>PPSA23677 &#8211; EUR</p>\n<p>Game (v02.000.000) : <a href="https://downloadgameps3.net/archives/57687" target="_blank" rel="noopener">Akia &#8211; Rootz &#8211; Viki &#8211; Data</a></p>\n<p>Voice: English</p>\n');
  const text = decodeBase64(Buffer.from('PPSA – café').toString('base64'));
  assert.equal(text, 'PPSA – café');
});

test('DLPSGame posts list with links and a next page', () => {
  const page = parseList('dlpsgame', DLPS_LIST, 'https://dlpsgame.com/category/ps5/');
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].title, 'Planet of Lana 2');
  assert.equal(page.items[0].url, 'https://dlpsgame.com/planet-of-lana-2-ps5/');
  assert.equal(page.items[0].id, 'planet-of-lana-2-ps5');
  assert.equal(page.items[0].art, '');
  assert.equal(page.next, 'https://dlpsgame.com/category/ps5/page/2/');
});

test('a DLPSGame post decodes its payload into title id and archive page', () => {
  const post = parsePost('dlpsgame', DLPS_POST, 'https://dlpsgame.com/planet-of-lana-2-ps5/');
  assert.equal(post.title, 'Planet of Lana 2');
  assert.equal(post.titleId, 'PPSA23677');
  assert.deepEqual(post.info, [['Title ID', 'PPSA23677 - EUR'], ['Version', 'v02.000.000'], ['Group', 'DUPLEX']]);
  const host = post.files[0].hosts[0];
  assert.equal(host.url, 'https://downloadgameps3.net/archives/57687');
  assert.equal(host.kind, 'browser');
  assert.equal(post.files[0].label, 'Akia – Rootz – Viki – Data');
});

test('SuperPSX cards carry their thumbnail and the next page', () => {
  const page = parseList('superpsx', SUPERPSX_LIST, 'https://www.superpsx.com/category/ps5/');
  assert.equal(page.items.length, 1);
  assert.deepEqual(page.items[0], {
    id: 'avatar-frontiers-of-pandora-ps5-game',
    title: 'Avatar Frontiers of Pandora Complete Edition PS5',
    url: 'https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/',
    art: 'https://www.superpsx.com/wp-content/uploads/2026/02/Avatar-Frontiers-of-Pandora-PS5.webp',
    meta: '',
  });
  assert.equal(page.next, 'https://www.superpsx.com/category/ps5/page/2/');
});

test('a SuperPSX post gives its details and the link to its /dll- page', () => {
  const post = parsePost('superpsx', SUPERPSX_POST, 'https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/');
  assert.equal(post.title, 'Avatar Frontiers of Pandora Complete Edition PS5');
  assert.equal(post.art, 'https://www.superpsx.com/wp-content/uploads/2026/02/Avatar-Frontiers-of-Pandora-PS5.webp');
  assert.equal(post.titleId, 'PPSA01576');
  assert.match(post.desc, /open-world action-adventure/);
  assert.deepEqual(post.info.map((pair) => pair[0]), ['Game Name', 'Platform', 'Genre', 'Size', 'Version', 'Update']);
  assert.equal(post.dllUrl, 'https://www.superpsx.com/dll-sfpps5/');
  assert.equal(post.files[0].hosts[0].url, post.dllUrl);
  assert.equal(post.files[0].hosts[0].kind, 'page');
});

test('the SuperPSX /dll- page lists each file with its mirror links', () => {
  const rows = parseDll(SUPERPSX_DLL);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].label, 'Game');
  assert.equal(rows[0].note, 'v01.020.000 · 4.xx+');
  assert.equal(rows[0].version, 'PPSA01575 – EUR');
  assert.equal(rows[0].credit, 'BY Pippo26442999');
  assert.equal(rows[0].titleId, 'PPSA01575');
  assert.deepEqual(rows[0].hosts.map((host) => host.name), ['MoCha', 'FileK', 'Viki', 'OneFile']);
  assert.equal(rows[0].hosts[1].url, 'https://filekeeper.net/ltf8a18ug0yk');
  assert.equal(rows[0].hosts[3].url, 'https://1fichier.com/?4mijf8em0kuoe6aoeksl&af=4186346');
  assert.equal(rows[1].label, 'DLCs');
  assert.deepEqual(rows[1].hosts.map((host) => host.host), ['filek']);
});

test('nextPage reads only a later page', () => {
  assert.equal(nextPage('<a class="pg" href="/ps5/?page=2">2</a>', 'https://pspkg.com/ps5/?page=2', 'https://pspkg.com/ps5/?page=', '\\?page=(\\d+)'), null);
  assert.equal(nextPage('<link rel="next" href="https://www.superpsx.com/category/ps5/page/3/"/>', 'https://www.superpsx.com/category/ps5/page/2/', 'https://www.superpsx.com/category/ps5/', '/page/(\\d+)/?'), 'https://www.superpsx.com/category/ps5/page/3/');
});

// A fake transport shaped like the engine's Http: request() answers the given routes by URL.
function fakeHttp(routes) {
  const calls = [];
  return {
    calls,
    async request(url, options) {
      calls.push([url, options]);
      const route = routes[url];
      if (!route) throw new Error(`unexpected request ${url}`);
      return {
        status: route.status ?? 200,
        ok: (route.status ?? 200) >= 200 && (route.status ?? 200) < 300,
        url,
        headers: route.headers ?? {},
        text: async () => route.body ?? '',
      };
    },
  };
}

test('fetchPage sends browser headers, follows redirects and reports errors', async () => {
  const http = fakeHttp({
    'https://superpsx.com/dll-sfpps5/': { status: 301, headers: { location: 'https://www.superpsx.com/dll-sfpps5/' } },
    'https://www.superpsx.com/dll-sfpps5/': { body: '<html>ok</html>' },
  });
  const result = await fetchPage(http, 'https://superpsx.com/dll-sfpps5/', 'https://www.google.com/');
  assert.equal(result.url, 'https://www.superpsx.com/dll-sfpps5/');
  assert.equal(result.html, '<html>ok</html>');
  assert.equal(http.calls.length, 2);
  assert.match(http.calls[0][1].headers['User-Agent'], /Chrome/);
  assert.equal(http.calls[0][1].headers.Referer, 'https://www.google.com/');
  assert.equal(http.calls[0][1].followRedirects, false);

  const blocked = fakeHttp({ 'https://dlpsgame.com/x/': { status: 403, body: 'no' } });
  await assert.rejects(() => fetchPage(blocked, 'https://dlpsgame.com/x/', 'https://www.google.com/'), /HTTP 403/);
});

test('fetchDetail on SuperPSX reads the post and then its mirror rows', async () => {
  const http = fakeHttp({
    'https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/': { body: SUPERPSX_POST },
    'https://www.superpsx.com/dll-sfpps5/': { body: SUPERPSX_DLL },
  });
  const post = await fetchDetail(http, 'superpsx', 'https://www.superpsx.com/avatar-frontiers-of-pandora-ps5-game/');
  assert.equal(post.files.length, 2);
  assert.equal(post.files[0].label, 'Game');
  assert.equal(post.files[0].titleId, 'PPSA01575');
  assert.equal(post.files[0].hosts[0].name, 'MoCha');
  assert.equal(http.calls.length, 2);
});

test('fetchList loads a category page through the site entry', async () => {
  const http = fakeHttp({ 'https://www.superpsx.com/category/ps5/': { body: SUPERPSX_LIST } });
  const page = await fetchList(http, 'superpsx');
  assert.equal(page.items[0].id, 'avatar-frontiers-of-pandora-ps5-game');
  assert.equal(page.next, 'https://www.superpsx.com/category/ps5/page/2/');
});

// ---- Direct download links (no console browser) -------------------------------------------------

const PSPKG_DL_GATED = `
<div class="dpx-verify"><div class="cf-turnstile" id="dpTurnstile" data-sitekey="0x4AAA"></div></div>
<article class="dpx-card dpx-edition"><header class="dpx-edition-head"><h3 class="dpx-edition-title tr-no">PPSA08560 v1.500 PFS</h3></header>
<div class="dpx-edition-body"><div class="dpx-gate" data-field-id="25511"><i class="fas fa-lock"></i><span>Awaiting verification</span></div></div></article>
`;

const PSPKG_DL_OPEN = `
<article class="dpx-card dpx-edition"><div class="dpx-edition-body">
<a class="dpx-dl-btn btn" href="https://dl.pspkg.com/files/Split%20Fiction.pkg"><i class="fas fa-download"></i> Download</a>
<a class="dpx-dl-btn btn" href="/pspkg/redirect?id=7">Download mirror</a>
<a class="dpx-dl-btn btn" href="https://dl.pspkg.com/files/Split%20Fiction.pkg">Again</a>
</div></article>
`;

test('a gated PSPKG download page holds no file link and says it is gated', () => {
  const page = parsePspkgDownloadPage(PSPKG_DL_GATED, 'https://pspkg.com/ps5/download-sf-7521.html');
  assert.deepEqual(page.links, []);
  assert.equal(page.gated, true);
  assert.equal(isChallengePage(PSPKG_DL_GATED), true);
});

test('the buttons of an open PSPKG download page become file links', () => {
  const page = parsePspkgDownloadPage(PSPKG_DL_OPEN, 'https://pspkg.com/ps5/download-sf-7521.html');
  assert.deepEqual(page.links, [
    'https://dl.pspkg.com/files/Split%20Fiction.pkg',
    'https://pspkg.com/pspkg/redirect?id=7',
  ]);
  assert.equal(page.gated, false);
});

test('parseMirrorLinks keeps the mirrors of a page and drops its own links', () => {
  assert.deepEqual(parseMirrorLinks(SUPERPSX_DLL, 'https://www.superpsx.com/dll-sfpps5/'), [
    'https://www.superpsx.com/go/mocha/DEppHNmYEAzV3m3fdAEDdyX-totPr_Tl/',
    'https://filekeeper.net/ltf8a18ug0yk',
    'https://vikingfile.com/f/ulDmab4j0N',
    'https://1fichier.com/?4mijf8em0kuoe6aoeksl&af=4186346',
    'https://filekeeper.net/7yu0az03l2nr',
  ]);
  const archive = `
    <a href="https://downloadgameps3.net/archives/57508">Home</a>
    <a href="https://twitter.com/share">Share</a>
    <a href="https://akirabox.com/abc123/file">Akia</a>
    <a href="https://www.rootz.so/d/1UOSVE">Rootz</a>
    <a href="https://vikingfile.com/f/abcdefghij">Viki</a>
    <a href="https://datanodes.to/abc123456789">Data</a>
    <a href="https://akirabox.com/abc123/file">Akia again</a>
    <a href="https://cdn.example/Game.Part1.rar">Direct</a>
    <a href="https://downloadgameps3.com/guide-download-game/">Guide</a>
  `;
  assert.deepEqual(parseMirrorLinks(archive, 'https://downloadgameps3.net/archives/57508'), [
    'https://akirabox.com/abc123/file',
    'https://www.rootz.so/d/1UOSVE',
    'https://vikingfile.com/f/abcdefghij',
    'https://datanodes.to/abc123456789',
    'https://cdn.example/Game.Part1.rar',
  ]);
});

test('a challenge page is told apart from a normal page', () => {
  assert.equal(isChallengePage('<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>cf_chl_opt</body></html>'), true);
  assert.equal(isChallengePage('<html><body><div class="cf-turnstile"></div></body></html>'), true);
  assert.equal(isChallengePage('<html><head><title>File Download | Mocha</title></head><body>nothing</body></html>'), false);
});
