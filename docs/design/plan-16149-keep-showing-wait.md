# Plan — a helper waiting for a person keeps showing the wait until it is answered (card#16149)

**Status:** both pull requests of [§ 10](#10-the-build) are built: the hold, the hour at a wait's end and the rule of
[§ 3.7](#37-one-sign-of-life-per-wait), with T1 to T18; and the helper that comes back with its seat ([ruling 1](#13-the-rulings)),
with U1 to U5 and U7 to U9, and with it the seat's ruling 4, a seat whose reporting is off keeps no helper, with T19 and U10. The text below is the design as it was
reviewed, and where it says *today* it means before the build. It designs the answer the product owner gave on 2026-12-29 to Question B
of [`plan-16106-helper-ceiling.md`](plan-16106-helper-ceiling.md) § 11 (option `keep-showing-wait`,
recorded on card#16106, comments 24560 and 24562). It amends no ratified document here: every
amendment lands with the build ([§ 11](#11-the-documents-the-change-makes-wrong)). Revised twice after
independent reviews, a third time for the operator's decision of 2026-12-30, and a fourth after the
review of the rule that decision led to
([§ 16](#16-what-the-reviews-changed)). **That decision, *one sign of life per wait*, is written in as
mechanism** ([§ 3.7](#37-one-sign-of-life-per-wait)): a
helper is kept through a wait only if it was launched, or started a command, since its desk's last wait
ended. **One part of the rule is the seat's addition, made after review, and is not in the operator's
words:** a command the helper started during that wait that was still running when the wait ended
counts as a command started since. The operator was told on 2026-12-30 what that part costs and of the
hole it leaves, and no objection is recorded; it is not the operator's decision
([§ 13](#13-the-rulings)). **That part has been through one design review, which required the
corrections [§ 16](#16-what-the-reviews-changed) lists, and has not yet passed one.** The decision answers the defect the second review found, a dead helper given a fresh hour by every later
wait on its seat. One case the operator's first ruling covers is met by another card: a reporter
restart during the wait, which card#16156 built in reporter `0.11.6`
([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)). Three product points are settled
here by rulings of the seat, and the added part of the rule is the seat's as well; each is reversible
by the operator ([§ 13](#13-the-rulings)). What the floor shows for helpers while the server is behind, the cases that are
wrong, and how each corrects itself are in [§ 17](#17-what-the-floor-shows-for-helpers-while-the-server-is-behind-and-after-it-catches-up).

**Scope:** one card, two server pull requests ([§ 10](#10-the-build)). No reporter change, no wire field, no schema change, no migration, no
`schema_version` move, no `REPORTER_VERSION` move.

Citations are `path:line` at commit `3f4d1663` (`origin/dev` when this was first written), with
`server/` as the root for code paths unless the path starts with another top-level folder. A line
number is a pointer: the named function, constant or section is the claim. The rule of
[§ 3.7](#37-one-sign-of-life-per-wait) was written against `389eba6f` (`origin/dev` on 2026-12-30,
merged into this branch): every `server/` line it cites was re-read there, and `server/app` is the same
at both commits but for one file this plan does not cite
(`git diff --stat 3f4d1663 389eba6f -- server/app`). `fleet-reporter/fleet-reporter.js` is not: it was
split into smaller functions and stands at `0.11.12`, so its line numbers here are those of `3f4d1663`
and find a passage by its function's name only. The reporter lines the third revision relies on are
given at `389eba6f` and say so; so are the ones
[§ 3.7](#37-one-sign-of-life-per-wait) cites for a command at work when a wait ends.

Every figure about real helpers is quoted from `plan-16106-helper-ceiling.md` § 4.3 and its
Appendix A, a sample of the development sandbox's store taken on 2026-12-29, **before** card#16008 was
built; re-run that appendix for today's figures. The one new measurement of real helpers is in
[§ 3.7](#37-one-sign-of-life-per-wait), with its queries. The timings of [§ 8](#8-the-reporter) are of
made-up rows on a private database, not of real helpers.

---

## Summary for the operator

- **The rule.** While an agent's desk says it needs a person, the server does not take that agent's
  helper off the floor for being silent. The helper stays on its stool and the desk keeps its pennant
  until the wait ends. When the wait ends the helper has a fresh hour, like a helper that has just
  started a command. A helper that stops still leaves at its stop.
- **One sign of life per wait** (the operator's decision of 2026-12-30, register item
  `opq-1798612498-3e19`). A helper is kept through a wait only if it was launched, or started a
  command, since the desk's last wait ended. **The seat added one thing after review, which the
  operator's words do not contain:** a command it started during that wait, and that was still
  running when the wait ended, counts as one. The operator was told on 2026-12-30 what the addition
  costs and of the hole it leaves; no objection is recorded, and it stays the operator's to take
  out. What a person sees:
  - *A helper that asks, is answered, works and asks again stays both times.* The command it asks
    about the second time was started after the first wait ended.
  - *By the seat's addition: a helper whose long command began while its desk was waiting for another
    helper, and that needs a person itself once that wait is over, stays.* Its command was at work
    when the wait ended.
  - *What the addition costs.* A helper that died in the middle of a command it started while its desk
    was already waiting is kept through the next wait at that desk as well, and through none after it.
  - *What the addition leaves out.* A helper whose command was started before that earlier wait began,
    and ran through all of it, is not kept when it then needs a person; nor, on a seat whose reporter is
    older than `0.11.15`, is one whose command the reporter closed when a `/clear` ended the wait. From
    that version the reporter carries the command across the `/clear` (card#16177), and it counts
    ([§ 3.7](#37-one-sign-of-life-per-wait), *what the rule does not keep*).
  - *A helper that died unnoticed stays through one wait and no more.* A terminal is killed on Friday
    at 17:30 while its helper's prompt waits. The helper is drawn over the weekend, beside a desk that
    says a person is needed. On Monday at 09:00 someone starts a session at that desk; the pennant
    comes down and the helper leaves at 10:00. A prompt raised there at 09:30 does not keep it: the
    command it asked about on Friday was started before Friday's wait began.
  - *A live helper that runs no command for more than an hour, across two waits of other agents at
    its desk, leaves the floor* and walks back in at its next command.
- **Most of the ruling is already true.** Since card#16008 the desk itself keeps reading *waiting for a
  person* for as long as the request is open, and since card#16148 the reporter's 90-minute message
  closes no helper. One thing still ends the picture: the server's hour of silence, which takes the
  helper away while the desk still waits ([§ 2](#2-what-ends-the-picture-of-a-waiting-helper-today)).
- **The server does not pick "the" waiting helper.** Nothing it receives says which helper asked. So it
  keeps every helper of the waiting agent that has shown that one sign of life. One that is really
  working would have stayed anyway; one that stops still leaves at its stop.
- **The helper carries no sign of its own.** It sits on its stool with its laptop, as it does today in
  the first hour of a wait, and the desk's pennant and raised hand say a person is needed. Nothing new
  is drawn.
- **The helper follows the pennant.** Wherever the pennant comes down early or stays up late (the limits
  card#16008 states), the helper's hold ends or lasts with it. A helper whose pennant came down while it
  still waits leaves an hour later and comes back at its next command.
- **What takes a helper off the floor when its terminal is gone.** A terminal that is closed in the
  ordinary way ends the wait and closes the helper at once. A terminal that is killed leaves the desk
  saying *waiting for a person*, as it does today, until a session next starts on that seat or the seat
  is out of contact for 15 minutes; the helper stays for as long as that wait lasts and one hour more
  ([§ 5](#5-how-the-wait-ends-in-every-sequence), [§ 13](#13-the-rulings)
  ruling 3).
- **A restart of the seat's reporter during the wait is met by card#16156, not by this card.** From
  reporter `0.11.6` an update of the reporter leaves a running helper in its place, so a waiting helper
  stays through it. On a seat whose reporter is older, the update takes the helper off the floor for
  good while the desk goes on saying a person is needed
  ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)).
- **A seat that was out of contact comes back with its helper.** A seat out of contact for 15 minutes
  loses its helper, as today. When it comes back still waiting, the helper is back on its stool within
  a minute (pull request 2), if it was launched or started a command since the desk's last wait ended.
- **The Stats page counts the wait as time the helper was on the floor**, because it was. Its standing
  sentence is reworded.
- **Cost.** Server only: when a helper's hour comes up beside a waiting desk, one read of whether the
  desk waits, one of when its last wait began and ended and one of the helper's commands since it
  began; one write an hour
  for each helper being kept; the same reads and one write when a wait ends. The reporter is not
  touched, so it costs a seat nothing. No table or column is added.

---

## 1. The rule, in the product's terms

A helper that needs a person's approval for a command stops and waits. Its agent's desk raises its hand
and stands a pennant. Today, an hour after the helper's last command, the helper walks to the elevator
and leaves, although the desk still says a person is needed and the helper is still there in fact.

**The rule: while a desk says it needs a person, a helper of that desk does not leave the floor for
silence, provided it was launched or started a command since the desk's last wait ended.**
The wait can last for hours. When it ends, by an answer or by anything else that ends it, each helper
that was kept has an hour from that moment, and from there the ordinary rule runs again: every command
it starts renews the hour, its stop takes it away, an hour of silence takes it away. The proviso is the
operator's decision of 2026-12-30: one sign of life buys one wait
([§ 3.7](#37-one-sign-of-life-per-wait)). A wait here is the desk's: the whole stretch in which its
pennant is up. **A command the helper started during the desk's last wait, and that was still running
when that wait ended, is a command started since:** the helper was at work after the wait. That
sentence is the seat's addition to the operator's rule, not part of the decision
([§ 13](#13-the-rulings)). Wherever
this plan says *started a command since the last wait ended*, it includes that command. It holds as
the server reads it, which is narrower in two cases: where two terminals' requests overlapped, a
command started in the earlier part of that wait is not counted; and where a `/clear` ended the wait,
a reporter older than `0.11.15` closed the running command at that instant, so it does not read as still
running. From that version the command is carried and reads as what it is, still running (card#16177)
([§ 3.7](#37-one-sign-of-life-per-wait), *what the rule does not keep*).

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
during a wait it now gives both the benefit of the doubt. It gives it once. If A asks again at 20:30,
after being answered at 20:00, A is kept and the dead B leaves at 21:00, when B's last command had
finished before B died: B has started nothing since 20:00 and left nothing running. Had B died in the
middle of a command it started after 14:00, that command was still unfinished at 20:00, so B is kept
through A's second wait as well, and by no wait after that one.

**Worked timeline 3: answered with "no".** The person refuses A's command at 20:00 and A's turn ends.
A's stop arrives and A leaves at 20:00. The pennant comes down with it.

## 2. What ends the picture of a waiting helper today

Each thing that could end it, read at `3f4d1663`.

| # | What | Where | Does it still fire during an open request? | What this change does |
|---|---|---|---|---|
| 1 | **The helper's hour of silence.** The fold gives a dispatch call a ceiling, `orphan_due_at`, of its last command's receipt plus 60 minutes; the sweep closes a row whose ceiling has passed as `server_orphan` | `Projector::toolStart()`, `app/Fold/Projector.php:641-643`; `helperStartedACommand()`, `:690-715`; `Sweep::orphanCloses()`, `app/Sweep/Sweep.php:289-333` | **yes.** `orphanCloses()` reads `calls` only and no attention fact. A waiting helper starts no command, so nothing renews it | **holds the helper** ([§ 3.2](#32-the-hold-in-the-sweep)) |
| 2 | The helper's own pending command reaches the ordinary 15-minute ceiling and is closed `server_orphan` | the same two places; `ORPHAN_ORDINARY_MS`, `Projector.php:59` | yes | nothing. The command is not a helper; closing it moves no drawing while the desk is `blocked`, and its real end still arrives as a late close |
| 3 | **15 minutes out of contact.** The sweep closes every open call of an offline seat as `server_offline`, and ends its sessions | `Sweep::quiesce()`, `Sweep.php:462-545` | **yes.** It leaves the request open (`:432-436`) and closes the helper. On the seat's return the desk reads `blocked` again; the helper comes back only at its next command (`FLEET-STATE.md:958-959`: *Its agent's return alone brings no helper back*), and a waiting helper starts none | pull request 2: the helper comes back when the seat does ([ruling 1](#13-the-rulings)) |
| 4 | **The reporter's 90-minute silent-session end.** The flusher ends a session with no activity for 90 minutes | `fleet-reporter/fleet-reporter.js:5446-5467`, `expireOpenFacts()` | **not for the session that holds the request**: `if (ix.attention.has(sid)) continue;` (`:5455`). Since reporter `0.11.5` the request stays open until every agent that could be asking has moved on or a person types, so the skip now lasts the wait. It can still fire for another session of the seat, or after the request ended early | nothing. See the next row for why it no longer matters |
| 5 | **`Projector::sessionEnd()` closing the helper** at that silent end | `Projector.php:266-274` | **no, since card#16148.** For `end_reason: inferred_silence` the close leaves dispatch rows open, and it never resolved the request (`:327-337`, `isReporterInference()`, `:164-167`). It still closes that session's other open calls, a helper's commands among them, as `server_session_close` (`:270-276`), which is what a rebuild has to read as the live fold does ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)) | nothing |
| 6 | The request being cleared before the answer | card#16008: the server's exits are a session ending and a session starting after a kill (`SEAT_ACTIVITY_KINDS`, `Projector.php:75`; `resolveOnSeatActivity()`, `:378-396`); every other end is the reporter's (`dropFromWaits()`, `fleet-reporter.js:3397-3407`) | only in the cases `plan-16008-permission-wait.md` §§ 7.2 and 7.3 state | nothing. The helper follows whatever the request does ([§ 5](#5-how-the-wait-ends-in-every-sequence)) |
| 7 | **A reporter restart.** A restarted flusher closes every call older than itself, dispatches included, as `aborted` / `reap_reporter_restart` | `fleet-reporter.js:5196-5204` | yes. It is a close on the wire (`reapOne()`, `:2635-2649`); the reap touches calls only and not the request, which stays open (`plan-16008-permission-wait.md` § 5.3 sequence 10); `reap_reporter_restart` is not one of `ServerClose::GUESSES` (`app/Fold/ServerClose.php:21`), so nothing reopens the row; and the helper's later commands name no dispatch (`:3034-3038`) | **nothing.** card#16156 changed it in reporter `0.11.6`: a starting flusher now closes only calls older than the machine's last start ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)). The row describes a seat on an older reporter |

**So three things break the ruling: row 1 in every long wait, row 3 when the seat loses contact during
one, and row 7 whenever the reporter is updated or restarted during one. This card changes the first
two, and card#16156 the third.** The desk half of the ruling needs nothing: `blocked` outranks every other activity
(`Derivation::activity()`, `app/Fold/Derivation.php:40-42`), and it is true while any request of the
seat is open (`SeatFacts::for()`, `app/Fold/SeatFacts.php:85-86`).

**What the brief's summary of the reporter got right, and what remains of it.** The 90-minute skip does
cover a waiting helper since card#16008, for the session the request is filed under. Which session the
harness names on the notice for a helper's prompt is not verified
(`plan-16008-permission-wait.md` § 3). It does not matter here: rows 4 and 5 show that a silent end of
any session now closes no helper and ends no request. No reporter change is needed.

## 3. The mechanism

### 3.1 Which helper is "the one waiting"

**The server keeps every helper of a seat that has a request open, if that helper was launched or
started a command since the seat's last wait ended ([§ 3.7](#37-one-sign-of-life-per-wait)). It does
not choose one.**

*Why it cannot choose.* The request on the wire names a call only when exactly one call was open in the
session (`openAttention()`, `fleet-reporter.js:3437-3449`), and in the sample that was 13 requests of 60
(`plan-16106-helper-ceiling.md` § 11.1). The reporter's `waits` (`waitsAtAsk()`, `:3353-3365`) is not
the asker either: it is every agent that *could* be asking, it changes as agents drop out or a second
ask joins, and none of those changes is sent (`attention_join` and `attention_drop` are journal records,
`:3432`, `:3401`).

*Why it does not need to.* The kinds of helper a waiting seat can have:

| The helper is | With the seat-wide rule |
|---|---|
| the one waiting | kept, which is the ruling: the command it asks about was started after the seat's last wait ended, or during that wait and was still running at its end. A helper that waits is not kept where the command it asks about does not count: it was started before that wait began and ran through all of it, or in the earlier part of a wait made of two terminals' overlapping requests, or a reporter older than `0.11.15` closed it when a `/clear` ended that wait (card#16177) ([§ 3.7](#37-one-sign-of-life-per-wait), *what the rule does not keep*) |
| working | never reaches its ceiling: each command renews it. The rule does nothing |
| stopped | closed by its stop, on the wire. The rule holds only rows that are open |
| dead, with its stop lost, and it started a command or was launched since the last wait ended, or died in the middle of a command it started during that wait | kept until the wait ends, and an hour more. This is the cost. No later wait keeps it ([§ 3.7](#37-one-sign-of-life-per-wait)) |
| dead for longer than that, or alive and silent since the last wait ended | not kept: it leaves at its hour, as on a desk that is not waiting. A live one is back at its next command |

*Why by seat and not by session.* The desk's sign is by seat (`SeatFacts.php:85-86`), so "while the desk
says it needs a person" is a seat's fact. A session filter would also need the helper's session, and a
helper's row keeps the `session_ref` of the session it was opened in (`Projector.php:296-297`), which
is often not the one its prompt is raised in. [§ 3.7](#37-one-sign-of-life-per-wait) measures how often, and states what the
seat-wide rule costs.

*In a plain example.* A desk has three helpers on its stools and a pennant up. Nobody can say from the
floor which of the three asked. All three were launched since the desk last waited, so all three stay.
The one that finishes walks out when it finishes. When a person answers, the pennant comes down and the
other two carry on as on any day.

**No new wire field.** One was considered ([§ 3.5](#35-rejected-alternatives)): the existing data
answers the question the ruling asks, which is *does this desk still need a person*, and no field the
reporter could add answers *which helper asked*, because no hook tells the reporter that either
(`plan-16008-permission-wait.md` § 2.2).

### 3.2 The hold, in the sweep

In `Sweep::orphanCloses()` (`Sweep.php:289-333`), after the read of the rows that are due and before
anything is closed:

```
due = the seat's open calls whose orphan_due_at has passed          -- as today, now with is_dispatch,
                                                                    --   call_id and opened_at
if due is empty: return                                             -- as today

if due holds a dispatch row
   and the seat has an open attention request:                      -- one read by ix_open (seat_ref, resolved_at)
    began, ended = when the seat's last wait began and ended,
                   or null                                          -- § 3.7, read 1
    held  = none if the seat's reporting is off (ruling 4); else
            the dispatch rows among due that were launched after
            `ended`, or started a command after `ended`, or started
            one after `began` that the seat had not closed at `ended` -- § 3.7, read 2; every one when `ended` is null
    UPDATE held SET orphan_due_at = :now + 60 min                   -- ORPHAN_DISPATCH_MS, Projector.php:61
    due   = due without held
    if due is empty: return

close due, as today
```

A held row is not closed, so the helper stays in `subagents[]`. Its ceiling moves to an hour from now.
The write is to one column that no client reads: it moves no member of the seat object, bumps no
`state_version` and sends no delta, like the fold's own renewal
(`plan-16106-helper-ceiling.md` § 8).

A dispatch row that is due and not held is closed with the rest, `orphan_timeout` / `server_orphan`
(`Sweep.php:318`), exactly as on a seat that is not waiting; if its helper is alive, its next command
reopens the row and brings it back (`Projector::helperStartedACommand()`, `Projector.php:702-714`,
card#16148), and that command is the sign of life that keeps it from then on.

**What the two reads are**, in the server's own columns. Both are stated once, in
[§ 3.7](#37-one-sign-of-life-per-wait), and the sweep, the fold ([§ 3.3](#33-the-end-of-the-wait-in-the-fold))
and pull request 2's trigger call the same function for them.

- *When the seat's last wait ended* is the newest `attention_requests.resolved_at` of the seat at which
  no other request of the seat was open. The hold reads it only while a request is open, so the wait
  in progress is never its own "last wait". *When it began* is the `opened_at` of the request that
  ended it.
- *Launched after it ended* is the dispatch row's own `calls.opened_at`. *Started a command after it
  ended* is the `calls.opened_at` of a row whose `parent_call_id` is the dispatch's `call_id`.
- *Started a command during it that the seat had not closed when it ended* is such a row whose
  `opened_at` is later than the wait's beginning and whose `closed_at` is null, or was written by the
  server with no close of that command from the seat behind it (`close_source` is `server_orphan`,
  `server_offline` or `server_session_close`: the two of `ServerClose::GUESSES` and the close a
  session's end makes, a list read 2 keeps for itself), or is later than the wait's end.

All of these are the seat's clock, written by the fold from the events' `event_time`, so no comparison
crosses two clocks: a close the sweep made holds the server's clock, and the rule reads whose close it
is and never its time. No column is added and the reporter sends nothing new.

**The rule is judged again at every pass that finds the row due**, once an hour for a kept helper. The
answer cannot turn from *kept* to *not kept* inside one wait: the last wait's beginning and end do not
move while a request is open (but for the late relabel of
[§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 5), a helper's commands only add
signs of life, and a command that was unfinished when the last wait ended finishes, if it does, later
than that end (but for the late close of item 6). One more exception needs a wait of about 14 days:
the purge deletes a closed call 14 days after its close and a resolved request 14 days after its
resolution (`Purge::PLAN`, `app/Sweep/Purge.php:131-132`), so a command the sweep closed 15 minutes
after it started can be deleted while the request of the last wait, which ended later, is still in
the store. From then the helper that command kept has no sign of life and leaves at its next hour,
inside the wait. Not defended.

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

**And only for a helper with a sign of life since the seat's last wait ended**
([§ 3.7](#37-one-sign-of-life-per-wait)). The statement above gains that condition, the same one the
hold applies, so it is carried out as reads and a write: the fold reads the `id`, `call_id` and
`opened_at` of each row that meets the statement's `WHERE`, keeps of them the rows with a sign of life
since the seat's last wait by the function the hold uses (read 2 of
[§ 3.7](#37-one-sign-of-life-per-wait)), then writes the ceiling on those ids. (Reads and a write also
keep the statement from depending on whether MariaDB accepts an `UPDATE` whose condition reads the
table it writes; that was not checked.)

**`:last_wait_ended`, and `:last_wait_began` with it, is read before the event writes its
resolution**, once for each event:
`attentionResolved()` reads it where it has found the request unresolved and before its update
(`:1158-1166`), and `resolveRequests()` before its loop (`:411`), which can resolve several requests of
the seat at one instant. Read then, the request being resolved is still open, so the value is the end
of the wait **before** this one, which is what the rule means. Read after the write it would be this
resolution's own instant and this request's own opening. No helper has started anything after that
instant, and the helper that asked started its command before the request opened, so it would not get
its hour: T2 turns red on that order.

*The operator's example, at this statement.* The dead helper's row has a ceiling of Monday 10:00, set
when the session that started at 09:00 ended Friday's wait. The 09:30 prompt is resolved at 09:31. The
last wait began on Friday at 17:00 and ended at 09:00; the helper was launched on Friday, has started
nothing since 09:00, and started the command it asked about at 16:59:54, before that wait began; the
statement leaves its row alone, and the sweep closes it at 10:00. As first designed the statement
moved it to 10:31.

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
| a sign of life since the seat's last wait ([§ 3.7](#37-one-sign-of-life-per-wait)) | a helper an earlier wait kept, with nothing heard from it since | a terminal is killed while its helper's prompt waits; a session starts on the seat and ends that wait; another prompt is raised there inside the hour and answered ([§ 3.7](#37-one-sign-of-life-per-wait)) | the dead helper has a fresh hour from that answer, and from each later one |
| `orphan_due_at >= :request_opened_received_at` | a helper whose ceiling had passed before the wait began | a helper dies at 13:00 and the sweep closes it at 14:00; a request opens at 18:00 and is answered at 18:30. Live, the row is closed and is not touched. On a rebuild the row is open, because a replay runs no sweep | the rebuilt row gets a ceiling of 19:30 where the live one kept 14:00, and a Stats repair after a rebuild counts five hours the floor never showed |
| a row the seat closed during the wait is included | a helper that was kept past its ceiling and then closed by the seat before the wait's end was folded | (a) a person closes the terminal while it waits: the session's reap closes the helper, and the `session.end` that resolves the request follows it (`reapSessionBoundary()`, `fleet-reporter.js:2728-2734`); (b) helper A, kept past its ceiling, is refused and stops while the main agent, also recorded on the request, still has a command open: A's stop is sent, and the resolution only when that command closes. With A alone on the request the order is the other way: `SubagentStop` drops A from the request (`:3241`) before it closes A's dispatch (`:3259-3275`), so the resolution is folded first and finds the row open | live, the sweep had moved the ceiling past the close; rebuilt, the ceiling is still the one from before the wait and is *earlier* than the close. The Stats count a helper to the earliest of its ceiling and its close, so a repair after a rebuild would stop counting at the old ceiling |
| a row the **server** closed on a guess is left out | a helper the sweep let go during the wait | the seat is out of contact for 15 minutes while it waits; the sweep closes the helper `server_offline`; the seat returns and the person answers | the ceiling of a row that is off the floor moves by the length of the wait. `Collector::LOOKBACK_MS`'s proof rests on such a row's ceiling being within an hour of its close (`Collector.php:30-37`) |

**`closed_at >= :request_opened_at` guards no state.** It is there to bound what the statement reads:
with it, the closed-row arm is a range of `ix_open` on `calls` (`(seat_ref, closed_at)`) that starts
at the request, read directly or as the filter on `ix_dispatch_closed`
([§ 8](#8-the-reporter)), and without it that range is every closed call the seat has. Dropping it changes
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

*The rule of [§ 3.7](#37-one-sign-of-life-per-wait) does not weaken the claim.* Whether a helper has a
sign of life is read from four things. A replay writes three of them as the live fold did: the
requests' `opened_at` and `resolved_at` (the reporter's resolution and the server's two exits are both
projections of stored events), the dispatch row's `opened_at`, and its commands' `opened_at` and
`parent_call_id`. The fourth is whether a command was unfinished when the last wait ended, and there
the two paths hold different rows that the rule reads alike:

| The command | Its row, live | Its row, replayed | Unfinished at the wait's end? |
|---|---|---|---|
| never closed by the seat, and no close of the server's has reached it | open | open | yes on both |
| never closed by the seat, older than 15 minutes, and no end of its session folded since | closed by the sweep, `server_orphan` (`Sweep.php:318`), or `server_offline` at an outage (`:506`) | open: a replay runs no sweep | **yes on both.** A close in `ServerClose::GUESSES` counts as no close |
| never closed by the seat, and the end of its session is folded | as the row above where the sweep got there first: `sessionEnd()` closes only the rows that are still open (`Projector.php:270-271`). Otherwise `server_session_close`, stamped with the `session.end`'s `event_time` (`:276`) | `server_session_close` at that `event_time` in both cases: the replayed row was open when the end was folded | **yes on both, because read 2 counts `server_session_close` as no close too.** Read as a finish, it would be on a replay a close stamped at the session's end, which can be before the wait's end, where live holds a guess |
| closed by the seat | `closed_at` is the close's `event_time` (`Projector.php:729`), also where it followed a close of the server's: a wire close of such a row overwrites it (`:781-815`) | the same `event_time` (`:770-771` on an open row, `:781-815` on one a session's end closed) | on both, by the same comparison with the wait's end, but for item 6 below |

**The third row is reached in ordinary use, with two terminals and nothing lost.** Helper A asks in
terminal 1 at 14:00. Helper B, in terminal 2, starts a long command at 14:02, and live the sweep closes
that command at 14:17 as `server_orphan`. At 15:32 terminal 2 has been silent for 90 minutes and the
seat's flusher ends its session: `expireOpenFacts()` skips only the session that holds the request
(`fleet-reporter/fleet-reporter.js:5484-5503` at `389eba6f`), which is terminal 1's. That
`session.end` is `inferred_silence`, so the fold leaves B's dispatch open and closes B's command if it
is still open, which live it is not and on a replay it is. A is answered at 16:00, and at 16:03 B's
command needs a person. Live, B's command is a guess and B is kept. Replayed, it is closed
`server_session_close` at 15:32, before the wait's end at 16:00. A rule that read that close as the
seat's would refuse B on the replay: rebuilt after an answer at 18:00, B's ceiling would be 17:00
where live holds 19:00; rebuilt at 17:30, during the wait, the next sweep pass would take B off
beside a desk that waits for it. The review of this rule built it that way and saw both
([§ 16](#16-what-the-reviews-changed)). T7's leg (f) is this sequence.

**Every close a call can be given, and how read 2 takes it on each path.** The population is the
places a call's `closed_at` is written:
`git grep -n "ServerClose::calls(\|'closed_at' => \$e->eventTime" -- server/app` prints them, the
callers of `ServerClose::calls()` and the fold's projections of the two wire closes. Each was read at
`389eba6f` and again at `origin/dev` on 2026-12-30, `8682fff5`
(`git diff --stat 389eba6f 8682fff5 -- server/app` prints nothing). Nothing else closes a call: a
turn's end, a compaction, a heartbeat and a request close none, and `ServerClose::reopen()` reopens a
dispatch only.

| The close | Written by | On a replay | How read 2 takes it | The same on both paths? |
|---|---|---|---|---|
| `server_orphan` | the sweep, at the call's ceiling (`Sweep::orphanCloses()`, `Sweep.php:318`) | never written: a replay runs no sweep. The row is open, or takes one of the closes below | no close, as an open row | **yes** |
| `server_offline` | the sweep, on every open call of a seat 15 minutes out of contact (`Sweep::quiesce()`, `Sweep.php:506`) | never written, as above | no close | **yes** |
| `server_session_close` | the fold, at a `session.end`: every call of that session that is open and not carried, and at an `inferred_silence` end every such call that is not a dispatch (`Projector::sessionEnd()`, `Projector.php:270-276`) | written at the same event, **on every row live closed this way and also on every row the sweep had closed live by then**. It is the one close a replay applies where live applied another | no close, by read 2's own list | **yes with that list, no without it** (the route above) |
| a wire `tool.end`, carrying one of the wire's own `close_source` values (the `tool.end` members in `app/Ingest/KindRegistry.php`) | the fold (`Projector::toolEnd()`, `Projector.php:729`) | written. On a row that is already closed, `toolEnd()` reads the row's outcome, match, session and ordering triple and never its `close_source` (`:781-815`), and every close of the server's writes `aborted` and leaves the triple alone (`ServerClose::calls()`), so it lands alike on a guess and on a `server_session_close` | a close by the seat, compared with the wait's end | **yes**, except where live held a closed row and the replay an open one and the close is one that a closed row refuses or takes differently (item 6 below) |
| a wire `subagent.stop` | the fold (`Projector::subagentStop()`, `:891`). It names a dispatch, so among a helper's commands it reaches only the launch of a helper's own helper | written. It too reads no `close_source` (`:924`) | a close by the seat | **yes** |

**Read 2's list is its own, and `ServerClose::GUESSES` is not widened.** `GUESSES` also decides which
closed dispatch a helper's next command reopens (`helperStartedACommand()`, `Projector.php:702`) and
which one takes an activity report (`:965`), and
[§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s statement uses it to leave out a helper the server let
go; a dispatch that a session's end closed is a close by the seat to all three, and stays one.
`server_session_close` is in
read 2's list for one reason: on a command's row it says that the command's session ended, on the
flusher's guess in the route above, and not that the seat saw the command finish. Live, it changes
one reading: a command a session's end closed while it was still open. An ordinary network outage
reaches that with the sweep running throughout: the seat's flusher keeps writing while offline, so a
command started in a second terminal and that terminal's silent `session.end` both wait in the spool,
and when the network returns the command is opened and then closed `server_session_close` before its
15-minute ceiling can exist. The member therefore matters live as well as on a rebuild: without it
that helper, still at work, is closed `server_orphan` beside a waiting desk. The other routes to the
reading are a sweep that was not running and, at a session's real end, the loss of the reporter's own
close of that command, which is sent before the `session.end` (`reapSessionBoundary()`,
`fleet-reporter/fleet-reporter.js:2711-2735` at `389eba6f`). Such a command, started during a wait, now keeps its helper through the next wait:
the cost [§ 3.7](#37-one-sign-of-life-per-wait) states for part 3, and no more.

So an open row, a guessed close and a session's close of a command count alike, and the statement
picks the same rows on both paths.
The rule reads no ceiling and no `helper_returns` row, which a replay does not reproduce. A helper the
rule does **not** keep is closed live by the sweep at its ceiling and is open after a replay; the
statement skips it on both, for the same reason, and the row differs as item 2 below already says.
T7's leg (e) holds the second row of the first table, and its leg (f) the third.

**Where a replay does not reproduce what live did:**

1. **While a wait is still open.** A rebuild leaves each kept helper with the ceiling from its last
   command, which has passed. The row is open, and the next sweep pass holds it again and writes a new
   ceiling. Between the rebuild and that pass, at most `Sweep::CADENCE_S` seconds, the column says the
   helper is gone. A Stats run that collects in those seconds counts a held helper short by the bucket
   it reads; the run after it does not.
2. **A helper the server let go on a guess during a wait** differs as it does today
   (`plan-16148-helper-comes-back.md` § 3.5 item 2): the replay finds it open and the next sweep closes
   it again, or holds it if the wait is still open. Where its session then ends in the ordinary way
   during the wait and the reporter's own close of the helper, sent before that `session.end`, is
   lost, the replay closes the open row `server_session_close` at that end, and the statement, which
   leaves out only the two guesses, gives that closed row a ceiling the live row does not get. One
   lost event, on a row that is closed on both paths. Not defended.
3. **A request whose `attention.request` was received before a helper's ceiling and folded after the
   sweep closed that helper.** Live the helper was closed `server_orphan` and stays out of the
   statement; replayed it is open and gets the new ceiling. It needs a helper silent for exactly an
   hour, a request from another agent of the seat in the same seconds, and a fold running behind. Not
   defended.
4. **The helper whose ceiling had passed, and that the sweep had not yet closed, when the request was
   folded.** The reverse of item 3, inside one sweep interval. Live the sweep holds it; replayed its
   ceiling is before the request and it is not renewed. Not defended.
5. **A resolution of an earlier wait that reaches the server late, during a later wait, and moves that
   earlier wait's end** (the reporter's own resolution relabels one the server made,
   `Projector.php:1154-1174`). Live, the sweep may already have let a helper go on the end it knew;
   replayed, the statement reads the relabelled end from the start. It needs an event held back on the
   seat for longer than the gap between two waits, and a silent helper whose last command falls
   between the two ends. Not defended.
6. **A command's close that reaches the server late, stamped at or before the last wait's end, after
   the hold has already counted that command as unfinished.** Live, the helper was kept at that pass
   and is refused at the next; replayed, the statement reads the close from the start. It needs an
   event held back on the seat, for a command that began during one wait while its helper is silent
   through the next. Three closes land differently on a row the sweep closed live and on the open row
   a replay holds, and each needs a fault of its own. *A completion sent under another session than
   the command's*, which the fold refuses for a closed row (the cross-session rule,
   `Projector.php:796-801`) and takes on an open one: the reporter sends it after a `/clear`, behind
   its own reap of that command, and the reap is not refused and replaces the guess on both paths, so
   the two rows differ only where that reap was lost as well. *A close the fold orders before the
   command's own start*, which a closed row refuses (`:811-814`) and an open row takes: a seat clock
   that stepped back. *A close that carries no `close_source` the server knows*, which replaces the
   time on a closed row and leaves the server's label on it (`:740-744`), so read 2 takes it as no
   close, where the replayed open row keeps the column's default and is compared: every close the
   reporter sends carries one (`grep -n "close_source:" fleet-reporter/fleet-reporter.js`). Not
   defended.

7. **A helper let go because its seat's reporting was off** ([ruling 4](#13-the-rulings)), when reporting is
   on again before the wait ends. Live, the sweep closed it at its ceiling, and the end of the wait leaves
   a row closed on a guess alone; replayed, it is open when the wait ends, its ceiling is after the
   request's receipt, and the statement sets it to the resolution's receipt plus 60 minutes. Unlike a
   helper lost at an outage (item 2) it has no `offline_quiesce` transition for the Stats to stop at, so a
   repair of the Stats after such a rebuild counts it to the later ceiling. The rule reads the same flag
   on both paths; what a replay lacks is the sweep pass at which the flag was off. Reached by an operator
   who switches reporting off and on again during a wait and later rebuilds the seat. Run by the build of
   pull request 2. Not defended.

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
desk still said a person was needed. [Ruling 3](#13-the-rulings) decides against
it and keeps its example.

**An `idle` report for a waiting helper**, so that it stops typing. The reporter reads an open command
as busy on purpose (`judgeSubagents()`, `fleet-reporter.js:5478-5493`); see
[§ 4](#4-what-the-helper-shows-on-the-floor).

### 3.6 A reporter restart during the wait is not met by this card

The operator's words *until the person answers* cover a reporter that restarts during the wait. **This
card does not make them true for that case.** card#16156 (*A reporter restart forgets the helpers that
are running*) does, and is built, in reporter `0.11.6`
([`plan-16156-binding-survives-restart.md`](plan-16156-binding-survives-restart.md); its § 10 gives the
sentence below for this plan):

> From the reporter version card#16156 builds, a reporter that restarts closes a call only when the
> machine itself has restarted since the call opened, so a running helper keeps its row, its commands
> and its stop across a reporter update or crash; a restart therefore neither takes a waiting helper
> off the floor nor ends a dead one, and a helper whose terminal was killed leaves by the rules of
> § 3.7 whether or not the reporter restarted in between. Where the runtime does not report the
> machine's restart (a container that shows its host's uptime, a Windows shutdown with Fast Startup),
> a machine restart is such a case too: no reap is sent, and the dead helper leaves by § 3.7.

The rule as built, at `389eba6f`: the starting flusher reaps the index entries older than the earlier
of its own start and the machine's last start (`fleet-reporter/fleet-reporter.js:5292-5302`;
`machineStartMs()`, `:4661-4665`). Neither change alone meets the operator's ruling across a restart:
that one keeps the helper's row through the restart, and this card's hold keeps it past its hour.

**The rest of this section describes a seat whose reporter is older than `0.11.6`**, and is kept as
the record of why the server was not made to cover the case.

**What the floor shows** on such a seat, before and after this card alike:

| Time | What happens | The desk | The helper |
|---|---|---|---|
| 14:00 | a helper asks for permission | *waiting for a person* | on its stool |
| 15:00 | the seat's reporter is updated, the ordinary step of `fleet-reporter/UPDATES.md` (`:18`), which restarts its flusher | *waiting for a person* | **leaves**, closed `aborted` / `reap_reporter_restart` |
| 15:00 to 20:00 | nothing | *waiting for a person* | not drawn |
| 20:00 | the person approves; the command runs and finishes at 20:01 | *waiting* until the helper's turn ends or a person types there: the reporter no longer holds the command's id (`plan-16008-permission-wait.md` § 5.3 sequence 32) | not drawn, though it is working |
| later | the helper stops | the pennant comes down | not drawn |

**The cause is the reporter's restart reap, which loses every running helper.** A flusher that starts
closes every call its index holds from before its own start (`fleet-reporter/fleet-reporter.js:5196-5204`),
dispatches included. For each it sends a `tool.end` and a `subagent.stop`, `aborted` with
`close_source: reap_reporter_restart` (`reapOne()`, `:2635-2649`), and deletes the call from its index
(`reap()`, `:2651-2662`). From then on the helper's commands name no dispatch (`parent_call_id` is null,
`:3034-3038`), and its real stop finds no call to close and sends nothing (`subagent_stop_unmatched`,
`:3244-3257`). The request is not touched and stays open. The same happens to every helper at every
reporter restart, waiting or not.

**Why the server does not paper over it.** An earlier revision of this plan had the fold withhold that
close from a helper while its seat waits. Its review refuted it: the row then stays open with nothing
on the seat able to close it, since the helper's stop is never sent. A helper that finished during the
wait is drawn until an hour after the wait; the desk reads *working* after its turn has ended, because
any open call makes it so (`app/Fold/Derivation.php:56-58`, `app/Fold/SeatFacts.php:88-89`); and each
later wait renews the row. The rule is withdrawn.

**A machine waking from sleep** can reach the same reap: a hook of the seat that runs between the wake
and the resumed flusher's next lock renewal finds the lock older than 90 seconds and starts a second
flusher (`maybeRespawnFlusher()`, `fleet-reporter.js:3523-3533`; `acquireLock()`, `:4087-4095`;
`renewLock()`, `:4107-4110`), which reaps every older call. Read from the code, not driven. From reporter
`0.11.6` that second flusher closes nothing, because the machine did not restart
(`plan-16156-binding-survives-restart.md` § 4.3 row 14, which marks what a sleep does to the reported
uptime as unverified).

### 3.7 One sign of life per wait

**Decided by the operator on 2026-12-30** (register item `opq-1798612498-3e19`, option A, the
recommended one; recorded on card#16149, comment 24812):

> A helper is kept through a wait only if it has started a command since the last wait ended, or was
> launched since then. In the example the dead helper leaves at 10:00 on Monday and the 09:30 prompt
> does not keep it.

The question said that the rule had not been through a design review against the code. This section
and [§ 3.2](#32-the-hold-in-the-sweep), [§ 3.3](#33-the-end-of-the-wait-in-the-fold) are that rule
written against the code. One part of it, *a command at work when the last wait ended* below, is not
in the words quoted above: the seat added it after review (*the sign of life, in full*, below). It has
been through one design review, which required corrections
([§ 16](#16-what-the-reviews-changed)), and has not passed one ([§ 10](#10-the-build)).

**The defect it answers**, found by the second review. [Ruling 3](#13-the-rulings)'s own example: a
terminal is killed on Friday while a helper's prompt waits. The helper is dead and nothing was
reported, so its row is open. On Monday at 09:00 someone starts a session on the seat: the request ends
([§ 5](#5-how-the-wait-ends-in-every-sequence) row 9) and the dead helper has a ceiling of 10:00. At
09:30 the new session's agent asks for permission and is answered at 09:31. As first designed, the
hold covered every open dispatch row of the seat and the statement every such row whose ceiling was at
or after the request's receipt, so the dead helper's ceiling moved to 10:31, and again at each further
prompt on that seat: it left only after an hour in which no wait began there. Nothing else takes that
row off. Its `session_ref` names the killed session; the new session's end closes only rows of its own
session (`Projector.php:270-271`), and the killed session's own `inferred_silence` end leaves dispatch
rows open (`:273`). The same held for any helper whose stop was lost, on any seat that prompts often.

**The rule, word by word, in what the server already holds.**

| The rule's words | What the server reads | Where the fold writes it |
|---|---|---|
| *a wait* | the stretch in which the seat has at least one row of `attention_requests` with `resolved_at IS NULL`. It is the desk's wait, the fact its pennant reads (`SeatFacts::for()`, `app/Fold/SeatFacts.php:85-86`), and not one request's | `Projector::attentionRequest()`, `Projector.php:1118-1128` |
| *the last wait ended* | the newest `resolved_at` of the seat's requests at which no other request of the seat was open | `Projector.php:1167`, from the reporter's resolution; `:415`, from the server's two exits, which pass the event's `event_time` (`:333`, `:395`) |
| *was launched* | the dispatch row's own `calls.opened_at` | `Projector.php:629`, from its `tool.start`; `:851`, when its `subagent.spawn` is folded first |
| *the last wait began* | the `opened_at` of the request whose resolution ended it; where several were resolved at that instant, the earliest `opened_at` among them | `Projector.php:1126` |
| *has started a command* | the `calls.opened_at` of a row whose `parent_call_id` is the dispatch's `call_id` | `Projector.php:626`, `:629`. Every such command already reaches `helperStartedACommand()` (`:645-647`) |
| *since* the last wait ended | strictly later than its end, on the seat's clock; **or** started strictly later than its beginning and not closed by the seat when it ended | every column compared holds an `event_time` of the same seat |
| *not closed by the seat when it ended* | the command's `closed_at` is null; or its `close_source` is one the server writes with no close of that command from the seat behind it: the two of `ServerClose::GUESSES` (`app/Fold/ServerClose.php:21`), and `server_session_close`, which a session's end writes; or its `closed_at` is strictly later than the wait's end | a wire close writes its `event_time` (`Projector.php:729`); the sweep's closes, `Sweep.php:318` and `quiesce()`; a session's end, `Projector.php:270-276` |

**The sign of life, in full.** A helper has one since the seat's last wait if any of three things is
true of it:

1. it was **launched after that wait ended**;
2. it **started a command after that wait ended**;
3. it had **a command at work when that wait ended**: a command it started after that wait began,
   which the seat had not closed when the wait ended.

**Parts 1 and 2 are the operator's decision. Part 3 is the seat's addition, made after review.** The
ruling quoted above keeps a helper *only if it has started a command since the last wait ended, or was
launched since then*; part 3 also keeps one whose command was started before that end. The operator
was told on 2026-12-30 what part 3 costs (a dead helper with a command started during another wait is
kept through one more wait) and of the hole it leaves. No
objection is recorded. That is not an approval, and part 3 is the operator's to take out: without it
the rule is parts 1 and 2, and the helper of the route below leaves beside a desk that waits for it.

A seat with no earlier wait keeps every helper (below).

**Read 1, when the seat's last wait ended, and when it began:**

```sql
SELECT r.resolved_at,
       (SELECT MIN(m.opened_at) FROM attention_requests m
         WHERE m.seat_ref = r.seat_ref AND m.resolved_at = r.resolved_at) AS began
  FROM attention_requests r
 WHERE r.seat_ref = :seat_ref AND r.resolved_at IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM attention_requests o
                    WHERE o.seat_ref = r.seat_ref AND o.id <> r.id
                      AND o.opened_at <= r.resolved_at
                      AND (o.resolved_at IS NULL OR o.resolved_at > r.resolved_at))
 ORDER BY r.resolved_at DESC LIMIT 1
```

It is asked only while a request of the seat is open: by the hold, which has just read that one is,
and by the fold before it writes a resolution. Every resolution inside the wait in progress is then
covered by a request that was open at that instant, so the answer is the moment the pennant last came
down **before** this wait. It reads the seat's requests by `ix_open` (`(seat_ref, resolved_at)`),
newest first, and stops at the first that qualifies. `began` is read for that one row, by the same
index: all the requests resolved at one instant qualify together, and the earliest opening among them
makes the answer the same on every run. An `ORDER BY` that breaks the tie instead makes MariaDB test
every resolved request of the seat before it sorts ([§ 8](#8-the-reporter)).

**Read 2, which helpers have a sign of life since then, is two queries and a test in PHP.** It is one
function, given the candidate rows, `:last_wait_ended` and `:last_wait_began`.

*The first query is the caller's own*, and gives the candidates with their `id`, `call_id` and
`opened_at`: for the hold, the read of the due rows that `orphanCloses()` already makes
(`Sweep.php:291-296`, by `ix_open` on `calls`, `(seat_ref, closed_at)`), with those columns added;
for the fold, [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s `WHERE` as a `SELECT`, by the same index;
for pull request 2's trigger, its read of the rows closed `server_offline`.

*The test in PHP*, on those rows:

```
if :last_wait_ended is null: every candidate has its sign of life      -- a seat with no earlier wait
kept = the candidates whose opened_at > :last_wait_ended                -- 1, launched after it ended
rest = the others
if rest is empty: return kept                                           -- no second query
kept += the candidates among rest whose call_id the second query returns
```

*The second query*, for `rest` only, answers parts 2 and 3 of the sign at once:

```sql
SELECT DISTINCT c.parent_call_id
  FROM calls c
 WHERE c.seat_ref = :seat_ref
   AND c.opened_at > :last_wait_began
   AND c.parent_call_id IN (:call_ids_of_rest)
   AND (c.opened_at > :last_wait_ended                                -- 2, started after the wait ended
        OR c.closed_at IS NULL                                        -- 3, started during it, and the
        OR c.close_source IN ('server_orphan', 'server_offline',      --    seat had not closed it when
                              'server_session_close')                 --    it ended. Read 2's own list:
        OR c.closed_at > :last_wait_ended)                            --    ServerClose::GUESSES and one more
```

The `close_source` list is a constant of read 2's own, holding the two members of
`ServerClose::GUESSES` and `server_session_close`. `GUESSES` itself is not widened: a helper's return
and the statement of [§ 3.3](#33-the-end-of-the-wait-in-the-fold) read it, and a dispatch that a
session's end closed must stay out of both. Why a session's end is on this list, and what each close
a command can be given reads as on the live path and on a replay, is in
[§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not).

It is one range of `ix_step` on `calls` (`(seat_ref, opened_at)`,
`database/migrations/2026_12_23_000300_add_the_step_index_to_calls.php`) from the last wait's
beginning: the commands the seat started since its pennant last went up, filtered by their parent and
by whether they count. A wait's beginning is before its end, so the one range covers both parts.
`calls` has no index on `parent_call_id` (the `calls` block of
`database/migrations/2026_08_26_000000_create_fold_tables.php` and the two later migrations that add an
index to it; `grep -rn "parent_call_id" server/database/migrations` prints the column alone), and none
is added: the function answers for a helper launched after the last wait's end from its own row, and
runs the second query only for one launched before it. Written as one statement, with the commands
read as a correlated `EXISTS` under the candidates, MariaDB does not take `ix_step`: it reads every
call of the seat through `ix_open`. Both shapes were run on made-up rows
([§ 8](#8-the-reporter)), and the build's `EXPLAIN` on the real schema is the check that the query it
ships takes `ix_step`.

**A command at work when the last wait ended: why it counts, and what it costs.**

*The route it is there for.* One seat, one terminal, two helpers, nothing lost.

| Time | What happens | What the server has |
|---|---|---|
| 13:59:54 | helper A starts a command that needs approval | A's command, opened 13:59:54 |
| 14:00 | A's prompt | request R1 opens. The reporter records on it the commands that are open at the ask, which is A's (`waitsAtAsk()`, `fleet-reporter/fleet-reporter.js:3380-3392` at `389eba6f`) |
| 14:02 | helper B starts a long command that needs no approval to start | B's command, opened 14:02, and B's ceiling at 15:02. Nothing joins it to R1: only a second ask adds commands to an open request (`joinWaits()`, `:3396-3402`; `openAttention()`, `:3455-3462`) |
| 14:05 | a person approves A's command, and it finishes | R1 is resolved at 14:05, when the one command recorded on it closes (`dropFromWaits()`, `:3424-3434`). The desk's last wait is 14:00 to 14:05. B has an hour from then, to 15:05 ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)) |
| 14:08 | B's command, still running, needs a person: a network host to approve, or a tool server asking for input | request R2 opens. B starts no new command |
| 15:05 | nobody has answered | B was launched before 14:05 and its newest command, of 14:02, was started before 14:05. Parts 1 and 2 of the sign refuse B, and B would leave beside a desk that waits for it. **Part 3 keeps it:** the command of 14:02 was started after 14:00 and the seat had not closed it at 14:05 |

The narrower door to the same state needs no long command: B starts an ordinary command that needs
approval less than about six seconds before A's wait ends, and its own prompt, which follows a
command's start by about that long in the sample, opens R2 just after. That command too was started
before the last wait ended.

*What the server holds for B's command at 15:05.* It is not open: an ordinary command has a ceiling
of 15 minutes (`ORPHAN_ORDINARY_MS`, `Projector.php:59`), so the sweep closed it at 14:17 as
`server_orphan` ([§ 2](#2-what-ends-the-picture-of-a-waiting-helper-today) row 2). That close is the
server's guess, on the server's clock, and says nothing about the command. So the rule reads a close
in `ServerClose::GUESSES` as no close, and compares a `closed_at` with the wait's end only where the
seat wrote it. A rebuild runs no sweep and finds the same command open, or, where the command's
session has ended since, closed `server_session_close` at that end; the rule reads that close as no
close too, so it reads the command the same way on both paths
([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)).

*Why the command must have started after the last wait began.* Without that bound, any command the
seat never closed would be a sign of life at every later wait. In the operator's example the dead
helper's command of Friday 16:59:54 is never closed by the seat; it would keep the helper through the
09:30 prompt, and through every prompt after it. The bound is what tells the two apart: that command
was started before Friday's wait began at 17:00, and it is the command that wait was about. T12 holds
it, and T18 holds that a command counts for the wait after the one it started in and for none later:
by the next wait, the last wait is a later one, and the command was started before it began.

*What it costs.* **A helper that died in the middle of a command it started while its desk was
already waiting is kept through the next wait at that desk too**, and an hour more. The server cannot
tell that command from B's above. No wait after that keeps it. This is the whole cost of part 3, and
it is stated here once.

*What part 3 does not reach.* A command that was started **before** the last wait began, ran through
the whole of it, and needs a person only afterwards. On the server it is the dead helper's command of
the operator's example, row for row: started before the wait, not closed by the seat when it ended.
The operator's decision is that such a helper leaves, so this one leaves too, at its hour, beside a
desk that waits for it, and is back at its next command
([§ 5.1](#51-the-sequences-the-rule-of--37-decides) row 32). That sequence needs the helper to be in
another terminal than the one whose request made the wait, or the wait to end because a person typed:
in one terminal a permission request records every agent that has a command open in the session
(`waitsAtAsk()`, `fleet-reporter/fleet-reporter.js:3380-3392` at `389eba6f`), this helper's command
among them, and the answer to the other helper does not end the wait. And where two terminals' requests
overlap, the last wait is read as beginning when the request that ended it opened, which can be later
than the moment the pennant went up; a command started in the earlier part of such a wait is not
counted. And where a `/clear` ended the last wait, the helper is carried to the new session, and what
becomes of its running command depends on the seat's reporter (card#16177). **Older than `0.11.15`:** the
reporter closes that command on the wire at the instant it ends the session and resolves the request
(`reapSessionBoundary()`, `:2711-2735`), so the command's `closed_at` is not later than the wait's end and
does not count; a carried helper that needs a person afterwards, having started nothing since, leaves an
hour after the `/clear`. **From `0.11.15`:** the command is carried with its helper, so its row is open at the
wait's end and it counts when it was started during that wait, one that never reports a finish included.
The server cannot tell from a row which reporter wrote it. Both are read from the code, and this rule was run on neither. **Unverified** that a helper's command which is already running raises a notice the reporter
turns into a request, which the long-command route rests on. The harness's hooks reference says a tool
server can ask for input *during a tool call* (its `Elicitation` event and its `elicitation_dialog`
notice, <https://code.claude.com/docs/en/hooks.md>, read 2026-12-30), and the reporter opens a request
on that notice (`NOTIFICATION_KIND`, `fleet-reporter/fleet-reporter.js:184-188`); that a helper's
tool call does so was not captured, and that a running shell command asks for a network host's
approval is unsourced. A capture on an interactive seat would show both, and under which session the
notice arrives. The six-second route rests on none of this.

**A seat with no earlier wait.** Read 1 finds no row and `:last_wait_ended` is null: every helper was
launched since "never", so every open helper of the seat is kept, as in the design before the
decision. The null is handled as its own case, first, and not passed on to the second query: nothing
is later than null in SQL, and a function without that case keeps nobody on a seat's first wait (T1
turns red on it). A wait that ended more than 14 days ago is the same case: resolved requests are purged
14 days after they were resolved (`app/Sweep/Purge.php:96`, `:132`). That cannot keep a helper the
rule refused, because such a helper's row was closed at its hour, 14 days before.

**The first wait after the deploy, for helpers already on the floor.** There is nothing to fill in:
the rule reads columns the store already holds, for waits and commands from before the deploy as for
those after it. A helper on the floor at the deploy has a ceiling only the fold wrote, an hour after
its launch or its last command. At its seat's first wait after the deploy it is kept if that launch or
command is later than the end of the seat's last wait, which the store has from before the deploy;
if not, it leaves at its hour, which is when it would have left before the deploy. No helper leaves
earlier than it does today. A wait that is open when the server is deployed holds its helpers from the
first pass that finds one due.

**Why the wait is the desk's and not one request's.** Two terminals on one seat each raise a request;
the second terminal's is answered first. If that answer counted as *the last wait ended*, the first
terminal's helper, silent because it waits, would have no sign of life after it and would leave at its
next hour beside a desk that still says a person is needed: the defect this card exists to remove.
Read 1's `NOT EXISTS` is that distinction, and T11 holds it.

**Why the seat's clock.** The server stores no receipt time for a resolution (`attention_requests` has
`resolved_at` and no `resolved_received_at`, `create_fold_tables.php:184-203`), so the end of a wait
exists on the seat's clock only. A helper's launch and commands exist on both, and so does a close the
seat sent. Comparing the seat's
clock with itself is exact on a seat whose clock runs twenty minutes ahead; comparing a command's receipt
with `resolved_at` is not, and T13 runs on such a seat for that reason. `resolveOnSeatActivity()`
already orders a request against an event this way (`Projector.php:370-372`, `:386`).

**What a person sees.** The operator accepted the first and the third of these with the rule. The
second, and the last sentence of the fourth, follow from part 3, the seat's addition.

- *A live helper that asks twice is kept both times.* Its second prompt is about a command it started
  after the first wait ended: the reporter sends a command's `tool.start`, naming its dispatch, when
  the command is about to run (`fleet-reporter/fleet-reporter.js:3064`, `:3079-3084` at `389eba6f`),
  and the request follows it (in the sample, within 15 seconds: the first row of the table below).
- *A live helper whose command was started while its desk waited for another helper, and that asks
  once that wait is over, is kept* (the route above;
  [§ 5.1](#51-the-sequences-the-rule-of--37-decides) rows 29 and 30).
- *A live helper that only thinks, for more than an hour, across two waits of other agents at its
  desk, leaves the floor* at its hour and is back at its next command (`helperStartedACommand()`,
  `Projector.php:702-714`, card#16148). That command is a sign of life, so the wait in progress keeps
  it from then on.
- *A dead helper is drawn through the wait it died in, or the first wait after its last command, and
  for an hour after that wait.* One that died in the middle of a command it started during a wait is
  drawn through the next wait as well (row 31). The server still cannot tell it from a helper that
  waits ([§ 3.1](#31-which-helper-is-the-one-waiting)). What the rule ends is the renewal.

**What the rule does not keep, stated so that nobody finds it later.**

- *A helper that asks twice with no command started between.* A prompt for input, or an elicitation,
  is raised with no command behind it. A helper answered at 14:05 that asks again at 14:10, having
  started nothing since, is kept only to 15:05, the hour from the first answer, and comes back at its
  next command. **Unverified** whether a helper raises such a prompt at all: the sample's waiting
  helpers were paired to `permission_required` requests only. A count of a seat's `input_awaited` and
  `elicitation` requests that follow no helper command would show it.
- *A helper whose pennant came down while its prompt still waits* (the limits
  `plan-16008-permission-wait.md` § 7.2 states; [§ 5](#5-how-the-wait-ends-in-every-sequence) rows 4,
  15, 16 and 17). It has an hour from then, as before. A later wait at that desk no longer keeps it,
  because it has started nothing since the pennant came down, unless the command it asks about was
  started while the desk was already waiting, which buys it that one later wait. It is back at its
  next command.
- *A helper whose command was started before the desk's last wait began, ran through it, and asks only
  afterwards* (above; row 32).
- *A helper whose command was started in the earlier part of a wait made of two terminals' overlapping
  requests, and that asks once that wait is over* (above). Terminal 1 asks at 14:00; a helper in
  terminal 1 starts a long command at 14:02; terminal 2 asks at 14:03; terminal 1 is answered at
  14:04 and terminal 2 at 14:10. The pennant was up from 14:00 to 14:10, and the last wait is read as
  14:03 to 14:10, so the command of 14:02 was started before it began.
- *On a seat whose reporter is older than `0.11.15`, a helper carried across a `/clear` that ended the wait,
  whose command was running at that moment* (above; [§ 5](#5-how-the-wait-ends-in-every-sequence) row 6). It has an hour from the `/clear`, and
  a later wait at that desk does not keep it until it starts a command.

**The narrower rule that was not taken: limit the hold and the statement to the waiting session**, so
that they touch only dispatch rows whose `session_ref` is the request's. It was the second review's
proposal for the same defect. A request row and a dispatch row
each hold a `session_ref` (`Projector.php:1120`, `:620`, `:848`), set from the `session_id` of the event
that opened them and never rewritten; a row carried across a context clear keeps the session it was
opened in (`:296-297`), although the reporter moves its own index entry to the new session
(`fleet-reporter.js:1946-1953`).

**It does not hold up, by measurement.** Read on the development sandbox's store on 2026-12-30:

| What was counted | Result |
|---|---|
| helper commands opened in the 15 seconds before a `permission_required` request of their seat and still open 30 seconds after it | 35, on 3 seats, from 34 requests between 2026-12-16 and 2026-12-23 |
| … whose own `session_ref` is the request's | 35 of 35 |
| … whose **dispatch row's** `session_ref` is the request's | 29; it is another session's in **6** |
| dispatch rows with at least one helper command, over the whole store | 10,320 |
| … with a command filed under another session than the row's own | 2,579 |

So a helper's notice arrives under the session its commands are filed under, in every case seen. But
that is another session than its dispatch row's for 6 of the 35 waiting helpers, and for a quarter of
all helpers. With the narrowing, those helpers would leave at their hour while their own desk waited:
the defect this card exists to remove. **Why** the sessions differ so often was not established: a
context clear is one cause in the code, and the count is too high to assume it is the only one. The
pairing of a command to a request in the first row is by seat and time, as in
`plan-16106-helper-ceiling.md` § 4.3; the reporter's own tests author their payloads and show nothing
about the harness.

The queries:

```sql
SELECT SUM(c.session_ref = r.session_ref), SUM(c.session_ref <> r.session_ref),
       SUM(d.session_ref = r.session_ref), SUM(d.session_ref <> r.session_ref),
       COUNT(DISTINCT r.id), COUNT(DISTINCT r.seat_ref)
  FROM attention_requests r
  JOIN calls c ON c.seat_ref = r.seat_ref AND c.parent_call_id IS NOT NULL
       AND c.opened_received_at BETWEEN r.opened_received_at - INTERVAL 15 SECOND AND r.opened_received_at
       AND (c.closed_received_at IS NULL OR c.closed_received_at > r.opened_received_at + INTERVAL 30 SECOND)
  LEFT JOIN calls d ON d.seat_ref = c.seat_ref AND d.call_id = c.parent_call_id
 WHERE r.notification_kind = 'permission_required';
SELECT COUNT(*), SUM(x.other) FROM (
  SELECT d.id, MAX(c.session_ref <> d.session_ref) other FROM calls d
    JOIN calls c ON c.seat_ref = d.seat_ref AND c.parent_call_id = d.call_id
   WHERE d.is_dispatch = 1 GROUP BY d.id) x;
```

The operator's rule needs no session at all: it tells a helper that has been heard from since the last
wait from one that has not, by `call_id`, which a context clear does not change. Two things the
narrower rule was meant to end therefore stay seat-wide, on purpose: two terminals on one seat, where
the second terminal's silent helper is kept by the first terminal's wait if it has its sign of life
([§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended)), and a context clear during
a wait, where the carried helper is kept whichever session its row names.

**Other ways of reading the sign, weighed and not taken.**

- *A column on `calls` for the receipt of a helper's last command.* It would make read 2 one
  comparison on the dispatch row. It is a migration and a second writer for a fact the store already
  holds, and the comparison would still need the wait's end on the same clock, which is not stored.
- *The ceiling alone.* `orphan_due_at` is an hour after the last thing that wrote it, and the hold and
  the end of a wait write it too, so it cannot say whether that thing was a command.
- *The newest resolution of the seat as the last wait's end*, with no regard to what else was open. It
  is one index read. It takes a waiting helper off beside a waiting desk whenever another request of
  the seat is answered first (above; T11).
- *A helper may be kept by one wait in its whole life.* Simpler still, and it would take a live helper
  off at its second prompt, against the operator's words.
- *Any command the seat has not closed, whenever it was started.* It would reach the command that ran
  through a whole wait. It also makes the dead helper of the operator's example a helper with a sign
  of life for good (above).
- *Only a command started after the last wait ended*, with no part 3. It refuses the helper of the
  route above while its desk waits for it; T17 turns red on it.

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
[Ruling 2](#13-the-rulings) records the choice and its alternative.

**The lobby's long-call flag stays on for the wait.** The directory plaque, the roster and the notice
board flag a dispatch open for more than ten minutes (`FLOOR.md` § 12, *Long-call threshold*, `:13485`).
A kept helper is such a dispatch, so *has had a helper out for …* counts the whole wait. That is
Question C of `plan-16106-helper-ceiling.md` § 11, answered `keep-flag`.

## 5. How the wait ends, in every sequence

One rule reads every row but 11 and 12: **a helper that was launched, or started a command, since the
desk's last wait ended is kept while the pennant is up, and has an hour from the moment it comes down.**
A command started during that last wait and still running at its end counts
([§ 1](#1-the-rule-in-the-products-terms)).
Rows 1 to 20 are about such a helper: the one that waits is one whenever the command it asks about was
started after the desk's last wait ended, or during it and was unfinished at its end, which is every
case but those [§ 3.7](#37-one-sign-of-life-per-wait) lists as not kept. Of those, the ones with a
command behind them are row 32, the second half of row 6, rows 4 and 15 to 17 at a later wait (a
helper whose pennant came down while its prompt still waits), and a command started in the earlier
part of a wait made of two terminals' overlapping requests, which has no row here. Rows 21 to 32 are the
sequences in which
[§ 3.7](#37-one-sign-of-life-per-wait)'s rule decides, and include a helper that is not one. *Leaves at its hour* below means: if it starts no command in that hour, the sweep
closes it, and its next command brings it back (card#16148).

| # | What a person does, or what happens | The desk | The helper |
|---|---|---|---|
| 1 | answers **yes**; the command runs and finishes | the pennant comes down when the command finishes, or later if another agent of the session still has something open (`plan-16008-permission-wait.md` § 5.3, sequences 1 and 4) | kept until then; an hour from then; works on |
| 2 | answers **no**, and the helper's turn ends | the pennant comes down at the helper's stop | leaves at its stop |
| 3 | answers **no** and types what to do instead in the prompt's comment field; the helper carries on | the pennant stays until that helper's turn ends or a person types in the terminal (sequences 6b and 8) | on its stool throughout; it is working, and each command renews it anyway |
| 4 | types an instruction into that terminal | the pennant comes down | an hour from then. If its prompt is in fact still waiting (sequence 24), it leaves at its hour and comes back at its next command |
| 5 | ends the session in the ordinary way (exit, logout) | the wait ends with the session | closed on the wire by the session's reap, at once |
| 6 | clears the context (`/clear`), on a seat whose reporter is older than `0.11.15` | the wait ends with the old session | carried to the new session by the reporter, still open; an hour from then. Its running command is not carried: the reporter closes it at that instant, so a later wait at that desk does not keep the helper until it starts a command, and one that needs a person before then leaves an hour after the `/clear` ([§ 3.7](#37-one-sign-of-life-per-wait), *what part 3 does not reach*) |
| 6a | clears the context (`/clear`), on a seat whose reporter is `0.11.15` or later (card#16177) | the wait ends with the old session | carried to the new session with its running command, both still open; an hour from then. A command it started during the wait counts as a command started since ([§ 3.7](#37-one-sign-of-life-per-wait)), so the next wait at that desk keeps the helper, and so does one that never reports a finish. A command started before that wait began does not count, as in row 32 |
| 7 | closes the terminal and the harness reports the session's end | as 5 | as 5 |
| 8 | **the terminal is killed and nothing is reported** | *waiting for a person*, as today, until row 9 or 10 | **kept for as long as the desk says so** |
| 9 | then: a session starts on that seat (`startup`, `resume` or `fork`) | the wait ends (`resolveOnSeatActivity()`, `Projector.php:378-396`) | an hour from then, then leaves. A dead helper is drawn for that hour and no longer: a wait that begins on the seat inside it does not keep it (row 21) |
| 10 | then, or instead: the seat is out of contact for 15 minutes (the machine is off, asleep or cut off) | *offline* | leaves, closed `server_offline` (`Sweep::quiesce()`). A machine that never returns never shows it again |
| 11 | then, or instead: the machine reboots, which restarts the seat's reporter | *waiting for a person* still, until row 9 | leaves for good, closed on the wire `reap_reporter_restart`; here the helper is in fact dead. If the reboot took 15 minutes, row 13 first. On a seat whose runtime does not report the machine's restart (`plan-16156-binding-survives-restart.md` § 4.2, 5a and 5b) no reap is sent: the dead helper stays through this wait and an hour more, as in row 9 |
| 12 | the reporter restarts while the harness and the helper live on (an update) | *waiting for a person* still | **stays**, on a reporter from `0.11.6` (card#16156), for as long as this plan's rule keeps a waiting helper. On an older reporter it leaves for good, as 11, though it is alive ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)) |
| 13 | the seat goes out of contact for 15 minutes and comes back, still waiting | *offline*, then *waiting for a person* again | leaves at the 15 minutes; between pull requests 1 and 2 it is back only at its next command, which follows the answer. With pull request 2 it is back within a minute of the seat's return ([ruling 1](#13-the-rulings)), unless the machine also restarted (row 11). A helper with no sign of life since the desk's last wait is not put back (row 26) |
| 13a | as 13, and the person answers just after contact is lost, in a batch the reporter had built with no heartbeat due. That batch is sent first when contact is back | *offline*, then *working* | leaves at the 15 minutes; the wait is over before the first heartbeat, so it is back at its next command |
| 13b | **the seat's reporting is switched off** (`enabled: false` in the reporter's configuration) while a helper waits | *reporting off*, whether or not the prompt is answered: neither the answer nor the helper's stop is sent, and heartbeats go on | leaves at its hour, as on a desk that is not waiting. Kept, it would never leave: no event would end the wait, and quiescence never comes. With reporting on again it is back at its next command, although the desk may read *waiting for a person* before then ([ruling 4](#13-the-rulings)) |
| 14 | the seat goes out of contact for less than 15 minutes | *stale*, then *waiting* again | kept: the hold reads the request and the reporting switch, not the link |
| 15 | a second terminal starts on the seat while the first waits (`plan-16008` § 7.2, accepted) | the pennant comes down, though the prompt waits | an hour from then, then leaves; back at its next command. A wait that begins on the seat inside that hour does not keep it: it has started nothing since the pennant came down, and the command it asks about was started before that wait began (if it was started during it, that one later wait keeps it). The first terminal's next prompt follows a command of the helper's, so the helper is back before the pennant is |
| 16 | a scheduled task fires in the terminal, or the harness submits a prompt the reporter does not recognise (§ 7.2) | the pennant comes down | as 15 |
| 17 | the guessed close, the failed turn, the restart that forgets helpers (§ 7.2) | the pennant comes down | as 15, for a helper still open |
| 18 | a command that never reports its end keeps the request open after the answer (§ 7.1) | the pennant stays until that agent's turn ends or a person types | kept for as long, which changes nothing for a helper at work |
| 19 | the resolution is lost on its way to the server, or one of the races of § 7.3 leaves the server's request open | *waiting* until the session ends or a session starts on the seat | kept for as long |
| 20 | a seventeenth session evicts the waiting one (§ 7.3) | unchanged by this plan | closed on the wire by that eviction's reap |

**What takes a helper off the floor after its terminal was closed**, gathered from the rows: the
session's own end (5, 7); or, for a terminal killed with nothing reported, the next session that starts
on the seat and the hour after it (9). The seat going out of contact for 15 minutes takes it off too
(10), until the seat is back and still waiting (13); a machine restart takes it off for good (11), and so
does any restart of a reporter older than `0.11.6` (12). **Nothing else does.** A seat whose terminal was killed and on which nobody starts a session again shows
a waiting desk and its helper until somebody does: that is one wait, and the rule keeps a helper through
one. The desk already behaves so
(`plan-16008-permission-wait.md` § 7.1, last row, and § 4.3's fix N, rejected for leaving a sign nobody
can clear); this plan makes the helper share that limit and adds no second clock
([ruling 3](#13-the-rulings)).

Whether closing a terminal's window makes the harness report the session's end (row 7) or not (row 8)
is **unverified**; both rows are designed.

### 5.1 The sequences the rule of § 3.7 decides

**Row 21, the example the operator was asked on.** One seat, one machine that stays on.

| Time | What happens | The desk | The dead helper | Why |
|---|---|---|---|---|
| Friday 17:00 | a helper asks for approval of a command it started at 16:59:54 | *waiting for a person* | on its stool | it started a command since the desk's last wait: kept |
| Friday 17:30 | the terminal is killed; nothing is reported | *waiting for a person* | on its stool | row 8 |
| the weekend | nothing | *waiting for a person* | on its stool | the hold, once an hour ([§ 3.2](#32-the-hold-in-the-sweep)) |
| Monday 09:00 | a new session starts on the seat | the pennant comes down | on its stool, **until 10:00** | row 9: the wait ends, and the helper has its hour ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)) |
| Monday 09:30 | the new session's agent asks for approval | *waiting for a person* | on its stool, until 10:00 | its hour is still running |
| Monday 09:31 | a person answers | the pennant comes down | on its stool, **still until 10:00** | the last wait ran from Friday 17:00 to Monday 09:00. The helper has started nothing since 09:00, and its one unfinished command was started at 16:59:54, before that wait began: the statement leaves its row alone |
| Monday 10:00 | the helper's hour is up | as the new session has it | **leaves** | closed `server_orphan`, as a silent helper on any desk |

Had the 09:30 prompt gone unanswered past 10:00, the helper would leave at 10:00 all the same, beside a
waiting desk: the hold asks the same question and gets the same answer. That desk's pennant is then for
the new session's prompt, and the new session's own helpers stay.

| # | The sequence | The desk | The helper | Where it is decided |
|---|---|---|---|---|
| 22 | **a live helper asks twice.** It asks at 14:00 and is answered at 14:05; it works; at 16:00 it starts another command that needs approval, and nobody answers until 22:00 | *waiting* 14:00 to 14:05 and 16:00 to 22:00 | kept both times, and has an hour from each answer | the second command was started at 16:00, after the last wait ended at 14:05 |
| 23 | **a live helper thinks for more than an hour across two waits of other agents.** Helper B last started a command at 13:50. Helper A asks at 14:00 and is answered at 14:31. A asks again at 14:40, and nobody answers until 18:00. B starts its next command at 15:50 | *waiting* 14:00 to 14:31 and 14:40 to 18:00 | A is kept throughout. B has an hour from 14:31; at 15:31 it has started nothing since 14:31 and **leaves**, beside a waiting desk; at 15:50 it **walks back in**, and from then the second wait keeps it, to 18:00 and an hour more | the hold at 15:31 ([§ 3.2](#32-the-hold-in-the-sweep)); the return is `helperStartedACommand()`, `Projector.php:702-714` (card#16148), which reopens the row the sweep closed and writes its `helper_returns` row; the hold at 16:50 finds the command of 15:50 |
| 24 | **two helpers on one seat, one dead and one alive.** Helper D started its last command at 12:59 and died at 13:00 with its stop lost. Helper A asks at 13:30 and is answered at 20:00, and asks again at 20:30 | *waiting* 13:30 to 20:00, and from 20:30 | A is kept both times. D is kept through the first wait and has an hour from 20:00; at 21:00 it leaves, beside a waiting desk | D started a command after the wait before 13:30, and none after 20:00. Had D's last command been started before the desk's previous wait began, the wait of 13:30 would not keep it at all, and it would leave when its own hour was up |
| 25 | **the event log is replayed** (`mezzanine:rebuild`) after any of rows 21 to 24 and 29 to 32 | as the events say | every ceiling is the one the live fold wrote. A helper the rule did not keep is open after the replay with a ceiling that has passed, and the next sweep pass closes it. In rows 29 and 31, B's command of 14:02 is closed `server_orphan` live; after the replay it is open, or, in row 31 once the flusher has ended the killed terminal's silent session, closed `server_session_close` at that end. It counts as unfinished in each of those states | [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not): the rule reads what a replay writes, and reads an open command, a guessed close and a session's close of a command alike |
| 26 | **the seat is out of contact across the wait.** For less than 15 minutes | *stale*, then *waiting* again | kept or not exactly as if the seat had been in contact: the rule reads no link | row 14 |
| | For 15 minutes or more, and it comes back still waiting | *offline*, then *waiting* again | every helper leaves at the 15 minutes (row 10). With pull request 2, a helper with a sign of life since the desk's last wait is back within a minute and is kept; **one without is not put back**. In row 21, a 20-minute loss of contact at 09:35 does not bring the dead helper back at 09:55 | [ruling 1](#13-the-rulings)'s fourth condition |
| 27 | **two terminals on one seat wait at once, and the one that asked last is answered first** | *waiting* until the second answer | both terminals' helpers are kept until the second answer. The first answer is not the end of the desk's wait | read 1 of [§ 3.7](#37-one-sign-of-life-per-wait); T11 |
| 28 | **a seat's first wait**, or its first wait after the server is deployed | *waiting* | on a seat with no earlier wait in the store, every open helper is kept. Otherwise the rule applies from the first pass, to helpers launched before the deploy as to any other | [§ 3.7](#37-one-sign-of-life-per-wait) |
| 29 | **a helper's long command begins during another helper's wait, and needs a person after it.** 13:59:54 helper A starts a command; 14:00 A's prompt; 14:02 helper B starts a long command that needs no approval to start; 14:05 A is approved and its command finishes; 14:08 B's running command needs a person; nobody answers | *waiting* 14:00 to 14:05, and from 14:08 | B has an hour from 14:05. At 15:05 it is **kept**, and for as long as the desk waits. A, alive, works on or stops as on any day | part 3 of the sign ([§ 3.7](#37-one-sign-of-life-per-wait)): B's command of 14:02 was started after the last wait began at 14:00, and the seat had not closed it at 14:05. With parts 1 and 2 alone B leaves at 15:05 beside a desk that waits for it. T17 |
| 30 | **a helper's command starts in the last seconds of another helper's wait.** As row 29 to 14:00; 14:04:57 B starts an ordinary command that needs approval; 14:05:00 A's command finishes and the wait ends; 14:05:03 B's prompt; nobody answers | *waiting* 14:00 to 14:05:00, and from 14:05:03 | B is **kept** at 15:05 and for as long as the desk waits | the same part: started at 14:04:57, after 14:00, and not closed at 14:05:00. T17's second leg |
| 31 | **what part 3 costs: a helper that died in the middle of a command it started during a wait.** As row 29 to 14:02, **with B in a second terminal of the seat**, which is killed at 14:03 with nothing reported, so B dies with its stop lost. A is answered at 14:05; A asks again at 14:30 and is answered at 15:30; A asks a third time at 15:40, and nobody answers until 18:00 | *waiting* 14:00 to 14:05, 14:30 to 15:30 and 15:40 to 18:00 | the dead B is **kept through the second wait**, where a dead helper with no such command would have left at 15:05, and has an hour from 15:30. At 16:30 it **leaves**, beside a waiting desk. A is kept throughout | during the second wait the last wait is 14:00 to 14:05, and B's command of 14:02 counts. During the third the last wait is 14:30 to 15:30, and that command was started before it began. The second terminal is what makes these times real: in one terminal A's request of 14:30 would record B's dead command with A's own (`waitsAtAsk()`), and the answer at 15:30 would not end that wait. T18 |
| 32 | **a helper's command from before the last wait runs through it and needs a person afterwards: not kept.** 13:55 helper B, **in a second terminal of the seat**, starts a long command; in the first terminal, 13:59:54 A's command, 14:00 A's prompt, 14:05 A is answered; 14:08 B's running command needs a person; nobody answers | *waiting* 14:00 to 14:05, and from 14:08 | B has an hour from 14:05 and **leaves at 15:05**, beside a desk that waits for it. It walks back in at its next command, which follows the answer | B's command was started before the last wait began. With B in A's terminal the sequence does not happen as written: A's request records B's open command with A's own (`waitsAtAsk()`), so A's answer does not end the wait; it then needs the wait to end because a person types an instruction there ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 4). On the server it is the dead helper's command of row 21, which the operator's decision lets go ([§ 3.7](#37-one-sign-of-life-per-wait), *what part 3 does not reach*). Not defended ([§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended)) |

## 6. The Stats page

**The collector does not change.** `Collector::helpers()` (`Collector.php:276-322`) counts a helper from
its open to the earliest of its ceiling, its close and its agent's first `offline_quiesce` transition
after it was last put on the floor, less each recorded absence. A kept helper's ceiling is always ahead
of the clock while the wait lasts ([§ 3.2](#32-the-hold-in-the-sweep)) and an hour past the wait's end
after it ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)), so the helper is counted through the wait,
which is what the floor showed. A helper the rule of [§ 3.7](#37-one-sign-of-life-per-wait) does not keep
is closed by the sweep at its ceiling, as on a desk that is not waiting, and is counted to that ceiling:
in the operator's example, to Monday 10:00 by every path.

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

> A helper that says nothing for an hour leaves the floor until its next command. While its agent waits
> for a person it stays, if it was launched or started a command after that agent's previous wait ended,
> or was still running a command it had started during that wait. A helper whose agent is cut off for
> 15 minutes leaves until its next command.

The second sentence follows the rule's three parts. *Since that agent last waited* would not do for
its third: the helper of [§ 5.1](#51-the-sequences-the-rule-of--37-decides) row 29 started its command
while the agent last waited, and is kept.

With pull request 2 the last of these gains *, or until its agent is back and still waiting for a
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
then it leaves, and it is back at its next command. A pennant raised again at that desk inside the hour
does not keep it, because it has started nothing since the first came down
([§ 3.7](#37-one-sign-of-life-per-wait)). That is today's picture with the helper's leaving
moved a little later. The desk then reads *working* and *unsure* as
`plan-16106-helper-ceiling.md` § 11 describes. The seat already shows `update_required`.

## 8. The reporter

**No reporter file changes**, so there is no cost to state for it: the hooks and the flusher run the
code they run today. `REPORTER_VERSION` is not moved by this card (`0.11.12` at `389eba6f`,
`fleet-reporter/fleet-reporter.js:72`), and `fleet-reporter/UPDATES.md` gains nothing. The rule of
[§ 3.7](#37-one-sign-of-life-per-wait) reads what the reporter already sends: a command's `tool.start`
with its `parent_call_id`, and a resolution.

**Server cost.** *The sweep:* `orphanCloses()` already returns early on a seat with nothing due
(`Sweep.php:298-300`). The new read, whether the seat has a request open, runs below that return, so it
runs only on a pass that finds a **dispatch** call due, and is one lookup by `ix_open` on `attention_requests`
(`(seat_ref, resolved_at)`). When it finds a request open, the two reads of
[§ 3.7](#37-one-sign-of-life-per-wait) follow: the last wait's end and beginning, over the seat's
requests by the same index, and, for a due helper launched before that end, the seat's commands since
that wait began by `ix_step`.
A helper that is kept is read again an hour later; one that is not is closed and not read again. The
write is one row for each helper kept, once an hour. *The fold:* one
`UPDATE` when a request is first resolved. It reads the seat's open calls and the calls the seat closed
since the request opened, through `ix_open` (`(seat_ref, closed_at)`) or `ix_dispatch_closed`
(`(is_dispatch, closed_received_at)`) of `calls`, whichever the optimizer costs lower, and writes the
dispatch rows among them. After a wait of hours on a busy seat that range is every command the seat
finished meanwhile. It is preceded by read 1, and read 2 runs over the rows it selects.

**The two reads, run.** On a private MariaDB 11.8.6, on made-up rows in tables with the columns and
indexes the reads use (not the migrations' own DDL): one seat with 100,002 calls over 14 days, half of
them a helper's commands, and 3,001 requests, one of them open. Read 2 was run with the last wait's
end bound to a day before the seat's newest call, so that 8,800 of its calls were started since. The scripts and their output are not
kept in the repository; the queries are those of [§ 3.7](#37-one-sign-of-life-per-wait) with these
values bound.

| The read | The plan `ANALYZE` printed | Rows read | Time |
|---|---|---|---|
| read 1, with the wait's beginning in its select list | `range` on `ix_open` of `attention_requests`, in index order, the two inner reads by `ix_open` | the first request tested qualified | about 1 ms |
| read 1, with the tie broken by `ORDER BY r.resolved_at DESC, r.opened_at ASC` | `range` on `ix_open`, `Using filesort` | every resolved request of the seat, each tested against the others | 4.7 s. **Not the shape to build** |
| read 2's second query, the last wait one minute long | `range` on `ix_step` of `calls`, `Using temporary` for the `DISTINCT` | 8,805 | about 15 ms |
| the same, the last wait six hours long | the same | 10,600 | about 17 ms |
| the same, the last wait 65 hours long on a seat that worked through all of it | the same | 28,300 | about 45 ms |
| read 2 as one statement, the commands as a correlated `EXISTS` under two candidates | `index_subquery` on `ix_open` of `calls`, keyed on `seat_ref` alone | every call of the seat, for each candidate | about 240 ms. **Not the shape to build** |

So the second query's cost follows the commands the seat started since its last wait **began**, which
is the cost of part 3: the range starts a wait earlier than it would for parts 1 and 2 alone. The host
was heavily loaded when these were taken, and the figures are one run each, so they show the plans and
the order of the times and no more.

**The build's queries, run on the migrations' own schema** (MariaDB 11.8.6, a private server on a loaded
host, one run each). The shape: 180,002 calls and 15,001 requests over 14 days on five seats, of which
one seat holds 100,002 calls and 3,001 requests; that seat has two helpers open, both launched before
its last wait ended a day earlier, and a request open for six hours.

The statement of [§ 3.3](#33-the-end-of-the-wait-in-the-fold) selects the helpers it renews, and writes
them by primary key. Its select, by the share of calls that are dispatches:

| Dispatches among the calls | The plan `ANALYZE` printed | Time |
|---|---|---|
| 1 in 500 | `ref` on `ix_dispatch_closed`, `ix_open` as a rowid filter | 1.0 ms |
| 1 in 200 | the same | 1.3 ms |
| 1 in 100 | the same | 1.4 ms |
| 1 in 50 | `range` on `ix_open`, `ix_dispatch_closed` as a rowid filter | 2.3 ms |
| 1 in 20 | `range` on `ix_open` | 4.0 ms |
| 1 in 10 | the same | 2.5 ms |

With `ix_open` forced, the 1 in 500 shape took 2.5 ms, so the query names no index.

| The read | The plan `ANALYZE` printed | Rows read | Time |
|---|---|---|---|
| read 1 | `range` on `ix_open` of `attention_requests`, in index order, no filesort | the first request tested qualified | 0.6 ms |
| read 1 alone, without the wait's beginning, with 2,192 resolutions inside the wait in progress | the same | 2,193 | 30 ms |
| read 2's second query | `range` on `ix_step` of `calls`, `Using temporary` for the `DISTINCT` | 7,243 | 11 ms |

**Pull request 2's read of the lost helpers**, once for each heartbeat of a seat that waits, on the migrations' schema with
100,000 calls of one seat over 14 days and dispatches from 1 in 20 to 1 in 1,000 of them: `range` on `ix_dispatch_closed` from
six hours back, 1 to 90 rows, under 0.5 ms. The read of the oldest open request before it was run on one request only.

**Not measured:** any of this on a real store. The build stops on a statement of § 3.3 whose plan uses
neither `ix_open` nor `ix_dispatch_closed` (a full scan of `calls`), on a read 1 that sorts or leaves
`ix_open` of `attention_requests`, and on a read 2 whose second query leaves `ix_step`.

## 9. Tests and proof

Every helper stop is the pair the reporter really sends, and every test keeps the agent's heartbeats
going, one a minute, as `plan-16106-helper-ceiling.md` § 7 requires of the tests it lists. A wait is an
`attention.request` six seconds after a helper's `tool.start`, the shape the sample shows.

**Pull request 1.** A new class beside `AHelperStaysForAsLongAsItIsHeardFromTest`, and additions to
`StatsCollectionTest`.

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| T1 | A waiting helper stays | a helper's command, then a request; the sweep each minute for six hours: the row is open throughout, `subagents_open` is 1, the seat renders `blocked`, the dispatch row never reads `server_orphan`, `helper_returns` is empty. The seat has no earlier wait | delete the hold: `server_orphan` at minute 60. Leave a seat with no earlier wait to the comparison (drop the null case from [§ 3.7](#37-one-sign-of-life-per-wait)'s read 2 and pass the null to its second query): nothing is later than null, so the same |
| T2 | The wait's end gives one fresh hour | at six hours the command's `tool.end` and `attention.resolved(granted)`: `orphan_due_at` equals that event's receipt plus 60 minutes to the millisecond; with nothing more, the row is open a minute before that and closed `orphan_timeout` one pass after | delete [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s statement: the ceiling is the sweep's. Hold on every pass regardless of a request: the row is still open. Read the last wait's end after writing the resolution: it is this resolution's own instant, the helper has nothing after it, and the ceiling is the sweep's |
| T3 | Only that seat's wait holds | two seats; a request open on the first: a silent helper of the second leaves at 60 minutes | drop `seat_ref` from the hold's read |
| T4 | Only helpers are held | during the wait the helper's pending command is closed `server_orphan` at 15 minutes, as today, and the dispatch stays | drop the dispatch filter from the hold: the command is open at minute 16 |
| T5 | Several helpers | A asks; B works and stops at minute 20; C says nothing: B's row closes at its stop, A and C are open at six hours, and C closes an hour after the wait ends | hold only the request's `call_id`: with two calls open it is null and A leaves at minute 60 |
| T6 | Every end of a wait | by a data provider over the ends: the reporter's `granted`, `human_input` and `denied`; a `session.end` that carries the dispatch; a `session.start` with `startup`. After each, the ceiling is that event's receipt plus 60 minutes. Then the reporter's resolution relabels a request the server ended: the ceiling does not move again | call the statement from `attentionResolved()` only: the two server ends fail. Drop *first resolution only*: the relabel moves it |
| T7 | A rebuild agrees | after `mezzanine:rebuild`. Legs (a), (b1) and (b2) compare every column of the helper's row. **(a)** a six-hour wait, then commands, then the stop. **(b1)** a six-hour wait ended by the terminal closing: the reap pair for the helper (`aborted`, `reap_session_boundary`), then the `session.end`, which is what resolves the request. **(b2)** helper A and the main agent's own command are both open at the ask; six hours on A's stop pair arrives (`subagent_stop_hook`), and the reporter's `attention.resolved` only later, when the main agent's command closes. In both the stop is folded before the resolution, with no command between. **(c)** a helper that died an hour before the request opened, closed by the sweep. Leg (c) compares **`orphan_due_at` only**: live the row is closed `server_orphan`, and a replay runs no sweep (`RebuildCommand::reset()` deletes `calls` and replays events, `app/Console/Commands/RebuildCommand.php:229-244`), so the rebuilt row is open with the default `close_source`, as [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 2 says. The ceiling is the one column of that row the statement could move. **(d)** T12's second leg, the operator's example with the 09:30 prompt answered at 11:00, comparing **`orphan_due_at` only** for the dead helper, for the same reason as (c): both paths hold Monday 10:00. **(e)** T17's third leg, a command the sweep closed on a guess before the wait it began in ended, comparing every column of helper B's row: live that command is closed `server_orphan` and rebuilt it is open, and both paths keep B and set the same ceiling at the second resolution. With the planted defect B leaves live at 17:00 and is kept on the rebuild. **(f)** the two-terminal sequence of [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not), in two sessions S1 and S2 of one seat: 13:50 helper A is launched in S1 and helper B in S2; 13:59:54 A's command and 14:00:00 the request R1, in S1; 14:02:00 B's command in S2, naming B's dispatch; 15:32:30 a `session.end` of S2 with `end_reason: inferred_silence` and no carried call; 16:00:00 A's command's `tool.end` and `attention.resolved(granted)`; 16:03:00 a second `attention.request`, in S2, with no command before it. Live, B's command is closed `server_orphan` at 14:17 and the `session.end` leaves it so; rebuilt, it is closed `server_session_close` at 15:32:30. *First leg:* at 18:00:00 the second request is resolved, with no `tool.end` for B's command; then the rebuild, comparing B's dispatch row's close and `orphan_due_at`: open with 19:00 on both. *Second leg:* the rebuild runs at 17:30, with the second request open, and the sweep goes on to 17:36: the seat renders `blocked` and B's dispatch row is open | restrict the statement to open rows: the rebuilt ceiling of (b1) and (b2) is the old one. Drop `orphan_due_at >= :request_opened_received_at`: leg (c)'s rebuilt ceiling runs on. Apply the rule in the statement and not in the hold: live, the sweep holds the dead helper at 10:00 and writes 11:00, and the statement then skips it; rebuilt, the ceiling is 10:00, so leg (d) differs. Leg (e), below: read a guessed close as a finish (drop the `close_source` arm of read 2's second query); and drop the `closed_at IS NULL` arm: rebuilt, B's command is open at the resolution of 18:00 and nothing else counts it, so the rebuilt ceiling stays 17:00 where live holds 19:00. Leg (f): read a session's close of a command as the seat's (give read 2 `ServerClose::GUESSES` for its list, without `server_session_close`): in the first leg the rebuilt ceiling is 17:00 where live holds 19:00, and in the second B's row reads `server_orphan` after the pass that follows the rebuild. Legs (a) to (e) are not expected to fail on that defect: the one of them that ends a session, (b1), runs on a seat with no earlier wait, where read 2's second query is not run |
| T8 | A helper the server let go is not moved | the seat sends nothing for 16 minutes during the wait and the sweep closes the helper `server_offline`; the seat returns, with the resolution ahead of its first heartbeat ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 13a; since pull request 2 a heartbeat first would put the helper back): the closed row's `orphan_due_at` is unchanged | drop the `close_source` condition |
| T9 | The Stats count the wait, by every path | T7's legs (a), (b1), (b2) and (d) under `assertEveryPathHolds()` (`tests/Feature/Stats/StatsCollectionTest.php:291`): `helper_ms` is the whole time on the floor after the scheduled runs, a repair, a rebuild with a repair, and a first fill | make the sweep skip a held row without writing: the scheduled path counts one hour. Restrict the statement to open rows: the rebuild path of (b1) and (b2) differs. Apply the rule in the statement and not in the hold: in leg (d) the scheduled path counts the dead helper to 11:00 and the rebuild path to 10:00 |
| T10 | A seat that is late, not gone, keeps its helper | the helper's hour passes while the agent has sent nothing for ten minutes: heartbeats stop at minute 52 and resume at minute 62, so the seat is `stale` and never `offline` when the sweep finds the row due. The row is open throughout ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 14) | hold only on a seat whose link is `live`: the row reads `server_orphan` at minute 60. T1 to T9 keep the heartbeats going and would pass with that defect |
| T11 | Two terminals, two waits | one seat, two sessions S1 and S2, a silent helper in each; S1's request opens first and S2's ten minutes later. **S2's, the one opened last, is resolved first**, at two hours; S1's at six. After the first resolution both helpers have a ceiling of that receipt plus 60 minutes and the seat is still `blocked`; at three hours and a minute both rows are open, held by S1's request; after the second resolution both have that receipt plus 60 minutes. The rule is by seat, and a wait is the seat's ([§ 3.7](#37-one-sign-of-life-per-wait)) | end the hold at the seat's first resolution: both rows read `server_orphan` after three hours. Read only the request opened last: it is resolved, so the same. Take the seat's newest resolution as the last wait's end (drop read 1's `NOT EXISTS`): neither helper has a sign of life after S2's answer, so the same |
| T12 | **The operator's example, with its clock times** ([§ 5.1](#51-the-sequences-the-rule-of--37-decides) row 21) | the test's clock starts on a Friday. 16:59:54 a helper's command; 17:00:00 the request; nothing more from that session; heartbeats and the sweep go on each minute. Monday 09:00:00 a `session.start` (`startup`) of a new session: the request is resolved and the helper's `orphan_due_at` is that event's receipt plus 60 minutes, **Monday 10:00**. 09:29:54 a command of the new session's own agent, 09:30:00 its request. **Leg 1:** 09:31:00 that command's `tool.end` and `attention.resolved(granted)`: the dead helper's `orphan_due_at` is **still Monday 10:00** to the millisecond; the row is open at 09:59 and closed `orphan_timeout` / `server_orphan` by the pass at 10:00. **Leg 2:** the 09:30 request is left open until 11:00, and the new session has a silent helper of its own, launched at 09:20: at 10:01 the dead helper's row is closed `server_orphan` with the seat `blocked`, and at 10:59 the new helper's row is open | leg 1, the rule as designed before the decision in the statement (drop the sign of life from [§ 3.3](#33-the-end-of-the-wait-in-the-fold)): the ceiling reads 10:31 and the row is open at 10:01. Leg 2, the same in the hold (drop it from [§ 3.2](#32-the-hold-in-the-sweep)): the dead helper's row is open at 10:01. Both legs, count any command the seat has not closed, whenever it was started (drop `c.opened_at > :last_wait_began` from read 2's second query): the dead helper's command of 16:59:54 counts, so the ceiling reads 10:31 in leg 1 and the row is open at 10:01 in leg 2 |
| T13 | A live helper that asks twice is kept both times (row 22) | **on a seat whose clock runs twenty minutes ahead of the server's.** A helper's command and its request; five minutes on, the command's `tool.end` and `attention.resolved(granted)`; five minutes after that the helper's second command, naming its dispatch, and a second request; then nothing for three hours but heartbeats and the sweep. The row is open throughout and never reads `server_orphan`, `helper_returns` is empty, and the second resolution sets the ceiling to its receipt plus 60 minutes | read the launch only (drop read 2's second query): the helper leaves an hour after its second command, which renewed its ceiling (`Projector.php:700-701`), while its second request is open. Compare the command's `opened_received_at` with the wait's two instants: on this seat the second command was received ten minutes after the first wait began and five after it ended, and twenty minutes of skew put it before both, so the same |
| T14 | A helper launched since the last wait is kept (the rule's second half) | helper A's wait is resolved; five minutes on, helper C is launched (the dispatch's `tool.start` and its `subagent.spawn`) and starts no command; ten minutes after that A asks again; the sweep for four hours: C's row is open throughout | read commands only (drop the launch arm): C leaves an hour after its launch |
| T15 | A live helper silent across two waits leaves, and is back at its next command (row 23) | with row 23's times. At the pass at 15:31 B's row is closed `server_orphan` and the seat renders `blocked`; A's row is open. At 15:50 B's command, naming its dispatch: the row is open again under the same `call_id`, with one `helper_returns` row from 15:31. At 16:51 B's row is open. After the resolution at 18:00 both rows have that receipt plus 60 minutes | keep every helper in the hold: B's row is open at 15:32. Read the launch only: B leaves again at 16:50 |
| T16 | Two helpers, one dead and one alive (row 24) | with row 24's times: D's row is open at 19:59; after the resolution at 20:00 both ceilings are 21:00; at 21:01, with A's second request open, D's row is closed `server_orphan` and A's is open; at 23:00 A's is still open | keep every helper in the hold: D's row is open at 21:01. Refuse a helper the last wait already kept, whatever it did since (compare the launch only): A leaves at 21:29, an hour after its second command |
| T17 | **A command at work when the last wait ended keeps its helper** (rows 29 and 30) | **Leg 1, with row 29's times.** 13:59:54 helper A's command; 14:00:00 the request R1; 14:02:00 helper B's command, naming B's dispatch, and no request; 14:05:00 A's command's `tool.end` and `attention.resolved(granted)`; 14:06:00 A's stop pair; 14:08:00 a second `attention.request` of the session, with no command before it; heartbeats and the sweep each minute to 17:00. B's ceiling after 14:05 is that receipt plus 60 minutes. B's command is closed `server_orphan` at 14:17 and B's dispatch row is open at 15:06 and at 16:59, never reads `server_orphan`, and has no `helper_returns` row; the seat renders `blocked`. At 17:00 B's command's `tool.end` and the resolution: B's ceiling is that receipt plus 60 minutes. **Leg 2, row 30's times:** B's command at 14:04:57 and the second request at 14:05:03, with the rest as leg 1: B's row is open at 15:06. **Leg 3, the long first wait:** as leg 1, but R1 is answered at 16:00:00, A stops at 16:01:00, the second request opens at 16:03:00 and is resolved at 18:00:00, so B's command was closed `server_orphan` at 14:17, before the wait it began in ended: B's ceiling after 16:00 is 17:00, B's row is open at 17:01, and its ceiling after 18:00 is 19:00. **No `tool.end` is sent for B's command in this leg**, at 18:00 or before: T7's leg (e) replays it, and it is the open row there that the `closed_at IS NULL` arm is held by. **Leg 4, a wait answered while the command is still open:** as leg 2 to 14:05:03, and the second request is resolved at 14:10:00 with no `tool.end` for B's command, which the sweep has not closed yet: B's ceiling after 14:10 is that receipt plus 60 minutes | legs 1 and 2, the rule without part 3 (make the second query read `c.opened_at > :last_wait_ended` only): B's row reads `server_orphan` at 15:05 with the seat `blocked`. Leg 3, read a guessed close as a finish (drop the `close_source` arm): the command's `closed_at` of 14:17 is not later than 16:00, and B's row reads `server_orphan` at 17:00. Legs 1 and 2 pass with that defect, because there the guess falls after the wait's end. Leg 4, drop the `closed_at IS NULL` arm: B's command is open and five minutes old at the resolution, no other arm counts it, and B's ceiling stays 15:05. Legs 1 to 3 pass with that defect, because in each the sweep has closed the command before the rule is asked |
| T18 | A command counts for the wait after the one it began in, and for none later (row 31) | with row 31's times: B's command at 14:02 and nothing more from B. At 15:06, with A's second request open, B's row is open; after the resolution at 15:30 B's ceiling is 16:30; at 16:31, with A's third request open, B's row is closed `server_orphan` and A's is open | keep every helper in the hold: B's row is open at 16:31. Count any command the seat has not closed, whenever it was started (drop `c.opened_at > :last_wait_began`): the same. The rule without part 3: B's row reads `server_orphan` at 15:05 |
| T19 | A seat whose reporting is off keeps no helper (added with pull request 2) | a helper asks at 12:06; from 12:30 the heartbeats carry `enabled: false`. The row is open at 13:05 with the seat `disabled`, and closed `server_orphan` at the pass of 13:06 with the request still open. After a rebuild it is open, and the next pass closes it again with the same ceiling | leave the flag out of the rule: the row is open at 13:06 and `putOff()` has moved its ceiling |
| — | `test_a_helper_that_falls_silent_leaves_sixty_minutes_after_its_last_command` and `test_job_2_an_open_call_is_closed_at_its_materialized_orphan_due_at` | unchanged and still green: the control that a helper with no request open keeps today's rule | — |

Each new test is seen red on its planted defect before the build is called done, and the build's report
says so for each. **T12 to T18 are the two sides of the operator's rule.** The side that lets a helper
go (T12, T15's first half, T16, T18's last assertion) is seen red on the rule as it was designed before
the decision, *keep every helper of a waiting seat*, planted in the statement for T12's first leg and
in the hold for the others; T12 and T18 are also seen red on part 3 without its bound. The side that
keeps a helper (T13, T14, T15's second half, T17, T18's first assertion) is seen red on a rule that is
too narrow: one part of the sign of life dropped, or the wrong clock. **The tests in which a command
spans the end of a wait are T17, T18, T7's legs (e) and (f), and in pull request 2 U9's second leg.**
T17 and T18's first assertion fail on the rule without part 3, and the other three depend on part 3
too; T1 to T16, but for those two legs of T7, all pass on it. T1 to T11 were written for the earlier
design and all run on a seat whose helpers have their sign of life, so every one of them passes under
*keep every helper* too: none of them can stand in for T12 to T18.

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
its desk waits for a person*), whose build, green and reds are T1 to T8 and T10 to T18. 38 is the next free number at
`3f4d1663` (`grep -n "^### AT-D2-" docs/design/FLEET-STATE.md | tail -1` prints 37). `FLOOR.md` gains
none: nothing new is drawn, and AT-D3-46, the next free one there, is not taken. Pull request 2 adds
**AT-D2-39** (*a waiting desk's helper comes back when its seat does*), whose build, green and reds are
U1 to U5 and U7 to U10; T19 is in AT-D2-38.

## 10. The build

| # | Pull request | After | What it proves |
|---|---|---|---|
| 1 | **The server keeps a waiting desk's helpers.** The hold in `Sweep::orphanCloses()`; the statement at a request's first resolution; the rule of [§ 3.7](#37-one-sign-of-life-per-wait) in both, as one function; T1 to T18; AT-D2-38; the amendments of [§ 11](#11-the-documents-the-change-makes-wrong) marked 1; the Stats standing line; the changelog note | a design review of the rule of [§ 3.7](#37-one-sign-of-life-per-wait) as it is written here | a helper that waits six hours for a person is on the floor and in the Stats for six hours, beside a desk that says so; a silent helper of a desk that is not waiting still leaves; and a helper that has shown no sign of life since its desk's last wait is not kept by the next one |
| 2 | **A waiting desk's helper comes back when its seat does.** Built on the seat's ruling 1. The trigger of [§ 13](#13-the-rulings), its tests U1 to U5 and U7 to U9, the amendments marked 2; and, from the review of pull request 1, ruling 4 with T19 and U10 | pull request 1 | a seat that was out of contact and returns still waiting shows its helper again within a minute |

Pull request 1 is one change because the hold without the statement loses a helper just after the
answer, and the statement without the hold has nothing to end. **It is not started before the rule of
[§ 3.7](#37-one-sign-of-life-per-wait) has been through a design review**: the operator's decision was given on the terms that the rule is designed, reviewed and then built, and the rule has now been designed and reviewed ([§ 15](#15-what-was-validated-and-what-was-not)). It may run beside anything that does not edit `Sweep::orphanCloses()`,
`Projector::attentionResolved()` or `resolveRequests()`. Pull request 2 follows it because the row it
puts back is kept by pull request 1's hold. A change that
lands first and takes a decision row or an acceptance-test number moves this one to the next.

No reporter pull request, no floor pull request, no migration.

**Deploy.** The server only, by the ordinary procedure. A helper that was dropped while waiting before
the deploy stays closed until its next command, as card#16148 has it; nothing is stranded. The rule of
[§ 3.7](#37-one-sign-of-life-per-wait) is in force from the first sweep pass after the deploy, for helpers already on the
floor as for new ones, and takes none of them off earlier than today's code would.

## 11. The documents the change makes wrong

None is amended here. **1** lands with pull request 1, **2** with pull request 2. **Every amendment below that
says a waiting seat's helper is kept, or is not closed at its ceiling, carries the proviso of
[§ 3.7](#37-one-sign-of-life-per-wait) in the same sentence:** *a helper that was launched, or started a command,
since the seat's last wait ended*, with what counts as a command started since
([§ 1](#1-the-rule-in-the-products-terms)). The rows give the passage and the change; the proviso is not repeated in
each.

| Document | Passage | Change | PR |
|---|---|---|---|
| `FLEET-STATE.md` § 4.4 | the `blocked` state's rows | a sentence: while a request is open the sweeper closes none of the seat's dispatch calls at their ceiling | 1 |
| `FLEET-STATE.md` § 4.6 | the table's row *open call, dispatch* (`:854`) | gains: *not while the seat has an attention request open; the first resolution of a request sets the ceiling to its receipt plus 60 min* | 1 |
| `FLEET-STATE.md` § 4.6 | *Its agent's return alone brings no helper back* (`:959`) | gains the exception: a seat that returns with a request still open | 2 |
| `FLEET-STATE.md` § 4.6, § 4.8, § 6.5, § 11, § 13 | *A waiting seat keeps its helpers*; the row for a `reporter.heartbeat`; the members a heartbeat moves; — ; — | ruling 4, beside the rule; the return, in both tables; AT-D2-39; a new row for rulings 1 and 4 | 2 |
| `FLEET-STATE.md` § 4.7 | the row *orphan close, 15 / 60 min* (`:1024`) and *The materialized due-time* | the due-time is written by the fold, **and moved forward by the sweeper while the seat waits for a person**; it is still never computed at the close | 1 |
| `FLEET-STATE.md` § 6.5 | the projections of `attention.resolved`, `session.end` and `session.start` | each gains [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s statement, with its conditions | 1 |
| `FLEET-STATE.md` § 6.5 | the projection of `reporter.heartbeat` | gains the return of [§ 13](#13-the-rulings) ruling 1 | 2 |
| `FLEET-STATE.md` § 4.6 | the paragraph under the table (`:864-867`): *A helper's ceiling is renewed by the fold … the sweeper's write is the same for both* | the sweeper now writes a ceiling too, on a seat that waits; and its close is withheld there | 1 |
| `FLEET-STATE.md` § 4.7 | *The materialized due-time* (`:1031`) | the same second writer | 1 |
| `FLEET-STATE.md` § 6.4 | the `orphan_due_at` column comment (`:1975-1976`): *materialized by the fold* | gains *and moved forward by the sweeper while the seat waits for a person; set again when a request is first resolved* | 1 |
| `FLEET-STATE.md` § 6.5 | the projection of a helper's command (`:2933`) | unchanged in what it does; a sentence that it is no longer the only renewal | 1 |
| `FLEET-STATE.md` § 12 | *Purge hold behind the stats position* (`:8081`) | its derivation gains [§ 6](#6-the-stats-page)'s sentence | 1 |
| `FLEET-STATE.md` § 6.6 | *A helper that came back is reproduced* (`:3276-3284`) | gains [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)'s claim, each case it lists in which a replay differs, and its table of the closes a command can be given | 1 |
| `FLEET-STATE.md` § 6.7 | the purge hold's reason | one sentence: the hold writes at most an hour ahead | 1 |
| `FLEET-STATE.md` § 8.2.1 | `subagents_open`: *A helper leaves after 60 minutes of silence* (`:4494`) | gains *unless its seat waits for a person* | 1 |
| `FLEET-STATE.md` § 11 | — | new AT-D2-38 ([§ 9](#9-tests-and-proof)) | 1 |
| `FLEET-STATE.md` § 12 | *Orphan timeout, dispatch call* (`:8062`) | gains the hold | 1 |
| `FLEET-STATE.md` § 13 | decision 21 (`:8190`, *The ceiling is materialized on the row by the fold*); a new row, **71** at `3f4d1663` | 21 gains the sweeper's write. 71: *a seat that waits for a person keeps its helpers, each for one wait on one sign of life*, with the operator's decision (`opq-1798612498-3e19`), [§ 3.5](#35-rejected-alternatives)'s alternatives and [§ 3.7](#37-one-sign-of-life-per-wait)'s | 1 |
| `FLEET-STATE.md` Appendix A | row S15 (`:8672`) | gains *held while the seat waits for a person* | 1 |
| `EVENT-SCHEMA.md` § 12.5 | the row *Orphan timeout, `Task` (subagent) call* (`:7096`) | gains: the server does not apply it while the seat has an attention request open | 1 |
| `EVENT-SCHEMA.md` § 14 | *Orphan timeout, `Task`* (`:8821`) | the same clause | 1 |
| `EVENT-SCHEMA.md` § 8.6 | the row *a call open past its orphan timeout* (`:5680`): *close it `aborted` / `orphan_timeout`* | gains: a dispatch of a seat with an attention request open is not closed | 1 |
| `EVENT-SCHEMA.md` § 8.6 | the row for a dispatch the server closed on a guess (`:5674`) | gains the second thing that reopens one: the seat's heartbeat while a request is open | 2 |
| `EVENT-SCHEMA.md` § 8.5 | the amended note (`:5504-5507`): *a subagent that starts no command for an hour leaves the floor at that ceiling* | gains *unless its seat is waiting for a person* | 1 |
| `EVENT-SCHEMA.md` § 8.3, § 8.4 | `:5062`, `:5254`, `:5339`: a dispatch is closed by *the server's 60-minute dispatch ceiling* | each gains the exception to the ceiling for a waiting seat, by a pointer to § 12.5. What they say of a flusher restart stands | 1 |
| `EVENT-SCHEMA.md` § 14 | *Session `inferred_silence`* (`:8795`): *1.5× the 60 min `Task` orphan ceiling, the longest legitimate silence inside a live session* | the reason is reworded: a helper waiting for a person is silent for longer, and that session is skipped (§ 6.2) | 1 |
| `EVENT-SCHEMA.md` § 6.13 | what the server does with a resolution | one sentence pointing at D2 § 6.5 | 1 |
| `EVENT-SCHEMA.md` § 15 | a new row, at the next free number, which the build reads from `dev` (`git show origin/dev:docs/design/EVENT-SCHEMA.md \| grep -n "^\| [0-9]* \| \*\*" \| tail -1` prints the last one taken) | points at D2's new row | 1 |
| `FLOOR.md` § 5.1 | *the pennant*, *How long it stands, and where it is wrong* (`:3002-3024`) | a paragraph: the desk's helpers stay on their stools while the pennant is up and have an hour from when it comes down; and the cases in which a helper is missing beside a waiting desk: it has run no command since the desk's last wait ended, had none at work that it started during that wait as the server reads it ([§ 3.7](#37-one-sign-of-life-per-wait), *what the rule does not keep*), and its hour is up ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 6, on a reporter before `0.11.15`, and [§ 5.1](#51-the-sequences-the-rule-of--37-decides) rows 21, 23, 24, 31 and 32); the machine restarted during the wait, or, on a reporter before `0.11.6`, the reporter did ([§ 5](#5-how-the-wait-ends-in-every-sequence) rows 11 and 12); and the seat was out of contact for 15 minutes and is back (row 13) | 1; the last case leaves it with 2, which adds the one of [§ 5](#5-how-the-wait-ends-in-every-sequence) row 13b |
| `FLOOR.md` § 5.1 | the sentence card#16156 left there (`:3024-3026` at `389eba6f`): *A helper that waits in silence still leaves an hour after its last command and comes back at its next, until card#16149 changes that* | replaced by the paragraph above | 1 |
| `FLOOR.md` § 6.9 | rule 2's reason (`:6385` onward): a helper *the server let go after an hour of silence* | gains *with no person awaited at its desk* | 1 |
| `FLOOR.md` § 12 | *Long-call threshold* (`:13485`) | a sentence: the flag stays on a kept helper for the whole wait | 1 |
| `FLOOR.md` § 13 | a new row, **148** at `3f4d1663` | *a helper beside a waiting desk stays, and carries no sign of its own*, with [§ 4](#4-what-the-helper-shows-on-the-floor)'s reason and [ruling 2](#13-the-rulings) | 1 |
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
| A dead helper stays beside a waiting desk for the whole wait, and an hour more | a helper drawn for hours whose newest command is far older than the request | **no**, for one wait. The server cannot tell it from the helper that waits. Before this change it stayed an hour |
| **A dead helper is renewed by every later wait on its seat** | an open dispatch row whose newest command is hours old on a seat with several resolved requests since | **yes**, by the operator's rule ([§ 3.7](#37-one-sign-of-life-per-wait)); T12, T16, T18 |
| **A dead helper is kept through one wait more than the one it died in** | an open dispatch row on a waiting seat whose newest command was started during the seat's last wait and never closed by the seat | **no**, for that one wait: it died in the middle of a command it started while its desk was already waiting, and the server cannot tell that command from a live helper's long one ([§ 3.7](#37-one-sign-of-life-per-wait), *what it costs*; row 31). No wait after it keeps the helper; T18 |
| **A helper whose command spans the end of a wait is let go while it waits** | a dispatch row closed `server_orphan` on a waiting seat, with a command started before the last wait's end that the seat has not closed | **yes**, for a command started during that wait (part 3 of the sign; rows 29 and 30; T17). **No**, for a command started before that wait began (row 32), for one started in the earlier part of a wait made of two terminals' overlapping requests, and for one a reporter older than `0.11.15` closed when a `/clear` ended the wait (card#16177) ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 6): the operator's decision lets the first go, the second is read 1's one request standing for the wait, and the third is a close the seat sent at the wait's end. Unverified that a running command raises a prompt at all |
| **The rule lets a helper go that is alive and waiting** | a dispatch row closed `server_orphan` while its seat has a request open, and reopened later by a command | **no**, in each route [§ 3.7](#37-one-sign-of-life-per-wait) (*what the rule does not keep*) and [§ 5.1](#51-the-sequences-the-rule-of--37-decides) name: a live helper silent for more than an hour across two waits (the operator accepted it); a helper that asks twice with no command between (unverified that it happens); a helper whose pennant came down while its prompt still waited, at the next wait on its desk; and the routes of the row above, a helper whose running command asks only after the last wait and was started before that wait began, or in the earlier part of one made of two terminals' overlapping requests, or was closed by a reporter older than `0.11.15` when a `/clear` ended it. Each is back at its next command |
| The seat's clock steps back between a wait's end and a helper's next command, so the command reads as older than the end | a command whose `opened_at` is before a `resolved_at` it was received after | **no.** One clock fault, and the helper is back at the command after it. The comparison is the seat's clock on purpose ([§ 3.7](#37-one-sign-of-life-per-wait)) |
| Read 2 is slow on a seat whose last wait began long ago and that has a helper older than that, or takes another index than `ix_step`; read 1 sorts where it should stop at the first row | the build's `EXPLAIN` and timing on the real schema ([§ 8](#8-the-reporter)) | run here on made-up rows, where both take the index named; measured again by the build on the migrated schema, where both take it too ([§ 8](#8-the-reporter)) |
| **A rebuild reads a command's close differently from the live fold**, and keeps or lets go a helper the live fold did not | a dispatch row whose close or `orphan_due_at` differs after `mezzanine:rebuild`; a helper taken off beside a waiting desk at the pass after a rebuild | **yes**, for every close the server makes: read 2 takes `server_orphan`, `server_offline` and `server_session_close` alike, as no close ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)); T7's legs (e) and (f). **No**, for the wire closes of its item 6, each of which needs a fault |
| A wait lasts about 14 days, and the purge deletes the command that kept a helper before it deletes the last wait's request | a dispatch row held for days and then closed `server_orphan` inside one wait | **no** ([§ 3.2](#32-the-hold-in-the-sweep)). A live helper is back at its next command |
| A command's close arrives late, stamped before the last wait's end, after the hold counted the command as unfinished | a dispatch row held at one pass and closed `server_orphan` at the next, inside one wait | **no** ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 6). One fault, and a live helper is back at its next command |
| A helper of one terminal is kept because another terminal of the same seat waits | the same | **no**, if it has its sign of life. The rule is by seat ([§ 3.1](#31-which-helper-is-the-one-waiting)); a rule by session was measured and loses waiting helpers ([§ 3.7](#37-one-sign-of-life-per-wait)) |
| **A reporter restart during a wait takes the helper off for good** while the desk keeps waiting | a `tool.end` with `reap_reporter_restart` for a dispatch of a seat with a request open | by card#16156, from reporter `0.11.6`; **no** on a seat with an older reporter ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)) |
| A seat out of contact for 15 minutes loses its helper and returns still waiting | an `offline_quiesce` transition on a seat with a request open, and no helper after it | **yes**, by pull request 2 |
| **A helper is held without end on a seat whose reporting is switched off** | `subagents_open` above 0 on a seat that has rendered `disabled` for over an hour | **yes**, by ruling 4; T19, U10. A helper let go so is missing beside the waiting desk when reporting is on again, until its next command: **no** |
| A helper is let go while its seat's reporting is off, reporting is on again, the wait ends, and the seat is then rebuilt and its Stats repaired | `helper_ms` that grows by up to the time from that helper's ceiling to an hour after the wait's end | **no** ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 7) |
| The first heartbeat of a returning seat puts back a helper that finished during the outage, and the backlog closes it a moment later | a `helper_returns` row whose `returned_at` is within seconds of the row's wire close | **no**: the flicker `plan-16148-helper-comes-back.md` § 1 timeline 3 accepts for a returning command ([ruling 1](#13-the-rulings)) |
| A terminal is killed, the machine stays on, and nobody starts a session on the seat: the desk and its helper wait without end, and the Stats count the helper for all of it | `blocked_since` days old | **no** ([§ 5](#5-how-the-wait-ends-in-every-sequence), [ruling 3](#13-the-rulings)). The desk's part is card#16008's stated limit |
| The pennant comes down while a prompt still waits (card#16008 § 7.2), and the helper leaves an hour later | that plan's signs for each case | **no.** The helper follows the request; it is back at its next command |
| The sweep is not running: nothing is held and nothing is closed | `sweep_last_run_at` | **no**, unchanged |
| The fold is behind: a request not yet folded holds nothing | the fleet banner, from 300 s (`FLEET-STATE.md` § 2.3) | **no.** [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) items 3 and 4 are the same fault, and [§ 17](#17-what-the-floor-shows-for-helpers-while-the-server-is-behind-and-after-it-catches-up) lists every case a person can see |
| A rebuild during an open wait leaves a kept helper's ceiling in the past for up to one sweep interval | a Stats bucket short by that interval | **no** ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 1) |
| The statement at the end of a wait is slow on a seat that closed thousands of calls during it | the build's measurement ([§ 8](#8-the-reporter)) | measured before the build is done. If it is slow the build stops and reports: the closed-row arm is what makes a rebuild agree ([§ 3.3](#33-the-end-of-the-wait-in-the-fold)), so it is not dropped to make the figure pass |
| A token holder keeps a request open to keep its helpers on its own desk | nothing | **no.** It can keep them by sending any `tool.start` |

**Seen and left alone**, for their owners:

- **A reporter restart dropped the binding of every helper it knew**, so a helper that worked on after a
  reporter update was not drawn, waiting or not. card#16156 ended it in reporter `0.11.6`.
- **The helper's pending command is closed by the server at 15 minutes while it waits for a person.**
  An ordinary command that waits or runs longer than 15 minutes is closed early whether or not a
  request is open; `plan-16106-helper-ceiling.md` § 9 already reports it. It changes no drawing during a
  wait and is not part of this card.
- **`EVENT-SCHEMA.md` § 6.0 still records `UserPromptSubmit.source` as cited**, which
  `plan-16008-permission-wait.md` § 2.3 measured absent. Not checked further here.

## 13. The rulings

The product points that came up in this design are these. **One was put to the operator and is decided: what the
floor shows for a helper whose terminal died while it waited** (register item `opq-1798612498-3e19`,
answered 2026-12-30, option A; the first subsection below). The others are settled by rulings of
the seat that maintains this repository, not put to the operator, and reversible: the example and the
cost of each answer are kept so the operator can reverse any of them. Rulings 1 to 3 each rest on one
sentence of the operator's first ruling or of the existing record. The last row of the table is the
seat's addition to the operator's rule, and rests on neither. Nothing in this plan is left for the
product owner.

| # | The point | The seat's ruling | It rests on |
|---|---|---|---|
| 1 | a seat out of contact comes back, still waiting | the helper is back at once | *"The helper stays beside its desk and the agent reads 'waiting for a person' until the person answers."* (the ruling on Question B, card#16106) |
| 2 | a sign of its own on the helper | none | `FLOOR.md` § 14 Q1: *the seat's own `blocked` is what says a human is awaited at that desk* |
| 3 | a killed terminal | one rule with the desk | the same sentence as 1, and card#16008's stated limit (`plan-16008-permission-wait.md` § 7.1, last row) |
| 4 | a seat whose reporting is switched off while it waits | it keeps no helper, and none is put back at its heartbeat | added after pull request 1's review: the wait can no longer end on the server, so the hold would not either ([§ 5](#5-how-the-wait-ends-in-every-sequence) row 13b) |
| — | a command at work when the desk's last wait ended | it counts as a sign of life (part 3 of [§ 3.7](#37-one-sign-of-life-per-wait)) | nothing the operator said: the seat added it after review. The operator was told on 2026-12-30 of its cost and of the hole it leaves, and no objection is recorded |

### The operator's ruling: one sign of life per wait

*The question* (register item `opq-1798612498-3e19`): what should the floor show for a helper whose
terminal died while it was waiting for a person? *The example it was asked on:* a helper asks for
approval on Friday at 17:00; the terminal is killed at 17:30 and the machine stays on; on Monday at
09:00 a new session starts on that seat and the dead helper is still drawn; at 09:30 the new session's
agent asks for approval and is answered at 09:31.

*The answer, option A, in the operator's words:*

> A helper is kept through a wait only if it has started a command since the last wait ended, or was
> launched since then. In the example the dead helper leaves at 10:00 on Monday and the 09:30 prompt
> does not keep it.

*What was accepted with it:* a live helper that asks twice is kept both times; a live helper that only
thinks, for more than an hour, between two waits of other agents leaves the floor and comes back at its
next command. *What is not part of it:* that a command started during the last wait, and still
running when it ended, counts as a command started since. The answer keeps a helper *only if it has
started a command since the last wait ended, or was launched since then*, and that part also keeps one
whose command was started before that end. It is the seat's addition after review
([§ 3.7](#37-one-sign-of-life-per-wait), part 3). The operator was told on 2026-12-30 of its cost, a
dead helper with a command started during another wait is kept one more wait, and of the hole it
leaves. No objection is recorded, which is not an approval. *Its terms:* the rule is designed, reviewed and then built. [§ 3.7](#37-one-sign-of-life-per-wait) is the
design; [§ 5.1](#51-the-sequences-the-rule-of--37-decides) walks the example with its times; T12 is the example
as a test. It is recorded on card#16149 (comment 24812).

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
began, ended = when the seat's last wait began and ended, or null        -- § 3.7, read 1
for each dispatch row of the seat with close_source = 'server_offline' and closed_received_at >= since
        that has a sign of life since that wait:                         -- § 3.7, read 2, all three parts;
                                                                         --   none if reporting is off (ruling 4)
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
| a sign of life since the seat's last wait ended ([§ 3.7](#37-one-sign-of-life-per-wait)) | the operator's example, with the seat out of contact from 09:35 to 09:55 on Monday while the 09:30 prompt waits: the sweep closes the dead helper `server_offline` at 09:50, inside the open wait | the dead helper is put back at 09:55 with an hour to 10:55, and again at each loss of contact during a later wait: the renewal the operator's rule ends, by another door |

The fourth condition is the function the hold calls, so it has the hold's three parts. Part 3 matters
here as it does there: the helper of [§ 5.1](#51-the-sequences-the-rule-of--37-decides) row 29, lost
at an outage while the desk waits for it, is put back, because its command of 14:02 counts. That
command is by then closed on a guess, `server_orphan` at its 15 minutes or `server_offline` at the
quiescence, and reads as unfinished either way. The
dead helper of the operator's example is not put back by part 3 either: its command of Friday
16:59:54 was started before Friday's wait began.

**The heartbeat is folded before the backlog, not after it.** A request the flusher builds carries the
heartbeat as its first event and the spooled events behind it (`buildBatch()`,
`fleet-reporter.js:4393-4412`), and the fold applies events in id order. The first version of this
plan gave the second condition's reason as *the reap arrives before the heartbeat*; that order does not
happen. Two consequences, both accepted:

- *Route A, a reboot.* A helper waits; the machine reboots and is out of contact for 16 minutes. The
  first request back carries the heartbeat, then the restarted reporter's reap. The heartbeat puts the
  helper back; the reap then closes it, as `aborted` / `reap_reporter_restart`. **The floor shows the
  elevator doors open on the helper and close again**, one `helper_returns` row is written, and the
  second condition keeps every later heartbeat from putting it back. Here the helper is dead, so its
  leaving is right. The desk goes on waiting without it until a session starts on the seat. On a seat
  whose runtime does not report the machine's restart (`plan-16156-binding-survives-restart.md` § 4.2,
  5a and 5b) no reap follows the heartbeat: the helper that was put back is one more dead helper with
  an open row, and it stays through this wait and for an hour after it, and no longer
  ([§ 3.7](#37-one-sign-of-life-per-wait)).
- *Route B, answered during the outage.* The network drops while a helper waits; the person answers,
  the helper works and finishes, all during the outage. The first heartbeat is folded with the request
  still open on the server, and puts the helper back. The backlog behind it then resolves the request
  and closes the helper at its stop. **The floor shows the elevator doors open on the helper and close
  again, as in route A**, and one `helper_returns` row is written. Nothing false is shown for longer
  than the backlog takes to fold. `plan-16148-helper-comes-back.md` § 1, timeline 3, accepts the same effect for
  a helper brought back by a held command.

The heartbeat is the trigger because it is the one event a returning seat always sends when a waiting
helper sends none, at most 60 seconds after contact returns (`K.HEARTBEAT_MS`). A rebuild runs no
sweep and so writes no `server_offline`, so the trigger finds nothing to put back there, and `helper_returns` is kept as it is
today. The Stats collector needs no change: an absence with a return is what it already subtracts. Cost:
one lookup by `ix_open` for each heartbeat, one a minute for each seat, and nothing more on a seat that
is not waiting. The two reads of [§ 3.7](#37-one-sign-of-life-per-wait) run only when the trigger has found a
row closed `server_offline` during the wait.

*Its tests.*

| # | Test | What it asserts | The planted defect that turns it red |
|---|---|---|---|
| U1 | The helper is back with its seat | a seat silent for 16 minutes during a wait, then a heartbeat: straight after it the helper is back under the same `call_id`, **its `orphan_due_at` is the heartbeat's receipt plus 60 minutes to the millisecond**, there is one `helper_returns` row from the sweep's close to the fold's clock, and the seat is `blocked` | delete the trigger. Give the returned row a ceiling from the fold's clock and not from the heartbeat's receipt: the ceiling assertion fails |
| U2 | Not without a wait | the same with no request open: nobody comes back | drop the first condition. The planted version must also define `since` when no request is open, as *no lower bound*: left null, `closed_received_at >= NULL` matches nothing and the test stays green |
| U3 | Not yesterday's helper | a helper closed `server_offline` before the request opened stays closed | drop the third condition |
| U4 | A helper that stopped stays stopped | in the order the wire gives: the heartbeat (the helper is put back), then the backlog's stop pair for it (`subagent_stop_hook`) with the request still open for another agent, then a second heartbeat: the row is closed with the stop's values and one `helper_returns` row exists | drop the second condition: the second heartbeat puts it back |
| U5 | The Stats agree | U1 under `assertEveryPathHolds()` | delete the trigger: the helper is counted to the sweep's close only |
| U7 | Route B: answered during the outage | the heartbeat, then the command's `tool.end`, the `attention.resolved`, another command of the helper's and its stop pair, then a second heartbeat: after the first heartbeat the helper is in `subagents[]`; at the end the row is closed by its stop, one `helper_returns` row exists, and the second heartbeat brings nobody back | drop the first and the second condition together, with `since` as *no lower bound* when no request is open (as in U2's planted version): the second heartbeat puts the stopped helper back. Without the command after the answer the helper has no sign of life since that wait, and the fourth condition alone keeps this defect from showing |
| U8 | Route A: a reboot | the heartbeat (the helper is put back), then the restart's reap pair for the dispatch (`aborted`, `reap_reporter_restart`), then a second heartbeat, the request open throughout: the row is closed with the reap's values, and one `helper_returns` row exists | drop the second condition: the second heartbeat puts it back |
| U9 | A helper with no sign of life is not put back | T12's sequence to Monday 09:30, with a helper of the new session launched at 09:20; heartbeats stop at 09:35 and resume at 09:55, so the sweep closes both helpers `server_offline` at 09:50; the 09:30 request is open throughout. After the heartbeat at 09:55 the new session's helper is back under its `call_id` with one `helper_returns` row; the dead helper's row is still closed `server_offline` and has none. **A second leg, with T17's first leg to 14:08:** heartbeats stop at 14:10 and resume at 14:30, so the sweep closes helper B `server_offline` at 14:25, its command being closed on a guess by then too, with the second request open throughout. After the heartbeat at 14:30 B is back under its `call_id` with one `helper_returns` row and a ceiling of that receipt plus 60 minutes | drop the fourth condition: the dead helper is back with a ceiling of 10:55. Count any command the seat has not closed, whenever it was started (drop `c.opened_at > :last_wait_began`): the same, by the command of 16:59:54. Second leg, the rule without part 3: B is not put back |
| U10 | A seat back with its reporting off has no helper back (ruling 4) | U1's sequence with `enabled: false` in the returning heartbeat: the row stays `server_offline` and the seat is `disabled` | leave the flag out of the rule; or ask it in the sweep and not in the function the trigger shares |

There is no test that a rebuild agrees for a returned row's ceiling: by the time a wait has ended
[§ 3.3](#33-the-end-of-the-wait-in-the-fold) has set the ceiling on both paths, so such a test cannot
fail. U1 asserts the ceiling directly, and U5 covers the paths the Stats read.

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
starts a session there, and the helper leaves at 10:00, whether or not a prompt is raised on that seat
before then (the operator's ruling above); the Stats count the helper for 65 hours. With
*leave after a fixed time*, the helper leaves at some hour on Friday evening while the desk goes on
saying a person is needed, and a helper whose person really is slow leaves at the same hour.

*Why.* The rule the floor then follows is one sentence: **a helper is on the floor while its desk says
it needs a person, and for an hour after the wait ends, unless its seat reports it closed (it stops,
its agent's turn or session ends with it, or the seat's machine restarts) or its seat is out of
contact for 15 minutes.** Each of its own commands starts that hour again. A later wait on its seat
keeps it again only if it was launched, or started a command, since the wait before ended (the
operator's ruling above). On a seat whose reporter is older than `0.11.6`, any restart of the reporter
closes it too ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)). A second clock for the helper would bring back, at a later hour, the
thing this card removes, and nothing the server receives tells a killed terminal from a patient one. If
the weekend case is wrong, it is wrong for the desk first, and the fix belongs to the desk's wait: that
is card#16008's ground (its § 4.3 weighed and rejected two ways of ending such a wait).

*Cost of the other answer:* a ruling on how long, and a change to
[§ 3.2](#32-the-hold-in-the-sweep).

### Ruling 4: a seat whose reporting is off keeps no helper

*Example.* A helper asks for permission at 14:00. At 14:30 someone sets `enabled: false` in the seat's
reporter configuration. The person answers at 14:40 and the helper finishes at 15:00. Neither is sent.

- *Not kept (ruled):* the desk reads *reporting off* from 14:30, and the helper leaves at 15:00, its hour.
- *Kept:* the request stays open on the server, heartbeats go on so the seat is never out of contact, and
  the helper is on its stool for as long as reporting is off. The review of pull request 1 ran ten hours
  of it.

*Where.* In the function that reads the sign of life (`App\Fold\SignOfLife::since()`), which the hold, the
statement and the trigger share. It reads `seat_state.enabled`, the flag of the seat's last heartbeat, and
not `link_state`: a replay sets the flag from the same heartbeats, and `link_state` also needs the clock. The
two differ on a seat that has been silent for 5 to 15 minutes since it said it was off: it reads *stale*
then, and its helper is not kept either.

*Cost of the other answer:* a time limit or an end of the wait for a seat that is off, which is a rule of
its own.

### Settled by another card

**A reporter restart during the wait.** The operator's first sentence covers it, and card#16156 meets
it from reporter `0.11.6` ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)). It was never put to the operator as a limit to accept.

## 14. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| A request is open on the server for as long as a prompt may be waiting on the seat | the reporter, from `0.11.5` (`EVENT-SCHEMA.md` § 6.13; `plan-16008-permission-wait.md` § 5.1) | nobody. The server holds helpers on the request it has | whether a prompt is on a screen. The reporter infers it from which agents have moved on |
| The server ends a request by its own rule only on an event at which the reporter ends its record too | both (`plan-16008-permission-wait.md` § 5.2) | card#16008's tests | a resolution lost in transit: the server then holds the seat's helpers until the session ends or a session starts |
| A helper's stop, or its reap, closes its dispatch call on the wire | the reporter (`EVENT-SCHEMA.md` § 8.3, § 8.5) | the fold, by closing the row | a helper that died with nothing sent: the server keeps it through one wait and an hour more, or through two when it died in the middle of a command it started during the first ([§ 3.7](#37-one-sign-of-life-per-wait)). And, on a reporter older than `0.11.6`, a helper whose reporter restarted: its reap is sent while it is alive, and its real stop is never sent ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)) |
| A helper's command reaches the server as a `tool.start` that names its dispatch and is stamped on the seat's clock, and its `tool.end`, a request and a resolution are stamped on the same clock ([§ 3.7](#37-one-sign-of-life-per-wait)) | the reporter (`EVENT-SCHEMA.md` § 6.5, § 6.13; `fleet-reporter/fleet-reporter.js:3064`, `:3079-3084` at `389eba6f`) | nobody. The fold stores what it is sent and the rule compares the two stamps | whether a helper that waits has a command behind its prompt at all, and whether that command was started before the desk's last wait began; whether the seat's clock ran forward between the stamps; and, on a reporter older than `0.11.6` after a restart, the commands of a live helper name no dispatch, so the rule sees no sign of life from it |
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
`acquireLock()`, `renewLock()`, `buildBatch()`, the lane's first request); `Projector::toolEnd()` and `subagentStop()`; `plan-16106-helper-ceiling.md` whole; `plan-16008-permission-wait.md` §§ 1 to 7;
`plan-16148-helper-comes-back.md` §§ 1 to 4; `FLOOR.md` § 5.1's *the pennant*, § 6.2's A7 and A23, § 13
rows 130 to 147, § 14 Q1; the passages [§ 11](#11-the-documents-the-change-makes-wrong) lists, at the
lines it gives.

**Read at `389eba6f`, for the third revision:** `Projector.php` again (`apply()`, `sessionEnd()`,
`resolveOnSeatActivity()`, `resolveRequests()`, `toolStart()`, `helperStartedACommand()`, `toolEnd()`,
`subagentSpawn()`, `attentionRequest()`, `attentionResolved()`); `Sweep.php` (`orphanCloses()`,
`quiesce()`); `ServerClose.php`; `SeatFacts::for()`; the columns and indexes of `calls` and
`attention_requests` in the fold migration, and the three later migrations that add an index to `calls`
or create `helper_returns`; `Purge::PLAN`'s retention of `calls` and `attention_requests`; in the
reporter, the `PreToolUse` handler's `tool.start`, `machineStartMs()` and the flusher's start reap;
`plan-16156-binding-survives-restart.md` § 10 and its status; card#16149's comments 24730 and 24812.

**Read at `389eba6f`, for a command at work when a wait ends** (`git diff --stat 389eba6f HEAD --
server/app server/database fleet-reporter` prints nothing on this branch): in the reporter,
`waitsAtAsk()`, `joinWaits()`, `dropWaits()`, `dropFromWaits()`, `openAttention()`, the notice
handler and `NOTIFICATION_KIND`; `Sweep::orphanCloses()`; `Projector.php` (`resolveOnSeatActivity()`,
`resolveRequests()`, `toolStart()`, `helperStartedACommand()`, `toolEnd()` whole,
`attentionRequest()`, `attentionResolved()`); `ServerClose::GUESSES`; the indexes of `calls` and
`attention_requests`. **Run:** the two reads of [§ 3.7](#37-one-sign-of-life-per-wait) on a private
MariaDB 11.8.6, on made-up rows: for their plans and times ([§ 8](#8-the-reporter)), and for their
answers on the sequences of [§ 5.1](#51-the-sequences-the-rule-of--37-decides) rows 21 and 29 to 32
and of T17's third leg. Rows 21 and 29 were run with the command closed on a guess and again with it
open, as a replay can leave it, and gave the same answer in both states; rows 30 and 32 with it open
only, row 31 and the third leg with it closed on a guess only. The answers were those the rows give;
the rule without part 3 kept nobody in rows 29 and 30, part 3 without its bound kept the dead helper
of row 21, and a guessed close read as a finish lost the helper of the third leg. The third state a
replay can leave a command in, closed `server_session_close` by its session's end, was not among
these runs, and the rule as it then stood read it wrongly.

**Read at `389eba6f` and at `origin/dev` on 2026-12-30 (`8682fff5`), for the fourth revision**
(`git diff --stat 389eba6f 8682fff5 -- server/app server/database fleet-reporter/fleet-reporter.js`
prints nothing): every place a call's `closed_at` is written, by the command
[§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) gives, which is `Projector::sessionEnd()`
whole, `toolEnd()` whole, `subagentStop()`, `ServerClose` whole, `Sweep::orphanCloses()` and
`quiesce()`; `subagentActivity()`'s guard; `RebuildCommand::reset()`; `Purge::PLAN` and `deletable()`;
the `tool.end` and `subagent.stop` members in `KindRegistry`; in the reporter, `reapSessionBoundary()`,
`emitSessionEnd()`, `waitsAtAsk()`, `expireOpenFacts()` and each place a `tool.end` is emitted.
**Run by the review, not by the author:** the review built
[§ 3.2](#32-the-hold-in-the-sweep), [§ 3.3](#33-the-end-of-the-wait-in-the-fold) and
[§ 3.7](#37-one-sign-of-life-per-wait) in a scratch copy and ran ingest, fold, sweep and
`mezzanine:rebuild` on a private MariaDB. It saw the two-terminal sequence of
[§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) differ between the live fold and a
rebuild with read 2's list as `ServerClose::GUESSES`, and agree with `server_session_close` added to
it, with T12 and T18 still green; T18 fail without part 3; and a wait answered within 15 minutes of
the command fail without the `closed_at IS NULL` arm. The author ran none of this.

**Not validated:**

- **Part 3 of the sign of life has not passed a design review**
  ([§ 3.7](#37-one-sign-of-life-per-wait), *a command at work when the last wait ended*). Its first
  one required the corrections of [§ 16](#16-what-the-reviews-changed), and those corrections have
  not been reviewed.
- **That each close a command can be given reads the same on the live path and on a replay**
  ([§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not)) is read from the code for every
  close but `server_session_close` at an `inferred_silence` end, which the review ran. A session's
  real end with the reporter's close of the command lost, and the three wire closes of item 6, were
  not run.
- **That a `/clear` which ends a wait closes the carried helper's running command at that instant, on a
  seat whose reporter is older than `0.11.15`** ([§ 3.7](#37-one-sign-of-life-per-wait), *what part 3 does
  not reach*) is read from `reapSessionBoundary()` and was not run. That a later reporter carries it is
  held by card#16177's reporter cases; what this rule then does with it was not run. Nor was the sequence with two terminals' overlapping
  requests.
- **T7's leg (f), T17's leg 4 and the planted defects added with them** are written from the review's
  runs and from the code. The `closed_at IS NULL` defect in T7's leg (e) is reasoned and was run by
  nobody.
- **That a helper's running command raises a notice the reporter turns into a request**
  ([§ 3.7](#37-one-sign-of-life-per-wait)). The tool-server case is read from the harness's hooks
  reference and not captured; the network-approval case is unsourced. The route that needs neither is
  row 30's.
- **No code was written and no test was run.** The statement of
  [§ 3.3](#33-the-end-of-the-wait-in-the-fold) has not been measured. The two reads
  were run on made-up rows in a hand-written copy of the two tables, not on the migrations' schema or
  a real store, once each on a loaded host. The build's `EXPLAIN` and timing
  ([§ 8](#8-the-reporter)) verify them there.
- **Whether a helper raises a prompt with no command behind it**, and so can ask twice with no command
  between ([§ 3.7](#37-one-sign-of-life-per-wait)). A count, on a store with real prompts, of
  `input_awaited` and `elicitation` requests that follow no helper command would show it.
- **Whether the harness raises a second notice for a prompt whose pennant came down early.** If it
  does, the helper behind that prompt is not kept by the second pennant. A capture on an interactive
  seat would show it.
- **The reporter's `0.11.6` rule was not driven here.** It is read from its code at `389eba6f` and
  from its plan, which records its own measurements.
- **The reporter line numbers of `3f4d1663` were not re-read** after the file was split, except the
  ones this revision cites at `389eba6f`. The functions they name exist at `389eba6f`
  (`grep -n "^function " fleet-reporter/fleet-reporter.js`). The line numbers
  [§ 11](#11-the-documents-the-change-makes-wrong) gives into `FLEET-STATE.md`, `EVENT-SCHEMA.md` and
  `FLOOR.md` are those of `3f4d1663` too, and all three documents have changed since; the build
  re-derives them, as that section already requires.
- **No real wait has been observed since card#16008 was built.** That a request now stays open for the
  whole of a helper's permission wait is read from the reporter's code and that plan; the development
  fleet shows no prompts. What would verify it: the first real use of [§ 9](#9-tests-and-proof).
- **Under which session the harness raises the notice for a helper's prompt** is not captured from the
  harness (`plan-16008-permission-wait.md` § 3). What the store shows is in
  [§ 3.7](#37-one-sign-of-life-per-wait): in 35 of 35 pairings the request's session was the helper command's, and in 6 of them
  not the dispatch row's. The pairing is by seat and time, so it is evidence and not a capture, and the
  requests are from before card#16008.
- **Why a helper's commands are so often filed under another session than its dispatch row**
  ([§ 3.7](#37-one-sign-of-life-per-wait)) was not established.
- **Whether closing a terminal's window reports the session's end** ([§ 5](#5-how-the-wait-ends-in-every-sequence)
  rows 7 and 8). A capture on an interactive seat would verify it.
- **The order of a returning seat's first request** is read from the code and was not driven. A new
  flusher's lane starts with `lastHeartbeat: 0` (`fleet-reporter.js:5294`), so a heartbeat is due at
  once (`:5575`) and the first request it **builds** leads with one (`:5588-5602`, `buildBatch()`,
  `:4393-4412`), except when the seat is at its hourly send cap (`:5588`). A request persisted before a
  restart is sent first, and cannot contain that restart's reap.
- **A second flusher started by a machine waking from sleep** ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)) is read from
  `maybeRespawnFlusher()`, `acquireLock()` and `renewLock()`. It was not driven and the gap was not
  measured.
- **What a helper refused with "no" and no comment does** is not stated by the harness's reference
  (`plan-16008-permission-wait.md` § 2.2); [§ 5](#5-how-the-wait-ends-in-every-sequence) rows 2 and 3
  cover both outcomes.
- **No figure for what the change covers.** The 18.1 hours of [§ 6](#6-the-stats-page) is the earlier
  sample's count of time between a waiting helper's drop and its next command or stop; it was taken
  before card#16008 and is an upper reading, not a forecast.
- **No browser check was run.** [§ 4](#4-what-the-helper-shows-on-the-floor) is read from `FLOOR.md`:
  a kept helper is an ordinary element of `subagents[]`, drawn by code this change does not touch.
- The line numbers are those of `3f4d1663` and are pointers.

**Run by the review of this revision**, in a scratch build of § 3.2, § 3.3 and [§ 3.7](#37-one-sign-of-life-per-wait) on a private database, with a sweep every five minutes: the two-terminal route of § 3.4 rebuilt after the answer and during the wait; the network-outage route of § 3.4; the overlapping-terminals and `/clear` sequences of § 3.7; T7 legs (e) and (f) and T17 leg 4, each seen red on its planted defect. Where a line above says one of these was not run, this paragraph is the later record. Not run by anyone: the reporter itself driving these sequences, and minute-exact times.

**Run by the build of pull request 2**, on a private MariaDB 11.8.6: T8 as reworded, T19, and U1 to U5 and U7 to U10, each
seen red on its planted defect; and item 7 of [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not), live and
rebuilt. Read from the reporter's code and not driven: row 13a's batch built with no heartbeat due (`buildRequest()`,
`fleet-reporter/fleet-reporter.js`). Not run: a real outage, and any browser.

## 16. What the reviews changed

**The first review** read the first version of this plan. Its six findings, each checked against the
code, and what was done:

| # | Finding | Checked | What changed |
|---|---|---|---|
| 1 | a reporter restart during a wait takes the helper away for good, and the plan left it as a limit | true: `fleet-reporter.js:5196-5204`, `:2635-2649`, `ServerClose.php:21` | a server rule was added, and the second review refuted it (below). The case is now stated as not met, and card#16156 owns it ([§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card)) |
| 2 | a returning seat's heartbeat is folded before its backlog, so the stated reason for pull request 2's second condition was wrong | true: `buildBatch()`, `:4393-4412` | the reason, the two routes and the flicker in ruling 1; U4 rewritten in the wire's order; U7 and U8 added |
| 3 | T7's leg (c) could not pass | true: [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) item 2 already said the rows differ | leg (c) compares the ceiling only |
| 4 | two routes in [§ 3.3](#33-the-end-of-the-wait-in-the-fold) do not happen | true: `:3184`, `:3241` | both replaced by routes the reporter produces; T7's leg (b) is two real ones |
| 5 | [§ 11](#11-the-documents-the-change-makes-wrong) missed passages | true, all six | the six added, the search widened and re-run, and what else it found added |
| 6 | one condition unexplained, two sequences untested | true | the index bound is explained in [§ 3.3](#33-the-end-of-the-wait-in-the-fold); T10 and T11 |

**The second review** read the revision, on its pull request, and required changes:

| Finding | Checked | What changed |
|---|---|---|
| **A.** Withholding the restart's close leaves a row nothing can end: the helper's real stop is never sent, so a finished helper is drawn for hours, the desk reads *working* with nothing running, and each later wait renews the row | true: `fleet-reporter.js:2651-2662`, `:3244-3257`; `Derivation.php:56-58` | the rule, its tests R1 to R5 and ruling 4 are withdrawn. [§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card) states the case as not met by this card, with its cause; card#16156 owns it. Route A of ruling 1 and U8 are re-derived with the reap applied |
| **B.** A dead helper's row is renewed by every later prompt on its seat | true: `Projector.php:270-273`, and [§ 3.3](#33-the-end-of-the-wait-in-the-fold)'s own condition | the proposed narrowing, by the request's session, was measured and loses waiting helpers. The point was put to the operator, whose decision is the rule now in [§ 3.7](#37-one-sign-of-life-per-wait) (below) |
| [§ 11](#11-the-documents-the-change-makes-wrong) told the build to write a false sentence into `FLOOR.md` | true | the row names the two cases as they now are |
| T11's second planted defect did not turn it red | true | the request opened last is resolved first |
| U6 could not fail on its planted defect | true | removed; U1 asserts the ceiling straight after the heartbeat |
| U2 and U7 depended on how a null `since` is handled | true | each planted version says what `since` is |
| what a restarted flusher's first request carries was recorded as not read | read: `:5294`, `:5575`, `:5588-5602` | [§ 15](#15-what-was-validated-and-what-was-not) |
| ruling 3's one-sentence rule and [§ 14](#14-conditions-that-cross-a-boundary)'s row on a helper's stop were not true | true | both rewritten |

**The operator's decision of 2026-12-30** (register item `opq-1798612498-3e19`, option A, *one sign of
life per wait*) answered finding B. It is not a review;
[§ 15](#15-what-was-validated-and-what-was-not) names the part of the rule that has not passed one:

| Where | What changed |
|---|---|
| [§ 3.7](#37-one-sign-of-life-per-wait) | the rule, in the server's columns: what a wait is, when the last one ended, what a launch and a command are, the two reads, a seat with no earlier wait, the first wait after a deploy, what the rule does not keep, and the ways of reading the sign that were not taken. The measured reason against the narrowing by session is kept |
| [§ 3.2](#32-the-hold-in-the-sweep), [§ 3.3](#33-the-end-of-the-wait-in-the-fold) | the hold and the statement both apply the rule; the statement reads the last wait's end before it writes the resolution |
| [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) | why a replay picks the same helpers; one more case not defended (item 5) |
| [§ 3.6](#36-a-reporter-restart-during-the-wait-is-not-met-by-this-card), [§ 5](#5-how-the-wait-ends-in-every-sequence) rows 11 and 12, ruling 1's route A, ruling 3 | card#16156 is built: the sentence its plan gives for this one, and the seats on which a machine restart sends no reap |
| [§ 5.1](#51-the-sequences-the-rule-of--37-decides) | rows 21 to 28: the operator's example with its times, and the sequences the rule decides |
| [§ 9](#9-tests-and-proof) | T12 to T16; a leg (d) in T7 and T9; one more planted defect each in T1, T2 and T11 |
| [Ruling 1](#13-the-rulings) (pull request 2) | a fourth condition on the trigger, the same rule, with its route and U9. Without it a loss of contact during a later wait puts a dead helper back |
| [§ 6](#6-the-stats-page), [§ 7](#7-a-seat-on-a-reporter-older-than-0115), [§ 8](#8-the-reporter), [§ 10](#10-the-build) to [§ 15](#15-what-was-validated-and-what-was-not) | brought into line: the Stats sentence, the cost, the build's gate (a design review, no longer an open defect), the proviso on every amendment, the hazards, the ruling, the boundary row and what is unverified |

**The third review** read the rule as the third revision wrote it, built
[§ 3.2](#32-the-hold-in-the-sweep), [§ 3.3](#33-the-end-of-the-wait-in-the-fold) and
[§ 3.7](#37-one-sign-of-life-per-wait) in a scratch copy and ran them. It required changes, one of
them to the mechanism:

| Finding | Checked | What changed |
|---|---|---|
| **A rebuild does not pick the same helpers as the live fold.** At a session's `inferred_silence` end the fold closes that session's open commands `server_session_close`; live the sweep has closed them already, so only a replay gets that close, and the rule read it as the seat finishing the command | true: `Projector.php:270-276`, `ServerClose.php:21`; run by the review | read 2's list of closes that count as no close is its own and holds `server_session_close` too; `ServerClose::GUESSES` is unchanged. [§ 3.4](#34-what-a-rebuild-reproduces-and-where-it-does-not) has the corrected table, the route, and every close a call can be given with how each reads on both paths; T7 gains leg (f). Every sentence that said a replay meets no server close now says it runs no sweep |
| rows 31 and 32 of [§ 5.1](#51-the-sequences-the-rule-of--37-decides) do not happen as written in one terminal | true: `waitsAtAsk()` records every agent with a command open in the session | both rows name the second terminal, and row 32 the typed instruction that is the other way to it |
| the list of helpers the rule does not keep was incomplete | true for two terminals' overlapping requests; the `/clear` case is read from `reapSessionBoundary()` and not run, and holds only for a reporter older than `0.11.15` (card#16177) | both are in [§ 3.7](#37-one-sign-of-life-per-wait)'s list, [§ 1](#1-the-rule-in-the-products-terms) is qualified, and [§ 5](#5-how-the-wait-ends-in-every-sequence) row 6 and [§ 12](#12-what-could-falsify-this-and-what-is-deliberately-not-defended) follow |
| part 3 was presented as the operator's decision | true: the quoted answer does not contain it | the status paragraph, the summary, [§ 1](#1-the-rule-in-the-products-terms), [§ 3.7](#37-one-sign-of-life-per-wait) and [§ 13](#13-the-rulings) say it is the seat's addition after review, and what the operator was told of it |
| T17 was called the only test that fails without part 3, and no test held the `closed_at IS NULL` arm | true: T18 fails without it too; run by the review | the paragraph under the tests names them; T17's third leg sends no `tool.end`, T17 gains a fourth leg, and T7's leg (e) a planted defect |
| the Stats sentence was untrue for a helper whose command started while its agent last waited | true | reworded in [§ 6](#6-the-stats-page) |
| a guess-closed command can be purged inside one wait of about 14 days; the cross-session close of item 6 was not as described; a stale count in [§ 11](#11-the-documents-the-change-makes-wrong) | true: `Purge::PLAN`; `Projector.php:781-815` | stated in [§ 3.2](#32-the-hold-in-the-sweep); item 6 rewritten; the count replaced |

## 17. What the floor shows for helpers while the server is behind, and after it catches up

**The problem.** The fold reads what a machine sends; the sweep lets a silent helper go when its hour is up. They are
separate processes. When the fold falls behind, reports that were received wait unread, and the sweep goes on judging
helpers by the last report that was *read*. What the floor shows for that machine's helpers can then be wrong, in both
directions: a helper that finished is shown, or flickers back to its desk, and a helper that is there is missing. Some of
it lasts past the catch-up.

**The exact fix was attempted and is not built.** When the sweep closes a helper's row, the row does not say whether
the helper was silent or its reports were unread, so each rule that stopped a finished helper from being shown left a
working or waiting one missing, or left one wrongly shown case open. The last rule tried still left one
([§ 17.2](#172-what-the-server-does-today-case-by-case), case 9), and in a long stall it would have taken every helper that
was really waiting for a person off the floor. The code therefore stays as it is, and the cases below are its **known limits**.

The fault is announced while it lasts. A desk whose reports have waited for more than 60 seconds is faded and marked
*running behind*, and past 300 seconds the floor says that the state calculation has stopped
([`FLOOR.md § 7.4`](FLOOR.md#74-the-frozen-fold-is-the-one-that-could-look-healthy)). Both clear when the fold has caught up.
The cases below that outlast the catch-up (6, 7, 9 and 10) then carry no mark.

### 17.1 The four rules that decide it

All times are the server's. *Hour* is the row's `orphan_due_at`, and a *pass* is one run of the sweep, every 15 seconds
(`Sweep::CADENCE_S`).

1. **The sweep lets a helper go at its hour**: 60 minutes after the receipt of the last of its commands that the fold has
   read (`Sweep::orphanCloses()`, `server/app/Sweep/Sweep.php`). It does not ask whether the fold is behind.
2. **A desk that waits for a person keeps its helper**: when the hour is up and a request is open, as far as the fold has
   read, a helper with a sign of life gets another hour, judged again when that is up (`Sweep::keptByAWait()`;
   `SignOfLife::since()`, `server/app/Fold/SignOfLife.php`). It does not ask when the request was opened, nor whether the
   fold is behind.
3. **A command puts back a helper the server let go, however old the command is when it is read**
   (`Projector::helperStartedACommand()` and `putHelperBack()`, `server/app/Fold/Projector.php`). The new hour is counted
   from the command's receipt, so it can already be over. The heartbeat of a desk that waits for a person does the same for
   helpers closed because the machine was out of contact, and for no others (`Projector::putBackTheHelpersOfAWait()`).
4. **A machine that has sent nothing for more than 15 minutes loses its helpers** (`Sweep::quiesce()`). This is measured
   from the last report received, read or not (`Derivation::link()`, `server/app/Fold/Derivation.php`), so a fold that is
   behind does not trigger it.

A helper's own stop, once read, closes the row for good: no later command or heartbeat puts it back
(`Projector::subagentStop()`, `Projector::toolEnd()`, `ServerClose::GUESSES`).

### 17.2 What the server does today, case by case

| # | The sequence | What the floor shows | How and when it corrects itself | Decided by |
|---|---|---|---|---|
| 1 | A helper is at work, and as far as the fold has read its desk waits for no person. The fold stops, and more than an hour passes since the last of its commands that was read | **missing**, from that hour on | its next unread command puts it back when the fold reads it; case 3 says for how long | `Sweep::orphanCloses()` |
| 2 | A helper is at work or silent, no person is awaited, and it finishes while the fold is behind | **a finished helper shown**, as if at work | at its hour, so at most 60 minutes after the last of its commands that was read; sooner if its stop is read first | `Sweep::orphanCloses()` |
| 3 | The fold catches up on a helper it had let go, and reads commands that are more than an hour old. The helper may have finished long ago | **it flickers**: each such command puts it back with an hour that is already over, and the next pass takes it away. At most one return for each command and for each pass. At a desk the fold has read as waiting for a person, rule 2 keeps the helper after the first return, and case 8 says until when | a finished helper: each return lasts until the next pass, and the flicker ends when its stop is read. A working one: it stays once its commands are read less than an hour after their receipt, and the next is read before that hour is up. A fold that stays 55 minutes behind a helper that starts a command every ten minutes drops it and puts it back at each one | `Projector::putHelperBack()`, then `Sweep::orphanCloses()` |
| 4 | As case 3, but the commands read are less than an hour old, and the helper has finished | **a finished helper back at its desk** | when its stop is read, and, where no person is awaited, at most 60 minutes after the receipt of its last command | `Projector::putHelperBack()` |
| 5 | The machine has been out of contact for more than 15 minutes, and the fold is still reading what it sent before that. The reports read are commands or, on a desk that waits for a person, heartbeats | **it flickers**: each such report can put the helper back, and the next pass takes it away because the machine is out of contact. At most one return for each report and for each pass. Commands that are 15 to 60 minutes old do this, as do heartbeats of any age over 15 minutes; an older command on a desk that waits for nobody is case 3 | each return lasts until the next pass; the flicker ends when the last of those reports is read. The helper is off the floor then, which is right while the machine is away | `Projector::putHelperBack()`, then `Sweep::quiesce()` |
| 6 | A helper asks for a person while the fold is behind, and its hour passes before the request is read | **missing while the fold is behind.** After the catch-up it is there if one of its unread commands put it back and the request was read before the hour that command gave it was up: before the next pass, where the command was already more than an hour old. Otherwise it is **still missing**, beside a desk that says it waits for a person | at the helper's next command, which it starts only after the person has answered. No time limit | `Sweep::keptByAWait()`, which finds no request; `Projector::putBackTheHelpersOfAWait()`, which leaves out a helper closed at its hour |
| 7 | A helper's end is never reported, as when its terminal is killed. The fold is behind, reads the helper's launch or commands when its hour is long over, and before the next pass also reads a request another agent of the desk opened after that hour | **a dead helper shown** for the whole of that wait. A server that had kept up would have let it go before the wait began | an hour after the wait ends. No other time limit: an outage of 15 minutes takes the helper away, and the machine's return puts it back if the desk still waits | `Sweep::keptByAWait()`, which does not compare the request's time with the helper's hour |
| 8 | A desk waits for a person, as the fold last read, and its helper is kept. The person answers and the helper finishes while the fold is behind | **a finished helper shown** for as long as the fold is behind: it is kept again each hour | when the fold reads its stop; if only the answer is read, at the later of the next pass and an hour after the answer was received. A helper that really is waiting is shown the whole time, which is right | `Sweep::keptByAWait()`; `Projector::renewHelpersAfterAWait()` |
| 9 | A desk waits for a person. Its reporting is switched off, the person answers and the helper finishes, and none of that is sent. Reporting is on again when the helper's hour is judged, or the fold has read neither switch | **a finished helper shown** for as long as the server believes the desk waits. **This needs no stall**; a stall only makes it likelier | when the agent that launched it next ends a turn with reporting on, because the reporter then closes each helper the harness no longer lists as running (`turnReapScope()`, `onStop()`, `fleet-reporter/fleet-reporter.js`), or when its session ends (`Projector::sessionEnd()`). At the latest an hour after the wait ends on the server, and that wait has no time limit | `SignOfLife::since()`, which reads the last heartbeat's flag and not whether reporting was off in between |
| 10 | As case 9, but the helper is still waiting, and the fold has read that reporting went off and not that it is on again when the hour is judged | **missing** | at its next command | `SignOfLife::since()` |
| 11 | A helper is launched, works and finishes while the fold is behind | **seen and gone** during the catch-up, and it can flicker as in case 3 | when its stop is read; each appearance more than an hour after the command read lasts until the next pass | `Projector::toolStart()`, `Projector::subagentSpawn()`, then `Sweep::orphanCloses()` |

*Until the next pass* is 15 seconds with the sweep running on time. A pass that finds the fold writing to the same machine's
row skips that machine (`Sweep::seat()`), so a return can last one pass longer, and more on a machine whose reports are being
read without a break.

**Each return writes one `helper_returns` row**, with the time the floor let the helper go and the time it was put back. The
flicker of cases 3, 5 and 11 therefore leaves many rows for one helper, and none of them says a helper really came back. They record what the floor did,
nothing edits them, and the purge removes each 14 days after the return (`Purge::RETENTION_DAYS`).

### 17.3 The Stats of a stall

The Stats draw helper time from the same rows, so the hourly figures for the hours of a stall can count helpers that had
finished, and can leave out helpers that were launched then. Computing the stretch again after the server has caught up
corrects both. It does not add the time of a working helper the floor had let go.
[`plan-16028-stats.md § 5.5`](plan-16028-stats.md#55-the-first-fill-and-repair) has the command and says what it does and does not
change.

### 17.4 What was checked

Every row of [§ 17.2](#172-what-the-server-does-today-case-by-case) is a trace of the code by reading, in the files it names.
None was run as a sequence for this section.
