#!/usr/bin/env python3
"""install.selftest.py — drive `fleet-reporter/install.js` end to end in throwaway homes, on Linux, macOS and
Windows (card#12571; D6 = docs/design/REPORTER-INSTALL.md, whose § 7 names every RED below by its id).

WHAT IT PROVES. Each check carries the D6 § 7 id it implements, and each RED is a property a planted defect
turns red: the suite runs against `--checkout <dir>` (a copy of this directory with a defect planted), and
`--only <ids>` narrows it to the sections that id needs, which is how every RED was first seen to fail. Some
REDs plant their own defect in a copy and need no outside plant; those say so where they run.

  R-all-1   `--paths` equals D1 § 2.1 / § 3.1's rows for this OS, read out of D1 here.
  R-all-2   a token-shaped argument, and every malformed token file, refused by name, nothing written, nothing
            printed of the content; a v2 or v3 file disagreeing with a flag; a v1 file with no --site/--seat-id;
            a v3 file and a v2 file parse to one shape, the v2 file's install_id discarded (card#13117, plan T16).
  R-all-3   a symlink, a directory and a file another account owns, refused before any read.
  R-all-4   the take rule: no warning for a file nobody else could reach; a warning naming the directory, the
            window from birthtime/ctime (an old mtime does not hide a new copy) and the principals for a
            group-readable file; a file already at the named path is not moved; the file is gone afterwards.
  R-all-5   (Linux) the token in no argv or environment of any process the install started, by strace.
  R-all-6   a second run on a current seat changes nothing and leaves no attempt directory.
  R-all-7   an upgrade in place from the layout `install.sh` left (Linux) and card#12335's hand-run layout
            (Windows): artifact first, the stop second, the holder check PASS; a flusher that read the previous
            artifact just before the install and took the lock after it is the previous build (card#12476).
  R-all-8   the user's hooks and keys survive; the to-do tools key and its marker; the board declaration.
  R-all-9   rotation: no matching site, a --site-name naming another, a case-only URL difference, identity — the
            identity is the seat_id alone, so a v2 file naming another room rotates (card#13117, plan T16).
  R-all-10  uninstall: the reporter's entries by the parsed comparison, the user's kept, the config before the
            stop, the crontab block / plist, the secrets out of every attempt directory, the prefixes.
  R-all-12  AGENT-INSTALL.md holds the mzn_ rule and the timeout sentence verbatim.
  R-all-16  the atomic write: a symlinked settings.json stays one, its mode survives, a rename that fails leaves
            the target untouched; (Windows) a planted EBUSY is retried.
  R-all-17  a config the CHECKOUT's reporter refuses is never written.
  R-all-18  add-site, remove-site, statusline, set-descriptors: refusals and success; a restart that times out says the
            new value is saved, one whose flusher does not stop names `install.js restart`, and what the user must still do once it succeeds (add-site, remove-site, R-all-9's rotation).
  R-all-21  (Linux) --render-shipping spawns nothing and writes nothing; another flag beside it refuses.
  R-all-22  issue-file: the stdin route, its refusals, and (Linux, macOS) --prompt at a pseudo-terminal.
  R-all-23  arrival judges only the refusals written during the run: a REJECTED file of older lines passes, a
            line written while it waits fails it, alone or after older lines, and is the one it names.
  R-all-24  arrival judges only the batches accepted during the run: batches_ok unchanged over the wait is NOT
            ARRIVED; a rise, or a replaced entry counting again, arrives; an unreadable state.json is named.
  R-all-25  several seats on one account (plan-13117 § 8.2–8.6, its T19): a second seat in its own Claude Code profile
            gets the per-seat paths, its own supervisor entry and hooks naming its config; the first seat's config,
            settings.json, supervisor entry and flusher are untouched by the add and the remove; each seat's events
            reach its site under its own token, through the hook command as the shell runs it (on Windows `cmd`,
            the quoted form through a profile path holding a space); one profile holds one seat; the first seat's
            uninstall waits for the others and the shared artifact for the last; a seat-less account's first seat in
            a profile other than ~/.claude gets the per-seat paths.
  R-all-26  the stop's bound is read from the installed artifact's text: this build's gives the figure INSTALL.md
            states, and an upgrade over the previous release's running flusher stops it and ends INSTALLED.
  R-all-27  PermissionRequest is not wired, on any platform's command form; a re-run takes the reporter's own entry for
            a hook outside the set out of settings.json, leaving another program's, in the same matcher group too.
  R-all-28  every name `install.js` or a module of `install/` takes from a module is one that module exports.
  R-all-29  `health` reaches a site through its `proxy_url`, and a whole run on a seat whose only route is that proxy
            ends ALREADY CURRENT; a proxy that is down, and an installed reporter without the probe's export, read NOT MEASURED.
  R-lin-1   the crontab block is the runbook's at 188e5fce for the same inputs, with the live-lock test ahead of each
            start; cron's start; a hook's flusher holding the lock reads UNVERIFIED in ancestry, never FAIL.
  R-lin-2   the crontab line starts no node while flusher.lock was touched inside the last minute, and starts it for
            an absent lock and one touched longer ago; the window it skips lies inside K.LOCK_STALE_MS.
  R-lin-3   light-hooks on and off (D1 § 2.4): each refusal writes nothing; on wires the light commands and a flusher
            that reads them, a re-run keeps them, off restores today's bytes, and uninstall removes the tray.
  R-win-1..4, R-mac-1..4: the per-OS supervision, ACLs, quoting, roaming refusal, launchd states.

  R-all-13 (the crontab read predicate) is `fleet-reporter.selftest.py` § 24's, beside card#12334's history;
  R-all-11, -14 and -20 are `bin/reporter-version-guard.py`'s and no suite runs them; R-srv-1 is the server's.

HERMETIC. Every home is a temp directory. On Linux `crontab` is a stub on PATH and cron is a thread that runs
the stub's `* * * * *` lines through a copy of /bin/sh named `cron`; on macOS `launchctl` is a stub that
starts the plist's program. The real crontab is read with `crontab -l` before and after, and must be equal.
The ingest and the board are TLS stubs on 127.0.0.1 with throwaway certificates. Every flusher a run starts
is stopped at the end, found by its artifact path, and the run fails if one outlives that.

Needs: node >= 18, openssl, python3; Linux also flock and strace. Exit 0 every check passed, 1 a check failed,
2 a tool it needs is missing (nothing was measured).
"""
from __future__ import annotations

import argparse
import atexit
import hashlib
import json
import os
import re
import secrets
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import selftest_shared as shared

HERE = Path(__file__).resolve().parent
# Every file this suite reads or writes is UTF-8 (the reporter's source included); on Windows Python's default
# codec is the ANSI code page, which cannot decode it (windows-latest, card#12571), so the suite runs in UTF-8 mode.
if sys.platform == "win32" and not sys.flags.utf8_mode:
    sys.exit(subprocess.run([sys.executable, "-X", "utf8", *sys.argv]).returncode)
AP = argparse.ArgumentParser()
AP.add_argument("--checkout", help="the fleet-reporter directory to test (a planted copy); default: this one")
AP.add_argument("--only", help="comma-separated D6 ids; the sections that need them run, and nothing else")
ARGS = AP.parse_args()
CO = Path(ARGS.checkout).resolve() if ARGS.checkout else HERE
INSTALL = CO / "install.js"
ONLY = set(ARGS.only.split(",")) if ARGS.only else None
IS_WIN, IS_MAC = sys.platform == "win32", sys.platform == "darwin"
IS_LIN = not IS_WIN and not IS_MAC
OS = "win" if IS_WIN else "mac" if IS_MAC else "lin"
VERSION = re.search(r"^const REPORTER_VERSION = '([^']*)';$", (CO / "fleet-reporter.js").read_text(encoding="utf-8"), re.M).group(1)
NODE = shutil.which("node")

for tool in ["node", "openssl"] + (["flock", "strace"] if IS_LIN else []):
    if not shutil.which(tool):
        print(f"install.selftest: `{tool}` is not on PATH: NOTHING MEASURED", file=sys.stderr)
        sys.exit(2)


def want(*ids: str) -> bool:
    return ONLY is None or bool(ONLY & set(ids))


fails = 0
seen: dict = {}


def check(rid: str, what: str, cond: bool, detail: str = "") -> None:
    global fails
    seen.setdefault(rid, []).append(bool(cond))
    if cond:
        print(f"  ok   {rid}: {what}")
    else:
        fails += 1
        print(f"  FAIL {rid}: {what}" + (f"\n       {detail[-3000:]}" if detail else ""), file=sys.stderr)


def not_measured(rid: str, why: str) -> None:
    print(f"  --   {rid}: NOT MEASURED on {OS}: {why}")


REAL_CRONTAB = None if IS_WIN else shutil.which("crontab")


def real_crontab_md5() -> str:
    if not REAL_CRONTAB:
        return "no crontab command"
    r = subprocess.run([REAL_CRONTAB, "-l"], capture_output=True)
    return hashlib.md5(r.stdout).hexdigest() + f" rc={r.returncode}"


REAL_BEFORE = real_crontab_md5()
# Under /tmp on POSIX, traversable, so R-all-4's group-readable file is reachable as on a real home: macOS's own
# temp directory sits under a 0700 per-user folder, where no other account could reach the file at all.
TMP = Path(tempfile.mkdtemp(prefix="fr-install-selftest-", dir=None if IS_WIN else "/tmp")).resolve()
if not IS_WIN:
    os.chmod(TMP, 0o755)
OUTPUTS: list[str] = []
SECRETS: set = set()
STARTED: set = set()        # flusher pids this run saw, reaped at the end


def token() -> str:
    t = "mzn_" + secrets.token_urlsafe(32)
    assert re.fullmatch(r"mzn_[A-Za-z0-9_-]{43}", t)
    SECRETS.add(t)
    return t


# ── the TLS stubs: ingest sites and the board ────────────────────────────────────────────────────────
BOARD_TOKEN = "kb_" + secrets.token_urlsafe(24)
SECRETS.add(BOARD_TOKEN)
BOARD_ANSWER: list = [200, {"data": {"id": 14}}]


class Ingest(shared.IngestStub):
    """A Mezzanine site that knows the tokens in `accepted` and refuses any other, and the board, on one address."""

    def __init__(self, name: str, host: str = "127.0.0.1") -> None:
        self.accepted: set = set()
        self.posts: list[str] = []
        self.batches: list = []             # (the bearer token, the batch) of every POST the site accepted
        outer = self

        class H(shared.StubHandler):
            CLIENT_GONE = OSError         # a dropped connection has other names on Windows

            def authed(self) -> bool:
                return self.headers.get("Authorization", "").removeprefix("Bearer ") in outer.accepted

            def do_GET(self):
                if self.path == "/api/v3/users/current.json":
                    if self.headers.get("Authorization", "") != "Bearer " + BOARD_TOKEN:
                        return self.answer(401, {"error": "unauthenticated"})
                    return self.answer(BOARD_ANSWER[0], BOARD_ANSWER[1])
                if not self.authed():
                    return self.answer(401, {"error": "unauthenticated"})
                self.answer(200, {"accepted_schema_versions": [1], "server_time": "2026-10-29T00:00:00.000Z",
                                  "min_reporter_version": "0.1.0", "current_reporter_version": VERSION})

            def do_POST(self):
                raw = self.read_body()
                outer.posts.append(self.path)
                if not self.authed():
                    return self.answer(401, {"error": "unauthenticated"})
                try:
                    batch = json.loads(raw)
                except ValueError:
                    batch = {}
                outer.batches.append((self.headers.get("Authorization", "").removeprefix("Bearer "), batch))
                self.answer(202, {"batch_id": batch.get("batch_id"), "accepted": len(batch.get("events", [])), "duplicates": 0,
                                  "ignored_unknown_kinds": 0, "coerced_enum_values": 0, "server_time": "2026-10-29T00:00:00.000Z"})

        key, crt = TMP / f"{name}.key", TMP / f"{name}.crt"
        shared.tls_cert(key, crt, "IP:127.0.0.1,DNS:localhost")
        super().__init__(H, key, crt, host)


INGEST = Ingest("site-a")
INGEST2 = Ingest("site-b", host="localhost")
INGEST3 = Ingest("site-c")


class ConnectProxy:
    """An HTTP CONNECT proxy on 127.0.0.1 that carries every tunnel to one port, whatever address it was asked for,
    and records the CONNECT lines. A seat whose `ingest_url` answers nothing directly is reachable through it alone."""

    def __init__(self, upstream_port: int) -> None:
        self.upstream_port = upstream_port
        self.connects: list[str] = []
        self.lsock = socket.create_server(("127.0.0.1", 0))
        self.url = f"http://127.0.0.1:{self.lsock.getsockname()[1]}"
        threading.Thread(target=self.accept, daemon=True).start()

    def accept(self) -> None:
        while True:
            conn, _ = self.lsock.accept()
            threading.Thread(target=self.serve, args=(conn,), daemon=True).start()

    def serve(self, conn: socket.socket) -> None:
        head = b""
        while not head.endswith(b"\r\n\r\n"):         # the client sends nothing past the head before the 200
            chunk = conn.recv(4096)
            if not chunk:
                return conn.close()
            head += chunk
        self.connects.append(head.split(b"\r\n", 1)[0].decode("latin-1"))
        up = socket.create_connection(("127.0.0.1", self.upstream_port))
        conn.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        threading.Thread(target=self.pump, args=(up, conn), daemon=True).start()
        self.pump(conn, up)

    @staticmethod
    def pump(src: socket.socket, dst: socket.socket) -> None:
        try:
            while chunk := src.recv(65536):
                dst.sendall(chunk)
            dst.shutdown(socket.SHUT_WR)
        except OSError:
            pass                                       # an end closed first, as either may


# ── a seat: a throwaway home, its stubs, and the runs ────────────────────────────────────────────────
CRON_SEATS: list = []
CRON_PROCS: list = []
cron_stop = threading.Event()


class Seat:
    def __init__(self, name: str, home_name: str = "home", coord: bool = True, checkout: Path = CO) -> None:
        self.root = TMP / name
        self.home = self.root / home_name
        self.stub = self.root / "stub"
        self.install = checkout / "install.js"
        (self.home / ".claude").mkdir(parents=True)
        self.stub.mkdir()
        node_dir = os.path.dirname(NODE)
        if IS_WIN:
            local, roaming = self.home / "AppData" / "Local", self.home / "AppData" / "Roaming"
            local.mkdir(parents=True)
            roaming.mkdir(parents=True)
            # The runner's OWN environment, as a real seat's Git Bash carries the user's, with the profile folders
            # moved to the throwaway home and the reporter's and the coordination framework's variables taken out.
            # A hand-picked minimal set (no ProgramFiles, ALLUSERSPROFILE, …) is an environment no seat has, and
            # PowerShell locates its own modules from those variables.
            self.env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("FLEET_REPORTER", "COORD_"))}
            self.env.update({"USERPROFILE": str(self.home), "HOME": str(self.home), "APPDATA": str(roaming), "LOCALAPPDATA": str(local),
                             "PATH": os.pathsep.join([str(self.stub), node_dir, os.environ.get("PATH", "")])})
        else:
            self.env = {"HOME": str(self.home), "PATH": f"{self.stub}:{node_dir}:/usr/bin:/bin", "USER": os.environ.get("USER", "seat"),
                        "LOGNAME": os.environ.get("USER", "seat"), "LANG": "C.UTF-8"}
        self.env["NODE_EXTRA_CA_CERTS"] = str(INGEST.crt)
        self.env["FLEET_REPORTER_BOOT_MS"] = "0"    # the machine has been up since before every trace (D1 § 8.3's last row)
        if IS_WIN:
            self.env["FLEET_REPORTER_INSTALL_TRACE"] = "1"      # a stall there names its call (install.js's trace)
        if IS_LIN:
            (self.stub / "crontab").write_text(f"""#!/bin/sh
D={self.stub}
echo "crontab $*" >> $D/calls.log
if [ -e $D/broken ] && [ "$1" = -l ]; then echo "crontab: cannot open the spool: Permission denied" >&2; exit 2; fi
case "$1" in
  -l) [ -e $D/installed ] || {{ echo "no crontab for $(id -un)" >&2; exit 1; }}; cat $D/installed ;;
  -r) [ -e $D/installed ] || {{ echo "no crontab for $(id -un)" >&2; exit 1; }}; rm $D/installed ;;
  *) cp "$1" $D/installed ;;
esac
""")
            os.chmod(self.stub / "crontab", 0o700)
            shutil.copy("/bin/sh", self.stub / "cron")      # cron's process name, for the ancestry check
        if IS_MAC:
            (self.stub / "launchctl").write_text(LAUNCHCTL_STUB.replace("@STUB@", str(self.stub)).replace("#!/usr/bin/env python3", "#!" + sys.executable, 1))
            os.chmod(self.stub / "launchctl", 0o700)
        if coord:
            cc = self.home / ".config" / "coord"
            cc.mkdir(parents=True)
            (cc / "kanban-token").write_text(BOARD_TOKEN + "\n")
            (cc / "credentials.ini").write_text(f"[kanban]\napi_token_file = {cc / 'kanban-token'}\n")
            (cc / "coordination.config.json").write_text(json.dumps({"kanban": {"base_url": INGEST.site + "/"}, "roster": [{"name": "seat-agent"}]}))
            (self.home / ".claude" / "settings.local.json").write_text(json.dumps({"env": {"COORD_CONFIG": str(cc / "coordination.config.json")}}))
        self.T = json.loads(self.node("--paths").stdout)
        CRON_SEATS.append(self)

    def node(self, *args: str, stdin: "str | None" = None, timeout: int = 420, env: "dict | None" = None, install: "Path | None" = None):
        return run_to_files([NODE, str(install or self.install), *args], env or self.env, self.root, stdin=stdin, timeout=timeout)

    def settings(self) -> dict:
        return json.loads(Path(self.T["settings"]).read_text())

    def config(self) -> dict:
        return json.loads(Path(self.T["config"]).read_text())

    def lock_pid(self) -> "int | None":
        try:
            return json.loads((Path(self.T["spool"]) / "flusher.lock").read_text())["pid"]
        except (OSError, ValueError, KeyError):
            return None

    def crontab(self) -> str:
        f = self.stub / "installed"
        return f.read_text() if f.exists() else ""

    def calls(self) -> list:
        f = self.stub / "calls.log"
        return f.read_text().splitlines() if f.exists() else []

    def attempts(self) -> list:
        d = Path(self.T["attempts"])
        return sorted(d.iterdir()) if d.exists() else []

    def wait_flusher(self, timeout: float = 40) -> "int | None":
        t0 = time.time()
        while time.time() - t0 < timeout:
            p = self.lock_pid()
            if p and pid_alive(p):
                STARTED.add(p)
                return p
            time.sleep(0.5)
        return None

    def snapshot(self) -> dict:
        out = {}
        paths = [Path(self.T[k]) for k in ("settings", "config", "js")] + [self.stub / "installed"]
        if self.T.get("plist"):
            paths.append(Path(self.T["plist"]))
        fx = Path(self.T["fixtures"])
        paths += sorted(fx.glob("*.json")) if fx.exists() else []
        for p in paths:
            out[str(p)] = (p.read_bytes(), p.stat().st_mtime_ns) if p.exists() else None
        return out


LAUNCHCTL_STUB = r'''#!/usr/bin/env python3
# One loaded agent per label, each its own `loaded.<label>` (the plist path) and `pid.<label>`: an account holds one
# agent per seat (plan-13117 § 8.4), the first seat's label `com.pupfuzz.fleet-reporter`.
import os, plistlib, signal, subprocess, sys
D = "@STUB@"
args = sys.argv[1:]
uid = os.getuid()
dom = f"gui/{uid}"
open(os.path.join(D, "launchctl.log"), "a").write("launchctl " + " ".join(args) + "\n")
def rd(n):
    try: return open(os.path.join(D, n)).read().strip()
    except OSError: return ""
def alive(p):
    try: os.kill(int(p), 0); return True
    except (OSError, ValueError): return False
def label_of(svc):
    return svc[len(dom) + 1:] if svc.startswith(dom + "/") else ""
def start(label):
    pl = plistlib.load(open(rd("loaded." + label), "rb"))
    env = dict(os.environ); env.update(pl.get("EnvironmentVariables", {}))
    p = subprocess.Popen(pl["ProgramArguments"], env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    open(os.path.join(D, "pid." + label), "w").write(str(p.pid))
def stop(label):
    p = rd("pid." + label)
    if alive(p):
        os.kill(int(p), signal.SIGTERM)
if args[:1] == ["print"]:
    if os.path.exists(os.path.join(D, "no-gui")): sys.exit(113)
    if args[1] == dom: print(f"{dom} = {{"); sys.exit(0)
    label = label_of(args[1])
    if not label or not rd("loaded." + label): print("Could not find service", file=sys.stderr); sys.exit(113)
    print(args[1] + " = {"); print("\tpath = " + rd("loaded." + label))
    if alive(rd("pid." + label)): print("\tpid = " + rd("pid." + label))
    print("}"); sys.exit(0)
if args[:1] == ["bootstrap"]:
    label = plistlib.load(open(args[2], "rb"))["Label"]
    open(os.path.join(D, "loaded." + label), "w").write(args[2]); start(label); sys.exit(0)
if args[:1] == ["bootout"]:
    label = label_of(args[1])
    if not label or not rd("loaded." + label): sys.exit(3)
    stop(label); os.unlink(os.path.join(D, "loaded." + label)); sys.exit(0)
if args[:2] == ["kickstart", "-k"]:
    label = label_of(args[2])
    open(os.path.join(D, "launchctl.log"), "a").write("kickstart: the previous pid was " + ("ALIVE" if alive(rd("pid." + label)) else "already stopped") + "\n")
    stop(label); start(label); sys.exit(0)
sys.exit(64)
'''


class Ran:
    def __init__(self, returncode: int, stdout: str, stderr: str) -> None:
        self.returncode, self.stdout, self.stderr = returncode, stdout, stderr


_ran = [0]


def run_to_files(argv: list, env: dict, cwd: Path, stdin: "str | None" = None, timeout: int = 420) -> Ran:
    """Run the installer AS AGENT-INSTALL.md HAS IT RUN: output to a file, never a pipe the caller drains. On
    Windows the flusher the installer starts inherits the installer's inheritable handles, so a caller reading
    the installer's output through a pipe would wait for that flusher to exit (windows-latest, card#12571)."""
    _ran[0] += 1
    base = TMP / f"run-{_ran[0]}"
    t0, note = time.time(), ""
    with open(f"{base}.out", "wb") as o, open(f"{base}.err", "wb") as e:
        try:
            if stdin is None:
                rc = subprocess.run(argv, stdout=o, stderr=e, stdin=subprocess.DEVNULL, env=env, timeout=timeout, cwd=str(cwd)).returncode
            else:
                rc = subprocess.run(argv, stdout=o, stderr=e, input=stdin.encode(), env=env, timeout=timeout, cwd=str(cwd)).returncode
        except subprocess.TimeoutExpired:
            # A run past its bound is a FAILURE of the check that made it, with what it printed shown — never a
            # crash that hides every later section.
            rc, note = 124, f"\n[the run was killed after {timeout} s, still running]"
    r = Ran(rc, Path(f"{base}.out").read_text(encoding="utf-8", errors="replace"),
            Path(f"{base}.err").read_text(encoding="utf-8", errors="replace") + note)
    if note:
        print(f"  !!   a run timed out after {round(time.time() - t0)} s: {' '.join(str(a) for a in argv[1:3])} …; what it printed:\n"
              + "\n".join("       " + ln for ln in (r.stdout + r.stderr).splitlines()[-60:]), file=sys.stderr)
    OUTPUTS.append(r.stdout + r.stderr)
    return r


def run_on_pipes(argv: list, env: dict, cwd: Path, timeout: int = 600) -> "tuple[Ran, bool]":
    """Run the installer with its output on PIPES, as Claude's Bash tool runs a command, and report whether both
    pipes reached EOF within 30 s of the installer's exit. A child it started that holds a pipe open (the Windows
    flusher start inherits the installer's handles) keeps that pipe from ever ending, and a caller reading it
    hangs. The pipes are read on threads, never by `communicate()`, whose timeout path would itself block."""
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, env=env, cwd=str(cwd))
    bufs = {"out": b"", "err": b""}

    def drain(name, f):
        for chunk in iter(lambda: f.read(4096), b""):
            bufs[name] += chunk
    threads = [threading.Thread(target=drain, args=("out", p.stdout), daemon=True), threading.Thread(target=drain, args=("err", p.stderr), daemon=True)]
    for t in threads:
        t.start()
    try:
        rc = p.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        p.kill()
        rc = 124
    for t in threads:
        t.join(30)
    eof = not any(t.is_alive() for t in threads)
    r = Ran(rc, bufs["out"].decode("utf-8", "replace"), bufs["err"].decode("utf-8", "replace") + ("" if rc != 124 else f"\n[killed after {timeout} s]"))
    OUTPUTS.append(r.stdout + r.stderr)
    return r, eof


def pid_alive(pid: int) -> bool:
    if IS_WIN:
        r = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True)
        return str(pid) in r.stdout
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    if IS_LIN:
        try:
            return " Z " not in Path(f"/proc/{pid}/stat").read_text().split(")", 1)[1][:3]
        except OSError:
            return False
    return True


def flushers_of(js_paths: list) -> list:
    """Live processes running one of these artifacts' `flusher`: the only ones this suite signals."""
    found = []
    if IS_WIN:
        ps = ("Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }")
        out = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True).stdout
        rows = [ln.split("\t", 1) for ln in out.splitlines() if "\t" in ln]
    else:
        out = subprocess.run(["ps", "-axo", "pid=,command="], capture_output=True, text=True).stdout
        rows = [ln.strip().split(None, 1) for ln in out.splitlines() if ln.strip()]
    for row in rows:
        if len(row) == 2 and "flusher" in row[1] and any(str(j) in row[1] or str(j).replace("\\", "/") in row[1] for j in js_paths):
            found.append(int(row[0]))
    return found


def cron() -> None:
    while not cron_stop.wait(2):
        for s in list(CRON_SEATS):
            f = s.stub / "installed"
            lines = [ln[len("* * * * * "):] for ln in (f.read_text().splitlines() if f.exists() else []) if ln.startswith("* * * * * ")]
            for ln in lines:
                CRON_PROCS.append(subprocess.Popen([str(s.stub / "cron"), "-c", ln], env=s.env, stdin=subprocess.DEVNULL, start_new_session=True))


def reap() -> None:
    cron_stop.set()
    js = [Path(s.T["js"]) for s in CRON_SEATS]
    for _ in range(3):
        pids = set(flushers_of(js)) | {p for p in STARTED if pid_alive(p)}
        for pid in pids:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        t0 = time.time()
        while flushers_of(js) and time.time() - t0 < 20:
            time.sleep(0.5)
    for p in CRON_PROCS:
        if p.poll() is None:
            p.terminate()
        p.wait()


def write_token_file(path: Path, tok: str, url: str, seat_id: str, *, install_id: "str | None" = None, mode: int = 0o600) -> Path:
    """A keyed token file: v3, what the Agent tokens page saves since card#13117, or v2 — v3 and an `install_id`
    line, what it saved before — when `install_id` is given."""
    path.parent.mkdir(parents=True, exist_ok=True)
    room = f"install_id {install_id}\n" if install_id is not None else ""
    path.write_bytes(f"token {tok}\ningest_url {url}\n{room}seat_id {seat_id}\n".encode())
    if not IS_WIN:
        os.chmod(path, mode)
    return path


def tail(r) -> str:
    return (r.stdout + r.stderr)[-4000:]


def node_eval(src: str, *args: str, env: "dict | None" = None) -> subprocess.CompletedProcess:
    return subprocess.run([NODE, "-e", src, str(INSTALL), *args], capture_output=True, text=True, env=env)


def with_lock_test(block: str, spool: str) -> str:
    """The runbook's crontab block with the live-lock test put ahead of each start: what this installer writes."""
    skip = f'[ -n "$(find {spool}/flusher.lock -mmin -1 2>/dev/null)" ] || '
    return "\n".join(re.sub(r"^(\* \* \* \* \*|@reboot) ", lambda m: m.group(0) + skip, ln) for ln in block.split("\n"))


def planted_copy(name: str, *edits) -> Path:
    """A copy of the checkout with each (file, old, new) edit applied by the suites' shared plant, which stops the run at
    text the file does not hold exactly once."""
    d = TMP / f"plant-{name}"
    shutil.copytree(CO, d, ignore=shutil.ignore_patterns("*.selftest.py", "__pycache__"))
    for f, old, new in edits:
        p = d / f
        p.write_text(shared.plant(p.read_text(encoding="utf-8"), (old, new), where=f"{f} (plant {name})"), encoding="utf-8")
    return d


SAVED = "Any setting changed before this restart is already saved"      # what every refused restart says

PREVIOUS_RELEASE = "d0a8783d150129943df8815b09c809a477adeb7b"      # the reporter at 0.8.0

# R-all-12's two rules, verbatim (whitespace folded): AGENT-INSTALL.md is prose no other guard reads.
AGENT_RULES = [
    "If a reply from the user holds a string that starts `mzn_`, the token has passed through you: run nothing, tell the "
    "user so, and ask them to revoke its prefix on the Agent tokens page and issue another.",
    "Run the installer in the background with its output to a file, and read the file's last lines: a foreground call is "
    "cut off by the Bash tool's timeout before the install ends.",
]

cron_thread = threading.Thread(target=cron, daemon=True)
cron_thread.start()

try:
    # ── unit level: the parser, the matching key, the hook comparison, on every OS ────────────────────
    if want("R-all-2", "R-all-9", "R-win-3", "R-all-18", "R-all-27", "units"):
        print("== units: the token-file parser, siteKey, and the parsed hook comparison ==")
        T0 = "mzn_" + "a" * 43
        bad = {
            "two tokens": f"{T0}\n{T0}\n", "empty": "", "a carriage return": f"{T0}\r\n",
            "a fifth key": f"token {T0}\ningest_url https://h.test/api/ingest/events\ninstall_id ab\nseat_id cd\nextra x\n",
            "a repeated key": f"token {T0}\ntoken {T0}\ningest_url https://h.test/api/ingest/events\ninstall_id ab\nseat_id cd\n",
            "a non-https URL": f"token {T0}\ningest_url http://h.test/api/ingest/events\ninstall_id ab\nseat_id cd\n",
            "a bad slug": f"token {T0}\ningest_url https://h.test/api/ingest/events\ninstall_id AB\nseat_id cd\n",
            "trailing whitespace": f"token {T0} \ningest_url https://h.test/api/ingest/events\ninstall_id ab\nseat_id cd\n",
            "a fourth key beside v3's three": f"token {T0}\ningest_url https://h.test/api/ingest/events\nseat_id cd\nextra x\n",
            "no seat_id": f"token {T0}\ningest_url https://h.test/api/ingest/events\ninstall_id ab\n",
        }
        # BY NAME: each refusal names its own rule, so a rule disabled is a refusal that names another, and reds.
        names = {"two tokens": "line 1 is not one", "empty": "is empty", "a carriage return": "carriage return",
                 "a fifth key": "line 5 carries a key", "a repeated key": "token more than once",
                 "a non-https URL": "ingest_url is not an https://", "a bad slug": "install_id fails",
                 "trailing whitespace": "line 1 is not one", "a fourth key beside v3's three": "line 4 carries a key",
                 "no seat_id": "carries no seat_id line"}
        r = node_eval("const m=require(process.argv[1]); const out={}; for (const [k,v] of Object.entries(JSON.parse(process.argv[2]))) { try { m.parseTokenFile(v); out[k]='ACCEPTED'; } catch (e) { out[k]=e.message; } } console.log(JSON.stringify(out));", json.dumps(bad))
        got = json.loads(r.stdout or "{}")
        check("R-all-2", "the parser refuses a two-token, empty, CR-bearing, fifth-key, repeated-key, non-https, bad-slug, "
              "trailing-whitespace, fourth-key-on-v3 and no-seat_id file, each naming its own rule, and no message carries the token",
              set(got) == set(bad) and all(names[k] in v and T0 not in v for k, v in got.items()), json.dumps(got, indent=1))
        # T16 (plan-13117 § 8.1): the page's v3 file, and the v2 file it saved before, parse to ONE shape — the
        # identity is seat_id alone, and a v2 file's install_id reaches nothing downstream to be compared with.
        forms = {"v3": f"seat_id cd\ntoken {T0}\ningest_url https://h.test/api/ingest/events\n",
                 "v2": f"token {T0}\ningest_url https://h.test/api/ingest/events\ninstall_id ab\nseat_id cd\n"}
        r = node_eval("const m=require(process.argv[1]); const out={}; for (const [k,v] of Object.entries(JSON.parse(process.argv[2]))) "
                      "{ try { const p=m.parseTokenFile(v); out[k]={version:p.version, keys:Object.keys(p).sort(), seat:p.seat_id, url:p.ingest_url, tok:p.token===JSON.parse(process.argv[3])}; } "
                      "catch (e) { out[k]=e.message; } } console.log(JSON.stringify(out));", json.dumps(forms), json.dumps(T0))
        got = json.loads(r.stdout or "{}")
        shape = {"keys": ["ingest_url", "seat_id", "token", "version"], "seat": "cd", "url": "https://h.test/api/ingest/events", "tok": True}
        check("R-all-2", "T16: a v3 file (any key order) parses as version 3, and a v2 file as version 2, to the same members — "
              "token, ingest_url, seat_id — with no install_id",
              got == {"v3": {"version": 3, **shape}, "v2": {"version": 2, **shape}}, r.stdout + r.stderr)
        r = node_eval("const m=require(process.argv[1]); const k=[m.siteKey('https://LOCALHOST:8443/api/ingest/events'), m.siteKey('https://localhost:8443/api/ingest/events/'), m.siteKey('https://localhost:8443/'), m.siteKey('https://localhost:8443/api/ingest/events')]; console.log(JSON.stringify(k));")
        keys = json.loads(r.stdout or "[]")
        check("R-all-9", "siteKey: a URL differing only in host case, in a trailing slash, or a bare origin keys the same site",
              len(keys) == 4 and len(set(keys)) == 1, r.stdout + r.stderr)
        # The parsed comparison on win32, from any OS: the quoted forward-slash form, a backslash variant and an
        # unquoted variant of one artifact all recognised; wiring adds nothing to the first and collapses the rest.
        r = node_eval(r"""
const m=require(process.argv[1]); const js='C:\\Users\\a b\\AppData\\Local\\fleet-reporter\\fleet-reporter.js';
const fwd='node "C:/Users/a b/AppData/Local/fleet-reporter/fleet-reporter.js" hook Stop';
const bs='node "C:\\Users\\A B\\AppData\\Local\\fleet-reporter\\fleet-reporter.js" hook Stop';
const s1={hooks:{Stop:[{matcher:'',hooks:[{type:'command',command:fwd}]}]}};
const w1=m.wireHooks(s1,'win32',js,[{hook:'Stop',matcher:''}]);
const s2={hooks:{Stop:[{matcher:'',hooks:[{type:'command',command:fwd}]},{matcher:'',hooks:[{type:'command',command:bs}]}]}};
const w2=m.wireHooks(s2,'win32',js,[{hook:'Stop',matcher:''}]);
const s3={hooks:{Stop:[{matcher:'',hooks:[{type:'command',command:bs}]}]}};
const w3=m.wireHooks(s3,'win32',js,[{hook:'Stop',matcher:''}]);
const sl='node "C:\\Users\\a b\\AppData\\Local\\fleet-reporter\\fleet-reporter.js" statusline';
console.log(JSON.stringify({cmd:m.hookCommand('win32',js,'hook Stop')===fwd, w1:[w1.added.length,w1.changed.length,JSON.stringify(w1.settings)===JSON.stringify(s1)],
 w2:[w2.added.length, w2.settings.hooks.Stop.length], w3:[w3.added.length, w3.settings.hooks.Stop[0].hooks[0].command===fwd],
 sl: m.parseReporterCommand(sl) && m.samePath('win32', m.parseReporterCommand(sl).path, js), rm: JSON.stringify(m.withoutReporter(s2,'win32',js))}));
""")
        u = json.loads(r.stdout or "{}")
        check("R-win-3", "win32 hook commands: the canonical form is quoted forward-slash; a settings file already in that form is "
              "left untouched; a backslash variant beside it is recognised and removed; one alone is rewritten to the "
              "canonical form; a backslash-form statusline is recognised; uninstall's strip leaves no reporter entry",
              u == {"cmd": True, "w1": [0, 0, True], "w2": [0, 1], "w3": [0, True], "sl": True, "rm": "{}"}, r.stdout + r.stderr)

    # ── R-all-28: the names taken from a module against its exports ───────────────────────────────────
    if want("R-all-28"):
        print("== R-all-28: every name taken from a module of install/ is one it exports ==")
        # Destructuring a name a module does not export gives `undefined`, which fails only where that name is used.
        exports_js = r"""
const fs=require('fs'), path=require('path'), root=path.dirname(process.argv[1]), bad=[];
let names=0;
for (const f of [process.argv[1], ...fs.readdirSync(path.join(root,'install')).map((n)=>path.join(root,'install',n))]) {
  const src=fs.readFileSync(f,'utf8'), taken=[...src.matchAll(/^const \{([^}]*)\} = require\('(\.[^']+)'\);$/gm)];
  if (taken.length !== src.split("require('.").length-1) bad.push(path.basename(f)+': a require of a module in a form this check does not read');
  for (const [, list, from] of taken) {
    const m=require(path.resolve(path.dirname(f),from));
    for (const n of list.split(',').map((x)=>x.trim())) { names++; if (!Object.prototype.hasOwnProperty.call(m,n)) bad.push(path.basename(f)+' takes '+n+' from '+from); }
  }
}
console.log(JSON.stringify({names,bad}));
"""
        r = node_eval(exports_js)
        got = json.loads(r.stdout or "{}")
        check("R-all-28", "install.js and every module of install/: no name is taken that the module does not export",
              got.get("names", 0) > 0 and got.get("bad") == [], r.stdout + r.stderr)
        red = planted_copy("dropped-export", ("install/base.js", " RESTART_WAIT_S,", ""))
        r = subprocess.run([NODE, "-e", exports_js, str(red / "install.js")], capture_output=True, text=True)
        check("R-all-28", "RED: a constant dropped from base.js's exports is named, with the module that takes it",
              json.loads(r.stdout or "{}").get("bad") == ["supervisor.js takes RESTART_WAIT_S from ./base.js"], r.stdout + r.stderr)

    # ── R-all-1: the platform table against D1 ────────────────────────────────────────────────────────
    if want("R-all-1"):
        print("== R-all-1: --paths against D1 § 2.1 and § 3.1 ==")
        s = Seat("paths", coord=False)
        d1 = (CO.parent / "docs" / "design" / "EVENT-SCHEMA.md").read_text(encoding="utf-8")
        row = "Windows" if IS_WIN else "Linux / macOS"
        inst = re.search(r"^\| " + re.escape(row) + r" \| `([^`]+)` \|", d1, re.M)
        cfg = re.search(r"^\| " + ("Windows" if IS_WIN else "Linux/macOS") + r" \| `([^`]*config\.json)`", d1, re.M)

        def expand(v: str) -> str:
            v = v.replace("~", str(s.home)).replace("%LOCALAPPDATA%", s.env.get("LOCALAPPDATA", "")).replace("%APPDATA%", s.env.get("APPDATA", ""))
            return os.path.normpath(v.split(",")[0].strip())
        check("R-all-1", f"--paths' artifact directory and config are D1's `{row}` rows, read out of D1",
              bool(inst and cfg) and os.path.normpath(s.T["artifactDir"]) == expand(inst.group(1))
              and os.path.normpath(s.T["config"]) == expand(cfg.group(1)), f"{inst and inst.group(1)} / {cfg and cfg.group(1)} vs {s.T}")

    # ── refusals before anything is written ───────────────────────────────────────────────────────────
    if want("R-all-2", "R-all-3"):
        print("== R-all-2 / R-all-3: refusals, nothing written, nothing printed ==")
        s = Seat("refusals")
        tok = token()
        r = s.node(tok)
        check("R-all-2", "an argument matching the token shape: exit 1, NOTHING RUN, the token not printed back, nothing written",
              r.returncode == 1 and "looks like a seat token" in r.stderr and tok not in r.stdout + r.stderr
              and not Path(s.T["config"]).exists() and not s.attempts(), tail(r))
        r = s.node("--token-file", "x", "--site", "https://h.test/" + tok)
        check("R-all-2", "  … also when the token rides inside another argument", r.returncode == 1 and tok not in r.stdout + r.stderr, tail(r))
        dl = s.home / "Downloads"
        for label, body in {"two tokens": f"{tok}\n{tok}\n", "a carriage return": f"{tok}\r\n",
                            "a fifth key": f"token {tok}\ningest_url {INGEST.url}\ninstall_id ab\nseat_id cd\nx y\n"}.items():
            slug = re.sub(r"\W+", "-", label)
            f = dl / f"bad-{slug}"
            f.parent.mkdir(exist_ok=True)
            f.write_bytes(body.encode())
            r = s.node("--token-file", str(f), "--site", INGEST.site, "--seat-id", "x-seat", "--ca-file", str(INGEST.crt))
            check("R-all-2", f"a token file with {label}: refused by name, NOTHING WRITTEN, treated as exposed, the content never printed",
                  r.returncode == 1 and "NOTHING WRITTEN" in r.stderr and "exposed" in r.stderr and tok not in r.stdout + r.stderr
                  and not Path(s.T["config"]).exists() and f.exists(), tail(r))
        v2 = write_token_file(dl / "v2", tok, INGEST.url, "seat-a", install_id="room-a")
        v3 = write_token_file(dl / "v3", tok, INGEST.url, "seat-a")
        for label, f in (("v2", v2), ("v3", v3)):
            r = s.node("--token-file", str(f), "--seat-id", "other-seat", "--ca-file", str(INGEST.crt))
            check("R-all-2", f"a {label} file disagreeing with --seat-id: refused, nothing written",
                  r.returncode == 1 and "disagrees" in r.stderr and not Path(s.T["config"]).exists() and f.exists(), tail(r))
        r = s.node("--token-file", str(v3), "--install-id", "room-a", "--ca-file", str(INGEST.crt))
        check("R-all-2", "T16: --install-id is no longer a flag: refused as an unknown argument, nothing written",
              r.returncode == 1 and "unknown argument [--install-id]" in r.stderr and not Path(s.T["config"]).exists(), tail(r))
        v1 = dl / "v1"
        v1.write_bytes((tok + "\n").encode())      # bytes: text mode writes CRLF on Windows
        r = s.node("--token-file", str(v1))
        check("R-all-2", "a v1 file with no --site and no --seat-id: refused naming both",
              r.returncode == 1 and "--site" in r.stderr and "--seat-id" in r.stderr and not Path(s.T["config"]).exists(), tail(r))
        # R-all-3: before any read.
        link = dl / "link"
        try:
            link.symlink_to(v2)
            r = s.node("--token-file", str(link))
            check("R-all-3", "a symlink is refused before any read", r.returncode == 1 and "symbolic link" in r.stderr and v2.exists(), tail(r))
        except OSError as e:
            not_measured("R-all-3 (symlink)", f"this account cannot make a symlink here ({e})")
        r = s.node("--token-file", str(dl))
        check("R-all-3", "a directory is refused before any read", r.returncode == 1 and "not a regular file" in r.stderr, tail(r))
        foreign = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "drivers" / "etc" / "hosts" if IS_WIN else Path("/etc/passwd")
        r = s.node("--token-file", str(foreign), "--site", INGEST.site, "--seat-id", "x-seat")
        check("R-all-3", f"a file another account owns ({foreign}) is refused before any read",
              r.returncode == 1 and "not owned by this account" in r.stderr and "line" not in r.stderr, tail(r))

    # ── T16: the by-hand steps read the file too — `token-take` and `token-config`, which reads it from the config
    #    directory with no flag at all (plan-13117 § 8.1); both with a v3 file, and with a v2 file whose room is
    #    discarded. No site is contacted: the steps write the config and nothing else.
    if want("R-all-2"):
        print("== T16: token-take and token-config take a v3 file and a v2 file ==")
        for label, room in (("v3", None), ("v2", "room-a")):
            S = Seat(f"by-hand-{label}", coord=False)
            dl = S.home / "Downloads"
            dl.mkdir()
            f = write_token_file(dl / "t", token(), INGEST.url, f"seat-{label}", install_id=room)
            r1 = S.node("token-take", "--token-file", str(f))
            r2 = S.node("token-config", "--no-board", "--ca-file", str(INGEST.crt))
            cfg = S.config() if Path(S.T["config"]).exists() else {}
            check("R-all-2", f"T16: token-take then token-config with a {label} file: the config carries its seat_id and URL, "
                  "and no install_id; the token file is gone",
                  r1.returncode == 0 and r2.returncode == 0 and cfg.get("seat_id") == f"seat-{label}" and "install_id" not in cfg
                  and cfg.get("sites", [{}])[0].get("ingest_url") == INGEST.url and not f.exists() and not Path(S.T["tokenFile"]).exists(),
                  tail(r1) + tail(r2))

    # ── the fresh install (seat A), with the take rule's warning and, on Linux, under strace ──────────
    A = None
    A_TOK = token()
    if want("R-all-27"):
        print("== R-all-27: the reporter's entry for a hook outside the set, on each platform's command form ==")
        r = node_eval(r"""
const m=require(process.argv[1]); const out={};
const cmd=(command)=>({type:'command',command});
for (const [os, js, legacy] of [
  ['linux', '/home/ada/.local/share/fleet-reporter/fleet-reporter.js', (j,h)=>m.hookCommand('linux',j,'hook '+h)],
  ['linux light', '/home/ada/.local/share/fleet-reporter/fleet-reporter.js', (j,h)=>m.lightCommand(require(process.argv[2]).K,j,h,null,'/run/user/1/fleet-reporter/ada')],
  ['darwin', '/Users/ada/.local/share/fleet-reporter/fleet-reporter.js', (j,h)=>m.hookCommand('darwin',j,'hook '+h)],
  ['win32', 'C:\\Users\\a b\\AppData\\Local\\fleet-reporter\\fleet-reporter.js', (j,h)=>m.hookCommand('win32',j,'hook '+h)],
  ['win32 backslash', 'C:\\Users\\a b\\AppData\\Local\\fleet-reporter\\fleet-reporter.js', (j,h)=>`node "${j}" hook ${h}`],
]) {
  const p=os.split(' ')[0], mine=cmd(legacy(js,'PermissionRequest')), theirs=cmd('/opt/other/ask.sh');
  const light=os==='linux light' ? (h)=>legacy(js,h) : null;
  const wire=(s)=>m.wireHooks(s,p,js,[{hook:'Stop',matcher:''}],null,light);
  const settled=wire({}).settings;
  const holds=(list)=>({hooks:{...settled.hooks, PermissionRequest:list}});
  const alone=holds([{matcher:'*',hooks:[mine]}]);
  const beside=holds([{matcher:'Bash',hooks:[theirs]},{matcher:'*',hooks:[mine]}]);
  const grouped=holds([{matcher:'*',hooks:[mine,theirs]}]);
  const foreign=holds([{matcher:'*',hooks:[theirs]}]);
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const preserved=(a,b)=>{ try { m.checkPreserved(a,b,p,js); return true; } catch (e) { return e.message; } };
  const a=wire(alone), b=wire(beside), g=wire(grouped), f=wire(foreign), again=wire(g.settings);
  out[os]={alone:eq(a.settings,settled), beside:eq(b.settings,holds([{matcher:'Bash',hooks:[theirs]}])), grouped:eq(g.settings,foreign),
    foreign:eq(f.settings,foreign)&&!f.changed.length&&!f.added.length, again:!again.changed.length&&!again.added.length,
    named:[a,b,g].every((w)=>w.changed.length===1&&w.changed[0].startsWith('PermissionRequest ')&&!w.added.length),
    preserved:[[alone,a],[beside,b],[grouped,g]].map(([x,w])=>preserved(x,w.settings)).every((v)=>v===true),
    strip:eq(m.withoutReporter(grouped,p,js),{hooks:{PermissionRequest:[{matcher:'*',hooks:[theirs]}]}})};
}
console.log(JSON.stringify(out));
""", str(CO / "fleet-reporter.js"))
        u = json.loads(r.stdout or "{}")
        want_u = {k: True for k in ("alone", "beside", "grouped", "foreign", "again", "named", "preserved", "strip")}
        check("R-all-27", "on Linux (ordinary and light), macOS and Windows (both slash forms) wiring removes the reporter's entry for a hook "
              "outside the set and names it, keeps another program's beside it and in its own group, touches nothing where only the "
              "other's is there, and agrees with the preserved-keys check and with uninstall's strip",
              len(u) == 5 and all(v == want_u for v in u.values()), r.stdout + r.stderr)

    if want("R-all-4", "R-all-5", "R-all-6", "R-all-7", "R-all-8", "R-all-9", "R-all-10", "R-all-16", "R-all-17",
            "R-all-18", "R-all-23", "R-all-24", "R-all-26", "R-all-27", "R-all-29", "R-lin-1", "R-win-1", "R-win-2", "R-win-3", "R-mac-1", "R-mac-2", "R-mac-3"):
        print("== a fresh install: one sentence's worth — a token file and nothing else ==")
        A = Seat("seat-a", home_name="seat home" if IS_WIN else "home")
        INGEST.accepted.add(A_TOK)
        user = {"env": {"SEAT_OWN": "1"}, "permissions": {"allow": ["Bash(ls:*)"]},
                "statusLine": {"type": "command", "command": "my-status-line"},
                "hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "/opt/mine/guard.sh"}]}],
                          "SessionStart": [{"matcher": "", "hooks": [{"type": "command", "command": "echo welcome"}]}]}}
        Path(A.T["settings"]).write_text(json.dumps(user, indent=4) + "\n")
        dl = A.home / "Downloads"
        dl.mkdir()
        if not IS_WIN:
            os.chmod(A.home, 0o755)
            os.chmod(dl, 0o755)
        tf = write_token_file(dl / "mezzanine-reporter-token", A_TOK, INGEST.url, "seat-a", mode=0o640)
        if not IS_WIN:
            os.utime(tf, (946684800, 946684800))           # an old mtime: a copy keeps one, and must not hide the copy's age
        else:
            subprocess.run(["icacls", str(tf), "/grant", "*S-1-1-0:R"], capture_output=True)   # Everyone: read — a foreign ACE
        argv = [NODE, str(A.install), "--token-file", str(tf), "--ca-file", str(INGEST.crt)]
        trace = None
        if IS_LIN:
            log = TMP / "strace-install.log"
            r = subprocess.run(["strace", "-f", "-qq", "-v", "-s", "65536", "-e", "trace=execve", "-o", str(log), *argv],
                               capture_output=True, text=True, env=A.env, timeout=600, cwd=str(A.root))
            OUTPUTS.append(r.stdout + r.stderr)
            trace = log.read_text()
        else:
            # On PIPES, as Claude's Bash tool runs it; on Windows this run's flusher is the installer's own start,
            # still alive when the installer exits.
            ctl, ctl_eof = run_on_pipes([NODE, "-e", "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 45000)'], "
                                         "{ detached: true, stdio: ['ignore', 'inherit', 'ignore'] }).unref()"], A.env, A.root, timeout=60)
            check("R-win-1" if IS_WIN else "R-mac-1", "RED: the pipe check reads a parent whose detached child holds its stdout as "
                  "never ending", ctl.returncode == 0 and not ctl_eof)
            r, eof = run_on_pipes(argv, A.env, A.root, timeout=900)
            check("R-win-1" if IS_WIN else "R-mac-1", "the installer's output pipes end when it exits, though the flusher it "
                  "started runs on: a caller reading them, as Claude's Bash tool does, is not left waiting",
                  eof and r.returncode != 124, tail(r))
        out = r.stdout + r.stderr
        cfg = A.config() if Path(A.T["config"]).exists() else {}
        check("R-all-8", "the install exits 0, INSTALLED, selftest · health · arrival each rc=0",
              r.returncode == 0 and "INSTALLED:" in r.stdout and "selftest rc=0 · health rc=0 · arrival rc=0" in r.stdout, tail(r))
        warn_line = next((ln for ln in out.splitlines() if "token-take: WARNING" in ln), "")
        m = re.search(r"for (\d+) s", warn_line)
        check("R-all-4", "a token file another principal could read is TAKEN with one warning naming its directory, the window "
              "from birthtime/ctime — small, though its mtime is from 2000 — and the principals",
              bool(warn_line) and str(dl) in warn_line and m is not None and int(m.group(1)) < 600
              and ("group:" in warn_line or "foreign ACEs" in warn_line) and "revoke this prefix" in warn_line, warn_line or tail(r))
        tdir = Path(A.T["configDir"])
        check("R-all-4", "  … the file is gone from where it was saved and from the config directory, and the config passed",
              not tf.exists() and not Path(A.T["tokenFile"]).exists() and "token file unlinked; overwrite best-effort" in out
              and cfg.get("sites", [{}])[0].get("token") == A_TOK, tail(r))
        if not IS_WIN:
            check("R-all-4", "  … the config is 0600 in a 0700 directory",
                  oct(Path(A.T["config"]).stat().st_mode & 0o777) == "0o600" and oct(tdir.stat().st_mode & 0o777) == "0o700")
        else:
            check("R-win-1", "the config, the config directory and the artifact passed the owner-only ACL check",
                  out.count("ACL owner-only") >= 3 and "ACL: owner-only" in out, tail(r))
        check("R-all-8", "the config carries the v3 token file's identity and URL and no install_id (T16), --ca-file, "
              "descriptors full, and the board user the seat's own kanban credential resolves to",
              ("install_id" in cfg, cfg.get("seat_id"), cfg.get("sites", [{}])[0].get("ingest_url"), cfg.get("sites", [{}])[0].get("ca_file"),
               cfg.get("descriptors"), cfg.get("board_user_id"), cfg.get("board_api_base"), cfg.get("wrapped_statusline"))
              == (False, "seat-a", INGEST.url, str(INGEST.crt), "full", 14, INGEST.site + "/api/v3", "my-status-line"),
              json.dumps({k: cfg.get(k) for k in ("seat_id", "descriptors", "board_user_id", "wrapped_statusline")}))
        after = A.settings()
        check("R-all-8", "every key of the user's settings other than hooks and env is unchanged",
              {k: v for k, v in after.items() if k not in ("hooks", "env")} == {k: v for k, v in user.items() if k not in ("hooks", "env")})
        check("R-all-8", "env keeps the user's key and gains the to-do tools key alone, as \"1\", with the marker",
              after.get("env") == {**user["env"], "CLAUDE_CODE_ENABLE_TODO_TOOLS": "1"} and Path(A.T["todoMark"]).exists(), json.dumps(after.get("env")))
        check("R-all-8", "every hook entry the user had is still first in its list, unchanged",
              all(after["hooks"][h][:len(v)] == v for h, v in user["hooks"].items()), json.dumps(after["hooks"]))
        hook_set = sorted(p.stem for p in (CO / "fixtures" / "hooks").glob("*.json"))
        js = A.T["js"]
        want_cmd = (lambda h: f'node "{js.replace(chr(92), "/")}" hook {h}') if IS_WIN else (lambda h: f"node {js} hook {h}")
        added = sorted(h for h, v in after["hooks"].items() if any(x.get("command") == want_cmd(h) for e in v for x in e.get("hooks", [])))
        check("R-all-8" if not IS_WIN else "R-win-2", "the reporter's entry is added for every hook in the fixture set, in the "
              + ("quoted forward-slash form, through a profile path holding a space" if IS_WIN else "bare absolute form"),
              added == hook_set, f"{added} != {hook_set}\n{json.dumps(after['hooks'])[:2000]}")
        check("R-all-27", "a fresh install registers no PermissionRequest hook, and Notification and PermissionDenied are wired",
              "PermissionRequest" not in after["hooks"] and {"Notification", "PermissionDenied"} <= set(added), str(sorted(after["hooks"])))
        check("R-all-8", "the artifact is the checkout's", Path(js).exists() and Path(js).read_bytes() == (CO / "fleet-reporter.js").read_bytes())
        if IS_LIN:
            check("R-all-5", "strace recorded the run's execs (the measurement happened): node and crontab",
                  "crontab" in trace and str(A.install) in trace)
            check("R-all-5", "the token is in no argv and no environment of any process the install started", A_TOK not in trace)
            check("R-all-5", "  … nor the seat's kanban credential", BOARD_TOKEN not in trace)
            ctl = TMP / "strace-control.log"
            subprocess.run(["strace", "-f", "-qq", "-v", "-s", "65536", "-e", "trace=execve", "-o", str(ctl), "/bin/echo", A_TOK], capture_output=True)
            check("R-all-5", "RED: the same sweep finds a token passed in an argv", A_TOK in ctl.read_text())
        else:
            not_measured("R-all-5", "strace is Linux's; the token in argv or environment is measured on the Linux runner")
        if IS_LIN:
            tab = A.crontab()
            check("R-lin-1", "the crontab holds one fleet-reporter-flusher block carrying COORD_CONFIG from settings.local.json",
                  tab.count("# BEGIN fleet-reporter-flusher\n") == 1 and "COORD_CONFIG=" in tab, tab)
            legacy = subprocess.run(["git", "-C", str(HERE), "show", "188e5fce:fleet-reporter/INSTALL-LINUX.md"], capture_output=True, text=True)
            if legacy.returncode != 0:
                check("R-lin-1", "the runbook at 188e5fce is readable (a shallow clone cannot measure the byte-identity)", False, legacy.stderr)
            else:
                lm = re.search(r"^  (LINE=.*)$", legacy.stdout, re.M)
                pm = re.search(r"^  (printf '%s\\n' '# BEGIN fleet-reporter-flusher'.*?)>> \"\$B/crontab\.new\"$", legacy.stdout, re.M | re.S)
                cc = json.loads((A.home / ".claude" / "settings.local.json").read_text())["env"]["COORD_CONFIG"]
                old = subprocess.run(["bash", "-c", f"{lm.group(1)}\n{pm.group(1)}"], capture_output=True, text=True,
                                     env={"PATH": "/usr/bin:/bin", "CC": cc, "FLOCK": A.T["flock"], "NODE": os.path.realpath(NODE), "JS": js}).stdout
                block = tab[tab.index("# BEGIN fleet-reporter-flusher"):]
                check("R-lin-1", "the block is the one the runbook's Step 5 wrote at 188e5fce for the same inputs, with the live-lock "
                      "test ahead of each start and no other byte changed",
                      bool(old) and block == with_lock_test(old, A.T["spool"]) and block != old, f"{block!r}\n{old!r}")
            pid = A.wait_flusher()
            anc = A.node("ancestry")
            check("R-lin-1", "cron's line started the flusher (a process named cron, then flock), and the ancestry check PASSes",
                  pid is not None and "PASS: the lock holder was started by cron through flock" in anc.stdout, tail(anc))
            # A hook's flusher holds the lock (card#12571 follow-up): its own seat, so seat A's flusher keeps its
            # lock. A detached `node <artifact> flusher` is reparented away from flock and cron, as a hook's is, and
            # the lock carries its real start ticks, so the holder reads LIVE. ancestry is informational: its line
            # reads UNVERIFIED, and no line it prints starts with the verdict word FAIL.
            H = Seat("ancestry-hook", coord=False)
            H.node("artifact")
            sp = subprocess.run([NODE, "-e", "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300000)', "
                                 "process.argv[1], 'flusher'], { detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid)", H.T["js"]],
                                capture_output=True, text=True, timeout=60)
            hooked = int(sp.stdout.strip())
            STARTED.add(hooked)
            time.sleep(0.5)
            st = Path(f"/proc/{hooked}/stat").read_text()
            hs = Path(H.T["spool"])
            hs.mkdir(parents=True, exist_ok=True)
            (hs / "flusher.lock").write_text(json.dumps({"pid": hooked, "started_at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
                                                         "start_ticks": int(st[st.rindex(")") + 2:].split(" ")[19])}))
            anc = H.node("ancestry")
            try:
                os.kill(hooked, signal.SIGTERM)
            except OSError:
                pass
            lines = [l.strip() for l in anc.stdout.splitlines()]
            check("R-lin-1", "a hook's flusher holds the lock: the informational ancestry line starts UNVERIFIED, and no line starts FAIL",
                  anc.returncode == 0 and any(l.startswith("UNVERIFIED: the lock holder's parents include no flock and no cron") for l in lines)
                  and not any(l.startswith("FAIL") for l in lines), tail(anc))
        if IS_WIN:
            check("R-win-1", "the supervisor step started the flusher and waited for a live lock",
                  re.search(r"flusher (started|already running) pid \d+", out) is not None, tail(r))
            A.wait_flusher()
        if IS_MAC:
            pl = Path(A.T["plist"])
            import plistlib
            p = plistlib.loads(pl.read_bytes()) if pl.exists() else {}
            cc = json.loads((A.home / ".claude" / "settings.local.json").read_text())["env"]["COORD_CONFIG"]
            check("R-mac-1", "the plist: 0600, `command -v node`'s path, StartInterval 60, RunAtLoad, COORD_CONFIG",
                  pl.exists() and oct(pl.stat().st_mode & 0o777) == "0o600" and p.get("ProgramArguments") == [shutil.which("node", path=A.env["PATH"]), js, "flusher"]
                  and p.get("StartInterval") == 60 and p.get("RunAtLoad") is True and p.get("EnvironmentVariables") == {"COORD_CONFIG": cc}
                  and "KeepAlive" not in p, json.dumps(p, default=str))
            check("R-mac-1", "not loaded: one bootstrap", "launchctl bootstrap" in (A.stub / "launchctl.log").read_text(), (A.stub / "launchctl.log").read_text())
            A.wait_flusher()
        if r.returncode != 0 or not Path(A.T["js"]).exists():
            # Its own checks above have failed; every later section needs an installed seat, so none of them
            # runs on it — reported here by name, never read as a pass.
            not_measured("R-all-6, -7, -9, -10, -17, -18 and the per-OS sections on seat A",
                         "the first install failed (above), so there is no installed seat to run them on")
            check("seat-a", "the first install produced an installed seat for the later sections", False)
            A = None

    # ── R-all-6: the second run ───────────────────────────────────────────────────────────────────────
    if A and want("R-all-6"):
        print("== R-all-6: a second run on a current seat is a no-op ==")
        pid = A.wait_flusher()
        before, calls, n_att = A.snapshot(), len(A.calls()), len(A.attempts())
        lc = (A.stub / "launchctl.log").read_text() if IS_MAC else ""
        r = A.node()
        check("R-all-6", "it exits 0 and reports ALREADY CURRENT", r.returncode == 0 and "ALREADY CURRENT" in r.stdout, tail(r))
        check("R-all-6", "  … every file it owns keeps its bytes and its mtime", A.snapshot() == before)
        check("R-all-6", "  … the flusher was not restarted", pid is not None and A.lock_pid() == pid and pid_alive(pid), f"{pid} -> {A.lock_pid()}")
        check("R-all-6", "  … and it left no attempt directory behind", len(A.attempts()) == n_att)
        if IS_LIN:
            check("R-all-6", "  … it only read the crontab", all(c == "crontab -l" for c in A.calls()[calls:]), str(A.calls()[calls:]))
        if IS_MAC:
            new = (A.stub / "launchctl.log").read_text()[len(lc):]
            check("R-mac-1", "an equal plist, loaded: `launchd agent already current`, nothing but `print` called",
                  "launchd agent already current" in r.stdout and all(l.startswith("launchctl print") for l in new.splitlines()), new)
        r = A.node("--seat-id", "another-seat")
        check("R-all-6", "a run naming another seat than the config's refuses, NOTHING RUN, and changes nothing",
              r.returncode == 1 and "NOTHING RUN" in r.stderr and A.snapshot() == before, tail(r))

    # ── R-all-27: the re-run that takes out an earlier version's entry ────────────────────────────────
    if A and want("R-all-27"):
        print("== R-all-27: a re-run takes out the reporter's PermissionRequest entry and no other ==")
        clean = Path(A.T["settings"]).read_bytes()
        s = A.settings()
        mine, theirs = {"type": "command", "command": want_cmd("PermissionRequest")}, {"type": "command", "command": "/opt/other/ask.sh"}
        alone = json.loads(json.dumps(s))
        alone["hooks"]["PermissionRequest"] = [{"matcher": "*", "hooks": [mine]}]
        Path(A.T["settings"]).write_text(json.dumps(alone, indent=2) + "\n")
        r = A.node()
        check("R-all-27", "the whole installer, run over a seat holding only the reporter's entry: the hook is gone, and settings.json is "
              "byte for byte what it was without it", r.returncode == 0 and "changed: PermissionRequest" in r.stdout
              and Path(A.T["settings"]).read_bytes() == clean, tail(r))
        s["hooks"]["PermissionRequest"] = [{"matcher": "Bash", "hooks": [theirs]}, {"matcher": "*", "hooks": [mine, theirs]}]
        Path(A.T["settings"]).write_text(json.dumps(s, indent=2) + "\n")
        r = A.node("hooks")
        s["hooks"]["PermissionRequest"][1]["hooks"] = [theirs]
        check("R-all-27", "another program's entries stay, the one in the reporter's own matcher group too, and nothing else moves",
              r.returncode == 0 and A.settings() == s, tail(r))
        r = A.node("hooks")
        check("R-all-27", "  … and the run after that writes nothing", r.returncode == 0 and "already wired: nothing applied" in r.stdout, tail(r))
        Path(A.T["settings"]).write_bytes(clean)

    # ── R-all-23, R-all-24: arrival judges only what this run saw written (card#12514) ────────────────
    def marker(at_ms: float, status: int = 422, code: str = "validation_failed") -> str:
        """A line in the shape fleet-reporter.js's `markerLine` writes: its ISO timestamp first."""
        iso = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(at_ms / 1000)) + ".%03dZ" % (int(at_ms) % 1000)
        return f"{iso} site=default status={status} code={code} events=3 body={{\"error\":\"{code}\"}}\n"

    if A and want("R-all-23"):
        print("== R-all-23: a re-check on a seat whose REJECTED file holds only refusals from days earlier ==")
        A.wait_flusher()
        rej = Path(A.T["spool"]) / "REJECTED.default.txt"
        old_ms = (time.time() - 2 * 86400) * 1000
        rej.write_text(marker(old_ms) + marker(old_ms + 3_540_000))
        os.utime(rej, (old_ms / 1000, old_ms / 1000))
        r = A.node()
        check("R-all-23", "a REJECTED file whose every line predates the run, on a seat whose flusher's batches are accepted: "
              "arrival rc=0 on a batch accepted during the run, the old lines reported as not judged, and the run exits 0, ALREADY CURRENT",
              r.returncode == 0 and "ALREADY CURRENT" in r.stdout and "arrival rc=0" in r.stdout
              and re.search(r"default: a batch accepted during this run \(batches_ok \d+ at the run's start, \d+ now\): events arrive "
                            r"\(REJECTED\.default\.txt holds 2 refusal line\(s\) from before this run, not judged\)", r.stdout) is not None, tail(r))
        check("R-all-23", "  … and the file, the user's own record, keeps every line", rej.read_text().count("status=422") == 2)
        rej.unlink()

    if want("R-all-23", "R-all-24"):
        print("== R-all-23, R-all-24: what is written while `arrival` waits, on a seat no flusher runs on ==")
        S = Seat("seat-arrival", coord=False)
        r = S.node("artifact")
        check("R-all-23", "the bare seat's artifact step installs the reporter `arrival` reads the config with", r.returncode == 0, tail(r))
        spool = Path(S.T["spool"])
        spool.mkdir(parents=True, exist_ok=True)
        Path(S.T["configDir"]).mkdir(parents=True, exist_ok=True)
        Path(S.T["config"]).write_text(json.dumps({"install_id": "inst-arr", "seat_id": "seat-arr", "spool_dir": str(spool), "enabled": True,
                                                   "ingest_url": INGEST.url, "token": token(), "ca_file": str(INGEST.crt)}))
        rej, state = spool / "REJECTED.default.txt", spool / "state.json"

        def put_state(text: str) -> None:
            """state.json as the flusher writes it: a whole file, renamed into place."""
            tmp = spool / "state.json.test-tmp"
            tmp.write_text(text)
            os.replace(tmp, state)

        def ok_state(n: int) -> str:
            return json.dumps({"sites": {"default": {"counters": {"batches_ok": n}}}})

        def arrival_while(prior_rej: "str | None", prior_state: str, during) -> Ran:
            """Run `node install.js arrival` with REJECTED and state.json as given, and call `during` once the step's
            header is printed — after `main` read the baseline, which it does before any step — so what it writes
            is the run's on a slow runner too. No flusher runs on this seat, so nothing else writes either file."""
            if prior_rej is None:
                rej.unlink(missing_ok=True)
            else:
                rej.write_text(prior_rej)
            put_state(prior_state)
            _ran[0] += 1
            base = TMP / f"run-{_ran[0]}"
            seen_header = False
            with open(f"{base}.out", "wb") as o, open(f"{base}.err", "wb") as e:
                p = subprocess.Popen([NODE, str(S.install), "arrival"], stdout=o, stderr=e, stdin=subprocess.DEVNULL, env=S.env, cwd=str(S.root))
                t0 = time.time()
                while time.time() - t0 < 60 and p.poll() is None:
                    if "── step `arrival`" in Path(f"{base}.out").read_text(encoding="utf-8", errors="replace"):
                        seen_header = True
                        break
                    time.sleep(0.1)
                if seen_header and during:
                    during()
                try:
                    rc = p.wait(timeout=240)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()
                    rc = 124
            r = Ran(rc, Path(f"{base}.out").read_text(encoding="utf-8", errors="replace"),
                    Path(f"{base}.err").read_text(encoding="utf-8", errors="replace")
                    + ("" if seen_header else "\n[the step header never printed, so nothing was written during the run]"))
            OUTPUTS.append(r.stdout + r.stderr)
            return r

        def append(line: str):
            def go() -> None:
                with open(rej, "a") as f:
                    f.write(line)
            return go

        new = marker(time.time() * 1000, status=403, code="identity_mismatch")
        r = arrival_while(None, ok_state(0), append(new))
        check("R-all-23", "a refusal written during the run: arrival rc=1, naming the refusal's status and code",
              r.returncode == 1 and "arrival rc=1" in r.stdout and "REFUSED during this run" in r.stdout
              and "status=403 code=identity_mismatch" in r.stdout, tail(r))
        old_ms = (time.time() - 2 * 86400) * 1000
        r = arrival_while(marker(old_ms) + marker(old_ms + 1000), ok_state(0), append(new))
        check("R-all-23", "a file of old lines that gains one new line during the run: arrival rc=1, naming the new line's status "
              "and code, never an old one's, with the old lines reported as not judged",
              r.returncode == 1 and "arrival rc=1" in r.stdout and "status=403 code=identity_mismatch" in r.stdout
              and "status=422" not in r.stdout and "holds 2 refusal line(s) from before this run, not judged" in r.stdout, tail(r))

        if want("R-all-24"):
            r = arrival_while(None, ok_state(5), None)
            check("R-all-24", "batches accepted before the run and none during it: NOT ARRIVED, rc=2, after the whole wait, naming "
                  "both counts", r.returncode == 2 and "arrival rc=2" in r.stdout
                  and "no batch accepted during this run (batches_ok 5 at the run's start, 5 now): NOT ARRIVED" in r.stdout, tail(r))
            r = arrival_while(None, ok_state(5), lambda: put_state(ok_state(6)))
            check("R-all-24", "the same seat whose flusher gets one batch through during the run: events arrive, rc=0",
                  r.returncode == 0 and "a batch accepted during this run (batches_ok 5 at the run's start, 6 now): events arrive" in r.stdout, tail(r))
            r = arrival_while(None, ok_state(5), lambda: put_state(ok_state(1)))
            check("R-all-24", "an entry the flusher replaced during the run, counting again from nothing (5 at the start, 1 now): "
                  "events arrive, rc=0", r.returncode == 0 and "(batches_ok 5 at the run's start, 1 now): events arrive" in r.stdout, tail(r))
            r = arrival_while(None, "{ not json", lambda: put_state(ok_state(3)))
            check("R-all-24", "a state.json that could not be read at the start: the run says so, and judges the total alone",
                  r.returncode == 0 and "state.json could not be read at the run's start (not JSON), so a batch accepted before the run "
                  "counts too): events arrive" in r.stdout, tail(r))

    # ── R-all-7: an upgrade, artifact first and the stop second ───────────────────────────────────────
    if A and want("R-all-7", "R-mac-1"):
        print("== R-all-7: an upgrade replaces the artifact first, stops the flusher second, and checks the holder ==")
        pid = A.wait_flusher()
        Path(A.T["js"]).write_text(Path(A.T["js"]).read_text() + "\n// an older build\n")
        time.sleep(1.1)                     # the holder's start must read as before the old artifact's mtime
        r = A.node()
        out = r.stdout
        i_art, i_stop = out.find("── step `artifact`"), out.find(f"flusher pid {pid} exited")
        check("R-all-7", "artifact replaced FIRST, the old flusher stopped SECOND, then the holder check PASSes on a new pid",
              r.returncode == 0 and "INSTALLED:" in out and Path(A.T["js"]).read_bytes() == (CO / "fleet-reporter.js").read_bytes()
              and 0 <= i_art < i_stop and "PASS: the lock holder runs the artifact installed at" in out and A.lock_pid() not in (None, pid), tail(r))
        if IS_LIN:
            check("R-all-7", "  … and the crontab, byte-equal, read `crontab already current`", "crontab already current" in out, tail(r))
        if IS_MAC:
            log = (A.stub / "launchctl.log").read_text()
            check("R-mac-1", "a restart owed: `kickstart -k` on the label, after the stop by pid", "kickstart -k" in log
                  and "kickstart: the previous pid was already stopped" in log, log[-1500:])
        A.wait_flusher()
        Path(A.T["js"]).unlink()                 # the script gone, its fixtures intact: a difference, never a crash
        r = A.node("artifact")
        check("R-all-7", "a seat whose installed script is missing beside intact fixtures: the artifact step installs it",
              r.returncode == 0 and Path(A.T["js"]).read_bytes() == (CO / "fleet-reporter.js").read_bytes() and "fixtures-match" in r.stdout, tail(r))
        r = A.node()
        check("R-all-7", "  … and the next run restarts the flusher on it", r.returncode == 0 and "PASS: the lock holder runs the artifact" in r.stdout, tail(r))
        A.wait_flusher()

    # ── R-all-26: the stop's bound, read out of the artifact that is running ──────────────────────────
    if A and want("R-all-26"):
        print("== R-all-26: the installer reads how long to wait from the installed artifact, this build's and the previous release's ==")
        # `stopBoundMs` is run as it stands in install/supervisor.js, over an artifact named here.
        bound_of = ("const fs=require('fs'), src=fs.readFileSync(process.argv[2],'utf8').match(/function stopBoundMs\\(T\\) \\{[\\s\\S]*?\\n\\}/)[0];"
                    "const refuse=(m)=>{throw new Error(m)};"
                    "try { console.log(new Function('fs','refuse',src+'; return stopBoundMs')(fs,refuse)({js:process.argv[3]})); } catch (e) { console.log(e.message); }")
        K = {k: int(re.search(rf"\b{k}: (\d+),", (CO / "fleet-reporter.js").read_text(encoding="utf-8")).group(1)) for k in ("FLUSH_MS", "REQUEST_MS")}
        r = node_eval(bound_of, str(CO / "install" / "supervisor.js"), str(CO / "fleet-reporter.js"))
        check("R-all-26", "over this build: K.FLUSH_MS + K.REQUEST_MS x 17", r.stdout.strip() == str(K["FLUSH_MS"] + K["REQUEST_MS"] * 17), tail(r))
        pid = A.wait_flusher()
        reworded = planted_copy("reworded-loop", ("fleet-reporter.js", "for (let round = 0; round < 8; round++) {", "for (let round = 0; 8 > round; round++) {"))
        r = A.node(install=reworded / "install.js")
        check("R-all-26", "RED: an artifact whose drain loop is worded another way is installed and the flusher is then never stopped: NOTHING SENT",
              r.returncode != 0 and "NOTHING SENT" in r.stdout + r.stderr and A.lock_pid() == pid and pid_alive(pid), tail(r))
        check("R-all-26", "  … and that refusal, a restart that stops before it signals, says what was changed is saved", SAVED in r.stderr, tail(r))
        # The previous release, pinned by commit, so it stays the previous one after this build merges.
        prev = subprocess.run(["git", "-C", str(HERE), "show", f"{PREVIOUS_RELEASE}:fleet-reporter/fleet-reporter.js"], capture_output=True)
        if prev.returncode != 0:
            not_measured("R-all-26", f"the upgrade from the previous release: this checkout has no commit {PREVIOUS_RELEASE[:8]}")
            r = A.node()
        else:
            old = planted_copy("previous-release")
            (old / "fleet-reporter.js").write_bytes(prev.stdout)
            r = A.node(install=old / "install.js")
            pid = A.wait_flusher()
            # The server names this build as current, so the run's own verdict over an older one is not INSTALLED.
            check("R-all-26", "precondition: the previous release is installed and its flusher holds the lock", pid is not None
                  and Path(A.T["js"]).read_bytes() == prev.stdout and "PASS: the lock holder runs" in r.stdout, tail(r))
            narrowed = planted_copy("narrowed-bound", ("install/supervisor.js", r"/for \(let round = 0; round < (\d+);/", r"/\bWAKE_GAP_MS: (\d+)/"))
            (narrowed / "fleet-reporter.js").write_bytes(prev.stdout + b"\n// another build\n")
            r = A.node(install=narrowed / "install.js")
            check("R-all-26", "RED: an installer that reads a form the previous release lacks stops nothing",
                  r.returncode != 0 and "NOTHING SENT" in r.stdout + r.stderr and A.lock_pid() == pid and pid_alive(pid), tail(r))
            r = A.node()
            check("R-all-26", "an upgrade over the previous release's running flusher stops it and ends INSTALLED, the holder on this build",
                  r.returncode == 0 and "INSTALLED:" in r.stdout and f"flusher pid {pid} exited" in r.stdout and "NOT STOPPED" not in r.stdout
                  and "PASS: the lock holder runs the artifact installed at" in r.stdout and A.lock_pid() not in (None, pid)
                  and Path(A.T["js"]).read_bytes() == (CO / "fleet-reporter.js").read_bytes(), tail(r))
        A.wait_flusher()

    # ── R-all-7 on Linux: a seat laid out by install.sh ───────────────────────────────────────────────
    if IS_LIN and want("R-all-7"):
        print("== R-all-7: a seat laid out by install.sh upgrades in place ==")
        B = Seat("seat-b")
        tb = token()
        INGEST.accepted.add(tb)
        # The layout install.sh's blocks left: the multi-site config write-config.js wrote, the bare hook form
        # wire-hooks.js wrote, the crontab block of the runbook at 188e5fce, the to-do key and its marker, and an
        # artifact of an earlier build. The config is written by the export, which is the same writer.
        Path(B.T["artifactDir"]).mkdir(parents=True)
        (Path(B.T["attempts"]) / "20261028T000000Z").mkdir(parents=True)     # install.sh's attempt directory, under ~/.local/state
        shutil.copytree(CO / "fixtures", Path(B.T["artifactDir"]) / "fixtures")
        Path(B.T["js"]).write_text((CO / "fleet-reporter.js").read_text() + "\n// the build install.sh installed\n")
        r = node_eval("const m=require(process.argv[1]); m.writeConfig({config:process.argv[2], token:process.argv[3], install:'inst-b', seat:'seat-b', url:process.argv[4], spool:process.argv[5], caFile:process.argv[6], descriptors:'full'});",
                      B.T["config"], tb, INGEST.url, B.T["spool"], str(INGEST.crt))
        check("R-all-7", "precondition: the install.sh layout's config is written", r.returncode == 0 and Path(B.T["config"]).exists(), tail(r))
        hooks = {}
        for f in sorted((CO / "fixtures" / "hooks").glob("*.json")):
            shapes = json.loads(f.read_text())["shapes"]
            hooks[f.stem] = [{"matcher": "*" if all(isinstance(p.get("tool_name"), str) for p in shapes) else "",
                              "hooks": [{"type": "command", "command": f"node {B.T['js']} hook {f.stem}"}]}]
        Path(B.T["settings"]).write_text(json.dumps({"hooks": hooks, "env": {"CLAUDE_CODE_ENABLE_TODO_TOOLS": "1"}}, indent=2) + "\n")
        Path(B.T["todoMark"]).write_text("2026-10-28T00:00:00Z\n")
        legacy = subprocess.run(["git", "-C", str(HERE), "show", "188e5fce:fleet-reporter/INSTALL-LINUX.md"], capture_output=True, text=True).stdout
        lm = re.search(r"^  (LINE=.*)$", legacy, re.M)
        pm = re.search(r"^  (printf '%s\\n' '# BEGIN fleet-reporter-flusher'.*?)>> \"\$B/crontab\.new\"$", legacy, re.M | re.S)
        cc = json.loads((B.home / ".claude" / "settings.local.json").read_text())["env"]["COORD_CONFIG"]
        old_block = subprocess.run(["bash", "-c", f"{lm.group(1)}\n{pm.group(1)}"], capture_output=True, text=True,
                                   env={"PATH": "/usr/bin:/bin", "CC": cc, "FLOCK": B.T["flock"], "NODE": os.path.realpath(NODE), "JS": B.T["js"]}).stdout
        (B.stub / "installed").write_text("MAILTO=\"\"\n" + old_block)
        settings_before = Path(B.T["settings"]).read_bytes()
        pid = B.wait_flusher()
        time.sleep(1.1)
        r = B.node()
        out = r.stdout
        check("R-all-7", "the install.sh layout: its crontab block rewritten in place to the current line, `already wired: nothing "
              "applied`, the to-do key `already set`, the artifact replaced and its flusher stopped, INSTALLED",
              r.returncode == 0 and "crontab: installed" in out and B.crontab() == "MAILTO=\"\"\n" + with_lock_test(old_block, B.T["spool"])
              and "already wired: nothing applied" in out
              and "already set: unchanged" in out and "INSTALLED:" in out and f"flusher pid {pid} exited" in out and B.lock_pid() != pid
              and Path(B.T["settings"]).read_bytes() == settings_before and pid is not None,
              str({k: k in out for k in ("crontab: installed", "already wired: nothing applied", "already set: unchanged", "INSTALLED:",
                                         f"flusher pid {pid} exited")}) + f" settings equal {Path(B.T['settings']).read_bytes() == settings_before} pid {pid} rc {r.returncode}\n"
              + "\n".join(ln for ln in (r.stdout + r.stderr).splitlines() if not ln.startswith((" ", "{", "}"))))

    # ── R-lin-3: the light hooks' switch ──────────────────────────────────────────────────────────────
    if want("R-lin-3", "R-all-27") and IS_LIN:
        print("== R-lin-3: light hooks, switched on, kept, switched off, uninstalled ==")
        G = Seat("seat-light")
        shm = Path(tempfile.mkdtemp(prefix="fr-install-", dir="/dev/shm"))
        G.env["FLEET_REPORTER_RUNTIME_DIR"] = str(shm)
        atexit.register(shutil.rmtree, shm, ignore_errors=True)
        tray = shm / "fleet-reporter" / "seat-light"
        mine = {"hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "/opt/mine/guard.sh"}]}]}}
        Path(G.T["settings"]).write_text(json.dumps(mine, indent=2) + "\n")
        G_TOK = token()
        INGEST.accepted.add(G_TOK)
        G_ARGV = ("--token-file", str(write_token_file(G.home / "g-token", G_TOK, INGEST.url, "seat-light")), "--ca-file", str(INGEST.crt))
        r = G.node(*G_ARGV)
        check("R-lin-3", "a fresh install has light hooks off, and makes no tray", r.returncode == 0 and "light_hooks" not in G.config()
              and "fleet-reporter-light" not in Path(G.T["settings"]).read_text() and not tray.parent.exists(), tail(r))
        today = Path(G.T["settings"]).read_bytes()

        def reporter_hooks() -> dict:
            return {h: x for h, v in G.settings()["hooks"].items() for e in v for x in e["hooks"] if x["command"] != "/opt/mine/guard.sh"}

        def refused(args: tuple, env: dict) -> str:
            before = G.snapshot()
            r = G.node("light-hooks", *args, env={**G.env, **env})
            return r.stdout + r.stderr if r.returncode == 1 and "NOTHING WRITTEN" in r.stdout + r.stderr and G.snapshot() == before else f"NOT REFUSED CLEANLY: {tail(r)}"

        spaced, opened, badsh = shm / "a b", shm / "open", G.root / "badsh"
        spaced.mkdir(mode=0o700)
        opened.mkdir()
        os.chmod(opened, 0o755)
        badsh.mkdir()
        (badsh / "sh").write_text("#!/bin/sh\nexit 2\n")
        os.chmod(badsh / "sh", 0o700)
        got = [refused(("maybe",), {}), refused(("on",), {"FLEET_REPORTER_RUNTIME_DIR": str(spaced)}), refused(("on",), {"FLEET_REPORTER_RUNTIME_DIR": str(opened)}),
               refused(("on",), {"PATH": f"{badsh}:{G.env['PATH']}"})]
        check("R-lin-3", "refused by name with nothing written: a word that is neither on nor off, a tray path holding a space, a runtime "
              "directory others can open, and an `sh` under which the command exits 2",
              all(w in g for w, g in zip(("takes on or off", "cannot carry", "only this account can open", "with exit 2"), got)), "\n".join(got))

        calls = len(G.calls())
        r = G.node("light-hooks", "on")
        on = reporter_hooks()
        check("R-lin-3", "on: the config asks for them, the flusher made the tray, and every reporter hook but SessionStart is the light command",
              r.returncode == 0 and G.config().get("light_hooks") is True and tray.is_dir()
              and {h for h, x in on.items() if x["command"].startswith(": fleet-reporter-light 1; ")} == set(on) - {"SessionStart"} and " deliver SessionStart" in on["SessionStart"]["command"], tail(r))
        check("R-lin-3", "the dry run left nothing in the tray and no event in the spool", list(tray.iterdir()) == []
              and not any('"turn.end"' in f.read_text() for f in Path(G.T["spool"]).glob("*.jsonl")), str(list(tray.iterdir())))
        check("R-lin-3", "no reporter hook carries a `timeout`, the user's own is first and unchanged, and nothing else in settings.json moved",
              not any("timeout" in x for x in on.values()) and G.settings()["hooks"]["PreToolUse"][0] == mine["hooks"]["PreToolUse"][0]
              and {k: v for k, v in G.settings().items() if k != "hooks"} == {k: v for k, v in json.loads(today).items() if k != "hooks"}, json.dumps(G.settings())[:1500])
        hook = json.dumps({**json.loads((CO / "fixtures" / "hooks" / "PreToolUse.json").read_text())["shapes"][0], "tool_use_id": "toolu_light"})
        r = subprocess.run(["sh", "-c", on["PreToolUse"]["command"]], input=hook, capture_output=True, text=True, env=G.env, cwd=str(G.root))
        t0, spooled = time.time(), False
        while not spooled and time.time() - t0 < 60:
            time.sleep(0.2)
            spooled = any("toolu_light" in f.read_text() for f in Path(G.T["spool"]).glob("*.jsonl"))
        check("R-lin-3", "the wired command delivers: silent, exit 0, and the running flusher spools its event", (r.returncode, r.stdout, r.stderr, spooled) == (0, "", "", True), tail(r))

        lit = Path(G.T["settings"]).read_bytes()
        # The light entry an earlier version wrote: this version's PreToolUse line, under the other hook's name.
        s = G.settings()
        s["hooks"]["PermissionRequest"] = [{"matcher": "*", "hooks": [{"type": "command", "command": on["PreToolUse"]["command"].replace("PreToolUse", "PermissionRequest")}]}]
        Path(G.T["settings"]).write_text(json.dumps(s, indent=2) + "\n")
        r = G.node("hooks")
        check("R-all-27", "on a seat with light hooks no PermissionRequest is wired, and a re-run takes an earlier version's light entry out",
              "PermissionRequest" not in on and r.returncode == 0 and Path(G.T["settings"]).read_bytes() == lit, tail(r))
        r = G.node("hooks")
        check("R-lin-3", "the hooks step run again finds them wired and changes no byte", r.returncode == 0 and "already wired" in r.stdout and Path(G.T["settings"]).read_bytes() == lit, tail(r))
        r = G.node("hooks", env={**G.env, "FLEET_REPORTER_RUNTIME_DIR": str(shm / "gone")})
        check("R-lin-3", "the hooks step with no runtime directory says so and wires the ordinary hooks, to the byte", r.returncode == 0
              and "cannot be wired" in r.stdout and Path(G.T["settings"]).read_bytes() == today, tail(r))
        G.node("hooks")
        r = G.node("light-hooks", "off")
        t0 = time.time()
        while tray.exists() and time.time() - t0 < 60:
            time.sleep(0.2)
        check("R-lin-3", "off: settings.json is byte for byte what it was, the key is gone, and the running flusher removed the tray",
              r.returncode == 0 and Path(G.T["settings"]).read_bytes() == today and "light_hooks" not in G.config() and not tray.exists(), tail(r))
        G.node("light-hooks", "on")
        r = G.node("--uninstall")
        check("R-lin-3", "uninstall from light hooks removes them, the tray and the seat, and keeps the user's hook", r.returncode == 0 and not tray.exists()
              and json.loads(Path(G.T["settings"]).read_text()).get("hooks") == mine["hooks"], tail(r))

    # ── R-lin-2: cron's minute costs no node while a flusher is alive ─────────────────────────────────
    if want("R-lin-2") and IS_LIN:
        print("== R-lin-2: the crontab line reads flusher.lock before it starts node ==")
        L = TMP / "cronline"
        L.mkdir()
        lock, ran = L / "flusher.lock", L / "ran"
        fake = L / "node"                       # stands in for node: records each start, and what it was given
        fake.write_text(f'#!/bin/sh\necho "$FLEET_REPORTER_CONFIG $COORD_CONFIG $*" >> {ran}\n')
        fake.chmod(0o700)

        def line_of(install: Path, config: "str | None" = None) -> str:
            return subprocess.run([NODE, "-e", "const m=require(process.argv[1]); process.stdout.write(m.cronLine('linux', JSON.parse(process.argv[2])))", str(install),
                                   json.dumps({"coordConfig": "/cc.json", "flock": str(L / "f.flock"), "lock": str(lock), "node": str(fake), "js": "/x.js", "config": config})],
                                  capture_output=True, text=True).stdout

        def starts(line: str, age: "int | None") -> int:
            """How many nodes one cron minute starts with the lock last touched `age` seconds ago (None: no lock)."""
            lock.unlink(missing_ok=True)
            ran.unlink(missing_ok=True)
            if age is not None:
                lock.write_text("{}")
                os.utime(lock, (time.time() - age,) * 2)
            subprocess.run(["/bin/sh", "-c", line], env={"HOME": str(L), "PATH": "/usr/bin:/bin"}, timeout=60)
            return len(ran.read_text().splitlines()) if ran.exists() else 0

        ln = line_of(INSTALL)
        stale_ms = int(node_eval("console.log(require(require('path').join(require('path').dirname(process.argv[1]), 'fleet-reporter.js')).K.LOCK_STALE_MS)").stdout)
        got = {a: starts(ln, a) for a in (None, 0, 25, 65, stale_ms // 1000 + 1)}
        check("R-lin-2", "no node starts while the lock was touched 0 or 25 s ago; one starts with no lock, and with a lock "
              "touched 65 s ago or longer ago than K.LOCK_STALE_MS", got == {None: 1, 0: 0, 25: 0, 65: 1, stale_ms // 1000 + 1: 1}, f"{got} {ln}")
        check("R-lin-2", "the skipped minute lies inside K.LOCK_STALE_MS, so the line skips only starts the flusher would itself "
              "have ended at once", stale_ms >= 60000, str(stale_ms))
        starts(line_of(INSTALL, "/seat.json"), None)
        check("R-lin-2", "the start still carries the seat's config and COORD_CONFIG", ran.exists() and ran.read_text() == "/seat.json /cc.json /x.js flusher\n",
              ran.read_text() if ran.exists() else "never ran")
        src = (CO / "install" / "platform.js").read_text(encoding="utf-8")
        test_re = r'\[ -n "\$\(find \$\{inputs\.lock\} -mmin -1 2>/dev/null\)" \] \|\| '
        found = re.search(test_re, src)
        if found:
            red = planted_copy("cron-no-lock-test", ("install/platform.js", found.group(0), "")) / "install.js"
            check("R-lin-2", "RED: the line without the test starts a node under a lock touched just now", starts(line_of(red), 0) == 1)
            red = planted_copy("cron-any-lock", ("install/platform.js", " -mmin -1", "")) / "install.js"
            check("R-lin-2", "RED: a test that skips for any lock, whatever its age, never replaces a dead flusher",
                  starts(line_of(red), stale_ms // 1000 + 1) == 0)
        else:
            check("R-lin-2", "the RED plants find the lock test in install/platform.js", False, "absent")

    # ── R-all-18 / R-all-9: add a site, rotate, remove a site ─────────────────────────────────────────
    if A and want("R-all-18", "R-all-9"):
        print("== R-all-18 / R-all-9: add-site, the rotation's refusals and its match, remove-site ==")
        cfg_before = Path(A.T["config"]).read_bytes()
        tb = token()
        INGEST2.accepted.add(tb)
        fb = write_token_file(A.root / "carry" / "site-b", tb, INGEST2.url, "seat-a")
        r = A.node("add-site", "--token-file", str(fb), "--ca-file", str(INGEST2.crt), "--site-name", "site-b")
        cfg = A.config()
        check("R-all-18", "add-site with a v3 file and --ca-file: the site added with that ca_file, the file taken and removed, the "
              "flusher restarted",
              r.returncode == 0 and [s["name"] for s in cfg["sites"]] == ["default", "site-b"] and cfg["sites"][1]["ca_file"] == str(INGEST2.crt)
              and not fb.exists() and not Path(A.T["tokenFile"]).exists() and "PASS: the lock holder runs the artifact" in r.stdout, tail(r))
        h = A.node("health")
        check("R-all-18", "  … and the probe trusts it: both sites current", h.returncode == 0 and "site-b: installed" in h.stdout and "health rc=0" in h.stdout, tail(h))
        fv1 = A.root / "carry" / "v1"
        fv1.write_bytes((token() + "\n").encode())
        r = A.node("add-site", "--token-file", str(fv1))
        check("R-all-18", "add-site with a v1 file and no --site: refused naming it, the file left", r.returncode == 1 and "--site" in r.stderr and fv1.exists(), tail(r))
        tc = token()
        INGEST3.accepted.add(tc)
        fv1.write_bytes((tc + "\n").encode())
        r = A.node("add-site", "--token-file", str(fv1), "--site", INGEST3.site, "--ca-file", str(INGEST3.crt), "--site-name", "site-c")
        check("R-all-18", "  … with --site: the site added, the file taken and removed as the main invocation does",
              r.returncode == 0 and [s["name"] for s in A.config()["sites"]] == ["default", "site-b", "site-c"] and not fv1.exists(), tail(r))
        r = A.node("add-site", "--token-file", str(write_token_file(A.root / "carry" / "dup", token(), INGEST2.url, "seat-a")))
        check("R-all-18", "add-site for a site already configured: refused with the listing", r.returncode == 1 and "already configured" in r.stderr and "site site-b" in r.stderr, tail(r))
        other = write_token_file(A.root / "carry" / "other-seat", token(), "https://elsewhere.test/api/ingest/events", "seat-z")
        r = A.node("add-site", "--token-file", str(other))
        check("R-all-18", "add-site with a v3 file for another seat: refused naming both seats, the file left",
              r.returncode == 1 and "seat seat-z" in r.stderr and "this seat is seat-a" in r.stderr and other.exists(), tail(r))
        # R-all-9 — rotation.
        before = Path(A.T["config"]).read_bytes()
        nomatch = write_token_file(A.root / "carry" / "nomatch", token(), "https://elsewhere.test/api/ingest/events", "seat-a")
        r = A.node("--token-file", str(nomatch))
        check("R-all-9", "a v3 file matching no site: refused with the listing and the add-site pointer, the config byte-equal, the file left",
              r.returncode == 1 and "site default:" in r.stderr and "add-site" in r.stderr and Path(A.T["config"]).read_bytes() == before and nomatch.exists(), tail(r))
        nb = token()
        INGEST2.accepted.add(nb)
        fb2 = write_token_file(A.root / "carry" / "rot-b", nb, INGEST2.url.replace("localhost", "LOCALHOST"), "seat-a")
        r = A.node("--token-file", str(fb2), "--site-name", "default")
        check("R-all-9", "a file matching site-b with --site-name default: refused, the config byte-equal", r.returncode == 1 and Path(A.T["config"]).read_bytes() == before, tail(r))
        wrong = write_token_file(A.root / "carry" / "wrong-id", token(), INGEST2.url, "seat-z")
        r = A.node("--token-file", str(wrong))
        check("R-all-9", "a file for a seat the account does not hold, into the profile holding seat-a: refused, one profile holding "
              "one seat (plan-13117 § 8.5), the config byte-equal", r.returncode == 1 and "one Claude Code profile holds one seat" in r.stderr
              and "seat-a" in r.stderr and Path(A.T["config"]).read_bytes() == before, tail(r))
        a_site = json.loads(before)["sites"][0]
        r = A.node("--token-file", str(fb2))
        cfg = A.config()
        check("R-all-9", "T16: a v3 file with no --site matching site-b, the second of two sites, by a URL differing only in host "
              "case: site-b rotated, the default site byte-identical, the flusher restarted, the revoke reminder printed",
              r.returncode == 0 and cfg["sites"][1]["token"] == nb and cfg["sites"][0] == a_site and "token replaced: site-b" in r.stdout
              and "Revoke the old token" in r.stdout and "PASS: the lock holder runs the artifact" in r.stdout and not fb2.exists(), tail(r))
        # A seat the console moved to another room (card#13117): its v2 file names a room no config holds, and the
        # identity is the seat_id alone, so it rotates.
        before = Path(A.T["config"]).read_bytes()
        mb = token()
        INGEST2.accepted.add(mb)
        moved = write_token_file(A.root / "carry" / "moved", mb, INGEST2.url, "seat-a", install_id="another-room")
        r = A.node("--token-file", str(moved))
        cfg = A.config()
        check("R-all-9", "T16: a v2 file naming another room for this seat rotates site-b; the default site and every seat key "
              "byte-identical, and no install_id written",
              r.returncode == 0 and cfg["sites"][1]["token"] == mb and cfg["sites"][0] == a_site and "install_id" not in cfg
              and {k: v for k, v in cfg.items() if k != "sites"} == {k: v for k, v in json.loads(before).items() if k != "sites"}
              and not moved.exists(), tail(r))
        INGEST2.accepted.discard(nb)
        INGEST2.accepted.discard(tb)
        # remove-site
        r = A.node("remove-site", "site-c")
        check("R-all-18", "remove-site: the site removed, the flusher restarted", r.returncode == 0 and [s["name"] for s in A.config()["sites"]] == ["default", "site-b"]
              and "PASS: the lock holder runs the artifact" in r.stdout, tail(r))
        r = A.node("remove-site", "nope")
        check("R-all-18", "remove-site of a name the config does not carry: refused, naming the sites", r.returncode == 1 and "default, site-b" in r.stderr, tail(r))
        r = A.node("remove-site")
        check("R-all-18", "remove-site with no name: refused by name, no TypeError", r.returncode == 1 and "needs the site's name" in r.stderr and "TypeError" not in r.stderr, tail(r))
        # A restart whose wait is over at once and never sees the new flusher: the timeout, on every OS.
        late = planted_copy("restart-timeout",
                            ("install/supervisor.js", "  const waitS = T.platform === 'linux' ? RESTART_WAIT_S : Math.ceil(reporter().K.LOCK_STALE_MS / 1000);\n", "  const waitS = 0;\n"),
                            ("install/supervisor.js", "    if (h.live && l.pid !== old) {\n", "    if (false) {\n"))
        # What the user must still do reaches them in that refusal, since the verb's closing line is never printed.
        td = token()
        INGEST3.accepted.add(td)
        fd = write_token_file(A.root / "carry" / "late-add", td, INGEST3.url, "seat-a")
        A.wait_flusher()
        r = A.node("add-site", "--token-file", str(fd), "--ca-file", str(INGEST3.crt), "--site-name", "site-c", install=late / "install.js")
        check("R-all-18", "add-site whose restart times out: exit 1, the site in the config, and the refusal ends with the check still to run",
              r.returncode == 1 and [s["name"] for s in A.config()["sites"]] == ["default", "site-b", "site-c"]
              and f"{SAVED}. Once the restart succeeds, run install.js to check that site site-c accepts a batch\n" in r.stderr, tail(r))
        te = token()
        INGEST3.accepted.add(te)
        fe = write_token_file(A.root / "carry" / "late-rotate", te, INGEST3.url, "seat-a")
        A.wait_flusher()
        r = A.node("--token-file", str(fe), install=late / "install.js")
        check("R-all-9", "a rotation whose restart times out: exit 1, the new token in the config, and the refusal ends with the revoke still to do",
              r.returncode == 1 and A.config()["sites"][2]["token"] == te
              and f"{SAVED}. Once the restart succeeds, revoke the old token's prefix on site site-c's Agent tokens page\n" in r.stderr, tail(r))
        A.wait_flusher()
        r = A.node("remove-site", "site-c", install=late / "install.js")
        check("R-all-18", "remove-site whose restart times out: exit 1, the site out of the config, and the refusal ends with the revoke still to do",
              r.returncode == 1 and [s["name"] for s in A.config()["sites"]] == ["default", "site-b"]
              and f"{SAVED}. Once the restart succeeds, revoke the prefix of site site-c's token on that site's Agent tokens page\n" in r.stderr, tail(r))
        # A flusher that never exits, told at once: the refusal names the command that tries the stop again, and that command works.
        stuck = planted_copy("stuck-flusher", ("install/supervisor.js", "  const bound = stopBoundMs(T);\n", "  const bound = -1;\n"),
                             ("install/supervisor.js", "  while (alive(pid)) {\n", "  while (true) {\n"))
        A.wait_flusher()
        r = A.node("restart", install=stuck / "install.js")
        check("R-all-18", "a flusher that outlives the stop's bound: exit 1, and the refusal names `install.js restart`, then what is saved",
              r.returncode == 1 and f"NOT STOPPED: run install.js restart to try again. {SAVED}\n" in r.stderr, tail(r))
        r = A.node("restart")
        check("R-all-18", "  … and that command restarts it", r.returncode == 0 and "PASS: the lock holder runs the artifact" in r.stdout, tail(r))
        # A flusher that is killed leaves its lock, which turns new starts away while it is fresh: the restart removes it, and
        # so does the start Windows makes, run here on every OS as the supervisor step.
        direct = planted_copy("direct-start", ("install/supervisor.js", "  const cc = resolver(ctx, true);\n  if (T.platform === 'linux') {", "  const cc = resolver(ctx, true);\n  startFlusherWin32(ctx);\n  return;\n  if (T.platform === 'linux') {"))
        for verb, what, install in (("restart", "a restart", None), ("supervisor", "Windows' start", direct / "install.js")):
            killed = A.wait_flusher()
            os.kill(killed, getattr(signal, "SIGKILL", signal.SIGTERM))
            t0 = time.time()
            while pid_alive(killed) and time.time() - t0 < 10:
                time.sleep(0.1)
            r = A.node(verb, install=install)
            check("R-all-18", f"{what} right after a flusher was killed: its lock is removed and a new flusher takes over",
                  r.returncode == 0 and f"removed flusher.lock naming pid {killed}" in r.stdout and A.lock_pid() not in (None, killed), tail(r))
        # The same stop inside a plain run, which owes its later steps too: at the restart onto a new artifact, and on
        # Linux at a rewritten crontab.
        A.wait_flusher()
        (stuck / "fleet-reporter.js").write_text((CO / "fleet-reporter.js").read_text(encoding="utf-8") + "// another build\n", encoding="utf-8")
        r = A.node(install=stuck / "install.js")
        check("R-all-18", "a plain run whose restart's stop fails: the refusal names `restart`, then the run that finishes the install",
              r.returncode == 1 and f"NOT STOPPED: run install.js restart to try again. {SAVED}. Once the restart succeeds, run install.js again to finish the install\n" in r.stderr, tail(r))
        A.node("restart")
        r = A.node()
        check("R-all-18", "  … and those two finish it", r.returncode == 0 and "INSTALLED:" in r.stdout, tail(r))
        if IS_LIN:
            A.wait_flusher()
            (stuck / "fleet-reporter.js").write_bytes((CO / "fleet-reporter.js").read_bytes())
            (A.stub / "installed").write_text(A.crontab().replace("* * * * * ", "*/2 * * * * "))
            r = A.node(install=stuck / "install.js")
            check("R-all-18", "a plain run whose stop fails at the supervisor step: the refusal names `restart`, then the run that finishes the install",
                  r.returncode == 1 and "crontab: installed" in r.stdout
                  and "NOT STOPPED: run install.js restart to try again. Once the restart succeeds, run install.js again to finish the install\n" in r.stderr, tail(r))
            r, done = A.node("restart"), A.node()
            check("R-all-18", "  … and those two finish it", r.returncode == 0 and done.returncode == 0 and "crontab already current" in done.stdout, tail(done))
        A.wait_flusher()
        # set-descriptors
        before = Path(A.T["config"]).read_bytes()
        r = A.node("set-descriptors", "most")
        check("R-all-18", "set-descriptors outside the three: refused, config byte-equal", r.returncode == 1 and Path(A.T["config"]).read_bytes() == before, tail(r))
        old = A.wait_flusher()
        r = A.node("set-descriptors", "paths")
        new = A.wait_flusher()
        check("R-all-18", "set-descriptors paths: the one key rewritten, mode kept, the flusher restarted",
              r.returncode == 0 and A.config()["descriptors"] == "paths" and "PASS: the lock holder runs the artifact" in r.stdout
              and None not in (old, new) and new != old and not pid_alive(old)
              and (IS_WIN or oct(Path(A.T["config"]).stat().st_mode & 0o777) == "0o600"), tail(r))
        r = A.node("set-descriptors", "none", install=late / "install.js")
        check("R-all-18", "set-descriptors whose restart times out: exit 1, the new value in the config, and the message says it is saved",
              r.returncode == 1 and A.config()["descriptors"] == "none" and "no flusher on the installed build holds the lock 0 s after the stop" in r.stderr
              and SAVED + "\n" in r.stderr and "the hooks and the flusher use it from now on" not in r.stdout, tail(r))
        A.wait_flusher()
        A.node("set-descriptors", "full")
        # statusline
        if IS_WIN:
            r = A.node("statusline")
            check("R-all-18", "statusline on win32: refused, naming the unmeasured wrap", r.returncode == 1 and "nothing measured it" in r.stderr, tail(r))
        else:
            s0 = A.settings()
            s0["statusLine"]["command"] = "someone-elses-line"
            Path(A.T["settings"]).write_text(json.dumps(s0, indent=2) + "\n")
            before = Path(A.T["settings"]).read_bytes()
            r = A.node("statusline")
            check("R-all-18", "statusline when the live statusLine is neither the reporter nor the prior command: refused, nothing written",
                  r.returncode == 1 and "not the prior command" in r.stderr and Path(A.T["settings"]).read_bytes() == before, tail(r))
            s0["statusLine"]["command"] = "my-status-line"
            Path(A.T["settings"]).write_text(json.dumps(s0, indent=2) + "\n")
            r = A.node("statusline")
            check("R-all-18", "statusline: the wrap applied, the config's wrapped_statusline is the prior command",
                  r.returncode == 0 and A.settings()["statusLine"]["command"] == f"node {A.T['js']} statusline" and A.config()["wrapped_statusline"] == "my-status-line", tail(r))
            N = Seat("no-statusline", coord=False)
            N.node("artifact")
            node_eval("const m=require(process.argv[1]); m.writeConfig({config:process.argv[2], token:'mzn_'+'n'.repeat(43), install:'inst-n', seat:'seat-n', url:'https://n.test/api/ingest/events', spool:process.argv[3]});",
                      N.T["config"], N.T["spool"])
            Path(N.T["settings"]).write_text('{"permissions": {"allow": []}}\n')
            r = N.node("statusline")
            check("R-all-18", "statusline on a seat that has no statusLine at all: the wrap applied, nothing else changed, "
                  "wrapped_statusline null", r.returncode == 0 and N.settings() == {"permissions": {"allow": []}, "statusLine": {"type": "command", "command": f"node {N.T['js']} statusline"}}
                  and N.config()["wrapped_statusline"] is None, tail(r))
        A.wait_flusher()

    # ── R-all-29: the health check on a seat whose only route to its site is a proxy ──────────────────
    if A and want("R-all-29"):
        print("== R-all-29: health on a proxied site ==")
        cfg_file, js_file = Path(A.T["config"]), Path(A.T["js"])
        cfg_before, js_before, js_stat = cfg_file.read_bytes(), js_file.read_bytes(), js_file.stat()
        cfg = A.config()
        site = cfg["sites"][0]
        proxy = ConnectProxy(INGEST.port)
        site["ingest_url"] = "https://127.0.0.1:9/api/ingest/events"        # nothing listens there: the proxy is the only route
        cfg_file.write_text(json.dumps(cfg))
        h = A.node("health")
        check("R-all-29", "precondition: with no proxy_url the site is out of reach, NOT MEASURED naming the error, rc 2",
              h.returncode == 2 and f"{site['name']}: no answer (ECONNREFUSED): NOT MEASURED" in h.stdout, tail(h))
        site["proxy_url"] = proxy.url
        cfg_file.write_text(json.dumps(cfg))
        h = A.node("health")
        good = f"{site['name']}: installed {VERSION}, server current {VERSION}: current"
        check("R-all-29", "with proxy_url set, health reads the server's current version through the proxy, rc 0",
              h.returncode == 0 and good in h.stdout and proxy.connects == ["CONNECT 127.0.0.1:9 HTTP/1.1"], f"{proxy.connects} {tail(h)}")
        anchor = "  const { http_status: status, body, error } = await refreshHealth(s);\n"
        red = planted_copy("health-skips-proxy", ("install/checks.js", anchor, "  if (s.proxy_url !== null) return unmeasured('proxied: NOT MEASURED');\n" + anchor))
        h = A.node("health", install=red / "install.js")
        check("R-all-29", "RED: a check that skips a proxied site reads NOT MEASURED, rc 2", h.returncode == 2 and good not in h.stdout, tail(h))
        r0 = A.node("restart")
        r = A.node()
        check("R-all-29", "the whole run on the proxied seat ends ALREADY CURRENT, exit 0, every check rc=0", r0.returncode == 0 and r.returncode == 0
              and "selftest rc=0 · health rc=0 · arrival rc=0" in r.stdout and "ALREADY CURRENT" in r.stdout, tail(r0) + tail(r))
        js_file.write_bytes(js_before + b"\ndelete module.exports.refreshHealth;\n")
        h = A.node("health")
        js_file.write_bytes(js_before)
        os.utime(js_file, ns=(js_stat.st_atime_ns, js_stat.st_mtime_ns))    # the holder check dates the artifact by it
        check("R-all-29", "an installed reporter without the probe's export: NOT MEASURED naming it, rc 2, no crash",
              h.returncode == 2 and f"the installed reporter {VERSION} does not export the probe" in h.stdout and "health rc=2" in h.stdout, tail(h))
        site["proxy_url"] = "http://127.0.0.1:9"
        cfg_file.write_text(json.dumps(cfg))
        h = A.node("health")
        check("R-all-29", "a proxy that refuses the connection: NOT MEASURED naming the proxy, rc 2", h.returncode == 2
              and f"{site['name']}: no answer (proxy: " in h.stdout, tail(h))
        cfg_file.write_bytes(cfg_before)
        A.node("restart")
        A.wait_flusher()

    # ── R-all-17: the checkout's reporter validates the write ─────────────────────────────────────────
    if A and want("R-all-17"):
        print("== R-all-17: a config the checkout's reporter refuses is never written ==")
        d = planted_copy("r17", ("fleet-reporter.js", "  if (typeof c.enabled !== 'boolean') errors.push('enabled must be a boolean');",
                                 "  if (typeof c.enabled !== 'boolean') errors.push('enabled must be a boolean');\n  if (c.descriptors === 'none') errors.push('planted: this checkout refuses descriptors none');"))
        before = Path(A.T["config"]).read_bytes()
        r = A.node("set-descriptors", "none", install=d / "install.js")
        check("R-all-17", "the checkout's loadConfig refuses a value the installed artifact accepts: the write is refused, the config byte-equal",
              r.returncode == 1 and "planted: this checkout refuses" in r.stderr and Path(A.T["config"]).read_bytes() == before, tail(r))
        r = A.node("set-descriptors", "none")
        check("R-all-17", "  … and the real checkout writes it", r.returncode == 0 and A.config()["descriptors"] == "none", tail(r))
        A.node("set-descriptors", "full")

    # ── R-all-16: the atomic write ────────────────────────────────────────────────────────────────────
    if want("R-all-16"):
        print("== R-all-16: the atomic write ==")
        d = TMP / "atomic"
        d.mkdir()
        tgt = d / "target.json"
        tgt.write_text('{"a": 1}\n')
        r = node_eval("const m=require(process.argv[1]); const fs=require('fs'); const real=fs.renameSync; fs.renameSync=()=>{const e=new Error('planted'); e.code='EIO'; throw e;};"
                      " const ok=m.atomicWrite(process.argv[2], 'changed'); fs.renameSync=real; console.log(JSON.stringify({ok, left: fs.readdirSync(require('path').dirname(process.argv[2]))}));", str(tgt))
        res = json.loads(r.stdout or "{}")
        check("R-all-16", "a write whose rename fails returns false, the target untouched and no temp file left",
              res.get("ok") is False and tgt.read_text() == '{"a": 1}\n' and res.get("left") == ["target.json"], r.stdout + r.stderr)
        r = node_eval("const m=require(process.argv[1]); const fs=require('fs'); const real=fs.renameSync; let n=0; fs.renameSync=(a,b)=>{ if (n++===0) { const e=new Error('planted'); e.code='EBUSY'; throw e; } return real(a,b); };"
                      " console.log(JSON.stringify({ok: m.atomicWrite(process.argv[2], 'retried'), n}));", str(tgt))
        res = json.loads(r.stdout or "{}")
        if IS_WIN:
            check("R-all-16", "on win32 a planted EBUSY on the first rename is retried and succeeds", res == {"ok": True, "n": 2} and tgt.read_text() == "retried", r.stdout + r.stderr)
        else:
            check("R-all-16", "off win32 an EBUSY is not retried: the write returns false and the target is untouched",
                  res == {"ok": False, "n": 1} and tgt.read_text() == '{"a": 1}\n', r.stdout + r.stderr)
        if not IS_WIN:
            S = Seat("symlink", coord=False)
            real = S.root / "dotfiles" / "settings.json"
            real.parent.mkdir()
            real.write_text("{}\n")
            os.chmod(real, 0o640)
            Path(S.T["settings"]).symlink_to(real)
            S.node("artifact")
            r = S.node("hooks")
            check("R-all-16", "a settings.json that is a symlink keeps being one, its target gets the bytes, and its 0640 mode survives",
                  r.returncode == 0 and Path(S.T["settings"]).is_symlink() and "hooks" in json.loads(real.read_text())
                  and oct(real.stat().st_mode & 0o777) == "0o640", tail(r))

    # ── R-all-21: the render has no side effects ──────────────────────────────────────────────────────
    if IS_LIN and want("R-all-21", "R-all-20"):
        print("== R-all-21: --render-shipping spawns nothing and writes nothing ==")
        rh, empty = TMP / "render-home", TMP / "render-path"
        rh.mkdir()
        empty.mkdir()
        inp = json.dumps({"home": "/home/agent", "win32_home": "C:\\Users\\agent", "node": "/usr/bin/node", "coord_config": "/c.json",
                          "fixtures": ["Stop"], "fixture_shapes": {"Stop": []}})

        def render(js: Path) -> tuple:
            log = TMP / f"strace-render-{js.parent.name}.log"
            r = subprocess.run([shutil.which("strace"), "-f", "-qq", "-e", "trace=execve,openat,creat,mkdir,unlink,rename", "-o", str(log),
                                NODE, str(js), "--render-shipping"], input=inp, capture_output=True, text=True, env={"HOME": str(rh), "PATH": str(empty)})
            t = log.read_text()
            execs = [ln for ln in t.splitlines() if "execve(" in ln]
            writes = [ln for ln in t.splitlines() if re.search(r"openat\(.*O_(WRONLY|RDWR|CREAT)", ln) and "/dev/" not in ln]
            return r, execs, writes
        r, execs, writes = render(INSTALL)
        check("R-all-21", "under strace, with a temporary HOME and a PATH holding no crontab: one exec (node itself), no file opened "
              "for writing, the HOME untouched", r.returncode == 0 and len(execs) == 1 and writes == [] and list(rh.iterdir()) == [],
              f"{execs}\n{writes}\n{tail(r)}")
        d = planted_copy("r21", ("install/platform.js", "  const out = {};\n  for (const platform of ['linux', 'darwin', 'win32']) {",
                                 "  const out = {};\n  require('child_process').spawnSync('crontab', ['-l']);\n  for (const platform of ['linux', 'darwin', 'win32']) {"))
        r2, execs2, _ = render(d / "install.js")
        check("R-all-21", "RED: a render planted to spawn crontab is caught by the empty PATH and the trace (an exec attempted)",
              len(execs2) > 1 and any("crontab" in e for e in execs2), str(execs2))
        r = subprocess.run([NODE, str(INSTALL), "--render-shipping", "--uninstall"], input=inp, capture_output=True, text=True, env={"HOME": str(rh), "PATH": str(empty)})
        check("R-all-21", "--render-shipping with any other flag: refused, nothing run", r.returncode == 1 and "takes no other argument" in r.stderr and list(rh.iterdir()) == [], tail(r))
        r = subprocess.run([NODE, str(INSTALL), "--render-shipping"], input=json.dumps({**json.loads(inp), "a_key_from_the_future": 1}), capture_output=True, text=True, env={"HOME": str(rh), "PATH": str(empty)})
        r0 = subprocess.run([NODE, str(INSTALL), "--render-shipping"], input=inp, capture_output=True, text=True, env={"HOME": str(rh), "PATH": str(empty)})
        check("R-all-20", "a render input carrying an unknown key renders unchanged", r.returncode == 0 and r.stdout == r0.stdout, tail(r))

    # ── R-all-22: issue-file ──────────────────────────────────────────────────────────────────────────
    if want("R-all-22"):
        print("== R-all-22: issue-file ==")
        S = Seat("issue", coord=False)
        tk = token()
        issue = f" seat inst-a / seat-a (seat_ref 1)\n prefix {tk[:12]}\n note {token()}\n\n  token       {tk}\n"
        out_f = S.root / "issued"
        r = S.node("issue-file", "--out", str(out_f), stdin=issue)
        check("R-all-22", "a piped issue output with one token line: the file written 0600 holding the token alone, the other "
              "lines echoed with every token-shaped substring <redacted>, the prefix printed, no token printed",
              r.returncode == 0 and out_f.exists() and out_f.read_text() == tk + "\n" and (IS_WIN or oct(out_f.stat().st_mode & 0o777) == "0o600")
              and "note <redacted>" in r.stdout and f"prefix {tk[:12]}" in r.stdout and not any(t in r.stdout + r.stderr for t in SECRETS), tail(r))
        for label, text in {"zero token lines": " prefix x\n", "two token lines": f"  token {tk}\n  token {tk}\n"}.items():
            o = S.root / f"issued-{label.split()[0]}"
            r = S.node("issue-file", "--out", str(o), stdin=text)
            check("R-all-22", f"{label}: refused, nothing written", r.returncode == 1 and not o.exists() and tk not in r.stdout + r.stderr, tail(r))
        r = S.node("issue-file", "--out", str(out_f), stdin=issue)
        check("R-all-22", "an --out that exists: refused, the file untouched", r.returncode == 1 and out_f.read_text() == tk + "\n", tail(r))
        if IS_WIN:
            r = S.node("issue-file", "--out", str(S.root / "p"), "--prompt")
            check("R-all-22", "--prompt on win32: refused by name", r.returncode == 1 and "Windows does not have" in r.stderr, tail(r))
            not_measured("R-all-22 (terminal stdin)", "a terminal stdin under mintty can read as a pipe; the POSIX refusal is measured on Linux and macOS")
        else:
            import pty
            import termios

            def at_pty(args: list, answer: "bytes | None", plant_sigint: bool = False) -> tuple:
                pid, fd = pty.fork()
                if pid == 0:
                    os.execve(NODE, [NODE, *args], S.env)
                out, echo_at_read, sent = b"", None, False
                t0 = time.time()
                while time.time() - t0 < 30:
                    try:
                        import select
                        rd, _, _ = select.select([fd], [], [], 5)
                        if not rd:
                            if not sent:
                                break
                            continue
                        chunk = os.read(fd, 4096)
                    except OSError:
                        break
                    if not chunk:
                        break
                    out += chunk
                    if not sent and b"Paste the token" in out:
                        t1 = time.time()
                        while termios.tcgetattr(fd)[3] & termios.ECHO and time.time() - t1 < 5:
                            time.sleep(0.01)
                        echo_at_read = not termios.tcgetattr(fd)[3] & termios.ECHO
                        if plant_sigint:
                            os.write(fd, b"mzn_par")
                            time.sleep(0.3)
                            os.kill(pid, signal.SIGINT)
                        elif answer is not None:
                            os.write(fd, answer)
                        sent = True
                _, st = os.waitpid(pid, 0)
                echo_after = bool(termios.tcgetattr(fd)[3] & termios.ECHO)
                os.close(fd)
                OUTPUTS.append(out.decode("utf-8", "replace"))
                return os.waitstatus_to_exitcode(st), out, echo_at_read, echo_after

            tp = token()
            pf = S.root / "prompted"
            rc, out, e_read, e_after = at_pty([str(S.install), "issue-file", "--out", str(pf), "--prompt"], (tp + "\r").encode())
            check("R-all-22", "--prompt at a pseudo-terminal: the token read with echo off, written, never shown, the terminal mode restored",
                  rc == 0 and pf.exists() and pf.read_text() == tp + "\n" and e_read is True and e_after is True and tp.encode() not in out, out.decode(errors="replace")[-800:])
            rc, out, e_read, e_after = at_pty([str(S.install), "issue-file", "--out", str(S.root / "p-sig"), "--prompt"], None, plant_sigint=True)
            check("R-all-22", "  … after SIGINT mid-read: nothing written, the terminal mode restored", rc != 0 and not (S.root / "p-sig").exists() and e_after is True, f"rc={rc} {out[-400:]!r}")
            d = planted_copy("r22", ("install/token-file.js", "          if (ch === '\\u007f' || ch === '\\b') buf = buf.slice(0, -1); else buf += ch;",
                                     "          if (buf.length > 5) throw new Error('planted failure mid-read');\n          if (ch === '\\u007f' || ch === '\\b') buf = buf.slice(0, -1); else buf += ch;"))
            rc, out, e_read, e_after = at_pty([str(d / "install.js"), "issue-file", "--out", str(S.root / "p-fail"), "--prompt"], (token() + "\r").encode())
            check("R-all-22", "  … after a planted failure mid-read: nothing written, the terminal mode restored",
                  rc != 0 and not (S.root / "p-fail").exists() and e_after is True and b"planted failure" in out, out.decode(errors="replace")[-600:])
            # stdin a terminal, no --prompt: refused (POSIX)
            rc, out, _, _ = at_pty([str(S.install), "issue-file", "--out", str(S.root / "p-tty")], None)
            check("R-all-22", "a stdin that is a terminal, without --prompt: refused (POSIX)", rc == 1 and b"pipe the issue command in" in out and not (S.root / "p-tty").exists(), out.decode(errors="replace")[-400:])

    # ── Windows ───────────────────────────────────────────────────────────────────────────────────────
    if IS_WIN and A and want("R-win-1"):
        print("== R-win-1: with the start disabled, NO FLUSHER, and arrival is never reached ==")
        W = Seat("seat-w-nostart")
        tw = token()
        INGEST.accepted.add(tw)
        d = planted_copy("rw1", ("install/supervisor.js", "  const child = reporter().spawnFlusher(T.js, env);\n",
                                         "  const child = reporter().spawnFlusher(T.js, env);\n  child.kill();\n"))
        cp_ = run_to_files([NODE, str(d / "install.js"), "--token-file", str(write_token_file(W.root / "t", tw, INGEST.url, "seat-w")), "--ca-file", str(INGEST.crt)],
                           W.env, W.root, timeout=600)
        check("R-win-1", "the supervisor step with its start disabled ends NO FLUSHER exit 1, and the arrival step never runs",
              cp_.returncode == 1 and "NO FLUSHER" in cp_.stderr and "step `arrival`" not in cp_.stdout, tail(cp_))
    if IS_WIN and A and want("R-win-3", "R-all-7"):
        print("== R-win-3 / R-all-7: card#12335's hand-run layout upgrades with settings.json byte-equal ==")
        s = A.settings()
        js = A.T["js"]
        fwd = js.replace("\\", "/")
        for h in list(s["hooks"]):
            for e in s["hooks"][h]:
                for x in e["hooks"]:
                    if x["command"].startswith("node ") and "fleet-reporter.js" in x["command"]:
                        x["command"] = f'node "{fwd}" hook {h}'
        Path(A.T["settings"]).write_text(json.dumps(s, indent=4) + "\n")      # hand-formatted: a rewrite would show
        before = Path(A.T["settings"]).read_bytes()
        Path(js).write_text(Path(js).read_text() + "\n// the hand-run build\n")
        time.sleep(1.1)
        r = A.node()
        check("R-win-3", "an upgrade over the documented quoted forward-slash form leaves settings.json BYTE-EQUAL (no second entry per hook)",
              r.returncode == 0 and Path(A.T["settings"]).read_bytes() == before and "already wired: nothing applied" in r.stdout, tail(r))
        check("R-all-7", "  … the artifact replaced, the ACLs re-checked, the flusher started, the holder PASS",
              Path(js).read_bytes() == (CO / "fleet-reporter.js").read_bytes() and "ACL owner-only" in r.stdout
              and "PASS: the lock holder runs the artifact" in r.stdout, tail(r))
        s = A.settings()
        s["hooks"]["Stop"].append({"matcher": "", "hooks": [{"type": "command", "command": f'node "{js}" hook Stop'}]})
        Path(A.T["settings"]).write_text(json.dumps(s, indent=4) + "\n")
        r = A.node("hooks")
        stops = [x["command"] for e in A.settings()["hooks"]["Stop"] for x in e["hooks"] if "fleet-reporter.js" in x["command"]]
        check("R-win-3", "a backslash-form entry planted beside them is recognised as the reporter's: collapsed, one entry per hook",
              r.returncode == 0 and stops == [f'node "{fwd}" hook Stop'], f"{stops}\n{tail(r)}")
    if IS_WIN and want("R-win-4"):
        S = Seat("roaming", coord=False)
        f = write_token_file(S.root / "t", token(), INGEST.url, "seat-r")
        r = S.node("--token-file", str(f), env={**S.env, "FLEET_REPORTER_INSTALL_ASSUME_ROAMING": "1"})
        check("R-win-4", "a roaming profile: refused by name before anything is written",
              r.returncode == 1 and "roaming profile" in r.stderr and not S.attempts() and not Path(S.T["configDir"]).exists() and f.exists(), tail(r))

    # ── macOS ─────────────────────────────────────────────────────────────────────────────────────────
    if IS_MAC and A and want("R-mac-1"):
        print("== R-mac-1: a loaded agent whose plist differs is booted out, rewritten, bootstrapped ==")
        lsl = A.home / ".claude" / "settings.local.json"
        moved = A.home / ".config" / "coord" / "moved.json"
        shutil.copy(A.home / ".config" / "coord" / "coordination.config.json", moved)
        lsl.write_text(json.dumps({"env": {"COORD_CONFIG": str(moved)}}))
        n = len((A.stub / "launchctl.log").read_text())
        r = A.node()
        new = (A.stub / "launchctl.log").read_text()[n:]
        import plistlib
        check("R-mac-1", "loaded, differing: bootout, write, bootstrap — the plist carries the new COORD_CONFIG",
              r.returncode in (0, 2) and "launchctl bootout" in new and "launchctl bootstrap" in new and new.index("bootout") < new.index("bootstrap")
              and plistlib.loads(Path(A.T["plist"]).read_bytes())["EnvironmentVariables"]["COORD_CONFIG"] == str(moved), new + tail(r))
        A.wait_flusher()
    if IS_MAC and A and want("R-mac-2", "R-mac-3"):
        print("== R-mac-2 / R-mac-3: ancestry by launchctl's pid, and flusher control on darwin ==")
        r = A.node("ancestry")
        check("R-mac-2", "launchctl reports the lock's pid: PASS", "PASS: launchctl reports pid" in r.stdout, tail(r))
        lock = Path(A.T["spool"]) / "flusher.lock"
        real_lock = lock.read_text()
        sleeper = subprocess.Popen(["sleep", "300"])
        try:
            # A holder of THIS artifact's flusher that launchd did not start (a hook's): its command line names the
            # artifact and `flusher`, so the stale-lock test passes it, and launchctl reports another pid.
            hooked = subprocess.Popen([NODE, "-e", "setTimeout(()=>{},300000)", A.T["js"], "flusher"])
            time.sleep(0.5)        # the lock's started_at is written after its holder began, as the flusher writes it
            lock.write_text(json.dumps({"pid": hooked.pid, "started_at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())}))
            r = A.node("ancestry")
            hooked.kill()
            check("R-mac-2", "a planted lock pid launchctl does not report: UNVERIFIED, never FAIL (ancestry is informational)",
                  "UNVERIFIED: launchctl reports" in r.stdout and not any(l.strip().startswith("FAIL") for l in r.stdout.splitlines()), tail(r))
            lock.write_text(json.dumps({"pid": sleeper.pid, "started_at": "2026-10-29T00:00:00.000Z"}))
            # The one stale-lock test (`lockHolder`), read through the read-only holder step: a pid that does not
            # run this artifact's flusher names no flusher, and is never signalled (the stop is R-all-10's RED).
            r = A.node("holder")
            check("R-mac-3", "a lock naming a reused pid (a process not running the artifact): no live flusher, stale, nothing "
                  "signalled", r.returncode == 0 and "the lock is stale" in r.stdout and "reused pid" in r.stdout and sleeper.poll() is None, tail(r))
            stand = subprocess.Popen([NODE, "-e", "setTimeout(()=>{},300000)", "/elsewhere/fleet-reporter.js", "flusher"])
            lock.write_text(json.dumps({"pid": stand.pid, "started_at": "2026-10-29T00:00:00.000Z"}))
            r = A.node("holder")
            check("R-mac-3", "a stand-in `node … flusher` not running this artifact: not a flusher of it, nothing signalled",
                  r.returncode == 0 and "the lock is stale" in r.stdout and stand.poll() is None, tail(r))
            stand.kill()
        finally:
            sleeper.kill()
            lock.write_text(real_lock)
        held = json.loads(real_lock)
        os.utime(A.T["js"], (time.time() + 3600, time.time() + 3600))
        r = A.node("holder")
        check("R-mac-3", "a holder started before the artifact: FAIL, it runs the previous build", r.returncode == 1 and "it runs the previous build" in r.stdout, tail(r))
        os.utime(A.T["js"], None)
    if IS_MAC and want("R-mac-4"):
        S = Seat("nogui", coord=False)
        (S.stub / "no-gui").write_text("")
        f = write_token_file(S.root / "t", token(), INGEST.url, "seat-g")
        r = S.node("--token-file", str(f))
        check("R-mac-4", "no gui/<uid> domain: refused by name before anything is written",
              r.returncode == 1 and "no gui launchd domain" in r.stderr and not S.attempts() and not Path(S.T["configDir"]).exists() and f.exists(), tail(r))

    # ── refusals that come before anything is written, and settings that are not an object ─────────────
    if want("R-all-8", "R-all-2"):
        print("== a settings.json that is not a JSON object; a home or a COORD_CONFIG the install cannot carry ==")
        S = Seat("bad-settings", coord=False)
        S.node("artifact")
        for body in ("[]\n", "null\n", '"x"\n'):
            Path(S.T["settings"]).write_text(body)
            r = S.node("hooks")
            check("R-all-8", f"a settings.json holding {body.strip()} is refused by name, nothing written, no TypeError",
                  r.returncode == 1 and "is not a JSON object" in r.stderr and "TypeError" not in r.stderr
                  and Path(S.T["settings"]).read_text() == body, tail(r))
        if not IS_WIN:
            H = Seat("space-home", home_name="a home", coord=False)
            f = write_token_file(H.root / "t", token(), INGEST.url, "seat-h")
            r = H.node("--token-file", str(f))
            check("R-all-2", "a POSIX home holding whitespace is refused at prereqs, before anything is written",
                  r.returncode == 1 and "holds whitespace or a quote" in r.stderr and not H.attempts()
                  and not Path(H.T["configDir"]).exists() and f.exists(), tail(r))
        if IS_LIN:
            C = Seat("odd-coord", coord=False)
            (C.home / ".claude" / "settings.local.json").write_text(json.dumps({"env": {"COORD_CONFIG": "/tmp/$(id)/c.json"}}))
            f = write_token_file(C.root / "t", token(), INGEST.url, "seat-c")
            r = C.node("--token-file", str(f))
            check("R-all-2", "a COORD_CONFIG the crontab line cannot carry is refused BY NAME at prereqs, before anything is written",
                  r.returncode == 1 and "COORD_CONFIG" in r.stderr and "cannot carry" in r.stderr and not C.attempts() and f.exists(), tail(r))
        if IS_WIN:
            J = Seat("junction", coord=False)
            target = J.root / "elsewhere"
            target.mkdir()
            subprocess.run(["cmd", "/c", "mklink", "/J", J.T["configDir"], str(target)], capture_output=True)
            before = subprocess.run(["icacls", str(target)], capture_output=True, text=True).stdout
            f = write_token_file(J.root / "t", token(), INGEST.url, "seat-j")
            r = J.node("--token-file", str(f))
            check("R-win-1", "a config directory that is a junction is refused before icacls runs, and its target's ACL is unchanged",
                  Path(J.T["configDir"]).exists() and r.returncode == 1 and "never re-ACL'd" in r.stderr
                  and subprocess.run(["icacls", str(target)], capture_output=True, text=True).stdout == before, tail(r))

    # ── R-all-10: a stale lock whose pid was reused never blocks an uninstall ───────────────────────────
    if want("R-all-10"):
        print("== R-all-10: a stale flusher.lock naming a live process that is not the flusher ==")
        # The flusher died (a reboot; Windows has no supervisor) and its lock outlived it, older than
        # K.LOCK_STALE_MS, its pid now another live process's. That lock names no flusher: the uninstall signals
        # nothing, and finishes.
        S = Seat("stale-lock", coord=False)
        S.node("artifact")
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(300)"])
        try:
            spool = Path(S.T["spool"])
            spool.mkdir(parents=True, exist_ok=True)
            lock = spool / "flusher.lock"
            lock.write_text(json.dumps({"pid": sleeper.pid, "started_at": "2026-01-01T00:00:00.000Z"}))
            os.utime(lock, (time.time() - 600, time.time() - 600))
            r = S.node("--uninstall")
            check("R-all-10", "--uninstall over a stale lock whose pid now runs something else: it signals nothing, says there "
                  "is no flusher to stop, removes the spool and the artifact, and exits 0",
                  r.returncode == 0 and "no flusher to stop" in r.stdout and sleeper.poll() is None
                  and not spool.exists() and not Path(S.T["artifactDir"]).exists(), tail(r))
        finally:
            sleeper.kill()
            sleeper.wait()

    # ── R-all-10: a live flusher is recognised however its path is spelled; an unreadable lock refuses ──
    if want("R-all-10"):
        print("== R-all-10: a live holder reached through a symlinked or junctioned home; a lock with no usable started_at ==")
        # (a) The home is a LINK. T.js keeps the link's spelling, while a hook-respawned flusher runs
        # `spawn(process.execPath, [__filename, 'flusher'])` and node's __filename is the REALPATH. A process shaped
        # like that flusher, started BEFORE the lock's started_at, must be stopped by the uninstall — never read as a
        # stale lock (review round 2, NEW-1).
        L = Seat("linked-home", coord=False)
        real_home = L.root / "real-home"
        shutil.move(str(L.home), str(real_home))
        linked = True
        try:
            if IS_WIN:
                linked = subprocess.run(["cmd", "/c", "mklink", "/J", str(L.home), str(real_home)], capture_output=True).returncode == 0
            else:
                os.symlink(real_home, L.home)
        except OSError:
            linked = False
        if not linked:
            not_measured("R-all-10 (a linked home)", "this runner could not make the home a link")
        else:
            L.node("artifact")
            real_js = os.path.realpath(L.T["js"])
            # Spawned as a hook spawns the flusher: detached, by a node parent that then exits, so it is reparented
            # and reaped by the system (a direct child of this suite would linger as a zombie once signalled, which
            # macOS, with no /proc, still reports alive).
            sp = subprocess.run([NODE, "-e", "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300000)', "
                                 "process.argv[1], 'flusher'], { detached: true, stdio: 'ignore', windowsHide: true }); c.unref(); console.log(c.pid)", real_js],
                                capture_output=True, text=True, timeout=60)
            decoy = int(sp.stdout.strip())
            STARTED.add(decoy)
            time.sleep(0.5)
            spool = Path(L.T["spool"])
            spool.mkdir(parents=True, exist_ok=True)
            started = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time()))
            (spool / "flusher.lock").write_text(json.dumps({"pid": decoy, "started_at": started}))
            r = L.node("--uninstall", timeout=600)
            t0 = time.time()
            while pid_alive(decoy) and time.time() - t0 < 30:
                time.sleep(0.5)
            stopped = not pid_alive(decoy)
            if not stopped:
                try:
                    os.kill(decoy, signal.SIGTERM)
                except OSError:
                    pass
            check("R-all-10", "a live flusher reached through a linked home (its command line the realpath, the lock's own "
                  "started_at after its start) is STOPPED by the uninstall, never read as a stale lock",
                  real_js != L.T["js"] and stopped and "no flusher to stop" not in r.stdout and f"flusher pid {decoy} exited" in r.stdout, tail(r))
        # (d) Linux: the step-immune identity. A lock carrying `start_ticks` (field 22 of /proc/<pid>/stat, written by
        # the flusher itself) names a live flusher exactly when the pid's own field 22 equals it — however far the wall
        # clock has stepped. A started_at far in the past with matching ticks simulates a forward clock step: LIVE, and
        # stopped. Matching time but different ticks is another process: STALE, nothing signalled (review round 3).
        if IS_LIN:
            def ticks_of(pid: int) -> int:
                st = Path(f"/proc/{pid}/stat").read_text()
                return int(st[st.rindex(")") + 2:].split(" ")[19])

            def detached_decoy(js: str) -> int:
                sp = subprocess.run([NODE, "-e", "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300000)', "
                                     "process.argv[1], 'flusher'], { detached: true, stdio: 'ignore' }); c.unref(); console.log(c.pid)", js],
                                    capture_output=True, text=True, timeout=60)
                pid = int(sp.stdout.strip())
                STARTED.add(pid)
                return pid

            for label, stepped in (("the wall clock stepped forward since it started", True), ("a foreign pid whose ticks differ", False)):
                K = Seat("ticks-" + ("step" if stepped else "foreign"), coord=False)
                K.node("artifact")
                proc = detached_decoy(K.T["js"])
                time.sleep(0.5)
                spool = Path(K.T["spool"])
                spool.mkdir(parents=True, exist_ok=True)
                body = ({"pid": proc, "started_at": "2001-01-01T00:00:00.000Z", "start_ticks": ticks_of(proc)} if stepped
                        else {"pid": proc, "started_at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()), "start_ticks": ticks_of(proc) + 1})
                (spool / "flusher.lock").write_text(json.dumps(body))
                r = K.node("--uninstall", timeout=600)
                t0 = time.time()
                while stepped and pid_alive(proc) and time.time() - t0 < 30:
                    time.sleep(0.5)
                gone = not pid_alive(proc)
                if not gone:
                    try:
                        os.kill(proc, signal.SIGTERM)
                    except OSError:
                        pass
                if stepped:
                    check("R-all-10", f"Linux, start_ticks matching and {label}: the flusher is LIVE and the uninstall stops it",
                          r.returncode == 0 and gone and f"flusher pid {proc} exited" in r.stdout, tail(r))
                else:
                    check("R-all-10", f"Linux, {label} (its time within the slack): STALE, nothing signalled",
                          r.returncode == 0 and not gone and "no flusher to stop" in r.stdout, tail(r))
            # The parser splits after the LAST `)`: a process whose comm holds `) (` and spaces still reads right.
            # It says when its title is set, and the read waits for that line: a fixed half-second read `node` on a
            # loaded machine (card#12631).
            odd = subprocess.Popen([NODE, "-e", "process.title = 'x) y (z'; console.log('titled'); setTimeout(() => {}, 30000)"],
                                   stdout=subprocess.PIPE, text=True)
            odd.stdout.readline()
            comm = Path(f"/proc/{odd.pid}/comm").read_text().strip()
            r = subprocess.run([NODE, "-e", "console.log(require(process.argv[1]).procStartTicks(Number(process.argv[2])))",
                                str(CO / "fleet-reporter.js"), str(odd.pid)], capture_output=True, text=True)
            check("R-all-10", "Linux: field 22 is read after the LAST `)`, so a comm holding `) (` and spaces parses",
                  ")" in comm and r.stdout.strip() == str(ticks_of(odd.pid)), f"comm {comm!r}: {r.stdout} {r.stderr}")
            odd.kill()
            odd.wait()
            # The flusher writes the key itself: a real flusher's lock carries its own ticks.
            F = Seat("ticks-real", coord=False)
            F.node("artifact")
            FL = Path(F.T["spool"])
            (F.home / ".config" / "fleet-reporter").mkdir(parents=True)
            node_eval("const m=require(process.argv[1]); m.writeConfig({config:process.argv[2], token:'mzn_'+'r'.repeat(43), install:'inst-r', seat:'seat-r', url:'https://127.0.0.1:9/api/ingest/events', spool:process.argv[3]});",
                      F.T["config"], str(FL))
            fp = subprocess.Popen([NODE, F.T["js"], "flusher"], env=F.env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL, start_new_session=True)
            STARTED.add(fp.pid)
            t0 = time.time()
            while not (FL / "flusher.lock").exists() and time.time() - t0 < 30:
                time.sleep(0.2)
            lk = json.loads((FL / "flusher.lock").read_text()) if (FL / "flusher.lock").exists() else {}
            check("R-all-10", "Linux: the flusher writes its own start_ticks into flusher.lock, equal to its /proc field 22",
                  lk.get("pid") == fp.pid and lk.get("start_ticks") == ticks_of(fp.pid), json.dumps(lk))
            fp.terminate()
            fp.wait()
        # (c) A live pid in a lock whose started_at is missing or garbled, or (Linux) whose start_ticks is no whole
        # number, cannot be told from a reused pid: the uninstall refuses LOUDLY, before it removes anything (fail
        # closed, never open).
        G = Seat("garbled-lock", coord=False)
        G.node("artifact")
        Path(G.T["configDir"]).mkdir(parents=True)
        holder_proc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(300)"])
        try:
            spool = Path(G.T["spool"])
            spool.mkdir(parents=True, exist_ok=True)
            unusable = [("started_at garbled", {"started_at": "not a time"}, "no usable started_at"),
                        ("started_at missing", {}, "no usable started_at")]
            if IS_LIN:
                unusable.append(("start_ticks not a whole number", {"started_at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
                                                                    "start_ticks": "12x"}, "a start_ticks that is not a whole number"))
            for label, body, why in unusable:
                spool.mkdir(parents=True, exist_ok=True)        # a regression that removed it fails the check, never the suite
                (spool / "flusher.lock").write_text(json.dumps({"pid": holder_proc.pid, **body}))
                r = G.node("--uninstall")
                check("R-all-10", f"a lock naming a live pid with its {label}: the uninstall refuses loudly, signals "
                      "nothing and removes nothing", r.returncode == 1 and f"names live pid {holder_proc.pid} with {why}" in r.stderr and holder_proc.poll() is None
                      and Path(G.T["configDir"]).exists() and Path(G.T["artifactDir"]).exists(), tail(r))
        finally:
            holder_proc.kill()
            holder_proc.wait()

    # ── R-all-7: a flusher that READ the previous artifact just before the install is the previous build ──
    if want("R-all-7"):
        print("== R-all-7: a flusher that read the previous artifact just before the install replaced it runs the previous build (card#12476) ==")
        # A process reads its script, then runs for a while before it takes the lock; an install that lands in that
        # window leaves it running the bytes it read. The window is HELD, not timed: a preload makes the loader say
        # it has read the installed script and then wait for a file this suite writes once the install has run, so
        # the order — read, install, lock — is the same on every machine however slow. The lock's `started_at` is
        # written after the wait, so judged by it the holder read as current (reproduced before the fix).
        def held_read_holder(name: str, installer: "Path | None" = None) -> dict:
            S = Seat(name, coord=False)
            S.node("artifact")
            build_b = planted_copy(name + "-b", ("fleet-reporter.js", "const SCHEMA_VERSION = 1;\n", "const SCHEMA_VERSION = 1;\n// build B\n"))
            spool = Path(S.T["spool"])
            Path(S.T["config"]).parent.mkdir(parents=True, exist_ok=True)
            node_eval("const m=require(process.argv[1]); m.writeConfig({config:process.argv[2], token:'mzn_'+'h'.repeat(43), install:'inst-h', seat:'seat-h', url:'https://127.0.0.1:9/api/ingest/events', spool:process.argv[3]});",
                      S.T["config"], str(spool), env=S.env)
            read, go, pre = S.root / "read-the-script", S.root / "go", S.root / "hold-the-read.js"
            pre.write_text("const M = require('module'), fs = require('fs'), orig = M._extensions['.js'];\n"
                           "M._extensions['.js'] = function (m, f) {\n"
                           f"  if (fs.realpathSync(f) !== fs.realpathSync({json.dumps(S.T['js'])})) return orig(m, f);\n"
                           "  const src = fs.readFileSync(f, 'utf8');\n"
                           # Written beside and renamed in, so the suite never reads it half-written.
                           f"  fs.writeFileSync({json.dumps(str(read) + '.tmp')}, src.includes('// build B') ? 'B' : 'A');\n"
                           f"  fs.renameSync({json.dumps(str(read) + '.tmp')}, {json.dumps(str(read))});\n"
                           f"  while (!fs.existsSync({json.dumps(str(go))})) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);\n"
                           "  return m._compile(src, f);\n};\n", encoding="utf-8")
            # Forward slashes: NODE_OPTIONS reads a backslash inside quotes as an escape, and node takes either on Windows.
            fp = subprocess.Popen([NODE, S.T["js"], "flusher"], env={**S.env, "NODE_OPTIONS": f'--require "{pre.as_posix()}"'}, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=not IS_WIN)
            STARTED.add(fp.pid)
            out = {"read": None, "installed": None, "holder": None, "lock": {}}
            try:
                t0 = time.time()
                while not read.exists() and fp.poll() is None and time.time() - t0 < 120:     # a bound on a hang, not a timing
                    time.sleep(0.05)
                out["read"] = read.read_text() if read.exists() else None
                out["installed"] = S.node("artifact", install=build_b / "install.js")
                go.write_text("")
                t0 = time.time()
                while fp.poll() is None and S.lock_pid() != fp.pid and time.time() - t0 < 120:
                    time.sleep(0.05)
                out["lock"] = json.loads((spool / "flusher.lock").read_text()) if S.lock_pid() == fp.pid else {}
                out["holder"] = S.node("holder", install=(installer or build_b) / "install.js")
            finally:
                fp.kill()
                fp.wait()
            return out

        h = held_read_holder("held-read")
        check("R-all-7", "precondition: the flusher read build A, the install then put build B in its place, and the flusher took the lock",
              h["read"] == "A" and h["installed"].returncode == 0 and "fixtures-match" in h["installed"].stdout and h["lock"].get("began_at"),
              f"read {h['read']} lock {h['lock']}\n" + tail(h["installed"]))
        check("R-all-7", "a flusher that read the previous artifact before the install and took the lock after it: FAIL, it runs the previous build",
              h["holder"].returncode == 1 and "it runs the previous build" in h["holder"].stdout, tail(h["holder"]))
        red = planted_copy("held-read-red", ("install/supervisor.js", "const by = typeof key === 'string' ? key : 'started_at';", "const by = 'started_at';"))
        hr = held_read_holder("held-read-red", installer=red)
        check("R-all-7", "RED: judged by the lock's started_at, written after the read, the same holder reads as running the installed build",
              hr["read"] == "A" and hr["holder"].returncode == 0 and "PASS: the lock holder runs the artifact" in hr["holder"].stdout, tail(hr["holder"]))

    # ── R-all-25: several seats on one account (plan-13117 § 8.2–8.6, T19, card#13118) ───────────────────
    def hook_cmd(settings_path: Path, hook: str) -> str:
        """The reporter's command for `hook` in a settings.json, as written."""
        s = json.loads(settings_path.read_text())
        return next(x["command"] for e in s["hooks"][hook] for x in e["hooks"] if "fleet-reporter" in x.get("command", ""))

    def fire(seat: Seat, settings_path: Path, tuid: str) -> subprocess.CompletedProcess:
        """The settings file's PreToolUse command run as Claude Code runs it, through the shell — `cmd` on Windows."""
        payload = {"session_id": "11111111-2222-4333-8444-0000000000a1", "hook_event_name": "PreToolUse", "tool_name": "Bash",
                   "tool_input": {"command": "echo hi"}, "tool_use_id": tuid, "cwd": str(seat.home)}
        return subprocess.run(hook_cmd(settings_path, "PreToolUse"), shell=True, input=json.dumps(payload), env=seat.env,
                              cwd=str(seat.root), capture_output=True, text=True, timeout=60)

    def arrived_under(tok: str, tuid: str) -> bool:
        return any(t == tok and any((e.get("data") or {}).get("harness_call_ref") == tuid for e in b.get("events", []))
                   for t, b in list(INGEST.batches))

    def cron_block(tab: str, seat_id: "str | None") -> str:
        begin = "# BEGIN fleet-reporter-flusher" + (f" {seat_id}" if seat_id else "")
        end = "# END fleet-reporter-flusher" + (f" {seat_id}" if seat_id else "")
        lines = tab.splitlines()
        return "\n".join(lines[lines.index(begin):lines.index(end) + 1]) if begin in lines and end in lines else ""

    def expected_cmd(js: str, sub: str, cfg: str) -> str:
        fwd = lambda p: p.replace(chr(92), "/")
        return f'node "{fwd(js)}" {sub} --config "{fwd(cfg)}"' if IS_WIN else f"node {js} {sub} --config {cfg}"

    if want("R-all-25"):
        print("== R-all-25: a second seat on the account, in its own Claude Code profile ==")
        M = Seat("seats", home_name="seat home" if IS_WIN else "home", coord=False)
        ta, tb = token(), token()
        INGEST.accepted.update({ta, tb})
        r = M.node("--token-file", str(write_token_file(M.root / "carry" / "a", ta, INGEST.url, "seat-one")), "--ca-file", str(INGEST.crt))
        check("R-all-25", "the account's first seat installs in ~/.claude", r.returncode == 0 and "INSTALLED" in r.stdout, tail(r))
        M.wait_flusher()

        def first_seat() -> dict:
            st = {"config": Path(M.T["config"]).read_bytes(), "settings": Path(M.T["settings"]).read_bytes(), "pid": M.lock_pid()}
            if IS_LIN:
                st["block"] = cron_block(M.crontab(), None)
            if IS_MAC:
                st["plist"] = Path(M.T["plist"]).read_bytes()
            return st
        base = first_seat()
        prof = M.home / ".claude-two"
        r = M.node("--token-file", str(write_token_file(M.root / "carry" / "b", tb, INGEST.url, "seat-two")), "--ca-file", str(INGEST.crt),
                   "--claude-config-dir", str(prof))
        out = r.stdout + r.stderr
        pb = M.node("--paths", "--seat", "seat-two")
        B = json.loads(pb.stdout) if pb.returncode == 0 else {}
        cfg_dir = Path(M.T["configDir"]) / "seats" / "seat-two"
        check("R-all-25", "a second seat, --claude-config-dir: INSTALLED, its config, token file and spool under seats/seat-two, the "
              "profile recorded, the profile checklist printed, the seat named with its config and profile",
              r.returncode == 0 and "INSTALLED" in r.stdout and B.get("config") == str(cfg_dir / "config.json")
              and Path(B.get("spool", "/nonexistent")) == Path(M.T["spool"]) / "seats" / "seat-two"
              and json.loads(Path(B["config"]).read_text()).get("seat_id") == "seat-two"
              and (cfg_dir / "claude-config-dir").read_text().strip() == str(prof) and "step `profile`" in out
              and f"seat seat-two · config {B.get('config')} · profile {prof}" in out, tail(r) + pb.stdout + pb.stderr)
        check("R-all-25", "  … and the first seat's config, ~/.claude/settings.json, supervisor entry and flusher are untouched",
              first_seat() == base, f"{base.get('pid')} -> {M.lock_pid()}")
        hb = json.loads((prof / "settings.json").read_text()) if (prof / "settings.json").exists() else {}
        hook_set = sorted(p.stem for p in (CO / "fixtures" / "hooks").glob("*.json"))
        named = sorted(h for h, v in hb.get("hooks", {}).items()
                       if any(x.get("command") == expected_cmd(M.T["js"], "hook " + h, B.get("config", "")) for e in v for x in e.get("hooks", [])))
        check("R-all-25", "the profile's settings.json holds the reporter's hook for every fixture, each naming the seat's config "
              + ("quoted, through a home holding a space" if IS_WIN else "bare"), named == hook_set, json.dumps(hb)[:1500])
        if IS_LIN:
            tab = M.crontab()
            blk = cron_block(tab, "seat-two")
            check("R-all-25", "the crontab holds a block of the seat's own, its line selecting the seat's config and flock file, "
                  "beside the first seat's", bool(blk) and f"FLEET_REPORTER_CONFIG={B.get('config')} " in blk
                  and "fleet-reporter-flusher.seat-two.flock" in blk and cron_block(tab, None) == base["block"], tab)
        if IS_MAC:
            import plistlib
            pl = Path(B.get("plist") or "/nonexistent")
            p2 = plistlib.loads(pl.read_bytes()) if pl.exists() else {}
            check("R-all-25", "the seat's own launchd agent, suffixed label, FLEET_REPORTER_CONFIG in its environment",
                  p2.get("Label") == "com.pupfuzz.fleet-reporter.seat-two"
                  and (p2.get("EnvironmentVariables") or {}).get("FLEET_REPORTER_CONFIG") == B.get("config"), json.dumps(p2, default=str))
        # Each seat's events, fired through its own profile's hook command, reach the site under its own token.
        fa_ = fire(M, Path(M.T["settings"]), "t19-one")
        fb_ = fire(M, prof / "settings.json", "t19-two")
        t0 = time.time()
        while time.time() - t0 < 120 and not (arrived_under(ta, "t19-one") and arrived_under(tb, "t19-two")):
            time.sleep(1)
        check("R-all-25", "each seat's hook, run as the shell runs it, reaches the site under that seat's token and never the other's",
              fa_.returncode == 0 and fb_.returncode == 0 and arrived_under(ta, "t19-one") and arrived_under(tb, "t19-two")
              and not arrived_under(tb, "t19-one") and not arrived_under(ta, "t19-two"), f"{fa_.stderr} {fb_.stderr}")
        # The selftest and holder steps read every seat; the profile's own re-check is a no-op.
        r = M.node("selftest")
        check("R-all-25", "`selftest` with no --seat on a two-seat account: a block per seat, each headed by its seat",
              r.returncode == 0 and "seat seat-one · config" in r.stdout and "seat seat-two · config" in r.stdout, tail(r))
        r = M.node("holder")
        check("R-all-25", "`holder` reads every seat's lock", r.returncode == 0 and r.stdout.count("PASS: the lock holder runs the artifact") == 2, tail(r))
        tab0 = M.crontab() if IS_LIN else ""
        r = M.node()
        check("R-all-25", "a re-check of the first seat beside the second: ALREADY CURRENT, the crontab byte-identical (each seat's "
              "block rewritten in place), the first seat untouched", r.returncode == 0 and "ALREADY CURRENT" in r.stdout
              and (not IS_LIN or M.crontab() == tab0) and first_seat() == base, tail(r))
        r = M.node("--claude-config-dir", str(prof))
        check("R-all-25", "  … and a re-check from the second seat's profile: ALREADY CURRENT, the crontab byte-identical",
              r.returncode == 0 and "ALREADY CURRENT" in r.stdout and (not IS_LIN or M.crontab() == tab0) and first_seat() == base, tail(r))
        # One profile, one seat.
        r = M.node("--token-file", str(write_token_file(M.root / "carry" / "c", token(), INGEST.url, "seat-three")), "--claude-config-dir", str(prof))
        check("R-all-25", "a second add into the same profile, for another seat: refused naming the seat it holds, nothing written",
              r.returncode == 1 and "one Claude Code profile holds one seat" in r.stderr and "seat-two" in r.stderr
              and not (Path(M.T["configDir"]) / "seats" / "seat-three").exists(), tail(r))
        r = M.node("--uninstall")
        check("R-all-25", "a bare --uninstall on an account with two seats: refused, listing both, nothing removed",
              r.returncode == 1 and "--seat" in r.stderr and "seat-one" in r.stderr and "seat-two" in r.stderr and Path(B["config"]).exists(), tail(r))
        r = M.node("--uninstall", "--seat", "seat-one")
        check("R-all-25", "--uninstall --seat <the first seat> while another seat remains: refused, nothing removed",
              r.returncode == 1 and "uninstalled last" in r.stderr and Path(M.T["config"]).exists() and Path(B["config"]).exists(), tail(r))
        r = M.node("--uninstall", "--seat", "seat-two")
        check("R-all-25", "--uninstall --seat seat-two: its config directory, spool and hooks gone, the shared artifact kept",
              r.returncode == 0 and not cfg_dir.exists() and not Path(B["spool"]).exists() and Path(M.T["js"]).exists()
              and not any("fleet-reporter" in x.get("command", "") for v in json.loads((prof / "settings.json").read_text()).get("hooks", {}).values()
                          for e in v for x in e.get("hooks", [])), tail(r))
        check("R-all-25", "  … and the first seat's config, ~/.claude/settings.json, supervisor entry and flusher are untouched",
              first_seat() == base and (not IS_LIN or not cron_block(M.crontab(), "seat-two")), f"{base.get('pid')} -> {M.lock_pid()}")

    # The two removals the first seat's directories make dangerous, on an account no flusher runs on: what the
    # checks above saw refused or kept is what a plant of the pre-card uninstall takes.
    if want("R-all-25"):
        print("== R-all-25: the first seat's uninstall and the shared artifact, against the pre-card removals ==")

        def two_seat_account(name: str, installer: "Path | None" = None) -> "tuple[Seat, Path]":
            S = Seat(name, coord=False, checkout=installer.parent if installer else CO)
            S.node("artifact")
            for seat_id, cfg, spool in (("seat-one", S.T["config"], S.T["spool"]),
                                        ("seat-two", str(Path(S.T["configDir"]) / "seats" / "seat-two" / "config.json"),
                                         str(Path(S.T["spool"]) / "seats" / "seat-two"))):
                node_eval("const m=require(process.argv[1]); m.writeConfig({config:process.argv[2], token:'mzn_'+'s'.repeat(43), "
                          "seat:process.argv[3], url:'https://s.test/api/ingest/events', spool:process.argv[4]});", cfg, seat_id, spool)
            prof = S.home / ".claude-two"
            (Path(S.T["configDir"]) / "seats" / "seat-two" / "claude-config-dir").write_text(str(prof) + "\n")
            return S, Path(S.T["configDir"]) / "seats" / "seat-two" / "config.json"

        guard = "  if (T.seatId !== null) return others;\n  if (others.length) {"
        keep = "  if (others.length) say(`the artifact at"
        S, b_cfg = two_seat_account("first-last")
        r = S.node("--uninstall", "--seat", "seat-one")
        check("R-all-25", "the first seat's uninstall while seats/ holds a seat: refused, the other seat's config kept",
              r.returncode == 1 and b_cfg.exists() and Path(S.T["config"]).exists(), tail(r))
        red = planted_copy("first-last-red", ("install/uninstall.js", guard, "  if (true) return others;\n  if (others.length) {"),
                           ("install/uninstall.js", "  removeSeatDir(T, T.configDir);", "  fs.rmSync(T.configDir, { recursive: true, force: true });"))
        S2, b2 = two_seat_account("first-last-red", red / "install.js")
        r = S2.node("--uninstall", "--seat", "seat-one")
        check("R-all-25", "RED: with the refusal gone and the recursive remove of before, the first seat's uninstall takes the other seat's config",
              not b2.exists(), tail(r))
        r = S.node("--uninstall", "--seat", "seat-two")
        check("R-all-25", "a further seat's uninstall while the first seat remains: the shared artifact kept", r.returncode == 0 and Path(S.T["js"]).exists(), tail(r))
        half = Path(S.T["configDir"]) / "seats" / "seat-half"
        half.mkdir(parents=True)
        (half / "mezzanine-reporter-token").write_text("token " + "mzn_" + "h" * 43 + "\n")
        r = S.node("--uninstall")
        check("R-all-25", "the first seat's uninstall beside a further seat's install that stopped after its token file was taken: "
              "refused naming that directory, nothing removed", r.returncode == 1 and "did not finish" in r.stderr and str(half) in r.stderr
              and (half / "mezzanine-reporter-token").exists() and Path(S.T["config"]).exists(), tail(r))
        shutil.rmtree(half)
        r = S.node("--uninstall")
        check("R-all-25", "  … and once it is gone, the last seat's uninstall removes the artifact with it",
              r.returncode == 0 and not Path(S.T["config"]).exists() and not Path(S.T["artifactDir"]).exists(), tail(r))
        # A copied first-profile settings.json: another seat's statusLine (F1) or hook (F2) in the profile a new seat
        # goes into is refused at prereqs, before the token file is taken — its message's NOTHING WRITTEN is true.
        def copied_profile_leg(name: str, installer: "Path | None" = None) -> dict:
            S4, _ = two_seat_account(name, installer)
            js = S4.T["js"]
            first = (lambda sub: f'node "{js.replace(chr(92), "/")}" {sub}') if IS_WIN else (lambda sub: f"node {js} {sub}")
            out = {}
            for leg, settings in (("statusLine", {"permissions": {"allow": []}, "statusLine": {"type": "command", "command": first("statusline")}}),
                                  ("hook", {"hooks": {"PreToolUse": [{"matcher": "*", "hooks": [{"type": "command", "command": first("hook PreToolUse")}]}]}})):
                prof = S4.home / f".claude-{leg.lower()}"
                prof.mkdir()
                (prof / "settings.json").write_text(json.dumps(settings) + "\n")
                before = (prof / "settings.json").read_bytes()
                tf = write_token_file(S4.root / "carry" / leg, "mzn_" + "c" * 43, "https://s.test/api/ingest/events", f"seat-{leg.lower()}")
                r = S4.node("--token-file", str(tf), "--no-board", "--claude-config-dir", str(prof))
                out[leg] = {"rc": r.returncode, "named": f"its {'statusLine' if leg == 'statusLine' else 'PreToolUse hook'} runs the reporter for the account's first seat" in r.stderr,
                            "file_kept": tf.exists(), "no_seat_dir": not (Path(S4.T["configDir"]) / "seats" / f"seat-{leg.lower()}").exists(),
                            "settings_same": (prof / "settings.json").read_bytes() == before}
            return out
        green = copied_profile_leg("copied-profile")
        check("R-all-25", "a new seat into a profile whose copied settings.json carries the first seat's statusLine, or its hook: "
              "refused at prereqs naming the entry, the token file left where it was, no seat directory, the settings untouched",
              all(v == {"rc": 1, "named": True, "file_kept": True, "no_seat_dir": True, "settings_same": True} for v in green.values()), json.dumps(green))
        red = planted_copy("copied-profile-red", ("install.js", "  refuseOtherSeat(settings, T, T.settings);\n}", "}"))
        redr = copied_profile_leg("copied-profile-red", red / "install.js")
        check("R-all-25", "RED: with the prereqs check gone, each is refused only at the hooks step, after the token file is taken",
              all(not v["file_kept"] and not v["no_seat_dir"] for v in redr.values()), json.dumps(redr))
        # F3: each seat's COORD_CONFIG is its own profile's, never the first seat's cached on the account table.
        cc_js = ("const m=require(process.argv[1]); const A=m.platformTable('linux','/h',{}); A.cc='/first/coordination.config.json';"
                 "process.stdout.write(String(m.seatTable(A,'b','/h/.claude-b').cc === undefined));")
        r = node_eval(cc_js)
        check("R-all-25", "a further seat's table carries no COORD_CONFIG the first seat's run cached", r.stdout == "true", r.stdout + r.stderr)
        red = planted_copy("seat-cc-red", ("install/platform.js", "    cc: undefined,\n", ""))
        r = subprocess.run([NODE, "-e", cc_js, str(red / "install.js")], capture_output=True, text=True)
        check("R-all-25", "RED: a table copied with the first seat's cache hands every seat its COORD_CONFIG", r.stdout == "false", r.stdout + r.stderr)
        red = planted_copy("artifact-last-red", ("install/uninstall.js", keep, "  if (false) say(`the artifact at"))
        S3, _ = two_seat_account("artifact-last-red", red / "install.js")
        r = S3.node("--uninstall", "--seat", "seat-two")
        check("R-all-25", "RED: a build that removes the artifact with any seat takes the first seat's hooks' target with it",
              not Path(S3.T["js"]).exists(), tail(r))

    # A seat-less account whose first seat goes into a profile other than ~/.claude gets the per-seat paths.
    if want("R-all-25"):
        print("== R-all-25: a seat-less account's first seat, installed from a session under CLAUDE_CONFIG_DIR ==")
        N = Seat("seatless", coord=False)
        tn = token()
        INGEST.accepted.add(tn)
        prof = N.home / ".claude-a"
        env = dict(N.env, CLAUDE_CONFIG_DIR=str(prof))
        r = N.node("--token-file", str(write_token_file(N.root / "carry" / "n", tn, INGEST.url, "seat-n")), "--ca-file", str(INGEST.crt), env=env)
        pn = N.node("--paths", env=env)
        P = json.loads(pn.stdout) if pn.returncode == 0 else {}
        check("R-all-25", "installed under seats/seat-n, its label suffixed, its hooks in the profile, ~/.claude untouched and "
              "no config at the first seat's path",
              r.returncode == 0 and "INSTALLED" in r.stdout and P.get("config") == str(Path(N.T["configDir"]) / "seats" / "seat-n" / "config.json")
              and P.get("label") == "com.pupfuzz.fleet-reporter.seat-n" and (prof / "settings.json").exists()
              and sorted(p.name for p in (N.home / ".claude").iterdir()) == [] and not Path(N.T["config"]).exists()
              and (not IS_LIN or bool(cron_block(N.crontab(), "seat-n")) and not cron_block(N.crontab(), None)), tail(r) + pn.stdout + pn.stderr)

    # ── R-all-12: AGENT-INSTALL.md's prose rules ──────────────────────────────────────────────────────
    if want("R-all-12"):
        print("== R-all-12: AGENT-INSTALL.md holds the rules no guard sees otherwise ==")
        guide = (CO / "AGENT-INSTALL.md").read_text(encoding="utf-8")
        flat = " ".join(guide.split())
        for rule in AGENT_RULES:
            check("R-all-12", f"verbatim: {rule[:70]}…", rule in flat)

    # ── R-all-10: uninstall, last ─────────────────────────────────────────────────────────────────────
    if A and want("R-all-10", "R-all-27"):
        print("== R-all-10: --uninstall ==")
        A.wait_flusher()
        s = A.settings()
        s["hooks"].setdefault("Stop", []).append({"matcher": "", "hooks": [{"type": "command", "command": "/opt/mine/after-install.sh"}]})
        s["hooks"]["PermissionRequest"] = [{"matcher": "*", "hooks": [{"type": "command", "command": want_cmd("PermissionRequest")},
                                                                     {"type": "command", "command": "/opt/other/ask.sh"}]}]
        s["statusLine"] = {"type": "command", "command": "a-line-the-user-set-later"}
        Path(A.T["settings"]).write_text(json.dumps(s, indent=2) + "\n")
        if IS_LIN:
            (A.stub / "installed").write_text(A.crontab() + "17 3 * * * /opt/mine/nightly.sh\n")
        old = sorted(A.attempts())
        planted_secret = (old[0] if old else Path(A.T["attempts"])) / "renamed-copy.txt"
        planted_secret.parent.mkdir(parents=True, exist_ok=True)
        planted_secret.write_text("left by hand: " + A_TOK + "\n")
        n_sites = len(A.config()["sites"])
        pid = A.lock_pid()
        r = A.node("--uninstall")
        out = r.stdout
        after = json.loads(Path(A.T["settings"]).read_text())
        cmds = [x.get("command") for v in after.get("hooks", {}).values() for e in v for x in e.get("hooks", [])]
        check("R-all-10", "the reporter's entries gone by the parsed comparison, the user's kept, the foreign one added later kept",
              r.returncode == 0 and not any("fleet-reporter.js" in (c or "") for c in cmds) and "/opt/mine/after-install.sh" in cmds
              and "/opt/mine/guard.sh" in cmds and "echo welcome" in cmds, json.dumps(after) + tail(r))
        check("R-all-27", "uninstall takes the reporter's PermissionRequest entry too, and keeps another program's in the same matcher group",
              after["hooks"].get("PermissionRequest") == [{"matcher": "*", "hooks": [{"type": "command", "command": "/opt/other/ask.sh"}]}], json.dumps(after["hooks"]))
        check("R-all-10", "the statusLine the user set later kept; the to-do key this install set removed, the user's env kept",
              after.get("statusLine", {}).get("command") == "a-line-the-user-set-later" and after.get("env") == {"SEAT_OWN": "1"}, json.dumps(after))
        i_cfg, i_stop = out.find("── step `uninstall: config`"), out.find("── step `uninstall: flusher`")
        check("R-all-10", "the config removed before the flusher is stopped, as a directory", 0 <= i_cfg < i_stop and not Path(A.T["configDir"]).exists(), tail(r))
        check("R-all-10", "the spool and the artifact removed, the flusher stopped",
              not Path(A.T["spool"]).exists() and not Path(A.T["artifactDir"]).exists() and (pid is None or not pid_alive(pid)), tail(r))
        if IS_LIN:
            tab = A.crontab()
            check("R-all-10", "the crontab holds the foreign line and no block; the flock file is gone",
                  "/opt/mine/nightly.sh" in tab and "fleet-reporter-flusher" not in tab and not Path(A.T["flock"]).exists(), tab)
        if IS_MAC:
            check("R-all-10", "bootout called and the plist file absent", "launchctl bootout" in (A.stub / "launchctl.log").read_text() and not Path(A.T["plist"]).exists())
        left = [p for d in A.attempts() for p in d.rglob("*") if p.is_file() and any(t in p.read_text(errors="replace") for t in SECRETS)]
        mine = A.attempts()[-1] if A.attempts() else None
        check("R-all-10", "every config backup and token file gone from every attempt directory — the one planted under another "
              "name too — while this run's settings and crontab/plist backups remain",
              left == [] and not planted_secret.exists() and mine is not None and (mine / "settings.json").exists()
              and (not IS_LIN or (mine / "crontab.txt").exists()), f"{left} {mine and sorted(p.name for p in mine.iterdir())}")
        check("R-all-10", "one revoke-prefix line per configured site, prefixes only, printed before anything is removed",
              out.count("revoke prefix `mzn_") == n_sites and A_TOK not in out and 0 <= out.rfind("revoke prefix `mzn_") < out.find("── step `uninstall: hooks`"), tail(r))
finally:
    reap()

# ── what the run leaves behind ───────────────────────────────────────────────────────────────────────
print("== the tokens in every output, and what this run leaves behind ==")
check("R-all-5", "no output of any run printed a seat token or the seat's kanban credential",
      not any(t in o for o in OUTPUTS for t in SECRETS))
left = flushers_of([Path(s.T["js"]) for s in CRON_SEATS])
check("cleanup", "every flusher this run started is stopped", left == [], str(left))
check("cleanup", "the real crontab is what it was before the run (read with `crontab -l` only)", real_crontab_md5() == REAL_BEFORE)
shutil.rmtree(TMP, ignore_errors=True)
print(f"\ninstall.selftest on {OS}: ids measured: {', '.join(sorted(seen))}")
if fails:
    print(f"install.selftest: {fails} check(s) FAILED", file=sys.stderr)
    sys.exit(1)
print("install.selftest: all checks passed")
