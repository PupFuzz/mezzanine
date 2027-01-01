/**
 * WHERE THE 3-D FLOOR's GROUND SHADE LIES — the soft plum decal's rects (`FLOOR.md` § 12's *Floor 3-D ground shade*
 * row; `docs/design/plan-13033-stage2-3d-floor.md` § 14.3 (d)), and the slab's dropped shade (*Floor 3-D backdrop*),
 * which `floor3d/ground-shade.js` draws as one instanced decal. Pure — no Three, no DOM — so
 * `tests/Feature/Floor/look-probe.mjs` reads it under node.
 *
 * A rect is `{ kind, x, y, z, hw, hd, turn, round, soft, strength, blend, colour }`: centred at `(x, z)` on the surface
 * at `y`, `hw` across and `hd` deep (half extents, units) before it is turned `turn` radians about `y`, its corners
 * rounded `round` of the smaller half extent, fading over `soft` units outside its edge (and half that inside), at
 * `strength`, in `colour`; `blend` how it meets what is under it (`BLEND`). A WALKER's rect is the one exception: it
 * carries `follow`, the key of the body it lies under, in place of `x`, `y` and `z` — where it lies is where that body is
 * drawn at each frame, which `floor3d/ground-shade.js`'s `follow()` reads; it is otherwise a still body's rect for the
 * same height. A patch of SUNLIGHT carries two more: `shear`, how far it slants to the right per unit toward the viewer,
 * and `within`, the box of floor it is seen in (`{ x0, z0, x1, z1 }`), which ends it at a wall.
 *
 * ⛔ THE POPULATION: each still body (`floor3d/body-paint.js`'s `still()`); each walker (its `walking()`), its rects
 * straight after the still bodies' so they are one run of instances; each piece of furniture standing on the floor
 * — a footprint `floor3d/furniture.js` stood at `y` 0 that is not set into a wall (`facing`); each wall RUN at the floor
 * (`wallRuns()`); the band's foot, a line; in a phase `look.js`'s `poolShows()` lights, a pool round each floor lamp's
 * footprint and, on each desk's top, a glow in front of its lit screen and a pool round its lamp (`deskGlows()`); by
 * day, each patch of sunlight under a window (`world.daylight`); and the slab's drop, one rect round the slab's foot
 * (`look.js`'s `slabBox()`).
 * `world.walls` holds no cell along the band (`floor/floor-walls.js`: the band stands in for the footprint's top row),
 * so the band's own line is the only shade at its foot.
 */

import { LIGHTING } from '../desk/desk-poses.js';
import { LOOK, glowLevel, poolShows, slabBox, treated } from './look.js';

/**
 * How a rect meets what is under it: a `shade` darkens the floor, a `glow` adds its light to the floor or a desk's top —
 * both kept inside the floor's planes — and the slab's `drop` darkens the stage's backdrop round the slab, past the
 * floor's edge.
 */
export const BLEND = Object.freeze({ shade: 0, glow: 1, drop: 2 });

const EPS = 1e-6;
const near = (a, b) => Math.abs(a - b) < EPS;

/** Whether a placement stands on the floor: its foot at `y` 0, and not set into a wall (`facing`). */
export function standsOnFloor(p) {
    return near(p.at.y, 0) && p.facing === undefined;
}

/**
 * The walls standing on the floor (`box.y` 0) joined into runs: consecutive cells of one row into a run along `x`, then
 * the cells no row run took joined along `z`; each cell in one run. Each run its box `{ x, z, w, d }` (units).
 */
export function wallRuns(walls) {
    const boxes = walls.filter((w) => near(w.box.y, 0)).map((w) => w.box);
    const join = (cells, along, across, size) => {
        const lines = new Map();

        for (const b of cells) {
            const key = [...lines.keys()].find((k) => near(k, b[across])) ?? b[across];

            lines.set(key, [...(lines.get(key) ?? []), b]);
        }

        const runs = [];

        for (const line of lines.values()) {
            line.sort((a, b) => a[along] - b[along]);

            for (const b of line) {
                const last = runs.at(-1);

                if (last !== undefined && last.line === line && near(last.end, b[along])) {
                    last.cells.push(b);
                    last.end = b[along] + b[size];
                } else {
                    runs.push({ line, cells: [b], end: b[along] + b[size] });
                }
            }
        }

        return runs.map((r) => r.cells);
    };
    const rows = join(boxes, 'x', 'z', 'w');
    const long = rows.filter((cells) => cells.length > 1);
    const left = rows.filter((cells) => cells.length === 1).flat();
    const box = (cells) => {
        const x = Math.min(...cells.map((b) => b.x));
        const z = Math.min(...cells.map((b) => b.z));

        return { x, z, w: Math.max(...cells.map((b) => b.x + b.w)) - x, d: Math.max(...cells.map((b) => b.z + b.d)) - z };
    };

    return [...long, ...join(left, 'z', 'x', 'd')].map(box);
}

/**
 * The glows on each desk's top in `phase` (`LOOK.glow`), from what the furniture stood there (`footprints`, each at a desk
 * carrying its `desk` key): before a monitor whose screen is lit, a glow across the monitor's width from its front to the
 * top's edge at the sitter; round a desk lamp, a pool. Each lies with its fade inside the desk's top — the decal is a
 * flat quad at the top's height, so past its edge it would hang in the air — and is drawn under its desk's treatment
 * (`look.js`'s `treated()`, the strength times its `fade`) — the lamp's, whose lamp is the desk's art, also times its
 * `art_fade` (§ 7.4), while the lit screen is a fact and glows unfaded. None by day, none for a placeholder's desk.
 */
export function deskGlows(world, footprints, phase) {
    const level = glowLevel(phase);
    const desks = new Map(world.desks.map((d) => [d.key, d]));
    const out = [];

    if (level === 0) {
        return out;
    }

    /** A glow filling the box `x0..x1` by `z0..z1` on desk `d`'s top, its soft edge inside it, its strength times `fade`. */
    const glow = (kind, d, figures, fade, round, x0, x1, z0, z1) => {
        const X = (x1 - x0) / 2;
        const Z = (z1 - z0) / 2;
        const soft = figures.soft * Math.min(X, Z);

        out.push({
            kind, x: (x0 + x1) / 2, y: d.slab.top, z: (z0 + z1) / 2, hw: X - soft, hd: Z - soft, turn: 0, round, soft,
            strength: figures.strength * level * fade, blend: 'glow', colour: treated(figures.colour, d.lighting),
        });
    };

    for (const f of footprints) {
        const d = desks.get(f.desk);

        if (d === undefined) {
            continue;
        }

        const { left, right, back } = d.slab;

        if (f.kind === 'monitorFrame' && d.screen !== null && d.screen.lit !== 'off') {
            // the screen faces its sitter, toward −z: the glow lies from the monitor's front to the top's edge there
            glow('screen', d, LOOK.glow.screen, LIGHTING[d.lighting].fade, 0.5, Math.max(left, f.at.x - f.hw), Math.min(right, f.at.x + f.hw), back, f.at.z - f.hd);
        } else if (f.kind === 'deskProps') {
            // a pool centred on the lamp, as far across and as deep as the top's nearer edge each way lets it reach
            const rx = Math.min(f.at.x - left, right - f.at.x);
            const rz = Math.min(f.at.z - back, d.slab.front - f.at.z);

            glow('lamp', d, LOOK.glow.lamp, LIGHTING[d.lighting].fade * d.art_fade, 1, f.at.x - rx, f.at.x + rx, f.at.z - rz, f.at.z + rz);
        }
    }

    return out;
}

/**
 * The shade's rects for a world.
 *
 * @param {object} world the floor's world (`floor/floor-world.js`)
 * @param {list<object>} footprints `{ kind, at, hw, hd, turn, facing? }` — what the furniture stood
 * @param {list<{at: object, h: number}>} still the still bodies, each its foot and height
 * @param {list<{key: string, h: number}>} walking the walkers, each its body's key and height
 * @param {string} phase the sky phase (`look.js`'s `phaseOf()`)
 * @returns {list<object>}
 */
export function shadeRects(world, footprints, still, walking, phase) {
    const S = LOOK.shade;
    const out = [];
    const wall = { round: S.wall.round, soft: S.wall.soft, strength: S.wall.strength, blend: 'shade', colour: S.plum };
    const body = (h) => ({ hw: S.body.radius * h, hd: S.body.radius * h, turn: 0, round: S.body.round, soft: S.body.soft * h, strength: S.body.strength, blend: 'shade', colour: S.plum });

    for (const { at, h } of still) {
        out.push({ kind: 'body', x: at.x, y: at.y, z: at.z, ...body(h) });
    }

    for (const { key, h } of walking) {
        out.push({ kind: 'walker', follow: key, ...body(h) });
    }

    for (const f of footprints) {
        if (standsOnFloor(f)) {
            out.push({ kind: 'furniture', x: f.at.x, y: 0, z: f.at.z, hw: f.hw, hd: f.hd, turn: f.turn ?? 0, round: S.furniture.round, soft: S.furniture.soft, strength: S.furniture.strength, blend: 'shade', colour: S.plum });
        }
    }

    for (const r of wallRuns(world.walls)) {
        out.push({ kind: 'wall', x: r.x + r.w / 2, y: 0, z: r.z + r.d / 2, hw: r.w / 2, hd: r.d / 2, turn: 0, ...wall });
    }

    if (world.band !== null) {
        out.push({ kind: 'band', x: world.band.x + world.band.w / 2, y: 0, z: world.band.z, hw: world.band.w / 2, hd: 0, turn: 0, ...wall });
    }

    // A lamp's pool is centred on the lamp's own footprint — where its body stands — not on its placement's `at`, which
    // rule W puts on the lamp's back face.
    if (poolShows(phase)) {
        for (const f of footprints.filter((p) => p.kind === S.pool.kind)) {
            out.push({ kind: 'pool', x: f.at.x, y: f.at.y, z: f.at.z, hw: 0, hd: 0, turn: 0, round: S.pool.round, soft: S.pool.soft, strength: S.pool.strength * glowLevel(phase), blend: 'glow', colour: S.warm });
        }
    }

    out.push(...deskGlows(world, footprints, phase));

    // The sunlight, as the 2-D floor's slanted figure: its middle line's slant as the shear, its mean width across.
    for (const p of world.daylight) {
        const { colour, round, soft, strength } = S.sun;
        const slant = (p.left + p.right) / 2;

        out.push({
            kind: 'sun', x: (p.x0 + p.x1 + slant) / 2, y: 0, z: (p.z0 + p.z1) / 2, hw: Math.max(0, p.x1 - p.x0 + (p.right - p.left) / 2 - soft) / 2, hd: (p.z1 - p.z0 - soft) / 2,
            turn: 0, round, soft, strength, blend: 'glow', colour, shear: slant / (p.z1 - p.z0), within: p.within,
        });
    }

    const slab = slabBox(world);

    out.push({ kind: 'drop', x: slab.x + slab.w / 2, y: slab.y, z: slab.z + slab.d / 2, hw: slab.w / 2, hd: slab.d / 2, turn: 0, round: S.drop.round, soft: S.drop.soft, strength: S.drop.strength, blend: 'drop', colour: S.drop.colour });

    return out;
}
