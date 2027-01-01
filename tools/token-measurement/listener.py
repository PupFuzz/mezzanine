#!/usr/bin/env python3
"""A local OTLP/HTTP receiver that writes each request to a private file, and fails two on purpose.

    python3 listener.py --dir DIR --port PORT [--refuse 2] [--hold 5]

Request number `--refuse` is answered 503. Request number `--hold` is taken in and left unanswered until
the sender closes the connection. Every other request is answered 200. 0 means never. Each body is
written to DIR/<number>.body, and each request adds a line to DIR/requests.jsonl; a held request adds a
second line when its sender gives up. It listens on 127.0.0.1 only. Stop it with Ctrl-C; started again on
the same directory it continues the numbering.

The value of the Authorization header is not written: only the call number the kit's own headers helper
put in it.
"""
import argparse
import hashlib
import json
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def read_body(headers, stream):
    """The request body, whether its length is declared or it is sent in chunks."""
    if headers.get("Transfer-Encoding", "").lower() != "chunked":
        return stream.read(int(headers.get("Content-Length", 0)))
    body = b""
    while True:
        size = int(stream.readline().split(b";")[0], 16)
        if size == 0:
            while stream.readline().strip():
                pass
            return body
        body += stream.read(size)
        stream.readline()


class Listener(ThreadingHTTPServer):
    def __init__(self, directory, port, refuse, hold):
        self.directory, self.refuse, self.hold = Path(directory), refuse, hold
        self.lock = threading.Lock()
        super().__init__(("127.0.0.1", port), Handler)
        self.count = len(list(self.directory.glob("*.body")))

    def note(self, row):
        fd = os.open(self.directory / "requests.jsonl", os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
        os.write(fd, (json.dumps(row) + "\n").encode())
        os.close(fd)
        print(json.dumps(row), flush=True)

    def record(self, path, headers, body):
        """Write one request down and return its number and what to do with it."""
        call = re.fullmatch(r"Bearer measurement-(\d+)", headers.get("Authorization", ""))
        with self.lock:
            self.count += 1
            n = self.count
            action = {self.refuse: "refused", self.hold: "held"}.get(n, "accepted")
            fd = os.open(self.directory / f"{n:04d}.body", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(body)
            self.note({"n": n, "at": time.time(), "path": path, "action": action, "bytes": len(body),
                       "sha256": hashlib.sha256(body).hexdigest(), "content_type": headers.get("Content-Type"),
                       "content_encoding": headers.get("Content-Encoding"),
                       "helper_call": int(call[1]) if call else None})
        return n, action


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def handle(self):
        try:
            super().handle()
        except ConnectionResetError:
            pass  # A sender that exits drops the connection it kept open; every request on it is already noted.

    def do_POST(self):
        n, action = self.server.record(self.path, self.headers, read_body(self.headers, self.rfile))
        if action == "held":
            self.wait_until_abandoned(n)
            return
        answer = b"{}"
        self.send_response(503 if action == "refused" else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)

    def wait_until_abandoned(self, n):
        began = time.time()
        try:
            while self.connection.recv(4096):
                pass
        except ConnectionResetError:
            pass
        self.close_connection = True
        self.server.note({"n": n, "at": time.time(), "abandoned_after_s": round(time.time() - began, 3)})

    def log_message(self, *args):
        """Nothing: `note` prints the one line per request."""


def main():
    p = argparse.ArgumentParser(description="Receive OTLP requests on this machine and write them down.")
    p.add_argument("--dir", required=True)
    p.add_argument("--port", required=True, type=int)
    p.add_argument("--refuse", type=int, default=2)
    p.add_argument("--hold", type=int, default=5)
    a = p.parse_args()
    if not Path(a.dir).is_dir():
        p.error(f"no directory {a.dir}: copy the command `kit.py prepare` printed")
    with Listener(a.dir, a.port, a.refuse, a.hold) as server:
        print(f"listening on http://127.0.0.1:{server.server_port}, writing to {a.dir}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("stopped")


if __name__ == "__main__":
    main()
