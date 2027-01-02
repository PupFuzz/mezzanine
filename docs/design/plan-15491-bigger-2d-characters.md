# Plan — bigger characters at the desks of the 2-D floor (card#15491)

**Status:** a design and a build plan. Nothing is built. It answers the operator's choice of 2026-12-23 recorded on
card#15491 (comment 22957): *"Bigger characters at the 2D desks: YES (large; design first)."* The card's rule holds
for every slice below: proposals come with before-and-after pictures, and nothing that changes the look merges
until the operator has picked.

**Scope:** the size a seat's character is drawn at on the 2-D floor (`/floor/{floor}`), at its desk and walking,
and what that size moves: the chair behind it, the furniture box, the shipped default map and the fixture maps.
The 3-D floor, the lobby, the helpers (interns), the desk, the monitor and every fact a desk shows keep their size.

Citations are `path:line` at commit `df8bb37d` (`origin/dev` when this branch was cut). A line number is a pointer:
the named function, constant or section is the claim. Code under `server/` is written from the repository root.

Every figure marked **measured** was read on the development host on 2027-01-02 by the command or the prototype
named beside it; [Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it) says how to repeat each one.
The prototypes are scratch copies of the tree with a few lines changed. None of them is in this branch.

**Pictures.** Every picture this plan names is a file on the development host under
`/home/mezzanine/.cache/coord/uat-out/c15491-2d/`. They are drawn by the real floor page from the prototype trees
over the repository's synthetic fixture floors, which carry no real project or seat name. They are not in the
repository.

---

## Summary for the operator

- **What a person sees today.** On the 2-D floor a character at its desk is small against its furniture. In a
  1,280 × 800 window, with the whole floor in view, the space a character is drawn in is 85 px tall and the
  character itself about 62 px, a quarter of it hidden behind the desk. The desk is nearly three times as wide as
  the character (`today-1280x800.png`, `01-desk-sizes-1280x800.png`).
- **What changes.** Every seat's character is drawn **a fifth larger**, sitting and walking, with its chair. The
  desk, the monitor, the lamp, the helpers on the couch and all the words stay the size they are. Because a
  character grows upward from where its feet are, the part you see over the desk grows by more than a fifth: about
  28 % (`01-desk-sizes-1280x800.png`, third panel).
- **Why a fifth, when the proposal said "about a quarter".** At a fifth the space a character is drawn in is
  exactly as tall as the elevator's doors, so no character, whatever it wears on its head, is taller than the door
  it walks through. At a quarter the tallest one, the carrot, reaches half a pixel over the door's top, and the space round every
  character is 6 px taller than the door. On the screen the two differ by 4 px in
  a laptop window (`01-desk-sizes-1280x800.png`, third and fourth panels). This is the one thing you are asked
  ([§ 11](#11-the-question-for-the-operator)).
- **What it costs you on the floor.** The room keeps its size, so nothing gets smaller to pay for it: the floor's
  zoom at first sight is the same in every window. To make room, the shipped floor's desks stand 18 px lower, the
  first column of desks 8 px further left, the PM office is three tiles deeper with a door one tile wider, and
  the snack tables and the restroom door stand three tiles lower.
- **What it costs an install.** A floor map an administrator drew and saved needs its desk areas made 18 px taller
  and re-saved. Until then its floor shows every desk, with a notice naming each desk area that is too small, and
  without the rugs. The release says so.
- **What stays.** The 3-D floor's characters and furniture, the lobby, the helpers, every fact and word on a
  desk, who sits where, and how the floor is panned and zoomed.
- **On a phone** the whole floor is drawn 390 px wide, so a character goes from 26 px to 32 px there. It is a
  pinch away from any size either way; the change shows on a phone once you zoom in.

## 1. The problem, and the evidence

The characters carry the product's charm (the look the operator ruled is cute, whimsical, high-res), and at the
floor's opening view they are the smallest thing at a desk.

**Measured** — the desk's own layout table, printed from the shipped module
([Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it) item 1), in floor pixels inside the 440 × 276
furniture box:

| Element | Rect (x, y, w × h) | Source |
|---|---|---|
| character | 44.25, 82, **67.5 × 120** | `server/public/js/floor/desk-layout.js:493` |
| chair | 44.25, 138, 67.5 × 64, its drawing 54 × 64 | `desk-layout.js:494`; `resources/floor/themes/studio/theme.js:1358` |
| desk | 18, 176, **180 × 60** | `server/public/js/floor/desk-geometry.js:18` |
| monitor | 102, 130, 96 × 46 | `desk-geometry.js:29` |
| lamp, mug and plant | 6, 142, 68 × 50 | `desk-layout.js:499` |

What follows from the table:

- The desk's top crosses the character 26 px above its feet (`FOOT_UNDER_SLAB`, `desk-layout.js:201`), so 94 of
  its 120 px stand over the desk.
- The rect is headroom as much as body. A character is drawn in 108 × 192 units over that rect
  (`resources/characters/creatures.js:2256`), its feet at unit 188 and its topmost ink, ears and hats included,
  between unit 3 and unit 83 depending on the species, at the median unit 48 (`STAND_TOP`, `creatures.js:2624`;
  Appendix A item 2). The median character is therefore 87.5 px tall, of which 64 px show over the desk:
  its feet stand 2.5 px above the rect's foot, so the desk hides 23.5 px of it.
- Its face shares its height with the furniture: the face's top is at the median 80 units under the rect's top
  (`FACE_TOP`, `creatures.js:2700`), box y 132, and the monitor stands from y 130 and the lamp from y 142. The rect
  already overlaps the monitor by 9.75 px and the lamp's rect by 29.75 px.

**Measured** — what that is on the screen. The floor opens at the zoom that just holds the whole room
(`wire/camera.js:476`, `fitZoom()`), and the viewer zooms from there up to 4 (`ZOOM_CEILING`, `camera.js:82`). The
fit zoom was read off the real page in each window (Appendix A item 5):

| Window | Fit zoom | Character rect on screen | Median character |
|---|---|---|---|
| 1,280 × 800 (the window card#12444 measured in) | 0.708 | 85 px | 62 px |
| 1,440 × 900 | 0.807 | 97 px | 71 px |
| 1,400 × 1,000 | 0.785 | 94 px | 69 px |
| 1,366 × 657 (roster docked beside the drawing) | 0.597 | 72 px | 52 px |
| 390 × 844 (a phone, upright) | 0.219 | 26 px | 19 px |
| any window, zoomed to the ceiling | 4 | 480 px | 350 px |

**This is the second step in one direction.** card#12444 made the characters 25 % taller on 2026-10-26
(`CHARACTER_SCALE` 3 → 3.75, FLOOR.md § 13 decision 82), and that change grew the room, which lowered the fit zoom
from 0.81 to 0.67 in a 1,280 × 800 window (card#12444, the seat's comment of 2026-10-27). Part of what the
character gained in the scene it lost on the screen. This plan is written so that does not happen again
([§ 4](#4-the-shipped-map-re-laid-inside-its-own-grid)).

## 2. What the code does today

1. **One constant sets the size.** `CHARACTER_SCALE` (`desk-layout.js:194`) times the character tree's 18 × 32
   footprint unit (`resources/characters/index.js`, `SCENE_W`, `SCENE_H`) is the rect. The creatures are vector
   and have no native size. `FRAME_UNITS_PER_PX` (`desk-layout.js:610`, 1.6) restates the same ratio for the
   layout, held equal by `tools/characters/selftest.mjs:501`.
2. **The rect grows upward.** Its foot is pinned under the desk's top (`desk-layout.js:493`).
3. **The chair does not follow.** Its rect is as wide as the character and a fixed 64 px tall
   (`desk-layout.js:494`), and each theme draws a fixed 54 × 64 chair back into it unscaled
   (`studio/theme.js:1358`, `cottage/theme.js:1080`). `tools/floor-themes/selftest.mjs:737-743` reds when a
   furniture drawing is not drawn at its own size.
4. **The character's frame is tied to the scale through a second figure.** Every seat drawing is made in a frame
   taller and wider than the rect (`SEAT_VIEWBOX`, `creatures.js:2574`), raised `Z_TOP` = −33.6 units
   (`creatures.js:2562`): the thought trail's 21 px at 1.6 units a pixel. The layout draws it into a rect raised
   by the trail's height in pixels (`characterOverdraw()`, `desk-layout.js:627-641`). `selftest.mjs:510` holds the
   two equal. At another scale the same 21 px are a different number of units, so the two stop agreeing.
5. **The furniture box is derived from the character.** `leastBoxHeight()` (`desk-layout.js:722`) is the tallest
   bubble's band, a gap, the frame's raise, the character and the 74 px under its feet: 60 + 1 + 21 + 120 + 74 =
   276 (`resources/floor/furniture-box.js:30`, held equal by `selftest.mjs:544`).
6. **A box stands on its slot's foot.** `slotOrigin()` (`floor/scene.js:724`) puts the box's bottom on the bottom
   of the map's `desks` object, so a taller box reaches further up inside a slot, and a slot that grows downward
   moves its desk down.
7. **Every map is held to the box.** The console refuses a save whose slot is smaller
   (`server/app/Floor/DeskSlots.php:113`); the floor draws a stored map with a smaller slot under a notice
   (FLOOR.md § 9 F21; `scene.js:172`) and gives such a desk no rug (`rugRect()`, `scene.js:739`).
8. **A walker is the same rect.** `walkerSize()` (`floor/walk-parts.js:80`) is the character rect, and the router
   keeps a walker's drawn width clear of walls and furniture at its best tier (`floor/route.js:189-194`). Queue
   spacing and the lanes in front of the elevator and the restroom door are derived from it (`walk-parts.js:18`,
   `:31`).
9. **The 3-D floor reads the 2-D rect.** A 3-D sitter is *"as tall as its 2-D character is drawn"*
   (`floor/floor-world.js:589`), its chair as wide as the 2-D chair's rect (`:549`), its labels stand half the
   2-D rect's width beside it (`:619`), and the camera may come no closer than one 2-D character's height
   (`floor3d/view-limits.js:87`).
10. **The lobby does not.** Its walkers are `WALKER_H` = 196 tall by a constant of their own
    (`lobby/building-scene.js:61`).
11. **The roster's pictures are cut in the tree's units** (`floor/agent-picture.js:11-13`), so they do not change
    with the scale.

## 3. The chosen shape

**The seat's character is drawn at `CHARACTER_SCALE` 4.5: a rect of 81 × 144 px, a fifth larger than today, on
the 2-D floor, sitting and walking. Everything inside the character's frame grows with it as one drawing. The
chair's back grows with its sitter. Nothing else at the desk changes size.**

### 3.1 What "large" is, as numbers

In floor pixels, from the prototype trees (Appendix A item 1):

| | Today | + 7 % | **+ 20 % (chosen)** | + 25 % |
|---|---|---|---|---|
| `CHARACTER_SCALE` | 3.75 | 4.0 | **4.5** | 4.6875 |
| Character rect | 67.5 × 120 | 72 × 128 | **81 × 144** | 84.4 × 150 |
| Median character, whole | 87.5 | 93 | **105** | 109 |
| Median character, over the desk | 64 | 70 (+ 9 %) | **82 (+ 28 %)** | 86.5 (+ 35 %) |
| Rect against the desk's 180 px width | 38 % | 40 % | **45 %** | 47 % |
| Rect against the elevator's 144 px doors | 83 % | 89 % | **100 %** | 104 % |
| Tallest character against the doors | 80 % | 86 % | **96 %** | 100.4 % |
| Chair back's drawing | 54 × 64 | 57.6 × 68.3 | **64.8 × 76.8** | 67.5 × 80 |
| Rect's overlap with the monitor | 9.75 | 12 | **16.5** | 18.2 |
| Furniture box | 440 × 276 | 440 × 286 | **440 × 305** | 440 × 312 |
| Walker's width, with its clearance | 83.5 | 88 | **97** | 100.4 |

The character's rect on the screen at fit, measured on the real page (Appendix A item 5). The fit zoom is the same
in the before and the after of every row, because the room keeps its size:

| Window | Today | + 7 % | **+ 20 %** | + 25 % |
|---|---|---|---|---|
| 1,280 × 800 | 85 px | 91 px | **102 px** | 106 px |
| 1,440 × 900 | 97 px | 103 px | **116 px** | 121 px |
| 1,400 × 1,000 | 94 px | 101 px | **113 px** | 118 px |
| 1,366 × 657 | 72 px | 76 px | **86 px** | 90 px |
| 390 × 844 | 26 px | 28 px | **32 px** | 33 px |
| zoomed to the ceiling | 480 px | 512 px | **576 px** | 600 px |

The + 7 % and + 25 % columns of the second table are the measured zoom times the rect; the today and + 20 %
columns were also read off the page's own elements.

**Why 4.5 and not the proposal's quarter.** The elevator's doors are 84 × 144 px (`ELEVATOR`,
`floor/floor-layout.js:480`; the frame and the header stand outside them) and the restroom door is 64 × 144
(FLOOR.md § 12 *Restroom door*). At 4.5 the rect is 81 × 144: as tall as the doors and narrower than the
elevator's. Every character's ink lies inside its rect's height, so **no character is taller than a door, by
construction**, and that can be held by a check ([§ 8](#8-the-slices)). At 4.6875 the rect
is 6 px taller than the doors and the tallest character drawn, the carrot, whose top is 3 units under the rect's top,
is 144.5 px. Growing the
doors instead would move the door view's scale (FLOOR.md § 12 *Door-view scale*, 200 cm over 144 px), which the
3-D floor's heights are built on.

### 3.2 The frame grows with the character

The frame keeps its shape in **units**: the layout raises the character's drawn rect by 33.6 units at the scale's
units per pixel, which is 21 px today and 25.2 px at 4.5, in place of the trail's pixel height. The sleeper's z's,
the `?` and `!` markers, the crest and face tables and the z's sizes are all stated in units inside that frame, so
they grow with the character and none is re-derived. The box is then 60 + 1 + 25.2 + 144 + 74 = 304.2, so **305**.

The thought trail's three circles keep their pixel sizes. They are spaced further apart over a longer gap, which
is the rule they already have (`trailCircles()`, `desk-layout.js:568`).

### 3.3 The chair grows with its sitter

The chair's rect is the character's width and 8/15 of its height (64 of 120 today), standing on the character's
foot line. Each theme draws its chair back to the height the layout hands it, as it already draws a rug to a
handed size, scaling the drawing's coordinates and keeping its line widths. At 3.75 the drawing is today's, byte
for byte.

### 3.4 The 3-D floor keeps its own size

The 3-D floor's body height, 1.2 units, and its chair's width become figures of the 3-D floor, in place of reads
of the 2-D rect. The 3-D chair, the seat fit, the snack table's waist height and the camera's nearest approach
were all built against a body of 1.2 units (`plan-13033-stage2-3d-floor.md` § 3.1;
`plan-15491-rounder-3d-furniture.md` § 3.6), and the operator's choice names the 2-D desks. Without this the 3-D
bodies and chairs grow a fifth against furniture that does not (`08-3d-today-vs-coupled.png`).

### 3.5 What is deliberately left alone

- **The helpers.** They stay 35 × 56. The operator ruled on their height on 2026-10-27, *"The subagent height is
  good"* (FLOOR.md § 13 decision 85), and the choice this plan answers names the characters at the desks. A seat
  is 2.1 times a helper's height today and 2.6 times after (`07-helpers-today-vs-plus20.png`). Growing them is a
  separate step with its own picture, since it moves the couch rows and the facts above them.
- **Where the character sits.** Its centre stays at a third of the desk's width (the operator's ruling of
  2026-10-06, `desk-layout.js:467`), so a wider character's rect reaches 6.75 px further under the monitor on one
  side and under the lamp on the other. Both are drawn in front of the character, as the pictures show, so neither
  loses anything; the character's sides are covered a little more.
- **The foot line.** `FOOT_UNDER_SLAB` stays 26, so the 3-D seat height that reads it does not move.

## 4. The shipped map, re-laid inside its own grid

A taller box and a wider walker both press on `resources/floor/default.tmj`.

**Measured** — walks on the shipped map at the `clear` tier, by body width (Appendix A item 3). Every walk the map
routes (each seat to the elevator, the snack table and the restroom door, and each helper's) is `clear` up to a
72 px body and not beyond:

| Body width | Walks not at `clear` |
|---|---|
| 67.5 to 72 (scale 3.75 to 4.0) | none |
| 73.8 (scale 4.1) | four seats' walks to and from the elevator fall to `feet`; the PM desk's to the snack table and the restroom to `snug` |
| 81 (scale 4.5) | the same |

Two passages cause it. The aisle between the first and second columns of desks is 80 px, and the PM office's
doorway is 96 px. At `feet` a walker's body is drawn through the furniture beside it.

**Measured** — the 24 px strip behind the top row is the walkway to the elevator. With the top row's slots grown
upward into it, every seat's walk to the elevator leaves it, and with the first column moved as well no route to
the elevator is found at any tier. So the slots cannot grow upward.

**The re-lay** (prototyped; Appendix A item 4). The grid stays 1,784 × 696 px. That keeps the zoom, and it keeps a
second thing: an unauthored room's footprint on a planned floor is this grid, so a re-lay that grew it would
overlap any room placed beside one, and the console refuses saves while rooms overlap (FLOOR.md § 12 *The shipped
default's grid*). card#12444 and card#12749 each paid that.

| What | Today | Re-laid |
|---|---|---|
| Slots, all six | 440 × 287 at y 24 and y 380 | 440 × **305** at the same y: they grow downward, so each desk stands 18 px lower |
| First column (desks 1 and 4) | x 96 | x **88**: the aisle to the second column 80 → 88 px |
| PM office's front wall, with its side wall and floor tint | row 39 (y 312) | row **42** (y 336) |
| PM office's doorway | 12 cells, 96 px | **13** cells, 104 px |
| The two snack tables and the restroom door | marker rows 51, 61 and 81 | rows **54, 64 and 84**: each 24 px lower, under the moved wall |
| Corridor between the rows | 69 px | 51 px; 36 px under the PM office's wall |
| In front of the bottom row | 29 px | 11 px |

**Measured** on that map: every walk is `clear` at 81 px, and `verify-floor.py` reds only on the three places the
documents state the box ([§ 9](#9-the-documents-each-slice-makes-wrong)). At today's scale the same map passes
`verify-floor.py` whole (*ALL D3 CHECKS PASS*) with every walk `clear`, so the re-lay can ship first, on its own,
and be judged on its own picture.

The last row was found on the pictures, not by a check: with the wall moved and the tables left, the tall snack
table stands across the PM office's wall, and no gate reds on it. Moving the tables alone reds
`verify-floor.py`'s G-scenery leg 3 (the low table's visitor inside the restroom door's clearance), which is why
the door moves too. The numbered sheets are of the final map. Four sets of single shots were taken before the
tables and the door were moved and show the tall table across the wall: `plus20-1366x657*`, `plus20-1440x900*`,
`plus20-helpers*` and `plus25-*`. `10-relaid-map-at-todays-size.png` is the re-lay alone, which is slice 3.

## 5. The population

**The maps in the repository** — derived, not counted by hand. The script in
[Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it) item 6 walks every tracked `.tmj` and `.json`,
finds each map with a `desks` layer, and prints its slot heights and the free height above each slot. Its classes
on 2027-01-02:

- `resources/floor/default.tmj` and the fixture maps under `server/tests/Feature/Floor/fixtures/maps/` with
  287 px slots, and the runs of `fx-office.json` that embed such a map: each needs its slots at 305. The fixture
  maps that are the shipped default with one piece moved are re-made from it.
- `fixtures/maps/solo-cubicles.json`: 287 px slots with 17 px free above the top ones and walls round each desk.
  It is a room with tight desk spacing, and it needs its own re-lay.
- The fixture maps whose slots are 48 px tall: they are under today's box already, on purpose, and stay as they
  are.
- The runs whose slot is written `@box.height`: they follow the box.

**Maps stored on an install.** Every map an administrator saved is in that install's database and is not in the
repository. Its slots are at least the box of the day it was saved, and the box was never taller than 287
(`git log -p -- resources/floor/furniture-box.js`), so every stored map's slots are expected to be
under 305. The console's Room maps module lists the rooms whose current map is smaller than the box (FLOOR.md
§ 10.6, *Finding them*); after this change that list is the population.

**The documents** — `git grep -n -E "67\.5|3\.75|\b276\b|135 × 141|1\.6\b" -- docs/design` prints every line that
states a figure this plan moves. [§ 9](#9-the-documents-each-slice-makes-wrong) names the owners.

**The tests** — `git grep -l -E "67\.5|3\.75|\b276\b" -- server/tests tools` prints the files that state a figure
rather than derive it: two on 2027-01-02, `desk-overlay-probe.mjs` and a comment in `TheDeskIsReLaidTest.php`.
The rest derive from the constants, which is why the build is smaller than the first draft feared.

## 6. Every consequence a user sees

| What | What happens | Evidence |
|---|---|---|
| The character at its desk | a fifth larger; 28 % more of it over the desk; its head rises clear of the monitor's top | `01-desk-sizes-1280x800.png` |
| The chair | its back grows with the sitter and still shows round the shoulders | same picture, second against third panel |
| The monitor and the lamp | the same size, drawn in front of the character; each covers 6.75 px more of the character's rect | § 3.1, § 3.5 |
| The thought bubble | rises with the head: it is set on the character, not on the box (`bubbleSeat()`, `desk-layout.js:701`). Its width and its words do not change | `01-desk-sizes-1280x800.png` |
| The `?` and `!` markers and a sleeper's z's | grow a fifth with the character, in the same place over it | `09-sleeper-today-vs-plus20.png` |
| The facts plate, badges, flag and gauge | unchanged: they stack up from the couch, not from the character (`desk-layout.js:489`) | § 1 table |
| The nameplate and the state chip | unchanged: they hang under the desk's foot | § 1 table |
| The name tags shown when zoomed out | unchanged: they stand over the nameplate (FLOOR.md § 4.2) and are below the character | `02-floor-1280x800-today-vs-plus20.png` |
| The helpers | unchanged in size and place; they look smaller beside a larger seat | `07-helpers-today-vs-plus20.png` |
| A tap or a click on a desk | the desk's whole group is the target (`floor/painter.js:588`); the character's part of it is larger, and it still ends inside its own box | § 2 item 7 |
| Neighbouring desks | no overlap: everything a desk draws is inside its box, and boxes are disjoint (`desk-layout.js:27`) | AT-D3-20 |
| A walking character | a fifth larger, the same size it was at its desk | `05-elevator-today-vs-plus20.png` |
| Walking in the corridor under a row of desks | a walker's head already passes behind the nameplate of the desk above it (the corridor is lower than a character is tall). The corridor is 18 px lower and the walker 24 px taller, so it now reaches up over that desk's front panel: as much as 93 px of it overlap the desk above, against as much as 51 today | `05-corridor-today-vs-plus20.png` |
| At the elevator | a waiting character stands as tall as the doors' opening at most; queue spots are 89 px apart in place of 75.5; the lane in front of the doors is 97 × 144 px in place of 84 × 120 | `05-elevator-today-vs-plus20.png` |
| At the snack table | the table top, 60 px up, is at the character's waist rather than its chest; the chat mark and the thought rise with the head | `06-snack-today-vs-plus20.png` |
| At the restroom door | the character's rect, 81 px, is wider than the 64 px door (it was already, at 67.5) and as tall as the door at most | `06-restroom-wait-today-vs-plus20.png` |
| The roster's and the agent card's pictures | unchanged | § 2 item 11 |
| The 3-D floor | unchanged, by § 3.4 | `08-3d-today-vs-coupled.png` shows what it prevents |
| The lobby | unchanged | § 2 item 10 |
| The shipped floor | desks 18 px lower, first column 8 px left, PM office deeper, snack tables and restroom door 24 px lower; zoom at fit unchanged | `02-floor-1280x800-today-vs-plus20.png` |
| A floor whose map an administrator saved | until the map is re-saved with taller slots: every desk drawn, 18 px past the top of its slot, a notice naming each slot, no rugs, and walks that may brush furniture | § 2 item 7; § 4 |
| A phone | 26 px → 32 px at fit; the gain shows after a pinch | `04-phone-390x844-today-vs-plus20.png` |

## 7. The options, and the recommendation

The options differ along two lines: **what is scaled**, and **by how much**.

### What is scaled

- **A. The character alone.** One constant. The chair stays 54 × 64 behind a character whose rect is now 81 px wide, so it all but
  disappears behind its sitter and the character reads as sitting on nothing. Cost: the least. Breaks: the chair's
  look, and § 2 item 4's frame tie, which still has to be mended.
- **B. The character and its chair together (recommended).** § 3. Cost: each theme's chair drawn to a handed
  height, two themes. Breaks: nothing a person sees.
- **C. The whole desk: character, chair, desk, monitor and lamp.** Every desk a fifth larger, so the proportion
  between character and desk stays as it is today, which is the thing the operator asked to change. The box
  widens, the room widens with it, and the fit zoom falls, so most of the gain is lost on the screen. The
  monitor's text grows with it or stops fitting its screen. This was refused once already for the same reason
  (FLOOR.md § 13 decision 82, rejected alternatives: *"scale the whole desk"*).
- **D. Redraw the characters at a larger native size.** There is no native size to raise: the creatures are
  vector drawings made by code, sharp at any zoom. The variant with content is to re-proportion them, a bigger
  head on the same body. That touches every species' recipe, the crest and face tables and the 3-D bodies built
  from the same shapes, and it changes characters the operator has approved on sample sheets (card#12444).
  Not proposed.

### By how much

- **+ 7 % (scale 4.0).** The most that fits the shipped map untouched: the box is 286 against 287 px slots, and
  every walk stays `clear`. No map changes anywhere. It is 6 px on a laptop and hard to see
  (`01-desk-sizes-1280x800.png`, second panel). It does not answer "large".
- **+ 20 % (scale 4.5) (recommended).** § 3. The rect is the door. The shipped map is re-laid inside its grid, so
  the zoom at fit is unchanged. Saved maps need taller slots.
- **+ 25 % (scale 4.6875).** What the proposal's sentence described. 4 px more on a laptop. The rect is taller than
  the doors and the tallest hat reaches over them. The same re-lay holds it with nothing to spare: the bottom
  row's desks end 4 px from the room's front edge in place of 11, so the next thing that grows a desk grows the
  room and lowers the zoom.

**Recommendation: B at + 20 %.** It is the largest size that needs no bigger doors and no bigger room.

### A lever that is not this card

The characters are small partly because the opening view shows the whole room, 1,784 px across. A room two
columns wide, or an opening view framed on the desks rather than the room, would make everything larger at once.
That changes the map or the camera's opening rule, not the character, and it is a different decision. It is named
here so it is not lost.

## 8. The slices

Four pull requests and one operation. Slices 1, 2 and 3 touch different code and different rows of FLOOR.md, and
may be built side by side; slice 4 follows all three. A phrase marked *seen failing* was seen by this plan's
prototype; *must be seen failing* is the builder's to see.

### Slice 1 — the 3-D floor states its own body size

No visible change. `floor/floor-world.js` takes a sitter's height and its chair's width from figures of the 3-D
floor (1.2 units tall, 0.675 wide) where it reads the 2-D character and chair rects (`:549`, `:589`, `:619`), and
`floor3d/view-limits.js:87` takes its nearest distance from the same figure.

- **Check.** `floor-world-probe.mjs` builds the world twice from one scene, once with the shipped
  `desk-layout.js` and once with a copy whose `CHARACTER_SCALE` is 4.5, and the two worlds are equal member for
  member. It must be seen failing before the change; by § 2 item 9 the second world's sitters are 1.44
  units tall.
- **Check.** `tools/design/floor3d.browser.mjs`'s `still` row passes unchanged (run under the heavy lock).
- **Docs.** FLOOR.md § 12 gains a *Floor 3-D body* row and the *Floor 3-D camera* row cites it;
  `plan-13033-stage2-3d-floor.md` § 3.1's sentence that the 3-D height is the 2-D rect's is amended in place with
  the reason.

### Slice 2 — the chair and the frame follow the scale

No visible change at 3.75. `characterOverdraw()` raises the drawn rect by the frame's raise in units over
`FRAME_UNITS_PER_PX`; the chair's rect is the character's width by 8/15 of its height on its foot line; each
theme's `chair()` draws to the height it is handed.

- **Check.** `node tools/design/floor-fixture.browser.mjs --run fx-office --out after.png` gives the same bytes as
  the same command on `dev`. It must be seen failing with the chair's share planted at 9/15.
- **Check.** `tools/characters/selftest.mjs` § 7b and `tools/floor-themes/selftest.mjs`'s sizes leg pass on a copy
  of the tree with `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3 and the box at 305. **Seen failing** today, on
  the prototype: *the character's overdraw in frame units … is SEAT_VIEWBOX*, and *chair's document is 54 × 64,
  drawn scaled by 1.200*.
- **Docs.** FLOOR.md § 12 *Character frame* (the raise stated in units) and § 10.6's chair row (*The desk,
  re-laid*).

### Slice 3 — the shipped map and the fixture maps re-laid

Visible: on the shipped floor the desks stand 18 px lower, the first column 8 px left, the PM office is deeper
with a wider door, and the snack tables and the restroom door stand 24 px lower. § 4's table, applied to
`resources/floor/default.tmj`; the fixture maps of § 5 follow.

- **Check.** `walk-probe.mjs` mode `walks` on the shipped map reports every walk `clear` with the shipped
  `desk-layout.js`, and again with a copy at `CHARACTER_SCALE` 4.5. **Seen failing**: the second run on today's
  map (§ 4's table).
- **Check.** `python3 tools/design/verify-floor.py` is green, G8 and G-scenery among its gates.
- **Check, new.** A leg of G-scenery: no standing piece's drawn rect shares a pixel with a `walls` cell. It must
  be seen failing on § 4's table applied with the snack tables left at rows 51 and 61, which is the defect the
  prototype's pictures show and no gate caught.
- **Check.** `Tests\Feature\Floor\AWalkerKeepsClearOfWallsAndFurnitureTest` passes.
- **Check.** `python3 tools/design/restroom-door-drift.py` passes. It printed OK on the prototype; what it reads
  of the moved door was not examined for this plan.
- **Picture.** The shipped floor before and after at 1,280 × 800, to the operator with the pull request
  (`10-relaid-map-at-todays-size.png` is the prototype's).
- **Docs.** FLOOR.md § 12 *The shipped default's grid* (the aisle, the corridor, the strips) and the
  viewport row it cites, § 10.3; a changelog note.

### Slice 4 — the characters a fifth larger

Visible: § 3. `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3, `FURNITURE_BOX` 440 × 305.

- **Check.** A new leg of `tools/characters/selftest.mjs`: the character rect is no taller than the elevator's
  doors and no taller than the restroom door. It must be seen failing at 4.6875.
- **Check.** `tools/characters/selftest.mjs`, `tools/floor-themes/selftest.mjs`, `python3
  tools/design/verify-floor.py` and `Tests\Feature\Floor\SeatFurnitureNeverOverlapsTest` (AT-D3-20) pass.
- **Check.** `node tools/design/sleeper-zs.browser.mjs` passes: the z's keep out of the monitor, the lamp, the
  desk and the trail at the new scale. Not run for this plan ([§ 13](#13-what-was-validated-and-what-was-not)).
- **Check.** Slice 1's probe still reports the 3-D world unchanged.
- **Check.** `verify-floor.py`'s G-scenery legs read the body's width from FLOOR.md § 12's *Character rect* row,
  so they judge the new size only once that row says 81 × 144. Leg 3 holds the two snack tables' spots a queue
  spacing apart: they are 89.4 px apart and the spacing becomes 89. **Measured** on the prototype with the row
  changed: G-scenery passes. **Seen failing** with the low table two tiles nearer, at today's spacing.
- **Fixtures.** `tools/design/gen-fx-snack.mjs`, `gen-fx-turn-back.mjs` and `gen-fx-helper-returns.mjs` are
  re-run here and in slice 3, and their output committed: the walking runs' clocks are computed from the routes.
- **Pictures.** The set of § 6 from the pull request's own tree, to the operator. The pull request stays unmerged
  until the operator has answered [§ 11](#11-the-question-for-the-operator).
- **Docs.** § 9's list; the changelog note; an upgrade warning in the pull request's body and the release's.

### The operation — the sandbox's saved maps

After slice 4 is merged and deployed to the sandbox, the seat re-saves each map the console lists as failing the
box, with its slots at 305 and room for an 81 px walker, as it did after card#12444. It is not a pull request.

## 9. The documents each slice makes wrong

| Document | What | Slice |
|---|---|---|
| FLOOR.md § 12 *Character rect*, *Character frame*, *Furniture box at the cap*, *Desk element rects* | the figures, and the frame's raise stated in units | 2, 4 |
| FLOOR.md § 12 *Elevator lane*, *Queue spacing*, *Restroom lane*, *Sleeper's z's*, *Snack tables* | the pixel figures each row derives from the rect | 4 |
| FLOOR.md § 12 *The shipped default's grid* and the viewport row it cites | the aisle, the corridor, the margins | 3 |
| FLOOR.md § 5.1, § 10.3, § 10.6 (*The desk, re-laid*), § 4.6 (the office's box) | the rect, the box and the chair | 3, 4 |
| FLOOR.md § 13 | a new decision row: the operator's choice, this shape, the refused options of § 7 | 4 |
| FLOOR.md § 12, a new *Floor 3-D body* row; `plan-13033-stage2-3d-floor.md` § 3.1 | the 3-D height as its own figure | 1 |
| `docs/design/FLEET-STATE.md` § 8.7 | the worked room map's 440 × 276 slot | 4 |
| `docs/changelog.d/` | one note a slice | 1 to 4 |
| The release pull request | the upgrade warning of § 10 | 4 |

`verify-floor.py` reds by itself on § 10.3, § 4.6 and FLEET-STATE § 8.7, and on § 5.1 once § 12's *Character
rect* row is changed (its G4; all measured on the prototype), so those four cannot be forgotten. The
others are found by § 5's `git grep`.

## 10. Conditions that cross a boundary

- **The code and an install's saved maps.** The code declares the box. The console checks a map against it when
  the map is saved; the floor checks it again when it draws. **Nothing checks a saved map at the moment of an
  upgrade**, and neither end can: the maps are the install's data. The release therefore carries an upgrade
  warning: after upgrading, open the console's list of rooms that fail the box and re-save each with desk areas at
  least 305 px tall. A floor whose map is not re-saved still shows every desk and every fact.
- **The 2-D layout and the character tree.** The layout cannot import the tree, so `FRAME_UNITS_PER_PX` and the
  frame's raise are stated on both sides and held equal by `tools/characters/selftest.mjs` § 7b. The layout
  declares, the selftest checks.
- **The 2-D layout and the 3-D floor.** After slice 1 the 3-D floor declares its own body size, and slice 1's
  probe checks that the 2-D scale does not reach it.

## 11. The question for the operator

One question. It does not block slices 1, 2 and 3, which are the same for both sizes.

**How much bigger should the characters at the 2-D desks be?** The proposal you answered on 2026-12-23 said
*"about a quarter larger"*. Worked out against the floor, a quarter is just past the size of the elevator door.

- **A. A fifth larger (recommended).** A character's space is exactly as tall as the elevator's doors, so nobody
  is ever taller than the door they walk through. In a 1,280 × 800 window a character goes from 85 px to 102 px.
  The shipped floor has 11 px to spare in front of its bottom desks. Example: `01-desk-sizes-1280x800.png`, third
  panel; `05-elevator-today-vs-plus20.png`.
- **B. A quarter larger.** 106 px in the same window, 4 px more than A. The tallest character, the carrot,
  reaches just over the top of the elevator door, by half a pixel, and the shipped floor has 4 px to spare, so
  the next change that makes a desk taller makes the room taller and everything a little smaller. Example:
  `01-desk-sizes-1280x800.png`, fourth panel.
- **C. Only as much as fits with no map change.** 91 px, 6 px more than today. No floor map anywhere has to be
  touched. Example: `01-desk-sizes-1280x800.png`, second panel.

Recommendation: **A**. B is a visible 4 px for a permanent tight fit; C is too small to answer the request.

Decided by the seat, and reversible, so not asked: the helpers keep their size (§ 3.5); the 3-D floor keeps its
size (§ 3.4); the chair grows with its sitter (§ 3.3); the shipped floor is re-laid inside its grid (§ 4). Say so
if any of these is wrong.

## 12. What could falsify it, and what is not defended

- **A saved map with no room to grow.** A room whose desks stand under a wall with less than 18 px above or below
  has to be re-drawn, not only re-saved. `solo-cubicles.json` is the repository's example (§ 5). The check: the
  console's list after the upgrade.
- **A species whose sleeping z's no longer clear the furniture.** In units the monitor and the lamp are smaller
  and lower against a larger character, and the character's rect reaches further under each. The check:
  `sleeper-zs.browser.mjs` in slice 4, which judges exactly this. If it reds, the z's layout is re-fitted with
  that tool and the operator sees the sleeping desk before the merge. On the one sleeper photographed the z's
  stand clear (`09-sleeper-today-vs-plus20.png`).
- **A face behind the lamp.** The lamp's rect and a 13.5 px wider character overlap by 36.5 px in place of 29.75.
  The check: the widest species at the widest girth, by eye, on
  slice 4's pictures. Not measured here.
- **A walker over the desk above it.** § 6's corridor row is the re-lay's visible cost, and the operator may find
  it too much on slice 3's and slice 4's pictures. The remedy that keeps the zoom is a shallower back strip traded
  for corridor, which the elevator walkway limits; the remedy that costs zoom is three more rows of tiles. Neither
  is proposed until the picture is judged.
- **The bottom row near the room's edge.** 11 px is what the re-lay leaves. A later change that grows the box by
  more than that grows the room. Not defended here: it is the next change's cost.
- **Not defended: two faults at once.** A saved map that is both too small and being edited while the upgrade
  lands is the console's existing refusal, unchanged.
- **Not defended: a scale above 4.5 with today's doors.** Slice 4's door check refuses it by name.

## 13. What was validated, and what was not

Validated, on prototype copies of the tree (Appendix A):

- The desk's rect table at scales 3.75, 4.0, 4.5 and 4.6875, and the box each needs.
- The fit zoom in five windows, and that it is the same before and after with the re-laid map.
- That the shipped map keeps every walk `clear` up to a 72 px body and loses it at 73.8, which passages cause it,
  and that § 4's re-lay restores every walk at 81 px. At 84.4 px every walk was `clear` on the re-lay before the
  tables and the door were moved, with 312 px slots; it was not re-run on the final map with those slots.
- That `verify-floor.py` accepts the re-laid map and reds only on the three document rows, and passes whole on it
  at today's scale.
- That the two selftests red today on a changed scale, on the frame and on the chair, and that the frame's check
  passes once the raise is in units.
- That the 3-D floor's bodies grow with the 2-D scale today, by reading the code and by one pair of pictures, in
  which the larger body covers its chair.
- The pictures of [§ 6](#6-every-consequence-a-user-sees), each looked at.

Not validated:

- **No PHP test was run**, AT-D3-20 and `AWalkerKeepsClearOfWallsAndFurnitureTest` among them. The node probes
  they drive were run by hand where this plan says so.
- **`sleeper-zs.browser.mjs` was not run** at the new scale.
- **The prototype's chair** is today's drawing scaled by the painter, so its lines are a fifth thicker than
  slice 2 will draw them.
- **The fixture maps other than the shipped default were not re-laid.** Every picture here is of a run that draws
  the shipped default (`@json:resources/floor/default.tmj` in its fixture), so none of them depends on those maps.
  The walking runs' message times were generated for today's routes, so a walker in those pictures may stand a
  little earlier on its way than it will once slice 3 regenerates the fixtures.
- **The cottage theme** was not photographed.
- **No saved map of any install was read**, the sandbox's included. How many have slots under 305, and how many
  have room to grow, is not known.
- **A real phone and a real trackpad** were not used; the phone's figures are a 390 × 844 headless window.
- **Whether the operator reads + 20 % as "large"** is the question of § 11.

## 14. Where the earlier draft is contradicted by the code

An unbuilt draft of this seat's, dated 2026-12-23, is not ratified. It recommended + 12 %. Six of its statements,
given here in this plan's words and not the draft's, do not hold:

1. That the elevator's 84 × 144 px includes its header and frame. The leaves alone are 84 × 144; the 6 px frame
   and the 14 px header are outside them (`floor-layout.js:476-480`). This is what made the draft stop at + 12 %.
2. That even the smallest step breaks the shipped map. Up to scale 4.0 the box fits the 287 px slots and every
   walk stays `clear` (§ 4).
3. That the chair scales with its sitter by construction. Its height is fixed and its drawing is 54 × 64 (§ 2
   item 3).
4. That the 3-D bodies stay as they are unless someone chooses to change them. The 3-D floor reads the 2-D rect
   (§ 2 item 9), so keeping them is slice 1's work.
5. That a walker's feet stay on the same route because the router walks points. The tier a route is found at
   depends on the body's width, and the shipped map loses `clear` (§ 4).
6. That moving the tests which re-derive pixel figures is the bulk of the work. Two files state a figure (§ 5);
   the work is the map, the chair and the 3-D floor.

It also did not see the frame's tie to the scale (§ 2 item 4) or the walkway behind the top row (§ 4).

## Appendix A — the prototype, and how to re-measure it

Each prototype is a copy of the tree (`rsync -a --exclude=.git`) with these edits. `S` is the scale.

- `server/public/js/floor/desk-layout.js`: `CHARACTER_SCALE = S`; `FRAME_UNITS_PER_PX = 108 / (18 × S)`; in
  `characterOverdraw()`, `const top = c.y - 33.6 / FRAME_UNITS_PER_PX;`; the chair's rect
  `{ x: sitter, y: slab + FOOT_UNDER_SLAB - ch * 8 / 15, w: cw, h: ch * 8 / 15 }`.
- `resources/floor/furniture-box.js`: the height `leastBoxHeight(440, { w: 18, h: 32 })` prints for that copy.
- `resources/floor/default.tmj`: § 4's table.

1. **The rect table and the box.** In a copy: `node -e "import('./server/public/js/floor/desk-layout.js').then(L =>
   { const c = { w: 18, h: 32 }; console.log(L.leastBoxHeight(440, c), L.deskRects({ width: 440, height:
   L.leastBoxHeight(440, c) }, c)); })"`.
2. **The crest and face figures.** `node -e "import('./resources/characters/creatures.js').then(C =>
   console.log(C.STAND_TOP, C.FACE_TOP))"`; the median and the least are read from the tables.
3. **The walk tiers.** `echo '{"mode":"walks","map":"resources/floor/default.tmj"}' | node
   server/tests/Feature/Floor/walk-probe.mjs server/public/js/wire`, in a copy at each scale, counting `walks` by
   `who`, `kind` and `tier`.
4. **The re-lay.** The same command in a copy with § 4's map, and `python3 tools/design/verify-floor.py` there.
5. **The fit zoom and the pictures.** A page served by `tools/design/served-pages.mjs`'s `serve()` from the copy,
   over the fixture run `floor_rides` with its stream messages dropped, opened by
   `tools/design/headless-chromium.mjs`'s `browser()` at the window's size under reduced motion; the zoom is a
   drawn element's width on the screen over its width in the scene. The walking pictures are the runs
   `mass-departure`, `two-visitors` and `queue-of-three` with motion on, photographed at a fixed time. Each run
   held `~/.cache/coord/heavy.lock`.
6. **The maps.** A script over `git ls-files '*.tmj' '*.json'` that finds every object with `layers` and
   `tilewidth`, reads its `desks` object layer at any depth, and prints each map's slot heights and, for each
   slot, its `y` less the foot of the nearest slot above it in its column.

The pictures, under `/home/mezzanine/.cache/coord/uat-out/c15491-2d/`:

| File | What it shows |
|---|---|
| `01-desk-sizes-1280x800.png` | one desk at fit in a 1,280 × 800 window, enlarged three times: today, + 7 %, + 20 %, + 25 % |
| `02-floor-1280x800-today-vs-plus20.png` | the whole floor at fit, today over + 20 % with the re-laid map |
| `03-floor-1400x1000-today-vs-plus20.png` | the same in a 1,400 × 1,000 window |
| `04-phone-390x844-today-vs-plus20.png` | a phone, upright, side by side |
| `05-elevator-today-vs-plus20.png` | two characters walking out to the elevator, against its doors |
| `05-corridor-today-vs-plus20.png` | two walkers in the corridor under the top row of desks |
| `06-snack-today-vs-plus20.png` | two at the snack table, at two moments |
| `06-restroom-wait-today-vs-plus20.png` | the whole floor with one character waiting by the restroom door |
| `07-helpers-today-vs-plus20.png` | a desk with eight helpers |
| `08-3d-today-vs-coupled.png` | the 3-D floor today, and with the 2-D scale changed and nothing else: what § 3.4 prevents |
| `09-sleeper-today-vs-plus20.png` | a sleeping desk |
| `10-relaid-map-at-todays-size.png` | the shipped floor today over the re-laid map with characters at today's size: slice 3 alone |
| `today-*.png`, `plus07-*.png`, `plus20-*.png`, `plus25-*.png`, `relaid-*.png` | the single shots the sheets are made from |
