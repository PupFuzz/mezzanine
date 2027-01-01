# Plan — a command that finishes late never ends another command that is still running (card#16167)

**Status:** built, in reporter `0.11.13`. The text below is the design as it was reviewed, and where it says *today* it
means before the build. The operator answered *Build it* to the question of
[§ 10](#10-questions-that-are-the-product-owners) (register item `opq-1798654596-e5e9`, 2026-12-30): an
earlier ruling accepted this guess as a stated limit of the *needs a person* sign, and this plan narrows that limit to
closes that carry no id. The question [§ 8](#8-the-build) left open is answered: the whole reporter suite was run against the
build, and no existing case turned red. Amended 2026-12-30 after the pull request's review: the third outcome in
[§ 4](#4-route-2-on-its-own-the-cap), and what a server shows for the other two, each driven once. One reporter
change in one pull request, with its documents. No change to the server's code (one server test is added), no
wire field, no event kind, no `schema_version` move, nothing new on disk.

> **Later change (card#16177, 2026-12-30).** From reporter `0.11.15` a `/clear` no longer ends a carried helper's running
> command: the command is carried and its finish is an ordinary close, whenever it comes. So the `/clear` route of § 2.4 row a,
> sequence 9 of § 6 and the first item of § 13 end at that version, for a command whose helper the reporter had tied to its
> launch. The text below is this plan's record and is not rewritten.

**Scope:** the rule by which the reporter matches a command's close to the command it closes
(`EVENT-SCHEMA.md` § 8.2, the match table). Today a close whose command the reporter no longer holds is
matched to some other open command by a guess. After this plan, a close that **names** its command is matched
to that command or to none.

Citations are `path:line` at commit `389eba6f` (`origin/dev` when this branch was cut). A line number is a
pointer: the named function, constant or section is the claim. Code paths under `server/` are written from
`server/`; reporter paths from the repository root.

Every figure in [§ 5](#5-the-server-and-the-desk-observed) and [§ 7](#7-the-reporters-cost-measured) was
measured on the development host on 2026-12-30 with the programs described in
[Appendix A](#appendix-a--the-measurements). Re-run them: the figures move with the host's load.

---

## Summary for the operator

- **What a person sees today.** A command the floor had already given up on finishes late, while something
  else is running on that seat. The reporter takes the late finish for the end of the running thing. Driven
  here through the real reporter and a real server, three ways: a desk reads *idle* for a minute while its
  command still runs, and the lobby counts two finished turns for one; a desk's *needs a person* sign comes
  down two minutes before the person answers; a helper that is still working leaves the floor, and its later
  commands belong to nobody. Each trace has the floor give up on the first command the way the card does, by
  its agent's turn ending under it; [§ 2.4](#24-how-a-close-comes-to-name-a-command-nobody-holds) says which
  acts of a real person lead to the same place, and which of them were driven.
- **Why.** Every finish the harness reports carries the id of the command that finished. When the reporter no
  longer holds a command with that id, it falls back to a guess written for a finish that carries no id at
  all: *the only open command*, or *the newest open command of the same tool*. The guess ignores the fact
  that the finish named a different command.
- **What changes.** A finish that names a command is matched to that command. If the reporter no longer
  holds it, the finish is recorded as a finished command with no known start, and nothing that is still open
  is touched. The guess stays for the one case it was written for, a finish that carries no id.
- **How often it happens.** Not once on this seat's own record: of the closes its spool holds for six days,
  every one was matched by its own id ([§ 2.5](#25-what-this-seats-own-record-shows)). The record does show
  the ingredient: 96 commands finished after the floor had given up on them, the latest 170 seconds after.
  The defect needs that gap to pass 15 minutes, which a command waiting on a person's approval can do, or
  needs a command the reporter never saw start.
- **Cost to the seat.** Nothing is added to an ordinary hook: no read, no write, no byte, and the measured
  time is inside the spread ([§ 7](#7-the-reporters-cost-measured)). The rare late finish writes one more
  event (459 bytes) than today, and the command it used to hit writes one fewer when it ends.
- **Limit.** A seat shows the new behaviour once its reporter is updated. A seat on an older reporter keeps
  today's behaviour; the server cannot correct it.
- **Three places where the floor reads worse than today, all accepted in this plan.** A seat with more
  commands open than the reporter's cap can end a turn reading *unknown* where today it reads *idle*, until
  its next turn ([§ 4](#4-route-2-on-its-own-the-cap)). On such a seat a command that waits on a person can be
  dropped at the cap, and its *needs a person* sign then stays up after the answer, until the turn ends or
  someone types in that terminal (same section). And a helper's command approved more than an hour
  after a `/clear` adds one finished turn to the lobby's count that today is not added
  ([§ 13](#13-seen-and-left-alone)). None is on this seat's record.
- **One question is yours** ([§ 10](#10-questions-that-are-the-product-owners)): ruling 4 of card#16008
  accepted "the guessed close" as a limit of the *needs a person* sign and had nothing built for it. This
  card found that the same guess also ends running commands and removes working helpers. Building this plan
  narrows the accepted limit to closes that carry no id; for a close that carries none, the limit stands as
  accepted. Recommendation: build it.

---

## 1. The rule, in the product's terms

1. **A close belongs to the command it names.** When the harness says *command X finished*, that is a fact
   about X and about nothing else.
2. **A command that is still running stays running on the floor** until it really ends, or until the floor
   gives up on it by the floor's own rules (its agent's turn ends, its session ends, the machine restarts,
   the server's timeout).
3. **A late close for a command the reporter no longer holds changes nothing that is still open.** The floor
   records that a command finished, and that it does not know which one it was.
4. **Only a close that names no command may be matched by a guess**, because a guess is all there is.

## 2. What the code does today

### 2.1 The match, branch by branch

`matchClose()` (`fleet-reporter/fleet-reporter.js:2192-2202`) is called from one place, the handler of
`PostToolUse` and `PostToolUseFailure` (`onPostToolUse()`, `:3175-3206`, the call at `:3183`). It tries five
things in order and reports which one won as `tool.end.match`.

| # | Branch | Code | `match` | What it is for, and where that is written |
|---|---|---|---|---|
| 1 | an **open** call holding the close's reference | `:2194` | `harness_ref` | the ordinary case. The harness sends the same `tool_use_id` on a command's start and on its finish, so this is exact. First design, commit `9d5e5af0` (2026-08-23), `EVENT-SCHEMA.md` § 8.2; first build, `c4eb1e4c` (2026-08-25) |
| 2 | a **tombstone** holding the close's reference | `:2195` | `tombstone_ref` | a command the reporter already reported as stopped (a *reap*) and that finishes afterwards. The tombstone keeps its id so the late finish corrects the earlier report instead of inventing a second command (`EVENT-SCHEMA.md:5096-5104`). A second use was added by card#11799 (`18899074`): a helper's launch call closed by the helper's own stop keeps a tombstone marked `closed_by: subagent_stop_hook`, so the launch call's own close, arriving second, is swallowed (`:1998-2000`, `:3188-3194`) |
| 3 | **the only open call**, when exactly one is open | `:2197-2198` | `sole_open` | a guess, for a close with no usable reference. Same two commits |
| 4 | **the newest open call of the same tool** | `:2199-2200` | `lifo_tool_name` | the same guess with several calls open. The decision that keeps it is `EVENT-SCHEMA.md` § 15 row 8 (`:8984`): the alternative was *require a reference; drop the close if absent*, rejected because a dropped close leaves an open call nothing ever closes. The row's own amendment of 2026-08-23 says the reference is on both hooks, so *"the fallback is now a backstop whose use is a defect signal"* |
| 5 | nothing matched | `:2201`, then `synthesizeOpen()`, `:3092-3104` | `synthesized` | the reporter sends a start and an end together, under a new id, flagged `synthesized: true`, carrying the close's own tool name and reference. `EVENT-SCHEMA.md` § 6.6 (`:3204-3213`) names what it is for: *the open was lost to spool overflow, or the reporter was installed mid-call* |

No other branch exists. `SubagentStop` does its own matching by `agent_id` (`:3261-3275`) and never calls
`matchClose()`.

**The defect is the join between branches 2 and 3.** The reference is tested only inside `if (harnessRef)`
(`:2193-2196`). When neither an open call nor a tombstone holds it, the code falls out of that block into
branches 3 and 4, which never look at the reference again. So a close that says *I am command A* is handed to
command B because B is the only thing open.

**The guess is intentional for a close with no reference, and only for that.** Row 8 was written about a
payload that lacks the key. Nothing in the design, in the two commits or in the row says a close that carries
a reference should be matched against it. Three places in `EVENT-SCHEMA.md` already say what the reporter
does when a command's start was lost, and all three say *synthesized*: § 11.1's note (`:6479-6480`, *a lost
`open` record makes its close `synthesized`*), § 11.3 (`:6610-6612`) and § 11.4's table (`:6624`). Today that
is true only when nothing else is open.

### 2.2 Which payloads carry a reference

Read from the captured hook fixtures (print them with
`python3 -c "import json,glob;[print(f.split('/')[-1], json.load(open(f))['_source'], ['tool_use_id' in s for s in json.load(open(f))['shapes']]) for f in sorted(glob.glob('fleet-reporter/fixtures/hooks/P*.json'))]"`):

| Hook | Carries `tool_use_id` | Basis |
|---|---|---|
| `PreToolUse` | yes, in each of the three captured shapes (a command, a helper launch, a command inside a helper) | `fixtures/hooks/PreToolUse.json`, a capture |
| `PostToolUse` | yes | `fixtures/hooks/PostToolUse.json`, a capture |
| `PostToolUseFailure` | yes, in both captured shapes | `fixtures/hooks/PostToolUseFailure.json`, a capture |
| `PermissionDenied` | yes | a stub written from the harness's documentation, not a capture. It does not go through `matchClose()` (`:3328-3332`) |

`EVENT-SCHEMA.md:2327` records the same as measured: the value is identical across the start and the finish
on every captured pair.

**When the reporter sees no reference.** `toolCallOf()` (`:2423-2428`) reads the key for the start and the
finish alike, and returns `null` in two cases: the key is absent or not a string, or it is longer than 64
bytes (the wire's bound for `harness_call_ref`). No captured payload is either. A reference of 100 bytes is
driven by the suite's § 29 case C (`fleet-reporter.selftest.py:10810-10820`), which is the one existing test
of a guessed match, and it is a close with **no** reference.

### 2.3 How long a tombstone lives, and why

Fifteen minutes (`K.TOMBSTONE_MS`, `:109`), counted from the reap, and at most `K.TOMBSTONES` of them
(`:107`). `capIndex()` deletes the expired ones and the oldest past the cap (`:2044-2047`). The reason for
the figure is `EVENT-SCHEMA.md` § 12.5 (`:7125`): it is *deliberately the same number as the ordinary orphan
timeout*, the 15 minutes after which the **server** gives up on a command it has heard nothing about, so
that the reporter can name a call for as long as the server may still hold it open. That timeout is in turn
the harness's documented 10-minute ceiling for a shell command plus half again (`:7123`; the ceiling is
marked unverified against the installed build there).

A tombstone is written to the index journal and to the flusher's snapshot (`:2008-2016`, `:2124`), so it
survives a restart of the reporter ([Appendix A](#appendix-a--the-measurements), trace `restart14`).

### 2.4 How a close comes to name a command nobody holds

Each row was read in the code. The last column says whether it was driven here.

| # | Route | Where | Driven |
|---|---|---|---|
| a | A command is reaped while it runs on, and finishes **more than 15 minutes** after the reap. The reaps that take a running command on this seat's record are a `/clear` in the terminal while a helper's command runs, and a helper's stop while its own command runs ([§ 2.5](#25-what-this-seats-own-record-shows)). A shell command has a 10-minute ceiling, so the gap passes 15 minutes when the command is **waiting on a person's approval**: its start is on record from the moment it asks (`EVENT-SCHEMA.md` § 6.0, measured there), and an approval can take any time | `reap()`, `:2647-2658`; `capIndex()`, `:2044-2046` | the reap, the expiry and the mis-match, yes (the card's route 1). The approval-after-`/clear` sequence, on the reporter's side and with written hooks, yes (`seq9`); that a harness keeps the prompt up across a `/clear`, no |
| b | More than `K.OPEN_CALLS` calls are open. The oldest is dropped from the index with no tombstone and nothing sent | `capIndex()`, `:2043` | yes (the card's route 2) |
| c | More than `K.TOMBSTONES` reaps inside 15 minutes. The oldest tombstone is dropped | `:2047` | no |
| d | The command's start was never recorded. A seat switched off in its config returns before interpreting a hook (`hookMain()`, `:3673`), so a command that starts while the seat is off and finishes after it is switched on has a close and no open. A seat with light hooks drops deliveries when its tray is full (`:5023`, counted `inbox_dropped`, `:5089`). A torn journal line loses an `open` record (`EVENT-SCHEMA.md:6624`). The reporter installed while a command runs | as cited | yes: a close for a reference never opened, with another command running (`never_opened`). No clock is involved |
| e | A seat on a reporter before `0.11.6`, where a restart of the reporter reaps every open call (`plan-16156-binding-survives-restart.md`). The state such a reporter left behind is read by a newer one | `EVENT-SCHEMA.md:5188-5189` | by card#16008's review, not again here |
| f | The 17th session of a seat evicts the least recently active one and reaps its calls | `capIndex()`, `:2060-2071`; `interpretHook()`, `:3654` | no |

**What is not established:** the card's route 1 has a `Stop` reaping a command of the main agent that then
runs on. `EVENT-SCHEMA.md` § 8.3 says a main-agent command cannot outlive its turn (`:5238-5240`), and this
seat's record holds no such case ([§ 2.5](#25-what-this-seats-own-record-shows)). The route is driven with
real hook invocations and written payloads, which shows what the reporter does **if** it happens. The
symptoms do not depend on it: routes a (with a helper's command), b and d reach the same join.

### 2.5 What this seat's own record shows

Read from the development seat's spool, hour buckets `2026122418` to `2026123017` UTC
([Appendix A.4](#a4-this-seats-record) prints all of it):

| Reading | Figure |
|---|---|
| closes reported by a `PostToolUse` or `PostToolUseFailure` hook | 24,572 |
| of those, matched by the open call's own reference (`harness_ref`) | 24,476 |
| matched by a tombstone's reference (`tombstone_ref`): the command finished after it was reaped | 96 |
| matched by a guess (`sole_open`, `lifo_tool_name`), or `synthesized` | none |
| the 96 late finishes, by the reap that had taken them | 80 after a `/clear` (a helper's command; the helper is carried to the new session and its command runs on); 10 after a helper's own stop; 6 after a reporter restart on a version before `0.11.6` |
| how long after the reap the finish came | median 68 s, 90th percentile 141 s, longest 170 s; none over five minutes |

So on this seat a reaped command finishing late is ordinary, about sixteen a day, and every one was inside
the tombstone's life. The defect was not seen here. It needs one of [§ 2.4](#24-how-a-close-comes-to-name-a-command-nobody-holds)'s
routes, and the plan does not claim a rate for them.

### 2.6 The defect, driven

Real `hook` invocations of the reporter at this commit, in a private home on a pinned clock
([Appendix A.1](#a1-the-reporter-driven)). A, B, C are commands named by their references; D is a helper's
launch.

| Trace | What happens | What today's reporter sends |
|---|---|---|
| `r1_16`, the card's route 1 | A starts; a `Stop` reaps it; 16 minutes later B is running and A finishes; the turn ends while B runs; B finishes a minute later | A's close ends **B** (`sole_open`). The `turn.end` carries an empty `aborted_call_ids` and `open_calls_at_end: 0` though B runs. B's own close matches nothing and is sent as a `synthesized` pair |
| `r1_14` | the same, A finishing at 14 minutes | A's close matches its tombstone, B's its own. Both exact |
| `r1_lifo` | the same as `r1_16` with B and C running, same tool | A's close ends **C** (`lifo_tool_name`); C's ends **B** (`sole_open`); B's is `synthesized`. Every close after the first lands one command over |
| `helper` | the main agent's A is reaped; a background helper is out, between commands; A finishes 16 minutes later | A's close ends the helper's **launch** D (`sole_open`) and sends its `subagent.stop`. The helper's next command names no launch; its real stop is counted `subagent_stop_unmatched` and sends nothing |
| `r1_wait` | as `r1_16`, and B is waiting on a permission prompt when A finishes | A's close ends B and drops it from the wait, so `attention.resolved(granted)` is sent while B's prompt is still on screen |
| `two_terminals` | A in terminal 1 is reaped; 16 minutes later terminal 2 runs B; A finishes | terminal 1's hook ends terminal 2's B |
| `never_opened` | B is running; a close arrives for a reference that was never opened | it ends B; B's own close is `synthesized` |
| `cap66`, the card's route 2 | 66 commands open; the first, evicted, finishes a minute later; then the 66th finishes | the first's close ends the **66th** (`lifo_tool_name`); the 66th's own close ends the **65th** |

## 3. The change

### 3.1 The rule, stated once

> **A close that carries a call reference is matched to the open call that holds that reference, else to
> the tombstone that holds it, else to nothing. A close that carries no reference is matched as today.**

The reporter may match a close to a call other than the one it names in **no** case. It may match a close to
a call by a guess only when the close names none, which is when `toolCallOf()` returned `null` for it
([§ 2.2](#22-which-payloads-carry-a-reference)).

In `matchClose()` this is the end of the `if (harnessRef)` block: after the two scans, it returns *no match*
instead of falling through. The scratch copy every "after" figure in this plan was measured on differs from
the tree by exactly these two lines, placed after `:2195`:

```
    count('close_ref_unheld');
    return { entry: null, match: 'synthesized', tombstone: false };
```

Nothing else changes. *No match* is branch 5, which exists: `onPostToolUse()` already handles a null entry
(`:3185-3187`), and everything after it is the code that runs today whenever nothing is open.

**Why this is the root and not a patch at one of the routes.** [§ 2.4](#24-how-a-close-comes-to-name-a-command-nobody-holds)
lists six ways a close can name a call nobody holds. Lengthening the tombstone, tombstoning what the cap
drops, or keeping the reporter from missing a start each closes one of them. The join in `matchClose()` is
where all six meet, and after this change none of them can reach a running call.

### 3.2 The rule on each case

"After" is the scratch copy, driven with the same hooks ([Appendix A.1](#a1-the-reporter-driven)).

| Case | Today | After |
|---|---|---|
| The card's route 1 (`r1_16`) | A's close ends B; B's own close is `synthesized`; the `turn.end` while B runs names nothing | A's close is a `synthesized` pair carrying A's reference; B stays open. The `turn.end` while B runs names B in `aborted_call_ids`, as it does for any command open at a turn's end; B's own close then matches its tombstone exactly |
| The card's route 2 (`cap66`) | the evicted call's close ends the newest call, and that one's close ends the next | the evicted call's close is a `synthesized` pair; the newest closes by its own reference |
| Route 2 carried to the turn's end (`capback`): the other calls then finish, newest first, and the turn ends, with no flusher pass since the calls opened | every close lands one call over, the last of them on the evicted call, which is back in the index by then. The `turn.end` names nothing and carries `open_calls_at_end: 0`: the right total, reached through wrong matches | every other call closes by its own reference. The evicted call's `open` record is still in the journal, so the index holds it again once the open calls are back under the cap, and nothing closes it: the `turn.end` names it in `aborted_call_ids` with `open_calls_at_end: 1`, though it finished. **This case reads worse at the turn's end, and the plan accepts it** ([§ 4](#4-route-2-on-its-own-the-cap)) |
| A payload with **no reference at all**, one call open (`noref`) | `sole_open` | `sole_open`. Unchanged |
| The same with two calls of different tools open (`noref_two`) | `lifo_tool_name`, then `sole_open` | the same. Unchanged |
| **Where the guess is right today:** the ordinary close | `harness_ref` | `harness_ref`. The rule is not reached |
| A close inside the tombstone's life (`r1_14`, and across a reporter restart, `restart14`) | `tombstone_ref` | `tombstone_ref`. Unchanged |
| A late close with nothing open (`none_open`) | `synthesized` pair | the same pair. Unchanged, and now counted |
| A start recorded **without** a reference and a finish **with** one (`open_noref_close_ref`) | `sole_open`, which is right | a `synthesized` pair; the open call waits for its turn's end and is reaped there. **This case gets worse too.** No captured payload produces it: one reader serves both hooks (`toolCallOf()`), so it needs a harness that sends the id on the finish and not on the start. [§ 11](#11-what-was-validated-and-what-was-not) says what would show it |

### 3.3 What the reporter does with a close it will not match

**On the wire: what it already sends when nothing is open.** A `tool.start` flagged `synthesized: true` and
a `tool.end` with `match: "synthesized"`, both under one new id, both carrying the close's own tool name and
reference, the end carrying the close's real outcome and the harness's own duration (`synthesizeOpen()`,
`:3092-3104`; `closeFromHook()`, `:3154-3173`). No new field, no new value, no new kind. From this version a
`tool.end` whose `match` is `sole_open` or `lifo_tool_name` and whose `close_source` is a tool hook's can
only come from a close that carried no reference.

**In the reporter's own record: nothing that is open moves.** The synthesized call is not in the index, so
no entry is deleted. A wait on a person is untouched: `dropWaits()` removes a call only when the request
recorded that call's id (`:3403-3411`), and a new id is in no request.

**For a maintainer: one counter, `close_ref_unheld`.** Counted in `matchClose()` each time a close's
reference is held by nothing. It rides the heartbeat like every counter (`EVENT-SCHEMA.md` § 9.3) and is
informational, beside `tombstone_late_close`. It is the count the fleet has not had: today a synthesized pair
is visible only as a row on the server. Read with `open_call_index_overflow` it says which route fed it. No
log line: the reporter's log has no per-hook lines, and a counter is how every other degradation is seen.

**On the server: nothing changes, and the fold already handles the pair.** A `tool.start` opens a row
(`app/Fold/Projector.php:609`); the `tool.end` closes it (`:717`). The row is stored with `synthesized = 1`
and `match_kind = synthesized`. The call that was reaped keeps its own row, `aborted`. So the server's
ledger holds **two rows for one real command** when the late close follows a reap: the reaped one and the
synthesized one. That is today's result whenever nothing else is open, and it is the honest record: the
floor gave up on a command, and later a command finished that the reporter could not name.
[§ 5](#5-the-server-and-the-desk-observed) is what the desk reads.

### 3.4 Rejected alternatives

| Alternative | The mechanism it turns on | Why not |
|---|---|---|
| **Send nothing for a close whose reference nothing holds** | `onPostToolUse()` returns before the synthesized pair | It changes what the reporter sends when nothing is open, which works as designed today, and it removes the only record that a command finished: the pair is how a lost start is seen on the server (`EVENT-SCHEMA.md` § 6.6, `:3214` on). The reporter cannot tell *a command I reaped long ago* from *a command I never saw start*, so it cannot keep the pair for one and drop it for the other |
| **Guess only among calls recorded without a reference** | when the close has a reference, branches 3 and 4 consider only entries whose `harness_call_ref` is null | It would keep the one case of [§ 3.2](#32-the-rule-on-each-case) that gets worse. But a helper revived by a message is recorded as a launch **with no reference** (`reviveDispatch()`, `:2858-2866`), so a late close with nothing else open would end that helper by `sole_open`, which is this card's defect again on one more route. Closing that needs a third condition, for a case no payload produces |
| **Lengthen the tombstone's life** (an hour, a day) | `K.TOMBSTONE_MS` | It moves route a's threshold and leaves b, c, d and f. The figure is tied to the server's timeout on purpose ([§ 2.3](#23-how-long-a-tombstone-lives-and-why)), and the count cap would then be what drops tombstones on a busy seat |
| **Have the server find the reaped call by the reference on the synthesized start** | a lookup on `calls.harness_call_ref` in the fold, turning the pair into a late completion of the old row | It would make the ledger one row instead of two. It is a server change, needs an index on a column that has none, and changes nothing a viewer sees on the floor. Not needed to meet [§ 1](#1-the-rule-in-the-products-terms); it can be built later on the wire this plan sends, because the pair already carries the reference |
| **Drop a wait only on an exact match** (the rule card#16008's ruling 4 left unbuilt) | `dropFromWaits()` reads `match` | It protects the wait and nothing else: the running command is still ended, the helper still leaves. This plan's rule makes it unnecessary for a close that names its call |

## 4. Route 2 on its own: the cap

**What the cap does today.** With more than `K.OPEN_CALLS` entries, `capIndex()` deletes the oldest from the
folded index and counts `open_call_index_overflow` (`:2043`). It writes nothing to the journal and sends
nothing: the fold cannot emit (`:2067-2068` says so of the session cap, which hands its evictions to the
caller to reap; the call cap hands over nothing). The server still holds the call open until its own
timeout.

**Does the rule make it harmless without a tombstone?** Harmless to every other call, yes: driven with 66
open, the evicted call's close is a `synthesized` pair and the 66th closes by its own reference. What is left
is the evicted call's own record, and a wait on a person that recorded that call (below). On the server its row
stays open until the server's timeout closes it as a guess, and its real finish is a second, synthesized row. Observed up to the open row; the timeout itself was
not driven ([§ 5](#5-the-server-and-the-desk-observed)).

**An evicted call is not gone from the reporter, and that is where the rule costs something.** The cap
drops a call from the folded index only (`:2043`). Its `open` record stays in the index journal until a
flusher's snapshot passes it, and the evicted call's own close does not close it: the synthesized pair
journals a `close` for the pair's new id (`synthesizeOpen()`, `:3092-3104`; `closeFromHook()`, `:3157`).
So when enough other calls finish that the open ones fit under the cap again, the next fold holds the
evicted call open once more, and the turn's end reaps it. The route:

1. more than `K.OPEN_CALLS` calls are open on the seat;
2. the evicted one finishes: a synthesized pair;
3. the others finish, each by its own reference;
4. the turn ends, and no flusher pass has written a snapshot since step 1.

Driven with 66 open (`capback`, [Appendix A.1](#a1-the-reporter-driven)). Today the `turn.end` carries an
empty `aborted_call_ids` and `open_calls_at_end: 0`, because each close was matched one call over and the
last of them landed on the evicted call: a right total reached through wrong matches. With the rule it
carries the evicted call in `aborted_call_ids` and `open_calls_at_end: 1`, and a `tool.end` reaps that call
as *aborted*. On the server the only rule that gives *idle* needs a turn that ended with nothing aborted
(`app/Fold/Derivation.php:72-76`), so **the desk reads *unknown* where today it reads *idle*, until the
seat's next turn starts**, and the lobby does not count that turn as finished. The reporter's half is
driven by `capback`; the server's half was driven once in review, through the real ingest and fold: the desk
reads *unknown* at the turn's end and recovers on the next turn. No test in the suite drives the server's
half. With a flusher pass between steps 1 and 2
(`capsnap`) the snapshot has passed the `open` record, the evicted call does not come back, and the turn
ends clean; so on a seat whose flusher is running, steps 1 to 4 have to fall between two of its passes.

**This outcome is accepted, and nothing is built for it.** A turn that ends with a call the reporter still
holds open reads *unknown* on the floor ([§ 5](#5-the-server-and-the-desk-observed), `r1_16`), and that is
what happened here: the reporter lost track of a command at the cap and could not tell that it finished. Today's *idle* is correct only when every one of the wrong
matches happens to cancel out; the same guesses end running calls whenever the turn ends earlier
([§ 2.6](#26-the-defect-driven), `cap66`). The mechanism that would avoid it is a journal record for each
eviction, so the fold does not bring the call back. It is not built: the fold cannot write, so the cap would
have to report what it drops to the hook that folded, which is the work the next paragraphs decline for the
tombstone. `open_call_index_overflow` on the heartbeat says when a seat reaches the cap.

**A wait on a person whose command was evicted outlasts its answer, and that is accepted too.** A command
waits on a permission answer; other calls open until the seat holds more than `K.OPEN_CALLS`, and the cap
drops the waiting one; the person answers, and the command finishes as a synthesized pair of its own, whose new
id is in no request. The wait then ends only at the turn's end (resolved `human_input`) or when someone types in
that terminal, as `EVENT-SCHEMA.md` § 6.13 states. Before this change the same trace ended `granted` once a
guess happened to land on the waiting call. Driven once in review, with real hooks; no test in the suite
drives it.

**Should an evicted call leave a tombstone?** It would let the evicted call's close match exactly
(`tombstone_ref`) for 15 minutes, and the server would close the right row. The cost at the cap, measured on
the entry shape the fold builds (`:1953-1958`):

| What | Figure |
|---|---|
| one tombstone in memory and in `snapshot.json` | about 400 bytes (396 for a command with every field filled) |
| at the cap, `K.TOMBSTONES` of them | about 25 KB more in each fold's memory and in the snapshot the flusher rewrites on every pass |
| in the journal | nothing, if the fold mints it; one line per eviction if a hook journals it |

**Recommendation: not in this change.** Three reasons. The rule already removes the harm to other calls,
which is the card; what it leaves is the *unknown* and the standing wait above, both the evicted call's own.
A tombstone minted inside the fold is dated by whichever process folds, so a seat with no
flusher re-dates it on every hook and it never expires; doing it properly means the cap reports what it
drops and the caller reaps it, as the session cap does, and a reap needs a reason on the wire, which is a
new enum value. And at the cap the seat has a larger problem this would not touch: the oldest entries are
often the helpers' launches, and dropping a launch takes a working helper out of the reporter's record
([§ 13](#13-seen-and-left-alone)). That deserves its own answer to *what should a seat past the cap show*.

## 5. The server and the desk, observed

**Method.** Each trace's events were taken from the spool the real reporter wrote
([Appendix A.1](#a1-the-reporter-driven)) and posted, one at a time on each event's own clock, through the
real ingest route into a private database, then folded by the real fold; the seat's state row was read after
each event, and `Headlines::build()` at the end ([Appendix A.2](#a2-the-server-driven)). "Today" is the
reporter at this commit; "after" is the scratch copy.

| Trace | Today | After |
|---|---|---|
| `r1_16` | The desk is *working* until the turn ends, then **idle while B is still running**, for the minute until B finishes. B's real finish then arrives as a synthesized pair at an idle desk: *idle*, *working*, *idle*. **The lobby counts 2 finished turns** for the one that ended. Rows: A aborted, B completed by `sole_open` at A's time, a third synthesized row | The desk is *working* while B is open. The turn's end names B, so the desk reads *unknown*, never *idle*, until B's own close corrects B's row (counted `late_completion`). **The lobby counts 0** for this turn, as for any turn that ends with a command open. Rows: A aborted, B completed, one synthesized row for A's late finish |
| `r1_wait` | The desk is *blocked* from B's prompt. **At A's late finish the wait is resolved `granted` and the desk goes *working*, two minutes before the person answers** | The desk stays *blocked*, with the synthesized pair passing under it, until B's own close resolves the wait |
| `helper` | At A's late finish the helper's row is closed and **no helper is open on the seat**; the desk reads *unknown* while the helper works; the helper's next command opens with no helper beside it | The helper's row stays open through A's late finish and through its own next command; it closes at the helper's stop, by `agent_id` |
| `two_terminals` | terminal 2's B is closed at A's finish; its real close is a synthesized row | B closes by its own reference. The desk's states are the same in both, because the turn ends after B |
| `two_terminals`, the seat out of contact for 40 minutes after B starts | the sweep takes the seat *offline* and closes B on a guess; the backlog then closes B by `sole_open` and adds a synthesized row | the same sweep; the backlog's own close of B, by `harness_ref`, replaces the server's guess, and A's late finish is the one synthesized row |
| `cap66` | 66 rows open; the evicted call's close closes the 66th's row and the 66th's closes the 65th's; the evicted call's row stays open | a synthesized pair opens and closes a 67th row; the 66th closes by its reference; the evicted call's row stays open |
| `none_open`, `r1_14` | identical in both columns, event for event | |

**What a wait on a person reads, before and after:** in `r1_wait` the server's open request is closed at
A's late finish today, and is still open after it with the change. Nothing in the fold decides this: the
server ends a request on the reporter's `attention.resolved` (card#16008), and the change is that the
reporter no longer sends one.

**Driven once in review, 2026-12-30, through the real ingest and fold, and in no test of the suite:** what the
desk reads when an evicted call is reaped at its turn's end (`capback`, [§ 4](#4-route-2-on-its-own-the-cap)),
and what the lobby counts when a synthesized pair arrives after the server has closed a silent helper
([§ 13](#13-seen-and-left-alone)).

**Not observed:** the server's orphan timeout closing the evicted call's row in `cap66`; a browser drawing
any of this. The desk states are the `render_state` the fold wrote, which is what the floor draws from.

## 6. Every sequence a person produces

"After" is with the change. *Record* is the drill-down's list of commands; a *synthesized row* is a command
with an end and no known start.

| # | Sequence | Today | After |
|---|---|---|---|
| 1 | A long command is reaped by its agent's `Stop` and finishes **14 minutes** later | its close finds its tombstone; the earlier *aborted* is corrected to the real outcome (`r1_14`) | the same |
| 2 | The same, **16 minutes** later, something else running | the running command, helper or wait is ended in its place ([§ 2.6](#26-the-defect-driven)) | nothing open is touched; one synthesized row; the reaped command's row stays *aborted* |
| 3 | The same, 16 minutes later, nothing running | one synthesized row | the same row, and `close_ref_unheld` counts it |
| 4 | The reporter restarts between the reap and a finish at 14 minutes | the tombstone is in the snapshot; the close finds it (`restart14`) | the same |
| 5 | The reporter restarts, and the finish comes at 16 minutes | as row 2 or 3 | as row 2 or 3. A restart neither shortens nor lengthens a tombstone's life |
| 6 | Two commands of the same tool are running when the late close arrives | the newer one is ended; its own close then ends the older; the older's is synthesized (`r1_lifo`) | both close by their own references |
| 7 | A helper's command is reaped (a `/clear`, the helper's stop) and finishes late while the **agent's own** command runs | the agent's command is ended | the agent's command is untouched |
| 8 | The **agent's** command finishes late while a helper is out, between commands | the helper leaves the floor and its later commands name no helper (`helper`) | the helper stays, its commands are its own, it leaves at its stop |
| 9 | A helper's command waits on approval; the person types `/clear`; approves 20 minutes later | the command was reaped at the `/clear` and its tombstone has expired: the approval's close ends whatever is open, the carried helper's launch if nothing else is. **Driven on the reporter's side with written hooks (`seq9`); that a harness keeps a helper's prompt on screen across a `/clear` is not captured** | the close is a synthesized row; the helper stays. If the approval comes more than 60 minutes after the helper's last command started, the server has closed the helper by then and the desk can be *idle*: row 10's instant of *working* and its extra finished turn then happen where today they do not ([§ 13](#13-seen-and-left-alone)) |
| 10 | A late close arrives when nothing at all is open | synthesized row. If the desk is *idle* it reads *working* for an instant and the lobby counts one more finished turn ([§ 13](#13-seen-and-left-alone)) | the same. *Nothing open* here is the reporter's index. The desk and the lobby read the server's ledger, which can hold nothing open while the reporter still holds a launch; row 9 says when, and in that case the pair is new |
| 11 | The command's start was never seen (the seat was switched on, or the reporter installed, while it ran; a full tray dropped the start) and another command is running | the running command is ended (`never_opened`) | a synthesized row, as `EVENT-SCHEMA.md` § 6.6 has always said |
| 12 | A late close for a call from an **older reporter's** state: a seat updated from before `0.11.6`, whose last restart reaped everything | as row 2 or 3 | as row 2 or 3. Every `open` record since the first build carries the reference (`git show c4eb1e4c:fleet-reporter/fleet-reporter.js \| grep -c harness_call_ref`), and the rule reads nothing else, so no stored form changes |
| 13 | A downgrade: an older reporter runs on an index the new one wrote | — | it guesses again, from that moment |
| 14 | The seat is **out of contact** across the gap | the server closes what it holds open on a guess; the backlog then carries the mis-matched close | the backlog carries each command's own close, which replaces the server's guess, and the synthesized row (observed, [§ 5](#5-the-server-and-the-desk-observed)) |
| 15 | Two terminals on one seat; terminal 1's late close arrives while terminal 2 works | terminal 2's command is ended by terminal 1's hook | terminal 2 is untouched |
| 16 | More commands open than the cap; an evicted one finishes | the newest is ended, and so on down the line (`cap66`) | a synthesized row, and nothing else open is touched. The evicted command's own row closes at the server's timeout, or, when the other commands finish and the turn ends before a flusher pass, at that turn's end as *aborted*: the desk then reads *unknown* where today it reads *idle*, until the next turn (`capback`, [§ 4](#4-route-2-on-its-own-the-cap)). If the evicted command was waiting on a person, the wait stands after the answer until the turn ends or someone types in that terminal (same section) |
| 17 | A close that carries **no reference** | matched by the guess | matched by the guess. If its own call is no longer held, it can still end another: nothing in such a payload says which call it is. This is the residue, and it needs a harness that omits the id |

## 7. The reporter's cost, measured

The operator's rule is that the reporter is never a compute burden, and that this outranks timely reporting.

**Per hook event, on every path but one: nothing is added.** No read, no write, no byte. `PreToolUse`,
`Stop`, the session hooks and the flusher do not run the changed function. A close that matches (branches 1
and 2) returns before the changed lines. The two scans the function makes are today's.

**The one path that changes** is a close whose reference nothing holds:

| What | Today | After | Method |
|---|---|---|---|
| wall time of an ordinary close (one `node … hook PostToolUse` process, start to exit) | median 155.7 ms, fastest 143.6, 90th percentile 161.5 | median 156.4 ms, fastest 145.8, 90th percentile 162.7 | [Appendix A.3](#a3-the-cost): 30 rounds, the two copies alternated, each in its own private home, host load average about 18 to 22. The 0.7 ms between the medians is inside the spread of either |
| wall time of a close whose reference nothing holds, one other command open | median 156.3 ms | median 157.2 ms | the same run |
| bytes appended to the spool by an ordinary close | 436 | 436 | file growth across the timed hook |
| bytes appended to the index journal by an ordinary close | 138 | 138 | the same |
| bytes appended to the spool by a close whose reference nothing holds | 435 (one `tool.end`, for the wrong call) | 894 (the synthesized pair) | the same. **459 bytes more** |
| bytes appended to the journal by that close | 138 | 138 | the same |
| the close of the command that would have been hit | 894 (it matched nothing: a synthesized pair) | 436 (its own `tool.end`) | traces `r1_16`, `never_opened` |
| the counter | — | one more name in the counter line the hook already writes, and on the heartbeat once it is not zero: about 22 bytes | the name's length; not timed |

Over the pair of closes the spool grows by the same amount as today. Per seat the extra is one event for
each late close, which this seat's record puts at none in six days.

**What the builder measures again,** on the built reporter with A.3's program: the median of an ordinary
close against the base's, over at least 30 alternating rounds. **The design is wrong if** that median is more
than 5 ms above the base's (two runs of one copy differ by more than that between their fastest and slowest
here, so a single pair shows nothing), or if an ordinary close appends a different number of bytes to either
file.

## 8. The build

**One pull request**, reporter and documents together, because the documents state the rule the code
implements. Title ends `(closes card#16167)`. It is not opened before the operator's answer
([§ 10](#10-questions-that-are-the-product-owners)).

| Part | What |
|---|---|
| `fleet-reporter/fleet-reporter.js` | the two lines of [§ 3.1](#31-the-rule-stated-once) in `matchClose()`; the comment above it (`:2187-2191`) says the rule; the comment on the helper-stop tombstone (`:1993-1996`) names two things a launch call's second close would do without it, *a phantom synthesized `Agent` pair, or a `sole_open` close of some unrelated running call*, and keeps only the first, which is all that can still happen to a close that carries a reference; `REPORTER_VERSION` to the next patch version. No other comment in the file describes the guess: `grep -n "sole_open\|lifo_tool_name\|heuristic" fleet-reporter/fleet-reporter.js` prints these two comments, the two branches, `SubagentStop`'s own `sole_open` and one unrelated line |
| `server/app/Ingest/SchemaVersions.php` | `CURRENT_REPORTER_VERSION` to the same value (`:63`) |
| `fleet-reporter/fleet-reporter.selftest.py` | the tests below, as a new section |
| `server/tests/Feature/Fold/` | test S1 below |
| `fleet-reporter/UPDATES.md` | a ledger row, touch `artifact` (`bin/reporter-version-guard.py` fails the pull request without it) |
| `docs/changelog.d/16167.md` | one line |
| the documents of [§ 9](#9-the-documents-the-change-makes-wrong) | in the same change |

The suites are assumed to be as card#15490's open change leaves them: one shared `selftest_shared.py` whose
`plant()` raises unless its anchor is in the source exactly once. Each planted defect below is written with
that helper.

**New reporter tests** (a new acceptance entry, the next free `AT-` number; read it with
`grep -n "^### AT-" docs/design/EVENT-SCHEMA.md | tail -1`). Each drives real hooks on a pinned clock, as
the rigs of AT-33 do. Every trace is the one named in [§ 2.6](#26-the-defect-driven) or, for `capback`, in
[§ 4](#4-route-2-on-its-own-the-cap), so the figures in this plan are what the builder should see.

| # | Test | Asserts | Red |
|---|---|---|---|
| L1 | **The card's route 1** (`r1_16`) | A's late close is a `synthesized` pair carrying A's reference; B's own close is `harness_ref`; a `Stop` while B is open names B in `aborted_call_ids` with `open_calls_at_end: 1`; `close_ref_unheld` is 1 | P1 |
| L2 | Two of the same tool running (`r1_lifo`) | A's close is synthesized; C and B each close by `harness_ref` | P1 |
| L3 | A helper between commands (`helper`) | after the main agent's late close no `subagent.stop` is sent; the helper's next command names the launch as `parent_call_id`; its stop closes the launch `completed` by `agent_id`; `subagent_stop_unmatched` is not counted | P1 |
| L4 | A wait on a person (`r1_wait`) | no `attention.resolved` follows A's late close; one follows B's own close, `granted` by `call_close` | P1 |
| L5 | A close for a reference never opened, another command running (`never_opened`) | a synthesized pair; the running command closes by `harness_ref`. No clock is moved, so this is the test that fails first and fastest | P1 |
| L6 | **The card's route 2** (`cap66`, continued as `capback`) | with two more calls open than `K.OPEN_CALLS` and no flusher pass, the evicted oldest's close is synthesized and the newest closes by `harness_ref`; `open_call_index_overflow` is counted. Then every remaining call closes, newest first, each by `harness_ref`, and a `Stop` follows: its `turn.end` names the evicted oldest, and only it, in `aborted_call_ids`, with `open_calls_at_end: 1`. That last assertion pins the outcome [§ 4](#4-route-2-on-its-own-the-cap) accepts, so a change that journals evictions has to change this test and that section together | P1: the first remaining close is `lifo_tool_name`, and the `turn.end` names nothing |
| L7 | Two terminals (`two_terminals`) | terminal 1's late close leaves terminal 2's call open, and that call closes by `harness_ref` | P1 |
| L8 | **What must not change** | (a) a close at 14 minutes matches its tombstone (`r1_14`); (b) the same with a one-pass flusher between the reap and the close (`restart14`); (c) a start and a finish with no reference pair by `sole_open` (`noref`); (d) the same with a second call of another tool open pair by `lifo_tool_name` then `sole_open` (`noref_two`); (e) a late close with nothing open is one synthesized pair and `close_ref_unheld` is 1 (`none_open`) | P2 for (c) and (d); P3 for (a) and (b); P1 for (e), by the counter: the pair itself is the same on today's code, the count is what the rule adds |

| Plant | The defect | What it shows |
|---|---|---|
| P1 | the two lines of [§ 3.1](#31-the-rule-stated-once) removed: today's `matchClose()` | L1 to L7 each fail on it, and L8 (e) on its counter. **This is how the two card routes are seen red on today's code**: before writing the fix, the builder runs L1 to L7 against the reporter at `origin/dev`, passed as `reporter=` the way AT-33's R7 passes an older build, and records the failures; P1 keeps that red in the suite for good |
| P2 | the rule applied to every close: branches 3 and 4 deleted | L8 (c) and (d) fail: a close with no reference must still be matched |
| P3 | the tombstone scan (`:2195`) deleted | L8 (a) and (b) fail: a close inside the tombstone's life must still find it |

**One new server test,** because nothing above reads what the desk shows:

| # | Test | Asserts | Red |
|---|---|---|---|
| S1 | A late close leaves the desk, the wait and the helper alone | events written by hand in the shape L1, L3 and L4 assert on the reporter's side, posted through the ingest and folded as the fold's tests do. **(a)** L1's wire: the desk is never *idle* while B's row is open, and `Headlines::build()` counts no finished turn for that turn. **(b)** L4's wire: the request is still open after the synthesized pair and resolves at B's close. **(c)** L3's wire: the helper's row is open until its stop. **(d)** the control, the wire a seat behind this version sends for the same three traces ([§ 5](#5-the-server-and-the-desk-observed)'s *Today* column): the desk is *idle* with B's real close still to come and the lobby counts 2; the request is resolved at A's close; no helper row is open | (d)'s events under (a) to (c)'s assertions. A later fold change that lets a synthesized pair close or hide another call's row turns (a) to (c) red |

**Existing tests that plant a defect in the code this touches, or lean on the guess:**

| Test | Today | With the change |
|---|---|---|
| AT-33 **R4** (`fleet-reporter.selftest.py:10017-10018`), and its RED in `EVENT-SCHEMA.md:8782-8784`: a restart rule that spares only helpers, *whose guessed close (`sole_open`) takes the dispatch* | the plant closes the main agent's command at the restart; 20 minutes on, its close is `sole_open` and ends the idle helper's launch. Both halves of R4's expectation fail | the plant's close is now a synthesized pair and the launch is **not** ended. R4 still fails on its first half (the match is not `harness_ref`), no longer on its second. The builder sees R4's RED run, confirms it still fails, and corrects the two sentences that describe how |
| AT-33 **R2** (`EVENT-SCHEMA.md:8776-8778`), RED: the selection by the flusher's own start | the waiting command is reaped at the restart and its close 20 minutes on is not `harness_ref` | the same: it is a synthesized pair. Still red; re-seen |
| § 29 case C (`:10810-10820`), an over-long reference stored as null | `lifo_tool_name` | unchanged: it is a close with no reference. L8 (d) is its sibling |
| the kill-signature case F (`:4374-4384`), a close whose open was never seen, nothing else open | `synthesized` | unchanged |
| every other case in the three suites | — | **UNVERIFIED which of them, if any, closes a call with a reference other than the one it was opened with** and so passes today on a guess. A text search cannot find them: `grep -n "sole_open\|lifo_tool_name" fleet-reporter/*.selftest.py` prints only case C's comment and expectation. The whole reporter suite was not run for this plan (the host's rule for the day). The builder runs it once against the built reporter; any case that turns red there is one, and is listed in the pull request |
| `server/tests`: `At5BlockedTest`, `AHelperStaysForAsLongAsItIsHeardFromTest`, `Support/DrivesAHelper.php` feed `sole_open` or `lifo_tool_name` to the fold (`grep -rln "sole_open\|lifo_tool_name" server/tests`) | — | unchanged. Both values are still sent: by a close with no reference, by `SubagentStop`'s own `sole_open` (`:3273`), and by every seat behind this version |

**Run before the pull request:** the new section and AT-33's R2 and R4 with their REDs; S1 on a private
database, never the shared one; `python3 bin/reporter-version-guard.py`;
`python3 tools/design/verify-event-schema.py`, `verify-fleet-state.py` and `verify-floor.py`;
`python3 bin/changelog-fragments.py check`; and A.3's cost reading. CI runs the whole reporter suite.

## 9. The documents the change makes wrong

| Document | Where | What it says | What it must say |
|---|---|---|---|
| `EVENT-SCHEMA.md` § 8.2 | the match table and the paragraph under it (`:5106-5129`) | five rows in order, the guesses *only reached when no ref matched anything* | rows 3 and 4 are reached only by a close that carries **no** reference; a close whose reference nothing holds goes to row 5 |
| `EVENT-SCHEMA.md` § 8.2 | *Both heuristics can mis-attribute* and its two cases (`:5131-5153`), as corrected by PupFuzz/mezzanine#851 | a close whose call is no longer held is matched to a running call, on any version | that case is a seat before this version, or a close with no reference. On this version a close that names its call ends no other; the count of open calls stays exact and the count of closed calls is one too high, by the synthesized row. The paragraph on the wait changes the same way |
| `EVENT-SCHEMA.md` § 8.2 | the cap (`:5079-5081`) | entry 65 evicts the oldest and counts | adds what the evicted call's own close then is: a synthesized pair; that its `open` record stays in the journal, so the call is held again once the open calls fit under the cap, until a snapshot passes the record; and that its row on the server closes at the server's timeout or, held again at a turn's end, by that turn's reap |
| `EVENT-SCHEMA.md` § 6.6 | *A close that matches no open call* (`:3204-3213`) | names two causes, a lost open and an install mid-call | adds the third: its call was reaped and its tombstone has gone, or the cap dropped it |
| `EVENT-SCHEMA.md` § 6.0 | the blocking-hooks paragraph (`:271-280`) | a `PostToolUse` that overtakes its `PreToolUse` *closes another open call by the `sole_open` or `lifo_tool_name` rule, or is reported as a synthesized pair* | it is reported as a synthesized pair; the measurement there is of an earlier version and is said to be |
| `EVENT-SCHEMA.md` § 6.13 | *a guess once it does not* (`:3696-3700`); the early-end item (`:3724-3727`, *A call closed by a `Stop`'s reap, or dropped by the index caps, can still be matched this way on any version*) | a close can drop a call that is another agent's | on this version only a close with no reference can; the item is kept, in one clause, for a seat behind it |
| `EVENT-SCHEMA.md` § 9.3 | the counter table, beside `tombstone_late_close` (`:5952`) | — | a row for `close_ref_unheld`: a close named a call the reporter holds neither open nor as a tombstone; informational; read with `open_call_index_overflow` and `inbox_dropped` |
| `EVENT-SCHEMA.md` § 11.1, § 11.3, § 11.4 | `:6479-6480`, `:6610-6612`, `:6624` | a lost `open` makes its close `synthesized` | no edit: these become true |
| `EVENT-SCHEMA.md` § 13, § 15, § 16 | — | — | the acceptance entry for L1 to L8 and S1; row 8 of § 15 (`:8984`) gains a dated amendment (the fallback serves a close with no reference, and a close that names a call nothing holds is synthesized); a build row. Numbers are read from the tree at build time |
| `FLEET-STATE.md` | § 4.8 (`:1059`), and row S5 of its list of further obligations (`:8662`) | a `lifo_tool_name` mis-match *can swap two concurrent same-tool calls' ids and durations and nothing else*. That holds only while both calls are held, which #851 corrected in `EVENT-SCHEMA.md` and not here | true on this version for every close that names its call, which is never guessed; a clause for a close with no reference and for a seat behind this version |
| `FLOOR.md` § 5.1 | the pennant's limits (`:3020-3022`) | names seats before `0.11.5` and before `0.11.6` | one sentence more: on a seat before this version a command that finishes long after the floor gave up on it can take down a wait, end a running command or take a helper off. No decision row: nothing the floor draws from changes. If the builder adds one, the next free number is read with `grep -n "^\| [0-9]\+ \| " docs/design/FLOOR.md \| tail -1` |
| `FLOOR.md` § 6.9 | a helper at work with no open launch (`:6390`) | lists the ways a launch is closed under a working helper | adds, for a seat before this version, a late close matched to the launch |
| `fleet-reporter/UPDATES.md` | the ledger | — | the new row: *Fixed: a command that finishes long after the floor gave up on it no longer ends another command that is still running, takes a waiting sign down, or takes a working helper off the floor. It is recorded as a finished command with no known start.* |
| `fleet-reporter/README.md` | — | — | nothing found: `grep -n "sole_open\|lifo_tool_name\|matched by a guess" fleet-reporter/README.md` prints nothing at this commit. The builder re-runs it |
| `plan-16008-permission-wait.md` | the limit (`:68-71`), the match paragraph (`:423-426`), § 7.1's rows on a restart and another terminal (`:668-669`), § 7.2's guessed close (`:688`), ruling 4 item 4 (`:1011-1014`) | the guessed close is a stated limit | a dated note that card#16167 ends it, from its reporter version, for every close that names its call. The plan is a record; its text is not rewritten |
| `plan-16156-binding-survives-restart.md` | § 3.3's second row (`:229`), test R4 (`:462`) | a rule that spares only helpers loses the helper to a `sole_open` close | the same dated note: from this version that close is synthesized and the helper is kept; the row's other reason stands |
| `plan-16148-helper-comes-back.md` | — | — | nothing found: `grep -n "sole_open\|lifo_tool_name" docs/design/plan-16148-helper-comes-back.md` prints nothing. Its guesses are the server's, which this plan does not touch |

## 10. Questions that are the product owner's

**One, and the build waits on it.**

**What should the floor do when a command it had given up on finishes late, and something else is running
on that seat?**

*Why it is yours.* Card#16008's ruling 4 (register item `opq-1798576049-cf66`, 2026-12-30;
`plan-16008-permission-wait.md:1005-1014`) was asked about this guess as it affects the *needs a person*
sign: when the reporter no longer holds the id of a command that finishes, it guesses which open command
finished, and the sign can come down while a prompt is still on screen. You chose `Limits`: accept that as
a stated limit, with nothing built. The answer you declined, `Strict`, was that a finish matched only by a
guess never takes a sign down, and its stated cost was a sign that stays up after the person has answered,
until that agent's turn ends.

This plan narrows the limit you accepted to closes that carry no id. It does not reverse the ruling, and it
is not `Strict`:

- **What is new since the ruling.** What was known then was that the sign could come down early. This card
  found that the same guess also ends a command that is still running, makes a desk read *idle* under it,
  and takes a working helper off the floor.
- **Why `Strict`'s cost does not apply.** `Strict` kept the guess and stopped it from touching the sign, so
  a guess that was right left the sign up. The rule here removes the guess for a finish that names its
  command: that finish is matched to its own command or to none. The waiting command's own finish names it
  and is matched exactly, so the sign comes down when the person answers (driven: `r1_wait`,
  [§ 5](#5-the-server-and-the-desk-observed)). A sign still stays up to the turn's end in two cases: a
  command whose start carried no id and whose finish carries one, which no captured payload is
  ([§ 3.2](#32-the-rule-on-each-case), last row), and a waiting command dropped at the reporter's cap
  ([§ 4](#4-route-2-on-its-own-the-cap)).
- **What stands as you accepted it.** A finish that carries no id is still matched by the guess, and for it
  the limit is unchanged. No captured payload is one either.
- **The ruling's own example** began with a reporter restart, which at the time reaped every running
  command. Card#16156 ended that from reporter `0.11.6`; the routes that remain are in
  [§ 2.4](#24-how-a-close-comes-to-name-a-command-nobody-holds).

A seat cannot change what the operator accepted by itself.

| Answer | What happens | Example |
|---|---|---|
| **Build it** (recommended) | a late finish that names its command is recorded as a finished command with no known start, and nothing still open is touched. The limit you accepted remains for a finish that carries no id | A helper's command asks for approval. The person types `/clear` and approves twenty minutes later. *Today:* the helper leaves the floor at the approval and its later commands belong to nobody. *After:* the helper stays; the drill-down gains one finished command with no start |
| **Keep the limit** | today's behaviour stands for every late finish, and the documents go on stating it | The same twenty minutes: the helper leaves the floor at the approval. On the other routes a desk can read *idle* for as long as the command that was hit still runs, a *needs a person* sign can come down before the person answers, and the lobby can count a turn twice |

*How far the example is established.* What the reporter sends in it was driven both ways with written
hooks (`seq9`, [Appendix A.1](#a1-the-reporter-driven)). **That a harness keeps a helper's prompt on screen
across a `/clear`, so that a person can approve it afterwards, is UNVERIFIED**: no capture shows it. The
rule does not rest on that step: the traces of [§ 2.6](#26-the-defect-driven) reach the same guess by other
routes, and one of them (`never_opened`) involves no clock and no `/clear`.

*Recommendation: build it.* The rule is two lines on a path that an ordinary hook never reaches, it adds no
measurable work to the seat, and it makes the code do what three sections of the wire design already say it
does. What it gives up, all of it accepted in this plan:

- one case no captured payload produces ([§ 3.2](#32-the-rule-on-each-case), last row);
- a seat with more commands open than the reporter's cap, whose evicted command finishes and whose turn
  then ends before the reporter's next housekeeping pass, reads *unknown* where today it reads *idle*,
  until its next turn ([§ 4](#4-route-2-on-its-own-the-cap));
- on such a seat, a *needs a person* sign whose command was dropped at the cap stays up after the answer,
  until the turn ends or someone types in that terminal ([§ 4](#4-route-2-on-its-own-the-cap));
- the lobby's count of finished turns can rise by one where today it does not, as follows.

*A consequence to know.* When a late finish arrives and the server holds nothing open on that seat, the
desk reads *working* for an instant, and if it was *idle* the lobby counts one more finished turn. With
nothing open in the reporter either, that is today's behaviour and this plan leaves it. **The plan adds one
route to it.** A helper's command asks for approval; the person types `/clear`; the approval comes more
than an hour later. By then the server has closed the silent helper and the desk reads *idle*, while the
reporter still holds the helper. Today the late finish is guessed onto the helper and the count does not
move. After, it is recorded as a finished command with no start, and the lobby counts one finished turn
that did not happen. Both sides were driven, the server's once, in review, through the real ingest and fold; and
the route needs the same unverified harness step as the example above
([§ 13](#13-seen-and-left-alone)).

How the pull request's `Origin:` line is declared for a card the seat itself opened, and whether it needs a
`Design-approved:` line naming your answer, is the builder's to read in the rule that owns those values;
it was not read for this plan.

## 11. What was validated, and what was not

**Validated here**

- The defect, on both of the card's routes and on six more traces, by real hook invocations of the reporter
  at this commit in a private home ([§ 2.6](#26-the-defect-driven), A.1).
- The rule, by the same hooks against a scratch copy that differs by the two lines of
  [§ 3.1](#31-the-rule-stated-once) ([§ 3.2](#32-the-rule-on-each-case)). That is a measurement of the rule,
  not the build.
- What the server and the desk read for seven of those traces, before and after, through the real ingest and
  fold on a private database ([§ 5](#5-the-server-and-the-desk-observed), A.2).
- The cost figures of [§ 7](#7-the-reporters-cost-measured) (A.3).
- This seat's record of how closes were matched and how late the late ones were
  ([§ 2.5](#25-what-this-seats-own-record-shows), A.4).
- In review, once each, on the built reporter (2026-12-30): `capback`, and `seq9` with the approval at 70 minutes,
  through the real ingest and fold; the wait whose command the cap dropped, with real hooks
  ([§ 4](#4-route-2-on-its-own-the-cap), [§ 13](#13-seen-and-left-alone)).
- Which hook payloads carry a reference, from the fixtures; what each branch is for, from the commits and
  the decision row named in [§ 2.1](#21-the-match-branch-by-branch).
- Every `path:line` above was read at this commit while writing.

**UNVERIFIED**

| Item | What would verify it |
|---|---|
| That a real harness ever lets a `Stop` reap a main-agent command that then runs on (the card's route 1 as written). This seat's record has none | a capture of one; or `tombstone_ref` closes in a seat's spool whose reap was `reap_turn_boundary` on a `main`-scope call (A.4 prints the split) |
| Sequence 9 of [§ 6](#6-every-sequence-a-person-produces) as something a person can do: an approval twenty minutes after a `/clear`. The reporter's half is driven with written hooks (`seq9`); that the harness keeps a helper's prompt on screen across a `/clear` is not captured, and the trace with the approval at twenty minutes was not put through a server | a trace on an interactive seat that shows prompts; test L3 covers the reporter's half |
| That the three accepted outcomes stay as they were seen in review ([§ 4](#4-route-2-on-its-own-the-cap), [§ 13](#13-seen-and-left-alone)): no test in the suite drives the server's half of the first and the last, or the standing wait at the cap | a feature test folding `capback`'s events, and `seq9`'s at 70 minutes with the sweep run past the helper's ceiling; a reporter case for the wait |
| That the desk reads *idle* just before the late pair on the route of [§ 13](#13-seen-and-left-alone), first item. The review's rig sent no heartbeats, so its desk read *offline* there; and that a guessed close of the helper's launch moves nothing on the server is read from the lines cited there, not run | `seq9`'s two spools at 70 minutes through A.2's method, with heartbeats and the sweep, reading the transitions |
| That no real harness sends `tool_use_id` on a finish and not on its start, or a different one ([§ 3.2](#32-the-rule-on-each-case), last row) | on any seat: `close_ref_unheld` rising with every close while `harness_ref` falls, and desks reading *unknown* at each turn's end |
| Which existing suite cases pass today on a guessed match | one run of the whole reporter suite against the built reporter ([§ 8](#8-the-build)) |
| The server's orphan timeout closing an evicted call's row, and a browser drawing any state in [§ 5](#5-the-server-and-the-desk-observed) | the first: `Sweep::orphanCloses()` (`app/Sweep/Sweep.php:289`) driven past `ORPHAN_ORDINARY_MS` on `cap66`'s events. The second: a browser check on the built change |
| Routes c and f of [§ 2.4](#24-how-a-close-comes-to-name-a-command-nobody-holds) (the tombstone cap, the session cap). Read, not driven. They reach the same two lines | a trace with more reaps than `K.TOMBSTONES` inside 15 minutes; one with 17 sessions |
| The built reporter's cost | A.3 on the build; the limit is in [§ 7](#7-the-reporters-cost-measured) |

**What could falsify the design, and the check for each**

| Hazard | The check |
|---|---|
| A close that should match is turned away | L8 (a) to (d); every existing case of the suite that closes a call |
| A late close still reaches a running call by some other path | L1 to L7, on the index after the late close and on the running call's own match |
| The synthesized pair disturbs the desk, the wait or the helper on the server | S1 (a) to (c) |
| The harness changes which hooks carry the id | `close_ref_unheld` on the heartbeat, with the fleet's share of `harness_ref`, which `EVENT-SCHEMA.md:5126-5129` already names as the live check |
| An ordinary hook gets slower | A.3 on the build |

**Deliberately not defended**

- **A close with no reference whose own call is gone.** It can still be matched to another call. Nothing in
  the payload can prevent it, and it needs a harness that omits the id, which no capture shows.
- **The evicted call's own record** ([§ 4](#4-route-2-on-its-own-the-cap)): its row on the server, and its
  return to the reporter's index when the open calls fit under the cap again, which can end a turn *unknown*
  that today ends *idle*; and a wait on a person that recorded it, which stands until the turn ends or someone
  types in that terminal.
- **A finished turn the lobby counts for a synthesized pair at an idle desk**, on the route this plan adds
  ([§ 13](#13-seen-and-left-alone), first item). The count is the server's reading of a pair it has always
  been sent when a start was lost; changing that reading is a server change.
- **Two rows for one command** after a reap and a late finish. The reporter cannot name the first row once
  the tombstone is gone, and [§ 3.4](#34-rejected-alternatives) says what building that would take.

## 12. Conditions that cross a boundary

| Condition | Which end declares it | Which end checks it | What neither can verify |
|---|---|---|---|
| From this version, a `tool.end` from a tool hook with `match` `sole_open` or `lifo_tool_name` is a close that carried no reference | the reporter (`EVENT-SCHEMA.md` § 8.2); the heartbeat carries the version | nobody on the server. No fold rule reads the difference | whether an event already stored came from a guess that was wrong |
| A synthesized pair that follows a reap is the same real command as the reaped row | nobody. The pair carries the close's reference; the reaped row holds the same one | nobody: the fold does not compare them | — until a server rule is built on it ([§ 3.4](#34-rejected-alternatives)) |
| The harness sends one `tool_use_id` on a call's start and finish | the harness; the fixtures record it | the reporter, by matching; `close_ref_unheld` and the `match` distribution show a break | what a future harness version sends |
| The events S1 folds have the shape an updated reporter sends | the reporter's L1, L3 and L4, which assert that shape on the spool | nobody mechanically: S1's events are written by hand | that the two stay alike. A reporter change that alters the shape reds an L test, and the person changing it is the check on S1 |
| A seat is on this version | the seat's operator, by updating | the site's *reporter outdated* notice (`SchemaVersions::CURRENT_REPORTER_VERSION`) | — |

## 13. Seen and left alone

Reported to the card's owner, not changed here.

- **A synthesized pair at an idle desk counts as a finished turn.** Observed in [§ 5](#5-the-server-and-the-desk-observed):
  the pair's start makes the desk *working* and its end makes it *idle* again, and the lobby counts
  *working* to *idle* (`app/Read/Headlines.php:39-40`). It needs a late close with nothing open and a clean
  turn before it; this seat's record holds no synthesized pair at all. **This plan adds one route to it.**
  Every pair the plan adds arrives while something else is open in the reporter's index, but the desk and
  the lobby read the server's ledger, and the two can differ. The route: a helper is out and the main
  agent's turn ends cleanly; the helper's command asks for approval; the person types `/clear`; the
  approval comes more than 60 minutes after that command started. The `session.end` closes the command and
  zeroes the count of background tasks (`app/Fold/Projector.php:313`), the sweep closes the carried
  helper's row at its ceiling (`app/Sweep/Sweep.php:289`, on the due time `ORPHAN_DISPATCH_MS` set), and
  the desk reads *idle*, while the reporter still holds the launch. Today the approval's close ends that
  launch by `sole_open`, a `tool.end` for a row the server has already closed. After, it is a synthesized
  pair: *idle*, *working*, *idle*, and one more finished turn in the lobby. The reporter's half is driven
  with the approval at 20 and at 70 minutes (`seq9`); the server's half was driven once in review at 70
  minutes, through the real ingest and fold, and added exactly one finished turn to the lobby's count. That rig
  sent no heartbeats, so its desk read *offline* and not *idle* just before the pair. No test in the suite
  drives it, and that a harness keeps the prompt up across a `/clear` is not captured.
- **Past the cap, the oldest entry is dropped in silence, and it can be a helper's launch.** `capIndex()`
  (`:2043`) drops by age and sends nothing. A seat with enough helpers out, each with a command open, reaches
  the cap, and the entries dropped first are the launches. Read from the code, not driven.
- **`open_call_index_overflow` counts folds, not evictions.** Each hook's fold re-drops the same entries
  until the flusher's snapshot moves past them: driven with 66 open and no flusher, a handful of hooks
  counted four or five (`cap66`).
- **A synthesized call writes a `close` record the fold ignores.** `closeFromHook()` journals a close for an
  id that was never opened (`:3157`), 138 bytes that nothing reads.
- **A background launch whose start was missed can re-bind another helper's launch**, today: the guess picks
  a launch, and `keepLaunchedOpen()` binds it to the new helper (`:3199-3202`, `:3108-3113`). Read, not
  driven. The rule in this plan removes it, since a synthesized entry is never a launch.
- **The two items card#16008 carried to the next reporter change are both settled at this commit**, by
  PupFuzz/mezzanine#851: § 8.2 no longer says the counts stay exact once the finished call is not held
  (`grep -n "stay exact" docs/design/EVENT-SCHEMA.md` prints the one line about a call that is still held),
  and `grep -n "closed by its own hook" fleet-reporter/fleet-reporter.js` prints nothing. The build of this
  plan owes neither.
- **Late closes that cross a `/clear`** (80 of the 96 in [§ 2.5](#25-what-this-seats-own-record-shows)) arrive
  under the new session's id for a call opened in the old one. The server refuses those as corrections
  (`app/Fold/Projector.php:781-800`, `late_close_cross_session`), so a helper's command that ran on across a
  `/clear` and completed stays *aborted* in the record. The refusal is read from the code and the count from
  the spool; the pair was not driven through a server. Whether that exclusion, written for the kill a
  `/clear` causes, should apply to a helper's command that was not killed was not looked into.

---

## Appendix A — the measurements

All of it ran in a scratch folder under a private `HOME`, with `FLEET_REPORTER_CONFIG` naming a config of
three keys (`seat_id`, an absolute `spool_dir`, `enabled: true`) and no site, so nothing was sent anywhere.
A `flusher.lock` dated on the pinned clock was written before each hook, so no hook started a flusher; the
only flusher was one one-pass run (`FLEET_REPORTER_ONE_PASS=1`) in `restart14`, which exits by itself. No
installer was run and the seat's live reporter was not touched.

### A.1 The reporter, driven

Each hook is `node fleet-reporter.js hook <Name>` with the payload on standard input and
`FLEET_REPORTER_NOW_MS` set to the trace's instant (`FLEET_REPORTER_BOOT_MS=0`). Run once against the
reporter at this commit and once against the scratch copy. `pre(X)` is a `PreToolUse` for `Bash` with
`tool_use_id` X; `post(X)` its `PostToolUse`; `stop` a `Stop` with an empty `background_tasks` unless given.
Times are from the trace's start.

| Trace | Hooks |
|---|---|
| `r1_16` | `SessionStart`; `UserPromptSubmit`; pre(A) at 2 s; stop at 3 s; `UserPromptSubmit`, pre(B) just before 16 min; post(A) at 16 min 3 s; stop one second later; post(B) a minute after that |
| `r1_14` | the same with 14 minutes |
| `r1_lifo` | as `r1_16` to the reap; at 16 min pre(B), pre(C); post(A); post(C); post(B); stop |
| `helper` | pre(A); pre(D) for `Agent`; `SubagentStart` (`agent_id` X); post(D) with `tool_response: {status: "async_launched", agentId: X}`; stop listing X as a background task; post(A) at 16 min; a pre and post of B under `agent_id` X; `SubagentStop` (X) |
| `r1_wait` | as `r1_16`, with a `Notification` (`notification_type: permission_prompt`) after pre(B); post(A); post(B) two minutes later; stop |
| `two_terminals` | two `SessionStart`s; in session 1 pre(A), stop; at 16 min in session 2 `UserPromptSubmit`, pre(B); post(A) in session 1; post(B) and stop in session 2 |
| `never_opened` | pre(B); post(A) for a reference never opened; post(B); stop |
| `none_open` | pre(A); stop; post(A) at 16 min |
| `noref`, `noref_two`, `open_noref_close_ref` | the payloads with `tool_use_id` left out as the name says |
| `restart14` | pre(A); stop; a one-pass flusher at 5 min; pre(B) at 13 min; post(A) at 14 min; post(B); stop |
| `cap66` | 66 pres, `c00` to `c65`; post(`c00`) a minute later; post(`c65`) |
| `capback` | the 66 pres; post(`c00`); post(`c65`) down to post(`c01`); stop. No flusher pass |
| `capsnap` | the same with a one-pass flusher after the 66 pres |
| `seq9` | pre(D) for `Agent`; `SubagentStart` (X); post(D) launched; stop listing X; pre(A) under `agent_id` X; a `Notification` (`permission_prompt`); `SessionEnd` (`reason: clear`); `SessionStart` (`source: clear`) for a new session; in it, post(A) under X at 20 min, a pre and post of B under X, `SubagentStop` (X). Run again with post(A) at 70 min |

What was read: each event's kind and its `match`, `outcome`, `close_source`, `aborted_call_ids` and
`open_calls_at_end` from the spool; the open entries from the index journal; the two counters from the
counter sink.

### A.2 The server, driven

A private MariaDB, socket only, under the scratch folder; in the tree, a copy of the dependencies (`vendor`,
from a checkout with the same lock file) and a `.env` naming that socket, both removed afterwards. A test class kept in the scratch folder and never committed, extending the
suite's `FoldTestCase`: for each event of a trace's spool, in order, it sets the server's clock to the
event's own time, posts the event alone through `deliver()` (the real ingest route), runs `fold()`, and
records `seat_state.render_state`, `open_calls`, whether `open_attention_ref` is set, and the count of open
helper rows in `calls`. At the end it prints the `calls` rows, the transitions, `Headlines::build()` and the
`late_completion` counter. For the out-of-contact row it runs the sweep 40 minutes after B's start
(`sweepAt()`) and posts the remaining events after it. Run under the host's lock for heavy work, one trace a
hold.

### A.3 The cost

Two private homes, one for each copy. Each is opened with a session, a prompt and one command left running.
Then 30 rounds, the order of the two copies alternating by round; in each round, for each copy: a
`PreToolUse` and a timed `PostToolUse` with the same reference (the ordinary close), then a timed
`PostToolUse` for a reference never opened. Today's copy closes the running command by a guess at that
point, so it is opened again before the next round. Wall time is `time.perf_counter_ns()` around the whole
process; bytes are the growth of the spool's hour buckets and of the index journal across the timed hook.
Node `v22`, Linux, load average printed with the result.

### A.4 This seat's record

Over the spool's hour buckets (`<spool>/*.jsonl`, each line `{"v":1,"t":…,"e":<event>}`), read only: for
every `tool.end`, count by (`match`, `close_source`); for every `tool.end` with `match: tombstone_ref`, find
the `tool.end` with `match: reap` for the same `call_id`, and take the difference of their `event_time`s,
the reap's `close_source` and `abort_reason`, the `agent_scope` of the call's `tool.start`, and whether the
two events carry the same `session_id`. The figures of [§ 2.5](#25-what-this-seats-own-record-shows) are
that tally over the buckets named there; a later reading holds different buckets.
