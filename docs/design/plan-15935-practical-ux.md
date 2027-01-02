# Plan — the practical half of the UI/UX improvement (card#15935)

**Status:** a design, built in the pull requests of § 12. What is built is in `FLOOR.md` § 13 rows 123 to 132
and the sections they cite, and where the two differ `FLOOR.md` is right. §§ 1 to 17 are written mostly as they
stood before the build (§ 9.3's *As built* bullet and D3's answer are later); § 18 is a later amendment, built too.

**Scope:** the eight practical slices of card#15935 — a roster, readable desks, the agent panel as a
card, one health line, one page shell, the lobby directory, narrow screens, and the admin landing
page. The entertaining half (character animation, idle life, lobby life, wall-screen mode, chimes) is
`docs/design/plan-15935-delight.md`, another designer's. § 14 names the seams the two halves share.

**Mockups:** `docs/design/ux-preview/` — six self-contained HTML files for this half, `01-` to
`06-`, one per slice 1 to 6 (slice 7 is a frame in `01-roster.html` and one in
`04-health-line.html`, slice 8 a frame in `05-page-shell.html`). Every name and task in them is
invented. The folder's seventh file, `delight-acts.html`, is the entertaining half's.

Citations are `path:line` at commit `00021d54` (`origin/dev` when this revision was written), with
`server/` as the root for code paths. A line number is a pointer: the named function or element is
the claim.

**What the review changed** (the findings are in § 17's table, each with the section that now
answers it): the health line no longer certifies a dead fleet as healthy and never shortens a
problem (§ 3.2, § 7); polling keeps the count (§ 3.2); one module decides who needs a person for both
halves (§ 3.1); five glance words were false and are corrected (§ 3.4); the agent card keeps every
activity row reachable (§ 6); no pull request ships code that nothing reads (§ 12); the lobby
directory's move was asked first, with both options drawn, and is answered (§ 9, D3); the server field for *waiting
12m* is dropped (§ 3.3).

---

## 1. The problem, in the product's terms

A person opens Mezzanine to answer three questions: *is anything waiting on me, what is each agent
doing, and is this picture current.* Today each answer exists on the page and none can be read at a
glance.

| What a viewer meets | Where it comes from |
|---|---|
| Desk lettering 5 to 8 px tall at the default zoom | The scene's type roles are 13 px (name), 10 px (facts) and 7 px (monitor): `public/js/floor/desk-layout.js:62-80`. The camera fits the floor at about 0.72 in a 1,280 px window (`FLOOR.md` § 12, *Floor reference viewport*), and § 4.5 says so itself: "at fit in a small window the desk text is drawn small, and zooming in is how it is read". |
| Nothing says which agent needs a person | The only attention surface is one line per floor on the lobby plaque: `public/js/lobby/lobby-model.js:409` `attention()`. The floor page has none, and the tab title is static: `resources/views/floor.blade.php:2`. No script writes `document.title` (`grep -rn "document.title" server/public/js` prints nothing). |
| "feed: live stream: connected resyncs: 0 store: ok derivation: ok sweep: ok …" | A row of chips in three clusters, `resources/views/partials/floor-page.blade.php:60-82`, worded by `public/js/floor/floor-page.js:327-338` from `public/js/floor/status-strip.js` `statusStrip()`. |
| "update_required", "nothing done for 2s" on a desk | The badge row draws the wire's badge id (`FLOOR.md` § 7.2); the quiet age is `public/js/wire/age-readout.js:98`. |
| "answered by board_card", "at-keyboard · full · moving", "seat clock is +12 ms from the server's", "compose is not configured — set `BOARD_COMPOSE_TOKEN`" | The panel's slots, `resources/views/partials/floor-page.blade.php:186-285`, filled by `public/js/drilldown/main.js` `renderDrillDown()`; the compose sentence is `public/js/drilldown/compose-model.js:29`. |
| The panel is one long list | One column of blocks, a `<h4>` each, in the same partial (`grep -c '<h4' server/resources/views/partials/floor-page.blade.php` prints how many). |
| Wide empty bands above and below the floor | The stage already takes all the height the chrome leaves (`public/css/mezzanine.css`, `.floor-stage` and `#floor-drawing`). The bands are the camera's fit: the default floor is 1,784 px wide (`FLOOR.md` § 12), so in most windows the fit is bound by width and the height is left over. |
| The directory is cut after two floors; the readings boxes are clipped | The directory and the readings are HTML boxes placed on the drawn board at the board's rectangle (`public/js/lobby/directory.js:159` `dockingEntry()`), on a face of 24 × 15 em (`directory.js:102`). In `lobby-full.png` two plaques fill the face; the rest scroll inside the box behind `public/js/lobby/directory-more.js`'s "3 more floors below". |
| The lobby header and the account links are unstyled | `resources/views/dashboard.blade.php:39` is a bare `<h2>Lobby</h2>`; lines 169-186 are three paragraphs and a form after the lobby section, with no class. |
| The admin landing page is a bare list | `resources/views/console/index.blade.php:10-17`. |

Evidence in pictures: `lobby-full.png`, `floor.png`, `seat.png`, `3d.png` and `admin.png` in the
survey folder the card names. No further screenshots were taken.

---

## 2. The chosen shape, and what was rejected

Six decisions carry the whole plan. Each slice below is an application of them.

**2.1 One attention model, shared by every surface and by both halves.** *Needs a person* is defined
once, in one import-free module (§ 3.1), and read by the tab title, the header count, the roster,
the desk tags, the lobby, and the entertaining half's pennant and chime. The lobby's existing
`attention()` reads the same predicates.
*Rejected:* a count computed on the server and added to the snapshot. It would be a second copy of a
rule `FLEET-STATE.md` § 4.1 deliberately leaves to the consumer (`render_state` is the server's;
which states a person should look at is a rendering choice), and it would put a new field in the
first slice. *Also rejected:* a predicate per plan. The first draft of each half had its own, and
one agent asking with one rate-limited would have made the tab read *(2)* or *(1)* by which script
wrote last.

**2.2 Plain words are a display form, and the technical words stay under "Details".** `FLOOR.md`
already separates what a desk *draws* from what the list and the panel *print* (`desk_label` beside
`label_line`, `public/js/desk/desk-render.js:193`), and § 5.1 marks the drawn forms as not ratified.
The plan fills that existing split with plain words on every glance surface (desk, tag, roster, peek,
lobby chips, card head) and leaves the list rows and the panel's Details byte for byte as they are.
One string is changed at its source because it is the same readout everywhere: the quiet age (§ 3.4).
*Rejected:* rewriting every ratified string in place. It turns one visual improvement into a rewrite
of the tests that re-derive those strings from `FLOOR.md`, and it removes the raw wire values an
operator debugging a seat needs. *Also rejected:* a translation layer applied at paint time over the
old strings (string matching on rendered text), which breaks silently when a string changes.

**2.3 The roster takes the space the floor's shape leaves.** The page computes which dock — under
the drawing, a one-line strip under it, or beside it — lets the camera fit the floor largest, and
uses that one (§ 4.3). In a tall window the roster stands in the bands and costs no zoom; in a short
wide one it costs a little, and § 4.3 says how much.
*Rejected:* a fit that covers the stage (it crops desks, against § 4.5's "the whole floor back into
view"), and a fixed side dock (on the default floor at 1,400 × 1,000 it shrinks the fit from about
0.78 to about 0.62).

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

**2.6 The health line names what is wrong, in full, and "normal" has to be earned.** The pill says
*all systems normal* only when every input it knows of says so (§ 7.2 lists them). A problem is a
whole sentence on a line of its own under the header at every width. It is never one word such as
*degraded*, which `FLEET-STATE.md` § 8.2.4 forbids on the wire and `FLOOR.md` § 5.3 forbids on the
page ("three separate indicators, never one aggregate"). The indicators stay separate rows one click
away.
*Rejected:* the first draft's line, a function of the strip alone. The strip reads *live* and three
*ok*s while no report has arrived for hours, and while the first read of the floor has failed
(§ 7.1), so that line would have certified a dead fleet as healthy.

---

## 3. The shared rules every slice reads

### 3.1 Which agents need a person — `wire/needs-person.js`

One new module, `server/public/js/wire/needs-person.js`, importing only its small neighbours in `wire/`, so any page and
either half can load it without pulling in the lobby or the animation set. The first pull request creates it
together with its first two consumers (§ 12, PR 1).

| Export | Definition | Read by |
|---|---|---|
| `isAsking(seat)` | `seat.render_state === 'blocked'` | the lobby's `attention()`; the roster's first tier; the entertaining half's pennant and raised paw |
| `isStuck(seat)` | `seat.render_state === 'stalled'` | the lobby's `attention()`; the roster's second tier; the entertaining half's padlock |
| `needsPerson(seat, confirmed)` | `confirmed === true && (isAsking(seat) \|\| isStuck(seat))` | the title, the header count, the roster's count, the lobby's building line; the entertaining half's chime, wall-screen, notice board and pet |
| `needingPerson(seats, isConfirmed)` | those of `seats` that satisfy `needsPerson(seat, isConfirmed(seat))`, the longest asking first; its length is the count | both pages' title and header writer, the roster |
| `titleFor(base, count, picture)` | § 3.2's table | the one title writer |
| `attentionTitle(doc)` | returns `write(base, picture, entries)`, which assigns `doc.title` only when the text differs and fills the header's list | `floor/floor-page.js` and `lobby/main.js`; nothing else writes the title |

All fields are in `GET /api/fleet/snapshot` today (`FLEET-STATE.md` § 8.2.1) and are patched by the
stream. Nothing new is asked of the server.

**Asking and stuck both count.** This is settled for both halves (it was owner decision D1 in the
first draft; § 16 records it). A `stalled` seat leaves that state only on a new turn, a session end
or going stale (`FLEET-STATE.md` § 4.4, the exit edges; the design review's reading, not re-derived
here), so someone has to look. The entertaining half imports this
module, defines no predicate and writes no title.

**A third tier, *worth a look*, is flagged and never counted:** `link_state === 'live'` and
(`context.used_pct >= 80`, or `longest_open_call.started_received_at` is 10 minutes or more before
the corrected clock). These are the lobby's existing parts (b) and (c), with its thresholds
(`CONTEXT_ATTENTION_PCT` in `wire/context-gauge.js`, `LONG_CALL_MS` in `lobby-model.js`) and its candidate filter
(`contextCandidates()`).

Rules that keep it honest:

- **Keyed on `render_state`, never `activity_state`.** A `stale` seat whose activity is `blocked`
  renders `stale` and is in no tier (`lobby-model.js:398`, `FLEET-STATE.md` § 4.2). The page does
  not re-derive the collapse.
- **`confirmed`** is the client's own read status: `!client.readStatus(key).missing`
  (`wire/fleet-client.js`, `readStatus()`), the same fact the desk model carries as `unconfirmed`
  (`desk-render.js:372`). A seat the page could not re-read is counted nowhere: a number in a tab
  title is a claim about now.
- **The count is shown only while the picture is current** (§ 3.2).
- **`step.asked` is not used.** It "stays true over an approved command until the request resolves"
  (`FLEET-STATE.md` § 4.11), and the seat reads `blocked` for that whole time. So *needs you* can be
  true for the length of an approved command. That is the server's documented behaviour; the plan
  does not mask it, and the card's head says the request "may already be answered" when the seat
  also has a call open (§ 6.2). A prompt answered within about six seconds never counts at all,
  because the notification that opens the request fires only after that wait
  (`docs/design/EVENT-SCHEMA.md:2344`).
- **Why `idle` is not counted.** A finished agent is often waiting for its next instruction, but
  `idle` is also the normal resting state of every agent overnight. Counting it would keep the
  number above zero all day.

**Order on the roster.** *Needs you* first, earliest `blocked_since` first (a comparison of the
seats' own claims, as `attention()` does it, never an age). Then *stuck*, earliest
`stalled_since` first. Then every other agent in the floor's desk order, which does not
change as agents start and finish, so rows do not jump about. Ties break on the seat's key.

### 3.2 Is this picture current — three states

The count and the word *live* are claims about now, so both read one function,
`picture(feed, lastReadMs, nowMs)`, added to `floor/status-strip.js` beside `feedStatus()` (the
module both pages already import for the feed's words). `nowMs` is the corrected clock — the
browser's time plus the offset the client holds from the server's own times
(`wire/duration.js`, `correctedNowMs()`) — and never the browser's clock alone.

| Picture | When | Tab title | Count shown |
|---|---|---|---|
| `connecting` | no read has landed (`feed.applied` is false), nothing has failed, `feed.mode` is `normal` and `feed.silent` is false | `(connecting) Mezzanine` | no |
| `live` | `feed.applied`, no `feed.refusal`, no `feed.store`, not signed out, no reload required, and `feedStatus()` is *live* | `(2) Mezzanine`, or `Mezzanine` with none | yes |
| `polling` | the same conditions, `feedStatus()` is not *live*, and the newer of the last full read (`client.membershipAsOf`) and the last stream message is under 45 s old | as `live` | yes |
| `not_current` | everything else | `(not current) Mezzanine` | no |

- **Why polling keeps the count.** When the stream is down or opened and never spoke (a proxy that
  buffers the event stream: `status-strip.js`'s `NEVER_SPOKE`), the client reads a full snapshot
  every 10 s (`fleet-client.js:118` `CADENCE_MS`; `#presumeDead()` calls `#rerun()`). The floor is
  seconds old. The first draft said "updates stopped at 14:18" for that case, which is untrue, and
  hid the count for as long as the proxy stayed that way.
- **The 45 s is not a new number.** It is `SILENCE_MS` (`fleet-client.js:115`), the bound decision 18
  already uses for *live*.
- **Why `live` needs `feed.applied`.** `feedStatus()` returns *live* from the last message alone and
  never reads `feed.applied` or `feed.refusal` (`status-strip.js`, `feedStatus()`). While the first
  snapshot is in flight or has been refused, the stream can be speaking and its deltas are ignored,
  so there is no floor to count.
- **Why `connecting` does not ask `feedStatus()`.** The server's first stream frame is its health
  message, sent as soon as the stream opens (`app/Feed/FeedStream.php`, `messages()`), and
  `feedStatus()` answers *live* from that frame on. On an ordinary page load the stream therefore
  speaks before the first read answers. A `connecting` row that waited for `feedStatus()` to say
  *connecting* would stop matching at that moment, and a healthy load would read *not current*. So
  the row reads the two members under that word instead: the client is in its normal mode and has
  not been silent for 45 s.
- **Why the corrected clock.** The 45 s is measured between two of the server's times, so the "now"
  it is measured to must be the server's too. Against the browser's own clock, a PC running a
  minute fast would hide the count over a read five seconds old, and one running ten minutes slow
  would keep showing a count eight minutes stale.
- On a floor page the title's base is `The Greenhouse · Mezzanine` once the layout names the floor,
  and the server-rendered title until then.

### 3.3 How long

`FLOOR.md` § 2.4 admits four durations and forbids subtracting a seat-clock time. The roster obeys it.

| State | "How long" on the row | Basis | Clock |
|---|---|---|---|
| needs you | *needs you since 14:31 · last activity 12m ago* | `blocked_since`; `activity.last_received_at` | the agent's own, as a timestamp and never a duration; then the server's |
| stuck | *last activity 11m ago* | `activity.last_received_at` | server |
| working, a call open | *2m 05s* after the step's words | `action.started_received_at` | server |
| working, no call open | *last activity 4s ago* | `activity.last_received_at` | server |
| finished | *last activity 42m ago* | `activity.last_received_at` | server |
| gone quiet, away | *not heard from for 2h 06m* | `delivery.last_receipt_at` | server |
| has not reported yet, can't confirm, reporting off | no duration | — | — |

**No new server field.** The first draft proposed a server-clock twin of `blocked_since` for *waiting
12m*. It is dropped. The attention request is itself activity and heartbeats are not, so *last
activity 12m ago* beside the timestamp already says how long the agent has waited, on the server's
clock. It is approximate: activity from another session on the same seat moves it. If an exact
figure is ever wanted, the route is recorded here and not built: `attention_requests.opened_received_at`
already exists (`FLEET-STATE.md:2005`), so no migration is needed; the work would be `SeatFacts`,
`SeatDelta`, the two documents, the worst-case delta size and a decision on `feed_version`.

### 3.4 The wording table

"Glance" means the desk, the tag, the roster, the peek card, the lobby chips and the card's head.
"Details" means the panel's Details and the text list, which keep today's words.

**States** — the chip's word. Today: the glyph strings in `public/js/desk/desk-poses.js:18-28`, which
`FLOOR.md` § 7.1 calls "an unratified display form"; the lobby's chips print the raw member
(`lobby-model.js:140`). The first row is checked before `render_state` is read.

| Internal | A viewer reads | Why this word |
|---|---|---|
| the client cannot confirm the seat (`unconfirmed`), whatever its `render_state` | **can't confirm** | The desk already draws an empty chair for it (`desk-render.js:386`) while its `render_state` stays what was last read, so a table keyed on `render_state` alone would say *working* for an agent the page can no longer vouch for. |
| `working` → today *working* | **working** | |
| `working`, turn open and no call → *thinking* | **thinking** | |
| `idle` → *asleep* (lobby chip: *idle*) | **finished** | Only a clean turn end produces `idle` (`FLEET-STATE.md` § 4.3, per the design review). |
| `blocked` → *attention* | **needs you** | |
| `stalled` → *stalled* | **stuck** | |
| `unknown` → *question* | **unsure** | |
| `catching_up` → *replay* | **catching up** | |
| `stale` → *empty-chair* | **gone quiet** | |
| `offline`, `delivery.last_receipt_at` set → *empty-chair* | **away** | |
| `offline`, `delivery.last_receipt_at` null | **has not reported yet** | There is no receipt to measure *away* from. |
| `disabled` → *monitor-off* | **reporting off** | `enabled: false` stops the reporter, not the agent (`docs/design/EVENT-SCHEMA.md:545`); the agent may be working. *Paused*, the first draft's word, was false. |
| a value the page does not know → *unrecognised* | **unrecognised** (unchanged) | |

**State lines** — the line under the chip. Today: `desk-render.js:126` `labelLine()` over
`desk/state-words.js:34-43`.

| Today | Glance | Details |
|---|---|---|
| (unconfirmed seat: today's label is the last-read state's) | *this page could not re-read this agent* | unchanged |
| *working* | *working* | unchanged |
| *finished — nothing done for 4m 12s* | *finished · last activity 4m 12s ago* | follows the quiet-age change below |
| *waiting on a human since 14:31:00 (seat clock)* | *needs you since 14:31 · last activity 12m ago*; the card's head adds *(agent's clock)* | unchanged |
| *API error — rate_limit (rate limit)* | *stuck — rate limit*, the phrase from `state-words.js:46-59` | unchanged: the raw value stays on the line |
| *API error — unrecognised* | *stuck — an error this page does not know* | unchanged, raw |
| the seven `unknown_reason` sentences (`desk-render.js:74`) | unchanged: they are already sentences | unchanged |
| `unknown` with a null reason: *unknown* (`unknownLine()`, `desk-render.js:150`) | *unsure — no reason was given* | unchanged |
| `unknown` with a reason the page does not know: *`<raw>` (unrecognised)* | *unsure — a reason this page does not know* | unchanged, raw |
| *replaying history* | *catching up on older reports* | unchanged |
| *no data since 14:18:00 — no data for 11m* | *not heard from since 14:18 · 11m* | unchanged |
| *no data yet* | *has not reported yet* | unchanged |
| *reporting disabled* | *its reporter is switched off — the agent may still be working* | unchanged |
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

The three in bold are the ones a roster card prints by name (§ 4.2); a card with any other badge
prints *⚠ +N*. The population is `FLOOR.md` § 7.2's table; `tools/design/verify-floor.py` G7 already
holds that table to D2's set, and the new column joins it so a badge added to D2 reds until it has a
word.

**The health line** is § 7.2's tables: its sentences depend on more than the strip's chips.

**The agent card** — today's headings and lines, `partials/floor-page.blade.php:187-284`.

| Today | The card says | Where the old words go |
|---|---|---|
| *Desk mezzanine — The Burrow* | the name, with the floor under it | the heading's accessible name stays *Desk `name` — `floor`* |
| *Close — back to the floor* | a ✕ button | its accessible name, unchanged |
| *State: working — working* | the chip and the glance state line | — |
| *Desk: working · at-keyboard · full · moving* | — | Details, *Desk*, unchanged |
| *Current task* | *Task* | — |
| *answered by board_card* | *from the task board*; `todo` reads *from its to-do list*; `telemetry` reads *from what it is doing now*. These are the three members of `task.source` (`FLEET-STATE.md:1093`); a null source prints nothing | Details, *Task source*, unchanged |
| *last answered 14:02* (the `task-asof` slot, added by 00021d54) | unchanged, on the same line as the source | — |
| *Latest step* and *Current action* | *Doing now* — the bubble's own line (*Now: …*, *Asking: …*, *Last: …*, `desk/task-bubble.js:135`) and *running for 2m 05s* | the tool, purpose, file, descriptor, start, scope, *last:* line and monitor move to Details, *Current action*, unchanged |
| *Say something to this desk* | *Say something to this agent* | — |
| *compose is not configured — set `BOARD_COMPOSE_TOKEN`* | *Messages are not set up on this server.* | Details prints the sentence as it is today, setting name included. The sentences are `BOARD-TASK.md` § 15.11's, which gains a "card says" column. |
| *Interns — open: 1* | *Helpers — 1 open* | see owner decision D4 |
| *Recent activity* rows: *tool.start · 14:29:03 (seat clock) · 14:29:03 · 2s* | *14:29:03  Started a tool* (list below) | the full rows stay as they are, in Details (§ 6.3) |
| *Transport*, *Derivation*, *Reporter*, *Badges*, *Session*, *Counters*, *Raw* | under *Details — technical readings*, closed | unchanged |

Recent-activity kinds. The timeline sends each row's kind, two times and a session id and nothing
about what the event was for (`app/Http/Controllers/FleetController.php:170-178`), so a word may say
no more than the kind does:

| Kind | The card says | Not said, because the row does not know it |
|---|---|---|
| `turn.start` | *Started a turn* | |
| `turn.end` | *Turn ended* | whether it finished or failed: an API error ends a turn too |
| `tool.start` | *Started a tool* | which tool: a file read is not "a command" |
| `tool.end` | *A tool ended* | whether it succeeded |
| `subagent.spawn` / `subagent.stop` | *A helper started* / *A helper stopped* | |
| `compaction.start` / `compaction.end` | *Began tidying its memory* / *Finished tidying its memory* | |
| `attention.request` | *Asked for a person* | |
| `attention.resolved` | *No longer waiting* | why: an answer, a denial, a session end and plain activity all resolve it |
| `session.start` / `session.end` | *Session started* / *Session ended* | |
| any other kind | its raw value | |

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
  `public/js/desk/desk-list.js` `deskListRow()`. Each row is every fact the desk model emits, a line
  per fact, in the technical words.
- It is a guaranteed home: `FLOOR.md` § 4.5 ("the desks are also given as text, below the drawing, at
  every size") and § 5.1 ("every fact the desk does not draw … is guaranteed in the drill-down and
  the desk list"), held by `TheListViewRendersEveryDeskMemberTest` and `TheNewDeskKeepsEveryLeafTest`.
  `FloorPageWiringTest` (line 479) also requires `#floor-desks` to stand inside a `<details>` that is
  closed by default.

### 4.2 Behaviour

The roster is a list of cards, one per agent on the drawn floor (the same population `paintDesks()`
lists: every desk the frame placed and every seat on the overflow row; every held seat while no
layout is held). A card shows:

- the agent's face (a state dot until the agent card's pull request adds the drawn face, § 12) and
  name;
- the state chip, from § 3.4's first table;
- **the task**, read from the seat itself — `taskFacts(seat.task)` (`wire/task.js:54`) — and not
  from the thought bubble. `taskBubble()` returns nothing for a seat that has gone quiet, so an
  agent that went dark in the middle of a task would otherwise read as having none. *No task
  reported* is printed only when the seat carries no title;
- one line of what it is doing and for how long (§ 3.3): the bubble's step line where the desk draws
  one, then the duration;
- **flags**, after the line: *⚑ context 91 % full* and *⚑ a call running 40m 12s* (the *worth a look*
  tier), and the agent's own faults by name — *⚑ set-up problem* (`config_invalid`), *⚑ running
  behind* (`fold_lag`), *⚑ update needed* (`update_required`) — and *⚠ +N* for any other badge. An
  agent that is sending nothing must not show a plain *working*.

A card is a link to the desk's own address (`/floor/{floor}/{seat_id}`, `FLOOR.md` § 4.4). A plain
click calls the page's existing `openDesk()` (`floor-page.js:204`), which opens the panel, and then
asks the renderer to bring the desk into view (§ 4.4). The camera move is a viewer's move and
animates nothing in § 6.2's sense (`FLOOR.md` § 4.5, *the camera is navigation*).

The header of the roster reads *Agents*, then *2 need a person · 6 on this floor*. With none it reads
*6 on this floor* and never *all quiet*: that would be a claim over agents the page may not be able
to confirm (the lobby's rule, `lobby-model.js:395`). While the picture is not current (§ 3.2) it
reads *6 on this floor* with no count.

**The existing Desks list is reused, not duplicated.** It keeps its element, its ids, its heading,
its rows, its closed `<details>` and its tests, and becomes the roster's last part, under the cards.
The cards are the summary; that list remains the complete text render § 4.5 requires. One section
holds both, so there is one place on the page where agents are listed.
*Rejected:* deleting the list and letting the card's Details be the only text home. It is the cleaner
page, but it reverses an operator ruling (card#11058) and removes what the 3-D page's no-WebGL
statement points at ("every desk is listed below"). Owner decision D5 offers it for later.

### 4.3 Layout — the dock

The roster docks **under** the drawing (cards 232 × 76 px in one row), as a **strip** under it (one
line per card, 44 px tall: dot, name, chip, duration), or **beside** it (a 300 px column). The page
takes the dock that lets the camera fit the floor largest:

```
zoom(dock) = min((W − dock.w) / fw, (H − dock.h) / fh)
  under:  w 0,   h 148        strip:  w 0,   h 64        beside: w 300, h 0
dock = the largest zoom; a tie goes to the earlier of under, strip, beside
```

`W` × `H` is the box the stage and the roster share (read off their common container, never off the
stage, so the choice cannot feed back into itself); `fw` × `fh` is the floor's extent, which the
frame already carries for the camera's fit (`wire/camera.js:416` `fitZoom()`). It is a pure function,
`dockFor(box, extent)`, re-asked when the container resizes or the floor's extent changes. Under
700 px of width the dock is always *under* and the cards stack (§ 10).

Worked on the default floor (about 1,784 × 855 with its back wall, read off `floor.png`'s
proportions), with the shared box taken as the window less 128 px of header, camera row and hint.
Both the extent and the 128 px are estimates, not measurements (§ 15):

| Window | Fit today, no roster | under | strip | beside | Chosen | Cost |
|---|---|---|---|---|---|---|
| 1,400 × 1,000 | 0.785 | 0.785 | 0.785 | 0.617 | under | none: the roster stands in the lower band |
| 1,440 × 900 (a common laptop) | 0.807 | 0.730 | 0.807 | 0.639 | strip | none |
| 1,366 × 657 (a laptop's page viewport, `FLOOR.md` § 4.1) | 0.619 | 0.446 | 0.544 | 0.598 | beside | the floor is drawn about 3 % smaller |

The first draft claimed the roster never costs zoom. That is false for a short wide window: with
only *under* and *beside*, 1,440 × 900 would have lost about a tenth of the fit. The strip dock
exists for that window, and the third row is the honest remaining cost.

**The 3-D floor** has no 2-D fit: its camera is an orbit. It takes the same `dockFor()` answer from
the same floor extent, which is a chosen proxy (a wide floor is wide from the 3-D floor's opening
view too) and not a derived optimum. The canvas re-reads its box as it does on any resize.

Sizes: the face is 44 × 48 px; the name is 15 px bold, the task 13 px, the age line 12.5 px. Tier
headings (*Needs a person*, *Working*, *Resting*, *Away*) appear in the beside-dock and on a phone,
where there is height for them.

### 4.4 Bringing a desk into view

`wire/camera.js` has `focusOn()` (line 142), which centres on a rect **and zooms to fit it**; that is
too much for a jump from a list. The roster needs a move that keeps the zoom. No floor-screen act
and no renderer member does either today, so the roster's pull request adds the chain:

- `wire/camera.js` — `bringIntoView(camera, rect, inset)`: the same camera when `rect` already lies
  inside the surface less `inset`; otherwise the camera centred on `rect` within that reduced
  surface, at the same zoom, clamped as `focusOn()` clamps.
- `floor/floor-screen.js` — `focusDesk(key, inset)` beside `fitFloor()` (line 346), returning the
  same `{ from, to, glide_ms }`, with no glide under `prefers-reduced-motion` as `fitFloor()` does.
- `floor/painter-renderer.js` — the camera view (line 34) gains `focus(key, inset)` beside `fit()`.
- `floor3d/main.js` — the same member on the 3-D renderer's camera view, moving the orbit's target
  to the desk and keeping the eye's distance and angle. How that file moves its target today was not
  read (§ 15).

**The desk stays visible beside the card.** `inset` is the part of the stage the open card covers:
`{ right: 440 }` when the card is docked at the right of a stage wider than 880 px, and
`{ bottom: <the sheet's height> }` on a narrow screen. The desk is centred in what is left.

### 4.5 The tab title and the header count

- The title is § 3.2's. The number is the count **in the building**: the client holds every
  install's seats on both pages (`FLOOR.md` § 4.4), and a pinned tab should mean the same thing
  whichever page it is on.
- The header carries the same count as a pill, *2 need you*, shown only while the count is shown. It
  is a native `<details>` listing each such agent with its floor, each a link to its desk's address.
  While no layout is held the page cannot name an agent's floor (`FLOOR.md` § 9 F17), and the names
  are listed without links.
- The pill's text is the page's **one** polite live region for the count. The roster's header and
  the title are not live regions (a screen reader would otherwise hear one change three times).

### 4.6 Data

Everything is on the seat object today: `render_state`, `link_state`, `enabled`, `blocked_since`,
`api_error_type`, `unknown_reason`, `activity.last_received_at`, `action.started_received_at`,
`delivery.last_receipt_at`, `context.used_pct`, `longest_open_call.*`, `task.*`, `step.*`, `badges`,
`character.species`; and the client's read status for *can't confirm*. The *doing now* line is the
thought bubble's (`desk/task-bubble.js:255` `taskBubble()`), so the roster, the bubble and the
card's head speak one sentence.

### 4.7 Accessibility, performance

- The roster is a `<section>` labelled *Agents on this floor*, its cards a `<ul>` of links. The tier
  is in each card's text, so order and colour are not the only carriers. Chip colours are the
  existing `--state-*` tokens on `--state-ink` (held apart by `tools/design/state-chip-colours.py`);
  the roster's panel colour joins that tool's checked surfaces.
- Focus: opening from a card hands focus to the panel and closing hands it back to that card, which
  is `PanelFocus`'s existing rule for a list row (`floor-page.js:197`).
- No animation is added beyond the camera's existing glide, which `prefers-reduced-motion` already
  turns into a cut.
- Rows are keyed by seat and kept for as long as the seat is listed; a repaint writes only text that
  changed and re-orders with `wire/arrange.js`, exactly as `paintDesks()` does. The 1 s tick
  (`floor-page.js:447`) re-reads ages: at most one text write per card per second, and none for a card
  whose line did not change.

Files, tests and proof are PR 4's brief (§ 12).

---

## 5. Slice 2 — readable desks

Mockup: `ux-preview/02-readable-desks.html`.

### 5.1 Today

The desk's lettering is SVG text in scene pixels, scaled by the camera
(`public/js/floor/painter.js`). The 3-D floor's labels are HTML at 12 px, kept from overlapping by
`public/js/floor3d/label-cull.js:25` (`mezzanine.css`, `.floor3d-label`). The painter replaces the
whole `<svg>` on every paint (`painter.js:1585`, `host.replaceChildren(svg)`) and then restores
keyboard focus by `data-key`.

### 5.2 Behaviour

**Name tags (2-D).** While the camera's zoom draws the scene's nameplate under 11 px (zoom below
11 ÷ 13 ≈ 0.85), every desk wears a tag over its nameplate: a state dot, the agent's name and the
state's word, at a fixed 13 px. The camera moves the tags with the floor and never shrinks them. When
a desk is narrower on screen than 150 px the tag drops the state word and keeps the dot and the name,
cut with an ellipsis at the desk's width. At or above that zoom the tags are withdrawn, because the
drawing's own nameplate is at least as large.

A tag for an agent that needs a person has a ring, so those desks stand out at any zoom.

**Peek card.** Pointing at a desk with a mouse, or moving keyboard focus onto it, shows a card beside
it: name, chip, task, *doing now*, the age line and the flags — the roster card's content, from the
same model. It is not shown for touch: a tap opens the agent card, as it does today, and that is the
enlarged view on a phone. It closes on pointer-leave, blur, Escape and any camera move.

**The peek survives repaints.** Because every paint replaces the desk nodes, nothing is attached to
a desk node. The page listens once on the stage (`pointerover`, `pointerout`, `focusin`, `focusout`)
and resolves the desk with `event.target.closest('[data-key]')`. The peek holds a key, not a node:
after each paint it looks the key up again, re-anchors, and closes if the desk is gone. It is
decoration for a sighted pointer or keyboard user (`aria-hidden`); the roster card carries the same
words for everyone else, so no `aria-describedby` has to be re-written on each paint.

**Plain words on the drawing.** The desk's drawn forms take § 3.4's glance words: the chip, the state
line, the badge chips and the quiet age. Nothing about the desk's rects changes; the new strings pass
through the same `fit()` cut as today's.

**The 3-D floor** takes the plain words and the peek card. Its labels are already fixed-size HTML
with a cull, so it needs no tag layer. Nothing else about it changes in this slice.

### 5.3 Layout

`#floor2d-tags` is one HTML layer over `#floor-drawing`, inside `.floor-stage`. The camera is applied
to the layer as one CSS transform, and each tag counter-scales by one custom property set on the
layer, which is how the lobby's boxes ride its camera today (`lobby/directory.js:77` `boxStyles()`).
A tag is 28 px tall, which covers the nameplate and chip under it; the peek card is 340 px wide and never wider than the drawing, placed on the side of the desk with more room and
kept inside the stage.

### 5.4 Data

The roster model's rows (§ 4), and each desk's rect from the frame's `desk_positions`. No new field.

### 5.5 Accessibility, performance

- Tags are `aria-hidden` and take no pointer events: the desk under each is already a link named by
  its `seat_id` (`painter.js:523-526`), and a click falls through to it. There is no second tab stop
  and no second name in the accessibility tree.
- Tag text is `--lobby-plaque-ink` on `--lobby-plaque` (12.4:1 by the WCAG formula over those two
  tokens); the ring is a second cue beside the dot's colour and the word.
- No transition on tags; the peek card appears without one under `prefers-reduced-motion`.
- A camera move writes one transform and one custom property on the layer, for any number of desks.
  A tag's own position is written when its desk's rect changes, and its text when its row changes.
  The mode (*off*, *full*, *tight*) is one attribute on the layer, changed when the zoom crosses a
  bound. The four stage listeners replace a listener per desk.

### 5.6 Files, tests, proof

- New: `public/js/floor/desk-tags.js` (pure: mode for a zoom, tag rect for a desk rect), its probe.
- Changed: `floor-page.js` (owns the layer and the peek for both routes), `floor/painter-renderer.js`
  and `floor3d/main.js` (each reports its camera to the page), `desk/desk-render.js` and
  `desk/desk-poses.js` (glance forms), `wire/age-readout.js:52,98`, `floor/desk-layout.js` (the badge
  chip's word), `floor3d/floor-labels.js`, `mezzanine.css`.
- **Order against the entertaining half.** Its pull request 1 (the 2-D work acts) touches
  `desk/desk-render.js`, `floor/desk-layout.js` and `floor/scene.js`, and lands **before** this one
  (§ 14); this one is then written against the desk model that carries an act, and re-checks that a
  tag does not cover a prop. If that half's measurement stopped the acts, there is nothing to wait
  for and this one follows PR 4 alone. Its pull requests 3 (3-D acts) and 4 (the pennant) land
  first or rebase on this one.
- Tests that change with the words: `Desk/TheDeskSpeaksTheDocumentsWordsTest` (re-derives from
  `FLOOR.md`, so it follows the amendment), `Floor/TheAgeReadoutReadsTheServerClockTest`,
  `Floor/AnOutOfDateReporterIsMarkedOnTheDeskTest`,
  `Floor/TheDeskRenderShowsADegradedSeatAsDegradedTest`, `Floor/SeatFurnitureNeverOverlapsTest`
  (widths of the new strings), `Floor/AnInternRidesTheElevatorTest`, `Floor/desk-leaves-probe.mjs`
  with `Floor/desk-leaves/*.json`, `Floor/fixtures/fx-scene.json`, `fx-reporter.json`,
  `fx-snack.json`, `fx-intern-walk.json` (regenerated by their generators where one exists,
  `tools/design/gen-fx-*.mjs`), `Lobby/lobby-probe.mjs`, `DrillDown/DrillDownRendersTheSeatTest`, and
  `tools/design/verify-floor.py`'s § 7.1 and § 2.4 cells. The full population is
  `grep -rln "nothing done\|update_required\|'asleep'\|'attention'\|empty-chair" server/tests tools/design`.
- New checks, each seen failing once: the tag mode at zoom 0.84 and 0.86; a peek opened on a desk
  is still anchored to that desk after a repaint, and is closed after a repaint that removed it; an
  unconfirmed seat's tag reads *can't confirm*.
- Proof: the PHP suite, `python3 tools/design/verify-floor.py`, `tools/design/floor-fixture.browser.mjs`,
  `tools/design/floor3d.browser.mjs`, and before/after screenshots at fit and at zoom 1.

---

## 6. Slice 3 — the agent panel as a card

Mockup: `ux-preview/03-agent-card.html`.

### 6.1 Today

`partials/floor-page.blade.php:186-285`: a heading, a close button, and one column of blocks, filled
by `renderDrillDown()`. Its content rules are `FLOOR.md` § 4.3's table and § 5.2. The timeline's
first page is up to 50 rows, all drawn; *Older activity* is hidden when the server has no further
page (`floor-page.js:291`, `panel.activity.next_before === null`).

### 6.2 Behaviour

The card's first screen, top to bottom:

1. **Head** — the agent's picture (its own character, in its current pose), name, floor, the state
   chip and the glance state line. Close and *Retry what could not be loaded* are here. For an agent
   that *needs you* while a call is open, the line adds *— it may already be answered*.
2. **Warnings**, each only while true and never folded:
   - the currency label (*before that: …*) and the lag line;
   - the *sending nothing* note;
   - the badge chips in plain words;
   - *its reporter is switched off — the agent may still be working* (`seat.enabled === false`);
   - *Reporter self-test failed: `<name>`*, one line per entry of the reporter's `selftest_failed`
     (`drilldown-model.js`, `reporterBlock()`);
   - the *unrecognised values* block.
3. **Task** — the title, its reference, where it came from, and *last answered `<time>`*.
4. **Doing now** — the bubble's step line, the elapsed time, the open-call count.
5. **Say something to this agent** — an operator's only, as today.
6. **Context** — the bar and the percentage.
7. **Helpers** — the count and the list.
8. **Recent activity** — the newest five rows in plain words.
9. **Details — technical readings** — a `<details>`, closed by default.

**Every activity row stays reachable.** The card draws five of the rows it holds. *Older activity*
is shown while rows are loaded and not drawn, **or** the server has a further page
(`next_before !== null`). The first press draws every loaded row; later presses load the next page,
as today. (The first draft hid the button whenever the server had no further page, so an agent with
6 to 50 events showed five rows and no way to the rest.) The number of rows drawn is the page's own
state for the open card and resets when another card opens.

**A warning is never folded.** Two rules follow from that:

- The self-test and *reporter is switched off* lines above stand in Warnings as well as in Details.
- When the seat-detail request has failed, the summary reads *Details — some readings could not be
  loaded*. It is keyed on the detail failure alone. The panel model's `can_retry`
  (`drilldown-panel.js:256`) is also true for a timeline failure, and the timeline is not in
  Details, so the model exposes the detail failure as its own member for this.

Details keeps the state the viewer left it in for as long as the page is open; no setting is stored.

### 6.3 Nothing is lost — every slot, and where it stands

The slot set is the partial's at `00021d54`
(`grep -o 'data-panel-[a-z-]*' server/resources/views/partials/floor-page.blade.php | sort -u`).

| `FLOOR.md` § 4.3 row | Slots (`data-panel-…`) | In the card | Amendment to § 4.3 |
|---|---|---|---|
| header | `seat`, `floor`, `state`, `line`, `currency`, `clock` | head; `currency` and `clock` in warnings | the row adds the picture and says the line is the glance form |
| the desk's render | `desk`, `note` | `desk` to Details; `note` in warnings | the row says where each stands |
| unrecognised values | `unrecognised-heading`, `unrecognised` | warnings | none |
| current task | `task`, `task-ref`, `task-source`, `task-asof`, `task-degraded` | Task; `task-source` also in Details in its raw form | the row adds the plain source words |
| latest step | `step`, `step-purpose`, `step-file` | Details, *Current action* | merged heading *Doing now* |
| current action | `action`, `action-started`, `action-elapsed`, `action-scope`, `open-calls`, `monitor`, `last-kind` | `action-elapsed` and `open-calls` in *Doing now*; the rest in Details | as above |
| context gauge | `context-bar`, `context`, `context-tokens`, `context-source`, `context-age` | bar and percentage in view; tokens, source and age in Details | the row says so |
| interns | `interns-open`, `interns-statement`, `interns` | in view | wording only (D4) |
| recent activity | `activity-statement`, `activity`, `floor-panel-more` | the statement and the button in view; `activity` — today's full rows, both clocks and the age — in Details under *Recent activity — full rows*, unchanged | the row adds the plain rows, the five-row first view and the button's rule |
| transport | `transport-asof`, `receipt`, `quiet`, `heartbeat`, `no-data-since`, `skew`, `spool`, `oldest-unsent`, `seq-epoch`, `last-seq` | Details | none: the stamp rule is untouched |
| derivation | `derivation-asof`, `lag`, `computed-at`, `cursor` | Details; `lag` also in warnings while the badge is up | the row says the lag line is shown twice by design: once as a warning, once under its stamp |
| reporter | `reporter-asof`, `reporter-version`, `reporter-platform`, `uptime`, `enabled`, `selftest` | Details; the two warnings above are raised from `enabled` and `selftest` | the row says which two are raised |
| badges | `badges-since`, `badges` | Details; plain chips in warnings | the row adds the chip words |
| session | `session`, `session-started`, `session-source`, `session-project`, `session-harness`, `model` | Details | none |
| console | `console` | in view, under Task (an operator's only) | none |
| compose | `compose`, `compose-target`, `compose-text`, `compose-post`, `compose-receipt` | in view | `BOARD-TASK.md` § 15.11 gains the card's sentence per row |
| raw | `state-version`, `raw-seq-epoch`, `raw-last-seq` | Details, last | none |
| counters (in the partial; § 5.2 owns them) | `counters-asof`, `counters`, `reporter-counters-since`, `reporter-counters-statement`, `reporter-counters`, `predicates-statement`, `predicates` | Details | none |

New slots: `portrait`, `chip`, `plain-line`, `doing`, `flags`, `activity-plain`, `details-note`. Each
is written by `renderDrillDown()` and declared in the partial, so `DrillDownModuleWiringTest` holds
them both ways. No fact is given only as a `title` attribute: a `title` cannot be reached by touch
or keyboard.

The glance members are read from the seat object and the desk model. Commit `00021d54` removed
eleven members of the panel model that nothing read (`git show 00021d54 --
server/public/js/drilldown/drilldown-model.js`); the card's builder reads the model at the head it
builds on and uses none of them.

`FLOOR.md` § 4.3's other rules stand as written: *a label goes with its value*, *the panel and the
keyboard*, *read off the seat object alone* (the head, the warnings other than the self-test line
and *Doing now* all come from the seat object, so they draw when the detail request fails, § 9
F11), and *there is no retirement block*.

### 6.4 Layout

Desktop: the card stands where the panel does, docked right inside the stage, 440 px wide, the
window's height less 24 px, scrolling inside. The picture is 92 × 100 px. With the roster docked
beside the floor, the card covers the roster's column rather than the floor. Phone: a sheet from the
bottom, at most 60 % of the window's height: one of 85 % would leave about 127 px of § 10's drawing
on a phone 844 px high, a thin strip to bring a desk into; 60 % leaves 338.

### 6.5 Data

The seat object, the seat detail and the timeline, as today (`FLOOR.md` § 4.3's two requests). The
picture is the character the floor already draws for the seat. The painter's `poseFrames()`
(`floor/painter.js`) is pure, and the design review measured sixteen faces drawn through it at about
40 ms and 164 KB in total (the reviewer's measurement, not repeated here). One helper draws one
character for the card's picture and the roster's faces, cached by seat, species, pose and glyph.
No new field.

### 6.6 Accessibility, performance

- The card is the same non-modal `<section>` with the same heading id; `PanelFocus` and Escape are
  untouched. Details is a native `<details>`, so it is a keyboard disclosure with no script.
- Headings are `<h4>` in `--lamp` on `--panel` (10.7:1); body text `--dim` on `--panel` (7.3:1).
  Both figures are computed from the tokens in `mezzanine.css:56-63`, not measured in a browser.
- The 1 s tick re-renders the panel today (`floor-page.js:447-455`); `put()` writes a slot only when
  its text differs, and the picture is redrawn only when its cache key changes.

### 6.7 Files, tests, proof

- Changed: `partials/floor-page.blade.php`, `drilldown/main.js`, `drilldown/drilldown-model.js`
  (the glance members, the plain kind words, the detail failure as its own member),
  `drilldown/compose-model.js` (the card sentence beside each existing one), `floor-page.js` (the
  button's rule, the roster's faces), `desk/roster.js`, `mezzanine.css`, `FLOOR.md` § 4.3 and § 5.2,
  `BOARD-TASK.md` § 15.11.
- Tests that change: `DrillDown/DrillDownModuleWiringTest` (new slots),
  `DrillDown/DrillDownRendersTheSeatTest`, `DrillDown/TheDrillDownDrawsNoLabelWithoutItsValueTest`
  (labels that moved), `DrillDown/DrillDownRendersTheInternsTest` (D4's word),
  `DrillDown/DrillDownOffersTheConsoleToOperatorsTest` (the console link's place),
  `Floor/TheDrillDownIsRestampedByEachPollTest` (the `task-asof` line and the stamps it reads),
  `Floor/TheNewDeskKeepsEveryLeafTest` with `Floor/desk-leaves-probe.mjs` (the panel half reads
  slots), `Floor/TheDrillDownDrawsTheDesksOwnMotionTest`,
  `Floor/AnUnrecognisedMemberRendersAsUnrecognisedTest`, `Compose/compose-probe.mjs` with
  `Compose/AtC1ToC4ComposeGateAndWriteTest`, `Floor/panel-keyboard-probe.mjs`,
  `Floor/floor-art-loss-probe.mjs` (it drives the floor page), `Floor/tile-seams-probe.mjs` (changed
  with the panel in `00021d54`; read it for what it asserts),
  `tools/design/floor-chrome.browser.mjs` (it measures the panel against the camera row).
- New checks, each seen failing once:
  - every `data-panel-*` slot in the partial at `00021d54` is in the partial after the change. The
    test derives the set from `git show 00021d54:server/resources/views/partials/floor-page.blade.php`
    and freezes it as the set this slice promises to keep. (Frozen at the first draft's base it
    would have let `task-asof` vanish unnoticed.)
  - a timeline of 12 rows with `next_before` null draws five, offers *Older activity*, and draws
    twelve after one press;
  - a failed self-test and `enabled: false` each put a line in Warnings while Details is closed;
  - a timeline failure alone leaves the Details summary unchanged; a detail failure changes it.
- Proof: the PHP suite and before/after screenshots of `/floor/{floor}/{seat}` with Details closed
  and open.

---

## 7. Slice 4 — one plain health line

Mockup: `ux-preview/04-health-line.html`.

### 7.1 Today, and what today's strip does not say

The strip is a row of chips in three clusters (`partials/floor-page.blade.php:60-82`), mono type, one
row that scrolls sideways. `FLOOR.md` § 4.2 gives each chip "its WORDS alone, with no coloured state
dot … a dot waits until the strip's model carries a tone per chip". The lobby shows the same
readings in a box on the wall (`dashboard.blade.php:126-146`).

Three facts about the shipped code decide the design. The first two were measured by the design
review, which ran `statusStrip()` and `failureRender()` under node; this plan re-read the source for
each and did not re-run them.

- **Reports can stop while every chip says ok.** If ingest dies (a certificate, a proxy, a token)
  the store, the fold and the sweep keep running. Every seat goes stale, so none is `blocked` or
  `stalled`. The strip then reads *live*, *ok*, *ok*, *ok*, *last receipt 04:00:00*, *16 seats · 0
  live*. `FLOOR.md` § 5.3 calls the ingest reading the one that separates "every seat died" from
  "our pipe is broken".
- **The feed chip can say *live* over no floor.** `feedStatus()` never reads `feed.applied` or
  `feed.refusal` (§ 3.2).
- **Two failures have no sentence anywhere.** `failureRender()` sets `banner` only for
  `reload_required` (`wire/failure-render.js:91-109`). A stalled sweep or a stalled fold shows as
  its chip's one word. `FLOOR.md` § 5.3 requires more: for the fold, "`stalled` ⇒ **a fleet
  banner**"; for the sweep, "a dead sweep is what leaves a dead seat rendering `working`, so the
  banner text says so". Neither banner is built. (The first draft said the existing banners keep
  every failure on the page in words. That was false.)

### 7.2 Behaviour

`status-strip.js` gains `healthLine(input)`, a pure function. Its input is everything the page knows
about its own health, not the strip alone:

```
healthLine({ feed, fleet, strip, picture, last_read, discrepancy, layout_failure, art_failed })
  → { picture, tone, pill, problems: [{ id, text, stated }], notices: [{ id, text }], rows: { <chip id>: tone } }
```

`picture` is § 3.2's. `discrepancy` and `layout_failure` are the sentences the page already computes
(`lobby-model.js` `discrepancyNotice()` over `client.discrepancyState()`; the screen's layout
statement), or null.

**The pill.**

| Condition | Pill | Tone |
|---|---|---|
| `picture` is `connecting` | *Connecting…* | notice |
| `picture` is `not_current` | *Not current*, then *· N problems* when N is 2 or more | problem |
| one or more problems | *1 problem* / *N problems* | problem |
| no problem, one or more notices | the first notice's short form; *· N more* when there are others | notice |
| none of the above | *Live · all systems normal* | ok |

So *all systems normal* requires: the picture is `live` (a `polling` picture always raises one of
the `opening`, `polling` and `reconnecting` notices); `fleet.db`, `fleet.fold` and `fleet.sweep`
are each exactly `ok`; at least one agent is reporting, or there are no agents; no discrepancy; no
layout failure; no art failure.

**Problems.** Each is a whole sentence. `stated` names the element that already prints it today, if
one does.

| Id | When | Sentence | Printed by |
|---|---|---|---|
| `signed_out` | `feed.signed_out` | today's sign-in prompt and *not live since …* label | the existing sign-in elements |
| `reload` | `feed.reload_required` | today's reload banner | the existing banner (`floor-banner`, `lobby-banner`) |
| `store` | `feed.store !== null` | today's store-unavailable statement | the existing statement element |
| `refused` | `feed.refusal !== null` | today's refusal statement (*fleet state is unavailable … HTTP 500*) | the existing statement element |
| `silent` | `picture` is `not_current` and none of the four above | *This page has heard nothing from the server since 14:18:07. What is shown is the last floor received.* With no read ever landed: *This page has not been able to read the floor yet.* | **new** |
| `layout` | `layout_failure !== null` | today's layout statement | the existing statement element |
| `fold_stalled` | `fleet.fold === 'stalled'` | *The state calculation has stopped. What each agent is shown doing may be out of date.* | **new** — § 5.3's fleet banner |
| `sweep_stalled` | `fleet.sweep === 'stalled'` | *The idle-agent check has stopped (last run 13:02:40). An agent that has died may still be shown as working.* | **new** — § 5.3's banner text |
| `none_reporting` | `fleet.seats_total > 0 && fleet.seats_live === 0` | *No agent is reporting. The last report from any agent arrived at 09:00:12. Either every agent has stopped, or reports are not reaching this server.* | **new** |

`none_reporting` needs no new threshold: it reads two members the wire already sends and
`fleet.ingest_last_receipt_at` for the time.

**Notices.** Short by construction, so the pill never has to cut one.

| Id | When | Short form |
|---|---|---|
| `opening` | `picture` is `polling` and `feedStatus(feed)` is *connecting* (a read has landed and the stream has not spoken) | *Floor loaded — waiting for live updates* |
| `polling` | `picture` is `polling` and the feed is down or never spoke | *Live updates are down — checking every 10 seconds, last read 14:31:05*; when the stream opened and never spoke, the readings keep today's full sentence about the proxy |
| `reconnecting` | `picture` is `polling` and the feed is reconnecting | *Reconnecting — last read 14:31:05* |
| `fold_lagging` | `fleet.fold === 'lagging'` | *Live · state is running behind* |
| `discrepancy` | `discrepancy !== null` | *Live · the agent count does not match*; the full sentence is a row in the readings |
| `art` | `art_failed` | *Live · some pictures failed to load* |
| `unknown` | an indicator reads *not reported* or a value the page does not know | *Live · `<label>`: `<raw value>`* — never ok |

**Precedence, so the line does not cry wolf.**

1. While the picture is `connecting`, nothing else is evaluated. No floor has been read then, and
   without this rule page load would read *4 problems*.
2. While the picture is `not_current`, the problems are the ones that explain it (`signed_out`,
   `reload`, `store`, `refused`, `silent`) and `layout`. The fleet's indicators are as old as the
   picture and are not evaluated. A store that cannot be read is one of these, so it shows one
   problem, not four.
3. Otherwise the fleet rows are evaluated, and only when a fleet has been received.
4. An indicator value the page does not know is a notice, and its row can never be toned ok. This
   keeps `lobby-model.js:620-626`'s property.

**Where a problem stands.** Every problem is on the page in words, under the header, at every
window width, and is never cut and never reduced to a dot:

- A problem that has an element today keeps it, and its words. Those elements already stand at the
  top of the page's section (`floor-page.blade.php:53`, `:85-89`).
- The three new sentences are items of one new list, `#floor-problems` (`#lobby-problems` on the
  lobby), directly after the banner, `role="alert"`, full width, wrapping.
- The pill counts all of them, so the count and the lines agree.

The pill is a `<summary>` in the header. Opening it shows the readings: every chip the strip has
today, one row each, with a plain label, the chip's own text unchanged beside it, and a tone dot.
A row is added for the last full read (*Last full read: 14:31:05*, `client.membershipAsOf`), which
the floor page does not show today. The page's event log stays where it is and is linked from the
readings' last row.

### 7.3 Layout

The pill is in the header's right side, 32 px tall. It is never cut with an ellipsis: its longest
text is a notice's short form, and it wraps to the header's second row when the header is narrow.
Under 700 px it shows *Live*, *Checking*, *Connecting…*, *Not current* or *N problems* — always a
word, never a dot alone — and the full notice is the first line of the readings. The readings open
as a panel under the pill, 430 px wide, or the full width on a phone. The strip's own row (about
40 px) is removed, and the drawing gains it.

### 7.4 Data

`FleetClient#feed`, `fleet{}`, `membershipAsOf` and `discrepancyState()`, as today. No new field.

### 7.5 Accessibility, performance

- The pill is the `<summary>` of a native `<details>`: a keyboard disclosure with no script. The
  tone is in the words, and the dot is decoration.
- **One live region for health:** the problems list is `role="alert"`. The pill is not a live
  region, and the existing statement elements keep the roles they have. With § 4.5's one region for
  the count, a change is announced once.
- Tones on the dark shell: the pill's text is `--ink` on `--panel-2` for ok and notice, and
  `#ffe1db` on `#4a2420` for problem and for the problem lines (10.9:1, computed).
- No motion. The reduced-motion row *last message HH:MM:SS* (`status-strip.js`, `last_message`)
  moves into the readings with the others.
- `healthLine()` runs on each render over about ten rows; the DOM is written only on a change.

Files, tests and proof are PR 3's brief (§ 12). The lobby takes the same line in PR 7 (§ 9.2).

---

## 8. Slice 5 — the page shell

Mockup: `ux-preview/05-page-shell.html`.

### 8.1 Today

`layouts/app.blade.php:130-133` is a header holding the page's `<h1>` (the view's title) and a
`@yield('header')`. The lobby adds nothing to it and prints *Lobby* as a bare `<h2>`; the floor adds
the building's counts and *Back to the lobby* (`partials/floor-header.blade.php`) and a second
*Lobby* link in its camera row (`partials/floor-page.blade.php:107`); the console adds its own nav
with *Back to the floor* (`console/layout.blade.php:12-24`); the account links exist only at the
bottom of the lobby (`dashboard.blade.php:169-186`).

### 8.2 Behaviour

One header on every page the layout serves:

- **Brand** — *Mezzanine*, a link to the lobby.
- **Where you are** — *Lobby*; on a floor page a second item for the floor; *Admin* for an account
  that may open the console (`@can('operate')`). The current page is marked `aria-current="page"`.
- **Right side**, on the pages that hold the live stream (the lobby and both floor routes): the
  attention count (§ 4.5) and the health line (§ 7), each arriving with its own pull request. On
  admin and account pages neither is shown: those pages open no stream, and a number that cannot
  update would go stale in place.
- **Account menu** — a native `<details>`: the signed-in address, *Second factor confirmed*,
  *Recovery codes and authenticator*, *Remembered browsers*, *Sign out* (the existing `logout` form).

**Who sees the nav and the menu.** They are rendered only when
`auth()->user()?->hasCompletedTwoFactorEnrolment()` is true (`app/Models/User.php:142`). That is the
check the `mfa` middleware itself makes (`app/Http/Middleware/EnsureTwoFactorSatisfied.php:58`), and
the `?->` covers the signed-out visitor. The sign-in, challenge and enrolment pages keep the brand
alone.

**The floor's name in the nav.** The server cannot name the floor: the route carries only its key,
and the name comes from the building layout the page fetches. So the Blade view renders the item as
*Floor* with `aria-current="page"`, and the script that already names the floor in the camera row —
`floor-page.js:353`, which writes `#floor-name` — writes the same name into the nav item in the same
statement. The page's `<h1>` stays the view's title (*Mezzanine — floor*), kept for assistive
technology as a visually hidden heading; `#floor-name` remains the page's visible heading.

*Lobby* as a visible `<h2>` and the console's *Back to the floor* are removed, as is the floor's
second *Lobby* link: the header is the way back on every page.

**The floor fills the window.** `.page-floor main` is `100dvh` tall: header, the floor's own row
(name and camera controls), the stage, the gesture hint, and — once PR 4 lands — the roster. The
sections that remain below start below the fold, so the 56 px reveal (`--reveal`,
`mezzanine.css:162`) is removed and the drawing gains it too.

**No mount for the entertaining half's alert control.** That half's bell mounts into a
`[data-person-alert]` element. This pull request does not add it: an empty element nothing writes
to is dormant markup. The entertaining half's alert pull request (its pull request 5) adds the
element itself, after this shell has merged, to the one partial every page holding the live stream
includes in its header, `partials/attention.blade.php` (both floor routes and the lobby). It is never added to `layouts/app.blade.php`: the layout
also serves the admin and account pages, which open no stream, and a bell there would be a control
that cannot work (§ 14).

### 8.3 Layout

Header 56 px, wrapping to a second row where its parts do not fit on one. Nav items are 34 px pills; under
700 px they keep their words and stand 44 px high on a row of their own under the rest of the header. The
account menu is 270 px wide, right-aligned.

### 8.4 Data, accessibility, performance

- No fleet data. The address shown is `auth()->user()->email`, as the lobby prints today.
- `<nav aria-label="Mezzanine">`; the menu is a disclosure, keyboard-operable with no script, and
  works with JavaScript off. A skip link to the page's main content is the header's first element.
- Focus rings are the sheet's existing `:focus-visible` (2 px `--lamp`).
- The ride's arrival reader must stay the one script in the `<head>`, before the stylesheet
  (`TheRideArrivalIsTheLayoutsTest`), and the import map stays ahead of every module script
  (`EveryModuleAPageLoadsIsVersionedTest`). The shell adds no script. No page sends a
  Content-Security-Policy header today (the design review's finding; only `ArtController` sets
  headers of that kind), so a native `<details>` needs nothing allowed.

Files, tests and proof are PR 2's brief (§ 12).

---

## 9. Slice 6 — the lobby

Mockup: `ux-preview/06-lobby-directory.html`.

### 9.1 Before the change, and the ruling

The directory's plaques and the readings are HTML boxes moved onto the drawn board while the board's
face can hold them, and docked under the room otherwise (`lobby/directory.js:133` `homeFor()`,
`FLOOR.md` § 4.1 and decision 72). On the board the list scrolls inside its box, and
`directory-more.js` says how many floors are below. Five floors do not fit a face two plaques tall.

**Where the directory stands is an operator ruling, and the latest one moves it off the board.** The
earlier one, on card#13519 (*keep the directory on the board, in smaller text, and dock it below the
drawing only on a much smaller window*), was put to the operator again as D3 with both options drawn.
The answer, of 2026-12-28, is option A: the directory beside the room (§ 16).

So the lobby work is two pull requests. The first does not depend on the answer.

### 9.2 PR 7 — the building line and the health line (independent of D3)

- **The building line.** One line in the page's flow, under the header and above the room:
  *5 floors · 16 agents*, *3 need a person* (absent when none do, never *all quiet*), the building's
  state chips, *14 of 16 reporting · last activity 3s ago*, and the membership stamp (*agents on this
  page: 16, as of 14:31:05* — today's `#lobby-stamp`, which keeps its id and its words).
- **The discrepancy sentence** (`#lobby-discrepancy`, `role="status"`) moves from the readings box
  to stand directly under the building line, where the count it qualifies is.
- **The health line** is § 7's, in the header: the same pill, the same problems list
  (`#lobby-problems`), the same readings panel holding the lobby's chips (`lobby-feed`,
  `lobby-resyncs`, `lobby-totals`, `lobby-store`, `lobby-derivation`, `lobby-sweep`, `lobby-ingest`,
  ids kept) and a link to the event log.
- **`#lobby-start-failure`** (`role="alert"`, `dashboard.blade.php:130`) is the statement for a lobby
  script that failed to start. It moves **out** of the readings, to stand beside the other
  statements at the top of the section (after `#lobby-banner`), because the readings are now inside
  a closed panel and an alert must not be. `lobby/main.js:301` lists the elements whose placeholder
  text marks a page still waiting; the pill is not one of them and has no placeholder of its own
  (it is rendered empty and hidden until the first `healthLine()`), so a start failure cannot leave
  a pill that says *Connecting…* forever.
- **The readings box leaves the board.** The directory then has the board's face to itself. Whether
  that alone lets more plaques fit depends on the two boxes' rects in `lobby/building-scene.js`,
  which were not measured (§ 15).

| Part of the building line | Source | Rule |
|---|---|---|
| *5 floors* | the composed floors, `lobby-model.js:212` `floors()` | the directory's own count |
| *16 agents* | `fleet.seats_total`, read from the wire | never recounted (`FLOOR.md` § 4.1, `AT-D3-15`) |
| *14 of 16 reporting* | `fleet.seats_live` | as above |
| *3 need a person* | the length of `needingPerson()` over every seat the page holds, shown only while the picture is current | § 3.1, § 3.2 |
| the chips | `stateChips()` (`lobby-model.js:140`) over every held seat | the plaque's own function, one more caller |
| *last activity 3s ago* | the latest `activity.last_received_at` over every held seat | `floorTotals()`'s existing rule and wording (`lobby-model.js:474`) |

### 9.3 PR 8 — the directory itself (D3: option A)

Both options are drawn in the mockup. Option A is the one built; B is kept as what was weighed.

**Option A — the directory beside the room.**

- The directory is a column beside the drawn room, as tall as its plaques; the page scrolls and
  nothing inside the column does. Every floor is visible without a press. A plaque keeps every part
  it has today (name, rooms, agents and desks, the chips, the marker row, the attention rows, the
  totals; `lobby/directory.js:238` `plaqueRow()`), in the glance words.
- The building line moves onto the board (the same element, placed by the existing docking entry),
  so the wall is not left blank.
- Layout: at 900 px and wider, two columns, the room at 1.15 parts and the directory at 0.85, the
  directory at least 340 px. **Under 900 px the order is the building line, the room, then the
  plaques**, so that an elevator ride from a floor still arrives on a room that is in view. (The
  first draft put the room last, below the fold.)
- `lobby/main.js:398` moved the camera to the board when focus entered `#lobby-directory`
  (`screen.focusBoard()`). With the directory off the board that line would swing the room to the
  wall on every Tab through the plaques. It is removed, with the line `LobbyPageWiringTest` pins for
  it (lines 176 and 484).
- `directory-more.js`, its button and its test are deleted: with no inner scroll nothing is "below".
  The gesture wire's branch for a scroller inside a drawing goes with them: the directory was the one
  element that used it.
- As built, the building line is on the board from about 1,215 px of window up; between 900 px and
  that, where the smaller room leaves the board's text under `FLOOR.md` § 12's floor, it stands above
  the room.
- *Cost:* it reverses card#13519 and card#12113, and rewrites `FLOOR.md` § 4.1's directory rows,
  decision 72 and § 12's *Directory dock width* (now *Board dock width*).

**Option B, not taken — the directory stays on the board, in short rows.**

- A floor's row on the board is its name, its chips and — only when someone there needs a person —
  one more line naming them. The rooms, the agent and desk counts, the marker row and the totals a
  plaque carries today open under the row when it is pressed or focused (a native `<details>` per
  row), so nothing is lost.
- **How many floors fit.** The face is laid out at 24 × 15 em and scaled whole (card#13519's
  `boardText()`). With a 1.6 em heading, a one-line row of about 2.2 em and a row with an attention
  line of about 3.6 em, the face holds `floor((15 − 1.6) ÷ 2.2) = 6` quiet floors, and four to five
  when two floors have someone waiting. These heights are arithmetic over the mockup's type sizes,
  not a measurement of the shipped face.
- **After that** the list scrolls inside the board as it does today, and `directory-more.js`'s
  button gains who is waiting below: *3 more floors below · 1 needs you*. A waiting agent on a
  hidden floor is also in the building line and the tab title, so it is never only below the fold.
- *Cost:* it clips again past about six floors, and a floor's detail is one press away. It reverses
  nothing.

In both options a floor with an agent needing a person is ringed, not moved: floor 1 stays floor 1,
so the list does not reshuffle while it is being read. *Refresh*, the camera buttons and the gesture
hint stay with the drawing.

*Rejected for both:* docking the directory under the room whenever it overflows the board. On this
install it always overflows, so the board would be permanently blank.

### 9.4 Accessibility, performance

- The directory is an `<ol>` under a heading, each plaque's or row's header its one link, with
  today's accessible name (*The Greenhouse, 2 working · 1 finished …*).
- Plaque text is `--lobby-plaque-ink` on `--lobby-plaque` (12.4:1) and its dim text
  `--lobby-plaque-dim` (5.9:1), as today; the attention rows are `#8a4b10` on the same cream (6.5:1,
  computed).
- The plaques are patched in place today (`directory.js:320-374`); that stays. The building line is
  a handful of text nodes written on change.

### 9.5 Files, tests, proof

- **PR 7.** Changed: `dashboard.blade.php`, `lobby/main.js`, `lobby/lobby-screen.js`,
  `lobby/lobby-model.js` (`buildingLine()`), `lobby/directory.js` and `lobby/building-scene.js` (the
  readings' box leaves the docking entry and the scene), `mezzanine.css`, `FLOOR.md` § 4.1 (the
  readings' rows and the building line). Tests that change: `Lobby/LobbyPageWiringTest` (it pins
  which elements exist and several source lines of `lobby/main.js`),
  `Lobby/TheLobbyStartsBeforeItsRoomIsDrawnTest` (it reads the start-failure element and the waiting
  placeholders), `Lobby/LobbyRendersTheFleetSnapshotTest`, `Lobby/TheLobbyIsADrawnRoomTest`,
  `Lobby/lobby-page-probe.mjs`, `Lobby/lobby-room-probe.mjs`, `Lobby/lobby-probe.mjs`,
  `tools/design/lobby-directory.browser.mjs`. New checks, each seen failing once: the building
  line's agent count is the wire's when the held count differs, and the discrepancy sentence stands
  beside it; a start failure is visible with the readings closed; the health cases of PR 3 over the
  lobby's inputs.
- **PR 8.** Changed: `dashboard.blade.php`, `lobby/main.js`, `lobby/directory.js`,
  `lobby/lobby-model.js`, `lobby/lobby-screen.js`, `lobby/building-scene.js`, `wire/camera-gestures.js`,
  `mezzanine.css`, `FLOOR.md` § 4.1, decision 72, § 12. Deleted: `lobby/directory-more.js`,
  `Lobby/TheDirectorySaysWhatIsBelowTest`, `Lobby/lobby-more-probe.mjs`. Tests that change:
  `Lobby/LobbyPageWiringTest` (the `moreBelow` lines, 186 and 493, and the `focusBoard` lines),
  `Lobby/TheDirectoryListsTheComposedFloorsTest`, `Lobby/TheLobbyIsADrawnRoomTest`,
  `Lobby/TheLobbysElevatorIsTheFloorsRideTest`, the three lobby probes,
  `tools/design/lobby-directory.browser.mjs`, `tools/design/sleeper-zs.browser.mjs` and
  `tools/design/headless-chromium.mjs` (each names the directory). New check: a building of twelve
  floors renders twelve plaques and no scrolling ancestor shorter than its content.
- Proof for each: the PHP suite, `tools/design/lobby-directory.browser.mjs`, and before/after
  screenshots of `/dashboard` at 1,400 × 1,000 and 390 × 844.

---

## 10. Slice 7 — narrow screens

Mockup: the phone frames in `ux-preview/01-roster.html` and `04-health-line.html`.

**Today.** One media query at 600 px (`mezzanine.css`, last block) shortens the hint, shrinks the
header and docks the panel at the bottom. The drawing takes every touch (`touch-action: none`).

**Behaviour, under 700 px.**

- Header: brand, the attention count as a number, the health pill as one word (§ 7.3), the account
  menu. **A problem is the same full sentence as on a desktop**, on its own wrapped line under the
  header. (The first draft reduced the health line to a dot here.)
- The stage is 55 % of the window's height and at least 320 px, at fit, with tags in their tight
  form. One finger pans and two pinch, as today.
- The roster is under it, its cards full width and stacked under tier headings, scrolling with the
  page. A press on a card opens the agent card as a bottom sheet, and the desk is brought into view
  above the sheet (§ 4.4's `inset`).
- The lobby stacks: the building line, the room, the directory.
- Every press target is at least 44 × 44 px (roster cards, pills, the close button).

**What is deliberately not done.** No separate phone view and no minimum size: `FLOOR.md` § 4.5's
ruling ("no minimum and no substitute view") stands. The page scrolls from the roster, not from the
drawing, because the drawing owns its touches; 45 % of the height is left for that.

**Files.** `mezzanine.css` for the layout. Three behaviours are outside a stylesheet's reach, a line or two
each: `floor/floor-page.js` scrolls back to the drawing and brings the desk above the sheet,
`wire/needs-person.js` puts the count's figure on the pill, and `layouts/app.blade.php` names the account
inside its menu, whose button has no room for the address.
**Tests.** `tools/design/floor-chrome.browser.mjs` sweeps window sizes and gains 390 × 844 and
844 × 390 rows: no horizontal page scroll, the roster's first card within the first screen and a half,
the panel inside the window. The 390 × 844 measurement that a problem line's text is not clipped (its
scroll width equals its width) arrives earlier, with PR 3 (§ 12); this pass repeats it at 844 × 390.
**Proof.** That tool, and screenshots at both sizes of the floor, the open card and the lobby. A real
phone has not been used on this design (§ 15).

---

## 11. Slice 8 — the admin landing page

Mockup: the last frame of `ux-preview/05-page-shell.html`.

**Today.** `console/index.blade.php:10-17` prints `App\Admin\ConsoleModules::all()` as a list, and
every console page repeats the modules as a pill row (`console/layout.blade.php:12-24`).

**Behaviour.** The landing page is a grid of cards, one per module, in `ConsoleModules::all()`'s
order (`app/Admin/ConsoleModules.php:32-75`), which the table follows. A card is one link: the
module's name, a count where the module has one, a one-line description, and at most one line that
asks for action.

| Card | Count | Action line, only when true |
|---|---|---|
| Users | accounts not retired | — |
| Floors | floors in the layout | — |
| Room maps | rooms with an authored map | — |
| Building layout | — | *Last saved …*, through `<x-utc-time>` |
| Rooms | rooms not retired | *N on no floor* |
| Agents | agents not retired | *N need a reporter update* (the `update_required` badge) |
| Agent tokens (today *Seat tokens*) | tokens not revoked | *N issued and never used* |

Each count is read by `ConsoleController` through the same class that module's own index page uses to
list its rows, and is the number of those rows that are in use, not the length of the page: Users, Room
maps, Rooms, Agents and Agent tokens list retired or revoked rows as well, and Room maps lists the rooms
with no map yet. `TheConsoleOverviewCountsWhatItsPagesListTest` holds each count to its page's rows. They
are `App\Models\User` (accounts), `App\Building\Layouts` (floors, and when the layout was saved),
`App\Floor\Floors` (room maps), `App\Building\Rooms`, `App\Read\Snapshot` (agents) and
`App\Fleet\SeatTokens`. A retired room's map stays on the Room maps page as a record on no floor and is
not counted.

**No "count unavailable" state.** The first draft had one. No reachable route leads to it: the
counts are read from the same database as the session and the signed-in user, so a database that
cannot answer has already stopped the page from being served. It is deleted. The one figure that can be
missing while the page is served is the floors': a stored layout a later rule refuses (`FLOOR.md` § 9
F17) is not a database failure, and the editor that repairs it is reached from this page. The Floors
card then shows no number, no room is called unplaced, and the Building layout card says *The saved
layout cannot be read*.

**Token counts stand outside the password confirmation, on purpose.** The design review notes that
the token pages ask for the password again and the landing page does not (not re-verified here). A
count of tokens is not a token: it is shown to an operator who has passed the second factor, and it
is the same kind of fact as the count of agents beside it.

The pill row on the other console pages stays and gains *Overview* as its first item. The cards'
descriptions are shortened from `ConsoleModules`' `blurb`s, which stay the one source.

**Accessibility.** The grid is a `<ul>`; the count is inside the link's text (*Agents, 16*). Cards are
`--panel` on `--ground` with a 1 px `--line` edge and the sheet's focus ring.
**Performance.** One count per card, on a page a person opens; no script.
**Files.** `app/Http/Controllers/Admin/ConsoleController.php`, `app/Admin/ConsoleModules.php`,
`console/index.blade.php`, `console/layout.blade.php`, `mezzanine.css`.
**Tests.** `Admin/ConsoleShellTest` (its module-link test reads every console page), and a new test
per count against a seeded fixture.
**Proof.** The PHP suite and a before/after screenshot of `/admin`.

---

## 12. Build order

Each pull request is one builder and one review, and each ships something a viewer or another module
uses: none adds code that nothing reads. `mezzanine.css` is the one stylesheet the layout may link
(`ThePageChromeIsOneLinkedStylesheetTest`), so every visual pull request touches it; each adds its
rules in a block of its own under a banner comment. Several also amend `FLOOR.md` § 4.2, so the
first four are a sequence, not parallel work.

| # | Pull request | Slices | After | May run beside |
|---|---|---|---|---|
| 1 | `wire/needs-person.js`; the lobby's `attention()` reads it; the tab title on the lobby and both floor routes | 1 | — | the entertaining half's work acts |
| 2 | The page shell: header, nav, account menu on every page | 5 | 1 | 10 |
| 3 | The health line on both floor routes, with its model, the three new problem sentences and the readings | 4 | 2 | 10 |
| 4 | The roster on both floor routes: its model, the dock, bringing a desk into view, the header count | 1 | 3 | 10 |
| 5 | Readable desks: plain words on the desk, name tags, the peek card; the 3-D floor's words | 2 | 4, **and the entertaining half's pull request 1 (the 2-D work acts)** — unless its measurement stopped the acts, in which case 4 alone (§ 14) | 7, 10 |
| 6 | The agent card, the one-character picture helper, the roster's faces | 3 | 5 (same files: `floor-page.js`, the partial) | 7, 10 |
| 7 | The lobby's building line and health line; the readings leave the board | 4, 6 | 3 | 5, 6, 10 |
| 8 | The lobby directory beside the room (owner decision D3: option A) | 6 | 7 | 5, 6, 10 |
| 9 | The narrow-screen pass | 7 | 4, 6, 7, 8 | 10 |
| 10 | The admin landing page | 8 | 2 | any |

There is no pull request for a server field: § 3.3 drops it.

### The first four, ready to brief

Each brief stands alone. Paths are from the repository root. "See it fail once" means: plant the
named defect, watch the named check go red, remove the defect. Each pull request adds
`docs/changelog.d/15935-<n>.md` and proves itself with the PHP suite, the named tools, and
before/after screenshots at 1,400 × 1,000 (the test account, `node
~/.local/share/uat-login/shot.mjs <path> <out.png>` on the sandbox after deploy, or a local run).

---

**PR 1 — who needs a person, and the tab title.**

*Build.*

1. Create `server/public/js/wire/needs-person.js`. It imports nothing. Exports, exactly:
   - `isAsking(seat)` → `seat.render_state === 'blocked'`
   - `isStuck(seat)` → `seat.render_state === 'stalled'`
   - `needsPerson(seat, confirmed)` → `confirmed === true && (isAsking(seat) || isStuck(seat))`
   - `needingPerson(seats, isConfirmed)` → those of `seats` (any iterable of seat objects) for
     which `needsPerson(seat, isConfirmed(seat))` is true, the longest asking first
   - `titleFor(base, count, picture)` → for `picture` `'live'` or `'polling'`: `` `(${count}) ${base}` ``
     when `count >= 1`, else `base`; for `'connecting'`: `` `(connecting) ${base}` ``; for
     `'not_current'`: `` `(not current) ${base}` ``
   - `attentionTitle(doc)` → a function `write(base, picture, entries)`, `entries` one per agent that needs a person,
     that computes `titleFor(…)` over their number and assigns `doc.title` only when the text differs from the last one it wrote.
2. In `server/public/js/floor/status-strip.js`, beside `feedStatus()`, export
   `picture(feed, lastReadMs, nowMs)` returning one of `'connecting'`, `'live'`, `'polling'`,
   `'not_current'` by this table, first match wins. `held` is `feed.applied === true &&
   feed.refusal === null && feed.store === null && feed.signed_out === null && !feed.reload_required`.
   `recent` is: `nowMs` is not null, and the newer of `lastReadMs` and the last stream message's
   server time (`wireMs(feed.last_message?.server_time)`) is not null and is less than `SILENCE_MS`
   (import it from `wire/fleet-client.js`; do not write 45000) before `nowMs`. `nowMs` is null until
   the client has received a server time, which is the caller's corrected clock saying it has no
   offset yet.
   - `!feed.applied`, `feed.refusal === null`, `feed.store === null`, `feed.signed_out === null`,
     `!feed.reload_required`, `feed.mode === 'normal'` and `!feed.silent` → `'connecting'`. Do not
     test `feedStatus(feed) === CONNECTING` here: the stream's first frame arrives before the first
     read answers, and `feedStatus()` says *live* from then on.
   - `held && feedStatus(feed) === LIVE` → `'live'`
   - `held && recent` → `'polling'`
   - otherwise → `'not_current'`
3. In `server/public/js/lobby/lobby-model.js`, `attention()` (line 409): replace the two inline
   tests `seat.render_state === 'blocked'` and `seat.render_state === 'stalled'` with `isAsking(seat)`
   and `isStuck(seat)`, imported from `../wire/needs-person.js`. Nothing else in the function
   changes, and its output must be identical.
4. In `server/public/js/floor/floor-page.js` and `server/public/js/lobby/main.js`: create one
   `attentionTitle(document)` per page. At the place each page writes its feed chip
   (`say('floor-feed', …)` at `floor-page.js:327`; the `lobby-feed` write in `lobby/main.js`), call
   `write(base, pic, entries)` where:
   - `entries` holds one entry for each of
     `needingPerson(client.seats.values(), (seat) => !client.readStatus(keyOf(seat)).missing)`.
     Build the key with `keyOf` from `wire/seat-key.js` (`floor-page.js` imports it; `lobby/main.js`
     gains the import); do not build a key by hand (`TheKeyPrimitiveIsTheOnlyKeyBuilderTest`).
   - `pic` is `picture(client.feed, wireMs(client.membershipAsOf), correctedNowMs(client.clockOffsetMs, clock.now()))`,
     both from `wire/duration.js`. `clock` is the object `livePage()` returns to each page.
     `clock.now()` alone is the browser's uncorrected clock.
   - `base` on the lobby is the title the server rendered, read once at start. On a floor page it is
     `` `${name} · Mezzanine` `` once the frame names the floor (the value written to `#floor-name` at
     `floor-page.js:353`), and the server-rendered title until then.

*Exact strings.* `(2) Mezzanine`, `Mezzanine`, `(2) The Greenhouse · Mezzanine`,
`(connecting) Mezzanine`, `(not current) Mezzanine`.

*Tests to add.* `server/tests/Feature/Floor/needs-person-probe.mjs`, driven by
`server/tests/Feature/Floor/TheTabTitleCountsWhoNeedsAPersonTest.php` in the style of
`TheStripCountsTheClientsOwnResyncsTest`. Cases, each seen failing once:
- a `blocked` seat and a `stalled` seat, both confirmed → 2;
- a `stale` seat whose `activity_state` is `blocked` → 0 (plant: key the predicate on
  `activity_state`);
- an unconfirmed `blocked` seat → 0 (plant: ignore `confirmed`);
- `titleFor` for each of the four pictures, and for a count of 0;
- `picture()`: stream live but `applied` false and a refusal held → `not_current` (plant: return
  `live` from `feedStatus()` alone); the stream has spoken, `applied` false, no refusal →
  `connecting` (plant: require `feedStatus(feed) === CONNECTING`); feed down with a read 5 s old →
  `polling`; feed down with a read 60 s old → `not_current`; nothing received yet → `connecting`;
  signed out → `not_current`;
- `attentionTitle` over a fake document: two identical writes assign `title` once;
- one title writer: `grep -rln "\.title\s*=" server/public/js` names `wire/needs-person.js` and no
  other file (plant: a second assignment in `floor/floor-page.js`). Before this pull request the
  command prints nothing.

*Tests that must pass unchanged* (they prove step 3 changed nothing):
`Floor/TheDirectoryPlaqueReadsWhatTheClientHoldsTest`, `Lobby/TheDirectoryListsTheComposedFloorsTest`,
`Lobby/LobbyRendersTheFleetSnapshotTest`, `Lobby/lobby-probe.mjs`,
`EveryModuleAPageLoadsIsVersionedTest` (it walks the files on disk, so the new module needs no
registration).

*Tests that may need a line.* The fakes that stand in for `document` gain a `title`:
`Floor/fake-floor-page.mjs`, `Lobby/lobby-page-probe.mjs`. `Floor/FloorPageWiringTest` and
`Lobby/LobbyPageWiringTest` pin source lines of the two entry files; run both first, and change one
only if the new call moved a line it pins. The population of tests that load either entry file is
`grep -rl "lobby/main\.js\|floor-page\.js" server/tests tools/design`.

*Documents, same pull request.* `docs/design/FLOOR.md` § 4.1, the attention-line row: its `blocked`
and `stalled` tests are `wire/needs-person.js`'s. § 4.4 (routes): a paragraph, *the tab title*, with
§ 3.2's table. § 13: one decision row — asking and stuck both count; the count is shown only while
the picture is current.

*Proof.* The PHP suite. Two screenshots cannot show a tab title, so the builder reports
`document.title` read from the sandbox page before and after, with a fixture or a live agent that is
`blocked`.

---

**PR 2 — the page shell.**

*Build.*

1. `server/resources/views/layouts/app.blade.php`, the header at lines 130-133. Replace it with, in
   order: a skip link to the main content; the brand, a link to `route('dashboard')` reading
   *Mezzanine*; `<nav aria-label="Mezzanine">` with *Lobby* (`route('dashboard')`), a
   `@yield('nav-here')` for a page's own item, and under `@can('operate')` *Admin* (the console's
   index route); the page's `<h1>` (the `title` section, as today) with the class `visually-hidden`;
   `@yield('header')`; and the account menu, a native `<details>` whose summary is the signed-in
   address and whose items are *Second factor confirmed*, *Recovery codes and authenticator*
   (`route('two-factor.codes')`), *Remembered browsers* (the route `dashboard.blade.php` links
   today), and *Sign out* (the existing `logout` form, moved). Mark the current page's nav item
   `aria-current="page"`.
2. Render the nav and the menu only inside
   `@if (auth()->user()?->hasCompletedTwoFactorEnrolment())`. Every other visitor gets the brand and
   the `<h1>` alone.
3. `server/resources/views/dashboard.blade.php`: line 39's `<h2 id="lobby-heading">` keeps its id and
   text and gains `visually-hidden` (the section is labelled by it). Delete lines 169-186, the
   account links, now in the menu.
4. `server/resources/views/floor.blade.php` and `floor3d.blade.php`: add
   `@section('nav-here')<a id="nav-floor" aria-current="page" href="">Floor</a>@endsection`.
   In `server/public/js/floor/floor-page.js:353`, the statement that writes `#floor-name` also
   writes the same text to `#nav-floor`.
5. `server/resources/views/partials/floor-header.blade.php`: keep `#floor-fleet-counts`. Remove the
   *Back to the lobby* pill. `floor-page.js:137` reads `a.floor-home` for the elevator cab's lobby
   stop: give the brand link the `floor-home` class on the floor pages' behalf (the layout adds the
   class to the brand on every page; it is one selector, and the line `FloorPageWiringTest` pins at
   line 263 then stands unchanged). In `server/public/css/mezzanine.css`, remove the `.floor-home`
   icon and narrow-width rules; the class is now a script hook only. They are the `.floor-home::before`
   house icon and, in the 600 px query, `.app-header > .floor-home` (which sets `font-size: 0`) and
   its `::before`: left in place they would put a house before *Mezzanine* and, on a narrow screen,
   make the word itself disappear. Each selector is shared with the camera row's pills, so remove
   `.floor-home` from the selector lists and leave the other selectors' rules as they are.
6. `server/resources/views/partials/floor-page.blade.php:107`: remove the second *Lobby* link.
7. `server/resources/views/console/layout.blade.php`: remove *Back to the floor* (line 22).
8. `server/public/css/mezzanine.css`: a new block under a banner comment, using the existing tokens
   (`--panel`, `--line`, `--lamp`, `.pill`). Header 56 px, wrapping to a second row where its
   parts do not fit on one; nav items 34 px; the menu 270 px wide and right-aligned; `.page-floor main` 100dvh; remove the `--reveal` rule
   (line 162) and its uses.
9. Do not add a script to the `<head>`, do not link a second stylesheet, do not add an element for a
   control that this pull request does not ship.

*Exact strings.* *Mezzanine*, *Lobby*, *Floor* (until the script names it), *Admin*, *Skip to the
page*, *Second factor confirmed*, *Recovery codes and authenticator*, *Remembered browsers*, *Sign
out*.

*Tests to change.* Two populations, each a command run from `server/`:
- `grep -rl "app-header\|Back to the lobby\|floor-home\|console-nav\|Admin console" tests ../tools/design`
  prints `Floor/FloorPageWiringTest`, `Floor/fake-floor-page.mjs`, `Floor/fleet-client-probe.mjs`,
  `Floor/panel-keyboard-probe.mjs`, `tools/design/floor-fixture.browser.mjs`,
  `tools/design/floor-ride.browser.mjs`.
- `grep -rl "Sign out\|two-factor.codes\|Signed in as" tests` prints
  `RememberedBrowserSettingsTest`, `RememberedBrowserTest`, `SignOutEverywhereElseTest`,
  `TwoFactorEnrolmentStatesTest`, `TwoFactorMoveAuthenticatorTest`, `TwoFactorRecoveryCodesTest`,
  `TwoFactorResetSurfaceTest`. Read each: change the ones that assert the lobby's markup, leave the
  ones that only name a route.
- Also: `Admin/ConsoleShellTest` (`test_every_registered_module_is_linked_from_every_console_page`),
  `Admin/FreshUserReachesTheDashboardTest`, `Admin/AnObserverReadsTheFleetTest`,
  `Admin/FloorsConsoleTest` and `tools/design/served-pages.mjs` (both read the floor pages'
  header), `tools/design/floor-chrome.browser.mjs` (it measures the chrome's rows and the reveal),
  `Lobby/LobbyPageWiringTest` (the lobby heading).
- Must pass unchanged: `ThePageChromeIsOneLinkedStylesheetTest`, `TheRideArrivalIsTheLayoutsTest`,
  `EveryModuleAPageLoadsIsVersionedTest`, `MfaGateTest`, `AuthSurfaceTest`.

*Tests to add,* each seen failing once: every route the layout serves to a session with the second
factor enrolled carries the nav and the account menu (derive the routes from the `mfa` groups in
`server/routes/web.php`); the sign-in page, the challenge page and the enrolment page carry neither
(plant: drop the `@if`); an observer's header has no *Admin*; the floor page's nav item is
`aria-current`.

*Documents, same pull request.* `docs/design/FLOOR.md` § 4.2, *the page around the room*: the header
and nav replace the chrome list's lobby links; the reveal is gone and why. § 13: one decision row.

*Proof.* The PHP suite; `tools/design/floor-chrome.browser.mjs`; before/after screenshots of
`/dashboard`, `/floor/{floor}`, `/floor/{floor}/3d`, `/admin` and the recovery-codes page at
1,400 × 1,000 and 390 × 844, and of the sign-in page.

---

**PR 3 — the health line on the floor pages.**

*Build.*

1. `server/public/js/floor/status-strip.js`: export `healthLine(input)` exactly as § 7.2 of this
   plan specifies — the pill table, the problems table, the notices table and the four precedence
   rules. It returns `{ picture, tone, pill, problems, notices, rows }`; `rows` maps each chip
   (`feed`, `store`, `derivation`, `sweep`) to `'ok'`, `'notice'` or `'problem'`. Reuse `picture()`
   from PR 1 and `feedStatus()`; do not re-derive either.
2. `server/resources/views/partials/floor-header.blade.php`: add
   `<details id="floor-health" class="health">` whose `<summary id="floor-health-pill">` is the pill,
   rendered empty and hidden. Move the strip's chips (`partials/floor-page.blade.php:60-82`; ids
   `floor-feed`, `floor-connection`, `floor-resyncs`, `floor-last-message`, `floor-art`,
   `floor-store`, `floor-derivation`, `floor-sweep`, `floor-ingest`, `floor-clock`, `floor-sky`, and
   `floor-fleet-counts` from the header) into it as rows of a `<dl>`: the `<dt>` is the plain label
   below, the `<dd>` is the existing element with its id. Add one row, `floor-last-read`. End with a
   link to `#floor-log`. Remove the strip's `<section>`; keep its heading text as the panel's
   heading.
3. **Do not change a chip's text.** `floor-page.js:327-338` keeps writing `feed: live`,
   `stream: connected`, `resyncs: 0`, `building: …` and the rest, byte for byte; the plain label is
   static Blade text beside it. Add only: `say('floor-last-read', …)` with *last read `<time>`* or
   *not read yet*; the pill's text; a `data-tone` on each toned chip and on the pill; and the
   problems list.
4. `server/resources/views/partials/floor-page.blade.php`: after `#floor-banner` (line 53) add
   `<ul id="floor-problems" class="problems" role="alert" hidden></ul>`. `floor-page.js` fills it
   with the problems whose `stated` is null, one `<li>` each, keyed by id and written only on change.
5. The floor page computes the discrepancy sentence the way the lobby does
   (`lobby/lobby-screen.js:241`: `feed.applied && state !== null ? discrepancyNotice(state.held,
   state.total) : null` over `client.discrepancyState()`), passes it to `healthLine()`, and prints
   it in a readings row, `floor-discrepancy`.
6. `server/public/css/mezzanine.css`: a new block. Pill 32 px, never `text-overflow: ellipsis`; tones
   by `data-tone`; `.problems li` full width, wrapping, `#ffe1db` on `#4a2420` with a 6 px left edge
   in `--alarm`; the readings 430 px wide, full width under 700 px, where the pill shows its
   one-word form.

*Exact strings.* The pill: *Connecting…*, *Not current*, *Not current · 2 problems*, *1 problem*,
*2 problems*, *Live · all systems normal*, and the notices' short forms. The one-word forms: *Live*,
*Checking*, *Connecting…*, *Not current*, *N problems*. The new sentences:
- *This page has heard nothing from the server since 14:18:07. What is shown is the last floor
  received.* / *This page has not been able to read the floor yet.*
- *The state calculation has stopped. What each agent is shown doing may be out of date.*
- *The idle-agent check has stopped (last run 13:02:40). An agent that has died may still be shown
  as working.* (without the bracket when `sweep_last_run_at` is null)
- *No agent is reporting. The last report from any agent arrived at 09:00:12. Either every agent has
  stopped, or reports are not reaching this server.* (the middle sentence is dropped when
  `ingest_last_receipt_at` is null)
- Notices: *Floor loaded — waiting for live updates*; *Live updates are down — checking every 10
  seconds, last read 14:31:05* (the 10 is
  `CADENCE_MS / 1000`, not a literal); *Reconnecting — last read 14:31:05*; *Live · state is running
  behind*; *Live · the agent count does not match*; *Live · some pictures failed to load*;
  *Live · `<label>`: `<raw>`*.
- Plain labels: *Live updates* (feed), *Connection* (stream), *Last full read*, *Catch-ups this
  visit* (resyncs), *Database* (store), *State calculation* (derivation), *Idle-agent check*
  (sweep), *Last report from any agent* (ingest), *Building*, *Agents on this page* (discrepancy),
  *Pictures* (art), *Wall clock and sky*, *Times shown in*. Heading: *System readings*.

*Tests to add.* `server/tests/Feature/Floor/health-line-probe.mjs` with
`TheHealthLineSaysNormalOnlyWhenItIsTest.php`. Cases, each seen failing once:
- reports stopped: feed live, three `ok`s, `seats_total` 16, `seats_live` 0 → one problem,
  `none_reporting`, pill *1 problem* (plant: omit the row);
- the stream speaking, `applied` false, a 500 refusal → *Not current*, the `refused` problem, and no
  indicator problem (plant: trust `feedStatus()`);
- `fleet.sweep: "stalled"` → the sweep sentence with its last run; `fleet.fold: "stalled"` → the fold
  sentence; both → *2 problems* and both sentences;
- page load: feed connecting, `fleet` null → *Connecting…* and no problems (plant: evaluate the
  indicators); and the same with the stream already speaking → *Connecting…*, no problems;
- `feed.store` set → exactly one problem, `store`;
- feed down, a read 5 s old → the polling notice and no problem;
- a read has landed and the stream has not spoken → the `opening` notice, never *all systems
  normal* (plant: omit the row);
- a discrepancy, a layout failure, an art failure each keep the pill from *all systems normal*;
- an indicator value the page does not know → a notice, its row never `ok` (plant: map it to ok);
- no problem's text contains an ellipsis; `floor-chrome.browser.mjs` at 390 × 844 measures a
  problem line's scroll width equal to its width (plant: `text-overflow: ellipsis; white-space:
  nowrap`).
Derive the enum values of `db`, `fold` and `sweep` from `docs/design/FLEET-STATE.md` § 8.2.4 as
`TheDeskSpeaksTheDocumentsWordsTest` derives its words, so a value added there reds until it has a
row.

*Tests to change.* `Floor/FloorPageWiringTest` (the strip's section is gone and its chips have a new
parent; it also pins the `floor-fleet-counts` paint line at 546, which must stay as it is, and
requires `#floor-log` inside a closed `<details>`, which this pull request does not move),
`Floor/fake-floor-page.mjs` (new ids), `tools/design/floor-chrome.browser.mjs` (it measures the
strip's row, and gains the 390 × 844 problem-line measurement above),
`tools/design/floor-ride.browser.mjs` (the cab prints the feed line),
`tools/design/served-pages.mjs`, `Admin/FloorsConsoleTest` (it reads `floor-fleet-counts`).
Must pass unchanged, because no chip's text changed: `Floor/TheStripCountsTheClientsOwnResyncsTest`,
`Floor/fleet-client-probe.mjs`, `Floor/floor-art-loss-probe.mjs`. The population is
`grep -rl "status-strip\|floor-strip\|floor-feed\|floor-connection\|floor-resyncs\|floor-store\|floor-derivation\|floor-sweep\|floor-ingest\|floor-fleet-counts" server/tests tools/design`.

*Documents, same pull request.* `docs/design/FLOOR.md` § 4.2: the health line replaces the strip's
row; the sentence "a dot waits until the strip's model carries a tone per chip" becomes "the model
carries one". § 5.3: the fold's fleet banner and the sweep's banner text are built, with their
sentences; a new row for *no agent is reporting*. § 5.5: the pill, the three pictures, the
precedence. § 9: the `silent` sentence beside F1. § 13: one decision row.

*Proof.* The PHP suite; `tools/design/floor-chrome.browser.mjs`; before/after screenshots of
`/floor/{floor}` in the normal state, with the readings open, and — from a fixture or a local run
with `fleet.sweep: "stalled"` — the problem state at 1,400 × 1,000 and 390 × 844.

---

**PR 4 — the roster on the floor pages.**

*Build.*

1. New `server/public/js/desk/roster.js`, pure (no DOM, no import of `wire/animation-set.js`):
   - `rosterModel({ desks, seats, isConfirmed, nowMs, picture })` → `{ header, rows }`. A row is
     `{ key, seat_id, href, tier, chip, name, task, line, flags }`. `tier` is `'needs'`, `'stuck'` or
     `'other'`; order per § 3.1 of this plan; `chip` per § 3.4's states table (the unconfirmed row
     first); `task` from `taskFacts(seat.task)` in `wire/task.js`, *No task reported* only when the
     title is null; `line` per § 3.3; `flags` per § 4.2 (the two *worth a look* tests with
     `lobby-model.js`'s exported thresholds and `contextCandidates()`, then `config_invalid`,
     `fold_lag`, `update_required` by name, then *⚠ +N*). `header` is *2 need a person · 6 on this
     floor*, or *6 on this floor* with none or while `picture` is not `live` or `polling`.
   - `dockFor(box, extent)` → `'under'`, `'strip'` or `'beside'` per § 4.3; `'under'` when `box.w < 700`.
2. `server/public/js/desk/state-words.js`: the glance tables of § 3.4 (state words, state lines,
   the three named badge words) beside `LABEL`. Only the rows the roster prints; the desk's own
   drawn words change in PR 5.
3. `server/resources/views/partials/floor-page.blade.php`: wrap the stage and a new
   `<section id="floor-roster" aria-label="Agents on this floor">` (a header, then
   `<ul id="floor-roster-cards">`) in one container, `#floor-shared`, whose box `dockFor()` reads.
   Move the Desks `<details>` (lines 296-299) to be the roster section's last child, unchanged: same
   ids, same heading, still closed.
4. `server/public/js/wire/camera.js`: `bringIntoView(camera, rect, inset)` per § 4.4.
   `server/public/js/floor/floor-screen.js`: `focusDesk(key, inset)` beside `fitFloor()`, exposed by
   `startFloorScreen()`. `server/public/js/floor/painter-renderer.js` and
   `server/public/js/floor3d/main.js`: `focus(key, inset)` on the camera view each returns.
5. `server/public/js/floor/floor-page.js`: paint the roster from `rosterModel()` in `paint()`, rows
   keyed and arranged as `paintDesks()` does; a card's click calls `openDesk(seatId)` then
   `view.focus(key, inset)`; a `ResizeObserver` on `#floor-shared` sets `data-dock` on it from
   `dockFor()`; the 1 s tick (line 447) refreshes the rows' lines.
6. The header count. `partials/floor-header.blade.php` and `dashboard.blade.php`'s one
   `@section('header')` (create it only if it is absent: Blade silently drops a second section of
   the same name) each add
   `<details id="attention" hidden><summary data-attention-count aria-live="polite"></summary><ul data-attention-list></ul></details>`.
   Extend PR 1's writer: `attentionTitle(doc)`'s `write()` also takes the list of agents needing a
   person and writes the pill (*2 need you*, hidden when the count is 0 or not shown) and its list.
   Each entry is `{ text, href }`, `href` null while no layout is held, in § 3.1's order; the page
   builds it. An entry with a null `href` is listed as text, not as a link (§ 4.5). Both pages
   already call it.
7. `server/public/css/mezzanine.css`: a new block. Sizes per § 4.3.

*Exact strings.* *Agents*, *2 need a person · 6 on this floor*, *1 needs a person · 6 on this floor*,
*6 on this floor*, *2 need you* / *1 needs you*, the chips of § 3.4, *No task reported*, *needs you
since 14:31 · last activity 12m ago*, *last activity 11m ago*, *not heard from for 2h 06m*,
*⚑ context 91 % full*, *⚑ a call running 40m 12s*, *⚑ set-up problem*, *⚑ running behind*,
*⚑ update needed*, *⚠ +2*; tier headings *Needs a person*, *Working*, *Resting*, *Away*.

*Tests to add.* `server/tests/Feature/Desk/roster-probe.mjs` with
`TheRosterPutsWhoNeedsAPersonFirstTest.php`, over `tests/Feature/Floor/fixtures/fx-lobby.json` and a
small fixture of its own. Cases, each seen failing once:
- two `blocked` seats ordered by `blocked_since`, then a `stalled` seat, then the rest in desk order;
- an unconfirmed `working` seat reads *can't confirm* (plant: map by `render_state` first);
- a `stale` seat holding a board card shows the card's title (plant: read the bubble);
- `disabled` → *reporting off*; `offline` with a null receipt → *has not reported yet*;
- a `working` seat with `config_invalid` carries *⚑ set-up problem*;
- a null `context` is never flagged; a 10-minute `longest_open_call` is;
- `picture` `not_current` → the header has no count;
- `dockFor()` on § 4.3's three rows; a box 600 px wide → `under`;
- `bringIntoView()`: a rect inside the reduced surface returns the same camera; a rect behind a
  440 px right inset is centred in the remaining width at the same zoom.

*Tests to change.* `Floor/FloorPageWiringTest` (new ids; the Desks list has a new parent but is
still inside its closed `<details>`, which line 479 requires), `Floor/Floor3dPageWiringTest`,
`Floor/fake-floor-page.mjs`, `Floor/panel-keyboard-probe.mjs` with
`Floor/ThePanelTakesAndGivesBackTheKeyboardTest` (focus returns to a roster card),
`Floor/floor-art-loss-probe.mjs`, `Floor/fleet-client-probe.mjs` and
`Floor/TheThreeDFloorsRideIsNavigationTest` (they exercise the renderer's camera view),
`Lobby/LobbyPageWiringTest` and `Lobby/lobby-page-probe.mjs` (the header section),
`tools/design/floor-chrome.browser.mjs`, `tools/design/floor3d.browser.mjs` (it names the Desks
section). Must pass unchanged: `Floor/TheDesksListNamesItsOwnFloorTest`,
`Floor/TheListViewRendersEveryDeskMemberTest`, `Floor/TheNewDeskKeepsEveryLeafTest`,
`Floor/desk-list-probe.mjs`, `Floor/TheKeyPrimitiveIsTheOnlyKeyBuilderTest`. The populations are
`grep -rl "floor-desks\|floor-below\|desk-list\.js" server/tests tools/design` and
`grep -rl "fitFloor\|floor-fit\|painter-renderer\|floor3d/main\.js" server/tests tools/design`.

*Documents, same pull request.* `docs/design/FLOOR.md` § 4.2: the roster, its tiers and its dock.
§ 4.5: the list view is the roster's last part; *the camera is navigation* gains bringing a desk
into view. § 12: rows for the docks (148 px, 64 px, 300 px) and the narrow bound (700 px). § 13: one
decision row.

*Proof.* The PHP suite; `tools/design/floor-chrome.browser.mjs` and `floor3d.browser.mjs`;
before/after screenshots of `/floor/{floor}` and `/floor/{floor}/3d` at 1,400 × 1,000, 1,440 × 900
and 390 × 844, and one with a card pressed showing the desk in view beside the panel. The builder
measures the floor's extent and the chrome's height from the frame and reports § 4.3's table with
real figures.

---

## 13. Amendments to the ratified documents

Each is a diff to the owning section in the pull request that makes it true, with the reason beside
it. None is made by this plan.

| Document, section | What changes | PR | Supersedes |
|---|---|---|---|
| `FLOOR.md` § 2.4, wording table | the quiet age reads *last activity N ago*; *nothing done yet* reads *no activity yet* | 5 | the verbatim wording of card#9209's table, with the operator's sign-off (D2) |
| § 4.1, attention-line row; § 4.4 | the shared predicates; the tab title | 1 | nothing |
| § 4.1, the readings' rows | the building line; the readings move to the health line; where the start failure, the stamp and the discrepancy stand | 7 | the readings box on the board (card#12113) |
| § 4.1, the directory's rows and the attention line's words, decisions 67, 68 and 72, § 12 *Directory dock width* (renamed *Board dock width*) | the plaques beside the room, the building line on the board, the glance words on the plaques | 8 | card#13519 and card#12113's directory on the wall |
| § 4.2, *the page around the room* | the header and nav; no reveal (2); the health line in place of the strip row (3); the roster (4) | 2, 3, 4 | card#11045 PR-A's chrome list |
| § 4.2, *the floor is legible without hover* | name tags under a stated zoom; the peek card | 5 | nothing: it adds the means to the stated end |
| § 4.3, the panel table | § 6.3's column, row by row; *a warning is never folded*; the *Older activity* rule | 6 | the panel's single-column order |
| § 4.5 | the list is the roster's last part; bringing a desk into view | 4 | "in the first of the sections below the room" |
| § 5.1, glance set; § 7.1, chip paragraph | the chip's words and the glance state lines of § 3.4, ratified in place of "an unratified display form" | 5 | the glyph strings as display words |
| § 5.3, § 5.5, § 9 | the health line; the fold and sweep banners built; *no agent is reporting*; the `silent` sentence | 3 | "each chip its WORDS alone, with no coloured state dot" |
| § 7.2 | a *glance word* column | 5 | the raw id on the desk's badge row |
| § 12 | rows for the roster's docks and the narrow bound (4), the tag threshold (5) | 4, 5 | nothing |
| § 13 | one decision row per ruling taken | each | — |
| `BOARD-TASK.md` § 15.11 | a *card says* sentence beside each existing one | 6 | nothing |

`FLEET-STATE.md` is amended in its wording alone: where it quotes the quiet age it reads *last activity … ago*
(PR 5). Nothing here changes what the server publishes.

`tools/design/verify-floor.py` re-derives several of these cells from the document on every run, so
an amendment and its code must land in one pull request or that gate reds.

---

## 14. Conditions shared with the entertaining half

The entertaining half's pull requests are named here by their numbers in that plan's build table
(its § 13).

- **One predicate, one title writer.** This half's PR 1 creates `wire/needs-person.js` and is the
  only writer of `document.title`. The entertaining half's person alert imports it, defines no
  `needsPerson` or `titleFor` of its own, writes no title, and lands after PR 1. Its pennant and
  raised paw read `isAsking`; its padlock reads `isStuck`; its chime, wall-screen, notice board and
  pet read `needsPerson`. *Declared here; checked by* PR 1's test, that
  `grep -rln "\.title\s*=" server/public/js` names one file. The test stays in the suite, so a later
  pull request from either half that assigns a title reds it.
- **The alert control's mount.** The entertaining half's pull request 5 (the alert) adds its
  `[data-person-alert]` element itself, after PR 2 has merged, to
  `partials/attention.blade.php`, beside `#attention` and not inside it: both floor routes and the lobby
  include that partial in their header section, and no admin view does. It is never added to
  `layouts/app.blade.php` (§ 8.2 says why this half does not add it empty, and why not the layout).
  The entertaining half edits `layouts/app.blade.php` in no pull request.
- **Order where the two halves edit the same files:**

  | Files | This half | The entertaining half | Order |
  |---|---|---|---|
  | `desk/desk-render.js`, `floor/desk-layout.js`, `floor/scene.js` | PR 5 (the desk's drawn words) | 1 (the 2-D work acts: the act table, the dwell and the props, one pull request); 4 (the pennant, which also needs this half's PR 1); 7 (the context in-tray, drawn in the scene) | **their 1 first**, then PR 5 — unless their measurement stopped the acts, in which case PR 5 waits for nothing of theirs. Their 4 lands first or rebases on PR 5. Their 7: whichever is open second rebases |
  | `floor3d/floor-labels.js` | PR 5 (the 3-D words) | 3 (the 3-D acts' prop label); 4 (the pennant) | theirs land first or rebase on PR 5 |
  | `floor/floor-page.js`, `partials/floor-page.blade.php`, `floor/floor-screen.js`, `floor3d/main.js` | PRs 1, 3, 4, 5, 6 (`floor-screen.js` and `floor3d/main.js`: PRs 4 and 5) | 1, 5 (the alert's `placeOf`), 8 (wall-screen mode), 10 | whichever is open second rebases; wall-screen after PR 2, 4 and 7 |
  | `partials/attention.blade.php` | PR 4 | 5 (the alert mount) | whichever is open second rebases; their 5 after PR 2 |
  | `dashboard.blade.php`, `lobby/main.js`, `lobby/directory.js` | PRs 1, 4, 7, 8 | 5 (the alert's mount and `placeOf`), 9 (the lobby notice board) and 10 (the walkers) | their 5 after PR 2, whichever is open second rebases; their 9 and 10 after PRs 7 and 8 |
  | `lobby/lobby-model.js`, `lobby/lobby-screen.js`, `lobby/building-scene.js` | PRs 1, 7 | 9, 10 | whichever is open second rebases |
  | `FLOOR.md` § 5.1, § 7.1, § 12, § 13 (decision row numbers) | most | most | whichever is open second rebases, and takes the next free decision row number |
  | `public/css/mezzanine.css` | every PR, a block each | every drawn PR, a block each | no order |

  This half edits no walk, animation or paint module (`floor/walks.js`, `wire/animation-set.js`,
  `floor3d/*-paint.js`, `lobby/building-paint.js`).
- **What this half declares:** the stage's box can change size when the roster's dock changes; the
  renderer already re-reads it. `#floor2d-tags` sits above the drawing and below the panel and takes no
  pointer events. Each part of the header is an element of its own — the nav, the attention list
  (`#attention`), the account menu, the health pill (`#floor-health`, and the lobby's) — the problem
  lines are a list of their own under the header (`#floor-problems`, `#lobby-problems`), and the
  roster is one `<section>`. So the wall-screen mode can do what its plan states: hide the header's
  nav, attention list and account menu, and the roster, and keep the floor's name, the health pill
  and the problem lines. After PR 3 the health pill is the only home of the feed's status and the
  indicators, so a wall-screen rule that hid the whole `<header>` would hide them too.
- **What neither can check alone:** that a new prop, idle animation or lobby figure does not sit
  under a name tag or the building line. The check is a screenshot of both halves together before
  either is released.

---

## 15. What could falsify this, and what was not verified

**Hazards, and the check that catches each.**

| Hazard | Check |
|---|---|
| The line says *all systems normal* while no report arrives | PR 3's *reports stopped* case |
| The line or the title claims *live* over a floor that was never read | PR 1's and PR 3's `applied` cases |
| A problem is cut or hidden on a narrow screen | PR 3's no-ellipsis case and its 390 × 844 scroll-width measurement; PR 9 repeats the measurement at 844 × 390 |
| A healthy page load reads *not current* | PR 1's and PR 3's stream-already-speaking cases |
| The polling test is measured against the viewer's own clock | not held by a test: `picture()` takes `nowMs` as given, so only the caller can get it wrong. PR 1's brief names the exact call, and its review reads the two call sites |
| The count is hidden although the floor is seconds old (polling) | PR 1's polling case |
| The count says 0 while the page is not current | PR 1's `not_current` cases |
| Two scripts write the title | PR 1's one-file test (§ 14) |
| A plain word says more than the page knows | § 3.4's "why" and "not said" columns; PR 4's unconfirmed, stale-task, disabled and never-reported cases |
| A plain word hides a raw value an operator needs | every raw value stays in Details and the list; PR 6's kept-slots check |
| An activity row cannot be reached | PR 6's twelve-row case |
| The dock choice oscillates as the stage resizes | `dockFor()` reads the shared container, never the stage |
| Tags and the scene's nameplate both drawn large | the mode is a pure function of zoom with one bound; a probe at 0.84 and 0.86 |
| A badge added to D2 has no plain word | `verify-floor.py` G7 over the new column |
| The shell's nav shown to a half-signed-in session | PR 2's sign-in, challenge and enrolment checks |

**Known costs, stated and not defended.**

- *Needs you* persists through an approved, running command (§ 3.1). The card's head says it may
  already be answered; the count still includes it.
- *No agent is reporting* is a red line whenever every agent's machine is off — overnight on a small
  install, for example. It is true each time, and it is the same reading that catches a dead pipe;
  the page cannot tell the two apart, and says so in the sentence.
- *Last activity 12m ago* on a waiting agent is approximate (§ 3.3).
- A viewer with JavaScript off sees the shell and the placeholders, as today.
- A floor of more than about forty agents makes the under-dock a long sideways scroll; the tier
  order still puts attention first.
- Two browser tabs show independent counts; nothing shares state between tabs.

**Not verified.**

- No test, PHP suite or browser job was run for this plan. Every "must pass unchanged" and "may need
  a line" is a prediction from reading.
- The mockups were validated as balanced, network-free HTML. They were not opened in a browser, so
  their rendering is unseen.
- § 7.1's two measured behaviours and § 6.5's face timing are the design review's measurements. This
  plan re-read the code behind each and did not re-run them.
- § 4.3's floor extent (about 1,784 × 855) and chrome height (128 px) are estimates from `floor.png`
  and the stylesheet. PR 4's builder reports the table with measured figures.
- Whether the client reads a snapshot while its mode is `reconnecting` or `backoff` was not traced.
  § 3.2's `recent` test makes the answer immaterial: with no fresh read the picture turns
  `not_current` after 45 s either way.
- What `feed` holds when the first snapshot fails with a network error and no HTTP status (whether
  `refusal` is set) was not traced; § 7.2's `silent` problem covers a `not_current` picture with no
  named cause.
- How `floor3d/main.js` moves its orbit target, and so how small `focus()` is there (§ 4.4).
- Contrast figures are computed from the sheet's colour tokens by a script with the WCAG formula,
  not measured on a rendered page. `--state-ink` on `--state-stalled` computes to 5.5:1, the lowest
  of the chips used here.
- § 14 names the entertaining half's pull requests by the numbers in that plan's build table and
  repeats its wall-screen and alert-mount terms. That plan is another designer's; if its table is
  renumbered or those terms move, § 14 follows it. Which files its pull requests 7 and 10 edit was
  taken from its text, not derived from code, because neither is built.
- How soon the first read answers after the stream's first frame on a real server was not measured.
  § 3.2's `connecting` rule needs only that the frame can arrive first.
- Nothing was tried on a real phone, a touch screen or a screen reader.

---

## 16. Decisions

**Settled, recorded here for the trail.**

- **Who counts as needing a person** (the first draft's D1): asking and stuck both count; finished
  agents do not. Settled by the dispatching seat for both halves.
- ***Waiting 12m* as a server field** (the first draft's D7): not built. § 3.3 gives the wording
  used instead and the route if it is ever wanted.

**For the product owner.** Each has a recommendation, and the plan is written to the recommendation
except where a decision says how it was answered.

**D2 — The words.** § 3.4's tables, in particular: *needs you*, *stuck*, *finished* (for the sleeping
agent, where the chip says *asleep* today), *gone quiet*, *away*, *reporting off*, *can't confirm*,
*last activity 2s ago* in place of *nothing done for 2s*, and *update needed* in place of
`update_required`.
Example: a sleeping agent's chip reads *finished* and its line *finished · last activity 42m ago*.
**Recommendation: accept the tables;** any word is a one-line change in `desk/state-words.js`
afterwards.

**D3 — Where the lobby directory stands. Answered 2026-12-28: (A), beside the room** (card#15935,
comment 24053). It reverses card#13519's ruling. The question as it was put:
The ruling then standing was card#13519's: "*keep the directory on the board, in smaller text, and dock it
below the drawing only on a much smaller window*" (`FLOOR.md` § 4.1). Both options are drawn in
`ux-preview/06-lobby-directory.html`.
Example, with five floors and two of them holding someone who waits:
(A) every floor is a full plaque in a column beside the room, nothing scrolls inside anything, and
the board shows *5 floors · 16 agents · 3 need a person*. It reverses the ruling.
(B) the directory stays on the board as short rows — name, chips, and a line naming who waits. About
six quiet floors fit, four to five when floors have someone waiting; past that the board scrolls and
its button reads *3 more floors below · 1 needs you*. A floor's rooms and totals open on a press.
**Recommendation: (A),** because the directory is the one list on the lobby a person reads, and (B)
clips again as the building grows. (B) is the smaller change and honours the ruling. The building line and the health line (PR 7) are
built either way.

**D4 — *Interns* or *helpers*?** The bubble already says *Helper: …* and the panel and the lobby say
*interns*.
Example: *Helpers — 1 open* on the card and *2 helpers* on a plaque, or *Interns — 1 open* and *2
interns* with the bubble changed to *Intern: …*.
**Recommendation: *helpers* everywhere a viewer reads it;** *intern* stays the documents' and the
code's word.

**D5 — Keep the full text list?** The roster keeps it, closed, under the cards.
Example: (a) keep it: one extra disclosure under the roster, a technical line per fact for each
agent when opened; (b) delete it and make the card's Details the only complete text view.
**Recommendation: (a) now.** (b) reverses the ruling on card#11058 and can be taken later on its own.

**D6 — The clock label on the wait.** `FLOOR.md` § 2.4 requires a time claimed by the agent's machine
to be labelled as such.
Example: the roster card reads *needs you since 14:31 · last activity 12m ago*, and the agent card's
head reads *Needs you since 14:31 (agent's clock) · last activity 12m ago*; or both carry the label.
**Recommendation: the label on the card's head only,** with the *clock is off* badge marking an agent
whose clock is wrong by enough to matter.

---

## 17. The design review, finding by finding

The review was run by the dispatching seat on the first draft of this plan. Every finding was checked
against the source before it was written in; where a check was the review's own measurement and was
not repeated, § 15 says so.

| Finding | Where it is answered |
|---|---|
| B1 the line says normal during real faults | § 7.1, § 7.2 (inputs, *none_reporting*, the `applied` gate), § 3.2 (the title's gate), PR 3's cases |
| B2 problem text cut, or a dot on a phone | § 7.2 *where a problem stands*, § 7.3, § 10; the two § 5.3 banners are built; the false sentence is gone |
| B3 polling described falsely | § 3.2's three pictures; § 7.2's `polling` notice |
| B4 two predicates and two title writers | § 3.1, § 14 |
| B5 false glance words; faults missing from the roster card | § 3.4 (five rows), § 4.2 (task from the seat, the fault flags) |
| B6 the agent card drops rows and misstates events | § 6.2 (the button's rule, the warnings, the Details summary), § 6.3 (`activity` kept whole in Details), § 3.4 (the kind words) |
| N1 dormant pull requests | § 12's order |
| N2 D3 omitted the latest ruling | § 9.1 quotes it; § 9.3 draws both options; D3 was asked before PR 8 and answered |
| N3 the server field is unnecessary | § 3.3 |
| N4 rebase | every cite is at `00021d54`; § 6.3 places `task-asof`; § 6.7 freezes the slot set there |
| N5 pan-to-desk needs more files | § 4.4; PR 4, step 4 |
| N6 the peek must survive repaints | § 5.2 |
| N7 the dock claim fails on laptops | § 4.3: the strip dock, the table, the 3-D rule |
| N8 *N problems* at the wrong times | § 7.2's precedence |
| N9 lobby details | § 9.2 (start failure, stamp, discrepancy), § 9.3 (`focusBoard`, the order under 900 px) |
| N10 incomplete test lists | § 5.6, § 6.7, § 9.5, § 12's briefs, each with the command that prints its population |
| N11 the shell cannot name the floor | § 8.2 |
| N12 *count unavailable* | § 11: deleted; the token counts' place is stated |
| N13 three live regions | § 4.5 and § 7.5: one for the count, one for health |
| Hygiene: the admin cards' order | § 11's table follows `ConsoleModules::all()` |

**One point not taken as written.** The review suggested the shell's pull request add the
entertaining half's `[data-person-alert]` element. An element that nothing fills is dormant markup,
which this repository's rules for the card exclude, so the element arrives with the control that
uses it (§ 8.2, § 14). Nothing in the source contradicts the review here; the difference is which
pull request carries one line.

## 18. Amendment — on the 3-D floor no label stands over a waiting desk's pennant

Added 2027-01-01. It amends `FLOOR.md` § 5.1's *the pennant* for the 3-D floor and changes nothing on
the 2-D floor. Nothing in §§ 1–17 decides it: § 5 names the pennant only as another pull request's
work on `floor3d/floor-labels.js` (§ 14's table).

### 18.1 The problem, and its evidence

`FLOOR.md` § 13 row 130 decides that a wait *has to be seen from across the room and from any side
of the 3-D view*. The pictures of 2027-01-01 (`floor3d-treehouse-waiting-pennants-*.png`, eight
poses; the card's comment of that day gives the share of each pennant left uncovered) show it is
not: at the opening view one pennant in six is plainly visible, and two are wholly behind their own
desk's facts plaque. A helper on the desk's couch is half behind the same plaque
(`crop3d-desk-long-lived-helper.png`).

Three things in the code produce it, and each is as written, not a slip:

1. **The pennant was built to lose.** `.floor3d-prop { z-index: 0 !important }`
   (`server/public/css/mezzanine.css`, the rule under *The 3-D floor's drawings among the labels*)
   draws it under every plaque, and `PRIORITY` (`floor3d/floor-labels.js:81`) leaves it out of the
   overlap cull, so a plaque that crosses it is neither moved nor hidden. § 5.1 records both (*it
   stands behind every other label, the overlap cull neither hides it nor counts it*), against row
   130's own reason.
2. **The facts plaque grows across the pennant as the view draws back.** Its anchor is the CENTRE
   of the 2-D plate (`anchor3d()`, `floor/floor-world.js:339`, called at `:648`), and a label is
   one size on the screen at every distance. In the 2-D layout the plate's left edge is x 216 and
   the pennant's point x 198 (`node` over `deskRects()`: `pennant` x 199, `label` x 220 less
   `FACTS_PLATE_PAD`; the pennant's anchor is `Math.min(e.x + e.w / 2, plan.x + plan.w)`,
   `floor-world.js:674`), so 18 scene px part them. At the opening view a scene px is about 0.6 CSS
   px (read off `…-home.png`: a 180 px desk is about 108 px wide), so a two-line plaque about 142
   px wide, centred, reaches about 38 px left of where its 2-D edge stands, and the pennant's 12
   px are inside it.
3. **The facts plaque floats at a seated helper's head.** `anchor3d()` turns the plate's offset
   above the sitter's feet into a height over the desk's foot line, which is the front couch
   seats' own depth, and the plaque's lower half hangs from there over whoever sits on them.

The status and the bubble cross the pennant too, from other poses (the card's figures for w1 to
w3), so no change to the facts plaque alone makes row 130 true.

### 18.2 What a viewer sees

- **A standing pennant is always whole.** From every pose and at every width, no desk's plaque is
  drawn over it, a name shown for the keyboard's focus apart. A plaque that would cross it is hidden,
  as two plaques that would cross each other already are, and comes back when the view moves. The
  marks and thoughts `floor3d/body-paint.js` draws over a body — a state's mark, a chat's speech mark,
  the thought of an agent walking past — are outside the cull and can pass in front of one.
- **At the opening view the facts are still on the desk.** The facts plaque starts at the edge of
  its own column, beside the pennant, and extends away from the desk over its own couch, from in
  front and from behind. The pennant stands just inside the desk's end instead of astride it.
- From the side, where the column is seen end on, the plaque and the pennant meet and the plaque is
  the one hidden.

### 18.3 The change

| # | Where | Change |
|---|---|---|
| R1 | `floor3d/label-cull.js` `cullOverlaps()` | a label may be handed in as `held`: it is always kept, and it culls what meets it. The walk and the order are unchanged |
| R1 | `floor3d/floor-labels.js` `placeOf()`, `PRIORITY`, `cull()` | a prop whose `member` is `asking` takes the place `pennant`, first in `PRIORITY`, handed to the cull as `held`. The padlock and the in-tray stay outside the cull |
| R2 | `floor/floor-world.js`, the `facts` label and the `asking` anchor | each anchor carries `away`, the side of its point the label extends to along the floor's `x`: `+1` for the facts, whose point becomes the plate's left edge (`plate.x`) at the height it has today; `-1` for the pennant, whose point is unchanged |
| R2 | `floor3d/floor-labels.js` `place(right)` | for an anchor with `away`, the label's horizontal pin is the edge that puts it on that side as this camera sees it: `right.x * away >= 0` pins its left edge, else its right. One line, beside the `anchorPoint()` call; every other label's pin is untouched |

R1 is the guarantee and R2 is what keeps R1 from costing the opening view its facts. R2 follows
`PIN`'s own rule (`floor-world.js:313`: *a label's size is screen px, which no gap in the world would
hold*): the two labels extend to opposite sides of two points 18 scene px apart, so from in front
and from behind they cannot meet at any zoom, a phone's included. The stylesheet's `z-index: 0`
stays: no desk label is drawn over the pennant once what meets it is hidden (the marks and thoughts over a body are outside the cull and can pass in front of one, § 18.2), and a culled name shown for
the keyboard's focus may still stand over one, which is the focus rule's and is kept.

On top of PR 883 (`light()` takes `desk.art_fade`): no line of R1 or R2 is one it changes.

**Rejected.** *(A) The pennant drawn over every plaque* (`z-index` above the labels): one rule, but
it covers a 12 px strip of words wherever it crosses, and at the opening view that strip is the
context figure on the facts plaque. *(B) R1 alone*: true to row 130, but at the opening view it
hides the facts on every desk whose plaque crosses its pennant today, five of the six pictured.
*(C) R2 alone*: the status, the bubble and a neighbour's plaques still cross the pennant from other
poses. *(D) A taller pennant over the monitor*: row 130's own rejected (C).

### 18.4 The population, and what this does not cover

Every kind of desk label that can stand over a pennant is every place in `PRIORITY`
(`grep -n "const PRIORITY" server/public/js/floor3d/floor-labels.js`); R1 covers them all by being
first, so a kind added later is covered without an edit. The labels that stay outside the cull are
the ones `placeOf()` gives no place: the padlock, the in-tray and the burst. They are drawings at
`z-index: 0` like the pennant, and document order decides between them; a desk both waiting and
stuck on its account draws its padlock at the desk's front, below the pennant's height. The marks
and thoughts `floor3d/body-paint.js` draws over a body — the state's mark, the chat's speech mark and a
walking agent's thought — are no desk's labels: they are outside the cull and can pass in front of a
pennant. Not defended: the furniture and the walls, which are the canvas
and always under every label.

**The helper is not fixed by this section.** R2 leaves the plaque over the couch. Whether a label
may cover a helper is § 18.7's question.

### 18.5 What could falsify it, and what is not verified

The figures in § 18.1 are read off the layout and one picture; § 18.9 has what a browser showed.

| Hazard | The check that catches it |
|---|---|
| R2 moves the facts plaque about half its width along the row, into the next desk's name or its sitter's words, and the cull then hides the facts at the opening view, which is what R2 exists to prevent | § 18.6's second assertion. If it fails on the pictured floor, stop and report: the fallback is (B), with the loss stated |
| Two pennants in one line of sight at a low tilt: both are `held`, both stay, one over the other | accepted: each is still a pennant in the attention colour. `label-cull-probe.mjs`'s *no two kept boxes intersect* is restated as *no two kept boxes intersect unless both are held* |
| At the side view the plaque jumps its own width as its pin changes | seen on the turned pictures; the column is end on there and R1 hides the plaque where it meets the pennant |
| A name culled by a pennant is a link nobody can press | the name shows on focus, and the list view and the roster carry every desk; § 18.6 counts the names culled by a pennant at the opening view and the figure goes in the pull request |

### 18.6 Proof

- **`tests/Feature/Floor/label-cull-probe.mjs`** (`TheThreeDFloorsLabelsCullInReadingOrderTest`): a
  `held` box last in reading order, meeting a kept word. Today the word is kept; after R1 it is
  culled and the held one kept. Plant: drop `held` in `cullOverlaps()`.
- **`tests/Feature/Floor/burst-paint-probe.mjs`** (`ATurnThatFinishesBurstsOnceTest`): a pennant at
  every desk of a stand-in page where every label's box is the same one. `floor-labels.js`'s cull
  keeps every pennant and no words. Plants: `pennant` taken out of `PRIORITY`; `held` never handed on.
- **`tools/design/floor3d.browser.mjs`, the `labels` row**, on a run with waiting desks (no row of
  the file has one today: `grep -n blocked tools/design/floor3d.browser.mjs` prints nothing, so the
  row's run gains seats with `render_state: 'blocked'`, as `strap`'s run sets `stalled`). At the
  opening view, at each turn limit, at each tilt limit, three notches in (`closeUp()`), from
  behind (azimuth π, which the row already reaches) and at 390 × 844 (the `resize` row's size):
  1. for every `[data-prop="pennant"]`, no drawn, un-culled word label's box meets its box, the
     predicate `ACTS_READ` already uses for an act's prop. **Fails on today's code at the opening
     view.**
  2. at the opening view on the desktop stage, every waiting desk's facts label that is un-culled
     on today's code is un-culled after the change. Plant: `away` taken off the facts anchor.
- **Pictures retaken**: the eight `floor3d-treehouse-waiting-pennants-*` poses, one at 390 px wide,
  and `crop3d-desk-long-lived-helper.png`, by the run that took them.

### 18.7 The owner's decision this leaves open

**May a label cover a helper on its couch?** The operator's ruling of 2026-11-19 moved the status
and the bubble off the SITTER; no row speaks for a helper, and `FLOOR.md` § 13 row 148 gives a helper
no sign of its own.

- **A. Leave it.** The facts plaque stays over the couch. Example: at the opening view a helper's
  head is under *working · last activity 2m ago*; it is whole from three notches in. The bubble and
  the roster still name the helper.
- **B. The plaque stands above a seated helper's head** (its lower edge on the front row's head
  height, on desks with a helper). Example: the helper is whole from in front; the plaque rises
  about 11 px at the opening view into the status line's place, so on those desks the cull is
  likely to hide the facts there instead. A back-row helper is still covered.
- **C. The facts yield to a helper's body**, as they now do to the pennant. Example: a desk with a
  helper shows no facts plaque until the view is close enough to part them. It needs each helper's
  box on the screen, which nothing computes today.

**Recommended: A for this card, and B only after a picture shows the facts survive it at the opening
view.** B and C each trade the desk's facts for the helper in the view most people see.

### 18.8 Documents the build carries

- `FLOOR.md` § 5.1 *the pennant*, the 3-D sentence: *it stands behind every other label, the overlap
  cull neither hides it nor counts it* becomes what § 18.2 says; § 13 row 130 gains a dated note
  citing this section (no row renumbered); row 133's rejected (C), *the facts plaque covers it in
  the entry view*, gains a note that it held until this change; Appendix B row 83 names
  `label-cull.js` and the two checks of § 18.6.
- `plan-15935-delight.md` § 4.6, *On the 3-D floor the pennant is a label anchored at the desk's
  corner*: add that every label gives way to it.
- The header comments of `floor3d/floor-labels.js` (*A PROP IS A DRAWING*, *LABELS THAT WOULD
  OVERLAP*), `label-cull.js`, `PIN`'s comment, and the stylesheet's comment over `.floor3d-prop`.
- `tools/design/README.md` where it lists the `labels` row; `docs/changelog.d/15935.md`, its one
  line extended.

### 18.9 As built

Built 2027-01-01 as R1 and R2 say, § 18.7's option A. Read in a browser over a floor with a waiting agent at five of
its six desks (`waitingFloor()` in `tools/design/floor3d.browser.mjs`):

| Opening view | Facts cards shown, of the five waiting desks: before, after | Names hidden by a pennant: after |
|---|---|---|
| 1,280 × 800 | 1, 5 | 2 |
| 1,440 × 900 | 5, 5 | 0 |
| 1,600 × 1,100 (the size of § 18.1's pictures) | 5, 5 | 0 |
| 1,920 × 1,080 | 5, 5 | 0 |
| 390 × 844 | 0, 1 | 5 |

The `labels` row reads the 1,600 × 1,100 and the 390 × 844 views, because every waiting desk's facts are shown at the
first before the change. On a phone every waiting desk's name gives way to its pennant until the view is closer. At 1,280 × 800 two desks' names
do, and those two desks' status lines with them. The list view and the roster carry the names.
