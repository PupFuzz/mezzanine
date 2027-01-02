# card#15488 and card#15489 — build plan: a bubble a person can follow, delivered when it happens

**What this file is.** One joint build plan for two cards, written for the coders who implement it and
the reviewer who attacks it. It owns the *sequence*, the *measurements it rests on* and the *choices
between shapes*; it owns no rule. Every rule it names is an amendment to the document that owns the
surface — `EVENT-SCHEMA.md` (D1) for the wire and the reporter, `FLEET-STATE.md` (D2) for the store, the
fold and the feed, `FLOOR.md` (D3) for what a desk draws, `BOARD-TASK.md` (D4) for the board card — and
[§ 9](#9-which-documents-change) lists each one. **Those amendments land with the build PR that makes
them true, not with this file**: several of the owning documents are parsed by the suite
(`tools/design/verify-*.py`, the `…MatchesTheDocumentTest` family), so a design edit ahead of its code
reds `dev`. When the build has landed this file is history.

The operator's words (2026-12-23): *"Currently the information shown for each agent isn't often helpful.
And if agent reporting is done by cron, I would prefer an event-based system"*. Both cards were approved
the same day.

- **card#15488** — the thought bubble says what the agent is working on, in words a person can follow:
  its board card, what its current command is for, its helpers' tasks, the project it is in; not raw
  tool calls.
- **card#15489** — activity reaches the floor within about two seconds, each step passing it on when it
  happens; timers stay only as backstops.

**No test suite and no browser was run for this plan** (the host is loaded). Every figure below is a
read-only measurement of the sandbox store or the tree, taken on 2026-12-23, with the command that
re-prints it. A figure is what the command printed that day and not what it prints tomorrow.

---

## 1. The problem, in the product's terms

### 1.1 What the bubble shows today

The bubble is `task.title`, wrapped to three lines, over a line that prints the raw `task.source`
member (`server/public/js/desk/task-bubble.js` `taskBubble()`, `floor/scene.js`). `task` is
`StateRecompute::task()`'s merge (`server/app/Fold/StateRecompute.php`, D2 § 4.9): tier 1 the board
card, tier 4 the seat's in-progress to-do, tier 3 *the newest open dispatch's title, else the current
call's descriptor* — and that last branch is a raw tool call.

What that produces on the sandbox, by the tier that answered:

```bash
cd server && php artisan tinker --execute='echo json_encode(DB::select("select task_source, sum(task_title like \"Bash:%\") raw_command, count(*) seats from seat_state st join seats s on s.id=st.seat_ref where s.retired_at is null group by task_source"));'
```

It printed one seat answering from `board_card`, three from `telemetry` (one of them a raw `Bash:`
line at that instant) and twelve with no `task` at all — so on most desks the bubble is **absent**,
and where it is present it is usually a command line that changes several times a minute. That is the
operator's *isn't often helpful*, measured.

**Where the absence is.** Twelve empty desks are not twelve agents mid-work with nothing shown: most
were idle or unknown at that instant. Split by what the agent is doing, over the trailing six hours
(`m/share.php` and `m/snap.php` in [§ 15](#15-what-was-validated-and-what-was-not) are the two
scripts; a turn is `turn.start` to the session's next `turn.start`, `turn.end` or `session.end`):

| Measure | Printed |
|---|---|
| share of open-turn time with **any** call open — the most today's tier 3 can cover | 72.8 % |
| share of open-turn time with a **main-agent, non-dispatch** call open — what a bubble built from the open call alone would cover | 53.2 % |
| share of open-turn time in which the seat has a step **under the rule of [§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute)** — a main-agent call begun since the seat's newest prompt, open or finished | 92.4 % |
| turns in that window cut short by a prompt in another session of the same seat — the case the rule gives up ([§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute)) | 0 of 670 |
| turns with at least one main-agent step | 571 of 670 |
| a main-agent step's own length, p25 / p50 / p75 | 1.1 s / 2.3 s / 6.0 s |
| time from one step's start to the next step's start (or the turn's end), p10 / p50 | 2.8 s / 8.5 s; 49 of 3,110 under one second |
| desks that draw a character and show a bubble, one snapshot: today → with the rule of [§ 3](#3-the-bubble-rule) | 4 of 14 → 11 of 14 |
| of those, idle desks: today → after | 0 of 7 → 5 of 7 |

So a bubble that reads only the *open* call is blank for nearly half of every working turn, and
blank on every idle desk without a card. That is what [§ 3](#3-the-bubble-rule) is built to close,
with a step that outlives its call.

The figures are one run of each script, taken for this revision; the six-hour window moves, so a
re-run prints different numbers of the same size (the previous run printed 53.0 %, 92.5 % and 548 of
641). The snapshot was taken while no turn was open on any seat, so all eleven steps in it are
*Last:* lines.

Why each better source is dark — the lead said tier 1 is dark; the cause is three separate ones, and
the poller is not among them:

| Source | Measured state | Cause |
|---|---|---|
| **Tier 1, the board card** — the poller | `board_poll_ok` climbing, last poll under five minutes old, `BOARD_API_BASE`, `BOARD_API_TOKEN` and `BOARD_IDS` all set | **Not dark.** The poll runs and writes |
| Tier 1 — seats that declare nothing | every unretired seat but three has `seat_state.board_user_declared IS NULL` | their reporter is older than `0.5.0` (`SchemaVersions::TODO_AND_BOARD_DECLARATION_FROM`), which sends no declaration, or their install found no board credential (`fleet-reporter/INSTALL.md § board-identity`, the *undeclared* row). Which of the two holds on a seat at `0.5.0` or later cannot be read from the server |
| Tier 1 — seats that declare and are refused | two seats count `board_link_unknown_user` on every poll | D4 § 4.4 step 4's board leg: the user they declare is a member of no board in `BOARD_IDS`. The link pass is doing its job; the site does not read their board |
| Tier 1 — the one mapped seat | mapped by the operator's pin, shows a card when one is assigned to its board user | works; dark whenever no card is assigned (D4 § 10 condition 3) |
| **Tier 4, the to-do** | no `todo.progress` event in the trailing hour, from any seat | D2 § 4.9 already says it: a current harness offers no task-tracking tool unless the session opts in |
| **The project** (`session.project_label`) | no session started in the trailing day carries one | every seat's harness starts in its home directory, and the reporter suppresses a home-directory label by rule (`projectLabel()`, counted `project_label_home_suppressed` — non-zero on every reporting seat) |

```bash
# the link state of every unretired seat, and why (no board value is printed — presence only)
cd server && php artisan tinker --execute='foreach (DB::table("seats")->leftJoin("seat_state","seat_state.seat_ref","=","seats.id")->whereNull("seats.retired_at")->select("seats.id","seats.board_user_source",DB::raw("seat_state.board_user_declared is not null as declares"),"seat_state.reporter_version","seat_state.task_source")->get() as $r) echo implode(" | ", array_map(fn($v)=>$v??"NULL",(array)$r)), "\n"; foreach (DB::table("seat_counters")->where("name","like","board_link%")->get(["seat_ref","name","last_increased_at"]) as $r) echo json_encode($r), "\n";'
# the project label, and the suppression that explains it
cd server && php artisan tinker --execute='echo json_encode(DB::selectOne("select count(*) n, sum(project_label is not null) labelled from sessions where started_at > utc_timestamp() - interval 1 day"));'
```

And what a seat is actually doing, by tool, over the trailing hour:

```bash
cd server && php artisan tinker --execute='echo json_encode(DB::select("select tool_name, count(*) c from calls where opened_received_at > utc_timestamp() - interval 1 hour group by tool_name order by c desc limit 8"));'
```

`Bash` was 1,790 of the 2,030-odd calls it printed, with a mean descriptor of 151 characters. So the
one field that would turn most of what a desk shows into words is the one the harness already writes
for a person and the reporter discards: `Bash`'s `tool_input.description` (D1 § 6.0's harness-fact
table records it **MEASURED**; `ALLOWLIST.Bash` in `fleet-reporter/fleet-reporter.js` reads
`ti.command` only).

### 1.2 How long activity takes to reach the floor today

Agent reporting is **not** done by cron. The path, read from the code:

| # | Hop | Mechanism today | Wait |
|---|---|---|---|
| 1 | hook → spool | the hook appends one line (`makeEmitter()`) | none |
| 2 | spool → ingest | the flusher's lane loop sleeps `K.FLUSH_MS` between passes (`laneMain()`, `nap(K.FLUSH_MS)`) | **0–10 s** |
| 3 | ingest | `POST /api/ingest/events`, one transaction (`BatchWriter::write()`) | the request |
| 4 | events → state | `mezzanine:fold` sleeps 1 s after a pass that applied nothing (`FoldCommand::handle()`) | 0–1 s |
| 5 | state → feed row | the delta is the fold transaction's last statement (`Outbox::transaction()`) | none |
| 6 | feed row → stream | a row is readable only once it is `Outbox::VISIBILITY_LAG_S` old (`VisiblePrefix`), read on a 250 ms tick (`FeedStream::TICK_MS`) | **2.0–2.25 s** (D2 § 8.3's cost (4), in its own words) |
| 7 | stream → desk | the browser applies the delta on arrival | a frame |

Hop 2, measured on the sandbox's own seat, whose clock is the server's:

```bash
cd server && php artisan tinker --execute='echo json_encode(DB::selectOne("select count(*) n, round(avg(timestampdiff(microsecond,event_time,received_at))/1000) avg_ms, round(max(timestampdiff(microsecond,event_time,received_at))/1000) max_ms from events where seat_ref = <the sandbox seat> and kind = \"tool.start\" and received_at > utc_timestamp() - interval 1 hour"));'
```

It printed a mean of 5,055 ms and a maximum of 10,116 ms over 200 calls, spread evenly across the ten
seconds — the timer, and nothing else. End to end that is roughly 2 to 13 seconds, about 8 on average.

**The lead's chain was incomplete**: it listed the 250 ms tick and missed the two-second visibility lag
in front of it, which is the second-largest term and the one no reporter change touches.

### 1.3 What cron does here, and what it does not

Three things on a host are started by cron, and the operator's question is about a fourth thing that
is not:

| Entry | What it does | Does data move on its schedule? |
|---|---|---|
| the `mezzanine-supervision` block's three `flock -n … artisan mezzanine:{fold,sweep,feed-heartbeat}` lines (`bin/supervision.sh`) | once a minute, try to start each daemon; while the running copy holds its lock the start is a no-op | **No.** It is a keep-alive for processes that would otherwise need root to supervise (`docs/PLAN.md § 5`, the no-root ruling). A daemon that is up is never touched |
| the seat's `fleet-reporter-flusher` block | the same keep-alive, for the seat's flusher | **No** |
| the supervision block's `schedule:run` line | runs `mezzanine:purge` hourly and `mezzanine:board-poll` every minute (`server/routes/console.php`) | **Yes — the board poll.** A card assigned or retitled reaches a desk at the next poll |
| *(not cron)* the flusher's 10 s sleep, the fold's 1 s sleep, the feed's 2 s lag | in-process timers | **Yes — this is where agent activity waits** |

So this plan removes the three in-process waits, keeps every crontab line exactly as it is, and names
the board poll as the one schedule-driven read that stays ([§ 11](#11-operator-decisions) item 4).

---

## 2. The shape, and what was rejected

### 2.1 The bubble — compose it from members the wire already has, and add two

**Chosen.** The bubble stops being *`task.title` and a source word* and becomes up to four lines, each
one fact read from one wire member:

| Line | Fact | Wire member | New? |
|---|---|---|---|
| the task | what the agent is assigned, or said it is doing | `task`, when `task.source` is `board_card` or `todo` | no |
| the step | what the agent's latest command is for | `step.purpose`, else a fixed phrase from `step.tool_name` | **`step` is new** |
| the helpers | what its subagents are doing | `subagents[].title`, `subagents_open` | no |
| the project | the directory the session runs in | `session.project_label` | no |

Two additions carry it. On the seat's wire, one field: `tool.start.data.purpose`, the sanitized
`Bash` description, stored on `calls.purpose`. On the feed, one member: `step`, **the main agent's
latest step since the seat's newest prompt, open or finished**, derived from the `calls` rows on
every recompute and ended by a wire event, never by a clock ([§ 5](#5-the-new-field-purpose-and-the-new-member-step)). Everything else is a render change
in the one module that already decides the bubble, `desk/task-bubble.js` ([§ 3](#3-the-bubble-rule)).
**The 2-D bubble's box does not grow**: four 12 px lines, 216 px wide, is D3 § 5.1's existing bound,
so no desk or furniture box moves. The 3-D plaque does change: it wraps the title itself, clamped to
two lines with one more per further span (`floor3d/floor-labels.js` `linesOf()`, `.floor3d-bubble`),
so B3 gives it the same four-slot rule and its tallest plaque gains a line.

**Why the step is not the open call.** `action` is only ever an *open* call
(`StateRecompute::writeDerivedColumns()` selects `closed_at IS NULL`), and a median step is open for
2.3 seconds ([§ 1.1](#11-what-the-bubble-shows-today)). A bubble read from `action` blanks between
calls, and when a call's start and end fold in one window the stream delivers both deltas in one tick
and the text is replaced before anyone reads it. Kept until the next step replaces it, a step stays
on the desk for a median of 8.5 seconds.

**Rejected — a stored slot with its own edges** (this plan's previous revision: a `step_call_ref`
set by `tool.start` and cleared by `turn.start` and `session.end` *of the step's session*, guarded by
a `step_event_time`). It needed a hand-written edge per event kind and got two wrong: a session that
died with no `session.end` kept its step while another session of the seat worked, and the *Last:*
prefix read the seat-wide `open_turn`, which is false for a session resumed after an ordinary exit.
A step derived from the rows the fold already keeps has no edges to get wrong, and no guard column.

**Rejected — the client keeps the last step it saw.** That is D3 § 5.1 rule 2's forbidden form: a
tab opened a moment later shows something else, and nothing ends it.

**Rejected — the step expires on a timer.** A linger makes *no step* mean *none, or the linger ran
out* — the reason D3 § 5.1 refuses the upstream bubble's fade. A wire edge has one meaning.

The server's merge is untouched. `task.source: "telemetry"` keeps being published; the bubble reads a
telemetry-sourced `task` as *no task* and builds its step and helpers lines from `step` and
`subagents`.

**Rejected — rewrite tier 3 in the server's merge** (answer from `purpose` instead of the descriptor).
`task` would then carry the step, the bubble's step line would repeat it, and a dispatch title would
appear as both the task and a helper — one fact drawn twice, which D3 § 2.4 refuses. It also changes
what a published REST member means for every reader of the seat object, and this repository cannot
see who else reads it.

**Rejected — retire tier 3 from `task` outright.** It is where the root cause points (a raw command
was never a task) and it would narrow `task.source`'s published member set, turning a non-null `task`
null for any reader outside this tree. Not built here; recorded in [§ 12](#12-out-of-scope-named) as
the follow-on, with what it needs first.

**Rejected — infer the card from the seat** (a branch name, a `card#N` in a prompt). D4 § 4.1 refuses
an inferred join by name; the board's assignee is the fact, and a seat's working directory is not.

**Rejected — a taller bubble.** The operator's ruling of 2026-10-27 allows a second bubble for
height, but the furniture box is sized to the tallest bubble (D3 § 5.1), so one more line moves every
desk on every floor in both renderers. The four lines the box already holds are enough for the rule
below.

### 2.2 The event path — wake the three sleepers; keep each sleep as the backstop

**Chosen.** Each waiting hop gets a notification from the hop before it, and keeps its timer so that a
lost notification costs one timer period and nothing else:

| Hop | Becomes | Backstop that stays |
|---|---|---|
| 2 | the flusher **watches its spool directory** (`fs.watch`) and drains a site's lane when a bucket file changes, after a 100 ms linger and no more than once every two seconds per site | the 10 s pass, unchanged |
| 4 | the ingest **signals the fold** on a Unix datagram socket after its transaction commits; the fold waits on that socket instead of sleeping | the 1 s wait, as the socket read's timeout |
| 6 | the outbox's writers **take one row lock before their insert**, so ids commit in id order and a plain `id > cursor` read is safe with no lag — card#9398's move, which removed the same two-second lag from the fold's read of `events` (D2 § 6.5) | none needed: the property is a lock, not a clock |

The 250 ms stream tick stays a poll. It is inside the target, it costs nothing new, and replacing it
means a wake fanned out to one PHP-FPM worker per open browser; D2 § 13 row 47 already prices that
(*the tick becomes a subscription* only if a broker is ever provisioned).

**Rejected — the hook posts its own event.** D1 § 2.2 keeps the HTTP client out of a hook process on
purpose (the hook has a 250 ms budget and must never wait on a network); the reporter's header comment
says so where `lazy()` is defined.

**Rejected — a shorter flush timer** (1 s). It meets the number and is still a timer: ten times the
idle wake-ups on every seat forever, and a request a second from a seat with nothing to say unless a
second condition is added — at which point it is the chosen shape with a worse trigger.

**Rejected — signal the flusher from the hook** (a signal to the lock's pid, or a local socket). A
signal does not exist on Windows; a socket is a new listening surface on every seat. The hook already
writes the file the flusher can watch, so the notification needs no hook change at all.

**Rejected — fold inside the ingest request.** It removes hop 4 entirely and puts a second folder
inside every PHP-FPM worker: the ingest's response time becomes the fold's, a fold fault becomes an
ingest fault after the batch has committed, and D2 § 2.1's process table stops being true.

**Rejected — poll the fold faster** (100 ms). One line, and ten claim queries a second on an idle
fleet for good, on a loaded host. It is the fallback if the socket fails acceptance, and it is a timer.

**Rejected — shrink `VISIBILITY_LAG_S`** (to 500 ms). The lag is safe only while every writer's
commit lands inside it (`VisiblePrefix`, condition (b)) and the hosts' clocks agree inside it
(condition (c)). At 500 ms a single slow commit on a loaded host is ordinary, and what it costs is a
delta **silently never delivered**. The lock makes the property independent of both.

---

## 3. The bubble rule

All of it lives in `server/public/js/desk/task-bubble.js`, extended; its one caller is
`desk-render.js` `deskModel()` (`grep -rn "taskBubble(" server/public/js --include=*.js`), and the
2-D painter, the desk list and the 3-D labels all draw the model it returns
(`grep -rnE "bubble\.(text|source)|degraded_note" server/public/js --include=*.js | grep -v vendor`
is the population the model's shape change must cover).

### 3.1 Whether there is a bubble at all

D3 § 5.1 rule 3 stands as written: a desk that draws no character draws no bubble (`stale`,
`offline`, `retired`, an unrecognised state, a walker away from the desk). Rule 6 stands: nothing
moves, fades or lingers.

**Rule 2 is amended, explicitly.** It reads *"A null `task` is NO bubble — never an empty bubble,
never a placeholder title, never the last title the client held"*. It becomes: **a bubble with no
line to draw is no bubble** — still never an empty bubble, never a placeholder, and never anything
the *client* held. What changes is that `task` being null no longer decides it: the step, the helpers
and the project can each draw a line. The step is not the stale title rule 2 forbade — it is a
member the server publishes, every tab reads the same value, and a named wire event ends it — the
seat's next prompt, or the end of the step's session
([§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute)).

### 3.2 The headline — first row that has a value

| # | Headline | Reads | Worked example (synthetic) |
|---|---|---|---|
| 1 | the board card | `task.ref`, `task.title` when `task.source == "board_card"` | `card#4821 — Export the weekly report as a spreadsheet` |
| 2 | the in-progress to-do | `task.title` when `task.source == "todo"` | `Measuring how long an export takes` |
| 3 | what the latest command is for | `step.purpose`, when it is drawable as words ([§ 3.3](#33-the-step--what-the-latest-command-is-for)) | `Run the export tests` |
| 4 | a fixed phrase for a step with no usable purpose | `step.tool_name`, `step.file` | `Editing ReportExport.php` |
| 5 | the helpers, when they are all there is | `subagents`, `subagents_open` | `2 helpers: draft the column map · review the export query` |
| — | nothing | — | **no bubble** |

A `task` whose source is `telemetry` (or a value this client does not know) is skipped by rows 1 and
2 — it is the raw action, and rows 3 to 5 read the step and the helpers at their source.

### 3.3 The step — what the latest command is for

The bubble reads `step`, never `action`. `step` is the main agent's newest non-dispatch call since
the seat's newest prompt, open or finished ([§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute)),
so a helper's call never displaces it and it does not blank when the call ends. Its text:

1. `step.purpose`, when it is non-null **and holds no redaction mark** (`‹`). A redacted purpose is
   not words a person can follow — the tree's own redactor turns *Run the auth tests* into
   *Run the auth ‹redacted›* ([§ 5.3](#53-what-may-appear-in-purpose-and-how-it-is-redacted)) — so it
   falls to the phrase, and the drill-down shows the purpose as it arrived;
2. else the phrase for `step.tool_name`:

| `tool_name` | Phrase |
|---|---|
| `Read` | *Reading `<file>`* |
| `Write` | *Writing `<file>`* |
| `Edit` | *Editing `<file>`* |
| `Grep`, `Glob` | *Searching the code* |
| `WebFetch`, `WebSearch` | *Looking something up online* |
| `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList` | *Updating its to-do list* |
| `Bash` | *Running a command* |
| `AskUserQuestion` | *Asking a question* |
| anything else, every `mcp__*` tool included | *Using a tool* |

`<file>` is `step.file`; when it is null the phrase is *…a file*. `Agent` and `Task` have no row
because a dispatch is never a step. The raw descriptor is never drawn in the bubble; the monitor
still shows it (D3 § 5.1's monitor row, unchanged). `AskUserQuestion` is the harness's name for its
question tool and is on no captured payload in D1 § 17 — a name that is wrong costs that row and
falls to *Using a tool*.

**The prefix says when.** The step is the headline on rows 3 and 4 and its own line under a task
headline (rows 1 and 2). In either place:

| The step | Prefix | Example |
|---|---|---|
| is running (`step.open`), or its session's turn is still open (`step.turn_open`) | *Now:* under a task; none as the headline | `Now: Run the export tests` |
| is finished **and** its session's turn is closed (`step.open` and `step.turn_open` both false) | *Last:* in both places | `Last: Run the export tests` |
| is the call a person is being asked about (`step.asked`), and the text is a **purpose** | *Asking:* in both places | `Asking: Restart the staging workers` |

The prefix reads the step's **own** call and the step's **own** session, never the seat-wide
`open_turn`. `open_turn` is *any unended session of the seat has a turn open*
(`SeatFacts::for()`), so it is true for a step whose session is not the one working, and false for a
session resumed after an ordinary exit, whose `ended_at` the fold leaves set
(`Projector::ensureSession()` reopens only a close the server or the flusher inferred). A running
command is *Now:* whatever the turn record says.

`step.asked` is true when an unresolved attention request of the seat names the step's call
(`attention_requests.call_id`, already stored). The reporter names a call only when exactly one is
open in the asking session (`fleet-reporter.js`, the `Notification` branch; D1 § 6.12), so:
**the cost, stated** — a session with a helper running that asks a person something sends no call
id, keeps *Now:*, and the raised hand carries the wait. Closing that needs the reporter to name the
call on `attention.request` in that case, which the `Notification` payload gives it no key for
(D1 § 6.12). **`asked` means *the open request names this call*, not *a person has yet to answer*:**
approving a prompt fires no hook, so the request resolves when the call closes or on other activity
in the session, and a ten-minute command that was approved at its start reads *Asking:* until it
ends — in agreement with the desk, which reads `blocked` for the same time. A phrase is never prefixed *Asking:* — *Asking: Using a tool* says nothing.

### 3.4 The helpers line

Drawn when `subagents_open ≥ 1`, from `subagents[]` in the wire's order (newest first, at most
`SeatObject::SUBAGENT_CAP`):

- one helper: *Helper: `<title>`*, or *1 helper* when its title is null;
- several: *`N` helpers: `<title>` · `<title>` …*, null titles skipped and still counted in `N`, the
  line cut with the mark where it ends; *`N` helpers* when none has a title.

`N` is `subagents_open`, never the array's length. When row 5 makes the helpers the headline, the
same text wraps over the headline's lines and no separate helpers line is drawn.

### 3.5 The foot line

*stale title dropped* when `task.degraded` (`wire/task.js`'s one wording, unchanged); else
*in `<project>`* when `session.project_label` is non-null; else absent. **The raw `task.source` word
is no longer drawn on the desk** — `telemetry` is not a word a person follows, and the tier stays
legible by form: only a board card opens with `card#N —`. The drill-down keeps `task.source` verbatim
(D3 § 5.2, unchanged).

### 3.6 Which lines get the four slots

Slots are filled in this order until four are used: **the headline's first line → the step line →
the helpers line → the foot line → the headline's second line → the headline's third line.** Every
line that is cut is cut with the mark (rule 4, unchanged), and the drill-down carries each fact whole.

### 3.7 Worked bubbles

| Situation | Wire (the members that matter) | The bubble |
|---|---|---|
| **Working, card assigned, a described command running** | `task{source:board_card, ref:card#4821, title:"Export the weekly report as a spreadsheet"}`, `step{tool_name:Bash, purpose:"Run the export tests", open:true, turn_open:true}` | `card#4821 — Export the weekly report` / `as a spreadsheet` / `Now: Run the export tests` |
| **The same seat two seconds later, the command finished, the agent reading its output** | as above, `step.open:false`, `step.turn_open:true`, `action` null | **unchanged** — the step stays until the next one replaces it |
| **Working, no card, no to-do** | `task` null or `telemetry`, `step{Bash, purpose:"Check which rows the export skips", turn_open:true}` | `Check which rows the export skips` |
| **Working, a seat on an older reporter** | `step{Bash, purpose:null}` | `Running a command` |
| **Working, editing** | `step{Edit, file:"ReportExport.php"}` | `Editing ReportExport.php` |
| **A purpose the redactor marked** | `step{Bash, purpose:"Run the auth ‹redacted›"}` | `Running a command` |
| **The turn has just begun, nothing run yet, nothing assigned** | `open_turn:true`, `step` null, `task` null | **no bubble** — the pose's glyph says *thinking*. Measured at 7.6 % of open-turn time |
| **Idle, card assigned, a step from its last turn** | `activity_state:idle`, `task{board_card…}`, `step{Bash, purpose:"Run the export tests", open:false, turn_open:false}` | `card#4821 — Export the weekly report` / `as a spreadsheet` / `Last: Run the export tests` |
| **Idle, nothing assigned, a step from its last turn** | `activity_state:idle`, `task` null, `step{Edit, file:"ReportExport.php", open:false, turn_open:false}` | `Last: Editing ReportExport.php` |
| **Idle, nothing assigned, no step** — no command since the seat's newest prompt, or the step's session has ended: by `/clear`, by exit, or by the reporter's silence close after 90 minutes with no activity | `task` null, `step` null, `subagents_open:0` | **no bubble** |
| **Waiting on a person, one call open** | `activity_state:blocked`, `task{board_card…}`, `step{Bash, purpose:"Restart the staging workers", open:true, asked:true}` | `card#4821 — Export the weekly report` / `as a spreadsheet` / `Asking: Restart the staging workers` |
| **Waiting on a person, no task** | `activity_state:blocked`, `task` null, `step{Bash, purpose:"Delete the old export files", open:true, asked:true}` | `Asking: Delete the old export files` |
| **Waiting on a person's answer** | `activity_state:blocked`, `step{AskUserQuestion, open:true, asked:true}` | `Asking a question` |
| **Waiting on a person while a helper runs** | `activity_state:blocked`, `step{Bash, purpose:"Delete the old export files", open:true, asked:false}`, `subagents_open:1` — the request names no call | `Delete the old export files` / `Helper: review the export query` — no *Asking:*; the raised hand and *waiting since* carry the wait |
| **Several helpers, card assigned** | `task{board_card…}`, `step{Bash, purpose:"Run the export tests"}`, `subagents_open:3`, titles `"draft the column map"`, `"review the export query"`, null | `card#4821 — Export the weekly rep…` / `Now: Run the export tests` / `3 helpers: draft the column map · revi…` |
| **Two terminals on one seat: A is waiting on a person with no call open, B is running a command** | `activity_state:blocked`, `step{Bash, purpose:"Count the exported rows", open:true, asked:false}` — B's call; A's request names none | `Count the exported rows` — never *Asking:*, because the request is not about this command |
| **Two terminals: A ran a command, then B was prompted and is thinking** | `step` null — A's call is older than the seat's newest prompt | the card if there is one, else **no bubble**, until either terminal starts a command |
| **A session resumed after an exit, its command running** | `open_turn:false` (the resumed session's row is still ended), `step{Bash, purpose:"Run the export tests", open:true, turn_open:true}` | `Run the export tests` — *Now:*-form, not *Last:* |
| **Several helpers, nothing else** — a turn whose only calls so far are dispatches | `task` null, `step` null, `subagents_open:2` | `2 helpers: draft the column map ·` / `review the export query` |
| **Everything at once, in a project directory** | card, a step, two helpers, `session.project_label:"reports"` | `card#4821 — Export the weekly rep…` / `Now: Run the export tests` / `2 helpers: draft the column map · r…` / `in reports` |
| **A dropped board title answered by a to-do** | `task{source:todo, title:"Measuring how long an export takes", degraded:true}` | `Measuring how long an export takes` / `stale title dropped` |

**What an idle desk shows, in one sentence:** its board card if it has one, then *Last:* and the
final step of its last turn, until the seat's next prompt or the end of that session — which, for a
terminal left open and untouched, is the reporter's silence close **90 minutes** after its last
activity (`K.SILENCE_MS`); a desk with neither has no bubble.

---

## 4. The event path

### 4.1 Step by step, with the budget and what a lost notification costs

| # | Step | What passes it on | Budget | If the notification is lost |
|---|---|---|---|---|
| 1 | the hook appends its event line to the hour's bucket file | the append itself | inside the hook's 250 ms (D1 P-5), unchanged | an append that fails is already counted (`appendLine`); nothing new |
| 2 | the flusher's watcher sees the bucket file change and marks every lane woken | `fs.watch` on `<spool_dir>` | 100 ms linger, so one hook's several lines travel together | the 10 s pass drains the line, as today, and counts `flush_wake_missed` ([§ 4.3](#43-the-seat-side-in-detail)) |
| 3 | the lane posts one batch | the HTTP request | one WAN round trip and the ingest's transaction; the ingest's own target is `IngestPipeline::PROCESSING_TARGET_MS` | the request is persisted before it is sent and re-sent on the existing ladder (D1 § 11.5), unchanged |
| 4 | the ingest, after its transaction commits, writes one datagram to the fold's socket | `FoldWake::signal()` | microseconds; never waits | the fold's socket read times out at 1 s and it runs a pass anyway — today's behaviour exactly |
| 5 | the fold applies the seat's events and enqueues the delta | its own transaction; the delta row is its last statement, after the gate lock | the pass; `derivation.fold_lag_ms` on the seat object is the existing instrument | — (no notification on this step) |
| 6 | every open stream reads rows past its cursor | the 250 ms tick, with no lag in front of it | 0–250 ms | — (a poll; nothing to lose) |
| 7 | the browser applies the delta and repaints the desk | `EventSource` | a frame | a closed stream re-opens and re-snapshots (D2 § 8.5), unchanged |

**Expected, from a quiet seat:** 100 ms + one request + the fold's pass + up to 250 ms — under a
second on a healthy host. **In a sustained burst** the once-every-two-seconds limit of step 2 adds up to two
seconds. These are budgets, **not measurements**: nothing here was run. The acceptance measurement is
[§ 8](#8-acceptance-as-observables) item 9.

**The target holds per seat, and only for a seat on the new reporter.** A seat still on an older build
keeps its 10 s wait at step 2 and gains steps 4 and 6 only; it is already badged `update_required`.

### 4.2 The timers that remain, and why each is a timer

| Timer | Period | Why it is not an event |
|---|---|---|
| the flusher's seat pass and lane pass | 10 s | the backstop for step 2, and the seat's own housekeeping (lock renewal, index fold, reaps, spool bounds), which no event triggers |
| the reporter heartbeat | 60 s | liveness: silence cannot send an event (D1 § 9.2) |
| the to-do title (`todo.progress`) | 10 s | it is derived in the flusher's seat pass (`emitTodo()` in `seatPass()`), which a wake does not run, so headline row 2 reaches the wire up to ten seconds after the list changed. Left as it is: tier 4 sent nothing in the measured hour, and the step and the helpers do not pass through it |
| the fold's socket timeout | 1 s | the backstop for step 4 |
| the sweeper | 15 s | every state it derives is one that *absence* produces — `stale`, `offline`, an orphaned call — and absence sends nothing |
| the stream tick | 250 ms | [§ 2.2](#22-the-event-path--wake-the-three-sleepers-keep-each-sleep-as-the-backstop) |
| the feed heartbeat | 15 s | the client's dead-feed detection (D2 § 8.3) |
| the board poll | 1 min | it reads another system that sends this site nothing ([§ 11](#11-operator-decisions) item 4) |
| cron's keep-alive lines | 1 min | supervision without root ([§ 1.3](#13-what-cron-does-here-and-what-it-does-not)) |

### 4.3 The seat side, in detail

`flusherMain()` gains a watcher and the lane loop gains a second reason to run; nothing in a hook
changes.

- **The watcher.** `fs.watch(spool)` — non-recursive, so `index/`, `counters/`, `sample/` and `log/`
  raise nothing. An event whose `filename` matches `listBuckets()`'s pattern (`^\d{10}\.jsonl$`) wakes
  every lane. An event with a null `filename` wakes them too: the Node.js `fs` documentation (v22,
  § `fs.watch` *Filename argument*, read 2026-12-23) says the name *"is not always guaranteed to be
  provided"*. Any other name — `state.json`, `flusher.lock`, a `REJECTED.<name>.txt` — is ignored, so
  the flusher's own saves do not wake it.
- **A wake-driven drain** starts no sooner than `K.WAKE_LINGER_MS` (100) after the wake and
  `K.WAKE_GAP_MS` (2000) after that lane's previous one began or a timer pass last sent spooled lines, and runs `laneDrain()` for **one**
  round — one request, up to `K.BATCH_EVENTS`. A wake that arrives while a request is in flight is
  remembered and served by the same rule. A wake never bypasses `lane.waitUntil`, the send window or
  the auth stop: `laneDrain()` already returns before sending under each, and that code is unchanged.
- **The timer pass is unchanged, and so is `laneDrain()`'s loop line.** `for (let round = 0; round < 8;`
  stays a literal, byte for byte. `install.js` `stopBoundMs()` reads the *installed* artifact as text
  with `/for \(let round = 0; round < (\d+);/` to size how long a stop waits, and refuses with
  *NOTHING SENT* when it does not match — after the `artifact` step has already replaced the file. An
  earlier draft of this plan hoisted the `8` into `K`, which would have left every upgrading seat with
  the new file on disk and the old flusher running. A wake-driven drain is the same function called
  with a round limit of one, so the bound the installer derives — `K.FLUSH_MS + K.REQUEST_MS × (1 + 2 ×
  rounds)` — still covers the longest thing a flusher can be doing when it is told to stop, for an
  already-installed artifact and for the new one alike. The wake's wait is one of `nap()`'s sleepers,
  so `halt()` ends it on `SIGTERM` as it ends the timer's. § 6.1's arithmetic reads the `8` from the
  source with the installer's own expression (T10).
- **A wake that finds nothing writes nothing.** `buildRequest()` returning false leaves `state.json`
  alone, so a null-filename event raised by the flusher's own save cannot feed itself. That is a
  property the suite must hold ([§ 7](#7-tests-each-able-to-fail) T7), not an assumption.
- **When the watch is unavailable.** `fs.watch` throws or emits `error` when the platform cannot
  watch — reachable in ordinary use: an exhausted inotify watch limit on a developer machine, and a
  spool on a network file system, which the same documentation calls *"unreliable, and in some cases
  impossible"*. The flusher logs it once, counts `spool_watch_unavailable`, and runs on the timer.
- **When the watch is up and silent.** The same documentation's *Inodes* caveat: a watched directory
  deleted and recreated keeps a watch on the old inode. So the timer pass counts `flush_wake_missed`
  when it builds a request holding an activity line that no wake announced, while the watcher reports
  itself up and the lane was free to send — and only for a line stamped (the spool line's own `t`)
  after the watcher started and more than two seconds before the pass. Those two conditions leave out
  the healthy cases: the backlog a starting flusher sends, and a timer pass that reads a line a moment
  before its queued watch callback runs. Both counters ride the heartbeat like every other, and the drill-down's
  reporter-counters block shows them; neither raises a badge.

### 4.4 The server side, in detail

**The fold's wake** — a new `App\Fold\FoldWake`, two methods:

- `listen()`, called by `FoldCommand::handle()` **only on the unbounded loop**: unlink a stale socket
  file, bind a Unix datagram socket at `storage/framework/fold-wake.sock`. The daemon is one process
  under `flock -n` (`bin/supervision.sh`); `--once` and `--max-passes` run without that lock — the
  suite and an operator's diagnostic both use them — so they never bind, and cannot take the path
  from a running daemon.
- `wait(int $ms)`, replacing `usleep(1_000_000)`: `stream_select` on the socket for up to `$ms`, then
  read every queued datagram before returning, so a burst of signals is one wake.
- `signal()`, static, called by `IngestPipeline` after `BatchWriter::write()` has returned an accepted
  batch — **after the commit**, because a wake that beats the commit finds nothing and puts the fold
  back to sleep for a second. A non-blocking one-byte send; every failure is swallowed, and each has a
  route and an existing observable: no socket file because the fold is not running (fleet health
  already reads `fold: stalled`), and a full receive buffer because the fold is busy (it is looping
  without sleeping, so it needs no wake).

`udg` is in this host's PHP stream transports (`php -r 'echo implode(",", stream_get_transports());'`).
`BatchWriter` is the only inserter into `events` (`EventsHaveOneWriterTest`), so one call site covers
every event.

**The outbox's commit-order gate** — in `Outbox::transaction()`, immediately before the one `INSERT`:

```sql
SELECT name FROM plane_state WHERE name = 'feed_outbox_gate' FOR UPDATE
```

on a row a migration inserts once, with a value for `plane_state.at`, which is `NOT NULL`. The
transaction's remaining statements are the `INSERT` and the `COMMIT`, so the lock is held for those
two round trips and released by the commit. **A select that returns no row throws**, and the
transaction rolls back: a locking read of an absent row serializes nobody, so a store restored
without the row — or a test database that skipped the migration — would otherwise run with the gate
silently off.

*Why it is safe.* A writer is assigned its ids only after it holds the gate, and the previous holder
released the gate by committing or rolling back. So every id below a committed id is itself committed
or was rolled back and will never appear; a read of `id > cursor ORDER BY id`, in any snapshot, sees a
prefix, and a stream's cursor cannot pass a row that is still to become visible. No stamp, no `now()`
and no second host's clock is in the argument — which is D2 § 6.5's argument for `events` under the
seat lock, word for word, applied to the one table that still used a lag.

*Why it cannot deadlock.* The gate is the last lock any writer takes, and its holder needs nothing
further that a waiter holds: an append to `feed_outbox` and a commit.

*What it costs.* One primary-key read per transaction that publishes, and writers that publish at the
same instant wait for each other's insert and commit. A writer frozen while holding the gate — it
has to freeze inside those two round trips — blocks every other publisher until its connection ends;
the waiters fail at the store's lock-wait timeout and the fold counts that as contention, not as a
poison event (`Fold::contended()`). **Nothing in this tree bounds that wait**: the ingest pins an
idle-transaction timeout on its own session only (`IngestPipeline::boundTheWriteSession()`), and the
ingest never publishes. It is a loud stall in place of today's silent loss — the lag never defended a
writer that held its id longer than two seconds (`VisiblePrefix`'s own header) — and it is rare enough
that this plan adds no session bound for it.

*What it deletes.* `Outbox::VISIBILITY_LAG_S`; `VisiblePrefix`'s hold arithmetic (`boundary()`
becomes `MAX(id)`, `after()` a plain range read); the sweeper's stall watch
(`VisiblePrefix::countStalled()`, `Sweep.php`); the counters `feed_prefix_future` and
`feed_outbox_boundary_stalled`; D2 § 6.1's requirement that app hosts' clocks agree inside the lag;
and the lag term in `FeedReloadCommand`'s wait. `feed_outbox` has one insert site
(`grep -rn "feed_outbox')" server/app | grep insert`), so the gate has one home.

---

## 5. The new field `purpose` and the new member `step`

### 5.1 The field `purpose` — seat to site

| | |
|---|---|
| Source | `PreToolUse` for `Bash`: `tool_input.description` — the harness's own one-line statement of what the command does. D1 § 6.0's fact table records the key **MEASURED** for `Bash` |
| Wire | `tool.start.data.purpose` — string, nullable, ≤ 120 B (`K.TITLE_CAP`, D1 § 7.4's title cap reused); and `purpose_truncated`, bool, on the model of `descriptor_truncated` |
| Store | `calls.purpose VARCHAR(120) NULL`, written by `Projector::toolStart()` beside `descriptor` |
| When the key is absent | `purpose` is `null` and **nothing is counted under `payload_key_missing.*`**: every member of that family raises `harness_contract_moved` (`DEGRADED` in the reporter), and a `Bash` call with no description is an ordinary call, not a moved contract. What would show a harness that stopped sending the key is a D1 § 9.4 predicate, `bash_description_present`, both branches counted — the existing alarm for a fact that goes silently constant |
| Other tools | `null`. `Agent` and `Task` already send their description as `subagent.spawn.title`; no other allowlisted tool has one. `PowerShell` appears in the tool mix and is not on D1 § 7.1's allowlist at all — whether it carries a description is **unverified** and it is left out |

### 5.2 The member `step` — the latest step, derived on every recompute

`step` is a new nullable member of the seat object (D2 § 8.2.1), version-bearing, beside `action`:

| Member | Type | From |
|---|---|---|
| `step.tool_name` | string | the step call's `calls.tool_name` |
| `step.purpose` | string, nullable, ≤ 120 B | the step call's `calls.purpose` |
| `step.file` | string, nullable, ≤ 64 B | for `Read`, `Write` and `Edit`: the last path segment of the call's stored descriptor; `null` when there is none, when it holds a redaction mark, or when it is longer than the bound. Computed at read from the stored descriptor — no column |
| `step.open` | bool | whether the step call is still open (`closed_at IS NULL`) |
| `step.turn_open` | bool | `sessions.turn_open` of the step call's **own** session |
| `step.asked` | bool | whether an unresolved `attention_requests` row of the seat carries the step call's `call_id` |

**The rule.** The step is the seat's newest `calls` row, by `(opened_at, id)`, that meets all three:

1. it is the main agent's and not a dispatch: `agent_scope` is not `subagent`, tested null-safely,
   and `is_dispatch` is 0;
2. it began at or after the seat's newest prompt: `opened_at` ≥ the greatest
   `sessions.turn_started_at` over **all** the seat's sessions. A seat with no recorded prompt has no
   step. **Amended by [§ 16](#16-amendment-a-prompt-inside-a-running-turn-keeps-the-step): the bound
   becomes the prompt that *opened* the newest turn, so a prompt arriving inside a running turn no
   longer moves it;**
3. its session has not ended since it began: the session's `ended_at` is null, **or earlier than the
   call's `opened_at`**. The second half is what keeps a resumed session's steps: the fold leaves
   `ended_at` set on a session that ended by exit and is then resumed under the same id, and a plain
   `ended_at IS NULL` would hide every command it runs afterwards.

Both times compared in 2 and 3 are the seat's own event times, so no clock other than the seat's
enters the rule.

**What the server holds: one pointer.** `seat_state.step_call_ref`, on the exact model of
`longest_call_ref`: `StateRecompute::writeDerivedColumns()` writes it beside `current_call_ref` on
every recompute, `mezzanine:rebuild` nulls it and the next recompute re-derives it, and
`At10RebuildEqualsFoldTest` treats it as it treats the other two pointers — the id is not compared,
the row it names is. `SeatFacts` reads the row by that id and the two joined facts (`turn_open`,
`asked`). **There is no edge table and no guard column**: nothing is written when a prompt arrives or
a session ends; the next recompute simply finds a different answer. Out-of-order batches therefore
converge exactly where the `calls` and `sessions` projections already do, and no further: D2 § 6.5
lists *a `tool.start` older than a session close* as a case that does not converge, and the step
inherits that case rather than claiming it away.

**What that rule does, case by case:**

| What happened | The step |
|---|---|
| a main-agent command starts | becomes that call |
| the command finishes; the turn ends (`tool.end`, `turn.end`) | unchanged — `step.open` and `step.turn_open` say which it is |
| the seat is prompted, in **any** of its sessions | none, until a command starts |
| the step's session ends — `/clear`, exit, or the reporter's silence close after 90 minutes | none |
| the harness is killed with no `session.end`, and a new one is started and prompted | none — the new prompt is newer than the dead session's call. Until that prompt the dead session's step shows as *Last:* if its turn had closed, and as *Now:*-form if it died mid-turn, with the seat `working` on the same evidence. Nothing closes that turn early: quiescence needs 900 s with no receipts and the flusher is still sending heartbeats, so the bound is the next prompt or the reporter's 90-minute silence close |
| a session is resumed under its old id and runs a command | that call, with `turn_open` true once its prompt folds |
| the seat goes offline and returns in the same session | **kept, undrawn.** The offline close stamps the session's end one millisecond after its newest *applied* event time (`Sweep::quiesce()`), and `Projector::toolStart()` does not move that time, so a command begun after the prompt is normally newer than the end and condition 3 keeps it. No character is drawn while offline, so nothing shows; once the seat is live again the step reads *Last:* until a prompt or a command, and the next command reopens the session and reads *Now:*-form |
| a gap of more than 900 s with no receipts, mid-turn | quiescence closes the turn **and every open call**, so `step.open` and `step.turn_open` are both false: a command that outlasts the gap reads *Last:* from then until the next command starts, which reads *Now:*-form. Stated as a cost; nothing is added for it |

**The cost of rule 2, stated.** A prompt in one terminal clears the other terminal's step, **running
or finished**, until either terminal starts another command. The alternative — bounding on the step's
own session's prompt — is what drew a dead or idle session's step as current work while another
session of the seat was the one working. In the measured six hours no turn was cut this way
([§ 1.1](#11-what-the-bubble-shows-today)).

**A turn continued by a `Stop` hook — not established, and what shows then.** The harness
documentation lists what fires `UserPromptSubmit` besides a typed prompt (a scheduled task, a
background subagent reporting back, a message from another session) and says a blocking `Stop` hook
*"prevents Claude from stopping, continues the conversation"*; it does not say that continuation
fires `UserPromptSubmit`, and every `Stop` this repository has captured carries
`stop_hook_active: false` (D1 § 6's *Harness facts* table, the `Stop` row; the payloads are in
D1 § 17), so no capture shows one. If it does not fire: the reporter has
already sent `turn.end`, the step is kept (the newest prompt has not moved), each command reads
*Now:*-form while it runs, and between commands the line reads *Last:* for the length of the gap. If
it does fire, the step clears and the next command sets it. Neither is wrong for long; which one
happens is unverified.

**What the query costs — measured, and the index it needs.** The recompute runs on every fold of a
seat and for every seat on each sweeper pass (15 s). On the sandbox store (`calls` holds some 450
thousand rows, the largest seat some 90 thousand — `SELECT seat_ref, COUNT(*) FROM calls GROUP BY
seat_ref`), `EXPLAIN` of the rule against today's indexes reads the seat's whole history through
`ix_recent` or `uq_call` with a filesort, because no index orders a seat's calls by `opened_at`; run
read-only, it took 1.1 to 1.7 seconds on each of the five seats with the longest histories and 2 to 210
milliseconds on the other nine that draw a character (`m/snap2.php`). That is not acceptable on a 15-second pass, so **B1 adds
`ix_step (seat_ref, opened_at)` to `calls`**. **The prompt time is read first and bound as a value**: one statement reads
`MAX(turn_started_at)` over the seat's sessions (returning no step when it is null), and the second
takes it as a parameter. Written as an inline subquery the same read still names `ix_step` but ranges
on `seat_ref` alone and walks the seat's whole history when no call qualifies — the third review
measured 90,000 rows read against 0 on a scratch copy of this engine version. With the value bound,
condition 2 is an index range and the order is
the index's own, so the read walks back from the newest call and stops at the first match; what it
can touch is bounded by the calls since the seat's newest prompt — at most 137 for any seat at the
snapshot, and at worst the calls of one turn's helpers when the main agent has run nothing since
(the largest session in 24 hours held 4,393 calls). **The migration** adds the index with `ALGORITHM=INPLACE, LOCK=NONE` written in the SQL,
as `2026_09_14_000100_add_purge_retention_indexes.php` does, and as a statement of its own — not
folded into the `INSTANT` column adds. `bin/deploy.sh` migrates before it restarts the daemons, so the
old fold may be writing `calls` while the index builds, and `LOCK=NONE` is what permits that. It adds
an index and replaces none: the drill-down's timeline still reads `ix_recent`. **Measured by the
third review, not here:** on a scratch copy of this engine version with the index in place, the
bound-value read touched no row when no call qualified, and the build took 3.5 seconds on some 210
thousand synthetic rows. **Not verified:** either figure on the sandbox's own 450 thousand rows or
under its real writes — the index does not exist there and nothing was written there. T41 holds the
first.

**Can retention drop the pointed row?** `Purge` deletes a `calls` row `RETENTION_DAYS` (14) after it
closed. For the pointer to outlive its row the call must still satisfy the rule fourteen days after
closing: no prompt on the seat since, and its session not ended since. The reporter's silence close
stamps `ended_at` with the time of the close, on a resumed session as on any other
(`Projector::sessionEnd()` refuses only an event older than the stored close), so a quiet session's
step clears at 90 minutes. The one session that gets no silence close is one waiting on a person:
its step can stand until the row is purged, on a desk that reads `blocked` the whole time. Then the
next recompute (≤ 15 s) derives null, and until it runs `SeatFacts` reads a missing row as no step,
exactly as it reads `current_call_ref`. No guard is added for it.

**How short calls stay readable.** The text changes only when the *next* step starts, never when a
call ends: measured, that is a median of 8.5 seconds on the desk and under one second for 49 of
3,110 steps ([§ 1.1](#11-what-the-bubble-shows-today)). Two steps that start inside one fold window
show the later one, and the earlier is not drawn at all — it is in the drill-down's call history, and
the bubble holds no timer to stretch it (D3 § 5.1 rule 6).

**On deploy day** every seat's pointer is null until its next recompute, which the sweeper runs for
every seat within one pass — so idle desks gain their *Last:* line within seconds of the migration,
with no backfill step.

### 5.3 What may appear in `purpose`, and how it is redacted

It is free text a model wrote about a command, so it can hold anything the model chose to mention: a
file or directory name, a repository or project name, a host name, a ticket number, a person's name
and — if the model paraphrased the command badly — a credential. That is the same class as two fields
that already leave a seat under `descriptors: "full"`: a dispatch's `title` (D1 § 6.7) and a to-do's
`title` (D1 § 6.16).

It gets the treatment those get, through the same function and **no new or loosened rule**:
`sanitize(description, K.TITLE_CAP)` — every rule of D1 § 7.3 in its stated order, then § 7.4's byte
truncation, counted by `countSanitizer()` like a descriptor. It is built from one allowlisted key of
one allowlisted tool, so D1 § 7.1's layer-1 property holds: a tool with no row sends no `purpose`.

What that function does to ordinary descriptions, run on the tree's own `sanitize()` at the 120-byte
cap (`node -e 'const r=require("./fleet-reporter/fleet-reporter.js"); console.log(r.sanitize("<text>",120).text)'`):

| Description | Leaves the seat as |
|---|---|
| Run the export tests | Run the export tests |
| Run the auth tests | Run the auth ‹redacted› |
| Check token expiry handling | Check token ‹redacted› handling |
| Fix password reset flow | Fix password ‹redacted› flow |
| Ping build.example.com as a@b.org | Ping ‹redacted:host› as ‹redacted:email› |
| Restart db-prod-01 | Restart db-prod-01 — **unchanged** |
| Ask Jane Doe at Acme Corp | Ask Jane Doe at Acme Corp — **unchanged** |
| Log in to staging with hunter2 | Log in to staging with hunter2 — **unchanged** |

Two costs, both kept. **It over-redacts**: rule 4's keyword clause takes the word after `auth`,
`token` or `password`, because the same clause is what catches `password hunter2`. The rule is not
loosened; a marked purpose is not drawn ([§ 3.3](#33-the-step--what-the-latest-command-is-for)) and
the first four rows above join D1 § 7.5's fixtures so the behaviour is pinned rather than discovered.
**It under-redacts**: a host name with no dot, a personal, company or project name, and a secret
written as plain prose with no keyword beside it all pass. Dispatch titles pass through the same
function with the same two properties today. [§ 11](#11-operator-decisions) item 1 puts exactly this
in front of the operator.

### 5.4 What each `descriptors` level sends

| `descriptors` | `descriptor` (unchanged) | `purpose` |
|---|---|---|
| `"full"`, or absent | the sanitized label | the sanitized description, ≤ 120 B |
| `"paths"` | file paths only | **`null`** — it is free text, like a dispatch title |
| `"none"` | `null` | **`null`** |
| any other value | `null` (a config error builds what `none` builds) | **`null`** |

Every seat uses `"full"` (the operator's ruling of 2026-10-25), so every upgraded seat sends it. The
gate is the one `title` already uses in the `PreToolUse` branch: `mode === 'full'`.

### 5.5 Compatibility

| Pair | What happens |
|---|---|
| **an older reporter, the new server** | the key is absent; D1 § 6.0's *missing vs null* makes it `null`; the bubble falls to the phrase table. Nothing is refused, nothing is counted. This is every seat until it upgrades |
| **the new reporter, an older server** — a seat upgraded before its site is deployed, or a multi-site seat one of whose sites lags | the ingest ignores the unknown `data` key, counts `ignored_unknown_fields` and renders the seat `reporter_ahead` (VERSIONING rule 3, D1 § 12.7). No event is lost. **So the server PR deploys before the reporter update is announced** |
| **the new server, an old browser tab** | `step` is an added member of the seat object, which the client reads by key; an old bundle ignores it and draws today's bubble. `fleet.reload` closes the window (D2 § 8.3) |
| **an older reporter and `step`** | `step` needs nothing new from the seat: it is derived from the `calls` and `sessions` rows that `tool.start`, `turn.start` and `session.end` already write, and every build sends those. Every seat gets a step within one sweeper pass of the server deploying; only `step.purpose` waits for the upgrade |
| **the schema version** | unchanged — an optional field at a known version is additive (VERSIONING § Wire compatibility) |
| **the reporter version** | each reporter PR moves `REPORTER_VERSION` by a minor and `SchemaVersions::CURRENT_REPORTER_VERSION` with it, in the same PR (`bin/reporter-version-guard.py`); both add an `UPDATES.md` row whose touch is `artifact` alone — no hook, no fixture, no start definition, no config key |
| **the message bound** | D2 § 8.3's worst-case delta is 7,383 B against `feed_outbox.message`'s 8,192 B `CHECK`. `step` adds its keys, a tool name of at most 64 B, a purpose of at most 120 B and a file of at most 64 B, the last two doubled at worst by JSON escaping, and three booleans. The second review serialized the worked block with the four-member `step` and reported 7,698 B, and 7,882 B with the purpose and file fully escaped; `turn_open` and `asked` add some 35 B, so roughly 275 B remain in the worst case. Those are **the reviewer's figures and this document's arithmetic, not a measurement**: the worked worst case (D2 § 8.3.2) and § 12's rows are re-measured in the server PR, which `tools/design/verify-fleet-state.py` enforces, and if the re-measure does not fit, `step.file` is the member that goes (the phrase reads *…a file*). The descriptor is deliberately not copied into `step` — at 200 B it would not fit |

### 5.6 The upgrade path for seats

The sandbox's seats report `0.3.0`, `0.6.0`, `0.6.1`, `0.6.6` and `0.8.0`, against a tree at `0.8.0`
(`SELECT reporter_version, COUNT(*) FROM seat_state GROUP BY reporter_version`; the installed artifact
on the sandbox host itself reads `0.6.1` —
`grep -o "^const REPORTER_VERSION = '[^']*'" ~/.local/share/fleet-reporter/fleet-reporter.js`). The
lead is confirmed, and it understates it: most seats are several versions behind.

The path already exists and this plan adds nothing to it: pull the checkout and run
`node fleet-reporter/install.js` with no arguments (`fleet-reporter/INSTALL.md § Upgrading an existing
seat`). A seat several versions behind applies the union of every newer `UPDATES.md` row; for a seat
below `0.5.0` that union includes the installer's `board-identity` step, which runs on every upgrade
and is what makes the seat declare its board user — so **one upgrade is also what un-darkens tier 1
for a seat whose machine holds a board credential**. The update is announced with `UPDATES.md §
Announcing an update`'s template, once, after both reporter PRs have merged, so a seat upgrades once.

---

## 6. Bursts

### 6.1 Many tool calls a second, on one seat

Measured over the trailing hour (`SELECT … FROM batches`, `… FROM events GROUP BY seat_ref,
FLOOR(UNIX_TIMESTAMP(received_at)/60)`): 2,206 batches carrying 5,358 events from 14 seats; the
busiest seat-minute held 71 activity events.

The seat's requests per minute to one site are bounded by construction, whatever the hooks do:

```
wake-driven drains     60000 / K.WAKE_GAP_MS          = 30   (one request each)
timer passes           (60000 / K.FLUSH_MS) × 8 rounds     = 48
health probe           at most                          1
                                                      ───
                                                        79  ≤  RateLimiter::REQUESTS_LIMIT (120 per 60 s)
```

The suite holds that inequality to the two constants, the loop's literal and the server's limit, on
the model of the existing check that `K.SITE_EVENTS_PER_HOUR` equals `RateLimiter::EVENTS_LIMIT`. The
health probe does count against the limit (`IngestController::health()` runs the limiter). A seventh
timer pass and a thirty-first wake falling in one fixed window make 88, still under. A burst of a hundred hooks in
a second is therefore one request of a hundred events, then one more two seconds later. The hourly event
limit is paced by the existing send window (`windowAdmits()`), untouched. If a site answers `429`
anyway, the existing `Retry-After` handling delays the lane — a wake cannot shorten `lane.waitUntil`
— so a flood becomes a delay and never a loss.

### 6.2 Many seats

Event-driven sending cannot raise the number of *events*; it raises the number of *requests* toward
one per event at the limit. On the measured hour that is at most 5,358 requests against 2,206 — about
1.5 a second across the fleet, each smaller than today's. The ceiling is the per-seat bound above
times the seats. What this plan **cannot verify from here** is the web tier's headroom for it: PHP-FPM
workers are also pinned one per open stream (D2 § 8.3, R2), and the check is the pool's own status
counter *max children reached* and the ingest's response time after deploy
([§ 8](#8-acceptance-as-observables) item 10).

On the server, wakes coalesce: the fold reads every queued datagram and runs passes until one applies
nothing, exactly as it does now, so a hundred signals during a pass are one more pass. Streams read
once a tick however many rows arrived. The gate serializes only the insert and commit of writers that
publish at the same instant.

---

## 7. Tests, each able to fail

Each names the mutation that reds it; a test nobody has seen red is not yet a test (canon #9). None
was run for this plan.

| # | Test | Green | Red when |
|---|---|---|---|
| T1 | `fleet-reporter.selftest.py` — purpose is built | a `PreToolUse` for `Bash` with a description emits `purpose` equal to the sanitized text, `purpose_truncated` false | `ALLOWLIST`-side read removed ⇒ `purpose` null |
| T2 | the same — the `descriptors` gate | `"paths"`, `"none"` and a typo each emit `purpose: null` | the `mode === 'full'` gate removed ⇒ the text appears under `"paths"` |
| T3 | sanitizer fixture (D1 § 7.5's table gains one) | a description holding a planted token, an e-mail address and a home path emits none of the three planted strings | `sanitize()` bypassed for `purpose` ⇒ the planted token is in the spool line |
| T4 | the same — the cap | a 400-byte description is ≤ 120 B with `purpose_truncated` true | cap raised or truncation dropped |
| T5 | flusher — a wake sends | with `K.FLUSH_MS` stretched far past the test's length, an appended line is posted to the stub ingest within a second | the watcher removed ⇒ nothing is posted before the test ends |
| T6 | flusher — the gap holds | 200 lines appended over two seconds produce at most three wake-driven requests, and every line arrives exactly once | `K.WAKE_GAP_MS` set to 0 ⇒ the request count exceeds the bound |
| T7 | flusher — no self-wake | with every watch event delivered as a null filename, an idle flusher makes zero writes under `<spool_dir>` between two timer passes | a state save added to an empty drain ⇒ the write count climbs |
| T8 | flusher — a wake respects the backoff | after a stubbed `429` with `Retry-After`, an appended line is not posted before the delay ends | the `waitUntil` check moved after the send |
| T9 | flusher — the watch failing is loud and harmless | with `fs.watch` made to throw, the line still arrives on the timer and `spool_watch_unavailable` is 1 | the catch removed ⇒ the flusher exits |
| T10 | the request-rate inequality of [§ 6.1](#61-many-tool-calls-a-second-on-one-seat), the round count read from the artifact with `install.js`'s own expression | holds for the constants in the tree | `K.WAKE_GAP_MS` quartered ⇒ 169 > 120 |
| T11 | ingest — `purpose` is a declared field | a batch carrying it is accepted and `ignored_unknown_fields` does not move | the `KindRegistry` row removed ⇒ the counter moves |
| T12 | fold and read — `purpose` reaches the wire | a folded `Bash` step's `step.purpose` equals the event's; a `tool.start` without the key gives `null`; `mezzanine:rebuild` reproduces it (AT-D2-10's population) | `Projector::toolStart()` not writing the column |
| T13 | `SeatObjectMatchesTheDocumentTest` and `verify-fleet-state.py` | green with D2 § 8.2.1 amended | the member published and not declared, or the reverse |
| T14 | fold wake | with the wait stretched to 30 s, an accepted batch is folded within a second | `signal()` moved before the commit, or removed ⇒ the fold is still asleep |
| T15 | fold wake — the backstop | with no signal sent, the event is folded after one wait period | the timeout removed from `wait()` ⇒ never folded |
| T16 | AT-D2-25, rewritten for the gate | two writers, the first holding its transaction open after its insert: a stream never delivers the second's row before the first's, and delivers both | the gate statement removed ⇒ the second's row is delivered and the first's never is — the stranded row this test has always minted |
| T17 | the gate — no lag | a committed row is returned by the very next tick read, with the clock advanced by nothing | the old `created_at` predicate left in the read |
| T18 | `EveryOutboxWriterTakesTheGateTest` | every `feed_outbox` insert in `app/` is inside `Outbox::transaction()` | an insert added elsewhere |
| T19 | desk — the headline table | one fixture per row of [§ 3.2](#32-the-headline--first-row-that-has-a-value) and [§ 3.7](#37-worked-bubbles) gives the stated lines | any two rows swapped in the module |
| T20 | desk — no raw command | over every fixture, no bubble line equals or contains `action.descriptor` | the phrase table's `Bash` row replaced by the descriptor |
| T21 | desk — the bubble does not read `action` | a fixture whose `action` is a helper's call and whose `step` is the main agent's draws the step; one with `action` set and `step` null draws no step | the module reading `action` |
| T22 | desk — the prefix reads the step, not the seat | `step.asked: true` with a purpose draws *Asking:*; `asked: false` on a `blocked` seat draws *Now:*-form; `asked: true` with a phrase draws it bare; `open: true` with `open_turn: false` draws *Now:*-form; only `open: false, turn_open: false` draws *Last:* | the prefix read from `open_turn` or `open_calls` ⇒ the resumed-session fixture draws *Last:* on a running command |
| T23 | `TheBubbleSpeaksTheDocumentsStepPhrasesTest` | D3 § 5.1's phrase table equals the module's, both directions, with the built-in plant `TheDrillDownSpeaksTheDocumentsBadgeLinesTest` uses | a phrase edited on one side |
| T24 | desk — four slots | the *everything at once* fixture draws exactly four lines in [§ 3.6](#36-which-lines-get-the-four-slots)'s order, and the bubble's measured height is within D3 § 12's bound | a fifth line admitted ⇒ `SeatFurnitureNeverOverlapsTest` reds |
| T25 | recompute — the step outlives its call | after `tool.start` then `tool.end` for a main-agent `Bash` call, `step` is non-null with `open: false` and `action` is null | the rule selecting `closed_at IS NULL` |
| T26 | recompute — what ends the step | a `turn.start` in the step's session gives `step` null; **so does a `turn.start` in another session of the seat** (two terminals); so does a new session's prompt after the old harness died with no `session.end`; so does `session.end` of the step's session; `turn.end` does not | the bound taken from the step's own session ⇒ the other terminal's and the dead session's step survive |
| T27 | recompute — what is never a step, and what is | a `tool.start` with `agent_scope: "subagent"`, and a dispatch, each leave `step` as it was; a `tool.start` whose `agent_scope` is **null** becomes the step | the scope or the dispatch condition removed; the scope written `agent_scope <> 'subagent'` ⇒ the null-scope call is dropped |
| T28 | recompute — sessions that ended and came back | a session ended by exit, then resumed under the same id: its next command is the step, with `turn_open` true after its prompt, while the seat's `open_turn` is false; a session closed `server_offline` and reopened by its next event has its newest call since the prompt as the step; a call opened **before** a session's end is not a step after it | condition 3 written as `ended_at IS NULL` ⇒ the resumed case is null |
| T29 | the acceptance share ([§ 8](#8-acceptance-as-observables) item 11), as a fixture | a recorded turn of ten steps with gaps folds to a seat whose `step` is non-null at every sampled instant after the first step | the step read from the open call ⇒ null in every gap |
| T40 | recompute alone fills it, and a rebuild reproduces it | a seat whose pointer is null gains its step from one sweeper pass with no new event; `mezzanine:rebuild` over T25–T28's logs gives the same step rows (`At10RebuildEqualsFoldTest`, the pointer listed beside `current_call_ref`) | the pointer written in `Projector` instead of the recompute ⇒ the first half fails |
| T41 | the step read is bounded by its index | on a seat seeded with several thousand calls, more than 100 sessions and **no eligible call since its newest prompt**, `EXPLAIN` of the recompute's read names `ix_step` with a `key_len` covering both columns and no filesort, and the read moves `Handler_read_prev` by a handful of rows | the migration's index dropped; the order written on another column; the prompt time written as an inline subquery ⇒ `key_len` covers `seat_ref` only and the whole history is read |
| T42 | read — `step.asked` | an unresolved request carrying the step's `call_id` gives `true`; one with a null `call_id`, one naming another call, and a resolved one each give `false` | the match made on the session or on `open_calls` |
| T30 | `EveryFixtureSeatMatchesThePublishedSeatObjectTest`, `verify-floor.py` G10 | green with `step` in D2 § 8.2.1, a row for it in D3 § 5.6, and the key on every fixture seat | any one of the three missing |
| T31 | desk — a marked purpose is not drawn | `step.purpose: "Run the auth ‹redacted›"` draws *Running a command* | the mark check removed |
| T32 | sanitizer fixtures — the measured table of [§ 5.3](#53-what-may-appear-in-purpose-and-how-it-is-redacted) | each input gives exactly the output listed, the three unchanged rows included | rule 4's keyword clause loosened ⇒ *Run the auth tests* passes and so does `password hunter2` in the existing fixture |
| T33 | reporter — an absent description is not a moved contract | a `Bash` `PreToolUse` with no description counts no `payload_key_missing.*` and moves the `bash_description_present` predicate's false branch | the read routed through `key()` ⇒ `harness_contract_moved` is raised |
| T34 | `install.selftest.py` — the new artifact stops | `stopBoundMs()` over the tree's `fleet-reporter.js` returns `K.FLUSH_MS + K.REQUEST_MS × 17`, and an upgrade run ends `INSTALLED` with the holder check passing | `laneDrain()`'s loop line reworded in any way ⇒ *NOTHING SENT* |
| T35 | `install.selftest.py` — an already-installed artifact stops | with the previous release's `fleet-reporter.js` installed and its flusher running (`git show d0a8783d150129943df8815b09c809a477adeb7b:fleet-reporter/fleet-reporter.js` — the commit this plan was cut from, pinned so the baseline cannot become E1's own file once E1 merges; if a reporter release lands before E1, E1 re-pins to that release's commit and says so), the upgrade stops it inside the bound and starts the new one | `stopBoundMs()` changed to read a form the old artifact lacks |
| T36 | flusher — a stop during a wake wait | `SIGTERM` sent while a lane waits out `K.WAKE_GAP_MS` ends the process inside one second | the wake wait not registered with `nap()`'s sleepers |
| T37 | the gate — a missing row is loud | with the `plane_state` row deleted, a publishing transaction throws and writes nothing | the null check removed ⇒ two writers interleave as in T16's red |
| T38 | fold wake — `--once` does not bind | with a daemon listening, `mezzanine:fold --once` leaves the socket file's inode unchanged and a later signal still wakes the daemon | `listen()` called before the option check |
| T39 | flusher — `flush_wake_missed` stays at zero when healthy | a flusher started over a backlog, and a timer pass racing a fresh append, each count nothing; a watcher stubbed silent counts one | either exclusion removed |

---

## 8. Acceptance, as observables

1. A `Bash` call with a description, on an upgraded seat at `descriptors: "full"`, shows that
   description in the desk's bubble and in the drill-down; the monitor still shows the command.
2. The same call on a seat at `"paths"` shows *Running a command* and its spool line holds no
   `purpose` text.
3. A seat on an older reporter shows the phrase table's words and never a raw command in its bubble.
4. A seat with three open dispatches shows *3 helpers: …* with their titles.
5. A `blocked` seat whose request names its running command shows *Asking: …*; the same seat with a
   helper running shows the step without the prefix. A session resumed with `--resume` shows its
   running command without *Last:*.
6. `GET /api/ingest/health` reports the new `current_reporter_version`; an upgraded seat's
   `update_required` badge clears on its first batch.
7. The `fleet-reporter-flusher` and `mezzanine-supervision` crontab blocks are byte-identical before
   and after (`crontab -l`), and `crontab -l | grep -c BEGIN` prints what it printed before.
8. `feed_prefix_future` and `feed_outbox_boundary_stalled` are gone from fleet health, and
   `grep -rn VISIBILITY_LAG server/app` prints nothing.
9. **The latency, measured on the sandbox after deploy, on its own seat** (the one seat whose clock is
   the server's): [§ 1.2](#12-how-long-activity-takes-to-reach-the-floor-today)'s query prints a mean
   and a maximum for hook → receipt well under a second outside bursts; `derivation.fold_lag_ms` on
   that seat's object stays in the tens of milliseconds while it works; and a browser open on the
   floor shows the bubble change within about two seconds of the command starting. The first two are
   queries; the third is a person watching, and is the card's own acceptance.
10. After a working day at the new rate, the stream pool's and the site pool's *max children reached*
    counters have not moved, and no seat counts a `429`.
11. **The bubble is there while an agent works.** Re-run [§ 1.1](#11-what-the-bubble-shows-today)'s
    two scripts on the sandbox after B1 and B3 deploy. The share of open-turn time in which a `live`
    seat shows a bubble was at most 72.8 % before (and 53 % for a bubble built from the open call
    alone); with `step` it is the share in which the rule of
    [§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute) finds a step, which
    printed 92.4 %. The snapshot of desks that draw a character and show a bubble printed 4 of 14
    before and predicts 11 of 14. Accept at **90 % or more of open-turn time**, and at every idle
    desk that has run a command since the seat's last prompt **and whose session has not ended**
    showing a *Last:* line. The remainder is a turn's opening seconds before its first command, a
    seat prompted in a second terminal, and an idle terminal past its 90-minute silence close — and
    the document says so. **Measured 2027-01-01 at 88.1 % since deploy; the rule was amended and this
    item is re-run as written — [§ 16.9](#169-how-item-11-is-measured-again).**
12. A seat upgraded with `node fleet-reporter/install.js` ends `INSTALLED`, its lock holder runs the
    new artifact, and no run prints *NOTHING SENT*.

---

## 9. Which documents change

Each in the PR that makes it true ([§ 10](#10-the-build-in-small-prs)).

| Document | Section | Change |
|---|---|---|
| `EVENT-SCHEMA.md` | § 6.5 `tool.start` | two rows: `purpose`, `purpose_truncated` |
| | § 7.1 | the `Bash` row names its second source; the *a seat can send less* paragraph names `purpose` |
| | § 7.5, AT-2 | the RED fixture for a description, and [§ 5.3](#53-what-may-appear-in-purpose-and-how-it-is-redacted)'s measured rows as fixtures |
| | § 3.1 `descriptors` | what `"paths"` and `"none"` drop gains `purpose` |
| | § 9.1 | the *Flush interval* row: 10 s becomes the backstop; the trigger is a spool append. The `stale` arithmetic (60 s heartbeat + 10 s flush) is unchanged, because a heartbeat is not a spool append |
| | § 11.5 | the *Flush trigger* row (the never-built *≥ 50 queued events* leg goes); the two new counters |
| | § 9.4 | the `bash_description_present` predicate |
| | § 12.3 | the *Requests* row: 120 a minute was derived as *20× headroom … only reached by a spin loop* over a 6-a-minute cadence. After E1 a busy seat's ceiling is 79, so the row states that arithmetic and the limit stays 120. `RateLimiter`'s docblock and § 14's *Rate limit, requests* row repeat the old sentence and change with it |
| | § 14, § 15, § 16 | rows for `WAKE_LINGER_MS` and `WAKE_GAP_MS`; the decision and its rejected shapes; the build rows |
| `FLEET-STATE.md` | § 2.1 | the fold row: *woken by the ingest, ≤ 1 s backstop* |
| | § 6.1 | the application-clock row loses its tie to the lag |
| | § 4.6, § 4.9 | the step named as a derived fact with no ceiling of its own, and its three conditions; the merge unchanged |
| | § 6.4 | `calls.purpose` and `ix_step`; `seat_state.step_call_ref` beside `longest_call_ref`; `feed_outbox`'s comment; the gate row in `plane_state` |
| | § 6.5 | `tool.start` writes `calls.purpose`. No projection row for the step — it is not projected — and one sentence that it inherits the *`tool.start` older than a session close* case |
| | § 6.6 | the pointer in the rebuild's reset list |
| | § 7.2 | two counters removed |
| | § 8.2.1, § 8.2.2, § 8.3.2 | the `step` member; the worked objects and their measured sizes |
| | § 11 | a new acceptance test for the step's life (T25–T28, T40) |
| | § 8.3 | the visible-prefix paragraphs are replaced by the gate and its argument; cost (4) becomes *at most one tick* |
| | § 11 AT-D2-25, § 12, § 13 row 47 | the rewritten test; the lag and stall-watch rows removed; the fan-in row's latency cost |
| `FLOOR.md` | § 5.1 | the bubble's row now names `step`, `subagents`, `subagents_open` and `session.project_label` beside `task`. **Rule 2 is rewritten** as [§ 3.1](#31-whether-there-is-a-bubble-at-all) states it: *a bubble with no line to draw is no bubble*, with the sentence that a server-published step ended by a wire event is not the client-held title the rule forbade. Rules 1 and 4 restated over four lines; the headline table, the phrase table, the prefix table and the slot order added; the source word leaves the desk |
| | § 5.2 | the drill-down gains the latest step: tool, purpose as it arrived, file |
| | § 5.6 | the null-render row for `step` (`verify-floor.py` G10 reds on a nullable D2 member without one): *no step line* |
| | § 8.1, and § 12's rows that repeat it | the helper-cap arithmetic. It states a worst-case delta of 7,383 B, 809 B spare, two further helpers fitting and a cap that *could reach* 10, and `verify-floor.py` G3 checks that arithmetic against D2's figures. With `step` the worst case grows, so the rows are recomputed from what B1's serializer prints: by the figures in [§ 5.5](#55-compatibility) one further helper fits, or none with every string fully escaped, and *could reach* becomes 9 or 8. **The cap itself stays 8** and nothing a person sees changes |
| | § 11, § 12, § 13, § 14 | fixtures; the 2-D box's numbers do not move, the 3-D plaque's line clamp does; the decision row, citing decision 13's *never the last title the client held* as amended; item 4's standing instruction (*`task.source` rendered*) superseded for the desk |
| `BOARD-TASK.md` | § 10 | the three conditions' measured state, re-dated, with [§ 1.1](#11-what-the-bubble-shows-today)'s commands |
| `fleet-reporter/UPDATES.md`, `README.md` | the ledger; *Decisions a maintainer should not silently reverse* | two rows; the flush-trigger paragraph |
| `fleet-reporter/INSTALL.md`, the comment above `laneDrain()` | § `holder` and `restart` | one sentence each: the loop line is read by the installer as text and a wake-driven drain is inside the same bound. The comment names `INSTALL-LINUX.md`'s `stop-flusher.js`; it names `install.js` `stopBoundMs()` too |
| `docs/PLAN.md` | § 5 | one sentence: cron supervises and schedules, and carries no agent activity |
| `docs/changelog.d/` | — | one fragment per PR |

---

## 10. The build, in small PRs

Six PRs in two tracks.

| PR | Track | What | Code it touches | Must follow |
|---|---|---|---|---|
| **B1** | bubble | **server: `purpose` stored, `step` derived and published.** `KindRegistry` row, migration (`calls.purpose` and `seat_state.step_call_ref`; `calls` index `ix_step` as its own `ALGORITHM=INPLACE, LOCK=NONE` statement), `Projector::toolStart()` for the purpose only, `StateRecompute::writeDerivedColumns()` for the pointer, `SeatFacts::step()`, `SeatObject`, **`SeatDelta::WIRE_MEMBER`** (a fingerprint key missing from that map never reaches a delta; its guard test reds on it), the rebuild's reset. **It owns four things the suite binds to the member:** D2 § 8.2.1's rows, D3 § 5.6's null-render row, D3 § 8.1's cap arithmetic with its § 12 rows (`verify-floor.py` G3), and the `step` key on every fixture seat (`EveryFixtureSeatMatchesThePublishedSeatObjectTest` holds each fixture seat to the published object, and its own fixture walk is the population — run it red once and fix what it names, rather than trusting a count). T11–T13, T25–T30, T40–T42 | `server/app/{Ingest,Fold,Read,Feed/SeatDelta}`, a migration, fixtures | — |
| **B3** | bubble | **floor: the bubble rule.** `task-bubble.js`, the 2-D painter's and the 3-D plaque's model, the desk list, the drill-down row, D3 § 5.1, fixtures with a non-null `step`. T19–T24, T31 | `server/public/js`, fixtures | **B1** — its fixtures carry `step`, which reds the fixture test until B1 publishes the member |
| **B2** | bubble | **reporter: `purpose` sent.** The `PreToolUse` branch, the predicate, the sanitizer fixtures, version bump, `UPDATES.md` row. T1–T4, T32–T33 | `fleet-reporter/fleet-reporter.js` | B1 **deployed** ([§ 5.5](#55-compatibility)); and E1 or before it, never beside it — one file, one version line |
| **E1** | events | **reporter: the wake.** Watcher, linger, gap, one round per wake, two counters, the loop line untouched, D1 § 9.1, § 11.5, § 12.3, version bump. T5–T10, T34–T36, T39 | `fleet-reporter/fleet-reporter.js`, `install.selftest.py` | — |
| **E2** | events | **server: the fold's wake.** `FoldWake`, `FoldCommand`, `IngestPipeline`, D2 § 2.1. T14–T15, T38 | `server/app/{Fold/FoldWake,Console,Ingest/IngestPipeline}` | — |
| **E3** | events | **server: the outbox gate.** `Outbox`, `VisiblePrefix`, `Sweep`, `FeedReloadCommand`, fleet health, a migration, D2 § 8.3 and its dependants. T16–T18, T37 | `server/app/{Feed,Sweep,Read}`, a migration | — |

**What can truly run in parallel.** By code, three lines of work never touch the same file: the
server's ingest, fold and read (B1, then E2), the feed (E3), and the reporter (E1, then B2). The
floor (B3) waits for B1. So:

- **Wave 1, three builders at once:** B1, E3, E1.
- **Wave 2, as each predecessor merges:** B3 after B1; E2 after B1 (both edit `IngestPipeline`'s
  neighbourhood and `FLEET-STATE.md`); B2 after E1 has merged and B1 has deployed.

**What is not parallel even then: the documents.** B1, E2 and E3 each amend `FLEET-STATE.md`, and B1,
B2 and E1 each amend `EVENT-SCHEMA.md`, in different sections. They merge one at a time, each
rebased on the last, and `tools/design/verify-*.py` runs on each head — two of them green apart
proves nothing about both together.

**Build order with one builder:** B1 → B3 (every desk gains its step on today's reporters) → E3 (two
seconds off every seat, no seat upgraded) → E2 → E1 → B2.

**Then, with no PR:**

- **R1** — deploy to the sandbox (`bin/deploy.sh`); items 7, 8 and 11 of [§ 8](#8-acceptance-as-observables).
- **R2** — announce the reporter update once B2 and E1 have merged; each seat runs the installer
  ([§ 5.6](#56-the-upgrade-path-for-seats); item 12).
- **R3** — the board link, per seat, from [§ 1.1](#11-what-the-bubble-shows-today)'s command: a seat
  that declares nothing after its upgrade has no board credential on its machine; a seat counting
  `board_link_unknown_user` waits on [§ 11](#11-operator-decisions) item 3; a mapped seat with no
  card waits on a card being assigned to its board user.

---

## 11. Operator decisions

Each is designed to its recommended default, so none blocks the build.

**1. The `Bash` description leaves the seat (privacy).** Under `descriptors: "full"` every command's
one-line description is sent, redacted and cut to 120 bytes.
- *(A) Send it under `"full"`* — the bubble reads *Run the export tests* where it read
  `Bash: cd ~/…/app && composer test -- --filter Export`. **What the redaction removes:** tokens with
  a known prefix, a word that follows `password`, `token`, `secret`, `key` or `auth`, e-mail
  addresses, IP addresses, and host names that have a dot and a common ending
  (`build.example.com`). **What it does not remove**, each run through the tree's redactor and seen
  to pass unchanged ([§ 5.3](#53-what-may-appear-in-purpose-and-how-it-is-redacted)): a host name
  with no dot (`db-prod-01`); a person's name (`Jane Doe`); a company or project name (`Acme Corp`);
  and a password written in a plain sentence with no keyword beside it (*Log in to staging with
  hunter2*). The command line itself already leaves the seat under `"full"` with the same gaps.
- *(B) A separate opt-in key* — nothing new is sent until a seat sets it; every bubble reads *Running
  a command* until then, and it contradicts the standing rule that no update asks a seat to opt in.
- **Recommended and designed: (A).** It is the same class of text as the subagent titles and to-do
  titles every seat already sends, through the same redaction, with the gaps above.

**2. Where "the project it is in" comes from (product).** No session on this fleet reports a project,
because every agent starts in its home directory and that label is suppressed by rule.
- *(A) Show the session's label when there is one, and let the room name the project otherwise* —
  **under this default no desk on this fleet shows a project line today**: none of the sessions
  started in the trailing day carries a label. The card asks for the project by name, and (A)
  delivers it only for an agent started inside a project directory — one started inside a checkout
  named `reports` shows *in reports*; a desk in the room *Reports* shows nothing more than the room's
  plaque. Nothing new is sent.
- *(B) A project name set once per seat at install* — every bubble can end *in reports*; it costs a
  config key and an installer question on every seat, and it repeats what the room's plaque says.
- *(C) Derive it from the files and directories each command touches* — follows an agent that moves
  between repositories; it sends a directory name with every call and needs path parsing in the hook.
- **Recommended and designed: (A)**, because the room already names the project and the bubble has
  four lines. It leaves this part of the card unmet on every desk until agents start inside project
  directories; choose (B) if the word should be in every bubble.

**3. Which boards the site reads (privacy and product).** Two seats declare a board user the site
refuses, because that user is on no board in `BOARD_IDS`.
- *(A) Add their boards to `BOARD_IDS`* — those desks show their cards; those boards' card titles
  become visible to everyone who can see the floor, and the read token must be able to read them.
- *(B) Leave it* — those desks never show a board card and fall to the step and helpers lines.
- **Recommended: (A) for every board whose card titles the floor's viewers may see.** It is a
  configuration change the operator makes; nothing in this plan depends on it.

**4. The board card is read on a one-minute schedule (product) — answered.** card#15489's two seconds are for
agent activity; a card assigned on the board reaches a desk at the next poll. The operator chose a poll
every minute, on the condition that it burdens neither the agents nor the server; `BOARD-TASK.md § 3.2`
and `§ 6.7` own how the poll meets that. The alternatives were a five-minute poll, and the board notifying
the site — a webhook receiver, a secret to provision on the board and a design of its own.

**For the operator to know — not a decision.** Two things a person will see that follow from the
rule and are not choices this plan offers:
- **An idle desk's *Last:* line ends 90 minutes after the terminal was last used.** The reporter
  closes a silent session then, and the step goes with its session. Example: an agent finishes at
  09:00 and nobody touches the terminal; the desk reads *Last: Run the export tests* until 10:30 and
  shows only its card, or no bubble, after that.
- **A seat running two terminals shows the step of whichever was prompted last.** Example: terminal
  A is running a long command; a prompt typed in terminal B clears A's line until either terminal
  starts its next command.

---

## 12. Out of scope, named

- **Retiring tier 3 from `task`.** With the bubble no longer reading it, the telemetry tier serves
  the drill-down and the desk list only. Removing it narrows a published member set, and what reads
  the seat object outside this tree could not be checked from here — that is the condition to settle
  first, with the owner of each consumer.
- **A board-link column on the Agents page.** The reason a desk has no card is readable today only by
  [§ 1.1](#11-what-the-bubble-shows-today)'s query and the seat's detail counters.
- **A helper's own current step** on the helpers line. The wire has the join (`parent_call_id`); the
  line has no room.
- **A wake that also derives the to-do title** ([§ 4.2](#42-the-timers-that-remain-and-why-each-is-a-timer)).
- **Naming the call on `attention.request` when several are open**, which is what would let *Asking:*
  survive a running helper ([§ 3.3](#33-the-step--what-the-latest-command-is-for)).
- **A resumed session never counts as an open turn.** `SeatFacts::for()` requires `ended_at IS NULL`
  and the fold does not reopen a session that ended by exit, so a resumed session's seat is not
  `working` between its commands. That is an existing defect of the activity state, reported by the
  second review and carded separately by the maintainer. **This plan does not depend on its fix**:
  the prefix reads `step.open` and the step's own `sessions.turn_open`, which `turnStart()` sets on a
  resumed session too.
- **A session bound on the gate's holders** ([§ 4.4](#44-the-server-side-in-detail)).
- **`PowerShell`'s description**, until one captured payload shows the key.
- **The stream tick as a subscription** (D2 § 13 row 47).

---

## 13. What could falsify it, and what is left undefended

- **The description is not what the model was asked for.** The plan assumes it is a short statement of
  intent. If a harness build stops sending the key, `purpose` is null and the phrase table answers —
  a label lost, never an event lost; the `bash_description_present` predicate going constant is what
  shows it ([§ 5.1](#51-the-field-purpose--seat-to-site)), and deliberately not a
  `payload_key_missing.*` counter.
- **The step's share is a prediction.** 92.4 % is the share of open-turn time in which the rule of
  [§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute) finds a step,
  computed from six hours of `events` and `calls`; it was not observed on a desk. [§ 8](#8-acceptance-as-observables) item 11 is the measurement that confirms or falsifies it.
  Turns were closed by the session's next boundary event, and 292 of 670 had no `turn.end` — so a
  turn here is what the plane holds open. The script does not apply condition 3 (a session's end
  falls inside no turn it measures).
- **Two terminals on one seat.** The rule gives the bubble to whichever session was prompted last.
  The measured window held no such turn; a seat that works that way all day would see its step
  cleared at every prompt in the other terminal, and item 11's share on that seat is what would show
  it.
- **The step read without its index.** Measured at over a second per seat on the largest seats, on a
  15-second pass. T41 is the check; a deploy whose migration did not build `ix_step` shows as a
  sweeper pass that overruns.
- **A redaction mark hides a useful purpose.** Every description that mentions auth, a token or a
  password falls to the phrase. That is the price of not loosening the rule; how often it happens is
  unmeasured, because no purpose has been sent yet.
- **`fs.watch` on Windows and macOS seats.** Supported by Node on both, exercised on neither for this
  plan. If it misfires there, `flush_wake_missed` climbs on those seats and they run at ten seconds;
  T5–T9 must run on each OS the installer supports before R2.
- **The gate's argument is an argument.** It was reasoned from InnoDB's row-lock and auto-increment
  behaviour and from D2 § 6.5's precedent, and not run. T16 is the test that would falsify it; E3 does
  not merge on reasoning alone.
- **The web workers and the fold on different accounts or hosts.** On the sandbox they are one account
  on one host (`ps -eo user,args | grep -E "[p]hp-fpm|mezzanine:fold"`). Split, the socket is
  unreachable or unwritable and every signal fails into the 1 s backstop, silently — correct, and a
  second slower than designed. A production layout that splits them needs the socket's directory and
  mode decided then.
- **A seat that is one of many on one account** (card#13118) has its spool inside the first seat's,
  under `seats/`. The watch is non-recursive, so the first seat's flusher is not woken by a further
  seat's lines, and each further seat's flusher watches its own directory.
- **Not defended: two faults at once** — a lost wake *and* a dead timer. Each single fault has its row
  above. A gate holder frozen between its insert and its commit is one fault, and it is stated in
  [§ 4.4](#44-the-server-side-in-detail) with nothing bounding it.
- **Not defended: a description that leaks through the redactor.** D1 § 7 does not claim the rules
  catch every secret, for any field; the control for a seat that cannot accept that is `"paths"`.

---

## 14. Across the boundary (canon #7)

| Hop | Who declares | Who checks | What neither end can verify alone |
|---|---|---|---|
| seat → site: `purpose` | the seat declares the text and that it was redacted at source | the ingest checks type and length (D1 § 12.1); it cannot check redaction | that the description held no secret the rules miss |
| seat → site: timing | the seat promises nothing about latency | the site sees `received_at − event_time`, which is latency plus the seat's clock skew | hook-to-receipt latency on any seat whose clock is not the server's — only the sandbox's own seat measures it |
| ingest → fold: the wake | the ingest sends best-effort and declares nothing | the fold checks nothing; its timeout is the guarantee | whether a given wake arrived — only `fold_lag_ms` in aggregate |
| fold → stream: order | every writer declares, by taking the gate, that its ids commit in order | the stream relies on it and checks nothing; T18 checks the writers | a writer added outside `Outbox::transaction()` in another codebase sharing the store — there is none, and the one database login makes one possible |
| site → board | D4, unchanged | D4, unchanged | whether a seat's undeclared state is a missing credential or a skipped installer step — only the seat's own installer output says |

---

## 15. What was validated, and what was not

**Read at the source for this plan:** `StateRecompute::task()` and `taskTier3()`; `BoardPoll`,
`LinkPass`, `CandidateRead`; `SchemaVersions`; `SeatObject::build()`, `SeatFacts::action()` and
`openSubagents()`; `FoldCommand`, `Fold`'s header; `Outbox`, `VisiblePrefix`, `FeedStream`;
`RateLimiter`'s constants; `bin/supervision.sh`, `routes/console.php` and the live crontab; the
reporter's `ALLOWLIST`, `buildDescriptor()`, `projectLabel()`, the `PreToolUse` branch,
`makeEmitter()`, `hookMain()`, `flusherMain()`'s loops and `laneDrain()`; `task-bubble.js`,
`wire/task.js`; D1 §§ 5, 6.5, 6.12, 7.1–7.3, 9.1, 11.1; D2 §§ 4.9, 8.3 and its § 12 and § 13 rows;
D3 § 5.1; D4 §§ 4, 6.6, 10; `UPDATES.md`, `INSTALL.md`'s upgrade, `board-identity` and `descriptors`
sections. The Node.js `fs.watch` caveats were read from the v22 documentation through a fetch tool
that returns excerpts, not the page.

**Measured, read-only, on the sandbox:** every figure in [§ 1](#1-the-problem-in-the-products-terms)
and [§ 6](#6-bursts), by the commands beside them. The open-turn shares and the two snapshots of
[§ 1.1](#11-what-the-bubble-shows-today) came from two scratch scripts run through
`php artisan tinker`, not committed, and this is what each computes so a reader can rebuild it:

- **`m/share.php`** — over six hours: every `turn.start`, `turn.end` and `session.end` in `events`,
  ordered by session and `event_time`; a turn is a `turn.start` to that session's next such event.
  Against each turn, the union of `calls` intervals (`opened_at` to `closed_at`) in the same session,
  three ways: all calls; calls with `agent_scope` not `subagent` and `is_dispatch` false; and the span
  from the first such call's start to the turn's end. Shares are of summed turn time. Percentiles are
  of those calls' lengths and of the gap from each one's start to the next one's start.
- **`m/share2.php`** — the same turns, with the rule of [§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute)
  applied per seat: each turn is split at every `turn.start` of **any** session of its seat, and each
  piece counts from the first main-agent non-dispatch call of the seat that begins inside it. It also
  prints how many turns were split.
- **`m/snap2.php`** — one instant: for every unretired seat whose `render_state` draws a character,
  *before* is `task_source IS NOT NULL`; *after* is a `board_card` or `todo` task, or an open
  dispatch, or a step by the rule's own three conditions, run as the SQL the recompute would run.
- **`m/explain.php`** — `EXPLAIN` and one timed run of that SQL on the largest and smallest seats,
  against today's indexes.

**Run for the second revision:** the three scripts above; `SHOW INDEX` on `calls` and `sessions`;
every finding of the second review, read against `SeatFacts`, `Projector::sessionRef()`,
`Projector::turnStart()`, `Sweep`, `Purge`, `SeatDelta`, `At10RebuildEqualsFoldTest`, the reporter's
`Notification` branch and `FLOOR.md` § 8.1 — all found true. The harness's hooks reference was read
through the same excerpting fetch tool for the `Stop` and `UserPromptSubmit` sections.

**Run for the first revision:** the tree's own `sanitize()` over the eight descriptions of
[§ 5.3](#53-what-may-appear-in-purpose-and-how-it-is-redacted); `install.js` `stopBoundMs()` and
`laneDrain()`'s loop line, read; every finding of the first review, read against the code it cites.

**Not validated:** no test, selftest, verifier or browser was run; no code was written, so every
budget in [§ 4.1](#41-step-by-step-with-the-budget-and-what-a-lost-notification-costs) is arithmetic;
the ingest's real response time and the PHP-FPM pools' headroom; `fs.watch` on Windows and macOS; the
gate under a real concurrent load; whether any reader outside this repository depends on
`task.source: "telemetry"`; why the seats at `0.5.0` or later that declare nothing do so; the 8,192-byte
message bound with `step` added (the figures in [§ 5.5](#55-compatibility) are the second reviewer's,
not re-run here); the step read with `ix_step` in place and what building that index costs, on the sandbox's own data (the
third review measured both on a synthetic copy); whether a
`Stop` hook's continuation fires `UserPromptSubmit`; how often a real description carries a redaction mark; the store's
global lock-wait and idle-transaction settings.

---

## 16. Amendment: a prompt inside a running turn keeps the step

**What this section is.** An amendment to the step rule of
[§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute), decided by the operator on
2027-01-02 (option A of registry item `opq-1798786907-809d`, recorded as the *Operator decision*
comment on card#15488): *"A prompt that arrives while a turn is already running keeps the current step
instead of clearing it. The change goes to a designer first, then a builder, and the acceptance test is
run again unchanged after a few days of use."* It supersedes rule 2 of § 5.2, the third row of
§ 5.2's case table, *the cost of rule 2, stated*, and the second bullet of
[§ 11](#11-operator-decisions)'s *For the operator to know*. Like the rest of this file it owns no
rule: the rule lands in `FLEET-STATE.md` § 4.11 with the build PR
([§ 16.8](#168-which-documents-the-change-makes-wrong)). **Nothing was built or run when this section was
designed** except the read-only commands beside each figure; what the build then ran is at the end of
[§ 16.11](#1611-what-was-validated-for-this-section-and-what-was-not).

### 16.1 The problem, and the evidence it is real

A desk's bubble loses its step line while the agent is still working. § 8 item 11 asks for a step in
90 % or more of open-turn time; measured since the floor half deployed it is 88.1 % (card#15488
comments 24909 and 25111, 24 Dec 07:00Z to 1 Jan 03:38Z, read-only). Comment 25111 classified every
turn with no `turn.end` and found that in 12,838 of 12,876 another prompt had arrived while the turn
was still running — on the one seat that counts it, 145 of 165 prompts were the harness's own (98
helper reports, 47 channel events) — and that the pieces of a turn after such a prompt hold 30.0 of
the 50.4 uncovered hours. Those figures are that comment's; its scripts were scratch and were **not
re-run here**.

The mechanism, read on `origin/dev` at `f554d526`:

| Step | Code | What it does |
|---|---|---|
| 1 | `fleet-reporter/fleet-reporter.js` `onUserPromptSubmit()` | emits `turn.start` for **every** `UserPromptSubmit`. It classifies the prompt (`harnessPromptKind()`: `helper_report`, `channel_event`, `helper_handback`, `session_message`, or a person's) and sends nothing of the answer on the wire — only the `prompt_from_harness` predicate's counts ride the heartbeat. It also does not look at whether a turn is open (`ix.turns`), and overwrites that record |
| 2 | `server/app/Fold/Projector.php` `turnStart()` | writes `sessions.turn_started_at := event_time` for every `turn.start` not older than the stored one, and sets `turn_open`. It never asks whether `turn_open` was already true |
| 3 | `server/app/Fold/StateRecompute.php` `stepCall()` | reads `MAX(sessions.turn_started_at)` over the seat's sessions and takes only calls with `opened_at` at or after it |

So every prompt is treated as the start of a turn, and the command the agent ran — or is still
running — before a helper's report falls behind the bound. The bubble then has no step until the next
main-agent command starts.

### 16.2 The rule

**The step's lower bound becomes the prompt that opened the seat's newest turn.** A prompt that
arrives in a session whose turn is running continues that turn and moves nothing; a prompt that
arrives in a session whose turn has ended, or that has never had one, opens a turn and moves the
bound, exactly as every prompt does today.

**How the server tells the two apart.** By what it already holds about that session when the
`turn.start` is folded — no new wire field, no reporter change. The first row that matches answers:

| The session's turn record when the `turn.start` is applied | The prompt | Why |
|---|---|---|
| whatever the turn record says: the session's `start_source` is `resume` and it has had no prompt since that start (`turn_started_at` is null or earlier than `started_at`) | **opens** a turn | a resumed session has no turn until its first prompt (D2 § 4.6.1). A harness killed mid-turn leaves `turn_open` true, and without this row the first prompt after the resume would continue a turn that died with the old process |
| `turn_open` is true | **continues** the turn | no `turn.end` and no session end has been folded since the turn opened |
| `turn_open` is false and `turn_close_source` is `server_offline` | **continues** the turn | the only close was the sweeper's own inference that the seat was unreachable (`Sweep::quiesce()`); the seat never said the turn ended. This row is what keeps a rebuild equal to the fold, and it is true only because `sessionEnd()` now takes that mark away when a `session.end` follows ([§ 16.4](#164-rebuild-equals-fold-and-out-of-order-arrival)) |
| `turn_open` is false and `turn_close_source` is `wire` or `session_close`, or the session has no turn record | **opens** a turn | the seat's own `turn.end` (`Stop`, `StopFailure`, a session boundary), or a `session.end` the fold closed the turn under, is in the log |

**What is stored.** One new column, `sessions.turn_opened_at DATETIME(3) NULL`: the `event_time` of
the prompt that opened the session's newest turn. `sessions.turn_started_at` keeps its meaning (the
session's newest prompt): the drill-down's turn narrative and `console_url` are defined as *as of the
newest `turn.start`* (D1 § 6.3, D2 § 6.5) and stay on it.

**The writer — `Projector::turnStart()`**, beside its two existing guards. With `$superseded` as it is
today (the event is older than `last_turn_ended_at`):

```
$resumedUnprompted = $row->start_source === 'resume'
    && ($row->turn_started_at === null || $row->turn_started_at < $row->started_at);

$continues = ! $resumedUnprompted
    && ($row->turn_open || $row->turn_close_source === 'server_offline');

if ($row->turn_opened_at === null
    || (! $superseded && (! $continues || $this->groupIsOlder($e, $row->turn_opened_at, $row)))) {
    $update['turn_opened_at'] = $e->eventTime;
}
```

The first half of the condition is a session with no opener recorded: whatever prompt arrives is the best
opener known, one that arrives after its own turn's end included. The `groupIsOlder()` test is the other
out-of-order case, not a second rule: an older prompt of the
same open turn that arrives after a newer one is the turn's real opener, and in order it would have
been written first ([§ 16.4](#164-rebuild-equals-fold-and-out-of-order-arrival)).

`$row` is the session as it was before this event, so `turn_started_at` is the prompt before this
one. Both columns `$resumedUnprompted` reads are written from events alone (`sessionStart()`,
`turnStart()`), so a replay reads the same values.

**The second writer — `Projector::sessionEnd()`, one assignment.** A `session.end` that finds the
turn already closed by the sweeper re-labels that close as its own, under the same test the method
already uses to decide whether it may close an open turn:

```
if ($row->turn_close_source === 'server_offline' && ! $sinceResume($row->turn_started_at)) {
    $update['turn_close_source'] = 'session_close';
}
```

Nothing else of the turn record is rewritten. `serverClosedTurn()` and `reopenServerClosedTurn()`
are the only other readers of the column
(`grep -rn turn_close_source server/app`), and both treat the two values alike
(`Projector.php` `serverClosedTurn()`), so no other behaviour moves. Why it is needed is
[§ 16.4](#164-rebuild-equals-fold-and-out-of-order-arrival)'s second route.

**The reader — `StateRecompute::stepCall()`**: `max('turn_started_at')` becomes
`max('turn_opened_at')`. Nothing else in the statement changes; the value is still read first and
bound as a value, the range is still `ix_step`, and conditions 1 and 3 are untouched.

**States before and after.** `T0 < T1 < …` are the seat's own event times.

| Event folded | `turn_open` | `turn_started_at` | `turn_opened_at` | Bound today | Bound amended | Step today | Step amended |
|---|---|---|---|---|---|---|---|
| `turn.start` T0 (turn was closed) | 1 | T0 | **T0** | T0 | T0 | none | none |
| `tool.start` C1 at T1, `tool.end` | 1 | T0 | T0 | T0 | T0 | C1 | C1 |
| `turn.start` T2 — a helper's report, turn still open | 1 | T2 | **T0** | T2 | T0 | **none** | **C1** |
| `tool.start` C2 at T3 | 1 | T2 | T0 | T2 | T0 | C2 | C2 |
| `turn.end` T4 | 0 | T2 | T0 | T2 | T0 | C2 | C2 |
| `turn.start` T5 (turn was closed) | 1 | T5 | **T5** | T5 | T5 | none | none |

And the idle half of item 11: a turn that ends after a mid-turn prompt with no further command —
`turn.start` T0, C1, `turn.start` T2, `turn.end` T3 — leaves no step today (C1 is older than T2) and
*Last:* C1 under the amendment.

**Rejected, with what each turns on:**

- **The reporter says it** — add `continues` to `turn.start` from `ix.turns.has(sid)`, or send
  `harnessPromptKind()`'s answer and keep the step only for a harness prompt. Either costs the hook
  nothing measurable (a map lookup on an index already loaded, or a value already computed, and under
  30 bytes on the wire). It is rejected on reach, not cost: the fix would exist only on seats that
  upgrade, and the acceptance is measured over every seat. The unretired seats' reporters, read from
  the sandbox on 2027-01-01 —
  `SET STATEMENT max_statement_time=60 FOR SELECT s.reporter_version, COUNT(*) FROM seat_state s JOIN seats t ON t.id = s.seat_ref WHERE t.retired_at IS NULL GROUP BY s.reporter_version`
  — printed one seat on the current `0.11.17`, every other on `0.8.0` or older, and two reporting no
  version. The server's turn record is built from `turn.start` and `turn.end`, the two kinds comment
  25111's turns were counted from on those same seats. The
  prompt-kind form also contradicts the decision as worded: a person's follow-up typed into a running
  turn is *a prompt that arrives while a turn is already running*.
- **Derive it with no column** — find the opener by reading `events` in the recompute. The recompute
  runs on every fold of a seat and for every seat on each 15-second sweeper pass; a read of the log
  there is the cost § 5.2 already refused for `calls`.
- **Stop moving `turn_started_at` on a continuing prompt** — one column instead of two. `turnStart()`
  guards the narrative group (`turn_prompt_chars`, `console_url`) on that column, and D1 § 6.3 requires
  the console link to follow the newest prompt, so it cannot stand still.

### 16.3 Every place that clears or derives the step

The population is what reads or writes the prompt bound or the pointer:
`grep -rnE "turn_started_at|turn_open|stepCall|step_call_ref" server/app server/database --include=*.php`
and `grep -rnE "\bstep\b" server/public/js/desk server/public/js/wire`.

| Place | Today | Under the amendment |
|---|---|---|
| `Projector::turnStart()` | moves `turn_started_at` on every prompt | also writes `turn_opened_at`, by [§ 16.2](#162-the-rule). **The first of two edits in the fold** |
| `StateRecompute::stepCall()`, called from `writeDerivedColumns()` on every fold and every sweeper pass | bound is `MAX(turn_started_at)` | bound is `MAX(turn_opened_at)`. **The one edit in the recompute** |
| `Projector::sessionEnd()` | writes `turn_close_source: session_close` only when it finds the turn open (`$turnOpen`), so a turn the sweeper closed first keeps `server_offline` through a later `session.end` | **the second edit in the fold:** it re-labels that close `session_close` ([§ 16.2](#162-the-rule)). It does not write `turn_opened_at` |
| `Projector::turnEnd()`, `reopenServerClosedTurn()` | write `turn_open` and `turn_close_source` | unchanged; they are inputs `turnStart()` reads. Neither writes `turn_opened_at` |
| `Projector::sessionStart()` | writes `started_at` and `start_source`; touches no turn column | unchanged; its two columns are the input of § 16.2's resume row |
| `Sweep::quiesce()` | closes open turns as `server_offline` | unchanged. It is the one writer of the turn record that is not in the log; the `server_offline` row of § 16.2's table and `sessionEnd()`'s re-label both exist because of it |
| `SeatFacts::step()`, `SeatObject`, `SeatDelta::WIRE_MEMBER` | read the pointer's row, its own session's `turn_open`, and `asked` | unchanged: the member's shape, its fingerprint and its size do not move |
| `RebuildCommand::reset()` | nulls `step_call_ref`; deletes the seat's `sessions` rows | unchanged: the new column goes with its row and the replay writes it again |
| `Purge` | deletes `calls` rows 14 days after they close | unchanged. A longer-lived step does not outlive it: the bound still moves at every turn that opens, and § 5.2's *waiting on a person* case is the same case |
| `task-bubble.js`, `desk-render.js`, the 3-D labels, the drill-down | draw `step` as published | unchanged: the rule is the server's and the member's shape does not move. That no client module clears a step of its own accord rests on D3 § 5.1 rule 2 (*never anything the client held*) and `task-bubble.js`'s header; the modules were not read line by line for this section |
| `FleetController` (seat detail) | publishes the session's `turn_started_at` | unchanged, and so still the newest prompt's time |
| Stats (`App\Stats\Collector`) | reads `events`, never the step or the turn record | unchanged. **A sibling, reported and not fixed here:** its `turns` column counts every `turn.start` (`Collector::COUNTED`), so it counts prompts — by comment 25111's figures 27,033 where there were 14,172 turns |

`step.open`, `step.turn_open`, `step.asked` and the prefix rule of
[§ 3.3](#33-the-step--what-the-latest-command-is-for) are untouched: a kept step whose command has
finished reads in the *Now:* form because its session's turn is open, which is true.

**The migration.** `ALTER TABLE sessions ADD COLUMN turn_opened_at DATETIME(3) NULL AFTER turn_started_at, ALGORITHM=INSTANT`,
then one statement of its own: `UPDATE sessions SET turn_opened_at = turn_started_at WHERE turn_started_at IS NOT NULL`.
The copy is required, not a convenience: without it every seat's bound is null and every desk loses
its step, idle *Last:* lines included, until its next turn opens — and a turn in flight at deploy
never gets one, because its next prompt continues it and writes nothing. With it, deploy day changes
nothing until the next prompt. `sessions` held 3,336 rows on the sandbox on 2027-01-01
(`SET STATEMENT max_statement_time=60 FOR SELECT COUNT(*) FROM sessions`), so the copy is one short
statement. No index: the read is the same `MAX` over one seat's sessions that `stepCall()` runs today.

**Rows already in the offline-then-ended state are repaired in the same migration**, by a third
statement: `UPDATE sessions SET turn_close_source = 'session_close' WHERE turn_close_source = 'server_offline' AND closed_by = 'wire'`.
`quiesce()` closes a turn only on a session it also ends as `closed_by: server_offline`, so
`closed_by: wire` beside `server_offline` means a `session.end` was applied after the sweeper's
close — the state `sessionEnd()` re-labels from now on. On the sandbox on 2027-01-01 the statement
would touch no row: all 11 sessions whose turn is closed `server_offline` are still
`closed_by: server_offline`
(`SET STATEMENT max_statement_time=60 FOR SELECT closed_by, end_reason, COUNT(*) FROM sessions WHERE turn_close_source = 'server_offline' GROUP BY closed_by, end_reason`).
**What it cannot repair, stated:** a session that was in that state and has since been re-opened by an
event that is neither a prompt nor a tool (`ensureSession()` erases `ended_at`, `end_reason` and
`closed_by` together) carries no trace of its `session.end`. Its next prompt continues the dead turn
once and can show that turn's last command until the first command after it. A resume is not in this
remainder — § 16.2's resume row opens the turn whatever the mark says.

### 16.4 Rebuild equals fold, and out-of-order arrival

**Rebuild.** `mezzanine:rebuild` replays `events` in `id` order through the same `Projector` and runs
no sweep (D2 § 6.6). `turn_opened_at` is written only by `turnStart()`, from the event and from the
session's turn record, and the turn record has exactly one writer that is not an event:
`Sweep::quiesce()`. That is the route on which a rule written as *`turn_open` is true* alone would
break AT-D2-10:

1. `turn.start` T0, a command C1, then the seat is unreachable for 900 s in the middle of its turn.
2. Live, the sweeper closes the turn: `turn_open = 0`, `turn_close_source = server_offline`. A
   replay never does.
3. The seat returns and a prompt arrives before any tool event (a tool event would re-open the turn —
   `reopenServerClosedTurn()`).
4. With *`turn_open` alone*: live, the prompt opens a turn and the bound moves to it; replayed, the
   turn is still open, the prompt continues it, and the bound stays at T0. Two different
   `sessions` rows and two different steps from one log.

Reading `server_offline` as *still running* makes both paths answer *continues*. It is also the
honest reading — the seat observed no end — and the same one § 4.6.1 of D2 already makes when a tool
runs after an offline close. A turn closed under a `session.end` is different on both counts: that
close is an event, so a replay makes it too, and counting it as still running would bring a dead
session's step back when a prompt revives the session (the revival clears `ended_at`, so condition 3
no longer holds the old step out).

**The second route: an offline close, then a `session.end`** — found by the design review of this
section, and checked against the code. `server_offline` on the row does not prove the sweeper's close
was the only one:

1. `turn.start` T0, a command C1 starts and ends.
2. The machine sleeps overnight. `Sweep::quiesce()`: live `turn_open = 0`, `turn_close_source =
   server_offline`, the session ended `closed_by: server_offline`. A replay has none of it.
3. The machine wakes and the flusher, finding the session silent for over 90 minutes, sends
   `session.end(inferred_silence)` with no `turn.end` (`expireOpenFacts()`). `ensureSession()`
   re-opens the session for it (the event is newer than the sweeper's close); `sessionEnd()` then
   finds `turn_open` false, so on today's code it writes nothing to the turn record and the mark stays
   `server_offline`. Replayed, it finds the turn open and closes it `session_close`.
4. The person types, `turn.start` T1. `ensureSession()` re-opens the session again and erases
   `ended_at`, `end_reason` and `closed_by`. With § 16.2's table and no more: live the prompt
   *continues*, the bound stays T0 and yesterday's C1 is the current step; replayed the prompt
   *opens*, the bound is T1 and there is no step.

It cannot be settled inside `turnStart()`: by step 4 nothing on the row says a `session.end` came
between. So `sessionEnd()` re-labels the close at step 3, where the fact is in hand. Both paths then
hold `session_close` at step 4, both open a turn at T1, and both hold no step.

**Every sequence walked against the final rule**, live (with the sweep) and replayed (without):

| # | Sequence | Live | Replayed | Same |
|---|---|---|---|---|
| 1 | T0, C1, a prompt T2 with the turn open | continues; bound T0; step C1 | the same | yes |
| 2 | T0, C1, `turn.end`, prompt T5 | `wire`; opens; bound T5; no step | the same | yes |
| 3 | T0, C1, offline close, prompt T2 | `server_offline`; continues; bound T0; step C1 | turn still open; continues; bound T0; step C1 | yes |
| 4 | T0, C1, offline close, a tool event, prompt T2 | the tool re-opens the turn; continues; bound T0 | turn still open; continues; bound T0 | yes |
| 5 | T0, C1, offline close, `session.end(inferred_silence)`, prompt T1 | re-labelled `session_close`; opens; bound T1; no step | closed `session_close` by the `session.end`; opens; bound T1; no step | yes — with the re-label; **no** without it |
| 6 | T0, C1, `session.end(inferred_silence)` with the turn open, prompt T1 | `session_close`; opens; bound T1 | the same | yes |
| 7 | T0, C1, offline close, then the seat's own `turn.end` and `session.end` (an exit after waking), resume, prompt T5 | the `turn.end` overrides the inference (`turnRecordTime()`): `wire`; opens; bound T5 | `wire`; opens; bound T5 | yes |
| 8 | T0, C1, offline close, a `session.end` with no `turn.end` before it, resume, prompt T5 | re-labelled; opens (by the mark and by the resume row); bound T5 | `session_close`; opens; bound T5 | yes |
| 9 | T0, C1, the harness killed, resume, prompt T5 — one terminal | `turn_open` still 1; the resume row opens; bound T5; no step | the same | yes |
| 10 | the same with the machine off in between: offline close, resume with no `session.end`, prompt T5 | `server_offline`; the resume row opens; bound T5 | `turn_open` 1; the resume row opens; bound T5 | yes |
| 11 | two terminals: A prompts T0; B prompts T1, runs b, ends its turn; A's harness is killed; A is resumed and prompted T5 | the resume row opens A's turn; the seat's bound is T5; no step | the same | yes |
| 12 | an exit stamped before a resume, arriving after it, where the exited run's turn had been closed offline | `sessionEnd()`'s `$resumed` branch; the turn began before the exit, so it is re-labelled `session_close` | the turn is open and began before the exit: closed `session_close` | yes |
| 13 | the same, but the offline-closed turn began **after** the resume | `$sinceResume` holds: not re-labelled; a later prompt continues | `$turnOpen` is false by the same test: left open; a later prompt continues | yes |
| 14 | T0, C1, offline close, then a `session.end` stamped **before** the sweeper's close (a seat clock that stepped back across the outage), prompt T1 | `ensureSession()` does not re-open and `sessionEnd()` returns at its age guard: the mark stays `server_offline`; continues; bound T0; step C1 | the `session.end` is applied where it sits in `id` order and closes the turn; opens; bound T1 | **no — not defended** |
| 15 | T0, C1, offline close, `session.end(inferred_silence)` E, then a prompt P stamped just before E and arriving after it | the record's close is still the sweeper's stamp, so P is not superseded; re-labelled `session_close`; opens; bound P | the `session.end` closed the turn at E; P is superseded and writes nothing; bound T0 | **no — not defended** |

Row 14 needs three things at once — over 900 s unreachable, over 90 minutes silent, and the seat's
clock set back past the last event it had sent — and costs one stale step until the next command. The
early return it meets is the existing guard of card#11561 and is not loosened for it. The silence close
is stamped by the clock its 90 minutes are counted on, so the step back must come after the close was
decided, which makes the row rarer still. Row 15 needs a seat that was unreachable, then silent for 90
minutes, then prompted in the instant its silence close is being written, by a reporter older than
card#11563 or a writer that went ahead without the seat's lock. It is not new to this column: on `dev`
`turn_open` already ends true live and false replayed. Neither row is worth code. Without the
resume row, rows 9 to 11 read *continues*: 9 and 10 would still show no step, by condition 3's
`started_at` test alone, and 11 would show *Last: b* on a desk whose other terminal is working.

**Out of order.** D2 § 6.5 records that one seat's events can arrive out of `event_time` order from
reporters older than card#11563 (*"Older reporters stay in the fleet, so the guards stay"*), and
AT-D2-11 holds the pair *an older `turn.start` arriving after
a newer one* to the same `sessions` row in either order
(`At11OutOfOrderTest::test_an_older_turn_start_arriving_late_does_not_overwrite_the_turn_narrative`,
which compares whole rows). For the new column, in a session that was not resumed:

| Pair, true order → arrival | In order | Out of order | Same |
|---|---|---|---|
| P1, P2 of one open turn → P2, P1 | P1 opens; P2 continues: P1 | P2 opens: P2; P1 continues and is older than the stored value: lowered to P1 | yes — the second half of the write condition |
| P1b (mid-turn), E (`turn.end`) → E, P1b | P1b continues: unchanged | P1b is `$superseded`: no write | yes |
| E0, P1 (next turn's opener) → P1, E0 | E0 closes; P1 opens: P1 | P1 continues the old turn and writes nothing; E0 then closes the turn P1 belongs to | **no** — and the turn record already is not: D2 § 6.5 lists *a `turn.end` older than the open turn's start (it closes the newer turn)*. The bound stays at the earlier turn's opener |
| P0, E (the session's first turn) → E, P0 | P0 opens: P0; E closes | P0 is `$superseded`, and no opener is recorded: written, P0 | yes — the first half of the write condition |
| P2, E2 (a later turn) → E2, P2 | P2 opens: P2; E2 closes | P2 is `$superseded` and an opener is recorded: no write | **no — accepted.** The bound stays at the earlier turn's opener. A desk whose later turn ran no command then shows the previous turn's command as *Last:*, where in order it shows none; if the turn ran one, both show that. Measured in the build: in both cases the live fold and a rebuild gave the same `turn_opened_at` and the same step, because a rebuild replays the same arrival order |

**One divergence is new with this column, and accepted:** a resumed session's first prompt P that is
folded **before** its `session.start` S. It does not see the resume, continues the dead turn, and is not
corrected when S arrives. On `dev` both orders end in the same row, because the bound followed every
prompt. What it costs needs a second terminal: terminal A prompts T0 and its harness is killed; terminal
B prompts T1, runs b and ends its turn; A is resumed and prompted, and P arrives before S. The seat's
bound is then T1 and the desk shows b until A's next command; with one terminal condition 3's `started_at`
test holds the dead run's commands out. It needs a reporter older than card#11563, or a writer that went
ahead without the seat's lock, on top of the killed harness.

The last row needs the same reporter older than card#11563, or a writer without the seat's lock. The
row cannot tell a late opener from a late mid-turn prompt (the second row): both are older than the
turn's end, and a `turn.end` between the two turns leaves no trace once E2 is applied. Settling it would
take another column.

The third row is accepted too. The turn record it rests on already does not converge there, but
the wrong step is new with this column: on `dev` the bound followed P1 in both orders. It needs a
pre-card#11563 reporter to land a turn's end after the next turn's start, and it costs the previous turn's
last command shown as the step on that desk until its next command starts.

**The deploy window, not defended.** `bin/deploy.sh` migrates before it restarts the daemons, so for
those seconds the old fold runs against the new column and does not write it. A prompt that opens a
turn in that window leaves `turn_opened_at` at the previous turn's opener, and after the restart that
seat can show the previous turn's last command as its step until its first command of the new turn,
or for the whole turn if it runs none. One seat, one turn, self-correcting at the next turn; closing
it would take a second deploy step or a read-time fallback, and neither is worth that.

### 16.5 The silent Esc — decided: the step is kept, and nothing new is sent

**The case.** A person presses Esc while the agent is only thinking, then types again. This reporter
hears nothing at the Esc, so the server still holds the turn open, the retyped prompt *continues* it,
and the old step stays.

**The sequence.** Hook events as the reporter subscribes to them today (`HOOK_HANDLERS`), and what the
server holds after each is folded:

| # | What happens | Hook the reporter sees | Event sent | `turn_open` | `turn_opened_at` | Step, and how it reads |
|---|---|---|---|---|---|---|
| 1 | the person types a prompt | `UserPromptSubmit` | `turn.start` T0 | 1 | T0 | none |
| 2 | the agent runs a command | `PreToolUse` | `tool.start` C1 | 1 | T0 | C1, running |
| 3 | the command finishes | `PostToolUse` | `tool.end` C1 | 1 | T0 | C1, *Now:* form |
| 4 | the agent thinks; the person presses Esc | **none** | **none** | 1 | T0 | C1, *Now:* form — **and the desk reads `working`** |
| 5 | the person types again | `UserPromptSubmit` | `turn.start` T1 | 1 | T0 (today's bound: T1) | **today: none. Amended: C1, *Now:* form** |
| 6a | the agent runs its next command | `PreToolUse` | `tool.start` C2 | 1 | T0 | C2 |
| 6b | or the agent answers in words only | `Stop` | `turn.end` | 0 | T0 | today: none. Amended: *Last:* C1 — which is true |

**What the product does: the old step stays from step 5 until 6a or 6b.** Three reasons.

1. **It adds to a state that already lasts up to ninety minutes — seconds, with one exception.** Row 4 is today's behaviour
   and is not changed by this amendment: after the Esc the desk reads `working` and shows C1 as the
   current step for as long as the person stays away, until the reporter's silence close. The
   amendment extends that same reading from the retype to the agent's next command, or to the
   turn's end, where the line becomes *Last:* and is simply correct. How long an agent takes to its
   first command after a retype was not measured; between one step's start and the next the median
   is 8.5 seconds ([§ 1.1](#11-what-the-bubble-shows-today)). **The exception:** if the harness
   never answers the retyped prompt (the unanswered prompts of comment 25111), neither 6a nor 6b
   happens, and C1 stays shown as current until the reporter's silence close, up to 90 minutes —
   where today the retype would have cleared it. That is row 4's reading carried past a prompt, and
   it has row 4's bound.
2. **What is shown is the agent's real latest command, in the form every thinking pause already
   shows it.** It is stale in one sense only: the work it belonged to was abandoned. No tab, and no
   server, can know that.
3. **The server cannot tell this case from the one the operator decided.** Row 5 is byte-for-byte the
   event sequence of a person typing a follow-up into a running turn, which the decision keeps — and
   which does fire `UserPromptSubmit` inside the turn: `plan-16008-permission-wait.md` (*Typing
   shortens these rows inside a running turn, measured*) found 22 of 26 instructions queued mid-turn
   matched a `turn.start` while their turn was still open. The
   only rule that clears here is *a person's prompt always opens a turn*; it needs a new wire field,
   reaches only upgraded seats ([§ 16.2](#162-the-rule)), and blanks the bubble for every follow-up
   typed while a command is still running.

**The sibling with a command running.** If the person presses Esc while C1 is still running, the same
thing holds with C1 as the kept step. Whether that C1 has been closed by then depends on whether the
harness reports the cancelled call, which is not established for current builds (below); if it does
not, C1 reads as running until the turn's `Stop` reaps it. Nothing is added for it.

**The root cause, recorded and not fixed here (canon #2).** The Esc is not silent in the harness any
more. Its hooks reference, fetched 2027-01-01 from `https://code.claude.com/docs/en/hooks` through a
tool that relays excerpts rather than the page, describes an `Interrupt` event — *"Runs when an
interrupt ends Claude's turn in the main conversation, such as when you press `Esc`"*, *"Requires
Claude Code v2.1.335 or later"*, with `source` (`user`, `session`, `system`) and `reason` (`stop`,
`permission_denied`, `rewind`, `other`) — and says of `Stop`: *"Does not run if the stoppage occurred
due to a user interrupt. For that case, use Interrupt."* The reporter does not subscribe to it
(`HOOK_HANDLERS` has no such entry, and `grep -n Interrupt docs/design/EVENT-SCHEMA.md` finds no row
for it); this host's harness is 2.1.358 (`claude --version`). Subscribing would make row 4 an
observed turn end, which fixes the stale step **and** the desk that reads `working` after an Esc —
the larger defect, and one this amendment neither causes nor widens beyond reason 1. It is not
designed here because it is a different change: a new hook in every seat's settings, a captured
payload in D1 § 17 before any rule rests on it, a new `turn.end` reason, and a decision about what a
desk shows after an interrupt (D2-MUST #1 makes every ending but a clean `Stop` read `unknown`).
**Its cost, estimated and not measured:** one hook process per interrupt, the same start-up the
reporter pays on every other hook, at the rate a person presses Esc; the flusher is not involved.
Seats on a harness older than 2.1.335 would send nothing, and this section's decision is what they
would keep.

### 16.6 What a person sees

| Case | Before | After |
|---|---|---|
| A helper reports back, or a channel event arrives, while the agent is working | the step line vanishes until the agent starts its next command; on a desk with no card, to-do or helper the whole bubble vanishes | the line stays on the command the agent last started, and changes when the next one starts |
| The same, while a command is still running | the running command's line vanishes although it is still running | it stays, as running |
| You type a follow-up while the agent is still working | the line vanishes until the next command | it stays |
| The agent finishes its turn after such a prompt without running anything else | the idle desk shows no *Last:* line | the idle desk reads *Last:* and the last command it ran |
| You type a prompt to an agent that had finished its turn | the line clears until the first command | the same — nothing changes |
| You type in a second terminal of the same seat | the first terminal's line clears | it clears when that prompt starts a turn in the second terminal, as before; a prompt arriving while the second terminal is already mid-turn clears nothing |
| You press Esc while the agent is thinking, and walk away | the desk reads working and shows the last command as current, for up to 90 minutes | the same — not changed |
| You press Esc while the agent is thinking, then type again | the line clears until the next command | the last command stays shown as current until the agent starts its next one, or reads *Last:* once the agent answers without running anything |
| A prompt the harness never answers (the long silent turns of comment 25111), typed to an agent that had finished its turn | no step | no step — there is no command to keep. This remainder is unchanged |
| The same, but the prompt arrives inside a turn the server still holds open — after an Esc while thinking, say | no step | the last command stays shown as current until something ends the turn: up to 90 minutes, at the reporter's silence close |
| You resume a session whose program was killed, and type | the line clears until the first command | the same, in that terminal and in the seat's other one |
| The laptop sleeps overnight mid-turn, and you type in the morning | the line clears until the first command | the same — a session closed for silence starts a new turn |
| The laptop sleeps mid-turn for over 15 minutes and under 90, wakes, and a helper reports | the line clears | the line stays |

### 16.7 Tests the builder writes first

Each is written before the change and seen red against today's code, or against the plant named. All
are in `Tests\Feature\Fold\TheStepTest` unless another class is named, and extend AT-D2-35.

| # | Test | Green | Red when |
|---|---|---|---|
| T43 | a prompt inside a running turn keeps a finished step | `prompt`, `toolStart` a, `toolEnd` a, `prompt` in the same session with no `turnEnd`: the step is a, `open` false, `turn_open` true. **Control:** the same log with a `turnEnd` before the second prompt gives null | today's code (`max('turn_started_at')`) ⇒ null. This log is also the silent Esc of [§ 16.5](#165-the-silent-esc--decided-the-step-is-kept-and-nothing-new-is-sent): a later rule that clears on a person's prompt reds it, on purpose |
| T44 | … and a running one | `prompt`, `toolStart` a, `prompt`: the step is a with `open` true | today's code ⇒ null |
| T45 | an idle desk keeps its *Last:* line across a mid-turn prompt | `prompt`, `toolStart` a, `toolEnd` a, `prompt`, `turnEnd`: the step is a with `open` and `turn_open` both false | today's code ⇒ null |
| T46 | a prompt that opens a turn still clears, in either terminal | `test_a_prompt_in_any_session_of_the_seat_ends_the_step` stays green **unedited** | `$continues` written as *the seat has any open turn* ⇒ the second terminal's first prompt clears nothing |
| T47 | a mid-turn prompt in one terminal leaves the other's step | terminal A `prompt`, B `sessionStart`, `prompt`, `toolStart` b, `toolEnd` b, A `toolStart` a, then B `prompt` with B's turn open: the step is still a | today's code ⇒ null |
| T48 | a turn closed under a `session.end` is not continued | `prompt`, `toolStart` a, `sessionEnd('inferred_silence')`, then a `prompt` in the same session: the step is null | `$continues` widened to `session_close` ⇒ a is the step again |
| T49 | an offline close is continued, and a rebuild agrees | `prompt`, `toolStart` a, `toolEnd` a, an outage past offline and a sweep (assert `turn_close_source` is `server_offline` — the control), a `prompt`: the step is a. Then `mezzanine:rebuild`: the same step row and the same `turn_opened_at` | `$continues` written as `turn_open` alone ⇒ live gives null and the rebuild gives a |
| T50 | `At11OutOfOrderTest` — the opener survives arrival order | in the existing older-and-newer `turn.start` test, `turn_opened_at` equals the **older** event's time in both orders; and a new pair, a mid-turn `turn.start` and the `turn.end` after it, leaves `turn_opened_at` at the turn's first prompt in both orders | the `groupIsOlder()` half of the write removed ⇒ the first pair differs by arrival; the `$superseded` test removed ⇒ the second does |
| T51 | the read is still bounded | `test_the_step_read_is_bounded_by_the_newest_prompt`, re-worded, keeps its plan and its rows-read bound with the new column as the value. **Its 150 past sessions are inserted straight into `sessions`, so the fixture sets `turn_opened_at` on each**: left null they drop out of the `MAX` and the test stops exercising many sessions | the value written as an inline subquery, as today |
| T52 | the migration copies the bound | on a store migrated from the previous schema with a prompted session, `turn_opened_at` equals `turn_started_at`, and a seat that had a step before still has it after one recompute | the `UPDATE` left out ⇒ the step is null |
| T53 | an offline close followed by a `session.end` opens a turn, live and rebuilt | `prompt`, `toolStart` a, `toolEnd` a, an outage past offline and a sweep (control: `turn_close_source` is `server_offline`), `sessionEnd('inferred_silence')` (assert it is now `session_close`), `prompt`: the step is null. Then `mezzanine:rebuild`: the step is null and `turn_opened_at` is the same | the re-label in `sessionEnd()` removed ⇒ live the step is a and the rebuild's is null. T48 and T49 each cover one of the two closes; this is the only log with both |
| T54 | a resumed session's first prompt opens a turn — one terminal | `prompt`, `toolStart` a, no `turnEnd` (the harness is killed), `sessionStart('resume')`, `prompt`: `turn_opened_at` is the second prompt's time and the step is null; a second prompt in the same turn leaves `turn_opened_at` there. A rebuild agrees | `$resumedUnprompted` removed ⇒ `turn_opened_at` stays at the first prompt. The step alone does not red — condition 3 also holds it out — so the assertion is on the column |
| T55 | … and clears the other terminal's finished step | A `prompt`; B `sessionStart`, `prompt`, `toolStart` b, `toolEnd` b, `turnEnd`; A `sessionStart('resume')`, `prompt`: the step is null | `$resumedUnprompted` removed ⇒ the step is b |

| T56 | `TheTurnOpenerMigrationKeepsEveryStepTest` — the migration's third statement | of two sessions whose turn is closed `server_offline`, the one with `closed_by: wire` becomes `session_close` and the one with `closed_by: server_offline` does not | the statement left out ⇒ the first; written without its `closed_by` condition ⇒ the second |
| T57 | row 13's log: an exit from before a resume leaves the resumed run's turn | `prompt`, an exit not yet delivered, `sessionStart('resume')`, `prompt` P, `toolStart` a, `toolEnd` a, an outage past offline and a sweep, a `compaction.start` (it re-opens the session and not its turn), then the exit: `turn_close_source` is still `server_offline`; a further `prompt` leaves `turn_opened_at` at P and the step a. A rebuild agrees | `! $sinceResume(…)` removed from the re-label ⇒ it is `session_close` |
| T58 | `At11OutOfOrderTest` — a first turn's opener arriving after its end is still its opener | a `turn.start` and its `turn.end`, in both orders, with nothing before them: the same row, `turn_opened_at` the prompt's time and the turn closed | the null half of the write condition removed ⇒ null out of order. `test_three_batches_delivered_3_1_2_…` reds on the same removal, unedited |

T52 is in the same class as T56, which runs the migration by hand on committed rows.

**One measurement in the build, not a test:** the recompute's read on a seat whose newest turn holds
about 5,000 helper calls and no main-agent command — the size of the largest session
[§ 5.2](#52-the-member-step--the-latest-step-derived-on-every-recompute) measured (4,393 calls) —
timed once on a scratch store, with the figure in the PR. It runs on every fold of that seat and on
every 15-second pass ([§ 16.10](#1610-what-could-falsify-it-and-what-is-not-defended)).

`At10RebuildEqualsFoldTest` compares every column of `sessions`, so the new column is inside
AT-D2-10's population with no edit to it; T49 is the log that can tell the two paths apart, because
that test's fixture runs no sweep.

T52's second half is also a deploy observable:
`SET STATEMENT max_statement_time=60 FOR SELECT COUNT(*) FROM sessions WHERE turn_started_at IS NOT NULL AND turn_opened_at IS NULL`
prints 0 straight after the migration.

### 16.8 Which documents the change makes wrong

Each is corrected in the build PR, because `tools/design/verify-fleet-state.py` and the
`…MatchesTheDocumentTest` family read several of them.

| Document | Where | What is wrong after the change |
|---|---|---|
| `FLEET-STATE.md` | § 4.11, rule 2 | *at or after the seat's newest prompt … the greatest `sessions.turn_started_at`* becomes the prompt that opened the seat's newest turn, `turn_opened_at`, with [§ 16.2](#162-the-rule)'s four-row table |
| | § 4.11, the case table | the row *the seat is prompted, in any of its sessions → none* splits in two (a prompt that opens a turn; a prompt inside a running turn); the offline-and-returns row's *until its next command* gains *or the next turn that opens*; a row for the interrupt of [§ 16.5](#165-the-silent-esc--decided-the-step-is-kept-and-nothing-new-is-sent) |
| | § 4.11, *It is derived on every recompute…* and *The read is bounded by the newest prompt* | *nothing is written when a prompt arrives* stays true of the step and is now false of `sessions`; the bound's name, and its worst case ([§ 16.10](#1610-what-could-falsify-it-and-what-is-not-defended)) |
| | § 4.6.1 | a prompt after an offline close continues the turn for the step's bound; a `session.end` after an offline close re-labels it `session_close`; a resumed session's first prompt opens a turn |
| | § 6.4 | `sessions.turn_opened_at` after `turn_started_at`; the `ix_step` comment (*the calls since the newest prompt*) |
| | § 6.5 | a guard bullet for the new group and one for `sessionEnd()`'s re-label; among the compositions that do not converge, the third and last rows of [§ 16.4](#164-rebuild-equals-fold-and-out-of-order-arrival)'s out-of-order table, a resumed session's prompt folded before its `session.start`, and rows 14 and 15 of the walked sequences |
| | § 8.2.1 | the `step` row's *since the seat's newest prompt* |
| | § 11 AT-D2-35 (title and GREEN/RED), AT-D2-11's pairs | T43–T58 |
| | § 13 row 68, Appendix B | the decision row's *since the seat's newest prompt* and its stated cost (*a prompt in one terminal clears the other's running step*) narrow to a prompt that opens a turn; a build row for this change |
| `FLOOR.md` | § 5.1 — *keeps after it finishes until the next one or the next prompt*; rule 2's *the seat's next prompt, or the end of the step's session* | both become *the next prompt that starts a turn* |
| `EVENT-SCHEMA.md` | — | nothing: no wire field, no reporter behaviour and no version changes. § 6.3 already says every `UserPromptSubmit` emits `turn.start` |
| `StateRecompute::stepCall()`'s docblock, `TheStepTest`'s header, the `ix_step` migration's comment | — | each says *newest prompt* |
| `plan-15935-delight.md` | *Why both members* — *the main agent's **newest** command since the newest prompt*, citing `StateRecompute.php:511-530` | the bound's name, and the line range if the edit moves it |
| `docs/changelog.d/15488-….md` | — | one line, in the words of [§ 16.6](#166-what-a-person-sees)'s first row |
| this file | § 5.2 rule 2, § 8 item 11 | pointers added with this section |

### 16.9 How item 11 is measured again

**The test does not change.** § 8 item 11 reads: *the share of open-turn time in which the rule of
§ 5.2 finds a step*, accepted at 90 % or more. The denominator and the pass mark stay as
[§ 15](#15-what-was-validated-and-what-was-not) states them for `m/share2.php`: a turn is a
`turn.start` to that session's next `turn.start`, `turn.end` or `session.end`, and each turn is
**split at every `turn.start` of any session of its seat**. The numerator follows the rule, as it
always did; the rule is what changed.

**There is no committed tool to name.** Comment 24909 records that the plan's scripts were never
committed and that it rebuilt `m/share2.php` from § 15's prose; comment 25111 rebuilt it again. The
two runs agree (88.1 % and 88.07 %) but count 27,017 and 27,033 turns. So the build PR commits the
measurement once, as the read-only `tools/step-coverage.php`, with two modes:

- **`newest-prompt`** — § 15's `m/share2.php` exactly: each piece counts from the first main-agent,
  non-dispatch call **of the seat** that begins inside it. The bound is the piece's own start, which
  is the seat's newest prompt in any session.
- **`turn-opener`** — the same pieces, and the bound is **the seat's**, not the session's. Replaying
  the seat's boundary events in order, each session holds an opener: a `turn.start` sets it unless
  that session's previous boundary event is a `turn.start` (no `turn.end` and no `session.end`
  between), in which case it continues — except the first `turn.start` after a `session.start` whose
  source is `resume`, which always sets it. The bound of a piece is the greatest opener over **all**
  the seat's sessions at the piece's start; it cannot move inside a piece, because every `turn.start`
  of the seat starts one. The piece is covered from its start if a main-agent, non-dispatch call of
  the seat began at or after that bound and before the piece, and otherwise from the first such call
  inside it. The log holds no sweeper close, so an offline close reads as still running until a
  `session.end` follows it — which is how the rule reads it.

**The choices that move the figure, each decided:**

- **The window clips time and nothing else.** The script reads 24 hours further back than the window. A turn
  that began before the window and was open inside it counts, with its opener and its step as they were,
  for the part of its time that is inside. A turn still open at the window's end is open until that end. A
  turn that has run for more than 24 hours before the window is missed, or opens at its first prompt inside
  the look-back.
- **The end of the window is a receipt time.** Only events received before it are read, so the same window
  gives the same answer on any later day while its events are kept.
- **One sort order: `event_time`, then `id`,** as § 15 orders a session's events. Lengths are measured in
  `event_time`, so no turn can have a negative one, and it is the order the fold's guards converge on.
- **A `session.start` is never a boundary.** A `resume` makes the next prompt an opener, as above. A
  `compact` start changes nothing, and a `startup` start of a session already running takes back a resume
  that has not been prompted, as `Projector::sessionStart()` does.
- **A silence close followed by a tool continues the turn,** as the fold re-opens it
  (`reopenServerClosedTurn()`): a prompt after `session.end(inferred_silence)` continues if any tool of
  that session started, or ended `completed` or `failed`, between the two. A turn closed by its own
  `turn.end`, or by any other `session.end`, does not. Only the bound follows this: the time between the
  close and that prompt is in neither mode's denominator, because § 15's turn ends at the `session.end`.
- **Every seat with events in the window counts,** a retired one included.

**The check that the tool can fail (canon #9):** `--selftest` judges the calculation on invented logs with
answers worked out by hand, and in `newest-prompt` mode over 24 Dec 07:00Z to 1 Jan 03:38Z it must print a
share within 0.1 points of 88.07 % over hours within 1.0 of 422.2 before its `turn-opener` figure is
believed. The two earlier rebuilds are 0.03 points and 16 turns apart, and comment 25111 states neither its
edges nor its order, so an exact match would test luck; comment 25111's simulation of the amended rule printed 91.65 % for the same window. Retention
is 14 days, so that window starts to leave `events` on 7 January: run the reproduction in the build,
not at acceptance.

**The acceptance run**, a few days after this change deploys: `turn-opener` mode over three windows —
since this change's deploy instant, the trailing 24 hours and the trailing 6 hours — reported
together as comment 24909 reported them. The pass mark is 90 % and is not re-argued here; § 1.1's
scripts ran over six hours, and the operator's decision was put on the since-deploy figure, so a run
where the windows disagree goes back to the operator as the last one did. Alongside it, the direct
check 24909 made: for every unretired seat, the stored `step_call_ref` equals a re-run of the rule.

**Every statement is read-only and bounded**, one seat at a time through `ix_seat_recv` and
`ix_step`, after a look at the process list:

```
SET STATEMENT max_statement_time=60 FOR
  SELECT id, session_id, kind, event_time,
         COALESCE(JSON_VALUE(data, '$.source'), JSON_VALUE(data, '$.end_reason')) AS why FROM events
  WHERE seat_ref = ? AND received_at >= ? AND received_at < ? AND session_id IS NOT NULL
    AND kind IN ('turn.start', 'turn.end', 'session.end', 'session.start');

SET STATEMENT max_statement_time=60 FOR
  SELECT s.session_id, c.opened_at, IF(c.outcome IN ('completed', 'failed'), c.closed_at, NULL) AS finished_at,
         (c.is_dispatch = 0 AND NOT (c.agent_scope <=> 'subagent')) AS is_main
  FROM calls c LEFT JOIN sessions s ON s.id = c.session_ref
  WHERE c.seat_ref = ? AND c.opened_at >= ? AND c.opened_at < ?;
```

Each is sent once per seat and day of the window. The second reads every call and not the main agent's
alone, because a tool of any agent re-opens a turn closed for silence. As before, the script does not
model condition 3.

**What it printed in the build,** run once in each mode over that window: `newest-prompt` 88.07 % of 422.3
open-turn hours, 27,028 turns on 14 seats, 50.4 hours without a step; `turn-opener` 91.65 % of the same
hours, 35.3 without. The share is comment 25111's to the digit; the 0.1 hour and the 5 turns between the
two runs fit the edge choices above and were not traced.

### 16.10 What could falsify it, and what is not defended

- **The 91.65 % is a replay of the log, not an observation of desks.** The committed script printed it for
  this rule, as comment 25111's scratch simulation had for a rule described in one sentence; neither models
  condition 3. Only the acceptance run measures what the change does.
- **The margin is thin.** 91.65 % against 90 % since deploy, with the harness's unanswered prompts
  (18.7 uncovered hours in 22 turns, comment 25111) still uncovered — this amendment does nothing for
  them, and a week with more of them can miss the mark again. That would be a finding about those
  turns, not about this rule.
- **The recompute's read can walk further.** Its range was *the calls since the newest prompt* and is
  now *the calls since the newest turn opened*. It still stops at the first qualifying call, so it is
  long only when the main agent has run no command of its own in the whole turn while helpers ran
  many — the worst case § 5.2 already states (*the calls of one turn's helpers*), no longer reset by
  each helper report — a main agent that only dispatches helpers is the route. Measured in
  the build on a private MariaDB 11.8.6, over a turn of 5,000 helper calls and no main-agent command: 5,000 index
  entries and 6.5 ms a read (median of 21, 6.4 to 6.9), against 0.6 ms on the same seat just after a turn opens. T51 holds the
  plan; a sweeper pass that overruns its 15 seconds is the observable.
- **Stale after an interrupt**, by decision ([§ 16.5](#165-the-silent-esc--decided-the-step-is-kept-and-nothing-new-is-sent)).
- **A prompt that opens a turn while a `turn.end` for the previous one is still in the seat's spool.**
  The spool is delivered in append order, so the `turn.end` arrives first; the exception is the
  out-of-order composition of [§ 16.4](#164-rebuild-equals-fold-and-out-of-order-arrival), accepted there.
- **A `Stop` hook that continues the turn.** Still not established (§ 5.2). If the continuation fires
  `UserPromptSubmit` after the `turn.end`, that prompt opens a turn and clears the step, as today.
- **Not defended:** the deploy window of § 16.4; rows 14 and 15 of § 16.4's table; a session in the
  offline-then-ended state that an event other than a prompt or a tool re-opened before the deploy
  ([§ 16.3](#163-every-place-that-clears-or-derives-the-step)); two faults at once.

**Across the boundary (canon #7).** Nothing new crosses it. The seat declares, as it does today, one
`turn.start` per `UserPromptSubmit` and one `turn.end` per `Stop`, `StopFailure` or session boundary;
the server now *relies* on the second to know a turn is over, where before it relied on it only for
`idle`. What neither end can verify: that the harness fired `Stop` — an interrupted turn fires none,
and a reporter older than the `Interrupt` hook cannot say so.

### 16.11 What was validated for this section, and what was not

**Read at the source, on `origin/dev` at `f554d526`:** `fleet-reporter.js` `onUserPromptSubmit()`,
`harnessPromptKind()`, `onStop()`, `emitTurnEnd()`, `reapSessionBoundary()`, `HOOK_HANDLERS`, the
`turn_open` and `turn_close` index records and the flusher's silence close; `Projector::turnStart()`,
`turnEnd()`, `sessionEnd()`, `reopenServerClosedTurn()`, `ensureSession()`, `groupIsOlder()`,
`turnRecordTime()`; `StateRecompute::writeDerivedColumns()` and `stepCall()`; `SeatFacts::step()`;
`Sweep::quiesce()`; `RebuildCommand::reset()`; `Collector::COUNTED`; `TheStepTest`,
`At11OutOfOrderTest`, `QuiescenceClockTest`; D2 §§ 4.6.1, 4.11, 6.5, 6.6, AT-D2-10, AT-D2-11,
AT-D2-35; D1 §§ 6.3, 6.4; D3 § 5.1's two sentences; card#15488's comments 24909, 25111 and the
operator decision.

**Run, read-only on the sandbox, 2027-01-01:** the reporter-version query of § 16.2; the row count of
`sessions`; `SELECT turn_close_source, COUNT(*) FROM sessions GROUP BY turn_close_source`, which
printed 11 rows closed `server_offline` — the state § 16.4's route starts from exists in the store;
`claude --version` on this host.

**Not validated:** no test, verifier or browser was run and no code was written, so the write
condition of § 16.2 is reasoned against the code and the tests named, not executed; comment 25111's
figures and its simulation were not re-run; the harness's behaviour at an Esc was read from its
documentation through an excerpting fetch tool and not captured — that no hook this reporter
subscribes to fires at an Esc while thinking, that `Stop` does not follow an interrupt, and whether a
cancelled running command still reports `PostToolUseFailure` are all uncaptured; which harness
versions the other seats run (every `sessions.harness_label` read is null); the step read's cost on a
long turn with no main-agent command.

**Added after the design review of this section (one blocking finding, five others, all taken):**
the offline-then-`session.end` route was re-read against `Projector::sessionEnd()`,
`ensureSession()`, `Sweep::quiesce()` and the flusher's `expireOpenFacts()` and holds as reported;
the fourteen sequences of § 16.4 were walked by reading, live and replayed, and **none was executed**.
The count of sandbox rows in that state (none, of 11 closed `server_offline`) was read on
2027-01-01. That `sessionStart()` writes no turn column, and that `started_at` and `start_source`
have no writer outside it, were read from `Projector.php` and from
`grep -rn "'started_at'\|'start_source'" server/app`, whose only writes are that method's.

**Run in the build, 2027-01-01,** on a private MariaDB 11.8.6: T43 to T58, each seen red on the unchanged code
or on the plant its row names and then green; rows 1, 2, 3, 5, 6, 9, 11 and 13 of § 16.4's walked sequences
are in those tests; rows 4, 7, 8, 10 and 12 were driven live and rebuilt by a scratch test and gave the table's
answers; rows 14 and 15 were walked by reading only; the step
read of § 16.7; `tools/step-coverage.php --selftest`, and both modes once over the sandbox's events.
