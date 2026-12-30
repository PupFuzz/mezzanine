# card#16008 — a wait for a person stays up until the agents that could have asked have moved on, or a person types in that terminal

**Status: built, in the three pull requests of [§ 8](#8-the-build-in-small-pull-requests).** Where it says
*today* it means before the build. It decides how the reporter and the server end a `blocked` state, and it amends `EVENT-SCHEMA.md` and
`FLEET-STATE.md` in the pull requests that build it ([§ 9](#9-amendments-to-ratified-documents)), never here.

**It is built on four rulings of the operator**, each recorded on card#16008:

1. **Never drop while a prompt may be waiting** (register item `opq-1798505137-2eec`). Another agent's
   finished command, ended turn or report does not take the sign down.
2. **Typing clears** (register item `opq-1798511787-7925`, option `typing-clears`). Keep rule 1, and keep
   one thing from today: when a person types an instruction into a terminal, that terminal's sign comes
   down, because a person has plainly just attended to it. The next prompt raises it again.

3. **Build it with three limits stated** (register item `opq-1798554486-7fcc`, option
   `build-with-limits`). The rule is built as ruling 2 chose it, and three cases in which the sign is
   wrong are accepted as limits and stated plainly in the floor documentation: refusing a prompt with a
   typed comment keeps the sign up until the turn ends, a second terminal starting takes the first
   terminal's sign down, and a scheduled task firing in a terminal takes that terminal's sign down
   ([§ 10](#10-the-rulings-and-what-is-still-asked)). This plan designs no mechanism for any of them.
4. **Two more limits accepted** (register item `opq-1798576049-cf66`, option `Limits`, 2026-12-30). The
   review of pull request 2 found two rare cases in which the sign comes down while a prompt is still on
   screen: the guessed close and the failed turn ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)).
   Both are stated beside the three of ruling 3, and this plan designs no mechanism for either.

**Note, 2026-12-30 (card#16167).** From reporter `0.11.13` a finish that carries its command's id is matched to that command
or to none, so the guessed close ends for it wherever this plan states it as a limit: *The sign can drop on a guess* in
[§ 1](#1-what-the-product-should-do), *Which call a close is of* in [§ 5.1](#51-the-reporter), the restart and other-terminal rows of
[§ 7.1](#71-where-the-sign-stays-up-after-the-answer), the guessed close of [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)
and item 4 of ruling 4. The operator approved it (`opq-1798654596-e5e9`). The limit stands as accepted for a finish that carries
no id, and on a seat before that version. The text below is the record as it was ruled on.

Read at `dev` `a6d3a048`. Every line number below is that commit's.

---

## 1. What the product should do

In a viewer's words, before any mechanism. A "terminal" is one session of a seat; a desk is a seat, and its
sign is up while any of its terminals has a wait open.

1. **A desk says "needs a person" from about six seconds after a prompt appears**, as today. The tab
   title count, the header count, the pennant and the alert all read that one fact.
2. **Nothing another agent does takes it down.** Not another command finishing, not another agent's turn
   ending, not a helper reporting back to the agent that started it, not a card or build event arriving
   in the terminal from a webhook, not another terminal of the seat compacting or clearing.
3. **It comes down when every agent that could have asked has moved on**: its commands came back, or its
   turn ended. An agent starting another command proves nothing.
4. **It comes down when a person types an instruction into that terminal**, whatever any agent is doing.
   A person was just there.
5. **The next prompt raises it again**, in that terminal, about six seconds after it appears.

What this costs ([§ 7](#7-limits-and-what-could-falsify-this)). The first two are the consequences
ruling 2's option stated; the next three are the limits the operator accepted in ruling 3, and the last two
those of ruling 4:

- **The sign can stay up after the answer** (stated by ruling 2). A command that never reports its end,
  such as one a guard hook blocked, keeps its agent counted as "could be the one waiting" until that
  agent's turn ends or the person next types in that terminal, whichever is first. On an unattended long
  turn that can be an hour.
- **The sign can drop early when a person types past a helper's prompt** (stated by ruling 2). A person
  types into the main conversation while a background helper's prompt is still waiting. Nothing raises it
  again until that helper prompts again. Whether the terminal lets a person type past such a prompt is
  **not verified**.
- **Refusing with a typed comment does not clear the sign** (accepted by ruling 3). The person
  answers "no" and types what to do instead in the prompt's own comment field; the agent carries on, and
  the sign stays up until that turn ends, or until the person types an instruction into the terminal
  itself. Today it drops at the agent's next finished command.
- **A second terminal starting on the seat takes the first terminal's sign down** (accepted by ruling 3).
  Today's behaviour, kept. The first terminal's next prompt raises it again.
- **A scheduled task firing in a terminal reads as a person typing there**, and takes that terminal's
  sign down (accepted by ruling 3; [§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured): 8 of this
  seat's 1200 prompts in five and a half days). Its text is whatever the task was given, so nothing tells
  it from a person's. The next prompt raises the sign again.
- **The sign can drop on a guess** (accepted by ruling 4). When a command finishes and the reporter no
  longer holds its id, the reporter matches the finish to another open command by a guess. If that command
  is another agent's and is waiting on a prompt, its wait is dropped. It takes a restart of the reporter's
  flusher and a command, running at that restart, that finishes more than 15 minutes after it.
- **The sign can drop after a failed turn** (accepted by ruling 4). A turn that ends on an API error makes
  the reporter forget the background helpers it launched. If one of them then asks for input with no command
  open, the sign goes up and comes down at the end of the main agent's next turn, though the helper still
  waits. That the harness raises that notice for a background helper is **not verified**.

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
- **A person can refuse a prompt in two ways, and the harness treats them differently.** The harness's
  permission reference (`code.claude.com/docs/en/permissions`, read at its source 2026-12-29) says of a
  comment typed on **No**: "Claude Code sends your comment to Claude as the reason for the denial, and
  Claude continues working. If you select **No** without a comment on a prompt from the main conversation,
  Claude Code stops the turn." It does not say what a **No** without a comment does to a helper's turn.
  That the comment fires no `UserPromptSubmit` is **inferred** from its being delivered as the denial's
  reason; it is not captured.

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

**Not measured:** whether `source` appears in an interactive terminal's payload; whether the harness
submits a helper's report, or any other prompt of its own, while a permission prompt is on screen, or
holds it until the prompt is answered. How the prompts of an interactive terminal open is
[§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured).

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

### 2.5 Who submits the prompts on this seat, measured

`python3 prompt-census.py <spool_dir> <transcripts_dir>` — the script is
[Appendix C](#appendix-c--the-prompt-census). It joins each spooled `turn.start` to the harness's own
transcript of that session, by time and by the prompt's length (which the reporter sends as
`prompt_chars`), and prints counts and tag names only. Run on 2026-12-29 over the spool's 2026-12-24 04:00
to 2026-12-29 14:32 UTC. The spool drops its oldest hour as it goes, so a later run prints nearby figures
and not these. The sixth review's script, run a little earlier over 1198 prompts, printed 402 channel
events, 521 helper reports and 190 typed by a person.

| Who submitted the prompt | Its text opens with | Arrived with no turn running (of those, with a helper dispatch open) | Arrived while a turn ran |
|---|---|---|---|
| the harness, with a helper's report | `<task-notification>` | 445 (203) | 79 |
| the harness, with a webhook channel event | `<channel source="` | 296 (162) | 106 |
| a person | their own text | 169 (57) | 22 |
| the harness, with a helper's hand-back message | `<agent-message from="` | 17 (13) | 1 |
| the harness, firing a scheduled task | **the text the task was given; no tag** | 8 (3) | 0 |
| the harness, with another session's message | `<cross-session-message from="` | 1 (1) | 0 |
| not matched to any transcript prompt | — | 56, either column | |

That is every one of the span's 1200 `turn.start` events. **A person typed 191 of them; the harness
submitted at least 953.**

The script's second table reads every record the transcripts hold, which reach back to 2026-11-24:

| Kind | Records | All open with the text above | Days | Harness versions |
|---|---|---|---|---|
| a helper's report | 691 | yes | 2026-11-24 to 2026-12-29 | seven, 2.1.331 to 2.1.358 |
| a channel event | 519 | yes | 2026-11-24 to 2026-12-29 | six, 2.1.331 to 2.1.358 |
| a helper's hand-back message | 21 | yes | 2026-12-24 and 2026-12-25 | 2.1.357 only |
| a scheduled task | 8 | no tag in any | 2026-12-27 to 2026-12-29 | 2.1.358 only |
| another session's message | 1 | yes | 2026-12-26 | 2.1.358 only |

What each figure rests on, and what it does not show:

- **The hook's `prompt` is taken to be the transcript's text because their lengths are equal**, to the
  character, in every match counted. Only the helper's report was captured from the hook itself
  ([§ 2.3](#23-a-prompt-the-harness-submits-measured)). For a hand-back and for another session's message
  the transcript wraps the tagged element in a sentence of the harness's own, and it is the element alone
  whose length the `turn.start` carries (18 of the 22 records; three had no `turn.start` within six
  seconds and one differed by a character).
- **A scheduled task's prompt has no envelope.** Each of the eight transcript records carries a
  `scheduledTaskId`, and its text is, whole, the text an earlier `CronCreate` call in the transcripts was
  given: the agent's own words, opening differently each time.
- **A hand-back and another session's message rest on thin records**: one harness version each, and for
  the second a single record. Whether 2.1.358 still sends `<agent-message` is not shown: no hand-back is
  on record after 2026-12-25.
- **"A helper dispatch open" stands in for "a prompt could be waiting"**: this seat shows no prompts
  ([§ 2.4](#24-what-this-seats-own-record-shows)).
- **The 56 unmatched are not classified.** The transcript records nearest each are queued helper reports
  and channel events, delivered more than thirty seconds after they were queued or at another length.
  `prompt_chars` counts UTF-16 units and the script counts characters, so a prompt holding a character
  outside the basic plane also lands here.
- Transcript records that open with other tags (`<command-name>`, `<local-command-caveat>`,
  `<local-command-stdout>`, `<system-reminder>`; 274 in the span) matched no `turn.start`: a slash command
  and the harness's own notes fire no prompt hook carrying that text.
- **Typing while a turn runs.** Of 26 instructions a person queued while a turn was running, 22 matched a
  `turn.start`, and at each of the 22 the turn was still open: its session's latest `turn.start` before it
  had no `turn.end` after it. So `UserPromptSubmit` fires when the harness delivers the instruction inside
  the turn, not at the turn's end. The other four matched nothing. The sixth review's script
  (`corr3.py`, on the card's record) was re-run for this revision and printed the same three numbers.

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
produced one. Then have the agent ask once more, answer "No" with a comment typed in the prompt's comment
field, and read whether any captured hook fired for the comment
([§ 7.1](#71-where-the-sign-stays-up-after-the-answer) rests on none firing, which is inferred). Keep those
answers and delete the capture. About fifteen minutes of a person's time.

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
So two events prove an agent is not the one waiting: every call recorded for it has had a close hook matched
to it, or its turn has ended. Each is a hook the harness fires. Which call a close hook is of is exact while the
reporter holds the call's id and a guess once it does not ([§ 5.1](#51-the-reporter)).

### 4.2 Which prompts are a person's

Ruling 2 needs the reporter to tell a person's prompt from one the harness submits; rule 2 of
[§ 1](#1-what-the-product-should-do) fails without it, on the ordinary route of one background helper
reporting back while another's prompt waits.

| | Fix | The mechanism it turns on | Costs |
|---|---|---|---|
| P1 | read `UserPromptSubmit.source` | a harness field naming who submitted | **not available**: absent from both prompts measured ([§ 2.3](#23-a-prompt-the-harness-submits-measured)) |
| P2 | every prompt clears (today's line 2944, unchanged) | none | a helper reporting back, or a webhook event arriving, clears a helper's waiting prompt: round 1's and round 6's blocking findings. At least 953 of this seat's 1200 prompts were not typed by anyone ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)) |
| P3 | count the helpers that stopped and owe a report, and read the next prompts as theirs | reporter state per session, journaled | a person typing just after a helper stops is read as the report, and the report then clears the wait; a harness that batches two reports into one prompt leaves the count wrong for the session's life |
| P4, as first written | a prompt whose text opens with `<task-notification>` is the harness's, and every other prompt is a person's | one tag | **refuted by the sixth review**: a webhook channel event is a prompt too, 402 of 1200 here, and 162 of them arrived with no turn running and a helper dispatch open, which is the route on which a helper's prompt can be waiting |
| **P4** | **a prompt whose text opens with an entry of one closed list of harness openings is the harness's** (chosen) | the tag the harness wraps each kind of its own prompts in, measured ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)) | reads the first characters of the prompt, in the hook, and sends nothing of it. Rests on formats the public reference does not state. A harness prompt with no tag cannot be listed: a scheduled task is read as a person's |

**The closed list.** One constant in `fleet-reporter.js`, `HARNESS_PROMPT_OPENINGS`, and one function that
reads it, `harnessPromptKind(prompt)`, which returns the kind's name or `null`. No other code reads a
prompt's text, and nothing but this list decides what the function returns. A prompt matches an entry
when its text begins with that entry's opening at its first character.

| Kind | Opening matched | What it is | Evidence ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)) |
|---|---|---|---|
| `helper_report` | `<task-notification>` | a background helper's report to the agent that started it | captured from the hook ([§ 2.3](#23-a-prompt-the-harness-submits-measured)); 691 transcript records over seven harness versions, every one; cited in `EVENT-SCHEMA.md § 6.0` from the binary's own contract |
| `channel_event` | `<channel source=` | an event a channel delivers to the terminal: a card moving, a build finishing | 519 transcript records over six harness versions, every one; the hook's text by equal length, not captured |
| `helper_handback` | `<agent-message from=` | a helper handing a question back to its agent | 21 transcript records, every one, on 2.1.357 only; by equal length |
| `session_message` | `<cross-session-message from=` | a message another session sends to this one | **one** transcript record, on 2.1.358; by equal length |

The last three entries stop before the attribute's quotation mark, which every record carries: a harness
that changed its quoting would otherwise be read as a person.

**Left off the list, as a measured limit:** a scheduled task's prompt. It has no opening to list
([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured): 8 of 1200 prompts, 3 of them with a helper
dispatch open), so it is read as a person's ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)).

**When the list is wrong.** The two directions are not alike, and only the first does harm:

| The list is wrong because | What a viewer gets | What shows it |
|---|---|---|
| **it lacks an opening**: the harness changed a tag, added a kind of prompt, or the hook's text is not the transcript's | that prompt is read as a person's, and the sign comes down while a prompt waits, silently, until the next prompt raises it. This is today's behaviour on that route, and the defect the card is about | that kind's counter stops while `prompt_from_harness` `false` rises on a seat nobody is typing into. **No alarm tells anyone** ([§ 5.4](#54-what-the-reporter-counts)). Pull request 2 re-reads the openings before it builds and reads the counters after it deploys ([§ 8](#8-the-build-in-small-pull-requests)) |
| **it holds an opening a person's text begins with** | that instruction does not clear the sign; it stays until [§ 5.1](#51-the-reporter)'s exit 1, as under ruling 1 alone. It needs a person to begin an instruction with one of the four tags | `prompt_from_harness` `false` at zero on a seat people type into |

**P4 touches two ratified rules, and is named against both in
[§ 9](#9-amendments-to-ratified-documents).** `EVENT-SCHEMA.md § 6.12` says there is no notification
classifier and must not be one; that rule is about matching the harness's English wording when a field in
the same payload names the kind, and here no field does and the text matched is one of four tags the
harness writes for a program to read. And `§ 6.0` rule 2 (lines 2439-2450) says no branch of a payload read decides
whether to emit, with one carve-out for `Notification`, and that *"adding a second carve-out is a
review-blocking change"*; `§ 3.4` rule 2 says a classifying predicate labels and never suppresses. P4 is a
second carve-out of the kind that rule describes, a hook that fires for reasons outside the subject: it
withholds one `attention.resolved`, never the `turn.start`, and counts both branches and each kind. Its reviewer is asked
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
  A helper whose dispatch a failed turn's reap closed is not among them unless it has a call open, though it
  may be alive ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)).
- `call_id` on the wire keeps today's meaning: the one open call, when exactly one is open.

**An agent drops out of `waits`** when either of these arrives after the ask, and on nothing else. A new
call of its own is not one of them, and neither is a reap the reporter infers (the flusher's restart reap,
the orphan ceiling, the session cap's eviction):

| Event | Hook | Why it proves the agent is not waiting |
|---|---|---|
| **C**: each call recorded for it has had a close hook matched to it, where it has any | `PostToolUse`, `PostToolUseFailure`, and the two other sites that call `grantOnClose()` today: a background dispatch's launch (`:3094`), and a dispatch's close arriving after its `SubagentStop` (`:3078`) | everything it could have been asking about came back |
| **T**: its turn ends | `Stop` or `StopFailure` for `main`; `SubagentStop` for a helper; or its parent's `Stop` reaping the dispatch bound to that helper, the existing backstop for a `SubagentStop` that never arrives (`turnReapScope()`, `:2593-2602`) | an agent that has finished responding is not waiting on a prompt |

**Which call a close is of** is `matchClose()`'s answer: the call whose id the close carries, open or closed by
a reap within the last 15 minutes. When the reporter holds no such call it takes the only open one, or the
latest open one of the same tool, which is a guess. **C** then drops the guessed call, so its proof is only as
good as the match ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)).

**The request ends at the first of these**, and the reporter's record of it goes with it:

| # | Exit | Sent | Rule of [§ 1](#1-what-the-product-should-do) |
|---|---|---|---|
| 1 | `waits` is empty | `granted` if a close hook was matched to any recorded call, other than as `aborted`, since the ask; else `human_input`: no recorded call ran and every recorded agent's turn ended, which is a person refusing or dismissing. Both with `resolution_source: call_close` | 3 |
| 2 | **a person's prompt in that session** | `human_input`, `user_prompt_submit`, before the `turn.start`, as today | 4 |
| 3 | `PermissionDenied` in that session | `denied`, as today | — |
| 4 | that session's end, or any reap of it | `session_ended`, as today | — |
| 5 | a session of the seat starts with `source` `startup`, `resume` or `fork` | **nothing**: the server resolves the same requests at that `session.start` ([§ 5.2](#52-the-server)) | — |

No enum gains a member ([§ 6](#6-compatibility)).

**Exit 2: which prompts are a person's.** A `UserPromptSubmit` for which `harnessPromptKind(prompt)`
names a kind is the harness's own: its text opens with an entry of the closed list
([§ 4.2](#42-which-prompts-are-a-persons)). It ends nothing, and its `turn.start` is sent as today. Every
other prompt in the session is taken as a person's and ends that session's request, whatever `waits`
holds. A scheduled task's prompt is among those, because it has no opening to list
([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)). A prompt in another terminal of the seat ends
nothing here: requests are keyed by session. The function is the only reader of the prompt's text and
compares its beginning with each opening, the longest 28 characters; nothing of the prompt is sent, as
before.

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
- `attention_drop`: a call a close hook was matched to (with whether it ran), or an agent whose turn
  ended.

An agent recorded with calls is in `waits` until every one has a drop or its turn-end drop arrives; one
recorded with none, until its turn-end drop. A record for a request the fold does not hold open is ignored.
`grantOnClose()` is replaced by one function, called from the C and T sites above, that appends the drop
and resolves when `waits` comes out empty; it is the only place that decides exit 1.

**What this costs.** While no request is open, a close pays the one map lookup `grantOnClose()` already
pays, and a prompt one comparison of its beginning per entry of the list, which is four. While one is open, each C or T hook of that session appends one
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
| 6a | **No without a comment**: a person refuses the main agent's command and types nothing in the prompt. The harness stops the turn ([§ 2.2](#22-what-each-hook-payload-carries)) | held until the person's next prompt, which clears it | the same: sequence 7 |
| 6b | **No with a comment**: a person refuses and types what to do instead in the prompt's comment field. The harness gives the agent the comment as the denial's reason and the turn continues; the refused call fires no close hook, and the comment is not known to fire a prompt hook | reporter holds it; server clears at the next `tool.end` | **stays up until that agent's turn ends**, then `human_input` with `call_close`: no hook the reporter subscribes reports this answer. **Worse than today; a limit the operator accepted in ruling 3** ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer)) |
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
| 21 | one terminal waits on a prompt; a second terminal starts on the seat | **cleared while waiting**, by the server | the same, by both ends. **A limit the operator accepted in ruling 3** ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)) |
| 22 | terminal 1's request is still open after its answer (sequence 5); a second terminal starts; terminal 1 prompts again | shown, unless the reporter still holds the first request | both ends dropped the first request at the start; the prompt opens a new one; **shown** |
| 23 | the harness is killed while waiting, then resumed; the agent prompts again | as 22 | as 22 |
| 24 | a background helper's prompt waits; the person types into the main conversation | cleared at the prompt, **while waiting** | the same: ruling 2's accepted early drop |
| 25 | the person types an instruction; the agent later prompts again | shown | a new request, about six seconds after the prompt appears |
| 26 | the agent starts background helper A and ends its turn; A's command prompts; a card or build event arrives in the terminal from a webhook channel and the harness submits it as a prompt | **cleared `human_input` while A waits**, by the reporter and by the server's `turn.start` | the prompt opens with a listed opening and ends nothing; stays up |
| 27 | as 26, and what arrives is a helper's hand-back message or another session's message | **cleared while A waits** | the same as 26 |
| 28 | as 26, and what fires is a scheduled task of that terminal | **cleared while A waits** | the same as today: the prompt has no opening to list and is read as a person's. **A limit the operator accepted in ruling 3** ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)) |
| 29 | terminal 1 waits on a prompt; a person types an instruction into terminal 2 of the seat | terminal 1 stays up | the same: exit 2 ends only the request of the session the prompt was typed in |
| 30 | the main agent runs helpers H1 and H2 in the foreground; the flusher restarts, which closes both launches in the reporter's ledger; more than 15 minutes later H2's command prompts, and then H1 finishes and its launch closes | **cleared while H2 waits** | **the same**: the launch's id is no longer held, so its close is matched to H2's command by a guess, and H2 drops out. **A limit the operator accepted in ruling 4** ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)) |
| 31 | the main agent starts background helper A; the main turn ends on an API error; A asks for input with no command open; a prompt of the harness's own starts a new main turn, which ends normally | **cleared while A waits**, at that prompt | **cleared while A waits**, at that turn's end: the request recorded only `main`. That the harness raises that ask for a background helper is not verified. **A limit the operator accepted in ruling 4** ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)) |
| 32 | a command waits on its prompt; the flusher restarts; the person approves, and the command finishes more than 15 minutes after the restart | cleared at that finish, by the server | stays up until that agent's turn ends, or the person types in that terminal: the finish carries an id the reporter no longer holds ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer)) |

### 5.4 What the reporter counts

One predicate and the counters below, none read by any rule:

- **`prompt_from_harness`**, a predicate with both branches counted on the heartbeat, as
  `EVENT-SCHEMA.md § 3.4` rule 2 requires: one evaluation per `UserPromptSubmit`, `true` when
  `harnessPromptKind()` names a kind. It is the one thing here that gates an emission
  ([§ 4.2](#42-which-prompts-are-a-persons)). Its row for `EVENT-SCHEMA.md § 9.4`'s table is below.
- **`prompt_harness_kind.<kind>`**, one counter per entry of the closed list (`helper_report`,
  `channel_event`, `helper_handback`, `session_message`), raised beside the predicate's `true` branch.
  The four sum to that branch. The family's keys are the list's own names, never a value read from a
  payload, so it is closed by construction. A kind that stops counting on a seat that still receives it
  says its opening changed ([§ 4.2](#42-which-prompts-are-a-persons)).
- `attention_request_agent_named` and `attention_request_agent_unnamed`, at the ask: whether the payload
  carried an `agent_id`. One `named` on any seat settles [§ 3](#3-the-route-through-a-helper)'s question.
- `attention_request_agents.<n>`, `n` in `1`, `2`, `3plus`, at the ask: how many agents the request
  recorded.
- `attention_wait_held_by_dispatch`, when an agent leaves `waits` because a dispatch recorded for it closed
  on its helper finishing: sequence 16, each time it runs its full length.
- `attention_request_no_call`, at the ask: a permission ask that found no call that counts.
- `attention_closed_at_session_start`, per request exit 5 closes: how often a session starting on the seat
  ended a wait, which is sequence 11 and sequence 21 together.

**The predicate's row for `EVENT-SCHEMA.md § 9.4`**, which that section requires of every predicate
(*"Adding a predicate to the reporter without adding it to this object and giving it a criterion its
volume can reach is a review-blocking defect"*):

| Predicate | Branches | Volume | Alarm criterion | What it means when it fires |
|---|---|---|---|---|
| `prompt_from_harness` | a `UserPromptSubmit`'s text opens with an entry of the reporter's closed list of harness openings / does not | about 220 a day on the one seat measured, 1200 in five and a half days ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)); a seat with no helpers and no channel has only what its person types | **none — no constancy alarm.** Either constant is a healthy seat: constant-`false` is a seat with no background helpers and no channel, and constant-`true` is a seat that works unattended from helpers' reports and channel events. A 0 %/100 % rule fires on both and discriminates nothing | nothing fires; informational. A harness that changed an opening shows as that kind's `prompt_harness_kind.<kind>` counter stopping while `false` rises, which raises no badge: **the changed-opening case is unalarmed** |

This is the precedent of `clear_reap_by_session_end`, whose row carries no constancy alarm for the same
reason: a constant branch is a healthy state. The earlier draft read this predicate beside
`dispatch_background_launch` to detect a changed envelope; that pairs the counts of two different events,
which § 9.4 forbids of a predicate, and it is withdrawn. What stands in its place is not an alarm: pull
request 2 re-reads the openings before it builds, and reads the kind counters on a real seat after it
deploys ([§ 8](#8-the-build-in-small-pull-requests)).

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
| 4 | the same; no call counts | every agent the reporter knows to be alive, none with calls | T, each | T, each | until every agent alive at the ask has ended its turn |
| 5 | `agent_needs_input`, `elicitation_dialog` or `elicitation_url_dialog` | every agent the reporter knows to be alive, each with its calls that count | each by C or T; one recorded with no calls by T only | the same; a declined dialog ends its call | until every agent that had no call open at the ask has ended its turn, and as row 2 for the others |
| 6 | a request read from a record an earlier reporter wrote | nothing | not by exit 1 | not by exit 1 | until exit 2, 3, 4 or 5 |

**Rows 4 and 5 are only as complete as the reporter's record of who is alive.** A `StopFailure` lists no
background tasks, so its reap closes the dispatch of a background helper that is still running, and an ask
that follows does not record that helper unless it has a call open: a limit the operator accepted in ruling 4
([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)). A flusher's restart closes every open dispatch, with the
same effect on that record for every helper that opens no command after it; that is read from the code, was not
driven and was not put to the operator.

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
| old | new | **safe, and the state the build passes through.** The old reporter still sends `granted` early and `human_input` at every prompt, a helper's report included: today's defect on that seat until it updates, and it already shows `update_required` (`docs/VERSIONING.md § The reporter's own version`). Slower than today wherever the old reporter sends nothing and the old server used to clear at the next finished command or ended turn: a refused command the agent carries on from, a foreground launch that asked (for its helper's whole run), and a command approved and then interrupted. The launch's wait ends when that helper finishes, which closes the launch; the other two stay until the next prompt in that terminal, its session's end or a session starting |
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

**What ruling 2 accepted, in the words of the option chosen:** a command that never reports its end keeps
the sign up *"until you next type in that terminal or the turn ends, whichever is first; on an unattended
long turn it can still be an hour"*, and *"Situation 1 goes away: the sign drops when you type 'use the
other script instead'"*. That covers the first row, and the second row only when the refusal stops the
turn. **It does not cover the third row**, which is that same situation answered through the prompt's
comment field: the operator accepted that row as a limit in ruling 3. The next four rows are consequences
of the same rule that neither option named, and the last three were found by the reviews of pull requests 1,
2 and 3. Each row but the last ends by itself.

| Case | How long, with nobody typing | Standing | What shows it |
|---|---|---|---|
| A recorded call that never reports a close: a command a guard hook blocked or the permission layer refused, open at the ask (sequence 5) | until that agent's turn ends. Ordinary on a seat with guard hooks: 288 commands on this seat's record closed only by a reap, and the 217 closed at a turn's end lived a median of 181 s and up to 15932 s | stated by ruling 2 | long `waited_ms` on `granted` |
| **No without a comment** on the main agent's prompt: the turn stops (sequence 6a) | until the person types their next instruction, which is the usual next act | stated by ruling 2: its situation 1 | `human_input` with `user_prompt_submit` |
| **No with a comment**: the person types what to do instead in the prompt's comment field, and the agent carries on (sequence 6b). Also a helper's prompt refused or dismissed, the helper carrying on (sequence 8) | **until that agent's turn ends.** The person has answered and typed, and nothing the reporter subscribes says so: the refused call fires no close hook, `PermissionDenied` is auto mode's only, and the comment reaches the agent as the denial's reason ([§ 2.2](#22-what-each-hook-payload-carries); that it fires no prompt hook is inferred, not captured). Typing a further instruction into the terminal does clear it. **Today the server clears this at the agent's next finished command, so this is worse than today** | **accepted by the operator in ruling 3** (`opq-1798554486-7fcc`), which asked about the comment case. A helper's refused prompt is the same shape, and the question did not name it separately. This plan designs no mechanism for either | `human_input` with `call_close` |
| Another agent had a call open at the ask (sequence 4) | until that call closes, or as the first row when it never does | follows from ruling 1; not named by ruling 2 | `attention_request_agents.2` or `.3plus`, with long `waited_ms` |
| A launch that needed approval, run in the foreground (sequence 16) | the helper's whole run. Today the sign drops at that helper's first finished command, so with nobody typing this is longer than today. Not verified that the launch tool ever prompts without a rule asking it to | follows from ruling 1; not named by ruling 2 | `attention_wait_held_by_dispatch` |
| An ask that is not a permission prompt and is answered in a dialog, or a permission ask that finds no call (sequence 18) | until every agent alive at the ask has closed its recorded calls or, having none, ended its turn | follows from ruling 1; not named by ruling 2 | long `waited_ms` on `elicitation`; `attention_request_no_call` |
| A recorded helper ends with no `SubagentStop` | until its parent's next `Stop` reaps the dispatch bound to it; with no such `Stop`, until the session's end or exit 2 | a lost hook; not named by ruling 2 | a desk `blocked` across work, dated by `blocked_since` |
| **An approval after a flusher restart** (sequence 32): the asker's command was open when the flusher restarted, which closes it in the reporter's ledger, and it finishes more than 15 minutes later, when the reporter has let its id go | until that agent's turn ends. A finish inside the 15 minutes still finds the id and clears the sign | found by review of pull request 2 and reproduced there; not put to the operator, and it errs toward showing a wait | `match` of `synthesized` on the command's `tool.end`, or a guessed one where another call is open |
| **A guess that lands on another terminal's call.** `matchClose()` searches every open call of the seat, so a finish whose id is no longer held can be matched to a command of another terminal that waits on its prompt. The drop touches only the request of the session whose hook fired, so that other wait stays up; but the guessed command leaves the index, so its own later finish cannot drop it | until that agent's turn ends | read from the code (`matchClose()`, `dropFromWaits()`) and not driven; not put to the operator, and it errs toward showing a wait | `match` of `sole_open` or `lifo_tool_name` on a `tool.end` of one session for a command of another |
| **A terminal killed while its prompt waits, beside a living terminal of the same seat** | until a session of the seat starts fresh, resumes or forks. The killed terminal can no longer be typed in, and the living one compacting or clearing no longer clears it, as it did before the build | follows from [§ 5.2](#52-the-server)'s narrowed exit; found by review of pull request 1 | a desk `blocked` across the living terminal's work, dated by `blocked_since` |

**Typing shortens these rows inside a running turn, measured.** An instruction a person types while the
agent is mid-turn fires `UserPromptSubmit` when the harness delivers it within the turn, not at the turn's
end: of 26 instructions queued mid-turn on this seat's record, 22 matched a `turn.start`, each while its
turn was still open; the other four matched nothing
([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)). So exit 2 ends a wait during the turn that
holds it. What the measurement does not show is how long after the typing the harness delivers it, nor
anything about a turn stopped at a prompt: this seat shows no prompts.

### 7.2 Where it can drop while a prompt waits

| Case | Standing | What shows it |
|---|---|---|
| A person types into the main conversation while a background helper's prompt waits (sequence 24) | **stated by ruling 2.** Nothing raises the sign again until that helper prompts again. Whether the terminal permits it is not verified ([§ 3](#3-the-route-through-a-helper)'s measurement answers it) | `human_input` with `user_prompt_submit` on a seat whose prompt is still up |
| The same, by `/clear` in that terminal: the session ends and a running helper is carried to the new one (`fleet-reporter.js:2678-2685`) | today's behaviour, unchanged, and the same act: a person typing in that terminal | `session_ended` |
| **A second terminal starts on a seat while the first waits on a prompt** (sequence 21) | **today's behaviour, kept, and accepted by the operator in ruling 3** (`opq-1798554486-7fcc`). This plan designs no mechanism for it. It is another terminal's activity taking a sign down, against rule 2 of [§ 1](#1-what-the-product-should-do). The reporter and server cannot tell a second terminal's start from a restart after a kill, and that start is the only thing that frees a wait whose harness died ([§ 4.3](#43-what-frees-a-wait-whose-harness-died-and-the-fifth-reviews-defect), fix N). The first terminal's next prompt raises the sign again. This seat's record holds 4 `startup` in five and a half days | `attention_closed_at_session_start` |
| **A scheduled task fires in a terminal while a prompt waits there** (sequence 28) | **a measured limit, accepted by the operator in ruling 3** (`opq-1798554486-7fcc`), and not defended. Its prompt is the text the task was given, with no tag, so it is read as a person's and ends that terminal's wait. On this seat's record: 8 of 1200 prompts in five and a half days, 3 of them with no turn running and a helper dispatch open ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)). It needs a seat that both schedules tasks and prompts; the next prompt raises the sign again | nothing: it counts as `prompt_from_harness` `false`, beside the person's own |
| **The guessed close** (sequence 30). A command or a foreground helper's launch was open when the flusher restarted, and finishes more than 15 minutes later: the reporter no longer holds its id, matches the finish to the only call open on the seat, or to the seat's latest open call of the same tool, and drops that call from the request of the session that finished. When it belongs to another agent of that session whose prompt is on screen, the sign comes down. A guess that lands on another terminal's call takes no sign down ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer)) | **accepted by the operator in ruling 4** (`opq-1798576049-cf66`). This plan designs no mechanism for it. Where a third agent is still recorded the sign stays until that one has moved on too. The review drove it with synthetic hooks; on this seat's spool for 24 to 29 December, 24,607 closes were matched by exact id and none by a guess. The next prompt raises the sign again | `match` of `sole_open` or `lifo_tool_name` on a `tool.end` |
| **The failed turn** (sequence 31). A turn ending in `StopFailure` makes the reporter forget the background helpers it launched, because that payload does not list what still runs. A helper that then raises `agent_needs_input` with no command open is not recorded; the request waits on `main` alone and ends with the main agent's next turn, which a prompt of the harness's own can start | **accepted by the operator in ruling 4** (`opq-1798576049-cf66`). This plan designs no mechanism for it. **That the harness ever raises that notice for a background helper is unverified**: the hook reference names a background session, a teammate's question and a classifier-charge notice. A permission prompt on an open command is not affected, because the command records its agent | nothing names it |
| **A flusher restart makes the reporter forget helpers as a failed turn does.** The restart closes every open dispatch in the reporter's ledger. A background helper that opens no command after it and then raises `agent_needs_input` is not recorded, and the request ends with the main agent's next turn | **not put to the operator**, and nothing is designed for it. It rests on the same **unverified** step as the failed turn: that the harness raises that notice for a background helper. Read from the code; not driven | nothing names it |
| A prompt of the harness's whose opening is not on the list: a kind this seat's record does not hold, or one of the 56 prompts in 1200 the measurement could not classify | read as a person's, so it ends that terminal's wait | nothing names it: `prompt_from_harness` `false` rises |
| The harness changes one of the four openings, or the hook's text is not what the transcripts hold | that kind ends a wait again, today's behaviour on that route ([§ 4.2](#42-which-prompts-are-a-persons), *When the list is wrong*). The two entries on thin records, `helper_handback` and `session_message`, are the likeliest | that kind's `prompt_harness_kind.<kind>` stops; unalarmed |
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
| A person's instruction that itself opens with one of the four listed tags | nobody types that | their typing does not clear the sign |
| The notification for a helper's prompt fires under a session id of its own | not verified ([§ 3](#3-the-route-through-a-helper)) | the request opens under a session the floor does not know; this design neither helps nor harms it |

**A sibling of this defect, reported and not fixed here.** `PermissionDenied` for one command resolves a
request that is about another (`fleet-reporter.js:3270-3275`). It needs auto mode to deny one command while
another of the same session waits on a person, which is not verified to happen. The payload carries
`tool_use_id`, so the fix is to ask whether the denied call is one the request recorded.

### 7.4 The wording a viewer and an installer read

Pull request 3's limit text, in `FLOOR.md` and in `plan-15935-delight.md`, and pull request 2's
changelog note say this, in these terms. Pull request 1's
note says what the server stopped ending a wait on, and that the rest arrives with reporter `0.11.5`:

> The pennant stays up until every agent that could have been the one asking has finished what it had open
> or ended its turn, or until you type an instruction into that terminal. So it can stay up after you have
> answered: with a command a guard hook blocked earlier in the turn, you approve a prompt and the pennant
> stays until the turn ends or you next type there. With two helpers out, you approve one after ten seconds
> while the other is two minutes into a five-minute test, and the pennant stays three more minutes. And
> when you answer a prompt with "no" and type what to do instead in the prompt's own comment field, the
> agent carries on and the pennant stays until that turn ends, or until you type an instruction into the
> terminal itself. The same happens when the seat's reporter restarts while a command waits for you, and the
> command finishes more than 15 minutes later: the pennant stays until the turn ends or you type there.
>
> It can also come down early. You type into the main conversation while a background helper's prompt
> is still waiting. A scheduled task fires in that terminal. A second terminal starts on the seat. A
> command that was running when the reporter restarted finishes more than 15 minutes later: the reporter no
> longer holds its id, matches it to another command by a guess, and can drop the wait of an agent whose
> prompt is still on screen. A turn that ends on an API error makes the reporter forget the background
> helpers it launched: if one then asks for your input with no command open, the pennant comes down when the
> main agent's next turn ends. A restart of the reporter loses track of background helpers in the same way.
> Whether Claude Code raises that notice for a background helper is not verified. And Claude Code submits a
> prompt of its own of a kind the reporter does not recognise, which reads as you typing. A helper reporting back, a card or build event arriving from a webhook, and
> a message from another session do not take it down. The next prompt raises it again.

**The comment-field sentence, the scheduled-task case and the second-terminal case are the three limits
the operator accepted in ruling 3** (`opq-1798554486-7fcc`), whose option has the floor documentation
state all three plainly. **The guess and the failed turn are the two of ruling 4**
(`opq-1798576049-cf66`), stated beside them. Typing past a helper's prompt is ruling 2's own consequence. The
rest were not put to the operator: the second helper's open command, the approval after a restart, the restart
that loses track of helpers and the unrecognised prompt. These paragraphs are that statement: pull request 2's note and
pull request 3's text carry each of them, in these terms.

**Note, 2026-12-30 (card#16156).** From reporter `0.11.6` a starting flusher closes only the calls opened before the machine's last start
([`plan-16156-binding-survives-restart.md`](plan-16156-binding-survives-restart.md)). A command waiting across a restart of the reporter is
still held, closes by its own reference and ends its wait, and no helper is forgotten. So sequence 10's sign comes down at the answer,
sequences 30 and 32 and the restart that loses track of helpers no longer arise on a seat at that version, and `FLOOR.md` states them
for a seat before it.

---

## 8. The build, in small pull requests

**The order is fixed: the server half, then the reporter half, then the documents.** The reporter half
merged over an old server hides a second prompt ([§ 6](#6-compatibility)).

### The population each must cover

- Every site that calls `grantOnClose()`: `grep -n "grantOnClose(" fleet-reporter/fleet-reporter.js`.
- Every site that ends an agent's turn: `grep -n "function onStop\|function onSubagentStop" fleet-reporter/fleet-reporter.js`.
- Every statement of the server's activity exit:
  `grep -n "next activity event\|any session on the seat start\|any session starting" docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md`
  and `grep -n "tool\.end" docs/design/FLEET-STATE.md | grep -i "exit\|activity\|resolve"`.
- Every statement that a prompt ends a wait:
  `grep -n "UserPromptSubmit" docs/design/EVENT-SCHEMA.md | grep -i "attention\|resolve\|human"`.
- Every statement of the limit this removes: `grep -n "16008" docs/design/*.md`.
- Every statement that there is one carve-out, or that a wait ends at the next activity:
  `grep -n "one carve-out\|ONE CARVE-OUT\|second carve-out\|next tool close or the next prompt\|types their next instruction\|seat-activity exit\|next activity event" docs/design/EVENT-SCHEMA.md docs/design/FLEET-STATE.md fleet-reporter/fleet-reporter.js server/app/Fold/Projector.php`.
- Every statement of the predicate object's size and membership:
  `grep -n "308 B\|clear_reap_by_session_end" docs/design/EVENT-SCHEMA.md`.
- Every read of a prompt's text in the reporter, which after pull request 2 is one function:
  `grep -n "\.prompt\b" fleet-reporter/fleet-reporter.js`.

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
| R3 | 2 | selftest, a helper's report | a `UserPromptSubmit` whose prompt opens with the envelope emits `turn.start` and no `attention.resolved`, and counts `prompt_from_harness` true and `prompt_harness_kind.helper_report` | the list test removed: today's line 2944 |
| R4 | 2 | selftest, the next prompt raises it | after R2, a `permission_prompt` notification emits an `attention.request` with a new `request_id` | exit 2 sending the resolution but leaving the record in the index |
| R5 | 2 | selftest, sequence 22 | session 1 holds a request; `SessionStart(startup)` for session 2; a notification in session 1 emits a new `attention.request` | exit 5 removed: the fifth review's defect |
| R6 | 2 | selftest, sequence 23 | the same with `SessionStart(resume)` for session 1 itself | exit 5 written as `startup` only |
| R7 | 2 | selftest, sequence 20 | session 1 holds a request; `SessionStart(compact)` and `(clear)` for session 2; the asker's close then emits `granted` with the first `request_id` | exit 5 without its `source` test |
| R8 | 2 | selftest, sequence 13 | after the join, A's close emits nothing; B's close emits `granted` | the second ask dropped: today's line 3308 |
| R9 | 2 | selftest, sequences 1 to 10 (6a and 6b each), 12, 14 to 19 and each row of § 5.5 | the emitted events of each | per sequence, the exit it turns on removed; sequence 12 by adding a new call as an exit |
| R10 | 2 | selftest, an inferred reap | the flusher's restart reap under an open request emits no `attention.resolved` | the new function called from `reap()` |
| R11 | 2 | selftest, across processes | a request with one join and two drops, each written by a separate hook process, resolves at the last drop | `applyIndexRecord()` not applying `attention_join` |
| R12 | 2 | selftest, § 5.5 row 6 | a request restored without `waits` survives a command close and ends at an ordinary prompt | a missing `waits` read as empty |
| R13 | 2 | selftest, no request open | a `PostToolUse` appends no attention record to the journal | the drop appended unconditionally |
| R14 | 2 | selftest, sequence 26, **a channel event** | helper A's request is open and no turn is running; a `UserPromptSubmit` whose prompt opens with `<channel source="` emits `turn.start` and no `attention.resolved`, and counts `prompt_from_harness` true and `prompt_harness_kind.channel_event`; A's close then emits `granted` with the first `request_id` | the list holding only `<task-notification>`: the plan as the sixth review read it |
| R15 | 2 | selftest, sequence 27, one case per remaining entry | the same for `<agent-message from="` and `<cross-session-message from="`, each counting its own kind; and the four kind counters sum to the predicate's `true` branch | that entry removed from the list; for the sum, a kind counted under another's name |
| R16 | 2 | selftest, the list's other direction, and sequence 28 | an ordinary prompt that holds `<channel source=` after its first word still emits `attention.resolved(human_input, user_prompt_submit)`; so does a prompt with no tag at all standing in for a scheduled task, which pins the stated limit | `harnessPromptKind()` written as "contains" where it must be "begins with" |
| R17 | 2 | selftest, sequence 29, **a prompt in terminal 2** | sessions 1 and 2 of one seat; session 1 holds a request; an ordinary `UserPromptSubmit` in session 2 emits its `turn.start` and no `attention.resolved`; session 1's asker closing then emits `granted` with the first `request_id` | exit 2 clearing every request of the seat |
| R18 | 2 | selftest, [§ 5.4](#54-what-the-reporter-counts)'s counters, each asserted in the sequence that raises it | `attention_request_agent_unnamed` and `attention_request_agents.1` in sequence 1, `agent_named` on a notification built with an `agent_id`, `attention_request_agents.2` in sequence 3 and `.3plus` with three agents out; `attention_wait_held_by_dispatch` in sequence 16; `attention_request_no_call` in § 5.5's row 4; `attention_closed_at_session_start` in R5. Each is read from the heartbeat's counters and is zero before its sequence | per counter, its increment removed |
| X1 | 2 | a PHPUnit unit test beside `CurrentReporterVersionIsPinnedToTheArtifactTest`, which already reads `fleet-reporter.js` from the server's suite | the three `source` values the reporter's exit 5 tests, read from `fleet-reporter.js`, equal the three the server's `session.start` exit tests, read from `Projector.php`; and neither set is empty | `fork` removed from either end's list. Before it is trusted it is also seen red on a pattern that matches nothing in one file, so an empty read is not a pass |
| D1 | 3 | `grep -n "clears early\|card#16008" docs/design/plan-15935-delight.md docs/design/plan-16106-helper-ceiling.md` | prints only text that states the new rule | before the edit it prints the limit as open |
| D2 | 3 | `for w in "comment field" "scheduled task" "second terminal" "by a guess" "forget the background"; do grep -c "$w" docs/design/FLOOR.md; done` | each of the five prints 1 or more: every accepted limit is stated in `FLOOR.md` | the document before the edit, where each of the five prints 0; and the wording written with one case left out, where that one prints 0 |

### Pull request 1 — the server stops inferring from commands, prompts and living sessions

> Build `docs/design/plan-16008-permission-wait.md § 5.2` for card#16008. In
> `server/app/Fold/Projector.php` remove `tool.end`, `turn.end` and `turn.start` from
> `SEAT_ACTIVITY_KINDS`, remove the `tool.end` arm of `isReporterInference()`, and make a `session.start`
> resolve only when its `source` is `startup`, `resume` or `fork`: `compact`, `clear` and any other value
> resolve nothing. Rewrite both docblocks to describe what remains, and the comment in
> `attentionResolved()` that says a request whose resolution arrived first is later ended by *the seat's
> next activity event or the session close* (find it with the plan's § 8 `grep`): what ends it now is a
> reporter's resolution, the session's end, or a session of the seat starting.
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
> installed that day and read whether the prompt carrying a helper's report still opens with `<task-notification>` and whether either prompt
> carries `source`. Then run the plan's Appendix C on the building seat and read its second table: every
> record of a kind still opens with that kind's entry in § 4.2's list, and no harness-submitted kind
> appears that the list lacks. If an opening is gone or a new tagged kind has appeared, stop and report
> it: § 4.2's choice rests on the list. If `source` has appeared, report that and build as planned.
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
> Add the constant `HARNESS_PROMPT_OPENINGS`, the four entries of the plan's § 4.2 table and no other,
> and the one function `harnessPromptKind(prompt)` that returns the kind whose opening the prompt begins
> with, or `null`. Nothing else in the reporter reads a prompt's text. `UserPromptSubmit` (line 2944)
> resolves the session's request only when that function returns `null`, counts the
> `prompt_from_harness` predicate on every prompt, and counts `prompt_harness_kind.<kind>` when it names
> one. Rewrite the two comments the change makes false (find them with the plan's § 8 `grep`): the
> `Notification` handler's *THE ONE CARVE-OUT* becomes one of two, and `expireOpenFacts()`'s sentence that
> D2 closes the trapdoor *on the seat's next activity event* states what the server now ends a wait on. `SessionStart`
> with `source` `startup`, `resume` or `fork` closes the reporter's record of every request of the seat
> opened before it, journaled, with no event, and counts `attention_closed_at_session_start`.
>
> Write tests R1 to R18 and X1 of the plan's § 8 table, each asserted on the emitted events or counters
> and each seen red on the defect the table names. Build the notification payloads in the selftest. Add
> two shapes to `fleet-reporter/fixtures/hooks/UserPromptSubmit.json`, each with the first shape's seven
> keys and placeholder ids, and a `prompt` that is the opening and a placeholder with nothing of a real
> prompt in it: the helper's report from the Appendix B capture (`<task-notification>` then a line
> `<task-id>…`), and a channel event (`<channel source="…" kind="…" target_id="…">` then a placeholder
> body). Mark the second in the fixture as built from the transcripts' opening and not captured from the
> hook, and add no shape for the two other kinds: one captured payload is not on record for any of the
> three.
>
> Amend the reporter's rows of the plan's § 9 table. Run `python3 tools/design/verify-event-schema.py`.
>
> Bump `REPORTER_VERSION` to `0.11.5` (a patch: a fix, and a seat does nothing new) with
> `SchemaVersions::CURRENT_REPORTER_VERSION`, and add the `fleet-reporter/UPDATES.md` row. Measure the four
> hook runs the plan's § 8 lists, before and after, on an ordinary seat and on a light-hook seat, and put
> every median in `docs/changelog.d/16008-reporter.md`, with the plan's § 7.4 wording. Run no browser. Title
> ends `(card#16008) [no-close]`.
>
> **After the merge reaches a seat that receives channel events** (the repository's own sandbox seat
> does), read that seat's heartbeat counters once its first channel event and its first helper's report
> have arrived, and record on card#16008 whether `prompt_harness_kind.channel_event` and
> `prompt_harness_kind.helper_report` moved. A kind that did not move while `prompt_from_harness` `false`
> did means the hook's text is not what the transcripts hold, and the card is reopened on it. This is the
> first real use of the list; the selftest's prompts are built from the transcripts' openings.

### Pull request 3 — the documents that carry the limit

> For card#16008, once pull requests 1 and 2 are merged: in `docs/design/plan-15935-delight.md` rewrite
> § 4.6's *Its limit* bullet, the § 4.1 row about a second helper's command finishing, § 8's sentence on a
> wait the server clears early, § 12's row and the owner's-information note that cite card#16008, to state
> what is now true: the permission-wait plan's
> § 7.4 wording, followed by a seat on a reporter before `0.11.5`. In
> `docs/design/plan-16106-helper-ceiling.md` correct the three places that call card#16008 open (§ 3's
> table, Question B, § 11.1). Change nothing else in either. In `docs/design/FLOOR.md § 5.1`, at the end
> of *The pennant* paragraph, state the pennant's limit in the permission-wait plan's § 7.4 wording, with
> all five accepted cases in it (a "no" answered with a typed comment, a scheduled task firing in that
> terminal, a second terminal starting on the seat, a finished command matched by a guess, a helper
> forgotten after a failed turn), and make whatever record that document's own rules
> require of an amendment. Change nothing else in it. Tests D1 and D2 of the plan's § 8 table. Run
> `python3 tools/design/verify-floor.py`. Title ends `(closes card#16008)`.

---

## 9. Amendments to ratified documents

Each is a diff to the owning document, made in the pull request that makes it true, with this plan as the
reason. Line numbers are `dev` `a6d3a048`'s, each re-found by `grep` at this plan's head, which differs
from that commit only by this plan and its changelog note; § 8's commands re-find them.

| Document | Where | What it says now | What it will say | Pull request |
|---|---|---|---|---|
| `FLEET-STATE.md` | § 4.4, the activity exit row (line 690) | the waiting session's next `turn.start`, `turn.end`, `tool.end` or `session.end`, or any session starting | a session of the seat starting with `source` `startup`, `resume` or `fork`; the session-scoped kinds move to the not-an-exit rows, with the reason | 1 |
| `FLEET-STATE.md` | its opening summary (line 33), § 4.6's lead and its row for an open attention request (lines 842, 853), AT-D2-5's *seat's next activity* case (line 6839), decision 19 (line 8109), its copy of `D2-MUST` #5 (line 8572) | "its own session's next activity event or any session starting" | the same narrowing; AT-D2-5's green case becomes the session start, and gains the three not-an-exit kinds as controls | 1 |
| `EVENT-SCHEMA.md` | § 6.13 `D2-MUST` #5 (lines 3702-3708) and its § 12.6 copy (line 7014); *Why there is no timer*'s D2 sentence (lines 3680-3683); § 6.2 (lines 2708-2710) | the server clears on the session's next activity event or any session starting | the server clears on the session ending or a session of the seat starting with one of the three sources; who is affected: a seat on a reporter before `0.11.5` ([§ 6](#6-compatibility)) | 1 |
| `EVENT-SCHEMA.md` | § 6.13, the trigger line and the resolution table's second and third rows (lines 3631-3644); *Why the second row exists* (3663-3669) | `granted` at the request's `call_id` closing, or at any close when it has none | exit 1: the request waits on agents; `granted` or `human_input` with `call_close` when the last has left; why a call id cannot be learnt | 2 |
| `EVENT-SCHEMA.md` | § 6.13's `UserPromptSubmit` row (line 3642), § 6.3's sentence (lines 2745-2746), § 6.0's hook table row (line 2418) | every `UserPromptSubmit` resolves the session's request | a person's prompt does; one whose text opens with an entry of the reporter's closed list of harness openings does not, and the section names the list's four entries once | 2 |
| `EVENT-SCHEMA.md` | § 6.3, *The prompt text never transits* (lines 2741-2743) | only the length is read | adds: one function also compares the prompt's beginning with the closed list, sends nothing of it, and why this is not § 6.12's forbidden classifier ([§ 4.2](#42-which-prompts-are-a-persons)) | 2 |
| `EVENT-SCHEMA.md` | § 6.0 rule 2 (lines 2439-2450) and § 3.4 rule 2 (lines 1733-1737) | one hook, `Notification`, is carved out of *no payload read decides whether to emit*; a second carve-out is review-blocking | names the second: a `UserPromptSubmit` the harness itself submitted withholds the `attention.resolved` a person's prompt sends, counted on both branches as `prompt_from_harness` and per kind as `prompt_harness_kind.<kind>` | 2 |
| `EVENT-SCHEMA.md` | § 6.12, *It is the one carve-out to § 6.0 rule 2* (lines 3551-3553); the same words in § 15's decision rows 6 and 29 (lines 8805 and 8828) | the `Notification` gate is the one carve-out | one of two, the other named where rule 2 names it; row 29's *adding a second carve-out is review-blocking* becomes a third | 2 |
| `EVENT-SCHEMA.md` | § 6.0's rule 4 on counter families (lines 2466-2470) | lists the families whose keys are not wire fields | adds `prompt_harness_kind.<kind>`, whose keys are the reporter's own list and never a payload value | 2 |
| `EVENT-SCHEMA.md` | § 6.0's `UserPromptSubmit.source` row (line 2354), and new rows | `source` DOCS-CITED, deliberately not read | adds: MEASURED absent at 2.1.358 headless; new rows: MEASURED, a helper's report arrives as a prompt opening with `<task-notification>`, under a new `prompt_id`; and, read from the transcripts and not captured from the hook, the three other openings of [§ 4.2](#42-which-prompts-are-a-persons)'s list and a scheduled task's prompt carrying none | 2 |
| `EVENT-SCHEMA.md` | § 6.12, a false `blocked` *would stay there until the next tool close or the next prompt* (lines 3548-3549) | what would end a wrongly opened request | until every agent alive has moved on, a person types in that terminal, the session ends or a session starts on the seat | 2 |
| `EVENT-SCHEMA.md` | § 6.13, a human refusal *resolves as `human_input` when the operator types their next instruction* (lines 3649-3651) | a refusal ends only at the next typed instruction | it ends there, or by exit 1 when the refusing agent's turn ends, whichever is first; and a refusal with a comment ends only at that turn's end ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer)) | 2 |
| `EVENT-SCHEMA.md` | § 6.13, a death of every exit edge *is closed by D2's seat-activity exit* (lines 3693-3696) | the server's exit ends a request whose reporter exits all died | the server's exit is a session start or end; between them such a request stays `blocked`, which [§ 7.3](#73-what-is-deliberately-not-defended) states | 1 |
| `EVENT-SCHEMA.md` | the `predicates` field row (line 3756), its size derivation (lines 3895-3903), the heartbeat example (line 4073), and § 14's two rows for the cap and the criteria (lines 8677 and 8690) | four members, worst case 308 B; `clear_reap_by_session_end` is the one predicate with no constancy criterion | five members, worst case `2 + 5×(21 + 32) + 110 + 4 = 381 B`, 131 B under the cap; the example gains the member; `prompt_from_harness` is the second with no constancy criterion. `tools/design/verify-event-schema.py` re-derives the figure and is run | 2 |
| `EVENT-SCHEMA.md` | § 6.12, *At most one attention request is open per session* (lines 3518-3522) and the `call_id` field | a second request is dropped | a second request joins the open one and is still counted; one request on the wire | 2 |
| `EVENT-SCHEMA.md` | § 6.13, *Why there is no timer*'s last sentences (lines 3683-3689) | a dead session's request stays in the reporter's index until the 16-session cap | the reporter closes its record at the seat's next `startup`, `resume` or `fork`, as the server does | 2 |
| `EVENT-SCHEMA.md` | § 9.3's counter table, § 9.4's predicate table, the § 17 fixture appendix | — | [§ 5.4](#54-what-the-reporter-counts)'s counters; its predicate row as written there, alarm criterion included; the fixture's two new shapes | 2 |
| `FLEET-STATE.md` | § 4.4, the `stale` or `offline` row (line 691) | a seat that comes back with activity *has that activity resolve it* | a seat that comes back keeps its request until the reporter resolves it or a session starts or ends | 1 |
| `FLEET-STATE.md` | § 4.4, the `reap_reporter_restart` row (line 694), and the last not-an-exit row's *its `tool.end` is in the set* (line 695) | every other `close_source` *stays an exit* | no `tool.end` is an exit, whatever its `close_source`; the row's reason stands for why a restart's reap was never one | 1 |
| `FLEET-STATE.md` | § 4.7's clock table, the seat-activity row (line 1015), and AT-D2-5's red case (line 6856) | the exit compares the `event_time` of *the activity event*; removing it leaves a request with a lost resolution `blocked` *over every later turn* | the event is the `session.start`; a lost resolution does stay `blocked` over later turns, until a session starts or ends. **Found by § 8's `grep`, beyond the sixth review's table** | 1 |
| `fleet-reporter/fleet-reporter.js` | the `Notification` handler's comment *THE ONE CARVE-OUT to § 6.0 rule 2* (line 3282) | one carve-out | one of two, naming `harnessPromptKind()` as the other | 2 |
| `fleet-reporter/fleet-reporter.js` | `expireOpenFacts()`'s comment, *D2 closes the trapdoor on the seat's next activity event* (lines 5316-5317) | the server ends a wait at the seat's next activity | the server ends it at the session's end or a session of the seat starting | 2 |
| `server/app/Fold/Projector.php` | `attentionResolved()`'s comment, *the seat's next activity event or the session close resolves it* (lines 1141-1142), and both docblocks of the exit (line 382 on) | a request whose resolution arrived first is later ended by the seat's next activity | by a reporter's resolution, the session's end, or a session of the seat starting | 1 |
| `plan-15935-delight.md`, `plan-16106-helper-ceiling.md` | the places `grep -n "16008"` prints | the early clearing is open on card#16008 | § 7.4's wording | 3 |
| `FLOOR.md` | § 5.1, *The pennant* paragraph (line 2989 on) | a waiting desk stands a pennant; nothing on when the pennant and the wait can differ | adds § 7.4's wording, with the limits the operator accepted in rulings 3 and 4. The reason: each ruling's option has the documentation state its cases plainly. Who is affected: a reader of the floor specification, and nobody's code | 3 |
| `FLOOR.md` | § 14 item 9's row for `attention_requests.resolution` | `seat_activity` is the server inferring a wait's end from the seat's next activity | from a session starting on the seat, which is the only thing that writes it | 3 |
| `FLEET-STATE.md` | § 4.11, *`step.asked` is not "a person is being asked now"* | the request stays open until the call closes or the session does something else | until one of § 4.4's exits | 3 |
| `EVENT-SCHEMA.md` | § 6.13, *each call recorded for it has closed by its own hook*, and § 8.2's bound on a mis-attributed close | a recorded call leaves only on its own close | a close whose id the reporter no longer holds is matched by a guess, and drops the call it is matched to; the failed turn beside it; and, for a reporter before `0.11.5`, the two further waits of [§ 6](#6-compatibility)'s second row | 3 |

`FLOOR.md`'s Appendix A also names `seat_activity` (row T30), as a stored value only, and is not amended.

---

## 10. The rulings, and what is still asked

**Ruled.** The four answers at the head of this plan. Ruling 2's stated consequences are the first two
rows of [§ 7.1](#71-where-the-sign-stays-up-after-the-answer) and the first row of
[§ 7.2](#72-where-it-can-drop-while-a-prompt-waits), and no others.

**Accepted by the operator as limits: ruling 3, register item `opq-1798554486-7fcc`, option
`build-with-limits`.** Three cases in which the sign is wrong under ruling 2 were put as one question:
build the rule with all three stated as limits, or stop and keep today's behaviour. The operator chose to
build it with the limits, in the option's words *"The rule is built as you chose it, and the floor
documentation states all three cases plainly."* This plan designs no mechanism for any of the three, and
pull requests 2 and 3 state them ([§ 7.4](#74-the-wording-a-viewer-and-an-installer-read)).

1. **Refusing with a typed comment keeps the sign up until the turn ends** (sequence 6b,
   [§ 7.1](#71-where-the-sign-stays-up-after-the-answer)'s third row). It is the situation ruling 2's
   option said would go away, answered through the prompt's comment field where the option's example had
   the person typing an instruction, and it is worse than today. An agent's new call ending the wait
   would hide it and is not brought back: the fourth review refuted that exit, because one message can
   carry several calls and the second's start would drop the sign with the first's prompt on screen.
2. **A second terminal starting takes the first terminal's sign down** (sequence 21,
   [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)). It is today's behaviour and the price of freeing
   a wait whose harness died
   ([§ 4.3](#43-what-frees-a-wait-whose-harness-died-and-the-fifth-reviews-defect)). It is another
   terminal's activity taking a sign down, which ruling 1 forbids in its own words, so it was the
   operator's to accept. The first terminal's next prompt raises the sign again.
3. **A scheduled task firing in a terminal takes that terminal's sign down** (sequence 28,
   [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)), because its prompt cannot be told from a
   person's. Measured at 8 of 1200 prompts on this seat. It is today's behaviour on that route, and the
   next prompt raises the sign again.

**Accepted by the operator as limits: ruling 4, register item `opq-1798576049-cf66`, option `Limits`,
2026-12-30.** The reviews of pull request 2 found two more routes by which one agent's event takes down
another's sign. They were put as one question: accept both as stated limits, or build a stricter rule for one
of them. The operator accepted both, and this plan designs no mechanism for either.

4. **The guessed close** (sequence 30, [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)). The reporter
   matches a finished command to another by a guess when it no longer holds the finished one's id. The rule
   not built is to drop a wait only on an exact match, whose cost is a sign that stays up until the agent's
   turn ends.
5. **The failed turn** (sequence 31, [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)). A `StopFailure`
   makes the reporter forget background helpers that still run. Its cause is the record of who is alive after
   that reap, `EVENT-SCHEMA.md § 8.3`'s and older than this plan, and one step of the route, the harness
   raising the notice for a background helper, is unverified.

**Applied, and not ruled on by the operator.** Things this plan does that no ruling names, each for
the seat that maintains this repository to accept or send back:

1. **The harness's own prompts are told from a person's by a closed list of opening tags**
   ([§ 4.2](#42-which-prompts-are-a-persons), P4). It is a second carve-out to `EVENT-SCHEMA.md § 6.0`
   rule 2, which that rule calls review-blocking, so it is a decision and not a detail.
   **Recommended: P4.** The alternative that needs no carve-out, P2, breaks rule 2 of
   [§ 1](#1-what-the-product-should-do) on two ordinary routes.
2. **The server stops counting a finished command, an ended turn and a prompt as the agent's status
   update**, which narrows how the ruling of 2026-09-14 has been read. On a seat whose reporter has not
   been updated, some waits stay until the person next types there ([§ 6](#6-compatibility)).
3. **The new predicate carries no alarm** ([§ 5.4](#54-what-the-reporter-counts)), so a harness that
   changes an opening is seen only by someone reading the kind counters.
4. **The rows of [§ 7.1](#71-where-the-sign-stays-up-after-the-answer) marked as following from ruling 1**:
   the sign staying up for another agent's open call, a foreground launch's whole run, and an ask
   answered in a dialog. Each is bounded by the person typing in that terminal.

**Still asked, and it blocks nothing.** Fifteen minutes at an interactive terminal on a seat that prompts,
for [§ 3](#3-the-route-through-a-helper)'s measurement. It had been
recommended before pull request 3 and was not taken, so that pull request's wording states the early drop of
sequence 24 as a case that can happen, which is not verified.

**Downstream.** The operator's answer on card#16106 (register item `opq-1798549087-ac1b`): a helper waiting
on a person, and its desk, keep showing the wait until it is answered, built after this card. This plan
gives it the wait that no longer clears on another agent's activity. A waiting helper's sign can still
come down early in the cases of [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits): sequences 21, 24, 28, 30
and 31 among them.

---

## 11. Across the boundary

| Condition | Declared by | Checked by | What neither end can verify |
|---|---|---|---|
| Every end of a wait arrives as an `attention.resolved`, except the two the server reads for itself: the session's end, and a session of the seat starting with `source` `startup`, `resume` or `fork` | the reporter, from `0.11.5` (`EVENT-SCHEMA.md § 6.13`) | nobody mechanically: the server no longer infers one from commands or prompts | that a given seat's reporter is `0.11.5` or later, except by the `reporter_version` its batches carry, which the floor shows as `update_required` |
| The server resolves by its own rule only on an event at which the reporter closes its record too, by the same predicate | both, in one sentence of `EVENT-SCHEMA.md § 6.13` that names the three sources once | tests S2, S3, R5, R6 and R7, one side each, and test X1, which reads the three sources from both files and fails when they differ | that the sentence in the document stays equal to the two lists: X1 reads the code at both ends and not the document |
| The server half is deployed before any seat runs reporter `0.11.5` | the release order of [§ 8](#8-the-build-in-small-pull-requests) | nobody mechanically | a seat that installs its reporter from a checkout ahead of its server |
| A `session.start` says whether it can follow a killed harness | the reporter, in `source` (`EVENT-SCHEMA.md § 6.0`; `fork` is DOCS-CITED there) | both ends | whether a `startup` is a restart after a kill or a second terminal |
| Each prompt the harness itself submits opens with one of the four tags of [§ 4.2](#42-which-prompts-are-a-persons)'s list, and a person's does not | the harness; no public reference states any of the four. The reporter declares the list, once, in `HARNESS_PROMPT_OPENINGS`, and `EVENT-SCHEMA.md § 6.13` names its entries | nobody mechanically at run time: `prompt_from_harness` and `prompt_harness_kind.<kind>` count what matched and raise no alarm. Pull request 2's first step re-reads the openings from the building seat's transcripts, and its last step reads the counters on a real seat | that the `prompt` a hook is given is the text the transcript holds, for the three kinds not captured from the hook; a harness version or a seat whose prompts this seat's record does not hold; a scheduled task's prompt, which carries no tag and is read as a person's; whether the harness submits any of them while a permission prompt is on screen |
| A person's answer to a prompt reaches the reporter | the harness, as the asking call's close hook on a yes | the reporter, at exit 1 | a "no" with a comment: no hook the reporter subscribes carries it ([§ 7.1](#71-where-the-sign-stays-up-after-the-answer); a limit the operator accepted in ruling 3) |
| A helper's hooks carry the parent's `session_id` and the helper's `agent_id` | the harness | the reporter's `agent_scope_subagent` predicate | whether `Notification` follows the same rule ([§ 3](#3-the-route-through-a-helper)) |
| A call's `PreToolUse` fires before its permission prompt | the harness; measured for a refused call (`EVENT-SCHEMA.md § 6.0`) | `attention_request_no_call` | a prompt whose call opened under another session |

---

## 12. What the reviews and the rulings changed

Six design reviews, the reviews of pull requests 1 and 2 and four rulings are recorded on card#16008. What each left in this document:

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
| Round 6, B1 | a webhook channel event is a prompt too, and was read as a person typing | one closed list of four harness openings in one function, each kind counted ([§ 4.2](#42-which-prompts-are-a-persons), [§ 5.1](#51-the-reporter), [§ 5.4](#54-what-the-reporter-counts)); the seat's prompts measured by who submitted them ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured), [Appendix C](#appendix-c--the-prompt-census)); a scheduled task's prompt found to carry no tag and stated as a limit ([§ 7.2](#72-where-it-can-drop-while-a-prompt-waits)); sequences 26 to 28, tests R14 to R16, a second fixture shape, and what happens when the list is wrong in each direction |
| Round 6, B2 | refusing with a typed comment keeps the sign up until the turn ends, in ruling 2's own example | **not designed around.** Sequence 6 is split into 6a and 6b; § 7.1's claim that ruling 2 accepted all its rows is corrected row by row; the case went to the operator as `opq-1798554486-7fcc` and is accepted as a limit ([§ 10](#10-the-rulings-and-what-is-still-asked)) |
| Round 6, N1 | the new predicate had no alarm criterion, and its health signal paired two events | the § 9.4 row is written, with no constancy alarm and the reason; the pairing is withdrawn ([§ 5.4](#54-what-the-reporter-counts)) |
| Round 6, N2 | statements and code comments the build makes false were missing from the amendments | added to [§ 9](#9-amendments-to-ratified-documents) and to both build briefs, with two more § 8's `grep` printed |
| Round 6, N3 | three tests were missing | R17 (a prompt in a second terminal), R18 (the counters) and X1 (the source lists at both ends), each with its planted defect |
| Round 6, N4 | mid-turn typing was "not verified" | measured: 22 of 26, each inside its turn ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured), [§ 7.1](#71-where-the-sign-stays-up-after-the-answer)) |
| Round 6, N5 | the second-terminal limit is beyond the ruling | moved from the maintaining seat's list to the operator's question, with B2, and accepted as a limit |
| Ruling 3 | build the rule with the three cases stated as limits | the three are accepted limits in [§ 1](#1-what-the-product-should-do), [§ 7](#7-limits-and-what-could-falsify-this) and [§ 10](#10-the-rulings-and-what-is-still-asked); pull request 2's brief no longer waits on the answer; pull request 3 states the three in `FLOOR.md § 5.1` (test D2, and [§ 9](#9-amendments-to-ratified-documents)) |
| Review of pull request 1 | two statements outside the amendments list still described the old exits, and a terminal killed beside a living one was not listed | [§ 9](#9-amendments-to-ratified-documents)'s rows for `FLEET-STATE.md § 4.11` and `FLOOR.md § 14`; [§ 7.1](#71-where-the-sign-stays-up-after-the-answer)'s last row |
| Reviews of pull request 2 | a failed turn released a background helper's wait; an approval long after a flusher restart does not clear the sign; two routes drop a wait early | the first is fixed: a `StopFailure` ends only the turn of the agent that failed. The second is [§ 7.1](#71-where-the-sign-stays-up-after-the-answer)'s row for sequence 32. The two routes went to the operator |
| Review of pull request 3 | the early cases were counted as five, which left out the flusher restart and the unrecognised prompt; a guess can land on another terminal's call; an old reporter does end a foreground launch's wait | the count is gone and both cases are in [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits) and [§ 7.4](#74-the-wording-a-viewer-and-an-installer-read); [§ 7.1](#71-where-the-sign-stays-up-after-the-answer)'s row on another terminal's call; [§ 6](#6-compatibility)'s second row |
| Ruling 4 | the guessed close and the failed turn are stated limits | [§ 1](#1-what-the-product-should-do), [§ 5.5](#55-every-request-against-every-exit), [§ 7.2](#72-where-it-can-drop-while-a-prompt-waits), [§ 7.4](#74-the-wording-a-viewer-and-an-installer-read) and [§ 10](#10-the-rulings-and-what-is-still-asked); pull request 3 states both in `FLOOR.md § 5.1` |

---

## 13. What was validated, and what was not

**Read at the source, at `dev` `a6d3a048`:** every reporter and server line cited above;
`EVENT-SCHEMA.md § 6.0`'s harness-fact rows, `§ 6.3`, `§ 6.12` and `§ 6.13` in full; `FLEET-STATE.md § 4.4`'s
table; the two new readers of `resolution` ([§ 6](#6-compatibility)); the operator register's two items and
the card's review records; the harness's hook reference for `UserPromptSubmit`, the common fields and the
hook list (2026-12-29).

**Read at the source for the sixth review's revision, 2026-12-29:** the harness's permission reference,
for the two ways of answering "no" ([§ 2.2](#22-what-each-hook-payload-carries)); `EVENT-SCHEMA.md § 9.4`
in full; register items `opq-1798511787-7925` and `opq-1798554486-7fcc` as filed; every line
[§ 9](#9-amendments-to-ratified-documents) adds, found by § 8's `grep` at this head.

**Read at the source for ruling 3, 2026-12-29:** the operator's decision on `opq-1798554486-7fcc` as
card#16008 records it, option and wording; `FLOOR.md § 5.1`'s pennant paragraph, which states no limit of
the pennant today.

**Run:** [Appendix C](#appendix-c--the-prompt-census), taken back out of this document and run, which
printed [§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)'s two tables; the sixth review's
`corr3.py`, which printed the same three numbers for mid-turn typing; a check that each scheduled-task
record's text is the text a `CronCreate` call was given; the three `grep` commands this revision adds to
[§ 8](#8-the-build-in-small-pull-requests)'s population list;
[Appendix B](#appendix-b--the-prompt-capture), once, for the earlier draft, which printed
[§ 2.3](#23-a-prompt-the-harness-submits-measured)'s table; the two spool counts dated 14:00 in
[§ 2.4](#24-what-this-seats-own-record-shows); every `grep` of [§ 8](#8-the-build-in-small-pull-requests)'s
population list and [§ 6](#6-compatibility); `python3 tools/design/verify-event-schema.py`,
`verify-fleet-state.py` and `verify-floor.py` on this tree.

**Not validated:**

- Anything about a real wait. This seat's record holds no attention event; every sequence in
  [§ 5.3](#53-sequences) is reasoned from the code and the reference.
- **Whether a terminal lets a person type an instruction while a background helper's prompt waits**
  (sequence 24). That an instruction typed mid-turn fires `UserPromptSubmit` before the turn ends is now
  measured ([§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured)); how soon after the typing is not.
- **What a hook's `prompt` holds for a channel event, a hand-back or another session's message.** Their
  openings are read from the transcripts and tied to the hook by equal length only; the one opening
  captured from a hook is the helper's report, headless, one run.
- **That the list is complete.** It holds every tagged kind this one seat's record shows across the
  harness versions it ran. 56 of 1200 prompts were not classified, `session_message` rests on one record,
  and `helper_handback` on one harness version.
- **That a comment typed on "No" fires no prompt hook** (sequence 6b). It is inferred from the permission
  reference and not captured; a capture needs a person at a prompt.
- The absence of `source` in an interactive terminal.
- Whether the harness submits a helper's report, a channel event or any other prompt of its own while a
  permission prompt is on screen.
- Both questions of [§ 3](#3-the-route-through-a-helper).
- **That the harness raises `agent_needs_input` for a background helper** (sequence 31), and the shape of a
  `StopFailure` payload, which is the reference's and not a capture.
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

---

## Appendix C — the prompt census

What [§ 2.5](#25-who-submits-the-prompts-on-this-seat-measured) ran. Save as `prompt-census.py`; run
`python3 prompt-census.py <spool_dir> <transcripts_dir>`, the second being the harness's directory of
per-project transcripts. It reads the spool's event files and the transcripts, and prints counts, tag names
and dates: nothing of any prompt's text beyond a tag at its start. Its first table is the span the spool
covers; its second is every harness-submitted record the transcripts hold, each under the opening it
begins with, so a record of a listed kind that opened some other way would print as a row of its own.

```python
#!/usr/bin/env python3
"""card#16008: who submitted each prompt on one seat. Joins the reporter's spooled turn.start events to
the harness's transcripts by session, time and prompt length. Prints counts and tag names only."""
import collections, datetime, glob, json, re, sys

def sec(t):
    return datetime.datetime.fromisoformat(t.replace('Z', '+00:00')).timestamp()

OPENINGS = ('<task-notification>', '<channel source="', '<agent-message from="', '<cross-session-message from="')
starts = collections.defaultdict(list)     # session -> [time, prompt_chars, claimed-by]
ends = collections.defaultdict(list)       # session -> turn.end times
helpers = {}                               # dispatch call_id -> [session, spawn, stop]
first = last = None
for f in sorted(glob.glob(sys.argv[1] + '/20*.jsonl')):
    for line in open(f, errors='replace'):
        try: e = json.loads(line)['e']
        except Exception: continue
        if not isinstance(e, dict): continue
        k, d, s, t = e.get('kind'), e.get('data') or {}, e.get('session_id'), e.get('event_time')
        first = first or t; last = t
        if k == 'turn.start': starts[s].append([sec(t), d.get('prompt_chars'), None])
        elif k == 'turn.end': ends[s].append(sec(t))
        elif k == 'subagent.spawn': helpers[d.get('call_id')] = [s, sec(t), 9e18]
        elif k == 'subagent.stop' and d.get('call_id') in helpers: helpers[d['call_id']][2] = sec(t)
out = collections.defaultdict(list)
for s, a, b in helpers.values(): out[s].append((a, b))

def text(m):
    if isinstance(m, list):
        if any(isinstance(x, dict) and x.get('type') == 'tool_result' for x in m): return None
        m = ''.join(x.get('text', '') for x in m if isinstance(x, dict))
    return m if isinstance(m, str) else None

def kind(p, who):
    for o in OPENINGS:
        if p.startswith(o): return o
    tag = re.match(r'\s*<[a-z-]+', p)
    return (tag.group(0).strip() + ' (not on the list)') if tag else 'no tag, ' + who

def turn_open(s, t):
    a = max((x[0] for x in starts[s] if x[0] < t - 0.001), default=None)
    return a is not None and a > max((x for x in ends[s] if x < t), default=0)

seen = collections.Counter(); idle = collections.Counter(); idle_helper = collections.Counter()
mid = collections.Counter(); mid_open = collections.Counter(); queued = collections.Counter()
records = collections.Counter(); versions = collections.defaultdict(set); days = collections.defaultdict(set)
later = []
for f in glob.glob(sys.argv[2] + '/*/*.jsonl'):
    for line in open(f, errors='replace'):
        try: e = json.loads(line)
        except Exception: continue
        if e.get('isSidechain') or not e.get('timestamp'): continue
        s, t = e.get('sessionId'), sec(e['timestamp'])
        inside = s in starts and sec(first) <= t <= sec(last)
        if e.get('type') == 'user':
            p = text(e.get('message', {}).get('content'))
            if p is None: continue
            o = e.get('origin'); o = o.get('kind') if isinstance(o, dict) else o
            who = 'scheduled task' if e.get('scheduledTaskId') else 'origin ' + str(o)
            if o == 'peer':                      # the transcript wraps the element the hook was given
                el = re.search(r'<([a-z-]+) [^>]*>.*</\1>', p, re.S)
                p = el.group(0) if el else p
            k = kind(p, who)
            if o in ('task-notification', 'channel', 'peer') or e.get('scheduledTaskId'):
                records[k] += 1; versions[k].add(e.get('version')); days[k].add(e['timestamp'][:10])
            if not inside: continue
            seen[k] += 1
            c = [x for x in starts[s] if abs(x[0] - t) < 6 and x[1] == len(p) and not x[2]]
            if c:
                c[0][2] = k; idle[k] += 1
                idle_helper[k] += any(a < c[0][0] < b for a, b in out[s])
        elif e.get('type') == 'attachment' and e.get('attachment', {}).get('type') == 'queued_command' and inside:
            a = e['attachment']; p = text(a.get('prompt'))
            if p is None: continue
            o = a.get('origin'); o = o.get('kind') if isinstance(o, dict) else o
            later.append((kind(p, 'origin ' + str(o)), s, t, len(p)))
for k, s, t, n in later:                         # a prompt queued while a turn ran
    queued[k] += 1
    c = [x for x in starts[s] if not x[2] and x[1] == n and -1 < x[0] - t < 30]
    if c: c[0][2] = k; mid[k] += 1; mid_open[k] += turn_open(s, c[0][0])
print('spool', first, 'to', last, '| turn.start', sum(map(len, starts.values())))
print('kind | transcript prompts in the span | matched a turn.start | of those, a helper dispatch open |'
      ' queued mid-turn | matched | of those, the turn still open')
for k in sorted(set(seen) | set(queued), key=lambda k: -(idle[k] + mid[k])):
    print(k, '|', seen[k], '|', idle[k], '|', idle_helper[k], '|', queued[k], '|', mid[k], '|', mid_open[k])
print('turn.start no transcript prompt matched:', sum(x[2] is None for l in starts.values() for x in l))
print('every harness-submitted record the transcripts hold, by opening: records | days | harness versions')
for k, n in records.most_common():
    print(k, '|', n, '|', min(days[k]), 'to', max(days[k]), '|', sorted(v for v in versions[k] if v))
```

