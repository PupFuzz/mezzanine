/**
 * card#15102 — A SEATED CHARACTER IS CLEAR OF ITS FURNITURE, AND ITS FACE CLEARS ITS DESK: the probe
 * `ASeatedCharacterIsClearOfItsFurnitureTest` reads. argv[2] is the client's `wire/` directory (the shipped one or a MUTATED
 * COPY of the tree); stdin carries `{ "scenes": [ { "run", "i", "scene" } ] }`; stdout is `{ "legs": { "<leg>": [defect,
 * …] }, "printed": { … } }`.
 *
 * ⛔ IT SEATS EVERY SPECIES THE WAY THE PAGE DOES AND MEASURES WHAT THAT DRAWS. For each scene's desks with a sitter, every
 * species of `SPECIES_KEYS` — and each desk's own sitter — is built by the shipped `floor3d/creature-paint.js` at the
 * sitter's height, fitted by the shipped `floor3d/seat-fit.js` and posed as `floor3d/body-paint.js` poses a sitter (the
 * fit's seated form of each pose), and its chair is stood by the shipped `floor3d/furniture-placements.js`. Its points are
 * read through Three's own skinning (`getVertexPosition()`), never through the fit's arithmetic, and held clear of its
 * furniture: the desk's box from the world's slab; its chair's from `floor/floor-world.js`'s `chairSolids()` at the
 * chair's placement, which the `chair` leg holds to the built chair as stood there; and its monitor and lamp from their own
 * files' boxes, each fitted as `floor3d/furniture.js` fits it (`fitted()`).
 *
 * The legs:
 *   chair   — the world's `CHAIR` record is the built chair's proportions: every vertex of the model, stood by `fitted()`
 *             at a desk's own chair and at one wider and raised, is inside one of the four boxes `chairSolids()` gives for
 *             that placement (the seat, each arm, the back pad), and its cushion's top is at that placement's seat; and
 *             `ON_DESK_DEPTH` is the files'.
 *   desk    — the built desk, stood at a desk's slab, tops out at the slab's top, and its top's rim is rounded off by no
 *             more than `REST` across or down.
 *   seated  — no point of a seated body is inside its desk, its chair or its desk's monitor or lamp, in any pose it shows
 *             awake (`awakePoses()`) or asleep.
 *   rest    — a sleeper chosen to slump forward rests its head on the desk: the lowest point of its head over the desk
 *             within the fit's `REST` above the desk's top.
 *   empty   — a chair nobody sits on (a stale or offline desk's) stands behind its own desk, facing it, its front between
 *             the desk's back edge and the sitter's line.
 *   face    — awake, every point of a sitter's face (the eyes, brows, blush and mouth: the ellipse inscribed in
 *             `faceBox()`'s rectangle, `facePatch()`) stands above its desk's top, and its line to the camera crosses no desk, monitor or lamp — from
 *             the entry view, and from the desk focused and zoomed in the notches the browser leg's close views take.
 *   moved   — a floor painted again with its desk elsewhere, through the shipped `floor3d/body-paint.js`: the sitter, its
 *             chair and its lean stand as on a floor first painted there. A desk that only moved, or whose interns' couches
 *             turned, has its body's points read no second time; one whose own chair changed is fitted again.
 *
 * ⚠ WHAT IT DOES NOT SEE: pixels — a face hidden behind another desk's sitter or behind its own body's parts, the
 * look of the lean chosen, and the furniture's triangles inside their boxes (a box is the furniture's outer bound, so a
 * point outside it is outside the furniture; a point inside it may still be in air). `tools/design/floor3d.browser.mjs`
 * and an eye own those.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const wire = process.argv[2];
const root = join(wire, '..');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');
const THREE = pathToFileURL(join(root, 'vendor', 'three', 'three.module.js')).href;

// The vendored Three's own examples import it as the bare `three` (the page's import map); here, the same file.
registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

// A creature's face and paint are rasterised onto canvases; here there is no raster to draw, and nothing reads one.
globalThis.Image = class { async decode() {} };
URL.createObjectURL = () => 'blob:probe';
URL.revokeObjectURL = () => {};
const canvasContext = { clearRect() {}, drawImage() {}, fillRect() {} };
const document = { createElement: () => ({ width: 1, height: 1, getContext: () => canvasContext }) };

const mod = (path) => import(pathToFileURL(join(root, path)).href);
const { Box3, DoubleSide, Group, Matrix4, Mesh, PerspectiveCamera, Raycaster, Vector3 } = await import(THREE);
const { GLTFLoader } = await mod('vendor/three/examples/jsm/loaders/GLTFLoader.js');
const W = await mod('floor/floor-world.js');
const { ON_DESK_DEPTH, placementsOf } = await mod('floor3d/furniture-placements.js');
const { builtModel, fitted } = await mod('floor3d/furniture.js');
const { createCreature } = await mod('floor3d/creature-paint.js');
const { REST, awakePoses, seatFit } = await mod('floor3d/seat-fit.js');
const { floorBodies } = await mod('floor3d/body-paint.js');
const { limits } = await mod('floor3d/view-limits.js');
const { HOME_POLAR, orbitCamera } = await mod('floor3d/camera-frame.js');
const { ZOOM_STEP } = await mod('wire/camera.js');
const { FILES, MODELS } = await import(pathToFileURL(join(KIT, 'map.js')).href);
const C = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);

const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const legs = { chair: [], desk: [], seated: [], rest: [], face: [], empty: [], moved: [] };
const printed = { bodies: 0, poses: 0, points: 0, faces: 0, sightlines: 0, empty: 0, moves: 0, fits: 0, lean: {}, rests: {} };
const EPS = 1e-4;
/** The browser leg's stage, CSS px, and the zoom notches its close views take from the entry (`closeUp()`). */
const STAGE = Object.freeze({ width: 1280, height: 800 });
const NOTCHES = Object.freeze([7, 9]);
/** The face's sample grid, points along each side of its rectangle. */
const GRID = 7;

/** A kit file, loaded as `floor3d/furniture.js` loads it, and its box. */
async function kit(file) {
    const b = readFileSync(join(KIT, file));
    const gltf = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');

    gltf.scene.updateMatrixWorld(true);

    return { scene: gltf.scene, box: new Box3().setFromObject(gltf.scene) };
}

/** A placement's world box: its file's box corners through `fitted()`. */
const placedBox = (box, p) => {
    const m = fitted(box, p);
    const out = new Box3();

    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.expandByPoint(new Vector3(x, y, z).applyMatrix4(m));

    return out;
};

const inside = (b, p) => p.x > b.min.x + EPS && p.x < b.max.x - EPS && p.y > b.min.y + EPS && p.y < b.max.y - EPS && p.z > b.min.z + EPS && p.z < b.max.z - EPS;

/** Whether the segment `a`→`b` crosses the box `{ min, max }` (the slab test). */
function crosses(box, a, b) {
    let [t0, t1] = [0, 1];

    for (const k of ['x', 'y', 'z']) {
        const d = b[k] - a[k];

        if (Math.abs(d) < 1e-12) {
            if (a[k] <= box.min[k] || a[k] >= box.max[k]) {
                return false;
            }
            continue;
        }

        const [u, v] = [(box.min[k] - a[k]) / d, (box.max[k] - a[k]) / d].sort((p, q) => p - q);

        [t0, t1] = [Math.max(t0, u), Math.min(t1, v)];

        if (t0 >= t1) {
            return false;
        }
    }

    return true;
}

/** Every vertex of a built model (`builtModel()`) stood at placement `p` as `floor3d/furniture.js` stands it: `{ material, v }` each. */
function stoodVertices({ primitives, box }, p) {
    const m = fitted(box, p);

    return primitives.flatMap(({ geometry, material }) => {
        const position = geometry.getAttribute('position');

        return Array.from({ length: position.count }, (_, i) => ({ material, v: new Vector3().fromBufferAttribute(position, i).applyMatrix4(m) }));
    });
}

// ── chair: the record is the built chair's proportions; desk: the built desk fills its slab ──
{
    const [desk] = W.floorWorld(scenes[0].scene).desks.filter((d) => d.chair !== null && !d.placeholder);
    const own = desk.chair;
    const half = (own.w / 2) * (1 - (2 * W.CHAIR.arm.w) / W.CHAIR.w);
    const chair = builtModel(MODELS.chair);

    // stretched as the floor stretches it: at the desk's own chair, and 1.8 times as wide with its seat a tenth higher
    for (const [name, p] of [['at a desk\'s own chair', own], ['wider and raised', W.chairAt(0, 0, 1.8 * half, 1.1 * W.SEAT_Y_U)]]) {
        const boxes = W.chairSolids(p);
        const solids = Object.values(boxes).map(({ min, max }) => new Box3(new Vector3().copy(min), new Vector3().copy(max)).expandByScalar(EPS));
        const vertices = stoodVertices(chair, p);
        const outside = vertices.filter(({ v }) => !solids.some((b) => b.containsPoint(v))).length;
        // the cushion's highest point, under the back pad's foot
        const top = Math.max(...vertices.filter(({ material, v }) => material === 'cushion' && v.y < boxes.back.min.y - EPS).map(({ v }) => v.y));

        printed.chairVertices = vertices.length;

        if (vertices.length === 0 || outside > 0) {
            legs.chair.push(`${outside} of ${vertices.length} vertices of the built chair, stood ${name}, lie outside the seat, arms and back pad chairSolids() gives`);
        }

        if (!(Math.abs(top - boxes.seat.max.y) <= EPS)) {
            legs.chair.push(`the built chair, stood ${name}, has its cushion's top at ${top.toFixed(4)} — its sitter's seat is at ${boxes.seat.max.y.toFixed(4)}`);
        }
    }

    const { slab } = desk;
    const vertices = stoodVertices(builtModel(MODELS.desk), placementsOf({ pieces: [], desks: [desk] }, [], null).get('desk')[0]).map(({ v }) => v);
    const top = Math.max(...vertices.map((v) => v.y));
    const flat = vertices.filter((v) => v.y > top - EPS);
    const reach = (of, k) => Math.max(...of.map((v) => v[k]));
    // at each of two sides: how far in from the slab's edge the flat top ends, and how far down the full width begins
    const rims = [['x', slab.right], ['z', slab.front]].flatMap(([k, edge]) => [edge - reach(flat, k), top - reach(vertices.filter((v) => v[k] > edge - EPS), 'y')]);

    printed.deskRim = Math.max(...rims);

    if (Math.abs(top - slab.top) > EPS) {
        legs.desk.push(`the built desk's highest point is ${top.toFixed(4)} — its slab's top is ${slab.top}`);
    }

    if (!(printed.deskRim <= REST + EPS)) {
        legs.desk.push(`the built desk's top is rounded off ${printed.deskRim.toFixed(4)} at its rim — over the ${REST} a head resting on it may stand off`);
    }
}

const MONITOR = await kit(FILES.monitorFrame);
const LAMP = await kit(FILES.deskProps);
const DESK_ITEMS = [['monitor', 'monitorFrame', MONITOR], ['lamp', 'deskProps', LAMP]];

// ── chair (its second half): the depth the fit stands each desk-top piece at is its file's ──
for (const [, kind, file] of DESK_ITEMS) {
    const size = file.box.getSize(new Vector3());

    if (Math.abs(ON_DESK_DEPTH[kind] - size.z / size.x) > 1e-4) {
        legs.chair.push(`ON_DESK_DEPTH records ${kind} ${ON_DESK_DEPTH[kind]} deep a unit wide, ${FILES[kind]} measures ${size.z / size.x}`);
    }
}

/**
 * Whether a kit file's triangles, stood at placement `p` as `floor3d/furniture.js` stands them (`fitted()`), cross the
 * segment between two points: a ray cast from the first toward the second, its hits nearer than the second.
 */
function blocks(file, p) {
    const m = fitted(file.box, p);
    const meshes = [];

    file.scene.traverse((o) => {
        if (o.isMesh) {
            const placed = new Mesh(o.geometry, o.material);

            placed.matrixAutoUpdate = false;
            placed.matrix.multiplyMatrices(m, o.matrixWorld);
            placed.matrixWorld.copy(placed.matrix);
            placed.material = placed.material.clone();
            placed.material.side = DoubleSide;
            meshes.push(placed);
        }
    });

    const ray = new Raycaster();

    return (a, b) => {
        const d = new Vector3().subVectors(b, a);
        const far = d.length();

        ray.set(a, d.normalize());
        ray.far = far;

        return ray.intersectObjects(meshes, false).length > 0;
    };
}

/**
 * The points of a creature's face (`creature-paint.js`'s `faceGeometry()`'s surface), mesh frame, before skinning: a grid
 * over the ellipse inscribed in `faceBox()`'s rectangle — the eyes, the brows, the blush and the mouth, which that
 * rectangle is drawn round, and none of its empty corners.
 */
function facePatch(face) {
    const { box, at, radius } = face;
    const out = [];

    for (let i = 0; i < GRID; i++) {
        for (let j = 0; j < GRID; j++) {
            const [u, w] = [i / (GRID - 1) - 0.5, j / (GRID - 1) - 0.5];
            const y = at[1] + w * box.h;

            if ((2 * u) ** 2 + (2 * w) ** 2 > 1 + 1e-9) {
                continue;
            }

            if (face.flat) {
                out.push(new Vector3(at[0] + u * box.w, y, radius));
            } else {
                const t = u * Math.min(box.w / radius, 2.6);

                out.push(new Vector3(at[0] + radius * Math.sin(t), y, at[2] + radius * Math.cos(t)));
            }
        }
    }

    return out;
}

const SPECIES = C.SPECIES_KEYS;
/** Whether every species has been seated — once, at the first scene's first desk. */
let everySpecies = false;

for (const { run, i, scene } of scenes) {
    const world = W.floorWorld(scene);
    const view = limits(world.extent, STAGE, { w: C.SCENE_W, h: C.SCENE_H });
    const entry = view.entry.position;

    // the desks that draw a body on their chair (`floor3d/body-paint.js`'s: a sitter in any pose but the empty chair's)
    const seated = world.desks.filter((d) => d.sitter !== null && d.sitter.pose !== 'empty-chair' && d.chair !== null);
    const placedEmpty = placementsOf(world, [], null);

    // ── empty: a chair nobody sits on stands at its desk, facing it, pushed back no farther than the sitter's line ──
    for (const desk of world.desks.filter((d) => d.chair !== null && !seated.includes(d))) {
        const p = (placedEmpty.get('chair') ?? []).find((q) => q.desk === desk.key);
        const b = Object.values(W.chairSolids(p)).reduce((all, { min, max }) => all.expandByPoint(min).expandByPoint(max), new Box3());
        const line = desk.slab.back - (desk.slab.front - desk.slab.back) / 2;
        const where = `[${run} #${i}] ${desk.key}`;

        printed.empty++;

        if ((b.min.x + b.max.x) / 2 < desk.slab.left || (b.min.x + b.max.x) / 2 > desk.slab.right || (p.turn ?? 0) !== 0) {
            legs.empty.push(`${where}'s empty chair stands at x ${((b.min.x + b.max.x) / 2).toFixed(3)}, turned ${p.turn ?? 0} — not behind its desk (x ${desk.slab.left.toFixed(3)}…${desk.slab.right.toFixed(3)}), facing it`);
        }

        if (b.max.z > desk.slab.back + EPS || b.max.z < line - EPS) {
            legs.empty.push(`${where}'s empty chair's front is at z ${b.max.z.toFixed(3)} — not between its desk's back edge (${desk.slab.back.toFixed(3)}) and its sitter's line (${line.toFixed(3)})`);
        }
    }

    for (const [n, desk] of seated.entries()) {
        const where = `[${run} #${i}] ${desk.key}`;
        const target = { x: (desk.slab.left + desk.slab.right) / 2, y: 0, z: (desk.slab.back + desk.slab.front) / 2 };
        const entryDistance = Math.hypot(entry.x - view.entry.target.x, entry.y - view.entry.target.y, entry.z - view.entry.target.z);
        const cameras = [['the entry', entry], ...NOTCHES.map((n) => [`${n} notches in on the desk`, orbitCamera(target, HOME_POLAR, 0, Math.max(view.distance.min, entryDistance / ZOOM_STEP ** n)).position])];
        const deskBox = { min: { x: desk.slab.left, y: 0, z: desk.slab.back }, max: { x: desk.slab.right, y: desk.slab.top, z: desk.slab.front } };
        // every species at the first scene's first desk (a sitter stands at every desk alike: its line, its chair and its desk's top are
        // the desk's own, the same at each), and each desk's own sitter as the scene delivered it
        const sitters = [...(n === 0 && !everySpecies ? SPECIES.map((species) => ({ key: `seated~${species}`, species })) : []), { key: desk.key, species: desk.sitter.species }];

        everySpecies = true;

        for (const { key, species } of sitters) {
            const c = await createCreature(document, C, key, { species, height: desk.sitter.h });
            const fit = seatFit(c, C, desk);
            const placed = placementsOf(world, [], null, new Map([[desk.key, fit.chair]]));
            const at = (kind) => (placed.get(kind) ?? []).find((p) => p.desk === desk.key) ?? null;
            const chair = W.chairSolids(at('chair'));
            const solids = [
                ['its desk', deskBox],
                ['its chair\'s seat', chair.seat],
                ['its chair\'s left arm', chair.armL],
                ['its chair\'s right arm', chair.armR],
                ['its chair\'s back', chair.back],
                ...DESK_ITEMS.flatMap(([name, kind, file]) => (at(kind) === null ? [] : [[`its ${name}`, placedBox(file.box, at(kind))]])),
            ];
            // what may hide a face: the desk's box, and the monitor's and the lamp's own triangles where they stand
            const occluders = [['the desk', (a, b) => crosses(deskBox, a, b)], ...DESK_ITEMS.flatMap(([name, kind, file]) => (at(kind) === null ? [] : [[`the ${name}`, blocks(file, at(kind))]]))];
            const { mesh } = c;
            const g = mesh.geometry;
            const [first] = g.groups;
            const count = first === undefined ? g.getAttribute('position').count : first.count;
            const start = first === undefined ? 0 : first.start;
            const headBones = new Set(['head', 'featureL', 'featureR'].map((b) => C.BONES.indexOf(b)));
            const skin = g.getAttribute('skinIndex');
            const faceBone = C.BONES.indexOf(c.parts.face.bone);
            const patch = facePatch(c.parts.face);
            const v = new Vector3();

            printed.bodies++;
            printed.lean[`${species}${key === desk.key ? ` (${desk.key})` : ''}`] = `${fit.sleep.lean} ${fit.sleep.pitch}°`;

            mesh.position.set(desk.sitter.at.x, desk.sitter.at.y, desk.sitter.at.z);
            mesh.rotation.set(0, 0, 0);

            for (const pose of [...awakePoses(C), 'asleep']) {
                c.pose(fit.pose(pose));
                mesh.updateMatrixWorld(true);
                mesh.skeleton.update();
                printed.poses++;
                const hits = new Map();
                let headLow = Infinity;

                for (let k = start; k < start + count; k++) {
                    mesh.getVertexPosition(k, v);
                    mesh.localToWorld(v);
                    printed.points++;

                    for (const [name, b] of solids) {
                        if (inside(b, v)) {
                            hits.set(name, Math.max(hits.get(name) ?? 0, b.max.y - v.y));
                        }
                    }

                    if (headBones.has(skin.getX(k)) && v.z > desk.slab.back && v.x > desk.slab.left && v.x < desk.slab.right) {
                        headLow = Math.min(headLow, v.y);
                    }
                }

                for (const [name, depth] of hits) {
                    legs.seated.push(`${where}: a ${species} ${pose === 'asleep' ? `asleep (${fit.sleep.lean})` : pose} is inside ${name}, up to ${depth.toFixed(3)} below its top`);
                }

                if (pose === 'asleep' && fit.sleep.lean === 'forward') {
                    printed.rests[species] = Number.isFinite(headLow) ? +(headLow - desk.slab.top).toFixed(3) : null;

                    if (!(Number.isFinite(headLow) && headLow - desk.slab.top <= REST + EPS)) {
                        legs.rest.push(`${where}: a ${species} slumped forward stops its head ${Number.isFinite(headLow) ? `${(headLow - desk.slab.top).toFixed(3)} above its desk's top` : 'off its desk'} — not resting on it (within ${REST})`);
                    }
                }

                if (pose === 'asleep') {
                    continue;
                }

                // the face patch through the head's bone, as the skin carries it
                const boneM = new Matrix4().multiplyMatrices(mesh.skeleton.bones[faceBone].matrixWorld, mesh.skeleton.boneInverses[faceBone]).multiply(mesh.bindMatrix);
                const faults = new Set();

                for (const p0 of patch) {
                    const p = p0.clone().applyMatrix4(boneM);

                    printed.faces++;

                    if (p.y <= desk.slab.top) {
                        faults.add(`below its desk's top (${p.y.toFixed(3)} ≤ ${desk.slab.top.toFixed(3)})`);
                    }

                    for (const [view, eye] of cameras) {
                        printed.sightlines++;

                        for (const [name, hides] of occluders) {
                            if (hides(p, eye)) {
                                faults.add(`behind ${name} from ${view}`);
                            }
                        }
                    }
                }

                for (const f of faults) {
                    legs.face.push(`${where}: a ${species}'s face (${pose}) is ${f}`);
                }
            }

            c.dispose();
        }
    }
}

// ── moved: a floor painted again with its desk elsewhere, or changed, stands its sitter as a floor first painted so ──

/** The scene's desk `key` with every drawn thing of it, its rug included, moved `by` (scene px), then `edit`ed; its character stands, so no mark is drawn over it. */
const redesked = (scene, key, by, edit = (d) => d) => ({
    ...scene,
    effects: [],
    rugs: scene.rugs.map((r) => (r.key !== key ? r : { ...r, x: r.x + by.x, y: r.y + by.y })),
    desks: scene.desks.map((d) => (d.key !== key ? d : edit({
        ...d,
        box: { ...d.box, x: d.box.x + by.x, y: d.box.y + by.y },
        anchor_x: d.anchor_x + by.x,
        elements: d.elements.map((e) => ({ ...e, x: e.x + by.x, y: e.y + by.y, ...(e.kind === 'character' ? { pose: 'stand', animation: null } : {}) })),
    }))),
});

/**
 * A floor's bodies and the sitter `key` on it: `paint(scene)` paints it and answers how the sitter stands — its body's place,
 * its chair's, and its lean — with `reads`, how many times its body was posed in the world to be measured by that paint.
 */
function sitterFloor(key) {
    const creatures = new Group();
    const bodies = floorBodies({ document, creatures, marks: new Group(), wake: () => {}, art: () => ({ characters: C }), failed: (ids) => legs.moved.push(`${ids} could not be built`), now: () => 0, seated: () => {} });
    let reads = 0;

    return async (scene) => {
        // the one desk of the scene, with the rug it stands on: a scene lays a rug for a desk of its own alone
        const world = W.floorWorld({ ...scene, rugs: scene.rugs.filter((r) => r.key === key), desks: scene.desks.filter((d) => d.key === key).map((d) => ({ ...d, elements: d.elements.filter((e) => e.kind !== 'stool') })) });
        const before = reads;

        bodies.paint(world, 0);

        const deadline = Date.now() + 60_000;

        while (creatures.children.length === 0 && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 1));
        }

        const [mesh] = creatures.children;

        if (!Object.hasOwn(mesh, 'updateMatrixWorld')) {
            const real = mesh.updateMatrixWorld;

            mesh.updateMatrixWorld = function (...args) {
                reads++;

                return real.apply(this, args);
            };
        }

        const measured = reads - before;

        bodies.place(0);

        const chair = placementsOf(world, [], null, bodies.chairs()).get('chair')[0];

        return { reads: measured, stands: { body: mesh.position.toArray(), chair: [chair.at.x, chair.at.y, chair.at.z, chair.w, chair.h, chair.d], lean: bodies.inspect(new PerspectiveCamera(), STAGE).clock[0].seat } };
    };
}

{
    const { run, i, scene } = scenes[0];
    const desk = scene.desks.find((d) => d.elements.some((e) => e.kind === 'character' && e.pose !== 'empty-chair'));
    const wider = (d) => ({ ...d, elements: d.elements.map((e) => (e.kind === 'chair' ? { ...e, x: e.x - e.w / 2, w: e.w * 2 } : e)) });
    const MOVES = [
        ['moved across and back', redesked(scene, desk.key, { x: 537, y: 211 }), false],
        ['on a floor grown wider', { ...redesked(scene, desk.key, { x: 0, y: 0 }), extent: { ...scene.extent, w: scene.extent.w + 333 } }, false],
        ['moved, its interns\' couches turned', redesked(scene, desk.key, { x: -91, y: 47 }, (d) => ({ ...d, seat_facing: { x: -d.seat_facing.y, y: d.seat_facing.x } })), false],
        ['moved, its own chair wider', redesked(scene, desk.key, { x: 120, y: 0 }, wider), true],
    ];
    const paint = sitterFloor(desk.key);
    let last = (await paint(redesked(scene, desk.key, { x: 0, y: 0 }))).stands;
    const near = (a, b) => a.every((n, k) => Math.abs(n - b[k]) < 1e-5);

    for (const [name, to, changed] of MOVES) {
        const where = `[${run} #${i}] ${desk.key} ${name}`;
        const { reads, stands } = await paint(to);
        const { stands: want } = await sitterFloor(desk.key)(to);

        printed.moves++;
        printed.fits += reads > 0 ? 1 : 0;

        if (near(want.chair, last.chair)) {
            legs.moved.push(`CONTROL: ${where}: its chair belongs where it stood before — nothing moved`);
        }

        for (const part of ['body', 'chair']) {
            if (!near(stands[part], want[part])) {
                legs.moved.push(`${where}: its ${part} stands at ${JSON.stringify(stands[part])}, a floor first painted so stands it at ${JSON.stringify(want[part])}`);
            }
        }

        if (JSON.stringify(stands.lean) !== JSON.stringify(want.lean)) {
            legs.moved.push(`${where}: it sleeps ${JSON.stringify(stands.lean)}, on a floor first painted so ${JSON.stringify(want.lean)}`);
        }

        if ((reads > 0) !== changed) {
            legs.moved.push(`${where}: its body was measured ${reads} times over — it is fitted again only when its desk or chair changed`);
        }

        last = want;
    }
}

for (const [leg, n] of [['seated', printed.points], ['face', printed.sightlines], ['empty', printed.empty]]) {
    if (n === 0) {
        legs[leg].push(`CONTROL: the scenes hold nothing the ${leg} leg reads — it read nothing`);
    }
}

process.stdout.write(JSON.stringify({ legs, printed }));
