#!/usr/bin/env python3
"""Measurement M4: what the two token routes cost the agent's machine.

    python3 timing.py harness    --dir DIR                      six fixed sessions, telemetry off and on in turn
    python3 timing.py statusline --dir DIR [--reporter FILE]    200 status-line renders by fleet-reporter.js
    python3 timing.py helper     --dir DIR                      50 runs of the headers helper

CPU is the user and system time of the process and of every child it waited for. Each result is printed and
added to DIR/timing/results.jsonl. `harness` starts real sessions and spends tokens; the other two do not.
"""
import argparse
import hashlib
import json
import os
import resource
import statistics
import subprocess
import sys
import threading
import time
from pathlib import Path

import kit
from listener import Listener

PROMPT = ("Run the command `python3 pause.py` four times, one after another, as four separate tool calls in the "
          "foreground. Then reply with the single word done.")
# Keys from the vendor's status-line reference, with invented values.
PAYLOAD = {
    "session_id": "11111111-2222-4333-8444-000000000000", "cwd": "/home/agent/proj", "version": "0.0.0",
    "model": {"id": "a-model", "display_name": "A model"},
    "cost": {"total_cost_usd": 0.01234, "total_duration_ms": 45000, "total_api_duration_ms": 2300,
             "total_lines_added": 156, "total_lines_removed": 23},
    "context_window": {"total_input_tokens": 15500, "total_output_tokens": 1200, "context_window_size": 200000,
                       "used_percentage": 8, "remaining_percentage": 92,
                       "current_usage": {"input_tokens": 8500, "output_tokens": 1200,
                                         "cache_creation_input_tokens": 5000, "cache_read_input_tokens": 2000}},
}


def timed(command, **options):
    """Run `command` to its end: its wall and CPU milliseconds, and its output. A failed run ends the measurement."""
    before, began = resource.getrusage(resource.RUSAGE_CHILDREN), time.perf_counter()
    done = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **options)
    wall, after = time.perf_counter() - began, resource.getrusage(resource.RUSAGE_CHILDREN)
    if done.returncode:
        sys.exit(f"{command[0]} exited {done.returncode}: no figure is written for a run that failed")
    cpu = after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime
    return {"wall_ms": round(wall * 1000, 2), "cpu_ms": round(cpu * 1000, 2)}, done.stdout


def spread(runs):
    out = {"runs": len(runs)}
    for key in ("wall_ms", "cpu_ms"):
        values = [r[key] for r in runs]
        out[key] = {"min": min(values), "median": round(statistics.median(values), 2), "max": max(values),
                    "stdev": round(statistics.stdev(values), 2)}
    return out


def publish(directory, name, results):
    row = {"measurement": name, "load_average": os.getloadavg()[0], **results}
    target = os.open(directory / "timing" / "results.jsonl", os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    with os.fdopen(target, "a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")
    print(json.dumps(row, indent=2))


def harness_run(directory, port):
    """One fixed session; its telemetry goes to `port`, or is off when `port` is None."""
    settings = {"permissions": {"allow": ["Bash(python3 pause.py)"]}}
    env = kit.clean_environment()
    if port is not None:
        settings["otelHeadersHelper"] = kit.helper_command(directory / "timing" / "otlp")
        env.update(kit.telemetry_environment(port))
    figures, output = timed(
        ["claude", "-p", PROMPT, "--settings", json.dumps(settings), "--setting-sources", "project,local",
         "--strict-mcp-config", "--no-session-persistence", "--output-format", "json"],
        env=env, cwd=directory / "work", stdin=subprocess.DEVNULL)
    return {**figures, "turns": json.loads(output)["num_turns"]}


def harness(directory, port, repeats=3):
    off, on = [], []
    with Listener(directory / "timing" / "otlp", port, refuse=0, hold=0) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        for _ in range(repeats):
            before = server.count
            off.append(harness_run(directory, None))
            if server.count > before:
                sys.exit("a session with telemetry off sent a request: no figure is written")
            before = server.count
            run = harness_run(directory, port)
            on.append({**run, "requests": server.count - before})
            if not on[-1]["requests"]:
                sys.exit("a session with telemetry on sent nothing: no figure is written")
        server.shutdown()
    publish(directory, "harness", {"off": off, "on": on, "off_spread": spread(off), "on_spread": spread(on)})


def statusline(directory, reporter, repeats=200):
    """The reporter runs on a throwaway config, whose spool is in the capture directory."""
    place = directory / "timing" / "reporter"
    config = place / "config.json"
    if not config.exists():
        kit.write_private(config, json.dumps({
            "install_id": "measurement", "seat_id": "measurement", "ingest_url": "https://127.0.0.1:9/api/ingest",
            "token": "mzn_" + "0" * 43, "spool_dir": str(place / "spool"), "enabled": True,
            "harness_label": "measurement"}))
    env = {**kit.clean_environment(), "FLEET_REPORTER_CONFIG": str(config)}
    runs = [timed(["node", str(reporter), "statusline"], env=env, input=json.dumps(PAYLOAD).encode())[0]
            for _ in range(repeats)]
    if not any(b"context.sample" in f.read_bytes() for f in (place / "spool").rglob("*") if f.is_file()):
        sys.exit("the reporter wrote no sample, so it did not do the work this measures: no figure is written")
    digest = hashlib.sha256(reporter.read_bytes()).hexdigest()
    publish(directory, "statusline", {"reporter": f"{reporter.name} sha256:{digest[:12]}", **spread(runs)})


def helper(directory, repeats=50):
    command = ["/bin/sh", "-c", kit.helper_command(directory / "timing" / "helper")]
    publish(directory, "helper", spread([timed(command)[0] for _ in range(repeats)]))


def main():
    p = argparse.ArgumentParser(description="Measure what the token routes cost the agent's machine.")
    p.add_argument("what", choices=("harness", "statusline", "helper"))
    p.add_argument("--dir", required=True)
    p.add_argument("--reporter", type=Path, default=kit.HERE.parents[1] / "fleet-reporter" / "fleet-reporter.js")
    a = p.parse_args()
    directory, description = kit.read_kit(a.dir)
    if a.what == "harness":
        harness(directory, description["ports"]["timing"])
    elif a.what == "statusline":
        statusline(directory, a.reporter)
    else:
        helper(directory)


if __name__ == "__main__":
    main()
