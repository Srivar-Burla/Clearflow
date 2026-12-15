"""Clearflow desktop app: a native window (Edge WebView2 on Windows, WebKit on macOS) that shows
the editor page from disk and talks to Python through pywebview's js_api.
No web server runs and no port is opened."""
from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import traceback
from pathlib import Path

from . import REPO, __version__, icons, standalone, updater
from . import filescout_bridge as fsb   # File Scout instead of Finder on a Mac, when installed

TITLE = "Clearflow"
STATIC = Path(__file__).parent / "static"
WIN = sys.platform == "win32"
MAC = sys.platform == "darwin"
LOG = Path.home() / ".clearflow" / "clearflow.log"

_window = None


def _log_to_file():
    # Started without a console (pythonw, or from the Mac app): keep output in a log file.
    if sys.stdout is None or sys.stderr is None or os.environ.get("CLEARFLOW_LOG"):
        LOG.parent.mkdir(parents=True, exist_ok=True)
        f = open(LOG, "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = f


def _message(text):
    try:
        if WIN:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, text, TITLE, 0x10)
        elif MAC:
            subprocess.run(["osascript", "-e", "on run argv", "-e",
                            'display alert "Clearflow" message (item 1 of argv) as critical', "-e", "end run", text])
    except Exception:
        pass
    print(text, file=sys.stderr)


def ensure_bundle() -> Path:
    """The editor page loads from file://, where ES modules and fetch() don't work, so the core
    modules are joined into one classic script. Rebuilt whenever a core file is newer."""
    out = STATIC / "core" / "bundle.js"
    srcs = [STATIC / "core" / n for n in (*standalone.CORE_ORDER, "examples.js")]
    if out.exists() and all(out.stat().st_mtime >= s.stat().st_mtime for s in srcs):
        return out
    examples = (STATIC / "core" / "examples.js").read_text(encoding="utf-8").replace("export const EXAMPLES", "window.ClearflowExamples")
    out.write_text(standalone.core_bundle() + "\n" + examples, encoding="utf-8")
    return out


def _dark_mode():
    try:
        if WIN:
            import winreg
            k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
            return winreg.QueryValueEx(k, "AppsUseLightTheme")[0] == 0
        if MAC:
            r = subprocess.run(["defaults", "read", "-g", "AppleInterfaceStyle"], capture_output=True, text=True)
            return r.stdout.strip() == "Dark"
    except Exception:
        pass
    return False


def _first(result):
    if not result:
        return None
    return result if isinstance(result, str) else result[0]


# ---------- in-app updates (updater.py does the work; static/core/updates.js shows it) ----------
ROOT = Path(__file__).resolve().parents[2]   # the install folder: app/, .venv, Clearflow.exe or Clearflow.app


def _update_plan(top: Path) -> "updater.Plan":
    """How a downloaded release replaces this install: the release's own installer, run again
    on this folder without prompts."""
    if WIN:
        return updater.Plan(
            items=["app", "examples", "bin", "src", "Clearflow.exe", "README.md", "LICENSE", "THIRD_PARTY.md"],
            install=['powershell -NoProfile -ExecutionPolicy Bypass -File "%NEW%\\windows\\install.ps1" -Target "%ROOT%"',
                     "if errorlevel 1 goto restore"],
            check="Clearflow.exe", start='start "" "%APP%Clearflow.exe"',
            unattended="CLEARFLOW_UNATTENDED", marker="windows/install.ps1")
    return updater.Plan(
        items=["app", "examples", "Clearflow.app", "README.md", "LICENSE", "THIRD_PARTY.md"],
        install=['/bin/bash "$NEW/mac/install.sh" "$DIR" </dev/null || restore'],
        check="Clearflow.app/Contents/MacOS/Clearflow", start='open "$DIR/Clearflow.app"',
        unattended="CLEARFLOW_UNATTENDED", marker="mac/install.sh")


def _can_update() -> str | None:
    if not (WIN or MAC):
        return "Updates work on Windows and macOS only."
    launcher = ROOT / ("Clearflow.exe" if WIN else "Clearflow.app")
    if not launcher.exists() or not (ROOT / ".venv").is_dir():
        return "Clearflow can only update itself when it runs from its install folder. Update by hand this time."
    return None


UPDATES = updater.Updater(TITLE, REPO, __version__, ROOT, _update_plan, _can_update)

FILE_TYPES = ("Mermaid diagrams (*.mmd;*.mermaid;*.md)", "All files (*.*)")


class Api:
    """Called from the page as window.pywebview.api.<name>(...)."""

    def __init__(self, path: Path | None):
        self.path = path

    def _doc(self, p: Path):
        text = p.read_text(encoding="utf-8")
        if p.suffix.lower() in (".md", ".markdown"):
            import re
            m = re.search(r"^```mermaid[^\n]*\n(.*?)^```", text, re.S | re.M)
            text = m.group(1) if m else text
            self.path = None  # don't write diagrams back over a Markdown file
            return {"path": None, "name": p.stem + ".mmd", "text": text, "folder": str(p.parent)}
        self.path = p
        return {"path": str(p), "name": p.name, "text": text, "folder": str(p.parent)}

    def version(self):
        return __version__

    def font_css(self):
        css = standalone.font_css() + standalone.sketch_font_css()
        mono = base64.b64encode((STATIC / "fonts" / "jetbrains-mono-latin-400-normal.woff2").read_bytes()).decode()
        return css + '@font-face{font-family:"JetBrains Mono";font-weight:400;src:url(data:font/woff2;base64,%s) format("woff2")}' % mono

    def initial_file(self):
        if self.path and self.path.exists():
            return self._doc(self.path)
        return None

    def open(self):
        start = str(self.path.parent) if self.path else None
        r = fsb.pick("file", app="Clearflow", title="Open a diagram", start=start, types=["mmd", "mermaid", "md", "txt"])
        if r is not fsb.UNAVAILABLE:
            p = r[0] if r else None
        else:
            p = _first(_window.create_file_dialog(_open_dialog(), file_types=FILE_TYPES))
        return self._doc(Path(p)) if p else None

    @staticmethod
    def _ask_save(folder, filename, file_types, title):
        """Where to save: File Scout's save window when it is installed, else the system dialog."""
        r = fsb.pick("save", app="Clearflow", title=title, start=folder, name=filename)
        if r is not fsb.UNAVAILABLE:
            return r[0] if r else None
        return _first(_window.create_file_dialog(_save_dialog(), directory=folder,
                                                 save_filename=filename, file_types=file_types))

    def save(self, text, name=None, save_as=False):
        target = self.path
        if save_as or not target:
            folder = str(self.path.parent) if self.path else str(Path.home() / "Documents")
            p = self._ask_save(folder, name or "diagram.mmd", ("Mermaid diagram (*.mmd)",), "Save the diagram")
            if not p:
                return {"cancelled": True}
            target = Path(p if p.lower().endswith((".mmd", ".mermaid")) else p + ".mmd")
        try:
            target.write_text(text, encoding="utf-8")
        except OSError as e:
            return {"error": f"Could not save {target.name}: {e}"}
        self.path = target
        return {"path": str(target), "name": target.name}

    def export(self, kind, data, name):
        """kind: 'svg' (text) or 'png' (data URL). Asks where to save, next to the diagram by default."""
        folder = str(self.path.parent) if self.path else str(Path.home() / "Documents")
        p = self._ask_save(folder, f"{name}.{kind}", (f"{kind.upper()} image (*.{kind})",), f"Export as {kind.upper()}")
        if not p:
            return {"cancelled": True}
        out = Path(p if p.lower().endswith("." + kind) else f"{p}.{kind}")
        try:
            if kind == "png":
                out.write_bytes(base64.b64decode(data.split(",", 1)[-1]))
            else:
                out.write_text(data, encoding="utf-8")
        except OSError as e:
            return {"error": f"Could not save {out.name}: {e}"}
        return {"path": str(out), "name": out.name}

    def icons(self, names):
        return icons.resolve_many(list(names or []))

    def icon_search(self, q):
        return icons.search(q or "")

    def update_state(self, _=None):
        return UPDATES.state()

    def update_check(self, _=None):
        return UPDATES.check()

    def update_set_auto(self, on):
        return UPDATES.set_auto(bool(on))

    def update_install(self, _=None):
        res = UPDATES.install()
        if res.get("ok"):
            updater.quit_soon(_window.destroy)
        return res

    def update_open_page(self, url):
        if isinstance(url, str) and url.startswith("https://github.com/"):
            import webbrowser
            webbrowser.open(url)

    def show_in_folder(self, path):
        if path and os.path.exists(path):
            if fsb.reveal(path):
                return
            if WIN:
                subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])
            elif MAC:
                subprocess.Popen(["open", "-R", path])


def _open_dialog():
    import webview
    return getattr(webview, "FileDialog", None).OPEN if hasattr(webview, "FileDialog") else webview.OPEN_DIALOG


def _save_dialog():
    import webview
    return getattr(webview, "FileDialog", None).SAVE if hasattr(webview, "FileDialog") else webview.SAVE_DIALOG


def run(file: str | None = None, debug: bool = False) -> int:
    global _window
    _log_to_file()
    try:
        import webview
    except Exception:
        traceback.print_exc()
        _message("Clearflow could not start because a package is missing (pywebview).\n\n"
                 "Run the installer again, then try once more.")
        return 1
    path = Path(file).resolve() if file else None
    if path and not path.exists():
        path.write_text("flowchart LR\n  A[Start] --> B[Finish]\n", encoding="utf-8")
    ensure_bundle()
    if WIN:
        try:
            import ctypes
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Linework.Clearflow")
        except Exception:
            pass
    if MAC:
        try:
            from Foundation import NSBundle
            info = NSBundle.mainBundle().localizedInfoDictionary() or NSBundle.mainBundle().infoDictionary()
            info["CFBundleName"] = TITLE
        except Exception:
            pass
    url = (STATIC / "index.html").resolve().as_uri()
    _window = webview.create_window(
        TITLE + (f" · {path.name}" if path else ""), url=url, js_api=Api(path), width=1440, height=900,
        min_size=(760, 520), background_color="#0B0B0C" if _dark_mode() else "#FFFFFF")
    icon = STATIC / ("icon.ico" if WIN else "icon-512.png")
    try:
        webview.start(gui="edgechromium" if WIN else None, icon=str(icon) if icon.exists() else None,
                      debug=debug, private_mode=False, storage_path=str(Path.home() / ".clearflow" / "webview"))
    except Exception as e:
        traceback.print_exc()
        need = ("It needs Microsoft Edge WebView2, which comes with Windows 10 and 11. If it is missing, install the "
                "WebView2 Runtime from Microsoft, then try again." if WIN else "Run the installer again, then try once more.")
        _message(f"Clearflow could not open its window.\n\n{need}\n\nDetails: {e}")
        return 1
    return 0
