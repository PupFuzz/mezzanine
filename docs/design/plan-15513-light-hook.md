# card#15513 — design: a much lighter reporter step for each agent action

**What this file is.** A design for the operator to approve or refuse. Nothing here is built. It owns the
*choice between shapes* and the *measurements it rests on*; it owns no rule. Each rule it would add is an
amendment to the document that owns the surface ([§ 13](#13-which-documents-change)), and those land with
the build PR that makes them true, never with this file. When the build has landed, or the design is
refused, this file is history.

---

## Summary for the operator

**What happens today.** Every time an agent does something (runs a command, reads a file, finishes a
turn), the reporter starts a whole Node program to write one short note. Starting that program is almost
all of the cost: about 0.4 seconds of processor time per action, of which the note itself is about a
twelfth. A second reporter program, the flusher, is already running all the time on every seat and costs
almost nothing.

**What would change.** The step that runs on each action would no longer start Node. It would be one
tiny shell line that drops the action's details into a private in-memory tray and exits. The flusher,
which is already running, picks the tray up about a second later and does the work the Node program does
today: it reads the details, strips secrets, and writes the same notes in the same order. The floor would
show the same things.

**Expected saving.** Measured on the same loaded machine, the step drops from about 445 milliseconds of
processor time to about 7, plus about 3 in the flusher: roughly **97% less**. For the busy-seat figure
on the card (about 128 seconds of processor time an hour), that is about 3 to 4 seconds an hour. For 14
seats, about half a processor core becomes about one or two hundredths of one.

**How secrets stay protected.** Today secrets are stripped before anything is written to disk. In this
design the raw details wait, for about a second, in a tray that lives **in memory, not on disk**, in a
folder only the seat's own account can open. The flusher strips secrets exactly as today before writing
anything to disk, and deletes the raw file as it reads it. This memory tray exists on Linux. On macOS and
Windows there is no equivalent without administrator rights, so **this design changes nothing on macOS
or Windows for now**; they keep today's step.

**What could go wrong.**

- If the flusher is stopped, the notes wait in the tray instead of being lost, up to a limit; past the
  limit new notes are dropped until the flusher is back (normally within a minute). The agent is never
  held up either way: the step does not talk to the flusher at all.
- Some Linux systems clear a user's in-memory files when that user fully logs out. If that happens on a
  seat, a few seconds of notes can be lost and the reporter says so with a badge. The trial measures
  whether it happens.
- The flusher becomes the only program that understands the notes, so a flusher bug now affects every
  note rather than one. The existing checks run against the new path, and it is trialled on one seat
  first.
- For a moment during an upgrade or a rollback, a session can use the old step for one half of an action
  and the new one for the other half. The worst outcome is one action shown as still running until the
  agent's turn ends.

**What you are asked to decide.**

1. **Approve this shape for Linux seats, as a trial on one sandbox seat first?** Recommended: yes. It
   gets about 97% of the saving with no new program to build or distribute, opens no network port, and
   keeps secrets off disk.
2. **Where the raw details wait.** Recommended: in memory (Linux only, as above). The alternative is an
   ordinary private folder on disk, which is simpler and would also work on macOS, but raw details would
   then sit on disk for about a second each (longer while the flusher is stopped) before being deleted.
3. **macOS and Windows.** Recommended: leave them as they are until the Linux trial has a result, then
   choose between the on-disk folder and a different route (Claude Code sending straight to the flusher,
   [§ 4](#4-the-options-measured) option C), which starts no program at all but opens a local port.

**The smallest first step** is the Linux trial on one sandbox seat, switched on by an installer option
and switched off by running the installer again without it.

---

## 1. The problem, and the evidence it is real

The installer registers one `command` hook per harness event, each `node <artifact> hook <Name>`
(`fleet-reporter/install.js` `hookCommand()`, `wireHooks()`). The hook set is one per fixture file:
`ls fleet-reporter/fixtures/hooks/*.json` prints it. Each invocation is a fresh Node process that loads
the config, folds the call index from the journal, interprets the payload, and appends finished,
sanitized event lines to the spool (`fleet-reporter.js` `hookMain()`).

Measured on a 4-core Linux host. The host was heavily loaded both times, so every figure is inflated and
is for comparison between rows of one run, never an absolute.

| Run | Load average | Node hook, processor time (median) | Node hook, wait (median) | `node -e 0` alone | shell + `cat` |
|---|---|---|---|---|---|
| 2026-12-24 (UTC), earlier run, n = 25 per row | 45–60 | 409–419 ms | 2.9–4.6 s | 314–320 ms | 7–8 ms |
| 2026-12-24 (UTC), this design's run, n = 6 Node / 25 others | 90–102 | 445 ms | 10.7 s | not re-run | 7.4–7.9 ms |

So about three quarters of the processor time is Node starting, before one line of the reporter runs.
The operator's rule: *"It is important that the mezzanine reporter is never a compute burden on the
agent or its host. That takes priority over timely reporting, although I certainly would like timely
reporting too."*

The per-hour figures on the card (about 128 s of processor time an hour per busy seat) come from the
earlier run and are not re-derived here. This design's "per hour" figures scale that number by the
measured ratio and inherit its inflation.

## 2. What a hook knows that nothing else does

Read from `fleet-reporter.js` (`hookMain()`, `handleHook()`, `makeEmitter()`); the payload fields a
handler reads are printed by
`grep -o -E "payload\.[a-z_A-Z]+|key\(payload, '[a-z_]+'\)" fleet-reporter/fleet-reporter.js | sort -u`.

| What | Only the hook process has it? | Who could do it instead |
|---|---|---|
| The moment the event fired | Yes | The delivery can carry it: a file's modification time is set at the hook's last write |
| The payload on stdin | Yes | The delivery carries it whole. No field is needed before interpretation |
| The hook's name | No: it is `argv` and also `hook_event_name` in the payload | The delivery's file name |
| Which seat this is | No: it is the `--config` path the installer wrote into the command | The inbox path the installer writes into the command |
| Environment | Nothing from the session's environment is read on the hook path. `process.env` reads are the config selectors (`FLEET_REPORTER_CONFIG`, `COORD_CONFIG`), `APPDATA`, and test seams | The flusher has the same selectors: a hook-spawned flusher inherits them, a supervised one is given them by the installer |
| Process ids | Only its own pid, for the seat write lock | Not needed by a single interpreter |
| Config, call index, transcript tail (`consoleUrl()`), context sample file | No: all are files | The flusher reads the same files |
| Sanitizing, pairing a close to its open, reaps, counters | No: pure functions of payload + index | The flusher |

**No hook returns anything to the agent.** D1 § 2.2 P-1 and P-2: every hook exits 0 and writes nothing
to stdout. The only reporter output the harness reads is the `statusline` subcommand's, which is not a
hook and is not changed here ([§ 14](#14-seen-in-passing)).

So a hook must do exactly one thing itself: **deliver** the payload, stamped with its time and name.
Everything else is **interpretation**, and a long-lived process can do it.

## 3. What the harness supports (read at its source, not recalled)

From `https://code.claude.com/docs/en/hooks`, fetched 2026-12-24 (UTC). The installed CLI on the
measuring host reported `2.1.357`. Quotations are the page's words.

- **Shell form.** *"The `command` string is passed to a shell: `sh -c` on macOS and Linux, Git Bash on
  Windows, or PowerShell when Git Bash isn't installed."* With `args` present the command is spawned
  directly with no shell.
- **HTTP hooks exist.** *"HTTP hooks (`type: "http"`): send the event's JSON input as an HTTP POST
  request to a URL."* A connection failure, a non-2xx status and a non-JSON body are each a
  *"non-blocking error"*. The page names no minimum version for `type: "http"`; `onFailure` on it
  *"Requires Claude Code v2.1.295 or later"*.
- **HTTP hooks cannot serve `SessionStart`**: *"`SessionStart`: only `command` and `mcp_tool` hooks."*
- **HTTP hooks cannot run in the background**: `async` *"is only available on `type: "command"`
  hooks."* An HTTP hook is therefore waited for, up to its `timeout` (*"Seconds before canceling"*,
  default 600 s; whether a fraction of a second is accepted is not stated).
- **A failing hook is visible to the user**: a `<hook name> hook failed` notice in the transcript.
- **Settings edits reach running sessions**: *"Direct edits to hooks in settings files are normally
  picked up automatically by the file watcher."* An install or rollback therefore changes the step
  under live sessions.
- **`SessionEnd`** hooks *"share a 1.5-second budget"*.
- **Events run their hooks in parallel**, and the harness runs tool calls in parallel, so several
  deliveries of one seat are in flight at once.

## 4. The options, measured

All rows are from the second run in [§ 1](#1-the-problem-and-the-evidence-it-is-real) (load 80–102, 4
cores) unless marked; [§ 15](#15-how-the-figures-were-taken) gives the method. "Interpretation" is the
existing hook section (`withSeatWriter` → `foldIndex` → `handleHook`) run inside one warm process:
3.1 ms of processor time per event, n = 400, including an index fold per event.

| | Option | Processor time per action | Wait seen by the agent | Share of today's cost |
|---|---|---|---|---|
| — | Today: Node per hook | 445 ms | 10.7 s median | 100% |
| A | Node's compile cache (`NODE_COMPILE_CACHE`) | 376 ms against 394 ms (earlier run, n = 150 each) | unchanged | 95% |
| B | **Shell step drops a file in a private inbox; the flusher interprets** | 7.4 ms step + 3.1 ms interpretation = 10.5 ms | 170–220 ms median (a bare `true` took 30 ms in the same run; at load 45–60 the earlier run's shell + `cat` waited 40–60 ms) | 2.4% |
| C | HTTP hook posts to the flusher on loopback | no process; 2.0 ms receive (0.9 ms on a kept-alive connection) + 3.1 ms = about 5 ms in the flusher. The harness's own cost to send is not measured | 45 ms median round trip from a Node client; the harness's client was not exercised | about 1%, plus the unmeasured send |
| D | Small compiled helper writes the file | 1.3 ms + 3.1 ms = 4.4 ms | 34 ms median | 1.0% |
| E | Register fewer hooks | today's cost times the share of events kept | unchanged per event | not measured: the share each hook holds was not counted |
| F | Shell step writes to a named pipe or a Unix socket | not costed | a writer to a named pipe with no reader blocked until killed (3.1 s, measured) | rejected |

Where the step's 7.4 ms goes: a shell that does nothing costs 1.4 ms and `cat` alone costs 6.1 ms. A
step using only shell built-ins (`read` + `printf`) costs 3.5 ms for a 2 KB payload but 53 ms for a
60 KB one, so `cat` is the right tool.

What each option turns on:

| | B: file in an inbox | C: HTTP to the flusher | D: compiled helper | A: compile cache |
|---|---|---|---|---|
| Flusher not running | Files wait; delivered when it returns; capped | Connection refused: the event is **lost**, and the user sees a `hook failed` notice per action | as B | unchanged from today |
| Flusher hung | No effect on the agent: the step never contacts it | Each action waits up to the hook `timeout` | as B | unchanged |
| Very large payload | One file, capped by `ulimit -f` | Whole body crosses loopback (12.7 ms per MB measured) | as B | unchanged |
| Partial payload | Unparseable file is left while young, counted and dropped when old | Aborted request, counted | as B | n/a |
| 20 at once | 20 of 20 files intact at 2 KB and 300 KB, three runs each | 300 of 300 answered, 20 in flight | as B | today's write-lock contention |
| Another local account reading | Cannot: owner-only directory | Can, by **binding the port while the flusher is down** and receiving raw payloads; neither end can detect it | as B | n/a |
| Another local account injecting | Cannot | Can connect to the port; needs a secret in the URL, which then sits in `settings.json` | as B | n/a |
| On disk | Nothing raw (memory-backed inbox); see [§ 6](#6-secrets) | Nothing raw | as B | a cache of compiled code |
| New things to ship | None: `sh` and `cat` | A listener, a port, a URL secret, a D1 § 2.2 P-3 amendment | A binary per OS and CPU, a build and signing pipeline; ends "one file, no dependencies" | A directory |
| Needs | POSIX `sh`, `cat` | A harness with `type: "http"`; not available for `SessionStart` | toolchain per target | Node 22.1 or later (`https://nodejs.org/api/module.html`: the section is *"Added in: v22.1.0"*); the reporter supports Node 18 |

**Why B and not the cheaper-looking ones.** D saves a further 6 ms per action, 1.4% of today's cost,
and costs a binary distribution the project does not have. C starts no process, but on a host shared
between accounts the port is reachable by all of them, an HTTP hook cannot authenticate the listener,
and its failure mode with the flusher down is loss plus a visible error on every action; B's is a
queue. A is 5%. E reduces what the floor knows. F cannot meet "never blocks": a named pipe blocks its
writer when nothing reads, a payload above the pipe's atomic-write size interleaves with a concurrent
writer's, and a Unix socket needs `nc` or `socat`, which the installer does not require
(`install.js` `prereqs()` checks only `node`, `flock` and `crontab` on Linux, `launchctl` on macOS).

## 5. The chosen shape

**One rule: a hook delivers; the flusher interprets.** The flusher becomes the only process that reads a
light seat's payloads. It runs the same section a hook runs today, per payload, in delivery order.

### 5.1 The inbox

A directory, mode `0700`, holding one file per delivered payload. On Linux it is created by
`mkdtemp` under `/dev/shm` (memory-backed, random name, exclusive create), and reached through a
symlink `inbox` inside the seat's spool directory, which is already `0700`. The hook command names the
symlink. Another account can neither enter the directory, nor pre-create it (the name is random and
created exclusively), nor replace the link (it is inside an owner-only directory).

`ensureInbox()` runs at flusher start, on every flusher pass, and in the `SessionStart` delivery
([§ 5.3](#53-sessionstart-stays-a-node-process)): if the link resolves to a directory this account owns
with mode `0700`, it is kept, with whatever is waiting in it; otherwise a new one is made, the link is
swapped atomically, and `inbox_recreated` is counted.

### 5.2 The step

For each hook except `SessionStart`, the installer writes one shell-form command, with the seat's
inbox path and the hook's name filled in:

```sh
: fleet-reporter-light 1; exec 2>/dev/null; set -C; set -- <inbox>/*; [ $# -gt 2048 ] && exit 0; ulimit -f 16384; cat ><inbox>/<Hook>.$$; exit 0
```

Each part has one job:

| Part | Job |
|---|---|
| `: fleet-reporter-light 1` | A no-op the installer recognises the command by, as it recognises today's by parsing (`parseReporterCommand()`), with a form version |
| `exec 2>/dev/null` … `exit 0` | P-1 and P-2: no output, exit 0 on every path, including a missing inbox (measured: exit 0, nothing on stdout or stderr) |
| `set -C` | Refuses to write over an existing file, so a recycled pid never truncates a file the flusher may be reading |
| `set -- <inbox>/*; [ $# -gt 2048 ]` | The queue bound, with no process started: past 2,048 waiting files the step drops (measured: exit 0, nothing written) |
| `ulimit -f 16384` | The per-payload bound, 8 MiB in 512-byte blocks (the unit was checked under `dash` and under `bash --posix`); an over-size file is cut, and the flusher counts and drops it |
| `cat ><inbox>/<Hook>.$$` | The delivery. One file per event, named by hook and pid |

The hooks are registered **without `async`** and with `timeout: 5`. The harness then waits for each
step, which is what keeps a call's `PreToolUse` file older than its `PostToolUse` file.

The two bounds are proposals for D1 § 14: 2,048 files is about 100 s of a seat firing 20 events a
second with no flusher, against a supervisor that restarts it within 60 s; 8 MiB is above any payload
the fixtures or the harness's documented output limits suggest. Neither was derived from a measured
distribution of real payload sizes.

### 5.3 `SessionStart` stays a Node process

`SessionStart` runs `node <artifact> deliver SessionStart`, a new subcommand that: calls
`ensureInbox()`, respawns a dead flusher exactly as a hook does today (`maybeRespawnFlusher()`), writes
its own stdin into the inbox as a file, and exits 0. It interprets nothing.

It is the first hook of every session, and it is waited for, so the inbox exists before any shell step
of that session runs: after a reboot (a memory-backed inbox is gone), on a first install, and when
nothing else has started the flusher. It costs one Node start per session start, `/clear` and
compaction included, instead of one per action.

### 5.4 The drain

At the start of every pass, before its own index fold and before any of its own judgments
(`expireOpenFacts()`, `judgeSubagents()`), the flusher drains the inbox:

1. List the files. Sort by modification time in nanoseconds; break ties by lifecycle rank of the hook,
   then by name; and place a `PreToolUse` ahead of a `PostToolUse` or `PostToolUseFailure` carrying the
   same `tool_use_id` in the same batch. Ties are real: on the measuring host 2,000 files created back
   to back shared 197 distinct modification times.
2. For each file: read it, **unlink it**, parse it. An unparseable file younger than 2 s is left for the
   next pass (its writer may still be writing; its final modification time will be later than
   everything drained now). An unparseable older one is counted `inbox_unreadable` and dropped.
3. Run the existing hook section on the payload: `withSeatWriter` → `foldIndex` → `handleHook`, with
   the hook name from the file name. The section's stamp is the file's modification time, raised to
   the previous stamp of this drain if it is lower, so the drain's own events are monotonic.
4. A drain that finds the inbox at its bound counts `inbox_full_seen`, which raises `lossy`: the step
   cannot count what it dropped, so the flusher reports that drops were possible.

Unlink-before-interpret makes delivery **at most once**: a flusher that dies mid-drain loses at most the
one payload in its hands, which is the exposure a killed hook has today.

`event_time` is the hook's time, not the drain's. That is what the server needs: the fold applies
last-write-wins on `(event_time, seq_epoch, seq)` (`server/app/Fold/Ordering.php`). It does mean a
light seat's spool can hold a `context.sample` (written at once by the `statusline` process) ahead of
an older tool event (written at the next drain). D1 § 10.1 rule 4 already allows non-monotonic
`event_time` within a seat and says ordering falls back to `seq`; the amendment adds this cause to its
list.

### 5.5 What stays

The `hook` subcommand is unchanged and still interprets directly. Windows and macOS seats keep using it,
and so does any session whose settings have not yet been re-read. The seat write lock, the journal and
the spool are unchanged; the drain is one more section writer.

## 6. Secrets

**Today.** A hook holds the raw payload in memory only, and writes sanitized lines. D1 § 7 requires that
raw text never leaves the machine; P-6 requires that raw stdin is never logged. "Nothing raw on disk" is
a property of the code, not yet a numbered rule.

**In this design, on Linux.** The raw payload rests in one file in the memory-backed inbox from the
hook's write until the drain reads it: about a second once the flusher is woken by activity
([§ 9](#9-work-in-flight)), up to 10 s on the timer alone, and until the flusher returns if it is down,
bounded by the queue bound. It is never written to a disk by the reporter. Two exact qualifications:

- A host that swaps may write memory-backed pages to its swap device. The same is true of the raw
  payload in a hook process's memory today.
- The harness's own transcript, whose path every payload carries (`transcript_path`), is on disk in the
  same account. The inbox adds no reader who could not already read that.

Sanitization itself does not move or change: the same `sanitize()` and `buildDescriptor()` run on the
same fields, now in the flusher. The spool, the journal, the log and the wire carry exactly what they
carry today (measured: a payload carrying a token-shaped string, interpreted in a warm process,
produced no spool line containing it).

**Where it would not hold, and the alternative.** macOS and Windows offer an unprivileged account no
memory-backed directory (not verified on either; no such machine was available). An inbox there would be
an owner-only directory **on disk**, holding each raw payload for the same durations as above, and a
deleted file's blocks are not scrubbed. That is the operator's decision 2 and 3, and it is why this
design changes neither platform. The alternative that keeps raw payloads off disk on those platforms is
option C, with its port exposure.

## 7. What each platform would run

Platforms are the installer's (`install.js` `platformTable()`: `linux`, `darwin`, `win32`; anything
else is refused).

| | Supervisor today | Step after this design | Why |
|---|---|---|---|
| Linux | `crontab` + `flock`, every minute | Light step (14 hooks), `deliver` for `SessionStart`; opt-in first | `/dev/shm` and POSIX `sh` are present |
| macOS | `launchd`, `StartInterval 60` | **Unchanged** (`node … hook`) | No memory-backed inbox; nothing here was run on macOS |
| Windows | none: only a hook respawns the flusher | **Unchanged** (`node … hook`) | Shell form is Git Bash or PowerShell depending on the machine; no supervisor would restart a flusher for a step that cannot; D1 records Windows as unvalidated on a real seat |

## 8. Upgrade, rollback, and old and new together

- **Upgrade.** The artifact is replaced first; a flusher that can drain is restarted (the installer's
  existing restart); only then are the hook commands rewritten. A flusher that predates the drain never
  sees a light step.
- **Rollback.** Run the installer without the option: the commands go back to `node … hook`. The
  running flusher still drains what is waiting. Downgrading the artifact below the drain is refused
  while any light command is present in the profile's settings.
- **Old and new together.** The harness re-reads edited settings under live sessions, so one session
  can cross the change mid-call. Upgrade direction: `PreToolUse` interpreted at once by Node,
  `PostToolUse` drained later: correct. Rollback direction: a `PreToolUse` still waiting in the inbox
  when Node interprets its `PostToolUse` produces a synthesized pair, and the late open is closed by
  the turn-boundary reap; a `Stop` interpreted before a waiting `PostToolUse` reaps that call, and the
  late close is counted `tombstone_late_close`. Both exist today as counted, self-healing paths
  (D1 § 6.6, § 8.3). **This design does not defend against them**: the route is one settings rewrite
  per upgrade or rollback, the harm is one call shown open until the turn ends, and the defence is a
  second lock and a drain inside every Node hook.
- **Several seats on one account.** Each seat's inbox is under its own spool, so each command names its
  own; nothing is shared.

## 9. Work in flight

| Work | Effect of this design |
|---|---|
| card#15512 step 1, non-blocking registration | **Unnecessary on light seats.** The wait falls from seconds to the step's own, and `async` would give up the ordering § 5.2 relies on. Still wanted for macOS and Windows. That card's installer change and this one's both edit how hooks are written, so they must land in sequence; its branch held no commit when this was written, so the shape of its change was not read |
| card#15512 step 2, the guarded cron line | Unaffected; still needed |
| card#15511, bounded `sanitize()` time | **Becomes a prerequisite.** Sanitization moves into the one process every event passes through, so an unbounded run there stalls a seat's reporting rather than one hook |
| #647, the flusher wakes on spool activity | Still needed, and extended: the wake must also watch the inbox directory, or a light seat's events wait for the 10 s timer. With it, lateness stays about a second |
| Seat write lock contention between parallel hooks; a per-hook index fold | Gone on light seats: one interpreter |
| Option A, the compile cache | Unnecessary on light seats |

## 10. What could prove this wrong

| Hazard | Mechanism | The check that catches it |
|---|---|---|
| The memory-backed inbox is removed under a running seat | A login manager configured to remove a user's shared-memory files at full logout (recalled, **not verified** on any seat) | `inbox_recreated` on the heartbeat, raising `lossy`; the trial reads it over a day |
| `/dev/shm` is small or full (a container) | `cat` fails; the step exits 0; the event is lost silently | The flusher reads the inbox's free space each pass and counts `inbox_low_space` |
| The inbox path in `settings.json` and the flusher's spool disagree | The config's spool moved without the hooks step | The installer writes both in one run and its verify step compares them; `selftest` reports a mismatch |
| A flusher bug now affects every event | One interpreter | The equivalence test in [§ 12](#12-steps-and-tests); the trial on one seat |
| The interpretation cost in the flusher is higher on a real seat | The 3.1 ms figure used fixture payloads and a short journal | The trial records the flusher's processor time per hour before and after |
| The wait is not small enough | The step is waited for | The trial records it; `async` with the tie rule of § 5.4 is the fallback, at the cost of exact order |
| A step under `sh` variants | Only `dash` and `bash --posix` were run | The installer's selftest runs the step under the seat's own `sh` before wiring it |

**Deliberately not defended:** the mid-call crossover of § 8; two faults at once (a dead flusher and a
recycled pid for the same hook name inside one outage loses the newer event, in a state that is already
losing); a hostile process running as the seat's own account, which can already read the config token.

## 11. The population this covers

- **Hooks:** every file `ls fleet-reporter/fixtures/hooks/*.json` prints, which is the installer's own
  derivation (`hookSet()`). All but `SessionStart` take the light step.
- **Writers of the events tree:** `grep -n "withSeatWriter(" fleet-reporter/fleet-reporter.js`: the
  hook, the statusline, and the flusher's two sections. The drain is added to the flusher's.
- **Seats:** Linux seats whose operator opts in. The number of seats and their platforms were not read
  (this design ran nothing against a real seat's config).
- **Not covered:** `statusline`, macOS, Windows.

## 12. Steps and tests

**Step 1, shippable alone: the Linux trial.** The reporter gains `ensureInbox()`, the drain and the
`deliver` subcommand; the installer gains an opt-in option that writes the light commands on Linux and
is undone by running it without the option. No seat changes unless the option is used.

Tests, each seen to fail before it is trusted:

1. **Equivalence.** Every existing acceptance sequence is fed twice: through `hook`, and through the
   light step plus a one-pass flusher. The two spools must hold the same events in the same order with
   the same pairing, ids and times aside. Seen failing by draining in name order.
2. **Redaction.** The sanitizer's red fixtures go through the inbox; afterwards no file under the
   temporary home contains a fixture secret (`find … | xargs grep -l`, not a recursive grep), and the
   inbox is asserted to be on a memory-backed file system. Seen failing with an on-disk inbox.
3. **Never blocks or fails.** With no flusher, a stopped flusher, a missing inbox, a read-only inbox and
   a full queue: every step exits 0, prints nothing, and finishes within a bound; with the flusher back,
   everything delivered below the bound arrives.
4. **Twenty at once**, at 2 KB and 300 KB, with a drain running: every payload interpreted once.
5. **Partial and over-size files** are left, then counted and dropped, and never interpreted.
6. **Installer round trip** in a temporary home: wire, re-wire, unwire; everything outside the
   reporter's entries is byte-identical (`checkPreserved()`).
7. **Cost.** The measuring script of § 15 is re-run; the step and the drain are each held to a stated
   ceiling.

**First real use:** one sandbox seat for a day, compared with its own previous day on processor time
per hour, `tombstone_late_close`, synthesized pairs, `inbox_recreated`, `inbox_full_seen` and the wait
per step. **Step 2:** make it the Linux default. **Step 3:** the operator's decision for macOS and
Windows.

## 13. Which documents change

With the build PR, not with this file:

- `docs/design/EVENT-SCHEMA.md` (D1): § 2.1 (the `deliver` subcommand, the inbox); § 2.2 (a rule that
  raw stdin rests only in the inbox, memory-backed and owner-only, and is deleted on read; P-5 restated
  for the step); § 9.3 (the four `inbox_*` counters); § 10.1 rule 4 (the drain as a cause of
  non-monotonic `event_time`); § 11.1 (the inbox in the layout); § 14 (the two bounds, the 2 s age, the
  5 s timeout); § 13 (the tests above).
- `docs/design/REPORTER-INSTALL.md` and `fleet-reporter/INSTALL.md`, `INSTALL-LINUX.md`, `README.md`,
  `UPDATES.md`: the option, the upgrade order, the rollback.

## 14. Seen in passing

- **`statusline` starts Node on every render it is wired for**: 385–389 ms of processor time each in the
  earlier run. It is outside this card (it must print, so it cannot be a bare delivery) and would be the
  largest remaining per-event cost on a light seat that wraps its status line.
- **Windows has no supervisor** (`platformTable()`: `supervisor: 'none'`), so its flusher is restarted
  only by a hook. Any future lighter step there needs one first.

## 15. How the figures were taken

Throwaway scripts in a scratch directory, a temporary home, nothing installed; no real seat's reporter,
flusher, config, settings or crontab was touched. Not committed.

- **Processor time and wait per step:** each command started with the payload on a pipe and reaped with
  `wait4`; processor time is user + system from its resource usage, wait is start to exit. Commands
  were shuffled within each of 25 rounds. The Node hook ran 6 times (each took about 10 s at that load).
- **Interpretation:** a copy of `fleet-reporter.js` with its internal section functions exported, one
  process, 200 `PreToolUse`/`PostToolUse` pairs of fixture shape through `withSeatWriter` → `foldIndex`
  → `handleHook`, each payload round-tripped through JSON; `process.cpuUsage()` over the loop.
  With a 1 MB `tool_response`: 12.3 ms per event.
- **HTTP:** a Node listener on loopback that reads and parses each body, a Node client in a second
  process; the listener's `process.cpuUsage()` per request and the client's round trip.
- **Twenty at once:** 20 concurrent steps, each payload then parsed back.

## 16. Not verified

- No Claude Code session was run. Every harness claim is from its documentation; an HTTP hook, the
  shell-form step under the real harness, and the settings file watcher were not exercised.
- Nothing was run on macOS or Windows. The statements about memory-backed directories there, about
  macOS's `sh`, and about a PowerShell step's cost are unverified.
- The login-manager cleanup of `/dev/shm` is recalled, not sourced, and was not observed.
- The harness's cost to send an HTTP hook, and to start a `command` hook, were not measured; the second
  is common to every option but C.
- The share of events each hook holds, and the real distribution of payload sizes, were not measured,
  so option E has no figure and the two bounds are proposals.
- All timings are from one host at a load average of 80 to 102 on 4 cores. Absolute values on a quiet
  host are unknown; only the ratios are claimed.
- A shared-file append was tried as a comparison for "20 at once" and the trial was badly built (it
  wrote the payload and its newline separately), so no figure from it is used.
- card#15512's and card#15511's changes were not read: their branches held no commit.
- Whether a seat's `sh` could be something other than `dash` or `bash` was not surveyed.
