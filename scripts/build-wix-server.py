"""Generate the HTML and assets used by the Wix server build."""

import json
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

root = Path(__file__).resolve().parents[1]
source = root / ".wix-dist"
hosting = root / "hosting"
assets = hosting / "public"
generated = hosting / "src" / "generated"

subprocess.run([sys.executable, root / "scripts" / "build-wix.py"], check=True)

if assets.exists():
    shutil.rmtree(assets)
generated.mkdir(parents=True, exist_ok=True)

class PageMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonical = None
        self.noindex = False

    def handle_starttag(self, tag, attributes):
        attributes = dict(attributes)
        if tag == "link" and attributes.get("rel") == "canonical":
            self.canonical = attributes["href"]
        if tag == "meta" and attributes.get("name", "").lower() == "robots":
            self.noindex = "noindex" in attributes.get("content", "").lower().replace(",", " ").split()


pages = {}
page_registry = []
for path in sorted(source.rglob("*")):
    if not path.is_file():
        continue
    relative = path.relative_to(source)
    if path.suffix == ".html":
        html = path.read_text(encoding="utf-8")
        pages["/" + relative.as_posix()] = html
        if path.name == "index.html":
            metadata = PageMetadata()
            metadata.feed(html)
            if metadata.canonical and not metadata.noindex:
                page_registry.append({
                    "path": urlsplit(metadata.canonical).path,
                    "srcFilePath": "dist/" + relative.as_posix(),
                    "static": True,
                })
    else:
        destination = assets / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)

if not {"/index.html", "/404.html"}.issubset(pages):
    raise SystemExit("Elincou's homepage and 404 page are required.")

(generated / "pages.json").write_text(json.dumps(pages, ensure_ascii=False), encoding="utf-8")

# Wix generates its own sitemap using the published page registry.
registry = assets / "_wix" / "pages.json"
registry.parent.mkdir(parents=True, exist_ok=True)
registry.write_text(json.dumps(page_registry, indent=2) + "\n", encoding="utf-8")
