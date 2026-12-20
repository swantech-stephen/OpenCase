"""A small HTTP service around Free Law Project's eyecite, for SuperSuit (issue #77).

  GET  /            -> "ok"
  POST /citations   {"text": "..."} -> {"citations": [{ type, text, corrected, start, end, volume, reporter,
                    page, title, section, plaintiff, defendant, year, pinCite, court }]}

Only the standard library besides eyecite. Listens on PORT (default 8000).
"""
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from eyecite import get_citations
from eyecite.models import UnknownCitation

MAX_TEXT = 5_000_000


def describe(c):
    groups = dict(getattr(c, "groups", {}) or {})
    meta = getattr(c, "metadata", None)
    get = lambda name: getattr(meta, name, None) if meta is not None else None
    start, end = c.span()
    out = {
        "type": type(c).__name__,
        "text": c.matched_text(),
        "corrected": c.corrected_citation(),
        "start": start,
        "end": end,
        "volume": groups.get("volume"),
        "reporter": groups.get("reporter"),
        "page": groups.get("page"),
        "title": groups.get("title"),
        "section": groups.get("section"),
        "plaintiff": get("plaintiff"),
        "defendant": get("defendant"),
        "year": get("year"),
        "pinCite": get("pin_cite"),
        "court": get("court"),
    }
    return {k: v for k, v in out.items() if v not in (None, "")}


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._send(200, b"ok", "text/plain")

    def do_POST(self):
        if self.path.rstrip("/") != "/citations":
            return self._send(404, {"error": "Not found"})
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_TEXT * 4:
            return self._send(413, {"error": "Text too long"})
        try:
            text = str(json.loads(self.rfile.read(length) or b"{}").get("text") or "")[:MAX_TEXT]
        except ValueError:
            return self._send(400, {"error": "Send JSON: {\"text\": \"...\"}"})
        found = [describe(c) for c in get_citations(text) if not isinstance(c, UnknownCitation)]
        self._send(200, {"citations": found})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8000"))), Handler).serve_forever()
