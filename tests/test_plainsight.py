import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "app"))

from plainsight import icons, standalone  # noqa: E402
from plainsight.__main__ import _sources  # noqa: E402

EXAMPLES = sorted((ROOT / "examples").glob("*.mmd"))


def test_icons_resolve_and_search():
    assert icons.resolve("lucide:server")["body"]
    assert icons.resolve("logos:postgresql")["width"] > 0
    assert icons.resolve("nope:nothing") is None
    assert "logos:postgresql" in icons.search("postgresql")


def test_markdown_blocks(tmp_path):
    md = tmp_path / "n.md"
    md.write_text("# x\n```mermaid\nflowchart LR\n A-->B\n```\ntext\n```mermaid\nsequenceDiagram\n A->>B: hi\n```\n")
    names = [n for n, _ in _sources(str(md))]
    assert names == ["n-1", "n-2"]


def test_standalone_html_is_self_contained():
    page = standalone.build((ROOT / "examples/checkout.mmd").read_text(), title="t")
    assert "window.Plainsight" in page and "lucide:users" in page
    assert 'src="http' not in page and 'href="http' not in page


def _browser_available():
    try:
        import playwright  # noqa: F401
    except ImportError:
        return False
    return True


@pytest.mark.skipif(not _browser_available(), reason="playwright not installed")
def test_render_examples(tmp_path):
    from plainsight import headless

    with headless.session() as r:
        for f in EXAMPLES:
            res = r.render(f.read_text())
            assert not res.get("error"), (f.name, res)
            assert res["svg"].startswith("<svg") and res["width"] > 50
        res = r.render("flowchart TD\n A{Ok?} --> B\n A --> C\n")
        assert any(w["code"] == "unlabelled-branch" for w in res["warnings"])
        res = r.render("flowchart LR\n A --> \n")
        assert "error" in res
        png = r.png(r.render("flowchart LR\n A-->B\n")["svg"])
        assert png[:4] == b"\x89PNG"
