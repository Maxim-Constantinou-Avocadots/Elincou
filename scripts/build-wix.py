"""Prepare the static Elincou frontend for Wix, which serves explicit file paths."""

import re
import shutil
from hashlib import sha256
from html import escape
from os import environ
from pathlib import Path
from urllib.parse import urlsplit

root = Path(__file__).resolve().parents[1]
source = root / "dist"
output = root / ".wix-dist"

canonical_origin = environ.get(
    "ELINCOU_CANONICAL_ORIGIN", "https://elincou-remake-avocadots-0e09.wix-site-host.com"
).rstrip("/")
origin = urlsplit(canonical_origin)
if origin.scheme != "https" or not origin.hostname or origin.username is not None or (
    origin.path or origin.query or origin.fragment
):
    raise SystemExit("ELINCOU_CANONICAL_ORIGIN must be an HTTPS origin without a path, query, or fragment.")

routes = {
    "/" + page.parent.relative_to(source).as_posix() + "/"
    for page in source.rglob("index.html")
    if page.parent != source
}

if not (source / "index.html").is_file() or not routes:
    raise SystemExit("Expected the Elincou static site in dist/.")

if output.exists():
    shutil.rmtree(output)
shutil.copytree(source, output)

# Version shared assets so Wix cannot serve an older cached copy.
asset_versions = {
    "/" + name: sha256((source / name).read_bytes()).hexdigest()[:12]
    for name in (
        "about-us/about.css",
        "buttons.css",
        "homepage.css",
        "page-entry.js",
        "products.css",
        "products/product.css",
        "products/product.js",
    )
}

# Keep page queries and fragments. Other asset links and external URLs stay as authored.
href = re.compile(r'(\bhref\s*=\s*)(["\'])(/[^"\'?#]*)([^"\']*)\2', re.IGNORECASE)


shared_script = re.compile(
    r'(<script\b[^>]*?\ssrc\s*=\s*)(["\'])(/(?:page-entry\.js|products/product\.js))(?:\?v=[^"\'&#]+)?\2',
    re.IGNORECASE,
)
canonical_link = re.compile(r'<link\b(?=[^>]*\srel\s*=\s*(["\'])canonical\1)[^>]*>', re.IGNORECASE)


def version_script(match):
    attribute, quote, path = match.groups()
    return f"{attribute}{quote}{path}?v={asset_versions[path]}{quote}"


def resolve_href(match):
    attribute, quote, path, suffix = match.groups()
    if path in asset_versions and re.fullmatch(r"(?:\?v=[^&#]+)?", suffix):
        return f"{attribute}{quote}{path}?v={asset_versions[path]}{quote}"
    route = path.rstrip("/") + "/"
    if route not in routes:
        return match[0]
    return f"{attribute}{quote}{route}index.html{suffix}{quote}"


for page in output.rglob("*.html"):
    html = page.read_text(encoding="utf-8")
    html = href.sub(resolve_href, html)
    if page.name == "index.html":
        path = "/" if page.parent == output else "/" + page.relative_to(output).as_posix()
        canonical = f'<link rel="canonical" href="{escape(canonical_origin + path, quote=True)}">'
        html = canonical_link.sub("", html).replace("</head>", canonical + "</head>", 1)
    page.write_text(shared_script.sub(version_script, html), encoding="utf-8")

print(f"Prepared {len(routes) + 1} pages in {output.name}/.")
