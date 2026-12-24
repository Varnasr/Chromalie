"""Writes one small page per colouring page, dist/page/<id>.html, so a shared link shows a picture.

A colouring page's own address is https://chromalie.page/#page/<id>. WhatsApp and the other apps
that draw a link preview read the HTML at an address and run no script, and everything after the #
never reaches the server, so that address previews as the home page. https://chromalie.page/page/<id>
is a real file: it carries the page's name and picture in its Open Graph tags and sends a browser
straight on to #page/<id>. The Share button gives out this address.

The preview picture is dist/share/<id>.jpg, 1200 by 630, drawn from the artwork with Pillow. Where
Pillow or the artwork is missing the page points at the page's thumbnail instead, which is small but
still a picture. Both folders are build output and are not committed: the artwork is not in this
repository (see CONTRIBUTING.md). Netlify runs this after import-assets.py.

The pages are marked noindex. They are doors, not content.
"""
from pathlib import Path
from html import escape
import json, sys

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
HOST = 'https://chromalie.page'
NAMES = {'flowers': 'Petal stories', 'owls': 'Keepers of the night', 'geometric': 'The pattern atelier',
         'butterflies': 'On gossamer wings', 'space': 'Starlight wanderers', 'cars': 'Sunday drives',
         'dragons': 'Here be dragons', 'cats': 'Velvet paws', 'india': 'Around India', 'festivals': 'Festivals of India',
         'holidays': 'Christmas and New Year'}

try:
    from PIL import Image
except Exception:
    Image = None

def card(page):
    """The 1200x630 preview, or None when it cannot be drawn."""
    source = DIST / page['image']
    if Image is None or not source.is_file():
        return None
    target = DIST / 'share' / f"{page['id']}.jpg"
    art = Image.open(source).convert('RGB')
    art.thumbnail((1100, 570))
    sheet = Image.new('RGB', (1200, 630), '#f1efe8')
    paper = Image.new('RGB', (art.width + 24, art.height + 24), 'white')
    paper.paste(art, (12, 12))
    sheet.paste(paper, ((1200 - paper.width) // 2, (630 - paper.height) // 2))
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target, 'JPEG', quality=82, optimize=True)
    return f'{HOST}/share/{target.name}', 1200, 630

def main():
    catalog = json.loads((DIST / 'catalog.json').read_text())
    out = DIST / 'page'
    out.mkdir(exist_ok=True)
    for old in out.glob('*.html'):
        old.unlink()
    drawn = 0
    for page in catalog['pages']:
        name = page.get('name') or page['title']
        series = f"{NAMES.get(page['book'], page['book'])} · {page['number']:02d}"
        title = f'{name} · a colouring page on Chromalie'
        words = f"{name}, from {series}. {page.get('shapes', 0)} shapes to colour, free, in your browser. No account."
        made = card(page)
        if made:
            image, width, height = made
            drawn += 1
        else:
            image, width, height = f"{HOST}/{page['thumb']}", 270, 270
        here, there = f"{HOST}/page/{page['id']}", f"{HOST}/#page/{page['id']}"
        (out / f"{page['id']}.html").write_text(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{escape(title)}</title><meta name="robots" content="noindex"><meta name="description" content="{escape(words)}">'
            f'<link rel="canonical" href="{HOST}/"><meta property="og:type" content="website"><meta property="og:site_name" content="Chromalie">'
            f'<meta property="og:url" content="{here}"><meta property="og:title" content="{escape(title)}"><meta property="og:description" content="{escape(words)}">'
            f'<meta property="og:image" content="{image}"><meta property="og:image:width" content="{width}"><meta property="og:image:height" content="{height}">'
            f'<meta property="og:image:alt" content="{escape(name)}, a colouring page"><meta name="twitter:card" content="summary_large_image">'
            f'<meta http-equiv="refresh" content="0;url={there}"><script>location.replace({json.dumps(there)});</script></head>'
            f'<body><p><a href="{there}">Colour {escape(name)} on Chromalie</a></p></body></html>\n')
    print(f"{len(catalog['pages'])} share pages written; {drawn} with a drawn preview, {len(catalog['pages']) - drawn} pointing at a thumbnail.")
    if '--require-previews' in sys.argv and drawn != len(catalog['pages']):
        sys.exit('Some previews could not be drawn.')

if __name__ == '__main__':
    main()
