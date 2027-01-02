// THE HOUSE's OWN 3-D FURNITURE MODELS — the pieces the 3-D floor builds in code: each kind the kind map
// (`../kenney-furniture-kit/map.js`) lists in `BUILT`, as `{ box, parts }` (`docs/design/plan-15491-rounder-3d-furniture.md`
// § 3). Data, nothing computed from the page.
//
// - `box` is the model's `{ w, h, d }`, world units: centred on the origin in plan, its foot at `y` 0, its front at `+z`.
//   It is what the floor stretches onto a placement, so every part lies inside it;
// - a part is the themes' shared vocabulary (`../../themes/parts-3d.js`) with a `material` name where a theme's part
//   carries a colour. The kind map's `PAINT` gives each material its colour in every theme, so one model serves them all.
//
// THE CHAIR IS HELD TO THE WORLD's `CHAIR` RECORD (`server/public/js/floor/floor-world.js`) BY FRACTIONS OF ITS BOX: the
// cushion's top, the arms and the back pad stand inside the boxes a sitter is fitted to (`chairSolids()`), at every width
// and height a chair is stretched to. `server/tests/Feature/Floor/seated-body-probe.mjs` reds when one leaves them.
//
// `tools/floor-models/selftest.mjs` holds every model to its box, its triangle cap, three materials at most, and corners
// that turn too little at each joint to be inked as an upright line.

import { block, part, post } from '../../themes/parts-3d.js';

const DEG = Math.PI / 180;

/** The chords a slab's corner is cut into, their joints on the quarter circle. */
const CHORDS = 4;

/** `p` drawn in the material `name`. */
const of = (name, p) => Object.freeze({ ...p, material: name });

/** A rounded rectangle's outline, `w` by `d` about its middle, its corners of radius `r`. */
const outline = (w, d, r) => [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].flatMap(([sx, sy, from]) =>
    Array.from({ length: CHORDS + 1 }, (_, i) => {
        const a = (from + (90 * i) / CHORDS) * DEG;

        return [sx * (w / 2 - r) + r * Math.cos(a), sy * (d / 2 - r) + r * Math.sin(a)];
    }));

/** What an `extrude` of a rounded rectangle takes: `thick` in all, every edge of both faces bevelled `b`. */
const slab = (w, d, thick, r, b) => ({ points: outline(w, d, r), depth: thick - 2 * b, bevel: b, bevelSize: b });

/** A slab lying flat, `w` across, `d` deep and `h` tall, its foot at height `y`. */
const lying = ({ w, h, d, r, b, y }) => part('extrude', slab(w, d, h, r, b), [0, y + b, 0], undefined, [-90, 0, 0]);

/** A slab standing up, `w` across, `h` tall and `d` thick, its foot at height `y` and its back at depth `z`. */
const standing = ({ w, h, d, r, b, y, z }) => part('extrude', slab(w, h, d, r, b), [0, y + h / 2, z + b]);

/** The desk: a thick moulded top over a rounded body, four drawers on its sitter's side and a plain panel on the room's. */
const DESK = Object.freeze({
    box: Object.freeze({ w: 1.8, h: 0.5472, d: 0.6 }),
    parts: Object.freeze([
        of('top', lying({ w: 1.8, h: 0.08, d: 0.6, r: 0.1, b: 0.03, y: 0.4672 })),
        of('body', lying({ w: 1.64, h: 0.44, d: 0.48, r: 0.07, b: 0.03, y: 0.035 })),
        of('body', block(1.5, 0.04, 0.36, 0, 0, 0)),
        of('top', block(1.3, 0.28, 0.012, 0, 0.115, -0.243)),
        ...[-0.4, 0.4].flatMap((x) => [0.345, 0.165].flatMap((y) => [
            of('top', block(0.7, 0.15, 0.012, x, y - 0.075, 0.243)),
            of('knob', part('sphere', { r: 0.024 }, [x, y, 0.262])),
        ])),
    ]),
});

/** One arm, on the side `s`: up out of the cushion, back along the arm's top line, and up into the back pad. */
const arm = (s) => part('tube', {
    points: [[s * 0.2437, 0.245, 0.086], [s * 0.2437, 0.38, 0.11], [s * 0.2437, 0.42, 0.02], [s * 0.2437, 0.42, -0.12], [s * 0.2, 0.53, -0.155]],
    radius: 0.019,
}, [0, 0, 0]);

/** The desk chair, at the size a desk's own empty chair stands: a cushion and an oval back pad on a round foot. */
const CHAIR = Object.freeze({
    box: Object.freeze({ w: 0.54, h: 0.7473, d: 0.3866 }),
    parts: Object.freeze([
        of('frame', post(0.15, 0.036, 0, 0, 0)),
        of('frame', post(0.027, 0.19, 0, 0.03, 0)),
        of('cushion', lying({ w: 0.54, h: 0.086, d: 0.3866, r: 0.1, b: 0.03, y: 0.2012 })),
        of('cushion', standing({ w: 0.484, h: 0.3043, d: 0.0762, r: 0.12, b: 0.025, y: 0.443, z: -0.1933 })),
        of('frame', arm(-1)),
        of('frame', arm(1)),
    ]),
});

export const MODELS = Object.freeze({ desk: DESK, chair: CHAIR });
