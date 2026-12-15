"""Clearflow command line.

  clearflow                      open the editor
  clearflow edit FILE.mmd        open a file in the editor (Save writes back to it)
  clearflow render IN [-o OUT]   render .mmd (or every mermaid block in a .md) to .svg, .png or .html
  clearflow check IN             readability checks; exit code 1 if anything needs fixing
  clearflow icons QUERY          find icon names
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from . import __version__

FENCE = re.compile(r"^```mermaid[^\n]*\n(.*?)^```", re.S | re.M)


def _sources(path: str) -> list[tuple[str, str]]:
    """Return (name, text) pairs. A Markdown file gives one pair per ```mermaid block."""
    if path == "-":
        return [("diagram", sys.stdin.read())]
    p = Path(path)
    text = p.read_text(encoding="utf-8")
    if p.suffix.lower() in (".md", ".markdown"):
        blocks = FENCE.findall(text)
        if not blocks:
            raise SystemExit(f"No ```mermaid blocks found in {p}")
        return [(f"{p.stem}-{i + 1}", b) for i, b in enumerate(blocks)] if len(blocks) > 1 else [(p.stem, blocks[0])]
    return [(p.stem, text)]


def _opts(a) -> dict:
    o = {k: getattr(a, k) for k in ("theme", "layout", "curve", "spacing", "style") if getattr(a, k, None)}
    if o:
        o["force"] = True
    if getattr(a, "transparent", False):
        o["background"] = False
    o["embed_font"] = not getattr(a, "no_font", False)
    return o


def cmd_render(a) -> int:
    jobs = []
    for src in a.inputs:
        for name, text in _sources(src):
            if a.output and len(a.inputs) == 1 and len(_sources(src)) == 1:
                out = Path(a.output)
            else:
                base = Path(a.output) if a.output and Path(a.output).is_dir() else (Path(src).parent if src != "-" else Path.cwd())
                out = base / f"{name}.{a.format}"
            jobs.append((name, text, out))
    status = 0
    if a.format == "html":
        from . import standalone
        o = {k: getattr(a, k) for k in ("theme", "layout", "curve", "spacing", "style") if getattr(a, k, None)}
        if o:
            o["force"] = True
        for name, text, out in jobs:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(standalone.build(text, title=name, **o), encoding="utf-8")
            print(f"{out}  (self-contained HTML, opens in any browser)")
        return 0
    from . import headless
    with headless.session() as r:
        for name, text, out in jobs:
            res = r.render(text, **_opts(a))
            if res.get("error"):
                print(f"{name}: could not render: {res['error']}", file=sys.stderr)
                status = 2
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            if out.suffix.lower() == ".png":
                out.write_bytes(r.png(res["svg"]))
            else:
                out.write_text(res["svg"], encoding="utf-8")
            print(f"{out}  ({res['width']}x{res['height']}, {res['type']})")
            for w in res.get("warnings", []):
                print(f"  {w['level']}: {w['message']}")
    return status


def cmd_check(a) -> int:
    from . import headless

    worst = 0
    with headless.session() as r:
        for src in a.inputs:
            for name, text in _sources(src):
                res = r.render(text, embed_font=False)
                if res.get("error"):
                    print(f"{name}: syntax error: {res['error']}")
                    worst = 2
                    continue
                ws = res.get("warnings", [])
                if a.json:
                    print(json.dumps({"name": name, "warnings": ws}))
                    continue
                print(f"{name}: {'looks good' if not ws else str(len(ws)) + ' note(s)'}")
                for w in ws:
                    print(f"  {w['level']}: {w['message']}")
                if any(w["level"] == "warn" for w in ws):
                    worst = max(worst, 1)
    return worst


def cmd_icons(a) -> int:
    from . import icons

    for name in icons.search(a.query, a.limit):
        print(name)
    return 0


def cmd_edit(a) -> int:
    from . import desktop

    return desktop.run(a.file, debug=a.debug)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="clearflow", description="Readable diagrams from Mermaid, offline.")
    ap.add_argument("--version", action="version", version=f"Clearflow {__version__}")
    sub = ap.add_subparsers(dest="cmd")

    def style_args(p):
        p.add_argument("--theme", choices=["paper", "ink", "blueprint", "print"])
        p.add_argument("--layout", choices=["layered", "tree", "radial", "organic"])
        p.add_argument("--curve", choices=["rounded", "smooth", "straight"])
        p.add_argument("--spacing", choices=["compact", "normal", "roomy"])
        p.add_argument("--style", choices=["clean", "sketch"], help="sketch: hand-drawn lines and handwriting")

    p = sub.add_parser("render", help="render to SVG or PNG")
    p.add_argument("inputs", nargs="+", help=".mmd or .md files, or - for stdin")
    p.add_argument("-o", "--output", help="output file, or a folder for several diagrams")
    p.add_argument("-f", "--format", choices=["svg", "png", "html"], default="svg", help="format when -o is not a file name (html needs no browser to build)")
    p.add_argument("--transparent", action="store_true", help="no background")
    p.add_argument("--no-font", action="store_true", help="do not embed the font in SVGs (smaller files)")
    style_args(p)
    p.set_defaults(fn=cmd_render)

    p = sub.add_parser("check", help="readability checks")
    p.add_argument("inputs", nargs="+")
    p.add_argument("--json", action="store_true")
    p.set_defaults(fn=cmd_check)

    p = sub.add_parser("icons", help="search icon names")
    p.add_argument("query")
    p.add_argument("--limit", type=int, default=40)
    p.set_defaults(fn=cmd_icons)

    p = sub.add_parser("edit", help="open the editor")
    p.add_argument("file", nargs="?")
    p.add_argument("--debug", action="store_true", help="allow the web inspector")
    p.set_defaults(fn=cmd_edit)

    a = ap.parse_args(argv)
    if a.cmd in ("render", "check"):
        try:
            import playwright  # noqa: F401
        except ImportError:
            if not (a.cmd == "render" and a.format == "html"):
                print("Rendering images needs Playwright: pip install playwright\n"
                      "Or write a self-contained page instead, which needs nothing: -o diagram.html", file=sys.stderr)
                return 3
    if a.cmd == "render" and a.output and Path(a.output).suffix.lower() in (".svg", ".png", ".html"):
        a.format = Path(a.output).suffix.lower()[1:]
    if not a.cmd:
        a = ap.parse_args(["edit"])
    try:
        return a.fn(a) or 0
    except RuntimeError as e:
        print(f"{e}\nTip: -o diagram.html writes a self-contained page without a browser.", file=sys.stderr)
        return 3


if __name__ == "__main__":
    sys.exit(main())
