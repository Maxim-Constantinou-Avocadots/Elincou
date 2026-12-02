"""Derive up to four headline figures per product from its own specifications (no new facts)."""
import json, re

PRIORITY = [  # (label shown, spec-label pattern)
    ("Throughput", r"^(chemistry )?throughput|maximum throughput|^hematology analysis|^test throughput|^throughput cd \(|^can process"),
    ("Sample volume", r"minimum (blood|sample) volume|^sample volume$|sample volume whole blood cbc \(|minimum sample volume required"),
    ("Capacity", r"sample capacity|^capacity$|^sample positions|^number of samples|^test capacity|^number of modules|reaction sites|tube slots|slide capacity"),
    ("Time to result", r"time to result"),
    ("Parameters", r"^parameters \(whole blood\)|reportable parameters \(whole blood"),
    ("Reagent positions", r"^reagent positions?$|reagent capacity|reagent tray"),
    ("Footprint", r"^footprint$"),
    ("Weight", r"^weight"),
]
NUM = r"(?:≤|≥|<|>|~)?\s?\d[\d.,]*(?:\s?[-–~]\s?\d[\d.,]*)?"

def unit_from_label(spec_label):
    m = re.search(r"\(([^)]+)\)\s*$", spec_label)
    if m and not re.search(r"/|whole|body", m.group(1), re.I) or (m and "/" in m.group(1) and "hour" in m.group(1)):
        return m.group(1)
    base = re.sub(r"\(.*?\)", "", spec_label).strip().lower()
    base = re.sub(r"^number of ", "", base)
    return {"sample capacity": "samples", "capacity": "", "test capacity": "tests"}.get(base, base)

def figure(label, spec_label, value):
    first = value.split("\n")[0].strip()
    if re.match(r"^[A-Z]{2,}[-\w]*\s?\w*:", first):   # per-model lines ("BC-700: 80")
        nums = {re.sub(r"^[^:]+:\s*", "", l).strip() for l in value.split("\n")}
        if len(nums) != 1:
            return None
        first = nums.pop()
    m = re.search(NUM, first)
    if not m:
        return None
    qualifier = "Up to " if re.search(r"\bup to\s*$", first[:m.start()], re.I) else ""
    num = m.group(0).replace(" ", "")
    rest = first[m.end():].strip()
    unit = re.split(r"[(,;]|\swith\s|\bw/|\sper\s|\bfor\b|\band\b", rest)[0].strip().rstrip(".")
    if label == "Weight":
        pm = re.match(r"±\s?([\d.]+)\s?kg", unit)
        if pm:
            num, unit = f"{num} ± {pm.group(1)}", "kg"
        elif not unit or unit.lower().startswith("kg"):
            unit = "kg"
    if not unit:
        unit = unit_from_label(spec_label)
    if len(unit) > 24:
        unit = unit[:24].rsplit(" ", 1)[0]
    unit = re.sub(r"\s*\+$", "", unit).replace("m2", "m²").replace("μl", "μL").replace("µL", "μL")
    if re.match(r"^\+\d", unit):          # "33 +10" → value "33+10"
        num, unit = num + unit.split()[0], unit_from_label(spec_label)
    clean = re.sub(r"\s*\(.*?\)", "", spec_label).strip()
    shown = clean[:1].upper() + clean[1:] if len(clean) <= 22 else label
    if shown[1:] == shown[1:].upper() or re.search(r"[A-Z]{2,}", shown) is None:
        shown = shown[:1] + shown[1:].lower()
    if unit.lower() == shown.lower():
        unit = ""
    return {"value": qualifier + num, "unit": unit, "label": shown}

def derive(product):
    specs = product["specifications"]
    out, used = [], set()
    models = next((s["value"] for s in specs if s["label"].lower() == "models"), "")
    if models:
        out.append({"value": str(len([m for m in models.split(",") if m.strip()])), "unit": "models", "label": "In the series"})
    for label, pat in PRIORITY:
        if len(out) >= 4:
            break
        for s in specs:
            if s["label"] in used or not re.search(pat, s["label"], re.I):
                continue
            f = figure(label, s["label"], s["value"])
            if f:
                out.append(f); used.add(s["label"]); break
    return out if len(out) >= 2 else []

if __name__ == "__main__":
    P = json.load(open("products.json"))
    for p in P:
        p["highlights"] = derive(p)
        print(f"{p['title']:24s}", " | ".join(f"{h['value']} {h['unit']} ({h['label']})" for h in p["highlights"]))
    json.dump(P, open("products.json", "w"), indent=1, ensure_ascii=False)
