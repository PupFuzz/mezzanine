# ── VENDORED — DO NOT EDIT ANYTHING BELOW THIS HEADER ─────────────────────────────────────────
#
# _operator_registry.py — the operator registry's primitives, imported by `coord-ask-operator`.
# Everything below this header is upstream's file, byte for byte, EXCEPT THE DECLARED SITES BELOW,
# and `bin/vendor-pin-check.sh` pins its body.
#
#   DECLARED LOCAL EDITS — this is the COMPLETE list. Anything else below is a defect.
#     none.
#
#   upstream repo     PupFuzz/agent-board-framework  (PRIVATE — a public CI runner cannot clone it)
#   upstream path     plugins/coord/templates/bin/_operator_registry.py
#   vendored from     e73e10f5cac7779b642f6f00bca0b6fc7dfcbb19   (marketplace, the v0.81.0 release merge)
#   plugin version    coord 0.81.0
#   upstream sha256   41f9f3a779a16f3759da7c7ef95d2f6444603f5c005edc74ca4c7a1f1cb5b7eb
#                     — the WHOLE upstream file, NOT the body figure vendor-pin-check pins.
#
# WHY THIS REPOSITORY CARRIES IT. Nothing here files operator questions: this repository has no
# operator registry. `bin/pr-body-lint.selftest.py` arm M holds the lint's `DESIGN_APPROVED_ID_RE`
# equal to `coord-ask-operator`'s `ITEM_ID_RE`, character for character, and REDS when
# `coord-ask-operator` is not beside it; `coord-ask-operator` imports `_operator_registry.py` from
# its own directory at load, so both are here. Re-vendor them with `bin/pr-body-lint.py`, from the
# same upstream commit.
#
# WHY THIS HEADER EXISTS — `bin/vendor-pin-check.sh --selftest`'s control arm requires line 2 to
# be a `#` comment and upstream's file opens on its docstring, with no shebang. `bin/pr-body-lint.py`'s header states the
# measurement; not restated here.
#
# ── END OF MEZZANINE'S HEADER ─────────────────────────────────────────────────────────────────
"""_operator_registry.py — the operator registry's primitives, one copy of each.

    registry_root  resolve_role  registry_lock  append_jsonl  read_jsonl  jsonl_line  ledger_root

The filer (`coord-ask-operator`), the register (`operator-register.py`) and the ledger tool
(`operator-ledger.py`) import these. The ledger tool also runs on impl seats, where neither of the
other two is installed, so the primitives live here rather than in either tool
(`docs/design/2026-10-28-card12554-waypoint-shared-project-memory.md` § 3). The filer and the
register re-export them at module level, so a caller that loads either as a sibling and checks
`hasattr` keeps working.

Installed beside its importers in `~/.local/bin`; each puts its own directory first on `sys.path`.
Standard library only; nothing runs at import.
"""
import json
import os


def resolve_role():
    """This machine's roster role (`pm` | `impl` | `solo`), or `None` when it is unknowable.

    The same read as `hooks/bin/_coordcfg.resolve_role()`, repeated because this file deploys as a
    lone copy into `~/.local/bin`, where `hooks/bin/` does not exist. Unlike `_coordcfg` it fails
    closed: its caller picks a directory to write into, so `None` reaches `registry_root()` as a
    refusal, never as a default."""
    agent = os.environ.get("COORD_AGENT", "")
    path = (os.environ.get("COORD_CONFIG") or "").strip()
    if not agent or not path:
        return None
    try:
        with open(os.path.expanduser(path), encoding="utf-8") as fh:
            cfg = json.load(fh)
        return next((r.get("role") for r in cfg.get("roster", []) if r.get("name") == agent), None)
    except Exception:                                     # noqa: BLE001 — reason is the output
        return None


SOLO_ROOT = "~/.config/coord/operator-register"

_UNRESOLVED_ROLE = ("this machine's roster role could not be resolved, so there is no registry to "
                    "file into. $COORD_AGENT names the seat and $COORD_CONFIG names the config "
                    "whose `roster` says what that seat is — one of them is unset, unreadable, or "
                    "does not list this seat. Fix that, or pass --root to name the directory "
                    "explicitly. Nothing was written: a guessed directory is a filed item nobody "
                    "ever renders.")


def registry_root(explicit=None):
    """`(path, None)` or `(None, why_not)` — the directory this install's registry lives in.

    The only place a pm install differs from a solo one: a pm registry is state in the coordination
    repo, a solo registry sits beside the config. An impl seat is refused by name: it has no
    operator channel, so a record filed here would never be rendered while the agent read "filed"
    as "asked"."""
    if explicit:
        return os.path.abspath(os.path.expanduser(explicit)), None
    role = resolve_role()
    if role == "solo":
        return os.path.expanduser(SOLO_ROOT), None
    if role == "pm":
        repo = os.path.dirname(os.path.abspath(os.path.expanduser(os.environ["COORD_CONFIG"])))
        return os.path.join(repo, "STATE", "operator-register"), None
    if role == "impl":
        return None, ("this seat's roster role is `impl`, and an impl seat has no operator "
                      "channel: send this question to your PM on the coordination thread it "
                      "belongs to. `coord-ask-operator` files for PM and solo seats only.")
    return None, _UNRESOLVED_ROLE


def ledger_root(explicit=None):
    """`(path, None)` or `(None, why_not)` — the directory this seat's operator ledger lives in.

    `registry_root()`'s answer on a pm or solo seat, and the solo shape on an impl seat, which
    records what its operator said without becoming a seat that files."""
    if not explicit and resolve_role() == "impl":
        return os.path.expanduser(SOLO_ROOT), None
    return registry_root(explicit)


def jsonl_line(record):
    """One record's serialization, shared by the appender and the in-place edit."""
    return json.dumps(record, ensure_ascii=False, sort_keys=True)


class registry_lock:
    """`with registry_lock(path):` — an exclusive lock on the registry directory holding `path`.

    Every registry write takes it: `append_jsonl` and `edit_record`'s read-modify-replace. An
    append cannot tear another, but it could land between an edit's read and its `os.replace` and
    be overwritten, so the two exclude each other here. The lock is a separate `registry.lock`
    file because `os.replace` swaps the stream's inode. On Windows `LK_LOCK` gives up after about
    ten seconds and raises `OSError`. `fcntl` / `msvcrt` are imported on entry because
    `operator-register.py --indicator` loads this file on every assistant message and never
    writes."""

    def __init__(self, path):
        self.path = os.path.join(os.path.dirname(os.path.abspath(path)), "registry.lock")
        self.fh = None

    def __enter__(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        self.fh = open(self.path, "a+b")
        try:
            if os.name == "nt":
                import msvcrt
                self.fh.seek(0)
                msvcrt.locking(self.fh.fileno(), msvcrt.LK_LOCK, 1)
            else:
                import fcntl
                fcntl.flock(self.fh.fileno(), fcntl.LOCK_EX)
        except BaseException:
            self.fh.close()
            raise
        return self

    def __exit__(self, *exc):
        try:
            if os.name == "nt":
                import msvcrt
                self.fh.seek(0)
                msvcrt.locking(self.fh.fileno(), msvcrt.LK_UNLCK, 1)
            # POSIX: closing the descriptor releases the `flock`.
        finally:
            self.fh.close()
        return False


def append_jsonl(path, record):
    """Append one JSON object as one line to `path` — the one appender of every registry stream.

    One serialization, so no tool writes a record in a shape another tool does not. The record is
    one `write` on an append-mode handle under `registry_lock()`, so it neither interleaves with
    another append nor lands inside an edit. A stream whose last line lacks a newline (a torn write
    or a hand edit) gets one first, so the new record is not glued onto the broken line."""
    with registry_lock(path):
        lead = ""
        if os.path.exists(path) and os.path.getsize(path):
            with open(path, "rb") as fh:
                fh.seek(-1, os.SEEK_END)
                if fh.read(1) != b"\n":
                    lead = "\n"
        line = lead + jsonl_line(record) + "\n"
        with open(path, "a", encoding="utf-8", newline="\n") as fh:
            fh.write(line)
    return path


def read_jsonl(path):
    """`(rows, fault)` — `[(lineno, obj_or_None, raw)]` and a stream-level reason, or `(rows, None)`.

    A missing stream is empty. A stream that exists but cannot be read is a fault, which the caller
    treats as unmeasured: read as empty, it would show answered items as still open. A line that
    does not parse comes back as `obj None` with its raw text, never dropped; the caller decides
    what it costs. Split on LF only, never `str.splitlines()`: writers keep U+2028/U+2029 raw, and
    `coord-ask-operator --edit` writes back what this reads."""
    if not os.path.exists(path):
        return [], None
    try:
        with open(path, encoding="utf-8") as fh:
            raw_lines = fh.read().split("\n")
    except Exception as e:                                    # noqa: BLE001 — reason is the output
        return [], "%s could not be read (%s: %s)" % (path, type(e).__name__, str(e)[:200])
    rows = []
    for n, raw in enumerate(raw_lines, 1):
        if not raw.strip():
            continue
        try:
            obj = json.loads(raw)
        except Exception:                                     # noqa: BLE001
            obj = None
        rows.append((n, obj if isinstance(obj, dict) else None, raw))
    return rows, None
