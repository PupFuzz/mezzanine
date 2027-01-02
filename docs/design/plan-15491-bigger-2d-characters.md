# Plan — bigger characters at the desks of the 2-D floor (card#15491)

**Status:** a design and a build plan, revision 3 of 2027-01-02, after two design reviews. Nothing is built. What
each review changed is listed in [§ 15](#15-what-revision-2-changed) and
[§ 16](#16-what-revision-3-changed). It answers the operator's choice of 2026-12-23 recorded on
card#15491 (comment 22957): *"Bigger characters at the 2D desks: YES (large; design first)."* The card's rule holds
for every slice below: proposals come with before-and-after pictures, and nothing that changes the look merges
until the operator has picked.

**Scope:** the size a seat's character is drawn at on the 2-D floor (`/floor/{floor}`), at its desk and walking,
and what that size moves: the chair behind it, the character's frame and the sleeper's z's, the furniture box, the
shipped default map, the lounge and cubicle maps and the fixture maps, the sleeper's crest table and some roster
pictures. The 3-D floor's bodies and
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
- **What it costs a floor whose map somebody drew and saved.** Its desk areas have to be 305 px tall; a map whose
  areas already are needs nothing. **The map can be re-drawn before the upgrade**, because a map with taller areas
  saves on today's version too, and a floor re-drawn first never shows the broken state. A floor that is upgraded
  first shows every desk and every fact, with a notice naming each desk area that is too small and without the
  rugs, and its characters walk through furniture on their way to the elevator, until its map is re-drawn. Making
  each desk area taller is not enough by itself. The release carries the recipe
  ([§ 10](#10-conditions-that-cross-a-boundary)), tested word for word on three maps, and the quick route for a
  floor that was close to the shipped one: copy its map's text out of the console, then remove it, and it returns
  to the new shipped floor.
- **The aimla floor is such a floor.** Its lounge map was saved through the console. This plan re-lays it, with
  the front row of desks 16 px higher and the PM office's front wall three tiles further back so that its
  occupant still has floor to walk out on behind its couch, and the seat saves the re-laid map on the sandbox
  before the larger characters are merged
  ([§ 4.2](#42-the-lounge-floor)).
- **What stays.** The 3-D floor's characters and furniture keep their size, the lobby, the helpers, every fact and
  word on a desk, and how the floor is panned and zoomed. The 3-D floor does follow where things stand: its desks,
  wall, tables and door move with the map, as they do in 2-D.
- **What else changes a little.** A sleeping character's picture in the roster, and those with a `?` or `!` over
  them, are framed slightly differently, because the desk's edge sits lower on a larger character and the mark
  stands a little closer in (`11-roster-pictures-today-vs-plus20.png`). The three z's over a sleeper stand a little
  closer in to its head,
  so that nothing a desk draws passes the edge of its own area ([§ 3.2](#32-the-frame-grows-with-the-character)).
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
   two equal. At another scale the same 21 px are a different number of units, so the two stop agreeing. The
   frame is also **twice the rect's width**, half a rect each side (`desk-layout.js:639`; 54 units a side in
   `SEAT_VIEWBOX`), and nothing holds it inside the furniture box's width: `leastBoxHeight()` derives a height and
   checks no width.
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
the 2-D floor, sitting and walking. Everything inside the character's frame grows with it, with two exceptions
stated in § 3.2: where the desk's edge crosses the character, and the frame's own width, which is narrowed so that
everything a desk draws stays inside its box. The chair's back grows with its sitter. Nothing else at the desk
changes size.**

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

**The frame is narrowed, and the z's path with it** (seat ruling on the second review). The frame is twice the
rect's width, centred on the character at box x 78. **Measured** (Appendix A item 9), in box pixels:

| | Frame's span across | Sleepers with ink outside the box, of 1,440 | Worst | z1's height |
|---|---|---|---|---|
| today (3.75, 54 units a side, `Z_A1` 108) | 10.5 to 145.5 | none | | 32.5 units, 20.3 px |
| 4.5, frame and path left as they are | **−3 to 159** | **739** | 2.71 px past the left edge | 32.5 units, 24.4 px |
| 4.5, 50 units a side, path left | 0 to 156 | none | | 20.6 units, 15.4 px |
| 4.5, 50 units a side, `Z_A1` 104 | 0 to 156 | none; nearest ink 0.10 px inside | | 31.1 units, 23.3 px |
| **4.5, 48 units a side, `Z_A1` 102 (chosen)** | **1.5 to 154.5** | **none; nearest ink 1.56 px inside** | | **30.2 units, 22.6 px** |
| 4.5, 46 units a side, `Z_A1` 100 | 3 to 153 | none | | 29.3 units, 22.0 px |

The population is every species (`SPECIES_KEYS`, 48 on 2027-01-02) at 30 keys each, and for each sleeper the still
and all eight loop frames, 12,960 documents: the ink bounds of each whole document, halos included, set on the
character's rect in the box. No sleeper was refused at any setting. The box's top is not at risk: the highest ink is
at box y 62.6.

What the table shows. At 4.5 the frame's left edge is 3 px outside the box, and the z's glow, which the z's own rule
keeps inside the **frame** (`zStandKeeps()` rule 1, `creatures.js:2906`), follows it out. Where two desk areas share
an edge, that glow is drawn over the neighbour. Narrowing the frame alone keeps everything inside and shrinks every
z by a third, because the path still runs 108 units out from the head and the frame's side now stops it. The path
has to come in with the frame: **the frame is 48 units a side (`SEAT_VIEWBOX` x −48, 204 wide) and the z's path
ends 102 units out (`Z_A1`)**. Every sleeper's z1 is then 30.2 units, 22.6 px on the floor: 2.3 px taller than
today's, where an unfitted 4.5 would have made it 4.1 px taller.

Why 48 and not 50: at 50 the frame's left edge is on the box's edge exactly, by a subtraction of two floats, and
the scale 4.5 is then the very limit the width allows. At 48 the frame is 1.5 px inside and the limit is scale
4.588 (`9 S + 8 S ≤ 78`: half the rect and the frame's side, against the character's centre at a third of the
desk). With the frame left at 54 the limit is 4.33, which is why 3.75 never showed it.

**The character does not move and the box does not widen.** Only the left side binds (the frame's right edge is at
box x 154.5 of 440); the frame stays symmetric because every seat document is centred in it.

What else the narrower frame reaches, each **measured**:

- **Standing and walking bodies.** The frame's margin exists so a body's tilt and lean are not cut. The character
  selftest's § 8b prints the least margin left: 37.0 units today for both, and with 48 a side 37.0 standing and
  35.5 walking (the wide mushroom). Nothing is cut.
- **A marked character.** The `?` and `!` stand a unit inside the frame's far edge (`markerStand()`,
  `creatures.js:2857`), so they stand 6 units further in.
- **Every reader of the frame takes it from one of two places**, the layout's `characterOverdraw()` or the tree's
  `SEAT_VIEWBOX` (`floor/walks.js:397`, `floor/trips.js:439`, `floor/painter.js`, `lobby/walker-paint.js:23`), so a
  walker on the floor and in the lobby is drawn from the narrower frame at the same scale as before.
- **One picture is sized by the frame's width**: the Stats page's records keeper is an `<img>` 150 px wide with
  its height left to the document (`server/public/css/mezzanine.css`, `.stats-figure > img`), so a frame 204 units
  wide in place of 216 draws the keeper 5.9 % larger. Slice 4 restates that width as 142 px (150 × 204 ÷ 216), so
  the keeper is the size it is today. Read from the stylesheet and the document; not rendered.

**The check that was missing.** `leastBoxHeight()` gains a companion the selftest holds beside it: every rect the
layout gives a desk, the character's frame among them, lies inside the box on all four sides. **Seen failing** at
4.5 with the frame at 54 (−3), by this plan's measurement and by `TheNewDeskKeepsEveryLeafTest` (*"a painted svg
(art) at [-3, 62, 159, 231] leaves the desk's box [0, 0, 440, 305]"*). It passes today and with the chosen frame.

**The repository's own instrument, run on the chosen numbers.** The path was fitted by the search above, over ink
bounds. `tools/design/sleeper-zs.browser.mjs` rasterises each sleeper and holds the z's off the head, the face, the
furniture and each other. **Run** in CI's reduced form (`--keys 1 --scan-eyes 10 --scan-crest 10`, 153 seats) on a
copy with the frame at 48 and `Z_A1` 102: z ink over the head 0.0 % (2 % allowed), z on z 0.0 %, near the closed
eyes 0.0 %, inside a clear rect 0.0 %, halo on the sleeper 0 px, three z's in every frame, no z box leaving the
frame, no scanned key above the crest table. **It reds on one leg, *the law*:** the tool re-computes where the z's
should stand from a copy of the path that it holds itself (`Z3`, whose far end defaults to 108 and has a flag,
`--a1`), and the run did not pass the flag. So the tool's default, and FLOOR.md § 12's *Sleeper's z's* and
*Character frame* rows and § 10.4 item 4, which state `Z_A1`, `L` and the z's sizes, are slice 4's to change with
the constants. Whether the law passes with `--a1 102` is not known: that run was queued behind the host's lock for heavy
checks and had not finished when this revision was written. The full scan, the tool's `--selftest` and its picture sheet were not run.

**One more thing inside the frame does not simply scale: where the desk's edge crosses the character.** The foot line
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

**The chair has two callers, and the height is required of both.** The desk's layout is one
(`desk-layout.js:1111`). The other is an agent's picture in the roster and on the agent card, which shows the empty
chair of an agent that is not at its desk: `floor/agent-picture.js:32` calls `chair({ seat_id })`, with the house
theme's chair handed to it by the floor page (`floor/floor-page.js:705`). That picture is not on the floor and does
not grow: **it passes the chair drawing's own height, 64**, which each theme states beside its chair (`CHAIR`,
`studio/theme.js:1358`), so the picture is today's, byte for byte, at any scale. `chair()` takes no default height:
a call without one throws, so a third caller cannot silently draw the wrong size.

### 3.4 The 3-D floor keeps its own sizes, and follows the 2-D floor's places

The 3-D world is built from the 2-D scene (`floor/floor-world.js`), so "the 3-D floor does not change" has to be
said figure by figure.

**Pinned by slice 1 — a 3-D viewer sees these exactly as today:**

| Figure | Where it is read from the 2-D layout today |
|---|---|
| a sitter's height, 1.2 units | `floor-world.js:589` |
| a walker's height. It is **not in the world**: the 3-D painter gives a walker its seat's height, or the first sitter's, or 1.2 where the floor has no sitter | `floor3d/body-paint.js:88`, `:116` |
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
- **The bench row.** A floor with more seats than desks draws the rest in a row one box high under the room
  (`scene.js:570`). The box is 29 px taller, so that floor is about 29 px deeper in 3-D as in 2-D, and the 3-D
  floor's opening view, which frames the whole floor, shifts with it. By arithmetic, not rendered.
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
nothing in front) every walk is `clear` too. The prototype's picture of y 388:
`12-bottom-row-388.png`. On it the gain is small: the walker's eyes still pass over the desk's front, 8 px
lower, and the bottom row's nameplates stand 3 px from the room's edge. **It also costs a fixture, measured for
revision 3:** `restroom-back.json` (a door that touches no side wall, § 5.4) routes every walk at `clear` with
the bottom row at y 380, at both sizes and with its door at any of four rows tried, and routes every seat to its
door at `feet` with the row at y 388, at both sizes. So y 388 would need that fixture re-cut as well. This plan
recommends y 380, with the overlap recorded as accepted; the decision is slice 3's, on its pictures. The second
reviewer's trees, and so the measured
run of [§ 5.1](#51-the-measured-run), have the row at y 388; nothing in that run turns on it but this fixture.

### 4.2 The lounge floor

`server/tests/Feature/Floor/fixtures/maps/lounge-floor.json` is a second layout with five desks, and it is a real
floor's map: FLOOR.md § 13 row 112 records that it was given to the aimla floor by saving it through the console.
Its front row starts at y 400, so a 305 px slot there would end at 705 on a 696 px grid, and its front-left desk
stands in an office whose doorway is 96 px and whose front wall ends at y 384, 16 px behind the desk's area.

**The second revision's re-lay of this map was wrong, and the measured run found it** ([§ 5.1](#51-the-measured-run)).
It raised the front row to y 384, against the office's wall, and counted walks by tier alone. Every walk was
`clear`, and `TheLoungeFloorRoutesEveryWalkTest` still reds: the office desk's seat walks **across its own couch**
(the probe's `furniture` is `crossed`, its feet on its own side table), at today's size as well as at 4.5. The
cause is one this plan had stated only for the shipped map: a seat leaves its desk by walking up behind it and
along the strip between the desk's **box** and the wall. Today that strip is 27 px, the 16 px behind the area and
the 11 px the box leaves free at the top of its area. A 305 px box fills its area, so with the row against the
wall the strip is gone.

**Measured**, of its 270 walks (Appendix A item 3; *keeps off* means every seat's `furniture` is `kept`):

| Case | At 4.5 | At today's size |
|---|---|---|
| today's map | the office desk's six at `feet` | all `clear`, keeps off |
| every slot 305, the front row at y 384, the doorway one cell wider (revision 2's re-lay) | all `clear`; **the office desk's six across its own couch** | the same six across its couch |
| that, with the front row at y 391 (the row on the room's edge) | the same | the same |
| the office's front wall one tile up and the row at y 376 or y 380; or the wall left and the row at y 383 | the office desk's six at `feet` | the same |
| **the office's front wall three tiles up, the row at y 384, the doorway one cell wider** | **all `clear`, keeps off** | **all `clear`, keeps off** |
| that, with the doorway left at 96 px | the office desk's six at `snug` | all `clear`, keeps off |
| the wall two, three or four tiles up and the row at y 383 to y 391 | all `clear`, keeps off, in each of the six combinations tried | the same |

**The re-lay:** all five slots 440 × 305; the back row keeps y 24 and grows down; the front row moves from y 400
to **y 384**, 7 px left in front of it; **the office's front wall moves from row 47 to row 44** (y 352), its
upright and the room's left wall carried up to meet it and the office's floor tint with it, which leaves 24 px of
floor behind the office desk; the coat rack that stood against that wall at cell (1, 45) moves up with it to (1, 42);
the doorway loses the wall cell at column 63 (96 → 104 px). **`TheLoungeFloorRoutesEveryWalkTest` was then run on
this map and passes, at 4.5 and at today's size**, each on a copy of the tree with the map swapped in. It reds at
4.5 on the map as it stands today, and on revision 2's re-lay at both sizes, so the check can fail. The picture
`13-lounge-today-vs-plus20.png` shows revision 2's re-lay, with the office's wall where it is today; slice 3
re-takes it.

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
shipped map is what to expect of a saved map that resembles it after an upgrade, and the steps that mend it are
the re-lay's, not one number. A map whose desk areas are already 305 px or taller is not concerned: only the box's
height changes, and the floor holds a map to nothing else.

**The map can be re-drawn before the upgrade.** The console holds a desk area to *at least* the box
(`DeskSlots::refusals()`, `server/app/Floor/DeskSlots.php:44`), so a 305 px area is accepted by today's version.
**Measured** through `FloorMap::parse()` and `DeskSlots::refuse()`, the two checks a save makes before it writes
(`FloorController.php:246`, `Floors.php:224`), on the unchanged code with its 276 px box: each of the maps the
recipe below produces is accepted. The save itself, which also needs a database and a signed-in administrator,
was not driven. After the upgrade the Room maps list re-judges a map that was validated against another box
(`FloorInventory.php:112`) and finds these large enough.

**The recipe, and its test.** The recipe the release carries is in [§ 10](#10-conditions-that-cross-a-boundary).
The second review found its first wording wrong: it said never to move an area's top, and the lounge's front row
cannot grow downward inside its room. The recipe now says what this plan's own three re-lays did. **Its words were
then applied by script, step for step, to today's three maps** (Appendix A item 10) and each result put through
the parser and the slot check at the new box, then routed:

| Today's map | What the recipe's steps do to it | Parser and slot check, box 305 | Walks at 4.5 | Walks at today's size |
|---|---|---|---|---|
| `default.tmj` | steps 1 and 2: every area down to 305; the office's wall, which the top row now touches, three tiles down, and the tables and the door under it in turn. Step 4: the office's doorway 104 px, the first column 8 px left | accepted | all 324 `clear` | all `clear` |
| `lounge-floor.json` | step 1 on the back row. Step 3 on the front row, which would end at 705 in a room 696 deep: the row moves up to y 391, ending on the room's edge. Step 4: the office's wall, 16 px behind the row today and 7 px after the move, goes up until 24 px are free, which on 8 px tiles is three tiles; the office's doorway 104 px | accepted | all 270 `clear`, every seat keeps off its own furniture | the same |
| the same, with the wall left where it is (the recipe as this plan first re-wrote it) | | accepted | all `clear`, **the office desk's six across its own couch** | the same six across its couch |
| the same, with the wall moved and the doorway left at 96 px (measured with the row at y 384) | | accepted | the office desk's six at `snug` | all `clear` |
| `solo-cubicles.json` | step 3 on the top row, whose bottom edge would come onto the wall between the rows, with a row right under it: the row moves up to y 95 and the wall behind it two tiles up. Steps 1 and 2 on the bottom row: the wall under it two tiles down. Step 4: the wide plant in the second cubicle's lane changed for the narrow one | accepted | one desk's two at `snug`, none at `feet` | every routed walk `clear` |
| the same, with step 4 left out | | accepted | one desk's two at `snug`, another's two at `feet` | one desk's two at `snug` |

The control: today's `lounge-floor.json`, untouched, is refused by the same check at the new box (*"Desk slot id 1
is 440 × 287 pixels, smaller than the furniture box of 440 × 305"*). And steps 1 to 3 alone are not enough, which is
why step 4 is in the recipe: today's shipped map with every area pulled down and nothing else is **accepted**,
with the PM desk's area across its office's wall, and 12 of its walks are not `clear` (§ 4.1).

**Why step 4 asks for floor behind a desk.** A desk's drawing is 11 px shorter than its area today and stands on
the area's bottom, so every area has 11 px of open floor along its top whatever its author drew. At 305 px the
drawing fills the area. A map whose characters leave their desks through that strip and whatever lies behind it,
as the lounge's office does, loses its way out (§ 4.2), and the parser, the slot check and the walk's tier all
still pass. On the cubicles the recipe's test did not apply this part: each cubicle's seat crosses its own
furniture today, which that map's test allows, so there was no way out behind it to keep.

**A save can leave a desk area across a wall, and nothing says so.** That last case is reachable by an
administrator who stops after step 1. The floor then draws that desk with no rug (`rugRect()`, `scene.js:739`) and
its walks stay at `feet`. The second revision proposed a console line naming such an area. **The seat has ruled it
out** (second review, finding 9): the Room maps list skips a map saved against the current box
(`FloorInventory.php:112`), so the line would not show on the very map just saved, and no PHP code reads wall
tiles to build it from. What is left is the recipe's step 2 and its last line, *nobody walks through a desk*.

## 5. The populations

The first draft listed its populations by hand and missed members of three. The second made each a search
command, and the second review found the commands had missed a page, a caller and four tests: a search names the
files that spell a thing the way the search expects. **The population of this change is therefore measured**
(§ 5.1): the change is made on a copy, everything is run, and what reds is the population. The searches stay as a
second witness (§ 5.2), built to contain what the run found. What no test can see is followed by import (§ 5.3).
The builder repeats § 5.1 as the first step of the work (§ 8) and accounts for every line.

### 5.1 The measured run

Three copies of the tree at `df8bb37d`, each with a private database (Appendix A item 12):

- **the control**, untouched;
- **the 4.5 copy**: the second reviewer's prototype, with `CHARACTER_SCALE` 4.5, the box at 305, the frame's raise
  in units, the chair's rect at 8/15, the crest table raised, the three maps re-laid and every variant re-made.
  No document is changed;
- **the 4.5 copy with one document row changed**, FLOOR.md § 12's *Character rect* to 81 × 144, because several
  checks read the body's size from that row and red on it before they judge anything else.

Every test file under `server/tests` was run on each, and the gates that need no browser on the control and the
4.5 copy. **The control is green in every file and every gate.** What is red at 4.5 and green on the control:

| Member | Why it reds at 4.5 | Turned green by |
|---|---|---|
| `TheNewDeskKeepsEveryLeafTest` (through `painter-probe.mjs`) | for every desk of its fixtures: *"a painted svg (art) at [-3, 62, 159, 231] leaves the desk's box [0, 0, 440, 305]"* | **slice 4**, the frame at 48 units a side (§ 3.2) |
| the same test | *"the painted svg (art) has y 61.8 and its element owes 66"*, and its height 169.2 against 165: the probe states the frame itself (`characterPort()`, `painter-probe.mjs:422`), raised by the thought trail's height, which is 21 px at any scale, and widened by half the rect each side | **slice 2**: the probe states the raise as the frame's in units over `FRAME_UNITS_PER_PX` and the side as the layout's figure; it still states them itself. **Slice 4** changes the side's figure there with the layout's |
| `AnIdleDeskDrawsItsSleeperTest` (through `sleeper-probe.mjs`) | the overdraw's viewport against FLOOR.md § 10.4's stated 135 × 141; the crest table against § 10.4's measured crests; each z's size against § 12's `L` | **slice 4**: § 10.4 and § 12 *Sleeper's z's* restated with the constants (§ 9) |
| `TheDeskIsReLaidTest` | FLOOR.md § 10.6's table of rects states the character at 67.5 × 120 and the chair at its size | **slice 4** for the table; **slice 2** for the chair row's rule |
| `AFloorIsDrawnInItsThemeTest` and `tools/floor-themes/selftest.mjs` | *"chair's document is 54 × 64, drawn scaled by 1.200 into the layout's chair rect 81 × 76.8"*, for the studio and the cottage themes | **slice 2**: each theme's chair drawn to the height it is handed (§ 3.3) |
| `AWalkerKeepsClearOfWallsAndFurnitureTest`, its two RED controls | *"no column of the default's left strip leaves `snug`"*, and the same for `feet`: the strip is 80 px and the body 81 | **slice 4**: the controls move to a map with a wider strip (§ 8) |
| `TheLoungeFloorRoutesEveryWalkTest` | the office desk's seat crosses its own couch. **Red on the second revision's lounge re-lay at today's size as well** | **slice 3**: the corrected re-lay (§ 4.2), on which the test was run and passes at both sizes |
| `ACharacterTakesARestroomBreakTest`; `tools/design/restroom-door-drift.py` | *"the scene's threshold {1724, 652} is not § 12's Restroom threshold over its door"*: the document's row is derived from the *Character rect* row. Both are green on the third copy | **slice 4**: the *Character rect* row |
| `tools/design/verify-floor.py` | G8: § 10.3 states the box at 440 × 276; G8g: § 4.6's office box and FLEET-STATE § 8.7's worked map; on the third copy G4 as well: FLOOR.md § 5.1 does not state 81 and 144 | **slice 4** (§ 9) |
| `bin/asset-provenance.py` | the SHA-256 rows of `creatures.js`, `default.tmj` and `furniture-box.js` | **slice 3** for the map's row, **slice 4** for the other two; slice 2 for the two `theme.js`, which the prototype does not edit |

**No red is left without a slice.** Three things qualify the table, and § 13 repeats them:

- The 4.5 copy already holds slice 2's code for the frame's raise, so what that code turns green is not a row
  here. § 8 names it under slice 2: `tools/characters/selftest.mjs` § 7b, seen red by the prototype before the
  edit.
- The copy is the second reviewer's, which differs from this revision's design in four ways (§ 13). The frame,
  the lounge, the variants and the control map were each measured on their own; the whole suite was not re-run
  on a copy holding all of them.
- The browser rows were not run. A member only a browser row sees is not in the table.

**What the run found that no search and no reading of this plan had:** the lounge's couch. The second revision
stated that re-lay *all `clear`*, the second review built it and did not run its test with a database, and it is
wrong at today's size too.

### 5.2 The search, as the second witness

One command, which is Appendix A item 13's script with these seeds, run from the repository root:

```
python3 closure.py server/public/js/floor/desk-layout.js server/public/js/floor/agent-picture.js \
  resources/floor/furniture-box.js resources/characters/creatures.js resources/floor/default.tmj \
  server/tests/Feature/Floor/fixtures/maps/lounge-floor.json \
  server/tests/Feature/Floor/fixtures/maps/solo-cubicles.json docs/design/FLOOR.md docs/ATTRIBUTION.md
```

The seeds are the files that carry the figures this plan moves: the layout, the roster's picture, the box, the
character tree, the three maps and the two documents that state them. The script follows, over every tracked
file of the repository, an import, a route or a view that serves a file, a PHP class, and, for tests and tools
only, a file named by its path or a fixture named by its stem. It matches no symbol and no figure. It prints each
member with the edge that brought it in, by class; `grep -c '^  '` on its output counts them.

**What § 5.1 found that it misses: nothing.** Every test and gate in § 5.1's table is in its output, checked by
name one by one, with the probes `painter-probe.mjs` and `sleeper-probe.mjs`, `stats-page.js`, `stats.blade.php`
and `agent-picture.js`. It is wide on purpose: a document given as a seed brings in every test that reads that
document, so about half the suite is a member. It is not a list of what changes. It is the set outside which a
red would mean the search is wrong again, and the builder reports any such red as a finding.

What the second revision's three commands missed, and why, now that the run has named the members:

| Command of revision 2 | Members of § 5.1 it missed | Why |
|---|---|---|
| tests and tools naming `default.tmj`, `fixtures/maps/` or `walk-probe` | `TheNewDeskKeepsEveryLeafTest`, `AnIdleDeskDrawsItsSleeperTest`, `TheDeskIsReLaidTest`, `AFloorIsDrawnInItsThemeTest`, `bin/asset-provenance.py` | they read the layout, the tree or a document, not a map; and `bin/` was not searched |
| files naming one of nine symbols, under four paths | the same four tests (`server/tests` was not a path); `stats-page.js` and `stats.blade.php` (they take the size through `agentPictures()` and name no symbol; `server/resources` was not a path); `agent-picture.js`'s call of the chair | a symbol list finds the files that spell the symbol |
| documents stating one of five figures, under `docs/design` | `docs/ATTRIBUTION.md`'s checksum rows; FLOOR.md § 10.4's crests and § 6.7 item 3's door figures | a checksum and a derived figure are not one of the five; `docs/ATTRIBUTION.md` was not a path |

### 5.3 The pages, followed by import

The same script with no argument starts from `desk-layout.js`, `agent-picture.js`, `furniture-box.js` and
`creatures.js` and stops at the pages. It prints five views, four page entry scripts and the modules between
them. For each leaf, whether anything a user sees changes, and how that is known:

| Page: view, entry script | Through | What changes | Known by |
|---|---|---|---|
| **The floor**: `floor.blade.php` and `partials/floor-page.blade.php`; `floor/main.js` | `floor-page.js`, `floor-screen.js`, `scene.js`, `painter.js`, `painter-renderer.js`, `walks.js`, `walk-parts.js`, `trips.js`, `in-flight.js`, `agent-picture.js` | everything in § 6 | **measured**: the prototype's pictures, § 4's walks, § 6's pictures of every pose |
| the same page | `burst.js`, `desk-tags.js`, `desk-overlay.js` | they take `deskRects()` and the nameplate: the badges and tags move with the desk's rects, 29 px down with the box | **read**; `04-`'s picture shows them |
| the same page | `desk/desk-list.js`, `drilldown/drilldown-model.js`, `drilldown-panel.js` | nothing: they import only the words `MORE`, `OPEN_CALLS` and `STOOL_CAP` from the layout | **read** |
| the same page | `cab-paint.js`, `door-view.js`, `door-views.js`, `floor-compose.js` | nothing of their own: the elevator's doors and cab keep their sizes; the taller body against the doors is § 6's row | **read** |
| **The 3-D floor**: `floor3d.blade.php`; `floor3d/main.js` | `floor-world.js`, `view-limits.js`, `body-paint.js`, `seat-fit.js`, `floor-labels.js`, `furniture.js`, `furniture-placements.js`, `floor-paint.js`, `room-paint.js`, `room-doors.js`, `camera-acts.js`, `transient-paint.js`, `desk-screens.js`, `monitor-screen.js` | § 3.4: after slice 1 the bodies, chairs, labels and the closest zoom keep their sizes; the places follow the 2-D floor | **read**, and one pair of pictures before slice 1; slice 1's probe is the check. Only `floor-world.js`, `view-limits.js` and `body-paint.js` were read line by line |
| **The lobby**: `dashboard.blade.php`; `lobby/main.js` | `lobby/walker-paint.js`, which reads the tree's `SEAT_VIEWBOX`; `lobby-walks.js`, `building-paint.js`, `lobby-screen.js` through `cab-paint.js` | nothing: a walker is placed from the frame's own origin and width (`walker-paint.js:23-28`), so a narrower frame puts the same body in the same place at the lobby's own height | **read**; the walking ink's margin inside the narrower frame **measured** (35.5 units). Not rendered |
| **Stats**: `stats.blade.php`; `stats/main.js` | `stats-page.js`: `agentPictures()` at its line 164, with the box from the view's `data-furniture-box` | the list of agents: nothing, none of 480 pictures differs | **measured** |
| the same page | `stats-page.js`: the records keeper, a standing frame in an `<img>` 150 px wide | 5.9 % larger unless the width is restated; slice 4 restates it to 142 px | **read** from the stylesheet and the frame's width. Not rendered |

The script also prints the PHP that reads the box (`FurnitureBox`, `DeskSlots`, `Floors`, `FloorInventory`,
`Revisions`, `FloorThemes`, the provider and one migration) and the PHP that serves the tree (`FloorAssets`,
`ArtController`, `SpeciesList`, `InternSpecies`, `routes/web.php`). The first group follows the box with no edit:
`FurnitureBox` reads `furniture-box.js`. The second serves bytes and reads no size. Both by reading.

**What this found that § 5.1 did not:** the Stats page's keeper, which no test holds, and that the lobby reads
the frame. **What § 5.1 found that this did not:** everything a document holds, the lounge, and the two wall
controls; an import closure sees none of them.

### 5.4 Every map in the repository with desk areas

The script is [Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it) item 6, in full. It walks every
tracked `.tmj` and `.json`, finds every map at any depth, embedded ones included, and prints its slot heights. Run
as `python3 slots.py 305 | grep -v 'heights \[48\]'`, it prints the three maps of § 4, nine variants under
`fixtures/maps/`, and four embedded maps: `fx-office.json`'s runs `fx-office-grouped` and `fx-office-helper`, and
`fx-elevator.json`'s runs `walled-in` and `overflow-leaves`. The lines the `grep` drops are the maps whose slots
are 48 px tall: they are under today's box already, on purpose, and stay. The script prints *NOT READ* for the
runs whose slot is written `@box.height`; those follow the box.

The second revision called each variant *the shipped default with one thing changed*. **Measured**, each variant's
walks on three copies: today's map and size; re-made from the re-laid default at today's size; and that at 4.5:

| Variant | What its note tests | Today | Re-made, today's size | Re-made, 4.5 | What it needs |
|---|---|---|---|---|---|
| `snack-none`, `snack-moved`, `snack-sealed`, `pet-none`, `restroom-none`, `restroom-sealed` | a piece absent, moved or walled off | as the note says | the same | the same | its cells moved three rows with the piece (slice 3) |
| `restroom-one-spot` | a gap that holds one waiting spot, reached at `snug` | `snug` | `snug` | **`feet`**: the gap is 80 px and the body 81 | stays 80 px in slice 3; **re-cut to 88 px in slice 4** (`clear` at today's size, `snug` at 4.5). No gap is `snug` at both sizes: on 8 px tiles it would have to lie between 81 and 83.5 px |
| `restroom-corridor` | a door whose approach is a corridor, entered through an 88 px gap | `clear` | `clear` | **`snug`**, at its 88 px | **re-cut to 104 px in slice 3**: `clear` at both sizes |
| `restroom-back` | a face-on door that touches no side wall | `clear` | `clear` with the bottom row at y 380; **with it at y 388, twelve walks of seats to the door at `feet` and the helpers' at `snug`** | the same as at today's size | nothing at y 380; this is what § 4.1's decision turns on |

The embedded maps take the re-laid `desks` layer; `walled-in`'s own ring of walls is re-drawn round the re-laid
office (slice 3). They were not re-made for this plan beyond the second reviewer's copies.

### 5.5 The documents and the stated figures

The documents a gate or a test holds are rows of § 5.1's table, and § 9 lists them. The second witness:

```
git grep -n -E "67\.5|3\.75|\b276\b|135 × 141|450\.5|37\.5|216 × 225\.6|Z_A1|CREST_TOP|35\.5|83\.5|1,712|1,732|1,724" \
  -- docs/design/FLOOR.md docs/design/FLEET-STATE.md
git grep -n -F -e default.tmj -e furniture-box.js -e creatures.js -e theme.js -- docs/ATTRIBUTION.md
```

The first prints the lines that state a figure this plan moves or one derived from it, the second the checksum
rows of the files whose bytes move. **What § 5.1 found that they miss:** nothing by section: each document row
of § 5.1's table has a line in their output (§ 10.3, § 4.6, § 10.4, § 10.6, § 12's rows, FLEET-STATE § 8.7, the
three checksum rows). Inside § 6.7 item 3 the route lengths are figures no pattern names; that paragraph is
re-printed whole from the probe (slice 3). Other plans under `docs/design` that quote 67.5 or 276 are history and
are not edited.

`git grep -l -E "67\.5|3\.75|\b276\b" -- server/tests tools` prints the tests and tools that state one of those
figures: `desk-overlay-probe.mjs` and a comment in `TheDeskIsReLaidTest.php`. It does not find a probe that
states a rule the change breaks, as `painter-probe.mjs` does with the frame; § 5.1's table is the authority on
which tests red.

### 5.6 Maps stored on an install

They are in each install's database. Its slots were at least the box of the day a map was saved, and the box was
never taller than 287 (`git log -p -- resources/floor/furniture-box.js`), so a stored map's slots are under 305
unless its author drew them taller. The console's Room maps module lists the rooms whose current map is smaller
than the box (FLOOR.md § 10.6, *Finding them*); after the upgrade that list is the population, and before it an
administrator reads the areas' heights in Tiled. The aimla floor's lounge map is one of them (§ 4.2).

## 6. Every consequence a user sees

| What | What happens | Evidence |
|---|---|---|
| The character at its desk | a fifth larger; 28 % more of it over the desk; its head rises clear of the monitor's top | `01-desk-sizes-1280x800.png` |
| The chair | its back grows with the sitter and still shows round the shoulders | same picture, second against third panel |
| The monitor and the lamp | the same size, drawn in front of the character; each covers 6.75 px more of the character's rect | § 3.1, § 3.5 |
| The thought bubble | rises with the head: it is set on the character, not on the box (`bubbleSeat()`, `desk-layout.js:701`). Its width and its words do not change | `01-desk-sizes-1280x800.png` |
| The `?` and `!` markers | grow a fifth with the character. Where one stands is fitted between the frame and the furniture, which is smaller against a larger character, so on some species it stands a little differently | `01-desk-sizes-1280x800.png`; `11-roster-pictures-today-vs-plus20.png` |
| A sleeping character | a fifth larger, its head on the desk's edge as today. The edge is 7 units lower on the larger body, so the head lies that much lower in its frame; with the crest table re-measured (§ 3.2) the z's start as close over the head as today | `09-sleeper-today-vs-plus20.png` |
| The three z's over a sleeper | each 2.3 px taller on the floor than today (z1 22.6 px against 20.3), and standing closer in: the path ends 102 units out from the head in place of 108, inside a frame 6 units narrower each side. On the 153 seats the tool scans every sleeper's z's are one size; today z1 runs from 31.6 to 32.5 units with the head's height | § 3.2; `09-` shows the z's before the refit |
| The facts plate, badges, flag and gauge | unchanged: they stack up from the couch, not from the character (`desk-layout.js:489`) | § 1 table |
| The nameplate and the state chip | unchanged: they hang under the desk's foot | § 1 table |
| The name tags shown when zoomed out | unchanged: they stand over the nameplate (FLOOR.md § 4.2) and are below the character | `02-floor-1280x800-today-vs-plus20.png` |
| The helpers | unchanged in size and place; they look smaller beside a larger seat | `07-helpers-today-vs-plus20.png` |
| A tap or a click on a desk | the desk's whole group is the target (`floor/painter.js:588`); the character's part of it is larger, and it still ends inside its own box | § 2 item 7 |
| Neighbouring desks | no overlap: everything a desk draws is inside its box, and boxes are disjoint (`desk-layout.js:27`). **This holds only with the frame narrowed** (§ 3.2): left as it is, the frame passes the box's left edge by 3 px and a sleeper's glow is drawn over the desk beside it where two areas share an edge | § 3.2's table; `TheNewDeskKeepsEveryLeafTest`; AT-D3-20 |
| A walking character | a fifth larger, the same size it was at its desk | `05-elevator-today-vs-plus20.png` |
| Walking in the corridor under a row of desks | a walker's head already passes behind the nameplate of the desk above it. The corridor is 18 px lower and the walker 24 px taller, so its eyes now pass over that desk's front panel: as much as 93 px of it overlap the desk above, against as much as 51 today. § 4.1 has the step that may give 8 px back | `05-corridor-today-vs-plus20.png`; `12-bottom-row-388.png` |
| At the elevator | a waiting character stands as tall as the doors' opening at most; queue spots are 89 px apart in place of 75.5; the lane in front of the doors is 97 × 144 px in place of 84 × 120 | `05-elevator-today-vs-plus20.png` |
| At the snack table | the table top, 60 px up, is at the character's waist rather than its chest; the chat mark and the thought rise with the head | `06-snack-today-vs-plus20.png` |
| At the restroom door | the character's rect, 81 px, is wider than the 64 px door (it was already, at 67.5) and as tall as the door at most | `06-restroom-wait-today-vs-plus20.png` |
| The roster's and the agent card's pictures | **some change.** **Measured** over every species at 10 keys each, 480 pictures a pose, today against 4.5 with the narrowed frame (Appendix A item 11): all 480 asleep differ; all 480 with a raised hand and a `!`, and all 480 with a `?`, differ, because the marker stands 6 units further in (with the frame left wide, 308 of 480 each); none differs at the keyboard, head in hands, leaning back, replaying, with the monitor off, or present with no mark. The empty chair's picture does not change (§ 3.3). On five sleepers: with the crest table re-measured the eyes sit 0.93 units lower in the picture than today; with it left, 6.93 | `11-roster-pictures-today-vs-plus20.png` (taken before the frame was narrowed) |
| The Stats page | its list of agents draws each one present with no mark: **none of 480 pictures differs**, measured. Its records keeper would be drawn 5.9 % larger by the narrower frame; slice 4 restates its width so it is not (§ 3.2). Read, not rendered | § 5.3 |
| The lobby | its walkers keep their own height (`lobby/building-scene.js:61`) and are drawn from the tree's frame at their own scale (`lobby/walker-paint.js:23-28`), so the narrower frame draws the same body in the same place; a walking body's ink keeps 35.5 units inside the frame's side. Read and measured on the tree; the lobby was not rendered | § 3.2; § 5.3 |
| The 3-D floor | its bodies, chairs, labels and nearest view keep their size (§ 3.4). Its desks, wall, tables and door move with the map; its walkers take the new routes and stand 89 px apart in a line | `08-3d-today-vs-coupled.png` shows what the pin prevents |
| The shipped floor | desks 18 px lower, first column 8 px left, PM office deeper, snack tables and restroom door 24 px lower | `02-floor-1280x800-today-vs-plus20.png` |
| The zoom at first sight | unchanged on a floor whose seats all have desks, in every window measured. **A floor with more seats than desks** draws the rest in a bench row one box high under the room (`scene.js:570`), which is 29 px taller; where the window's height limits the fit, that floor opens about 2.4 % smaller (by arithmetic on a 1,280 × 800 window: the room's 864 px and a strip of 292 px against 864 and 321; not rendered). Route: a seventh agent on the shipped map | § 1; § 13 |
| A floor whose map somebody saved, with desk areas under 305 px | nothing, if the map is re-drawn before the upgrade (§ 4.4). Upgraded first, until it is re-drawn: every desk and fact shown, each desk 18 px past the top of its area, a notice naming each area, no rugs in 2-D or 3-D, and walks through furniture (§ 4.1's third row). An older revision of its map with areas under 305 px can no longer be restored, and a removed map of that kind cannot be put back: a restore is held to today's box like a save (`Floors::makeCurrent()`, `server/app/Floor/Floors.php:224`) | § 4.1; § 4.4 |
| A phone | 26 px → 32 px at fit; the gain shows after a pinch | `04-phone-390x844-today-vs-plus20.png` |

## 7. The options, and the recommendation

The options differ along two lines: **what is scaled**, and **by how much**.

### What is scaled

- **S1. The character alone.** One constant. The chair stays 54 × 64 behind a character whose rect is now 81 px wide,
  so it all but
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
  the zoom at fit is unchanged. Saved maps with desk areas under 305 px need re-drawing (§ 4.4), and the frame is
  narrowed to stay inside the box (§ 3.2).
- **+ 25 % (scale 4.6875).** What the proposal's sentence described. 4 px more on a laptop. The rect is taller than
  the doors and the tallest character reaches half a pixel over them. The same re-lay holds it with nothing to spare:
  the bottom
  row's desks end 4 px from the room's front edge in place of 11, so the next thing that grows a desk grows the
  room and lowers the zoom. The frame at 48 units a side passes the box again at this size: the width allows a
  scale of 4.588 (§ 3.2).

**Chosen: S2 at + 20 %**, the seat's ruling ([§ 11](#11-the-size-decided)). It is the largest size that needs
no bigger doors and no bigger room.

### A lever that is not this card

The characters are small partly because the opening view shows the whole room, 1,784 px across. A room two
columns wide, or an opening view framed on the desks rather than the room, would make everything larger at once.
That changes the map or the camera's opening rule, not the character, and it is a different decision. It is named
here so it is not lost.

## 8. The slices

A first step, four pull requests and one operation. Slices 1, 2 and 3 touch different code, and may be built in
any order; slice 4 follows all three. A phrase marked *seen failing* was seen by this plan's prototype; *must be
seen failing* is the builder's to see.

**Merging without collisions.** Slices 1, 2 and 3 each edit FLOOR.md § 12, each its own rows: slice 1 adds *Floor
3-D body* and touches *Floor 3-D camera*; slice 2 owns *Character frame* and § 10.6's chair row; slice 3 owns *The
shipped default's grid*, the viewport row it cites and § 6.7 item 3. No slice reflows or re-wraps a row it does not
own, so two slices never change the same line. Each also appends a row to FLOOR.md's Appendix B and a decision to
§ 13, and two appends at one place do collide: the slices merge into `dev` one at a time, and each branch takes
`dev` in and re-runs `verify-floor.py` before its own merge. Each slice's changelog note is its own file under
`docs/changelog.d/`.

### The first step — the population, measured

Before slice 1, and again at the head of slice 4, the builder repeats [§ 5.1](#51-the-measured-run): a scratch
copy of the tree at `CHARACTER_SCALE` 4.5 with the box at 305 and the re-laid maps, and an untouched control, each
on a private database of its own, the whole PHP suite and the gates of § 5.1 run on both. **Every test or gate
red on the 4.5 copy and green on the control is a member of this change**, and each is matched to the slice that
turns it green. A red with no slice stops the build and goes to the seat. At the head of slice 4 the run is made
on the slice's own tree and its table must be empty.

### Slice 1 — the 3-D floor states its own body size

No visible change. `floor/floor-world.js` and `floor3d/view-limits.js` take the figures of § 3.4's first table
from figures of the 3-D floor (a body 1.2 units tall, a chair rect 67.5 px wide, a reach of 33.75 px) where they
read the 2-D character and chair rects. **A walker's height moves into the world:** `floor-world.js` states `h` on
every walker it builds, the seat's 1.2 or the helper's 0.56, and `floor3d/body-paint.js` draws that, its two
fallback readers (`seatHeight()`, `internHeight()`, `body-paint.js:88-89`) deleted. That is what lets the check
below read it: today the height is decided inside the painter's closure, which a probe cannot see.

- **Check.** `floor-world-probe.mjs` builds two worlds, **each from a scene built by its own copy of the layout**:
  the shipped `desk-layout.js` and a copy at `CHARACTER_SCALE` 4.5 with its box, over one fixture run that has a
  walker on its way (`mass-departure`). It compares a **named set** and nothing else: every sitter's `h`; every
  desk's `seat.half` and `chair`; every label's anchor (`x`, `depth`, `height`, `beside`); every walker's `h`, read
  from `world.walkers`; and `view-limits.js`'s `distance.min`. The two sets are equal. Feeding one prebuilt scene
  to both copies would make this check unable to fail, and comparing the whole world cannot pass: the routes and
  the carried 2-D figures of § 3.4 differ by design. It must be seen failing before the change; by the code, the
  second world's sitters are 1.44 units tall.
- **Check.** The 3-D floor photographed from `dev` and from this slice's tree with the 4.5 copy swapped in, same
  map, same run, same view (`tools/design/floor3d.browser.mjs`'s `still` row, under the heavy lock): the bodies,
  chairs and labels are the same on both. Compared by eye on a sheet; whether that row is byte-stable between two
  runs was not established for this plan.
- **Docs.** FLOOR.md § 12 gains a *Floor 3-D body* row and the *Floor 3-D camera* row cites it;
  `plan-13033-stage2-3d-floor.md` § 3.1's sentence that the 3-D height is the 2-D rect's is amended in place with
  the reason, and gains § 3.4's two lists.

### Slice 2 — the chair and the frame follow the scale

No visible change at 3.75. `characterOverdraw()` raises the drawn rect by the frame's raise in units over
`FRAME_UNITS_PER_PX`, and takes the frame's side from a stated figure in units, 54 today, which is half the rect
at any scale, held equal to `SEAT_VIEWBOX`'s by the selftest. The chair's rect is the character's width by 8/15
of its height on its foot line; each theme's `chair()`, studio's and cottage's, draws to the height it is handed
and refuses a call without one. **Both callers pass it** (§ 3.3): the layout passes its chair rect's height, and
`floor/agent-picture.js:32` passes the drawing's own 64.

- **Check.** `node tools/design/floor-fixture.browser.mjs --run fx-office --out after.png` gives the same bytes as
  the same command on `dev`, and so does a run of the cottage theme. No fixture run draws a cottage floor today
  (`grep -l cottage server/tests/Feature/Floor/fixtures/*.json` prints nothing), so the slice adds one **in a
  fixture file of its own, `fx-cottage.json`**, because slice 3 rewrites `fx-office.json`, and photographs it on
  `dev` first. It must be seen failing with the chair's share planted at 9/15, in each theme.
- **Check.** `AnAgentsPictureIsItsOwnTest` passes, and its probe's stand-in chair is changed to refuse a call
  with no height, so the test reds if `agent-picture.js` stops passing one. It must be seen failing with the
  height dropped from that call.
- **Check, new.** The width check of § 3.2, beside `leastBoxHeight()`: every rect the layout gives a desk, the
  frame among them, lies inside the box. It passes at 3.75. **Seen failing**, by measurement: at 4.5 with the
  frame at 54 units a side the frame spans −3 to 159.
- **The painter's probe** states the frame as the rect raised by the thought trail's height and widened by half
  its width (`painter-probe.mjs:422`), which is the frame only at 3.75. It is changed to state the raise in units
  over `FRAME_UNITS_PER_PX` and the side as the layout's figure, and `TheNewDeskKeepsEveryLeafTest` passes at 3.75
  and, for its height and top, on the copy below. **Seen failing** on the prototype (§ 5.1).
- **Check.** `tools/characters/selftest.mjs` § 7b and `tools/floor-themes/selftest.mjs`'s sizes leg pass on a copy
  of the tree with `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3, the frame's side at 48 and the box at 305.
  **Seen failing** today, on the prototype: *the character's overdraw in frame units … is SEAT_VIEWBOX*, and
  *chair's document is 54 × 64, drawn scaled by 1.200*, for both themes.
- **Docs.** FLOOR.md § 12 *Character frame* (the raise and the side stated in units), § 10.4's frame contract,
  which says the frame is raised by the trail's height, and § 10.6's chair row (*The desk, re-laid*);
  `docs/ATTRIBUTION.md`'s checksum rows for the two `theme.js` files, which
  `bin/asset-provenance.py` reds on as soon as their bytes move.

### Slice 3 — the three maps re-laid, and every map made from the shipped one

Visible: § 4.1's changes on the shipped floor. § 4.1, § 4.2 and § 4.3 applied to `default.tmj`,
`lounge-floor.json` and `solo-cubicles.json`, and every other map of [§
5.4](#54-every-map-in-the-repository-with-desk-areas)
re-made. **The variants are not one change each**; what each needs is § 5.4's table, and in short:

- `tools/design/gen-fx-snack.mjs`'s `VARIANTS` table names fixed cells of the shipped map (its lines 47 to 106),
  and the tool refuses the re-laid map until they are edited (*"snack-none: furniture cell (213, 51) holds 0 on
  the default, not 14"*). Every cell that names a moved piece moves three rows: the tall table (213, 51 → 54), the
  low table (216, 61 → 64), the door (214, 81 → 84), and the wall runs drawn round them: `restroom-sealed`'s row
  70 to 73, `restroom-one-spot`'s top wall from row 75 to 78 and its upright from there to the room's edge,
  `restroom-corridor`'s rows 72 and 83 to 75 and 86, and `snack-sealed`'s wall, which starts at the office's
  front return, from row 43 in place of 40. The floor lamp
  `restroom-corridor` lifts at (197, 82) does not move in the re-lay.
- `restroom-corridor`'s gap is re-cut from 88 px to **104 px** (its top wall over columns 200–203 and 217–221),
  which is `clear` at both sizes: at 88 px its walks are `clear` today and `snug` at 4.5 (§ 5.4).
- `restroom-one-spot` keeps its 80 px gap in this slice: no gap is `snug` at both sizes (§ 5.4). Slice 4 re-cuts
  it.
- `restroom-back` removes the two tables and the shipped door at their new cells and keeps its own door and wall
  where they are: with the bottom row at y 380 every walk of it is `clear` at both sizes.
- `fx-elevator.json`'s run `walled-in` carries walls of its own, a ring round the PM office. The ring is re-drawn
  round the re-laid office, its front wall on row 42, as card#12787 re-drew it for its own move.
- The embedded copies in `fx-office.json` and `fx-elevator.json` take the re-laid `desks` layer.

Then:

- **Decision.** The bottom row at y 380 or y 388 (§ 4.1), on a picture of each at 1,280 × 800 with a walker in
  the corridor, at today's size and with the 4.5 copy swapped in. This plan recommends y 380: at y 388
  `restroom-back` routes at `feet`. Recorded in FLOOR.md § 13 either way.
- **Check.** `walk-probe.mjs` mode `walks` on each of the three maps, with the shipped `desk-layout.js` and again
  with a copy at `CHARACTER_SCALE` 4.5 and box 305: every walk of the shipped map and of the lounge `clear`, **and
  every seat's `furniture` `kept`**; on the cubicles no walk at `feet`. **Seen failing**: the 4.5 run on each of
  today's three maps (§ 4's tables), and the second revision's lounge re-lay on `furniture` at both sizes (§ 4.2).
- **Check.** Each variant still tests what its note says, at both sizes: § 5.4's table is the expected result,
  and the slice prints it again from its own files.
- **Check.** `TheLoungeFloorRoutesEveryWalkTest` and `AWalkerKeepsClearOfWallsAndFurnitureTest` pass, and every
  other test of § 5.1's table this slice is named for.
- **Check.** `python3 tools/design/verify-floor.py` is green, G8 and G-scenery among its gates; `python3
  tools/design/restroom-door-drift.py` passes; `node tools/design/gen-fx-snack.mjs --check`,
  `gen-fx-turn-back.mjs --check` and `gen-fx-helper-returns.mjs --check` pass after the three are re-run and
  their output committed (the walking runs' clocks are computed from the routes).
- **Check, new.** No standing piece's drawn rect shares a pixel with a `walls` cell, on the **three maps that
  are meant to be good floors**: a leg of G-scenery for the shipped map, and the same rule in the lounge's and the
  cubicles' tests, since `verify-floor.py` opens only the shipped map. **Seen failing** on the prototype's first
  re-lay (the tall snack table across the PM office's wall) and passing on all three re-lays (Appendix A item 8).
  **It is not run over every fixture map:** measured today, `restroom-corridor.json`, `restroom-one-spot.json`,
  `restroom-sealed.json` and `snack-sealed.json` each stand a piece in a wall on purpose, to block a walk.
- **Pictures, to the operator with the pull request.** The shipped floor, the lounge and the cubicles, each
  before and after at 1,280 × 800 (the prototype's: `10-`, `13-`, `14-`; `13-` shows the second revision's lounge
  and is re-taken), and the decision's pair.
- **Docs.** FLOOR.md § 12 *The shipped default's grid* (the aisle, the corridor, the strips) and the viewport row
  it cites; § 10.3; **§ 6.7 item 3, from its paragraph on the shipped default onward** (FLOOR.md line 6107 at
  `df8bb37d`): the door's cell (1,712, 648), its threshold, the lane, the four waiting spots and every desk's
  route length, then the same for `lounge-floor.json` and `restroom-corridor.json`, each re-printed from
  `walk-probe.mjs`'s `restroom` and `walks` answers; § 13 row 112's description of the lounge;
  **`docs/ATTRIBUTION.md`'s SHA-256 row for `resources/floor/default.tmj`** (its line 76); a changelog note.

### The operation — the aimla floor's saved map, before slice 4

Seat ruling. After slice 3 is merged and the sandbox has it, and **before slice 4 is merged**, the seat saves
slice 3's `lounge-floor.json` to the aimla floor through the console. The sandbox then runs today's size on a map
that already holds the larger box, and slice 4's deploy finds nothing to re-draw. It is not a pull request. The
save is accepted by the box of that day: **measured**, the corrected lounge re-lay passes `FloorMap::parse()` and
`DeskSlots::refuse()` at the 276 px box. The seat then opens the Room maps list and re-draws or removes each
other map it names.

### Slice 4 — the characters a fifth larger

Visible: § 3. `CHARACTER_SCALE` 4.5, `FRAME_UNITS_PER_PX` 4/3, the frame's side 48 units on both sides of the
boundary, `Z_A1` 102, `FURNITURE_BOX` 440 × 305, `CREST_TOP` re-measured.

- **The first step, repeated** on this slice's own tree: its table is empty.
- **The two wall controls move to a map that has room for them.** `AWalkerKeepsClearOfWallsAndFurnitureTest`'s
  two RED controls (its lines 293 and 308) plant a wall column in the strip left of the first desk and look for
  the column that leaves the room's one exit a body wide. After the re-lay that strip is 80 px of open floor and
  the body is 81, so no column can leave it `snug`, and both controls fail with *"no column of the default's left
  strip leaves …"*. They are **not deleted and not loosened**: they run, with the same planting rule and the same
  assertions, on a committed copy of the re-laid default whose first column of desks stands at x 104
  (`fixtures/maps/strip-wide.json`, made by the generator, which gains an edit that moves a `desks` object).
  **Measured** on that copy at 4.5: with no plant every seat's walk to and from the elevator is `clear`; with the
  wall on column 1, ten of twelve are `snug` and none `feet`; on column 2, ten are `feet`. At today's size the
  same rule finds column 3 for `snug`. It must be seen that each control still reds with its plant left out.
- **`restroom-one-spot` is re-cut** from an 80 px gap to **88 px** (its top wall's cell at column 202 removed):
  **measured**, every seat reaches the door at `snug` at 4.5, which is what the fixture's note says it tests.
  That it still holds exactly one waiting spot is the fixture's own test's to show
  (`ACharacterTakesARestroomBreakTest`); not run on the re-cut for this plan.
- **Check, new.** A leg of `tools/characters/selftest.mjs`: the character rect is no taller than the elevator's
  doors and no taller than the restroom door. It must be seen failing at 4.6875. It holds height only; § 6 says
  the rect is wider than the restroom door today.
- **Check.** The width check of slice 2 passes with the frame at 48 and **is seen failing** with it put back to
  54.
- **Check, new.** The crest table's other side (§ 3.2): the closest row of `CREST_TOP` lies within 2 units of
  its sleeper's topmost ink. **Seen failing**, by measurement: today's table at 4.5 leaves 6.94 units. It passes
  today's table at 3.75 (0.01, at the selftest's 16 keys a row).
- **Check.** `node tools/design/sleeper-zs.browser.mjs` passes, and its `--layout above3` prints the sizes the
  document then states: the z's keep out of the monitor, the lamp, the desk and the trail, off the face and off
  each other, at the new scale, the new frame, the new path and the new table. If it reds on `Z_A1` 102, the path
  is re-fitted with that tool inside the frame of 48 units, which is the part that is fixed.
- **Check.** `tools/characters/selftest.mjs`, `tools/floor-themes/selftest.mjs`, `python3
  tools/design/verify-floor.py`, `bin/asset-provenance.py`, and every test of § 5.1's table.
- **Check.** Slice 1's probe still reports its named set equal.
- **Check.** `verify-floor.py`'s G-scenery legs read the body's width from FLOOR.md § 12's *Character rect* row,
  so they judge the new size only once that row says 81 × 144. Leg 3 holds the two snack tables' spots a queue
  spacing apart: they are 89.4 px apart and the spacing becomes 89. **Measured** on the prototype with the row
  changed: G-scenery passes. **Seen failing** with the low table two tiles nearer, at today's spacing.
- **The Stats page's keeper** keeps its size: `.stats-figure > img` is 142 px wide (§ 3.2).
- **The console's two sentences** (seat ruling). After this slice a removed map whose desk areas are under
  305 px cannot be restored, because a restore is held to today's box (`Floors::makeCurrent()`,
  `Floors.php:224`), while `resources/views/console/floors/index.blade.php` (its closing paragraph) and
  `FloorController::remove()`'s status message each say the removed map *"is still there to restore"*. Both are
  corrected to say what is true: the revision is kept, and it can be restored if its desk areas hold today's
  desk. No behaviour changes.
- **Fixtures.** The three generators of slice 3 are re-run and committed.
- **Pictures, to the operator with the pull request**, from the pull request's own tree: the set of § 6; **a desk
  of the cottage theme, its character sitting and its chair empty, before and after**, which no picture of this
  plan shows; the roster's pictures before and after (`11-` is the prototype's); **a sleeping desk with the
  refitted z's**, and the tool's sheet of every species' worst sleeper (`--shot`); the lounge and the cubicles.
- **Docs.** § 9's list; the changelog note; the upgrade warning of § 10 in the pull request's body and the
  release's.

## 9. The documents each slice makes wrong

| Document | What | Slice |
|---|---|---|
| FLOOR.md § 12 *Character rect*, *Furniture box at the cap*, *Desk element rects* | the figures | 4 |
| FLOOR.md § 12 *Character frame*; § 10.4's frame contract | the raise and the side stated in units, where the contract says the trail's height and half the rect (2); 204 × 225.6 from (−48, −33.6) (4) | 2, 4 |
| FLOOR.md § 12 *Sleeper's z's*; § 10.4 item 4 (*Where they stand*, the overdraw, the measured crests) | `Z_A1` 102, `L` and the three sizes as the tool prints them, the crest table re-measured, why, and its two-sided check | 4 |
| `tools/design/sleeper-zs.browser.mjs` | its own copy of the path's far end, `Z3.a1` (§ 3.2) | 4 |
| FLOOR.md § 12 *Elevator lane*, *Queue spacing*, *Restroom lane*, *Restroom threshold*, *Snack spot*, *Snack spacing* | the pixel figures each row derives from the rect | 4 |
| FLOOR.md § 12 *The shipped default's grid* and the viewport row it cites | the aisle, the corridor, the margins | 3 |
| FLOOR.md § 6.7 item 3, from its paragraph on the shipped default onward | the door's cell, the threshold, the lane, the four waiting spots and every desk's route length on the shipped map, then on `lounge-floor.json` and `restroom-corridor.json`, and the one-spot variant's sentence | 3; the figures that move with the body, 4 |
| FLOOR.md § 5.1, § 10.3, § 10.6 (*The desk, re-laid*: its table of rects, and the chair row), § 4.6 (the office's box) | the rect, the box and the chair | 2, 3, 4 |
| FLOOR.md § 13 | row 112's lounge description (3); the bottom row's decision (3); a new decision row: the operator's choice, the seat's ruling for a fifth, this shape, the refused options of § 7 and § 3.2 (4) | 3, 4 |
| FLOOR.md § 12, a new *Floor 3-D body* row; `plan-13033-stage2-3d-floor.md` § 3.1 | the 3-D sizes as their own figures, and what follows the 2-D floor | 1 |
| `docs/ATTRIBUTION.md` | the SHA-256 row of every file under `resources/` whose bytes move: the two `theme.js` (2); `resources/floor/default.tmj`, its line 76 (3); `resources/characters/creatures.js` and `resources/floor/furniture-box.js` (4) | 2, 3, 4 |
| `resources/views/console/floors/index.blade.php`; `FloorController::remove()`'s message | *"still there to restore"* (§ 8, slice 4) | 4 |
| `docs/design/FLEET-STATE.md` § 8.7 | the worked room map's 440 × 276 slot | 4 |
| `docs/changelog.d/` | one note a slice | 1 to 4 |
| The release pull request | the upgrade warning of § 10 | 4 |

None of these is left to memory: each is a row of [§ 5.1](#51-the-measured-run)'s table, red on the measured
copy until its document is changed. `verify-floor.py` reds on § 10.3, § 4.6 and FLEET-STATE § 8.7;
`bin/asset-provenance.py` on the three checksum rows; `TheDeskIsReLaidTest` on § 10.6's table;
`AnIdleDeskDrawsItsSleeperTest` on § 10.4's overdraw and crests and § 12's `L`;
`ACharacterTakesARestroomBreakTest` and `restroom-door-drift.py` on the restroom rows until § 12's *Character
rect* says 81 × 144. The rows no test holds are found by § 5.5's `git grep`.

## 10. Conditions that cross a boundary

- **The code and an install's saved maps.** The code declares the box. The console checks a map against it when
  the map is saved or restored; the floor checks it again when it draws. **Nothing checks a saved map at the
  moment of an upgrade, nothing re-draws one, and neither end can**: the maps are the install's data, and a map
  is a drawing whose walls and furniture a program cannot move for its author. No automatic rewrite is proposed.
  The release therefore carries this upgrade warning, in the installer's words:

  > **Before you upgrade**, re-draw each room map you saved in the console so that its desk areas are 305 px
  > tall. They had to be 287. The version you run today accepts the taller areas, and a floor whose map is
  > re-drawn first shows nothing out of place at any point. A map whose desk areas are already 305 px or taller
  > needs nothing.
  >
  > In Tiled, for each row of desk areas:
  >
  > 1. Make every area in the row 305 px tall by pulling its **bottom** edge down. A desk stands on the bottom of
  >    its area, so the row's desks move down with it.
  > 2. If the bottom edge now touches a wall, a table or a door, move that piece down clear of it, and anything
  >    that piece now touches in turn.
  > 3. If the row cannot go down, because it would pass the room's front edge or because the piece under it has
  >    another row of desks right below, end the row where it can end and move the whole row **up** instead, only
  >    as far as it needs. A wall behind the row moves up with it.
  > 4. Look at where characters walk: leave at least 104 px in every doorway and 88 px between two columns of
  >    desks, and move any furniture that stands in a passage that narrow. A desk now fills its area to the top; it
  >    used to leave 11 px free there. Where a character walks out behind its desk, between the desk and a wall,
  >    move that wall until 24 px of floor are free between it and the top of the area.
  >
  > Save, and open the floor after the upgrade: there is no notice, each desk has its rug, and nobody walks
  > through a desk, their own couch included.
  >
  > **The quick way, for a room that was close to the shipped floor:** copy the map's text out of its edit page
  > into a file, then press *Remove map*. The room returns to the shipped floor, which is already re-drawn. Keep
  > the file: after the upgrade a removed map with desk areas under 305 px **cannot be restored**, and neither can
  > any older revision of one.
  >
  > **If you upgrade first:** until a map is re-drawn its floor shows every desk and every fact, with a notice
  > over it, without its rugs, and with characters walking through furniture. The console's Room maps page lists
  > the rooms concerned.

  Which end declares and which checks: the release declares the recipe; the console's list and the floor's notice
  check an area's size; **nothing checks a doorway or an aisle, the floor behind a desk, or an area drawn across
  a wall**, which an administrator sees only as characters crossing furniture or a desk with no rug. The 104, 88
  and 24 px are what § 4's three re-lays left where every walk was `clear` and kept off its own furniture, not
  bounds derived for every map; § 4.4 has the recipe's test on those three maps, word for word.
- **The 2-D layout and the character tree.** The layout cannot import the tree, so `FRAME_UNITS_PER_PX` and the
  frame's raise are stated on both sides and held equal by `tools/characters/selftest.mjs` § 7b. The layout
  declares, the selftest checks. The desk's edge crosses the same boundary the other way: the layout declares it,
  the tree's crest table depends on it, and after slice 4 the selftest's two-sided leg checks it. The frame's side
  crosses it too: stated on both sides from slice 2, held equal by the same selftest, and held inside the box by
  the width check.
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

**What the ruling costs, which the first revision understated:** every saved map whose desk areas are under
305 px has to be re-drawn, not only re-saved (§ 4.4, § 10), and the aimla floor's is one of them. At + 7 % the
aimla floor's is not. That cost was measured after the pictures the size was judged on, and is stated here so the
ruling can be re-read against it. Revision 3 adds two more of the same kind: the z's over a sleeper are refitted
(§ 3.2), and the lounge's office wall moves (§ 4.2).

Also the seat's, and reversible: the helpers keep their size (§ 3.5); the foot line stays 26 px, with the crest
table re-measured (§ 3.2); the bottom row's 8 px (§ 4.1); the frame narrowed with the character and the box left
where they are (§ 3.2); no console line for an area across a wall (§ 4.4); the map re-drawn before the upgrade
and the sandbox's lounge saved between slices 3 and 4 (§ 8); the console's two sentences corrected (§ 8).

## 12. What could falsify it, and what is not defended

- **A saved map with no room to grow.** A room whose desks stand under a wall with less than 18 px below has to
  be re-drawn round its walls, as the cubicles were (§ 4.3). The check: the console's list after the upgrade.
- **A saved map whose areas are tall enough and whose passages are not.** Nothing names it (§ 10). What a person
  sees is a character walking through a desk, or across its own couch. Not defended beyond the release's recipe.
- **A re-lay that routes every walk at `clear` and still walks a seat across its own couch.** It happened in this
  plan's second revision, on the lounge (§ 4.2): the tier says nothing of it. The check: the probe's `furniture`
  beside its tier, in slice 3's walk check, and `TheLoungeFloorRoutesEveryWalkTest`. A saved map has no such
  check; the recipe's *24 px behind a row* is what stands in for it.
- **A species whose sleeping z's no longer clear the furniture, or whose z's read too small.** In units the
  monitor and the lamp are smaller and lower against a larger character, the head lies lower, and the frame is
  narrower. The check: `sleeper-zs.browser.mjs` in slice 4, which judges exactly this; its reduced run passes
  every measured bound on the chosen numbers (§ 3.2). How the refitted z's *look* is the operator's, on slice 4's
  sleeping desk.
- **Something a desk draws that is not in the layout's table.** The width check reads the rects the layout
  gives. A part painted past its rect would pass it. The check: `TheNewDeskKeepsEveryLeafTest`, which reads what
  the painter really drew, and § 3.2's ink measurement of every sleeper.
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
- **A scale between 4.5 and 4.588.** The width check passes up to there and the door check stops at 4.5, so the
  door check is the one that binds. Above 4.588 both red.
- **Not defended: two faults at once.** A saved map that is both too small and being edited while the upgrade
  lands is the console's existing refusal, unchanged.
- **Not defended: a scale above 4.5 with today's doors.** Slice 4's door check refuses it by name.

## 13. What was validated, and what was not

Validated, on scratch copies of the tree (Appendix A). The figures of revisions 1 and 2 were re-measured for
revision 2; what revision 3 added is marked.

- The desk's rect table at scales 3.75, 4.0, 4.5 and 4.6875, and the box each needs.
- The fit zoom in five windows, and that it is the same before and after with the re-laid map.
- § 4.1's table: the shipped map's walks today, at + 7 %, by width alone, as the floor would really draw it at
  + 20 %, and with slots grown up and grown down; and that the re-lay makes every walk `clear` at 81 px and at
  today's size, with the bottom row at y 380, 388 and 391.
- § 4.3's table: the cubicles' walks today, at + 20 % as they stand, and on each step of the re-lay, at both sizes.
- That `verify-floor.py` accepts the re-laid shipped map and reds only on the document rows, passes whole on it
  at today's size, and passes G-scenery with the document's character rect at 81 × 144.
- The wall rule on the three re-lays of revision 2, on its failing control, and on every fixture map as it stands
  today.
- That the two selftests red today on a changed scale, on the frame and on the chair, and that the frame's check
  passes once the raise is in units.
- The desk's edge at both sizes, the crest table's 51 rows against their sleepers' ink at both.
- That the 3-D floor's bodies grow with the 2-D scale today, by reading the code and by one pair of pictures, in
  which the larger body covers its chair; and, by reading the code only, where its labels are anchored and where
  a walker's height is decided.
- That a restore is held to today's box, that a removal returns a room to the shipped floor, and that the
  console has a *Remove map* control, each by reading the code.
- The pictures this plan names, each looked at.
- **Revision 3: the whole PHP suite**, every test file under `server/tests` (`find server/tests -name
  '*Test.php'`), on three copies, each on a private database of its own: the control, the 4.5 copy, and the 4.5
  copy with one document row changed. The control is green in every file. § 5.1 has the reds.
- **Revision 3:** the repository's gates that need no browser, on the control and the 4.5 copy (§ 5.1).
- **Revision 3:** the frame's span and every sleeper's ink against the box, 12,960 documents at each of ten
  settings; the character selftest whole on the chosen frame and path (*ALL CREATURE SELFTESTS PASS*); and
  `sleeper-zs.browser.mjs` in its reduced form on the chosen numbers (§ 3.2).
- **Revision 3:** the upgrade recipe's steps applied by script to today's three maps, each result through
  `FloorMap::parse()` and `DeskSlots::refuse()` at both boxes and routed at both sizes (§ 4.4), with a control the
  check refuses.
- **Revision 3:** the lounge re-lay, corrected, by the probe on fifteen variants at both sizes and by
  `TheLoungeFloorRoutesEveryWalkTest` itself at both sizes (§ 4.2).
- **Revision 3:** every variant map's walks today, re-laid at today's size and re-laid at 4.5, and the re-cuts
  of three of them (§ 5.4); the two wall controls on a map with the first column at x 104 (§ 8, slice 4).
- **Revision 3:** the roster's and the Stats page's pictures, 480 a pose over every species, in nine poses,
  between today and 4.5, with the frame wide and narrowed (§ 6).
- **Revision 3:** the import closure of § 5.3, by script.

Not validated:

- **The browser rows were not run** on any copy: `floor-ride.browser.mjs`, `floor3d.browser.mjs`,
  `distinct.browser.mjs`, `floor-fixture.browser.mjs`. CI's `browser-smoke` job runs them; a member of this
  change that only a browser row sees is not in § 5.1's table. `sleeper-zs.browser.mjs` was run once, in its
  reduced form, on the chosen numbers only; its full scan, its `--selftest` and its sheet were not.
- **The suite was not run on the re-laid maps at today's size** (slice 3 alone) with a database. The second
  reviewer ran the tests that need none on such a copy, all green; of the ones that do, this plan ran only the
  lounge's, on the corrected re-lay.
- **The measured 4.5 copy is the second reviewer's prototype**, not the design as revision 3 leaves it: its frame
  is 54 units a side, its lounge is revision 2's, its shipped map has the bottom row at y 388, and its chair is
  today's drawing scaled by the painter. The narrowed frame, the corrected lounge, the re-cut variants and the
  control map were each measured on their own, by the probe or one test, and **the whole suite was not re-run on
  a copy holding all of them together**. That run is slice 4's first step, on its own tree.
- **The save through the console** before an upgrade was checked by the parser and the slot check, the two
  refusals a save makes, and not by a signed-in save against a database.
- **The Stats page's keeper and the lobby's walkers** under the narrower frame: read from the stylesheet and the
  code, and the walking ink measured; neither page was rendered.
- **`restroom-one-spot` re-cut to 88 px**: its walks were routed (`snug` at 4.5); that it still holds exactly one
  waiting spot, which its test asserts, was not run. The same for `restroom-corridor` at 104 px and its approach.
- **`fx-elevator`'s `walled-in` ring** was not re-drawn, and the embedded maps were not re-made by this plan; the
  second reviewer's copies of them were used as they are.
- **Slice 1's probe was not prototyped.** The named set is from reading `floor-world.js` and `body-paint.js`;
  that nothing else under `floor3d/` draws from the 2-D figures the world carries was not traced.
- **The overflow bench row's effect** on the zoom and on the 3-D floor's depth is arithmetic, not a render.
- **The cottage theme** was not photographed; slices 2 and 4 require it.
- **No saved map of any install was read**, the aimla floor's included: that it is `lounge-floor.json` as
  committed is FLOOR.md § 13 row 112's statement, not a reading of the store.
- **The recipe's 104, 88 and 24 px** are what worked on three maps, not derived bounds.
- **The pictures `09-`, `11-`, `12-` and `13-`** were taken before revision 3: the z's in them are not refitted,
  the roster's marked pictures have the marker where the wide frame puts it, and the lounge is revision 2's.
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

## 16. What revision 3 changed

A second design review (head `635d6bc2`) built the re-laid maps at both sizes and ran the floor tests on them. It
found two major faults and seven minor ones, and that § 5's search commands had again missed members. The seat
ruled that the population be established by measurement. Doing that found one more fault the review had not.

| Revision 2 said | Revision 3 | Where |
|---|---|---|
| everything a desk draws is inside its box | at 4.5 the frame is 3 px past the box and 739 of 1,440 sleepers' z's or glow with it; the frame is narrowed to 48 units a side and the z's path to 102; a width check beside the height's | § 2, § 3.2, § 6, slices 2 and 4 |
| a recipe that never moves an area's top | a recipe that says what the re-lays did, applied by script to today's three maps and put through the parser | § 4.4, § 10 |
| the lounge re-laid with its front row against the office's wall, every walk `clear` | that re-lay walks the office's seat across its own couch, at both sizes; the wall moves three tiles up; the lounge's own test run on the result | § 4.2 |
| the populations as five search commands | the whole suite and the gates run at 4.5 against a control, as the plan's first step; the search widened to one closure held a superset of what the run found; the pages followed by import | § 5, § 8 |
| each variant map *the default with one thing changed* | the generator's table edited cell by cell; one gap re-cut in slice 3, one in slice 4; the controls' wall moved to a map with room for it | § 5.4, § 8 |
| one caller of the chair | two; the roster's picture passes the drawing's own height, and a call without one throws | § 3.3, slice 2 |
| a removed map can be put back | it cannot, once its areas are under the box; the console's two sentences are corrected and the recipe says to keep a copy | § 6, § 10, slice 4 |
| re-draw after upgrading | re-draw before: the taller areas save on today's version | § 4.4, § 10, the operation |
| every saved map must be re-drawn | only one whose desk areas are under 305 px | Summary, § 4.4, § 11 |
| a fifth slice, a console line for an area across a wall | dropped by the seat's ruling | § 4.4 |
| a walker's 3-D height pinned through its seat | it is decided in the painter; slice 1 moves it into the world so its probe can read it. A bench row makes the 3-D floor deeper | § 3.4, slice 1 |
| slice 2's cottage run in `fx-office.json`; no word on the shared document | its own fixture file; which rows each slice owns and the order they merge in | § 8 |
| slice 3's documents without the door's figures or the map's checksum | FLOOR.md § 6.7 item 3 and `docs/ATTRIBUTION.md` | § 8, § 9 |

## Appendix A — the prototype, and how to re-measure it

Each prototype is a copy of the tree (`rsync -a --exclude=.git`) with these edits. `S` is the scale.

- `server/public/js/floor/desk-layout.js`: `CHARACTER_SCALE = S`; `FRAME_UNITS_PER_PX = 108 / (18 × S)`; in
  `characterOverdraw()`, `const top = c.y - 33.6 / FRAME_UNITS_PER_PX;`; the chair's rect
  `{ x: sitter, y: slab + FOOT_UNDER_SLAB - ch * 8 / 15, w: cw, h: ch * 8 / 15 }`.
- `resources/floor/furniture-box.js`: the height `leastBoxHeight(440, { w: 18, h: 32 })` prints for that copy.
- The three maps: § 4.1's, § 4.2's and § 4.3's tables.
- For the roster's third row and the sleeper's third panel only: every row of `CREST_TOP` raised by 6.
- For revision 3's frame measurements: `SEAT_VIEWBOX` as `{ x: -M, y: Z_TOP, w: 108 + 2 * M, h: 192 - Z_TOP }`,
  the layout's overdraw as `{ x: c.x - M / FRAME_UNITS_PER_PX, w: c.w + 2 * M / FRAME_UNITS_PER_PX }`, and `Z_A1`,
  for the margin `M` and the path's end being tried.

Revision 3's copies are the second reviewer's three trees (today; re-laid at today's size; re-laid at 4.5 with
the edits above, the bottom row at y 388 and the variant maps regenerated), copied and not edited, each with its
own `.env` naming a private MariaDB started for it under the scratch folder (`mariadbd --no-defaults
--skip-networking`, socket only). The shared `mezzanine_test` was never used.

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
6. **The maps** (§ 5.4). Run from the repository root as `python3 slots.py 305`:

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

9. **The frame and the sleepers** (§ 3.2). In a copy: for every key of `SPECIES_KEYS` and `i` in 0 to 29, the
   seat `bounds/<species>/<i>`; for each, `sleepDocument(key, { species, frame, deskTop, clear })` for `frame` 0
   to `SLEEP_LOOP`, with `deskTop` from `deskTopShare()` and `clear` from `characterOverdraw()`; the least and
   greatest x and the least y of `inkBounds()` (`tools/design/svg-document.mjs`) over the nine documents, set on
   the box as `character.x + units ÷ FRAME_UNITS_PER_PX`. A sleeper is outside when that is under 0 or over the
   box's width. z1's height is the largest `data-h` among the still's z's.
10. **The recipe's test** (§ 4.4). Today's three maps edited by script as the recipe's steps say, each file then
    given to `FloorMap::parse()` and `DeskSlots::refuse()` with the application booted from a copy (so the box is
    the copy's own), and to item 3's probe in the control and in the 4.5 copy. For a seat, the probe's `furniture`
    is read beside its `tier`.
11. **The pictures of every pose** (§ 6). `agentPictures({ characters, chair: null, box })` in two copies, over
    every species at the seats `pic/<species>/0` to `9`, for each pose and glyph of `desk/desk-poses.js`'s table,
    compared as strings; and `standingFrame()` for each species the same way.
12. **The measured run** (§ 5.1). In each copy, every file of `find tests -name '*Test.php'` given alone to `php
    vendor/bin/phpunit --no-progress <file>`; a file is red when that exits other than 0. The files that use no
    database ran five or six at a time and the others one at a time; **a file red in a pass that ran beside
    others was run again alone before it was counted**, because a migration running beside it fails it. Then the
    gates, each from the copy's root: `python3 bin/asset-provenance.py`, `node tools/floor-themes/selftest.mjs`,
    `node tools/floor-models/selftest.mjs`, `python3 tools/design/verify-floor.py`, `python3
    tools/design/restroom-door-drift.py`, `node tools/design/door-view.selftest.mjs`, the three `gen-fx-*.mjs
    --check`, and `node tools/characters/selftest.mjs`.
13. **The closure** (§ 5.2, § 5.3). The script below, run from the repository root: with no argument for § 5.3,
    and with § 5.2's seeds for § 5.2.

    ```python
    #!/usr/bin/env python3
    """closure.py [seed ...] -- every tracked file that reaches a seed, by script. Run from the repository root.

    An edge A -> B ("A reads B") is one of:
      import   a JS/MJS/HTML file's static or dynamic import / export-from / script src that resolves to B on disk
      name     A, a test or a tool (server/tests, tools, bin), holds B's path from a directory up ('floor/desk-layout.js'), or
               its bare file name when that name is unique in the tree: how a PHP test names its probe, a view its page
               script, a tool the module it loads by a computed path. In a test or a tool a comment that names B counts (the edge
               errs wide); a view counts only where it loads the script (PublicAsset::url / src=); application PHP counts
               only for a file under resources/ (FurnitureBox.php reads furniture-box.js, SpeciesList.php the species list).
               B is a script, a fixture (named by its stem too: 'fx-office'), or a seed: a map or a document given as a
               seed is followed to the tests and tools that name it
      route    A holds the asset route's spelling of B ('/art/characters/...', '/art/themes/...'): how the page loads the
               character tree and the themes without an import
      class    A holds the PHP class B declares (FurnitureBox): how the box reaches a view and a page
      view     the Blade view A @includes or @extends the view B
    The closure is every file with a path of such edges to a seed. docs/ and vendored code are left out."""
    import os, re, subprocess, sys, collections
    seeds = sys.argv[1:] or ['server/public/js/floor/desk-layout.js', 'server/public/js/floor/agent-picture.js',
                             'resources/floor/furniture-box.js', 'resources/characters/creatures.js']
    files = [f for f in subprocess.run(['git', 'ls-files'], capture_output=True, text=True).stdout.split('\n')
             if f and (not f.startswith('docs/') or f in seeds) and '/vendor/' not in f
             and not f.endswith(('.png', '.jpg', '.ico', '.woff2', '.lock', '.glb')) and 'package-lock' not in f]
    text = {}
    for f in files:
        try: text[f] = open(f, encoding='utf-8').read()
        except Exception: pass
    files = list(text)
    base = collections.Counter(os.path.basename(f) for f in files)
    IMPORT = re.compile(r'''(?:from\s*|import\s*\(\s*|import\s+|src=)["'`]([^"'`]+)["'`]''')
    NAMER = re.compile(r'^(server/tests/|tools/|bin/)')   # who may read a script by naming it
    ROUTES = {'resources/characters/': '/art/characters/', 'resources/floor/themes/': '/art/themes/'}
    def php_class(f):
        m = re.search(r'^(?:final\s+|abstract\s+)?(?:class|trait|interface)\s+(\w+)', text[f], re.M)
        return m.group(1) if f.endswith('.php') and m else None
    def view_name(f):
        m = re.match(r'server/resources/views/(.+)\.blade\.php$', f)
        return m.group(1).replace('/', '.') if m else None
    readers = collections.defaultdict(dict)       # B -> {A: kind}
    fileset = set(files)
    for a in files:
        if a.endswith(('.js', '.mjs', '.html')):
            for spec in IMPORT.findall(text[a]):
                if spec.startswith('.'):
                    b = os.path.normpath(os.path.join(os.path.dirname(a), spec))
                    if b in fileset: readers[b].setdefault(a, 'import')
    for b in files:
        keys = []
        parts = b.split('/')
        if len(parts) >= 2: keys.append(('name', '/'.join(parts[-2:])))
        if base[os.path.basename(b)] == 1: keys.append(('name', os.path.basename(b)))
        if '/fixtures/' in b and b.endswith('.json'): keys.append(('name', os.path.basename(b)[:-5]))   # a test names a fixture by its stem
        for d, r in ROUTES.items():
            if b.startswith(d): keys.append(('route', r + b[len(d):])); keys.append(('route', r.rstrip('/')))
        c = php_class(b)
        if c == 'FurnitureBox': keys.append(('class', c))
        v = view_name(b)
        if v: keys.append(('view', "'" + v + "'"))
        for a in files:
            if a == b or a in readers[b]: continue
            for kind, k in keys:
                if kind == 'name':
                    if a.endswith('.blade.php'):      # a view reads a script only where it loads one
                        if not re.search(r"(?:PublicAsset::url\(|src=)[\"']?[^\n]*" + re.escape(k), text[a]): continue
                        readers[b][a] = 'name'; break
                    if not ((b.endswith(('.js', '.mjs', '.py')) or b in seeds or '/fixtures/' in b) and (NAMER.search(a) or (a.startswith('server/app/') and b.startswith('resources/')))): continue
                if kind == 'view':
                    if a.endswith('.blade.php') and re.search(r'@(?:include|extends|includeWhen|includeIf)\([^)\n]*' + re.escape(k), text[a]): readers[b][a] = 'view'; break
                    continue
                if k in text[a]: readers[b][a] = kind; break
    seen = {s: ('seed', None) for s in seeds}
    queue = list(seeds)
    while queue:
        b = queue.pop(0)
        for a, kind in sorted(readers[b].items()):
            if a not in seen: seen[a] = (kind, b); queue.append(a)
    def cls(f):
        if f.endswith('.blade.php'): return '1 view'
        if re.search(r'/(main|floor-name|seat-token)\.js$', f) and f.startswith('server/public/js/'): return '2 page entry script'
        if f.startswith('server/public/js/'): return '3 page module'
        if f.startswith('resources/'): return '4 served art and data'
        if f.startswith('server/app/') or f.startswith('server/routes/'): return '5 PHP application'
        if f.startswith('server/tests/') and f.endswith('Test.php'): return '6 PHP test'
        if '/fixtures/' in f: return '7a fixture'
        if f.startswith('server/tests/'): return '7 test probe and support'
        if f.startswith('tools/') or f.startswith('bin/'): return '8 tool'
        return '9 other'
    by = collections.defaultdict(list)
    for f, (kind, b) in seen.items(): by[cls(f)].append((f, kind, b))
    for c in sorted(by):
        print(f'## {c.split(" ",1)[1]}: {len(by[c])}')
        for f, kind, b in sorted(by[c]): print(f'  {f}' + ('' if b is None else f'   <- {kind} {b}'))
    ```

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
| `13-lounge-today-vs-plus20.png` | the lounge floor today and as revision 2 re-laid it at + 20 %; § 4.2's office wall is not moved in it |
| `14-cubicles-today-vs-plus20.png` | the cubicle floor today and re-laid at + 20 % |
| `today-*.png`, `plus07-*.png`, `plus20-*.png`, `plus25-*.png`, `relaid-*.png`, `lounge-*.png`, `cubicles-*.png` | the single shots the sheets are made from |

Four sets of single shots were taken before the snack tables and the door were moved and show the tall table
across the wall: `plus20-1366x657*`, `plus20-1440x900*`, `plus20-helpers*` and `plus25-*`. Of the sheets, `07-`
and the fourth panel of `01-` are made from them; both are desk close-ups with the table out of frame.
