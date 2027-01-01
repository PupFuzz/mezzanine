# Plan — a helper's command that outlives a context clear is recorded as it really ended (card#16177)

**Status:** slice 1 is built, in reporter `0.11.15`; slices 2 and 3 are not, and wait on the questions of
[§ 11](#11-questions-that-are-the-product-owners). The text below is the design as it was reviewed, and where it says
*today* it means before the build. The design has been through one round of design review, which blocked nothing and made
findings this revision answers ([§ 15](#15-what-the-review-changed)); it has not been reviewed since. It amends no
ratified document here: every amendment lands with the build
([§ 9](#9-the-documents-the-change-makes-wrong)). Two questions are the product owner's
([§ 11](#11-questions-that-are-the-product-owners)); the build of slice 1 waits for neither.

**Scope:** one card. One reporter change with its documents and tests (slice 1). One optional server change
(slice 2), which this plan recommends **against** building. No event kind, no wire field, no enum member, no
`schema_version` move, no migration, nothing new on disk.

**Designed against the head of the card#16167 change**, commit `8b5c258f` (pull request #853). That change
has since merged into `dev` as `823054c0`, with the same content: `git diff --stat 8b5c258f 823054c0` prints
nothing. Citations are `path:line` at that commit; a line number is a
pointer, and the named function, constant or section is the claim. Reporter paths are from the repository root,
server paths from `server/`. This branch was cut from `origin/dev` at `8682fff5`, which does not hold that
change: the builder starts from a `dev` that does.

Every figure about real commands in [§ 2.4](#24-what-the-record-shows) was read on 2026-12-30 from the
development sandbox's store, with the queries of [Appendix A](#appendix-a--the-measurements). Re-run them: the
store is live and the figures move by the minute. Figures quoted from the card are marked as the card's.
Figures marked **the review's** were measured by the design review on the same day, on the same store and on
a scratch build of [§ 3](#3-the-change); the author of this plan did not re-run them
([§ 14](#14-what-was-validated-and-what-was-not)).

---

## Summary for the operator

- **What a person sees today.** A terminal's context is cleared while its helpers are in the middle of
  commands. The helpers carry on in the new session, and so do their commands. The reporter nevertheless ends
  each of those commands at the clear and reports it *stopped*. For the rest of the command's run, typically
  ten seconds to a few minutes, the floor no longer has it as running. When it really finishes, the server
  refuses the finish because it arrives under the new session, and the record keeps saying *stopped*.
- **How often.** Since 2026-12-22 the sandbox's seats cleared a context 2,070 times, 1,181 of them with at
  least one helper running. 1,799 helper commands recorded as stopped by a clear went on to finish: 1,755
  succeeded and 44 failed in the ordinary way. Of the commands that were a helper's newest at the clear, 98 in
  100 finished afterwards.
- **What changes.** A helper that crosses a clear takes its running commands with it. Each command stays on
  the floor as running and is recorded once, when it ends, as it ended.
- **A command the clear really killed still ends as stopped.** The record holds one such kill in nine days.
  It is recognised by the kill's own report, not by the clear.
- **What it costs.** A cleared terminal gets the behaviour a terminal nobody clears already has, and that
  behaviour has three known flaws. Today a clear hides them by sweeping every helper command away; after the
  change it no longer does. All three come from a command that a helper still holds open:
  1. **A helper is drawn typing while it is quiet.** A helper is shown idle (no laptop, sitting still) after
     60 seconds with no command open. Some helper commands never report a finish. The record holds many; why
     is not established, and one known cause is a command a guard refused before it ran. Such a command
     stays open, so its helper keeps typing until the helper stops. The review's figures: 998 helpers had a
     command of this kind swept by a clear; 403 of them were later quiet in this way, for a median of 0.9
     minutes each, the largest 4.9. These commands stayed with their helper a median of 7 minutes after
     the clear (three quarters under 23 minutes, the longest 4.2 hours).
  2. **A dead command is shown as running for up to 15 minutes after it started.** The server gives up on a
     command 15 minutes after its start. Until then a never-finishing command counts as running at that
     desk, and once it is ten minutes old it can be named as the desk's longest-running command. The review's
     figures: at the clear these commands were a median of 4.5 minutes old (a quarter were older than 11.7).
  3. **The *needs a person* sign can stay up after the main agent's own question is answered.** The sign
     comes down when every agent that might have been the one asking has finished what it had open. A
     helper's carried command counts as open. The review's two runs: the main agent's prompt was answered
     after 20 seconds, and the sign then stood 20 minutes because a helper held a dead command, and 4
     minutes because a helper held a command that was really running. Today the sign comes down at the
     answer in both. What takes it down: that helper's command finishing, that helper stopping, or a person
     typing an instruction into that terminal. The review found 8 requests in the store in nine days, none
     of them raised in such a stretch.

  Each is stated today for a terminal nobody clears: the first in `EVENT-SCHEMA.md` § 6.15, the second in
  `FLOOR.md` § 4.1's notice-board row, the third in `FLOOR.md` § 5.1 (*How long it stands, and where it is
  wrong*). This plan accepts them for a cleared terminal and designs no remedy
  ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)).
- **The Stats page does not change.** It counts commands started and commands that failed; it has no count of
  stopped commands ([§ 2.5](#25-who-reads-the-wrong-record)). The card says such a count is too high. No such
  count was found in the code.
- **Two decisions are yours** ([§ 11](#11-questions-that-are-the-product-owners)): whether the records already
  written wrong are corrected (recommended: leave them), and whether the server should also accept these late
  finishes from seats that have not updated their reporter (recommended: no; update the reporters). The same
  section states, as a third item that is not a question, what is accepted with the change.
- **One other plan's text is corrected by this one.** The plan for keeping a waiting helper on the floor
  (card#16149) says that a clear closes a carried helper's running command. From this reporter version it
  does not, and that plan's rule then keeps such a helper through one more wait
  ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)).

---

## 1. The rule, in the product's terms

A helper's command belongs to the helper, not to the conversation that launched the helper. When a terminal's
context is cleared, the floor keeps showing each command its surviving helpers are running, and the record of a
command is written when the command ends:

| What really happens to the command | What the floor shows | What the record says |
|---|---|---|
| It runs on and finishes | running, without a break, until it finishes | finished, or failed if it failed, once, with its real length |
| The clear killed it | running until the kill is reported, a fraction of a second on the one measured build | stopped (*interrupted*) |
| Its helper stops or dies later while it is open | running until the helper's stop is seen | stopped, at the helper's stop |
| Its finish never arrives and the helper says nothing either | running until the server gives up on it, 15 minutes after it started | stopped (*timed out*); a finish that does arrive later replaces this |

A command of the main conversation that is open at a clear is still recorded as stopped by the clear, as today.
So is a command of a helper the reporter could not tie to its launch. The Stats page shows what it shows today.

*Failed if it failed* holds where the failure's report begins with its exit code, which is the only shape
measured; [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command) states what is left over.

## 2. What happens today

### 2.1 The reporter at a clear

`SessionEnd` with reason `clear` is the one clear signal that ends anything (`onSessionEnd()`,
`fleet-reporter/fleet-reporter.js:2934-2956`). It calls `reapSessionBoundary()` (`:2712-2736`) with the abort
reason `session_cleared`:

1. **The helper's launch is carried.** `carried(e)` is true for an open dispatch call with a bound
   `child_agent_id` (`:2713`). Each is journaled as a `carry` record (`:2716-2722`), which marks the index entry
   `carried_from` (`:1928-1935`), and is named in `session.end.carried_call_ids` (`:2730`, `:2742-2752`).
2. **Everything else the session owns is reaped**, the helper's own commands included: `select` is every call
   of the session that is not carried (`:2714`), and `reap()` closes each as `aborted` / `session_cleared` /
   `reap_session_boundary` with `match: "reap"` (`:2648-2659`, `reapOne()` `:2632-2646`). `reapOne()` journals a
   `tombstone`, so the entry keeps its call id and its harness reference for `K.TOMBSTONE_MS`, 15 minutes
   (`:109`, `:2007-2015`, `:2043-2046`).
3. **The second clear signal pairs the two sessions** and re-keys every `carried_from` entry to the new
   session (`pairClear()`, `:2829-2852`; the `pair` record's apply, `:1936-1946`).

### 2.2 The command's real finish

The helper's `PostToolUse` arrives under the **new** session id. `matchClose()` finds no open call with its
reference and then finds the tombstone (`:2191-2197`), so `onPostToolUse()` counts `tombstone_late_close`
(`:3196-3198`) and sends a second `tool.end` for the same call id, `match: "tombstone_ref"`, with the real
outcome, under the new session (`closeFromHook()`, `:3155-3174`).

The server folds that `tool.end` in `Projector::toolEnd()` (`app/Fold/Projector.php:717-816`). The row is
already closed `aborted`, the match is `tombstone_ref` and the outcome is `completed` or `failed`, so it is a
late completion (`:781-783`). The session it arrives in is not the session the call was opened in, so it is
refused, the abort stands, and `late_close_cross_session` is counted (`:789-801`). The same finish under the
**same** session would have overridden the abort (`:803-807`).

The refusal is deliberate and ratified (`docs/design/EVENT-SCHEMA.md` § 12.5, *Cross-session late close*,
`:7146`; card#7337). It rests on a measurement of harness `2.1.245`: a clear killed a helper's running command,
and the kill's report arrived under the new session a third of a second after the reap (`EVENT-SCHEMA.md`
`:2347`). The rule reads every cross-session late close as that kill. The record of
[§ 2.4](#24-what-the-record-shows) shows that on the builds running now it is almost never one.

### 2.3 What card#16167 changed, and what it did not

Card#16167 changed one function, `matchClose()`: a close that names a call the reporter holds neither open nor
as a tombstone is now a synthesized pair and is counted `close_ref_unheld`, where it was guessed onto another
open call (`:2186-2203`; `git diff origin/dev...8b5c258f -- fleet-reporter/fleet-reporter.js`). It changed
nothing in the reap, the carry, the tombstone or the server's refusal: the server's code differs only in
`CURRENT_REPORTER_VERSION` (`app/Ingest/SchemaVersions.php:63`). Its plan counts these reaps
(`plan-16167-late-close.md` § 2.5: 80 of 96 late finishes on this seat followed a clear) and leaves them as
they are.

What it does change for this card: a helper's command reaped at a clear that finishes **more than 15 minutes**
later, which before `0.11.13` ended some other running command, is now a synthesized pair
(`plan-16167-late-close.md` § 6, sequence 9). With this plan that command is never reaped, so its finish is an
ordinary close whenever it comes ([§ 3.6](#36-a-command-that-waits-on-approval-across-a-clear)).

### 2.4 What the record shows

All seats of the development sandbox, events received from 2026-12-22 00:00 UTC to the reading on 2026-12-30
([Appendix A](#appendix-a--the-measurements)):

| Reading | Figure |
|---|---|
| clears (`session.end` with `end_reason: clear`) | 2,070 |
| of those, with at least one helper carried | 1,181; helpers carried, 2,741 |
| calls those clears reaped (the sum of `aborted_calls`) | 3,655 |
| rows still recorded `aborted` / `session_cleared` | 3,477. **Every one is a command inside a helper** (`agent_scope: subagent`); 3,418 name their helper's launch, 59 do not. None is a command of a main conversation |
| late finishes sent (`tool.end`, `match: tombstone_ref`) | 1,927 at this plan's reading; the review's re-count later the same day is 1,934. The rows below are parts of the 1,927 |
| of those, under another session than the call's, onto a `session_cleared` row | **1,799: 1,755 `completed`, 44 `failed`.** Every one refused; every row still reads `aborted` |
| the same, reported as a kill (`aborted` / `interrupted`, under two seconds after the reap) | **1** |
| time from the reap to the finish, the 1,799 | under 2 s: 48; 2 to 10 s: 254; 10 to 60 s: 668; 1 to 5 min: 829; over 5 min: none |
| tools of the late finishes | `Bash` 1,837; six other tools 40 between them |
| the rest of the 1,927 | 73 under the call's own session, which the server accepted (`late_completed`); 4 onto rows the server had timed out; 50 whose call row is gone |

The 3,477 rows split in two, and the split matters to the design:

| A command reaped at a clear | later finished | never reported a finish |
|---|---|---|
| it was its helper's **newest** command at the clear | 1,616 | 28 |
| its helper had **already started a later command** before the clear | 149 | 1,627 |
| no known helper | 36 | 23 |

So of the commands a helper was most recently running, 98 in 100 finished after the clear. The 1,627 are a
different thing: commands whose start was reported and whose finish never was, long before the clear (all
`Bash`; 496 of the no-finish rows were more than ten minutes old at the clear). **Their cause is not
established.** `EVENT-SCHEMA.md` § 8.3 names one known cause, a call refused before it runs fires its start
and then no close of any kind; whether that accounts for all of them, or most, was not checked. Today a clear
sweeps these away as *stopped by the clear*, which is also not what happened to them. The review counted the
never-finishing rows with a known helper again and read how long each then stayed with its helper
([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)). The 149 show that a
later command does not prove an earlier one dead: helpers run commands side by side.

The card's own figures (55 of 56 on one seat's trial day; 1,434 on other seats from 12-25 to 12-30) were not
re-derived window for window; the figures above are a wider window over every seat.

### 2.5 Who reads the wrong record

| Reader | What it reads | Effect of the defect |
|---|---|---|
| the desk's action line and its longest-running command | the newest and the oldest **open** call of the seat (`app/Fold/StateRecompute.php:418-434`) | from the clear until the command's real finish the desk does not have the helper's command as running. **Read in the code; not looked at on a rendered desk** |
| the seat's count of open calls | open rows (`app/Http/Controllers/FleetController.php:326`) | lower by one for each such command, for the same span. The seat still reads *working*: the helper's launch is open |
| the ledger's outcome (`calls.outcome`, `abort_reason`) | — | wrong on 1,799 rows in nine days. **No page, API object or Stats figure reads a closed command's outcome at this commit** (the review looked for one and found none; the nearest, `last_turn_aborted_count`, is served only for the open session). A rule that is designed and not yet built will read these rows' close: card#16149's ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)). At this commit: `git grep -n "outcome\|abort_reason" 8b5c258f -- server/app server/public server/resources` finds it in the fold, the ingest's field lists, the server's own closes, and one line of the Stats collector that reads the **event**, not the row |
| the Stats page | events as received: `tool.start` as commands, `tool.end` with outcome `failed` as failures (`app/Stats/Collector.php:118-131`, `:175-195`); its measures are listed in `app/Stats/Stretch.php:12-16` | **none.** There is no measure of stopped commands. A late `failed` finish is already counted as a failure, because the collector reads the event the fold refused |
| the reporter's `tombstone_late_close` and the server's `late_close_cross_session` | — | both rise with helpers carried across clears, so neither can be read as what its document says it is (a reap that is too eager; the volume of kills). The light-hooks trial failed its late-close clause on this (card#15513) |

## 3. The change

### 3.1 The rule, stated once

**At a clear, a call is carried when it is a bound helper launch (today's rule), or when it was opened by a
helper whose launch the reporter holds open and bound.** A carried call is not closed, sends no `tool.end`, is
left out of `aborted_calls` and of the `turn.end`'s scope, is journaled `carry`, is named in
`session.end.carried_call_ids`, and is re-keyed to the new session by the `pair` record. All of that is what
the existing carry already does for a launch; the change is the predicate.

In `reapSessionBoundary()` (`:2712-2714`), `carried(e)` gains one arm: `e.agent_scope_id` is the
`child_agent_id` of some open, bound dispatch call **anywhere in the index**. These follow from the choice of
words:

- *Open and bound.* A helper's command is carried exactly when its helper is. A helper whose launch was never
  bound, or was already closed, is not carried today, and its commands are reaped with it as today.
- *Every call the helper opened, a launch in progress included.* The new arm reads who opened the call, not
  what kind of call it is. So when carried helper `X` is in the middle of launching helper `Y` at the clear,
  `Y`'s launch is carried although it is **not yet bound**: it was opened by `X`. Today that launch is reaped
  at the clear (`subagent.stop`, `aborted` / `session_cleared`), `Y` runs on under the new session with no
  open launch, and it is never on the floor again. With the change the launch is carried, re-keyed with the
  rest, bound when `Y` starts, and closed by `Y`'s stop. The review drove that sequence on its scratch build:
  it bound and closed correctly. An unbound launch that then never binds is closed by its own close hook, or
  reaped at `X`'s stop, which exempts only a **bound** launch the harness lists as still running
  (`turnReapScope()`, `:2619-2628`; `onSubagentStop()`, `:3243-3259`). **The rule that stays:** an unbound
  launch made by the main conversation, or by a helper that is not itself carried, is reaped at the clear as
  today. `EVENT-SCHEMA.md` § 8.3 and § 6.6 say today that every unbound launch is reaped and are corrected
  ([§ 9](#9-the-documents-the-change-makes-wrong)). **Not driven:** the same launch where the two clear
  signals never pair. `onSubagentStart()` looks for an unbound launch in the hook's own session only
  (`:3226`), so there the binding is left to the launch's own `PostToolUse`, which names the agent it
  launched and is matched by reference in any session.
- *Anywhere in the index, not only in the cleared session.* The calls considered are still only those of the
  cleared session (`e.session_id === sessionId`, `:2714`, `:2717`). The launch may sit under an older session:
  a carry that never paired stays under the session it was opened in (`EVENT-SCHEMA.md` § 8.3, the amendment of
  card#11817), which happens when two terminals of a seat are cleared at once (`clear_pair_ambiguous`,
  `:2836-2843`; card#12013). Its helper's later commands are opened under the new session, and the next clear
  of that session must still carry them.
- *A helper's own helper.* A launch made by a helper, once bound, is carried by today's arm, and its child's
  commands match the new arm. Nothing more is needed for nesting.

Nothing else in the reap changes. The session's own calls, the turn, the attention request and the session
close are handled as they are now.

### 3.2 What then happens to a carried command

No new rule closes it. Each row is an existing path, re-read at the cited lines:

| What happens | Path | What is sent |
|---|---|---|
| it finishes | `matchClose()` finds the open entry by its harness reference, in any session (`:2193`) | one `tool.end`, `completed` or `failed`, `match: harness_ref`, under the new session. No tombstone, no `tombstone_late_close` |
| the clear killed it | the same match; `failureOutcome()` ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)) | one `tool.end`, `aborted` / `interrupted` |
| its helper stops | `onSubagentStop()` reaps every open call of that agent id, in any session (`:3254-3259`) | `tool.end`, `aborted` / `turn_boundary`, before the launch's own close |
| the session it moved to ends, for any reason but a clear | `reapSessionBoundary()` takes every call keyed to that session (`:2714`); the re-key by `pair` is what puts it there | `tool.end`, `aborted` / `session_ended` |
| the session it moved to is cleared again | this rule, again, while its helper's launch is still open and bound | carried again |
| the machine restarts | the flusher's start reap (`:5297-5303`) | `tool.end`, `aborted` / `reporter_restart` |
| none of those, ever | the server closes the row 15 minutes after it received the command's start (`Projector::ORPHAN_ORDINARY_MS`, `app/Fold/Projector.php:59`, `:641-643`; the sweep's orphan close) | nothing on the wire; the row reads `aborted` / `orphan_timeout`. A finish that arrives later is a newer close and wins (`:810-815`) |

**What bounds a command whose finish never arrives** is therefore the last row on the server, 15 minutes, and
on the reporter the helper's stop or the end of the session. That is the same bound such a command has in a
terminal nobody clears.

### 3.3 The signal that a clear really killed a command

A killed command says so itself: its `PostToolUseFailure`. `failureOutcome()` (`:3131-3152`) reads it as
`aborted` / `interrupted` on either of two legs: `is_interrupt` is true, or the error reports exit code 137
**and** the close arrives under another session than the call's. The second leg exists because the measured
clear kill reports `is_interrupt: false` (`EVENT-SCHEMA.md:2347`).

A carried command is re-keyed to the new session, so after the pairing the second leg would no longer see a
boundary, and a kill reported after the pairing would read `failed`. The two clear signals are up to seconds
apart and the kill's report came 0.37 s after the first, so it can land on either side. **So the carry leaves
a mark that outlives the re-key:** the `carry` record's apply (`:1928-1935`) also sets `crossed_clear` on the
entry, the `pair` record's apply does not remove it, and the second leg reads *exit 137 and (another session,
or `crossed_clear`)*. The entry is written whole to the flusher's snapshot (`:4864`), so the mark survives a
reporter restart. Every close on that leg for a marked entry is counted `kill_close_after_carry`, whether it
arrives between the two clear signals or after both.

**The leg now does its work for a command's whole life, so what it reads as *exit code 137* is narrowed.**
Today that half of the leg is `EXIT_137_RE` (`:2218`), which matches a standalone `137` anywhere in the error
text. Its comment (`:2212-2217`) says a broad match costs nothing because the session boundary beside it does
the discriminating. A boundary lasts a moment; the mark lasts until the command ends. The review drove the
case this opens: a helper's test run crosses a clear and fails a minute later with
`Exit code 1`, followed by output naming `a.test.js:137`. It was recorded `aborted` / `interrupted`; the same
failure with no clear is `failed`. The reporter at the base sends the same wrong close for it through the
tombstone, so this is not new, but the mark would make it permanent for every carried command.

**The anchor.** Where the error text **begins with the harness's own report**, `Exit code <N>` after optional
white space, the leg reads that `N` and nothing else in the text. Where the text does not begin with such a
report, today's broad match stands. It is one change to the one helper (`EXIT_137_RE` and its use at `:3136`),
so it applies alike to a marked call, to a call closing across a session boundary, and to
`kill_close_same_session`, which no longer counts an ordinary failure whose output holds the number.

*What the anchor rests on.* Both hook payloads this project has measured begin with the report and hold
nothing else: `{"error":"Exit code 3","is_interrupt":false}` and `error: "Exit code 137"`
(`EVENT-SCHEMA.md` § 6.0, `:2330` and `:2347`; the second at harness `2.1.245`); the comment over the
constant states the wording as measured; the reporter's own kill cases author it that way
(`fleet-reporter.selftest.py:4254`). That a command's output follows the report on later lines is the review's
inference from transcripts (`Exit code N`, a new line, the output), **not a captured hook payload**. The
anchor therefore claims only what was measured, the leading report, and is indifferent to what follows it.

*Why the broad match is kept as the fallback.* The constant's comment gives the reason for not pinning the
harness's phrasing: the day the phrasing moved, a pinned match would stop firing with no sign, and a clear's
kill would close `failed` again. With the fallback, a moved phrasing costs today's behaviour and no more.

**Stated residuals of the anchor, not defended:** an error text that does not begin with the report and
holds a standalone `137` reads as exit 137, as today; and a kill whose text began with another exit code
while naming 137 further on would read `failed`. No measurement shows either shape.

**Stated residual, not defended:** a helper's command that crosses a clear and is later killed with signal 9
for another reason (the machine out of memory, a `timeout -s KILL`), and so really reports exit code 137, is
recorded `aborted` / `interrupted` where `failed` would be true. The anchor does not reach this: the code is
the true one. The record's rate for any kill at all is 1 in 3,477. A time window after the clear
would narrow it and is rejected: `EVENT-SCHEMA.md` § 12.5 keeps this discriminator structural on purpose, and
the only timing ever measured is two runs on one old build. The counter is the check: it should sit near
`late_close_cross_session`'s old kill volume, not near the number of carried commands.

**A command killed with no report at all** has no signal. It ends by the bounds of
[§ 3.2](#32-what-then-happens-to-a-carried-command): at its helper's stop, or on the server after 15 minutes.
The record's ceiling for this case is the 28 newest commands that never finished, 1.7 in 100.

### 3.4 The wire, and the two mixed pairs

`session.end.carried_call_ids` now names carried commands as well as carried launches. Its declared meaning is
*calls of this session that the clear carried into its successor*; the row in `EVENT-SCHEMA.md` § 6.2
(`:2691`) says *dispatch calls* and is corrected. This is not a change of meaning under `docs/VERSIONING.md`
wire rule 4, and needs no `schema_version` move, for a checkable reason: the field's one consumer already
treats each id as *a call not to close*, whatever kind it is. `Projector::sessionEnd()` filters the session's
open calls with `whereNotIn('call_id', $carried)` and never reads `is_dispatch` for them (`:263-274`), and
counts them the same way (`:298-301`); `git grep -n carried_call_ids 8b5c258f -- server/app` prints those lines
and the ingest's field list. The array stays within its 0 to 64 bound because the open-call index it is drawn
from holds at most `K.OPEN_CALLS` (`:106`, `:2042`).

| Reporter | Server | What happens |
|---|---|---|
| new | old (any server since card#11817) | **Correct.** The server leaves every named call open at the session's close; the command's `tool.end` under the new session closes an open row by the ordinary path (`:770-776`), which has no session check. No late close is sent, so the refusal is never reached |
| old | new, slice 1 only | **As today.** The reporter still reaps; the server still refuses the late finish. The server's only slice 1 change is `CURRENT_REPORTER_VERSION`, by which it knows the seat's reporter is behind |
| old | new, with slice 2 | The reporter still reaps, so the floor still loses the command until its finish. A late **successful** finish then corrects the record; a late `failed` one is still refused ([§ 5](#5-slice-2-the-server-recommended-against)) |

### 3.5 The counters

| Counter | Today | After |
|---|---|---|
| `dispatch_carried_across_clear` (`:2723`), `dispatch_rekeyed_to_new_session` (`:2845-2850`) | launches carried, launches re-keyed | **unchanged in meaning**: each counts launches only, so the builder filters on `is_dispatch` in **both** places, where the code counts every carried entry. The review's scratch build left both unfiltered and each counted 2 for one launch with one command. A launch carried while still unbound ([§ 3.1](#31-the-rule-stated-once)) is a launch and is counted. Card#15513's reading *late finishes per helper carried* depends on the filter |
| `command_carried_across_clear` | — | new: commands carried, per clear |
| `kill_close_after_carry` | — | new: every close on the exit-137 leg for a call marked `crossed_clear` ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)) |
| `tombstone_late_close` | rises with every helper command that crosses a clear | rises only for a command reaped by something other than a clear that then finishes: a helper's stop, a session ending for another reason, a restart reap. On this seat's record 16 of 96 (`plan-16167-late-close.md` § 2.5) |
| server `late_close_cross_session` | 1,799 in nine days, almost none a kill | from an updated seat, only a late close for a command that was **not** carried |

### 3.6 A command that waits on approval across a clear

`plan-16167-late-close.md` § 6 sequence 9: a helper's command waits on a person, the terminal is cleared, the
approval comes 20 or 70 minutes later. With this plan the command is carried and stays open in the reporter,
so the approval's close is an ordinary `harness_ref` close at any distance, and the one finished turn too many
that card#16167's change note states for that case (`docs/changelog.d/16167.md`) no longer arises from a
carried command. On the server the row has been timed out at 15 minutes and the real close replaces it. **Read
from the code, not driven:** the builder drives that plan's trace `seq9` at 20 and 70 minutes on the built
reporter and corrects the three places that state the limit ([§ 9](#9-the-documents-the-change-makes-wrong)).
That a harness keeps a helper's prompt on screen across a clear is still not captured.

### 3.7 Rejected alternatives

| Alternative | Mechanism | Why not |
|---|---|---|
| Server only: accept the late finish across sessions | drop or narrow the refusal at `Projector.php:789-801` | The reap is the wrong act, not the refusal. The floor would still lose the command for its remaining run, a `failed` finish cannot be told from an unmeasured kill report, and the reporter would go on writing two closes for one command. Offered as slice 2 for un-updated seats only, and not recommended |
| Carry only each helper's newest command | one more condition in `carried(e)` | It would drop the 1,627 never-finishing commands at the clear, as today. It would also wrongly stop the 149 commands that finished although their helper had started a later one, 8 in 100 of all late finishes, and it adds a rule about command order that nothing else in the reporter has |
| Keep the reap and send a "reopen" when the finish comes | a new event or a new `match` value, and a server path that reopens a closed command | A new wire member and a new server rule to undo something the reporter need not have done |
| A second wire field for carried commands | `session.end.carried_command_ids` | An older server ignores an unknown field (`VERSIONING.md` wire rule 7) and would close the commands at the session's end. The existing field already does the job on every server since card#11817 |
| A time window on the kill signal | exit 137 within some seconds of the clear | [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command) |

## 4. What a person sees, in every sequence

| # | Sequence | Today | After |
|---|---|---|---|
| 1 | Two helpers mid-command; the context is cleared; both commands finish a minute later | both commands read *stopped* at the clear and stay so; the desk's action line drops them for that minute | both stay running and are recorded finished |
| 2 | The same, and one command fails in the ordinary way | *stopped*; the Stats page still counts one failure | *failed*; the Stats page counts the same one failure |
| 3 | The clear kills a helper's command and the kill is reported | *stopped by the clear* | *stopped*, as *interrupted*, a fraction of a second later |
| 4 | A helper finishes its work while its command is open, after a clear | the command was already *stopped by the clear* | *stopped* at the helper's stop |
| 5 | The terminal is closed after the clear with a helper's command open | already *stopped by the clear* | *stopped* with that session |
| 6 | A helper's command was refused by a guard ten minutes before the clear and never reported a finish | *stopped by the clear*, ten minutes after it really ended | the server has already timed it out at 15 minutes from its start, or does so then; the reporter keeps it until the helper stops |
| 7 | After the clear a helper asks for approval, with the command of row 6 still held | the sign comes down when the asked command is answered | the sign can stay up after the answer until that helper stops, or a person types an instruction into that terminal (`FLOOR.md` § 5.1's stated limit for a refused command) |
| 8 | The main conversation's own command is open at a clear | *stopped by the clear* | the same |
| 9 | A helper the reporter never tied to its launch is mid-command at a clear | *stopped by the clear*; its late finish refused | the same. 59 of 3,477 rows in the record |
| 10 | Two terminals cleared in the same seconds; a helper of one is mid-command | *stopped by the clear* | carried; it closes by its own finish or its helper's stop. Until then it is keyed to the old session, as its launch is |
| 11 | A seat on an older reporter | as today | as today, until `node fleet-reporter/install.js` is run on that machine |
| 12 | A helper holds the command of row 6 across a clear and then thinks, with no other command open, for more than a minute | the helper's laptop fades and it sits still after 60 seconds | the helper keeps its laptop and types until it stops |
| 13 | The command of row 6 was started five minutes before the clear | gone from the desk at the clear | counted as running at that desk for ten more minutes, and from its tenth minute it can be named as the desk's longest-running command; then the server times it out |
| 14 | After the clear the **main agent** asks for approval and is answered after 20 seconds, while a helper holds a carried command | the sign comes down at the answer | the sign stays up until that helper's command finishes (a command really running) or that helper stops (the command of row 6), or until a person types an instruction into that terminal |
| 15 | A helper is in the middle of launching a helper of its own at the clear | the new helper's launch is *stopped by the clear*; the new helper works on and is never drawn | the launch is carried; the new helper is drawn and leaves when it stops |

### 4.1 What a cleared terminal now shares with an uncleared one

Rows 6, 7 and 12 to 14 are one fact: a command a helper holds open stays open across a
clear. For a command that is really running that is the point of the card. For a command that will never
report a finish it brings to a cleared terminal three things that are already true, and already written
down, for a terminal nobody clears:

| # | What a person sees | Where it is stated today for an uncleared terminal | The review's figures |
|---|---|---|---|
| 1 | **A quiet helper drawn typing** (row 12). A helper is idle after 60 seconds with no command open; a held command is an open command | `EVENT-SCHEMA.md` § 6.15: a call the harness refuses after its start *sits open* and *while it is open the child cannot go `idle`, so an intern … keeps typing for that long*, named there as a residual and not designed around. `FLOOR.md` § 8, *Working and idle interns*, states the 60-second rule it follows from | 998 helpers had a never-finishing command swept by a clear. 403 of them later had quiet time of this kind: a median of 0.9 minutes per helper, the largest 4.9. On its scratch build the reporter at the base sent `idle` and the changed one did not until the helper stopped |
| 2 | **A dead command shown as running until 15 minutes after its start** (rows 6 and 13) | `FLOOR.md` § 4.1, the notice board's *longest running* row: *a command that is no dispatch is closed by the server 15 minutes after it was received*; `FLOOR.md` § 12, *Long-call threshold*, 10 minutes | at the clear these commands were a median of 4.5 minutes old, 75th percentile 11.7. One older than 15 minutes has already been timed out by the server and is not shown |
| 3 | **The sign held after the answer** (rows 7 and 14) | `FLOOR.md` § 5.1, *How long it stands, and where it is wrong*: the sign *stays up until every agent that could have been the one asking has finished what it had open or ended its turn, or until a person types an instruction into that terminal*, with the example of a command a guard blocked and the example of two helpers | two runs, each with the main agent's prompt answered after 20 seconds. Held by a helper's dead command, the sign stood 20 minutes, until that helper stopped. Held by a helper's live carried command, it stood 4 minutes, until that command finished. The reporter at the base resolved both at the answer. The store holds 8 requests in nine days, none raised in such a stretch |

How long a never-finishing command stays with its helper after a clear, the review's figures over the rows it
counted (1,652; this plan's count of the same rows is 1,650, [§ 13](#13-seen-and-left-alone)): a median of 7
minutes, 75th percentile 23, 95th 77, the longest 4.2 hours. On the server each is gone 15 minutes after its
start whatever the helper does; the helper's laptop and the sign follow the reporter, which holds the command
until the helper stops.

**None of the three contradicts a rule `FLOOR.md` states for an uncleared terminal:** each is that document's
or `EVENT-SCHEMA.md`'s own stated behaviour. **No remedy is designed here.** A remedy would be a rule for
commands that never report a finish, in every terminal, and that is the item
[§ 13](#13-seen-and-left-alone) reports and leaves. That a person typing takes the sign down in row 14 is
read from `FLOOR.md` § 5.1 and was not driven on the changed reporter; C13(c) drives it
([§ 8.2](#82-slice-1-the-reporters-tests)).

## 5. Slice 2, the server: recommended against

**The offer.** In `Projector::toolEnd()`, a late completion under another session with outcome `completed`
overrides the abort, sets `late_completed`, and is counted under a new name, `late_completion_cross_session`.
A late `failed` close under another session is refused as now.

**Why `completed` only.** A killed command does not report success: the reporter sends `completed` only for a
`PostToolUse` (`:3205`). The refusal's stated purpose is to stop a kill's report from turning a killed call's
outcome into `failed` (`EVENT-SCHEMA.md:7146`), and that stays whole. Since card#7684 the reporter already
labels the measured kill report `aborted` itself, which the late-completion test never matches (`:781-783`).

**Why not build it.** Its only effect is on seats whose reporter has not been updated, and only on a column no
page reads ([§ 2.5](#25-who-reads-the-wrong-record)). It does not give those seats the floor reading back; the
reporter update does both. It relaxes a ratified refusal for that. The update is one command per machine.

**If the product owner wants it** ([§ 11](#11-questions-that-are-the-product-owners)), it is one small pull
request, independent of slice 1, and it is what a correction of old rows would need
([§ 6](#6-the-records-already-written-wrong)).

## 6. The records already written wrong

**Recommendation: leave them.** They are rows of the call ledger whose outcome reads `aborted` /
`session_cleared` where `completed` or `failed` is true: 1,799 in the nine days read
([§ 2.4](#24-what-the-record-shows)), and more each day until each seat's reporter is updated.

- **Nobody is shown them today.** No page, API object or Stats figure reads a closed command's outcome
  ([§ 2.5](#25-who-reads-the-wrong-record)). The Stats page's figures were never affected. One rule that is
  designed and not built will read how and when these rows were closed; what it then does with them is
  [§ 6.1](#61-what-card16149s-rule-reads-in-these-rows), and it does not change the recommendation.
- **They leave by themselves.** Call rows are deleted 14 days after they close (`app/Sweep/Purge.php:49`,
  `:96`, `:131`).
- **Both ways of correcting them cost more than they buy.** The existing tool is a rebuild of a seat from its
  event log (`mezzanine:rebuild`, `app/Console/Commands/RebuildCommand.php`), which would need slice 2's rule to
  land first, resets the seat's whole projection while it replays up to 14 days of events, and reaches only
  the `completed` ones. A one-off updater would be a second copy of a fold rule, which
  `FLEET-STATE.md` § 6.6 exists to prevent.

The count is re-printed by [Appendix A](#appendix-a--the-measurements), query 2.

### 6.1 What card#16149's rule reads in these rows

Card#16149 keeps a helper on the floor beside a desk that waits for a person. It is designed and not built.
Its plan is `docs/design/plan-16149-keep-showing-wait.md`, on `dev` since `52ef5caa`; it was read for this
revision at commit `567f279d` of its branch, and the file on `dev` is the same
(`git diff 567f279d 52ef5caa -- docs/design/plan-16149-keep-showing-wait.md` prints nothing). **Everything below is read from that plan's text. It
has no code yet, and nothing here was run.**

**Its rule, as far as it touches this card.** A helper is kept through a wait only on a sign of life since
the desk's last wait ended. Part 3 of that sign (that plan's § 3.7) is a command the helper started after
that wait began *which the seat had not closed when the wait ended*. Its second read decides that from the
command's row: `closed_at` is null, or `close_source` is one the server writes by itself (`server_orphan`,
`server_offline`, `server_session_close`), or `closed_at` is later than the wait's end.

**That plan states as fact that a clear closes a carried helper's running command at that instant**, so that
the command does not count and the helper is not kept. That is the reap this card removes. The sentences are
in its *Summary for the operator* (*What the addition leaves out*); § 1 (the paragraph on where the server
reads the rule more narrowly); § 3.1 (the table's row *the one waiting*); § 3.7 (*What part 3 does not
reach*, and the last item of the list of helpers the rule does not keep); § 5, row 6; § 11 (the `FLOOR.md`
§ 5.1 row, which cites row 6); § 12 (the row *A helper whose command spans the end of a wait is let go while
it waits*); § 15 (the item beginning *That a `/clear` which ends a wait closes*); and § 16 (the row on the
list of helpers not kept). `grep -n "clear" docs/design/plan-16149-keep-showing-wait.md` prints them with the
passages that stay true; each hit is read.

**What its rule does with a command carried across a clear**, on a seat at this card's reporter version,
where the clear ended a wait:

| The helper's command at the clear | Its row | Card#16149's rule |
|---|---|---|
| really running, started during the wait the clear ended | open at the wait's end; closed later by its real finish | **counts.** The helper is kept through the next wait at that desk. That plan says it is not kept. This is the helper its part 3 exists for: its command was at work when the wait ended |
| really running, started before that wait began | the same | does not count, with or without this card: the read takes only commands started after the wait began |
| never reports a finish, started during that wait | never closed by the seat; closed `server_orphan` 15 minutes after its start, which is on that read's list | **counts.** The helper, alive or dead, is kept through the next wait at that desk and an hour more. This is the cost that plan already states for part 3 (a helper that died in the middle of a command it started while its desk was waiting); a clear no longer exempts it |
| any, and the helper then stops | closed at the stop, with the launch | nothing is left to keep |

**What its rule does with a row already written wrong**, and with every row a seat on an older reporter goes
on writing. The row was closed by the seat at the instant of the clear, with a wire `close_source`. It does
not count. That is exactly what that plan says a clear does, so:

- **A wrong row never keeps a helper that should go.** It can only withhold a sign of life.
- **It can let go a helper that the true row would keep:** a carried helper whose command was running when a
  clear ended a wait, which starts no further command, and whose desk is waiting again when its hour is up.
  That helper leaves beside a waiting desk and is back at its next command (card#16148).
- **How long one wrong row can decide that: ordinarily one hour, not the 14 days the row lives.** The rule
  reads a command only against the desk's *last* wait, and a command started before a later wait began is
  not read at all. A helper that is not kept leaves at the ceiling the end of the wait set, an hour after
  the clear; a helper that has started a command since has a sign of life of its own. The exception is that
  plan's second pull request, which puts helpers back when a seat that lost contact returns still waiting:
  if the seat lost contact inside that hour with a new wait open, the wrong row is read at the return,
  however much later that is, up to the row's 14 days.
- **How often.** The route needs a wait ended by a clear and a second wait at that desk inside the hour. The
  review's reading of the store: 8 requests in nine days, none raised in the session after a clear while a
  helper with a swept never-finishing command was out. That plan itself marks as unverified that a command already running
  raises a prompt at all.

So after a seat's reporter is updated, wrong rows can decide for an hour after that seat's last clear on the
old reporter, with the one exception above. A seat that is never updated behaves as that plan describes
today, at every clear.

**Which plan corrects which.** This card does: slice 1 corrects the sentences listed above in card#16149's
plan, in the same pull request as the reporter change. Each is rewritten to say that the reporter closes the
command at a clear **only on a seat whose reporter is older than this card's version**, and that from this
version the command is carried and counts; § 5 row 6 becomes two rows, one for each. If card#16149's build
has merged by then, slice 1 also corrects every passage that build wrote from those sentences, found by the
same search over the documents that plan's § 11 lists, and changes with the rule any test of that build
that asserts row 6. If it has not, card#16149's builder starts from the corrected plan. Neither card's code depends on
the other's: this card changes the reporter, that one the server.

## 7. The reporter's cost

The operator's rule is that the reporter is never a compute burden, and that this outranks timely reporting.

**Expected, from the code. The author timed nothing; the review measured the clear's bytes and one timing on
its scratch build, quoted below as the review's.**

| Path | Change |
|---|---|
| every hook but `SessionEnd(clear)` and a `PostToolUseFailure` | none: no new read, write or byte |
| `PostToolUseFailure` | one boolean read on the matched entry, and one match at the start of the error text before the match that runs today |
| `SessionEnd(clear)` | one more pass over the open calls (at most 64) to collect the bound helpers' ids. For each carried command: one `carry` journal line where there was one `tombstone` journal line and one `tool.end` spool line, and 29 bytes more in `session.end`. The `tool.end` line is 435 bytes on `plan-16167-late-close.md` § 7's reading, so the clear writes **less** to the spool, by about that much per carried command. **It writes more to the index journal:** the `carry` line is longer than the `tombstone` line it replaces. The review's reading, bytes the clear appends at the base and on the scratch build: with 1 command carried, spool 850 and 410, journal 484 and 537; with 8, spool 4,141 and 614, journal 1,107 and 1,531. That is about 440 bytes of spool less and 53 bytes of journal more for each carried command |
| the carried command's own finish | an ordinary close (436 bytes of spool, 138 of journal, same plan) where there was a tombstone-matched close (about the same spool, no journal line) |
| the index every hook folds | holds a carried command until it ends where a tombstone held it for 15 minutes. It also holds the never-finishing commands of [§ 2.4](#24-what-the-record-shows) until their helper stops, where a clear used to drop them: the record's rate is 1,627 over 1,181 clears with a helper, about 1.4 a clear. The index is capped at 64 entries either way |

**What the builder measures,** with the method of `plan-16167-late-close.md` Appendix A.3 (two private homes,
the base and the built copy alternated over at least 30 rounds, wall time around the whole hook process, byte
growth of the spool and of the index journal, the load average printed):

1. an ordinary `PostToolUse` close;
2. `SessionEnd(clear)` with one bound helper and one open command of it, and again with eight;
3. an ordinary close with 40 carried commands held in the index, against the same close with none.

**The design is wrong if** any of these fails. The pull request states the measured figures.

| What | Limit | Where the number comes from |
|---|---|---|
| the median of 1, and of 3, against its base | at most 5 ms above | the spread of one copy against itself on that host (`plan-16167-late-close.md`). The review's reading of 3 over 25 alternating rounds: 155.3 ms with 40 commands held against 154.3 ms with none |
| an ordinary close, bytes appended to the spool and to the journal | the same number as the base, each | the change adds nothing to that path |
| the median of 2, the clear itself, with one command and with eight, against its base | at most 5 ms above | the same spread. **Nobody has timed the clear:** the review read its bytes only. It writes fewer bytes in all, so a slower clear would be the new pass over the open calls, and that is the finding to bring back |
| 2's spool bytes | fewer than the base at the same number of commands, and at most 500 with one command and 750 with eight | the review's 410 and 614, each with a margin of about a fifth for a longer session id or call id than the scratch build's |
| 2's journal bytes | at most 70 more than the base for each carried command: 70 with one, 560 with eight | the review's 53 more per command (537 against 484; 1,531 against 1,107), with a margin of about a third |

The journal's growth is bounded with the index: a clear carries at most the 64 open calls, so at most about
4.5 kB more than the base at the limit above, written once per clear.

**In service,** the check is the heartbeat's `open_call_index_overflow`: a seat on which it starts to rise
after the update is holding more never-finishing commands than the cap, and that is the finding to bring back.

## 8. The build

| Slice | What | Depends on | Can be refused |
|---|---|---|---|
| **1** | the reporter change of [§ 3](#3-the-change), its tests, the documents of [§ 9](#9-the-documents-the-change-makes-wrong), `REPORTER_VERSION` and `CURRENT_REPORTER_VERSION` to the next free patch version (read both at build time; `0.11.13` is taken), a `fleet-reporter/UPDATES.md` row with touch `artifact`, one server test file, the correction of card#16149's plan ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)), the changelog note. Title ends `(closes card#16177)` | card#16167's change on `dev` | no: it is the card |
| **2** | the server change of [§ 5](#5-slice-2-the-server-recommended-against), its tests, `EVENT-SCHEMA.md` § 8.6, § 12.5 and § 12.7 and `FLEET-STATE.md` § 7's counter rows. Title ends `(card#16177) [no-close]` | nothing | **yes, and the recommendation is to refuse it** |
| **3** | correcting old rows: no code; a rebuild per seat, run by the seat that operates the server | slice 2 | **yes, and the recommendation is to refuse it** |

Slice 1 is one pull request because the documents state the rule the code implements.

### 8.1 Slice 1: the reporter's code

| Where | What |
|---|---|
| `reapSessionBoundary()` (`:2712-2736`) | the predicate of [§ 3.1](#31-the-rule-stated-once); the two counts of [§ 3.5](#35-the-counters); its comment (`:2700-2711`) says the rule, and no longer says that every unbound launch is reaped |
| the `carry` record's apply (`:1928-1935`) | sets `crossed_clear` |
| `pairClear()` (`:2845`, `:2850`) | counts launches only |
| `failureOutcome()` (`:3131-3152`) | the second leg and its counter ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)); its comment says so |
| `EXIT_137_RE` (`:2218`) and its use (`:3136`) | the anchor of [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command): the leading `Exit code <N>` where the text has one, today's match where it has none; its comment (`:2212-2217`) says which does the work now |
| `emitSessionEnd()` (`:2738-2752`), the tombstone's comment (`:2009-2011`) | comments only: the first no longer names launches alone |

No other function changes. `reap()`, `reapOne()`, `matchClose()`, `onSubagentStop()` and the `pair` record's
apply are used as they are.

### 8.2 Slice 1: the reporter's tests

A new section of `fleet-reporter/fleet-reporter.selftest.py` beside § 22 (the carry of card#11817), and a new
acceptance entry in `EVENT-SCHEMA.md` § 13 at the next free number
(`grep -n "^### AT-" docs/design/EVENT-SCHEMA.md | tail -1`). Each case drives real hooks on a pinned clock,
as § 22 does. `D` is a helper's launch bound to agent `X`; `A` is a command opened under `X`.

| # | Case | Asserts | Red on |
|---|---|---|---|
| C1 | **The card.** `D`, `A`, `SessionEnd(clear)`, `SessionStart(clear)`, then `A`'s `PostToolUse` under the new session | no `tool.end` for `A` at the clear; `session.end` has `aborted_calls: 0` and names `D` and `A`; `A` closes once, `completed`, `match: harness_ref`, under the new session; `tombstone_late_close` is 0; `command_carried_across_clear` is 1, `dispatch_carried_across_clear` is 1 and `dispatch_rekeyed_to_new_session` is 1 | P1; P8 and P9 for the two launch counters |
| C2 | C1 with the two clear signals in the other order | the same set of events | P1 |
| C3 | **A kill.** C1 with `A`'s close a `PostToolUseFailure`, exit 137, `is_interrupt: false`: (a) between the two clear signals, (b) after both, (c) after both and a one-pass flusher | `aborted` / `interrupted` each time; `kill_close_after_carry` is 1 in each of (a), (b) and (c) | P2: the outcome in (b) and (c), the count in (a), where the session boundary alone still gives the outcome |
| C4 | **What the kill signal must not take.** (a) a carried `A` fails with `Exit code 1`; (b) a helper's command that crossed no clear fails with exit 137; (c) a carried `A` fails a minute after the clear with `Exit code 1`, a new line, and output that names `a.test.js:137`, `is_interrupt: false`; (d) the control for the fallback: a carried `A` fails with an error text that holds a standalone `137` and does not begin with `Exit code` | (a) `failed`; (b) `failed` and `kill_close_same_session`, as today; (c) `failed`, `kill_close_after_carry` and `kill_close_same_session` both 0; (d) `aborted` / `interrupted`, as the base reads it | P3 for (a) and (b); P10 for (c); P11 for (d) |
| C5 | The helper stops with `A` open, after the clear | `A` is `aborted` / `turn_boundary`, then `D` closes `completed` | P4, by the session the events carry |
| C6 | The new session ends for another reason with `A` open | `A` is `aborted` / `session_ended` and counted in that `session.end` | P4 |
| C7 | **What a clear must still reap.** (a) a command of the main conversation; (b) a command of a helper whose launch is unbound; (c) a helper's command when the session ends for another reason; (d) the main conversation's own launch, not yet bound | each `aborted`, with `session_cleared` in (a), (b) and (d) and `session_ended` in (c); (d) also sends `subagent.stop`, `aborted` / `session_cleared` | P5 for (a), (b) and (d); P6 for (c) |
| C8 | Two terminals cleared together, so nothing pairs; `X` then starts `B` under the new session; that session is cleared | `A` stays open and closes by its own reference; `B` is carried at the second clear | P7 for `B` |
| C9 | A helper's own helper mid-command at the clear | both launches and the inner command are carried | P1 |
| C10 | `plan-16167-late-close.md`'s `seq9`, approval at 20 and at 70 minutes | `A`'s close is `harness_ref` both times; no synthesized pair; `close_ref_unheld` is 0 | P1 |
| C11 | **A launch in progress.** `X` has opened the launch `E` of a helper `Y` and `E` is not yet bound at the clear; then `Y`'s `SubagentStart` under the new session, a command of `Y`, `Y`'s stop, `X`'s stop | `E` is named in `carried_call_ids`; no `tool.end` and no `subagent.stop` for `E` at the clear; `E` is bound to `Y`; `Y`'s command is opened under `E`; `E` closes `completed` at `Y`'s stop; `dispatch_carried_across_clear` is 2 and `command_carried_across_clear` is 0 | P1 |
| C12 | **The idle rule, as accepted** ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one) item 1). `X` opens a command that never closes, opens and closes another, the clear, then a flusher pass 120 seconds later with nothing open but the first | no `subagent.activity` `idle` for `D` while the carried command is open; the command closes `aborted` / `turn_boundary` at `X`'s stop. The control in the same case: with no command held, the same pass sends `idle` | P1: the base sends `idle` at that pass |
| C13 | **The sign, as accepted** (item 3). After the clear the main conversation opens a command, a permission notice follows, and the command is answered 20 seconds later, while `X` holds (a) a command that closes four minutes later, (b) a command that never closes, (c) as (b), and a `UserPromptSubmit` arrives in the new session a minute after the answer | no `attention.resolved` at the answer; it is sent (a) at the carried command's close, (b) at `X`'s stop, (c) at the `UserPromptSubmit` | P1 for (a) and (b): the base resolves at the answer. P12 for (c) |

C12 and C13 assert what [§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one) accepts. They
are there so that the three consequences are seen on the built reporter and a later change to either rule
shows up as a red, and not to defend the consequences. The review drove the sequences of C11, of C12
without its control, and of C13's legs (a) and (b), on the base and on its scratch build, and the base's
results are the reds named for them. It drove C4(c)'s sequence too, on a scratch build that had no anchor:
both builds recorded `aborted` / `interrupted`, which is P10's red, and nobody has seen that case pass.
C4(d), C12's control and C13(c) were driven by nobody.

| Plant | The defect |
|---|---|
| P1 | the new arm of `carried(e)` removed: today's rule. Before writing the fix the builder runs C1 against the reporter at the base, passed as `reporter=` the way AT-33's R7 passes an older build, and records the red |
| P2 | `failureOutcome()` not reading `crossed_clear` |
| P3 | the exit-137 leg firing without a boundary or a mark |
| P4 | the `pair` record's apply re-keying launches only |
| P5 | `carried(e)` true for every call of the cleared session |
| P6 | the new arm not conditioned on `session_cleared` |
| P7 | the bound helpers collected from the cleared session's launches only |
| P8 | `dispatch_carried_across_clear` counting every carried call: C1 reads 2 |
| P9 | `dispatch_rekeyed_to_new_session` counting every re-keyed call: C1 reads 2. C1's other assertions do not catch this one |
| P10 | the leading `Exit code <N>` not read, so that today's match stands alone |
| P11 | the fallback removed, so that only a leading `Exit code 137` is exit 137 |
| P12 | `onUserPromptSubmit()` not resolving the request on a person's prompt (`:2967`) |

**Existing expectations that state the old rule and change with it** (a rule changing, not a check loosened;
the builder sees each fail on the built reporter before editing it, and lists them in the pull request):
the § 8.7 worked-trace check (`fleet-reporter.selftest.py:4178-4181`, *B is reaped, A is carried*), the cases
of § 22 that open a command inside the carried helper, and the kill-versus-complete rig under
`tools/at1-kill-vs-complete/`. **Not established which other cases lean on the reap:** the whole reporter
suite was not run for this plan; the builder runs it once against the built reporter.

### 8.3 Slice 1: the server's test

One new feature test under `server/tests/Feature/Fold/`, events written by hand and posted through the ingest
as the fold's tests do. No server code changes, so its job is to pin what the new wire relies on.

| # | Asserts | Red on |
|---|---|---|
| S1 | C1's wire: after the `session.end`, `A`'s row is open, the seat's open-call count is unchanged and its action is still `A`; `A`'s `tool.end` under the new session closes it `completed` with `late_completed` false; `late_close_cross_session` and `late_completion` do not move | a fold that keeps only launches from `carried_call_ids` (planted as an `is_dispatch` condition in `sessionEnd()`) |
| S2 | C3's wire: the row closes `aborted` / `interrupted` | the same plant |
| S3 | the control, the wire a seat behind this version sends for C1: the row stays `aborted` / `session_cleared` and `late_close_cross_session` is 1. It pins [§ 3.4](#34-the-wire-and-the-two-mixed-pairs)'s middle row | S1's events |

`At2ClearTraceMintsNoIdleTest` keeps its trace: it is now the wire of an older reporter.

### 8.4 Slice 2: the tests, if it is built

| # | Asserts | Red on |
|---|---|---|
| T1 | a `completed`, `tombstone_ref` close under another session overrides `aborted`, sets `late_completed`, counts `late_completion_cross_session`, and leaves `late_completion` and `late_close_cross_session` alone | today's code |
| T2 | the same close with outcome `failed` is refused and counted `late_close_cross_session`; AT-1's *killed call's disposition* still holds | the override applied to every outcome |
| T3 | a rebuild of the seat reaches the same rows | a rule that reads state outside the log |

### 8.5 Run before each pull request

The new section and the changed cases with their reds; the server tests on a private database, never the
shared one; `python3 bin/reporter-version-guard.py`; `python3 tools/design/verify-event-schema.py`,
`verify-fleet-state.py` and `verify-floor.py`; `python3 bin/changelog-fragments.py check`; and
[§ 7](#7-the-reporters-cost)'s reading. CI runs the whole suites.

## 9. The documents the change makes wrong

Line numbers are at `8b5c258f`; the builder finds each passage by its words.

| Document | Where | What it says | What it must say |
|---|---|---|---|
| `EVENT-SCHEMA.md` § 6.0 | the row *A tool call killed by a `/clear` fires `PostToolUseFailure`* (`:2347`), **the row the card names** | measured at `2.1.245`, 2 of 2 runs; reads as what a clear always does to a helper's command | the measurement stands as dated. Added: on the builds this fleet ran from 2026-12-22 a helper's command almost always survives the clear and finishes under the new session ([§ 2.4](#24-what-the-record-shows)'s figures and queries); the kill is the rare case, and which harness version changed it is not established |
| `EVENT-SCHEMA.md` § 6.0 | the row above it (`:2337`): *The in-flight tool call inside it **is** killed* | the same claim, in passing | *can be* killed, pointing at the corrected row |
| `EVENT-SCHEMA.md` § 6.2 | `carried_call_ids` (`:2691`); the section's prose (`:2660`) | *the open dispatch calls of this session* | the open calls a clear carried: bound launches and the open commands of their helpers; why no version moves ([§ 3.4](#34-the-wire-and-the-two-mixed-pairs)) |
| `EVENT-SCHEMA.md` § 6.6 | the kill signature | the second leg is exit 137 and a session boundary | exit 137 and a session boundary **or** a call carried across a clear; what reads as exit 137 (the leading `Exit code <N>` where the text has one); the residuals of [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command) |
| `EVENT-SCHEMA.md` § 6.6 | the outcome table's reap row (`:3090`): *`session_cleared` on a dispatch names an **unbound** one* | every bound launch is carried and every unbound one reaped | `session_cleared` on a dispatch names an unbound launch made by the main conversation or by a helper that was not carried; an unbound launch made by a carried helper is carried ([§ 3.1](#31-the-rule-stated-once)) |
| `EVENT-SCHEMA.md` § 6.15 | the residual paragraph: a call the harness refuses after its start *sits open until its turn reap … while it is open the child cannot go `idle`* (from `:4266`) | names the turn reap as the bound; today a clear ends the case sooner | a clear no longer ends that case: the helper is carried with the call and keeps typing until it stops, with the review's figures ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)). The rule and the 60 seconds are unchanged |
| `EVENT-SCHEMA.md` § 8.2 | the index journal's `carry` record row (`:5039`): *a bound dispatch a `/clear` left open* | only bound launches are journaled `carry` | every call a clear carried; its apply also sets `crossed_clear`, which the `pair` record's apply leaves ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)) |
| `EVENT-SCHEMA.md` § 8.3 | the reap table's clear row and the amendment of card#11817 (`:5281-5299`): *while its in-flight tool call is killed* | a clear reaps a carried helper's commands; *an unbound dispatch at the clear is reaped as before — the only `/clear` path that still produces `subagent.stop(aborted, session_cleared)`* (`:5295`) | a dated amendment for this card: the rule of [§ 3.1](#31-the-rule-stated-once), what then closes a carried command ([§ 3.2](#32-what-then-happens-to-a-carried-command)), the never-finishing commands a clear no longer sweeps, and the unbound launch of a carried helper, which is carried, so that the reaped unbound launches are the main conversation's and an uncarried helper's |
| `EVENT-SCHEMA.md` § 8.6 | the row for `carried_call_ids` (`:5729`) | they close *at the 60-minute dispatch ceiling* | a carried command keeps its 15-minute ceiling |
| `EVENT-SCHEMA.md` § 8.7 | the worked flow of a clear during a helper's command (from `:5767`) | `B` reaped, `A` carried | both carried; `B`'s one close is its own |
| `EVENT-SCHEMA.md` § 9.3 | `tombstone_late_close` (`:5969`); the counter table | *the reap was too eager* | which reaps still produce it; rows for `command_carried_across_clear` and `kill_close_after_carry` |
| `EVENT-SCHEMA.md` § 12.5, § 12.7 | *Cross-session late close* (`:7146`); `late_close_cross_session` (`:7201`): *the kill's own volume … expected to track `/clear`s* | every cross-session late close is a kill | from a seat behind this version it is almost always a command that ran on; from this version it is a late close for a command that was not carried. The refusal itself is unchanged by slice 1 |
| `EVENT-SCHEMA.md` § 13 | AT-1's cases (`:7275-7305`) | one `tool.end` `aborted` / `session_cleared` for `B` | the case for this version; the earlier one kept as the older reporter's; the new acceptance entry |
| `EVENT-SCHEMA.md` § 15, § 16 | the decisions and the build rows | — | a decision row and a build row; numbers read from the tree at build time |
| `FLEET-STATE.md` | § 4.6.1 (`:904`, `:983`); the counters `late_close_cross_session` (`:4122`) and `session_close_carried` (`:4184`); the worked clear trace (`:6695-6706`) and its acceptance text (`:6790`, `:6823-6838`) | carried calls are launches; `B` is aborted at the clear | carried calls include a helper's commands; the trace as an updated reporter sends it, the old one kept as the older reporter's |
| `FLOOR.md` § 5.1 | the pennant's limits (the paragraph card#16167 last amended) | lists the seats on which a sign can outlast its answer | after a clear a sign can wait on a command a carried helper holds, one really running or a refused one the clear no longer removes, and that holds for the main agent's own answered prompt as for a helper's; with the review's two runs ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)). No decision row: nothing the floor draws from changes |
| `fleet-reporter/README.md` | the amendments table (`:187`) | the card#11817 row | a row for this card |
| `fleet-reporter/UPDATES.md` | the ledger | — | *Fixed: a helper's command that is running when its terminal's context is cleared stays on the floor and is recorded as it really ended, where it was recorded as stopped.* |
| `plan-16167-late-close.md` | § 2.4 row a, § 6 sequence 9, § 13's first item | a clear reaps a helper's running command | a dated note that card#16177 ends that route from its reporter version. The plan is a record; its text is not rewritten |
| `plan-16149-keep-showing-wait.md` | the sentences [§ 6.1](#61-what-card16149s-rule-reads-in-these-rows) lists by section | a clear closes a carried helper's running command at that instant, so it is no sign of life | corrected in place, because that plan is not built yet and its builder works from it: the reporter does so only on a seat older than this card's version; from this version the command is carried and counts. § 5 row 6 becomes two rows. Where that card's build has merged first, the passages it wrote from those sentences too |
| `plan-15513-light-hook.md` | the trial's late-close clause (`:479-480`, `:590`, `:758`) | late closes are *counted, self-healing* | a dated note: across a clear they were not self-healing before this version (card#15513's own comment already corrects the trial reading) |
| `docs/changelog.d/16177.md` | — | this plan's note | replaced by the build's note |

`FLOOR.md` states nowhere that a helper's command stops at a clear:
`grep -n "/clear" docs/design/FLOOR.md` prints identity rows, the *killed by a /clear* wording of a turn, and
test names. The builder re-runs it. `FLOOR.md` § 4.1's notice-board row and § 8's *Working and idle interns*
stay true as written: the 15 minutes and the 60 seconds do not change, only which commands reach them.

**This list was short once.** The review found passages it lacked: the `carry` record's row, § 6.6's reap
row and § 6.15's residual paragraph, all now above. It was first made by reading the sections the change
touches, not by a search. The builder runs

```
grep -n 'carried\|`carry`\|session_cleared\|[Uu]nbound dispatch\|\*\*unbound\*\*' \
  docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md fleet-reporter/README.md
grep -n 'sits open\|turn reap' docs/design/EVENT-SCHEMA.md
```

and reads each hit before the pull request; a hit not listed above either stays true or joins the list. The
first search is the net for what the documents say about the carry and the reap, the subject the review found
gaps in; run on `EVENT-SCHEMA.md` at `dev` it prints the `carry` record's row and § 6.6's reap row. The second is
for § 6.15's paragraph, which the first does not reach. Neither reaches the passages about the kill and the
late close (§ 6.0, § 12.5, § 12.7, § 13); those are listed from the sections named and were not searched for.

## 10. What could falsify this, and what is deliberately not defended

| Hazard | What would show it | Stance |
|---|---|---|
| A harness build on which a clear kills helpers' commands **without** a report | rows `aborted` / `orphan_timeout` or `turn_boundary` for commands open at a clear rising toward the number carried; today's ceiling is 1.7 in 100 | bounded by [§ 3.2](#32-what-then-happens-to-a-carried-command): at most 15 minutes of a command shown running that is not. Today's error is the mirror image at 98 in 100 |
| A kill report that is neither `is_interrupt` nor exit 137 (a tool other than a shell command) | a carried command closing `failed` within a second of a clear | not defended: no such report has been captured. It is recorded `failed`, which the Stats page counts as a failure |
| Never-finishing commands filling the index | `open_call_index_overflow` rising after the update | [§ 7](#7-the-reporters-cost)'s in-service check. The cause is a start with no finish, which is not this card's ([§ 13](#13-seen-and-left-alone)) |
| The cost bars of [§ 7](#7-the-reporters-cost) for an ordinary close | the builder's reading | the design is wrong if they are exceeded |
| A consumer of `carried_call_ids` that assumes launches | the grep of [§ 3.4](#34-the-wire-and-the-two-mixed-pairs), re-run at build time; test S1 | one consumer today, and it does not |
| A killed-for-another-reason command read as interrupted | `kill_close_after_carry` well above the old kill volume | stated residual ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)) |
| The harness stops beginning a failure's text with `Exit code <N>` | `kill_close_after_carry` rising with ordinary test failures of carried commands; C4(c) is the shape | the fallback: such a text is read by today's broad match, so the cost is today's behaviour for a carried command's whole life and not a missed kill. Stated residual ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)) |
| The three accepted consequences are worse in service than the review's figures | helpers reading `working` for long stretches with no command but a never-finishing one; signs resolved long after the last answer on a seat that clears often | accepted with slice 1 ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one), [§ 11](#11-questions-that-are-the-product-owners)). The remedy is the never-finishing command's, not this card's |
| Card#16149 is built from its plan as written | a helper kept through a second wait where its plan's § 5 row 6 says it leaves | slice 1 corrects that plan's text ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)); the two builds do not depend on each other |
| The clear itself costs more | [§ 7](#7-the-reporters-cost)'s limits on its time, its spool bytes and its journal bytes | the design is wrong if they are exceeded |
| Two faults at once: a clear whose signals never pair **and** a helper that never stops | — | not defended. The command is keyed to the old session and ends at a machine restart; the server has long since timed it out |

## 11. Questions that are the product owner's

### Question A: the records already written wrong

**Context.** About 1,800 commands in the last nine days are recorded as stopped by a clear although they
finished. No page or chart shows a finished command's outcome today, and these rows are deleted 14 days after
they were written. One rule that is designed and not yet built (card#16149, which keeps a helper beside a
desk that waits for a person) will read these rows. A wrong row can make that rule let a live helper go from
beside a waiting desk; the helper is back at its next command. One wrong row can do that for about an hour
after the clear that wrote it, and it needs the desk to be waiting again when that hour is up. It can do it
later only on a seat that lost contact inside that hour and came back still waiting
([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)).

- **Leave them (recommended).** Example: a helper's test run of 2026-12-28 that passed keeps reading *stopped*
  in the store until it is deleted around 2027-01-11. Nothing on the floor or the Stats page differs today.
- **Correct them.** Example: the same row reads *finished* after the server is taught to accept such finishes
  (slice 2) and each seat is rebuilt from its event log. During its rebuild a seat's desk is reset and replays
  up to 14 days of events; rows whose command *failed* stay *stopped*.

**Recommendation: leave them.** Nobody is shown the wrong value, it expires by itself, and the correction
needs a server rule this plan advises against plus a rebuild of every seat. Card#16149 does not change that:
a wrong row matters to its rule for about an hour, which is over before a correction could be run, it can
only let a helper go that comes back at its next command, and the correction would not reach rows whose
command failed. Updating a seat's reporter is what stops new wrong
rows.

### Question B: seats that have not updated their reporter

**Context.** The fix is in the reporter. A seat gets it when `node fleet-reporter/install.js` is run on its
machine. Until then that seat keeps recording such commands as stopped. The server could also be taught to
accept the late finish from those seats, which changes a rule this project ratified (card#7337).

- **Update the reporters; the server keeps its rule (recommended).** Example: a seat updated on Monday records
  its commands correctly from Monday; a seat nobody updates keeps today's behaviour, and the server knows it
  as on an older reporter.
- **Also change the server (slice 2).** Example: a seat nobody updates has a helper's passing test run
  recorded as *finished* about a minute after the clear, though its desk still drops the command for that
  minute; a failing run is still recorded *stopped*.

**Recommendation: update the reporters.** The server change corrects only a value no page reads, does not
restore what the floor shows, and loosens a refusal that still guards the rare real kill.

### Accepted with slice 1 (a statement, not a question)

Building slice 1 accepts three things on the floor. Each is already true of a terminal nobody clears, and is
written down for it in `EVENT-SCHEMA.md` § 6.15 and `FLOOR.md` § 4.1 and § 5.1; today a clear hides them, and
after the change it does not. Each comes from a command a helper still holds open, most often one that never
reports a finish. The figures are the design review's
([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)).

1. **A quiet helper is drawn typing.** A helper that holds such a command keeps its laptop until it stops,
   where today it is shown idle after 60 quiet seconds. Of 998 helpers that had such a command swept by
   a clear, 403 were later quiet in this way, for a median of 0.9 minutes each, the largest 4.9.
2. **A dead command is shown as running until 15 minutes after it started,** and can be named as the desk's
   longest-running command from its tenth minute. At the clear these were a median of 4.5 minutes old.
3. **The *needs a person* sign can stay up after the main agent's own prompt is answered,** held by a
   helper's carried command. In the review's two runs it stood 20 minutes (a dead command, until that helper
   stopped) and 4 minutes (a command really running, until it finished) after an answer given at 20 seconds.
   It comes down when that command finishes, when that helper stops, or when a person types an instruction
   into that terminal. The store holds 8 requests in nine days, none raised in such a stretch.

No remedy is designed in this plan, and none of the three is a question put to you here.

## 12. Conditions that cross a boundary

| Condition | Declared by | Checked by | What neither end can verify locally |
|---|---|---|---|
| An id in `session.end.carried_call_ids` is left open by the server whatever kind of call it is | the server (`Projector::sessionEnd()`, `EVENT-SCHEMA.md` § 8.6) | test S1; the reporter cannot see the server's version | that every deployed server is at or after card#11817. This repository's sandbox is; another deployment is its installer's to check |
| A carried command's close arrives under the new session and closes an open row | the reporter (C1) | the server's ordinary close path, test S1 | that the harness sends the helper's later hooks under the new session on every build. Measured at `2.1.296` (`EVENT-SCHEMA.md:2337`) and consistent with all 1,799 late finishes arriving under another session |
| The server times out an ordinary command 15 minutes after its start | the server (`ORPHAN_ORDINARY_MS`) | the sweep's own tests | the reporter does not know the value; it relies only on there being one |
| A real clear kill reports exit 137 or `is_interrupt` | the harness | nothing here: one event in nine days, and its payload is not kept | whether today's builds still send it in that shape |
| The reporter on a seat is this version | the seat (`reporter_version` on the heartbeat) | the server (`CURRENT_REPORTER_VERSION`) | — |
| A command a carried helper is running stays open on the server across the clear, and is closed by the seat only when it ends | the reporter, from this version ([§ 3.1](#31-the-rule-stated-once)) | card#16149's rule, once built, which reads the command's `closed_at` and `close_source` as a sign of life ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)) | the server cannot tell from a row which reporter version wrote it, so a row closed at a clear by an older reporter reads to that rule as a command that had ended. That plan has no code yet: its side of this is read from its text |
| A failure's `error` begins with `Exit code <N>` | the harness | nothing here. The fallback of [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command) makes a text of another shape cost today's behaviour | whether today's builds send it in that shape: two payloads measured, one of them at `2.1.245`; that output follows the report is the review's inference from transcripts |

## 13. Seen and left alone

Reported to the card's owner with this plan; none is fixed here.

- **A helper's `Bash` start with no finish, ever:** 1,650 of the rows read at this plan's reading
  ([§ 2.4](#24-what-the-record-shows)); the review's count of the same rows is 1,652. The documents name one
  cause, a call refused before it runs. Whether that is all of them, or most, was not checked. Each sits open
  in the reporter until its helper stops, and for that long it keeps its helper drawn as working and can
  hold a *needs a person* sign. With this plan a clear no longer cuts that short
  ([§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one)), so the remedy for all three
  accepted consequences is a rule for these commands, in every terminal. It is not designed here.
- **An ordinary failure whose output names 137, closing across a session boundary, is recorded as a kill by
  the reporter at the base** ([§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command); the review's
  run). The anchor of slice 1 ends it for every call, carried or not.
- **Card#16149's plan states the reap this card removes** as a fact its rule rests on
  ([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)). Slice 1 corrects it.
- **A helper that disappears with no stop while a command is open.** The next `Stop` of its session reaps the
  launch (`turnReapScope()`, `:2619-2628`) and leaves the helper's commands, which are in another scope
  (`:2986`), to the session's end or the server's 15 minutes. True with or without a clear.
- **The attention request of a cleared session is resolved at the clear** (`:2731`) even when a carried
  helper's prompt may still be waiting. Whether a prompt survives a clear on screen is not captured
  (`plan-16167-late-close.md` § 11); cards #16008 and #16149 own waits.
- **The card's sentence about Stats** does not match the code ([§ 2.5](#25-who-reads-the-wrong-record)).
- **50 late finishes whose call row is gone**, and 4 that landed on rows the server had timed out within two
  seconds: not examined.

## 14. What was validated, and what was not

**Read in the code at `8b5c258f`:** every cited line of the reporter and of `Projector.php`,
`StateRecompute.php`, `Collector.php`, `Stretch.php`, `Purge.php`, `RebuildCommand.php`; the diff of card#16167
against `origin/dev`; that no file under `server/app`, `server/public` or `server/resources` reads a closed
call's outcome outside the fold and the collector's event query.

**Measured for this plan:** every figure of [§ 2.4](#24-what-the-record-shows), on the sandbox's live store,
but for the two the table marks as the review's re-count.

**Measured by the design review, and not re-run by the author** (round 1, 2026-12-30; this revision ran no
query against the store and no reporter):

- A scratch build of [§ 3](#3-the-change)'s predicate, mark and second leg on a copy of `dev`, with hook
  traces driven against it and against the base. The review reports that in every sequence it drove each
  command closed once with the right outcome. That build had no exit-code anchor and no `is_dispatch` filter
  on the two launch counters.
- The figures of [§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one): the helpers with a
  swept never-finishing command, their quiet time, the commands' age at the clear, how long they stay with
  their helper, and the requests in the store. *The largest 4.9* is this plan's reading of the review's
  words *most 4.9*.
- The runs behind [§ 3.1](#31-the-rule-stated-once)'s launch in progress,
  [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command)'s failure that names 137, and the idle rule
  and the sign.
- [§ 7](#7-the-reporters-cost)'s bytes at a clear, and the one timing of a close with 40 commands held.
- The two re-counts: late finishes 1,934 against this plan's 1,927, never-finished 1,652 against 1,650. The
  store is live and the readings were hours apart; which reading a difference of that size belongs to was
  not established.

**Read for this revision and not run:** card#16149's plan at `567f279d`, the same file `dev` holds at `52ef5caa`
([§ 6.1](#61-what-card16149s-rule-reads-in-these-rows)); `EVENT-SCHEMA.md` § 6.15, § 6.6 and § 8.2 and
`FLOOR.md` § 4.1, § 5.1 and § 8 at `dev`, for what they state of an uncleared terminal.

**Taken from the card and not re-derived:** 55 of 56 and 1,434; the per-window table of card#15513; that the
count follows helpers carried.

**Not done:**

| What | How it would be settled |
|---|---|
| The author ran no reporter. What the changed reporter sends is read from the code, and for the sequences the review drove, taken from the review. The exit-code anchor and the launch-only counters were run by nobody | the cases of [§ 8.2](#82-slice-1-the-reporters-tests) |
| That a person typing takes down a sign held by a carried command | C13(c) |
| The clear's time on the changed reporter | [§ 7](#7-the-reporters-cost), reading 2 |
| What card#16149's rule does with a carried command and with a wrong row: read from that plan's text, which has no code | that card's build, from the corrected plan |
| An unbound launch carried at a clear whose two signals never pair | a case beside C8 and C11, if the builder finds the route worth one |
| No server was run. That an old server leaves a non-launch id open, and that a real close replaces a server time-out, are read at `Projector.php:263-274` and `:810-815` | S1, and a fold test of a close after the sweep's time-out |
| The cost | [§ 7](#7-the-reporters-cost) |
| What a rendered desk drew for these commands | a look at a desk through a clear, before and after |
| Whether any clear today kills a helper's command, on which harness version, and with what report. The 28 newest-and-never-finished and the one `interrupted` event are a ceiling and a sighting, not a rate | a capture on an interactive seat, as card#7337's rig made |
| Harness versions per window; the store holds none | — |
| Which existing reporter and server tests assert the old reap | one run of each suite against the built reporter |
| The `touch()` of a session the index no longer holds, when an unpaired carried command closes | C8; today's carried launch takes the same path |
| What `0.11.13`'s synthesized pair looks like in the store for a finish more than 15 minutes late: the record read is almost all from earlier versions | — |

## 15. What the review changed

Round 1 reviewed this plan at commit `73447470`. It blocked nothing and made the findings below.

| Finding | What changed |
|---|---|
| the cost was understated: three things change on the floor, not one | the *Summary*; [§ 4](#4-what-a-person-sees-in-every-sequence) rows 7 and 12 to 14 and [§ 4.1](#41-what-a-cleared-terminal-now-shares-with-an-uncleared-one); [§ 11](#11-questions-that-are-the-product-owners)'s statement; `EVENT-SCHEMA.md` § 6.15 in [§ 9](#9-the-documents-the-change-makes-wrong); C12 and C13 |
| the kill signal matches any standalone 137, and the mark makes that last a command's whole life | the anchor of [§ 3.3](#33-the-signal-that-a-clear-really-killed-a-command), its fallback and residuals; C4(c) and C4(d); P10 and P11 |
| the coupling with card#16149 was missing | [§ 6.1](#61-what-card16149s-rule-reads-in-these-rows); rows in [§ 9](#9-the-documents-the-change-makes-wrong), [§ 10](#10-what-could-falsify-this-and-what-is-deliberately-not-defended), [§ 12](#12-conditions-that-cross-a-boundary) and [§ 13](#13-seen-and-left-alone); question A re-examined and kept |
| *almost all refused before they ran* was unverified | the *Summary*, [§ 2.4](#24-what-the-record-shows) and [§ 13](#13-seen-and-left-alone): cause not established, one known cause |
| a helper's unbound launch is carried, and the plan said the opposite | [§ 3.1](#31-the-rule-stated-once); [§ 4](#4-what-a-person-sees-in-every-sequence) row 15; the two rows in [§ 9](#9-the-documents-the-change-makes-wrong); C11 and C7(d) |
| no test of `dispatch_rekeyed_to_new_session` or of either counter's filter; C3 and § 3.3 disagreed on when the kill counter moves | [§ 3.5](#35-the-counters); C1; P8 and P9; the counter moves on every marked close of that leg, in C3 (a), (b) and (c) |
| the clear had no failure limit, and its journal growth was unstated | [§ 7](#7-the-reporters-cost) |
| passages missing from the document list | [§ 9](#9-the-documents-the-change-makes-wrong), and the searches under it |

## Appendix A — the measurements

Read-only, through the application's own database connection on the development sandbox, 2026-12-30 about
19:15 UTC, window `received_at >= '2026-12-22 00:00:00'`. Each query printed counts only. The store is live:
two readings minutes apart differed by two rows.

1. **Late finishes.** Every `events` row with `kind = 'tool.end'` and `JSON_VALUE(data,'$.match') =
   'tombstone_ref'`. For each, the `calls` row of the same seat and `call_id`, and the `sessions.session_id`
   of that row's `session_ref`. Grouped by: whether the row has a `parent_call_id`; whether the event's
   `session_id` differs from the row's; the event's `outcome`, `abort_reason` and `close_source`; the row's
   present `outcome`, `abort_reason` and `late_completed`; and the difference between the event's `event_time`
   and the row's `closed_at` where the row is still `aborted` (the reap's time).
2. **Rows a clear stopped.** `calls` with `abort_reason = 'session_cleared'` opened in the window, grouped by
   `is_dispatch`, `parent_call_id IS NULL` and `agent_scope`; and how many of them have an event of query 1.
   This prints the count of [§ 6](#6-the-records-already-written-wrong).
3. **Clears.** `events` with `kind = 'session.end'` and `end_reason` `clear`: the count, the count with a
   non-empty `carried_call_ids`, the sum of its lengths, and the sum of `aborted_calls`.
4. **Kills.** `events` with `kind = 'tool.end'` and `abort_reason` `interrupted`: the count.
5. **Newest or not.** For each row of query 2: whether another `calls` row with the same `parent_call_id` was
   opened after it and before its `closed_at`; whether one was opened after its `closed_at`; its age at
   `closed_at`; its `tool_name`. Read with one pass over the window's helper commands held in memory; a
   per-row lookup has no index to use and was stopped after three minutes.
