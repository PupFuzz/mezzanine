/**
 * THE FLOOR AS A WORLD — the scene (`floor/scene.js`'s `buildScene()`, the one decision about what stands where) lifted
 * into the stage-1 world: boxes, placed pieces, placed characters, label anchors, and the timelines of what moves off a
 * walker (the leaves, the birds), in world units. Pure, frozen, no DOM
 * and no Three — the 3-D floor's renderer (`floor3d/`, slice 4) draws it and decides nothing.
 * `docs/design/plan-13033-stage2-3d-floor.md` § 3.1 (card#13033 stage 2 slice 2); `docs/design/FLOOR.md` § 11's AT-D3-38.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE WORLD (§ 12's *Building view unit*): a world unit is `UNIT` scene px, `y` is up, and a floor is a
 * slab centred on `x` whose front edge — the drawing's bottom, where the overflow strip is — is at `+z`. `worldOf(slab,
 * point)` is the one map from a scene-px point to a world point on a slab; `floorSlab()` is the one
 * floor's slab, its top at `y = 0`. So every plan point the scene computes — a desk's foot, a walker's `pointAt()`, a
 * wall's cell — becomes a world point by one function, and nothing is placed twice.
 *
 * ⛔ THE FLOOR IS THE SCENE's EXTENT BELOW THE BAND: the band (§ 4.2's back wall) is drawn above the floor in the
 * picture, and in the world it is a wall standing on the floor's back edge, so its picture rows are HEIGHTS (`band`),
 * never floor.
 *
 * ⛔ DEPTH AGAINST HEIGHT (plan § 3.1's split, `anchor3d()`): the scene is a plan whose `y` is depth, except for what the
 * 2-D layout draws ABOVE a thing's foot — a bubble, a nameplate, the facts — whose offset above the foot is a HEIGHT. A
 * desk's element stands at the desk's own depth (`depth_y`, its furniture foot line) and at the height its centre is
 * drawn above the desk's foot: its sitter's feet, or the desk's foot line with nobody in it. The status and the bubble
 * stand by the sitter instead, at its depth and beside it, the bubble over the status, and so does a work act's prop, at the
 * desk's top on the other side (`anchorPoint()`, `PIN`).
 *
 * ⛔ IT ADDS NO FACT AND READS NO FIELD THE SCENE DOES NOT CARRY (the scene's header's rule): every string on a label is
 * the scene's element's own, every wall the scene's `walls` (`floor/floor-walls.js`, the door view's classification),
 * every walker the scene's effect with its legs. The heights are the door view's centimetres (`floor/door-view.js`) over
 * its `SCALE` and `UNIT`, so the floor through the cab's doors and the floor in 3-D agree with no new constant.
 *
 * ⛔ WHICH WAY A DESK FACES (plan § 3.4, the operator's ruling of 2026-10-06 and answer Q4 of 2026-11-11): the sitter is
 * on the BAND side of the desk — behind it as the 2-D viewer sees it, facing `+z` — the drawers face the sitter, the
 * monitor faces its sitter and an intern's laptop its intern. A sitter's line is half the slab's depth behind the slab's
 * back edge (no figure in the scene places a chair in plan); it sits there on its chair's seat, `SEAT_Y_U` up, and its
 * chair (`chair`, `chairAt()`) stands with its front on that line until a body drawn on it refits it
 * (`floor3d/seat-fit.js`).
 *
 * ⛔ WHICH WAY AN INTERN's SEAT FACES IS ITS DESK's DECLARATION (plan § 15.7): the scene's desk carries `seat_facing`
 * (`desk-layout.js`'s `SEAT_FACING`), the step in plan from a seat to the floor in front of it. Each couch and each intern
 * at the desk is turned to it (`turnOf()`: its `turn` about `y`, the kit's front being `+z`), and an intern walker's step
 * onto its seat is measured along it (`walkerAt()`).
 *
 * ⛔ A PIECE STANDS AGAINST THE WALL ITS TILE TOUCHES, ITS BACK TO IT (rule W, plan § 15.3): a standing tile's rect is a
 * picture, its foot line a picture-height in front of the wall an author drew it against. So a piece the scene read a
 * wall for (`floor-walls.js`'s `standingAgainst()`, the entry's `against` and `face`) stands with its back on that wall's
 * face, turned to face the room — `π` off a wall in front of it, `±π/2` off a side wall, along the tile's foot strip —
 * and one the scene read none for stands behind its foot line, its front on it. Its `anchor` names the face on `at`, and
 * its `plan` the box its body is fitted inside — its obstacle rect reaching to the wall's face — so a model deeper than
 * its tile allows, once turned, shrinks in plan rather than standing in a lane or in its neighbour. The snack tables and
 * the restroom door carry no reading and stand centred on their foot line as they always have; obstacles and routes
 * read the rects, which rule W leaves alone.
 *
 * `tests/Feature/Floor/floor-world-probe.mjs` drives it over the harness's scenes (`TheFloorIsTheScenesThirdRendererTest`).
 */

import { COUCH_FOOTPRINT, FOOT_UNDER_SLAB, LINE, STOOL_H, STOOL_PITCH, STOOL_W, couchFootprint, internOverdraw, union, walkerCharacter } from './desk-layout.js';
import { deskSlab, monitorFrame, rugAround } from './desk-geometry.js';
import { DESK_H, MONITOR_TOP, PARTITION_H, ROOM_H, SCALE } from './door-view.js';
import { CAB, CAB_FITTINGS } from './cab-paint.js';
import { cabSpan, pointAt } from './route.js';
import { ELEVATOR_DOOR } from './walk-parts.js';
import { RESTROOM_DOOR } from './map-tiles.js';
import { PET_AT_REST, PET_BED } from './pet.js';
import { BIRD_LIFT, HOP_SCALE, arcLift } from './bird.js';
import { keyOf } from '../wire/seat-key.js';

/** Scene px per world unit (§ 12's *Building view unit*). */
export const UNIT = 100;

/** The heights, in world units: the door view's centimetres over its `SCALE` (cm per scene px) and `UNIT`. */
export const ROOM_H_U = ROOM_H / SCALE / UNIT;
export const PARTITION_H_U = PARTITION_H / SCALE / UNIT;
export const DESK_H_U = DESK_H / SCALE / UNIT;
export const MONITOR_TOP_U = MONITOR_TOP / SCALE / UNIT;

/**
 * THE COUCH's PROPORTIONS — the built couch's (`resources/floor/models/house/models.js`). `w`, `h` and `d` are the units
 * the other figures are written in, not a size: its box across (`w`), up (`h`) and deep (`d`), its seat's top (`seat.y`),
 * the seat's extent across from the box's left (`seat.left`, `seat.right` — at the arms' inner faces) and its depth back
 * from the front to the couch's back (`seat.back`; the front is `+z`).
 * `floor-world-probe.mjs` measures the model and reds when one of its proportions drifts from this record.
 * Every vertex of the model stands at one arm or the other, so the couch lengthens by moving its right arm out with the
 * arm keeping its thickness (`floor3d/furniture.js`), and its seat spans the arms' inner faces at every length. It stands
 * as deep as the layout's footprint (`desk-layout.js`'s `COUCH_FOOTPRINT`), so an aisle is left in front of each row.
 */
export const COUCH = Object.freeze({ w: 0.98, h: 0.46, d: 0.41, seat: Object.freeze({ y: 0.23, left: 0.0901714, right: 0.8898285, back: 0.3198286 }) });

/**
 * The couch's scale, world units per unit of `COUCH`, up and across: its back rises half an intern above its seat — to under its
 * interns' chins, as decision 86's couch does (`FLOOR.md` § 10.6), an intern's head being at least the top half of its
 * height (plan § 3.3's chibi) — so the seat's height and the arms' thickness follow from it. Its depth is the footprint's.
 */
export const COUCH_SCALE = (STOOL_H / UNIT / 2) / (COUCH.h - COUCH.seat.y);

/** An intern's seat height on its couch, in units: the record's seat at the couch's scale. */
export const COUCH_SEAT_Y = COUCH_SCALE * COUCH.seat.y;

/**
 * How far each arm's inner face stands off the nearest intern's frame (`internOverdraw()`, which holds every chibi's
 * ink), in units: half the gap the 2-D floor leaves between two neighbouring seats.
 */
export const COUCH_MARGIN = (STOOL_PITCH - STOOL_W) / 2 / UNIT;

/**
 * THE DESK CHAIR's PROPORTIONS — the built chair's (`resources/floor/models/house/models.js`), its box's front face at
 * `+z`. `w`, `h` and `d` are the units the other figures are written in, not a size: `chairSolids()` reads each figure as
 * a fraction of the box a chair is placed in. The box across (`w`), up (`h`) and deep (`d`); the seat cushion's top (`seat.y`);
 * each arm's thickness in from the box's side (`arm.w`), its top (`arm.y`) and how far its front stands back of the box's
 * front (`arm.front`); the back pad's foot (`back.y`) and how far its front face stands back of the box's front
 * (`back.front`). `chairSolids()` stands the chair as these four boxes, which hold every vertex of the model
 * — `seated-body-probe.mjs` stands the model and reds when one falls outside them.
 */
export const CHAIR = Object.freeze({
    w: 0.33495,
    h: 0.6076,
    d: 0.3143,
    seat: Object.freeze({ y: 0.2335 }),
    arm: Object.freeze({ w: 0.0326, y: 0.364, front: 0.0453 }),
    back: Object.freeze({ y: 0.36, front: 0.2523 }),
});

/**
 * A sitter's seat height, units: its feet stand `FOOT_UNDER_SLAB` under the desk's top on the 2-D floor, so in 3-D its
 * chair's seat stands that far under the desk's top, and the desk's top crosses the body where the 2-D desk crosses it.
 */
export const SEAT_Y_U = DESK_H_U - FOOT_UNDER_SLAB / UNIT;

/** The chair's scale in depth, world units per unit of `CHAIR` — and up, for a seat at `SEAT_Y_U`. */
export const CHAIR_SCALE = SEAT_Y_U / CHAIR.seat.y;

/**
 * A desk chair fitted round a seated body (plan § 3.4's chair): its seat's top at `seat` (`SEAT_Y_U`, or raised for a
 * body whose face would sit below the desk's top — `floor3d/seat-fit.js`), centred across on `x` and as wide as puts each
 * arm's inner face `half` from it, its back pad's front face at depth `padFront`, and as deep as a chair at `SEAT_Y_U` —
 * the placement `{ at, w, h, d }` `floor3d/furniture.js` fits the built chair to (`at` its foot's centre).
 */
export function chairAt(x, padFront, half, seat = SEAT_Y_U) {
    const d = CHAIR.d * CHAIR_SCALE;
    const w = (2 * half * CHAIR.w) / (CHAIR.w - 2 * CHAIR.arm.w);

    return Object.freeze({ at: Object.freeze({ x, y: 0, z: padFront + CHAIR.back.front * CHAIR_SCALE - d / 2 }), w, h: (CHAIR.h * seat) / CHAIR.seat.y, d });
}

/**
 * The boxes a chair placed by `chairAt()` stands as — `seat` (the box's footprint up to the cushion's top), `armL`,
 * `armR` and `back` — each `{ min, max }` in world units.
 */
export function chairSolids(chair) {
    const { at, w, h, d } = chair;
    const [across, upScale, deep] = [w / CHAIR.w, h / CHAIR.h, d / CHAIR.d];
    const [left, right, front, back] = [at.x - w / 2, at.x + w / 2, at.z + d / 2, at.z - d / 2];
    const up = (y) => at.y + y * upScale;
    const box = (x0, y0, z0, x1, y1, z1) => Object.freeze({ min: Object.freeze({ x: x0, y: y0, z: z0 }), max: Object.freeze({ x: x1, y: y1, z: z1 }) });
    const armFront = front - CHAIR.arm.front * deep;

    return Object.freeze({
        seat: box(left, at.y, back, right, up(CHAIR.seat.y), front),
        armL: box(left, up(CHAIR.seat.y), back, left + CHAIR.arm.w * across, up(CHAIR.arm.y), armFront),
        armR: box(right - CHAIR.arm.w * across, up(CHAIR.seat.y), back, right, up(CHAIR.arm.y), armFront),
        back: box(left, up(CHAIR.back.y), back, right, up(CHAIR.h), front - CHAIR.back.front * deep),
    });
}

/**
 * The turn about `y`, radians, that brings a piece's front — the kit's `+z` — to face along a plan step `facing` (scene px
 * axes, `y` down the screen being `+z`): the sign rule W's turns and a walker's heading (`body-paint.js`) both keep.
 */
export function turnOf(facing) {
    return Math.atan2(facing.x, facing.y);
}

/**
 * A desk's couches (decision 86: a couch a row of its side table's seats, as long as that row's places), each as the
 * box the furniture fits the lengthened model's box to — `at` its foot's centre, `w`, `h`, `d`, in world units, turned
 * `turn` about `y` (its desk's seat facing, `turnOf()`). The seats
 * are the side table's own (`seat_at`, offsets inside the table; a row's foot line is a seat's foot), each row's arms'
 * inner faces (`left`, `right`) `COUCH_MARGIN` outside its first and last interns' frames, and its depth and front edge
 * the row's footprint's (`couchFootprint()`), so each intern's foot is on its seat and the aisle in front stays clear.
 * Its `w` runs along the row and its `d` down the screen, as the row's footprint does, so a couch turned off `0` stands
 * on its footprint only once the footprint is laid along the facing (plan § 15.7.4).
 *
 * @param {object} e the desk's `side-table` element
 * @param {function(object): object} at the scene-px-to-world map of the floor's slab
 * @param {number} turn the desk's seats' turn
 */
function couchesOf(e, at, turn) {
    const rows = new Map();

    for (const s of e.seat_at) {
        const foot = e.y + s.dy + e.seat.h;

        rows.set(foot, [...(rows.get(foot) ?? []), e.x + s.dx]);
    }

    return [...rows].map(([foot, xs]) => {
        const first = internOverdraw({ x: Math.min(...xs), y: 0, w: e.seat.w, h: 0 });
        const last = internOverdraw({ x: Math.max(...xs), y: 0, w: e.seat.w, h: 0 });
        const plan = couchFootprint(xs.map((x) => ({ x, w: e.seat.w, foot })));
        const p = at({ x: first.x, y: foot });
        const left = p.x - COUCH_MARGIN;
        const right = p.x + (last.x + last.w - first.x) / UNIT + COUCH_MARGIN;
        const front = at({ x: first.x, y: plan.y + plan.h }).z;
        const boxLeft = left - COUCH_SCALE * COUCH.seat.left;
        const boxRight = right + COUCH_SCALE * (COUCH.w - COUCH.seat.right);

        return Object.freeze({
            at: Object.freeze({ x: (boxLeft + boxRight) / 2, y: p.y, z: front - plan.h / UNIT / 2 }),
            w: boxRight - boxLeft,
            h: COUCH_SCALE * COUCH.h,
            d: plan.h / UNIT,
            turn,
        });
    });
}

/** Centimetres in world units: the door view's `SCALE` (cm per scene px) and `UNIT`, as every height here. */
const cmU = (cm) => cm / SCALE / UNIT;

/**
 * THE CAB BEHIND THE BAND's DOORWAY, IN UNITS — § 12's *Cab interior* room (`cab-paint.js`'s `CAB`, `CAB_FITTINGS`) as
 * the 2-D band cab draws it: `drawCabInterior()` fits the room's cross-section to the doorway it is seen through, so
 * here the cab's open front IS the band's doorway (`door`: its left edge `x`, its width `w` and height `h`, units) on the
 * band's face (`z`), and it runs back `CAB.d` at the door view's scale — the depth the 2-D lens (`LANDING`) draws, as
 * its eye's distance is that scale too. So its side walls stand on the jambs and its ceiling on the head, and every
 * corner shows through the open doors. A fitting's measure across is fitted as the width is (`door.w` over `CAB.w`),
 * up as the height is (`door.h` over `CAB.h`), and back at the door view's scale, as `drawCabInterior()` places it.
 * `room` is its box (min corner and size, as a wall's), `kick` the kick plates' height up each side wall, `rails` and
 * `posts` the handrails' bars and the posts they stand off their walls on — the two side walls' first, then the rear
 * wall's (boxes; the bar square in section at its height), and `light` the ceiling light's panel (`x`, `z` its min
 * corner, `w`, `d`) on the ceiling. Every rider's cab spot lies on its floor (`floor-world-probe.mjs`'s `cab` leg).
 */
function cabRoom(door, z) {
    const [across, up] = [door.w / CAB.w, door.h / CAB.h];
    const [w, d, h] = [door.w, cmU(CAB.d), door.h];
    const { kick, rail, light } = CAB_FITTINGS;
    const room = Object.freeze({ x: door.x, y: 0, z: z - d, w, h, d });
    const box = (x, y, bz, bw, bh, bd) => Object.freeze({ x, y, z: bz, w: bw, h: bh, d: bd });
    const [s, off, end] = [rail.h * up, rail.off * across, cmU(rail.end)];
    const y = rail.y * up - s / 2;
    // Each side wall's inner face, and the way into the room from it.
    const walls = [[room.x, 1], [room.x + w, -1]];
    // The rear wall's rail: `rail.end` (fitted across) in from each side wall, `rail.off` (back, at the door view's scale)
    // in front of the rear wall.
    const [rearEnd, rearOff] = [rail.end * across, cmU(rail.off)];
    const rearPosts = [room.x + rearEnd, room.x + w - rearEnd];

    return Object.freeze({
        room,
        kick: kick * up,
        rails: Object.freeze([
            ...walls.map(([wall, into]) => box(wall + into * off - s / 2, y, room.z + end, s, s, d - 2 * end)),
            box(rearPosts[0], y, room.z + rearOff - s / 2, rearPosts[1] - rearPosts[0], s, s),
        ]),
        posts: Object.freeze([
            ...walls.flatMap(([wall, into]) => [room.z + end, z - end].map((at) => box(Math.min(wall, wall + into * off), y, at - s / 2, off, s, s))),
            ...rearPosts.map((at) => box(at - s / 2, y, room.z, s, s, rearOff)),
        ]),
        light: Object.freeze({ x: door.x + (w - light.w * across) / 2, z: room.z + (d - cmU(light.d)) / 2, w: light.w * across, d: cmU(light.d) }),
    });
}

/** How far in front of the back wall's face a bird at the birdhouse stands, in units — clear of the band's picture. */
const BIRD_DEPTH = 0.08;

/** The kinds of a desk's elements its facts card carries, in the order the scene emits them. */
const FACT_KINDS = Object.freeze(['label', 'currency', 'lag', 'gauge-pct', 'badge', 'flag', 'stool-more', 'quiet-age']);

/** A slab's top face height. */
export function topOf(slab) {
    return slab.box.y + slab.box.h;
}

/**
 * A scene point on a slab, in world units — the one scene-px-to-world map: the drawing's bottom edge at the slab's
 * front, its top toward the back, its left at the slab's left.
 */
export function worldOf(slab, at) {
    return {
        x: slab.box.x + (at.x - slab.extent.x) / UNIT,
        y: topOf(slab),
        z: slab.box.z + (at.y - slab.extent.y) / UNIT,
    };
}

/**
 * The one floor's slab: `extent` (scene px) centred on `x`, its front edge at `+z`, its top the plane `y = 0`.
 *
 * @param {{x: number, y: number, w: number, h: number}} extent
 */
export function floorSlab(extent) {
    const w = extent.w / UNIT;
    const d = extent.h / UNIT;

    return Object.freeze({
        box: Object.freeze({ x: -w / 2, y: 0, z: -d / 2, w, h: 0, d }),
        extent: Object.freeze({ x: extent.x, y: extent.y, w: extent.w, h: extent.h }),
    });
}

/**
 * How much nearer the desk's top than in the 2-D picture the 3-D floor lays the strap, scene px: its band then lies right under
 * the top, clear of the name, which covers the lower half of the desk's front from the entry pose.
 */
const STRAP_RISE = 13;

/** A desk's foot line, scene px: its sitter's feet, or with nobody in it the desk's own furniture foot. */
function footOf(desk) {
    const character = desk.elements.find((e) => e.kind === 'character');

    return character === undefined ? desk.depth_y : character.y + character.h;
}

/**
 * Which point of a label's own box stands on its anchor's point, as fractions of the box's width and height from its
 * top-left (`CSS2DObject`'s `center`): a label over its element is centred there; beside a sitter the status hangs from
 * the point and the bubble stands on it, both reaching right, so the two meet at one line and neither covers the other
 * at any zoom — a label's size is screen px, which no gap in the world would hold. A prop drawn on the floor stands on its
 * point by its foot, and a work act's by the corner of its foot nearer its sitter. An anchor with an `away` — the side of
 * its point its label extends to along the floor's `x`, `1` or `-1` — stands on its point by the edge that puts it there
 * as the camera sees it (`floor3d/floor-labels.js`'s `place()`), and its pin gives the height alone.
 */
export const PIN = Object.freeze({
    centre: Object.freeze({ x: 0.5, y: 0.5 }),
    hang: Object.freeze({ x: 0, y: 0 }),
    stand: Object.freeze({ x: 0, y: 1 }),
    foot: Object.freeze({ x: 0.5, y: 1 }),
    left: Object.freeze({ x: 1, y: 1 }),
    // the foot of the strap's padlock in its picture, whose star stands at its right (`resources/floor/acts.js`'s `padlock`)
    buckle: Object.freeze({ x: 0.36, y: 1 }),
});

/**
 * Where one of a desk's drawn elements stands (plan § 3.1's split): its centre's `x`, the desk's depth, and the height
 * its centre is drawn above the desk's foot — 0 for one drawn at or below the foot. Scene px throughout. Its label is
 * centred on that point (`beside` null: the status, the bubble and a work act's prop stand beside their sitter instead).
 *
 * @param {{x: number, y: number, w: number, h: number}} el
 * @param {object} desk the scene's desk
 * @returns {{x: number, depth: number, height: number, beside: null, pin: {x: number, y: number}}}
 */
export function anchor3d(el, desk) {
    return Object.freeze({ x: el.x + el.w / 2, depth: desk.depth_y, height: Math.max(0, footOf(desk) - (el.y + el.h / 2)), beside: null, pin: PIN.centre });
}

/**
 * A label's anchor as a world point on `slab`, seen by a camera whose right is `right` (a horizontal unit vector, `{x, z}`:
 * the camera's own `x` axis, which `OrbitControls` keeps level). A centred anchor (`beside` null) is its point from every
 * side; an anchor `beside` its sitter is moved `beside` scene px along `right`, so its label — the edge toward the sitter on
 * the point (`PIN`) — begins that far to the viewer's right of the sitter's centre line, or for a negative reach to its left,
 * from every side the camera orbits to.
 */
export function anchorPoint(slab, anchor, right) {
    const p = worldOf(slab, { x: anchor.x, y: anchor.depth });
    const reach = (anchor.beside ?? 0) / UNIT;

    return { x: p.x + right.x * reach, y: p.y + anchor.height / UNIT, z: p.z + right.z * reach };
}

/**
 * WHERE A WALKER IS `tMs` into its effect — `route.js`'s `pointAt()` lifted onto the slab — with where it is drawn
 * (`floor`, `cab` or `inside`), or `null` for an effect with no legs. An intern on its seat's STEP (card#13033: the
 * router's straight step between its stool's foot and its front cell along the seat's facing, `route()`) is `step` — it
 * faces the front as it gets on or off — and is lifted as it crosses its couch: from the floor at the footprint's front
 * edge to its seat's height at its foot, in proportion to the way between along the facing, so it rises onto the cushion
 * as it steps back and comes down as it steps off, and stands at the seat's height where it is then drawn seated.
 *
 * ⛔ `shown` IS WHETHER THE 3-D FLOOR DRAWS IT THERE: on the floor, always (at its walk's end it stands where it stopped
 * until the next paint seats it, its body the desk's under one key); in the cab, through the walk's cab span
 * (`route.js`'s `cabSpan()`, the span the 2-D painter draws its cab element through) — at its spot in the cab's room,
 * which `worldOf()` already lifts inside `cabRoom()`'s box, so the opening leaves reveal it and the closing ones cover
 * it, and once they have shut it is gone; `inside` the restroom door, never.
 */
export function walkerAt(slab, walker, tMs) {
    const p = pointAt(walker.effect, tMs);

    if (p === null) {
        return null;
    }

    const w = worldOf(slab, p);
    const seat = walker.seat;
    // The point's way from the foot along the seat's facing, and across it.
    const along = seat === null ? 0 : (p.x - seat.foot.x) * seat.facing.x + (p.y - seat.foot.y) * seat.facing.y;
    const across = seat === null ? 0 : (p.x - seat.foot.x) * seat.facing.y - (p.y - seat.foot.y) * seat.facing.x;
    // The step runs from the foot to its front cell's centre, under a lattice cell past the couch's front edge.
    const step = seat !== null && Math.abs(across) < 1e-6 && along > -1e-6 && along <= seat.front + COUCH_FOOTPRINT.depth;
    const lift = step ? seat.lift * Math.min(1, Math.max(0, (seat.front - along) / seat.front)) : 0;

    const ride = p.where === 'cab' ? cabSpan(walker.effect) : null;
    const shown = p.where === 'floor' || (ride !== null && tMs >= ride.from && tMs < ride.to);

    return Object.freeze({ ...w, y: w.y + lift, where: p.where, step, shown });
}

/** How far back a walker's heading looks for where it came from, ms. */
const STRIDE_MS = 60;

/**
 * THE WAY A WALKER FACES `tMs` into its effect: its turn about `y`, along the way it is moving; on a `stand` leg it walked
 * to, the way it was walking as it got there. `null` where neither says — a stand no walk led to, a ride, the first
 * instant of a walk — and the body keeps the turn it has.
 */
export function headingAt(slab, walker, tMs) {
    const legs = walker.effect.legs;
    const k = pointAt(walker.effect, tMs).leg;
    const walkedTo = legs[k].kind === 'stand' && legs[k - 1]?.kind === 'walk';
    const at = walkedTo ? legs[k].start * walker.effect.frame_interval_ms : tMs;
    const p = walkerAt(slab, walker, at);
    const q = walkerAt(slab, walker, Math.max(0, at - STRIDE_MS));

    return p.x === q.x && p.z === q.z ? null : turnOf({ x: p.x - q.x, y: p.z - q.z });
}

/** The key a walker is drawn under: an intern's (A10), a break's walker's (A25, A26), or its seat's (A1, A2). */
function walkerKey(fx) {
    return fx.intern_key ?? fx.walker_key ?? keyOf(fx);
}

/**
 * THE ELEVATOR's LEAVES AS A LEAF TIMELINE — the walks' door spans (`scene.doors`, frames from the paint) as the moves
 * `leafLevel()` reads: each span opens over `ELEVATOR_DOOR.open` frames from its start and closes over
 * `ELEVATOR_DOOR.close` frames to its end, a step a frame — the timeline the 2-D painter's `leafAnimation()` keys.
 */
export function elevatorLeaf(spans) {
    return Object.freeze(spans.flatMap((d) => [
        Object.freeze({ start: d.from, frames: ELEVATOR_DOOR.open, from: 0, to: 1 }),
        Object.freeze({ start: d.to - ELEVATOR_DOOR.close, frames: ELEVATOR_DOOR.close, from: 1, to: 0 }),
    ]));
}

/**
 * The rows the 3-D floor draws off the walkers, by what draws them: a bird's flight (A19, A22), A20's ring, and the
 * desk's own (A5's screen, A11's badge, A24's laptop). Every other non-walker row — A12's gauge and A14's pulse
 * (the card's and the strip's), A13's removal and A16's move (the next render's desk), A17's room tick (the band's
 * picture) — has no 3-D drawing of its own, as it has none on the 2-D floor's drawing but those. A27's burst is a label
 * (`floorWorld()`'s `labels`).
 */
export const BIRD_ROWS = Object.freeze(['A19', 'A22']);
export const DESK_ROWS = Object.freeze(['A5', 'A11', 'A24']);

/**
 * WHERE A BIRD IS `tMs` into its effect (§ 6.2 A19, A22; `scene.js`'s `travel()` timeline): on its flight, carried along
 * the chord between its two ends and lifted over it by `arcLift()` — the 2-D arc's lift, as a height — flapping a wing
 * a frame; standing on the birdhouse's perch for its dwell; hopping between the perch and the hole, shrinking to
 * `HOP_SCALE`; or its envelope resting where it set it down — or `null` before its first part and after its last. Under
 * reduced motion (`frames` 0) it is the still envelope at its end for the moving form's duration (`still_frames`).
 *
 * @param {object} bird the world's bird (`floorWorld()`'s `effects` entry of kind `bird`)
 * @param {number} tMs
 * @returns {{phase: string, x: number, y: number, z: number, heading: number, wing: string, scale: number}|null}
 */
export function birdAt(bird, tMs) {
    const fx = bird.effect;
    const f = tMs / fx.frame_interval_ms - fx.wait_frames;
    const at = (p, phase, extra = {}) => Object.freeze({ phase, x: p.x, y: p.y, z: p.z, heading: bird.heading, wing: 'down', scale: 1, ...extra });
    const within = (start, frames) => f >= start && f < start + frames;

    if (fx.frames === 0) {
        return f >= 0 && f < fx.still_frames ? at(bird.to, 'still') : null;
    }

    const p = fx.perch;

    if (p !== null && within(p.hop_start, p.hop_frames)) {
        // the hop in shrinks from the perch into the hole; the hop out grows from it onto the perch
        const u = (f - p.hop_start) / p.hop_frames;
        const k = p.hop === 'in' ? u : 1 - u;
        const lerp = (a, b) => a + (b - a) * k;

        return at({ x: lerp(bird.ledge.x, bird.hole.x), y: lerp(bird.ledge.y, bird.hole.y), z: bird.ledge.z }, 'hop', { scale: 1 + (HOP_SCALE - 1) * k, wing: Math.floor(f) % 2 === 0 ? 'up' : 'down' });
    }

    if (p !== null && within(p.dwell_start, p.dwell_frames)) {
        return at(bird.ledge, 'perch');
    }

    if (within(fx.flight_start, fx.frames)) {
        const u = (f - fx.flight_start) / fx.frames;
        const lerp = (a, b) => a + (b - a) * u;

        return at({ x: lerp(bird.from.x, bird.to.x), y: lerp(bird.from.y, bird.to.y) + bird.lift * 4 * u * (1 - u), z: lerp(bird.from.z, bird.to.z) }, 'flight', { wing: Math.floor(f) % 2 === 0 ? 'up' : 'down' });
    }

    if (within(fx.flight_start + fx.frames, fx.rest_frames)) {
        return at(bird.to, 'rest');
    }

    return null;
}

/**
 * The scene's floor as a world.
 *
 * @param {object} scene `buildScene()`'s scene (as the floor screen hands it, its effects in flight included)
 * @returns {object} the frozen world: `slab`, `extent` (units), `planes`, `rugs`, `band`, `walls`, `daylight`, `pieces`, `desks`,
 *          `walkers`, `effects` (the birds, rings and desk rows drawn off the walkers), `doors` (the elevator's leaf
 *          timeline), `restroom_doors`, `labels`
 */
export function floorWorld(scene) {
    const band = scene.band;
    const top = band === null ? scene.extent.y : band.y + band.h;
    const slab = floorSlab({ x: scene.extent.x, y: top, w: scene.extent.w, h: scene.extent.y + scene.extent.h - top });
    const at = (point) => Object.freeze(worldOf(slab, point));
    // A rect on the band's picture, stood on the floor's back edge: its rows are heights above the floor.
    const onBand = (r) => Object.freeze({ x: at(r).x, w: r.w / UNIT, y: (top - (r.y + r.h)) / UNIT, h: r.h / UNIT, z: slab.box.z });

    const desks = [];
    const labels = [];
    // Each desk's interns' seats, by the desk's key: the height an intern's step lifts it to and the way it is measured
    // along (`walkerAt()`), and the turn its intern faces as it steps.
    const seats = new Map();

    for (const d of scene.desks) {
        const plan = deskSlab({ x: d.box.x, y: d.box.y + d.box.h });
        const back = worldOf(slab, { x: plan.x, y: plan.y });
        const front = worldOf(slab, { x: plan.x + plan.w, y: plan.y + plan.h });
        const of = (kind) => d.elements.filter((e) => e.kind === kind);
        const [character] = of('character');
        const [monitor] = of('monitor');
        const [screenText] = of('monitor-text');
        const monitorAt = monitorFrame(plan);
        const sitterZ = plan.y - plan.h / 2;
        // One of the desk's pieces of furniture: where its art element's centre is across, at the plan depth `y` (scene
        // px) it stands at, its drawn width and height in units — or `null` for a desk the scene draws without it (a placeholder's).
        const part = (kind, y) => {
            const [e] = of(kind);

            return e === undefined ? null : Object.freeze({ at: at({ x: e.x + e.w / 2, y: y(e) }), w: e.w / UNIT, h: e.h / UNIT });
        };
        const [sideTable] = of('side-table');
        const stuck = of('prop').find((e) => e.member === 'account_stuck');
        // The strap across the front of a desk stuck on its account (`FLOOR.md` § 5.1): its picture's box on the desk's front
        // face, on the 3-D desk's own height and `STRAP_RISE` nearer its top.
        const down = (y) => ((plan.y + plan.h - y + STRAP_RISE) / plan.h) * DESK_H_U;
        const strap = stuck === undefined ? null : Object.freeze({
            at: Object.freeze({ x: at({ x: stuck.x + stuck.w / 2, y: stuck.y }).x, y: down(stuck.y + stuck.h / 2), z: front.z }),
            w: stuck.w / UNIT,
            h: down(stuck.y) - down(stuck.y + stuck.h),
            asset: stuck.asset,
        });
        // An intern sits on its couch's seat; at a desk the scene draws without a side table (a placeholder's, § 9 F14)
        // it stands on the floor, as the 2-D floor draws it.
        const internLift = sideTable === undefined ? 0 : COUCH_SEAT_Y;
        const turn = turnOf(d.seat_facing);
        const chair = part('chair', () => sitterZ);
        // A placeholder's sitter (§ 9 F14) has no chair drawn: its seat is where its chair stands, whose rect is as wide as
        // its own and on its centre line (`deskRects()`).
        const seatAt = chair ?? part('character', () => sitterZ);
        const seatOf = seatAt === null ? null : Object.freeze({ half: (0.8 * seatAt.w * (CHAIR.w - 2 * CHAIR.arm.w)) / CHAIR.w / 2, padFront: seatAt.at.z - CHAIR.back.front * CHAIR_SCALE });

        seats.set(d.key, { lift: internLift, facing: d.seat_facing, turn });

        desks.push(Object.freeze({
            key: d.key,
            seat_id: d.seat_id,
            install_id: d.install_id,
            overflow: d.overflow,
            placeholder: d.placeholder,
            lighting: d.lighting,
            // § 7.4's fade: the opacity the layout gave the desk's art — every art element or none — and 1 where it gave none
            art_fade: d.elements.find((e) => e.opacity !== undefined)?.opacity ?? 1,
            slab: Object.freeze({ left: back.x, right: front.x, back: back.z, front: front.z, top: DESK_H_U, drawers: 'sitter' }),
            strap,
            // The furniture the theme draws for the desk (plan § 3.1's `parts`), each where its 2-D element stands: the
            // chair where its sitter sits, the monitor and the props on the slab; the side table a couch a row of its
            // seats (`couchesOf()`).
            parts: Object.freeze({
                chair,
                monitor: part('monitor-frame', () => plan.y + plan.h / 2),
                props: part('desk-props', () => plan.y + plan.h / 2),
                sideTable: sideTable === undefined ? null : Object.freeze(couchesOf(sideTable, at, turn)),
            }),
            // The 3-D chair where its 2-D chair stands (`chairAt()`): its arms' inner faces `half` either side of the
            // 2-D chair's centre — four fifths of its width between them — and its front on the sitter's line, half the
            // slab's depth behind the slab. A body drawn on it widens it or moves it back where it would not fit
            // (`floor3d/seat-fit.js`).
            seat: seatOf,
            chair: seatOf === null ? null : chairAt(seatAt.at.x, seatOf.padFront, seatOf.half),
            sitter: character === undefined ? null : Object.freeze({
                key: d.key,
                species: character.species,
                pose: character.pose,
                glyph: character.glyph,
                act: character.act,
                animation: character.animation,
                // on its chair's seat (`SEAT_Y_U`)
                at: Object.freeze({ ...at({ x: d.anchor_x, y: sitterZ }), y: SEAT_Y_U }),
                // as tall as its 2-D character is drawn (§ 3.1's heights: the door view's arithmetic, so no new figure)
                h: character.h / UNIT,
                facing: '+z',
            }),
            interns: Object.freeze(of('stool').map((e) => Object.freeze({
                key: e.key,
                call_id: e.call_id,
                species: e.species,
                chibi: true,
                laptop: e.activity === 'working',
                lid: 'intern',
                animation: e.animation,
                at: Object.freeze({ ...at({ x: e.x + e.w / 2, y: e.y + e.h }), y: topOf(slab) + internLift }),
                h: e.h / UNIT,
                turn,
            }))),
            screen: monitor === undefined ? null : Object.freeze({
                facing: 'sitter',
                lit: monitor.lit,
                text: screenText?.text ?? null,
                at: at({ x: monitorAt.x + monitorAt.w / 2, y: plan.y + plan.h / 2 }),
            }),
        }));

        // The desk's labels in their one order — name, status, chip, facts, bubble (plan § 3.9), then the desk's props.
        const label = (kind, el, fields) => labels.push(Object.freeze({ key: d.key, kind, anchor: anchor3d(el, d), ...fields }));
        // The sitter's own words — what its screen shows and its bubble — stand beside it, on the viewer's right, clear of
        // the body (the operator's ruling of 2026-11-19: they stood in front of the sitter, covering it): at the sitter's
        // depth and centre line, a line above the monitor's top, reaching the character's half-width — the frame the 3-D
        // body is drawn inside — the status hanging from that point and the bubble standing on it (`PIN`). At a
        // desk that draws no body they start on the seat's line.
        const reach = character === undefined ? 0 : character.w / 2;
        const beside = (pin) => Object.freeze({
            x: d.anchor_x,
            depth: sitterZ,
            height: MONITOR_TOP / SCALE + LINE,
            beside: reach,
            pin,
        });
        const [name] = of('nameplate');
        const [chip] = of('chip');
        const facts = d.elements.filter((e) => FACT_KINDS.includes(e.kind) && typeof e.text === 'string');

        if (name !== undefined) {
            label('name', name, { text: name.text });
        }

        if (monitor !== undefined) {
            // The screen's strings (the operator's Q4 answer): what the monitor shows.
            labels.push(Object.freeze({
                key: d.key,
                kind: 'status',
                anchor: beside(PIN.hang),
                lit: monitor.lit,
                text: monitor.lit === 'off' ? null : screenText?.text ?? null,
            }));
        }

        if (chip !== undefined) {
            label('chip', chip, { text: chip.text, render_state: chip.render_state });
        }

        if (facts.length > 0) {
            const [plate] = of('facts-plate');

            // from the edge of its own column away from the desk, clear of the pennant at the desk's end
            const column = plate ?? union(facts);

            label('facts', column, {
                anchor: Object.freeze({ ...anchor3d(column, d), x: column.x, away: 1 }),
                model: Object.freeze(facts.map((e) => Object.freeze({ kind: e.kind, text: e.text }))),
            });
        }

        if (d.bubble !== null) {
            labels.push(Object.freeze({ key: d.key, kind: 'bubble', anchor: beside(PIN.stand), model: d.bubble }));
        }

        // The burst over a desk whose turn has just ended (§ 6.2 A27), one a turn: over the middle of its slab, clear of what
        // stands beside its sitter.
        for (const fx of scene.effects.filter((e) => e.animation_id === 'A27' && keyOf(e) === d.key)) {
            labels.push(Object.freeze({
                key: d.key,
                kind: 'burst',
                effect: fx,
                anchor: Object.freeze({ x: plan.x + plan.w / 2, depth: d.depth_y, height: MONITOR_TOP / SCALE, beside: null, pin: PIN.centre }),
            }));
        }

        // What stands at the desk because of its seat, over its own place along the desk — the desk's corner for one drawn past
        // its right end (the pennant) — on the edge toward the room: at the monitor's height, clear of the nameplate under it,
        // or on the floor (the in-tray). A work act's (§ 6.9) goes with its character: beside it, on the viewer's left where no
        // word stands, its foot at the desk's top. Its label is there for an act with no prop too, as its 2-D slot is, so a
        // prop put in at a dwell's end has its place. The strap lies on the desk's front (`strap`, above), so its label is its
        // padlock alone, its foot at the foot of the strap's picture.
        for (const e of of('prop')) {
            const centred = { depth: d.depth_y, beside: null, pin: PIN.centre };
            const along = Math.min(e.x + e.w / 2, plan.x + plan.w);
            const anchor = {
                act: () => ({ x: d.anchor_x, depth: sitterZ, height: DESK_H / SCALE, beside: -reach, pin: PIN.left }),
                asking: () => ({ ...centred, away: -1, x: along, height: MONITOR_TOP / SCALE }),
                in_tray: () => ({ ...centred, x: along, height: 0, pin: PIN.foot }),
                account_stuck: () => ({ ...centred, x: along, height: (strap.at.y - strap.h / 2) * UNIT, pin: PIN.buckle }),
            }[e.member]();

            labels.push(Object.freeze({
                key: d.key,
                kind: 'prop',
                member: e.member,
                prop: e.member === 'account_stuck' ? 'padlock' : e.prop,
                asset: e.asset,
                animation: e.animation,
                anchor: Object.freeze(anchor),
            }));
        }
    }

    // A bird's end in the world: a desk's anchor on the floor, its envelope set down on the desk's top; the birdhouse's
    // perch on the band, its picture row a height. The bird flies `BIRD_LIFT` above the point, as on the 2-D floor; at the
    // birdhouse's hole its body is centred on the hole itself (`HOP_SCALE`).
    const onDesk = (p) => Object.freeze({ ...at(p), y: DESK_H_U + BIRD_LIFT / UNIT });
    const onWall = (p) => Object.freeze({ x: at(p).x, y: (top - p.y + BIRD_LIFT) / UNIT, z: slab.box.z + BIRD_DEPTH });
    const effects = [];

    for (const fx of scene.effects) {
        if (BIRD_ROWS.includes(fx.animation_id)) {
            const portal = fx.perch !== null && fx.perch !== undefined;
            const out = portal && fx.leg === 'departure';
            const into = portal && fx.leg === 'arrival';
            const from = into ? onWall(fx.from) : onDesk(fx.from);
            const to = out ? onWall(fx.to) : onDesk(fx.to);

            effects.push(Object.freeze({
                kind: 'bird',
                key: keyOf(fx),
                from,
                to,
                ledge: portal ? onWall(fx.perch.point) : null,
                hole: portal ? onWall({ x: fx.perch.hole.x, y: fx.perch.hole.y + BIRD_LIFT }) : null,
                lift: arcLift(Math.hypot(fx.to.x - fx.from.x, fx.to.y - fx.from.y)) / UNIT,
                // the plan heading the bird faces as it flies, about `y` (0 toward +z)
                heading: Math.atan2(to.x - from.x, to.z - from.z),
                effect: fx,
            }));
        } else if (fx.animation_id === 'A20' && fx.at !== null && fx.at !== undefined) {
            // the ring on the floor round the origin desk's anchor, the singing bird perched on that desk
            effects.push(Object.freeze({ kind: 'ring', key: keyOf(fx), at: at(fx.at), perch: onDesk(fx.at), radius: fx.radius / UNIT, effect: fx }));
        } else if (DESK_ROWS.includes(fx.animation_id) && (fx.seat_id !== null || typeof fx.intern_key === 'string')) {
            effects.push(Object.freeze({ kind: 'desk', key: fx.animation_id === 'A24' ? fx.intern_key : keyOf(fx), effect: fx }));
        }
    }

    // A wall cell of a side door's doorway is CUT to a lintel from the tile's height to the wall's top (§ 6.7 item 2): its
    // box raised, not a body of its own; a partition no taller than the door has no body there. `cell` is the scene's.
    const walls = Object.freeze(scene.walls.flatMap((w) => {
        const corner = at(w);
        const full = w.kind === 'edge' ? ROOM_H_U : PARTITION_H_U;
        const door = (scene.restroom_doors ?? []).find((d) => d.facing !== 'back' && w.x === d.doorway.x && w.y >= d.doorway.y && w.y < d.doorway.y + d.doorway.h);
        const y = door === undefined ? 0 : door.h / UNIT;

        return y >= full ? [] : [Object.freeze({
            id: `wall:${w.x}:${w.y}`,
            kind: w.kind,
            cell: Object.freeze({ x: w.x, y: w.y }),
            box: Object.freeze({ x: corner.x, y, z: corner.z, w: w.size / UNIT, h: full - y, d: w.size / UNIT }),
        })];
    }));

    // The restroom doors (§ 6.7 item 2), each the scene's leaf timeline and field spans at the scene's rects. A `back`
    // door's recess (where its leaf stands) and sign are rects on the tile's face-on picture, stood on its foot line, their
    // rows heights above it. A door set into a SIDE wall stands in the wall's plane: `at` the wall face's foot centre over
    // the doorway, `jambs` the doorway's back and near ends (`z`), `bar` its leaf's box in the wall's thickness over the
    // recess's heights (scaled from its back jamb, its least `z`), `plate` the flag and `sign` its field, each the scene's
    // rect lifted as a height over the foot line and standing in the near jamb's plane (`z`), and `wall` the ids of the wall
    // column it is set into — the run of wall cells through the doorway, which the cut-away lowers its lintels with.
    const columnOf = (d) => {
        const T = d.doorway.w;
        const rows = new Set(scene.walls.filter((w) => w.x === d.doorway.x).map((w) => w.y));
        let [from, to] = [d.doorway.y, d.doorway.y + d.doorway.h - T];

        while (rows.has(from - T)) {
            from -= T;
        }

        while (rows.has(to + T)) {
            to += T;
        }

        return walls.filter((w) => w.cell.x === d.doorway.x && w.cell.y >= from && w.cell.y <= to).map((w) => w.id).filter((id, k, ids) => ids.indexOf(id) === k);
    };
    const restroomDoors = (scene.restroom_doors ?? []).map((d) => {
        // a side door's rects stand over its doorway's foot line, which is the wall's grid (`restroomDoorGeometry()`)
        const foot = d.facing === 'back' ? d.y + d.h : d.doorway.y + d.doorway.h;
        const onTile = (r) => Object.freeze({ x: at(r).x, w: r.w / UNIT, y: (foot - (r.y + r.h)) / UNIT, h: r.h / UNIT });
        const shared = { id: d.id, facing: d.facing, leaf: d.leaf, occupied: d.occupied };

        if (d.facing === 'back') {
            return Object.freeze({ ...shared, at: at({ x: d.x + d.w / 2, y: foot }), recess: onTile(d.recess), sign: onTile(d.sign) });
        }

        const near = at({ x: d.face, y: foot }).z;
        const recess = onTile(d.recess);
        const bar = at(d.bar);

        return Object.freeze({
            ...shared,
            at: at({ x: d.face, y: d.doorway.y + d.doorway.h / 2 }),
            jambs: Object.freeze([at(d.doorway).z, near]),
            bar: Object.freeze({ x: bar.x, w: d.bar.w / UNIT, y: recess.y, h: recess.h, z: bar.z, d: d.bar.h / UNIT }),
            plate: Object.freeze({ ...onTile(d.plate), z: near }),
            sign: Object.freeze({ ...onTile(d.sign), z: near }),
            wall: Object.freeze(columnOf(d)),
        });
    });
    // Rule W: a piece the scene read a wall for (`against`) stands with its back on that wall's face, turned to face the
    // room; one it read none for stands behind its foot line, its front on it; a piece the rule leaves out (no `against`
    // on its entry) stands centred on its foot line, as it always has. `plan` is the box, across and deep in the piece's
    // own frame (units), its body is fitted inside: its obstacle rect, reaching to the wall's face — a side piece along
    // its tile's foot strip, `min(w, h)` long.
    const standing = (s) => {
        const cx = s.x + s.w / 2;
        const foot = s.y + s.h;
        const plan = (w, d) => Object.freeze({ w: w / UNIT, d: d / UNIT });

        switch (s.against) {
            case undefined:
                return { at: at({ x: cx, y: foot }) };
            case null:
                return { at: at({ x: cx, y: foot }), anchor: 'front', plan: plan(s.w, s.h) };
            case 'back':
                return { at: at({ x: cx, y: s.face }), anchor: 'back', plan: plan(s.w, foot - s.face) };
            case 'front':
                return { at: at({ x: cx, y: s.face }), turn: Math.PI, anchor: 'back', plan: plan(s.w, s.h) };
            default: {
                const strip = Math.min(s.w, s.h);
                const left = s.against === 'left';

                return {
                    at: at({ x: s.face, y: foot - strip / 2 }),
                    turn: left ? Math.PI / 2 : -Math.PI / 2,
                    anchor: 'back',
                    plan: plan(strip, left ? s.x + s.w - s.face : s.face - s.x),
                };
            }
        }
    };
    // A side door's piece by its cell: the frame turned into the wall's plane, its front toward the room, standing at the
    // doorway; its inputs the wall's thickness and the flag in the piece's frame — out from the wall face (`gap` to the
    // plate, `out` across it) and its heights over the foot — so the theme's flag stands where the world's plate does.
    const sideDoors = new Map((scene.restroom_doors ?? []).map((d, k) => [`${d.room}#${d.x}:${d.y}`, [d, restroomDoors[k]]]).filter(([, [d]]) => d.facing !== 'back'));
    const pieceOf = (s) => {
        // The pet's round bed stands inside its tile's foot, turned to the desk its pet faces (`pet.js`).
        if (s.kind === PET_BED) {
            return { at: at({ x: s.x + s.w / 2, y: s.y + s.h - s.w / 2 }), pose: s.pose ?? PET_AT_REST.pose, turn: s.turn ?? 0 };
        }

        const side = sideDoors.get(`${s.room}#${s.x}:${s.y}`);

        if (s.kind !== RESTROOM_DOOR.kind || side === undefined) {
            return standing(s);
        }

        const [d, w] = side;
        const p = d.plate;

        return {
            at: w.at,
            turn: d.facing === 'right' ? -Math.PI / 2 : Math.PI / 2,
            facing: d.facing,
            wall: d.doorway.w / UNIT,
            flag: Object.freeze({ gap: (d.facing === 'right' ? d.face - (p.x + p.w) : p.x - d.face) / UNIT, out: p.w / UNIT, y: w.plate.y, h: w.plate.h }),
        };
    };

    // An intern walker's seat: its stool's foot, the way the seat faces, how far along that its couch's front edge stands
    // from the foot, the height it sits at, and the turn it faces as it steps on or off.
    const seatOf = (fx) => {
        const foot = typeof fx.intern_key === 'string' ? scene.slot_feet[keyOf(fx)]?.[fx.slot] ?? null : null;
        const seat = seats.get(keyOf(fx));

        return foot === null ? null : Object.freeze({ foot, facing: seat.facing, front: COUCH_FOOTPRINT.front, lift: seat.lift, turn: seat.turn });
    };
    // Each desk's rug as the 2-D floor lays it — the same drawing — round the footprints of what stands on it here, its
    // chair behind the desk's slab and its couches as long as they stand.
    const rugs = scene.rugs.map((r) => {
        const { slab: s, chair, parts } = desks.find((d) => d.key === r.key);
        const footprint = (p) => ({ x: p.at.x - p.w / 2, z: p.at.z - p.d / 2, w: p.w, d: p.d });
        const stands = [{ x: s.left, z: s.back, w: s.right - s.left, d: s.front - s.back }, footprint(chair), ...parts.sideTable.map(footprint)];
        const px = rugAround(stands.map((b) => ({ x: b.x * UNIT, y: b.z * UNIT, w: b.w * UNIT, h: b.d * UNIT })));
        const input = Object.freeze({ w: Math.round(px.w), h: Math.round(px.h) });

        return Object.freeze({ key: r.key, at: Object.freeze({ x: (px.x + px.w / 2) / UNIT, z: (px.y + px.h / 2) / UNIT }), w: px.w / UNIT, d: px.h / UNIT, doc: Object.freeze({ ...r.doc, input }) });
    });
    const walkers = scene.effects.filter((fx) => (fx.legs?.length ?? 0) > 0).map((fx) => Object.freeze({
        key: walkerKey(fx),
        animation_id: fx.animation_id,
        chibi: typeof fx.intern_key === 'string',
        // the character it is, as the 2-D painter draws it: the tree's key and the species beside it
        character: walkerCharacter(fx),
        seat: seatOf(fx),
        effect: fx,
    }));

    return Object.freeze({
        slab,
        extent: Object.freeze({ w: slab.box.w, d: slab.box.d }),
        planes: Object.freeze(scene.planes.map((p) => Object.freeze({ install_id: p.install_id, at: at(p), w: p.w / UNIT, d: p.h / UNIT, doc: p.doc }))),
        band: band === null ? null : Object.freeze({
            ...onBand(band),
            h: ROOM_H_U,
            docs: scene.band_docs,
            elevator: onBand(band.elevator.frame),
            // The elevator's surround — its frame and the call plates beside it (`calls`), all one control's press.
            surround: onBand(band.elevator.surround),
            calls: Object.freeze({ main: onBand(band.elevator.calls.main), low: onBand(band.elevator.calls.low) }),
            // The two leaves, meeting at the seam, each the 2-D painter's rect (a pixel short of the seam).
            leaves: Object.freeze([
                onBand({ x: band.elevator.x, y: band.elevator.y, w: band.elevator.seam - band.elevator.x - 1, h: band.elevator.h }),
                onBand({ x: band.elevator.seam + 1, y: band.elevator.y, w: band.elevator.x + band.elevator.w - band.elevator.seam - 1, h: band.elevator.h }),
            ]),
            clock: onBand(band.clock),
            windows: Object.freeze(band.windows.map(onBand)),
            // The cab behind the doorway the band cuts for it: the leaves' rect, as the 2-D band cab is fitted to it.
            cab: cabRoom({ x: at({ x: band.elevator.x, y: top }).x, w: band.elevator.w / UNIT, h: band.elevator.h / UNIT }, slab.box.z),
        }),
        rugs: Object.freeze(rugs),
        walls,
        // The sunlight's patches (`window-light.js`), each its far edge at `z0`, its near one at `z1`, and the floor it is seen within.
        daylight: Object.freeze(scene.daylight.map((p) => {
            const far = at({ x: p.x0, y: p.y0 });
            const from = at(p.within);

            return Object.freeze({
                x0: far.x, x1: far.x + (p.x1 - p.x0) / UNIT, z0: far.z, z1: far.z + (p.y1 - p.y0) / UNIT, left: p.left / UNIT, right: p.right / UNIT,
                within: Object.freeze({ x0: from.x, z0: from.z, x1: from.x + p.within.w / UNIT, z1: from.z + p.within.h / UNIT }),
            });
        })),
        pieces: Object.freeze(scene.scenery.map((s) => Object.freeze({
            kind: s.kind,
            room: s.room,
            cell: Object.freeze({ x: s.x, y: s.y }),
            ...pieceOf(s),
            w: s.w / UNIT,
            h: s.h / UNIT,
            decoration: s.decoration,
            doc: s.doc,
        }))),
        desks: Object.freeze(desks),
        walkers: Object.freeze(walkers),
        effects: Object.freeze(effects),
        // The elevator's leaves for the walks in flight, a leaf timeline in frames from the paint (`elevatorLeaf()`).
        doors: elevatorLeaf(scene.doors ?? []),
        restroom_doors: Object.freeze(restroomDoors),
        labels: Object.freeze(labels),
    });
}
