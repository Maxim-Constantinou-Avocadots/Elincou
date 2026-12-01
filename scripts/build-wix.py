"""Prepare the static Elincou frontend for Wix, which serves explicit file paths."""

import re
import shutil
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

# Keep queries and fragments. External URLs and asset links keep their original paths.
href = re.compile(r'(\bhref\s*=\s*)(["\'])(/[^"\'?#]*)([^"\']*)\2', re.IGNORECASE)


def explicit_page(match):
    attribute, quote, path, suffix = match.groups()
    route = path.rstrip("/") + "/"
    if route not in routes:
        return match[0]
    return f"{attribute}{quote}{route}index.html{suffix}{quote}"


for page in output.rglob("*.html"):
    html = page.read_text(encoding="utf-8")
    page.write_text(href.sub(explicit_page, html), encoding="utf-8")

print(f"Prepared {len(routes) + 1} pages in {output.name}/.")
