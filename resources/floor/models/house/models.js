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
// THE COUCH IS HELD TO THE WORLD's `COUCH` RECORD the same way: its seat's top, its arms' inner faces and its back's front
// face are where that record seats the interns. The floor lengthens it by moving everything right of its middle
// (`furniture.js`'s `lengthened()`), so every vertex stands at one arm or the other and a seat slab runs its whole length.
// `server/tests/Feature/Floor/floor-world-probe.mjs`'s `seating` leg measures the model and reds when one drifts.
//
// THE MONITOR AND THE DESK LAMP ARE HELD TO WHAT STANDS ON A DESK: each box is as deep for its width as
// `server/public/js/floor3d/furniture-placements.js`'s `ON_DESK_DEPTH`, which a sitter is seated clear of, and the
// monitor's screen plate is where `server/public/js/floor3d/monitor-screen.js`'s `MONITOR` lays the screen's picture. The
// seated-body probe and the world probe's `screens` leg measure the models. A lamp's shade is the material `lamp`, which
// `server/public/js/floor3d/look.js`'s `LOOK.glow.lit` lights after dark by that name.
//
// `tools/floor-models/selftest.mjs` holds every model to its box, its triangle cap, three materials at most, and corners
// that turn too little at each joint to be inked as an upright line.

import { block, part, post, tilted } from '../../themes/parts-3d.js';

const DEG = Math.PI / 180;

/** The chords a slab's round corner is cut into. */
const CHORDS = 4;

/** A round corner: its chords' joints on the quarter circle, one straight run to the next, about its centre and over its radius. */
const ROUND = Object.freeze(Array.from({ length: CHORDS + 1 }, (_, i) => [Math.cos(((90 * i) / CHORDS) * DEG), Math.sin(((90 * i) / CHORDS) * DEG)]));

/**
 * A corner of two chords that turns evenly, 30° at each of its three joints: with its middle joint on the circle it would
 * turn 45° there, which the edge rule (`look.js`'s `LOOK.edge.crease`) inks as an upright line.
 */
const COARSE = Object.freeze([[1, 0], [(3 - Math.sqrt(3)) / 2, (3 - Math.sqrt(3)) / 2], [0, 1]]);

/** `p` drawn in the material `name`. */
const of = (name, p) => Object.freeze({ ...p, material: name });

/** A rounded rectangle's outline, `w` by `d` about its middle, its corners of radius `r` drawn as `corner`, turned a quarter at each. */
const outline = (w, d, r, corner) => [[1, 1, (x, y) => [x, y]], [-1, 1, (x, y) => [-y, x]], [-1, -1, (x, y) => [-x, -y]], [1, -1, (x, y) => [y, -x]]]
    .flatMap(([sx, sy, turned]) => corner.map(([cx, cy]) => {
        const [x, y] = turned(cx, cy);

        return [sx * (w / 2 - r) + r * x, sy * (d / 2 - r) + r * y];
    }));

/** What an `extrude` of a rounded rectangle takes: `thick` in all, every edge of both faces bevelled `b`. */
const slab = (w, d, thick, r, b, corner) => ({ points: outline(w, d, r, corner), depth: thick - 2 * b, bevel: b, bevelSize: b });

/** A slab lying flat, `w` across, `d` deep and `h` tall, its foot at height `y`. */
const lying = ({ w, h, d, r, b, y, corner = ROUND }) => part('extrude', slab(w, d, h, r, b, corner), [0, y + b, 0], undefined, [-90, 0, 0]);

/** `p` moved `z` toward the front. */
const moved = (p, z) => Object.freeze({ ...p, at: Object.freeze([p.at[0], p.at[1], p.at[2] + z]) });

/** A slab standing up, `w` across, `h` tall and `d` thick, its foot at height `y` and its back at depth `z`. */
const standing = ({ w, h, d, r, b, y, z, corner = ROUND }) => part('extrude', slab(w, h, d, r, b, corner), [0, y + h / 2, z + b]);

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

/**
 * A lounge seat — the couch or the armchair: a base slab on four square feet, one seat slab from arm to arm, a back slab
 * and, at each end, an arm that is one upright oval cylinder lying front to back.
 *
 * `w`, `h` and `d` are its box; `arm` each arm's thickness in from the box's side and `armTop` its height, which puts the
 * arm's widest point above the seat, where a sitter meets it; `seat` the seat's top; `back` the back slab's thickness, its
 * back on the box's; `foot` a foot's side; `r` the corners' radius in plan, and `backR` the back's.
 */
const lounge = ({ w, h, d, arm, armTop, seat, back, foot, r, backR }) => {
    const lift = 0.055;
    const base = seat * 0.68;
    // the arms and the back stand a little way into the base, and the seat a little way into the arms and the back
    const into = 0.03;
    const armFoot = base - 2 * into;
    const seatDepth = d - back + into;
    const at = w / 2 - foot * 0.75 - arm * 0.2;
    const deep = d / 2 - foot * 0.75 - 0.01;

    return Object.freeze({
        box: Object.freeze({ w, h, d }),
        parts: Object.freeze([
            ...[-at, at].flatMap((x) => [-deep, deep].map((z) => of('legs', block(foot, lift + 0.01, foot, x, 0, z)))),
            of('cover', lying({ w: w - arm * 0.4, h: base - lift, d: d - 0.02, r, b: 0.025, y: lift, corner: COARSE })),
            of('cover', moved(lying({ w: w - 2 * arm + 2 * into, h: seat - base + into, d: seatDepth, r, b: 0.025, y: base - into, corner: COARSE }), d / 2 - seatDepth / 2)),
            of('cover', standing({ w: w - arm, h: h - base + into, d: back, r: backR, b: 0.02, y: base - into, z: -d / 2, corner: COARSE })),
            ...[-1, 1].map((s) => of('cover', part('cylinder', { radius: arm / 2, height: d - 0.03 },
                [s * (w - arm) / 2, (armFoot + armTop) / 2, 0], undefined, [90, 0, 0], [1, 1, (armTop - armFoot) / arm]))),
        ]),
    });
};

/** A couch's size over the world's `COUCH` record's units, up and across: as tall as the floor stands one. */
const COUCH_UNIT = 0.56 / 0.46;

/** The interns' couch, which the floor lengthens to its row, as deep as the floor stands one. */
const COUCH = lounge({
    w: 0.98 * COUCH_UNIT, h: 0.56, d: 0.24,
    arm: 0.0901714 * COUCH_UNIT, armTop: 0.44, seat: 0.28, back: (1 - 0.3198286 / 0.41) * 0.24,
    foot: 0.045, r: 0.05, backR: 0.11,
});

/** The armchair of a lounge corner, at its tile's size. */
const ARMCHAIR = lounge({ w: 0.72, h: 0.64, d: 0.6, arm: 0.14, armTop: 0.5, seat: 0.32, back: 0.13, foot: 0.06, r: 0.08, backR: 0.16 });

/** The loose cushion: one plump pad stood on its edge, leaning back. */
const CUSHION = Object.freeze({
    box: Object.freeze({ w: 0.24, h: 0.16, d: 0.0924 }),
    parts: Object.freeze([of('cover', part('extrude', slab(0.24, 0.1615, 0.064, 0.06, 0.027, ROUND), [0, 0.0784, -0.0048], undefined, [-15, 0, 0]))]),
});

/** How far a monitor leans back from upright, degrees. */
const LEAN = 20;

/**
 * A point of an upright monitor's shell, `y` up from the shell's foot and `z` in front of its back, leant back about that
 * foot, which stands `lift` up and `back` from the box's middle.
 */
const leant = (x, y, z, { lift, back }) => {
    const [, up, out] = tilted([0, y, z], -LEAN);

    return [x, lift + up, back + out];
};

/**
 * A desk's monitor: a round-cornered shell leaning back on a post and an oval foot, its screen a flat plate standing
 * `proud` of the shell's front, `edge` in from the shell's sides — far enough that the plate's square corners reach the
 * edge of the shell's flat front with no margin to spare (they pass it by about 0.0015). The plate's front is the screen's face, which
 * `server/public/js/floor3d/monitor-screen.js`'s `MONITOR` records.
 */
const MONITOR = (() => {
    const shell = { w: 0.96, h: 0.254, d: 0.055, r: 0.05, b: 0.012 };
    const at = { lift: 0.022, back: -0.02 };
    const [edge, proud, plate] = [0.026, 0.004, 0.02];

    return Object.freeze({
        box: Object.freeze({ w: 0.96, h: 0.276, d: 0.25426 }),
        parts: Object.freeze([
            of('metalDark', part('cylinder', { radius: 0.126, height: 0.018 }, [0, 0.009, 0], undefined, [0, 0, 0], [1.4, 1, 1])),
            of('metalDark', post(0.03, 0.12, 0, 0.01, at.back - 0.035)),
            of('metalDark', part('extrude', slab(shell.w, shell.h, shell.d, shell.r, shell.b, COARSE), leant(0, shell.h / 2, shell.b, at), undefined, [-LEAN, 0, 0])),
            of('metal', part('box', { size: [shell.w - 2 * edge, shell.h - 2 * edge, plate] }, leant(0, shell.h / 2, shell.d + proud - plate / 2, at), undefined, [-LEAN, 0, 0])),
        ]),
    });
})();

/**
 * A lamp — the desk's or the standing one: a round shade on a stem and a round foot.
 *
 * `w`, `h` and `d` are its box. `shade` is the height of its shade's lower rim; the shade is as wide as the box at that
 * rim and `crown` of it at the top. Its underside is closed by a shallow cone rising from the rim to the stem, which a
 * camera near floor level sees. `foot` and `footH` are the foot's radius and height, `stem` the stem's radius.
 */
const lamp = ({ w, h, d, shade, crown, foot, footH, stem }) => {
    const [rim, top] = [w / 2, (w / 2) * crown];
    const drop = h - shade;

    return Object.freeze({
        box: Object.freeze({ w, h, d }),
        parts: Object.freeze([
            of('metal', post(foot, footH, 0, 0, 0)),
            of('metal', post(stem, shade + drop / 2 - footH, 0, footH, 0)),
            // a lathe a surface, so each rim between two is a crease and carries a line: one profile is shaded round as one
            ...[[0, h], [top, h - drop * 0.06], [rim, shade], [0, shade + drop * 0.3]]
                .flatMap((to, i, profile) => (i === 0 ? [] : [of('lamp', part('lathe', { points: [profile[i - 1], to] }, [0, 0, 0]))])),
        ]),
    });
};

/**
 * The lamp on a desk, its box as deep for its width as `furniture-placements.js`'s `ON_DESK_DEPTH` says: the round shade
 * stands clear of that box's front and back.
 */
const DESK_LAMP = lamp({ w: 0.272, h: 0.4, d: 0.272 * 1.154701, shade: 0.175, crown: 0.68, foot: 0.095, footH: 0.026, stem: 0.014 });

/** The standing lamp, at its tile's size. */
const FLOOR_LAMP = lamp({ w: 0.4, h: 1.28, d: 0.4, shade: 1, crown: 0.68, foot: 0.15, footH: 0.035, stem: 0.02 });

export const MODELS = Object.freeze({
    desk: DESK, chair: CHAIR, sideTable: COUCH, armchair: ARMCHAIR, cushion: CUSHION, monitorFrame: MONITOR, deskProps: DESK_LAMP, 'floor-lamp': FLOOR_LAMP,
});
