"""Add Open Graph and Twitter card tags to every page that isn't a product detail page.

    python3 scripts/build-social.py        # run after scripts/build-products.py

Product pages get their own tags (with the product photo) from build-products.py. Every other page
gets og:title / og:description from its <title> and meta description, and the Elincou share image
(hosted on Wix Media, so it works on any domain). Safe to run repeatedly: existing og:/twitter: tags
are replaced, not duplicated.
"""
import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
SHARE_IMAGE = "https://static.wixstatic.com/media/2ea7da_2dcfb434eb0c441d93308b1d752ddb54~mv2.jpg"
SOCIAL_TAG = re.compile(r'<meta (?:property="og:[^"]*"|name="twitter:[^"]*")[^>]*>')


def social_tags(title, description, image=SHARE_IMAGE, kind="website"):
    esc = lambda s: html.escape(s, quote=True)
    tags = [f'<meta property="og:type" content="{kind}">', f'<meta property="og:site_name" content="Elincou">',
            f'<meta property="og:title" content="{esc(title)}">']
    if description:
        tags.append(f'<meta property="og:description" content="{esc(description)}">')
    tags += [f'<meta property="og:image" content="{esc(image)}">', '<meta property="og:image:width" content="1200">',
             '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">']
    return "".join(tags)


def main():
    count = 0
    for page in sorted(DIST.rglob("index.html")):
        text = page.read_text(encoding="utf-8")
        if 'id="product-data"' in text:  # product detail pages: handled by build-products.py
            continue
        title = re.search(r"<title>(.*?)</title>", text, re.S)
        desc = re.search(r'<meta name="description" content="([^"]*)">', text)
        tags = social_tags(html.unescape(title[1]).strip() if title else "Elincou",
                           html.unescape(desc[1]) if desc else "")
        text = SOCIAL_TAG.sub("", text).replace("</head>", tags + "</head>", 1)
        page.write_text(text, encoding="utf-8")
        count += 1
    print(f"Social tags on {count} pages.")


if __name__ == "__main__":
    main()
