"""Offline icon lookup from the bundled Iconify JSON packs (Lucide, Logos, Simple Icons)."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

ICON_DIR = Path(__file__).parent / "static" / "icons"
PACKS = ("lucide", "logos", "simple-icons")
ALIASES = {"si": "simple-icons", "simple": "simple-icons", "logo": "logos"}


@lru_cache(maxsize=None)
def _pack(name: str) -> dict:
    path = ICON_DIR / f"{name}.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def resolve(full: str) -> dict | None:
    """'lucide:server' -> {'body', 'width', 'height'} or None. A bare name searches every pack."""
    full = full.strip()
    if ":" in full:
        prefix, name = full.split(":", 1)
        packs = [ALIASES.get(prefix, prefix)]
    else:
        name, packs = full, list(PACKS)
    for p in packs:
        data = _pack(p)
        if not data:
            continue
        icons, aliases = data.get("icons", {}), data.get("aliases", {})
        key = name
        hops = 0
        while key not in icons and key in aliases and hops < 5:
            key = aliases[key]["parent"]
            hops += 1
        icon = icons.get(key)
        if icon:
            return {
                "body": icon["body"],
                "width": icon.get("width", data.get("width", 24)),
                "height": icon.get("height", data.get("height", 24)),
                "left": icon.get("left", 0),
                "top": icon.get("top", 0),
            }
    return None


def resolve_many(names: list[str]) -> dict:
    out = {}
    for n in names[:200]:
        icon = resolve(n)
        if icon:
            out[n] = icon
    return out


def search(query: str, limit: int = 60) -> list[str]:
    q = query.strip().lower()
    if not q:
        return []
    hits: list[tuple[int, str]] = []
    for p in PACKS:
        data = _pack(p)
        for name in list(data.get("icons", {})) + list(data.get("aliases", {})):
            if q in name:
                hits.append((0 if name == q else 1 if name.startswith(q) else 2, f"{p}:{name}"))
    hits.sort(key=lambda h: (h[0], len(h[1])))
    return [h[1] for h in hits[:limit]]
