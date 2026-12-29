# card#16008 — a wait for a person stays up until the agent that asked has moved on

**Status: a design, not yet approved. Nothing here is built.** It decides how the reporter and the server
end a `blocked` state, and it amends `EVENT-SCHEMA.md § 6.12` and `§ 6.13` and `FLEET-STATE.md § 4.4` in the
pull requests that build it ([§ 8](#8-the-build-in-small-pull-requests)), never here. This revision applies
a design review's findings: what a second ask does ([§ 5.1](#51-the-reporter)), and what a prompt the
harness submits by itself does, which is left to the owner as decision 4
([§ 9](#9-decisions-only-the-product-owner-can-make)) because nothing on this seat can measure it.

Read at `dev` `73fc6b60`. Every line number below is that commit's.

---

## 1. What the product should do

In a viewer's words, before any mechanism:

1. **A desk that says "needs a person" keeps saying it for as long as a prompt is waiting on that seat.**
   The tab title count, the header count, the pennant and the alert all read one fact, and that fact must
   not go away because some other command on the seat finished.
2. **It stops saying it when the person answers,** or when the agent that asked has plainly gone on to
   something else.
3. **When the seat cannot tell which of several agents asked, it errs towards still showing the wait,** and
   for a short, bounded time: minutes at most, never hours. A person who walks over and finds the prompt
   already answered has lost a moment. A person who is told nobody needs them while an agent sits stopped
   has lost the agent's time for as long as they stay away, and that is the error this card is about.

Rule 3 is a product choice and is put to the owner in [§ 9](#9-decisions-only-the-product-owner-can-make).

---

## 2. What happens today

### 2.1 The code

| What | Where | What it does |
|---|---|---|
| The request opens | `fleet-reporter/fleet-reporter.js:3307-3323`, `openAttention()` | records `call_id` only when exactly one call is open in the session, else `null`; one request per session, a second is dropped and counted |
| A command closing ends it | `fleet-reporter.js:3302-3305`, `grantOnClose()`, called at `:3078`, `:3094`, `:3146` | resolves `granted` when the closing call is the request's `call_id`, **or when the request's `call_id` is `null`, for any call of the session** |
| A second ask is dropped | `:3308` | while a request is open, a second notification in the session is counted `attention_request_duplicate` and changes nothing, so the request knows nothing about the second prompt |
| Every prompt ends it | `:2944`, on every `UserPromptSubmit` | resolves `human_input`. **The harness submits prompts of its own**: a background helper's result reaches its parent as a `UserPromptSubmit` (`EVENT-SCHEMA.md § 8.5`, line 5500, MEASURED at 2.1.311). The handler reads nothing that tells the two apart |
| The other reporter exits | `:3274` (`PermissionDenied`, `denied`), `:2705` (session end) | unchanged by this plan |
| The server ends it too | `server/app/Fold/Projector.php:87-89` (`SEAT_ACTIVITY_KINDS`), `:162-164`, `:400-414` (`resolveOnSeatActivity()`) | any `turn.start`, `turn.end`, `tool.end`, `session.end` of the request's session stamped after it, or a `session.start` of any session on the seat, resolves it `seat_activity`. **It reads no `call_id` at all** |
| The documents that chose this | `EVENT-SCHEMA.md § 6.13`, third row of the resolution table (line 3641) and *Why the second row exists* (3663-3669); `FLEET-STATE.md § 4.4`, the activity exit row (line 688) | the reporter's rule exists so `granted` stays reachable when the call is unknown; the server's is the operator's ruling of 2026-09-14, *"assume agent is stuck until it gets another status update from that agent"* |

So two independent rules each clear the wait on a command that is not the one waiting, and both also
clear it on a prompt nobody typed. Fixing one alone
changes nothing a viewer sees: with the reporter fixed the server still clears on the other command's
`tool.end`, and with the server fixed the reporter still sends `attention.resolved(granted)`.

### 2.2 What each hook payload carries

Read from `fleet-reporter/fixtures/hooks/*.json` (print the key sets with
`python3 -c "import json,glob;[print(f.split('/')[-1],[sorted(s) for s in json.load(open(f))['shapes']]) for f in sorted(glob.glob('fleet-reporter/fixtures/hooks/*.json'))]"`)
and from the harness's hook reference, read at its source on 2026-12-28 (`code.claude.com/docs/en/hooks`):

| Hook | Names a tool call? | Names the agent it fired in? | Basis |
|---|---|---|---|
| `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | yes, `tool_use_id` | yes, `agent_id` when a helper made the call | captured fixtures; one `PreToolUse` shape carries `agent_id` |
| `Notification` | **no**: `message`, `notification_type`, optional `title`, and the common fields | **not known**. The reference lists `agent_id` among fields a hook carries when it fires inside a helper, and says so in terms only for tool events | the fixture is a `docs-cited-stub`, not a capture; `EVENT-SCHEMA.md § 6.0` (line 2346) says a notification cannot be driven without an interactive screen |
| `PermissionRequest` | **no**: `tool_name`, `tool_input`, `permission_suggestions`, and the reference says *"without `tool_use_id`"* | not known | no fixture. Not subscribed, and must stay so: registering it brings prompts back on a seat set to run without them (`§ 6.12`, card#15526) |
| `PermissionDenied` | yes, `tool_use_id` | not known | `docs-cited-stub`. Auto mode's denial only; a person's "no" fires nothing |
| `Stop`, `SubagentStop` | no | `SubagentStop` carries `agent_id` | captured |
| `UserPromptSubmit` | no | no | captured, from a headless run: `cwd`, `hook_event_name`, `permission_mode`, `prompt`, `prompt_id`, `session_id`, `transcript_path`. **No `source` key.** `EVENT-SCHEMA.md § 6.0` (line 2354) lists `source` with a `system` member from the harness's payload schema, DOCS-CITED and deliberately not read. No captured payload on this seat carries it, and none is of a prompt the harness submitted |

Two more facts from the same reference that this plan leans on:

- The `permission_prompt` notification fires only after the prompt has waited about six seconds, and not
  at all when it is answered sooner (already in `§ 6.0`, line 2345).
- `PostToolUse.duration_ms` *"excludes time spent in permission prompts and PreToolUse hooks"*.

**So no payload lets a request learn its call when it is asked.** The first fix the card names is not
available in its exact form. What may be available is the agent: [§ 3](#3-the-route-through-a-helper).

### 2.3 What this seat's own record shows

`python3 wait-sample.py <spool_dir>` — the script is [Appendix A](#appendix-a--the-sample); it reads the
reporter's spooled events, prints counts and percentiles only, and reads no configuration. Run on this
seat's spool on 2026-12-29, covering 2026-12-21 09:00 to 2026-12-29 00:27 UTC. The spool drops its oldest
hour as it goes, so a later run prints nearby figures and not these:

| Question | Printed |
|---|---|
| How many attention events are on the spool | none of either kind. This seat runs without prompts, so nothing here was observed on a real wait |
| How often is more than one command open | of 24939 non-dispatch commands, 16569 started with at least one other open in the session. A `null` `call_id` would be the usual case here, not the rare one |
| Do a helper's commands arrive under the parent's session | yes: all 62 sessions that carry a helper's command carry the main agent's too |
| Does every command report its own close | no. 24638 non-dispatch commands closed by their own hook (median life 2.5 s, 90th percentile 171 s, longest 513 s). 288 closed only by a reap, having sent no close of their own; the 217 closed at a turn's end lived a median of 181 s and up to 15932 s |
| How long would *"until every command open when it was asked has closed"* keep a wait up | taking each command open 6 s or more as the one that asked (9252): 7412 had another command open at that moment, and the last of those closed a median of 409 s later, 10079 s at the 90th percentile. Counting only others that reported their own close: median 117 s, 90th 177 s, longest 459 s |
| Does one agent open a command while an earlier one of its own has been open 6 s or more | of 4737 main-agent commands, 1045 stayed open 6 s or more and reported their own close; during 5 of those another main-agent command opened 6 s or more in (`Read` during `Read` twice, `Read` during `ToolSearch`, `ToolSearch` during `Bash`, `Read` during `Bash`) |
| How many prompts follow a helper finishing | of 1147 prompts, 329 came within 3 s after a helper's `SubagentStop` close, and 138 of those with another helper still out. That a prompt so timed was submitted by the harness is inferred from the timing; the wire does not say |
| Is "wall time minus the harness's duration" small when nobody is prompted | no. Over 24638 commands: median 0.90 s, 90th percentile 7.7 s, longest 154 s; 3084 commands show 6 s or more. This host runs loaded, and other hooks run before each command |

A command that never reports its close is ordinary on a seat with guard hooks: a `PreToolUse` hook that
blocks a command, or the permission layer refusing one, fires `PreToolUse` and then nothing
(`EVENT-SCHEMA.md § 6.0`, the *refused by the permission layer* row, MEASURED). The ledger keeps it open until
its agent's turn ends.

**The harness's own record tells a typed prompt from one it submitted.** Read from the 40 most recently
written session transcripts on this seat, key names and three scalar values only: 248 prompt rows open with
a task notification, and every one carries `promptSource: "system"` and `origin.kind: "task-notification"`;
the 139 rows with `origin.kind: "human"` carry `promptSource` `typed` or `queued`. That is the transcript,
not the hook payload. Whether the payload's `source` says the same at this build is **not measured**: this
seat holds no captured `UserPromptSubmit` payload beyond the fixture, and taking one means running a session.

---

## 3. The route through a helper

The card's second route: an agent has two helpers out, helper A's command asks for permission, helper B's
command finishes. It rests on a link the card calls unverified.

**What is settled.**

- A helper's tool hooks arrive under the parent's `session_id`, carrying the helper's `agent_id` (the
  captured `PreToolUse` fixture, and the sample's 62 of 62). The reporter files those calls under the
  parent's session (`fleet-reporter.js:3018-3019`), so they are in the set `openAttention()` counts.
- A helper's prompt is shown to the person. The harness's helper reference (`code.claude.com/docs/en/sub-agents`,
  read 2026-12-28, summarised here and not quoted) says a foreground helper's permission prompts pass through
  to the person, and a background helper's surface in the main session under the helper's name. So a
  background helper can wait on a person **after its parent's turn has ended**.

**What is left open, and it is two questions.**

1. Does the `permission_prompt` notification for a helper's prompt fire at all, and under the parent's
   `session_id`? The reporter opens a request for whatever session the notification names
   (`fleet-reporter.js:3277-3281`), so if it fires there, route 2 is real.
2. Does that payload carry the helper's `agent_id`? If it does, the request can know exactly which agent
   asked.

Nothing on this host can answer either: the spool holds no attention event, the installed harness bundle
(2.1.358) does not expose readable source for the call site, and a prompt cannot be produced without a
person at an interactive screen.

**How to measure it.** On a seat that prompts, wire `tools/at1-kill-vs-complete/capture.py` beside the
reporter on `Notification` and `UserPromptSubmit` (it writes the raw payload to a file and prints nothing). In an interactive
session with the default permission mode, ask the agent to start two helpers, one running a command that
needs approval and one running `sleep 30`. Leave the prompt unanswered for fifteen seconds, then approve it.
Read from the capture, for the `permission_prompt` line: whether one exists, whether its `session_id` is the
parent's, and whether `agent_id` is among its keys. **And for decision 4:** start both helpers in the
background, so the `sleep 30` helper finishes while the other's prompt is still unanswered. Read whether a
`UserPromptSubmit` arrives while the prompt is up or only after it is answered, whether it carries a
`source` key and with what value, and the same key and value on a prompt typed by hand. Keep the key names
and those answers; delete the capture, which holds prompt text. About fifteen minutes of a person's time
([§ 9](#9-decisions-only-the-product-owner-can-make), decision 3).

**The design below is correct under every answer**, and the reporter counts which answer real seats give
([§ 5.4](#54-what-the-reporter-counts)). The answer changes only how long a wait may over-show.

---

## 4. The candidate fixes

"Asker" is the command whose prompt is waiting. "Sibling" is any other command open on the session.

| | Fix | The mechanism it turns on | Gets right | Gets wrong, or costs |
|---|---|---|---|---|
| A | **The request learns its call when asked** (the card's first) | a payload field naming the tool call | everything | no such field exists on `Notification` or `PermissionRequest` ([§ 2.2](#22-what-each-hook-payload-carries)). Matching the notification's `message` text to a tool is the classifier `§ 6.12` forbids. **Not available** |
| B | **Stay open until every command open when it was asked has closed** (the card's second) | the ledger's open set at the ask | both of the card's routes; never clears while the asker waits | a sibling that never reports its close holds the wait up until its agent's turn ends. On this seat that is a median of 409 s and 10079 s at the 90th percentile ([§ 2.3](#23-what-this-seats-own-record-shows)). **A wait that shows for hours after it was answered is a different defect, and a more frequent one** |
| C | **Tell the asker by its timing**: a command whose run began after the ask is the one that was waiting | `PostToolUse.duration_ms` excludes prompt time, so close time minus duration is when it began to run | would clear at the exact moment the asker finishes | rests on a figure that is not what the reference says on this host: 3084 of 24638 commands show 6 s or more of "not running" with no prompt anywhere ([§ 2.3](#23-what-this-seats-own-record-shows)). A sibling would be taken for the asker and the wait cleared early. **Rejected on the measurement** |
| D | **Subscribe a hook that knows more** | `PermissionRequest` (tool name and input), or `PostToolBatch` (every call of a finished batch) | `PostToolBatch` would say exactly when an agent's batch is done | `PermissionRequest` changes the seat it watches (card#15526). `PostToolBatch` is one more process start per batch on every seat, about 0.4 s of processor time each (`plan-15513-light-hook.md`, its measured table), and its payload carries every tool's output for the reporter to read past. **Rejected on cost**: the reporter is never a compute burden |
| E | **Fix the server only** | drop `tool.end` from the server's exit | nothing by itself | the reporter still sends `granted` early. The server also cannot do better alone: the wire carries `agent_scope` as `main` or `subagent` and no helper identity |
| **F** | **The request waits on agents, not on calls** (recommended) | the reporter already knows which agent opened each call (`agent_scope_id`). The request records each agent that had a command open at the ask, and an agent drops out when it shows it is not the one waiting | both card routes; a sibling that never closes; a helper waiting after its parent's turn ended; a person's refusal | may over-show for as long as another agent's command stays open, bounded by that command; sequence 12 still clears early, and sequence 14 until decision 4 is answered ([§ 5.3](#53-sequences)) |

### Why F

One agent runs one thing at a time: it issues a batch of commands, waits for all of them, then thinks and
issues the next. So an agent that is waiting on a prompt cannot start a new command, and cannot end its turn.
Those two events, and all of its commands closing, are each proof that **this agent** is not the one
waiting. No timing figure and no new hook is needed, and a command that never reports its close stops
mattering the moment its agent starts the next one.

B is F with the agent boundary thrown away, which is why B stalls on another agent's dead command. A is F
with one agent in the set, and F becomes A wherever the harness names the agent
([§ 3](#3-the-route-through-a-helper), question 2).

---

## 5. The design

### 5.1 The reporter

**At the ask** (`openAttention()`), the request records `waits`: for each agent with one or more
non-dispatch commands open in the session, that agent's key (its `agent_id`, or `main`) and the ids of those
commands.

- A dispatch call is left out: its helper's own commands stand for it, and a dispatch whose helper is
  running has already been allowed to run. That reason does not cover a dispatch that is itself waiting for
  approval, and it is left out too, as a stated limit ([§ 5.5](#55-every-request-against-every-exit), row 3).
  Recording unbound dispatches instead would hold a wait for a helper's whole run wherever the reporter
  could not bind a helper to its dispatch, which is the usual case for several helpers of one type
  (`agent_bind_ambiguous`, `fleet-reporter.js:3178-3179`).
- If the payload carries an `agent_id`, only that agent is recorded.
- If exactly one call of any kind is open, it is recorded alone under its agent, and `call_id` names it as
  today. It ends differently from today in one way: today only that call's close or a prompt resolves the
  request, and here the agent starting another command or ending its turn resolves it too (sequence 6).
- If nothing qualifies, the request records one agent **with no commands**: the agent the payload names,
  else `main`. This is a request with no command behind it (`input_awaited` between commands, or a session
  with only dispatches open). Such an agent has no commands to close, so it drops out only by the second and
  third events below. A request never has an empty `waits` at the ask, so it always has an exit of its own:
  the person answers, the agent replies in text and its turn ends, and the request resolves there
  (sequence 16).
- Two requests keep today's rule, the session's next command that closes other than `aborted`: one opened
  by the `PermissionRequest` hook from an earlier version's settings entry, because that hook's order
  against its command's `PreToolUse` is not documented and the command's own opening would read as the
  agent moving on; and one read from an older snapshot, which has no `waits`.

**An agent drops out of `waits`** when any of these arrives after the ask:

| Event | Hook | Why it proves the agent is not waiting |
|---|---|---|
| each of its recorded commands has closed by its own hook, where it has any | `PostToolUse`, `PostToolUseFailure`, and the two other sites that call `grantOnClose()` today | its whole batch came back |
| it opens a new command | `PreToolUse` carrying that agent's `agent_id`, or none for `main` | a waiting agent cannot issue one |
| its turn ends | `Stop` or `StopFailure` for `main`; `SubagentStop` for a helper; or its parent's `Stop` reaping the helper's dispatch, the existing backstop for a `SubagentStop` that never arrives (`turnReapScope()`, `fleet-reporter.js:2593-2602`) | a waiting agent's turn cannot end |

**The request resolves when `waits` is empty.** It resolves `granted` if any recorded command of any agent
closed by its own hook, other than `aborted`, since the ask: a command ran, which is what today's third row
already calls `granted`. Otherwise no recorded command ran and the agents moved on regardless, which is a
person refusing or dismissing the prompt: `human_input`. Both carry `resolution_source: call_close`. No
enum gains a member ([§ 6](#6-compatibility)).

A `PermissionDenied` and the session ending resolve the request as today. **What a prompt does is decision
4** ([§ 9](#9-decisions-only-the-product-owner-can-make)); until it is answered a prompt resolves the request
as today, and sequence 14 stays wrong.

**A second ask while a request is open joins it.** Today it is dropped, so a second prompt whose command
opened after the first ask is unknown to the request, and answering the first clears the desk. Instead the
second notification adds to `waits` exactly what a first ask would record at that moment: the named agent
with its open commands, or every agent with a non-dispatch command open, an agent already recorded gaining
any command it has opened since. An agent that had dropped out comes back if it has a command open. A
command that has already closed is never added. Nothing is sent: one request stays on the wire, with its
first `request_id`, `call_id` and `open_calls`, and `attention_request_duplicate` still counts the second
ask. This is the ask-time rule run again, not a new one.

**What does not move `waits`:** a reap the reporter infers (the flusher's restart reap, the orphan ceiling,
the session cap's eviction). A reporter restart under a waiting prompt must not clear it, the rule
`Projector::isReporterInference()` already holds on the server side.

**State.** `waits` and a `ran` flag ride the request's record in the index and the snapshot
(`fleet-reporter.js:4725`), and the `attention_open` journal record carries the first `waits`. A hook never
writes the set back: `EVENT-SCHEMA.md § 8.2` forbids a hook a read-modify-write of the index. A hook
appends **what it saw**, and the fold derives the set:

- `attention_drop`: a command that closed (with whether it ran), or an agent that opened a command or ended
  its turn, with the hook's clock;
- `attention_join`: what a second ask adds, with the hook's clock.

Both carry the `request_id`, and a record for a request the fold does not hold open is ignored. The fold
reads them as a set: `waits` is everything the opening record and the joins named, less every command a
drop named, less every agent whose drop is later than the record that named it. So a join applied after a
drop of one of its commands does not bring that command back, and the result does not depend on the order
the records sit in the journal.

**Where order still matters, and what closes it.** A hook folds the index before it takes any lock
(`interpretHook()`, `fleet-reporter.js:3493-3505`), so it can decide on a view that lacks a record another
hook is about to append. Decided on that view, a wait can clear **early**: the request waits on A alone, A's
closing hook folds, a second ask's join lands, and A's hook resolves a request that now also waits on C. Two
decisions are therefore made under the seat's write lock, which a hook already takes at its first emit
(`withSeatWriter()`, `:2313-2320`), after reading the journal again:

- resolving a request because `waits` came out empty;
- a second ask choosing between joining an open request and opening a new one.

A join that loses the lock to a resolution finds no request and opens a new one, which is the right outcome.
Drops are appended without the lock. Two closing hooks that each miss the other's drop can both leave the
request standing; the session's next hook folds it empty and resolves it, a late clear.

**What this costs.** While no request is open, nothing: no lock and no second read, on any hook. With one
open, a hook that would resolve it, and every ask, reads the journal a second time under a lock it was about
to take anyway. A hook's fold and payload work together were measured at a median of 20.9 ms on a loaded host (the comment
at `fleet-reporter.js:2298-2302`), so the second read is under that. An ask or a resolution happens a few times a day on a seat that prompts and
never on one that does not. Pull request 1 measures it with the rest. A request waits on at most the index's
64 open calls.

`grantOnClose()` is replaced by one function called from the sites above. It is the only place that decides
a command-based resolution.

### 5.2 The server

`SEAT_ACTIVITY_KINDS` loses `tool.end` and `turn.end` and keeps `session.start` and `session.end`, and
`turn.start` for now. The server stops inferring from commands: it has no helper identity to infer with, and the
reporter now sends a resolution for every command-based exit, the refused prompt included, which today only
the server's `turn.end` rule clears.

What the server keeps is what no reporter can send: a harness killed while waiting (the seat's next
`session.start`) and a session ending. `turn.start` stays in the set until decision 4 is answered; the
wire's `turn.start` carries nothing about who submitted the prompt, so the server cannot tell either, and
under that decision's recommended answer it leaves the set too.

`isReporterInference()`'s `tool.end` arm then guards a kind that is no longer in the set, and is removed
with it. Its `session.end` arm stays.

### 5.3 Sequences

| # | Sequence | Today | With F |
|---|---|---|---|
| 1 | one command asks; granted; it closes | cleared at its close | the same |
| 2 | card route 1: an agent starts two commands, the first asks, the second finishes | **cleared while waiting** | stays up; cleared when the first closes |
| 3 | card route 2: helper A's command asks, helper B's finishes | **cleared while waiting** | B drops out, A remains; stays up |
| 4 | as 3, A is granted and closes while B's command runs another two minutes | cleared early at B's first close | **stays up until B's command closes or B starts another**: the over-show. None if the payload names A |
| 5 | an agent has a blocked command that never closed, then asks on a new one; granted | cleared at any close | cleared when the agent starts its next command or ends its turn, which follows the granted command finishing and not the grant |
| 6 | a person refuses; the agent carries on | reporter holds it; server clears at the next `tool.end` | cleared `human_input` at the agent's next command |
| 7 | a person refuses; the agent stops and the person types | `human_input` at the prompt | the same until decision 4 is answered; then sequence 15 |
| 8 | a person dismisses one command of a background helper; the helper carries on | cleared at any close | cleared at that helper's next command |
| 9 | a background helper asks; the parent's turn ends | server clears at `turn.end`, **while waiting** | `main` drops out, the helper remains; stays up |
| 10 | the reporter restarts under a waiting prompt | stays up | stays up |
| 11 | the harness is killed while waiting | cleared at the seat's next session | the same |
| 12 | **an agent opens a command 6 s or more after an earlier one of its own that is still waiting on its prompt** | cleared when that command closes | **cleared when it opens: still early.** A command opened that late into an earlier one in 5 of the 1045 main-agent commands that stayed open 6 s or more here, cause not established ([§ 7](#7-what-could-falsify-this-and-what-is-not-defended)) |
| 13 | helper A asks; helper B starts a command after that and it asks too; A is approved | the second ask is dropped; **cleared at A's close while B waits** | the second ask adds B's command; A drops out, B remains; stays up |
| 14 | helper A asks; background helper B finishes and the harness submits B's result to the parent as a prompt | **cleared `human_input` while A waits**, by the reporter and by the server's `turn.start` | **decision 4.** As recommended there: the prompt changes nothing, A remains, stays up. Until it is answered: as today |
| 16 | the agent asks for input with no command open; the person answers; the agent replies in text and stops | reporter holds it until a later command closes; the server clears at the prompt | `main` is recorded with no commands and drops out at the reply's `Stop`. Under decision 4 (a), at the prompt |
| 15 | a person refuses the main agent's command, then types a new instruction | cleared at the prompt | **decision 4.** As recommended there: stays up until the agent's first command for that instruction, or the end of its reply |

### 5.4 What the reporter counts

Two counters, each one line at the ask, so real seats answer [§ 3](#3-the-route-through-a-helper):

- `attention_request_agent_named` and `attention_request_agent_unnamed`: whether the payload carried an
  `agent_id`. One `named` on any seat settles question 2 as yes.
- `attention_request_agents.<n>`, `n` in `1`, `2`, `3plus`: how many agents the request recorded. A fleet
  where it is always `1` has no over-show to worry about.
- `attention_request_no_command`: a request that recorded an agent with no commands. With
  `permission_required` it is the dispatch case of [§ 5.5](#55-every-request-against-every-exit), row 3.

### 5.5 Every request, against every exit

Every request the reporter can open (`NOTIFICATION_KIND`, `fleet-reporter.js:188-194`, and the earlier
version's `PermissionRequest` entry), by what it records. **C**: an agent's recorded commands have all
closed. **N**: the agent opens a command. **T**: the agent's turn ends. A `PermissionDenied` and the session
ending resolve every row and are not repeated. (a), (b) and (c) are decision 4's options; (a) is also what
holds until that decision is answered.

| # | Request | Records | Ends, when the person says yes | Ends, when the person says no or answers by typing | What (a) adds | Limit |
|---|---|---|---|---|---|---|
| 1 | `permission_prompt` or `worker_permission_prompt`, one agent with commands open | that agent, its commands | C, at the command's close | N or T. Typed, and a reply in text: T at the reply's end | the prompt ends it at once | sequence 12 |
| 2 | the same, several agents with commands open | each, with its commands | the asker's agent by C; each other agent by C, N or T: the over-show | every recorded agent by C, N or T. **Typing does not end it under (b):** a helper two minutes into a five-minute test holds it three more minutes | the prompt ends it at once, **and so does a prompt the harness submits** (sequence 14) | a recorded helper that dies with no `SubagentStop`: its parent's `Stop` reaps its dispatch and drops it; with no such `Stop`, the session's end |
| 3 | the same, no command open but dispatches: a dispatch is itself waiting for approval | the named agent, else `main`, no commands | background dispatch: N or T, as the agent goes on. **Foreground dispatch: the agent cannot move until the helper returns, so the wait shows for the helper's whole run** | N or T | the prompt ends it | **the foreground case over-shows without a bound in minutes: decision 5.** And with another agent's command open, `main` is not recorded and the wait clears when that agent moves on, as it does today |
| 4 | `agent_needs_input`, no command open | the named agent, else `main`, no commands | N, or T at the end of a reply in text (sequence 16) | the same | the prompt ends it | if the one waiting is a helper the payload does not name, `main` moving on clears it early. Today any command closing does |
| 5 | `agent_needs_input`, commands open | as row 1 or 2 | as row 1 or 2 | as row 1 or 2 | as row 1 or 2 | what `agent_needs_input` means when commands are open was not found stated |
| 6 | `elicitation_dialog` or `elicitation_url_dialog`, during a tool call | as row 1 or 2: the call is an open command | C, at the call's close | C: a declined dialog ends its call | the prompt ends it | as row 1 or 2 |
| 7 | either elicitation, no command open | as row 4 | as row 4 | as row 4 | the prompt ends it | as row 4 |
| 8 | the `PermissionRequest` hook, from an earlier version's settings entry | nothing: today's rule | the session's next command that closes | the next prompt | — | **today's defect stays on this path.** The installer removes the entry, so it takes a reporter copied in by hand |
| 9 | a request read from an older snapshot | nothing: today's rule | as row 8 | as row 8 | — | lasts only until that one request resolves |

No row is without an exit. The reporter sends every exit above itself, so the rows do not change with the
server. What the server adds:

| Server | What it still does by itself | Effect |
|---|---|---|
| before pull request 2 | ends a wait at the session's next `tool.end` or `turn.end`, and at a prompt | rows 1 to 7 still clear early wherever another command closes: the card's defect, until pull request 2 |
| after pull request 2, under (a) or with decision 4 unanswered | ends a wait at a prompt, a session ending, or a session starting on the seat | a resolution lost on the way is made good at the next prompt. Sequence 14 still clears early |
| after pull request 2, under (b) or (c) | ends a wait at a session ending or starting | **a resolution lost on the way leaves the desk `blocked` until the session ends or the seat starts another.** No prompt clears it |

---

## 6. Compatibility

**The wire does not change shape.** No field is added, none changes type, and no enum gains a member:
`granted`, `human_input` and `call_close` exist today. `human_input` with `call_close` is a new pairing of two
existing members; the ingest holds each field to its own member set and checks no pairing
(`server/app/Ingest/KindRegistry.php:360-370`). So `schema_version` does not move and
`docs/VERSIONING.md § Wire compatibility` rule 4 is not engaged. No reader pairs them either:
`grep -rn "user_prompt_submit\|human_input" server/app server/public/js --include=*.php --include=*.js | grep -v vendor`
prints `KindRegistry.php`'s two member lists and nothing else.

What the meaning of `attention.request.call_id` is does not change either: the one open call when exactly
one is open.

| Reporter | Server | What a viewer gets |
|---|---|---|
| old | old | today's defect |
| new | old | the reporter holds the wait; the old server still clears it at the session's next `tool.end` or `turn.end`. **Defect remains** until the server is updated. Nothing is refused: the events are the same kinds and fields |
| old | new | the old reporter still sends `granted` early, and the server obeys it. **Defect remains** on that seat until it updates. One thing gets slower: a refused prompt whose agent carries on stays up until the person's next prompt, where the old server cleared it at the next `tool.end`. The seat already shows `update_required` (`docs/VERSIONING.md § The reporter's own version`) |
| new | new | fixed, but for sequence 12 and, until decision 4 is answered, sequence 14 |

Neither order breaks anything, and neither half fixes anything alone. The reporter goes first because seats
update on their own schedule and the server's half is one release.

**Stored rows.** `attention_requests.resolution` keeps `seat_activity` in its set
(`FLEET-STATE.md § 6.4`, line 2008): the remaining server exits still write it. No migration.

---

## 7. What could falsify this, and what is not defended

| Hazard | What would show it | Standing |
|---|---|---|
| An agent opens a command while an earlier one of its own still waits on a prompt (sequence 12) | a wait that drops with the prompt still on screen, on a seat with one agent working. The sample's five cases have no known cause: a batch whose commands start seconds apart, or a call filed under the wrong agent | **not defended.** Closing it means ignoring a new command for some seconds after the ask, which is a number with no source. Today's code clears in the same sequence, a little later, so this is no worse. It is not called rare: 5 in 1045 is one seat that never prompts |
| A prompt the harness submits ends a wait that is still on screen (sequence 14) | the wait drops within seconds of another helper finishing | **open: decision 4.** Not established: whether the harness holds such a prompt back while a permission dialog is up, in which case the sequence cannot happen. [§ 3](#3-the-route-through-a-helper)'s session measures it |
| `PermissionDenied` for one command resolves a request that is about another | `denied` on a seat whose prompt is still up | **a sibling of this defect, reported and not fixed here.** It needs auto mode to deny one command while another of the same session waits on a person, which is not verified to happen. The payload carries `tool_use_id`, so the fix is to ask whether the denied call is one the request recorded |
| The notification for a helper's prompt fires under a session id of its own | no request for the parent's session; the helper's wait opens a request the floor files under an unknown session | not verified ([§ 3](#3-the-route-through-a-helper)). The design neither helps nor harms it |
| A helper dies with no `SubagentStop` while it is recorded, and its parent's turn never ends | a desk that stays `blocked` until the session's end, or until the next prompt under decision 4 (a) | **not defended**: it takes a lost hook, and it fails towards showing the wait |
| A reporter bug leaves a request unresolved, or its `attention.resolved` is lost on the way | a desk that stays `blocked` across work, dated by `blocked_since`: until the next prompt under decision 4 (a), and **until the session ends or another starts under (b) or (c)** | accepted, and it is part of what (b) costs. Before, the server's `tool.end` rule would have hidden it |
| A dispatch itself needs approval, runs in the foreground, and is approved ([§ 5.5](#55-every-request-against-every-exit), row 3) | a pennant over a seat whose helper is working, for that helper's whole run; `attention_request_no_command` counts the requests it can happen on | **not closed: decision 5.** Not verified that the dispatch tool ever prompts without a rule asking it to |
| The over-show is longer on real seats than the bound says | `attention_request_agents.2` or `.3plus` high on a fleet, with long `waited_ms` on `granted` | [§ 9](#9-decisions-only-the-product-owner-can-make), decision 1 |

The over-show's bound, stated: after the asker is answered, the wait stays up until each **other** recorded
agent's commands have closed or that agent has started another. Commands that report a close lived at most
513 s on this seat, and those that do not are covered by their agent's next command. The bound per agent was
**not** measured from the spool, because the wire does not carry which helper a command belongs to.

---

## 8. The build, in small pull requests

### The population each must cover

- Every site that calls `grantOnClose()`: `grep -n "grantOnClose(" fleet-reporter/fleet-reporter.js`.
- Every site that ends an agent's turn: `grep -n "case 'Stop'\|case 'SubagentStop'" fleet-reporter/fleet-reporter.js`.
- Every statement of the server's activity exit:
  `grep -n "tool\.end" docs/design/FLEET-STATE.md | grep -i "exit\|activity\|resolve"` and
  `grep -n "next activity event" docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md`.
- Every statement of the limit this removes: `grep -n "16008" docs/design/*.md`.

### The reporter's cost, which each reporter pull request must state

The operator's rule is that the reporter is never a compute burden on the agent or its host, and every
reporter change states its measured cost. This change adds no hook, no process and no file read. On the hot
path (`PreToolUse`, about three thousand a day on this seat) it adds one map lookup when no request is open,
which `grantOnClose()` already pays at each close. Work beyond that happens only while a request is open.
**That is reasoning, not a measurement.** Pull request 1 measures it: the processor time of one `PreToolUse`
hook run, before and after, 25 runs each on the same host in one sitting, by the method of
`plan-15513-light-hook.md`'s table, and states both medians in its changelog note.

### Pull request 1 — the reporter waits on agents

**Fails first:** a selftest seat replays card route 1 (two `PreToolUse` in one session, a `permission_prompt`
notification, the second command's `PostToolUse`) and asserts no `attention.resolved` has been emitted. On
today's code it has, `granted`.

> Build the reporter half of `docs/design/plan-16008-permission-wait.md § 5.1` and `§ 5.4` for card#16008.
>
> **First:** run the plan's § 6 `grep` for readers of `human_input`. If it prints anything but
> `KindRegistry.php`'s member lists, stop and report it.
>
> In `fleet-reporter/fleet-reporter.js`: `openAttention()` takes the hook's `agent_id` and records `waits` as
> § 5.1 states it, with a `ran` flag, in the index entry and in the `attention_open` journal record, and
> counts § 5.4's counters. Replace `grantOnClose()` with one function that applies § 5.1's three events and
> resolves when `waits` is empty; call it from every site `grep -n "grantOnClose("` prints, from
> `PreToolUse` before the new call is journaled, and from `Stop`, `StopFailure` and `SubagentStop` after
> their reap. A reap the reporter infers changes nothing. A snapshot or journal written by an earlier
> version holds a request with no `waits`: it keeps today's rule until it resolves.
>
> A second ask while a request is open joins it as § 5.1 states, emits nothing and still counts
> `attention_request_duplicate`. A hook appends `attention_drop` or `attention_join` and never writes the
> set back; `applyIndexRecord()` derives it as § 5.1's *State* says, the same from any order of the records.
>
> **The prompt exit (`UserPromptSubmit`, line 2944) is decision 4 of the plan's § 9. Read the card for the
> owner's answer first.** With no answer, leave that line as it is and say so in the pull request. With the
> recommended answer, a prompt no longer resolves a request, and sequences 14 and 15 join the selftest with
> the outcomes § 5.3 gives them.
>
> A request with no qualifying command records the named agent, else `main`, with no commands (§ 5.1); only
> a `PermissionRequest`-hook request and one from an older snapshot keep today's rule. The two decisions
> § 5.1 names are made under the write lock after a second read of the journal, and nothing is locked or
> read twice while no request is open: assert that with a count of folds in a hook run with no request.
>
> Selftest, each asserted on the emitted events: sequences 1 to 10, 13 and 16 of § 5.3 (16 is: a request with
> no command open, a prompt, a reply with no command, `Stop`, resolved), each row of § 5.5, the early clear
> § 5.1 describes (a close's hook folding before a join lands) ending with the request still open, and 14 and 15 as the
> answer to decision 4 directs; the over-show of sequence 4 with
> and without `agent_id` on the notification; a request restored from a journal across two hook processes;
> two closes folded by two processes that each miss the other's record, then a third hook resolving;
> an older snapshot's request. Build the notification payloads in the selftest; add no fixture file or shape.
>
> Amend `EVENT-SCHEMA.md § 6.12` (the `call_id` paragraph) and `§ 6.13` (the resolution table's second and
> third rows, *Why the second row exists*, and § 9.3's counter table for the new counters) to say what the
> code now does, and why. Run `python3 tools/design/verify-event-schema.py`.
>
> Bump `REPORTER_VERSION` to `0.11.5` (a patch: a fix, and a seat does nothing new) with
> `SchemaVersions::CURRENT_REPORTER_VERSION`, and add the `fleet-reporter/UPDATES.md` row. Measure one
> `PreToolUse` hook run before and after as the plan's § 8 says and put both medians in
> `docs/changelog.d/16008-reporter.md`. Run no browser. Title ends `(card#16008) [no-close]`.

### Pull request 2 — the server stops inferring from commands

**Fails first:** `At5BlockedTest::test_the_seats_next_tool_end_resolves_it_when_no_resolution_arrives`
rewritten to assert the seat is still `blocked` after the session's next `tool.end` and after its
`turn.end`. On today's code it is not.

> Build `docs/design/plan-16008-permission-wait.md § 5.2` for card#16008. In
> `server/app/Fold/Projector.php` remove `tool.end` and `turn.end` from `SEAT_ACTIVITY_KINDS`, remove the
> `tool.end` arm of `isReporterInference()`, and rewrite both docblocks to describe the kinds that
> remain. **`turn.start` is decision 4 of the plan's § 9: read the card for the owner's answer first.** With
> no answer it stays in the set; with the recommended answer it leaves, and
> `test_the_seats_next_prompt_resolves_it` becomes a control like the one above.
>
> In `At5BlockedTest` these tests stop testing what they claim once a `tool.end` is no exit, so each is
> driven from an exit that remains, another session's `session.start`:
> `test_the_reporters_resolution_relabels_the_seat_activity_inference` and
> `test_a_wait_of_an_hour_or_more_is_counted_once` (both make the inference with `writeEnd()`), and the
> *stamped before the request* control of
> `test_events_that_are_not_the_agents_next_status_update_leave_it_blocked`, which now passes for any
> `tool.end` and must show the clock comparison on a kind that still resolves. Add an ordinary `tool.end` and
> a `turn.end` of the waiting session to that test's controls.
> `test_another_sessions_activity_leaves_the_request_blocked` ends by resolving with the waiting session's
> own `turn.start`: if `turn.start` leaves the set, end it with a `session.start`. Check
> `server/tests/Feature/Sweep/SweepJobsTest.php`'s use of `seat_activity` the same way. Add: a reporter's
> `attention.resolved` with `human_input` and `call_close` clears `blocked`; and sequence 14 at the server, a
> `turn.start` in the waiting session, asserted as decision 4's answer directs.
>
> Amend, to say what the code now does: `FLEET-STATE.md § 4.4`'s exit and not-an-exit rows, its § 4.6 row for
> an open attention request, AT-D2-5, decision 19 of its decisions table and its copy of `D2-MUST` #5; and
> `EVENT-SCHEMA.md § 6.13`'s `D2-MUST` #5 and *Why there is no timer*. Find them with the plan's § 8 commands.
> Run `python3 tools/design/verify-fleet-state.py` and `python3 tools/design/verify-event-schema.py`.
>
> No migration: the enum members stay. Add `docs/changelog.d/16008-server.md`. Title ends
> `(card#16008) [no-close]`.

### Pull request 3 — the documents that carry the limit

**Fails first:** `grep -n "clears early\|card#16008" docs/design/plan-15935-delight.md` prints the limit.

> For card#16008, once pull requests 1 and 2 are merged: in `docs/design/plan-15935-delight.md` rewrite
> § 4.6's *Its limit* bullet, the two § 4.1 rows about a helper's command waiting, § 8's sentence on a wait
> the server clears early, § 12's row and § 14's note F, to state what remains: a seat on a reporter before
> `0.11.5` still clears early, and sequence 12 of the permission-wait plan. Change nothing else there. Run
> `python3 tools/design/verify-floor.py`. Title ends `(closes card#16008)`.

---

## 9. Decisions only the product owner can make

1. **When the seat cannot tell which agent asked, may it keep showing the wait after the prompt is
   answered?** Example: an agent has two helpers out. Helper A asks to run a command and you approve it
   after ten seconds. Helper B is two minutes into a five-minute test run. With this design the desk keeps
   its pennant for up to three more minutes, until B's test ends, because the seat cannot rule out that B is
   the one waiting. Today the pennant would have dropped at B's first finished command, often before you had
   seen it. The other choice is today's behaviour. **Recommended: yes, keep showing.** It is rule 3 of
   [§ 1](#1-what-the-product-should-do), and the over-show disappears wherever the harness names the agent.
2. **May the ruling of 2026-09-14 be read more narrowly on the server?** That ruling keeps a wait up *"until
   it gets another status update from that agent"*, and the server has counted a finished command and an
   ended turn as that update. This design stops counting those two, because either can come from a different
   agent in the same session; the reporter says so instead when it knows. Example: on a seat whose reporter
   has not been updated, you refuse a command and the agent carries on with other work. Today the desk
   clears at its next finished command; with this design it stays `blocked` until you next type to it, and
   shows `update_required` meanwhile. **Recommended: yes.**
3. **Fifteen minutes at an interactive terminal on a seat that prompts,** to run
   [§ 3](#3-the-route-through-a-helper)'s measurement. It settles whether a helper's prompt opens a request
   at all and whether the harness names the helper. It blocks nothing: the design holds either way, and the
   counters will answer over time. **Recommended: do it once, before pull request 3,** so that document
   states a fact.
4. **What should a desk do when a prompt arrives and the seat cannot tell whether a person typed it?**
   The harness hands a finished background helper's result to its agent as a prompt, and to the reporter
   that prompt looks like a person typing. Today every prompt ends a wait. Whether the hook says who
   submitted a prompt could not be measured on this seat ([§ 2.3](#23-what-this-seats-own-record-shows)).
   - **(a) Keep today's rule: any prompt ends the wait.** Example: two helpers are out. Helper A asks to
     run a command. Helper B finishes, and its result is handed to the agent. The pennant drops with A's
     prompt still on screen. On this seat 138 of 1147 prompts came just after a helper finished with
     another still out.
   - **(b) A prompt never ends a wait; the wait ends when every agent the request recorded has moved on.**
     Example: the same two helpers, and the pennant stays. The cost has three parts. You refuse a command
     and type a new instruction, and the pennant stays up until the agent starts its first command for that
     instruction or finishes its reply, seconds to a minute or so. If another helper had a command open
     when the request was made, the pennant also waits for that helper: one that is two minutes into a
     five-minute test holds it three more minutes after you typed. And if the reporter's message that the
     wait ended is lost on the way, nothing you type clears the desk; it stays `blocked` until that session
     ends or another starts on the seat. It removes a rule from the reporter and `turn.start` from the
     server, and adds nothing.
   - **(c) As (b), but a prompt the hook marks as a person's ends the wait at once.** Only possible if
     decision 3's session shows the hook carries that mark. It helps the reporter only: the server cannot
     see the mark without a new wire field, which this plan does not propose.

   **Recommended: (b) now.** It needs no measurement and is wrong only by showing a wait too long, for
   minutes in the ordinary case and for the rest of a session in the lost-message case.
   Look at (c) after decision 3's session, if the delay after typing proves annoying. The session may also
   show the harness holds a helper's result back while a prompt is up; then (a) was never wrong and (b)
   costs only the short delay.

5. **A helper's launch itself needed your approval, and you gave it. What should the desk show while that
   helper works?** Example: a seat has a rule that asks before any helper is started. The agent starts one
   in the foreground, you approve, and the helper works for forty minutes. The agent cannot do anything
   else meanwhile, so the seat sees nothing that says the prompt was answered, and the pennant stays up
   for the forty minutes. Closing this needs a rule this design does not have, that a helper appearing
   proves its launch was approved, and the reporter cannot always tell which launch a helper belongs to.
   **Recommended: accept it as a limit for now**, watch `attention_request_no_command` on real seats, and
   open a card if it is ever non-zero with `permission_required`. Not verified that a helper's launch ever
   prompts without such a rule.

### For the owner's information

- A resolved wait is labelled `granted` when a recorded command ran and `human_input` when none did. The
  label is an inference in the same sense today's is, and no viewer surface shows it. Adding a truer third
  label would be a wire-schema bump with a support window; this plan does not ask for one.
- One early clear remains whatever is decided ([§ 5.3](#53-sequences), sequence 12): 5 of 1045 long main-agent
  commands here, and no worse than today.

---

## 10. Across the boundary

| Condition | Declared by | Checked by | What neither end can verify |
|---|---|---|---|
| Every command-based end of a wait arrives as an `attention.resolved` | the reporter, from `0.11.5` (`EVENT-SCHEMA.md § 6.13`) | nobody mechanically: the server no longer infers one | that a given seat's reporter is `0.11.5` or later, except by the `reporter_version` its batches carry, which the floor shows as `update_required` |
| A helper's hooks carry the parent's `session_id` and the helper's `agent_id` | the harness | the reporter's `agent_scope_subagent` predicate (both branches ride the heartbeat) | whether `Notification` follows the same rule ([§ 3](#3-the-route-through-a-helper)) |
| One agent does not start a command while an earlier one of its own waits | the harness, by how its loop works; no document of it was found | nothing | sequence 12 |

---

## 11. What was validated, and what was not

**Read at the source:** the reporter and server lines cited in [§ 2.1](#21-the-code);
`EVENT-SCHEMA.md § 6.0`'s harness-fact rows for the four permission hooks, `§ 6.12` and `§ 6.13` in full;
`FLEET-STATE.md § 4.4`'s table and AT-D2-5; the fourteen hook fixtures' key sets; the harness's hook
reference and helper reference on 2026-12-28; `docs/VERSIONING.md`'s wire rules 3, 4 and 7 and
*The reporter's own version*.

**Read, key names and three scalar values only:** this seat's 40 most recent session transcripts, for how
the harness records a typed prompt and one it submitted.

**Run:** [Appendix A](#appendix-a--the-sample)'s script, extracted from this file and run on this seat's
spool; every figure in [§ 2.3](#23-what-this-seats-own-record-shows) is its output.
`python3 tools/design/verify-event-schema.py`, `verify-fleet-state.py` and `verify-floor.py` on this tree.

**Not validated:**

- Whether a `UserPromptSubmit` payload says who submitted it at this build, and whether the harness submits
  a helper's result while a permission prompt is up. Decision 4 stands on that gap.
- That prompts are shown one at a time, so when a second ask's notification fires relative to the first's
  answer. The join in [§ 5.1](#51-the-reporter) is right in either order.
- What `agent_needs_input` and `worker_permission_prompt` mean in the harness: when each fires and for which
  agent. [§ 5.5](#55-every-request-against-every-exit) treats them by what was open, not by their names.
- That `Stop` fires after a reply in text to a typed answer (sequence 16 rests on it; it is the ordinary end
  of a turn, and the captured `Stop` fixture is one).
- Anything about a real wait. This seat produced no attention event in the sample's eight days; every
  sequence in [§ 5.3](#53-sequences) is reasoned from the code and the reference.
- Both questions of [§ 3](#3-the-route-through-a-helper).
- That a background helper's prompt can outlast its parent's turn (the helper reference says prompts surface
  in the main session; not observed).
- The over-show's size on a seat that prompts. The sample is one seat that never does, and a busy one.
- The cause of sequence 12's five cases.
- The reporter's added cost, which is pull request 1's to measure.
- The harness bundle on this host was not readable for the notification's call site, so
  `tools/design/verify-harness-facts.py` was not used as evidence for anything here.

---

## Appendix A — the sample

Save as `wait-sample.py`; run `python3 wait-sample.py <spool_dir>`. It reads the spool's event files only.

```python
#!/usr/bin/env python3
"""card#16008: what one seat's spool says about commands open together. Counts and percentiles only."""
import collections, datetime, glob, json, sys

def ms(t):
    return datetime.datetime.strptime(t, '%Y-%m-%dT%H:%M:%S.%fZ').replace(tzinfo=datetime.timezone.utc).timestamp() * 1000

def pct(xs, p):
    return round(xs[min(len(xs) - 1, int(p * len(xs)))], 2) if xs else None

OWN = ('post_tool_use', 'post_tool_use_failure')
DISPATCH = ('Agent', 'Task')
calls = collections.defaultdict(dict)      # session -> call_id -> dict
helpers = collections.defaultdict(dict)    # session -> dispatch call_id -> [open, close, close_source]
prompts = collections.defaultdict(list)    # session -> turn.start times
kinds = collections.Counter(); busy = collections.Counter(); live = collections.defaultdict(set)
helper_sessions, main_sessions = set(), set()
first = last = None
for f in sorted(glob.glob(sys.argv[1] + '/20*.jsonl')):
    for line in open(f, errors='replace'):
        try: e = json.loads(line)['e']
        except Exception: continue
        if not isinstance(e, dict): continue
        k, d, s = e.get('kind'), e.get('data') or {}, e.get('session_id')
        kinds[k] += 1; first = first or e.get('event_time'); last = e.get('event_time')
        if k == 'tool.start':
            (helper_sessions if d.get('agent_scope') == 'subagent' else main_sessions).add(s)
            if d.get('tool_name') in DISPATCH:
                helpers[s][d.get('call_id')] = [ms(e['event_time']), None, None]; continue
            calls[s][d.get('call_id')] = {'o': ms(e['event_time']), 'c': None, 'src': None,
                                          'tool': d.get('tool_name'), 'main': d.get('agent_scope') == 'main'}
            live[s].add(d.get('call_id')); busy['alone' if len(live[s]) == 1 else 'with another open'] += 1
        elif k == 'turn.start': prompts[s].append(ms(e['event_time']))
        elif k == 'tool.end' and d.get('call_id') in helpers[s]:
            helpers[s][d['call_id']][1:] = [ms(e['event_time']), d.get('close_source')]
        elif k == 'tool.end' and d.get('call_id') in calls[s]:
            c = calls[s][d['call_id']]; c['c'] = ms(e['event_time']); c['src'] = d.get('close_source')
            c['dur'] = d.get('duration_ms') if d.get('duration_source') == 'harness' else None
            live[s].discard(d['call_id'])
print('span', first, 'to', last)
print('attention events:', {k: n for k, n in kinds.items() if k and k.startswith('attention')})
print('commands, by whether another was open when each started:', dict(busy))
print('sessions with a helper command:', len(helper_sessions), 'also with a main-agent command:', len(helper_sessions & main_sessions))
done = [c for cs in calls.values() for c in cs.values() if c['c'] is not None]
for src in sorted({c['src'] for c in done}, key=str):
    l = sorted((c['c'] - c['o']) / 1000 for c in done if c['src'] == src)
    print('closed by', src, len(l), 'life s: median', pct(l, .5), '90th', pct(l, .9), 'max', pct(l, 1))
for label, keep in (('any other', lambda c: True), ('others that reported a close', lambda c: c['src'] in OWN)):
    waits, askers = [], 0
    for cs in calls.values():
        rows = [c for c in cs.values() if c['c'] is not None]
        for a in rows:
            t = a['o'] + 6000
            if a['c'] < t: continue
            askers += 1
            others = [c['c'] for c in rows if c is not a and c['o'] <= t < c['c'] and keep(c)]
            if others: waits.append((max(others) - t) / 1000)
    waits.sort()
    print('possible askers', askers, '| with', label, len(waits), '| s until the last closed: median',
          pct(waits, .5), '90th', pct(waits, .9), 'max', pct(waits, 1))
pairs = collections.Counter(); mains = long_open = overtaken = 0
for cs in calls.values():
    rows = sorted((c for c in cs.values() if c['main']), key=lambda c: c['o'])
    mains += len(rows)
    for a in rows:
        if a['src'] not in OWN or a['c'] - a['o'] < 6000: continue
        long_open += 1
        later = [b for b in rows if a['o'] + 6000 <= b['o'] < a['c']]
        if later: overtaken += 1; pairs[(a['tool'], later[0]['tool'])] += 1
print('main-agent commands', mains, '| open 6 s or more', long_open,
      '| of those, another main-agent command opened 6 s or more into them:', overtaken, dict(pairs))
total = near = near_other = 0
for s, ts in prompts.items():
    hs = list(helpers[s].values())
    for t in ts:
        total += 1
        if any(h[2] == 'subagent_stop_hook' and 0 <= t - h[1] <= 3000 for h in hs):
            near += 1
            if any(h[0] < t and (h[1] is None or h[1] > t) for h in hs): near_other += 1
print('prompts', total, '| within 3 s after a helper finished:', near, '| of those, with another helper still out:', near_other)
idle = sorted((c['c'] - c['o'] - c['dur']) / 1000 for c in done if c['src'] in OWN and c.get('dur') is not None)
print('wall minus harness duration, n', len(idle), 's: median', pct(idle, .5), '90th', pct(idle, .9), 'max', pct(idle, 1),
      '| 6 s or more:', sum(g >= 6 for g in idle))
```
