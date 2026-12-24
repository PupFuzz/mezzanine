#!/usr/bin/env python3
"""light-hook.selftest.py — the light hook step, its tray and the flusher's drain (D1 § 2.4), on Linux.

A seat with `light_hooks: true` runs a shell line for each hook instead of a Node process. The line is
`install.js`'s `lightCommand`; this suite runs that very line, under `dash` and `bash --posix`, with the real
reporter behind it. The switch, the wiring and the uninstall are `install.selftest.py`'s.

Every reporter process gets a throwaway HOME, config and spool, and a tray under a directory this run makes in
/dev/shm, named to the reporter by its FLEET_REPORTER_RUNTIME_DIR seam. Nothing of the account's own seat is read
or written. Each RED plants its defect in a copy of the reporter. A flusher this run starts is stopped by its pid,
and the last section looks for any that is left.

Usage: python3 fleet-reporter/light-hook.selftest.py [--only <words of a section's title>] [--reporter-dir <dir>]
Exit: 0 every check passed · 1 a check failed · 2 a tool it needs is missing, or this is not Linux.
"""
from __future__ import annotations

import argparse
import atexit
import json
import os
import re
import resource
import shutil
import signal
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
AP = argparse.ArgumentParser()
AP.add_argument("--only", default="")
AP.add_argument("--reporter-dir", default=str(HERE))
ARGS = AP.parse_args()
CO = Path(ARGS.reporter_dir).resolve()
REPORTER = CO / "fleet-reporter.js"
FIXED_CLOCK = HERE / "fixed-clock.cjs"
SHELLS = [["dash", "-c"], ["bash", "--posix", "-c"]]
NODE = shutil.which("node")

if sys.platform != "linux" or not NODE or not all(shutil.which(s[0]) for s in SHELLS):
    print("light-hook.selftest: needs Linux, node, dash and bash: NOTHING MEASURED", file=sys.stderr)
    sys.exit(2)

TMP = Path(tempfile.mkdtemp(prefix="fr-light-"))
SHM = Path(tempfile.mkdtemp(prefix="fr-light-", dir="/dev/shm"))
PROCS: list[subprocess.Popen] = []


@atexit.register
def _clean() -> None:
    for p in PROCS:
        if p.poll() is None:
            p.kill()
            p.wait()
    shutil.rmtree(TMP, ignore_errors=True)
    shutil.rmtree(SHM, ignore_errors=True)


fails = 0


def eq(what: str, want, got) -> None:
    global fails
    if want == got:
        print(f"  ok   {what}")
    else:
        fails += 1
        print(f"  FAIL {what}\n       expected {str(want)[:1500]}\n       got      {str(got)[:1500]}", file=sys.stderr)


def section(title: str) -> bool:
    if ARGS.only not in title:
        return False
    print(f"\n== {title} ==", flush=True)
    return True


def node_eval(code: str, *args: str, env: "dict | None" = None) -> str:
    r = subprocess.run([NODE, "-e", code, *args], capture_output=True, text=True, env=env)
    if r.returncode:
        raise SystemExit(f"light-hook.selftest: node -e failed: {r.stderr[-800:]}")
    return r.stdout


K = json.loads(node_eval("process.stdout.write(JSON.stringify(require(process.argv[1]).K))", str(REPORTER)))
FIXTURES = {f.stem: json.loads(f.read_text())["shapes"][0] for f in sorted((HERE / "fixtures" / "hooks").glob("*.json"))}
SID, SID2 = "11111111-2222-4333-8444-000000000000", "11111111-2222-4333-8444-000000000001"
MIN = 60_000
# One minute into a past hour: a case's minutes cross no bucket.
T0 = (int(time.time()) // 3600 - 1) * 3600_000 + MIN


def wall() -> int:
    return int(time.time() * 1000)


def plant(*subs: tuple[str, str]) -> Path:
    """A copy of the reporter with each (old, new) applied; an anchor that is not there exactly once raises."""
    d = Path(tempfile.mkdtemp(prefix="plant-", dir=TMP))
    src = REPORTER.read_text(encoding="utf-8")
    for old, new in subs:
        assert src.count(old) == 1, f"plant anchor found {src.count(old)} times: {old[:80]!r}"
        src = src.replace(old, new)
    (d / "fleet-reporter.js").write_text(src, encoding="utf-8")
    return d / "fleet-reporter.js"


# Not wired, so it has no fixture; a settings.json written by an earlier version still delivers it.
OLD_HOOK = {"PermissionRequest": {"tool_name": "Bash", "tool_input": {"command": "x"}, "permission_suggestions": None}}


def payload(hook: str, **over) -> dict:
    p = {k: v for k, v in {**OLD_HOOK, **FIXTURES}[hook].items() if not k.startswith("_")}
    return {**p, "session_id": SID, "hook_event_name": hook, "transcript_path": "/nonexistent", **over}


def pre(ref: str, **over) -> dict:
    return payload("PreToolUse", **{"tool_name": "Bash", "tool_use_id": ref, "tool_input": {"command": f"echo {ref}"}, **over})


def post(ref: str, **over) -> dict:
    """A completion with no `duration_ms` of the harness's, so its duration is the reporter's own arithmetic."""
    p = payload("PostToolUse", **{"tool_name": "Bash", "tool_use_id": ref, "tool_input": {"command": f"echo {ref}"}, "tool_response": {"stdout": "x"}, **over})
    p.pop("duration_ms", None)
    return p


class Seat:
    count = 0
    pid = 100_000   # the last made-up writer pid

    def __init__(self, name: str, *, reporter: "Path | None" = None, light: bool = True, runtime: "Path | None" = None):
        Seat.count += 1
        self.id = f"{re.sub('[^a-z0-9]+', '-', name.lower())[:30]}-{Seat.count}"
        self.reporter = reporter or REPORTER
        self.root = TMP / self.id
        self.spool = self.root / "spool"
        self.spool.mkdir(parents=True)
        self.runtime = runtime or SHM / self.id
        self.runtime.mkdir(mode=0o700, exist_ok=True)
        self.tray = self.runtime / "fleet-reporter" / self.id
        self.cfg_path = self.root / "config.json"
        self.cfg = {"seat_id": self.id, "ingest_url": "https://127.0.0.1:9/api/ingest/events", "token": "mzn_" + "A" * 43,
                    "spool_dir": str(self.spool), "ca_file": None, "proxy_url": None, "wrapped_statusline": None, "enabled": True}
        if light:
            self.cfg["light_hooks"] = True
        self.write_cfg()

    def write_cfg(self) -> None:
        tmp = self.cfg_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.cfg))
        os.replace(tmp, self.cfg_path)

    def make_tray(self) -> "Seat":
        self.tray.mkdir(parents=True, mode=0o700, exist_ok=True)
        return self

    def lock(self, at_ms: "int | None" = None) -> None:
        """A flusher lock another process holds, renewed at `at_ms`: a fresh one keeps a hook from starting a flusher."""
        f = self.spool / "flusher.lock"
        f.write_text('{"pid":1,"started_at":"1970-01-01T00:00:00.000Z"}')
        t = (at_ms or wall()) / 1000
        os.utime(f, (t, t))

    def env(self, at_ms: "int | None" = None, **extra) -> dict:
        e = {"HOME": str(self.root), "PATH": os.environ["PATH"], "FLEET_REPORTER_CONFIG": str(self.cfg_path),
             "FLEET_REPORTER_RUNTIME_DIR": str(self.runtime), **{k: str(v) for k, v in extra.items()}}
        if at_ms is not None:
            e.update({"FLEET_REPORTER_NOW_MS": str(at_ms), "FLEET_REPORTER_TEST_CLOCK": "fixed", "NODE_OPTIONS": f"--require={FIXED_CLOCK}"})
        return e

    def run(self, *args: str, stdin: str = "", at: "int | None" = None, **extra) -> subprocess.CompletedProcess:
        return subprocess.run([NODE, str(self.reporter), *args], input=stdin, capture_output=True, text=True, env=self.env(at, **extra), cwd=self.root)

    def hook(self, name: str, p: dict, at: int) -> None:
        self.lock(at)
        self.run("hook", name, stdin=json.dumps(p), at=at)

    def command(self, hook: str, tray: "Path | None" = None) -> str:
        return node_eval("const i=require(process.argv[1]+'/install.js'),r=require(process.argv[1]+'/fleet-reporter.js');"
                         "process.stdout.write(i.lightCommand(r.K,process.argv[2],process.argv[3],null,process.argv[4]))",
                         str(CO), str(self.reporter), hook, str(tray or self.tray))

    def step(self, hook: str, body: "str | bytes", *, shell: "list | None" = None, cmd: "str | None" = None,
             env: "dict | None" = None) -> subprocess.CompletedProcess:
        return subprocess.run([*(shell or SHELLS[0]), cmd or self.command(hook)], input=body.encode() if isinstance(body, str) else body,
                              capture_output=True, env=env or self.env(), cwd=self.root)

    def put(self, hook: str, body: "str | dict", at_ms: int, n: "int | None" = None) -> Path:
        """A delivery as the step leaves it, made at `at_ms`."""
        Seat.pid += 1
        f = self.tray / f"{hook}.{n or Seat.pid}"
        text = body if isinstance(body, str) else json.dumps(body)
        # Renamed into place with its time set, so a running flusher's watch never reads it before both are right.
        tmp = self.tray / ".putting"
        tmp.write_text(text)
        os.utime(tmp, ns=(at_ms * 10**6, at_ms * 10**6))
        tmp.rename(f)
        return f

    def flush(self, at: "int | None" = None, **extra) -> subprocess.CompletedProcess:
        """One flusher pass, the seat's lock free for it."""
        (self.spool / "flusher.lock").unlink(missing_ok=True)
        return self.run("flusher", at=at, FLEET_REPORTER_ONE_PASS=1, **extra)

    def events(self) -> list[dict]:
        return [json.loads(ln)["e"] for f in sorted(self.spool.glob("*.jsonl")) for ln in f.read_text().splitlines()]

    def kinds(self, *kinds: str) -> list[dict]:
        return [e for e in self.events() if e["kind"] in kinds]

    def refs(self) -> list[str]:
        return [e["data"]["harness_call_ref"] for e in self.kinds("tool.start")]

    def counter(self, name: str) -> int:
        """The flusher's total and what the counter sink holds beside it."""
        f = self.spool / "state.json"
        state = json.loads(f.read_text()) if f.exists() else {}
        n, offsets = state.get("counters", {}).get(name, 0), state.get("counter_offsets", {})
        for f in (self.spool / "counters").glob("*.jsonl"):
            for ln in f.read_bytes()[offsets.get(f.stem, 0):].splitlines():
                n += json.loads(ln)["c"].get(name, 0)
        return n

    def waiting(self) -> list[str]:
        return sorted(p.name for p in self.tray.iterdir() if not p.name.startswith(".")) if self.tray.exists() else []

    def log(self) -> str:
        return "".join(f.read_text() for f in (self.spool / "log").glob("*"))


def until(pred, timeout: float = 90.0) -> bool:
    t0 = time.monotonic()
    while time.monotonic() - t0 < timeout:
        try:
            if pred():
                return True
        except (OSError, ValueError, KeyError):
            pass   # a file the flusher is replacing as this reads it
        time.sleep(0.02)
    return False


class Running:
    """A seat's flusher on the wall clock. Its timer pass is `flush_ms` away: ten minutes, unless a case wants the
    pass, so what a case waits for comes from the watch."""

    def __init__(self, s: Seat, *defects: tuple[str, str], flush_ms: int = 600_000):
        self.s = s
        s.reporter = plant((f"FLUSH_MS: {K['FLUSH_MS']},", f"FLUSH_MS: {flush_ms},"), *defects)
        self.p = subprocess.Popen([NODE, str(s.reporter), "flusher"], env=s.env(), cwd=s.root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        PROCS.append(self.p)

    def __enter__(self) -> "Running":
        if not until(lambda: (self.s.spool / "index" / "snapshot.json").exists()):
            raise SystemExit("light-hook.selftest: a flusher this run started never finished its first pass")
        return self

    def __exit__(self, *a) -> None:
        self.p.terminate()
        self.p.wait(60)


def sequences() -> dict:
    """Hook sequences as (hook, payload, ms after T0): every hook, and the rules that read a clock."""
    agent = {"tool_name": "Agent", "tool_input": {"description": "look", "subagent_type": "Explore", "prompt": "p"}}
    launch = {"tool_response": {"status": "async_launched", "agentId": "a1"}}
    todo = {"tool_name": "TodoWrite", "tool_response": {},
            "tool_input": {"todos": [{"content": "One", "activeForm": "Doing one", "status": "in_progress"}]}}
    turn = [
        ("SessionStart", payload("SessionStart", source="startup"), 0),
        ("UserPromptSubmit", payload("UserPromptSubmit"), 1000),
        ("PreToolUse", pre("t1"), 2000), ("PostToolUse", post("t1"), 2 * MIN),
        ("PreToolUse", pre("t2"), 2 * MIN + 500), ("PreToolUse", pre("t3"), 2 * MIN + 600),
        ("PostToolUse", post("t3"), 3 * MIN),
        ("PostToolUseFailure", payload("PostToolUseFailure", tool_name="Bash", tool_use_id="t2", error="Exit code 1"), 3 * MIN + 1),
        ("PreToolUse", pre("t4"), 4 * MIN), ("PermissionRequest", payload("PermissionRequest"), 4 * MIN + 10),
        ("PostToolUse", post("t4"), 5 * MIN),
        ("PreToolUse", pre("t5"), 5 * MIN + 1), ("Notification", payload("Notification", notification_type="permission_prompt"), 5 * MIN + 2),
        ("PermissionDenied", payload("PermissionDenied"), 5 * MIN + 3),
        ("PostToolUse", post("t6", **todo), 6 * MIN), ("Notification", payload("Notification", notification_type="idle_prompt"), 6 * MIN + 1),
        ("Stop", payload("Stop"), 7 * MIN),
    ]
    subagents = [
        ("UserPromptSubmit", payload("UserPromptSubmit"), 0), ("PreToolUse", pre("d1", **agent), 1000),
        ("SubagentStart", payload("SubagentStart", agent_id="a1", agent_type="Explore"), 1100),
        ("PostToolUse", post("d1", **{**agent, **launch}), 1200),
        ("PreToolUse", pre("i1", agent_id="a1"), 2000), ("PostToolUse", post("i1", agent_id="a1"), 3 * MIN),
        ("Stop", payload("Stop", background_tasks=[{"id": "a1"}]), 4 * MIN),
        ("SubagentStop", payload("SubagentStop", agent_id="a1", background_tasks=[]), 9 * MIN),
        ("SubagentStart", payload("SubagentStart", agent_id="a1", agent_type="Explore"), 10 * MIN),
        ("StopFailure", payload("StopFailure", error="rate_limit"), 12 * MIN),
    ]
    clears = [
        ("UserPromptSubmit", payload("UserPromptSubmit"), 0), ("PreToolUse", pre("c1"), 1000),
        ("SessionEnd", payload("SessionEnd", reason="clear"), 2 * MIN),
        # Past the pairing window: this start may not pair with the end four minutes before it.
        ("SessionStart", payload("SessionStart", source="clear", session_id=SID2), 6 * MIN),
        ("PreCompact", payload("PreCompact", session_id=SID2, trigger="auto"), 7 * MIN),
        ("PostCompact", payload("PostCompact", session_id=SID2), 9 * MIN),
        ("SessionEnd", payload("SessionEnd", session_id=SID2, reason="clear"), 9 * MIN + 1000),
        ("SessionStart", payload("SessionStart", source="clear"), 9 * MIN + 2000),
        ("SessionEnd", payload("SessionEnd", reason="logout"), 10 * MIN),
    ]
    crowd = [("PreToolUse", pre(f"s{i}", session_id=f"{SID[:-2]}{i:02d}"), i * MIN) for i in range(18)]
    return {"a turn": turn, "subagents": subagents, "clears and a compaction": clears, "eighteen sessions": crowd}


def view(events: list[dict]) -> list:
    """Events with every id the reporter mints replaced by the order it first appears in."""
    seen: dict = {}

    def norm(k, v):
        if isinstance(v, dict):
            return {kk: norm(kk, vv) for kk, vv in v.items()}
        if isinstance(v, list):
            return [norm(k, x) for x in v]
        if v is not None and k in ("call_id", "request_id", "parent_call_id", "aborted_call_ids", "carried_call_ids"):
            return seen.setdefault(v, f"#{len(seen)}")
        return v
    return [norm(None, {k: v for k, v in e.items() if k not in ("event_id", "seat_id")}) for e in events]


def both_routes(name: str, seq: list, *, each: bool = False, reporter: "Path | None" = None) -> tuple:
    """The same hooks through `hook` and through the tray: the two spools' events, and the tray's seat. `each` runs a
    flusher pass after every hook on both routes; otherwise one pass drains them all. The FLUSHER_START_MS seam
    keeps the restart reap, which every one-pass flusher would run, out of both."""
    end = T0 + max(at for _, _, at in seq) + 10
    a, b = Seat(f"a {name}", light=False), Seat(f"b {name}", reporter=reporter).make_tray()
    for h, p, at in seq:
        a.hook(h, p, T0 + at)
        b.put(h, p, T0 + at)
        if each:
            a.flush(T0 + at, FLEET_REPORTER_FLUSHER_START_MS=0)
            b.flush(T0 + at, FLEET_REPORTER_FLUSHER_START_MS=0)
    a.flush(end, FLEET_REPORTER_FLUSHER_START_MS=0)
    b.flush(end, FLEET_REPORTER_FLUSHER_START_MS=0)
    return view(a.events()), view(b.events()), b


if section("1. THE SAME EVENTS, ORDER, PAIRING AND DURATIONS AS TODAY'S HOOK"):
    seqs = sequences()
    eq("the sequences cover every hook the reporter is wired for, and the one earlier versions wired", sorted({*FIXTURES, *OLD_HOOK}), sorted({h for s in seqs.values() for h, _, _ in s}))
    for nm, sq in seqs.items():
        a, b, sb = both_routes(nm, sq)
        eq(f"GREEN: {nm}: {len(sq)} deliveries minutes apart in one drain give the {len(a)} events of {len(sq)} hooks", a, b)
        eq("  and the tray is empty, every delivery counted", ([], len(sq)), (sb.waiting(), sb.counter("inbox_deliveries")))
    a, b, _ = both_routes("each", seqs["clears and a compaction"], each=True)
    eq("GREEN: one delivery a drain gives the same events", a, b)
    a, b, _ = both_routes("red clock", seqs["a turn"], reporter=plant(
        ("interpretHook(config, spool, d.hook, payload, () => at);", "interpretHook(config, spool, d.hook, payload);")))
    eq("RED: a drain on the flusher's own clock gives other events", False, a == b)
    a, b, _ = both_routes("red journal", seqs["a turn"], reporter=plant(("rec.at = rfc3339(ctx.now());", "rec.at = rfc3339(now());")))
    eq("RED: a journal on the flusher's own clock gives other events", False, a == b)

if section("2. A DELIVERY THAT IS NOT WHOLE"):
    def broken(reporter: "Path | None", age: int) -> tuple:
        s = Seat("broken", reporter=reporter).make_tray()
        s.put("PreToolUse", pre("b1"), T0)
        whole = json.dumps(post("b1"))
        for body in ("", whole[: len(whole) // 2], "{}", payload("Stop")):
            s.put("PostToolUse", body, T0 + 5000)
        s.flush(T0 + 5000 + age, FLEET_REPORTER_FLUSHER_START_MS=0)
        return len(s.kinds("tool.end")), len(s.waiting()), s.counter("inbox_unreadable")

    eq("GREEN: an empty file, a cut one, `{}` and another hook's payload close no call, and are counted once 30 s old",
       (0, 0, 4), broken(None, K["INBOX_PARTIAL_MS"]))
    eq("GREEN: a moment younger, all four are left for their writers", (0, 4, 0), broken(None, K["INBOX_PARTIAL_MS"] - 1))
    lax = plant(("payload = JSON.parse(fs.readFileSync(d.file, 'utf8'));", "payload = parsePayload(fs.readFileSync(d.file, 'utf8'));"),
                ("    if (payload === null || typeof payload !== 'object' || payload.hook_event_name !== d.hook) payload = null;\n", ""))
    eq("RED (`parsePayload`, no check of the hook's name): the running call is closed", True, broken(lax, K["INBOX_PARTIAL_MS"])[0] > 0)

    def half_written(reporter: "Path | None") -> tuple:
        s = Seat("half", reporter=reporter).make_tray()
        body = json.dumps(pre("h1"))
        with open(s.tray / "PreToolUse.7", "w") as fh:
            fh.write(body[:40])
            fh.flush()
            s.flush()
            fh.write(body[40:])
        s.flush()
        return len(s.kinds("tool.start")), s.counter("inbox_unreadable")

    eq("GREEN: a file still being written across a drain arrives once, whole", (1, 0), half_written(None))
    eq("RED (no wait for its writer): it is lost", (0, 1), half_written(plant(("now() - d.ms < K.INBOX_PARTIAL_MS", "false"))))

if section("3. A RESTART LOSES NO COMPLETION"):
    def restarted(reporter: "Path | None") -> list:
        s = Seat("restart", reporter=reporter).make_tray()
        s.put("PreToolUse", pre("r1"), T0)
        s.flush(T0 + 1, FLEET_REPORTER_FLUSHER_START_MS=0)
        s.put("PostToolUse", post("r1"), T0 + 2000)
        s.flush(T0 + MIN)
        return [(e["data"]["outcome"], e["data"]["duration_ms"]) for e in s.kinds("tool.end")]

    eq("GREEN: a completion that waited out the restart closes its call `completed`, at its own time", [("completed", 2000)], restarted(None))
    late = plant(("  if (inbox && !await serveInbox(inbox, spool, state)) inbox = null;\n\n", "\n"))
    eq("RED (the first drain after the restart reap): the reap closes it `aborted`", "aborted", restarted(late)[0][0])

if section("4. THE CONFIG TAKES EFFECT AT THE NEXT ACTION"):
    def next_descriptor(*defects: tuple[str, str]) -> list:
        s = Seat("descriptors")
        with Running(s, *defects):
            s.put("PreToolUse", pre("k1"), wall())
            until(lambda: len(s.refs()) == 1)
            s.cfg["descriptors"] = "none"
            s.write_cfg()
            s.put("PreToolUse", pre("k2"), wall())
            until(lambda: len(s.refs()) == 2)
        return [e["data"]["descriptor"] for e in s.kinds("tool.start")]

    eq("GREEN: `descriptors: none` holds from the next action, with no restart", ["Bash: echo k1", None], next_descriptor())
    eq("RED (the config read once): the descriptor is still sent", ["Bash: echo k1", "Bash: echo k2"],
       next_descriptor(("if (stamp === inbox.configStamp) return;", "if (inbox.configStamp !== null) return;")))
    s = Seat("config")
    with Running(s):
        s.cfg_path.rename(s.root / "aside")
        s.put("PreToolUse", pre("k3"), wall())
        until(lambda: "the config cannot be read" in s.log())
        waits = (len(s.waiting()), s.refs())
        (s.root / "aside").rename(s.cfg_path)
        s.put("PostToolUse", post("k3"), wall())
        until(lambda: s.kinds("tool.end"))
        eq("GREEN: a config that cannot be read leaves the delivery waiting, and it arrives once the config is back",
           ((1, []), ["k3"], 1), (waits, s.refs(), len(s.kinds("tool.end"))))
        s.cfg["enabled"] = False
        s.write_cfg()
        before = len(s.events())
        s.put("PreToolUse", pre("k4"), wall())
        until(lambda: not s.waiting())
    eq("GREEN: `enabled: false` removes what is delivered and emits nothing", ([], before), (s.waiting(), len(s.events())))

STUB, CALLS = TMP / "stub", TMP / "node-calls"
STUB.mkdir()
(STUB / "node").write_text(f'#!/bin/sh\necho "$*" >>{CALLS}\n')
os.chmod(STUB / "node", 0o755)


def stubbed(s: Seat) -> dict:
    """The seat's environment with a `node` that records its arguments and does nothing."""
    return s.env() | {"PATH": f"{STUB}:{os.environ['PATH']}"}


def node_calls() -> list[str]:
    out = CALLS.read_text().splitlines() if CALLS.exists() else []
    CALLS.unlink(missing_ok=True)
    return out


BODY = json.dumps(pre("n1"))

if section("5. THE STEP: WHAT IT WRITES, STARTS AND DROPS AT EACH COUNT"):
    for shell in SHELLS:
        s = Seat("counts").make_tray()
        cmd, got, want, have = s.command("PreToolUse"), {}, {}, 0
        for n in (0, 1, 7, 8, 63, 64, 65, 128, 448, 511, 512, 513):
            for i in range(have, n):
                (s.tray / f"Stop.{i + 1}").write_text("{}")
            have = n
            before = set(s.waiting())
            r = s.step("PreToolUse", BODY, shell=shell, cmd=cmd, env=stubbed(s))
            new = [s.tray / x for x in set(s.waiting()) - before]
            got[n] = (r.returncode, r.stdout + r.stderr, [f.read_text() == BODY for f in new], node_calls())
            want[n] = (0, b"", [] if n >= K["INBOX_FILES"] else [True], [f"{REPORTER} rouse"] if n in (64, 128, 448) else [])
            for f in new:
                f.unlink()
        eq(f"{shell[0]}: exit 0 and silent at every count, the payload whole in one new file while fewer than {K['INBOX_FILES']} wait and in none from there, "
           f"a `rouse` at each multiple of {K['INBOX_ROUSE_EVERY']} waiting and at no other", want, got)
        eq(f"{shell[0]}: each delivery at the bound left one byte in .dropped", 2, (s.tray / ".dropped").stat().st_size)

    CATS = TMP / "cat-calls"
    counted = TMP / "counted"
    counted.mkdir()
    (counted / "cat").write_text(f'#!/bin/sh\necho >>{CATS}\nexec {shutil.which("cat")}\n')
    os.chmod(counted / "cat", 0o755)

    def written(cmd: str, shell: list, size: int, waiting: int) -> tuple:
        """Whether the step read all `size` bytes its writer had (more than a pipe holds), what it left, and its `cat`s."""
        s = Seat("pipe").make_tray()
        for i in range(waiting):
            (s.tray / f"Stop.{i + 1}").write_text("{}")
        p = subprocess.Popen([*shell, cmd.replace(str(PIPED), str(s.tray))], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             env=s.env() | {"PATH": f"{counted}:{STUB}:{os.environ['PATH']}"}, cwd=s.root, bufsize=0)
        try:
            left = memoryview(b"x" * size)
            while left:
                left = left[p.stdin.write(left):]
            p.stdin.close()
            whole = True
        except BrokenPipeError:
            whole = False
        out = p.stdout.read() + p.stderr.read()
        cats = len(CATS.read_text().splitlines()) if CATS.exists() else 0
        CATS.unlink(missing_ok=True)
        dropped = s.tray / ".dropped"
        return whole, p.wait(), out, len(s.waiting()) - waiting, dropped.stat().st_size if dropped.exists() else 0, cats

    PIPED = SHM / "piped"
    cmd = Seat("command").command("PostToolUse", PIPED)
    for shell in SHELLS:
        eq(f"{shell[0]}: an ordinary 200 KB payload is read whole by one `cat`", (True, 0, b"", 1, 0, 1), written(cmd, shell, 200_000, 0))
        eq(f"{shell[0]}: a full tray still reads the writer's 200 KB to its end: exit 0, silent, one byte in .dropped", (True, 0, b"", 0, 1, 1),
           written(cmd, shell, 200_000, K["INBOX_FILES"] + 1))
        eq(f"{shell[0]}: a payload over 4 MiB is read to its end, by a second `cat`: exit 0, silent, one cut file", (True, 0, b"", 1, 0, 2),
           written(cmd, shell, K["INBOX_FILE_BYTES"] + 1_000_000, 0))

if section("6. THE TRAY'S TOTAL SIZE"):
    FEW = K["INBOX_BYTES"] // K["INBOX_FILE_BYTES"]
    whole = json.dumps(post("n1"))
    big = b"x" * (K["INBOX_FILE_BYTES"] + 1000)
    eq("the numbers: 32 MiB in all and 4 MiB a file, so fewer than eight files cannot pass the bound", (32 << 20, 4 << 20, 8),
       (K["INBOX_BYTES"], K["INBOX_FILE_BYTES"], FEW))
    for shell in SHELLS:
        s = Seat("bytes").make_tray()
        cmd = s.command("PostToolUse")

        def grew(body: "str | bytes") -> int:
            n = len(s.waiting())
            r = s.step("PostToolUse", body, shell=shell, cmd=cmd, env=stubbed(s))
            assert (r.returncode, r.stdout, r.stderr) == (0, b"", b""), r
            return len(s.waiting()) - n

        eq(f"{shell[0]}: a payload over 4 MiB is cut there; exit 0, silent", (1, [K["INBOX_FILE_BYTES"]]), (grew(big), [f.stat().st_size for f in s.tray.iterdir()]))
        for _ in range(FEW - 1):
            grew(big)
        eq(f"{shell[0]}: with 32 MiB waiting in {FEW} files, the next delivery is dropped and leaves its byte", (0, 1), (grew(whole), (s.tray / ".dropped").stat().st_size))
        (s.tray / s.waiting()[0]).unlink()
        eq(f"{shell[0]}: once below the bound, deliveries are written again", (1, 1), (grew(whole), grew(whole)))
    for name in s.waiting():
        os.utime(s.tray / name, (T0 / 1000, T0 / 1000))
    s.flush(T0 + MIN)
    eq("GREEN: the drain counts the one dropped delivery and the seven cut ones, delivers the other two, and empties the tray", (1, 7, 2, []),
       (s.counter("inbox_dropped"), s.counter("inbox_unreadable"), s.counter("inbox_deliveries"), list(s.tray.iterdir())))
    names = ["inbox_dropped", "inbox_unreadable", "inbox_failed", "inbox_lost", "inbox_not_memory", "inbox_fallback", "inbox_deliveries"]
    raised = json.loads(node_eval("const r=require(process.argv[1]);process.stdout.write(JSON.stringify(process.argv.slice(2).map((k)=>r.buildDegraded({[k]:1}))))",
                                  str(REPORTER), *names))
    eq("each counter of a loss raises `lossy` on the desk, and the other three raise nothing", [["lossy"]] * 4 + [[]] * 3, raised)
    s = Seat("bytes red").make_tray()
    cmd = s.command("PostToolUse")
    unbounded = cmd.replace('[ "${S%%[!0-9]*}" -ge 32768 ]', "false")
    assert unbounded != cmd
    for _ in range(FEW + 1):
        s.step("PostToolUse", big, cmd=unbounded, env=stubbed(s))
    eq("RED (no size check): the tray passes its bound", True, sum(f.stat().st_size for f in s.tray.iterdir()) > K["INBOX_BYTES"])

if section("7. A FULL TRAY, AND A FLUSHER THAT COMES BACK"):
    n = K["INBOX_FILES"]
    shim = TMP / "renewals.cjs"
    shim.write_text("const fs=require('fs'),u=fs.utimesSync;fs.utimesSync=function(p,...a){if(String(p).endsWith('flusher.lock'))"
                    "fs.appendFileSync(process.env.RENEWALS,'.');return u.call(fs,p,...a);};\n")

    def drained(waiting: int) -> tuple:
        s = Seat("full").make_tray()
        for i in range(waiting):
            s.put("PreToolUse" if i % 2 == 0 else "PostToolUse", (pre if i % 2 == 0 else post)(f"f{i // 2}"), T0 + i * 100)
        e = s.env(T0 + 10 * MIN, FLEET_REPORTER_ONE_PASS=1, RENEWALS=s.root / "renewals", FLEET_REPORTER_FLUSHER_START_MS=0)
        e["NODE_OPTIONS"] += f" --require={shim}"
        subprocess.run([NODE, str(s.reporter), "flusher"], env=e, cwd=s.root, capture_output=True)
        return s, len((s.root / "renewals").read_text())

    _, idle = drained(0)
    s, renewals = drained(n)
    eq(f"GREEN: {n} waiting deliveries arrive in order, each call closed at its own time", ([f"f{i}" for i in range(n // 2)], [100] * (n // 2)),
       (s.refs(), [e["data"]["duration_ms"] for e in s.kinds("tool.end")]))
    eq(f"GREEN: the lock is renewed once for each {K['INBOX_BATCH']} of them", n // K["INBOX_BATCH"], renewals - idle)

    s = Seat("rouse").make_tray()
    s.lock()
    s.run("rouse")
    time.sleep(1)
    eq("`rouse` beside a live flusher starts none", 1, json.loads((s.spool / "flusher.lock").read_text())["pid"])
    s.put("PreToolUse", pre("z1"), wall())
    s.lock(wall() - K["LOCK_STALE_MS"] - 1000)
    r = s.run("rouse")
    until(lambda: s.refs(), 60)
    pid = json.loads((s.spool / "flusher.lock").read_text())["pid"]
    ours = pid != 1 and str(s.cfg_path).encode() in Path(f"/proc/{pid}/environ").read_bytes()
    eq("`rouse` beside a lock past its 90 s starts a flusher, which delivers what waited", (0, "", "", True, ["z1"]),
       (r.returncode, r.stdout, r.stderr, ours, s.refs()))
    if ours:
        os.kill(pid, signal.SIGTERM)

if section("8. NOTHING UNREDACTED LEAVES THE TRAY"):
    TOKEN = "ghp_" + "ABCDEF1234567890" * 2
    SECRETS = [TOKEN, "hunter2hunter2", "raw-prompt-words", "raw-response-words", "raw-cut-words"]

    def leaks(reporter: "Path | None" = None) -> list:
        s = Seat("secrets", reporter=reporter).make_tray()
        s.put("UserPromptSubmit", payload("UserPromptSubmit", prompt="raw-prompt-words"), T0)
        s.put("PreToolUse", pre("x", tool_input={"command": f"curl -H 'Authorization: Bearer {TOKEN}' --password hunter2hunter2 u"}), T0 + 1)
        s.put("PostToolUse", post("x", tool_response={"stdout": "raw-response-words"}), T0 + 2)
        s.put("PostToolUse", "raw-cut-words", T0 + 3)
        s.flush(T0 + MIN)
        assert not s.waiting() and s.kinds("tool.end"), s.waiting()
        return sorted({x for f in s.root.rglob("*") if f.is_file() for x in SECRETS if x in f.read_text(errors="replace")})

    eq("GREEN: after a drain no file under the seat's home holds the prompt, the response, a secret or a broken delivery's text", [], leaks())
    eq("RED: a parse error's own message in the log puts the broken delivery's text there", True,
       bool(leaks(plant(("catch (e) { /* incomplete or damaged: judged below */ }", "catch (e) { logLine(spool, 'flusher', fs.readFileSync(d.file, 'utf8')); }")))))

if section("9. WHERE A TRAY MAY BE, AND A STEP THAT FINDS NONE"):
    def refusal(d: "Path | str") -> str:
        return node_eval("process.stdout.write(String(require(process.argv[1]).inboxRefusal()))", str(REPORTER), env={**os.environ, "FLEET_REPORTER_RUNTIME_DIR": str(d)})

    for name, mode in (("open", 0o755), ("private", 0o700)):
        (SHM / name).mkdir()
        os.chmod(SHM / name, mode)
    eq("a private directory in memory is accepted", "null", refusal(SHM / "private"))
    eq("one other accounts can open, another account's, and a missing one are each refused", (True, True, True),
       ("only this account" in refusal(SHM / "open"), "only this account" in refusal("/usr"), "ENOENT" in refusal(SHM / "absent")))
    disk = Path(tempfile.mkdtemp(prefix="fr-light-", dir="/var/tmp"))
    if subprocess.run(["stat", "-f", "-c", "%T", str(disk)], capture_output=True, text=True).stdout.strip() == "tmpfs":
        print("  --   /var/tmp is itself in memory here: the on-disk refusal is NOT MEASURED")
    else:
        s = Seat("on disk", runtime=disk)
        s.flush(T0)
        eq("one on disk is refused, and a flusher there makes no tray and counts it once", (True, False, 1),
           ("not in memory" in refusal(disk), s.tray.exists(), s.counter("inbox_not_memory")))
    shutil.rmtree(disk)
    bare = TMP / "bare"
    bare.mkdir()
    for shell in SHELLS:
        s = Seat("no tray")
        s.lock()
        r = s.step("PreToolUse", pre_w := json.dumps(pre("w1")), shell=shell)
        eq(f"{shell[0]}: with no tray the step runs today's hook, silent, and the event is spooled and counted", (0, b"", b"", ["w1"], 1),
           (r.returncode, r.stdout, r.stderr, s.refs(), s.counter("inbox_fallback")))
        listing = sorted(os.listdir("/usr"))
        r = s.step("PreToolUse", json.dumps(pre("w2")), shell=shell, cmd=s.command("PreToolUse", Path("/usr")))
        eq(f"{shell[0]}: beside a tray path another account owns the hook runs, and nothing is written there", (0, ["w1", "w2"], listing),
           (r.returncode, s.refs(), sorted(os.listdir("/usr"))))
        s.make_tray()
        os.chmod(s.tray, 0o500)
        r = s.step("PreToolUse", pre_w, shell=shell)
        os.chmod(s.tray, 0o700)
        eq(f"{shell[0]}: a tray that cannot be written: exit 0, silent", (0, b"", b""), (r.returncode, r.stdout, r.stderr))
        r = s.step("PreToolUse", "{}", shell=[shutil.which(shell[0]), *shell[1:]], cmd=s.command("PreToolUse", SHM / "gone"), env={"PATH": str(bare)})
        eq(f"{shell[0]}: no tray and no node on PATH: exit 0, silent", (0, b"", b""), (r.returncode, r.stdout, r.stderr))
    slow = TMP / "slow"
    slow.mkdir()
    (slow / "node").write_text(f'#!/bin/sh\nsleep 3\nexec {NODE} "$@"\n')
    os.chmod(slow / "node", 0o755)
    s = Seat("slow")
    s.lock()
    s.step("PreToolUse", json.dumps(pre("w4")), env=s.env() | {"PATH": f"{slow}:{os.environ['PATH']}"})
    eq("a slow Node start behind the fall-back still spools its event", ["w4"], s.refs())

if section("10. SESSIONSTART'S `deliver`"):
    start = json.dumps(payload("SessionStart", source="startup"))
    s = Seat("deliver")
    s.lock()
    r = s.run("deliver", "SessionStart", stdin=start)
    eq("it makes the tray, private, puts the payload in it and prints nothing", (0, "", "", 1, 0o700, []),
       (r.returncode, r.stdout, r.stderr, len(s.waiting()), s.tray.stat().st_mode & 0o777, s.events()))
    s.flush()
    eq("  and the drain emits its session.start", 1, len(s.kinds("session.start")))
    for i in range(K["INBOX_FILES"]):
        (s.tray / f"Stop.{i + 1}").write_text("{}")
    s.lock()
    s.run("deliver", "SessionStart", stdin=json.dumps(payload("SessionStart", source="startup", session_id=SID2)))
    eq("beside a full tray it interprets the payload itself, and the tray grows no further", (2, K["INBOX_FILES"]), (len(s.kinds("session.start")), len(s.waiting())))
    (s.tray / "Stop.1").unlink()
    s.run("deliver", "SessionStart", stdin=start)
    eq("  and with one fewer waiting it delivers", (2, K["INBOX_FILES"]), (len(s.kinds("session.start")), len(s.waiting())))
    for shape, sizes in (("eight files of 4 MiB", [K["INBOX_FILE_BYTES"]] * 8), ("eight files a byte short of that", [K["INBOX_FILE_BYTES"]] * 7 + [K["INBOX_FILE_BYTES"] - 1])):
        s = Seat("deliver bytes").make_tray()
        for i, size in enumerate(sizes):
            with open(s.tray / f"Stop.{i + 1}", "wb") as fh:
                fh.truncate(size)
        s.lock()
        s.run("deliver", "SessionStart", stdin=start)
        full = sum(sizes) >= K["INBOX_BYTES"]
        eq(f"beside {shape} it {'interprets the payload itself' if full else 'delivers'}", (1, 8) if full else (0, 9), (len(s.kinds("session.start")), len(s.waiting())))
    s = Seat("deliver off", light=False)
    s.lock()
    s.run("deliver", "SessionStart", stdin=start)
    eq("on a seat switched back it is today's hook, and makes no tray", (1, False, 0), (len(s.kinds("session.start")), s.tray.exists(), s.counter("inbox_fallback")))

if section("11. A RUNNING FLUSHER: THE WATCH, TWENTY AT ONCE, A LOST TRAY, TIME"):
    s = Seat("running")
    with Running(s):
        eq("a first start makes the tray and counts nothing against it", (True, 0, 0), (s.tray.exists(), s.counter("inbox_lost"), s.counter("inbox_not_memory")))
        cmd = s.command("PreToolUse")
        for size in (2_000, 300_000):
            want = [f"p{size}-{i:02d}" for i in range(20)]
            ps = [subprocess.Popen(["dash", "-c", cmd], stdin=subprocess.PIPE, env=s.env(), cwd=s.root) for _ in want]
            for p, ref in zip(ps, want):
                p.stdin.write(json.dumps(pre(ref, tool_input={"command": "echo", "pad": "x" * size})).encode())
                p.stdin.close()
            rcs = {p.wait() for p in ps}
            until(lambda: set(want) <= set(s.refs()))
            until(lambda: not s.waiting())
            eq(f"GREEN: 20 steps at once with {size // 1000} KB each, the timer pass ten minutes away: all 20 interpreted, once each, on the watch",
               ({0}, want), (rcs, sorted(x for x in s.refs() if x.startswith(f"p{size}-"))))
    s = Seat("unwatched")
    with Running(s, ("  inbox.watch = watchSpool(spool, inbox.onDelivery, inbox.dir, INBOX_FILE_RE);\n", "")):
        s.put("PreToolUse", pre("u1"), wall())
        eq("RED (no watch on the tray): a delivery is still waiting five seconds on", False, until(lambda: s.refs(), 5))

    def older_delivery(*defects: tuple[str, str]) -> bool:
        s = Seat("backwards")
        with Running(s, *defects):
            t = wall()
            s.put("PreToolUse", pre("o1"), t)
            until(lambda: len(s.refs()) == 1)
            s.put("PreToolUse", pre("o2"), t - MIN)
            until(lambda: len(s.refs()) == 2)
        a, b = [e["event_time"] for e in s.kinds("tool.start")]
        return b >= a

    eq("GREEN: a delivery older than what the flusher last stamped is stamped no earlier than that", True, older_delivery())
    eq("RED (its own time): it goes back a minute", False, older_delivery(("Math.max(d.ms, lastStamp)", "d.ms")))

    s = Seat("lost")
    with Running(s, flush_ms=300):
        shutil.rmtree(s.tray)
        until(lambda: s.counter("inbox_lost") and s.tray.exists())
        s.put("PreToolUse", pre("l1"), wall())
        until(lambda: s.refs())
        eq("GREEN: a tray removed under a running flusher counts one `inbox_lost`, and the new one is drained", (1, ["l1"]), (s.counter("inbox_lost"), s.refs()))
    s = Seat("emptied").make_tray()
    s.flush()
    shutil.rmtree(s.runtime / "fleet-reporter")
    s.flush()
    eq("GREEN: a flusher that starts after a machine restart emptied the directory counts none", (True, 0), (s.tray.exists(), s.counter("inbox_lost")))

    s = Seat("off")
    with Running(s, flush_ms=300):
        s.put("PreToolUse", pre("q1"), wall())
        del s.cfg["light_hooks"]
        s.write_cfg()
        eq("GREEN: switched back, the running flusher drains the tray and removes it", (True, ["q1"]), (until(lambda: not s.tray.exists()), s.refs()))
    s = Seat("never", light=False)
    s.flush()
    eq("GREEN: on a seat never switched, a flusher makes no tray and counts nothing of one", (False, 0), (s.tray.exists(), s.counter("inbox_not_memory")))

if section("12. A DRAIN SURVIVES ITS OWN FAILURES"):
    s = Seat("stuck").make_tray()
    s.put("PreToolUse", pre("v1"), T0)
    os.chmod(s.tray, 0o500)
    s.flush(T0 + 1000)
    first = s.refs()
    os.chmod(s.tray, 0o700)
    s.flush(T0 + 2000)
    s.flush(T0 + 3000)
    eq("a file that cannot be removed is interpreted zero times, and once when it can", ([], ["v1"]), (first, s.refs()))
    head = "function handleHook(ctx, hookName, payload, ix, atMs) {"
    s = Seat("throws", reporter=plant((head, head + "\n  if (payload.tool_use_id === 'y2') throw new Error('planted');"))).make_tray()
    for i in (1, 2, 3):
        s.put("PreToolUse", pre(f"y{i}"), T0 + i)
    s.flush(T0 + 1000)
    eq("one delivery that throws is counted and logged, and the one after it arrives", (["y1", "y3"], 1, True), (s.refs(), s.counter("inbox_failed"), "planted" in s.log()))
    s = Seat("ties").make_tray()
    for i, (h, p) in enumerate([("Stop", payload("Stop")), ("PostToolUse", post("e1")), ("PreToolUse", pre("e1")), ("UserPromptSubmit", payload("UserPromptSubmit"))]):
        s.put(h, p, T0, n=i + 1)
    s.flush(T0 + 1000)
    eq("deliveries of one instant are read in a turn's order", ["turn.start", "tool.start", "tool.end", "turn.end"],
       [e["kind"] for e in s.events() if e["kind"] != "todo.progress"])
    order = re.search(r"const HOOK_ORDER = \[(.*?)\];", REPORTER.read_text(encoding="utf-8"), re.S).group(1)
    eq("  and that order names every hook, and the one earlier versions wired", sorted({*FIXTURES, *OLD_HOOK}), sorted(re.findall(r"'(\w+)'", order)))
    s = Seat("sample").make_tray()
    s.put("PreCompact", payload("PreCompact", trigger="auto"), T0)
    status = {"session_id": SID, "context_window": {"used_percentage": 50, "context_window_size": 200000}}
    s.lock(T0 + 5000)
    s.run("statusline", stdin=json.dumps(status), at=T0 + 5000)
    s.flush(T0 + 10_000)
    eq("a compaction takes no context figure from a sample rendered after it", (1, [None]),
       (len(s.kinds("context.sample")), [e["data"]["context_used_pct"] for e in s.kinds("compaction.start")]))

if section("13. THE COST"):
    # Processor time from the kernel's account of the children, the two forms in turn so the host's load falls on both.
    def cpu_ms(argv: list, body: str, env: dict) -> float:
        b = resource.getrusage(resource.RUSAGE_CHILDREN)
        subprocess.run(argv, input=body.encode(), env=env, capture_output=True)
        a = resource.getrusage(resource.RUSAGE_CHILDREN)
        return (a.ru_utime + a.ru_stime - b.ru_utime - b.ru_stime) * 1000

    s, h = Seat("cost").make_tray(), Seat("cost hook", light=False)
    cmd, light, today = s.command("PreToolUse"), [], []
    h.lock()
    for i in range(12):
        today.append(cpu_ms([NODE, str(REPORTER), "hook", "PreToolUse"], json.dumps(pre(f"o{i}")), h.env()))
        light.append(cpu_ms(["dash", "-c", cmd], json.dumps(pre(f"l{i}")), s.env()))
    lm, tm = statistics.median(light), statistics.median(today)
    print(f"  MEASURED  processor time per hook: {tm:.0f} ms today, {lm:.1f} ms for the step (medians of 12)")
    eq("the step takes under a fifth of today's hook's processor time", True, lm < tm / 5)

if section("14. THE RUN LEAVES NO FLUSHER BEHIND"):
    def mine() -> list[int]:
        out = []
        for d in Path("/proc").iterdir():
            try:
                if d.name.isdigit() and b"flusher" in (d / "cmdline").read_bytes().split(b"\0") and str(TMP).encode() in (d / "environ").read_bytes():
                    out.append(int(d.name))
            except OSError:
                continue   # it ended, or is another account's
        return out

    until(lambda: not mine(), 60)
    left = mine()
    eq("no flusher of this run is alive", [], left)
    for pid in left:
        os.kill(pid, signal.SIGKILL)

if fails:
    print(f"\nlight-hook.selftest: {fails} check(s) FAILED", file=sys.stderr)
    sys.exit(1)
print("\nlight-hook.selftest: all checks passed")
