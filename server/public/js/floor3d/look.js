/**
 * THE 3-D FLOOR's LOOK — every figure of the light rig, the toon ramp, the ground shade, the slab the room stands on, the
 * walls' dress, the furniture's edges and what glows after dark, in one place: `FLOOR.md` § 12's *Floor 3-D light*,
 * *Floor 3-D ramp*, *Floor 3-D ground shade*, *Floor 3-D pixel ratio*, *Floor 3-D backdrop*, *Floor 3-D wall dress*,
 * *Floor 3-D furniture edge* and *Floor 3-D night glow* rows, derived in `docs/design/plan-13033-stage2-3d-floor.md` § 14.
 * Pure — no Three, no DOM — so `tests/Feature/Floor/look-probe.mjs` and `glow-probe.mjs` read it under node.
 * `floor3d/floor-paint.js` lights the scene from it, `floor3d/toon.js` builds the ramp from it,
 * `floor3d/shade-rects.js` sizes the shade and the glows on the floor and the desks from it, `floor3d/room-paint.js`
 * stands the slab and dresses the walls by it, `floor3d/ink.js` draws the furniture's edges by it and
 * `floor3d/furniture.js` lights the lamps' shades and the tank's water by it; nothing else in `floor3d/` writes one of
 * these figures.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ NOTHING CLIPS, SO NO TONE CURVE: a toon face is its colour times `(sun × ramp + hemisphere) / π` (Three's toon
 * shading: the gradient map's value times the light, and the Lambert `1/π`), so the two intensities sum to π and a
 * white up-facing face is exactly its own colour. `upFace()` is that sum per channel, which the probe holds between 0.75
 * and 1 in every phase.
 *
 * ⛔ THE RAMP IS SAMPLED AS THE SHADER SAMPLES IT: `dot(N, L)` maps to `dot · 0.5 + 0.5` across the texels with nearest
 * filtering, so texel `i` covers `dot` from `-1 + i/8` (16 texels); `rampAt()` is that lookup.
 *
 * ⛔ NO PHASE IS NAMED HERE: which hour is which phase is `floor/floor-layout.js`'s `skyPhase()`, and how dark a phase
 * is — how brightly the lamps, the screens and the tank glow in it — is its `SKY_PAINT`'s `city_lit`, the share of the
 * city's windows lit (`glowLevel()`): none by day, more at dusk than at dawn, the most at night.
 *
 * ⛔ A DESK's GLOW IS DRAWN UNDER ITS DESK's TREATMENT (§ 7.3, `desk/desk-poses.js`'s `LIGHTING`), as every other pixel
 * of the desk is: a glow on its top keeps `fade` of its strength and `saturation` of its colour (`treated()`), so a
 * dimmed or dark desk's screen glows dimmer and a catching-up desk's greyer, as the 2-D floor draws that desk's lit
 * monitor; a screen that is off throws none.
 */

import { SKY_PAINT } from '../floor/floor-layout.js';
import { SUNLIGHT } from '../floor/window-light.js';
import { LIGHTING } from '../desk/desk-poses.js';

const freeze = (o) => Object.freeze(o);

export const LOOK = freeze({
    /** The sun: its direction from its target (§ 10.4 item 5's top-left) and its intensity. */
    sun: freeze({ direction: freeze([-0.24, 0.8, 0.55]), intensity: 1.1 }),
    /** The hemisphere light: its intensity and its ground colour, every phase. */
    hemi: freeze({ intensity: 2.04, ground: '#c9b8c4' }),
    /** By A17's sky phase (the windows' own, `unset` when the room has none): the hemisphere's sky and the sun's colour. */
    phases: freeze({
        day: freeze({ sky: '#ffffff', sun: '#fff6e6' }),
        unset: freeze({ sky: '#ffffff', sun: '#fff6e6' }),
        dawn: freeze({ sky: '#fff0ea', sun: '#ffe6cf' }),
        dusk: freeze({ sky: '#f8ecfb', sun: '#ffe2c2' }),
        night: freeze({ sky: '#dfe4ff', sun: '#ffe9c4' }),
    }),
    /** The one toon ramp: 16 texels, `dot(N, L)` below 0 → 0, to 0.5 → 0.45, to 0.75 → 0.90, above → 1. */
    ramp: freeze([0, 0, 0, 0, 0, 0, 0, 0, 0.45, 0.45, 0.45, 0.45, 0.9, 0.9, 1, 1]),
    /** The device pixel ratio's cap. */
    pixelRatio: 2,
    /**
     * The furniture's edges (`FLOOR.md` § 12's *Floor 3-D furniture edge* row; `floor3d/ink.js` draws them): a crease
     * is where two faces' shading normals part by more than `crease` degrees; its line is `width` CSS px across, the fill
     * mixed `ink` of the way to the theme's line colour (the 2-D paint rules' line, `themes/paint.js`'s `brushes()`); and
     * the rim is a band `rim.width` CSS px past the line, mixed up to `rim.strength` toward the theme's highlight.
     */
    edge: freeze({ crease: 40, width: 1.25, ink: 0.5, rim: freeze({ width: 3, strength: 0.35 }) }),
    /**
     * The ground shade: plum, and the warm pool's colour; each kind's half extents, corner rounding, fade (units, or a
     * share of a body's height `h`) and strength; and the decal's lift over what it lies on.
     */
    shade: freeze({
        plum: '#3d2b3c',
        warm: '#ffd9a0',
        lift: 0.003,
        body: freeze({ radius: 0.16, round: 1, soft: 0.14, strength: 0.3 }),
        furniture: freeze({ round: 0.35, soft: 0.12, strength: 0.26 }),
        wall: freeze({ round: 0, soft: 0.28, strength: 0.2 }),
        pool: freeze({ kind: 'floor-lamp', round: 1, soft: 1.1, strength: 0.16 }),
        /** The sunlight under the windows by day: a decal adds its colour, so it is weaker here than the 2-D floor's wash. */
        sun: freeze({ colour: SUNLIGHT.stops[1][1], round: 0.1, soft: 0.24, strength: 0.07 }),
        /** The slab's dropped shade, on the stage's backdrop round the slab's foot: darker than the backdrop's deepest. */
        drop: freeze({ colour: '#05060b', round: 0, soft: 0.9, strength: 0.6 }),
    }),
    /**
     * What glows after dark, each at its full strength at the darkest phase and at `glowLevel()` of it in another. `lit`:
     * each `kind/material` drawn lit from within — a built material by its name in the kind map, a first-party piece's
     * see-through parts as `glass` — in `colour`. `screen`: a lit screen's glow on its desk's top, between the monitor and
     * its sitter; `lamp`: a desk lamp's pool on its desk's top, round its foot. Each lies inside its desk's top and fades
     * over `soft` of its smaller half extent (`shade-rects.js`'s `deskGlows()`).
     */
    glow: freeze({
        lit: freeze({
            'floor-lamp/lamp': freeze({ colour: '#ffd9a0', strength: 0.55 }),
            'deskProps/lamp': freeze({ colour: '#ffd9a0', strength: 0.55 }),
            'aquarium/glass': freeze({ colour: '#7fe3f0', strength: 0.7 }),
        }),
        screen: freeze({ colour: '#9fe8dc', strength: 0.32, soft: 0.7 }),
        lamp: freeze({ colour: '#ffd9a0', strength: 0.3, soft: 0.8 }),
    }),
    /** The slab under the floor, world units deep: a diorama's base, about a sixth of the room's height. */
    slab: freeze({ depth: 0.24 }),
    /**
     * The dress on every side wall and partition, world units (`wallTrim()`): the cap along a wall's top, overhanging each
     * face by `over` and standing `lift` above the top; the skirting at its foot; and the rail at the house theme's band
     * rail (its 8 px, 54 px above the band's foot, at the band's 100 px a unit), each `proud` of the wall's faces.
     */
    trim: freeze({
        cap: freeze({ h: 0.035, over: 0.016, lift: 0.008 }),
        skirting: freeze({ h: 0.08, proud: 0.008 }),
        rail: freeze({ y: 0.46, h: 0.08, proud: 0.012 }),
    }),
});

/** The phase a scene's windows show (`band.windows[].sky`, A17's value), `unset` when it has none. */
export function phaseOf(sceneIn) {
    const sky = sceneIn?.band?.windows?.[0]?.sky ?? null;

    return Object.hasOwn(LOOK.phases, sky ?? '') ? sky : 'unset';
}

/** The darkest phase's share of the city's windows lit: the share at which a glow is at its full strength. */
const DARKEST = Math.max(...Object.values(SKY_PAINT).map((p) => p.city_lit));

/**
 * How brightly things glow in `phase`, 0 to 1: the share of the city's windows its sky lights (`city_lit`) against the
 * darkest phase's — 0 by day, and stepping up through dawn and dusk to 1 at night as the windows do.
 */
export function glowLevel(phase) {
    return SKY_PAINT[phase].city_lit / DARKEST;
}

/** Whether a floor lamp throws its pool in `phase`: whenever anything glows. */
export function poolShows(phase) {
    return glowLevel(phase) > 0;
}

/** Filter Effects Level 1's luminance weights, which its `saturate()` matrix mixes toward — the desks' treatment's. */
export const LUMA = freeze([0.213, 0.715, 0.072]);

/**
 * A `#rrggbb` colour under a desk's `lighting`'s saturation, as `desk-light.js`'s shader treats a pixel as shown: mixed
 * toward its luminance by `saturation`, in sRGB. The treatment's `fade` is not applied: a glow keeps it as strength.
 */
export function treated(hex, lighting) {
    const { saturation } = LIGHTING[lighting];
    const c = srgb(hex);
    const y = c.reduce((s, v, i) => s + v * LUMA[i], 0);

    return `#${c.map((v) => Math.round(Math.min(1, Math.max(0, y + (v - y) * saturation)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** The ramp's value at `dot(N, L)`, as the shader's nearest lookup reads it. */
export function rampAt(dot) {
    const n = LOOK.ramp.length;

    return LOOK.ramp[Math.min(n - 1, Math.max(0, Math.floor(((dot + 1) / 2) * n)))];
}

/** The sun's direction, unit length. */
export function sunDirection() {
    const [x, y, z] = LOOK.sun.direction;
    const l = Math.hypot(x, y, z);

    return [x / l, y / l, z / l];
}

/** A `#rrggbb` colour's sRGB channels, 0–1. */
export function srgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

/** A `#rrggbb` colour's channels in linear light — the sRGB transfer the renderer's colour management applies. */
export function linear(hex) {
    return srgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
}

/**
 * The slab the room stands on: the floor's own slab (`world.slab`, the extent's box at the plane) carried down `LOOK.slab`'s
 * depth, its top the plane `y = 0`. `{ x, y, z, w, h, d }`, its min corner and size, world units.
 */
export function slabBox(world) {
    const { x, z, w, d } = world.slab.box;

    return { x, y: -LOOK.slab.depth, z, w, h: LOOK.slab.depth, d };
}

/**
 * A wall's dress as drawn at height `h` (its full `box.h`, or lower while the cut-away lowers it): `{ cap, skirting, rail }`,
 * each a box `{ x, y, z, w, h, d }` (min corner and size) or `null` where it is not drawn. Each is the wall's box grown past
 * every face, so none shares a plane with the wall; and they never overlap in height, so none shares a plane with another:
 * the cap is the top of what stands (none once a lintel has lowered to nothing), the skirting runs from the floor to under
 * the cap on a wall standing on the floor, and the rail is drawn only up to the cap's foot and only on a wall whose body
 * reaches down past it — so a wall lowered to its foot strip carries its cap and skirting and no rail.
 */
export function wallTrim(box, h) {
    const { cap, skirting, rail } = LOOK.trim;
    const top = box.y + h;
    const under = top - Math.min(cap.h, h);
    const grown = (by, from, to) => (to - from <= 0 ? null : { x: box.x - by, y: from, z: box.z - by, w: box.w + 2 * by, h: to - from, d: box.d + 2 * by });

    return {
        cap: h <= 0 ? null : grown(cap.over, under, top + cap.lift),
        skirting: box.y > 0 ? null : grown(skirting.proud, 0, Math.min(skirting.h, under)),
        rail: box.y > rail.y ? null : grown(rail.proud, rail.y, Math.min(rail.y + rail.h, under)),
    };
}

/**
 * The walls' colours from the floor's theme `palette`: the body in its partition colour, the cap in its partition cap — the
 * colour the cab's door view tops a partition with, and the 2-D cottage plane's cap rail — the skirting and the rail in the
 * band's own. With no palette (the theme module failed to load, § 9 F14) every part is `fallback`, as the 2-D floor draws
 * its walls in one flat fill.
 */
export function wallPaint(palette, fallback) {
    if (palette === undefined || palette === null) {
        return { body: fallback, cap: fallback, skirting: fallback, rail: fallback };
    }

    return { body: palette.view.partition, cap: palette.view.partition_cap, skirting: palette.wall.skirting_top, rail: palette.wall.rail };
}

/**
 * The floor's boards as an up-facing face shows them in `phase`, sRGB channels 0–1: the colour a faded desk fades toward
 * (`desk-light.js`), as the 2-D desk fades into the floor under it. The theme's `floor.boards` in `palette`, or `fallback`
 * with no palette (§ 9 F14), lit by `upFace()` and converted back to the pixel as shown.
 */
export function boardsShown(palette, fallback, phase) {
    const hex = palette === undefined || palette === null ? fallback : palette.floor.boards;
    const light = upFace(phase);

    return linear(hex).map((c, i) => {
        const v = Math.min(1, c * light[i]);

        return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    });
}

/** An up-facing face's light in `phase`, per channel in linear light: a white face is drawn at this share of white. */
export function upFace(phase) {
    const { sky, sun } = LOOK.phases[phase];
    const top = rampAt(sunDirection()[1]);
    const s = linear(sun);
    const h = linear(sky);

    return [0, 1, 2].map((c) => (LOOK.sun.intensity * top * s[c] + LOOK.hemi.intensity * h[c]) / Math.PI);
}
