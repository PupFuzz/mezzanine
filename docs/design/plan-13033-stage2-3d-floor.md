# card#13033 — design and build plan, stage 2: the floor in full 3-D

**What this file is.** The design and the build plan for stage 2 of card#13033, in the shape `plan-13033-3d-view.md`
and `plan-13117-seat-identity.md` set: written for the coders who implement its slices and the reviewer who attacks
it. It owns the *derivation*, the *sequence* and the *acceptance list as observables*; it owns no rule. Every rule
lives in `FLOOR.md`, which revision 2 amends where the 3-D floor touches a ruling: § 1.2's library row, § 4.4's
route table, § 4.5's camera bullet, § 6.3's timer bullet, § 10.1's clause 1, § 10.4's projection bullet (its
stage-2 paragraph), § 10.6's theme model, § 12's two *Floor 3-D* rows, § 13 row 119 and § 14 item 49. A reader who
finds the two disagreeing trusts `FLOOR.md` and fixes this file.

**Why a file of its own and not a stage-2 part of `plan-13033-3d-view.md`.** That plan is history from § 1 to § 10
(stage 1 has shipped: slices 1–4, PRs #457, #458, #460, #461, `git log --oneline dev | grep 'card#13033'`), and its
§ 11 outline and § 9 stage gate are what the ruling below REPLACES. A second half appended to a 1,600-line document
whose first half it contradicts in its premise (billboards within a band) would make every reader resolve which
half holds; a file whose header says what it supersedes does not. `plan-13033-3d-view.md` § 11 is left as the
record it is, with one line pointing here.

**The ruling this file is built on — the operator, 2026-11-11, on the stage gate (card#13033 comment 17048;
`kbcard comments --task 13033`), quoted exactly:** *"I want full 3D models that allow you to move around in the
floor to view from any angle above the floor"*. So stage 2 is real 3-D models — characters of every species,
furniture, the room and its architecture — with a camera that moves within a floor, looks from any heading, and
looks from any elevation between just above the floor plane and straight down, and never goes below the floor. It
supersedes `plan-13033-3d-view.md` § 11's billboard outline, its 15°–55° elevation band and § 13 ruling 5's two gate
questions (both answered by this one sentence: billboards no, free elevation yes), and it replaces the 2026-10-03
3/4 top-down oblique ruling (`FLOOR.md` § 13 row 49) for the floor view.

**Two further rulings of the same day — the operator's words as the seat recorded them on the card (comment 17050),
quoted exactly from that record:**

1. *"in designing this, you should use any open source 3D rendering libaries available to not reinvent the wheel"*
   — prefer an existing open-source library wherever one fits, the Three.js ecosystem and its add-ons first; name
   each, its licence as read at its source, and how it loads under the site's rules (plain ES modules, no build
   framework, a pinned exact version); *build it ourselves* is the exception and is justified each time; where a
   library supplies what today's code builds by hand, say so. § 2.1 and § 5 are where this lands.
2. *"Eventually I want height and depth built into the building view too"* — the stage-1 building view's slabs
   eventually become real floors in a building volume. Not the first slice; the floor model is designed so the
   building view reuses it (§ 3.1's one world, § 9 slice 8).

**Revision 2 (2026-11-11) records the operator's answers to revision 1's three questions and folds the design
review of `121fd05d`.** The answers, quoted exactly from the card: *"Q1. A"* (comment 17077) and *"Q2. A / Q3. A"*
(comment 17079) — characters code-built, furniture from Kenney's Furniture Kit, the room first-party; orbit + pan +
zoom with right-drag panning; `/floor/{key}/3d` beside the 2-D page first. § 13 records them as answered and § 11's
replacing amendments are applied to `FLOOR.md` in this revision, except where § 11 says otherwise. The review's
dispositions: **B1** — walls and the band are never colliders, and nothing else is either (§ 3.7); with no collision
left, `OrbitControls` from the already-vendored package does the whole job and **replaces `camera-controls`** (§ 2.1,
no new dependency); **B2** — the entry pose is set from the spherical figures directly (`camera-controls`'s
`fitToBox()` snaps to an axis view, its dist file's `roundToStep(…, PI_HALF)` at lines 1628–1630, which is why
revision 1's entry would have come in from straight ahead or straight above) and the browser leg asserts the 50°
entry polar (§ 3.6, § 8 item 5); **M1** — *the cap* is defined, the draw-call budget re-derived with the interns
counted, rigid skinning chosen to fit it, every budget row given a plant or dropped (§ 6, § 12 item 4); **M2** —
the frame loop, its stop condition, the mixer's time and `startAt`, one pose encoding (§ 3.5; `FLOOR.md` § 6.3
amended); **M3** — the keyboard reaches rotation and tilt, a seat ruling and an adapter (§ 3.6, § 12 item 3); **M4**
— the sitter's side pinned from the 2026-10-06 ruling, the monitor's and the lid's orientation put to the operator
as Q4 and answered the same day (comment 17086: each faces its user, and the status floats as a camera-facing label
— § 3.4, § 3.9, § 13); **M5** — a Gate 2 clause for `.glb`, served through `/art` (§ 3.2, § 4); **M6**
— the floor page's wiring hoisted into `floor/floor-page.js` with the renderer a parameter (§ 4); **M7** — one
species data set read by both generators, no parallel recipe table (§ 3.3); and the minors where they stand.

**Standing constraints, each read from its owner:** cute, whimsical, high-resolution (`FLOOR.md` § 10.4's first
bullet); Three.js is the library, plain ES modules, no React, no build framework (`FLOOR.md` § 1.2's library row, § 13
row 118); decision logic in node-testable modules with no DOM, only the renderer touching WebGL (`lobby/lobby-model.js`'s
rule, restated in every renderer's header); every asset a provenance row from the closed allowlist — `CC0-1.0`,
`ISC`, `MIT` — (`docs/ATTRIBUTION.md`, `bin/asset-provenance.py`); no private information in the public repository;
MariaDB only; no root.

**Revision 3 (2026-11-11) folds design review round 2 of `686694c7` under the coordinating seat's rule for the round:
round 2 refuted library-API detail the plan had pinned (`startAt`, `screenSpacePanning`, `mergeGeometries`, a clip's
duration, `memory.textures`), and a pinned call is a claim a reviewer can falsify that a slice coder's red test would
catch more cheaply — so where a finding is about library mechanics this revision states the PROPERTY and the TEST
that goes red, and names an API only as a starting point marked *to confirm in slice N*. The decisions stay at design
altitude: routes, module contracts, budgets, slice order, what each test observes. Dispositions: **B1** — no
per-action start time; one mixer per character with its time set from `T` plus that seat's own offset, and the test
reads two seats in one state at one instant (§ 3.5, § 8 item 2); **B2** — the 3-D route grammar is
`/floor/{floor}/3d[/{seat}]`, registered before the seat route with a constraint that excludes the literal `3d` (the
constraint was dropped by revision 4's m1: registration order alone, the seat route unconstrained as today), the
route kind a parameter of the hoisted page from which `routeOf()` and `seatSegment()` derive, and the URL's survival
of the first paint and a reload tested (§ 3.8, § 8 item 5); **M1** — the budget re-derived with laptops, contact
discs, band parts and stools counted, walls instanced so each lowers on its own, stated as its derivation (§ 6);
**M2** — the clock's observable is the pose against the clip at `T`, not a position (§ 8 item 2); **M3** — each
source-shaped test that reads `floor/main.js` is named with where it re-points, and the floor's browser rows stay
unedited as the behaviour control (§ 4); **M4** — the renderer contract carries the keys (§ 4); **M5** — the pan mode
set explicitly, a vertical pan leaving the target's `y` unchanged (§ 3.6, § 8 item 5); **M6** — the frame loop and the
cut-away's moving row move to slice 4 (§ 9); **M7** — a resource becoming ready restarts the loop and the controls'
change wakes it (§ 3.5); the minors as one-line statements or *to confirm* notes with their tests; and § 10 gains the
residual risks, one line each with the slice test that owns it.

**Revision 4 (2026-11-11) folds design review round 3 of `cb06b218` (no blocker; three gating majors and nine
minors).** **M1** — the clock reaches `FLOOR.md` § 6.3 as the rule: `offset(key)` keyed by the seat key or the
intern key, a held loop's time starting at the paint (`heldRendering()` carries no elapsed time, `animation-set.js`
L313–321; the 2-D tick restarts on every paint, `painter.js` L1454–1468), the run and stop conditions on
`held.motion` / `frame_interval_ms`, and a held `motion: false` leg (§ 3.5, § 8 item 2); **M2** — the renderer
supplies the camera: `create()` returns `show`, `current`, `fit` and `resize`, and the page's keys offer, *Fit*, the
resize observer and the painter's camera argument all read from it, so `floor-page.js` never touches
`wire/camera.js` — the 2-D renderer wraps today's `cameraView` and `screen.camera` (§ 4; `FLOOR.md` § 4.5 made true
under it); **M3** — a character's body and face share one material (a face atlas whose white texel the body
samples), the laptop the second call; an intern-specific `renderer.info` leg in slice 3; the budget leg asserts each
derivation term separately; the total re-summed with the restroom leaf, the birdhouse, the window sky and the cab
interior, and set from the honest sum plus a stated margin (§ 6); and the minors m1–m9 and the chrome partial,
each where it stands.



## 1. The problem, in the product's terms

The floor page (`server/public/js/floor/painter.js` over `floor/scene.js`, under `wire/camera.js`) is a picture
drawn for one viewer *standing in front of the room and a little above it* (`FLOOR.md` § 10.4's projection bullet):
a plan for the floor, face-on furniture, flat characters, every other wall a strip. The building view
(`/building`, stage 1) shows that picture on a slab and lets the viewer turn the stack and snap close to a floor —
and the operator, having read it on the sandbox on 2026-11-11 (*"I can see the entire building view and zoom into a
floor"*, card comment 17047), asked for the floor itself in space: models with height, a camera that goes round
and over them. A picture cannot give that: turned to the side, a drawing of a desk is a drawing of a desk seen from
the wrong way (stage 1's own words, `plan-13033-3d-view.md` § 3.3), and the plan's billboard outline could only hold
within a band of elevations the ruling removes.

### The population the design must cover

Each derived from the code, so a reader re-runs it rather than trusting a figure (the command, then its reading on
`dev` `8718ea86`, 2026-11-11):

- **Species** — `node -e 'import("./resources/characters/index.js").then(c=>console.log(c.SPECIES_KEYS.length, c.SPECIES_KEYS.reduce((m,k)=>(m[c.SPECIES[k].kind]=(m[c.SPECIES[k].kind]||0)+1,m),{})))'`
  — read 48 keys over three kinds (animal 24, vegetable 12, fruit 12). Every one needs a 3-D body (the ruling:
  *every species included*); a species with no 3-D data is a RED, § 8 item 2.
- **The seeded appearance space** — `FLOOR.md` § 10.4's dimension table, whose closed lists are the generator's
  (`creatures.js` exports `EYES`, `MOUTHS`, `BLUSH`, `BROWS`, `SIZES`, `STOUT`, `TILTS`, `ACCENTS`; per species `pals`,
  `hats`, `necks`, `extras`). § 3.3 says what each dimension becomes in 3-D; the accessory population is
  `node -e 'import("./resources/characters/index.js").then(c=>{const u=(f)=>new Set(c.SPECIES_KEYS.flatMap(k=>c.SPECIES[k][f]||[]));console.log([...u("hats")],[...u("necks")],[...u("extras")])})'`
  (read: five hats, three necks, four extras).
- **Poses and glyphs** — `desk/desk-poses.js`'s `DESK`: `node -e 'import("./server/public/js/desk/desk-poses.js").then(p=>console.log(new Set(Object.values(p.DESK).map(d=>d.pose)), new Set(Object.values(p.DESK).map(d=>d.glyph))))'`
  — read six poses (`at-keyboard`, `asleep`, `raised-hand`, `head-in-hands`, `present`, `empty-chair`) and eight
  glyphs. Each pose is a rig pose in § 3.5; each glyph a marker or a screen state.
- **The animation set** — `wire/animation-set.js`'s `ANIMATION_SET`:
  `node -e 'import("./server/public/js/wire/animation-set.js").then(a=>console.log(Object.entries(a.ANIMATION_SET).map(([i,r])=>i+":"+r.class).join(" ")))'`
  — read 26 ids, of which two are `retired` (A18, A21) and draw nothing. Every `edge` and `held` row has a 3-D form
  in § 3.5's table, or the table says what changes in the set (nothing does: § 3.5's finding).
- **Scenery kinds** — `resources/floor/themes/index.js`'s `KINDS` (read 19, two of them plane kinds: `wall`, `accent`;
  the rest standing pieces); **themes** — `THEMES` (read `studio`, `cottage`); the theme API's furniture set —
  `chair`, `desk`, `monitorFrame`, `deskProps`, `sideTable` (`API`). Every standing kind and every furniture piece
  needs a 3-D form per theme (§ 3.4).
- **The floors** — `lobby/lobby-model.js`'s `floors()`, the same list stage 1 covers; ⚠ not re-read for this
  plan (no `.env` in the worktree; the live checkout is not this plan's to enter). The coder re-runs
  `plan-12987-cab-door-view.md` § 1's three `tinker` commands before slice 4 and records the readings on the card.
- **The scene's and the painter's consumers** — `grep -rln "createPainter(\|buildScene(" server/public/js` — read
  `floor/main.js`, `floor/floor-compose.js`, `floor/floor-screen.js`, `floor/painter.js`, `floor/scene.js`,
  `building/building-screen.js`, `building/floor-picture.js` (the door view reaches the painter's drawing through
  `cab-paint.js` and matches neither call — `grep -n 'doorView\|drawFloorView' server/public/js/floor/cab-paint.js`).
  Stage 2 adds a consumer of `buildScene()` and removes none (§ 3.8).
- **The cap floor** (§ 6): the shipped default `resources/floor/default.tmj` — `python3 -c "import json;d=json.load(open('resources/floor/default.tmj'));print([len(l.get('objects',[])) for l in d['layers'] if l.get('type')=='objectgroup'])"`
  reads 6 `desks` objects — every desk staffed with § 8.1's cap of 8 interns (6 × 9 = 54 characters), every standing
  kind placed at least once, and the plane rasterised at stage 1's texture cap (a wider authored floor reaches it;
  the default does not).

## 2. The shape, and what was rejected

**Chosen — the floor in 3-D is the scene model's THIRD renderer, not a second model.** `floor/scene.js`'s
`buildScene(frame, input)` stays the one DOM-free decision about what stands where (every desk's rects, every
tile's cell, every walker's route and position, every § 6.2 form as data), and a new DOM-free module,
`floor/floor-world.js`, lifts that scene into a **world** — boxes, placed pieces, placed characters with their pose and
clip, label anchors — in the units stage 1 already fixed (§ 3.1). A new renderer, `floor3d/`, draws the world with
Three.js and the add-ons § 2.1 adopts, and nothing it draws is decided in it. The 2-D painter is unchanged and
keeps its consumers; the building view's slabs keep their pictures until slice 8 replaces them with the same world
at building scale. Why this and not the others:

| Rejected | Mechanism it would turn on | Why not |
|---|---|---|
| **A second floor model for 3-D** — rooms, slots, routes re-derived in world units | a `floor3d/model.js` reading the maps itself | The second answer to *where does this desk stand* that `plan-12987` § 2 and `plan-13033` § 2 each rejected; every walk, queue and break rule (`scene.js`, `route.js`) would be copied or lost. `buildScene()` is the model; a world is a projection of it (canon #5) |
| **Billboards within an elevation band** (`plan-13033` § 11) | `SpriteMaterial` quads of the existing frames | Removed by the ruling: a billboard seen from above is a sliver and from behind is its front; *any angle above the floor* needs bodies |
| **Multi-view sprites** — eight facings per species from the 2-D generator | the generator drawn at eight azimuths, picked per frame by the camera's bearing | Still cardboard from above (the ruling admits straight down), and eight drawings per species × every pose × every walk phase is a larger art task than one body per species, for a weaker result |
| **The 3-D floor inside the 2-D floor page's `<svg>`** (CSS 3-D transforms over the painted groups) | `transform-style: preserve-3d` on the painter's groups | No depth between a character and the desk it sits behind, no occlusion, no lighting; the card decided the library |
| **A server-rendered 3-D view** | a headless renderer on the host | No server holds seat state to draw honestly (stage 1's reason), and the host has no GPU |
| **Replace the 2-D painter outright** | delete `painter.js`, every consumer re-pointed | The door view and the building slabs read it; AT-D3-19, -20, -23 to -26, -31 to -36 are written over its output; nothing is bought by deleting it in the same change that adds the new renderer (§ 3.8; the operator's answer A to Q3) |

### 2.1 The libraries — the ruling's "don't reinvent the wheel", applied item by item

Each row names what is adopted, what in today's code or in the first draft of this design it REPLACES, its licence
as read at the source on 2026-11-11, and how it loads under the site's rules. § 5 owns the vendoring and pinning.
The rule used: a library is adopted where it supplies a mechanism the design needs *now*; one that supplies a
mechanism only a measured trigger would need is named with its trigger, not vendored ahead of it (canon #6).

| Need | Adopted | Licence, read where | Loads how | What it replaces |
|---|---|---|---|---|
| Load a model file (the furniture kit, any authored `.glb`) | **`GLTFLoader`** — `three@0.187.0/examples/jsm/loaders/GLTFLoader.js`, with its two relative imports `../utils/BufferGeometryUtils.js` and `../utils/SkeletonUtils.js` (read at jsDelivr: it imports from the bare specifier `'three'` and those two files; DRACO, KTX2 and Meshopt decoders are injected only when a file's extensions require them, and no adopted asset will — § 3.2's Gate 2 clause refuses one) | **MIT** — the same npm package stage 1 vendored, whose `LICENSE` is already at `server/public/js/vendor/three/LICENSE` | vendored beside `three.module.js` under `vendor/three/examples/jsm/…`, bytes unchanged; the one bare specifier resolved by **one import-map entry**, `"three"` → the versioned URL of `three.module.js` (§ 5) | nothing today — stage 1 loads no model; without it every model would be code-built |
| Animate a rigged character: clips, mixing, discrete frames | **`AnimationMixer`, `AnimationClip`, `KeyframeTrack`, `Bone`, `Skeleton`, `SkinnedMesh`** — Three.js core (`grep -c 'class AnimationMixer' server/public/js/vendor/three/three.core.js` → 1) | MIT, vendored | already vendored | the painter's own frame timer and per-frame image swap (`painter.js`'s held-loop timer, its header's *THE ONE TIMER HERE*); § 3.5 keeps the DRIVER the scene's and gives the mixer only the clock the scene names |
| Labels over the scene (names, chips, facts, bubbles) | **`CSS2DRenderer` / `CSS2DObject`** — `examples/jsm/renderers/CSS2DRenderer.js` (read at jsDelivr: imports `Matrix4, Object3D, Vector2, Vector3` from `'three'`; appends each object's element to its container on first render where it is not already a child, positions it by a CSS transform at the projected point, and sets `display: none` when the object is outside the camera's depth range or hidden) | MIT, same package | vendored addon, the same import-map entry | **`building/labels.js`'s hand-written docking** — `place()` projecting each anchor with `Vector3.project()` into a `translate()` on every applied camera and resize (`plan-13033` § 3.4's *one docking function*) is exactly what `CSS2DRenderer.render()` does; stage 2 uses the library for the floor's labels, and § 12 item 9 records the stage-1 migration as a later hygiene change |
| Orbit, pan and zoom with limits, damping, touch | **`OrbitControls`** — `examples/jsm/controls/OrbitControls.js` at the same pinned version (read at jsDelivr, 40,918 B: imports `Controls, MOUSE, Quaternion, Spherical, TOUCH, Vector2, Vector3, Plane, Ray, MathUtils` from `'three'`; constructor defaults `minPolarAngle` 0, `maxPolarAngle` π, `minDistance` 0, `maxDistance` ∞, `enablePan` true, `enableDamping` false, `touches { ONE: ROTATE, TWO: DOLLY_PAN }`, `mouseButtons { LEFT: ROTATE, MIDDLE: DOLLY, RIGHT: PAN }`; public `rotateLeft()`, `rotateUp()`, `pan()`, `dollyIn()`, `dollyOut()`, `getPolarAngle()`, `getAzimuthalAngle()`, `getDistance()`, `update()` answering whether anything changed; `minTargetRadius`/`maxTargetRadius` a sphere about `cursor`; no collision — each a reading of the file, each default to confirm in slice 4 by the page's own configuration test) | MIT, same package | vendored addon, the same import-map entry | **`camera-controls`** (revision 1's choice; npm `camera-controls@3.1.2`, MIT, one dist file with no `import`, verified 2026-11-11 and recorded here so the reading is not lost) — chosen then for three things: a box boundary for the target (`setBoundary`), camera collision (`colliderMeshes`) and `fitToBox`/`fitToSphere`. The review's B1 removed every collider (§ 3.7), its B2 found `fitToBox` snaps the azimuth and polar to the nearest quarter turn (`roundToStep(this._sphericalEnd.theta, PI_HALF)`, dist lines 1628–1630 — an entry from straight ahead or straight above, never 50°), and the box boundary is the same three lines inside either library or outside both (`Box3.clampPoint` on the target after `update()`, § 3.6). What was left — polar and distance limits, right-drag pan, damping, touch — `OrbitControls` has, from a package already vendored and pinned, so it is chosen and **no second dependency is added**. And **stage 1's hand-written glide** (`betweenPoses()`, the acts' buckets and mute, `plan-13033` § 3.3), which a free camera does not need |
| Cutting the camera's view through walls (occlusion) | **`Raycaster`** — core; one ray per frame from the camera to its target against the wall meshes (§ 3.7) | MIT, vendored | already vendored | nothing today |
| Fast raycasts over large meshes (BVH) | **`three-mesh-bvh`** (`registry.npmjs.org/three-mesh-bvh/latest`: `0.9.18`, `license: MIT`, `module: src/index.js`, `peerDependencies.three: >= 0.159.0`) — **named, not adopted.** The floor's ray targets are the wall boxes and the one ray a frame plus one a click; the trigger is a measured raycast cost over **1 ms** a frame on the cap floor (§ 6's leg prints it). Its `src/` build is many files importing `'three'`, so adopting it is a slice of its own | MIT | — | a hand-written spatial index, which nobody is writing |
| Repeated furniture drawn in one call | **`InstancedMesh`** — core | MIT, vendored | already vendored | per-piece meshes (§ 6's draw-call budget rests on it) |
| Few draws per character | **`SkinnedMesh` over merged parts** — rigid skinning, every vertex bound to its part's bone (§ 3.3): the starting point for the PROPERTY § 6 budgets, *a character costs at most two draw calls, its laptop and face included* — to confirm in slice 3 by `renderer.info` on one character | MIT | the utils file GLTFLoader needs | one mesh per part (§ 6: hundreds of draws at the cap, which revision 1 budgeted without the interns) |
| Detail by distance (the building volume, slice 8) | **`LOD`** — core | MIT, vendored | already vendored | a hand-written swap by distance |
| Turn the generator's silhouettes into 3-D feature shapes (ears, leaves, stems) | **`SVGLoader`** (`examples/jsm/loaders/SVGLoader.js`, same package; `ShapeGeometry`, `ExtrudeGeometry`, `LatheGeometry`, `CapsuleGeometry` from core) | MIT | vendored addon | hand-written path parsing |

**What is built first-party, and why each time** (the exception the ruling allows): the **creature bodies** —
no open-source pack has 48 animal, vegetable and fruit creatures with the seeded colourways, faces and dress
`FLOOR.md` § 10.4's appearance bullet rules, and the look is the operator's approved sheet (§ 10.2), so the bodies are
a generator extension built FROM the library's geometry classes over the species' own data (§ 3.3), as the 2-D
bodies are code; the **room's architecture** — walls are boxes, the plane is the theme's own plane document as a
texture, the band is the theme's band document on a vertical plane: there is no asset to load, only the theme's
drawings to place (§ 3.4); the **target's box clamp** (three lines over `Box3`, § 3.6); and **the world lift**
(`floor-world.js`) — a projection of this product's own model, which no library can know.

**What is adopted from outside for the furniture, and what is refused.** Read at the source on 2026-11-11:

- **Kenney — Furniture Kit** (`https://kenney.nl/assets/furniture-kit`): licence stated on the page as **"Creative
  Commons CC0"**; *140×* under *Files*; the page lists no formats and no item names. **CC0-1.0 is on the allowlist.**
  This is the kit the operator chose on 2026-09-12 *explicitly as a bridge to first-party vector art*
  (`docs/ATTRIBUTION.md` § The floor) and that left the tree at `FLOOR.md` Appendix B row 22 — the same bridge
  shape, offered again for the same reason; **the operator chose it, Q1 answer A (comment 17077)**.
- **Kenney — Mini Characters** (`https://kenney.nl/assets/mini-characters`): **"Creative Commons CC0"**, 40 files —
  people, not creatures; refused on § 10.2's *never a person*.
- **Quaternius** (`https://quaternius.com/license.html`): the **Quaternius Asset License v1.0**, not CC0 — attribution-free
  but with redistribution terms of its own; **refused by the closed allowlist** (`docs/ATTRIBUTION.md`: anything
  outside `CC0-1.0`, `ISC`, `MIT` is refused, and widening it is the operator's).
- **KayKit** (`https://kaylousberg.itch.io/`): the catalogue page states no licence and the Furniture Bits page
  answered 404; **unverified, so not named** as a source.

## 3. The derivation

### 3.1 One world — units, frame, and why the building view can reuse it

Stage 1 fixed the unit: **one world unit per `UNIT` = 100 scene px** (`building/stack-model.js`, `FLOOR.md` § 12's
*Building view unit*), `y` up, a floor's slab centred on `x` with its front edge (the drawing's bottom) at `+z`, and
**`worldOf(slab, point)`** the one map from a scene-px point to a world point on the slab — read it in
`floor/floor-world.js`, where slice 2 hoisted it; it is not restated here. Stage 2 builds ONE floor in exactly that frame, its plane at `y = 0`, so
every plan point the scene already computes — a desk's anchor, a walker's `pointAt()`, a queue spot, the elevator's
threshold — becomes a world point by the function stage 1 already has, and the building view (slice 8) places N such
worlds at `y = storey × ROOM_H_U` with no second frame. `worldOf()` is hoisted to `floor/floor-world.js` at its
second caller and re-exported from `stack-model.js` unchanged (canon #5).

⚠ **Since 2026-11-20 the building view is retired** (`FLOOR.md` § 13 row 118): `building/stack-model.js` is deleted,
and what the 3-D floor read from it — `FOV`, `HOME_POLAR`, `fitDistance()`, `framingDistance()`, `orbitCamera()`,
`stageInset()`, `projectPoint()`, `readingOrder()`, `cullOverlaps()`, `textureSize()` — lives in `floor3d/camera-frame.js`,
`floor3d/label-cull.js` and `floor3d/svg-texture.js`. Slice 8 (the building in volume) has no stage-1 stack to extend.

**Depth against height — how the lift splits the scene's `y`.** The scene is a plan whose `y` is depth, except for
the elements the 2-D layout draws ABOVE a thing's foot: the bubble, the sleeper's z's, the attention and question
markers, the nameplate's plate and the facts column are laid out in scene px above (smaller `y` than) the desk's
foot line, and that offset is a HEIGHT, not a depth. The rule, one function: for an element `el` of a desk `d`,
`anchor3d(el, d) = { x: el.x, depth: d.depth_y, height: max(0, d.foot_y − el.y) }` — `depth_y` is the desk's own
member (`scene.js` L2215: the desk sprite's bottom), `foot_y` the character's foot (`trail_foot.y`, L2224; the desk
sprite's bottom for a desk with no character) — and the world point is `worldOf(slab, { x: anchor.x, y: anchor.depth })`
lifted by `height / UNIT`. So a bubble stands over the character's head at the height the 2-D layout gave it, a z
at `headClear()`'s point above the head, the chip at the box's foot in front of the desk, and nothing is placed by
its drawn `y` as if that were depth. A walker's point is a plan point (height 0); its bubble's height is the same
rule over the walker's own foot.

**Heights.** The room is `ROOM_H` from `floor/door-view.js` — the band's `BAND_H` = 160 scene px, **1.6 units** —
the one height the cab's door view already gives a floor (`FLOOR.md` § 12's *Door-view scale*: 222 cm); a partition is
`PARTITION_H` = 120 cm → `120 / SCALE` = 86.4 scene px = **0.864 units**; a desk's top `DESK_H` = 76 cm → 0.547 units,
its monitor's top `MONITOR_TOP` = 147 cm → 1.058 units; a seat's character stands `walkerSize(character).h` =
`CHARACTER_SCALE × SCENE_H` = 120 scene px = **1.2 units** tall (`floor/scene.js` `walkerSize()`, `desk-layout.js`
`CHARACTER_SCALE` = 3.75, the tree's `SCENE_H` = 32); an intern `STOOL_H` = 56 px = 0.56 units. These are the door
view's own figures in the stage-1 unit, so the floor seen through the cab's doors and the floor in 3-D agree on every
height without a new constant; the only number this section chooses is none.

**The world — `floorWorld(scene, frame, art, theme)`** (`floor/floor-world.js`, pure, frozen, no DOM, no Three):

```
{ extent: { w, d },                       // the scene's extent over UNIT
  plane: { document, w, d },              // the theme's plane document(s) per grid, as today's scene gives them — the floor's TEXTURE
  band:  { document, x, w, h: ROOM_H },   // the theme's band document, a vertical quad along the back edge (z = −d/2)
  walls: [{ id, box: {x, y, z, w, h, d}, kind: 'edge'|'partition' }],   // from door-view.js's wall classification, hoisted
  pieces: [{ kind, at: {x, z}, size: {w, d}, seed, index, theme }],      // every standing scenery tile, foot at its cell's floor line
  desks: [{ key, at, parts: { desk, chair, monitor, sideTable, props }, sitter: { key, species, pose, glyph, lighting, side: 'band' } | null,
            interns: [{ key, seat_species, at, laptop, typing }], screen: { glyph, line } }],   // an intern's body: internSpeciesOf(key, seat_species), as 2-D's chibiFrame()
  walkers: [{ key, character, chibi, effect }],  // character: walkerCharacter(effect), the 2-D painter's tree inputs; the scene's in-flight § 6.2 effects, each positioned by route.js's pointAt() at draw time
  elevator: { at, leaves: {…} }, restroom: { at, leaf: {…} }, birdhouse: {…},
  labels: [{ key, kind: 'name'|'chip'|'facts'|'bubble'|'notice', anchor: {x, depth, height}, text|model }] }
```

Everything in it is a read of `scene` (the rects, the tiles, the desks' elements, the effects) and of `frame`
(rooms, band, extent); it adds no fact and reads no field the scene does not carry (the scene's header's rule). The
wall boxes come from `door-view.js`'s classification — a `wall` cell on its room's footprint edge is `ROOM_H`, inside
it `PARTITION_H` — which is hoisted into `floor/floor-walls.js` at its second caller, `doorView()` calling it as
before (behaviour-preserving: `door-view.selftest.mjs` is the control).

### 3.2 Where the models come from — the comparison, and the operator's answer

The three sources the brief named, each against cost, licence and provenance fit, and the look it gives against
*cute, whimsical, high-resolution*; the characters and the furniture weighed separately because they come out
differently.

| Source | Characters | Furniture, scenery, room | Licence and provenance | Cost | Look |
|---|---|---|---|---|---|
| **(a) First-party, code-built** — bodies assembled from Three.js geometry classes by a generator extension, the way the 2-D creatures are drawn by `creatures.js` | **The only source that can carry the species set and the seeded space**: 48 species, five colourways each, five eyes × five mouths × blush × brows, hats, necks, extras, side, girth, size, tilt — a function of the key, as `FLOOR.md` § 10.4 rules it | Possible — boxes and lathes in the theme's `PALETTE` — but every piece is design work with no pack to lean on | First-party, MIT, the generator's source is the asset (as the themes': *the source is the asset, and Gate 2 reads it*, `docs/ATTRIBUTION.md`); **no new file type** under `resources/` | The largest design effort of the three for the characters (48 species over one data set: § 3.3); for furniture, 17 standing kinds × 2 themes + the desk set | Consistent by construction with the 2-D sheet's shapes and colours; low-poly-toy rather than sculpted; resolution-independent (geometry, not texture); the eye-judged risk is a body that reads as a bead-and-tube toy rather than a creature — § 3.3's rules are written against it |
| **(b) CC0 packs** via `GLTFLoader` | None found with creature species; Kenney's characters are people (refused, § 10.2) | **Kenney Furniture Kit, CC0 (verified at source, § 2.1)**: the fast path for desks, chairs, bookcases, plants, lamps, cabinets — ⚠ its item list is **unverified** (the page shows *140× Files* and no names); the slice-1 coder downloads it, lists the files on the card, maps each standing `KINDS` member and each desk part to a kit file, and the kinds the kit lacks are first-party (a) | `CC0-1.0`, on the allowlist; **each `.glb` a manifest row** with its sha256; **`.glb` admitted by Gate 2 with a clause of its own** (below) — a widening of the admitted-format list, the operator's by `docs/ATTRIBUTION.md`'s reading, **given with Q1's answer A** (comment 17077: *"This includes the asset gate admitting .glb files"*, the seat's record of the answer's scope) | Low: files, a mapping, a recolour step | Flat-shaded, blocky, chunky — cute in the Kenney way, not the themes' way; the theme's identity (studio's plum-shaded wood, the cottage's garden) is carried by RECOLOURING the kit's materials from `PALETTE` (§ 3.4), which is what makes two themes two rooms |
| **(c) Hand-authored glTF**, commissioned or made first-party in a modelling tool | The best look ceiling: sculpted creatures on a shared rig, one `.glb` per species, colour slots and accessory meshes driven from the seed | The best look ceiling for furniture too, per theme | First-party rows if made here (MIT), or a commission whose terms assign MIT/CC0 — a contract, not a gate; `.glb` admission as (b) | **Money and calendar** for a commission; for first-party authoring, a skill this seat has not demonstrated — nothing in the repository was made in a modelling tool, and a coder's output under node is checkable where a sculpt is not | The ceiling, if the artist is good; and 48 species + 2 themes is weeks of someone's time |

**The operator's answer — Q1 A (comment 17077): characters by (a), furniture and scenery by (b) with (a) for what
the kit lacks, the room by (a); (c) held as the exit if slice 3's sheet reading finds the code-built bodies
wanting.** The cost the answer accepts: two visual vocabularies on one floor — Kenney's chunky furniture and the
generator's toy creatures — which the recolour and a shared flat-shaded material (`MeshToonMaterial`, core) are to
reconcile, judged by eye on the operator's reading at slice 4.

**Format: glTF binary (`.glb`)** for every file asset — one file per model, buffers and images embedded, no
DRACO/KTX2/Meshopt extension (so no decoder is vendored), under `resources/floor/models/<pack>/…` with a manifest
row each. Procedural models have no file: their source is the asset, as the themes'. **How a `.glb` is served:**
through the asset route, as every file under `resources/` is — `App\Floor\FloorAssets::SERVED` gains
`'.glb' => 'model/gltf-binary'` (today's map: `.ts`, `.js`, `.md`, `.svg`, `.png`, `.tmx`, `.tmj`, `.tsx`, `.tsj`,
`FloorAssets.php` L65–75) and `TheArtRouteServesOnlyWhatTheGatesJudgedTest` gains the row; `PublicAsset` is not
involved — it versions `public/`, and `resources/` is served by this route alone (revision 1 said otherwise; M5).
**How a `.glb` is judged — Gate 2's fourth clause** (`bin/asset-provenance.py`, with `.glb` added to
`ASSET_BINARY_EXTENSIONS` and the clause in `FLOOR.md` § 10.1, applied by revision 2): the file is read as a GLB —
magic `glTF`, version 2, a JSON chunk — and the JSON is held to: **(i)** `buffers[]` every one embedded (no `uri`),
**(ii)** `images[]` every one embedded (a `bufferView`, no `uri`), **at most** `GLB_IMAGES_MAX` of them, each a PNG
whose IHDR width and height are **at most 1,024 px** (read off the bytes), and **covered by the file's own
manifest row** — the embedded-provenance rule: an image inside a `.glb` is part of the file the row names, so the
row's licence and sha256 are its, and the gate prints each image's size beside the row; **(iii)**
`extensionsRequired` absent or empty; **(iv)** no `extensionsUsed` naming a compression extension. A file failing any
clause is refused by name; `bin/asset-provenance.selftest.py` gains **one RED per refusal** (the selftest's `clause 4 RED` cases list them): an external
buffer URI, an external image URI, an image that is not a PNG, an oversize image, more images than `GLB_IMAGES_MAX`,
an `extensionsRequired` entry, a compression extension named, a non-GLB renamed `.glb` — and a GREEN control. **Size budget:** ≤ 2 MB
of `.glb` transferred for a floor (the cap floor's pieces plus the desk set, derived by the slice-1 coder from the
kit's file sizes and the `KINDS` mapping, recorded on the card beside the files chosen — § 6 gives it its plant).
⚠ Whether the kit's materials are flat colours, vertex colours or one palette texture is **unverified** here (the
page names no format); the slice-1 coder reads it off the files and records it, and § 3.4's recolour is written for
either form.

### 3.3 Characters — how the seeded space carries over to 3-D, over one species data set

**One data set, two generators (M7).** Today each species' silhouette lives as drawing code inside `creatures.js`'s
`build()`; a parallel 3-D recipe table would be a second statement of the same shape, free to drift. So slice 3
moves, per species, **the half-outline** (the body's profile as a point list in frame units), **the feature shapes
and their anchors** (ears, leaves, stem, tufts, spines, tail — each a path and the point it attaches at) and **the
face, hat, neck and hand anchors** into DATA on the species entry — `SPECIES[k].shape` — that **both** `build()` (the
2-D frame, which draws the outline it used to hold inline) and `bodyParts()` (3-D) read. The control is the 2-D
side: `tools/characters/sheet.browser.mjs`'s capture before and after the move, held pixel-equal per species by the
selftest, and `distinct.browser.mjs`'s legs unchanged and green. There is no `RECIPES_3D`.

**The 3-D creature is the same recipe, built as parts.** `resources/characters/creatures-3d.js` (first-party, a
manifest row; pure, total, no I/O, no Three import — the character tree's own rules) exports `bodyParts(key, { species,
chibi })` → a frozen **part list** at the REST pose: each part a primitive the renderer knows how to build —
`{ shape: 'lathe'|'extrude'|'capsule'|'sphere'|'box', params, at, rotate, scale, colour, bone }` — in the same
units the 2-D frame uses (`SEAT_RECT`'s 108 × 192, the foot at `FOOT` = 188), so a seat's body is
`CHARACTER_SCALE × SCENE_H` tall by the existing arithmetic and the chibi's head share is measured on the same
geometry the 2-D contract measures; and the fixed bone hierarchy `BONES` — `root`, `body`, `head`, `armL`, `armR`,
`legL`, `legR`, `featureL`, `featureR`, `tail` — the same names for every species, so one pose table animates all
48. **Poses and clips are one encoding (M2):** `POSES` is a table of named poses, each a map bone → `{ rotate, at }`
— `stand`, `step-left`, `step-right` (the walk's three phases, `frameDocument()`'s `phase` 0/1/2), `at-keyboard`,
`asleep`, `raised-hand`, `head-in-hands`, `present` (the six of `DESK`, `empty-chair` drawing no body), `type-a`,
`type-b` (A3's bob), `lean-back` (A4), `sway-l`, `sway-r` (A23), and `asleep-back`, the sleeper leaning back in its
chair (§ 16.3), and the two of each work act's clip (`FLOOR.md § 6.9` item 6) — and `CLIPS` names each § 6.2 form as a sequence of
pose names at `LOOP_FPS`: `walk: ['stand', 'step-left', 'stand', 'step-right']`, `work: ['type-a', 'type-b']`,
`think: ['lean-back']`, the work acts' `read`, `search`, `consult` and `delegate`, `intern-type: ['sway-l', 'sway-r']`, a still pose a one-entry clip. The renderer turns
`POSES` and `CLIPS` into clips that STEP — at any instant a character shows exactly one pose of its clip, never a blend of two (§ 3.5, the property; discrete keyframe tracks the starting point, to confirm in slice 3); the probe reads the tables.

**How the parts are drawn — the property, and a starting point (M1, § 12 item 4).** The renderer
(`floor3d/creature-paint.js`, the one file that imports Three for characters) builds each part with the library's
geometry classes from the part list and draws the whole character — body, face and, for an intern, its laptop — **in
at most two draw calls, as one skinned mesh over one skeleton per character whose joints move rigidly** (a toy's
joints, not a skin's): that is the property § 6's budget rests on and the browser leg reads (`renderer.info` over one
character, § 8 item 5). The starting point is merged rigid skinning — every vertex bound to its part's bone at full
weight, the parts merged into one geometry, **the body and the face sharing ONE material** — a face atlas texture
whose one white texel the body's UVs sample, the vertex colours multiplying through, so a seat's creature is one call
— and the laptop a second material group of its own, its opacity the character's (A24's fade is per intern, so it
cannot be an instance of a shared mesh): a seat ≤ 1 call, an intern ≤ 2 — **to confirm in slice 3 by a
`renderer.info` leg specific to interns** (§ 9 slice 3); if two calls cannot be reached that way, § 6's derivation is re-run with the measured
cost and the budget restated on the card, never the test loosened. The part list stays the model's and the probe still
measures it; the merge is the renderer's.

**What each dimension of § 10.4's table becomes:**

| Dimension (2-D) | In 3-D |
|---|---|
| **species** — the silhouette, the ears or leaves, the face's placement | the species' **half-outline** as a `lathe` (the radish's taper, the pumpkin's squat ribs as a ribbed radius function, the pea-pod's elongation) and its **features** extruded from their shapes at their anchors; the face at the `face` anchor's height — all from `SPECIES[k].shape`, the data the 2-D frame draws from. Where a species is not a solid of revolution (the banana, the watermelon slice, the starfruit) the entry's `shape.solid` is `'extrude'` — its outline extruded with a depth and a bevel — and says so |
| **colourway** (`pals`) | the body material's two tones (body, belly) as vertex colours — the same hex pairs |
| **variant** (lop rabbit, mushroom caps) | a `shape` branch per variant, the same draw |
| **girth** | `x`/`z` scale of the body |
| **size** | a uniform scale about the foot, the same `SIZES` |
| **tilt** | a rotation about the foot's `z` axis, the same `TILTS`; an intern upright |
| **eyes, mouth, blush, brows** | **the face is the 2-D generator's face, as a texture on the head's front**: `creatures.js` gains `faceDocument(key, { pose, glyph, species, blink })` — the eyes, brows, mouth and blush layer of `frameDocument()` alone, on a transparent ground (a generator extension, first-party); the renderer rasterises it with stage 1's SVG-as-image pipeline (`building/floor-picture.js`'s `pictureSvg()` → canvas → `CanvasTexture`, hoisted to `floor3d/svg-texture.js` at its second caller) and maps it onto the face patch of the head at the `face` anchor. Why not geometry: the approved faces are drawn lines — a sparkle eye, a cat mouth — and a texture keeps them the approved drawing at any zoom (the document is vector; the raster is at the size bucket the distance implies: 256 px, and 512 px for the desks within 3 units of the camera) |
| **hat, neck, extra** | one small part group per accessory name (five hats, three necks, four extras — § 1's derivation), attached at the `hat`, `neck` or `hand` anchor — procedural, in the accent colours the draw already gives |
| **accents** | the accessory colours, unchanged |
| **side** | a mirror of the asymmetric parts about `x` |
| **details** (the bear's chest mark, the frog's spots…) | each a named part or a decal in the body's vertex colours, per species entry |
| **interns** — chibi, head ≥ half the height | the same data with the chibi proportions, measured on the part list |

**The seed is the seat id** (`plan-13117` § 3.4, card#13117 S2): `seatKey(seatId)`, the species DELIVERED as
`character.species`; nothing here reads a key apart.

**Rejected for the characters:** a per-species authored `.glb` (c) — a 48-file art task with no node-checkable
property but file presence; multi-view sprites (§ 2); the 2-D frames mapped onto a cylinder (a cutout with a
curve); one mesh per part (§ 6's budget).

### 3.4 Furniture, scenery, the room and the themes

- **The plane** is the theme's `plane()` document — a plan drawing, which is exactly a texture for a horizontal
  surface (`FLOOR.md` § 10.4 item 1 as it stands) — rasterised through the SVG-as-image pipeline onto a `PlaneGeometry`
  of the grid's size, one per room grid and one for the hallway, at the texture cap stage 1 set. The `wall` cells
  the plane draws as strips are ALSO boxes (`walls`), so the strip becomes the wall's foot.
- **The band** is the theme's `band()` document on a vertical quad at the back edge, `ROOM_H` tall, its windows'
  glazing, the clock's hands and the elevator's leaves drawn by the renderer from the scene's data as the painter
  draws them (§ 10.6 item 3: a theme never draws a fact). The clock is a flat dial on the wall with two hand quads;
  the windows' sky is the painter's `skyPaint()` as a flat colour behind the glazing cut-out; the elevator's leaves
  are two sliding boxes in a doorway cut in the band quad, driven by `rideLeaves()` / `leafLevel()` (§ 3.5).
- **Walls** are boxes in the theme's `'wall-run'` colour (`PALETTE['wall-run'].strip`) with a lighter cap, at the two
  heights § 3.1 names (⭐ as built: in the theme's `view.partition`, dressed with a cap, a skirting and a rail — § 14.8); a doorway is a gap in the run (`wallRuns()` in `themes/paint.js` already finds straight
  stretches and free ends, and is reused).
- **Standing scenery** (the 17 standing kinds) and **the desk set** (`desk`, `chair`, `monitorFrame`, `sideTable`,
  `deskProps`) come from the Kenney kit by the slice-1 mapping where it has a piece (⭐ as built since card#15491: the
  whole desk set, the armchair, the cushion and the standing lamp are first-party models built in code,
  `plan-15491-rounder-3d-furniture.md` § 3, stood and recoloured as a file is) — each standing piece turned and
  stood against the wall its tile touches, its back to it, or behind its foot line in open floor (§ 15.3's rule W) —
  each `.glb` loaded once and
  **instanced** per placement — one `InstancedMesh` per **(primitive, material)** pair a file carries, so a file of
  three primitives is three instanced meshes (§ 6 counts them so) — **recoloured from the theme's `PALETTE`**: the
  renderer maps each piece's colour slots — its named materials, or the entries of its palette texture, whichever
  the files carry (§ 3.2's unverified note) — to palette keys (`desk.wood`, `floor.boards`, `accent.*`), the map a
  data file beside the kind map, so a cottage desk and a studio desk are the same mesh in different paint. A kind
  the kit lacks gets a first-party part list in `resources/floor/themes/<name>/pieces-3d.js` (the theme API gains
  **`piece3d(kind, inputs)`**, optional: a theme that exports none falls back to the kit's or the house theme's). A
  kit piece that carries things the kit lacks is **dressed** (card#13033, the operator's report that the 3-D snack
  tables stood bare): the kind map lists it as `DRESSED`, and the theme's optional **`dressing3d(kind, inputs)`** — the
  house theme's where a theme exports none — answers the height and depth the kit's piece is fitted to and the part
  list standing on it, in the same frame as `piece3d`'s; `floor3d/furniture-placements.js` places both. The snack
  tables are the dressed kinds: the kit's table at the 2-D table's top, and on it what each theme's 2-D picture
  carries — the house theme's cloth, coffee maker, donut box and cups, the `cottage` theme's gingham, teapot, cake stand
  and teacups — every theme dressing its own, from part builders the themes share (`themes/parts-3d.js`).
- **Which way a desk faces, and who sits where (M4).** The operator's ruling of 2026-10-06 (card#11046 comment
  10125, `FLOOR.md` § 10.4 item 2): *"The agents are sitting behind the desk, so the drawers face the agent (we
  shouldn't see the the desk drawers - we'd be seeing the other side)"*. So the sitter is on the **band side** of the
  desk — behind it, as the 2-D viewer sees it — and that is pinned as the world's `sitter.side: 'band'`: the chair and
  the character stand between the desk slab and the band (smaller `z`), the character facing `+z` (toward the 2-D
  viewer's side), the drawers on the slab's band-side face. AT-D3-38's *facing* leg (§ 8 item 2) reads exactly that:
  the sitter's `z` less than the slab's, and the desk's drawer face toward the sitter. **The monitor and the
  laptop face their users — the operator's answer to Q4 (2026-11-11, card comment 17086: *"Q4: A"*, the option as
  put: *real 3D — each monitor faces its sitter, each laptop faces its intern; the status also floats as a
  camera-facing label above each desk, readable from any angle. The 2D rulings stand for the 2D floor; the 3D
  floor follows A*).** So in the world `screen.facing: 'sitter'` (the monitor's screen toward −z, the sitter's side)
  and `lid.facing: 'intern'`; `FLOOR.md` § 13 row 59 (*"the monitors face us and show the status"*) and row 87 C1
  (the lid's BACK faces the viewer) keep binding the 2-D floor and are not reversed — the 3-D floor is a second
  rendering with its own orientation, which § 10.4's stage-2 paragraph records. **The status label** that answer
  adds is § 3.9's `status` label: the monitor's state glyph and action line, as `desk-render.js` decides them for the
  screen, floating over the desk as a screen-space element — which faces the camera by construction, every CSS2D
  label does — so the state reads at any angle, and the screen texture on the monitor's face (below) shows the same
  strings to a viewer behind the sitter. ⚠ Revision 1 claimed `door-view.js` *already places* this arrangement; it
  does not — it places a desk's top and its monitor's back as row strips (`door-view.js` L257–258) and no chair or
  sitter. Corrected.
- **The monitor's screen** carries a fact (§ 10.6 item 3) and is a **`CanvasTexture` per desk** drawn by the renderer
  from the desk model's own strings — the glyph and the action line `desk-render.js` already decides — re-drawn
  only when they change; `monitor: 'off'` is a dark material. It lies on the monitor's own screen face, in its
  plane and inside its edges as the furniture stands the monitor (`floor3d/monitor-screen.js`, the face measured off the
  monitor's model and held there by `floor-world-probe.mjs`'s `screens` leg; card#15103).
- **Lighting**: one `HemisphereLight` (sky/ground in the theme's wall and floor tones) and one `DirectionalLight`
  from the top-left (§ 10.4 item 5's one corner), no shadow maps at first (a cost with no reading yet; the contact
  shadow is a dark disc under each character, as the 2-D rim/shadow bullets have it); `MeshToonMaterial` for the
  creatures and the recoloured furniture so the two sources shade alike. The theme's `surfaces()` contract (the
  colours a chip can stand on) is unchanged because chips are labels (§ 3.9).

### 3.5 Animation — every row of the closed set, in 3-D

**The driver, the log and the clock do not change.** `wire/animation-set.js` decides what fires and `buildScene()`
emits each firing as an effect with its legs, frames, `frame_interval_ms` and the elapsed time at the paint that
drew it (`elapsed_ms`, as the painter reads it at `painter.js` L290 and L757); the 3-D renderer, like the painter,
draws what the scene says and starts nothing (§ 6.1, § 6.3). What the library replaces is the DRAWING of a frame:
each § 6.2 form is a clip on the creature's bones from `POSES`/`CLIPS` (§ 3.3) that steps, one pose per frame,
at `LOOP_FPS` (4). The property that holds: **the same step instants** — a 3-D clip steps at the loop's rate from
the same origin the 2-D loop steps from — **with a per-key offset** (§ 3.5's clock; `loopOffset(key, length)` takes
the 3-D clip's length, which need not equal the 2-D frame count), **and the walker's body moves continuously along
its route by design** (`pointAt()` is continuous, as it is on the 2-D floor) while its legs step at the clip's rate.

**The clock (B1, M1 of round 3).** One mixer per character, keyed by its **seat key or intern key** (`keyOf()`,
`internKey()` — the keys the 2-D painter's loops are keyed by), and its time is never advanced by a free clock: on
every drawn frame the renderer SETS it, and the time it sets depends on what the character is drawing —
- **a held loop** (A3, A4, A6, A7, A9, A15, A23): **`T = (now − paintedAt) / 1000 + offset(key)`** — the loop's time
  STARTS AT THE PAINT, because a held rendering carries no elapsed time (`heldRendering()` answers
  `{ animation_id, motion, form, frame_interval_ms }` and nothing else, `wire/animation-set.js` L313–321), which is
  exactly the 2-D painter's rule: its loop timer is restarted by every paint (`painter.js` L1454–1468) and steps
  from that instant; `offset(key)` is the character's own phase, the tree's `loopOffset(key, length)` in seconds at
  the loop's rate, so two characters in one state step out of phase as the 2-D floor's do;
- **an in-flight row** (a walk, a fade, a bird — every effect the scene emits with `frames` and `elapsed_ms`):
  **`T = (fx.elapsed_ms + (now − paintedAt)) / 1000`**, offset 0 — the row's elapsed time as the paint read it plus
  the time since (the painter's own `began + elapsed_ms` pinning, L757);
- **a held rendering with `motion: false`** (`reduce`, a dimmed or dark treatment, a stilled floor —
  `heldRendering()`'s `motion` false and `frame_interval_ms` null): the still form at every instant, and no time is
  set.
There is no per-action start time: the phase is in the mixer's time. **The properties, each with its test (§ 8
item 2):** at instant `T` a character's bone pose equals the pose its clip names at frame `⌊T × fps⌋ mod length`,
`fps` from `frame_interval_ms` — the observable is the POSE (the pose id, or the bone transforms), never a walker's
position; two characters in the same held state read at one instant show different poses when their offsets
differ by a frame; a held loop repeats and an edge clip plays once and holds its last pose; a held `motion: false`
rendering shows its form's still pose at every instant; and a long task between frames moves nothing the scene did
not, because the time is set and not accumulated (plant: the mixer advanced by a delta instead of set → a stalled
frame drifts the pose from the clip's). The library's clip, action and time API is the starting point, to confirm in
slice 5. The position of a walker is `route.js`'s `pointAt(effect, T × 1000)` lifted by `worldOf()`; its heading is
the leg's direction, so a character walking away is seen from behind — which is the ruling's point and a
billboard's failure.

**The frame loop, its stop and its restarts (M2, M7; round 3's M1).** The renderer runs a frame loop **only while
something is in flight**: an effect with `frames > 0` whose `T` is under its span, **a held rendering whose
`motion` is true** (so `frame_interval_ms` is a number — under `reduce` or a dimmed treatment `heldRendering()`
answers `motion: false` and null, and nothing runs), a cut-away tween, or the camera still settling under damping;
it stops the first frame none of those holds. **It restarts on** a paint, a camera gesture (the controls' own change
event wakes it, so a drag under damping is drawn to rest), a clip's start, **and a resource becoming ready** — a kit
file parsed, a face or plane texture rasterised, the art modules answered — so a scene that was drawn before its
models arrived is drawn again when they do. **With the camera still and only held loops running, the loop draws at
most one frame per `frame_interval_ms`** (a property: a 4-fps loop needs no 60-fps draw; the test counts frames
over a second of rest). This is the painter's own rule — *THE ONE TIMER HERE is a held loop's own frames* — in the
renderer's terms; `FLOOR.md` § 6.3's timer bullet states it as the rule; the browser leg reads the stop, the restart
on a late resource and the frame count (§ 8 item 5). Built in slice 4 with the renderer (M6).

| Row | Class | 3-D counterpart | Changed in the set? |
|---|---|---|---|
| A1 arrive, A2 depart (and the walk note's 6a turn-back, AT-D3-36) | edge | the `walk` clip stepping through the route's `walk` legs at `pointAt()`, standing on every other leg, heading per leg; the leaves two sliding boxes at `leafLevel()`; the call plate a pressed box; the cab interior behind the doorway as a dark box (the cab's own drawing stays the modal's); `turnRound()`'s legs are legs | no |
| A3 work | held | the clip of the desk's work act (`FLOOR.md § 6.9` item 6), `work` (`type-a`/`type-b`) for one that types; blink = the face texture's two frames (open, closed) at the loop's cadence — `faceDocument()` takes `blink` | no |
| A4 think | held | `think` (`lean-back`), the same blink | no |
| A5 tool-swap | edge | the screen texture cross-fades over 250 ms — two textures, opacity | no |
| A6 idle | held | pose `asleep`: on its chair, slumped forward onto the desk or leaning back in the chair, the lean its own (§ 16.3); the three z's as **labels over the scene** (`CSS2DObject`s at `headClear()`'s point lifted by § 3.1's height rule), lit in turn as today's `sleepDocument` does — they are § 10.4 item 6's labels already | no |
| A7 attention, A9 unknown | held | pose `raised-hand`; the marker a label over the scene with the sleeper's pulse | no |
| A8 stalled | held | pose `head-in-hands`, static; on a desk stuck on its account, the star on the strap's padlock label (`FLOOR.md` § 5.1) | no |
| A10 intern-arrive / leave | edge | the chibi `walk` clip, the laptop fade a material opacity | no |
| A11 badge-raise, A12 gauge | edge | labels — the facts card's badge fades in; the gauge is the drill-down's and the card's | no |
| A13 retire | edge | the desk group removed | no |
| A14 feed-pulse | edge | the status strip's, unchanged | no |
| A15 catching-up | held | the screen texture's replay marker | no |
| A16 desk-move | edge | the `walk` clip between desks | no |
| A17 room-tick | edge | the clock hands' rotation set, the sky colour set — a cut, as today | no |
| A19 envelope, A22 portal-bird, A20 broadcast-pulse | edge | the bird a small first-party part list (body, two wings, beak) on the arc `bird.js` gives, the envelope a box under it; the ring a flat annulus on the plane expanding once | no |
| A23 intern-type | held | `intern-type` (`sway-l`/`sway-r`) on `body` | no |
| A24 laptop | edge | opacity over `LAPTOP_FADE` frames | no |
| A25 snack, A26 restroom | held | the `walk` clip to the table/door; at the snack table the act's poses with the cup or donut in hand (FLOOR.md § 6.6 item 4's *The act at the table*); the food thought a label; the restroom leaf a sliding box, the slider's field a texture | no |
| A18, A21 | retired | nothing | no |

**Finding: the closed set is unchanged** — 26 ids, no row added, none re-cut; the one column that moves is HOW a
form is drawn, which § 6.2's Animation cells describe in words a 3-D rendering still satisfies (a walk is a walk).
`TheAnimationSetIsTheDocumentsClosedSetTest` is the control. The **reduced-motion forms** are drawn from the same
effects with `frames: 0` (the scene already emits them so under `reduce`), each shown at its still pose; camera
damping is off under `reduce` (§ 3.6).

### 3.6 The camera

**Gestures — the operator's answer, Q2 A (comment 17079): orbit + pan + zoom about a target on the floor,
right-drag panning, two fingers on touch.** A walk mode was offered and not chosen; it is not designed.

**The gestures, through `OrbitControls`, which reads the pointer itself on the stage:** left-drag or one finger
**rotates** (`mouseButtons.LEFT = ROTATE`, `touches.ONE = ROTATE`, the defaults); **right-drag** and a two-finger
drag **pan** the target across the floor (`RIGHT = PAN`, `TWO = DOLLY_PAN`, the defaults — `screenSpacePanning`
false, so a pan slides along the floor plane rather than the screen's); the wheel and a pinch **dolly**
(`enableZoom`, the default). **Alt + a left-drag raises and lowers the eye** (the operator's answer A on card#13033 to
*"is there a way to adjust the height of my perspective from the floor?"*): the renderer's own `pointerdown` listener,
added before the library's, takes an Alt + left press and stops it there, so the library neither turns nor pans for
it, and the drag's vertical movement is handed to the acts' `rise(dy)` (below); every other press is the library's,
Shift + a left-drag its pan as before. This restores the right-drag pan the operator dropped for stage 1 (`FLOOR.md` § 14
item 49: *right-drag is the browser's default*) — dropped there because a fixed pose cannot be panned; here the pan
is the ruling's *move around*, and the operator chose it. The stage suppresses `contextmenu` (the library's
`connect()` already prevents it on its element). ⚠ **This is the one page whose pointer gestures do not come
through the house wire** (`wire/camera-gestures.js`): the library IS the pointer reader here, which the operator's
library ruling asks for; `FLOOR.md` § 4.5's amendment says so, and `TheCameraWireIsOneForEveryPageTest` holds the
2-D pages and the building view as before, reads `cameraGestures(` in `floor/painter-renderer.js` (its one home on the floor pages, the contract's `gestures`), and is given the 3-D floor route by name as the page that does not wire
`cameraGestures(`. The keys stay the house wire's (below).

**Limits that follow from the ruling** (`floor3d/view-limits.js`, pure — `limits(extent)` answers the figures the
controls are configured with, and the probe reads it):

- **Elevation**: `minPolarAngle` = 0 (straight down), `maxPolarAngle` = **88°** from vertical (*just above the floor
  plane* — 2° keeps the floor a surface rather than a line; one constant, § 12 item 2);
- **Never below the floor** — one guard, and the arithmetic that makes a second one dead (canon #6): the polar limit
  keeps the camera above its TARGET's height, and the target's box (next bullet; as built, its height bound) keeps
  the target at or above the plane — so the camera's `y` is `target.y + d · cos(polar) ≥ 0 + d · cos(88°) > 0` for every `d > 0`. **The near
  plane's bottom corners are above the floor too** (the review's minor): with `near` = **0.05** units the lowest
  corner of the near plane sits `near · (cos 88° + tan(fov/2) · sin 88°)` ≈ 0.022 units under the eye, and the eye is
  at least `1.2 · cos 88°` ≈ 0.042 above the plane, so the corner is ≥ 0.02 above it — `near` is 0.05 and not 0.1
  because at 0.1 the corner would be 0.003 BELOW the plane at the limit; the probe asserts the corners' `y` over a
  grid of targets, polars and the minimum distance (§ 8 item 3), and the browser leg's plant widens the polar limit
  past 90° and reads the camera's `y` under a drag that pushes down (§ 8 item 5). No collider and no third guard:
  the review's stop rule applies, and none was needed;
- **Within the floor — the target's box clamp** (superseded: the clamp holds the eye, the ⭐ note at this bullet's end): after every controls update the renderer clamps the target into
  the extent box (`y` from 0 to `ROOM_H_U`, the range the eye's rise moves it through) and, if it moved, moves the
  camera by the same vector — three lines in
  `floor-paint.js`, the box `view-limits.js`'s. Why not the library's target radius: that is a sphere about a point,
  and the floor is a box. **One clamp**: the keyboard acts (below) write the target through the same controls and
  are clamped by the same lines — there is no second clamp in `view-limits.js`;
  ⭐ **As built (card#13033, the eye moves in — `FLOOR.md` § 4.5): the clamp holds the EYE, not the target.** The
  box above stopped a pan with the target at the back edge and the eye still the fit's 22-odd units in front, so the
  viewer could never enter the office; and the clamp's `update()` after it re-applied the damped pan still owed,
  leaving the drawn target past the band's face, which the cut-away then counted as the band between — the back
  wall's drop. Now `view-limits.js`'s `confine()` (pure) holds the eye in front of the back wall's face and inside
  the floor's sides, each by the near plane's reach, and in front no farther out than the dolly limit; the target
  keeps only its height. A move that would carry the eye out is resolved by what moved, taken in two parts: the
  target's move with the previous offset slides the pair back by its overshoot (a pan stops at a wall and slides
  along it, distance and angles kept); then the offset's change about that target brings the eye along its line to
  the legal distance nearest the update's, the dolly minimum to its limit (a turn or a dolly out at a wall comes in,
  never nearer than the minimum — nearer, the near plane's corners would dip under the floor, so the turn stops; a
  dolly toward a target past the back wall stops at the wall), or keeps the previous offset where that line has no
  legal point. `confineControls()` writes it into the controls, drops the damped pan still owed on a slid axis,
  turns the camera to the target and sets the controls' own last pose to the held one — the library tells a change,
  and so the renderer's wake, from that pose, and a pointer move pushing the eye at the wall again would otherwise
  read as no change and rest the camera where no frame drew it — and nothing updates the controls after it. `floor-paint.js`'s one `clamp()` calls
  it after every update: the frame, every act, a label's focus. The accepted cost: at the fit a view turned off the front
  past the angle whose sine is the floor's half-width over the eye's distance along the floor is brought in (about
  27° on the-burrow, `asin(10.05 / 21.9)`); inside the office the orbit's centre lies past the back wall, so a
  turn there swings the eye along the walls; and since a pan walks — the operator's answer A on card#13033: the eye's
  height, pitch and facing kept, no step down, no tipping to look down, the target never forced into the office —
  the eye at the back wall from the opening view looks past it, the room having left the frame below; a walk at desk
  level starts from an eye brought down first with Page Down, which once the target is on the floor lowers the eye
  alone, tilting toward level (the operator's answer to Q4, `camera-acts.js`'s `lift()`). A build that held the
  target in the office instead, the eye closing in on it at the wall, was reverted on that answer.
  `configureControls()` is the controls' and camera's one configuration, the renderer's and the probe's;
- **A pan slides along the floor, never up the screen (M5)**: the library's `screenSpacePanning` is set explicitly to
  the floor-plane mode (to confirm in slice 4); the property — a vertical pan gesture leaves the target's `y`
  unchanged and moves it along the floor — is the browser leg's (§ 8 item 5);
- **Distance**: `minDistance` = **1.2 units** (one character's height: closer than that the near plane cuts a head),
  `maxDistance` = 1.5 × the fit distance of the extent — stage 1's `fitDistance()`, which takes the stage's aspect
  and is therefore **recomputed on every resize**, as on every change of the extent (the limits and the entry pose with it), the camera moved to the
  new entry pose only while the viewer has not moved it since it was last there; far enough to see the
  whole floor with a margin, not so far that it is a dot. **At the dolly limit the wheel is released to the page**
  (the 2-D pages' rule at the drawing's edge, `FLOOR.md` § 4.5): a wheel that would move the camera no closer or no
  farther scrolls the page instead — to confirm in slice 4 against the library's wheel handling; the test: a wheel at
  the limit changes `scrollY` and not the distance;
- **Far plane and decals**: the far plane is past the fit's maximum distance with a margin, and the face patch, the
  ground shade (§ 14) and the status's surfaces stand off the geometry they lie on by enough that no z-fighting shows at any
  distance the limits allow — a property read by eye on the sandbox at slice 4 (a z-fight is a shimmer no node probe
  sees) with the near and far figures printed by the leg;
- **Entry (B2)**: the target at the extent's centre, the camera at azimuth 0 (in front) and **polar 50°** — stage
  1's home tilt, so the floor opens as the slab showed it — at the fit distance: set directly from those spherical
  figures, never by a library fit (`camera-controls`'s fit rounds to an axis view; `OrbitControls` has none). *Fit the
  floor* is the same pose, re-derived on resize, and a resize, a phone's rotation or a change of the floor's own size takes it again while
  the viewer has not turned, panned, zoomed or raised the view or gone to a desk since (the slip of a click or a tap, less than
  a drag, is none of these, but an Alt + left press raises the view and counts from its first pixel); a view they moved stays where it is. A setting, no glide (§ 6.5), and it ends a glide under way. The browser leg asserts the polar angle
  is 50° ± 0.5° at entry and after *Fit*. The pose is first taken once the stage's size is reported and a floor is painted, never
  before: a tab opened in the background paints the floor and measures nothing until it is shown. ⚠ **As built (card#15491): the entry's polar is 36°** — the operator's choice
  among rendered angles (`FLOOR.md` § 12's *Floor 3-D camera*) — and the browser leg reads `HOME_POLAR`. ⚠ **As built (card#13033, the operator's *"fit the entire floor in the full
  available width of the browser"*): the entry's distance is not the sphere's fit** but the least at which the room
  box's eight corners project inside the stage less `ENTRY_MARGIN` (8 px) — `stack-model.js`'s `framingDistance()`,
  the focus pose's search — so the floor spans the stage's width, or its height on a stage too short for that; the
  `maxDistance` above keeps the sphere's reach, 1.5 × the farther of that fit and the entry's distance (`FLOOR.md`
  § 12's *Floor 3-D camera*);
- **Smoothing**: damping on with motion, **off under `prefers-reduced-motion`** (read once at construction,
  `floor/main.js`'s rule) so every move is a cut; the loop of § 3.5 runs while the view settles.

**The keyboard reaches rotation and tilt — a seat ruling (M3, § 12 item 3), consistent with `/building` where the
arrows turn the view:** `←`/`→` rotate (azimuth), `↑`/`↓` tilt (polar, within the limits), **Shift + arrows pan** the
target along the floor, **Page Up / Page Down raise and lower the eye**, `+`/`−` dolly, *Fit the floor* the entry
pose. **The keys are wired where the 2-D page's are
— in the hoisted page `floor/floor-page.js`, by `wire/camera-keys.js`'s `cameraKeys()` and `offerKeys()` — over the
act set the RENDERER CONTRACT supplies (M4, § 4)**: `floor3d/camera-acts.js` is the 3-D renderer's act set — `drag(dx,
dy, modifiers)` with `modifiers.shift` deciding pan over rotate/tilt, `zoomStep(n)`, `rise(dy)` and `riseStep(n)` lifting the
target and the eye by one vector — the drag's `dy` px of the scene at the target's distance (the library's own pan
rate), a key's `n` steps of `RISE_STEP`, a share of the room's height (`FLOOR.md` § 12's *Floor 3-D camera*) — so the view's direction and distance are
kept and the clamp holds the height in the box — `fit()`, `camera()` answering
`{ bounds }` for the wire's gate — each a call on the controls' public rotate, tilt, pan and dolly methods (to
confirm in slice 4) ending in an update and the clamp; the arrows' step is the per-pixel turn constant the building
acts hold today, **hoisted to `wire/camera.js` beside `PAN_STEP_PX`** at its second caller. **The keys wire is
extended by one optional argument**: `cameraKeys()` hands the key event's modifiers (`{ shift }`) as `drag()`'s third
argument (the 2-D acts read two and ignore it, as they ignore `pan()`'s point since stage 1; L69 already lets a
Shift-arrow through, refusing only Ctrl, Meta and Alt). Page Up and Page Down are handed to `riseStep()` as one
step each — only on a screen whose acts offer it, so on the 2-D pages they stay the browser's and scroll.
`offerKeys()` advertises `+ - ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp
Shift+ArrowDown PageUp PageDown` (`floor3d/camera-acts.js`'s `SHORTCUTS`). The library's own key listener is never
connected, so the keys have one reader.

**Keyboard focus** on a desk's label (`:focus-visible`, stage 1's predicate) moves the target to that desk (the
target set and the camera moved by the same vector, through `update()` — a cut under `reduce`) and leaves the
distance and angles — the browser's scroll-into-view, as stage 1 argued it under WCAG 3.2.1; the status line
(`role="status"`) names the desk.

### 3.7 Through walls, desks and characters — occlusion and cut-away

- **Nothing is a camera collider (B1).** Walls and the band are never colliders: the cut-away below is what handles
  the walls (the band it no longer lowers: the eye never stands behind it, this section's ⭐ notes), and a collider on a wall would stop the eye at a wall the cut-away has already lowered. Desks are not
  colliders either, **chosen and justified**: a camera that dollies into a desk clips it by the near plane and the
  same gesture reversed un-clips it — a transient the viewer chose, as in every orbit viewer; the minimum distance
  (1.2 units from a target that is a desk's point) keeps the eye out of the slab for every target but one chosen
  deep inside a desk's box by a pan, and a four-rays-a-frame collision test against every desk to defend that one
  case is machinery for a state the viewer causes and reverses. Characters are never colliders for the same reason.
  With no collider the library needs no collision support, which is what let § 2.1 choose `OrbitControls`.
  ⭐ **As built (card#13033): the eye is bounded by the office's back and side walls** (§ 3.6's as-built note) —
  a bound on where the eye stands, applied after the library's update, not a collider: nothing is tested against a
  wall's mesh, and the internal walls stay the cut-away's.
- **Walls between the eye and the target are cut away.** Each render, one ray from the camera to the target over
  the wall and band meshes; every wall it meets is **lowered** to `CUTAWAY_H` = 0.15 units (its foot strip — the 2-D
  rule's *every other wall shows only its top edge*, kept as the cut-away's form) over **150** ms (a cut under
  `reduce`), and restored when clear. The decision is pure — `cutaway(camera, target, walls)` → the set of ids — and
  the renderer scales; the probe plants a wall on the segment and reads the set. **Walls are instanced one per wall
  run so each lowers on its own** (per-instance transforms; the two heights two instanced meshes — M1's count), to
  confirm in slice 4. **The band is a wall for this rule** (superseded — the ⭐ note at this bullet's end): when the ray meets it — a target near the band seen from
  behind the room — the band lowers to its foot strip **with everything on it**: the elevator's doorway and its
  leaves, the clock, the windows are the band's children and go down with it, and a ride or an A1/A2 door motion in
  flight keeps animating at the foot (nothing stops; the motion is just low), restored with the band when the camera
  comes round. What a viewer behind the room sees is the room open from the back — the desks, the sitters and the
  labels in full. ⚠ **When the band is actually on the ray (B1):** at a polar of 50° the ray from the eye descends at
  40° to the horizontal, so it crosses the band's top (`ROOM_H` = 1.6 units) only where the target is within
  `1.6 / tan(40°)` ≈ **1.9 units** of the band's plane along the view; a target at the floor's centre rotated to the
  back sees OVER the band. The browser leg therefore **places the target first** — a pan to within 1 unit of the band
  — then rotates to the back and reads the band at `CUTAWAY_H`, then to the front and reads it restored (§ 8 item 5);
  a leg that rotated from the centre would pass with the cut-away deleted. Built in slice 4 with the renderer (M6).
  ⭐ **As built (card#13033): the band is no longer a body of the cut-away.** With the eye held in front of the
  band's face (§ 3.6's as-built note) the eye is never behind the room, so the case above has no route; and with the
  target free past the face — where a pan into the office leaves it — the band's body would be met by every such
  segment and drop with the eye in front of it, which is the defect the operator reported. `cutaway()` tests the
  walls alone; the band always stands — nothing lowers it, so no browser leg reads its height — and the browser leg's
  `cutaway` row lowers a wall looking level across the floor and holds the eye in front of the face turned there.

- **Desks and characters are never cut away**: they are the facts; a desk between the eye and the target is a
  reason to orbit, and the labels (§ 3.9) stay readable over it because they are screen-space.
- **Labels through walls**: `CSS2DRenderer` hides nothing by occlusion (it tests depth range only); a name behind
  a wall shows through — accepted, and the right thing for a label (the overlap cull of stage 1,
  `cullOverlaps()` over the projected boxes, is reused unchanged for contention).

### 3.8 The 2-D floor page, the routing, the ride and the lobby

- **The 3-D floor is a route of its own — the operator's answer, Q3 A (comment 17079: *beside first*) — and its
  grammar is `/floor/{floor}/3d[/{seat}]` (B2).** The drill-down form `/floor/{floor}/{seat}` already exists (§ 4.4;
  `routes/web.php` L33, the seat route after the floor route) and **its `{seat}` is unconstrained** — the route carries
  no `where`; `Slug::SEAT_ID` (`[a-z0-9][a-z0-9-]{1,47}`) governs where seats are MINTED, not the route — so
  `/floor/aimla/3d` today is a drill-down on a seat named `3d`. The 3-D routes are
  therefore **registered before the seat route** — `/floor/{floor}/3d` (`floor3d.view`) and `/floor/{floor}/3d/{seat}`
  (`floor3d.seat`), `{seat}` left unconstrained as today's is — **registration order alone decides** (m1: today's
  behaviour is kept and no constraint is added), and **`3d` is reserved where seats are minted**: `App\Fleet\SeatTokens::issue()`
  answers a `SeatTokenRefusal` of its own for the seat id `3d` — beside its `notASlug` refusal, L80–84 — which both
  callers that mint, `IssueIngestToken` and `Admin/SeatTokenController`, already return by name (m2; its test is
  slice 4's; `SeatOption` is untouched), so no seat can ever be named by the route's own segment; the route test of § 4 holds the order, and a route-cache build (`php artisan
  route:cache`, which the deploy runs) is the check that both register. Why this
  grammar and not `?view=3d` or `/3d/floor/{floor}`: the drill-down URL must keep the seat as its last segment, which
  every link the page writes already assumes (`routeOf()`), and a query member would be lost by `routeOf()`'s rewrites
  on the first paint and the panel's open and close (`floor/main.js` L186, L277–278, L439). **The route kind is a
  parameter of the hoisted page** — `startFloorPage(document, window, { renderer, route: '2d' | '3d' })` — and
  `routeOf(floor, seat)` and `seatSegment()` (today `floor/main.js` L166 and L178, which read `location.pathname`'s
  segments) derive from it: with `route: '3d'` the floor segment is followed by `3d` and the seat is the segment after
  it, so a reload of `/floor/aimla/3d/mezzanine-solo` opens that desk on the 3-D floor and the first paint's
  `replaceState` writes the 3-D form back, never the 2-D one. The test (§ 8 item 5): the 3-D URL survives the first
  paint and a reload, with and without a seat. The view `floor3d.blade.php` carries the same header, status strip,
  failure statements and list view (`desk/desk-list.js`, shared) as `/floor/{floor}`, the stage in the drawing's place,
  the gesture hint under it; a *2D* pill back to `/floor/{floor}`; **the floor page's camera row gains a separate
  *Floor in 3D* pill to it, and the *3D* pill keeps opening `/building`** (ruling 2 of 2026-11-09 stands; whether two
  pills read well is confirmed at the slice-4 reading); the building view's focus pose gains a *Walk this floor* link
  to it. ⚠ Superseded 2026-11-20 (`FLOOR.md` § 13 row 118): the building view is retired, the *3D* pill to `/building`
  is gone, and the floor page's pill to the 3-D floor reads *3D*. The ruling says the 3-D view replaces the oblique **for the floor view**; the route swap — `/floor/{floor}`
  serving the 3-D view and `/floor/{floor}/2d` the drawing — is one route change in a slice of its own after the
  operator's reading (slice 7), so that every floor test stays the control until then and the reading decides the
  default. Why not replace from the first slice: the 2-D page is the reading view for every name at any size (stage
  1's *Read this floor* rests on it), the door view and the building slabs draw through its painter, and a default
  nobody has read is the wrong default.

- **The elevator ride** is unchanged in substance: the floor's elevator is a doorway in the band with its leaves
  (§ 3.5), **a control** as today (`role="button"` on the doorway's label, Enter/Space/click → the page's `ride`); the
  ride is the modal cab (`floor/cab-panel.js`, `floor/cab-paint.js`, `wire/ride.js`, `wire/ride-page.js` — *one ride,
  one cab, one module*, `FLOOR.md` § 4.5), its door view in its own projection (`plan-12987`), and the arrival a
  navigation to the destination's **3-D** route when the ride began on one (the destination route is the origin
  route's kind; where the handover `wire/ride-page.js` writes carries it is the slice-6 coder's to read — one member
  of the record it already hands the destination page, not a second record). The lobby is untouched: its room is
  the operator's ruling of 2026-10-20 and its cab reaches `/floor/{floor}` as today.
- **Routing and the walks** are `route.js`'s, unchanged: the lattice is scene px, a walker's point is a plan
  point, `walkerSize()` stays the body the lattice keeps clear (its `w` is the world body's width over `UNIT` by
  construction), and the Y-sort (`floorStackOrder()`) is not called by the 3-D renderer — the depth buffer is the
  order. `walkerSize()` is NOT re-derived: § 3.1 shows the world height falls out of the same arithmetic.
- **The map-projection refusal** stands on the reason § 10.3's bullet already proposes: a map is a plan, the
  renderer gives it depth, a tile that carries depth of its own is a picture inside a projection.
- **`wire/camera.js`, `wire/camera-view.js` and `wire/camera-gestures.js`** stay for the 2-D pages and the building view's pictures, reached on the floor pages only through `floor/painter-renderer.js` (the renderer contract, § 4); the 3-D floor runs none of them.

### 3.9 Labels — names, chips, facts, bubbles, notices

§ 10.4 item 6's *labels over the scene* are, in 3-D, **HTML elements positioned by `CSS2DRenderer`**: per desk a
**name** (`<a>` to the drill-down, `FONT_NAME`), the **status** (the operator's Q4 answer, comment 17086: the
monitor's glyph word and action line — the strings `desk-render.js` decides for the screen, `monitor: 'off'`
drawing the label's *off* form — computed by `floor-world.js` as a label of kind `status` at the height `MONITOR_TOP`
over `SCALE` plus a line, and, being screen-space, facing the camera from every angle; since the operator's ruling of
2026-11-19 it hangs beside its sitter on the viewer's right from that height rather than over the monitor, the bubble
standing on the same point — `FLOOR.md` § 12's *3-D thought plaques*), a **state chip**, the **facts card** (the plated facts the painter draws:
label, currency, lag, gauge, badges, flag, quiet age — the same strings `desk-render.js` decides, the same
`.visually-hidden` rule for culled ones), and the **bubble** (what the agent is working on, `task-bubble.js`'s lines), each at
§ 3.1's `anchor3d` height (the bubble beside its sitter, over the status); **within one desk the labels' order is fixed — name, status, chip, facts, bubble, then the desk's props (`FLOOR.md` § 5.1: the pennant, the strap's padlock, the in-tray) — and
the desks are in `readingOrder()`**, so the container's document order is that sequence per desk in that desk
order, the status label second so a screen reader hears the desk's state right after its name; per floor the **notices** and the **overflow strip** as a flowed list under the stage (a
strip is a list of desks without a slot; in 3-D they stand on a bench past the floor's front edge, as the 2-D strip
is a row below it — `placeDesk()` already positions them, and the world lifts them like any desk). Every label is in
the page's accessibility tree in reading order (stage 1's `readingOrder()`), whatever the camera shows; the list
view below the stage is the floor page's own. **Document order is reading order, on every render (the review's
minor):** the renderer inserts each label's element into the CSS2D container itself, at its reading-order index,
BEFORE the first `render()` that would append it — `CSS2DRenderer` appends only an element that is not already a
child — and a desk that arrives after the first render (a fetched seat, a displacement) is inserted at its index
the same way, never appended; the probe plants a late-arriving desk and reads the container's children in
`readingOrder()`. The fallback (§ 7) never constructs a `CSS2DObject`, so the elements flow.

## 4. Modules, and the DOM-free split

| Module | DOM / WebGL | Owns | Driven by |
|---|---|---|---|
| `floor/floor-page.js` (hoist, M6; round 3's M2) | DOM | **the floor page's wiring with the renderer a parameter, and the camera the renderer's** — what `floor/main.js` does today (its `livePage()`, `startFloorScreen()` with the page's `paint`, `ridePage()`, the age ticker, `loadArt()`, the panel, the keys wire, the surface, the reduced-motion read, the lobby href, `routeOf()` and `seatSegment()`): `startFloorPage(document, window, { renderer, route })`, where **`renderer` is the contract `{ create(art, { screen, hooks }) → { paint(frame), refresh(view), paintCab(host, ride), cabTheme(dialog), show(view), current(), fit(), resize(surface) }, gestures(stage, show), keys: { acts, shortcuts, camera } }`** — **`create()` runs after `loadArt()` has answered, as `createPainter()` does today, and it is at `create()` that the camera is wired and `keys` and `gestures` are bound** (the page offers nothing and wires nothing before it; `cabTheme(dialog)` is today's `painter.cabTheme(cab.dialog)`, `floor/main.js` L427, as a contract member) — **the renderer SUPPLIES the camera**: `show` and `current` are the view the page shows and reads, `fit` is *Fit the floor*, `resize` is what the page's `ResizeObserver` calls, `keys.camera` is what `offerKeys()` and the keys wire's gate read, and the painter's camera argument (`painter.view(camera)`, today `floor/main.js` L147) is inside the 2-D renderer — so **`floor-page.js` never imports `wire/camera.js`, `wire/camera-view.js` or `wire/camera-gestures.js`**: the 2-D renderer, **`floor/painter-renderer.js`** (the one home of `cameraGestures()` and `cameraView()` on the floor page, m6), wraps today's `cameraView((camera) => painter.view(camera))`, `screen.camera`/`pan`/`zoom`/`pinch`/`drag`/`zoomStep` and `screen.fitFloor()` → `glideTo`, and the 3-D renderer's `show`/`current`/`fit`/`resize` are the controls' (§ 3.6) and its `gestures` connects them; `gestures` wires the pointer, **`keys` supplies what `cameraKeys()` and `offerKeys()` are given (M4)**; `route` is `'2d'` or `'3d'` (B2); `floor/main.js` becomes the thin caller handing the painter renderer, `floor3d/main.js` the second, handing the world renderer; **no second copy of the page wiring**. **The source-shaped tests that read `floor/main.js` today, each re-pointed (M3)**: `FloorPageWiringTest` (the ids and the wiring → `floor-page.js`; `floor/main.js` holds the one `startFloorPage(` call), `TheCameraMovesTheViewerAndNeverTheFleetTest` and `TheCameraWireIsOneForEveryPageTest` (`cameraGestures(` once → `painter-renderer.js`; `cameraKeys(` once → `floor-page.js`), `TheListViewRendersEveryDeskMemberTest` and `TheKeyPrimitiveIsTheOnlyKeyBuilderTest` (their greps over `floor/main.js` → the three files), `TheArtRouteServesOnlyWhatTheGatesJudgedTest` (`loadArt()`'s specifiers → `floor-page.js`), `CoordModuleWiringTest` and `DrillDownModuleWiringTest` (import-graph roots → `floor/main.js` still the root, the walk reaching both), `BuildingPageWiringTest` (its `createPainter(` without `omit` read → `painter-renderer.js`), `fleet-client-probe.mjs` (no change: it drives the screen, not the page). **Unedited across the hoist, the behaviour control: `tools/design/floor-ride.browser.mjs`'s rows and the floor's `browser-smoke` rows** | every floor page test as the control, re-pointed as named; the browser rows unedited and green |
| `floor/floor-world.js` (new) | none | `floorWorld()`, `worldOf()` (hoisted from `stack-model.js`, which re-exports it), `anchor3d()`, the heights in units (`ROOM_H_U`, `PARTITION_H_U`, `DESK_H_U` from `door-view.js`'s cm over its `SCALE` and `UNIT`), the placement of every desk, sitter, piece and walker | `floor-world-probe.mjs` under `DrivesTheScene`'s shape: every desk, intern, piece and walker of `fx-snapshot-4` and the snack, restroom, intern-walk and turn-back fixtures placed; AT-D3-38 (§ 8 item 2) |
| `floor/floor-walls.js` (hoist) | none | `wallBodies(maps, rooms)` — the edge/partition classification out of `door-view.js`, which calls it | `door-view.selftest.mjs` (control) |
| `resources/characters/creatures.js` (changed, M7) | none | per species `shape` — the half-outline, the features with their anchors, the face/hat/neck/hand anchors — read by `build()` (2-D) and by `creatures-3d.js`; `faceDocument()` | `tools/characters/selftest.mjs`: the sheet pixel-equal per species before and after; `distinct.browser.mjs` unchanged |
| `resources/characters/creatures-3d.js` (new, a manifest row) | none, no Three | `bodyParts()`, `chibiParts()`, `BONES`, `POSES`, `CLIPS` | `tools/characters/selftest.mjs` gains the 3-D legs (§ 8 item 2) |
| `floor3d/view-limits.js` (new) | none | `limits(extent)`: the polar and distance limits, the near plane, the target's box (as built, card#13033: the eye's bound and the target's height, held by `confine()`; the controls set by `configureControls()`), the entry pose; `cutaway()` | `view-limits-probe.mjs` |
| `floor3d/camera-acts.js` (new) | none (the controls injected) | the renderer contract's `keys.acts` (§ 3.6): `drag(dx, dy, modifiers)`, `zoomStep(n)`, `fit()`, `camera()` — each a call on the injected controls' public methods and an update, to confirm in slice 4 | `camera-acts-probe.mjs` with a stub controls object recording the calls |
| `floor3d/creature-paint.js` (new) | Three | a part list → one skinned mesh over one skeleton per character (§ 3.3's two-call property), the face texture, `POSES`/`CLIPS` → stepping clips, one mixer per character with its time set per § 3.5 — the library's skinning, clip and mixer classes the starting point, to confirm in slices 3 and 5 | the browser leg; `sheet3d.browser.mjs` (slice 3) |
| `floor3d/furniture.js` (new) | Three, `GLTFLoader` | the kit's files loaded once, the kind → file map (data, in `resources/floor/models/kenney-furniture-kit/map.js`, a manifest row), the palette recolour map, one `InstancedMesh` per (primitive, material) per theme; where each placement stands is `floor3d/furniture-placements.js`'s (pure, a dressed piece's two placements included) | the browser leg; the map's totality under node (every standing `KINDS` member and desk part maps to a file or a `piece3d`, every `DRESSED` kind to a file the house theme dresses); `snack-dressing-probe.mjs` (`TheSnackTablesAreDressedIn3dTest`) |
| `floor3d/svg-texture.js` (hoist) | DOM | `pictureSvg()` and the SVG → canvas → `CanvasTexture` step out of `building/floor-picture.js`, which calls it | `picture-probe.mjs` (control) |
| `floor3d/floor-paint.js` (new) | Three, `CSS2DRenderer`, `OrbitControls` | the renderer over `#floor3d-canvas`: plane, band, walls, pieces, desks, characters, walkers, labels (inserted in reading order), lights, the controls configured from `view-limits.js`, the target clamp after `update()`, the cut-away applied, the frame loop of § 3.5, `renderer.info` exposed for the budget leg | the browser leg |
| `floor3d/main.js` (new) | DOM entry | `startFloorPage(document, window, { renderer: worldRenderer, route: '3d' })` and the WebGL check — the second caller of the hoisted page, nothing else | `Floor3dPageWiringTest` (the ids both ways, `startFloorPage(` once with `route: '3d'`, `createPainter(` absent, `cameraGestures(` absent, `OrbitControls` imported from the vendored addon only, `listenToKeyEvents` nowhere) |
| `server/routes/web.php`, `resources/views/floor3d.blade.php`, `App\Fleet\SeatTokens` | — | `GET /floor/{floor}/3d` → `floor3d.view` and `GET /floor/{floor}/3d/{seat}` → `floor3d.seat`, both registered before the seat route, which stays unconstrained (m1); `SeatTokens::issue()` refuses the seat id `3d` with a `SeatTokenRefusal` of its own (m2); the 3-D view's chrome — header, status strip, camera row, list view — in **one Blade partial shared with `floor.blade.php`** (hygiene, slice 4's scope) | `EveryModuleAPageLoadsIsVersionedTest::pages()` gains the route; a route test that `/floor/x/3d` resolves to `floor3d.view` and `/floor/x/3d/s` to `floor3d.seat` with `s` the seat, that `/floor/x/s` still opens the drill-down, and that `route:cache` builds; `SeatTokens::issue()`'s refusal of `3d` seen red on a planted acceptance, through both minting callers (slice 4) |
| `App\Support\PublicAsset::moduleMap()` (changed) | — | the one bare entry `"three"` → `url('js/vendor/three/three.module.js')` | `EveryModuleAPageLoadsIsVersionedTest` admits one bare key by name |
| `App\Floor\FloorAssets::SERVED` (changed, M5) | — | `'.glb' => 'model/gltf-binary'` | `TheArtRouteServesOnlyWhatTheGatesJudgedTest`'s row |
| `bin/asset-provenance.py` (changed, M5) | — | `.glb` in `ASSET_BINARY_EXTENSIONS`; Gate 2's fourth clause (§ 3.2) | `bin/asset-provenance.selftest.py`'s clause 4 REDs (one per refusal) and GREEN |

## 5. The libraries — vendoring, pinning, attribution

- **Three.js addons** (`GLTFLoader.js`, `BufferGeometryUtils.js`, `SkeletonUtils.js`, `CSS2DRenderer.js`, `SVGLoader.js`,
  `OrbitControls.js`) are vendored from the same npm package at the same pinned version `0.187.0` under
  `server/public/js/vendor/three/examples/jsm/<path>` — the upstream paths kept, so their relative imports
  (`../utils/…`) resolve unchanged and the body sha256 of each equals jsDelivr's published digest (read 2026-11-11
  from `https://data.jsdelivr.com/v1/package/npm/three@0.187.0/flat`: GLTFLoader `UyrHJuEgA5rLzWz1QyjFesv3tDgXavqmlRJXEm0Rv/E=`,
  BufferGeometryUtils `e9oqi6g2srz2fLk41Lnhu10bG8YWgXED7YWMC1gpbOc=`, SkeletonUtils `sWMqcDIGw9gw3p/L5RVpZ3DQS3GhXua1CvptLDKYyG8=`,
  CSS2DRenderer `JWq/xq4aog64PBDXoOJlNFJ99lhy5NUtpjVL7ngojDQ=`, SVGLoader `KeIC9QQSPWwS0/mNI74UDO36GBztY7prEnnt4GDFyDY=`,
  OrbitControls `5/yi/p52cKgor5soCEZppZCURbfzbx8mzum/jylhwyw=`, each base64 of the sha256 the vendor header records
  in hex); each gets the house vendor header and a `vendor-pin-check.sh` row with the `//` leader stage 1 added.
  **No local edit**: their `from 'three'` is resolved by the import map, not rewritten.
- **The import map gains one bare entry** — `"three"` → **the versioned URL of `three.module.js` and only that** (`PublicAsset::url()`'s `?v=<mtime>` form; never a bare path, which would bypass the versioning every other module carries) — the first
  bare specifier the map carries (`plan-13033` § 5 avoided it by vendoring no addon; the ruling's libraries bring
  it back). `moduleMap()` adds it beside the URL-keyed entries; `EveryModuleAPageLoadsIsVersionedTest` holds that
  the bare key's value is the versioned URL of a file on disk, and that **no page module imports `'three'` bare
  but the vendored addons** (a `ModuleSpecifiers` walk: the page's own code imports by relative path as stage 1 does).
- **`camera-controls` is not vendored** (§ 2.1); its reading is recorded there so the next designer need not repeat it.
- **Attribution.** `docs/ATTRIBUTION.md`'s *Third-party code under `server/public/js/vendor/`* gains the addons under
  the Three.js entry (same package, same `LICENSE`); every `.glb` under `resources/floor/models/` gets a manifest row
  (`licensed` / `https://kenney.nl/assets/furniture-kit` / Kenney / `CC0-1.0` / the retrieval date / sha256) — CC0
  obliges no notice, and `ATTRIBUTION.md`'s rule says so; `ATTRIBUTION.md`'s *Gate 2* paragraph names the `.glb`
  clause.
- **Not vendored:** `three-mesh-bvh` (its trigger, § 2.1), any DRACO/KTX2/Meshopt decoder (Gate 2's clause refuses a
  file that needs one).

## 6. Performance on a modest laptop — the budget and the check that can fail

**The target device** is a laptop with an integrated GPU and a 1,920 × 1,080 screen at DPR 1 — the operator's
reading device is not known to this plan and is not assumed. **"At the cap" is § 1's cap floor**: the shipped
default's 6 desks each staffed with 8 interns — 54 characters — every standing kind placed once, the plane at stage
1's texture cap; the leg builds that fixture (`fx-snapshot-4`'s seats over the default map with the interns filled
to the cap) and prints each figure beside the budget. A floor with more desks costs linearly per desk — the leg
prints the per-desk cost, and an authored floor past the cap is read against it, not defended.

| Figure | Budget | Derivation at the cap | Plant (seen red) |
|---|---|---|---|
| Draw calls (`renderer.info.render.calls`) — **asserted per term, then as a total** | **≤ 260** | **characters** — a seat ≤ 1 call (body and face one material, § 3.3), an intern ≤ 2 (its laptop): asserted as `≤ S + 2 I` over the S seats and I interns drawn, a walker holding its snack at the table adding one call for its item while it holds it (`creature-paint.js`'s `hold()`; a hidden item draws nothing) — 6 + 96 = 102 at the cap; **furniture** — one instanced mesh per (primitive, material): the 17 standing kinds + the 5 desk parts (the side table with its stools one of them), times the primitives per file the slice-1 record counts (`k`, ≤ 3 expected): asserted as `≤ 22 k` with `k` the most primitives a kit file carries or materials a built model carries, read off the files and the models (the side table's couch is one mesh per primitive per couch length the floor stands — § 9 slice 5's *Amended*), **plus one call for each `DRESSED` kind's dressing** (card#13033's snack tables: `≤ 22 k + |DRESSED|`, the leg reading `DRESSED` off the kind map); **walls** — instanced per run, one mesh per height, **the cap sharing the run's material** (⭐ as built, § 14.8: the cap, the skirting and the rail instances of the same mesh in instance colours, not a second material): `≤ 2`; **the fixed at-rest terms** — plane 1 per grid (1), the band's wall 1 (the windows with their sky, the clock with its hands and the elevator's frame with its call plates are drawn into its picture), the elevator's two leaves 2, the cab's room 1 (one vertex-coloured mesh), the restroom's leaf and its field 2, the ground shade instanced 1 (§ 14, in place of the contact discs), the slab under the floor 1 (§ 14.7), the desks' rugs instanced 1 (`ground-shade.js`'s `floorRugs()`, card#15491: a draw a rug size, and one size a floor), the screens 6, the straps 1 a desk stuck on its account (`desk-straps.js`) ≤ 6 — `≤ 22`, which a floor with every desk strapped reaches, each counted from the world's own members; **the transient term**, bounded — A20's ring ≤ 1, each bird in flight 2 (its merged body and its envelope) for at most one bird per desk of the floor (A19 sends one per destination desk; A22 one per crossing) ≤ 2 × 6, A5's cross-fade a second screen texture per swapping desk ≤ 6 — `≤ 19` (**re-derived to `≤ 20` at slice 5**, A20's singing bird counted: § 9 slice 5's *As built* (k)); **labels, markers, z's, the status**: 0 (DOM) — **the honest sum is 102 + 22 k + 2 + 22 + 19 = 145 + 22 k, 211 at k = 3; the budget is that sum plus a margin of about a quarter, 260**, so a regression in any one term reds against its own bound whatever `k` is, and the total catches a term the derivation forgot; the leg prints every term beside its bound | per term: the character merge dropped → characters > S + 2I; furniture instancing dropped → > 22 k; wall instancing dropped, or the cap a second material → > 2; a second cab room → more at-rest calls than the floor's members count (the cap fixture straps no desk, so its at-rest terms stay under 22); a bird drawn as four meshes → the transient term > 19 on a fixture with a post to every desk; and the total |
| Triangles (`renderer.info.render.triangles`) | **≤ 150,000** | a seat's creature ≤ 2,500 (a lathe of 24 × 16 plus features), a chibi ≤ 1,200, a kit piece ≤ 800 (read per file at slice 1), a desk set ≤ 2,000: 6 × 2,500 + 48 × 1,200 + 17 × 800 + 6 × 2,000 ≈ 98,200, plus walls and the plane under 1,000. **The furniture term has a stop figure of its own, 37,000** (`plan-15491-rounder-3d-furniture.md` § 6): beside the 97,910 everything else drew on 2026-12-30 it keeps 15,000 of the total for what rounder furniture does not control, and each built kind has a cap inside it. **Read at slice 3 and held at slice 4:** the interns read a median of 2,296 at slice 3 — 48 of them alone over 110,000 — so slice 4 coarsens an intern's facets (`floor3d/part-geometry.js`'s `DETAIL.chibi`; a seat's are unchanged), and `node tools/characters/sheet3d.browser.mjs --calls` reads them at a median of 1,236, inside the 1,200-a-chibi derivation's margin; the leg asserts the total at the cap | the facets ×4 in a served copy of `part-geometry.js` → the characters alone past the budget; the built pieces' round corners at 12 chords → the furniture past its stop figure, under the total |
| Texture memory (the leg **walks the scene's textures** — every room and screen map, each creature's own (`textures()`: its two face atlases and its paint) and each skeleton's bone texture — and sums width × height × 4 bytes (16 for a float bone texture) × 4/3 for the mipmaps — not the renderer's texture count, which is a count) | **≤ 128 MB** | **Re-derived at slice 4 (2026-11-12), the slice-3 handoff's missing term added:** one plane texture per room grid and one for a hallway — the cap floor has one grid — **rasterised at one texel per scene px up to the texture cap** (stage 1's rule, `textureSize()`): at the cap 4,096 × 1,984 → ≈ 43 MB (the default's 1,784 × 696 is ≈ 6.6 MB; a planned floor of N rooms counts N), the band 4,096 × 160 → ≈ 3.5 MB; **the faces with their blink frame — two atlases per character** (m4): 54 × 2 at the 256 px bucket ≈ 37.7 MB; **the body's paint, one per character** (slice 3's (i)), as tall as the face atlas and as wide as its rectangle's aspect — `node tools/characters/sheet3d.browser.mjs --calls` prints each creature's (read: 134 × 256 a seat) — 54 × ≈ 0.18 MB ≈ 9.9 MB; the bone textures, one 8 × 8 float texture a skeleton, ≈ 0.06 MB over all 54; 6 screens at 256 × 160 ≈ 1.3 MB (the status label is DOM and holds no texture) — **≈ 95.5 MB built**, and the nearest desk's faces at the 512 px bucket, 9 × 2 ≈ 25.2 MB, kept as headroom for § 3.3's bucket, which slice 4 does not build — ≈ 121 MB, under the budget | every face at the 512 px bucket → over 128 MB (the faces alone ≈ 151 MB) |
| `.glb` transfer | **≤ 2 MB** for the cap floor's files | the sum of the mapped files' bytes, read at slice 1 | a 3 MB dummy `.glb` added to the kind map → over |
| Vendored JS beyond stage 1's | **≤ 0.5 MB** | the six addons' sizes (`du -b` over them: GLTFLoader and OrbitControls the largest, ~120 KB and 41 KB) | — a sum the coder prints; no plant: it cannot fail without a file being added, which the pin check already judges |
| Main-thread work per render (`performance.measure()` round `floorWorld()` + the mixers' `setTime` + `render()`) | **≤ 8 ms** on the pinned shell | printed per render | — printed, not asserted: the shell is software GL and measures nothing about a device |
| Frame rate | **≥ 30 fps sustained with every held loop running; 60 fps at rest** | read by hand on the named laptop with the browser's performance panel; recorded on the card at slice 4 | not CI-gated; a device reading |

**The check that can fail**: the browser leg (`tools/design/floor3d.browser.mjs`, § 8 item 5) asserts the draw-call,
triangle, texture and transfer budgets on the cap fixture after a settled frame, reading `renderer.info` off the
page's own renderer and the materials' textures, and each row's plant above is seen red by `--selftest`. The two
rows with no plant are printed, never asserted. The library's `info` members are the starting point, to confirm in
slice 4.

## 7. Accessibility, reduced motion, and the plain-list fallback

- **Every fact is text in the tree**: the labels (§ 3.9) in reading order and the floor page's list view below
  the stage (`desk-list.js`, the same `<details>`), so a screen reader reads the same desk the floor page gives.
  The canvas is `aria-hidden`; the stage is the `role="group"` and the one tab stop with `offerKeys()`'s shortcuts
  (§ 3.6's set — every one moves something here).
- **Reduced motion**: every § 6.2 row in its reduced form (an effect's `frames: 0`; a held rendering's `motion: false`, which sets no clip time — § 3.5), no camera
  damping (`enableDamping` false — the library has one smoothing, so there is no second knob to zero), every camera
  move a cut, no cut-away tween; read once at construction.
- **Colour is never the only carrier** (§ 4.5): the state is the pose and the chip's text; lighting treatments
  (`dimmed`, `dark`, `desaturated`) are material changes (`floor3d/desk-light.js`) AND the chip's words.
- **No WebGL 2 — the statement and a link, never a redirect (m9)**: the route shows the statement (*this browser
  offers no WebGL 2; the floor is drawn as a picture on the 2-D floor page*) with a link to `/floor/{floor}`, the list
  view in flow, no renderer constructed — the 2-D page is the fallback, which is one reason it stays (§ 3.8); a
  redirect was rejected because a viewer who opened the 3-D URL for its list would be bounced from it with no word
  why, and a page that explains itself costs one paragraph. `FLOOR.md` § 4.4's row says the same. **A colour the floor
  is painted in that the page's stylesheet does not define** shows the same statement, its reason naming the colour, and
  the same list: every one is read as the renderer is made, so nothing is drawn without it. A lost context: the
  statement, its reason that the browser lost its 3-D graphics and a line saying to reload the page if the view does
  not come back, and the list, the renderer stopped; a restored one rebuilds the scene from the last frame (textures
  re-uploaded from their kept canvases, the kit re-parsed from its held `ArrayBuffer`s), from the camera the viewer
  left: the stage's box while it is withdrawn is no size the renderer takes.

- **Touch**: one finger rotates, two fingers pan and pinch-dolly (`OrbitControls`'s `touches` defaults), the labels
  tappable links; the hint line says so.
- **A label behind the eye** is `display: none` by the library (§ 10); the list view carries every desk regardless.

## 8. How the tests pin it — property, plant, observable

Under `plan-13033` § 12 item 21's rule: each leg names the PROPERTY, the PLANT and the OBSERVABLE; fixtures,
viewports and timings are chosen by running the leg; a precondition is derived from the model over the fixture and
is a control failure if absent; every slice's acceptance is *every plant run and seen red in the PR, the run
recorded on the card*.

1. **The hoists are behaviour-preserving — slice 2's and slice 3's (m7).** *Slice 2*: `door-view.selftest.mjs` (walls), `stack-model-probe.mjs` (`worldOf()` re-exported), every floor page test re-pointed as § 4 names (`floor-page.js`, `painter-renderer.js`) with the floor's browser rows unedited. *Slice 3*: `picture-probe.mjs` and the building browser leg (`svg-texture.js`), `sheet.browser.mjs`'s per-species pixel equality and `distinct.browser.mjs` (the species data). Every existing test is the control; plants: a hoisted
   function given a changed sign → its control reds; one species' outline point moved → that species' sheet capture
   differs; `routeOf()` given the 2-D form under `route: '3d'` → the route leg of item 5.
2. **AT-D3-38 — the floor in 3-D is the scene's third renderer** (added to `FLOOR.md` § 11 by slice 2 with its
   Appendix B row, § 11 item 8): `floor-world-probe.mjs` over `fx-snapshot-4`, `fx-intern-walk`, `fx-snack`,
   `fx-turn-back` and AT-D3-20's overflowing run. Properties: every desk the scene places has a world desk at
   `worldOf()` of its anchor; **its sitter on the band side** — the sitter's `z` less than the slab's and the slab's
   drawer face toward the sitter (M4's definition); every intern a chibi at its stool; every standing tile a piece
   at its cell's floor line; every wall cell a box at the height its footprint position gives (edge/partition);
   every in-flight effect a walker whose `pointAt()` at three sampled instants **outside its cab legs and its
   inside-the-restroom span** (`cabStep()`'s legs and `restroomExit()`'s span are legitimately off the lattice — the
   walker is in the cab or behind the door) lifts to a point inside the extent and on open lattice; every label's
   `anchor3d` height is the 2-D offset above the foot (a bubble higher than a z, a chip at height 0); the labels
   one per desk element the painter would plate, with the painter's own strings; **every desk with a monitor has one
   `status` label whose text equals the screen strings `desk-render.js` decides for that desk — the glyph word and
   the action line, the *off* form for `monitor: 'off'` — anchored above `MONITOR_TOP`, and a desk with no monitor
   (the strip's bare desks included) has none** (the Q4 answer's label; plant: the label reading the chip's state
   word instead of the screen's → the equality reds on a `catching_up` desk, whose screen shows the replay marker
   and whose chip reads the currency); the frame holds no camera and no ride; **nothing the world carries is absent
   from the scene** (set equality of desk keys, intern keys, piece cells, effect ids both ways). **The clock (B1,
   M2)**, under node with the pose tables and a stub mixer that records the time it is set to: at a chosen `T` the
   pose the renderer selects for a character equals the pose its clip names at `⌊T × fps⌋ mod length`, with `T`
   § 3.5's (the offset is already inside it) and `fps` from `frame_interval_ms` (plant: the offset dropped from `T` →
   the pose at the paint is the clip's frame 0 for every seat); **two seats in the
   same held state read at one instant show different pose ids when their `loopOffset(key)`s differ — keyed by the
   seat key or the intern key** (the probe
   searches the fixture for such a pair and fails as a control if none exists); an edge clip past its span holds its
   last pose; a `frames: 0` effect shows its still pose at every `T`; **a held rendering with `motion: false`** —
   `heldRendering()` under `reduce`, or a dimmed treatment — selects its form's still pose at every `T` and the stub
   mixer records no time set (plant: the loop keyed on the row's class instead of `held.motion` → a reduced desk's
   mixer is set and its pose steps); **a held loop's time starts at the paint**: the pose read one frame interval after
   a second paint is the clip's frame 1 plus the offset, not the frame the first paint's elapsed time would give
   (plant: `paintedAt` not reset on paint → the frame index runs on). `tools/characters/selftest.mjs` gains: **every
   `SPECIES_KEYS` member has `shape` data** (the ruling's *every species*), every part list's foot at `FOOT` and its
   height within the frame, the chibi's head share ≥ `CHIBI_HEAD_SHARE` measured on parts, every pose of `DESK` in
   `POSES`, every `CLIPS` entry naming poses that exist, the walk's three poses distinct; and **front-silhouette
   distinctness is measured as the 2-D one is** — `tools/characters/sheet3d.browser.mjs` captures every species'
   standing body from the front in the pinned shell and **`distinct.browser.mjs`'s own IoU + ΔE measure** (its
   `IOU_BAR` and `DE_BAR`, `FLOOR.md` § 12's *Species distinctness bar*) is run over those captures through a
   `--source 3d` option, so one bar and one measure judge both generators. REDs, each seen red: a species' `shape`
   removed → the totality leg; `worldOf()`'s `z` sign flipped → the sitter stands on the front side (the facing
   leg); a wall's edge/partition swapped → the height leg; a walker lifted from its anchor instead of `pointAt()` →
   the sampled points equal; a label whose text is re-fitted → the string inequality; a camera member on the frame
   → red; the chibi's head scaled down → the share leg; a bubble's anchor given depth for height → the height leg; a
   species' outline replaced by another's → the 3-D distinctness red on that pair.
3. **The view limits, the near plane and the cut-away** — `view-limits-probe.mjs`: `limits(extent, surface)`'s polar
   max under 90°, `minDistance` ≥ one character height, the near plane 0.05, the box the extent, the fit distance
   changing with the surface's aspect (plant: the aspect ignored → a tall stage's fit equals a wide one's); **the
   camera's `y` and the near plane's four corners' `y` are positive at every target in the box and every polar up to
   the limit at the minimum distance**, over a grid of both (plants: the limit set to 92° → a negative `y` at the
   floor's edge; `near` set to 0.1 → a corner under the plane at the limit); `cutaway()` names exactly the walls a
   segment meets (plant: a wall on the segment → in the set; moved off → not; the band from behind with a target
   1 unit from it → in; the band from behind with the target at the centre → NOT in, the B1 derivation as a control).
   ⭐ As built (card#13033): the band's legs are gone with the band's body, a target past its face never naming it
   in their place, and the probe drives `confine()` through the vendored controls (§ 3.6's as-built note).
   `camera-acts-probe.mjs`: each key maps to the controls call § 3.6 names (plant: `ArrowUp` reaching pan → the tilt
   leg reds; a Shift-arrow reaching rotate → the pan leg reds). **Gate 2's `.glb` clause** — `bin/asset-provenance.selftest.py`:
   **one RED per refusal** — an external buffer `uri`, an external image `uri`, an image that is not a PNG, an image
   over 1,024 px, more images than **`GLB_IMAGES_MAX` = 4** (pinned: a kit piece carries one palette image or none; a
   file with more is not a furniture piece), an `extensionsRequired` entry, a compression extension named, a non-GLB
   renamed `.glb` — and a GREEN control over an admitted file.
4. **Page wiring** — `Floor3dPageWiringTest`: ids both ways; `startFloorPage(` once in each caller with its `route`,
   and the wiring in `floor-page.js` only; `createPainter(` absent from `floor3d/`; `cameraGestures(` absent from
   `floor3d/`; `cameraKeys(` and `offerKeys(` in `floor-page.js` only; `listenToKeyEvents` nowhere; every `import …
   from 'three'` under `public/js` is in `vendor/three/examples/`; the import map's one bare key resolves to a
   versioned URL of a file on disk; the `.glb` route row; the route test of § 4's routes row.
5. **The browser leg** — `tools/design/floor3d.browser.mjs` on the pinned shell, its still rows in `browser-smoke`:
   `/floor/aimla/3d` served through `render-floor-view.php`, the fixture run answering. Still properties: no
   uncaught exception; a WebGL 2 context; **the URL** — `/floor/aimla/3d` after the first paint's `replaceState`, and
   `/floor/aimla/3d/<seat>` after a reload of that form with the desk's panel open (plant: `routeOf()` ignoring the
   route kind → the 2-D form written at the first paint; `seatSegment()` ignoring it → the seat read as `3d`); the
   polar angle within 0.5° of 50° (as built `HOME_POLAR`, 36°) at entry and after *Fit* (plant: the entry set by azimuth and distance alone → the
   library's default polar); the CSS2D container's children in `readingOrder()` — per desk name, status, chip,
   facts, bubble, then its props, at most one of each — after three renders **and after a late-arriving desk** (a `seat.delta` admitting a seat after the
   first render; plant: the late label appended instead of inserted → out of order); one element per label and the
   name a link; **the status label reads the same text from the front and from behind the desk** (the camera rotated
   180° about the desk: the element's `textContent` and its on-screen box unchanged in size — what *faces the camera*
   means for a screen-space element; plant: the status drawn into the monitor's texture only, no element → absent
   from behind); the kit's files requested once each; § 6's four asserted budgets on the cap fixture with their
   plants; **the top-left desk's face is not blank, read with `readPixels` off the WebGL canvas after a render**
   (a 2-D `getImageData()` cannot read a WebGL canvas; plant: the face texture dropped → the head's pixels read the
   body tone); every desk key a row of the list view while at least one label reads `display: none`. Moving
   properties: a drag down past the floor's edge leaves the camera's `y` positive (plant: `maxPolarAngle` widened past
   90° → `y` negative under the same drag); a pan past the extent leaves the target inside the box (plant: the clamp
   dropped); **a vertical pan gesture leaves the target's `y` unchanged and moves it along the floor** (M5; plant:
   screen-space panning → `y` changes); a wheel at the dolly limit scrolls the page and moves no distance; **a pan to
   within 1 unit of the band, then a rotation to the back** drops the band and its leaves and clock to `CUTAWAY_H`,
   and a rotation to the front restores them (plant: the cut-away's ray cast dropped; control: the same rotation
   from the centre must NOT drop it) — ⭐ as built (card#13033), the pan legs carry the eye into the office to its
   bound (plant: the confinement dropped) and the cut-away row lowers a wall looking level and reads the band
   standing (§ 3.7's as-built note); **the frame loop stops**: after every clip has ended and the controls are still,
   no frame callback runs for a second (counted through the protocol; plant: the stop condition dropped → callbacks
   keep coming); **it restarts on a late resource** — a kit file answered after the first paint is drawn without a
   gesture (plant: the resource-ready restart dropped → the piece its stand-in box until a drag; until its file answers a
   kit piece stands as a plain box as big as its drawing, `furniture.js`'s `standIns()`); **no character stands on bare
   floor** — with the kit's kind map, and then its model files, answering late, the frame that first draws the bodies
   has stood the furniture and drawn every placement on the floor (the `furnished` row; plants: the stand-ins dropped
   → the kit's pieces absent under the bodies until their files answer; the paint not held for the kind map → the
   bodies drawn before any furniture); **it wakes on a drag under
   damping** and draws to rest (plant: the controls' change not wired → the view freezes mid-settle); **with the
   camera still and one held loop running, at most `LOOP_FPS` frames are drawn in a second** (plant: the step sleep
   dropped → the shell's frame rate); the walk fixture's walker changes position between two frames with motion on
   and not under the shell's reduced-motion emulation, and **its pose at a frame is the clip's pose at that frame's
   `T`** (plant: the mixer advanced by a delta → a stalled frame drifts the pose); a Tab onto a desk label moves the
   target to its desk, and a mouse or touch press on one opens the desk's panel and moves nothing (the `name-press` row;
   plant: a press's focus moving the camera). `--selftest` plants each seen red; `--out` saves a picture for the operator's reading.

## 9. The slice plan, for the coder

Each slice one PR to `dev`, `card#13033 [no-close]: …`, with `docs/changelog.d/13033-<slug>.md`; the card closes
on the last only when the operator has read the sandbox. Every slice: its plants seen red, the run on the card.

1. **Libraries and provenance** — the six addons vendored and pinned (§ 5), the import map's bare entry with its
   test, **Gate 2's `.glb` clause** with one RED per refusal and a GREEN, `FloorAssets::SERVED` gaining `.glb` with its
   test row **and `FLOOR.md` § 10.1 clause 1's first bold run reshaped to carry `.glb`** (m3:
   `TheArtRouteServesOnlyWhatTheGatesJudgedTest` reads that run against `SERVED` both ways, L252–270, so the
   document's list and the route's move together — this revision keeps `.glb` outside the run so the test holds on
   the shipped tree until the slice), the Kenney Furniture Kit downloaded, its files, formats, material form and primitives-per-file (`k`)
   listed on the card, the standing `KINDS` + desk-set mapping written (`resources/floor/models/kenney-furniture-kit/map.js`)
   with its totality test — **the scope of totality: every standing `KINDS` member and every desk part maps to a kit
   file, or to a theme's `piece3d`, or is listed in the map as `missing` with the kind named; the test reds on a
   member in none of the three, and the card records the `missing` list as the first-party work slice 4 owes** —
   every adopted `.glb` a manifest row and read through the clause, `ATTRIBUTION.md`'s sections. Controls: the
   provenance selftest, the art route test, the import-map test — no hoist is in this slice.
2. **The page hoist, the world and the limits** — `floor/floor-page.js` and `floor/painter-renderer.js` (M6, round 3's M2) with every floor page test as its control;
   `floor-walls.js` and `worldOf()` hoisted; `floor/floor-world.js`, `floor3d/view-limits.js`, `floor3d/camera-acts.js`
   (the keys wire's `shift` member); AT-D3-38 in `FLOOR.md` § 11 with its Appendix B row; tests 1 (the hoists), 2
   (the world half) and 3.
   **As built (2026-11-11), where it departs from the text above, each the coder's to argue at review:** (a) the
   renderer contract is two calls, not one — `camera(screen)` at once (`show`, `current`, `fit`, `resize`,
   `gestures(stage)`, `keys.acts`/`keys.shortcuts`) and `create(art, hooks)` once the art answers (the drawing:
   `paint`, `refresh`, `paintCab`, `cabTheme`) — because the floor page wired its resize observer, gestures, keys and
   *Fit* at load, and binding them only at `create()` would change when a resize before the art answers reaches the
   screen; and `offerKeys()` reads the frame's camera on both routes (whether a floor is framed is the screen's), so
   the contract carries no `keys.camera`; (b) the walls reach the world through the scene — `buildScene()` gains a
   `walls` member from `floor/floor-walls.js`'s `wallBodies()` (its second caller beside `doorView()`), so `floorWorld()`
   reads the scene alone and takes no `frame`, `art` or `theme` (`floorWorld(scene)`); (c) `UNIT` and `topOf()` move
   with `worldOf()` to `floor/floor-world.js`, the stack model re-exporting all three, so the floor tree does not import
   the building tree back; (d) `anchor3d()`'s foot is the sitter's rect's bottom (its feet), not `trail_foot.y` (§ 3.1
   above), which is the thought trail's foot under the bubble, at the head; its anchor is the element's CENTRE, the point
   a `CSS2DObject` is centred on; (e) the walls' top-row cells and the cells under a desk's slab are no bodies in the
   world either — the classification hoisted is the door view's whole rule, and the band stands in for the top row;
   (f) the sitter stands half the slab's depth behind the slab's back edge (no scene figure places a chair in plan);
   (g) the `notice` label kind is not carried — § 3.9 puts a floor's notices in a flowed list under the stage; (h) the
   building acts' per-pixel turn was a formula, not a constant, so `wire/camera.js` gains `turnOf(px, width)`.
3. **The creatures** — the species `shape` data moved out of `build()` (M7) with the sheet pixel-equal and the
   distinctness legs green; `creatures-3d.js` with `BONES`, `POSES`, `CLIPS`, `bodyParts()`, `chibiParts()`;
   `faceDocument()`; **`floor3d/creature-paint.js`** and the `svg-texture.js` hoist (it needs them to draw; m7: this
   hoist's controls are this slice's); **the intern-specific `renderer.info` leg** — one seat drawn alone is ≤ 1
   call, one intern with its laptop ≤ 2, read off a page holding one character (round 3's M3);
   `tools/characters/sheet3d.browser.mjs` capturing every species from the front, the side and above to a PNG
   **for the operator's reading of the bodies** — the reading at which the toy look (§ 3.2's accepted cost) is judged,
   before the page exists — and the 3-D distinctness run; test 2's character half. Split in two PRs if the reviewer
   asks (the kit and the animal kind, then the rest), but the totality leg is green before slice 4.
   **As built (2026-11-11), where it departs from the text above, each the coder's to argue at review:** (a) the shape
   data is `profiles` (the half-outlines `c.sym()` mirrors), `features` (each named, of a kind — `path`, `stroke`,
   `ell`, `leaf`, `frond`, `scallop`, `lumps`, `lobes`, `outline`, `star`, `spines`, `rect` — with a `side`), the anchors
   and `tones`; what stays inline in a `build()` is paint (an inner ear, a stripe, a whisker), never a part's outline;
   the paws' and feet's colours moved too (`toneOf()`, one reading for both generators), and so did two pieces of face
   paint — the raccoon's mask and the mole's nose, marked `face` and drawn into `faceDocument()` — because without them
   the 3-D distinctness bar read cat / raccoon and mole / potato too close; (b) `bodyParts()` answers an object, not a
   bare list — `parts`, the `joints` the bones stand at (they differ by species), the `face` patch over `faceBoxOf()`'s
   rectangle, and `size`, `tilt`, `top`, `chin`, `tall` — and a part's shapes are also `tube`, `cone`, `cylinder` and
   `torus` (the hats, neckwear and extras are small part groups); (c) the hoist's control is byte equality, stronger
   than pixel equality: `tools/characters/digest.mjs --write` before and `--against` after holds every species'
   documents (every frame, expression, sleeper and intern document over a corpus of keys) byte-equal, its plant a moved
   outline point reddening that species alone, and `sheet.browser.mjs`'s capture compared byte-identical — the digest
   file is the caller's, never committed; (d) `svg-texture.js` hoists the SVG-onto-canvas step alone (`rasterise()`):
   `pictureSvg()` has no second caller and stays the floor picture's, and a `CanvasTexture` is one line each caller
   makes; (e) `CLIPS['intern-type']` is the 2-D sway's four loop frames (centre, left, centre, right — `INTERN_LOOP`),
   not two, and `CLIPS` carries a one-entry clip for each `DESK` pose that draws a body and for `stand`; (f) the blink
   is two atlases a character — the face open and shut, each holding the laptop lid's back and the white block — the
   material's map swapped, so § 6's two face textures a character hold; (g) the node legs are `selftest.mjs` § 8c, and
   AT-D3-38 is split into its world half (row 51) and its characters half (row 52); (h) the triangles a creature draws
   read above § 6's per-creature estimate for the interns — `node tools/characters/sheet3d.browser.mjs --calls` prints
   them (read 2026-11-11: seats median 2,352, interns median 2,296, the sloth the most at 7,552 and 8,292, against
   2,500 and 1,200) — so § 6's triangle total at the cap is re-derived with this reading in slice 4, where it is
   asserted; (i) **the body's paint — the operator's Q6 answer A (2026-11-12): keep the code-built bodies, and carry the
   2-D body paint onto them.** The first build carried each species' outline, parts and paw colours but not its body
   paint, and `distinct.browser.mjs --source 3d` read pair after pair at or over the bar (cat / raccoon, mole / potato,
   apple / lemon, then owl / panda at IoU 0.836, ΔE 9.0) — one class, the paint, so it was stopped and put to the
   operator rather than patched pair by pair. As built on the answer: `paintDocument()` (`creatures.js`: the frame's
   back, body and front layers alone, in the part list's own rectangle, `bodyParts()`'s `paint.box`) is rasterised once
   a character and projected onto every part of the creature from the front — each vertex sampling it where its rest
   point stands, `PAINT_INSET` inside the outline so a side does not wear the outline's stroke, an intern's squash
   undone — through a second sampler injected into the SAME toon material (a seat stays one call, an intern two), fading
   out only over the surfaces facing back (`paintWeight()`), so a belly or a nose is not printed on a creature's back;
   its paws, feet, what it wears and its laptop keep their own colours. The paint texture is as tall as the face atlas
   (its width the rectangle's aspect), so `--calls` prints each creature's texture memory beside its draw calls. In the
   same change the flat bodies (banana, lemon, watermelon, mango, kiwi, starfruit) are extruded `SLAB` thick of the
   lesser of their width and height (0.62, from 0.42), their bevel started inside the outline so the front silhouette
   stays the 2-D outline. **The gate is passed**: every pair of the 48 species is apart, the closest mole / potato (IoU
   read 0.820 against `IOU_BAR` 0.82, ΔE 5.6 — apart by silhouette, at the bar's edge), and the check gains a fifth
   control, the paint dropped from every species, which reads owl / panda too close again (ΔE 9.0 bare, 14.8 painted).
4. **The page** — the routes (B2) and their test, the view, `floor3d/main.js` as the hoisted page's second caller,
   `floor-paint.js`, `furniture.js`, the labels through `CSS2DRenderer` in reading order, `OrbitControls` configured
   from `view-limits.js` with the clamp, the explicit pan mode and the entry pose, the keys through the contract,
   **the frame loop with its stop, its restarts and its `LOOP_FPS` rest rate, and the cut-away with its moving row**
   (M6: they are the renderer's own frame machinery and cannot wait for the clips), the lights, the fallback, **the renderer's `paintCab(host, ride)` a bare contract member until slice 6** — no
   statement and no stub: nothing reaches it before slice 6 provides the doorway control that starts a ride on this
   page (m-6) (slice 6 hands on `cab-paint.js`'s `paintCab()`) — the shared chrome partial (hygiene), test 4,
   the browser leg's still rows and the camera, route and loop moving rows, the budget leg; the sandbox deployed and
   screenshots on the card — **the operator's reading** of the floor, where the two pills and the z-fight read are
   confirmed.
   **As built (2026-11-12), where it departs from the text above, each the coder's to argue at review:** (a) the shared
   chrome is the floor page's WHOLE body, `partials/floor-page.blade.php` handed `$route`, and `partials/floor-header.blade.php`
   — the 3-D page addresses every id the 2-D page does (it is `floor-page.js`'s page), so a partial of less would have
   left two copies of the rest; the source-reading tests that read `floor.blade.php` for the body re-point to the partial
   (`FloorPageWiringTest`, `TheNewDeskKeepsEveryLeafTest`'s probe, `LobbyPageWiringTest`, `DrillDownOffersTheConsoleToOperatorsTest`);
   (b) the world's desks carry `parts` (the chair, monitor, props and side table where their 2-D elements stand) and every
   piece, sitter and intern its drawn height, so the renderer fits each model to the 2-D picture's size and decides no
   size; AT-D3-38's world half gains a `parts` leg; (c) the kit is recoloured by REPLACING each primitive's unlit
   `MeshBasicMaterial` with a `MeshToonMaterial` of the colour the kind map's new `PAINT` gives that material in the floor's
   theme (per theme, held by `tools/floor-models/selftest.mjs` to every material each file carries and to a colour of every
   theme's `PALETTE`); the kinds the kit lacks — the kind map's `PIECE3D` list, which `tools/floor-models/selftest.mjs`
   re-prints on its `MEASURED` line — are the house theme's `piece3d()` (`themes/studio/pieces-3d.js`) and `MISSING` is
   empty; a theme with no `piece3d` uses the house theme's in the house's colours; (d) the part geometry is
   hoisted out of `creature-paint.js` into `floor3d/part-geometry.js`, its second caller the first-party pieces; (e) the
   wheel is released to the page at a dolly limit by a capturing listener that stops that one event before the controls
   take it; (f) the clock's held loops this slice steps are the ones `CLIPS` names (A3, A4, A23) and the walk — the rest of
   § 3.5's rows are slice 5's — and the clock is read when the frame runs, not from the frame's start time, which could
   precede the step's timer and draw the step twice; (g) the cut-away's test no longer counts a box the eye-to-target
   segment only TOUCHES at the target, and stands the band as a hundredth-of-a-unit wall behind its face — without both,
   a target the clamp left on the band's line lowered the band seen from the room's front; (h) the 512-px face bucket for
   desks near the camera (§ 3.3) is NOT built: every face is 256 px, and § 6's texture row keeps its term as headroom;
   (i) the elevator's leaves are drawn shut on the band's texture and the restroom door's leaf is part of its piece —
   their motion is slice 5's; no bird, ring or cross-fade is drawn yet, so § 6's transient term reads 0; (j) the status
   line § 3.6 names for a keyboard focus is `#floor3d-focus`; (k) the building view's *Walk this floor* link (§ 3.8) is
   not built here — no slice of § 9 lists it before slice 8; (l) a culled label is made transparent, never
   `.visually-hidden`, so its box can still be measured by the next cull and the accessibility tree is unchanged; (m)
   the browser leg reads the page through `#floor3d-canvas`'s `inspect()`, the renderer's read-only instrument. **§ 6's
   budget items from slice 3 (card comment 17193), resolved:** the interns' facets are coarsened (`part-geometry.js`'s
   `DETAIL.chibi`; a seat's are unchanged), which `node tools/characters/sheet3d.browser.mjs --calls` read at a median of
   1,236 triangles an intern (from 2,296; the most, the sloth, 3,520 from 8,292), so the triangle row needs no new figure
   and the budget is unchanged; the texture row is re-derived below with the body paint and the bone textures, and
   asserted; dispose churn is the leg's `churn` row; *Cab hold* is re-derived in `FLOOR.md` § 12 with its commands.
   The cap floor's figures, read by `node tools/design/floor3d.browser.mjs --row budget` (2026-11-12, this host's
   SwiftShader): six desks at the cap, S = 6 seats and I = 48 interns — draw calls 149 against 260 (characters 102, exactly S + 2 I; furniture 36 against 22 k = 88, `k` read as 4 off the files — `books.glb` carries four primitives, one more than § 6 expected, so the honest sum is 143 + 22 × 4 = 231, still under the budget; walls 2; the fixed terms 9; the transient term 0, nothing transient being drawn yet), triangles 95,224 against 150,000 (the characters 80,678 of them), texture memory 58.3 MB against 128 MB (the default map's plane is 1,784 × 696, not the texture cap's 4,096 × 1,984, so § 6's derivation above is the bound and this the reading), and 0.15 MB of `.glb` against 2 MB; per desk, 24.8 calls and 15,871 triangles. Each plant of the row is seen red (§ 6's table), but the second cab box and the four-mesh bird, which draw nothing to plant in yet.
5. **Animation** — every § 3.5 row as clips and material changes, the mixer clock with the per-seat offset, the
   elevator and restroom leaves, the birds, the screens, the reduced forms; the browser leg's clip rows (the pose at
   `T`, the drift plant); AT-D3-23, -31, -32, -33, -36's fixtures replayed through the world probe (their walks lift to
   legal points — the node half; the drawing, by eye); `FLOOR.md` § 6.3's amended bullet is this slice's rule.
   **As built (2026-11-12), where it departs from the text above, each the coder's to argue at review:** (a) **first, the
   split slice 4's review asked for**: `floor3d/floor-paint.js` is the composer — the camera, its controls, the parts and
   the frame — over `floor3d/frame-loop.js` (the one `schedule()`/`wake()`, its one-pending-frame invariant and the held
   step's timer: each part answers when it next needs a frame, `0`, a delay or `null`, and the soonest wins),
   `floor3d/room-paint.js` (planes, walls and the cut-away, band, screens, the leaves), `floor3d/body-paint.js` (bodies,
   contact discs, marks, the clock's use), `floor3d/transient-paint.js` (birds, ring) and `floor3d/terms.js` (§ 6's
   layers, shared); the split was its own commit, its control the browser leg's selftest before and after, every row
   PASS and every plant RED both times, the plants that anchored in moved code re-anchored where it moved; (b) **no
   library mixer**: the clock is `floor3d/clip-clock.js`, pure — the loop frame a time names, `(⌊T ÷ ms⌋ +
   loopOffset(key, length)) mod length`, with its pose, blink, marks and screen — and the renderer sets what it answers on
   every frame. Poses step and never blend (§ 3.3), so a mixer over discrete tracks would be a second encoding of `POSES`
   with nothing to interpolate; the property § 3.5 asks — set, never accumulated — is held on the page by the browser
   leg's `clips` row (a long task between frames, the latest paint's instant) and under `node` by
   `TheThreeDFloorsClockIsSetNotAccumulatedTest`; (c) the held forms are keyed by the row (`clip-clock.js`'s
   `HELD_FORMS`), a working desk's clip by its work act (`formOf()`), and the body's pose is the world's (the scene's `DESK` pose): so A9 is the `present` pose under a `?`
   marker, as the 2-D floor draws it, not the raised hand the table above names; (d) the blink is shut on the last frame
   of every `BLINK_LOOP` (a loop length the clip's and the blink's least common multiple, so the offset spreads the blinks
   too), and A15's replay marker is a lit block swept across a bar at the screen's foot over `REPLAY_LOOP` — both chosen,
   neither carries a fact; (e) the z's and the markers are DOM labels lit at the 2-D pulse's levels (`data-level`), in a
   layer of their own, `#floor3d-marks`, with its own `CSS2DRenderer` and scene, so the desks' layer stays in reading
   order — and a break walker's thought (A25, A26) floats there over its head; (f) A5's cross-fade is continuous over the
   row's frames (its 250 ms), the old picture on a second plane on the transient term; (g) **no pressed call plate**: the
   2-D painter draws no press on the plate (the plates are the theme's surround, the press the walker's `stand` leg), so
   the 3-D floor draws none either; (h) the band's picture is open at the elevator's doorway (cleared, and cut by `alphaTest`), and
   behind it stands the cab's room — `FLOOR.md` § 12's *Cab interior* fitted to the doorway as the 2-D band cab is (its open front the doorway, its depth at the door view's scale) and clipped to it as that cab is (`doorwayView()`), one vertex-coloured
   mesh (revised by card#13033's cab follow-up; it was a dark box over the doorway) — the two leaves boxes in front of
   it narrowing toward the frame as the 2-D leaves do, all three on the band (whose cut-away card#13033 retired, § 3.7); the walks' door spans reach the world as a leaf timeline
   (`floorWorld()`'s `doors`, `elevatorLeaf()`) read by the scene's own `leafLevel()`, so both floors read one timeline;
   (i) the house theme's `piece3d()` no longer draws the restroom door's leaf: `FLOOR.md` § 6.7 item 2 makes the leaf and
   the slider's field the renderer's at the scene's rects, which the world lifts (`restroom_doors`); the field is a
   material's colour, vacant or occupied, not a texture; (j) the birds fly the chord between their ends lifted by the 2-D
   arc's lift (`arcLift()`) as a height, a desk's end its top and the birdhouse's its perch's picture row, and at its
   hole the bird is centred on the hole; the birdhouse is painted into the band's picture, one draw call with it (`floor/bird.js`'s `paintBirdhouse()`, the 2-D
   floor's shapes, its hole the windows' sky); `HOP_SCALE` moves to
   `floor/bird.js` at its second caller; (k) **§ 6's transient term is re-derived to 20**: A20's singing bird, perched
   on the origin desk while the ring runs, is a call the derivation above did not count — 1 (the ring) + 1 (the singer) +
   2 × 6 (a bird and its envelope a desk) + 6 (a cross-fade a desk) — and the total's bound is unchanged; the browser
   leg also asserts the fixed and transient terms against what is drawn (`fixedOf()`, `transientOf()`), so a second cab
   box or a four-mesh bird reds on any fixture, not only one that fills the bound; (l) A11 is a CSS fade on the facts
   label's badge line, once per row; A24 and A10's laptop is the material's opacity stepped a frame at a time, a walking
   intern carrying none off its walk's `seat` leg; (m) the world probe reads the AT-D3-23, -31, -32, -33 and -36 runs and
   `fx-coord`'s, and a walker's sampled point is held on open lattice (no wall or standing piece's cell), its plant a
   standing walker moved into its snack table; an A24 run (`flip`) is read for the desk rows; the browser leg's `face` plant
   is re-anchored to the face left out of the atlas, because the blink now sets the material's map every frame and
   dropping the map no longer removed the face, and the `face` row hides the marks' layer with the labels'; (n) **a slice-4 defect
   found and fixed** in its own commit: `camera-acts.js` handed `OrbitControls`' `dollyIn()` the house notch, which that
   method multiplies the distance by, so `+` and the zoom-in button moved the camera away; the probe pinned the inverted
   call (its stub recorded names) and now reads each key's effect on the distance, and the browser leg's camera row reads
   the buttons. **Not built:** A16's walk between desks — the scene emits the move's two ends and no route, and the 2-D
   painter draws nothing for it, so a 3-D walk would need a route the plan does not describe; A12's eased gauge (the
   gauge is the card's and the drill-down's); § 3.3's 512 px face bucket for the near desks (every face stays 256 px,
   § 6's texture row keeps the headroom) — choosing when a creature is re-rasterised and with what hysteresis is
   mechanism the plan names and does not describe; the ride's leaves (`scene.ride`), slice 6's (built there). The cap floor's figures,
   read by `node tools/design/floor3d.browser.mjs --row budget` (2026-11-12, this host's SwiftShader): draw calls 154
   against 260 — characters 102 (S + 2 I, S = 6, I = 48), furniture 36 against 22 k = 88 (k = 4), walls 2, the fixed term
   14, exactly the count its members give (`fixedOf()`: a plane per grid, the band, the discs, a screen per monitor, the
   doorway's cab and leaves, and each restroom door's leaf and field), the transient term 0 (nothing in flight on the cap fixture); triangles 95,272 against
   150,000; texture memory 58.3 MB against 128 MB; `.glb` 0.15 MB against 2 MB. The transient term on `fx-coord`'s `coord`
   run peaked at 4 calls (a bird, its envelope, the ring and its singer); the bound's worst case — a post to every desk of
   the cap floor while every screen cross-fades — is derived, not read.
   **Amended (2026-11-12, the operator's report that the interns sat inside their couch and its arms crowded the end
   interns):** the slice-4 side table was one sofa a desk, fitted to the 2-D side table's rect at a guessed height and
   depth, its arms thickened by the stretch, and every intern stood on the floor — `floorWorld()` gave an intern the
   slab's top and `body-paint.js` stood every seated body at `y = 0` whatever it was given. Now the world's
   `parts.sideTable` is **a couch a row of the side table's seats** (decision 86's couch, as the 2-D floor draws it; the
   rows read off the element's `seat_at`), each the box the furniture fits the kit's sofa to: one scale every way
   (`COUCH_SCALE`, its back rising half an intern above its seat, to under the chin), lengthened between its arms
   (`furniture.js`'s `lengthened()`, the arms keeping their thickness), its arms' inner faces `COUCH_MARGIN` outside its
   first and last interns' frames, an intern's foot at the middle of its seat's depth. An intern stands at the couch's
   seat height (`COUCH_SEAT_Y`), the file's own seat at that scale, from the one record of the file's measures
   (`floor-world.js`'s `COUCH`), and the bodies, their contact discs and their marks stand at the world's height. The
   world probe's `seating` leg re-measures the sofa off the file the kind map names, holds `COUCH` to it, and holds every
   intern on a seat between its couch's arms by that margin and every couch out of its desk, at one intern and at the
   cap; its plants are the floor height, the couch as wide as the side table's rect, and a guessed seat height. § 6's
   furniture term counts the couch as one instanced mesh per primitive per couch length a floor stands — a row's places
   set the length, so at most a row's worth of lengths — and the cap floor, every couch a full row, stands one length.
   ⭐ As built since card#15491: the couch is a first-party model built in code in the kit's sofa's place, of the same
   proportions, so `COUCH` holds what it held; the `seating` leg measures that model and holds it to the record.
   **Amended again (2026-11-13, the operator's report that interns walked through the couch to their seats, and the
   operator's choice of option A — `FLOOR.md` § 13 row 120):** the couch is no longer the file at one scale every way.
   Each row's couch stands on the layout's footprint (`desk-layout.js`'s `COUCH_FOOTPRINT`, `couchFootprint()`): `couchesOf()`
   keeps `COUCH_SCALE` up and across — the seat's height, the arms' thickness, the length between the arms — and makes the
   couch as deep as the footprint, its front edge the footprint's, so an aisle is left in front of every row where the
   file's own depth left the back row's couch almost against the front row's. The router reads the same footprint: an
   intern reaches its seat only by a straight step from the cell in front of it (`route.js`'s `route()`), and the world
   lifts the walker onto the seat through that step (`walkerAt()`), so it no longer stands on the floor at its foot and
   pops onto the cushion. The `seating` leg holds each couch to its row's footprint in depth and inside it across; the
   `steps` leg holds the rise; its plants are the couch at the file's own depth, the lift only at the foot, and no lift.
6. **The ride from the 3-D floor** — the doorway as the control, the cab modal, `ride-page.js`'s route kind, the
   arrival on the destination's 3-D route; `TheFloorsRideIsNavigationTest`'s shape on the new page.
   **As built (2026-11-14, on the operator's choice of option A — the existing cab, no camera ride), where it departs
   from the text above, each the coder's to argue at review:** (a) **the route kind is not a member `ride-page.js`
   writes**: the handover the departing page writes is the navigation itself (`window.location.assign(ride.route)`),
   whose route is the chosen stop's `href` with `#ride` (`wire/ride.js`'s `opened()`), and the destination reads the URL
   alone — so the route kind rides in that URL's path, as the stops' `href`: the floor screen is handed the page's
   `route` and offers every floor stop at `floorRoute(route, key, null)`, which `floor/floor-page.js`'s `routeOf()` now
   calls too, the floor pages' one statement of § 3.8's URL shape (`ROUTE_SEGMENTS` moved with it); `ride-page.js` and
   `ride.js` are unchanged, and the lobby's cab, whose stops are the plaques', still reaches `/floor/{floor}`;
   (b) the doorway's pointer half is a press that never moves `DRAG_SLOP_PX` before its release, whose ray meets an undrawn hit plane over
   the elevator's frame — its surround since card#15104, so the call plates beside it ride too — (`room-paint.js`'s `isDoorway()`) before any wall, piece or room part — bodies and birds are not
   in the ray's population, as the 2-D floor's walkers let the pointer through; its keyboard half is a `role="button"`
   that `floor-labels.js` keeps first in the label layer (the band is the room's back), unseen until it has the
   keyboard's focus and letting the pointer through to the canvas, its focus moving the target to the doorway as a
   desk's name does — the `focused` hook now takes a floor point and a name; (c) the ride's band leaves (`scene.ride`,
   slice 5's *not built*) are drawn: `cab-paint.js`'s band-leaf table is one function (`bandLeaves()`) that the 2-D
   style (`rideLeaves()`, its strings unchanged) and the 3-D level (`rideLeafLevel()`, CSS's `ease-in-out` solved) both
   read, the room stepping a frame a display refresh while they move; (d) `floor3d.blade.php` declares
   `data-ride-reveals`. The checks: `TheThreeDFloorsRideIsNavigationTest` (its probe `three-d-ride-probe.mjs`) and the
   browser leg's `ride` row.
7. **The default** (gated on the operator's reading — Q3's answer A was *beside first*): `/floor/{floor}` serves the
   3-D view and `/floor/{floor}/2d` the drawing, the pills swapped, `FLOOR.md` § 4.4's table amended — one route change.
8. **The building in volume** (the operator's *eventually*, comment 17050; its own operator gate before it starts):
   `/building` stands N `floorWorld()`s at `y = storey × ROOM_H_U` plus a slab's thickness — **the real storey replaces
   stage 1's exploded, visibility-derived storey** (§ 12 item 7: that derivation retires with the pictures), the
   slab's picture replaced by the floor itself; `LOD` per character (the full body near, a merged low body far,
   nothing past the fit distance) and `InstancedMesh` across floors for the kit; the cut-away rule extended to the
   slab above (the floor above a focused floor is lifted or faded — the dollhouse's removable storey); the camera
   `OrbitControls` with the stack's box as its clamp, the overview and per-floor focus poses becoming set poses and
   *Walk this floor* a dolly into the same scene (no navigation); the labels through `CSS2DRenderer`, retiring
   `building/labels.js`'s docking; the budget re-derived for N floors (§ 6 × N with LOD's reductions, measured).
   Gated at its own Appendix B row.

## 10. What could falsify it, and what is not defended

- **The toy look is wrong.** A lathe-and-capsule creature may read as a bead toy rather than the sheet's creature.
  Named, and gated: slice 3's sheet capture is the reading, before any page work rests on it; the fallback is (c)
  for the characters, which this plan prices but does not design.
- **Two vocabularies on one floor** (§ 3.2): Kenney's chunky furniture beside the generator's creatures. The
  recolour and one toon material are the reconciliation; the reading at slice 4 judges it; a first-party furniture
  slice is the exit.
- **The kit's contents are unverified** (§ 3.2): the mapping may leave many kinds to first-party pieces; the slice-1
  card record is where the gap is measured, and the first-party `piece3d` path exists from slice 1.
- **The camera inside a desk** (§ 3.7, chosen): a target panned deep into a desk's box and the eye dollied to the
  minimum shows the desk cut by the near plane until the viewer moves. Not defended; read on the sandbox.
- **The face texture at distance**: a 256 px face on a head 1 unit tall at 20 units is under a device px — fine; at
  `minDistance` it is ~0.5 device px per texel on a 1,080 p stage — the 512 bucket for the desks within 3 units of
  the camera; measured on the shell, read by eye on the sandbox.
- **Walls lowered under a camera that orbits fast** flicker between cut and restored; the 150 ms tween and a
  hysteresis of one frame are the defence; read on the sandbox.
- **`CSS2DRenderer` sets `display: none` on a label whose point is outside the camera's depth range** (read in the
  addon, § 2.1) — a desk behind the eye leaves the accessibility tree while the camera stands inside the floor,
  which is the `hidden` stage 1 refused for its labels. The defence is the floor page's own list view under the
  stage (`desk/desk-list.js`), which carries every desk whatever the camera does, as it does on the 2-D page beside
  the drawing's nameplates; the browser leg holds it (§ 8 item 5). Not defended: a browser that reorders
  absolutely-positioned elements in its accessibility tree (none known).
- **The import map's bare entry** is a first; a browser that supports import maps supports bare keys (they are the
  feature's purpose); no new population.
- **Texture memory at the cap × N floors** is slice 8's, re-derived there.
- **Deliberately not defended**: two viewers' cameras (navigation is never state); a floor so wide the far wall is a
  line (the viewer dollies); a kit file replaced upstream (the manifest's sha256 is the pin); an authored floor with
  more desks than the cap floor (§ 6's per-desk cost is printed, not bounded).

**Residual risks, one line each, and the slice test that owns it.**
- A character cannot be drawn in two calls with its face and laptop → § 6's budget moves; owned by slice 3's
  `renderer.info` read over one character.
- The kit carries more primitives per file than three (`k`) → the draw-call figure moves; owned by slice 1's card
  record and slice 4's budget leg.
- A library default (pan mode, damping, the wheel at the limit, the `info` members) is not what the file was read
  to say → owned by slice 4's page-configuration test and the browser leg's pan, wheel and budget rows.
- The per-seat offset leaves two seats in phase by coincidence on a fixture → owned by slice 5's two-seat leg, which
  searches for a differing pair and fails as a control if none.
- A label behind the eye leaves the tree → owned by slice 4's list-view row.
- The band's foot strip hides a ride's leaves at the moment a viewer behind the room wants them → owned by the
  slice-4 reading; the leg only holds that the motion continues. Retired by card#13033: the band is never lowered.
- A z-fight at the face patch, the disc or the status surface → owned by the slice-4 sandbox read; no node test
  sees it.
- A 3-D URL written in the 2-D form, or a seat read as `3d` → owned by slice 4's URL rows and the route test.
- The Gate 2 clause admits a `.glb` whose embedded image is not a PNG → owned by slice 1's RED for the image
  format.
- The cap floor under-represents an authored floor → owned by nothing but the printed per-desk cost; stated, not
  defended.

**Cross-boundary conditions by name (canon #7).** Upstream Three.js and its addons, and Kenney's kit → this
repository: each DECLARES its licence and bytes in its package or page; this repository CHECKS the bytes
(`vendor-pin-check.sh` against the published digests; the manifest's sha256 per `.glb`, and Gate 2's clause over
what the file contains) and the licence string against the closed allowlist; what neither end can verify locally is
the behaviour in the viewer's browser (a real GPU, Safari's and Firefox's WebGL 2 and pointer events, a real
trackpad's inertia under `OrbitControls`), which the browser leg exercises on one pinned engine and names as
unverified for the rest. Intra-repo: the scene → the world → the renderer is one code path, and AT-D3-38's set
equalities are the check that the renderer shows the floor the floor page shows.

## 11. FLOOR.md amendments — what revision 2 applied, and what waits

Applied by **revision 2** (this commit), each a diff to the owning text with its reason recorded there:

1. **§ 10.4's projection bullet** — the stage-2 paragraph now states the 3-D floor's projection: a perspective
   camera above the floor, any heading, elevation from just above the plane to straight down, never below; items
   1–6 re-read for it: (1) the plane is a texture on `y = 0` — unchanged; (2) *face-on* becomes *a body, oriented*
   — the sitter on the band side of the desk facing the front (M4, the 2026-10-06 ruling's side), the chair behind
   its sitter, **the monitor facing its sitter and the laptop its intern, with the status floating as a camera-facing
   label over each desk — the operator's answer to Q4 (comment 17086), which applies to the 3-D floor alone; rows 59
   and 87 keep binding the 2-D floor**; (3) the Y-sort
   is the depth buffer; (4) every wall is a box at the door view's two heights and the cut-away lowers the ones
   between the eye and the target to 0.15 units over 150 ms; (5) one light from the top-left — unchanged; (6) labels
   over the scene — unchanged, through `CSS2DRenderer`. Supersedes: row 49's oblique FOR THE 3-D FLOOR ROUTE; the
   2-D route keeps row 49 while it exists (slice 7 decides which route is `/floor/{floor}`).
2. **§ 4.5's camera bullet** — the 3-D floor's camera: `OrbitControls` **reading the pointer itself** (the one page
   off the house gesture wire), the limits of § 3.6 (88°, 1.2 units, 50°; as built the entry is 36°, § 3.6; the near plane's figure stays this plan's,
   § 12 item 2, since § 12 of `FLOOR.md` binds a figure to a sentence and the sentence there says only that the
   corners stay above the plane), right-drag pan, the keyboard map through the house keys wire, reduced motion. Supersedes: nothing on the 2-D pages (row 39 binds them); item 49's
   *right-drag is the browser's* is amended for the 3-D floor by the operator's Q2 answer.
3. **§ 4.4's route table** — `/floor/{floor}/3d`; slice 7 swaps the rows.
4. **§ 1.2's library row** — the adopted addons named beside Three.js.
5. **§ 10.1 clause 1** — `.glb` admitted, with the fourth clause's four checks, landing with slice 1's gate change.
6. **§ 10.6's theme model** — the optional `piece3d` export.
7. **§ 12** — rows *Floor 3-D camera* (88°, 1.2 units, 50°; as built 36°, § 3.6) and *Floor 3-D cut-away* (0.15 units, 150 ms), each
   citing the section that carries the figure (`verify-floor.py`'s G4 holds each integer there as a whole token).
8. **§ 6.3's timer bullet** — the renderer's frame loop and its stop (M2).
9. **§ 13 row 119** — the 2026-11-11 ruling, decided, with § 2's rejected alternatives; **§ 14 item 49** — the lead
   line corrected to DECIDED, the three answers recorded with their comment ids, the relayed rulings sourced to
   comment 17050.

Waits for a slice, with its reason:

- **§ 11's AT-D3-38 and its Appendix B row** — added by **slice 2**, which lands the probe they name:
  `tools/design/verify-floor.py`'s G5 holds every acceptance test to a suite and its fixture names both ways, so a
  test written ahead of its suite reds the gate on this commit. **Landed with slice 2 (2026-11-11) as Appendix B row
  51** — rows 49 and 50 were taken by card#13117 slices S4 and S5 in the meantime — and as AT-D3-38's world half; its characters' half
  is added by slices 3 and 5.
- **§ 4.4's row swap** — slice 7, after the operator's reading (Q3 A).

## 12. Seat rulings — reversible by the operator, each one constant or one rule

1. The unit, the frame and `worldOf()` are stage 1's (§ 3.1); the heights are the door view's cm over `UNIT`; the
   depth/height split is `anchor3d()` — no new figure.
2. `maxPolarAngle` 88° from vertical; `minDistance` one character height; `maxDistance` 1.5 × the fit; the camera's
   near plane 0.05 units (derived in § 3.6 so the near plane's corners stay above the floor); the entry pose at the
   home tilt from the front at the fit distance, set from the spherical figures (as built: the room box framed edge to
   edge, § 3.6's *Entry*); `enableDamping` on with the library's
   factor, off under `reduce` (§ 3.6).
3. **The keyboard map**: arrows rotate and tilt, Shift+arrows pan, Page Up / Page Down raise and lower the eye (as
   Alt + a vertical drag does), `+`/`−` dolly, *Fit* the entry pose; the keys wire
   hands the key event's modifiers to `drag(dx, dy, modifiers)` as an optional third argument; the keys are wired in
   the hoisted page over the renderer contract's `keys`; the library's key listener is never connected (§ 3.6).
4. **A seat's character costs at most one draw call and an intern's at most two** — one skinned mesh over one skeleton per character, its joints
   rigid, the body and the face one material (a face atlas), the laptop the second; the budget's per-term bounds `S + 2 I`, `22 k`, 2, 20 and 19 (§ 6); poses and clips one encoding (`POSES`, `CLIPS`) that STEPS at the loop's rate;
   the mixer's time SET on every frame — a held loop from the last paint plus the character's own loop offset, keyed by its
   seat or intern key, an in-flight row from its elapsed time — never accumulated, with no per-action start time (§ 3.3, § 3.5).
   in slices 3 and 5.
5. The face is the 2-D face as a texture; the body is geometry over the species' shared `shape` data (§ 3.3).
6. The kit is recoloured from `PALETTE`; one toon material for creatures and furniture; the sitter on the band side
   (§ 3.4). (The monitor's and the lid's facing are the operator's, Q4, not a seat ruling.)
7. Stage 1's exploded storey retires with the pictures at slice 8; the real storey is `ROOM_H`.
8. The 3-D floor is a route beside the 2-D page until the operator's reading (the operator's Q3 A); the 2-D page is
   the WebGL fallback.
9. `building/labels.js`'s hand docking is a hygiene migration to `CSS2DRenderer`, bundled into slice 8 and not
   before (no product impact on its own; canon #18).
10. `three-mesh-bvh` is adopted only on its measured trigger (§ 2.1).
11. No camera collider (§ 3.7); the cut-away lowers walls and the band to 0.15 units over 150 ms and never cuts a
    desk or a character. As built (card#13033): walls alone — the band is never lowered.
12. The target's box clamp is three lines after `update()` in the renderer, the box `view-limits.js`'s — the one
    first-party piece of camera mechanism, and the one clamp (§ 3.6). As built (card#13033): the one clamp holds the
    eye in the office, `view-limits.js`'s `confine()`, with no update after it (§ 3.6's as-built note).

## 13. Operator questions — all four answered on 2026-11-11

**Q1 — Where the models come from. ANSWERED A** (the operator, 2026-11-11, card comment 17077: *"Q1. A"*):
characters first-party, furniture from Kenney's Furniture Kit (CC0), the room first-party, with B's `piece3d` path
for what the kit lacks and C held as the exit; the asset gate admits `.glb` (§ 3.2). The three options as put are
revision 1's record, folded into § 3.2's table.

**Q2 — The camera: orbit + pan + zoom, and the pan gesture. ANSWERED A** (comment 17079: *"Q2. A / Q3. A"*): orbit +
pan + zoom, right-drag pans, two fingers on touch (§ 3.6). The walk mode (C) is not built; B's Shift + a left-drag pans too, as the library's default beside the right-drag.

**Q3 — Does 3-D replace the 2-D floor page, or sit beside it? ANSWERED A** (the same comment): beside first —
`/floor/{key}/3d` built beside `/floor/{key}`, the default swap after the operator's reading (slice 7). The example as
put said the floor page's *3D* pill would open the 3-D floor; corrected: the floor page gains a separate *Floor in
3D* pill and `/building` keeps its *3D* pill (§ 3.8) — kept, and whether two pills read well is confirmed at the slice-4 reading — the substance of the answer, *beside first*, is unchanged.

**Q4 — Which way the monitor and the intern's laptop face in 3-D. ANSWERED** (the operator, 2026-11-11, card comment
17086: *"Q4: A"* — the question as the coordinating seat put it and its option A, quoted from that record: *"real 3D
— each monitor faces its sitter, each laptop faces its intern; the status also floats as a camera-facing label above
each desk, readable from any angle. The 2D rulings stand for the 2D floor; the 3D floor follows A"*). Where it lands:
§ 3.4 (the facings), § 3.9 (the `status` label, computed by `floor-world.js`, second in each desk's label order),
§ 6 (no draw and no texture — it is DOM), § 8 items 2 and 5 (its two tests), § 11 item 1 (closed on this answer),
`FLOOR.md` § 10.4's stage-2 paragraph. The options as this plan first put them are kept below as the record of what
was weighed; the operator's option set was the coordinating seat's, and its A is the substance above.
*Context, as weighed here:* two standing rulings fix orientations for a drawing seen from one side. `FLOOR.md` § 13 row 59
(2026-10-06/07, card#11046): *"yes, the monitors face us and show the status"* — the monitor's screen faces the
2-D viewer, a 3/4-game cheat so the state line can be read. Row 87 C1 (2026-10-27, card#12448): the intern's laptop
lid's BACK faces the viewer, with its stickers. In 3-D the viewer walks round the desk: kept as ruled, a character at
its keyboard faces the back of its own monitor, and an intern types on a laptop whose lid faces away from it; the
screen's text is still read by orbiting to the front. The sitter's side is already pinned (the band side, the
2026-10-06 ruling) and is not this question.
*Options:*
- **A — keep both rulings as they stand.** Example: standing at the room's front you see every screen's status
  line and every laptop's stickers, as on the 2-D floor; walking behind a desk you see the sitter's face and the
  monitor's back between you.
- **B — reverse both for the 3-D floor: the monitor faces its sitter, the laptop's lid faces its intern.** Example:
  from the front you see monitor backs and read each desk's state from its chip and facts card (labels, always
  readable); orbiting behind a desk shows the screen over the sitter's shoulder, as in a real office. The 2-D page
  is unchanged either way.
- **C — reverse the monitor, keep the lid** (or the converse): one cheat kept where its reason — the stickers, or the
  status line — is the thing the operator wants seen from the front.
*This plan's recommendation had been B* — the room is now a place the viewer stands in and the labels carry the
state at every angle; the operator's answer is B's facings plus a status label, and slice 4 builds it.

The building-in-volume slice (8) returns to the operator with its own questions before it starts.

## 14. The look pass — light, ramp and ground shade (card#13033, 2026-11-20)

**What this section is.** A design for ONE pass over the 3-D floor's look, sized to about half an hour of coding,
written from the sandbox as it stood on 2026-11-20 (`/floor/sola/3d`, `/floor/aimla/3d`, and the 2-D floor beside
each). It builds nothing the operator has already ruled and another branch is building (the opening fit, the thought
bubble, the building view's removal, the cab's handrail). Its figures are `FLOOR.md` § 12's *Floor 3-D light*,
*Floor 3-D ramp*, *Floor 3-D ground shade* and *Floor 3-D pixel ratio* rows; this section owns the derivation.

### 14.1 The audit — what makes the floor read flat, ranked

Each cause is read from the code and re-derivable; the screenshots are the sandbox's, taken with the UAT shot
script at 1400 × 1000 and not committed (the repo holds no real floor's content).

1. **Every lit face is the same brightness, and the floor is clipped.** `floor-paint.js` lights the scene with a
   hemisphere light at 1.7 and a directional light at 2.2. A toon material's face is its colour times
   `(sun × ramp + hemisphere) / π`: an up-facing face is `(2.2 + 1.7) / π ≈ 1.24` — past 1, so the floor's painted
   boards clip to near-white (the 3-D floor's boards are paler than the same theme's on the 2-D floor) — and the
   library's default ramp has two values, 0.7 and 1.0, split at `dot(N, L) = 0.4`, which the sun at `(-4, 8, 6)`
   puts BOTH a top (0.74) and a front (0.56) above. A desk's top and its front are therefore one colour, and the
   faces turned away are ≥ 0.9. Seen: a desk, a couch and the tank each read as one flat silhouette.
2. **Nothing touches the floor.** Furniture, walls and the band meet the plane with no shade at the foot; only the
   bodies have a mark (`body-paint.js`'s disc — a hard-edged black circle at 0.18), which reads as a hole, not a
   shadow. Seen: desks and couches look pasted on; the partitions look like paper strips.
3. **The room pays no attention to the hour.** The windows show A17's sky (night, with a moon), and the room is lit
   as at noon; the 2-D floor has the same gap, but the 2-D art carries its own painted light and the 3-D kit does not.
4. **The room floats in a flat field.** The clear colour is one flat `--house-trim`; nothing grounds the slab the
   floor stands on. (Not in this pass — built by card#13522, § 14.7.)
5. **Furniture is one flat fill per part.** The kit is recoloured per material with no texture, edge or rim; § 10.4's
   cream rim and inked line have no 3-D counterpart. (Not in this pass — built by card#13524, § 14.9.)
6. **The walls are bare slabs.** No cap tone, skirting or rail on the partitions and side walls, beside a band that
   has all three. (Not in this pass — built by card#13523, § 14.8.)

Items 1–3 are one pass — the light rig, the ramp and one ground decal — and outrank the rest because they change
every pixel of every object for one small module each. Characters are already real geometry (`creature-paint.js`'s
skinned mesh), so "real 3-D characters" is not a pass that is owed.

### 14.2 The shape, and what was rejected

**Chosen: a balanced light rig that never clips, a four-value ramp shared by every toon material, and ONE instanced
ground-shade decal** that replaces the bodies' discs and also lies under the furniture, along the walls' feet and
(after dark) under the floor lamps. No shadow maps, no tone mapping, no post-processing.

- **Rejected — shadow maps from the sun (PCF soft).** The mechanism costs what this floor budgets against: the
  shadow pass draws every caster a second time, and `renderer.info.render.calls` counts it, so § 6's characters term
  (`S + 2 I`, 102 at the cap) and furniture term double and the 260 budget reds; the creatures' face material is
  `alphaTest` and a second, transparent material during a fade, each needing a depth material of its own; the
  cut-away lowers walls, so shadows would sweep the room as the camera turns; and a shadow edge across a toon ramp's
  hard step bands and acnes on the kit's low-poly faces. What it would buy over decals — furniture shading furniture
  — is not what the audit found missing. A decal is also § 10.6's own rule, *"a contact shadow is a soft plum
  ellipse at the foot"*.
- **Rejected — ACES / AgX / Reinhard tone mapping.** Tone mapping exists to compress a scene whose light exceeds 1.
  This rig is fixed, so the excess is removed at its cause (the sum of the lights) rather than compressed; and a
  tone curve shifts every palette colour and the painted plane and band away from the 2-D floor's, and reaches the
  screens' and the cab's `MeshBasicMaterial` too. `NoToneMapping` is pinned explicitly so a library default cannot
  change it.
- **Rejected — baking the corner darkening into the plane's canvas.** The plane is the theme's 2-D document, and a
  wall's foot is the world's; drawing one into the other couples the texture's key to the walls.

### 14.3 The spec

**(a) One home for the figures — new `server/public/js/floor3d/look.js`, pure (no Three, no DOM).** Exports a frozen
`LOOK` holding every figure of § 12's four rows, and `upFace(phase)` — the up-facing face's light,
`(sun.intensity × sunColour + hemi.intensity × skyColour) / π` per channel in linear light. Nothing else in
`floor3d/` writes one of these figures. The character tools' stage (`tools/characters/stage3d.js`) lights from it too,
in the windowless `unset` phase, so the 3-D sheet and `distinct.browser.mjs --source 3d` judge a body under the light
the floor draws it in, not a light of their own. Under this light the cat's grey-blue colourway and the raccoon's
mauve-grey one read layout ΔE 9.4 apart at silhouette IoU 0.84 — under the distinctness bar — so the raccoon's fifth
colourway is a deeper plum, `#7d6878` (from `#857a84`), which reads 11.1 apart.

**(b) The lights — `floor-paint.js`'s `worldRenderer()`, the `hemi` and `sun` it already makes.**

| | value |
|---|---|
| sun direction (from the target) | `(-0.24, 0.80, 0.55)` — still § 10.4 item 5's top-left; `sun.position.set(-2.4, 8, 5.5)` |
| sun intensity | **1.1** |
| hemisphere intensity | **2.04** (so `1.1 + 2.04 = π`: a white up-facing face is exactly its own colour) |
| hemisphere ground colour | `#c9b8c4`, every phase |

The phase is A17's sky as the scene already carries it for the windows: `sceneIn.band?.windows[0]?.sky ?? 'unset'`
(`room-paint.js` reads the same member for `SKY_PAINT`). Set in `paint()`, a cut — nothing tweens, so reduced motion
has nothing to turn off, and a snapshot paints the phase it holds.

| phase | hemisphere sky | sun |
|---|---|---|
| `day`, `unset` | `#ffffff` | `#fff6e6` |
| `dawn` | `#fff0ea` | `#ffe6cf` |
| `dusk` | `#f8ecfb` | `#ffe2c2` |
| `night` | `#dfe4ff` | `#ffe9c4` |

The tint changes hue, never legibility: `upFace()` stays between 0.75 and 1 on every channel in every phase.

Also in `worldRenderer()`: `renderer.toneMapping = NoToneMapping`, `renderer.outputColorSpace = SRGBColorSpace`
(both the library's defaults, now stated), and `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`.

**(c) The ramp — new `server/public/js/floor3d/toon.js`.** Exports `toon(params)`: a `MeshToonMaterial` with
`gradientMap` the one shared ramp — a 16 × 1 `DataTexture`, `RedFormat`, `NearestFilter` both ways, no mipmaps,
texel `i` covering `dot(N, L)` from `-1 + i/8`:

| `dot(N, L)` | texels | value |
|---|---|---|
| below 0 | 0–7 | 0 |
| 0 to 0.5 | 8–11 | 0.45 |
| 0.5 to 0.75 | 12–13 | 0.90 |
| 0.75 and up | 14–15 | 1.0 |

With (b)'s sun a top is 1.0, a face toward the viewer's side 0.90, a face toward the left 0.45 and a face turned
away 0 — in linear light 1.00 / 0.82 / 0.66 / 0.50 of the colour once the hemisphere is added, about 100 / 91 / 83 /
74 % as displayed. **Every `new MeshToonMaterial(` in `floor3d/` becomes `toon(`** — the population is
`grep -n "new MeshToonMaterial" server/public/js/floor3d/`, and after the change that grep prints `toon.js` alone.
`floor-paint.js`'s `webglcontextrestored` handler flags `gradientMap` beside `map`.

**(d) The ground shade — new `server/public/js/floor3d/ground-shade.js` (Three) over new pure
`server/public/js/floor3d/shade-rects.js`.** This REPLACES `body-paint.js`'s `discGeometry`, `discMaterial`,
`standDiscs()` and `DISC`; it does not sit beside them.

- `shadeRects(world, footprints, still, phase)` (pure) returns a list of
  `{ x, y, z, hw, hd, turn, round, soft, strength, glow }`:

  | what | `hw`, `hd` (units) | `round` | `soft` | `strength` |
  |---|---|---|---|---|
  | a still body (the population `standDiscs()` drew: `wantedBodies()` with `at !== null`), at `at.y` | `0.16 × h` both | 1 | `0.14 × h` | 0.30 |
  | a piece of furniture standing on the floor (`at.y === 0`, no `facing`), turned as it is | half its fitted footprint | 0.35 | 0.12 | 0.26 |
  | a wall run at the floor | half the run's rect | 0 | 0.28 | 0.20 |
  | the band's foot, a line (`hd` 0) along `world.band` | `band.w / 2`, 0 | 0 | 0.28 | 0.20 |
  | a floor lamp's pool, only in a phase whose `SKY_PAINT` lights the city's windows (`city_lit` above 0: `night`, `dawn` and `dusk`; `look.js`'s `poolShows()`) | 0, 0 | 1 | 1.1 | 0.16 times the phase's `glowLevel()` (since § 14.11), `glow` |

  A **wall run** is the cells of `world.walls` with `box.y === 0` joined: consecutive cells of one row into a run
  along `x`, then the cells left over joined along `z`; a cell is in one run. Runs overlap only where two meet, which
  darkens the corner — wanted. A **footprint** is read off the matrix that stands the body (`furniture.js`'s
  `footprintOf()`, as built with § 15.3's rule W): the plan centre of its box through `fitted()`'s matrix — or, for a
  first-party piece (`piece3d()`'s: the tank, the copier, the cooler), its merged geometry's through `placedParts()`'s
  — with its half width and depth at that matrix's scale, so it lies under the body wherever its anchor, turn and plan
  put it; `createFurniture()` returns them as `footprints()`, with each one's kind, and a dressing none. A lamp's pool
  is centred on its lamp's footprint.
  `body-paint.js` returns its still bodies as `still()`. The lamp is the one standing kind built with a lamp's shade:
  `floor-lamp` (`look-probe.mjs`'s `pool` leg holds it to the kind map's models). `world.walls` holds no cell along the band's foot
  (`floor/floor-walls.js` leaves the footprint's top row out, the band standing in for it — the probe's `band` leg
  holds that on the shipped default), so the band's own line is kept.
- `groundShade({ group })` draws them as ONE `InstancedMesh` of a unit quad lying on the floor, on the `fixed` term,
  `0.003` above each rect's `y` (the discs' lift), with one `ShaderMaterial`: `transparent`, `depthWrite: false`,
  `premultipliedAlpha: true`. Per instance: the matrix (translation and `turn` only), `extent` (`hw`, `hd`, `round`)
  and `falloff` (`soft`, `strength`, and the blend: shade, glow, or since § 14.7 the slab's drop). The vertex stage scales the quad to `hw + soft`, `hd + soft`; the
  fragment stage takes the rounded-box distance `d` (corner radius `round × min(hw, hd)`), and
  `a = strength × (1 − smoothstep(−0.5 × soft, soft, d))`. Shade writes `vec4(plum × a, a)`, plum `#3d2b3c` (§ 10.6's
  shade); a pool writes `vec4(warm × a, 0)`, warm `#ffd9a0` — under premultiplied blending the first darkens and the
  second adds, in one draw. A fragment outside the planes' union box (a uniform, from `world.planes`) is discarded,
  so a side wall's shade never hangs over the edge of the floor — all but the slab's drop (§ 14.7), which lies past it. The colour goes through `#include <colorspace_fragment>`
  BEFORE it is multiplied by `a`: the sRGB transfer of an already premultiplied colour would lighten the shade (by the
  transfer's arithmetic a plum at 0.3 would be about 1.7× too light in red), so the stage writes the colour, converts it, then
  premultiplies. The quad is scaled in the vertex stage, so the mesh is not frustum-culled by the unit quad's bounds.
- `floor-paint.js`'s `paint()` calls it after `standFurniture()` and `bodies.paint()`, and the kit's `ready` calls it
  again; it rebuilds only when the rect list or the planes changed (their JSON, as `standRoom()` keys the room).

**(e) What does not change.** No material's colour, no texture, no geometry, no camera figure, no animation row. The
cab stays unlit. The screens, the restroom flags and the ring stay `MeshBasicMaterial`.

### 14.4 The population, the budget, and what is capped

- **Materials:** the `grep` in (c). **Shade rects:** printed by `inspect().look.shade` — a count by kind; on the cap
  floor it equals the still bodies plus the floor-standing placements plus the wall runs plus one (plus a pool a lamp
  after dark; and, since § 14.7, the slab's one drop). `inspect().look.population` prints the world's side: the still bodies, the placements standing on the
  floor (`furniture.js`'s `standing()`, counted from the placements, not the footprints), the wall cells' area at the
  floor, the band and the lamps.
- **Draw calls:** the shade is one call and the discs it replaces were one — § 6's fixed term and the 260 total are
  unchanged. No pass is added: one render of the scene per frame, as now.
- **Fill:** the decals are small alpha quads; the largest is a side wall's run, `(d + 0.56) × 0.66` units.
- **Capped:** the pixel ratio at 2 (a 3× phone draws 2.25× fewer pixels; a laptop at 1 or 2 is unchanged). The frame
  loop still runs only while something moves; nothing in this pass asks for a frame.
- **No WebGL 2 / no WebGL:** nothing here needs WebGL 2 (a `RedFormat` data texture, `fwidth`-free shader, one
  instanced mesh — the scene instances already). No WebGL is § 7's fallback, unchanged.
- **Reduced motion:** nothing in this pass moves.

### 14.5 The checks, each seen red once

Checks 1, 2 and 5 are `TheThreeDFloorsLightNeverClipsTest` over `tests/Feature/Floor/look-probe.mjs` (with the `band`
and `pool` legs of (d), and its `furniture` leg — added with § 15.3's rule W — which holds each piece's shade inside its
obstacle rect reaching to its wall and each lamp's pool on its lamp); check 3 is a leg of `Floor3dPageWiringTest`'s
wiring; check 4 is `floor3d.browser.mjs`'s `look` row, run at night and by day on the cap floor (the phase set by the
run's clock, the page held in UTC), which also holds the light's colours, its π sum, the absent tone curve and the pixel
ratio's cap, and red under a second plant, the light never tinted for the phase.

1. **No face clips** — a node test over `LOOK`: for every phase, every channel of `upFace(phase)` is at most 1 and
   at least 0.75. Plant: the old 2.2 and 1.7 in a copy → 1.24, red.
2. **The ramp separates the three faces a viewer sees** — the same test: with `LOOK`'s sun direction the ramp's
   value at the up, the `+z` and the `−x` normals are three different numbers. Plant: the old `(-4, 8, 6)`
   direction → two equal, red.
3. **One ramp** — the `grep` in (c) as a lint leg beside the others. Plant: one `new MeshToonMaterial(` left in
   `furniture.js`.
4. **The shade covers its population** — `tools/design/floor3d.browser.mjs` reads `inspect().look.shade` against
   the world's own counts; the walls by area, since a run count is the join's own answer. Plant: the furniture's
   footprints dropped.
5. **`shadeRects()` joins runs** — a node test: a straight wall of *n* cells is one rect of *n* cells' length; an L
   is two. Plant: the join removed → *n* rects.
6. **By eye, on the sandbox, before the PR:** `/floor/sola/3d` zoomed to a desk — its top, front and side three
   tones; a soft plum pool under every desk, couch and body; the boards the 2-D floor's colour.

### 14.6 Not defended, unverified, and the next passes

- **Not defended:** a floor whose planes leave a gap inside their union box (the shade would cross the gap; no
  shipped map has one — `world.planes` on the default map is one grid). A piece of furniture turned by other than a
  quarter turn is drawn correctly (the quad turns with it).
- **Settled in the build:** `world.walls` holds no cell along the band's foot, so the band's rect stays; the floor
  lamp's kind is `floor-lamp`. **Unverified in this pass:** the figures by eye on the sandbox — every strength and colour here is derived, none has been seen
  rendered, and the coder's reading at check 6 may move them inside § 12's rows.
- **A smell, outside this pass — confirmed and built by card#13527:** nothing in `floor3d/` read `desk.lighting`, so
  the 3-D floor drew a stale, offline or catching-up desk at full light. `floor3d/desk-light.js` now draws § 7.3's
  treatment on the desk's furniture, its screen and the bodies seated at it, from the figures the 2-D painter's
  `lighting-*` classes are written from (`desk/desk-poses.js`'s `LIGHTING`); a walker is in full light, as the 2-D
  floor draws it outside its desk's group. A faded desk (`dimmed`, `dark`) is mixed `fade` of the way from the floor's
  boards as an up-facing face shows them (`look.js`'s `boardsShown()`) — the 2-D desk's opacity over its floor, opaque
  in 3-D — so an offline desk reads quiet and switched off; multiplying it by `fade` drew it near-black (card#15107). What the desk stands
  because of its seat (a prop label, § 3.9) takes the same figures as its element's opacity and `saturate()`. **Open:** the
  desk's labels that hold words stay at full light, where the 2-D desk group dims its chip and facts with the rest. The
  fold-lag fade (`FLOOR.md` § 7.4) is § 17's.

**The next passes, ranked, one line each — the operator's to choose:**

1. ✅ A backdrop: a soft vertical gradient and a floor slab with a dropped shade under the room, in place of the flat field
   (built by card#13522 — § 14.7).
2. ✅ Wall dress: a cap, a skirting and the band's rail carried round the side walls and partitions (built by card#13523 —
   § 14.8).
3. ✅ Furniture surface: a cream rim and an inked edge on the kit, § 10.4's line in 3-D (built by card#13524 — § 14.9,
   in the furniture's own materials rather than an outline pass or inverted hulls).
4. ✅ Lit things: a monitor's and a lamp's faint glow on the desk top after dark; the tank's water lit (built by card#13525 —
   § 14.11, with the lamps' shades lit too).
5. ✅ A walking body's shade, moving with it (built by card#13526 — § 14.10).
6. ~~The 3-D rendering of a degraded desk's dimming, if the smell above is confirmed.~~ Built (card#13527).
7. Real shadow maps, only if the operator wants furniture to shade furniture — with § 6's budget re-derived first.

### 14.7 The backdrop — a slab in a soft gradient (card#13522, 2026-12-07)

**The shape.** The canvas is cleared transparent (`alpha: true`, clear alpha 0), so the stage's own CSS background is the
space the room stands in: a vertical gradient from `--house-trim` — the flat field the room used to float in — at the
top, to `--ground-deep` at the bottom, the page's deepest ground (§ 10.4's dark, quiet chrome round a warm room). The
room stands on a **slab**: a box under the floor's whole slab (`world.slab`), `LOOK.slab.depth` deep, in `--house-trim`
(the 2-D floor's slab colour), lit on the one toon ramp, its top in the planes' plane and pushed back in depth
(`polygonOffset`) so a plane always draws over it. Round the slab's foot lies its **drop**: one more rect of the ground
shade's decal, the slab's own rect at its bottom, fading `soft` units past every edge, in a colour darker than the
backdrop's deepest. The figures are `FLOOR.md` § 12's *Floor 3-D backdrop* row.

**Why these, and what was rejected.**
- **A CSS gradient behind a transparent canvas, not a gradient in the scene.** It costs no draw call, no fill and no
  shader, it is a gradient at every camera pose because it is in screen space, and the 2-D floor's stage already holds
  its backdrop the same way. A `scene.background` texture is drawn as a quad Three adds to the render list outside the
  camera's layers, so every term's render in § 6's budget leg would count it; a sky dome in the scene would need the far
  plane to reach it from every pose.
- **The house trim to the deepest ground, not the 2-D floor's radial `--ground`/`--ground-deep`.** That pair is two
  near-blacks: tried first, the room read on it, but no shade on it could be seen. The trim keeps the colour the 3-D floor
  opened on and gives the drop a ground to darken.
- **The drop in its own deep colour, not the floor's plum.** Plum `#3d2b3c` is lighter than either backdrop colour, so
  under premultiplied blending it would LIGHTEN the space round the slab. The probe's `slab` leg holds the drop darker
  than the deepest colour the stage's background names.
- **The drop in the ground shade's decal, not a mesh of its own.** It is the same soft rounded rect; one more instance
  costs no call. Its blend is `drop` (`shade-rects.js`'s `BLEND`): it alone is not discarded outside the planes' union
  box, since past the floor's edge is where it lies.
- **A slab 0.24 units deep, not the 2-D slab's 8 px carried over (0.08 units).** At the entry the 0.08 slab was a
  hairline about 5 px tall; 0.24 gives it a face of about 14 px, a diorama's base, about a sixth of the room's height.
- **One backdrop for every sky phase.** The light already follows the windows' phase; the space round the room is the
  page's, not the sky's, and the 2-D floor's does not change either. Both phases were seen by eye (below).

**The population, the budget.** Every floor has one slab and one drop: `inspect().room.members.slab` and
`inspect().look.shade.drop`. The slab is one call on § 6's fixed term, which is re-derived to `≤ 21` (the browser leg's
`fixedOf()` counts it among the members); the drop is an instance of the shade's one call; the gradient is the page's.
The 260 total is unchanged. The camera is held above the plane (§ 3.6), so the slab's underside is never seen.

**The checks, each seen red once.**
1. `look-probe.mjs`'s `slab` leg (`TheThreeDFloorsLightNeverClipsTest`): over the shipped default's scene, `slabBox()`
   lies under the floor's whole slab with its top at the plane and every plane on it, and `shadeRects()` lays exactly one
   drop — the slab's own rect, at its foot, fading past every edge — in a colour darker than the deepest the stage's
   background names. Plants: the drop in the floor's plum; the drop shrunk to a point; the slab cut to a plane's width.
2. `tools/design/floor3d.browser.mjs`'s `look` row, at night and by day: the canvas clears at alpha 0 on an alpha
   context, the stage's computed background is a gradient and its top and bottom corners are two colours, and the
   decal draws one drop for the room's one slab. Plants: the canvas cleared to the old flat teal; the drop never laid;
   the stage's gradient one colour top to bottom.

**Seen by eye** (the look row's pictures, at night and by day, from the entry and close to a desk; and, at night and by
day, at the entry's distance with the polar angle at each of its limits — 0°, straight down, and 88°, level — and turned
144° near a desk): the gradient behind the room, the slab's face along the floor's front edge, and the drop a soft dark
band under it; straight down the slab is hidden under the floor and the drop is a faint halo round it. **Unverified:** a real GPU, and the operator's
reading of the sandbox — every figure of the row is chosen and may move on it. **Not measured:** whether the far plane,
derived from the room's box and not the drop's (`view-limits.js`'s `limits()`), reaches the outermost fade of the drop
past the floor's far corner at the dolly's farthest pose; at worst it would cut the faintest edge of the fade.

### 14.8 The wall dress — a cap, a skirting and a rail (card#13523, 2026-12-07)

**The shape.** Every side wall and partition wears the band's dress carried round it: a cap along its top, a skirting
at its foot and a rail at the band's rail height. Each part is a box: the wall cell's own box grown past every face —
the cap by more than the rail, the rail by more than the skirting — over a span of heights (`look.js`'s `wallTrim()`,
from `LOOK.trim`). The figures are `FLOOR.md` § 12's *Floor 3-D wall dress* row.

**Why these, and what was rejected.**
- **Instances of the walls' own meshes, not meshes of their own.** Each wall kind is already one instanced mesh (§ 3.7:
  each wall lowers on its own), so a wall's three parts are three more instances after its body, each in its own
  instance colour on the walls' one white material. § 6's walls term stays `≤ 2`. A merged trim geometry per run would
  not follow a wall the cut-away lowers, and a mesh per part would cost a call more for each part and wall kind.
- **Real relief, not a vertex tone.** The walls' unit box is scaled per wall to its height, so a tone painted into its
  vertices would grow with the wall, and a lowered wall's foot strip would carry a squashed copy. A box grown past the
  wall's faces keeps its own height at every wall height, and it catches the ramp: its top, its face and its side are
  three tones, as a desk's are.
- **No shared planes.** Two coplanar faces in different colours flicker as the camera turns. So every part is grown past
  every face of the wall, no two parts share a height, and the cap stands a little above the wall's top. The `trim` leg
  holds all three at every height the cut-away draws.
- **The theme's colours, not new ones.** The cap is the theme's `view.partition_cap`: the colour the cab's door view
  tops a partition with, and the colour of the `cottage` plane's cap rail. That is darker than the body, where § 14.6's
  line said *a lighter cap*; the 2-D floor's art decides it. The skirting is `wall.skirting_top` and the rail
  `wall.rail`, the band's own. With no palette (§ 9 F14) every part is the house trim, as the body was before.
- **The house theme's heights, for every theme.** The rail is the studio band's (8 px, 54 px above its foot), so it meets
  the band at the back corners. A theme exports no band heights, and adding a theme export for one figure would change
  the theme API (`FLOOR.md` § 10.6 item 1).
- **Under the cut-away.** A wall lowered to its foot strip (`CUTAWAY_H`, 0.15) keeps its cap on what stands and its
  skirting, and draws no rail: the 2-D rule's *every other wall shows only its top edge*, with the edge dressed. A
  lintel lowered to nothing draws nothing. The parts are placed again from the wall's height on every step of the tween.

**The population, the budget.** Three instances a wall cell; `inspect().room.trim` lists each wall's parts as drawn. They
are in the walls term's two calls. Each part is a 12-triangle box, so the triangles grow by 36 a wall cell. The
draw-call total of 260 is unchanged.

**The checks, each seen red once.**
1. `look-probe.mjs`'s `trim` leg (`TheThreeDFloorsLightNeverClipsTest`). Over the shipped default's walls at full height,
   lowered, and between, `wallTrim()` draws each part proud of every face and inside what stands of the wall, with only
   the cap over the top. No two parts share a height. A standing wall has all three parts, a lowered wall its cap and
   skirting alone, and a lintel lowered to nothing none. `wallPaint()` takes every part from each registry theme's
   palette, sets the cap and skirting off the body, and uses one fill when there is no palette. Plants: the rail kept on
   a lowered wall; the cap left at full height; the skirting flush with the wall; the cap in the body's colour.
2. `tools/design/floor3d.browser.mjs`'s `cutaway` row. Looking level with a wall lowered, and back at the entry, every
   wall's parts as the page drew them match `wallTrim()` at the height the wall stands at. Plant: the dress left at full
   height while the cut-away lowers the wall.

**Seen by eye** (the `look` row's pictures, by day and at night, from the entry and close to a desk; the `cutaway` row's
picture of a lowered wall). The rail runs round the side walls and the partition in line with the band's, and stops at
the restroom door's jambs. The cap reads as a darker top edge, the skirting as a darker foot. **Unverified:** a real
GPU, and the operator's reading of the sandbox. **Not defended:** the `cottage` band's plate rail stands about 0.1 units
above the house rail, so on a cottage floor the two rails meet at the back corners with a step.

### 14.9 The furniture's edges — a thin inked line and a soft rim (card#13524, 2026-12-07)

**The shape.** Every piece of furniture — a kit piece, a first-party piece, a dressing, a placeholder's slab — is drawn
with a thin line on each of its creases and on a rounded part's silhouette, and a soft band of the theme's highlight just
inside the line: `FLOOR.md` § 10.4's paint rules, *a cream rim, every line its fill mixed halfway to the ink*, in 3-D.
`floor3d/ink.js` draws both in the furniture's own materials; `furniture.js` marks every geometry it stands and inks every
material it makes. The figures are `FLOOR.md` § 12's *Floor 3-D furniture edge* row (`look.js`'s `LOOK.edge`); the
colours are the floor theme's `RULES`.

**How.** Each triangle's vertices carry `edgeMark`: their barycentric corner, with the component of each edge that is
not a crease held at 1. A triangle that owns a crease narrows to nothing at one of its ends, and the line drawn inside
it with it, so the line is continued into the flat triangle across the diagonal, which meets the crease at that end
alone: that triangle carries, in a component it has free, its corners' distances from the line (`continueLines()`;
`plan-15491-rounder-3d-furniture.md` § 3.8). The fragment stage reads its distance to the nearest crease in pixels as
`min(edgeMark / fwidth(edgeMark))`, and a smooth surface's distance to its silhouette as `|N·V| / fwidth(|N·V|)`. Inside
the line's width the fill is mixed toward the ink in sRGB, as the 2-D paint mixes it, before the light is summed, so a
line shades with its face; past the line, the rim mixes the summed light toward the highlight, fading over its width.
Both land before the colour-space conversion, and a desk's treatment (`desk-light.js`) acts after it, so a dimmed desk
dims its edges with its faces.

**What a crease is.** An edge is a crease unless another triangle along it has a shading normal there within 40° of
this one's — *along it* meaning sharing it end to end, or, for an edge no triangle shares, lying along part of its
length. So a flat-shaded box's corners are lines and its faces' diagonals are not; a smooth-shaded sphere has none; a
leaf (one quad each way round) is lined round its border only. The kit's files were measured before the rule was
chosen: every file is indexed and flat-shaded where it is creased (no edge sharper than 30° keeps a shared normal);
several carry T-junctions along flat faces — every unshared edge of the tables, the desk and the coat rack lies along
another, as do many of the open bookcase's — and zero-area triangles, which draw nothing and are no one's neighbour, so neither draws a stray line;
the kit's round lamps were hexagonal (60° facets), lined.

**Why this, and what was rejected.**
- **In the faces' own draw, not an outline pass or inverted hulls.** Either draws the furniture a second time: § 6's
  furniture term would double (39 calls on the cap floor, measured before and after) and the 260 total would lose most
  of its margin. The marks cost a vertex attribute and, since a mark is per triangle, the kit's indexed files are
  de-indexed once as they load: memory, not calls or triangles.
- **Screen-space widths, not world-space.** A line in world units vanishes at the entry's distance and thickens close
  up; a width in CSS px (times the renderer's pixel ratio) stays the thin line the 2-D art draws at every pose.
- **A crease by shading normals, not by the faces' angle alone.** A chibi's six-sided bead is 60° between facets and
  smooth-shaded; an angle alone would line every facet of every round part.
- **The rim inside the line, not outside the silhouette.** The 2-D rim lies just outside the outline; a mesh cannot
  paint outside itself without a second pass, so the rim is the band just inside the line, where a bevel would catch
  the light.

**The population, the budget.** Every furniture mesh: `inspect().ink.meshes`, each marked and inked. No call is added
and no triangle: `floor3d.browser.mjs`'s `budget` row prints the furniture term at 39 calls and 14,830 triangles on
the cap floor before the edges and after them, and the floor's total calls unchanged.

**The checks, each seen red once.**
1. `ink-probe.mjs` (`TheThreeDFloorsFurnitureIsInkedTest`). `marks`: a box lines its twelve edges and not its
   diagonals, a smooth sphere lines nothing, a flat face split by a T-junction with a zero-area triangle along it lines
   its border and nothing inside, a leaf lines its border and not its diagonal. `continued`: on a strip of two flat
   quads each crease's line is carried into the triangle that meets it at one end, a box's marks hold its own creases
   alone, and a neighbour the line would cross or that runs back along it is left without it. `furniture`: over the shipped default,
   every stood mesh is marked and inked, every material compiles with the line and the rim (and, at a desk, the desk's
   treatment after both), at `LOOK.edge`'s figures in the house theme's colours, and carries the marks `edgeMarks()`
   gives its own positions as it stands. `shader`: an inked material treated as a
   desk's patches Three's own source in that order. `rules`: `LOOK.edge.ink` mixes a fill as `themes/paint.js`'s
   `brushes().line()` does. Plants: every edge a line; the T-junction search dropped; a zero-area triangle counted as a
   neighbour; a kit primitive unmarked; a kit material uninked; the rim painted after the pixel is shown; the line mixed
   a third of the way; a first-party piece's parts marked before they are merged; a couch torn by its lengthening; the
   continuation dropped, and each of its two guards dropped.
2. `tools/design/floor3d.browser.mjs`'s `ink` row, on the cap floor drawn at a pixel ratio of 2: every furniture mesh
   marked and inked, the widths at that ratio, the colours the floor theme's `RULES`. Plants: the widths at a pixel
   ratio of 1; a kit material uninked.

**Seen by eye** (the `look` row's pictures, by day and at night, from the entry and close to a desk, and the `ink` row's
at 2×): the kit's pieces outlined at their corners, the rounded first-party pieces at their silhouettes, the rim a soft
light band inside each line. **Unverified:** a real GPU, and the operator's reading of the sandbox — the rim's width and
strength are chosen by eye.

### 14.10 A walking body's shade (card#13526, 2026-12-07)

**The shape.** A walker gets the same soft shade a still body of its height has, and it moves with the body. The rect
lists it like any other (`shadeRects(world, footprints, still, walking, phase)`), but its rect names the body it follows
(`follow`, the body's key) instead of a place. The list, and so the decal's mesh, therefore stays the same while the
walker walks; it changes only on a paint, as before. On every frame it draws, `floor-paint.js`'s `draw()` places the
bodies and then calls `ground-shade.js`'s `follow(bodies.foot)`, which sets each walker's instance under the foot of its
body as just placed. While the body is not drawn, its instance is scaled to nothing: while the body is out of sight in
the cab, inside the restroom, or not yet built. When the walk ends, the next paint seats the body and its shade is a
still body's again; between the walk's end and that paint the body stands where it stopped, and its shade stays under
it.

**Why this, and what was rejected.**
- **Matrices of the existing decal, not a mesh of its own.** A walker's shade is one more instance of the one decal, so
  § 6's fixed term and the 260 total are unchanged, and no geometry is rebuilt while it walks.
- **The body's drawn position, not a second reading of the route.** `foot()` reads the position the bodies' clock just
  set on the body, so the shade cannot drift from it, and a body that is hidden or not yet built has no shade.
- **Only the walkers' instances are uploaded, and only when one moved.** The walkers' rects follow the still bodies'
  as one run, so `follow()` uploads that run alone (`addUpdateRange`), 16 floats a walker. A frame in which no walker
  moved, such as a camera turn with the walker standing at the door, uploads nothing. It compares each matrix as the
  single-precision buffer stores it.

**Per-frame cost.** For each walker: one matrix built and compared with the 16 floats it replaces. When one moved, one
upload of `16 × walkers` floats. No draw call, mesh, geometry or pass is added. The frame loop draws while a walker walks
anyway (§ 3.5), so the shade asks for no frame of its own.

**Reduced motion.** Nothing changes. Under reduced motion the scene gives a walk no legs (`walks.js`'s `noWalk()`, and
no snack or restroom trip), so the world has no walkers and the list has no walker rect.

**The checks, each seen red once.**
1. `look-probe.mjs`'s `walker` leg (`TheThreeDFloorsLightNeverClipsTest`). `shadeRects()` lays one rect a walker, a
   still body's for its height, naming its key and placed nowhere, in one run straight after the still bodies'. The
   decal, built under node over a drawn scene's rects, lies each walker's shade where `follow()` is told its body
   stands, follows it when it moves, hides it while it is not drawn, and leaves every other instance where it lay. It
   uploads the walkers' run alone, only on a follow that moved one. Plants: no walker rect laid; the shade left where it
   was laid; the shade drawn while its body is not; every instance uploaded.
2. `tools/design/floor3d.browser.mjs`'s `motion` row. As the walker walks out by the elevator, each read of the page
   holds its shade under its body while it is drawn and hidden while it is not. A body and its shade apart on two reads
   in a row is a defect, since one read can land between a body placed and the frame that follows its shade. Plant: the
   follow never called.

**Not defended.** A rider's shade in the cab is drawn there, and the floor's discard drops whatever of it lies off the
planes' union box, as it does for every shade but the drop. A walker's shade is round, so it does not turn with the
body.

### 14.11 What glows after dark — the lamps, the tank and the desks' tops (card#13525, 2026-12-07)

**The shape.** After dark the lamps' shades and the aquarium's water are lit from within, and each desk's top carries two
glows: one in front of a lit screen, from the monitor's front to the top's edge at the sitter, and one pool round the
desk lamp. How brightly is the sky's: `look.js`'s `glowLevel(phase)` is the phase's `SKY_PAINT.city_lit` (the share of the
city's windows lit) over the darkest phase's, so nothing glows by day, the glows come up at dawn, are brighter at dusk
and full at night (`glow-probe.mjs` prints each phase's level). The floor lamp's pool (§ 14.3 (d)) now follows the same level. The figures are
`FLOOR.md` § 12's *Floor 3-D night glow* row (`LOOK.glow`).

**How.** The lit materials are named in `LOOK.glow.lit` as `kind/material`: the built lamps' shades, `floor-lamp/lamp` and
`deskProps/lamp`, by their materials' names in the kind map, and `aquarium/glass` for the aquarium's see-through parts, which
`furniture.js` draws in a material of the aquarium's own (the other pieces' glass keeps the shared one). Each is given an
emissive of its colour times its strength times the level; `floor-paint.js` sets the level on every paint, after the
light is tinted. The desks' glows are rects of the ground shade's one decal (`shade-rects.js`'s `deskGlows()`), blended
as the floor lamp's pool is, so each rect now carries its own colour (an instanced `tint`) in place of the decal's three
colour uniforms.

**A degraded desk.** A desk's glow is drawn under its desk's treatment (§ 7.3, the figures `desk/desk-poses.js`'s
`LIGHTING` holds and `desk-light.js` draws), as every other pixel of the desk is, because the 2-D floor's rule is to apply
the treatment to the whole desk group, its lit monitor included. A glow keeps the lighting's `fade` as its strength and its
`saturation` as its colour (`look.js`'s `treated()`): a stale or offline desk's screen glows dimmer, by its lighting's
fade, and a catching-up desk's in a greyer tint. A screen that is off (`idle`, `disabled`) throws no glow. A desk lamp's shade dims
the same way without a rule of its own, since the treatment acts after the emissive is summed. The desk lamp lights at
every desk: a lamp's glow is decorative and claims nothing (`FLOOR.md` § 6.3).

**Why these, and what was rejected.**
- **No light objects.** A point light per lamp or screen would cost a shader variant for every lit material and, for a
  shadowless toon ramp, still only lighten the faces it reaches; the decal and the emissive cost no call.
- **A glow is bounded by its desk's top.** The decal is a flat quad at the top's height, so a fade past the top's edge
  would hang in the air above the floor. Each glow is sized from the desk's slab and the monitor's or lamp's footprint
  so its fade ends inside the top.
- **A step at each phase, not a tween.** The phases are a cut, as the light is (§ 14.3 (b)); the level steps through dawn
  and dusk instead, so the evening comes up in three steps and reduced motion has nothing to turn off.
- **The room is not darkened at night.** The light's rule keeps an up-facing face between 0.75 and 1 of its colour in
  every phase (*Floor 3-D light*), so the glows read as warm and cool accents, not as the only light in a dark room.

**The population, the budget.** `inspect().look.glow` lists each glowing material and the level; `inspect().look.shade`
counts the desks' glows (`screen`, `lamp`) beside the other rects. No call is added: the lit materials are the
furniture's own (the aquarium's glass was already a mesh of its own), and the desks' glows are instances of the decal.

**The checks, each seen red once.**
1. `glow-probe.mjs` (`TheThreeDFloorGlowsAfterDarkTest`). `level`: none by day, ordered as the windows lit, 1 at the
   darkest, and the floor lamp's pool at its strength times the level. `desks`: over the shipped default with its
   furniture stood, every desk under each `LIGHTING` value with its screen lit and off — a glow per lit screen and none
   for one that is off, a pool per desk lamp, each inside its desk's top and a screen's between the monitor and the
   sitter's edge, its strength times the fade and its colour's spread times the saturation, nothing by day. `lit`: each
   key names a material the kind map paints or a first-party kind's glass, and the stood furniture lights each at its
   colour, strength and level and no other material. Plants: every dark phase at full; the pool not graded; an off screen
   glowing; a degraded desk at full strength; a catching-up desk in its full colour; a screen's glow past the top's edge;
   the desks glowing by day; the tank's water in the shared material; the level never given; a key naming no material.
2. `tools/design/floor3d.browser.mjs`'s `look` row, at night and by day: the furniture glows at the phase's level, every
   lit material glows at night and none by day, and the desks' glows are drawn at night and not by day. Plant: the
   furniture never given the phase's level.

**Seen by eye** (the `look` row's pictures at night: from the entry, close to a desk and turned to the sitters' side):
the lamps' shades read peach and lit where by day they are the theme's red, the tank's water a faint teal; on a desk's
top a soft pale band of light between the screen and the sitter, and a faint warm pool round the lamp's foot. **Unverified:** a real GPU, and the operator's reading of the sandbox — every
strength and colour is chosen by eye and may move on it.

## 15. Placement review — where each floor's objects stand, 2-D and 3-D (2026-11-20)

**The request (the operator, 2026-11-20, card#13033):** *"Also have Fable look at the placement of objects on each floor. Currently some objects are placed in ways that don't make sense. for example, the couch faces towards the viewer , and the sola PM office has a water coolor at the entrance instead of against a wall"*.

**The result in one paragraph.** Both of the operator's examples are CODE rules, and neither is map data. The water cooler is placed sensibly in the map — it is in the back-wall row of the PM office — and the 3-D floor stands it, and every other tall piece on every floor, a tile-height in front of the wall it is drawn against (§ 15.2). One rule in the wall reader fixes that for every floor, and no map is edited. The couch faces the viewer because the operator's own decision 86 (`FLOOR.md` § 13 row 86, *"Couch A"*) drew it under and behind a row of interns who face the viewer; turning it is a change to that ratified layout and is put to the operator in § 15.5 — nothing about the couch is handed to the coder here.

### 15.1 What was read, and how to re-read it

- **The maps.** `GET /api/building/rooms/{install_id}/map` for each room `GET /api/building` lists under `layout.floors[].rooms[]`, as the logged-in UAT account, read-only. `source` says which are authored: `aimla` (`map_version` 1) and `solo-agents` (The Burrow, `map_version` 3). `sola`, `nook` and `treehouse` answer `source: "default"` — the shipped `resources/floor/default.tmj`, and the document the sandbox served for all three is equal to the one in this tree (compared as parsed JSON). So a change for the sola floor's furniture is a change to a repository file, and it lands on all three floors; the console's save path (`Admin\FloorController::update()`, a `map` string validated by `TiledMap`, stored as a `Revisions::ROOM_MAP` revision) is only for the two authored rooms.
- **The population:** every cell of a map's tile layers whose tile's `kind` is a standing kind (`mapTiles()`; the kinds are `resources/floor/tiles/floor-plane.tsx`'s less `PLANE_KINDS`), and every desk's couches (`floor-world.js`'s `couchesOf()`). Re-derive it per map from `mapTiles()` — the lists below are that walk's output on the date above, not a figure to trust later.
- **The pictures** (the session's scratch directory, not in the repository): `aimla-2d.png`, `aimla-3d-close.png`, `sola-2d.png`, `sola-3d-close.png`, `the-burrow-2d.png`, `the-burrow-3d.png`, `the-nook-2d.png`, `the-nook-3d.png`, `the-treehouse-2d.png`, `the-treehouse-3d.png`. The 3-D pictures are the opening view and one zoomed view; **no picture was taken from inside a room or from behind a piece**, so every 3-D statement below about a face or a gap is derived from the placement arithmetic (§ 15.2) and confirmed only as far as those two views show.

### 15.2 The cause — a tile's rect is a PICTURE, and the 3-D floor stands the piece on the picture's bottom edge

A standing tile's cell rect is `w` across and its picture's HEIGHT down (`mapTiles()`: `y = (row + 1) × tileheight − h`), and that whole rect is the piece's obstacle (`obstaclesOf()`). An author who wants a piece against the back wall puts the picture's TOP at the wall — `aimla`'s bookcase, plant, aquarium and snack table all have `y = 0` — so the foot line is a picture-height in front of the wall. The 3-D floor stands every piece **centred in depth on its foot line** (`floor-world.js`'s `pieceOf()`: `at({ x: s.x + s.w / 2, y: s.y + s.h })`; `furniture.js`'s `fitted()` centres the model's box on `at`), its front toward `+z`, whatever it stands beside. Three defects follow, on every floor:

1. **A piece drawn against the back wall stands in the room.** The default map's water cooler: rect `x 1224, y 16, 40 × 120`, foot line `y = 136` — 1.36 units in front of the band in an office 3.12 units deep (the partition is row 39). The armchair (foot 96), floor lamp (136) and globe (136) beside it make a row across the office just inside its doorway (the gap in row 39 is columns 133–144). This is the operator's water cooler.
2. **A piece beside a side wall stands with its SIDE to that wall and its front to the viewer**, and one against the wall in front of it faces that wall.
3. **Half of every piece's depth is in front of its foot line** — outside its obstacle rect, so in a walker's lane; a piece on the map's last row overhangs the floor's front edge (`aimla`'s tall bookcase, foot 696, in `aimla-3d-close.png`; the default's front-left armchair, in `sola-3d-close.png`).

The 2-D floor is not wrong by its own convention: its pictures are face-on symbols (`FLOOR.md` § 10.6 item 6 draws every tile unrotated), and a tall picture whose top meets the band reads as standing against it. **Nothing in the 2-D floor changes.**

### 15.3 The fix — rule W: a piece stands against the wall its tile touches, its back to it

One reading of the map, made once where the walls are already read (`floor/floor-walls.js`, beside `restroomDoorGeometry()`, which makes this same kind of reading for a door), carried by the scene, lifted by the world, and fitted by the furniture. It applies to every standing kind **except** `restroom-door` (its own geometry stands it) and the two `SNACK_TABLES` kinds (`scene.js` stands a visitor at the tile's front corners, `snackSpotOffset()`, so a table that moved off its foot line would leave its visitors standing short of it) — those keep today's placement exactly — and `pet-bed`, a round piece that turns to a desk and stands half its width behind its foot line (`FLOOR.md` § 6.8 item 3).

**(a) `floor/floor-walls.js` — new export `standingAgainst(cell, g, bodies, T)`** → `{ against, face }`, scene px, from the PLACED cell as `restroomDoorGeometry()` reads it (`at = cellOf(cell, g, T)`, `top = at.y + T − cell.h`, `foot = at.y + T`, `f` the grid's footprint). `wallAt(x, y)` is true where `bodies` — the floor's `wallBodies()` as `x:y` keys, built once per scene by `wallKeys()` — holds that cell, **or** `y === f.y` — the footprint's top row, which the band stands in for and `wallBodies()` therefore leaves out. The first branch that holds wins:

| `against` | holds when | `face` |
|---|---|---|
| `back` | for the nearest row `y_w`, searched from the row above the foot cell (`foot − 2T`) upward to `max(top − T − CENTRING.reach, f.y)`, `wallAt(x, y_w)` for every cell column `x` of the tile's width (as built — see below) | `f.y` where `y_w === f.y` (the band's face is the floor's back edge), else `y_w + T` |
| `left` | for the nearer of the two columns `x_w ∈ { at.x − T, at.x − 2T }` that qualifies, `wallAt(x_w, y)` for every cell row `y` of the foot strip `[foot − min(cell.w, cell.h), foot)` | `x_w + T` — the wall's own face |
| `right` | the same for `x_w ∈ { at.x + cell.w, at.x + cell.w + T }` | `x_w` |
| `front` | `wallAt(x, foot)` for every cell column `x` of the tile's width | `foot` |
| `null` | none | `null` |

`CENTRING.reach` (`route.js`, 48 px) is reused as the reach: a strip shallower than the distance a walk keeps from a walkway's edge is not a walkway, so a piece that close to the wall above it is against it. The default map's largest such gap is the globe's (`y = 48`). A side wall is read up to one cell off the tile because the shipped default stands its left-wall pieces at `x = 16`, a cell clear of the wall in column 0 (its bookcase and armchair), where `aimla`'s stand at `x = 8`; so the piece's back goes to the wall's face, not the tile's edge, and its body may reach one cell outside its obstacle rect on that side — against a wall, where no walk passes. `back` is tried before the sides so a piece in a back corner keeps facing the room's front, as its picture shows it. `restroomDoorGeometry()`'s own read stays as it is: a doorway needs wall over the tile's whole HEIGHT, a piece over its plan depth — two properties, not one to merge.

**(b) `floor/scene.js`** — where a scenery entry is pushed (the `scenery.push(...)` in the standing-kind loop), add `against` and `face` from `standingAgainst()` for the kinds rule W covers. Nothing else in the scene reads them; obstacles, the lattice and every 2-D document are untouched.

**(c) `floor/floor-world.js` — `pieceOf(s)`**, for a piece that is not a side door, with `cx = s.x + s.w / 2`, `foot = s.y + s.h`:

| `against` | `at` | `turn` | `anchor` |
|---|---|---|---|
| `null` (and the excluded kinds) — rule W off | `at({ x: cx, y: foot })` | — | covered kinds: `'front'`; excluded kinds: none (today's centre) |
| `back` | `at({ x: cx, y: face })` | — | `'back'` |
| `front` | `at({ x: cx, y: face })` | `Math.PI` | `'back'` |
| `left` | `at({ x: face, y: foot − s.w / 2 })` | `Math.PI / 2` | `'back'` |
| `right` | `at({ x: face, y: foot − s.w / 2 })` | `−Math.PI / 2` | `'back'` |

`anchor` names the model face that lies on `at`: `'back'` its back (`−z` in the model's frame), `'front'` its front, absent its centre. So a free-standing piece stands BEHIND its foot line (defect 3), and a walled one with its back on the wall, facing the room (the signs match a side door's: `right` is `−π/2`).

**(d) `floor3d/furniture-placements.js` — `placementsOf()`** passes `turn` and `anchor` through for every piece. Today `turn` travels only together with the side door's `facing`, `wall` and `flag`; split them, so a turned bookcase carries no door fields and `inputsOf()` is unchanged. A dressed kind is excluded from rule W, so its two placements are untouched.

**(e) `floor3d/furniture.js`** — `fitted()` takes `anchor`: its centring translation in `z` is `−box.min.z` for `'back'`, `−box.max.z` for `'front'`, and the box's middle as today otherwise. `firstParty()` composes `translation(at) × rotationY(turn)` over a part list's merged geometry; it must honour `anchor` the same way, from that geometry's bounding box. *Unverified: whether a first-party part list is authored centred on its foot — the coder reads `piece3d()`'s frame before choosing where the shift goes.*

**(f) Docs in the same change:** § 3.4's and `furniture.js`'s header sentence *"its foot on the floor and its front toward `+z`"*, `furniture-placements.js`'s placement shape (`anchor`), `floor-world.js`'s header (a new ⛔ paragraph for rule W), and `FLOOR.md` § 10.6 item 6 (one sentence: the 3-D floor turns and stands a piece by the wall its tile touches; the 2-D floor still draws every tile unrotated).

**Why the walks stay clear.** Rule W reads no obstacle and writes none: the lattice is built from the same rects as today. It moves the 3-D body only (i) back, into the strip between a tile and the wall above it, which is at most `CENTRING.reach` deep and closed at the wall, and (ii) for a free or side-walled piece, to the span `[foot − depth, foot]`, inside the tile's own obstacle rect where the model's depth at the tile's width is no more than `min(w, h)`. That last condition is a property of each kit file and is **not verified here** — the probe leg below is what holds it.

**The check (`floor-world-probe.mjs`, a new `standing` leg, each seen to fail first):** for every piece rule W covers, over the shipped default and a fixture carrying one piece of each `against` value — (1) its 3-D plan box (the model's box through `fitted()`'s matrix) lies inside its obstacle rect extended to `face` on the walled side; plant: restore the centred anchor, and the default's front-row armchair reds. (2) A `back` piece's back face is at `face`; plant: drop the band row from `wallAt()`, and `aimla`'s top row reads `null`. (3) A piece with open floor on every side reads `null` and keeps `turn` undefined; plant: widen the reach to the room's depth.

**As built (2026-11-20), two departures, each forced by the `standing` leg's first check over the shipped default.** The kit's plant and armchair do not fit their tiles once turned to a side wall: the large plant (`8, 384, 80 × 128`) is 91 px deep at its 80-px width, 11 px past its rect into the room, and the armchair (`16, 632, 72 × 64`) is 72 px long along a 64-px foot strip, 8 px into the bookcase standing on the wall above it. So (i) a side piece stands centred on its foot strip, `foot − min(w, h) / 2` (the table's `foot − s.w / 2` where `w ≤ h`), and (ii) every covered piece carries a `plan` — its obstacle rect reaching to its wall's face, across and deep in its own frame — and `fitted()` and `placedParts()` shrink a body that would not fit it, in plan only, never in height (by `inside()`'s `min(1, plan.w / w, plan.d / d)`; `floor-world-probe.mjs` prints each shrunk piece's factor as `printed.shrunk` — on the shipped default the plant and the armchair, and no other). The obstacle and the walks stay as designed.

**As built at review (2026-11-20), the `back` search reads from the foot up.** Searched from the picture's top, as first written, it missed two cases: a picture taller than its room reaches above it has its top above the band's row, so the band was never reached and the piece read free (a 120-px water cooler with its foot on row 8); and a picture crossing a partition read the wall beyond it, so the body stood on the far side of the partition (a 112-px bookcase with its foot at `y = 168` and a partition at `y = 120` read the band). So the search takes the NEAREST wall row from the row above the foot cell up to `max(top − T − CENTRING.reach, f.y)` (rows above the footprint's top row are no wall). It starts one row above the foot cell, not at it: a face on the foot cell's row would be the foot line itself, leaving the body no depth to stand in, so a piece painted with its foot on a wall run reads free rather than vanishing. The `standing` leg's fixture holds all three cases. The ground shade (§ 14.3 (d)) is laid from the matrix that stands each body (`furniture.js`'s `footprintOf()` over `fitted()` or `placedParts()`), so it follows the anchor, turn and plan, and a lamp's pool is centred on its lamp's body; `look-probe.mjs`'s `furniture` leg holds both.

**Rejected — move the pieces in the maps so each foot line is at the wall.** A water cooler whose foot is 40 px from the wall has a rect starting 80 px ABOVE the room (`y = foot − h`), over the band. Whether a save admits it, how the 2-D floor layers it against the band, and what the obstacle rule and `tools/design/verify-floor.py`'s G-scenery leg make of a rect outside the grid were not established; it would also have to be repeated by hand in every authored map, and by every author afterwards. **Rejected — make a piece's obstacle its plan footprint instead of its picture** (the upstream change that would make the foot line mean one thing in both views): it is right in principle and moves every route on every floor, the 2-D layering of every piece near the band, `obstaclesOf()` and its Python copy. It is the change to propose if rule W's strip-behind-the-tile ever draws a walker through a body; nothing found here does.

### 15.4 Per floor — what does not make sense, and what rule W does to it

Rects are map px, `x, y, w × h`, foot = `y + h`. "W: back" means § 15.3's branch.

**sola, The Nook, The Treehouse** (one document: `resources/floor/default.tmj`). Pictures: `sola-2d.png`, `sola-3d-close.png`.

| piece (tile id) | rect | what is wrong | fix |
|---|---|---|---|
| water cooler (16) | 1224, 16, 40 × 120 | 3-D: 1.36 units off the PM office's back wall, in the row a visitor meets inside the doorway — the operator's example | W: back |
| floor lamp (8) | 1144, 8, 40 × 128 | the same row, behind the doorway's own columns (133–144) | W: back |
| globe (24) | 1184, 48, 40 × 88 | the same row | W: back |
| armchair (9) | 1064, 32, 72 × 64 | 0.96 off the back wall, beside the partition | W: back — it faces the office |
| pet's bed (25) | 1072, 104, 56 × 64 | none — round, in front of the guest's armchair | none: rule W leaves it, and it turns to the desk its pet faces |
| aquarium (22) | 8, 200, 80 × 104 | none — moved by card#13756 from 536, 24 (1.28 off the back wall, between two desks, in front of the first window) to the left strip, its side to the left wall | W: left — the tank runs along the wall |
| bookcase (5) | 1704, 16, 72 × 144 | 1.6 off the back wall in the office's back-right corner | W: back |
| bookcase (4) | 16, 520, 72 × 112 | its side to the left wall, its shelves to the viewer | W: left — shelves face the room |
| armchair (9) | 16, 632, 72 × 64 | on the last row: faces out of the room and overhangs the front edge | W: left — faces along the front of the room, inside the floor |
| plant (12), plant (7) | 8, 384, 80 × 128; 1744, 192, 28 × 72 | none (round; beside a wall) | W turns them; no visible change |
| floor lamp (8) | 1576, 536, 40 × 128 | none — it stands at the end of the inventory desk's couch, clear of the restroom doorway (rows 74–81 of column 222) | W: none; it steps behind its foot line |
| snack tables (13, 14), restroom door (15) | — | none found | untouched |

**aimla** (authored, revision 1). Pictures: `aimla-2d.png`, `aimla-3d-close.png`.

| piece (tile id) | rect | what is wrong | fix |
|---|---|---|---|
| bookcase (5), plant (12), aquarium (22) | 208, 0, 72 × 144; 288, 0, 80 × 128; 376, 0, 80 × 104 | 1.04–1.44 off the back wall, a row standing in the lounge | W: back |
| bookcase (5) | 8, 552, 72 × 144 | PM office, last row: side to the left wall, overhangs the front edge | W: left |
| bookcase (4) | 8, 416, 72 × 112 | PM office: side to the left wall | W: back — corrected at review: a wall row lies within the reach above its picture, and `back` is read before the sides, so it faces the office's front with its back to that wall rather than to the left wall |
| water cooler (16) | 1736, 200, 40 × 120 | side to the right wall | W: right |
| coat rack (20), plant (6) | 8, 232, 40 × 136; 1712, 376, 56 × 104 | none (round; beside a wall) | W turns them; no visible change |
| armchair (9) ×2, bean bag (23), floor lamp (8) | 216, 192; 304, 216; 376, 192; 464, 136 | **accepted, not changed:** the lounge's seats stand in a row facing the PM office's partition 1.2 units in front of them, rather than each other. They are free-standing, so no wall says which way they face, and a rule that guessed a "social centre" would be a second placement decision beside the map's. If the operator wants a facing here it is a map property (§ 15.5, question 2) | W: none; each steps behind its foot line |
| snack tables, restroom door | — | none found | untouched |

**The Burrow** (`solo-agents`, authored, revision 3). Pictures: `the-burrow-2d.png`, `the-burrow-3d.png` (the opening view only — the least-examined floor).

| piece (tile id) | rect | what is wrong | fix |
|---|---|---|---|
| bookcase (5) | 640, 256, 72 × 144 | foot on the partition in front of it (row 50): its shelves face that wall | W: right (column 89) — shelves face the room |
| armchair (9) | 640, 408, 72 × 64 | none of substance (0.28 off the partition behind it) | W: back |
| bookcase (4), plant (6) | 1232, 408, 72 × 112; 1840, 408, 56 × 104 | 1.04–1.12 off the partition behind them | W: back |
| plant (12), floor lamp (8) | 1224, 272, 80 × 128; 1856, 272, 40 × 128 | none (round; in a front corner) | W: right; no visible change |

No piece on any floor stands in a doorway or overlaps another in plan, by the rects above against each map's wall gaps (default: row 39, columns 133–144; `aimla`: row 47, columns 64–75; The Burrow: the gaps in rows 12 and 88). **No map is edited by this review, so there is no document to save through the console.**

### 15.5 For the operator — the couch, and one optional question

**1. The couch.** It is a code rule: `placementsOf()` stands every couch with no turn (`add('sideTable', { at, w, h, d })`), the kit's front is `+z`, and `couchesOf()` lays one couch along each ROW of the side table's seats — the layout `FLOOR.md` § 13 row 86 records as the operator's choice of 2026-10-27 (*"Couch A"*: a sofa under and behind each row of interns, who face the viewer as the desk's sitter does by the ruling of 2026-10-06). A couch in a row along `x` can only face the viewer or the band. Options:
- **A — keep it, as a bench beside the desk facing the room.** Example: the back row's couches face the aisle between the rows; the front row's face the open front of the room, which is what reads as "towards the viewer". No cost.
- **B — turn each couch a quarter-turn so it runs back from the desk's end and faces its sitter.** Example: at `sola-pm` the couch stands along the desk's right end, its interns in a line from front to back, looking across at the bear. Cost: the 2-D desk box is re-laid (`desk-layout.js`'s `stoolSlots()`, `couchFootprint()`, the side table's art in side view, the interns' sprites in profile or three-quarter, the interns' walk to their seats), and row 86 is amended — a slice of its own.
- **C — the 3-D floor alone turns the couch and its interns to face the band.** Example: from the opening view you see sofa backs and the backs of heads. Rejected here: the two floors would disagree about which way the same intern faces.

*Recommendation: B, as its own slice after rule W ships* — it is the only option in which the seating faces something, and it is a layout decision the operator made once already, so it is not the coder's to take from this review. **Answered 2026-11-20 — B (card#13529); § 15.7 is its design, and what it found B to cost.**

**2. Optional — a facing for free-standing seats.** `aimla`'s lounge chairs (and any armchair an author stands away from a wall) face `+z`. If that is wanted otherwise, the place for it is a `facing` property on the TILE (four armchair tiles in `floor-plane.tsx`, as the bookcase already comes in two), read where rule W reads the wall — not a guess from the room's shape. *Recommendation: not now; decide it with question 1.*

### 15.6 What could falsify this, and what is not defended

- **A kit model deeper than its tile is wide or tall** would stand out of its obstacle rect once turned or stood behind its foot — the `standing` leg's first check is the catch. Not measured here.
- **Anything that reads a piece's `at` as its centre** — a label, or a floor lamp's light on the lighting branch that is open beside this one — moves by up to half the piece's depth. Named for that branch's owner; not examined here.
- **A piece an author stands within the reach of a wall on purpose but means free-standing** reads `back`. Not defended: no shipped map has one, and the reach is one named constant.
- **Not validated:** rule W is designed from the code and the maps, not built; no 3-D picture shows a turned piece. The first build's screenshots from inside the PM office are the real check.

### 15.7 The couch turn — option B, measured; the shape it can take, and the answers it waits on (card#13529, 2026-12-08)

**Status: a design with operator questions open (§ 15.7.6). Slice 1 (§ 15.7.5), which holds under every answer, is built (`FLOOR.md` Appendix B row 80); nothing else here is handed to a coder, and `FLOOR.md` § 13 row 86 is not amended, until each is answered** — the amendment's text turns on them (its draft is § 15.7.7). What follows is what was measured, the shape recommended, what holds under every answer, the checks and the slices.

**The ruling (the operator, 2026-11-20, recorded on card#13529; `kbcard show --task 13529`):** option B of § 15.5 — each couch turned a quarter-turn so it runs back from the desk's end and faces its sitter, on both floors.

#### 15.7.1 What was measured

Every figure below is re-printed by the snippet at the end of this subsection, from the layout's own exports; none is to be trusted from this page.

1. **One world.** An intern's 3-D position IS its 2-D stool rect's bottom centre (`floor-world.js`'s `floorWorld()`: `at({ x: e.x + e.w / 2, y: e.y + e.h })`), a couch's plan box is `desk-layout.js`'s `couchFootprint()`, and the router walks scene px (`route.js`). So "turn the couch in 3-D" is not available on its own: where the interns sit is one decision, made in `stoolSlots()`, and both floors and every walk read it.
2. **A line of interns front to back costs picture HEIGHT, and the facts column is in the way.** The 2-D floor draws depth down the screen and a standing picture up from its foot (`FLOOR.md` § 10.4's projection item 2). An intern's picture is `STOOL_H` tall; the facts plate stands directly above the interns' rows (`deskRects()`: the plate ends 2 px above `stool-rows`), with `label.y − FACTS_PLATE_PAD_Y` px free above it. A couch of `n` seats running back from an end at `y = end` puts its back intern's picture top at `end − COUCH_FOOTPRINT.arm − STOOL_W / 2 − (n − 1) × pitch − STOOL_H`.
   - **A four-seat couch does not fit the furniture box.** With its front end on the box's bottom edge and the facts raised to the box's top, the back intern's picture still starts above the plate's bottom edge: the box would have to grow in height (the snippet prints the least height at the ink pitch, `STOOL_PITCH`, and at a pitch of `STOOL_H`). The shipped default's `desks` objects are exactly the box's width and 11 px taller than it (`resources/floor/default.tmj`; the box stands on a slot's bottom-left, `scene.js`'s box anchor), so either growth re-authors every map: the default in this repository, and each authored room by hand through the console, drawn under F21's notice until it is (`App\Floor\DeskSlots`).
   - **At the ink pitch a line front to back hides state.** `STOOL_PITCH` is the least pitch at which two interns' ink clears SIDE BY SIDE. Front to back, the front intern's picture covers the bottom `STOOL_H − STOOL_PITCH` px of the one behind — the band its laptop is drawn in (`creatures.js`'s `LAPTOP_TOP … LAPTOP_BOTTOM` of the frame's 192 units, at `STOOL_W / 108` px a unit), and the laptop is how the floor says an intern is working (`FLOOR.md` § 8). So along a couch that runs in depth the seats are `STOOL_H + STOOL_ROW_GAP` apart — the rule the two rows already keep between them — never `STOOL_PITCH`.
3. **The 2-D character art is straight-on, by a ratified rule, and there is no other.** `resources/characters/index.js` exports the standing frame, the walk (*"stand, step-left, step-right, front-facing"*), the intern's chibi frame and its laptop frames (`internFrames()`: the still and `INTERN_LOOP` sway frames), and the sleeper; `creatures.js` holds one `build()` per species (`SPECIES_KEYS`), each drawing a front view with its paint placed by hand (a mask, an inner ear, a whisker). `FLOOR.md` § 10.4 item 2 rules it: *"A character is flat — straight-on, no top — so its face stays legible"*, and item 2 of the frame contract: *"No back view is drawn"*. A walker crossing the 2-D floor sideways is drawn front-facing today, while the 3-D floor turns the same walker to its heading (`body-paint.js`: `rotation.y = Math.atan2(…)`). **No profile or three-quarter frame exists for any species, and none can be derived from the front view by a transform**: a lathe's outline would survive a turn (`shape.profiles`), but a body's hand-placed paint, its paired features and the laptop (ruled by the operator as a front view: the lid's back and its two stickers, card#12448, card#12502) would not.
4. **The 2-D couch art is a front view only.** Each theme's `sideTable()` (`resources/floor/themes/studio/theme.js`, `…/cottage/theme.js`) draws a couch or bench along a row, its back behind the interns. No side view exists. The 3-D couch is one model (`resources/floor/models/house/models.js`'s `sideTable`, built in code since card#15491; the kit's sofa before), lengthened between its arms (`furniture.js`'s `lengthened()`); a placement's `turn` is expected to rotate it as it does the desk's (unverified — § 15.7.4).

```
node --input-type=module -e "
const L = await import('./server/public/js/floor/desk-layout.js');
const { FURNITURE_BOX: B } = await import('./resources/floor/furniture-box.js');
const C = await import('./resources/characters/index.js');
const R = L.deskRects(B, { w: C.SCENE_W, h: C.SCENE_H }), K = L.COUCH_FOOTPRINT;
const plate = R['quiet-age'].y + L.LINE + 6 - (R.label.y - 6);
const top = (end, n, pitch) => end - K.arm - L.STOOL_W / 2 - (n - 1) * pitch - L.STOOL_H;
console.log('species', C.SPECIES_KEYS.length, 'box', B, 'facts plate height', plate, 'free above it', R.label.y - 6);
for (const pitch of [L.STOOL_PITCH, L.STOOL_H + L.STOOL_ROW_GAP]) console.log('four seats at pitch', pitch, '- least box height', plate + 2 - top(0, 4, pitch));
console.log('laptop band px above the foot', (192 - C.LAPTOP_BOTTOM) * L.STOOL_W / 108, (192 - C.LAPTOP_TOP) * L.STOOL_W / 108, 'covered', L.STOOL_H - L.STOOL_PITCH);
const foot = R['desk-sprite'].y + R['desk-sprite'].h, step = L.STOOL_H + L.STOOL_ROW_GAP, x0 = 224;
const n = L.STOOL_CAP / L.STOOL_ROWS;
console.log('recommended: couches', n, 'front edges', Array.from({ length: n }, (_, k) => x0 + k * step), 'plan y', foot - step - L.STOOL_W / 2 - K.arm, foot + L.STOOL_W / 2 + K.arm, 'last back edge', x0 + (n - 1) * step + K.depth, 'last frame to', x0 + (n - 1) * step + K.front + L.STOOL_FRAME / 2);
"
```

#### 15.7.2 The shape recommended, and what was rejected

**Recommended — a two-seat couch per pair of interns, each running back beside the desk's right end and facing it; the interns' two foot lines stay where they are.** Today's seating is `STOOL_ROWS` rows of `STOOL_CAP / STOOL_ROWS`, one couch a row. Turned, it is `STOOL_CAP / STOOL_ROWS` couches of `STOOL_ROWS` seats: the same two foot lines (the desk's and the one `STOOL_H + STOOL_ROW_GAP` behind it), so every picture stays under the facts plate exactly as now and **the furniture box, the facts column and every map are untouched**. In box px (the snippet prints them):

- **Facing:** every couch faces `−x`, toward the desk's right end — one declaration, `SEAT_FACING = { x: −1, y: 0 }` in `desk-layout.js`, the unit step from a seat to the floor in front of it. Each couch's FRONT edge is its left edge; an intern's foot is `COUCH_FOOTPRINT.front` behind it, as now.
- **Across:** the first couch's front edge at `x = 224` — 26 px clear of the slab's right edge (`deskSlab()`), a walkable aisle — and each next couch `COUCH_STEP = STOOL_H + STOOL_ROW_GAP` further right: the couch's depth plus the aisle the back row has today (`STOOL_H + STOOL_ROW_GAP − COUCH_FOOTPRINT.depth`), which the interns of the couch behind walk. `COUCH_STEP` is more than `STOOL_PITCH`, so no two interns' frames meet across, and none meet in depth: the paint order stops carrying any overlap.
- **In depth:** a couch's footprint runs from `COUCH_FOOTPRINT.arm` in front of its front intern's frame to the same behind its back intern's — `couchFootprint()` transposed. It starts in front of the desk's front edge and ends behind its back edge, level with the sitter's chair.
- **The slots** (`stoolSlots()`), couch-major: slot `2c` is couch `c`'s front seat and `2c + 1` the seat behind it, couch 0 nearest the desk — so the first interns to arrive fill the couch at the desk's end. Each slot gains `couch` and keeps `row` (its foot line). A seated intern's kept slot (card#12450) names a different place after the change than before it; a snapshot never animates (§ 6.5), so the floor re-seats once, at the deploy.
- **Seats drawn:** `max(SIDE_TABLE_SEATS, interns)` as now, a couch as long as its places (decision 86's rule): an empty desk shows `SIDE_TABLE_SEATS / STOOL_ROWS` couches.
- **Which end, and why the right:** the box lays the art column against its left edge (the slab begins 18 px in), so there is no floor at the left end without moving the desk and narrowing the facts; the seat's own walk leaves its chair on the art column's side and from behind (`seatSolid()`, card#12513), which a couch at the right end stays out of; and the choice is map-independent, because another desk's walker meets the box whole (`route.js`: *every other desk is blocked whole*) — nothing inside a box can narrow the walk-in route, the elevator's lane or the restroom's.
- **The +N more tag** (`stool-more`) counts the interns past `STOOL_CAP` (the array D2 caps, `desk-layout.js`'s `STOOL_CAP` note), so whenever it is drawn the last couch stands where the tag is now, and it moves to the free band above the facts plate (the snippet's *free above it*, more than a `LINE`; the bubble is no wider than the art column and never reaches it). The plant stays *where the rect leaves room* — after the last couch drawn — so a desk past six interns draws none.

**Rejected — two four-seat couches, the line of four § 15.5's example describes.** It is the nearer reading of B's words and needs the box grown in height and so every map re-authored (§ 15.7.1 item 2) — by less if the pictures overlap, which hides a working intern's laptop behind the one in front, and by more if they do not. It is put to the operator as question 2 because it is their example; it is not recommended. **Rejected — the facts column narrowed to make room** (seating two couches wide beside a facts column about half its width): every label line on every desk is cut at half its present length to move furniture. **Rejected — one couch at each end of the desk:** no floor at the left end (above). **Rejected — turn the 3-D couch only** (§ 15.5's C, and its quarter-turn variant): item 1 — the seats are one decision.

#### 15.7.3 The interns in 2-D — straight-on, as every character on that floor is

**Recommended: the interns keep their straight-on frames, and no character art is drawn.** § 15.5 priced B with *"the interns' sprites in profile or three-quarter"*. That line was written without § 10.4 item 2 in hand: the 2-D floor draws no character's heading — a walker heading left is front-facing — and the 3-D floor turns every walker to its heading (§ 15.7.1 item 3). So a straight-on intern on a turned couch is the 2-D floor's standing convention, and the two floors agree on everything the 2-D floor states: which couch, which seat, and which way the couch faces. (§ 15.5's objection to C stands for C: there the two floors drew the same COUCH from opposite sides.) It also keeps what the operator ruled about the intern's frame: its face legible, its laptop's lid and stickers toward the viewer.

**What IS drawn new: each theme's couch, from its end** — `sideTable()` in both themes (`git ls-files 'resources/floor/themes/*/theme.js'`). By § 10.4 item 2 the face drawn is the side that faces the viewer: for a couch running back, its near END — the arm's end panel standing in front of and below the front intern's feet, the seat's top running back from it as a top sliver (one cushion a place, its top at the foot line of the intern on it, `TABLE.foot_lift`), the back as a low rail along the couch's right edge rising to under the chins, the far arm behind the back intern. Same palette draws (`theme:couch`, `theme:bench`, `theme:bench-cushion`), same rim, same shadow rule. The theme's `TABLE` re-states the layout (`per_row`, `row_dy`, `seat_pitch`) and `tools/floor-themes/selftest.mjs`'s seats leg holds it to `desk-layout.js`; both move together. **This is eye-judged art and has not been drawn**: the build's first artifact is a preview of the real floor page at the cap and at one intern (`tools/design/floor-preview.browser.mjs`), for the operator's eye before the change merges.

**The alternative, not recommended — three-quarter interns.** It amends § 10.4 item 2 for seated interns and needs, for every species (`SPECIES_KEYS`), a turned `build()` and a turned laptop, in each frame `internFrames()` and `chibiFrame()` return; the species are an operator-approved sheet (`creatures.js`'s header), so the turned ones are a new sheet for the operator (`node tools/characters/sheet.browser.mjs`), species by species. It hides each laptop's lid from the viewer. It is question 1.

#### 15.7.4 What changes, module by module (under the recommended answers)

The population: `git grep -lE "stoolSlots|per_row|row_step|seat_at|couchFootprint|COUCH_FOOTPRINT|STOOL_PITCH|STOOL_ROWS|row_dy|seat_pitch|slot_feet|couchesOf" -- ':!docs'` — every file it prints is read for the change; the ones that change are below, the rest (the animation tests, `intern-slots.js`) read slot INDICES, which keep their range.

- **`floor/desk-layout.js`** — `SEAT_FACING`, `COUCH_STEP`; `deskRects()`'s `stool` (the first slot: couch 0's front seat, with `per_couch` and `couch_step` in place of `per_row` and `row_step`), `stool-rows` and `side-table` (the union of the couches' footprints and the stools' rects, reaching the box's right edge as now, so `seatSolid()` is unchanged in meaning) and `stool-more`; `stoolSlots()` couch-major; `couchFootprint(places)` reading `SEAT_FACING` — the couch's long side along its places, its depth along the facing; `couchFootprints()` grouping by `couch`; `deskLayout()`'s `seat_at` gaining `couch`, and its paint order by foot line then `x`.
- **`floor/route.js`** — the one place that says *front is down the screen*: `frontOf()` walks from the anchor's cell along the seat's declared `facing` instead of `y + 1`, and `route()`'s `onStep()` / `stepPoint` read the same axis. The desk declares it (`interns.seats[].facing`, from `scene.js`, from `SEAT_FACING`); the router still knows nothing about couches. Header paragraph *AN INTERN GETS ON AND OFF ITS COUCH FROM THE FRONT* re-worded: the front is the seat's.
- **`floor/scene.js`** — the desk's declaration to the lattice carries each seat's `facing`; `slot_feet` unchanged in shape.
- **`floor/floor-world.js`** — `couchesOf()` groups `seat_at` by `couch`, lays each box from its footprint with `turn: −Math.PI / 2` (the sign rule W gives a piece facing `−x`), `w` along the couch and `d` its depth; `seatOf()` carries the seat's `facing` and its couch's front edge on that axis; `walkerAt()`'s `step` and `lift` measured along the facing (the lift rises from 0 at the footprint's front edge to the seat's height at the foot, as now); each intern gains `turn`. Header: a new paragraph beside *WHICH WAY A DESK FACES*.
- **`floor3d/furniture-placements.js`** — the couch's placement passes `turn`. **`floor3d/body-paint.js`** — a seated intern's and a stepping intern's `rotation.y` is its `turn`, not 0. *Unverified, for the coder to read first: that `furniture.js`'s fit of a lengthened couch honours `turn` as it does the desk's, and that an intern's 3-D laptop is a child of its body and turns with it.*
- **Both themes' `sideTable()` and `TABLE`**, § 15.7.3. **`tools/design/verify-floor.py`** is in the population above and was not read here: read, and moved in the same change if it restates the seats.
- **§ 6's budget, re-derived, not re-measured:** the couch's term is *one instanced mesh per primitive per couch length a floor stands*. A couch is now as long as one place or `STOOL_ROWS`, where a row's was any length to `STOOL_CAP / STOOL_ROWS` — the bound on lengths falls, the furniture term's `≤ 22 k + |DRESSED|` is unchanged, and the cap floor still stands one length. The ground shade stays one instanced call (§ 14.3 (d)); it is laid from the matrix that stands each couch, so it turns with it. The triangle total gains the couches added per desk at the cap; the couch's triangles are its model's (`tools/floor-models/selftest.mjs` holds them to a cap); `tools/design/floor3d.browser.mjs` prints the total against its budget and is the reading.
- **Docs in the same change:** `FLOOR.md` § 13 row 86 (§ 15.7.7), § 10.6's *the side seating* row and item 6, § 6.2's walk note item 3 (the front is the seat's), § 8 and § 12 wherever they state the rows (`git grep -n "row of interns\|per row\|STOOL_PITCH\|front row\|back row" docs/design/FLOOR.md` is the list to read, each line judged, not replaced by pattern), AT-D3-20's and AT-D3-31's text; § 9 slice 5's 2026-11-13 paragraph here gains a pointer to this section.

#### 15.7.5 The checks, each with the plant that reds it; the slices

| Property | Where | Plant (seen red before it is trusted) |
|---|---|---|
| Every couch's 3-D plan box is its footprint, turned; no couch meets its desk's slab; every couch's front (its `turn` applied to the kit's `+z`) points along `SEAT_FACING` | `floor-world-probe.mjs`, `seating` | the `turn` dropped from the couch's placement — its box lies across its footprint |
| Every intern's foot is on its own couch's seat between its arms, and its `turn` is its couch's | same leg | interns' `turn` left 0 |
| An intern's lift rises along its seat's step and is the seat's height at the foot | `steps` leg | the step read down the screen, as today |
| At the cap on the shipped default, every seat's walk from the elevator exists, ends in one straight step from its front cell along `−SEAT_FACING`, and no walk's cells meet any couch's footprint | `walk-probe.mjs`, `shipped` | `frontOf()` left walking `y + 1` — the step crosses the couch's arm |
| At the cap every rect is inside the box, no two interns' FRAMES (`internOverdraw()`) meet, and none meets the facts plate | `SeatFurnitureNeverOverlapsTest` (AT-D3-20) | the first couch's front edge moved right until the last couch leaves the box; and the seats of one couch set `STOOL_PITCH` apart, so two frames meet |
| Each theme's seats are the layout's, and a cushion's top is at the chibi's foot | `tools/floor-themes/selftest.mjs`, seats | a theme's seat step left at the old pitch |
| `COUCH_STEP ≥ STOOL_PITCH`, and the seats of one couch are `STOOL_H + STOOL_ROW_GAP` apart | `tools/characters/selftest.mjs` § 8b | either constant lowered by a pixel |
| On the built page, each seated intern's forward vector points at its desk (its dot product with the vector to its desk's slab is positive), and the budget's terms hold at the cap | `tools/design/floor3d.browser.mjs`, a new row and the existing budget leg | a served copy of `body-paint.js` with the turn dropped |

**The slices, each leaving both floors in agreement:**

1. **The seat declares its front** — no visible change. `SEAT_FACING` exists and is `{ x: 0, y: 1 }` (today's), the lattice's seats carry `facing`, `frontOf()`, `route()` and `walkerAt()` read it, interns and couches carry `turn` (0) and the renderers read it. Its check is the plant column above run against a FIXTURE whose desk declares a sideways facing, so the new axis is exercised before any layout moves.
2. **The turn** — one change, because one constant moves both floors: the layout, both themes' couch, the world, the docs and row 86. The operator sees the preview (§ 15.7.3) before it merges.

A split of slice 2 by floor is the state § 15.5 rejected C for; a split by theme would ship one theme's couch drawn along a row its interns no longer sit in.

#### 15.7.6 For the operator — the questions, each with a recommendation

**1. How are the interns drawn on the 2-D floor once their couch is turned?**
- **(a) As they are now — straight-on.** Example: at `sola-pm` you see the couch end-on beside the desk, and two interns one behind the other on it, each looking out at you with its laptop's lid and stickers toward you; on the 3-D floor the same two are turned to the bear. No character art changes.
- **(b) Turned — three-quarter or profile.** Example: the same two interns drawn looking left at the bear, their laptops seen from the side. Every species is redrawn turned, with a new sheet for your approval, and the 2-D rule that a character is drawn straight-on is amended for seated interns.
- *Recommendation: (a)* — it is how every character on the 2-D floor is already drawn, it keeps the laptops you ruled on visible, and (b) is the largest art job on the floor for a view the 3-D floor already gives.

**2. How long is a couch?**
- **(A) Two seats — up to four couches side by side, each facing the desk.** Example: a desk with three interns shows two couches beside its right end, two interns on the nearer and one on the next. Nothing else on the desk moves and no map changes.
- **(B) Four seats — two long couches, a line of four on each.** Example: the line front to back § 15.5 described. The desk's box grows taller to hold it — more if every laptop is to stay visible behind the head of the intern in front — so the shipped floor is re-drawn and each authored room is re-saved by hand in the console.
- *Recommendation: (A).*

#### 15.7.7 The amendment to `FLOOR.md` § 13 row 86, as a draft (not applied)

To be appended to row 86's first cell, in the change that builds slice 2, the answers quoted from the card: *"**Amended <date> — the operator's choice of option B on card#13529 (`plan-13033-stage2-3d-floor.md` § 15.5, § 15.7), verbatim: <the ruling>, and <the answers to § 15.7.6>:** the side seating is a low couch per PAIR of interns, each running back beside the desk's right end and facing it, on both floors; the interns sit one behind the other on it, on the two foot lines they had; the 2-D floor draws the couch from its end and the interns straight-on (§ 10.4 item 2), the 3-D floor turns both to face the desk. Supersedes: *one cushioned sofa per row … as long as the row's places*. Unchanged: a seat cushion per intern, each intern ON its cushion, the plant where the rect leaves room, the element's and the wire's name *side table*, the furniture box."* Its *alternatives* cell gains § 15.7.2's rejected shapes; its *what would reverse it* cell, the operator's reading of the preview.

#### 15.7.8 What could falsify this, and what is not defended

- **Not built, and no route was run on the new layout.** The aisles are derived from the footprint arithmetic; `walk-probe.mjs` at the cap is the first real reading, and a seat whose front cell is closed at every tier reds it.
- **The couch drawn from its end may not read as a couch** at the floor's fit zoom, where its depth is `COUCH_FOOTPRINT.depth` px across and an intern's frame is wider than it. That is the preview's job; if it fails the operator's eye, the lever is `COUCH_FOOTPRINT.depth` against the aisle, inside `COUCH_STEP`, and not the box.
- **Authored rooms were not read** (they are in the sandbox's store, not this repository). Under the recommended answers nothing about a map is read differently — the box is unchanged and `DeskSlots` compares a slot with the box alone — so the only map-dependent property is that an intern can reach its desk's box from the elevator, which holds or fails today on the same cells. Under answer 2 (B) every room is a population this repository does not contain: the console's room index lists each failing room, and that listing is the check.
- **Not defended:** a desk whose box is walled on its top, right and bottom edges at once, leaving the couches' aisles reachable only across the art column. No shipped map has one; the walk reads `null` and the intern is seated without a walk, as any unroutable walk is today.

## 16. The sitter on its chair (card#15102, 2026-12-14)

### 16.1 What was wrong, measured

The operator's reports, 2026-12-14: *"in 3D mode, When the characters are sleeping, their heads end up going through the
desk"*; *"because they are so rigidly straight, they not only go through the desk, but also go through their chair"*;
*"in 2D mode, each character's face is very clear. However in 3D mode, the characters tend to be too short and the desk
obscures their face"*. Measured that day off the creatures as built (the per-species figures are on the card):

- **The sitter stood on the floor.** The world stood each body at its 2-D height (1.2 units) with its feet on the floor,
  half the slab's depth behind the desk, while the desk's top is at the door view's 76 cm (`DESK_H_U`, 0.547 units) —
  46% of the body's height, where the 2-D desk's top crosses the character `FOOT_UNDER_SLAB` above its feet, 22% of it.
  Upright, every species' chin was already under the desk's top, so the 2-D floor's clear face was lost, and no lean
  of a body pivoting at the floor could bring its head down ONTO the desk: it could only go into it.
- **The kit's chair stood round the body's hips**: upright, all but one species had points inside its seat cushion.
- **The sleeper was one lean for every body** — the pose table's 34° body pitch and 22° head tip — which put every
  species' head under the desk's top inside its plan.

### 16.2 The seat — on the chair, the face over the desk

- **The seat's height is the 2-D floor's**: `SEAT_Y_U` (`floor/floor-world.js`), the desk's top less
  `FOOT_UNDER_SLAB` (`floor/desk-layout.js`, the 26 px the 2-D foot line stands under the slab, now named), so the desk
  crosses the 3-D body where it crosses the 2-D one. The sitter's `at.y` is that seat.
- **A body whose face would still sit under the desk's top sits higher**: its chair is raised until the whole face
  patch (`faceBox()`'s rectangle) stands `FACE_CLEAR` over the desk's top in every pose it shows awake — the low-faced
  fruit, the pumpkin and the apple most. The operator's criterion, as a fix at its cause (the face's height in the
  body), without moving the desk or scaling the floor.
- **Seated** (`SEATED`, `creatures-3d.js`): the legs swung forward level from the hip, under every pose a sitter shows;
  the root lifted so the body's lowest point is on the seat.
- **The chair is fitted round the body** (`floor3d/seat-fit.js`): the world's chair (`chairAt()`, whose proportions
  `CHAIR` records and `seated-body-probe.mjs` holds the built chair to) stands at its 2-D chair's centre, four fifths of that
  chair's width between its arms and its front on the sitter's line; a body wider than its arms widens it, a body
  deeper than its back pad allows moves it back, each by `CLEARANCE`, and a body reaching past the desk's back edge is
  moved back from it. An empty chair — a stale or offline desk's — stays the world's, at its desk.
- The fit is measured when a body first sits at its desk, from its own points, so every species, girth and size is
  fitted as drawn; the furniture stands each desk's chair from it (`bodies.chairs()`). It is held from the desk's own
  chair (`deskFrame()`), so a desk that moves on the floor takes its fitted chair along unmeasured, and the body is
  measured again only when the desk itself changes (`fits()`).

### 16.3 The sleeper — forward onto the desk, or back in the chair

Two leans, each the pose table's own (`asleep`, `asleep-back`) with the body's pitch its own: the largest whole-degree
pitch, reached from upright, at which no point of the body is inside the desk, its chair or what stands on the desk
(the monitor and the lamp, at their models' depth, `ON_DESK_DEPTH`). **The rule (`chooseLean()`): forward where the
forward lean brings the head down onto the desk — its lowest point over the desk within `REST` of the desk's top — and
back in the chair otherwise**, since a head that cannot reach the desk would hang over it.

**Which way each species sleeps is the BODY's, not the species'.** The same rule over eight seat keys of each species
(2026-12-14) gave one lean for every key in a minority of species — forward for the owl, mole, cat, koala, duck,
axolotl, sloth and starfruit, back for the frog, mushroom, pumpkin, deer and broccoli — and both for the rest: a key's
girth, size, tilt and what it wears move where its head lands against the monitor and the lamp. A lean fixed per
species would hang some bodies' heads over the desk or put them through it; the rule keeps each one resting. What it
chooses for any key is printed by the probe (`printed.lean`, a species at `seated~<species>` and each desk's own sitter).

### 16.4 The checks, each seen red

`tests/Feature/Floor/seated-body-probe.mjs`, read by `ASeatedCharacterIsClearOfItsFurnitureTest` over the shipped
default and `leave-stale` (a stale desk's empty chair): every species seated at a desk through the shipped modules, its
points read through Three's own skinning, held to the chair's boxes at its placement (`chairSolids()`) and to the rest
measured off the built models — the `seated` leg (no point
in the desk, the chair's seat, arms or back, the monitor or the lamp, awake or asleep), `rest` (a forward sleeper's head
on the desk), `face` (awake, the face's eyes-and-mouth ellipse over the desk's top and seen past the desk, the monitor
and the lamp from the entry and from the desk focused seven and nine notches in), `empty` (an empty chair behind its
own desk, facing it, its front between the desk and the sitter's line), `moved` (a floor painted again with its desk
elsewhere stands the sitter and its chair as a floor first painted so, measuring the body again only where the desk or
its chair changed), `chair` (the built chair stood at a placement lies inside the boxes `chairSolids()` gives, its
cushion's top at the sitter's seat, and `ON_DESK_DEPTH` is the monitor's and the lamp's models') and `desk` (the built desk's highest point is its
slab's top, its rim rounded off by no more than `REST`).
The test's plants red each leg; the first is the body standing on the floor as it did.

### 16.5 Not defended

- A face hidden by another desk's sitter or by the body's own parts, and any camera but the entry and the focused desk
  at the home tilt — the browser pictures and an eye own those.
- The desk is held as a solid box under its top, its knee space included.
- The fit costs a scan of the body's points per pitch tried, once per body and desk shape; on a loaded 4-core host it measured from
  tens of milliseconds to most of a second a body, the first slowest.

## 17. A desk that has fallen behind, in 3-D — the fold-lag fade (card#15935, 2026-12-31)

Built 2027-01-01 (`FLOOR.md` Appendix B row 98); § 17.1 records the floor as it stood before. It lives here and not in `plan-15935-practical-ux.md` because that plan owns the page's words,
roster and chrome and says nothing of a desk's materials; how a desk's state is drawn on the 3-D floor is this plan's
(§ 14.6 records the desk lighting, § 14.11 its glow, § 7 only cites them), and the figures it extends are
`floor3d/desk-light.js`'s.

### 17.1 The problem, and what is already right

`FLOOR.md` § 7.4 gives a `fold_lag` desk four things: the badge, the lag line, stopped motion, and the **fade** of its
art. The 3-D floor draws three of them and not the fade, so the one thing on the desk that looks like a live reading —
the character at work — is drawn as confidently as a current one.

Read on `origin/dev` at `f8002d8a`:

| § 7.4's part | 2-D | 3-D | Where |
|---|---|---|---|
| badge, lag line | facts, full opacity | **drawn** — the facts label's model takes every `lag`, `badge` and `flag` element | `floor/floor-world.js` `FACT_KINDS`, the `facts` label |
| motion stops | `heldRendering(…, permitted && moves, …)` | **drawn** — the 3-D clip clock steps only a rendering that says `motion` | `desk/desk-render.js` `permitted`; `floor3d/clip-clock.js` |
| the fade | every art element carries `opacity: FOLD_LAG_OPACITY` (0.5) and the painter draws the run in one `g.fold-lag` | **missing** — `grep -rn "opacity\|lag" server/public/js/floor/floor-world.js` finds no read of either; the world hands the 3-D floor `lighting` alone | `floor/desk-layout.js` (the loop under *§ 7.4's fade*); `floor/painter.js` |

So this section adds the fade and nothing else. No wire field, no animation row, no new module.

### 17.2 The rule

**On the 3-D floor a `fold_lag` desk's art keeps § 12's *Fold-lag fade* share of its colour and takes the rest from the
floor's boards — the same mix a dimmed desk is drawn with, multiplied into the same figure. Its furniture, its body and
its strap are never see-through; a prop drawn as a label (the pennant, a work act's prop, the in-tray, the padlock) and
the marks over the body's head are page elements and take the share as their opacity.** What the 2-D layout treats as a fact (the screen's face, the words, the helpers) is drawn as if the badge
were not there.

**Why a mix toward the floor and not transparency.** The rule for a faded desk in 3-D is already recorded, with its
reason, in `desk-light.js`'s header and § 14.6 (card#13527, corrected by card#15107): *"The 2-D desk fades into the floor
under it by its opacity; a 3-D desk stands over a floor, a wall and other furniture, so it takes on the floor's colour
instead of showing what is behind it — faded and quiet, never see-through and never darker than lit."* The 2-D fade is
an opacity over a flat floor, so "see-through" and "the floor's colour" are the same picture there; in 3-D they part,
and the recorded rule says which one the 3-D floor draws. The fade is the second user of that rule, not a new one.
⚠ `FLOOR.md` itself does not record that rule — `grep -n "desk-light" docs/design/FLOOR.md` finds one line, Appendix B's
record of the night glow, before this build, which writes it there (§ 17.8).

**Why a product of figures.** On the 2-D floor the desk's group carries its lighting's opacity and the art run inside it
carries 0.5, so the art is shown at `fade × 0.5` over the floor and the facts at `fade`. `treatment()` already draws
`mix(floor, colour, fade)`, which is that same arithmetic, so multiplying the lag's share into `fade` draws exactly what
the 2-D floor composites, and the saturation is untouched.

**Rejected.**

- *Real transparency* (`transparent: true` and an opacity on the furniture's and the bodies' materials). It is what the
  recorded rule refuses. Its mechanism costs too: the furniture is instanced across desks, so one lagging desk would
  move every desk's instances of that piece into the transparent pass, which Three sorts per mesh and not per instance,
  and a transparent piece with depth writes shows its own back faces and its inked edges through itself.
- *A fifth member of `LIGHTING`* (`lagging`). `LIGHTING` is both floors' table and the 2-D painter writes a
  `.lighting-*` class for every member on the whole desk group, facts included; the lag fades the art only, and it
  stacks on every member, so it would need a member per pair.
- *A second attribute and uniform* (`deskLag`) with its own shader statement. A second mechanism for one number that
  multiplies into a figure the shader already reads; two programs to keep in step and a second statement for the probes
  to find.

### 17.3 The shape — one new member on the world's desk, one new argument

1. **`floor/floor-world.js`**: each desk gains `art_fade` — the `opacity` its scene desk's art elements carry, or `1`
   when none carries one: `d.elements.find((e) => e.opacity !== undefined)?.opacity ?? 1`. The layout stays the one place
   that decides a desk is faded and by how much; the world copies its verdict and imports no figure.
2. **`floor3d/desk-light.js`**: `lightOf(lighting, artFade = 1)` returns `[fade * artFade, saturation]`;
   `deskLight().set(lighting, artFade = 1)` sets that; `lightAttribute()` takes the figure pairs themselves
   (`list<[fade, saturation]>`) in place of member names. `treatment()`, `treat()` and both shader variants are
   unchanged. The header gains one sentence: a `fold_lag` desk's art is drawn under its lighting's fade times the
   layout's fold-lag fade.
3. **Callers** — the art passes the desk's `art_fade`, a fact passes nothing:

| What stands at the desk | Drawn by | Change |
|---|---|---|
| the desk, its chair, the monitor's frame, the desk props (the lamp), the side table's couches, F14's placeholder blocks | `furniture-placements.js` `atDesk()` → `furniture.js` `instanced()` | `atDesk()` adds `art_fade: desk.art_fade`; `instanced()` calls `lightAttribute(atDesks.map((p) => lightOf(p.lighting, p.art_fade)))`. The rebuild signature is `JSON.stringify` of the placements, so a badge that comes or goes stands the furniture again with no further code |
| the sitter's body and face | `body-paint.js` → `creature-paint.js` `light` | the sitter's spec gains `art_fade: d.art_fade`; `place()` calls `c.light(s.lighting, s.art_fade)`. An intern's and a walker's spec carry none |
| the sleeper's z's and the `!` / `?` marker over the sitter's head | `body-paint.js` `markBody()` | the `.floor3d-mark` element's `style.opacity` is `b.spec.art_fade` (the empty string at 1), written on every call, so it multiplies with each glyph's own level opacity (`mezzanine.css`'s `.floor3d-glyph[data-level]`). The 2-D floor draws the marks inside the character's image, which is in the faded run; here they are page elements that read no lighting, and a lagging desk's still lights them at level 3 (`clip-clock.js`), the lamp colour with a halo — the brightest thing on a desk meant to read as stale (seat ruling, 2026-12-31: they fade with the body) |
| the strap's band | `desk-straps.js` | each strap wears its own material: the shared one cloned (same texture) and treated by a `deskLight()` of its own, `set(desk.lighting, desk.art_fade)` on every `stand()`; disposed with its mesh; `inspect()` also returns each strap's `light` (its `deskLight().read()`). The header's *"IT CARRIES NO DESK LIGHTING"* is replaced — a stalled desk is lit in full, and a lagging one is faded |
| the pennant, a work act's prop, the in-tray, the strap's padlock | `floor-labels.js` `light()` | `light(entry.element, desk.lighting, desk.art_fade)` → `lightOf(lighting, artFade)`. These are page elements over the canvas, whose opacity is how § 14.6 already draws them under a dimmed desk |
| the lamp's pool on the desk top, after dark | `shade-rects.js` `deskGlows()` | the `lamp` glow's strength is also multiplied by `d.art_fade`; the `screen` glow's is not |
| **Left as they are, deliberately** | | |
| the screen's face and its glow | `desk-screens.js`, `deskGlows()` | § 7.4 names the monitor's screen among the facts drawn outside the fade. It stays as lit as the desk's lighting makes it, on a faded frame |
| the name, chip, facts (the lag line and badge among them), status and bubble labels | `floor-labels.js` | facts; full light. For the fade this is the rule, not § 14.6's open gap about dimming |
| the helpers on the couch, their laptops | `body-paint.js` | the 2-D layout pushes each `stool` after its fade loop and `painter-probe.mjs`'s `FADED_ART` leaves it out, so a helper is a fact on both floors. Its motion already stops (`interns_held`'s `permitted`). Seat ruling, § 17.10 item 2 |
| a walker, a bird, the finish burst | `body-paint.js`, `transient-paint.js`, the `burst` label | not in the desk's group on either floor; a walker is in full light by § 14.6 |
| the soft shade under the desk, the couch and the bodies | `ground-shade.js` | no lighting reaches it today (a dimmed desk's shade is unchanged); a faded desk still stands on the floor |
| the pet | `furniture.js` (`pet-bed`) | a standing piece of the room, at no desk (`FLOOR.md` § 6.8) |

The population of callers was derived, and is re-derived, by
`grep -rn "lightOf\|lightAttribute\|\.light(\|light\.set\|LIGHTING\[" server/public/js/floor3d`; every hit is in the table
or is `look.js`'s `treated()`, which the screen glow alone uses.

### 17.4 How it combines with what a desk can already be

Figures are `[share of its own colour kept, saturation]`; the rest is the floor's boards as shown. Without the badge the
art column equals the facts column.

| The desk | Lighting | Art, lagging | Screen face and its glow, lagging | What a person sees |
|---|---|---|---|---|
| working, thinking, blocked, stalled, unknown | `full` | `[0.5, 1]` | `[1, 1]` | a washed-out desk and character, still, under a lit screen and full-strength words |
| idle (asleep) | `full` | `[0.5, 1]` | none — the screen is off | a washed-out sleeper under washed-out z's; no screen to read |
| catching up | `desaturated` | `[0.5, 0.3]` | `[1, 0.3]` | grey and washed out |
| stale; reporting disabled; a seat the page cannot confirm; an unrecognised state | `dimmed` | `[0.36, 1]` | `[0.72, 1]` (off when disabled) | fainter than either alone; stale and unconfirmed draw the empty chair |
| offline | `dark` | `[0.225, 1]` | `[0.45, 1]` | the empty chair and desk nearly the floor's colour; the words say why |
| waiting on a person | as its state | the pennant label at the art's share, as the raised-hand body is | — | a faded pennant on a faded desk, as the 2-D floor draws it (§ 7.4 lists the pennant in the fade); the roster and the tab title still count the agent |
| stuck on its account | `full` | band and padlock `[0.5, 1]` | `[1, 1]` | a faded strap |
| night | any | the same figures; the floor's colour is the night's (`showFloor()` on every paint), the lamp's shade and its pool at the art's share | the screen glows as its lighting alone says | a lit screen over a quiet desk |
| reduced motion | any | unchanged | unchanged | the fade is not motion; it arrives and leaves as a cut on both floors |

The server can send `fold_lag` on a `stale` or `offline` seat: `server/app/Fold/Badges.php`'s `serverFor()` raises the
badge on the lag alone, whatever the link state, and the desk model reads `lagged` from the badges alone. So the
`dimmed` and `dark` rows are reachable, and acceptance reads them (A2 to A4 run every member).

### 17.5 Cost

No draw call is added and no mesh: the furniture is the same instanced meshes with other numbers in an attribute they
already carry; a body's uniform is already written on every `place()`; a strap was one mesh with a shared material and is
one mesh with its own. No program is added either — a strap's treated material replaces the untreated one, and every
strap shares it. The per-frame work is unchanged: the furniture's attribute is rebuilt only when the placements change,
which a badge does once.

Checked by: `tools/design/floor3d.browser.mjs`'s `budget` row staying green with **no bound in `BUDGET` moved**; and the
new `lag` row (§ 17.6, B3 and B6) reading every term's calls equal between the badged and the unbadged load, on the
degraded floor and on the strapped one. § 6's main-thread
figure is printed by the budget row and is not asserted; the builder records it before and after in the PR's review
round.

### 17.6 Acceptance — each check with the defect that must red it

**A. `tests/Feature/Floor/desk-light-probe.mjs`** (`TheThreeDFloorDimsADegradedDeskTest`; no GPU). Its `lit()` helper
already gives each desk every lighting in turn; it also gives every second desk the layout's fade, by setting
`opacity: FOLD_LAG_OPACITY` (imported from `floor/desk-layout.js`) on that desk's art elements. That the layout sets it
from the badge is `TheNewDeskKeepsEveryLeafTest`'s, unchanged.

| # | Holds | Planted defect |
|---|---|---|
| A1 | `world` leg: a desk whose art carries the opacity has `art_fade` equal to it, every other desk `1`; CONTROL: at least one of each was read | `floor-world.js`: `art_fade: 1` |
| A2 | `table` leg: `lightOf(l, f)` is `[LIGHTING[l].fade * f, LIGHTING[l].saturation]` for every member and `f` of `1` and the layout's figure | `desk-light.js`: `fade * artFade` → `fade` |
| A3 | `furniture` leg: every instance at a desk carries `lightOf(d.lighting, d.art_fade)`, on the first paint and on the second, where both the lighting and the fade have moved | `furniture-placements.js`: drop `art_fade` from `atDesk()` |
| A4 | `shader` leg: the `twoD()` reference gains the inner opacity — `floor + fade · artFade · (saturated − floor)` — and the shipped statement under `lightOf(l, f)` equals it for every member | the same plant as A2, and the existing *toward black* plant |

**B. `tools/design/floor3d.browser.mjs`, a new `lag` row** (a real page; under the heavy lock). The run is `degraded()`'s
floor **without its `away` and `home` messages, the heartbeats kept**: the seat `degraded()` leaves lit and working is
`DARK.seat`, which those messages take offline at 90 s and back at 130 s, and on a loaded host a slow run would read an
empty chair at `[0.225, 1]`. That seat's snapshot object is given `badges: ['fold_lag']` and
`derivation.fold_lag_ms: 117000` (`fx-degraded`'s figures) by `Object.assign`, as `degraded()` sets its own seats. Each
check loads the page twice at the same camera, badged and not. **B1 to B3 and B5 run under `media: REDUCE`**, as the `lighting`
row does (B5 so that both loads draw the z's as their still, at one level); **B4 runs with `media: []`**, because under reduced motion `wire/animation-set.js`'s `motionOf()` answers no
motion whatever the badge says and B4's plant could not red. B5 gives the seat `render_state: 'idle'` in both loads (that this alone seats a sleeper in the fixture was not run for
this design; B5's CONTROL says so if it does not); B6
runs on `strapped()`, its stuck seat badged.

| # | Holds | Planted defect |
|---|---|---|
| B1 | the badged desk's furniture and its sitter read `[0.5, 1]` (`inspect().lit`, `.clock`), its screen `[1, 1]`; every other desk as the `lighting` row reads it | `body-paint.js`: `c.light(s.lighting)`; and, separately, `desk-screens.js`: `s.light.set(desk.lighting, desk.art_fade)` |
| B2 | the badged desk's top, read off the canvas, sits 0.5 of the way from the boards' luminance to its unbadged own (the `lighting` row's arithmetic and tolerance) | `desk-light.js`: the `vec2( 1.0, … )` plant the `lighting` row carries |
| B3 | every term of `inspect().terms` has the same calls in both loads | `desk-straps.js`: a second mesh added for a desk whose `art_fade` is not 1, seen red on B6's strapped loads (this floor has no strap) |
| B4 | with motion allowed: the badged sitter's clock reads `motion: false` and the facts label holds the lag line; CONTROL: the unbadged load reads `motion: true` for the same seat | `desk-render.js`: `!lagged &&` removed from `permitted` |
| B5 | the sleeper's `.floor3d-mark` has a computed opacity of 0.5 badged and 1 unbadged, its glyphs' levels the same in both; CONTROL: the mark is there in both loads | `body-paint.js`: the line that writes the mark's opacity removed |
| B6 | the strapped desk's strap reads `[0.5, 1]` badged and `[1, 1]` unbadged (`inspect()`'s strap `light`), and every term's calls are equal in both loads | `desk-straps.js`: `set()` never called; and, for the calls, B3's plant |

**The `lighting` row's own plants.** Its bodies plant replaces the exact text `c.light(s.lighting);`, which this change
rewrites to `c.light(s.lighting, s.art_fade);`: the plant's text is updated in the same change and seen red again. Its
furniture plant (`desk: desk.key, lighting: desk.lighting`) and its screens plant (`s.light.set(desk.lighting);`) still
match if `atDesk()` appends `art_fade` after `lighting` and the screens' line is left alone, as § 17.3 has them.

**C. `tests/Feature/Floor/desk-prop-probe.mjs`** (`ADeskPropIsDrawnTest`): the `light` comparison is run with the badge
up as well, the 2-D figure being the group's opacity times the `g.fold-lag`'s. The desk the probe builds by hand for
`labels.sync()` (`labelled()`) is given `art_fade`, or the 3-D half reads an unfaded prop. The sentence *"§ 7.4's
fold-lag fade is not covered"* is in `ADeskPropIsDrawnTest.php`, over `lightDefects()`, and is removed there. Plant:
`floor-labels.js` `light()` ignoring its third argument.

**D. `tests/Feature/Floor/glow-probe.mjs`** (`TheThreeDFloorGlowsAfterDarkTest`): a lagging desk's `lamp` glow is 0.5 of
its unbadged strength and its `screen` glow equal; the probe takes a lagging desk by adding `art_fade` to the
overrides it already spreads over each world desk. Plant: the multiplication dropped; and, separately, applied to both
kinds.

Each plant is seen red once and removed; an empty reading is a CONTROL defect, never a pass.

### 17.7 Pictures the builder takes

From `fx-degraded`'s lagging seat beside a healthy working desk, the same seats in each, attached to the review round
and linked from the card:

1. 2-D and 3-D side by side, by day — before the change and after (four pictures; the 2-D pair is identical and says so).
2. 2-D and 3-D side by side, at night, after — the lit screen over the faded desk, the lamp's pool.
3. 3-D, by day, after: a lagging desk beside an **offline** desk — the pair § 17.10 item 1 is judged on.
4. 3-D, by day, after: a lagging desk with helpers on its couch, and one with a pennant.

The 3-D pictures are the `lag` row's `--out` files; the 2-D ones `tools/design/floor-fixture.browser.mjs`'s. How each
tool is put in the night phase was not read for this design; the night-glow row does it and the builder follows it.

### 17.8 `FLOOR.md`, changed in the same pull request

- **§ 7.4 item 1**, after *"drawn semi-transparent, at § 12's Fold-lag fade"*: *"— on the 2-D floor an opacity; on the
  3-D floor the same share of its colour kept and the rest taken from the floor's boards — its furniture, its body and
  its strap never see-through, since a 3-D desk stands in front of a wall and other furniture, while a prop drawn as a
  label and the marks over the body's head take the share as their opacity
  (`docs/design/plan-13033-stage2-3d-floor.md` § 17)"*. In the
  same item, *"is drawn see-through rather than as a confident pose"* becomes *"is drawn faded rather than as a
  confident pose"*.
- **§ 12, the *Fold-lag fade* row**: the value reads *"**0.5** opacity of the art of a desk badged `fold_lag` on the
  2-D floor; on the 3-D floor, the share of its colour the art keeps against the floor's boards, multiplied into its
  lighting's; every fact outside it"*. It must still open `**0.5** opacity`: `TheNewDeskKeepsEveryLeafTest`'s
  `foldLagFadeRow()` reads the figure by that pattern, and that test stays as it is. The source names `floor/floor-world.js`'s `art_fade`, `floor3d/desk-light.js`'s
  `lightOf()` and `TheThreeDFloorDimsADegradedDeskTest`.
- **§ 13, the next free row** (read it from `dev` at build time): *the 3-D floor fades a desk toward the floor's
  colour — a dimmed desk (card#13527, card#15107) and a lagging one alike; its furniture, its body and its strap are
  never see-through, and a prop drawn as a label takes the share as its opacity.* Alternative:
  transparency. Why: § 17.2. Cost if wrong: one statement in `desk-light.js` and the strap's material. This row is the
  first place `FLOOR.md` states the 3-D dimming rule at all.
- **Appendix B, the next free row**: the build record.
- **AT-D3-5**, the *frozen fold* RED: *"on either floor"*, naming the `lag` row.
- `docs/changelog.d/15935.md`: one sentence added to its line — *on the 3-D floor a desk that is running behind is now
  faded, as it is on the 2-D floor.*
- `tools/design/README.md`: the `lag` row joins `floor3d.browser.mjs`'s list of rows.
- This section's first line loses *"not yet built"*.

### 17.9 What could falsify it, and what is not defended

- **It reads as offline.** `[0.5, 1]` is close to `dark`'s `[0.45, 1]`. What tells them apart in 3-D is not the
  furniture: a lagging desk keeps its character and a fully lit screen, and an offline desk draws the empty chair and a
  dimmed screen. If picture 3 does not read, the figure is what moves (§ 17.10 item 1), not a second treatment.
- **A faded body on a faded chair loses its outline.** Both are mixed toward one colour, so their contrast halves. Not
  defended by a check; pictures 1 and 4 are the reading.
- **The layout fades some art element and not others.** `art_fade` reads the first element that carries an opacity. The
  layout sets one figure on every art element or on none, and `painter-probe.mjs` holds that; a layout that mixed
  figures would be a 2-D defect first.
- **A theme's floor close to its furniture's colour** makes any fade toward the floor strong. True of the dimmed desk
  today; not defended here.
- **Not defended:** a fade tween (a cut on both floors; a tween would be a § 6.2 row); `fold_lag` on a dark desk looking
  nearly absent (the 2-D floor draws the same 0.225).

### 17.10 What a person should see — three seat rulings, 2026-12-31

The first two were put as open questions with a recommendation and ruled as recommended; the third was ruled on the
design review's finding. Each is reversible.

1. **The fade is 0.5 on both floors**, one figure in § 12, judged on picture 3 (a lagging desk beside an offline one).
   A 3-D figure of its own would sit further from offline's 0.45 at the price of a second number and of the two floors
   disagreeing about how faded "behind" is.
2. **The helpers on a lagging desk's couch do not fade**, on either floor: the 2-D layout lays a helper as a fact, and
   the 3-D floor adds no rule of its own. If solid helpers on a faded couch read wrong in picture 4, the change is to
   `FLOOR.md` § 7.4's list and the 2-D layout first; the 3-D floor follows by passing `art_fade` to an intern's spec.
3. **The marks over the head fade with the body**, as the 2-D floor draws them (§ 17.3).
