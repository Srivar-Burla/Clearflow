"""Renders diagrams without a window, using a browser that is already on the computer
(Microsoft Edge on Windows, Google Chrome on Mac) through Playwright."""
from __future__ import annotations

import base64
import json
import os
import sys
from contextlib import contextmanager
from pathlib import Path

from . import server

FONT_DIR = Path(__file__).parent / "static" / "fonts"


def embedded_font_css() -> str:
    """@font-face rules with the fonts inlined, so exported SVGs look right anywhere."""
    rules = []
    for weight in (400, 500, 600, 700):
        data = base64.b64encode((FONT_DIR / f"hanken-grotesk-latin-{weight}-normal.woff2").read_bytes()).decode()
        rules.append('@font-face{font-family:"Hanken Grotesk";font-weight:%d;src:url(data:font/woff2;base64,%s) format("woff2")}' % (weight, data))
    return "".join(rules)


def _launch(pw):
    errors = []
    exe = os.environ.get("CLEARFLOW_BROWSER")
    if exe:
        return pw.chromium.launch(executable_path=exe)
    channels = ["msedge", "chrome"] if sys.platform == "win32" else ["chrome", "msedge"]
    for channel in channels + [None]:
        try:
            return pw.chromium.launch(channel=channel) if channel else pw.chromium.launch()
        except Exception as e:  # try the next browser
            errors.append(f"{channel or 'bundled chromium'}: {str(e).splitlines()[0]}")
    raise RuntimeError("No browser found for rendering. Install Google Chrome or Microsoft Edge, "
                       "or run: python -m playwright install chromium\n" + "\n".join(errors))


@contextmanager
def session():
    from playwright.sync_api import sync_playwright

    httpd, _ = server.start()
    port = httpd.server_address[1]
    with sync_playwright() as pw:
        browser = _launch(pw)
        page = browser.new_page(device_scale_factor=2)
        page.goto(f"http://127.0.0.1:{port}/render.html")
        page.wait_for_function("window.ClearflowReady !== undefined")
        page.evaluate("window.ClearflowReady")
        try:
            yield Renderer(page)
        finally:
            browser.close()
            httpd.shutdown()


class Renderer:
    def __init__(self, page):
        self.page = page
        self._font = None
        self._sketch = None

    def render(self, text: str, **opts) -> dict:
        if opts.pop("embed_font", True):
            self._font = self._font or embedded_font_css()
            opts["embedFont"] = self._font
            if self._sketch is None:
                from .standalone import sketch_font_css
                self._sketch = sketch_font_css()
            opts["sketchFont"] = self._sketch
        return self.page.evaluate(
            """async ([text, opts]) => {
                const P = await window.ClearflowReady;
                try { return await P.render(text, opts); }
                catch (e) { return { error: String(e && e.message || e) }; }
            }""",
            [text, opts],
        )

    def png(self, svg: str, scale: float = 2.0) -> bytes:
        self.page.evaluate("(svg) => { document.getElementById('out').innerHTML = svg; }", svg)
        el = self.page.locator("#out > svg")
        return el.screenshot(type="png", omit_background=False, scale="device") if scale else el.screenshot()


def render_file(src: Path, out: Path, **opts) -> dict:
    text = src.read_text(encoding="utf-8")
    with session() as r:
        res = r.render(text, **opts)
        if res.get("error"):
            return res
        if out.suffix.lower() == ".png":
            out.write_bytes(r.png(res["svg"]))
        else:
            out.write_text(res["svg"], encoding="utf-8")
        return res
