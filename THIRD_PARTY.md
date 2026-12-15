# Third-party software bundled with Clearflow

Everything below ships inside `app/clearflow/static/` so Clearflow works with no network.

| Component | Use | License |
|---|---|---|
| [Mermaid](https://github.com/mermaid-js/mermaid) 11.17.2 | Parses diagrams; draws non-flowchart types | MIT (`vendor/mermaid.LICENSE`) |
| [elkjs](https://github.com/kieler/elkjs) 0.12.2 | Lays out flowcharts | EPL-2.0 (`vendor/elkjs.LICENSE.md`) |
| [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) | Diagram and UI font | SIL OFL 1.1 (`fonts/OFL.txt`) |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | Code editor font | SIL OFL 1.1 (`fonts/OFL-JetBrainsMono.txt`) |
| [Lucide](https://lucide.dev) icons (Iconify JSON) | Generic icons | ISC |
| [SVG Logos](https://github.com/gilbarbara/logos) (Iconify JSON) | Technology logos | CC0 1.0 |
| [Simple Icons](https://simpleicons.org) (Iconify JSON) | Brand icons | CC0 1.0 |
| [Rough.js](https://github.com/rough-stuff/rough) 4.6.6 | Hand-drawn lines for the sketch style | MIT (`vendor/rough.LICENSE`) |
| [Caveat](https://github.com/googlefonts/caveat) | Hand-written font for the sketch style | SIL OFL 1.1 (`fonts/OFL-Caveat.txt`) |
| [Playwright for Python](https://playwright.dev/python/) (installed by pip) | Drives Edge/Chrome for PNG/SVG export from the command line | Apache-2.0 |

Brand logos are trademarks of their owners and are included for identification only.
The official AWS, Azure and Google Cloud architecture icon sets are not included because their terms do not allow redistribution.

## Ideas

No code from these is included, but the readability checks and the `clearflow-diagrams` skill borrow ideas from them:

- [Diagram Design](https://github.com/cathrynlavery/diagram-design) by Cathryn Lavery (MIT): its catalogue of diagram types, used for the skill's "pick the shape" table.
- [excalidraw-diagram-skill](https://github.com/coleam00/excalidraw-diagram-skill) by Cole Medin: the idea that a diagram's shape should carry its meaning, the "would the structure alone show it?" and "does it teach something concrete?" tests, and a render, look and fix loop. Written in Clearflow's own words.
