/**
 * The probe `Tests\Feature\Floor\TheFloorIsTheScenesThirdRendererTest` reads `floor/floor-world.js` through — AT-D3-38's
 * world half (`docs/design/FLOOR.md` § 11; `docs/design/plan-13033-stage2-3d-floor.md` § 8 item 2). argv[2] is the
 * client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes": [ { "run", "i",
 * "scene" } ] }` — scenes the harness's floor screen drew, as its frames carry them — and stdout is `{ "legs": { "<leg>":
 * [defect, …] }, "printed": { … } }`, each leg a list of defects, empty when it holds.
 *
 * ⛔ IT IMPORTS THE SHIPPED MODULE AND RE-IMPLEMENTS NONE OF ITS DECISIONS — except the one frame it checks them against.
 * The world's frame (a unit of `UNIT` scene px, the floor below the band centred on `x` with its front at `+z`) is
 * re-derived here from the scene's own extent and band, so a `worldOf()` that flipped an axis moves every observation
 * off the frame and reds; everything else — the strings, the walkers' points, the heights — is compared with the
 * scene's own elements and `route.js`'s `pointAt()`, which the module must reproduce and does not own.
 *
 * ⛔ THE STATUS AND THE BUBBLE STAND BESIDE THEIR SITTER (the `beside` leg): each on its sitter's line, reaching the
 * character's half-width, and stood by `anchorPoint()` that far along the camera's right — on the viewer's right, at its
 * height — at every twelfth of a turn of the camera; a desk's two at one point above its monitor's top, the status
 * hanging from it and the bubble standing on it (`PIN`), so neither covers the other; every other label centred on its
 * point at its desk's depth, but the facts, which extend from their column's edge away from the desk, and a waiting desk's
 * pennant, which extends over it (`away`).
 *
 * ⛔ A WALKER's POINT IS LEGAL (slice 5, the AT-D3-23/-31/-32/-33/-36 replays): every sampled point a walker stands at
 * on the floor, and every restroom threshold a visitor stands at, lifts inside the floor and on OPEN lattice — in none of
 * the walkable model's obstacles, by its one rule (`map-tiles.js`'s `obstaclesOf()`, imported, never copied) over the
 * scene's own `walls` and the standing pieces it draws (their decorations aside, which are walked over), so a restroom
 * door set into a side wall is floor here as it is to the router.
 *
 * ⛔ A RESTROOM DOOR SET INTO A SIDE WALL STANDS IN IT (card#13033): its piece at the wall face over the doorway, turned to
 * face the room with its flag end on the near jamb; its leaf's box in the wall's thickness; its flag and field on the near
 * jamb's plane; every wall cell of its doorway a lintel from the door's height, named in its column.
 *
 * ⛔ WHAT MOVES OFF A WALKER IS THE SCENE's (slice 5): the elevator's leaf timeline is the walks' door spans, each open
 * after `ELEVATOR_DOOR.open` frames and shut at its end; each restroom door's leaf and field are the scene's timeline at
 * the scene's rects stood on the tile's foot; every bird, ring and desk row the world draws is one of the scene's
 * effects, both ways, each bird flying between its two ends lifted (a desk's top, or the birdhouse's picture row as a
 * height) and above the chord between them at its flight's middle, gone after its last part.
 *
 * ⛔ AN INTERN SITS ON ITS COUCH, BETWEEN ITS ARMS (the `seating` leg): the kit's sofa is measured here off the file the kind
 * map names — its box, its seat (the up-facing level of most area), the arms standing above the seat at both its ends, and
 * no vertex between the arms' thicknesses, so lengthening it moves an arm and stretches nothing else — and the world's
 * record of it (`COUCH`) must be that measure. Each couch's seat and arms are then where the file's stand at the couch's
 * box (one scale up and across, the arms their thickness at it; as deep as its row's footprint, `couchFootprint()`, and
 * inside it), and every intern's foot is on a seat at its height, its frame (`internOverdraw()`, which holds every chibi's
 * ink) `COUCH_MARGIN` inside the arms, and no couch in its desk.
 *
 * ⛔ A DESK's SCREEN LIES ON ITS MONITOR's SCREEN FACE (the `screens` leg): the kit's monitor is measured here off the file
 * the kind map names — its box and its screen face, the `metal` primitive's four front-facing corners — and
 * `monitor-screen.js`'s record of them (`MONITOR`) must be that measure. At every desk with a screen and a monitor, the
 * face is stood as the furniture stands the monitor (`fitted()` over the measured box, at the desk's `monitorFrame`
 * placement) and the picture's corners as the room lays it (`screenMatrix()`): each corner on the face's plane, inside
 * its four edges, the picture's front its front and its up the face's up.
 *
 * ⛔ AN INTERN RISES ONTO ITS SEAT AS IT STEPS BACK, AND COMES DOWN AS IT STEPS OFF (the `steps` leg, card#13033): along every
 * walk leg that starts or ends at an intern's stool foot, sampled finely, the world's height is the floor's in front of its
 * couch's front edge, its seat's at the foot, and never moves the wrong way or by more between two samples than the seat's
 * height over the front edge's distance from the foot allows for the plan distance between them.
 *
 * ⛔ THE FRONT IS THE WAY THE DESK DECLARES ITS SEATS FACE (plan § 15.7 slice 1; the `seating` and `steps` legs): over every
 * scene as drawn, and over each again with every desk declaring its seats face sideways (`SIDEWAYS`, a facing no layout
 * ships), each couch's turn, its placement's front as the furniture stands it (`fitted()` over the kit sofa's box) and each
 * intern's turn point along the desk's `seat_facing`; and, sideways, an intern walker's step from straight out along the
 * facing onto its stool's foot rises as the `steps` leg holds — so the axis is read off the declaration, never assumed.
 *
 * ⛔ THE CAB IS § 12's *CAB INTERIOR* BEHIND THE DOORWAY, AND EVERY RIDER STANDS IN IT (the `cab` leg): the band's cab
 * room is `CAB`'s fitted to the doorway as the 2-D band cab draws it — its open front the leaves' rect on the band's
 * face, centred on their seam, its depth `CAB.d` at the door view's `SCALE`, its top at or below the band's; its kick
 * plates, handrails, posts and light are `CAB_FITTINGS`' inside it, each measure fitted as its axis is.
 * Every walker sampled along its whole walk stands, in a cab leg, on the cab's floor in front of its far wall, and
 * everywhere else in front of the band's face — so none is drawn behind the cab's far wall or behind the band outside it.
 * And it is shown (`walkerAt()`'s `shown`) where the 2-D floor draws it: on the floor, in the cab only inside a cab leg —
 * an arrival as its leaves open, a boarder until they have shut — and never inside a restroom's door.
 *
 * ⛔ A PIECE STANDS AGAINST THE WALL ITS TILE TOUCHES (the `standing` leg, rule W — `docs/design/plan-13033-stage2-3d-floor.md`
 * § 15.3): every standing piece but the snack tables, the restroom door and the pet's bed carries the scene's reading of its wall, the
 * plan's § 15.4 reading of the shipped default pinned row by row; each such piece's model — the kit's file through
 * `furniture.js`'s `fitted()`, or every theme's part list through `placedParts()` — lies in plan inside its obstacle rect
 * reaching to its wall's face, its back on that face (a free piece's front on its foot line), a free piece unturned. A
 * fixture map with one piece against each wall (the band, also under a picture taller than the room reaches; a partition
 * behind, one the picture crosses and one in front; the left wall flush, the right a cell off), one in open floor and one
 * with its foot on a wall run (free) is read through `standingAgainst()` here, as the scene reads it, and lifted.
 *
 * ⚠ WHAT IT DOES NOT SEE: whether every `wall` cell of a map has a body (the walls are read off the scene, whose
 * `walls` the door view's classification answers; that classification's own coverage is `door-view.selftest.mjs`'s),
 * and whether a route avoids other desks' slots (the scene's walk tests own the route; this probe holds that the world
 * lifts the point the route gives onto open floor).
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const wire = process.argv[2];
const floor = join(wire, '..', 'floor');
const W = await import(pathToFileURL(join(floor, 'floor-world.js')).href);
const { pointAt } = await import(pathToFileURL(join(floor, 'route.js')).href);
const { deskSlab } = await import(pathToFileURL(join(floor, 'desk-geometry.js')).href);
const { ELEVATOR_DOOR, SNACK_TABLES, leafLevel } = await import(pathToFileURL(join(floor, 'scene.js')).href);
const { BIRD_LIFT } = await import(pathToFileURL(join(floor, 'bird.js')).href);
const { PET_BED } = await import(pathToFileURL(join(floor, 'pet.js')).href);
const { keyOf } = await import(pathToFileURL(join(wire, 'seat-key.js')).href);
const { COUCH_FOOTPRINT, STOOL_CAP, STOOL_FRAME, couchFootprint } = await import(pathToFileURL(join(floor, 'desk-layout.js')).href);
const KIT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'resources', 'floor', 'models', 'kenney-furniture-kit');
const { DRESSED, FILES, PIECE3D } = await import(pathToFileURL(join(KIT, 'map.js')).href);
const { CAB, CAB_FITTINGS } = await import(pathToFileURL(join(floor, 'cab-paint.js')).href);
const { SCALE } = await import(pathToFileURL(join(floor, 'door-view.js')).href);
const { RESTROOM_DOOR, mapTiles, obstaclesOf } = await import(pathToFileURL(join(floor, 'map-tiles.js')).href);
const { standingAgainst, wallBodies, wallKeys } = await import(pathToFileURL(join(floor, 'floor-walls.js')).href);
const { readTileset, tilesetUrl } = await import(pathToFileURL(join(floor, 'tileset.js')).href);
// The vendored Three's examples import it as the bare `three` (the page's import map); here, the same file.
const THREE = pathToFileURL(join(wire, '..', 'vendor', 'three', 'three.module.js')).href;

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

const { Box3, Matrix4, Vector3 } = await import(THREE);
const { GLTFLoader } = await import(pathToFileURL(join(wire, '..', 'vendor', 'three', 'examples', 'jsm', 'loaders', 'GLTFLoader.js')).href);
const { fitted, placedParts } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'furniture.js')).href);
const { placementsOf } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'furniture-placements.js')).href);
const SCREEN = await import(pathToFileURL(join(wire, '..', 'floor3d', 'monitor-screen.js')).href);
const { DETAIL, partGeometry } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'part-geometry.js')).href);
const THEMES = join(KIT, '..', '..', 'themes');
const registry = await import(pathToFileURL(join(THEMES, 'index.js')).href);
/** Every theme's own `piece3d()` — a theme that exports none is drawn in another's, so it adds no part list here. */
const PIECE3DS = (await Promise.all(registry.THEMES.map((t) => import(pathToFileURL(join(THEMES, t, 'theme.js')).href))))
    .map((m) => m.piece3d).filter((f) => typeof f === 'function');

const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const EPS = 1e-6;
const near = (a, b) => Math.abs(a - b) < EPS;
const legs = { frame: [], desks: [], facing: [], parts: [], interns: [], seating: [], steps: [], pieces: [], standing: [], walls: [], walkers: [], lattice: [], labels: [], straps: [], beside: [], status: [], doors: [], restroom: [], effects: [], birds: [], cab: [], screens: [] };
const printed = { scenes: scenes.length, desks: 0, straps: 0, parts: 0, interns: 0, couches: 0, seated: {}, steps: 0, stepSamples: 0, pieces: 0, standing: {}, standingRows: 0, shrunk: {}, sideDoorPieces: 0, sideDoors: 0, backDoors: 0, lintels: 0, thresholds: 0, walls: { edge: 0, partition: 0 }, walkers: 0, sampled: 0, labels: {}, props: { desk: {}, placeholder: {} }, acts: {}, beside: {}, runs: {}, doorSpans: 0, restroomDoors: 0, birds: 0, rings: 0, deskRows: 0, cabs: 0, cabSamples: 0, cabShown: { shown: 0, hidden: 0 }, offCabSamples: 0, screens: 0 };
const WORLD_MEMBERS = ['band', 'daylight', 'desks', 'doors', 'effects', 'extent', 'labels', 'pieces', 'planes', 'restroom_doors', 'rugs', 'slab', 'walkers', 'walls'];
/** The labels one desk may carry, in their one order, at most one of each: a prop's kind is its drawing's name, every level of the in-tray one kind and every work act's prop another. */
const LABEL_ORDER = ['name', 'status', 'chip', 'facts', 'bubble', 'pennant', 'padlock', 'act', 'in-tray'];
/** Whether a label is the in-tray's, at whatever level: the one prop that stands on the floor. */
const onFloor = (l) => l.kind === 'prop' && l.prop?.startsWith('tray-') === true;
/** The labels that stand beside their sitter, on the viewer's right, rather than centred on their desk, each with the
 *  corner of its box it stands on its point by: the status hangs from the point, the bubble stands on it. */
const BESIDE = ['status', 'bubble'];
const BESIDE_PIN = { status: { x: 0, y: 0 }, bubble: { x: 0, y: 1 } };
/** The camera's azimuths the `beside` leg stands each such label at: a full turn, in twelfths. */
const AZIMUTHS = Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 6);

/**
 * What keeps a status or bubble label `l` of the scene's desk `d` (the world's `w`) from standing beside its sitter on the
 * viewer's right, clear of its body, from every side: its anchor on the sitter's centre line and at its depth, reaching
 * the character's half-width (none at a desk that draws no character), above the monitor's top, standing on its point
 * by its kind's corner (`BESIDE_PIN`), and — at each of `AZIMUTHS`, the camera's right an orbit camera's `x` axis there —
 * its world point that reach along the camera's right from the sitter, at its height.
 */
function besideDefects(l, d, w, character, slab, X, Z) {
    const defects = [];
    const reach = character === undefined ? 0 : character.w / 2;
    const seat = w.sitter?.at ?? null;
    const pin = BESIDE_PIN[l.kind];

    if (l.anchor.beside !== reach) {
        defects.push(`${d.key}'s ${l.kind} reaches ${l.anchor.beside} px beside its sitter, not the character's half-width ${reach}`);
    }

    if (l.anchor.pin?.x !== pin.x || l.anchor.pin?.y !== pin.y) {
        defects.push(`${d.key}'s ${l.kind} stands on its point by ${JSON.stringify(l.anchor.pin)}, not ${JSON.stringify(pin)}`);
    }

    if (!(l.anchor.height > W.MONITOR_TOP_U * W.UNIT)) {
        defects.push(`${d.key}'s ${l.kind} stands at ${l.anchor.height} px, not above the monitor's top`);
    }

    if (seat === null ? !(Z(l.anchor.depth) < w.slab.back) : !near(Z(l.anchor.depth), seat.z) || !near(X(l.anchor.x), seat.x)) {
        defects.push(`${d.key}'s ${l.kind} stands at x ${X(l.anchor.x)}, z ${Z(l.anchor.depth)} — not on its sitter's line ${seat === null ? 'behind its slab' : `at x ${seat.x}, z ${seat.z}`}`);

        return defects;
    }

    for (const azimuth of AZIMUTHS) {
        const right = { x: Math.cos(azimuth), z: -Math.sin(azimuth) };
        const p = W.anchorPoint(slab, l.anchor, right);
        const off = { x: p.x - X(l.anchor.x), z: p.z - Z(l.anchor.depth) };
        const along = off.x * right.x + off.z * right.z;
        const across = off.x * right.z - off.z * right.x;

        if (!near(along, reach / W.UNIT) || !near(across, 0) || !near(p.y, l.anchor.height / W.UNIT)) {
            defects.push(`${d.key}'s ${l.kind} seen at azimuth ${azimuth.toFixed(2)} stands ${along} along the camera's right and ${across} across it, ${p.y} up — not ${reach / W.UNIT} to the viewer's right at ${l.anchor.height / W.UNIT}`);
        }
    }

    return defects;
}
const FACT_KINDS = ['label', 'currency', 'lag', 'gauge-pct', 'badge', 'flag', 'stool-more', 'quiet-age'];

/**
 * The kit's couch measured off its file, in the file's units: its box, and its seat — the up-facing level of most area,
 * its top `y` and its extent across (`left`, `right`, the arms' inner faces) and in depth (`back`, `front`, `+z` the
 * front) — or the defects that keep it from being a couch the world can seat interns on and lengthen.
 */
function measureCouch(file) {
    const b = readFileSync(join(KIT, file));
    const jsonLength = b.readUInt32LE(12);
    const gltf = JSON.parse(b.subarray(20, 20 + jsonLength).toString('utf8'));
    const bin = 20 + jsonLength + 8;
    const defects = [];
    const read = (index) => {
        const a = gltf.accessors[index];
        const view = gltf.bufferViews[a.bufferView];
        const [bytes, get] = { 5126: [4, 'readFloatLE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'] }[a.componentType];
        const n = { VEC3: 3, SCALAR: 1 }[a.type];
        const stride = view.byteStride ?? bytes * n;
        const start = bin + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);

        return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (__, k) => b[get](start + i * stride + k * bytes)));
    };
    const identity = (node) => (node.matrix === undefined) && [0, 0, 0].every((v, k) => (node.translation?.[k] ?? 0) === v)
        && [0, 0, 0, 1].every((v, k) => (node.rotation?.[k] ?? v) === v) && [1, 1, 1].every((v, k) => (node.scale?.[k] ?? 1) === v);

    if (!gltf.nodes.every(identity)) {
        defects.push(`${file} places a mesh by a transform this measure does not read`);
    }

    const points = [];
    const ups = new Map();

    for (const mesh of gltf.meshes) {
        for (const p of mesh.primitives) {
            const P = read(p.attributes.POSITION);
            const I = read(p.indices).map(([v]) => v);

            points.push(...P);

            for (let t = 0; t < I.length; t += 3) {
                const [a, c, e] = [P[I[t]], P[I[t + 1]], P[I[t + 2]]];
                const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                const v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
                const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                const area = Math.hypot(...n);

                if (area > 0 && n[1] / area > 1 - EPS) {
                    const level = ups.get(a[1].toFixed(6)) ?? { y: a[1], area: 0, tris: [] };

                    level.area += area / 2;
                    level.tris.push([a, c, e]);
                    ups.set(a[1].toFixed(6), level);
                }
            }
        }
    }

    const span = (k) => [Math.min(...points.map((q) => q[k])), Math.max(...points.map((q) => q[k]))];
    const [x, y, z] = [span(0), span(1), span(2)];
    const top = [...ups.values()].sort((a, c) => c.area - a.area)[0];
    const at = (k, f) => f(...top.tris.flat().map((q) => q[k]));
    const seat = { y: top.y, left: at(0, Math.min), right: at(0, Math.max), back: at(2, Math.min), front: at(2, Math.max) };
    const armL = seat.left - x[0];
    const armR = x[1] - seat.right;
    const higher = [...ups.values()].filter((l) => l.y > seat.y).flatMap((l) => l.tris.flat());

    if (!(higher.some((q) => q[0] <= seat.left + EPS) && higher.some((q) => q[0] >= seat.right - EPS)) || !(armL > 0 && armR > 0)) {
        defects.push(`${file} has no arm standing above its seat at each end`);
    }

    if (points.some((q) => q[0] > seat.left + armL + EPS && q[0] < seat.right - armR - EPS)) {
        defects.push(`${file} has a vertex between its arms' thicknesses, so lengthening it between its arms would stretch it`);
    }

    return { box: { x, y, z }, seat, defects };
}

const SOFA = measureCouch(FILES.sideTable);

legs.seating.push(...SOFA.defects);

// The world's record of the couch is the file's measure (float32 in the file, decimals in the record: within EPS).
{
    const { box, seat } = SOFA;
    const want = { w: box.x[1] - box.x[0], h: box.y[1] - box.y[0], d: box.z[1] - box.z[0], y: seat.y - box.y[0], left: seat.left - box.x[0], right: seat.right - box.x[0], back: seat.front - seat.back };
    const got = { w: W.COUCH.w, h: W.COUCH.h, d: W.COUCH.d, y: W.COUCH.seat.y, left: W.COUCH.seat.left, right: W.COUCH.seat.right, back: W.COUCH.seat.back };

    for (const k of Object.keys(want)) {
        if (!near(got[k], want[k])) {
            legs.seating.push(`the world's COUCH records ${k} ${got[k]}, ${FILES.sideTable} measures ${want[k]}`);
        }
    }

    if (!(seat.front === box.z[1])) {
        legs.seating.push(`${FILES.sideTable}'s seat does not reach its front (+z), so its depth is not measured back from it`);
    }
}

/**
 * The `steps` leg over one walk leg of an intern walker `w` that starts or ends at its stool's `foot`: sampled finely, the
 * world's height at the far end is the floor's, at the foot its seat's (`seatY`), and between them it only rises toward
 * the foot, by no more than the seat's height over the couch's front distance allows for the plan distance moved.
 */
function stepDefects(at, world, w, leg, foot, seatY) {
    const SAMPLES = 2000;
    const I = w.effect.frame_interval_ms;
    const atFoot = (q) => near(q.x, foot.x) && near(q.y, foot.y);
    const defects = [];
    const samples = Array.from({ length: SAMPLES + 1 }, (_, k) => {
        const t = (leg.start + (leg.frames * k) / SAMPLES) * I;

        return { p: pointAt(w.effect, t), got: W.walkerAt(world.slab, w, t) };
    });
    // Ordered from the far end toward the foot, so the height may only rise.
    const toward = atFoot(leg.points[0]) ? samples.reverse() : samples;
    const far = toward[0];
    const end = toward[toward.length - 1];

    printed.steps++;
    printed.stepSamples += toward.length;

    if (!near(far.got.y, 0)) {
        defects.push(`${at} ${w.key}'s walk at its far end (${far.p.x},${far.p.y}) stands ${far.got.y} up, not on the floor`);
    }

    if (!atFoot(end.p) || !near(end.got.y, seatY)) {
        defects.push(`${at} ${w.key} at its stool's foot stands ${end.got.y} up — its seat is ${seatY} — so it pops onto or off its couch`);
    }

    for (let k = 1; k < toward.length; k++) {
        const dy = toward[k].got.y - toward[k - 1].got.y;
        const plan = Math.hypot(toward[k].p.x - toward[k - 1].p.x, toward[k].p.y - toward[k - 1].p.y);

        if (dy < -EPS || dy > (seatY * plan) / COUCH_FOOTPRINT.front + EPS) {
            defects.push(`${at} ${w.key}'s height moves ${dy} over ${plan} px of its step toward its seat (at ${toward[k].p.x},${toward[k].p.y}) — more than the seat's ${seatY} over the couch's front ${COUCH_FOOTPRINT.front} px allows, or the wrong way`);
            break;
        }
    }

    return defects;
}

for (const { run, i, scene } of scenes) {
    const at = `[${run} #${i}]`;
    const world = W.floorWorld(scene);
    // The frame, re-derived: the floor is the scene's extent below the band.
    const top = scene.band === null ? scene.extent.y : scene.band.y + scene.band.h;
    const D = (scene.extent.y + scene.extent.h - top) / W.UNIT;
    const Wd = scene.extent.w / W.UNIT;
    const X = (px) => -Wd / 2 + (px - scene.extent.x) / W.UNIT;
    const Z = (py) => -D / 2 + (py - top) / W.UNIT;
    const same = (p, x, z, y = 0) => near(p.x, x) && near(p.z, z) && near(p.y, y);

    // ── the frame: what the world carries, and nothing a viewer's camera or ride would ─────────
    const members = Object.keys(world).sort();

    if (JSON.stringify(members) !== JSON.stringify(WORLD_MEMBERS)) {
        legs.frame.push(`${at} the world's members are ${members.join(', ')} — not ${WORLD_MEMBERS.join(', ')} (no camera, no ride)`);
    }

    if (!near(world.extent.w, Wd) || !near(world.extent.d, D)) {
        legs.frame.push(`${at} the world's extent is ${world.extent.w} × ${world.extent.d} units, not the floor below the band's ${Wd} × ${D}`);
    }

    // ── the desks: one per scene desk, in its order, its slab where its plan rect stands ───────
    const keys = (xs) => xs.map((x) => x.key).join(' ');

    if (keys(world.desks) !== keys(scene.desks)) {
        legs.desks.push(`${at} the world's desks are [${keys(world.desks)}], the scene's [${keys(scene.desks)}]`);
    }

    scene.desks.forEach((d, k) => {
        const w = world.desks[k];

        if (w === undefined) {
            return;
        }

        printed.desks++;
        const plan = deskSlab({ x: d.box.x, y: d.box.y + d.box.h });

        if (!near(w.slab.back, Z(plan.y)) || !near(w.slab.front, Z(plan.y + plan.h)) || !near(w.slab.left, X(plan.x)) || !near(w.slab.right, X(plan.x + plan.w))) {
            legs.desks.push(`${at} ${d.key}'s slab stands at x ${w.slab.left}…${w.slab.right}, z ${w.slab.back}…${w.slab.front}, not its plan rect's`);
        }

        // M4: the sitter on the band side of the slab, the drawers toward it; the monitor and the lids face their users.
        if (w.sitter !== null && !(w.sitter.at.z < w.slab.back && w.slab.back < w.slab.front)) {
            legs.facing.push(`${at} ${d.key}'s sitter stands at z ${w.sitter.at.z}, not behind its slab (z ${w.slab.back}…${w.slab.front}) on the band side`);
        }

        if ((w.sitter === null) !== !d.elements.some((e) => e.kind === 'character')) {
            legs.facing.push(`${at} ${d.key} has ${w.sitter === null ? 'no sitter' : 'a sitter'} where the scene ${w.sitter === null ? 'draws' : 'draws no'} character`);
        }

        if (w.slab.drawers !== 'sitter' || (w.screen !== null && w.screen.facing !== 'sitter') || w.interns.some((n) => n.lid !== 'intern')) {
            legs.facing.push(`${at} ${d.key}'s drawers, monitor or a laptop do not face their user`);
        }

        // The desk's furniture (plan § 3.1's `parts`): each present exactly where the scene draws its art element, at
        // that element's centre across — the chair behind the slab where its sitter sits, the monitor and the props over
        // the slab (the side table's couches are the seating's, below).
        const PARTS = { chair: 'chair', monitor: 'monitor-frame', props: 'desk-props' };

        for (const [name, kind] of Object.entries(PARTS)) {
            const [e] = d.elements.filter((x) => x.kind === kind);
            const p = w.parts[name];

            if ((p === null) !== (e === undefined)) {
                legs.parts.push(`${at} ${d.key} has ${p === null ? 'no' : 'a'} ${name} where the scene draws ${e === undefined ? 'no' : 'a'} ${kind}`);
                continue;
            }

            if (p === null) {
                continue;
            }

            printed.parts++;
            const depth = { chair: Z(plan.y - plan.h / 2), monitor: Z(plan.y + plan.h / 2), props: Z(plan.y + plan.h / 2) }[name];

            if (!same(p.at, X(e.x + e.w / 2), depth) || !near(p.w, e.w / W.UNIT) || !near(p.h, e.h / W.UNIT)) {
                legs.parts.push(`${at} ${d.key}'s ${name} stands at ${JSON.stringify(p.at)} ${p.w} × ${p.h}, not where and as its ${kind} is drawn`);
            }

            if (name === 'chair' && w.sitter !== null && (!near(p.at.z, w.sitter.at.z) || !near(w.sitter.h, d.elements.find((x) => x.kind === 'character').h / W.UNIT))) {
                legs.parts.push(`${at} ${d.key}'s chair is at z ${p.at.z}, its sitter at ${w.sitter.at.z} and ${w.sitter.h} tall — not its character's height`);
            }
        }

        // ── the seating: a couch a row of the side table's seats, every intern on a seat between its arms ──
        const [table] = d.elements.filter((x) => x.kind === 'side-table');
        const couches = (w.parts.sideTable ?? []).map((c) => {
            const s = c.h / (SOFA.box.y[1] - SOFA.box.y[0]);
            const depth = c.d / (SOFA.box.z[1] - SOFA.box.z[0]);
            const front = c.at.z + c.d / 2;

            return {
                c,
                s,
                y: c.at.y + s * (SOFA.seat.y - SOFA.box.y[0]),
                left: c.at.x - c.w / 2 + s * (SOFA.seat.left - SOFA.box.x[0]),
                right: c.at.x + c.w / 2 - s * (SOFA.box.x[1] - SOFA.seat.right),
                back: front - depth * (SOFA.seat.front - SOFA.seat.back),
                front,
            };
        });
        // Each row's footprint, from the side table's seats (a row's foot line is a seat's foot), lifted into the world.
        const footprints = table === undefined ? [] : [...new Set(table.seat_at.map((x) => x.dy))].map((dy) => {
            const foot = table.y + dy + table.seat.h;
            const r = couchFootprint(table.seat_at.filter((x) => x.dy === dy).map((x) => ({ x: table.x + x.dx, w: table.seat.w, foot })));

            return { left: X(r.x), right: X(r.x + r.w), back: Z(r.y), front: Z(r.y + r.h) };
        });

        if ((w.parts.sideTable === null) !== (table === undefined)) {
            legs.parts.push(`${at} ${d.key} has ${w.parts.sideTable === null ? 'no' : 'a'} couch where the scene draws ${table === undefined ? 'no' : 'a'} side table`);
        } else if (table !== undefined && couches.length !== new Set(table.seat_at.map((x) => x.dy)).size) {
            legs.seating.push(`${at} ${d.key} stands ${couches.length} couches over its side table's ${new Set(table.seat_at.map((x) => x.dy)).size} rows of seats`);
        }

        for (const k of couches) {
            printed.couches++;

            const x = [k.c.at.x - k.c.w / 2, k.c.at.x + k.c.w / 2];
            const z = [k.c.at.z - k.c.d / 2, k.c.at.z + k.c.d / 2];
            const plan = footprints.find((f) => near(f.front, z[1]));

            if (!near(k.c.at.y, 0) || !near(k.c.d, COUCH_FOOTPRINT.depth / W.UNIT)) {
                legs.seating.push(`${at} ${d.key}'s couch at ${JSON.stringify(k.c.at)} is ${k.c.w} × ${k.c.h} × ${k.c.d} — not on the floor, as deep as the layout's footprint`);
            } else if (plan === undefined || !near(plan.back, z[0]) || x[0] < plan.left - EPS || x[1] > plan.right + EPS) {
                legs.seating.push(`${at} ${d.key}'s couch (x ${x[0]}…${x[1]}, z ${z[0]}…${z[1]}) is not its row's footprint in depth, or reaches past it across: ${JSON.stringify(plan ?? null)}`);
            }

            if (x[0] < w.slab.right - EPS && x[1] > w.slab.left + EPS && z[0] < w.slab.front - EPS && z[1] > w.slab.back + EPS) {
                legs.seating.push(`${at} ${d.key}'s couch (x ${x[0]}…${x[1]}, z ${z[0]}…${z[1]}) stands in its desk (x ${w.slab.left}…${w.slab.right}, z ${w.slab.back}…${w.slab.front})`);
            }
        }

        printed.seated[w.interns.length] = (printed.seated[w.interns.length] ?? 0) + 1;

        for (const n of w.interns) {
            // the intern's frame is `STOOL_FRAME` across, centred on its stool (`internOverdraw()`)
            const half = STOOL_FRAME / 2 / W.UNIT;

            if (table === undefined) {
                if (!near(n.at.y, 0)) {
                    legs.seating.push(`${at} ${n.key} stands ${n.at.y} up at a desk with no couch, not on the floor`);
                }

                continue;
            }

            const k = couches.find((c) => n.at.z >= c.back - EPS && n.at.z <= c.front + EPS && n.at.x >= c.left - EPS && n.at.x <= c.right + EPS);

            if (k === undefined) {
                legs.seating.push(`${at} ${n.key}'s foot (${n.at.x}, ${n.at.z}) is on no couch's seat`);
            } else if (Math.abs(n.at.y - k.y) > EPS) {
                legs.seating.push(`${at} ${n.key} stands ${n.at.y} up, its couch's seat is ${k.y} — it is drawn ${n.at.y < k.y ? 'inside' : 'over'} the couch`);
            } else if (n.at.x - half - k.left < W.COUCH_MARGIN - EPS || k.right - (n.at.x + half) < W.COUCH_MARGIN - EPS) {
                legs.seating.push(`${at} ${n.key}'s frame (${n.at.x - half}…${n.at.x + half}) is not ${W.COUCH_MARGIN} inside its couch's arms (${k.left}…${k.right})`);
            }
        }

        // Every intern a chibi at its stool's foot.
        const stools = d.elements.filter((e) => e.kind === 'stool');

        if (keys(w.interns) !== keys(stools)) {
            legs.interns.push(`${at} ${d.key}'s interns are [${keys(w.interns)}], its stools [${keys(stools)}]`);
        }

        stools.forEach((s, n) => {
            const intern = w.interns[n];

            printed.interns++;

            if (intern !== undefined && (!intern.chibi || !same(intern.at, X(s.x + s.w / 2), Z(s.y + s.h), intern.at.y) || !near(intern.h, s.h / W.UNIT) || intern.laptop !== (s.activity === 'working'))) {
                legs.interns.push(`${at} ${s.key} is not a chibi at its stool's foot, its stool's height, with its laptop as its activity says`);
            }
        });

        // ── the labels: the painter's strings, in the one order, at the 2-D offset above the foot ──
        const own = world.labels.filter((l) => l.key === d.key);
        const order = own.map((l) => (onFloor(l) ? 'in-tray' : l.member === 'act' ? 'act' : l.prop ?? l.kind));
        const want = LABEL_ORDER.filter((kind) => order.includes(kind));

        if (JSON.stringify(order) !== JSON.stringify(want)) {
            legs.labels.push(`${at} ${d.key}'s labels are [${order.join(', ')}] — not in the order ${LABEL_ORDER.join(', ')}`);
        }

        const character = d.elements.find((e) => e.kind === 'character');
        const foot = character === undefined ? d.depth_y : character.y + character.h;
        const one = (kind) => d.elements.find((e) => e.kind === kind);
        const element = { name: one('nameplate'), chip: one('chip'), bubble: d.bubble ?? undefined };
        const facts = d.elements.filter((e) => FACT_KINDS.includes(e.kind) && typeof e.text === 'string');

        for (const l of own) {
            printed.labels[l.kind] = (printed.labels[l.kind] ?? 0) + 1;

            if (BESIDE.includes(l.kind)) {
                besideDefects(l, d, w, character, world.slab, X, Z).forEach((defect) => legs.beside.push(`${at} ${defect}`));
                printed.beside[l.kind] = (printed.beside[l.kind] ?? 0) + 1;
            } else if (l.member === 'act') {
                // a work act's prop goes with its character: on its line, reaching left as far as the character's frame does,
                // standing on the desk's top by the corner of its foot nearer it
                const [slabTop, beside] = [w.slab.top * W.UNIT, character === undefined ? 0 : -character.w / 2];

                printed.acts[l.prop ?? 'none'] = (printed.acts[l.prop ?? 'none'] ?? 0) + 1;

                if (!near(l.anchor.x, d.anchor_x) || (w.sitter !== null && !near(Z(l.anchor.depth), w.sitter.at.z)) || !near(l.anchor.height, slabTop) || !near(l.anchor.beside, beside) || l.anchor.pin?.x !== 1 || l.anchor.pin?.y !== 1) {
                    legs.labels.push(`${at} ${d.key}'s act (${l.prop}) stands at ${JSON.stringify(l.anchor)}, not beside its sitter at its desk's top`);
                }
            } else if (l.member === 'account_stuck') {
                // the strap's padlock stands by its foot, in the middle of the band
                const e = d.elements.find((el) => el.prop === 'strap');

                if (w.strap === null || l.anchor.depth !== d.depth_y || l.anchor.beside !== null || l.anchor.pin?.y !== 1 || !(l.anchor.pin?.x > 0 && l.anchor.pin?.x < 0.5) || !near(l.anchor.x, e.x + e.w / 2) || !near(l.anchor.height, (w.strap.at.y - w.strap.h / 2) * W.UNIT)) {
                    legs.labels.push(`${at} ${d.key}'s padlock stands at ${JSON.stringify(l.anchor)}, not at the foot of its strap`);
                }
            } else if (l.anchor.depth !== d.depth_y || l.anchor.beside !== null || l.anchor.pin?.x !== 0.5 || l.anchor.pin?.y !== (onFloor(l) ? 1 : 0.5)) {
                legs.labels.push(`${at} ${d.key}'s ${l.kind} label stands at depth ${l.anchor.depth}${l.anchor.beside === null ? '' : `, ${l.anchor.beside} px beside`} by ${JSON.stringify(l.anchor.pin)}, not ${onFloor(l) ? 'by its foot' : 'centred'} at its desk's ${d.depth_y}`);
            }

            const away = l.kind === 'facts' ? 1 : l.member === 'asking' ? -1 : undefined;
            const plate = l.kind === 'facts' ? one('facts-plate') : undefined;

            if (l.anchor.away !== away || (plate !== undefined && !near(l.anchor.x, plate.x))) {
                legs.labels.push(`${at} ${d.key}'s ${l.prop ?? l.kind} extends to side ${l.anchor.away} of x ${l.anchor.x}, not to ${away}${plate === undefined ? '' : ` of its column's edge at ${plate.x}`}`);
            }

            const el = element[l.kind];

            if (el !== undefined && el !== null) {
                const height = Math.max(0, foot - (el.y + el.h / 2));

                if (!BESIDE.includes(l.kind) && (!near(l.anchor.height, height) || !near(l.anchor.x, el.x + el.w / 2))) {
                    legs.labels.push(`${at} ${d.key}'s ${l.kind} label stands ${l.anchor.height} px up at x ${l.anchor.x}, not its element's ${height} at ${el.x + el.w / 2}`);
                }

                if (l.kind !== 'bubble' && l.text !== el.text) {
                    legs.labels.push(`${at} ${d.key}'s ${l.kind} label reads "${l.text}", the painter's "${el.text}"`);
                }
            }
        }

        // a prop at the desk is one label of the painter's drawing and motion, over its own place along the desk, the desk's right corner at most,
        // at the monitor's height — or, for the in-tray, on the floor; at a desk drawn as its placeholder too; a work
        // act's (§ 6.9) stands by its sitter, above
        const drawnProps = d.elements.filter((e) => e.kind === 'prop');
        const propLabels = own.filter((l) => l.kind === 'prop');

        if (JSON.stringify(propLabels.map((l) => [l.prop, l.asset, l.animation])) !== JSON.stringify(drawnProps.map((e) => [e.prop === 'strap' ? 'padlock' : e.prop, e.asset, e.animation]))) {
            legs.labels.push(`${at} ${d.key} draws the props [${drawnProps.map((e) => e.prop).join(', ')}] and labels [${propLabels.map((l) => l.prop).join(', ')}]`);
        }

        propLabels.forEach((l, n) => {
            const e = drawnProps[n];

            // more labels than drawings is the count's defect, above
            if (e === undefined || l.member === 'act') {
                return;
            }

            printed.props[d.placeholder ? 'placeholder' : 'desk'][onFloor(l) ? 'in-tray' : l.prop] = true;

            if (l.member === 'account_stuck') {
                return;
            }

            const stands = onFloor(l) ? l.anchor.height === 0 : l.anchor.height > plan.h && near(l.anchor.height, W.MONITOR_TOP_U * W.UNIT);

            if (!stands || !near(l.anchor.x, Math.min(e.x + e.w / 2, plan.x + plan.w))) {
                legs.labels.push(`${at} ${d.key}'s ${l.prop} stands at ${JSON.stringify(l.anchor)}, not at its own place at its desk`);
            }
        });

        for (const [kind, el] of Object.entries(element)) {
            if (el !== undefined && el !== null && !own.some((l) => l.kind === kind)) {
                legs.labels.push(`${at} ${d.key} draws a ${kind} and carries no ${kind} label`);
            }
        }

        // the strap of a desk stuck on its account lies on the front face, as wide as the 2-D one's rect, its band under the desk's
        // top and off the floor; no other desk has one
        const drawnStrap = d.elements.find((e) => e.prop === 'strap');

        if ((drawnStrap === undefined) !== (w.strap === null)) {
            legs.straps.push(`${at} ${d.key} ${drawnStrap === undefined ? 'wears a strap the scene does not draw' : 'wears no strap'}`);
        } else if (w.strap !== null) {
            const { at: c, w: across, h } = w.strap;
            const [top, foot] = [c.y + h / 2 - (h * 23.55) / 47, c.y + h / 2 - (h * 37.45) / 47];

            printed.straps++;

            if (!near(c.z, w.slab.front) || !near(c.x - across / 2, w.slab.left) || !near(c.x + across / 2, w.slab.right) || !(top < w.slab.top) || !(foot > w.slab.top / 2)) {
                legs.straps.push(`${at} ${d.key}'s strap lies at ${JSON.stringify(w.strap)}, not across the upper half of its front ${JSON.stringify(w.slab)}`);
            }
        }

        const factLabel = own.find((l) => l.kind === 'facts');

        if (JSON.stringify(factLabel?.model?.map((f) => f.text) ?? []) !== JSON.stringify(facts.map((e) => e.text))) {
            legs.labels.push(`${at} ${d.key}'s facts label reads ${JSON.stringify(factLabel?.model?.map((f) => f.text) ?? [])}, the painter's ${JSON.stringify(facts.map((e) => e.text))}`);
        }

        // A desk's status and bubble at one point, so the status hanging from it and the bubble standing on it never meet.
        const words = own.filter((l) => BESIDE.includes(l.kind));

        if (words.length === 2) {
            const [a, b] = words.map((l) => l.anchor);

            printed.beside.pairs = (printed.beside.pairs ?? 0) + 1;

            if (a.x !== b.x || a.depth !== b.depth || a.height !== b.height || a.beside !== b.beside) {
                legs.beside.push(`${at} ${d.key}'s status stands at ${JSON.stringify(a)} and its bubble at ${JSON.stringify(b)} — not one point`);
            }
        }

        // The status (the operator's Q4 answer): the monitor's own strings, the off form for a dark one.
        const monitor = one('monitor');
        const screen = one('monitor-text');
        const status = own.filter((l) => l.kind === 'status');
        const text = monitor === undefined || monitor.lit === 'off' ? null : screen?.text ?? null;

        if (status.length !== (monitor === undefined ? 0 : 1)) {
            legs.status.push(`${at} ${d.key} carries ${status.length} status labels over ${monitor === undefined ? 'no monitor' : 'one monitor'}`);
        } else if (monitor !== undefined && (status[0].text !== text || status[0].lit !== monitor.lit)) {
            legs.status.push(`${at} ${d.key}'s status reads ${JSON.stringify(status[0].text)} (${status[0].lit}), its screen ${JSON.stringify(text)} (${monitor.lit})`);
        } else if (monitor !== undefined && !(status[0].anchor.height > W.MONITOR_TOP_U * W.UNIT)) {
            legs.status.push(`${at} ${d.key}'s status floats at ${status[0].anchor.height} px, not above the monitor's top`);
        }
    });

    if (world.labels.some((l) => !scene.desks.some((d) => d.key === l.key))) {
        legs.labels.push(`${at} a label names a desk the scene does not draw`);
    }

    // ── the pieces: every standing tile, at its cell's foot line — the pet's round bed half its width behind it, its front
    // on the line whichever way it turns — and no piece the scene does not place ──
    const cells = (xs) => xs.map((c) => `${c.room}:${c.kind}:${c.x},${c.y}`).sort().join(' ');

    if (cells(world.pieces.map((p) => ({ room: p.room, kind: p.kind, ...p.cell }))) !== cells(scene.scenery)) {
        legs.pieces.push(`${at} the world's pieces are not the scene's standing tiles, both ways`);
    }

    // A side restroom door, by its cell: the scene's own door, whose wall face and doorway place its piece.
    const sideDoorAt = (s) => (scene.restroom_doors ?? []).find((d) => d.facing !== 'back' && d.room === s.room && d.x === s.x && d.y === s.y);

    scene.scenery.forEach((s, k) => {
        const p = world.pieces[k];
        const side = s.kind === 'restroom-door' ? sideDoorAt(s) : undefined;

        printed.pieces++;

        if (p !== undefined && side !== undefined) {
            // Set into the wall: at the wall face over the doorway's centre, turned so its front faces the room (away from
            // the wall, `−x` for a `right` door) and its flag end — `+x` in its frame for `right`, `−x` for `left` — lands on
            // the doorway's near jamb; its flag the scene's plate in its frame.
            printed.sideDoorPieces++;

            const into = side.facing === 'right' ? -1 : 1;
            const turn = p.turn ?? 0;
            const nearEnd = Z(side.doorway.y + side.doorway.h / 2) - Math.sin(turn) * -into * p.w / 2;
            const plate = side.plate;
            const gap = side.facing === 'right' ? side.face - (plate.x + plate.w) : plate.x - side.face;
            const foot = side.doorway.y + side.doorway.h;
            const flag = { gap: gap / W.UNIT, out: plate.w / W.UNIT, y: (foot - (plate.y + plate.h)) / W.UNIT, h: plate.h / W.UNIT };

            if (!same(p.at, X(side.face), Z(side.doorway.y + side.doorway.h / 2)) || !near(Math.sin(turn), into) || !near(nearEnd, Z(side.doorway.y + side.doorway.h))) {
                legs.pieces.push(`${at} the side door at ${s.x},${s.y} stands at ${JSON.stringify(p.at)} turned ${turn} — not at its wall face over the doorway's centre, facing the room with its flag end on the near jamb`);
            }

            if (p.facing !== side.facing || !near(p.wall, side.doorway.w / W.UNIT) || p.flag === undefined || Object.keys(flag).some((key) => !near(p.flag[key], flag[key]))) {
                legs.pieces.push(`${at} the side door at ${s.x},${s.y} hands its theme ${JSON.stringify({ facing: p.facing, wall: p.wall, flag: p.flag })}, not its ${side.facing} facing, the wall's thickness and its plate ${JSON.stringify(flag)}`);
            }
        } else if (p !== undefined && s.against === undefined && !same(p.at, X(s.x + s.w / 2), Z(s.y + s.h - (s.kind === PET_BED ? s.w / 2 : 0)))) {
            legs.pieces.push(`${at} ${s.kind} at ${s.x},${s.y} stands at ${JSON.stringify(p.at)}, not ${s.kind === PET_BED ? 'with its front on' : 'at'} its cell's foot line`);
        }

        if (p !== undefined && (!near(p.w, s.w / W.UNIT) || !near(p.h, s.h / W.UNIT))) {
            legs.pieces.push(`${at} ${s.kind} at ${s.x},${s.y} is ${p.w} × ${p.h} units, not its cell's ${s.w} × ${s.h} px`);
        }
    });

    // ── the walls: every standing wall cell a box, as tall as its footprint position makes it — but over a side restroom
    // door's doorway, where it is CUT to a lintel from the door's height, and a partition no taller has no box ──
    const ids = (xs) => xs.map((w) => w.id).sort().join(' ');
    const doorwayOf = (c) => (scene.restroom_doors ?? []).find((d) => d.facing !== 'back' && c.x === d.doorway.x && c.y >= d.doorway.y && c.y < d.doorway.y + d.doorway.h);
    const planes = [...scene.planes].sort((a, b) => (a.install_id === null) - (b.install_id === null));
    const expected = scene.walls.map((c) => {
        const f = planes.find((p) => c.x >= p.x && c.x < p.x + p.w && c.y >= p.y && c.y < p.y + p.h);
        const edge = f !== undefined && (c.x === f.x || c.x + c.size === f.x + f.w || c.y + c.size === f.y + f.h);
        const full = edge ? W.ROOM_H_U : W.PARTITION_H_U;
        const door = doorwayOf(c);
        const y = door === undefined ? 0 : door.h / W.UNIT;

        return { c, f, edge, full, y, standing: y < full };
    });

    if (ids(world.walls) !== ids(expected.filter((x) => x.standing).map(({ c }) => ({ id: `wall:${c.x}:${c.y}` })))) {
        legs.walls.push(`${at} the world's walls are not the scene's, both ways, less a partition over a side door's doorway`);
    }

    const kept = world.walls[Symbol.iterator]();

    for (const { c, f, edge, full, y, standing: stands } of expected) {
        const T = c.size;
        const w = stands ? kept.next().value : undefined;

        if (!stands) {
            continue;
        }

        if (w === undefined || f === undefined) {
            legs.walls.push(`${at} the wall cell at ${c.x},${c.y} has no box, or stands on no plane`);

            continue;
        }

        printed.walls[edge ? 'edge' : 'partition']++;
        printed.lintels += y > 0 ? 1 : 0;

        if (w.kind !== (edge ? 'edge' : 'partition') || !near(w.box.y, y) || !near(w.box.h, full - y) || !same({ ...w.box, y: 0 }, X(c.x), Z(c.y)) || !near(w.box.w, T / W.UNIT)) {
            legs.walls.push(`${at} the wall at ${c.x},${c.y} is a ${w.kind} from ${w.box.y} to ${w.box.y + w.box.h} units at ${JSON.stringify(w.box)} — its footprint makes it an ${edge ? 'edge' : 'partition'} ${full} tall, from ${y}`);
        }
    }

    // ── the cab: § 12's *Cab interior* behind the band's doorway, and every rider in it ─────────────
    if (scene.band !== null) {
        printed.cabs++;

        const cab = world.band.cab;
        const r = cab.room;
        const cm = (v) => v / SCALE / W.UNIT;
        const front = Z(top);
        const seam = X(scene.band.elevator.seam);
        const within = (b, o) => b.x > o.x - EPS && b.x + b.w < o.x + o.w + EPS && b.y > o.y - EPS && b.y + b.h < o.y + o.h + EPS && b.z > o.z - EPS && b.z + b.d < o.z + o.d + EPS;
        const leaves = world.band.leaves;

        // The 2-D band cab is `CAB`'s room fitted to its doorway: across and up by the doorway over `CAB`, back at the
        // door view's scale (the landing lens's) — so the open front is the doorway, and a fitting scales as its axis does.
        const door = { x: leaves[0].x, w: leaves[1].x + leaves[1].w - leaves[0].x, y: leaves[0].y, h: leaves[0].h };
        const [across, up] = [door.w / CAB.w, door.h / CAB.h];

        if (!near(r.x, door.x) || !near(r.w, door.w) || !near(r.y, door.y) || !near(r.h, door.h) || !near(r.d, cm(CAB.d)) || !near(r.y, 0)) {
            legs.cab.push(`${at} the cab's room is ${r.w} × ${r.d} × ${r.h} units at x ${r.x}, y ${r.y} — not the doorway's ${door.w} × ${door.h} at x ${door.x} on the floor, ${CAB.d} cm deep at the door view's scale`);
        }

        if (r.y + r.h > world.band.h + EPS) {
            legs.cab.push(`${at} the cab's top stands at ${r.y + r.h} units, over the band's ${world.band.h}`);
        }

        if (!near(r.x + r.w / 2, seam) || !near(r.z + r.d, front)) {
            legs.cab.push(`${at} the cab's room is centred at x ${r.x + r.w / 2} with its open front at z ${r.z + r.d} — not on the leaves' seam (${seam}) at the band's face (${front}), running back`);
        }

        if (!near(cab.kick, CAB_FITTINGS.kick * up)) {
            legs.cab.push(`${at} the kick plates are ${cab.kick} units high, not ${CAB_FITTINGS.kick} cm of the cab's ${CAB.h} fitted to the doorway's height`);
        }

        // Each bar inside the room, its centre `off` from its own wall at the rail's height; each post from a wall to a bar.
        const [sideRails, rearRail] = [cab.rails.slice(0, 2), cab.rails[2]];

        if (cab.rails.length !== 3) {
            legs.cab.push(`${at} the cab has ${cab.rails.length} handrails, not one on each side wall and one on the rear wall`);
        }

        sideRails.forEach((b, k) => {
            const wall = k === 0 ? r.x : r.x + r.w;

            if (!within(b, r) || !near(Math.abs(b.x + b.w / 2 - wall), CAB_FITTINGS.rail.off * across) || !near(b.y + b.h / 2, CAB_FITTINGS.rail.y * up) || !near(b.d, r.d - 2 * cm(CAB_FITTINGS.rail.end))) {
                legs.cab.push(`${at} a handrail stands at ${JSON.stringify(b)} — not inside the room, ${CAB_FITTINGS.rail.off} cm off its wall at ${CAB_FITTINGS.rail.y} cm (fitted), its wall's length but ${CAB_FITTINGS.rail.end} cm at each end`);
            }
        });

        // The rear wall's bar: inside the room, its centre `off` in front of the rear wall at the rail's height, the wall's
        // width but `end` (fitted across) at each end.
        if (rearRail !== undefined && (!within(rearRail, r) || !near(rearRail.z + rearRail.d / 2 - r.z, cm(CAB_FITTINGS.rail.off)) || !near(rearRail.y + rearRail.h / 2, CAB_FITTINGS.rail.y * up)
            || !near(rearRail.x, r.x + CAB_FITTINGS.rail.end * across) || !near(rearRail.w, r.w - 2 * CAB_FITTINGS.rail.end * across))) {
            legs.cab.push(`${at} the rear handrail stands at ${JSON.stringify(rearRail)} — not inside the room, ${CAB_FITTINGS.rail.off} cm off the rear wall at ${CAB_FITTINGS.rail.y} cm (fitted), the wall's width but ${CAB_FITTINGS.rail.end} cm at each end`);
        }

        const [sidePosts, rearPosts] = [cab.posts.slice(0, 4), cab.posts.slice(4)];

        if (cab.posts.length !== 6 || sidePosts.some((b) => !within(b, r) || !(near(b.x, r.x) || near(b.x + b.w, r.x + r.w)))
            || rearPosts.some((b) => !within(b, r) || !near(b.z, r.z))) {
            legs.cab.push(`${at} the handrails' posts are ${JSON.stringify(cab.posts)} — not six inside the room, four standing on a side wall and two on the rear wall`);
        }

        const L = cab.light;

        if (!near(L.w, CAB_FITTINGS.light.w * across) || !near(L.d, cm(CAB_FITTINGS.light.d)) || !near(L.x + L.w / 2, seam) || !near(L.z + L.d / 2, r.z + r.d / 2)) {
            legs.cab.push(`${at} the ceiling's light is ${JSON.stringify(L)} — not ${CAB_FITTINGS.light.w} cm (fitted) × ${CAB_FITTINGS.light.d} cm in the ceiling's middle`);
        }

        // Every walker, sampled along its whole walk: in its cab legs it stands on the cab's floor, between its side walls
        // and in front of its far wall; everywhere else it stands in front of the band's face — so no walker is ever
        // behind the cab's far wall, and none behind the band outside the cab.
        for (const w of world.walkers) {
            const span = Math.max(...w.effect.legs.map((l) => l.start + l.frames)) * w.effect.frame_interval_ms;
            const SAMPLES = 400;

            for (let k = 0; k <= SAMPLES; k++) {
                const t = (span * k) / SAMPLES;
                const got = W.walkerAt(world.slab, w, t);

                if (got === null) {
                    continue;
                }

                // Shown as the 2-D floor draws it: on the floor; in the cab only inside a cab leg, so the closing leaves
                // cover a boarder and the opening ones reveal an arrival; never inside the restroom's door.
                const I = w.effect.frame_interval_ms;
                const riding = w.effect.legs.some((l) => l.kind === 'cab' && t >= l.start * I && t < (l.start + l.frames) * I);
                const want = got.where === 'floor' || (got.where === 'cab' && riding);

                if (got.shown !== want) {
                    legs.cab.push(`${at} ${w.key} at ${Math.round(t)} ms (${got.where}) is ${got.shown ? 'shown' : 'hidden'} — the 2-D floor draws it ${want ? 'there' : 'nowhere'} then`);
                    break;
                }

                if (got.where === 'cab') {
                    printed.cabSamples++;
                    printed.cabShown[got.shown ? 'shown' : 'hidden']++;

                    if (!(got.x > r.x + EPS && got.x < r.x + r.w - EPS && got.z > r.z + EPS && got.z < front + EPS && near(got.y, 0))) {
                        legs.cab.push(`${at} ${w.key} at ${Math.round(t)} ms in the cab stands at ${got.x},${got.y},${got.z} — off the cab's floor (${r.x}…${r.x + r.w} × ${r.z}…${front})`);
                        break;
                    }
                } else {
                    printed.offCabSamples++;

                    if (got.z < front - EPS) {
                        legs.cab.push(`${at} ${w.key} at ${Math.round(t)} ms (${got.where}) stands at z ${got.z}, behind the band's face (${front}) outside the cab`);
                        break;
                    }
                }
            }
        }
    }

    // ── the walkers: every effect in flight with legs, its point the route's, lifted, inside the floor ──
    const flying = scene.effects.filter((fx) => (fx.legs?.length ?? 0) > 0);

    if (world.walkers.length !== flying.length || world.walkers.some((w, k) => JSON.stringify(w.effect) !== JSON.stringify(flying[k]))) {
        legs.walkers.push(`${at} the world's walkers are not the scene's effects in flight, both ways`);
    }

    // The cells no walker stands in: the walkable model's own obstacles (`obstaclesOf()`, the rule the scene's lattice is
    // built from) over the scene's walls and every standing piece it draws but a decoration — so a door set into a side
    // wall is floor here as it is to the router.
    const geometryOf = (c) => (scene.restroom_doors ?? []).find((d) => d.room === c.room && d.x === c.x && d.y === c.y) ?? { facing: 'back' };
    const blocked = obstaclesOf([...scene.walls.map((c) => ({ kind: 'wall', x: c.x, y: c.y, w: c.size, h: c.size })),
        ...scene.scenery.filter((t) => !t.decoration)], [...new Set(scene.scenery.map((t) => t.kind))], geometryOf)
        .map((r) => ({ ...r, what: `the ${r.kind}` }));
    const inside = (p, r) => p.x > r.x + EPS && p.x < r.x + r.w - EPS && p.y > r.y + EPS && p.y < r.y + r.h - EPS;

    printed.runs[run] = (printed.runs[run] ?? 0) + world.walkers.length;

    world.walkers.forEach((w) => {
        printed.walkers++;

        if (typeof w.key !== 'string' || w.chibi !== (typeof w.effect.intern_key === 'string')) {
            legs.walkers.push(`${at} a ${w.animation_id} walker is keyed ${JSON.stringify(w.key)}, chibi ${w.chibi} — not its seat's, intern's or walker's key`);
        }
        const span = Math.max(...w.effect.legs.map((l) => l.start + l.frames)) * w.effect.frame_interval_ms;
        // Three instants inside the walk, off its cab legs and its span behind the restroom's door (`where`).
        const points = [0.2, 0.5, 0.8].map((u) => u * span).map((t) => [t, pointAt(w.effect, t)]).filter(([, p]) => p !== null && p.where === 'floor');

        for (const [t, p] of points) {
            const got = W.walkerAt(world.slab, w, t);

            printed.sampled++;

            if (!same(got, X(p.x), Z(p.y), got.step ? got.y : 0)) {
                legs.walkers.push(`${at} ${w.key} at ${Math.round(t)} ms stands at ${JSON.stringify(got)}, not the route's point ${p.x},${p.y} lifted`);
            } else if (Math.abs(got.x) > Wd / 2 + EPS || Math.abs(got.z) > D / 2 + EPS) {
                legs.walkers.push(`${at} ${w.key} at ${Math.round(t)} ms stands outside the floor`);
            }

            const cell = blocked.find((r) => inside(p, r));

            if (cell !== undefined) {
                legs.lattice.push(`${at} ${w.key} (${w.animation_id}) at ${Math.round(t)} ms stands at ${p.x},${p.y}, inside ${cell.what}'s cell at ${cell.x},${cell.y}`);
            }
        }

        // The threshold a restroom visitor stands at on the floor either side of its `inside` leg (the leg's `at`): open
        // lattice too — at a side door it lies inside the door's tile, which only the obstacle rule returns to the floor.
        for (const leg of w.effect.legs.filter((l) => l.kind === 'inside')) {
            printed.thresholds++;

            const cell = blocked.find((r) => inside(leg.at, r));

            if (cell !== undefined) {
                legs.lattice.push(`${at} ${w.key} (${w.animation_id}) stands at its door's threshold ${leg.at.x},${leg.at.y}, inside ${cell.what}'s cell at ${cell.x},${cell.y}`);
            }
        }

        // ── the steps: an intern rises onto its seat as it steps back and comes down as it steps off ──
        const desk = scene.desks.find((x) => x.key === keyOf(w.effect));
        const foot = w.chibi ? scene.slot_feet?.[keyOf(w.effect)]?.[w.effect.slot] ?? null : null;

        if (foot === null || desk === undefined) {
            return;
        }

        const seatY = desk.elements.some((e) => e.kind === 'side-table') ? W.COUCH_SEAT_Y : 0;
        const atFoot = (q) => near(q.x, foot.x) && near(q.y, foot.y);

        for (const leg of w.effect.legs.filter((l) => l.kind === 'walk' && (atFoot(l.points[0]) || atFoot(l.points[l.points.length - 1])))) {
            legs.steps.push(...stepDefects(at, world, w, leg, foot, seatY));
        }
    });
}

for (const { run, i, scene } of scenes) {
    const at = `[${run} #${i}]`;
    const world = W.floorWorld(scene);
    const top = scene.band === null ? scene.extent.y : scene.band.y + scene.band.h;
    const D = (scene.extent.y + scene.extent.h - top) / W.UNIT;
    const Wd = scene.extent.w / W.UNIT;
    const X = (px) => -Wd / 2 + (px - scene.extent.x) / W.UNIT;
    const Z = (py) => -D / 2 + (py - top) / W.UNIT;

    // ── the elevator's leaves: shut at a span's start, open once it has opened, shut again at its end ──
    for (const d of scene.doors ?? []) {
        printed.doorSpans++;

        const level = (f) => leafLevel(world.doors, f);

        if (level(d.from) !== 0 || level(d.from + ELEVATOR_DOOR.open) !== 1 || level(d.to) !== 0) {
            legs.doors.push(`${at} the door span ${d.from}…${d.to} reads ${level(d.from)} at its start, ${level(d.from + ELEVATOR_DOOR.open)} once open, ${level(d.to)} at its end — not 0, 1, 0`);
        }
    }

    if ((scene.doors ?? []).length === 0 && world.doors.length !== 0) {
        legs.doors.push(`${at} the world holds a leaf timeline with no door span in the scene`);
    }

    // ── the restroom doors: the scene's timeline, at its rects stood on the tile's foot ──
    const doors = scene.restroom_doors ?? [];

    if (world.restroom_doors.length !== doors.length) {
        legs.restroom.push(`${at} the world holds ${world.restroom_doors.length} restroom doors, the scene ${doors.length}`);
    }

    // A door set into a side wall stands in the wall's plane: its leaf's box in the wall's thickness between the jambs over
    // the recess's heights, its flag and field the scene's plate and sign lifted onto the near jamb's plane, and every wall
    // cell of its doorway a lintel from the door's height, named in its column with the rest of the wall it is set into.
    const sideDoorDefects = (d, w, foot) => {
        const lift = (r) => ({ x: X(r.x), w: r.w / W.UNIT, y: (foot - (r.y + r.h)) / W.UNIT, h: r.h / W.UNIT });
        const nearZ = Z(d.doorway.y + d.doorway.h);
        const recess = lift(d.recess);
        const want = {
            at: { x: X(d.face), y: 0, z: Z(d.doorway.y + d.doorway.h / 2) },
            jambs: [Z(d.doorway.y), nearZ],
            bar: { x: X(d.bar.x), w: d.bar.w / W.UNIT, y: recess.y, h: recess.h, z: Z(d.bar.y), d: d.bar.h / W.UNIT },
            plate: { ...lift(d.plate), z: nearZ },
            sign: { ...lift(d.sign), z: nearZ },
        };
        const differs = (a, b) => a === undefined || Object.keys(b).some((key) => !near(a[key], b[key]));

        printed.sideDoors++;

        for (const name of Object.keys(want)) {
            if (differs(w[name], want[name])) {
                legs.restroom.push(`${at} restroom ${d.id}'s ${name} stands at ${JSON.stringify(w[name])}, not ${JSON.stringify(want[name])} in its wall`);
            }
        }

        const bar = want.bar;
        const [inWall, between] = [bar.x > X(d.doorway.x) - EPS && bar.x + bar.w < X(d.doorway.x + d.doorway.w) + EPS, bar.z > want.jambs[0] - EPS && bar.z + bar.d < nearZ + EPS];

        if (!inWall || !between) {
            legs.restroom.push(`${at} restroom ${d.id}'s leaf ${JSON.stringify(bar)} is not in the wall's thickness between its jambs`);
        }

        const rows = world.walls.filter((x) => near(x.box.x, X(d.doorway.x)) && x.box.z > Z(d.doorway.y) - EPS && x.box.z < nearZ - EPS);
        const column = new Set(world.walls.filter((x) => near(x.box.x, X(d.doorway.x))).map((x) => x.id));

        if (rows.some((x) => x.box.y < d.h / W.UNIT - EPS)) {
            legs.restroom.push(`${at} restroom ${d.id}'s doorway has a wall standing through it below the door's height: ${JSON.stringify(rows.filter((x) => x.box.y < d.h / W.UNIT - EPS).map((x) => x.id))}`);
        }

        if (!Array.isArray(w.wall) || rows.some((x) => !w.wall.includes(x.id)) || w.wall.some((id) => !column.has(id))) {
            legs.restroom.push(`${at} restroom ${d.id}'s column ${JSON.stringify(w.wall)} does not name its doorway's lintels and only the wall it is set into`);
        }

        if (JSON.stringify(w.leaf) !== JSON.stringify(d.leaf) || JSON.stringify(w.occupied) !== JSON.stringify(d.occupied) || w.facing !== d.facing) {
            legs.restroom.push(`${at} restroom ${d.id}'s facing, leaf or field is not the scene's`);
        }
    };

    doors.forEach((d, k) => {
        const w = world.restroom_doors[k];
        const foot = d.y + d.h;

        printed.restroomDoors++;

        if (w === undefined) {
            return;
        }

        if (d.facing !== 'back') {
            sideDoorDefects(d, w, d.doorway.y + d.doorway.h);

            return;
        }

        printed.backDoors++;

        for (const name of ['recess', 'sign']) {
            const r = d[name];
            const got = w[name];

            if (!near(got.x, X(r.x)) || !near(got.w, r.w / W.UNIT) || !near(got.y, (foot - (r.y + r.h)) / W.UNIT) || !near(got.h, r.h / W.UNIT)) {
                legs.restroom.push(`${at} restroom ${d.id}'s ${name} stands at ${JSON.stringify(got)}, not its rect ${JSON.stringify(r)} on the tile's foot`);
            }
        }

        if (!near(w.at.z, Z(foot)) || JSON.stringify(w.leaf) !== JSON.stringify(d.leaf) || JSON.stringify(w.occupied) !== JSON.stringify(d.occupied)) {
            legs.restroom.push(`${at} restroom ${d.id}'s foot, leaf or field is not the scene's`);
        }
    });

    // ── the effects off the walkers: the scene's, both ways ──
    const drawnOff = (fx) => W.BIRD_ROWS.includes(fx.animation_id) || (fx.animation_id === 'A20' && fx.at !== null && fx.at !== undefined)
        || (W.DESK_ROWS.includes(fx.animation_id) && (fx.seat_id !== null || typeof fx.intern_key === 'string'));
    const wanted = scene.effects.filter(drawnOff);

    if (world.effects.length !== wanted.length || world.effects.some((e, k) => JSON.stringify(e.effect) !== JSON.stringify(wanted[k]))) {
        legs.effects.push(`${at} the world's effects are [${world.effects.map((e) => e.effect.animation_id)}], the scene's drawn off its walkers [${wanted.map((fx) => fx.animation_id)}]`);
    }

    for (const e of world.effects) {
        const fx = e.effect;

        if (e.kind === 'ring') {
            printed.rings++;

            if (!near(e.at.x, X(fx.at.x)) || !near(e.at.z, Z(fx.at.y)) || !near(e.radius, fx.radius / W.UNIT)) {
                legs.effects.push(`${at} the ring stands at ${JSON.stringify(e.at)} ${e.radius} units, not round its origin desk`);
            }

            continue;
        }

        if (e.kind === 'desk') {
            printed.deskRows++;

            if (e.key !== (fx.animation_id === 'A24' ? fx.intern_key : keyOf(fx))) {
                legs.effects.push(`${at} ${fx.animation_id} is keyed ${e.key}, not its desk's or its intern's key`);
            }

            continue;
        }

        // ── a bird: its two ends lifted, and its flight between them, above the chord, gone after its last part ──
        printed.birds++;

        const end = (p, onWall) => (onWall
            ? { x: X(p.x), y: (top - p.y + BIRD_LIFT) / W.UNIT }
            : { x: X(p.x), z: Z(p.y), y: W.DESK_H_U + BIRD_LIFT / W.UNIT });
        const portal = fx.perch !== null && fx.perch !== undefined;
        const want = { from: end(fx.from, portal && fx.leg === 'arrival'), to: end(fx.to, portal && fx.leg === 'departure') };

        for (const side of ['from', 'to']) {
            const got = e[side];
            const w = want[side];

            if (!near(got.x, w.x) || !near(got.y, w.y) || (w.z !== undefined && !near(got.z, w.z))) {
                legs.birds.push(`${at} ${fx.animation_id}'s ${side} end stands at ${JSON.stringify(got)}, not ${JSON.stringify(w)}`);
            }
        }

        const ms = fx.frame_interval_ms;

        if (fx.frames > 0) {
            const mid = W.birdAt(e, (fx.wait_frames + fx.flight_start + fx.frames / 2) * ms);
            const chord = (e.from.y + e.to.y) / 2;

            if (mid === null || mid.phase !== 'flight' || !(mid.y > chord + EPS) || Math.abs(mid.x - (e.from.x + e.to.x) / 2) > 1e-3) {
                legs.birds.push(`${at} ${fx.animation_id} at its flight's middle is ${JSON.stringify(mid)} — not flying above the chord between its ends (${chord})`);
            }

            if (W.birdAt(e, fx.span_frames * ms + 1) !== null) {
                legs.birds.push(`${at} ${fx.animation_id} is still drawn after its last part`);
            }
        } else if (fx.still_frames > 0) {
            const still = W.birdAt(e, 0);

            if (still === null || still.phase !== 'still' || !near(still.x, e.to.x) || W.birdAt(e, fx.still_frames * ms + 1) !== null) {
                legs.birds.push(`${at} ${fx.animation_id}'s still form is ${JSON.stringify(still)} — not the envelope at its end for the moving form's duration`);
            }
        }
    }
}

// ── rule W (plan § 15.3): each piece stands against the wall its tile touches, its back on it, or behind its foot line ──
// The kit's boxes, as the furniture fits them: each file the kind map names, loaded by Three's own loader.
const kitBoxes = new Map(await Promise.all(Object.entries(FILES).map(async ([kind, file]) => {
    const b = readFileSync(join(KIT, file));
    const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');

    return [kind, new Box3().setFromObject(gltf.scene)];
})));
// ── the screens: each desk's screen picture lies on its monitor's screen face, as the furniture stands the monitor ──
{
    const file = FILES.monitorFrame;
    const b = readFileSync(join(KIT, file));
    const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
    const box = kitBoxes.get('monitorFrame');
    // The screen face: the `metal` primitive's front-facing vertices, in the file's frame, and their normal.
    const face = [];
    const front = new Vector3();

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((node) => {
        if (node.isMesh && node.material.name === 'metal') {
            const pos = node.geometry.getAttribute('position');
            const nor = node.geometry.getAttribute('normal');
            // the file's primitives share one vertex buffer: this primitive's vertices are the ones its index names
            const own = [...new Set(node.geometry.index.array)];

            for (const k of own) {
                const n = new Vector3().fromBufferAttribute(nor, k);

                if (n.z > 0.5) {
                    face.push(new Vector3().fromBufferAttribute(pos, k).applyMatrix4(node.matrixWorld));
                    front.copy(n);
                }
            }
        }
    });

    const xs = face.map((v) => v.x);
    const ys = face.map((v) => v.y);
    const corner = (x, y) => face.find((v) => near(v.x, x) && near(v.y, y));
    const [bl, br, tl, tr] = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.min(...xs), Math.max(...ys)], [Math.max(...xs), Math.max(...ys)]].map(([x, y]) => corner(x, y));

    if (face.length !== 4 || [bl, br, tl, tr].some((v) => v === undefined)) {
        legs.screens.push(`${file}'s metal primitive has ${face.length} front-facing vertices, not the four corners of one screen face`);
    } else {
        // The record is the file's measure (float32 in the file: within EPS).
        const recorded = { box: [...SCREEN.MONITOR.box.min, ...SCREEN.MONITOR.box.max], bottomLeft: SCREEN.MONITOR.face.bottomLeft, bottomRight: SCREEN.MONITOR.face.bottomRight, topLeft: SCREEN.MONITOR.face.topLeft };
        const measured = { box: [...box.min.toArray(), ...box.max.toArray()], bottomLeft: bl.toArray(), bottomRight: br.toArray(), topLeft: tl.toArray() };

        for (const k of Object.keys(measured)) {
            if (!measured[k].every((v, j) => near(v, recorded[k][j]))) {
                legs.screens.push(`monitor-screen.js's MONITOR records ${k} ${JSON.stringify(recorded[k])}, ${file} measures ${JSON.stringify(measured[k])}`);
            }
        }

        const unit = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new Vector3(x, y, 0));

        for (const { run, i, scene } of scenes) {
            const world = W.floorWorld(scene);
            const monitors = placementsOf(world, DRESSED, null).get('monitorFrame') ?? [];

            for (const desk of world.desks.filter((d) => d.screen !== null && d.parts.monitor !== null)) {
                const at = `[${run} #${i}] ${desk.key}'s screen`;
                const p = monitors.find((q) => q.desk === desk.key);

                if (p === undefined) {
                    legs.screens.push(`${at} has no monitor standing at its desk`);
                    continue;
                }

                printed.screens++;

                // The face as the furniture stands it, and the picture as the room lays it.
                const F = fitted(box, p);
                const [o, right, up] = [bl, br, tl].map((v) => v.clone().applyMatrix4(F));
                const across = right.sub(o);
                const rise = up.sub(o);
                const out = front.clone().transformDirection(new Matrix4().copy(F).invert().transpose());
                const M = SCREEN.screenMatrix(desk);
                const corners = unit.map((v) => v.clone().applyMatrix4(M));
                const off = corners.map((c) => c.clone().sub(o).dot(out));
                const u = corners.map((c) => c.clone().sub(o).dot(across) / across.lengthSq());
                const v = corners.map((c) => c.clone().sub(o).dot(rise) / rise.lengthSq());
                const px = corners[1].clone().sub(corners[0]);
                const py = corners[3].clone().sub(corners[0]);

                if (off.some((d) => Math.abs(d) > EPS)) {
                    legs.screens.push(`${at} stands ${off.map((d) => d.toFixed(4)).join(', ')} units off its monitor's screen face at its corners — not on it`);
                }

                if ([...u, ...v].some((t) => t < -EPS || t > 1 + EPS)) {
                    legs.screens.push(`${at} reaches ${JSON.stringify(u.map((t) => +t.toFixed(4)))} across and ${JSON.stringify(v.map((t) => +t.toFixed(4)))} up its monitor's screen face — outside it`);
                }

                if (!(px.clone().cross(py).dot(out) > 0) || !(py.dot(rise) > 0)) {
                    legs.screens.push(`${at} faces away from its monitor's front, or lies upside down on its face`);
                }
            }
        }
    }

    if (printed.screens === 0) {
        legs.screens.push('CONTROL: the scenes hold no desk with a screen and a monitor — no screen was measured');
    }
}

/** A first-party part list's box, as the furniture merges it: every part built at the floor's facets. */
const partsBox = (parts) => parts.reduce((box, part) => {
    const g = partGeometry(part, DETAIL.seat);

    g.computeBoundingBox();
    box.union(g.boundingBox);
    g.dispose();

    return box;
}, new Box3());
/** Whether rule W covers a kind: every standing kind but the snack tables and the restroom door, which keep their place, and the pet's round bed, which turns to the desk its pet faces. */
const covered = (kind) => SNACK_TABLES[kind] === undefined && kind !== RESTROOM_DOOR.kind && kind !== PET_BED;

/**
 * § 15.4's reading of the shipped default (`resources/floor/default.tmj`), each piece by its kind and its rect's top-left
 * in map px: the wall it stands against. A scene room drawn over the default carries every row.
 */
const DEFAULT_MAP = Object.freeze({
    'armchair@1064,32': 'back',
    'floor-lamp@1144,8': 'back',
    'globe@1184,48': 'back',
    'water-cooler@1224,16': 'back',
    'bookcase@1704,16': 'back',
    'plant@1744,192': 'right',
    'aquarium@8,200': 'left',
    'plant@8,384': 'left',
    'bookcase@16,520': 'left',
    'floor-lamp@1576,536': null,
    'armchair@16,632': 'left',
});

/**
 * Rule W's three checks over one scene's world (`at` names it): every covered piece's 3-D plan inside its obstacle rect
 * extended to its wall's face, its wall side on that face (a free piece's front on its foot line), and a free piece
 * unturned; `expect(s)` is the wall a piece must read (`undefined` where nothing pins it).
 */
function standingLeg(scene, world, at, expect) {
    const top = scene.band === null ? scene.extent.y : scene.band.y + scene.band.h;
    const D = (scene.extent.y + scene.extent.h - top) / W.UNIT;
    const Wd = scene.extent.w / W.UNIT;
    // World units back to scene px, the inverse of the probe's own frame.
    const px = (x) => (x + Wd / 2) * W.UNIT + scene.extent.x;
    const py = (z) => (z + D / 2) * W.UNIT + top;
    const placed = placementsOf(world, DRESSED, null);
    const queue = new Map([...placed].map(([kind, ps]) => [kind, [...ps]]));

    scene.scenery.forEach((s, k) => {
        const piece = world.pieces[k];
        // The placement made of this piece: the kind's next, in the world's order.
        const p = queue.get(s.kind)?.shift();
        const where = `${at} ${s.kind} at ${s.x},${s.y}`;

        if (!covered(s.kind)) {
            if (s.against !== undefined || piece.anchor !== undefined) {
                legs.standing.push(`${where} is read for a wall (${s.against}, anchor ${piece.anchor}), where rule W leaves it as it stood`);
            }

            return;
        }

        printed.standing[String(s.against)] = (printed.standing[String(s.against)] ?? 0) + 1;

        if (s.against === undefined) {
            legs.standing.push(`${where} carries no rule-W reading`);

            return;
        }

        const want = expect(s);

        if (want !== undefined) {
            printed.standingRows++;

            if (s.against !== want) {
                legs.standing.push(`${where} reads ${s.against}, not the ${want} it stands against`);
            }
        }

        // The model's plan through the furniture's own matrix: a kit file's box fitted, or every theme's part list placed.
        const boxes = FILES[s.kind] !== undefined
            ? [kitBoxes.get(s.kind).clone().applyMatrix4(fitted(kitBoxes.get(s.kind), p))]
            : PIECE3D.includes(s.kind) ? PIECE3DS.map((piece3d) => piece3d(s.kind, { w: p.w, h: p.h, px: 1 / W.UNIT })).filter((parts) => parts !== null)
                .map((parts) => { const b = partsBox(parts); return b.applyMatrix4(placedParts(b, p)); }) : [];

        // How far a kit body was shrunk in plan to fit its rect (its width across the turn, over its tile's): printed, the
        // figure the plan's § 15.3 as-built note derives from here rather than restates.
        if (FILES[s.kind] !== undefined) {
            const m = fitted(kitBoxes.get(s.kind), p).elements;
            const k = (Math.hypot(m[0], m[1], m[2]) * kitBoxes.get(s.kind).getSize(new Vector3()).x) / p.w;

            if (k < 1 - 1e-9) {
                printed.shrunk[`${s.kind}@${s.x},${s.y}`] = Number(k.toFixed(3));
            }
        }

        if (boxes.length === 0) {
            legs.standing.push(`${where} has no model this probe can measure`);
        }

        // The obstacle rect, reaching to the wall's face on the walled side (the strip between them is closed at the wall).
        const r = { x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h };

        if (s.against === 'back') r.y0 = Math.min(r.y0, s.face);
        if (s.against === 'left') r.x0 = Math.min(r.x0, s.face);
        if (s.against === 'right') r.x1 = Math.max(r.x1, s.face);

        const E = 1e-6;

        for (const b of boxes) {
            const plan = { x0: px(b.min.x), x1: px(b.max.x), y0: py(b.min.z), y1: py(b.max.z) };
            const fmt = (q) => `x ${q.x0.toFixed(2)}–${q.x1.toFixed(2)}, y ${q.y0.toFixed(2)}–${q.y1.toFixed(2)}`;

            if (plan.x0 < r.x0 - E || plan.x1 > r.x1 + E || plan.y0 < r.y0 - E || plan.y1 > r.y1 + E) {
                legs.standing.push(`${where} (${s.against}) stands its body over ${fmt(plan)}, outside its obstacle rect to the wall, ${fmt(r)}`);
            }

            const side = { back: plan.y0, front: plan.y1, left: plan.x0, right: plan.x1, null: plan.y1 }[String(s.against)];
            const face = s.against === null ? s.y + s.h : s.face;

            if (!(Math.abs(side - face) < 1e-6)) {
                legs.standing.push(`${where} (${s.against}) has its ${s.against === null ? 'front' : 'back'} at ${side.toFixed(3)}, not on ${s.against === null ? 'its foot line' : 'the wall\'s face'} ${face}`);
            }
        }

        if (s.against === null && piece.turn !== undefined) {
            legs.standing.push(`${where} stands free and is turned ${piece.turn}`);
        }
    });
}

for (const { run, i, scene } of scenes) {
    const planes = new Map(scene.planes.map((q) => [q.install_id, q]));

    standingLeg(scene, W.floorWorld(scene), `[${run} #${i}]`, (s) => {
        const q = planes.get(s.room);
        const key = `${s.kind}@${s.x - q.x},${s.y - q.y}`;

        return Object.hasOwn(DEFAULT_MAP, key) ? DEFAULT_MAP[key] : undefined;
    });
}

// The fixture: one piece against each wall a room offers — the band (a picture's top on the footprint's top row, and one
// above it), a partition behind it and one its picture crosses (`back`), a partition under its foot line (`front`), the
// left wall flush and the right wall a cell off (`left`, `right`) — and one in open floor and one with its foot on a
// wall run (free: never against that run with no depth behind its back), read through
// `standingAgainst()` over `mapTiles()` and the wall bodies, as the scene reads them, and lifted by the world.
{
    const T = 8;
    const cols = 40;
    const rows = 40;
    // Each kind's tile id in `floor-plane.tsx` past its `firstgid`: the low bookcase, the narrow plant.
    const gid = { wall: 3, armchair: 10, globe: 25, bookcase: 5, 'water-cooler': 17, plant: 8, aquarium: 23 };
    const walls = new Array(cols * rows).fill(0);
    const furniture = new Array(cols * rows).fill(0);
    const put = (layer, col, row, g) => { layer[row * cols + col] = g; };

    for (let c = 0; c < cols; c++) {
        put(walls, c, 0, gid.wall);
        put(walls, c, rows - 1, gid.wall);
    }

    for (let r = 0; r < rows; r++) {
        put(walls, 0, r, gid.wall);
        put(walls, cols - 1, r, gid.wall);
    }

    for (let c = 10; c <= 24; c++) {
        put(walls, c, 20, gid.wall);
    }

    // A partition the low bookcase's picture crosses, below the armchair's foot.
    for (let c = 12; c <= 20; c++) {
        put(walls, c, 31, gid.wall);
    }

    // A partition run under a water cooler's own foot cell.
    for (let c = 26; c <= 31; c++) {
        put(walls, c, 24, gid.wall);
    }

    // [kind, the column of its left edge, the row of its foot cell, the wall it must read, that wall's face]
    const pieces = [
        ['aquarium', 3, 12, 'back', 0],
        // a picture taller than the room reaches above it: its top above the band's row
        ['water-cooler', 6, 8, 'back', 0],
        // a picture crossing a partition: the body stands in front of the wall nearest its foot, not the band beyond it
        ['bookcase', 12, 36, 'back', 256],
        // its foot painted on a wall run: free, never against the run with no depth left behind its back
        ['water-cooler', 26, 24, null, null],
        ['armchair', 12, 28, 'back', 168],
        ['globe', 14, 19, 'front', 160],
        ['bookcase', 29, 34, 'right', 312],
        ['water-cooler', 1, 37, 'left', 8],
        ['plant', 30, 20, null, null],
    ];

    for (const [kind, col, row] of pieces) {
        put(furniture, col, row, gid[kind]);
    }

    const map = {
        width: cols, height: rows, tilewidth: T, tileheight: T, orientation: 'orthogonal',
        tilesets: [{ firstgid: 1, source: 'tiles/floor-plane.tsx' }],
        layers: [
            { type: 'tilelayer', name: 'walls', width: cols, height: rows, data: walls, visible: true, opacity: 1 },
            { type: 'tilelayer', name: 'furniture', width: cols, height: rows, data: furniture, visible: true, opacity: 1 },
        ],
    };
    const TSX = readFileSync(join(KIT, '..', '..', 'tiles', 'floor-plane.tsx'), 'utf8');
    const tileset = readTileset(TSX, tilesetUrl(map.tilesets[0].source));
    const g = { map, origin: { x: 0, y: 0 }, footprint: { x: 0, y: 0, width: cols * T, height: rows * T }, room: true, seed: 'standing' };
    const cells = mapTiles(map, g.origin, () => tileset, 'standing');
    const bodies = wallKeys(wallBodies([g], () => cells, T, []));
    const scenery = cells.filter((c) => c.kind !== 'wall').map((c) => Object.freeze({
        room: 'standing', kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.h, decoration: null, doc: null, ...standingAgainst(c, g, bodies, T),
    }));
    const scene = {
        extent: { x: 0, y: 0, w: cols * T, h: rows * T }, band: null, daylight: [], desks: [], effects: [], planes: [], rugs: [], walls: [], restroom_doors: [],
        doors: [], slot_feet: {}, scenery,
    };
    const expected = new Map(pieces.map(([kind, col, row, against, face]) => [`${kind}@${col * T}`, { against, face }]));

    if (scenery.length !== pieces.length) {
        legs.standing.push(`[fixture] the fixture map stands ${scenery.length} pieces, not its ${pieces.length}`);
    }

    for (const s of scenery) {
        const want = expected.get(`${s.kind}@${s.x}`);

        if (want !== undefined && s.face !== want.face) {
            legs.standing.push(`[fixture] ${s.kind} at ${s.x},${s.y} reads its wall's face at ${s.face}, not ${want.face}`);
        }
    }

    standingLeg(scene, W.floorWorld(scene), '[fixture]', (s) => expected.get(`${s.kind}@${s.x}`)?.against);
}

// ── plan § 15.7 slice 1: the way a desk declares its seats face is the way its couches and interns are turned, and the
// way an intern's step onto its seat is measured — read over every scene as drawn, and over each again with every desk
// declaring its seats face sideways (`SIDEWAYS`), a facing no layout ships, so the axis is read off the declaration ──
const SIDEWAYS = Object.freeze({ x: -1, y: 0 });
const sofaBox = kitBoxes.get('sideTable');
/** The plan direction `{x, z}` a matrix that stands a kit piece turns the piece's front (`+z`) to. */
const frontOf = (m) => {
    const v = new Vector3(0, 0, 1).transformDirection(m);

    return { x: v.x, z: v.z };
};
const facesAlong = (d, facing) => near(d.x, facing.x) && near(d.z, facing.y);

printed.facing = { declared: {}, couches: 0, placed: 0, interns: 0, steps: 0 };

for (const { run, i, scene } of scenes) {
    for (const declared of ['as drawn', 'sideways']) {
        const at = `[${run} #${i} ${declared}]`;
        const read = declared === 'as drawn' ? scene : { ...scene, desks: scene.desks.map((d) => ({ ...d, seat_facing: SIDEWAYS })) };
        const world = W.floorWorld(read);
        const placed = placementsOf(world, DRESSED, null).get('sideTable') ?? [];

        read.desks.forEach((d, k) => {
            const w = world.desks[k];
            const facing = d.seat_facing;
            const turned = (turn) => ({ x: Math.sin(turn), z: Math.cos(turn) });

            printed.facing.declared[JSON.stringify(facing)] = (printed.facing.declared[JSON.stringify(facing)] ?? 0) + 1;

            for (const c of w.parts.sideTable ?? []) {
                printed.facing.couches++;

                if (!facesAlong(turned(c.turn), facing)) {
                    legs.seating.push(`${at} ${d.key}'s couch is turned ${c.turn}, its front not along its desk's seat facing ${JSON.stringify(facing)}`);
                }
            }

            // Each couch's placement, as the furniture stands it: the kit sofa's front turned along the facing.
            for (const p of placed.filter((x) => x.desk === d.key)) {
                printed.facing.placed++;

                if (!facesAlong(frontOf(fitted(sofaBox, p)), facing)) {
                    legs.seating.push(`${at} ${d.key}'s couch is stood with its front toward ${JSON.stringify(frontOf(fitted(sofaBox, p)))}, not along its desk's seat facing ${JSON.stringify(facing)}`);
                }
            }

            for (const n of w.interns) {
                printed.facing.interns++;

                if (!facesAlong(turned(n.turn), facing)) {
                    legs.seating.push(`${at} ${n.key} is turned ${n.turn}, not to its seat's facing ${JSON.stringify(facing)} as its couch is`);
                }
            }
        });

        if (declared === 'as drawn') {
            continue;
        }

        // An intern walker's step onto its seat along the declared facing: a walk from a point straight out along it to
        // the stool's foot, read through the world's own seat for the walker.
        for (const w of world.walkers.filter((x) => x.seat !== null)) {
            const desk = read.desks.find((x) => x.key === keyOf(w.effect));
            const seatY = desk.elements.some((e) => e.kind === 'side-table') ? W.COUCH_SEAT_Y : 0;
            const { foot } = w.seat;
            const out = COUCH_FOOTPRINT.front + COUCH_FOOTPRINT.depth;
            const points = [{ x: foot.x + SIDEWAYS.x * out, y: foot.y + SIDEWAYS.y * out }, foot];
            const leg = { kind: 'walk', start: 0, frames: 40, points, length: out };
            const stepping = { ...w, effect: { ...w.effect, legs: [leg] } };

            printed.facing.steps++;

            if (JSON.stringify(w.seat.facing) !== JSON.stringify(SIDEWAYS)) {
                legs.steps.push(`${at} ${w.key}'s seat faces ${JSON.stringify(w.seat.facing)}, not its desk's declared ${JSON.stringify(SIDEWAYS)}`);
            }

            legs.steps.push(...stepDefects(at, world, stepping, leg, foot, seatY));
        }
    }
}

if (Object.keys(printed.facing.declared).length < 2 || printed.facing.couches === 0 || printed.facing.placed === 0 || printed.facing.interns === 0 || printed.facing.steps === 0) {
    legs.seating.push(`CONTROL: the facing legs read no couch, placement, intern or intern step at both facings — ${JSON.stringify(printed.facing)}`);
}

// Rule W read over every wall it reads and over open floor, and § 15.4's pinned rows each read.
if (['back', 'left', 'right', 'front', 'null'].some((k) => !(printed.standing[k] > 0)) || printed.standingRows < Object.keys(DEFAULT_MAP).length) {
    legs.standing.push(`CONTROL: the scenes and the fixture hold no piece against some wall, none free, or not every pinned row — ${JSON.stringify({ standing: printed.standing, rows: printed.standingRows })}`);
}

// The labels beside their sitters read at both kinds and as a desk's pair: scenes with none measured none of it.
if (BESIDE.some((kind) => !(printed.beside[kind] > 0)) || !(printed.beside.pairs > 0)) {
    legs.beside.push(`CONTROL: the scenes hold no ${BESIDE.join(' or ')} label to stand beside its sitter, or no desk with both — ${JSON.stringify(printed.beside)}`);
}

// The controls: a population this probe reads nothing of is a pass that measured nothing.
if (printed.desks === 0 || printed.parts === 0 || printed.interns === 0 || printed.pieces === 0 || printed.walls.edge === 0 || printed.walls.partition === 0
    || printed.sampled === 0 || (printed.labels.bubble ?? 0) === 0) {
    legs.frame.push(`CONTROL: the scenes hold no desk, desk part, intern, piece, edge wall, partition, sampled walker or bubble to read — ${JSON.stringify(printed)}`);
}

if (printed.doorSpans === 0 || printed.restroomDoors === 0 || printed.birds === 0 || printed.rings === 0 || printed.deskRows === 0) {
    legs.frame.push(`CONTROL: the scenes hold no door span, restroom door, bird, ring or desk row to read — ${JSON.stringify(printed)}`);
}

// A door set into a side wall read as a door, a piece and its lintels: none of them is a side door the probe measured.
if (printed.sideDoors === 0 || printed.sideDoorPieces === 0 || printed.lintels === 0 || printed.backDoors === 0 || printed.thresholds === 0) {
    legs.restroom.push(`CONTROL: the scenes hold no restroom door set into a side wall, its piece or a lintel, no face-on door, or no visitor at a threshold, to read — ${JSON.stringify({ sideDoors: printed.sideDoors, pieces: printed.sideDoorPieces, lintels: printed.lintels, backDoors: printed.backDoors, thresholds: printed.thresholds })}`);
}

// The cab read with riders in it: a population of no cab sample measured no rider.
if (printed.cabs === 0 || printed.cabSamples === 0 || printed.offCabSamples === 0 || printed.cabShown.shown === 0 || printed.cabShown.hidden === 0) {
    legs.cab.push(`CONTROL: the scenes hold no cab, or no walker sampled in a cab leg or out of one, or none shown or hidden in the cab — ${JSON.stringify({ cabs: printed.cabs, cabSamples: printed.cabSamples, cabShown: printed.cabShown, offCabSamples: printed.offCabSamples })}`);
}

// The seating read at the fewest and the most interns a desk seats: one, and the cap.
if (printed.couches === 0 || !(printed.seated[1] > 0) || !(printed.seated[STOOL_CAP] > 0)) {
    legs.seating.push(`CONTROL: the scenes hold no couch, or no desk of one intern, or none at the cap of ${STOOL_CAP} — ${JSON.stringify(printed.seated)}`);
}

// Every walking run handed walkers in flight: a run whose scenes carried none measured no walk.
for (const [run, n] of Object.entries(printed.runs)) {
    if (n === 0 && scenes.some((x) => x.run === run && x.walking)) {
        legs.walkers.push(`CONTROL: the walking run ${run} handed no walker in flight`);
    }
}

process.stdout.write(JSON.stringify({ legs, printed }));
