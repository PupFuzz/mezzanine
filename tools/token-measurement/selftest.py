#!/usr/bin/env python3
"""Run every script of the kit on invented input: no session is started and nothing leaves this machine.

    python3 selftest.py            exits 1 if a check fails

What it cannot show is how the harness itself behaves: that is what the measurement is for.
"""
import contextlib
import http.client
import io
import json
import os
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

import kit
import report
import timing
from listener import Listener

SECRET = "a-private-prompt"
AUTH = {"Authorization": "Bearer measurement-1", "Content-Type": "application/json"}


def otlp(value, at):
    """A token-count export with one data point, in OTLP/JSON."""
    attributes = [{"key": k, "value": {"stringValue": v}} for k, v in
                  {"type": "input", "model": "a-model", "query_source": "subagent", "user.email": SECRET}.items()]
    metric = {"name": "claude_code.token.usage",
              "sum": {"aggregationTemporality": 1, "dataPoints": [
                  {"attributes": attributes, "timeUnixNano": str(at), "asDouble": value}]}}
    return json.dumps({"resourceMetrics": [{"resource": {"attributes": [
        {"key": "service.name", "value": {"stringValue": SECRET}}]}, "scopeMetrics": [{"metrics": [metric]}]}]}).encode()


def run_settings_command(command, payload):
    """Run a command line the way the harness does, through a shell with the payload on stdin."""
    return subprocess.run(command, shell=True, input=json.dumps(payload), capture_output=True, text=True, check=True)


class KitTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory(prefix="kit's selftest ")
        self.addCleanup(scratch.cleanup)
        self.dir = Path(scratch.name).resolve() / "capture"
        with contextlib.redirect_stdout(io.StringIO()):
            kit.prepare(self.dir)
        self.settings = json.loads((self.dir / "session-settings.json").read_text())

    def assert_private(self):
        files = [p for p in self.dir.rglob("*") if p.is_file()]
        self.assertTrue(files)
        self.assertEqual([], [p.name for p in files if stat.S_IMODE(p.stat().st_mode) != 0o600])
        self.assertEqual(0o700, stat.S_IMODE(self.dir.stat().st_mode))

    def hook(self, name, **members):
        command = self.settings["hooks"][name][0]["hooks"][0]["command"]
        return run_settings_command(command, {"session_id": "one", "hook_event_name": name, **members})

    def listen(self, refuse, hold):
        server = Listener(self.dir / "otlp", 0, refuse, hold)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), thread.join(), server.server_close()))
        self.assertEqual("127.0.0.1", server.server_address[0])
        return server.server_port

    def post(self, port, body, timeout=10, **options):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
        try:
            connection.request("POST", "/v1/metrics", body, AUTH, **options)
            return connection.getresponse().status
        finally:
            connection.close()

    def wait_for(self, condition):
        deadline = time.time() + 10
        while not condition():
            self.assertLess(time.time(), deadline, "waited ten seconds")
            time.sleep(0.02)

    def test_status_line_capture_keeps_the_payload_and_prints_nothing(self):
        for _ in range(2):
            done = run_settings_command(self.settings["statusLine"]["command"], timing.PAYLOAD)
            self.assertEqual("", done.stdout + done.stderr)
        self.assertEqual([timing.PAYLOAD] * 2, [p for _, _, p in report.payloads(self.dir / "statusline.jsonl")])
        self.assert_private()

    def test_hook_capture_keeps_the_payload_and_prints_nothing(self):
        for name in kit.HOOKS:
            done = self.hook(name, prompt=SECRET)
            self.assertEqual("", done.stdout + done.stderr)
        self.assertEqual(list(kit.HOOKS), [name for _, name, _ in report.payloads(self.dir / "hooks.jsonl")])
        self.assert_private()

    def test_listener_refuses_one_and_holds_one(self):
        with contextlib.redirect_stdout(io.StringIO()):
            port = self.listen(refuse=1, hold=3)
            self.assertEqual(503, self.post(port, otlp(1, 1)))
            self.assertEqual(200, self.post(port, otlp(1, 1)))
            with self.assertRaises(socket.timeout):
                self.post(port, otlp(2, 2), timeout=0.5)
            self.wait_for(lambda: report.Captured(self.dir).abandoned)
            # An iterable body is sent in chunks, without a declared length.
            self.assertEqual(200, self.post(port, iter([otlp(2, 2)[:50], otlp(2, 2)[50:]]), encode_chunked=True))
        captured = report.Captured(self.dir)
        self.assertEqual(["refused", "accepted", "held", "accepted"], [r["action"] for r in captured.requests])
        self.assertEqual(otlp(2, 2), (self.dir / "otlp" / "0004.body").read_bytes())
        self.assertGreater(captured.abandoned[3], 0.4)
        self.assertEqual([[2], [], [4], []], [captured.resends(n) for n in (1, 2, 3, 4)])
        self.assertEqual({1}, {r["helper_call"] for r in captured.requests})
        self.assert_private()

    def test_headers_helper_numbers_its_calls(self):
        for number in (1, 2):
            done = run_settings_command(self.settings["otelHeadersHelper"], {})
            self.assertEqual({"Authorization": f"Bearer measurement-{number}"}, json.loads(done.stdout))
        self.assert_private()

    def test_session_gets_the_kit_and_no_enclosing_session(self):
        outer = {"CLAUDE_CODE_SESSION_ID": "outer", "OTEL_METRICS_EXPORTER": "console", "OTEL_LOGS_EXPORTER": "console",
                 "ENABLE_BETA_TRACING_DETAILED": "1", "BETA_TRACING_ENDPOINT": "http://127.0.0.1:9",
                 "CLAUDE_CODE_OAUTH_TOKEN": "sign-in"}
        self.addCleanup(os.chdir, os.getcwd())
        with mock.patch.dict(os.environ, outer), mock.patch("os.execvpe") as started:
            kit.session(self.dir, resume=True)
        _, command, env = started.call_args.args
        self.assertEqual(str(self.dir / "session-settings.json"), command[command.index("--settings") + 1])
        self.assertEqual("project,local", command[command.index("--setting-sources") + 1])
        self.assertIn("--continue", command)
        self.assertEqual(("otlp", "sign-in", "0"), tuple(env[k] for k in (
            "OTEL_METRICS_EXPORTER", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_FORK_SUBAGENT")))
        self.assertEqual(set(), (set(outer) - {"CLAUDE_CODE_OAUTH_TOKEN", "OTEL_METRICS_EXPORTER"}) & set(env))

    def drive(self):
        """The whole drive of the runbook, invented."""
        self.hook("SessionStart", source="startup")
        self.hook("PostToolUse", tool_name="Bash", tool_response={"stdout": SECRET})
        for agent, status in (("h1", "async_launched"), ("h2", "completed")):
            self.hook("SubagentStop", agent_id=agent, last_assistant_message=SECRET)
            self.hook("PostToolUse", tool_name="Agent", tool_response={"status": status, "agentId": agent})
        self.hook("Stop", last_assistant_message=SECRET)
        self.hook("PostCompact", compact_summary=SECRET)
        for source in ("clear", "clear", "clear", "resume"):
            self.hook("SessionStart", source=source)
        run_settings_command(self.settings["statusLine"]["command"], {**timing.PAYLOAD, "cwd": SECRET})
        for _ in range(2):
            run_settings_command(self.settings["otelHeadersHelper"], {})
        with contextlib.redirect_stdout(io.StringIO()):
            port = self.listen(refuse=1, hold=2)
            self.post(port, otlp(1, 1))
            with self.assertRaises(socket.timeout):
                self.post(port, otlp(2, 2), timeout=0.3)
            self.wait_for(lambda: report.Captured(self.dir).abandoned)
            self.post(port, otlp(2, 2))

    def report(self):
        return subprocess.run([sys.executable, str(kit.HERE / "report.py"), "--dir", str(self.dir), "--facts"],
                              capture_output=True, text=True)

    def test_report_misses_everything_before_the_drive_and_nothing_after_it(self):
        before = self.report()
        self.assertEqual((1, 0), (before.returncode, before.stdout.count("captured  ")))
        self.drive()
        after = self.report()
        self.assertEqual((0, "", 0), (after.returncode, after.stderr, after.stdout.count("MISSING")))
        self.assertIn("query_source=subagent", after.stdout)
        self.assertIn("points sent again in: 3 (same bytes)", after.stdout)
        self.assertNotIn(SECRET, after.stdout)

    def test_timing_measures_the_reporter_and_the_helper(self):
        with contextlib.redirect_stdout(io.StringIO()):
            timing.statusline(self.dir, kit.HERE.parents[1] / "fleet-reporter" / "fleet-reporter.js", repeats=3)
            timing.helper(self.dir, repeats=3)
        for row in report.lines(self.dir / "timing" / "results.jsonl"):
            self.assertEqual(3, row["runs"])
            self.assertNotIn(str(kit.HERE.parents[1]), json.dumps(row))
            self.assertGreater(row["cpu_ms"]["min"], 1)
        self.assertEqual([], list(self.dir.rglob("flusher.lock")))

    def test_timing_writes_no_figure_for_a_failed_run(self):
        with self.assertRaises(SystemExit):
            timing.timed(["false"])

    def test_timing_harness_runs_off_and_on_in_turn(self):
        """A stand-in `claude` that sends one request when telemetry is on; the measurement is then repeated."""
        place = self.dir / "bin"
        place.mkdir()
        fake = place / "claude"
        fake.write_text(f"#!{sys.executable}\nimport os, urllib.request as u\n"
                        "if os.environ.get('OTEL_METRICS_EXPORTER'):\n"
                        "    u.urlopen(os.environ['OTEL_EXPORTER_OTLP_ENDPOINT'] + '/v1/metrics', b'{}')\n"
                        "print('{\"num_turns\": 5}')\n")
        fake.chmod(0o700)
        with mock.patch.dict(os.environ, {"PATH": f"{place}:{os.environ['PATH']}",
                                          "OTEL_METRICS_EXPORTER": "console"}), \
                contextlib.redirect_stdout(io.StringIO()):
            for _ in range(2):
                timing.harness(self.dir, kit.free_port(), repeats=2)
        rows = report.lines(self.dir / "timing" / "results.jsonl")
        self.assertEqual([([5, 5], [1, 1])] * 2,
                         [([r["turns"] for r in row["off"]], [r["requests"] for r in row["on"]]) for row in rows])

    def test_remove_deletes_only_what_prepare_made(self):
        other = self.dir.parent / "other"
        other.mkdir()
        with self.assertRaises(SystemExit):
            kit.remove(other)
        with contextlib.redirect_stdout(io.StringIO()):
            kit.remove(self.dir)
        self.assertEqual((True, False), (other.exists(), self.dir.exists()))


if __name__ == "__main__":
    unittest.main()
