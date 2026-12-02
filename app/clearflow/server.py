"""Short-lived local server for headless rendering from the command line (render/check).
Listens on 127.0.0.1 only and stops when the command finishes. The desktop app does not use it."""
from __future__ import annotations

import json
import mimetypes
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


def make_handler(state: State):
    class Handler(BaseHTTPRequestHandler):
        server_version = "Clearflow/" + __version__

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
            if url.path == "/api/version":
                return self._json({"version": __version__})
            path = url.path.lstrip("/") or "index.html"
            target = (STATIC / path).resolve()
            if STATIC.resolve() not in target.parents and target != STATIC.resolve() or not target.is_file():
                return self._send(404, b"Not found", "text/plain")
            ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            return self._send(200, target.read_bytes(), ctype)

    return Handler


def start(file: Path | None = None, port: int = 0) -> tuple[ThreadingHTTPServer, State]:
    state = State(file)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), make_handler(state))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, state
