"""Builds the share packs and the skill zip into dist/.

  python tools/build.py
"""
from __future__ import annotations

import json
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
sys.path.insert(0, str(ROOT / "app"))
from plainsight import __version__  # noqa: E402

SKIP = {"__pycache__", ".pytest_cache"}


def add_tree(z: zipfile.ZipFile, src: Path, arc: str, skip=lambda p: False):
    for p in sorted(src.rglob("*")):
        if any(part in SKIP for part in p.parts) or p.is_dir() or skip(p):
            continue
        z.write(p, f"{arc}/{p.relative_to(src).as_posix()}")


def pack(platform: str):
    out = DIST / f"Plainsight-{platform}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        add_tree(z, ROOT / "app", "Plainsight/app")
        add_tree(z, ROOT / "examples", "Plainsight/examples")
        for f in ("README.md", "LICENSE", "THIRD_PARTY.md"):
            z.write(ROOT / f, f"Plainsight/{f}")
        if platform == "windows":
            z.write(ROOT / "windows" / "install.ps1", "Plainsight/install.ps1")
            z.write(ROOT / "windows" / "Install Plainsight.cmd", "Plainsight/Install Plainsight.cmd")
        else:
            info = zipfile.ZipInfo("Plainsight/install.sh")
            info.external_attr = 0o755 << 16
            z.writestr(info, (ROOT / "mac" / "install.sh").read_bytes())
    return out


def skill():
    """The skill with its own copy of the renderer. Lucide plus the smaller technology logos only,
    to keep the upload small."""
    out = DIST / "plainsight-diagrams-skill.zip"
    tmp = DIST / "_skill"
    shutil.rmtree(tmp, ignore_errors=True)
    base = tmp / "plainsight-diagrams"
    shutil.copytree(ROOT / "skill" / "plainsight-diagrams", base)
    pkg = base / "scripts" / "plainsight"
    shutil.copytree(ROOT / "app" / "plainsight", pkg, ignore=shutil.ignore_patterns("__pycache__", "simple-icons*", "logos.json", "linework", "index.html", "icon*.png", "icon.ico"))
    logos = json.loads((ROOT / "app/plainsight/static/icons/logos.json").read_text())
    logos["icons"] = {k: v for k, v in logos["icons"].items() if len(v["body"]) < 8000}
    logos["aliases"] = {k: v for k, v in logos.get("aliases", {}).items() if v["parent"] in logos["icons"]}
    (pkg / "static/icons/logos.json").write_text(json.dumps(logos, separators=(",", ":")))
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        add_tree(z, base, "plainsight-diagrams")
    shutil.rmtree(tmp)
    return out


if __name__ == "__main__":
    DIST.mkdir(exist_ok=True)
    for p in (pack("windows"), pack("mac"), skill()):
        print(f"{p.relative_to(ROOT)}  {p.stat().st_size / 1e6:.1f} MB")
