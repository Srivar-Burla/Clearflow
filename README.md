# Clearflow

Readable diagrams from Mermaid, offline.

Clearflow reads ordinary Mermaid and draws it so people can actually follow it: a tidy layered
layout, card-style boxes with icons, subtitles, badges and status dots, tinted groups, labels that
sit on their lines, and calm themes. It also checks a diagram for the things that make diagrams
hard to read. Nothing leaves your computer.

![Mermaid default versus Clearflow](docs/before-after.png)

## What you get

- **Desktop editor** (`Clearflow.exe` / the Start menu on Windows, `Clearflow.app` on Mac): a
  native app window, with no browser and no local server. Type Mermaid on the left, see the drawing on the right as you type. Pick a theme, layout, line style and spacing;
  drag boxes (or a group by its title) to place them yourself and the lines follow; search 4,000+
  icons; export PNG or SVG, or copy the image. Opens and saves `.mmd` files.
- **Draw by drag and drop**: drag shapes (box, start/end, decision, database, group and more)
  from the palette onto the canvas, drag from the dots on a box to connect it (let go on empty
  space to make a new connected box), double-click to rename, and set text, shape, icon, badges,
  status, group, line style and labels in the side panel. Clearflow writes clean Mermaid as you go
  and keeps the code and the canvas in step both ways: change either one. Hide the code with
  **Code** in the top bar, and copy the result with **Export → Copy Mermaid code** (or **Copy plain
  Mermaid** without Clearflow's extras) to paste into GitHub, docs or an AI chat.
  Drawing works for **flowcharts, state diagrams, class diagrams and data models (ER)**: the
  palette changes with the diagram type (states, start/end dots, choices, forks and composite
  states; classes with members and relations; tables with columns and crow's-foot cardinality).
  On an empty canvas, pick the type under *Start drawing*.
- **Command line**: `clearflow render`, `clearflow check`, `clearflow icons`, `clearflow edit`.
- **Claude skill** (`skill/clearflow-diagrams`): makes Claude plan diagrams properly and hand you
  a rendered picture instead of raw Mermaid.

![Editor](docs/editor-light.png)

## Install

**Windows**: unzip `Clearflow-windows.zip`, double-click `Install Clearflow.cmd`.
It installs to `D:\Applications\Tools\Clearflow` (pass another folder to `install.ps1` to change it),
builds `Clearflow.exe` with the C# compiler that ships in Windows, adds Start menu and Desktop
shortcuts, puts `clearflow` on your PATH and opens `.mmd` files with
Clearflow. The app window uses Edge WebView2 and command-line images use Microsoft Edge, both of
which Windows 10 and 11 already have.

**Mac**: unzip `Clearflow-mac.zip`, then in Terminal run `bash install.sh`.
It installs to `~/Applications/Clearflow`, builds `Clearflow.app` (its window uses the WebKit that
comes with macOS) and puts `clearflow` in
`~/.local/bin`. Images are rendered with Google Chrome or Microsoft Edge; if you have neither, the
installer downloads a private Chromium.

Both need Python 3.10 or newer.

## Updates

The editor updates itself from this repository's GitHub Releases. It looks shortly after it opens
and then every few hours, tells you when a new version is out, and **Update now** reinstalls
Clearflow in place and reopens the editor. Turn the automatic check off, or check right away, under
**Updates** in the top bar. Publishing a release is described in [RELEASING.md](RELEASING.md).

## Command line

```
clearflow edit diagram.mmd                 # open in the editor; Save writes back to the file
clearflow render diagram.mmd -o out.png    # or .svg, or .html (one self-contained page)
clearflow render README.md -f svg          # every ```mermaid block in a Markdown file
clearflow check diagram.mmd                # readability notes; exit code 1 if something needs fixing
clearflow icons kafka                      # find icon names
```

Style options: `--theme paper|ink|blueprint|print`, `--layout layered|tree|radial|organic`,
`--curve rounded|smooth|straight`, `--spacing compact|normal|roomy`, `--style clean|sketch`, `--transparent`.

## Writing diagrams

Clearflow takes standard Mermaid, so your files keep working on GitHub and everywhere else.
Flowcharts, state, class and ER diagrams are drawn by Clearflow (and can be moved and edited on
the canvas). Timelines (`timeline`) and block diagrams (`block-beta`, good for layer stacks) are
drawn by Clearflow with the same cards and group tints. Sequence, Gantt and the other diagram types
are drawn by Mermaid with the Clearflow theme.

Add `style=sketch` (`%% clearflow: style=sketch`, `--style sketch`, or **Look > Hand-drawn** in
the editor) for a hand-drawn look: wobbly lines and outlines and handwritten text, for informal
notes and teaching. It works on every diagram type.

The extras live in `%%` comment lines, which plain Mermaid ignores:

```
%% clearflow: theme=ink layout=layered
%% api: icon=lucide:server sub="Python 3.12" badge=256MB badge="beta:amber" status=ok
%% db: icon=logos:postgresql badge="Multi-AZ:blue"
flowchart LR
  web[Web app] -->|HTTPS| api[Orders API]
  api --> db[(Orders DB)]
```

| Key | Values |
|---|---|
| `icon` | `lucide:<name>`, `logos:<name>`, `simple-icons:<name>` (see `clearflow icons`) |
| `sub` | a subtitle line (or write `Title<br>Subtitle` in the label) |
| `badge` | a short tag, repeatable; colour with `text:blue|green|amber|red|violet|teal` |
| `status` | `ok`, `warn`, `error`, `active`, `pending` |
| `at` | `x,y`: where you placed the box (its centre). The editor writes this when you drag a box; the other boxes are still laid out automatically. **Reset positions** in the editor removes them all. |

### Checks

`clearflow check` and the editor's Checks panel flag: too many boxes for one diagram, unlabelled
branches out of a decision, long labels, boxes connected to nothing, groups with one box, lots of
unlabelled lines, more lines than the layout can keep apart, and line crossings.

Since 0.4.0 it also looks at the drawing itself and at whether the diagram teaches anything:
lines that run straight through a box, line labels that sit on a box or on each other, generic
labels such as "Input", "Process" or "Service" that name a kind of thing instead of the thing,
and shapes that another diagram type shows better (dated steps in a row read best as a
`timeline`; one box joined to everything reads best with `layout=radial` or as a `mindmap`).

## How it works

Mermaid's own parser reads the file. For flowcharts, Clearflow measures each box, lays the graph
out with [ELK](https://eclipse.dev/elk/) (layered, tree, radial or stress), routes lines at right
angles and draws its own SVG. The editor is a native window made with
[pywebview](https://pywebview.flowrl.com/) (WebView2 on Windows, WebKit on Mac); the page talks to
Python directly for opening, saving and exporting, with no server or port. The command line starts
a short-lived server on `127.0.0.1` and drives Edge or Chrome headlessly through Playwright to
produce SVG and PNG files. Everything,
including fonts and icons, is bundled.

```
app/clearflow/
  static/core/    renderer (clearflow.js), themes, checks
  static/vendor/  Mermaid, ELK
  static/index.html  editor
  desktop.py      the app window (pywebview) and its file/export bridge
  server.py       short-lived local server for command-line rendering
  headless.py     SVG/PNG rendering through Edge/Chrome
  standalone.py   self-contained HTML export
  __main__.py     command line
skill/            Claude skill
windows/ mac/     installers (windows/src/Launcher.cs becomes Clearflow.exe)
```

Development: `pip install playwright pytest`, then `pytest` and `python tools/build.py` (writes
the share packs and the skill zip to `dist/`).

## License

MIT. Bundled third-party components are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
