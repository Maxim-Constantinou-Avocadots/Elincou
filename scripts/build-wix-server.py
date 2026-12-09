"""Generate the HTML and assets used by the Wix server build."""

import json
import shutil
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / ".wix-dist"
hosting = root / "hosting"
assets = hosting / "public"
generated = hosting / "src" / "generated"

subprocess.run([sys.executable, root / "scripts" / "build-wix.py"], check=True)

if assets.exists():
    shutil.rmtree(assets)
generated.mkdir(parents=True, exist_ok=True)

pages = {}
for path in sorted(source.rglob("*")):
    if not path.is_file():
        continue
    relative = path.relative_to(source)
    if path.suffix == ".html":
        pages["/" + relative.as_posix()] = path.read_text(encoding="utf-8")
    else:
        destination = assets / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)

if not {"/index.html", "/404.html"}.issubset(pages):
    raise SystemExit("Elincou's homepage and 404 page are required.")

(generated / "pages.json").write_text(json.dumps(pages, ensure_ascii=False), encoding="utf-8")
