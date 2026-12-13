import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const PAGES = ['index.html', 'parts/index.html', 'build/index.html', 'may/index.html', 'builds/index.html', 'troubleshoot/index.html', 'disclosure/index.html', 'links/index.html'];
// pages with no mobile tab (Ready Builds: from the Home card and the Parts menu; disclosure: from the footer; links: from the videos)
const NO_TAB = ['builds/', 'disclosure/', 'links/'];
// English lite pages have no (Taglish) tab bar at all
const NO_TABBAR = ['links/'];

test('generated pages match site/ (run `npm run pages` after editing site/)', () => {
  const before = PAGES.map((p) => fs.readFileSync(new URL(p, root), 'utf8'));
  execFileSync('python3', ['tools/pages.py'], { cwd: root });
  PAGES.forEach((p, i) => assert.equal(fs.readFileSync(new URL(p, root), 'utf8'), before[i], `${p} was out of date`));
});

test('every page has its own title, one current nav item, and no leftover placeholders', () => {
  const titles = new Set();
  for (const p of PAGES) {
    const html = fs.readFileSync(new URL(p, root), 'utf8');
    assert.ok(!html.includes('{{'), p);
    titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
    const tabbar = html.match(/<nav class="tabbar"[\s\S]*?<\/nav>/);
    if (NO_TABBAR.some((x) => p.startsWith(x))) { assert.equal(tabbar, null, `${p}: no tab bar`); continue; }
    const current = tabbar[0].match(/aria-current="page"/g) || [];
    // pages in the tab bar mark themselves; pages without a tab mark none
    assert.equal(current.length, NO_TAB.some((x) => p.startsWith(x)) ? 0 : 1, `${p}: tab bar current marker`);
  }
  // links/ carries its own English Amazon disclosure line (test/links.test.mjs)
  for (const p of PAGES.filter((x) => !x.startsWith('disclosure') && !x.startsWith('links'))) {
    assert.ok(fs.readFileSync(new URL(p, root), 'utf8').includes('disclosure/">Alamin pa'), `${p}: links to the disclosure page`);
  }
  assert.equal(titles.size, PAGES.length);
});
