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
- **card#15489** — activity reaches the floor within about a second, each step passing it on when it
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
| the supervision block's `schedule:run` line | runs `mezzanine:purge` hourly and `mezzanine:board-poll` every five minutes (`server/routes/console.php`) | **Yes — the board poll.** A card assigned or retitled reaches a desk at the next poll |
| *(not cron)* the flusher's 10 s sleep, the fold's 1 s sleep, the feed's 2 s lag | in-process timers | **Yes — this is where agent activity waits** |

So this plan removes the three in-process waits, keeps every crontab line exactly as it is, and names
the board poll as the one schedule-driven read that stays ([§ 11](#11-operator-decisions) item 4).

---

## 2. The shape, and what was rejected

### 2.1 The bubble — compose it from members the wire already has, and add one

**Chosen.** The bubble stops being *`task.title` and a source word* and becomes up to four lines, each
one fact read from one wire member:

| Line | Fact | Wire member | New? |
|---|---|---|---|
| the task | what the agent is assigned, or said it is doing | `task`, when `task.source` is `board_card` or `todo` | no |
| the step | what the current command is for | `action.purpose`, else a fixed phrase from `action.tool_name` | **`action.purpose` is new** |
| the helpers | what its subagents are doing | `subagents[].title`, `subagents_open` | no |
| the project | the directory the session runs in | `session.project_label` | no |

One new wire field carries it: `tool.start.data.purpose`, the sanitized `Bash` description, stored on
`calls.purpose` and published as `action.purpose` ([§ 5](#5-the-new-field-purpose)). Everything else
is a render change in the one module that already decides the bubble, `desk/task-bubble.js`
([§ 3](#3-the-bubble-rule)). **The bubble's box does not grow**: four 12 px lines, 216 px wide, is
D3 § 5.1's existing bound, so no desk, furniture box or 3-D label geometry moves.

The server's merge is untouched. `task.source: "telemetry"` keeps being published; the bubble reads a
telemetry-sourced `task` as *no task* and builds its step and helpers lines from `action` and
`subagents`, which are the members that tier was copying from.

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
| 2 | the flusher **watches its spool directory** (`fs.watch`) and drains a site's lane when a bucket file changes, after a 100 ms linger and no more than once a second per site | the 10 s pass, unchanged |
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

### 3.1 Whether there is a bubble at all — unchanged

D3 § 5.1 rules 2 and 3 stand as written: a desk that draws no character draws no bubble (`stale`,
`offline`, `retired`, an unrecognised state, a walker away from the desk), and a bubble with nothing
to say is **no bubble**, never a placeholder. Rule 6 stands: nothing moves, fades or lingers.

### 3.2 The headline — first row that has a value

| # | Headline | Reads | Worked example (synthetic) |
|---|---|---|---|
| 1 | the board card | `task.ref`, `task.title` when `task.source == "board_card"` | `card#4821 — Export the weekly report as a spreadsheet` |
| 2 | the in-progress to-do | `task.title` when `task.source == "todo"` | `Measuring how long an export takes` |
| 3 | what the current command is for | `action.purpose`, when the step is drawable ([§ 3.3](#33-the-step--what-the-current-call-is-for)) | `Run the export tests` |
| 4 | a fixed phrase for a call with no purpose | `action.tool_name`, and a file name from `action.descriptor` | `Editing ReportExport.php` |
| 5 | the helpers, when they are all there is | `subagents`, `subagents_open` | `2 helpers: draft the column map · review the export query` |
| — | nothing | — | **no bubble** |

A `task` whose source is `telemetry` (or a value this client does not know) is skipped by rows 1 and
2 — it is the raw action, and rows 3 to 5 read that action at its source.

### 3.3 The step — what the current call is for

The step is **drawable** when `action` is not null and `action.agent_scope` is not `"subagent"` (a
helper's call is that helper's, and its title is already on the helpers line). Its text:

1. `action.purpose`, when non-null;
2. else the phrase for `action.tool_name`:

| `tool_name` | Phrase |
|---|---|
| `Read` | *Reading `<file>`* |
| `Write` | *Writing `<file>`* |
| `Edit` | *Editing `<file>`* |
| `Grep`, `Glob` | *Searching the code* |
| `WebFetch`, `WebSearch` | *Looking something up online* |
| `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList` | *Updating its to-do list* |
| `Bash` | *Running a command* |
| `Agent`, `Task` | *(no phrase — the dispatch is on the helpers line)* |
| anything else, every `mcp__*` tool included | *Using a tool* |

`<file>` is the last path segment of `action.descriptor` after its `Tool: ` prefix; when the
descriptor is null, has no segment, or the segment holds a redaction marker (`‹`), the phrase is
*…a file*. The raw descriptor is never drawn in the bubble; the monitor still shows it (D3 § 5.1's
monitor row, unchanged), which is where a viewer who wants the command reads it.

The step is the **headline** on rows 3 and 4, with no prefix. Under a task headline (rows 1 and 2) it
is its own line, prefixed *Now:*. While the seat is `blocked`, the prefix is *Asking:* instead — and
the step is drawn **only when `open_calls == 1`**, because D1 § 6.12 names the call a request is for
only when exactly one is open; with several open the bubble cannot say which one a person is being
asked about, so it says nothing and the raised hand and its *waiting since* line carry the wait.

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
| **Working, card assigned, running a described command** | `task{source:board_card, ref:card#4821, title:"Export the weekly report as a spreadsheet"}`, `action{tool_name:Bash, purpose:"Run the export tests", agent_scope:main}` | `card#4821 — Export the weekly report` / `as a spreadsheet` / `Now: Run the export tests` |
| **Working, no card, no to-do** | `task` null or `telemetry`, `action{Bash, purpose:"Check which rows the export skips"}` | `Check which rows the export skips` |
| **Working, a seat on an older reporter** | `action{Bash, purpose:null, descriptor:"Bash: cd ~/…/app && composer test"}` | `Running a command` |
| **Working, editing** | `action{Edit, descriptor:"Edit: ~/…/Export/ReportExport.php"}` | `Editing ReportExport.php` |
| **Idle, card assigned** | `activity_state:idle`, `action` null, `task{board_card…}` | `card#4821 — Export the weekly report` / `as a spreadsheet` — the pose says idle; the bubble still says which card |
| **Idle, nothing assigned** | `activity_state:idle`, `task` null, `action` null, `subagents_open:0` | **no bubble** |
| **Waiting on a person, one call open** | `activity_state:blocked`, `open_calls:1`, `task{board_card…}`, `action{Bash, purpose:"Restart the staging workers"}` | `card#4821 — Export the weekly report` / `as a spreadsheet` / `Asking: Restart the staging workers` |
| **Waiting on a person, no task** | `activity_state:blocked`, `open_calls:1`, `task` null, `action{Bash, purpose:"Delete the old export files"}` | `Asking: Delete the old export files` |
| **Waiting on a person, several calls open** | `activity_state:blocked`, `open_calls:3`, `task` null | **no bubble** — the raised hand and *waiting since* are the render |
| **Several helpers, card assigned, main agent between calls** | `task{board_card…}`, `action` null, `subagents_open:3`, titles `"draft the column map"`, `"review the export query"`, null | `card#4821 — Export the weekly report` / `as a spreadsheet` / `3 helpers: draft the column map · revi…` |
| **Several helpers, nothing else** | `task` null, `action{agent_scope:subagent…}`, `subagents_open:2` | `2 helpers: draft the column map ·` / `review the export query` |
| **Everything at once, in a project directory** | card, a main-scope step, two helpers, `session.project_label:"reports"` | `card#4821 — Export the weekly rep…` / `Now: Run the export tests` / `2 helpers: draft the column map · r…` / `in reports` |
| **A dropped board title answered by a to-do** | `task{source:todo, title:"Measuring how long an export takes", degraded:true}` | `Measuring how long an export takes` / `stale title dropped` |
| **Thinking, no call open, nothing assigned** | `open_turn:true`, `action` null, `task` null | **no bubble** — the pose's glyph already says *thinking* |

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
second on a healthy host. **In a sustained burst** the once-a-second limit of step 2 adds up to one
second. These are budgets, **not measurements**: nothing here was run. The acceptance measurement is
[§ 8](#8-acceptance-as-observables) item 9.

**The target holds per seat, and only for a seat on the new reporter.** A seat still on an older build
keeps its 10 s wait at step 2 and gains steps 4 and 6 only; it is already badged `update_required`.

### 4.2 The timers that remain, and why each is a timer

| Timer | Period | Why it is not an event |
|---|---|---|
| the flusher's seat pass and lane pass | 10 s | the backstop for step 2, and the seat's own housekeeping (lock renewal, index fold, reaps, spool bounds), which no event triggers |
| the reporter heartbeat | 60 s | liveness: silence cannot send an event (D1 § 9.2) |
| the fold's socket timeout | 1 s | the backstop for step 4 |
| the sweeper | 15 s | every state it derives is one that *absence* produces — `stale`, `offline`, an orphaned call — and absence sends nothing |
| the stream tick | 250 ms | [§ 2.2](#22-the-event-path--wake-the-three-sleepers-keep-each-sleep-as-the-backstop) |
| the feed heartbeat | 15 s | the client's dead-feed detection (D2 § 8.3) |
| the board poll | 5 min | it reads another system that sends this site nothing ([§ 11](#11-operator-decisions) item 4) |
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
  `K.WAKE_GAP_MS` (1000) after that lane's previous drain began, and runs `laneDrain()` for **one**
  round — one request, up to `K.BATCH_EVENTS`. A wake that arrives while a request is in flight is
  remembered and served by the same rule. A wake never bypasses `lane.waitUntil`, the send window or
  the auth stop: `laneDrain()` already returns before sending under each, and that code is unchanged.
- **The timer pass is unchanged** — the probe, the heartbeat and up to `K.DRAIN_ROUNDS` rounds (the
  literal `8` in `laneDrain()`, hoisted to a constant so the arithmetic below can name it).
- **A wake that finds nothing writes nothing.** `buildRequest()` returning false leaves `state.json`
  alone, so a null-filename event raised by the flusher's own save cannot feed itself. That is a
  property the suite must hold ([§ 7](#7-tests-each-able-to-fail) T7), not an assumption.
- **When the watch is unavailable.** `fs.watch` throws or emits `error` when the platform cannot
  watch — reachable in ordinary use: an exhausted inotify watch limit on a developer machine, and a
  spool on a network file system, which the same documentation calls *"unreliable, and in some cases
  impossible"*. The flusher logs it once, counts `spool_watch_unavailable`, and runs on the timer.
- **When the watch is up and silent.** The same documentation's *Inodes* caveat: a watched directory
  deleted and recreated keeps a watch on the old inode. So the timer pass counts `flush_wake_missed`
  whenever it sends an activity event that no wake announced while the watcher reported itself up and
  the lane was free to send. Both counters ride the heartbeat like every other, and the drill-down's
  reporter-counters block shows them; neither raises a badge.

### 4.4 The server side, in detail

**The fold's wake** — a new `App\Fold\FoldWake`, two methods:

- `listen()`, called once by `FoldCommand::handle()`: unlink a stale socket file, bind a Unix datagram
  socket at `storage/framework/fold-wake.sock`. The fold is one process under `flock -n`
  (`bin/supervision.sh`), so nothing else holds the path.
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

on a row a migration inserts once. The transaction's remaining statements are the `INSERT` and the
`COMMIT`, so the lock is held for those two round trips and released by the commit.

*Why it is safe.* A writer is assigned its ids only after it holds the gate, and the previous holder
released the gate by committing or rolling back. So every id below a committed id is itself committed
or was rolled back and will never appear; a read of `id > cursor ORDER BY id`, in any snapshot, sees a
prefix, and a stream's cursor cannot pass a row that is still to become visible. No stamp, no `now()`
and no second host's clock is in the argument — which is D2 § 6.5's argument for `events` under the
seat lock, word for word, applied to the one table that still used a lag.

*Why it cannot deadlock.* The gate is the last lock any writer takes, and its holder needs nothing
further that a waiter holds: an append to `feed_outbox` and a commit.

*What it costs.* One primary-key read per transaction that publishes, and writers that publish at the
same instant wait for each other's insert and commit. A writer frozen while holding the gate blocks
the others until the store's idle-transaction timeout (`IngestPipeline::IDLE_TRANSACTION_TIMEOUT_S`)
ends it — **a loud wait in place of today's silent loss**, since the lag never defended a writer that
held its id longer than two seconds (`VisiblePrefix`'s own header).

*What it deletes.* `Outbox::VISIBILITY_LAG_S`; `VisiblePrefix`'s hold arithmetic (`boundary()`
becomes `MAX(id)`, `after()` a plain range read); the sweeper's stall watch
(`VisiblePrefix::countStalled()`, `Sweep.php`); the counters `feed_prefix_future` and
`feed_outbox_boundary_stalled`; D2 § 6.1's requirement that app hosts' clocks agree inside the lag;
and the lag term in `FeedReloadCommand`'s wait. `feed_outbox` has one insert site
(`grep -rn "feed_outbox')" server/app | grep insert`), so the gate has one home.

---

## 5. The new field: `purpose`

### 5.1 What it is

| | |
|---|---|
| Source | `PreToolUse` for `Bash`: `tool_input.description` — the harness's own one-line statement of what the command does. D1 § 6.0's fact table records the key **MEASURED** for `Bash` |
| Wire | `tool.start.data.purpose` — string, nullable, ≤ 120 B (`K.TITLE_CAP`, D1 § 7.4's title cap reused); and `purpose_truncated`, bool, on the model of `descriptor_truncated` |
| Store | `calls.purpose VARCHAR(120) NULL`, written by `Projector::toolStart()` beside `descriptor` |
| Read | `action.purpose` on the seat object (`SeatFacts::action()`, `SeatObject::build()`); it is part of `action`, which is already version-bearing, so it arrives in the delta that opens the call |
| Other tools | `null`. `Agent` and `Task` already send their description as `subagent.spawn.title`; no other allowlisted tool has one. `PowerShell` appears in the tool mix and is not on D1 § 7.1's allowlist at all — whether it carries a description is **unverified** and it is left out |

### 5.2 What may appear in it, and how it is redacted

It is free text a model wrote about a command, so it can hold anything the model chose to mention: a
file or directory name, a repository or project name, a host name, a ticket number, a person's name
and — if the model paraphrased the command badly — a credential. That is the same class as two fields
that already leave a seat under `descriptors: "full"`: a dispatch's `title` (D1 § 6.7) and a to-do's
`title` (D1 § 6.16).

It gets the treatment those get, through the same function and no new rule:
`sanitize(description, K.TITLE_CAP)` — every rule of D1 § 7.3 in its stated order (URL userinfo,
expansion defaults, known-prefix credentials, credential keywords and flags, home and long paths,
opaque blobs, e-mail addresses, network addresses and host names, control characters) and then § 7.4's
byte truncation, counted by `countSanitizer()` like a descriptor. It is built from one allowlisted key
of one allowlisted tool, so D1 § 7.1's layer-1 property holds: a tool with no row sends no `purpose`.

### 5.3 What each `descriptors` level sends

| `descriptors` | `descriptor` (unchanged) | `purpose` |
|---|---|---|
| `"full"`, or absent | the sanitized label | the sanitized description, ≤ 120 B |
| `"paths"` | file paths only | **`null`** — it is free text, like a dispatch title |
| `"none"` | `null` | **`null`** |
| any other value | `null` (a config error builds what `none` builds) | **`null`** |

Every seat uses `"full"` (the operator's ruling of 2026-10-25), so every upgraded seat sends it. The
gate is the one `title` already uses in the `PreToolUse` branch: `mode === 'full'`.

### 5.4 Compatibility

| Pair | What happens |
|---|---|
| **an older reporter, the new server** | the key is absent; D1 § 6.0's *missing vs null* makes it `null`; the bubble falls to the phrase table. Nothing is refused, nothing is counted. This is every seat until it upgrades |
| **the new reporter, an older server** — a seat upgraded before its site is deployed, or a multi-site seat one of whose sites lags | the ingest ignores the unknown `data` key, counts `ignored_unknown_fields` and renders the seat `reporter_ahead` (VERSIONING rule 3, D1 § 12.7). No event is lost. **So the server PR deploys before the reporter update is announced** |
| **the new server, the new reporter, an old browser tab** | `action.purpose` is an added member of an object the client reads by key; an old bundle ignores it. `fleet.reload` closes the window (D2 § 8.3) |
| **the schema version** | unchanged — an optional field at a known version is additive (VERSIONING § Wire compatibility) |
| **the reporter version** | each reporter PR moves `REPORTER_VERSION` by a minor and `SchemaVersions::CURRENT_REPORTER_VERSION` with it, in the same PR (`bin/reporter-version-guard.py`); both add an `UPDATES.md` row whose touch is `artifact` alone — no hook, no fixture, no start definition, no config key |
| **the message bound** | D2 § 8.3's worst-case delta is 7,383 B against `feed_outbox.message`'s 8,192 B `CHECK`. `purpose` adds its key and up to 120 B, doubled at worst by JSON escaping — about 250 B. The worked worst case (D2 § 8.3.2) and § 12's rows are **re-measured in the server PR**, which `tools/design/verify-fleet-state.py` enforces |

### 5.5 The upgrade path for seats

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
wake-driven drains     60000 / K.WAKE_GAP_MS          = 60   (one request each)
timer passes           (60000 / K.FLUSH_MS) × K.DRAIN_ROUNDS = 48
health probe           at most                          1
                                                      ───
                                                       109  ≤  RateLimiter::REQUESTS_LIMIT (120 per 60 s)
```

The suite holds that inequality to the three constants and the server's, on the model of the existing
check that `K.SITE_EVENTS_PER_HOUR` equals `RateLimiter::EVENTS_LIMIT`. A burst of a hundred hooks in
a second is therefore one request of a hundred events, then one more a second later. The hourly event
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
| T10 | the request-rate inequality of [§ 6.1](#61-many-tool-calls-a-second-on-one-seat) | holds for the constants in the tree | `K.WAKE_GAP_MS` halved ⇒ 169 > 120 |
| T11 | ingest — `purpose` is a declared field | a batch carrying it is accepted and `ignored_unknown_fields` does not move | the `KindRegistry` row removed ⇒ the counter moves |
| T12 | fold and read — it reaches the wire | the folded seat's `action.purpose` equals the event's; a `tool.start` without the key gives `null`; `mezzanine:rebuild` reproduces it (AT-D2-10's population) | `Projector::toolStart()` not writing the column |
| T13 | `SeatObjectMatchesTheDocumentTest` and `verify-fleet-state.py` | green with D2 § 8.2.1 amended | the member published and not declared, or the reverse |
| T14 | fold wake | with the wait stretched to 30 s, an accepted batch is folded within a second | `signal()` moved before the commit, or removed ⇒ the fold is still asleep |
| T15 | fold wake — the backstop | with no signal sent, the event is folded after one wait period | the timeout removed from `wait()` ⇒ never folded |
| T16 | AT-D2-25, rewritten for the gate | two writers, the first holding its transaction open after its insert: a stream never delivers the second's row before the first's, and delivers both | the gate statement removed ⇒ the second's row is delivered and the first's never is — the stranded row this test has always minted |
| T17 | the gate — no lag | a committed row is returned by the very next tick read, with the clock advanced by nothing | the old `created_at` predicate left in the read |
| T18 | `EveryOutboxWriterTakesTheGateTest` | every `feed_outbox` insert in `app/` is inside `Outbox::transaction()` | an insert added elsewhere |
| T19 | desk — the headline table | one fixture per row of [§ 3.2](#32-the-headline--first-row-that-has-a-value) and [§ 3.7](#37-worked-bubbles) gives the stated lines | any two rows swapped in the module |
| T20 | desk — no raw command | over every fixture, no bubble line equals or contains `action.descriptor` | the phrase table's `Bash` row replaced by the descriptor |
| T21 | desk — a helper's call is not the step | `action.agent_scope: "subagent"` draws no step line | the scope check removed |
| T22 | desk — *Asking:* needs exactly one call | `blocked` with `open_calls: 3` draws no step | the `open_calls == 1` condition removed |
| T23 | `TheBubbleSpeaksTheDocumentsStepPhrasesTest` | D3 § 5.1's phrase table equals the module's, both directions, with the built-in plant `TheDrillDownSpeaksTheDocumentsBadgeLinesTest` uses | a phrase edited on one side |
| T24 | desk — four slots | the *everything at once* fixture draws exactly four lines in [§ 3.6](#36-which-lines-get-the-four-slots)'s order, and the bubble's measured height is within D3 § 12's bound | a fifth line admitted ⇒ `SeatFurnitureNeverOverlapsTest` reds |

---

## 8. Acceptance, as observables

1. A `Bash` call with a description, on an upgraded seat at `descriptors: "full"`, shows that
   description in the desk's bubble and in the drill-down; the monitor still shows the command.
2. The same call on a seat at `"paths"` shows *Running a command* and its spool line holds no
   `purpose` text.
3. A seat on an older reporter shows the phrase table's words and never a raw command in its bubble.
4. A seat with three open dispatches shows *3 helpers: …* with their titles.
5. A `blocked` seat with one open call shows *Asking: …*; the same seat with two shows none.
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
   floor shows the bubble change within about a second of the command starting. The first two are
   queries; the third is a person watching, and is the card's own acceptance.
10. After a working day at the new rate, the stream pool's and the site pool's *max children reached*
    counters have not moved, and no seat counts a `429`.

---

## 9. Which documents change

Each in the PR that makes it true ([§ 10](#10-the-build-in-small-prs)).

| Document | Section | Change |
|---|---|---|
| `EVENT-SCHEMA.md` | § 6.5 `tool.start` | two rows: `purpose`, `purpose_truncated` |
| | § 7.1 | the `Bash` row names its second source; the *a seat can send less* paragraph names `purpose` |
| | § 7.5, AT-2 | one RED fixture for a description |
| | § 3.1 `descriptors` | what `"paths"` and `"none"` drop gains `purpose` |
| | § 9.1 | the *Flush interval* row: 10 s becomes the backstop; the trigger is a spool append. The `stale` arithmetic (60 s heartbeat + 10 s flush) is unchanged, because a heartbeat is not a spool append |
| | § 11.5 | the *Flush trigger* row (the never-built *≥ 50 queued events* leg goes); the two new counters |
| | § 14, § 15, § 16 | rows for `WAKE_LINGER_MS`, `WAKE_GAP_MS`, `DRAIN_ROUNDS`; the decision and its rejected shapes; the build rows |
| `FLEET-STATE.md` | § 2.1 | the fold row: *woken by the ingest, ≤ 1 s backstop* |
| | § 6.1 | the application-clock row loses its tie to the lag |
| | § 6.4 | `calls.purpose`; `feed_outbox`'s comment; the gate row in `plane_state` |
| | § 6.5 | the projection of `tool.start` |
| | § 7.2 | two counters removed |
| | § 8.2.1, § 8.2.2, § 8.3.2 | `action.purpose`; the worked objects and their measured sizes |
| | § 8.3 | the visible-prefix paragraphs are replaced by the gate and its argument; cost (4) becomes *at most one tick* |
| | § 11 AT-D2-25, § 12, § 13 row 47 | the rewritten test; the lag and stall-watch rows removed; the fan-in row's latency cost |
| `FLOOR.md` | § 5.1 | the bubble's row and rules 1, 2 and 4 restated over four lines; the headline table, the phrase table, the slot order; the source word leaves the desk |
| | § 5.2 | the drill-down gains the action's purpose |
| | § 11, § 12, § 13, § 14 | fixtures; no number moves (the box is unchanged); the decision row; item 4's standing instruction (*`task.source` rendered*) superseded for the desk |
| `BOARD-TASK.md` | § 10 | the three conditions' measured state, re-dated, with [§ 1.1](#11-what-the-bubble-shows-today)'s commands |
| `fleet-reporter/UPDATES.md`, `README.md` | the ledger; *Decisions a maintainer should not silently reverse* | two rows; the flush-trigger paragraph |
| `docs/PLAN.md` | § 5 | one sentence: cron supervises and schedules, and carries no agent activity |
| `docs/changelog.d/` | — | one fragment per PR |

---

## 10. The build, in small PRs

Six PRs in two tracks. **Every PR in a row marked *parallel* can be built at once in its own
worktree**; the two reporter PRs touch one file and one version line, so they are built in parallel
and merged one after the other, the second taking the next version.

| PR | Track | What | Depends on | Parallel with |
|---|---|---|---|---|
| **B1** | bubble | **server: `purpose` accepted, stored, published.** `KindRegistry` row, migration, `Projector::toolStart()`, `SeatFacts::action()`, `SeatObject`, D1 § 6.5 and D2 rows, T11–T13 | — | all |
| **B2** | bubble | **reporter: `purpose` sent.** The `PreToolUse` branch, the sanitizer fixture, version bump, `UPDATES.md` row, T1–T4 | merges after B1 is **deployed** ([§ 5.4](#54-compatibility)) | B1, B3, E1, E2, E3 |
| **B3** | bubble | **floor: the bubble rule.** `task-bubble.js`, the painters' model, the drill-down row, D3 § 5.1, fixtures, T19–T24. Reads `action.purpose ?? null`, so it is correct before B1 and B2 land and gains row 3 when they do | — | all |
| **E1** | events | **reporter: the wake.** Watcher, linger, gap, one round, two counters, D1 § 9.1 and § 11.5, version bump, T5–T10 | — | all; merges serially with B2 |
| **E2** | events | **server: the fold's wake.** `FoldWake`, `FoldCommand`, `IngestPipeline`, D2 § 2.1, T14–T15 | — | all |
| **E3** | events | **server: the outbox gate.** `Outbox`, `VisiblePrefix`, `Sweep`, `FeedReloadCommand`, fleet health, D2 § 8.3 and its dependants, T16–T18 | — | all |

**Build order when there is one builder:** B3 (visible at once, on today's wire) → B1 → E3 (the
largest fixed wait on the server, two seconds off every seat with no seat upgraded) → E2 → B2 → E1.

**Then, with no PR:**

- **R1** — deploy to the sandbox (`bin/deploy.sh`); item 7 and item 8 of [§ 8](#8-acceptance-as-observables).
- **R2** — announce the reporter update once B2 and E1 have merged; each seat runs the installer
  ([§ 5.5](#55-the-upgrade-path-for-seats)).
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
  `Bash: cd ~/…/app && composer test -- --filter Export`. A description that names a customer, a
  host or a person is redacted only as far as D1 § 7.3's rules reach: a host name and an e-mail
  address are replaced, a bare personal or project name is not.
- *(B) A separate opt-in key* — nothing new is sent until a seat sets it; every bubble reads *Running
  a command* until then, and it contradicts the standing rule that no update asks a seat to opt in.
- **Recommended and designed: (A).** It is the same class of text as the subagent titles and to-do
  titles every seat already sends, through the same redaction.

**2. Where "the project it is in" comes from (product).** No session on this fleet reports a project,
because every agent starts in its home directory and that label is suppressed by rule.
- *(A) Show the session's label when there is one, and let the room name the project otherwise* — a
  desk in the room *Reports* shows no project line; an agent started inside a checkout named
  `reports` shows *in reports*. Nothing new is sent.
- *(B) A project name set once per seat at install* — every bubble can end *in reports*; it costs a
  config key and an installer question on every seat, and it repeats what the room's plaque says.
- *(C) Derive it from the files and directories each command touches* — follows an agent that moves
  between repositories; it sends a directory name with every call and needs path parsing in the hook.
- **Recommended and designed: (A).** Choose (B) if the word should be in every bubble.

**3. Which boards the site reads (privacy and product).** Two seats declare a board user the site
refuses, because that user is on no board in `BOARD_IDS`.
- *(A) Add their boards to `BOARD_IDS`* — those desks show their cards; those boards' card titles
  become visible to everyone who can see the floor, and the read token must be able to read them.
- *(B) Leave it* — those desks never show a board card and fall to the step and helpers lines.
- **Recommended: (A) for every board whose card titles the floor's viewers may see.** It is a
  configuration change the operator makes; nothing in this plan depends on it.

**4. The board card is still read on a five-minute schedule (product).** card#15489's second is for
agent activity; a card assigned on the board reaches a desk at the next poll.
- *(A) Keep the poll* — a newly assigned card shows up within five minutes.
- *(B) The board notifies the site* — a webhook receiver, a secret to provision on the board, and a
  design of its own; a card shows up in about a second.
- *(C) Poll every minute* — five times the board requests for a one-minute wait.
- **Recommended and designed: (A)**, with (B) as its own card if assignments should be live.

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
- **`PowerShell`'s description**, until one captured payload shows the key.
- **The stream tick as a subscription** (D2 § 13 row 47).

---

## 13. What could falsify it, and what is left undefended

- **The description is not what the model was asked for.** The plan assumes it is a short statement of
  intent. If a harness build stops sending the key, `purpose` is null and the phrase table answers —
  a label lost, never an event lost; `payload_key_missing.tool_input.description` is the existing
  counter family that would show it.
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
- **Not defended: two faults at once** — a lost wake *and* a dead timer, a frozen gate holder *and* a
  failed idle-transaction timeout. Each single fault has its row above.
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
and [§ 6](#6-bursts), by the commands beside them.

**Not validated:** no test, selftest, verifier or browser was run; no code was written, so every
budget in [§ 4.1](#41-step-by-step-with-the-budget-and-what-a-lost-notification-costs) is arithmetic;
the ingest's real response time and the PHP-FPM pools' headroom; `fs.watch` on Windows and macOS; the
gate under a real concurrent load; whether any reader outside this repository depends on
`task.source: "telemetry"`; why the seats at `0.5.0` or later that declare nothing do so; whether the
health probe counts against the request limit (the arithmetic assumes it does).
