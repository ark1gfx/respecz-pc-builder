// /links/ (English link in bio): only items with a real Amazon link are shown, newest video first.
// The cards are built by tools/links_page.py at `npm run pages`; these tests run it on small fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const item = (id, date, amazonUrl) => ({ id, video: `Video ${id}`, product: `Product ${id}`, category: 'ssd', amazonUrl, date });

function render(items, ...flags) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'links-')), 'links.json');
  fs.writeFileSync(file, JSON.stringify(items));
  return execFileSync('python3', ['tools/links_page.py', file, ...flags], { cwd: root, encoding: 'utf8' });
}
const hrefs = (html) => [...html.matchAll(/<a class="lk-link tile" href="([^"]*)"/g)].map((m) => m[1]);
const emptyShown = (html) => html.includes('<div class="lk-empty tile">');

test('only https links on amazon.com, amzn.to or link.amazon are shown; everything else is hidden', () => {
  const html = render([
    item('empty', '2026-12-01', ''),
    item('http', '2026-12-02', 'http://www.amazon.com/dp/X'),
    item('lookalike', '2026-12-03', 'https://amazon.com.example.net/dp/X'),
    item('userinfo', '2026-12-04', 'https://amazon.com@example.net/dp/X'),
    item('other', '2026-12-05', 'https://example.com/'),
    item('com', '2026-12-06', 'https://www.amazon.com/dp/X?tag=t-20'),
    item('bare', '2026-12-07', 'https://amazon.com/dp/Y'),
    item('short', '2026-12-08', 'https://amzn.to/abc'),
    item('app', '2026-12-09', 'https://link.amazon/Abc'),
    item('tldlookalike', '2026-12-10', 'https://link.amazon.example.net/Abc'),
  ]);
  assert.deepEqual(hrefs(html), ['https://link.amazon/Abc', 'https://amzn.to/abc', 'https://amazon.com/dp/Y', 'https://www.amazon.com/dp/X?tag=t-20']);
  for (const hidden of ['empty', 'http', 'lookalike', 'userinfo', 'other', 'tldlookalike']) assert.ok(!html.includes(`Product ${hidden}<`), hidden);
  assert.equal((html.match(/target="_blank" rel="sponsored noopener"/g) || []).length, 4);
  assert.ok(!emptyShown(html));
});

test('newest video first; same date keeps the file order', () => {
  const html = render([item('a', '2026-12-13', 'https://amzn.to/a'), item('b', '2027-01-02', 'https://amzn.to/b'), item('c', '2026-12-13', 'https://amzn.to/c')]);
  assert.deepEqual(hrefs(html), ['https://amzn.to/b', 'https://amzn.to/a', 'https://amzn.to/c']);
});

test('a pinned item comes first, the rest stay newest first; a pinned item without a link stays hidden', () => {
  const html = render([
    item('old', '2026-12-17', 'https://amzn.to/old'),
    { ...item('pinned', '2026-12-17', 'https://amzn.to/pinned'), pin: true },
    item('later', '2027-01-02', 'https://amzn.to/later'),
    { ...item('nolink', '2027-02-01', ''), pin: true },
  ]);
  assert.deepEqual(hrefs(html), ['https://amzn.to/pinned', 'https://amzn.to/later', 'https://amzn.to/old']);
});

test('no item with a link: "Links are coming soon", no buttons', () => {
  const html = render([item('a', '2026-12-13', ''), item('b', '2026-12-14', '')]);
  assert.ok(emptyShown(html));
  assert.equal(hrefs(html).length, 0);
});

test('preview shows every item with a fake #preview href and hides nothing', () => {
  const html = render([item('a', '2026-12-13', ''), item('b', '2026-12-14', 'https://amzn.to/b')], '--preview');
  assert.deepEqual(hrefs(html), ['#preview', '#preview']);
  assert.ok(!html.includes('<script>'));
});

test('one link per card, wrapping the whole card; no script, no date attribute', () => {
  const html = render([item('a', '2026-12-13', 'https://amzn.to/a')]);
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.match(html, /<li class="lk-card">\s*<a class="lk-link tile"[^>]*>[\s\S]*View on Amazon<\/span>\s*<\/a>\s*<\/li>/);
  assert.ok(!html.includes('<script') && !html.includes('data-date'));
});

test('thumbnail: own assets/links/<id>.webp if it exists, the image field overrides, else a placeholder', () => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.mkdirSync(path.join(site, 'assets/links'), { recursive: true });
  for (const id of ['a', 'b', 'c', 'd', 'e']) fs.writeFileSync(path.join(site, `assets/links/${id}.webp`), '');
  const items = ['a', 'b', 'c', 'd', 'e'].map((id, n) => item(id, `2026-12-0${9 - n}`, `https://amzn.to/${id}`));
  items.push({ ...item('f', '2026-12-01', 'https://amzn.to/f'), image: 'https://m.media-amazon.com/images/I/x.jpg' });
  items.push(item('none', '2026-11-30', 'https://amzn.to/none'));
  const html = render(items, `--site=${site}`);
  const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  assert.equal(imgs.length, 6);
  assert.ok(imgs[0].includes('src="{{root}}assets/links/a.webp" width="640" height="640" alt="Product a"'));
  assert.ok(imgs.slice(0, 4).every((t) => !t.includes('loading="lazy"')), 'first 4 load eagerly');
  assert.ok(imgs.slice(4).every((t) => t.includes('loading="lazy"') && t.includes('decoding="async"')));
  assert.ok(imgs[5].includes('src="https://m.media-amazon.com/images/I/x.jpg"'));
  assert.equal((html.match(/lk-thumb-empty/g) || []).length, 1, 'no file, no image field → placeholder');
});

test('model numbers do not break at the hyphen', () => {
  const html = render([{ ...item('x', '2026-12-13', 'https://amzn.to/x'), product: 'ASUS TUF B450M-PLUS GAMING' }]);
  assert.ok(html.includes('ASUS TUF B450M\u2011PLUS GAMING'));
  const plain = render([{ ...item('y', '2026-12-13', 'https://amzn.to/y'), product: 'ultrasonic-fingerprint glass' }]);
  assert.ok(plain.includes('ultrasonic-fingerprint glass'), 'plain words keep a normal hyphen');
});

test('text from links.json is escaped', () => {
  const html = render([{ ...item('x', '2026-12-13', 'https://amzn.to/x'), product: '<b>"x"</b>' }]);
  assert.ok(html.includes('&lt;b&gt;&quot;x&quot;&lt;/b&gt;'));
});

test('data/links.json: unique ids, every field present, ISO dates', () => {
  const items = JSON.parse(fs.readFileSync(new URL('data/links.json', root), 'utf8'));
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  for (const i of items) {
    for (const k of ['id', 'video', 'product', 'category', 'amazonUrl', 'date']) assert.equal(typeof i[k], 'string', `${i.id}.${k}`);
    if ('image' in i) assert.equal(typeof i.image, 'string', `${i.id}.image`);
    assert.match(i.date, /^\d{4}-\d{2}-\d{2}$/, i.id);
  }
});

test('the live /links/ page is light: no app scripts, no 3D, has the Amazon disclosure, in the sitemap', () => {
  const html = fs.readFileSync(new URL('links/index.html', root), 'utf8');
  for (const heavy of ['js/app.js', 'js/ark.js', 'importmap', 'three', 'nav-basket', 'id="sheet"']) assert.ok(!html.includes(heavy), heavy);
  assert.ok(html.includes('<html lang="en"'));
  // the sentence sits above the cards and again (with the disclosure link) at the bottom
  assert.equal(html.split('As an Amazon Associate I earn from qualifying purchases.').length - 1, 2);
  assert.ok(html.indexOf('links-note') < html.indexOf('links-pc'));
  assert.ok(!html.includes('#preview'));
  for (const taglish of ['class="tabbar"', 'Lumaktaw', 'Mga page', 'brand-sub']) assert.ok(!html.includes(taglish), taglish);
  const disclosure = fs.readFileSync(new URL('disclosure/index.html', root), 'utf8');
  assert.ok(disclosure.includes('As an Amazon Associate I earn from qualifying purchases.'));
  assert.ok(disclosure.includes('href="../links/"'));
  assert.ok(fs.readFileSync(new URL('sitemap.xml', root), 'utf8').includes('https://respecz.com/links/<'));
  assert.ok(!fs.readFileSync(new URL('sitemap.xml', root), 'utf8').includes('preview'));
});
