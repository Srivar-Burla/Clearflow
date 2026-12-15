---
name: clearflow-diagrams
description: Draw diagrams (architecture, flows, timelines, layer stacks, sequence, ER, state, class, mind maps, quadrants and more) as clean, readable images with Clearflow instead of raw Mermaid. Use whenever a diagram is asked for or would help.
---

# Clearflow diagrams

Clearflow is an offline, open-source renderer that reads normal Mermaid and draws it as a
readable picture: tidy layout (ELK), card-style boxes with icons, subtitles, badges and status,
grouped areas with tints, labelled lines and calm themes, plus an optional hand-drawn look. It also
runs readability checks. Use it whenever you would otherwise write a Mermaid block or a diagram
would help.

Do not hand over a raw ```mermaid block as the finished answer. Give a rendered image (or page),
and offer the source. The exception is when the person asks for Mermaid code, or the diagram is
going somewhere that renders Mermaid itself (a GitHub README, a docs site). Then still follow the
writing rules below, because Clearflow extras sit in `%%` comments and are safe there.

## 1. Plan before you write

1. **The question.** Decide the one question the diagram answers ("how does a payment flow?",
   "what calls what?"). Leave out anything that does not help answer it.
2. **How deep.** A *simple* diagram explains an idea or gives an overview: short generic boxes are
   fine. A *detailed* diagram explains a real system or teaches: use the real names (the actual
   service, endpoint, event, table, file), and put one concrete example where it helps, such as a
   sample payload on a subtitle or a real event name on a line. If you do not know the real names,
   look them up or ask; do not invent them.
3. **The shape.** Ask what the idea is *shaped* like, then pick the diagram that has that shape:

| The idea is... | Draw it as | Mermaid |
|---|---|---|
| steps, a pipeline, a process with decisions | flow | `flowchart LR` (or `TD` with decisions) |
| what talks to what in a system | architecture | `flowchart LR` with groups and icons |
| one thing feeding many (fan-out), or many into one (convergence) | hub | `flowchart` + `%% clearflow: layout=radial` |
| a loop that feeds itself (flywheel, feedback, retry) | cycle | `flowchart` whose last step points back to the first |
| a hierarchy or breakdown | tree | `flowchart TD` + `layout=tree`, or `mindmap` for loose ideas |
| events in time, history, a roadmap | timeline | `timeline` (sections for eras) |
| tasks with dates and dependencies | schedule | `gantt` |
| layers stacked on each other, building blocks | layer stack | `block-beta` (`columns 1`, or spans like `a:3`) |
| who sends what to whom, in order | sequence | `sequenceDiagram` |
| a thing's lifecycle | states | `stateDiagram-v2` |
| a data model | entities | `erDiagram` |
| code structure | classes | `classDiagram` |
| items placed on two axes (impact vs effort) | 2×2 | `quadrantChart` |
| quantities that split and merge | flow of amounts | `sankey-beta` |
| a person's experience across stages | journey | `journey` |
| work by status | board | `kanban` |
| numbers over time or by category | chart | `xychart-beta` (bars or lines) |
| several options compared on many traits | radar | `radar-beta` |
| parts of a whole | proportions | `pie` (few parts) or `treemap-beta` (nested) |
| two things compared side by side | comparison | `flowchart LR` with two `subgraph`s in parallel, same order in each |

   Prefer the type whose shape matches over forcing everything into boxes and arrows. When a
   diagram has several big ideas, it is fine to use two small diagrams of different types.
4. **Size.** About 12 boxes, 18 at most. If there is more, draw an overview plus one diagram per
   area instead of one big diagram.
5. **Direction.** `LR` for flows and architectures with a few stages; `TD` for decisions,
   hierarchies and anything taller than wide.

## 2. Two tests before you render

- **Shape test:** cover the words. Would the structure alone still say something (a fan-out, a
  cycle, layers, a sequence)? If it is a grid of equal boxes, pick a better shape from the table.
- **Teaching test:** could someone learn something concrete from it? "Service → Database" teaches
  nothing; "Orders API → `order.created` → Billing worker → Postgres `invoices`" does. Name the
  real things and label what moves along the lines. `clearflow check` flags generic labels like
  "Input", "Process" or "Service".

## 3. Writing rules (flowcharts)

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

Timelines: one line per period, `2022 : Event : Another event`; group eras with `section`.
Layer stacks: `block-beta`, `columns N`, one row per layer, `id["Title<br>detail"]:N` to span a
full row, `block:id:N ... end` for a tinted group (title it with `%% id: title="..."`).

## 4. Clearflow extras (in `%%` comments, ignored by plain Mermaid)

```
%% clearflow: theme=paper layout=layered curve=rounded spacing=normal style=clean
%% api: icon=lucide:server sub="Python 3.12" badge=256MB badge="beta:amber" status=ok
```

- theme: `paper` (light, default), `ink` (dark), `blueprint`, `print` (black on white, for documents).
- style: `clean` (default) or `sketch`, a hand-drawn look (wobbly lines, handwriting) for
  informal notes, brainstorms and teaching. Keep `clean` for documentation and reviews.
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

## 5. Render it: use the first route that works

**A. The `clearflow` command is installed** (check with `command -v clearflow`, or `where clearflow` on Windows):

1. Write the diagram to a `.mmd` file next to the work (or in the outputs folder).
2. `clearflow check diagram.mmd` and fix every "warn" note; consider the "info" notes.
3. `clearflow render diagram.mmd -o diagram.png` (add `-o diagram.svg` for documents; `--theme ink`
   for dark; `--style sketch` for hand-drawn).
4. Do the look-and-fix loop (section 6), then show or attach the PNG. Mention the person can open
   it in the editor with `clearflow edit diagram.mmd`.

A Markdown file works too: `clearflow render notes.md -f png` renders every mermaid block in it.

**B. This skill folder has `scripts/render.py`** (the packaged skill): run
`python scripts/render.py check diagram.mmd`, then
`python scripts/render.py render diagram.mmd -o diagram.png`. If it says no browser is available,
run it again with `-o diagram.html`: that writes one self-contained page that draws the diagram in
any browser with no network. Share that file (or publish it as an artifact).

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

## 6. Look at it and fix it (required on routes A and B)

You cannot judge a diagram from its source. After rendering, open the PNG and look at it (read the
image file), then check:

1. **Against the plan:** does it answer the question? Does the shape match the idea (section 1)?
   Does the eye move through it in the right order? Does it pass both tests in section 2?
2. **For defects:** text cut off or crowded; a line running through a box, or landing on the
   wrong box; labels that sit on boxes or on each other, or float away from their line; tangled or
   crossing lines; lopsided spacing (one cramped area beside a lot of empty space); text too
   small to read at the size it will be shown.

Fix what you found in the source (reorder nodes, change direction or layout, shorten labels,
`spacing=roomy`, split the diagram, or switch type), render again and look again. Usually two or
three rounds; stop after three and mention anything still imperfect. Only hand it over when you
would show it to someone without apologising for it.

Keep the `.mmd` source with the image so it can be edited later.

---
The shape table draws on the catalogue of [Diagram Design](https://github.com/cathrynlavery/diagram-design)
(Cathryn Lavery, MIT). The shape and teaching tests and the look-and-fix loop are adapted, in our
own words, from ideas in Cole Medin's [excalidraw-diagram-skill](https://github.com/coleam00/excalidraw-diagram-skill).
