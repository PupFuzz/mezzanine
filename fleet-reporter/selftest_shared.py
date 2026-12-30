"""selftest_shared.py — what the suites beside it share: the plant, which all three use, and the TLS ingest stub, which
`fleet-reporter.selftest.py` and `install.selftest.py` build their sites on. Each suite is run as a script, which puts
this directory on its import path. Not installed on a seat.
"""
from __future__ import annotations

import gzip
import http.server
import json
import ssl
import subprocess
import threading
from pathlib import Path


def plant(text: str, *subs: tuple[str, str], where: str = "the reporter") -> str:
    """`text` with each (anchor, replacement) applied in turn. An anchor that is not there exactly once raises: absent,
    it leaves the RED running a sound copy; there twice, it may put the defect at a site the test does not mean."""
    for old, new in subs:
        found = text.count(old)
        if found != 1:
            raise AssertionError(f"plant anchor found {found} times in {where}, not once: {old!r}")
        text = text.replace(old, new)
    return text


def tls_cert(key: Path, crt: Path, names: str = "IP:127.0.0.1") -> None:
    """A throwaway self-signed certificate for `names` (a subjectAltName list). A client reaches the stub by one of
    those names only."""
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(key), "-out", str(crt),
                    "-days", "2", "-subj", "/CN=127.0.0.1", "-addext", f"subjectAltName={names}"],
                   check=True, capture_output=True)


class StubHandler(http.server.BaseHTTPRequestHandler):
    """The connection half of a stub site. A suite's subclass adds `do_GET` and `do_POST`: what its site answers."""

    protocol_version = "HTTP/1.1"
    # A client that goes away mid-connection (a flusher the suite killed, a kept-alive socket dropped at process
    # exit) is not a stub failure, and its traceback is not a finding.
    CLIENT_GONE: "type | tuple" = (BrokenPipeError, ConnectionResetError, ssl.SSLError)

    def log_message(self, *a) -> None:  # keep the suite's output readable
        pass

    def handle(self) -> None:
        try:
            super().handle()
        except self.CLIENT_GONE:
            pass

    def read_body(self) -> bytes:
        raw = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        return gzip.decompress(raw) if self.headers.get("Content-Encoding") == "gzip" else raw

    def answer(self, status: int, body, headers: "dict | None" = None) -> None:
        """Answer `body`: bytes and text as they are, anything else as JSON. `headers` are sent after the stub's own
        Content-Type and never replace it."""
        text = body if isinstance(body, (bytes, str)) else json.dumps(body)
        raw = text.encode() if isinstance(text, str) else text
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class IngestStub:
    """A real TLS server on 127.0.0.1, answering with `handler` and trusted through the reporter's own `ca_file` key.
    `host` is the name its address carries, one the certificate names. It serves from the moment this returns, so a
    subclass sets what its handler reads first."""

    def __init__(self, handler: "type[StubHandler]", key: Path, crt: Path, host: str = "127.0.0.1") -> None:
        self.key, self.crt = key, crt
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(str(crt), str(key))
        self.httpd.socket = ctx.wrap_socket(self.httpd.socket, server_side=True)
        self.port = self.httpd.server_address[1]
        self.site = f"https://{host}:{self.port}"
        self.url = self.site + "/api/ingest/events"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def stop(self) -> None:
        self.httpd.shutdown()
