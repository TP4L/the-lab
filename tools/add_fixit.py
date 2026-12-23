#!/usr/bin/env python3
"""Add the "Fix it" situations to a Coach Studio content pack.

    python3 tools/add_fixit.py <dir> [lab-pack.json]

<dir> holds parse_framework.py, framework/*.md, situations.json, expansion.json
and catalogue.js. The Contact family is left out: it is not pickleball. The
pack is git-ignored because the framework is not public.
"""
import importlib.util, json, pathlib, re, sys

if len(sys.argv) < 2:
    sys.exit(__doc__)
src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else root / "public/coach-studio/content/lab-pack.json"
SKIP = {"contact"}

spec = importlib.util.spec_from_file_location("parse_framework", src / "parse_framework.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
frame, problems = mod.parse()
if problems:
    sys.exit("\n".join(problems))
sits = json.loads((src / "situations.json").read_text(encoding="utf-8"))["situations"]
extra = json.loads((src / "expansion.json").read_text(encoding="utf-8"))
cat_js = re.search(r"=(\{.*\});", (src / "catalogue.js").read_text(encoding="utf-8"), re.S).group(1)
cat_data = json.loads(cat_js)
drills = {d["id"]: d for d in cat_data["drills"]}
drills.update({n["id"]: {"name": n["name"], "how": n["use"]} for n in cat_data["names"]})

fams = [f for f in frame["families"] if f["fam"] not in SKIP]
cats = [{**c, "fam": f["fam"]} for f in fams for g in f["groups"] for c in g["cats"]]
ids = {c["id"] for c in cats}
for c in cats:
    c["sw"] = [s for s in c["sw"] if s["to"] in ids]
items = [{**s, **extra[s["id"]]} for s in sits if s["fam"] not in SKIP]
have = {s["id"] for s in items}
for s in items:
    if s["cat"] not in ids:
        sys.exit(f"{s['id']}: unknown category {s['cat']}")
    s["links"] = [l for l in s["links"] if l["cat"] in ids]
    if s.get("swTo") not in have:
        s.pop("swTo", None)
used = sorted({a for s in items for a in s["acts"] if a in drills})
missing = {a for s in items for a in s["acts"]} - set(drills)
phrases = [{**p, "hits": [h for h in p["hits"] if h["cat"] in ids]} for p in frame["phrases"]]

CROP = {"x": -1, "y": 17.6, "w": 22, "h": 21.6}

# Court pictures drawn for a situation: "observation" above the "call", on your half of the court.
def pl(x, y, label, tone="ink"):
    return {"k": "player", "x": x, "y": y, "label": label, "tone": tone}
def go(kind, a, b, tone):
    return {"k": kind, "a": {"x": a[0], "y": a[1]}, "b": {"x": b[0], "y": b[1]}, "tone": tone}
PICS = {"caught-halfway": {"playerTitle": "Move together", "pics": [
    {"see": "They can hit down", "call": "Hold", "diagram": {"crop": CROP, "items": [
        pl(6, 34.5, "YOU"), pl(14, 34.5, "P"), pl(10, 19.4, "X", "khaki"), go("ball", (10, 20.8), (10, 33.5), "rust")]}},
    {"see": "It sits up", "call": "Close together", "diagram": {"crop": CROP, "items": [
        pl(6, 30.6, "YOU"), pl(14, 30.6, "P"), pl(10, 19.4, "X", "khaki"),
        go("move", (6, 37.5), (6, 32.2), "ink"), go("move", (14, 37.5), (14, 32.2), "ink"),
        {**go("ball", (10, 20.8), (10, 27.6), "rust"), "c": {"x": 12.4, "y": 24.4}}]}}]}}
for s in items:
    s.update(PICS.get(s["id"], {}))

pack = json.loads(out.read_text(encoding="utf-8"))
pack["fixit"] = {"families": [{"id": f["fam"], "name": f["name"]} for f in fams], "cats": cats, "phrases": phrases,
                 "items": items, "drills": {a: {k: drills[a].get(k, "") for k in ("name", "setup", "how")} for a in used}}
out.write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{out}  {len(items)} situations, {len(cats)} categories, {len(phrases)} phrases, {len(used)} drills; drills not found: {sorted(missing) or 'none'}")
