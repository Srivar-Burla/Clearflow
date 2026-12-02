"""Plainsight renderer bundled with the skill. Same commands as the `plainsight` CLI:

  python scripts/render.py render diagram.mmd -o diagram.png   (needs Chrome, Edge or Playwright's Chromium)
  python scripts/render.py render diagram.mmd -o diagram.html  (needs nothing: one self-contained page)
  python scripts/render.py check diagram.mmd
  python scripts/render.py icons database
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plainsight.__main__ import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
