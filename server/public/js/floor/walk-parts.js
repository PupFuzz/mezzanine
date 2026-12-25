/**
 * WHAT EVERY WALK ON THE FLOOR IS BUILT FROM — `docs/design/FLOOR.md` § 6.2's walk primitive as the scene's elevator walks
 * and intern walks (`floor/scene.js`) and its breaks and trips (`floor/trips.js`) share it: the walk speed and the glide
 * laid at it, the leaves' frames, the two walkers' bodies, a doorway's lane and the frame a walk crosses it, where an
 * intern sits, and a row's § 6.2 form. Pure functions and constants; it reads no document, no clock and no scene.
 *
 * ⛔ IT IMPORTS NEITHER THE SCENE NOR THE TRIPS, so both read it without a cycle. `floor/scene.js` re-exports the names it
 * exports.
 */

import { ANIMATION_SET, loops } from '../wire/animation-set.js';
import { CHARACTER_SCALE, STOOL_H, STOOL_W, stoolSlots } from './desk-layout.js';
import { CLEARANCE, CLEARANCE_TIERS, pointAt, polylineLength } from './route.js';

/**
 * The speed a walk's frames are counted from, in scene pixels per frame at § 12's loop rate (§ 12's *Walk speed* row). It
 * decides how many frames a walk takes and carries no fact: every walk of one length takes the same number of frames,
 * whatever the seat.
 */
export const WALK_PX_PER_FRAME = 24;

/**
 * The elevator's leaves, in loop frames (FLOOR § 12's *Elevator leaves* row): opening, the step through the doorway, closing.
 */
export const ELEVATOR_DOOR = Object.freeze({ open: 4, step: 1, close: 4 });

/**
 * § 12's *Queue spacing*: the least distance between the centres of two spots walkers wait at by the
 * elevator — the seat walker's drawn width (`walkerSize()`) plus the `clear` tier's side margin, so two waiting side by
 * side keep a person's clearance between them. An intern is narrower, so the figure holds for every walker.
 */
export function queueSpacing(character) {
    return walkerSize(character).w + CLEARANCE.margin;
}

/**
 * A DOORWAY'S LANE (§ 12's *Elevator lane* and *Restroom lane*): the strip of floor in front of a
 * door that no waiting walker's feet stand in, and no incoming walker's feet enter while an outgoing one's are in it. As
 * wide as the doorway — `span`, or a seat's drawn body plus both *Walker clearance* side margins where that is wider, so a
 * narrower door widens it rather than shrinks it — centred on `foot`, the doorway's centre on its floor line, and from that
 * line into the room one drawn body's height (`walkerSize()`), so a walker standing outside it is drawn wholly below the
 * doorway's foot. One lane, sized to the seat, for seats and interns alike.
 * A rect `{x, y, w, h}` in scene px.
 *
 * A door set into a SIDE wall (`facing` `right` or `left`) turns the rule with it — `foot` the doorway's centre
 * on the wall face, the span along the wall, the depth from the face into the room, one body's height `past` the
 * threshold's line (`restroomLane()` hands it).
 *
 * @param {{x: number, y: number}} foot
 * @param {number} span the doorway's width, px
 * @param {{w: number, h: number}} character the seat character's rect
 * @param {'back'|'right'|'left'} facing the wall the doorway is in
 * @param {number} past how far into the room from the doorway's line the threshold's line lies, px — the lane runs one
 *        drawn body's height past it (0 at a back door and the elevator, whose lane starts on the doorway's line)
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
 * Whether a walker's FEET at `p` are in a lane (`doorLane()`): the rect's edges included, so the elevator's threshold — on
 * its top edge — is in it. A lane is a rule on feet, never on drawn bodies (§ 12's *Elevator lane*).
 */
export function inLane(lane, p) {
    return p.x >= lane.x && p.x <= lane.x + lane.w && p.y >= lane.y && p.y <= lane.y + lane.h;
}

/**
 * THE FRAME A WALKER's FEET CROSS A LANE's EDGE: the first frame of `effect` from `from` at which
 * `pointAt()` has the feet on the floor inside `lane` (`inside` true: the frame a walker heading for a door sets foot in
 * its lane) or not (`inside` false: the frame one leaving a door is clear of it — off the floor, back in the cab, counting
 * as clear), else its last frame. A function of the effect's legs alone, so every render reads one frame off one walk.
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

/** Whether two points are one. */
export const samePoint = (a, b) => a.x === b.x && a.y === b.y;

/** The looser of two of `route.js`'s `CLEARANCE_TIERS`: the tier a walk of two routes is reported at. */
export const worstTier = (a, b) => CLEARANCE_TIERS[Math.max(CLEARANCE_TIERS.indexOf(a), CLEARANCE_TIERS.indexOf(b))];

/**
 * A walker's drawn rect — the character's at the scene's scale, its feet at its bottom centre: the size a walk effect
 * is drawn at and the body its route keeps clear (`route.js`'s `lattice()`), one value for both.
 */
export function walkerSize(character) {
    return Object.freeze({ w: character.w * CHARACTER_SCALE, h: character.h * CHARACTER_SCALE });
}

/**
 * An INTERN walker's drawn rect (§ 6.2's *Interns ride the elevator too*, item 13): the intern at its drawn
 * size — the stool's rect, `STOOL_W × STOOL_H`, its feet at its bottom centre — and the body its route keeps clear, as
 * the seat's is `walkerSize()`. Its image is drawn in `STOOL_FRAME`, the frame that holds every chibi's ink.
 */
export const INTERN_SIZE = Object.freeze({ w: STOOL_W, h: STOOL_H });

/** § 6.2's form for one row — its class, whether it loops, and § 6.4's rendering. */
export function form(animationId, reduce) {
    const row = ANIMATION_SET[animationId];

    return {
        class: row.class,
        loops: loops(animationId),
        form: reduce ? row.reduced : row.animation,
        motion: !reduce,
    };
}

/**
 * WHERE AN INTERN SITS, in scene coordinates (item 13): its slot's foot — the slot rect's bottom-centre in the desk's
 * box (`stoolSlots()`), the point the chibi frame stands on — or `null` for a desk this scene does not draw.
 */
export function slotFoot(desk, slot, box, character) {
    const s = desk === undefined ? null : stoolSlots(box, character)[slot] ?? null;

    return s === null ? null : Object.freeze({ x: desk.box.x + s.x + s.w / 2, y: desk.box.y + s.y + s.h });
}
