#!/usr/bin/env python3
"""Build the private content pack for public/coach-studio.

    python3 tools/build_coach_pack.py <LAB_App_Package dir> [out.json] [byline]

Bundles data/lab-content.json and the 11 court photos (read out of
pdf/LAB_RightHanded_Guide.pdf with poppler's pdfimages) into one JSON file.
The default output is git-ignored: this repository is public.
"""
import base64, json, pathlib, subprocess, sys, tempfile

if len(sys.argv) < 2:
    sys.exit(__doc__)
src = pathlib.Path(sys.argv[1])
root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else root / "public/coach-studio/content/lab-pack.json"

pack = json.loads((src / "data/lab-content.json").read_text(encoding="utf-8"))
pack.update(kind="lab-pack", packVersion=1, photos={}, byline=sys.argv[3] if len(sys.argv) > 3 else "")
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["pdfimages", "-j", str(src / "pdf/LAB_RightHanded_Guide.pdf"), f"{tmp}/p"], check=True)
    photos = sorted(pathlib.Path(tmp).glob("*.jpg"))
    drills = pack["right_handed"]["drills"]
    if len(photos) != len(drills):
        sys.exit(f"expected {len(drills)} photos, found {len(photos)}")
    for drill, photo in zip(drills, photos):
        pack["photos"]["rh-" + drill["id"]] = "data:image/jpeg;base64," + base64.b64encode(photo.read_bytes()).decode()
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(pack, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{out}  {out.stat().st_size // 1024} KB  {len(photos)} photos")
