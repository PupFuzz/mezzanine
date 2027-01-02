/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorsLightNeverClipsTest` reads the 3-D floor's look through
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 14.5; `docs/design/FLOOR.md` § 12's *Floor 3-D light*, *Floor 3-D ramp*
 * and *Floor 3-D ground shade* rows; card#13033). argv[2] is the client's `wire/` directory (the shipped one or a MUTATED
 * COPY of the tree); stdin carries `{ "scenes": [ { "run", "i", "scene" } ] }` — scenes the harness's floor screen drew —
 * and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `clip` — in every phase `floor3d/look.js` names, every channel of `upFace()` is at most 1 and at least 0.75: no face
 *   clips, and the tint changes hue, never legibility;
 * - `ramp` — with `LOOK`'s sun, the ramp's values at the up, the `+z` and the `−x` normals (a top, a front, a side) are
 *   three different numbers, read as the shader samples the ramp (`rampAt()`);
 * - `runs` — `shade-rects.js`'s `wallRuns()` joins: a straight wall of n cells is one run n cells long, an L two runs,
 *   and over every drawn scene each wall cell at the floor lies in exactly one run (the runs' area is the cells');
 * - `band` — no wall cell of a drawn scene stands along the band's foot, so the band's own shade line is not doubled (and
 *   a cell planted there, in a copy of the scene, is seen);
 * - `pool` — the kind the pool lies round is the one standing kind whose built model has a lamp's shade;
 * - `furniture` — over every drawn scene, the shipped `floor3d/furniture.js` stands the world's furniture (its kit files
 *   parsed here by Three's own loader, the house theme's part lists) and `shadeRects()` lays the shade from what it
 *   stood: each furniture rect of a piece rule W stood (`plan-13033-stage2-3d-floor.md` § 15.3) lies, turned, inside that
 *   piece's obstacle rect reaching to its wall's face, and each lamp's pool is centred on a lamp's shade — so the shade
 *   follows the body the anchor, turn and plan moved, not the placement's `at`;
 * - `trim` — over every drawn scene's walls, at full height, lowered to the cut-away's foot strip (a lintel to nothing)
 *   and between: `look.js`'s `wallTrim()` draws each part proud of every face of the wall and inside what stands of it
 *   (the cap over its top), no two parts at one height, a cap on whatever stands and none on nothing, all three parts on
 *   a wall standing at full height, the cap and skirting alone on one lowered to its foot strip; and `wallPaint()` takes
 *   every part from each registry theme's palette, the cap and the skirting set off the body, one fill with no palette;
 * - `slab` — over every drawn scene, `look.js`'s `slabBox()` lies under the floor's whole slab with its top at the plane
 *   and every plane on it, and `shadeRects()` lays one drop round it — centred on it, at its foot, as large as it and
 *   fading past every edge — in a colour darker than the deepest of the stage's backdrop (the colours the shipped
 *   stylesheet's `#floor-drawing.floor3d-stage` background names), so the drop darkens the space round the room at
 *   every azimuth rather than lighting it;
 * - `walker` — `shadeRects()` lays one rect a walker, a still body's for the same height, following the walker's key and
 *   in one run straight after the still bodies'; and `floor3d/ground-shade.js`, built here over a drawn scene's rects,
 *   lies each walker's shade where `follow()` is told its body stands, hides it while the body is not drawn, leaves
 *   every other instance where it lay, and uploads only the walkers' run, only on a follow that moved one.
 *
 * ⚠ WHAT IT DOES NOT SEE: the page — that the renderer lights the scene with these figures and draws the shade over the
 * population is `tools/design/floor3d.browser.mjs`'s `look` row; how it looks is an eye's.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { standFurniture } from './stood-furniture.mjs';

const wire = process.argv[2];
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const L = await import(pathToFileURL(join(wire, '..', 'floor3d', 'look.js')).href);
const { shadeRects, wallRuns } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'shade-rects.js')).href);
const { floorWorld } = await import(pathToFileURL(join(wire, '..', 'floor', 'floor-world.js')).href);
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');
const KITMAP = await import(pathToFileURL(join(KIT, 'map.js')).href);
const { KINDS } = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'index.js')).href);
const { BUILT, MODELS } = KITMAP;
// The vendored Three's examples import it as the bare `three` (the page's import map); here, the same file.
const THREE = pathToFileURL(join(wire, '..', 'vendor', 'three', 'three.module.js')).href;

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });


const EPS = 1e-6;
const legs = { clip: [], ramp: [], runs: [], band: [], pool: [], furniture: [], slab: [], trim: [], walker: [] };
const printed = { upFace: {}, ramp: {}, runs: {}, band: {}, furniture: { rects: 0, pools: 0 }, slab: {}, trim: {}, walker: {} };

// ── clip: the up-facing face's light in every phase ──
for (const phase of Object.keys(L.LOOK.phases)) {
    const up = L.upFace(phase);

    printed.upFace[phase] = up.map((c) => Number(c.toFixed(4)));

    if (up.some((c) => c > 1 + EPS || c < 0.75)) {
        legs.clip.push(`${phase}: the up-facing face is lit at [${up.map((c) => c.toFixed(3)).join(', ')}] — not every channel within 0.75 and 1`);
    }
}

// ── ramp: a top, a front and a side on three ramp values ──
const [x, y, z] = L.sunDirection();
const faces = { up: L.rampAt(y), front: L.rampAt(z), left: L.rampAt(-x) };

printed.ramp = faces;
if (new Set(Object.values(faces)).size !== 3) {
    legs.ramp.push(`the ramp gives the top, the front and the side ${JSON.stringify(faces)} — not three different values`);
}

// ── runs: the join, on cells laid out here ──
const cell = (cx, cz) => ({ box: { x: cx * 0.1, y: 0, z: cz * 0.1, w: 0.1, h: 1, d: 0.1 } });
const n = 7;
const straight = wallRuns(Array.from({ length: n }, (_, i) => cell(i, 0)));
const column = wallRuns(Array.from({ length: n }, (_, i) => cell(0, i)));
const ell = wallRuns([...Array.from({ length: n }, (_, i) => cell(i, 0)), ...Array.from({ length: 4 }, (_, i) => cell(0, i + 1))]);

printed.runs.laid = { straight: straight.length, column: column.length, ell: ell.length };
if (straight.length !== 1 || Math.abs(straight[0].w - n * 0.1) > EPS) legs.runs.push(`a straight row of ${n} cells is ${straight.length} runs (${JSON.stringify(straight)}) — not one run ${n} cells long`);
if (column.length !== 1 || Math.abs(column[0].d - n * 0.1) > EPS) legs.runs.push(`a straight column of ${n} cells is ${column.length} runs — not one run ${n} cells deep`);
if (ell.length !== 2) legs.runs.push(`an L of ${n} cells and 4 is ${ell.length} runs — not two`);

// ── runs and band, over the drawn scenes' worlds ──
for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const floor = world.walls.filter((w) => Math.abs(w.box.y) < EPS);
    const runs = wallRuns(world.walls);
    const cells = floor.reduce((s, w) => s + w.box.w * w.box.d, 0);
    const area = runs.reduce((s, r) => s + r.w * r.d, 0);

    printed.runs[run] = { cells: floor.length, runs: runs.length };
    if (Math.abs(cells - area) > EPS) legs.runs.push(`[${run}] the runs cover ${area.toFixed(4)} square units, the wall cells at the floor ${cells.toFixed(4)} — a cell in no run or in two`);
    if (floor.length > 0 && runs.length >= floor.length) legs.runs.push(`[${run}] ${floor.length} wall cells joined into ${runs.length} runs — nothing joined`);

    if (world.band === null) {
        legs.band.push(`CONTROL: [${run}] has no band — the band's foot was not read`);
        continue;
    }

    const alongBand = (w) => w.walls.filter((c) => Math.abs(c.box.y) < EPS && c.box.z < w.band.z + c.box.d / 2);
    const along = alongBand(world);

    printed.band[run] = { z: world.band.z, along: along.length };
    if (along.length > 0) legs.band.push(`[${run}] ${along.length} wall cells stand along the band's foot — the band's shade line would double theirs`);

    // The control: a cell planted in the footprint's top row, along the band, is seen.
    const [first] = scene.walls;
    const planted = first === undefined ? null : floorWorld({ ...scene, walls: [...scene.walls, { ...first, y: scene.band.y + scene.band.h }] });

    if (planted === null || alongBand(planted).length !== 1) legs.band.push(`CONTROL: [${run}] a wall cell planted along the band's foot was not seen`);
}

if (scenes.length === 0) legs.runs.push('CONTROL: no scene was read');

// ── furniture: the shade under each body rule W stood, and each lamp's pool on its lamp ──
/** The world's furniture as the page stands it in the house theme, once every kit file it asks for has answered. */
async function stoodFurniture(world) {
    const { furniture, complete } = await standFurniture(wire, world);

    if (!complete) {
        legs.furniture.push('CONTROL: a kit file never answered — the furniture was not stood');
    }

    const footprints = furniture.footprints();

    furniture.dispose();

    return footprints;
}

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const footprints = await stoodFurniture(world);
    const rects = shadeRects(world, footprints, [], [], 'night');
    const top = scene.band === null ? scene.extent.y : scene.band.y + scene.band.h;
    const D = (scene.extent.y + scene.extent.h - top) / 100;
    // World units back to scene px — the world's frame (`floor-world.js`'s `worldOf()`), inverted.
    const px = (x) => (x + scene.extent.w / 200) * 100 + scene.extent.x;
    const py = (z) => (z + D / 2) * 100 + top;
    // Each piece rule W stood, its obstacle rect reaching to its wall's face, scene px.
    const reach = scene.scenery.filter((s) => s.against !== undefined).map((s) => ({
        kind: s.kind,
        x0: s.against === 'left' ? Math.min(s.x, s.face) : s.x,
        x1: s.against === 'right' ? Math.max(s.x + s.w, s.face) : s.x + s.w,
        y0: s.against === 'back' ? Math.min(s.y, s.face) : s.y,
        y1: s.y + s.h,
    }));
    const inRect = (q, r) => q.x >= r.x0 - EPS && q.x <= r.x1 + EPS && q.y >= r.y0 - EPS && q.y <= r.y1 + EPS;
    const corners = (r) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({
        x: px(r.x + u * r.hw * Math.cos(r.turn) + v * r.hd * Math.sin(r.turn)),
        y: py(r.z - u * r.hw * Math.sin(r.turn) + v * r.hd * Math.cos(r.turn)),
    }));
    const covered = new Set(reach.map((r) => r.kind));

    for (const r of rects.filter((q) => q.kind === 'furniture')) {
        const centre = { x: px(r.x), y: py(r.z) };
        const own = reach.filter((q) => inRect(centre, q));

        if (own.length === 0) {
            // a rect of a kind rule W stood, centred in no such piece's rect, is a shade beside its body
            const kind = footprints.find((f) => Math.abs(f.at.x - r.x) < EPS && Math.abs(f.at.z - r.z) < EPS)?.kind;

            if (covered.has(kind)) {
                legs.furniture.push(`[${run}] a ${kind}'s shade is centred at ${centre.x.toFixed(1)},${centre.y.toFixed(1)}, in no ${kind}'s obstacle rect reaching to its wall`);
            }

            continue;
        }

        printed.furniture.rects++;

        if (!own.some((q) => corners(r).every((c) => inRect(c, q)))) {
            legs.furniture.push(`[${run}] the shade centred at ${centre.x.toFixed(1)},${centre.y.toFixed(1)} reaches past its piece's obstacle rect to the wall: ${corners(r).map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}`);
        }
    }

    // A pool is centred on a lamp's shade — the lamp's body, which the rects above hold under it.
    const lamps = rects.filter((q) => q.kind === 'furniture' && footprints.some((f) => f.kind === L.LOOK.shade.pool.kind && Math.abs(f.at.x - q.x) < EPS && Math.abs(f.at.z - q.z) < EPS));

    for (const r of rects.filter((q) => q.kind === 'pool')) {
        printed.furniture.pools++;

        if (!lamps.some((q) => Math.abs(q.x - r.x) < EPS && Math.abs(q.z - r.z) < EPS)) {
            legs.furniture.push(`[${run}] a lamp's pool lies at ${px(r.x).toFixed(1)},${py(r.z).toFixed(1)}, not at the centre of any lamp's body`);
        }
    }

    if (reach.length > 0 && printed.furniture.rects === 0) {
        legs.furniture.push(`CONTROL: [${run}] no shade rect lay under a piece rule W stood — the leg read nothing`);
    }
}

if (printed.furniture.pools === 0) {
    legs.furniture.push('CONTROL: no lamp pool was laid — the pool was not read against its lamp');
}

// ── slab: the slab under the floor, and its drop round it, darker than the backdrop ──
// The backdrop's colours: the 3-D stage rule's `background`, each `var(--x)` resolved from the stylesheet's own token.
const css = readFileSync(join(REPO, 'server', 'public', 'css', 'mezzanine.css'), 'utf8');
const stage = css.match(/#floor-drawing\.floor3d-stage\s*\{[^}]*?background:\s*([^;]+);/)?.[1] ?? '';
const backdrop = [...stage.matchAll(/var\((--[\w-]+)\)|(#[0-9a-fA-F]{6})\b/g)].map(([, token, hex]) => hex ?? css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? null);
const luminance = (hex) => L.linear(hex).reduce((s, c, k) => s + c * [0.2126, 0.7152, 0.0722][k], 0);
const deepest = backdrop.length === 0 || backdrop.includes(null) ? null : backdrop.reduce((a, b) => (luminance(b) < luminance(a) ? b : a));

printed.slab.backdrop = backdrop;
if (deepest === null) {
    legs.slab.push(`CONTROL: the 3-D stage's background (${stage || 'none'}) names no colour that resolves — the backdrop the drop darkens was not read`);
} else if (luminance(L.LOOK.shade.drop.colour) >= luminance(deepest)) {
    legs.slab.push(`the drop's ${L.LOOK.shade.drop.colour} is no darker than the backdrop's deepest, ${deepest} — it would light the space round the room`);
}

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const b = world.slab.box;
    const s = L.slabBox(world);
    const drops = shadeRects(world, [], [], [], 'day').filter((r) => r.kind === 'drop');

    printed.slab[run] = { slab: s, drops };
    if (Math.abs(s.x - b.x) > EPS || Math.abs(s.z - b.z) > EPS || Math.abs(s.w - b.w) > EPS || Math.abs(s.d - b.d) > EPS) legs.slab.push(`[${run}] the slab ${JSON.stringify(s)} is not under the floor's slab ${JSON.stringify(b)}`);
    if (Math.abs(s.y + s.h) > EPS || !(s.h > 0)) legs.slab.push(`[${run}] the slab stands from ${s.y} to ${s.y + s.h} — not down from the plane`);

    for (const p of world.planes) {
        if (p.at.x < s.x - EPS || p.at.z < s.z - EPS || p.at.x + p.w > s.x + s.w + EPS || p.at.z + p.d > s.z + s.d + EPS) legs.slab.push(`[${run}] a plane at ${p.at.x},${p.at.z} (${p.w} × ${p.d}) hangs past the slab`);
    }

    const [r] = drops;

    if (drops.length !== 1) {
        legs.slab.push(`[${run}] ${drops.length} drops round the slab — not one`);
    } else if (r.blend !== 'drop' || Math.abs(r.x - (s.x + s.w / 2)) > EPS || Math.abs(r.z - (s.z + s.d / 2)) > EPS || Math.abs(r.y - s.y) > EPS
        || Math.abs(r.hw - s.w / 2) > EPS || Math.abs(r.hd - s.d / 2) > EPS || r.turn !== 0 || !(r.soft > 0) || !(r.strength > 0)) {
        legs.slab.push(`[${run}] the drop ${JSON.stringify(r)} is not the slab's own rect at its foot, fading past every edge`);
    }
}

// ── trim: every wall's cap, skirting and rail, standing and lowered, and their colours in every theme ──
const { CUTAWAY_H } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'view-limits.js')).href);
const PARTS = ['cap', 'skirting', 'rail'];

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const seen = { standing: 0, dressed: 0, lowered: 0, lintels: 0 };

    for (const w of world.walls) {
        const b = w.box;
        const lintel = b.y > EPS;
        // its full height, the cut-away's (a lintel lowers to nothing), and a height in between
        const low = lintel ? 0 : CUTAWAY_H;

        for (const h of [b.h, (b.h + low) / 2, low]) {
            const trim = L.wallTrim(b, h);
            const drawn = PARTS.filter((p) => trim[p] !== null).map((p) => [p, trim[p]]);
            const at = `[${run}] ${w.id} at ${h.toFixed(3)} of ${b.h.toFixed(3)}`;

            for (const [p, t] of drawn) {
                // past every face of the wall, so it shares no plane with the body
                if (!(t.x < b.x - EPS && t.x + t.w > b.x + b.w + EPS && t.z < b.z - EPS && t.z + t.d > b.z + b.d + EPS)) legs.trim.push(`${at}: its ${p} ${JSON.stringify(t)} is not proud of the wall's faces ${JSON.stringify(b)}`);
                // inside what stands of the wall; only the cap stands over its top
                if (t.y < b.y - EPS || (p !== 'cap' && t.y + t.h > b.y + h + EPS)) legs.trim.push(`${at}: its ${p} runs from ${t.y.toFixed(3)} to ${(t.y + t.h).toFixed(3)} — off the wall standing from ${b.y.toFixed(3)} to ${(b.y + h).toFixed(3)}`);
            }

            // no two parts share a height, so none shares a plane with another
            for (const [p, t] of drawn) {
                for (const [q, u] of drawn) {
                    if (p < q && t.y < u.y + u.h - EPS && u.y < t.y + t.h - EPS) legs.trim.push(`${at}: its ${p} and ${q} overlap in height`);
                }
            }

            const cap = trim.cap;

            if ((h > EPS) !== (cap !== null)) legs.trim.push(`${at}: ${cap === null ? 'no cap on what stands' : 'a cap over a wall lowered to nothing'}`);
            else if (cap !== null && !(cap.y + cap.h > b.y + h + EPS && cap.y < b.y + h - EPS)) legs.trim.push(`${at}: the cap ${JSON.stringify(cap)} does not sit over the wall's top at ${(b.y + h).toFixed(3)}`);

            if (h === b.h && !lintel) {
                seen.standing++;
                if (drawn.length === PARTS.length) seen.dressed++;
                else legs.trim.push(`${at}: a wall standing on the floor at its full height drew ${drawn.map(([p]) => p).join(', ') || 'nothing'} — not its cap, skirting and rail`);
            }

            if (h === low && !lintel) {
                seen.lowered++;
                if (trim.rail !== null || trim.skirting === null) legs.trim.push(`${at}: lowered to its foot strip it drew ${drawn.map(([p]) => p).join(', ')} — not its cap and skirting alone`);
            }

            if (h === low && lintel) {
                seen.lintels++;
                if (drawn.length > 0) legs.trim.push(`${at}: a lintel lowered to nothing still drew ${drawn.map(([p]) => p).join(', ')}`);
            }
        }
    }

    printed.trim[run] = seen;
    if (seen.standing === 0) legs.trim.push(`CONTROL: [${run}] no wall stands on the floor — the dress was not read`);
}

// The colours: every theme of the registry's, each part a colour its palette names, the cap and the skirting set off the body.
const REGISTRY = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'index.js')).href);

for (const name of REGISTRY.THEMES) {
    const { PALETTE } = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', name, 'theme.js')).href);
    const paint = L.wallPaint(PALETTE, '#000000');
    const named = new Set(Object.values(PALETTE).flatMap((row) => Object.values(row)).filter((v) => typeof v === 'string'));

    printed.trim[name] = paint;

    for (const [part, colour] of Object.entries(paint)) {
        if (!/^#[0-9a-f]{6}$/i.test(colour ?? '') || !named.has(colour)) legs.trim.push(`${name}: the walls' ${part} is ${colour} — not a colour the theme's palette names`);
    }

    for (const part of ['cap', 'skirting']) {
        if (paint[part] === paint.body) legs.trim.push(`${name}: the walls' ${part} is the body's own ${paint.body} — it does not set off the wall`);
    }
}

if (REGISTRY.THEMES.length === 0) legs.trim.push('CONTROL: the registry names no theme — no palette was read');

const bare = L.wallPaint(undefined, '#123456');

if (Object.values(bare).some((c) => c !== '#123456')) legs.trim.push(`with no palette the walls are painted ${JSON.stringify(bare)} — not the one fallback fill`);

// ── walker: a walker's rect, and its shade following the body over the one instanced decal ──
if (scenes.length === 0) {
    legs.walker.push('CONTROL: no scene was read — the decal was built over no planes');
} else {
    const { groundShade } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'ground-shade.js')).href);
    const world = floorWorld(scenes[0].scene);
    const h = 1.2;
    const still = [{ at: { x: 0.4, y: 0, z: 0.3 }, h }, { at: { x: -0.4, y: 0, z: 0.3 }, h: 0.56 }];
    const walking = [{ key: 'walker-a', h }, { key: 'walker-b', h: 0.56 }];
    const rects = shadeRects(world, [], still, walking, 'day');
    const body = rects.find((r) => r.kind === 'body');
    const walkerRects = rects.filter((r) => r.kind === 'walker');
    const firstWalker = rects.findIndex((r) => r.kind === 'walker');
    const shape = (r) => JSON.stringify([r.hw, r.hd, r.turn, r.round, r.soft, r.strength, r.blend]);

    printed.walker.rects = walkerRects.length;
    if (walkerRects.length !== walking.length) legs.walker.push(`${walkerRects.length} walker rects for ${walking.length} walkers`);
    if (walkerRects[0] !== undefined && (walkerRects[0].follow !== 'walker-a' || shape(walkerRects[0]) !== shape(body) || 'x' in walkerRects[0])) {
        legs.walker.push(`the walker's rect ${JSON.stringify(walkerRects[0])} is not a still body's of its height (${JSON.stringify(body)}) following its key, with no place of its own`);
    }
    if (firstWalker !== still.length || rects.slice(firstWalker, firstWalker + walking.length).some((r) => r.kind !== 'walker')) {
        legs.walker.push(`the walkers' rects are not one run straight after the ${still.length} still bodies' (the first at ${firstWalker})`);
    }

    // The decal, built over those rects, told where each body stands; `group` keeps the mesh it adds.
    let mesh = null;
    const group = { add: (m) => { mesh = m; }, remove: () => {} };
    const decal = groundShade({ group });

    decal.stand(rects, world.planes);
    const others = () => Array.from(mesh.instanceMatrix.array.slice(0, 16 * firstWalker)).concat(Array.from(mesh.instanceMatrix.array.slice(16 * (firstWalker + walking.length))));
    const before = JSON.stringify(others());
    const lying = () => Object.fromEntries(decal.inspect().walkers.map((w) => [w.key, w]));
    const near3 = (w, p) => w !== undefined && w.shown && Math.abs(w.x - p.x) < EPS && Math.abs(w.y - p.y) < EPS && Math.abs(w.z - p.z) < EPS;

    if (Object.values(lying()).some((w) => w.shown)) legs.walker.push('a walker\'s shade is drawn before it was ever told where its body stands');

    const A = { x: 1.25, y: 0, z: -0.5 };
    const B = { x: 1.75, y: 0.2, z: -0.25 };
    const steps = [];
    const follow = (where) => {
        const version = mesh.instanceMatrix.version;

        mesh.instanceMatrix.clearUpdateRanges();
        decal.follow((key) => where[key] ?? null);
        steps.push({ uploaded: mesh.instanceMatrix.version !== version, ranges: mesh.instanceMatrix.updateRanges.map((r) => [r.start, r.count]) });

        return lying();
    };

    let at = follow({ 'walker-a': A, 'walker-b': B });

    if (!near3(at['walker-a'], A) || !near3(at['walker-b'], B)) legs.walker.push(`told the bodies stand at ${JSON.stringify(A)} and ${JSON.stringify(B)}, the shades lie at ${JSON.stringify(at)}`);
    at = follow({ 'walker-a': B, 'walker-b': A });
    if (!near3(at['walker-a'], B) || !near3(at['walker-b'], A)) legs.walker.push(`the bodies moved and the shades lie at ${JSON.stringify(at)} — they did not follow`);
    at = follow({ 'walker-b': A });
    if (at['walker-a']?.shown !== false || !near3(at['walker-b'], A)) legs.walker.push(`with walker-a not drawn its shade reads ${JSON.stringify(at['walker-a'])} — not hidden (and walker-b's ${JSON.stringify(at['walker-b'])})`);
    follow({ 'walker-b': A });

    const run = [16 * firstWalker, 16 * walking.length];

    printed.walker.steps = steps;
    for (const [k, s] of steps.slice(0, 3).entries()) {
        if (!s.uploaded || s.ranges.length !== 1 || s.ranges[0][0] !== run[0] || s.ranges[0][1] !== run[1]) legs.walker.push(`follow ${k + 1} moved a shade and uploaded ${JSON.stringify(s)} — not the walkers' run ${JSON.stringify(run)} alone`);
    }
    if (steps[3].uploaded) legs.walker.push('a follow that moved no shade still uploaded the instances');
    if (JSON.stringify(others()) !== before) legs.walker.push('following the walkers moved an instance that is not a walker\'s');
}

// ── pool: the lamp's kind ──
const standingLamps = BUILT.filter((kind) => KINDS.includes(kind) && MODELS[kind].parts.some((p) => p.material === 'lamp'));

if (standingLamps.length !== 1 || standingLamps[0] !== L.LOOK.shade.pool.kind) {
    legs.pool.push(`the pool lies round '${L.LOOK.shade.pool.kind}' — the standing kinds built with a lamp's shade are [${standingLamps.join(', ')}]`);
}

process.stdout.write(JSON.stringify({ legs, printed }));
