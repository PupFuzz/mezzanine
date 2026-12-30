# Plan — a running helper stays the same helper when the seat's reporter restarts (card#16156)

**Status:** designed, not built. One reporter change, in one pull request. No server change, no wire
field, no `schema_version` move, nothing new on disk.

**Scope:** the rule by which a starting flusher closes the calls it finds open
(`EVENT-SCHEMA.md` § 8.3, last row). Today it closes every call older than the flusher. After this
plan it closes every call older than the **machine's last start**, and nothing else.

Citations are `path:line` at commit `3f4d1663` (`origin/dev` when this branch was cut). A line number
is a pointer: the named function, constant or section is the claim. Code paths under `server/` are
written from `server/`; reporter paths from the repository root.

Every figure in [§ 5](#5-the-reporters-cost-measured) was measured on the development host on
2026-12-30 with the programs in [Appendix A](#appendix-a--the-measurements). Re-run them: the figures
move with the host's load.

---

## Summary for the operator

- **What a person sees today.** An agent ends its turn with a background helper still working, and the
  seat's reporter is updated. From that moment the helper is gone from the floor, every command it runs
  is counted on the lobby board as a finished turn of the agent, and the desk flips between working and
  idle. If the helper was waiting for a person to approve a command, it disappears while the desk goes
  on saying a person is needed, and it is never drawn again.
- **Why.** When the reporter's background process starts, it assumes that every command and helper it
  has on record from before its own start died with the previous process, and reports them all as
  stopped. That was a fair guess when the process only started with the machine. It is false since an
  update restarts it under agents that are still running.
- **What changes.** A starting reporter reports the old records as stopped only when the machine itself
  has restarted since they began, which is the one case in which they are certainly dead. In every other
  restart it keeps them. A running helper keeps its place, its commands stay its own, and when it stops
  it leaves as it does today.
- **The card's own example** (one real turn, twelve helper commands, the reporter updated in between):
  the lobby counts thirteen finished turns today and one after the change
  ([§ 7](#7-the-two-symptoms-on-the-cards-example)).
- **A helper that really died** while the reporter was restarting leaves the floor by the rules that
  take it off on any other day: its terminal's own closing notice, its agent's next finished turn, a
  machine restart, or the server's hour of silence ([§ 4.2](#42-what-takes-a-dead-helper-off)).
- **Cost to the seat.** Nothing is added to any hook. One reading of the machine's uptime is added to
  each reporter start: a third of a millisecond on the development host, inside a start that takes
  about 185 ms ([§ 5](#5-the-reporters-cost-measured)).
- **Limit.** A seat shows the new behaviour once its reporter is updated to the version this builds.
  The update itself is the first restart that keeps the helpers. A seat on an older reporter shows
  today's behaviour; the server cannot correct it ([§ 6](#6-the-server-nothing-changes)).
- **One question is yours** ([§ 11](#11-questions-that-are-the-product-owners)): a terminal that is
  killed outright during the restart leaves its helper drawn for up to an hour, as a killed terminal
  does on any other day. The design is built on *yes, that is acceptable*.

---

## 1. The rule, in the product's terms

**A reporter restart says nothing about the agents.** The reporter's background process (the
*flusher*) can stop and start while every agent on the seat carries on: an update does it
(`fleet-reporter/UPDATES.md:18`, *install the new `fleet-reporter.js`, then restart the flusher*), and
so do a crash followed by the next hook or the supervisor's start, and a machine waking from sleep
(`plan-16149-keep-showing-wait.md` § 3.6, read from the code there, not driven). After any of those:

1. a helper that is still running is the same helper: same place on the floor, same call on the wire;
2. its commands are its own, and are not counted as turns of its agent;
3. when it stops, it leaves as it does today;
4. a helper that died in the meantime still leaves the floor, and [§ 4.2](#42-what-takes-a-dead-helper-off)
   names what takes it off.

**A machine restart does say something.** No process survives it, so every call the reporter has on
record from before it is dead. That is the one case the start-up close was written for, and it stays.

## 2. What the code does today

### 2.1 The start-up close

A starting flusher drains the tray of a seat with light hooks, then folds the call index and closes
every entry whose `started_at` is before its own start:

```
reap(ctx, fx, (e) => Date.parse(e.started_at || 0) < startedAt, 'reporter_restart', 'reap_reporter_restart', at);
```

(`fleet-reporter/fleet-reporter.js:5196-5204`; the drain before it, `:5192-5194`.) For each entry
`reapOne()` journals a tombstone and emits `tool.end` with `outcome: aborted`, `abort_reason:
reporter_restart`, `close_source: reap_reporter_restart`, plus a `subagent.stop` with the same values
when the entry is a dispatch (`:2635-2649`). `reap()` then deletes the entry from the index
(`:2651-2662`).

What follows for a helper that is still running:

| Step | Code | Effect |
|---|---|---|
| its next command looks up the dispatch bound to its `agent_id` | `:3034-3038` | none is found; `parent_call_id` is `null`, `agent_bind_unresolved` is counted |
| the server folds that command | `app/Fold/Projector.php:645-647` | no dispatch is named, so nothing ties the command to a helper; it is an open call of the seat |
| the command closes | `app/Fold/Derivation.php:56-58`, `app/Fold/SeatFacts.php:88-89` | the seat had one open call and now has none: *working* to *idle* |
| the lobby counts | `app/Read/Headlines.php:32-44` | one more *turn finished*, for each command |
| the helper really stops | `:3243-3257` | no entry is bound to its `agent_id`; `subagent_stop_unmatched` is counted and nothing is sent |

**Seen, not only read.** [Appendix A.1](#a1-the-cards-example-against-todays-reporter) drives the
card's example against the reporter at this commit in a private home: after the restart the spool holds
the dispatch's `tool.end` and `subagent.stop` with `reap_reporter_restart`, twelve `tool.start` events
with `parent_call_id: null`, twelve `agent_bind_unresolved` counts, one `subagent_stop_unmatched`, and
no close for the helper's real stop.

### 2.2 Why it was built that way, and whether the constraint is intended

The rule is in the first version of the wire design (commit `9d5e5af0`, 2026-08-23, § 8.3's table:
*flusher start finding index entries older than its own start time*) and in the first build of the
reporter (commit `c4eb1e4c`, 2026-08-25), whose comment is the only reason ever given: *those calls
belong to a reporter that is no longer running*. The comment is unchanged today (`:5196-5198`). No
section of `EVENT-SCHEMA.md` gives the rule another purpose; `git log -S'reap_reporter_restart' --
fleet-reporter/fleet-reporter.js docs/design/EVENT-SCHEMA.md` prints the two commits.

So the intent is: **close what died with the process that was watching it.** "Older than the flusher"
was the test for that, and it was a fair one while a flusher started only with the machine or after a
crash. It stopped being one when updates began to restart a flusher under running agents (the
`0.6.2` row of `fleet-reporter/UPDATES.md`). Later work has already had to step around it twice: the
light-hook design moved the tray's drain ahead of the close so that finished commands are not reported
aborted (`plan-15513-light-hook.md:320-322`), and the idle-helper tests pin the flusher's start
backwards through a seam so the close selects nothing (`flusherStartSeam()`, `:4637-4646`, whose
comment says a restart *reaps every call older than itself*).

The constraint this plan keeps is the intent. What it replaces is the test.

### 2.3 What a restarted flusher knows, and what it cannot know

**Nothing about a call lives only in the flusher's memory.** Every hook writes what it saw to the
index journal on disk (`journal()`, `:1626`), and each flusher pass writes a snapshot of the folded
index beside it (`writeSnapshot()`, `:4846-4858`). A starting flusher reads both (`foldIndex()`,
`:2113-2183`) and holds, for every open call: its `call_id`, session, tool, the harness's own reference
for it, when it opened, whether it is a dispatch, which agent opened it (`agent_scope_id`), and which
helper it is bound to (`child_agent_id`) (`:1963-1968`, `:2014`). The helper's last sign of life is
there too (`agents`, `:1877-1880`, `:4854`), and so are open requests for a person with the agents each
waits on (`:2029-2032`, `:4852`).

**Hooks do not need the flusher.** On a seat without light hooks every hook is its own process: it
folds the index, writes its records and spools its events whether or not a flusher is alive
(`hookMain()`, `:3634-3666`). On a seat with light hooks the hook leaves its payload in the tray, and
the starting flusher interprets everything waiting there before it closes anything (`:5192-5194`). So
what happened while the flusher was down is on record by the time the start-up close runs.

**What it cannot know** is whether the harness process behind an open call is alive. No hook carries a
process id, and a terminal that is killed outright sends nothing. The running flusher cannot know that
either: a restart neither adds to nor removes from what the seat knows about its calls.

**What it can know for certain** is whether the machine has restarted since a call opened. A call
opened before the machine's last start has no process left to finish it.

What can be lost while a flusher is down, and is the same with it up:

| Loss | Code | What the index is left with |
|---|---|---|
| a full tray drops deliveries (light hooks) | `K.INBOX_FILES`, `K.INBOX_BYTES`, `:149-150`; counted `inbox_dropped`, `:5073-5078` | an open entry whose close was dropped |
| the seat is disabled for a while | `hookMain()` returns before interpreting, `:3646` | entries open at the switch stay open |
| a terminal is killed | no hook fires | its open entries stay open |

## 3. The change

### 3.1 The new test

The start-up close selects an entry when it opened **before the machine's last start**:

```
bootAt  = now() - os.uptime() * 1000
select  = started_at < min(flusher start, bootAt)
```

`os.uptime()` is the Node runtime's reading of how long the machine has been up; the reporter already
loads `os`. `now()` is the seat's clock (`:284`), the clock `started_at` was written on. The `min`
keeps the existing bound: nothing opened after the flusher started is ever selected, as today.

Everything else in the block is unchanged: the drain before it, the fold, the seat write lock, the
`reapOne()` it calls, the two wire values. The comment above it changes to say what the code does.

**Nothing is persisted and nothing new is read from disk.** The test uses the index the flusher
already folds and one call into the runtime. So there is no file to be missing, stale, or written by
another version ([§ 4.3](#43-every-sequence-a-person-produces), rows 12 and 13).

**The seam for the tests.** The acceptance suite runs the reporter on a pinned clock
(`FLEET_REPORTER_NOW_MS`), and an entry's age on that clock has no relation to the test machine's real
uptime. So the instant of the machine's start is read through one timing-only seam beside the existing
ones, `FLEET_REPORTER_BOOT_MS`: when set to a number it is `bootAt`. It gates nothing else. Because
the selection is bounded by the flusher's start, the widest thing any value of it can do is today's
behaviour. `flusherStartSeam()` stays: tests of a long-running flusher still need it for calls of the
main agent's that predate a one-pass flusher.

### 3.2 Why this is the whole fix

Both symptoms on the card come from one deletion: the dispatch's entry leaves the index. With the entry
kept, the code that already exists does the rest:

- the helper's next command finds the dispatch by `child_agent_id` and names it (`:3034-3038`);
- its `SubagentStop` finds it, reaps the helper's own open commands, closes the dispatch `completed`
  and sends the stop (`:3224-3276`);
- a command that was waiting for a person closes by its own harness reference when it is answered, and
  drops the wait (`matchClose()`, `:2190-2200`; `dropFromWaits()`, `:3397-3407`);
- the flusher goes on judging the helper idle or working from its kept instant
  (`judgeSubagents()`, `:5478-5493`).

[Appendix A.2](#a2-the-same-example-with-the-new-test) runs the card's example against a scratch copy
of the reporter with only the selection line changed: twelve `tool.start` events with
`parent_call_id` set, no close at the restart, and the helper's stop sends `tool.end` and
`subagent.stop` with `subagent_stop_hook`. That is a measurement of the rule, not the build.

### 3.3 Rejected alternatives

| Alternative | The mechanism it turns on | Why not |
|---|---|---|
| **A server rule that ignores a `reap_reporter_restart` close while the seat waits** | the fold withholds the close | withdrawn on card#16149: the row then has nothing on the wire that can end it, because the helper's real stop is never sent (`plan-16149-keep-showing-wait.md` § 3.6). It also leaves the over-count |
| **Keep only helpers: spare a dispatch bound to a helper, and the commands open under it** | the predicate of the `/clear` carry (`:2716`), plus a set of kept helpers | it leaves the main agent's commands closed at a restart, and that turns an existing guess against the kept helper. A main-agent command waiting for a person is closed at the restart; its tombstone lasts 15 minutes (`K.TOMBSTONE_MS`, `:110`); answered later, its close matches no reference, and `matchClose()` then closes the **only open call** of the seat (`sole_open`, `:2195-2196`), which is now the kept helper's dispatch. The helper leaves the floor and the over-count is back. It is also two classes of call where one rule does. [Test R4](#8-the-build) plants this version |
| **Persist a "calls to keep" file at shutdown** | the stopping flusher writes what is alive | a flusher that crashes writes nothing, so the file is absent exactly when it matters; and the stopping flusher knows nothing the index does not already hold |
| **Ask the operating system whether the harness is alive** | record a process id per call, probe it at start | no hook payload carries the harness's process id, a light hook starts no process of the reporter's to read it from, and a process id is reused |
| **Stop closing at start altogether** | delete the block | after a machine restart every recorded call is dead, and the block is what says so. Without it a dead helper comes back with its seat under card#16149's ruling 1 and stays while the desk waits (`plan-16149-keep-showing-wait.md` § 13, route A) |
| **Close a kept helper after a fixed silence, in the reporter** | a reporter-side ceiling | a second clock for a fact the server already bounds, and a helper waiting hours for a person is silent and alive; card#16106 put that bound on the server, where a guessed close can be undone by the helper's next command (`app/Fold/Projector.php:690-715`) |

## 4. What follows from it

### 4.1 The population

The rule covers **every entry of the call index at a flusher's start**, of either kind (a command, a
dispatch), of any agent (the main agent, a helper, a helper's helper). It is one predicate over
`ix.calls` at one call site; `grep -n "reap_reporter_restart" fleet-reporter/fleet-reporter.js` prints
that site and no other.

The flusher starts by these routes, and each runs the same block: the installer's restart
(`fleet-reporter/install.js:460`, `:493`, `:545`), a hook that finds the lock older than 90 seconds
(`maybeRespawnFlusher()`, `:3523-3534`), the operating system's supervisor (the crontab line on Linux,
`REPORTER-INSTALL.md` § 3.4), and the machine's start.

Calls of the main agent are covered on purpose, not in passing: [§ 3.3](#33-rejected-alternatives),
second row, is the route by which leaving them out breaks the helper.

### 4.2 What takes a dead helper off

A helper that is no longer running when the reporter comes back is taken off by one of these. Each
exists today and is how a dead helper leaves on a seat whose reporter never restarted.

| # | What happened | What takes it off | Where |
|---|---|---|---|
| 1 | the helper finished; its stop fired while the flusher was down | the stop itself: the hook wrote it, or it waited in the tray and is read before the close | `:3224-3276`; `:5192-5194` |
| 2 | the terminal was closed, and the harness sent its session's end | the session-boundary reap closes every call of that session, helpers included | `reapSessionBoundary()`, `:2715-2739` |
| 3 | the helper died but its agent lives | the agent's next finished turn: its `Stop` lists the helpers still running, and a dispatch it does not list is closed | `turnReapScope()`, `:2622-2631` |
| 4 | the machine restarted | the start-up close, by the new test | [§ 3.1](#31-the-new-test) |
| 5 | the terminal was killed outright and the machine stayed up | nothing from the seat. The server lets the helper go an hour after its last command, or after 15 minutes out of contact | `app/Fold/Projector.php:59-61`, `:641-643`; `app/Fold/ServerClose.php:21` |

Row 5 is the only one with a wait, and it is the wait a killed terminal has on any day. While the
helper's desk says it needs a person, card#16149 holds the helper for as long as the desk waits; that
is its ruling 3, and its open defect § 3.7 (a dead helper renewed by later waits) is the same after
this plan as before it.

**The reporter's own record of row 5** stays in its index until the machine restarts, or the session
is resumed and its next `Stop` closes it. That is true today of any seat between two flusher starts.
What it costs is counted, not hidden: the entry is in the heartbeat's `open_calls` (`:4816`), and an
index that reaches `K.OPEN_CALLS` entries drops its oldest and counts `open_call_index_overflow`
(`capIndex()`, `:2052-2053`), which raises the seat's `index_overflow` flag (`:236`). No fold rule reads the
heartbeat's `open_calls`: `grep -n "open_calls" server/app/Fold/Projector.php` prints nothing, and the
seat's state counts the `calls` table itself (`app/Fold/SeatFacts.php:88-89`).

### 4.3 Every sequence a person produces

*Floor* is the helper and its desk; *lobby* is the *turns finished* figure. "As today" means the
sequence is untouched by this plan.

| # | Sequence | Today | After |
|---|---|---|---|
| 1 | The reporter restarts while a helper is in the middle of a command | the command and the helper are closed `aborted`. The command's real close arrives and overrides the abort if it is within 15 minutes; the helper is gone; each later command is a turn | nothing is sent at the restart. The command closes by its own reference; the helper stays; the lobby does not move |
| 2 | A helper waits for a person; the reporter restarts; the person **approves** hours later | the helper leaves at the restart; the pennant stays; on approval the command's close matches nothing or a guess; the helper is never drawn again; the pennant stays until the helper's turn ends or a person types | the helper stays beside the waiting desk. On approval the command closes by its reference and the pennant comes down (`granted`, `call_close`). The helper works on, drawn, and leaves at its stop |
| 3 | The same, and the person **refuses** | the helper is gone; a refusal fires no hook, so the pennant stays until the helper's turn ends or a person types | the helper stays. The pennant's end is card#16008's rule, unchanged: at the helper's stop, which is now found and sent (`agentsEndedWith()`, `:3389-3391`), or when a person types |
| 4 | The helper finished during the gap, before its stop was sent on | its stop was written by its hook or read from the tray; the close finds nothing to do | as today. The spooled stop is sent by the new flusher from the saved position |
| 5 | The terminal was closed during the gap | [§ 4.2](#42-what-takes-a-dead-helper-off) row 2 | as today |
| 6 | The terminal was killed during the gap, the machine stayed up | the helper leaves at the restart | the helper leaves by [§ 4.2](#42-what-takes-a-dead-helper-off) row 5: up to an hour after its last command. [§ 11](#11-questions-that-are-the-product-owners) |
| 7 | Two restarts in a row | the first closes everything; the second finds nothing | neither closes anything. The rule reads no state of its own, so a second start decides as the first did |
| 8 | Several helpers of one agent are out | all leave; their commands all count as the agent's turns | all stay; each command names its own helper's dispatch |
| 9 | A helper's own helper | both leave | both stay: each is an entry like any other. That the harness lets a helper dispatch a helper is **unverified** ([§ 12](#12-what-was-validated-and-what-was-not)); the rule does not depend on it |
| 10 | The seat is out of contact across the restart | the server lets the helper go at 15 minutes. The backlog then carries the restart's `aborted` close, which is the seat's own word, so the helper's next command does not bring it back (`Projector.php:700-714`) | the server lets it go at 15 minutes on its guess. Nothing in the backlog closes it, so its next command brings it back, as card#16148 built |
| 11 | The machine restarts (with or without a helper waiting) | everything is closed `reporter_restart` | as today. card#16149's route A holds as written |
| 12 | **Upgrade**: the index was written by an older reporter, the new one starts | — | the new flusher is the one that starts, so the upgrade itself keeps the helpers. The index format does not change: `child_agent_id` and `started_at` have been in every entry since the versions that introduced them, and the rule reads only `started_at` |
| 13 | **Downgrade**: an older flusher starts on an index the new one wrote | — | it closes every older call, as it always did. The seat is back to today's behaviour from that start |
| 14 | A machine wakes from sleep and a hook starts a second flusher | the second flusher closes every older call | it closes nothing: the machine did not restart. What `os.uptime()` reports across a sleep on each operating system is **unverified** ([§ 12](#12-what-was-validated-and-what-was-not)); if it leaves the sleep out, calls opened before a long sleep read as older than the machine and are closed, which is today's behaviour |
| 15 | A command of the **main agent** waits for a person across a restart | closed at the restart; the pennant stays; answered within 15 minutes the abort is overridden, later the close is matched by a guess (`FLOOR.md:3009-3015`) | not closed. Its own close ends it and drops the wait, however long the person takes |

## 5. The reporter's cost, measured

The operator's rule is that the reporter is never a compute burden, and that this outranks timely
reporting.

**Per hook event: nothing is added.** The change is inside `flusherMain()`'s start-up block. No hook,
no tray delivery and no flusher pass executes a line of it. After a restart a hook does **less** than
today on a seat with a helper out: its lookup finds the dispatch, where today each of the helper's
commands counts `agent_bind_unresolved`.

**Per flusher start: one `os.uptime()` call.** No file is opened by the reporter, nothing is written.

| What | Figure | Method |
|---|---|---|
| one `os.uptime()` call | 0.34 ms each | 100,000 calls in one Node 22 process, wall time by `process.hrtime`, [A.3](#a3-the-cost-of-the-reading). The host is a container whose `/proc/uptime` is served by a file system in user space, which is why it is this slow; it is the slow case |
| the reading plus a selection over a full index (`K.OPEN_CALLS` entries) | median 0.37 ms, 99th percentile 0.47 ms, largest 1.4 ms | 2,000 runs, same program. The selection timed there is the rejected two-class one of [§ 3.3](#33-rejected-alternatives), which does strictly more work than the chosen test, so the figure is an upper bound |
| a whole one-pass flusher start, today's reporter | 176 to 192 ms | five starts, alternated with the row below, on the private home of A.1; host load average about 19 |
| the same with the new test | 178 to 193 ms | five starts, scratch copy of A.2. The difference is inside the spread |
| written at a restart with one helper out | today: for each helper, one journal line and two spooled events; for each other open call, one journal line and one event. After: none | the spools of A.1 and A.2 |

**What the builder measures again,** on the built reporter, with A.4's alternating starts: the median
start of the built reporter against the base's. **The design is wrong if** the built start is more than
5 ms slower at the median, or if any hook's path changes at all (`git diff` of the build touches no
function a hook or a pass runs). Two starts of one build differed by up to 17 ms here, so one
pair shows nothing: A.4 asks for at least twenty alternating rounds and compares medians.

**What grows over time:** an entry of a killed terminal stays in the index until the machine restarts
([§ 4.2](#42-what-takes-a-dead-helper-off)). The index is capped at `K.OPEN_CALLS` entries and each
fold reads all of them, so the fold's cost is bounded by the cap it already has.

## 6. The server: nothing changes

| Question | Answer | Where |
|---|---|---|
| What does the server do with a `reap_reporter_restart` close for a dispatch? | closes the row with the wire's values, like any `tool.end` and `subagent.stop`. It is the seat's word, not a guess, so a later command does not reopen it | `Projector.php:717-776`, `:875-928`; `ServerClose::GUESSES`, `ServerClose.php:21` |
| Does the value stay valid? | yes: it is still sent after a machine restart | `app/Ingest/KindRegistry.php:217`, `:232` |
| Do events an older reporter already sent fold correctly? | yes, as they did. This plan changes no fold rule, so a row closed by an old seat's restart stays closed | — |
| What does a replay of the event log reproduce? | exactly what it reproduces today. An updated seat's log simply holds no restart close for a call that lived on | `app/Console/Commands/RebuildCommand.php` |
| `helper_returns` (card#16148) | unchanged. A helper kept across a restart never left, so there is no absence to record. One let go on a guess while its seat was out of contact still returns at its next command, and now does so after a restart too ([§ 4.3](#43-every-sequence-a-person-produces) row 10) | `Projector.php:700-714` |
| The lobby's count | unchanged code. It counts *working* to *idle* transitions; with the dispatch open the desk stays *working* through the helper's commands | `app/Read/Headlines.php:32-44`; `Derivation.php:56-58` |
| A new wire field? | none. The data that answers the question is the dispatch's own open call, which the reporter now keeps | — |

`CURRENT_REPORTER_VERSION` moves with the reporter's version (`app/Ingest/SchemaVersions.php:63`); that
is the only server line the build touches.

## 7. The two symptoms, on the card's example

One real turn. The agent dispatches a background helper and ends its turn; the reporter is updated; the
helper runs twelve commands and stops.

| Moment | Today: desk, helper, lobby | After: desk, helper, lobby |
|---|---|---|
| the turn ends, the helper is out | *working*, drawn, 0 | *working*, drawn, 0 |
| the reporter restarts | *idle*, gone, **1** | *working*, drawn, 0 |
| each of the twelve commands starts and ends | *working* then *idle*, not drawn, **+1 each** | *working*, drawn and busy, 0 |
| the helper stops | nothing is sent | *idle*, leaves by the elevator, **1** |
| **total** | **13 turns finished**, the helper absent for all its work | **1 turn finished** |

The wire for both columns is in Appendix A.1 and A.2. The lobby figures are read from the fold's code
([§ 2.1](#21-the-start-up-close)), and the *13* is the card's own observation; neither column was
driven through a server here ([§ 12](#12-what-was-validated-and-what-was-not)).

The second symptom is [§ 4.3](#43-every-sequence-a-person-produces) rows 2 and 3: the waiting helper
stays beside its desk until the person answers, which is the operator's ruling on card#16149.

**The limit.** A seat on a reporter older than the version this builds keeps today's behaviour in
every row above: the helper leaves at each restart of that seat's reporter, its later commands count
as turns, and a helper waiting for a person disappears. Updating the seat is the fix, and the update
is itself the first restart that keeps its helpers. The lobby's figure for the trailing 24 hours keeps
whatever an old restart already put in it until those hours pass.

## 8. The build

**One pull request**, reporter and documents together, because the documents state the rule the code
implements. Title ends `(closes card#16156)`.

| Part | What |
|---|---|
| `fleet-reporter/fleet-reporter.js` | the selection of [§ 3.1](#31-the-new-test) in `flusherMain()`'s start-up block, with its comment; the `FLEET_REPORTER_BOOT_MS` seam beside `flusherStartSeam()`; `REPORTER_VERSION` to the next patch version |
| `server/app/Ingest/SchemaVersions.php` | `CURRENT_REPORTER_VERSION` to the same value |
| `fleet-reporter/UPDATES.md` | a ledger row, touch `artifact` (`bin/reporter-version-guard.py` fails the pull request without it) |
| `docs/changelog.d/16156.md` | one line |
| the documents of [§ 9](#9-the-documents-the-change-makes-wrong) | in the same change |

**The suite's rig pins the machine's start.** `fleet-reporter.selftest.py`, `light-hook.selftest.py`
and `install.selftest.py` run on pinned clocks, some of them days apart, and a test machine may have
been up for two minutes. Each rig's environment sets `FLEET_REPORTER_BOOT_MS=0` (*the machine has
been up since before every trace*) for every process it starts, and the tests of the machine-restart
case set it to an instant after their opens. One test runs with the seam unset, on the real clock, so
the reading itself is exercised (R8).

**New tests,** in `fleet-reporter.selftest.py` beside the AT-29 rigs. Each is seen red on a copy of
the reporter carrying the planted defect, then green.

| # | Test | Asserts | Planted defect that turns it red |
|---|---|---|---|
| R1 | The card's example | a dispatch bound to a helper, the turn ended with the helper listed as running, a flusher restart, twelve commands under the helper, its stop: no `tool.end` at the restart; every command's `parent_call_id` is the dispatch's `call_id`; the stop sends `tool.end` and `subagent.stop`, `completed`, `subagent_stop_hook`; `agent_bind_unresolved` and `subagent_stop_unmatched` are not counted | the old selection (older than the flusher) |
| R2 | A waiting helper is answered after a restart | a helper's command open, the permission notice, a restart, then 20 minutes on the clock, then the command's own close: nothing at the restart; the close is `completed` with `match: harness_ref`; `attention.resolved` is `granted` by `call_close`; the dispatch is still open | the old selection: the match is not `harness_ref` and the dispatch is closed |
| R3 | A machine restart closes everything | the same opens, then a flusher start with the machine's start set after them: every open call closes `aborted` / `reporter_restart` / `reap_reporter_restart`, dispatch included, inner calls first | a selection that is never true (the block deleted) |
| R4 | The main agent's waiting command does not cost the helper | one helper out and idle, a main-agent command open, a restart, 20 minutes, the command's close: `match: harness_ref`, and the helper's dispatch is still open afterwards | the rejected two-class rule of [§ 3.3](#33-rejected-alternatives): the close is `sole_open` and closes the dispatch |
| R5 | Two restarts, several helpers | two helpers of one agent and a helper dispatched by a helper, two flusher starts back to back: nothing is closed by either; a command under each names its own dispatch | the old selection |
| R6 | A terminal closed in the gap | a `SessionEnd` with reason `other` before the restart: the session's calls close `reap_session_boundary`, and the restart closes nothing | none new: it pins [§ 4.2](#42-what-takes-a-dead-helper-off) row 2 against a later change. Seen red by deleting the dispatch from the boundary reap's selection |
| R7 | An index an older reporter wrote | the opens made by the base's artifact, passed as `reporter=` the way the suite passes its defective copies (`fleet-reporter.selftest.py:22`; `git show <base>:fleet-reporter/fleet-reporter.js` into the test's own folder), then a start of the built reporter: nothing is closed and the next command names the dispatch | the old selection |
| R8 | The real reading | no clock seam and no start seam: an open made now, a flusher start now, on a machine up longer than the test: nothing is closed | `bootAt` computed as `now()` (uptime dropped): the open is older than it and is closed |

**Existing tests that state the old rule, and change with it:**

| Test | Today | After |
|---|---|---|
| `fleet-reporter.selftest.py:4722-4730`, *a restarted flusher reaps the waiting command and leaves the wait up* | expects `reap_reporter_restart` | expects no close at the restart, and the command's own close ending the wait as it does now |
| `fleet-reporter.selftest.py:9550-9553`, `:9571-9572`, *a genuine flusher restart reaps the dispatch … and emits no activity at all* | expects `reap_reporter_restart` for the dispatch | splits in two: a flusher restart closes nothing and emits no activity; a machine restart is R3 |
| `fleet-reporter.selftest.py:6287-6291`, `:7285`, and the `FLEET_REPORTER_FLUSHER_START_MS` uses of `light-hook.selftest.py:330-341`, `:367`, `:395`, `:560` | pin the start so the close selects nothing | still pass. Their comments name the old rule and are corrected; whether each still needs its pin is the builder's to check, test by test, and a pin that is no longer needed is removed |
| `plan-15513-light-hook.md:550`'s test (a completion waiting in the tray closes `completed`, not `reporter_restart`) | red when the drain runs after the close | with the new rule it can no longer go red that way on one machine start. It is re-pointed at the machine-restart case, where the drain's order still decides the outcome, and seen red there |

**Server tests:** none change. `AHelperTheServerLetGoComesBackTest`, `TheTurnCarriesOnAfterASilenceTest`
and `At5BlockedTest` feed `reap_reporter_restart` closes to the fold; the value is still sent after a
machine restart and still comes from older seats, so they stay as they are.

**Run before the pull request:** the new rigs and the changed ones, `light-hook.selftest.py` and
`install.selftest.py` (their rigs gain the pin), `python3 bin/reporter-version-guard.py`,
`python3 tools/design/verify-event-schema.py`, `verify-fleet-state.py` and `verify-floor.py` (the
documents below are read by them), and A.4's cost reading. CI runs the whole reporter suite.

## 9. The documents the change makes wrong

| Document | Where | What it says | What it must say |
|---|---|---|---|
| `EVENT-SCHEMA.md` § 8.3 | the table's last row (`:5154`) | *flusher start finding index entries older than its own start time* | *flusher start finding index entries older than the machine's last start*, with a paragraph under the table: why a flusher's own start is not evidence, how the machine's start is read, and what closes a call whose harness died without a machine restart |
| `EVENT-SCHEMA.md` § 8.3 | the carry paragraph's last sentence (`:5254`) | a carry that never pairs is closed by *its own `SubagentStop`, a flusher restart or the server's 60-minute dispatch ceiling* | *a machine restart* in place of *a flusher restart* |
| `EVENT-SCHEMA.md` § 6.6 | the outcome table (`:3089`) | lists `reap_reporter_restart` as a reap | unchanged text; the value's meaning narrows to a machine restart, which the § 8.3 row states |
| `EVENT-SCHEMA.md` § 6.13 | `:3692`, `:3713` | a restarted flusher's reap among the reaps that end no wait; a command *open when the flusher restarted* that closes under an id no longer held | the first stays true for a machine restart; the second no longer arises on one machine start and is said to be a seat behind this version |
| `EVENT-SCHEMA.md` § 6.15 | `:4226-4227` | *A flusher RESTART emits no activity at all: § 8.3's last row reaps every call older than the flusher's own start, the dispatch among them* | a restart emits no activity because the kept entry carries the state the wire was last told (`fleet-reporter.js:2015-2017`); a machine restart closes the dispatch |
| `EVENT-SCHEMA.md` AT-29 | `:8522-8526`, `:8558` | *A one-pass flusher reaps every call older than its own start … which is right for a restart*; *a genuine flusher restart reaps the dispatch* | the seam's reason restated for the tests that still need it; the restart assertion as [§ 8](#8-the-build) splits it |
| `EVENT-SCHEMA.md` § 13, § 14, § 15, § 16 | — | — | an acceptance entry for R1 to R8; the seam in the list of test seams; a decision row with the next free number (read it from the tree: `grep -n "^| [0-9]\+ |" docs/design/EVENT-SCHEMA.md`); the build row |
| `FLEET-STATE.md` § 4.4 | the *not an exit* row (`:694`) | names `reap_reporter_restart` among closes that do not end a wait | true still; one clause that from this reporter version the value follows a machine restart only |
| `FLOOR.md` § 5.1 | `:3009-3010`, `:3014-3015`, `:3020` | three limits of the pennant that begin *when the seat's reporter restarts* | removed for a seat on this version, and kept in one sentence for a seat behind it, in the form the paragraph's last sentence already uses for `0.11.5`. If the builder adds a decision row, its number is read from the tree at build time |
| `FLOOR.md` § 6.9 | `:6388`, a helper at work with no open dispatch: *… restart closed; and one never bound to its call* | a reporter restart is one of the reasons | kept for a machine restart and for seats behind this version, said so |
| `fleet-reporter/UPDATES.md` | the ledger | — | the new row: *Fixed: a helper that is running when the reporter is updated stays on the floor and its commands stay its own* |
| `fleet-reporter/README.md`, `INSTALL.md` | where upgrading is described | — | read at build time for a sentence that says an update drops running helpers; none was found by `grep -n "restart" fleet-reporter/README.md fleet-reporter/INSTALL.md` at this commit, which the builder re-runs |
| `plan-16106-helper-ceiling.md` | *Across a reporter restart* (`:110-114`) | the floor loses the helper at a restart | a dated note that card#16156 ends this from its reporter version on. The plan is a record; its text is not rewritten |
| `plan-16148-helper-comes-back.md` | § 3.7 row C9 (`:507`) | a close at flusher start is the reporter's guess and is not undone | the same dated note |
| `plan-16008-permission-wait.md` | sequence 10 (`:524`), the two restart limits (`:668`, `:688`), the proposed `FLOOR.md` text (`:730-735`) | restart cases of the pennant | the same dated note: sequences 30 and 32 no longer arise on a seat at this version |
| `plan-16149-keep-showing-wait.md` (unmerged, another tree) | § 3.6, § 5 rows 11, 12 and 17, § 12, ruling 3's sentence | a reporter restart takes the helper off for good | [§ 10](#10-how-this-meets-plan-16149) gives the sentence. That tree is not edited from this card |

## 10. How this meets plan-16149

`plan-16149-keep-showing-wait.md` § 3.6 names this card as the owner of *a reporter restart during the
wait*, and its § 3.7 is the open defect of a dead helper renewed by later waits.

**§ 3.6 is met.** A helper waiting for a person is kept across every reporter restart that is not a
machine restart, with its waiting command, so the helper stays beside its desk until the person
answers ([§ 4.3](#43-every-sequence-a-person-produces) rows 2 and 3). The machine-waking-from-sleep
paragraph of § 3.6 is row 14. Its § 5 row 12 (*the reporter restarts while the harness and the helper
live on*) becomes *stays*; row 11 (the machine restarts) stays as written, and so does route A of its
ruling 1 and test U8.

**§ 3.7 is untouched, and is not made worse.** What is left of the restart case there is one route: a
terminal killed outright while the reporter restarts, on a machine that stays up. Before this plan the
restart closed that dead helper; after it the helper is one more dead helper with an open row, and
§ 3.7's defect applies to it as to any other. This plan adds no way of telling a dead helper from a
patient one, and does not claim to.

**The sentence that plan should carry** (in § 3.6, and wherever it lists what closes a helper):

> From the reporter version card#16156 builds, a reporter that restarts closes a call only when the
> machine itself has restarted since the call opened, so a running helper keeps its row, its commands
> and its stop across a reporter update or crash; a restart therefore neither takes a waiting helper
> off the floor nor ends a dead one, and a helper whose terminal was killed leaves by the rules of
> § 3.7 whether or not the reporter restarted in between.

Ruling 3's own sentence there reads *unless its seat reports it closed (it stops, its agent's turn or
session ends with it, or the seat's reporter restarts)*; the last clause becomes *or the seat's
machine restarts*.

## 11. Questions that are the product owner's

**Q1. What should the floor show when a terminal is killed outright during a reporter restart, on a
machine that stays up?**

The reporter cannot tell that helper from a live one: a killed terminal sends nothing, with or without
a restart.

- **It stays as any killed terminal's helper stays (recommended, and what the design builds).**
  *Example:* a helper last ran a command at 14:00. At 14:05 the reporter is updated and, in the same
  minute, the terminal's process is killed. The helper is drawn, idle, until 15:00, when the server
  lets it go. On a day with no update the same kill shows exactly that. If its desk was waiting for a
  person, card#16149's ruling 3 governs it, as on any day.
- **It leaves at the restart.** *Example:* the same helper is gone at 14:05. But the only way to do
  that is to close every helper at every restart, which is today's behaviour: a helper that was alive
  at 14:05 is gone too, and each command it then runs is counted as a turn. There is no version of
  this answer that removes only the dead one.

*Recommendation:* the first. It costs a dead helper up to an hour on the floor in a rare case, and it
is the price of never removing a live one.

No other question is the operator's. That a machine restart still closes everything is not a choice:
after it nothing is alive.

## 12. What was validated, and what was not

**Validated here**

- The root cause, driven against the reporter at this commit in a private home (A.1), matching the
  card's and card#16149's reading of the code line for line.
- The rule, driven the same way against a scratch copy with the one selection line changed (A.2).
- The cost figures of [§ 5](#5-the-reporters-cost-measured) (A.3, A.4).
- On the development host, a Linux container, `os.uptime()` equals `/proc/uptime` and counts from the
  container's own start, not the host's (A.3 prints both, and the host kernel's `btime`, which is days
  earlier). A container restart is therefore read as a machine restart, which is right: no process
  survives it.
- Every `path:line` above was read at this commit while writing.

**UNVERIFIED**

| Item | What would verify it |
|---|---|
| The lobby's figures of [§ 7](#7-the-two-symptoms-on-the-cards-example) (*13* and *1*) were not driven through a server. The *13* is the card's observation; the *1* is read from `Derivation.php:56-58` and `Headlines.php:32-44` | feed A.1's and A.2's spools to a server test and read `Headlines::build()` |
| What `os.uptime()` reports across a **sleep**, on Linux, macOS and Windows. The development host does not sleep | on a laptop of each kind: read it, sleep ten minutes, read it again. If the sleep is left out, [§ 4.3](#43-every-sequence-a-person-produces) row 14 falls back to today's behaviour for calls opened before a long sleep |
| Whether a **Windows shutdown with fast start-up** resets what `os.uptime()` reports. If it does not, calls from before the shutdown are kept though dead, and leave by [§ 4.2](#42-what-takes-a-dead-helper-off) row 5 | read it before and after a shutdown and start on a Windows seat |
| That the harness fires `SessionEnd` when a terminal window is **closed** (as against quit from inside), and with which `reason`. The reporter's enum and fixture show the hook exists (`:167`, `fixtures/hooks/SessionEnd.json`), not when it fires | a capture on an interactive seat |
| That the harness lets a helper dispatch a helper. The reporter's code allows for it (`:3233-3234`); no recorded event in this tree shows one | a capture, or a query of the store for a dispatch row whose `agent_scope` is `subagent` |
| A machine whose clock was wrong at start and stepped later: calls opened before the step can read as older than the machine (closed, today's behaviour) or younger than it after a restart (kept though dead, [§ 4.2](#42-what-takes-a-dead-helper-off) row 5) | not driven; both directions end in a state the design already has an exit for |
| The built reporter's start cost | A.4 on the build; the limit is in [§ 5](#5-the-reporters-cost-measured) |

**What could falsify the design, and the check for each**

| Hazard | The check |
|---|---|
| The entry is kept but some other path closes the helper wrongly after a restart | R2, R4: the dispatch is still open after the unrelated closes |
| The machine-restart close stops working | R3, and R8 for the real reading |
| The suite passes or fails with the test machine's uptime | the rigs pin the seam; R8 is the one test that reads the real value, and it asserts only a just-opened call |
| Dead entries pile up on a seat that never restarts | `open_calls` on the heartbeat, `open_call_index_overflow`, the `index_overflow` flag |

**Deliberately not defended**

- A seat whose terminals are killed outright so often between machine restarts that the index reaches
  its cap. It needs as many killed terminals with calls open as `K.OPEN_CALLS`, the oldest entry is
  the one dropped, and the drop is counted. A sweep for such entries would be a reporter-side clock
  for a fact the server already bounds ([§ 3.3](#33-rejected-alternatives), last row).
- `os.uptime()` failing. No route to it is known on a supported runtime; if it returned a
  non-number, no entry would compare as older and nothing would be closed, which is the safe side.

## 13. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| A dispatch call that is open on the wire is one the reporter still holds and will name in its helper's commands and close at its stop | the reporter, from this version (`EVENT-SCHEMA.md` § 8.3, § 8.5) | nobody on the server. The fold trusts `parent_call_id` and the stop | whether the helper is alive. The server bounds that with its hour of silence |
| `reap_reporter_restart` means the seat's machine restarted, from this version; from an older reporter it means any flusher start | the reporter; the heartbeat carries the version | nobody. No server rule reads the difference | which of the two an old event meant |
| The machine's start is read correctly | the operating system, through the runtime | the reporter's R8, for a call just opened | sleep and fast start-up behaviour on machines not tested ([§ 12](#12-what-was-validated-and-what-was-not)) |
| A seat is on this version | the seat's operator, by updating | the site's *reporter outdated* notice (`SchemaVersions::CURRENT_REPORTER_VERSION`) | — |

---

## Appendix A — the measurements

All four ran under a private `HOME` and spool in a scratch folder, with `FLEET_REPORTER_CONFIG`
naming a config of three keys (`seat_id`, an absolute `spool_dir`, `enabled: true`) and no site, so
nothing was sent anywhere. A fresh `flusher.lock` was written before each hook so that no hook
started a flusher of its own; the only flushers were one-pass (`FLEET_REPORTER_ONE_PASS=1`) and
exited by themselves. No installer was run and the seat's live reporter was not touched.

### A.1 The card's example against today's reporter

Hooks, in order, each as `node fleet-reporter.js hook <Name>` with the payload on standard input:
`SessionStart` (startup); `UserPromptSubmit`; `PreToolUse` (`Agent`, `tool_use_id` D);
`SubagentStart` (`agent_id` X); `PostToolUse` (`Agent`, D, `tool_response: {status:
"async_launched", agentId: X}`); `Stop` (`background_tasks: [{id: X}]`). Then the lock is removed and
one one-pass flusher runs (the restart). Then twelve pairs of `PreToolUse` / `PostToolUse` (`Bash`,
`agent_id` X), then `SubagentStop` (X). The spool's events after the restart, with repeats counted:

```
 1x  tool.end        Agent aborted reap_reporter_restart
 1x  subagent.stop   aborted reap_reporter_restart
12x  tool.start      Bash subagent parent_call_id=null
12x  tool.end        Bash completed post_tool_use
     counters: agent_bind_unresolved 12, subagent_stop_unmatched 1; no event for the SubagentStop
```

### A.2 The same example with the new test

A scratch copy of `fleet-reporter.js`, never committed, with the selection of `:5203` changed to
`started_at < Math.min(startedAt, now() - os.uptime() * 1000)` and nothing else. The same hooks:

```
12x  tool.start      Bash subagent parent_call_id=<D's call_id>
12x  tool.end        Bash completed post_tool_use
 1x  tool.end        Agent completed subagent_stop_hook
 1x  subagent.stop   completed subagent_stop_hook
     nothing at the restart; neither counter raised
```

### A.3 The cost of the reading

One Node process (`v22.22.1`, Linux): print `os.uptime()`, `/proc/uptime` and `btime` from
`/proc/stat`; time `os.uptime()` over 1, 1,000 and 100,000 calls with `process.hrtime.bigint()`; then
2,000 timed runs of the reading plus a selection over an array of `K.OPEN_CALLS` synthetic entries,
sorted for the median, the 99th percentile and the largest.

### A.4 Flusher starts, alternated

On A.2's spool, five rounds of: remove the lock, time one one-pass flusher of the reporter at this
commit, remove the lock, time one of the scratch copy, wall time from `date +%s%N` around each. The
builder repeats it with the built reporter in the second place and at least twenty rounds, and
compares medians.
