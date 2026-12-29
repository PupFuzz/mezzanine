# Plan — a helper stays on the floor for as long as it is heard from (card#16106)

**Status:** designed, not built, not yet reviewed. Nothing here is decided until the review and the
product owner's answers to [§ 11](#11-decisions-only-the-product-owner-can-make).

**Scope:** one card, one server change. No reporter change, no wire change, no schema change.

Citations are `path:line` at commit `44f87957` (`origin/dev` when this was written), with `server/` as
the root for code paths unless the path starts with another top-level folder. A line number is a
pointer: the named function, column or section is the claim.

Every figure about real helpers comes from one sample of the development sandbox's store, taken on
2026-12-29, and [Appendix A](#appendix-a--the-measurement) holds the queries and the program that print
it. A figure is a reading of that sample and moves with the next one: re-run the appendix.

---

## Summary for the operator

- **The defect is real and common.** In 14.1 days, 460 of 10,649 helpers outlived 60 minutes and were
  taken off the floor while they worked. 527.6 hours of helper work were not shown.
- **The card's candidate does not fix it.** A helper's activity reports are sent only when it changes
  between working and idle. A helper that works steadily sends none: 166 of the 460 long helpers sent
  no activity report in their whole life. Renewing on activity reports alone would still drop 337.
- **What does arrive, every time a live helper does anything, is the start of each of its own
  commands**, and each one names the helper it belongs to. The recommendation is to renew the helper's
  time limit on each of those. On the sample that leaves 12 helpers dropped early and 36.2 hours not
  shown, against 460 and 527.6 today.
- **The limit stays 60 minutes, and now measures silence instead of age.** A helper leaves the floor
  when it stops, or 60 minutes after the last command it started.
- **The change is about ten lines in the fold**, one more single-row write for each command a helper
  starts (about 25,400 a day on the sample, fleet-wide), and it needs nothing from the reporter.
- **Two questions are the product owner's** ([§ 11](#11-decisions-only-the-product-owner-can-make)): what
  the Stats page says about figures recorded before the fix, and whether a helper that fell silent for
  an hour and then resumed should come back to the floor.

---

## 1. The problem, in the product's terms

A person watching the floor sees an agent's helpers as interns at its desk. An agent that hands a long
job to a helper (a build, a review) often ends its own turn and waits. An hour after the helper
started, the intern disappears and the agent's desk shows *unsure*, although the helper is still at
work and will be for another hour or two. The Stats page records what the floor showed, so it records
the same absence for good.

What should happen: a helper stays on the floor for as long as it keeps reporting that it is alive,
and leaves when it stops or when it has really gone silent.

## 2. What the code does today, and what the card had right

Each statement of the card was checked against the code at `44f87957`.

| The card says | Checked | Where |
|---|---|---|
| The server gives every dispatch call a fixed ceiling when it opens: received time + 60 minutes | true | `app/Fold/Projector.php:61` (`ORPHAN_DISPATCH_MS`), `:657` (`toolStart()`), `:829` (`subagentSpawn()`, for a spawn that arrives before its `tool.start`) |
| Nothing renews it; `subagentActivity()` does not touch the column | true | `Projector.php:928-957` writes `activity_state` and its own three ordering columns, and nothing else. The search in [§ 5](#5-every-reader-and-writer-of-the-ceiling) finds no third writer |
| `Sweep::orphanCloses()` closes the call at the next pass after the ceiling | true | `app/Sweep/Sweep.php:288-332`; a pass runs every 15 s (`Sweep::CADENCE_S`, `:81`) |
| The floor drops the helper | true | `SeatFacts::openSubagents()` (`app/Fold/SeatFacts.php:448`) reads open dispatch rows, `closed_at IS NULL` |
| With no open turn the agent renders finished or unsure | true for *unsure*; *finished* was not reproduced | the agent's last `turn.end` carried `background_tasks_open` of 1 or more, which rule 4 refuses (`app/Fold/Derivation.php:75`, `:100`), so the seat is `unknown`. `plan-15935-delight.md:287` reads it the same way |
| A helper "keeps sending `subagent.activity`" | **false** | the reporter sends it on a change only: `idle` after 60 s with no command (`judgeSubagents()`, `fleet-reporter/fleet-reporter.js:5350`), `working` at the next command (`:3006-3010`). A helper that never pauses for 60 s sends none. `EVENT-SCHEMA.md` § 6.15 says so: *two edges, one per member* |
| The real stop "only moves `closed_received_at`" | **incomplete** | the stop carries `match: 'agent_id'` or `'sole_open'` (`fleet-reporter.js:3203`, `:3213`), which is not the `tombstone_ref` branch. It lands on the last branch of `toolEnd()` (`Projector.php:786-791`): no server close writes the row's `applied_*` triple (`app/Fold/ServerClose.php:30`), so the stop is newer and **rewrites the whole close**: `closed_at`, `closed_received_at`, `outcome`, `abort_reason`, `duration_ms`, `match_kind`, `close_source` |

The second correction matters for anyone measuring the defect: the server's early close leaves no trace
on the `calls` row once the stop arrives. Only 11 helper rows in the sample still read `server_orphan`,
while 460 were closed that way and later overwritten. The trace that survives is the
`orphan_timeout_closes` counter and the `orphan_timeout` transition rows.

## 3. What a live helper actually sends

Read from the reporter (`fleet-reporter/fleet-reporter.js`) and `EVENT-SCHEMA.md`.

| The helper is | What reaches the server | Source |
|---|---|---|
| starting a command | `tool.start` with `agent_scope: subagent` and `parent_call_id` naming the helper's dispatch call | `fleet-reporter.js:2996-3000`, `:3026-3032`; D1 § 6.5 |
| finishing a command | `tool.end` for that command. It does not carry `parent_call_id`; the server's row for the command does | `:3135-3139` |
| working without pause | no `subagent.activity` at all | D1 § 6.15 |
| quiet for 60 s (thinking, or waiting) | one `subagent.activity` `idle`, within 60 s plus one 10 s pass. Then nothing until its next command | `K.SUBAGENT_IDLE_MS`, `K.FLUSH_MS`, `:94`, `:86` |
| resuming | `subagent.activity` `working`, immediately before the `tool.start` of the command it resumes with | `:3006-3010` |
| in the middle of one long command | nothing. The command's own row is open, with the ordinary 15-minute ceiling | D1 § 12.5 |
| waiting on a helper of its own | nothing from itself. The inner helper's commands name the **inner** dispatch call, whose own `tool.start` named the outer one once | `:2996-3000` |
| stopping | `tool.end` (`close_source: subagent_stop_hook`, `match: agent_id`, or `sole_open` when the binding record was lost) and `subagent.stop` | `:3203-3233` |
| never bound to its dispatch call | its commands carry `parent_call_id: null`, counted `agent_bind_unresolved` | `:2999` |

So the one signal that is present for every bound, live helper is the `tool.start` of each of its
commands. Every `working` report is followed at once by such a `tool.start`, and an `idle` report is a
statement of silence. An activity report therefore carries no evidence of life that a command start
does not carry better, and the sample agrees: adding activity reports to command starts changes no
figure ([§ 4.3](#43-the-window-and-what-it-stands-on)).

**Across a reporter restart.** A restarted flusher closes every call older than itself, helpers
included (`fleet-reporter.js:5072-5077`; D1 § 8.3's last row), as `aborted` / `reporter_restart`. That
is a close on the wire. The helper works on, but its later commands find no open dispatch to name and
carry `parent_call_id: null`. The floor has lost that helper whatever the server's ceiling says, and
this plan does not change that. Two helper rows in the sample were closed this way.

**Across a context clear.** The reporter carries a bound helper into the new session and sends no
close (D1 § 8.3, *a `/clear` does not end a running subagent*). The server leaves a carried call open
(`Projector.php:279-284`). The helper's commands are matched by its agent id, in any session
(`fleet-reporter.js:2998`), so they keep naming the same dispatch call and the renewal below keeps
working across the clear.

## 4. The mechanism

### 4.1 The chosen shape

**The fold renews a helper's ceiling each time it folds the start of one of that helper's commands.**
The ceiling then measures how long the server has heard nothing from the helper, and no longer how old
the helper is.

In `Projector::toolStart()`, once for each event whose `parent_call_id` conforms, one statement:

```sql
UPDATE calls
   SET orphan_due_at = GREATEST(orphan_due_at, :received_at + INTERVAL 60 MINUTE)
 WHERE seat_ref = :seat_ref AND call_id = :parent_call_id   -- the unique key uq_call
   AND is_dispatch = 1
   AND closed_at IS NULL
   AND orphan_due_at > :received_at
```

`:received_at` is the event's `received_at`, the clock every ceiling already runs on
(`FLEET-STATE.md` § 4.7), and the 60 minutes is `ORPHAN_DISPATCH_MS`, the constant the open already
uses. Nothing else changes: the open still writes received + 60 minutes, the sweep still closes a row
whose `orphan_due_at` has passed, and the stop still closes the row.

Each condition, and the ordinary route to the state it is there for:

| Condition | The state | How it is reached | What happens without it |
|---|---|---|---|
| `GREATEST(…)` | a command start whose receipt is earlier than one already folded | two batches of one agent committed out of receipt order, which a holder of that agent's token can send at will | the ceiling moves backwards by the difference |
| `is_dispatch = 1` | `parent_call_id` names an ordinary call | not from the reporter, which names dispatch calls only. A holder of an agent's token can send it | an ordinary call's 15-minute ceiling becomes 60 minutes, and its desk reads *working* for that long after the call was lost |
| `closed_at IS NULL` | the helper's row is closed and its ceiling has not passed | an agent's machine sleeps for 20 minutes during a helper's work: the sweep closes the helper when the agent goes offline, the machine wakes, the helper's next command arrives | the ceiling of a row that is off the floor moves. The Stats rule in [§ 6](#6-the-stats-plan) rests on a closed row's ceiling standing still |
| `orphan_due_at > :received_at` | the ceiling had already passed when the command start was received | a helper silent for more than 60 minutes that then resumes, with the row still open: in the 15 s before the next sweep pass, while the sweep is not running, and **on every rebuild**, which reopens a call the sweep had closed and folds the later events again | see [§ 4.2](#42-the-fold-stays-deterministic-under-replay) |

No row is created and no counter is added. A `tool.start` that names a call the server does not hold
matches nothing.

### 4.2 The fold stays deterministic under replay

`FLEET-STATE.md` § 6.6 requires a rebuilt seat to equal the incrementally folded one. Two facts make
that hold for a renewed ceiling.

**The ceiling is a function of the events' receipt times and of nothing else.** It is the receipt of
the open plus 60 minutes, moved by each command start that was received before it. `received_at` is
stored on the event and a replay reads the same value. No server clock enters.

**A ceiling that has passed is never renewed, in the fold itself.** This is the last condition of the
statement, and it is what the sweep does in live running, written where a replay can see it. In live
running the sweep closes a silent helper within one pass of its ceiling, and a later command finds the
row closed. A sweep close writes no event (`FLEET-STATE.md` § 4.8), so a rebuild reopens that row and
folds the later commands again. Without the condition the replayed ceiling would run on to the
helper's real stop, the rebuilt row would differ from the live one, and a Stats repair after a rebuild
would count hours the floor never showed. With it, both paths end at the same instant: the receipt of
the last command before the silence, plus 60 minutes.

The condition also removes a race that would otherwise exist in live running: a command received in
the seconds between the ceiling and the sweep pass would win or lose by which process ran first.

Events are folded in `id` order, live and on replay alike (`FLEET-STATE.md` § 6.6), so the one
order-dependent comparison sees the same order both times. `AT-D2-11`'s comparison already leaves
`orphan_due_at` out (`tests/Feature/Fold/At11OutOfOrderTest.php:439`): two deliveries of the same
events at different times have different receipts by definition.

### 4.3 The window, and what it stands on

The window is the longest a live helper may go without starting a command before the floor lets it go.
Too short and the defect returns in a new form; too long and a helper whose stop was lost stays on the
floor that long.

Measured on the sample (10,649 helpers that ended with a stop or a reporter close, 13 agents, 14.1
days):

| | Figure |
|---|---|
| Helper lifetime | median 5.2 min, 90th percentile 31.8, 99th 144.3, longest 871.1 |
| Helpers that outlived 60 minutes | 460 (145 past two hours, 68 past three) |
| Longest stretch with no command started, per helper | median 1.2 min, 90th percentile 3.2, 99th 4.5 |
| Helpers with such a stretch longer than 10 / 15 / 30 / 60 minutes | 44 / 44 / 32 / 12 |

And each candidate rule, run over the same helpers (a helper is *dropped* when its ceiling passes
before its stop was received):

| Renew on | By | Helpers dropped before their stop | Helper-hours not shown |
|---|---|---|---|
| nothing (today) | — | 460 | 527.6 |
| activity reports only (the card's candidate) | 60 min | 337 | 441.1 |
| helper command starts | 15 min | 17 | 41.1 |
| helper command starts | 30 min | 16 | 39.6 |
| **helper command starts** | **60 min** | **12** | **36.2** |
| helper command starts | 90 min | 8 | 31.9 |
| command starts and activity reports | 60 min | 12 | 36.2 |
| command starts, an inner helper's passed up to the outer | 60 min | 12 | 36.2 |

**The window is 60 minutes**, the constant already in the code. The reasons:

- It sits thirteen times above the 99th percentile of a live helper's quiet stretch (4.5 min).
- It is the figure the open already uses, so a helper has one rule: 60 minutes since the server last
  heard it start something, the open included. A second constant would need its own derivation and
  its own row in two documents.
- The worst case for a helper that died does not get longer. Today a helper that dies in its first
  minute stays for 59 more. Under the new rule it stays 60 minutes past its last command.
- A shorter window buys little: between 15 and 60 minutes the count moves by five helpers.

**What the 12 are.** Three never started another command: two were closed by a reporter restart and
one by its own stop, each more than an hour after its last command, so the rule let go of a helper
that had in fact gone silent. Nine were silent for more than an hour and then started a command
again. Five of those nine sent no activity report in their whole life, although the reporter sends
`idle` within 70 s of a silence whenever its flusher is running and the helper is bound; so for those
five the agent's own reporting was probably interrupted as well. That reading is an inference and was
not established. Under the recommended rule the nine leave the floor an hour into the silence and do
not come back ([§ 11](#11-decisions-only-the-product-owner-can-make), question 2).

**What was not measured.**

- Nothing was captured on a seat for this plan. The harness's longest single command (D1 § 12.5 cites
  a documented 10-minute ceiling for `Bash`, marked *unverified against the installed build*) and its
  longest thinking stretch with no command are not known from a capture. What stands in their place is
  the receipt times above, which include every such stretch that occurred in 14 days.
- The sample is one development fleet of 13 agents. A fleet whose helpers wait on very long commands
  of their own may differ; the appendix is the check to run there.
- A helper that was closed by the server and then overwritten by its stop cannot be told apart, on its
  row, from one that was never closed. The table above is therefore a replay of the rule over receipt
  times and not a read of what the sweep did.

### 4.4 Rejected alternatives

**Renew on `subagent.activity` (the card's candidate).** It turns on the reporter's working/idle
reports. They are edges, so the steadiest helpers send the fewest, and 337 of the 460 would still be
dropped. Not recoverable by a longer window: at 90 minutes 281 are still dropped.

**Renew on command starts and on activity reports.** No figure moves, because each `working` report
arrives with a command start and each `idle` report is news of silence. It would add a second write
site to a method whose contract is *one fact on one row, and nothing else* (`Projector.php:910`).

**Pass an inner helper's commands up to the outer helper.** The fold would follow `parent_call_id`
upward from the inner dispatch and renew each ancestor. On the sample (25 inner helpers) no figure
moves. It would add a loop over data a token holder controls, which needs a bound of its own. Left
out; [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended) names the case.

**Compute the silence in the sweep.** The sweep would join each open helper to its newest command on
every pass. It reverses `FLEET-STATE.md` § 13 decision 21 (*the ceiling is materialized on the row*),
costs a join for every seat on each of 5,760 passes a day, and leaves the Stats job with no column to
read the floor's drop time from.

**Remove the helper ceiling and trust the reporter's closes.** The reporter does close a helper at its
stop, at the turn or session boundary, and at its own restart. But a close can be lost between the
seat and the server, and then nothing would ever take the helper off the floor. `FLEET-STATE.md` § 4.6
exists to forbid an open fact with no exit.

**Have the reporter say which helpers are open on each heartbeat.** It would be exact, and it is a
reporter change, which this card rules out.

## 5. Every reader and writer of the ceiling

Derived with, from the repository root:

```
grep -rnI "orphan_due_at\|ORPHAN_DISPATCH_MS\|orphanCloses\|LOOKBACK_MS" . \
  --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=vendor
```

| Place | Reads or writes | What changes for it |
|---|---|---|
| `Projector::toolStart()` `app/Fold/Projector.php:657` | writes the ceiling at the open | unchanged, and gains the renewal of the **parent's** ceiling ([§ 4.1](#41-the-chosen-shape)). Its comment (`:653-656`) says the due time is written *when the fact opens*; it is reworded |
| `Projector::subagentSpawn()` `:829` | writes the ceiling when the spawn arrives first | unchanged |
| `Projector::toolStart()`, the late-open branch `:682` | rewrites the ceiling of a row already closed | unchanged; the row is closed and nothing reads its ceiling but the Stats job, bounded by the close |
| `Projector::subagentActivity()` `:928` | neither | unchanged |
| `Projector::sessionEnd()` `:279-284` | comment only: carried calls close *at the 60-minute dispatch ceiling* | comment reworded |
| `Sweep::orphanCloses()` `app/Sweep/Sweep.php:288` | reads: the range scan on `ix_orphan` | code unchanged. Its docblock (`:275-287`) says the due time is *written when the call opens*; reworded to *written by the fold* |
| `Purge` `app/Sweep/Purge.php:377` | names the column as the delete order of `ix_orphan` | unchanged |
| `Purge::uncollectedFrom()` `:244` | reads `Collector::LOOKBACK_MS` | value unchanged; [§ 6](#6-the-stats-plan) shows why 60 minutes still holds |
| `Stats\Collector::helpers()` `app/Stats/Collector.php:273-310` | reads the ceiling as one of three bounds | code unchanged ([§ 6](#6-the-stats-plan)) |
| `Stats\Collector::LOOKBACK_MS` `:35` | the constant | value unchanged; its docblock's reason becomes false and is reworded |
| `mezzanine:rebuild` | replays through `Projector` | no code of its own; equal by [§ 4.2](#42-the-fold-stays-deterministic-under-replay) |
| `StateRecompute` `app/Fold/StateRecompute.php:202` | comment naming `orphanCloses()` | unchanged |
| the seat object and the feed | neither: the member left the detail response with card#15924 and the page's model with card#15882 | unchanged. A renewal moves no version-bearing field and sends no delta |
| migrations | declare the column and `ix_orphan` | none added |
| `tests/Feature/Feed/At16ServerClosesWriteNoWireEventsTest.php`, `tests/Feature/Sweep/SweepJobsTest.php:102-143`, `tests/Feature/Feed/FeedSurfaceTest.php:609-854` | a helper that sends nothing after its open closes at 60 minutes | stay green unchanged: such a helper is never renewed |
| `tests/Feature/Stats/StatsCollectionTest.php:122` | the same silent helper, counted to its ceiling by every path | stays green unchanged |
| `tests/Feature/Fold/At11OutOfOrderTest.php:439` | strips the column from its comparison | unchanged |
| `tests/Feature/Floor/desk-leaves/fx-desk-leaves-before-11058.json` | a recorded payload from before card#15924 that carries the member | unchanged |

## 6. The Stats plan

`plan-16028-stats.md` § 5.2 counts a helper from its open to the earliest of its close, its ceiling,
and its agent's first `offline_quiesce` transition after the open.

**Follows with no change.**

- **The rule itself and `Collector::helpers()`.** The ceiling is still the instant the floor dropped
  a helper that was not stopped. The renewal never moves it once the row is closed (`closed_at IS
  NULL`) or once it has passed, so a stop that arrives later still cannot move the count.
- **Every path agrees** (§ 5.2's four bullets): by [§ 4.2](#42-the-fold-stays-deterministic-under-replay)
  a rebuild reproduces the ceiling, so a scheduled run, a first fill, a repair and a repair after a
  rebuild read the same instant.
- **The purge's 60-minute hold** (§ 5.3, `Collector::LOOKBACK_MS`). What a run reads from before its
  stretch is the `offline_quiesce` transition that ended a helper still counted in the stretch. A
  quiesce at time *q* follows 15 minutes with no batch from the agent, so the helper's last command
  was received by *q* − 15 min and its ceiling is at most *q* + 45 min. The helper is in the stretch
  only if its ceiling is after the stretch's start, so *q* is less than 45 minutes before it. The
  helper's own row is safe at any age: an open row is never purged, and a closed one is purged only
  when its `closed_received_at` is before the hold. The value stays; the reason given for it does not
  (below).
- **§ 13's cost** *a helper whose stop was lost counts to its ceiling*, **§ 15's row** *a helper leaves
  the floor at its ceiling*, and **§ 11's row** *a helper the server closed early counts to that
  close* stay true as written.

**Changes, with the build** (exact text in [§ 10](#10-amendments-to-the-ratified-documents)).

- § 4.1.2's bullet *a helper that runs past 60 minutes … reads as gone from the 60-minute mark*: it
  becomes *a helper that sends nothing for 60 minutes*.
- § 4.3's sizing row for `helper_ms`: its bound argues from *a helper counts for at most 60 minutes*.
- § 5.2's sentences from *`orphan_due_at` is the server's ceiling: 60 minutes after the call opened*
  to *the floor dropped it at 60 minutes (card#16106)*.
- § 5.3's *at most 60 minutes, the dispatch ceiling* and `LOOKBACK_MS`'s docblock: same value, the
  reason above.
- § 8.2 row 8, *Helper duration*: the clause *so this cannot tell a one-hour job from a three-hour
  one* is removed.
- § 10.2's standing line, and `resources/views/stats.blade.php:52` which draws it: the sentence's
  first half goes ([§ 11](#11-decisions-only-the-product-owner-can-make), question 1, decides what
  replaces it).
- § 11's row *a helper counts to its ceiling and no further*: its build says *a dispatch call the
  sweep closes at 60 minutes*; it becomes *a dispatch call that sends nothing after its open*. The
  test under it does not change. A second row is added for the helper that works three hours
  ([§ 7](#7-tests-and-proof), T6).
- § 13's *what "as shown" means* and § 17's list of what was read: the 60-minute wording.

**History already collected stays as recorded.** The five-minute and hourly rows written before the
fix hold what the floor showed then, which is what the operator ruled a Stats figure means
(2026-12-29, `plan-16028-stats.md` § 16). No backfill is designed.

**One known cost, not defended.** A rebuild runs today's code over old events. If an operator
rebuilds an agent after the fix and then repairs a stretch from before it, the long helpers of that
stretch are counted under the new rule, while the neighbouring stretches keep the old one. It takes
two deliberate commands, it is bounded by the 14 days `calls` and `events` are kept, and the result is
closer to what happened than what it replaces. The same is already true of any change to the fold.

## 7. Tests and proof

Every helper stop in these tests is the pair the reporter really sends: a `tool.end` with
`close_source: subagent_stop_hook` and `match: agent_id`, then a `subagent.stop`
(`fleet-reporter.js:3225-3233`). `StatsCollectionTest::stopHelper()` (`:562`) already builds that
pair; the fold tests use the same shape, and never a hand-written `tombstone_ref`. A helper's command
is a `tool.start` with `agent_scope: subagent` and `parent_call_id` set to the dispatch's `call_id`,
followed by its `tool.end`.

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| T1 | A working helper stays | a dispatch with a command every 10 minutes for three hours, the agent's turn ended, the sweep run each minute: the row is open throughout, `subagents_open` is 1, the seat is `working`, `orphan_timeout_closes` is 0. The stop then closes it `completed`, `closed_received_at` at the stop's receipt. Run once with `match: agent_id` and once with `sole_open` | delete the renewal: the row reads `server_orphan` at minute 60 |
| T2 | A silent helper still leaves | commands for 30 minutes, then heartbeats only, with one `subagent.activity` `idle` in the silence: the ceiling equals the last command's receipt plus 60 minutes to the millisecond; the row is open one minute before it and closed `orphan_timeout` one pass after | renew from `subagentActivity()` as well: the ceiling is later than asserted. Renew by a larger figure: the row is still open at the second check |
| T3 | A ceiling that passed is not renewed, and a rebuild agrees | silent for 61 minutes **with no sweep run**, then a command: `orphan_due_at` is unchanged. The sweep then closes it; more commands and the stop follow. After `mezzanine:rebuild` the row's `orphan_due_at` equals its value before | delete `orphan_due_at > :received_at`: the first assertion fails live, and the rebuilt ceiling is three hours later than the live one |
| T4 | A closed helper's ceiling stands still | the agent sends nothing for 16 minutes and the sweep closes the helper `server_offline`; the agent returns and the helper starts a command, inside the old ceiling: `orphan_due_at` is unchanged | delete `closed_at IS NULL`: the column moves |
| T5 | An ordinary call is not given a helper's hour | a `tool.start` naming an open ordinary call as its parent: that call's ceiling is still its open plus 15 minutes, and the sweep closes it there | delete `is_dispatch = 1` |
| T6 | Stats count a working helper for as long as it worked | T1's helper under `StatsCollectionTest`: `helper_ms` over the three hours is three hours after the scheduled runs, a repair, a rebuild with a repair, and a first fill (`assertEveryPathHolds()`). T3's helper the same way: one value on every path, ending at the ceiling | delete the renewal: one hour. Delete `orphan_due_at > :received_at`: the rebuild path differs from the scheduled one |
| — | `test_a_helper_counts_to_its_ceiling_by_every_path` and the job 2 tests of [§ 5](#5-every-reader-and-writer-of-the-ceiling) | unchanged and still green: the control that a helper which says nothing keeps the old behaviour | — |

Each new test is seen red on its planted defect before the build is called done, and the build's
report says so for each.

**The first real use** (a synthetic test is not it). On the sandbox after the deploy, with the fleet
working as it does every day:

```sql
SELECT COUNT(*) FROM calls
 WHERE is_dispatch = 1 AND closed_at IS NULL
   AND opened_received_at < NOW(3) - INTERVAL 61 MINUTE;
```

Before the fix this is 0 at every moment but the seconds before a sweep pass. After it, it is 1 or
more whenever a helper has been at work for over an hour, and that helper is at its agent's desk on
the floor. The appendix, re-run over the days after the deploy, gives the count of helpers that
outlived 60 minutes to compare against.

**`FLOOR.md` and the acceptance lists.** The floor draws nothing new, so `FLOOR.md` gains no
acceptance test; the next free one there is AT-D3-44 and this plan does not take it. `FLEET-STATE.md`
gains one, **AT-D2-36** (*a helper is on the floor for as long as it is heard from*), whose build,
green and reds are T1 to T5 above, and AT-D2-16's build line is reworded. 36 is the next free number
at `44f87957`; a change that lands first and takes it moves this one to the next.

## 8. Migration, existing rows and cost

**No schema change.** The column, its index and its type are as they are.

**Calls open at deploy time.** Each holds a ceiling of its open plus 60 minutes. A helper younger
than an hour is renewed by its next command and is never dropped. A helper the sweep already closed
stays closed until its stop, as today: the fold does not reopen a closed call
(`EVENT-SCHEMA.md` § 8.6). Nothing is stranded and nothing needs a backfill; the old behaviour simply
runs out with the helpers that were already past it, inside a few hours.

**Deploy.** The server only, by the ordinary procedure. No reporter update, no `REPORTER_VERSION`
move, no `schema_version` move.

**Server cost.** One `UPDATE` by unique key for each `tool.start` that carries a `parent_call_id`,
inside the transaction the fold already holds for that event. The sample has 357,025 such events in
14.1 days: about 25,400 a day across the fleet, 0.3 a second on average. Each moves one row's entry
in `ix_orphan`. It reads nothing first. A renewal changes no member of the seat object, so it bumps no
`state_version` and sends no delta.

**Reporter cost: none.** No reporter file changes.

## 9. What could falsify this, and what is deliberately not defended

| Hazard | What would show it | Defended? |
|---|---|---|
| Live helpers are quiet for longer than the window on some fleet | the appendix: the *helper commands only, +60* line, and the count of quiet stretches over 60 minutes | by the choice of window; re-derived from the measurement |
| A helper that is never bound to its dispatch call sends commands that name nothing | `agent_bind_unresolved` on the seat's heartbeat (D1 § 9.3). 14 of 5,504 helpers that lived over five minutes had no command naming them | **no.** It leaves at 60 minutes from its open, as today. The binding is the reporter's |
| A helper silent for over an hour resumes and is not shown | the appendix's last line: 9 | **no** — [§ 11](#11-decisions-only-the-product-owner-can-make), question 2 |
| An outer helper waits over an hour on an inner one | the appendix's *passed up* line differing from the line above it. Today they are equal | **no.** The measured benefit is zero ([§ 4.4](#44-rejected-alternatives)) |
| A reporter restart closes a working helper | `reap_reporter_restart` closes on helper rows: 2 in the sample | **no.** A wire close, and a reporter behaviour (D1 § 8.3) |
| The fold falls an hour behind while the sweep runs: the sweep closes helpers whose renewals are waiting in the log | the fleet banner (`fleet.fold = "stalled"` from 300 s, `FLEET-STATE.md` § 2.3) | **no.** A fault the floor already announces 55 minutes earlier, and a rebuild of the seat restores the helpers. The same fault already closes ordinary calls at 15 minutes |
| The sweep is not running: a silent helper stays on the floor past its ceiling | `sweep_last_run_at` | **no**, unchanged; `plan-16028-stats.md` § 15 already carries the row |
| A token holder sends command starts naming its own helper for ever | nothing | **no.** It keeps a helper on its own desk, which it could do by never sending the stop |

**Siblings seen and left alone**, for their owners:

- **An ordinary command that runs longer than 15 minutes is closed by the server at 15.** 1,251 of
  581,109 ordinary calls in the sample were closed by their own `tool.end` more than 15 minutes after
  they opened. No event arrives during one command, so this plan's mechanism does not reach it.
- **A dispatch whose tool name is neither `Agent` nor `Task`** opens with the 15-minute ceiling, and
  the spawn that marks it a dispatch does not re-write it (`Projector.php:838-842`). Not reachable on
  the harness versions measured. Under this plan its first command would give it the hour.

## 10. Amendments to the ratified documents

None is made by this change. All land with the build, in the same pull request as the code.

| Document | Change |
|---|---|
| `FLEET-STATE.md` § 4.6, the table's row *open call, dispatch* | *60 min* becomes *60 min after its `tool.start` receipt, or after the receipt of the newest `tool.start` that names it as `parent_call_id` and arrived while the call was open and its ceiling had not passed* |
| `FLEET-STATE.md` § 4.6, the paragraph under the table | one sentence added: a helper's ceiling is renewed by the fold and the sweeper's write is unchanged |
| `FLEET-STATE.md` § 4.7, the row *orphan close, 15 / 60 min* and *The materialized due-time* | *of the `tool.start`* becomes *of the `tool.start`, and for a dispatch of each of its helper's `tool.start`s*; *written onto the row when the call opens* becomes *written onto the row by the fold, at the open and at each renewal*. The reason given (a later change of constant does not re-date a call) stands |
| `FLEET-STATE.md` § 6.4, the `orphan_due_at` comment | *materialized at open* becomes *materialized by the fold: +15 min, or +60 min if is_dispatch, renewed by its helper's tool.starts* |
| `FLEET-STATE.md` § 6.5 | the projection of `tool.start` gains the renewal, with [§ 4.1](#41-the-chosen-shape)'s four conditions |
| `FLEET-STATE.md` § 6.6 | the sentence *its `orphan_due_at` re-materialised from a `received_at` already past* gains: a helper's ceiling is re-materialised to the same instant, because a passed ceiling is not renewed |
| `FLEET-STATE.md` § 10, row E3 | the `Bash` call under `A` also moves `A`'s `orphan_due_at` |
| `FLEET-STATE.md` § 11 | AT-D2-16's build line: *deliver nothing further* is kept and said to be why the dispatch closes at 60 minutes. New AT-D2-36 ([§ 7](#7-tests-and-proof)) |
| `FLEET-STATE.md` § 12, *Orphan timeout, dispatch call* and *Purge hold behind the stats position* | the first: *60 min of silence — Cited (D1 § 12.5), the renewal Derived from this plan's measurement*. The second: its derivation becomes [§ 6](#6-the-stats-plan)'s |
| `FLEET-STATE.md` § 13 | decision 21 reworded (*materialized on the row by the fold*); a new decision row, the next free number (69 at `44f87957`): *a helper's ceiling measures silence*, with the rejected alternatives of [§ 4.4](#44-rejected-alternatives) |
| `EVENT-SCHEMA.md` § 12.5, the row *Orphan timeout, `Task` (subagent) call* | *60 min* becomes *60 min after the server last received the call's own `tool.start` or a `tool.start` naming it as `parent_call_id`*; the derivation gains the measured quiet stretch |
| `EVENT-SCHEMA.md` § 8.6, the row *a call open past its orphan timeout* | unchanged in behaviour; a clause says a dispatch's timeout is renewed as § 12.5 states |
| `EVENT-SCHEMA.md` § 8.5, the amended note ending *a subagent that runs longer than an hour leaves the floor at that ceiling* | that clause is replaced: *a subagent that starts no command for an hour leaves the floor at that ceiling* |
| `EVENT-SCHEMA.md` § 6.2, § 8.3, § 8.4, § 8.5, § 8.6, § 13, § 14, § 15 — each place that says *60-minute* of the dispatch ceiling | read each and keep it where it is still true (a call that sends nothing closes at 60 minutes). Find them with `grep -n "60-minute\|60 min" docs/design/EVENT-SCHEMA.md` |
| `EVENT-SCHEMA.md` § 15 | a new decision row, the next free number (67 at `44f87957`), pointing at D2's |
| `FLOOR.md` § 6, rule 2 of the desk prop (*A helper's open call is enough with `subagents_open` at 0, because the server closes a dispatch call an hour after it opened while the helper works on*) | the rule stays; its reason becomes the cases that remain: a helper the server let go after an hour of silence, one a reporter restart closed, and one never bound |
| `plan-15935-delight.md` § 4.1, the row *a dispatch has run for more than 60 minutes* and the note under the table | the same rewording |
| `plan-16028-stats.md` | the sentences listed in [§ 6](#6-the-stats-plan) |
| `server/resources/views/stats.blade.php:52` | the standing line ([§ 11](#11-decisions-only-the-product-owner-can-make), question 1) |
| code comments | `Projector.php:653-656`, `:279-284`; `Sweep.php:275-287`; `Collector.php:30-34`; `tests/Feature/Board/BoardTaskTestCase.php:301` if its sentence is made false |

## 11. Decisions only the product owner can make

The window, the signal and the shape of the write are engineering choices and are settled above.
Two things are not.

**1. What the Stats page says about figures recorded before the fix.**

Context: the page's standing line reads *A helper that runs past 60 minutes without reporting a stop
reads as gone from the 60-minute mark*. After the fix that is false for new figures and still true
for every bucket recorded before it. On the sample the old rule hid 527.6 helper-hours in 14.1 days,
so the helper line will step up on the day of the deploy with no change in how anyone worked.

- **(A) Keep the old figures and date the line.** *Before (the date of the fix) a helper was counted
  for at most its first 60 minutes.* Someone comparing the month before with the month after sees why
  helper hours rose.
- **(B) Keep the old figures and drop the sentence.** The page is shorter, and the step is unexplained.
- **(C) Recount what can be recounted.** Rebuild every agent and repair the last 14 days, so those
  days hold the new rule's figures. Older days cannot be recounted (the events are gone), so a dated
  line is still needed, 14 days earlier. It also replaces what the floor showed with what it should
  have shown, which the ruling of 2026-12-29 decided against.

**Recommendation: (A).** It is the ruling applied, and it costs one sentence.

**2. A helper that was silent for an hour and then starts working again.**

Context: 9 helpers in 14 days. The server would let each go after an hour of silence; each then started
commands again and ran on, some for hours. A closed call is never reopened (`EVENT-SCHEMA.md` § 8.6),
so those helpers are not shown again, and their agent reads *unsure* if its turn has ended.

- **(A) It stays gone until it stops.** Example: a helper waits 70 minutes on a slow job, then works
  40 more. The floor shows it for the first 60 minutes of the wait and not for the 40. No new
  mechanism.
- **(B) It comes back at its next command.** The same helper reappears at minute 70. This needs the
  fold to reopen a call it holds closed, which reverses a rule of the wire contract and needs a design
  of its own: every reader of a closed call (the turn's count of aborted calls, the Stats rule, the
  late-completion counter) would have to learn that a close can be undone.

**Recommendation: (A) now.** The case is 9 of 10,649, and five of the nine look like the agent's own
reporting being interrupted. If the appendix shows the number growing after the fix, (B) gets its own
card with that measurement.

## 12. The build

One pull request. It is small enough that splitting it would leave a document or the Stats line false
between the halves.

| # | Pull request | Card | After | May run beside | What it proves |
|---|---|---|---|---|---|
| 1 | The renewal in `Projector::toolStart()`; T1 to T6; AT-D2-36; every amendment of [§ 10](#10-amendments-to-the-ratified-documents); the Stats line per the answer to question 1; the changelog note | 16106, closing it | the product owner's answer to question 1 (or its recommendation, if the build is told to take defaults) | anything that does not edit `Projector::toolStart()`, `FLEET-STATE.md` § 4.6, § 4.7 or § 13, or `stats.blade.php`'s standing line. A change that adds an acceptance test or a decision row to the same documents rebases and takes the next number, whichever lands second | a helper at work for three hours is on the floor and in the Stats for three hours, and a silent one still leaves |

Question 2's option (B), if chosen, is not part of this build.

## 13. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| Each command a bound helper starts reaches the server as a `tool.start` naming the helper's dispatch call in `parent_call_id` | the reporter (D1 § 6.5, § 8.5) | nobody. The server renews on what arrives, and a `tool.start` that names nothing renews nothing | a helper whose binding was lost. Its count is `agent_bind_unresolved`, on the reporter's heartbeat |
| A helper's stop closes its dispatch call with `match: agent_id` or `sole_open` | the reporter (D1 § 8.5) | the fold, by closing the row whatever the match | whether a helper that sends nothing is thinking, waiting or dead. The window is the server's answer, and it is a guess by design |
| A helper leaves the floor at its ceiling | the fold, which writes `orphan_due_at`, and the sweep, which closes on it | the Stats job reads the column and assumes the sweep honoured it | a sweep that was not running (`plan-16028-stats.md` § 15, unchanged) |
| The ceiling runs on the server's receipt clock | the ingest, which stamps `received_at` | the fold reads no other clock for it | — |

## 14. What was validated, and what was not

**Read at `44f87957`:** `Projector.php` (the open, the close, the spawn, the stop, the activity
projection, the session close), `Sweep.php` (the pass and job 2), `ServerClose.php`,
`Stats/Collector.php`, `Purge.php`'s hold, `SeatFacts::openSubagents()`, `Derivation.php`'s rule 4,
the reporter's `PreToolUse`, `PostToolUse`, `SubagentStart` and `SubagentStop` handlers, its
`judgeSubagents()`, its restart reap and its session-boundary reap; `EVENT-SCHEMA.md` § 6.15, § 8.3,
§ 8.6, § 12.5; `FLEET-STATE.md` § 2.3, § 4.6, § 4.7, § 6.6, AT-D2-16; `plan-16028-stats.md` § 4.1.2,
§ 5.2, § 5.3, § 10.2, § 11, § 13, § 15; the tests named in [§ 5](#5-every-reader-and-writer-of-the-ceiling).

**Measured:** the appendix, once, on one store. The program in the appendix was extracted from this
file and run again after it was written; it printed the figures quoted here.

**Not validated:**

- No code was written and no test was run for this plan. The statement in [§ 4.1](#41-the-chosen-shape)
  has not been executed against MariaDB.
- The candidate rules were replayed over receipt times in a program, not run through the fold and the
  sweep. The replay ignores the up-to-15 s between a ceiling and the sweep pass.
- That a helper's commands keep naming its dispatch after a context clear was read from the reporter's
  code and D1 § 8.3, not captured.
- The harness's longest single command and longest thinking stretch were not captured.
- Whether the five helpers of [§ 4.3](#43-the-window-and-what-it-stands-on) were on agents whose
  reporting was interrupted was inferred, not established.
- Why the agent of a dropped helper would render *finished*, as the card says, was not found; only
  *unsure* was.

---

## Appendix A — the measurement

Three exports from the store, tab-separated with a header row, into `d.tsv`, `c.tsv` and `a.tsv`. They
read receipt times, call ids and close sources and no content. The third scans `events` once; run it
at low priority.

```sql
-- d.tsv: every helper
SELECT 'D', seat_ref, call_id, IFNULL(parent_call_id,''), opened_received_at,
       IFNULL(closed_received_at,''), close_source
  FROM calls WHERE is_dispatch = 1 AND opened_received_at IS NOT NULL;
-- c.tsv: every command that names a helper
SELECT 'C', seat_ref, parent_call_id, opened_received_at
  FROM calls WHERE parent_call_id IS NOT NULL AND opened_received_at IS NOT NULL;
-- a.tsv: every activity report
SELECT 'A', seat_ref, JSON_VALUE(data,'$.call_id'), received_at
  FROM events WHERE kind = 'subagent.activity';
```

The sibling figure of [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended):

```sql
SELECT COUNT(*), SUM(TIMESTAMPDIFF(SECOND, opened_received_at, closed_received_at) > 900)
  FROM calls WHERE is_dispatch = 0 AND opened_received_at IS NOT NULL
   AND closed_received_at IS NOT NULL AND close_source NOT LIKE 'server_%';
```

The program, run in the directory holding the three files:

```python
import collections, datetime as dt
def ts(s): return dt.datetime.strptime(s, '%Y-%m-%d %H:%M:%S.%f').timestamp() if s else None
def rows(path):
    for line in open(path):
        f = line.rstrip('\n').split('\t')
        if f[1] != 'seat_ref': yield f
D, starts, acts = {}, collections.defaultdict(list), collections.defaultdict(list)
for f in rows('d.tsv'): D[(f[1], f[2])] = dict(parent=f[3], o=ts(f[4]), c=ts(f[5]), src=f[6])
for f in rows('c.tsv'): starts[(f[1], f[2])].append(ts(f[3]))
for f in rows('a.tsv'): acts[(f[1], f[2])].append(ts(f[3]))
nchild = sum(len(v) for v in starts.values())
wire = {k: d for k, d in D.items() if d['c'] is not None and not d['src'].startswith('server_')}
days = (max(d['o'] for d in D.values()) - min(d['o'] for d in D.values())) / 86400
print('helpers %d, closed by their own stop or a reporter close %d, agents %d, days %.1f' % (len(D), len(wire), len({k[0] for k in D}), days))
dur = sorted((d['c'] - d['o']) / 60 for d in wire.values())
pct = lambda a, p: a[min(len(a) - 1, int(len(a) * p))]
print('lifetime min: p50 %.1f p90 %.1f p99 %.1f max %.1f; over 60: %d, over 120: %d, over 180: %d' % (pct(dur, .5), pct(dur, .9), pct(dur, .99), dur[-1], *(sum(x > m for x in dur) for m in (60, 120, 180))))
long = [k for k, d in wire.items() if d['c'] - d['o'] > 3600]
print('activity events %d; helpers with one or more %d; helpers over 60 min with none %d of %d' % (sum(map(len, acts.values())), sum(1 for k in D if acts[k]), sum(1 for k in long if not acts[k]), len(long)))
nested = collections.defaultdict(list)
for k, d in D.items():
    seen, p = set(), k
    while D.get(p) and D[p]['parent'] and p not in seen:
        seen.add(p); p = (p[0], D[p]['parent']); nested[p].extend(starts[k])
def heard(k, a, b, n): return sorted((starts[k] if a else []) + (acts[k] if b else []) + (nested[k] if n else []))
gaps = []
for k, d in wire.items():
    pts = [d['o']] + [t for t in heard(k, 1, 0, 0) if d['o'] <= t <= d['c']] + [d['c']]
    gaps.append(max(y - x for x, y in zip(pts, pts[1:])) / 60)
gaps.sort()
print('longest stretch with no command started, per helper, min: p50 %.1f p90 %.1f p99 %.1f max %.1f; over 10: %d, over 15: %d, over 30: %d, over 60: %d' % (pct(gaps, .5), pct(gaps, .9), pct(gaps, .99), gaps[-1], *(sum(g > m for g in gaps) for m in (10, 15, 30, 60))))
def run(a, b, n, W):
    early, lost = 0, 0.0
    for k, d in wire.items():
        due = d['o'] + 3600
        for t in heard(k, a, b, n):
            if t < d['o'] or t > d['c']: continue
            if t >= due: break
            due = max(due, t + W)
        if due < d['c']: early += 1; lost += d['c'] - due
    return early, lost / 3600
for name, a, b, n in (('no renewal (today)', 0, 0, 0), ('activity reports only', 0, 1, 0), ('helper commands only', 1, 0, 0), ('commands and activity', 1, 1, 0), ('commands, nested helpers passed up', 1, 0, 1)):
    for W in (900, 1800, 3600, 5400):
        if not (a or b) and W != 3600: continue
        print('%-36s +%2d min: %3d helpers dropped before their stop, %6.1f helper-hours not shown' % (name, W // 60, *run(a, b, n, W)))
print('helper commands (child rows) %d = %.0f a day; nested helpers %d' % (nchild, nchild / days, sum(1 for d in D.values() if d['parent'])))
print('helpers over 5 min %d, of them with no command naming them %d' % (sum(1 for d in wire.values() if d['c'] - d['o'] > 300), sum(1 for k, d in wire.items() if d['c'] - d['o'] > 300 and not starts[k])))
so = [k for k, d in D.items() if d['src'] == 'server_orphan']
print('closed by the server ceiling and never stopped %d, of them with commands after the close %d; closed by a reporter restart %d' % (len(so), sum(1 for k in so if any(t > D[k]['c'] for t in starts[k])), sum(1 for d in D.values() if d['src'] == 'reap_reporter_restart')))
n = collections.Counter()
for k, d in wire.items():
    due, st = d['o'] + 3600, [t for t in heard(k, 1, 0, 0) if d['o'] <= t <= d['c']]
    for t in st:
        if t >= due: break
        due = max(due, t + 3600)
    if due < d['c']:
        again = any(t >= due for t in st)
        n['dropped'] += 1; n['started a command again'] += again
        n['of those, no activity report in its life'] += again and not acts[k]
        n['closed by a reporter restart'] += d['src'] == 'reap_reporter_restart'
print('under the recommended rule:', dict(n))
```

What it printed on 2026-12-29:

```
helpers 10676, closed by their own stop or a reporter close 10649, agents 13, days 14.1
lifetime min: p50 5.2 p90 31.8 p99 144.3 max 871.1; over 60: 460, over 120: 145, over 180: 68
activity events 4054; helpers with one or more 1432; helpers over 60 min with none 166 of 460
longest stretch with no command started, per helper, min: p50 1.2 p90 3.2 p99 4.5 max 604.0; over 10: 44, over 15: 44, over 30: 32, over 60: 12
no renewal (today)                   +60 min: 460 helpers dropped before their stop,  527.6 helper-hours not shown
activity reports only                +15 min: 445 helpers dropped before their stop,  520.2 helper-hours not shown
activity reports only                +30 min: 421 helpers dropped before their stop,  501.0 helper-hours not shown
activity reports only                +60 min: 337 helpers dropped before their stop,  441.1 helper-hours not shown
activity reports only                +90 min: 281 helpers dropped before their stop,  381.3 helper-hours not shown
helper commands only                 +15 min:  17 helpers dropped before their stop,   41.1 helper-hours not shown
helper commands only                 +30 min:  16 helpers dropped before their stop,   39.6 helper-hours not shown
helper commands only                 +60 min:  12 helpers dropped before their stop,   36.2 helper-hours not shown
helper commands only                 +90 min:   8 helpers dropped before their stop,   31.9 helper-hours not shown
commands and activity                +15 min:  17 helpers dropped before their stop,   41.1 helper-hours not shown
commands and activity                +30 min:  16 helpers dropped before their stop,   39.6 helper-hours not shown
commands and activity                +60 min:  12 helpers dropped before their stop,   36.2 helper-hours not shown
commands and activity                +90 min:   7 helpers dropped before their stop,   31.3 helper-hours not shown
commands, nested helpers passed up   +15 min:  17 helpers dropped before their stop,   41.1 helper-hours not shown
commands, nested helpers passed up   +30 min:  16 helpers dropped before their stop,   39.6 helper-hours not shown
commands, nested helpers passed up   +60 min:  12 helpers dropped before their stop,   36.2 helper-hours not shown
commands, nested helpers passed up   +90 min:   8 helpers dropped before their stop,   31.9 helper-hours not shown
helper commands (child rows) 357025 = 25386 a day; nested helpers 25
helpers over 5 min 5504, of them with no command naming them 14
closed by the server ceiling and never stopped 11, of them with commands after the close 1; closed by a reporter restart 2
under the recommended rule: {'dropped': 12, 'started a command again': 9, 'of those, no activity report in its life': 5, 'closed by a reporter restart': 2}
```

The lines marked *+15*, *+30* and *+90* keep the open at 60 minutes and renew by the figure shown.
The sibling query printed `581109` and `1251`.
