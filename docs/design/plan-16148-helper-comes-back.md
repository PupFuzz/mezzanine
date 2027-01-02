# Plan — a helper the server took off the floor comes back at its next command (card#16148)

**Status:** built. Pull request 1, the floor, is `FLOOR.md` Appendix B row 97; pull request 2, the
server, is `FLEET-STATE.md` decision row 70 and AT-D2-37. It designs the answer the product owner gave on 2026-12-29 to
Question A of [`plan-16106-helper-ceiling.md`](plan-16106-helper-ceiling.md) § 11 (option
`come-back`, recorded on card#16106, comment 24562), and the answer of the same day to *which stool
does a returning helper take* (option `Old stool`, card#16148 comment 24621). Revised twice after
independent design reviews. The first judged the mechanism sound and found two cases the first
version had not enumerated. The second found that a return to a different stool cannot be drawn;
the operator's second answer removes that return. [§ 15](#15-what-the-reviews-changed) lists what
became of each finding.

The build of the floor corrected [§ 5](#5-the-floor), [§ 7](#7-tests-and-proof) and
[§ 11](#11-product-questions) where a design review of the merged text (card#16148 comment 24639) or
the build itself found them unclear or wrong; [§ 15](#15-what-the-reviews-changed) lists each.

**Scope:** one card, two pull requests: the floor first, then the server
([§ 12](#12-the-build)). One new table. No reporter change, no wire field, no `schema_version` move.

Citations are `path:line` at commit `b3e15b6f` (`origin/dev` when this was last revised, merged into
this branch, which changes no file outside `docs/`, so they hold at its head), with `server/` as the root for code
paths unless the path starts with another top-level folder. A line number is a pointer: the named
function, column or section is the claim.

Every figure about real helpers is a reading of one sample of the development sandbox's store, taken
on 2026-12-29, and [Appendix A](#appendix-a--the-measurement) holds the queries and the program that
print it. It moves with the next sample: re-run the appendix.

---

## Summary for the operator

- **The rule.** A helper that the server took off the floor on a guess is put back beside its desk
  the moment it starts another command. The two guesses are an hour of silence and its agent being
  out of contact for fifteen minutes. A helper that stopped, or that its own agent closed, never
  comes back.
- **A third guess stops taking helpers away.** When an agent's session has been silent for 90
  minutes its machine tells the server the session has probably ended. Today the server then closes
  the session's helpers for good, although the agent's own machine keeps them. With the rule above
  that would un-do a return. So that message now leaves helpers alone, and the hour of silence
  remains the one clock that takes a quiet helper away ([§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)).
- **It is the same helper.** It returns with the same creature, the same title and the same start
  time, and the lobby's *has had a helper out for …* counts from when it was first sent out.
- **The Stats figures count what the floor showed.** The time the helper was off the floor is not
  counted, and the time after it came back is. That needs a record of each absence, because the
  stored row of a helper that came back no longer says it was ever away. The record is one new small
  table.
- **How much it puts back is less than the card says.** Replayed over the 14.1 days measured, the
  rule brings 19 helpers back 20 times and shows 4.0 hours of helper time that is not shown today.
  The card's "about eight hours" counted everything from a helper's first command after it was
  dropped to its stop; for one helper most of that was a second long silence. 36.7 hours stay off
  the floor: a helper that says nothing is not drawn, which is the subject of the second question
  the product owner answered (card#16106, comment 24560), built separately.
- **The accepted side effect is common.** In 8 of the 20 returns the helper's stop arrived in the
  same second as the command that brought it back. The floor draws that as the elevator doors
  opening on the helper and closing again, or, where the helper is still walking out, as that walk
  simply going on.
- **One thing the floor cannot draw today.** In at least 5 of the 20 returns the helper came back
  while it would still be walking to the elevator. Today's floor would make that walker vanish, and
  then either a second one steps out of the elevator or the helper is simply on a stool again. The
  plan makes it turn round and walk back to the stool it left, as an agent's own character already
  does.
- **Its stool is kept while it walks out** (the operator's second answer). A helper that arrives
  meanwhile sits one stool along. Once the walk out has ended the stool is free, and a helper that
  returns after that comes in by the elevator to the lowest free stool. The floor's rule is stated
  once, as what changed for a helper between the start and the end of one screen update, and every
  case is listed against it ([§ 5](#5-the-floor)).
- **One corner is settled by a seat default and wants the operator's eye.** With all eight stools
  of a desk occupied or kept, a ninth helper that arrives takes a kept stool, as it would today. If
  the helper that stool was kept for then returns while it is still walking out, it is put on a
  free stool with no walk ([§ 11](#11-product-questions)).

---

## 1. The rule, in the product's terms

The server takes a helper off the floor in two ways without being told that the helper stopped:

- **an hour of silence**: the helper has started no command for 60 minutes;
- **out of contact**: the helper's agent has sent the server nothing for 15 minutes.

Both are guesses. **When a helper that was taken off the floor by either guess starts a command, it
is put back beside its agent's desk at that moment**, and it stays for as long as it keeps starting
commands, exactly as a helper that was never away. It leaves again when it stops, or after another
hour of silence, or when its agent is out of contact again; and it can come back again. The hour of silence
does not take it while its desk waits for a person, if it was launched, or started a command, since that desk's
last wait ended ([`plan-16149-keep-showing-wait.md`](plan-16149-keep-showing-wait.md) § 3.7); and one lost to a gap in
contact during such a wait is back with its agent, before any command (that plan's § 13, ruling 1).

A helper that left because it **stopped**, or because its agent closed it (the agent's turn or
session ended, or the agent's reporter restarted), does not come back. After each of those the
agent's machine no longer holds the helper, so nothing the helper sends later names it.

**One message from the agent's machine is a guess too, and it stops closing helpers.** A session
that has sent nothing for 90 minutes is reported as ended (*inferred silence*). The agent's machine
closes none of that session's helpers when it sends this, and goes on naming them in their later
commands. The server, today, closes them. Under this plan it leaves a helper open at that message,
exactly as the machine that sent it does, so there are two closes a return undoes and no third
kind of guess left on a helper's row. [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)
lists every close there is.

**Worked timeline 1: a wait for a person.**

| Time | What happens | The floor |
|---|---|---|
| 14:00 | a helper asks for permission to run a command | the helper is at its desk |
| 15:00 | an hour with no new command | the helper walks to the elevator and leaves |
| 15:30 | a person approves; the command runs for a minute | no helper |
| 15:31 | the helper starts its next command | **the helper steps out of the elevator and sits down again** |
| 18:00 | the helper stops | the helper leaves |

The Stats page counts this helper from 14:00 to 15:00 and from 15:31 to 18:00. The lobby's notice
of a helper that has been out a long time counts this one from 14:00, so at 15:31 it reads 1 h 31 min.

**Worked timeline 2: an agent out of contact.**

| Time | What happens | The floor |
|---|---|---|
| 09:00 | a helper is at work; its agent's machine loses its network | the helper is at its desk |
| 09:15 | fifteen minutes with nothing from the agent | the agent's desk reads *offline*; the helper leaves |
| 09:40 | the network returns; the agent's reporter delivers what it held | the helper comes back at the first of its held commands |
| 09:40 | the helper is still running | it stays, and leaves when it stops |

**Worked timeline 3: the accepted side effect.** As timeline 2, but the helper finished at 09:30,
during the gap. At 09:40 the reporter delivers the helper's last commands and its stop together. The
helper is put back by the first command and taken away by the stop within the same second: the
elevator doors open on it and close again. Nothing false is shown; the helper was working after the
server let it go.

## 2. What the code does today

| Fact | Where |
|---|---|
| A helper is a `calls` row with `is_dispatch = 1`; it is on the floor while `closed_at IS NULL` | `SeatFacts::openSubagents()`, `app/Fold/SeatFacts.php:448-462`; read into the seat's fingerprint at `:230-231` |
| Each command a helper starts renews the row's ceiling, `orphan_due_at`, to its receipt plus 60 minutes, if the row is open and the ceiling had not passed | `Projector::toolStart()`, `app/Fold/Projector.php:664-677` |
| The sweep closes a row whose ceiling has passed: `aborted` / `orphan_timeout` / `close_source: server_orphan` | `Sweep::orphanCloses()`, `app/Sweep/Sweep.php:289-333` |
| The sweep closes every open call of an agent that has been silent for 900 s: `aborted` / `seat_offline` / `close_source: server_offline` | `Sweep::quiesce()`, `app/Sweep/Sweep.php:461-544` |
| Both closes go through one write, which sets five columns and leaves the row's `applied_*` triple alone | `ServerClose::calls()`, `app/Fold/ServerClose.php:23-37` |
| A helper's real stop, arriving later, overwrites a server close, because no server close moved the triple | `Projector::toolEnd()`, `Projector.php:804-809`; `subagentStop()`, `:917-919` |
| **Nothing reopens a closed call.** A later command of the helper matches nothing (`whereNull('closed_at')`) | `Projector.php:674` |
| A session and a turn that the server closed on a guess do reopen at the next event | `Projector::ensureSession()`, `Projector.php:1331-1354`; `reopenServerClosedTurn()`, `:516-535` |
| The reporter keeps a helper bound to its dispatch call through any silence: no reporter timer closes a call, and its 90-minute silent-session close reaps none (it deletes the session and its turn from the index and leaves every call) | `fleet-reporter/fleet-reporter.js:5318-5339`; the binding is read at `:2996-3000` |
| The server closes every open call of a session at its `session.end`, whatever the `end_reason`, as `aborted` / `session_close` / `close_source: server_session_close`. That includes the 90-minute `inferred_silence` end, after which the reporter still holds the calls | `Projector::sessionEnd()`, `Projector.php:289-298`; the one builder of `session.end`, `fleet-reporter.js:2716-2726` |
| So after either server close, each later command of the helper still names the closed row in `parent_call_id` | the same lines; measured, [Appendix A](#appendix-a--the-measurement): 19 of 22 dropped helpers started a command afterwards |
| The Stats count a helper from its open to the earliest of its close, its ceiling, and its agent's first `offline_quiesce` transition after the open: one stretch | `Collector::helpers()`, `app/Stats/Collector.php:275-312` |
| A rebuild deletes the agent's `calls` and replays its events; it replays no server close, and keeps `seat_state_transitions` and `intern_species` | `RebuildCommand::reset()`, `app/Console/Commands/RebuildCommand.php:226-241`; `FLEET-STATE.md` § 6.6 |
| The floor keys a helper's walker by its `call_id` and holds one walk for it; its code and `FLOOR.md` both say a `call_id` that left never returns | `public/js/floor/in-flight.js:274-276`, `public/js/floor/walks.js:830`; `FLOOR.md:4644-4646`, `:4654-4656` |

**What the measurement adds** (22 helpers that the rule of card#16106 drops before their stop, in
14.1 days; the appendix prints each one's timeline):

| | |
|---|---|
| Drops at the ceiling / at an offline quiescence | 12 / 11 |
| Helpers that start a command after a drop | 19 |
| Returns (one helper returns twice) | 20 |
| Returns followed by the stop inside one second | 8 |
| Returns inside 15 s of the drop / inside 60 s | 5 / 6 |
| Of those 6, followed by the stop inside one second | 3: two at 4.83 s after the drop, one at 41 s |
| Hours off the floor from a drop to the return | 33.4 |
| Hours off the floor from a last drop to the stop, with no return | 3.3 |
| **Hours on the floor again after a return, which today are not shown** | **4.0** |

The 5 returns inside 15 seconds are all at an offline quiescence, in two incidents: the agent was
back within seconds of the server closing its helpers.

## 3. The mechanism

### 3.1 What "reopen" means for the stored row

**The fold undoes the server's close, exactly, and gives the row a new ceiling.** The five columns
`ServerClose::calls()` wrote go back to what an open row holds, and `orphan_due_at` becomes the
command's receipt plus 60 minutes:

| Column | After the server's close | After the reopen |
|---|---|---|
| `closed_at`, `closed_received_at` | the sweep's instant | `NULL` |
| `outcome`, `abort_reason` | `aborted`, `orphan_timeout` or `seat_offline` | `NULL` |
| `close_source` | `server_orphan` or `server_offline` | `post_tool_use`, the column's default, which is what an open row holds (`Projector.php:683`) |
| `orphan_due_at` | the ceiling it was closed at, or one still to come | `received_at` of the command + `ORPHAN_DISPATCH_MS` |

Everything else on the row stands: `call_id`, `opened_at`, `opened_received_at`, `title`,
`subagent_type`, `session_ref`, the `applied_*` triple, the `activity_*` group. So it is the same
helper: `SeatFacts::openSubagents()` lists it again under the same `call_id`, with the species its
`intern_species` row still holds, and `longest_open_call` reads its age from its first open.

The write lives beside its inverse, as `ServerClose::reopen()`, so the list of columns a server
close writes has one home. `ServerClose` also gains the one statement of which closes are guesses:

```php
/** The closes the server makes with nothing from the seat behind them. A command of the helper's undoes one. */
public const GUESSES = ['server_orphan', 'server_offline'];
```

`server_session_close` is not a member and must not become one: a session the agent really ended
writes the same value as one the reporter guessed had ended, and a helper of a session that really
ended must stay gone. The guessed end is handled where it is told apart, at the `session.end`
itself ([§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)).

**Why undo it and not mark it.** A row that kept a trace of the server's close (a flag, a count)
would differ from the row a rebuild produces, which never saw the close
([§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not)). The trace that the Stats need lives
in a table of its own ([§ 3.3](#33-the-record-of-an-absence)).

### 3.2 The trigger, and each condition

In `Projector::toolStart()`, for an event whose `parent_call_id` conforms, in place of today's
renewal (`Projector.php:670-677`):

```
parent = the row (seat_ref, parent_call_id)                        -- one read by the unique key uq_call
if parent does not exist: nothing

if parent.closed_at IS NULL:
    UPDATE it: orphan_due_at = :received_at + 60 min               -- the renewal, as today
else if parent.close_source IN ServerClose::GUESSES:
    left = parent.close_source == 'server_offline' ? parent.closed_received_at : parent.orphan_due_at
    INSERT helper_returns (seat_ref, call_id, left_at, returned_at) VALUES (…, left, :now)
    ServerClose::reopen(parent, :received_at + 60 min)
```

The row is read first, where today's renewal is a blind `UPDATE`. An `UPDATE` that reports no row
changed cannot say why: every event of one batch carries the same `received_at`
(`app/Ingest/BatchWriter.php:155-167`), so the second command of a helper in a batch sets the value
the first already set and changes nothing.

`:now` is the fold's own clock at the reopen (`Clock::sql(now())`, the stamp a transition row gets
at `app/Fold/StateRecompute.php:251`), and not the command's receipt. It is the instant the floor
gets the helper back, which is what the record is for. With the fold current the two are the same
to within a second. With the fold behind they are not, and the receipt would be the wrong one
([§ 4](#4-the-stats-figures)). The new ceiling is still the command's receipt plus 60 minutes,
because a replay must reach the same ceiling ([§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not)).

Each condition, and the ordinary route to the state it is there for:

| Condition | The state | How it is reached | What happens without it |
|---|---|---|---|
| the row is open, for the renewal | the helper's row is closed | a helper stops and a command of its is folded after the stop (two hooks writing at once); or the server closed it | a closed row's ceiling moves while it is off the floor |
| `close_source IN GUESSES` | the row was closed by something the agent's machine observed | the same stop-then-command order; a helper reaped at its agent's turn or session end whose earlier command arrives late | a stopped helper is put back on the floor by a late command and stays for an hour |
| `left` chosen by `close_source` | the two server closes drop the helper at different instants | an hour of silence: the floor dropped it at its ceiling. Out of contact: at the sweep's close, which is before the ceiling | for a helper closed at a quiescence the absence would start at its ceiling, up to 45 minutes late, or not be recorded at all when the helper returns before that ceiling; the Stats would count time the floor did not show |

**No condition compares an instant with `left`.** The first version of this plan skipped the
record when the command was received before the helper was dropped and folded after, so that no
absence would end before it starts. With `returned_at` taken from the fold's clock that order
cannot arise from a late fold: the reopen runs after the sweep's close was committed (both hold the
agent's lock), and `left` is that close's instant or a ceiling that had passed before it. One route
to a `left` in the future remains, [§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not)
item 5, and what the Stats do with such a record is stated where it is read: an absence is
subtracted as an interval, and one that ends before it starts is empty
([§ 4](#4-the-stats-figures)).

**The condition card#16106 put on the renewal, `orphan_due_at > :received_at`, is deleted.** It
existed so that a rebuild, which finds the row open where the sweep had closed it, would not run the
ceiling on (`plan-16106-helper-ceiling.md` § 4.2). Under this rule the live row is renewed as well,
after its reopen, so the two paths reach the same ceiling without it
([§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not) states the claim and its exceptions;
it holds only with [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)'s
change to the session's end). An open row whose ceiling passed seconds ago (the sweep runs every
15 s) is now simply renewed: the floor never dropped it, and nothing is recorded.

**What the reopen does not ask.**

- *Whether the command is newer than the close.* A session's reopen asks that
  (`Projector.php:1333`), because a session's close is stamped on the agent's clock. A call's server
  close is stamped on the server's (`Sweep.php:503-505`), and the only "older" command that can
  arrive after it is one the agent's reporter held during a gap, which is the out-of-contact case
  this card exists for.
- *Whether the row is a dispatch.* The reporter names dispatch calls only
  (`fleet-reporter.js:2998`). `plan-16106-helper-ceiling.md` § 4.1 removed the same condition from
  the renewal for the same reason.
- *Whether the row's own `tool.start` arrives late.* That is `late_open`, a different event (the
  call's own open, not a command naming it), and it still reopens nothing (`Projector.php:694-704`).

**One trigger.** A command's start, the same event that renews. A command's end, a
`subagent.activity` report and a heartbeat reopen nothing
([§ 3.6](#36-rejected-alternatives)).

**What follows with no code.** The fold samples the seat's fingerprint before it applies an event
(`RebuildCommand.php:141` states the rule for all four call sites), so the reopen moves `subagents`,
`subagents_open`, `open_calls` and usually `render_state`, the version is bumped and one delta is
sent (`StateRecompute::settle()`, `app/Fold/StateRecompute.php:228-284`). The seat reads *working*
because it has an open call. No counter is added: `helper_returns` is the count, and a counter would
be a second home for it.

### 3.3 The record of an absence

```sql
CREATE TABLE helper_returns (
  seat_ref     INT UNSIGNED NOT NULL,
  call_id      CHAR(26) CHARACTER SET ascii NOT NULL,  -- the helper's dispatch call, as the wire names it
  left_at      DATETIME(3) NOT NULL,   -- server clock: when the floor dropped the helper
  returned_at  DATETIME(3) NOT NULL,   -- server clock: when the fold put it back
  PRIMARY KEY (seat_ref, call_id, returned_at),
  KEY ix_returned (returned_at)
);
```

One row for each time a helper comes back. It is **a record of what the floor showed, not a
projection**: the fold writes it when it reopens a row and reads it never; the Stats job is its one
reader ([§ 4](#4-the-stats-figures)). It is keyed by the wire's `call_id`, not by `calls.id`,
because a rebuild gives every call a new `id` (`intern_species` is keyed the same way for the same
reason).

- **`mezzanine:rebuild` does not delete it**, as it does not delete `seat_state_transitions`, the
  other record of what the floor showed. `reset()` gains a line of comment saying so.
- **The purge** takes a row 14 days after `returned_at`, as a `Purge::PLAN` row placed after
  `seat_state_transitions`, in `EVENT_DERIVED` so that it is held behind the Stats position with the
  rest (`app/Sweep/Purge.php:87-89`, `:119-144`), deleted in the order `returned_at, seat_ref,
  call_id`.
- **Size.** 20 rows in 14.1 days on the sample.

### 3.4 The helper's activity on its return

A helper that has no command open and starts none for 60 s is reported `idle`
(`fleet-reporter.js:5350-5365`), and when it resumes the reporter sends `working` immediately
before the command's `tool.start` (`:3006-3010`). `Projector::subagentActivity()` drops a report
that names a closed row (`Projector.php:957`). So for a helper that went `idle`, was dropped at its
ceiling and then resumes, the `working` report is dropped, the next event reopens the row, and the
helper is drawn idle while it works, until its next pause. The reporter believes the server holds
`working` and does not send it again.

**The change:** `subagentActivity()` drops a report for a row the agent's machine closed, and
applies one to a row the server closed on a guess (`close_source IN ServerClose::GUESSES`). It still
writes its one group on one row, opens nothing, and nothing reads the group of a closed row. A
rebuild, which finds the row open, applies the same report, so the two paths hold the same
`activity_*` columns.

*Route:* a helper thinking, or waiting on something it started in the background, for over an hour.
One of the 12 ceiling drops in the sample is that shape (silent for 89 minutes with no command
open). A helper waiting for permission is not affected: its command is open, so it was never
reported `idle`.

### 3.5 What a rebuild reproduces, and where it does not

`FLEET-STATE.md` § 6.6 requires a rebuilt agent to equal the incrementally folded one.

**The claim, and what it rests on.** For a helper that came back, the live fold and a replay leave
the same `calls` row: open or closed by the same wire close, the same `opened_*`, the same
`activity_*` ([§ 3.4](#34-the-helpers-activity-on-its-return)), and `orphan_due_at` equal to the
last command's receipt plus 60 minutes. Live, the row is closed by the sweep, reopened by the
helper's next command and renewed by the ones after it. Replayed, it is never closed and is renewed
by each command. The claim needs every event to do the same thing to an open row (the replay's) as
to a row the server closed on a guess and a command then reopened (live's).
[§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it) goes through every event
that can close a helper's row and shows it for each. The first version of this plan made the claim
without that list, and it was false: a `session.end` with `end_reason: inferred_silence` closed the
replay's open row for good and left the live row, already closed by the sweep, to be reopened. That
event now leaves a helper's row alone on both paths.

The exception `plan-16106-helper-ceiling.md` § 4.2 had to state, a rebuilt ceiling later than the
live one after a quiescence, no longer exists.

**Where a replay does not reproduce what live did, exactly:**

1. **`helper_returns` is not replayed. It is kept.** A replay never sees a server close, so it
   writes no row; the rows written live stay, and the Stats read the same absences before and after
   a rebuild. The fold reads nothing from the table, so § 6.6's rule (the fold reads only `events`
   and inputs a rebuild does not destroy) is untouched.
2. **A helper the server closed that has not come back** is open after a rebuild until the next
   sweep pass closes it again, and one closed at a quiescence whose ceiling is still to come is
   drawn again until that ceiling. This is today's behaviour (`FLEET-STATE.md` § 6.6,
   `:3237-3242`) and is not changed.
3. **Events folded before this build.** A helper that was dropped and worked on unseen before the
   deploy has a continuous row after a rebuild and no record of its absence, so a Stats repair of
   that stretch after a rebuild counts time the floor did not show. It takes two deliberate
   commands and is bounded by the 14 days events are kept.
   `plan-16106-helper-ceiling.md` § 6 states the same cost for any change to the fold. The same
   holds for a helper that an `inferred_silence` end closed before the deploy: live it stays
   closed `server_session_close`, and a replay now leaves it open until its own close or the next
   sweep.
4. **A helper whose own close was lost on the way to the server.** Where the server closed the row
   on a guess and the seat's `tool.end` and `subagent.stop` for it never arrived (the reporter's
   spool overflowed), the live row keeps the guess. A replay that then meets the session's real
   `session.end` closes its open row `server_session_close`, with that event's times. Both rows are
   closed and neither helper returns; the five close columns differ, and `late_completed` is set on
   the live row alone where the helper's real close then arrives as a late completion. With the
   fold current, the Stats read the same instant from both: the earliest of the
   ceiling, the close and the kept `offline_quiesce` transition is the ceiling or the transition
   either way. This is today's behaviour and is not changed.
5. **A row whose own `tool.start` arrives after the server closed it** (the spawn came first, and
   a batch boundary and an outage fell between the two). Live it is `late_open` and rewrites the
   row's open fields, the `opened_*` pair among them; a replay finds the row open and counts
   `duplicate_open`, writing nothing. Today's behaviour, not changed, and not examined further
   here. One of the fields it rewrites is `orphan_due_at`, from which a later return of a helper
   closed at its ceiling reads `left`; that record would then start late, and where the rewritten
   ceiling is still to come it would start after it ends, which the Stats read as no absence.
6. **Counters and predicates**, as for every rebuild (§ 6.6).

### 3.6 Rejected alternatives

**Leave the row closed and open a second row for the returning helper.** `uq_call` is
`(seat_ref, call_id)`, and the `call_id` is the helper's identity everywhere: the species row, the
floor's walker key, the commands' `parent_call_id`. A second row needs a second id, which the
reporter does not send, and the floor would draw a different helper.

**Record the absence on the `calls` row** (a `returned_received_at` column and a running total of
time away). The Stats sum by five-minute bucket, so they need each absence's two instants, and a
helper can be away more than once (one in the sample was). It would also make the live row differ
from the rebuilt one.

**Record it as a `seat_state_transitions` row** with a new cause. That table answers *why did this
desk change state*, a row there must carry a `state_version` bumped for it
(`StateRecompute.php:96-117`), and the Stats would read the helper's `call_id` and the instant it
left out of a JSON member. A typed table read by its key is less.

**Let the fold work the absence out from receipt times alone**, with no stored close: a command
received after the row's ceiling means an absence from the ceiling to the command. It reproduces on
a rebuild with nothing kept. It cannot see a quiescence, which is 11 of the 23 drops, so the table
would still have to be kept through a rebuild for those; and it records an absence the floor never
showed whenever a command arrives in the seconds between a ceiling and the sweep pass.

**Count the absence as time on the floor.** The operator ruled that a Stats figure means what the
dashboard showed (2026-12-29, `plan-16028-stats.md` § 16). A first fill on an upgraded site reads 14
days of rows, so this is not a corner: on the sample it would add 33.4 hours that nobody saw.

**Reopen on a command's end as well.** For a helper that waited for permission, the awaited command
ends before the next one starts, so the helper would return a little sooner. Measured over the seven
permission waits, each such command ran for under two minutes once allowed
(`plan-16106-helper-ceiling.md` § 4.3). A `tool.end` does not carry `parent_call_id`, so the fold
would read the command's row to find its helper, and an `aborted` end would need excluding as the
turn's reopen excludes it (`Projector.php:155-158`). The operator's rule names the helper's next
command.

**Reopen on a `subagent.activity` `working` report.** It is sent immediately before the command
that brings the helper back, by the same hook, so it would move the return by nothing and add a
second trigger.

**Ask for an event newer than the close**, as the session's reopen does. See
[§ 3.2](#32-the-trigger-and-each-condition): there is no agent-clock stamp on a call's server close
to compare with, and the case it would refuse is the one the card asks for.

### 3.7 Every close of a helper's call, and what a return does after it

**The change.** `Projector::sessionEnd()` closes the session's open calls
(`Projector.php:289-298`). For a `session.end` whose `end_reason` is `inferred_silence`, the test
`isReporterInference()` already makes for the attention request (`:183-190`, used at `:347`), **it
leaves the session's open dispatch calls open**. Everything else it does stands: the session is
ended, its turn is closed, its ordinary calls are closed `server_session_close`, and
`session_close_orphans` and `last_turn_aborted_count` count the calls it did close.

*Why this and not a third member of `GUESSES`.* The store has one value, `server_session_close`,
for every session close, so a reopen that accepted it would also bring back the helper of a session
a person logged out of. The fact that tells the two apart is on the event, so the event is where
the rule is applied.

*Why it is sound.* (1) It is what the sender does: the flusher's silent close reaps no call and
keeps naming each dispatch in its helper's later commands (`fleet-reporter.js:5318-5339`,
`:2996-3000`). (2) An open dispatch whose session has ended is a state the fold already holds and
renders: a helper carried across a `/clear` stays open under the ended session's `session_ref`
(`Projector.php:280-294`), and `SeatFacts::for()` counts open calls by seat, not by open session
(`app/Fold/SeatFacts.php:88-89`), so the agent reads *working*. (3) The helper is still bounded:
its row has a ceiling from its open (`Projector.php:660-662`, `:847`), 60 minutes after its last
command, and the sweep closes it then as `server_orphan`, which a return undoes. (4) The helper's
next command undoes the rest of the silent end without help: it reopens the session
(`ensureSession()`, `:1327-1354`) and the turn (`reopenServerClosedTurn()`, `:516-535`).

*What it costs.* In ordinary live use nothing changes: a session silent for 90 minutes holds
helpers silent for at least 90 (every hook of the session, a helper's included, refreshes the
session's last activity, `fleet-reporter.js:2980`), and the sweep closed them at 60. The change
shows only where the server meets the silent end with a helper open: a backlog (route A below), a
rebuild (route B), or a sweep that was not running. In the first, a helper that had in fact died
stays on the floor until its ceiling, up to an hour, where today the silent end removes it at once;
that is the cost [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended) already
accepts for a dead helper brought back by held commands.

**The two routes the first version missed**, each read against `fleet-reporter.js` and
`Projector::sessionEnd()` and neither run:

- **Route A, a backlog un-does a return.** An agent's network drops while a helper works. At 15
  minutes the sweep closes the helper `server_offline` and ends the session. The helper then falls
  quiet (or the machine sleeps), and 90 minutes after the session's last hook the flusher appends
  `session.end(inferred_silence)` to its spool. The network returns and the backlog is folded in
  order: the helper's first held command reopens the session and, under this plan, the helper; the
  `session.end` then finds the helper open and, today, closes it `server_session_close`. The helper
  wakes and starts commands that name the row, and none reopens it. With the change the
  `session.end` leaves the row open and each later command renews it.
- **Route B, a rebuild removes a working helper.** A helper is silent for 95 minutes with nothing
  wrong anywhere. Live, the sweep closes it at 60, the silent end at 90 finds it closed, and its
  command at 95 reopens it. A rebuild replays the same events over a row no sweep closed: the
  silent end finds it open and, today, closes it, and the command at 95 reopens nothing. The
  rebuilt agent has lost a helper that is at work. With the change both paths leave the row open.

**The population.** Every statement in `server/app` that writes a close on a `calls` row, from
`grep -rnI "ServerClose::\|'closed_at' =>" server/app --include=*.php` with each hit read
(`RebuildCommand::reset()` and the purge delete rows; they close none):

| # | Writer | What it writes |
|---|---|---|
| W1 | `Sweep::orphanCloses()`, `Sweep.php:318` | `server_orphan`, by `ServerClose::calls()` |
| W2 | `Sweep::quiesce()`, `Sweep.php:505` | `server_offline`, by `ServerClose::calls()` |
| W3 | `Projector::sessionEnd()`, `Projector.php:296` | `server_session_close`, by `ServerClose::calls()` |
| W4 | `Projector::toolEnd()`: an open row `:765`, a row created closed `:748`, a late completion `:798`, a newer close over a closed row `:807` | the event's own `close_source`, one of the wire's six (`app/Ingest/KindRegistry.php:229-236`) |
| W5 | `Projector::subagentStop()`: a row created closed `:899`, an open row or a newer close `:918` | the same six |

Every cause of one, on the reporter's side or in its absence. *Holds the call* is whether the
reporter's index still has the dispatch afterwards, which decides whether any later command can
name the row (`fleet-reporter.js:2998`). *Agree* is whether the live fold and a replay leave the
same row.

| # | What happens on the agent's machine | What reaches the server | Writer and value | A guess? | Holds the call | What a later command of the helper does | Agree |
|---|---|---|---|---|---|---|---|
| C1 | the helper starts no command for 60 minutes | nothing | W1, `server_orphan` | yes | yes | reopens the row, records the absence from the ceiling | yes: the replay never closed it, and both renew to the same ceiling |
| C2 | nothing from the agent is received for 900 s | nothing | W2, `server_offline` | yes | yes | reopens the row, records the absence from the sweep's close | yes, as C1 |
| C3 | the flusher finds a session silent for 90 minutes, with no attention request open (`:5323-5337`) | `session.end`, `inferred_silence`, no reap before it | **today** W3, `server_session_close`; **after the change** nothing on a dispatch row | yes | yes | today: nothing, the helper works unseen (routes A and B). After the change the row is open, or closed by C1 or C2, and the command renews or reopens it | today no (route B). After the change yes: the event writes nothing on the row on either path |
| C4 | a seventeenth session evicts the least recently active one (`:3500`, `:5130`) | the reap pair of C8 for each of its calls, then `session.end`, `inferred_silence` | W4 and W5 by the pair; W3 writes nothing on a dispatch row after the change | no: the reporter gave the call up | no | nothing names the row | yes. If the pair is lost, the row is open on both paths until C1 |
| C5 | the harness reports the session ended (`SessionEnd`: `clear`, `logout`, `prompt_input_exit`, `resume`, `other`) | the reap pair of C8 for each call not carried, then `session.end` naming the carried ones | W4 and W5 by the pair; W3, `server_session_close`, for a call still open and not carried | no | no for a reaped call. A dispatch carried across a `/clear` is held, and is not closed | nothing names a reaped row. A carried helper's commands renew its open row | yes; [§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not) item 4 where the pair was lost |
| C6 | the dispatch tool returns: the helper finished in the foreground, failed, or was interrupted (`PostToolUse`, `PostToolUseFailure`, `:3049-3147`) | `tool.end` and `subagent.stop`, `post_tool_use` or `post_tool_use_failure` | W4, W5 | no | no | nothing names the row | yes |
| C7 | the helper stops (`SubagentStop`, `:3217-3233`) | `tool.end` and `subagent.stop`, `subagent_stop_hook` | W4, W5 | no | no. A message that revives the helper opens a new call with a new `call_id` (`:2833-2856`) | nothing names the row | yes |
| C8 | the agent's turn ends, or an outer helper stops, with the dispatch not among the running background tasks (`:2959-2975`, `:3199`); or C4's and C5's session boundary (`:2686-2710`) | `tool.end` and `subagent.stop`, `aborted`, `reap_turn_boundary` or `reap_session_boundary` | W4, W5 | no | no. A real close inside 15 minutes overrides it as a late completion and reopens nothing | nothing names the row | yes |
| C9 | the reporter's flusher starts and finds calls older than itself (`:5076`) | `tool.end` and `subagent.stop`, `aborted`, `reap_reporter_restart` | W4, W5 | it is the reporter's guess, and the helper may be alive (two in the sample ended this way) | no | nothing names the row: the helper's later hooks count `agent_bind_unresolved` | yes |
| C10 | the reporter's index of open calls overflows at 64 and drops its oldest (`:2024`) | nothing | none then; C1 at the ceiling | — | no | nothing names the row | yes |

**What the table shows.**

- **The server reopens exactly where the reporter still holds the call.** C1, C2 and C3 are the
  three closes after which a helper's commands still name the row. Two are undone by the reopen;
  the third no longer closes a helper. After every other cause the reporter has dropped the call,
  so no command names the row and the question of reopening does not arise. C9 is the one case
  where a helper may be alive and is not brought back, and it cannot be by this trigger: its
  commands carry no `parent_call_id`. [§ 13](#13-conditions-that-cross-a-boundary) states that
  boundary.
- **Note, 2026-12-30 (card#16156).** From reporter `0.11.6` a starting flusher closes only the calls opened before the machine's last start
  ([`plan-16156-binding-survives-restart.md`](plan-16156-binding-survives-restart.md)). C9's calls are then dead, and a helper alive across a
  reporter restart keeps its row. C9 as written holds for a seat before that version.
- **A seat's close over a guess makes the row the seat's.** W4 and W5 overwrite a row W1 or W2
  closed, because no server close moved the row's `applied_*` triple (`Projector.php:804-809`,
  `:917-919`). The row then carries a wire `close_source` and no command reopens it.
- **One command can still follow a seat's close:** a hook of the helper that read the index before
  the close and wrote its event after. It names the row, arrives after the close on both paths, and
  finds a `close_source` outside `GUESSES`. S3 is that order.
- **`turn.end`, `session.start`, a heartbeat, an attention event and a compaction event close no
  call** (`Projector::turnEnd()`, `:537-624`, writes `sessions` only).

## 4. The Stats figures

**The rule.** A helper is counted while the floor had it: from its open to when it last left, less
each absence.

`Collector::helpers()` (`Collector.php:275-312`) changes in two places, and nowhere else in the
collector:

1. **Absences are subtracted.** For the calls it selected, it reads their `helper_returns` rows
   (`returned_at` after the oldest selected open, `left_at` before the stretch's end, grouped by
   `seat_ref` and `call_id`) and returns, for each helper, its one span `[opened, left]` less each
   absence `[left_at, returned_at]`, as the stretches that remain: `[opened, left₁]`,
   `[returned₁, left₂]`, …, `[returnedₙ, left]`. An absence is an interval, and one whose
   `returned_at` is not after its `left_at` is empty: it removes nothing and the stretches on
   either side of it join. That is the subtraction's own arithmetic, with no test for the case;
   [§ 3.2](#32-the-trigger-and-each-condition) names the one route to such a record.
2. **The third bound is asked from the helper's last return.** Today `left` is the earliest of the
   ceiling, the close, and the agent's first `offline_quiesce` transition at or after the **open**
   (`:299`). It becomes the first such transition at or after the helper's **latest `returned_at`**,
   or the open when it never returned. Without this a helper that came back after a quiescence would
   be cut at that quiescence for the rest of its life and counted for nothing after its return.
   The quiescence that dropped the helper is never the one this finds: its transition row is
   written inside the sweep's pass, and `returned_at` is the fold's clock at a reopen that ran
   after that pass committed. The second version of this plan stamped `returned_at` with the
   command's receipt, and the bound then caught the dropping quiescence itself whenever the
   command had been received before it and folded after
   ([§ 15](#15-what-the-reviews-changed), round 2, finding 3).

The select of `calls` (`:281-285`) stands: a helper's last ceiling and last close are at or after
every earlier one, so it still finds every helper that overlaps the stretch.

**Why every path still agrees** (`plan-16028-stats.md` § 5.2's four bullets):

- *A scheduled run, a repair and a first fill.* A bucket collected while the helper was away saw a
  closed row, and counted it to the earlier of its ceiling and its close. That instant is `left_at`
  ([§ 3.2](#32-the-trigger-and-each-condition) chooses it by the same two cases). A later repair
  reads the reopened row and subtracts `[left_at, returned_at]`: the same figure.
- *The return itself is never behind the collected position.* `returned_at` is the clock at the
  reopen, and a run collects up to `now − 60 s`.
- *A rebuild, then a repair.* The row is reproduced and the absences are kept
  ([§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not)).
- *A helper whose stop arrives after a server close, with no command between* (it finished during
  the gap and had started nothing more) is not reopened, and is bounded as today.

**A fold that has fallen behind** is covered by the same proof, which is why `returned_at` is the
fold's clock. The sweep, which is running, drops a helper at its ceiling or at a quiescence; the
helper's commands are received and wait; when the fold resumes, the first of them reopens the row
and the record ends at that instant, which is when the floor showed the helper again. Its ceiling is the command's receipt
plus 60 minutes, so a command older than that brings the helper back only until the next sweep, and the next such command
brings it back again, with a record each time, even where the helper has finished and its stop is still unread
([`plan-16149-keep-showing-wait.md` § 17](plan-16149-keep-showing-wait.md#17-what-the-floor-shows-for-helpers-while-the-server-is-behind-and-after-it-catches-up)). A scheduled
run that collected the minutes between saw a closed row and counted the helper to `left_at`; a
repair afterwards subtracts `[left_at, returned_at]` and counts the same. What a stalled fold still
costs is the drop itself: the helper's renewals were not applied, so the floor let go of a helper
that was at work, and the Stats count what the floor showed. `plan-16028-stats.md` § 13 lists a
stalled fold among the costs it states and does not defend, and the fleet banner announces it from
300 s.

**The purge's hold** (`Collector::LOOKBACK_MS`, `plan-16028-stats.md` § 5.3). The value stays. What
a run reads from before its stretch is still the `offline_quiesce` transition that ended a helper
whose ceiling is still to come, and that helper has not returned (if it had, the transition is
before its latest return and is not asked for), so its ceiling is still at most 45 minutes after the
transition. A `helper_returns` row whose absence overlaps a stretch has `returned_at` inside or
after it, and is held with the other event-derived tables.

**History already collected stays as recorded**, under the same ruling as for card#16106. The Stats
page and both changes reach an installer in one release
(`git ls-tree -r origin/main --name-only | grep -c stats.blade.php` prints 0), so the sentence the
page already carries for older figures covers this change as well.

**The standing line** (`resources/views/stats.blade.php:52`, and `plan-16028-stats.md` § 10.2).
*A helper that says nothing for an hour, or whose agent is cut off for 15 minutes, is not shown
again.* becomes *A helper that says nothing for an hour, or whose agent is cut off for 15 minutes,
leaves the floor until its next command.* The other three sentences stand.

**`helpers_started` does not move.** It counts `subagent.spawn` events (`Collector.php:55`), and a
return sends none: it is the same helper.

## 5. The floor

**What cannot happen today and will.** The floor holds one walk for each helper, keyed by its
`call_id` (`public/js/floor/in-flight.js:369-390`), and assumes a `call_id` that left the array
never enters it again. A helper that returns breaks that assumption, and a helper that returns
*and stops again* before its walk out has finished breaks it twice. In the sample at least 5 of the
20 returns fall inside a walk out, and two of those 5 are followed by the helper's stop 0.13 s
later ([Appendix A](#appendix-a--the-measurement)).

*At least*, because the 5 are the returns inside 15 seconds of the drop and 15 seconds is a round
figure, not the walk's length. A walk out is a laptop fade, a walk to the call plate, a wait of up
to 30 seconds for the elevator (`FLOOR.md` § 6.2, row A10) and the doors, so it can outlast 15
seconds; a sixth return came 41 seconds after its drop, with its stop in the same instant, and is
inside the walk out wherever the wait ran long. How long a walk out takes was not measured.

### 5.1 The rule: a kept stool, and one drawing for a helper's net change in a render

**The operator's answer** to *which stool does a returning helper take* (2026-12-29, option `Old
stool`, card#16148 comment 24621): *"While a helper's walk out is still on screen its stool is kept
for it; if it returns in that time it turns round and walks back to that same stool. Once it has
left the floor, a return is an ordinary arrival by the elevator to the lowest free stool."* The
second version of this plan gave a returning helper the lowest free stool at once, which is often
another stool, and the floor cannot draw a walk from one stool to another
([§ 15](#15-what-the-reviews-changed), round 2). That return no longer exists in this design.

**The kept stool.** Today a stool is free the moment its helper leaves the array
(`public/js/desk/intern-slots.js:49-59`). Under this plan:

- **K1. A stool is kept for the helper that left it for as long as that helper's walk out is on
  screen.** The walk out is the one the holder has for the helper's key
  (`public/js/floor/in-flight.js:1135-1139`); its effect carries the `call_id` and the `slot` it
  left (`shape()`, `public/js/floor/walks.js:561-581`). The stool stops being kept when that walk is
  no longer held: it ended in the cab, or a clause of the holder cancelled it.
- **K2. Inside one render, a stool that a delta of that render emptied is kept until the render's
  end**, the delta being applied included: where one delta loses a helper and gains another, the
  newcomer finds the lost one's stool kept. Its walk out starts in that render, so no earlier render holds it. Where no walk out is
  then drawn for it (the cap, reduced motion, no route: `walks.js:548`), the stool is free from the
  next render on.
- **Kept, everywhere below, means kept and not occupied:** the stools K1 and K2 name, less those the
  slot map has given to a helper (K4). It holds for a helper's *own* kept stool as for the *lowest*
  kept one, so the slot map never gives one stool to two helpers. What is drawn can still show two on one
  for about 500 ms: at a full side table a returning helper is seated on a stool whose last holder has not
  got up yet.
- **K3. A helper the array gains takes its own kept stool where it has one.** Any other gained
  helper takes the lowest stool that is neither occupied nor kept, so a helper that arrives while
  another is walking out sits one stool along and the stool between them stays empty. That hole is
  filled by a later arrival, as every hole is (`FLOOR.md` § 6.2 item 13).
- **K4. With no such stool, the arriving helper takes the lowest kept one**, and that stool is no
  longer kept. This is the full side table: eight stools, each occupied or kept, and a ninth body
  on the floor. The helper whose stool was taken goes on walking out; what its return then draws is
  row X2 of [§ 5.2](#52-every-combination).
- **K5. A non-delta entry lays the delivered array on the stools that are not kept**, oldest first,
  by K3 and K4. Today it lays it from stool 0 (`rebuildSlots()`, `intern-slots.js:35-37`), which
  would seat a sibling on the stool a helper still walking out left.

K1 follows the screen of one viewer, so it is held where the walks are held and handed to the slot
map; the map stays a pure function of what it is given ([§ 5.3](#53-what-changes-in-the-code)).

**What follows from K1 to K5, and is the whole reason for them: a helper that the array gains
while its walk out is held is gained into the stool that walk left, except after K4.** Where one
delta gains several, those with a kept stool of their own are seated first and the rest after them,
oldest first, so a newcomer never takes a stool from a helper returning with it. So the turn
back is always a walk to the walker's own stool, which is the one walk home the floor can draw.

**The net of a render.** One render can apply several deltas (`wire/live-page.js` coalesces a
tick's deliveries, `FLOOR.md` § 6.2 item 19), so one helper can be lost and gained more than once
in it. **The floor draws a helper by the net of the render: whether it was in `subagents[]` before
the render's first delta and whether it is after its last.** The edges in between are logged, one
A10 row each as today, and draw nothing of their own. The net is read off the render's own A10 rows
for the helper: a first row that loses it means it was there before, a last row that gains it means
it is there after. By K2 and K3 a helper that is there before and after is on the same stool.

For a render made only of deltas, each of them inside the cap (`subagents_open` at most 8 on both
sides, `FLOOR.md` § 6.2 item 15), with `held` the walk the holder has for the helper going into the
render (`interns.in_flight` and `interns.trips`, `public/js/floor/scene.js:650-654`):

1. **Gone before, there after: it goes to its stool from where it is.** With nothing held it is not
   on the floor, and it arrives by the elevator at the lowest stool K3 gives it, as today. With a
   walk out held, that walk is turned round to the stool it left (`turnRound()` with `to: 'desk'`).
2. **There before, gone after: it leaves from where it is.** With nothing held it leaves from its
   stool, as today. With a walk in held, that walk is turned round to the elevator, as today
   (item 16). With a trip held, it leaves from where the trip has it, as today.
3. **There before and after: nothing is drawn**, and whatever is held goes on.
4. **Gone before and after:** with a walk out held, nothing is drawn and that walk goes on. With
   nothing held, the doors open on it in the cab and close (item 19, as today).

**Where no walk is drawn.** Three cases put a helper on a stool at once while a walk out is held
for it, with no walk between the two: a render that carries a non-delta entry for the agent (a
snapshot, a resync, a reconnect), which starts no helper's walk today (`in-flight.js:369-371`); a
gain in a delta outside the cap, where the array is a reduction and nothing walks (item 15); and a
gain after K4 took the helper's stool. In each the walk out is cancelled. Where the helper's stool
is no longer the one the walk left (the second and third), the holder's anchor clause cancels it
with no change (`in-flight.js:281`). Where it is the same stool (a non-delta entry, and a helper
that had not yet stood up, row N3), nothing cancels it today, and one new clause does
([§ 5.3](#53-what-changes-in-the-code)): a walk out whose helper the render's arrays hold again,
and which no walk of that render replaced, is cancelled. A walk out whose helper the arrays do not
hold is left on its way, as today (card#12993).

**Why the turn back can always be drawn**, traced through the code that draws it. Round 2 found
two things in the way of a return to another stool (comment 24603). Neither is met by a return to
the same stool:

- *The holder.* It cancels a helper's walk whose anchor is no longer the foot of the stool the
  helper holds (`in-flight.js:281`, with `slot_foot` at
  `public/js/floor/floor-screen.js:732-737`), and admits no new walk for a key it cancelled
  (`in-flight.js:370`). With the helper gained into the stool its walk out left, the foot is the
  same point, the walk out is not cancelled, the turned walk is admitted, and it replaces the walk
  out as the one walk for the key (`:240`, `:291`). The round-2 reviewer ran the shipped holder on
  exactly this and found one walk held.
- *The router.* `route()` lets a helper on and off its own stool only (`public/js/floor/route.js:559-603`:
  `internSeat()` finds the seat by the walker's anchor, and every couch is solid to it otherwise,
  `blockedFor()` at `:313-348`), so no route starts on another stool. The turn back asks for a
  route from where the walker stands to its own stool (`homeFrom()`, `walks.js:823-827`), and where
  it stands is one of five kinds of place. *On its stool* (its laptop fading, or waiting its turn
  at the call plates, which it does at the point it set off from, `walks.js:246`): the turn answers
  `seated` and no route is asked (`walks.js:836-838`). *On the step between its stool and the cell
  in front of it:* both ends are on the step and the route is the step (`route.js:574-578`). *In
  the cab:* the route is an arrival's, from the threshold (`turnInCab()`, `walks.js:857-884`).
  *On the way from a trip*, where the walk out began at the snack corner or on a restroom visit: from
  the snack corner it is on open floor, as below; while it is still coming out of the restroom door
  it finishes coming out and turns there (`turnRound()`'s `inside` case).
  *Anywhere else* (walking, at a call plate, at its waiting spot, at the door): the route starts
  from the cell under its feet, which the walk out crossed as open floor, and ends in front of its
  own stool.

  This was run, on the shipped default map, for every stool of all six desks: the routes of a
  walk out (stool to threshold, stool to the low call plate, the plate to the threshold, the plate
  and the stool to each of the eight waiting spots), each waiting spot's own path, the plate and
  the threshold, taken as one start for each lattice cell they cross and every point within two
  cells of the stool. **14,017 starts, and a route home from every one**, all at the strictest
  clearance. The same run asked for a route from each stool to each other stool of its desk and
  got none for any of the 336 pairs, which is the round-2 finding, and shows the check can fail.
  [§ 14](#14-what-was-validated-and-what-was-not) says what the run left out.

**What the kept stool costs.**

- *A helper that arrives while another leaves sits one stool along.* An agent that replaces each
  helper as it stops (four out, one finishes, the next is sent within the walk out) gets the new
  helper on the next stool and a hole where the old one sat, where today the new one takes the
  freed stool. The side table draws a seat for every slot up to the highest held
  (`FLOOR.md` § 6.2 item 13), so it can be one seat longer than today for as long as the hole lasts.
  The floor cannot spare this for a helper that stopped: a delta says a `call_id` left, and not
  why. Telling the two apart would take a member on the wire, which this card does not add.
- *Two viewers can seat a helper on different stools.* The slot map was a function of the deltas
  alone (item 13's *two viewers … agree*); with K1 it also reads which walks out that viewer's
  screen holds. A viewer under reduced motion, or one that loaded the page during the walk out,
  holds none and seats the newcomer on the freed stool. The two agree again at the next non-delta
  entry. A reload already moves helpers where departures left holes (item 13).

### 5.2 Every combination

*Edges* are a helper's gains (G) and losses (L) in one render, in order. *Reach* names the ordinary
route, or says there is none; a combination with none is still drawn by the rule above and has no
fixture. *Today* is what the code at `b3e15b6f` would draw, read and not run except where a cell
says so.

**Not there before the render** (it was dropped, or never seen), every delta inside the cap:

| # | Held going in | Edges | Net | What is drawn | Today | Reach |
|---|---|---|---|---|---|---|
| N1 | nothing | G | there | arrives by the elevator at the lowest stool neither occupied nor kept, and sits; its laptop fades in | the same, at the lowest free stool | any return after the walk out has ended; every spawn |
| N2 | nothing | G L | gone | the doors open on it in the cab and close (item 19) | the same | a return with its stop in the same tick, after the walk out has ended: up to 6 of the 20 |
| N3 | walk out, still on its stool: its laptop fading, or waiting its turn at the call plates | G | there | no walk. It stays seated on that stool, the walk out is cancelled, and its laptop fades back in from the opacity it had reached: a fade shaped like A24's, which the holder keeps apart from walks, with no A24 row in the log | the walker vanishes. Today a returning helper takes the lowest free stool. Where that is the stool it left, a second walker steps out of the elevator: the arrival replaces the held walk (`in-flight.js:240`, `:291`) and `internArrival()` always starts in the cab (`walks.js:622-640`). Where it is another stool, no second walker comes: the holder cancels the held walk for its moved anchor (`in-flight.js:281`), admits no walk for a key it cancelled (`:370`), and the helper is on the other stool at once | a return while the laptop is still fading, or while another walker is at the plates |
| N4 | walk out, walking | G | there | it turns where it is and walks back to the stool it left | as N3 | at least 5 of the 20 |
| N5 | walk out, at a call plate or waiting at the elevator (at its waiting spot, or at the door) | G | there | it leaves the queue and walks back to the stool it left; leaves that had begun to open finish opening and close behind nobody | as N3 | a return while the helper stands at the elevator; how long after the drop that is was not measured |
| N6 | walk out, in the cab | G | there | leaves open: it steps out and walks back to the stool it left. Leaves closing or shut: the ride completes, they open again and it steps out (`turnInCab()`, `walks.js:857-884`) | as N3 | a return as the walk out ends |
| N7 | walk out, at any of N3 to N6 | G L | gone | **nothing new: the walk out goes on exactly as it was**, with its place in the queue and its timing, and its stool stays kept | the gain's arrival and the loss's departure are both drawn for one key. Run, the code pairs them as item 19: a blink replaces the held walk, so the walker vanishes from the floor and the cab opens and closes on it. Of a walk that was already turned, read only: if the scene pairs them as item 19 (`scene.js:1178-1195`), `internBlink()` reads `legs[0].at` of the arrival (`walks.js:685`), and a turned walk's first leg is a `walk` leg with points and no `at` (`public/js/floor/walk-parts.js:68-72`). If it does not pair them, the loss finds the old walk out in `interns.in_flight`, takes it for no arrival (`walks.js:661`) and starts a second departure from the stool: the walker vanishes from the floor and reappears seated | a return with its stop in the same tick, inside the walk out: 2 of the 20, and a third if a walk out lasts 41 s |
| N8 | a walk out that is itself a turn-round (item 16's) | G | there | as N4 to N6 by where it is: a turn reads the pose only (`walks.js:747-748`), and the stool that walk was heading for is the one kept | as N3 | none: the loss that turned an arriving helper round was its stop, and a stopped helper is not gained again |
| N9 | any | G L G | there | as the same row with G | two or three effects for one key | none: the L between is a stop, which no G follows, or a second guess inside one tick of a return |

**There before the render** (seated, arriving, or on a trip), every delta inside the cap:

| # | Held going in | Edges | Net | What is drawn | Today | Reach |
|---|---|---|---|---|---|---|
| T1 | nothing (seated) | L | gone | it leaves from its stool by the elevator, and the stool is kept until that walk ends | the same walk; the stool is free at once | every stop, every drop |
| T2 | nothing (seated) | L G | there | nothing: it stays seated on its stool, which K2 kept for it through the render | a departure and an arrival for one key: the scene pairs a gain with a later loss and has no pairing for the reverse (`scene.js:1178-1195`). The gain takes the lowest free stool, which is another stool wherever a lower one was emptied in the same render | the sweep's delta and the fold's inside one 250 ms tick: a quiescence met by the agent's backlog |
| T3 | nothing (seated) | L G L | gone | **one walk out from its stool**, as T1 | a departure for the first loss, and beside it a blink made of the gain and the second loss | T2's route with the helper's stop in the same backlog |
| T4 | walk in (an arrival, or after this change a walk turned back to its stool) | L | gone | it turns where it is and leaves by the elevator (item 16); its stool is kept | an arrival is turned, as today. A walk that was turned back to its stool is not: `internDeparture()` turns only `leg_kind === 'arrive'` (`walks.js:661`), so it would start a new departure from the stool and the walker would jump there | a return inside a walk out, then the stop in a later tick: the two returns with a stop 0.13 s later, whenever the two land in two renders |
| T5 | walk in | L G, or L G L | there, or gone | L G: the walk goes on, to the same stool. L G L: as T4 | as T2 and T3 | none: a guess needs 15 minutes of silence from the agent or 60 from the helper, and a helper walking in was heard from seconds ago |
| T6 | a trip to the snack corner or the restroom | L | gone | it leaves from where the trip has it, out of the restroom door first (card#12749, card#12786); its stool is kept | the same walk | a helper idle on a trip that stops or is dropped |
| T7 | a trip | L G | there | nothing: the trip goes on, and ends at the same stool | as T2 | T2's route for a helper that was idle on a trip when its agent went quiet |
| T8 | a trip | L G L | gone | as T6 | as T3 | T3's route for that helper |

**Another helper, while a walk out is held.** A is the helper walking out, C a helper the array
gains that is not A:

| # | The side table | Edges | What is drawn | Today | Reach |
|---|---|---|---|---|---|
| X0 | a stool is neither occupied nor kept | G of C | C arrives by the elevator at the lowest such stool. A's stool stays empty and kept | C takes the lowest free stool, which is A's where A's is the lowest | an agent that sends a new helper within the walk out of one that left |
| X1 | every stool is occupied or kept: the two together reach eight (K4) | G of C | C arrives by the elevator at the lowest kept stool. The walk out of the helper it was kept for goes on, and that stool is no longer kept | the same | an agent with eight helpers out that replaces one as it stops; or one with fewer, such as five that stop together and five more sent within their walk out, where three find a stool nobody left and two take a kept one. Ordinary at that size: `FLOOR.md` § 6.2 item 14 already counts sixteen helpers at one elevator |
| X2 | A's stool was taken by X1 | G of A, with its walk out still held | **no walk.** The walk out is cancelled and A is on the lowest stool K3 or K4 gives it at once, as the cap draws a helper. At a full table that stool is usually **another walker's** kept stool, whose helper is then displaced in turn: one newcomer can displace a chain of returning helpers, each seated with no walk | the walker vanishes and A is seated at once, or a second walker arrives (N3's cell) | X1, with A dropped on a guess and not stopped, and A's return inside the same walk out, at a count of 8 or fewer. That needs another helper to have left in those seconds, or all eight to have been dropped by one quiescence with a ninth dispatched before they returned |

X2 is the one case in which a helper whose walk out is on screen does not walk back to the stool
it left, because another helper is sitting on it. It is listed with the seat defaults in
[§ 11](#11-product-questions) and joins item 20's named list of what still places a helper with no
walk ([§ 10](#10-amendments-to-the-ratified-documents)).

**A delta outside the cap** (`subagents_open` above 8 on either side of it). The array is then the
eight newest of more, so a `call_id` that leaves it has not stopped and one that enters has not
started, and `internWalks()` draws nothing for the row (`walks.js:548`, item 15):

| # | Held going in | Edges | What is drawn | Today | Reach |
|---|---|---|---|---|---|
| O1 | nothing, or a trip | L | the stool empties with no walker; it is kept to the end of the render (K2) and no longer | the same; the stool is free at once | a ninth helper pushes the oldest out of the array |
| O2 | nothing | G | the stool fills with no walker, at the lowest stool neither occupied nor kept | the same, at the lowest free stool | a stop among nine lets the hidden one back in; a return that makes nine |
| O3 | walk in | L | the arrival is cancelled, with no turn (item 15) | the same | item 15's own case |
| O4 | walk out, begun by a loss inside the cap | G | **no turn.** The walk out is cancelled and the helper is on a stool at once. In the route given here X1 has given its stool away, and it takes the one the reduction emptied in the same delta; the anchor clause cancels the walk. On the stool it left, the clause of N3 cancels it | the same: the anchor clause cancels the walk | a helper of an agent with eight out is dropped, a new one is sent inside its walk out (X1), and its return makes nine. The array may also leave the returned helper out, and then nothing changes for it |
| O5 | walk out | G L, or L alone for another helper | nothing new; the walk out goes on | the same | — |

**A render with a non-delta entry for the agent:**

| # | Held going in | The delivered array | What is drawn | Today | Reach |
|---|---|---|---|---|---|
| D1 | walk out | holds the helper | **the walk out is cancelled and the helper is on the stool it left at once** (K5 gives it that stool) | the helper twice: seated at once, by the rule for a non-delta entry, and still walking out, because a walk out is left on its way (`in-flight.js:274-285`) | a server that was itself unreachable closes every agent's helpers at its first sweep and hears from the agents seconds later, while every browser is reconnecting |
| D2 | walk out | does not hold it (a snapshot from before the return, or the return and the stop both behind it) | the walk out is left on its way, and its stool is still kept: the helpers the array does hold are laid on the other stools (K5). A return in a later delta is N3 to N6 | the walk out is left on its way (card#12993); the others are laid from stool 0, which can seat one of them on the stool the walker left | any reconnect during a walk out |
| D3 | nothing, or a walk in | either | on its stool at once, or not drawn; an arrival is cancelled | the same | any reconnect |

**The five that are new**, by the name the tests use: **F1** a gain turns a walk out round to the
stool it left (N3 to N6); **F2** lost and gained in one render draws nothing (T2, T7); **F3** a
non-delta entry that brings the helper back cancels its walk out (D1), and one that does not keeps
its stool (D2); **F4** gained and lost in one render over a walk out leaves that walk alone (N7);
**F7** a stool is kept while its helper walks out (X0 to X2). T3 and T4 are wrong today only
once a `call_id` can return, and the net rule and the direction read described next are what
correct them; they have fixtures of their own ([§ 7](#7-tests-and-proof)).

### 5.3 What changes in the code

- **The slot map takes the kept stools.** `advanceSlots()` and `rebuildSlots()`
  (`intern-slots.js:35-37`, `:49-79`) gain one parameter, the seat's kept stools as
  `call_id → slot`, and share one choice of stool: a helper's own kept stool; else the lowest that
  is neither occupied nor kept; else the lowest kept (K3, K4, K5). They stay pure functions over
  plain data. The kept stools they are given are the held walks' and the
  earlier deltas'; each less what the map occupies, and `advanceSlots()` adds the ones its own delta
  empties (K2). `advanceSlots()` still frees a lost helper's stool in the map it returns: a kept
  stool is not an entry of the map, so a kept stool is never drawn occupied.
- **`DeskFloor` hands them in.** `#internMoves()` (`public/js/desk/desk-floor.js:178-229`) is given
  the walks out the screen holds, by seat, and for each seat adds the stools that earlier deltas of
  the same journal emptied (K2). `floor-screen.js` reads them from the holder before it asks the
  desks to render: `#inFlight.interns(now)` (`in-flight.js:1135-1139`), the walks that are heading
  for the elevator, each as its seat key, `call_id` and `slot`. The screen reads its clock after
  the desks render today (`floor-screen.js:656-658`, `:1204`); that read moves before it.
- **The scene draws a helper's net.** `scene.js:1178-1195` pairs a loss with an arrival drawn
  earlier in the same render. It is replaced by one reading of the render's A10 rows for each
  helper, first edge and last, and one effect chosen by § 5.1. Item 19's blink becomes one case of
  it (N2) and is drawn as it is today.
- **`internArrival()` turns a held walk out**, by `turnRound()` with `to: 'desk'`, the primitive an
  agent's own character uses since card#12466 (`walks.js:750-755`, `:833-850`), as
  `internDeparture()` reaches `to: 'elevator'` (`walks.js:661-672`). Where the
  stool the helper was gained into is not the walk's own `slot` (X2), the holder admits no walk: it
  cancels the walk out for its moved anchor. A
  turn at the stool it is already on answers `seated` and draws no walk (`walks.js:836-838`); the
  laptop then fades back by the effect A24 draws a laptop with (`laptopFade()`), on the seated
  helper, from the opacity the walk out's own `seat` leg had reached (`walks.js:658-659`). The
  holder keeps such a fade apart from walks, so the helper is seated and no walk is held for it. The
  fade is the A10 row's drawing: no A24 row is logged, because no `activity_state` flipped.
  `laptopAt()` reports no opacity for a walk out before this change (`in-flight.js:1164`) and reports
  that leg's after it, so a loss during the fade starts from where the fade had got to. The 3-D
  floor reads the ends of a `seat` leg's fade off the leg and not as nought and one
  (`floor3d/body-paint.js`).
- **A walk's direction is read from the walk, not from `leg_kind === 'arrive'`.** A helper turned
  back to its stool is a walk in whose `leg_kind` is `turn`, and every reader that asks *is this
  an arrival* must answer yes for it: held through a non-delta entry's rules, cancelled when its
  helper leaves the array with no walk, turned again when the helper is lost (T4), drawn with a
  rising laptop. The readers are `grep -rn "leg_kind" server/public/js --include=*.js`:
  `in-flight.js:277`, `:285`, `:1130`, `:1164`; `walks.js:661`; `painter.js:1152-1153`; and the 3-D
  floor's `floor3d/body-paint.js:342`. `turnRound()` already reads only the walker's pose and the
  direction asked for, so a turn of a turn needs nothing new (`walks.js:747-748`). The same read
  says which held walks are walks out, for K1.
- **A walk carries where it is heading** (`heading`, `stool` or `elevator`), read through one
  function; `leg_kind` keeps naming the shape, so a turned walk is still a `turn`. A blink in the cab
  heads for the elevator.
- **The holder cancels a walk out whose helper the render's arrays hold again and which no walk of
  that render replaced**: one clause beside card#12993's at `in-flight.js:274-285`, reading
  `ctx.interns` and `replaced`, which the holder already has. It is the cancel of N3 and D1, where
  the helper is back on the stool the walk left. X2 and O4 are cancelled by the anchor clause as
  it stands (`:281`). A turn (N4 to N6) replaces the walk out and so is not cancelled by it; N7
  and D2 leave the helper out of the arrays and so are not touched by it. A walk the render does not
  admit, because a non-delta entry for the seat is in it, replaces nothing.

**What was removed from the second version.** The walk between two stools, its three fixtures, the
split of N3, T2, T5 and T7 by stool, and the seat default that sent a returning helper to the
lowest free stool. Nothing of them is kept as a fallback: the one case with another stool (X2)
draws no walk at all.

**Decision 116 holds** (`FLOOR.md:13693`, the operator's *a subagent never disappears; it always
arrives from the elevator and leaves through the elevator*): a helper turned back on the floor has
not left, so it arrives by nothing; one whose walk out has finished arrives by the elevator. X2, O4
and D1 place a helper with no walk. O4 and D1 are the cap and the snapshot, which item 20 already
names; X2 is new and joins that list ([§ 10](#10-amendments-to-the-ratified-documents)).

**The creature.** The returning helper keeps its creature: the `intern_species` row is
found, not allocated again (`app/Fleet/InternSpecies.php:62-69`). While it was away its creature was
free to be given to another helper, so two helpers on the floor can then share one. That needs a
helper to be dropped and another to be allocated exactly its creature meanwhile; the operator's rule
allows a repeat (*repeat is Ok once all species have been used up*), and changing a returning
helper's body would break the stronger rule that a helper's body never moves. Not defended.

**Reduced motion** draws a stool occupied or empty and no walker. No walk out is held, so a stool
is kept only to the end of the render that emptied it (K2), and a helper that returns in a later
render takes the lowest free stool with nothing to draw between the two.

**Nothing else on the page changes.** The roster, the desk list, the lobby and the drill-down list
helpers by what `subagents[]` holds and keep no memory of one that left. The lobby's and the
roster's long-call flag reads `longest_open_call`, which is the returned helper as soon as it is the
agent's oldest open call, at its age since its first open. That is the operator's answer to
Question C (`keep-flag`, card#16106 comment 24562): the flag lasts as long as the helper does.

**The *Today* cells of N3, N7, T2, T3, O4 and D1 were run** by the builder of pull request 1: § 7's fixtures
replayed through the floor's code as it stood before the build. Each is as stated but N7's, which now
says what was seen. T4's cannot be seen there: the code as it stood never turns a walk back, so there
is no turned walk to lose. The other *Today* cells are read and not run. The 3-D floor draws the same
effects and the same desk model as the 2-D one (`floor/floor-world.js`), so it seats its helpers from
the same slot map.

## 6. Every reader and writer of the affected columns

Derived with, from the repository root, each hit read:

```
grep -rnI "closed_at\|closed_received_at\|close_source\|orphan_due_at\|server_orphan\|server_offline\|ServerClose" \
  server/app server/database server/resources --include=*.php
grep -rnI "table('calls')" server/app
grep -rnI "call_id\|subagents" server/public/js --include=*.js -l
```

| Place | Reads or writes | What changes for it |
|---|---|---|
| `Projector::toolStart()` `Projector.php:664-677` | writes the parent's ceiling | reads the parent row first; the renewal loses its second condition; the reopen and the `helper_returns` insert are added ([§ 3.2](#32-the-trigger-and-each-condition)). Its comment is rewritten |
| `Projector::toolStart()`, `late_open` `:694-704` | rewrites the open fields of a closed row | unchanged: the call's own late open reopens nothing |
| `Projector::toolEnd()` `:711-810` | writes the close | unchanged. A stop for a reopened row finds it open and closes it; `call_closed_by_wire` then records a `true` for a call the sweep already recorded a `false` for, where today the stop of a server-closed row records nothing (`:764-770` against `:804-809`). The share moves by the number of returns |
| `Projector::subagentStop()` `:869-922` | writes the close | unchanged |
| `Projector::subagentSpawn()` `:812-867` | opens a row or labels one | unchanged. A closed row is still no intern to it; a reopened row has its species already |
| `Projector::subagentActivity()` `:946-975` | writes the `activity_*` group of an open dispatch | also writes it on a row closed by a guess ([§ 3.4](#34-the-helpers-activity-on-its-return)) |
| `Projector::sessionEnd()` `:289-298` | closes a session's open calls `server_session_close` | an `inferred_silence` end leaves the session's open dispatch calls open ([§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)); every other end is unchanged, and its close is not a guess. Its comment at `:289-290` is rewritten |
| `ServerClose` `ServerClose.php:23-37` | the one server close | gains `GUESSES` and `reopen()` |
| `Sweep::orphanCloses()` `Sweep.php:289-333` | reads the ceiling, closes | unchanged |
| `Sweep::quiesce()` `Sweep.php:461-544` | closes every open call | code unchanged. Its docblock's *a seat that comes back must not inherit an hour-old open call as current work* stands: what comes back is a helper that has just started a command |
| `SeatFacts::openSubagents()`, `versionBearing()`, `for()`, `longestOpenCall()` | read open rows | unchanged: a reopened row is an open row |
| `StateRecompute::writeDerivedColumns()` `StateRecompute.php:391-432` | reads open rows for `open_calls`, the action, the longest call | unchanged |
| `CharacterAllocation` `app/Fleet/CharacterAllocation.php:126-130` | reads open dispatch rows as the population | unchanged; a returned helper is in the population again |
| `FleetController` `app/Http/Controllers/FleetController.php:326` | counts open calls | unchanged |
| `Stats\Collector::helpers()` `Collector.php:275-312` | reads `opened_received_at`, `closed_received_at`, `orphan_due_at`, the `offline_quiesce` transitions | [§ 4](#4-the-stats-figures)'s two changes; reads `helper_returns` |
| `Stats\Collector::LOOKBACK_MS` `:30-37` | the purge's hold | value unchanged; its docblock's reason is reworded |
| `Purge` `Purge.php:87-89`, `:119-144`, `:375` | deletes by retention | gains `helper_returns` in `PLAN`, `EVENT_DERIVED` and `orderColumns()` |
| `RebuildCommand::reset()` `RebuildCommand.php:226-241` | deletes `calls` | deletes nothing new; a comment says `helper_returns` is kept and why |
| migrations | declare the columns | one new migration: `helper_returns`. `calls` is not altered |
| `resources/views/stats.blade.php:52` | the standing line | [§ 4](#4-the-stats-figures)'s sentence |
| `public/js/floor/walks.js`, `in-flight.js`, `scene.js` | hold and draw a helper's walk by `call_id` | [§ 5.3](#53-what-changes-in-the-code) |
| `public/js/desk/intern-slots.js`, `desk-floor.js`; `public/js/floor/floor-screen.js` | give each helper in `subagents[]` a stool, and hold the map across renders | a stool is kept while its helper walks out ([§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render) K1 to K5, [§ 5.3](#53-what-changes-in-the-code)) |
| `public/js/floor/painter.js:1152-1153`, `public/js/floor3d/body-paint.js:342` | read a walk's direction from `leg_kind === 'arrive'` | read it from the walk ([§ 5.3](#53-what-changes-in-the-code)) |
| `public/js/desk/desk-render.js`, `desk-list.js`, `work-act.js`, `public/js/drilldown/*` | read `subagents[]` or an action's `parent_call_id` | unchanged |
| the reporter | sends `parent_call_id` | unchanged; no file under `fleet-reporter/` is touched |

## 7. Tests and proof

The server tests use `Tests\Support\DrivesAHelper` and the shapes
`plan-16106-helper-ceiling.md` § 7 fixed: a stop is the reporter's real pair, a command is a
`tool.start` with `agent_scope: subagent` and `parent_call_id`, and the agent sends a heartbeat a
minute except where a test stops them on purpose.

**Server (pull request 2).**

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| S1 | A helper dropped at its ceiling comes back | silent for 61 minutes with the sweep running: the row is `server_orphan` and `subagents_open` is 0. One command: `closed_at`, `closed_received_at`, `outcome` and `abort_reason` are null, `close_source` is `post_tool_use`, `orphan_due_at` is the command's receipt plus 60 minutes to the millisecond, `opened_received_at` is unchanged, `subagents_open` is 1, the seat is `working`, `state_version` rose and the delta's `changed` names `subagents`. One `helper_returns` row: `left_at` the old ceiling, `returned_at` the clock at the fold that applied the command. Then a command every ten minutes for three hours keeps it open, and the stop closes it `completed` | delete the reopen: the row stays `server_orphan`. Leave `outcome` set in `reopen()`: the column assertion fails |
| S2 | A helper dropped at a quiescence comes back, and one that had already finished is seen and gone | the agent sends nothing for 16 minutes and the sweep closes the helper `server_offline`. **Leg a:** a heartbeat, then a command inside the old ceiling: the row is open, and the `helper_returns` row's `left_at` is the sweep's close, earlier than the old ceiling. **Leg b:** the command and the stop pair delivered in one batch and folded in one pass: `subagents_open` goes 0, 1, 0 over two versions, and the row ends `completed` | restrict `GUESSES` to `server_orphan`: both legs stay closed. Take `left_at` from `orphan_due_at` for both closes: leg a's `left_at` is late |
| S3 | A close the agent's machine made is not undone | four closed helpers: one by the stop pair, one by a `tool.end` with `close_source: reap_turn_boundary`, one by a `session.end` with `end_reason: logout` that did not carry it (`server_session_close`), and one the sweep closed `server_orphan` whose late `reap_reporter_restart` pair then overwrote the guess. A command naming each: every row keeps its close and its ceiling, and `helper_returns` is empty | reopen any closed row: all four reopen. Add `server_session_close` to `GUESSES`: the third reopens |
| S4 | An open row whose ceiling has passed is renewed, with no record | silent for 61 minutes with **no** sweep run, then a command: `orphan_due_at` is the command's receipt plus 60 minutes and `helper_returns` is empty | restore `orphan_due_at > :received_at`: not renewed. Write a row in this branch: one row |
| S5 | A silent session's end does not take back a helper that returned (route A) | the agent sends nothing for 16 minutes and the sweep closes the helper `server_offline` and ends its session. One batch then delivers a command naming the helper and, after it, `session.end` with `end_reason: inferred_silence` and `carried_call_ids: []` for that session, folded in one pass: the session is ended, the command's own row (an ordinary call, still open) is closed `server_session_close`, `session_close_orphans` rose by that one call, and the helper's row is open with `close_source` `post_tool_use` and `subagents_open` 1. A second command ten minutes later renews its ceiling and reopens the session; the stop closes it `completed`. **Control:** the same stream with `end_reason: logout` closes the helper `server_session_close` and the second command leaves it closed | close dispatch rows at an `inferred_silence` end, as today: the helper is `server_session_close` after the batch and stays closed at the second command |
| S6 | A rebuild agrees | after S1 and after S2 leg a, once while the helper is back and working and once after its stop: `mezzanine:rebuild` leaves the helper's `calls` row equal to the live one in every column but `id`, and `helper_returns` holding the same rows | delete `helper_returns` in `reset()`: the rows are gone. Mark the reopen on the row (any column the replay does not write): the rows differ |
| S10 | A rebuild keeps a helper that came back after its session went silent (route B) | commands for ten minutes, then silence with the sweep running: the row is `server_orphan` at minute 70. At minute 100 `session.end` with `end_reason: inferred_silence` is delivered and finds it closed; at minute 105 a command reopens it. `mezzanine:rebuild`, with no sweep pass after it: the helper's row is open and equal to the live one in every column but `id`, `subagents_open` is 1 on both, and `helper_returns` holds its one row. Then the stop, and a second rebuild: equal again | close dispatch rows at an `inferred_silence` end, as today: the rebuilt row is closed `server_session_close` and `subagents_open` is 0, against an open live row |
| S11 | A command received before a quiescence and folded after it does not cut the helper off | the helper's command is received and left unfolded; the agent then sends nothing for 16 minutes and the sweep closes the helper `server_offline`; the fold then applies the command, and ten minutes of commands follow. The `helper_returns` row's `returned_at` is after its `left_at`, and under `assertEveryPathHolds()` the helper counts to `left_at` and again from `returned_at`: one value after the scheduled runs, a repair, and a first fill. If the suite cannot hold the fold back while the sweep runs, the builder reports that and the case is driven by writing the two rows as that order leaves them | stamp `returned_at` with the command's receipt: the record ends before it starts, the quiescence bound finds the transition that dropped the helper, and the repair counts nothing after the return |
| S7 | A helper that went idle, was dropped and resumes reads working | commands for ten minutes, one `subagent.activity` `idle`, silence past the ceiling, then `subagent.activity` `working` and a command, as the reporter sends them: `subagents[0].activity_state` is `working`, and equal after a rebuild | restore the closed-row return in `subagentActivity()`: `idle` |
| S8 | The Stats count a helper for the time the floor had it, by every path | under `assertEveryPathHolds()` (`tests/Feature/Stats/StatsCollectionTest.php:232`), each of: ten minutes of work, 61 of silence, a return, 170 minutes of work and a stop (240 minutes); S2 leg a's helper; S10's helper; and a helper dropped and returned twice. One value after the scheduled runs, a repair, a rebuild with a repair, and a first fill | read no `helper_returns` in the collector: the repair counts the absence and differs from the scheduled runs. Ask the quiescence bound from the open: S2's helper counts nothing after its return. Delete the table's rows in `reset()`: the rebuild path differs |
| S9 | The purge keeps an absence the Stats have not read | a `helper_returns` row past retention with the Stats position behind it is kept, and deleted once the position has passed; `PurgeTest`'s own check that each plan table's delete order is its index's key covers the new row | leave the table out of `EVENT_DERIVED`: deleted early. Declare no order: the existing check reds |
| — | Controls that stay green unchanged | `AHelperStaysForAsLongAsItIsHeardFromTest`'s working, silent, carried and revived helpers and its command after a stop; `At16ServerClosesWriteNoWireEventsTest`; `test_a_helper_counts_to_its_ceiling_by_every_path`; `test_a_helper_the_server_closed_early_counts_to_that_close_by_every_path` (its helper starts nothing after the close) | — |

**Three existing tests assert the rule this card replaces, and are rewritten to the new rule.** They
are not loosened: the product rule changed, by the operator's decision. A fourth population is the
builder's to read: every test that sends an `inferred_silence` end
(`grep -rln "inferred_silence" server/tests`). One that asserts a dispatch call closed by it asserts
the behaviour [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it) removes
and is rewritten with S5; none was found by this plan, which read the list and not each test.

| Test | Asserts today | Becomes |
|---|---|---|
| `AHelperStays…Test::test_a_ceiling_that_passed_before_the_command_arrived_is_not_renewed` | the ceiling is unchanged | S4 |
| `AHelperStays…Test::test_a_rebuild_gives_a_helper_that_worked_again_the_ceiling_it_left_at` | the rebuilt ceiling equals the unrenewed live one | S1 with S6 |
| `StatsCollectionTest::test_a_helper_that_works_again_after_its_ceiling_counts_to_the_ceiling_by_every_path` and `::test_a_helper_that_works_on_after_an_early_close_counts_to_that_close_by_every_path` | 70 minutes; 420 s, with the rebuilt ceiling later than the live one | S8's first two cases; the rebuilt ceiling equals the live one |

**Floor (pull request 1)**, in `Tests\Feature\Floor\AnInternThatReturnsTurnsBackToItsStoolTest` over
the runs of `fx-helper-returns` (`tools/design/gen-fx-helper-returns.mjs`); item 16's and item 19's
cases stay in `AnInternRidesTheElevatorTest`. One fixture for each combination of
[§ 5.2](#52-every-combination) that has a route and is not drawn as today:

| # | Row of § 5.2 | The fixture | What it asserts | The planted defect |
|---|---|---|---|---|
| F1a | N3 | a delta loses the helper; a second render gains it while its laptop is still fading | the helper's slot is the one it left, no walk is held for it after the second render, it is drawn seated on that stool, and one fade is held whose opacity rises from the value it had reached, on both floors; lost again half-way, its laptop fades out from where it is | make `internArrival()` always start in the cab: a walk is held that starts in the cab. Hard-code the 3-D fade's ends: the laptop starts from 1 |
| F1b | N4, on the route of review round 2 | helpers A and B on slots 0 and 1 are lost in one delta, as a quiescence loses them; while both walk out, a render gains B alone, and a later render gains A | B's slot is 1 and A's is 0. One walk is held for B throughout, its points are continuous with where the walk out was at the gaining render's instant, and it ends at slot 1's foot; the same for A at slot 0's | free a lost helper's stool at once, as today: B is gained into slot 0, the holder cancels its walk and it jumps there. Remove the turn from `internArrival()`: the held walk restarts in the cab and the continuity assertion fails |
| F1c | N5 | the gain lands while the helper waits at its spot by the elevator, with a second walker queued behind it | as F1b for one helper, and the helper is no longer in the elevator's queue: the walker behind it boards as if it had never waited | admit the turned walk beside the walk out and not in its place: the queue still holds a place for the helper |
| F1d | N6 | the gain lands in the cab, once with the leaves open and once with them closing | as F1b from the threshold; with the leaves closing they shut, open again, and the helper steps out | turn in the cab as on the floor: a walk starts from inside shut leaves |
| F1e | N4, from every point of a walk out | headless, on the shipped default map: for every stool of every desk, a route from every sixth lattice cell a walk out crosses and from the ends of each of its legs (the low call plate, each waiting spot, the threshold), back to that stool | every route exists; the count of starts is above zero | ask for the route to another stool of the desk: none exists, and the test reds |
| F2a | T2 | one render applies a delta that loses helpers A and B on slots 0 and 1, and a delta that gains B | B's slot is 1, no walk is held for it, it is drawn seated, and two A10 rows are logged for it | draw each row's own effect: two walks are held for one key. Keep nothing inside the render: B is gained into slot 0 |
| F2b | T7 | F2a with B on a snack trip | the trip is the same effect object before and after the render, and B's slot is 1 | end the trip at the loss: the helper is drawn on its stool with its trip gone |
| F3a | D1 | a delta loses a helper; a snapshot holding it arrives while the walk out is in flight | no walk is held, and the helper is drawn seated once, on the slot it left | remove the clause: the walk out is still held beside the seated helper |
| F3b | D2 | helpers A and B on slots 0 and 1; a delta loses A; a snapshot holding B alone arrives while A walks out; then a delta gains A | after the snapshot B's slot is still 1 and A's walk out is the same effect object; after the gain A's slot is 0 and one walk is held for it, ending at slot 0's foot | rebuild from stool 0: B moves to slot 0, A is gained into slot 1 and its walk is cancelled |
| F4 | N7 | a delta loses a helper; a later render applies a delta that gains it and a delta that loses it, with the walk out at each of: on the floor, waiting at the elevator | the held walk is the same effect object before and after the render, it ends in the cab at the frame it would have, two A10 rows are logged, and a helper gained in the next render does not take its slot | pair the two rows as item 19: `internBlink()` is given a walk with no `at`. Draw each row's own effect: two walks are held for one key |
| F5 | T3 | one render applies a loss, a gain and a loss of a seated helper | one walk is held for the helper, a departure from its stool; three A10 rows are logged | pair the gain with the second loss as item 19: a blink is held beside the departure |
| F6 | T4 | F1b's B, and in a later render, while the turned walk is on the floor, a delta loses it | one walk is held throughout; after the loss it is continuous with where the turned walk was and ends in the cab | read the direction from `leg_kind === 'arrive'`: the loss starts a departure from the stool and the walker jumps there |
| F7 | X0 | helpers on slots 0 and 1; a delta loses the one on slot 0; while it walks out a delta gains a new helper; after the walk out has ended a delta gains another | the first new helper's slot is 2 and slot 0 is drawn empty; the second's is 0 | ignore the kept stools: the first takes slot 0. Never release one: the second takes slot 3 |
| F8 | X1, X2 | eight helpers on slots 0 to 7; a delta loses the one on slot 3; while it walks out a delta gains a ninth `call_id`, a delta loses the helper on slot 5, and a delta gains the first one again | the ninth takes slot 3 and arrives by the elevator, and the walk out is the same effect object after it. At the return no walk is held for the returned helper, it is drawn seated once, and its slot is one no other helper holds | give a newcomer no stool when all are occupied or kept: the ninth has no slot. Read *kept* without taking away what is occupied: the returned helper is given stool 3, where the ninth sits |
| F9 | O4 | eight helpers; a delta loses one; while it walks out, a delta gains a ninth `call_id`, and a delta with `subagents_open` 9 gains the first again in place of the oldest | no walk is held for it after the last delta, and it is drawn once | draw without asking whether the delta is inside the cap: the oldest, which the reduction pushed out and nothing stopped, walks out. The returned helper's own walk is refused by the holder's anchor clause as well, so a walk is held for its key only with that clause removed too |
| — | Controls | item 16's four turn-round cases, item 19's blink (N2), a helper on a trip that is lost (T6), a snapshot that does **not** hold the helper leaving its walk out on its way (D2, card#12993), and the cap's cases (O1 to O3) stay green unchanged. A test that asserts a new helper takes the stool of one still walking out asserts the rule K1 replaces, and is rewritten to F7: the builder reads `AnInternRidesTheElevatorTest` and `assign-slots-probe.mjs` for one | — | — |

Each new test is seen red on its planted defect before the build is called done, and the build's
report says so for each.

**The first real use** (a synthetic test is not it). On the sandbox after pull request 2 is
deployed, with the fleet working as it does every day:

```sql
SELECT r.seat_ref, r.call_id, r.left_at, r.returned_at, c.closed_at IS NULL AS still_open, c.close_source
  FROM helper_returns r JOIN calls c ON c.seat_ref = r.seat_ref AND c.call_id = r.call_id
 ORDER BY r.returned_at DESC LIMIT 20;
```

The sample holds 20 returns in 14.1 days, so a row is expected within about a day. The pass is one
row whose helper was on the floor again after `returned_at`: its agent's seat object listed it in
`subagents[]` (or a person saw it at the desk), and the Stats *helpers running* line for that agent
is above zero in a bucket after it, unless its stop came in the same second. Until a row exists the result is "not yet seen", not a pass. The appendix, re-run a week
later, gives the number of returns to compare the table's row count with.

**Acceptance tests in the ratified documents.** `FLEET-STATE.md` gains **AT-D2-37** (*a helper the
server let go comes back at its next command*), built by S1 to S11, and AT-D2-36's build, green and
red lines are reworded where they state the deleted condition. `FLOOR.md` gains **AT-D3-45** (*a
helper's stool is kept while it walks out, a helper is drawn by what changed for it in a render,
and one that returns while it is leaving turns back to the stool it left*), built by F1a to F9.
Those were the next free numbers at `b3e15b6f`
(`grep -o "AT-D2-[0-9]*" docs/design/FLEET-STATE.md | sort -t- -k3 -n -u | tail -1`, and the same
for `AT-D3` in `FLOOR.md`); a change that lands first and takes one moves this one to the next. One
did between the second version and this one: AT-D3-44, decision 145 and built row 96 of `FLOOR.md`
went to card#15935's desk strap, and this plan's three moved up by one.

## 8. Migration, existing rows and cost

**One new table**, created empty by an ordinary migration. `calls` is not altered, no index is
added to it and nothing is backfilled.

**Calls already closed by the server at deploy time** come back at their helper's next command like
any other: the rule reads the row's `close_source`, which the old code wrote the same way. Nothing
is stranded.

**Deploy.** The server only, by the ordinary procedure: migrate, restart the fold, the sweep and
the feed heartbeat (a running daemon holds the code it started with). No reporter update, no `REPORTER_VERSION` move, no `schema_version` move. The floor's
change is served with the server.

**Server cost.** One read by unique key is added for each command a helper starts, in the
transaction the fold already holds for that event: about 25,200 a day across the fleet on
the sample (the lines of the appendix's `c.tsv` over its 14.1 days), 0.3 a second on average. The renewal is the one `UPDATE` it is today. A return
adds one `UPDATE` and at most one `INSERT`: 20 in 14.1 days on the sample. The Stats job reads one
more small table in each run. The session-end exception adds one condition to a query that already
runs once for each `session.end`.

**Reporter cost: none.** No reporter file changes, so no cost is added on an agent's machine.

## 9. What could falsify this, and what is deliberately not defended

| Hazard | What would show it | Defended? |
|---|---|---|
| The reporter stops naming a helper after a long silence, so no command ever names the closed row | `helper_returns` stays empty for weeks while the appendix still counts returns; `agent_bind_unresolved` on the heartbeat | by reading `fleet-reporter.js:5318-5339` (no call has a reporter timer) and by the sample: 19 of 22 dropped helpers named their row afterwards. The first real use is the check |
| **A close of a helper's row that this plan did not list**, which a return should undo and does not, or which the live fold and a replay apply differently | a helper row that is closed while commands naming it keep arriving: `SELECT d.close_source, COUNT(DISTINCT d.id) FROM calls d JOIN calls c ON c.seat_ref = d.seat_ref AND c.parent_call_id = d.call_id WHERE d.is_dispatch = 1 AND c.opened_received_at > d.closed_received_at + INTERVAL 5 SECOND GROUP BY d.close_source` | by [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)'s two tables, each derived by the command printed with it, and by S3, S5 and S10. Run on the sandbox a week after the build, the query should print no `server_` value; a wire value there is a reporter that kept naming a call it had closed, which is the reporter's defect |
| **A helper that died without a stop is put back by commands its agent's reporter held during a gap**, and sits on the floor for up to an hour | a `helper_returns` row whose call then closes `server_orphan` again with no command after the return's own burst | **no.** It is the worst case every dead helper already has: 60 minutes after the last command the server received. The receipt clock is the ceiling's clock by rule (`FLEET-STATE.md` § 4.7). Since an `inferred_silence` end no longer closes a helper, this also holds where that end is in the same backlog |
| A helper returns and its stop arrives in the same second (the accepted side effect) | 8 of 20 returns | **no**, accepted by the product owner in the question. Drawn as [§ 5](#5-the-floor) says |
| A helper waiting for a person is put back only when it starts its **next** command, so the minutes its approved command runs are not drawn | the appendix: a return a minute or two after the awaited command's end | **no.** The rule the operator chose names the next command ([§ 3.6](#36-rejected-alternatives)) |
| A session's 90-minute silent close finds a helper open and closes it `server_session_close`, which no return undoes | a helper row with `close_source: server_session_close` whose session's `end_reason` is `inferred_silence`, commands naming it afterwards | **yes, since the review**: the silent close leaves a helper's row open ([§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)), S5 and S10. The first version called this unreachable without a stopped sweep; a backlog and a rebuild both reach it |
| A helper that an `inferred_silence` end closed before this build is deployed stays closed, and its later commands do not bring it back | the row above, dated before the deploy | **no.** The live fold met a silent end with a helper open only on a backlog or with the sweep stopped, so the population is a handful at most, and each such helper ends within its own life. Bringing them back would need the store to tell a guessed session end from a real one on the `calls` row, which it cannot |
| A session evicted by the reporter's 16-session cap sends `inferred_silence` too, and its helper's reap pair was lost: the helper stays on the floor until its ceiling, where today the session's end removes it | `open_session_index_overflow` on the heartbeat, with `seq_gap` or `lossy` | **no.** Up to 60 minutes after the helper's last command, for a seat running 17 sessions that also lost events |
| A returned helper shares its creature with a helper allocated while it was away | two entries of one agent's or two agents' `subagents[]` with one `species` | **no** ([§ 5](#5-the-floor)) |
| A helper open for 14 days after its last return loses that `helper_returns` row to the purge, and the Stats then ask the quiescence bound from its open | a helper older than 14 days | **no.** The same age at which its species row goes (`FLEET-STATE.md` § 6.7). The longest helper measured ran 871 minutes. The plan's order, after `seat_state_transitions`, means the older quiescence rows go first |
| After a rebuild, a helper a quiescence had closed and that has not returned is on the floor again while the Stats count it as gone, and its next command renews it with no record | `plan-16106-helper-ceiling.md` § 9's row, unchanged | **no**, unchanged |
| A rebuild and a repair of a stretch folded before this build count time the floor did not show | compare the repaired rows with the ones they replace | **no** ([§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not), item 3) |
| The fold is far behind while the sweep runs: helpers at work are dropped at their ceilings, then put back one by one as the fold catches up, and dropped and put back again at each command folded over an hour after its receipt, one that has finished included | the fleet banner, `fleet.fold = "stalled"` from 300 s; `helper_returns` rows whose `returned_at` is minutes after the receipt of the command that caused them | **no**, for the drop: the fault is announced. The record is right: it ends when the fold put the helper back, so every Stats path counts what the floor showed ([§ 4](#4-the-stats-figures)), and S11 holds the case where an agent's outage falls inside the stall. [`plan-16149-keep-showing-wait.md` § 17](plan-16149-keep-showing-wait.md#17-what-the-floor-shows-for-helpers-while-the-server-is-behind-and-after-it-catches-up) lists what the floor shows |
| A helper's stool is kept while it walks out, so a new helper sits one stool along and leaves a hole; and two viewers, one of which did not draw that walk, seat the new helper on different stools | a side table one seat longer than its helpers need; two screens side by side | **no.** It is what keeping the stool means ([§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render)); the viewers agree again at the next reconnect |
| All eight stools are occupied or kept, a ninth helper takes a kept one, and the helper it was kept for returns while still walking out: it is put on another stool with no walk (X2), and can displace the next one in the same way | a helper's walker vanishing from the floor at a desk with eight helpers | **no**, by a seat default the operator has not been asked about ([§ 11](#11-product-questions)). It cannot be defended without a ninth stool or a helper with none |
| A stool is kept for a walk out the holder goes on holding after the walker should have gone, so the stool never frees | a hole that no later arrival fills, at a desk whose helper left minutes ago | by the holder's own end rule: a walk is dropped at its last frame on the next render (`in-flight.js:263-265`), and a kept stool is read from the held walks at each render, never stored |
| A return and the stop after it move the agent from *working* to *idle* once more than its turns did, and `turns_finished` counts it | compare `turns_finished` for an agent and day with its `turn.end` events | **not worked through.** `FLEET-STATE.md:5022-5026` says a rebuild already adds such a move for a call the sweeper closed whose end arrives later; with this plan the live fold makes the same move when the helper returned. The builder of pull request 2 reads `turns_finished` on S1's stream before and after its change and reports both figures; a difference is a finding for the Stats plan's owner, not a reason to change the reopen |
| The sweep is not running: nothing is ever dropped, so nothing returns, and the Stats cut a silent helper at a ceiling the floor did not honour | `sweep_last_run_at` | **no**, unchanged (`plan-16028-stats.md` § 15) |
| A token holder names its own server-closed calls to keep helpers on its own desk | nothing | **no.** It can send a fresh dispatch instead; the desk is its own |
| An outer helper waits over an hour on an inner one and is dropped; it returns only at its own next command | `plan-16106-helper-ceiling.md` § 9's row | **no**, unchanged; measured benefit zero there |

**Siblings seen and left alone**, for their owners:

- **An ordinary command closed by the server at 15 minutes is not reopened by anything**, and no
  later event names it but its own `tool.end`, which overwrites the close. A helper's awaited
  command is such a row for the length of a permission wait. It is card#16106's sibling of the same
  name and is outside this card.
- **An `inferred_silence` end still closes the session's ordinary calls**, which the reporter
  holds open as it holds the dispatches. A command that was running when its session fell silent
  is then closed `server_session_close` live where the sweep's 15-minute ceiling has not already
  closed it, and its own `tool.end` overwrites the close later. No helper is taken off the floor by
  it, so it is outside this card.
- **`session_close_orphans` is read as *reap `tool.end`s are being lost in transit*** (`FLEET-STATE.md:4141`),
  and the silent end, which reaps nothing by design, moves it as well. After this plan it moves it
  for ordinary calls only. The counter's reading is its owner's to reword.
- **A turn the server closed is reopened by a tool, a session by any event, and now a helper by its
  command: three rules for one idea**, each guarded differently because each close is stamped on a
  different clock. No change is proposed; `FLEET-STATE.md` § 6.5 lists them together after this
  plan's amendment.

## 10. Amendments to the ratified documents

None is made by this change, apart from one sentence in `plan-16106-helper-ceiling.md`'s status
that points here. All others land with the build, each in the pull request named.

**The rule this change reverses: nothing reopens a closed call.** It becomes: *a call the server
closed on a guess is reopened by a `tool.start` that names it as `parent_call_id`; a call the seat
closed is never reopened.* The passages that state the old rule:

| Passage | Its words today | Pull request |
|---|---|---|
| `EVENT-SCHEMA.md` § 8.6, the ledger table (`:5571-5584`) | no row for it; the `late_open` row says a late `tool.start` *does not reopen it* | 2: a new row for the reopen. The `late_open` row stands and gains *(its own `tool.start`)* |
| `EVENT-SCHEMA.md` § 8.6, the paragraph under the table (`:5590-5592`) | *`parent_call_id` does one thing in the ledger: it renews the orphan timeout … It closes nothing and selects no state* | 2: *two things*: it renews, and it reopens a call the server closed on a guess. It still closes nothing and selects no state |
| `EVENT-SCHEMA.md` § 12.5, the row *Orphan timeout, `Task` (subagent) call* (`:6986`) | *one that arrives after the timeout has passed renews nothing* | 2: *one that arrives after the server closed the call reopens it* |
| `EVENT-SCHEMA.md`, the seventh RED of the revival's acceptance test (`:8483-8485`) | *the server, which never reopens a closed call* | 2: *which never reopens a call the seat closed* |
| `EVENT-SCHEMA.md` § 15 | — | 2: a new decision row, the next free number (68 at `b3e15b6f`), pointing at D2's |
| `EVENT-SCHEMA.md` § 6.2, *The flusher's 90-minute `inferred_silence` close is not that path* (`:2652-2660`) | *the server closes any turn still open at that boundary itself* | 2: gains that the server closes the session's ordinary calls and leaves its dispatch calls open, as the flusher, which reaps none, does |
| `EVENT-SCHEMA.md` § 8.6, the ledger table (`:5584`) | one row for a `session.end` naming carried calls | 2: a second row beside it: a `session.end` with `end_reason: inferred_silence` does not close an open dispatch call |
| `FLEET-STATE.md` § 4.6, the row *open call, dispatch* (`:850`) | *… and arrived while the call was open and its ceiling had not passed* | 2: *… that names it as `parent_call_id`; a call the sweeper closed is reopened by the next one* |
| `FLEET-STATE.md` § 4.6, *When the seat returns …* (`:936-954`) | lists what a returning seat's events reopen: a session, and by § 4.6.1 a turn | 2: adds the helper, with its trigger and the two closes it applies to |
| `FLEET-STATE.md` § 4.8, the last row (`:1052`) | *`parent_call_id` does one thing more: it renews …* | 2: renews, and reopens a call the server closed on a guess |
| `FLEET-STATE.md` § 4.4, the `idle` row *not an exit* (`:660`) | a `session.end`, *including the flusher's 90-minute `inferred_silence` close … clears `T`, `C`, `S`* | 2: an `inferred_silence` end clears `C` of the session's ordinary calls only; an open dispatch call stays, and the seat reads *working* while it does |
| `FLEET-STATE.md` § 4.6.1 (`:968-977`) | *each of those calls the server closes itself … except those the `session.end` names in `carried_call_ids`* | 2: a second exception: the dispatch calls of a session ended by `inferred_silence`, which stay open under their ceiling. `last_turn_aborted_count` and `session_close_orphans` count the calls that were closed |
| `FLEET-STATE.md` § 7.2, `session_close_orphans` (`:4141`) | *a `session.end` arrived with calls still open server-side and the server closed them* | 2: stands; gains *(an `inferred_silence` end closes no dispatch call)* |
| `FLEET-STATE.md` § 8.2.5, *A rebuild can add turns to the count* (`:5022-5026`) | *The replay reopens a call the sweeper had closed … Where no end was ever received, the call stays open until a sweep closes it again* | 2: gains that the live fold now reopens such a call at its helper's next command, so the two differ only for a call whose helper started nothing after the close |
| `FLEET-STATE.md` § 6.4 | no `helper_returns` | 2: its DDL and fence ([§ 3.3](#33-the-record-of-an-absence)) |
| `FLEET-STATE.md` § 6.5, *The projection of `tool.start` renews a helper's ceiling* (`:2907-2916`) | two conditions; *the renewal … sends no delta* | 2: rewritten to [§ 3.2](#32-the-trigger-and-each-condition): one condition on the renewal, the reopen, its record, and that a reopen does send a delta. The list of guarded groups (`:2945-2953`) gains the helper's reopen and why it asks for no newer event |
| `FLEET-STATE.md` § 6.5, the projection of `subagent.activity`, and § 4.8's row for it (`:1051`) | *nothing at all for a call that is closed* | 2: *… that the seat closed*; a call closed on a guess takes the report ([§ 3.4](#34-the-helpers-activity-on-its-return)) |
| `FLEET-STATE.md` § 6.6 (`:3237-3245`) | *for a helper the sweep closed at its ceiling the replay re-materialises the same instant, because a ceiling that has passed is not renewed; for one `quiesce()` closed the replayed ceiling is later* | 2: [§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not): the row is reproduced; `helper_returns` is a kept record, named beside `seat_state_transitions` |
| `FLEET-STATE.md` § 6.7 (`:3268-3276`, `:3311-3318`) | no row for `helper_returns`; the hold's reason says *the call it closed is not renewed* | 2: the retention row; the list of tables held together gains it; the reason becomes [§ 4](#4-the-stats-figures)'s |
| `FLEET-STATE.md` § 6.13 (`:3762`) | *a late `tool.start` never reopens a closed row* | 2: stands, and gains that a helper's return allocates nothing: its row is found |
| `FLEET-STATE.md` § 6.4, the comment on `intern_species` (`:1759-1762`), and § 6.13 (`:3815-3818`) | *a rebuild that reopens a sweeper-closed call draws it* | 2: *a rebuild, or the helper's next command, that reopens …* |
| `FLEET-STATE.md` § 11, AT-D2-36 (`:7933-7962`) | its sixth and eighth helpers, and the RED *without its passed-ceiling condition* | 2: reworded to the new rule. New AT-D2-37 ([§ 7](#7-tests-and-proof)), with S5 and S10 among its cases and *an `inferred_silence` end that closes a helper* among its REDs |
| `FLEET-STATE.md` § 13 | decision 69's text says *it still closes nothing and selects no state* | 2: stands. A new decision row, the next free number (70 at `b3e15b6f`): *a helper the server closed on a guess is reopened by its next command, and each absence is recorded for the Stats*, with [§ 3.6](#36-rejected-alternatives)'s alternatives |
| `FLEET-STATE.md` Appendix A, rows S7 and S8 (`:8585-8586`) | S7: *create-closed and never reopen on a late `tool.start`*; S8: *`parent_call_id` renews the ceiling of the dispatch it names* | 2: S7 stands; S8 gains the reopen |
| `FLOOR.md` § 6.2, *Interns ride the elevator too*, item 16 (`:4644-4646`) | ***A spawn during a departure cannot be the same intern**: a closed `call_id` never reopens … no turn-round exists in that direction* | 1: a gain during a departure is the same intern and turns it back to the stool it left, which is kept for it (F1). Worded so that it is true before and after pull request 2: *until card#16148's server change only a resync after a rebuild brings a `call_id` back; with it, a helper the server let go returns at its next command* |
| `FLOOR.md` § 6.2, item 17 (`:4654-4656`) | *the intern has left the array and a closed call never reopens, so no object that replaces its seat's can change where it goes* | 1: a non-delta entry that holds the intern again cancels its walk out and seats it on the stool it left (F3a); one that does not leaves it on its way, as today, with its stool still kept (F3b) |
| `FLOOR.md` § 6.2, item 19 (`:4669-4678`) | gained and lost in one render: *both A10 rows are logged … and the drawing is item 16's cab-leg turn-round from frame zero* | 1: restated as the net rule of [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render), of which the blink is the case with nothing held; gains the walk out left on its way (F4), the reverse pair (F2) and the loss, gain and loss (F5). Its sentence on two A24 flips, *the element's held state is the net of the two deltas*, already says the same of a laptop |
| `FLOOR.md` § 6.2, item 13 (`:4547-4556`) and `intern-slots.js`'s header | *a `call_id` the array gains takes the **lowest free slot*** … *so two viewers holding one array in two orders agree; a `call_id` the array loses frees its slot*; a non-delta replace *rebuilds the map from the delivered array … oldest at slot 0* | 1: rewritten to K1 to K5 of [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render): a lost `call_id`'s slot is kept while its walk out is on screen; a gain takes its own kept slot, else the lowest neither held nor kept, else the lowest kept; a rebuild lays the array on the slots not kept; two viewers agree where they drew the same walks |
| `FLOOR.md` § 6.2, item 14 (`:4599-4602`) | *a seat that dispatches eight, loses them and dispatches eight more inside one wait can have sixteen interns at its elevator* | 1: stands; gains that the second eight take the first eight's kept stools (X1) |
| `FLOOR.md` § 6.2, item 15 (`:4605-4618`) | the cap's rule, and *A drop at the cap under an arrival in flight is a plain cancel* | 1: stands; gains its mirror, a gain outside the cap under a departure in flight (O4) |
| `FLOOR.md` § 6.2, item 20 (`:4695-4700`) | *What still removes an intern with no walk, named* | 1: gains *what still places an intern with no walk*: a non-delta entry that holds it again (D1), a gain outside the cap (O4), and a return after another intern took its stool at a full side table (X2). card#16148 carries X2 to the operator |
| `FLOOR.md` § 11, § 13 and Appendix B | — | 1: AT-D3-45; decision row 146, recording the operator's `Old stool` answer, the kept stool, the net rule and F1 to F7, with X2 as a seat default ([§ 11](#11-product-questions)); built row 97. Each is the next free number at `b3e15b6f` |
| `FLOOR.md` § 6.9, rule 2 of the work acts (`:6339`) | a helper's open call is enough with `subagents_open` at 0, for the cases where the helper is off the floor while it works | 2: the rule stays; the cases become: between the server's guess and the helper's next command, a helper a reporter restart closed, and one never bound |
| `FLOOR.md` § 12, *Long-call threshold* (`:13409`) | a dispatch *is closed after 60 minutes with no command from its helper* | 2: gains that a helper that returns is flagged at its age since its first open |
| `plan-16028-stats.md` § 5.2 (`:456-482`) | *A ceiling that has passed, and the ceiling of a closed call, are never renewed*; the three bounds from the open; the `mezzanine:rebuild` bullet | 2: [§ 4](#4-the-stats-figures)'s rule and proof |
| `plan-16028-stats.md` § 5.3 (`:486-493`), § 10.2 (`:1085-1089`), § 11 (`:1348`), § 13, § 15, § 17 | the hold's reason; the standing line; the row *one silent for 61 minutes that then works three hours more counts to its ceiling*; the not-defended and boundary rows | 2: each to this plan's wording; § 11 gains S8's row |
| `plan-15935-delight.md` § 4.1 and the passages `plan-16106-helper-ceiling.md` § 10 listed there | cases in which a helper works on unseen | 2: read each; the case *the server let it go* now ends at the helper's next command |
| `plan-16106-helper-ceiling.md` | § 4.1's second condition, § 4.2, § 6's *is not shown again* and § 11 are superseded here | this change: one sentence in its status. 2: nothing more; it is the design as it was reviewed |
| `plan-13258-intern-species.md` § 3.1 rule 5 (`:222-224`), § 3.5 (`:381-383`), § 4.1 (`:463-464`) and § 9 (`:701-702`) | *the close frees it*; a sweeper-closed call a rebuild reopens *stands on `subagents[]` … until it is closed again* | 2: each gains that a helper's next command reopens such a call in the live fold too, with the body its row holds, and that it then stays for as long as it works. The same for § 3.5's *(a)* (`:422-430`), the fifth passage of that plan |
| code comments | `Projector.php:280-290`, `:664-669`, `:928-945`; `ServerClose.php:8-14`; `Sweep.php:452-459`; `Collector.php:30-36`, `:267-272`; `RebuildCommand.php:199-225`; `in-flight.js:31-37`, `:274-276`; `walks.js:538-539`, `:643-645`, `:680-681`, `:830`; `scene.js:1183`; `intern-slots.js:1-19` | with the code each describes |

**The three corrections the second version carried from card#16106's implementation review**
(comment 24550, items 1, 2 and 4) are no longer part of this build. PupFuzz/mezzanine#834 made
them on `dev` (`git show f51309f3 --stat`), and the passages above quote those documents as that
change left them.

The population of sentences was derived with
`grep -rn "reopen\|re-open\|not renewed\|never renewed\|had not passed\|has passed\|is not shown again\|closed again\|next sweep\|sweeper-closed\|inferred_silence\|session_close_orphans" docs/design server/app server/resources server/public/js`,
The first six patterns are the first version's, each hit read then. The last five were added by
the revision, and their hits were read as the one line the grep prints, with the passage opened
only where that line bore on a helper's close; a passage that needs a word changed and is not in
the table above is possible, and the build re-runs the grep because other changes land in these
documents meanwhile. For the third version the grep was not run again; the passages of `FLOOR.md`
§ 6.2 that the kept stool touches (items 13, 14, 15, 17 and 20) were read whole. Every `path:line`
of a file that `git diff --stat a6d3a048 b3e15b6f` lists was moved to its line at `b3e15b6f` by a
script that finds the cited lines' text there, and the ones it could not place were read by hand
([§ 14](#14-what-was-validated-and-what-was-not)).


## 11. Product questions

**Two answers decide the design.** The operator's first (2026-12-29, `come-back`) decides the rule
and accepts its side effect. The second (the same day, `Old stool`, card#16148 comment 24621)
decides which stool: *"While a helper's walk out is still on screen its stool is kept for it; if
it returns in that time it turns round and walks back to that same stool. Once it has left the
floor, a return is an ordinary arrival by the elevator to the lowest free stool."*
[§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render) is that
answer as rules, and [§ 5.2](#52-every-combination) traces every combination against it.

**One case the second answer does not reach, settled here by a seat default that the operator has
not seen.** A desk has eight stools. When every one is occupied or kept and one more helper
arrives, a kept stool has to be given up or the newcomer has none. This plan gives the newcomer
the lowest kept stool, which is what happens today (row X1). The cost is row X2: if the helper
that stool was kept for comes back while it is still walking out, it is put on another stool with
no walk, and its walker vanishes from the floor. At a full table that other stool is usually one kept
for yet another helper walking out, which is displaced in turn if it returns too, so one newcomer can
displace a chain of returning helpers and not one. Example: an agent has eight helpers out; one is
dropped after an hour of silence and starts walking out; the agent sends a ninth within that walk,
and it sits on the freed stool; another helper stops and gets up; the dropped one starts a command
before it has reached the elevator, and is seated on the stool that other one is leaving. The alternatives that were weighed:

| | What the newcomer does | What it costs |
|---|---|---|
| **Taken: the newcomer takes a kept stool** | arrives by the elevator and sits, as today | X2: a helper put on a stool with no walk. Needs eight stools occupied or kept, a newcomer, and a return, all inside one walk out |
| The stool is never given up | has no stool until one is free | a helper in `subagents[]` drawn nowhere, and a rule for seating it later that the floor does not have |
| The walk out is cut short when its stool is taken | arrives and sits | a walker vanishes each time an agent with eight helpers replaces one that stopped, which is ordinary at that size |

The default uses nothing the floor does not already do: the cap seats a helper with no walk
(`FLOOR.md` § 6.2 item 15), and item 20 names the cases that still place or remove one that way.
It is reversible, and it is the one thing in this plan the operator may want to rule on.

The other things taken as seat defaults, each reversible and none a new product rule:

- **A helper that arrives while another walks out sits one stool along**, leaving the kept stool
  empty (row X0). It is what *kept* means for the helper that arrives, and it applies to a helper
  that stopped as much as to one the server let go, because the floor cannot tell them apart.
- **A stool is kept on each viewer's own screen**, so two viewers can seat a newcomer on different
  stools until the next reconnect ([§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render)).
- **A silent session's end no longer closes a helper** ([§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)).
  It follows from the operator's rule and adds none: the rule could not hold with that close in
  place.
- **A returning helper keeps its creature**, even where that repeats one on the floor
  ([§ 5](#5-the-floor)).
- **A helper comes back at its next command's start and not at the end of the command it was
  waiting on** ([§ 3.6](#36-rejected-alternatives)), which is the rule as the question stated it.

**One figure the question showed is lower on a second reading**, and the seat may want the product
owner to know it: the hours of helper work put back are 4.0 in 14.1 days, not about 8
([Summary](#summary-for-the-operator)). It changes no part of the design.

## 12. The build

| # | Pull request | Card | After | May run beside | What it proves |
|---|---|---|---|---|---|
| 1 | **The floor.** [§ 5.3](#53-what-changes-in-the-code) in `desk/intern-slots.js`, `desk/desk-floor.js`, `floor/floor-screen.js`, `walks.js`, `scene.js`, `in-flight.js`, `painter.js` and `floor3d/body-paint.js`; F1a to F9; `FLOOR.md` § 6.2 items 13, 14, 15, 16, 17, 19 and 20, AT-D3-45, decision row 146 and built row 97; a changelog note | 16148, `[no-close]` | nothing | anything that does not edit an intern's walk or its slot in those files or `FLOOR.md` § 6.2's *Interns ride the elevator too* | a helper whose `call_id` comes back is drawn once, on the stool it left, wherever its walk out had reached |
| 2 | **The server.** The reopen in `Projector::toolStart()`, `ServerClose::reopen()` and `GUESSES`, the `inferred_silence` exception in `Projector::sessionEnd()`, the `subagentActivity()` change, `helper_returns` and its migration, the collector's two changes, the purge row, S1 to S11 and the three rewritten tests, AT-D2-37, every other amendment of [§ 10](#10-amendments-to-the-ratified-documents), the Stats standing line, the changelog note | 16148, closing it | 1 merged | anything that does not edit `Projector::toolStart()`, `Projector::sessionEnd()`, `Collector::helpers()`, `Purge::PLAN`, `FLEET-STATE.md` § 4.6, § 6.5, § 6.6 or § 13, or `stats.blade.php`'s standing line | a helper the server let go is on the floor and in the Stats again from its next command, and a stopped one is not |

**Why the floor first.** With the server change alone, a helper that returns inside its walk out is
drawn as a walker vanishing and a second one arriving, against decision 116. With the floor change
alone, no `call_id` comes back except after a rebuild's resync, and nothing is drawn wrongly. One
thing does show at once: a helper that arrives while another walks out sits one stool along (row
X0). Both reach an installer in one release.

**The session-end exception ships with the reopen, in one pull request, and not before it.** Alone
it would leave a helper open after a silent end with no worse effect than its ceiling, so it could
go first; it is kept with the reopen because S5 and S10 need both, and because it is the reopen
that makes the old behaviour wrong.

**Why two.** The floor's change is client code with browser-driven tests and its own document; the
server's is the fold, the Stats and a migration. Neither leaves a document false between them, by
the wording [§ 10](#10-amendments-to-the-ratified-documents) gives item 16.

## 13. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| A helper's commands keep naming its dispatch call for as long as the reporter holds that call open, through any silence | the reporter (D1 § 6.5, § 8.2, § 8.5): no timer of its closes a call | nobody. The server reopens on what arrives | a helper whose binding was lost, or whose call the reporter reaped at a turn or session boundary or its own restart: its later commands name nothing, and it does not return |
| The reporter delivers what it held in the order it was written, so a helper's stop follows its commands | the reporter (D1 § 11) | the fold, by the close's source: a stop that arrives first makes the close the seat's, and the commands after it reopen nothing | — |
| A `session.end` with `end_reason: inferred_silence` reaps no call and leaves each dispatch in the reporter's index; every other `session.end` follows a reap of the session's calls, except the dispatches it names in `carried_call_ids` | the reporter (D1 § 6.2, § 8.3): `expireOpenFacts()` and `reapSessionBoundary()` | the fold, in `sessionEnd()`, by the event's `end_reason` | that the 16-session eviction, which sends the same `end_reason`, did deliver its reap pair. The server leaves the helper open either way and its ceiling bounds it |
| A close the server made on a guess is told from one the seat made by `calls.close_source` | the sweep and `ServerClose`, which write it | the fold, in the reopen and in `subagentActivity()` | a seat's close that overwrote a guess is the seat's from then on, which is intended |
| A `call_id` that left `subagents[]` can enter it again | the server (`FLEET-STATE.md` § 6.5, § 8.2.1 after amendment) | the floor, by [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render)'s rule | whether the helper is still alive when held commands bring it back ([§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended)) |
| A helper was off the floor between `left_at` and `returned_at` | the fold, which writes `helper_returns` from the row's close and its own clock at the reopen | the Stats job reads it and assumes the sweep closed the row within a pass of `left_at` | a sweep that was not running |

## 14. What was validated, and what was not

**Read for the first version, at `a6d3a048`:** `Projector.php` (the open, the renewal, the close, the spawn, the stop, the
activity projection, the session close and reopen, the turn reopen), `ServerClose.php`, `Sweep.php`
(the pass, job 2, `quiesce()`), `Stats/Collector.php`, `Sweep/Purge.php`'s plan and hold,
`RebuildCommand.php`, `StateRecompute.php`'s settle, `SeatFacts.php`'s fingerprint and
`openSubagents()`, `InternSpecies.php`'s `ensure()`; the reporter's `PreToolUse` handler, its
`expireOpenFacts()` and `judgeSubagents()`; `walks.js` (`internWalks()`, `internArrival()`,
`internDeparture()`, `internBlink()`, `turnRound()`, `turnToDesk()`), `in-flight.js`'s holder rules
for an intern's walk, `scene.js`'s A10 pairing, `intern-slots.js`, `work-act.js`;
`FLEET-STATE.md` § 4.6, § 4.6.1, § 4.7, § 4.8, § 6.5's two passages, § 6.6, § 6.7, AT-D2-11,
AT-D2-16, AT-D2-36; `EVENT-SCHEMA.md` § 8.6; `FLOOR.md` § 6.2 items 15 to 19;
`plan-16028-stats.md` § 5.2 and § 5.3; `plan-16106-helper-ceiling.md` whole; card#16148 and
card#16106's comments.

**Read for the second version, at the same commit:** `Projector::sessionEnd()` whole,
`isReporterInference()`, `turnEnd()`, `ensureSession()`; `ServerClose.php`; every hit of the two
greps [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it) prints
(`ServerClose::` and `'closed_at' =>`; `table('calls')`); `KindRegistry.php`'s `tool.end` and
`subagent.stop` enums and the `calls` migration's two; `SeatFacts::for()`; the reporter's
`expireOpenFacts()`, `emitSessionEnd()`, `reapSessionBoundary()`, `reap()`, `reapOne()`, its
`SessionStart`, `SessionEnd`, `Stop`, `PreToolUse` and `PostToolUse` handlers, the eviction at both
of its call sites, the restart reap and the index's overflow; `walks.js` from `internWalks()` to
its end, `departureLegs()` and `departureFrom()`; `scene.js`'s A10 branch; `in-flight.js`'s
`render()` and its four readers of a walk in flight; `route.js`'s `pointAt()`;
`walk-parts.js`'s `walkLeg()`; `intern-slots.js` whole; `Collector::helpers()`;
`FLEET-STATE.md` § 4.6.1 and § 6.6's paragraph; `FLOOR.md` § 6.2 items 16, 17, 19 and 20.

**Read for the third version, at `b3e15b6f`:** `desk/intern-slots.js` whole; `desk/desk-floor.js`'s
`renderWith()` and `#internMoves()`; `floor/in-flight.js`'s `render()` whole, its queue's readers
and `interns()`, `inboundInterns()`, `laptopAt()`; `floor/walks.js` from `walkRouting()` to its end,
with `wayOut()`, `departureLegs()`, `departing()` and `departureFrom()`; `floor/route.js`'s
`internSeat()`, `blockedFor()` and `route()`; `floor/floor-screen.js`'s `#scene()` and where the
desks are rendered; `floor/scene.js`'s A10 and A24 branches; `FLOOR.md` § 6.2's *Interns ride the
elevator too*, items 13 to 20, and decisions 114 and 116; `Sweep::quiesce()`,
`StateRecompute::settle()` and `Collector::helpers()` for the instant a transition row carries;
PupFuzz/mezzanine#834's diff; card#16148's comments 24594, 24603 and 24621.

**Run for the third version:** one headless program over the shipped modules and the shipped
default map, kept outside the repository: `tests/Feature/Floor/walk-probe.mjs`'s own reading of
the map, with one mode added that routes home from every start
[§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render) lists. It
printed 48 stools, 14,017 starts, no start without a route, and no route for any of 336 stool
pairs. F1e is that run as a test.

**Measured:** the appendix, twice, on one store's one export. Its program was extracted from this
file and run again after each version was written; it printed the block quoted there.

**Not validated:**

- **The route run stands in for no fixture.** It did not build a walk out and turn it: it asked the
  router about the points a walk out's legs are made of. Its waiting spots were found without the
  lane in front of the doors that the scene keeps clear (`spotsNear()`'s `avoid`), so they are near
  the scene's spots and not all the same cells. It did not sample a walk that starts from a trip,
  which leaves from the snack corner or the restroom door and is routed by the same function.
- **The holder was not run for this version.** That a turn to the same stool is admitted and
  replaces the walk out is read from `in-flight.js`, and is what the round-2 reviewer reported
  from a run with a hand-built effect.
- **That the suite can hold the fold back while the sweep runs**, which S11 needs, was not checked.
- No code was written and no test was run. The statements of
  [§ 3.2](#32-the-trigger-and-each-condition) have not been executed against MariaDB.
- **No browser was run and no fixture was driven.** Every *Today* cell of
  [§ 5.2](#52-every-combination) is read from the scene's, the holder's and the walks' code. That
  `interns.in_flight` holds a walk out is read (`in-flight.js:1135-1139` returns every helper walk
  not ended). How a turned walk's direction is best carried is the builder's to settle. Of the
  3-D floor only the one line that reads `leg_kind` was read. The *Today* cells of X0 to X2 and O1
  to O5 are read the same way.
- **Routes A and B of [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it)
  were read, not run**: no event stream was folded, and no rebuild was run. How often a silent
  session's end meets an open helper on a real fleet was not measured; live it needs a backlog or a
  stopped sweep, and the store keeps no trace that tells such a close from a real session end.
- **The tests that send an `inferred_silence` end were listed and not read**, so whether one of
  them asserts a dispatch closed by it is not known.
- **The effect of a return on `turns_finished` was not worked through**
  ([§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended)).
- **The reach column of [§ 5.2](#52-every-combination) is reasoning about which deltas can share a
  tick**, from the sweep's and the fold's writers and the reporter's order of delivery. No delta
  stream was captured.
- The rule was replayed over receipt times in a program, not run through the fold and the sweep.
  The replay takes an `offline_quiesce` transition as the instant every helper of that agent was
  closed and ignores the up-to-15 s between a ceiling and the sweep pass.
- That the reporter still holds a helper's binding after an hour of silence is read from its code
  and inferred from the sample (commands naming a row long after the server closed it). Nothing was
  captured on a seat.
- A server-closed helper whose stop later overwrote the close cannot be told from one never closed,
  on its row. The table of [§ 2](#2-what-the-code-does-today) is therefore a replay of the rule and
  not a read of what the sweep did.
- How long a helper's walk out takes was not measured; the 15-second line in the measurement is a
  round figure, not a threshold of the floor's, which is why the count of returns inside a walk out
  is given as *at least 5*.
- The sample is one development fleet. The 11 quiescence drops are two incidents.
- The measured `8 of 20` and `5 of 20` are counts of returns, and one helper returns twice.

## 15. What the reviews changed

**Round 1** (an independent design review of the first version, head `1c688894`; the record is comment
24594 on card#16148). It judged the reopen, the kept table of absences and the floor going first
sound, and checked the locking, the five undone columns, the need for the table and the
measurement. Each finding was checked against the code before anything changed.

| Finding | What the check found | What changed |
|---|---|---|
| 1 (blocking). The reporter's 90-minute inferred session end closes a helper as a session close, which the plan's guesses leave out; a backlog un-does a return, and a rebuild removes a working helper | right on both routes, by reading `expireOpenFacts()` and `Projector::sessionEnd()`. The first version had called the close unreachable without a stopped sweep, and had claimed the rebuilt row equal without listing the events that could make it differ | [§ 3.7](#37-every-close-of-a-helpers-call-and-what-a-return-does-after-it): the silent end leaves a helper's row open, which was the review's preferred fix, and every writer and every cause of a close is listed with what a return does after it. [§ 3.5](#35-what-a-rebuild-reproduces-and-where-it-does-not) states the equality as a claim that rests on that list, with two more exceptions the list turned up (items 4 and 5, both today's behaviour). S5 and S10. The deletion of card#16106's condition stands, on that ground |
| 2 (blocking). A helper that returns and stops within one render while its walk out is in flight | right. Both outcomes the review inferred follow from the code: a blink built from a walk leg with no `at`, or a second departure from the stool. Two returns in the sample have the stop 0.13 s after them | [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render): the floor draws the net of a render's edges. [§ 5.2](#52-every-combination): every combination against every held walk. The enumeration turned up three the review had not named, each wrong today only once a `call_id` can return and each corrected by the net rule or the direction read, with no further mechanism: a loss, gain and loss of a seated helper (T3); a loss over a walk that was turned back (T4); and a return to a different stool (N3, T2, T7). F4, F5, F6 and the split fixtures |
| 3. The stalled-fold row is false | right: the record ends at the command's receipt, so it is too short or empty | [§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended)'s row is corrected and [§ 4](#4-the-stats-figures) lists it as the one exception to *every path agrees* |
| 4. `:received_at > left` and its test (the first version's S5; the number now names another test) have no ordinary route | right: its routes are a race nothing can force and an announced fault | deleted, with its row and its test. [§ 4](#4-the-stats-figures) says what the collector does with an inverted absence: it is an empty interval |
| 5. The first floor case contradicts its test | right. And the different stool is the common case, not the corner: helpers dropped together come back in the order of their commands | N3 and T2 are split by stool, F1a and F1b, F2a and F2b; [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render) says why the stool changes |
| 6. *Within 15 seconds* understates the count | right | *at least 5 of 20*, and why, in the summary and [§ 5](#5-the-floor); the appendix prints each quick return with what followed it |
| 7. Amendments missing | right. Two line numbers were also wrong (`plan-16106-helper-ceiling.md:167` and `:582` are `:173` and `:588`), and `Projector.php:286-298` began mid-comment | [§ 10](#10-amendments-to-the-ratified-documents): four more passages of the intern-species plan, the session-end passages of both design documents, `FLEET-STATE.md`'s rebuild sentences at three more places, item 13 of the floor's block; every line number printed again |

Rows 2 to 5 describe the second version. Round 2 below replaces what they say of a return to a
different stool, of the stalled fold, and of a record that ends before it starts.

**Round 2** (an independent design review limited to the second version's changes, head
`b342a98f`; the record is comment 24603 on card#16148). It found one blocking defect of the same
class as round 1's second, and the question it raised went to the operator in place of a third
patch. The answer is option `Old stool` (comment 24621). Each finding was checked against the code
before anything changed.

| Finding | What the check found | What changed |
|---|---|---|
| 1 (blocking). A helper that returns to a different stool cannot be drawn: the holder cancels the turned walk for its moved anchor, and the router has no route from one stool to another | right on both. The route run of [§ 14](#14-what-was-validated-and-what-was-not) reproduces the second: none of 336 stool pairs has a route | the return to a different stool is gone, not patched. A stool is kept while its helper's walk out is on screen ([§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render), K1 to K5), so a helper gained while that walk is held is gained into the stool it left, and the same section traces the holder's clause and the router for that walk. The walk between two stools, its fixtures and its seat default are deleted. The review's own route (two helpers dropped together, the second back first) is fixture F1b. What the answer does not reach, a full side table, is rows X1 and X2 and the first item of [§ 11](#11-product-questions) |
| 2. The *Today* cells of N3 to N6, and the same sentence in the summary, are wrong for a different stool | right: where today's lowest free stool is not the one the helper left, the holder cancels the walk and no second walker arrives | N3's cell and the summary say both outcomes and what decides between them |
| 3. *Differ by at most the length of the stall* is false when a stalled fold and an agent's outage coincide: the quiescence bound then finds the transition that dropped the helper | right. The fix the review named, skipping the quiescence `left_at` records, cannot be made by comparing instants: a transition row is stamped a moment after the close it belongs to (`StateRecompute.php:251` against `Sweep.php:505`), and a record does not say which close it undid | the cause is removed. `returned_at` is the fold's clock at the reopen, not the command's receipt ([§ 3.2](#32-the-trigger-and-each-condition)), so it is after the sweep's pass in every order, the bound cannot find the dropping quiescence, and a stalled fold is no longer an exception to *every path agrees* ([§ 4](#4-the-stats-figures)). The paragraphs on a record that ends before it starts shrink to one sentence with its one route. S11 |
| 4. § 5.2 omits the axis of a delta outside the cap | right | rows O1 to O5, and F9. Working them through showed that a gain outside the cap never finds its stool still kept |

**Round 3** (an independent design review of the merged third version, comment 24639), resolved in the
build of pull request 1:

| Finding | What changed |
|---|---|
| 1. *Kept* did not say whether a stool given away is still kept; read literally, two helpers share one | [§ 5.1](#51-the-rule-a-kept-stool-and-one-drawing-for-a-helpers-net-change-in-a-render) defines it once, less what is occupied; F8 is red without it |
| 2. N3's laptop was a `seat` leg in one place and no walk in another | it is a fade shaped like A24's, in N3, [§ 5.3](#53-what-changes-in-the-code) and F1a; the 3-D floor reads the fade's ends off the leg |
| 3. K2 and § 5.3 disagreed on a loss and a gain in one delta | the delta being applied counts, stated in K2 |
| 4. X1's reach, X2's chain and its stool, O4's *never*, the kinds of place a turn starts from | each reworded |

**Found by building it:** N7's *Today* cell, corrected; a walk that the render does not admit must not
count as a replacement ([§ 5.3](#53-what-changes-in-the-code)); two gains in one delta need an order
(K3's note).

**Found by building pull request 2:** the suite can hold the fold back while the sweep runs, so S11 is driven and not
written by hand. `turns_finished` ([§ 9](#9-what-could-falsify-this-and-what-is-deliberately-not-defended)) on S1's stream is
0 before and after the change where the agent's turn never ended, or ended with a background task still open. Where it
ended with none open the stream counted 20 before, one for each command the unseen helper finished, and 21 after a
rebuild; it counts 2 with the change, the drop and the stop, and 2 after a rebuild.

**Also changed in the third version, with no finding behind it:** the branch took `origin/dev` at
`b3e15b6f`; the citations of the files that moved were moved; the three ids `FLOOR.md` gives this
card moved up by one ([§ 7](#7-tests-and-proof)); and the three carried corrections left the build
because PupFuzz/mezzanine#834 made them ([§ 10](#10-amendments-to-the-ratified-documents)).

---

## Appendix A — the measurement

Three exports from the store, tab-separated, read at one instant (`:until`). They hold receipt
times, call ids and close sources, and no content. The second scans `calls` once; run it at low
priority. They are the `d.tsv`, `c.tsv` and `q.tsv` of `plan-16106-helper-ceiling.md` Appendix A.

```sql
-- d.tsv: every helper
SELECT 'D', seat_ref, call_id, IFNULL(parent_call_id,''), opened_received_at,
       IFNULL(closed_received_at,''), close_source
  FROM calls WHERE is_dispatch = 1 AND opened_received_at IS NOT NULL;
-- c.tsv: every command that names a helper
SELECT 'C', seat_ref, parent_call_id, opened_received_at, IFNULL(closed_received_at,''), close_source
  FROM calls WHERE parent_call_id IS NOT NULL AND opened_received_at IS NOT NULL;
-- q.tsv: every offline quiescence
SELECT 'Q', seat_ref, at FROM seat_state_transitions
 WHERE cause = 'offline_quiesce' AND at <= :until;
```

The program, run in the directory holding the three files. It replays, for each helper that ended
with a stop or a reporter close, the rule of this plan: the helper is dropped at its ceiling (60
minutes after its open or its last command) or at its agent's next offline quiescence, and is put
back by its next command.

```python
import collections, datetime as dt
def ts(s): return dt.datetime.strptime(s, '%Y-%m-%d %H:%M:%S.%f').timestamp() if s else None
def rows(path):
    for line in open(path):
        f = line.rstrip('\n').split('\t')
        if f[1] != 'seat_ref': yield f
D, starts, Q = {}, collections.defaultdict(list), collections.defaultdict(list)
for f in rows('d.tsv'): D[(f[1], f[2])] = dict(o=ts(f[4]), c=ts(f[5]), src=f[6])
for f in rows('c.tsv'): starts[(f[1], f[2])].append(ts(f[3]))
for f in rows('q.tsv'): Q[f[1]].append(ts(f[2]))
wire = {k: d for k, d in D.items() if d['c'] is not None and not d['src'].startswith('server_')}
days = (max(d['o'] for d in D.values()) - min(d['o'] for d in D.values())) / 86400
print('helpers %d, closed by their own stop or a reporter close %d, days %.1f' % (len(D), len(wire), days))
def life(k, d):
    """Each time the floor drops the helper and each time a command brings it back, under the rule of this plan."""
    st = sorted(t for t in starts[k] if d['o'] <= t <= d['c'])
    qs = sorted(q for q in Q[k[0]] if d['o'] < q < d['c'])
    on, due, since, i, ev = True, d['o'] + 3600, d['o'], 0, []
    while True:
        nxt = st[i] if i < len(st) else None
        if on:
            q = next((x for x in qs if x > since), None)
            drop = due if q is None else min(due, q)
            if drop < (d['c'] if nxt is None else nxt):
                on = False; ev.append(('offline' if drop == q else 'ceiling', drop)); continue
            if nxt is None: return ev
            due = nxt + 3600; i += 1
        else:
            if nxt is None: return ev
            ev.append(('return', nxt)); on, due, since = True, nxt + 3600, nxt; i += 1
n, h, waits, lines = collections.Counter(), collections.Counter(), [], []
for k, d in wire.items():
    ev = life(k, d)
    if not ev: continue
    n['helpers the server drops before their stop'] += 1
    n['helpers that come back once or more'] += any(w == 'return' for w, _ in ev)
    for (w, t), nx in zip(ev, ev[1:] + [('stop', d['c'])]):
        if w == 'return':
            n['returns'] += 1
            h['on the floor again after a return, to the next drop or the stop'] += (nx[1] - t) / 3600
            n['returns followed by the stop inside 1 s'] += nx[0] == 'stop' and nx[1] - t < 1
        else:
            n['drops at ' + ('an offline quiescence' if w == 'offline' else 'the ceiling')] += 1
            h['off the floor after a drop, to the return' if nx[0] == 'return' else 'off the floor after a drop, to the stop'] += (nx[1] - t) / 3600
            if nx[0] == 'return': waits.append(nx[1] - t)
    lines.append('   life %6.1f min: ' % ((d['c'] - d['o']) / 60) + ', '.join('%s at %.1f' % (w, (t - d['o']) / 60) for w, t in ev) + '; closed by ' + d['src'])
for key in sorted(n): print('   %-66s %d' % (key, n[key]))
for key in sorted(h): print('   %-66s %.1f h' % (key, h[key]))
waits.sort()
print('   seconds from a drop to the return: ' + ' '.join('%.0f' % w for w in waits))
print('   returns inside 15 s of the drop: %d of %d; inside 60 s: %d' % (sum(w < 15 for w in waits), len(waits), sum(w < 60 for w in waits)))
print('\n'.join(sorted(lines)))
quick = []
for k, d in wire.items():
    ev = life(k, d)
    for i, (w, at) in enumerate(ev):
        if w == 'return':
            nx = ev[i + 1] if i + 1 < len(ev) else ('stop', d['c'])
            quick.append((at - ev[i - 1][1], nx[0], nx[1] - at))
print('   each return inside 60 s of its drop, and what followed it:')
for gap, what, later in sorted(quick):
    if gap < 60: print('      %5.2f s after the drop; then the %s %.2f s later' % (gap, what, later))
```

What it printed on 2026-12-29, on exports read at 14:12 by the store's clock. The last seven lines
were added by the revision and printed from the same exports; the lines above them came out as
they had the first time:

```
helpers 10672, closed by their own stop or a reporter close 10646, days 14.1
   drops at an offline quiescence                                     11
   drops at the ceiling                                               12
   helpers that come back once or more                                19
   helpers the server drops before their stop                         22
   returns                                                            20
   returns followed by the stop inside 1 s                            8
   off the floor after a drop, to the return                          33.4 h
   off the floor after a drop, to the stop                            3.3 h
   on the floor again after a return, to the next drop or the stop    4.0 h
   seconds from a drop to the return: 5 5 9 9 9 41 80 80 98 440 1709 3019 3422 3599 8214 11935 17477 17492 20035 32641
   returns inside 15 s of the drop: 5 of 20; inside 60 s: 6
   life   34.3 min: offline at 34.3, return at 34.3; closed by subagent_stop_hook
   life   36.7 min: offline at 35.4, return at 36.7; closed by subagent_stop_hook
   life   36.7 min: offline at 36.6, return at 36.7; closed by subagent_stop_hook
   life   37.4 min: offline at 36.0, return at 37.4; closed by subagent_stop_hook
   life   40.1 min: offline at 39.4, return at 40.1; closed by subagent_stop_hook
   life   48.4 min: offline at 46.7, return at 48.4; closed by subagent_stop_hook
   life   60.6 min: offline at 44.4, return at 44.6; closed by subagent_stop_hook
   life   61.3 min: offline at 45.9, return at 46.1; closed by subagent_stop_hook
   life   73.2 min: offline at 16.2, return at 73.2; closed by reap_reporter_restart
   life   74.9 min: offline at 16.9; closed by reap_reporter_restart
   life   81.2 min: ceiling at 73.2, return at 80.6; closed by subagent_stop_hook
   life   89.2 min: offline at 73.3, return at 73.5; closed by subagent_stop_hook
   life   94.7 min: ceiling at 60.0, return at 88.5; closed by subagent_stop_hook
   life  181.4 min: ceiling at 168.3; closed by subagent_stop_hook
   life  191.2 min: ceiling at 63.5; closed by subagent_stop_hook
   life  191.6 min: ceiling at 60.0, return at 110.3; closed by subagent_stop_hook
   life  259.8 min: ceiling at 60.5, return at 259.4; closed by subagent_stop_hook
   life  324.9 min: ceiling at 187.2, return at 324.1; closed by subagent_stop_hook
   life  352.4 min: ceiling at 60.8, return at 352.4; closed by subagent_stop_hook
   life  416.4 min: ceiling at 125.1, return at 416.4; closed by subagent_stop_hook
   life  544.5 min: ceiling at 69.7, return at 129.7, ceiling at 194.2, return at 528.1; closed by subagent_stop_hook
   life  630.8 min: ceiling at 62.9, return at 606.9; closed by subagent_stop_hook
   each return inside 60 s of its drop, and what followed it:
       4.83 s after the drop; then the stop 0.13 s later
       4.83 s after the drop; then the stop 0.13 s later
       9.23 s after the drop; then the stop 912.49 s later
       9.23 s after the drop; then the stop 942.59 s later
       9.23 s after the drop; then the stop 962.69 s later
      41.07 s after the drop; then the stop 0.00 s later
```

**How this reads against `plan-16106-helper-ceiling.md`'s figures.** That plan counted 21 helpers
and 38.6 hours not shown; this export, read some hours later, holds one more dropped helper (the
line `life 191.6`), and 33.4 + 3.3 + 4.0 is 40.7 hours. That plan's 8.2 hours *at work after that,
not drawn* ran from a helper's first command after its drop to its stop. The line `life 544.5`
shows why this plan's figure is lower: that helper returned at minute 129.7, started commands for
under five minutes, and was silent again from minute 134 to minute 528. Under the rule it is on the
floor for 64.5 minutes after its first return and 16.4 after its second, not for 6.9 hours.
