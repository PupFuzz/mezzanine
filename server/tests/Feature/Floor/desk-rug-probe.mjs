/**
 * A DESK's RUG ON BOTH FLOORS (`docs/design/FLOOR.md` § 10.6's rug row) — the probe `EachDeskStandsOnItsRugTest` reads.
 * argv[2] is the client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes":
 * [ { "run", "i", "scene" } ] }`; stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 *   laid   — every desk standing in its slot with its art, clear of every other desk, has one rug, and no other desk has one; on the 2-D floor it lies
 *            under the desk's sprite and its couch and short of the plant's half of the side table; on the 3-D floor under
 *            the footprint of everything the desk stands on the floor (`placementsOf()`). The 2-D floor's state chip hangs
 *            clear of it.
 *   apart  — on both floors a rug lies inside its desk's furniture box, and meets no wall and no other rug; a desk whose
 *            box is not its own floor — an undersized slot, another desk's box over it, a wall in it — has none.
 *   one    — every rug is one theme's one drawing at one size a floor, its inputs the size alone; the 3-D floor's is the
 *            2-D floor's drawing at its own size; and every theme of the registry sews it in the ruled wool.
 *   under  — the painter draws a rug after its room's plane and before every standing piece, desk and label.
 *   freed  — the 3-D floor draws a floor's rugs in one draw; a desk that moves keeps its picture and moves its rug; a desk
 *            that goes takes its rug; and with the last rug its geometry, material and texture are freed.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from './fake-svg-node.mjs';

const root = join(process.argv[2], '..');
const THEMES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'resources', 'floor', 'themes');
const THREE = pathToFileURL(join(root, 'vendor', 'three', 'three.module.js')).href;

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

// The rug's picture is decoded and drawn on a canvas; here each decode is counted and nothing is rasterised.
let decodes = 0;
globalThis.Image = class { async decode() { decodes++; } };
URL.createObjectURL = () => 'blob:probe';
URL.revokeObjectURL = () => {};
const host = new Node('div');
globalThis.document = {
    activeElement: null,
    getElementById: (id) => (id === 'floor-drawing' ? host : null),
    createElementNS: (ns, name) => new Node(name),
    createElement: () => ({ width: 1, height: 1, getContext: () => ({ clearRect() {}, drawImage() {}, font: '', measureText: (t) => ({ width: String(t).length }) }) }),
};
globalThis.CSS = { escape: (s) => s };
globalThis.setInterval = () => 1;
globalThis.clearInterval = () => {};

const mod = (path) => import(pathToFileURL(join(root, path)).href);
const { Group, Matrix4 } = await import(THREE);
const { UNIT, floorWorld } = await mod('floor/floor-world.js');
const { rugRect } = await mod('floor/scene.js');
const { createPainter } = await mod('floor/painter.js');
const { placementsOf } = await mod('floor3d/furniture-placements.js');
const { floorRugs } = await mod('floor3d/ground-shade.js');
const { THEMES: NAMES } = await import(pathToFileURL(join(THEMES, 'index.js')).href);
const themes = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await import(pathToFileURL(join(THEMES, n, 'theme.js')).href)])));

/** The operator's colour for the rug. */
const WOOL = '#e6c1a4';
const EPS = 0.01;

const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const legs = { laid: [], apart: [], one: [], under: [], freed: [] };
const printed = { rugs: {} };

const covers = (a, b) => b.x >= a.x - EPS && b.y >= a.y - EPS && b.x + b.w <= a.x + a.w + EPS && b.y + b.h <= a.y + a.h + EPS;
const meets = (a, b) => a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
const say = (r) => `(${[r.x, r.y, r.w, r.h].map((v) => v.toFixed(1))})`;

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const { box, extent } = world.slab;
    const walls = scene.walls.map((w) => ({ x: w.x, y: w.y, w: w.size, h: w.size }));
    /** A box on the 3-D floor as a rect of the scene's px. */
    const onScene = (x, z, w, d) => ({ x: (x - box.x) * UNIT + extent.x, y: (z - box.z) * UNIT + extent.y, w: w * UNIT, h: d * UNIT });
    const lifted = new Map(world.rugs.map((r) => [r.key, onScene(r.at.x - r.w / 2, r.at.z - r.d / 2, r.w, r.d)]));
    const standing = [...placementsOf(world, [], null)].flatMap(([kind, ps]) => ps.map((p) => ({ kind, ...p })));

    printed.rugs[run] = scene.rugs.length;

    for (const desk of scene.desks) {
        const where = `[${run}] ${desk.key}`;
        const laid = scene.rugs.filter((r) => r.key === desk.key);
        const wanted = desk.slot_rect !== null && !desk.placeholder && !scene.desks.some((d) => d !== desk && meets(d.box, desk.box)) ? 1 : 0;

        if (laid.length !== wanted || lifted.has(desk.key) !== (wanted === 1)) {
            legs.laid.push(`${where} has ${laid.length} rug(s) in 2-D and ${lifted.has(desk.key) ? 1 : 0} in 3-D — not ${wanted}`);
            continue;
        }

        if (wanted === 0) {
            continue;
        }

        const [rug] = laid;
        const own = (kind) => desk.elements.find((e) => e.kind === kind);
        const table = own('side-table');

        if (!covers(rug, own('desk-sprite')) || !(rug.x + rug.w > table.x + table.w / 2) || !(rug.x + rug.w < table.x + 0.75 * table.w)) {
            legs.laid.push(`${where}'s rug ${say(rug)} does not lie under its desk ${say(own('desk-sprite'))} and its couch, short of the plant beside it (the side table ${say(table)})`);
        }

        if (meets(rug, own('chip'))) {
            legs.laid.push(`${where}'s rug ${say(rug)} runs under its state chip ${say(own('chip'))}`);
        }

        for (const p of standing.filter((q) => q.desk === desk.key && q.at.y === 0)) {
            const foot = onScene(p.at.x - p.w / 2, p.at.z - p.d / 2, p.w, p.d);

            if (!covers(lifted.get(desk.key), foot)) {
                legs.laid.push(`${where}'s ${p.kind} stands at ${say(foot)} on the 3-D floor, off its rug ${say(lifted.get(desk.key))}`);
            }
        }

        for (const [view, rect, others] of [['2-D', rug, scene.rugs.filter((r) => r !== rug)], ['3-D', lifted.get(desk.key), [...lifted].filter(([k]) => k !== desk.key).map(([, r]) => r)]]) {
            if (!covers(desk.box, rect)) {
                legs.apart.push(`${where}'s rug ${say(rect)} on the ${view} floor leaves its desk's box ${say(desk.box)}`);
            }

            if (walls.some((w) => meets(w, rect)) || others.some((o) => meets(o, rect))) {
                legs.apart.push(`${where}'s rug on the ${view} floor meets a wall or another rug`);
            }
        }

        const { box: b, slot_rect: slot } = desk;
        const none = {
            'an undersized slot': rugRect({ ...desk, slot_rect: { ...slot, h: b.h - 1 } }, [], []),
            'another desk\'s box over its own': rugRect(desk, [desk, { ...desk, box: { ...b, x: b.x + b.w - 8 } }], []),
            'a wall in its box': rugRect(desk, [desk], [{ x: b.x + b.w - 8, y: b.y, size: 8 }]),
        };

        for (const [what, rect] of Object.entries(none)) {
            if (rect !== null) {
                legs.apart.push(`${where} has a rug with ${what}`);
            }
        }
    }

    // ── one drawing ─────────────────────────────────────────────────────────────────────────────
    for (const [view, rugs] of [['2-D', scene.rugs], ['3-D', world.rugs]]) {
        if (new Set(rugs.map((r) => JSON.stringify(r.doc))).size > 1 || rugs.some((r) => r.doc.fn !== 'rug' || Object.keys(r.doc.input).sort().join() !== 'h,w')) {
            legs.one.push(`[${run}] the ${view} floor's rugs are not one drawing of a size alone: ${JSON.stringify(rugs.map((r) => r.doc))}`);
        }
    }

    if (world.rugs.some((r) => { const flat = scene.rugs.find((q) => q.key === r.key).doc; return r.doc.theme !== flat.theme || r.doc.fn !== flat.fn || r.doc.asset !== flat.asset; })) {
        legs.one.push(`[${run}] the 3-D floor's rug is not the 2-D floor's drawing`);
    }

    if (new Set(scene.rugs.map((r) => `${r.w}×${r.h}`)).size === 1) {
        printed.size ??= {};
        printed.size[run] = [scene.rugs[0], world.rugs[0].doc.input].map((r) => `${r.w}×${r.h}`);
    }

    // ── under everything standing ───────────────────────────────────────────────────────────────
    const nodes = (n = host, out = []) => { out.push(n); n.children.forEach((c) => nodes(c, out)); return out; };

    createPainter({ characters: null, themes, failed() {}, select() {} }).paint(scene, { bounds: null });
    const order = nodes().map((n) => (n.getAttribute?.('class') ?? '').split(' '));
    const at = (cls) => order.flatMap((c, k) => (c.includes(cls) ? [k] : []));
    const rugsAt = at('theme-rug');
    const over = [...at('scenery'), ...at('theme-chair'), ...at('desk'), ...at('plate')];

    if (rugsAt.length !== scene.rugs.length || over.length === 0 || Math.max(...rugsAt) > Math.min(...over) || Math.min(...rugsAt) < Math.min(...at('theme-plane'))) {
        legs.under.push(`[${run}] the painter draws ${rugsAt.length} of ${scene.rugs.length} rug(s), at ${rugsAt} — not each over the plane (${at('theme-plane')}) and under everything standing (from ${Math.min(...over)})`);
    }
}

for (const [name, theme] of Object.entries(themes)) {
    if (theme.PALETTE.rug.wool !== WOOL || !theme.rug({ w: 370, h: 98 }).includes(`fill="${WOOL}"`)) {
        legs.one.push(`the ${name} theme's rug is not the ruled ${WOOL}`);
    }
}

// ── the 3-D rugs' resources ─────────────────────────────────────────────────────────────────────
{
    const { rugs } = floorWorld(scenes[0].scene);
    const group = new Group();
    const failures = [];
    const drawn = floorRugs({ document, group, maxTexture: 4096, art: () => ({ themes }), wake() {}, failed: (ids) => failures.push(...ids) });
    const settle = () => new Promise((r) => setTimeout(r, 0));
    const freed = [];

    drawn.stand(rugs);
    await settle();

    const [mesh] = group.children;

    if (rugs.length < 2 || group.children.length !== 1 || mesh.count !== rugs.length || drawn.inspect().draws !== 1 || decodes !== 1 || failures.length > 0) {
        legs.freed.push(`${rugs.length} rugs are drawn as ${group.children.length} mesh(es) of ${mesh?.count} with ${decodes} picture(s), failing ${JSON.stringify(failures)}`);
    } else {
        const { geometry, material } = mesh;

        for (const [what, o] of Object.entries({ geometry, material, texture: material.map })) {
            o.addEventListener('dispose', () => freed.push(what));
        }

        // the first desk moved a unit across: its rug a unit across, the picture kept
        const [first, ...rest] = rugs;

        drawn.stand([{ ...first, at: { x: first.at.x + 1, z: first.at.z } }, ...rest]);
        await settle();

        const m = new Matrix4();

        group.children[0].getMatrixAt(0, m);

        if (group.children.length !== 1 || Math.abs(m.elements[12] - first.at.x - 1) > 1e-6 || decodes !== 1 || freed.length > 0) {
            legs.freed.push(`a desk that moved left its rug at x ${m.elements[12]}, not ${first.at.x + 1}, over ${decodes} picture(s), freeing ${freed}`);
        }

        drawn.stand(rest);

        if (group.children[0].count !== rest.length) {
            legs.freed.push(`a desk that went left ${group.children[0].count} rugs, not ${rest.length}`);
        }

        drawn.stand([]);

        if (group.children.length !== 0 || freed.sort().join() !== 'geometry,material,texture') {
            legs.freed.push(`the last rug gone leaves ${group.children.length} mesh(es) and frees ${JSON.stringify(freed)} alone`);
        }
    }
}

process.stdout.write(JSON.stringify({ legs, printed }));
