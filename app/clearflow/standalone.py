"""Builds one self-contained HTML file that draws a diagram in any browser, with no install and no
network: Mermaid, ELK, the Clearflow renderer, the font and only the icons the diagram uses are inlined."""
from __future__ import annotations

import base64
import html
import json
import re
from pathlib import Path

from . import __version__, icons

STATIC = Path(__file__).parent / "static"
CORE_ORDER = ("themes.js", "lint.js", "sketch.js", "clearflow.js", "flowedit.js", "graphedit.js")


def core_bundle() -> str:
    """The core ES modules joined into one script that sets window.Clearflow."""
    parts = []
    for name in CORE_ORDER:
        code = (STATIC / "core" / name).read_text(encoding="utf-8")
        code = re.sub(r"^import .*?;\s*$", "", code, flags=re.M)
        code = re.sub(r"^export \{[^}]*\};?\s*$", "", code, flags=re.M)
        names = re.findall(r"^export (?:async function|function|const|let|class) (\w+)", code, flags=re.M)
        code = re.sub(r"^export (async function|function|const|let|class)", r"\1", code, flags=re.M)
        scoped = {"flowedit.js": "FlowEdit", "graphedit.js": "GraphEdit"}  # own scopes: Clearflow.Edit / .Graph
        if name in scoped:
            code = f"const {scoped[name]} = (function(){{\n" + code + "\nreturn { " + ", ".join(names) + " };\n})();"
        parts.append(f"// ---- {name} ----\n{code}")
    body = "\n".join(parts)
    return ("(function(){\n" + body +
            "\nwindow.Clearflow = { render, check, parseDirectives, THEMES, LAYOUTS, CURVES, STYLES, VERSION, Edit: FlowEdit, Graph: GraphEdit };\n})();")


def font_css() -> str:
    rules = []
    for w in (400, 500, 600, 700):
        data = base64.b64encode((STATIC / "fonts" / f"hanken-grotesk-latin-{w}-normal.woff2").read_bytes()).decode()
        rules.append('@font-face{font-family:"Hanken Grotesk";font-weight:%d;src:url(data:font/woff2;base64,%s) format("woff2")}' % (w, data))
    return "".join(rules)


def sketch_font_css() -> str:
    """Caveat, the hand-written font for style=sketch, inlined."""
    rules = []
    for w in (400, 600):
        data = base64.b64encode((STATIC / "fonts" / f"caveat-latin-{w}-normal.woff2").read_bytes()).decode()
        rules.append('@font-face{font-family:"Caveat";font-weight:%d;size-adjust:118%%;src:url(data:font/woff2;base64,%s) format("woff2")}' % (w, data))
    return "".join(rules)


SKETCH_RE = re.compile(r"^\s*%%\s*(?:clearflow|cf)\s*:.*\bstyle\s*=\s*sketch\b", re.I | re.M)


ICON_RE = re.compile(r"icon\s*[=:]\s*[\"']?([a-z0-9-]+:[a-z0-9-]+)", re.I)


def build(text: str, title: str = "Diagram", **opts) -> str:
    names = sorted(set(ICON_RE.findall(text)))
    icon_map = icons.resolve_many(names)
    opts = {k: v for k, v in opts.items() if v}
    sketch = opts.get("style") == "sketch" or bool(SKETCH_RE.search(text))
    vendor = lambda n: (STATIC / "vendor" / n).read_text(encoding="utf-8").replace("</script", "<\\/script")
    data = json.dumps({"text": text, "icons": icon_map, "opts": opts}).replace("</", "<\\/")
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>{font_css()}{sketch_font_css() if sketch else ""}
html,body{{margin:0;background:#f5f5f6;font-family:"Hanken Grotesk",system-ui,sans-serif}}
@media (prefers-color-scheme: dark){{html,body{{background:#1a1a1d}}}}
main{{display:flex;justify-content:center;padding:24px}} #d{{max-width:100%;overflow:auto;border-radius:8px;box-shadow:0 0 0 1px rgba(11,11,12,.08),0 12px 28px -14px rgba(11,11,12,.22)}}
#d svg{{display:block;max-width:100%;height:auto}} pre{{color:#c2362b;white-space:pre-wrap}}
footer{{text-align:center;font-size:12px;color:#8a8a92;padding:0 0 24px}}</style>
<script>{vendor("mermaid.min.js")}</script>
<script>{vendor("elk.bundled.js")}</script>
{f'<script>{vendor("rough.js")}</script>' if sketch else ""}
<script>{core_bundle().replace("</script", "<\\/script")}</script>
</head><body><main><div id="d"></div></main><footer>Drawn with Clearflow {__version__}</footer>
<script>
(async () => {{
  const D = {data};
  await Promise.all([400,500,600,700].map(w => document.fonts.load(w + ' 14px "Hanken Grotesk"')).concat({'true' if sketch else 'false'} ? [document.fonts.load('400 14px "Caveat"'), document.fonts.load('600 14px "Caveat"')] : []));
  try {{
    const res = await Clearflow.render(D.text, Object.assign({{ iconResolver: async () => D.icons }}, D.opts));
    document.getElementById('d').innerHTML = res.svg;
  }} catch (e) {{ document.getElementById('d').innerHTML = '<pre></pre>'; document.querySelector('pre').textContent = String(e.message || e); }}
}})();
</script></body></html>"""
