# card#15513 — design: a much lighter reporter step for each agent action

**What this file is.** A design for the operator to approve or refuse. Nothing here is built. It owns the
*choice between shapes* and the *measurements it rests on*; it owns no rule. Each rule it would add is an
amendment to the document that owns the surface ([§ 13](#13-which-documents-change)), and those land with
the build PR that makes them true, never with this file. When the build has landed, or the design is
refused, this file is history.

**Revised after an independent review** found eight defects in the first version's details. Each was
checked against the code and each was right; [§ 17](#17-what-the-review-changed) lists them and where
they are closed.

---

## Summary for the operator

**What happens today.** Every time an agent does something (runs a command, reads a file, finishes a
turn), the reporter starts a whole Node program to write one short note. Starting that program is almost
all of the cost: about 0.4 seconds of processor time per action. A second reporter program, the flusher,
is already running all the time on every seat.

**What would change.** For most actions, the step would no longer start Node. It would be one small
shell line that drops the action's details into a private tray held in memory and exits. The flusher
picks the tray up and does the work the Node program does today: it reads the details, strips secrets,
and writes the notes. The floor is meant to show the same; the trial checks this.

**Expected saving.** For this step only, measured on the same very busy machine: about 445 milliseconds
of processor time per action becomes about 7, plus about 3 in the flusher. That is 96 to 97% less for
the step.

**What is not improved.**

- Session start, `/clear` and compaction each still start Node once.
- The status line still starts Node each time it is drawn, on seats that use the reporter's status line.
- The agent still waits for the step: about 0.2 seconds on a very busy machine, against several seconds
  today. Running the step without waiting was measured on card#15512 and puts notes out of order, so it
  is not available.
- Notes reach the floor about a second after the action only once two pending changes are in (the
  flusher waking on activity, and that wake also watching the tray). Without them, up to ten seconds.

**How secrets are protected.** Today the raw details exist only in the memory of the Node program, and
secrets are stripped before anything is written. In this design the raw details wait in a file in a
memory-backed folder that only the seat's own account can open, and the flusher deletes each file as it
reads it. **Raw details could reach disk if the machine runs short of memory**: the system may then
move memory to its swap space on disk. That is also true of the Node program's memory today, and no
option examined avoids it. The memory-backed folder exists on Linux only, so **macOS and Windows keep
today's step**.

**What could go wrong.**

- If the flusher stops, notes wait in the tray. If the flusher freezes while still running, notes also
  wait; once 128 are waiting, each action goes back to starting Node (today's cost), and that Node
  program replaces a frozen flusher after 90 seconds, as it does today. Past a hard limit, notes are
  dropped and the seat shows a badge.
- If the memory-backed folder is not there (after a restart, or because the system removed it when the
  account logged out), each action runs today's Node step instead, so nothing is lost but nothing is
  saved until the folder is back. Notes that were waiting in a removed folder are lost, and the seat
  shows a badge.
- The flusher becomes the only program that understands the notes, so a flusher bug affects every note.
- At the moment of an upgrade or rollback, one action can show as still running until the agent's turn
  ends.
- This is more moving parts than today. [§ 5.8](#58-is-this-too-much-mechanism) counts them and names
  the smaller design.

**What you are asked to decide.**

1. **Approve this shape for Linux seats, as a trial on one sandbox seat first?** Recommended: yes, after
   its two prerequisites have landed (card#15511 and #647).
2. **Where the raw details wait.** Recommended: the memory-backed folder, accepting that raw details can
   reach swap when memory is short, as they can today. The alternative is an ordinary private folder on
   disk: a smaller design with the same saving, which would also work on macOS, but every action's raw
   details would be written to disk for about a second (longer while the flusher is stopped) and a
   deleted file is not scrubbed.
3. **macOS and Windows.** Recommended: leave them as they are until the Linux trial has a result.
4. **A trial that is switched on per seat.** The reporter's install guide says new functionality ships
   enabled with no per-seat switch. Recommended: allow this one exception for the trial, then make it
   the default on every Linux seat that has the memory-backed folder.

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
| Which seat this is | No: it is the `--config` path the installer wrote into the command | The tray path the installer writes into the command |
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
- **An HTTP hook can carry a secret in a header** taken from an environment variable
  (`headers`, `allowedEnvVars`), so it need not sit in the URL.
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
| B | **Shell step drops a file in a private tray; the flusher interprets** | first form: 7.4 ms step + 3.1 ms interpretation = 10.5 ms. Revised form (§ 5.2's delivery path), re-measured at load 131: 6.9 ms + 3.1 ms = 10.0 ms | 130–220 ms median across the runs (a shell that does nothing took 13–30 ms in the same runs; at load 45–60 the earlier run's shell + `cat` waited 40–60 ms) | 2.2–2.4% |
| B′ | B, delivering under a temporary name and renaming | 9.5 ms + 3.1 ms = 12.6 ms (the `mv` is a second process) | 161 ms median | 2.8% |
| C | HTTP hook posts to the flusher on loopback | no process; 2.0 ms receive (0.9 ms on a kept-alive connection) + 3.1 ms = about 5 ms in the flusher. The harness's own cost to send is not measured | 45 ms median round trip from a Node client; the harness's client was not exercised | about 1%, plus the unmeasured send |
| D | Small compiled helper writes the file | 1.3 ms + 3.1 ms = 4.4 ms | 34 ms median | 1.0% |
| E | Register fewer hooks | today's cost times the share of events kept | unchanged per event | **not evaluated**: the share each hook holds was not counted, so this option is neither recommended nor dismissed. It combines with any other row |
| F | Shell step writes to a named pipe or a Unix socket | not costed | a writer to a named pipe with no reader blocked until killed (3.1 s, measured) | rejected |

Where the step's 7.4 ms goes: a shell that does nothing costs 1.4 ms and `cat` alone costs 6.1 ms. A
step using only shell built-ins (`read` + `printf`) costs 3.5 ms for a 2 KB payload but 53 ms for a
60 KB one, so `cat` is the right tool.

What each option turns on:

| | B: file in a tray | C: HTTP to the flusher | D: compiled helper | A: compile cache |
|---|---|---|---|---|
| Flusher not running | Files wait; delivered when it returns; bounded | Connection refused: the event is **lost**, and the user sees a `hook failed` notice per action | as B | unchanged from today |
| Flusher frozen | The agent is not held; events wait; § 5.5 says how it is replaced | Each action waits up to the hook `timeout` | as B | unchanged |
| Very large payload | One file, cut at 2 MiB by `ulimit -f` and then dropped, counted | Whole body crosses loopback (12.7 ms per MB measured) | as B | unchanged |
| Partial payload | Parsed strictly before it is removed: left while young, counted and dropped when old, never interpreted | Aborted request, counted | as B | n/a |
| 20 at once | 20 of 20 files intact at 2 KB and 300 KB, three runs each | 300 of 300 answered, 20 in flight | as B | today's write-lock contention |
| Another local account reading | Cannot: the tray's whole path is closed to other accounts (§ 5.1) | Can, by **binding the port while the flusher is down** and receiving raw payloads; neither end can detect it | as B | n/a |
| Another local account injecting | Cannot | Can connect to the port unless every request carries a secret header, which the harness supports | as B | n/a |
| On disk | Nothing raw in a file system on disk; swap is possible, as today ([§ 6](#6-secrets)) | Nothing raw | as B | a cache of compiled code |
| New things to ship | None: `sh` and `cat` | A listener, a port, a URL secret, a D1 § 2.2 P-3 amendment | A binary per OS and CPU, a build and signing pipeline; ends "one file, no dependencies" | A directory |
| Needs | POSIX `sh`, `cat` | A harness with `type: "http"`; not available for `SessionStart` | toolchain per target | Node 22.1 or later (`https://nodejs.org/api/module.html`: the section is *"Added in: v22.1.0"*); the reporter supports Node 18 |

**Why B and not the cheaper-looking ones.** D saves a further 6 ms per action, 1.4% of today's cost,
and costs a binary distribution the project does not have. C starts no process, but on a host shared
between accounts the port is reachable by all of them, an HTTP hook cannot authenticate the listener,
and its failure mode with the flusher down is loss plus a visible error on every action; B's is a
queue. It also cannot serve `SessionStart`, and a frozen listener holds each action for the hook's
timeout. A is 5%. E was not evaluated. B′ buys nothing a strict parse does not already give (§ 5.4) and
costs a second process. F cannot meet "never blocks": a named pipe blocks its
writer when nothing reads, a payload above the pipe's atomic-write size interleaves with a concurrent
writer's, and a Unix socket needs `nc` or `socat`, which the installer does not require
(`install.js` `prereqs()` checks only `node`, `flock` and `crontab` on Linux, `launchctl` on macOS).

## 5. The chosen shape

**One rule: a hook delivers; the flusher interprets.** While a seat's tray exists, the flusher is the
only process that reads its payloads. It runs the section a hook runs today, per payload, in delivery
order. **When the tray does not exist, the step runs today's hook**, so absence costs the saving and
never an event.

### 5.1 The tray

A directory `/run/user/<uid>/fleet-reporter/<seat_id>/`, mode `0700`. Not `/dev/shm`: that directory is
world-writable (`1777` on the measuring host), so if a tray there were removed, another account could
create the same name and receive raw payloads. `/run/user` is owned by root and not writable by others
(`755 root`), and `/run/user/<uid>` is `0700` and owned by the account, so no other account can create
anything on the tray's path. On the measuring host it is `tmpfs`
(`findmnt -no FSTYPE /run/user/$(id -u)`).

**Eligibility, checked and not assumed.** The installer wires the light step only if `/run/user/<uid>`
exists, is owned by the account, is mode `0700`, and reports the `tmpfs` file-system type; otherwise it
refuses light mode by name and wires today's hooks. The flusher repeats the check at start and whenever
it creates the tray. If it fails there, the flusher removes the tray and counts `inbox_not_memory`;
with no tray, every step runs today's hook.

`ensureInbox()` runs at flusher start, on every pass, and in `deliver`. A tray created where this
flusher had already seen one is counted `inbox_lost`, which raises `lossy`: files may have been waiting
in the one that vanished. A first creation, after an install or a restart of the machine, counts
nothing.

**Swap.** `tmpfs` pages can be written to swap, and the measuring host has swap in use
(`cat /proc/swaps`). So the true statement is: the reporter writes no raw payload to a file system on
disk; the kernel may write it to swap under memory pressure. A hook process's heap is swappable in the
same way today. Nothing examined avoids it: a pipe, a socket and a listener's buffers are all ordinary
memory, and locking memory against swap is not available to a shell step. Delivering less raw data
would narrow it, but selecting fields from JSON needs a parser, and the only one guaranteed on a seat is
Node.

### 5.2 The step

For each hook except `SessionStart`, the installer writes one shell-form command. `<tray>`, `<js>` and
`<cfg>` are absolute paths; `<cfg>` is the seat's ` --config <path>` or nothing, as today.

```sh
: fleet-reporter-light 1; exec 2>/dev/null; D='<tray>'; [ -O "$D" ] || { node '<js>' hook <Hook><cfg>; exit 0; }; set -C; set -- "$D"/*; [ $# -gt 128 ] && { node '<js>' deliver <Hook><cfg>; exit 0; }; ulimit -c 0; ulimit -f 4096; cat >"$D/<Hook>.$$"; exit 0
```

| Part | Job |
|---|---|
| `: fleet-reporter-light 1` | A no-op the installer recognises the command by, with a form version |
| `exec 2>/dev/null` … `exit 0` | P-1 and P-2: no output and exit 0 on every path (measured for: delivered, tray missing, tray not owned, over-size payload) |
| `[ -O "$D" ] \|\| { node … hook …; }` | The tray must exist and be owned by this account, or the step is today's hook. Measured against a directory owned by another account: exit 0, nothing written there |
| `set -C` | Never writes over an existing file, so a recycled pid cannot truncate a file the flusher is reading |
| `[ $# -gt 128 ] && { node … deliver …; }` | 128 files waiting means the flusher is not draining. The step then starts Node, which checks the flusher's lock and replaces a dead or frozen flusher exactly as a hook does today (`maybeRespawnFlusher()`), enforces the hard bounds, and delivers the payload behind the others |
| `ulimit -c 0` | A `cat` killed for exceeding the size limit leaves no core file holding the payload (measured: none) |
| `ulimit -f 4096` | 2 MiB per payload, in 512-byte blocks (unit checked under `dash` and `bash --posix`); an over-size file is cut, and the drain counts and drops it |
| `cat >"$D/<Hook>.$$"` | The delivery: one file per event |

**The command can never be a shell syntax error.** `sh` exits 2 on one, and exit 2 blocks a tool call.
The installer refuses light mode unless each path matches `^[A-Za-z0-9_./:@+-]+$` (the rule its cron
line already uses, `CRON_SAFE`), writes each inside single quotes, and runs the finished command once
under the seat's `sh` with an empty payload, requiring exit 0 and no output, before writing it.

Registered **without `async`**, with `timeout: 5`. card#15512 measured that `async` hooks break order
(2 of 10 pairs matched with 20 at once) and pile up processes, so waiting for the step is the only
route to correct order, and this design is the only route to a short wait.

**Bounds.** Below 128 waiting files the shell bounds the tray at 128 × 2 MiB = 256 MiB in the worst
case. Above it, every delivery is by Node, which refuses and counts `inbox_dropped` (raising `lossy`)
past 2,048 files or 64 MiB in total. The file system's own size limit is the last bound. All four
numbers are proposals for D1 § 14; real payload sizes were not measured.

### 5.3 `SessionStart`, and `deliver`

`SessionStart` runs `node <js> deliver SessionStart`. `deliver` calls `ensureInbox()`, replaces a dead
or frozen flusher as a hook does today, enforces the hard bounds, and writes its stdin into the tray.
If the tray cannot be created it runs the `hook` path instead. It interprets nothing otherwise.

This keeps a Node start at every session start, `/clear` and compaction. It is there so that a session
starting after a restart of the machine finds the flusher and the tray ready, and as a second
recovery point beside the 128-file rule.

### 5.4 The drain

**When.** Once at flusher start, **before** the `reporter_restart` reap in `flusherMain()`: that reap
closes every call opened before the flusher started, and completions waiting in the tray must be
applied first. Then at the start of every pass, before the flusher's own fold and judgments. Then on
every wake from a watch on the tray ([§ 9](#9-work-in-flight)).

**Config.** `flusherMain()` loads the config once today, while `INSTALL.md` promises that
`set-descriptors` takes effect at *"the next tool call … and nothing restarts"*, because every hook
reads the config. The drain keeps the promise: it re-reads the config when the file's modification
time or size has changed, and interprets with what it read. When `enabled` is `false` the drain deletes
waiting files without interpreting them, which is what a hook does today.

**Each pass of the drain:**

1. List the files. Sort by modification time in nanoseconds; break ties by lifecycle rank of the hook,
   then by name; and place a `PreToolUse` ahead of a `PostToolUse` or `PostToolUseFailure` carrying the
   same `tool_use_id`. Ties are real: 2,000 files created back to back on `tmpfs` shared 197 distinct
   modification times.
2. For each file: read it and **parse it strictly, before unlinking**. Strict means `JSON.parse`
   succeeds, the value is an object, and its `hook_event_name` equals the hook in the file's name.
   `parsePayload()` is never used here: it returns `{}` for broken input, and `{}` as a `PostToolUse`
   has no `tool_use_id`, so `matchClose()` falls through to its sole-open rule and closes whatever
   single call is running.
   - Passes: unlink, then interpret.
   - Fails, and the file is younger than 2 s: leave it. Its writer may not have finished; a JSON object
     is not valid until its last byte, so a partial file can never pass.
   - Fails, and older: unlink, count `inbox_unreadable`. Never interpreted.
3. Interpret: `withSeatWriter` → `foldIndex` → `handleHook`, with **one delivery time** for the whole
   section.

**One delivery time.** The file's modification time (raised to this drain's previous one if lower) is
the section's clock, and everything inside the section reads that clock and no other. Today
`journal()` stamps each record with its own `now()`, and `touchSession()` passes `now()` to the index.
Left alone, every record of a drained batch would carry the drain's time: a call's fallback duration
would be near zero, two `/clear` signals minutes apart would land inside the pairing windows
(`K.CLEAR_PAIR_MS`, `K.CLEAR_GAP_MS`), and the subagent-idle rule (`K.SUBAGENT_IDLE_MS`) would see a
hook "just now". So the section clock becomes a parameter of the section, and `journal()`, the index
application and the emitter take it from the section. The population is every clock read reachable
from `handleHook()`; `grep -n "now()" fleet-reporter/fleet-reporter.js` lists the candidates and the
build walks each. Two exceptions stay on the wall clock on purpose: the spool bucket a line is placed
in, and lock ages. A context sample whose own time is later than the event's is not used
(`readSample()`), and is counted, as a stale one is today.

Unlink-then-interpret is **at most once**: a flusher that dies between the two loses that one payload,
the exposure a killed hook has today.

`event_time` is therefore the hook's time. The server's fold applies last-write-wins on
`(event_time, seq_epoch, seq)` (`server/app/Fold/Ordering.php`), so that is what it needs. A light
seat's spool can then hold a `context.sample` ahead of an older tool event; D1 § 10.1 rule 4 already
allows non-monotonic `event_time` within a seat, and the amendment adds this cause.

### 5.5 Recovery when the flusher is not draining

| State | Today | In this design |
|---|---|---|
| Flusher dead | Any hook starts one once the lock is 90 s old; cron within 60 s | Cron within 60 s; `deliver` at a session start; any step once 128 files wait |
| Flusher alive but frozen (holds the cron `flock`, so cron does nothing) | Any hook replaces it once the lock is 90 s old | `deliver` at a session start; any step once 128 files wait. Until then events wait, they are not lost |
| Flusher cannot start at all | Hooks spool to disk up to 32 MiB; nothing is sent | The tray fills to its hard bound; then drops, counted |

The difference is the frozen flusher on a quiet seat: fewer than 128 events and no session start means
its events wait until one of those happens. They arrive late and in order.

### 5.6 What stays

The `hook` subcommand is unchanged and interprets directly. It runs on macOS and Windows, on any Linux
seat that is not eligible, and from the light step whenever the tray is absent. The seat write lock,
the journal and the spool are unchanged; the drain is one more section writer.

### 5.7 The switch

The installer's option records `light_hooks: true` in the seat's config, and every later installer run
follows the config, so a run without the option does not end the trial; only an explicit off does.
Uninstall removes the light commands and deletes the tray.

### 5.8 Is this too much mechanism?

The review's findings added: an eligibility check, an ownership test, a fall-back to today's hook, a
strict parse, a section clock threaded through the journal, a drain before the restart reap, a config
re-read, a 128-file rule and a watch on the tray. That is nine pieces for one shell line.

Five of them (strict parse, section clock, drain before the reap, config re-read, recovery rule) follow
from the one decision that produces the saving: interpretation moves out of the hook. Any design that
avoids them keeps interpretation in the per-action process, which needs a JSON parser and the
reporter's logic there, which is Node, which is the cost. No smaller design gets most of the saving
without them.

The other four exist only because the tray is memory-backed. **The smaller design is the same shape
with the tray as a `0700` directory inside the seat's spool on disk**: it always exists and is always
owned by the account, so there is no eligibility check, no ownership test, no fall-back for a missing
tray, no loss at logout, and it would run on macOS unchanged. Its saving is the same. Its price is
decision 2: every action's raw payload is written to disk for about a second.

## 6. Secrets

**Today.** A hook holds the raw payload in its process memory and writes sanitized lines. D1 § 7
requires that raw text never leaves the machine; P-6 that raw stdin is never logged. "Nothing raw in a
file" is a property of the code, not yet a numbered rule.

**In this design.** The raw payload rests in one file in the tray from the hook's write until the drain
reads it: about a second with the tray watched, up to 10 s on the timer alone, and until the flusher
returns if it is not draining, within the bounds of § 5.2. Exactly:

- It is not written to a file system on disk by the reporter. The check that the tray is `tmpfs` is
  made at install and at run time (§ 5.1).
- It may be written to swap by the kernel under memory pressure, as a hook's memory may be today.
- No core file of the delivering `cat` is written (`ulimit -c 0`).
- No other account can read it, create the tray, or stand in for it (§ 5.1).
- The harness's own transcript, whose path every payload carries, is on disk in the same account.

Sanitization does not change: the same `sanitize()` and `buildDescriptor()` on the same fields, in the
flusher. Measured: a payload carrying a token-shaped string, interpreted in a warm process, produced no
spool line containing it.

**Where it does not hold.** macOS and Windows: no memory-backed directory is assumed available to an
unprivileged account (not verified; no such machine was available). They are unchanged. The on-disk
tray of § 5.8 is the alternative, with its stated price; option C is the other, with its port exposure.

## 7. What each platform would run

Platforms are the installer's (`install.js` `platformTable()`: `linux`, `darwin`, `win32`; anything
else is refused).

| | Supervisor today | Step after this design | Why |
|---|---|---|---|
| Linux, eligible (§ 5.1) | `crontab` + `flock`, every minute | Light step for 14 hooks, `deliver` for `SessionStart` | `/run/user/<uid>` is a private `tmpfs`; POSIX `sh` and `cat` are present |
| Linux, not eligible | same | **Unchanged** (`node … hook`), refused by name | No private memory-backed directory |
| macOS | `launchd`, `StartInterval 60` | **Unchanged** | No memory-backed tray; nothing here was run on macOS |
| Windows | none: only a hook respawns the flusher | **Unchanged** | Shell form is Git Bash or PowerShell depending on the machine; D1 records Windows as unvalidated on a real seat |

## 8. Upgrade, rollback, and old and new together

- **Upgrade.** The artifact is replaced first and the flusher restarted (the installer's existing
  restart); only then are the hook commands rewritten. Until the new flusher has made the tray, a light
  step finds none and runs today's hook.
- **Rollback.** An explicit off: the config key is cleared, the commands go back to `node … hook`, the
  running flusher drains what is waiting, and the tray is deleted when empty.
- **An older installer run on a light seat** does not recognise the light commands. It adds its own
  `node … hook` entries beside them and installs its older artifact, whose flusher does not drain. The
  seat then reports once, through the Node hooks, while the light steps fill a tray nobody reads, up to
  the 128-file rule, after which each step also starts Node. **This design cannot prevent it**: the
  older installer is already shipped. What it does: `UPDATES.md` names the explicit off as the step
  before any downgrade; the older artifact has no `deliver`, so the over-128 branch does nothing and
  exits 0. One harm remains and is stated rather than hidden: once that tray is gone (a restart of the
  machine), each light step falls back to `node … hook` beside the older installer's own entry, and
  every event is reported twice until the light commands are removed.
- **Old and new together.** The harness re-reads edited settings under live sessions, and a tray can
  appear or vanish under one, so a session can cross between the two interpreters mid-call. Node first,
  tray second is correct. Tray first, Node second: a `PreToolUse` still waiting when Node interprets its
  `PostToolUse` gives a synthesized pair, and the late open is closed by the turn-boundary reap; a
  `Stop` interpreted before a waiting `PostToolUse` reaps that call and the late close is counted
  `tombstone_late_close`. Both are counted, self-healing paths today (D1 § 6.6, § 8.3). **Not
  defended**: the route is one crossing per upgrade, rollback or tray loss, the harm is one call shown
  open until the turn ends, and the defence is a second lock and a drain inside every Node hook.
- **Several seats on one account.** Each seat's tray is named by its `seat_id`; nothing is shared.

## 9. Work in flight

| Work | Relation to this design |
|---|---|
| card#15511, bounded `sanitize()` time | **Prerequisite.** Sanitization moves into the one process every event passes through, so an unbounded run there stalls a seat's reporting rather than one hook |
| #647, the flusher wakes on spool activity | **Prerequisite, and extended in step 1.** #647 as written watches the spool for bucket files only (`watchSpool()`, `BUCKET_RE`); it does not watch the tray. Step 1 adds a second watch, on the tray, which starts a drain. Without #647 a drained event still waits for the 10 s send; without the tray watch it waits up to 10 s to be drained |
| card#15512, non-blocking registration | **Ruled out by its own measurement**: `async` hooks matched 2 of 10 pairs with 20 at once and piled up processes. This design is therefore the only route to agents not waiting seconds, on Linux. macOS and Windows keep the wait |
| card#15512, the guarded cron line | Unaffected; still needed |
| Seat write lock contention between parallel hooks; a per-hook index fold | Gone while a tray exists: one interpreter |
| Option A, the compile cache | Not needed on light seats |

## 10. What could prove this wrong

| Hazard | Mechanism | The check that catches it |
|---|---|---|
| `/run/user/<uid>` is removed under a running seat | The login manager removes it when the account's last login session ends; whether agents left running in a terminal multiplexer keep it alive was **not verified** | No loss of new events: every step runs today's hook. Waiting files are lost: `inbox_lost`, raising `lossy`. The saving is lost until the next login: the heartbeat carries whether the tray exists, and the trial reads it over a day |
| The tray is on something other than `tmpfs` | An unusual system | The eligibility check, at install and at run time |
| The tray's file system fills | Its size limit is reached | `cat` fails, the step exits 0, the event is lost silently; the flusher reads the tray's free space each pass and counts `inbox_low_space`, raising `lossy` |
| The tray path in `settings.json` and the flusher's disagree | The `seat_id` changed without the hooks step | Both are derived from the config by one function; the installer's verify step and `selftest` compare them |
| A flusher bug now affects every event | One interpreter | The equivalence test in [§ 12](#12-steps-and-tests); the trial on one seat |
| Interpretation costs more on a real seat | The 3.1 ms figure used fixture payloads and a short journal | The trial records the flusher's processor time per hour before and after |
| The wait is not small enough | The step is waited for, and nothing else is available | The trial records it. There is no fallback: `async` is ruled out |
| A payload over 2 MiB is ordinary | Sizes were not measured | `inbox_unreadable` on the trial seat; the bound is then raised |
| A step under other `sh` variants | Only `dash` and `bash --posix` were run | The installer runs the finished command under the seat's own `sh` before wiring it |

**Deliberately not defended:** the crossing of § 8; a dead flusher together with a recycled pid for
the same hook name (the newer event is refused by `set -C`, in a state already bounded by the 128-file
rule); a process running as the seat's own account, which can already read the config token; root.

## 11. The population this covers

- **Hooks:** every file `ls fleet-reporter/fixtures/hooks/*.json` prints (the installer's own
  derivation, `hookSet()`). All but `SessionStart` take the light step.
- **Writers of the events tree:** `grep -n "withSeatWriter(" fleet-reporter/fleet-reporter.js`: the
  hook, the statusline, and the flusher's two sections. The drain is added to the flusher's, and a
  further call site is added ahead of the restart reap.
- **Clock reads inside a section:** `grep -n "now()" fleet-reporter/fleet-reporter.js`, walked from
  `handleHook()` (§ 5.4).
- **Readers of the config in the flusher:** every use of `config` after `flusherMain()`'s one load;
  the drain's re-read covers interpretation only, and the lanes' transport keys keep today's behaviour.
- **Seats:** eligible Linux seats. How many seats there are, and which are eligible, was not read: this
  design ran nothing against a real seat's config.
- **Not covered:** `statusline`, macOS, Windows, ineligible Linux seats.

## 12. Steps and tests

**Before step 1:** card#15511 and #647 have landed. Step 1 is not shippable without them, and is not
"alone" in that sense.

**Step 1: the Linux trial.** In one reporter release: `ensureInbox()` with the eligibility check, the
drain (strict parse, section clock, config re-read, the drain before the restart reap), the watch on
the tray, the `deliver` subcommand, the `inbox_*` counters; and in the installer, the `light_hooks`
switch, the path validation, the dry run of the command, and uninstall's removal of the tray. No seat
changes unless the switch is turned on.

Tests, each seen to fail before it is trusted:

1. **Equivalence.** Every existing acceptance sequence is fed twice, through `hook` and through the
   light step plus a flusher, and the two spools must hold the same events, order, pairing and
   durations, ids aside. Run both one payload per drain and **many payloads in one drain**, with the
   deliveries minutes apart on the test clock: seen failing with `journal()` on its own clock.
2. **A broken file closes nothing.** With one call open, an empty file, a cut file and a file of `{}`
   named `PostToolUse.*` are drained: the call is still open. Seen failing with `parsePayload()`.
3. **A file still being written is not lost.** A writer holds a tray file open and half-written across
   a drain, then finishes: the event arrives once. Seen failing with unlink-before-parse.
4. **A restart loses no completion.** A call is opened, the flusher stopped, the completion delivered,
   the flusher started: the call closes `completed`, not `reporter_restart`. Seen failing with the
   drain after the reap.
5. **Config takes effect at the next action.** `set-descriptors none`, then one action, with no
   restart: the event carries no descriptor. `enabled: false`: waiting files are deleted, nothing is
   emitted. Seen failing with the config loaded once.
6. **Recovery.** With the flusher stopped by signal (a process the test started), 129 deliveries: the
   129th starts `deliver`, and after the lock is 90 s old on the test clock a new flusher owns the
   seat and everything delivered arrives in order.
7. **Redaction.** The sanitizer's red fixtures go through the tray; afterwards no file under the
   temporary home contains a fixture secret (`find … | xargs grep -l`, not a recursive grep), no core
   file exists, and the tray reports `tmpfs`. Seen failing with a tray on disk.
8. **Ownership.** With the tray path pointing at a directory owned by another account, or absent: the
   step writes nothing there and today's hook runs.
9. **Never blocks, never exits non-zero, never prints**, for: delivered, tray missing, tray not owned,
   tray read-only, over-size payload, 128 waiting, hard bound reached, no `node` on `PATH`.
10. **Twenty at once**, at 2 KB and 300 KB, with a drain running: every payload interpreted once.
11. **No false badge.** A first install and a start after the tray's parent was emptied raise no
    `lossy`; a tray removed under a running flusher does.
12. **Installer round trip** in a temporary home: on, re-run without the option (still on), explicit
    off, uninstall (tray gone); everything outside the reporter's entries byte-identical
    (`checkPreserved()`); a path with a quote or a space is refused before anything is written.
13. **Cost.** The measurement of § 15 is re-run; the step and the drain are each held to a ceiling.

**First real use:** one sandbox seat for a day, compared with its own previous day on processor time
per hour, the wait per step, `tombstone_late_close`, synthesized pairs, the `inbox_*` counters, and
whether the tray survived the day. **Step 2:** the default on eligible Linux seats. **Step 3:** the
operator's decision for macOS and Windows.

## 13. Which documents change

With the build PR, not with this file:

- `docs/design/EVENT-SCHEMA.md` (D1): § 2.1 (the `deliver` subcommand, the tray); § 2.2 (a rule on where
  raw stdin may rest, with the swap qualification; P-5 restated for the step); § 2.3 (recovery, § 5.5);
  § 3.1 (`light_hooks`; the config is re-read by the drain); § 8.3 (the drain precedes the restart
  reap); § 9.3 (the `inbox_*` counters and which raise `lossy`); § 10.1 rule 4; § 11.1 (the tray in the
  layout) and § 11.2 (the section clock); § 14 (128, 2 MiB, 2,048, 64 MiB, 2 s, 5 s); § 13 (the tests).
- `docs/design/REPORTER-INSTALL.md`, `fleet-reporter/INSTALL.md`, `INSTALL-LINUX.md`, `README.md`,
  `UPDATES.md`: the switch, eligibility, the upgrade order, the explicit off before a downgrade, and the
  sentence *"New functionality ships enabled, with no per-seat opt-in"*, which the trial is an exception
  to (decision 4).

## 14. Seen in passing

- **`statusline` starts Node on every render it is wired for**: 385–389 ms of processor time each in the
  earlier run. It is outside this card (it must print, so it cannot be a bare delivery) and would be the
  largest remaining per-event cost on a light seat that wraps its status line.
- **Windows has no supervisor** (`platformTable()`: `supervisor: 'none'`), so its flusher is restarted
  only by a hook. Any future lighter step there needs one first.
- **`matchClose()`'s sole-open rule closes the one running call for any close that names no call.**
  That is what made `{}` dangerous here; today it is reachable by a `PostToolUse` whose stdin is empty
  or cut, through `parsePayload()`. Reported, not changed by this design.

## 15. How the figures were taken

Throwaway scripts in a scratch directory, a temporary home, nothing installed; no real seat's reporter,
flusher, config, settings or crontab was touched. Not committed. Load average was 80 to 102 for the
first set and 131 for the re-measurement, on 4 cores.

- **Processor time and wait per step:** each command started with the payload on a pipe and reaped with
  `wait4`; processor time is user + system from its resource usage, wait is start to exit. Commands
  were shuffled within each of 25 rounds. The Node hook ran 6 times (about 10 s each at that load).
- **Re-measurement of the revised step:** the delivery path of § 5.2 (ownership test, count, both
  `ulimit`s, quoted path) into a directory under `/run/user/<uid>`, with and without the rename, n = 25
  each. The two fall-back branches were then run under `dash` and `bash --posix` against a stub `node`:
  exit 0 on every path, and the stub recorded `hook` for a missing tray and `deliver` for 130 waiting
  files. Their cost is today's Node start and was not re-timed.
- **Interpretation:** a copy of `fleet-reporter.js` with its internal section functions exported, one
  process, 200 `PreToolUse`/`PostToolUse` pairs of fixture shape through `withSeatWriter` → `foldIndex`
  → `handleHook`, each payload round-tripped through JSON; `process.cpuUsage()` over the loop. With a
  1 MB `tool_response`: 12.3 ms per event. This did not include the strict parse's extra comparison or
  the config re-read's `stat`.
- **HTTP:** a Node listener on loopback that reads and parses each body, a Node client in a second
  process; the listener's `process.cpuUsage()` per request and the client's round trip.
- **Twenty at once:** 20 concurrent steps of the first form, each payload then parsed back.

## 16. Not verified

- No Claude Code session was run. Every harness claim is from its documentation; an HTTP hook, the
  shell-form step under the real harness, and the settings file watcher were not exercised.
- Nothing was run on macOS or Windows.
- Whether `/run/user/<uid>` survives a logout while agents keep running, and how many seats have it at
  all. One host was looked at.
- The harness's cost to send an HTTP hook, and to start a `command` hook; the second is common to every
  option but C.
- The share of events each hook holds, and real payload sizes: option E has no figure and the four
  bounds are proposals.
- Absolute timings on a quiet host. Only ratios are claimed.
- card#15512's measurement of `async` is taken from the coordinator's report, not re-run or read.
  card#15511's change was not read.
- The review's reproduction of a `{}` payload closing a running call was not re-run; the mechanism was
  read in `parsePayload()` and `matchClose()`.
- A shared-file append was tried as a comparison for "20 at once" and the trial was badly built, so no
  figure from it is used.

## 17. What the review changed

Each finding was checked against the code before the plan was changed. None was wrong.

| | Finding | Confirmed by | Closed in |
|---|---|---|---|
| B1 | `tmpfs` can be swapped, so "in memory, not on disk" was untrue | `cat /proc/swaps` on the measuring host shows swap in use | Summary and decision 2 say it; § 5.1 and § 6 state it exactly; the `tmpfs` check runs at install and at run time. No memory-only route avoids swap, and delivering less needs a parser (§ 5.1) |
| B2 | `/dev/shm` is world-writable; a vanished tray could be recreated by another account | `stat -c '%a %U' /dev/shm` prints `1777 root` | The tray moves to `/run/user/<uid>`, whose path no other account can create; the step tests `[ -O ]`. What remains between test and write: only root or the account itself can replace the directory |
| B3 | Unlink before parse lost a file still being written; `parsePayload()` turned broken input into `{}`, which closed an unrelated call | `parsePayload()` returns `{}`; `matchClose()` with no reference and one open call returns it as `sole_open` | Strict parse before unlink, `parsePayload()` excluded (§ 5.4). Rename was measured (+2.6 ms, a second process) and not chosen, because a partial JSON object can never pass a strict parse |
| B4 | `journal()` stamps its own `now()` | `journal()`; also `touchSession()` | One delivery time is the section's clock for the journal, the index and the emitter; later context samples are ignored (§ 5.4) |
| B5 | The restart reap ran before the first drain | `flusherMain()`: the `reporter_restart` reap precedes the loops | A drain runs before that reap (§ 5.4) |
| B6 | The flusher loads its config once | `flusherMain()`; `INSTALL.md` promises the next tool call uses a new `descriptors` value | The drain re-reads on change; `enabled: false` deletes waiting files uninterpreted (§ 5.4) |
| B7 | Only `SessionStart` could replace a frozen flusher | `maybeRespawnFlusher()` runs in every hook today; cron's `flock -n` does nothing while the lock is held | The 128-file rule starts `deliver`, which does today's check (§ 5.2, § 5.5). The remaining difference is stated there |
| B8 | "Shippable alone" contradicted its prerequisites | `watchSpool()` in #647 filters to bucket files | Prerequisites listed; the tray watch is in step 1 (§ 9, § 12) |

Also closed: a total-size bound (§ 5.2); a validated, quoted path and a dry run so `sh` cannot exit 2
(§ 5.2); `ulimit -c 0`; no `lossy` on install or restart (§ 5.1); an older installer (§ 8, with what
cannot be prevented); a later run without the option (§ 5.7); uninstall deletes the tray (§ 5.7); the
HTTP option's wrong reason removed and the valid ones kept (§ 3, § 4); "fewer hooks" marked not
evaluated instead of dismissed (§ 4).
