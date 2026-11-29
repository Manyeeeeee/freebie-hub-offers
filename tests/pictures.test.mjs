import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPictures, readPictures } from '../scripts/pictures.mjs';

const PAGE = `<html><head>
<meta property="og:image" content="/img/share.png?v=2">
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" sizes="180x180" href="https://cdn.example.com/touch.png">
</head><body></body></html>`;

test('reads the preview picture and the best icon, made absolute', () => {
  assert.deepEqual(readPictures(PAGE, 'https://example.com/offer'), {
    image: 'https://example.com/img/share.png?v=2',
    logo: 'https://cdn.example.com/touch.png',
  });
});

test('refuses unsafe picture addresses', () => {
  const bad = `<meta property="og:image" content="javascript:alert(1)"><meta name="twitter:image" content="https://1.2.3.4/x.png">`;
  assert.deepEqual(readPictures(bad, 'https://example.com/'), { image: null, logo: null });
});

test('fills missing pictures, keeps hand-set ones, and reuses a fresh cache instead of opening the page', async () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  const opened = [];
  const fetchPage = async (url) => { opened.push(url); return { html: PAGE, finalUrl: url }; };
  const items = [
    { url: 'https://a.example.com/' },
    { url: 'https://b.example.com/', image: 'https://b.example.com/own.png' },
    { url: 'https://c.example.com/' },
  ];
  const cache = { 'https://c.example.com/': { at: now - 86_400_000, image: 'https://c.example.com/cached.png', logo: null } };
  await addPictures(items, cache, { now, fetchPage });
  assert.deepEqual(opened, ['https://a.example.com/']);
  assert.equal(items[0].image, 'https://a.example.com/img/share.png?v=2');
  assert.equal(items[1].image, 'https://b.example.com/own.png');
  assert.equal(items[2].image, 'https://c.example.com/cached.png');
  assert.ok(cache['https://a.example.com/'].at === now);
});

test('a page that does not answer leaves the item without a picture', async () => {
  const items = [{ url: 'https://down.example.com/' }];
  await addPictures(items, {}, { now: Date.now(), fetchPage: async () => null });
  assert.equal(items[0].image, undefined);
});
