"""Prepare the static Elincou frontend for Wix, which serves explicit file paths."""

import re
import shutil
from hashlib import sha256
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / "dist"
output = root / ".wix-dist"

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
    for name in ("buttons.css", "page-entry.js")
}

# Keep page queries and fragments. Other asset links and external URLs stay as authored.
href = re.compile(r'(\bhref\s*=\s*)(["\'])(/[^"\'?#]*)([^"\']*)\2', re.IGNORECASE)


shared_script = re.compile(r'(<script\b[^>]*?\ssrc\s*=\s*)(["\'])(/page-entry\.js)\2', re.IGNORECASE)


def version_script(match):
    attribute, quote, path = match.groups()
    return f"{attribute}{quote}{path}?v={asset_versions[path]}{quote}"


def resolve_href(match):
    attribute, quote, path, suffix = match.groups()
    if path == "/buttons.css" and not suffix:
        return f"{attribute}{quote}{path}?v={asset_versions[path]}{quote}"
    route = path.rstrip("/") + "/"
    if route not in routes:
        return match[0]
    return f"{attribute}{quote}{route}index.html{suffix}{quote}"


for page in output.rglob("*.html"):
    html = page.read_text(encoding="utf-8")
    html = href.sub(resolve_href, html)
    page.write_text(shared_script.sub(version_script, html), encoding="utf-8")

print(f"Prepared {len(routes) + 1} pages in {output.name}/.")
