# Plan — a helper waiting for a person keeps showing the wait until it is answered (card#16149)

**Status:** design, not built. It designs the answer the product owner gave on 2026-12-29 to Question B
of [`plan-16106-helper-ceiling.md`](plan-16106-helper-ceiling.md) § 11 (option `keep-showing-wait`,
recorded on card#16106, comments 24560 and 24562). It amends no ratified document here: every
amendment lands with the build ([§ 11](#11-the-documents-the-change-makes-wrong)). Revised once after
an independent design review, which judged the hold and the statement at the end of a wait sound and
found six things to correct ([§ 16](#16-what-the-review-changed)). Four product points are settled
here by rulings of the seat, each reversible by the operator
([§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)); nothing is left that waits for
the operator.

**Scope:** one card, two server pull requests ([§ 10](#10-the-build)). No reporter change, no wire field, no schema change, no migration, no
`schema_version` move, no `REPORTER_VERSION` move.

Citations are `path:line` at commit `3f4d1663` (`origin/dev` when this was written), with `server/` as
the root for code paths unless the path starts with another top-level folder. A line number is a
pointer: the named function, constant or section is the claim.

No figure here is a new measurement. Every figure about real helpers is quoted from
`plan-16106-helper-ceiling.md` § 4.3 and its Appendix A, a sample of the development sandbox's store
taken on 2026-12-29, **before** card#16008 was built. Re-run that appendix for today's figures.

---

## Summary for the operator

- **The rule.** While an agent's desk says it needs a person, the server takes none of that agent's
  helpers off the floor for being silent. The helper stays on its stool and the desk keeps its pennant
  until the wait ends. When the wait ends the helper has a fresh hour, like a helper that has just
  started a command.
- **Most of the ruling is already true.** Since card#16008 the desk itself keeps reading *waiting for a
  person* for as long as the request is open, and since card#16148 the reporter's 90-minute message
  closes no helper. One thing still ends the picture: the server's hour of silence, which takes the
  helper away while the desk still waits ([§ 2](#2-what-ends-the-picture-of-a-waiting-helper-today)).
- **The server does not pick "the" waiting helper.** Nothing it receives says which helper asked. So it
  keeps every helper of the waiting agent. One that is really working would have stayed anyway; one that
  stops still leaves at its stop.
- **The helper carries no sign of its own.** It sits on its stool with its laptop, as it does today in
  the first hour of a wait, and the desk's pennant and raised hand say a person is needed. Nothing new
  is drawn.
- **The helper follows the pennant.** Wherever the pennant comes down early or stays up late (the limits
  card#16008 states), the helper's hold ends or lasts with it. A helper whose pennant came down while it
  still waits leaves an hour later and comes back at its next command.
- **What takes a helper off the floor when its terminal is gone.** A terminal that is closed in the
  ordinary way ends the wait and closes the helper at once. A terminal that is killed leaves the desk
  saying *waiting for a person*, as it does today, until a session next starts on that seat or the seat
  is out of contact for 15 minutes; the helper now stays for as long as the desk says so
  ([§ 5](#5-how-the-wait-ends-in-every-sequence), [§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)
  ruling 3).
- **A restart of the seat's reporter no longer takes a waiting desk's helper away.** Updating the
  reporter restarts it, and a restarted reporter tells the server that every helper it knew has
  stopped. That is a guess. While the desk waits for a person the server now does not act on it
  ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)).
- **A seat that was out of contact comes back with its helper.** A seat out of contact for 15 minutes
  loses its helper, as today. When it comes back still waiting, the helper is back on its stool within
  a minute (pull request 2).
- **What is left of the restart, after the answer.** A helper whose reporter restarted during the wait
  stays for the wait and for an hour after it, and is then no longer drawn even if it works on, because
  the restarted reporter no longer says which helper its commands belong to. That is today's behaviour
  for any helper at a reporter restart, and it is the reporter's to change
  ([§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended)).
- **The Stats page counts the wait as time the helper was on the floor**, because it was. Its standing
  sentence is reworded.
- **Cost.** Server only: one extra read when a helper's hour comes up, one write an hour for each helper
  being kept, one write when a wait ends. The reporter is not touched, so it costs a seat nothing.

---

## 1. The rule, in the product's terms

A helper that needs a person's approval for a command stops and waits. Its agent's desk raises its hand
and stands a pennant. Today, an hour after the helper's last command, the helper walks to the elevator
and leaves, although the desk still says a person is needed and the helper is still there in fact.

**The rule: while a desk says it needs a person, none of its helpers leaves the floor for silence.**
The wait can last for hours. When it ends, by an answer or by anything else that ends it, each helper
that was kept has an hour from that moment, and from there the ordinary rule runs again: every command
it starts renews the hour, its stop takes it away, an hour of silence takes it away.

**Worked timeline 1: the ruling's own example.**

| Time | What happens | The desk | The helper |
|---|---|---|---|
| 14:00 | a helper asks for permission to run a command | *waiting for a person* from about 14:00:06 | on its stool |
| 15:00 | an hour with no new command | *waiting for a person* | **stays** (today: leaves) |
| 20:00 | a person approves; the command runs for a minute and finishes | the pennant comes down at 20:01 | on its stool, with an hour from 20:01 |
| 20:01 onward | the helper works on | *working* | stays for as long as it works |

**Worked timeline 2: two helpers out.** An agent has helpers A and B. A asks for permission at 14:00.
B is working and finishes at 14:20. B leaves at 14:20, because its stop is a fact and not a guess. A
stays until it is answered. Had B instead died silently at 14:20 with its stop lost, B would stay too
until the wait ends and for an hour after: the server cannot tell a dead helper from a waiting one, and
during a wait it now gives both the benefit of the doubt.

**Worked timeline 3: answered with "no".** The person refuses A's command at 20:00 and A's turn ends.
A's stop arrives and A leaves at 20:00. The pennant comes down with it.

## 2. What ends the picture of a waiting helper today

Each thing that could end it, read at `3f4d1663`.

| # | What | Where | Does it still fire during an open request? | What this change does |
|---|---|---|---|---|
| 1 | **The helper's hour of silence.** The fold gives a dispatch call a ceiling, `orphan_due_at`, of its last command's receipt plus 60 minutes; the sweep closes a row whose ceiling has passed as `server_orphan` | `Projector::toolStart()`, `app/Fold/Projector.php:641-643`; `helperStartedACommand()`, `:690-715`; `Sweep::orphanCloses()`, `app/Sweep/Sweep.php:289-333` | **yes.** `orphanCloses()` reads `calls` only and no attention fact. A waiting helper starts no command, so nothing renews it | **holds the helper** ([§ 3.2](#32-the-hold-in-the-sweep)) |
| 2 | The helper's own pending command reaches the ordinary 15-minute ceiling and is closed `server_orphan` | the same two places; `ORPHAN_ORDINARY_MS`, `Projector.php:59` | yes | nothing. The command is not a helper; closing it moves no drawing while the desk is `blocked`, and its real end still arrives as a late close |
| 3 | **15 minutes out of contact.** The sweep closes every open call of an offline seat as `server_offline`, and ends its sessions | `Sweep::quiesce()`, `Sweep.php:462-545` | **yes.** It leaves the request open (`:432-436`) and closes the helper. On the seat's return the desk reads `blocked` again; the helper comes back only at its next command (`FLEET-STATE.md:958-959`: *Its agent's return alone brings no helper back*), and a waiting helper starts none | pull request 2: the helper comes back when the seat does ([ruling 1](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)) |
| 4 | **The reporter's 90-minute silent-session end.** The flusher ends a session with no activity for 90 minutes | `fleet-reporter/fleet-reporter.js:5446-5467`, `expireOpenFacts()` | **not for the session that holds the request**: `if (ix.attention.has(sid)) continue;` (`:5455`). Since reporter `0.11.5` the request stays open until every agent that could be asking has moved on or a person types, so the skip now lasts the wait. It can still fire for another session of the seat, or after the request ended early | nothing. See the next row for why it no longer matters |
| 5 | **`Projector::sessionEnd()` closing the helper** at that silent end | `Projector.php:266-274` | **no, since card#16148.** For `end_reason: inferred_silence` the close leaves dispatch rows open, and it never resolved the request (`:327-337`, `isReporterInference()`, `:164-167`) | nothing |
| 6 | The request being cleared before the answer | card#16008: the server's exits are a session ending and a session starting after a kill (`SEAT_ACTIVITY_KINDS`, `Projector.php:75`; `resolveOnSeatActivity()`, `:378-396`); every other end is the reporter's (`dropFromWaits()`, `fleet-reporter.js:3397-3407`) | only in the cases `plan-16008-permission-wait.md` §§ 7.2 and 7.3 state | nothing. The helper follows whatever the request does ([§ 5](#5-how-the-wait-ends-in-every-sequence)) |
| 7 | **A reporter restart.** A restarted flusher closes every call older than itself, dispatches included, as `aborted` / `reap_reporter_restart` | `fleet-reporter.js:5196-5204` | yes. It is a close on the wire (`reapOne()`, `:2635-2649`); the reap touches calls only and not the request, which stays open (`plan-16008-permission-wait.md` § 5.3 sequence 10); `reap_reporter_restart` is not one of `ServerClose::GUESSES` (`app/Fold/ServerClose.php:21`), so nothing reopens the row; and the helper's later commands name no dispatch (`:3034-3038`) | **the server does not apply that close to a helper while the seat waits** ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)) |

**So three server rules break the ruling: row 1 in every long wait, row 7 whenever the reporter is
updated or restarted during one, and row 3 when the seat loses contact during one.** The desk half of the ruling needs nothing: `blocked` outranks every other activity
(`Derivation::activity()`, `app/Fold/Derivation.php:40-42`), and it is true while any request of the
seat is open (`SeatFacts::for()`, `app/Fold/SeatFacts.php:85-86`).

**What the brief's summary of the reporter got right, and what remains of it.** The 90-minute skip does
cover a waiting helper since card#16008, for the session the request is filed under. Which session the
harness names on the notice for a helper's prompt is not verified
(`plan-16008-permission-wait.md` § 3). It does not matter here: rows 4 and 5 show that a silent end of
any session now closes no helper and ends no request. No reporter change is needed.

## 3. The mechanism

### 3.1 Which helper is "the one waiting"

**The server keeps every helper of a seat that has a request open. It does not choose one.**

*Why it cannot choose.* The request on the wire names a call only when exactly one call was open in the
session (`openAttention()`, `fleet-reporter.js:3437-3449`), and in the sample that was 13 requests of 60
(`plan-16106-helper-ceiling.md` § 11.1). The reporter's `waits` (`waitsAtAsk()`, `:3353-3365`) is not
the asker either: it is every agent that *could* be asking, it changes as agents drop out or a second
ask joins, and none of those changes is sent (`attention_join` and `attention_drop` are journal records,
`:3432`, `:3401`).

*Why it does not need to.* The three kinds of helper a waiting seat can have:

| The helper is | With the seat-wide rule |
|---|---|
| the one waiting | kept, which is the ruling |
| working | never reaches its ceiling: each command renews it. The rule does nothing |
| stopped | closed by its stop, on the wire. The rule holds only rows that are open |
| dead, with its stop lost | kept until the wait ends, and an hour more. This is the cost ([§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended)) |

*Why by seat and not by session.* The desk's sign is by seat (`SeatFacts.php:85-86`), so "while the desk
says it needs a person" is a seat's fact. A session filter would also need the helper's session, and a
helper carried across a context clear keeps the `session_ref` of the session it was opened in
(`Projector.php:296-297`), which is not the one its prompt is raised in.

*In a plain example.* A desk has three helpers on its stools and a pennant up. Nobody can say from the
floor which of the three asked. All three stay. The one that finishes walks out when it finishes. When a
person answers, the pennant comes down and the other two carry on as on any day.

**No new wire field.** One was considered ([§ 3.5](#35-rejected-alternatives)): the existing data
answers the question the ruling asks, which is *does this desk still need a person*, and no field the
reporter could add answers *which helper asked*, because no hook tells the reporter that either
(`plan-16008-permission-wait.md` § 2.2).

### 3.2 The hold, in the sweep

In `Sweep::orphanCloses()` (`Sweep.php:289-333`), after the read of the rows that are due and before
anything is closed:

```
due = the seat's open calls whose orphan_due_at has passed          -- as today, now with is_dispatch
if due is empty: return                                             -- as today

if the seat has an open attention request:                          -- one read by ix_open (seat_ref, resolved_at)
    held = the dispatch rows among due
    UPDATE held SET orphan_due_at = :now + 60 min                   -- ORPHAN_DISPATCH_MS, Projector.php:61
    due  = due without held
    if due is empty: return

close due, as today
```

A held row is not closed, so the helper stays in `subagents[]`. Its ceiling moves to an hour from now.
The write is to one column that no client reads: it moves no member of the seat object, bumps no
`state_version` and sends no delta, like the fold's own renewal
(`plan-16106-helper-ceiling.md` § 8).

**Why the sweep writes the column and does not just skip the row.** The Stats job reads `orphan_due_at`
as the instant the floor let a helper go (`Collector::helpers()`, `app/Stats/Collector.php:284`,
`:308-312`). A row that was skipped and left with a ceiling in the past would be on the floor and
counted as gone. Moving the ceiling keeps the one meaning the column has: *the floor has this helper
until then, unless it is closed first*.

**The step is 60 minutes**, the constant the fold already uses, for one write an hour for each helper
that is being kept. A shorter step buys nothing: [§ 3.3](#33-the-end-of-the-wait-in-the-fold) sets the
ceiling again when the wait ends.

The write gets a home beside its neighbours in `ServerClose` (`app/Fold/ServerClose.php`), which
already owns what the server writes on a call with nothing from the seat behind it.

### 3.3 The end of the wait, in the fold

When a request is resolved **for the first time**, by the reporter's `attention.resolved`
(`Projector::attentionResolved()`, `Projector.php:1131-1181`) or by the server's own two exits
(`resolveRequests()`, `:404-423`, called for a session's end and for a session starting after a kill),
the fold gives the seat's helpers a ceiling of that event's receipt plus 60 minutes:

```sql
UPDATE calls
   SET orphan_due_at = :resolved_received_at + INTERVAL 60 MINUTE
 WHERE seat_ref = :seat_ref AND is_dispatch = 1
   AND orphan_due_at >= :request_opened_received_at
   AND (closed_at IS NULL
        OR (closed_at >= :request_opened_at
            AND close_source NOT IN ('server_orphan', 'server_offline')))   -- ServerClose::GUESSES
```

It is one function, called from the two places a request gets its first resolution, the same two that
already share `countLongWait()` (`:426-431`). `resolveRequests()` gains the event's `received_at` as a
parameter; today it is passed the seat-clock time only.

**What it is for.** Three things, and the third is the reason it is shaped as it is.

1. *No helper leaves just after the answer.* A request ends when the approved command **finishes**, not
   when it is approved: `dropFromWaits()` runs in the `PostToolUse` handler
   (`fleet-reporter/fleet-reporter.js:3184`), so the sweep's hold covers the command's whole run. What
   the hold does not cover is the moment after. Without this statement a helper kept through a long
   wait has whatever is left of the sweep's last hour, which can be a minute: its command finishes at
   20:01 with the held ceiling at 20:02, the helper thinks for three minutes before its next command,
   and it walks out at 20:02 and back in at 20:04.
2. *One rule for the hour.* The hour counts from the last thing the server heard about the helper. The
   end of a wait is such a thing: a command of that seat has just finished, a turn has just ended, or a
   person has just typed there.
3. *A rebuild reaches the same ceiling.* The sweep's write is not in the event log
   ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)).

**Each condition, and the ordinary route to the state it is there for.**

| Condition | The state | How it is reached | What happens without it |
|---|---|---|---|
| first resolution only | a request that is resolved twice | the server ends a request at a session's start and the reporter's own resolution then relabels it (`Projector.php:1154-1161`) | the helpers' hour is counted from the relabel, later than the floor's wait ended |
| `orphan_due_at >= :request_opened_received_at` | a helper whose ceiling had passed before the wait began | a helper dies at 13:00 and the sweep closes it at 14:00; a request opens at 18:00 and is answered at 18:30. Live, the row is closed and is not touched. On a rebuild the row is open, because a replay meets no server close | the rebuilt row gets a ceiling of 19:30 where the live one kept 14:00, and a Stats repair after a rebuild counts five hours the floor never showed |
| a row the seat closed during the wait is included | a helper that was kept past its ceiling and then closed by the seat before the wait's end was folded | (a) a person closes the terminal while it waits: the session's reap closes the helper, and the `session.end` that resolves the request follows it (`reapSessionBoundary()`, `fleet-reporter.js:2728-2734`); (b) helper A, kept past its ceiling, is refused and stops while the main agent, also recorded on the request, still has a command open: A's stop is sent, and the resolution only when that command closes. With A alone on the request the order is the other way: `SubagentStop` drops A from the request (`:3241`) before it closes A's dispatch (`:3259-3275`), so the resolution is folded first and finds the row open | live, the sweep had moved the ceiling past the close; rebuilt, the ceiling is still the one from before the wait and is *earlier* than the close. The Stats count a helper to the earliest of its ceiling and its close, so a repair after a rebuild would stop counting at the old ceiling |
| a row the **server** closed on a guess is left out | a helper the sweep let go during the wait | the seat is out of contact for 15 minutes while it waits; the sweep closes the helper `server_offline`; the seat returns and the person answers | the ceiling of a row that is off the floor moves by the length of the wait. `Collector::LOOKBACK_MS`'s proof rests on such a row's ceiling being within an hour of its close (`Collector.php:30-37`) |

**`closed_at >= :request_opened_at` guards no state.** It is there to bound what the statement reads:
with it, the closed-row arm is a range of `ix_open` on `calls` (`(seat_ref, closed_at)`) that starts
at the request, and without it the arm reads every closed call the seat has. Dropping it changes
nothing that is drawn or counted. A helper the seat closed before the request opened would get a later
ceiling, and the Stats count a helper to the earliest of its ceiling and its close, which is still the
close. So no planted defect can turn a test red on it, and none is listed; the build's measurement of
the statement ([§ 8](#8-the-reporter)) is what holds it. Both sides of the comparison are on the
seat's clock: a wire close writes its `event_time` (`Projector.php:729`), as the request's `opened_at`
is (`:1126`).

**No "later of the two" (`GREATEST`).** The new ceiling is the resolution's receipt plus 60 minutes.
Every other write to the column is an earlier receipt plus 60 minutes, or the sweep's clock plus 60
minutes at a pass before the resolution was folded. Only a fold running behind the sweep makes the
sweep's value the later one, by the fold's lag, and then the assignment moves the live row *to* the
value a rebuild reaches.

### 3.4 What a rebuild reproduces, and where it does not

`FLEET-STATE.md` § 6.6 requires a rebuilt seat to equal the incrementally folded one, and
`plan-16148-helper-comes-back.md` § 3.5 holds a helper's row to it, `orphan_due_at` included.

**The claim.** After a wait has ended, the live row and the rebuilt row of every helper that was open
at any moment of that wait hold the same `orphan_due_at` and the same close.

*Why.* Live, the sweep moved the ceiling of a kept helper in steps of an hour, and the fold then set it
to the resolution's receipt plus 60 minutes. Replayed, no sweep ran, so the ceiling stood where the
helper's last command left it, at or after the request's receipt; the same statement then sets the same
value. Both values on the right of the assignment come from the stored events: the request's
`opened_received_at` and the resolving event's `received_at`. For a helper the seat closed inside the
wait the statement moves the closed row on both paths. For a helper the server let go on a guess it
moves neither the live row nor anything the Stats read ([§ 6](#6-the-stats-page)).

**Where a replay does not reproduce what live did:**

1. **While a wait is still open.** A rebuild leaves each kept helper with the ceiling from its last
   command, which has passed. The row is open, and the next sweep pass holds it again and writes a new
   ceiling. Between the rebuild and that pass, at most `Sweep::CADENCE_S` seconds, the column says the
   helper is gone. A Stats run that collects in those seconds counts a held helper short by the bucket
   it reads; the run after it does not.
2. **A helper the server let go on a guess during a wait** differs as it does today
   (`plan-16148-helper-comes-back.md` § 3.5 item 2): the replay finds it open and the next sweep closes
   it again, or holds it if the wait is still open.
3. **A request whose `attention.request` was received before a helper's ceiling and folded after the
   sweep closed that helper.** Live the helper was closed `server_orphan` and stays out of the
   statement; replayed it is open and gets the new ceiling. It needs a helper silent for exactly an
   hour, a request from another agent of the seat in the same seconds, and a fold running behind. Not
   defended.
4. **The helper whose ceiling had passed, and that the sweep had not yet closed, when the request was
   folded.** The reverse of item 3, inside one sweep interval. Live the sweep holds it; replayed its
   ceiling is before the request and it is not renewed. Not defended.

### 3.5 Rejected alternatives

**The reporter says which helper waits** (a list of dispatch `call_id`s on `attention.request`). It
would let the floor mark one helper. It cannot be exact: no hook names the asker
(`plan-16008-permission-wait.md` § 2.2), so the list would be `waits`, which is "everyone who could be
asking". `waits` then changes with no wire event, so the server would need two new event kinds or would
hold a stale list. It is a `schema_version` question, a reporter release and a version skew to carry,
for a list that says no more than "this seat's open helpers" in the common case of one helper.

**The server works out the asker from what it holds**: the helpers that have a command opened before
the request and not closed by the seat. This is `waits` rebuilt on the server from `parent_call_id`. It
excludes a dead helper with no command open, which the seat-wide rule keeps. It misses a helper that
asks for input with no command open, and a helper whose pending command the reporter closed at a
restart. It costs a join over the seat's calls on each pass that finds a row due. The narrower set buys
only a shorter stay for a dead helper during a wait.

**The sweep skips a held row and writes nothing; the Stats job reads the requests.** The `calls` row
would be the same live and rebuilt with no rule at the end of a wait for that purpose. But the
collector would have to re-derive the hold from request intervals, in its select and in its arithmetic,
and the server stores no receipt time for a resolution (`attention_requests` has `resolved_at`, the
seat's clock, and no `resolved_received_at`:
`database/migrations/2026_08_26_000000_create_fold_tables.php:184-203`). Two readers of one rule, and a
new column.

**The fold removes the ceiling when a request opens and restores it when it ends**, with no sweep
change. A helper that starts after the request opened, asks, and joins the same request sends nothing
the server sees (`fleet-reporter.js:3429-3435`), so its ceiling would not be removed. Covering it means
every write of a dispatch's ceiling (the open, the spawn, each renewal) first reads whether the seat
has a request open: three write sites and a read on every helper command, against one read on the rare
pass that finds a helper due.

**Quiescence leaves a waiting seat's helpers open.** It would keep the helper through an outage with no
return to design. But a machine that is switched off while it waits never comes back, and its helper
would sit beside an offline desk for good, with the Stats cut at the quiescence transition and never
resumed (`Collector.php:305-312`). Quiescence is what takes a helper off the floor when the seat is
gone, and it stays as it is.

**A time limit on the hold** (say, a day). It would bound a helper kept beside a desk whose terminal was
killed. It contradicts the ruling's words (*even for hours … until the person answers*) and the
card#9527 ruling that a wait on a person does not expire, and it would take the helper away while the
desk still said a person was needed. [Ruling 3](#13-the-seats-rulings-and-what-is-left-for-the-product-owner) decides against
it and keeps its example.

**An `idle` report for a waiting helper**, so that it stops typing. The reporter reads an open command
as busy on purpose (`judgeSubagents()`, `fleet-reporter.js:5478-5493`); see
[§ 4](#4-what-the-helper-shows-on-the-floor).

### 3.6 A reporter restart while the desk waits

**The seat's ruling** ([§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner), ruling 4):
the operator's words *until the person answers* cover a reporter that restarts during the wait. The
helper stays.

**The route.** A helper asks at 14:00. At 15:00 someone updates the seat's reporter, the ordinary step
of `fleet-reporter/UPDATES.md` (`:18`: *install the new `fleet-reporter.js`, then restart the
flusher*). The new flusher closes every call older than itself (`fleet-reporter.js:5196-5204`), and for
a dispatch that is a `tool.end` and a `subagent.stop`, both `aborted` with
`close_source: reap_reporter_restart` (`reapOne()`, `:2635-2649`). Today the fold applies them
(`Projector::toolEnd()`, `Projector.php:769-775`; `subagentStop()`, `:923-925`), the helper leaves the
floor at 15:00, and the desk goes on reading *waiting for a person* until 20:00.

**That close is a guess.** The reporter did not see the helper stop; it restarted and no longer knows.
It says so in the value it sends.

**The rule.** In `Projector::toolEnd()` and `Projector::subagentStop()`: a close whose `close_source`
is `reap_reporter_restart`, for a dispatch row, **is not applied while the seat has an attention request
open.** The row keeps every column, the stamp the last-write rule compares included. The event is
stored like any other. The row's own state is not part of the test: the reporter reaps only calls its
index still holds as open (`reap()`, `:2651-2662`), so it sends no such reap for a helper whose stop it
has sent. One function makes the test, and both projections
call it, because the reap sends the pair.

| Condition | The route to the state it is there for | Without it |
|---|---|---|
| the seat has a request open | a reporter update on a seat that is not waiting for anyone | every restart leaves every helper the reporter had forgotten on the floor for an hour, working or dead, where today it leaves at once. That may be the better rule, but it is not this card's and it changes what every installer sees at every update |
| `close_source` is `reap_reporter_restart` | a helper reaped at its agent's turn end or session end during a wait (`reap_turn_boundary`, `reap_session_boundary`) | a helper the harness really ended stays beside the desk for the rest of the wait |
| the row is a dispatch | the helper's pending command, reaped by the same restart | an ordinary call the reporter gave up stays open; the 15-minute ceiling closes it anyway |
| both events of the pair | — | the `subagent.stop` alone closes the row (`Projector.php:923-925`) |

**It does not join `ServerClose::GUESSES`.** A member of that list is closed and then reopened by the
helper's next command. After a restart no command of the helper names its dispatch: the reporter's
index no longer holds it, so `parent_call_id` is null (`fleet-reporter.js:3034-3038`). Closing the row
and waiting for a command that cannot arrive would lose the helper as today.

**What the floor shows, step by step.**

| Time | What happens | The desk | The helper |
|---|---|---|---|
| 14:00 | the helper asks | *waiting for a person* | on its stool |
| 15:00 | its hour passes; the reporter is updated and restarts | *waiting* | on its stool: the sweep holds it and the fold does not apply the reap |
| 20:00 | the person approves; the command runs | *waiting* | on its stool |
| 20:01 | the command finishes. The restart was more than 15 minutes ago, so the reporter no longer holds the command's id and the request stays open until the helper's turn ends or a person types (`plan-16008-permission-wait.md` § 7.1, *an approval after a flusher restart*) | *waiting*, though answered: that plan's stated limit | on its stool while it works |
| 21:30 | the helper stops. Its `SubagentStop` ends the request; it finds no dispatch to close (`subagent_stop_unmatched`, `fleet-reporter.js:3257`) | the pennant comes down | on its stool for one more hour, then leaves at its ceiling |

Where the approval comes within 15 minutes of the restart, the command's finish is matched by its
tombstone and ends the request at once. The helper then has an hour. Its later commands do not renew
it, so it leaves at the end of that hour even if it is still working, and is not drawn again.

**So the helper is drawn for the whole wait, which is the ruling, and wrongly for at most an hour around
its real end:** an hour too long when it stops inside the hour, and not at all for any work after it.
That second part is what a reporter restart does to every helper today
(`plan-16106-helper-ceiling.md` § 3, *Across a reporter restart*); this plan does not change it.

**When the helper is in fact dead.** A reboot kills the harness and restarts the flusher, which sends
the same reap. **Nothing on the wire tells the two apart:** both come from the one call at
`fleet-reporter.js:5203` with the same reason and source, and the events `reapOne()` builds carry no
field about the machine or the harness (`:2638-2647`). The lock's boot-relative start ticks
(`acquireLock()`, `:4072-4081`) stay on the seat. So the server treats both as *may be alive*. After a
reboot the reporter still holds the request (a restart reaps calls and no request;
`plan-16008-permission-wait.md` § 5.3 sequence 10), the desk reads *waiting
for a person* until a session starts on the seat, and the dead helper stays with it and for an hour
after. That is the killed terminal of [§ 5](#5-how-the-wait-ends-in-every-sequence) row 8 and the same
ruling ([§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner), ruling 3). If the reboot
kept the seat out of contact for 15 minutes the sweep closed the helper meanwhile, and pull request 2
puts it back at the seat's return, for the same reason.

**A machine waking from sleep.** The reviewer inferred that a wake can start a second flusher, which
would reap the helper. Read from the code, the route exists and is a race. `maybeRespawnFlusher()`
(`fleet-reporter.js:3523-3533`) starts a flusher when the lock's file time is more than 90 seconds old
(`K.LOCK_STALE_MS`), and `acquireLock()` (`:4087-4095`) takes a lock that old from its holder. After a
sleep longer than 90 seconds the lock is that old until the resumed flusher's next pass renews it
(`renewLock()`, `:4107-4110`). A hook of the seat that runs in that gap (`hookMain()` and
`deliverMain()` both call the respawn, `:3646`, `:3664`, `:3687`) starts a second flusher; it takes the
lock and reaps every call older than itself, and the first stops when it next checks who owns the
spool (`assertOwner()`, `:4032-4038`). A waiting
helper fires no hook, so it needs another agent of the seat to act in the gap, or the seat's
supervisor to run in it. **Not driven, and the gap was not measured.** With the rule above the outcome
is the same either way: the reap is not applied while the desk waits.

**What a rebuild reproduces.** The same row. Whether a request is open when the reap is folded depends
only on the events before it, in the order a replay reads them, so the replay skips the same close.

**What the Stats count.** What the floor showed: the helper through the wait and to its ceiling an hour
after it. No absence is recorded, because the helper never left.

**Rejected: a reporter that keeps the helper bound across its own restart.** It would also draw the
helper while it works after the answer, which the rule above does not. It is a reporter change with a
design of its own: the restart reap exists because a restarted flusher cannot tell which calls of its
index are alive, and a dispatch kept in the index after a reboot is never closed by anything on the
seat. The ruling does not need it, so it is not designed here. It is reported in
[§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended) for its owner.

## 4. What the helper shows on the floor

**Nothing new is drawn.** A helper that is kept is an element of `subagents[]` like any other
(`SeatFacts::openSubagents()`, `SeatFacts.php:448-462`), so it is drawn as today: on its stool at the
side table, with its laptop, typing (`FLOOR.md` § 6.2, A23, `:3905`). It types because the reporter
holds its command open and so reports it `working` and never `idle`, which is what it does today in the
first hour of a wait. The desk says the rest: the raised hand, the marker and the pennant
(`FLOOR.md` § 5.1, *the pennant*, `:2989-3024`; § 6.2, A7).

`FLOOR.md` already states this choice and its alternative, in § 14, Q1 (`:15022-15029`): *a subagent
waiting on a permission prompt … keeps typing, and the seat's own `blocked` is what says a human is
awaited at that desk. … if the operator wants a waiting intern to stop typing too, that is an
intern-level `blocked` — a third member, a separate ask*. This plan keeps that position, for one more
reason found here: the server cannot say which helper waits
([§ 3.1](#31-which-helper-is-the-one-waiting)), so a sign on one helper of several would be a guess.
[Ruling 2](#13-the-seats-rulings-and-what-is-left-for-the-product-owner) records the choice and its alternative.

**The lobby's long-call flag stays on for the wait.** The directory plaque, the roster and the notice
board flag a dispatch open for more than ten minutes (`FLOOR.md` § 12, *Long-call threshold*, `:13485`).
A kept helper is such a dispatch, so *has had a helper out for …* counts the whole wait. That is
Question C of `plan-16106-helper-ceiling.md` § 11, answered `keep-flag`.

## 5. How the wait ends, in every sequence

One rule reads every row: **the helper is kept while the pennant is up, and has an hour from the moment
it comes down.** *Leaves at its hour* below means: if it starts no command in that hour, the sweep
closes it, and its next command brings it back (card#16148).

| # | What a person does, or what happens | The desk | The helper |
|---|---|---|---|
| 1 | answers **yes**; the command runs and finishes | the pennant comes down when the command finishes, or later if another agent of the session still has something open (`plan-16008-permission-wait.md` § 5.3, sequences 1 and 4) | kept until then; an hour from then; works on |
| 2 | answers **no**, and the helper's turn ends | the pennant comes down at the helper's stop | leaves at its stop |
| 3 | answers **no** and types what to do instead in the prompt's comment field; the helper carries on | the pennant stays until that helper's turn ends or a person types in the terminal (sequences 6b and 8) | on its stool throughout; it is working, and each command renews it anyway |
| 4 | types an instruction into that terminal | the pennant comes down | an hour from then. If its prompt is in fact still waiting (sequence 24), it leaves at its hour and comes back at its next command |
| 5 | ends the session in the ordinary way (exit, logout) | the wait ends with the session | closed on the wire by the session's reap, at once |
| 6 | clears the context (`/clear`) | the wait ends with the old session | carried to the new session by the reporter, still open; an hour from then |
| 7 | closes the terminal and the harness reports the session's end | as 5 | as 5 |
| 8 | **the terminal is killed and nothing is reported** | *waiting for a person*, as today, until row 9 or 10 | **kept for as long as the desk says so** |
| 9 | then: a session starts on that seat (`startup`, `resume` or `fork`) | the wait ends (`resolveOnSeatActivity()`, `Projector.php:378-396`) | an hour from then, then leaves. A dead helper is drawn for that hour |
| 10 | then, or instead: the seat is out of contact for 15 minutes (the machine is off, asleep or cut off) | *offline* | leaves, closed `server_offline` (`Sweep::quiesce()`). A machine that never returns never shows it again |
| 11 | then, or instead: the machine reboots, which restarts the seat's reporter | *waiting for a person* still, until row 9 | **kept**: the reap is not applied while the desk waits ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)). If the reboot took 15 minutes, row 13 |
| 12 | the reporter restarts while the harness and the helper live on (an update) | *waiting for a person* still | **kept** ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)), and for an hour after the wait ends; then it leaves, working or not |
| 13 | the seat goes out of contact for 15 minutes and comes back, still waiting | *offline*, then *waiting for a person* again | leaves at the 15 minutes; between pull requests 1 and 2 it is back only at its next command, which follows the answer. With pull request 2 it is back within a minute of the seat's return ([ruling 1](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)) |
| 14 | the seat goes out of contact for less than 15 minutes | *stale*, then *waiting* again | kept: the hold reads the request, not the link |
| 15 | a second terminal starts on the seat while the first waits (`plan-16008` § 7.2, accepted) | the pennant comes down, though the prompt waits | an hour from then, then leaves; back at its next command. The first terminal's next prompt follows a command of the helper's, so the helper is back before the pennant is |
| 16 | a scheduled task fires in the terminal, or the harness submits a prompt the reporter does not recognise (§ 7.2) | the pennant comes down | as 15 |
| 17 | the guessed close, the failed turn, the restart that forgets helpers (§ 7.2) | the pennant comes down | as 15, for a helper still open |
| 18 | a command that never reports its end keeps the request open after the answer (§ 7.1) | the pennant stays until that agent's turn ends or a person types | kept for as long, which changes nothing for a helper at work |
| 19 | the resolution is lost on its way to the server, or one of the races of § 7.3 leaves the server's request open | *waiting* until the session ends or a session starts on the seat | kept for as long |
| 20 | a seventeenth session evicts the waiting one (§ 7.3) | unchanged by this plan | closed on the wire by that eviction's reap |

**What takes a helper off the floor after its terminal was closed**, gathered from the rows: the
session's own end (5, 7); or, for a terminal killed with nothing reported, the next session that starts
on the seat and the hour after it (9). The seat going out of contact for 15 minutes takes it off too
(10), until the seat is back and still waiting (13). **Nothing else does**, and a reporter restart no
longer does (11, 12). A seat whose terminal was killed and on which nobody starts a session again shows
a waiting desk and its helper until somebody does. The desk already behaves so
(`plan-16008-permission-wait.md` § 7.1, last row, and § 4.3's fix N, rejected for leaving a sign nobody
can clear); this plan makes the helper share that limit and adds no second clock
([ruling 3](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)).

Whether closing a terminal's window makes the harness report the session's end (row 7) or not (row 8)
is **unverified**; both rows are designed.

## 6. The Stats page

**The collector does not change.** `Collector::helpers()` (`Collector.php:276-322`) counts a helper from
its open to the earliest of its ceiling, its close and its agent's first `offline_quiesce` transition
after it was last put on the floor, less each recorded absence. A kept helper's ceiling is always ahead
of the clock while the wait lasts ([§ 3.2](#32-the-hold-in-the-sweep)) and an hour past the wait's end
after it ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)), so the helper is counted through the wait,
which is what the floor showed.

**Every path agrees** (`plan-16028-stats.md` § 5.2's four):

- *A scheduled run during the wait* reads a ceiling in the future and counts the helper to the end of
  its stretch. The one moment the ceiling is behind the clock is between its passing and the next
  sweep pass, at most `Sweep::CADENCE_S` seconds, and a run collects only up to a minute ago
  (`plan-16148-helper-comes-back.md` § 4).
- *A repair, or a first fill, after the wait* reads a ceiling of the wait's end plus an hour, or the
  helper's close if that is earlier: the same spans.
- *A rebuild, then a repair* reads the same row ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)),
  with the one window of its item 1.
- *The return is never behind the collected position*: no return is involved. A kept helper has no
  `helper_returns` row, because it never left.

**The purge's hold** (`Collector::LOOKBACK_MS`, `Collector.php:30-37`): the value stays. Its reason is
that a helper the server closed early has a ceiling less than one hour after that close. The sweep's
hold writes a ceiling of at most one hour ahead, and [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s
last condition keeps the end of a wait from moving the ceiling of a row the server closed on a guess.
So the reason still holds; its docblock gains the sentence.

**The standing line** (`resources/views/stats.blade.php:52`, and `plan-16028-stats.md` § 10.2,
`:1092-1096`). Its second sentence, *A helper that says nothing for an hour, or whose agent is cut off
for 15 minutes, leaves the floor until its next command.*, becomes false for a helper whose agent is
waiting for a person. It becomes:

> A helper that says nothing for an hour leaves the floor until its next command, unless its agent is
> waiting for a person. A helper whose agent is cut off for 15 minutes leaves until its next command.

With pull request 2 the second of these gains *, or until its agent is back and still waiting for a
person*. The other sentences of the line stand. No test pins the wording
(`grep -rn "leaves the floor until" server/tests` prints nothing).

**History already collected stays as recorded**, under the ruling `plan-16028-stats.md` § 16 records.
The helper line steps up by the hours of waiting on the day of the deploy; on the sample that is at
most 18.1 hours in 14.1 days (`plan-16106-helper-ceiling.md` § 11's table, first row). The line's
sentence *Older figures count a helper for at most its first 60 minutes* does not cover this step and
is not widened for it: nothing on a site records when it took the change, which is why that sentence
carries no date.

## 7. A seat on a reporter older than `0.11.5`

Stated as a limit; nothing is built for it.

An older reporter ends a request at the session's next finished command and at every prompt, the
harness's own included (`plan-16008-permission-wait.md` § 6, the *old / new* row). So on such a seat the
pennant comes down early, usually within minutes, and the helper follows it: an hour from that moment,
then it leaves, and it is back at its next command. That is today's picture with the helper's leaving
moved a little later. The desk then reads *working* and *unsure* as
`plan-16106-helper-ceiling.md` § 11 describes. The seat already shows `update_required`.

## 8. The reporter

**No reporter file changes**, so there is no cost to state for it: the hooks and the flusher run the
code they run today. `REPORTER_VERSION` stays `0.11.5` (`fleet-reporter/fleet-reporter.js:73`), and
`fleet-reporter/UPDATES.md` gains nothing.

**Server cost.** *The sweep:* `orphanCloses()` already returns early on a seat with nothing due
(`Sweep.php:298-300`). The new read, whether the seat has a request open, runs below that return, so it
runs only on a pass that finds a call due, and is one lookup by `ix_open` on `attention_requests`
(`(seat_ref, resolved_at)`). The write is one row for each helper kept, once an hour. *The fold:* one
`UPDATE` when a request is first resolved. It reads the seat's open calls and the calls the seat closed
since the request opened, through `ix_open` on `calls` (`(seat_ref, closed_at)`), and writes the
dispatch rows among them. After a wait of hours on a busy seat that range is every command the seat
finished meanwhile. **Not measured**: the statement has not been run against MariaDB, and the build
measures it on a seat with a six-hour wait's worth of closed calls before it is called done. *The restart rule:*
one lookup by `ix_open` on `attention_requests` for each `tool.end` or `subagent.stop` that carries
`reap_reporter_restart`, which a seat sends once for each open call at each reporter restart, and
nothing on any other event.

## 9. Tests and proof

Every helper stop is the pair the reporter really sends, and every test keeps the agent's heartbeats
going, one a minute, as `plan-16106-helper-ceiling.md` § 7 requires of the tests it lists. A wait is an
`attention.request` six seconds after a helper's `tool.start`, the shape the sample shows.

**Pull request 1.** A new class beside `AHelperStaysForAsLongAsItIsHeardFromTest`, and additions to
`StatsCollectionTest`.

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| T1 | A waiting helper stays | a helper's command, then a request; the sweep each minute for six hours: the row is open throughout, `subagents_open` is 1, the seat renders `blocked`, the dispatch row never reads `server_orphan`, `helper_returns` is empty | delete the hold: `server_orphan` at minute 60 |
| T2 | The wait's end gives one fresh hour | at six hours the command's `tool.end` and `attention.resolved(granted)`: `orphan_due_at` equals that event's receipt plus 60 minutes to the millisecond; with nothing more, the row is open a minute before that and closed `orphan_timeout` one pass after | delete [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s statement: the ceiling is the sweep's. Hold on every pass regardless of a request: the row is still open |
| T3 | Only that seat's wait holds | two seats; a request open on the first: a silent helper of the second leaves at 60 minutes | drop `seat_ref` from the hold's read |
| T4 | Only helpers are held | during the wait the helper's pending command is closed `server_orphan` at 15 minutes, as today, and the dispatch stays | drop the dispatch filter from the hold: the command is open at minute 16 |
| T5 | Several helpers | A asks; B works and stops at minute 20; C says nothing: B's row closes at its stop, A and C are open at six hours, and C closes an hour after the wait ends | hold only the request's `call_id`: with two calls open it is null and A leaves at minute 60 |
| T6 | Every end of a wait | by a data provider over the ends: the reporter's `granted`, `human_input` and `denied`; a `session.end` that carries the dispatch; a `session.start` with `startup`. After each, the ceiling is that event's receipt plus 60 minutes. Then the reporter's resolution relabels a request the server ended: the ceiling does not move again | call the statement from `attentionResolved()` only: the two server ends fail. Drop *first resolution only*: the relabel moves it |
| T7 | A rebuild agrees | after `mezzanine:rebuild`. Legs (a), (b1) and (b2) compare every column of the helper's row. **(a)** a six-hour wait, then commands, then the stop. **(b1)** a six-hour wait ended by the terminal closing: the reap pair for the helper (`aborted`, `reap_session_boundary`), then the `session.end`, which is what resolves the request. **(b2)** helper A and the main agent's own command are both open at the ask; six hours on A's stop pair arrives (`subagent_stop_hook`), and the reporter's `attention.resolved` only later, when the main agent's command closes. In both the stop is folded before the resolution, with no command between. **(c)** a helper that died an hour before the request opened, closed by the sweep. Leg (c) compares **`orphan_due_at` only**: live the row is closed `server_orphan`, and a replay meets no server close (`RebuildCommand::reset()` deletes `calls` and replays events, `app/Console/Commands/RebuildCommand.php:229-244`), so the rebuilt row is open with the default `close_source`, as [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 2 says. The ceiling is the one column of that row the statement could move | restrict the statement to open rows: the rebuilt ceiling of (b1) and (b2) is the old one. Drop `orphan_due_at >= :request_opened_received_at`: leg (c)'s rebuilt ceiling runs on |
| T8 | A helper the server let go is not moved | the seat sends nothing for 16 minutes during the wait and the sweep closes the helper `server_offline`; the seat returns; the request is resolved: the closed row's `orphan_due_at` is unchanged | drop the `close_source` condition |
| T9 | The Stats count the wait, by every path | T7's legs (a), (b1) and (b2) under `assertEveryPathHolds()` (`tests/Feature/Stats/StatsCollectionTest.php:291`): `helper_ms` is the whole time on the floor after the scheduled runs, a repair, a rebuild with a repair, and a first fill | make the sweep skip a held row without writing: the scheduled path counts one hour. Restrict the statement to open rows: the rebuild path of (b1) and (b2) differs |
| T10 | A seat that is late, not gone, keeps its helper | the helper's hour passes while the agent has sent nothing for ten minutes: heartbeats stop at minute 52 and resume at minute 62, so the seat is `stale` and never `offline` when the sweep finds the row due. The row is open throughout ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 14) | hold only on a seat whose link is `live`: the row reads `server_orphan` at minute 60. T1 to T9 keep the heartbeats going and would pass with that defect |
| T11 | Two terminals, two waits | one seat, two sessions, a request open in each and a silent helper in each; the first request is resolved at two hours and the second at six. After the first resolution both helpers have a ceiling of that receipt plus 60 minutes and the seat is still `blocked`; at three hours both rows are open, held by the second request; after the second resolution both have that receipt plus 60 minutes | end the hold at the seat's first resolution, or read only the newest request: both rows read `server_orphan` at three hours |
| R1 | A reporter restart does not take a waiting desk's helper | [§ 3.6](#36-a-reporter-restart-while-the-desk-waits)'s route: a helper's command, the request, an hour of sweeps, then the restart's pair for the dispatch (`tool.end` with `match: reap`, and `subagent.stop`, both `aborted` / `reporter_restart` / `reap_reporter_restart`) and its `tool.end` for the pending command: the dispatch row is open with every column as before, `subagents_open` is 1, the seat is `blocked`; the command's row is closed. Five hours on the reporter's `attention.resolved` arrives, and the ceiling is that receipt plus 60 minutes | delete the rule: the row is `aborted` at the restart. Make the test in `toolEnd()` only: the `subagent.stop` closes it |
| R2 | Not without a wait | the same pair on a seat with no request open: the row closes `aborted`, `reap_reporter_restart`, as today | drop *the seat has a request open* |
| R3 | Not another reap | during a wait, the pair with `reap_turn_boundary`, and again with `reap_session_boundary`: the row closes | apply the rule to every `match: reap` |
| R4 | A helper the server let go is not overwritten by the reap | the seat is silent for 16 minutes during a wait and the sweep closes the helper `server_offline`; then the restart's pair is folded with no heartbeat before it: the row still reads `server_offline` | limit the rule to open rows: the row reads `reap_reporter_restart` (the newer write wins, `Projector.php:810-815`), which pull request 2 could never put back. This order needs a first request that does not lead with a heartbeat; whether a restarted flusher's first request always carries one was not checked ([§ 15](#15-what-was-validated-and-what-was-not)) |
| R5 | A rebuild and the Stats agree | R1's events under T7's comparison and under `assertEveryPathHolds()` | delete the rule: every path counts the helper to the restart and not to the end of the wait |
| — | `test_a_helper_that_falls_silent_leaves_sixty_minutes_after_its_last_command` and `test_job_2_an_open_call_is_closed_at_its_materialized_orphan_due_at` | unchanged and still green: the control that a helper with no request open keeps today's rule | — |

Each new test is seen red on its planted defect before the build is called done, and the build's report
says so for each.

**Existing tests that plant defects in the code this touches**, to run with it:
`tests/Feature/Sweep/SweepJobsTest.php` (job 2), `AHelperStaysForAsLongAsItIsHeardFromTest.php`,
`AHelperTheServerLetGoComesBackTest.php` and `EveryServerCloseWritesItsOwnValuesTest.php` in the same
folder; `tests/Feature/Fold/At5BlockedTest.php` (every exit of `blocked`),
`At10RebuildEqualsFoldTest.php` and `At11OutOfOrderTest.php`; the helper tests of
`tests/Feature/Stats/StatsCollectionTest.php` (`:125-224`); and
`tests/Feature/Feed/At16ServerClosesWriteNoWireEventsTest.php` and `FeedSurfaceTest.php`, which hold
that a server close and a ceiling write send nothing they should not.

**The first real use** (a synthetic test is not it). On the sandbox after the deploy, on a seat that
prompts, with a helper's prompt left unanswered for more than an hour:

```sql
SELECT c.call_id, c.opened_received_at, c.orphan_due_at, a.opened_received_at AS asked
  FROM calls c
  JOIN attention_requests a ON a.seat_ref = c.seat_ref AND a.resolved_at IS NULL
 WHERE c.is_dispatch = 1 AND c.closed_at IS NULL
   AND a.opened_received_at < NOW(3) - INTERVAL 61 MINUTE;
```

Before the change this prints nothing for a helper whose last command is more than an hour old. After
it, it prints the helper, and that helper is on its stool beside a desk with a pennant. **The
development fleet runs without prompts** (`plan-16008-permission-wait.md` § 2.4), so this needs a
person at an interactive terminal; until it is done the change is proven by its tests only, and the
build's report says so.

**Acceptance tests in the documents.** `FLEET-STATE.md` gains one, **AT-D2-38** (*a helper stays while
its desk waits for a person*), whose build, green and reds are T1 to T8, T10, T11 and R1 to R4. 38 is the next free number at
`3f4d1663` (`grep -n "^### AT-D2-" docs/design/FLEET-STATE.md | tail -1` prints 37). `FLOOR.md` gains
none: nothing new is drawn, and AT-D3-46, the next free one there, is not taken.

## 10. The build

| # | Pull request | After | What it proves |
|---|---|---|---|
| 1 | **The server keeps a waiting desk's helpers.** The hold in `Sweep::orphanCloses()`; the statement at a request's first resolution; the reporter-restart rule of [§ 3.6](#36-a-reporter-restart-while-the-desk-waits); T1 to T11 and R1 to R5; AT-D2-38; the amendments of [§ 11](#11-the-documents-the-change-makes-wrong) marked 1; the Stats standing line; the changelog note | nothing | a helper that waits six hours for a person is on the floor and in the Stats for six hours, beside a desk that says so, and a silent helper of a desk that is not waiting still leaves |
| 2 | **A waiting desk's helper comes back when its seat does.** Built on the seat's ruling 1. The trigger of [§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner), its tests U1 to U8, the amendments marked 2 | pull request 1 | a seat that was out of contact and returns still waiting shows its helper again within a minute |

Pull request 1 is one change because the hold without the statement loses a helper just after the
answer, the statement without the hold has nothing to end, and the hold without the restart rule leaves
the ordinary reporter update taking the helper away. It may run beside anything that does not edit
`Sweep::orphanCloses()`, `Projector::attentionResolved()`, `resolveRequests()`, `toolEnd()` or
`subagentStop()`. Pull request 2 depends on the restart rule: without it a reap that follows the first
heartbeat closes the helper the heartbeat put back. A change that
lands first and takes a decision row or an acceptance-test number moves this one to the next.

No reporter pull request, no floor pull request, no migration.

**Deploy.** The server only, by the ordinary procedure. A helper that was dropped while waiting before
the deploy stays closed until its next command, as card#16148 has it; nothing is stranded.

## 11. The documents the change makes wrong

None is amended here. **1** lands with pull request 1, **2** with pull request 2.

| Document | Passage | Change | PR |
|---|---|---|---|
| `FLEET-STATE.md` § 4.4 | the `blocked` state's rows | a sentence: while a request is open the sweeper closes none of the seat's dispatch calls at their ceiling | 1 |
| `FLEET-STATE.md` § 4.6 | the table's row *open call, dispatch* (`:854`) | gains: *not while the seat has an attention request open; the first resolution of a request sets the ceiling to its receipt plus 60 min* | 1 |
| `FLEET-STATE.md` § 4.6 | *Its agent's return alone brings no helper back* (`:959`) | gains the exception: a seat that returns with a request still open | 2 |
| `FLEET-STATE.md` § 4.7 | the row *orphan close, 15 / 60 min* (`:1024`) and *The materialized due-time* | the due-time is written by the fold, **and moved forward by the sweeper while the seat waits for a person**; it is still never computed at the close | 1 |
| `FLEET-STATE.md` § 6.5 | the projections of `attention.resolved`, `session.end` and `session.start` | each gains [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s statement, with its conditions | 1 |
| `FLEET-STATE.md` § 6.5 | the projection of `reporter.heartbeat` | gains the return of [§ 13](#13-the-seats-rulings-and-what-is-left-for-the-product-owner) ruling 1 | 2 |
| `FLEET-STATE.md` § 4.6 | the paragraph under the table (`:864-867`): *A helper's ceiling is renewed by the fold … the sweeper's write is the same for both* | the sweeper now writes a ceiling too, on a seat that waits; and its close is withheld there | 1 |
| `FLEET-STATE.md` § 4.7 | *The materialized due-time* (`:1031`) | the same second writer | 1 |
| `FLEET-STATE.md` § 6.4 | the `orphan_due_at` column comment (`:1975-1976`): *materialized by the fold* | gains *and moved forward by the sweeper while the seat waits for a person; set again when a request is first resolved* | 1 |
| `FLEET-STATE.md` § 6.5 | the projection of a helper's command (`:2933`) | unchanged in what it does; a sentence that it is no longer the only renewal | 1 |
| `FLEET-STATE.md` § 6.5 | the projections of `tool.end` and `subagent.stop` | each gains [§ 3.6](#36-a-reporter-restart-while-the-desk-waits)'s rule | 1 |
| `FLEET-STATE.md` § 12 | *Purge hold behind the stats position* (`:8081`) | its derivation gains [§ 6](#6-the-stats-page)'s sentence | 1 |
| `FLEET-STATE.md` § 6.6 | *A helper that came back is reproduced* (`:3276-3284`) | gains [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)'s claim and its four exceptions | 1 |
| `FLEET-STATE.md` § 6.7 | the purge hold's reason | one sentence: the hold writes at most an hour ahead | 1 |
| `FLEET-STATE.md` § 8.2.1 | `subagents_open`: *A helper leaves after 60 minutes of silence* (`:4494`) | gains *unless its seat waits for a person* | 1 |
| `FLEET-STATE.md` § 11 | — | new AT-D2-38 ([§ 9](#9-tests-and-proof)) | 1 |
| `FLEET-STATE.md` § 12 | *Orphan timeout, dispatch call* (`:8062`) | gains the hold | 1 |
| `FLEET-STATE.md` § 13 | decision 21 (`:8190`, *The ceiling is materialized on the row by the fold*); a new row, **71** at `3f4d1663` | 21 gains the sweeper's write. 71: *a seat that waits for a person keeps its helpers*, with [§ 3.5](#35-rejected-alternatives)'s alternatives | 1 |
| `FLEET-STATE.md` Appendix A | row S15 (`:8672`) | gains *held while the seat waits for a person* | 1 |
| `EVENT-SCHEMA.md` § 12.5 | the row *Orphan timeout, `Task` (subagent) call* (`:7096`) | gains: the server does not apply it while the seat has an attention request open | 1 |
| `EVENT-SCHEMA.md` § 14 | *Orphan timeout, `Task`* (`:8821`) | the same clause | 1 |
| `EVENT-SCHEMA.md` § 8.6 | the row *a call open past its orphan timeout* (`:5680`): *close it `aborted` / `orphan_timeout`* | gains: a dispatch of a seat with an attention request open is not closed | 1 |
| `EVENT-SCHEMA.md` § 8.6 | the table, and the paragraph under it (`:5693-5699`) | a new row: a `tool.end` or `subagent.stop` with `close_source: reap_reporter_restart` for a dispatch, received while the seat has a request open, is not applied | 1 |
| `EVENT-SCHEMA.md` § 8.6 | the row for a dispatch the server closed on a guess (`:5674`) | gains the second thing that reopens one: the seat's heartbeat while a request is open | 2 |
| `EVENT-SCHEMA.md` § 8.5 | the amended note (`:5504-5507`): *a subagent that starts no command for an hour leaves the floor at that ceiling* | gains *unless its seat is waiting for a person* | 1 |
| `EVENT-SCHEMA.md` § 8.3, § 8.4 | `:5062`, `:5254`, `:5339`: a dispatch is closed by *a flusher restart or the server's 60-minute dispatch ceiling* | each gains the exception for a waiting seat, by a pointer to § 12.5 | 1 |
| `EVENT-SCHEMA.md` § 8.3 | the reap table's last row, the flusher's restart | a sentence: what the server does with this reap for a dispatch of a waiting seat. The reporter's behaviour is unchanged | 1 |
| `EVENT-SCHEMA.md` § 14 | *Session `inferred_silence`* (`:8795`): *1.5× the 60 min `Task` orphan ceiling, the longest legitimate silence inside a live session* | the reason is reworded: a helper waiting for a person is silent for longer, and that session is skipped (§ 6.2) | 1 |
| `EVENT-SCHEMA.md` § 6.13 | what the server does with a resolution | one sentence pointing at D2 § 6.5 | 1 |
| `EVENT-SCHEMA.md` § 15 | a new row, **69** at `3f4d1663` | points at D2's row 71 | 1 |
| `FLOOR.md` § 5.1 | *the pennant*, *How long it stands, and where it is wrong* (`:3002-3024`) | a paragraph: the desk's helpers stay on their stools while the pennant is up and have an hour from when it comes down; the two cases in which a helper is missing beside a waiting desk ([§ 5](#5-how-the-wait-ends-in-every-sequence) rows 12 and 13) | 1; row 13 leaves it with 2 |
| `FLOOR.md` § 6.9 | rule 2's reason (`:6385` onward): a helper *the server let go after an hour of silence* | gains *with no person awaited at its desk* | 1 |
| `FLOOR.md` § 12 | *Long-call threshold* (`:13485`) | a sentence: the flag stays on a kept helper for the whole wait | 1 |
| `FLOOR.md` § 13 | a new row, **148** at `3f4d1663` | *a helper beside a waiting desk stays, and carries no sign of its own*, with [§ 4](#4-what-the-helper-shows-on-the-floor)'s reason and [ruling 2](#13-the-seats-rulings-and-what-is-left-for-the-product-owner) | 1 |
| `FLOOR.md` § 14 | Q1 (`:15022-15029`) | a pointer to row 148; the text stands | 1 |
| `plan-16028-stats.md` | § 10.2's standing line (`:1092-1096`); § 4.1.2 and § 13's *what "as shown" means* (`:1446`); `:466` | the sentence of [§ 6](#6-the-stats-page), and the same exception in the other two | 1, and 2 for its clause |
| `plan-16028-stats.md` | § 5.2 (`:458-463`): *`orphan_due_at` is the server's ceiling: 60 minutes after …*; § 5.3 (`:499`) | the ceiling's definition gains the hold and the end of a wait | 1 |
| `plan-16028-stats.md` | § 15's row *A helper leaves the floor at its ceiling* (`:1522`): *the fold, which writes `orphan_due_at`, and the sweep, which closes on it* | *the fold and the sweep, which both write `orphan_due_at`, and the sweep, which closes on it* | 1 |
| `plan-13258-intern-species.md` | `:415`: what bounds an open helper's age | gains: a helper beside a waiting desk has no bound but the wait | 1 |
| `server/resources/views/stats.blade.php:52` | the standing line | the sentence of [§ 6](#6-the-stats-page) | 1, and 2 |
| `plan-16106-helper-ceiling.md` | its status paragraph (`:10-14`); § 11.1 *For B* | one sentence: B is designed here. The rest is the design as it was reviewed | 1 |
| `plan-16148-helper-comes-back.md` | § 1: *It leaves again … after another hour of silence* | gains the exception, by a pointer | 1 |
| `plan-16008-permission-wait.md` | § 7.4's wording | nothing: it describes the pennant, which does not change | — |
| `plan-15935-delight.md` | `:287`, `:1099`: *let go after an hour of silence* | gains *with no person awaited* | 1 |
| `fleet-reporter/UPDATES.md`, `REPORTER-INSTALL.md` | — | nothing: the reporter does not change | — |
| code comments | `Projector::sessionEnd()` (`Projector.php:257-269`): *they close on their own `tool.end` … or at the dispatch ceiling, 60 minutes after the last command their helper started* and *The dispatch ceiling bounds the helper*; `Sweep::orphanCloses()`'s docblock (`Sweep.php:274-288`); the comment over `SEAT_ACTIVITY_KINDS` (`Projector.php:63-74`); `ServerClose`'s class docblock; `Collector::LOOKBACK_MS`'s (`Collector.php:30-36`) | each says what the code then does | 1 |
| `docs/changelog.d/` | — | one note for each pull request, in the form of its neighbours | 1, 2 |

The population was derived with
`grep -rnI "hour of silence\|60 minutes of silence\|60 min of silence\|next command\|brings no helper back\|materiali[sz]ed\|orphan timeout\|orphan ceiling\|dispatch ceiling\|orphan_due_at\|reap_reporter_restart\|flusher restart" docs/design server/app server/resources fleet-reporter/UPDATES.md`,
each hit read. The first version of this list was made without the last six terms and missed the
passages a review then found. A hit that is not listed says something that stays true: a call with no
request open on its seat still closes at its ceiling, and a compaction's ceiling is not touched. The build re-runs it, because other changes land in these documents meanwhile, and reads
the next free row numbers from the tree.

## 12. What could falsify this, and what is deliberately not defended

| Hazard | What would show it | Defended? |
|---|---|---|
| **The request is not open for the whole of a helper's wait** on a current reporter, so the hold ends early | the first real use of [§ 9](#9-tests-and-proof); `waited_ms` on the resolution against the command's open time | by card#16008, with the limits its § 7.2 states. **No real permission wait has been observed since card#16008 was built**; the seven waits this rests on were measured before it |
| A dead helper stays beside a waiting desk for the whole wait, and an hour more | a helper drawn for hours whose newest command is far older than the request | **no.** The server cannot tell it from the helper that waits. Before this change it stayed an hour |
| A helper of one terminal is kept because another terminal of the same seat waits | the same | **no.** The rule is by seat ([§ 3.1](#31-which-helper-is-the-one-waiting)) |
| A reporter restart during a wait | a `tool.end` with `reap_reporter_restart` in `events` for a dispatch whose row is still open | **yes, for the wait**: [§ 3.6](#36-a-reporter-restart-while-the-desk-waits), R1 to R5 |
| **After such a restart the helper is drawn for an hour past the wait and then not at all**, whether it works or has stopped | a helper's commands with `agent_scope: subagent` and no `parent_call_id` (`agent_bind_unresolved` on the heartbeat) beside a dispatch row that then closes `server_orphan` | **no, and it is the reporter's.** The restart reap drops the binding of a helper that may be alive (`fleet-reporter.js:5196-5204`; `EVENT-SCHEMA.md` § 8.3's last row). The same loss hits every helper at every reporter update, waiting or not |
| A reboot during a wait leaves a dead helper beside the desk until a session starts on the seat, and an hour more | `blocked_since` older than the machine's last start | **no.** Nothing on the wire tells a reboot from a restart ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)) |
| A seat out of contact for 15 minutes loses its helper and returns still waiting | an `offline_quiesce` transition on a seat with a request open, and no helper after it | pull request 2 |
| The first heartbeat of a returning seat puts back a helper that finished during the outage, and the backlog closes it a moment later | a `helper_returns` row whose `returned_at` is within seconds of the row's wire close | **no**: the flicker `plan-16148-helper-comes-back.md` § 1 timeline 3 accepts for a returning command ([ruling 1](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)) |
| A terminal is killed, the machine stays on, and nobody starts a session on the seat: the desk and its helper wait without end, and the Stats count the helper for all of it | `blocked_since` days old | **no** ([§ 5](#5-how-the-wait-ends-in-every-sequence), [ruling 3](#13-the-seats-rulings-and-what-is-left-for-the-product-owner)). The desk's part is card#16008's stated limit |
| The pennant comes down while a prompt still waits (card#16008 § 7.2), and the helper leaves an hour later | that plan's signs for each case | **no.** The helper follows the request; it is back at its next command |
| The sweep is not running: nothing is held and nothing is closed | `sweep_last_run_at` | **no**, unchanged |
| The fold is behind: a request not yet folded holds nothing | the fleet banner, from 300 s (`FLEET-STATE.md` § 2.3) | **no.** [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) items 3 and 4 are the same fault |
| A rebuild during an open wait leaves a kept helper's ceiling in the past for up to one sweep interval | a Stats bucket short by that interval | **no** ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 1) |
| The statement at the end of a wait is slow on a seat that closed thousands of calls during it | the build's measurement ([§ 8](#8-the-reporter)) | measured before the build is done. If it is slow the build stops and reports: the closed-row arm is what makes a rebuild agree ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)), so it is not dropped to make the figure pass |
| A token holder keeps a request open to keep its helpers on its own desk | nothing | **no.** It can keep them by sending any `tool.start` |

**Seen and left alone**, for their owners:

- **A reporter restart drops the binding of every helper it knew**, so a helper that works on after a
  reporter update is not drawn (the second row of the table above). It is the reporter's restart reap,
  it predates this card (`plan-16106-helper-ceiling.md` § 3), and a fix is a reporter design of its
  own. Who meets it: anyone who updates the reporter on a seat while helpers are out.

- **The helper's pending command is closed by the server at 15 minutes while it waits for a person.**
  An ordinary command that waits or runs longer than 15 minutes is closed early whether or not a
  request is open; `plan-16106-helper-ceiling.md` § 9 already reports it. It changes no drawing during a
  wait and is not part of this card.
- **`EVENT-SCHEMA.md` § 6.0 still records `UserPromptSubmit.source` as cited**, which
  `plan-16008-permission-wait.md` § 2.3 measured absent. Not checked further here.

## 13. The seat's rulings, and what is left for the product owner

**Nothing is left that waits for the operator.** Four product points came up in this design. Each is
settled below by a ruling of the seat that maintains this repository, not put to the operator, and
reversible: the example and the cost of each answer are kept so the operator can reverse any of them.
Each rests on one sentence of the operator's ruling or of the existing record.

| # | The point | The seat's ruling | It rests on |
|---|---|---|---|
| 1 | a seat out of contact comes back, still waiting | the helper is back at once | *"The helper stays beside its desk and the agent reads 'waiting for a person' until the person answers."* (the ruling on Question B, card#16106) |
| 2 | a sign of its own on the helper | none | `FLOOR.md` § 14 Q1: *the seat's own `blocked` is what says a human is awaited at that desk* |
| 3 | a killed terminal | one rule with the desk | the same sentence as 1, and card#16008's stated limit (`plan-16008-permission-wait.md` § 7.1, last row) |
| 4 | a reporter restart during the wait | the helper stays | the same sentence as 1 |

### Ruling 1: a seat that comes back still waiting has its helper back at once

*Example.* A helper asks for permission at 17:00. At 18:00 the laptop's lid is closed. At 18:15 the
server marks the seat offline and takes the helper off the floor. At 08:00 the lid is opened; the prompt
is still on screen. The desk reads *waiting for a person* again from 08:00. The person approves at
09:00.

- *At once (ruled):* the helper is back on its stool within a minute of 08:00, beside the pennant.
- *At its next command:* from 08:00 to 09:00 the desk says a person is needed and no helper is drawn.
  The helper is back when it starts its next command after 09:00.

*Why.* A gap in contact is not an answer. The desk already returns to *waiting* (the card#9527 ruling);
a helper that does not return with it is the contradiction Question B was asked to remove. It was not
seen in the sample: none of the eleven helpers dropped at an outage had a permission request
(`plan-16106-helper-ceiling.md` § 4.3). That fleet's machines do not sleep.

*What it builds (pull request 2).* In `Projector::heartbeat()` (`Projector.php:1185`), after its
existing guard, for a seat that has a request open:

```
since = the earliest opened_received_at of the seat's open requests
for each dispatch row of the seat with close_source = 'server_offline' and closed_received_at >= since:
    put it back                                -- the write a helper's command already makes
```

*Put it back* is the reopen of `helperStartedACommand()` (`Projector.php:702-714`), moved into one
function both callers use: a `helper_returns` row from the sweep's close to the fold's clock, and
`ServerClose::reopen()` with a ceiling of the heartbeat's receipt plus 60 minutes. The sweep then holds
the row like any other.

| Condition | The route to the state it is there for | Without it |
|---|---|---|
| the seat has a request open | an ordinary outage with no wait | every outage brings back every helper, alive or not, at the first heartbeat |
| `close_source = 'server_offline'` | a helper stopped during the outage while its desk still waits for another agent; its stop reaches the server in the backlog, **after** the first heartbeat | every later heartbeat, one a minute, puts a stopped helper back for as long as the desk waits |
| `closed_received_at >= since` | a helper lost in an outage yesterday; a request opens today | yesterday's helper returns at the next heartbeat |

**The heartbeat is folded before the backlog, not after it.** A request the flusher builds carries the
heartbeat as its first event and the spooled events behind it (`buildBatch()`,
`fleet-reporter.js:4393-4412`), and the fold applies events in id order. The first version of this
plan gave the second condition's reason as *the reap arrives before the heartbeat*; that order does not
happen. Two consequences, both accepted:

- *Route A, a reboot.* A helper waits; the machine reboots and is out of contact for 16 minutes. The
  first request back carries the heartbeat, then the restarted reporter's reap. The heartbeat puts the
  helper back. The reap is then not applied, because the desk still waits
  ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)). The helper is dead and stays beside the desk
  until a session starts on the seat, and an hour more: ruling 3. Without § 3.6's rule the reap would
  close what the heartbeat had just put back, which is why pull request 2 follows pull request 1.
- *Route B, answered during the outage.* The network drops while a helper waits; the person answers,
  the helper works and finishes, all during the outage. The first heartbeat is folded with the request
  still open on the server, and puts the helper back. The backlog behind it then resolves the request
  and closes the helper at its stop. **The floor shows the elevator doors open on the helper and close
  again**, and one `helper_returns` row is written. Nothing false is shown for longer than the
  backlog takes to fold. `plan-16148-helper-comes-back.md` § 1, timeline 3, accepts the same effect for
  a helper brought back by a held command.

The heartbeat is the trigger because it is the one event a returning seat always sends when a waiting
helper sends none, at most 60 seconds after contact returns (`K.HEARTBEAT_MS`). A rebuild replays no
server close, so the trigger finds nothing to put back there, and `helper_returns` is kept as it is
today. The Stats collector needs no change: an absence with a return is what it already subtracts. Cost:
one lookup by `ix_open` for each heartbeat, one a minute for each seat, and nothing more on a seat that
is not waiting.

*Its tests.*

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| U1 | The helper is back with its seat | a seat silent for 16 minutes during a wait, then a heartbeat: the helper is back under the same `call_id`, with one `helper_returns` row from the sweep's close to the fold's clock, and the seat is `blocked` | delete the trigger |
| U2 | Not without a wait | the same with no request open: nobody comes back | drop the first condition |
| U3 | Not yesterday's helper | a helper closed `server_offline` before the request opened stays closed | drop the third condition |
| U4 | A helper that stopped stays stopped | in the order the wire gives: the heartbeat (the helper is put back), then the backlog's stop pair for it (`subagent_stop_hook`) with the request still open for another agent, then a second heartbeat: the row is closed with the stop's values and one `helper_returns` row exists | drop the second condition: the second heartbeat puts it back |
| U5 | The Stats agree | U1 under `assertEveryPathHolds()` | delete the trigger: the helper is counted to the sweep's close only |
| U6 | A rebuild agrees | U1's row equals its rebuild after the wait ends | give the returned row a ceiling from the fold's clock and not from the heartbeat's receipt |
| U7 | Route B: answered during the outage | the heartbeat, then the command's `tool.end`, the `attention.resolved` and the helper's stop pair, then a second heartbeat: after the first heartbeat the helper is in `subagents[]`; at the end the row is closed by its stop, one `helper_returns` row exists, and the second heartbeat brings nobody back | drop the first condition and the second together: the second heartbeat puts the stopped helper back. Each alone is U2's and U4's |
| U8 | Route A: a reboot | the heartbeat, then the restart's reap pair for the dispatch, then a second heartbeat, the request open throughout: the row is open after each, with one `helper_returns` row | delete § 3.6's rule: the reap closes the row, and it stays closed |

*Cost of the other answer:* nothing is built; [§ 5](#5-how-the-wait-ends-in-every-sequence) row 13
stays a stated limit.

### Ruling 2: a helper beside a waiting desk carries no sign of its own

*Example.* A desk has three helpers and a pennant. With *no sign (ruled)*, the three sit with their
laptops as on any day and the pennant says a person is needed at this desk. With *a sign*, something is
drawn at a helper: but the server does not know which of the three asked, so it is drawn at all three,
or at none when the agent itself asked.

*Why.* The pennant is the sign, and it is at the right desk. A mark on each helper would say "this one
is waiting" of helpers that are working. `FLOOR.md` § 14 Q1 already records that a waiting helper that
stops typing is a separate ask needing a new member on the wire.

*Cost of the other answer:* a design of its own, starting with what the reporter can honestly say about
which helper asked.

### Ruling 3: a killed terminal's helper stays for as long as its desk says it waits

*Example.* A terminal crashes on Friday at 17:00 with a helper's prompt on screen. The machine runs over
the weekend. With *one rule (ruled)*, the desk and its helper wait until Monday at 09:00, when someone
starts a session there, and the helper leaves at 10:00; the Stats count the helper for 65 hours. With
*leave after a fixed time*, the helper leaves at some hour on Friday evening while the desk goes on
saying a person is needed, and a helper whose person really is slow leaves at the same hour.

*Why.* The rule the floor then follows is one sentence: **a helper is on the floor while its desk says
it needs a person, and for up to an hour after, unless it stops, its agent's turn or session ends, or
its seat is out of contact.** A second clock for the helper would bring back, at a later hour, the
thing this card removes, and nothing the server receives tells a killed terminal from a patient one. If
the weekend case is wrong, it is wrong for the desk first, and the fix belongs to the desk's wait: that
is card#16008's ground (its § 4.3 weighed and rejected two ways of ending such a wait).

*Cost of the other answer:* a ruling on how long, and a change to
[§ 3.2](#32-the-hold-in-the-sweep).

### Ruling 4: a reporter restart during the wait does not take the helper away

*Example.* A helper asks at 14:00; the seat's reporter is updated at 15:00; the person approves at
20:00. With *the helper stays (ruled)*, it is on its stool from 14:00 until an hour after the wait
ends. With *today's behaviour kept as a limit*, it leaves at 15:00 and is never drawn again, while the
desk reads *waiting for a person* for five more hours.

*Why.* The update is an ordinary step every installer takes, and the operator's sentence has no
exception for it. The mechanism, what it shows at each step, and what it does with a helper that is in
fact dead are [§ 3.6](#36-a-reporter-restart-while-the-desk-waits).

*What it does not reach:* the hour after the wait, and the helper's work after that
([§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended)). That needs the reporter,
and is not part of the operator's sentence.

*Cost of the other answer:* [§ 3.6](#36-a-reporter-restart-while-the-desk-waits)'s rule and R1 to R5
are left out of pull request 1, and pull request 2's route A flickers.

## 14. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| A request is open on the server for as long as a prompt may be waiting on the seat | the reporter, from `0.11.5` (`EVENT-SCHEMA.md` § 6.13; `plan-16008-permission-wait.md` § 5.1) | nobody. The server holds helpers on the request it has | whether a prompt is on a screen. The reporter infers it from which agents have moved on |
| The server ends a request by its own rule only on an event at which the reporter ends its record too | both (`plan-16008-permission-wait.md` § 5.2) | card#16008's tests | a resolution lost in transit: the server then holds the seat's helpers until the session ends or a session starts |
| A helper's stop, or its reap, closes its dispatch call on the wire | the reporter (`EVENT-SCHEMA.md` § 8.3, § 8.5) | the fold, by closing the row | a helper that died with nothing sent. During a wait the server now keeps it |
| A close with `close_source: reap_reporter_restart` means *the reporter restarted and does not know*, never *the helper stopped* | the reporter: the value is sent only by the flusher's start (`fleet-reporter.js:5203`) | the fold, which withholds it from a waiting seat's helper ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)) | whether the harness survived the restart. A reporter that began sending this value for a helper it saw stop would have its stop ignored during a wait |
| The flusher's request leads with the heartbeat, and the spooled events follow (pull request 2) | the reporter (`buildBatch()`, `fleet-reporter.js:4393-4412`) | nobody; U4, U7 and U8 are written in that order, and the design is correct in the other order too, without the flicker | — |
| A returning seat sends a heartbeat within a minute (pull request 2) | the reporter (`EVENT-SCHEMA.md` § 9.1) | the fold, which acts on the one it receives | whether the helper it puts back is alive |
| The Stats job reads `orphan_due_at` as the instant the floor lets a helper go | the fold and, with this change, the sweep | `Collector::helpers()` reads it and assumes both honoured it | a sweep that was not running |

## 15. What was validated, and what was not

**Read at `3f4d1663`, for this note:** `Projector.php` (the constants, `apply()`, `sessionStart()`,
`sessionEnd()`, `resolveOnSeatActivity()`, `resolveRequests()`, `toolStart()`,
`helperStartedACommand()`, `attentionRequest()`, `attentionResolved()`, the head of `heartbeat()`);
`Sweep.php` (`seat()`, `orphanCloses()`, `leavingLive()`, `quiesce()`); `ServerClose.php`;
`Derivation::activity()`; `SeatFacts::for()` and `openSubagents()`; `Stats/Collector.php`
(`LOOKBACK_MS`, `states()`, `helpers()`); `RebuildCommand::reset()`; the `calls` and
`attention_requests` tables' columns and indexes in the fold migration; `fleet-reporter.js`
(`waitsAtAsk()`, `joinWaits()`, `dropWaits()`, `dropFromWaits()`, `forgetAttentionBefore()`,
`openAttention()`, `emitSessionEnd()`, `expireOpenFacts()`, `judgeSubagents()`, the flusher's restart
reap, the constants; and for the revision `reapOne()`, `reap()`, `reapSessionBoundary()`, the
`PreToolUse`, `PostToolUse` and `SubagentStop` handlers, `maybeRespawnFlusher()`, `assertOwner()`,
`acquireLock()`, `renewLock()`, `buildBatch()`); `Projector::toolEnd()` and `subagentStop()`; `plan-16106-helper-ceiling.md` whole; `plan-16008-permission-wait.md` §§ 1 to 7;
`plan-16148-helper-comes-back.md` §§ 1 to 4; `FLOOR.md` § 5.1's *the pennant*, § 6.2's A7 and A23, § 13
rows 130 to 147, § 14 Q1; the passages [§ 11](#11-the-documents-the-change-makes-wrong) lists, at the
lines it gives.

**Not validated:**

- **No code was written and no test was run.** Neither statement of [§ 3](#3-the-mechanism) has been
  executed against MariaDB, and the cost of [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s is not
  measured.
- **No real wait has been observed since card#16008 was built.** That a request now stays open for the
  whole of a helper's permission wait is read from the reporter's code and that plan; the development
  fleet shows no prompts. What would verify it: the first real use of [§ 9](#9-tests-and-proof).
- **Whether the harness raises the permission notice for a helper's prompt, and under which session**
  (`plan-16008-permission-wait.md` § 3) is not verified there and not here. The measured fact this
  leans on is older: seven of the nine helpers silent at their ceiling had a request from the same
  agent within 15 seconds of their last command (`plan-16106-helper-ceiling.md` § 4.3). The seat-wide
  rule does not depend on the session.
- **Whether closing a terminal's window reports the session's end** ([§ 5](#5-how-the-wait-ends-in-every-sequence)
  rows 7 and 8). A capture on an interactive seat would verify it.
- **The order of a returning seat's first request** (heartbeat first, then the backlog) is read from
  `buildBatch()` (`fleet-reporter.js:4393-4412`) and was not driven. Whether a restarted flusher's
  **first** request always carries a heartbeat was not read; R4 covers the order in which it does not.
- **A second flusher started by a machine waking from sleep**
  ([§ 3.6](#36-a-reporter-restart-while-the-desk-waits)) is read from `maybeRespawnFlusher()`,
  `acquireLock()` and `renewLock()`. It was not driven, how long the gap lasts on a real wake was not
  measured, and what the seat's supervisor does in it was not read. What would verify it: suspend a
  seat with a helper out for two minutes, and read `reap_reporter_restart` in `events` after the wake.
- **That a reboot and a reporter restart are the same on the wire** is read from the one call site of
  the restart reap and from the events `reapOne()` builds. No event of either kind was captured.
- **The fold was not run with the reap withheld.** That `toolEnd()` and `subagentStop()` are the only
  two projections that close a dispatch row from that pair is read from `reapOne()` and those two
  functions.
- **What a helper refused with "no" and no comment does** is not stated by the harness's reference
  (`plan-16008-permission-wait.md` § 2.2); [§ 5](#5-how-the-wait-ends-in-every-sequence) rows 2 and 3
  cover both outcomes.
- **No figure for what the change covers.** The 18.1 hours of [§ 6](#6-the-stats-page) is the earlier
  sample's count of time between a waiting helper's drop and its next command or stop; it was taken
  before card#16008 and is an upper reading, not a forecast.
- **No browser check was run.** [§ 4](#4-what-the-helper-shows-on-the-floor) is read from `FLOOR.md`:
  a kept helper is an ordinary element of `subagents[]`, drawn by code this change does not touch.
- The line numbers are those of `3f4d1663` and are pointers.

## 16. What the review changed

One independent review read the first version of this plan. It found nothing that blocks the hold or
the statement at the end of a wait. Its six findings, each checked against the code before this
revision, and what was done:

| # | Finding | Checked | What changed |
|---|---|---|---|
| 1 | a reporter restart during a wait takes the helper away for good, and the plan left it as a limit | true: `fleet-reporter.js:5196-5204`, `:2635-2649`, `ServerClose.php:21` | [§ 3.6](#36-a-reporter-restart-while-the-desk-waits), a server rule in pull request 1, with R1 to R5; ruling 4 |
| 2 | a returning seat's heartbeat is folded before its backlog, so the stated reason for pull request 2's second condition was wrong | true: `buildBatch()`, `:4393-4412` | the reason, the two routes and the flicker in ruling 1; U4 rewritten in the wire's order; U7 and U8 added |
| 3 | T7's leg (c) could not pass | true: [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 2 already said the rows differ | leg (c) compares the ceiling only |
| 4 | two routes in [§ 3.3](#33-the-end-of-the-wait-in-the-fold) do not happen | true: `:3184`, `:3241` | both replaced by routes the reporter produces; T7's leg (b) is two real ones |
| 5 | [§ 11](#11-the-documents-the-change-makes-wrong) missed passages | true, all six | the six added, the search widened and re-run, and what else it found added |
| 6 | one condition unexplained, two sequences untested | true | the index bound is explained in [§ 3.3](#33-the-end-of-the-wait-in-the-fold); T10 and T11 |
