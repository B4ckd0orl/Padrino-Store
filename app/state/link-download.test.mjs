import assert from 'node:assert/strict';
import test from 'node:test';
import {enqueueLink, enqueueWeb, fileNameOf, linkKey, safeFileName, webKey} from './link-download.js';

const KEY = /^link:[0-9a-z]+$/;

// The Downloads screen's link box: a pasted .pkg or .fpkg link becomes a job of its own, links
// after the first wait as spares, and anything that is not an http(s) address is refused with a
// message the dialog can show.

function fakeQueue() {
  return {
    calls: [],
    held: null,
    enqueue(game, release, root, options) {
      this.calls.push([game, release, root, options]);
      return `link/${release.id}`;
    },
    holdLinks(id, links) {
      this.held = [id, links];
    },
  };
}

test('a pasted .pkg link becomes a download job', () => {
  const queue = fakeQueue();
  const url = 'https://host/files/My%20Game.pkg?sig=1';
  const id = enqueueLink(queue, {links: [url], root: '/data', streamMode: undefined});
  assert.equal(id, `link/${url}`);
  assert.equal(queue.calls.length, 1);
  assert.match(queue.calls[0][0].id, KEY);
  assert.deepEqual([
    queue.calls[0][0].title,
    queue.calls[0][1],
    queue.calls[0][2],
    queue.calls[0][3],
  ], [
    'My Game.pkg',
    {id: url, url, filename: 'My Game.pkg', provider: 'Link'},
    '/data',
    {streamMode: undefined},
  ]);
  assert.equal(queue.held, null);
});

test('one link is one job; two links with the same file name are two jobs', () => {
  const gameId = (url) => {
    const queue = fakeQueue();
    enqueueLink(queue, {links: [url], root: '/data'});
    return queue.calls[0][0].id;
  };
  assert.equal(gameId('https://a/game.pkg'), gameId('https://a/game.pkg'));
  assert.notEqual(gameId('https://a/game.pkg'), gameId('https://b/game.pkg'));
  assert.match(gameId('https://b/game.pkg'), KEY);
  assert.equal(linkKey('https://a/game.pkg'), linkKey('https://a/game.pkg'));
});

test('a pasted .fpkg link goes the same way', () => {
  const queue = fakeQueue();
  enqueueLink(queue, {links: ['http://host/game.fpkg'], root: '/mnt/usb0', streamMode: 'here'});
  assert.equal(queue.calls[0][1].filename, 'game.fpkg');
  assert.equal(queue.calls[0][1].url, 'http://host/game.fpkg');
  assert.equal(queue.calls[0][2], '/mnt/usb0');
  assert.deepEqual(queue.calls[0][3], {streamMode: 'here'});
});

test('the PKG setting goes with the job', () => {
  const options = (streamMode) => {
    const queue = fakeQueue();
    enqueueLink(queue, {links: ['http://host/a.pkg'], root: '/data', streamMode});
    return queue.calls[0][3];
  };
  assert.deepEqual(options('console'), {streamMode: 'console'});
  assert.deepEqual(options('here'), {streamMode: 'here'});
  assert.deepEqual(options(undefined), {streamMode: undefined});
});

test('links after the first wait as spares', () => {
  const queue = fakeQueue();
  enqueueLink(queue, {
    links: ['https://a/game.pkg', 'https://b/game.pkg', 'ftp://c/game.pkg', 'https://a/game.pkg', '   '],
    root: '/data',
  });
  assert.deepEqual(queue.held, ['link/https://a/game.pkg', ['https://b/game.pkg']]);
});

test('links that cannot be downloaded are refused with a message', () => {
  const queue = fakeQueue();
  for (const links of [[], ['   '], ['ftp://host/game.pkg'], ['not a link'], ['http://host/a b.pkg']]) {
    assert.throws(
      () => enqueueLink(queue, {links, root: '/data'}),
      (error) => /addLink/.test(error.message),
      `refused: ${JSON.stringify(links)}`,
    );
  }
  assert.deepEqual(queue.calls, []);
});

test('a FileK mirror becomes a direct job with the game title and title id', () => {
  const queue = fakeQueue();
  const id = enqueueWeb(queue, {
    url: 'https://filekeeper.net/ltf8a18ug0yk', kind: 'file', provider: 'FileK', title: 'Avatar Frontiers of Pandora PS5',
    titleId: 'PPSA01575', filename: safeFileName('Avatar Frontiers of Pandora PS5', 'pkg'), root: '/data', streamMode: 'here',
  });
  assert.match(id, /^link\/https:\/\/filekeeper\.net\//);
  assert.equal(queue.calls.length, 1);
  const [game, release, root, options] = queue.calls[0];
  assert.equal(game.id, webKey('FileK', 'https://filekeeper.net/ltf8a18ug0yk'));
  assert.match(game.id, /^web:[0-9a-z]+$/);
  assert.equal(game.title, 'Avatar Frontiers of Pandora PS5');
  assert.deepEqual(release, {
    id: 'https://filekeeper.net/ltf8a18ug0yk', url: 'https://filekeeper.net/ltf8a18ug0yk',
    filename: 'Avatar Frontiers of Pandora PS5.pkg', provider: 'FileK', titleId: 'PPSA01575', web: true,
  });
  assert.equal(root, '/data');
  assert.deepEqual(options, {streamMode: 'here'});
});

test('a page mirror is a direct job: no browser flag and no browser URL', () => {
  const queue = fakeQueue();
  enqueueWeb(queue, {
    url: 'https://downloadgameps3.net/archives/57687', kind: 'browser', provider: 'DLPSGame', title: 'Planet of Lana 2',
    titleId: 'PPSA23677', filename: safeFileName('Planet of Lana 2', 'bin'), root: '/data',
  });
  const release = queue.calls[0][1];
  assert.equal(release.web, true);
  assert.equal(release.url, 'https://downloadgameps3.net/archives/57687');
  assert.equal(release.requiresBrowser, undefined);
  assert.equal(release.browserUrl, undefined);
  assert.equal(release.mirrors, undefined);
  assert.equal(release.titleId, 'PPSA23677');
  assert.equal(release.filename, 'Planet of Lana 2.bin');
});

test('the row other mirrors ride along as spares, deduped and capped', () => {
  const queue = fakeQueue();
  enqueueWeb(queue, {
    url: 'https://www.superpsx.com/go/mocha/x/', provider: 'SuperPSX MoCha', filename: 'Game.pkg', title: 'Game', root: '/data',
    mirrors: [
      'https://filekeeper.net/abc123456789',
      { url: 'https://vikingfile.com/f/abcdefghij', provider: 'SuperPSX Viki' },
      { url: 'https://www.superpsx.com/go/mocha/x/', provider: 'again' },
      'ftp://nope/x',
      'https://1fichier.com/?a=1', 'https://mega.nz/file/x', 'https://example.org/file.pkg', 'https://six.example/file.pkg',
    ],
  });
  const release = queue.calls[0][1];
  assert.deepEqual(release.mirrors, [
    { url: 'https://filekeeper.net/abc123456789', provider: 'SuperPSX MoCha' },
    { url: 'https://vikingfile.com/f/abcdefghij', provider: 'SuperPSX Viki' },
    { url: 'https://1fichier.com/?a=1', provider: 'SuperPSX MoCha' },
    { url: 'https://mega.nz/file/x', provider: 'SuperPSX MoCha' },
  ]);
});

test('web jobs refuse what is not an address and keep file names safe', () => {
  const queue = fakeQueue();
  assert.throws(() => enqueueWeb(queue, {url: 'ftp://x/y', root: '/data'}), (error) => /addLink/.test(error.message));
  assert.equal(safeFileName('Spider-Man 2: PS5 / Remaster', 'pkg'), 'Spider-Man 2 PS5 Remaster.pkg');
  assert.equal(safeFileName('', 'bin'), 'Game.bin');
  assert.equal(safeFileName('..', 'pkg'), 'Game.pkg');
  assert.deepEqual(queue.calls, []);
});

test('the file is named from the address', () => {
  assert.equal(fileNameOf('http://host/d/game.pkg'), 'game.pkg');
  assert.equal(fileNameOf('http://host/d/game.fpkg?sig=abc'), 'game.fpkg');
  assert.equal(fileNameOf('http://host/d/'), 'd');
  assert.equal(fileNameOf('http://host/d/%E2%9C%93.pkg'), '\u2713.pkg');
  assert.equal(fileNameOf('http://host/d/bad%ZZ.pkg'), 'bad%ZZ.pkg');
  assert.equal(fileNameOf('http://host/d/..'), 'download');
});
