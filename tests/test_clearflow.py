import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "app"))

from clearflow import icons, standalone  # noqa: E402
from clearflow.__main__ import _sources  # noqa: E402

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
    assert "window.Clearflow" in page and "lucide:users" in page
    assert 'src="http' not in page and 'href="http' not in page


def _browser_available():
    try:
        import playwright  # noqa: F401
    except ImportError:
        return False
    return True


@pytest.mark.skipif(not _browser_available(), reason="playwright not installed")
def test_render_examples(tmp_path):
    from clearflow import headless

    with headless.session() as r:
        for f in EXAMPLES:
            res = r.render(f.read_text())
            assert not res.get("error"), (f.name, res)
            assert res["svg"].startswith("<svg") and res["width"] > 50
        res = r.render("flowchart TD\n A{Ok?} --> B\n A --> C\n")
        assert any(w["code"] == "unlabelled-branch" for w in res["warnings"])
        res = r.render("flowchart LR\n A --> \n")
        assert "error" in res
        # A box moved by hand keeps its centre; the others are still laid out.
        res = r.render("%% B: at=400,300\nflowchart LR\n A-->B\n A-->C\n")
        bb = res["layout"]["boxes"]["B"]
        assert abs(bb["x"] + bb["w"] / 2 - 400) < 0.5 and abs(bb["y"] + bb["h"] / 2 - 300) < 0.5 and bb["pinned"]
        assert not res["layout"]["boxes"]["C"]["pinned"]
        for layout in ("tree", "radial", "organic"):
            assert r.render("flowchart TD\n subgraph g [G]\n A-->B\n end\n B-->|x| C\n", layout=layout)["svg"].startswith("<svg")
        png = r.png(r.render("flowchart LR\n A-->B\n")["svg"])
        assert png[:4] == b"\x89PNG"


@pytest.mark.skipif(not _browser_available(), reason="playwright not installed")
def test_canvas_edits_write_mermaid():
    from clearflow import headless

    src = "flowchart LR\n  a[Start] --> b(Do it) & c{Ok?}\n  subgraph g [Group]\n    x --> y\n  end\n"
    with headless.session() as r:
        r.page.add_script_tag(content=standalone.core_bundle())
        out = r.page.evaluate(
            """(t) => { const E = window.Clearflow.Edit; const n = E.addNode(t, { label: 'New (x)', shape: 'cylinder', group: 'g' });
                return { add: n.text, id: n.id, edge: E.addEdge(t, 'a', 'x', { label: 'go' }), del: E.deleteNode(t, 'b'),
                         rename: E.setNodeText(t, 'c', 'Paid?', 'card'), move: E.setNodeGroup(t, 'a', 'g', {}),
                         unedge: E.deleteEdge(t, 1), ok: new E.FlowDoc(t).matches([['a','b'],['a','c'],['x','y']]) }; }""",
            src,
        )
    assert out["ok"] and out["id"] == "n1"
    assert '    n1[("New (x)")]\n  end' in out["add"]
    assert out["edge"].rstrip().endswith("a -->|go| x")
    assert "b" not in out["del"].split("subgraph")[0].replace("flowchart", "") and "a[Start] --> c{Ok?}" in out["del"]
    assert "c{Paid?<br>card}" in out["rename"]
    assert "    a\n  end" in out["move"]
    assert "a[Start] --> b(Do it)\n  c{Ok?}" in out["unedge"]
