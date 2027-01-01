#!/usr/bin/env python3
"""Prepare, start and remove the token-usage measurement. README.md is the runbook.

    python3 kit.py prepare [--dir DIR]             make the capture directory and print the commands to run
    python3 kit.py session --dir DIR [--continue]  start the measured session, in the second terminal
    python3 kit.py remove  --dir DIR               delete the capture directory and everything in it

Everything is passed to the one session it starts (`--settings`, `--setting-sources` and that process's
environment), so no settings file outside the capture directory is written.
"""
import argparse
import json
import os
import shlex
import shutil
import socket
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CAPTURE = HERE.parent / "at1-kill-vs-complete" / "capture.py"
HOOKS = ("SessionStart", "SessionEnd", "UserPromptSubmit", "PostToolUse", "SubagentStart", "SubagentStop",
         "PreCompact", "PostCompact", "Stop")
PAUSE = """\
# One 45-second tool call, so that a turn lasts long enough to be seen.
import time
time.sleep(45)
print("paused 45 seconds")
"""
# An enclosing session's variables would tie the measured session to it; the ones that say how to sign in stay.
SIGN_IN = ("CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_")

# Names `clean_environment` drops beside the `OTEL_` and `CLAUDE_CODE_` ones: session marks, then beta tracing.
ENCLOSING = ("CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "BETA_TRACING_ENDPOINT", "ENABLE_BETA_TRACING_DETAILED")


def write_private(path, text):
    """Create `path` with `text`, readable by this account alone."""
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
        f.write(text)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def read_kit(directory):
    """The directory and its own description; refuses a directory `prepare` did not make."""
    directory = Path(directory).resolve()
    marker = directory / "kit.json"
    description = json.loads(marker.read_text()) if marker.is_file() else {}
    if description.get("kit") != "token-measurement":
        sys.exit(f"{directory} is not a directory `kit.py prepare` made")
    return directory, description


def capture_command(name, target):
    return f"CAPTURE_FILE={shlex.quote(str(target))} python3 {shlex.quote(str(CAPTURE))} {name}"


def helper_command(directory):
    return f"node {shlex.quote(str(HERE / 'headers-helper.js'))} {shlex.quote(str(directory))}"


def session_settings(directory):
    hooks = {name: [{"hooks": [{"type": "command", "timeout": 10,
                                "command": capture_command(name, directory / "hooks.jsonl")}]}] for name in HOOKS}
    return {
        # The harness redraws the status line on its own events, which can stop while a helper works alone.
        "statusLine": {"type": "command", "refreshInterval": 5,
                       "command": capture_command("statusline", directory / "statusline.jsonl")},
        "hooks": hooks,
        "permissions": {"allow": ["Bash(python3 pause.py)"]},
        "otelHeadersHelper": helper_command(directory / "otlp"),
    }


def clean_environment():
    """This process's environment without an enclosing session's variables or any telemetry setting."""
    return {k: v for k, v in os.environ.items()
            if not k.startswith("OTEL_") and k not in ENCLOSING
            and (not k.startswith("CLAUDE_CODE_") or k.startswith(SIGN_IN))}


def telemetry_environment(port):
    """Route A's variables (plan § 7.5). The export interval and the temporality stay at the harness's defaults."""
    return {"CLAUDE_CODE_ENABLE_TELEMETRY": "1", "OTEL_METRICS_EXPORTER": "otlp",
            "OTEL_EXPORTER_OTLP_PROTOCOL": "http/json", "OTEL_EXPORTER_OTLP_ENDPOINT": f"http://127.0.0.1:{port}",
            "OTEL_METRICS_INCLUDE_ACCOUNT_UUID": "false"}


def prepare(directory):
    directory = Path(directory).resolve() if directory else Path(tempfile.mkdtemp(prefix="token-measurement-"))
    if directory.exists() and any(directory.iterdir()):
        sys.exit(f"{directory} is not empty: name a new directory")
    ports = {"session": free_port(), "timing": free_port()}
    write_private(directory / "kit.json", json.dumps({"kit": "token-measurement", "ports": ports}))
    directory.chmod(0o700)
    write_private(directory / ".gitignore", "*\n")
    write_private(directory / "work" / "pause.py", PAUSE)
    write_private(directory / "session-settings.json", json.dumps(session_settings(directory), indent=2))
    for place in ("otlp", "timing/otlp", "timing/helper"):
        write_private(directory / place / "helper-config.json", json.dumps({"token": "measurement"}))

    def line(script, arguments):
        return f"python3 {shlex.quote(str(HERE / script))} {arguments}"
    where = shlex.quote(str(directory))
    print(f"Prepared {directory}\n\n"
          "First terminal, the listener (leave it running):\n  "
          + line("listener.py", f"--dir {shlex.quote(str(directory / 'otlp'))} --port {ports['session']}")
          + "\n\nSecond terminal, the measured session:\n  " + line("kit.py", f"session --dir {where}")
          + "\n\nThird terminal, what has been captured so far:\n  " + line("report.py", f"--dir {where}"))


def session(directory, resume):
    directory, description = read_kit(directory)
    env = {**clean_environment(), **telemetry_environment(description["ports"]["session"]),
           # With fork mode on, an interactive session cannot wait for a helper, so none would be foreground.
           "CLAUDE_CODE_FORK_SUBAGENT": "0",
           # Five minutes instead of 29, so that a repeat call falls inside the hour.
           "CLAUDE_CODE_OTEL_HEADERS_HELPER_DEBOUNCE_MS": "300000"}
    # Without the user's own settings, the seat's reporter does not put this session on a floor.
    command = ["claude", "--settings", str(directory / "session-settings.json"),
               "--setting-sources", "project,local", "--strict-mcp-config", *(["--continue"] if resume else [])]
    os.chdir(directory / "work")
    os.execvpe(command[0], command, env)


def remove(directory):
    directory, _ = read_kit(directory)
    shutil.rmtree(directory)
    print(f"Removed {directory}")


def main():
    p = argparse.ArgumentParser(description="Prepare, start and remove the token-usage measurement.")
    sub = p.add_subparsers(dest="verb", required=True)
    sub.add_parser("prepare").add_argument("--dir")
    s = sub.add_parser("session")
    s.add_argument("--dir", required=True)
    s.add_argument("--continue", dest="resume", action="store_true")
    sub.add_parser("remove").add_argument("--dir", required=True)
    a = p.parse_args()
    if a.verb == "prepare":
        prepare(a.dir)
    elif a.verb == "session":
        session(a.dir, a.resume)
    else:
        remove(a.dir)


if __name__ == "__main__":
    main()
