"""Local web server for the Plainsight editor and the headless renderer. Listens on 127.0.0.1 only."""
from __future__ import annotations

import json
import mimetypes
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import __version__, icons

STATIC = Path(__file__).parent / "static"
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("font/woff2", ".woff2")


class State:
    def __init__(self, file: Path | None = None):
        self.file = file
        self.token = secrets.token_urlsafe(16)
        self.last_ping = None


def make_handler(state: State):
    class Handler(BaseHTTPRequestHandler):
        server_version = "Plainsight/" + __version__

        def log_message(self, *a):  # quiet
            pass

        # Only pages served by this server may call the API (blocks other sites in the browser).
        def _same_origin(self) -> bool:
            host = self.headers.get("Host", "")
            if not (host.startswith("127.0.0.1:") or host.startswith("localhost:")):
                return False
            origin = self.headers.get("Origin")
            if origin and origin not in (f"http://{host}",):
                return False
            site = self.headers.get("Sec-Fetch-Site")
            return site in (None, "same-origin", "none")

        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _json(self, obj, code=200):
            self._send(code, json.dumps(obj).encode(), "application/json")

        def do_GET(self):
            if not self._same_origin():
                return self._send(403, b"Forbidden", "text/plain")
            url = urlparse(self.path)
            q = parse_qs(url.query)
            if url.path == "/api/icons":
                names = [n for n in q.get("names", [""])[0].split(",") if n]
                return self._json(icons.resolve_many(names))
            if url.path == "/api/icon-search":
                return self._json(icons.search(q.get("q", [""])[0]))
            if url.path == "/api/file":
                if not state.file:
                    return self._json({"path": None, "text": None})
                text = state.file.read_text(encoding="utf-8") if state.file.exists() else ""
                return self._json({"path": str(state.file), "name": state.file.name, "text": text, "token": state.token})
            if url.path == "/api/ping":
                import time
                state.last_ping = time.time()
                return self._json({"ok": True})
            if url.path == "/api/version":
                return self._json({"version": __version__})
            path = url.path.lstrip("/") or "index.html"
            target = (STATIC / path).resolve()
            if STATIC.resolve() not in target.parents and target != STATIC.resolve() or not target.is_file():
                return self._send(404, b"Not found", "text/plain")
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            return self._send(200, target.read_bytes(), ctype)

        def do_POST(self):
            if not self._same_origin():
                return self._send(403, b"Forbidden", "text/plain")
            url = urlparse(self.path)
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length > 20_000_000:
                return self._json({"error": "Too large"}, 413)
            body = json.loads(self.rfile.read(length) or b"{}")
            if url.path == "/api/save":
                if body.get("token") != state.token or not state.file:
                    return self._json({"error": "No file is open from disk. Use Download instead."}, 400)
                state.file.write_text(body.get("text", ""), encoding="utf-8")
                return self._json({"ok": True, "path": str(state.file)})
            if url.path == "/api/save-beside":
                # Writes an export (svg/png) next to the open file.
                if body.get("token") != state.token or not state.file:
                    return self._json({"error": "No file is open from disk."}, 400)
                ext = body.get("ext")
                if ext not in ("svg", "png"):
                    return self._json({"error": "Bad type"}, 400)
                out = state.file.with_suffix("." + ext)
                data = body.get("data", "")
                if ext == "png":
                    import base64
                    out.write_bytes(base64.b64decode(data.split(",", 1)[-1]))
                else:
                    out.write_text(data, encoding="utf-8")
                return self._json({"ok": True, "path": str(out)})
            return self._json({"error": "Not found"}, 404)

    return Handler


def start(file: Path | None = None, port: int = 0) -> tuple[ThreadingHTTPServer, State]:
    state = State(file)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), make_handler(state))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, state
