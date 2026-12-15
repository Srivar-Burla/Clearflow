# Clearflow Build Log

A chronological record of decisions and observations while building Clearflow. Newest entries at the bottom.

These entries were reconstructed on 14 December 2026 from the commit history and from the Claude Code sessions on my Windows PC that installed and checked each build. The design work itself happened in a cloud session that is not on that PC, so for the reasoning behind some changes the commit messages are the only record, and where no reason was written down I have said so rather than supplying one. Times are IST.

---

## Entry 1: The ask (3 December 2026, 00:29)

**Plain Mermaid output was the problem, and the brief was offline, open source, with a skill.** I asked how flowgraph.studio works and whether it makes Mermaid diagrams better, and if so, for an offline open source tool that does the same, along with a Claude skill. Most of my diagrams start as Mermaid in a chat with Claude, and the default rendering is hard to read. The sessions on record never actually examined flowgraph.studio, so Clearflow is not a copy of how it works, just an answer to the same complaint.

## Entry 2: Plainsight 0.1.0 (3 December 2026, 01:37)

**The first release was broad: renderer, checks, editor, CLI, export, installers and a skill.** The first commit is about 43,000 lines in 61 files, most of it bundled assets. It includes a Mermaid parser, ELK layout and card-style nodes, themes, icons, readability checks, a desktop editor styled with the Linework design system, a command line, self-contained HTML export, Windows and Mac installers, and the `plainsight-diagrams` skill.

**The first install on my PC passed, and found a re-run bug.** The Windows installer made a private Python environment, installed Playwright, rendered an example PNG through Microsoft Edge, added the CLI to the user PATH, created shortcuts and a per-user `.mmd` association, and opened the editor as an Edge `--app` window pointed at a local server. Version, PNG and SVG rendering and `check` all worked. The one bug: running the installer a second time copied `examples` into itself and produced `examples\examples`. That was fixed four minutes after release in a one-line change to the installer.

## Entry 3: Renamed to Clearflow (3 December 2026, 02:17)

**Plainsight became Clearflow across everything in one commit.** I agreed to "Clearflow" at 02:16 and the rename landed a minute later: the app, the Python package, the CLI command, the `%% clearflow:` directives, the window API, the installers, the share packs and the skill (`clearflow-diagrams`). No reason for the rename was written down in the sessions or the commit. On my PC the old install was removed cleanly (folder, PATH entry, shortcuts, file association, settings folder, old packs) and Clearflow 0.1.0 installed in its place, with all checks passing.

## Entry 4: A native window instead of an Edge window on a local server (3 December 2026, 02:27)

**The editor moved to pywebview and stopped listening on a port.** The page now loads from `file://` inside an Edge WebView2 window on Windows (WebKit on Mac) and calls Python directly for open, save, export and icons. `Clearflow.exe` is a small launcher compiled at install time with the C# compiler that ships in Windows, and shortcuts and the `.mmd` association point at it. The local server stayed only for command line rendering. The commit records what changed but not why; the checks run on my PC afterwards were specifically "no browser window" and "nothing listening on a TCP port", and all eight passed. The window kept minimizing during that check and screenshots came out blank, which looked like another app taking focus rather than Clearflow, but that was never confirmed.

## Entry 5: "The diagram is a static image" (3 December 2026, 02:32 to 02:37)

**My feedback was that every box was locked in place, and that this was the main thing missing.** Five minutes later, dragging shipped. You can drag a box, or a group by its title, and lines re-route while you drag and snap into line with other boxes (Alt turns snapping off). On release the box centre is saved as `%% id: at=x,y`, so saved files, exports and the CLI keep the layout while plain Mermaid ignores the line. Undo in the code pane reverts a move, and Reset positions clears them all. ELK results are cached so dragging only redraws. The same commit replaced the Tree layout with a layered one that centres parents over their children, because edge labels and groups were overlapping.

**Checked from a fresh clone, with one cosmetic issue and one gap.** A build from GitHub rendered the tree layout and honoured a saved position. With one box pinned, a neighbouring line took a long way round; I have no record of that being fixed. The drag test inside the real window was never done, because the request to control the window timed out.

## Entry 6: Draw by drag and drop (5 December 2026, 21:00)

**The preview became a canvas editor for flowcharts.** A palette of shapes to drag or click onto the canvas; connection dots on each box that connect to another box or, dropped on empty space, create a new connected one; selection with a side panel for text, subtitle, shape, icon search, badges, status, group, line label, style, ends and direction; double-click to rename, Delete, and undo and redo. Moving a box into or out of a group changes its group. The code pane can be hidden, and Export can copy the Mermaid with or without Clearflow's extras.

**The hard part was not losing what people typed.** A naive canvas would regenerate the whole Mermaid file on every change and wipe out comments and hand formatting. The new `flowedit.js` rewrites only the lines a change touches. Edges are only edited from the canvas when Clearflow's reading of them matches Mermaid's own parser, which gives up some edits on unusual syntax in exchange for never corrupting a file.

**The install on my PC hit the permission checks twice.** The first attempt was refused when it tried to run the build script from a freshly downloaded clone, so the packs were built another way and installed. A later update could not close the running app on its own, and went through once I closed Clearflow myself.

## Entry 7: Endless canvas (5 December 2026, 21:14)

**The drawing stopped sitting in a framed card.** It now floats on a dot grid that pans and zooms with it and takes the theme's background colour, so boxes can be dropped and moved anywhere. Exports still get a tight frame and their own background, so what you share does not change.

## Entry 8: State, class and ER diagrams on the canvas (5 December 2026, 21:32)

**Three more diagram types moved from Mermaid's drawing to Clearflow's own.** State diagrams got start and end dots, choices, fork bars, composite states and notes; class diagrams got boxes with members and UML line ends; ER diagrams got entity tables with key columns and crow's-foot ends. A new `graphedit.js` edits their Mermaid in place the same way `flowedit.js` does for flowcharts: add, connect, rename, delete, edge labels, class relations and counts, ER cardinality, members and columns. The palette and side panel change with the diagram type, and an empty canvas offers a type picker.

**Not yet installed on my PC.** The install of this build paused because two editor windows were still open, and I have no record of it resuming.

## Entry 9: About and how to use (15 December 2026)

**I asked for a quick way to see what each app is, what it does and how to use it.** Clearflow 0.4.1 has an **About** button in the top bar (also F1 or ?) that opens a Linework card: what Clearflow is, what it does, five steps from blank canvas to export, the keyboard shortcuts, a few things worth knowing, the version, the license, a GitHub link and Check for updates. The card comes from `static/core/about.js`, the same file in every app that has a web page, with each app passing its own words.
