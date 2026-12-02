"""Turn the old Wix Studio "Products" CSV export into clean records for the new Products collection.

Rules: only facts already in the export; legacy WordPress fields, import notes and the mis-pointed
"Video Link" column are dropped; Chorus Evo's unverified benefit/repeater fields are not imported.
"""
import csv
import html
import json
import re
import sys
from urllib.parse import urlparse, parse_qs

SRC = "products.csv"
OUT = "products.json"

# Current catalogue order (dist/products/index.html), used as the initial sort order.
ORDER = ['VES-MATIC MINI-CUBE', 'BC-6000', 'Infinity 48S', 'BC-7600 Series', 'TDR-Z200 Turbidimeter',
         'BC-6800 Plus', 'EU 5600 Pro/5300 Pro', 'AF-300', 'HELIA', 'CX-9000 Series', 'CL-2000i', 'CAL-9000',
         'CL-960i', 'AP-100', 'HELMED', 'CAL-8000', 'Chorus TRIO', 'CX-6000 Series', 'GeneXpert System',
         'HELIOS', 'BC-700 Series', 'CAL-6000', 'Cl-8000i', 'BC-5150', 'BS-240/BS-240Pro', 'BS-600M',
         'VES-MATIC CUBE 30 TOUCH', 'VES-MATIC 5', 'BC-6200', 'CL-2600i', 'BS-430', 'M680', 'Chorus Evo',
         'BS-1000M', 'Automated Liquid Handler']

MANUFACTURERS = {"mindray": "Mindray", "diesse": "DIESSE", "aesku": "AESKU", "cepheid": "Cepheid"}
MINDRAY_LOGO = "wix:image://v1/2ea7da_ae21129ee76342d2a4feb98f0f18d254~mv2.png/mindray-logo.png"

TITLE_FIXES = {"Cl-8000i": "CL-8000i"}
# The export leaves BC-6000 without a category; the live catalogue lists it under Hematology.
DISCIPLINE_FIXES = {"BC-6000": "Hematology"}
TEXT_FIXES = [("Singe-use", "Single-use"), ("360o", "360°"), ("easy of use", "ease of use"),
              ("increment of 0.1μ\u0000", "increment of 0.1μL")]


def jload(value, default):
    try:
        return json.loads(value) if value and value.strip() else default
    except json.JSONDecodeError:
        return default


def fix(text):
    for a, b in TEXT_FIXES:
        text = text.replace(a, b)
    return text


def slugify(title):
    s = title.lower().replace("+", " plus ")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return re.sub(r"-{2,}", "-", s)


ALLOWED = {"p", "strong", "em", "b", "i", "sup", "sub", "ul", "ol", "li", "br"}


def clean_html(raw):
    """Keep a small, safe subset of tags; drop classes/styles, empty paragraphs and stray fragments."""
    if not raw:
        return ""
    s = raw.replace("&nbsp;", " ").replace(" ", " ")
    s = re.sub(r"<(/?)([a-zA-Z0-9]+)[^>]*?(/?)>", lambda m: f"<{m.group(1)}{m.group(2).lower()}{m.group(3)}>"
               if m.group(2).lower() in ALLOWED else "", s)
    s = s.replace("<b>", "<strong>").replace("</b>", "</strong>").replace("<i>", "<em>").replace("</i>", "</em>")
    s = re.sub(r"<br\s*/?>", "<br>", s)
    s = re.sub(r"<p>\s*(<br>)?\s*</p>", "", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s*</p>\s*<p>\s*", "</p><p>", s).strip()
    return fix(s)


def strip_tags(raw):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))).strip()


def youtube(url):
    if not url:
        return ""
    url = html.unescape(url.strip())
    if not url.startswith("http"):
        url = "https://www." + url.lstrip("/")
    q = parse_qs(urlparse(url).query)
    vid = (q.get("v") or [""])[0]
    return f"https://www.youtube.com/watch?v={vid}" if vid else ""


def wix_id(uri):
    m = re.search(r"(2ea7da_[0-9a-f]+~mv2\.[a-z]+)", uri or "")
    return m.group(1) if m else ""


def main():
    rows = list(csv.DictReader(open(SRC, encoding="utf-8-sig")))
    out = []
    for r in rows:
        title = TITLE_FIXES.get(r["Title"].strip(), r["Title"].strip())
        site = (r["Manufacturer Website"] or "").strip()
        host = urlparse(site).netloc.lower()
        manufacturer = next((name for key, name in MANUFACTURERS.items() if key in host), "")

        gallery_raw = jload(r["Product Gallery"], [])
        gallery = []
        for g in gallery_raw:
            src = g.get("src", "")
            w = int((re.search(r"originWidth=(\d+)", src) or [0, 0])[1])
            if w and w < 500:  # series-table thumbnails (e.g. 252 px) are too small to show large
                continue
            gallery.append({"type": "image", "src": src, "title": title, "description": ""})
        main_id = wix_id(r["Main Image"])
        main_image = next((g["src"] for g in gallery if wix_id(g["src"]) == main_id), gallery[0]["src"] if gallery else "")

        specs = []
        for s in jload(r["Specifications Array"], []):
            label = fix((s.get("title") or "").strip())
            value = fix((s.get("description") or "").strip())
            if label and value:
                specs.append({"label": label, "value": value})

        logo = r["Manufacturer Logo"].strip()
        if logo:
            logo = f"wix:image://v1/{wix_id(logo)}/{manufacturer.lower()}-logo.png"
        elif manufacturer == "Mindray":
            logo = MINDRAY_LOGO

        overview = clean_html(r["Additional Information"]) or ""
        intro = fix(strip_tags(r["Hero Description"]) or strip_tags(r["Description"]))
        if not overview:  # e.g. Automated Liquid Handler: overview = Product Overview minus its intro
            paras = re.findall(r"<p>.*?</p>", clean_html(r["Product Overview"]))
            if not intro and paras:
                intro = strip_tags(paras[0])
            if intro and paras and strip_tags(paras[0]) == intro:
                paras = paras[1:]
            overview = "".join(paras)

        category = DISCIPLINE_FIXES.get(title) or (jload(r["Categories"], []) or jload(r["Tags"], []) or [""])[0]
        install = (jload(r["Installation Types"], []) or [""])[0]
        video = (r["External Video"] or "").strip()

        out.append({
            "_id": r["ID"],
            "title": title,
            "slug": slugify(title),
            "discipline": category,
            "installation": install,
            "manufacturer": manufacturer,
            "manufacturerLogo": logo,
            "manufacturerUrl": site,
            "cardDescription": fix(r["Card Description"].strip()),
            "intro": intro,
            "overview": overview,
            "mainImage": main_image,
            "gallery": gallery,
            "specifications": specs,
            "youtubeUrl": youtube(r["YouTube Video"]),
            "videoUrl": video if video.startswith("http") else "",
            "relatedProducts": jload(r["Related Products"], []),
            "sortOrder": ORDER.index(r["Title"].strip()) + 1,
        })
    # A manufacturer's logo is only attached to some of its products in the export; share it.
    logos = {p["manufacturer"]: p["manufacturerLogo"] for p in out if p["manufacturerLogo"]}
    for p in out:
        p["manufacturerLogo"] = p["manufacturerLogo"] or logos.get(p["manufacturer"], "")
    out.sort(key=lambda p: p["sortOrder"])
    ids = {p["_id"] for p in out}
    for p in out:
        p["relatedProducts"] = [i for i in p["relatedProducts"] if i in ids and i != p["_id"]]
    json.dump(out, open(OUT, "w"), indent=1, ensure_ascii=False)
    print(len(out), "products written")


if __name__ == "__main__":
    sys.exit(main())
