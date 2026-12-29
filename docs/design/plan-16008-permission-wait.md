# card#16008 — a wait for a person stays up until every agent that could have asked has moved on

**Status: a design, not yet approved. Nothing here is built.** It decides how the reporter and the server end a `blocked`
state, and it amends `EVENT-SCHEMA.md § 6.12` and `§ 6.13` and `FLEET-STATE.md § 4.4` in the pull requests
that build it ([§ 8](#8-the-build-in-small-pull-requests)), never here.

**It is built on one ruling.** Asked which way the desk's "needs a person" sign should err when a seat
cannot tell which agent a prompt is waiting on, the operator chose: **never drop while a prompt may be
waiting.** The sign stays until every agent that could have asked has moved on (operator register item
`opq-1798505137-2eec`, recorded on card#16008). Every rule below is that one, and
[§ 7.1](#71-where-the-sign-stays-up-after-the-answer-accepted) states what it costs.

Read at `dev` `73fc6b60`. Every line number below is that commit's.

---

## 1. What the product should do

In a viewer's words, before any mechanism:

1. **A desk that says "needs a person" keeps saying it for as long as a prompt may be waiting on that
   seat.** The tab title count, the header count, the pennant and the alert all read one fact, and that
   fact must not go away because some other command on the seat finished, or because a prompt arrived that
   nobody typed.
2. **It stops saying it when every agent that could have asked has moved on:** its commands came back, or
   its turn ended. Starting another command proves nothing, and neither does a prompt.
3. **It errs one way only, towards still showing the wait, and promises no bound in minutes.** A person who
   walks over and finds the prompt already answered has lost a moment. A person who is told nobody needs
   them while an agent sits stopped has lost the agent's time for as long as they stay away.

What rule 3 costs is [§ 7.1](#71-where-the-sign-stays-up-after-the-answer-accepted). Its worst case, which
the ruling accepted by name: on a seat with a rule that asks before a helper starts, you approve the launch,
the agent waits for that helper, and the pennant stays for the helper's whole run. Today it drops at the
helper's first finished command. And one a viewer meets more often: **a prompt you refuse leaves the pennant
up until that agent's turn ends.**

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
| `UserPromptSubmit` | no | no | captured, from a headless run: `cwd`, `hook_event_name`, `permission_mode`, `prompt`, `prompt_id`, `session_id`, `transcript_path`. Nothing in it says who submitted the prompt |

More facts this plan leans on. The hook reference was read again on 2026-12-29 for the last two, which
are summarised and not quoted:

- The `permission_prompt` notification fires only after the prompt has waited about six seconds, and not
  at all when it is answered sooner (already in `§ 6.0`, line 2345).
- `PostToolUse.duration_ms` *"excludes time spent in permission prompts and PreToolUse hooks"* (the hook
  reference).
- A call's `PreToolUse` fires before the permission layer decides on it: a call that layer refuses fires
  `PreToolUse` and then no close hook at all (`§ 6.0`, line 2350, MEASURED). So a call that is waiting on a
  permission prompt is already open in the reporter's ledger.
- `Stop` runs when the main agent has finished responding and not when a person interrupts the turn, so a
  refusal that stops the turn fires no `Stop`. The reference documents an `Interrupt` hook for that case
  (harness 2.1.335, main conversation only) whose `reason` can be `permission_denied`. The reporter does not
  subscribe it and **this plan does not design on it**; it is a possible later signal of a refusal.
- `agent_needs_input` fires when a background session starts waiting on input while the agent view is open,
  and for two notices a terminal session shows; `elicitation_dialog` when an MCP server opens a form. Neither
  is tied to a tool call or names an agent. `worker_permission_prompt` is not on that page.

**So no payload lets a request learn its call when it is asked.** The first fix the card names is not
available. What the reporter does hold is which agent opened each call, and that is what the design uses.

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

**The sample's sixth row undercounts**: the script's loop leaves dispatches out (its `continue`) and the row
counts main-agent commands only. The round-4 design review measured from the same spool, as recorded on
card#16008 and not re-run here: 163 messages in which a later call opened 6 s or more after an earlier one
still open, and 41 messages holding two or more dispatches. One message carries several calls, so an agent
opening a call says nothing about whether an earlier call of its own is waiting on a prompt.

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

**What is left open:** whether the `permission_prompt` notification for a helper's prompt fires at all and
under the parent's `session_id` (the reporter opens a request for whatever session it names,
`fleet-reporter.js:3277-3281`), and whether that payload carries the helper's `agent_id`. Nothing on this
host can answer either: the spool holds no attention event, the installed harness bundle (2.1.358) does not
expose readable source for the call site, and a prompt needs a person at an interactive screen.

**How to measure it.** On a seat that prompts, wire `tools/at1-kill-vs-complete/capture.py` beside the
reporter on `Notification` (it writes the raw payload to a file and prints nothing). In an interactive
session with the default permission mode, have the agent start two helpers, one running a command that needs
approval and one running `sleep 30`; leave the prompt fifteen seconds, then approve it. Read whether a
`permission_prompt` line exists, whether its `session_id` is the parent's, and whether `agent_id` is among
its keys. Keep those answers and delete the capture. About fifteen minutes of a person's time.

**The design does not depend on either answer.** It reads no agent from the notification, and the reporter
counts which answer real seats give ([§ 5.4](#54-what-the-reporter-counts)).

---

## 4. The candidate fixes

"Asker" is the command whose prompt is waiting. "Sibling" is any other command open on the session.

| | Fix | The mechanism it turns on | Gets right | Gets wrong, or costs |
|---|---|---|---|---|
| A | **The request learns its call when asked** (the card's first) | a payload field naming the tool call | everything | no such field exists on `Notification` or `PermissionRequest` ([§ 2.2](#22-what-each-hook-payload-carries)). Matching the notification's `message` text to a tool is the classifier `§ 6.12` forbids. **Not available** |
| B | **Stay open until every command open when it was asked has closed** (the card's second) | the ledger's open set at the ask | both of the card's routes; never clears while the asker waits | a command that never reports its close ends only by a reap, and a reap the reporter infers (a restart, the orphan ceiling) would clear a waiting prompt. It has nothing to wait on for an ask with no command open, and it does not say what a second ask does. **F is B with those three closed**, and B's cost is F's ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer-accepted)) |
| C | **Tell the asker by its timing**: a command whose run began after the ask is the one that was waiting | `PostToolUse.duration_ms` excludes prompt time, so close time minus duration is when it began to run | would clear at the exact moment the asker finishes | rests on a figure that is not what the reference says on this host: 3084 of 24638 commands show 6 s or more of "not running" with no prompt anywhere ([§ 2.3](#23-what-this-seats-own-record-shows)). A sibling would be taken for the asker and the wait cleared early. **Rejected on the measurement** |
| D | **Subscribe a hook that knows more** | `PermissionRequest` (tool name and input), or `PostToolBatch` (every call of a finished batch) | `PostToolBatch` would say exactly when an agent's batch is done | `PermissionRequest` changes the seat it watches (card#15526). `PostToolBatch` is one more process start per batch on every seat, about 0.4 s of processor time each (`plan-15513-light-hook.md`, its measured table), and its payload carries every tool's output for the reporter to read past. **Rejected on cost**: the reporter is never a compute burden |
| E | **Fix the server only** | drop `tool.end` from the server's exit | nothing by itself | the reporter still sends `granted` early. The server also cannot do better alone: the wire carries `agent_scope` as `main` or `subagent` and no helper identity |
| **F** | **The request waits on agents, not on calls** (chosen) | the reporter already knows which agent opened each call (`agent_scope_id`). The request records every agent that could be the one waiting, and an agent drops out when its recorded calls have closed or its turn has ended | both card routes; a helper waiting after its parent's turn ended; a prompt the harness submits; several calls in one message | stays up after the answer wherever another recorded agent's call is still open, and until the turn's end wherever a recorded call never closes: a refused prompt, a command a guard hook blocked ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer-accepted)) |

### Why F

A prompt waits either on a call that has not come back or on an agent whose turn has not ended. So two
events prove an agent is not the one waiting: every call recorded for it has closed by its own hook, or its
turn has ended. Each is a hook the harness fires, never something the reporter infers, and no timing figure
and no new hook is needed.

An agent starting another call proves nothing ([§ 2.3](#23-what-this-seats-own-record-shows)), so a recorded
call that never closes holds its agent in the request until that agent's turn ends.

### What the ruling took out

Each of these dropped the sign sooner on something the seat could not be sure of, and none is built:

- **A prompt ends the wait.** The reporter cannot tell a person's prompt from one the harness submits.
- **Recording only the agent the notification names.** Not measured; the reporter counts it and no more.
- **Leaving a dispatch out of the request.** A launch waiting for approval is a prompt waiting.
- **A helper's start as proof its launch was approved.** A second rule for the one case the ruling accepted.
- **An agent's new call as proof it had moved on.** It dropped the sign while a prompt of the same message
  was on screen (sequence 19). Nothing replaces it: telling such a call from a later one is again a rule
  about which call the prompt belongs to.

---

## 5. The design

### 5.1 The reporter

**At the ask** (`openAttention()`), the request records `waits`: every agent of the session that could be
the one waiting, each with the calls it has open that could be waiting on a prompt.

- **Which calls count.** Every open call of the session, except a dispatch already bound to a helper that
  has started (`child_agent_id` set): that launch was allowed. A dispatch not yet bound counts, under the
  agent that issued it.
- **A permission ask** (`permission_required`) records each agent that has a call that counts, with those
  calls. The asker is among them, because its call opened before its prompt
  ([§ 2.2](#22-what-each-hook-payload-carries)).
- **Any other ask** (`input_awaited`, `elicitation`), and a permission ask that finds no call that counts,
  records every agent the reporter knows to be alive in the session: `main`, each helper bound to an open
  dispatch, and each agent with a call open. Each is recorded with its calls that count, which may be none.
  The hook reference ties neither notification to a call or an agent
  ([§ 2.2](#22-what-each-hook-payload-carries)), so nobody is ruled out.
- `call_id` on the wire keeps today's meaning: the one open call, when exactly one is open.
- Two requests keep today's rules whole, the session's next command that closes other than `aborted`, any
  prompt, and a second ask dropped: one opened by the `PermissionRequest` hook from an earlier version's
  settings entry, because that hook's order against its command's `PreToolUse` is not documented, so its
  command may not be open yet to be recorded; and one read from an older snapshot, which has no `waits`.

**An agent drops out of `waits`** when either of these arrives after the ask, and on nothing else. A new
call of its own is not one of them:

| Event | Hook | Why it proves the agent is not waiting |
|---|---|---|
| **C**: each call recorded for it has closed by its own hook, where it has any | `PostToolUse`, `PostToolUseFailure`, and the two other sites that call `grantOnClose()` today: a background dispatch's launch, and a dispatch's close arriving after its `SubagentStop` | everything it could have been asking about came back |
| **T**: its turn ends | `Stop` or `StopFailure` for `main`; `SubagentStop` for a helper; or its parent's `Stop` reaping the dispatch bound to that helper, the existing backstop for a `SubagentStop` that never arrives (`turnReapScope()`, `fleet-reporter.js:2593-2602`) | an agent that has finished responding is not waiting on a prompt. A turn a person interrupts fires no `Stop`, so it is not read as ended |

**The request resolves when `waits` is empty, and not before.** It resolves `granted` if any recorded call
of any agent closed by its own hook, other than `aborted`, since the ask: a command ran, which is what
today's third row already calls `granted`. Otherwise no recorded call ran and every recorded agent's turn
ended, which is a person refusing or dismissing the prompt: `human_input`. Both carry
`resolution_source: call_close`. No enum gains a member ([§ 6](#6-compatibility)).

A `PermissionDenied` and the session ending resolve the request as today. **A prompt changes nothing.** The
`UserPromptSubmit` exit at `:2944` stays only for the two requests that keep today's rules.

**A second ask while a request is open joins it.** Today it is dropped, so answering the first prompt
clears the desk while the second waits. Instead the second notification adds to `waits` exactly what a first
ask of its kind would record at that moment; an agent that had dropped out comes back if the rule records
it, and a call that has already closed is never added. Nothing is sent: one request stays on the wire with
its first `request_id`, `call_id` and `open_calls`, and `attention_request_duplicate` still counts the ask.

**What does not move `waits`:** a reap the reporter infers (the flusher's restart reap, the orphan ceiling,
the session cap's eviction). A reporter restart under a waiting prompt must not clear it.

**State.** `waits` and a `ran` flag ride the request's record in the index and the snapshot
(`fleet-reporter.js:4725`), and the `attention_open` journal record carries the first `waits`. A hook never
writes the set back: `EVENT-SCHEMA.md § 8.2` forbids a hook a read-modify-write of the index. A hook
appends **what it saw**, and the fold derives the set:

- `attention_drop`: a call that closed (with whether it ran), or an agent whose turn ended, with the
  hook's clock;
- `attention_join`: what a second ask adds, with the hook's clock.

Both carry the `request_id`, and a record for a request the fold does not hold open is ignored. The fold
reads them as a set. The opening record and each join name agents, each with the calls recorded for it,
which may be none. A record stops holding an agent when a drop has named every call it listed for that
agent, where it listed any, or when that agent's turn-end drop is later than the record. An agent is in
`waits` while any record holds it. So a join that names an agent with no calls keeps it until its turn
ends, whatever closed earlier; a join applied after a drop of one of its calls does not bring that call
back; and the result does not depend on the order the records sit in the journal.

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
request standing; the session's next close or turn end folds it empty and resolves it, a late clear.

**What this costs.** While no request is open, nothing: no lock and no second read, on any hook. With one
open, every ask and every hook that would resolve it reads the journal a second time **while it holds the
write lock**, the hold every other hook of the seat waits on (the comment at `fleet-reporter.js:2297-2303`
measured fold and payload work under it at a median of 20.9 ms against 2.0 ms for the appends alone). How
much that adds is not measured here; [§ 8](#8-the-build-in-small-pull-requests) requires it. A request waits
on at most the index's 64 open calls. `grantOnClose()` is replaced by one function called from the sites
above, the only place that decides a command-based resolution.

### 5.2 The server

`SEAT_ACTIVITY_KINDS` loses `tool.end`, `turn.end` and `turn.start`, and keeps `session.start` and
`session.end`. The server has no helper identity to infer with, its `turn.start` carries nothing about who
submitted the prompt, and the reporter now sends a resolution for every exit of
[§ 5.1](#51-the-reporter), the refused prompt included. `isReporterInference()`'s `tool.end` arm then guards
a kind no longer in the set and goes with it; its `session.end` arm stays.

What the server keeps is what no reporter can send: a session ending, and a harness killed while waiting,
seen as the seat's next `session.start`. **That exit narrows to the starts that can follow a kill: a
`session.start` resolves only when its `source` is `startup`, `resume` or `fork`.** Today any
`session.start` resolves every open request of the seat (`Projector.php:400-414` drops the session filter
for that kind), and the reporter sends one with `source` `compact` or `clear` from a harness that is running
(`fleet-reporter.js:2866-2907`; the five values are `EVENT-SCHEMA.md § 6.0`, line 2329). So one terminal
compacting or clearing drops another terminal's wait; the round-4 review counted 68 `compact`, 57 `clear`
and 7 `startup` on this seat's spool. A cleared session's own `session.end` still resolves its own request.

### 5.3 Sequences

| # | Sequence | Today | With this design |
|---|---|---|---|
| 1 | one command asks; granted; it closes | cleared at its close | the same |
| 2 | card route 1: an agent starts two commands, the first asks, the second finishes | **cleared while waiting** | stays up; cleared when the first closes |
| 3 | card route 2: helper A's command asks, helper B's finishes | **cleared while waiting** | B drops out, A remains; stays up |
| 4 | as 3, A is granted and closes while B's command runs another two minutes | cleared early at B's first close | **stays up until B's command closes** |
| 5 | an agent has a blocked command that never closed, then asks on a new one; granted | cleared at any close | **stays up until that agent's turn ends** |
| 6 | a person refuses; the agent carries on | reporter holds it; server clears at the next `tool.end` | **stays up until that agent's turn ends**, then `human_input` |
| 7 | a person refuses the main agent's command, which stops its turn with no `Stop`, then types a new instruction | cleared at the prompt | **stays up until the end of the agent's reply to that instruction**, and until every other recorded agent has left |
| 8 | a person dismisses one command of a background helper; the helper carries on | cleared at any close | stays up until that helper stops |
| 9 | a background helper asks; the parent's turn ends | server clears at `turn.end`, **while waiting** | the helper remains; stays up |
| 10 | the reporter restarts under a waiting prompt | stays up | stays up |
| 11 | the harness is killed while waiting | cleared at the seat's next session | the same, at that session's `startup` or `resume` |
| 12 | an agent opens a command while an earlier one of its own still waits on its prompt | cleared when that command closes | stays up: a new call ends nothing |
| 13 | helper A asks; helper B starts a command after that and it asks too; A is approved | the second ask is dropped; **cleared at A's close while B waits** | the second ask adds B's command; A drops out, B remains; stays up |
| 14 | helper A asks; background helper B finishes and the harness submits B's result to the parent as a prompt | **cleared `human_input` while A waits**, by the reporter and by the server's `turn.start` | the prompt changes nothing; A remains; stays up |
| 15 | the agent asks for input with no call open; the person answers; the agent replies in text and stops | reporter holds it until a later command closes; the server clears at the prompt | `main` is recorded with no calls and drops out at the reply's `Stop`; a helper alive at the ask holds it until that helper stops |
| 16 | a seat's rule asks before a helper starts; the agent starts one in the foreground; the person approves; the helper works forty minutes | cleared at the helper's first finished command | **stays up for the forty minutes**, until the dispatch closes: the accepted worst case |
| 17 | as 16, started in the background | cleared at the launch's close | the same: the launch's `PostToolUse` is the dispatch's close for this purpose |
| 18 | the agent waits on a foreground helper; that helper asks for input, or a tool of its raises a dialog; the person answers | cleared at any close | `main` and the helper were each recorded; **stays up until the helper stops and the main agent's turn ends** |
| 19 | on the seat of 16, the agent sends two launches in one message; the first prompts; the second's `PreToolUse` fires | cleared at any close | stays up: both dispatches are recorded, and a new call ends nothing |
| 20 | one terminal waits on a prompt; another terminal of the seat compacts or clears | **cleared while waiting**, by the server | stays up |
| 21 | one terminal waits on a prompt; a second terminal starts on the seat | **cleared while waiting**, by the server | the same: [§ 7.2](#72-where-it-can-still-drop-while-a-prompt-waits-not-closed) |

### 5.4 What the reporter counts

Four counters, each one line, none read by any rule:

- `attention_request_agent_named` and `attention_request_agent_unnamed`, at the ask: whether the payload
  carried an `agent_id`. One `named` on any seat settles [§ 3](#3-the-route-through-a-helper)'s question 2.
- `attention_request_agents.<n>`, `n` in `1`, `2`, `3plus`, at the ask: how many agents the request
  recorded. A fleet where it is always `1` never waits on a second agent.
- `attention_wait_held_by_dispatch`, when an agent leaves `waits` because a dispatch recorded for it closed
  on its helper finishing, and not at a background launch: sequence 16, each time it happens.
- `attention_request_no_call`, at the ask: a permission ask that found no call that counts.

### 5.5 Every request, against every exit

Every request the reporter can open (`NOTIFICATION_KIND`, `fleet-reporter.js:188-194`, and the earlier
version's `PermissionRequest` entry), by what it records. **C** and **T** are
[§ 5.1](#51-the-reporter)'s two events, and every recorded agent must leave by one of them. A
`PermissionDenied` and the session ending resolve every row and are not repeated. A prompt ends rows 6 and 7
only.

| # | Request | Records | Ends, when the person says yes | Ends, when the person says no or answers by typing | Stays up after the answer |
|---|---|---|---|---|---|
| 1 | `permission_prompt` or `worker_permission_prompt`; one agent has calls that count, all commands | that agent, its commands | C, at the command's close | T, at the end of that agent's turn | on a yes, only when a command of that agent that never closes was open beside the asker: then until T. **On a no, until T** |
| 2 | the same; several agents have calls that count | each, with its calls | the asker's agent by C; each other agent by C or T | every recorded agent by C or T | **until each other agent's calls close**, and until its turn ends where one never does. A recorded helper that dies with no `SubagentStop`: until its parent's `Stop` reaps its dispatch, else the session's end |
| 3 | the same; a call that counts is a dispatch: its launch is waiting for approval, or its helper started and could not be bound | the issuing agent, with the dispatch | background: C, at the launch's `PostToolUse`. **Foreground: C, at the dispatch's close, after the helper's whole run** | T | **the helper's whole run** (sequence 16). Also when the ask was another agent's and the dispatch is only unbound |
| 4 | the same; no call counts | every agent alive, none with calls | T, each | T, each | **until every agent alive at the ask has ended its turn** |
| 5 | `agent_needs_input`, `elicitation_dialog` or `elicitation_url_dialog` | every agent alive, each with its calls that count | each by C or T; one recorded with no calls by T only | the same; a declined dialog ends its call | **until every agent that had no call open at the ask has ended its turn**, and as row 2 for the others (sequences 15 and 18) |
| 6 | the `PermissionRequest` hook, from an earlier version's settings entry | nothing: today's rules | the session's next command that closes | the next prompt | no: **today's defect stays on this path** ([§ 7.2](#72-where-it-can-still-drop-while-a-prompt-waits-not-closed)) |
| 7 | a request read from an older snapshot | nothing: today's rules | as row 6 | as row 6 | as row 6, for that one request |

No row is without an exit: rows 1 to 5 always record `main` or an agent with a call, and every agent's turn
ends or its session does. **A resolution lost on the way leaves the desk `blocked` until the session ends
or one starts on the seat**; no prompt clears it.

---

## 6. Compatibility

**The wire does not change shape.** No field is added, none changes type, and no enum gains a member:
`granted`, `human_input` and `call_close` exist today. `human_input` with `call_close` is a new pairing of two
existing members; the ingest holds each field to its own member set and checks no pairing
(`server/app/Ingest/KindRegistry.php:360-370`). So `schema_version` does not move and
`docs/VERSIONING.md § Wire compatibility` rule 4 is not engaged. No reader pairs them either:
`grep -rn "user_prompt_submit\|human_input" server/app server/public/js --include=*.php --include=*.js | grep -v vendor`
prints `KindRegistry.php`'s two member lists and nothing else.

| Reporter | Server | What a viewer gets |
|---|---|---|
| old | old | today's defect |
| old | new | **safe, and the state the build passes through.** The old reporter still sends `granted` early and `human_input` at every prompt, and the server obeys it: today's defect on that seat until it updates. One thing gets slower: a refused prompt whose agent carries on stays up until the person's next prompt, where the old server cleared it at the next `tool.end`. The seat already shows `update_required` (`docs/VERSIONING.md § The reporter's own version`) |
| new | old | **worse than today in one case, so it is never a merged state.** The old server clears the desk at the session's next `tool.end`, `turn.end` or prompt while the reporter still holds the request. A second prompt then joins that request and sends nothing: two agents wait and the desk shows neither. Today the second ask is dropped too, but the first is not held |
| new | new | the ruling holds, but for [§ 7.2](#72-where-it-can-still-drop-while-a-prompt-waits-not-closed) |

**The server half ships first.** Nothing is refused in either order, but only one is safe: pull request 2
is not merged before pull request 1, and a seat takes reporter `0.11.5` only from a release whose server
half is deployed ([§ 10](#10-across-the-boundary)).

**Stored rows.** `attention_requests.resolution` keeps `seat_activity` in its set
(`FLEET-STATE.md § 6.4`, line 2008): the remaining server exits still write it. No migration.

---

## 7. Limits, and what could falsify this

### 7.1 Where the sign stays up after the answer (accepted)

These are the ruling's cost, not defects. Each ends by itself, and the ruling chose them over a rule that
drops sooner.

| Case | How long | What shows it |
|---|---|---|
| **A prompt the person refuses** (sequences 6 and 7) | until that agent's turn ends. A refusal that stops the turn fires no `Stop` ([§ 2.2](#22-what-each-hook-payload-carries)), so the sign then stays until the end of the next turn the person starts, or the session's end. Today it clears at the next finished command or the next prompt, so this is longer than today | `human_input` with `call_close`, and its `waited_ms` |
| A recorded call that never reports a close: a command a guard hook blocked or the permission layer refused, open at the ask (sequence 5) | until that agent's turn ends. Ordinary on a seat with guard hooks: 288 commands here closed only by a reap, and the 217 closed at a turn's end lived a median of 181 s and up to 15932 s | long `waited_ms` on `granted` |
| Another agent had a call open at the ask (sequence 4) | until that call closes, or as the row above when it never does. Taking each command here open 6 s or more as the asker, the last other command closed a median of 409 s later and 10079 s at the 90th percentile ([§ 2.3](#23-what-this-seats-own-record-shows)). That is one seat that never prompts, and a busy one | `attention_request_agents.2` or `.3plus`, with long `waited_ms` |
| **A launch that needed approval, run in the foreground (sequence 16)** | the helper's whole run. **Today the sign drops at that helper's first finished command**, because a helper's `tool.end` carries the parent's session (`fleet-reporter.js:3135`) and the server resolves on it (`Projector.php:87-89`); pull request 1 removes that exit. So this case is worse than today, and the ruling accepted it by name. Not verified that the launch tool ever prompts without a rule asking it to | `attention_wait_held_by_dispatch` |
| A foreground dispatch that is open and unbound when another agent asks | the same, for the same reason: the issuing agent is recorded with it. A dispatch is unbound only between its `PreToolUse` and its helper's `SubagentStart`, or when two dispatches of one type were unbound together (`agent_bind_ambiguous`, `fleet-reporter.js:3167-3179`). Two foreground dispatches in one message start one after the other and each binds (`EVENT-SCHEMA.md § 8.5`, MEASURED), so this is not the usual case | the same counter |
| An ask that is not a permission prompt, or a permission ask that finds no call (sequences 15 and 18) | until every agent alive at the ask has closed its recorded calls or, having none, ended its turn: a helper's whole run, and the main agent's whole turn. The ruling's example was the launch; this is the same shape reached by an ask the seat can place on nobody | long `waited_ms` on `input_awaited` or `elicitation`; `attention_request_no_call` |
| A recorded helper ends with no `SubagentStop`: a lost hook, or a person's interrupt if the harness fires none then, which the reference does not state | until its parent's next `Stop` reaps the dispatch bound to it; with that dispatch unbound, or no such `Stop`, until the session's end | a desk `blocked` across work, dated by `blocked_since` |
| The reporter's `attention.resolved` is lost on the way, or a reporter bug leaves a request open | until the session ends or one starts on the seat. Before, the server's `tool.end` rule would have hidden it | the same |

### 7.2 Where it can still drop while a prompt waits (not closed)

The ruling says never, and these are where this design does not reach it.

| Hazard | What would show it | Standing |
|---|---|---|
| A second terminal starts on a seat while the first waits on a prompt (sequence 21) | the first terminal's wait drops at the second's `startup` | **a stated limit.** The server cannot tell a second terminal's start from a restart after a kill, and the start after a kill is the only thing that clears a wait whose harness died |
| The asker's call is not in the ledger while other agents' calls are: its `PreToolUse` was lost | a permission wait that drops when the other agents' calls close | **not defended**: it takes a lost hook. With no other call open the request records everyone instead ([§ 5.5](#55-every-request-against-every-exit), row 4) |
| A request that keeps today's rules ([§ 5.5](#55-every-request-against-every-exit), rows 6 and 7) | today's defect, on that request | row 6 takes a reporter copied in by hand: the installer removes the settings entry. Row 7 lasts until the one request open across the update resolves |
| A seat on a reporter before `0.11.5` | today's defect on that seat ([§ 6](#6-compatibility)) | closes as it updates; the seat shows `update_required` |
| `PermissionDenied` for one command resolves a request that is about another | `denied` on a seat whose prompt is still up | **a sibling of this defect, reported and not fixed here.** It needs auto mode to deny one command while another of the same session waits on a person, which is not verified to happen. The payload carries `tool_use_id`, so the fix is to ask whether the denied call is one the request recorded |
| The notification for a helper's prompt fires under a session id of its own | no request for the parent's session; the helper's wait opens a request the floor files under an unknown session | not verified ([§ 3](#3-the-route-through-a-helper)). The design neither helps nor harms it |

### 7.3 The wording a viewer and an installer read

Pull request 3's limit text and pull request 2's changelog note say this, in these terms. Pull request 1's
note says what the server stopped ending a wait on, and that the rest arrives with reporter `0.11.5`:

> The pennant stays up until every agent that could have been the one asking has finished what it had open
> or ended its turn, so it can stay up after you have answered. Typing to the agent does not drop it; the
> end of its reply does. A prompt you refuse leaves the pennant up until that agent's turn ends, and when
> the refusal stopped the agent, that is the end of the next thing you ask it to do. With two helpers out,
> you approve one after ten seconds while the other is two minutes into a five-minute test, and the pennant
> stays three more minutes. On a seat with a rule that asks before a helper starts, you approve the launch
> and the pennant stays for that helper's whole run when the agent waits for it; before this change it
> dropped at the helper's first finished command.

---

## 8. The build, in small pull requests

**The order is fixed: the server half, then the reporter half, then the documents.** The reporter half
merged over an old server hides a second prompt ([§ 6](#6-compatibility)).

### The population each must cover

- Every site that calls `grantOnClose()`: `grep -n "grantOnClose(" fleet-reporter/fleet-reporter.js`.
- Every site that ends an agent's turn: `grep -n "case 'Stop'\|case 'SubagentStop'" fleet-reporter/fleet-reporter.js`.
- Every statement of the server's activity exit:
  `grep -n "tool\.end" docs/design/FLEET-STATE.md | grep -i "exit\|activity\|resolve"` and
  `grep -n "next activity event" docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md`.
- Every statement of the limit this removes: `grep -n "16008" docs/design/*.md`.

### The reporter's cost, which the reporter pull request must state

The operator's rule is that the reporter is never a compute burden on the agent or its host, and every
reporter change states its measured cost. This change adds no hook and no process, and nothing to
`PreToolUse`. While no request is open a close pays the one map lookup `grantOnClose()` already pays. While
one is open it adds a second journal read under the write lock, on an ask and on the hook that resolves.
**That is reasoning, not a measurement.** Pull request 2 measures three hook runs, before and after, 25 runs
each on the same host in one sitting, by the method of `plan-15513-light-hook.md`'s table, and states every
median in its changelog note:

1. a `PostToolUse` with no request open: processor time;
2. a `Notification` that joins an open request: processor time, and the time the write lock is held;
3. the `PostToolUse` that resolves a request: processor time, and the time the write lock is held.

**Light-hook seats are measured too.** There the hook only delivers and the flusher interprets
(`light_hooks`, `plan-15513-light-hook.md`), so the same three are measured as the flusher's processor time
and lock hold for each delivery.

### Pull request 1 — the server stops inferring from commands, prompts and living sessions

**Fails first:** `At5BlockedTest::test_the_seats_next_tool_end_resolves_it_when_no_resolution_arrives`
rewritten to assert the seat is still `blocked` after the session's next `tool.end`, after its `turn.end`
and after its `turn.start`. On today's code it is not.

> Build `docs/design/plan-16008-permission-wait.md § 5.2` for card#16008. In
> `server/app/Fold/Projector.php` remove `tool.end`, `turn.end` and `turn.start` from
> `SEAT_ACTIVITY_KINDS`, remove the `tool.end` arm of `isReporterInference()`, and make a `session.start`
> resolve only when its `source` is `startup`, `resume` or `fork`: `compact`, `clear` and any other value
> resolve nothing. Rewrite both docblocks to describe what remains.
>
> In `At5BlockedTest` these tests stop testing what they claim once neither a `tool.end` nor a `turn.start`
> is an exit, so each is driven from an exit that remains, another session's `session.start` with source
> `startup`: `test_the_reporters_resolution_relabels_the_seat_activity_inference` and
> `test_a_wait_of_an_hour_or_more_is_counted_once` (both make the inference with `writeEnd()`), the
> *stamped before the request* control of
> `test_events_that_are_not_the_agents_next_status_update_leave_it_blocked`, which now passes for any
> `tool.end` and must show the clock comparison on a kind that still resolves, and the end of
> `test_another_sessions_activity_leaves_the_request_blocked`, which resolves with the waiting session's own
> `turn.start`. Add an ordinary `tool.end`, a `turn.end` and a `turn.start` of the waiting session to the
> first of those tests' controls; `test_the_seats_next_prompt_resolves_it` becomes such a control. Check
> every existing test that resolves by a `session.start` for the source it sends, and
> `server/tests/Feature/Sweep/SweepJobsTest.php`'s use of `seat_activity` the same way. Add: a
> `session.start` of another session of the seat with source `compact`, and one with `clear`, each leaves
> the seat `blocked`; so does a `compact` of the waiting session itself; `startup`, `resume` and `fork` each
> resolve; and a reporter's `attention.resolved` with `human_input` and `call_close` clears `blocked`.
>
> Amend, to say what the code now does: `FLEET-STATE.md § 4.4`'s exit and not-an-exit rows, its § 4.6 row for
> an open attention request, AT-D2-5, decision 19 of its decisions table and its copy of `D2-MUST` #5; and
> `EVENT-SCHEMA.md § 6.13`'s `D2-MUST` #5 and *Why there is no timer*. Find them with the plan's § 8 commands.
> Run `python3 tools/design/verify-fleet-state.py` and `python3 tools/design/verify-event-schema.py`.
>
> No migration: the enum members stay. Add `docs/changelog.d/16008-server.md`, saying what no longer ends a
> wait and that the rest arrives with reporter `0.11.5`. Title ends `(card#16008) [no-close]`.

### Pull request 2 — the reporter waits on agents

**Not started before pull request 1 is merged.**

**Fails first:** a selftest seat replays card route 1 (two `PreToolUse` in one session, a `permission_prompt`
notification, the second command's `PostToolUse`) and asserts no `attention.resolved` has been emitted. On
today's code it has, `granted`.

> Build the reporter half of `docs/design/plan-16008-permission-wait.md § 5.1` and `§ 5.4` for card#16008.
>
> **First:** confirm pull request 1 is merged, and run the plan's § 6 `grep` for readers of `human_input`.
> If the first is not so, or the second prints anything but `KindRegistry.php`'s member lists, stop and
> report it.
>
> In `fleet-reporter/fleet-reporter.js`: `openAttention()` takes the notification kind and records `waits`
> as § 5.1 states it, with a `ran` flag, in the index entry and in the `attention_open` journal record, and
> counts § 5.4's counters. It reads no agent from the payload but for the `named` counter. Replace
> `grantOnClose()` with one function that applies § 5.1's two events and resolves when `waits` is empty;
> call it from every site `grep -n "grantOnClose("` prints, and from `Stop`, `StopFailure` and `SubagentStop`
> after their reap. `PreToolUse` calls nothing: a new call ends nothing. A reap the reporter infers changes
> nothing.
>
> A prompt no longer resolves a request that has `waits`: `UserPromptSubmit` (line 2944) resolves only a
> request with none. Those are the two § 5.1 names, one opened by the `PermissionRequest` hook and one read
> from a snapshot or journal an earlier version wrote, and they keep today's rules whole until they resolve.
>
> A second ask while a request is open joins it as § 5.1 states, emits nothing and still counts
> `attention_request_duplicate`. A hook appends `attention_drop` or `attention_join` and never writes the
> set back; `applyIndexRecord()` derives it as § 5.1's *State* says, the same from any order of the records.
> The two decisions § 5.1 names are made under the write lock after a second read of the journal, and
> nothing is locked or read twice while no request is open: assert that with a count of folds in a hook run
> with no request.
>
> Which dispatches count rests on their binding, so make the exact one exclusive: where a background
> launch's `PostToolUse` binds its dispatch to the agent it names (`fleet-reporter.js:3087-3092`), clear
> that agent id from any other dispatch that holds it, journaled, so a launch still waiting for approval is
> never left looking bound.
>
> Selftest, each asserted on the emitted events: sequences 1 to 10 and 12 to 19 of § 5.3 and each row of
> § 5.5; a join that names an agent with no calls after that agent's recorded calls had all closed, ending
> with the request open until that agent's turn ends; the early clear § 5.1 describes (a close's hook
> folding before a join lands) ending with the request still open; a request restored from a journal across
> two hook processes; two closes folded by two processes that each miss the other's record, then a third
> hook resolving; an older snapshot's request ended by a prompt; and the exclusive binding above. Build the
> notification payloads in the selftest; add no fixture file or shape.
>
> Amend `EVENT-SCHEMA.md § 6.12` (the `call_id` paragraph) and `§ 6.13` (the resolution table's rows,
> *Why the second row exists*, the prompt exit, and § 9.3's counter table for the new counters) to say what
> the code now does, and why. Run `python3 tools/design/verify-event-schema.py`.
>
> Bump `REPORTER_VERSION` to `0.11.5` (a patch: a fix, and a seat does nothing new) with
> `SchemaVersions::CURRENT_REPORTER_VERSION`, and add the `fleet-reporter/UPDATES.md` row. Measure the three
> hook runs the plan's § 8 lists, before and after, on an ordinary seat and on a light-hook seat, and put
> every median in `docs/changelog.d/16008-reporter.md`, with the plan's § 7.3 wording. Run no browser. Title
> ends `(card#16008) [no-close]`.

### Pull request 3 — the documents that carry the limit

**Fails first:** `grep -n "clears early\|card#16008" docs/design/plan-15935-delight.md` prints the limit.

> For card#16008, once pull requests 1 and 2 are merged: in `docs/design/plan-15935-delight.md` rewrite
> § 4.6's *Its limit* bullet, the two § 4.1 rows about a helper's command waiting, § 8's sentence on a wait
> the server clears early, § 12's row and § 14's note F, to state what is now true. The limit is the
> permission-wait plan's § 7.3 wording, with its examples, followed by where the pennant can still drop
> early: a seat on a reporter before `0.11.5`, and a second terminal starting on the seat. Change nothing
> else there. Run `python3 tools/design/verify-floor.py`. Title ends `(closes card#16008)`.

---

## 9. The ruling, and what is still asked

**Ruled.** The operator's answer (register item `opq-1798505137-2eec`) settles which way the sign errs. The
sign may stay up after the answer for as long as a recorded agent has not left, and the foreground launch of
sequence 16 is accepted, worse than today, and counted.

**The ruling applied to cases its two examples did not name.** A prompt ends nothing and a new call ends
nothing, so a prompt you refuse keeps the sign up until that agent's turn ends, longer than today. An ask
the seat can place on nobody waits for every agent alive (sequences 15 and 18). And the server stops
counting a finished command, an ended turn and a prompt as the agent's status update, which narrows how the
ruling of 2026-09-14 has been read: on a seat whose reporter has not been updated, you refuse a command, the
agent carries on, and the desk stays `blocked` until you next type to it, showing `update_required`.

**Still asked, and it blocks nothing.** Fifteen minutes at an interactive terminal on a seat that prompts,
for [§ 3](#3-the-route-through-a-helper)'s measurement. **Recommended: once, before pull request 3.**

**For the operator's information.** A resolved wait is labelled `granted` when a recorded call ran and
`human_input` when none did. The label is an inference, as today's is, and no viewer surface shows it. A
truer third label would be a wire-schema bump with a support window; this plan does not ask for one.

---

## 10. Across the boundary

| Condition | Declared by | Checked by | What neither end can verify |
|---|---|---|---|
| Every end of a wait but a session's arrives as an `attention.resolved` | the reporter, from `0.11.5` (`EVENT-SCHEMA.md § 6.13`) | nobody mechanically: the server no longer infers one | that a given seat's reporter is `0.11.5` or later, except by the `reporter_version` its batches carry, which the floor shows as `update_required` |
| The server half is deployed before any seat runs reporter `0.11.5` | the release order of [§ 8](#8-the-build-in-small-pull-requests) | nobody mechanically | a seat that installs its reporter from a checkout ahead of its server |
| A `session.start` says whether it can follow a killed harness | the reporter, in `source` (`EVENT-SCHEMA.md § 6.0`; `fork` is DOCS-CITED there) | the server, which resolves on `startup`, `resume` and `fork` only | whether a `startup` is a restart after a kill or a second terminal |
| A helper's hooks carry the parent's `session_id` and the helper's `agent_id` | the harness | the reporter's `agent_scope_subagent` predicate (both branches ride the heartbeat) | whether `Notification` follows the same rule ([§ 3](#3-the-route-through-a-helper)) |
| A call's `PreToolUse` fires before its permission prompt | the harness; measured for a refused call (`EVENT-SCHEMA.md § 6.0`) | `attention_request_no_call`, which counts a permission ask that found no call | a prompt whose call opened under another session |

---

## 11. What was validated, and what was not

**Read at the source:** the reporter and server lines cited in [§ 2.1](#21-the-code),
[§ 5.2](#52-the-server) and [§ 7.1](#71-where-the-sign-stays-up-after-the-answer-accepted);
`EVENT-SCHEMA.md § 6.0`'s harness-fact rows, `§ 6.12` and `§ 6.13` in full, and `§ 8.5`'s binding rules and
measured orders; `FLEET-STATE.md § 4.4`'s table and AT-D2-5; the fourteen hook fixtures' key sets; the
harness's hook reference (2026-12-28, and again 2026-12-29 for the notification types, `Stop` and
`Interrupt`) and helper reference; `docs/VERSIONING.md`'s wire rules 3, 4 and 7.

**Run:** [Appendix A](#appendix-a--the-sample)'s script on this seat's spool, which printed every figure in
[§ 2.3](#23-what-this-seats-own-record-shows)'s table; `python3 tools/design/verify-event-schema.py`,
`verify-fleet-state.py` and `verify-floor.py` on this tree.

**Not validated:**

- Anything about a real wait. This seat produced no attention event in the sample's eight days; every
  sequence in [§ 5.3](#53-sequences) is reasoned from the code and the reference.
- Both questions of [§ 3](#3-the-route-through-a-helper), and that a background helper's prompt can outlast
  its parent's turn.
- That a permission prompt's call is always open in the ledger when its notification fires. The order is
  measured for a refused call, not for a prompted one.
- Whether prompts are shown one at a time. The join in [§ 5.1](#51-the-reporter) is right in either order.
- Which agent an `agent_needs_input` or an elicitation is for, and what `worker_permission_prompt` is; the
  reference names no agent for the first two and does not list the third.
- That a refusal which stops the turn fires no `Stop` (the reference's statement, not a capture), whether
  `SubagentStop` fires for a helper whose prompt is refused, and that `Stop` follows a reply in text
  (sequence 15).
- The round-4 review's figures ([§ 2.3](#23-what-this-seats-own-record-shows), [§ 5.2](#52-the-server)),
  taken from its record and not re-run.
- That the launch tool ever prompts without a rule asking it to.
- How long the sign stays up after an answer on a seat that prompts, and the reporter's added cost, which
  is pull request 2's to measure.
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
