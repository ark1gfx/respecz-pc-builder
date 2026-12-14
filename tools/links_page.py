#!/usr/bin/env python3
"""Product grid for the English "link in bio" page (/links/), built from data/links.json by tools/pages.py.

Rule: an item is shown only when its amazonUrl is an https link on amazon.com (or a subdomain), amzn.to or link.amazon,
so the live page never shows a dead button. Newest video first (date, ISO yyyy-mm-dd). No item with a link
→ a "Links are coming soon" note. preview=True shows every item with a fake '#preview' href, for review only.

Thumbnails: item 'image' (https URL or site path) if set, else assets/links/<id>.webp if that file exists,
else a neutral placeholder tile.

    python3 tools/links_page.py data/links.json [--preview] [--site=DIR]
    # prints the grid HTML (used by test/links.test.mjs)
"""
import json
import re
import sys
from html import escape
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
AMAZON_HOSTS = ('amazon.com', 'amzn.to', 'link.amazon')   # link.amazon = Amazon's own short links from the Associates app
PREVIEW_HREF = '#preview'
EAGER = 4   # the first images load at once; the rest lazily
BOX = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" '
       'stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>')

def is_amazon_url(url):
    if not isinstance(url, str) or not url:
        return False
    try:
        parts = urlsplit(url.strip())
        host = (parts.hostname or '').lower()
    except ValueError:
        return False
    return parts.scheme == 'https' and (host in AMAZON_HOSTS or host.endswith('.amazon.com'))


def visible(items, preview=False):
    """Items to show: pinned ("pin": true, the newest-made video) first, then newest date first
    (ties keep the file's order)."""
    shown = items if preview else [i for i in items if is_amazon_url(i.get('amazonUrl'))]
    by_date = sorted(shown, key=lambda i: i.get('date', ''), reverse=True)
    return sorted(by_date, key=lambda i: i.get('pin') is not True)


def no_break_model_numbers(text):
    """Escape, and turn the hyphen in model numbers ("B450M-PLUS", "KF556C40BBE2A-16") into a non-breaking one,
    so a name never wraps at it. Plain words ("ultrasonic-fingerprint") keep a normal hyphen."""
    return re.sub(r'\S+-\S+', lambda m: m[0].replace('-', '‑') if re.search(r'\d', m[0]) else m[0], escape(text))


def image_src(item, site):
    """'image' field (https URL or site path), else our own assets/links/<id>.webp if it exists, else None."""
    custom = (item.get('image') or '').strip()
    if custom:
        return custom if custom.startswith('https://') else '{{root}}' + custom.lstrip('/')
    own = f'assets/links/{item["id"]}.webp'
    return '{{root}}' + own if (Path(site) / own).is_file() else None


def thumb(item, index, site):
    src = image_src(item, site)
    if not src:
        return f'<span class="lk-thumb lk-thumb-empty">{BOX}</span>'
    lazy = '' if index < EAGER else ' loading="lazy"'
    return (f'<span class="lk-thumb"><img src="{escape(src)}" width="640" height="640" alt="{escape(item["product"])}"'
            f'{lazy} decoding="async"></span>')


def card(item, index, preview, site):
    href = PREVIEW_HREF if preview else item['amazonUrl'].strip()
    return f'''        <li class="lk-card">
          <a class="lk-link tile" href="{escape(href)}" target="_blank" rel="sponsored noopener">
            {thumb(item, index, site)}
            <h2 class="lk-name">{no_break_model_numbers(item['product'])}</h2>
            <span class="lk-from">From: {escape(item['video'])}</span>
            <span class="btn btn-blue btn-xs lk-buy">View on Amazon</span>
          </a>
        </li>'''


EMPTY = '''      <div class="lk-empty tile">
        <h2>Links are coming soon</h2>
        <p>We're adding the products from our videos. Check back in a few days.</p>
      </div>'''


def list_html(items, preview=False, site=ROOT):
    shown = visible(items, preview)
    if not shown:
        return EMPTY
    cards = '\n'.join(card(i, n, preview, site) for n, i in enumerate(shown))
    return f'      <ul class="lk-list">\n{cards}\n      </ul>'


def load(path=ROOT / 'data' / 'links.json'):
    return json.loads(Path(path).read_text())


if __name__ == '__main__':
    opts = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
    print(list_html(load(sys.argv[1]), preview='--preview' in sys.argv[2:],
                    site=opts.get('--site', ROOT)))
