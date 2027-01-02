# Plan — rounder furniture on the 3-D floor, the desk and the chair first (card#15491)

**Status:** a design and a build plan. Slice 1, the desk and the chair, slice 2, the couch, the armchair and the
cushion, and slice 3, the lamps and the monitor, are built to option A of [§ 11](#11-questions-for-the-operator)'s first
question; the second's answer is B, so slice 4 is not built and the plan is complete. Figures and sentences about *today* are of the tree before slice 1. It answers the operator's choice of 2026-12-23 on
card#15491 (comment 22957): *"Rounder 3D furniture: YES (large; design first)."* The card's rule holds for every
slice below: proposals come with before-and-after pictures, and nothing ships until the operator picks it.

**Scope:** the furniture of the 3-D floor (`/floor/{floor}/3d`). Five pull requests at most, the first the desk and
the chair. No change to the 2-D floor, to a floor map, to the theme registry's kinds, to the server, or to what the
asset gate accepts.

Citations are `path:line` at commit `470a9ed6` (`origin/dev` when this branch was cut). A line number is a pointer:
the named function, constant or section is the claim. Code under `server/` is written from the repository root.

Every figure marked **measured** was read on the development host on 2026-12-30, with the command beside it. The
budget figures come from the repository's own browser row; the prototype's figures come from the programs in
[Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it), which builds two candidate pieces with the
shipped geometry code, and [Appendix B](#appendix-b--the-edge-line-and-how-to-re-measure-it), which draws their
edge lines. Figures marked **estimate** are not measured.

---

## Summary for the operator

- **What a person sees today.** On the 3-D floor the characters are round, soft toys and the furniture they sit at
  is flat slabs with hard corners. The 2-D floor does not have this gap: its desk and couch are drawn with rounded
  corners.
- **Why.** Every desk, chair, couch and lamp in 3-D is a file from an outside low-polygon kit. The kit's desk is
  198 triangles and has no rounded edge anywhere.
- **What changes.** The floor builds its own furniture in code, piece by piece, in place of the kit's files. The
  first piece of work is the desk and the desk chair. The desk gets a thick top with rounded corners and a moulded
  edge over a rounded body, drawers with round knobs toward its sitter, and a plain panel toward the room, as the
  2-D desk has. The chair becomes a rounded cushion and an oval back pad on a round foot, with two thin curved arms.
  Both keep the thin inked line the furniture has today, now following rounded edges. For that line to run
  unbroken along a rounded edge, the rule that decides where lines are drawn gains one case
  ([§ 3.2](#32-what-rounder-is-as-rules) rule 5). Colours stay each theme's own, by day and at night.
- **What stays.** Where everything stands, how each character sits and sleeps at its desk, the 2-D floor, the
  maps, and every colour a theme owns. The new desk and chair fill exactly the boxes the old ones did.
- **What it costs.** On the fullest floor the page can draw, the desk and chair add about 5,700 triangles to
  117,772 today, against a limit of 150,000, and remove one draw call. All the furniture together is held under
  a stop figure of 37,000 triangles, against 19,862 today. By estimate that figure has room for the couch, the
  armchair, the cushion, the lamps and the monitor after the desk and chair, drawn coarsely, and no room for the
  bookcase, the tables, the coat rack, the plant and the books as well ([§ 6](#6-budgets)).
- **What you are asked.** Two things, with pictures ([§ 11](#11-questions-for-the-operator)): which of two looks
  you prefer for the desk and chair, and how far the rounding should go after them. Pictures of a first prototype
  exist now; the pictures of the real floor come at the end of the first step, before it is merged
  ([§ 10](#10-how-the-operator-sees-it-before-the-merge)).

## 1. The problem, and the evidence

The 3-D floor's furniture and its characters are drawn in two vocabularies. A character is lathes, spheres and tubes
built from the species' own shape data (`server/public/js/floor3d/creature-paint.js`). A desk, a chair, a couch, a
lamp and nine more kinds are files of Kenney's Furniture Kit, loaded and recoloured
(`resources/floor/models/kenney-furniture-kit/map.js:27-42`, `FILES`). The stage-2 plan accepted that cost when the
kit was chosen: *"two visual vocabularies on one floor — Kenney's chunky furniture and the generator's toy
creatures"* (`plan-13033-stage2-3d-floor.md` § 3.2).

**Measured** — triangles and primitives of each kit file, read from each file's own JSON chunk (a ten-line node
program over `FILES`; it prints one line a kind):

| Kind | File | Primitives | Triangles |
|---|---|---|---|
| `desk` | `desk.glb` | 3 | 198 |
| `chair` | `chairDesk.glb` | 3 | 588 |
| `sideTable` (the couch) | `loungeSofa.glb` | 2 | 128 |
| `armchair` | `loungeChair.glb` | 2 | 128 |
| `monitorFrame` | `computerScreen.glb` | 2 | 72 |
| `deskProps` (the desk lamp) | `lampRoundTable.glb` | 2 | 76 |
| `floor-lamp` | `lampRoundFloor.glb` | 2 | 76 |
| `bookcase` | `bookcaseOpen.glb` | 1 | 320 |
| `plant` | `pottedPlant.glb` | 3 | 60 |
| `snack-table`, `snack-table-low` | `table.glb`, `tableCoffee.glb` | 1, 1 | 120, 124 |
| `coat-rack` | `coatRackStanding.glb` | 1 | 190 |
| `book-pile` | `books.glb` | 4 | 62 |
| `cushion` | `pillow.glb` | 1 | 50 |

The gap is in the meshes, not in the light or the paint: a 198-triangle desk has no vertex to round a corner with.
The 2-D desk the same theme draws has rounded corners, a top wider than its body and a panel on its face; the 3-D
desk has none of them.

## 2. What the code does today

**How a piece reaches the screen** (`server/public/js/floor3d/furniture.js`, `stand()`, line 615 on). For each
kind the world places:

1. A kind in `FILES` has its `.glb` fetched once. Each primitive of the file becomes one instanced mesh over every
   placement of the kind, in a toon material whose colour the kind map's `PAINT` gives for the floor's theme
   (lines 629-659, `materialOf()` line 382). The model is stretched to each placement's box by `fitted()`
   (line 181). At a desk, every instance carries its desk's lighting (line 446, `atDesks`).
2. A kind in `PIECE3D` is drawn from the house theme's part list (line 660, `firstParty()` line 550): one merged,
   vertex-coloured geometry for each distinct input, stood without stretching.
3. Every geometry carries its edge marks and every material draws the inked line and rim (`ink.js`).

**The boxes a sitter is fitted to.** Seating never reads a mesh. It reads boxes:

- the desk's slab from the world (`floor/floor-world.js`, a desk's `slab`);
- the chair as four boxes — seat, two arms, back pad — from the `CHAIR` record (`floor-world.js:113-120`), placed by
  `chairAt()` (line 137) and expanded by `chairSolids()` (line 148);
- what stands on the desk, at the depths in `ON_DESK_DEPTH` (`floor3d/furniture-placements.js:50`).

`floor3d/seat-fit.js` seats each body so that no point of it is inside those boxes, widens the chair round the
body, and chooses how it sleeps. A forward sleeper's head may stop up to `REST`, 0.03 units, above the desk's top
(`seat-fit.js:42`). `server/tests/Feature/Floor/seated-body-probe.mjs` holds the `CHAIR` record to the kit's file:
the record's width, height and depth must be the file's box, and every vertex of the file must lie inside the four
boxes (its `chair` leg, lines 132-173). **The probe then writes those four boxes a second time.** Its `seated` leg
does not call `chairSolids()`: it builds each box from the file's box corner plus the record's raw offsets, passed
through `fitted()` (lines 305-311) — arithmetic that is right only while the model's box measures what the record
does. Its `empty` leg reads the file's box (line 271). Its `face` leg reads no chair: what may hide a face is the
desk's box and the monitor's and the lamp's triangles (line 315).

**A chair is stretched a great deal.** **Measured** in the prototype scene with the shipped `seatFit()`: fitted
round a fox a chair is 0.72 units wide, round a pumpkin 0.96 wide and 1.06 tall, while its depth stays 0.39. A
desk's empty chair is about 0.54 wide — computed, not measured ([§ 14](#14-what-was-validated-and-what-was-not)).
One model serves every width because `fitted()` scales it.

## 3. The chosen shape

### 3.1 A built model takes a kit file's place

**The kind map gains a fourth disposition, `BUILT`.** A kind listed there has no file. Its model is a part list in
a new first-party module, `resources/floor/models/house/models.js`, with a **material name** on each part where a
theme's part carries a colour, and a declared box. **The kind map imports that module and exports its models**
(`MODELS`), so the page has them the moment it has the kind map. `furniture.js` turns that part list into the same
thing a loaded file becomes — a box and one marked geometry for each material — and from there the code path is
the kit's:
`fitted()` to the placement's box, the colour from `PAINT` for the floor's theme, the desk's lighting on each
instance, the inked edges, the glow where a material is named in `LOOK.glow.lit`, the footprint under it.

That is the one change upstream of everything else. A built model is a file that happens to be generated, so:

- **Both themes are covered at once.** `PAINT` already maps each material to a palette path for every theme.
- **A dimmed desk dims its desk and chair**, because the kit path gives every instance at a desk its lighting.
- **One model serves every chair width**, so chairs cost the same draw calls on a floor of six different species.
- **Seating is untouched**, because the model is authored inside the boxes the kind has today
  ([§ 3.4](#34-the-chair)).
- **A built model cannot fail to load once the page has the kind map**, and never stands as a waiting box.

**No new way to fail is added.** The kind map's import of the models module is a static, relative import under
`resources/`, the kind a theme module already makes of its neighbours (`resources/floor/themes/studio/theme.js:30-32`),
served by the asset route and followed by the tests' import walk. `furniture.js` keeps its one dynamic import,
`import(KIT_MAP)`, which is all `server/tests/Feature/Support/WalksAPagesImportGraph.php:42` allows it. If the models
module cannot be loaded the kind map's own import fails, and that is the state the page already has and already
tests: the kind map did not load, no kind can be drawn, and each one placed is reported (`NO_KIT`,
`furniture.js:99`; `furniture-first-probe.mjs:171-172`). The first paint already waits for the kind map
(`floor-paint.js:524`). The cost of tying them: a fault in `models.js` costs the floor all its furniture — the
kit's pieces, the built ones **and the house-drawn kinds of `PIECE3D`**, because the map the page falls back to
lists no kind in any member (`NO_KIT`, `furniture.js:99`) — where a module loaded apart would cost only the built
kinds. A person then sees what a kind map that did not load shows today: every desk's set and every standing piece
reported as art that failed (`furniture-first-probe.mjs:172`), so each desk is its placeholder with its character
on it, no standing piece is drawn, and the status strip reads *some art failed to load* (`FLOOR.md` § 9 F14; read,
not run). The walls and the characters still draw, and the 2-D floor does not load the map. It is first-party
code that ships with the map, and the selftest imports the two together on every run.

The geometry is built once for each kind when it is first stood, and kept until the furniture is disposed of, as
a parsed file is. The couch is the exception named in [§ 4](#4-the-pieces-after-slice-1).

### 3.2 What "rounder" is, as rules

Every built piece follows these rules. They are what a reviewer checks a new piece against.

1. **A slab is an extruded rounded rectangle with a bevelled edge.** Desk tops, desk bodies, seat cushions, back
   pads, couch bases, table tops and shelves are the existing `extrude` shape
   (`floor3d/part-geometry.js:49-53`): an outline of straight runs and rounded corners, extruded and bevelled on
   both faces. A corner is four chords with their joints on the quarter circle on the desk and the chair, and never
   fewer than two chords on any piece ([§ 6](#6-budgets) says which). **A corner of two chords is drawn with even
   turns, not with its middle joint on the circle.** Its middle point stands at (0.634 r, 0.634 r) from the
   corner's centre — (3 − √3) / 2 of the radius each way, where the circle's own point is at 0.707 r — and its ends
   where the straight runs would meet the circle, so the outline turns 30° at each of the corner's three joints.
   With the middle joint on the circle the turns are 22.5°, 45° and 22.5°, and 45° is over the edge rule's 40°: the
   corner is inked as a hard upright line, the square look this work removes. **Measured**
   ([Appendix B](#appendix-b--the-edge-line-and-how-to-re-measure-it) part 3, the shipped `part-geometry.js` and
   `ink.js`): on the circle, 4 crease edges upright on the slab's side and 8 across its bevels; with even turns
   none of either, at the same 140 triangles. A corner's three joints share its 90°, so 30° is the least the
   sharpest of them can be: no other placing of two chords leaves the 40° rule more room. What it costs is
   roundness — the middle of the corner is cut a tenth of the radius inside the true curve (0.897 r from the centre)
   — and whether that still reads as round is its slice's pictures. No joint of any slab's outline turns as much as
   the edge rule's angle; [§ 8](#8-tests-and-checks-each-able-to-fail) row 3 holds that. **No new geometry
   primitive is needed**: the outline is the model's own data.
2. **A round thing is a lathe, a cylinder, a tube or a torus.** Feet, posts, lamp shades, arms and knobs. A ball
   larger than a knob is a lathed ball, as the house theme's `round()` builds it
   (`resources/floor/themes/studio/pieces-3d.js:46`), because a `sphere` part in world units is built at the
   coarse bead detail (`part-geometry.js:56`).
3. **Plan corners are a twelfth of a character's height or more.** The desk top's corners are 0.10 units, the
   chair pad's 0.09 in the chair's own units, against a seated character 1.2 units tall. Smaller radii do not read
   as round from the entry view.
4. **An edge bevel on a surface something rests on is at most `REST`.** The desk top's bevel is 0.03 units wide and
   0.03 deep. Inside that rim nothing changes. At the rim itself the wood is up to 0.03 lower than the top's plane,
   so the largest gap under a resting head there grows from the 0.03 it may be today to 0.06. A plan corner
   of 0.10 cuts 0.03 off the box's corner; a sitter is centred a third of the way along its desk
   (`floor/desk-layout.js:469`), 0.6 from the nearer corner.
5. **The inked line stays, and follows the rounding — once the marking of lines gains one case.** A bevel is two
   segments at a seat's detail (`part-geometry.js:37`), so it has a 45° step in its middle, over the edge rule's
   40° (`FLOOR.md` § 12, *Floor 3-D furniture edge*): the crease runs along the middle of every rounded edge, and a
   box-shaped detail keeps its corner lines. **As lines are marked today that crease is not drawn as one line**: it
   tapers to nothing along a long edge and breaks into a dash at each corner facet. No way of authoring the piece
   mends it. Slice 1 therefore changes `ink.js`'s `edgeMarks()` — the marking, not the shader — so that a crease's
   line is drawn in both halves of a flat quad beside it. [§ 3.8](#38-the-edge-line-on-a-rounded-edge) has the
   cause, what was tried, the rule, and what else on the floor it touches. The rim highlight follows the line as
   today.
6. **A model has at most three materials.** Draw calls are one per material per kind, and the kit's files have at
   most four primitives ([§ 6](#6-budgets)).
7. **A model declares its box and stays inside it.** The box is what `fitted()` stretches, so a rounded corner
   that stops short of the box's corner does not shrink the piece.

### 3.3 The desk

In world units, in a box 1.8 across, 0.6 deep and as tall as the desk's top (`DESK_H_U`, 0.5472). Its front,
`+z`, is the drawers' side, which the world turns toward the sitter (`furniture-placements.js:125`).

| Part | Shape | Size and place | Material |
|---|---|---|---|
| top | extruded rounded rectangle | 1.8 × 0.6, 0.08 thick, plan corners 0.10, bevel 0.03, its upper face at the box's top | `top` |
| body | extruded rounded rectangle | 1.64 × 0.48, 0.44 tall from 0.035 up, plan corners 0.07, bevel 0.03; the top overhangs it by 0.08 at each end and 0.06 front and back | `body` |
| plinth | box | 1.5 × 0.36, 0.04 tall, set in under the body | `body` |
| room-side panel | box | 1.3 × 0.28, 0.012 thick, proud of the body's `−z` face | `top` |
| four drawer fronts | box | 0.7 × 0.15 each, 0.012 thick, two a side, proud of the body's `+z` face | `top` |
| four knobs | sphere | radius 0.024, one a drawer | `knob` |

**Measured** (Appendix A): 864 triangles in 3 materials, against 198 triangles in 3 primitives today; no vertex
outside its box; its highest point at the box's top.

The desk is solid to the floor, as the 2-D desk is and as seating already treats it: *"The desk is held as a solid
box under its top, its knee space included"* (`plan-13033-stage2-3d-floor.md` § 16.5).

### 3.4 The chair

Authored to the `CHAIR` record as it stands, so the record's values do not change and neither does anything that
reads them. **The record is the chair's proportions, not its size.** Production reads it only as fractions of
whatever box a chair is placed in: `chairSolids()` scales every figure by the placement's width, height and depth
over the record's (`floor-world.js:148-161`). The table below is written in the record's units (0.335 across,
0.608 tall, 0.314 deep; seat top at 0.2335; back pad from 0.36 up, 0.062 thick; each arm 0.0326 wide, its top at
0.364), and each figure is that fraction of the chair's box:

| Part | Shape | Size and place | Material |
|---|---|---|---|
| foot | cylinder | radius 0.12, 0.03 tall, on the floor | `frame` |
| post | cylinder | radius 0.02, from the foot to under the cushion | `frame` |
| seat cushion | extruded rounded rectangle | the box's whole plan, 0.07 thick, plan corners 0.07, bevel 0.025, its upper face at the seat's top | `cushion` |
| back pad | extruded rounded rectangle, upright | 0.30 across, from 0.36 to the box's top, plan corners 0.09, bevel 0.02, filling the pad's 0.062 depth | `cushion` |
| two arms | tube | radius 0.0135, rising from the cushion's side, running back along the arm's top line into the pad's depth, and up into the pad, which they carry | `frame` |

**Measured** (Appendix A): 872 triangles in 2 materials, against 588 triangles in 3 primitives today; no vertex
outside the four boxes `chairSolids()` gives, at the record's own size and again fitted by `fitted()` to a chair
0.97 wide and 1.05 tall; the cushion's top at the seat's top.

**The build authors it at the size a desk's own chair stands, so the model's box is not the record's.** The
model declares the box of `chairAt()` for a desk's default seat — as deep and as tall as `CHAIR_SCALE` makes the
record (0.386 and 0.747), and four fifths of the 2-D chair's width across (`floor-world.js:547`, about 0.54) —
with every plane at the record's fraction of that box. An empty chair is then drawn unstretched, and a chair
fitted round a body stretches from there, up to about 1.8 times across for the widest body measured. Circles
become ovals on a wide sitter's chair; the kit's chair is stretched the same way today.

**So every comparison of the model with the record is by fractions of the box, never by size.** The record's
`w`, `h` and `d` stop being a measurement a file must match and are only the units its other figures are written
in. Nothing in production changes for that: no shipped code reads them as a size. What changes is the seating
probe, which does today ([§ 2](#2-what-the-code-does-today)): [§ 8](#8-tests-and-checks-each-able-to-fail) rows
4 and 4a.

### 3.5 Colours, by theme, by day and at night

No colour is added to either theme. Each material maps to a palette path that exists today:

| Kind | Material | House theme (`studio`) | `cottage` |
|---|---|---|---|
| desk | `top` | `desk.wood` | `desk.top` |
| desk | `body` | `view.desk_edge` | `desk.paint` |
| desk | `knob` | `window.knob` | `desk.top` |
| chair | `cushion` | `chair.colours.0` | `chair.colours.0` |
| chair | `frame` | `view.desk_edge` | `monitor-frame.arm` |

The chair's two rows are today's (`map.js:70`, `carpet` and `metalMedium`). The desk's change: today the kit's
desk is one wood all over with a darker trim (`map.js:69`); the built desk's body is the darker tone in the house
theme, and the painted cream in `cottage` under a wooden top, which is how that theme's 2-D desk is painted
(`resources/floor/themes/cottage/theme.js:57`).

**Day and night.** Nothing about the desk or the chair changes with the hour. The room keeps its light at night
by the operator's ruling of the same day (*"An office keeps its lights on at night"*, comment 22957); the light's
own night tint dims every surface alike. Neither piece has a material in `LOOK.glow.lit`
(`floor3d/look.js`), so neither glows. The lamps keep theirs when they are rebuilt, because the glow is keyed by
kind and material name and the built lamps keep the name `lamp` ([§ 4](#4-the-pieces-after-slice-1)).

### 3.6 Proportions against the characters

A desk's character is 1.2 units tall (`plan-13033-stage2-3d-floor.md` § 16.1) and sits on a seat 0.287 up
(`SEAT_Y_U`). Against that:

- the desk's top is at 0.547, its slab 0.08 thick — about a seventh of the desk's height;
- the top's corners, 0.10, are a twelfth of the character's height;
- the chair's back pad tops out at 0.75 for a body seated at the usual height, and rises with the seat for a body
  whose chair is raised;
- the arms are thin on purpose: the `CHAIR` record gives an arm a tenth of the chair's width, and a tube is the
  round thing that fits it.

### 3.7 What was rejected, and why

- **Move the kinds to `PIECE3D`, the theme's part lists.** This is what the earlier draft proposed. Read against
  the code it needs five changes where the chosen shape needs one: a first-party piece is drawn without its
  desk's lighting (`furniture.js:582`); its inputs carry no depth, so a desk or a couch cannot be drawn to its box
  (`furniture-placements.js:34-36`); it builds one geometry for each distinct input, so chairs of six widths are
  six geometries and six draw calls; `cottage` exports no `piece3d`, so its desks would be drawn in the house
  theme's shapes **and colours** (`floor3d/floor-paint.js:406`); and its parts merge into one vertex-coloured
  material, so a lamp's shade could not glow.
- **A soft look with no inner lines.** A box whose every edge and corner is rounded with smooth normals, which
  needs a new primitive. It was prototyped beside the chosen look. The desk came to 1,472 triangles against 864,
  and wherever a tight rounded rim met the view's silhouette the inked line broke into dots, because the edge
  shader finds a smooth surface's outline from how fast it turns away from the eye
  (`floor3d/ink.js:141`) and a 3-pixel rim turns too fast. It is offered to the operator as option B
  ([§ 11](#11-questions-for-the-operator)); choosing it is a different first slice.
- **Smooth the kit's meshes as they load.** Smoothing normals changes the shading and not the outline: a 198-triangle
  desk keeps its square corners, and the edge rule would lose the creases it draws.
- **Another outside kit, or hand-modelled files.** A second kit must be `CC0-1.0`, `MIT` or `ISC`
  (`docs/ATTRIBUTION.md`), round, and proportioned to these boxes. None was looked for, and none is assumed to
  exist. Hand-modelled files need a modelling tool nothing in this repository has used. **No file is downloaded by
  this plan, so no licence or attribution row for an outside asset arises.**

### 3.8 The edge line on a rounded edge

**The defect, reproduced.** `edgeMarks()` gives each triangle the marks of the crease edges it owns
(`ink.js:38-85`), and the fragment stage inks a pixel by its distance to those edges alone (`inkDistance()`,
line 141). A triangle that only touches a crease at a corner draws none of its line. A bevel strip is a row of
quads, each cut by a diagonal into the triangle that owns the crease edge and one that touches it at a corner.
The owner is a wedge: as wide as the strip at one end of the quad, nothing at the other, so the line inside the
strip tapers along the quad. Three's extrusion turns the diagonals so that the two strips beside a crease thin
toward opposite ends; where both strips face the eye their wedges make up one line between them. Where one strip
is turned away or seen edge-on — the far edge of a desk's top, the sides of a cushion — the line is a single
wedge: a taper along a long straight quad, one dash on each short corner quad.

**Measured** (Appendix B: the crease term of the shader's formula rasterised in software, seen from 40° up, sampled
along every crease edge in view):

| Piece | Marked as today | With the rule below |
|---|---|---|
| The desk's top, 130 px a unit | 5.5 % of the points along its creases have no line; the thinnest tenth are 0.2 px wide | 0.0 %; the thinnest tenth 1.0 px |
| A cushion round a fox, 400 px a unit | 0.7 % without a line; the thinnest tenth 0.8 px | 0.0 %; the thinnest tenth 1.4 px |

The same was seen in headless Chromium through the shipped shader: the prototype sheet's rows *as first drawn* show
the desk's long edge fading from a full line to none and dashes at each corner and round the chair's foot; the
rows *line continued* show one line ([§ 14](#14-what-was-validated-and-what-was-not) names the sheets).

**It is not peculiar to the new pieces.** Every piece the floor inks today has it wherever a crease borders a
quad — the rim of a round foot, a long thin face — and it goes unnoticed there because the kit's quads are short
and its edges are square.

**What authoring alone can do — tried, and not enough.**

- *Move the crease to the top face's rim* (a bevel 2.5 times as deep as it is wide puts the 40° step there, beside
  one large face). **Measured: worse** — 15.9 % of the desk top's points without a line. The presumed cause, not
  inspected: the top face is cut into long slivers, and a sliver owning a rim edge is a thinner wedge than a
  strip's.
- *One bevel segment in place of two* (a flat chamfer). It makes two creases 0.04 units apart, each with a large
  face on one side. **Measured:** 3.2 % without a line, the thinnest tenth 0.2 px, and it reads as a double line.
  It also needs a model to choose its own bevel detail, which `part-geometry.js` does not offer.
- *Turn the diagonals so the wedges of the two strips complement each other.* They already do: a pass over both
  slabs looking for a crease whose two owners thin toward the same end found none (run beside Appendix B's
  program, not part of it). The breaks are where one strip is out of view, which no choice of diagonal mends.
- *Cut each strip into quads no longer than a few times its width*, so the taper repeats too finely to see. Not
  built: by the unit costs of [§ 6](#6-budgets) it adds an estimated 1,100 triangles a desk — 6,600 on the cap
  floor — and leaves a sawtooth.

The reason is one mechanism: whatever the triangulation, a triangle owns at most the part of a line that falls
inside itself, and its neighbour across the diagonal draws none of it.

**The remedy — one case added to `edgeMarks()`.** Where a triangle owns a crease edge and its flat neighbour
across its next edge (the other half of a flat quad) meets that crease at the shared corner only, the neighbour
carries the line too: in a mark component it has free — one of its own edges that is no crease — 0 at that
corner and, at its other two corners, their distances from the crease's line. The fragment stage's
`mark / fwidth(mark)` is then the pixel distance to that same line in both halves of the quad, with **no change
to the shader's text**, no new attribute, no triangle and no draw call. Two guards keep it to the line it
continues: a neighbour the line would cross is left alone, and so is one that runs back past the crease's end by
more than 30° from square, so no line is drawn along an edge that is not a crease. **Both are needed, measured**
(Appendix B part 4, the pixels the rule adds farther than 3 px from every crease, over 24 views of 29 pieces):
1,146 with both guards; 3,233 without the crossing guard, the kit's coat rack going from none to 1,026 and its
bookcase from 8 to 868; 25,620 without the running-back guard, the kit's couch going from none to 10,488 and its
armchair from none to 9,564. Appendix B carries the rule as a function a builder can start from, and in part 5 a
case for each guard that its own removal changes and the other's does not.

**The rule mends a crease's line, not an outline.** A smooth round part — the chair's arms, a lamp's stem — has no
crease along it: its line is the outline the shader finds from how fast the surface turns from the eye
(`ink.js`, `inkDistance()`'s `facing` term), which marking does not touch. On the close-view sheet the thin arms'
outline still breaks into light and dark specks in the *line continued* rows, as it does in the rows *as first
drawn* ([§ 14](#14-what-was-validated-and-what-was-not)). It is the weakness [§ 3.7](#37-what-was-rejected-and-why)
holds against the soft look, met here on one thin part where the soft look has it on every rim. Nothing in this
plan mends it; question 1 of [§ 11](#11-questions-for-the-operator) tells the operator so.

**What else on the floor it touches.** `ink.js` is used by `floor3d/furniture.js` and by nothing else shipped
(`grep -rln "ink.js" server/public/js --include=*.js` prints `furniture.js` and `look.js`, whose match is a
comment). The characters and the walls are not drawn through it and do not change. Everything the furniture draws
does: the kit's files, the house theme's pieces, the placeholder box. **Measured** over all 23 of them
(Appendix B part 2, each drawn 420 px across, in one view): 147,452 inked pixels as marked today; the rule adds
1,547 (1.0 %), removes none, and all but 8 of the added lie within 3 px of a crease. A plain box does not change at
all: both triangles of each face own a crease at every corner.

**One view understates the strokes that fall away from a crease.** **Measured** over 24 views (Appendix B part 4:
20°, 40° and 60° up, every 45° about) of those 23 pieces and six shapes of the built ones — the desk's top and
body, the chair's cushion, back pad and frame, and a slab at two chords of even turn: the rule adds 92,604 pixels,
removes none, and 1,146 of the added lie farther than 3 px from every crease.

| Piece | Far pixels, 24 views | Most in one view |
|---|---|---|
| the kit's chair | 769 | 80 |
| the built chair's frame (foot, post, arms) | 128 | 25 |
| the house theme's water cooler | 96 | 22 |
| the built chair's back pad | 92 | 10 |
| the built chair's cushion | 32 | 3 |
| the kit's bookcase, monitor, two tables and plant; the house theme's pet bed; the two-chord slab | 8 or fewer each | 4 or fewer |
| the built desk's top and body, and every other piece | 0 | 0 |

The kit's chair is deleted by slice 1. On the built chair's three shapes every far pixel is on the shape's own
outline — at the ends of the arms' tubes, down the post, along a facet of the pad's and the cushion's rim seen edge-on — where
the outline's line is drawn anyway: read by eye on a difference picture of each shape's worst view, made beside
the program and not part of it. The kit chair's and the water cooler's were not looked at for this plan; its
second review read the chair's as strokes fanning across the inside of an arm and the water cooler's as lying on
a side facet seen edge-on, along the outline (the review's reading). The builder re-runs part 4 against the rule
as built into `edgeMarks()` and looks at any piece that exceeds this table before the pictures go to the operator.

**One piece is moved after it is marked.** The couch is marked when its model is made and
lengthened afterwards, by moving its vertices (`furniture.js`'s `lengthened()`). Today's marks are 0s and 1s that do not
depend on a triangle's shape; a continued line's marks are distances, and a triangle stretched after marking
carries stale ones. **Measured** beside Appendix B's program (not part of it), on the kit's couch lengthened by
half and by the whole of its length: 8 of its 128 triangles carry marks that differ from those of marking after
lengthening, and the inked pixels that differ are 16 at most in a view of the 24. So
`lengthened()` marks its geometry after it moves the vertices; [§ 8](#8-tests-and-checks-each-able-to-fail) row 8b
holds it. Marking the built couch costs about 6 ms of processor time warm (**measured** under node on the loaded host,
the median of 40). `furniture.js` therefore keeps each lengthened couch with the other models, so a length is marked
once, the first time a floor stands it, and not again when the furniture is rebuilt. On the built couch the marks come
out the same at every length tried (half a unit shorter to 0.8 longer, no triangle of 628 differing), because every
crease that a stretched triangle touches runs along the couch; the marking is kept so that this need not hold of the
next shape.

**What it costs.** Nothing per frame. Once per geometry, when it is marked: **measured** under node on the loaded
host, marking the 23 pieces took 87 to 117 ms as today and the rule 104 to 147 ms more over three runs, in a
prototype that builds its own edge table where `edgeMarks()` already holds one — so marking about doubles as
prototyped. The house theme's pieces are marked again on each rebuild of the furniture (`mergedParts()`), so the cost
recurs there. The couch was marked again on each rebuild too, as slice 1 left it; since slice 2 it is not. **Measured**
under node on the loaded host — six desks with two couches each, one desk's lighting changed a time, processor time a
rebuild, the median of 60 in each of three runs:

| Tree | Two rows of four places | A row of four and a row of three |
|---|---|---|
| before slice 1 | 1.2 to 1.7 ms | 1.7 ms |
| slice 1 | 3.3 to 3.8 ms | 4.1 to 4.6 ms |
| slice 2 | 0.9 to 1.0 ms | 1.2 to 1.3 ms |

The first stand pays for it once: building and marking the built models of those desks took 164 to 199 ms of
processor time after slice 1 and 254 to 323 ms after slice 2, cold and on the same host. Slice 3 makes three more kinds
there: in a later run, six desks with two couches each took 187 to 231 ms on slice 2's tree and 235 to 295 ms on
slice 3's, fifteen cold runs of each, turn about, so it adds about a quarter.

**How it is checked.** [§ 8](#8-tests-and-checks-each-able-to-fail) row 8a holds the rule in `ink-probe.mjs`
with a planted defect for the continuation and for each of its guards, and row 8b holds every stood mesh to the
marks of its own positions. No automated check reads whether a drawn line is continuous: the existing `ink` row and
probe test that edges are marked, not how they look. That stays the eye's, on the close views
[§ 10](#10-how-the-operator-sees-it-before-the-merge) now requires, with today's furniture drawn under the same
rule beside them.

## 4. The pieces after slice 1

Each follows [§ 3.2](#32-what-rounder-is-as-rules). The detail of each is settled in its own slice against its own
pictures; what is fixed here is the shape of each and the record it must keep.

| Slice | Kinds | The shape | What it must keep |
|---|---|---|---|
| 2 | couch (`sideTable`), `armchair`, `cushion` | a rounded base slab on four square feet; an arm at each end, a cylinder lying front to back; a rounded back slab; **one** bevelled seat slab along its length, its slabs at two chords a corner, of even turn ([§ 3.2](#32-what-rounder-is-as-rules) rule 1) — what its cap in [§ 6](#6-budgets) buys. A cushion for each seat is 140 triangles a seat more, 6,720 on the cap floor's twelve couches, which no allowance holds; the armchair the same family; the loose cushion one bevelled pad | the `COUCH` record (`floor-world.js:87`): seat height, the arms' inner faces, the seat's depth. Interns sit at `COUCH_SEAT_Y` (line 97) |
| 3 | desk lamp (`deskProps`), `floor-lamp`, `monitorFrame` | lamps: a lathed shade on a cylinder stem and a round foot; the monitor: a bevelled rounded shell, at two chords a corner of even turn, on a round stand | the material name `lamp`, so `deskProps/lamp` and `floor-lamp/lamp` still glow; `ON_DESK_DEPTH` (`furniture-placements.js:50`); the monitor's screen face, which `floor3d/monitor-screen.js` lays the screen on; the material `metalDark` for the monitor's back |
| 4 | `bookcase`, `snack-table`, `snack-table-low`, `coat-rack`, `plant`, `book-pile` | bevelled rounded slabs for shelves and table tops, cylinders for legs and the rack's post, a lathed pot, lathed leaves | a snack table's top at the height and depth its dressing gives (`furniture-placements.js:89-96`) |
| 5 | none | the kit's file path is removed from `furniture.js` once `FILES` is empty | — |

**The couch is one geometry for each length a floor stands**, as today (`shapesOf()`, `furniture.js:497`), so its
draw calls do not change. Today one file is lengthened by moving every vertex right of the seat's middle
(`furniture.js:225`, `lengthened()`), which keeps a slab's corners round and cannot repeat a cushion. With one seat
slab either that or a model written as a function of its length serves. **Slice 2 keeps the first**: one model,
lengthened by `lengthened()`, which marks it at the length it stands
([§ 3.8](#38-the-edge-line-on-a-rounded-edge)) and keeps it for the next rebuild.

**As built in slice 2.** The couch and the armchair are one shape (`models.js`'s `lounge()`) at two sizes. An arm is the
table's cylinder drawn oval, taller than it is wide: the `COUCH` record gives an arm a tenth of the couch's width, and a
round one that thin would stand clear of the base. The couch is authored at the size the floor stands it, its figures
the record's by fractions of its box as the chair's are ([§ 3.4](#34-the-chair)), so no value of `COUCH` changes. The
cushion leans back 15° inside the box the kit's stood in.

**As built.** The two lamps are one shape (`models.js`'s `lamp()`) at two sizes: a shade with a closed
top, a tapered wall and an underside closed by a shallow cone that rises from the lower rim to the stem. The shade is three
lathes of one step each, not one of three: a lathe shades its whole profile round, which leaves no crease for the line of
[§ 3.2](#32-what-rounder-is-as-rules) rule 5, and apart they carry one at each rim for the same triangles. The underside is
what a camera near floor level sees of a shade: a face is drawn from its front alone, so an open one is seen through there.
The desk lamp's box keeps the kit's depth for its width, so `ON_DESK_DEPTH` does not change, and the round shade stands clear of the box's front and
back; the standing lamp's box is as deep as it is wide. The monitor is a shell leaning back 20° on a post and an oval foot,
and the material `metal` is a flat plate set into its front, 12 triangles over the estimate. The plate's front is the screen's
face, `monitor-screen.js`'s `MONITOR`. Its square corners stand inside the shell's round ones, so the screen is 0.91 by 0.20
units where the kit's was 0.93 by 0.23.

**Slice 5 carries one decision that is the operator's and is not asked now.** With no `.glb` left, the asset gate's
admission of `.glb` (`FLOOR.md` § 10.1) protects nothing. Removing a format the gate accepts changes what the
system accepts; it is asked when slice 4 merges, if it does.

## 5. The population

- **Kinds:** `FILES` in the kind map, fourteen entries today. Print it rather than trust that figure:
  `node tools/floor-models/selftest.mjs` ends with `MEASURED FILES … · PIECE3D … · MISSING … · DRESSED …`.
  **Run 2026-12-30:** `FILES 14 · PIECE3D 9 · MISSING 0 · DRESSED 2`, all legs passing.
- **Themes:** every theme of the registry (`resources/floor/themes/index.js`). The selftest's `paint` leg already
  holds `PAINT` to a colour of every theme for every material.
- **Bodies:** every species, seated. `seated-body-probe.mjs` seats each through the shipped modules.
- **Files that name the desk's or the chair's `.glb`** — the ones slice 1 must touch. Derive with
  `grep -rln "chairDesk\|desk\.glb\|FILES\.chair\|FILES\.desk\b" --exclude-dir=vendor --exclude-dir=.git .`
  **Run 2026-12-30:** `map.js`, `floor/floor-world.js` (a comment), `seated-body-probe.mjs`,
  `furniture-first-probe.mjs`, `tools/design/floor3d.browser.mjs`, `docs/ATTRIBUTION.md`, and
  `bin/asset-provenance.selftest.py`, whose match is its own fixture path and needs no change.
- **Shipped code that reads the kind map:** `grep -rln kenney-furniture-kit server/public/js` prints
  `floor3d/furniture.js` alone. `floor3d/floor-paint.js` calls its `loadKitMap()` and hands the map on whole,
  reading no member. Nothing the 2-D floor runs reads it.
- **Every reader of the kind map** — what the later slices must touch as kinds leave `FILES`. Derive with
  `grep -rlE "kenney-furniture-kit|KIT_MAP|loadKitMap|furnitureKit|standFurniture" --exclude-dir=vendor --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=docs .`
  and, in each file it prints, `grep -nE "FILES|PIECE3D|DRESSED|PAINT|\.glb"`. The last two names are the test
  helper's (`stood-furniture.mjs`): a probe that takes the map through `furnitureKit()` or stands it through
  `standFurniture()` names neither the kit's directory nor the loader. **Run 2026-12-30**: the files of this
  table; what each reads, and the slice that changes what it reads:

  | Reader | What it reads of the map | Goes red, or needs an edit, in |
  |---|---|---|
  | `server/public/js/floor3d/furniture.js` | every member | slice 1 (the mechanism); slice 5 |
  | `server/public/js/floor3d/floor-paint.js` | nothing; passes it on | — |
  | `tools/floor-models/selftest.mjs` | every member: the `totality`, `files`, `dressing` and `paint` legs | every slice; its `dressing` leg requires each `DRESSED` kind in `FILES` (line 195), so **slice 4** widens it to `FILES` or `BUILT` |
  | `tools/design/floor3d.browser.mjs` | `FILES` for `k` (line 268), the `budget` row's plant on the desk's line (1577), each *requested once* count and *CONTROL: no kit file* (735, 776, 1258), the `.glb` transfer | slice 1 (`k`, the plant, the counts); **the slice that empties `FILES`** reds each CONTROL |
  | `seated-body-probe.mjs` | `FILES.chair`; `FILES.monitorFrame` and `FILES.deskProps` for `ON_DESK_DEPTH`, the `seated` leg's boxes and the `face` leg's triangles | slice 1 (the chair); **slice 3** (the rest) |
  | `floor-world-probe.mjs` | `FILES.sideTable` (the `seating` leg, line 265); `FILES.monitorFrame` (the `screens` leg, 1128); every `FILES` box for the `standing` leg, which measures a standing piece only if it is in `FILES` or `PIECE3D` (1302-1310) | slice 2 (the couch, and the `standing` leg for the armchair and cushion); slice 3 (`screens`, and `standing` for the floor lamp); **slice 4** (`standing` for its six kinds) |
  | `look-probe.mjs` | its `pool` leg requires `FILES['floor-lamp']` to be `lampRoundFloor.glb` (line 407) | **slice 3** |
  | `glow-probe.mjs` | `PAINT[kind][material]` for each lit material, `PIECE3D` (lines 157-160) | slice 3, only if a lamp's material were renamed; it is not |
  | `furniture-first-probe.mjs` | `FILES` for which placements wait on a file (line 103); `FILES['floor-lamp']` and `FILES.chair` as the files it fails (163-165) | slice 1 (the chair's failing file moves to the monitor's); **slice 3** (the lamp's and the monitor's move on to a kind still in `FILES`); slice 5 |
  | `snack-dressing-probe.mjs` | `DRESSED` | slice 4 (the table it measures is built) |
  | `painted-parts-probe.mjs` | `DRESSED` and `PIECE3D`, through `furnitureKit()`: the colours the house theme's part lists give the vertex-coloured meshes (lines 80-82) | — while a built model takes its colour from `PAINT` on a material, as planned; a built mesh coloured on its vertices would red its `furniture` leg |
  | `failed-furniture-probe.mjs` | `DRESSED`, through `furnitureKit()`, to place the placeholder desks (line 58) | — |
  | `ink-probe.mjs`, `desk-light-probe.mjs` | no member by name; each stands the whole map through `standFurniture()` | slice 1 ([§ 8](#8-tests-and-checks-each-able-to-fail) rows 6, 8, 8a and 8b) |
  | `three-d-ride-probe.mjs`, `context-restore-probe.mjs` | nothing of the map: each takes only the house theme from `furnitureKit()` | — |
  | `stood-furniture.mjs` | imports the map whole and serves the files asked for | — |
  | `server/tests/Feature/Support/WalksAPagesImportGraph.php` | holds `furniture.js` to its one dynamic import | — ([§ 3.1](#31-a-built-model-takes-a-kit-files-place)) |

  Test files are under `server/tests/Feature/Floor/` unless a path is given. Each of these reds loudly; none is a
  silent pass.
- **The cap floor's furniture** — how many of each kind the budget's floor stands, which the caps of
  [§ 6](#6-budgets) are derived from. Six desks (the fixture's `desks` layer), so six each of desk, chair, monitor
  and desk lamp; two couches a desk (`STOOL_ROWS`, `floor/desk-layout.js:255`), twelve; and the standing kinds by
  the tiles of the fixture's furniture layer after `capFloor()`'s additions (`floor3d.browser.mjs:401-428`):
  `armchair` 2, `floor-lamp` 2, `bookcase` 2, `plant` 2, and one each of `cushion`, `book-pile`, `snack-table`,
  `snack-table-low` and `coat-rack`. **Counted on the drawn floor on 2026-12-30**: the `budget` row, run once on a
  scratch copy of the tree whose page reports the footprints the furniture drew by kind, printed these same
  counts — 6 each of `desk`, `chair`, `monitorFrame` and `deskProps`, 12 of `sideTable`, and the standing kinds as
  listed. The shipped row does not print them: slice 1 adds each kind's placements to the `budget` row's printed
  facts, so the population the caps rest on is read again on every run.

## 6. Budgets

The 3-D floor holds itself to `plan-13033-stage2-3d-floor.md` § 6, on the cap floor: six desks each with eight
interns and every standing kind placed once. The check is `tools/design/floor3d.browser.mjs --row budget`.

**Measured today** — `flock <the host's lock> node tools/design/floor3d.browser.mjs --row budget`, at `470a9ed6`,
passing:

| Figure | Today | Budget |
|---|---|---|
| Draw calls, total | 160 | 260 |
| — characters | 102 | S + 2I = 102 |
| — furniture | 40 | 22 k + 2 = 90, with k = 4 |
| — walls, fixed, transient | 2, 16, 0 | 2, 22, 20 |
| Triangles, total | 117,772 | 150,000 |
| — characters | 83,634 | |
| — furniture | 19,862 | |
| — walls, fixed | 13,824, 452 | |
| Texture memory | 60.0 MB | 128 MB |
| `.glb` transfer | 0.153 MB in 14 files | 2 MB |

The stage-2 plan's § 14.9 records the furniture term at 39 calls and 14,830 triangles on 2026-12-07; it has grown
since, so that sentence is a record of that day and not of today.

**Expected after slice 1** — today's figures with the prototype's measured pieces in place of the two files, six
desks:

| Figure | After slice 1 | How derived |
|---|---|---|
| Furniture draw calls | 39 | the desk 3 as today; the chair 2 for 3 |
| Triangles, total | about 123,470 | + 6 × (864 − 198) + 6 × (872 − 588) = + 5,700 |
| — furniture | about 25,560 | the same 5,700 on 19,862 |
| `.glb` transfer | about 0.101 MB in 12 files | less 15,048 and 39,016 bytes |
| Texture memory | unchanged | no texture is added |

The figures after slice 1 are in *The cost control* below.

**Frame time.** The existing checks hold no frame-time figure. § 6 says main-thread work per render is *"printed,
not asserted"*, and the `budget` row's output above prints none; frame rate is *"a device reading"*, never read by
CI. What this change adds to a frame is triangles and nothing else: no draw call, no texture, no material, no
shader change. What it adds once, when a kind is first stood, is building and marking its geometry: **measured**
under node on the loaded host, 23 to 50 ms a model on the first call and 8 to 11 ms once warm, against a fetch and
a parse of a file today. The marking of every inked geometry also takes longer, once a geometry
([§ 3.8](#38-the-edge-line-on-a-rounded-edge)). The `first` row prints the first drawn scene in milliseconds; slice 1
records it before and after.

### The cost control: one stop figure, an allowance a slice, a cap a kind

**The stop figure: the furniture's triangles on the cap floor stay at or under 37,000.** It is the `furniture` term
the `budget` row already measures, 19,862 today. Everything that is not furniture measures 97,910 today
(117,772 − 19,862), and 97,910 + 37,000 = 134,910: the stop keeps 15,000 of the 150,000 for what this work does
not control — the characters, the walls, and furniture other cards add. That reserve is the one this plan's first
draft held as *135,000 in total*; it is written on the furniture's own term so that a change to the characters
cannot trip it and a change to the furniture cannot hide behind them. **It is a reserve chosen, not measured**: no
frame-rate reading stands behind it, or behind 150,000. What argues for keeping one: the furniture term alone grew
by 5,032, from 14,830 on 2026-12-07 to 19,862, through other cards.

**The room is 37,000 − 19,862 = 17,138 triangles**, shared out as an allowance for each slice. A kind's cap is
what its slice's allowance holds once multiplied by how many of the kind the cap floor stands
([§ 5](#5-the-population)), so a piece stood twelve times has a tighter cap than one stood once:

| Slice | Kind | Stood | Kit's triangles | Cap | Added at the cap | Expected |
|---|---|---|---|---|---|---|
| 1 | desk | 6 | 198 | 900 | 6 × 702 = 4,212 | 864, measured |
| 1 | chair | 6 | 588 | 900 | 6 × 312 = 1,872 | 872, measured |
| | **slice 1** | | | | **6,084, allowance 6,100** | **+ 5,700, measured** |
| 2 | couch | 12 | 128 | 640 | 12 × 512 = 6,144 | 628, measured |
| 2 | armchair | 2 | 128 | 640 | 2 × 512 = 1,024 | 628, measured |
| 2 | cushion | 1 | 50 | 240 | 1 × 190 = 190 | 236, measured |
| | **slice 2** | | | | **7,358, allowance 7,400** | **+ 7,186, measured** |
| 3 | monitor | 6 | 72 | 320 | 6 × 248 = 1,488 | 312, measured |
| 3 | desk lamp | 6 | 76 | 320 | 6 × 244 = 1,464 | 304, measured |
| 3 | floor lamp | 2 | 76 | 320 | 2 × 244 = 488 | 304, measured |
| | **slice 3** | | | | **3,440, allowance 3,450** | **+ 3,264, measured** |
| | **slices 1 to 3** | | | | **16,882, allowances 16,950, room 17,138** | **+ 16,150, measured** |
| 4 | bookcase, plant, two tables, coat rack, book pile | 8 in all | 1,256 in all | none | **no allowance is left: 188** | + 3,220, estimate |

Read down the last two columns:

| After | Furniture at the caps | Furniture expected | Under the stop figure | Floor total expected |
|---|---|---|---|---|
| slice 1 | 25,946 | 25,562 | 11,438 | 123,472 |
| slice 2 | 33,304 | 32,748 | 4,252 | 130,658 |
| slice 3 | 36,744 | 36,012 | 988, or 256 at the caps | 133,922 |
| slice 4 | — | 39,232 | **over by 2,232** | 137,142 |

**Read on the drawn cap floor after slice 2** (`--row budget`, passing): the furniture 32,748 triangles in 39 draw calls,
the floor 130,658 in 159, the `.glb` transfer 0.078 MB in 9 files, and the placements those of [§ 5](#5-the-population).
**After slice 3** (the same row, passing): the furniture 36,012 triangles in 39 draw calls, the floor 133,922 in 159, the
`.glb` transfer 0.059 MB in 6 files, and the same placements.
**The themes' own pieces differ, so each theme has its own furniture figure.** On 2027-01-02 the row reads the same floor
at 36,164 triangles in the studio theme and 36,932 in the cottage theme, 68 under the stop figure: the cottage theme is
the one that decides what may still be added.

**The full scope does not fit under the stop figure.** Slices 1 to 3 do, with 988 triangles to
spare — 3 % of the figure — and only with the couch drawn coarsely. Slice 4 on top of them is expected to pass it
by about 2,200. This is what question 2 of [§ 11](#11-questions-for-the-operator) now puts to the operator.

**If question 2 is answered A, the control is restated, not dropped.** The stop figure becomes **40,200**: today's
19,862, the allowances of slices 1 to 3 (16,950) and an allowance of 3,350 for slice 4, with 38 over. The reserve
for what this work does not control falls from 15,000 to 11,890 (150,000 − 97,910 − 40,200). Slice 4's kinds get
caps derived as the others are, every *expected* figure an estimate:

| Slice | Kind | Stood | Kit's triangles | Cap | Added at the cap | Expected |
|---|---|---|---|---|---|---|
| 4 | bookcase | 2 | 320 | 860 | 2 × 540 = 1,080 | 840 |
| 4 | plant | 2 | 60 | 440 | 2 × 380 = 760 | 432 |
| 4 | snack table | 1 | 120 | 560 | 1 × 440 = 440 | 556 |
| 4 | low snack table | 1 | 124 | 560 | 1 × 436 = 436 | 556 |
| 4 | coat rack | 1 | 190 | 410 | 1 × 220 = 220 | 400 |
| 4 | book pile | 1 | 62 | 430 | 1 × 368 = 368 | 420 |
| | **slice 4** | | | | **3,304, allowance 3,350** | **+ 3,220** |

After slice 4 the furniture is then 40,048 at the caps, 152 under 40,200, and 39,232 as expected, 968 under; the
floor's total is expected at 137,142. The `budget` row's comparison stays at 37,000 through slices 1 to 3 under
either answer and is raised to 40,200 in slice 4's pull request, with the operator's answer on the card as its
reason. Under B or C these caps and that figure are not adopted and slice 4 is not built.

**What a cap buys** — triangles of each shape at the furniture's detail (`DETAIL.seat`). The slab at four corner
segments, the cylinder, the box, the knob and the tube are read off Appendix A's two pieces (the desk is two
slabs, six boxes and four knobs; the chair two cylinders, two slabs and two tubes); the others were built the same
way and agree with the facet counts in `part-geometry.js:37`:

| Shape | Triangles |
|---|---|
| a bevelled rounded slab, at 4 / 3 / 2 chords a corner | 236 / 188 / 140 — at 2 the same with the joints on the circle or of even turn (Appendix B part 3) |
| a cylinder | 80 |
| a lathe, for each step of its profile | 48 |
| a tube of five points | 120 |
| a small sphere (a knob) | 80 |
| a box | 12 |

So a couch at 640 is a base, a back and a seat slab at two chords a corner (420), two arm cylinders (160) and
four box feet (48): 628. A lamp at 320 is a shade lathed in three steps, its top, its wall and its underside (144), a stem and a foot (160): 304. A
monitor at 320 is a shell slab at two chords (140), a stand and a foot (160), and a screen plate (12): 312. Slice 4's estimate is a
bookcase of six slabs at two chords (840), a plant of a pot and three leaves (432), a table of a top at four
chords and four legs (556), a coat rack (400) and a book pile of three slabs at two chords (420).

**Every two-chord corner is of even turn** ([§ 3.2](#32-what-rounder-is-as-rules) rule 1). With its middle joint
on the circle a two-chord corner is inked as a hard upright line — **measured**, 4 upright crease edges a slab
where the even-turn corner has none — so that shape is not offered at any cap. The even-turn corner costs the same
140 triangles, so no cap, allowance or total above moves for it. A rounder corner does not fit: three chords on
the couch's and the armchair's slabs are 48 triangles a slab more, 144 a piece and 2,016 over the fourteen stood,
which takes the furniture after slice 3 from 36,012 to 38,028, over the stop figure by 1,028.

**Which of these are estimates.** Measured: today's terms, the kit's triangles, the desk, the chair, the couch, the
armchair, the cushion, the monitor, the two lamps, the unit costs. Estimates: every *expected* figure of slice 4, whose
pieces have not been modelled, and slice 4's caps and the stop figure of 40,200, which rest on those. The populations the caps rest on are measured, on a drawn floor
([§ 5](#5-the-population)).

**How it is checked.**

1. `tools/floor-models/selftest.mjs` builds each `BUILT` model with the shipped geometry code and asserts, exactly
   and without a browser, **its triangles at or under its kind's cap** in the table above and **at most three
   materials**. A `BUILT` kind with no cap in the selftest's table is a defect.
2. `floor3d.browser.mjs --row budget` gains one comparison beside its others: **the `furniture` term's triangles
   against 37,000**, read in every theme of the registry and reported as a failure of the row under the theme's name. It also prints how many placements of each kind it drew,
   the population the caps rest on. The planted defect that turns the new comparison red: the round corners
   of the built slabs (`CHORDS` in `models.js`: the desk's, the chair's and the loose cushion's) raised from 4 to 12.
   Each such slab goes from 236 to 620 triangles, and the furniture term to 45,612 (read in the row's `--selftest` after
   slice 3) — over 37,000, and over the 40,200 of answer A — while the floor's total, 143,522, stays under 150,000: so
   the plant reds this comparison and no older one, whichever figure the row holds. A second plant, more balls on the
   cottage theme's tea tables alone, turns the comparison red in that theme only.
3. The row asserts its other terms and totals as today, with `k` read as the most primitives a kit file carries or
   materials a built model carries, whichever is more.

**The stop rule.** A slice that cannot draw a piece within its cap, or that turns the stop figure red, stops and
reports before anything more is built. The answer is then a coarser piece — fewer chords a corner, down to two of
even turn and never two on the circle; a `box` where a detail is small — or the operator's choice in question 2. It is never a cap, an allowance, the stop figure or the
budget raised by the builder: raising 150,000 is an amendment to § 6 of the stage-2 plan that needs a frame-rate
reading on a real laptop, which no slice here takes.

## 7. The slices

One pull request each. Each ends at the picture gate of [§ 10](#10-how-the-operator-sees-it-before-the-merge).

### Slice 1 — the mechanism, the desk and the chair

| File | What changes |
|---|---|
| `resources/floor/models/house/models.js` (new) | the desk's and the chair's part lists and boxes, as data: pure, no Three, no colour |
| `resources/floor/models/kenney-furniture-kit/map.js` | `BUILT` added, holding `desk` and `chair`; both leave `FILES`; the models module imported and exported as `MODELS`; `PAINT`'s two rows re-keyed to the models' materials ([§ 3.5](#35-colours-by-theme-by-day-and-at-night)) |
| `resources/floor/models/kenney-furniture-kit/desk.glb`, `chairDesk.glb` | deleted: the selftest allows no file beside the map that no kind names (`tools/floor-models/selftest.mjs:178`) |
| `server/public/js/floor3d/furniture.js` | a `BUILT` kind's model made from its part list in the kind map's `MODELS` and stood by the code that stands a file's; the empty kind map (`NO_KIT`) gains `BUILT` and `MODELS`; `lengthened()` marks the couch after it moves its vertices ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)). No import is added |
| `server/public/js/floor3d/ink.js` | `edgeMarks()` continues a crease's line across the diagonal of a flat quad ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)). The shader's text does not change |
| `server/public/js/floor/floor-world.js` | the `CHAIR` record's comment: it is the built chair's proportions, its `w`, `h` and `d` the units its other figures are written in and no longer a file's measured box. **No value changes** |
| `tools/floor-models/sheet3d.browser.mjs` | built ahead of the slice: the furniture sheet ([§ 10](#10-how-the-operator-sees-it-before-the-merge)). It draws the new rows once the models directory differs from the base commit's |
| tests, probes and the browser tool | [§ 8](#8-tests-and-checks-each-able-to-fail) |
| documents | [§ 9](#9-the-documents-each-slice-makes-wrong) |

**What stays.** `floor3d/part-geometry.js` (no new shape), `ink.js`'s shader and its figures, `desk-light.js`,
`seat-fit.js`, `furniture-placements.js`, `furniture.js`'s `lit()` and its one dynamic import, every theme module,
the theme registry, the other twelve files.

**The 2-D floor is unaffected**, by three facts a reviewer can re-check: no shipped module but
`floor3d/furniture.js` reads the kind map ([§ 5](#5-the-population)); no exported value of `floor/floor-world.js`
changes; and no theme module is edited, so no 2-D picture and no palette changes.

**The floor maps are unaffected.** A map names kinds from the theme registry's `KINDS`; none is added, removed or
renamed, and no tile changes. **What the kind map may contain does change** — it gains the list `BUILT` — but the
kind map is the renderer's table of how each kind is drawn, not something an author or an installer writes, and it
admits no new kind. **What the system accepts does not change**: the new module is a first-party `.js` under
`resources/`, a type the asset gate and the asset route already accept, with its manifest row.

### Slices 2, 3 and 4

Each adds its kinds' part lists to `models.js`, moves them from `FILES` to `BUILT`, re-keys their `PAINT` rows,
deletes their files and manifest rows, and updates the record its kinds are held to
([§ 4](#4-the-pieces-after-slice-1)). Beyond that:

- **Slice 2** stands the couch's model at each length ([§ 4](#4-the-pieces-after-slice-1)), and moves
  `floor-world-probe.mjs`'s measure of the couch (its `seating` leg) and its `standing` leg's boxes for the
  armchair and the cushion from the files to the models.
- **Slice 3** moves from the files to the models: `seated-body-probe.mjs`'s measure of `ON_DESK_DEPTH`, its
  `seated` leg's monitor and lamp boxes and its `face` leg's monitor and lamp triangles; `floor-world-probe.mjs`'s
  `screens` leg and its `standing` leg's box for the floor lamp; `look-probe.mjs`'s `pool` leg, which names the
  floor lamp's file; and the files `furniture-first-probe.mjs` fails, to kinds still in `FILES`.
- **Slice 4** keeps `DRESSED`'s two kinds dressed — a built table is fitted to its dressing's top and depth
  exactly as the kit's is — and for that widens the selftest's `dressing` leg from *in `FILES`* to *in `FILES` or
  `BUILT`*; it moves `floor-world-probe.mjs`'s `standing` leg's boxes for its six kinds to the models; and, if it
  empties `FILES`, it answers each *CONTROL: no kit file was requested* of `floor3d.browser.mjs`.

The whole list, and the command that derives it, is in [§ 5](#5-the-population).

The 2-D floor and the maps are unaffected in each, for the reasons given for slice 1.

### Slice 5 — the file path retired

Only if slice 4 emptied `FILES`. It removes from `furniture.js` what nothing can then reach: the loader, the
requests, the boxes that stand for a waiting file, and the report of a failed file. The kind map moves out of the
kit's directory. The `.glb` question of [§ 4](#4-the-pieces-after-slice-1) is asked before it is built.

## 8. Tests and checks, each able to fail

Each row names the planted defect that turns it red. The builder sees each red once, then removes the plant.

**Every row is in place since slice 1**, rows 4a, 6 and 8b from a step before it. Three things to know when a later
slice meets them:

- Row 6 counts a kit file's primitives, a built model's materials and a placeholder's boxes.
- Row 8b's other plants are a first-party piece's parts marked one by one before they are merged, and a couch whose
  lengthening moves one corner of a triangle and not the others. From slice 2 on that last one, with the file's marks
  kept, is the plant for the couch: the built couch's marks do not change with its length
  ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)).
- The `marks` leg's helper `lines()` reads an edge as a line where its marks are 0 at both of its ends: a continued line
  stands in the marks of an edge that is no crease, 0 at one corner alone.

| # | Check | What it holds | The plant that reds it |
|---|---|---|---|
| 1 | `tools/floor-models/selftest.mjs`, `totality` leg | every kind is in exactly one of `FILES`, `BUILT`, `PIECE3D`, `MISSING` | `desk` left in `FILES` as well as `BUILT`; `chair` in neither |
| 2 | the same, `files` leg (unchanged) | no `.glb` beside the map that no kind names | `desk.glb` put back |
| 3 | the same, new `built` leg | every `BUILT` kind has a model; no vertex outside the declared box; the triangle and material caps of [§ 6](#6-budgets); no joint of an `extrude` part's outline turns as much as the edge rule's angle (`LOOK.edge.crease`, 40°), so no rounded corner is inked as an upright line ([§ 3.2](#32-what-rounder-is-as-rules) rule 1) | `chair` listed with no model; a knob moved 0.05 past the box; the corner segments raised from 4 to 16; a corner of the desk's top drawn as two chords with its middle joint on the circle (45°) |
| 3a | the same, `closed` leg | every built model is a closed surface: each edge of its triangles is met from both sides, but where a part's open end stands within the box of a closed part, as a chair arm's two ends do in its pads. It reads the boxes, not the pads' rounded corners | the lamps' underside left out; the underside wound to face up; a chair arm's upper end moved 0.065 forward, out of the back pad |
| 3b | the same, `openViews` leg | every theme's `piece3d` and `dressing3d` pieces, the restroom door in the back wall and in each side wall among them, at their shipped tiles' sizes: no sampled point of an open part shows its back along a sampled view, unless a face drawn toward the eye stands before it. The views run from near above to the lowest tilt and a little up; an opening narrower than the sampling passes, and so does a tube open at both ends with an inner wall, since the leg looks only for faces seen from behind. A theme's piece may be open where nothing sees it, as a cup's foot is on its cloth, which the `closed` leg would refuse | the studio carafe with no inner face |
| 4 | `seated-body-probe.mjs`, `chair` leg (`ASeatedCharacterIsClearOfItsFurnitureTest`), rewritten by fractions | the `CHAIR` record is the built chair's proportions: with the model stood by `fitted()` at a desk's own chair and again at a chair 1.8 times as wide and raised, every vertex is inside the four boxes `chairSolids()` gives for that placement, and the cushion's top is at that placement's seat top. The comparison of the record's `w`, `h` and `d` with a box's size is removed: the model's box is not the record's ([§ 3.4](#34-the-chair)) | the arms' radius doubled; the cushion lowered 0.02 |
| 4a | the same, `seated` and `empty` legs, edited | each takes its chair's boxes from `chairSolids()` of the placement — the `seated` leg the four boxes, the `empty` leg their bound — and no longer from a file's box corner and the record's raw offsets. Left as it is, the `seated` leg would hold bodies clear of a chair narrower and lower than the one drawn, and pass. The `face` leg needs no edit in slice 1: it reads no chair (line 315) | a body seated 0.02 into the right arm of a chair fitted wide: `seat-fit.js`'s widening of the chair cut, in the probe's mutated copy of the tree, until a wide body's side stands 0.02 inside its arm |
| 5 | the same, new `desk` leg | the built desk's highest point is the slab's top, and its top's bevel is at most `REST` | the top lowered 0.02; the bevel raised to 0.05 |
| 6 | `desk-light-probe.mjs`, `furniture` leg, strengthened (`TheThreeDFloorDimsADegradedDeskTest`) | at every desk, the lit instances `furniture.lit()` reports for it number the sum, over the placements stood there — desk, chair, monitor, lamp, couches — of the materials of each one's model: a file's primitives or a built model's materials. `lit()` reports one entry a mesh and an instance and names no kind, and it is left so: counting needs no change to shipped code, where naming the kind needs one through every caller of `instanced()`. A leg that asked only that each desk has a lit instance would be satisfied by the monitor alone | the built model stood without its placements' lighting, so each desk is short by its desk's and its chair's materials |
| 7 | `furniture-first-probe.mjs` (`TheThreeDFloorIsFurnishedFromItsFirstFrameTest`) | a built kind is drawn on the first stand, with no request; a file that fails is still reported — its failing file moved from the chair's to the monitor's | the built kinds stood only after the first file answers |
| 8 | `ink-probe.mjs`, `furniture` leg (unchanged) | every stood mesh is marked and inked | a built geometry left unmarked |
| 8a | `ink-probe.mjs`, new `continued` leg (`TheThreeDFloorsFurnitureIsInkedTest`) | on a strip of two flat quads beside a crease, the triangle that meets the crease at a corner carries its line — 0 at that corner, the strip's width at the other two — and a cube's marks are what they are today. **Each guard has a case of its own**, a fan of three flat triangles round the end of a crease, given with its marks in Appendix B part 5: where the neighbour's far corner lies across the crease's line (*a neighbour the line would cross*), the neighbour's marks are today's; where the neighbour runs back along the line, it carries no line from that crease — its marks are those part 5 prints with both guards, which hold the line of the fan's other crease alone | the continuation dropped from `edgeMarks()`; the guard against a neighbour the line would cross dropped, which changes the first fan's marks and not the second's; the guard against a neighbour running back along the line dropped, which changes the second's and not the first's (each seen on the candidate function, part 5) |
| 8b | `ink-probe.mjs`, `furniture` leg, strengthened (the same class) | every stood mesh carries the marks `edgeMarks()` gives its own positions and normals as it stands, to 1e-5 — so a couch lengthened after it loaded is marked at its length ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)) | `lengthened()` left carrying the marks of the file's length, once row 8a's continued line is in; today's two are above |
| 9 | `tools/floor-models/selftest.mjs`, `paint` leg, widened to `BUILT` kinds | `PAINT` names exactly the materials each file or model carries, each mapped to a colour of every theme's `PALETTE` | a part given a material `PAINT` lacks; `body`'s path misspelt for `cottage` |
| 10 | `bin/asset-provenance.py` | `models.js` has its manifest row and hash; the two deleted files have none | the row left out |
| 11 | `TheArtRouteServesOnlyWhatTheGatesJudgedTest` | the asset route serves `models.js` | — the existing rule: an unlisted file is refused |
| 12 | `floor3d.browser.mjs --row budget` | [§ 6](#6-budgets), term by term, and the stop figure: the furniture term's triangles at or under 37,000, in every theme of the registry | the row's own plants, and for the stop figure the built slabs' corners at 12 chords and more balls on the cottage theme's tea tables ([§ 6](#6-budgets)). Its plant *a 3 MB file added to the kind map* is anchored on the desk's `FILES` line (line 1577) and goes stale: it is re-anchored on another kind's line and seen red |

**Browser rows, run one at a time.** Every row below starts a browser, so each runs alone under the host's lock,
one command a lock hold, never two at once and never in a loop inside the lock:

- `--row budget`, then `--row budget --selftest` once, for the re-anchored plant and the stop figure's;
- `--row strap --out <dir>`: a desk stuck on its account, for its picture ([§ 10](#10-how-the-operator-sees-it-before-the-merge));
- `--row look --out <dir>`: the ground shade's furniture population, and the pictures;
- `--row lighting`: a dimmed desk dims its built desk and chair;
- `--row ink`: every furniture mesh marked and inked at a pixel ratio of 2;
- `--row furnished`: no body stands on bare floor while files answer late;
- `--row face`: the first desk's face still shows its ink, seen close from the front and above;
- `--row still --row no-webgl --selftest`: CI's own smoke, whose *requested once each* now counts two files fewer;
- `--row first`, before and after, for the printed first-scene time.

The PHP classes of rows 4, 4a, 6, 7, 8, 8a and 8b are whole floor test classes and run under the same lock, one at a time.
The full PHP suite and the full browser suite are CI's.

**Slices 2 to 4** repeat rows 1, 3, 8, 8b, 9, 10 and 12 for their kinds — row 3's plant for the outline's turn
becoming, from slice 2 on, a two-chord corner's middle point put back on the circle — and add: slice 2,
`floor-world-probe.mjs`'s `seating` leg held to the couch's model (plant: an arm 0.02 into the seat); slice 3, `glow-probe.mjs` (plant: the
shade's material renamed, so it no longer glows), the `screens` leg (plant: the screen face moved 0.01 off the
shell) and `look-probe.mjs`'s `pool` leg held to the built floor lamp (plant: the pool laid round another kind);
slice 4, `snack-dressing-probe.mjs` (plant: the table's top 0.03 under its dressing) and the selftest's widened
`dressing` leg (plant: a `DRESSED` kind in neither `FILES` nor `BUILT`). In each, the `standing` leg of
`floor-world-probe.mjs` measures the slice's standing kinds off their models (plant: one of the kinds left
out of `BUILT`; a model's box widened past its tile is shrunk into it by `fitted()` and reds nothing here). Every other
reader of the kind map that a slice reds is in [§ 5](#5-the-population)'s table.

## 9. The documents each slice makes wrong

**Slice 1.**

| Document | Where | What becomes wrong |
|---|---|---|
| `docs/design/FLOOR.md` | § 10.6 item 1 (line 8962 on) | the theme API paragraph names two sources for a 3-D piece, the kit and `piece3d`; a third, the built models, is added |
| | § 10.6 item 8 (line 9136 on) | *"a furniture-kit file it cannot fetch or parse"* — a built kind has no file to fail; it cannot be drawn only where the kind map itself did not load, and the paragraph says so |
| | § 12, *Floor 3-D furniture edge* (line 13474) | its reason cites the kit's chamfers and lamps only; a built piece's two-segment bevel, 45° at its middle, is why a rounded edge carries a line. The row also gains what a line is drawn in: both halves of a flat quad beside its crease ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)) |
| | § 13 row 119 (line 13775) and § 14 item 49 (line 15267) | *"the furniture from Kenney's Furniture Kit (CC0) recoloured per theme"* — amended, with the operator's choice of 2026-12-23 as its reason: built in code where a built model exists, the kit's for the rest |
| | Appendix B | a new row for the slice, as every built slice has |
| `docs/design/plan-13033-stage2-3d-floor.md` | § 3.4, the scenery bullet (line 398 on) | the desk set *"come from the Kenney kit"* |
| | § 6, the draw-call row (line 827) | `k` is *"read off the loaded files"*; and the triangle row's *"a desk set ≤ 2,000"*, which gains the furniture term's stop figure of 37,000 and its derivation |
| | § 14.9, the edges (the paragraph `ink.js`'s header cites) | a crease's line is said to be drawn from each triangle's own edges; the continued line is added |
| | § 16.2 and § 16.4 | *"the kit chair measured as `CHAIR`"* and *"furniture measured off the kit's files"* |
| `docs/ATTRIBUTION.md` | the manifest | two rows removed, one added, `map.js`'s hash refreshed |
| | the section *The 3-D floor's furniture — Kenney's Furniture Kit* (line 207 on) | its prose says the 3-D floor's furniture is the kit's, *"and a first-party piece for each kind it lacks"*; the desk and the chair are now first-party too, built in code |
| `docs/PLAN.md` | D-07's entry of 2026-11-11 (line 118 on) | *"The floor in 3-D takes its furniture models from Kenney's **Furniture Kit**"* with a first-party piece for each kind the kit lacks; amended by a dated entry under it, with the operator's choice of 2026-12-23 as its reason, as that file amends its decisions |
| `server/public/js/floor3d/furniture.js`, `floor/floor-world.js`, `map.js` | header comments | each describes the kit as the only source of a desk and a chair |
| `server/public/js/floor3d/ink.js` | header comment, *A CREASE IS THE AUTHOR's* | it says where a line is marked; the continued line is added |
| `server/tests/Feature/Floor/seated-body-probe.mjs` | header comment | *"its chair's boxes from `chairDesk.glb` — the world's `CHAIR` record, held to the file first"* |
| `docs/changelog.d/` | the card's note | a note of what a person now sees |

**Slices 2 to 4** repeat the `ATTRIBUTION.md` (manifest and prose), `PLAN.md`, changelog and `FLOOR.md` Appendix B
rows, and: slice 2, `floor-world.js`'s
`COUCH` comment and `plan-13033-stage2-3d-floor.md` § 15.7's couch text; slice 3, the stage-2 plan's § 3.4 monitor bullet (*"the kit monitor's own screen face … measured off the
file"*) and `look.js`'s comment on `glow.lit` (*"a kit material by its name in the kind map"*);
slice 4, `FLOOR.md` § 10.6's dressing paragraph (*"the kit's piece"*). **Slice 5** amends `FLOOR.md` § 9 F14's 3-D
sentence and § 10.1 only as the operator's answer on `.glb` says.

**This plan itself** makes no existing document wrong. It adds one changelog note.

## 10. How the operator sees it before the merge

Slice 1's pull request is opened and **left unmerged** until the operator has answered. Every later slice has the
same gate with its own pieces.

**Where the pictures come from.** The sandbox serves `dev`, so the sandbox's screenshot scripts can photograph
only what is merged: they give the *before* on the real floor, and after the merge the confirmation. The *after*
before the merge is drawn from the pull request's own tree by the repository's browser tools, over fixture floors,
which carry no real project or seat name. Serving the branch from the sandbox to photograph it is not planned: the
sandbox's checkout is the live one.

**Which pictures.**

1. **The furniture sheet** — `node tools/floor-models/sheet3d.browser.mjs --out <dir>`, in
   the shape of the character sheet (`tools/characters/sheet3d.browser.mjs`). One desk with its chair, monitor
   and lamp and a seated character, on a plain floor under the floor's own light and edge rules. For each theme
   (`studio`, `cottage`) and each of day and night, two rows — today's pieces and the new — in three views: from
   the entry at the floor's home tilt, close from the room's side, and from the sitter's side. One more sheet
   shows the new chair fitted round four bodies of different build. **One more shows the edge line close**: a
   corner of an empty chair's cushion and the desk's long edge, each filling the picture, for the new pieces and
   for today's — today's drawn twice, from the base commit and under the head's marking of lines, so what the
   marking changes on furniture that is not replaced can be seen ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)). Six
   sheets. The *today* rows are drawn from the pull request's base commit by the same tool. Slice 2 adds
   a sheet for each theme and phase of a couch at each length a row makes it, the armchair and the cushion
   (`lounge-<theme>-<phase>.png`), and its close sheet a couch's corner, from above and from the side; slice 3 adds
   the standing lamp to the lounge sheets and a second close sheet (`monitor-lamp-close.png`) of the monitor from both sides
   and the two shades, and for each theme and phase a sheet of the two lamps from the floor camera's lowest tilt, the eye
   below their shades (`lamp-low-<theme>-<phase>.png`); the themes' own pieces have a sheet for each theme and phase of the
   tall snack table with its carafe or teapot and a cup close (`snack-<theme>-<phase>.png`), and one for each phase of the
   pet's bed (`pet-<phase>.png`): the two-chord corner is the
   coarsest shape in this plan, and whether it reads as round is the eye's
   ([§ 3.2](#32-what-rounder-is-as-rules) rule 1).
2. **The whole floor** — `node tools/design/floor3d.browser.mjs --row look --out <dir>`, run once on the base
   commit and once on the head: the cap floor at 12:00 and at 23:00, each from the entry, close to a desk, and
   turned to the sitters' side, at 1,400 × 1,000. Six before-and-after pairs in the house theme. The row takes a
   `--theme` argument for its pictures, which serves the same floor with its theme set to `cottage`; four more
   pairs, entry and close, day and night. The review of 2026-12-24 on card#15491 left *"a drawn cottage-theme
   scene"* unchecked; these are the first.
3. **A stuck desk** — `node tools/design/floor3d.browser.mjs --row strap --out <dir>`, on the base commit and on
   the head: the one desk that wears the strap across its front. The strap stands 0.01 in front of the desk's
   box (`desk-straps.js:19`, `:78`), and the new desk's room-side panel is set back under the top's overhang, so
   the strap hangs about 0.06 in front of the panel. One before-and-after pair.
4. **The real floor, before** — the sandbox's own 3-D floor at the entry and close to one desk, by the seat's
   sandbox screenshot script, for the operator's own eye on the scene they know. The same two views are taken
   again after the merge.

**Where they are shown.** Each pair is one image, before over after, labelled. They go on a private page for the
operator, linked from the question on the seat's operator register, with the two questions of
[§ 11](#11-questions-for-the-operator). They are not put in the pull request's body. The operator's answer is
recorded on card#15491 in the operator's words before anything is merged.

## 11. Questions for the operator

Neither blocks starting slice 1: it is built to option A of the first, and nothing merges before the answer.

**Question 1 — which look for the 3-D desk and chair?** Pictures of a first prototype exist now and can be shown
with the question; the real-floor pictures of [§ 10](#10-how-the-operator-sees-it-before-the-merge) follow at the
end of slice 1.

- **A. Rounded, with the thin inked line kept.** The desk's top has round corners and a moulded edge with one
  line along it; the cushions are rounded pads with a line round them. Example: the prototype sheet's rows marked
  *option A, line continued*, in both themes, and the close views of a cushion's corner and the desk's long edge.
  As first drawn that line broke up — it faded along the desk's long edge and fell into dashes round each corner
  (the rows marked *as first drawn*). Mending it takes a change to how the floor decides where lines go, which
  also slightly fills in the lines of today's furniture (the rows marked *today (kit), same marking rule*). It costs
  nothing per frame. **One line is not mended: the outline of the chair's two thin arms still breaks into light
  and dark specks**, in the *line continued* rows as in the first ones. The arms are smooth round tubes with no
  edge along them, so their line is the outline the floor finds from the curve of the surface, and the change
  above does not reach it. It is the same weakness option B has, here on one thin part. If it bothers you on the
  pictures, say so with your answer: the arms can be redrawn flat-sided in the same step, so that their line is one
  the change does reach; that version is not drawn yet. This is what this plan builds.
- **B. Soft, with no lines inside a piece.** Every edge melts into the next, like the characters' bodies, and only
  the outer outline is drawn. Example: the earlier prototype sheet's row marked *proposed (rounded)*. It costs
  about 70 % more triangles on the desk (1,472 against 864), a new geometry primitive, and a change to the edge
  shader itself to stop thin rounded rims breaking into dotted lines — a change that has not been designed or
  tried, where A's has been drawn; slice 1 is re-planned.
- **C. Keep today's furniture.** Example: the rows marked *today*. The item is closed.

**Recommendation: A.** It matches the 2-D floor's own desk and couch, which are rounded and outlined; it needs no
new primitive; its cost is measured; and the line along its rounded edges — the desk's edge, the cushions, the
chair's foot — is now shown unbroken on the pictures. The thin arms' outline is the exception named above, and B
would have that fault on every rim. Both A and B need a change to how edges are drawn; A's is the smaller and is
the one already proven on the pictures.

**Question 2 — how far should the rounding go after the desk and chair?** The floor's limit is 150,000 triangles
on its fullest floor, and stands at 117,772 today. This plan stops the furniture at 37,000, which keeps 15,000 of
the limit for everything else ([§ 6](#6-budgets)). Every figure below except the desk's and the chair's is an
estimate: no later piece has been modelled.

- **A. Everything.** Couch, armchair and cushion; then lamps and monitor; then bookcase, tables, coat rack, plant
  and books. Example: a room where the bookcase by the wall is as rounded as the desk beside it. Four more pull
  requests. An estimated 137,100 triangles, 91 % of the limit: **about 2,200 past the stop figure**. Choosing it
  therefore sets a new stop figure of 40,200 for the furniture from the last step on, in place of 37,000: the room
  kept for everything that is not furniture falls from 15,000 to 11,890, and the bookcase, plant, tables, coat
  rack and books each get a cap of their own (860, 440, 560, 410 and 430 triangles; [§ 6](#6-budgets)). The
  work stays under a figure it may not pass; the figure is higher.
- **B. Only what stands beside a character.** Couch, armchair, cushion, lamps and monitor; the bookcase, tables,
  coat rack, plant and books stay the kit's. Example: rounded desks and couches, with a square-shelved bookcase
  against the wall. Two more pull requests. An estimated 133,900 triangles, 89 % of the limit: under the stop
  figure by about 1,100, with the couch drawn coarsely — one long seat in place of a cushion a seat, and each
  corner of its slabs two flat cuts in place of a curve. Example of that corner: seen from above it is three small
  turns of 30° rather than an arc, cut a tenth of the corner's radius inside the true curve — about 0.01 units on
  a 0.10 corner, beside a seated character 1.2 tall — and **no line is drawn down it** (measured; a software
  drawing of such a slab exists, no couch has been modelled). The monitor's shell is drawn the same way. A rounder
  corner of three cuts on the couch and armchair costs about 2,000 triangles more and would pass the stop figure
  by about 950, so under B they stay at two.
- **C. Stop after the desk and chair.** Example: a rounded desk and chair next to today's square couch. About
  123,500 triangles, 82 % of the limit, measured.

**Recommendation: B, in that order, each step with its own pictures; then ask again about the standing pieces with
the measured figures.** B is what the stop figure holds by today's estimate. A room of mixed rounded and square
pieces is the same mismatch moved, so the bookcase and its neighbours are worth a second question once the
couch's, the lamps' and the monitor's real costs are known — they may leave more room than estimated, or less.
B's fit rests on the two-cut corner. If the couch's pictures show that it does not read as round, the work stops
there and the choice comes back to you — a rounder couch under a higher figure, or fewer pieces — and the builder
does not spend past the figure.

## 12. What could falsify it, and what is not defended

| Hazard | What would show it | The check |
|---|---|---|
| A body touches the new chair or desk | a point of a seated body inside a mesh | two checks, each of which can fail: every vertex of the model, fitted to a placement, is inside that placement's boxes (rows 3, 4 and 5 of [§ 8](#8-tests-and-checks-each-able-to-fail)), and no point of a seated body is inside those same boxes (row 4a). It holds only while both read the boxes by fractions of the chair's box: a probe left comparing by the record's raw size passes against a chair smaller than the one drawn |
| A character floats over its seat or its desk | the cushion's or the desk's top lower than the record | rows 4 and 5 |
| A dimmed desk's furniture stays bright | a built instance without its desk's lighting | row 6, and `--row lighting` |
| The triangle budget is spent before the last piece | the furniture term over 37,000 on the cap floor; a model over its kind's cap | row 12's stop figure and row 3's caps ([§ 6](#6-budgets)) |
| The rounded edge's line breaks up | a line that fades along the desk's long edge, or dashes round a corner | row 8a holds the marking rule that mends it; whether the drawn line is continuous is read by eye on the close views of [§ 10](#10-how-the-operator-sees-it-before-the-merge), because no automated check reads it |
| The marking rule draws a line where today's furniture has none | a new stroke across a flat face of a kit piece or of a built one | row 8a's two guards, each with its own case and plant; Appendix B part 4's count of added pixels far from every crease, over 24 views of today's pieces and of the built shapes (1,146 of 92,604, of which 769 are on the kit's chair that slice 1 deletes; the table of [§ 3.8](#38-the-edge-line-on-a-rounded-edge)), re-run by the builder against the rule as built, any piece over that table looked at; today's furniture drawn under the rule on the close-view sheet |
| A coarse corner is inked as a hard line | an upright line down the corner of a couch's slab or the monitor's shell | row 3: no joint of a built slab's outline turns as much as the edge rule's angle; the corner's close view in its slice's sheet |
| A lengthened couch's line drifts off its edge | a continued line a few pixels from the crease on a long couch | row 8b |
| The chair's thin arms keep a speckled outline | the eye, on the close view | not mended by this plan ([§ 3.8](#38-the-edge-line-on-a-rounded-edge)); question 1's option A says so, and the picture gate decides whether the arms are redrawn flat-sided |
| The rounded edge's line reads as too busy | the eye, on the pictures | the picture gate |
| A wide sitter's chair looks stretched | the eye, on the bodies sheet | the picture gate; the kit's chair is stretched alike today |

**Not defended.**

- **A theme with its own furniture shapes.** Both shipped themes share one shape and differ in paint, as with the
  kit. A theme that wants its own desk is a later design.
- **A chair colour for each desk.** The 2-D floor's themes carry six chair colours; the 3-D chair is one colour a
  theme today and stays so.
- **Frame rate on a device.** No slice measures it; § 6 of the stage-2 plan owns that reading.
- **A tab left open across the release.** It holds the kind map it loaded, which still names `desk.glb` and
  `chairDesk.glb`, and it keeps the models it parsed, so it goes on drawing the old desk and chair. **A theme
  change does reach an open tab** (read in the code, not run): a changed layout is announced on the page's stream
  and fetched by version (`wire/building.js`), the floor's theme is read from it (`floor/floor-screen.js:1286`),
  and when it differs the painter disposes of the furniture and makes it again from the map it holds
  (`floor3d/floor-paint.js:396-401`), which asks for every file once more. The two deleted files then answer 404,
  a copy in the browser's cache notwithstanding: the art route sends `no-cache`
  (`server/app/Http/Controllers/ArtController.php:75`), so the browser asks again before it uses one (read, not
  run). What a person sees: every desk on that floor
  drawn as its plain placeholder box, its character still on it, and the status strip reading *some art failed to
  load* (`FLOOR.md` § 9 F14) until the page is reloaded. That is F14's stated remedy, *retry on reload*, and
  nothing more is built for it: it takes a release and a theme change inside one open tab's life. Each later slice
  that deletes a file has the same case.
- **A strap that hangs clear of a stuck desk's panel.** About 0.06 in front of the recessed panel — 0.061 by
  [§ 3.3](#33-the-desk)'s table, the strap 0.31 from the desk's middle and the panel's face 0.249 — where the
  first reviewer of this plan read about 0.04 on the kit's desk (their figure, not re-measured). Whether it reads as a
  band across the desk or as one floating before it is judged on the stuck desk's picture
  ([§ 10](#10-how-the-operator-sees-it-before-the-merge)); if it floats, the panel comes forward, the strap does
  not move.
- **Authored floors past the cap.** § 6's own position.

## 13. Conditions that cross a boundary

No hop between repositories or seats is added. Inside this repository two modules must agree, and each condition
is checked from one side:

- **`models.js` and the `CHAIR`, `COUCH` and `ON_DESK_DEPTH` records.** The records declare the boxes; the probes
  check each model against its record. For the chair that check is by fractions of the chair's box: the record
  declares proportions, `chairSolids()` turns them into the boxes of a placement, and the probe holds the fitted
  model inside those boxes and seated bodies outside them ([§ 8](#8-tests-and-checks-each-able-to-fail) rows 4
  and 4a). Neither the model nor the record can then be changed alone without a red probe. What the probe cannot
  see is the model's size: any chair of the right proportions passes, and its size is the placement's.
- **`models.js` and the kind map.** The kind map imports the models and lists the `BUILT` kinds; the selftest
  checks that every `BUILT` kind has a model and a cap (row 3).
- **`ink.js`'s marks and its shader.** `edgeMarks()` declares, a component a line, values whose slope is the
  distance to that line; the shader divides by that slope and checks nothing. `ink-probe.mjs` holds the marks
  (rows 8, 8a and 8b) and the shader's text; neither sees a drawn pixel. A continued line's marks are distances,
  so code that moves a geometry's vertices after it is marked must mark it again: `lengthened()` is the one such
  place today, and row 8b is what catches another.
- **`models.js` and `PAINT`.** The model declares material names; the selftest checks `PAINT` both ways, for every
  theme.

What neither side can check: that the pictures the operator answered are of the code that merges. The pull
request's head must not move between the pictures and the merge; if it does, the pictures are taken again.

## 14. What was validated, and what was not

**Run on 2026-12-30.**

- `floor3d.browser.mjs --row budget` at `470a9ed6`, under the host's lock: passing, the figures of
  [§ 6](#6-budgets).
- `node tools/floor-models/selftest.mjs`: all legs passing, the figures of [§ 5](#5-the-population).
- The kit files' triangles and primitives, read off each file.
- The program of Appendix A, extracted from this document and run from the repository root: the desk's and the
  chair's triangles, materials, crease edges, box containment and build time, and the chair's containment again
  when fitted to a wide, raised placement.
- The program of Appendix B, extracted from this document and run the same way: the edge line along the desk
  top's and a cushion's creases as marked today, under two authoring-only remedies and under the marking rule;
  what the rule adds to each of the 23 pieces the floor inks today; a slab's triangles and creases at each way of
  drawing its corners; what the rule adds over 24 views of those pieces and of six built shapes, with both guards
  and with each one off; and the two guards' cases.
- Beside that program, with its functions: a difference picture of each built shape's worst view; the kit's couch
  marked before and after lengthening; a slab's triangles at 16 and at 20 chords a corner (812 and 1,004).
- The cap floor's furniture by kind, on a drawn floor: `floor3d.browser.mjs --row budget` run once, under the
  host's lock, on a scratch copy of the tree with two lines added — the page's inspection reporting the furniture's
  footprints by kind, the row printing them. It passed with the figures of [§ 6](#6-budgets) and the counts of
  [§ 5](#5-the-population). The greps of that section.
- A prototype scene in headless Chromium — one desk, its chair, the kit's monitor and lamp, and a seated character
  placed by the shipped `seatFit()`, in the floor's light, toon ramp and edge shader — for today's pieces, the
  chosen look and the rejected soft look; in both themes; by day and at night; with six species. The pictures are
  kept with the card's option pictures, outside the repository.
- The same scene once more, one browser run, with the marking rule applied to every model's marks before it is
  drawn through the shipped, unchanged shader: sheet `sheet-fix1-option-a.png` (today's pieces; option A as first
  drawn; option A with the line continued, in both themes and at night) and sheet `sheet-fix1-edge-close.png` (a
  cushion's corner and the desk's long edge, close, for option A as first drawn and continued, and for today's
  pieces as marked today and under the rule). Read by eye: the continued rows show one unbroken line along the
  desk's long edge, round the cushion's corners and round the chair's foot; the first-drawn rows show the fade and
  the dashes. Kept beside the earlier sheets.

**Not validated.**

- **The whole floor with built pieces.** The prototype is one desk on a flat-coloured floor: no rug, wall, couch,
  ground shade, label or second desk, at a pixel ratio of 1.
- **The desk's lighting, the footprint and the placeholder with a built model.** Argued from the code path, not
  run.
- **`seated-body-probe.mjs` against the built chair.** Not run. Its `chair`, `seated` and `empty` legs are
  rewritten in slice 1 ([§ 8](#8-tests-and-checks-each-able-to-fail) rows 4 and 4a); as they stand, the `chair`
  leg would red on the model's size and the `seated` leg would pass against boxes smaller than the chair drawn.
- **Every later slice's figures.** The prototype modelled the desk and the chair alone. Slices 1 to 3 are measured since
  ([§ 6](#6-budgets)); slice 4's pieces are not modelled, and their triangle counts are estimates.
- **The chair authored at a desk's own chair size.** The prototype is in the record's raw units, and what was
  measured is that the same model fitted to another placement stays inside that placement's boxes; the 0.54 width
  of an empty chair is computed from an assumed 2-D chair width, not read from a built world.
- **The marking rule inside `edgeMarks()`.** It was run as a function over the marks `edgeMarks()` returns, in
  node and in the prototype page; it is not built into `ink.js`. `ink-probe.mjs` run against a copy carrying it reds one case, the `marks` leg's
  T-junction ([§ 8](#8-tests-and-checks-each-able-to-fail)). Its
  cost in the build, sharing the edge table `edgeMarks()` holds, is not measured. The pixels it adds away from a
  crease on the kit's chair and the water cooler were not looked at for this plan; those on the built shapes were
  read by eye in one view each. `lengthened()` marking after it moves, and row 8a, are not built; row 8b's check is, without the plant that needs them. The
  pictures are at a pixel ratio of 1.
- **The two-chord corner on a piece.** Its triangles and creases are measured on a bare slab, and its line was
  seen only in a software drawing of that slab. No couch or monitor has been modelled, and row 3's check of an
  outline's turn is not built.
- **A theme change in a tab left open across the release.** Read in the code; not run.
- **Answer A's figures.** Slice 4's caps and the stop figure of 40,200 are arithmetic on estimates.
- **A real GPU, a phone, a frame rate, and the operator's reading.**

## 15. Where the earlier draft is contradicted by the code

The uncommitted draft of 2026-12-23 was read as reference. Its triangle and primitive counts for the kit's files
are all confirmed. These points are not:

1. *"Moving a kind from `FILES` to `PIECE3D` is the whole switch."* It is not: the five costs in
   [§ 3.7](#37-what-was-rejected-and-why), each at a cited line.
2. *"The theme's `piece3d(kind, inputs)` then owns its drawing, in the theme's own palette."* `cottage` exports no
   `piece3d`, so a `PIECE3D` desk on a `cottage` floor is drawn by the house theme with the house theme's palette
   (`floor-paint.js:406`).
3. *"Draw calls: none added, some removed."* Under the draft's shape a chair fitted round each body is a geometry
   and a call for each distinct size (`furniture.js:550-560`).
4. The draft counts eight first-party kinds; `PIECE3D` holds nine (`map.js:46`).
5. *"`floor3d.browser.mjs --row ink` asserts every furniture mesh carries crease marks, which a fully smooth piece
   could fail."* The row asserts that each mesh carries the `edgeMark` attribute, one a vertex
   (`furniture.js:729-734`), which a smooth piece does. The real hazard of a smooth piece is the dotted outline of
   [§ 3.7](#37-what-was-rejected-and-why).
6. *"A couch cushion is a squashed sphere."* A `sphere` part in world units is built at the bead detail, eight by
   six (`part-geometry.js:56`); the house theme's pieces use a lathed ball for that reason.
7. *"Its seat height and depth are read by the intern placement in `furniture-placements.js`."* That module places
   the couch's box; an intern's seat height is `COUCH_SEAT_Y` in `floor/floor-world.js:97`.
8. Its fourth slice gives `cottage` its own pieces or a fallback. Under the chosen shape neither is needed.
9. Its target of 3,000 triangles a desk set *"adds about 6,000 at the cap floor's six desks"* for the whole set.
   The desk and chair alone add 5,700, measured.

## Appendix A — the prototype, and how to re-measure it

The program below builds the candidate desk and chair with the shipped `part-geometry.js` and `ink.js` and prints
what [§ 3.3](#33-the-desk) and [§ 3.4](#34-the-chair) cite. It is a prototype to start from, not the build: the
build's part lists live in `models.js`, and the chair is authored at a desk's own chair size
([§ 3.4](#34-the-chair)). Its last line stands the chair as the floor would round a wide, raised body — through
the shipped `fitted()` — and holds it to that placement's boxes: the comparison by fractions. Save it to a file outside the repository and run it from the repository root with
`node <file>`.

```js
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const JS = join(process.cwd(), 'server', 'public', 'js');
const url = (...p) => pathToFileURL(join(JS, ...p)).href;
const THREE = url('vendor', 'three', 'three.module.js');
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: THREE, shortCircuit: true } : next(s, c)) });

const { Box3, Vector3 } = await import(THREE);
const { mergeGeometries } = await import(url('vendor', 'three', 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js'));
const { DETAIL, partGeometry } = await import(url('floor3d', 'part-geometry.js'));
const { marked } = await import(url('floor3d', 'ink.js'));
const { fitted } = await import(url('floor3d', 'furniture.js'));
const W = await import(url('floor', 'floor-world.js'));

const DEG = Math.PI / 180;
const P = (material, shape, params, at, rotate = [0, 0, 0], scale = [1, 1, 1]) => ({ material, shape, params, at, rotate, scale });
/** A rounded rectangle `w × d`, corner radius `r`, `n` segments a corner: the outline an `extrude` takes. */
const outline = (w, d, r, n = 4) => [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].flatMap(([sx, sy, a0]) =>
    Array.from({ length: n + 1 }, (_, i) => [sx * (w / 2 - r) + r * Math.cos((a0 + (90 * i) / n) * DEG), sy * (d / 2 - r) + r * Math.sin((a0 + (90 * i) / n) * DEG)]));
/** A slab lying flat: `w × h × d`, plan corners `r`, every edge bevelled `b`, its foot at height `y`. */
const slab = (material, w, h, d, r, b, y) => P(material, 'extrude', { points: outline(w, d, r), depth: h - 2 * b, bevel: b, bevelSize: b }, [0, y + b, 0], [-90, 0, 0]);

// THE DESK, in world units: 1.8 across, 0.6 deep, its top at the desk's height; its front (+z) the drawers' side.
const T = W.DESK_H_U;
const DESK = {
    box: new Box3(new Vector3(-0.9, 0, -0.3), new Vector3(0.9, T, 0.3)),
    parts: [
        slab('top', 1.8, 0.08, 0.6, 0.1, 0.03, T - 0.08),
        slab('body', 1.64, 0.44, 0.48, 0.07, 0.03, 0.035),
        P('body', 'box', { size: [1.5, 0.04, 0.36] }, [0, 0.02, 0]),
        P('top', 'box', { size: [1.3, 0.28, 0.012] }, [0, 0.255, -0.243]),
        ...[-0.4, 0.4].flatMap((x) => [0.345, 0.165].flatMap((y) => [
            P('top', 'box', { size: [0.7, 0.15, 0.012] }, [x, y, 0.243]),
            P('knob', 'sphere', { r: 0.024 }, [x, y, 0.262]),
        ])),
    ],
};

// THE CHAIR, in the units of the world's CHAIR record, its front at +z.
const K = W.CHAIR;
const padT = K.d - K.back.front;
const arm = (s) => P('frame', 'tube', { points: [[s * 0.151, 0.2, 0.07], [s * 0.151, 0.3, 0.088], [s * 0.151, 0.345, 0.05], [s * 0.151, 0.347, -0.05], [s * 0.151, 0.347, -0.135]], radius: 0.0135 }, [0, 0, 0]);
const CHAIR = {
    box: new Box3(new Vector3(-K.w / 2, 0, -K.d / 2), new Vector3(K.w / 2, K.h, K.d / 2)),
    parts: [
        P('frame', 'cylinder', { radius: 0.12, height: 0.03 }, [0, 0.015, 0]),
        P('frame', 'cylinder', { radius: 0.02, height: 0.14 }, [0, 0.1, 0]),
        P('cushion', 'extrude', { points: outline(K.w, K.d, 0.07), depth: 0.02, bevel: 0.025, bevelSize: 0.025 }, [0, K.seat.y - 0.045, 0], [-90, 0, 0]),
        P('cushion', 'extrude', { points: outline(0.3, K.h - K.back.y, 0.09), depth: padT - 0.04, bevel: 0.02, bevelSize: 0.02 }, [0, (K.h + K.back.y) / 2, -K.d / 2 + 0.02]),
        arm(-1), arm(1),
    ],
};

/** A model as the furniture would stand it: one marked geometry a material. */
function built({ parts }) {
    const by = new Map();

    for (const p of parts) {
        const g = partGeometry(p, DETAIL.seat);

        for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        by.set(p.material, [...(by.get(p.material) ?? []), g]);
    }

    return [...by].map(([material, gs]) => ({ material, geometry: marked(mergeGeometries(gs, false)) }));
}

/** What a model measures — as built, or stood through `m`, the matrix the floor fits it to a placement with. */
function read(name, model, solids, m = null, boxTop = model.box.max.y) {
    const t0 = performance.now();
    const meshes = built(model);
    const ms = performance.now() - t0;
    let triangles = 0, creases = 0, outside = 0, top = -Infinity;

    for (const { geometry } of meshes) {
        const at = geometry.getAttribute('position'), mark = geometry.getAttribute('edgeMark').array;

        triangles += at.count / 3;
        for (let t = 0; t < mark.length; t += 9) for (let k = 0; k < 3; k++) if (mark[t + k] !== 1 || mark[t + 3 + k] !== 1 || mark[t + 6 + k] !== 1) creases++;
        for (let i = 0; i < at.count; i++) {
            const p = new Vector3(at.getX(i), at.getY(i), at.getZ(i));
            const { x, y, z } = m === null ? p : p.applyMatrix4(m);

            top = Math.max(top, y);
            if (!solids.some((b) => x >= b.min.x - 1e-6 && x <= b.max.x + 1e-6 && y >= b.min.y - 1e-6 && y <= b.max.y + 1e-6 && z >= b.min.z - 1e-6 && z <= b.max.z + 1e-6)) outside++;
        }
    }

    console.log(`${name}: ${triangles} triangles in ${meshes.length} materials (${meshes.map((m) => m.material).join(', ')}); ${creases} crease edges; ${outside} vertices outside its boxes; highest point ${top.toFixed(4)} (box top ${boxTop.toFixed(4)}); built and marked in ${ms.toFixed(1)} ms`);
}

read('desk', DESK, [DESK.box]);
read('chair', CHAIR, Object.values(W.chairSolids({ at: { x: 0, y: 0, z: 0 }, w: K.w, h: K.h, d: K.d })));

// The same chair as the floor stands it round a wide, raised body: fitted to that placement, held to that placement's boxes.
const wide = W.chairAt(0, 0, 0.39, W.SEAT_Y_U * 1.4);
read(`chair fitted ${wide.w.toFixed(2)} wide and ${wide.h.toFixed(2)} tall`, CHAIR, Object.values(W.chairSolids(wide)), fitted(CHAIR.box, wide), wide.h);
```

**Run 2026-12-30, extracted from this document:**

```
desk: 864 triangles in 3 materials (top, body, knob); 304 crease edges; 0 vertices outside its boxes; highest point 0.5472 (box top 0.5472); built and marked in 33.9 ms
chair: 872 triangles in 2 materials (frame, cushion); 344 crease edges; 0 vertices outside its boxes; highest point 0.6076 (box top 0.6076); built and marked in 26.9 ms
chair fitted 0.97 wide and 1.05 tall: 872 triangles in 2 materials (frame, cushion); 344 crease edges; 0 vertices outside its boxes; highest point 1.0463 (box top 1.0463); built and marked in 16.0 ms
```

The times are a first call under node on a loaded host and move with its load: earlier runs printed 36.2 to 49.6 ms
for the desk and 23.2 to 40.7 ms for the chair. A second call of the same build in one process measured 8 to
11 ms; the third line above is one, with the fitting.

The rejected soft look, built the same way from a rounded-box primitive written for the prototype, measured 1,472
triangles for the desk and 24 crease edges against 304: almost no line is drawn inside the piece, which is the
look, and the dotted outline was seen where its thin rims meet the view's edge.

## Appendix B — the edge line, and how to re-measure it

The program below is what [§ 3.8](#38-the-edge-line-on-a-rounded-edge) cites. Its first function is the candidate
marking rule, written over the marks `edgeMarks()` returns; a builder moves it into `edgeMarks()`, where the edge
table it needs is already built. The rest measures: the crease term of the shader's own formula
(`min(mark / fwidth(mark))`, `ink.js:141`) rasterised in software, with no silhouette term, no rim and no GPU, seen
from 40° up; then, along every crease edge in view, whether a line is drawn and how wide. Part 1 does that for the
desk's top and a chair's cushion, as marked today, under two authoring-only remedies, and under the rule. Part 2
draws each kit file and each house piece 420 px across, as marked today and under the rule, and counts the pixels
the rule adds, removes, and adds farther than 3 px from every crease. Part 3 builds a slab the desk top's size at
each way of drawing a corner — four, three and two chords with their joints on the circle, and two chords of even
turn ([§ 3.2](#32-what-rounder-is-as-rules) rule 1) — and prints its triangles, the crease edges that do not run
along its outline, and its edge line under the rule. Part 4 repeats part 2's count over 24 views, with six shapes
of the built pieces added, with both guards and with each one off. Part 5 prints the marks of the two cases
[§ 8](#8-tests-and-checks-each-able-to-fail) row 8a gives the guards. Save it outside the repository and run it
from the repository root with `node <file>`; part 4 draws every piece 96 times and the whole run took about four
minutes on the loaded host.

```js
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = process.cwd();
const url = (...p) => pathToFileURL(join(REPO, 'server', 'public', 'js', ...p)).href;
const THREE = url('vendor', 'three', 'three.module.js');
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: THREE, shortCircuit: true } : next(s, c)) });

const { Vector3 } = await import(THREE);
const { GLTFLoader } = await import(url('vendor', 'three', 'examples', 'jsm', 'loaders', 'GLTFLoader.js'));
const { mergeGeometries } = await import(url('vendor', 'three', 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js'));
const { DETAIL, partGeometry } = await import(url('floor3d', 'part-geometry.js'));
const { edgeMarks, marked } = await import(url('floor3d', 'ink.js'));
const { LOOK } = await import(url('floor3d', 'look.js'));
const W = await import(url('floor', 'floor-world.js'));
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');
const MAP = await import(pathToFileURL(join(KIT, 'map.js')).href);
const HOUSE = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'studio', 'theme.js')).href);
const DEG = Math.PI / 180;
const LINE = LOOK.edge.width;

/**
 * THE CANDIDATE RULE. `marks` (`edgeMarks()`'s) with each crease's line continued across the diagonal of a flat quad:
 * where a triangle owns a crease edge, and its flat neighbour over its next edge meets that crease at the shared corner
 * only, the neighbour carries — in a component it has free — 0 at that corner and, at its other two corners, their
 * distances from the crease's line. The fragment stage's `mark / fwidth(mark)` is then the pixel distance to that line
 * in both halves of the quad. A neighbour the line would cross (`guard.cross`), or one that runs back past the crease's
 * end by more than 30° from square (`guard.back`), is left as it is. The build has both guards always on: the parameter
 * is this program's, to measure what each one holds back (parts 4 and 5).
 */
function continued(position, marks, guard = { cross: true, back: true }) {
    const n = position.length / 9;
    const out = marks.slice();
    const at = (i) => new Vector3(position[3 * i], position[3 * i + 1], position[3 * i + 2]);
    const key = (i) => [0, 1, 2].map((c) => Math.round(position[3 * i + c] / 1e-5)).join(',');
    const crease = (t, k) => marks[9 * t + 3 * ((k + 1) % 3) + k] !== 1;
    const ends = (t, k) => [key(3 * t + ((k + 1) % 3)), key(3 * t + ((k + 2) % 3))].sort().join('|');
    const face = [], used = [], byEnds = new Map();

    for (let t = 0; t < n; t++) {
        const [a, b, c] = [0, 1, 2].map((v) => at(3 * t + v));
        const normal = new Vector3().crossVectors(b.sub(a), c.sub(a));

        face.push(normal.length() <= 1e-10 ? null : normal.normalize());
        used.push([0, 1, 2].map((k) => crease(t, k)));
        for (let k = 0; k < 3; k++) byEnds.set(ends(t, k), [...(byEnds.get(ends(t, k)) ?? []), t]);
    }

    for (let u = 0; u < n; u++) for (let k = 0; k < 3; k++) {
        if (face[u] === null || !crease(u, k)) continue;

        // the crease lies opposite corner k; from each of its ends `v`, the edge on to corner k is the one a flat neighbour may share
        for (const [v, q] of [[(k + 1) % 3, (k + 2) % 3], [(k + 2) % 3, (k + 1) % 3]]) {
            if (crease(u, q)) continue;
            const V = at(3 * u + v), line = at(3 * u + q).sub(V).normalize(), X = at(3 * u + k);
            const t = (byEnds.get(ends(u, q)) ?? []).find((o) => o !== u && face[o] !== null && face[o].dot(face[u]) > 0.9999);

            if (t === undefined) continue;
            const i = [0, 1, 2].find((c) => key(3 * t + c) === key(3 * u + v));
            const [x, y] = [(i + 1) % 3, (i + 2) % 3];
            const j = [x, y].find((c) => !used[t][c]);

            if (crease(t, x) || crease(t, y) || j === undefined) continue;
            const off = (w) => w.clone().sub(V).cross(line);
            const behind = (w) => w.clone().sub(V).normalize().dot(line) < -0.5;
            const [px, py] = [at(3 * t + x), at(3 * t + y)];
            const far = Math.max(off(px).length(), off(py).length());

            const crosses = off(px).dot(off(X)) < -1e-12 || off(py).dot(off(X)) < -1e-12;

            if (far <= 1e-9 || (guard.cross && crosses) || (guard.back && (behind(px) || behind(py)))) continue;
            used[t][j] = true;
            out[9 * t + 3 * i + j] = 0;
            out[9 * t + 3 * x + j] = off(px).length() / far;
            out[9 * t + 3 * y + j] = off(py).length() / far;
        }
    }

    return out;
}

/** The crease term of `ink.js`'s `inkDistance()`, rasterised: each pixel's distance to the nearest marked line, in pixels, seen from `up`° above and `round`° about. */
function drawn(position, marks, scale, pxPerUnit, centre = new Vector3(), [up, round] = [40, 25]) {
    const f = new Vector3(Math.cos(up * DEG) * Math.sin(round * DEG), Math.sin(up * DEG), Math.cos(up * DEG) * Math.cos(round * DEG));
    const r = new Vector3(0, 1, 0).cross(f).normalize(), u = f.clone().cross(r);
    const size = 640, depth = new Float32Array(size * size).fill(-1e9), ink = new Float32Array(size * size).fill(-1);
    const project = (i) => { const v = new Vector3((position[3 * i] - centre.x) * scale[0], (position[3 * i + 1] - centre.y) * scale[1], (position[3 * i + 2] - centre.z) * scale[2]); return [v.dot(r) * pxPerUnit + size / 2, v.dot(u) * pxPerUnit + size / 2, v.dot(f)]; };

    for (let t = 0; t < position.length / 9; t++) {
        const q = [0, 1, 2].map((k) => project(3 * t + k));
        const A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);

        if (Math.abs(A) <= 1e-9) continue;
        const g = [[q[1][1] - q[2][1], q[2][0] - q[1][0]], [q[2][1] - q[0][1], q[0][0] - q[2][0]], [q[0][1] - q[1][1], q[1][0] - q[0][0]]].map((e) => e.map((x) => x / A));
        const m = [0, 1, 2].map((c) => [0, 1, 2].map((k) => marks[9 * t + 3 * k + c]));
        const fwidth = m.map((c) => Math.abs(c.reduce((s, x, k) => s + x * g[k][0], 0)) + Math.abs(c.reduce((s, x, k) => s + x * g[k][1], 0)));
        const [x0, x1, y0, y1] = [Math.min(...q.map((a) => a[0])), Math.max(...q.map((a) => a[0])), Math.min(...q.map((a) => a[1])), Math.max(...q.map((a) => a[1]))];

        for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(size - 1, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(size - 1, x1); x++) {
            const [X, Y] = [x + 0.5 - q[0][0], y + 0.5 - q[0][1]];
            const b1 = X * g[1][0] + Y * g[1][1], b2 = X * g[2][0] + Y * g[2][1], b0 = 1 - b1 - b2;
            const z = b0 * q[0][2] + b1 * q[1][2] + b2 * q[2][2];

            if (b0 < 0 || b1 < 0 || b2 < 0 || z <= depth[y * size + x]) continue;
            depth[y * size + x] = z;
            ink[y * size + x] = Math.min(...m.map((c, k) => (c[0] * b0 + c[1] * b1 + c[2] * b2) / Math.max(fwidth[k], 1e-6)));
        }
    }

    return { ink, depth, size, project };
}

const inked = (d) => d >= 0 && d < LINE;
/** Every crease edge `marks` names, as its two vertex indices. */
const creases = (marks) => { const out = []; for (let t = 0; t < marks.length / 9; t++) for (let k = 0; k < 3; k++) if (marks[9 * t + 3 * ((k + 1) % 3) + k] !== 1) out.push([3 * t + ((k + 1) % 3), 3 * t + ((k + 2) % 3)]); return out; };

/** Along every crease edge that is in view: the share of points with no line, and the line's width at a tenth and at half of them. */
function along(position, base, marks, scale, pxPerUnit) {
    const view = drawn(position, marks, scale, pxPerUnit);
    const widths = [];

    for (const [a, b] of creases(base)) {
        const [A, B] = [view.project(a), view.project(b)];
        const steps = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) * 2));

        for (let s = 0; s <= steps; s++) {
            const [X, Y, Z] = [0, 1, 2].map((c) => A[c] + ((B[c] - A[c]) * s) / steps);
            const [x, y] = [Math.floor(X), Math.floor(Y)];
            let seen = false, w = 0;

            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) seen ||= Math.abs(view.depth[(y + dy) * view.size + x + dx] - Z) < 0.012;
            if (!seen) continue;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) w += inked(view.ink[(y + dy) * view.size + x + dx]) ? 1 : 0;
            widths.push(w / 5);
        }
    }

    widths.sort((p, q) => p - q);

    return `${((100 * widths.filter((w) => w === 0).length) / widths.length).toFixed(1)} % of ${widths.length} points without a line; width ${widths[Math.floor(widths.length / 10)].toFixed(1)} px at the thinnest tenth, ${widths[Math.floor(widths.length / 2)].toFixed(1)} px at the middle`;
}

const bare = (g) => { for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name); return g; };
const P = (shape, params, at, rotate = [0, 0, 0]) => ({ shape, params, at, rotate, scale: [1, 1, 1] });
/**
 * How far out a two-chord corner's middle point stands, as a share of the radius, for the corner to turn 30° at each of
 * its three joints: the point is (0.634 r, 0.634 r) from the corner's centre, where the arc's own is (0.707 r, 0.707 r).
 */
const EVEN = (3 - Math.sqrt(3)) / Math.SQRT2;
/** A rounded rectangle's outline, `n` chords a corner: their joints on the arc, or (`n` of `'even'`) two chords of even turn. */
const outline = (w, d, r, n = 4) => [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].flatMap(([sx, sy, a0]) =>
    Array.from({ length: (n === 'even' ? 2 : n) + 1 }, (_, i) => [a0 + (90 * i) / (n === 'even' ? 2 : n), n === 'even' && i === 1 ? r * EVEN : r])
        .map(([a, q]) => [sx * (w / 2 - r) + q * Math.cos(a * DEG), sy * (d / 2 - r) + q * Math.sin(a * DEG)]));
/** A slab as Appendix A's: `depth` deep and `size` wide in its bevel, `segments` bevel segments, `corner` chords a plan corner. */
const slab = (w, h, d, r, depth, size, segments = 2, corner = 4) => marked(bare(partGeometry(P('extrude', { points: outline(w, d, r, corner), depth: h - 2 * depth, bevel: depth, bevelSize: size }, [0, depth, 0], [-90, 0, 0]), { ...DETAIL.seat, bevel: segments })));
const K = W.CHAIR;

// 1. THE BUILT SLABS: the desk's top, and the chair's cushion stretched as round a fox (1.61 across, 1.23 up and deep).
for (const [name, make, scale, pxPerUnit] of [['desk top', (...bevel) => slab(1.8, 0.08, 0.6, 0.1, ...bevel), [1, 1, 1], 130], ['cushion', (...bevel) => slab(K.w, 0.07, K.d, 0.07, ...bevel), [1.61, 1.23, 1.23], 400]]) {
    const b = name === 'desk top' ? 0.03 : 0.025;

    for (const [label, g, rule] of [
        ['as the plan draws it, marked as today', make(b, b), false],
        ['authoring only: the bevel 2.5 times as deep as wide (the crease at the top face\'s rim)', make(b, b / 2.5), false],
        ['authoring only: one bevel segment (a chamfer, two creases)', make(b, b, 1), false],
        ['as the plan draws it, with the candidate rule', make(b, b), true],
    ]) {
        const position = g.getAttribute('position').array, base = g.getAttribute('edgeMark').array;

        console.log(`${name}, ${label}: ${along(position, base, rule ? continued(position, base) : base, scale, pxPerUnit)}`);
    }
}

// 2. EVERYTHING THE FLOOR INKS TODAY: what the rule adds to each kit file and each house piece, and how far from a crease.
const pieces = [];
let markedMs = 0;
const timed = (g) => { const t0 = performance.now(); const out = marked(g); markedMs += performance.now() - t0; return out; };

for (const [kind, file] of Object.entries(MAP.FILES)) {
    const bytes = readFileSync(join(KIT, file));
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const parts = [];

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.isMesh) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); parts.push(bare(g.index ? g.toNonIndexed() : g)); } });
    pieces.push([`kit ${kind}`, timed(mergeGeometries(parts, false))]);
}

for (const kind of MAP.PIECE3D) {
    const parts = HOUSE.piece3d(kind, { w: 0.6, h: 1, px: 0.01 });

    pieces.push([`house ${kind}`, timed(mergeGeometries(parts.filter((p) => p.glass !== true).map((p) => bare(partGeometry(p, DETAIL.seat))), false))]);
}

/** A piece's scale and centre on its sheet: 420 px along its longest side. */
const framed = (g) => { g.computeBoundingBox(); const box = g.boundingBox.getSize(new Vector3()); return [420 / Math.max(box.x, box.y, box.z), g.boundingBox.getCenter(new Vector3())]; };
/** What view `b` inks beyond view `a` of the same piece: `a`'s inked pixels, those added, those lost, and those added farther than 3 px from every crease of `base`. */
function compared(a, b, base) {
    const lines = creases(base).map(([p, q]) => [a.project(p), a.project(q)]);
    const row = { before: 0, added: 0, lost: 0, far: 0 };

    for (let i = 0; i < a.ink.length; i++) {
        const [was, is] = [inked(a.ink[i]), inked(b.ink[i])];

        row.before += was ? 1 : 0;
        row.lost += was && !is ? 1 : 0;
        if (is && !was) {
            const [x, y] = [(i % a.size) + 0.5, Math.floor(i / a.size) + 0.5];
            const near = lines.some(([A, B]) => { const [dx, dy] = [B[0] - A[0], B[1] - A[1]]; const s = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / Math.max(dx * dx + dy * dy, 1e-12))); return Math.hypot(x - A[0] - s * dx, y - A[1] - s * dy) <= 3; });

            row.added++;
            row.far += near ? 0 : 1;
        }
    }

    return row;
}

const total = { before: 0, added: 0, lost: 0, far: 0, ms: 0, triangles: 0 };

for (const [name, g] of pieces) {
    const position = g.getAttribute('position').array, base = g.getAttribute('edgeMark').array;
    const t0 = performance.now();
    const next = continued(position, base);

    total.ms += performance.now() - t0;
    total.triangles += position.length / 9;
    const [pxPerUnit, centre] = framed(g);
    const row = compared(drawn(position, base, [1, 1, 1], pxPerUnit, centre), drawn(position, next, [1, 1, 1], pxPerUnit, centre), base);

    for (const k of Object.keys(row)) total[k] += row[k];
    if (row.far > 0) console.log(`${name}: ${row.far} added pixels farther than 3 px from every crease`);
}

console.log(`${pieces.length} pieces the floor inks today, ${total.triangles} triangles: ${total.before} inked pixels as marked today; the rule adds ${total.added}, removes ${total.lost}; ${total.far} of the added lie farther than 3 px from every crease; marking them as today took ${markedMs.toFixed(0)} ms and the rule ${total.ms.toFixed(0)} ms more`);

// 3. THE CORNER AT TWO CHORDS: a slab the desk top's size at each corner — its triangles, the creases the edge rule finds
// that do not run along its outline, and its edge line under the rule.
for (const [label, corner] of [['4 chords a corner, their joints on the arc', 4], ['3 chords, on the arc', 3], ['2 chords, on the arc', 2], ['2 chords of even turn', 'even']]) {
    const g = slab(1.8, 0.08, 0.6, 0.1, 0.03, 0.03, 2, corner);
    const position = g.getAttribute('position').array, base = g.getAttribute('edgeMark').array;
    const at = (i) => new Vector3(position[3 * i], position[3 * i + 1], position[3 * i + 2]);
    const seen = new Set(), count = { upright: 0, slanted: 0, level: 0 };

    for (const [a, b] of creases(base)) {
        const [A, B] = [at(a), at(b)];
        const ends = [A, B].map((v) => v.toArray().map((x) => Math.round(x / 1e-5)).join(',')).sort().join('|');

        if (seen.has(ends)) continue;
        seen.add(ends);
        count[Math.abs(A.y - B.y) <= 1e-6 ? 'level' : Math.hypot(A.x - B.x, A.z - B.z) <= 1e-6 ? 'upright' : 'slanted']++;
    }

    const pts = outline(1.8, 0.6, 0.1, corner);
    const turns = pts.map((p, i) => { const [q, s] = [pts[(i + 1) % pts.length], pts[(i + 2) % pts.length]]; const d = Math.atan2(s[1] - q[1], s[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) / DEG; });

    console.log(`slab, ${label}: ${position.length / 9} triangles; its outline turns ${Math.max(...turns).toFixed(1)}° at its sharpest joint; crease edges ${count.upright} upright on its side, ${count.slanted} across its bevels, ${count.level} along its outline; with the rule, ${along(position, base, continued(position, base), [1, 1, 1], 130)}`);
}

// 4. SEVERAL VIEWS, AND THE BUILT PIECES' SHAPES: what the rule adds far from every crease over 24 views (20°, 40° and
// 60° up, every 45° about), with both guards and with each one off. Slow: every piece is drawn 96 times.
const part = (p) => bare(partGeometry({ ...p, scale: [1, 1, 1] }, DETAIL.seat));
const arm = (s) => ({ shape: 'tube', params: { points: [[s * 0.151, 0.2, 0.07], [s * 0.151, 0.3, 0.088], [s * 0.151, 0.345, 0.05], [s * 0.151, 0.347, -0.05], [s * 0.151, 0.347, -0.135]], radius: 0.0135 }, at: [0, 0, 0], rotate: [0, 0, 0] });
const builtShapes = [
    ['built desk top', slab(1.8, 0.08, 0.6, 0.1, 0.03, 0.03)],
    ['built desk body', slab(1.64, 0.44, 0.48, 0.07, 0.03, 0.03)],
    ['built chair cushion', slab(K.w, 0.07, K.d, 0.07, 0.025, 0.025)],
    ['built chair back pad', marked(part(P('extrude', { points: outline(0.3, K.h - K.back.y, 0.09), depth: K.d - K.back.front - 0.04, bevel: 0.02, bevelSize: 0.02 }, [0, (K.h + K.back.y) / 2, 0])))],
    ['built chair frame', marked(mergeGeometries([P('cylinder', { radius: 0.12, height: 0.03 }, [0, 0.015, 0]), P('cylinder', { radius: 0.02, height: 0.14 }, [0, 0.1, 0]), arm(-1), arm(1)].map(part), false))],
    ['slab at two chords of even turn', slab(1.6, 0.12, 0.6, 0.1, 0.03, 0.03, 2, 'even')],
];
const views = [20, 40, 60].flatMap((up) => Array.from({ length: 8 }, (_, i) => [up, 25 + 45 * i]));
const GUARDS = [['both guards', { cross: true, back: true }], ['no crossing guard', { cross: false, back: true }], ['no running-back guard', { cross: true, back: false }]];
const swept = GUARDS.map(() => ({ added: 0, lost: 0, far: [] }));

for (const [name, g] of [...pieces, ...builtShapes]) {
    const position = g.getAttribute('position').array, base = g.getAttribute('edgeMark').array;
    const [pxPerUnit, centre] = framed(g);
    const nexts = GUARDS.map(([, guard]) => continued(position, base, guard));
    const far = GUARDS.map(() => [0, 0]);

    for (const view of views) {
        const a = drawn(position, base, [1, 1, 1], pxPerUnit, centre, view);

        nexts.forEach((next, k) => {
            const row = compared(a, drawn(position, next, [1, 1, 1], pxPerUnit, centre, view), base);

            swept[k].added += row.added;
            swept[k].lost += row.lost;
            far[k] = [far[k][0] + row.far, Math.max(far[k][1], row.far)];
        });
    }

    far.forEach(([sum, most], k) => { if (sum > 0) swept[k].far.push([name, sum, most]); });
}

swept.forEach(({ added, lost, far }, k) => console.log(`${GUARDS[k][0]}, ${pieces.length + builtShapes.length} pieces in ${views.length} views: adds ${added}, removes ${lost}; ${far.reduce((n, f) => n + f[1], 0)} of the added lie farther than 3 px from every crease — ${far.sort((p, q) => q[1] - p[1]).map(([name, sum, most]) => `${name} ${sum} (${most} at most in a view)`).join('; ') || 'none'}`));

// 5. THE TWO GUARDS' CASES, for `ink-probe.mjs`: three flat triangles fanned round V, the end of the crease V–Q (an open
// border). The first owns the crease; the second is its flat neighbour, with its far corner P; the third closes V–P.
for (const [label, far, close] of [['a neighbour the line would cross', [-0.3, -1], [0.5, -1]], ['a neighbour that runs back along the line', [-1, 0.2], [-1, -0.5]]]) {
    const fan = [[[0, 0], [1, 0], [0, 1]], [[0, 0], [0, 1], far], [[0, 0], far, close]];
    const position = Float32Array.from(fan.flatMap((t) => t.flatMap(([x, y]) => [x, y, 0])));
    const base = edgeMarks(position, Float32Array.from(fan.flatMap((t) => t.flatMap(() => [0, 0, 1]))));
    const second = (marks) => Array.from(marks.slice(9, 18), (m) => +m.toFixed(3)).join(' ');

    console.log(`${label} (P ${far}): the neighbour's marks today ${second(base)}; ${GUARDS.map(([name, guard]) => `${name} ${second(continued(position, base, guard))}`).join('; ')}`);
}
```

**Run 2026-12-30, extracted from this document:**

```
desk top, as the plan draws it, marked as today: 5.5 % of 3126 points without a line; width 0.2 px at the thinnest tenth, 1.0 px at the middle
desk top, authoring only: the bevel 2.5 times as deep as wide (the crease at the top face's rim): 15.9 % of 2608 points without a line; width 0.0 px at the thinnest tenth, 0.4 px at the middle
desk top, authoring only: one bevel segment (a chamfer, two creases): 3.2 % of 4656 points without a line; width 0.2 px at the thinnest tenth, 2.2 px at the middle
desk top, as the plan draws it, with the candidate rule: 0.0 % of 3126 points without a line; width 1.0 px at the thinnest tenth, 1.4 px at the middle
cushion, as the plan draws it, marked as today: 0.7 % of 3094 points without a line; width 0.8 px at the thinnest tenth, 1.8 px at the middle
cushion, authoring only: the bevel 2.5 times as deep as wide (the crease at the top face's rim): 11.1 % of 2740 points without a line; width 0.0 px at the thinnest tenth, 1.6 px at the middle
cushion, authoring only: one bevel segment (a chamfer, two creases): 1.2 % of 5238 points without a line; width 1.0 px at the thinnest tenth, 2.2 px at the middle
cushion, as the plan draws it, with the candidate rule: 0.0 % of 3094 points without a line; width 1.4 px at the thinnest tenth, 1.8 px at the middle
house water-cooler: 8 added pixels farther than 3 px from every crease
23 pieces the floor inks today, 7820 triangles: 147452 inked pixels as marked today; the rule adds 1547, removes 0; 8 of the added lie farther than 3 px from every crease; marking them as today took 95 ms and the rule 107 ms more
slab, 4 chords a corner, their joints on the arc: 236 triangles; its outline turns 22.5° at its sharpest joint; crease edges 0 upright on its side, 0 across its bevels, 40 along its outline; with the rule, 0.0 % of 3126 points without a line; width 1.0 px at the thinnest tenth, 1.4 px at the middle
slab, 3 chords, on the arc: 188 triangles; its outline turns 30.0° at its sharpest joint; crease edges 0 upright on its side, 0 across its bevels, 32 along its outline; with the rule, 0.0 % of 3104 points without a line; width 1.0 px at the thinnest tenth, 1.4 px at the middle
slab, 2 chords, on the arc: 140 triangles; its outline turns 45.0° at its sharpest joint; crease edges 4 upright on its side, 8 across its bevels, 24 along its outline; with the rule, 0.0 % of 3118 points without a line; width 1.0 px at the thinnest tenth, 1.4 px at the middle
slab, 2 chords of even turn: 140 triangles; its outline turns 30.0° at its sharpest joint; crease edges 0 upright on its side, 0 across its bevels, 24 along its outline; with the rule, 0.0 % of 3056 points without a line; width 1.0 px at the thinnest tenth, 1.4 px at the middle
both guards, 29 pieces in 24 views: adds 92604, removes 0; 1146 of the added lie farther than 3 px from every crease — kit chair 769 (80 at most in a view); built chair frame 128 (25 at most in a view); house water-cooler 96 (22 at most in a view); built chair back pad 92 (10 at most in a view); built chair cushion 32 (3 at most in a view); kit bookcase 8 (3 at most in a view); kit monitorFrame 8 (4 at most in a view); house pet-bed 4 (3 at most in a view); kit snack-table 3 (2 at most in a view); kit plant 2 (1 at most in a view); kit snack-table-low 2 (1 at most in a view); slab at two chords of even turn 2 (1 at most in a view)
no crossing guard, 29 pieces in 24 views: adds 99899, removes 0; 3233 of the added lie farther than 3 px from every crease — kit coat-rack 1026 (109 at most in a view); kit bookcase 868 (121 at most in a view); kit chair 769 (80 at most in a view); kit snack-table 136 (19 at most in a view); built chair frame 128 (25 at most in a view); house water-cooler 96 (22 at most in a view); built chair back pad 92 (10 at most in a view); built chair cushion 32 (3 at most in a view); kit desk 29 (11 at most in a view); kit monitorFrame 27 (4 at most in a view); kit snack-table-low 22 (3 at most in a view); house pet-bed 4 (3 at most in a view); kit plant 2 (1 at most in a view); slab at two chords of even turn 2 (1 at most in a view)
no running-back guard, 29 pieces in 24 views: adds 147976, removes 0; 25620 of the added lie farther than 3 px from every crease — kit sideTable 10488 (582 at most in a view); kit armchair 9564 (559 at most in a view); kit bookcase 2890 (371 at most in a view); kit chair 1087 (97 at most in a view); kit coat-rack 631 (58 at most in a view); kit snack-table 314 (28 at most in a view); built chair frame 128 (25 at most in a view); kit snack-table-low 126 (14 at most in a view); kit monitorFrame 100 (33 at most in a view); house water-cooler 96 (22 at most in a view); built chair back pad 92 (10 at most in a view); kit desk 45 (11 at most in a view); built chair cushion 32 (3 at most in a view); kit book-pile 12 (5 at most in a view); kit floor-lamp 4 (1 at most in a view); house pet-bed 4 (3 at most in a view); kit deskProps 3 (2 at most in a view); kit plant 2 (1 at most in a view); slab at two chords of even turn 2 (1 at most in a view)
a neighbour the line would cross (P -0.3,-1): the neighbour's marks today 1 1 1 0 1 1 0 1 1; both guards 1 1 1 0 1 1 0 1 1; no crossing guard 1 0 1 0 1 1 0 1 1; no running-back guard 1 1 1 0 1 1 0 1 1
a neighbour that runs back along the line (P -1,0.2): the neighbour's marks today 1 1 1 0 1 1 0 1 1; both guards 1 0 1 0 1 1 0 0.7 1; no crossing guard 1 0 1 0 1 1 0 0.7 1; no running-back guard 1 0 0 0 1 1 0 0.2 0.7
```

The two times move with the host's load: earlier runs printed 87, 113 and 117 ms for today's marking and 104, 147
and 129 ms for the rule.
