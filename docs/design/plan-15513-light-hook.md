# card#15513 — design: a much lighter reporter step for each agent action

**What this file is.** The design the operator approved on 2026-12-24, built in reporter `0.11.0`, off by default,
and the runbook of its one-day trial on one Linux sandbox seat ([§ 18](#18-the-trial-runbook)). It owns the
*choice between shapes*, the *measurements it rests on* and the trial; it owns no rule. The rules are in the
documents that own each surface ([§ 13](#13-which-documents-change)), D1 § 2.4 first. When the trial is decided this
file is history.

**Corrected against the code when it was built.** [§ 19](#19-what-the-build-changed) lists what was stale or changed;
the sections below already say what was built.

**Revised after two independent reviews.** The first found eight defects in the first version's
details; each was checked against the code and each was right. The second accepted the design subject
to the corrections now applied. [§ 17](#17-what-the-reviews-changed) lists both.

---

## Summary for the operator

**What happens today.** Every time an agent does something (runs a command, reads a file, finishes a
turn), the reporter starts a whole Node program to write one short note. Starting that program is almost
all of the cost: about 0.4 seconds of processor time per action. A second reporter program, the flusher,
is already running all the time on every seat.

**What would change.** For most actions, the step would no longer start Node. It would be one small
shell line that drops the action's details into a private folder held in memory and exits. The flusher
picks them up and does the work the Node program does today: it reads the details, strips secrets, and
writes the notes. The floor is meant to show the same; the trial checks this.

**Saving, measured on the finished build** on a busy machine: about 350 milliseconds of processor time per action
becomes about 10 (7 for the step, 3 more in the flusher), about 97% less. The agent's wait for the step falls from
about half a second to about a hundredth of one ([§ 15](#15-how-the-figures-were-taken)).

**What is not improved.**

- Session start, `/clear` and compaction each still start Node once.
- The status line still starts Node each time it is drawn, on seats that use the reporter's status line.
- The agent still waits for the step, though briefly. Running the step without waiting was measured on card#15512 and puts notes out of order.
- Notes reach the floor about two seconds after the action, as they do today.
- macOS and Windows seats, and Linux seats without the memory folder, keep today's step.

**Secrets, and your rule.** Today the unredacted details exist only inside the Node program's memory,
and secrets are stripped before anything is written. In this design the unredacted details wait in a
file, in a memory folder that only the seat's own account can open, until the flusher reads and deletes
it. A memory folder is not a disk, but **if the machine runs short of memory the system may move it to
its swap space, which is on disk**. The Node program's memory can be moved there today in the same way.
So this touches your rule that secrets are redacted before anything reaches disk: it does not write
them to disk itself, and it cannot promise the system never will.

**What could go wrong.**

- If the flusher stops or freezes, notes wait in the folder. At every 64th waiting note the step starts
  one Node program, which replaces a dead flusher, or a frozen one after 90 seconds, as happens today.
  If 512 notes are waiting, or 32 megabytes of them, further notes are dropped, and each one dropped is
  counted and shows a badge. The agent never waits for it.
- If the memory folder is not there (after a restart of the machine, or because the system removed it
  when the account logged out), each action runs today's Node step instead: nothing is lost and nothing
  is saved until the folder is back. Notes that were waiting in a removed folder are lost: with a badge if the
  flusher was running, and uncounted after a restart or a logout.
- A note larger than 4 megabytes is dropped, with a badge. The largest seen on a busy seat was 0.7.
- The flusher becomes the only program that understands the notes, so a flusher bug affects every note.
- At the moment of an upgrade or rollback, one action can show as still running until the agent's turn
  ends.

**What the operator decided (2026-12-24): yes to both**, and that no other seat is switched before the operator has
seen the trial's result. The questions as they were asked:

1. **A one-day trial on one Linux sandbox seat**, turned on by a switch for that seat alone. (The install guide says new features ship switched on everywhere; the
   trial is an exception to that.) **Pass mark:** the seat's reporter processor use falls clearly, no
   notes are lost, and the floor shows the same activity as before. Recommended: yes.
2. **Whether a memory folder is acceptable for unredacted details, given swap.** Recommended: yes,
   because the exposure is the one the Node program's memory already has. The alternative that was
   examined, an ordinary private folder on disk, is simpler and would also work on macOS, but it
   **breaks your rule outright**: every action's unredacted details would be written to disk for about
   a second, and a deleted file is not scrubbed. If neither is acceptable, the reporter stays as it is.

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
| B | **Shell step drops a file in a private tray; the flusher interprets** | first form: 7.4 ms step + 3.1 ms interpretation = 10.5 ms. Revised form (§ 5.2's delivery path), re-measured at load 131: 6.9 ms + 3.1 ms = 10.0 ms | 130–220 ms median across the runs (a shell that does nothing took 13–30 ms in the same runs; at load 45–60 the earlier run's shell + `cat` waited 40–60 ms) | 2.2–2.4%: about 98% less |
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
| Very large payload | One file, cut at 4 MiB by `ulimit -f` and then dropped, counted, with a badge | Whole body crosses loopback (12.7 ms per MB measured) | as B | unchanged |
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
refuses light mode by name and writes nothing. The flusher makes the same check when it creates
the tray, and at no other time. If it fails there, the flusher creates no tray and counts
`inbox_not_memory`; with no tray, every step runs today's hook.

`ensureInbox()` runs at flusher start, on every pass and wake, and in `deliver`. A tray created where this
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
: fleet-reporter-light 1; exec 2>/dev/null; D='<tray>'; [ -O "$D" ] || { node '<js>' hook <Hook><cfg>; exit 0; }; set -C; set -- "$D"/*; if [ $# -ge 512 ] || { [ $# -ge 8 ] && S=$(du -sk "$D") && [ "${S%%[!0-9]*}" -ge 32768 ]; }; then printf . >>"$D/.dropped"; cat >/dev/null; exit 0; fi; (ulimit -c 0; ulimit -f 8192; exec cat >"$D/<Hook>.$$") || cat >/dev/null; [ $# -ge 64 ] && [ $(($# % 64)) -eq 0 ] && node '<js>' rouse<cfg>; exit 0
```

| Part | Job |
|---|---|
| `: fleet-reporter-light 1` | A no-op the installer recognises the command by, with a form version |
| `exec 2>/dev/null` … `exit 0` | P-1 and P-2: no output and exit 0 on every path |
| `[ -O "$D" ] \|\| { node … hook …; }` | The tray must exist and be owned by this account, or the step is today's hook. Run against a directory owned by another account: exit 0, nothing written there |
| `set -C` | Never writes over an existing file, so a recycled pid cannot truncate a file the flusher is reading |
| `if [ $# -ge 512 ] …` | The count bound: with 512 files waiting, the step drops |
| `[ $# -ge 8 ] && S=$(du -sk "$D") …` | The bound on the tray's total size, 32 MiB (*Bounds*, below). `du` runs only with eight or more files waiting |
| `printf . >>"$D/.dropped"; cat >/dev/null; exit 0` | At either bound: one byte per dropped delivery, by a shell builtin. The drain adds the file's size to `inbox_dropped`, which raises `lossy`, and removes it. The leading dot keeps it out of `"$D"/*`. The payload is read to its end, so the process writing it never meets a closed pipe |
| `(ulimit -c 0; ulimit -f 8192; exec …)` | 4 MiB per payload, in 512-byte blocks (unit checked under `dash` and `bash --posix`): an over-size file is cut, and the drain counts and drops it. No core file holds the payload. Both limits are in a subshell, so a flusher started by the `rouse` beside them does not inherit them |
| `cat >"$D/<Hook>.$$"` | The delivery, always by `cat`: one file per event |
| `\|\| cat >/dev/null` | Reads the rest of a payload the first `cat` was cut off in. It starts only when the first one failed, so a whole delivery costs no extra process |
| `[ $# -ge 64 ] && [ $(($# % 64)) -eq 0 ] && node … rouse` | When the count of waiting files is a multiple of 64, and only then, **one** Node start. `rouse` reads no payload: it replaces a dead or frozen flusher exactly as a hook does today (`maybeRespawnFlusher()`). A flusher that is not draining therefore costs one Node start per 64 events, not one per event |

`fleet-reporter/light-hook.selftest.py` runs it under `dash` and `bash --posix` with a stub `node` at each edge of
each bound: exit 0 every time, delivered below 512 waiting and dropped from there, the stub called once at 64, 128 and
448 and not otherwise. With a payload larger than a pipe holds, the writer finishes when the tray is full and when the
payload is over 4 MiB.

**No `timeout` key is written**, on the light entries, on `SessionStart`, or anywhere: as today. The
step's fall-back and `SessionStart` start Node, and a Node hook took 3 to 11 s on the measuring host; a
timeout below that would cancel it and lose the event with nothing counted.

**The command can never be a shell syntax error.** `sh` exits 2 on one, and exit 2 blocks a tool call.
The installer refuses light mode unless each path matches `^[A-Za-z0-9_./:@+-]+$` (the rule its cron
line already uses, `CRON_SAFE`), writes each inside single quotes, and before writing the command runs
it once under the seat's `sh` with an empty payload, **against a temporary directory as the tray and a
stub `node` first on `PATH`**, never the real tray or the real hook, requiring exit 0 and no output.

**One recogniser.** Every place that recognises a reporter command (wiring, removal, the other-seat
refusal, `checkPreserved()`, uninstall) goes through `parseReporterCommand()`, which is extended to
parse the light form. No second parser is written.

Registered **without `async`**. card#15512 measured that `async` hooks break order (2 of 10 pairs
matched with 20 at once) and pile up processes, so waiting for the step is the only route to correct
order, and this design is the only route to a short wait.

**Bounds.** 512 files, 4 MiB each, and **32 MiB in all**. The first two alone would allow about 2 GiB of memory (8 GiB
with the 16 MiB file limit first proposed), so the total has a bound of its own. The numbers come from the hook payloads of
one busy seat, sizes only, rebuilt from its session transcripts (49,952 payloads from 232 files):

| Measured | Bytes |
|---|---|
| median payload | 1,122 |
| 99th percentile | 215,876 |
| largest | 679,034 |
| heaviest 512 consecutive payloads, together | 24,130,321 |

- **32 MiB** is above the heaviest 512 in a row, so the count is reached before the size in ordinary use, and a
  dead flusher is replaced long before either. It is also the bound the on-disk spool already has, so a stopped flusher
  can hold no more memory than it could already hold disk.
- **4 MiB** a file is about six times the largest payload. It also makes the total cheap to hold: fewer than eight files of
  4 MiB cannot reach 32 MiB, so with a live flusher, which leaves none waiting, the step never runs `du`. With 8 or
  more waiting, `du` costs the step about 6 ms ([§ 15](#15-how-the-figures-were-taken)).
- **At the bound** the step drops its own payload and exits 0: the agent never waits, the drop is counted exactly
  (`.dropped`), and the desk shows `lossy` when the flusher drains. Deliveries already waiting are kept, because the
  oldest hold the opens that later closes need.
- **What it does not hold**: a step past the check when a bound is reached still writes its file, so the most is
  512 files and 32 MiB plus one file, at most 4 MiB, for each step in flight at that instant. And a frozen flusher with fewer than 64 large files waiting is replaced at
  the next session start and not by `rouse`, as [§ 5.5](#55-recovery-when-the-flusher-is-not-draining) says of any
  tray with fewer than 64.

### 5.3 `SessionStart`, `deliver` and `rouse`

`SessionStart` runs `node <js> deliver SessionStart`. `deliver` calls `ensureInbox()`, replaces a dead
or frozen flusher as a hook does today, and writes its stdin into the tray. If the tray cannot be
created, or is at a bound, it runs the `hook` path instead. `rouse` is `deliver` without a payload.

This keeps a Node start at every session start, `/clear` and compaction. It is there so that a session
starting after a restart of the machine finds the flusher and the tray ready, and as a second
recovery point beside the every-64th rule.

### 5.4 The drain

**When.** Once at flusher start, **before** the `reporter_restart` reap in `flusherMain()`: that reap
closes every call opened before the flusher started (from reporter `0.11.6`, before the machine did; card#16156), and completions waiting in the tray must be
applied first. Then at the start of every pass, before the flusher's own fold and judgments. Then on
every wake from a watch on the tray, 100 ms after a file lands. The spool's watch then sends what the drain wrote: at once
after a quiet spell, and at most every two seconds to each site while the agent is busy (D1 § 11.5).

**Config.** The flusher loads the config once today, in `claimSeat()`, while `INSTALL.md` promises that
`set-descriptors` takes effect at *"the next tool call … and nothing restarts"*, because every hook
reads the config. The drain keeps the promise: it re-reads the config when the file's modification
time or size has changed, and interprets with what it read. When `enabled` is `false` the drain deletes
waiting files without interpreting them, which is what a hook does today. **When the re-read fails**
(the file is missing, unreadable or invalid), the drain interprets nothing and deletes nothing: the
files wait and the next drain tries again. It never falls back to the previous config.
*(2026-12-30, card#15490: `set-descriptors` now restarts the flusher, because its seat pass still loads the config
once, and `INSTALL.md` says so; the drain's re-read stands, for a hand edit.)*

**Each drain:**

1. List the files. Sort by modification time in nanoseconds; break ties by lifecycle rank of the hook,
   then by file listing. The rank puts a call's open ahead of its close. Ties are real: 2,000 files created back to back on `tmpfs` shared 197 distinct
   modification times.
2. For each file, inside its own `try`: read it and **parse it strictly, before unlinking**. Strict
   means `JSON.parse` succeeds, the value is an object, and its `hook_event_name` equals the hook in
   the file's name. `parsePayload()` is never used here: it returns `{}` for broken input, and `{}` as a
   `PostToolUse` has no `tool_use_id`, so `matchClose()` falls through to its sole-open rule and closes
   whatever single call is running.
   - Passes: unlink. **If the unlink fails, skip the file**; it is not interpreted, so it can never be
     interpreted twice. Otherwise interpret.
   - Fails, and the file is younger than 30 s: leave it. Its writer may not have finished; a JSON object
     is not valid until its last byte, so a partial file can never pass. 30 s is above the longest wait
     a step showed on the measuring host.
   - Fails, and older: unlink, count `inbox_unreadable`, which raises `lossy`. Never interpreted.
   - An error thrown while handling one file is logged and counted, and the drain goes on to the next.
3. Interpret: `withSeatWriter` → `foldIndex` → `handleHook`, with **one delivery time** for the whole
   section.
4. A long drain works in batches: after each batch it renews the flusher's lock and yields to the event
   loop, so a full tray neither lets the lock go stale nor starves the lanes.

**One delivery time.** The file's modification time is the section's clock, **raised to the last stamp
this flusher wrote** if it is lower, whatever wrote that stamp: an earlier delivery, a reap, an
inferred close or a heartbeat. Everything inside the section reads that clock and no other. Today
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

`event_time` is therefore the hook's time, never earlier than what this flusher has already written.
The server's fold applies last-write-wins on `(event_time, seq_epoch, seq)`
(`server/app/Fold/Ordering.php`). Another process's line (a `context.sample` from `statusline`) can
still sit in the spool ahead of an older drained event; D1 § 10.1 rule 4 already allows non-monotonic
`event_time` within a seat, and the amendment adds this cause.

### 5.5 Recovery when the flusher is not draining

| State | Today | In this design |
|---|---|---|
| Flusher dead | Any hook starts one once the lock is 90 s old; cron within about two minutes (its line starts one once the lock is a minute old) | The same cron line; `deliver` at a session start; `rouse` at every 64th waiting file |
| Flusher alive but frozen, and started by cron (it holds the cron `flock`, so cron does nothing; one a hook started holds none, and cron replaces it) | Any hook replaces it once the lock is 90 s old | `deliver` at a session start; `rouse` at every 64th waiting file. Until then events wait, they are not lost |
| Flusher cannot start at all | Hooks spool to disk up to 32 MiB; nothing is sent | The tray fills to its bound; then drops, and the next flusher that drains counts it |

The difference is the frozen cron-started flusher on a quiet seat: fewer than 64 events and no session start means
its events wait until one of those happens. They arrive late and in order.

### 5.6 What stays

The `hook` subcommand is unchanged and interprets directly. It runs on macOS and Windows, on any Linux
seat that is not eligible, and from the light step whenever the tray is absent. The seat write lock,
the journal and the spool are unchanged; the drain is one more section writer.

### 5.7 The switch

`node install.js light-hooks on` records `light_hooks: true` in the seat's config, and every later installer run
follows the config, so a plain run does not end the trial; only `light-hooks off` does.
Uninstall removes the light commands and deletes the tray.

### 5.8 Is this too much mechanism?

Two reviews added: an eligibility check, an ownership test, a fall-back to today's hook, a strict
parse, a section clock threaded through the journal, a drain before the restart reap, a config
re-read, an every-64th recovery rule and a watch on the tray. That is nine pieces for one shell line.

Six of them (strict parse, section clock, drain before the reap, config re-read, recovery rule, the
watch) follow from the one decision that produces the saving: interpretation moves out of the hook.
Any design that avoids them keeps interpretation in the per-action process, which needs a JSON parser
and the reporter's logic there, which is Node, which is the cost. No smaller design gets most of the
saving without them.

The other three exist only because the tray is memory-backed. **The smaller design is the same shape
with the tray as a `0700` directory inside the seat's spool on disk**: it always exists and is always
owned by the account, so there is no eligibility check, no ownership test and no fall-back for a
missing tray, and no loss at logout; it would run on macOS unchanged. It still needs the watch. Its
saving is the same. Its price is decision 2: every action's raw payload is written to disk for about a
second, which breaks the operator's rule outright.

## 6. Secrets

**Today.** A hook holds the raw payload in its process memory and writes sanitized lines. D1 § 7
requires that raw text never leaves the machine; P-6 that raw stdin is never logged. "Nothing raw in a
file" is a property of the code, not yet a numbered rule.

**In this design.** The raw payload rests in one file in the tray from the hook's write until the drain
reads it: a fraction of a second with the tray watched, up to 10 s on the timer alone, and until the flusher
returns if it is not draining, within the bounds of § 5.2. Exactly:

- It is not written to a file system on disk by the reporter. The check that the tray is `tmpfs` is
  made at install and when the flusher creates the tray (§ 5.1).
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
| Linux, eligible (§ 5.1) | `crontab` + `flock`, every minute | `deliver` for `SessionStart`, light step for every other hook | `/run/user/<uid>` is a private `tmpfs`; POSIX `sh` and `cat` are present |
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
  512 files, with one Node start at every 64th. **This design cannot prevent it**: the
  older installer is already shipped. What it does: `UPDATES.md` names the explicit off as the step
  before any downgrade; the older artifact has no `rouse`, so that branch does nothing and exits 0. One harm remains and is stated rather than hidden: once that tray is gone (a restart of the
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

> **Later change (card#16177, 2026-12-30).** Across a `/clear` a late close did not heal itself before reporter `0.11.15`: a
> helper's command reaped at the clear finished under the new session, the server refused that finish, and the record stayed
> *aborted*. `tombstone_late_close` rose with every helper out at a `/clear`, on a light seat and on any other. From that version the
> command is carried, so the trial's clause on `tombstone_late_close` (§ 12's pass mark and § 18's *No notes lost*) is read
> on seats at or after it.

## 9. Work in flight

| Work | Relation to this design |
|---|---|
| card#15511, bounded `sanitize()` time | **Prerequisite, landed in `0.8.2`.** Sanitization moves into the one process every event passes through, so an unbounded run there stalls a seat's reporting rather than one hook |
| #647, the flusher wakes on spool activity | **Prerequisite, landed in `0.9.0`, and extended here.** `watchSpool()` takes a directory and a name pattern, and the flusher holds a second one on the tray. The seat loop waits in the same `serveWakes()` the lanes wait in, so a delivery is drained 100 ms after it lands, with no two-second gap: that gap is a lane's, between sends |
| card#15512, non-blocking registration | **Ruled out by its own measurement**: `async` hooks matched 2 of 10 pairs with 20 at once and piled up processes. This design is therefore the only route to agents not waiting seconds, on Linux. macOS and Windows keep the wait |
| card#15512, the guarded cron line | Landed in `0.8.1`; [§ 5.5](#55-recovery-when-the-flusher-is-not-draining) counts on it |
| Seat write lock contention between parallel hooks; a per-hook index fold | Gone while a tray exists: one interpreter |
| Option A, the compile cache | Not needed on light seats |

## 10. What could prove this wrong

| Hazard | Mechanism | The check that catches it |
|---|---|---|
| `/run/user/<uid>` is removed under a running seat | The login manager removes it when the account's last login session ends; whether agents left running in a terminal multiplexer keep it alive was **not verified** | No loss of new events: every step runs today's hook. Waiting files are lost: `inbox_lost`, raising `lossy`. The saving is lost until the next login: `inbox_fallback` counts every hook that started Node, and the trial reads it over a day |
| The tray is on something other than `tmpfs` | An unusual system | The eligibility check, at install and when the flusher creates the tray |
| The tray's file system fills | Its size limit is reached by something else in `/run/user/<uid>` | `cat` fails or writes a cut file, and the step exits 0. A cut file is counted `inbox_unreadable` with a badge; a file that could not be created at all is lost with nothing counted. **Not detected**, by decision: the bound of § 5.2 keeps the reporter from filling it, and a free-space probe on every pass was judged not worth its cost |
| The tray path in `settings.json` and the flusher's disagree | The `seat_id` changed without the hooks step | Both are derived from the config by one function, `inboxDir()`, and every installer run rewires a command that differs from it |
| A flusher bug now affects every event | One interpreter | The equivalence test in [§ 12](#12-steps-and-tests); the trial on one seat |
| Interpretation costs more on a real seat | The 3.1 ms figure used fixture payloads and a short journal | The trial records the flusher's processor time per hour before and after |
| The wait is not small enough | The step is waited for, and nothing else is available | The trial records it. There is no fallback: `async` is ruled out |
| A payload over 4 MiB is ordinary somewhere | One seat's sizes were measured | `inbox_unreadable` raises `lossy` on the seat |
| A step under other `sh` variants | Only `dash` and `bash --posix` were run | The installer runs the finished command under the seat's own `sh` before wiring it |

**Deliberately not defended:** the crossing of § 8; a dead flusher together with a recycled pid for
the same hook name (the newer event is refused by `set -C`, in a state where the flusher is already
not draining); a process running as the seat's own account, which can already read the config token; root.

## 11. The population this covers

- **Hooks:** every file `ls fleet-reporter/fixtures/hooks/*.json` prints (the installer's own
  derivation, `hookSet()`). All but `SessionStart` take the light step.
- **Writers of the events tree:** `grep -n "withSeatWriter(" fleet-reporter/fleet-reporter.js`: the
  hook, the statusline, and the flusher's two sections. The drain is added to the flusher's, and a
  further call site is added ahead of the restart reap.
- **Clock reads inside a section:** `grep -n "now()" fleet-reporter/fleet-reporter.js`, walked from
  `handleHook()` (§ 5.4).
- **Readers of the config in the flusher:** every use of `config` after `claimSeat()`'s one load;
  the drain's re-read covers interpretation only, and the lanes' transport keys keep today's behaviour.
- **Seats:** eligible Linux seats. How many seats there are, and which are eligible, was not read: this
  design ran nothing against a real seat's config.
- **Not covered:** `statusline`, macOS, Windows, ineligible Linux seats.

## 12. Steps and tests

**Before step 1:** card#15511 and #647 have landed. Step 1 is not shippable without them, and is not
"alone" in that sense.

**Step 1: the Linux trial.** In one reporter release: `ensureInbox()` with the eligibility check, the
drain (strict parse, section clock, config re-read, the drain before the restart reap), the watch on
the tray, the `deliver` and `rouse` subcommands, the `inbox_*` counters; and in the installer, the
`light_hooks` switch, `parseReporterCommand()` extended to the light form, the path validation, the
dry run of the command against a temporary tray and a stub `node`, and uninstall's removal of the tray. No seat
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
   drain after the reap. *(2026-12-30, card#16156: from reporter `0.11.6` that reap closes only what a machine
   restart ended, so the case restarts the machine.)*
5. **Config takes effect at the next action.** `set-descriptors none`, then one action, with no
   restart: the event carries no descriptor. `enabled: false`: waiting files are deleted, nothing is
   emitted. Seen failing with the config loaded once.
6. **Recovery, without a pile-up.** With nothing draining: Node is started at the 64th, 128th … waiting file and at no other;
   a delivery past either bound is dropped and leaves one byte; after the lock is 90 s old `rouse` starts a flusher
   and beside a fresh lock it starts none; a full tray arrives in order, and `inbox_dropped` counts each drop.
   Seen failing, for the total size, with the `du` test taken out of the step.
7. **Redaction.** The sanitizer's red fixtures go through the tray; afterwards no file under the
   temporary home contains a fixture secret (`find … | xargs grep -l`, not a recursive grep), no core
   file exists, and the tray reports `tmpfs`. Seen failing with a tray on disk.
8. **Ownership.** With the tray path pointing at a directory owned by another account, or absent: the
   step writes nothing there and today's hook runs.
9. **Never blocks, never exits non-zero, never prints**, for: delivered, tray missing, tray not owned,
   tray read-only, over-size payload, 64 waiting, 512 waiting, no `node` on `PATH`.
10. **Twenty at once**, at 2 KB and 300 KB, with a drain running: every payload interpreted once.
11. **No false badge.** A first install and a start after the tray's parent was emptied raise no
    `lossy`; a tray removed under a running flusher does.
12. **Installer round trip** in a temporary home: on, re-run without the option (still on), explicit
    off, uninstall (tray gone); everything outside the reporter's entries byte-identical
    (`checkPreserved()`); a path with a quote or a space is refused before anything is written.
13. **A slow fall-back still arrives.** With no tray and a `node` that takes 12 s to run the hook,
    the event is in the spool afterwards; and no reporter entry in the written settings carries a
    `timeout` key. Seen failing with `timeout: 5`.
14. **A drain survives its own failures.** A file whose unlink fails is interpreted zero times; a
    file that throws does not stop the files after it; an unreadable config leaves every file waiting
    and the next drain, with the config restored, delivers them; a full tray drained in one go leaves
    the flusher's lock fresh throughout.
15. **Time never runs backwards within the flusher.** A delivery older than the flusher's last
    written stamp is stamped at that stamp.
16. **The dry run touches nothing real.** After an install, the real tray holds no file from it and
    the real hook was not started.
17. **Cost.** The measurement of § 15 is re-run; the step and the drain are each held to a ceiling.

**First real use:** one sandbox seat for a day, compared with its own previous day. **Pass mark:**
the reporter's processor time per hour falls clearly; no notes are lost (every `inbox_*` loss counter
is zero, and `tombstone_late_close` and synthesized pairs are no higher than the day before); and the
floor shows the same activity. Also recorded: the wait per step, and whether the tray survived the day. **Step 2:** the default on eligible Linux seats. **Step 3:** the
operator's decision for macOS and Windows.

## 13. Which documents change

With the build:

- `docs/design/EVENT-SCHEMA.md` (D1): **§ 2.4, new, which owns the rules**; § 2.1 (the `deliver` and `rouse` subcommands, the tray); § 2.2 (a rule on where
  raw stdin may rest, with the swap qualification; P-5 restated for the step); § 2.3 (recovery, § 5.5);
  § 3.1 (`light_hooks`; the config is re-read by the drain); § 8.3 (the drain precedes the restart
  reap); § 9.3 (the `inbox_*` counters and which raise `lossy`); § 10.1 rule 4; § 11.1 (the tray in the
  layout) and § 11.2 (the section clock); § 14 (each number); § 13 (AT-32, the tests).
- `docs/design/REPORTER-INSTALL.md`, `fleet-reporter/INSTALL.md`, `INSTALL-LINUX.md`, `README.md`,
  `UPDATES.md`: the switch, eligibility, the upgrade order, the explicit off before a downgrade, and the
  sentence *"New functionality ships enabled, with no per-seat opt-in"*, which the trial is an exception
  to (decision 1).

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
  exit 0 on every path. The final form's count rules were run the same way (§ 5.2). The cost of a
  fall-back is today's Node start and was not re-timed; the final form's delivery path differs from
  the timed one by two integer tests and was not re-timed either.
- **Interpretation:** a copy of `fleet-reporter.js` with its internal section functions exported, one
  process, 200 `PreToolUse`/`PostToolUse` pairs of fixture shape through `withSeatWriter` → `foldIndex`
  → `handleHook`, each payload round-tripped through JSON; `process.cpuUsage()` over the loop. With a
  1 MB `tool_response`: 12.3 ms per event. This did not include the strict parse's extra comparison or
  the config re-read's `stat`.
- **HTTP:** a Node listener on loopback that reads and parses each body, a Node client in a second
  process; the listener's `process.cpuUsage()` per request and the client's round trip.
- **Twenty at once:** 20 concurrent steps of the first form, each payload then parsed back.

**The finished build**, reporter `0.11.0` against `0.9.0`, one 1.8 KB `PreToolUse` payload, throwaway seats, load average 24
to 30 on the same host. Each form was started with `posix_spawn` and reaped with `wait4`, once per round in a shuffled
order, for 25 rounds, so the host's load falls on all of them alike. Milliseconds:

| One hook call | Processor time, median (10th to 90th percentile) | Wait, median (10th to 90th percentile) |
|---|---|---|
| today's hook, `0.9.0` | 353 (298 to 424) | 488 (379 to 596) |
| today's hook, `0.11.0`, seat not switched | 351 (312 to 420) | 491 (401 to 570) |
| the light step | 6.7 (5.9 to 8.9) | 10 (6 to 15) |
| the light step with 20 deliveries waiting (it runs `du`) | 12.9 (11.8 to 17.0) | 19 (14 to 30) |

The flusher does more on a switched seat. A running flusher was given 60 actions, one every 0.75 s, three times each way in
random order, and its processor time read from `/proc/<pid>/stat`: 5.7, 5.8 and 6.2 ms per action switched, against 2.3,
2.5 and 2.7 not switched, so **about 3.4 ms more per action**. Draining 200 at once costs 1.9 to 2.9 ms each. In all, an action costs about
10 ms where it cost about 355. `fleet-reporter/light-hook.selftest.py --only "13. THE COST"` repeats the first
comparison on any Linux machine and touches no seat.

## 16. Not verified

- No Claude Code session was run. Every harness claim is from its documentation; an HTTP hook, the
  shell-form step under the real harness, and the settings file watcher were not exercised.
- Nothing was run on macOS or Windows by hand; continuous integration runs the reporter's and the installer's suites there.
- Whether `/run/user/<uid>` survives a logout while agents keep running, and how many seats have it at
  all. One host was looked at.
- The harness's cost to send an HTTP hook, and to start a `command` hook; the second is common to every
  option but C.
- The share of events each hook holds. Payload sizes were measured on one seat only.
- Absolute timings on a quiet host. Only ratios are claimed.
- card#15512's measurement of `async` is taken from the coordinator's report, not re-run or read.
- The review's reproduction of a `{}` payload closing a running call was not re-run; the mechanism was
  read in `parsePayload()` and `matchClose()`.
- A shared-file append was tried as a comparison for "20 at once" and the trial was badly built, so no
  figure from it is used.

## 17. What the reviews changed

**First review.** Each finding was checked against the code before the plan was changed. None was
wrong. Where the second review changed a closure, the row says so.

| | Finding | Confirmed by | Closed in |
|---|---|---|---|
| B1 | `tmpfs` can be swapped, so "in memory, not on disk" was untrue | `cat /proc/swaps` on the measuring host shows swap in use | Summary and decision 2 say it; § 5.1 and § 6 state it exactly; the `tmpfs` check runs at install and when the flusher creates the tray. No memory-only route avoids swap, and delivering less needs a parser (§ 5.1) |
| B2 | `/dev/shm` is world-writable; a vanished tray could be recreated by another account | `stat -c '%a %U' /dev/shm` prints `1777 root` | The tray moves to `/run/user/<uid>`, whose path no other account can create; the step tests `[ -O ]`. What remains between test and write: only root or the account itself can replace the directory |
| B3 | Unlink before parse lost a file still being written; `parsePayload()` turned broken input into `{}`, which closed an unrelated call | `parsePayload()` returns `{}`; `matchClose()` with no reference and one open call returns it as `sole_open` | Strict parse before unlink, `parsePayload()` excluded (§ 5.4). Rename was measured (+2.6 ms, a second process) and not chosen, because a partial JSON object can never pass a strict parse |
| B4 | `journal()` stamps its own `now()` | `journal()`; also `touchSession()` | One delivery time is the section's clock for the journal, the index and the emitter; later context samples are ignored (§ 5.4) |
| B5 | The restart reap ran before the first drain | `flusherMain()`: the `reporter_restart` reap precedes the loops | A drain runs before that reap (§ 5.4) |
| B6 | The flusher loads its config once | `claimSeat()`; `INSTALL.md` promises the next tool call uses a new `descriptors` value | The drain re-reads on change; `enabled: false` deletes waiting files uninterpreted (§ 5.4) |
| B7 | Only `SessionStart` could replace a frozen flusher | `maybeRespawnFlusher()` runs in every hook today; cron's `flock -n` does nothing while the lock is held | Every 64th waiting file starts one `rouse`, which does today's check (§ 5.2, § 5.5); the second review replaced a rule that started Node for every event past 128. The remaining difference is stated there |
| B8 | "Shippable alone" contradicted its prerequisites | `watchSpool()` in #647 filters to bucket files | Prerequisites listed; the tray watch is in step 1 (§ 9, § 12) |

Also closed: a bound on the tray (§ 5.2); a validated, quoted path and a dry run so `sh` cannot exit 2
(§ 5.2); `ulimit -c 0`; no `lossy` on install or restart (§ 5.1); an older installer (§ 8, with what
cannot be prevented); a later run without the option (§ 5.7); uninstall deletes the tray (§ 5.7); the
HTTP option's wrong reason removed and the valid ones kept (§ 3, § 4); "fewer hooks" marked not
evaluated instead of dismissed (§ 4).

**Second review.** It accepted the design subject to these, all applied:

| | Correction | Where |
|---|---|---|
| Blocker | No `timeout` key on any reporter entry: a 5 s timeout would cancel a Node fall-back that takes 3 to 11 s on a loaded host and lose the event uncounted | § 5.2; test 13 |
| 1 | Always deliver with `cat`; one Node start at each multiple of 64 waiting files; drop at 512, counted by the flusher | § 5.2, § 5.5; test 6 |
| 2 | An unreadable file is kept for 30 s, not 2 s | § 5.4 |
| 3 | A config that cannot be re-read leaves the files waiting; nothing is deleted or guessed | § 5.4; test 14 |
| 4 | The installer's dry run uses a temporary tray and a stub `node` | § 5.2; test 16 |
| 5 | A delivery's time is raised to the last stamp this flusher wrote | § 5.4; test 15 |
| 6 | Long drains renew the lock and yield; errors are caught per file; a failed unlink skips the file | § 5.4; test 14 |
| 7 | 16 MiB per payload; `inbox_unreadable` raises the badge | § 5.2, § 5.4 |
| 8 | The on-disk tray avoids three mechanisms, not four: it still needs the watch | § 5.8 |
| 9 | One recogniser, `parseReporterCommand()`, extended | § 5.2 |
| Trim | `tmpfs` is checked at install and at tray creation only; `inbox_low_space` is dropped, and § 10 says what is then not detected | § 5.1, § 10 |

## 18. The trial runbook

One Linux sandbox seat, one day. Nothing else is switched until the operator has seen the result. Run each command as the
seat's own account from a checkout holding reporter `0.11.0`. `$S` is the seat's spool: the `spool` line of
`node fleet-reporter/install.js --paths`.

**The day before: the baseline.**

1. `node fleet-reporter/install.js`. It installs `0.11.0` and restarts the flusher; the hooks stay as they are. On an
   account holding several seats the artifact is shared, so every seat of that account gets the new version and none
   gets light hooks.
2. Record at the start and at the end of the day:

   ```sh
   node -e 'const fs=require("fs"),S=process.argv[1],c=JSON.parse(fs.readFileSync(S+"/state.json")).counters;console.log(new Date().toISOString());for(const k of ["events_emitted","inbox_deliveries","inbox_fallback","inbox_dropped","inbox_unreadable","inbox_failed","inbox_lost","inbox_not_memory","tombstone_late_close"])console.log(k,c[k]||0);console.log(require("child_process").execSync("ps -o pid=,etimes=,cputimes= -p "+JSON.parse(fs.readFileSync(S+"/flusher.lock")).pid)+"")' "$S"
   ```

   It prints counters by name, then the flusher's pid, age and processor seconds, and nothing from the config.
3. `python3 fleet-reporter/light-hook.selftest.py --only "13. THE COST"` prints what one hook costs on this machine, today's
   and the light one.

**Switching on.**

4. `node fleet-reporter/install.js light-hooks on`. It refuses by name, changing nothing, when the seat cannot have
   light hooks. It ends with `light hooks are on`.
5. Run one command in an agent session on the seat, then the command of step 2: `inbox_deliveries` has risen and
   `inbox_fallback` has not. If only the second rises, the tray is missing: the flusher's log says why.

**Over the day.**

6. Step 2's command at the start, at midday, at the end, and after any logout or restart of the machine. If the flusher's pid
   changed, its processor seconds started again from zero: add the parts.
7. The floor, beside the agent at work, three or four times: the desk shows what the agent is doing within a few
   seconds, and is not `lossy`.

If the desk's times look ahead of the clock, the machine's clock jumped forward and was then corrected: the running
flusher stamps new events no earlier than its latest one. Restart it with `node fleet-reporter/install.js restart`.

**The pass mark**, all three:

| | How it is read |
|---|---|
| Processor use falls clearly | For each day: the rise in `events_emitted` × one hook's processor time (step 3; the light figure for switched-on deliveries, today's for `inbox_fallback`) + the flusher's processor seconds. An action makes about one event. Expect a tenth of the baseline or less |
| No notes lost | `inbox_dropped`, `inbox_unreadable`, `inbox_failed` and `inbox_lost` did not rise; `tombstone_late_close` rose no faster per event than the day before |
| The floor shows the same activity | Step 7, and `events_emitted` per hour of work in line with the day before |

**Switching off**, at once if a count of loss rises, the desk goes `lossy` or an agent shows a hook failure; otherwise when the
day ends, until the operator has decided.

8. `node fleet-reporter/install.js light-hooks off`. The hooks are today's again and the flusher drains the tray and
   removes it: `ls /run/user/$(id -u)/fleet-reporter` no longer lists the seat within about ten seconds.
9. Before installing any version earlier than `0.11.0`, step 8 first.

**What was run before this was written**, in throwaway homes: steps 1, 4 and 8, by R-lin-3 of `install.selftest.py`, with one
delivery through the wired command as in step 5; step 2's command, against a throwaway seat's spool; and step 3.
**What was not**: any step on a real seat, a Claude Code session, the floor, a logout or a restart of the machine.

## 19. What the build changed

**Stale against the code, and corrected above.** None breaks the shape.

| The design said | The code |
|---|---|
| card#15511 and #647 are pending | Both landed, in `0.8.2` and `0.9.0` |
| Notes reach the floor about a second after the action | A lane sends 100 ms after a quiet spell and at most every two seconds while busy (`K.WAKE_LINGER_MS`, `K.WAKE_GAP_MS`): about two seconds |
| Cron starts a dead flusher within 60 s, and does nothing beside a frozen one | Since `0.8.1` the cron line starts a flusher once `flusher.lock` is a minute old, and is held off only by a flusher cron itself started, which holds its `flock` |

What still held as written: `watchSpool()` watches bucket files only, and `flusherMain()` reaps before its first pass, so
the drain goes ahead of that reap.

**Changed in the build.**

| Change | Why |
|---|---|
| A bound on the tray's total size, and 4 MiB a file instead of 16 | The operator's requirement; the sizes are measured (§ 5.2) |
| `inbox_full_seen` became `inbox_dropped`, an exact count | The step can count what it drops, one byte each, so the loss is a number and not a flag |
| `inbox_fallback` in place of a heartbeat field saying whether the tray exists | It says how often the seat paid for Node, which is what the trial asks, and needs no change to the wire |
| No rule placing a `PreToolUse` ahead of its own close beyond the tie rank | The harness starts the second hook after the first has exited, so its file is never older; only a clock stepped back between them could make it so, and § 5.4's raised stamp already covers what that does to time |
| The size limits sit in a subshell | A flusher started by the step's `rouse` would inherit them, and could write no file over 4 MiB |
| `deliver` and the drain read today's hook payload through one function, `interpretHook()` | One interpretation, two callers |
