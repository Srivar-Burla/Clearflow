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


def test_state_class_er_render_and_edit():
    from clearflow import headless

    state = "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : start\n  state Busy {\n    [*] --> Working\n  }\n  Busy --> Check\n  state Check <<choice>>\n  note right of Idle : hi\n"
    cls = "classDiagram\n  class Animal {\n    +eat()\n  }\n  Animal <|-- Dog : is\n  Dog *-- \"4\" Leg\n"
    er = "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    int id PK\n  }\n"
    with headless.session() as r:
        r.page.add_script_tag(content=standalone.core_bundle())
        out = r.page.evaluate(
            """async ([s, c, e]) => {
                const P = window.Clearflow, G = P.Graph, o = {};
                const rs = await P.render(s, { background: false }); o.stype = rs.type; o.kinds = Object.fromEntries(Object.entries(rs.layout.boxes).map(([k, b]) => [k, b.kind]));
                G.setLayout(rs.layout); o.sok = G.State.ok(s);
                o.sadd = G.State.addNode(s, { label: 'Paused', group: 'Busy' }).text;
                o.sedge = G.State.setEdge(s, 1, { label: 'go' });
                o.sdel = G.State.deleteNode(s, 'Busy');
                const rc = await P.render(c, { background: false }); G.setLayout(rc.layout); o.ctype = rc.type; o.cok = G.Class.ok(c);
                o.crel = G.Class.setEdge(c, 0, { rel: 'realize' });
                o.cbody = G.Class.setBody(c, 'Dog', { annotation: 'interface', rows: ['+bark()'] });
                o.cdel = G.Class.deleteNode(c, 'Dog');
                const re = await P.render(e, { background: false }); G.setLayout(re.layout); o.etype = re.type; o.eok = G.Er.ok(e);
                o.ecard = G.Er.setEdge(e, 0, { bCard: 'many1', identifying: false });
                o.eren = G.Er.rename(e, 'ORDER', 'Purchase').text;
                o.edel = G.Er.deleteNode(e, 'ORDER');
                return o; }""",
            [state, cls, er],
        )
    assert out["stype"] == "state" and out["ctype"] == "class" and out["etype"] == "er"
    assert out["kinds"]["Check"] == "choice" and out["kinds"]["root_start"] == "start"
    assert out["sok"] and out["cok"] and out["eok"]
    assert '    [*] --> Working\n    state "Paused" as s1\n  }' in out["sadd"]
    assert "Idle --> Busy : go" in out["sedge"]
    assert "Busy" not in out["sdel"] and "  [*] --> Working" in out["sdel"]
    assert "Dog ..|> Animal : is" in out["crel"]
    assert "class Dog {\n    <<interface>>\n    +bark()\n  }" in out["cbody"]
    assert "Dog" not in out["cdel"] and "class Leg" in out["cdel"]
    assert "CUSTOMER ||..|{ ORDER : places" in out["ecard"]
    assert "Purchase {" in out["eren"] and "o{ Purchase" in out["eren"]
    assert "ORDER" not in out["edel"] and "  CUSTOMER" in out["edel"]


@pytest.mark.skipif(not _browser_available(), reason="playwright not installed")
def test_teaching_and_layout_checks():
    from clearflow import headless

    def codes(r, text):
        return {w["code"] for w in r.render(text)["warnings"]}

    with headless.session() as r:
        # The examples stay free of the new notes.
        for f in EXAMPLES:
            assert not codes(r, f.read_text()) & {"vague-label", "line-through-box", "label-overlap", "try-timeline", "try-radial"}, f.name
        assert "vague-label" in codes(r, "flowchart LR\n A[Input] --> B[Process] --> C[Output]\n")
        assert "vague-label" not in codes(r, "flowchart LR\n A[Orders API] --> B[(Postgres)]\n")
        assert "try-timeline" in codes(r, "flowchart LR\n a[Founded 2019] --> b[Seed 2020] --> c[Series A 2022] --> d[IPO 2025]\n")
        assert "try-radial" in codes(r, "flowchart LR\n h[Core] --- a[Auth]\n h --- b[Billing]\n h --- c[Search]\n h --- d[Mail]\n h --- e[Logs]\n")
        # A box pinned on top of a line, and on top of a line's label.
        text = "flowchart LR\n a[Alpha] -->|a fairly long label here| c[Gamma]\n d[Delta]\n"
        line = r.render(text)["layout"]["lines"][0]
        lp = line["labelPos"]
        got = codes(r, f"%% d: at={lp['x']:.0f},{lp['y']:.0f}\n" + text)
        assert {"line-through-box", "label-overlap"} <= got
        assert not {"line-through-box", "label-overlap"} & codes(r, f"%% d: at={lp['x']:.0f},{lp['y'] + 200:.0f}\n" + text)
        for src in ("stateDiagram-v2\n [*] --> Draft\n Draft --> Review: submit\n Review --> Published: approve\n Review --> Draft: reject\n Published --> [*]\n",
                    "classDiagram\n class Order { +id: int\n +total()\n }\n class Line\n Order \"1\" *-- \"many\" Line\n"):
            assert not codes(r, src) & {"line-through-box", "label-overlap"}


@pytest.mark.skipif(not _browser_available(), reason="playwright not installed")
def test_timeline_blocks_and_sketch():
    from clearflow import headless

    with headless.session() as r:
        for name in ("timeline.mmd", "layers.mmd"):
            res = r.render((ROOT / "examples" / name).read_text())
            assert res["engine"] == "clearflow" and not res.get("error"), name
            assert 'class="ps-node"' in res["svg"]
        # Unsupported variants still draw, through Mermaid.
        assert r.render("timeline TD\n  2020 : a\n")["engine"] == "mermaid"
        assert r.render("block-beta\n  a blockArrowId<[\"&nbsp;\"]>(right) b\n")["engine"] == "mermaid"
        # Block lines go straight down between stacked boxes.
        res = r.render("block-beta\n  columns 1\n  a[\"UI\"]\n  b[\"API\"]\n  a --> b\n")
        assert "line-through-box" not in {w["code"] for w in res["warnings"]}
        # Sketch style: rough outlines, handwriting, originals kept for the editor.
        for text in ("%% clearflow: style=sketch\nflowchart LR\n a[Orders API] --> b[(Postgres)]\n", "sequenceDiagram\n A->>B: hi\n"):
            res = r.render(text, style="sketch")
            assert res["style"] == "sketch" and 'class="cf-sketch"' in res["svg"] and "Caveat" in res["svg"]
        plain = r.render("flowchart LR\n a[Orders API] --> b[(Postgres)]\n")
        assert "cf-sketch" not in plain["svg"] and "style" not in plain


def test_standalone_sketch_inlines_rough_and_font():
    page = standalone.build("%% clearflow: style=sketch\nflowchart LR\n a --> b\n")
    assert "var rough=" in page and 'font-family:"Caveat"' in page
    assert "var rough=" not in standalone.build("flowchart LR\n a --> b\n")
