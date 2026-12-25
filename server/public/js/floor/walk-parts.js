/**
 * WHAT EVERY WALK ON THE FLOOR IS BUILT FROM (`docs/design/FLOOR.md` § 6.2): the primitives the scene's elevator and intern
 * walks (`scene.js`) and the trips (`trips.js`) share.
 *
 * ⛔ IT IMPORTS NEITHER OF THEM, so both read it without a cycle.
 */

import { ANIMATION_SET, loops } from '../wire/animation-set.js';
import { CHARACTER_SCALE, STOOL_H, STOOL_W, stoolSlots } from './desk-layout.js';
import { CLEARANCE, CLEARANCE_TIERS, pointAt, polylineLength } from './route.js';

/** § 12's *Walk speed*, in scene pixels per loop frame. */
export const WALK_PX_PER_FRAME = 24;

/** § 12's *Elevator leaves*, in loop frames: opening, the step through the doorway, closing. */
export const ELEVATOR_DOOR = Object.freeze({ open: 4, step: 1, close: 4 });

/** § 12's *Queue spacing*, centre to centre. Sized to the seat, and an intern is narrower, so it holds for every walker. */
export function queueSpacing(character) {
    return walkerSize(character).w + CLEARANCE.margin;
}

/**
 * A DOORWAY'S LANE (§ 12's *Elevator lane* and *Restroom lane*): the strip of floor in front of a door that no waiting
 * walker's feet stand in, and no incoming walker's feet enter while an outgoing one's are in it — a rect `{x, y, w, h}` in
 * scene px. One body deep, so a walker outside it is drawn wholly below the doorway's foot; sized to the seat, for interns
 * too.
 *
 * @param {{x: number, y: number}} foot the doorway's centre on its floor line, or on the face of a side wall
 * @param {number} past how far into the room from the doorway's line the threshold's line lies, px: 0 but at a side door
 */
export function doorLane(foot, span, character, facing = 'back', past = 0) {
    const body = walkerSize(character);
    const w = Math.max(span, body.w + 2 * CLEARANCE.margin);
    const depth = past + body.h;

    if (facing === 'back') {
        return Object.freeze({ x: foot.x - w / 2, y: foot.y, w, h: depth });
    }

    return Object.freeze({ x: facing === 'right' ? foot.x - depth : foot.x, y: foot.y - w / 2, w: depth, h: w });
}

/**
 * Whether a walker's FEET at `p` are in a lane, its edges included so the elevator's threshold, on its top edge, is in it.
 * A lane is a rule on feet, never on drawn bodies.
 */
export function inLane(lane, p) {
    return p.x >= lane.x && p.x <= lane.x + lane.w && p.y >= lane.y && p.y <= lane.y + lane.h;
}

/**
 * The first frame of `effect` from `from` at which the feet are on the floor inside `lane` (`inside` true), or are not
 * (false — back in the cab counts as clear), else its last frame. Read off the legs alone, so every render agrees.
 */
export function laneFrame(effect, lane, from, inside) {
    for (let t = from; t < effect.frames; t++) {
        const p = pointAt(effect, t * effect.frame_interval_ms);

        if ((p.where === 'floor' && inLane(lane, p)) === inside) {
            return t;
        }
    }

    return Math.max(from, effect.frames);
}

/** The legs' walk primitive: a glide along `points` from frame `start`, `⌈length ÷ walk speed⌉` frames, at least one. */
export function walkLeg(start, points) {
    const length = polylineLength(points);

    return Object.freeze({ kind: 'walk', start, frames: Math.max(1, Math.ceil(length / WALK_PX_PER_FRAME)), points, length });
}

export const samePoint = (a, b) => a.x === b.x && a.y === b.y;

/** The looser of two `CLEARANCE_TIERS`: the tier a walk of two routes is reported at. */
export const worstTier = (a, b) => CLEARANCE_TIERS[Math.max(CLEARANCE_TIERS.indexOf(a), CLEARANCE_TIERS.indexOf(b))];

/** A seat walker's drawn rect, its feet at its bottom centre: the size it is drawn at and the body its route keeps clear. */
export function walkerSize(character) {
    return Object.freeze({ w: character.w * CHARACTER_SCALE, h: character.h * CHARACTER_SCALE });
}

/** An intern walker's, as `walkerSize()` is the seat's; its image is drawn in the wider `STOOL_FRAME`. */
export const INTERN_SIZE = Object.freeze({ w: STOOL_W, h: STOOL_H });

/** § 6.2's form for one row, in § 6.4's reduced rendering where `reduce`. */
export function form(animationId, reduce) {
    const row = ANIMATION_SET[animationId];

    return {
        class: row.class,
        loops: loops(animationId),
        form: reduce ? row.reduced : row.animation,
        motion: !reduce,
    };
}

/** Where an intern sits, in scene px: the point its chibi frame stands on, or `null` for a desk this scene does not draw. */
export function slotFoot(desk, slot, box, character) {
    const s = desk === undefined ? null : stoolSlots(box, character)[slot] ?? null;

    return s === null ? null : Object.freeze({ x: desk.box.x + s.x + s.w / 2, y: desk.box.y + s.y + s.h });
}
