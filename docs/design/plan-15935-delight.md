# card#15935 — the entertaining half: characters that act out what the agent is doing

**Status: a design, not yet approved. Nothing here is built.** It is the entertaining half of card#15935's
UI/UX improvement; the practical half (roster, bubble text, agent panel, health line, page shell, lobby
directory layout, phone layout, admin) is a second designer's and is not designed here
(`plan-15935-practical-ux.md`). Where the two halves meet is named in
[§ 4.6](#46-the-waiting-signal), [§ 13](#13-the-build-in-small-pull-requests) and
[§ 15](#15-across-the-boundary). This revision applies a design review's findings, and then writes in two
answers the product owner gave on 2026-12-28: a desk acts out its newest helper's command
([§ 4.1](#41-the-act-table), rows 14 and 15), and the lobby directory stands beside the room
([§ 6.1](#61-the-notice-board)).

The product owner's goal, verbatim: *"make mezzanine entertaining but still practical as a agent status
reporting dashboard"*. This plan reads that as one rule: **every piece of fun carries a fact the wire already
delivers, or it hides none.** A viewer standing back from the floor should learn what an agent is doing from
what its character does.

Mockup, static and self-contained: [`ux-preview/delight-acts.html`](ux-preview/delight-acts.html).

Animation ids `A27`, the finish burst, and `A29`, the pet, are in `FLOOR.md § 6.2`; `A28` below is **proposed**. It enters
`FLOOR.md § 6.2` only in the pull request that builds it; until then no site in `FLOOR.md` may name it (`tools/design/verify-floor.py` G1 reds on an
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
4. **There is no way to leave the floor on a screen across the room.** The signal outside the tab when an agent
   starts waiting for a person is pull request 5's, built: `FLOOR.md § 5.8`.

What is **not** the problem: the floor already has a great deal of life (the inventory below). This plan adds
meaning to the working pose first, because that is where the floor is least informative, and adds new
decoration last.

---

## 2. What exists today

Line numbers were read at `afb71cb4`. The branch has since been rebased onto `00021d54`, which moved
`FLOOR.md` and `FLEET-STATE.md` by a few lines; citations added in the revision name the section, function
or table instead of a line. Re-read the file before relying on a number. The helper rows and the lobby
changes were written at `17c8b675`, after the practical half's first five pull requests had merged; what they
cite is named by function, table or section.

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
  only *"where the species has arms"* (`creatures.js:1972-1974`). Four species draw none; print them:
  `node -e "import('./resources/characters/index.js').then(C=>console.log(C.SPECIES_KEYS.filter(sp=>!/data-part=\"hands\"/.test(C.frameDocument(C.seatKey('probe/x'),{expression:'stalled',species:sp}))).join(' ')))"`
  (`owl mole sloth starfruit` on this tree). Two expressions draw a marker over the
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
| `blocked` has no timeout; `step.asked` is *"not a person is being asked now"* | `FLEET-STATE.md § 4.4`, `§ 4.11` | every waiting signal here reads the shared module's `isAsking` / `needsPerson` ([§ 4.6](#46-the-waiting-signal)), which key on `render_state`, never on `step.asked` |
| No roll-up table and no trend history | `FLEET-STATE.md § 1`, the non-goals | the 24-hour headlines read existing tables and store nothing |
| While an agent waits on helpers, its desk character acts out what the newest helper is doing. The option the product owner chose reads: *"its character shows the folder and the prop of what the newest helper is doing"* | the product owner's answer of 2026-12-28, recorded on card#15935 with the option's text | rows 14 and 15 of [§ 4.1](#41-the-act-table). The answer names the desk's character: an intern keeps its laptop, and nothing new is asked of the wire |
| The lobby directory stands beside the room, not on the wall board | the product owner's answer of 2026-12-28, recorded on card#15935; the practical half's § 9.3, option A | the notice board in [§ 6.1](#61-the-notice-board) shares the room with the building line, not with the directory |
| The intern couches' turn | `plan-13033-stage2-3d-floor.md § 15.7` records a ruling for option B with questions still open; this tree records no decline | either way, no slice here moves a couch or an intern's seat |

---

## 3. The shape, and what was rejected

**Chosen: the working character keeps its body and gains a prop on its desk and a gaze.** One pure function
chooses an **act** from members already on the seat object. On the 2-D floor the act is drawn as a small
two-frame prop standing on the desk in front of the sitter, plus one of three faces. On the 3-D floor it is a
bone pose (cheap, shared by every species) plus the same prop as a label. The act is a form of the row that
already holds the desk (A3), so the animation log, the episode rules and every state's meaning are unchanged.

**Rejected — a new 2-D body pose per act** (paws on a keyboard, holding a book, a magnifier at the eye). It is
what the request literally pictures. It costs a drawing per species for each act and cannot be uniform: four
of the species draw no paws at all (the command in [§ 2.3](#23-how-art-is-produced) prints them). It also
collides with the mug or book some characters already hold, and multiplies the frame documents the painter
caches per seat. [§ 2.4](#24-what-an-added-pose-or-prop-costs) has the comparison. It stays available later
for one or two acts if the owner wants it ([decision 3](#14-decisions-only-the-product-owner-can-make)).

**Rejected — an icon badge beside the name plate.** Cheapest of all, but it is a second text chip: it adds a
symbol to read and leaves the character doing nothing. The goal is that the character acts.

**Rejected — reading `action.tool_name` alone.** `action` is the newest open call and may be a helper's; the
character at the desk is the main agent, which is why the bubble reads `step` (`task-bubble.js:30-32`). The
act therefore reads `step` first. It reads `action` second and only behind a scope test
([§ 4.1](#41-the-act-table), *the agent's own tool*), because `step` alone loses a command the agent is still
running. A helper's call is never drawn as the agent's own: it is drawn with the folder's tab, in the helper form
(row 14).

**Rejected — a tool on every helper** (`subagents[].tool_name`, written by the fold beside
`subagents[].activity_state`). It would let each intern act out its own command and would let *newest helper*
mean the helper dispatched last. It costs a new wire member on up to eight elements of a seat object whose
worst-case delta has 403 B to spare under its message bound (`FLEET-STATE.md § 8.2.1`, the worst-case
construction: a 16-byte species on the eight elements cost 232 B, and a tool name is bounded at 64 B), a feed
version, and a new read in the fold. The owner's answer names the desk's character and one helper, and
`action` already delivers that helper's command. Nothing is added to the wire.

**Rejected — the helper's prop on the side table, beside the interns.** It is where the helpers sit, but the
stool rows fill that rect (`stool-rows` covers x 216 to 440 in the command of [§ 4.4](#44-the-2-d-floor)), and
the owner's answer puts the prop with the desk's character.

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
| 2 | `render_state == "blocked"` | A7 | — | raised paw, `!`, and the **pennant** raised on the desk ([§ 4.6](#46-the-waiting-signal)) | paw, `!` and pennant, still |
| 3 | `render_state` is `stalled`, `unknown` or `catching_up` | A8, A9, A15 | — | today's render | today's |
| 4 | `render_state == "idle"` | A6 | — | asleep, z's (today) | today's |
| 5 | `working`, `open_calls == 0`, `open_turn == true` | A4 | `think` | leaning back, eyes up (today) | the same, still |
| 6 | `working`, the agent's **own tool** (below) is `Edit` or `Write` | A3 | `write` | a sheet and a pencil that moves; eyes on the monitor | the sheet and pencil |
| 7 | … `Read` | A3 | `read` | an open book whose page turns; eyes down | the open book |
| 8 | … `Grep` or `Glob` | A3 | `search` | a magnifier that moves across a page; eyes down | the magnifier on the page |
| 9 | … `WebFetch` or `WebSearch` | A3 | `browse` | a small globe that turns; eyes down | the globe |
| 10 | … `Bash` | A3 | `run` | a small terminal card with a cog that turns; eyes on the monitor | the card and cog |
| 11 | … `TodoWrite`, `TaskCreate`, `TaskUpdate`, `TaskList` | A3 | `plan` | a clipboard gaining a tick; eyes down | the clipboard |
| 12 | … `AskUserQuestion` | A3 | `question` | **nothing moves**: a card with a question mark stands on the desk, the character sits still and looks out at the viewer | the same |
| 13 | … any other tool, every `mcp__*` one included | A3 | `tool` | a toolbox with a wrench that tips; eyes on the monitor | the toolbox |
| 14 | `working`, no own tool, **a helper's command is open** (below) | A3 | `delegate`, with the helper's act | the prop of the helper's command, at its full size and moving as that prop moves, with a small folder as a tab at its lower left corner; eyes on its helpers | the prop's still form and the folder tab; eyes on the helpers |
| 15 | `working`, no own tool, no helper's command open, `subagents_open >= 1` | A3 | `delegate` | the folder alone, sliding toward the couch; eyes on its helpers | the folder; eyes on the helpers |
| 16 | `working`, anything else | A3 | `work` | today's working face, nothing on the desk | the same |

**The agent's own tool**, the one input of rows 6 to 13, is the first of these that is present:

1. `step.tool_name`, when `step.open == true` — the main agent's newest command is still running;
2. else `action.tool_name`, when `action` is non-null, `action.agent_scope !== 'subagent'`,
   `action.parent_call_id` is null, and the tool is neither `Agent` nor `Task` — a command of the main
   agent's that is still open although its newest one has finished.

**A helper's command is open**, the one input of row 14, when `action` is non-null, it is a helper's call —
`action.agent_scope === 'subagent'`, or `action.parent_call_id` is non-null — and its tool is neither `Agent`
nor `Task`. The helper's act is that tool's act by rows 6 to 13: a helper running `Bash` shows the terminal
card with the folder tab, a helper reading shows the book with it. The helper test is the one the monitor's
*this is a helper's call* marker already makes (`monitor()` in `desk/desk-render.js`, its `subagent_call`
member); `work-act.js` exports it as `isHelperCall(action)` and `monitor()` calls that, so the two cannot
disagree.

**Which helper is the newest.** The wire carries one open call for a seat: `action`, the newest open call of
any scope, ordered by the time the seat says the call started (`FLEET-STATE.md § 8.2.1`, the paragraph on
`longest_open_call`: `StateRecompute` picks it *"ordered by `opened_at` and then `id` descending"*). *The
newest helper* is therefore **the helper whose command started last among the commands still open**. It is
not the helper dispatched last: `subagents[]` is ordered by dispatch and carries no tool
([§ 11](#11-the-population-each-slice-must-cover)). The desk does not say which intern the command is; the
folder says it is a helper's.

What the desk shows in each case the owner's answer raises:

| Case | Wire | The desk |
|---|---|---|
| a helper starts a command | `action` becomes that call | row 14: that command's prop with the folder tab |
| the newest helper's command ends while others still run a command | `action` falls to the next newest open call, another helper's | row 14 with that helper's prop, after the dwell ([§ 4.2](#42-minimum-display-time--the-act-dwell)) |
| every helper is between commands, or none has reported one yet | `action` is the dispatch call itself (`Agent` or `Task`, the main agent's), `subagents_open >= 1` | row 15: the folder alone. A helper that is thinking and a helper that has not started are one picture: the wire does not tell them apart |
| the agent itself starts a command while helpers run | `step.open` is true | rows 6 to 13: the agent's own act. Its own work outranks its helpers' |
| the last helper returns and the agent thinks | `open_calls == 0`, `open_turn` | row 5: it leans back at once; the prop and its tab stand still for what is left of their dwell, then go |
| a helper's command waits for a person's permission | `render_state` is `blocked`: the reporter opens the request for the session, whichever agent's command raised it (`openAttention()` in `fleet-reporter/fleet-reporter.js` reads no agent) | row 2: the pennant, and no prop — **until any other command of that session finishes** (the next row) |
| a second helper's command finishes while the first still waits for permission | the request is resolved and `render_state` returns to `working`; `action` may be the waiting command | **row 14 with a moving prop over a command that is waiting for a person, and no pennant.** This is the early clearing recorded on card#16008, and its fix lives there ([§ 4.6](#46-the-waiting-signal)) |
| a dispatch has run for more than 60 minutes and its helper is between commands | the server closed the dispatch call at its ceiling, so `open_calls` is 0 and `subagents_open` no longer counts the helper | row 5 if the agent's turn is open: it leans back. If the turn has ended the seat is `unknown` (row 3). The next helper command brings row 14 back |

Notes that make the table one answer rather than several:

- **Row 14 does not ask for `subagents_open >= 1`, and on a real seat it must not.** The server closes a
  dispatch call 60 minutes after it opened (`ORPHAN_DISPATCH_MS` in `server/app/Fold/Projector.php`; the
  sweep's `orphanCloses()`), while the helper it launched works on. On the seat of the second sample
  ([§ 13](#before-anything-is-built-measure-how-often-an-act-would-show)) 52 of 450 dispatches ran longer
  than that, and in 21316 of 63614 moments with a helper's command open no dispatch call was open. A
  `subagents_open` test would blank the desk in a third of the moments row 14 is for. An open call carrying
  a helper's label is itself the delivered fact that a helper is at work.
- **A helper's `AskUserQuestion` is still**, for row 12's reason, and a helper's own dispatch (`Agent` or
  `Task` carrying a helper's label) shows the folder alone: row 15 takes it.
- **The bubble and the prop can name different commands, and both are right.** The bubble speaks the main
  agent's `step` — often *Last: …* while it waits. The prop with the folder tab is a helper's. The tab and the
  `watching` face are what say whose it is; the bubble's text is not changed.
- **Rows 14 and 15 are one act, `delegate`.** The pose, the `watching` face, the 3-D clip and the held row
  (A3) are the same in both; only the slot's drawing differs. The model carries `act: 'delegate'` and a second
  member, `helper_act`, which is the helper's act in row 14 and `null` everywhere else.
- **Why both members.** `step` is the main agent's **newest** command since the newest prompt, open or
  finished (`server/app/Fold/StateRecompute.php:511-530`; `FLEET-STATE.md § 4.11`). An agent that starts a
  long `Bash` and a `Read` together, and whose `Read` finishes, has `step.open == false` while its `Bash`
  still runs. Reading `step` alone would draw that desk as `delegate` if a helper is out and as plain `work`
  if none is. `action` is the newest open call of any scope; the three tests in item 2 are what make it the
  main agent's own. `agent_scope` is a label the reporter sets and can be null
  (`FLEET-STATE.md`'s `calls` table: *"label only, never gated on"*); a null scope passes the test, as it does
  in the step's own query (*"A null `agent_scope` is not a helper's call"*, `StateRecompute.php`, the comment
  above `stepCall()`), and `parent_call_id` is the second, independent test.
- **The tool groups are the bubble's.** Rows 6 to 13 use the tool names of `FLOOR.md § 5.1`'s phrase table,
  shipped as `STEP_PHRASES` (`task-bubble.js:112-126`). The act table is keyed by the same names, with no
  special case, and a test holds the two key sets equal, so a tool added to one cannot be forgotten in the
  other. Re-print the population:
  `node -e "import('./server/public/js/desk/task-bubble.js').then(m=>console.log(Object.keys(m.STEP_PHRASES).join(' ')))"`.
- **Row 12 does not say *blocked*, and does not say *busy*.** An agent that calls `AskUserQuestion` is waiting
  for its user, but the seat reads `blocked` only when the harness's notification arrives: about six seconds
  after the prompt, and never for an SDK-hosted session with that notification switched off or for a build
  before 2.1.233 (`EVENT-SCHEMA.md § 6.12`). Until then, or for ever on such a seat, it is `working` with an
  open `AskUserQuestion`. A tipping wrench there would be motion that says *busy* over an agent waiting for a
  person. The act is therefore still: the held render carries `motion: false`, the face is the plain
  `neutral` one, and the prop is one drawing. It raises no pennant, no paw and no `!`: those are `blocked`'s,
  and only the server says `blocked`. The act's name is the tool's; it is **not** the existing `question`
  expression, which is A9's `?` over the head of an `unknown` seat and is not used here. **Not verified:**
  that `AskUserQuestion` raises the notification on current builds; if it does, row 12 shows for about six
  seconds and row 2 takes over.
- **Row 5 outranks rows 6 to 16** because that is A3's existing exclusion of A4 (`FLOOR.md § 6.2`, A3's
  row). With `open_calls == 0` no call is open, so the order only matters for a malformed object.
- **`blocked` outranks everything a working seat could show**, including a command that was approved and is
  running: the server keeps the seat `blocked` until the request resolves (`FLEET-STATE.md § 4.11`, *`step.asked`
  is not …*). The floor follows the server and does not second-guess it. **A request can resolve before it is
  answered**, when the session has more than one command open ([§ 4.6](#46-the-waiting-signal), *its
  limit*); the floor follows the server there too, and shows `working`.
- **An act never changes whether motion is drawn**, except row 12 and a helper's `AskUserQuestion` in
  row 14, which are still by definition. `permitted`
  (`desk-render.js:403`) decides the rest, as today. A lagging, mis-configured or stilled desk shows the
  act's still form.
- **A desk whose agent is away from it draws no act.** A working agent takes snack and restroom breaks
  (`SNACK_HELD`, `wire/animation-set.js`), and `awayDesk()` (`floor/in-flight.js`) draws that desk with an
  empty chair by spreading the model and clearing `character`, `pose`, `bubble` and `held`. A new `act`
  member would survive that spread and a pencil would write by itself at an empty chair. `awayDesk()` gains
  `act: null` and `helper_act: null`. The same holds for a character still walking in from the elevator (A1).
- **The act is not logged as a row.** It is A3's drawing, as the food thought is A25's
  (`FLOOR.md § 6.2`, A25's row). A change of act neither ends nor starts a held episode. What a test reads
  instead is the scene: each desk carries the act it draws ([§ 4.9](#49-tests-documents-and-proof)).

### 4.2 Minimum display time — the act dwell

Tool calls can change four times a second (the stream tick, `FLOOR.md § 12`). Without a bound, a prop would
flicker. What is bound is **the prop only**:

- **The pose and the face change on the frame the delta is applied**, as `FLOOR.md § 6.3` requires and as
  they do today. A desk whose seat goes from a command to thinking leans back at once; the log opens A4 at
  the same apply. Nothing about a row, a pose or a face is ever delayed.
- **A prop, once drawn, stays on the desk for 8 loop frames (2 s) before another prop replaces it or it is
  cleared.** This covers every change among rows 5 to 16, `think` included: for up to 2 s a leaning-back
  character can have the last command's prop still on its desk.
- **A prop moves only while its act is the held object's act.** A kept prop whose command has ended is drawn
  in its still form (frame A). Motion says *doing this now*; a still prop says *just did*.
- **In rows 14 and 15 the prop is the whole slot's drawing**: the folder alone, or one helper prop with
  the folder tab. The keeper compares the pair (`act`, `helper_act`), so a change from one helper's command
  to another's is a change of prop and waits its dwell like any other. Helpers' commands can change as fast as
  the agent's own; with several helpers out they overlap, and the dwell is what keeps the helper's prop from
  flickering. A kept helper prop is still, as any kept prop is: with the tab still beside it, nothing in the
  slot moves until the next prop is drawn.
- **Only the newest waiting prop is kept.** If three acts arrive inside one dwell, the first prop is shown
  for its 2 s and the third next; the second is never drawn. There is no queue, so the desk is never more
  than one dwell behind.
- **Any exit from `working` discards both the kept prop and the waiting one**, on the frame the delta is
  applied. `blocked`, `idle`, `stalled`, `unknown` and an empty chair never carry a work prop, kept or not.
  So does the desk's character leaving it (`awayDesk()`).
- **The bubble, the monitor, the label and the panel are never delayed.** They show the held object.
- **A page that has just loaded draws the held object's prop at once.** The dwell only ever delays a swap this
  page watched happen. Two tabs can therefore differ for up to 2 s.
- **It is a count of frames from the render that applied the delta.** On a feed that dies, the waiting prop
  is drawn within its frames and then nothing changes. The dwell is the same under reduced motion: it is a
  bound, not a motion figure.

**How it is held to the log.** The existing `TheSceneDrawsOnlyWhatTheSetLoggedTest` reads the scene's `edge`
effects and its decoration; it never reads a desk's pose, so it cannot catch a dwell that delays one. A new
test does: at every apply of a scripted run, each desk's drawn pose and held row equal the row the animation
log holds open for that seat, including the applies that fall inside a dwell
([§ 4.9](#49-tests-documents-and-proof)).

This is a stated cost against the rule that a desk changes on the frame its delta is applied: the *state's*
drawing still does, a *prop* may stand for one dwell after its command. It needs the amendment in
[§ 4.9](#49-tests-documents-and-proof) and the owner's nod
([decision 2](#14-decisions-only-the-product-owner-can-make)).

Rejected alternatives: no dwell and fewer acts (three families — looking, changing, running — flicker less
but say less, and still flicker); a longer dwell (5 s reads as lag against the bubble); a fade between props
(a tween between two states, which `§ 6.3` refuses); delaying the pose with the prop (it would draw A3's pose
while the log holds A4).

### 4.3 The art

All first-party, hand-authored SVG, in the scene's own colours, drawn in a 26 × 26 unit box so that one rect
places every prop. Each moving prop is **two drawings**; the first is the still form.

| Prop | Frame A (also the still) | Frame B |
|---|---|---|
| `write` | a sheet with two lines, a pencil over it | a third line, the pencil moved right |
| `read` | an open book | a page mid-turn |
| `search` | a page, a magnifier at its top left, one line marked | the magnifier lower right, another line marked |
| `browse` | a globe on a stand, a narrow meridian | a wide meridian, the land shifted |
| `run` | a terminal card with a prompt and a cursor, a cog | the cog an eighth of a turn on, no cursor |
| `plan` | a clipboard, one tick | two ticks |
| `question` | a standing card with a question mark | — (it never moves) |
| `tool` | a toolbox, a wrench lying | the wrench tipped |
| `delegate` | a folder | the folder a few units toward the couch, a short dash behind it |
| `delegate` with a helper's act | the helper act's frame A at its full size, and over the slot's lower left corner the folder's frame A at 0.4 of its size | the helper act's frame B, and the same tab |
| pennant ([§ 4.6](#46-the-waiting-signal)) | a pole and a pennant | the pennant's other wave |
| in-tray ([§ 4.8](#48-context-filling--the-in-tray)) | four static levels | — |

The helper form is **composed, not drawn**: the painter places two fragments `ACT_PROPS` already holds, so it
adds no art and no asset. A helper's `question` has one frame and never moves. The helper's prop
keeps the whole slot because the slot is already small: at whole-floor zoom a character's 67.5-unit rect is
drawn about 40 px wide, so the 26-unit slot is about 15 px and a prop at 0.6 of it would be about 9. The tab
is then about 6 px, the smallest thing this plan draws. It only has to be seen to be there, not read; whether
it is, is seen only on a real floor ([§ 12](#12-what-could-falsify-this-and-what-is-not-defended)).

They live in one new asset file, `resources/floor/acts.js`, exporting `ACT_PROPS` — each prop as its SVG
fragments and its box — with one row in `docs/ATTRIBUTION.md` (`origin: first-party`, `MIT`, this
repository's URL, the file's SHA-256). The mockup's drawings are the starting point for the builder, not the
finished art; the visual direction in [§ 2.6](#26-rulings-this-plan-must-not-re-open) binds the finished ones.

Two new **faces** in `resources/characters/creatures.js`'s `EXPRESSIONS`, no new body:

- `reading` — eyes down, lids a little lower, a small mouth; for `read`, `search`, `browse`, `plan`.
- `watching` — eyes toward the side table; for `delegate`, with or without a helper's act.

`write`, `run`, `tool` and `work` keep today's `working` face; `think` keeps `thinking`; `question` draws
the existing `neutral` face. The faces are the second pull request of the slice
([§ 13](#13-the-build-in-small-pull-requests)); until it lands every act, `question` included, draws the
`working` face and the prop alone tells them apart. That pull request also gives `question` its `neutral`
face.

### 4.4 The 2-D floor

- `deskRects()` (`floor/desk-layout.js:439`) gains one rect, `act-prop`: **26 × 26 px with its left edge at
  x = 75**, its foot 8 px down the desk's top (y 158 to 184), where the mug
  stands. Computed for this plan from `deskRects()` over the shipped furniture box (440 × 276): `desk-props`
  spans x 6 to 74 and the monitor's frame x 102 to 198, so the free gap is 28 px. Re-print:
  `node -e "Promise.all([import('./server/public/js/floor/desk-layout.js'),import('./resources/characters/index.js'),import('./resources/floor/furniture-box.js')]).then(([L,C,B])=>{const r=L.deskRects(B.FURNITURE_BOX,{w:C.SCENE_W,h:C.SCENE_H});for(const k of ['desk-props','monitor-frame','desk-sprite','character'])console.log(k,JSON.stringify(r[k]))})"`.
  The character's rect (x 44 to 112) covers that gap, so the prop is drawn **in front of** the sitter's lower
  body. Seen with the padlock in it, over a fixture floor in both shipped themes: neither theme's desk props or monitor reach the gap,
  and the prop covers the sitter's paws and, on the lowest faces, the mouth.
- The scene emits one element of kind `act-prop` per desk that draws a prop; the painter draws it as two
  `<image>` elements and steps them on **the one 250 ms interval it already runs** for held loops
  (`floor/painter.js`, the `setInterval` in `paint()`) — the same list, no new timer. In row 14 the element
  names two props: the painter draws the helper act's two frames filling the rect, as it draws any act, and
  the folder's frame A as one more `<image>` at 0.4 over the rect's lower left corner; only the helper act's
  frames step. A prop whose desk has
  `motion: false`, or which is kept past its command ([§ 4.2](#42-minimum-display-time--the-act-dwell)), gets
  frame A only.
- **A dwell's end swaps the prop's two `href`s in place; it does not repaint.** Every `paint()` builds the
  whole SVG again and restarts the loop at tick 0 (`painter.js`: `paint()` clears the interval, and ends in
  `host.replaceChildren(svg)`). A repaint per dwell end, on a floor of sixteen busy desks, would be several
  full rebuilds a second. The painter gains one narrow entry, `swapProps(changes)`, which writes attributes on
  the prop nodes the last paint made. Dwell ends that fall in the same 250 ms tick are applied together, from
  one timer for the earliest end.
- **How a dwell's end reaches the painter.** The timer is the screen's (`floor/floor-screen.js`), and the
  screen holds no painter: the drawing belongs to `floor/floor-page.js`, behind a contract of four members
  (`paint`, `refresh`, `paintCab`, `cabTheme`; that file's header). `startFloorScreen()` gains an option,
  `swapProps`, which the page passes as a call on its drawing, and the contract gains the member. Both floor
  routes share that page, so the 3-D drawing (`floor3d/floor-paint.js`) and the list-only one a browser
  without WebGL gets (`floor3d/main.js`, `listOnly()`) answer it too, with an empty function until the 3-D
  acts are built. Without that a dwell's end on the 3-D route would call a member that is not there.
- The character's face comes from `poseFrames()` with the act's expression; the painter's cache key
  (`painter.js:396`) gains the expression.
- Under a `fold_lag` fade or a dimmed desk the prop takes the desk's own treatment, as the character does.

### 4.5 The 3-D floor

- New entries in `POSES` and two-pose clips in `CLIPS` (`resources/characters/creatures-3d.js:38`, `:77`):
  `read` (both arms forward and up, head down), `search` (one arm to the eye, head down), `browse` and `plan`
  (one arm forward, head down), `delegate` (head turned to the couch, one arm out; rows 14 and 15 alike:
  the helper's act changes the label and never the body); `write`, `run`, `tool`
  keep the `work` clip; `question` is one seated pose, facing out, with no clip. Each second pose differs by
  a few degrees on one bone, so the clip steps like typing does.
- `floor3d/clip-clock.js`'s `HELD_FORMS` (`:36`) maps A3 to the `work` clip; it reads the desk's act for the
  clip instead. Stepping, the per-seat offset and *"clip time is set, never accumulated"*
  (`TheThreeDFloorsClockIsSetNotAccumulatedTest`) are unchanged.
- The prop is a **label** beside the body, the z's class (`floor3d/body-paint.js:15-16`): one element per
  desk holding the prop's SVG, its two frames swapped by `data-frame` on the clock's step. In row 14 the one
  label holds the composed drawing, the helper's prop and the folder tab; it is still one label. It draws no
  canvas call. In the label cull (`floor3d/label-cull.js`) it has the lowest priority, so a name or a status
  is never hidden for it. **Not checked:** the cull's behaviour with one more label per desk, and the
  draw-call budget.

### 4.6 The waiting signal

`blocked` is the most practical thing on the floor, so it gets a shape that reads from across a room:

- **A pennant at the desk's right end**, a pole as tall as the monitor and a triangular pennant in the
  attention colour (`--state-blocked`). Shape, not colour alone, carries it.
- **Its rect is `pennant`: x 199, y 130, 12 wide and 46 high**, in `deskRects()`'s units. The free floor
  there is 14 px: the slab and the monitor's frame end at x 198 and the side table starts at x 212 (the command in
  [§ 4.4](#44-the-2-d-floor) prints `monitor-frame` and `side-table`). The pole stands a pixel past
  the slab's end, from the height of its top (y 176) to the monitor's top (y 130), a clamp at its foot. At whole-floor zoom that is about 7 px wide and 27 px high, so the
  pennant reads by its height and its colour and not by its width; whether that is enough from across a room
  is seen on the first real screenshot ([§ 12](#12-what-could-falsify-this-and-what-is-not-defended)).
  Every art document is clipped to its own rect, and none of those rects reaches the strip, so no theme's art
  has ink in it; AT-D3-20 accepts the rect (`ADeskPropIsDrawnTest`, `SeatFurnitureNeverOverlapsTest`).
- **It is drawn from the seat, not from the character.** The pennant stands whenever `isAsking(seat)` is true
  on a desk the client can confirm, whether or not the character is at the desk. This matters because a
  walker on a snack or restroom break walks home first when its seat turns `blocked`, and for the length of
  that walk `awayDesk()` draws the desk with `held: null`: no paw and no `!`. Tied to A7's drawing the
  pennant would be hidden exactly when the wait starts. The same holds for a seat that arrives already
  waiting, while its character walks in from the elevator (A1).
- **Its limit: the pennant is as reliable as `blocked`, and `blocked` clears early when the session has more
  than one command open.** The reporter records which command a request is about only when exactly one is
  open, and resolves a request that names no command when **any** command of the session completes
  (`openAttention()` and `grantOnClose()` in `fleet-reporter/fleet-reporter.js`). The server does the same
  for any `tool.end` of the session (`resolveOnSeatActivity()` and `SEAT_ACTIVITY_KINDS` in
  `server/app/Fold/Projector.php`). With a helper out the dispatch call is open beside
  the helper's own command, so a request rarely names its command, and the server's rule needs no name. So: two helpers out, one's command asks for permission, the other's finishes,
  and the seat returns to `working` while the first still waits. The pennant drops, and the desk can show
  row 14's moving prop over the waiting command. The same route exists without helpers, for two commands
  the agent started together. This plan does not work around it: the pennant, the alert, the wall screen,
  the notice board and the pet all read the one predicate, and the fix belongs to the reporter and the
  fold, on card#16008. **Not verified:** that the harness fires its permission hook for a helper's prompt
  under the parent's session; the reporter's code is keyed on the session and would open the request if it
  does.
- **Its motion rule.** While A7 holds the desk and motion is permitted, the pennant waves between its two
  frames on A7's 4-frame-a-second loop. On an away desk, under reduced motion, and wherever A7's loop is not
  running, it stands raised and still. Its presence is the claim; the wave adds nothing the still form
  lacks.
- On the 3-D floor the pennant is a label anchored at the desk's corner at monitor height, so it shows from
  every side of the orbit, where the raised paw does not.
- **One definition, in one shared module.** `server/public/js/wire/needs-person.js` was created by the
  practical half's first pull request and is on this tree. It exports `isAsking(seat)`
  (`render_state` is `blocked`), `isStuck(seat)` (`stalled`), `needsPerson(seat, confirmed)` (confirmed, and
  either), `needingPerson()`, `titleFor()` and `attentionTitle()`. This plan defines no predicate of its own and writes no tab
  title and no header count; the practical half is their only writer. What this plan's surfaces call:

  | Surface | Calls |
  |---|---|
  | the pennant, and A7's raised paw ([§ 4.6](#46-the-waiting-signal)) | `isAsking` |
  | the chime and notification ([§ 8](#8-slice-13--chime-and-browser-notification)) | `needsPerson` |
  | the wall screen's stay rule and banner ([§ 7](#7-slice-12--wall-screen-mode)) | `needsPerson` |
  | the notice board's first note ([§ 6.1](#61-the-notice-board)) | `needsPerson` |
  | the pet ([§ 5](#5-slice-10--idle-life)) | `needsPerson` |
  | the padlock ([§ 9](#9-two-more-ideas)) | `isStuck` |

  *Confirmed* is `FLOOR.md § 2.3` row 5's reading, `!client.readStatus(key).missing`
  (`wire/fleet-client.js`, `readStatus()`); an unconfirmed seat draws an empty chair and is announced
  nowhere.
- The bubble already says what was asked (`Asking: …`, `task-bubble.js:201-203`); this plan does not change
  its text.

A7's `§ 6.2` cells change to name the pennant; `animation-set.js`'s copy of those cells changes with them
(`TheAnimationSetIsTheDocumentsClosedSetTest` holds the two equal).

### 4.7 A turn finishes — the burst (A27)

- **Trigger:** a `seat.delta` this client applied whose `changed[]` contains both `render_state` and
  `activity`, with the old `render_state` `working`, the new one `idle`, and the new
  `activity.last_kind` equal to `turn.end`. Never a snapshot, a resync, a fetch or a reconnect (§ 6.5).
- **Why the second condition.** `working → idle` is not delivered on a clean turn end only: the sweeper
  reaches the same pair when it closes a call left open under a clean `turn.end`
  (`FLEET-STATE.md § 4.4`, the paragraph on the sweeper clearing *"the last fact standing"*, and `§ 4.6`'s
  orphan close). That delta comes minutes after the turn ended and carries no activity event, so the burst
  would celebrate nothing. `activity` changes with every activity event (`FLEET-STATE.md § 8.2.1`'s
  `activity.last_kind`), and `turn.end` is one (`§ 3.2`).
- **What it is:** a star and a few pieces of confetti over the desk for 8 loop frames (2 s), stepped, then
  gone. The sleeper is drawn at once, as today: the burst is drawn *over* the desk and is not a pose between
  two states, so the no-tween rule holds. On the 3-D floor it is a label over the desk.
- **Reduced motion:** a still star over the desk for the same 2 s, then gone — A19's form for a transient.
- **What it claims, exactly:** this agent's turn just ended and the seat is idle. It is not *a task was
  completed*: the wire has no such event ([§ 6.3](#63-what-the-board-cannot-say-today)). A turn that ends on
  an API error goes to `stalled`, and an interrupted or cleared one to `unknown`; neither bursts. **A turn
  that ends by asking its user a question in plain text does burst**, because the server cannot tell that
  ending from any other ([§ 14](#14-decisions-only-the-product-owner-can-make), note A).
  `§ 6.3`'s ban on a *finished* animation is on `open_calls` reaching 0, which this does not read.
- **Its absence means:** this page did not watch the seat's turn end.

### 4.8 Context filling — the in-tray

- **A static in-tray** in four levels from `context.used_pct`: under 50, no sheets; 50 to under 80, a few;
  80 to under 95, a pile with an amber tab; 95 and over, a teetering pile with a red tab. 80 is the lobby's
  existing attention line (`lobby-model.js:88`); 50 and 95 are chosen and go in `§ 12`.
- It is drawn from `contextGauge()`'s answer (`wire/context-gauge.js:33`), the one decision both existing
  gauges already share. **No sample: no tray at all**, never an empty one (AT-D3-14's rule that a null is
  never drawn as a zero).
- It changes only when a `context` delta is applied (A12's edge) and never moves between samples. Being
  static, its reduced form is itself. It encodes a delivered quantity in a static level, as the gauge bar
  does; it is not motion, so `§ 6.3`'s quantity bullet does not reach it.
- No sweat drop on the character: a mark at the head competes with the `!` and the `?`.
- **Where it stands is not settled.** There is no room on the desk: the slab's left third is the lamp's
  (`desk-props`, x 6 to 74) and the gap beside it is the act prop's
  ([§ 4.4](#44-the-2-d-floor)). The tray stands on the floor at the desk's left foot. Its rect was not
  computed for this plan; the slice's first step is to find one that AT-D3-20 accepts in both themes and
  that no label uses. If there is none, the slice is dropped rather than another rect shrunk: the context
  gauge already carries the number.

### 4.9 Tests, documents and proof

**Files** (per pull request in [§ 13](#13-the-build-in-small-pull-requests)): new `server/public/js/desk/work-act.js`
(the table, `ownTool(seat)`, `isHelperCall(action)`, `helperAct(seat)` and `workAct(seat)`; pure; it imports
`task-bubble.js`'s key set and nothing else); new `desk/act-dwell.js` (the prop keeper, pure, driven by a
frame count); `desk/desk-render.js` (the model's `act` and `helper_act` members; `monitor()` calls
`isHelperCall`); `floor/in-flight.js` (`awayDesk()` clears both); `floor/floor-screen.js` (the dwell's
timer and the `swapProps` option); `floor/floor-page.js` (passes it, and the renderer contract in its
header); `floor/desk-layout.js`, `floor/scene.js`, `floor/painter.js` (the prop and `swapProps()`);
`floor3d/floor-paint.js` and `floor3d/main.js` (an empty `swapProps` each);
`floor/floor-world.js`, `floor3d/clip-clock.js`, `floor3d/floor-labels.js`, `floor3d/body-paint.js` (3-D);
`resources/characters/creatures.js`, `creatures-3d.js`, `index.js`; new `resources/floor/acts.js`;
`docs/ATTRIBUTION.md`.

**Existing tests that change:**

- `tools/characters/selftest.mjs` section 7b. Its population is built from `DESK`'s poses plus
  `leaning-back` (`selftest.mjs`, the `posed` list), so a face reached only through an act would never be
  drawn by it. `work-act.js` exports the `(pose, glyph)` pairs its acts ask for and 7b adds them to `posed`.
- `Tests\Feature\Floor\TheSceneDrawsEveryDeskMemberTest` and `TheListViewRendersEveryDeskMemberTest`: a new
  desk member must be drawn or declared not drawn (`desk-layout.js:875`, `:908`). The scene draws `act` and
  `helper_act`; the list view declares both not drawn, because the list already prints the step in words and
  marks a helper's call on the monitor line.
- `TheAnimationSetIsTheDocumentsClosedSetTest` and `AnimationLogClassPopulationMatchesTheDocumentTest`
  (A7's cells; A27); `SeatFurnitureNeverOverlapsTest` (the new rects); `EveryStateIsLegibleWithoutMotionTest`
  (AT-D3-13: the still forms); `TheDrillDownDrawsTheDesksOwnMotionTest` if the panel's own desk draws the
  act; `tools/design/floor3d.browser.mjs`'s `labels` row; `tools/characters/sheet3d.browser.mjs --calls`
  must stay at one call a seat.

**New tests, each with a planted red:**

- `TheDeskActsOutItsStepTest` — every row of [§ 4.1](#41-the-act-table) from a fixture seat. Red when a
  finished step still answers its tool's act; red when a helper's open call (`agent_scope: 'subagent'`, or a
  non-null `parent_call_id`) is read as the agent's own tool; red when the main agent's still-open `Bash`
  beside a finished `Read` and an open helper answers `delegate`; red when a `blocked` seat answers an act;
  red when `AskUserQuestion` draws motion. The helper rows: a helper's open `Bash` answers `delegate` with
  `helper_act: 'run'`, by `agent_scope` alone and by `parent_call_id` alone; the dispatch call as `action`
  answers `delegate` with `helper_act: null`; a helper's own `Agent` call answers the same; the agent's open
  step beside a newer helper call answers the agent's own act and `helper_act: null`. Red when a helper's
  call is drawn without the folder (`act` other than `delegate`); red when the dispatch call's own tool is
  read as a helper's act. Over the `action` shapes listed in [§ 11](#11-the-population-each-slice-must-cover),
  `monitor()`'s `subagent_call` equals `isHelperCall(action)`; the red is the marker's old expression with
  one of its two tests removed.
- `TheActTableCoversTheBubblesToolsTest` — the two key sets equal in both directions, with no exception
  list; red on a tool planted in one.
- `APropIsKeptForItsDwellTest` — three acts inside one dwell draw the first prop then the third; a kept prop
  is still; three helper commands inside one dwell draw the first helper prop then the third, with the folder
  tab drawn throughout (the red: a keeper that compares `act` alone, sees `delegate` three times and never
  draws the third); a delta to `blocked` or `idle` inside a dwell leaves no prop on the desk; a snapshot draws the
  held prop at once; a dead feed draws the waiting prop and then nothing; a dwell's end calls `swapProps()`
  and not `paint()`; a dwell's end on the 3-D route throws nothing, with `floor3d/floor-paint.js`'s drawing
  (driven as `context-restore-probe.mjs` drives it) and with `floor3d/main.js` started where
  `getContext('webgl2')` answers `null` (the red for each: its `swapProps` removed).
- `TheDrawnPoseIsTheLoggedRowTest` — at every apply of a scripted run that crosses dwells, each desk's drawn
  pose and held row are the row the log holds open for that seat. Red when the pose is delayed with the
  prop.
- `AnAwayDeskDrawsNoActTest` — a working seat on a snack break draws an empty chair and no prop; a seat that
  turns `blocked` while its walker is at the snack corner draws the pennant, still, for the whole walk home,
  then the paw and `!` with it; a seat arriving `blocked` draws the pennant while A1's walker is still on its
  way in. Red when the pennant is taken from `held`.
- `ATurnThatFinishesBurstsOnceTest` — A27 on the delta; nothing on a snapshot carrying an idle seat; nothing
  on `unknown → idle`; nothing on `working → idle` whose `changed[]` lacks `activity` (the sweeper's close).

**`FLOOR.md` amendments** (each a diff in the pull request that builds it, never a new sibling document):

- a new `§ 6.9 The work acts` holding [§ 4.1](#41-the-act-table)'s table and [§ 4.2](#42-minimum-display-time--the-act-dwell)'s
  dwell — appended, so no existing ordinal citation moves;
- `§ 6.2`: A3's Animation and Reduced cells name the acts; A7's name the pennant; a new A27 row;
- `§ 6.3`'s tween bullet gains one sentence: a work prop may stand for its dwell after its command, and no
  pose or face is delayed;
- `§ 5.1`: the desk's render map gains the act prop, the pennant and the in-tray, with their source members,
  and rule 3 (the away desk) says the pennant stays and the act does not;
- `§ 5.6`, the null-render table, two cells the act table contradicts as they stand. The `step` cell says
  that with a null `step` *"no surface reads `action` in its place, because `action` may be a helper's
  call"*: the act prop does read `action` there, behind the own-tool tests and the helper test, and the cell
  names that one surface and those tests. The `action.agent_scope` cell says a null scope is *"Never
  defaulted to `main`"*: `ownTool` draws a call with a null scope and a null parent as the agent's own, as
  the step's own query does (`stepCall()` in `StateRecompute.php`), and the cell says so for the act prop
  alone; the monitor's marker keeps the rule as written. Both are changes to recorded rules and are the
  maintainer's to accept with the pull request that builds the acts;
- `§ 7.1`: the Desk column's `working` and `blocked` cells;
- `§ 10.4`: the two faces in the frame contract; `§ 10.1`: the new asset file;
- `§ 11`: a new acceptance test for the acts with its reds, under the next free number (AT-D3-39 is the burst's); `§ 12`: *Prop dwell* (8 frames), *Finish burst*
  (8 frames), *Act prop box* (26 px), *In-tray steps* (50, 80, 95); `§ 13`: one decision row per ruling
  taken from [§ 14](#14-decisions-only-the-product-owner-can-make); Appendix B: one row per pull request.

**How a builder proves it:** the node probes above, red first on each planted defect; then on the sandbox,
with a real seat, a screenshot of each act taken while the seat's bubble says the matching phrase, one of a
`blocked` desk at whole-floor zoom in 2-D and from behind in 3-D, one of a desk whose agent is on a break,
and one with `prefers-reduced-motion` emulated showing the same props still. Frame times with sixteen busy
desks are recorded before and after ([§ 10](#10-what-each-animation-costs)). Synthetic fixtures do not
replace that first real use.

---

## 5. Slice 10 — idle life

**What already covers it.** Coffee is A25. An idle agent is asleep at its desk by ruling (A6). So this slice
is three small additions, in the order they are worth building, and one refusal.

1. **The floor's pet, which points at whoever needs a person (A29, built: `FLOOR.md § 6.8`).** A new placeable furniture
   kind, `pet-bed`, beside the kinds card#12844 added (`FLOOR.md` Appendix B row 38): a small dog in a basket.
   - **At rest it does not move.** It lies curled in its bed, one drawing. Once a `§ 6.2` row draws the pet,
     any motion on it is claim-bearing by `§ 6.3`'s vocabulary test, so a resting *breathing* loop would be a
     claim with nothing behind it. There is none.
   - **While any confirmed seat of its room needs a person (`needsPerson`), it sits up, ears up, facing that
     desk, with a small `!`** — one more drawing, held for as long as the condition holds. With several, it
     faces a waiting seat before a stuck one, and the earliest `blocked_since` among the waiting, the order
     the roster uses. It never leaves the bed. Its reduced form is the same drawing. Absence means nobody in
     this room needs a person.
   - **A29 belongs to a room, not to a seat**, and that is new: `held()` keys every episode by a seat, and
     the side table's by `<seat key>~interns` (`wire/animation-set.js`, the `HOLDS` table and the comment on
     the side table's key). A29's episode is keyed `<install_id>~pet`, its condition is computed over the
     room's seats, and `HOLDS` gains that shape. `FLOOR.md § 6.2`'s *Trigger* column and whichever `§ 11`
     acceptance test holds *every held episode names a seat* are amended in the same change. Which test that
     is was not read for this plan; the builder finds it before writing the row, and stops if the log's
     consumers cannot carry a seatless held row (A17's `edge` rows already are seatless:
     `TheLobbySkyIsTheFloorsA17Test`, *"the heartbeat's seatless edge"*).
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
held by. The chat reads `idle` on both walkers; the pet reads the shared predicate; neither reads an inferred
state. `ACharacterVisitsTheSnackCornerTest` gains the chat's cases, with a red for a `working` walker
chatting.

---

## 6. Slice 11 — a lobby with life

### 6.1 The notice board

A cork board on the lobby's right wall, where the framed picture hangs today. The directory stands beside
the room, a column of plaques of its own (the owner's answer, [§ 2.6](#26-rulings-this-plan-must-not-re-open);
the practical half's § 9.3, option A), and the practical half's building line takes the wall board the
directory leaves. The notice board therefore shares the room with the building line and with nothing else,
and it is on a different wall. Each note is one fixed sentence completed from members the lobby
already holds for every seat (`lobby/lobby-model.js`); **a note with nothing to say is not pinned**, and the
board never says *all quiet*, for the plaque's own reason (`FLOOR.md § 4.1`'s attention line).

| Note | Reads | Sentence (invented example) | Pinned when |
|---|---|---|---|
| Needs a person | `needsPerson(seat, confirmed)`, `blocked_since`, `seat_id`, the floor's name | *bramble needs you — The Attic, since 14:31 (seat clock)*; for a stuck seat, *bramble is stuck — The Attic* | a confirmed seat is waiting or stuck; a waiting one first, the earliest by the seats' own claims, as `attention()` compares them (`lobby-model.js:409`) |
| Busiest desk | `render_state`, `subagents_open` | *juniper has 5 helpers at work — The Greenhouse* | a `working` seat has `subagents_open >= 2`; ties by key order |
| Longest running | `longest_open_call.started_received_at`, `.tool_name` | for `Agent` or `Task`: *moss has had a helper out for 41m — The Greenhouse*; for any other tool: *moss has had one command running for 12m — The Greenhouse* | a held seat has an open call at least 10 minutes old (`LONG_CALL_MS`, `lobby-model.js:90`); the age is server clock, by `§ 2.4`'s one function |
| Fullest context | `context.used_pct` | *thistle is at 91.2 % context — The Attic* | a seat is at or over 80 (`CONTEXT_ATTENTION_PCT`, `:88`) |
| Since this board opened | this client's own applied deltas | *since 09:12: 7 turns finished · 3 arrivals · 1 departure* | always, once one is counted |

- **The longest-running note is worded by the tool.** The server closes an ordinary open call 15 minutes
  after its start was received and a dispatch after 60 (`FLEET-STATE.md § 4.6`'s table). An ordinary command
  can therefore never read more than 15 minutes; anything longer is a helper, and the note says *helper*.
- The last note is the client's own narration (`FLOOR.md § 5.5`): a count of deltas **this page** applied
  (the finish burst's condition, [§ 4.7](#47-a-turn-finishes--the-burst-a27); A1's and A2's
  conditions), labelled with the time the page loaded, starting again on a reload. It is not a fact about
  the fleet and is worded so; it counts arrivals and departures and not agents, since one agent that comes and
  goes is counted each time.
- **One fact, one form:** the plaque's attention line already names what needs a look *per floor*, and the
  building line counts how many agents need a person. The board shows the building's single top item of each
  kind, by name. The practical half owns the plaque and the building line; if either comes to name the agent
  that needs a person, the first note is the one to drop.
- The board is HTML placed over the drawn room, so it is text a screen reader reads. It is placed by the
  lobby's one docking entry (`dockingEntry()` and `homeFor()` in `lobby/directory.js`), the entry that places
  the building line on the wall board once the directory has left it. Where that entry docks its boxes under
  the drawing — a room drawn too small for text — the notice board docks with them, under the room.
- **The room is narrower than it is today.** Beside the directory it takes 1.15 parts of the page's width to
  the directory's 0.85, and under 900 px the page is one column: the building line, the room, then the
  plaques (the practical half's § 9.3). The notice board's text scales with the room. **Measured on the
  lobby the directory pull request left:** the notes stand on the board from about 1,675 px of window, at 11 px
  of text at 1,920 px wide; at 1,400 px the entry docks them under the room at the page's own size. The rect and
  the bound are `FLOOR.md § 12`'s *Notice board dock width*.
- It does not move; it re-renders when the held seats change. While the feed is not live the board says
  *not live* in place of its notes, as the practical half's count does.

Files: `lobby/lobby-model.js` (a pure `headlines(seats, floors, nowMs, narration)`), new
`lobby/notice-board.js`, `lobby/building-scene.js` and `building-paint.js` (the board's frame in place of the
picture), `lobby/directory.js` (the docking entry places one more box), `lobby/main.js`. Tests:
`lobby-probe.mjs` cases per note with a red for a note pinned over nothing
and a red for an ordinary command worded as a helper; `TheLobbyNeverInventsACountTest` (AT-D3-15) extended so
the narration count is never read as the fleet's; `TheLobbyIsADrawnRoomTest`. `FLOOR.md § 4.1`'s element
table gains one row per note; `§ 5.5` gains the narration line.

### 6.2 Figures passing through (proposed A28)

**Nobody crosses the lobby unless a seat really arrived or left.** Invented passers-by stay refused
([§ 2.6](#26-rulings-this-plan-must-not-re-open)).

- **Trigger:** A1's and A2's own conditions (the `DELTA_ROWS` table in `wire/animation-set.js`), on a delta
  the lobby's client applied, for a seat on any floor. Arriving: the seat's creature walks from the front of
  the room to the elevator, the leaves open, it steps in. Leaving: the reverse.
- It walks in its own delivered species (`walkFrames()`, `index.js:59`), under a tag with its seat id and its
  floor's name, so the viewer learns who came or went and where.
- **A28 is the lobby's row only.** The lobby's animation set is built with `edgeRows: ['A17']`
  (`lobby/lobby-screen.js`, the `AnimationSet` constructor call) and that list becomes `['A17', 'A28']`. The
  floor page passes no list today, so it would log an A28 row for every arrival it already logs as A1; in
  the same change the floor screens pass the list of rows a floor draws, which is every row but A28.
- **At most three walkers at once.** A fourth while three are walking is **logged and not drawn**: its A28
  row is written with `motion: false`, the same form the row takes under reduced motion (the plaques' counts
  still change). The log stays the record of what was delivered; the cap is a drawing bound.
- Reduced motion: no walker; every A28 row is logged without motion and the since-this-board-opened note
  carries the fact.
- The lobby's elevator leaves move for a walk as the floor's do; the viewer's own ride is unchanged.
- `FLOOR.md § 6.2`'s A17 row says *"A17 is the lobby's one row"*; it is amended to name A28 beside it, and
  `§ 4.1` gains the walkers.

Files: `lobby/lobby-screen.js`, `floor/floor-screen.js` (its row list), `building-scene.js` (one floor path
and its scale), `building-paint.js`. Tests: a lobby probe replaying an arrival delta (one walker), a snapshot
(none), and four at once (three drawn, four logged). **`TheLobbySkyIsTheFloorsA17Test` changes:** it asserts
today that every row the lobby writes is A17 (*"A17 is its one row"*); that assertion becomes *A17 or A28*,
and its A17 cases stay as they are. This follows the amended sentence in `§ 6.2`; it is a change to what the
lobby may draw, which is why A28 is the owner's to approve
([decision 6](#14-decisions-only-the-product-owner-can-make)).

### 6.3 What the board cannot say today

*Tasks finished today* and *who finished most* need history the client does not hold. A task being
**completed** is not on the wire at all: the board integration records the card a seat holds now
(`seat_board_task`, `FLEET-STATE.md § 5`'s DDL), not that one was closed. What the store does record is every
change of `render_state`.

### 6.4 A later slice: the last 24 hours

A read-only `GET /api/fleet/headlines`, answering over the trailing 24 hours (a window, not *today*, so no
time zone enters):

- **turns finished**, in total and for the seat with the most: rows of `seat_state_transitions`
  (`FLEET-STATE.md § 5`) with `from_render_state = 'working'`, `to_render_state = 'idle'` and `at` in the
  window, grouped by seat. This count includes the sweeper's late closes that the floor's burst leaves out
  ([§ 4.7](#47-a-turn-finishes--the-burst-a27)); the table has no column to tell them apart, and the
  note says *about*;
- **requests a person answered**: `attention_requests` rows resolved in the window whose `resolution` is
  `granted`, `denied` or `human_input`. The other five values (`session_ended`, `timeout`, `server_ceiling`,
  `seat_left_live`, `seat_activity`) are a request ending without an answer and are not counted;
- **longest a request stayed open**: the greatest `waited_ms` among the same rows. It is worded *stayed
  open*, not *waited*: a request for an approved command stays open while that command runs, so the figure
  includes the command's own run time.

**Who may read it.** A signed-in browser only. The route is added to `FleetReadGate::SESSION_ONLY_ROUTES`
(`server/app/Http/Middleware/FleetReadGate.php`), beside the timeline and the building surface; without that
entry a machine `mzr_` token could read it, as it can the snapshot. It answers only aggregates of what a
signed-in user can already read seat by seat in the timeline.

**Which seats.** Seats not retired (`seats.retired_at IS NULL`); a retired seat's past turns are not on the
board.

**It stores nothing.** Both tables exist, are retained 14 days (`FLEET-STATE.md § 6.7`) and are indexed on
the column the query ranges over: `seat_state_transitions` has `ix_purge (at)` and `attention_requests` has
`ix_purge (resolved_at)` (both in `§ 5`'s DDL). The non-goal *"no roll-up table and no trend history"*
stands. It asks the reporter for nothing. The lobby fetches it on load and every five minutes.

Not verified, and gating this slice: the row volume a 24-hour range reads on the live store, and the query's
time there. The slice's builder measures both before the endpoint ships and states them in the change's note.
Wording is the owner's ([decision 8](#14-decisions-only-the-product-owner-can-make)): the honest noun is
*turns*, not *tasks*.

---

## 7. Slice 12 — wall-screen mode

A way to leave Mezzanine on a screen across the room. `?wall=1` on the lobby and on either floor page.

- **Hides** the header's nav, attention list and account menu, and the roster; and the zoom buttons, the
  camera hint, the *Desks* list and the signed-in footer. **Keeps** the floor's name, the health pill and
  the problem lines. The practical half's health line puts the feed's and the store's state in that pill,
  which is in the header, and in those lines, which are a list under it; so the header itself stays and
  three things in it are hidden. Type on
  the name plates, the status and the bubbles is set larger; where each size is set today was
  not read, and on the 2-D floor the fit zoom already scales the drawn type with the floor.
- **Fits the floor** to the screen on load and after every resize.
- **Tours by itself, and only while the feed is live.** After 30 s on a floor it goes to the next floor in
  the building's order (`floors()`, `lobby-model.js:212`) that draws at least one character. A building with
  one such floor never navigates. The 30 s step is taken only when the client's feed is in its normal mode
  with the stream connected (`client.feed.mode === 'normal'` and `client.feed.connected`,
  `wire/fleet-client.js`'s `feed` getter); in any other mode the screen stays where it is.
- **It never navigates to a page it has not just fetched.** Before each step the controller requests the
  target address itself and navigates only when the answer is a success that was not redirected (a redirect
  is the sign-in page). On anything else — a network error, a server error during a deploy, a redirect — it
  stays on the page it is on, shows *not live — retrying* beside the kept health pill, and tries again at the next
  step. The page it stays on can reconnect by itself; a browser error page cannot.
- **After a deploy.** A new version puts the client in `reload-required`, from which it re-opens nothing
  (`fleet-client.js`, `#reloadRequired`). An attended page says so and waits for a person. In wall mode
  nobody is there, so the controller fetches the page's own address every 30 s and reloads once that
  succeeds. This is wall mode only; an ordinary page is unchanged.
- **Signed out.** In `signed-out` the screen shows the sign-in prompt and does nothing else; see the last
  paragraph.
- **Stays where a person is needed.** The floor page already holds every seat of the building
  (`floor-screen.js:1223` groups `client.seats`, and `wire/fleet-client.js:22` reads one unscoped snapshot).
  If `needsPerson` is true of any confirmed seat, the tour visits only floors with such a seat, and with one
  such floor it stays there for as long as that lasts. A banner names the seat and the floor in large type
  — *bramble needs you* with `blocked_since`, or *bramble is stuck* (the mockup's section 2).
- **Leaving it:** any key or pointer movement shows an *Exit wall screen* control for 5 s; Escape exits.
- The tour is the page navigating itself to `/floor/{slug}?wall=1`, with no elevator ride (the ride answers
  a viewer's press, `FLOOR.md § 6.3`'s scoped exception, and nobody pressed). A navigation claims nothing
  about a seat, so it takes no `§ 6.2` row. Reduced motion changes nothing: it is already a cut.

Files: new `server/public/js/wire/wall-mode.js` — a pure `nextStop(floors, seats, confirmed, currentKey)`,
a pure `mayStep(feed)`, and a small controller taking `fetch` and `location` as parameters;
`floor/floor-page.js`, `floor3d/main.js`, `lobby/main.js` (read the parameter, start the controller); the
one linked stylesheet (`ThePageChromeIsOneLinkedStylesheetTest`); `partials/floor-page.blade.php` only for a
body class. Tests: a node probe over `nextStop()` — the order, skipping an empty floor, staying on the one
floor that needs a person, rotating among two, resuming the full tour when it clears — with a red for a tour
that leaves such a floor; over the controller — no step while the feed is `down`, `reconnecting` or
`backoff`; no navigation when the target's fetch fails, answers 502 or is redirected, and a retry at the next
step; a reload in `reload-required` only after its own fetch succeeds — each with its red;
`FloorPageWiringTest`, `Floor3dPageWiringTest`, `LobbyPageWiringTest`. `FLOOR.md § 4.4` (routes) gains the
parameter and `§ 4.5` the fit rule; `§ 9`'s F8 gains the wall screen's reload.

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

- **The switch** is a bell control, mounted in one `[data-person-alert]` element this pull request adds to
  `partials/attention.blade.php`, beside `#attention` and not inside it (that element is hidden while nobody
  needs a person, and the bell must always show). The partial is the header piece the lobby and both floor
  routes already include, and no admin view does
  (`grep -rn "partials.attention" server/resources/views` prints the three), so one element serves every
  live page and none that runs no live client. Its setting is kept in `localStorage` under `mezzanine.alerts` as
  `{"chime": bool, "notify": bool}` — the first use of browser storage in this client. Nothing about it is
  sent to the server. A `storage` event from another tab applies the new setting at once, so turning the
  bell off in one tab turns it off in all.
- **The trigger is a comparison of sets, not a message.** After each render of a live page the alert reads
  the page's own answer to *who needs a person* — `attentionNow()` in `floor/attention.js`, which each live page
  already calls once a paint for its tab title and header list — and computes a set from its `needing`: for
  a waiting seat the pair `(seat key, blocked_since)`, for a stuck one `(seat key, stalled_since)`, the stall's
  start, published for this (`FLEET-STATE.md § 8.2.1`). `needing` is
  already the confirmed seats for which `needsPerson` is true, in the one order every list uses.
  It alerts for every member the browser tab has not seen before,
  then records the set as seen. Members no longer in the set are forgotten, so a seat that stalls a second
  time alerts a second time. A wait that the server clears early ([§ 4.6](#46-the-waiting-signal), *its
  limit*) leaves the set like any other, and from then on nothing rings or shows for it: the alert knows what
  `blocked` knows.
- **Why not the delta.** The stream has no replay: a client that reconnects starts at the head and
  `Last-Event-ID` is never read (`server/app/Feed/FeedStream.php`, the header's cursor rules). After a
  deploy or a network drop the client reads a snapshot. A wait that started in that gap arrives in the
  snapshot and in no delta, so an alert keyed to deltas would never ring for it — the one case an alert
  exists for. Opening a desk has the same effect on that seat: the detail read replaces the held row with a
  newer version (`fleet-client.js`, `readSeatDetail()` → `#offerSeatBody()`), and the delta that follows is
  dropped as older. The set does not care how a seat's row arrived.
- **What is silent.** The first time a tab computes the set it records it without alerting: a person who
  opens the page can see who is waiting. The seen set is kept in `sessionStorage`, so a move to another
  floor, a wall-screen step or a reload in the same tab is not a first time and does not ring again for the
  same waits. While the picture is not current nothing is computed; the first render after it is current
  again compares against what was seen before the gap, so only what started in the gap rings. *Current* is
  `countShown(attention.picture)` (`wire/needs-person.js`): `attentionNow()`'s `picture` answering `live` or
  `polling`, the test the tab title's count uses. A page behind a proxy that buffers the stream
  has `feed.mode` `down` and reads a full snapshot every 10 s (`fleet-client.js`, `#presumeDead()` calling
  `#rerun()`); its floor is seconds old, its title counts the waiting agent, and the bell rings there too.
- **This is not an animation.** `FLOOR.md § 6.5` (*a snapshot never animates*) binds the animation set, whose
  rows claim that a change was watched. The alert claims only that a seat needs a person now and the tab had
  not yet said so. `FLOOR.md § 5.8` states that, so the rule is not read as broken.
- **The chime** is two short notes made with the Web Audio API in the page. There is no audio file, so no
  asset and no provenance row. **At most one chime in 10 s per browser**, however many seats start needing a
  person and however many tabs are open: the time of the last chime is kept in `localStorage`, and a tab
  that reads a time under 10 s old stays silent. A fleet-wide rate limit that stalls ten agents at once is
  one chime.
- **Which tab sounds.** Browsers suspend audio until a page has been clicked. Only a tab whose
  `AudioContext` is `running` competes to play: it takes the Web Lock `mezzanine-chime`, re-reads the last
  chime time inside it, and plays. A tab that cannot sound never takes the lock, so it cannot silence one
  that can. Where Web Locks are absent (they need a secure context; MDN, *Web Locks API*) the tab uses the
  shared time alone; two tabs can then chime together, which is one sound.
- **The notification** asks the browser's permission when the switch is turned on, never before. Its text is
  the seat id, the tier's words and the floor's name — *bramble needs you — The Attic* for a waiting seat,
  *bramble is stuck — The Attic* for a stuck one — and **never the command, its purpose, the error's text or
  the task title**, because a notification shows on a lock screen
  ([decision 10](#14-decisions-only-the-product-owner-can-make)). One notification per wait: its tag is the
  seat's key with the time of the wait, so two tabs show one and a second wait is never put silently in the place of
  the first (`FLOOR.md § 5.8`); activating it focuses the tab at that desk's address.
- **Where the floor's name and the desk's address come from.** From the list the header already shows.
  `attentionEntries(needing, floors, hrefOf)` in `floor/attention.js` answers one entry for each seat of
  `needing`, in the same order, with the desk's address (`href`) and a text of the seat and its floor; each
  live page already calls it with its composed floors — the floor page with `screen.floors()`, the lobby
  with `composedFloors(frame)` — and with its own route for a desk. The alert needs the floor's name by
  itself, so each entry gains one member, `floor`: the floor's name, or `null` where `href` is `null`. With
  no layout held both are `null`; the text is then the seat and the tier alone — *bramble needs you* — and
  activating the notification only focuses the tab. Nothing new is composed, and no page gains a `floors()`.
- **Degraded states are said, not hidden.** Audio suspended: *sound is off until you click this page*. A
  denied permission: *notifications are blocked in this browser*. Storage unavailable: the switch works for
  the page's life and says so. `new Notification()` throws a `TypeError` on nearly all mobile browsers
  (MDN, *Notification() constructor*); the call is wrapped, and where it throws the control reads *this
  browser cannot show notifications from a page* and the chime still works. No service worker is added for
  it.

Files: new `server/public/js/wire/person-alert.js` — pure `needingSet(needing)`,
`unseen(set, seen)`, `alertText(seat, floorName)`, and a controller taking the audio, notification, storage,
session-storage and lock objects as parameters so node can drive it. It imports `isAsking` and `countShown`
from `wire/needs-person.js` and `keyOf` from `wire/seat-key.js`, and nothing of the floor.
**One controller, fed where the title is fed.** `wire/live-page.js`'s `livePage()` builds the client and
reads the browser's globals for every live page; it constructs the controller and returns it as `alert`
beside `client` and `clock`. Each page already has one place where it computes `attentionNow()` and
`attentionEntries()` and writes the title — `paintAttention()` in `floor/floor-page.js`, and the lobby's
paint in `lobby/main.js` — and there it calls `alert.after(attention, entries)` with those two values. The
alert computes nothing the page has not, and reads no journal.
`floor/attention.js` (`attentionEntries()` gains `floor`); `partials/attention.blade.php` (the mount);
`server/tests/Feature/Floor/page-fetch-probe.mjs`, which shims the globals `livePage()` reads, gains the
new ones. Tests: a node probe with fakes —
the first computation alerts nothing; a seat that starts waiting in a delta alerts once; **a seat that starts
waiting between two snapshots, with no delta, alerts once**; a seat that starts waiting while the page
polls alerts once (the red: a gate on `mode === 'normal'`); a seat alerted while its entry's `floor` is `null`
is named without a floor; the same wait after a reload (seen set kept)
alerts nothing; a new `blocked_since` or `stalled_since` on the same seat alerts again; an unconfirmed seat alerts nothing; ten
seats stalling together chime once and notify ten times; two tabs, one with suspended audio, chime once from
the running one; the bell turned off in one tab silences the other; a throwing `Notification` leaves the
chime working; the text carries no purpose, descriptor or task title; the lobby and both floor routes each
serve exactly one `[data-person-alert]`, outside `#attention`, and `/admin` serves none (the reds: the
partial's include removed from one view; the element moved inside `#attention`) — each with its planted red;
`EveryModuleAPageLoadsIsVersionedTest`. `FLOOR.md` gains a short `§ 5.8` owning the alert's trigger, its
text, and the sentence that it is not an animation.

---

## 9. Two more ideas

The pet ([§ 5](#5-slice-10--idle-life)) is the first. The second:

**A stopped desk shows when the account is the reason.** `stalled` is head in hands, whatever the error, and
it always means the same thing to a viewer: the turn has **ended** on an API error, and the agent does
nothing more until it is prompted again, its session ends, or the seat leaves live
(`FLEET-STATE.md § 4.4`, the `stalled` exits). No error type clears by itself. Every stall is therefore the
shared *stuck* tier, on every surface that reads `needsPerson`.

One static prop adds a fact: a **padlock** on the desk when `api_error_type` (`desk/state-words.js:46-59`) is
`authentication_failed`, `billing_error`, `account_on_hold` or `oauth_org_not_allowed` — prompting the agent
again will not help until someone fixes the account. Nothing for the other types. It is static, so it needs
no row and its reduced form is itself. The grouping is a judgement about a published table and belongs in
`FLOOR.md § 7.6` beside it.

An earlier draft drew a rain cloud for rate limits and server errors, meaning *wait, it passes*. That was
wrong: the stall does not pass, and a viewer would wait for an agent that needs a prompt. It is withdrawn.

---

## 10. What each animation costs

Sixteen seats, each with interns, on a modest machine. Nothing below causes layout per frame.

| Animation | 2-D | 3-D | Per frame |
|---|---|---|---|
| Act prop | two `<image>` per desk, three in row 14 (the folder under a helper's prop), `href` swapped on the painter's existing 250 ms interval | one label element per desk, an attribute swapped on the clock's step | at most one attribute write per working desk, four times a second |
| Act face | three more cached frame documents per seat per face first drawn | the existing face atlas; a new clip of two poses | none beyond today's loop |
| Prop dwell | one timer for the earliest end; an end writes attributes on existing nodes (`swapProps()`), ends in one tick together. **Not a repaint**: a repaint rebuilds the whole SVG and restarts the loop ([§ 4.4](#44-the-2-d-floor)) | an attribute on the label | none between ends |
| Pennant | one `<image>`, its `href` stepped on the same interval | one label holding both frames, an attribute swapped on the clock's step | as the act prop |
| Finish burst | one group and a group a piece, stepped CSS animations over 2 s (transform and opacity), **pinned to its start** through the painter's existing pinning of motions in flight (`painter.js`, `pin()` and `pinEffects()`), so a repaint inside the 2 s continues it instead of restarting it | one label, the same CSS | none in script |
| In-tray, padlock | one static `<image>` | one static label | none |
| Pet | two static drawings, swapped when the condition changes | a part list in the room's merged furniture, swapped the same way | none |
| Lobby walkers | at most three, the floor's glide (`offset-path`) | — | compositor only |
| Notice board, wall mode, alerts | HTML, re-rendered on a held-seat change; the alert's set is one pass over the held seats per render | — | none |

**What the acts add to an existing cost.** Every applied delta already repaints the 2-D floor, and every
repaint rebuilds the SVG. The acts add elements to that rebuild — up to three images per working desk for the
prop and one for a pennant — and no repaint of their own. The helper rows add no request, no timer and no
wire member; they draw one more image on a desk that would have shown the folder alone, which was most
working desks in the first sample of [§ 13](#before-anything-is-built-measure-how-often-an-act-would-show).

**To be measured by the first slice's builder, before and after, and stated in its change's note:** frame
time and the time of one `paint()` on the sandbox with sixteen working desks each showing a prop, in 2-D, and
frame time in 3-D, where the label count per desk rises from five to six or seven. Whether
`tools/design/floor3d.browser.mjs` has a timing row was not read; if it has none, the builder records the
times by hand.

---

## 11. The population each slice must cover

| Population | Derived by |
|---|---|
| every `render_state` member | `node -e "import('./server/public/js/desk/desk-poses.js').then(m=>console.log(Object.keys(m.DESK)))"`, plus `retired`, and an unrecognised value (`§ 9` F9) |
| every tool the bubble names, and the open rest | the `STEP_PHRASES` command in [§ 4.1](#41-the-act-table); any other string is row 13 |
| every shape `action` takes on a working seat, for the helper rows | `null`; the agent's own call; the dispatch call (`Agent`, `Task`); a helper's call by `agent_scope` alone, by `parent_call_id` alone and by both; a helper's own dispatch. The member table of `FLEET-STATE.md § 8.2.1` gives the two labels' value sets, and `grep -n "agent_scope\|parent_call_id" server/app/Read/SeatObject.php` shows the two lines that publish them |
| every species, for the two faces | the `SPECIES_KEYS` command in [§ 2.3](#23-how-art-is-produced); selftest 7b walks it once the act faces are in its population |
| every way a desk is drawn without its character | `grep -n "awayDesk(" -r server/public/js` — the snack break, the restroom break, the walk home and A1's walk in |
| both renderers, and the drill-down panel's own desk | `grep -rln "deskModel(" server/public/js` |
| both themes, for every new rect and piece | `ls resources/floor/themes` |
| every live page, for the alert and wall mode | `grep -rln "livePage(" server/public/js` — the lobby and the floor page, which serves both floor routes |
| every feed mode, for the wall screen | `grep -o "#mode = '[a-z-]*'" server/public/js/wire/fleet-client.js | sort -u` |
| reduced motion, for every row above | `grep -rn "prefers-reduced-motion" server/public/js --include=*.js | grep -v vendor` — three reads, one per page |

Left out, on purpose: **interns do not act.** `subagents[]` carries a title, a type and working or idle, not
a tool (`FLEET-STATE.md § 8.2.1`), so an intern keeps its laptop. The newest helper's command is acted out on
the main desk instead ([§ 4.1](#41-the-act-table), row 14), from `action`. The desk list and the panel gain no act
text: they already print the step.

---

## 12. What could falsify this, and what is not defended

| Hazard | The check that catches it |
|---|---|
| A named act is rarely on the wire, so most desks show the folder alone, `work` or `think` | measured once: the agent's own tool was present in 229 of 1335 working moments, which is why the helper rows carry the slice. The third sample in [§ 13](#before-anything-is-built-measure-how-often-an-act-would-show), the first step of the first build, measures the helper rows with its decision rule |
| The prop is too small to read at whole-floor zoom, so the acts say nothing | the first real screenshot at fit zoom on a sixteen-seat floor; if it fails, the art is redrawn bolder inside the same 26 px before anything else is built |
| The pennant, about 7 px by 27 px at whole-floor zoom, does not read from across a room | the same screenshot of a `blocked` desk. There is no wider free strip beside the desk; if it fails, the pennant is redrawn taller, above the monitor, before the wall screen is built on it |
| The prop, drawn in front of the sitter, hides the character's body | the same screenshot, per species size |
| The folder tab, about 6 px at whole-floor zoom, is not seen, so a helper's prop reads as the agent's own | the first real screenshot at fit zoom, of a desk in row 14 beside one in row 10. The `watching` face is the second cue and is the second pull request's. If neither reads, row 14 is drawn as row 15 until one does: the floor then says less, and nothing false |
| A helper's prop is nearly always the terminal card, so row 14 says only *a helper is running a command* | the two samples in [§ 13](#before-anything-is-built-measure-how-often-an-act-would-show). The one seat measured for this plan shows exactly that; the fleet sample and the owner decide |
| A viewer who sees the tab still reads the helper's prop as the agent's own work | the same two desks, shown to someone who has not read this plan |
| The bubble says the agent's last command while the folder shows a helper's | by design ([§ 4.1](#41-the-act-table)); the same screenshot |
| A command waiting for a person is drawn as busy: with two commands open in a session, one finishing clears `blocked` while the other still waits, the pennant drops and row 14 can show a moving prop | not caught by anything in this plan. The route and the code are in [§ 4.6](#46-the-waiting-signal); the fix is card#16008's, in the reporter and the fold. Until it lands every waiting signal here under-reports in that case |
| A helper that outlives its dispatch call's 60 minutes flickers between row 14 and a leaning-back or `unknown` desk in the gaps between its commands | the second sample counts it: 21316 of 63614 helper-command moments had no dispatch open. Seen on a real floor in the first screenshot of a long-running helper. The bound is the server's; the desk draws what it is given |
| Rows 14 and 15 are drawn over an agent that is not waiting: helpers run in the background, a person prompts, and the agent is writing its reply with a call still open, so row 5 cannot match | the second sample: the main turn was open in 5009 of 70370 waiting moments, which is this case and an agent waiting inside a foreground dispatch together. The wire does not separate them; the `watching` face is then wrong for the first |
| A kept prop disagrees with the bubble long enough to confuse |
| A reporter that sends no `step` at all | row 16 draws today's render, or rows 14 and 15 a helper's; nothing breaks |
| The act slot overlaps a theme's desk art | AT-D3-20, both themes |
| A pose is delayed with its prop | `TheDrawnPoseIsTheLoggedRowTest` |
| A wait that starts while the stream is down never rings | the probe's two-snapshots case |
| The bell is silent on a page that is polling behind a buffering proxy | the probe's polling case |
| A dwell's end on the 3-D route calls a member its drawing lacks | `APropIsKeptForItsDwellTest`'s two 3-D cases, one for each drawing |
| The chime rings again for the same wait after a reload or a floor change | the probe's seen-set case |
| Two definitions of *needs a person* drift | there is one module; a grep in review for `=== 'blocked'` and `=== 'stalled'` outside `wire/needs-person.js` and the desk's pose map |
| The wall screen strands itself on an error page | the controller probe's failed-fetch cases |

Deliberately not defended:

- **A tool renamed by the harness.** It falls to row 13 and the bubble's *Using a tool*; both tables then
  gain the name together.
- **The agent's own older command hidden under a helper's newer one.** `ownTool` finds the agent's own
  open call through `step.open` or through `action`. When the agent's newest command has finished, an older
  one of its own is still open and a helper has since started a command, `action` is the helper's and the
  desk shows row 14. The wire names one open call; the agent's older one is not on it. The monitor shows
  the helper's call there too, with its marker.
- **A seat `blocked` for a reason that is not a person.** The server's judgement
  (`FLEET-STATE.md § 4.4`); the floor follows it.
- **A viewer who changes reduced motion mid-page.** Read once per page by rule (`FLOOR.md § 6.4`).
- **Two browsers both chiming.** Per browser by design.
- **A seat that stops being stuck and is stuck again while the tab's stream is down.** The set holds a stuck
  seat by its key alone (the wire carries no start time for a stall), so the second stall is not told from
  the first and does not ring. It needs two stalls inside one gap; the roster and the pennant-free desk
  still show it.
- **A wall screen whose target answers a success and then fails to load.** The fetch and the navigation are
  two requests. The gap is a fraction of a second; a server that dies inside it leaves an error page until a
  person reloads.

---

## 13. The build, in small pull requests

Each is one builder and one review. Nothing here merges code that nothing draws.

### Before anything is built: measure how often an act would show

The acts are worth building only if real seats spend real time with a named act on the wire. Three
measurements answer that. Two are taken; the third is the first step of pull request 1.

#### The first sample — taken, and why the helper rows exist

On 2026-12-28, 07:10Z to 07:30Z, the seat ran this section's earlier script against the sandbox: one snapshot
every five seconds, 240 of them. Its counts, as recorded on card#15935:

| Count | Value |
|---|---|
| `samples`, `failed` | 240, 0 |
| `working` (working seats, summed over the samples) | 1335 |
| `think` | 64 |
| `step_open` + `own_action` (the agent's own tool present) | 208 + 21 = 229 |
| `delegate` (no own tool, a helper out) | 1042 |
| `work` | 0 |
| `step_in_open_turn` | 429 |

The rule then asked for an own tool in a quarter of `working`; it was present in 229 of 1335. Its fallback,
keeping the turn's last prop while `step.turn_open`, asked for half; `step_in_open_turn` was 429 of 1335.
Neither held, so **the agent's own acts alone do not carry the slice, and the turn-keyed prop is not built.**
1042 of 1335 working moments were a seat waiting on helpers. A one-minute follow-up (12 snapshots) found a
helper's command on the wire in 40 of 41 such moments, and every one it saw was `Bash`.

The product owner then answered that the desk acts out its newest helper's command
([§ 2.6](#26-rulings-this-plan-must-not-re-open)). Rows 14 and 15 of [§ 4.1](#41-the-act-table) are that
answer. What remained unmeasured was how varied helpers' commands are over more than a minute.

#### The second sample — taken for this plan: one seat's helpers over eight days

**Source.** A reporter's spool on the host of the seat it reports for: `<spool_dir>/<UTC hour>.jsonl`, one
file an hour (`EVENT-SCHEMA.md § 11.1`). Each line holds one event; a `tool.start` carries `tool_name`,
`agent_scope` and `parent_call_id`, the labels the fold stores and `action` publishes. It is read-only, needs
no token and no request, and prints counts and act names only.

Save as `helper-variety.py` in a scratch folder:

```python
import glob, json, os, sys
from collections import Counter
from datetime import datetime, timedelta

ACT = {'Edit': 'write', 'Write': 'write', 'Read': 'read', 'Grep': 'search', 'Glob': 'search',
       'WebFetch': 'browse', 'WebSearch': 'browse', 'Bash': 'run', 'TodoWrite': 'plan',
       'TaskCreate': 'plan', 'TaskUpdate': 'plan', 'TaskList': 'plan', 'AskUserQuestion': 'question'}
DISPATCH = ('Agent', 'Task')
KINDS = ('tool.start', 'tool.end', 'turn.start', 'turn.end')
HOUR = timedelta(minutes=60)
when = lambda text: datetime.fromisoformat(text.replace('Z', '+00:00'))
buckets = sorted(glob.glob(os.path.join(sys.argv[1], '[0-9]*.jsonl')))
seats, t, held, started = {}, Counter(), Counter(), Counter()
for path in buckets:
    for line in open(path, encoding='utf-8'):
        try:
            e = json.loads(line)['e']
            if e['kind'] in KINDS:
                seats.setdefault((e['install_id'], e['seat_id']), []).append(
                    (when(e['event_time']), e['kind'], e.get('data') or {}, e.get('session_id')))
        except (ValueError, KeyError, TypeError):
            t['unreadable_lines'] += 1
for events in seats.values():
    events.sort(key=lambda x: x[0])
    opened, turns, begun, i, tick = {}, set(), {}, 0, events[0][0]
    while tick <= events[-1][0]:
        while i < len(events) and events[i][0] <= tick:
            at, kind, d, session = events[i]
            i += 1
            if kind == 'turn.start':
                turns.add(session)
            elif kind == 'turn.end':
                turns.discard(session)
            elif kind == 'tool.end':
                opened.pop(d.get('call_id'), None)
                if at - begun.pop(d.get('call_id'), at) > HOUR:
                    t['dispatches_over_60_min'] += 1
            else:
                helper = d.get('agent_scope') == 'subagent' or d.get('parent_call_id') is not None
                opened[d['call_id']] = (at, d['tool_name'], helper)
                if helper and d['tool_name'] not in DISPATCH:
                    started[ACT.get(d['tool_name'], 'tool')] += 1
                elif not helper and d['tool_name'] in DISPATCH:
                    t['dispatches'] += 1
                    begun[d['call_id']] = at
        for call in [c for c, (at, tool, _) in opened.items()
                     if tick - at > (HOUR if tool in DISPATCH else timedelta(minutes=15))]:
            del opened[call]
            t['closed_by_ceiling'] += 1
        tick += timedelta(seconds=5)
        if not opened:
            continue
        if any(not helper and tool not in DISPATCH for _, tool, helper in opened.values()):
            t['own_command_open'] += 1
            continue
        t['waiting_on_helpers'] += 1
        t['waiting_with_a_turn_open'] += 1 if turns else 0
        at, tool, helper = max(opened.values(), key=lambda v: v[0])
        if helper and tool not in DISPATCH:
            t['helper_tool'] += 1
            held[ACT.get(tool, 'tool')] += 1
            if not any(tool in DISPATCH and not helper for _, tool, helper in opened.values()):
                t['helper_tool_with_no_dispatch_open'] += 1
        else:
            t['helper_none'] += 1
    t['dispatches_over_60_min'] += sum(1 for at in begun.values() if events[-1][0] - at > HOUR)
print(json.dumps({'first': os.path.basename(buckets[0]), 'last': os.path.basename(buckets[-1]),
                  'seats': len(seats), **t, 'helper_acts': dict(held.most_common()),
                  'helper_commands_started': dict(started.most_common())}))
```

```
python3 helper-variety.py <spool_dir>
```

It replays the seat's calls and turns and, every five seconds of the span, asks what rows 14 and 15 ask: with no
command of the agent's own open, is the newest open call a helper's command, and which act is it. A folder
holding no bucket ends in an error, never in a row of zeros.

**Its result**, run on 2026-12-28 on the host this plan was written on, over the buckets `2026122017` to
`2026122817` (the last one still being written, so a re-run prints slightly more):

| Count | Value |
|---|---|
| `seats` | 1 |
| `waiting_on_helpers` (five-second moments) | 70370 |
| `helper_tool` — a helper's command is the newest open call | 63614 |
| `helper_tool_with_no_dispatch_open` — of those, with no dispatch call open | 21316 |
| `helper_none` — the dispatch call is the newest | 6756 |
| `waiting_with_a_turn_open` | 5009 |
| `own_command_open` | 7279 |
| `dispatches`, `dispatches_over_60_min` | 450, 52 |
| `closed_by_ceiling` | 107 |
| `helper_acts` | `run` 63221, `read` 296, `write` 52, `browse` 24, `tool` 21 |
| `helper_commands_started` | `run` 16772, `read` 1023, `write` 308, `tool` 64, `browse` 26 |

Read plainly:

- **A helper's command is on the wire nine times in ten** (63614 of 70370) while this seat waits on helpers.
  Row 14 would show far more often than row 15.
- **There is almost no variety.** The helper's prop would be the terminal card in 63221 of 63614 such
  moments. Helpers on this seat start a `Bash` command 16772 times in 18193, and a `Bash` command stays open
  far longer than a `Read`. No helper on this seat called `Grep` or `Glob` in the eight days.
- On this seat, then, row 14 tells a viewer one thing row 15 does not: *a helper is running a command now*
  (the card and its turning cog) against *the helpers are between commands* (the folder alone).
- **Helpers outlive their dispatch call.** 52 of 450 dispatches ran past the 60 minutes at which the server
  closes one, and a third of the helper-command moments (21316 of 63614) had no dispatch open. Row 14 keeps
  showing there because it reads the helper's call; row 15 cannot
  ([§ 4.1](#41-the-act-table), the case table).
- **The agent's own turn was open in 5009 of the 70370 waiting moments.** The other moments are helpers
  running after the agent's turn ended.

**What this sample is not.** It is one seat, the one this plan was written on, whose helpers are given few
tools besides the shell. It is the reporter's view and not the fold's: a close is taken from `tool.end`, and
a call with none is closed at the server's own ceilings (15 minutes, 60 for a dispatch; 107 calls). It knows
no `render_state`, so moments the seat spent `blocked` are counted as waiting. `own_command_open` is any
command of the agent's own, which is a little wider than rows 6 to 13.

#### The third sample — the first step of pull request 1: an hour of the whole fleet

The builder of pull request 1 runs this before writing anything. It is read-only: one snapshot request every
five seconds for an hour, the request a page load makes. It prints nine counts and act names, and nothing
from any seat. It needs a `fleet_read` token (`php artisan mezzanine:feed-token:issue`, on the server) saved
in a file; the token is read from the file and is never printed or passed on a command line. It is run with
that token and not with a signed-in browser's session, and nothing that wraps it may log a request's headers.

Save as `act-rate.mjs` in a scratch folder:

```js
import { readFileSync } from 'node:fs';
const url = `${process.env.MZ_URL}/api/fleet/snapshot`;
const token = readFileSync(process.env.MZ_READ_TOKEN_FILE, 'utf8').trim();
const samples = Number(process.env.SAMPLES ?? 720), everyMs = Number(process.env.EVERY_MS ?? 5000);
const ACT = { Edit: 'write', Write: 'write', Read: 'read', Grep: 'search', Glob: 'search', WebFetch: 'browse', WebSearch: 'browse', Bash: 'run', TodoWrite: 'plan', TaskCreate: 'plan', TaskUpdate: 'plan', TaskList: 'plan', AskUserQuestion: 'question' };
const t = { samples: 0, failed: 0, working: 0, think: 0, step_open: 0, own_action: 0, helper_tool: 0, helper_none: 0, work: 0, helper_acts: {} };
const dispatch = (a) => ['Agent', 'Task'].includes(a.tool_name);
const helpers = (a) => a.agent_scope === 'subagent' || (a.parent_call_id ?? null) !== null;
for (let i = 0; i < samples; i++) {
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const body = await r.json();
    t.samples++;
    for (const s of body.installs.flatMap((x) => x.seats)) {
      if (s.render_state !== 'working') continue;
      t.working++;
      const a = s.action ?? null;
      if (s.open_calls === 0 && s.open_turn === true) t.think++;
      else if (s.step?.open === true) t.step_open++;
      else if (a !== null && !helpers(a) && !dispatch(a)) t.own_action++;
      else if (a !== null && helpers(a) && !dispatch(a)) {
        t.helper_tool++;
        const act = Object.hasOwn(ACT, a.tool_name) ? ACT[a.tool_name] : 'tool';
        t.helper_acts[act] = (t.helper_acts[act] ?? 0) + 1;
      } else if (s.subagents_open >= 1) t.helper_none++;
      else t.work++;
    }
  } catch (e) { t.failed++; console.error(`sample ${i}: ${e.message}`); }
  if (i < samples - 1) await new Promise((done) => setTimeout(done, everyMs));
}
console.log(JSON.stringify(t));
```

Run it while agents are at work:

```
MZ_URL=https://<the sandbox host> MZ_READ_TOKEN_FILE=<path to the token file> node act-rate.mjs
```

Each working seat in each sample lands in exactly one of `think`, `step_open`, `own_action`, `helper_tool`,
`helper_none`, `work`, in the act table's own order; `helper_acts` splits `helper_tool` by act. **Tested for
this plan** against a local stand-in server with eleven fixture seats, ten of them working, one for each
branch and for each way a call is a helper's: it sorted them as the table does and counted a refused token
as a failed sample. **It was not run against the sandbox**; this sample's figures do not exist yet.

**The decision rule**, with thresholds chosen for this plan and not derived:

- The run counts only if `failed` is 0, `working` is at least 1500 and `helper_tool + helper_none` is at
  least 500; otherwise run it again at a busier hour. An empty result is not a pass.
- **Presence.** The acts are built when `step_open + own_action + helper_tool` is at least a quarter of
  `working`: a viewer glancing at a working desk sees a named act at least one time in four. The first
  sample's figures put this near nine in ten, on an estimate from 41 moments.
- **The helper rows stop** when `helper_tool` is under a quarter of `helper_tool + helper_none`: the wire
  then seldom carries a helper's command, and row 14 would rarely show. What happens next reads **this
  run's** own figures, not the first sample's. If `step_open + own_action` alone is at least a quarter of
  `working`, pull requests 1, 2 and 3 are built without row 14: a helper's call is drawn as row 15, the
  folder alone, and `helper_act` is not added. If it is under a quarter, pull requests 1, 2 and 3 stop and
  the figures go to the owner.
- **Variety.** Take the largest count in `helper_acts` as a share of `helper_tool`. Under nine tenths,
  helpers' commands are varied enough for the helper's prop to tell a viewer something from desk to desk,
  and pull request 1 is built as designed. At nine tenths or over the floor's commonest working picture
  becomes a terminal card with a folder tab, as the second sample already shows for one seat (63221 of
  63614). Whether that is the entertaining floor the owner asked for is the owner's to say, and **the seat
  put that question to the owner on 2026-12-28 with the one seat's figures**
  ([§ 14](#14-decisions-only-the-product-owner-can-make), note E). The builder reads the answer on the card
  before applying this bullet. An answer to build stands whatever this run's share is, and the run's figures
  are added to the card. With no answer yet, a share of nine tenths or over stops the build until there is
  one.
- **Whatever stops, only pull requests 1, 2 and 3 stop.** The pennant (4), the person alert (5), the finish
  burst (6), the in-tray (7) and the padlock (13) use no act and read nothing this section measures
  ([the order](#the-order) says what each of them needs instead).

### The order

The last column names the other half's pull requests by what they do, with that plan's own number
(*its 4*) beside the name. Where both halves edit a file and neither needs the other merged, whichever
pull request is open second rebases; the practical plan's § 14 holds the table of those files.

| # | Pull request | Needs | Against the practical half |
|---|---|---|---|
| 1 | **The work acts on the 2-D floor:** the act table with its helper rows (`desk/work-act.js`), the model's `act` and `helper_act`, `awayDesk()`, the prop dwell, `resources/floor/acts.js` with its provenance row, the act slot and the helper form composed in it, `swapProps()`, `FLOOR.md § 6.9`, the tests of [§ 4.9](#49-tests-documents-and-proof) but the pennant's and the burst's. Every act draws today's `working` face | the third sample above, run as this pull request's first step, and its rule met | its *readable desks* pull request (its 5) has merged, so this one is written on it. That plan's § 6.7 names `floor/floor-page.js` and the page partial for the agent card (its 6); a review of this plan reports that its build also edits `floor/desk-layout.js` and `desk/desk-render.js`, which is not on this tree. Read the open pull requests' file lists before starting; whichever is open second rebases. The same review reports that the agent card moves the `THINKING` pose from `desk/desk-render.js` to `desk/desk-poses.js`; at `17c8b675` it is in `desk-render.js`, and this pull request reads it from wherever it then is. It needs none of the practical half's open pull requests merged |
| 2 | The two faces, `reading` and `watching`, and selftest 7b's population; `question` changes from the `working` face to `neutral` | 1 | parallel: character generator files only |
| 3 | The acts on the 3-D floor: poses, clips, the prop label with its helper form, and the body of the 3-D drawing's `swapProps()` | 1 | touches `floor3d/floor-labels.js`, which *readable desks* changed: written on it |
| 4 | The pennant, both floors, on the away desk too | `wire/needs-person.js`, which is merged; its rect ([§ 4.6](#46-the-waiting-signal)) accepted by AT-D3-20 in both themes. **Not pull request 1** (below) | touches `desk/desk-render.js`, `floor/desk-layout.js`, `floor3d/floor-labels.js`: written on *readable desks*. That plan's § 6.7 names `floor/floor-page.js` and the page partial for the agent card (its 6); a review of this plan reports that its build also edits `floor/desk-layout.js` and `desk/desk-render.js`, which is not on this tree. Read the open pull requests' file lists before starting; whichever is open second rebases |
| 5 | The person alert: `wire/person-alert.js`, the bell and its `[data-person-alert]` mount | `wire/needs-person.js`, `floor/attention.js` and the page shell, all merged | it edits `floor/floor-page.js`, which the agent card (its 6) also edits, and `partials/attention.blade.php`, `floor/attention.js`, `lobby/main.js` and `wire/live-page.js`; the practical half's lobby pull request (its 7) edits `lobby/main.js` and `dashboard.blade.php`, where the partial is included. Whichever is open second rebases |
| 6 | The finish burst, A27. **Built** | nothing of this plan's or the other's | parallel; it shares `floor/scene.js` and `floor/painter.js` with 1 and 4: whichever is open second rebases |
| 7 | The context in-tray | a rect found first ([§ 4.8](#48-context-filling--the-in-tray)). **Not pull request 1** (below) | it edits `floor/desk-layout.js` and `desk/desk-render.js`, as 1, 4 and 13 do: that plan's § 6.7 names `floor/floor-page.js` and the page partial for the agent card (its 6); a review of this plan reports that its build also edits `floor/desk-layout.js` and `desk/desk-render.js`, which is not on this tree. Read the open pull requests' file lists before starting; whichever is open second rebases. Check with the panel's owner that the gauge keeps its place |
| 8 | Wall-screen mode | the practical half's shell, roster and lobby health line (its 2, 4 and 7) merged | **after them** |
| 9 | The lobby notice board | the practical half's lobby building line and health line (its 7) and its lobby directory beside the room (its 8), both merged | **after its 7 and its 8.** The owner has chosen the directory beside the room, so its 8 is built; the notice board is placed on the room that pull request leaves and shares `lobby/directory.js`'s docking entry with it |
| 10 | Lobby walkers, A28 | 9 | parallel |
| 11 | `GET /api/fleet/headlines` and the board's 24-hour note | 9; the measurements in [§ 6.4](#64-a-later-slice-the-last-24-hours) | parallel |
| 12 | The pet, A29 | 4 | parallel |
| 13 | The padlock on an account stall | `wire/needs-person.js`, which is merged; the `act-prop` rect, which it adds to `deskRects()` if 1 has not (the slot is free on a `stalled` desk: an act is drawn only on a `working` one). **Not pull request 1** (below) | not parallel with 1, 4 or 7: it edits `floor/desk-layout.js`, `desk/desk-render.js`, `floor/scene.js` and `floor/painter.js` with them, and needs the same desk-prop plumbing. Whichever is open second rebases |
| 14 | The snack-corner chat | — | parallel |

If pull request 1 proves too large for one review, the cut is by renderer and by art, never by leaving a
member undrawn: it already leaves the faces to 2 and the 3-D floor to 3. Until 3 lands the 3-D floor draws
today's working pose for every act, which is what it draws now.

**What the helper decision changes, and what it leaves alone.** It changes pull requests 1 and 3 and nothing
else: 1 gains rows 14 and 15, the `helper_act` member and the composed slot; 3 gains the composed label. Pull
request 2 is unchanged (`watching` was already `delegate`'s face) and still waits for 1.

**What can be built now, before the third sample is run:**

| Pull request | Why it does not wait | What it must bring if it is built before 1 |
|---|---|---|
| 5, the person alert with its bell | it reads `attentionNow()` and `attentionEntries()`, which the header's list already runs on; `grep -n "^export function" server/public/js/floor/attention.js` prints both, and `grep -rn "partials.attention" server/resources/views` prints the three views its mount reaches | nothing |
| 4, the pennant | it reads `isAsking` and draws from the seat, not from an act | its rect in `deskRects()`; and the desk-prop plumbing: `resources/floor/acts.js` holding its own drawing, that file's provenance row, the scene's element for a prop on a desk and the painter's one `<image>` for it, stepped through the drawing's frames. Pull request 1 then adds its props to that file and reuses the element. The pennant's cases of `AnAwayDeskDrawsNoActTest` are that test's first cases |
| 6, the finish burst | its trigger is a delta's `changed[]` and its drawing is a group over the desk | nothing |
| 7, the in-tray | it reads `contextGauge()` | its drawing in `resources/floor/acts.js`, creating the file and its provenance row if 4 has not; and its rect, which is still to be found |
| 13, the padlock | it reads `isStuck` and `api_error_type` | the same file and row, on the same terms; the `act-prop` rect, which is the act table's slot and is empty on a `stalled` desk; and the scene's element for a still prop there |

The first of 4, 7 and 13 to be built creates `resources/floor/acts.js`; the others and pull request 1 extend
it and refresh its hash. This table corrects the *Needs* column as it stood, which named pull request 1 for
each of them only because 1 was to be built first and would have created that file.

Each of them still rests on its own answer in [§ 14](#14-decisions-only-the-product-owner-can-make) where it
has one (the burst on decision 5, the alert's text on decision 10); the helper decision answers none of
those.

**What waits:** 1, 2 and 3 for the third sample; 8 for the practical half's lobby pull request (its 7);
9, 10 and 11 for its 7 and its lobby directory (its 8); 12 for 4. Pull request 14 waits for nothing.

### Brief 1 — the work acts on the 2-D floor

> Build the work acts on the 2-D floor for card#15935, from `docs/design/plan-15935-delight.md § 4.1` to
> `§ 4.4` and `§ 4.9`.
>
> **First, before you write anything, take the third sample of the plan's § 13** (*the first step of pull
> request 1*): save its `act-rate.mjs` to a scratch folder and run it for its hour against the sandbox with a
> `fleet_read` token read from a file. Never print the token, never run it with a browser session, and log no
> request headers. Report the counts it prints, then apply the section's decision rule as written. If the run
> does not count, run it again at a busier hour. Where the rule says *stop*, **stop and report the counts:
> build nothing.** Where it says the helper rows stop and the agent's own acts still pass, build without
> `helper_act` and draw a helper's call as the folder alone. For the variety bullet, first read on the card
> whether the product owner has answered the question put on 2026-12-28 (the terminal card with its folder
> tab on most working desks, or the folder alone): an answer decides it; with none, a share of nine tenths
> or more is a stop.
>
> **The table.** New `server/public/js/desk/work-act.js`, pure, no DOM, no timer, no clock. Export
> `ACT_OF_TOOL` (a frozen map from every key of `STEP_PHRASES` to its act: `Edit`, `Write` → `write`; `Read`
> → `read`; `Grep`, `Glob` → `search`; `WebFetch`, `WebSearch` → `browse`; `Bash` → `run`; the four task
> tools → `plan`; `AskUserQuestion` → `question`), `ANY_OTHER_ACT` (`'tool'`), `ownTool(seat)`,
> `isHelperCall(action)`, `helperAct(seat)` and `workAct(seat)`. `ownTool` returns `step.tool_name` when
> `seat.step?.open === true`; else
> `action.tool_name` when `action` is non-null, `action.agent_scope !== 'subagent'`,
> `action.parent_call_id` is null or absent, and the tool is neither `Agent` nor `Task`; else `null`.
> `workAct` returns `null` unless `render_state === 'working'`; then `think` when
> `open_calls === 0 && open_turn === true`; else the own tool's act; else `delegate` when a helper's command
> is open or `subagents_open` is an integer of at least 1; else `work`.
> `isHelperCall(action)` is true when `action` is non-null and either `action.agent_scope === 'subagent'` or
> `action.parent_call_id` is neither null nor absent. *A helper's command is open* when
> `isHelperCall(seat.action)` and `seat.action.tool_name` is neither `Agent` nor `Task`. `helperAct(seat)`
> returns that tool's act by the same map (`ANY_OTHER_ACT` for a tool the map does not name) when
> `workAct(seat) === 'delegate'` and a helper's command is open; else `null`.
>
> **The model.** Add `act` and `helper_act` to `deskModel()`'s result in `desk/desk-render.js`:
> `workAct(seat)` and `helperAct(seat)` where the desk draws a character, else `null` for both. For
> `question`, and for `delegate` with a `helper_act` of `question`, the held render's `motion` is false.
> `monitor()` in the same file calls `isHelperCall(action)` for its `subagent_call` member in place of its
> own expression. In `floor/in-flight.js`, `awayDesk()` also sets `act: null` and `helper_act: null`. The
> list view declares both not drawn (the list prints the step in words and marks a helper's call); the
> scene draws them.
>
> **The dwell.** New `desk/act-dwell.js`, pure, driven by a frame count the caller passes: a prop once shown
> stays 8 loop frames before it is replaced or cleared; a prop is the pair (`act`, `helper_act`), so one
> helper act following another waits its dwell; only the newest waiting prop is kept; a prop whose pair is
> no longer the held pair is still; any `render_state` other than `working`, and an away desk, clear
> the kept and the waiting prop at once; a desk first seen draws its held prop at once. The pose and the
> face are never delayed: they come from the held object on every render.
>
> **The drawing.** New `resources/floor/acts.js` exporting `ACT_PROPS`: for each of `write`, `read`,
> `search`, `browse`, `run`, `plan`, `tool`, `delegate` two SVG fragments in a 26 × 26 box, the first the
> still form; for `question` one. Start from `docs/design/ux-preview/delight-acts.html`; the finished art
> follows `FLOOR.md § 10.4`'s direction. Add its `docs/ATTRIBUTION.md` row (first-party, MIT, the file's
> SHA-256) and run `python3 bin/asset-provenance.py`. In `floor/desk-layout.js`, `deskRects()` gains
> `act-prop`, 26 × 26 px with its left edge at x = 75 on the desk's slab; confirm the free gap first with
> the command in the plan's § 4.4, in both themes, and stop if a theme's desk art has ink there. The scene
> emits one `act-prop` element per desk with a prop; the painter draws two `<image>` elements and steps
> them on its existing 250 ms interval, frame A only where the desk's motion is off or the prop is kept.
> For `delegate` with a `helper_act` the element names both: the painter draws the helper act's two frames
> filling the rect, and `delegate`'s frame A, still, at 0.4 of its size over the rect's lower left corner;
> only the helper act's frames step. For `delegate` alone it draws the folder's own two frames. A
> dwell's end goes through a new `swapProps(changes)` on the painter that writes attributes on the nodes the
> last paint made; it must not call `paint()`. One timer in `floor/floor-screen.js` for the earliest end;
> ends in the same tick are applied together. `startFloorScreen()` gains the option `swapProps`, which
> `floor/floor-page.js` passes as `(changes) => drawing?.swapProps(changes)`. The renderer contract in that
> file's header gains the member. `floor3d/floor-paint.js`'s drawing and `floor3d/main.js`'s `listOnly()`
> answer it with an empty function; pull request 3 gives the first one its body. Every act keeps today's
> `working` face in this change, `question` included; pull request 2 gives it `neutral`.
>
> **Documents.** Add `FLOOR.md § 6.9 The work acts` after § 6.8 with the plan's table (rows 5 to 16), the
> own-tool rule, the helper rule and the dwell; A3's two cells in `§ 6.2` and their copies in `wire/animation-set.js`; the
> sentence in `§ 6.3`'s tween bullet; `§ 5.1`'s render map and rule 3; `§ 12`'s *Prop dwell* and *Act prop
> box*; the acts' acceptance test in `§ 11`, under the next free number; the `§ 13` decision rows and the Appendix B row. Do not name an `A28` id
> in `FLOOR.md`. Add `docs/changelog.d/15935-acts.md`.
>
> **Tests**, node-driven like `tests/Feature/Desk/desk-probe.mjs`, each planted red seen failing before you
> trust the test: `TheDeskActsOutItsStepTest`, `TheActTableCoversTheBubblesToolsTest`,
> `APropIsKeptForItsDwellTest`, `TheDrawnPoseIsTheLoggedRowTest`, and `AnAwayDeskDrawsNoActTest` without its
> pennant cases, exactly as the plan's § 4.9 lists them and their reds, the helper rows' cases and reds
> included. If `resources/floor/acts.js`, the scene's desk-prop element or `AnAwayDeskDrawsNoActTest` is
> already on the tree (the pennant, the in-tray or the padlock was built first), extend it and refresh the
> provenance hash; do not make a second file or element. `APropIsKeptForItsDwellTest`
> covers the 3-D route too: a dwell's end throws nothing with `floor3d/floor-paint.js`'s drawing (driven as
> `context-restore-probe.mjs` drives it) and with `floor3d/main.js` started where `getContext('webgl2')`
> answers `null` (the red for each: its `swapProps` removed).
>
> Run `python3 tools/design/verify-floor.py`, `python3 bin/changelog-fragments.py check`, the new tests,
> `tests/Feature/Desk`, the two every-member tests and `SeatFurnitureNeverOverlapsTest`. Then, on the
> sandbox with real seats: a screenshot of each act while the bubble says the matching phrase, one at
> whole-floor zoom on the fullest floor, one of a desk waiting on helpers with a helper's prop and its
> folder tab beside one of an agent running its own command, one of a working agent away on a break (empty chair,
> no prop), one under emulated reduced motion; and the time of one `paint()` and the frame time with the busiest floor
> you can find, before and after, in the change's note. Do not edit `desk/task-bubble.js`. Stop and report
> if `STEP_PHRASES` has changed shape, if the change grows past one review (cut the 2-D drawing from the
> table and dwell only if the table's pull request still draws something), or if any existing test needs
> its assertion weakened to pass.

### Brief 2 — the person alert

> Build `server/public/js/wire/person-alert.js` for card#15935, from `docs/design/plan-15935-delight.md § 8`.
> It is built on what has merged: `wire/needs-person.js`, and `attentionNow()` and `attentionEntries()` in
> `floor/attention.js`. Read both files first, and stop if either function is missing or no longer answers
> `{ picture, now_ms, isConfirmed, needing }` and a list of `{ text, href }`. Add one
> `<div data-person-alert></div>` to `partials/attention.blade.php`, after the `#attention` element and not
> inside it. Check with `grep -rn "partials.attention" server/resources/views` that the lobby and both floor
> views include the partial and no admin view does. Do not write `document.title` or any count:
> `attentionTitle()` is their only writer.
>
> Pure parts: `needingSet(needing)` — for each seat of `attentionNow().needing`, the string
> `<key>|<blocked_since>` when `isAsking(seat)`, else `<key>|<stalled_since>`, with `<key>` from `keyOf`
> (`wire/seat-key.js`); `unseen(set, seen)`; `alertText(seat, floorName)` — *`<seat_id>` needs you —
> `<floor name>`* when asking, *`<seat_id>` is stuck — `<floor name>`* when stuck, and nothing else from the
> seat; with a null `floorName`, the same without the dash and the floor. A controller,
> `personAlert({ audio, notifications, storage, session, locks })`, with one method
> `after(attention, entries)`.
>
> In `floor/attention.js`, `attentionEntries()` gains one member on each entry: `floor`, the floor's name,
> or `null` where `href` is `null`. `text` and `href` stay as they are; the header's list is unchanged.
> `livePage()` in `wire/live-page.js` constructs the controller from the browser's globals and returns it as
> `alert` beside `client` and `clock`. Call `alert.after(attention, entries)` in the two places a page
> already computes those values and writes the title: `paintAttention()` in `floor/floor-page.js`, and
> beside `writeAttention(…)` in `lobby/main.js`. Keep each page's one `attentionNow()` call and one
> `attentionEntries()` call; pass their answers on. `entries[i]` is the entry of `attention.needing[i]`: the
> alert reads its `floor` and `href`. Mount it nowhere else and read no journal.
> `server/tests/Feature/Floor/page-fetch-probe.mjs` shims the globals `livePage()` reads and gains the new
> ones.
>
> `after` does nothing unless `countShown(attention.picture)` (`wire/needs-person.js`) is true. It computes
> the set from `attention.needing`. If `sessionStorage['mezzanine.alerts.seen']` is absent it stores the set
> and alerts nothing; otherwise it alerts for `unseen`, then stores the current set.
>
> Settings in `localStorage['mezzanine.alerts']` as `{"chime": bool, "notify": bool}`, both false when
> absent or unreadable; apply a `storage` event for that key at once. The bell control mounts into
> `[data-person-alert]`. Turning *notify* on calls `Notification.requestPermission()`; nothing asks before
> that. The chime is two notes from one `AudioContext`, no audio file. A tab chimes only if its context's
> state is `running` and `localStorage['mezzanine.alerts.chimed']` is absent or more than 10 s old; it
> takes the Web Lock `mezzanine-chime` where `navigator.locks` exists, re-reads the time inside it, writes
> the new time, and plays. A notification's `tag` is the seat's key with the time of its wait; wrap
> `new Notification()` in a `try`.
> Say each degraded state in the control's text: audio suspended, permission denied, storage unavailable,
> notifications not possible from a page in this browser.
>
> Tests, a node probe with fakes for the browser objects, each case with a planted red seen failing first:
> the cases listed in the plan's § 8, in particular a seat that starts waiting between two snapshots with
> no delta alerts once (the red: a trigger that reads deltas), a seat that starts waiting while the page
> polls alerts once (the red: a gate on `mode === 'normal'`), and two tabs with one suspended chime once
> from the running one (the red: a suspended tab taking the lock), and the lobby and both floor routes
> each serve exactly one `[data-person-alert]`, outside `#attention`, and `/admin` serves none (the reds:
> the partial's include removed from one view; the element moved inside `#attention`). Add the module to whatever
> `EveryModuleAPageLoadsIsVersionedTest` reads. Add `FLOOR.md § 5.8` (trigger, text, what is never in the
> text, and that the alert is not an animation and `§ 6.5` does not bind it); extend
> `docs/changelog.d/15935.md`.
>
> Then prove it on the sandbox with a real seat: turn the bell on, make a seat ask for permission, and
> record that the chime played once and one notification showed; that reloading the page while the seat
> still waits rings nothing; and that a wait which starts while the page's network is switched off rings
> when it comes back.

---

## 14. Decisions only the product owner can make

Each has an example and a recommendation. Where the answer is implied by an existing ruling, or the seat has
settled it, it is decided above and listed under *For the owner's information* instead.

1. **Build order: meaning first, decoration last?** Example: the working desk's acts and the pennant before
   the pet and the lobby walkers. **Recommended: yes**, the order in [§ 13](#13-the-build-in-small-pull-requests).
2. **May a prop stand on the desk for up to 2 s after its command, so it does not flicker?** Example: an
   agent runs Read, Grep, Read in one second; the desk shows the book for 2 s, then the newest. The
   character's pose and the bubble are never delayed. **Recommended: yes.** The alternative is a prop that
   changes four times a second.
3. **Props on the desk, or in the paws?** Example: a book standing on the desk in front of the character
   (planned) against a book held up in both paws (a drawing per species, and nothing for the four species
   without paws). **Recommended: on the desk**; revisit for `read` and `write` only once the floor has been
   watched for a week.
4. **A flask for test runs?** Example: *Run the floor tests* shows the same cog as any command. Telling them
   apart needs the reporter to label the command — new telemetry, with a measured cost, as a later card.
   **Recommended: not now.**
5. **A burst when a turn finishes?** Example: a star and confetti for 2 s over a desk that has just gone to
   sleep. It means *the turn ended*, which on a chatty agent is often (and see note A). **Recommended: yes**,
   and withdraw it if it proves noisy on a real floor.
6. **A pet, and arrivals crossing the lobby?** Example: a dog in a basket that sits up and faces the desk
   that needs a person; an agent's character walking through the lobby to the elevator when its seat comes
   online. Each adds a row to the closed animation set, and the second changes the recorded sentence that the
   sky is the lobby's one animation. **Recommended: yes to both**, after the pennant.
7. **A cadence for chats?** Example: today two idle agents meet at the snack corner only if their one-to-two
   hour breaks happen to overlap. A separate chat break (say every 20 to 40 minutes, idle only) would make it
   common, and would take sleepers off their desks more often. **Recommended: no new cadence**; build the
   chance meeting only.
8. **The board's words for the last 24 hours.** Example: *about 212 turns finished* against *212 tasks
   finished*. The store records turns. **Recommended: turns.**
9. **A wall screen that stays signed in.** Example: a TV in the office showing the sign-in prompt after the
   session lapses. Fixing that properly is a display-only credential — a change to what the system accepts.
   **Recommended: ship wall mode for a signed-in browser first; read the session's real lifetime; decide the
   credential as its own card.**
10. **What a notification may say.** Example: *bramble needs you — The Attic* against the same plus *Asking:
    Delete the old seating charts*. Notifications show on lock screens. **Recommended: seat, tier and floor
    only.**

### For the owner's information

These are behaviours the design has, stated so they are not a surprise. None is a question.

- **A. A turn that ends by asking a question in plain text gets the finish burst.** An agent that stops and
  writes *Shall I go on?* has ended its turn as far as the server can tell; its desk bursts and goes to
  sleep. Only a question asked through the harness's own prompt raises the pennant.
- **B. An approved long command keeps the pennant up.** When a person approves a command, the seat stays
  `blocked` until the request resolves, which is when the command finishes
  (`FLEET-STATE.md § 4.11`). For the length of that command the pennant stays raised, the wall screen stays
  on that floor with its banner, and the roster counts the seat. This is the server's stated behaviour; the
  wall screen's large banner makes it more visible than it is today.
- **C. A stopped agent chimes too.** The chime, the notification and the wall screen follow the shared
  *needs a person* rule, which counts an agent stopped by an API error as well as one asking a question
  (seat decision, shared with the practical half). The notification says which: *needs you* or *is stuck*.
  Ten agents stopped by one rate limit make one chime and ten notifications.
- **D. An agent asking through `AskUserQuestion` may show a question card, not a pennant, for a few
  seconds** — and for as long as it waits on a session whose harness does not send the notification
  ([§ 4.1](#41-the-act-table), row 12).
- **E. On the one seat measured, a desk waiting on helpers shows a terminal card with a folder tab nine
  times in ten, and the folder alone the tenth.** Helpers there run shell commands almost to the exclusion of
  every other tool (63221 of 63614 sampled moments; [§ 13](#before-anything-is-built-measure-how-often-an-act-would-show),
  the second sample). The helper rows are built as the owner answered; what they tell a viewer on such a seat
  is *a helper is running a command now* against *the helpers are between commands*, and not which kind of
  work a helper is doing. **This was put to the owner as a question on 2026-12-28, with those figures:** the
  terminal card with its folder tab on most working desks, or the folder alone. The hour of the whole fleet
  is still taken as pull request 1's first step and its figures join the answer.
- **F. A wait for a person can stop showing while the agent still waits.** When an agent has two or more
  commands open — a helper working inside a dispatch is the usual case — any one of them finishing clears
  `blocked`, although the command that asked is still waiting. The pennant drops, the alert goes quiet, the
  wall screen moves on, and the desk can show a helper's prop moving over the waiting command
  ([§ 4.6](#46-the-waiting-signal), *its limit*). This is the server's and the reporter's behaviour today and
  is recorded, with its fix, on card#16008; nothing in this plan hides it or repairs it. It also bounds
  note B: the pennant stays up over an approved long command only while no other command of that session
  finishes.

---

## 15. Across the boundary

- **The server declares, the client checks nothing new.** Every act rests on `step.open` meaning *this
  command is still running* and on `action` being an open call, which `FLEET-STATE.md § 4.11` and `§ 8.2.1`
  declare and the fold computes. The client cannot verify either. How long a dead agent's act can outlive it
  is the server's bound: an ordinary open call is closed 15 minutes after its start was received, a dispatch
  after 60 (`FLEET-STATE.md § 4.6`), and a seat that falls silent leaves `live` sooner than that and draws
  an empty chair.
- **`action.agent_scope` is declared by the reporter** as a label (`FLEET-STATE.md`'s `calls` table). This
  plan's row for the agent's own open call reads it, with `parent_call_id` as a second test, and row 14 reads
  the same two to say a call is a helper's. Neither end checks that a helper's call always carries one of the
  two; a helper's call carrying neither would be drawn as the main agent's own act, with no folder. The
  measurements in [§ 13](#13-the-build-in-small-pull-requests) do not detect that. The reporter does watch
  the label: both of its values ride the heartbeat and an alarm fires if either becomes constant
  (`EVENT-SCHEMA.md § 6.5`, the paragraph on `agent_scope`).
- **Which helper is newest is the seat's own claim.** The fold picks `action` by `opened_at`, the time the
  reporter stamped on each `tool.start`; a seat's helpers run on the seat's host, so the calls being ordered
  share one clock. The server declares the order, the client draws what it is given, and neither can check a
  reporter's clock. Row 14 needs no join from the call to its intern, so a helper's call whose
  `parent_call_id` the reporter could not resolve is drawn like any other helper's.
- **The reporter is not touched** by any slice here. `step.purpose`, `step.tool_name`, `action.tool_name`,
  `action.agent_scope` and `action.parent_call_id` already arrive; the helper rows add no member to the wire
  and no field to any event.
- **The practical half** declares `wire/needs-person.js`, `picture()`, the tab title, the header count, the
  page shell and the bubble's text. This half declares the act table, adds one `[data-person-alert]`
  element to `partials/attention.blade.php`, adds the member `floor` to the practical half's
  `attentionEntries()`, and consumes the module, `attentionNow()` and `countShown()`. That plan's § 14 names
  the same partial for the mount, the one place all three live views include. Neither can
  check the other's from its own side: the key-set test holds the act table to the bubble's tools, and the module is one file both import. What neither can check alone is that
  a new prop, pennant or lobby walker does not overlap the other half's name tags or summary; that is a
  screenshot of both together before either is released.
- **The headlines endpoint** would declare its window as trailing 24 hours of server clock; the lobby cannot
  check that and labels the note *the last 24 hours* on the server's word.

---

## 16. What was validated, and what was not

**Read at the source for this plan:** every file and line cited in [§ 2](#2-what-exists-today); `FLOOR.md § 6.1`
to `§ 6.5` in full, and the lobby's `§ 4.1` table; `FLEET-STATE.md § 4.4`, `§ 4.11`, `§ 4.6`'s table and the
seat object's member table; the four survey pictures. The commands in [§ 2](#2-what-exists-today),
[§ 4.1](#41-the-act-table), [§ 4.4](#44-the-2-d-floor) and [§ 5](#5-slice-10--idle-life) were run on this tree
and printed what the text says.

**Re-read at the source after the design review**, each a statement the first draft had wrong or missing:
the step is the newest main-agent command, open or not (`StateRecompute.php`, `stepCall()`); the stream has
no replay (`FeedStream.php`'s header); a detail read replaces the held row (`fleet-client.js`,
`#offerSeatBody()`); `awayDesk()`'s spread (`in-flight.js`); each `paint()` rebuilds the SVG and restarts the
loop (`painter.js`); the lobby and the floor each drain the journal (`lobby-screen.js`, `floor-screen.js`);
the lobby's `edgeRows` and `TheLobbySkyIsTheFloorsA17Test`'s one-row assertion;
`TheSceneDrawsOnlyWhatTheSetLoggedTest` reads edge effects and decoration only; `EVENT-SCHEMA.md § 6.12` on
when `blocked` arrives; the 15- and 60-minute closes; `deskRects()`'s numbers; selftest 7b's population;
`FleetReadGate::SESSION_ONLY_ROUTES`; `attention_requests`' columns and both `ix_purge` indexes; the four
species without paws; `livePage(render)`'s one parameter and its two callers; the drawing contract's four
members in `floor-page.js`'s header and `listOnly()`'s copy of them; that neither floor-header partial nor
`dashboard.blade.php` has a header mount today and that the layout yields a `header` section;
`#presumeDead()` setting the mode `down` and calling `#rerun()`; `wireMs()`, `correctedNowMs()` and `keyOf()`.
The two browser facts in [§ 8](#8-slice-13--chime-and-browser-notification) were read
on MDN, not tested in a browser.

**Read at the source for the helper rows and the lobby change**, at `17c8b675`: the owner's two answers and
the first sample's counts, on card#15935; `SeatObject.php`'s `action` block (the two labels are published as
stored); `FLEET-STATE.md § 8.2.1`'s member table and its paragraph on how `action` is picked;
`EVENT-SCHEMA.md § 6.5` on `agent_scope` and `parent_call_id`, and `§ 11.1` on the spool; `monitor()` in
`desk/desk-render.js` and its `subagent_call` member, with the list's use of it; `deskRects()`, re-run, which
still prints the 28 px gap and shows the stool rows filling the side table; the practical half's § 9.3
option A, § 12 and § 14; `dockingEntry()` and `homeFor()` in `lobby/directory.js`; that
`wire/needs-person.js`, `picture()` in `floor/status-strip.js`, `#floor-health` and the lobby view's `header`
section are on this tree. **Run for it:** the second sample, on this host's spool, with the counts in
[§ 13](#before-anything-is-built-measure-how-often-an-act-would-show); both scripts as they are printed in
this document, copied back out of it — `helper-variety.py` on the real spool and on an empty folder (it
errors), `act-rate.mjs` against a stand-in server.

**Not validated:**

- **The third sample has not been run.** How often a helper's command is on the wire across the fleet, and
  how varied it is, rest on one seat's eight days and on 41 moments of one minute.
- The second sample is one seat, read from the reporter's side. The fold's `action` was not compared with
  it moment by moment; the two agree only as far as both order open calls by the seat's start time.
- The helper form — the prop at full size with the folder as a tab — was drawn once, in the mockup, and seen
  at no real zoom.
- That the harness fires its permission hook for a helper's prompt under the parent's session. The rest of
  that route was read: the reporter opens a request for the session whatever agent raised it and names its
  command only when one is open, a request naming none is resolved by any completed command, the server
  resolves on any `tool.end` of the session, and an open request outranks `working`
  (`openAttention()`, `grantOnClose()`; `Projector::resolveOnSeatActivity()`; `Derivation::activity()`).
  No such wait was watched on a real seat.
- What a desk looks like across the gaps of a helper that has outlived its dispatch call's 60 minutes. That
  a dispatch launched in the background stays open until its helper stops was read (the reporter's
  `asyncLaunch()` branch in its `PostToolUse` handling), and so was the server's 60-minute close; the
  second sample counts how often a helper outlasts it, on one seat.

- The mockup was checked to be self-contained (no script, no external reference), each inline SVG parses as
  XML, and it was rendered once in a headless browser to a still picture, where the review's two layout
  faults (the in-tray labels, the clipped header text) were seen corrected. The helper tile added with the
  helper rows was rendered the same way, once, with reduced motion forced. Its **animation** was not
  watched: timing, the burst and the moving forms are unseen.
- No act or prop was drawn on a real floor. Legibility at whole-floor zoom, and a prop drawn
  in front of the sitter, are the plan's largest untested assumptions
  ([§ 12](#12-what-could-falsify-this-and-what-is-not-defended)).
- How often an own tool is present on real seats beyond the first sample's twenty minutes (229 of 1335).
- That `AskUserQuestion` raises the permission notification on current builds.
- The in-tray's rect.
- Frame time and paint time with sixteen working desks, in either renderer; the 3-D label cull and draw-call
  budget with one more label a desk.
- The cost of the 24-hour queries on the live store.
- The session's lifetime on an unattended screen; browser autoplay behaviour and hidden-tab timer throttling
  for the chime.
- The practical half's first five pull requests have merged since the first draft.
  [§ 8](#8-slice-13--chime-and-browser-notification)'s trigger, place and mount, and Brief 2, are rewritten
  on what merged — `attentionNow()` and `attentionEntries()` in `floor/attention.js`, both pages' one call
  of each, `countShown()`, `livePage()`'s return value and the three views that include
  `partials/attention.blade.php`, all read at `17c8b675`. The chime, the notification and the storage
  paragraphs of that section were not re-read against the merged code; they touch none of it.
- The agent card's file list beyond what the practical half's § 6.7 states. A review of this plan reports
  that its build edits `floor/desk-layout.js` and `desk/desk-render.js` and moves `THINKING` to
  `desk/desk-poses.js`; no branch for it is pushed, so [§ 13](#the-order) says where that comes from.
- That plan's § 14 table of shared
  files still gives the order it had before its *readable desks* pull request merged;
  [§ 13](#the-order) here states the order as it now is.
- `FLOOR.md` is 14,918 lines and was searched, not read whole; a ruling outside the sections and search terms
  above could bear on a slice.
- The intern couches: this tree records a ruling with open questions, not a decline.
