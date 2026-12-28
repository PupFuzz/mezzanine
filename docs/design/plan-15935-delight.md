# card#15935 — the entertaining half: characters that act out what the agent is doing

**Status: a design, not yet approved. Nothing here is built.** It is the entertaining half of card#15935's
UI/UX improvement; the practical half (roster, bubble text, agent panel, health line, page shell, lobby
directory layout, phone layout, admin) is a second designer's and is not designed here. Where the two halves
meet is named in [§ 13](#13-the-build-in-small-pull-requests).

The product owner's goal, verbatim: *"make mezzanine entertaining but still practical as a agent status
reporting dashboard"*. This plan reads that as one rule: **every piece of fun carries a fact the wire already
delivers, or it hides none.** A viewer standing back from the floor should learn what an agent is doing from
what its character does.

Mockup, static and self-contained: [`ux-preview/delight-acts.html`](ux-preview/delight-acts.html).

Animation ids `A27` to `A29` below are **proposed**. They enter `FLOOR.md § 6.2` only in the pull request that
builds each one; until then no site in `FLOOR.md` may name them (`tools/design/verify-floor.py` G1 reds on an
id named there without a row).

---

## 1. The problem, in the product's terms

Read from the four survey pictures taken on the sandbox (`floor.png`, `3d.png`, `seat.png`,
`lobby-full.png`, 2026-12-28), and from the code:

1. **A working desk looks the same whatever the agent is doing.** On the 2-D floor a `working` character
   draws the walk's three frames in one of two faces — *working* or *thinking* — and nothing else
   (`resources/characters/index.js:125-133`, `resources/characters/creatures.js:1953-1971`). Reading a file,
   editing one, searching, running a command and waiting on five helpers are one picture. The only place the
   difference shows is text: the thought bubble's words and the monitor's 7 px line
   (`server/public/js/desk/task-bubble.js:112-129`, `server/public/js/floor/desk-layout.js:80`).
2. **The one state a person must act on is a small mark.** `blocked` draws a raised paw and a `!` over the
   head (`FLOOR.md § 6.2` A7, line 3647). In the survey's whole-floor view a character is about 40 CSS px
   wide; the mark is a few px. On the 3-D floor the pose raises one arm (`creatures-3d.js`'s `raised-hand`),
   which the body can hide depending on the side the camera is on — reasoned from the pose, not observed.
3. **The lobby is still.** It draws a room, a directory and two text boards (`lobby-full.png`); nothing in it
   moves but the sky in the window (`FLOOR.md § 6.2` A17, line 3657), and nothing on it says what the
   building did today.
4. **There is no way to leave the floor on a screen across the room,** and no signal outside the tab when an
   agent starts waiting for a person. `grep -rn 'localStorage\|Notification\|AudioContext' server/public/js
   --include=*.js | grep -v vendor` prints nothing.

What is **not** the problem: the floor already has a great deal of life (the inventory below). This plan adds
meaning to the working pose first, because that is where the floor is least informative, and adds new
decoration last.

---

## 2. What exists today

Every line number is of this tree at `afb71cb4`; re-read the file before relying on one.

### 2.1 From state to pose

| `render_state` | Pose | Held row | Source |
|---|---|---|---|
| `working`, a call open | `at-keyboard`, face *working* | A3 `work` | `server/public/js/desk/desk-poses.js:19`, `desk/desk-render.js:107-115` |
| `working`, `open_calls == 0`, `open_turn` | `leaning-back`, face *thinking* | A4 `think` | `desk/desk-render.js:91`, `:376-378`, `:399` |
| `idle` | `asleep`, slumped on the desk, three z's lit in turn | A6 | `desk-poses.js:20`, `resources/characters/index.js:104-107` |
| `blocked` | `raised-hand`, face *attention*, a `!` marker with the z's pulse | A7 | `desk-poses.js:21`, `creatures.js:1958`, `:1973-1984` |
| `stalled` | `head-in-hands`, static | A8 | `desk-poses.js:22` |
| `unknown` | `present`, a `?` marker | A9 | `desk-poses.js:23` |
| `catching_up` | `present`, desaturated, a replay marker on the monitor | A15 | `desk-poses.js:24` |
| `stale`, `offline` | the empty chair | none | `desk-poses.js:25-26` |
| `disabled` | `present`, monitor off | none | `desk-poses.js:27` |

The selection is one function, `deskModel()` (`desk/desk-render.js:355`). Whether a held loop may move is
`permitted` (`:403`): no `fold_lag` badge, no `config_invalid`, no unrecognised value, the floor not stilled.

Re-print the table: `node -e "import('./server/public/js/desk/desk-poses.js').then(m=>console.log(m.DESK))"`.

### 2.2 The animations — a closed set

`FLOOR.md § 6.2` (lines 3639-3666) is the closed table of every claim-bearing animation; its mirror in code is
`server/public/js/wire/animation-set.js:54-83`, with what starts each row at `:114-141`. Re-print ids and
classes:

```
node -e "import('./server/public/js/wire/animation-set.js').then(m=>console.log(Object.entries(m.ANIMATION_SET).map(([k,v])=>k+':'+v.class).join(' ')))"
```

What matters to this plan, by row:

- **A1, A2, A16** — walks: arrive from the elevator, depart by it, move desks. **A10** — interns ride the
  elevator too. Walking is routed and glided (`server/public/js/floor/route.js`, `walks.js`, `in-flight.js`).
- **A3, A4** — the working loop and the thinking loop, 4 frames a second, with a blink and a wiggle.
- **A5** — the monitor's tool glyph changes; **A12** — the context bar moves to a new sample. On the 2-D
  floor both are drawn at their end state with no transition (`FLOOR.md` lines 3668-3670).
- **A6, A7, A9** — the sleeper's z's and the `!` and `?` markers, one shared pulse of brightness.
- **A17** — the wall clock, the sky in the windows and the sunlight step on each feed heartbeat.
- **A19, A20, A22** — a coordination post is a bird carrying an envelope, a ring, or a bird through the
  birdhouse to another floor.
- **A23, A24** — interns type on laptops with a sway; a laptop fades in or out.
- **A25** — the snack break: every one to two hours a character walks to the snack corner and has a coffee
  or a donut (`floor/snack-act.js`, `FLOOR.md § 6.6`). **A26** — the restroom break, every one to five hours
  (`FLOOR.md § 6.7`). Both are held by `idle` **or** `working` (`animation-set.js:178`).
- Decorative, with no row: lamp and rack-LED glow, fish swimming inside the 3-D aquarium
  (`FLOOR.md § 6.3`, lines 4820-4856).

The elevator, the lobby room, the directory, the couches for interns, plants, a water cooler piece
(`FLOOR.md` line 8861), day and night, and thought bubbles all exist.

### 2.3 How art is produced

- **Characters are drawn by code.** `resources/characters/creatures.js` holds the species
  (`SPECIES_KEYS`, line 1810) and draws each frame as a standalone SVG document (`frameDocument()`, `:2338`).
  `resources/characters/index.js` is the only entry point the floor imports. Count the species, the 3-D poses
  and the expressions:
  `node -e "import('./resources/characters/index.js').then(C=>console.log(C.SPECIES_KEYS.length, Object.keys(C.POSES).length, Object.keys(C.EXPRESSIONS).length))"`.
- **A 2-D pose is a face, not a body.** An *expression* changes where the eyes look, the lids, the brows and
  the mouth (`creatures.js:1953-1960`). Two poses also draw paws — one raised, or both at the cheeks — and
  only *"where the species has arms"* (`creatures.js:1972-1974`). Two expressions draw a marker over the
  head. There is no 2-D typing, reading or reaching pose: the body's motion in every held loop is the walk's
  three frames in place.
- **A 3-D pose is bone rotations shared by every species** (`resources/characters/creatures-3d.js:38-67`),
  stepped, never blended, one pose a loop frame (`:77-83`). The 3-D floor already has `type-a` / `type-b`,
  `lean-back` and the snack act's six poses.
- **Props exist in three places, each a precedent.** An intern's laptop is drawn in the character frame, one
  geometry for every species (`creatures.js:2428-2430`). The snack cup and donut are drawn by the 2-D painter
  over a standing walker (`server/public/js/floor/painter.js:1126-1177`) and are a hidden material group on
  the 3-D creature (`server/public/js/floor3d/creature-paint.js:12-14`, `:405`). Some characters carry a mug
  or a book as part of who they are (`creatures.js:2364`, `:2382`) — an identity trait, not a state.
- **On the 3-D floor the marks over a body are HTML labels**, not meshes: the z's and the markers
  (`server/public/js/floor3d/body-paint.js:15-16`), positioned by `CSS2DRenderer` with the name, status and
  bubble (`floor3d/floor-labels.js`).
- **Self-tests.** `node tools/characters/selftest.mjs` holds the generator: three distinct walk phases per
  species (section 7), what a pose draws (7b, line 456), the markers' size, pulse, glow and clearance (7c,
  line 553), and that no species' ink leaves its frame in any document (8b, line 648). Browser legs run in CI
  (`.github/workflows/design-doc-verifiers.yml`): species told apart in 2-D and 3-D, the z's clear of heads.
- **Provenance.** Every file under `resources/` owes a row in `docs/ATTRIBUTION.md` with its SHA-256;
  `bin/asset-provenance.py` fails the build for a missing or stale row, and the licence list is closed at
  `CC0-1.0`, `ISC`, `MIT` (`docs/ATTRIBUTION.md`, *The rules a row lives under*). Drawing code under
  `server/public/js/` is application code and owes no row. A new asset file means one new row; editing a
  listed file means refreshing its hash by hand.

### 2.4 What an added pose or prop costs

| Addition | What it touches | Cost |
|---|---|---|
| A new **expression** (2-D face) | one entry in `EXPRESSIONS`, one arm of `expressionOf()`; selftest 7b's face count; the painter's frame cache key (`painter.js:396`) | small. Every species has a face, so it works for all of them. Per seat it adds three cached frame documents the first time it is drawn |
| A new **2-D body pose with limbs** | a drawing per species for bodies with and without arms, the crest and face-top tables (`creatures.js:2582`, `:2688`), selftest 8b over every species and variant, the sleeper-z browser leg | large, and it cannot be uniform: some species have no arms to hold anything |
| A **prop in the character frame** (the laptop's class) | one standard geometry, plus selftest legs that it covers no eye and stays in the frame for every species | medium; and it collides with the mug or book some characters already hold |
| A **prop drawn by the painter on the desk** (the snack cup's class) | one rect in `deskRects()` (`floor/desk-layout.js:439`), one painter case, AT-D3-20's no-overlap check | small. No species work, no character self-test moves |
| A new **3-D pose** | one line in `POSES`, one clip in `CLIPS`, one entry in `clip-clock.js`'s `HELD_FORMS` (`:36-44`) | small; the bones are shared |
| A **3-D prop mesh** on the creature | a material group, one more draw call while shown; `tools/characters/sheet3d.browser.mjs --calls` budget | medium |
| A **3-D prop as a label** (the z's class) | one label kind in `floor/floor-world.js`, one element in `floor3d/floor-labels.js` | small; no draw call |
| A new **claim-bearing animation row** | the `FLOOR.md § 6.2` row, `animation-set.js` (two tables), the animation-log tests, an acceptance test with a red, `verify-floor.py` G1 and G5 | medium, fixed per row whatever it draws |

This table is why [§ 3](#3-the-shape-and-what-was-rejected) chooses desk props and faces over new body poses.

### 2.5 The rules that already bind any new motion

`FLOOR.md § 6` is the honesty principle, and it is not this plan's to loosen:

- A motion that makes a claim needs a `§ 6.2` row and a delivered field or message behind it (§ 6.1, § 6.3's
  three tests, lines 4664-4687). Motion **on the character** is always claim-bearing (the vocabulary test).
- A held loop says which state, never how much; every such loop steps at 4 frames a second (§ 6.1 rule 2).
- No motion whose rate, amplitude or direction encodes a quantity (line 4804).
- No animation on a snapshot, a resync or a reconnect (§ 6.5).
- No animation for a state the client inferred — *"no finished animation on `open_calls` reaching 0"*
  (line 4809).
- No tween between two states: a desk changes pose on the frame the delta is applied (line 4813).
- Decoration must be slow (a cycle of at least 2 s), opacity or scale only, never a change of position
  unless contained inside a piece's own body, and outside the animation vocabulary. *"This is the bound that
  keeps passing NPCs, moving clouds and swaying plants refused"* (lines 4830-4856).
- Reduced motion is a first-class rendering: each row has a still form carrying the same fact, and
  `prefers-reduced-motion` is read once per page (§ 6.4, line 4934).

### 2.6 Rulings this plan must not re-open

| Ruling | Where recorded | What it means here |
|---|---|---|
| *"a little extra motion once in awhile is a nice touch … as long as it is not distracting"* | `FLOOR.md § 6.3`, lines 4652-4656 (card#7953) | decoration is allowed inside the bounds above |
| Passing NPCs, drifting clouds, swaying plants stay refused | `FLOOR.md` lines 4838-4848 | the lobby's figures in [§ 6](#6-slice-11--a-lobby-with-life) are real seats arriving and leaving, never invented passers-by |
| Motion contained in a piece's own body is admitted (the aquarium's fish) | `FLOOR.md` line 4843 (card#13756) | the pet in [§ 5](#5-slice-10--idle-life) stays in its bed |
| The snack break is for idle **and** working characters, every one to two hours; the restroom every one to five | `FLOOR.md § 6.2` A25, A26; `§ 6.6`, `§ 6.7` | no slice changes either cadence, and no new break is given a cadence without the owner's ruling |
| The thought bubble does not move, and no step is expired on a timer | `FLOOR.md § 13` row 122, line 13065; `task-bubble.js:21-28` | the act's minimum display time below delays a drawing, never the bubble's text, and ends no fact |
| Visual direction: high-resolution, whimsical, modern, warm; not pixel art | `docs/PLAN.md` line 57; `FLOOR.md § 10.4`, line 7487 | props are vector, in the scene's palette |
| Characters are original creatures drawn by code; the licence list is closed | `FLOOR.md § 10.2`; `docs/ATTRIBUTION.md` | every prop here is hand-authored SVG in this repository, first-party |
| D-06: the telemetry payload is minimised | `docs/PLAN.md` line 33 | no slice before [§ 6.4](#64-a-later-slice-the-last-24-hours) reads anything the wire does not already carry, and none asks the reporter for more |
| `blocked` has no timeout; `step.asked` is *"not a person is being asked now"* | `FLEET-STATE.md § 4.4`, `§ 4.11` | every waiting signal here keys on `render_state == "blocked"`, never on `step.asked` |
| No roll-up table and no trend history | `FLEET-STATE.md § 1.2`, line 119 | the 24-hour headlines read existing tables and store nothing |
| The intern couches' turn | `plan-13033-stage2-3d-floor.md § 15.7` records a ruling for option B with questions still open; this tree records no decline | either way, no slice here moves a couch or an intern's seat |

---

## 3. The shape, and what was rejected

**Chosen: the working character keeps its body and gains a prop on its desk and a gaze.** One pure function
chooses an **act** from members already on the seat object. On the 2-D floor the act is drawn as a small
two-frame prop standing on the desk in front of the sitter, plus one of three faces. On the 3-D floor it is a
bone pose (cheap, shared by every species) plus the same prop as a label. The act is a form of the row that
already holds the desk (A3), so the animation log, the episode rules and every state's meaning are unchanged.

**Rejected — a new 2-D body pose per act** (paws on a keyboard, holding a book, a magnifier at the eye). It is
what the request literally pictures. It costs a drawing per species for each act, cannot be uniform because
some species have no arms (`creatures.js:1974`), collides with the mug or book some characters already hold,
and multiplies the frame documents the painter caches per seat. [§ 2.4](#24-what-an-added-pose-or-prop-costs)
has the comparison. It stays available later for one or two acts if the owner wants it
([decision 3](#14-decisions-only-the-product-owner-can-make)).

**Rejected — an icon badge beside the name plate.** Cheapest of all, but it is a second text chip: it adds a
symbol to read and leaves the character doing nothing. The goal is that the character acts.

**Rejected — reading `action.tool_name`.** `action` is the newest open call and may be a helper's; the
character at the desk is the main agent. The bubble already reads `step` for exactly this reason
(`task-bubble.js:30-32`), and an act that disagreed with the bubble over the same desk would be two answers to
one question.

**Rejected — telling test runs from other commands.** The wire says `Bash`, not what the command is.
Matching words in `step.purpose` or the descriptor would be a guess drawn as a fact. A flask for tests needs
the reporter to classify the command, which is new telemetry and a later slice with a measured cost
([decision 4](#14-decisions-only-the-product-owner-can-make)).

---

## 4. Slice 9 — characters act out what the agent is doing

### 4.1 The act table

The act is chosen only where the desk already holds A3 or A4. Every other state keeps today's render and
outranks every act. In priority order, first match wins:

| # | Wire facts (seat object, `FLEET-STATE.md § 8.2.1`) | Row | Act | What the viewer sees | Still form |
|---|---|---|---|---|---|
| 1 | `render_state` is `stale` or `offline` | — | — | the empty chair (today) | the same |
| 2 | `render_state == "blocked"` | A7 | `ask` | raised paw, `!`, and the **pennant** raised on the desk ([§ 4.6](#46-the-waiting-signal)) | paw, `!` and pennant, still |
| 3 | `render_state` is `stalled`, `unknown` or `catching_up` | A8, A9, A15 | — | today's render | today's |
| 4 | `render_state == "idle"` | A6 | — | asleep, z's (today) | today's |
| 5 | `working`, `open_calls == 0`, `open_turn == true` | A4 | `think` | leaning back, eyes up, nothing on the desk (today) | the same, still |
| 6 | `working`, `step.open == true`, `step.tool_name` is `Edit` or `Write` | A3 | `write` | a sheet and a pencil that moves; eyes on the monitor | the sheet and pencil |
| 7 | … `step.tool_name` is `Read` | A3 | `read` | an open book whose page turns; eyes down | the open book |
| 8 | … `Grep` or `Glob` | A3 | `search` | a magnifier that moves across a page; eyes down | the magnifier on the page |
| 9 | … `WebFetch` or `WebSearch` | A3 | `browse` | a small globe that turns; eyes down | the globe |
| 10 | … `Bash` | A3 | `run` | a small terminal card with a cog that turns; eyes on the monitor | the card and cog |
| 11 | … `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList` | A3 | `plan` | a clipboard gaining a tick; eyes down | the clipboard |
| 12 | … any other tool, `AskUserQuestion` and every `mcp__*` one included | A3 | `tool` | a toolbox with a wrench that tips; eyes on the monitor | the toolbox |
| 13 | `working`, no open step of its own, `subagents_open >= 1` | A3 | `delegate` | a folder sliding toward the couch; eyes on its helpers | the folder; eyes on the helpers |
| 14 | `working`, anything else | A3 | `work` | today's working face, nothing on the desk | the same |

Notes that make the table one answer rather than several:

- **The tool groups are the bubble's.** Rows 6 to 12 use the tool names of `FLOOR.md § 5.1`'s phrase table
  (lines 2990-2996), shipped as `STEP_PHRASES` (`task-bubble.js:112-126`). The act table is keyed by the same
  names and a test holds the two key sets equal, so a tool added to one cannot be forgotten in the other.
  Re-print the population: `node -e "import('./server/public/js/desk/task-bubble.js').then(m=>console.log(Object.keys(m.STEP_PHRASES).join(' ')))"`.
- **`step.open` is the test, not `step` alone.** `step` is kept after its command finishes
  (`FLEET-STATE.md § 4.11`); a finished step is what the agent did last. With a call still open and no open
  step, the open call is a helper's or a background task's, which is row 13 or row 14.
- **Row 5 outranks rows 6 to 14** because that is A3's existing exclusion of A4 (`FLOOR.md` line 3643). With
  `open_calls == 0` no step can be open, so the order only matters for a malformed object.
- **`blocked` outranks everything a working seat could show**, including a command that was approved and is
  running: the server keeps the seat `blocked` until the request resolves (`FLEET-STATE.md § 4.11`, *`step.asked`
  is not …*). The floor follows the server and does not second-guess it.
- **An act never changes whether motion is drawn.** `permitted` (`desk-render.js:403`) decides that, as
  today. A lagging, mis-configured or stilled desk shows the act's still form.
- **The act is not logged as a row.** It is A3's drawing, as the food thought is A25's
  (`FLOOR.md` line 3665). A change of act neither ends nor starts a held episode. What a test reads instead is
  the scene: each desk carries the act it draws ([§ 4.9](#49-tests-documents-and-proof)).

### 4.2 Minimum display time — the act dwell

Tool calls can change four times a second (the stream tick, `FLOOR.md § 12`). Without a bound, a prop would
flicker. The bound:

- **An act, once drawn, is kept for 8 loop frames (2 s) before another act replaces it.** This covers every
  swap among rows 5 to 14, `think` included, so a gap of half a second between two commands does not flash a
  lean-back.
- **Only the newest waiting act is kept.** If three acts arrive inside one dwell, the first is shown for its
  2 s and the third is shown next; the second is never drawn. There is no queue, so the desk is never more
  than one dwell behind.
- **A change of row outside A3 and A4 is never delayed.** `blocked`, `idle`, `stalled`, `unknown`, an empty
  chair: drawn on the frame the delta is applied, as today.
- **The bubble, the monitor, the label and the panel are never delayed.** They show the held object. For up
  to 2 s the prop can be one act behind the words.
- **A page that has just loaded draws the held object's act at once.** The dwell only ever delays a swap this
  page watched happen. Two tabs can therefore differ for up to 2 s.
- **It is a count of frames from the render that applied the delta, ended by a paint-only refresh** — the
  mechanism that already ends a walk (`floor/floor-screen.js:852`, `:885`), and the same class of bound as
  `FLOOR.md § 6.3`'s *"an edge row's own bounded frames"* (lines 4777-4783). On a feed that dies, the waiting
  act is drawn within its frames and then nothing changes. The dwell is the same under reduced motion: it is
  a bound, not a motion figure.

**One thing the dwell must not break, and the builder checks first.** `think` is its own row (A4) with its
own logged episode, and the dwell can keep A3's prop on a desk for up to 2 s after the log has opened A4.
The log is still written at the apply, exactly as a walk's is. But `TheSceneDrawsOnlyWhatTheSetLoggedTest`
holds the scene to the log, and whether it reads the drawn pose was not checked for this plan. If it reds,
do not loosen it: narrow the dwell to swaps among A3's own acts, let `think` begin at once, and accept that
a half-second gap between two commands flashes a lean-back.

This is a real, stated cost against the document's rule that a desk changes on the frame its delta is
applied: the *pose's state* still does, the *prop* may lag by one dwell. It needs the amendment in
[§ 4.9](#49-tests-documents-and-proof) and the owner's nod ([decision 2](#14-decisions-only-the-product-owner-can-make)).

Rejected alternatives: no dwell and fewer acts (three families — looking, changing, running — flicker less
but say less, and still flicker); a longer dwell (5 s reads as lag against the bubble); a fade between props
(a tween between two states, which `§ 6.3` refuses).

### 4.3 The art

All first-party, hand-authored SVG, in the scene's own colours, drawn in a 28 × 28 unit box so that one rect
places every prop. Each prop is **two drawings**; the first is the still form.

| Prop | Frame A (also the still) | Frame B |
|---|---|---|
| `write` | a sheet with two lines, a pencil over it | a third line, the pencil moved right |
| `read` | an open book | a page mid-turn |
| `search` | a page, a magnifier at its top left, one line marked | the magnifier lower right, another line marked |
| `browse` | a globe on a stand, a narrow meridian | a wide meridian, the land shifted |
| `run` | a terminal card with a prompt and a cursor, a cog | the cog an eighth of a turn on, no cursor |
| `plan` | a clipboard, one tick | two ticks |
| `tool` | a toolbox, a wrench lying | the wrench tipped |
| `delegate` | a folder | the folder a few units toward the couch, a short dash behind it |
| pennant ([§ 4.6](#46-the-waiting-signal)) | a pole and a pennant | the pennant's other wave |
| in-tray ([§ 4.8](#48-context-filling--the-in-tray)) | four static levels | — |

They live in one new asset file, `resources/floor/acts.js`, exporting `ACT_PROPS` — each prop as two SVG
fragments and its box — with one row in `docs/ATTRIBUTION.md` (`origin: first-party`, `MIT`, this
repository's URL, the file's SHA-256). The mockup's drawings are the starting point for the builder, not the
finished art; the visual direction in [§ 2.6](#26-rulings-this-plan-must-not-re-open) binds the finished ones.

Two new **faces** in `resources/characters/creatures.js`'s `EXPRESSIONS`, no new body:

- `reading` — eyes down, lids a little lower, a small mouth; for `read`, `search`, `browse`, `plan`.
- `watching` — eyes toward the side table; for `delegate`.

`write`, `run`, `tool` and `work` keep today's `working` face; `think` keeps `thinking`.

### 4.4 The 2-D floor

- `deskRects()` (`floor/desk-layout.js:439`) gains one rect, `act-prop`: 30 × 30 px, centred on the sitter's
  centre line (`desk.x + desk.w / 3`, line 453), standing on the desk's slab. It sits between the lamp's third
  (`desk-props`, line 483) and the monitor's frame. **Not measured:** that no theme's desk art already puts
  ink there; the builder checks both shipped themes and AT-D3-20 (`SeatFurnitureNeverOverlapsTest`) before
  fixing the numbers.
- The scene emits one element of kind `act-prop` per desk that draws an act with a prop; the painter draws it
  as two `<image>` elements made once per prop per page, and steps them on **the one 250 ms interval it
  already runs** for held loops (`floor/painter.js:1611`) — the same list, no new timer. A desk whose held
  render has `motion: false` gets frame A only.
- The character's face comes from `poseFrames()` with the act's expression; the painter's cache key
  (`painter.js:396`) gains the expression.
- Under a `fold_lag` fade or a dimmed desk the prop takes the desk's own treatment, as the character does.

### 4.5 The 3-D floor

- New entries in `POSES` and two-pose clips in `CLIPS` (`resources/characters/creatures-3d.js:38`, `:77`):
  `read` (both arms forward and up, head down), `search` (one arm to the eye, head down), `browse` and `plan`
  (one arm forward, head down), `delegate` (head turned to the couch, one arm out); `write`, `run`, `tool`
  keep the `work` clip. Each second pose differs by a few degrees on one bone, so the clip steps like typing
  does.
- `floor3d/clip-clock.js`'s `HELD_FORMS` (`:36`) maps A3 to the `work` clip; it reads the desk's act for the
  clip instead. Stepping, the per-seat offset and *"clip time is set, never accumulated"*
  (`TheThreeDFloorsClockIsSetNotAccumulatedTest`) are unchanged.
- The prop is a **label** beside the body, the z's class (`floor3d/body-paint.js:15-16`): one element per
  desk holding the prop's SVG, its two frames swapped by `data-frame` on the clock's step. It draws no
  canvas call. In the label cull (`floor3d/label-cull.js`) it has the lowest priority, so a name or a status
  is never hidden for it.

### 4.6 The waiting signal

`blocked` is the most practical thing on the floor, so it gets a shape that reads from across a room:

- **A pennant on the desk's right corner**, a pole as tall as the monitor and a triangular pennant in the
  attention colour (`--state-blocked`), drawn while `render_state == "blocked"` and at no other time. It is
  part of A7's drawing: it waves between its two frames on A7's existing 4-frame-a-second loop, and under
  reduced motion it stands raised and still. Shape, not colour alone, carries it.
- On the 3-D floor the pennant is a label anchored at the desk's corner at monitor height, so it shows from
  every side of the orbit, where the raised paw does not.
- **One predicate for every surface:** `needsPerson(seat)` is `seat.render_state === 'blocked'`. The pennant,
  the lobby's first headline ([§ 6.1](#61-the-notice-board)), the wall screen's stay rule
  ([§ 7](#7-slice-12--wall-screen-mode)), the chime and the tab title ([§ 8](#8-slice-13--chime-and-browser-notification))
  all call it. The lobby's attention line already keys on the same member (`lobby/lobby-model.js:398-409`).
- The bubble already says what was asked (`Asking: …`, `task-bubble.js:201-203`); this plan does not change
  its text.

A7's `§ 6.2` cells change to name the pennant; `animation-set.js`'s copy of those cells changes with them
(`TheAnimationSetIsTheDocumentsClosedSetTest` holds the two equal).

### 4.7 A turn finishes — the burst (proposed A27)

- **Trigger:** a `seat.delta` this client applied whose `changed[]` contains `render_state`, with the old
  value `working` and the new value `idle`. Never a snapshot, a resync, a fetch or a reconnect (§ 6.5).
- **What it is:** a star and a few pieces of confetti over the desk for 8 loop frames (2 s), stepped, then
  gone. The sleeper is drawn at once, as today: the burst is drawn *over* the desk and is not a pose between
  two states, so the no-tween rule holds. On the 3-D floor it is a label over the desk.
- **Reduced motion:** a still star over the desk for the same 2 s, then gone — A19's form for a transient.
- **What it claims, exactly:** this agent's turn just ended cleanly. It is not *a task was completed*: the
  wire has no such event ([§ 6.4](#64-a-later-slice-the-last-24-hours)). `working → idle` is delivered by the
  server on a clean turn end only (`FLEET-STATE.md § 4.4`), so nothing is inferred; `§ 6.3`'s ban on a
  *finished* animation is on `open_calls` reaching 0, which this does not read.
- **Its absence means:** the seat did not go from working to idle while this page watched.

### 4.8 Context filling — the in-tray

- **A static in-tray on the desk's left**, in four levels from `context.used_pct`: under 50, no sheets; 50 to
  under 80, a few; 80 to under 95, a pile with an amber tab; 95 and over, a teetering pile with a red tab. 80
  is the lobby's existing attention line (`lobby-model.js:88`); 50 and 95 are chosen and go in `§ 12`.
- It is drawn from `contextGauge()`'s answer (`wire/context-gauge.js:33`), the one decision both existing
  gauges already share. **No sample: no tray at all**, never an empty one (AT-D3-14's rule that a null is
  never drawn as a zero).
- It changes only when a `context` delta is applied (A12's edge) and never moves between samples. Being
  static, its reduced form is itself. It encodes a delivered quantity in a static level, as the gauge bar
  does; it is not motion, so `§ 6.3`'s quantity bullet does not reach it.
- No sweat drop on the character: a mark at the head competes with the `!` and the `?`.
- **Not measured:** free space in the desk's left third beside the lamp and the mug or plant in both themes.
  If there is none, the tray stands on the floor at the desk's left foot.

### 4.9 Tests, documents and proof

**Files** (per pull request in [§ 13](#13-the-build-in-small-pull-requests)): new `server/public/js/desk/work-act.js`
(the table and `workAct(seat)`, pure, no imports beyond `task-bubble.js`'s key set); `desk/desk-render.js`
(the model's `act` member); `floor/in-flight.js` or `desk/desk-floor.js` and `floor/floor-screen.js` (the
dwell); `floor/desk-layout.js`, `floor/scene.js`, `floor/painter.js` (the prop); `floor/floor-world.js`,
`floor3d/clip-clock.js`, `floor3d/floor-labels.js`, `floor3d/body-paint.js` (3-D);
`resources/characters/creatures.js`, `creatures-3d.js`, `index.js`; new `resources/floor/acts.js`;
`docs/ATTRIBUTION.md`.

**Existing tests that change:** `tools/characters/selftest.mjs` section 7b (two more faces);
`Tests\Feature\Floor\TheSceneDrawsEveryDeskMemberTest` and `TheListViewRendersEveryDeskMemberTest` (a new
desk member must be drawn or declared not drawn — `desk-layout.js:875`, `:908`);
`TheAnimationSetIsTheDocumentsClosedSetTest` and `AnimationLogClassPopulationMatchesTheDocumentTest` (A7's
cells; A27); `SeatFurnitureNeverOverlapsTest` (the new rects); `EveryStateIsLegibleWithoutMotionTest`
(AT-D3-13: the still forms); `TheDrillDownDrawsTheDesksOwnMotionTest` if the panel's own desk draws the act;
`tools/design/floor3d.browser.mjs`'s `labels` row; `tools/characters/sheet3d.browser.mjs --calls` must stay at
one call a seat.

**New tests, each with a planted red:** `TheDeskActsOutItsStepTest` — every row of [§ 4.1](#41-the-act-table)
from a fixture seat, red when the table reads `action` in place of `step`, red when a finished step still
draws its prop, red when a `blocked` seat draws a work prop; `TheActTableCoversTheBubblesToolsTest` — the two
key sets equal in both directions, red on a tool planted in one; `AnActIsKeptForItsDwellTest` — three acts
inside one dwell draw the first then the third, a `blocked` delta is drawn at once, a snapshot draws the held
act at once, and a dead feed draws the waiting act and then nothing; `ATurnThatFinishesBurstsOnceTest` — A27
on the delta, nothing on a snapshot carrying an idle seat, nothing on `unknown → idle`.

**`FLOOR.md` amendments** (each a diff in the pull request that builds it, never a new sibling document):

- a new `§ 6.8 The work acts` holding [§ 4.1](#41-the-act-table)'s table and [§ 4.2](#42-minimum-display-time--the-act-dwell)'s
  dwell — appended, so no existing ordinal citation moves;
- `§ 6.2`: A3's Animation and Reduced cells name the acts; A7's name the pennant; a new A27 row;
- `§ 6.3`'s tween bullet gains the dwell as its second stated exception beside the inbound walk, with the
  reason above;
- `§ 5.1`: the desk's render map gains the act prop and the in-tray, with their source members;
- `§ 7.1`: the Desk column's `working` and `blocked` cells;
- `§ 10.4`: the two faces in the frame contract; `§ 10.1`: the new asset file;
- `§ 11`: a new acceptance test (AT-D3-39) with its reds; `§ 12`: *Act dwell* (8 frames), *Finish burst*
  (8 frames), *Act prop box* (28 units), *In-tray steps* (50, 80, 95); `§ 13`: one decision row per ruling
  taken from [§ 14](#14-decisions-only-the-product-owner-can-make); Appendix B: one row per pull request.

**How a builder proves it:** the node probes above, red first on each planted defect; then on the sandbox,
with a real seat, a screenshot of each of the eight acts taken while the seat's bubble says the matching
phrase, one of a `blocked` desk at whole-floor zoom in 2-D and from behind in 3-D, and one with
`prefers-reduced-motion` emulated showing the same props still. Synthetic fixtures do not replace that first
real use.

---

## 5. Slice 10 — idle life

**What already covers it.** Coffee is A25. An idle agent is asleep at its desk by ruling (A6). So this slice
is three small additions, in the order they are worth building, and one refusal.

1. **The floor's pet, which also points at whoever needs a person (proposed A29).** A new placeable furniture
   kind, `pet-bed`, beside the kinds card#12844 added (`FLOOR.md` Appendix B row 38): a small dog in a basket.
   - At rest it is decoration inside `§ 6.3`'s bounds: it breathes (scale, a cycle of at least 2 s) and stays
     in its bed, the aquarium's precedent for motion contained in a piece's own body. It stops under reduced
     motion.
   - **While any seat on the floor is `blocked`, it sits up, ears up, facing that desk, with a small `!`** —
     held by the delivered `render_state`, so it is claim-bearing and takes a row. With several waiting it
     faces the earliest `blocked_since`. It never leaves the bed. Reduced form: the sitting-up drawing, still.
     Absence means nobody on this floor is waiting for a person.
   - It is a **dog** because no character species is one
     (`node -e "import('./resources/characters/index.js').then(C=>console.log(C.SPECIES_KEYS.includes('dog')))"`
     prints `false`); a cat would be read as an agent. It is drawn smaller than an intern, with no z's, so it
     cannot be read as a sleeper.
   - A floor whose map places no `pet-bed` has no pet; nothing falls back.
   - Art: the bed and two dog drawings per theme (`resources/floor/themes/`), a 3-D part list
     (`resources/floor/themes/parts-3d.js`), provenance rows; `tools/floor-themes/selftest.mjs` and
     `tools/floor-models/selftest.mjs` gain the piece.
2. **A chat at the snack corner, inside A25.** When two walkers whose held state is `idle` stand at the
   snack tables in the same frames, they face each other and a small speech mark alternates between them. It
   is A25's drawing and adds no trip, no cadence and no row. A `working` walker keeps its food thought and
   does not chat, so a busy agent never looks idle. **Honest limit:** with breaks one to two hours apart this
   will be rare; how rare was not measured. Making it common needs a new cadence, which is the owner's
   ([decision 7](#14-decisions-only-the-product-owner-can-make)).
3. **A stretch on waking — not recommended.** An `idle → working` delta could play a one-second stretch. It
   would delay the working pose on the character itself, which is the tween `§ 6.3` refuses, to say something
   the pose change already says. Listed because the card names stretching; dropped unless the owner wants it.

**The invariant, tested:** nothing in this slice draws on a seat whose `render_state` is not the one it is
held by. The chat reads `idle` on both walkers; the pet's alert reads `blocked`; neither reads an inferred
state. `ACharacterVisitsTheSnackCornerTest` gains the chat's cases, with a red for a `working` walker
chatting.

---

## 6. Slice 11 — a lobby with life

### 6.1 The notice board

A cork board on the lobby's right wall, where the framed picture hangs today, so it does not contend for the
directory's wall (the practical half's). Each note is one fixed sentence completed from members the lobby
already holds for every seat (`lobby/lobby-model.js`); **a note with nothing to say is not pinned**, and the
board never says *all quiet*, for the plaque's own reason (`FLOOR.md § 4.1`'s attention line).

| Note | Reads | Sentence (invented example) | Pinned when |
|---|---|---|---|
| Needs a person | `render_state`, `blocked_since`, `seat_id`, the floor's name | *bramble, on The Attic, has waited since 14:31 (seat clock)* | a seat is `blocked`; the earliest by the seats' own claims, as `attention()` compares them (`lobby-model.js:409`) |
| Busiest desk | `render_state`, `subagents_open` | *juniper has 5 helpers at work — The Greenhouse* | a `working` seat has `subagents_open >= 2`; ties by key order |
| Longest command | `longest_open_call.started_received_at`, `.tool_name` | *moss has had one command running for 41m — The Greenhouse* | a held seat has an open call at least 10 minutes old (`LONG_CALL_MS`, `lobby-model.js:90`); the age is server clock, by `§ 2.4`'s one function |
| Fullest context | `context.used_pct` | *thistle is at 91.2 % context — The Attic* | a seat is at or over 80 (`CONTEXT_ATTENTION_PCT`, `:88`) |
| Since this board opened | this client's own applied deltas | *since 09:12: 7 turns finished · 3 agents arrived · 1 left* | always, once one is counted |

- The last note is the client's own narration (`FLOOR.md § 5.5`): a count of deltas **this page** applied
  (`working → idle`; A1's and A2's conditions), labelled with the time the page loaded, starting again on a
  reload. It is not a fact about the fleet and is worded so.
- **One fact, one form:** the plaque's attention line already names what needs a look *per floor*. The board
  shows the building's single top item of each kind. The practical half owns the plaque; if it changes what
  the plaque says, the first note is the one to drop.
- The board is HTML over the drawn room, like the directory (`lobby/directory.js:56`), so it is text a screen
  reader reads. It does not move; it re-renders when the held seats change.

Files: `lobby/lobby-model.js` (a pure `headlines(seats, floors, nowMs, narration)`), new
`lobby/notice-board.js`, `lobby/building-scene.js` and `building-paint.js` (the board's frame in place of the
picture), `lobby/main.js`. Tests: `lobby-probe.mjs` cases per note with a red for a note pinned over nothing;
`TheLobbyNeverInventsACountTest` (AT-D3-15) extended so the narration count is never read as the fleet's;
`TheLobbyIsADrawnRoomTest`. `FLOOR.md § 4.1`'s element table gains one row per note; `§ 5.5` gains the
narration line.

### 6.2 Figures passing through (proposed A28)

**Nobody crosses the lobby unless a seat really arrived or left.** Invented passers-by stay refused
([§ 2.6](#26-rulings-this-plan-must-not-re-open)).

- **Trigger:** A1's and A2's own conditions (`animation-set.js:380-381`), on a delta the lobby's client
  applied, for a seat on any floor. Arriving: the seat's creature walks from the front of the room to the
  elevator, the leaves open, it steps in. Leaving: the reverse.
- It walks in its own delivered species (`walkFrames()`, `index.js:59`), under a tag with its seat id and its
  floor's name, so the viewer learns who came or went and where.
- At most three walkers at once; a fourth while three are walking is not drawn (the plaques' counts still
  change). Reduced motion: no walker; the since-this-board-opened note carries the fact.
- The lobby's elevator leaves move for a walk as the floor's do; the viewer's own ride is unchanged.
- `FLOOR.md § 6.2`'s A17 row says *"A17 is the lobby's one row"* (line 3657); it is amended to name A28
  beside it, and `§ 4.1` gains the walkers.

Files: `lobby/lobby-screen.js`, `building-scene.js` (one floor path and its scale), `building-paint.js`.
Tests: a lobby probe replaying an arrival delta (one walker), a snapshot (none), and four at once (three).

### 6.3 What the board cannot say today

*Tasks finished today* and *who finished most* need history the client does not hold. A task being
**completed** is not on the wire at all: the board integration records the card a seat holds now
(`seat_board_task`, `FLEET-STATE.md` line 1770), not that one was closed. What the store does record is every
change of `render_state`.

### 6.4 A later slice: the last 24 hours

A read-only `GET /api/fleet/headlines`, behind the same sign-in as the snapshot, answering over the trailing
24 hours (a window, not *today*, so no time zone enters):

- **turns finished**, in total and for the seat with the most: rows of `seat_state_transitions`
  (`FLEET-STATE.md` lines 2189-2207) with `from_render_state = 'working'`, `to_render_state = 'idle'` and
  `at` in the window, grouped by seat;
- **longest wait for a person** and **waits answered**: `attention_requests` rows resolved in the window.

**It stores nothing.** Both tables exist, are retained 14 days (`FLEET-STATE.md § 6.7`) and are indexed on
the time column the query ranges over (`ix_purge (at)`), so the non-goal *"no roll-up table and no trend
history"* stands. It asks the reporter for nothing. The lobby fetches it on load and every five minutes.

Not verified, and gating this slice: the row volume a 24-hour range reads on the live store, and the query's
time there; `attention_requests`' indexes (not read for this plan). The slice's builder measures both before
the endpoint ships and states them in the change's note. Wording is the owner's
([decision 8](#14-decisions-only-the-product-owner-can-make)): the honest noun is *turns*, not *tasks*.

---

## 7. Slice 12 — wall-screen mode

A way to leave Mezzanine on a screen across the room. `?wall=1` on the lobby and on either floor page.

- **Hides** the header's controls, the zoom buttons, the camera hint, the *Desks* list and the signed-in
  footer. **Keeps** the floor's name, the feed status and the store's three indicators, on one line. Type on
  the name plates, the status and the bubbles is set larger; where each size is set today was not read, and
  on the 2-D floor the fit zoom already scales the drawn type with the floor.
- **Fits the floor** to the screen on load and after every resize.
- **Tours by itself.** After 30 s on a floor it goes to the next floor in the building's order
  (`floors()`, `lobby-model.js:212`) that draws at least one character. A building with one such floor never
  navigates.
- **Stays where a person is needed.** The floor page already holds every seat of the building
  (`floor-screen.js:1223` groups `client.seats`, and `wire/fleet-client.js:22` reads one unscoped snapshot).
  If any seat is `blocked` ([§ 4.6](#46-the-waiting-signal)'s predicate), the tour
  visits only floors with a blocked seat, and with one such floor it stays there for as long as the wait
  lasts. A banner names the seat, the floor and `blocked_since` in large type (the mockup's section 2).
- **Leaving it:** any key or pointer movement shows an *Exit wall screen* control for 5 s; Escape exits.
- The tour is the page navigating itself: a plain navigation to `/floor/{slug}?wall=1`, with no elevator
  ride (the ride answers a viewer's press, `FLOOR.md § 6.3`'s scoped exception, and nobody pressed). A
  navigation claims nothing about a seat, so it takes no `§ 6.2` row. Reduced motion changes nothing: it is
  already a cut.

Files: new `server/public/js/wire/wall-mode.js` — a pure `nextStop(floors, seats, currentKey)` and a small
controller; `floor/floor-page.js`, `floor3d/main.js`, `lobby/main.js` (read the parameter, start the
controller); the one linked stylesheet (`ThePageChromeIsOneLinkedStylesheetTest`); `partials/floor-page.blade.php`
only for a body class. Tests: a node probe over `nextStop()` — the order, skipping an empty floor, staying on
the one blocked floor, rotating among two blocked floors, resuming the full tour when the wait clears — with
a red for a tour that leaves a blocked floor; `FloorPageWiringTest`, `Floor3dPageWiringTest`,
`LobbyPageWiringTest`. `FLOOR.md § 4.4` (routes) gains the parameter and `§ 4.5` the fit rule.

**Not designed here, and it gates real use:** how long a signed-in session lasts on an unattended screen.
The client keeps the session alive while its stream is connected, at an interval derived from the lifetime
the server prints into the page (`wire/live-page.js:46-55`, `TheSessionIsKeptAliveWhileTheStreamIsConnectedTest`);
whether an absolute lifetime or the second factor's remembered-browser period ends it anyway was not read. If
it does, the screen shows the sign-in prompt and nobody is there to answer it. A display-only credential
would change what the system accepts and is the owner's to ask for
([decision 9](#14-decisions-only-the-product-owner-can-make)).

---

## 8. Slice 13 — chime and browser notification

Off by default, per browser, on every live page.

- **The switch** is a bell control. Its setting is kept in `localStorage` under `mezzanine.alerts` as
  `{"chime": bool, "notify": bool}` — the first use of browser storage in this client. Nothing about it is
  sent to the server.
- **The trigger is an edge:** a `seat.delta` this client applied that takes `render_state` to `blocked` from
  anything else. A seat already blocked when the page loads, a snapshot, a resync and a reconnect fire
  nothing — otherwise every reconnect would ring. This is `§ 6.5`'s rule applied to sound.
- **The chime** is two short notes made with the Web Audio API in the page. There is no audio file, so no
  asset and no provenance row. At most one chime in 10 s, however many seats start waiting.
- **The notification** asks the browser's permission when the switch is turned on, never before. Its text is
  the seat id and the floor's name — *bramble is waiting for a person — The Attic* — and **never the
  command, its purpose or the task title**, because a notification shows on a lock screen
  ([decision 10](#14-decisions-only-the-product-owner-can-make)). One notification per seat, replaced rather
  than stacked (its tag is the seat's key); activating it focuses the tab at that desk's address.
- **Degraded states are said, not hidden.** Browsers suspend audio until the page has been clicked; after a
  reload the bell reads *sound is off until you click this page*. A denied permission reads *notifications
  are blocked in this browser*. Storage unavailable: the switch works for the page's life and says so.
- **Several tabs** each hold the feed. The notification's tag keeps one notification; for the chime, a tab
  takes a Web Lock named `mezzanine-chime` for 2 s and a tab that cannot take it stays silent.
- **Own idea, same module — the tab's title counts the waiting.** While any held seat is `blocked` the title
  reads `(2) Mezzanine — floor`. It needs no permission and no switch, and it is held, not an edge, so it is
  right after a reload too. A polite live region announces the same sentence once per edge for screen
  readers.

Files: new `server/public/js/wire/person-alert.js` (pure `waitingEdges(before, after, changed)`,
`titleFor(count, base)`, and a controller taking the audio, notification, storage and lock objects as
parameters so node can drive it); a one-line mount in the page header (`layouts/app.blade.php:132`'s
`@yield('header')` side); and a feed from the client's journal of applied messages, under the same
`seat.delta` test `wire/animation-set.js:20-26` applies before it fires an edge row — the one place that
already tells a delta from a snapshot. Tests: a node probe — a delta to `blocked` fires once, a snapshot with a blocked seat fires
nothing, `blocked → blocked` re-sent fires nothing, two seats in one second chime once and notify twice, the
switch off fires nothing, the text carries no purpose — each with its planted red; `EveryModuleAPageLoadsIsVersionedTest`.
`FLOOR.md § 5.5` gains the title line; a new short `§ 5.8` owns the alert's trigger and text.

---

## 9. Two more ideas

The pet ([§ 5](#5-slice-10--idle-life)) and the tab title ([§ 8](#8-slice-13--chime-and-browser-notification))
are the first two. The third:

**A stalled desk shows whether it will clear by itself.** `stalled` is head in hands, whatever the error.
A static prop on the desk, by `api_error_type` (`desk/state-words.js:46-59`): a small rain cloud for
`rate_limit`, `overloaded` and `server_error` (wait, it passes); a padlock for `authentication_failed`,
`billing_error`, `account_on_hold` and `oauth_org_not_allowed` (a person has to fix it); nothing for the
rest. It is static, so it needs no row and its reduced form is itself. The grouping is a judgement about a
published table and belongs in `FLOOR.md § 7.6` beside it; the padlock group is arguably a second kind of
*needs a person*, which is why it is the owner's call
([decision 11](#14-decisions-only-the-product-owner-can-make)).

---

## 10. What each animation costs

Sixteen seats, each with interns, on a modest machine. Nothing below causes layout per frame.

| Animation | 2-D | 3-D | Per frame |
|---|---|---|---|
| Act prop | two `<image>` per desk, `href` swapped on the painter's existing 250 ms interval | one label element per desk, an attribute swapped on the clock's step | at most one attribute write per working desk, four times a second |
| Act face | three more cached frame documents per seat per face first drawn | the existing face atlas; a new clip of two poses | none beyond today's loop |
| Act dwell | one timer for the next effect to end, the walk's own (`floor-screen.js:852`) | the same scene | none |
| Pennant | two `<image>`, the same interval | one label | as the act prop |
| Finish burst | one group, a stepped CSS animation over 2 s (transform and opacity) | one label, the same CSS | none in script |
| In-tray, stall props | one static `<image>` | one static label | none |
| Pet | decoration: a CSS scale, cycle at least 2 s; the alert is a static swap | a part list in the room's merged furniture; the swim's frame-loop rule applies | none in 2-D; in 3-D it keeps the frame loop running while drawn, as fish do |
| Lobby walkers | at most three, the floor's glide (`offset-path`) | — | compositor only |
| Notice board, wall mode, alerts | HTML, re-rendered on a held-seat change | — | none |

**Not measured:** frame time on a modest machine with sixteen working desks each showing a prop, in either
renderer. The 3-D label count per desk rises from five to six or seven. Whether `tools/design/floor3d.browser.mjs`
has a timing row to run before and after was not read; if it has none, the builder records frame times by
hand on the sandbox.

---

## 11. The population each slice must cover

| Population | Derived by |
|---|---|
| every `render_state` member | `node -e "import('./server/public/js/desk/desk-poses.js').then(m=>console.log(Object.keys(m.DESK)))"`, plus `retired`, and an unrecognised value (`§ 9` F9) |
| every tool the bubble names, and the open rest | the `STEP_PHRASES` command in [§ 4.1](#41-the-act-table); any other string is row 12 |
| every species, for the two faces | the `SPECIES_KEYS` command in [§ 2.3](#23-how-art-is-produced); selftest 7b walks it |
| both renderers, and the drill-down panel's own desk | `grep -rln "deskModel(" server/public/js` |
| both themes, for every new rect and piece | `ls resources/floor/themes` |
| every live page, for the alert and wall mode | `grep -rln "livePage(" server/public/js` — the lobby and the floor page, which serves both floor routes |
| reduced motion, for every row above | `grep -rn "prefers-reduced-motion" server/public/js --include=*.js | grep -v vendor` — three reads, one per page |

Left out, on purpose: **interns do not act.** `subagents[]` carries a title, a type and working or idle, not
a tool (`FLEET-STATE.md § 8.2.1`), so an intern keeps its laptop. The desk list and the panel gain no act
text: they already print the step.

---

## 12. What could falsify this, and what is not defended

| Hazard | The check that catches it |
|---|---|
| The prop is too small to read at whole-floor zoom, so the acts say nothing | the first real screenshot at fit zoom on a sixteen-seat floor; if it fails, the prop box grows before anything else is built |
| The dwell makes the prop disagree with the bubble long enough to confuse | watch a real busy seat for five minutes; the fallback is a 1 s dwell |
| `step.open` is rarely true on real seats (older reporters, or steps mostly finished by the time they fold), so most desks show `work` | count acts over the held seats on the sandbox for an hour before building the art |
| A reporter that sends no `step` at all | row 14 draws today's render; nothing breaks |
| The act slot overlaps a theme's desk art | AT-D3-20, both themes |
| The dwell draws A3's prop while the log holds A4 | `TheSceneDrawsOnlyWhatTheSetLoggedTest`; the fallback is in [§ 4.2](#42-minimum-display-time--the-act-dwell) |
| The chime rings on reconnect | the node probe's snapshot case |
| Two definitions of *needs a person* drift | one exported predicate, and a grep in review for `=== 'blocked'` outside it |

Deliberately not defended:

- **A tool renamed by the harness.** It falls to row 12 and the bubble's *Using a tool*; both tables then
  gain the name together.
- **A seat `blocked` for a reason that is not a person.** The server's judgement
  (`FLEET-STATE.md § 4.4`); the floor follows it.
- **A viewer who changes reduced motion mid-page.** Read once per page by rule (`FLOOR.md` line 4934).
- **Two browsers both chiming.** Per browser by design.

---

## 13. The build, in small pull requests

Each is one builder and one review. *Parallel* is against the practical half, which will touch the floor page
shell, the bubble's text (`desk/task-bubble.js`, `FLOOR.md § 5.1`), the roster and the agent panel.

| # | Pull request | Needs | Parallel with the practical half |
|---|---|---|---|
| 1 | The act table: `desk/work-act.js`, the desk model's `act`, `FLOOR.md § 6.8`, its two tests. Nothing drawn yet | — | yes — a new file and an appended section; it reads `STEP_PHRASES`' keys and edits no line of `task-bubble.js` |
| 2 | The person alert: `wire/person-alert.js`, the bell, the tab title | — | yes, but for one mount line in the header, which the shell's owner may move |
| 3 | The act dwell in the scene, and the scene's `act` per desk | 1 | mostly — it touches `floor/scene.js`, where the bubble is placed; rebase on whichever lands first |
| 4 | 2-D acts: `resources/floor/acts.js`, the act slot, the two faces, the provenance row | 3 | yes |
| 5 | 3-D acts: poses, clips, the prop label | 3 | yes; in parallel with 4 |
| 6 | The pennant on A7, both floors | 4 (the prop sheet) | yes |
| 7 | The finish burst, A27 | 4 | yes |
| 8 | The context in-tray | 4 | check with the panel's owner that the gauge keeps its place |
| 9 | Wall-screen mode | the practical half's shell change merged | **no — after it** |
| 10 | The lobby notice board | the practical half's lobby layout merged | **no — after it** |
| 11 | Lobby walkers, A28 | 10 | yes |
| 12 | `GET /api/fleet/headlines` and the board's 24-hour note | 10; the measurements in [§ 6.4](#64-a-later-slice-the-last-24-hours) | yes |
| 13 | The pet, A29 | 6 | yes |
| 14 | Stall props | 4; decision 11 | yes |
| 15 | The snack-corner chat | — | yes |

Pull requests 1 and 2 are ready to brief as written.

### Brief 1 — the act table

> Build `server/public/js/desk/work-act.js` for card#15935, from `docs/design/plan-15935-delight.md § 4.1`.
> Export `ACT_OF_TOOL` (a frozen map from each tool name the plan's rows 6 to 11 list to its act), `ANY_OTHER_ACT`
> (`'tool'`), and `workAct(seat)`, which returns one of `think`, `write`, `read`, `search`, `browse`, `run`,
> `plan`, `tool`, `delegate`, `work`, or `null` when `seat.render_state` is not `working`. Follow the table's
> order exactly: `think` when `open_calls === 0 && open_turn === true`; else the tool's act when
> `seat.step?.open === true`; else `delegate` when `subagents_open` is an integer of at least 1; else `work`.
> Read `step`, never `action`. No DOM, no timer, no clock.
>
> Add `act` to `deskModel()`'s result in `desk/desk-render.js`: `workAct(seat)` where the desk draws a
> character, else `null`. Declare it in `floor/desk-layout.js`'s `NOT_DRAWN_MEMBERS` with the reason *drawn by
> the act prop, card#15935 step 4* so the two every-member tests stay true; draw nothing.
>
> Add `FLOOR.md § 6.8 The work acts` after § 6.7 with the plan's table (rows 5 to 14) and one sentence that
> the act is A3's and A4's drawing and takes no row. Do not name any `A27`–`A29` id in `FLOOR.md`. Add the
> Appendix B row and the `§ 13` decision row. Add `docs/changelog.d/15935-acts.md`.
>
> Tests, node-driven like `tests/Feature/Desk/desk-probe.mjs`: `TheDeskActsOutItsStepTest` — one fixture seat
> per table row; and reds you plant and see fail before trusting the test: the table reading `action.tool_name`,
> a finished step (`open: false`) still answering its tool's act, a `blocked` seat answering an act.
> `TheActTableCoversTheBubblesToolsTest` — `Object.keys(ACT_OF_TOOL)` plus `AskUserQuestion` equals
> `Object.keys(STEP_PHRASES)` in both directions, and § 6.8's table equals `ACT_OF_TOOL` in both directions,
> parsed from the document as `TheBubbleSpeaksTheDocumentsStepPhrasesTest` parses § 5.1.
>
> Run `python3 tools/design/verify-floor.py`, `python3 bin/changelog-fragments.py check` and the two new
> tests plus `tests/Feature/Desk` and the two every-member tests. Do not edit `desk/task-bubble.js`. Stop and
> report if `STEP_PHRASES` has changed shape, or if any existing test needs its assertion weakened to pass.

### Brief 2 — the person alert

> Build `server/public/js/wire/person-alert.js` for card#15935, from `docs/design/plan-15935-delight.md § 8`.
> Pure parts: `needsPerson(seat)` (`seat.render_state === 'blocked'`); `waitingEdges(before, after, changed)`
> returning the seat when `changed` contains `render_state`, `needsPerson(after)` and not `needsPerson(before)`;
> `titleFor(count, base)` (`(N) base` for `N >= 1`, else `base`); `alertText(seat, floorName)` —
> *`<seat_id>` is waiting for a person — `<floor name>`* and nothing else from the seat. A controller,
> `personAlert({ audio, notifications, storage, locks, document })`, with `applied(before, after, changed)`
> for each applied `seat.delta` and `held(seats)` for the title. Feed it from the client's journal where each
> page already drains it for the animation set, under the same `seat.delta` test (`wire/animation-set.js:20-26`)
> — never for a snapshot, a resync or a fetched seat. If the lobby and the floor drain the journal in two
> places with no shared helper, stop and report rather than adding a third reader.
>
> Settings in `localStorage['mezzanine.alerts']` as `{"chime": bool, "notify": bool}`, both false when
> absent or unreadable. The bell control mounts into `[data-person-alert]`; add that element to the header
> beside the existing right-hand controls in `layouts/app.blade.php` and nowhere else. Turning *notify* on
> calls `Notification.requestPermission()`; nothing asks before that. The chime is two notes from one
> `AudioContext` (no audio file), at most one in 10 s, and only in the tab that takes the Web Lock
> `mezzanine-chime`. A notification's `tag` is the seat's key. Say each degraded state in the control's text:
> audio suspended, permission denied, storage unavailable.
>
> Tests, a node probe with fakes for the four browser objects, each case with a planted red seen failing
> first: a delta to `blocked` alerts once; a snapshot holding a blocked seat alerts nothing; a re-sent
> `blocked` alerts nothing; two seats inside a second chime once and notify twice; switches off alert
> nothing; the notification text contains no `step.purpose`, `task.title` or `action.descriptor` from a
> fixture that carries all three; the title counts held blocked seats and returns to its base at zero. Add
> the module to whatever `EveryModuleAPageLoadsIsVersionedTest` reads. Add `FLOOR.md § 5.8` (trigger, text,
> what is never in the text) and the title line in `§ 5.5`; add `docs/changelog.d/15935-alert.md`.
>
> Then prove it on the sandbox with a real seat: turn the bell on, make a seat ask for permission, and record
> that the chime played once, one notification showed, the title read `(1) …`, and that reloading the page
> while the seat still waits rings nothing. Stop and report if the page shell has moved the header since this
> brief was written.

---

## 14. Decisions only the product owner can make

Each has an example and a recommendation. Where the answer is implied by an existing ruling it is decided
above and not asked.

1. **Build order: meaning first, decoration last?** Example: the working desk's acts and the pennant before
   the pet and the lobby walkers. **Recommended: yes**, the order in [§ 13](#13-the-build-in-small-pull-requests).
2. **May a prop lag the bubble by up to 2 s so it does not flicker?** Example: an agent runs Read, Grep, Read
   in one second; the desk shows the book for 2 s, then the newest. **Recommended: yes.** The alternative is
   a prop that changes four times a second.
3. **Props on the desk, or in the paws?** Example: a book standing on the desk in front of the character
   (planned) against a book held up in both paws (a drawing per species, and nothing for species without
   arms). **Recommended: on the desk**; revisit for `read` and `write` only once the floor has been watched
   for a week.
4. **A flask for test runs?** Example: *Run the floor tests* shows the same cog as any command. Telling them
   apart needs the reporter to label the command — new telemetry, with a measured cost, as a later card.
   **Recommended: not now.**
5. **A burst when a turn finishes?** Example: a star and confetti for 2 s over a desk that has just gone to
   sleep. It means *the turn ended cleanly*, which on a chatty agent is often. **Recommended: yes**, and
   withdraw it if it proves noisy on a real floor.
6. **A pet?** Example: a dog in a basket that sits up and faces the desk that needs a person.
   **Recommended: yes, one per floor where the map places a bed**, after the pennant.
7. **A cadence for chats?** Example: today two idle agents meet at the snack corner only if their one-to-two
   hour breaks happen to overlap. A separate chat break (say every 20 to 40 minutes, idle only) would make it
   common, and would take sleepers off their desks more often. **Recommended: no new cadence**; build the
   chance meeting only.
8. **The board's words for the last 24 hours.** Example: *212 turns finished* against *212 tasks finished*.
   The store records turns. **Recommended: turns.**
9. **A wall screen that stays signed in.** Example: a TV in the office showing the sign-in prompt after the
   session lapses. Fixing that properly is a display-only credential — a change to what the system accepts.
   **Recommended: ship wall mode for a signed-in browser first; read the session's real lifetime; decide the
   credential as its own card.**
10. **What a notification may say.** Example: *bramble is waiting for a person — The Attic* against the same
    plus *Asking: Delete the old seating charts*. Notifications show on lock screens. **Recommended: seat and
    floor only.**
11. **Is a stall that needs a person a kind of waiting?** Example: `authentication_failed` shows a padlock;
    should it also raise the pennant, ring the chime and hold the wall screen? **Recommended: padlock only**
    for now; `blocked` stays the one meaning of *needs a person*.

---

## 15. Across the boundary

- **The server declares, the client checks nothing new.** Every act rests on `step.open` meaning *this
  command is still running*, which `FLEET-STATE.md § 4.11` declares and the fold computes. The client cannot
  verify it; a seat killed without a session end keeps its last step open-looking until the 90-minute silence
  close (`§ 4.11`'s table), and its desk will show that act for as long as the server says `working`.
- **The reporter is not touched** by any slice here. `step.purpose` and `step.tool_name` already arrive.
- **The practical half** declares the page shell and the bubble's text; this half declares the act table and
  the alert predicate. Neither can check the other's from its own side, so the two key-set tests and the one
  exported predicate are where they meet.
- **The headlines endpoint** would declare its window as trailing 24 hours of server clock; the lobby cannot
  check that and labels the note *the last 24 hours* on the server's word.

---

## 16. What was validated, and what was not

**Read at the source for this plan:** every file and line cited in [§ 2](#2-what-exists-today); `FLOOR.md § 6.1`
to `§ 6.5` in full, and the lobby's `§ 4.1` table; `FLEET-STATE.md § 4.4`, `§ 4.11` and the seat object's
member table; the four survey pictures. The commands in [§ 2](#2-what-exists-today), [§ 4.1](#41-the-act-table)
and [§ 5](#5-slice-10--idle-life) were run on this tree and printed what the text says.

**Not validated:**

- The mockup was checked to be self-contained (no script, no external reference) and each inline SVG parses
  as XML. **It was not opened in a browser**; its animation timing and layout are unseen.
- No act, prop, pennant or burst was drawn on a real floor. Legibility at whole-floor zoom is the plan's
  largest untested assumption ([§ 12](#12-what-could-falsify-this-and-what-is-not-defended)).
- Free space on the desk in both themes for the act slot and the in-tray.
- How often `step.open` is true on real seats.
- Frame time with sixteen working desks, in either renderer.
- How many species have no arms (the reason given for desk props is the code path at `creatures.js:1974`,
  not a count).
- `attention_requests`' indexes and the cost of the 24-hour queries.
- The session's lifetime on an unattended screen.
- `FLOOR.md` is 14,918 lines and was searched, not read whole; a ruling outside the sections and search terms
  above could bear on a slice.
- The intern couches: this tree records a ruling with open questions, not a decline.
