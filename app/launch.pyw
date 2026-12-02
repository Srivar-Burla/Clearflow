"""Starts Plainsight from shortcuts and file associations, wherever they run from."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from plainsight.__main__ import main  # noqa: E402

sys.exit(main(sys.argv[1:] or ["edit"]))
