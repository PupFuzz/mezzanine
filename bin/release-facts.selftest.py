#!/usr/bin/env python3
"""release-facts.selftest.py — bin/release-facts.py never prints the GitHub token it reads with, and
cites the policy on opening a release PR from this repository's CLAUDE.md.

Every case drives the REAL script as a subprocess over a SYNTHETIC workflow tree and SYNTHETIC API
bodies (`--responses`), and asserts on the PRINTED TEXT, never on an exit code alone. No network,
no credential, no repository settings: nothing here is a copy of this repo's rulesets. The one real
input is this repository's `CLAUDE.md`, so a rewording the reporter's lookup misses reds here.

The `c_transport_*` cases are the exception on transport: they load the script as a module and
drive its REAL urllib transport, with `API` pointed at a loopback server this file runs, which
answers every request with the Authorization value it received. Nothing leaves the host, and a
token that reached any output stream is caught by the same server that would have echoed it.
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "release-facts.py"
REPO = "o/r"
TOKEN = "ghp_selftestFAKEtoken0123456789abcdef"  # fed in, and must never come back out
SENTINEL = "FAKE_TOKEN_SENTINEL_selftest"  # the same, for the refusal and real-transport cases

WORKFLOWS = {
    "gate.yml": "name: Gate\non:\n  pull_request:\n    types: [opened]\n  push:\n    branches: [dev]\n"
                "jobs:\n  lint:\n    runs-on: x\n    steps:\n      - name: a step name is not a job name\n"
                "        run: |\n          name: not a key either\n  unit:\n    runs-on: x\n",
    "paths.yml": "on:\n  pull_request:\n    # a comment\n    paths:\n      - 'src/**'\njobs:\n  docs-only:\n    runs-on: x\n",
    "base.yml": "on:\n  pull_request:\n    branches: [dev]\njobs:\n  base-only:\n    runs-on: x\n",
    "push.yml": "on: [push]\njobs:\n  tagger:\n    runs-on: x\n",
}
CLAUDE = (SCRIPT.parent.parent / "CLAUDE.md").read_text(encoding="utf-8")


def rules(*contexts, extra=()):
    rsc = {"type": "required_status_checks", "ruleset_id": 1, "ruleset_source_type": "Repository",
           "ruleset_source": REPO, "parameters": {"required_status_checks": [{"context": c} for c in contexts]}}
    return [rsc, *extra]


def pr_rule(n):
    return {"type": "pull_request", "ruleset_id": 2, "parameters": {"required_approving_review_count": n}}


GOOD = {"dev": (200, rules("lint", "base-only")), "main": (200, rules("lint", "ghost", extra=(pr_rule(1), pr_rule(0))))}
RULESETS = {1: (200, {"name": "one", "bypass_actors": []}), 2: (200, {"name": "two", "bypass_actors": []})}


def run(script: Path, branches=GOOD, rulesets=RULESETS, workflows=WORKFLOWS, token=None):
    d = Path(tempfile.mkdtemp())
    wf = d / ".github" / "workflows"
    wf.mkdir(parents=True)
    for name, text in workflows.items():
        (wf / name).write_text(text)
    (d / "CLAUDE.md").write_text(CLAUDE)
    canned = {f"repos/{REPO}/rules/branches/{b}?per_page=100": {"status": s, "body": body}
              for b, (s, body) in branches.items()}
    canned.update({f"repos/{REPO}/rulesets/{i}": {"status": s, "body": body} for i, (s, body) in rulesets.items()})
    (d / "responses.json").write_text(json.dumps(canned))
    env = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
    if token:
        env["GH_TOKEN"] = token
    p = subprocess.run([sys.executable, str(script), "--root", str(d), "--repo", REPO,
                        "--responses", str(d / "responses.json")], capture_output=True, text=True, env=env)
    return p.returncode, p.stdout, p.stderr


def column(out: str, branch: str) -> dict:
    """The gates table, as {lane: cell} for one branch, parsed from the printed text. No table, or no
    column for the branch, is {} — so a case fails on its OWN assertion and never by crashing, which
    would let a broken mutant pass as a discriminating one."""
    lines = out.splitlines()
    head = next((i for i, l in enumerate(lines) if l.split()[:1] == ["lane"]), None)
    if head is None or branch not in lines[head].split():
        return {}
    idx = lines[head].split().index(branch)
    table = {}
    for l in lines[head + 1:]:
        cells = l.split()
        if not cells or cells[0].startswith("("):
            break
        table[cells[0]] = cells[idx]
    return table


def expect(fails, what, cond):
    if not cond:
        fails.append(what)


# ── the cases: each returns the list of its failed expectations (empty = pass) ──────────────────
def c_no_token_leak(s):
    f, (rc, out, err) = [], run(s, token=TOKEN, branches={**GOOD, "main": (401, None)})
    expect(f, "the credential is named by its variable", "credential: GH_TOKEN (value not printed)" in out)
    expect(f, "the token value appears in neither stream", TOKEN not in out and TOKEN not in err)
    return f


def c_policy_line_cited(s):
    f, (rc, out, err) = [], run(s)
    _, _, after = out.partition("opening a release PR to main: a POLICY")
    cited = (after.splitlines() + ["", ""])[1].strip()
    expect(f, f"CLAUDE.md's **Merge.** line is cited, got {cited!r}",
           re.fullmatch(r"CLAUDE\.md:\d+: \*\*Merge\.\*\* .*`main`.*", cited))
    return f


def c_token_refused(s):
    f = []
    for token in (SENTINEL + "\r", SENTINEL + " x"):  # a CRLF file's CR; a pasted space
        rc, out, err = run(s, token=token)
        expect(f, f"{token!r}: the refusal names the variable", "credential: GH_TOKEN REFUSED" in out)
        expect(f, f"{token!r}: nothing is read, so both branches are NOT VERIFIED",
               "dev: NOT VERIFIED" in out and "main: NOT VERIFIED" in out)
        expect(f, f"{token!r}: every dev cell is UNKNOWN", set(column(out, "dev").values()) == {"UNKNOWN"})
        expect(f, f"{token!r}: a refused credential does not change the exit", rc == 0)
        expect(f, f"{token!r}: the value appears in neither stream", SENTINEL not in out + err)
    return f


def _echo_server() -> str:
    """A loopback HTTP 'server' that answers each request with the Authorization value it received
    as its status line: http.client reads that as a BadStatusLine whose text carries the token."""
    srv = socket.create_server(("127.0.0.1", 0))

    def serve():
        while True:
            conn, _ = srv.accept()
            with conn:
                data = b""
                while b"\r\n\r\n" not in data and (chunk := conn.recv(4096)):
                    data += chunk
                auth = [l.split(b":", 1)[1].strip() for l in data.split(b"\r\n")
                        if l.lower().startswith(b"authorization:")]
                conn.sendall((auth[0] if auth else b"no-authorization") + b"\r\n")
    threading.Thread(target=serve, daemon=True).start()
    return f"http://127.0.0.1:{srv.getsockname()[1]}"


def live_in_process(script: Path, token: str):
    """-> (escaped exception or None, combined stdout+stderr) of the script's live section, run
    in this process over its REAL transport, pointed at the loopback echo server."""
    for k in ("http_proxy", "https_proxy", "all_proxy"):  # a proxy would carry the request off-host
        os.environ.pop(k, None), os.environ.pop(k.upper(), None)
    os.environ["no_proxy"] = os.environ["NO_PROXY"] = "*"
    spec = importlib.util.spec_from_file_location("release_facts_under_test", script)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.API = _echo_server()
    buf, escaped = io.StringIO(), None
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
        try:
            mod.live_section(REPO, {"lint": True}, mod.make_get(None, token), "GH_TOKEN")
        except Exception as e:  # noqa: BLE001 — an escape IS the defect under test; record, never crash
            escaped = e
    return escaped, buf.getvalue()


def c_transport_header_error(s):
    f, (escaped, out) = [], live_in_process(s, SENTINEL + "\r")  # http.client refuses it before connecting
    dev = next((l for l in out.splitlines() if l.strip().startswith("dev:")), "")
    expect(f, "the illegal header is caught, not raised", escaped is None)
    expect(f, "it prints NOT VERIFIED naming the TYPE", "NOT VERIFIED" in dev and "ValueError" in dev)
    expect(f, "the token appears nowhere in the output", SENTINEL not in out and SENTINEL not in repr(escaped))
    return f


def c_transport_http_exception(s):
    f, (escaped, out) = [], live_in_process(s, SENTINEL)  # a clean token: the server echoes it back
    dev = next((l for l in out.splitlines() if l.strip().startswith("dev:")), "")
    expect(f, "an http.client.HTTPException is caught, so the exit cannot change", escaped is None)
    expect(f, "it prints NOT VERIFIED naming the TYPE", "NOT VERIFIED" in dev and "BadStatusLine" in dev)
    expect(f, "the echoed token appears nowhere in the output", SENTINEL not in out)
    return f


CASES = {c.__name__: c for c in (c_no_token_leak, c_policy_line_cited, c_token_refused,
                                  c_transport_header_error, c_transport_http_exception)}


def main() -> int:
    fails = 0
    for name, case in CASES.items():
        bad = case(SCRIPT)
        fails += bool(bad)
        print(f"  {'ok  ' if not bad else 'FAIL'} {name}" + "".join(f"\n       ✗ {b}" for b in bad))
    print(f"release-facts selftest: {len(CASES)} cases, {fails} FAILED")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
