# card#16008 — a wait for a person stays up until the agents that could have asked have moved on, or a person types in that terminal

**Status: a design, not yet approved. Nothing here is built.** It decides how the reporter and the server end a `blocked`
state, and it amends `EVENT-SCHEMA.md` and `FLEET-STATE.md` in the pull requests that build it
([§ 9](#9-amendments-to-ratified-documents)), never here.

**It is built on two rulings of the operator**, both recorded on card#16008:

1. **Never drop while a prompt may be waiting** (register item `opq-1798505137-2eec`). Another agent's
   finished command, ended turn or report does not take the sign down.
2. **Typing clears** (register item `opq-1798511787-7925`, option `typing-clears`). Keep rule 1, and keep
   one thing from today: when a person types an instruction into a terminal, that terminal's sign comes
   down, because a person has plainly just attended to it. The next prompt raises it again.

Read at `dev` `a6d3a048`. Every line number below is that commit's.

---

## 1. What the product should do

In a viewer's words, before any mechanism. A "terminal" is one session of a seat; a desk is a seat, and its
sign is up while any of its terminals has a wait open.

1. **A desk says "needs a person" from about six seconds after a prompt appears**, as today. The tab
   title count, the header count, the pennant and the alert all read that one fact.
2. **Nothing another agent does takes it down.** Not another command finishing, not another agent's turn
   ending, not a helper reporting back to the agent that started it, not another terminal of the seat
   compacting or clearing.
3. **It comes down when every agent that could have asked has moved on**: its commands came back, or its
   turn ended. An agent starting another command proves nothing.
4. **It comes down when a person types an instruction into that terminal**, whatever any agent is doing.
   A person was just there.
5. **The next prompt raises it again**, in that terminal, about six seconds after it appears.

What this costs, each accepted by name in ruling 2 ([§ 7](#7-limits-and-what-could-falsify-this)):

- **The sign can stay up after the answer.** A command that never reports its end, such as one a guard
  hook blocked, keeps its agent counted as "could be the one waiting" until that agent's turn ends or the
  person next types in that terminal, whichever is first. On an unattended long turn that can be an hour.
- **The sign can drop early in one case.** A person types into the main conversation while a background
  helper's prompt is still waiting. Nothing raises it again until that helper prompts again. Whether the
  terminal lets a person type past such a prompt is **not verified**.

---

## 2. What happens today

### 2.1 The code

| What | Where | What it does |
|---|---|---|
| The request opens | `fleet-reporter/fleet-reporter.js:3307-3323`, `openAttention()` | one request per session, keyed by `session_id`; records `call_id` only when exactly one call is open in the session, else `null` |
| A second ask is dropped | `:3308` | while a request is open, a second notification in the session is counted `attention_request_duplicate` and changes nothing |
| A command closing ends it | `:3302-3305`, `grantOnClose()`, called at `:3078`, `:3094`, `:3146` | resolves `granted` when the closing call is the request's `call_id`, **or when the request's `call_id` is `null`, for any call of the session** |
| Every prompt ends it | `:2944`, on every `UserPromptSubmit` | resolves `human_input`. **The harness submits prompts of its own** ([§ 2.3](#23-a-prompt-the-harness-submits-measured)), and the handler reads nothing that tells them from a person's |
| The other reporter exits | `:3274` (`PermissionDenied`, `denied`), `:2705` (the session's end or reap) | unchanged by this plan |
| The server ends it too | `server/app/Fold/Projector.php:87-89` (`SEAT_ACTIVITY_KINDS`), `:162-164`, `:401-415` (`resolveOnSeatActivity()`) | a `turn.start`, `turn.end`, `tool.end` or `session.end` of the request's session stamped after it resolves it `seat_activity`. **It reads no `call_id` at all.** A `session.start` of **any** session of the seat, with any `source`, resolves every open request of the seat (`:406-411` drop the session filter for that kind) |
| The reporter is not told | nowhere | when the server resolves a request by its own rule, the reporter still holds it until one of its own exits arrives |
| The documents that chose this | `EVENT-SCHEMA.md § 6.13`, the resolution table (lines 3638-3644) and *Why the second row exists* (3663-3669); `FLEET-STATE.md § 4.4`, the activity exit row (line 690) | the reporter's rule exists so `granted` stays reachable when the call is unknown; the server's is the operator's ruling of 2026-09-14, *"assume agent is stuck until it gets another status update from that agent"* |

So two independent rules each clear the wait on a command that is not the one waiting, and both clear it on
a prompt nobody typed. Fixing one alone changes nothing a viewer sees: with the reporter fixed the server
still clears on the other command's `tool.end`, and with the server fixed the reporter still sends
`attention.resolved(granted)`.

### 2.2 What each hook payload carries

Read from `fleet-reporter/fixtures/hooks/*.json` (print the key sets with
`python3 -c "import json,glob;[print(f.split('/')[-1],[sorted(s) for s in json.load(open(f))['shapes']]) for f in sorted(glob.glob('fleet-reporter/fixtures/hooks/*.json'))]"`)
and from the harness's hook reference (`code.claude.com/docs/en/hooks`, read at its source on 2026-12-28 and
2026-12-29; summarised, not quoted, unless in quotation marks):

| Hook | Names a tool call? | Names the agent it fired in? | Basis |
|---|---|---|---|
| `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | yes, `tool_use_id` | yes, `agent_id` when a helper made the call | captured fixtures; one `PreToolUse` shape carries `agent_id` |
| `Notification` | **no**: `message`, `notification_type`, optional `title`, and the common fields | **not known**. The reference lists `agent_id` among the common fields a hook carries when it fires inside a helper | the fixture is a `docs-cited-stub`, not a capture; `EVENT-SCHEMA.md § 6.0` (line 2346) says a notification cannot be driven without an interactive screen |
| `PermissionRequest` | **no** | not known | no fixture. Not subscribed, and must stay so: registering it brings prompts back on a seat set to run without them (`§ 6.12`, card#15526) |
| `PermissionDenied` | yes, `tool_use_id` | not known | `docs-cited-stub`. Auto mode's denial only; a person's "no" fires nothing |
| `Stop`, `SubagentStop` | no | `SubagentStop` carries `agent_id` | captured |
| `UserPromptSubmit` | no | no | captured twice: the fixture, and [§ 2.3](#23-a-prompt-the-harness-submits-measured) |

More facts this plan leans on:

- The `permission_prompt` notification fires only after the prompt has waited about six seconds, and not
  at all when it is answered sooner (`§ 6.0`, line 2345, DOCS-CITED).
- A call's `PreToolUse` fires before the permission layer decides on it: a call that layer refuses fires
  `PreToolUse` and then no close hook at all (`§ 6.0`, line 2350, MEASURED). So a call waiting on a
  permission prompt is already open in the reporter's ledger, and a refused one stays open there until its
  agent's turn ends.
- `Stop` runs when the main agent has finished responding. The reference lists a separate `Interrupt` hook
  for a turn an interrupt ends; the reporter does not subscribe it and **this plan does not design on it**.
  That a refusal which stops the turn fires no `Stop` is the reference's grouping of those hooks, not a
  capture.
- `agent_needs_input` and the elicitation notifications are not tied to a tool call and name no agent.

**So no payload lets a request learn its call when it is asked.** The first fix the card names is not
available. What the reporter does hold is which agent opened each call, and that is what the design uses.

### 2.3 A prompt the harness submits, measured

The reference says `UserPromptSubmit` hooks "don't fire only on prompts you type", and lists a
session-scoped scheduled task firing, a background helper reporting back to the session that started it,
and a message another session sends to the main conversation.

**Measured for this plan, 2026-12-29, harness 2.1.358, headless `claude -p`, in a rig loaded with
`--setting-sources project` so none of the seat's own hooks ran** ([Appendix B](#appendix-b--the-prompt-capture)
is the rig; one run). The agent started one background helper and ended its turn; the helper ran
`sleep 3` and reported back. In fired order: `SessionStart(startup)`, `UserPromptSubmit`, `SubagentStart`,
`Stop`, `SubagentStop`, `UserPromptSubmit` 58 ms later, `Stop`, `SessionEnd`.

| | The prompt passed on the command line | The prompt carrying the helper's report |
|---|---|---|
| Key set | `cwd`, `hook_event_name`, `permission_mode`, `prompt`, `prompt_id`, `session_id`, `transcript_path` | the same seven |
| `source` | **absent** | **absent** |
| `prompt_id` | one id, shared by the helper's hooks and the first `Stop` | a new id |
| `prompt` opens with | the typed text | `<task-notification>` then a line `<task-id>…` |

Two consequences. `EVENT-SCHEMA.md § 6.0` (line 2354) records `UserPromptSubmit.source` as DOCS-CITED from
the binary's payload schema; it is not in the payload on this build in this mode, so nothing can be built
on it. And the one thing that tells the two prompts apart is the envelope the harness wraps a helper's
report in, which `§ 6.0` (line 2360) already cites from the binary's own task-notification contract
("The `<task-id>` value is the agent ID").

**Not measured:** an interactive terminal (the envelope, and whether `source` appears there); what a
scheduled task's prompt or another session's message looks like; whether the harness submits a helper's
report while a permission prompt is on screen, or holds it until the prompt is answered.

### 2.4 What this seat's own record shows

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
| Does one agent open a command while an earlier one of its own has been open 6 s or more | of 4737 main-agent commands, 1045 stayed open 6 s or more and reported their own close; during 5 of those another main-agent command opened 6 s or more in. This row undercounts: the script leaves dispatches out |
| How many prompts follow a helper finishing | of 1147 prompts, 329 came within 3 s after a helper's `SubagentStop` close, and 138 of those with another helper still out. [§ 2.3](#23-a-prompt-the-harness-submits-measured)'s capture shows such a prompt 58 ms after the stop |
| Is "wall time minus the harness's duration" small when nobody is prompted | no. Over 24638 commands: median 0.90 s, 90th percentile 7.7 s, longest 154 s; 3084 commands show 6 s or more |

Read again on 2026-12-29 14:00 UTC, over the spool's 2026-12-24 03:00 onward
(`cat <spool_dir>/20*.jsonl | grep -o '"kind":"attention\.[a-z]*"' | sort | uniq -c`, and the same for
`session.start`'s `source`): still no attention event; `session.start` 69 `compact`, 64 `clear`,
4 `startup`.

Two figures from the design reviews, taken from their record on card#16008 and not re-run here: 163
messages in which a later call opened 6 s or more after an earlier one still open, and 41 messages holding
two or more dispatches (round 4); and, treating every command open 6 s or more as if it had asked, 8726
such commands, 3914 with a never-closing command open beside them, a median of 3519 s of sign after the
answer, 1945 held more than an hour (round 5). Both are stand-ins: this seat shows no prompts.

---

## 3. The route through a helper

The card's second route: an agent has two helpers out, helper A's command asks for permission, helper B's
command finishes. It rests on a link the card calls unverified.

**What is settled.** A helper's tool hooks arrive under the parent's `session_id`, carrying the helper's
`agent_id` (the captured `PreToolUse` fixture, and the sample's 62 of 62). The reporter files those calls
under the parent's session (`fleet-reporter.js:3018-3019`). The harness's helper reference
(`code.claude.com/docs/en/sub-agents`, read 2026-12-28, summarised) says a foreground helper's permission
prompts pass through to the person, and a background helper's surface in the main session. So a background
helper can wait on a person **after its parent's turn has ended**.

**What is left open:** whether the `permission_prompt` notification for a helper's prompt fires at all and
under the parent's `session_id` (the reporter opens a request for whatever session it names,
`fleet-reporter.js:3277-3281`), and whether that payload carries the helper's `agent_id`. Nothing on this
host can answer either: the spool holds no attention event, and a prompt needs a person at an interactive
screen.

**How to measure it.** On a seat that prompts, wire `tools/at1-kill-vs-complete/capture.py` beside the
reporter on `Notification` and `UserPromptSubmit`. In an interactive session with the default permission
mode, have the agent start two background helpers, one running a command that needs approval and one
running `sleep 30`. Leave the prompt until the second helper has reported back; try to type an instruction
into the main conversation while the prompt is still up; then approve it. Read: whether a
`permission_prompt` line exists, its `session_id`, whether `agent_id` is among its keys; whether the second
helper's report arrived as a `UserPromptSubmit` while the prompt waited; and whether the typed instruction
produced one. Keep those answers and delete the capture. About fifteen minutes of a person's time.

**The design does not depend on the first two answers**: it reads no agent from the notification and
counts which answer real seats give ([§ 5.4](#54-what-the-reporter-counts)). The last two decide how often
[§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)'s first two rows happen, not what the design is.

---

## 4. The candidate fixes

"Asker" is the command whose prompt is waiting. "Sibling" is any other command open on the session.

### 4.1 Which commands and agents hold a wait up

| | Fix | The mechanism it turns on | Gets right | Gets wrong, or costs |
|---|---|---|---|---|
| A | **The request learns its call when asked** (the card's first) | a payload field naming the tool call | everything | no such field exists ([§ 2.2](#22-what-each-hook-payload-carries)). Matching the notification's `message` text to a tool is the classifier `§ 6.12` forbids. **Not available** |
| B | **Stay open until every command open when it was asked has closed** (the card's second) | the ledger's open set at the ask | both of the card's routes | a command that never reports its close ends only by a reap, and a reap the reporter infers would clear a waiting prompt. It has nothing to wait on for an ask with no command open, and does not say what a second ask does. **F is B with those three closed** |
| C | **Tell the asker by its timing** | `PostToolUse.duration_ms` excludes prompt time, so close time minus duration is when it began to run | would clear at the moment the asker finishes | 3084 of 24638 commands show 6 s or more of "not running" with no prompt anywhere ([§ 2.4](#24-what-this-seats-own-record-shows)). A sibling would be taken for the asker. **Rejected on the measurement** |
| D | **Subscribe a hook that knows more** | `PermissionRequest`, or `PostToolBatch` | `PostToolBatch` would say when an agent's batch is done | `PermissionRequest` changes the seat it watches (card#15526). `PostToolBatch` is one more process start per batch on every seat, about 0.4 s of processor time each (`plan-15513-light-hook.md`, its measured table). **Rejected on cost**: the reporter is never a compute burden |
| E | **Fix the server only** | drop `tool.end` from the server's exit | nothing by itself | the reporter still sends `granted` early |
| **F** | **The request waits on agents, not on calls** (chosen) | the reporter already knows which agent opened each call (`agent_scope_id`). The request records every agent that could be the one waiting, and an agent drops out when its recorded calls have closed or its turn has ended | both card routes; a helper waiting after its parent's turn ended; several calls in one message | stays up after the answer wherever a recorded call never closes or another recorded agent's call is still open. **Ruling 2 bounds that by the person's next typed instruction** |

**Why F.** A prompt waits either on a call that has not come back or on an agent whose turn has not ended.
So two events prove an agent is not the one waiting: every call recorded for it has closed by its own hook,
or its turn has ended. Each is a hook the harness fires, never something the reporter infers.

### 4.2 Which prompts are a person's

Ruling 2 needs the reporter to tell a person's prompt from one the harness submits; rule 2 of
[§ 1](#1-what-the-product-should-do) fails without it, on the ordinary route of one background helper
reporting back while another's prompt waits.

| | Fix | The mechanism it turns on | Costs |
|---|---|---|---|
| P1 | read `UserPromptSubmit.source` | a harness field naming who submitted | **not available**: absent from both prompts measured ([§ 2.3](#23-a-prompt-the-harness-submits-measured)) |
| P2 | every prompt clears (today's line 2944, unchanged) | none | a helper reporting back clears another helper's waiting prompt: round 1's blocking finding, 329 of 1147 prompts on this seat's record |
| P3 | count the helpers that stopped and owe a report, and read the next prompts as theirs | reporter state per session, journaled | a person typing just after a helper stops is read as the report, and the report then clears the wait; a harness that batches two reports into one prompt leaves the count wrong for the session's life |
| **P4** | **a prompt whose text opens with `<task-notification>` is the harness's** (chosen) | the envelope the harness wraps a helper's report in, measured, and cited from the binary's own contract | reads the first characters of the prompt, in the hook, and sends nothing of it. Rests on a format the public reference does not state: if the harness changes it, a helper's report clears a wait again, which is today's behaviour on that route. A predicate shows it ([§ 5.4](#54-what-the-reporter-counts)) |

**P4 touches two ratified rules, and is named against both in
[§ 9](#9-amendments-to-ratified-documents).** `EVENT-SCHEMA.md § 6.12` says there is no notification
classifier and must not be one; that rule is about matching the harness's English wording when a field in
the same payload names the kind, and here no field does and the text matched is a tag the harness writes
for a program to read. And `§ 6.0` rule 2 (lines 2439-2450) says no branch of a payload read decides
whether to emit, with one carve-out for `Notification`, and that *"adding a second carve-out is a
review-blocking change"*; `§ 3.4` rule 2 says a classifying predicate labels and never suppresses. P4 is a
second carve-out of the kind that rule describes, a hook that fires for reasons outside the subject: it
withholds one `attention.resolved`, never the `turn.start`, and counts both branches. Its reviewer is asked
to rule on it by name ([§ 10](#10-the-rulings-and-what-is-still-asked)).

### 4.3 What frees a wait whose harness died, and the fifth review's defect

Today the server resolves every open request of a seat when any session of the seat starts, and the
reporter is not told. The fifth review found what that does once the reporter holds a request longer:

> terminal 1 holds a request through a never-closing call; a second terminal starts; the server clears;
> terminal 1 prompts again; the reporter joins the ask to the request it still holds and sends nothing;
> the desk shows nobody needed.

Checked against the code: the server's rule is `Projector.php:401-415`; the reporter's `SessionStart`
handler (`fleet-reporter.js:2866-2909`) touches no attention record; and a second ask in a session that
holds a request sends nothing today (`:3308`) and under this design
([§ 5.1](#51-the-reporter)). The finding is right, and its cause is that **two parties each decide whether
the request is open, on different events.** The same route exists for a harness killed while waiting and
then resumed.

| | Fix | Gets right | Costs |
|---|---|---|---|
| **M** | **both ends apply one rule to one event** (chosen): at a `SessionStart` whose `source` is `startup`, `resume` or `fork`, the reporter forgets every request of the seat opened before it and sends nothing; the server resolves the same requests at the `session.start` it receives | both routes: the next prompt in terminal 1 opens a new request and the sign goes up. No new event, enum or field | keeps today's limit: a second terminal starting takes the first terminal's sign down while its prompt waits ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)) |
| N | the server stops resolving on another session's start; only the request's own session starting again ends it | a second terminal no longer touches the first terminal's wait | a harness killed while waiting and started fresh, with a new session id, leaves its desk reading "needs a person" with no session a person can type into: the flusher's silence close skips a waiting session (`fleet-reporter.js:5327`), so nothing ends it but the 16-session cap. **Rejected**: an unbounded wrong sign nobody can clear |
| O | N, plus the reporter checks whether the waiting session's harness process is alive | both | the reporter records no harness process id today, and a hook's parent process is not established to be the harness. **Rejected**: new mechanism on an unverified fact |
| Q | every ask is sent, each with a request id of its own, and the reporter resolves them all together | the server can never miss an ask | amends *at most one request per session* (`§ 6.12`) and what the server's duplicate counter means, for a state M already removes |

---

## 5. The design

### 5.1 The reporter

**At the ask** (`openAttention()`), the request records `waits`: every agent of the session that could be
the one waiting, each with the calls it has open that could be waiting on a prompt.

- **Which calls count.** Every open call of the session, except a dispatch already bound to a helper that
  has started (`child_agent_id` set): that launch was allowed. A dispatch not yet bound counts, under the
  agent that issued it.
- **A permission ask** (`permission_required`, from either hook) records each agent that has a call that
  counts, with those calls. The asker is among them, because its call opened before its prompt
  ([§ 2.2](#22-what-each-hook-payload-carries)).
- **Any other ask** (`input_awaited`, `elicitation`), and a permission ask that finds no call that counts,
  records every agent the reporter knows to be alive in the session: `main`, each helper bound to an open
  dispatch, and each agent with a call open. Each is recorded with its calls that count, which may be none.
- `call_id` on the wire keeps today's meaning: the one open call, when exactly one is open.

**An agent drops out of `waits`** when either of these arrives after the ask, and on nothing else. A new
call of its own is not one of them, and neither is a reap the reporter infers (the flusher's restart reap,
the orphan ceiling, the session cap's eviction):

| Event | Hook | Why it proves the agent is not waiting |
|---|---|---|
| **C**: each call recorded for it has closed by its own hook, where it has any | `PostToolUse`, `PostToolUseFailure`, and the two other sites that call `grantOnClose()` today: a background dispatch's launch (`:3094`), and a dispatch's close arriving after its `SubagentStop` (`:3078`) | everything it could have been asking about came back |
| **T**: its turn ends | `Stop` or `StopFailure` for `main`; `SubagentStop` for a helper; or its parent's `Stop` reaping the dispatch bound to that helper, the existing backstop for a `SubagentStop` that never arrives (`turnReapScope()`, `:2593-2602`) | an agent that has finished responding is not waiting on a prompt |

**The request ends at the first of these**, and the reporter's record of it goes with it:

| # | Exit | Sent | Rule of [§ 1](#1-what-the-product-should-do) |
|---|---|---|---|
| 1 | `waits` is empty | `granted` if any recorded call closed by its own hook, other than `aborted`, since the ask; else `human_input`: no recorded call ran and every recorded agent's turn ended, which is a person refusing or dismissing. Both with `resolution_source: call_close` | 3 |
| 2 | **a person's prompt in that session** | `human_input`, `user_prompt_submit`, before the `turn.start`, as today | 4 |
| 3 | `PermissionDenied` in that session | `denied`, as today | — |
| 4 | that session's end, or any reap of it | `session_ended`, as today | — |
| 5 | a session of the seat starts with `source` `startup`, `resume` or `fork` | **nothing**: the server resolves the same requests at that `session.start` ([§ 5.2](#52-the-server)) | — |

No enum gains a member ([§ 6](#6-compatibility)).

**Exit 2: which prompts are a person's.** A `UserPromptSubmit` whose `prompt` opens with
`<task-notification>` is the harness delivering a helper's report
([§ 2.3](#23-a-prompt-the-harness-submits-measured)); it ends nothing, and its `turn.start` is sent as
today. Every other prompt in the session is taken as a person's and ends that session's request, whatever
`waits` holds. A prompt in another terminal of the seat ends nothing here: requests are keyed by session.
The test reads the first 19 characters in the hook; nothing of the prompt is sent, as before.

**Exit 5: a session starting on the seat.** In the `SessionStart` handler, when `source` is `startup`,
`resume` or `fork`, the reporter closes its record of every request of the seat whose `opened_at` is before
the stamp that hook's `session.start` carries: an `attention_close` journal record, and no event. `compact`,
`clear` and any other value close nothing. This is the same predicate, on the same event, as the server's
([§ 5.2](#52-the-server)), so after it neither end holds the request and the session's next ask opens a
new one.

**A second ask while a request is open joins it.** Today it is dropped, so answering the first prompt
clears the desk while the second waits. Instead the second notification adds to `waits` exactly what a
first ask of its kind would record at that moment. Nothing is sent: one request stays on the wire with its
first `request_id`, `call_id` and `open_calls`, and `attention_request_duplicate` still counts the ask. A
seat whose settings file still delivers `PermissionRequest` beside `Notification` gets one ask and one
join for one prompt, which records more agents and so stays up longer, never shorter.

**"The next prompt raises it again"** needs nothing of its own: each exit removes the request, so the next
notification in that session finds none and opens one, with a new `request_id`.

**A request with no `waits`** is one read from a snapshot or journal a reporter before `0.11.5` wrote: a
prompt that was waiting across the update. It has no exit 1; exits 2 to 5 end it.

**State.** `waits` and a `ran` flag ride the request's record in the index and the snapshot
(`fleet-reporter.js:4725`), and the `attention_open` journal record carries the first `waits`. A hook never
writes the set back: `EVENT-SCHEMA.md § 8.2` forbids a hook a read-modify-write of the index. A hook
appends what it saw, with the request's `request_id`, and the fold applies the records in journal order:

- `attention_join`: the agents a second ask adds, each with its calls. The fold leaves out a call the
  index does not hold open at that point in the journal.
- `attention_drop`: a call that closed by its own hook (with whether it ran), or an agent whose turn
  ended.

An agent recorded with calls is in `waits` until every one has a drop or its turn-end drop arrives; one
recorded with none, until its turn-end drop. A record for a request the fold does not hold open is ignored.
`grantOnClose()` is replaced by one function, called from the C and T sites above, that appends the drop
and resolves when `waits` comes out empty; it is the only place that decides exit 1.

**What this costs.** While no request is open, a close pays the one map lookup `grantOnClose()` already
pays, and a prompt one string comparison. While one is open, each C or T hook of that session appends one
journal record. No hook takes a lock it does not take today, none reads the journal twice, and nothing is
added to `PreToolUse`. A request waits on at most the index's 64 open calls. That is reasoning, not a
measurement; [§ 8](#8-the-build-in-small-pull-requests) requires the measurement.

### 5.2 The server

`SEAT_ACTIVITY_KINDS` loses `tool.end`, `turn.end` and `turn.start`. The server has no helper identity to
infer with, its `turn.start` carries nothing about who submitted the prompt, and the reporter sends a
resolution for exits 1 to 4. `isReporterInference()`'s `tool.end` arm then guards a kind no longer in the
set and goes with it; its `session.end` arm stays.

What the server keeps is what no reporter can send: a session ending, and a harness killed while waiting,
seen as the seat's next session start. **That exit narrows to the starts that can follow a kill: a
`session.start` resolves only when its `source` is `startup`, `resume` or `fork`.** The reporter sends one
with `source` `compact` or `clear` from a harness that is running (`fleet-reporter.js:2866-2907`; the five
values are `EVENT-SCHEMA.md § 6.0`, line 2329), so today one terminal compacting or clearing drops another
terminal's wait. A cleared session's own `session.end` still resolves its own request.

**The invariant that closes the fifth review's defect: the server ends a request by its own rule only on
an event at which the reporter ends its record too.** Two such events remain, the request's own session
ending and a session of the seat starting with one of the three sources, and exits 4 and 5 are the
reporter's half of each.

### 5.3 Sequences

| # | Sequence | Today | With this design |
|---|---|---|---|
| 1 | one command asks; granted; it closes | cleared at its close | the same |
| 2 | card route 1: an agent starts two commands, the first asks, the second finishes | **cleared while waiting** | stays up; cleared when the first closes |
| 3 | card route 2: helper A's command asks, helper B's finishes | **cleared while waiting** | B drops out, A remains; stays up |
| 4 | as 3, A is granted and closes while B's command runs another two minutes | cleared early at B's first close | stays up until B's command closes, or the person types in that terminal |
| 5 | an agent has a blocked command that never closed, then asks on a new one; granted | cleared at any close | stays up until that agent's turn ends, or the person types in that terminal |
| 6 | a person refuses; the agent carries on | reporter holds it; server clears at the next `tool.end` | stays up until that agent's turn ends, then `human_input`; or until the person types |
| 7 | a person refuses the main agent's command, which stops its turn, then types a new instruction | cleared at the prompt | the same: exit 2 |
| 8 | a person dismisses one command of a background helper; the helper carries on | cleared at any close | stays up until that helper stops, or the person types |
| 9 | a background helper asks; the parent's turn ends | server clears at `turn.end`, **while waiting** | the helper remains; stays up |
| 10 | the reporter restarts under a waiting prompt | stays up | stays up |
| 11 | the harness is killed while waiting | cleared at the seat's next session | the same, at that session's `startup`, `resume` or `fork`, by both ends |
| 12 | an agent opens a command while an earlier one of its own still waits on its prompt | cleared when that command closes | stays up: a new call ends nothing |
| 13 | helper A asks; helper B starts a command after that and it asks too; A is approved | the second ask is dropped; **cleared at A's close while B waits** | the second ask adds B's command; A drops out, B remains; stays up |
| 14 | background helper A asks; background helper B finishes and the harness submits B's report as a prompt | **cleared `human_input` while A waits**, by the reporter and by the server's `turn.start` | the prompt opens with the harness's envelope and ends nothing; stays up |
| 15 | the agent asks for input with no call open; the person answers by typing | reporter and server clear at the prompt | the same: exit 2 |
| 16 | a seat's rule asks before a helper starts; the agent starts one in the foreground; the person approves; the helper works forty minutes | cleared at the helper's first finished command | stays up for the forty minutes, until the dispatch closes, unless the person types in that terminal first |
| 17 | as 16, started in the background | cleared at the launch's close | the same: the launch's `PostToolUse` is the dispatch's close for this purpose |
| 18 | the agent waits on a foreground helper; that helper asks for input, or a tool of its raises a dialog; the person answers in the dialog | cleared at any close | `main` and the helper were each recorded; stays up until the helper stops and the main agent's turn ends, or the person types |
| 19 | on the seat of 16, the agent sends two launches in one message; the first prompts; the second's `PreToolUse` fires | cleared at any close | stays up: both dispatches are recorded |
| 20 | one terminal waits on a prompt; another terminal of the seat compacts or clears | **cleared while waiting**, by the server | stays up |
| 21 | one terminal waits on a prompt; a second terminal starts on the seat | **cleared while waiting**, by the server | the same, by both ends: [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits) |
| 22 | terminal 1's request is still open after its answer (sequence 5); a second terminal starts; terminal 1 prompts again | shown, unless the reporter still holds the first request | both ends dropped the first request at the start; the prompt opens a new one; **shown** |
| 23 | the harness is killed while waiting, then resumed; the agent prompts again | as 22 | as 22 |
| 24 | a background helper's prompt waits; the person types into the main conversation | cleared at the prompt, **while waiting** | the same: ruling 2's accepted early drop |
| 25 | the person types an instruction; the agent later prompts again | shown | a new request, about six seconds after the prompt appears |

### 5.4 What the reporter counts

One predicate and five counters, none read by any rule:

- **`prompt_from_harness`**, a predicate with both branches counted on the heartbeat, as
  `EVENT-SCHEMA.md § 3.4` rule 2 requires: whether a `UserPromptSubmit` opened with the envelope. It is
  the one thing here that gates an emission ([§ 4.2](#42-which-prompts-are-a-persons)). On a seat whose
  `dispatch_background_launch` counter moves, a `true` branch that stays at zero says the envelope changed
  and helpers' reports are clearing waits again.
- `attention_request_agent_named` and `attention_request_agent_unnamed`, at the ask: whether the payload
  carried an `agent_id`. One `named` on any seat settles [§ 3](#3-the-route-through-a-helper)'s question.
- `attention_request_agents.<n>`, `n` in `1`, `2`, `3plus`, at the ask: how many agents the request
  recorded.
- `attention_wait_held_by_dispatch`, when an agent leaves `waits` because a dispatch recorded for it closed
  on its helper finishing: sequence 16, each time it runs its full length.
- `attention_request_no_call`, at the ask: a permission ask that found no call that counts.
- `attention_closed_at_session_start`, per request exit 5 closes: how often a session starting on the seat
  ended a wait, which is sequence 11 and sequence 21 together.

### 5.5 Every request, against every exit

Every request the reporter can open (`NOTIFICATION_KIND`, `fleet-reporter.js:188-194`, and the earlier
version's `PermissionRequest` entry), by what it records. **C** and **T** are
[§ 5.1](#51-the-reporter)'s two events. **Exits 2 to 5 end every row and are not repeated**: a person's
prompt in that terminal, a denial, the session's end, a session starting on the seat.

| # | Request | Records | Ends by exit 1, when the person says yes | Ends by exit 1, when the person says no | Stays up after the answer, until the person types there |
|---|---|---|---|---|---|
| 1 | `permission_prompt` or `worker_permission_prompt`; one agent has calls that count, all commands | that agent, its commands | C, at the command's close | T, at the end of that agent's turn | on a yes, only when a command of that agent that never closes was open beside the asker: then until T. On a no, until T |
| 2 | the same; several agents have calls that count | each, with its calls | the asker's agent by C; each other agent by C or T | every recorded agent by C or T | until each other agent's calls close, and until its turn ends where one never does |
| 3 | the same; a call that counts is a dispatch: its launch is waiting for approval, or its helper started and could not be bound | the issuing agent, with the dispatch | background: C, at the launch's `PostToolUse`. Foreground: C, at the dispatch's close, after the helper's whole run | T | the helper's whole run (sequence 16) |
| 4 | the same; no call counts | every agent alive, none with calls | T, each | T, each | until every agent alive at the ask has ended its turn |
| 5 | `agent_needs_input`, `elicitation_dialog` or `elicitation_url_dialog` | every agent alive, each with its calls that count | each by C or T; one recorded with no calls by T only | the same; a declined dialog ends its call | until every agent that had no call open at the ask has ended its turn, and as row 2 for the others |
| 6 | a request read from a record an earlier reporter wrote | nothing | not by exit 1 | not by exit 1 | until exit 2, 3, 4 or 5 |

No row is without an exit: every session ends, and every terminal a person can reach can be typed into.

---

## 6. Compatibility

**The wire does not change shape.** No field is added, none changes type, and no enum gains a member:
`granted`, `human_input`, `call_close` and `user_prompt_submit` exist today. `human_input` with `call_close`
is a new pairing of two existing members; the ingest holds each field to its own member set and checks no
pairing (`server/app/Ingest/KindRegistry.php:360-374`). So `schema_version` does not move and
`docs/VERSIONING.md § Wire compatibility` rule 4 is not engaged.

**Readers of the label.**
`grep -rn "user_prompt_submit\|human_input" server/app server/public/js --include=*.php --include=*.js | grep -v vendor`
prints `KindRegistry.php`'s two member lists, and two readers that count `granted`, `denied` and
`human_input` as a person's answer: `Read/Headlines.php:24` (the lobby's *requests answered*) and
`Stats/Collector.php:46`. Neither reads `resolution_source`, and both stay right: each of the three is still
a person answering. What moves is how long a desk is counted `blocked` on the stats page, by the time the
sign stays up after an answer ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer)). A request exit 5
closes is the server's `seat_activity`, as today, and counts as not answered, as today.

| Reporter | Server | What a viewer gets |
|---|---|---|
| old | old | today's defect |
| old | new | **safe, and the state the build passes through.** The old reporter still sends `granted` early and `human_input` at every prompt, a helper's report included: today's defect on that seat until it updates, and it already shows `update_required` (`docs/VERSIONING.md § The reporter's own version`). Slower than today wherever the old reporter sends nothing and the old server used to clear at the next finished command or ended turn: a refused command the agent carries on from, a foreground launch that asked (for its helper's whole run), and a command approved and then interrupted. Each then stays until the next prompt in that terminal or its session's end |
| new | old | **worse than today in one case, so it is never a merged state.** The old server clears the desk at the session's next `tool.end`, `turn.end` or `turn.start` while the reporter still holds the request; a second prompt then joins it and sends nothing |
| new | new | the rule of [§ 1](#1-what-the-product-should-do), with [§ 7](#7-limits-and-what-could-falsify-this)'s limits |

**The server half ships first.** Pull request 2 is not merged before pull request 1, and a seat takes
reporter `0.11.5` only from a release whose server half is deployed
([§ 11](#11-across-the-boundary)).

**Stored rows.** `attention_requests.resolution` keeps `seat_activity` in its set
(`FLEET-STATE.md § 6.4`, line 2013): the remaining server exit still writes it. No migration.

---

## 7. Limits, and what could falsify this

### 7.1 Where the sign stays up after the answer

**Accepted by ruling 2, in its own words: until the person next types in that terminal or the turn ends,
whichever is first; on an unattended long turn it can still be an hour.** Each row ends by itself.

| Case | How long, with nobody typing | What shows it |
|---|---|---|
| A recorded call that never reports a close: a command a guard hook blocked or the permission layer refused, open at the ask (sequence 5) | until that agent's turn ends. Ordinary on a seat with guard hooks: 288 commands on this seat's record closed only by a reap, and the 217 closed at a turn's end lived a median of 181 s and up to 15932 s | long `waited_ms` on `granted` |
| A prompt the person refuses, the agent carrying on (sequences 6 and 8) | until that agent's turn ends | `human_input` with `call_close` |
| Another agent had a call open at the ask (sequence 4) | until that call closes, or as the first row when it never does | `attention_request_agents.2` or `.3plus`, with long `waited_ms` |
| A launch that needed approval, run in the foreground (sequence 16) | the helper's whole run. Today the sign drops at that helper's first finished command, so with nobody typing this is longer than today. Not verified that the launch tool ever prompts without a rule asking it to | `attention_wait_held_by_dispatch` |
| An ask that is not a permission prompt and is answered in a dialog, or a permission ask that finds no call (sequence 18) | until every agent alive at the ask has closed its recorded calls or, having none, ended its turn | long `waited_ms` on `elicitation`; `attention_request_no_call` |
| A recorded helper ends with no `SubagentStop` | until its parent's next `Stop` reaps the dispatch bound to it; with no such `Stop`, until the session's end or exit 2 | a desk `blocked` across work, dated by `blocked_since` |

**Not verified, and it sets how much ruling 2 helps during a running turn:** whether an instruction typed
while the agent is mid-turn fires `UserPromptSubmit` when it is typed or when the harness delivers it. If
only at the turn's end, typing shortens none of these rows inside one turn; it still ends every wait left
over when the turn is done, and sequence 7.

### 7.2 Where it can drop while a prompt waits

| Case | Standing | What shows it |
|---|---|---|
| A person types into the main conversation while a background helper's prompt waits (sequence 24) | **accepted by ruling 2.** Nothing raises the sign again until that helper prompts again. Whether the terminal permits it is not verified ([§ 3](#3-the-route-through-a-helper)'s measurement answers it) | `human_input` with `user_prompt_submit` on a seat whose prompt is still up |
| The same, by `/clear` in that terminal: the session ends and a running helper is carried to the new one (`fleet-reporter.js:2678-2685`) | today's behaviour, unchanged, and the same act: a person typing in that terminal | `session_ended` |
| **A second terminal starts on a seat while the first waits on a prompt** (sequence 21) | **today's behaviour, kept, and not ruled on by the operator.** It is another terminal's activity taking a sign down, against rule 2 of [§ 1](#1-what-the-product-should-do). The reporter and server cannot tell a second terminal's start from a restart after a kill, and that start is the only thing that frees a wait whose harness died ([§ 4.3](#43-what-frees-a-wait-whose-harness-died-and-the-fifth-reviews-defect), fix N). The first terminal's next prompt raises the sign again. This seat's record holds 4 `startup` in five and a half days | `attention_closed_at_session_start` |
| A prompt the harness submits that is not a helper's report: a scheduled task firing, or a message from another session ([§ 2.3](#23-a-prompt-the-harness-submits-measured)) | taken as a person's, so it ends that terminal's wait. **Not defended**: it needs a scheduled task or a peer's message to land in a terminal while a prompt waits there, and what those prompts carry is not measured | `prompt_from_harness` cannot show it |
| The harness changes the envelope | a helper's report ends a wait again, today's behaviour on that route | `prompt_from_harness` `true` at zero beside a moving `dispatch_background_launch` |
| A seat on a reporter before `0.11.5` | today's defect on that seat ([§ 6](#6-compatibility)) | `update_required` |

### 7.3 What is deliberately not defended

Each needs a lost hook, two hooks inside one hook's run time, or a state no ordinary use reaches. None is a
safety hazard, so none gets mechanism.

| State | Why it is left | Effect if it happens |
|---|---|---|
| A closing hook reads the journal, a second ask's join lands, and the closing hook then resolves a request that now also waits on the joiner | two hooks of one seat within one hook's run. On a light-hook seat it cannot happen: the flusher interprets deliveries one at a time. The earlier draft took the seat's write lock and read the journal a second time to close it; that put work under the lock every hook of the seat waits on, for a race nobody can force | the second prompt is not shown |
| Two closing hooks each miss the other's drop and both leave the request standing | the same race | a late clear: the session's next close, turn end or typed prompt ends it |
| A request opened by one hook in the instant another hook's `session.start` is being written | the same race | the server resolved it and the reporter holds it; ends at that terminal's next exit |
| The asker's call is not in the ledger while other agents' calls are: its `PreToolUse` was lost | a lost hook | a permission wait that drops when the other agents' calls close |
| A launch waiting for approval is the only unbound dispatch when a `SubagentStart` arrives for an agent no dispatch of the session launched, and the sole-unbound rule binds it (`fleet-reporter.js:3167-3177`) | not established that the harness fires `SubagentStart` for such an agent; the earlier draft's "exclusive binding" change did not close this either, and is dropped | the launch looks approved and is not recorded |
| A lost `attention.resolved`, or a reporter bug that leaves a request open | transport loss with its neighbours delivered | the desk stays `blocked` until that terminal's session ends or a session starts on the seat. The server's `tool.end` rule used to hide this |
| The 16-session cap evicts a session whose agent is still waiting | already stated and unguarded in `EVENT-SCHEMA.md § 6.13` (card#9527) | unchanged |
| A person's instruction that itself opens with `<task-notification>` | nobody types that | their typing does not clear the sign |
| The notification for a helper's prompt fires under a session id of its own | not verified ([§ 3](#3-the-route-through-a-helper)) | the request opens under a session the floor does not know; this design neither helps nor harms it |

**A sibling of this defect, reported and not fixed here.** `PermissionDenied` for one command resolves a
request that is about another (`fleet-reporter.js:3270-3275`). It needs auto mode to deny one command while
another of the same session waits on a person, which is not verified to happen. The payload carries
`tool_use_id`, so the fix is to ask whether the denied call is one the request recorded.

### 7.4 The wording a viewer and an installer read

Pull request 3's limit text and pull request 2's changelog note say this, in these terms. Pull request 1's
note says what the server stopped ending a wait on, and that the rest arrives with reporter `0.11.5`:

> The pennant stays up until every agent that could have been the one asking has finished what it had open
> or ended its turn, or until you type an instruction into that terminal. So it can stay up after you have
> answered: with a command a guard hook blocked earlier in the turn, you approve a prompt and the pennant
> stays until the turn ends or you next type there. With two helpers out, you approve one after ten seconds
> while the other is two minutes into a five-minute test, and the pennant stays three more minutes. It
> comes down early in two cases: you type into the main conversation while a background helper's prompt is
> still waiting, and a second terminal starts on the seat. The next prompt raises it again.

---

## 8. The build, in small pull requests

**The order is fixed: the server half, then the reporter half, then the documents.** The reporter half
merged over an old server hides a second prompt ([§ 6](#6-compatibility)).

### The population each must cover

- Every site that calls `grantOnClose()`: `grep -n "grantOnClose(" fleet-reporter/fleet-reporter.js`.
- Every site that ends an agent's turn: `grep -n "case 'Stop'\|case 'SubagentStop'" fleet-reporter/fleet-reporter.js`.
- Every statement of the server's activity exit:
  `grep -n "next activity event\|any session on the seat start\|any session starting" docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md`
  and `grep -n "tool\.end" docs/design/FLEET-STATE.md | grep -i "exit\|activity\|resolve"`.
- Every statement that a prompt ends a wait:
  `grep -n "UserPromptSubmit" docs/design/EVENT-SCHEMA.md | grep -i "attention\|resolve\|human"`.
- Every statement of the limit this removes: `grep -n "16008" docs/design/*.md`.

### The reporter's cost, which the reporter pull request must state

The operator's rule is that the reporter is never a compute burden on the agent or its host, and every
reporter change states its measured cost. [§ 5.1](#51-the-reporter)'s account is reasoning. Pull request 2
measures four hook runs, before and after, 25 runs each on the same host in one sitting, by the method of
`plan-15513-light-hook.md`'s table, and states every median of processor time in its changelog note:

1. a `PostToolUse` with no request open;
2. a `Notification` that joins an open request;
3. the `PostToolUse` that resolves a request;
4. a `UserPromptSubmit` with a request open.

On a light-hook seat the hook only delivers and the flusher interprets (`plan-15513-light-hook.md`), so the
same four are measured there as the flusher's processor time for each delivery.

### The tests, and the defect that turns each red

A test that passes on a broken build proves nothing, so each is seen red once on the defect named, which is
then removed. Where the defect is today's code, the test is written first and seen red before the fix.

| # | Pull request | Test | Asserts | Planted defect that turns it red |
|---|---|---|---|---|
| S1 | 1 | `At5BlockedTest`, the rewritten `test_the_seats_next_tool_end_...` | the seat is still `blocked` after the waiting session's next `tool.end`, `turn.end` and `turn.start` | today's code: any of the three kinds left in `SEAT_ACTIVITY_KINDS` |
| S2 | 1 | new | a `session.start` with `source` `compact`, and one with `clear`, from another session of the seat, and a `compact` of the waiting session, each leave it `blocked` | today's code: no `source` filter |
| S3 | 1 | new, one case per source | `startup`, `resume` and `fork` from another session each resolve it `seat_activity` | the filter written as `startup` only |
| S4 | 1 | new | a reporter's `attention.resolved` with `human_input` and `call_close` clears `blocked` | `attentionResolved()` returning early for that pairing |
| S5 | 1 | the two relabel and long-wait tests, driven from a `startup` | the server resolves `seat_activity`, the reporter's later resolution relabels it, and an hour's wait is counted once | the `session.start` exit removed: nothing is resolved for the reporter to relabel |
| R1 | 2 | selftest, card route 1 | no `attention.resolved` after the second command's `PostToolUse` | today's code: `grantOnClose()`'s `call_id === null` arm |
| R2 | 2 | selftest, typing clears | with `waits` holding a never-closed call, an ordinary `UserPromptSubmit` emits `attention.resolved(human_input, user_prompt_submit)` before its `turn.start` | exit 2 removed, which is ruling 1 without ruling 2 |
| R3 | 2 | selftest, a helper's report | a `UserPromptSubmit` whose prompt opens with the envelope emits `turn.start` and no `attention.resolved`, and counts `prompt_from_harness` true | the envelope test removed: today's line 2944 |
| R4 | 2 | selftest, the next prompt raises it | after R2, a `permission_prompt` notification emits an `attention.request` with a new `request_id` | exit 2 sending the resolution but leaving the record in the index |
| R5 | 2 | selftest, sequence 22 | session 1 holds a request; `SessionStart(startup)` for session 2; a notification in session 1 emits a new `attention.request` | exit 5 removed: the fifth review's defect |
| R6 | 2 | selftest, sequence 23 | the same with `SessionStart(resume)` for session 1 itself | exit 5 written as `startup` only |
| R7 | 2 | selftest, sequence 20 | session 1 holds a request; `SessionStart(compact)` and `(clear)` for session 2; the asker's close then emits `granted` with the first `request_id` | exit 5 without its `source` test |
| R8 | 2 | selftest, sequence 13 | after the join, A's close emits nothing; B's close emits `granted` | the second ask dropped: today's line 3308 |
| R9 | 2 | selftest, sequences 1 to 10, 12, 14 to 19 and each row of § 5.5 | the emitted events of each | per sequence, the exit it turns on removed; sequence 12 by adding a new call as an exit |
| R10 | 2 | selftest, an inferred reap | the flusher's restart reap under an open request emits no `attention.resolved` | the new function called from `reap()` |
| R11 | 2 | selftest, across processes | a request with one join and two drops, each written by a separate hook process, resolves at the last drop | `applyIndexRecord()` not applying `attention_join` |
| R12 | 2 | selftest, § 5.5 row 6 | a request restored without `waits` survives a command close and ends at an ordinary prompt | a missing `waits` read as empty |
| R13 | 2 | selftest, no request open | a `PostToolUse` appends no attention record to the journal | the drop appended unconditionally |
| D1 | 3 | `grep -n "clears early\|card#16008" docs/design/plan-15935-delight.md docs/design/plan-16106-helper-ceiling.md` | prints only text that states the new rule | before the edit it prints the limit as open |

### Pull request 1 — the server stops inferring from commands, prompts and living sessions

> Build `docs/design/plan-16008-permission-wait.md § 5.2` for card#16008. In
> `server/app/Fold/Projector.php` remove `tool.end`, `turn.end` and `turn.start` from
> `SEAT_ACTIVITY_KINDS`, remove the `tool.end` arm of `isReporterInference()`, and make a `session.start`
> resolve only when its `source` is `startup`, `resume` or `fork`: `compact`, `clear` and any other value
> resolve nothing. Rewrite both docblocks to describe what remains.
>
> Write tests S1 to S5 of the plan's § 8 table, and see each red on the defect the table names before
> the fix or with the defect planted. In `At5BlockedTest` these stop testing what they claim once neither
> a `tool.end` nor a `turn.start` is an exit, so each is driven from another session's `session.start`
> with source `startup`: `test_the_reporters_resolution_relabels_the_seat_activity_inference`,
> `test_a_wait_of_an_hour_or_more_is_counted_once`, the *stamped before the request* control of
> `test_events_that_are_not_the_agents_next_status_update_leave_it_blocked`, and the end of
> `test_another_sessions_activity_leaves_the_request_blocked`. `test_the_seats_next_prompt_resolves_it`
> becomes a control of S1. Check every existing test that resolves by a `session.start` for the source it
> sends, and `server/tests/Feature/Sweep/SweepJobsTest.php`'s use of `seat_activity` the same way.
>
> Amend the server's rows of the plan's § 9 table. Run `python3 tools/design/verify-fleet-state.py` and
> `python3 tools/design/verify-event-schema.py`.
>
> No migration: the enum members stay. Add `docs/changelog.d/16008-server.md`, saying what no longer ends a
> wait and that the rest arrives with reporter `0.11.5`. Title ends `(card#16008) [no-close]`.

### Pull request 2 — the reporter waits on agents, and a person's prompt clears

**Not started before pull request 1 is merged.**

> Build the reporter half of `docs/design/plan-16008-permission-wait.md § 5.1` and `§ 5.4` for card#16008.
>
> **First:** confirm pull request 1 is merged. Then run the plan's Appendix B on the harness version
> installed that day and read whether the prompt carrying a helper's report still opens with
> `<task-notification>` and whether either prompt carries `source`. If the envelope is gone, stop and
> report it: § 4.2's choice rests on it. If `source` has appeared, report that and build as planned.
>
> In `fleet-reporter/fleet-reporter.js`: `openAttention()` takes the notification kind and records `waits`
> as § 5.1 states it, with a `ran` flag, in the index entry and in the `attention_open` journal record, and
> counts § 5.4's counters. It reads no agent from the payload but for the `named` counter. A second ask
> while a request is open appends `attention_join`, emits nothing and still counts
> `attention_request_duplicate`. Replace `grantOnClose()` with one function that appends `attention_drop`
> and resolves when `waits` is empty; call it from every site `grep -n "grantOnClose("` prints, and from
> `Stop`, `StopFailure` and `SubagentStop` after their reap. `PreToolUse` calls nothing, and a reap the
> reporter infers changes nothing. `applyIndexRecord()` applies the two new records in journal order as
> § 5.1's *State* says. Take no lock and make no second journal read for any of it.
>
> `UserPromptSubmit` (line 2944) resolves the session's request only when the prompt does not open with
> `<task-notification>`, and counts the `prompt_from_harness` predicate on every prompt. `SessionStart`
> with `source` `startup`, `resume` or `fork` closes the reporter's record of every request of the seat
> opened before it, journaled, with no event, and counts `attention_closed_at_session_start`.
>
> Write tests R1 to R13 of the plan's § 8 table, each asserted on the emitted events and each seen red on
> the defect the table names. Build the notification payloads in the selftest. Add one shape to
> `fleet-reporter/fixtures/hooks/UserPromptSubmit.json` from the capture: the helper's report, its prompt
> replaced by the envelope's opening tag and a placeholder.
>
> Amend the reporter's rows of the plan's § 9 table. Run `python3 tools/design/verify-event-schema.py`.
>
> Bump `REPORTER_VERSION` to `0.11.5` (a patch: a fix, and a seat does nothing new) with
> `SchemaVersions::CURRENT_REPORTER_VERSION`, and add the `fleet-reporter/UPDATES.md` row. Measure the four
> hook runs the plan's § 8 lists, before and after, on an ordinary seat and on a light-hook seat, and put
> every median in `docs/changelog.d/16008-reporter.md`, with the plan's § 7.4 wording. Run no browser. Title
> ends `(card#16008) [no-close]`.

### Pull request 3 — the documents that carry the limit

> For card#16008, once pull requests 1 and 2 are merged: in `docs/design/plan-15935-delight.md` rewrite
> § 4.6's *Its limit* bullet, the § 4.1 row about a second helper's command finishing, § 8's sentence on a
> wait the server clears early, § 12's row and the owner's-information note that cite card#16008, to state
> what is now true: the permission-wait plan's
> § 7.4 wording, followed by a seat on a reporter before `0.11.5`. In
> `docs/design/plan-16106-helper-ceiling.md` correct the three places that call card#16008 open (§ 3's
> table, Question B, § 11.1). Change nothing else in either. Test D1 of the plan's § 8 table. Run
> `python3 tools/design/verify-floor.py`. Title ends `(closes card#16008)`.

---

## 9. Amendments to ratified documents

Each is a diff to the owning document, made in the pull request that makes it true, with this plan as the
reason. Line numbers are `dev` `a6d3a048`'s; § 8's commands re-find them.

| Document | Where | What it says now | What it will say | Pull request |
|---|---|---|---|---|
| `FLEET-STATE.md` | § 4.4, the activity exit row (line 690) | the waiting session's next `turn.start`, `turn.end`, `tool.end` or `session.end`, or any session starting | a session of the seat starting with `source` `startup`, `resume` or `fork`; the session-scoped kinds move to the not-an-exit rows, with the reason | 1 |
| `FLEET-STATE.md` | its opening summary (line 33), § 4.6's lead and its row for an open attention request (lines 842, 853), AT-D2-5's *seat's next activity* case (line 6839), decision 19 (line 8109), its copy of `D2-MUST` #5 (line 8572) | "its own session's next activity event or any session starting" | the same narrowing; AT-D2-5's green case becomes the session start, and gains the three not-an-exit kinds as controls | 1 |
| `EVENT-SCHEMA.md` | § 6.13 `D2-MUST` #5 (lines 3702-3708) and its § 12.6 copy (line 7014); *Why there is no timer*'s D2 sentence (lines 3680-3683); § 6.2 (lines 2708-2710) | the server clears on the session's next activity event or any session starting | the server clears on the session ending or a session of the seat starting with one of the three sources; who is affected: a seat on a reporter before `0.11.5` ([§ 6](#6-compatibility)) | 1 |
| `EVENT-SCHEMA.md` | § 6.13, the trigger line and the resolution table's second and third rows (lines 3631-3644); *Why the second row exists* (3663-3669) | `granted` at the request's `call_id` closing, or at any close when it has none | exit 1: the request waits on agents; `granted` or `human_input` with `call_close` when the last has left; why a call id cannot be learnt | 2 |
| `EVENT-SCHEMA.md` | § 6.13's `UserPromptSubmit` row (line 3642), § 6.3's sentence (lines 2745-2746), § 6.0's hook table row (line 2418) | every `UserPromptSubmit` resolves the session's request | a person's prompt does; one opening with the harness's task-notification envelope does not | 2 |
| `EVENT-SCHEMA.md` | § 6.3, *The prompt text never transits* (lines 2741-2743) | only the length is read | adds: the hook also tests the prompt's opening tag, sends nothing of it, and why this is not § 6.12's forbidden classifier ([§ 4.2](#42-which-prompts-are-a-persons)) | 2 |
| `EVENT-SCHEMA.md` | § 6.0 rule 2 (lines 2439-2450) and § 3.4 rule 2 (lines 1733-1737) | one hook, `Notification`, is carved out of *no payload read decides whether to emit*; a second carve-out is review-blocking | names the second: a `UserPromptSubmit` the harness submitted for a helper's report withholds the `attention.resolved` a person's prompt sends, counted on both branches as `prompt_from_harness` | 2 |
| `EVENT-SCHEMA.md` | § 6.0's `UserPromptSubmit.source` row (line 2354), and a new row | `source` DOCS-CITED, deliberately not read | adds: MEASURED absent at 2.1.358 headless; new row, MEASURED: a helper's report arrives as a prompt opening with `<task-notification>`, under a new `prompt_id` | 2 |
| `EVENT-SCHEMA.md` | § 6.12, *At most one attention request is open per session* (lines 3518-3522) and the `call_id` field | a second request is dropped | a second request joins the open one and is still counted; one request on the wire | 2 |
| `EVENT-SCHEMA.md` | § 6.13, *Why there is no timer*'s last sentences (lines 3683-3689) | a dead session's request stays in the reporter's index until the 16-session cap | the reporter closes its record at the seat's next `startup`, `resume` or `fork`, as the server does | 2 |
| `EVENT-SCHEMA.md` | § 9.3's counter table, § 9.4's predicates, the § 17 fixture appendix | — | § 5.4's counters and predicate; the fixture's second shape | 2 |
| `plan-15935-delight.md`, `plan-16106-helper-ceiling.md` | the places `grep -n "16008"` prints | the early clearing is open on card#16008 | § 7.4's wording | 3 |

`FLOOR.md` names `seat_activity` as a stored value in two places and says nothing of what produces it; it
is not amended.

---

## 10. The rulings, and what is still asked

**Ruled.** The two answers at the head of this plan. Ruling 2's stated consequences are
[§ 7.1](#71-where-the-sign-stays-up-after-the-answer) and the first row of
[§ 7.2](#72-where-it-can-drop-while-a-prompt-waits).

**Applied, and not ruled on.** Three things this plan does that neither ruling names, each for the seat
that maintains this repository to accept or send back:

1. **A second terminal starting still takes the first terminal's sign down** (sequence 21). It is today's
   behaviour and the price of freeing a wait whose harness died
   ([§ 4.3](#43-what-frees-a-wait-whose-harness-died-and-the-fifth-reviews-defect)). **Recommended: keep
   it**, and read `attention_closed_at_session_start` once seats that prompt run `0.11.5`.
2. **A helper's report is told from a person's prompt by its opening tag**
   ([§ 4.2](#42-which-prompts-are-a-persons), P4). It is a second carve-out to `EVENT-SCHEMA.md § 6.0`
   rule 2, which that rule calls review-blocking, so it is a decision and not a detail.
   **Recommended: P4.** The alternative that needs no carve-out, P2, breaks rule 2 of
   [§ 1](#1-what-the-product-should-do) on an ordinary route.
3. **The server stops counting a finished command, an ended turn and a prompt as the agent's status
   update**, which narrows how the ruling of 2026-09-14 has been read. On a seat whose reporter has not
   been updated, some waits stay until the person next types there ([§ 6](#6-compatibility)).

**Still asked, and it blocks nothing.** Fifteen minutes at an interactive terminal on a seat that prompts,
for [§ 3](#3-the-route-through-a-helper)'s measurement. **Recommended: once, before pull request 3**, so
its wording can say whether the early drop of sequence 24 can happen at all.

**Downstream.** The operator's answer on card#16106 (register item `opq-1798549087-ac1b`): a helper waiting
on a person, and its desk, keep showing the wait until it is answered, built after this card. This plan
gives it the wait that no longer clears on another agent's activity; sequence 24 is the one place a
waiting helper's sign can still come down.

---

## 11. Across the boundary

| Condition | Declared by | Checked by | What neither end can verify |
|---|---|---|---|
| Every end of a wait arrives as an `attention.resolved`, except the two the server reads for itself: the session's end, and a session of the seat starting with `source` `startup`, `resume` or `fork` | the reporter, from `0.11.5` (`EVENT-SCHEMA.md § 6.13`) | nobody mechanically: the server no longer infers one from commands or prompts | that a given seat's reporter is `0.11.5` or later, except by the `reporter_version` its batches carry, which the floor shows as `update_required` |
| The server resolves by its own rule only on an event at which the reporter closes its record too, by the same predicate | both, in one sentence of `EVENT-SCHEMA.md § 6.13` that names the three sources once | tests S2, S3, R5, R6 and R7, one side each | that the two lists stay equal after a later edit to either: no test reads both. `Projector.php` and `fleet-reporter.js` each cite that sentence |
| The server half is deployed before any seat runs reporter `0.11.5` | the release order of [§ 8](#8-the-build-in-small-pull-requests) | nobody mechanically | a seat that installs its reporter from a checkout ahead of its server |
| A `session.start` says whether it can follow a killed harness | the reporter, in `source` (`EVENT-SCHEMA.md § 6.0`; `fork` is DOCS-CITED there) | both ends | whether a `startup` is a restart after a kill or a second terminal |
| A helper's report reaches its parent as a prompt opening with `<task-notification>` | the harness; no public reference states it | the reporter's `prompt_from_harness` predicate, both branches on the heartbeat; pull request 2's first step re-measures it | the envelope in an interactive terminal, and the prompts of a scheduled task or another session's message |
| A helper's hooks carry the parent's `session_id` and the helper's `agent_id` | the harness | the reporter's `agent_scope_subagent` predicate | whether `Notification` follows the same rule ([§ 3](#3-the-route-through-a-helper)) |
| A call's `PreToolUse` fires before its permission prompt | the harness; measured for a refused call (`EVENT-SCHEMA.md § 6.0`) | `attention_request_no_call` | a prompt whose call opened under another session |

---

## 12. What the reviews and the rulings changed

Five design reviews and two rulings are recorded on card#16008. What each left in this document:

| Source | Finding or answer | Where it stands now |
|---|---|---|
| Round 1, F1 | a helper's report is a prompt, and every prompt ended the wait | exit 2 excludes it by its envelope ([§ 4.2](#42-which-prompts-are-a-persons)); the server's `turn.start` exit is removed |
| Round 1, F2 | a second ask was dropped | it joins ([§ 5.1](#51-the-reporter)) |
| Round 1, F3; round 2, F2 | a hook must not write the set back; the fold was not order-safe | hooks append, the fold derives in journal order. **The write lock and second journal read added for round 2's race are removed in this revision**: the race needs two hooks inside one hook's run, and is listed in [§ 7.3](#73-what-is-deliberately-not-defended) |
| Round 2, F1 | a request with nothing recorded had no exit when the agent replied in text | such a request records every agent alive, and a typed answer is exit 2 |
| Round 3, F1 | the foreground launch is worse than today | stated in [§ 7.1](#71-where-the-sign-stays-up-after-the-answer); ruling 2 bounds it by typing |
| Ruling 1 | never drop while a prompt may be waiting | rules 2 and 3 of [§ 1](#1-what-the-product-should-do) |
| Round 4, F1 | an agent's new call was read as "moved on" | a new call ends nothing |
| Round 4, F2 | another terminal's compact or clear resolved a wait | only `startup`, `resume` and `fork` do, at both ends |
| Round 4, F3 | the reporter half over an old server hides a second prompt | the server half ships first |
| Round 4, F5 | make a launch's exact binding exclusive | **dropped**: no ordinary route to the state was found, and the route that does make a waiting launch look bound is a different one ([§ 7.3](#73-what-is-deliberately-not-defended)) |
| Round 5, blocking | after the server clears on a session start, the reporter holds the request and later prompts are never shown | exit 5 and [§ 5.2](#52-the-server)'s invariant; tests R5 and R6 |
| Round 5, minor | "one thing gets slower" was false for an old reporter with the new server | [§ 6](#6-compatibility)'s second row lists the three cases |
| Round 5, measurement | under ruling 1 alone, over an hour of sign in about a fifth of the stand-in cases | the question that produced ruling 2 |
| Ruling 2 | typing in that terminal clears its sign; the next prompt raises it | exit 2. With it went the earlier draft's two requests that "kept today's rules whole": a `PermissionRequest` ask is now an ordinary permission ask, and a request from an older record ends by exits 2 to 5 |

---

## 13. What was validated, and what was not

**Read at the source, at `dev` `a6d3a048`:** every reporter and server line cited above;
`EVENT-SCHEMA.md § 6.0`'s harness-fact rows, `§ 6.3`, `§ 6.12` and `§ 6.13` in full; `FLEET-STATE.md § 4.4`'s
table; the two new readers of `resolution` ([§ 6](#6-compatibility)); the operator register's two items and
the card's review records; the harness's hook reference for `UserPromptSubmit`, the common fields and the
hook list (2026-12-29).

**Run:** [Appendix B](#appendix-b--the-prompt-capture), once, which printed
[§ 2.3](#23-a-prompt-the-harness-submits-measured)'s table; the two spool counts dated 14:00 in
[§ 2.4](#24-what-this-seats-own-record-shows); every `grep` of [§ 8](#8-the-build-in-small-pull-requests)'s
population list and [§ 6](#6-compatibility); `python3 tools/design/verify-event-schema.py`,
`verify-fleet-state.py` and `verify-floor.py` on this tree.

**Not validated:**

- Anything about a real wait. This seat's record holds no attention event; every sequence in
  [§ 5.3](#53-sequences) is reasoned from the code and the reference.
- **Whether a terminal lets a person type an instruction while a background helper's prompt waits**
  (sequence 24), and whether an instruction typed mid-turn fires `UserPromptSubmit` before the turn ends.
- The envelope and the absence of `source` in an interactive terminal; the capture was headless, one run.
- Whether the harness submits a helper's report while a permission prompt is on screen.
- Both questions of [§ 3](#3-the-route-through-a-helper).
- That a permission prompt's call is always open in the ledger when its notification fires. The order is
  measured for a refused call, not for a prompted one.
- Whether prompts are shown one at a time; the join is right either way.
- Which agent an `agent_needs_input` or an elicitation is for, and what `worker_permission_prompt` is.
- That a refusal which stops the turn fires no `Stop`, and that `SessionStart` sends `fork`.
- [§ 2.4](#24-what-this-seats-own-record-shows)'s table was run for the earlier draft on 2026-12-29 and
  not re-run; the two reviews' figures there are taken from their record.
- How long the sign stays up after an answer on a seat that prompts, and the reporter's added cost, which
  is pull request 2's to measure.
- `tools/design/verify-harness-facts.py` reports nothing on this host: the build `EVENT-SCHEMA.md` declares
  its facts against is not installed, and the installed 2.1.358 bundle does not carry the hook
  declarations in the form that tool reads.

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

---

## Appendix B — the prompt capture

What [§ 2.3](#23-a-prompt-the-harness-submits-measured) ran. It starts one real headless session, which
uses the account the harness is signed in to, and loads only the project settings written here, so the
seat's own hooks and reporter do not run.

1. In an empty directory, write `.claude/settings.json` wiring `tools/at1-kill-vs-complete/capture.py`
   (hook name as its argument, `CAPTURE_FILE` in its environment) on `SessionStart`, `UserPromptSubmit`,
   `Stop`, `SubagentStart`, `SubagentStop` and `SessionEnd`.
2. From that directory run `claude -p "<prompt>" --setting-sources project --allowedTools "Agent,Task,Bash(sleep 3)" --output-format json < /dev/null`,
   with a prompt that asks for one background helper whose whole task is `sleep 3`, asks the agent to end
   its turn straight after launching it, and to reply with one word when the result arrives.
3. For each line of the capture print the hook name, the sorted key set of its payload, whether
   `prompt_id` equals the first prompt's, and the first 40 characters of `prompt` where there is one.
   Print nothing else of any payload.
4. Delete the capture and the directory.
