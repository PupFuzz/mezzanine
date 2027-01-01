/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorGlowsAfterDarkTest` reads what glows on the 3-D floor after dark through
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 14.11; `FLOOR.md` § 12's *Floor 3-D night glow* row). argv[2] is the
 * client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes": [ … ] }` — scenes
 * the harness's floor screen drew — and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `level` — `look.js`'s `glowLevel()` over every phase `SKY_PAINT` paints: 0 where the sky lights none of the city's
 *   windows, above 0 where it lights some, ordered as the windows' share is (a phase with more windows lit glows more),
 *   1 at the darkest; and a floor lamp's pool (`shade-rects.js`) is its strength times that level;
 * - `desks` — over every drawn scene, with the shipped `floor3d/furniture.js` standing the world's furniture, at night and
 *   with every desk put under each `LIGHTING` value in turn, screens lit and then off: `deskGlows()` lays one glow in
 *   front of each monitor whose screen is lit and none for one that is off, and one pool round each desk lamp; each lies
 *   at its desk's top with its fade inside the top's edges, a screen's between the monitor's front and the top's edge at
 *   the sitter; each is drawn under its desk's treatment — its strength the figure's times the lighting's `fade` (a lamp's
 *   also times the desk's `art_fade`, the fold-lag fade: a lit screen is a fact and is not faded), its
 *   colour's spread across the channels the figure's times the lighting's `saturation`; and nothing glows by day;
 * - `lit` — every `kind/material` `LOOK.glow.lit` names is a material the kind map paints for that kit kind, or a
 *   first-party kind's see-through parts (`glass`) its part list draws; and, over every drawn scene, the stood furniture
 *   lights each such material it made at its colour times its strength times the level `glow()` is given — nothing at 0
 *   — and no other material.
 *
 * ⚠ WHAT IT DOES NOT SEE: a GPU — that the page draws the glows at the phase's level is
 * `tools/design/floor3d.browser.mjs`'s `look` row; how they look is an eye's.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { standFurniture } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = (path) => pathToFileURL(join(wire, '..', path)).href;
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const THEMES = join(REPO, 'resources', 'floor', 'themes');
const THREE = js('vendor/three/three.module.js');

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

const { LOOK, glowLevel, linear, srgb } = await import(js('floor3d/look.js'));
const { deskGlows, shadeRects } = await import(js('floor3d/shade-rects.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { FOLD_LAG_OPACITY } = await import(js('floor/desk-layout.js'));
const { SKY_PAINT } = await import(js('floor/floor-layout.js'));
const { LIGHTING } = await import(js('desk/desk-poses.js'));
const KITMAP = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit', 'map.js')).href);
const HOUSE = await import(pathToFileURL(join(THEMES, 'studio', 'theme.js')).href);

const EPS = 1e-6;
const legs = { level: [], desks: [], lit: [] };
const printed = { level: {}, desks: {}, lit: {} };
const phases = Object.keys(SKY_PAINT);

// ── level: by the share of the city's windows lit ──
for (const phase of phases) {
    printed.level[phase] = glowLevel(phase);
}

for (const a of phases) {
    const la = glowLevel(a);

    if ((SKY_PAINT[a].city_lit > 0) !== (la > 0)) legs.level.push(`${a}: lights ${SKY_PAINT[a].city_lit} of the city's windows and glows at ${la}`);

    for (const b of phases) {
        if (SKY_PAINT[a].city_lit < SKY_PAINT[b].city_lit && !(la < glowLevel(b))) legs.level.push(`${a} lights fewer windows than ${b} but glows at ${la}, not less than ${glowLevel(b)}`);
    }
}

if (Math.abs(Math.max(...phases.map(glowLevel)) - 1) > EPS) legs.level.push(`the darkest phase glows at ${Math.max(...phases.map(glowLevel))}, not 1`);
if (new Set(phases.map(glowLevel).filter((l) => l > 0)).size < 2) legs.level.push('CONTROL: fewer than two phases glow at a level above 0 — the order was not read');

// ── the scenes' worlds and what the furniture stood in them ──
const stood = [];

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const { furniture, group, complete } = await standFurniture(wire, world);

    if (!complete) legs.desks.push(`CONTROL: [${run}] a kit file never answered — the furniture was not stood`);
    stood.push({ run, world, furniture, group });
}

if (stood.length === 0) legs.desks.push('CONTROL: no scene was read');

for (const { run, world, furniture } of stood) {
    const footprints = furniture.footprints();
    const pools = shadeRects(world, footprints, [], [], 'night').filter((r) => r.kind === 'pool');

    for (const phase of phases) {
        for (const r of shadeRects(world, footprints, [], [], phase).filter((q) => q.kind === 'pool')) {
            if (Math.abs(r.strength - LOOK.shade.pool.strength * glowLevel(phase)) > EPS) legs.level.push(`[${run}] ${phase}: a floor lamp's pool at ${r.strength}, not ${LOOK.shade.pool.strength} × the level ${glowLevel(phase)}`);
        }
    }

    if (pools.length === 0) legs.level.push(`CONTROL: [${run}] no floor lamp's pool at night — the pool's level was not read`);
}

// ── desks: the glows on each desk's top, under its treatment ──
/** A colour's spread across its sRGB channels — what a mix toward its luminance scales by the saturation. */
const spread = (hex) => Math.max(...srgb(hex)) - Math.min(...srgb(hex));
/** The box a glow draws in, its fade included. */
const outer = (r) => ({ x0: r.x - r.hw - r.soft, x1: r.x + r.hw + r.soft, z0: r.z - r.hd - r.soft, z1: r.z + r.hd + r.soft });

for (const { run, world, furniture } of stood) {
    const footprints = furniture.footprints();
    const monitors = footprints.filter((f) => f.kind === 'monitorFrame');
    const lamps = footprints.filter((f) => f.kind === 'deskProps');

    printed.desks[run] = { desks: world.desks.length, monitors: monitors.length, lamps: lamps.length };
    if (monitors.length === 0 || lamps.length === 0) legs.desks.push(`CONTROL: [${run}] the furniture stood ${monitors.length} monitors and ${lamps.length} desk lamps — a glow was not read`);
    if (deskGlows(world, footprints, 'day').length > 0) legs.desks.push(`[${run}] the desks glow by day`);

    for (const lighting of Object.keys(LIGHTING)) {
        for (const [lit, artFade] of [['on', 1], ['off', 1], ['on', FOLD_LAG_OPACITY]]) {
            const under = { ...world, desks: world.desks.map((d) => ({ ...d, lighting, art_fade: artFade, screen: d.screen === null ? null : { ...d.screen, lit } })) };
            const rects = deskGlows(under, footprints, 'night');
            const at = `[${run}] ${lighting}, screens ${lit}, art at ${artFade}`;
            const screens = rects.filter((r) => r.kind === 'screen');
            const pools = rects.filter((r) => r.kind === 'lamp');
            const wantScreens = lit === 'off' ? 0 : monitors.filter((f) => under.desks.find((d) => d.key === f.desk)?.screen !== null).length;

            if (screens.length !== wantScreens) legs.desks.push(`${at}: ${screens.length} screen glows for ${wantScreens} lit screens`);
            if (pools.length !== lamps.length) legs.desks.push(`${at}: ${pools.length} lamp pools for ${lamps.length} desk lamps`);
            if (rects.length !== screens.length + pools.length) legs.desks.push(`${at}: ${rects.length - screens.length - pools.length} glows of another kind on the desks`);

            for (const r of rects) {
                const figures = r.kind === 'screen' ? LOOK.glow.screen : LOOK.glow.lamp;
                const o = outer(r);
                const desk = under.desks.find((d) => o.x0 >= d.slab.left - EPS && o.x1 <= d.slab.right + EPS && o.z0 >= d.slab.back - EPS && o.z1 <= d.slab.front + EPS);

                if (desk === undefined) {
                    legs.desks.push(`${at}: a ${r.kind} glow drawn over ${JSON.stringify(o)} reaches past every desk's top`);
                    continue;
                }

                if (Math.abs(r.y - desk.slab.top) > EPS) legs.desks.push(`${at}: a ${r.kind} glow at height ${r.y}, not its desk's top ${desk.slab.top}`);
                if (!(r.hw >= -EPS && r.hd >= -EPS && r.soft > 0)) legs.desks.push(`${at}: a ${r.kind} glow ${JSON.stringify(r)} has no extent to fade over`);
                if (r.blend !== 'glow') legs.desks.push(`${at}: a ${r.kind} glow blended as ${r.blend}`);
                const fade = LIGHTING[lighting].fade * (r.kind === 'lamp' ? artFade : 1);

                if (Math.abs(r.strength - figures.strength * fade) > EPS) legs.desks.push(`${at}: a ${r.kind} glow at ${r.strength}, not ${figures.strength} × its fade ${fade} at the ${lighting} desk`);
                if (Math.abs(spread(r.colour) - LIGHTING[lighting].saturation * spread(figures.colour)) > 2 / 255) legs.desks.push(`${at}: a ${r.kind} glow in ${r.colour} — not ${figures.colour} at the ${lighting} desk's saturation ${LIGHTING[lighting].saturation}`);

                if (r.kind === 'screen') {
                    const m = monitors.find((f) => f.desk === desk.key);

                    if (m === undefined || Math.abs(o.z0 - desk.slab.back) > EPS || o.z1 > m.at.z - m.hd + EPS) legs.desks.push(`${at}: a screen glow over z ${o.z0.toFixed(3)}..${o.z1.toFixed(3)} — not from the top's edge at the sitter ${desk.slab.back.toFixed(3)} to its monitor's front`);
                }
            }
        }
    }
}

// ── lit: what LOOK.glow.lit names, and what the stood furniture lights ──
for (const key of Object.keys(LOOK.glow.lit)) {
    const [kind, material] = key.split('/');

    if (material === 'glass') {
        const parts = KITMAP.PIECE3D.includes(kind) ? HOUSE.piece3d(kind, { w: 1, h: 1, px: 0.01 }) : null;

        if (parts === null || !parts.some((p) => p.glass === true)) legs.lit.push(`${key}: '${kind}' is not a first-party kind whose part list draws see-through parts`);
    } else if (KITMAP.PAINT[kind]?.[material] === undefined) {
        legs.lit.push(`${key}: the kind map paints no '${material}' for '${kind}'`);
    }
}

for (const { run, furniture, group } of stood) {
    const want = (key, level) => linear(LOOK.glow.lit[key].colour).map((c) => c * LOOK.glow.lit[key].strength * level);
    const kinds = new Set(furniture.footprints().map((f) => f.kind));
    const stoodKeys = Object.keys(LOOK.glow.lit).filter((key) => kinds.has(key.split('/')[0]));

    for (const level of [1, glowLevel('dawn'), 0]) {
        furniture.glow(level);
        const glows = furniture.glows();

        printed.lit[`${run}@${level.toFixed(3)}`] = glows.map((g) => [g.key, g.emissive.map((c) => Number(c.toFixed(4)))]);

        for (const key of stoodKeys) {
            if (!glows.some((g) => g.key === key)) legs.lit.push(`[${run}] the furniture stood a '${key.split('/')[0]}' and lights no '${key}'`);
        }

        for (const g of glows) {
            const w = want(g.key, level);

            if (g.emissive.some((c, k) => Math.abs(c - w[k]) > 1e-4)) legs.lit.push(`[${run}] at ${level.toFixed(3)} '${g.key}' glows [${g.emissive.map((c) => c.toFixed(4))}], not [${w.map((c) => c.toFixed(4))}]`);
        }

        // and no other material glows
        const lit = new Set();

        group.traverse((o) => {
            for (const m of [o.material].flat()) {
                if (m?.emissive !== undefined && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0)) lit.add(m);
            }
        });

        const glowing = glows.filter((g) => g.emissive.some((c) => c > 0)).length;

        if (lit.size !== glowing) legs.lit.push(`[${run}] at ${level.toFixed(3)} ${lit.size} materials glow — not the ${glowing} LOOK.glow.lit names`);
    }

    if (stoodKeys.length === 0) legs.lit.push(`CONTROL: [${run}] the furniture stood no kind LOOK.glow.lit names — nothing lit was read`);
    printed.lit[run] = stoodKeys;
    furniture.dispose();
}

process.stdout.write(JSON.stringify({ legs, printed }));
