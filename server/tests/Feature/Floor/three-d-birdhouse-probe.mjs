/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorDrawsTheBirdhouseTest` reads the 3-D floor's birdhouse through: the picture
 * `floor3d/room-paint.js` paints on the back wall, on a canvas that records what is painted on it. argv[2] is the client's
 * `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes": [ … ] }` — scenes the
 * harness's floor screen drew, each with a mail bird between a desk and the birdhouse — and stdout is
 * `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs, each over every scene at a texture as large as the wall and at one scaled down under the GPU's cap:
 * - `drawn` — every shape of `birdhouseShapes()` is painted on the wall, at its place, in its order and its colours, over
 *   every theme document, with the theme's documents and with none (§ 9 F14's flat fill);
 * - `sky` — the hole is painted top to bottom with `SKY_PAINT`'s colours for every phase, and unset; and a wall whose sky
 *   changes is painted again;
 * - `birds` — where the wall's mesh stands, the peg's tip is under the feet of the bird on its ledge, and the hole's
 *   centre is where the shrunken bird's body vanishes.
 *
 * ⚠ WHAT IT DOES NOT SEE: a pixel, or the page's own canvas.
 */

import { readFileSync } from 'node:fs';
import { furnitureKit, inertPage, wireThree } from './stood-furniture.mjs';

const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = wireThree(process.argv[2]);
const { Group } = await import(js('vendor/three/three.module.js'));
const { floorRoom } = await import(js('floor3d/room-paint.js'));
const { wallPaint } = await import(js('floor3d/look.js'));
const { FOOT_Y, birdhouseShapes } = await import(js('floor/bird.js'));
const { SKY_PAINT } = await import(js('floor/floor-layout.js'));
const { UNIT, birdAt, floorWorld } = await import(js('floor/floor-world.js'));
const { HOUSE } = await furnitureKit();

const legs = { drawn: [], sky: [], birds: [] };
const printed = {};

// ── a canvas that records ──
globalThis.Image = class { decode() { return Promise.resolve(); } };
globalThis.Path2D = class {
    constructor(d) { this.path = { d }; }

    roundRect(x, y, w, h, r) { this.path = { rect: [x, y, w, h, r] }; }

    arc(x, y, r) { this.path = { circle: [x, y, r] }; }
};

/** A canvas whose context records each document, filled path and stroked path with where the context's transform put it. */
function recorder() {
    const canvas = inertPage.createElement('canvas');
    const ops = [];
    const saved = [];
    const at = { k: 1, x: 0, y: 0 };
    const pen = {};
    const record = (op, path) => ops.push({ op, ...path?.path, fill: pen.fillStyle, stroke: pen.strokeStyle, width: pen.lineWidth, at: { ...at } });
    const methods = {
        save: () => saved.push({ ...at }),
        restore: () => Object.assign(at, saved.pop()),
        scale: (k) => { at.k *= k; },
        translate: (x, y) => { at.x += x * at.k; at.y += y * at.k; },
        drawImage: () => record('document'),
        fill: (path) => record('fill', path),
        stroke: (path) => record('stroke', path),
        createLinearGradient: (x0, y0, x1, y1) => {
            const stops = [];

            return { line: [x0, y0, x1, y1], stops, addColorStop: (offset, colour) => stops.push([offset, colour]) };
        },
    };
    const inert = canvas.getContext('2d');
    const context = new Proxy({}, { get: (_, name) => methods[name] ?? inert[name], set: (_, name, value) => { pen[name] = value; return true; } });

    return Object.assign(canvas, { ops, getContext: () => context });
}

/** A room that paints `scene`s on recording canvases, and its back wall's `{ canvas, mesh }` once it is painted. */
function wallOf(maxTextureSize) {
    const group = new Group();
    const room = floorRoom({
        document: { ...inertPage, createElement: (name) => (name === 'canvas' ? recorder() : inertPage.createElement(name)) },
        renderer: { capabilities: { maxTextureSize } },
        cssColour: () => '#808080',
        reduce: true,
        wake() {},
        failed: (ids) => legs.drawn.push(`CONTROL: the room could not draw ${ids}`),
        room: group,
        walls: new Group(),
        art: () => ({ themes: { studio: HOUSE } }),
        cabPalette: () => null,
        ride: () => null,
    });

    return async (scene) => {
        const world = floorWorld(scene);

        room.paint(world, scene, wallPaint(HOUSE.PALETTE, '#000000'), 0);
        await new Promise((resolve) => setTimeout(resolve, 50));

        // the wall is the one picture standing upright at the band's place
        const mesh = group.children.find((m) => m.material?.map && m.rotation.x === 0 && m.position.x === world.band.x && m.position.z === world.band.z);

        return { mesh, canvas: mesh?.material.map.image, world };
    };
}

const withSky = (scene, sky) => ({
    ...scene,
    band: { ...scene.band, windows: scene.band.windows.map((w) => ({ ...w, sky })), portal: { ...scene.band.portal, sky } },
});
/** What a shape of `birdhouseShapes()` is as a recorded path. */
const pathOf = ([tag, a]) => (tag === 'rect' ? { rect: [a.x, a.y, a.width, a.height, a.rx] } : tag === 'circle' ? { circle: [a.cx, a.cy, a.r] } : { d: a.d });
const same = (op, want) => Object.entries(want).every(([k, v]) => JSON.stringify(op[k]) === JSON.stringify(v));
const near = (a, b, by = 1e-6) => Math.abs(a - b) < by;
/** The operations that paint `shape`, by kind, with their places in the picture's order. */
const paintsOf = (ops, shape) => ops.map((op, i) => ({ ...op, i })).filter((op) => op.op !== 'document' && same(op, pathOf(shape)));
const isHole = ([, a]) => a.class !== undefined;

function drawnDefects(at, canvas, scene) {
    const { band } = scene;
    const k = canvas.width / band.w;
    const shapes = birdhouseShapes(band.portal, band.portal.sky);
    const defects = [];
    let last = canvas.ops.findLastIndex((op) => op.op === 'document');

    for (const shape of shapes) {
        const [tag, a] = shape;
        const paints = paintsOf(canvas.ops, shape);
        const fill = paints.find((p) => p.op === 'fill');
        const stroke = paints.find((p) => p.op === 'stroke');
        const what = `${at}: the birdhouse's ${tag} ${JSON.stringify(pathOf(shape))}`;

        if (paints.length === 0) {
            defects.push(`${what} is not painted`);
            continue;
        }

        if (a.fill !== undefined && fill?.fill !== a.fill) defects.push(`${what} is filled ${fill?.fill}, not ${a.fill}`);
        if (stroke?.stroke !== a.stroke || stroke.width !== a['stroke-width']) defects.push(`${what} is edged ${stroke?.width} px ${stroke?.stroke}, not ${a['stroke-width']} px ${a.stroke}`);
        if (paints.some((p) => p.i <= last)) defects.push(`${what} is painted under what it stands over`);
        if (paints.some((p) => !near(p.at.k, k) || !near(p.at.x, -band.x * k) || !near(p.at.y, -band.y * k))) defects.push(`${what} is painted off its place: ${JSON.stringify(paints[0].at)}`);
        last = Math.max(last, ...paints.map((p) => p.i));
    }

    return defects;
}

function skyDefects(at, canvas, { band: { portal } }, phase) {
    const sky = SKY_PAINT[phase ?? 'unset'];
    const hole = paintsOf(canvas.ops, birdhouseShapes(portal, phase).find(isHole)).find((p) => p.op === 'fill')?.fill;
    const { mouth } = portal;

    if (hole === undefined) return [`${at}: no hole is filled`];
    if (JSON.stringify(hole.stops) !== JSON.stringify([[0, sky.top], [1, sky.bot]])) return [`${at}: the hole is painted ${JSON.stringify(hole.stops ?? hole)}, not ${sky.top} to ${sky.bot}`];
    if (!near(hole.line[1], mouth.y - mouth.r) || !near(hole.line[3], mouth.y + mouth.r)) return [`${at}: the hole's sky runs from ${hole.line[1]} to ${hole.line[3]}, not over the hole`];

    return [];
}

/** The defects of where the birds of `world` meet the birdhouse painted on `canvas`, `mesh` the wall it is on. */
function birdDefects(at, canvas, mesh, world, { band: { portal } }) {
    const { width, height } = mesh.geometry.parameters;
    /** A painted point as the world has it: through the picture's transform, and the picture over its mesh. */
    const inWorld = (p, x, y) => ({
        x: mesh.position.x + ((p.at.x + x * p.at.k) / canvas.width) * width,
        y: mesh.position.y + (1 - (p.at.y + y * p.at.k) / canvas.height) * height,
    });
    const shapes = birdhouseShapes(portal, portal.sky);
    const hole = paintsOf(canvas.ops, shapes.find(isHole))[0];
    const peg = paintsOf(canvas.ops, shapes.at(-1))[0];
    const birds = world.effects.filter((fx) => fx.kind === 'bird' && fx.ledge !== null);
    const defects = birds.length === 0 ? [`CONTROL: ${at}: no bird flies to or from the birdhouse`] : [];

    if (hole === undefined || peg === undefined) return [...defects, `${at}: no birdhouse is painted where the birds land`];

    const tip = inWorld(peg, ...peg.d.match(/L (\S+) (\S+)$/).slice(1).map(Number));
    const mouth = inWorld(hole, hole.circle[0], hole.circle[1]);
    // the texture's whole-pixel size rounds the wall's height by less than one of its pixels
    const by = height / canvas.height;

    for (const bird of birds) {
        const { perch, wait_frames, frame_interval_ms } = bird.effect;
        const placed = (frame) => birdAt(bird, (wait_frames + frame) * frame_interval_ms);
        const stands = placed(perch.dwell_start + perch.dwell_frames / 2);
        // in the hole as its hop in ends, or as its hop out starts
        const inside = placed(perch.hop_start + (perch.hop === 'in' ? perch.hop_frames - 1e-6 : 0));

        if (stands?.phase !== 'perch' || inside?.phase !== 'hop') {
            defects.push(`CONTROL: ${at}: the ${bird.effect.leg} bird neither stands nor hops when it was read`);
            continue;
        }

        const feet = stands.y - FOOT_Y / UNIT;

        if (!near(stands.x, tip.x, by) || !near(feet, tip.y, by)) defects.push(`${at}: the ${bird.effect.leg} bird stands at ${stands.x.toFixed(3)},${feet.toFixed(3)}, the peg's tip is at ${tip.x.toFixed(3)},${tip.y.toFixed(3)}`);
        if (!near(inside.x, mouth.x, by) || !near(inside.y, mouth.y, by)) defects.push(`${at}: the ${bird.effect.leg} bird vanishes at ${inside.x.toFixed(3)},${inside.y.toFixed(3)}, the hole is at ${mouth.x.toFixed(3)},${mouth.y.toFixed(3)}`);
    }

    return defects;
}

if (scenes.length === 0) legs.drawn.push('CONTROL: no scene was read');

for (const { run, i, scene } of scenes) {
    for (const cap of [4096, 512]) {
        const paint = wallOf(cap);
        const at = `[${run} ${i}] ${cap} px`;
        const { mesh, canvas, world } = await paint(scene);

        if (mesh === undefined) {
            legs.drawn.push(`CONTROL: ${at}: no back wall stands`);
            continue;
        }

        if (cap < scene.band.w !== canvas.width < scene.band.w) legs.drawn.push(`CONTROL: ${at}: the wall is ${canvas.width} px wide for ${scene.band.w}`);
        if (!canvas.ops.some((op) => op.op === 'document')) legs.drawn.push(`CONTROL: ${at}: no theme document is painted on the wall`);
        printed[at] = canvas.ops.length;
        legs.drawn.push(...drawnDefects(at, canvas, scene));
        legs.birds.push(...birdDefects(at, canvas, mesh, world, scene));

        const bare = { ...scene, band_docs: null };

        legs.drawn.push(...drawnDefects(`${at}, no documents`, (await paint(bare)).canvas, bare));

        for (const phase of [...Object.keys(SKY_PAINT).filter((p) => p !== 'unset'), null]) {
            const under = withSky(scene, phase);

            legs.sky.push(...skyDefects(`${at}, ${phase ?? 'unset'}`, (await paint(under)).canvas, under, phase));
        }
    }
}

process.stdout.write(JSON.stringify({ legs, printed }));
