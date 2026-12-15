# Clearflow: Product Context

## Origin

I ask Claude for a lot of diagrams, and they come back as Mermaid. Mermaid is a good format to write and to keep in a repo, but its default drawing is hard to look at and harder to follow: cramped boxes, labels that drift off their lines, groups that overlap. Shortly after midnight on 3 December 2026 I asked how flowgraph.studio works and whether it makes Mermaid diagrams better, and if it does, for an offline, open source tool that does the same thing, together with a Claude skill, so I would stop having to put up with diagrams that are visually unappealing and hard to read.

Clearflow is that tool. It reads ordinary Mermaid and draws it so people can follow it, checks a diagram for the things that make diagrams hard to read, and lets you move and edit the drawing directly. Nothing leaves the computer.

## The user and the job

The first user is me, reading and sharing diagrams that I or Claude wrote. The broader user is anyone who writes Mermaid for docs, design reviews or AI chats and needs the result to be readable by someone else. The job is "turn this diagram into something I can put in front of people, without redrawing it by hand in a design tool, and without the source stopping being Mermaid."

## Product and architecture decisions

**Mermaid stays the source of truth.** Everything Clearflow adds lives in `%%` comment lines that plain Mermaid ignores: theme and layout (`%% clearflow: theme=ink`), per-node icons, subtitles, badges and status, and positions from dragging (`%% id: at=x,y`). A file edited in Clearflow still renders on GitHub and anywhere else Mermaid does, and Export can copy the code with or without the extras. The alternative, a separate project format, would have made the drawing nicer to store and the tool much less useful, because the diagrams people already have would need converting and would stop working elsewhere.

**Own layout and drawing for the diagram types that most need it.** Flowcharts, and later state, class and ER diagrams, are parsed and laid out by Clearflow with ELK and drawn as card-style boxes with icons, tinted groups and labels that sit on their lines. Sequence, Gantt and the other types are still drawn by Mermaid, with Clearflow's theme applied. That split kept scope to the diagrams where the default output was worst instead of reimplementing every Mermaid type.

**A readability check, not just a renderer.** `clearflow check` reports the things that make a diagram hard to read and exits with code 1 when something needs fixing, so it can sit in a script or in the Claude skill's loop.

**A Claude skill as part of the product.** `clearflow-diagrams` tells Claude to plan a diagram properly and hand back a rendered picture instead of raw Mermaid. The original ask paired the tool with a skill because most of these diagrams start in a chat.

**A native window with no port.** The first editor opened as an Edge `--app` window pointed at a local server. Within hours it moved to pywebview (Edge WebView2 on Windows, WebKit on Mac): the page loads from `file://` and calls Python directly for open, save, export and icons, so nothing listens on a port and there is no browser window. On Windows, `Clearflow.exe` is a tiny launcher compiled at install time with the C# compiler that ships with Windows, so the installer needs no build tools. The local server stayed only for command line rendering.

**Canvas edits rewrite the Mermaid text in place.** When the preview became a drag-and-drop editor, the risk was that every canvas change would regenerate the whole file and destroy the comments and layout of hand-written code. `flowedit.js`, and later `graphedit.js` for state, class and ER diagrams, rewrite only the lines a change touches. Edges are only edited from the canvas when Clearflow's reading of them matches Mermaid's own parser, which trades some editing power for never corrupting a file.

**Offline and per-user installs.** Icons (4,000+), fonts and the renderer are bundled. Installs are per user (user PATH, per-user file association, Start menu or Applications), with Windows and Mac share packs built by `tools/build.py`.

### Rejected or changed

The Edge `--app` window on a local server was replaced by pywebview on the first day. The name changed from Plainsight to Clearflow the same night, across the app, the CLI, the directives and the skill. A static, locked drawing was the first version and was not enough; see the build log for how that turned into dragging and then a full canvas.

## Build plan

- [x] Mermaid parser, ELK layout and card-style nodes, themes and icons
- [x] Readability checks, CLI, self-contained HTML export
- [x] Desktop editor, Windows and Mac installers, Claude skill (0.1.0)
- [x] Renamed from Plainsight to Clearflow
- [x] Native app window with no local port
- [x] Drag boxes and groups to place them, saved as Mermaid comments
- [x] Tidier tree layout with parents centred over children
- [x] Drag-and-drop canvas: palette, connection dots, side panel, undo
- [x] Endless canvas with pan and zoom
- [x] State, class and ER diagrams drawn and edited on the canvas
- [x] Teaching and layout checks, timelines and layer stacks in the card look, hand-drawn sketch style, a skill that picks the diagram's shape and looks at its own output (0.4.0)
- [ ] Fix the long route a line can take next to a pinned box
- [ ] Test dragging in the real window on Windows, and the latest build on this PC

## What this demonstrates

Taking a complaint ("these diagrams are hard to read") to a working, installable tool the same night, then changing direction quickly on direct feedback: the drawing was static, I pointed out that boxes should move, and dragging shipped five minutes later, followed two days later by a full canvas editor. Making compatibility a hard constraint (the file is always plain Mermaid) and paying for it deliberately in the editor's design rather than giving it up for convenience.
