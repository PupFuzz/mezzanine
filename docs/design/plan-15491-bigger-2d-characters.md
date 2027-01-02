# Plan — bigger characters at the desks of the 2-D floor (card#15491)

**Status:** a design and a build plan, revision 2 of 2027-01-02, after a design review of the first. Nothing is
built. What the review changed is listed in [§ 15](#15-what-revision-2-changed). It answers the operator's choice of 2026-12-23 recorded on
card#15491 (comment 22957): *"Bigger characters at the 2D desks: YES (large; design first)."* The card's rule holds
for every slice below: proposals come with before-and-after pictures, and nothing that changes the look merges
until the operator has picked.

**Scope:** the size a seat's character is drawn at on the 2-D floor (`/floor/{floor}`), at its desk and walking,
and what that size moves: the chair behind it, the furniture box, the shipped default map, the lounge and cubicle
maps and the fixture maps, the sleeper's crest table and some roster pictures. The 3-D floor's bodies and
furniture, the lobby, the helpers (interns), the desk, the monitor and every fact a desk shows keep their size.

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
  it walks through. At a quarter the tallest one, the carrot, reaches half a pixel over the door's top, and the
  space round every character is 6 px taller than the door. On the screen the two differ by 4 px in a laptop
  window. The seat has ruled for a fifth ([§ 11](#11-the-size-decided)).
- **What it costs you on the floor.** The room keeps its size, so nothing gets smaller to pay for it: the floor's
  zoom at first sight is the same in every window measured. To make room, the shipped floor's desks stand 18 px
  lower, the first column of desks 8 px further left, the PM office is three tiles deeper with a door one tile
  wider, and the snack tables and the restroom door stand three tiles lower. A character walking past under a row
  of desks now reaches up over the front of the desk above it (`05-corridor-today-vs-plus20.png`).
- **What it costs a floor whose map somebody drew and saved.** More than a re-save. Until its map is re-drawn,
  such a floor shows every desk and every fact, with a notice naming each desk area that is too small and without
  the rugs, and its characters walk through furniture on their way to the elevator: measured on the shipped floor
  of today standing in for a saved one, every seat's walk to and from the elevator and five in six of the helpers'
  brush or cross the furniture beside them. Making each desk area taller is not enough by itself. The release
  carries the recipe ([§ 10](#10-conditions-that-cross-a-boundary)), and the quick route for a floor that was
  close to the shipped one: remove its saved map, and it returns to the new shipped floor.
- **The aimla floor is such a floor.** Its lounge map was saved through the console. This plan re-lays it and
  the seat re-saves it after the release ([§ 4.2](#42-the-lounge-floor)).
- **What stays.** The 3-D floor's characters and furniture keep their size, the lobby, the helpers, every fact and
  word on a desk, and how the floor is panned and zoomed. The 3-D floor does follow where things stand: its desks,
  wall, tables and door move with the map, as they do in 2-D.
- **What else changes a little.** A sleeping character's picture in the roster, and a few of those with a `?` or
  `!` over them, are framed slightly differently, because the desk's edge sits lower on a larger character
  (`11-roster-pictures-today-vs-plus20.png`).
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
([§ 4](#4-the-maps-re-laid-inside-their-own-grids)).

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
11. **The roster's pictures are cut in the tree's units** (`floor/agent-picture.js:11-13`), so their size does not
    change with the scale. Their content can: each is drawn with the desk's edge and the clear rects the layout
    gives (`agent-picture.js:38-43`), and both move in units when the scale does (§ 3.2).
12. **The desk's edge is a share of the rect.** `deskTopShare()` gives every pose the height at which the desk's
    top crosses the character. The foot line is fixed in pixels (item 2), so that share changes with the scale.

## 3. The chosen shape

**The seat's character is drawn at `CHARACTER_SCALE` 4.5: a rect of 81 × 144 px, a fifth larger than today, on
the 2-D floor, sitting and walking. Everything inside the character's frame grows with it, with one exception
stated in § 3.2. The chair's back grows with its sitter. Nothing else at the desk changes size.**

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
the `?` and `!` markers, the standing crest and face tables and the z's sizes are all stated in units inside that
frame, so they grow with the character. The box is then 60 + 1 + 25.2 + 144 + 74 = 304.2, so **305**.

The thought trail's three circles keep their pixel sizes. They are spaced further apart over a longer gap, which
is the rule they already have (`trailCircles()`, `desk-layout.js:568`).

**One thing inside the frame does not simply scale: where the desk's edge crosses the character.** The foot line
is a fixed 26 px under the desk's top, so on a larger character the edge sits lower in units. **Measured**
(Appendix A item 7): the edge is at unit 150.4 today and at 157.33 at 4.5. Three things read it:

- **The sleeper.** `sleepDocument()` rests the head on that edge, so every sleeper's head lies 6.93 units lower.
  The crest table that says where a sleeper's ink ends (`CREST_TOP`, `creatures.js:2594`) is a table of fixed
  numbers and does not follow. Measured over 40 keys of each of its 51 rows, the topmost ink moved 6.93 units in
  every row; the table sits 0.01 to 14.05 units over the ink today and 6.94 to 20.98 at 4.5. The z's, which start
  from the table, then stand that much further from the head (`09-sleeper-today-vs-plus20.png`, middle panel).
- **The roster's pictures.** `agent-picture.js:43` passes the same edge to the picture of a sleeper and the same
  clear rects to a marked one ([§ 6](#6-every-consequence-a-user-sees)).
- **The check.** `tools/characters/selftest.mjs:835` holds the table at or above the ink and says nothing when
  the table is far above it, so it stays green on a stale table.

**Chosen: the table is re-measured at the new edge, and its check made two-sided.** Slice 4 raises every row by
what the scan prints at the new edge (`sleeper-zs.browser.mjs` prints the scan's crest tops; a prototype with
every row 6 units lower in the frame leaves the ink 0.94 to 15 units under the table, as today). The selftest
gains the other side: the closest row lies within 2 units of its ink. That reds today's table at 4.5 (6.94) and
passes today's at 3.75 (0.01), so a later change of scale or of the foot line cannot leave the table behind again.

Two other shapes were weighed:

- *State the table from the edge* (a rise above the desk, so it follows by itself). It is the more durable shape,
  and it costs passing the edge to two readers that take no edge today: the marker's size (`markerStand()`,
  `creatures.js:2857`) and the bubble's seat over a sleeper. Not chosen: the two-sided check gives the same
  protection with one table edit.
- *Scale the foot line with the character* (26 → 31.2 px), so the edge stays at unit 150.4 and every pose is
  today's drawing exactly, sleepers and their roster pictures included. It is the cleanest inside the frame. It
  costs 5 px of visible character (112.8 px over the desk in place of 118, a plain + 20 % in place of + 28 %),
  and it changes how every picture the size was ruled on looks. Not chosen for that reason; it is the seat's to
  reverse, and slice 1 would then pin the 3-D seat height as well, which reads the same figure.

### 3.3 The chair grows with its sitter

The chair's rect is the character's width and 8/15 of its height (64 of 120 today), standing on the character's
foot line. Each theme draws its chair back to the height the layout hands it, as it already draws a rug to a
handed size, scaling the drawing's coordinates and keeping its line widths. At 3.75 the drawing is today's, byte
for byte, in both themes.

### 3.4 The 3-D floor keeps its own sizes, and follows the 2-D floor's places

The 3-D world is built from the 2-D scene (`floor/floor-world.js`), so "the 3-D floor does not change" has to be
said figure by figure.

**Pinned by slice 1 — a 3-D viewer sees these exactly as today:**

| Figure | Where it is read from the 2-D layout today |
|---|---|
| a sitter's height, 1.2 units, and so every walker's, which takes its seat's | `floor-world.js:589`; `floor3d/body-paint.js:88`, `:116` |
| the chair's and the seat's width | `floor-world.js:549`, through the 2-D chair's rect |
| how far beside the sitter its screen words and its bubble stand | `floor-world.js:619` |
| the nearest the camera may come | `floor3d/view-limits.js:87` |

The 3-D chair, the seat fit, the snack table's waist height and the camera's nearest approach were all built
against a body of 1.2 units (`plan-13033-stage2-3d-floor.md` § 3.1; `plan-15491-rounder-3d-furniture.md` § 3.6).
Without the pin the 3-D body grows a fifth and covers its chair (`08-3d-today-vs-coupled.png`).

**Allowed to follow — the 3-D floor shows the same places as the 2-D floor:**

- **The map.** The re-laid desks, wall, tables and door stand where the map puts them in both views. This is a
  visible change to the 3-D floor, and it is slice 3's.
- **The walks.** Both views draw one set of routes. A 3-D walker, still 1.2 units tall, walks the routes found
  for the larger 2-D body, so it keeps 6.75 px more from walls and furniture, and walkers waiting in a line stand
  89 px apart in place of 75.5.
- **The rugs and the notice.** A floor whose saved map is too small loses its rugs in 3-D as in 2-D.
- **Figures the 3-D world carries and does not draw from.** Each label's model holds the 2-D element it was made
  from, the bubble's rect among them, and the chair part holds the 2-D chair's height. The labels are placed from
  the desk's foot and the monitor's top (`anchor3d()`, `floor-world.js:341`; `beside`, `:619`), which do not move.
  Read from the code; that nothing else in `floor3d/` draws from those carried figures was not traced
  ([§ 13](#13-what-was-validated-and-what-was-not)), which is why slice 1's check compares pictures as well.

### 3.5 What is deliberately left alone

- **The helpers.** They stay 35 × 56. The operator ruled on their height on 2026-10-27, *"The subagent height is
  good"* (FLOOR.md § 13 decision 85), and the choice this plan answers names the characters at the desks. A seat
  is 2.1 times a helper's height today and 2.6 times after (`07-helpers-today-vs-plus20.png`). Growing them is a
  separate step with its own picture, since it moves the couch rows and the facts above them.
- **Where the character sits.** Its centre stays at a third of the desk's width (the operator's ruling of
  2026-10-06, `desk-layout.js:467`), so a wider character's rect reaches 6.75 px further under the monitor on one
  side and under the lamp on the other. Both are drawn in front of the character, as the pictures show, so neither
  loses anything; the character's sides are covered a little more.
- **The foot line.** `FOOT_UNDER_SLAB` stays 26 (§ 3.2 says what that costs and the alternative).

## 4. The maps, re-laid inside their own grids

A taller box and a wider walker both press on a map. Two figures decide whether a map still works: each desk area
(slot) must hold the 305 px box, and each passage a character walks must hold an 81 px body with its clearance.

### 4.1 The shipped map

**Measured** — `resources/floor/default.tmj` as it is today, at each size (Appendix A item 3). The probe routes
324 walks: each of six seats to and from the elevator, the snack table and the restroom door, and each of 48
helpers the same.

| Case | Walks not at `clear`, of 324 |
|---|---|
| today, and at + 7 % (box 286 inside the 287 px slots) | none |
| the body's width alone, box held at 276: 73.8 px (scale 4.1) and 81 px (4.5) | 12: four seats' walks to and from the elevator `feet`; the PM desk's four to the snack table and the restroom `snug` |
| **+ 20 % as the floor would really draw it** (box 305 standing on the foot of a 287 px slot) | **100**: all 12 seat walks to and from the elevator `feet`; 80 of the helpers' 96 `feet`; one seat's four walks to the snack table and the restroom `feet`; the PM desk's four `snug` |
| + 20 %, every slot grown 18 px upward | the same 100 |
| + 20 %, every slot grown 18 px downward and nothing else | 12, as for the width alone; and the PM desk's slot then crosses its office's wall |

At `feet` a walker's body is drawn through the furniture beside it. Three things cause it. A box stands on its
slot's foot (`slotOrigin()`, `scene.js:724`), so a taller box fills the 24 px strip behind the top row, which is
the walkway to the elevator: that is the third and fourth rows. The aisle between the first and second columns of
desks is 80 px and the PM office's doorway 96 px, both under the 97 px an 81 px body needs: that is the second
and fifth.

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

**Measured** on that map: every walk is `clear` at 81 px; no standing piece shares a pixel with a wall
(Appendix A item 8); and `verify-floor.py` reds only on the places the documents state the figures
([§ 9](#9-the-documents-each-slice-makes-wrong)), G-scenery passing with the document's *Character rect* row set
to 81 × 144. At today's size the same map passes `verify-floor.py` whole (*ALL D3 CHECKS PASS*) with every walk
`clear`, so the re-lay can ship first, on its own, and be judged on its own picture
(`10-relaid-map-at-todays-size.png`).

The snack tables' row was found on the pictures, not by a check: with the wall moved and the tables left, the
tall table stands across the PM office's wall, and no gate reds on it. Moving the tables alone reds
`verify-floor.py`'s G-scenery leg 3 (the low table's visitor inside the restroom door's clearance), which is why
the door moves too. Slice 3 adds the gate (§ 8).

**One decision is left to slice 3: the bottom row 8 px lower** (seat ruling on the review). The corridor under
the top row is lower than a character is tall today, and a walker in it already passes behind the nameplate of
the desk above. The re-lay makes the corridor 18 px lower and the walker is 24 px taller, so its eyes now pass
over that desk's front panel (`05-corridor-today-vs-plus20.png`). FLOOR.md accepts the overlap; it looks worse.
The bottom row has 11 px in front of it. **Measured**: with that row at y 388 (corridor 59 px, 3 px in front)
every walk is `clear` at both sizes and `verify-floor.py` passes whole at today's size; at y 391 (corridor 62 px,
nothing in front) every walk is `clear` too. Slice 3 takes y 388 if the front margin still reads right on its
picture, and otherwise keeps y 380 and records the overlap as accepted. The prototype's picture of y 388:
`12-bottom-row-388.png`. On it the gain is small: the walker's eyes still pass over the desk's front, 8 px
lower, and the bottom row's nameplates stand 3 px from the room's edge. This plan does not recommend it on that
picture; the decision is slice 3's, on its own.

### 4.2 The lounge floor

`server/tests/Feature/Floor/fixtures/maps/lounge-floor.json` is a second layout with five desks, and it is a real
floor's map: FLOOR.md § 13 row 112 records that it was given to the aimla floor by saving it through the console.
Its front row starts at y 400, so a 305 px slot there would end at 705 on a 696 px grid, and its front-left desk
stands in an office whose doorway is 96 px.

**Measured**, of its 270 walks:

| Case | Walks not at `clear` |
|---|---|
| today | none |
| + 20 %, the map as it stands | the office desk's six, all `feet` |
| + 20 %, every slot 305 and the front row raised to y 384 | the same six, `snug` |
| **+ 20 %, that and the office's doorway one cell wider** | **none**; none at today's size either |

**The re-lay:** all five slots 440 × 305; the back row keeps y 24 and grows down; the front row moves from y 400
to **y 384**, its top on the foot of the office's wall and 7 px left in front of it; the office's doorway loses
the wall cell at column 63 (96 → 104 px). No standing piece shares a pixel with a wall. Pictures:
`13-lounge-today-vs-plus20.png`. `TheLoungeFloorRoutesEveryWalkTest` requires `clear` of every walk on this map
(its line 110), so it reds at + 20 % on the map as it stands and is slice 3's and slice 4's to keep green.

### 4.3 The cubicle floor

`fixtures/maps/solo-cubicles.json` walls each of six desks into a cubicle 296 px high inside, which a 305 px slot
does not fit. It has no snack table and no restroom door, so only its elevator walks route.
`AWalkerKeepsClearOfWallsAndFurnitureTest` allows `snug` here and forbids `feet` (its line 249).

**Measured**, of its routed walks:

| Case | Not at `clear` |
|---|---|
| today | one desk's two, `snug` |
| + 20 %, the map as it stands | one desk's two `snug`, another's two `feet` |
| + 20 %, the outer walls two tiles further out and every slot 305 | the same |
| **+ 20 %, that and the wide plant in the second cubicle's lane swapped for the narrow one against the wall** | **one desk's two, `snug`; no `feet`**. At today's size every routed walk is `clear` |

**The re-lay:** the top wall row moves from row 12 to 10 and the bottom from row 88 to 90, the four upright walls
and the floor tint extended to meet them, on the same 1,952 × 808 grid; the slots are 440 × 305 at y 92 and
y 412; the 80 px plant at column 147, row 49 becomes the 28 px plant at column 152. No standing piece shares a
pixel with a wall. Pictures: `14-cubicles-today-vs-plus20.png`.

### 4.4 A map somebody saved

Every other stored map is an install's data and is not in the repository. What § 4.1's table says of today's
shipped map is what to expect of a saved map that resembles it, and the steps that mend it are the re-lay's, not
one number ([§ 10](#10-conditions-that-cross-a-boundary) has the recipe the release carries).

**A save can leave a desk area across a wall, and nothing says so.** Route: an administrator makes each desk area
of a map like today's shipped one 18 px taller downward and saves. The PM desk's area, y 24 to 329, crosses that
office's wall at y 312. `DeskSlots::refusals()` holds slots to each other and to the box and does not read walls
(`server/app/Floor/DeskSlots.php:44`), so the save is accepted; the floor then draws that desk with no rug
(`rugRect()`, `scene.js:739`, drops a rug whose box shares a pixel with a wall) and its walks stay at `feet`.
**Proposed, as slice 5:** the console's Room maps list, which already names the rooms whose map is smaller than
the box, also names a desk area that shares a pixel with a wall. It is a line in a list and refuses nothing. A
refusal at the save would change what the console accepts, which is the operator's to rule, and is not proposed:
a map with a desk drawn against a wall on purpose is legitimate, and the repository's own blocked fixtures
(§ 8, slice 3) show such maps exist.

## 5. The populations

The first draft of this plan listed its populations by hand and missed members of three of them: a real floor's
map, two maps embedded in a fixture, and a reader of the desk's edge. Each population below is therefore a
command, its output on 2027-01-02 is stated as classes, and **the builder of each slice re-runs the command at
build time and accounts for every line it prints**, not for this plan's list.

### 5.1 Every map in the repository with desk areas

The script is [Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it) item 6, in full. It walks every
tracked `.tmj` and `.json`, finds every map at any depth, embedded ones included, and prints its slot heights. Run
as `python3 slots.py 305 | grep -v 'heights \[48\]'`, it prints these:

| Map | What it needs |
|---|---|
| `resources/floor/default.tmj` | § 4.1 |
| `fixtures/maps/lounge-floor.json` | § 4.2 |
| `fixtures/maps/solo-cubicles.json` | § 4.3 |
| `fixtures/maps/pet-none.json`, `restroom-back.json`, `restroom-corridor.json`, `restroom-none.json`, `restroom-one-spot.json`, `restroom-sealed.json`, `snack-moved.json`, `snack-none.json`, `snack-sealed.json` | each is the shipped default with one thing changed; re-made from the re-laid default with the same one thing |
| `fixtures/fx-office.json`, runs `fx-office-grouped` and `fx-office-helper` (embedded) | the same |
| `fixtures/fx-elevator.json`, runs `walled-in` and `overflow-leaves` (embedded) | the same; `ASeatLeavesByTheElevatorAndReturnsByItTest` reads both |

The lines the `grep` drops are the maps whose slots are 48 px tall: they are under today's box already, on
purpose, and stay. The script prints *NOT READ* for the runs whose slot is written `@box.height`; those follow
the box.

### 5.2 Every test and tool that reads a map or a walk's tier

`git grep -lE "default\.tmj|fixtures/maps/|walk-probe" -- server/tests tools`. On 2027-01-02 it names:

- the tests `ACharacterTakesARestroomBreakTest`, `ACharacterVisitsTheSnackCornerTest`,
  `ASeatLeavesByTheElevatorAndReturnsByItTest`, `AWalkerKeepsClearOfWallsAndFurnitureTest`,
  `AnAssetThatFailsToLoadLeavesEveryFactOnTheDeskTest`, `AnInternThatReturnsTurnsBackToItsStoolTest`,
  `SeatFurnitureNeverOverlapsTest`, `TheHarnessFetchIsNoWiderThanThePagesTest` and
  `TheLoungeFloorRoutesEveryWalkTest`, and the trait `DrivesTheFloorScreen`;
- the probes `fleet-client-probe.mjs`, `floor-world-probe.mjs`, `tile-seams-probe.mjs` and `walk-probe.mjs`;
- the tools `gen-fx-snack.mjs`, `restroom-door-drift.py`, `verify-floor.py` and
  `tools/floor-themes/selftest.mjs`;
- the fixture files that name the shipped map by reference (`@json:resources/floor/default.tmj`), which follow
  it with no edit.

Slices 3 and 4 run every test it names. Only the two tests § 4 cites were read for this plan.

### 5.3 Every reader of the character's size

`git grep -lE "CHARACTER_SCALE|walkerSize|deskTopShare|characterOverdraw|queueSpacing|doorLane|FURNITURE_BOX|FRAME_UNITS_PER_PX|FOOT_UNDER_SLAB" -- server/public/js resources tools server/app`

| Reader | What it does with the size | Section |
|---|---|---|
| `floor/desk-layout.js`, `resources/floor/furniture-box.js`, `app/Floor/FurnitureBox.php` | the rect, the chair, the frame, the box | § 3 |
| `resources/characters/creatures.js`, `index.js` | the frame's units; the sleeper on the desk's edge | § 3.2 |
| `floor/agent-picture.js` | the roster's pictures: the desk's edge and the clear rects | § 3.2, § 6 |
| `floor/scene.js`, `painter.js`, `walk-parts.js`, `walks.js`, `trips.js` | the walker's size, queue spacing, the lanes, the slot's box | § 4, § 6 |
| `floor/floor-world.js`, `floor3d/view-limits.js` | the 3-D floor | § 3.4 |
| `tools/characters/selftest.mjs`, `digest.mjs`, `sheet.browser.mjs`, `harness.html`; `tools/design/sleeper-zs.browser.mjs`, `verify-floor.py`; `tools/floor-themes/selftest.mjs`; `tools/floor-models/sheet3d.browser.mjs` | checks and sheets that follow the constants | § 8 |

`walks.js`, `trips.js`, `painter.js`, `digest.mjs`, `sheet.browser.mjs`, `harness.html` and `sheet3d.browser.mjs`
were found by this command and not read for this plan; the builder reads each.

### 5.4 Maps stored on an install

They are in each install's database. Its slots were at least the box of the day a map was saved, and the box was
never taller than 287 (`git log -p -- resources/floor/furniture-box.js`), so every stored map's slots are expected
to be under 305. The console's Room maps module lists the rooms whose current map is smaller than the box
(FLOOR.md § 10.6, *Finding them*); after this change that list is the population. The aimla floor's lounge map is
one of them (§ 4.2).

### 5.5 The documents and the stated figures

`git grep -n -E "67\.5|3\.75|\b276\b|135 × 141|1\.6\b" -- docs/design` prints every line that states a figure this
plan moves; [§ 9](#9-the-documents-each-slice-makes-wrong) names the owners.
`git grep -l -E "67\.5|3\.75|\b276\b" -- server/tests tools` prints the tests and tools that state a figure
rather than derive it: two on 2027-01-02, `desk-overlay-probe.mjs` and a comment in `TheDeskIsReLaidTest.php`.

## 6. Every consequence a user sees

| What | What happens | Evidence |
|---|---|---|
| The character at its desk | a fifth larger; 28 % more of it over the desk; its head rises clear of the monitor's top | `01-desk-sizes-1280x800.png` |
| The chair | its back grows with the sitter and still shows round the shoulders | same picture, second against third panel |
| The monitor and the lamp | the same size, drawn in front of the character; each covers 6.75 px more of the character's rect | § 3.1, § 3.5 |
| The thought bubble | rises with the head: it is set on the character, not on the box (`bubbleSeat()`, `desk-layout.js:701`). Its width and its words do not change | `01-desk-sizes-1280x800.png` |
| The `?` and `!` markers | grow a fifth with the character. Where one stands is fitted between the frame and the furniture, which is smaller against a larger character, so on some species it stands a little differently | `01-desk-sizes-1280x800.png`; `11-roster-pictures-today-vs-plus20.png` |
| A sleeping character | a fifth larger, its head on the desk's edge as today. The edge is 7 units lower on the larger body, so the head lies that much lower in its frame; with the crest table re-measured (§ 3.2) the z's start as close over the head as today | `09-sleeper-today-vs-plus20.png` |
| The facts plate, badges, flag and gauge | unchanged: they stack up from the couch, not from the character (`desk-layout.js:489`) | § 1 table |
| The nameplate and the state chip | unchanged: they hang under the desk's foot | § 1 table |
| The name tags shown when zoomed out | unchanged: they stand over the nameplate (FLOOR.md § 4.2) and are below the character | `02-floor-1280x800-today-vs-plus20.png` |
| The helpers | unchanged in size and place; they look smaller beside a larger seat | `07-helpers-today-vs-plus20.png` |
| A tap or a click on a desk | the desk's whole group is the target (`floor/painter.js:588`); the character's part of it is larger, and it still ends inside its own box | § 2 item 7 |
| Neighbouring desks | no overlap: everything a desk draws is inside its box, and boxes are disjoint (`desk-layout.js:27`) | AT-D3-20 |
| A walking character | a fifth larger, the same size it was at its desk | `05-elevator-today-vs-plus20.png` |
| Walking in the corridor under a row of desks | a walker's head already passes behind the nameplate of the desk above it. The corridor is 18 px lower and the walker 24 px taller, so its eyes now pass over that desk's front panel: as much as 93 px of it overlap the desk above, against as much as 51 today. § 4.1 has the step that may give 8 px back | `05-corridor-today-vs-plus20.png`; `12-bottom-row-388.png` |
| At the elevator | a waiting character stands as tall as the doors' opening at most; queue spots are 89 px apart in place of 75.5; the lane in front of the doors is 97 × 144 px in place of 84 × 120 | `05-elevator-today-vs-plus20.png` |
| At the snack table | the table top, 60 px up, is at the character's waist rather than its chest; the chat mark and the thought rise with the head | `06-snack-today-vs-plus20.png` |
| At the restroom door | the character's rect, 81 px, is wider than the 64 px door (it was already, at 67.5) and as tall as the door at most | `06-restroom-wait-today-vs-plus20.png` |
| The roster's and the agent card's pictures | **some change.** Every sleeping character's picture, and a marked one where the marker stands differently: of 15 pictures tried (five species, asleep, with a `?`, at the keyboard) all 5 asleep and 3 of 5 with a `?` differ from today's; none at the keyboard. Measured on the five sleepers: with the crest table re-measured the eyes sit 0.93 units lower in the picture than today; with it left, 6.93 | `11-roster-pictures-today-vs-plus20.png` |
| The 3-D floor | its bodies, chairs, labels and nearest view keep their size (§ 3.4). Its desks, wall, tables and door move with the map; its walkers take the new routes and stand 89 px apart in a line | `08-3d-today-vs-coupled.png` shows what the pin prevents |
| The lobby | unchanged: its walkers have their own height (`lobby/building-scene.js:61`) | § 2 item 10 |
| The shipped floor | desks 18 px lower, first column 8 px left, PM office deeper, snack tables and restroom door 24 px lower | `02-floor-1280x800-today-vs-plus20.png` |
| The zoom at first sight | unchanged on a floor whose seats all have desks, in every window measured. **A floor with more seats than desks** draws the rest in a bench row one box high under the room (`scene.js:570`), which is 29 px taller; where the window's height limits the fit, that floor opens about 2.4 % smaller (by arithmetic on a 1,280 × 800 window: the room's 864 px and a strip of 292 px against 864 and 321; not rendered). Route: a seventh agent on the shipped map | § 1; § 13 |
| A floor whose map somebody saved | until it is re-drawn: every desk and fact shown, each desk 18 px past the top of its area, a notice naming each area, no rugs in 2-D or 3-D, and walks through furniture (§ 4.1's third row). An older revision of its map with areas under 305 px can no longer be restored: a restore is held to today's box like a save (`Floors::makeCurrent()`, `server/app/Floor/Floors.php:224`) | § 4.1; § 4.4 |
| A phone | 26 px → 32 px at fit; the gain shows after a pinch | `04-phone-390x844-today-vs-plus20.png` |

## 7. The options, and the recommendation

The options differ along two lines: **what is scaled**, and **by how much**.

### What is scaled

- **S1. The character alone.** One constant. The chair stays 54 × 64 behind a character whose rect is now 81 px wide, so it all but
  disappears behind its sitter and the character reads as sitting on nothing. Cost: the least. Breaks: the chair's
  look, and § 2 item 4's frame tie, which still has to be mended.
- **S2. The character and its chair together (chosen).** § 3. Cost: each theme's chair drawn to a handed
  height, two themes. Breaks: nothing a person sees.
- **S3. The whole desk: character, chair, desk, monitor and lamp.** Every desk a fifth larger, so the proportion
  between character and desk stays as it is today, which is the thing the operator asked to change. The box
  widens, the room widens with it, and the fit zoom falls, so most of the gain is lost on the screen. The
  monitor's text grows with it or stops fitting its screen. This was refused once already for the same reason
  (FLOOR.md § 13 decision 82, rejected alternatives: *"scale the whole desk"*).
- **S4. Redraw the characters at a larger native size.** There is no native size to raise: the creatures are
  vector drawings made by code, sharp at any zoom. The variant with content is to re-proportion them, a bigger
  head on the same body. That touches every species' recipe, the crest and face tables and the 3-D bodies built
  from the same shapes, and it changes characters the operator has approved on sample sheets (card#12444).
  Not proposed.

### By how much

- **+ 7 % (scale 4.0).** The most that fits the shipped map untouched: the box is 286 against 287 px slots, and
  every walk stays `clear`. No map in the repository changes; a saved map is touched only if a desk area of it is
  under 286 px. It is 6 px on a laptop and hard to see
  (`01-desk-sizes-1280x800.png`, second panel). It does not answer "large".
- **+ 20 % (scale 4.5) (chosen).** § 3. The rect is the door. The shipped map is re-laid inside its grid, so
  the zoom at fit is unchanged. Saved maps need re-drawing (§ 4.4).
- **+ 25 % (scale 4.6875).** What the proposal's sentence described. 4 px more on a laptop. The rect is taller than
  the doors and the tallest character reaches half a pixel over them. The same re-lay holds it with nothing to spare: the bottom
  row's desks end 4 px from the room's front edge in place of 11, so the next thing that grows a desk grows the
  room and lowers the zoom.

**Chosen: S2 at + 20 %**, the seat's ruling ([§ 11](#11-the-size-decided)). It is the largest size that needs
no bigger doors and no bigger room.

### A lever that is not this card

The characters are small partly because the opening view shows the whole room, 1,784 px across. A room two
columns wide, or an opening view framed on the desks rather than the room, would make everything larger at once.
That changes the map or the camera's opening rule, not the character, and it is a different decision. It is named
here so it is not lost.

## 8. The slices

Four pull requests, one proposed fifth, and one operation. Slices 1, 2 and 3 touch different code and different
rows of FLOOR.md, and may be built and merged in any order; slice 4 follows all three. A phrase marked *seen
failing* was seen by this plan's prototype; *must be seen failing* is the builder's to see. Every slice begins by
re-running § 5's commands.

### Slice 1 — the 3-D floor states its own body size

No visible change. `floor/floor-world.js` and `floor3d/view-limits.js` take the four figures of § 3.4's first
table from figures of the 3-D floor (a body 1.2 units tall, a chair rect 67.5 px wide, a reach of 33.75 px) where
they read the 2-D character and chair rects.

- **Check.** `floor-world-probe.mjs` builds two worlds, **each from a scene built by its own copy of the layout**:
  the shipped `desk-layout.js` and a copy at `CHARACTER_SCALE` 4.5 with its box, over one fixture run that has a
  walker on its way (`mass-departure`). It compares a **named set** and nothing else: every sitter's `h`; every
  desk's `seat.half` and `chair`; every label's anchor (`x`, `depth`, `height`, `beside`); every walker's drawn
  height; and `view-limits.js`'s `distance.min`. The two sets are equal. Feeding one prebuilt scene to both copies
  would make this check unable to fail, and comparing the whole world cannot pass: the routes and the carried
  2-D figures of § 3.4 differ by design. It must be seen failing before the change; by the code, the second
  world's sitters are 1.44 units tall.
- **Check.** The 3-D floor photographed from `dev` and from this slice's tree with the 4.5 copy swapped in, same
  map, same run, same view (`tools/design/floor3d.browser.mjs`'s `still` row, under the heavy lock): the bodies,
  chairs and labels are the same on both. Compared by eye on a sheet; whether that row is byte-stable between two
  runs was not established for this plan.
- **Docs.** FLOOR.md § 12 gains a *Floor 3-D body* row and the *Floor 3-D camera* row cites it;
  `plan-13033-stage2-3d-floor.md` § 3.1's sentence that the 3-D height is the 2-D rect's is amended in place with
  the reason, and gains § 3.4's two lists.

### Slice 2 — the chair and the frame follow the scale

No visible change at 3.75. `characterOverdraw()` raises the drawn rect by the frame's raise in units over
`FRAME_UNITS_PER_PX`; the chair's rect is the character's width by 8/15 of its height on its foot line; each
theme's `chair()`, studio's and cottage's, draws to the height it is handed.

- **Check.** `node tools/design/floor-fixture.browser.mjs --run fx-office --out after.png` gives the same bytes as
  the same command on `dev`, **once for each theme**. No fixture run draws a cottage floor today
  (`grep -l cottage server/tests/Feature/Floor/fixtures/*.json` prints nothing), so the slice adds one run that
  does and photographs it on `dev` first. It must be seen failing with the chair's share planted at 9/15, in each
  theme.
- **Check.** `tools/characters/selftest.mjs` § 7b and `tools/floor-themes/selftest.mjs`'s sizes leg pass on a copy
  of the tree with `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3 and the box at 305. **Seen failing** today, on
  the prototype: *the character's overdraw in frame units … is SEAT_VIEWBOX*, and *chair's document is 54 × 64,
  drawn scaled by 1.200*, for both themes.
- **Docs.** FLOOR.md § 12 *Character frame* (the raise stated in units) and § 10.6's chair row (*The desk,
  re-laid*).

### Slice 3 — the three maps re-laid, and every map made from the shipped one

Visible: § 4.1's changes on the shipped floor. § 4.1, § 4.2 and § 4.3 applied to `default.tmj`,
`lounge-floor.json` and `solo-cubicles.json`; every other line § 5.1's script prints re-made from the re-laid
default with its one change.

- **Decision.** The bottom row at y 388 or y 380 (§ 4.1), on a picture of each at 1,280 × 800 with a walker in
  the corridor, at today's size and with the 4.5 copy swapped in. Recorded in FLOOR.md § 13 either way.
- **Check.** `walk-probe.mjs` mode `walks` on each of the three maps, with the shipped `desk-layout.js` and again
  with a copy at `CHARACTER_SCALE` 4.5 and box 305: every walk of the shipped map and of the lounge `clear`; on
  the cubicles no walk at `feet`. **Seen failing**: the 4.5 run on each of today's three maps (§ 4's tables).
- **Check.** `TheLoungeFloorRoutesEveryWalkTest` and `AWalkerKeepsClearOfWallsAndFurnitureTest` pass, and every
  other test § 5.2's command names.
- **Check.** `python3 tools/design/verify-floor.py` is green, G8 and G-scenery among its gates, and
  `python3 tools/design/restroom-door-drift.py` passes. The latter printed OK on the prototype; what it reads of
  the moved door was not examined for this plan.
- **Check, new.** No standing piece's drawn rect shares a pixel with a `walls` cell, on the **three maps that
  are meant to be good floors**: a leg of G-scenery for the shipped map, and the same rule in the lounge's and the
  cubicles' tests, since `verify-floor.py` opens only the shipped map. **Seen failing** on the prototype's first
  re-lay (the tall snack table across the PM office's wall) and passing on all three re-lays (Appendix A item 8).
  **It is not run over every fixture map:** measured today, `restroom-corridor.json`, `restroom-one-spot.json`,
  `restroom-sealed.json` and `snack-sealed.json` each stand a piece in a wall on purpose, to block a walk.
- **Fixtures.** `tools/design/gen-fx-snack.mjs`, `gen-fx-turn-back.mjs` and `gen-fx-helper-returns.mjs` are
  re-run and their output committed: the walking runs' clocks are computed from the routes.
- **Pictures, to the operator with the pull request.** The shipped floor, the lounge and the cubicles, each
  before and after at 1,280 × 800 (the prototype's: `10-`, `13-`, `14-`); and the decision's pair.
- **Docs.** FLOOR.md § 12 *The shipped default's grid* (the aisle, the corridor, the strips) and the viewport row
  it cites, § 10.3, § 13 row 112's description of the lounge where the re-lay changes it; a changelog note.

### Slice 4 — the characters a fifth larger

Visible: § 3. `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3, `FURNITURE_BOX` 440 × 305, `CREST_TOP`
re-measured.

- **Check, new.** A leg of `tools/characters/selftest.mjs`: the character rect is no taller than the elevator's
  doors and no taller than the restroom door. It must be seen failing at 4.6875. It holds height only; § 6 says
  the rect is wider than the restroom door today.
- **Check, new.** The crest table's other side (§ 3.2): the closest row of `CREST_TOP` lies within 2 units of
  its sleeper's topmost ink. **Seen failing**, by measurement: today's table at 4.5 leaves 6.94 units. It passes
  today's table at 3.75 (0.01, at the selftest's 16 keys a row).
- **Check.** `node tools/design/sleeper-zs.browser.mjs` passes: the z's keep out of the monitor, the lamp, the
  desk and the trail at the new scale and the new table. Not run for this plan
  ([§ 13](#13-what-was-validated-and-what-was-not)).
- **Check.** `tools/characters/selftest.mjs`, `tools/floor-themes/selftest.mjs`, `python3
  tools/design/verify-floor.py`, and every test § 5.2's command names, `SeatFurnitureNeverOverlapsTest`
  (AT-D3-20), `TheLoungeFloorRoutesEveryWalkTest` and `AWalkerKeepsClearOfWallsAndFurnitureTest` among them.
- **Check.** Slice 1's probe still reports its named set equal.
- **Check.** `verify-floor.py`'s G-scenery legs read the body's width from FLOOR.md § 12's *Character rect* row,
  so they judge the new size only once that row says 81 × 144. Leg 3 holds the two snack tables' spots a queue
  spacing apart: they are 89.4 px apart and the spacing becomes 89. **Measured** on the prototype with the row
  changed: G-scenery passes. **Seen failing** with the low table two tiles nearer, at today's spacing.
- **Fixtures.** The three generators of slice 3 are re-run and committed.
- **Pictures, to the operator with the pull request**, from the pull request's own tree: the set of § 6; **a desk
  of the cottage theme, its character sitting and its chair empty, before and after**, which no picture of this
  plan shows; the roster's pictures before and after (`11-` is the prototype's); a sleeping desk; the lounge and
  the cubicles.
- **Docs.** § 9's list; the changelog note; the upgrade warning of § 10 in the pull request's body and the
  release's.

### Slice 5, proposed — the console names a desk area that crosses a wall

§ 4.4. One more line in the console's Room maps list, beside *smaller than the box*. It refuses nothing. The
seat's to take or leave; recommended, because slice 4's release is what sends administrators to re-draw desk
areas.

- **Check.** A feature test saves § 4.1's fifth case (today's shipped map with every slot grown 18 px downward)
  and reads the list: it names the PM desk's area and the wall. It must be seen failing before the change.
- **Docs.** FLOOR.md § 10.6 *Finding them*.

### The operation — the aimla floor's saved map, and any other

After slice 4 is merged and deployed to the sandbox, the seat saves slice 3's `lounge-floor.json` to the aimla
floor through the console, then opens the Room maps list and re-draws or removes each other map it names. It is
not a pull request. Between the deploy and the save, the aimla floor is in § 6's saved-map state; the two are
done in one sitting.

## 9. The documents each slice makes wrong

| Document | What | Slice |
|---|---|---|
| FLOOR.md § 12 *Character rect*, *Character frame*, *Furniture box at the cap*, *Desk element rects* | the figures, and the frame's raise stated in units | 2, 4 |
| FLOOR.md § 12 *Elevator lane*, *Queue spacing*, *Restroom lane*, *Sleeper's z's*, *Snack tables* | the pixel figures each row derives from the rect | 4 |
| FLOOR.md § 10.4 item 4 and § 12's sleeper rows | the crest table re-measured, why, and its two-sided check | 4 |
| FLOOR.md § 12 *The shipped default's grid* and the viewport row it cites | the aisle, the corridor, the margins | 3 |
| FLOOR.md § 5.1, § 10.3, § 10.6 (*The desk, re-laid*), § 4.6 (the office's box) | the rect, the box and the chair | 3, 4 |
| FLOOR.md § 13 | row 112's lounge description (3); the bottom row's decision (3); a new decision row: the operator's choice, the seat's ruling for a fifth, this shape, the refused options of § 7 and § 3.2 (4) | 3, 4 |
| FLOOR.md § 12, a new *Floor 3-D body* row; `plan-13033-stage2-3d-floor.md` § 3.1 | the 3-D sizes as their own figures, and what follows the 2-D floor | 1 |
| FLOOR.md § 10.6 *Finding them* | the list's new line | 5 |
| `docs/design/FLEET-STATE.md` § 8.7 | the worked room map's 440 × 276 slot | 4 |
| `docs/changelog.d/` | one note a slice | 1 to 5 |
| The release pull request | the upgrade warning of § 10 | 4 |

`verify-floor.py` reds by itself on § 10.3, § 4.6 and FLEET-STATE § 8.7, and on § 5.1 once § 12's *Character
rect* row is changed (its G4; all measured on the prototype), so those four cannot be forgotten. The others are
found by § 5.5's `git grep`.

## 10. Conditions that cross a boundary

- **The code and an install's saved maps.** The code declares the box. The console checks a map against it when
  the map is saved or restored; the floor checks it again when it draws. **Nothing checks a saved map at the
  moment of an upgrade, nothing re-draws one, and neither end can**: the maps are the install's data, and a map
  is a drawing whose walls and furniture a program cannot move for its author. No automatic rewrite is proposed.
  The release therefore carries this upgrade warning, in the installer's words:

  > After upgrading, every floor whose map was drawn and saved in the console needs that map re-drawn. Until it
  > is, the floor shows every desk and every fact, with a notice over it, without its rugs, and with characters
  > walking through furniture. The console's Room maps page lists the rooms concerned.
  >
  > **The quick way, for a room that was close to the shipped floor:** press *Remove map*. The room returns to
  > the shipped floor, which is already re-drawn. Or download the new `resources/floor/default.tmj`, make your
  > changes to it, and save that.
  >
  > **To keep your own drawing**, in Tiled: make each desk area 305 px tall by pulling its **bottom** edge down,
  > never its top (a desk stands on the bottom of its area, and the strip behind a row is what characters walk
  > along); move any wall, table or door that the taller area now touches; leave at least 104 px in every doorway
  > and 88 px between two columns of desks that characters walk between. Save, and open the floor: the notice is
  > gone, each desk has its rug, and nobody walks through a desk.
  >
  > An older revision of a map with desk areas under 305 px can no longer be restored.

  Which end declares and which checks: the release declares the recipe; the console's list and the floor's notice
  check the slot's size; **nothing checks the aisle or the doorway**, which an administrator sees only as
  characters crossing furniture. Slice 5 adds the one check of that kind that is cheap. The 104 and 88 px are the
  passages of § 4's three re-lays at which every walk was `clear`, not a bound derived for every map.
- **The 2-D layout and the character tree.** The layout cannot import the tree, so `FRAME_UNITS_PER_PX` and the
  frame's raise are stated on both sides and held equal by `tools/characters/selftest.mjs` § 7b. The layout
  declares, the selftest checks. The desk's edge crosses the same boundary the other way: the layout declares it,
  the tree's crest table depends on it, and after slice 4 the selftest's two-sided leg checks it.
- **The 2-D layout and the 3-D floor.** After slice 1 the 3-D floor declares its own sizes, and slice 1's probe
  checks that the 2-D scale does not reach the named set. The routes cross on purpose (§ 3.4).

## 11. The size, decided

**The seat has ruled: a fifth larger, `CHARACTER_SCALE` 4.5**, recorded on card#15491 after the review of this
plan's first revision. The core shape stands with it: the chair grows with its sitter, the rooms keep their
grids, the 3-D floor's sizes are pinned. Nothing is asked of the operator before the build; the card's rule still
holds the look to the operator's eye, on the pictures each visible slice sends.

What the ruling chose between, for the record:

- **A fifth (chosen).** A character's space is exactly as tall as the elevator's doors. In a 1,280 × 800 window
  a character goes from 85 px to 102 px. The shipped floor has 11 px to spare in front of its bottom desks.
- **A quarter, as the proposal's sentence said.** 106 px, 4 px more. The tallest character reaches half a pixel
  over the door, and the shipped floor has 4 px to spare, so the next change that makes a desk taller makes the
  room taller and everything a little smaller.
- **Only as much as fits with no map change, + 7 %.** 91 px. No map in the repository is touched, and a saved
  one only if a desk area of it is under 286 px.

**What the ruling costs, which the first revision understated:** every saved map has to be re-drawn, not only
re-saved (§ 4.4, § 10), and the aimla floor's is one of them. At + 7 % the aimla floor's is not. That cost was
measured after the pictures the size was judged on, and is stated here so the ruling can be re-read against it.

Also the seat's, and reversible: the helpers keep their size (§ 3.5); the foot line stays 26 px, with the crest
table re-measured (§ 3.2); the bottom row's 8 px (§ 4.1); slice 5.

## 12. What could falsify it, and what is not defended

- **A saved map with no room to grow.** A room whose desks stand under a wall with less than 18 px below has to
  be re-drawn round its walls, as the cubicles were (§ 4.3). The check: the console's list after the upgrade.
- **A saved map whose areas are tall enough and whose passages are not.** Nothing names it (§ 10). What a person
  sees is a character walking through a desk. Not defended beyond the release's recipe and slice 5's line.
- **A species whose sleeping z's no longer clear the furniture.** In units the monitor and the lamp are smaller
  and lower against a larger character, and the head lies lower. The check: `sleeper-zs.browser.mjs` in slice 4,
  which judges exactly this, on the re-measured table. If it reds, the z's layout is re-fitted with that tool and
  the operator sees the sleeping desk before the merge.
- **A pose that reads wrong with the desk's edge 7 units lower on the body.** Every pose that takes the edge is
  drawn against a lower one: hands at the keyboard, a raised hand, the sleeper. The one photographed at a desk
  reads right (`01-`, `09-`). The check: slice 4's pictures, a desk in each pose. If one reads wrong, § 3.2's third
  shape (the foot line scaled) removes the whole class at the cost of 5 px of visible character.
- **A face behind the lamp.** The lamp's rect and a 13.5 px wider character overlap by 36.5 px in place of 29.75.
  The check: the widest species at the widest girth, by eye, on slice 4's pictures. Not measured here.
- **A walker over the desk above it.** § 4.1's decision. If y 388 does not read right either, the remedy that
  costs zoom is three more rows of tiles, and it is not proposed.
- **The bottom row near the room's edge.** 11 px is what the re-lay leaves, 3 px if the row moves. A later change
  that grows the box by more than that grows the room. Not defended here: it is the next change's cost.
- **Not defended: two faults at once.** A saved map that is both too small and being edited while the upgrade
  lands is the console's existing refusal, unchanged.
- **Not defended: a scale above 4.5 with today's doors.** Slice 4's door check refuses it by name.

## 13. What was validated, and what was not

Validated, on prototype copies of the tree (Appendix A), every figure re-measured for this revision:

- The desk's rect table at scales 3.75, 4.0, 4.5 and 4.6875, and the box each needs.
- The fit zoom in five windows, and that it is the same before and after with the re-laid map.
- § 4.1's table: the shipped map's walks today, at + 7 %, by width alone, as the floor would really draw it at
  + 20 %, and with slots grown up and grown down; and that the re-lay makes every walk `clear` at 81 px and at
  today's size, with the bottom row at y 380, 388 and 391.
- § 4.2's and § 4.3's tables: the lounge's and the cubicles' walks today, at + 20 % as they stand, and on each
  step of their re-lays, at both sizes.
- That `verify-floor.py` accepts the re-laid shipped map and reds only on the document rows, passes whole on it
  at today's size, and passes G-scenery with the document's character rect at 81 × 144.
- The wall rule on the three re-lays, on its failing control, and on every fixture map as it stands today.
- That the two selftests red today on a changed scale, on the frame and on the chair, and that the frame's check
  passes once the raise is in units.
- The desk's edge at both sizes, the crest table's 51 rows against their sleepers' ink at both, and the roster's
  pictures of five species in three poses at both sizes and with the table re-measured.
- That the 3-D floor's bodies grow with the 2-D scale today, by reading the code and by one pair of pictures, in
  which the larger body covers its chair; and, by reading the code only, where its labels are anchored and that
  a walker takes its seat's height.
- That a restore is held to today's box, that a removal returns a room to the shipped floor, and that the
  console has a *Remove map* control, each by reading the code.
- The pictures this plan names, each looked at.

Not validated:

- **No PHP test was run**, `TheLoungeFloorRoutesEveryWalkTest`, `AWalkerKeepsClearOfWallsAndFurnitureTest` and
  AT-D3-20 among them. The node probe they drive was run by hand on each map; what else each test asserts was
  not run.
- **`sleeper-zs.browser.mjs` was not run** at the new scale, and the re-measured table in the prototype is
  today's with every row 6 units lower, not the scan's own.
- **Slice 1's probe was not prototyped.** The named set is from reading `floor-world.js`; that nothing else under
  `floor3d/` draws from the 2-D figures the world carries was not traced.
- **The overflow bench row's effect on the zoom** is arithmetic, not a render.
- **The prototype's chair** is today's drawing scaled by the painter, so its lines are a fifth thicker than
  slice 2 will draw them.
- **The fixture maps made from the shipped default, and the four embedded ones, were not re-made.**
- **The cottage theme** was not photographed; slices 2 and 4 require it.
- **The readers § 5.3 marks as not read.**
- **No saved map of any install was read**, the aimla floor's included: that it is `lounge-floor.json` as
  committed is FLOOR.md § 13 row 112's statement, not a reading of the store.
- **The recipe's 104 and 88 px** are the passages that worked on three maps, not a derived bound.
- **A real phone and a real trackpad** were not used; the phone's figures are a 390 × 844 headless window.
- The walking runs' message times were generated for today's routes, so a walker in a picture may stand a little
  earlier on its way than it will once the fixtures are regenerated.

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

## 15. What revision 2 changed

A design review of revision 1 (head `8934921d`) found it wrong or silent in the places below. Each was
re-measured before it was rewritten.

| Revision 1 said | Revision 2 | Where |
|---|---|---|
| a saved map needs its desk areas 18 px taller and a re-save; four seats' walks degrade | the real before-state (100 of 324 walks), a recipe, the quick route, restores refused, and a proposed console line for an area across a wall | § 4.1, § 4.4, § 6, § 10, slice 5 |
| the repository's maps, without the lounge, the cubicles' re-lay or `fx-elevator`'s two | the lounge and the cubicles re-laid, measured and photographed; the populations as commands the builder re-runs | § 4.2, § 4.3, § 5 |
| the 3-D floor does not change; a probe comparing whole worlds from one scene | a named set that is pinned, a named set that follows, a probe that can fail | § 3.4, slice 1 |
| everything in the frame scales and the roster's pictures do not change | the desk's edge moves in units; the crest table is re-measured and its check made two-sided; some roster pictures change | § 2, § 3.2, § 6, slice 4 |
| the fit zoom is unchanged | unchanged where every seat has a desk; about 2.4 % smaller with a bench row where height limits the fit | § 6 |
| the walker over the desk above as a hazard | slice 3's decision, with its measurement | § 4.1 |
| a wall check on the shipped map | on the three good maps, and why not on every fixture | slice 3 |
| cottage not photographed | required in slice 2's comparison and slice 4's pictures | § 8 |
| one question for the operator, options lettered as in § 7 | the seat's ruling recorded; § 7's options renamed S1 to S4 | § 7, § 11 |

## Appendix A — the prototype, and how to re-measure it

Each prototype is a copy of the tree (`rsync -a --exclude=.git`) with these edits. `S` is the scale.

- `server/public/js/floor/desk-layout.js`: `CHARACTER_SCALE = S`; `FRAME_UNITS_PER_PX = 108 / (18 × S)`; in
  `characterOverdraw()`, `const top = c.y - 33.6 / FRAME_UNITS_PER_PX;`; the chair's rect
  `{ x: sitter, y: slab + FOOT_UNDER_SLAB - ch * 8 / 15, w: cw, h: ch * 8 / 15 }`.
- `resources/floor/furniture-box.js`: the height `leastBoxHeight(440, { w: 18, h: 32 })` prints for that copy.
- The three maps: § 4.1's, § 4.2's and § 4.3's tables.
- For the roster's third row and the sleeper's third panel only: every row of `CREST_TOP` raised by 6.

1. **The rect table and the box.** In a copy: `node -e "import('./server/public/js/floor/desk-layout.js').then(L =>
   { const c = { w: 18, h: 32 }; console.log(L.leastBoxHeight(440, c), L.deskRects({ width: 440, height:
   L.leastBoxHeight(440, c) }, c)); })"`.
2. **The crest and face figures.** `node -e "import('./resources/characters/creatures.js').then(C =>
   console.log(C.STAND_TOP, C.FACE_TOP))"`; the median and the least are read from the tables.
3. **The walk tiers.** `echo '{"mode":"walks","map":"<map>"}' | node server/tests/Feature/Floor/walk-probe.mjs
   server/public/js/wire`, run in a copy, counting its `walks` by `who`, `kind` and `tier`. `<map>` is a path
   inside the copy. § 4.1's cases are today's `default.tmj` written to a second file with its `desks` objects
   unchanged, with each `y` 18 less and `height` 305, and with `height` 305 alone; its *width alone* row is a copy
   with the scale changed and the box left at 276.
4. **The re-lays.** The same command on each re-laid map in a copy at each size, and `python3
   tools/design/verify-floor.py` in a copy whose `default.tmj` is the re-laid one.
5. **The fit zoom and the pictures.** A page served by `tools/design/served-pages.mjs`'s `serve()` from the copy,
   over the fixture run `floor_rides` with its stream messages dropped, opened by
   `tools/design/headless-chromium.mjs`'s `browser()` at the window's size under reduced motion; the zoom is a
   drawn element's width on the screen over its width in the scene. The walking pictures are the runs
   `mass-departure`, `two-visitors` and `queue-of-three` with motion on, photographed at a fixed time. The lounge
   and the cubicles are the run `map-moves-table` with its room map replaced by the file. Each run held
   `~/.cache/coord/heavy.lock`.
6. **The maps** (§ 5.1). Run from the repository root as `python3 slots.py 305`:

   ```python
   import json, subprocess, sys
   box = int(sys.argv[1])
   def maps(node, path=''):
       if isinstance(node, dict):
           if isinstance(node.get('layers'), list) and 'tilewidth' in node:
               yield path, node
           else:
               for k, v in node.items():
                   yield from maps(v, f'{path}/{k}')
       elif isinstance(node, list):
           for i, v in enumerate(node):
               yield from maps(v, f'{path}[{i}]')
   def desks(layers):
       for l in layers:
           if l.get('type') == 'objectgroup' and l.get('name') == 'desks':
               yield from l.get('objects', [])
           elif l.get('type') == 'group':
               yield from desks(l.get('layers', []))
   n = 0
   for f in subprocess.run(['git', 'ls-files', '*.tmj', '*.json'], capture_output=True, text=True).stdout.split():
       try:
           doc = json.load(open(f))
       except Exception:
           continue
       for path, m in maps(doc):
           hs = [s.get('height') for s in desks(m['layers'])]
           if not hs:
               continue
           n += 1
           if any(not isinstance(h, (int, float)) for h in hs):
               print(f'NOT READ {f}{path}: heights {sorted(set(map(str, hs)))}')
           elif min(hs) < box:
               print(f'UNDER {box} {f}{path}: {len(hs)} slots, heights {sorted(set(hs))}')
   print(f'maps with a desks layer: {n}')
   ```

   It reads a map only where it finds `layers` beside `tilewidth`, and a file only if it parses as JSON. A map
   stored any other way is outside it; none is known.
7. **The desk's edge, the crest table and the roster.** In a copy, `deskTopShare(FURNITURE_BOX, { w: 18, h: 32 })
   × 192` is the edge in units. For each row of `CREST_TOP`, the least `inkBounds().y0`
   (`tools/design/svg-document.mjs`) over the first keys of that species and variant of
   `sleepDocument(key, { species, frame: 0, deskTop, clear })`, cut before its `zs` group, as
   `tools/characters/selftest.mjs:824-836` does it. The roster's pictures are
   `agentPictures({ characters, chair: null, box })` of `floor/agent-picture.js`, compared as strings between
   copies.
8. **The wall rule.** For a map: `scene.js`'s `mapTiles()` over it with the tileset read by `tileset.js`; the
   cells whose kind is `wall`, and the cells with a kind that is not one of `PLANE_KINDS`; a standing cell fails
   when its drawn rect and a wall cell's share a pixel on half-open rects.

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
| `08-3d-today-vs-coupled.png` | the 3-D floor today, and with the 2-D scale changed and nothing else: what § 3.4's pin prevents |
| `09-sleeper-today-vs-plus20.png` | a sleeping desk: today, + 20 % with the crest table left, + 20 % with it re-measured |
| `10-relaid-map-at-todays-size.png` | the shipped floor today over the re-laid map with characters at today's size: slice 3 alone |
| `11-roster-pictures-today-vs-plus20.png` | fifteen roster pictures in three rows: today, + 20 % with the crest table left, + 20 % with it re-measured |
| `12-bottom-row-388.png` | + 20 % with the bottom row at y 380 and at y 388: the whole floor, and a walker in the corridor |
| `13-lounge-today-vs-plus20.png` | the lounge floor today and re-laid at + 20 % |
| `14-cubicles-today-vs-plus20.png` | the cubicle floor today and re-laid at + 20 % |
| `today-*.png`, `plus07-*.png`, `plus20-*.png`, `plus25-*.png`, `relaid-*.png`, `lounge-*.png`, `cubicles-*.png` | the single shots the sheets are made from |

Four sets of single shots were taken before the snack tables and the door were moved and show the tall table
across the wall: `plus20-1366x657*`, `plus20-1440x900*`, `plus20-helpers*` and `plus25-*`. Of the sheets, `07-`
and the fourth panel of `01-` are made from them; both are desk close-ups with the table out of frame.
