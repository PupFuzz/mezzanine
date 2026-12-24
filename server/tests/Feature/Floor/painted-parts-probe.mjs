/**
 * EVERY PART OF THE 3-D FLOOR WEARS ITS OWN COLOUR — the probe `ThePartsOfTheThreeDFloorWearTheirColoursTest` reads the
 * merged geometries' vertex colours through. argv[2] is the client's `wire/` directory (the shipped one or a MUTATED COPY
 * of the tree); stdin carries `{ "scenes": [{ run, scene }, …] }` — scenes the harness's floor screen drew — and stdout is
 * `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `helper` — `floor3d/part-geometry.js`'s `paintVertices()` over an indexed ball: the same geometry returned, its index
 *   and position as they were, `color` beside its position and normal and nothing else, every vertex the colour given;
 * - `furniture` — over every drawn scene, the vertex-coloured meshes `floor3d/furniture.js` stands wear, between them, the
 *   colours of the house theme's part lists for what the scene places and no other;
 * - `creature` — a seat's body from `floor3d/creature-paint.js` wears its parts' colours in the part list's order and then
 *   the face patch's white, and the face patch samples an area of the atlas, not one point;
 * - `bird` — the bird `floor3d/transient-paint.js` draws, either wing, wears the 2-D palette's colours in its parts' order.
 *
 * ⚠ WHAT IT DOES NOT SEE: which furniture part wears which of the scene's colours, an intern's laptop or a snack prop, and
 * pixels — those are `tools/design/floor3d.browser.mjs`'s pictures and an eye's.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { furnitureKit, standFurniture, wireThree } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = wireThree(wire);
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

// A creature's face and paint are rasterised onto canvases; here there is no raster to draw, and nothing reads one.
globalThis.Image = class { async decode() {} };
URL.createObjectURL = () => 'blob:probe';
URL.revokeObjectURL = () => {};
const surface = { clearRect() {}, drawImage() {}, fillRect() {} };
const document = { createElement: () => ({ width: 1, height: 1, getContext: () => surface }) };

const { Color, Group, SphereGeometry } = await import(js('vendor/three/three.module.js'));
const { paintVertices } = await import(js('floor3d/part-geometry.js'));
const { createCreature } = await import(js('floor3d/creature-paint.js'));
const { floorTransients } = await import(js('floor3d/transient-paint.js'));
const { dressingOf, inputsOf, placementsOf } = await import(js('floor3d/furniture-placements.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { PALETTE } = await import(js('floor/bird.js'));
const C = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);
const { KITMAP, HOUSE } = await furnitureKit();

const legs = { helper: [], furniture: [], creature: [], bird: [] };
const printed = {};

const hex = (colour) => `#${new Color(colour).getHexString()}`;
/** The colours of `geometry`'s vertices from `start` to `end`, a run of one colour named once. */
const worn = (geometry, start = 0, end = geometry.getAttribute('position').count) => {
    const colours = geometry.getAttribute('color');
    const runs = [];

    for (let i = start; i < end; i++) {
        const c = `#${new Color().fromBufferAttribute(colours, i).getHexString()}`;

        if (runs.at(-1) !== c) runs.push(c);
    }

    return runs;
};
/** `colours` as `worn()` names them: neighbours of one colour are one run. */
const runsOf = (colours) => colours.map(hex).filter((c, i, all) => c !== all[i - 1]);
const differ = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

// ── helper ──
const ball = new SphereGeometry(1, 8, 6);
const [index, position] = [ball.index, [...ball.getAttribute('position').array]];
const painted = paintVertices(ball, '#336699');

if (painted !== ball || painted.index !== index || differ([...painted.getAttribute('position').array], position)) legs.helper.push('the geometry painted is not the one handed in, its index and position as they were');
if (differ(Object.keys(painted.attributes).sort(), ['color', 'normal', 'position'])) legs.helper.push(`the painted geometry carries [${Object.keys(painted.attributes)}] — not its position, its normal and its colour alone`);
if (differ(worn(painted), ['#336699'])) legs.helper.push(`the vertices painted #336699 wear [${worn(painted)}]`);

// ── furniture ──
for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const dressings = new Map(KITMAP.DRESSED.map((kind) => [dressingOf(kind), kind]));
    const wanted = new Set([...placementsOf(world, KITMAP.DRESSED, HOUSE.dressing3d)].flatMap(([kind, placements]) => placements.flatMap((p) => {
        if (KITMAP.PIECE3D.includes(kind)) return HOUSE.piece3d(kind, inputsOf(p));

        return dressings.has(kind) ? HOUSE.dressing3d(dressings.get(kind), inputsOf(p)).parts : [];
    })).map((part) => hex(part.colour)));
    const { furniture, group, complete } = await standFurniture(wire, world);
    const got = new Set(group.children.filter((m) => m.material.vertexColors).flatMap((m) => worn(m.geometry)));

    printed[run] = { colours: wanted.size };
    if (!complete || wanted.size < 2) legs.furniture.push(`CONTROL: [${run}] a kit file never answered, or the scene places no first-party piece of two colours`);
    if (differ([...got].sort(), [...wanted].sort())) legs.furniture.push(`[${run}] the first-party furniture wears [${[...got].sort()}] — not its part lists' [${[...wanted].sort()}]`);

    furniture.dispose();
}

if (scenes.length === 0) legs.furniture.push('CONTROL: no scene was read');

// ── creature ──
for (const species of ['fox', 'watermelon']) {
    const creature = await createCreature(document, C, 'seat', { species });
    const { geometry } = creature.mesh;
    const { start, count } = creature.facePatch;
    const want = runsOf(creature.parts.parts.filter((p) => p.prop === undefined && !p.laptop).map((p) => p.colour));
    const uv = geometry.getAttribute('uv');
    const across = Array.from({ length: count }, (_, i) => uv.getX(start + i));

    printed[species] = { runs: want.length };
    if (want.length < 2) legs.creature.push(`CONTROL: a ${species}'s parts are of one colour`);
    if (differ(worn(geometry, 0, start), want)) legs.creature.push(`a ${species}'s body wears [${worn(geometry, 0, start)}] — not its parts' [${want}]`);
    if (differ(worn(geometry, start, start + count), ['#ffffff'])) legs.creature.push(`a ${species}'s face patch is tinted [${worn(geometry, start, start + count)}] — not white`);
    if (!(Math.max(...across) > Math.min(...across))) legs.creature.push(`a ${species}'s face patch samples one column of the atlas — its face is not drawn on it`);

    creature.dispose();
}

// ── bird ──
const group = new Group();
const transients = floorTransients({ group });
const ring = { frames: 2, reach_frames: 1, fade_frames: 1, frame_interval_ms: 100 };
const bird = runsOf(['bird_body', 'bird_belly', 'bird_body', 'bird_body', 'bird_body', 'beak'].map((name) => PALETTE[name]));
const shown = new Set();

transients.paint({ effects: [{ kind: 'ring', at: { x: 0, z: 0 }, perch: { x: 0, y: 0, z: 0 }, radius: 1, effect: ring }] }, 0);

// the ring's singing bird flaps a wing position a frame, and is the first mesh drawn
for (const at of [0, ring.frame_interval_ms]) {
    transients.place(at);
    const { geometry } = group.children[0];

    shown.add(geometry);
    if (differ(worn(geometry), bird)) legs.bird.push(`the bird at ${at} ms wears [${worn(geometry)}] — not [${bird}]`);
}

if (shown.size !== 2) legs.bird.push('CONTROL: the bird did not flap — one wing position was read twice');

process.stdout.write(JSON.stringify({ legs, printed }));
