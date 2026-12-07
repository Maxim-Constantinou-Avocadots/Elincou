"""Build the product pages and the catalogue from the Products CMS snapshot.

    python3 scripts/build-products.py            # uses data/products.json
    python3 scripts/build-social.py              # then: social tags on the other pages

data/products.json is a snapshot of the Wix "Products" collection (same field keys). Each product
gets dist/products/<slug>/index.html with its SEO head, structured data, a no-JS fallback and the
snapshot the page renders from; at runtime the page refreshes from the live collection, so edits in
the Wix dashboard show without a rebuild. A product added in the dashboard needs a rebuild (and a
publish) to get its own page; until then the catalogue lists it with an enquiry link.
"""
import html
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
DATA = ROOT / "data" / "products.json"
CATALOGUE = DIST / "products" / "index.html"
VERSION = "20261207-4"  # bump for product detail asset changes
CATALOGUE_CSS_VERSION = "20261207-1"

SHARE_IMAGE = "https://static.wixstatic.com/media/2ea7da_2dcfb434eb0c441d93308b1d752ddb54~mv2.jpg"
ESC = lambda s: html.escape(str(s or ""), quote=True)


def image_url(src, w=900, h=None):
    m = re.match(r"^wix:image://v1/([^/#]+)", src or "")
    if not m:
        return src or ""
    return f"https://static.wixstatic.com/media/{m[1]}/v1/fit/w_{w},h_{h or w},q_95/{m[1]}"


def strip_tags(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def pad(n):
    return f"{n:02d}"


ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12h15M13 6l6 6-6 6"/></svg>'
PLACEHOLDER = '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#el-symbol-art"></use></svg>'


def card(p, index):
    """Mirrors cardHTML() in dist/js/products-shared.js."""
    tags = "".join(f"<span>{ESC(t)}</span>" for t in (p.get("discipline"), p.get("installation")) if t)
    art = (f'<img src="{ESC(image_url(p["mainImage"], 700, 620))}" alt="" loading="lazy" width="700" height="620">'
           if p.get("mainImage") else PLACEHOLDER)
    return f"""<article class="catalogue-card">
    <div class="catalogue-card__art"><span class="catalogue-card__idx" aria-hidden="true">P.{pad(index)}</span>{art}</div>
    <div class="catalogue-card__body">
      {f'<div class="catalogue-card__tags">{tags}</div>' if tags else ""}
      <h3>{ESC(p["title"])}</h3>
      {f'<p>{ESC(p["cardDescription"])}</p>' if p.get("cardDescription") else ""}
      <a href="/products/{p["slug"]}/" aria-label="Explore instrument: {ESC(p["title"])}" class="catalogue-card__cta">Explore instrument <span class="catalogue-card__arrow" aria-hidden="true">{ARROW}</span></a>
    </div>
  </article>"""


SLIM = ["title", "slug", "discipline", "installation", "cardDescription", "mainImage", "sortOrder"]


def slim(p):
    return {k: p.get(k, "") for k in SLIM}


def json_script(obj, element_id):
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'<script type="application/json" id="{element_id}">{text}</script>'


def related_for(p, by_id, products):
    picks = [by_id[i] for i in p.get("relatedProducts", []) if i in by_id]
    if not picks:  # nothing curated: other instruments in the same discipline
        picks = [o for o in products if o is not p and o.get("discipline") and o.get("discipline") == p.get("discipline")][:3]
    return [slim(o) for o in picks]


def noscript(p):
    specs = "".join(f"<tr><th>{ESC(s['label'])}</th><td>{ESC(s['value']).replace(chr(10), '<br>')}</td></tr>"
                    for s in p.get("specifications", []))
    return f"""<noscript><div class="ip-noscript">
      <p><a href="/products/">Products</a> / {ESC(p.get("discipline"))}</p>
      <h1>{ESC(p["title"])}</h1>
      {f'<p>{ESC(p["intro"])}</p>' if p.get("intro") else ""}
      {f'<img src="{ESC(image_url(p["mainImage"], 900))}" alt="{ESC(p["title"])}">' if p.get("mainImage") else ""}
      {p.get("overview", "")}
      {f'<h2>Specifications</h2><table>{specs}</table>' if specs else ""}
      <p><a href="mailto:hello@elincou.com?subject={ESC(p["title"])}%20enquiry">Request a quote: hello@elincou.com</a></p>
    </div></noscript>"""


# Shorter meta descriptions for products whose card text runs past 160 characters (card text unchanged).
SEO_DESCRIPTIONS = {k: v for k, v in json.loads((ROOT / "data" / "seo-descriptions.json").read_text()).items() if not k.startswith("_")}


def product_head(head, p):
    desc = p.get("cardDescription") or p.get("intro") or ""
    meta_desc = SEO_DESCRIPTIONS.get(p["slug"], desc)
    title = f'{p["title"]} — {p["discipline"] + " | " if p.get("discipline") else ""}Elincou'
    head = re.sub(r"<title>.*?</title>", f"<title>{ESC(title)}</title>", head)
    head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{ESC(meta_desc)}">', head)
    head = re.sub(r'<link rel="stylesheet" href="/products\.css[^"]*">', "", head)
    head = re.sub(r'<script[^>]*src="/products\.js[^"]*"[^>]*></script>', "", head)  # catalogue script
    image = image_url(p.get("mainImage"), 1200, 1200)
    share_image = image or SHARE_IMAGE  # products without a photo still get a social image
    ld = {"@context": "https://schema.org", "@type": "Product", "name": p["title"], "description": desc,
          "category": p.get("discipline") or None, "image": image or None,
          "brand": {"@type": "Brand", "name": p["manufacturer"]} if p.get("manufacturer") else None,
          "manufacturer": {"@type": "Organization", "name": p["manufacturer"], "url": p.get("manufacturerUrl") or None}
          if p.get("manufacturer") else None}
    ld = {k: v for k, v in ld.items() if v}
    extra = (f'<meta property="og:type" content="product"><meta property="og:title" content="{ESC(p["title"])} — Elincou">'
             f'<meta property="og:description" content="{ESC(meta_desc)}">'
             + f'<meta property="og:image" content="{ESC(share_image)}"><meta name="twitter:card" content="summary_large_image">'
             + f'<link rel="stylesheet" href="/products.css?v={VERSION}"><link rel="stylesheet" href="/products/product.css?v={VERSION}">'
             + f'<script type="module" src="/products/product.js?v={VERSION}"></script>'
             + f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>')
    return head.replace("<noscript>", extra + "<noscript>", 1)


def main():
    products = sorted(json.loads(DATA.read_text()), key=lambda p: (p.get("sortOrder") or 9999, p["title"]))
    products = [p for p in products if p.get("title") and p.get("slug")]
    by_id = {p["_id"]: p for p in products if p.get("_id")}
    built = [p["slug"] for p in products]

    source = CATALOGUE.read_text()
    head_end = source.index("<main")
    main_end = source.index("</main>") + len("</main>")
    head, tail = source[:head_end], source[main_end:]
    # The catalogue's own social tags (from build-social.py) don't belong on product pages.
    head = re.sub(r'<meta (?:property="og:[^"]*"|name="twitter:[^"]*")[^>]*>', "", head)

    # Remove pages of products that are no longer in the snapshot.
    for folder in (DIST / "products").iterdir():
        if folder.is_dir() and (folder / "index.html").exists() and folder.name not in built:
            shutil.rmtree(folder)

    for i, p in enumerate(products, 1):
        data = dict(p)
        data["related"] = related_for(p, by_id, products)
        data.pop("relatedProducts", None)
        page_head = product_head(head, p).replace('class="home catalogue-page"', 'class="home catalogue-page product-page"')
        body = (f'<main id="top"><div id="product" class="ip" data-slug="{ESC(p["slug"])}">{noscript(p)}</div>'
                + json_script({"product": data, "index": i, "built": built}, "product-data") + "</main>")
        out = DIST / "products" / p["slug"] / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page_head + body + tail)

    # Catalogue: static cards (for crawlers and first paint), filters, counts and the snapshot.
    disciplines = sorted({p["discipline"] for p in products if p.get("discipline")})
    cards = "\n".join(
        f'            <li data-product data-category="{ESC(p.get("discipline"))}" data-installation="{ESC(p.get("installation"))}">\n'
        f"              {card(p, i)}\n            </li>" for i, p in enumerate(products, 1))
    page = source
    page = re.sub(r'(<ul class="catalogue-grid" id="catalogue-grid">).*?(</ul>)', lambda m: f"{m[1]}\n{cards}\n        {m[2]}", page, flags=re.S)
    options = "\n".join(f'            <label><input type="checkbox" name="discipline" value="{ESC(d)}">{ESC(d)}</label>' for d in disciplines)
    page = re.sub(r"(<legend>Discipline</legend>\n).*?(\n\s*</fieldset>)", lambda m: f"{m[1]}{options}{m[2]}", page, count=1, flags=re.S)
    page = re.sub(r'(<dt>Disciplines</dt><dd>)[^<]*(</dd>)', lambda m: f"{m[1]}{pad(len(disciplines))}{m[2]}", page)
    page = re.sub(r'(<dt>Instruments</dt><dd>)[^<]*(</dd>)', lambda m: f"{m[1]}{len(products)}{m[2]}", page)
    page = re.sub(r'(<p id="catalogue-count" role="status">)[^<]*', lambda m: f"{m[1]}{len(products)} instruments", page)
    page = re.sub(r'<script type="application/json" id="catalogue-data">.*?</script>', "", page, flags=re.S)
    page = page.replace("</main>", json_script({"products": [slim(p) for p in products], "built": built}, "catalogue-data") + "</main>", 1)
    page = re.sub(r'/products\.css\?v=[^"]*', f"/products.css?v={CATALOGUE_CSS_VERSION}", page)
    page = re.sub(r'<script src="/products\.js[^"]*"[^>]*></script>', f'<script type="module" src="/products.js?v={VERSION}"></script>', page)
    CATALOGUE.write_text(page)
    print(f"Built {len(products)} product pages and the catalogue ({len(disciplines)} disciplines).")


if __name__ == "__main__":
    main()
