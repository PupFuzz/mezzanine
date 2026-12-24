/**
 * The probe `Tests\Feature\Floor\TheWindowsCarryTheSkyAndTheSunTest` reads what the floor's windows show and let in
 * through (`docs/design/FLOOR.md` § 10.4's sky bullet, § 10.6 item 3, § 12's *Window stars*, *Floor sunlight* and *Floor
 * 3-D sunlight* rows). argv[2] is the client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin
 * carries `{ "scenes": [ { "run", "i", "scene" } ] }` — scenes the harness's floor screen drew — and stdout is
 * `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `stars` — over the band's widths: at night every window shows stars and no two windows of a floor the same ones, each
 *   star's centre inside the glass and off the mullion bars; exactly one window of a floor shows a moon, no star behind it;
 *   and in every other phase, and unset, no window shows a mark;
 * - `sun` — over laid-out floors (open, a partition under a pane, a wall across, a nearer room, a hallway) and every drawn
 *   scene set to day: each point of every patch, followed back up the slant to the band's foot, crosses no wall and no
 *   other grid than its own, and starts under that window's glass; every pane lights an open floor, and beside a partition
 *   to its full reach; and in every other phase, and unset, there is none;
 * - `scene` — every drawn scene carries `daylight()` of its own band, grids and walls;
 * - `world` — the 3-D floor's decal lays one `sun` rect a patch, a glow no stronger than `LOOK` states, its corners where
 *   the 2-D figure's are; `ground-shade.js` hands the shader each patch's own box, and every other rect the floor's; and
 *   the decal is drawn after the desks' rugs, which write no depth, so the light lies over a rug;
 * - `paint` — the 2-D painter draws each patch after its grid's picture and rugs and before anything standing on it, cut to its box,
 *   and each night mark over its window's glass and under its surround; and neither carries a motion.
 *
 * ⚠ WHAT IT DOES NOT SEE: a pixel. How the sky and the light look is an eye's.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Node } from './fake-svg-node.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = (path) => pathToFileURL(join(wire, '..', path)).href;
const THREE = js('vendor/three/three.module.js');
const host = new Node('div');

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });
globalThis.document = {
    activeElement: null,
    getElementById: (id) => (id === 'floor-drawing' ? host : null),
    createElementNS: (ns, name) => new Node(name),
    createElement: () => ({ getContext: () => ({ font: '', measureText: (t) => ({ width: String(t).length }) }) }),
};
globalThis.CSS = { escape: (s) => s };
globalThis.setInterval = () => 1;
globalThis.clearInterval = () => {};

const { SUNLIGHT, daylight, skyMarks } = await import(js('floor/window-light.js'));
const { SKY_PAINT } = await import(js('floor/floor-layout.js'));
const { backWall } = await import(js('floor/scene.js'));
const { floorWorld, UNIT } = await import(js('floor/floor-world.js'));
const { shadeRects } = await import(js('floor3d/shade-rects.js'));
const { floorRugs, groundShade } = await import(js('floor3d/ground-shade.js'));
const { LOOK } = await import(js('floor3d/look.js'));
const { createPainter } = await import(js('floor/painter.js'));

const EPS = 1e-6;
const legs = { stars: [], sun: [], scene: [], world: [], paint: [] };
const printed = { stars: 0, patches: {}, world: 0, paint: 0 };
const phases = [...Object.keys(SKY_PAINT).filter((p) => p !== 'unset'), null];
const room = (sky) => (sky === null ? null : { sky, hour_angle_deg: 0, minute_angle_deg: 0, text: '12:00' });

// ── stars ──
/** Each closed subpath's box: a star, the moon's halo or the crescent. */
const marksOf = (d) => d.split('Z').filter((p) => p !== '').map((p) => {
    const star = p.match(/^M(\S+) (\S+)a(\S+)/);
    const [x, y] = p.match(/^M(\S+) ([\d.-]+)/).slice(1).map(Number);

    return star !== null ? { x: x + Number(star[3]), y, r: Number(star[3]) } : { x, y: Number(p.match(/Q\S+ (\S+)/)?.[1] ?? y), r: 0 };
});

for (const width of [476, 700, 1100, 1784, 2400, 4000]) {
    for (const phase of phases) {
        const { windows } = backWall({ x: 0, y: 160, width }, room(phase));
        const shown = windows.map((w, i) => skyMarks(w, phase, i, windows.length));
        const at = `${width} px, ${phase ?? 'unset'}`;

        if (phase !== 'night') {
            if (shown.flat().length > 0) legs.stars.push(`${at}: ${shown.flat().length} marks in the glass`);
            continue;
        }

        const moons = shown.map((marks) => marks.filter((m) => m.fill === '#fff3cf'));

        if (moons.filter((m) => m.length > 0).length !== 1) legs.stars.push(`${at}: ${moons.filter((m) => m.length > 0).length} windows show a moon, not one`);

        const relative = shown.map((marks, i) => {
            const w = windows[i];
            const stars = marks.filter((m) => m.fill !== '#fff3cf').flatMap((m) => marksOf(m.d));
            const halo = moons[i].length === 0 ? null : marksOf(moons[i][0].d)[0];

            printed.stars += stars.length;
            if (stars.length < Math.floor((w.w * w.h) / 1800)) legs.stars.push(`${at}: window ${i} shows ${stars.length} stars`);

            for (const s of stars) {
                if (s.x - s.r < w.x || s.x + s.r > w.x + w.w || s.y - s.r < w.y || s.y + s.r > w.y + w.h) legs.stars.push(`${at}: window ${i}'s star at ${s.x},${s.y} leaves the glass`);
                if (Math.abs(s.x - w.x - w.w / 2) < 2 + s.r || Math.abs(s.y - w.y - w.h * 0.46) < 2 + s.r) legs.stars.push(`${at}: window ${i}'s star at ${s.x},${s.y} lies under the mullion`);
                if (halo !== null && Math.hypot(s.x - halo.x, s.y - halo.y) < halo.r) legs.stars.push(`${at}: window ${i}'s star at ${s.x},${s.y} lies over the moon`);
            }

            return JSON.stringify(stars.map((s) => [Math.round(s.x - w.x), Math.round(s.y - w.y)]));
        });

        if (new Set(relative).size !== windows.length) legs.stars.push(`${at}: two windows show the same stars`);
    }
}

// ── sun ──
/** The fraction down the slant, 0 at the far edge, of each of a grid of points a patch shows. */
function* pointsOf(p) {
    for (let j = 0; j <= 30; j++) {
        const t = j / 30;
        const y = p.y0 + t * (p.y1 - p.y0);

        for (let k = 0; k <= 24; k++) {
            const s = k / 24;
            const x = p.x0 + t * p.left + s * (p.x1 - p.x0 + t * (p.right - p.left));

            if (x > p.within.x && x < p.within.x + p.within.w && y > p.within.y && y < p.within.y + p.within.h) {
                yield { x, y, t, s };
            }
        }
    }
}

function sunDefects(at, band, planes, walls) {
    const defects = [];
    const foot = band.y + band.h;
    const patches = daylight(band, planes, walls);
    const seenAt = (x, y) => planes.findLastIndex((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
    let points = 0;

    for (const p of patches) {
        for (const { x, y, t, s } of pointsOf(p)) {
            const from = p.x0 + s * (p.x1 - p.x0);

            points++;
            if (!band.windows.some((w) => from >= w.x && from <= w.x + w.w + SUNLIGHT.start)) defects.push(`${at}: light at ${Math.round(x)},${Math.round(y)} comes from ${Math.round(from)}, under no window`);

            for (let q = 0; q <= 40; q++) {
                const u = (q / 40) * t;
                const [ax, ay] = [from + u * (p.left + s * (p.right - p.left)), foot + EPS + (q / 40) * (y - foot - EPS)];

                if (walls.some((w) => ax > w.x + EPS && ax < w.x + w.size - EPS && ay > w.y + EPS && ay < w.y + w.size - EPS)) {
                    defects.push(`${at}: light at ${Math.round(x)},${Math.round(y)} has crossed the wall at ${Math.round(ax)},${Math.round(ay)}`);
                    break;
                }

                if (seenAt(ax, ay) !== p.plane) {
                    defects.push(`${at}: light at ${Math.round(x)},${Math.round(y)} on grid ${p.plane} has crossed grid ${seenAt(ax, ay)}`);
                    break;
                }
            }
        }
    }

    printed.patches[at] = patches.length;
    if (patches.length > 0 && points === 0) defects.push(`CONTROL: ${at}: no point of ${patches.length} patches was read`);

    return defects.slice(0, 3);
}

const T = 8;
const W = 1784;
const grid = (x, y, w, h) => ({ x, y, w, h });
const column = (x, y, n) => Array.from({ length: n }, (_, k) => ({ x, y: y + k * T, size: T }));
const row = (x, y, n) => Array.from({ length: n }, (_, k) => ({ x: x + k * T, y, size: T }));
const day = backWall({ x: 0, y: 160, width: W }, room('day'));
const pane = day.windows[1].x + 40;
const FLOORS = {
    open: [[grid(0, 160, W, 900)], []],
    'a partition under a pane': [[grid(0, 160, W, 900)], column(Math.round(pane / T) * T, 168, 60)],
    'a partition right of a window': [[grid(0, 160, W, 900)], column(Math.round((day.windows[0].x + 200) / T) * T, 168, 60)],
    'a wall across': [[grid(0, 160, W, 900)], row(0, 160 + 8 * T, W / T)],
    'a partition that starts below the band': [[grid(0, 160, W, 900)], column(Math.round((pane + 60) / T) * T, 160 + 6 * T, 40)],
    'a hallway with rooms below it': [[grid(0, 160, W, 96), grid(0, 256, W / 2, 600), grid(W / 2, 256, W / 2, 600)], []],
    'a hallway past its last room': [[grid(0, 160, W, 96), grid(0, 256, W / 2, 600)], []],
    'a nearer room over the deep end of the hallway': [[grid(0, 160, W, 700), grid(0, 256, W / 2, 600)], []],
    'a room over part of the hallway': [[grid(0, 160, W, 700), grid(day.windows[0].x + 30, 160, 500, 600)], []],
};

for (const [name, [planes, walls]] of Object.entries(FLOORS)) {
    legs.sun.push(...sunDefects(name, day, planes, walls));
    if (daylight(day, planes, walls).length === 0) legs.sun.push(`${name}: no light by day`);

    for (const phase of phases.filter((p) => p !== 'day')) {
        const n = daylight(backWall({ x: 0, y: 160, width: W }, room(phase)), planes, walls).length;

        if (n > 0) legs.sun.push(`${name}: ${n} patches of sunlight in ${phase ?? 'an unset sky'}`);
    }
}

if (daylight(day, ...FLOORS.open).length !== 2 * day.windows.length) legs.sun.push(`an open floor has ${daylight(day, ...FLOORS.open).length} patches for ${day.windows.length} windows of two panes`);
const reaching = (name) => daylight(day, ...FLOORS[name]).filter((p) => p.within.h >= SUNLIGHT.gap + SUNLIGHT.reach).length;

for (const name of ['a partition under a pane', 'a partition right of a window']) {
    if (reaching(name) < reaching('open')) legs.sun.push(`${name}: ${reaching(name)} patches reach their full depth, ${reaching('open')} on an open floor, with no wall across their way`);
}

if (daylight(null, [], []).length !== 0) legs.sun.push('a floor with no band is lit');
if (scenes.length === 0) legs.scene.push('CONTROL: no scene was read');

const byDay = scenes.map(({ run, scene }) => {
    const band = { ...scene.band, windows: scene.band.windows.map((w) => ({ ...w, sky: 'day' })) };

    legs.sun.push(...sunDefects(run, band, scene.planes, scene.walls));
    if (scene.band.windows[0]?.sky !== 'day') legs.scene.push(`CONTROL: [${run}] was not drawn by day — what it carries was not read`);
    if (JSON.stringify(scene.daylight) !== JSON.stringify(daylight(scene.band, scene.planes, scene.walls))) legs.scene.push(`[${run}] the scene's daylight is not its own band's, grids' and walls'`);

    // The scene as its window light leaves it by day, its other members as drawn.
    return { run, scene: { ...scene, band, daylight: daylight(band, scene.planes, scene.walls) } };
});

// ── world ──
for (const { run, scene } of byDay) {
    const world = floorWorld(scene);
    const rects = shadeRects(world, [], [], [], 'day');
    const suns = rects.filter((r) => r.kind === 'sun');
    const top = scene.band.y + scene.band.h;
    const X = (px) => world.slab.box.x + (px - scene.extent.x) / UNIT;
    const Z = (px) => world.slab.box.z + (px - top) / UNIT;

    printed.world += suns.length;
    if (scene.daylight.length === 0) legs.world.push(`CONTROL: [${run}] no patch by day`);
    if (suns.length !== scene.daylight.length) legs.world.push(`[${run}] ${suns.length} sun rects for ${scene.daylight.length} patches`);
    if (floorWorld({ ...scene, daylight: [] }).daylight.length !== 0) legs.world.push(`[${run}] a world of a scene with no sunlight has some`);

    suns.forEach((r, k) => {
        const p = scene.daylight[k];
        const mid = (z) => r.x + r.shear * (z - r.z);
        const want = { far: X((p.x0 + p.x1) / 2), near: X((p.x0 + p.x1 + p.left + p.right) / 2) };

        if (r.blend !== 'glow' || r.strength !== LOOK.shade.sun.strength || r.strength > 0.1) legs.world.push(`[${run}] patch ${k} is a ${r.blend} at ${r.strength}`);
        if (Math.abs(mid(Z(p.y0)) - want.far) > 1e-4 || Math.abs(mid(Z(p.y1)) - want.near) > 1e-4) legs.world.push(`[${run}] patch ${k} runs from ${mid(Z(p.y0))} to ${mid(Z(p.y1))}, the 2-D floor's from ${want.far} to ${want.near}`);
        if (r.hw < 0 || r.hd < 0) legs.world.push(`[${run}] patch ${k} has a negative extent`);
    });

    let mesh = null;

    groundShade({ group: { add: (m) => { mesh = m; }, remove: () => {} } }).stand(rects, world.planes);
    rects.forEach((r, i) => {
        const got = Array.from(mesh.geometry.getAttribute('within')?.array.slice(4 * i, 4 * i + 4) ?? []);
        const P = scene.daylight[suns.indexOf(r)]?.within;
        const box = P === undefined
            ? [Math.min(...world.planes.map((p) => p.at.x)), Math.min(...world.planes.map((p) => p.at.z)), Math.max(...world.planes.map((p) => p.at.x + p.w)), Math.max(...world.planes.map((p) => p.at.z + p.d))]
            : [X(P.x), Z(P.y), X(P.x + P.w), Z(P.y + P.h)];

        if (got.length !== 4 || got.some((v, n) => Math.abs(v - box[n]) > 1e-4)) legs.world.push(`[${run}] the ${r.kind} rect ${i} is drawn within ${JSON.stringify(got)}, not ${JSON.stringify(box)}`);
    });

    // the light lies over a rug: the decal's draw comes after the rugs', and a rug hides nothing drawn after it
    const rugs = [];

    floorRugs({ document, group: { add: (m) => rugs.push(m), remove: () => {} }, maxTexture: 4096, art: () => ({ themes: {} }), wake() {}, failed() {} }).stand(world.rugs);
    if (rugs.length === 0) legs.world.push(`CONTROL: [${run}] no rug lies on the 3-D floor — the draw order was not read`);
    if (rugs.some((r) => r.renderOrder >= mesh.renderOrder || r.material.depthWrite)) legs.world.push(`[${run}] a rug is drawn at ${rugs.map((r) => r.renderOrder)}, writing depth ${rugs.map((r) => r.material.depthWrite)}, not under the sunlight's ${mesh.renderOrder}`);

    // the shear reaches the instance: its third column carries it across
    for (const r of suns) {
        const e = mesh.instanceMatrix.array.slice(16 * rects.indexOf(r), 16 * rects.indexOf(r) + 16);

        if (Math.abs(e[8] - r.shear) > 1e-6 || Math.abs(e[10] - 1) > 1e-6) legs.world.push(`[${run}] a patch's instance slants ${e[8]}, not ${r.shear}`);
    }
}

// ── paint ──
const theme = Object.fromEntries(['band', 'windowSurround', 'elevatorSurround', 'clockCase', 'plane', 'rug', 'scenery', 'chair', 'desk', 'monitorFrame', 'deskProps', 'sideTable'].map((fn) => [fn, () => `<svg xmlns="http://www.w3.org/2000/svg"><title>${fn}</title></svg>`]));
const nodes = (n = host, out = []) => { out.push(n); n.children.forEach((c) => nodes(c, out)); return out; };
const kindOf = (n) => (n.name === 'image' ? decodeURIComponent(String(n.getAttribute('href'))).match(/<title>(\w+)/)?.[1] : n.getAttribute?.('class')?.split(' ')[0]) ?? null;
const paint = (scene) => {
    createPainter({ characters: null, themes: { [scene.band_docs.theme]: theme }, failed() {}, select() {} })
        .paint({ ...scene, desks: [], effects: [], decorative: [], strip: null, doors: [], restroom_doors: [], loop_fps: 4 }, { bounds: null });

    return nodes().map((n) => ({ kind: kindOf(n), n }));
};

for (const { run, scene } of byDay) {
    const drawn = paint(scene);
    const order = drawn.map((d) => d.kind).filter((k) => ['plane', 'rug', 'scenery', 'sunlight'].includes(k) && k !== null);
    const lit = drawn.filter((d) => d.kind === 'sunlight');

    printed.paint += lit.length;
    if (lit.length !== scene.daylight.length || lit.length === 0) legs.paint.push(`[${run}] ${lit.length} patches painted for ${scene.daylight.length}`);
    if (!order.includes('scenery')) legs.paint.push(`CONTROL: [${run}] nothing stands on the floor — the order was not read`);
    if (scene.planes.length === 1 && order.lastIndexOf('sunlight') > order.indexOf('scenery')) legs.paint.push(`[${run}] sunlight is painted over what stands on the floor (${order.slice(0, 8).join(', ')})`);
    // each grid paints its own picture, rugs, sunlight and scenery before the next grid's: the order is read grid by grid
    const grids = order.join(' ').split('plane').map((g) => g.trim().split(' '));

    if (!grids.some((g) => g.includes('rug') && g.includes('sunlight'))) legs.paint.push(`CONTROL: [${run}] no grid has both a rug and sunlight — their order was not read`);
    if (grids.some((g) => g.includes('sunlight') && g.lastIndexOf('rug') > g.indexOf('sunlight'))) legs.paint.push(`[${run}] sunlight is painted under a rug (${order.slice(0, 12).join(', ')})`);
    if (order.indexOf('sunlight') < order.indexOf('plane')) legs.paint.push(`[${run}] sunlight is painted under the floor`);

    lit.forEach(({ n }, k) => {
        const r = scene.daylight[k].within;

        if ([['x', r.x], ['y', r.y], ['width', r.w], ['height', r.h]].some(([a, v]) => Number(n.getAttribute(a)) !== v)) legs.paint.push(`[${run}] patch ${k} is not cut to the floor it is seen within`);
    });

    const night = paint({ ...scene, band: { ...scene.band, windows: scene.band.windows.map((w) => ({ ...w, sky: 'night' })) }, daylight: [] });
    const sky = night.map((d) => d.kind).filter((k) => ['window', 'night-sky', 'windowSurround'].includes(k)).join(' ');

    if (!/^(window (night-sky )+windowSurround ?)+$/.test(sky)) legs.paint.push(`[${run}] at night a window is painted ${sky.slice(0, 120)}`);
    if ([...drawn, ...night].some(({ kind, n }) => ['sunlight', 'night-sky'].includes(kind) && (n.getAttribute('style') !== null || n.children.some((c) => c.name.startsWith('animate'))))) legs.paint.push(`[${run}] the sky or the sunlight carries a motion`);
}

process.stdout.write(JSON.stringify({ legs, printed }));
