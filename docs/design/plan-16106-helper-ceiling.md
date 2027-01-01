# Plan — a helper stays on the floor for as long as it is heard from (card#16106)

**Status:** built, [§ 12](#12-the-build)'s one row. The text below is the design as it was reviewed, and where it says
*today* it means before the build. Revised three times after independent design reviews (the mechanism
stood each time; [§ 15](#15-what-the-reviews-changed) lists what became of each finding). The second
and third reviews judged the build of [§ 4.1](#41-the-chosen-shape) sound. Three questions are the
product owner's
([§ 11](#11-the-questions-that-are-the-product-owners)); the build waited for none of them.

**The three questions were answered on 2026-12-29** (card#16106, comments 24560 and 24562): A,
`come-back`; B, `keep-showing-wait`; C, `keep-flag`. The answer to A is designed in
[`plan-16148-helper-comes-back.md`](plan-16148-helper-comes-back.md), which replaces
[§ 4.1](#41-the-chosen-shape)'s second condition, [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not)
and [§ 6](#6-the-stats-plan)'s *is not shown again* when it is built. The answer to B is designed in
[`plan-16149-keep-showing-wait.md`](plan-16149-keep-showing-wait.md).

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
  taken off the floor while they worked. 527.6 hours of helper time were not shown.
- **The card's candidate does not fix it.** A helper's activity reports are sent only when it changes
  between working and idle. A helper that works steadily sends none: 166 of the 460 long helpers sent
  no activity report in their whole life. Renewing on activity reports alone would still drop 337.
- **What does arrive, every time a live helper does anything, is the start of each of its own
  commands**, and each one names the helper it belongs to. The recommendation is to renew the helper's
  time limit on each of those.
- **The limit stays 60 minutes, and now measures silence instead of age.** A helper leaves the floor
  when it stops, or 60 minutes after the last command it started.
- **What is left after the fix: 21 helpers and 38.6 hours**, against 460 and 527.6. Of the 38.6
  hours, 30.3 are a helper saying nothing (most of it waiting for a person to approve a command) and
  8.2 are a helper at work and not drawn. Both are the subject of the first two questions for the
  product owner.
- **One display changes without being touched.** The lobby's plaque and the roster flag any call
  open for ten minutes, a helper's dispatch included. Today that flag is on a helper from its tenth
  minute to its sixtieth, when the helper leaves the floor. After the fix it is on a working helper
  for the whole of its run ([§ 7.1](#71-the-long-call-flag-after-the-fix)). Whether that is wanted is
  the third question.
- **The change is a few lines in the fold**, one more single-row write for each command a helper
  starts (about 25,400 a day on the sample, fleet-wide), and it needs nothing from the reporter.
- **The Stats page keeps its old figures**, under the ruling of 2026-12-29, and its standing line
  says so without a date ([§ 6](#6-the-stats-plan)).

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
| With no open turn the agent renders finished or unsure | true, both, in that order | the agent's last `turn.end` carried `background_tasks_open` of 1 or more, which rule 4 refuses (`app/Fold/Derivation.php:75`, `:100`), so the seat is `unknown` (*unsure*). If the session then says nothing for 90 minutes the reporter ends it (`fleet-reporter.js:5323-5337`), `sessionEnd()` sets the background count to 0 (`Projector.php:330-332`), rule 4 matches and the seat is `idle` (*finished*). Seen in the store: three desks of [§ 4.3](#43-the-window-and-what-it-stands-on) went `unknown` to `idle` at an `inferred_silence` session end while their helper was still waiting |
| A helper "keeps sending `subagent.activity`" | **false** | the reporter sends it on a change only: `idle` after 60 s with no command and none open (`judgeSubagents()`, `fleet-reporter/fleet-reporter.js:5350`), `working` at the next command (`:3006-3010`). A helper that never pauses for 60 s sends none. `EVENT-SCHEMA.md` § 6.15 says so: *two edges, one per member* |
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
| quiet for 60 s with no command open (thinking, or waiting on something it started in the background) | one `subagent.activity` `idle`, within 60 s plus one 10 s pass. Then nothing until its next command | `K.SUBAGENT_IDLE_MS`, `K.FLUSH_MS`, `:94`, `:86` |
| resuming | `subagent.activity` `working`, immediately before the `tool.start` of the command it resumes with | `:3006-3010` |
| in the middle of one long command | nothing. The command's own row is open, with the ordinary 15-minute ceiling | D1 § 12.5 |
| **waiting for a person to approve a command** | the command's `tool.start`, then nothing until the person answers: no `idle` report, because the reporter reads an open command as busy (`judgeSubagents()`, `:5352-5357`). The agent's `attention.request` arrives 0 or 10 s after the command starts and names no call; in the sample, taken before card#16008 was built, it was often resolved long before the person answered; since card#16008 it stays open until every agent that could be asking has moved on, or a person types in that terminal. `duration_ms` on the command's eventual `tool.end` leaves the wait out (`EVENT-SCHEMA.md:2327`) | measured, [§ 4.3](#43-the-window-and-what-it-stands-on) |
| waiting on a helper of its own | nothing from itself. The inner helper's commands name the **inner** dispatch call, whose own `tool.start` named the outer one once | `:2996-3000` |
| stopping | `tool.end` (`close_source: subagent_stop_hook`, `match: agent_id`, or `sole_open` when the binding record was lost) and `subagent.stop` | `:3203-3233` |
| stopped, then sent a message | a **new** dispatch call, synthesized by the reporter and bound at once: a `tool.start` (`Agent`) and a `subagent.spawn` under a new `call_id`. The helper's commands then name the new call | `reviveDispatch()`, `:2833-2857` |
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

**Note, 2026-12-30 (card#16156).** From reporter `0.11.6` a starting flusher closes only the calls opened before the machine's last start
([`plan-16156-binding-survives-restart.md`](plan-16156-binding-survives-restart.md)). A running helper keeps its dispatch across a
reporter restart, and its commands go on naming it, so the paragraph above holds for a seat before that version.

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
   SET orphan_due_at = :received_at + INTERVAL 60 MINUTE
 WHERE seat_ref = :seat_ref AND call_id = :parent_call_id   -- the unique key uq_call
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
| `closed_at IS NULL` | the helper's row is closed and its ceiling has not passed | (a) a command of the helper's is folded after the helper's stop, two of its hooks having written at once; (b) an agent's machine sleeps for 20 minutes during a helper's work: the sweep closes the helper when the agent goes offline, the machine wakes, the helper's next command arrives | the ceiling of a row that is off the floor moves. The Stats rule in [§ 6](#6-the-stats-plan) rests on a closed row's ceiling standing still |
| `orphan_due_at > :received_at` | the ceiling had already passed when the command start was received | a helper silent for more than 60 minutes that then resumes, with the row still open: in the 15 s before the next sweep pass, while the sweep is not running, and **on every rebuild**, which reopens a call the sweep had closed and folds the later events again | see [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not) |

**Two conditions an earlier draft carried are left out, because nothing ordinary reaches the state
each guarded.**

- *The later of the two times (`GREATEST`).* The assignment can only move a ceiling backwards if a
  command is folded after another that was received later. Within one agent that does not happen: a
  batch's `received_at` is stamped after the agent's `seat_state` row lock is granted
  (`app/Ingest/BatchWriter.php:146-160`), so receipts rise with event id, and the fold reads in id
  order. Only the server's clock stepping backwards breaks that, and that fault moves every ceiling in
  the store, renewed or not.
- *`is_dispatch = 1`.* The reporter names dispatch calls only (`fleet-reporter.js:2998`). The one way
  to name an ordinary call is to hold an agent's token and write the event by hand, and what that
  buys is an hour of *working* on the token holder's own desk, which it can have by sending any
  `tool.start` at all ([§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended)).
  Leaving the condition out also gives the hour to a dispatch the server has not yet marked as one.

No row is created and no counter is added. A `tool.start` that names a call the server does not hold
matches nothing.

**What `parent_call_id` now does, stated narrowly.** Three documents say this member is a label that
gates nothing and that the server never reaps on it ([§ 10](#10-amendments-to-the-ratified-documents)
lists the five passages). After this change it renews the ceiling of the one dispatch it names. It
still closes nothing and selects no state. The page reads it through one test, `isHelperCall()`
(`public/js/desk/work-act.js`): the monitor's *a subagent's call* marker, and the work act, which uses it
so that a helper's command is not drawn as the agent's own (`FLOOR.md` § 6.9). The rule being narrowed was
written to keep agent scope out of the state derivation, and it stays out.

### 4.2 What a replay reproduces, and what it does not

`FLEET-STATE.md` § 6.6 requires a rebuilt seat to equal the incrementally folded one. For a helper the
sweep closed **at its ceiling**, a renewed ceiling keeps that property, by two facts.

**The ceiling is a function of the events' receipt times and of nothing else.** It is the receipt of
the open plus 60 minutes, moved by each command start that was received before it. `received_at` is
stored on the event and a replay reads the same value. *Passed* is judged against the event's own
`received_at`, never against the server's clock.

**A ceiling that has passed is never renewed, in the fold itself.** This is the last condition of the
statement, and it is what the sweep does in live running, written where a replay can see it. In live
running the sweep closes a silent helper within one pass of its ceiling, and a later command finds the
row closed. A sweep close writes no event (`FLEET-STATE.md` § 4.8), so a rebuild reopens that row and
folds the later commands again. Without the condition the replayed ceiling would run on to the
helper's real stop, the rebuilt row would differ from the live one, and a Stats repair after a rebuild
would count hours the floor never showed. With it, both paths end at the same instant: the receipt of
the last command before the silence, plus 60 minutes.

The condition also narrows a race in live running, and does not remove it. A command received in the
seconds between the ceiling and the sweep pass is refused whichever process runs first. A command
received just **before** the ceiling but folded just **after** a sweep pass closed the row is refused
live and renewed on a rebuild; the window is the fold's lag, about a second when it is healthy.

**The exception: a helper closed by offline quiescence.** When an agent sends nothing for 15 minutes
the sweep closes its helpers (`Sweep::quiesce()`, `Sweep.php:460`), and a rebuild replays no
quiescence either (`FLEET-STATE.md` § 6.6). Live, the row is closed, so the commands the helper sends
after the agent returns renew nothing. On a rebuild the row is open when those commands are replayed,
so each renews it: the rebuilt `orphan_due_at` is later than the live one by as long as the helper ran
on, and a helper still running at the rebuild is back on the floor. That difference exists today for
the close itself (a rebuilt helper is open where the live one was closed); the renewal carries it into
the ceiling column. The Stats figures do not move, because the collector's third bound, the
`offline_quiesce` transition, is not deleted by a rebuild ([§ 6](#6-the-stats-plan)).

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

And each candidate rule, run over the same helpers, with the ceiling as the only way a helper is
dropped (a helper is *dropped* when its ceiling passes before its stop was received):

| Renew on | By | Helpers dropped before their stop | Helper-hours not shown |
|---|---|---|---|
| nothing (today) | — | 460 | 527.6 |
| activity reports only (the card's candidate) | 60 min | 337 | 441.1 |
| helper command starts | 15 min | 17 | 41.1 |
| helper command starts | 30 min | 16 | 39.6 |
| **helper command starts** | **60 min** | **12** | **36.2** |
| helper command starts | 90 min | 8 | 31.9 |
| command starts and activity reports | 60 min | 12 | 36.2 |
| command starts and command ends | 60 min | 12 | 36.2 |
| command starts, an inner helper's passed up to the outer | 60 min | 12 | 36.2 |

**The window is 60 minutes**, the constant already in the code. The reasons:

- It sits thirteen times above the 99th percentile of a live helper's quiet stretch (4.5 min).
- It is the figure the open already uses, so a helper has one rule: 60 minutes since the server last
  heard it start something, the open included. A second constant would need its own derivation and
  its own row in two documents.
- The worst case for a helper that died does not get longer. Today a helper that dies in its first
  minute stays for 59 more. Under the new rule it stays 60 minutes past its last command.
- A shorter window buys little: between 15 and 60 minutes the count moves by five helpers.

**The whole residual, with the server's other early close counted.** The table above models the
ceiling alone. The server also closes every helper of an agent that has sent nothing for 15 minutes
(offline quiescence), and that close does not reopen. Run with both, the recommended rule leaves
**21 helpers dropped before their stop and 38.6 helper-hours not shown**: 10 at the ceiling and 11 at
an offline quiescence. (Two of the 12 above are among the 11: their agent went offline before their
ceiling passed.)

| | At the ceiling | At an offline quiescence |
|---|---|---|
| Helpers | 10 | 11 |
| Their last command was still unanswered when they were dropped | 9 | 5 |
| … and the agent sent a permission request within 15 s of that command | 7 | 0 |
| Started a command after the drop | 8 | 10 |
| Worked on for more than a minute after the drop | 3 | 3 |
| Ended by a reporter restart | 0 | 2 |
| Hours from the drop to the next command, or to the stop | 28.3 | 2.0 |
| Hours at work after that, not shown | 7.4 | 0.8 |

Read plainly:

- **Seven of the ten ceiling drops are a helper waiting for a person.** Its command needed
  permission, nobody answered for over an hour, and the helper started nothing else meanwhile. Each
  such command ran for under two minutes once allowed and had been open for between 67 and 604
  minutes. That the whole of each wait was the permission wait is an inference from the request
  arriving with the command. The request itself was open for much less: 54, 108, 0, 41, 67, 0 and 13 minutes of those
  seven waits, about 19 % of the waiting time, and only two were still open an hour into the wait.
- **What the desk showed through those waits.** *Waiting for a person* until the request cleared;
  then *working* until the server closed the pending command at 15 minutes; then *unsure*; and for
  three of the seven, *finished* from the moment the reporter ended the silent session, 90 minutes
  after its last activity. After the approval the desk reads *working* whenever a helper command is
  open and *unsure* or *finished* between them, with the helper itself not drawn.
- **After the wait most of them were nearly done.** Five of the seven started commands again; two of
  those worked on for more than a minute, one for 24 minutes and one for 6.9 hours. That one helper is
  most of the 7.4 hours. For the seven together: 18.1 hours from the drop to the next command or the
  stop, and 7.3 hours at work after that.
- **Two more were held on a command whose end the server received hours later with no permission
  request**, and delivered everything after it in one moment. The third is a helper silent for 89
  minutes that then worked six more. These three are 10.2 of the 28.3 hours.
- **The eleven quiescence drops are two incidents**, one of two helpers (2026-12-24) and one of nine
  (2026-12-28). A week's sample may hold none.
- **Eight of the eleven quiescence drops had nothing left to show.** For six, the agent was cut off
  from the server, the helper finished meanwhile, and its backlog and its stop arrived together. Two
  were ended by a reporter restart an hour later. Three worked on for about 15 minutes after their
  agent returned.
- **No `idle` report across these silences is not a sign of anything.** The reporter does not send
  `idle` for a helper with a command open.

**What a single command can hold a helper for.** 27 helper commands that closed by their own `tool.end`
were open for more than 10 minutes. 24 of them were open far longer than they ran (by more than 10
minutes; 9 by more than 60), all `Bash`, and 18 of those 24 follow a permission request from the same
agent by 15 s or less. The other three ran for 34 to 36 minutes. So a command that truly runs past the
window was not seen; a command that **waits** past it was, nine times.

### 4.4 Rejected alternatives

**Renew on `subagent.activity` (the card's candidate).** It turns on the reporter's working/idle
reports. They are edges, so the steadiest helpers send the fewest, and 337 of the 460 would still be
dropped. Not recoverable by a longer window: at 90 minutes 281 are still dropped.

**Renew on command starts and on activity reports.** No figure moves, because each `working` report
arrives with a command start and each `idle` report is news of silence. It would add a second write
site to a method whose contract is *one fact on one row, and nothing else* (`Projector.php:910`).

**Renew on a command's end as well as its start.** No figure moves (12 and 36.2), and it doubles the
writes. A command's end matters only for a helper held on one command for over an hour, which is
[§ 11](#11-the-questions-that-are-the-product-owners)'s question and is not answered by a renewal: by
the time that end arrives the ceiling has passed.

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
| `mezzanine:rebuild` | replays through `Projector` | no code of its own; [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not) says what it reproduces |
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
  a helper that was not stopped. The renewal never moves it once the row is closed
  (`closed_at IS NULL`) or once it has passed, so a stop that arrives later still cannot move the
  count.
- **Every path agrees** (§ 5.2's four bullets). For a helper dropped at its ceiling, a rebuild
  reproduces the ceiling ([§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not)). For a helper
  dropped by quiescence the rebuilt ceiling is later, and the count still does not move: the
  `offline_quiesce` transition is the earlier bound, and a rebuild does not delete it.
- **The purge's 60-minute hold** (§ 5.3, `Collector::LOOKBACK_MS`). What a run reads from before its
  stretch is the `offline_quiesce` transition that ended a helper still counted in the stretch. In
  live running a quiesce at time *q* follows 15 minutes with no batch from the agent, so the helper's
  last command was received by *q* − 15 min; the row is then closed and is not renewed, so its ceiling
  is at most *q* + 45 min. The helper is in the stretch only if its ceiling is after the stretch's
  start, so *q* is less than 45 minutes before it. The helper's own row is safe at any age: an open
  row is never purged, and a closed one is purged only when its `closed_received_at` is before the
  hold. **After a rebuild of that agent the bound on the ceiling is gone** (§ 4.2's exception), and
  the collector then needs the transition row however old it is. The purge can delete that row only
  when it is also past the 14-day retention, so the exposure is a collection that has been stopped
  for more than 14 days, on an agent rebuilt in that time, with a helper that spanned the quiescence.
  It is named in [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended) and not
  defended. The value stays; the reason given for it changes (below).
- **§ 13's cost** *a helper whose stop was lost counts to its ceiling*, **§ 15's row** *a helper leaves
  the floor at its ceiling*, and **§ 11's row** *a helper the server closed early counts to that
  close* stay true as written.

**Changes, with the build** (exact text in [§ 10](#10-amendments-to-the-ratified-documents)).

- § 4.1.2's bullet *a helper that runs past 60 minutes … reads as gone from the 60-minute mark*: it
  becomes *a helper that sends nothing for 60 minutes*.
- § 4.3's sizing row for `helper_ms` (`:260`): its bound argues from *a helper counts for at most 60
  minutes, so those of one hour were opened in it or in the hour before*. The figure stands with a
  new reason: a helper counted in an hour has a ceiling after that hour's start, so its open or one of
  its command starts was received in that hour or the hour before, and those are still among the
  80,000 events the row counts.
- § 5.2's sentences from *`orphan_due_at` is the server's ceiling: 60 minutes after the call opened*
  to *the floor dropped it at 60 minutes (card#16106)*.
- § 5.3's *at most 60 minutes, the dispatch ceiling* and `LOOKBACK_MS`'s docblock: same value, the
  reason above.
- § 8.2 row 8, *Helper duration*: the clause *so this cannot tell a one-hour job from a three-hour
  one* is removed.
- § 10.2's standing line, and `resources/views/stats.blade.php:52` which draws it (below).
- § 11's row *a helper counts to its ceiling and no further*: its build says *a dispatch call the
  sweep closes at 60 minutes*; it becomes *a dispatch call that sends nothing after its open*. The
  test under it does not change. A second row is added for the helper that works three hours
  ([§ 7](#7-tests-and-proof), T6).
- § 13's *what "as shown" means* and § 17's list of what was read: the 60-minute wording.

**History already collected stays as recorded, and the page says from when.** The five-minute and
hourly rows written before the fix hold what the floor showed then, which is what the operator ruled
a Stats figure means (2026-12-29, `plan-16028-stats.md` § 16). No backfill is designed. On the sample
the old rule hid 527.6 helper-hours in 14.1 days, so the helper line steps up on the day of the deploy
with no change in how anyone worked. The standing line therefore keeps a sentence in place of the one
it loses: *Older figures count a helper for at most its first 60 minutes.* It carries no date, because
nothing on a site records when that site took the fix: the Stats page and this fix reach an installer
in the same release (`git ls-tree -r origin/main --name-only | grep -c stats.blade.php` prints 0), the
first fill then collects up to 14 days under whichever code is running, and a date typed into the
template would be wrong for every site that upgrades on another day. This is the ruling applied and is
not a question. The other two ways were weighed and set aside: dropping the sentence leaves the step
unexplained, and recounting the last 14 days replaces what the floor showed with what it should have
shown, which the ruling decided against.

**The line also says what is still true after the fix:** *A helper that says nothing for an hour, or
whose agent is cut off for 15 minutes, is not shown again.* The answers to
[§ 11](#11-the-questions-that-are-the-product-owners) may later make that sentence false, and the
change that does so rewrites it.

**One known cost, not defended.** A rebuild runs today's code over old events. If an operator
rebuilds an agent after the fix and then repairs a stretch from before it, the long helpers of that
stretch are counted under the new rule, while the neighbouring stretches keep the old one. It takes
two deliberate commands, it is bounded by the 14 days `calls` and `events` are kept, and the result is
closer to what happened than what it replaces. The same is already true of any change to the fold.

**A second, at the edge of retention.** A rebuild replays only the events still kept. A helper whose
open is older than that has no row after a rebuild, and the commands that named it renew nothing, so a
repair of a stretch it spanned counts none of its time where the scheduled runs counted it. Before this
change a helper spanned at most an hour, so the loss at the edge was at most an hour per helper; now it
is the helper's whole life. It needs a rebuild and a repair of a stretch about 14 days old, and is not
defended.

## 7. Tests and proof

Every helper stop in these tests is the pair the reporter really sends: a `tool.end` with
`close_source: subagent_stop_hook` and `match: agent_id`, then a `subagent.stop`
(`fleet-reporter.js:3225-3233`). `StatsCollectionTest::stopHelper()` (`:562`) already builds that
pair; the fold tests use the same shape, and never a hand-written `tombstone_ref`. A helper's command
is a `tool.start` with `agent_scope: subagent` and `parent_call_id` set to the dispatch's `call_id`,
followed by its `tool.end`.

**Every test keeps the agent reporting**: one heartbeat a minute, as `StatsCollectionTest::minutes()`
does (`:526`). An agent with no batch for 300 s turns `stale` (`Derivation::STALE_AFTER_S`) and one
silent for 15 minutes is quiesced, and either would end these tests for a reason they are not about.
T4 is the one that stops the heartbeats, on purpose.

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| T1 | A working helper stays | a dispatch with a command every 10 minutes for three hours, the agent's turn ended, the sweep run each minute: the row is open throughout, `subagents_open` is 1, the seat is `working`, `orphan_timeout_closes` is 0. The stop then closes it `completed`, `closed_received_at` at the stop's receipt. Run once with `match: agent_id` and once with `sole_open` | delete the renewal: the row reads `server_orphan` at minute 60 |
| T2 | A silent helper still leaves | commands for 30 minutes, then heartbeats only, with one `subagent.activity` `idle` in the silence: the ceiling equals the last command start's receipt plus 60 minutes to the millisecond; the row is open one minute before it and closed `orphan_timeout` one pass after | renew from `subagentActivity()` as well: the ceiling is later than asserted. Renew by a larger figure: the row is still open at the second check |
| T3 | A ceiling that passed is not renewed, and a rebuild agrees | **Leg a, no sweep:** silent for 61 minutes with no sweep run, then a command: `orphan_due_at` is unchanged. **Leg b, the sweep first:** silent for 61 minutes, the sweep closes the row `orphan_timeout`, then commands arrive for three hours and the stop; after `mezzanine:rebuild` the row's `orphan_due_at` equals its value before the rebuild | delete `orphan_due_at > :received_at`: leg a's assertion fails. Leg b is the one whose **rebuild** assertion fails: live, the closed row was not renewed; rebuilt, it is open when the commands replay and its ceiling ends three hours later. (In leg a alone the live row would be renewed too, and live would equal rebuilt) |
| T4 | A helper closed by quiescence is not renewed, and Stats count it the same by every path | the agent sends nothing for 16 minutes and the sweep closes the helper `server_offline`; the agent returns and the helper starts commands inside the old ceiling, then stops: `orphan_due_at` is unchanged. Then, under `assertEveryPathHolds()`, `helper_ms` is the same after the scheduled runs, a repair, a rebuild with a repair, and a first fill. The test also states, and asserts, that the rebuilt row's `orphan_due_at` is **later** than the live one ([§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not)'s exception), so the difference is a recorded fact and not a surprise | delete `closed_at IS NULL`: the live column moves |
| T5 | A command that arrives after the stop changes nothing | the stop pair, then a `tool.start` naming the stopped dispatch: the row stays closed `completed`, and `orphan_due_at`, `closed_at` and `closed_received_at` are unchanged | delete `closed_at IS NULL`: `orphan_due_at` moves |
| T6 | Stats count a working helper for as long as it worked | T1's helper under `StatsCollectionTest`: `helper_ms` over the three hours is three hours after the scheduled runs, a repair, a rebuild with a repair, and a first fill. T3's leg b the same way, **with the sweep run each minute as `minutes()` does**: one value on every path, ending at the ceiling | delete the renewal: one hour. Delete `orphan_due_at > :received_at`: the rebuild path differs from the scheduled one |
| T7 | A helper carried across a context clear is still renewed | a dispatch under session 1; a `session.end` for session 1 naming it in `carried_call_ids`; commands under session 2 naming the same dispatch, one every 10 minutes for two hours: the row is open throughout and closes at its stop | delete the renewal. Scope the `UPDATE` by the command's session: nothing is renewed after the clear |
| T8 | A revived helper is renewed under its new call | a dispatch that stops; then the reporter's revival pair (`tool.start` `Agent` and `subagent.spawn` under a new `call_id`) and commands naming the new call for two hours: the new row is open throughout, and the old row's `orphan_due_at` and close are unchanged | delete the renewal: the new row closes at minute 60 |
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

**`FLOOR.md` and the acceptance lists.** `FLOOR.md` gains no acceptance test of its own; the next free
one there is AT-D3-44 and this plan does not take it. No floor test changes: the one display the fix
alters in extent is described in [§ 7.1](#71-the-long-call-flag-after-the-fix). `FLEET-STATE.md`
gains one, **AT-D2-36** (*a helper is on the floor for as long as it is heard from*), whose build,
green and reds are T1 to T5, T7 and T8 above, and AT-D2-16's build line is reworded. 36 is the next
free number at `44f87957`; a change that lands first and takes it moves this one to the next.

### 7.1 The long-call flag after the fix

**This build changes no long-call display.** It does change how long one of them stays on.

A seat's `longest_open_call` is its oldest open call (`StateRecompute.php:425-432`), and a dispatch
is usually that call for as long as it is open. One predicate, `hasLongCall()`
(`public/js/lobby/lobby-model.js:412`), is true once that call is ten minutes old on a `live` seat.
Three things read it: the directory plaque's attention line (`lobby-model.js:470`, one seat for the
building, the longest), the roster card's flag *a call running …* (`public/js/desk/roster.js:165`),
and the notice board's *has had a helper out for …* (`public/js/lobby/headlines.js:98-103`).

- **Today** a helper's dispatch is flagged from its tenth minute to its sixtieth, when the server
  closes the dispatch and the helper leaves the floor. `FLOOR.md` § 12 calls that *a deliberate
  over-report*.
- **Once the fix is in** a helper that keeps working keeps its dispatch open, so it is flagged from
  its tenth minute for the whole of its run. A silent helper is flagged until 60 minutes after its
  last command.

The display exists for this case: `FLEET-STATE.md` § 13 decision 51 (`:8092`) and `FLOOR.md` § 4.1
(`:1097`) record that `longest_open_call` was published so that the lobby would not miss *a dispatch
an hour old*, the case the operator asked about. Whether a working helper should go on being flagged
is Question C of [§ 11](#11-the-questions-that-are-the-product-owners). This build leaves the flag
as it is.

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
| **A helper waits more than an hour for a person to approve a command**, is dropped, and is not drawn when it works again | the appendix's residual block: 7 helpers, 3 of the 10 ceiling drops working on for over a minute | **no, in this build** — [§ 11](#11-the-questions-that-are-the-product-owners) |
| **An agent is cut off for more than 15 minutes while a helper works**, the sweep closes the helper, the agent returns, and the helper is not drawn again | the appendix's residual block: 11 helpers in two incidents, 3 working on for over a minute. It matters more after this fix than before it: today such a helper would have been dropped at 60 minutes anyway | **no, in this build** — [§ 11](#11-the-questions-that-are-the-product-owners) |
| A helper that is never bound to its dispatch call sends commands that name nothing | `agent_bind_unresolved` on the seat's heartbeat (D1 § 9.3). 14 of 5,504 helpers that lived over five minutes had no command naming them | **no.** It leaves at 60 minutes from its open, as today. The binding is the reporter's |
| An outer helper waits over an hour on an inner one | the appendix's *passed up* line differing from the line above it. Today they are equal | **no.** The measured benefit is zero ([§ 4.4](#44-rejected-alternatives)) |
| A reporter restart closes a working helper | `reap_reporter_restart` closes on helper rows: 2 in the sample | **no.** A wire close, and a reporter behaviour (D1 § 8.3) |
| The fold falls an hour behind while the sweep runs: the sweep closes helpers whose renewals are waiting in the log | the fleet banner (`fleet.fold = "stalled"` from 300 s, `FLEET-STATE.md` § 2.3) | **no.** A fault the floor already announces 55 minutes earlier, and a rebuild of the seat restores the helpers. The same fault already closes ordinary calls at 15 minutes |
| The sweep is not running: a silent helper stays on the floor past its ceiling | `sweep_last_run_at` | **no**, unchanged; `plan-16028-stats.md` § 15 already carries the row |
| After a rebuild, a helper that quiescence had closed has a later ceiling than it had live, and one still running is back on the floor while Stats count it as gone | T4 asserts the difference | **no.** [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not)'s exception. The Stats figures do not move |
| The Stats collection has been stopped for more than 14 days, an agent was rebuilt meanwhile, and a helper of its spanned a quiescence: the purge may delete the transition the collector needs | `stats_last_run_at`, which is loud from the first missed run (`plan-16028-stats.md` § 5.4) | **no.** Three conditions at once, the first of them announced for two weeks |
| A rebuild, then a repair of a stretch at the edge of retention, counts none of a long helper whose open is no longer kept | compare the repaired rows with the ones they replace | **no** ([§ 6](#6-the-stats-plan)) |
| A helper open for more than 14 days loses its `intern_species` row to the purge while it is still drawn, and after a rebuild has no row at all, its open being purged too | `subagents[].species` null on an open helper | **no.** The longest helper in the sample ran 871 minutes |
| The server's clock steps backwards: a renewal can move a ceiling back by the step | nothing | **no.** That fault moves every receipt-based ceiling and threshold in the store |
| A token holder sends command starts naming its own helper for ever, or naming an ordinary call | nothing | **no.** It keeps *working* on its own desk, which it can do by sending any `tool.start` |

**Siblings seen and left alone**, for their owners:

- **An ordinary command that is open longer than 15 minutes is closed by the server at 15.** 1,251 of
  581,109 ordinary calls in the sample were closed by their own `tool.end` or by a reporter close more
  than 15 minutes after they opened. No event arrives during one command, so this plan's mechanism
  does not reach it.
- **A dispatch whose tool name is neither `Agent` nor `Task`** opens with the 15-minute ceiling, and
  the spawn that marks it a dispatch does not re-write it (`Projector.php:838-842`). Not reachable on
  the harness versions measured. Under this plan its first command gives it the hour.

## 10. Amendments to the ratified documents

None is made by this change. All land with the build, in the same pull request as the code.

**The rule this change narrows: `parent_call_id` gates nothing.** Five passages state it. Each is
amended to the narrow statement of [§ 4.1](#41-the-chosen-shape): the member renews the ceiling of the
dispatch it names; it closes nothing and selects no state. What the page reads it for is in that section too.

| Passage | Its words today |
|---|---|
| `FLEET-STATE.md` § 4.8, the row *a `tool.start` carrying `agent_scope` or `parent_call_id`* (`:1051`) | *stored for the intern join and never gate anything* |
| `FLEET-STATE.md` Appendix A, *The thirty-four further obligations*, row S8 (`:8535`) | *labels the server never reaps on*; *stored, never in a predicate* |
| `EVENT-SCHEMA.md` § 8.6, the paragraph under the table (`:5586-5590`) | *the server never reaps on them. That division is load-bearing* |
| `FLOOR.md` § 5.1, the intern join key's row (`:2926`) | quotes D2's *never gate anything* |
| `FLOOR.md` Appendix A, *The obligations D2 places on this document*, row T35 (`:15315`) | the same quotation |

The other amendments:

| Document | Change |
|---|---|
| `FLEET-STATE.md` § 4.6, the table's row *open call, dispatch* | *60 min* becomes *60 min after its `tool.start` receipt, or after the receipt of the newest `tool.start` that names it as `parent_call_id` and arrived while the call was open and its ceiling had not passed* |
| `FLEET-STATE.md` § 4.6, the paragraph under the table | one sentence added: a helper's ceiling is renewed by the fold and the sweeper's write is unchanged |
| `FLEET-STATE.md` § 4.7, the row *orphan close, 15 / 60 min* and *The materialized due-time* | *of the `tool.start`* becomes *of the `tool.start`, and for a dispatch of each of its helper's `tool.start`s*; *written onto the row when the call opens* becomes *written onto the row by the fold, at the open and at each renewal*. The reason given (a later change of constant does not re-date a call) stands |
| `FLEET-STATE.md` § 6.4, the `orphan_due_at` comment | *materialized at open* becomes *materialized by the fold: +15 min, or +60 min if is_dispatch, renewed by its helper's tool.starts* |
| `FLEET-STATE.md` § 6.5 | the projection of `tool.start` gains the renewal, with [§ 4.1](#41-the-chosen-shape)'s two conditions |
| `FLEET-STATE.md` § 6.6 | the sentence *its `orphan_due_at` re-materialised from a `received_at` already past* gains: for a helper the sweep closed at its ceiling the replay re-materialises the same instant, because a passed ceiling is not renewed; for a helper closed by `quiesce()` the replayed ceiling is later, by the commands that followed the close |
| `FLEET-STATE.md` § 6.7, the `intern_species` row (`:3253`) | *An open call is never 14 days old (the dispatch orphan ceiling is 60 min)* becomes false as a deduction: a helper that keeps starting commands has no age limit. Reworded to say what bounds it in practice (the longest helper in the sample ran 871 minutes), and what happens to a helper open past 14 days: its species row is purged while it is drawn, and a rebuild then makes no row for it at all, because its `tool.start` has been purged with the rest of that day's events |
| `FLEET-STATE.md` § 8.2.1, `open_calls` (`:4424`) and `subagents_open` (`:4433`), and § 8.3.2's note (`:4764-4766`) | each gives *the 15/60-minute orphan ceiling* as the mechanism that bounds the count. For `subagents_open` the mechanism becomes *60 minutes of silence*, which bounds no count by a window; the closed bound of 65,535 is the column's and stands |
| `FLEET-STATE.md` Appendix A, row S15 (`:8542`) | *Orphan timeouts 15 min / 60 min* gains *the 60 renewed by the helper's commands* |
| `FLEET-STATE.md` § 6.7, the purge hold (`:3298-3299`) | *a helper still running opened at most one dispatch ceiling earlier* becomes [§ 6](#6-the-stats-plan)'s reason |
| `FLEET-STATE.md` § 10, row E3 | the `Bash` call under `A` also moves `A`'s `orphan_due_at` |
| `FLEET-STATE.md` § 11 | AT-D2-16's build line: *deliver nothing further* is kept and said to be why the dispatch closes at 60 minutes. New AT-D2-36 ([§ 7](#7-tests-and-proof)) |
| `FLEET-STATE.md` § 12, *Orphan timeout, dispatch call* and *Purge hold behind the stats position* | the first: *60 min of silence — Cited (D1 § 12.5), the renewal Derived from this plan's measurement*. The second: its derivation becomes [§ 6](#6-the-stats-plan)'s |
| `FLEET-STATE.md` § 13 | decision 21 reworded (*materialized on the row by the fold*). A new decision row, the next free number (69 at `44f87957`): *a helper's ceiling measures silence, renewed by the `tool.start`s that name it*, which **records the narrowing of § 4.8's rule** and carries the rejected alternatives of [§ 4.4](#44-rejected-alternatives) |
| `EVENT-SCHEMA.md` § 12.5, the row *Orphan timeout, `Task` (subagent) call* | *60 min* becomes *60 min after the server last received the call's own `tool.start` or a `tool.start` naming it as `parent_call_id`*; the derivation gains the measured quiet stretch |
| `EVENT-SCHEMA.md` § 8.6, the row *a call open past its orphan timeout* | unchanged in behaviour; a clause says a dispatch's timeout is renewed as § 12.5 states |
| `EVENT-SCHEMA.md` § 8.5, the amended note ending *a subagent that runs longer than an hour leaves the floor at that ceiling* | that clause is replaced: *a subagent that starts no command for an hour leaves the floor at that ceiling* |
| `EVENT-SCHEMA.md` § 6.2, § 8.3, § 8.4, § 8.5, § 8.6, § 13, § 14, § 15 — each place that says *60-minute* of the dispatch ceiling | read each and keep it where it is still true (a call that sends nothing closes at 60 minutes). Find them with `grep -n "60-minute\|60 min" docs/design/EVENT-SCHEMA.md` |
| `EVENT-SCHEMA.md` § 15 | a new decision row, the next free number (67 at `44f87957`), pointing at D2's |
| `FLOOR.md` § 6.9, rule 2 of the work acts (*A helper's open call is enough with `subagents_open` at 0, because the server closes a dispatch call an hour after it opened while the helper works on*) | the rule stays; its reason becomes the cases that remain: a helper the server let go after an hour of silence or at an offline quiescence, one a reporter restart closed, and one never bound |
| `plan-15935-delight.md` § 4.1 (the row *a dispatch has run for more than 60 minutes* and the note under the table), and `:734` (*a dispatch after 60*), `:1082`, `:1262`, `:1270` (*60 for a dispatch*), `:1541` | each says a helper *outlives its dispatch call's 60 minutes* or gives 60 minutes from the open as the ceiling. After the fix the cases are the ones just listed; the measured counts quoted there are dated as before the fix |
| `FLOOR.md` § 12, *Long-call threshold* (`:13374`) | *A dispatch call (a subagent) runs under a 60-minute ceiling* becomes *is closed after 60 minutes with no command from its helper*, and the sentence after it says the flag then stays on a working helper for its whole run ([§ 7.1](#71-the-long-call-flag-after-the-fix)). The display itself is unchanged |
| `plan-13258-intern-species.md` `:80` (*materialised at open*) and `:414` (*an open dispatch call is never 14 days old (the orphan ceiling is 60 min)*) | the same two rewordings as `FLEET-STATE.md` § 6.4 and § 6.7 |
| `plan-16028-stats.md` | the sentences listed in [§ 6](#6-the-stats-plan) |
| `server/resources/views/stats.blade.php:52` | the standing line: the two sentences of [§ 6](#6-the-stats-plan) |
| code comments | `Projector.php:653-656`, `:279-284`; `Sweep.php:275-287`; `Collector.php:30-34`; `tests/Feature/Board/BoardTaskTestCase.php:301` if its sentence is made false |

The population of sentences was derived with
`grep -rn "60-minute\|60 min\|an hour\|never gate\|never reaps\|materiali[sz]ed at open\|one dispatch ceiling" docs/design server/app server/resources`,
each hit read. The build re-runs it, because other changes land in these documents meanwhile.

## 11. The questions that are the product owner's

Three questions, each answerable with yes or no, and independent of one another. The fix of
[§ 4.1](#41-the-chosen-shape) is built and released whatever the answers are.

**What is true once the fix is in.** A helper stays on the floor for as long as it keeps starting
commands. The server still takes a helper off the floor on its own guess after an hour of silence,
whatever the reason, or after 15 minutes out of contact. A helper taken off that way is not shown
again, even if it goes on working. Over the 14 days measured, helpers were off the floor while still
running for 527.6 hours; the fix leaves 38.6 of them and puts back 489.0. What it leaves:

| Why the helper left the floor | Helpers in 14 days | Hours from leaving the floor to the next command, or to the stop | Hours at work after that, not drawn |
|---|---|---|---|
| An hour of silence: it had asked for permission to run a command and nobody answered | 7 | 18.1 | 7.3 (6.9 of them one helper) |
| An hour of silence: two helpers whose reports reached the server hours late, and one that was silent for 89 minutes | 3 | 10.2 | 0.1 |
| 15 minutes out of contact while it worked | 11, in two incidents | 2.0 | 0.8 |

**What the agent's desk shows while its helper waits for permission**, as measured before card#16008 was
built. *Waiting for a person*, but only until the permission request is cleared, and that happens early: over these seven waits the
request was open for about 19 % of the time. Then the desk reads *working* until the helper leaves
the floor, an hour after the command it is waiting on began. Then it reads *unsure*. If the agent's
session says nothing for 90 minutes the desk reads *finished*, which happened in three of the seven
while the helper was still waiting. Once the person approves, the desk reads *working* while a
command of the helper is running; the helper itself is not drawn.

### Question A

**When the server has taken a helper off the floor on its own guess, and that helper then starts a
command, should the helper come back?**

*Example.* A helper asks for permission at 14:00. Nobody answers, and at 15:00 the server takes it
off the floor. The person approves at 15:30 and the helper works until 18:00. With *no*, the floor
shows no helper from 15:00 on. With *yes*, the helper is back at its desk from its first command after
15:30 until 18:00. The same holds for a helper whose agent lost contact and returned.

*The known side effect of yes.* When an agent returns from a gap and delivers a helper's later
commands and its stop in one moment, the helper appears and leaves at once. That would have happened
to 8 of the 21 helpers above. It is a flicker and shows nothing false.

*Recommendation:* **yes.** It follows from what the floor is for: a helper that is working is shown.
A session and a turn that the server closed on a guess already come back at their next event. It is
asked, and not simply built, because it changes a rule of the wire contract: today nothing reopens a
closed call.

*Cost:* a second pull request with a design note and a review of its own.

### Question B

**Should a helper, and its agent's desk, keep showing that they are waiting for a person for as long
as that wait lasts, even for hours?**

*Example.* The same helper asks at 14:00 and is answered at 20:00. With *no*, the desk reads *waiting
for a person* until the request is cleared, then *working* until 15:00, when the helper leaves the
floor; from 15:00 to 20:00 it reads *unsure* or *finished*. With *yes*, the helper stays at its desk
and the agent reads *waiting for a person* until 20:00.

*What is already ruled.* For an agent, a wait on a person does not expire (card#9527, 2026-09-14).
That ruling did not hold in practice when this was asked: the agent's own desk stopped showing the wait early,
because the request was cleared before the person answered. card#16008 is built and ends that: the request
stays open until every agent that could be asking has moved on, or a person types in that terminal, with the
limits [`plan-16008-permission-wait.md`](plan-16008-permission-wait.md) § 7 states. A seat on a reporter
before `0.11.5` still clears some waits early.

*Recommendation:* **yes, as an extension of the card#9527 ruling to helpers, and after card#16008.**
Most of what the fix leaves is this one situation (18.1 of the 30.3 waiting hours), and it is the
moment the floor is most useful: it says a person is needed. It comes after card#16008 because a
helper drawn as waiting beside a desk that reads *finished* would be a new contradiction.

*Cost:* a second pull request with a design note and a review of its own. It also needs the 90-minute
rule that ends a silent session not to close a helper that is waiting.

### Question C

**Should the lobby's plaque and the roster stop flagging a helper that has been out for more than ten
minutes, while that helper is working?**

*Example.* A helper starts at 14:00 and works until 18:00. Today the roster flags its agent with *a
call running …*, and the plaque names it with *Agent running for …* when it is the longest call in the
building, from 14:10 to 15:00, when the helper leaves the floor. Once the fix is in, with *no*, both
stay on from 14:10 to 18:00. With *yes*, neither appears for a helper that is working.

*What the record says.* The long-call read was added for a dispatch an hour old, the case the operator
asked about (`FLEET-STATE.md` § 13 decision 51; `FLOOR.md` § 4.1, the attention line).

*Recommendation:* **no, keep the flag.** It is the display that was asked for, and a helper that has
been out for hours is worth a look.

*Cost:* of *no*, nothing. Of *yes*, a separate small pull request.

### 11.1 Notes for whoever designs the answers

**No answer is designed in this note.** These are the facts this work turned up that a design would
start from. They are not a description of a mechanism, and a figure of what a mechanism would cover
belongs to its own note.

- *For A.* The rule to change is `EVENT-SCHEMA.md` § 8.6's, that no event reopens a closed call. The
  precedent, `FLEET-STATE.md` § 4.6 (*Both closes are inferences that the session's next event
  disproves*), speaks of offline quiescence and the reporter's `inferred_silence`. It is a direct
  precedent for the helper whose agent lost contact, and an analogy only for the helper that passed
  its ceiling. [§ 4.1](#41-the-chosen-shape)'s second condition and
  [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not)'s exception both exist because a closed
  helper stays closed, and the Stats collector assumes a helper is on the floor for one stretch.
- *For B.* Three things ended the picture of a wait in the sample, in this order: the request was cleared
  early (card#16008, since built: it now ends early only in the cases [`plan-16008-permission-wait.md`](plan-16008-permission-wait.md) §§ 7.2 and 7.3 state); the helper's ceiling passes at 60 minutes; the reporter ends the session after 90
  silent minutes (`fleet-reporter.js:5323-5337`, skipped only while a request is open in that
  session) and `Projector::sessionEnd()` closes the helper with it. In three of the seven waits that
  session end came hours before the answer, and 10.9 of the 18.1 hours lie after it. A change that
  holds the helper past its ceiling and stops there would still lose those hours. The reporter's
  part may make B a reporter change. A request also does not say which helper is waiting: its
  `call_id` is filled only when exactly one call is open in the session
  (`fleet-reporter.js:3307-3317`), and it was null on 47 of the 60 requests in the sample.
  B is designed in [`plan-16149-keep-showing-wait.md`](plan-16149-keep-showing-wait.md).
- *For C.* The flag is one predicate read by three surfaces
  ([§ 7.1](#71-the-long-call-flag-after-the-fix)). Two tests plant defects in the code a change would
  touch: `tests/Feature/Floor/TheDirectoryPlaqueReadsWhatTheClientHoldsTest.php` and
  `tests/Feature/Lobby/TheNoticeBoardNamesTheTopItemOfEachKindTest.php`.
- *For A and B.* The Stats page's sentence of [§ 6](#6-the-stats-plan) (*is not shown again*) is
  rewritten by whichever change makes it false.

## 12. The build

| # | Pull request | Card | After | May run beside | What it proves |
|---|---|---|---|---|---|
| 1 | The renewal in `Projector::toolStart()`; T1 to T8; AT-D2-36; every amendment of [§ 10](#10-amendments-to-the-ratified-documents); the Stats standing line with [§ 6](#6-the-stats-plan)'s two sentences; the changelog note | 16106, closing it | nothing, and none of the answers of [§ 11](#11-the-questions-that-are-the-product-owners) | anything that does not edit `Projector::toolStart()`, `FLEET-STATE.md` § 4.6, § 4.7, § 4.8 or § 13, or `stats.blade.php`'s standing line. A change that adds an acceptance test or a decision row to the same documents rebases and takes the next number, whichever lands second | a helper at work for three hours is on the floor and in the Stats for three hours, and a silent one still leaves |

Pull request 1 is one change because splitting it would leave a document or the Stats line false
between the halves. Whatever the answers of
[§ 11](#11-the-questions-that-are-the-product-owners) call for is later work, on a card of its own
for each, starting with a design note where the answer changes the wire contract or the reporter.

## 13. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| Each command a bound helper starts reaches the server as a `tool.start` naming the helper's dispatch call in `parent_call_id` | the reporter (D1 § 6.5, § 8.5) | nobody. The server renews on what arrives, and a `tool.start` that names nothing renews nothing | a helper whose binding was lost. Its count is `agent_bind_unresolved`, on the reporter's heartbeat |
| A helper's stop closes its dispatch call with `match: agent_id` or `sole_open` | the reporter (D1 § 8.5) | the fold, by closing the row whatever the match | whether a helper that sends nothing is thinking, waiting for a person or dead. The window is the server's answer, and it is a guess by design |
| A helper leaves the floor at its ceiling | the fold, which writes `orphan_due_at`, and the sweep, which closes on it | the Stats job reads the column and assumes the sweep honoured it | a sweep that was not running (`plan-16028-stats.md` § 15, unchanged) |
| The ceiling runs on the server's receipt clock, and receipts rise with event id within one agent | the ingest, which stamps `received_at` under the agent's row lock | the fold reads no other clock for it | a backwards step of the server's clock |

## 14. What was validated, and what was not

**Read at `44f87957`:** `Projector.php` (the open, the close, the spawn, the stop, the activity
projection, the session close), `Sweep.php` (the pass, job 2 and `quiesce()`), `ServerClose.php`,
`Ingest/BatchWriter.php`'s receipt stamp, `Stats/Collector.php`, `Purge.php`'s hold,
`SeatFacts::openSubagents()`, `Derivation.php`'s rule 4, the reporter's `PreToolUse`, `PostToolUse`,
`SubagentStart` and `SubagentStop` handlers, its `judgeSubagents()`, `reviveDispatch()`, its restart
reap and its session-boundary reap; `EVENT-SCHEMA.md` § 6.0's harness-fact rows, § 6.15, § 8.3, § 8.6,
§ 12.5; `FLEET-STATE.md` § 2.3, § 4.6, § 4.6.1, § 4.7, § 4.8, § 6.6, § 6.7, AT-D2-16;
`plan-16028-stats.md` § 4.1.2, § 5.2, § 5.3, § 10.2, § 11, § 13, § 15; the tests named in
[§ 5](#5-every-reader-and-writer-of-the-ceiling); each passage [§ 10](#10-amendments-to-the-ratified-documents)
lists.

**Measured:** the appendix, once, on one store. The program in the appendix was extracted from this
file and run again after it was written; it printed the block quoted there.

**Not validated, and not measured:**

- No code was written and no test was run for this plan. The statement in [§ 4.1](#41-the-chosen-shape)
  has not been executed against MariaDB.
- The candidate rules were replayed over receipt times in a program, not run through the fold and the
  sweep. The replay ignores the up-to-15 s between a ceiling and the sweep pass, and takes an
  `offline_quiesce` transition as the instant every helper of that agent was closed.
- Nothing was captured on a seat. That a helper's commands keep naming its dispatch after a context
  clear, and that a revived helper's commands name its new call, were read from the reporter's code
  and D1 § 8.3 and § 8.5. The harness's longest thinking stretch with no command is not known from a
  capture; what stands in its place is the receipt times, which include every such stretch of 14 days.
- That a command open for hours and run for seconds was waiting for permission the whole time is
  inferred from a permission request arriving within 15 s of its start. The request names no call
  (its `call_id` is null on 47 of the 60 in the sample), so the match is by agent and time.
- The sample is one development fleet of 13 agents. A fleet whose helpers wait on people more, or
  whose machines sleep more, will have a larger residual; the appendix is the check to run there.
- A helper that was closed by the server and then overwritten by its stop cannot be told apart, on its
  row, from one that was never closed. The tables are therefore a replay of the rule over receipt
  times and not a read of what the sweep did.
- What each desk showed during a wait was read from `attention_requests` and
  `seat_state_transitions` for the seven waits, with the queries at the end of the appendix. It is
  not printed by the appendix's program.
- The answers to [§ 11](#11-the-questions-that-are-the-product-owners)'s questions are not designed
  here, and no figure is given for what any would cover.
- The 527.6 hours of today are counted with the ceiling alone and the 38.6 left by the fix with
  offline quiescence as well, so the 489.0 put back is, if anything, understated.
- What the long-call flag does after the fix ([§ 7.1](#71-the-long-call-flag-after-the-fix)) was read
  from the predicate and its three call sites. No browser check was run.

## 15. What the reviews changed

Round 1 (an independent design review of the first version, head `0b3322cf`). Each claim was checked
against the code and the store before it was written in.

| Finding | Checked | What changed |
|---|---|---|
| B1. The helpers that fell silent and resumed were mostly waiting on a command that had asked for permission | right. 9 of the 10 ceiling drops had their last command unanswered at the drop, 7 with a permission request inside 15 s. The first version's reading (*the agent's reporting was probably interrupted*, from the missing `idle` reports) was wrong: the reporter sends no `idle` for a helper with a command open | [§ 3](#3-what-a-live-helper-actually-sends)'s new row, [§ 4.3](#43-the-window-and-what-it-stands-on)'s breakdown, the question of [§ 11](#11-the-questions-that-are-the-product-owners), the appendix |
| B2. Offline quiescence drops live helpers for good and the residual left it out | right in kind. The count is 21 helpers and 38.6 hours, where the review estimated 23 and 39: two of the 12 ceiling drops are among the 11 quiescence drops | [§ 4.3](#43-the-window-and-what-it-stands-on), [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended), [§ 11](#11-the-questions-that-are-the-product-owners) with the session and turn precedent, the summary |
| B3. The change narrows *`parent_call_id` never gates anything*, stated in five places the first version did not list | right, all five | [§ 4.1](#41-the-chosen-shape)'s narrow statement, [§ 10](#10-amendments-to-the-ratified-documents) |
| N1. The replay claim is false for a helper closed by quiescence | right | [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not) retitled and given the exception, [§ 6](#6-the-stats-plan)'s proof corrected, T4's rebuild leg |
| N2. `GREATEST` and `is_dispatch = 1` guard states nothing ordinary reaches | right for both | both removed from the statement, with the reason beside it; the test for `is_dispatch` removed |
| N3. More sentences become false | right, each read | [§ 10](#10-amendments-to-the-ratified-documents) |
| N4. T1 could not pass without heartbeats; three sequences had no test | right | the heartbeat rule of [§ 7](#7-tests-and-proof), T5, T7, T8 |
| N5. The revived helper was missing | right | [§ 3](#3-what-a-live-helper-actually-sends), T8 |
| N6. *Removes a race* overstated it | right | [§ 4.2](#42-what-a-replay-reproduces-and-what-it-does-not): *narrows*, with the case that remains |
| Renewing on a command's end as well | right: 12 and 36.2 | [§ 4.4](#44-rejected-alternatives) |
| Two lists of what was not measured | right | merged into [§ 14](#14-what-was-validated-and-what-was-not) |
| Owner question 1 is settled by the ruling of 2026-12-29 | — | a stated default in [§ 6](#6-the-stats-plan) |

Round 2 (head `575dc718`). The review judged [§ 4.1](#41-the-chosen-shape) sound to build and asked
for [§ 11](#11-the-questions-that-are-the-product-owners) to be rewritten. Every finding was checked
and none was found wrong.

| Finding | Checked | What changed |
|---|---|---|
| B1. The reporter ends a silent session after 90 minutes, and that closes a waiting helper | right: three of the seven waits, at 2026-12-16 12:23, 12-18 15:56 and 12-23 15:56, each before the answer | [§ 11](#11-the-questions-that-are-the-product-owners) no longer says what a hold would cover; [§ 11.1](#111-notes-for-whoever-designs-the-answers) carries the fact |
| B2. The desk does not show the wait for most of it, the card's *finished* is right, and after approval the desk reads *working* | right: the requests were open 54, 108, 0, 41, 67, 0 and 13 minutes of waits of 603, 119, 196, 187, 67, 72 and 258; three desks went `unknown` to `idle` at the session end | [§ 2](#2-what-the-code-does-today-and-what-the-card-had-right)'s row, [§ 4.3](#43-the-window-and-what-it-stands-on), [§ 11](#11-the-questions-that-are-the-product-owners), [§ 14](#14-what-was-validated-and-what-was-not); *unseen* became *not drawn* |
| M1. The totals cover 21 helpers; the per-case hours were missing | right: 18.1 and 7.3, 10.2 and 0.1, 2.0 and 0.8, and two incidents | [§ 4.3](#43-the-window-and-what-it-stands-on), [§ 11](#11-the-questions-that-are-the-product-owners)'s table, the appendix's program |
| M2. The § 4.6 precedent speaks of quiescence and `inferred_silence`, not the ceiling | right (`FLEET-STATE.md:941-942`) | [§ 11.1](#111-notes-for-whoever-designs-the-answers) |
| M3. Nothing records the date a site took the fix | right: the Stats page is not on `main` yet | [§ 6](#6-the-stats-plan)'s sentence carries no date |
| M4. T3's planted defect shows only in a rebuild after the sweep closed the helper first | right | T3's two legs, T6 |
| M5. More passages become false; the § 6.7 rewording was wrong | right, each read | [§ 10](#10-amendments-to-the-ratified-documents), [§ 6](#6-the-stats-plan)'s sizing bullet, [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended) |
| M6. *The floor draws nothing new* was wrong: the lobby flags a long dispatch | right | [§ 7.1](#71-the-long-call-flag-after-the-fix); a rule exempting dispatches was written here and withdrawn in round 3 |
| M7. A returning helper can flicker | right: 8 of 21 | Question A's side effect |
| A repair at the edge of retention after a rebuild | right | [§ 6](#6-the-stats-plan), [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended) |

Round 3 (head `43a2ca7b`), limited to round 2's changes. Every finding was checked and none was found
wrong.

| Finding | Checked | What changed |
|---|---|---|
| B1. Exempting dispatches from the long-call flag removes a display the record says was asked for | right (`FLEET-STATE.md:8092`, `FLOOR.md:1097`) | the rule, its tests and its amendments are removed; [§ 7.1](#71-the-long-call-flag-after-the-fix) states what the fix does to the flag; Question C |
| 1. 527.6 hours is what is hidden today, not what the fix puts back | right | 489.0, printed by the appendix |
| 2. With the fix the desk reads *working* until the helper leaves the floor, then *unsure* | right: an open dispatch is an open call | [§ 11](#11-the-questions-that-are-the-product-owners)'s desk paragraph and Question B's example |
| 3. *Is not shown again until it stops* is false | right: the stop does not bring it back | [§ 6](#6-the-stats-plan)'s sentence, [§ 11](#11-the-questions-that-are-the-product-owners) |
| 4. *Two situations* against three rows | right | *an hour of silence, whatever the reason, or 15 minutes out of contact* |
| 5. A request does not say which helper waits | right (`fleet-reporter.js:3307-3317`) | [§ 11.1](#111-notes-for-whoever-designs-the-answers) |
| 6 to 9, on the withdrawn rule | fall away with it | — |

---

## Appendix A — the measurement

Six exports from the store, tab-separated with a header row. They read receipt times, call ids, tool
names, durations and close sources, and no content. The third scans `events` once; run it at low
priority. `:until` is the moment of the first export, so the six describe one instant.

```sql
-- d.tsv: every helper
SELECT 'D', seat_ref, call_id, IFNULL(parent_call_id,''), opened_received_at,
       IFNULL(closed_received_at,''), close_source
  FROM calls WHERE is_dispatch = 1 AND opened_received_at IS NOT NULL;
-- c.tsv: every command that names a helper
SELECT 'C', seat_ref, parent_call_id, opened_received_at, IFNULL(closed_received_at,''), close_source
  FROM calls WHERE parent_call_id IS NOT NULL AND opened_received_at IS NOT NULL;
-- a.tsv: every activity report
SELECT 'A', seat_ref, JSON_VALUE(data,'$.call_id'), received_at
  FROM events WHERE kind = 'subagent.activity';
-- q.tsv: every offline quiescence
SELECT 'Q', seat_ref, at FROM seat_state_transitions
 WHERE cause = 'offline_quiesce' AND at <= :until;
-- p.tsv: every request for a person
SELECT 'P', seat_ref, JSON_VALUE(data,'$.call_id'), received_at, JSON_VALUE(data,'$.notification_kind')
  FROM events WHERE kind = 'attention.request' AND received_at <= :until;
-- k.tsv: the pending-command query: every helper command closed by its own end and open over 10 minutes
SELECT 'K', seat_ref, parent_call_id, call_id, opened_received_at, closed_received_at, tool_name,
       IFNULL(duration_ms,''), close_source
  FROM calls
 WHERE parent_call_id IS NOT NULL AND opened_received_at IS NOT NULL AND closed_received_at IS NOT NULL
   AND close_source IN ('post_tool_use','post_tool_use_failure')
   AND TIMESTAMPDIFF(SECOND, opened_received_at, closed_received_at) > 600
   AND opened_received_at <= :until;
```

The sibling figure of [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended):

```sql
SELECT COUNT(*), SUM(TIMESTAMPDIFF(SECOND, opened_received_at, closed_received_at) > 900)
  FROM calls WHERE is_dispatch = 0 AND opened_received_at IS NOT NULL
   AND closed_received_at IS NOT NULL AND close_source NOT LIKE 'server_%';
```

The program, run in the directory holding the six files:

```python
import collections, datetime as dt
def ts(s): return dt.datetime.strptime(s, '%Y-%m-%d %H:%M:%S.%f').timestamp() if s else None
def rows(path):
    for line in open(path):
        f = line.rstrip('\n').split('\t')
        if f[1] != 'seat_ref': yield f
D, starts, acts = {}, collections.defaultdict(list), collections.defaultdict(list)
for f in rows('d.tsv'): D[(f[1], f[2])] = dict(parent=f[3], o=ts(f[4]), c=ts(f[5]), src=f[6])
ends = collections.defaultdict(list)
for f in rows('c.tsv'):
    starts[(f[1], f[2])].append(ts(f[3]))
    if f[4] and not f[5].startswith('server_'): ends[(f[1], f[2])].append(ts(f[4]))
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
Q, asks = collections.defaultdict(list), collections.defaultdict(list)
for f in rows('q.tsv'): Q[f[1]].append(ts(f[2]))
for f in rows('p.tsv'): asks[f[1]].append(ts(f[3]))
def asked(seat, t): return any(0 <= a - t <= 15 for a in asks[seat])
K = {(f[1], f[2], ts(f[4])): dict(c=ts(f[5]), tool=f[6], ran=int(f[7]) / 1000) for f in rows('k.tsv') if f[7]}
held = [k for k, v in K.items() if v['c'] - k[2] - v['ran'] > 600]
print('commands closed by their own end and open over 10 min: %d; open longer than they ran by over 10 min: %d, by over 60: %d, tools %s; of those, a permission request from the same agent inside 15 s of their start: %d' % (len(K), len(held), sum(K[k]['c'] - k[2] - K[k]['ran'] > 3600 for k in held), dict(collections.Counter(K[k]['tool'] for k in held)), sum(asked(k[0], k[2]) for k in held)))
print('offline_quiesce transitions %d on %d agents' % (sum(map(len, Q.values())), len(Q)))
def residual(use_ends, quiesce):
    n, h = collections.Counter(), collections.Counter()
    for k, d in wire.items():
        due, st = d['o'] + 3600, sorted(t for t in starts[k] if d['o'] <= t <= d['c'])
        qs = sorted(q for q in Q[k[0]] if d['o'] < q < d['c']) if quiesce else []
        for t in sorted(st + ([t for t in ends[k] if d['o'] <= t <= d['c']] if use_ends else [])):
            if (qs and qs[0] < min(t, due)) or t >= due: break
            due = max(due, t + 3600)
        if qs and qs[0] < min(due, d['c']): drop, why = qs[0], 'offline'
        elif due < d['c']: drop, why = due, 'ceiling'
        else: continue
        later, last = [t for t in st if t >= drop], max((t for t in st if t < drop), default=None)
        kk = K.get((k[0], k[1], last))
        unanswered = bool(kk and kk['c'] > drop)
        n[why] += 1; n[why + ', started a command after the drop'] += bool(later)
        n[why + ', worked on for over a minute after the drop'] += bool(later) and d['c'] - later[0] > 60
        n[why + ', its last command was unanswered at the drop'] += unanswered
        n[why + ', ... and a permission request came inside 15 s of that command'] += unanswered and asked(k[0], last)
        n[why + ', ended by a reporter restart'] += d['src'] == 'reap_reporter_restart'
        h[why + ': hours from the drop to its next command or its stop'] += ((later[0] if later else d['c']) - drop) / 3600
        h[why + ': hours at work after that, not shown'] += (d['c'] - later[0]) / 3600 if later else 0
        n['all: its later commands and its stop arrived inside one second'] += bool(later) and d['c'] - later[0] < 1
        if why == 'offline': n['offline, in the incident of ' + dt.datetime.fromtimestamp(drop).strftime('%m-%d %H:%M')] += 1
        else:
            part = 'ceiling, permission wait' if unanswered and asked(k[0], last) else 'ceiling, no permission request'
            h[part + ': hours from the drop to its next command or its stop'] += ((later[0] if later else d['c']) - drop) / 3600
            h[part + ': hours at work after that, not shown'] += (d['c'] - later[0]) / 3600 if later else 0
    return n, h
for name, e, q in (('renewed by command starts and ends, ceiling only', 1, 0), ('THE RECOMMENDED RULE, ceiling only', 0, 0), ('THE RECOMMENDED RULE, with offline quiescence', 0, 1)):
    n, h = residual(e, q)
    print(name + ': %d helpers dropped before their stop, %.1f helper-hours not shown' % (n['ceiling'] + n['offline'], sum(v for key, v in h.items() if not key.startswith('ceiling, '))))
    if q:
        today = run(0, 0, 0, 3600)[1]
        print('   helper-hours not shown today %.1f, left by the recommended rule %.1f, put back %.1f' % (today, sum(v for key, v in h.items() if not key.startswith('ceiling, ')), today - sum(v for key, v in h.items() if not key.startswith('ceiling, '))))
        for key in sorted(n): print('   %-78s %d' % (key, n[key]))
        for key in sorted(h): print('   %-78s %.1f' % (key, h[key]))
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
commands closed by their own end and open over 10 min: 27; open longer than they ran by over 10 min: 24, by over 60: 9, tools {'Bash': 24}; of those, a permission request from the same agent inside 15 s of their start: 18
offline_quiesce transitions 25 on 13 agents
renewed by command starts and ends, ceiling only: 12 helpers dropped before their stop, 36.2 helper-hours not shown
THE RECOMMENDED RULE, ceiling only: 12 helpers dropped before their stop, 36.2 helper-hours not shown
THE RECOMMENDED RULE, with offline quiescence: 21 helpers dropped before their stop, 38.6 helper-hours not shown
   helper-hours not shown today 527.6, left by the recommended rule 38.6, put back 489.0
   all: its later commands and its stop arrived inside one second                 8
   ceiling                                                                        10
   ceiling, ... and a permission request came inside 15 s of that command         7
   ceiling, ended by a reporter restart                                           0
   ceiling, its last command was unanswered at the drop                           9
   ceiling, started a command after the drop                                      8
   ceiling, worked on for over a minute after the drop                            3
   offline                                                                        11
   offline, ... and a permission request came inside 15 s of that command         0
   offline, ended by a reporter restart                                           2
   offline, in the incident of 12-24 01:14                                        2
   offline, in the incident of 12-28 23:15                                        9
   offline, its last command was unanswered at the drop                           5
   offline, started a command after the drop                                      10
   offline, worked on for over a minute after the drop                            3
   ceiling, no permission request: hours at work after that, not shown            0.1
   ceiling, no permission request: hours from the drop to its next command or its stop 10.2
   ceiling, permission wait: hours at work after that, not shown                  7.3
   ceiling, permission wait: hours from the drop to its next command or its stop  18.1
   ceiling: hours at work after that, not shown                                   7.4
   ceiling: hours from the drop to its next command or its stop                   28.3
   offline: hours at work after that, not shown                                   0.8
   offline: hours from the drop to its next command or its stop                   2.0
```

The lines marked *+15*, *+30* and *+90* keep the open at 60 minutes and renew by the figure shown.
The last block is the recommended rule with both of the server's early closes modelled; the lines
above it model the ceiling alone. The sibling query printed `581109` and `1251`.

**What a desk showed during a wait** ([§ 4.3](#43-the-window-and-what-it-stands-on)) was read for each
of the seven waits with these, where `:seat` is the agent and `:o` and `:c` are the receipt times of
the pending command's start and end:

```sql
SELECT opened_received_at, resolved_at, resolution FROM attention_requests
 WHERE seat_ref = :seat AND opened_received_at BETWEEN :o AND :o + INTERVAL 15 SECOND;
SELECT received_at, JSON_VALUE(data, '$.end_reason') FROM events
 WHERE seat_ref = :seat AND kind = 'session.end' AND received_at BETWEEN :o AND :c;
SELECT at, from_render_state, to_render_state, cause FROM seat_state_transitions
 WHERE seat_ref = :seat AND at BETWEEN :o AND :c ORDER BY at, id;
```
