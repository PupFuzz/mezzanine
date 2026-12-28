# Plan — the practical half of the UI/UX improvement (card#15935)

**Status:** a proposal for review. Nothing here is built, and no section of `FLOOR.md` or
`FLEET-STATE.md` is amended by this file: § 13 lists the amendments each pull request carries.

**Scope:** the eight practical slices of card#15935 — a roster, readable desks, the agent panel as a
card, one health line, one page shell, the lobby directory, narrow screens, and the admin landing
page. The entertaining half (character animation, idle life, lobby life, wall-screen mode, chimes) is
another designer's. § 14 names the seams the two halves share.

**Mockups:** `docs/design/ux-preview/` — six self-contained HTML files, one per slice 1 to 6 (slice 7
is a frame in `01-roster.html`, slice 8 a frame in `05-page-shell.html`). Every name and task in them
is invented.

Citations are `path:line` at commit `afb71cb4`, with `server/` as the root for code paths. A line
number is a pointer: the named function or element is the claim.

---

## 1. The problem, in the product's terms

A person opens Mezzanine to answer three questions: *is anything waiting on me, what is each agent
doing, and is this picture current.* Today each answer exists on the page and none can be read at a
glance.

| What a viewer meets | Where it comes from |
|---|---|
| Desk lettering 5 to 8 px tall at the default zoom | The scene's type roles are 13 px (name), 10 px (facts) and 7 px (monitor): `public/js/floor/desk-layout.js:62-80`. The camera fits the floor at about 0.72 in a 1,280 px window (`FLOOR.md` § 12, *Floor reference viewport*), and § 4.5 says so itself: "at fit in a small window the desk text is drawn small, and zooming in is how it is read". |
| Nothing says which agent needs a person | The only attention surface is one line per floor on the lobby plaque: `public/js/lobby/lobby-model.js:409` `attention()`. The floor page has none, and the tab title is static: `resources/views/floor.blade.php:2`. No script writes `document.title` (`grep -rn "document.title" server/public/js` prints nothing). |
| "feed: live stream: connected resyncs: 0 store: ok derivation: ok sweep: ok …" | A row of chips in three clusters, `resources/views/partials/floor-page.blade.php:60-82`, worded by `public/js/floor/floor-page.js:327-338` from `public/js/floor/status-strip.js:108`. |
| "update_required", "nothing done for 2s" on a desk | The badge row draws the wire's badge id (`FLOOR.md` § 7.2); the quiet age is `public/js/wire/age-readout.js:98`. |
| "answered by board_card", "at-keyboard · full · moving", "seat clock is +12 ms from the server's", "compose is not configured — set `BOARD_COMPOSE_TOKEN`" | The panel's slots, `resources/views/partials/floor-page.blade.php:186-284`, filled by `public/js/drilldown/main.js:86` `renderDrillDown()`; the compose sentence is `public/js/drilldown/compose-model.js:29`. |
| The panel is one long list | One column of blocks, a `<h4>` each, in the same partial, lines 197-283 (`grep -c '<h4' server/resources/views/partials/floor-page.blade.php` prints how many). |
| Wide empty bands above and below the floor | The stage already takes all the height the chrome leaves (`public/css/mezzanine.css`, `.floor-stage` and `#floor-drawing`). The bands are the camera's fit: the default floor is 1,784 px wide (`FLOOR.md` § 12), so in most windows the fit is bound by width and the height is left over. |
| The directory is cut after two floors; the readings boxes are clipped | The directory and the readings are HTML boxes placed on the drawn board at the board's rectangle (`public/js/lobby/directory.js:159` `dockingEntry()`), on a face of 24 × 15 em (`directory.js:102`). In `lobby-full.png` two plaques fill the face; the rest scroll inside the box behind `public/js/lobby/directory-more.js`'s "3 more floors below". |
| The lobby header and the account links are unstyled | `resources/views/dashboard.blade.php:39` is a bare `<h2>Lobby</h2>`; lines 169-186 are three paragraphs and a form after the lobby section, with no class. |
| The admin landing page is a bare list | `resources/views/console/index.blade.php:10-17`. |

Evidence in pictures: `lobby-full.png`, `floor.png`, `seat.png`, `3d.png` and `admin.png` in the
survey folder the card names. No further screenshots were taken.

---

## 2. The chosen shape, and what was rejected

Six decisions carry the whole plan. Each slice below is an application of them.

**2.1 One attention model, shared by every surface.** *Needs a person* is defined once, as a pure
function over the seat objects the client already holds (§ 3), and read by the roster, the desk tags,
the tab title, the header count and the lobby. The lobby's existing `attention()` already holds the
populations; they are hoisted out of it so that it and the roster call the same code.
*Rejected:* a count computed on the server and added to the snapshot. It would be a second copy of a
rule `FLEET-STATE.md` § 4.1 deliberately leaves to the consumer (`render_state` is the server's;
which states a person should look at is a rendering choice), and it would put a new field in the
first slice.

**2.2 Plain words are a display form, and the technical words stay under "Details".** `FLOOR.md`
already separates what a desk *draws* from what the list and the panel *print* (`desk_label` beside
`label_line`, `public/js/desk/desk-render.js:193`), and § 5.1 marks the drawn forms as not ratified.
The plan fills that existing split with plain words on every glance surface (desk, tag, roster, peek,
lobby chips, card head) and leaves the list rows and the panel's Details byte for byte as they are.
One string is changed at its source because it is the same readout everywhere: the quiet age (§ 3.3).
*Rejected:* rewriting every ratified string in place. It turns one visual improvement into a rewrite
of the tests that re-derive those strings from `FLOOR.md`, and it removes the raw wire values an
operator debugging a seat needs. *Also rejected:* a translation layer applied at paint time over the
old strings (string matching on rendered text), which breaks silently when a string changes.

**2.3 The roster takes the space the floor's shape leaves.** The page computes which dock, under the
drawing or beside it, lets the camera fit the floor larger, and uses that one. The bands exist because a wide floor is fitted into a tall stage; the under-dock puts the roster in
that spare height and keeps the floor at the zoom it has today.
*Rejected:* a fit that covers the stage (it crops desks, against § 4.5's "the whole floor back into
view"), and a fixed side dock (on the default floor at 1,400 × 1,000 it shrinks the fit from about 0.78
to about 0.62 and makes the bands taller; the arithmetic is in § 4.3).

**2.4 Legibility comes from an HTML layer over the drawing, not from bigger scene type.** Name tags
at a fixed 13 px stand over the desks while the camera draws the scene's own nameplate under 11 px.
The 3-D floor already works this way (`public/js/floor3d/floor-labels.js`).
*Rejected:* enlarging the scene's type roles or counter-scaling SVG text. Every desk rect is derived
from those roles and held by `AT-D3-20` (no furniture overlaps); larger type means a larger furniture
box, a new default map and a re-run of every layout gate, for text that would still be 8 px on a
phone.

**2.5 The panel is re-arranged, never re-plumbed.** `renderDrillDown()` writes by `data-panel-*`
slot, and `DrillDownModuleWiringTest` holds the slot set both ways. The card moves the slots inside
the markup and adds a few; no slot is removed, so nothing the panel shows today can be lost.

**2.6 The health line names what is wrong.** It is the worst true statement in a sentence, and with
two or more problems it lists each. It is never one word such as *degraded*, which
`FLEET-STATE.md` § 8.2.4 forbids on the wire and `FLOOR.md` § 5.3 forbids on the page ("three separate
indicators, never one aggregate"). The three indicators stay separate rows one click away.

---

## 3. The shared rules every slice reads

### 3.1 Which agents need a person

All fields are in `GET /api/fleet/snapshot` today (`FLEET-STATE.md` § 8.2.1) and are patched by the
stream. Nothing new is asked of the server.

| Tier | Predicate | Counted in the title and the header? | Why |
|---|---|---|---|
| **Needs you** | `render_state == "blocked"` and the client can confirm the seat | yes | An attention request is open: `FLEET-STATE.md` § 4.4. |
| **Stuck** | `render_state == "stalled"` and the client can confirm the seat | yes | An API error stopped the turn; `api_error_type` says which. |
| **Worth a look** | `link_state == "live"` and (`context.used_pct >= 80` or `longest_open_call.started_received_at` is 10 minutes or more before the corrected clock) | no — flagged on the row | The lobby's existing parts (b) and (c), thresholds `lobby-model.js:88-90`. |
| everything else | — | no | |

Rules that keep it honest:

- **Keyed on `render_state`, never `activity_state`.** A `stale` seat whose activity is `blocked`
  renders `stale` and is in no tier (`lobby-model.js:398`, `FLEET-STATE.md` § 4.2). The page does
  not re-derive the collapse.
- **"The client can confirm the seat"** is `FLOOR.md` § 2.3 row 5, carried on the desk model as
  `unconfirmed` (`desk-render.js:355`). An unconfirmed seat draws an empty chair and is counted in no
  tier: a count in a tab title is a claim about now.
- **The count is shown only while the page is live.** When the feed status is anything but *live*
  (`status-strip.js:63`), the title and the header pill read *not live* in place of a number (§ 4.4).
  A stale "(0)" in a pinned tab is the quiet failure `FLOOR.md` § 9 exists to prevent.
- **`step.asked` is not used for the predicate.** It "stays true over an approved command until the
  request resolves" (`FLEET-STATE.md` § 4.11), and the seat reads `blocked` for that whole time. So
  *needs you* can be true for the length of an approved command. That is D2's stated behaviour and
  this plan does not mask it; § 15 lists it as a known false positive.
- **Why `idle` is not a tier.** A finished agent is often waiting for its next instruction, but
  `idle` is also the normal resting state of every agent overnight. Counting it would make the number
  permanently non-zero. `idle_since` and `idle_nudge_after_s` exist for a machine consumer
  (`FLOOR.md` § 5.6); the roster shows *finished* and its age and leaves the judgement to the viewer.
  Owner decision D1 offers the alternative.

**Order.** *Needs you* first, earliest `blocked_since` first (a comparison of the seats' own claims,
as `attention()` does it, never an age). Then *stuck*, earliest `activity.last_received_at` first.
Then every other agent in the floor's desk order, which does not change as agents start and finish,
so rows do not jump about. Ties break on `(install_id, seat_id)`.

### 3.2 How long

`FLOOR.md` § 2.4 admits four durations and forbids subtracting a seat-clock time. The roster obeys it.

| State | "How long" on the row | Basis | Clock |
|---|---|---|---|
| needs you | *since 14:31* | `blocked_since` | the agent's own; a timestamp, never a duration |
| stuck | *last activity 11m ago* | `activity.last_received_at` | server |
| working, a call open | *2m 05s* after the step's words | `action.started_received_at` | server |
| working, no call open | *last activity 4s ago* | `activity.last_received_at` | server |
| finished | *last activity 42m ago* | `activity.last_received_at` | server |
| gone quiet, away | *not heard from for 2h 06m* | `delivery.last_receipt_at` | server |

So the most important rows cannot say *waiting 12 minutes* today. Closing that needs a server-clock
twin of `blocked_since` on the seat object, which `FLOOR.md` § 7.1 records as deliberately not taken
by card#8075. It is the one new server field this plan proposes, and it is the last pull request
(§ 12, PR 11), outside every first slice.

### 3.3 The wording table

"Glance" means the desk, the tag, the roster, the peek card, the lobby chips and the card's head.
"Details" means the panel's Details and the text list, which keep today's words.

**States** — the chip's word. Today: the glyph strings in `public/js/desk/desk-poses.js:18-28`, which
`FLOOR.md` § 7.1 calls "an unratified display form"; the lobby's chips print the raw member
(`lobby-model.js:140`).

| Internal (`render_state` → today's chip) | A viewer reads |
|---|---|
| `working` → *working* | **working** |
| `working`, turn open and no call → *thinking* | **thinking** |
| `idle` → *asleep* (lobby chip: *idle*) | **finished** |
| `blocked` → *attention* | **needs you** |
| `stalled` → *stalled* | **stuck** |
| `unknown` → *question* | **unsure** |
| `catching_up` → *replay* | **catching up** |
| `stale` → *empty-chair* | **gone quiet** |
| `offline` → *empty-chair* | **away** |
| `disabled` → *monitor-off* | **paused** |
| a value the page does not know → *unrecognised* | **unrecognised** (unchanged) |

**State lines** — the line under the chip. Today: `desk-render.js:126` `labelLine()` over
`desk/state-words.js:34-43`.

| Today | Glance | Details |
|---|---|---|
| *working* | *working* | unchanged |
| *finished — nothing done for 4m 12s* | *finished · last activity 4m 12s ago* | follows the quiet-age change below |
| *waiting on a human since 14:31:00 (seat clock)* | *needs you since 14:31*; the card's head adds *(agent's clock)* | unchanged |
| *API error — rate_limit (rate limit)* | *stuck — rate limit*, the phrase from `state-words.js:46-59` | unchanged: the raw value stays on the line |
| *API error — unrecognised* | *stuck — an error this page does not know* | unchanged, raw |
| the seven `unknown_reason` sentences | unchanged: they are already sentences | unchanged |
| *replaying history* | *catching up on older reports* | unchanged |
| *no data since 14:18:00 — no data for 11m* | *not heard from since 14:18 · 11m* | unchanged |
| *no data yet* | *has not reported yet* | unchanged |
| *reporting disabled* | *reporting is switched off* | unchanged |
| *was: working (last event 12:47, seat clock)* | *before that: working (12:47, agent's clock)* | unchanged |
| *this state is 1m 57s behind — as of 14:23:14* | *this picture is 1m 57s behind* | unchanged |
| *sending nothing* | *reporter set-up problem — sending nothing* | unchanged |

**Ages.** One change at the source, because it is one readout on every surface:

| Today (`wire/age-readout.js`) | Becomes | Note |
|---|---|---|
| *nothing done for 2s* (line 98) | *last activity 2s ago* | The lobby already words the same kind of fact this way (*last activity 12s ago*, `FLOOR.md` § 4.1 floor totals). `FLOOR.md` § 2.4's wording row changes with it. |
| *nothing done yet* (line 52) | *no activity yet* | The lobby's existing `NO_ACTIVITY_YET`, `lobby-model.js:96`. |
| *running for 2m 05s* (line 112) | unchanged | |
| *no data for 11m* | unchanged in Details; the glance form is in the table above | |
| the duration format, `wire/duration.js:79` | unchanged | *4m 12s* is already plain. |

**Badges on the desk and the roster.** Today the chip is the wire id. The id and its full sentence
stay in Details (`FLOOR.md` § 7.2's drill-down column, `public/js/drilldown/drilldown-model.js`).

| Wire id | Glance | | Wire id | Glance |
|---|---|---|---|---|
| `update_required` | **update needed** | | `epoch_reset` | counter restarted |
| `config_invalid` | **set-up problem** | | `seq_gap` | reports missing |
| `fold_lag` | **running behind** | | `seq_collision` | reports clashed |
| `lossy` | reports lost | | `clock_skew` | clock is off |
| `batches_rejected` | reports refused | | `reporter_ahead` | newer than server |
| `harness_contract_moved` | tool changed | | `derivation_error` | state incomplete |
| `reporter_behind` | reporter is older | | `statusline_degraded` | status line failing |
| `value_clamped` | value out of range | | `index_overflow` | too much at once |
| `counters_omitted` | counters cut | | `invalid_tool_name` | bad tool name |
| `bad_session_id` | bad session id | | an id the page does not know | counted in *⚠ +N*, as today |

The population is `FLOOR.md` § 7.2's table; `tools/design/verify-floor.py` G7 already holds that table
to D2's set, and the new column joins it so a badge added to D2 reds until it has a word.

**The health line** — today's chips, `status-strip.js:29-49` and `lobby-model.js:632`.

| Today | The line says | Tone | In the readings |
|---|---|---|---|
| *feed: live*, every indicator *ok* | *Live · all systems normal* | ok | *Live updates: live* |
| *feed: connecting* | *Connecting…* | notice | *Live updates: connecting* |
| *feed: reconnecting* | *Reconnecting — showing the last known floor* | notice | *reconnecting* |
| *feed: feed down — polling* | *Not live — updates stopped at 14:18, checking every few seconds* | problem | *down, polling* |
| *feed down — polling; the stream opened and never spoke (check the proxy: D2 § 8.3 R1)* | *Not live — the connection opened and sent nothing* | problem | the full sentence, unchanged |
| *feed: feed unavailable — polling* | *Not live — this server is not answering* | problem | unchanged |
| *feed: not live since 14:18:07* (signed out) | *Signed out at 14:18 — sign in to continue* | problem | unchanged |
| *feed: reload required* | *A new version is ready — reload this page* | problem | unchanged |
| *stream: connected* / *not connected* | not on the line | — | *Connection: connected* |
| *resyncs: 0* | not on the line | — | *Catch-ups this visit: 0* |
| *store: ok* / *down* | *Database unavailable* when `down` | problem | *Database: ok* |
| *derivation: ok* / *lagging* / *stalled* | *state is running behind* / *State has stopped updating* | notice / problem | *State calculation: ok* |
| *sweep: ok* / *stalled* | *Idle-agent check has stopped — a dead agent may still look busy* | problem | *Idle-agent check: ok · last run 14:31:02* |
| *ingest: last receipt 14:31:05* | not on the line | — | *Last report from any agent: 14:31:05* |
| *building: 16 seats · 14 live* | not on the line | — | *Building: 16 agents · 14 reporting* |
| *some art failed to load* | *some pictures failed to load* | notice | unchanged |
| *not reported*, or a value the page does not know | *`<label>`: `<raw value>`* | notice, never ok | the raw value |
| *14:31 (your local time)*, *sky: night*, *times: your local time (GMT-5)* | not on the line | — | three rows, unchanged words |

**The agent card** — today's headings and lines, `partials/floor-page.blade.php:187-283`.

| Today | The card says | Where the old words go |
|---|---|---|
| *Desk mezzanine — The Burrow* | the name, with the floor under it | the heading's accessible name stays *Desk `name` — `floor`* |
| *Close — back to the floor* | a ✕ button | its accessible name, unchanged |
| *State: working — working* | the chip and the glance state line | — |
| *Desk: working · at-keyboard · full · moving* | — | Details, *Desk*, unchanged |
| *Current task* | *Task* | — |
| *answered by board_card* | *from the task board*; `todo` reads *from its to-do list*; any other source prints its raw value | Details, *Task source*, unchanged |
| *Latest step* and *Current action* | *Doing now* — the bubble's own line (*Now: …*, *Asking: …*, *Last: …*, `desk/task-bubble.js:135`) and *running for 2m 05s* | the tool, purpose, file, descriptor, start, scope, *last:* line and monitor move to Details, *Current action*, unchanged |
| *Say something to this desk* | *Say something to this agent* | — |
| *compose is not configured — set `BOARD_COMPOSE_TOKEN`* | *Messages are not set up on this server.* | Details prints the sentence as it is today, setting name included. The sentences are `BOARD-TASK.md` § 15.11's, which gains a "card says" column. |
| *Interns — open: 1* | *Helpers — 1 open* | see owner decision D4 |
| *Recent activity* rows: *tool.start · 14:29:03 (seat clock) · 14:29:03 · 2s* | *14:29:03  Started a command* (table below) | each row's full form is its `title` and its Details line |
| *Transport*, *Derivation*, *Reporter*, *Badges*, *Session*, *Counters*, *Raw* | under *Details — technical readings*, closed | unchanged |

Recent-activity kinds, from `FLEET-STATE.md` § 3.2: `turn.start` *Started a turn*, `turn.end`
*Finished a turn*, `tool.start` *Started a command*, `tool.end` *Finished a command*,
`subagent.spawn` *A helper started*, `subagent.stop` *A helper finished*, `compaction.start` *Began
tidying its memory*, `compaction.end` *Finished tidying its memory*, `attention.request` *Asked for a
person*, `attention.resolved` *Got its answer*, `session.start` *Session started*, `session.end`
*Session ended*. A kind outside this list prints its raw value.

**Nouns.** *seat* becomes *agent* wherever a viewer reads it (*16 seats · 14 live* → *16 agents · 14
reporting*; *Seat tokens* → *Agent tokens*; *no seats held* → *no agents here*). *Desk* stays: it is
the furniture. *Client* and *fleet* do not appear in viewer text (`FLOOR.md` § 4.1 already holds the
discrepancy sentence to that).

---

## 4. Slice 1 — the roster beside the floor

Mockup: `ux-preview/01-roster.html`.

### 4.1 Today

- The desks as text are a `<details>` closed by default under the drawing:
  `partials/floor-page.blade.php:294-299`, painted by `floor-page.js:234` `paintDesks()` from
  `public/js/desk/desk-list.js` `deskListRow()`. Each row is every fact the desk model emits, a line per fact, in
  the technical words.
- It is a guaranteed home: `FLOOR.md` § 4.5 ("the desks are also given as text, below the drawing, at
  every size") and § 5.1 ("every fact the desk does not draw … is guaranteed in the drill-down and
  the desk list"), held by `TheListViewRendersEveryDeskMemberTest` and `TheNewDeskKeepsEveryLeafTest`.

### 4.2 Behaviour

The roster is a list of cards, one per agent on the drawn floor (the same population `paintDesks()`
lists: every desk the frame placed and every seat on the overflow row; every held seat while no
layout is held). A card shows the agent's face, its name, the state chip, the task and one line of
what it is doing and for how long, in § 3's order and words. A row in the *worth a look* tier carries
a small flag and its reason (*context 91 % full*, *a call running 40m 12s*).

A card is a link to the desk's own address (`/floor/{floor}/{seat_id}`, `FLOOR.md` § 4.4). A plain
click calls the page's existing `openDesk()` (`floor-page.js:204`), which opens the panel, and also
asks the camera to bring the desk into view when it is outside it. The camera move is a viewer's move
and animates nothing in § 6.2's sense (`FLOOR.md` § 4.5, *the camera is navigation*).

The header of the roster reads *Agents*, then *2 need a person · 6 on this floor*. With none it reads
*6 on this floor* and never *all quiet*: that would be a claim over agents the page may not be able
to confirm (the lobby's rule, `lobby-model.js:395`).

**The existing Desks list is reused, not duplicated.** It keeps its element, its ids, its rows and its
tests, and becomes the roster's last part: a disclosure named *All readings as text*, closed by
default. The roster's cards are the summary; that list remains the complete text render § 4.5
requires. One container holds both, so there is one place on the page where agents are listed.
*Rejected:* deleting the list and letting the card's Details be the only text home. It is the cleaner
page, but it reverses an operator ruling (card#11058) and removes what the 3-D page's no-WebGL
statement points at ("every desk is listed below"). Owner decision D5 offers it for later.

### 4.3 Layout

The roster docks **under** the drawing or **beside** it. The page picks the dock that lets the camera
fit the floor larger:

```
zoom_under  = min(W / fw, (H − 148) / fh)
zoom_beside = min((W − 300) / fw, H / fh)
dock = zoom_under >= zoom_beside ? "under" : "beside"
```

`W` × `H` is the box the stage and the roster share (read off their common container, never off the
stage, so the choice cannot feed back into itself); `fw` × `fh` is the floor's extent, which the
frame already carries for the camera's fit (`wire/camera.js:416` `fitZoom()`); 148 px is the
under-dock's height and 300 px the beside-dock's width. It is a pure function, re-asked when the
container resizes or the floor's extent changes. Under 700 px of width the dock is always *under*
and the cards stack (§ 10).

Worked on the picture in `floor.png` (window 1,400 × 1,000; default floor about 1,784 × 855 with its
back wall; shared box about 1,400 × 876 once the strip is a header pill, § 7):
under gives `min(0.785, 0.851) = 0.785`; beside gives `min(0.617, 1.02) = 0.617`. The under-dock wins:
the floor keeps the zoom it has today (it is bound by width either way), about 57 px of height is
spare, and the roster stands where `floor.png` shows about 110 px of empty band. The floor's extent used here is read off the screenshot's proportions,
not measured from the scene; § 15 says so.

Sizes: an under-dock card is 232 × 76 px in one row that scrolls sideways when the agents do not fit;
a beside-dock card is the column's width; the face is 44 × 48 px; the name is 15 px bold, the task
13 px, the age line 12.5 px. Tier headings (*Needs a person*, *Working*, *Resting*, *Away*) appear in
the beside-dock and on a phone, where there is height for them.

### 4.4 The tab title and the header count

- Floor page: `(2) The Greenhouse · Mezzanine`. Lobby: `(3) Mezzanine`. The number is the count of
  *needs you* and *stuck* agents **in the building**: the client holds every install's seats on both
  pages (`FLOOR.md` § 4.4), and a pinned tab should mean the same thing whichever page it is on.
- No agents needing a person: no prefix. Not live: `(not live) The Greenhouse · Mezzanine`.
- The header carries the same count as a pill, *2 need you*. It is a disclosure listing each such
  agent with its floor, each a link to its desk's address. While no layout is held the page cannot
  name an agent's floor (`FLOOR.md` § 9 F17), and the names are listed without links.
- The title is written only when its text changes.

### 4.5 Data

Everything is on the seat object today: `render_state`, `link_state`, `blocked_since`,
`api_error_type`, `activity.last_received_at`, `action.started_received_at`, `context.used_pct`,
`longest_open_call.*`, `task.*`, `step.*`, `character.species`. The task and *doing now* lines are
the thought bubble's own (`desk/task-bubble.js:255` `taskBubble()` and `linesUnder()`), so the
roster, the bubble and the card's head speak one sentence. A desk that draws no bubble reads *No task
reported*.

### 4.6 Accessibility, performance

- The roster is a `<section>` labelled *Agents on this floor*, its cards a `<ul>` of links. The tier
  is in each card's text, so order and colour are not the only carriers. Chip colours are the
  existing `--state-*` tokens on `--state-ink` (held apart by `tools/design/state-chip-colours.py`);
  the roster's panel colour joins that tool's checked surfaces.
- The header of the roster is a polite live region. It changes only when a count changes.
- Focus: opening from a card hands focus to the panel and closing hands it back to that card, which
  is `PanelFocus`'s existing rule for a list row (`floor-page.js:197`).
- No animation is added; nothing here needs a `prefers-reduced-motion` branch.
- Rows are keyed by seat and kept for as long as the seat is listed; a repaint writes only text that
  changed and re-orders with `wire/arrange.js`, exactly as `paintDesks()` does. The 1 s tick
  (`floor-page.js:447`) re-reads ages: at most one text write per card per second, and none for a card
  whose line did not change. A face is drawn once per `(seat, species, pose)` and kept.

### 4.7 Files, tests, proof

- New: `public/js/desk/roster.js` (pure: `rosterModel(desks, seats, nowMs)`, `attentionCount(seats,
  confirmed)`, `dockFor(box, extent)`); its probe and PHP test beside `tests/Feature/Desk/`.
- Changed: `public/js/lobby/lobby-model.js` (the blocked, stalled, context and long-call populations
  exported as per-seat predicates; `attention()` calls them — no behaviour change),
  `public/js/desk/state-words.js` (the plain tables of § 3.3), `partials/floor-page.blade.php`,
  `public/js/floor/floor-page.js`, `public/css/mezzanine.css`.
- Tests that change: `Floor/FloorPageWiringTest` (new ids), `Floor/fake-floor-page.mjs`,
  `Floor/panel-keyboard-probe.mjs` and `ThePanelTakesAndGivesBackTheKeyboardTest` (the list's
  disclosure has a new name), `tools/design/floor-chrome.browser.mjs` (the reveal is gone, § 8),
  `tools/design/floor3d.browser.mjs` (it names the Desks section). `TheDesksListNamesItsOwnFloorTest`,
  `TheListViewRendersEveryDeskMemberTest`, `TheNewDeskKeepsEveryLeafTest` and
  `Floor/TheDirectoryPlaqueReadsWhatTheClientHoldsTest` must pass unchanged; the last is what proves
  the hoist changed nothing.
- New checks, each seen failing once: a `stale` seat whose activity is `blocked` is in no tier; an
  unconfirmed seat is counted nowhere; a not-live feed yields *not live* and no number; `dockFor()`
  on the worked boxes above; the model over `fx-lobby.json`'s runs.
- Proof: the PHP suite, `tools/design/floor-chrome.browser.mjs`, and a before/after screenshot of
  `/floor/{floor}` at 1,400 × 1,000 and at 390 × 844.

---

## 5. Slice 2 — readable desks

Mockup: `ux-preview/02-readable-desks.html`.

### 5.1 Today

The desk's lettering is SVG text in scene pixels, scaled by the camera
(`public/js/floor/painter.js`). The 3-D floor's labels are HTML at 12 px, kept from overlapping by
`public/js/floor3d/label-cull.js:25` (`mezzanine.css`, `.floor3d-label`).

### 5.2 Behaviour

**Name tags (2-D).** While the camera's zoom draws the scene's nameplate under 11 px (zoom below
11 ÷ 13 ≈ 0.85), every desk wears a tag over its nameplate: a state dot, the agent's name and the
state's word, at a fixed 13 px. The camera moves the tags with the floor and never shrinks them. When
a desk is narrower on screen than 150 px the tag drops the state word and keeps the dot and the name,
cut with an ellipsis at the desk's width. At or above that zoom the tags are withdrawn, because the
drawing's own nameplate is at least as large.

A tag for an agent that needs a person has a ring, so those desks stand out at any zoom.

**Peek card.** Pointing at a desk with a mouse, or moving keyboard focus onto it, shows a card beside
it: face, name, chip, task, *doing now*, and the age line — the roster card's content, from the same
model. It is not shown for touch: a tap opens the agent card, as it does today, and that is the
enlarged view on a phone. It closes on pointer-leave, blur, Escape and any camera move.

**Plain words on the drawing.** The desk's drawn forms take § 3.3's glance words: the chip, the state
line, the badge chips and the quiet age. Nothing about the desk's rects changes; the new strings pass
through the same `fit()` cut as today's.

**The 3-D floor** takes the plain words and the peek card. Its labels are already fixed-size HTML
with a cull, so it needs no tag layer. Nothing else about it changes in this slice.

### 5.3 Layout

`#floor-tags` is one HTML layer over `#floor-drawing`, inside `.floor-stage`. The camera is applied
to the layer as one CSS transform, and each tag counter-scales by one custom property set on the
layer, which is how the lobby's boxes ride its camera today (`lobby/directory.js:77` `boxStyles()`).
A tag is 24 px tall; the peek card is 300 px wide, placed on the side of the desk with more room and
kept inside the stage.

### 5.4 Data

The roster model's rows (§ 4), and each desk's rect from the frame's `desk_positions`. No new field.

### 5.5 Accessibility, performance

- Tags are `aria-hidden` and take no pointer events: the desk under each is already a link named by
  its `seat_id` (`painter.js:523-526`), and a click falls through to it. There is no second tab stop
  and no second name in the accessibility tree.
- The peek card is `role="tooltip"`, tied to the focused desk with `aria-describedby`, and never the
  only place a fact is shown.
- Tag text is `--lobby-plaque-ink` on `--lobby-plaque` (12.4:1 by the WCAG formula over those two
  tokens); the ring is a second cue beside the dot's colour and the word.
- No transition on tags; the peek card appears without one under `prefers-reduced-motion`.
- A camera move writes one transform and one custom property on the layer, for any number of desks.
  A tag's own position is written when its desk's rect changes, and its text when its row changes.
  The mode (*off*, *full*, *tight*) is one attribute on the layer, changed when the zoom crosses a
  bound.

### 5.6 Files, tests, proof

- New: `public/js/floor/desk-tags.js` (pure: mode for a zoom, tag rect for a desk rect), its probe.
- Changed: `floor-page.js` (owns the layer and the peek for both routes), `floor/painter-renderer.js`
  and `floor3d/main.js` (each reports its camera and a hovered or focused desk to the page),
  `desk/desk-render.js` and `desk/desk-poses.js` (glance forms), `wire/age-readout.js:52,98`,
  `floor/desk-layout.js` (the badge chip's word), `floor3d/floor-labels.js`, `mezzanine.css`.
- Tests that change with the words: `Desk/TheDeskSpeaksTheDocumentsWordsTest` (re-derives from
  `FLOOR.md`, so it follows the amendment), `Floor/TheAgeReadoutReadsTheServerClockTest`,
  `Floor/AnOutOfDateReporterIsMarkedOnTheDeskTest`, `Floor/SeatFurnitureNeverOverlapsTest` (widths of
  the new strings), `Floor/AnInternRidesTheElevatorTest`, `Floor/desk-leaves-probe.mjs` with
  `Floor/desk-leaves/*.json`, `Floor/fixtures/fx-scene.json`, `fx-reporter.json`, `fx-snack.json`,
  `fx-intern-walk.json` (regenerated by their generators where one exists, `tools/design/gen-fx-*.mjs`),
  `Lobby/lobby-probe.mjs`, `DrillDown/DrillDownRendersTheSeatTest`, and
  `tools/design/verify-floor.py`'s § 7.1 and § 2.4 cells. The full population is
  `grep -rln "nothing done\|update_required\|'asleep'\|'attention'\|empty-chair" server/tests tools/design`.
- Proof: the PHP suite, `python3 tools/design/verify-floor.py`, `tools/design/floor-fixture.browser.mjs`,
  `tools/design/floor3d.browser.mjs`, and before/after screenshots at fit and at zoom 1.

---

## 6. Slice 3 — the agent panel as a card

Mockup: `ux-preview/03-agent-card.html`.

### 6.1 Today

`partials/floor-page.blade.php:186-284`: a heading, a close button, and one column of blocks, filled by `drilldown/main.js:86`. Its content rules are `FLOOR.md` § 4.3's table and § 5.2.

### 6.2 Behaviour

The card's first screen, top to bottom:

1. **Head** — the agent's picture (its own character, in its current pose), name, floor, the state
   chip and the glance state line. Close and *Retry what could not be loaded* are here.
2. **Warnings**, each only while true and never folded: the currency label (*before that: …*), the
   lag line, the *sending nothing* note, the badge chips in plain words, and the *unrecognised
   values* block.
3. **Task** — the title, its reference, where it came from.
4. **Doing now** — the bubble's step line, the elapsed time, the open-call count.
5. **Say something to this agent** — an operator's only, as today.
6. **Context** — the bar and the percentage.
7. **Helpers** — the count and the list.
8. **Recent activity** — the newest five rows in plain words; *Older activity* loads more.
9. **Details — technical readings** — a `<details>`, closed by default.

**Rule: a warning is never folded.** If any block inside Details holds a failure statement
(*unavailable*, or a refusal), the summary reads *Details — some readings could not be loaded*, which
is the panel model's existing `can_retry`. Details keeps the state the viewer left it in for as long
as the page is open; no setting is stored.

### 6.3 Nothing is lost — every slot, and where it stands

| `FLOOR.md` § 4.3 row | Slots (`data-panel-…`) | In the card | Amendment to § 4.3 |
|---|---|---|---|
| header | `seat`, `floor`, `state`, `line`, `currency`, `clock` | head; `currency` and `clock` in warnings | the row adds the picture and says the line is the glance form |
| the desk's render | `desk`, `note` | `desk` to Details; `note` in warnings | the row says where each stands |
| unrecognised values | `unrecognised-heading`, `unrecognised` | warnings | none |
| current task | `task`, `task-ref`, `task-source`, `task-degraded` | Task; `task-source` also in Details in its raw form | the row adds the plain source words |
| latest step | `step`, `step-purpose`, `step-file` | Details, *Current action* | merged heading *Doing now* |
| current action | `action`, `action-started`, `action-elapsed`, `action-scope`, `open-calls`, `monitor`, `last-kind` | `action-elapsed` and `open-calls` in *Doing now*; the rest in Details | as above |
| context gauge | `context-bar`, `context`, `context-tokens`, `context-source`, `context-age` | bar and percentage in view; tokens, source and age in Details | the row says so |
| interns | `interns-open`, `interns-statement`, `interns` | in view | wording only (D4) |
| recent activity | `activity-statement`, `activity`, `floor-panel-more` | in view, five rows | the row adds the plain kind words and the five-row first view |
| transport | `transport-asof`, `receipt`, `quiet`, `heartbeat`, `no-data-since`, `skew`, `spool`, `oldest-unsent`, `seq-epoch`, `last-seq` | Details | none: the stamp rule is untouched |
| derivation | `derivation-asof`, `lag`, `computed-at`, `cursor` | Details; `lag` also in warnings while the badge is up | the row says the lag line is shown twice by design: once as a warning, once under its stamp |
| reporter | `reporter-asof`, `reporter-version`, `reporter-platform`, `uptime`, `enabled`, `selftest` | Details | none |
| badges | `badges-since`, `badges` | Details; plain chips in warnings | the row adds the chip words |
| session | `session`, `session-started`, `session-source`, `session-project`, `session-harness`, `model` | Details | none |
| console | `console` | in view, under Task (an operator's only) | none |
| compose | `compose`, `compose-target`, `compose-text`, `compose-post`, `compose-receipt` | in view | `BOARD-TASK.md` § 15.11 gains the card's sentence per row |
| raw | `state-version`, `raw-seq-epoch`, `raw-last-seq` | Details, last | none |
| counters (in the partial; § 5.2 owns them) | `counters-asof`, `counters`, `reporter-counters-since`, `reporter-counters-statement`, `reporter-counters`, `predicates-statement`, `predicates` | Details | none |

New slots: `portrait`, `chip`, `plain-line`, `doing`, `flags`, `details-note`. Each is written by
`renderDrillDown()` and declared in the partial, so `DrillDownModuleWiringTest` holds them both ways.
`FLOOR.md` § 4.3's other rules stand as written: *a label goes with its value*, *the panel and the
keyboard*, *read off the seat object alone* (the head, the warnings and *Doing now* all come from the
seat object, so they draw when the detail request fails, § 9 F11), and *there is no retirement block*.

### 6.4 Layout

Desktop: the card stands where the panel does, docked right inside the stage, 440 px wide, the
window's height less 24 px, scrolling inside. The picture is 92 × 100 px. With the roster docked
beside the floor, the card covers the roster's column rather than the floor. Phone: a sheet from the
bottom, at most 85 % of the height (today's rule at `mezzanine.css`'s 600 px query, kept).

### 6.5 Data

The seat object, the seat detail and the timeline, as today (`FLOOR.md` § 4.3's two requests). The
picture is the character the floor already draws for the seat, from the art modules `floor-page.js`
loads for both routes. No new field.

### 6.6 Accessibility, performance

- The card is the same non-modal `<section>` with the same heading id; `PanelFocus` and Escape are
  untouched. Details is a native `<details>`, so it is a keyboard disclosure with no script.
- Headings are `<h4>` in `--lamp` on `--panel` (10.7:1); body text `--dim` on `--panel` (7.3:1).
  Both figures are computed from the tokens in `mezzanine.css:56-63`, not measured in a browser.
- The 1 s tick re-renders the panel today (`floor-page.js:447-455`); `put()` writes a slot only when
  its text differs, and the picture is redrawn only when the pose or the species changes.

### 6.7 Files, tests, proof

- Changed: `partials/floor-page.blade.php`, `drilldown/main.js`, `drilldown/drilldown-model.js`
  (the glance members, the plain kind words), `drilldown/compose-model.js` (the card sentence beside
  each existing one), `mezzanine.css`, `FLOOR.md` § 4.3 and § 5.2, `BOARD-TASK.md` § 15.11.
- Tests that change: `DrillDown/DrillDownModuleWiringTest` (new slots),
  `DrillDown/DrillDownRendersTheSeatTest`, `DrillDown/TheDrillDownDrawsNoLabelWithoutItsValueTest`
  (labels that moved), `DrillDown/DrillDownRendersTheInternsTest` (D4's word),
  `Floor/TheNewDeskKeepsEveryLeafTest` with `Floor/desk-leaves-probe.mjs` (the panel half reads
  slots), `Floor/TheDrillDownDrawsTheDesksOwnMotionTest`, `Floor/AnUnrecognisedMemberRendersAsUnrecognisedTest`,
  `Compose/compose-probe.mjs` with `Compose/AtC1ToC4ComposeGateAndWriteTest`,
  `Floor/panel-keyboard-probe.mjs`, `tools/design/floor-chrome.browser.mjs` (it measures the panel
  against the strip and the camera row).
- A new check, seen failing once: every `data-panel-*` slot in the partial at `afb71cb4` is in the
  partial after the change. The slot list is derived by the test from `git show
  afb71cb4:server/resources/views/partials/floor-page.blade.php`'s attribute names, frozen into the
  test as the set the slice promises to keep.
- Proof: the PHP suite and before/after screenshots of `/floor/{floor}/{seat}` with Details closed
  and open.

---

## 7. Slice 4 — one plain health line

Mockup: `ux-preview/04-health-line.html`.

### 7.1 Today

The strip is ten chips in three clusters (`partials/floor-page.blade.php:60-82`), mono type, one row
that scrolls sideways. `FLOOR.md` § 4.2 gives each chip "its WORDS alone, with no coloured state dot
… a dot waits until the strip's model carries a tone per chip". The lobby shows the same readings in
a box on the wall (`dashboard.blade.php:126-146`).

### 7.2 Behaviour

`status-strip.js` gains `healthLine(strip)`: a pure function returning `{ tone, text, problems }`
from the strip it already builds. The mapping is § 3.3's health table. The rules:

- `tone` is the worst of the rows': *problem* over *notice* over *ok*.
- With one row not *ok*, the text is that row's sentence. With several, it is *N problems —* and each
  row's short form.
- **Nothing is ok by default.** A row is *ok* only on the exact values the table lists (*live*; `ok`).
  *not reported*, a value the page does not know, and *connecting* are *notice*. This keeps
  `lobby-model.js:620-626`'s property that an unknown value can never be shown as ok.
- The line is one button in the header. Pressing it opens the readings: every chip the strip has
  today, one row each, with a plain label, the technical label beneath it, the value, and a tone dot
  beside the value's word. The page's event log is the last item.
- **Loud, not hidden.** A *problem* tone turns the pill red and bold. The statements and banners of
  `FLOOR.md` § 9 are untouched and still take the full width under the header, so a failure is on
  the page in words whether or not the readings are open.

### 7.3 Layout

The pill is in the header's right side, 32 px tall, its text cut with an ellipsis past 46 characters
on a wide window and reduced to its dot and first two words under 700 px. The readings open as a
panel under it, 430 px wide, or the full width on a phone. The strip's own row (40 px) is removed,
and the drawing gains it.

### 7.4 Data

`FleetClient#feed` and `fleet{}`, as today. No new field. The lobby reads the same function over the
same inputs, so its *Building readings* box is replaced by the same pill and panel (§ 9).

### 7.5 Accessibility, performance

- The pill is a `<button aria-expanded>` whose text is its accessible name; the tone is in the words,
  and the dot is decoration. The pill's text is in a polite live region, written only when it
  changes. Problems also raise the existing `role="alert"` banner.
- The panel closes on Escape and on a press outside, and returns focus to the pill.
- Tones on the dark shell: `--ok` text is not used; the pill's text is `--ink` on `--panel-2` for ok
  and notice, and `#ffe1db` on `#4a2420` for problem (10.9:1, computed).
- No motion. The reduced-motion row *last message HH:MM:SS* (`status-strip.js:120-122`) moves into
  the readings with the others.
- `healthLine()` runs on each render over about ten rows; the DOM is written only on a change.

### 7.6 Files, tests, proof

- Changed: `floor/status-strip.js` (`healthLine()`, a `tone` and a plain `label` per row),
  `lobby/lobby-model.js:632` `indicators()` (a `plain` label beside `label`),
  `partials/floor-page.blade.php` and `partials/floor-header.blade.php` (the chips keep their ids and
  move into the header's panel), `floor-page.js:327-338`, `dashboard.blade.php`, `lobby/main.js`,
  `mezzanine.css`, `FLOOR.md` § 4.2 (the chrome list), § 5.3 and § 5.5 (the line and its table).
- Tests that change: `Floor/FloorPageWiringTest` and `Lobby/LobbyPageWiringTest` (ids unchanged,
  parents changed — both should pass as they are if they only set-difference ids; a builder confirms
  by running them first), `Floor/TheStripCountsTheClientsOwnResyncsTest`,
  `Floor/fleet-client-probe.mjs`, `Lobby/LobbyRendersTheFleetSnapshotTest`,
  `tools/design/floor-chrome.browser.mjs` (it measures the strip's row),
  `tools/design/floor-ride.browser.mjs` (the cab prints the feed line).
- New checks, each seen failing once: every feed status in `status-strip.js:29-49` and every enum
  value of `fleet.db`, `fleet.fold` and `fleet.sweep` (`FLEET-STATE.md` § 8.2.4) has a row in the
  table; an unknown value and *not reported* yield *notice*; two problems yield both names.
- Proof: the PHP suite and screenshots of the pill in the ok state and, from a fixture with
  `fleet.sweep: "stalled"`, in the problem state.

---

## 8. Slice 5 — the page shell

Mockup: `ux-preview/05-page-shell.html`.

### 8.1 Today

`layouts/app.blade.php:130-133` is a header holding the page's `<h1>` (the view's title) and a
`@yield('header')`. The lobby adds nothing to it and prints *Lobby* as a bare `<h2>`; the floor adds
the building's counts and *Back to the lobby* (`partials/floor-header.blade.php:6-7`) and a second
*Lobby* link in its camera row (`partials/floor-page.blade.php:107`); the console adds its own nav
with *Back to the floor* (`console/layout.blade.php:12-24`); the account links exist only at the
bottom of the lobby (`dashboard.blade.php:169-186`).

### 8.2 Behaviour

One header on every page the layout serves:

- **Brand** — *Mezzanine*, a link to the lobby.
- **Where you are** — *Lobby*; on a floor page the floor's name as a second item; *Admin* for an
  account that may open the console (`@can('operate')`). The current page is marked
  `aria-current="page"`.
- **Right side**, on the pages that hold the live stream (the lobby and both floor routes): the
  attention count (§ 4.4) and the health line (§ 7). On admin and account pages neither is shown:
  those pages open no stream, and a number that cannot update would go stale in place.
- **Account menu** — a native `<details>`: the signed-in address, *Second factor confirmed*,
  *Recovery codes and authenticator*, *Remembered browsers*, *Sign out* (the existing `logout` form).

The nav, the right side and the menu are rendered only for a session the `auth` and `mfa` middleware
would admit; the sign-in, challenge and enrolment pages keep the brand alone. The builder reads the
predicate from the `mfa` middleware and uses that one, not a second copy (the group at `routes/web.php:145`).

The page's one `<h1>` stays in the header, after the brand; it is the page's name and is styled as
the current item. *Lobby* as an `<h2>` and the console's *Back to the floor* are removed, as is the
floor's second *Lobby* link: the header is the way back on every page.

**The floor fills the window.** `.page-floor main` is `100dvh` tall: header, the floor's own row
(name and camera controls), the stage, the gesture hint, and the roster. The sections that remain
below (*Overflow*, the event log is in the readings) start below the fold, so the 56 px reveal
(`--reveal`, `mezzanine.css:162`) is removed and the drawing gains it too.

### 8.3 Layout

Header 56 px, wrapping to a second row under 600 px. Nav items are 34 px pills; under 700 px they
show icons with their names as accessible names. The account menu is 270 px wide, right-aligned.

### 8.4 Data, accessibility, performance

- No fleet data. The address shown is `auth()->user()->email`, as the lobby prints today.
- `<nav aria-label="Mezzanine">`; the menu is a disclosure, keyboard-operable with no script, and
  works with JavaScript off. A skip link to the page's main content is the header's first element.
- Focus rings are the sheet's existing `:focus-visible` (2 px `--lamp`).
- The ride's arrival reader must stay the one script in the `<head>`, before the stylesheet
  (`TheRideArrivalIsTheLayoutsTest`); the shell adds no script.

### 8.5 Files, tests, proof

- Changed: `layouts/app.blade.php`, `dashboard.blade.php`, `partials/floor-header.blade.php`,
  `partials/floor-page.blade.php` (the second *Lobby* link), `console/layout.blade.php`,
  `mezzanine.css`, `floor-page.js:137` (it reads `a.floor-home` for the cab's lobby stop: it reads
  the brand link instead), `FLOOR.md` § 4.2's chrome list.
- Tests that change: two populations, each a command run at `afb71cb4` from `server/`.
  `grep -rl "app-header\|Back to the lobby\|floor-home\|console-nav\|Admin console" tests ../tools/design`
  prints `Floor/FloorPageWiringTest`, `Floor/fake-floor-page.mjs`, `Floor/fleet-client-probe.mjs`,
  `Floor/panel-keyboard-probe.mjs`, `tools/design/floor-fixture.browser.mjs` and
  `tools/design/floor-ride.browser.mjs`.
  `grep -rl "Sign out\|two-factor.codes\|Signed in as" tests` prints `RememberedBrowserSettingsTest`,
  `RememberedBrowserTest`, `SignOutEverywhereElseTest`, `TwoFactorEnrolmentStatesTest`,
  `TwoFactorMoveAuthenticatorTest`, `TwoFactorRecoveryCodesTest` and `TwoFactorResetSurfaceTest`; each
  is read to see whether it asserts the lobby's markup or only names the route. Also
  `Admin/ConsoleShellTest` (`test_every_registered_module_is_linked_from_every_console_page`),
  `Admin/FreshUserReachesTheDashboardTest`, `Admin/AnObserverReadsTheFleetTest` (an observer is shown
  no *Admin*), `ThePageChromeIsOneLinkedStylesheetTest` and `TheRideArrivalIsTheLayoutsTest` (both
  should pass unchanged).
- New checks, each seen failing once: every route the layout serves to a second-factor session
  carries the nav and the account menu; the sign-in page carries neither; an observer's header has no
  *Admin*.
- Proof: the PHP suite, and before/after screenshots of `/dashboard`, `/floor/{floor}`, `/admin` and
  the recovery-codes page.

---

## 9. Slice 6 — the lobby directory

Mockup: `ux-preview/06-lobby-directory.html`.

### 9.1 Today

The directory's plaques and the readings are HTML boxes moved onto the drawn board while the board's
face can hold 24 × 15 em of text, and docked under the room otherwise (`lobby/directory.js:133`
`homeFor()`, `FLOOR.md` § 4.1 and decision 72). On the board the list scrolls inside its box, and
`directory-more.js` says how many floors are below. Five floors do not fit a face two plaques tall.

### 9.2 Behaviour

- **The plaques leave the wall.** The directory is a column beside the drawn room, as tall as its
  plaques; the page scrolls and nothing inside the column does. Every floor is visible without a
  press. A plaque keeps every part it has today (name, rooms, agents and desks, the chips, the marker
  row, the attention rows, the totals; `lobby/directory.js:238` `plaqueRow()`), in the glance words.
  A counted chip agrees with its count: *1 needs you*, *2 need you*.
- **The board carries the building.** In the plaques' place on the wall: *5 floors · 16 agents*, *3
  need a person* (absent when none do, never *all quiet*), the building's state chips, and *14 of 16
  reporting · last activity 3s ago*. It is short enough to fit the board's face at every size the
  board is shown at, and it docks under the room by the existing rule when the face is too small.
- **Floors keep their order.** A floor with an agent needing a person is ringed, not moved: floor 1
  stays floor 1, so the list does not reshuffle while it is being read.
- **The readings and the event log** leave the wall for the header's health line (§ 7), the same
  control as on the floor.
- *Refresh*, the camera buttons and the gesture hint stay with the drawing.

*Rejected:* keeping the plaques on the board with compact one-line rows. Five fit, the sixth clips
again, and the attention rows (the reason to read the directory) are what a compact row drops.
*Also rejected:* docking the directory under the room whenever it overflows the board. On this
install it always overflows, so the board would be permanently blank.

This moves a thing the operator placed (card#12113: the directory on the board). It is owner decision
D3, with the compact alternative.

### 9.3 The building-wide summary

| Part | Source | Rule |
|---|---|---|
| *5 floors* | the composed floors, `lobby-model.js:212` `floors()` | the plaques' own count |
| *16 agents* | `fleet.seats_total`, read from the wire | never recounted (`FLOOR.md` § 4.1, `AT-D3-15`); when the page holds a different number the existing discrepancy sentence stands beside it |
| *14 of 16 reporting* | `fleet.seats_live` | as above |
| *3 need a person* | § 3.1 over every seat the page holds | a claim about now: confirmed seats only |
| the chips | `stateChips()` (`lobby-model.js:140`) over every held seat | the plaque's own function, one more caller |
| *last activity 3s ago* | the latest `activity.last_received_at` over every held seat | `floorTotals()`'s existing rule and wording (`lobby-model.js:474`) |

### 9.4 Layout

At 900 px and wider: two columns, the room at 1.15 parts and the directory at 0.85, the directory at
least 340 px. The room keeps its camera; its box is the column's width by the window's height less
the header, at least 420 px. Under 900 px: the summary, the plaques, then the room. A plaque is the
column's width, its name 17 px, its lines 13.5 px.

### 9.5 Accessibility, performance

- The directory is an `<ol>` under a heading, each plaque's header its one link, with today's
  accessible name (*The Greenhouse, 2 working · 1 finished …*).
- Plaque text is `--lobby-plaque-ink` on `--lobby-plaque` (12.4:1) and its dim text
  `--lobby-plaque-dim` (5.9:1), as today; the attention rows are `#8a4b10` on the same cream (6.5:1,
  computed).
- The plaques are patched in place today (`directory.js:320-374`); that stays. The summary is four
  text nodes written on change.
- `directory-more.js` is deleted with its button and its test: with no inner scroll, nothing is
  "below". `data-camera-scrolls` leaves the list for the same reason.

### 9.6 Files, tests, proof

- Changed: `dashboard.blade.php`, `lobby/main.js`, `lobby/directory.js` (the docking entry places one
  box, the summary), `lobby/lobby-model.js` (`buildingSummary()`), `lobby/building-scene.js` (the
  readings' rect leaves the scene), `mezzanine.css`, `FLOOR.md` § 4.1 (the table's rows, decision 72,
  § 12's *Directory dock width* and *Directory title wrap width*).
- Deleted: `lobby/directory-more.js`, `Lobby/TheDirectorySaysWhatIsBelowTest`,
  `Lobby/lobby-more-probe.mjs`.
- Tests that change: `Lobby/LobbyPageWiringTest`, `Lobby/TheLobbyIsADrawnRoomTest`,
  `Lobby/lobby-page-probe.mjs`, `Lobby/lobby-room-probe.mjs`, `Lobby/TheDirectoryListsTheComposedFloorsTest`
  (chip words), `Lobby/LobbyRendersTheFleetSnapshotTest`, `tools/design/lobby-directory.browser.mjs`,
  `tools/design/sleeper-zs.browser.mjs` and `tools/design/headless-chromium.mjs` (each names the
  directory). `Floor/TheDirectoryPlaqueReadsWhatTheClientHoldsTest` (AT-D3-27) should pass unchanged
  apart from the chip words.
- New checks, each seen failing once: a building of twelve floors renders twelve plaques and no
  scrolling ancestor shorter than its content (`lobby-directory.browser.mjs`); the summary's agent
  count is the wire's when the held count differs.
- Proof: the PHP suite, `tools/design/lobby-directory.browser.mjs`, and before/after screenshots of
  `/dashboard` at 1,400 × 1,000 and 390 × 844.

---

## 10. Slice 7 — narrow screens

Mockup: the phone frame in `ux-preview/01-roster.html`.

**Today.** One media query at 600 px (`mezzanine.css`, last block) shortens the hint, shrinks the
header and docks the panel at the bottom. The drawing takes every touch (`touch-action: none`).

**Behaviour, under 700 px.**

- Header: brand, the attention count as a number, the health line as its dot (its words are its
  accessible name and open on a press), the account menu.
- The stage is 55 % of the window's height and at least 320 px, at fit, with tags in their tight
  form. One finger pans and two pinch, as today.
- The roster is under it, its cards full width and stacked under tier headings, scrolling with the
  page. A press on a card opens the agent card as a bottom sheet over the roster.
- The lobby stacks: summary, plaques, room.
- Every press target is at least 44 × 44 px (roster cards, pills, the close button).

**What is deliberately not done.** No separate phone view and no minimum size: `FLOOR.md` § 4.5's
ruling ("no minimum and no substitute view") stands. The page scrolls from the roster, not from the
drawing, because the drawing owns its touches; 45 % of the height is left for that.

**Files.** `mezzanine.css` only, plus the `dockFor()` bound from § 4.3.
**Tests.** `tools/design/floor-chrome.browser.mjs` sweeps window sizes and gains 390 × 844 and
844 × 390 rows: no horizontal page scroll, the roster's first card within the first screen and a half,
the panel inside the window.
**Proof.** That tool, and screenshots at both sizes of the floor, the open card and the lobby. A real
phone has not been used on this design (§ 15).

---

## 11. Slice 8 — the admin landing page

Mockup: the last frame of `ux-preview/05-page-shell.html`.

**Today.** `console/index.blade.php:10-17` prints `App\Admin\ConsoleModules::all()` as a list, and
every console page repeats the modules as a pill row (`console/layout.blade.php:12-24`).

**Behaviour.** The landing page is a grid of cards, one per module, in the list's order. A card is
one link: the module's name, a count where the module has one, a one-line description, and at most
one line that asks for action.

| Card | Count | Action line, only when true |
|---|---|---|
| Agents | agents not retired | *N need a reporter update* (the `update_required` badge) |
| Agent tokens | tokens not revoked | *N issued and never used* |
| Floors | floors in the layout | — |
| Rooms | rooms not retired | *N on no floor* |
| Room maps | rooms with an authored map | — |
| Building layout | — | *Last saved …*, through `<x-utc-time>` |
| Users | accounts not retired | — |

Each count is read by `ConsoleController` through the same class that module's own index page uses to
list its rows, so the number on the card and the length of the list it opens cannot differ. Those
classes are not named here: they were not read for this plan, and the builder's first step is to cite
each (§ 15). A count that cannot be read prints *count unavailable* on its card; it never prints 0.

The pill row on the other console pages stays and gains *Overview* as its first item. The cards'
descriptions are shortened from `ConsoleModules`' `blurb`s, which stay the one source.

**Accessibility.** The grid is a `<ul>`; the count is inside the link's text (*Agents, 16*). Cards are
`--panel` on `--ground` with a 1 px `--line` edge and the sheet's focus ring.
**Performance.** One count per card, on a page a person opens; no script.
**Files.** `app/Http/Controllers/Admin/ConsoleController.php`, `app/Admin/ConsoleModules.php`,
`console/index.blade.php`, `console/layout.blade.php`, `mezzanine.css`.
**Tests.** `Admin/ConsoleShellTest` (its module-link test reads every console page), and a new test
per count against a seeded fixture, with one that forces a read to fail and sees *count unavailable*.
**Proof.** The PHP suite and a before/after screenshot of `/admin`.

---

## 12. Build order

Each pull request is one builder and one review. `mezzanine.css` is the one stylesheet the layout may
link (`ThePageChromeIsOneLinkedStylesheetTest`), so every visual pull request touches it; each adds
its rules in a block of its own under a banner comment, which keeps two open pull requests from
editing the same lines. "Parallel" below means no other shared file.

| # | Pull request | Slices | Depends on | Parallel with |
|---|---|---|---|---|
| 1 | The attention and roster model, and the plain-word tables (pure modules and tests; nothing on a page changes) | 1 | — | 2, 3 |
| 2 | The health-line model (pure, with tests) | 4 | — | 1, 3 |
| 3 | The page shell: header, nav, account menu on every page | 5 | — | 1, 2 |
| 4 | The health line on the floor pages and the lobby | 4 | 2, 3 | 10 |
| 5 | The roster on the floor pages, the dock, the tab title and the header count | 1, 5 | 1, 4 | 8, 10 |
| 6 | Plain words on the desk, name tags and the peek card; the 3-D floor's words | 2 | 1, 5 | 8, 10 |
| 7 | The agent card | 3 | 1, 5 | 8, 10 |
| 8 | The lobby directory and the building summary | 6 | 1, 4 | 5, 6, 7, 10 |
| 9 | The narrow-screen pass | 7 | 5, 7, 8 | 10 |
| 10 | The admin landing page | 8 | 3 | 4 to 9 |
| 11 | *Waiting 12m*: a server-clock twin of `blocked_since` | 1 | 5; its own D2 amendment | — |

6 and 7 both edit `partials/floor-page.blade.php` and `floor-page.js`, in different regions; they are
ordered, not parallel. Pull request 11 changes what the server publishes and is ask-first.

### The first three, ready to brief

**PR 1 — the attention and roster model.**
Build `server/public/js/desk/roster.js`, a pure module with no DOM and no import of
`wire/animation-set.js`:
- `needsPerson(seat)` and `worthALook(seat, nowMs)` per § 3.1, built from per-seat predicates
  exported from `lobby/lobby-model.js` (hoist them out of `attention()` at line 409; `attention()`
  must then call them and behave exactly as before).
- `rosterModel(desks, seats, nowMs)` returning rows `{ key, seat_id, tier, chip, state, task, doing,
  age, flags }` in § 3.1's order, where `desks` is the frame's desk models and the task and doing
  lines are the desk model's `bubble` (`desk/task-bubble.js`).
- `attentionCount(seats, isConfirmed)` and `titleFor(count, live, pageName)` per § 4.4.
- `dockFor(box, extent)` per § 4.3.
- The plain tables of § 3.3 (state words, glance state lines, badge words) in
  `desk/state-words.js`, beside `LABEL`; nothing reads them yet except this module.
Tests: a Node probe driven by a PHP test in `tests/Feature/Desk/`, in the style of `desk-probe.mjs`
with `DrivesTheDeskClient`, over `tests/Feature/Floor/fixtures/fx-lobby.json` and a small fixture of
its own covering: a `stale` seat whose activity is `blocked` (no tier); an unconfirmed `blocked` seat
(not counted); two `blocked` seats ordered by `blocked_since`; a `stalled` seat with a null
`api_error_type`; a null `context` (never flagged); a 10-minute `longest_open_call` under a
seconds-old `action`; not live (no number). Plant each defect once and watch its check fail.
`TheDirectoryPlaqueReadsWhatTheClientHoldsTest` must pass unchanged. Amend `FLOOR.md` § 4.1's
attention-line row to say the populations are shared with the roster, and add § 3.1 of this plan to
`FLOOR.md` § 4.2 as *the roster's tiers*. No page changes; no screenshot.

**PR 2 — the health-line model.**
In `server/public/js/floor/status-strip.js`, add a `tone` (`ok`, `notice`, `problem`) and a plain
`label` to every row `statusStrip()` returns, and export `healthLine(strip)` returning `{ tone, text,
problems }` per § 7.2 and § 3.3's health table. `lobby/lobby-model.js`'s `indicators()` gains the
plain label; its `value` stays the wire's raw string. Nothing paints the result yet.
Tests: a probe and PHP test beside `Floor/TheStripCountsTheClientsOwnResyncsTest`, asserting: every
constant in `status-strip.js:29-49` and every enum value `FLEET-STATE.md` § 8.2.4 lists for `db`,
`fold` and `sweep` has a row (derive the enum values from the document, as
`TheDeskSpeaksTheDocumentsWordsTest` derives its words); an unknown value and *not reported* are
`notice` and never `ok`; before the first message the tone is `notice`; two problems are both named;
`ok` requires *live* and three `ok`s. Plant an unknown value mapped to `ok` and watch it fail. Amend
`FLOOR.md` § 5.3 and § 5.5 with the line's table and § 4.2's sentence about the dot ("a dot waits
until the strip's model carries a tone per chip") to say the model now carries one. No page changes.

**PR 3 — the page shell.**
In `server/resources/views/layouts/app.blade.php`, replace the header at lines 130-133 with § 8.2's:
a skip link, the brand link to `route('dashboard')`, a `<nav aria-label="Mezzanine">` with *Lobby* and
(under `@can('operate')`) *Admin*, the page's `<h1>` as the current item, `@yield('header')`, and the
account `<details>` with the address, *Recovery codes and authenticator* (`route('two-factor.codes')`),
and the `logout` form. Render the nav and the menu only for a session the `mfa` middleware would
admit, using that middleware's own predicate. Remove `dashboard.blade.php:39` (the *Lobby* `<h2>`,
kept as a visually hidden heading for `aria-labelledby`) and lines 169-186 (the account links);
remove *Back to the floor* from `console/layout.blade.php:22`; in `partials/floor-header.blade.php`
keep `#floor-fleet-counts` and replace the *Back to the lobby* pill with nothing, pointing
`floor-page.js:137` at the brand link (give it the `floor-home` class's replacement, one selector, and
update `Floor/fake-floor-page.mjs`); remove the second *Lobby* link at
`partials/floor-page.blade.php:107`. Style it in a new block of `mezzanine.css` using the existing
tokens (`--panel`, `--line`, `--lamp`, `.pill`). Do not add a script to the `<head>` and do not link a
second stylesheet. Update the tests § 8.5 lists; add the three new checks there and see each fail
once. Amend `FLOOR.md` § 4.2's chrome list. Prove with the PHP suite and before/after screenshots of
`/dashboard`, `/floor/{floor}`, `/admin` and the recovery-codes page at 1,400 × 1,000 and 390 × 844.

---

## 13. Amendments to the ratified documents

Each is a diff to the owning section in the pull request that makes it true, with the reason beside
it. None is made by this plan.

| Document, section | What changes | PR | Supersedes |
|---|---|---|---|
| `FLOOR.md` § 2.4, wording table | the quiet age reads *last activity N ago*; *nothing done yet* reads *no activity yet* | 6 | the verbatim wording of card#9209's table, with the operator's sign-off (D2) |
| § 4.1, the lobby table, decision 72, § 12 *Directory dock width* | the plaques stand beside the room; the board carries the building summary; the readings move to the health line; `directory-more` retires | 8 | card#12113's directory on the board, card#12187's dock rule for the plaques (D3) |
| § 4.1, attention-line row | its populations are named as shared with the roster | 1 | nothing |
| § 4.2, *the page around the room* | the header and nav; the health line in place of the strip row; the roster; no reveal; the sections below | 3, 4, 5 | card#11045 PR-A's chrome list and the operator's *closed by default* ruling for the desks section, which becomes the roster's last part |
| § 4.2, *the floor is legible without hover* | name tags under a stated zoom; the peek card | 6 | nothing: it adds the means to the stated end |
| § 4.3, the panel table | § 6.3's column, row by row; *a warning is never folded* | 7 | the panel's single-column order |
| § 4.5, the list-view bullet | the list is the roster's last part, *All readings as text* | 5 | "in the first of the sections below the room" |
| § 5.1, glance set; § 7.1, chip paragraph | the chip's words and the glance state lines of § 3.3, ratified in place of "an unratified display form" | 6 | the glyph strings as display words |
| § 5.3, § 5.5 | the health line's table and tones | 2, 4 | "each chip its WORDS alone, with no coloured state dot" |
| § 7.2 | a *glance word* column | 6 | the raw id on the desk's badge row |
| § 12 | rows for the tag threshold (11 px), the roster's docks (148 px, 300 px), the narrow bound (700 px) | 5, 6 | nothing |
| § 13 | one decision row per ruling taken from § 16 | each | — |
| `BOARD-TASK.md` § 15.11 | a *card says* sentence beside each existing one | 7 | nothing |
| `FLEET-STATE.md` § 8.2.1, § 6.5 | a server-clock twin of `blocked_since`, version-bearing | 11 | card#8075's "what was deliberately NOT taken" |

`tools/design/verify-floor.py` re-derives several of these cells from the document on every run, so
an amendment and its code must land in one pull request or that gate reds.

---

## 14. Conditions shared with the entertaining half

- **Files both halves will edit:** `public/css/mezzanine.css`, `public/js/floor/floor-page.js`,
  `resources/views/partials/floor-page.blade.php`, `resources/views/dashboard.blade.php`,
  `public/js/lobby/main.js`. This plan edits no scene, walk, animation or paint module
  (`floor/scene.js`, `floor/walks.js`, `wire/animation-set.js`, `floor3d/*-paint.js`,
  `lobby/building-paint.js`).
- **What this half declares:** the stage's box can change size when the roster's dock changes; the
  renderer already re-reads it (`floor-page.js`'s `ResizeObserver`). `#floor-tags` sits above the
  drawing and below the panel; it takes no pointer events. The lobby's room becomes one column of
  two at 900 px and wider.
- **What the other half can rely on:** `needsPerson()` is pure and exported, so a chime can be driven
  from a change in its answer without a second definition of attention. The shell is one `<header>`
  and the roster one `<section>`, so a wall-screen mode can hide both with two rules.
- **What neither can check alone:** that a new idle or lobby animation does not overlap a name tag or
  the board's summary. The check is a screenshot of both halves together, before either is released.

---

## 15. What could falsify this, and what was not verified

**Hazards, and the check that catches each.**

| Hazard | Check |
|---|---|
| The count says 0 while an agent waits, because the page is not live | § 3.1's rule and PR 1's *not live* case |
| *Needs you* persists through an approved, running command (`step.asked` semantics) | none on the client; it is D2's behaviour. It is visible as a *needs you* agent whose *doing now* line is running. PR 11's field does not fix it either |
| A plain word hides a raw value an operator needs | every raw value stays in Details and the list; PR 7's kept-slots check |
| An unknown health value shown as ok | PR 2's planted-defect test |
| The dock choice oscillates as the stage resizes | `dockFor()` reads the shared container, never the stage; a test resizes the stage alone and sees no change |
| Tags and the scene's nameplate both drawn large | the mode is a pure function of zoom with one bound; a probe at 0.84 and 0.86 |
| A badge added to D2 has no plain word | `verify-floor.py` G7 over the new column |
| The shell's nav shown to a half-signed-in session | PR 3's sign-in and enrolment page checks |

**States deliberately not defended.** A viewer with JavaScript off sees the shell and the placeholders,
as today. A floor of more than about forty agents makes the under-dock a long sideways scroll; the
whole building in `floor.png` holds 16 agents, and the beside-dock and the tier order still put
attention first. Two browser tabs show independent counts; nothing shares state between tabs.

**Not verified.**

- The mockups were validated as balanced, network-free HTML. They were not opened in a browser, so
  their rendering is unseen.
- The floor extent used in § 4.3's worked example (about 1,784 × 855) is read off `floor.png`, not
  from the scene. The builder computes it from the frame.
- Contrast figures are computed from the sheet's colour tokens by a script with the WCAG formula,
  not measured on a rendered page. `--state-ink` on `--state-stalled` computes to 5.5:1, the lowest
  of the chips used here.
- How the 2-D renderer exposes its camera and a hovered desk to the page (`floor/painter-renderer.js`)
  was not read; § 5.6 assumes it can report both.
- How a single character is drawn outside the scene, for the roster's face and the card's picture,
  was not read. If the art modules cannot draw one character on its own, PR 5 ships the roster with
  the state dot in the face's place and the picture follows.
- The classes behind each admin count (§ 11), and the `mfa` middleware's predicate (§ 8.2).
- Whether `FloorPageWiringTest` and `LobbyPageWiringTest` constrain an element's parent as well as
  its id.
- No test, PHP suite or browser job was run for this plan. Every "should pass unchanged" above is a
  prediction.
- The full set of `task.source` values; § 3.3 words the two the bubble names
  (`task-bubble.js:168`) and prints any other raw.
- Nothing was tried on a real phone, a touch screen or a screen reader.
- The branch was cut at `afb71cb4`; `origin/dev` has since moved by one commit, which was not read.

---

## 16. Decisions for the product owner

Each has a recommendation, and the plan is written to the recommendation.

**D1 — What counts as "needs a person"?**
Example: at 09:00 four agents finished overnight and are asleep, one is asking permission, one hit a
rate limit. (a) Count asking and stuck: the tab reads *(2)*. (b) Count asking only: *(1)*, and the
rate-limited agent is ringed but uncounted. (c) Also count finished agents: *(6)*.
**Recommendation: (a).** A stuck agent will not move without someone looking; a finished one is the
normal resting state and would keep the number above zero all day.

**D2 — The words.** § 3.3's table, in particular: *needs you*, *stuck*, *finished* (for the sleeping
agent, where the chip says *asleep* today), *gone quiet* and *away*, *last activity 2s ago* in place
of *nothing done for 2s*, and *update needed* in place of `update_required`.
Example: a sleeping agent's chip reads *finished* and its line *finished · last activity 42m ago*.
**Recommendation: accept the table as written;** any word is a one-line change in
`desk/state-words.js` afterwards.

**D3 — The lobby directory leaves the wall.**
Example: with five floors, (a) every floor is a plaque in a column beside the room and the board
shows *5 floors · 16 agents · 3 need a person*; (b) the plaques stay on the board as one-line rows
(name and chips), which fits five and clips the sixth, and loses each floor's attention rows.
**Recommendation: (a).** It reverses where card#12113 put the directory, which is why it is asked.

**D4 — *Interns* or *helpers*?** The bubble already says *Helper: …* and the panel and the lobby say
*interns*.
Example: *Helpers — 1 open* on the card and *2 helpers* on a plaque, or *Interns — 1 open* and *2
interns* with the bubble changed to *Intern: …*.
**Recommendation: *helpers* everywhere a viewer reads it;** *intern* stays the documents' and the
code's word.

**D5 — Keep the full text list?** The roster reuses it as *All readings as text*, closed, under the
cards.
Example: (a) keep it: one extra disclosure under the roster, a technical line per fact for each
agent when opened; (b) delete it and make the card's Details the only complete text view.
**Recommendation: (a) now.** (b) reverses the ruling on card#11058 and can be taken later on its own.

**D6 — The clock label on the wait.** `FLOOR.md` § 2.4 requires a time claimed by the agent's machine
to be labelled as such.
Example: the roster card reads *needs you since 14:31*, and the agent card's head reads *Waiting on a
person since 14:31 (agent's clock)*; or both carry the label.
**Recommendation: the label on the card's head only,** with the `clock is off` badge marking an agent
whose clock is wrong by enough to matter.

**D7 — Build *waiting 12m*?** It needs a new server field (PR 11).
Example: *needs you · waiting 12m* in place of *needs you since 14:31*.
**Recommendation: yes, last,** after the roster has been used for a while with the timestamp.
