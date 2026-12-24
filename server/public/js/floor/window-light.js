/**
 * WHAT THE FLOOR's WINDOWS SHOW AND LET IN, BY THE SKY's PHASE (A17's value, FLOOR.md § 4.2) — the stars and the moon in
 * the glazing at night (`skyMarks()`) and the sunlight on the floor by day (`daylight()`). Pure and DOM-free, one answer
 * for both floors: the 2-D painter draws it as SVG, the 3-D floor on its band's canvas and in its ground decal.
 *
 * ⛔ STILL, AND NO FACT OF ITS OWN: nothing here moves or reads a clock. The phase decides whether a mark or a patch is
 * there, a window's place on the wall decides where, so a floor looks the same on every load.
 */

import { skyPaint, sunlit } from './floor-layout.js';

/** The stars and the moon, in scene px: one star per `area` px² of glass, kept `edge` off the frame and `bar` off a mullion. */
const NIGHT = Object.freeze({ area: 900, radii: Object.freeze([1.3, 1.7, 2.2]), edge: 11, bar: 6, sparkle: 5.5, moon: 11, halo: 17 });

/** Where the window's cross mullion stands, as shares of its glazing — the themes' surrounds draw it there. */
const MULLION = Object.freeze({ x: 0.5, y: 0.46 });

const round = (v) => Math.round(v * 100) / 100;
const disc = (x, y, r) => `M${round(x - r)} ${round(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
/** A four-pointed star, its sides curved in to its centre. */
const sparkle = (x, y, r) => `M${round(x)} ${round(y - r)}Q${round(x)} ${round(y)} ${round(x + r)} ${round(y)}Q${round(x)} ${round(y)} ${round(x)} ${round(y + r)}Q${round(x)} ${round(y)} ${round(x - r)} ${round(y)}Q${round(x)} ${round(y)} ${round(x)} ${round(y - r)}Z`;

/** A crescent of a moon of radius `r`, lit from its lower right: the disc's rim, and back along a shallower arc. */
function crescent(x, y, r) {
    const tip = (deg) => `${round(x + r * Math.cos((deg * Math.PI) / 180))} ${round(y + r * Math.sin((deg * Math.PI) / 180))}`;

    return `M${tip(-75)}A${r} ${r} 0 1 1 ${tip(135)}A${round(r * 1.05)} ${round(r * 1.05)} 0 0 0 ${tip(-75)}Z`;
}

/**
 * What a phase's sky shows in one window besides its gradient, as filled paths `{ d, fill, opacity }` in the glazing's own
 * units, drawn in order over the gradient and under the window's surround. The stars are spread evenly over the glass by a
 * low-discrepancy sequence that runs on from window to window, so no two windows show the same sky and no two stars
 * clump; the moon hangs in the floor's middle window alone, in its upper right pane. None in a phase whose sky has neither.
 *
 * @param {{x: number, y: number, w: number, h: number}} glass the window's glazing
 * @param {string|null} phase `skyPhase()`'s, `null` when unset
 * @param {number} index the window's place among the floor's
 * @param {number} count how many windows the floor has
 * @returns {list<{d: string, fill: string, opacity: number}>}
 */
export function skyMarks(glass, phase, index, count) {
    const sky = skyPaint(phase);
    const moon = sky.moon && index === Math.floor(count / 2) ? { x: glass.x + glass.w * 0.74, y: glass.y + glass.h * 0.24 } : null;
    const small = [];
    const bright = [];
    const n = sky.stars ? Math.round((glass.w * glass.h) / NIGHT.area) : 0;

    for (let i = 0; i < n; i++) {
        const k = index * n + i + 1;
        const x = glass.x + NIGHT.edge + ((0.5 + k * 0.7548776662) % 1) * (glass.w - 2 * NIGHT.edge);
        const y = glass.y + NIGHT.edge + ((0.5 + k * 0.5698402910) % 1) * (glass.h - 2 * NIGHT.edge);

        if (Math.abs(x - glass.x - glass.w * MULLION.x) < NIGHT.bar || Math.abs(y - glass.y - glass.h * MULLION.y) < NIGHT.bar
            || (moon !== null && Math.hypot(x - moon.x, y - moon.y) < NIGHT.halo + 3)) {
            continue;
        }

        if (i % 6 === 2) {
            bright.push(sparkle(x, y, NIGHT.sparkle));
        } else {
            small.push(disc(x, y, NIGHT.radii[k % NIGHT.radii.length]));
        }
    }

    return [
        ...(small.length === 0 ? [] : [{ d: small.join(''), fill: '#fff8dc', opacity: 0.8 }]),
        ...(bright.length === 0 ? [] : [{ d: bright.join(''), fill: '#fffdf0', opacity: 0.95 }]),
        ...(moon === null ? [] : [
            { d: disc(moon.x, moon.y, NIGHT.halo), fill: '#fff3cf', opacity: 0.12 },
            { d: crescent(moon.x, moon.y, NIGHT.moon), fill: '#fff3cf', opacity: 0.95 },
        ]),
    ];
}

/**
 * The sunlight's figures (§ 12's *Floor sunlight*): it lies from `gap` px in front of the band's foot, `reach` px deep, its
 * near edge fallen `lean` px to the right of its far one and `spread` px wider; each pane's light keeps `inset` px inside
 * the glass and `bar` px off the mullion. `stops` is its colour and opacity from the band's foot to its near edge.
 */
export const SUNLIGHT = Object.freeze({
    gap: 6, reach: 150, start: 14, lean: 50, spread: 28, inset: 8, bar: 5,
    stops: Object.freeze([Object.freeze([0, '#fff6d2', 0.4]), Object.freeze([0.7, '#fff1bf', 0.18]), Object.freeze([1, '#fff1bf', 0])]),
});

/** The thinnest patch worth drawing, scene px: a sliver past a wall reads as a stain. */
const LEAST = 12;

/**
 * The floor right in front of the band, cut into BAYS a wall or another grid ends: `{ plane, x0, x1 }`, `plane` the index
 * of the grid seen there — the last in draw order, as each is opaque over the ones before it.
 */
function bays(foot, planes, walls) {
    const front = planes.map((p, i) => ({ p, i })).filter(({ p }) => p.y <= foot && p.y + p.h > foot);
    const standing = walls.filter((w) => w.y >= foot && w.y <= foot + w.size);
    const cuts = [...new Set([...front.flatMap(({ p }) => [p.x, p.x + p.w]), ...standing.flatMap((w) => [w.x, w.x + w.size])])].sort((a, b) => a - b);
    const out = [];

    for (let k = 0; k + 1 < cuts.length; k++) {
        const [x0, x1] = [cuts[k], cuts[k + 1]];
        const mid = (x0 + x1) / 2;
        const plane = front.findLast(({ p }) => mid > p.x && mid < p.x + p.w)?.i;

        if (plane === undefined || standing.some((w) => mid > w.x && mid < w.x + w.size)) {
            continue;
        }

        if (out.at(-1)?.plane === plane && out.at(-1).x1 === x0) {
            out.at(-1).x1 = x1;
        } else {
            out.push({ plane, x0, x1 });
        }
    }

    return out;
}

/**
 * THE SUNLIGHT ON THE FLOOR BY DAY (§ 10.6 item 3): under each window's two panes a slanted patch, falling to the right as
 * the scene's one top-left light throws it — and lying on the floor, so it STOPS AT A WALL. Each patch is the slanted
 * figure and the box of floor it is seen within (`within`): the bay its light enters, down to the first wall or the
 * nearer grid lying across it. A pane over a partition lights the floor on each side of it from its own part of the glass.
 *
 * @param {?object} band the scene's band
 * @param {list<{x: number, y: number, w: number, h: number}>} planes the scene's grids, in draw order
 * @param {list<{x: number, y: number, size: number}>} walls the scene's standing walls (`floor-walls.js`)
 * @returns {list<{plane: number, x0: number, x1: number, y0: number, y1: number, left: number, right: number,
 *          within: {x: number, y: number, w: number, h: number}}>} the far edge `x0..x1` at `y0`, the near one
 *          `x0 + left .. x1 + right` at `y1`; `plane` the grid it lies on. None in a phase that is not `sunlit()`
 */
export function daylight(band, planes, walls) {
    if (band === null || !sunlit(band.windows[0]?.sky ?? null)) {
        return [];
    }

    const S = SUNLIGHT;
    const foot = band.y + band.h;
    const y0 = foot + S.gap;
    const y1 = y0 + S.reach;
    const across = bays(foot, planes, walls);

    return band.windows.flatMap((w) => {
        const mid = w.x + w.w / 2;

        return [[w.x + S.inset, mid - S.bar], [mid + S.bar, w.x + w.w - S.inset]].flatMap(([a, b]) => across.flatMap((bay) => {
            const x0 = Math.max(a + S.start, bay.x0);
            const x1 = Math.min(b + S.start, bay.x1);

            if (x1 - x0 < LEAST) {
                return [];
            }

            const near = Math.min(x1 + S.lean + S.spread, bay.x1);
            const meets = (x, size) => x < near && x + size > x0;
            const end = Math.min(
                y1,
                planes[bay.plane].y + planes[bay.plane].h,
                ...planes.slice(bay.plane + 1).filter((p) => p.y > foot && meets(p.x, p.w)).map((p) => p.y),
                ...walls.filter((c) => c.y > foot + c.size && meets(c.x, c.size)).map((c) => c.y),
            );

            return end - y0 < LEAST ? [] : [Object.freeze({
                plane: bay.plane, x0, x1, y0, y1, left: S.lean, right: S.lean + S.spread,
                within: Object.freeze({ x: bay.x0, y: foot, w: bay.x1 - bay.x0, h: end - foot }),
            })];
        }));
    });
}
