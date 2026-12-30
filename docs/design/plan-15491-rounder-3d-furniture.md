# Plan — rounder furniture on the 3-D floor, the desk and the chair first (card#15491)

**Status:** a design and a build plan. Nothing is built. It answers the operator's choice of 2026-12-23 on
card#15491 (comment 22957): *"Rounder 3D furniture: YES (large; design first)."* The card's rule holds for every
slice below: proposals come with before-and-after pictures, and nothing ships until the operator picks it.

**Scope:** the furniture of the 3-D floor (`/floor/{floor}/3d`). Five pull requests at most, the first the desk and
the chair. No change to the 2-D floor, to a floor map, to the theme registry's kinds, to the server, or to what the
asset gate accepts.

Citations are `path:line` at commit `470a9ed6` (`origin/dev` when this branch was cut). A line number is a pointer:
the named function, constant or section is the claim. Code under `server/` is written from the repository root.

Every figure marked **measured** was read on the development host on 2026-12-30, with the command beside it. The
budget figures come from the repository's own browser row; the prototype's figures come from the program in
[Appendix A](#appendix-a--the-prototype-and-how-to-re-measure-it), which builds two candidate pieces with the
shipped geometry code. Figures marked **estimate** are not measured.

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
  Both keep the thin inked line the furniture has today, now following rounded edges. Colours stay each theme's
  own, by day and at night.
- **What stays.** Where everything stands, how each character sits and sleeps at its desk, the 2-D floor, the
  maps, and every colour a theme owns. The new desk and chair fill exactly the boxes the old ones did.
- **What it costs.** On the fullest floor the page can draw, the desk and chair add about 5,700 triangles to
  117,772 today, against a limit of 150,000, and remove one draw call. Rounding every other piece as well is
  estimated to bring the total to about 136,000, which is why each later step has a stop rule
  ([§ 6](#6-budgets)).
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
every vertex of the file must lie inside the four boxes (its `chair` leg, lines 133-173).

**A chair is stretched a great deal.** **Measured** in the prototype scene with the shipped `seatFit()`: fitted
round a fox a chair is 0.72 units wide, round a pumpkin 0.96 wide and 1.06 tall, while its depth stays 0.39. A
desk's empty chair is about 0.54 wide — computed, not measured ([§ 14](#14-what-was-validated-and-what-was-not)).
One model serves every width because `fitted()` scales it.

## 3. The chosen shape

### 3.1 A built model takes a kit file's place

**The kind map gains a fourth disposition, `BUILT`.** A kind listed there has no file. Its model is a part list in
a new first-party module, `resources/floor/models/house/models.js`, with a **material name** on each part where a
theme's part carries a colour, and a declared box. `furniture.js` turns that part list into the same thing a
loaded file becomes — a box and one marked geometry for each material — and from there the code path is the kit's:
`fitted()` to the placement's box, the colour from `PAINT` for the floor's theme, the desk's lighting on each
instance, the inked edges, the glow where a material is named in `LOOK.glow.lit`, the footprint under it.

That is the one change upstream of everything else. A built model is a file that happens to be generated, so:

- **Both themes are covered at once.** `PAINT` already maps each material to a palette path for every theme.
- **A dimmed desk dims its desk and chair**, because the kit path gives every instance at a desk its lighting.
- **One model serves every chair width**, so chairs cost the same draw calls on a floor of six different species.
- **Seating is untouched**, because the model is authored inside the boxes the kind has today
  ([§ 3.4](#34-the-chair)).
- **A built model cannot fail to load after the page has its art modules**, and never stands as a waiting box.

The models module is loaded by the asset route beside the kind map. If that one module cannot be loaded, each
`BUILT` kind is reported exactly as a kit file that failed is today: under the scenery asset of each piece, or the
furniture set of each desk (`FLOOR.md` § 9 F14, § 10.6 item 8), and the desk draws its placeholder.

The geometry is built once for each kind when it is first stood, and kept until the furniture is disposed of, as
a parsed file is. The couch is the exception named in [§ 4](#4-the-pieces-after-slice-1).

### 3.2 What "rounder" is, as rules

Every built piece follows these rules. They are what a reviewer checks a new piece against.

1. **A slab is an extruded rounded rectangle with a bevelled edge.** Desk tops, desk bodies, seat cushions, back
   pads, couch bases, table tops and shelves are the existing `extrude` shape
   (`floor3d/part-geometry.js:49-53`): an outline of straight runs and quarter-circle corners, four segments a
   corner, extruded and bevelled on both faces. **No new geometry primitive is needed.**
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
5. **The inked line stays, and follows the rounding.** A bevel is two segments at a seat's detail
   (`part-geometry.js:37`), so it has a 45° step in its middle, over
   the edge rule's 40° (`FLOOR.md` § 12, *Floor 3-D furniture edge*), so every rounded edge carries one thin line
   along it, and a box-shaped detail keeps its corner lines. The rim highlight follows as today.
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
reads them. In the record's units (0.335 across, 0.608 tall, 0.314 deep; seat top at 0.2335; back pad from 0.36
up, 0.062 thick; each arm 0.0326 wide, its top at 0.364):

| Part | Shape | Size and place | Material |
|---|---|---|---|
| foot | cylinder | radius 0.12, 0.03 tall, on the floor | `frame` |
| post | cylinder | radius 0.02, from the foot to under the cushion | `frame` |
| seat cushion | extruded rounded rectangle | the box's whole plan, 0.07 thick, plan corners 0.07, bevel 0.025, its upper face at the seat's top | `cushion` |
| back pad | extruded rounded rectangle, upright | 0.30 across, from 0.36 to the box's top, plan corners 0.09, bevel 0.02, filling the pad's 0.062 depth | `cushion` |
| two arms | tube | radius 0.0135, rising from the cushion's side, running back along the arm's top line into the pad's depth | `frame` |

**Measured** (Appendix A): 872 triangles in 2 materials, against 588 triangles in 3 primitives today; no vertex
outside the four boxes `chairSolids()` gives; the cushion's top at the seat's top.

**The build authors it at the size a desk's own chair stands**, not at the record's raw size: the box of
`chairAt()` for a desk's default seat, with every plane at the record's fraction of it. An empty chair is then
drawn unstretched, and a chair fitted round a body stretches from there — up to about 1.8 times across for the
widest body measured. Circles become ovals on a wide sitter's chair; the kit's chair is stretched the same way
today.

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

## 4. The pieces after slice 1

Each follows [§ 3.2](#32-what-rounder-is-as-rules). The detail of each is settled in its own slice against its own
pictures; what is fixed here is the shape of each and the record it must keep.

| Slice | Kinds | The shape | What it must keep |
|---|---|---|---|
| 2 | couch (`sideTable`), `armchair`, `cushion` | a rounded base slab on four round feet; an arm at each end, a cylinder lying front to back; a rounded back slab; one bevelled seat cushion for each seat; the armchair the same family with one cushion; the loose cushion one bevelled pad | the `COUCH` record (`floor-world.js:87`): seat height, the arms' inner faces, the seat's depth. Interns sit at `COUCH_SEAT_Y` (line 97) |
| 3 | desk lamp (`deskProps`), `floor-lamp`, `monitorFrame` | lamps: a lathed shade on a cylinder stem and a round foot; the monitor: a bevelled rounded shell on a round stand | the material name `lamp`, so `deskProps/lamp` and `floor-lamp/lamp` still glow; `ON_DESK_DEPTH` (`furniture-placements.js:50`); the monitor's screen face, which `floor3d/monitor-screen.js` lays the screen on; the material `metalDark` for the monitor's back |
| 4 | `bookcase`, `snack-table`, `snack-table-low`, `coat-rack`, `plant`, `book-pile` | bevelled rounded slabs for shelves and table tops, cylinders for legs and the rack's post, a lathed pot, lathed leaves | a snack table's top at the height and depth its dressing gives (`furniture-placements.js:89-96`) |
| 5 | none | the kit's file path is removed from `furniture.js` once `FILES` is empty | — |

**The couch is built for its length.** Today one file is lengthened by moving every vertex right of the seat's
middle (`furniture.js:225`, `lengthened()`), which cannot repeat a cushion. The couch's model is therefore a
function of its length, one geometry for each length a floor stands — the same count of geometries and draw calls
as today (`shapesOf()`, line 497).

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
  `floor3d/furniture.js` alone. Nothing the 2-D floor runs reads it.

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
| `.glb` transfer | about 0.101 MB in 12 files | less 15,048 and 39,016 bytes |
| Texture memory | unchanged | no texture is added |

**After every slice — estimate, not measured.** With the caps below: slice 2 about + 7,700 (twelve couches on
the cap floor), slice 3 about + 3,000, slice 4 about + 2,000, a total near 136,000, nine tenths of the budget.

**Frame time.** The existing checks hold no frame-time figure. § 6 says main-thread work per render is *"printed,
not asserted"*, and the `budget` row's output above prints none; frame rate is *"a device reading"*, never read by
CI. What this change adds to a frame is triangles and nothing else: no draw call, no texture, no material, no
shader change. What it adds once, when a kind is first stood, is building and marking its geometry: **measured**
under node on the loaded host, 23 to 50 ms a model on the first call and 8 to 11 ms once warm, against a fetch and
a parse of a file today. The `first` row prints the first drawn scene in milliseconds; slice 1 records it before
and after.

**How the build measures it, and the caps.**

1. `tools/floor-models/selftest.mjs` builds each `BUILT` model with the shipped geometry code and asserts, exactly
   and without a browser: **at most 1,000 triangles** for a piece stood once a desk or once a floor, **at most
   700** for a couch at four seats, and **at most three materials**.
2. `floor3d.browser.mjs --row budget` asserts the terms and totals as today, with `k` read as the most primitives
   a kit file carries or materials a built model carries, whichever is more.

**The stop condition.** If the cap floor's triangle total after a slice is over **135,000**, or any model is over
its cap, the builder stops and reports before the next slice. The answer is then a coarser piece — fewer corner
segments, a `box` where a detail is small — never a raised budget: raising 150,000 is an amendment to § 6 that
needs a frame-rate reading on a real laptop, which no slice here takes.

## 7. The slices

One pull request each. Each ends at the picture gate of [§ 10](#10-how-the-operator-sees-it-before-the-merge).

### Slice 1 — the mechanism, the desk and the chair

| File | What changes |
|---|---|
| `resources/floor/models/house/models.js` (new) | the desk's and the chair's part lists and boxes, as data: pure, no Three, no colour |
| `resources/floor/models/kenney-furniture-kit/map.js` | `BUILT` added, holding `desk` and `chair`; both leave `FILES`; `PAINT`'s two rows re-keyed to the models' materials ([§ 3.5](#35-colours-by-theme-by-day-and-at-night)) |
| `resources/floor/models/kenney-furniture-kit/desk.glb`, `chairDesk.glb` | deleted: the selftest allows no file beside the map that no kind names (`tools/floor-models/selftest.mjs:178`) |
| `server/public/js/floor3d/furniture.js` | the models module loaded with the kind map; a `BUILT` kind's model made from its part list and stood by the code that stands a file's; the empty kind map gains `BUILT` |
| `server/public/js/floor/floor-world.js` | the `CHAIR` record's comment: it is the built chair's record. **No value changes** |
| `tools/floor-models/sheet3d.browser.mjs` (new) | the furniture sheet ([§ 10](#10-how-the-operator-sees-it-before-the-merge)) |
| tests, probes and the browser tool | [§ 8](#8-tests-and-checks-each-able-to-fail) |
| documents | [§ 9](#9-the-documents-each-slice-makes-wrong) |

**What stays.** `floor3d/part-geometry.js` (no new shape), `ink.js`, `desk-light.js`, `seat-fit.js`,
`furniture-placements.js`, every theme module, the theme registry, the other twelve files.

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

- **Slice 2** replaces `lengthened()` with the couch's length-built model, and moves `floor-world-probe.mjs`'s
  measure of the couch from the file to the model.
- **Slice 3** moves `seated-body-probe.mjs`'s measure of `ON_DESK_DEPTH` and `floor-world-probe.mjs`'s `screens`
  leg from the files to the models.
- **Slice 4** leaves `DRESSED` as it is: a dressed kind's built table is fitted to its dressing's top and depth
  exactly as the kit's is.

The 2-D floor and the maps are unaffected in each, for the reasons given for slice 1.

### Slice 5 — the file path retired

Only if slice 4 emptied `FILES`. It removes from `furniture.js` what nothing can then reach: the loader, the
requests, the boxes that stand for a waiting file, and the report of a failed file. The kind map moves out of the
kit's directory. The `.glb` question of [§ 4](#4-the-pieces-after-slice-1) is asked before it is built.

## 8. Tests and checks, each able to fail

Each row names the planted defect that turns it red. The builder sees each red once, then removes the plant.

| # | Check | What it holds | The plant that reds it |
|---|---|---|---|
| 1 | `tools/floor-models/selftest.mjs`, `totality` leg | every kind is in exactly one of `FILES`, `BUILT`, `PIECE3D`, `MISSING` | `desk` left in `FILES` as well as `BUILT`; `chair` in neither |
| 2 | the same, `files` leg (unchanged) | no `.glb` beside the map that no kind names | `desk.glb` put back |
| 3 | the same, new `built` leg | every `BUILT` kind has a model; no vertex outside the declared box; the triangle and material caps of [§ 6](#6-budgets) | `chair` listed with no model; a knob moved 0.05 past the box; the corner segments raised from 4 to 16 |
| 4 | `seated-body-probe.mjs`, `chair` leg (`ASeatedCharacterIsClearOfItsFurnitureTest`) | the `CHAIR` record is the built chair's: its box the model's, every vertex inside the four boxes, the cushion's top at the seat's top | the arms' radius doubled; the cushion lowered 0.02 |
| 5 | the same, new `desk` leg | the built desk's highest point is the slab's top, and its top's bevel is at most `REST` | the top lowered 0.02; the bevel raised to 0.05 |
| 6 | `desk-light-probe.mjs`, `furniture` leg, strengthened (`TheThreeDFloorDimsADegradedDeskTest`) | at every desk, each placement stood there — desk, chair, monitor, lamp, couches — is one lit instance. Today the leg asks only that every lit instance carries its desk's figures and that each desk has one, which the monitor alone satisfies | the built model stood without its placements' lighting |
| 7 | `furniture-first-probe.mjs` (`TheThreeDFloorIsFurnishedFromItsFirstFrameTest`) | a built kind is drawn on the first stand, with no request; a file that fails is still reported — its failing file moved from the chair's to the monitor's | the built kinds stood only after the first file answers |
| 8 | `ink-probe.mjs`, `furniture` leg (unchanged) | every stood mesh is marked and inked | a built geometry left unmarked |
| 9 | `tools/floor-models/selftest.mjs`, `paint` leg, widened to `BUILT` kinds | `PAINT` names exactly the materials each file or model carries, each mapped to a colour of every theme's `PALETTE` | a part given a material `PAINT` lacks; `body`'s path misspelt for `cottage` |
| 10 | `bin/asset-provenance.py` | `models.js` has its manifest row and hash; the two deleted files have none | the row left out |
| 11 | `TheArtRouteServesOnlyWhatTheGatesJudgedTest` | the asset route serves `models.js` | — the existing rule: an unlisted file is refused |
| 12 | `floor3d.browser.mjs --row budget` | [§ 6](#6-budgets), term by term | the row's own plants. Its plant *a 3 MB file added to the kind map* is anchored on the desk's `FILES` line (line 1577) and goes stale: it is re-anchored on another kind's line and seen red |

**Browser rows, run one at a time.** Every row below starts a browser, so each runs alone under the host's lock,
one command a lock hold, never two at once and never in a loop inside the lock:

- `--row budget`, then `--row budget --selftest` once, for the re-anchored plant;
- `--row look --out <dir>`: the ground shade's furniture population, and the pictures;
- `--row lighting`: a dimmed desk dims its built desk and chair;
- `--row ink`: every furniture mesh marked and inked at a pixel ratio of 2;
- `--row furnished`: no body stands on bare floor while files answer late;
- `--row face`: the first desk's face still shows its ink, seen close from the front and above;
- `--row still --row no-webgl --selftest`: CI's own smoke, whose *requested once each* now counts two files fewer;
- `--row first`, before and after, for the printed first-scene time.

The PHP classes of rows 4, 6, 7 and 8 are whole floor test classes and run under the same lock, one at a time.
The full PHP suite and the full browser suite are CI's.

**Slices 2 to 4** repeat rows 1, 3, 8, 9, 10 and 12 for their kinds, and add: slice 2, `floor-world-probe.mjs`'s
`seating` leg held to the couch's model (plant: an arm 0.02 into the seat); slice 3, `glow-probe.mjs` (plant: the
shade's material renamed, so it no longer glows) and the `screens` leg (plant: the screen face moved 0.01 off the
shell); slice 4, `snack-dressing-probe.mjs` (plant: the table's top 0.03 under its dressing).

## 9. The documents each slice makes wrong

**Slice 1.**

| Document | Where | What becomes wrong |
|---|---|---|
| `docs/design/FLOOR.md` | § 10.6 item 1 (line 8962 on) | the theme API paragraph names two sources for a 3-D piece, the kit and `piece3d`; a third, the built models, is added |
| | § 10.6 item 8 (line 9136 on) | *"a furniture-kit file it cannot fetch or parse"* — the models module joins what can fail |
| | § 12, *Floor 3-D furniture edge* (line 13474) | its reason cites the kit's chamfers and lamps only; a built piece's two-segment bevel, 45° at its middle, is why a rounded edge carries a line |
| | § 13 row 119 (line 13775) and § 14 item 49 (line 15267) | *"the furniture from Kenney's Furniture Kit (CC0) recoloured per theme"* — amended, with the operator's choice of 2026-12-23 as its reason: built in code where a built model exists, the kit's for the rest |
| | Appendix B | a new row for the slice, as every built slice has |
| `docs/design/plan-13033-stage2-3d-floor.md` | § 3.4, the scenery bullet (line 398 on) | the desk set *"come from the Kenney kit"* |
| | § 6, the draw-call row (line 827) | `k` is *"read off the loaded files"*; and the triangle row's *"a desk set ≤ 2,000"* |
| | § 16.2 and § 16.4 | *"the kit chair measured as `CHAIR`"* and *"furniture measured off the kit's files"* |
| `docs/ATTRIBUTION.md` | the manifest | two rows removed, one added, `map.js`'s hash refreshed |
| `server/public/js/floor3d/furniture.js`, `floor/floor-world.js`, `map.js` | header comments | each describes the kit as the only source of a desk and a chair |
| `docs/changelog.d/` | the card's note | a note of what a person now sees |

**Slices 2 to 4** repeat the `ATTRIBUTION.md`, changelog and Appendix B rows, and: slice 2, `floor-world.js`'s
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

1. **The furniture sheet** — `node tools/floor-models/sheet3d.browser.mjs --out <dir>`, the tool slice 1 adds, in
   the shape of the character sheet (`tools/characters/sheet3d.browser.mjs`). One desk with its chair, monitor
   and lamp and a seated character, on a plain floor under the floor's own light and edge rules. For each theme
   (`studio`, `cottage`) and each of day and night, two rows — today's pieces and the new — in three views: from
   the entry at the floor's home tilt, close from the room's side, and from the sitter's side. One more sheet
   shows the new chair fitted round four bodies of different build. Five sheets. The *today* rows are drawn from
   the pull request's base commit by the same tool.
2. **The whole floor** — `node tools/design/floor3d.browser.mjs --row look --out <dir>`, run once on the base
   commit and once on the head: the cap floor at 12:00 and at 23:00, each from the entry, close to a desk, and
   turned to the sitters' side, at 1,400 × 1,000. Six before-and-after pairs in the house theme. The row gains a
   `--theme` argument for its pictures, which serves the same floor with its theme set to `cottage`; four more
   pairs, entry and close, day and night. The review of 2026-12-24 on card#15491 left *"a drawn cottage-theme
   scene"* unchecked; these are the first.
3. **The real floor, before** — the sandbox's own 3-D floor at the entry and close to one desk, by the seat's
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

- **A. Rounded, with the thin inked line kept.** The desk's top has round corners and a moulded edge with a line
  along it; the cushions are rounded pads with a line round them. Example: the prototype sheet's rows marked
  *proposed*, in both themes. This is what this plan builds.
- **B. Soft, with no lines inside a piece.** Every edge melts into the next, like the characters' bodies, and only
  the outer outline is drawn. Example: the prototype sheet's row marked *proposed (rounded)*. It costs about 70 %
  more triangles on the desk, a new geometry primitive, and a change to the edge shader to stop thin rounded rims
  breaking into dotted lines; slice 1 is re-planned.
- **C. Keep today's furniture.** Example: the rows marked *today*. The item is closed.

**Recommendation: A.** It matches the 2-D floor's own desk and couch, which are rounded and outlined; it needs no
new primitive; and its cost is measured.

**Question 2 — how far should the rounding go after the desk and chair?**

- **A. Everything.** Couch, armchair and cushion; then lamps and monitor; then bookcase, tables, coat rack, plant
  and books. Example: a room where the bookcase by the wall is as rounded as the desk beside it. Four more pull
  requests, an estimated 136,000 triangles of 150,000 on the fullest floor.
- **B. Only what stands beside a character.** Couch, armchair, cushion, lamps and monitor; the bookcase, tables,
  coat rack, plant and books stay the kit's. Example: rounded desks and couches, with a square-shelved bookcase
  against the wall. Two more pull requests, an estimated 134,000 triangles.
- **C. Stop after the desk and chair.** Example: a rounded desk and chair next to today's square couch.

**Recommendation: A, in that order, each step with its own pictures.** A room of mixed rounded and square pieces
is the same mismatch moved. The stop rule of [§ 6](#6-budgets) holds the cost.

## 12. What could falsify it, and what is not defended

| Hazard | What would show it | The check |
|---|---|---|
| A body touches the new chair or desk | a point of a seated body inside a mesh | by construction it cannot: every vertex is inside the boxes seating already clears, and rows 3 to 5 of [§ 8](#8-tests-and-checks-each-able-to-fail) hold the meshes to the boxes |
| A character floats over its seat or its desk | the cushion's or the desk's top lower than the record | rows 4 and 5 |
| A dimmed desk's furniture stays bright | a built instance without its desk's lighting | row 6, and `--row lighting` |
| The triangle budget is spent before the last piece | the cap floor's total | row 12 and the stop rule |
| The rounded edge's line reads as too busy | the eye, on the pictures | the picture gate. The prototype shows the line round a cushion's corners broken into short dashes, like stitching; whether that is charm or noise is the operator's to judge |
| A wide sitter's chair looks stretched | the eye, on the bodies sheet | the picture gate; the kit's chair is stretched alike today |

**Not defended.**

- **A theme with its own furniture shapes.** Both shipped themes share one shape and differ in paint, as with the
  kit. A theme that wants its own desk is a later design.
- **A chair colour for each desk.** The 2-D floor's themes carry six chair colours; the 3-D chair is one colour a
  theme today and stays so.
- **Frame rate on a device.** No slice measures it; § 6 of the stage-2 plan owns that reading.
- **The models module failing while the kind map loads.** It is reported as a failed file is; it is not retried.
- **Authored floors past the cap.** § 6's own position.

## 13. Conditions that cross a boundary

No hop between repositories or seats is added. Inside this repository two modules must agree, and each condition
is checked from one side:

- **`models.js` and the `CHAIR`, `COUCH` and `ON_DESK_DEPTH` records.** The records declare the boxes; the probes
  check each model against its record. Neither the model nor the record can be changed alone without a red probe.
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
  chair's triangles, materials, crease edges, box containment and build time.
- A prototype scene in headless Chromium — one desk, its chair, the kit's monitor and lamp, and a seated character
  placed by the shipped `seatFit()`, in the floor's light, toon ramp and edge shader — for today's pieces, the
  chosen look and the rejected soft look; in both themes; by day and at night; with six species. The pictures are
  kept with the card's option pictures, outside the repository.

**Not validated.**

- **The whole floor with built pieces.** The prototype is one desk on a flat-coloured floor: no rug, wall, couch,
  ground shade, label or second desk, at a pixel ratio of 1.
- **The desk's lighting, the footprint and the placeholder with a built model.** Argued from the code path, not
  run.
- **`seated-body-probe.mjs` against the built chair.** Its seated legs read boxes that do not change; they were
  not run.
- **Every later slice's figures.** No couch, lamp, monitor or standing piece was modelled; their triangle counts
  are estimates.
- **The chair authored at a desk's own chair size.** The prototype is in the record's raw units; the 0.54 width of
  an empty chair is computed from an assumed 2-D chair width, not read from a built world.
- **The cause of the dashes on a cushion's line.** Seen in the pictures; presumed to be the bevel's middle crease
  meeting the corner segments; not analysed.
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
([§ 3.4](#34-the-chair)). Save it to a file outside the repository and run it from the repository root with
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

function read(name, model, solids) {
    const t0 = performance.now();
    const meshes = built(model);
    const ms = performance.now() - t0;
    let triangles = 0, creases = 0, outside = 0, top = -Infinity;

    for (const { geometry } of meshes) {
        const at = geometry.getAttribute('position'), mark = geometry.getAttribute('edgeMark').array;

        triangles += at.count / 3;
        for (let t = 0; t < mark.length; t += 9) for (let k = 0; k < 3; k++) if (mark[t + k] !== 1 || mark[t + 3 + k] !== 1 || mark[t + 6 + k] !== 1) creases++;
        for (let i = 0; i < at.count; i++) {
            const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];

            top = Math.max(top, y);
            if (!solids.some((b) => x >= b.min.x - 1e-6 && x <= b.max.x + 1e-6 && y >= b.min.y - 1e-6 && y <= b.max.y + 1e-6 && z >= b.min.z - 1e-6 && z <= b.max.z + 1e-6)) outside++;
        }
    }

    console.log(`${name}: ${triangles} triangles in ${meshes.length} materials (${meshes.map((m) => m.material).join(', ')}); ${creases} crease edges; ${outside} vertices outside its boxes; highest point ${top.toFixed(4)} (box top ${model.box.max.y.toFixed(4)}); built and marked in ${ms.toFixed(1)} ms`);
}

read('desk', DESK, [DESK.box]);
read('chair', CHAIR, Object.values(W.chairSolids({ at: { x: 0, y: 0, z: 0 }, w: K.w, h: K.h, d: K.d })));
```

**Run 2026-12-30, extracted from this document:**

```
desk: 864 triangles in 3 materials (top, body, knob); 304 crease edges; 0 vertices outside its boxes; highest point 0.5472 (box top 0.5472); built and marked in 36.2 ms
chair: 872 triangles in 2 materials (frame, cushion); 344 crease edges; 0 vertices outside its boxes; highest point 0.6076 (box top 0.6076); built and marked in 23.2 ms
```

The times are a first call under node on a loaded host and move with its load: an earlier run printed 49.6 and
33.9 ms. A second call of the same build in one process measured 8 to 11 ms.

The rejected soft look, built the same way from a rounded-box primitive written for the prototype, measured 1,472
triangles for the desk and 24 crease edges against 304: almost no line is drawn inside the piece, which is the
look, and the dotted outline was seen where its thin rims meet the view's edge.
