import assert from 'node:assert/strict';
import test from 'node:test';

const { extractLinks, MAX_LINKS, nextLinks } = await import('./pasted-links.js');

test('a single link is the one link, scheme or not', () => {
  assert.deepEqual(extractLinks('https://host.example/f/abc123'), ['https://host.example/f/abc123']);
  assert.deepEqual(extractLinks('host.example/f/abc123'), ['host.example/f/abc123'],
    'typed without its scheme it still reaches webURL, as it always did');
  assert.deepEqual(extractLinks('   '), []);
});

test('a pasted block splits into its links, punctuation aside', () => {
  const block = [
    'https://a.example/1.pkg',
    '"https://b.example/2.pkg",',
    'https://c.example/3.pkg.',
    '',
    'see the page: https://d.example/4.pkg'
  ].join('\n');
  assert.deepEqual(extractLinks(block), [
    'https://a.example/1.pkg',
    'https://b.example/2.pkg',
    'https://c.example/3.pkg',
    'https://d.example/4.pkg'
  ]);
});

test('a block carries at most MAX_LINKS links, without repeats', () => {
  const many = Array.from({ length: 30 }, (_, index) => `https://host.example/${index}.pkg`);
  const block = [...many, ...many.slice(0, 5)].join(' ');
  const links = extractLinks(block);
  assert.equal(links.length, MAX_LINKS, 'the cap is 20');
  assert.equal(new Set(links).size, links.length, 'no link comes twice');
});

test('a comma with no space after it still separates two links', () => {
  assert.deepEqual(extractLinks('https://a.example/1.pkg,https://b.example/2.pkg'),
    ['https://a.example/1.pkg', 'https://b.example/2.pkg'],
    'a block copied as one run of text splits where another address starts');
  assert.deepEqual(extractLinks('https://host.example/a,b.pkg'),
    ['https://host.example/a,b.pkg'],
    'a comma inside one URL, with no address after it, leaves the link whole');
  assert.deepEqual(extractLinks(',https://host.example/1.pkg'), ['https://host.example/1.pkg'],
    'a leading comma is punctuation, not part of the address');
});

test('a fresh block replaces the reserve, a single link joins the front of it', () => {
  const reserve = ['https://host.example/2.pkg', 'https://host.example/3.pkg'];
  assert.deepEqual(nextLinks(reserve, ['https://host.example/1.pkg']),
    ['https://host.example/1.pkg', 'https://host.example/2.pkg', 'https://host.example/3.pkg'],
    'one new link heads the reserve that keeps waiting');
  assert.deepEqual(nextLinks(reserve, ['https://host.example/1.pkg', 'https://host.example/9.pkg']),
    ['https://host.example/1.pkg', 'https://host.example/9.pkg'],
    'a new paste takes the reserve over');
  assert.deepEqual(nextLinks(reserve, ['https://host.example/2.pkg']),
    ['https://host.example/2.pkg', 'https://host.example/3.pkg'],
    'the link itself, edited not at all, keeps the rest of the reserve');
  assert.deepEqual(nextLinks(undefined, ['https://host.example/1.pkg']), ['https://host.example/1.pkg']);
  assert.deepEqual(nextLinks(reserve, []), [], 'nothing submitted, nothing queued');
});
