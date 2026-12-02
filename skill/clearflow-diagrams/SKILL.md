---
name: clearflow-diagrams
description: Draw diagrams (flowcharts, architecture, pipelines, sequence, ER, state, class) as clean, readable images with Clearflow instead of raw Mermaid. Use whenever a diagram is asked for or would help.
---

# Clearflow diagrams

Clearflow is an offline, open-source renderer that reads normal Mermaid and draws it as a
readable picture: tidy layout (ELK), card-style boxes with icons, subtitles, badges and status,
grouped areas with tints, labelled lines and calm themes. It also runs readability checks.
Use it whenever you would otherwise write a Mermaid block or a diagram would help.

Do not hand over a raw ```mermaid block as the finished answer. Give a rendered image (or page),
and offer the source. The exception is when the person asks for Mermaid code, or the diagram is
going somewhere that renders Mermaid itself (a GitHub README, a docs site). Then still follow the
writing rules below, because Clearflow extras sit in `%%` comments and are safe there.

## 1. Plan before you write

- Decide the one question the diagram answers ("how does a payment flow?", "what calls what?").
  Leave out anything that does not help answer it.
- Pick the type: flowchart for architecture, pipelines, processes and decisions;
  `sequenceDiagram` for who-talks-to-whom over time; `erDiagram` for data models;
  `stateDiagram-v2` for lifecycles; `classDiagram` for code structure.
- Keep it to about 12 boxes, 18 at most. If there is more, draw an overview plus one diagram per
  area instead of one big diagram.
- Direction: `LR` for flows and architectures with a few stages; `TD` for decisions, hierarchies
  and anything taller than wide.

## 2. Writing rules (flowcharts)

- Box titles are 1 to 4 words. Put detail on a subtitle line: `API[Orders API<br>Python 3.12]`
  or `%% API: sub="Python 3.12"`.
- Label the lines that matter with what moves along them (`-->|order.created|`, `-->|POST /pay|`).
  Every branch out of a decision (`{...}`) must be labelled, e.g. Yes / No.
- Use shapes for meaning only: `[(...)]` data stores and queues, `{...}` decisions only,
  `([...])` start and end, `[...]` everything else.
- Group related boxes with `subgraph id [Title]`, two to six boxes per group. Do not wrap a
  single box in a group.
- Write nodes and edges in the order the flow happens; that keeps lines from crossing.
- Use `-.->` for optional or failure paths and `==>` for the main path, sparingly.
- Short ids (`api`, `db`, `q`). No `style`/`classDef` colours: the theme handles colour.
- Every box should connect to something.

## 3. Clearflow extras (in `%%` comments, ignored by plain Mermaid)

```
%% clearflow: theme=paper layout=layered curve=rounded spacing=normal
%% api: icon=lucide:server sub="Python 3.12" badge=256MB badge="beta:amber" status=ok
```

- theme: `paper` (light, default), `ink` (dark), `blueprint`, `print` (black on white, for documents).
- layout: `layered` (default, best for flows), `tree`, `radial` (hub and spokes), `organic`.
- curve: `rounded` (right angles, default), `smooth`, `straight`. spacing: `compact`, `normal`, `roomy`.
- icon: `lucide:<name>` for generic things (server, database, users, globe, shield-check,
  credit-card, bell, mail, cloud, lock, cpu, git-branch, package, boxes, chart-line, file-text),
  `logos:<name>` for technology logos (postgresql, redis, kafka-icon, docker-icon, kubernetes,
  aws-lambda, aws-s3, google-cloud, microsoft-azure, github-icon, python, react, nodejs-icon),
  `simple-icons:<name>` for other brands. Run `clearflow icons <word>` to look one up.
  Use icons on most boxes of an architecture diagram; skip them on process and decision flows.
- badge: short tags (runtime, size, version); add a colour with `text:blue|green|amber|red|violet|teal`.
- status: `ok`, `warn`, `error`, `active`, `pending`, only when health or state matters.
- at: `x,y`, a box the person placed by hand in the editor. Keep existing `at=` values when you
  edit a file; do not invent them yourself, the automatic layout is better for new diagrams.

## 4. Render it: use the first route that works

**A. The `clearflow` command is installed** (check with `command -v clearflow`, or `where clearflow` on Windows):

1. Write the diagram to a `.mmd` file next to the work (or in the outputs folder).
2. `clearflow check diagram.mmd` and fix every "warn" note; consider the "info" notes.
3. `clearflow render diagram.mmd -o diagram.png` (add `-o diagram.svg` for documents; `--theme ink` for dark).
4. Show or attach the PNG. Mention the person can open it in the editor with `clearflow edit diagram.mmd`.

A Markdown file works too: `clearflow render notes.md -f png` renders every mermaid block in it.

**B. This skill folder has `scripts/render.py`** (the packaged skill): run
`python scripts/render.py render diagram.mmd -o diagram.png`. If it says no browser is
available, run it again with `-o diagram.html`: that writes one self-contained page that draws the
diagram in any browser with no network. Share that file (or publish it as an artifact).

**C. Neither is available** (for example a plain chat): make an HTML artifact that draws the
Mermaid with ELK layout and a Clearflow-like theme. Apply all the writing rules; the `%%` extras
are ignored on this route, so put subtitles in the labels with `<br>`. Template:

```html
<!doctype html><meta charset="utf-8"><title>Diagram</title>
<style>body{margin:0;padding:24px;background:#fff;font-family:"Hanken Grotesk",system-ui,sans-serif}</style>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600&display=swap">
<pre class="mermaid">
---
config:
  layout: elk
  theme: base
  themeVariables: {fontFamily: "Hanken Grotesk, system-ui, sans-serif", primaryColor: "#ffffff", primaryBorderColor: "#dcdce1", primaryTextColor: "#0b0b0c", lineColor: "#9f9fa8", clusterBkg: "#f4f7fd", clusterBorder: "#d6e0f5", edgeLabelBackground: "#ffffff"}
  flowchart: {curve: linear, nodeSpacing: 40, rankSpacing: 58, padding: 14}
---
flowchart LR
  ...
</pre>
<script type="module">
import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11.12.0/dist/mermaid.esm.min.mjs";
import elk from "https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0.2.0/dist/mermaid-layout-elk.esm.min.mjs";
mermaid.registerLayoutLoaders(elk);
mermaid.initialize({ startOnLoad: true });
</script>
```

Say once, briefly, that the full Clearflow look (icons, badges, cards) needs Clearflow installed.

## 5. After rendering

- Look at the image before sending it. If lines tangle, reorder nodes, change direction, try
  `layout=tree` for hierarchies, or split the diagram.
- Keep the `.mmd` source with the image so it can be edited later.
