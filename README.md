# Plainsight

Readable diagrams from Mermaid, offline.

Plainsight reads ordinary Mermaid and draws it so people can actually follow it: a tidy layered
layout, card-style boxes with icons, subtitles, badges and status dots, tinted groups, labels that
sit on their lines, and calm themes. It also checks a diagram for the things that make diagrams
hard to read. Nothing leaves your computer.

![Mermaid default versus Plainsight](docs/before-after.png)

## What you get

- **Editor** (`Plainsight` in the Start menu, or `Plainsight.app` on Mac): type Mermaid on the
  left, see the drawing on the right as you type. Pick a theme, layout, line style and spacing;
  search 4,000+ icons; export PNG or SVG, or copy the image. Opens and saves `.mmd` files.
- **Command line**: `plainsight render`, `plainsight check`, `plainsight icons`, `plainsight edit`.
- **Claude skill** (`skill/plainsight-diagrams`): makes Claude plan diagrams properly and hand you
  a rendered picture instead of raw Mermaid.

![Editor](docs/editor-light.png)

## Install

**Windows**: unzip `Plainsight-windows.zip`, double-click `Install Plainsight.cmd`.
It installs to `D:\Applications\Tools\Plainsight` (pass another folder to `install.ps1` to change it),
adds Start menu and Desktop shortcuts, puts `plainsight` on your PATH and opens `.mmd` files with
Plainsight. Images are rendered with Microsoft Edge, which Windows already has.

**Mac**: unzip `Plainsight-mac.zip`, then in Terminal run `bash install.sh`.
It installs to `~/Applications/Plainsight`, builds `Plainsight.app` and puts `plainsight` in
`~/.local/bin`. Images are rendered with Google Chrome or Microsoft Edge; if you have neither, the
installer downloads a private Chromium.

Both need Python 3.10 or newer.

## Command line

```
plainsight edit diagram.mmd                 # open in the editor; Save writes back to the file
plainsight render diagram.mmd -o out.png    # or .svg, or .html (one self-contained page)
plainsight render README.md -f svg          # every ```mermaid block in a Markdown file
plainsight check diagram.mmd                # readability notes; exit code 1 if something needs fixing
plainsight icons kafka                      # find icon names
```

Style options: `--theme paper|ink|blueprint|print`, `--layout layered|tree|radial|organic`,
`--curve rounded|smooth|straight`, `--spacing compact|normal|roomy`, `--transparent`.

## Writing diagrams

Plainsight takes standard Mermaid, so your files keep working on GitHub and everywhere else.
Flowcharts are drawn by Plainsight; sequence, ER, class, state, Gantt and other diagram types are
drawn by Mermaid with the Plainsight theme.

The extras live in `%%` comment lines, which plain Mermaid ignores:

```
%% plainsight: theme=ink layout=layered
%% api: icon=lucide:server sub="Python 3.12" badge=256MB badge="beta:amber" status=ok
%% db: icon=logos:postgresql badge="Multi-AZ:blue"
flowchart LR
  web[Web app] -->|HTTPS| api[Orders API]
  api --> db[(Orders DB)]
```

| Key | Values |
|---|---|
| `icon` | `lucide:<name>`, `logos:<name>`, `simple-icons:<name>` (see `plainsight icons`) |
| `sub` | a subtitle line (or write `Title<br>Subtitle` in the label) |
| `badge` | a short tag, repeatable; colour with `text:blue|green|amber|red|violet|teal` |
| `status` | `ok`, `warn`, `error`, `active`, `pending` |

### Checks

`plainsight check` and the editor's Checks panel flag: too many boxes for one diagram, unlabelled
branches out of a decision, long labels, boxes connected to nothing, groups with one box, lots of
unlabelled lines, more lines than the layout can keep apart, and line crossings.

## How it works

Mermaid's own parser reads the file. For flowcharts, Plainsight measures each box, lays the graph
out with [ELK](https://eclipse.dev/elk/) (layered, tree, radial or stress), routes lines at right
angles and draws its own SVG. A small Python server serves the editor on `127.0.0.1`; the command
line drives Edge or Chrome headlessly through Playwright to produce SVG and PNG files. Everything,
including fonts and icons, is bundled.

```
app/plainsight/
  static/core/    renderer (plainsight.js), themes, checks
  static/vendor/  Mermaid, ELK
  static/index.html  editor
  server.py       local server (editor, icons)
  headless.py     SVG/PNG rendering through Edge/Chrome
  standalone.py   self-contained HTML export
  __main__.py     command line
skill/            Claude skill
windows/ mac/     installers
```

Development: `pip install playwright pytest`, then `pytest` and `python tools/build.py` (writes
the share packs and the skill zip to `dist/`).

## License

MIT. Bundled third-party components are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
