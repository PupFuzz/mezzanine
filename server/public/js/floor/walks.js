/**
 * THE WALKS, THE QUEUE AND THE TURNS — `docs/design/FLOOR.md` § 6.2's walk note as data: the points a walk meets the
 * elevator at, a departure's way out by its call plate and its waiting spot, a seat's A1 and A2 walks and an intern's A10
 * walks as legs in frame order, the turn-round of a walk whose fact reverses mid-way, and the routing those walks share.
 *
 * ⛔ A MODEL, AS THE SCENE IS: `floor/scene.js`'s `buildEffects()` asks for each row's walk, and `floor/in-flight.js` holds
 * it, gives each departure its turn at the plates and its spot in the queue, and re-times it with the others.
 *
 * ⛔ IT NEVER IMPORTS THE SCENE. `floor/scene.js` re-exports the names a caller of the scene reads.
 */

import { LOOP_FPS } from '../wire/animation-set.js';
import { keyOf } from '../wire/seat-key.js';
import { STOOL_FRAME, STOOL_H, characterOverdraw, couchFootprints, internKey, internSolid, seatSolid, stoolSlots } from './desk-layout.js';
import { CLEARANCE, lattice, pointAt, route } from './route.js';
import { tilesetUrl } from './tileset.js';
import { tripStart } from './trips.js';
import { ELEVATOR_DOOR, INTERN_SIZE, WALK_PX_PER_FRAME, doorLane, queueSpacing, samePoint, slotFoot, walkLeg, walkerSize, worstTier } from './walk-parts.js';

/** § 12's *Call press*, in loop frames: how long a departing walker stands at its call plate pressing it. */
export const CALL_PRESS_FRAMES = 4;

/** § 12's *Laptop fade*, in loop frames each way: an intern walk's `seat` leg and A24's fade. */
export const LAPTOP_FADE = 4;

/** § 12's *Elevator wait*: the longest a departing walker waits before the leaves open for it, in seconds and in loop frames. */
export const ELEVATOR_WAIT_S = 30;
export const WAIT_MAX_FRAMES = ELEVATOR_WAIT_S * LOOP_FPS;

/** One leg of a walk at a point: `kind` `cab`, `stand`, `inside` or `seat`, `why` a stand's reason. */
const legAt = (kind, start, frames, at, why = null) => Object.freeze({ kind, start, frames, at, ...(why === null ? {} : { why }) });

/** Where every walk meets the elevator: the leaves' seam, at their foot (walk note item 3). `null` with no band. */
export function threshold(band) {
    return band === null || band === undefined ? null : Object.freeze({ x: band.elevator.seam, y: band.elevator.y + band.elevator.h });
}

/**
 * WHERE A DEPARTING WALKER STANDS TO PRESS ITS CALL PLATE (walk note item 9): on the threshold's floor line, under the
 * plate's centre — or, where that would crowd a seat waiting at the threshold, as near the plate as leaves *Walker
 * clearance*'s side margin between the two bodies. `gap` is the frames a walker reaching the plates waits behind the one
 * before it has left them: § 12's *Queue spacing* at its *Walk speed*. `null` with no band.
 *
 * @param {?object} band the scene's band
 * @param {{w: number, h: number}} character the seat character's rect
 * @param {'main'|'low'} plate a seat's plate, or an intern's
 */
export function callPoint(band, character, plate) {
    if (band === null || band === undefined) {
        return null;
    }

    const door = threshold(band);
    const r = band.elevator.calls[plate];
    const body = plate === 'main' ? walkerSize(character) : INTERN_SIZE;

    return Object.freeze({
        at: Object.freeze({ x: Math.max(r.x + r.w / 2, door.x + walkerSize(character).w / 2 + body.w / 2 + CLEARANCE.margin), y: door.y }),
        plate,
        gap: Math.ceil(queueSpacing(character) / WALK_PX_PER_FRAME),
    });
}

/**
 * § 12's *Elevator lane*: `doorLane()` in front of the leaves, their span wide, centred on the seam. `null` with no band.
 *
 * @param {?object} band the scene's band
 * @param {{w: number, h: number}} character the seat character's rect
 */
export function elevatorLane(band, character) {
    const door = threshold(band);

    return door === null ? null : doorLane(door, band.elevator.w, character);
}

/**
 * § 12's *Cab spots* (walk note item 10): each a rider's feet as an offset in band px from the threshold, a negative `dy`
 * deeper into the cab. Spot 0 is the threshold, where a lone rider stands. Every spot lies on the cab floor
 * `cab-paint.js`'s `drawCabInterior()` draws at the band elevator's size.
 */
export const CAB_SPOTS = Object.freeze([[0, 0], [-20, -12], [20, -12], [-10, -24], [10, -24], [0, -34]]
    .map(([dx, dy]) => Object.freeze({ dx, dy })));

/** Rider `k`'s feet in the cab: past the last of `CAB_SPOTS`, the inner two rows' points again, in turn. */
export function cabSpot(door, k) {
    const inner = 3;
    const s = CAB_SPOTS[k < CAB_SPOTS.length ? k : inner + ((k - inner) % (CAB_SPOTS.length - inner))];

    return Object.freeze({ x: door.x + s.dx, y: door.y + s.dy });
}

/**
 * A walk's `cab` leg STOOD AT RIDER SPOT `slot` (walk note item 10). A rider whose spot is not the threshold steps between
 * the two inside the cab, over § 12's *Elevator leaves* step: a boarder in over the leg's first step (`enter`), an arrival
 * out over its last (`leave`), and a rider with no floor leg either side from where it stood (`from`). One with a floor
 * leg after it AND a `from` was turned back in the cab: it stands where it stood and leaves from there.
 * Only the cab leg's place changes, never its timing, and re-seating a seated walk gives the same legs.
 *
 * @param {list<object>} legs the walk's legs
 * @param {{x: number, y: number}} door the threshold
 * @param {number} slot the rider's spot (`cabSpot()`)
 * @param {?{x: number, y: number}} from where the rider stood in the cab, or `null`
 */
export function seatInCab(legs, door, slot, from = null) {
    const i = legs.findIndex((l) => l.kind === 'cab');

    if (i === -1) {
        return legs;
    }

    const at = cabSpot(door, slot);
    const { enter, leave, ...leg } = legs[i];
    const step = ELEVATOR_DOOR.step;

    if (i === 0 && i < legs.length - 1 && from !== null) {
        const stood = Object.freeze({ x: from.x, y: from.y });
        const out = stood.x === door.x && stood.y === door.y ? {} : { leave: Object.freeze({ to: Object.freeze({ x: door.x, y: door.y }), frames: step }) };

        return Object.freeze(legs.map((l, j) => (j === i ? Object.freeze({ ...leg, at: stood, ...out }) : l)));
    }

    const here = (p) => p.x === at.x && p.y === at.y;
    const moved = i > 0
        ? (here(door) ? {} : { enter: Object.freeze({ from: Object.freeze({ x: door.x, y: door.y }), frames: step }) })
        : i < legs.length - 1
            ? (here(door) ? {} : { leave: Object.freeze({ to: Object.freeze({ x: door.x, y: door.y }), frames: step }) })
            : (from === null || here(from) ? {} : { enter: Object.freeze({ from: Object.freeze({ x: from.x, y: from.y }), frames: step }) });

    return Object.freeze(legs.map((l, j) => (j === i ? Object.freeze({ ...leg, at, ...moved }) : l)));
}

/**
 * A departure's walk to its waiting SPOT (walk note item 9): its route to the threshold, then the spot's path back,
 * reversed, with every step it would retrace taken out (`A, B, A` is `A`) — so it turns off where the two meet rather than
 * touching the seam and stepping back. Both paths are open floor, so the joined one is. On the threshold itself, the route.
 */
function spotWalk(walk, spot) {
    if (spot.path.length === 1) {
        return walk;
    }

    const out = [];

    for (const p of [...walk.points, ...[...spot.path].reverse().slice(1)]) {
        if (out.length >= 2 && samePoint(out[out.length - 2], p)) {
            out.pop();
        } else if (out.length === 0 || !samePoint(out[out.length - 1], p)) {
            out.push(p);
        }
    }

    return walkLeg(walk.start, Object.freeze(out));
}

/**
 * A departure's WAY TO THE ELEVATOR BY ITS CALL PLATE (walk note item 9): from `from` at frame `start`, its walk to
 * `callPoint()`, its press there and its route on to the threshold — `{ press, walk, tier }`, `press` being `{ walk, stand,
 * plate, gap, line }` with `line` the frames it waits for the plates before it walks (`queueLater()`). Where either route
 * is closed, or there is no plate, it walks `straight`, with no press.
 *
 * @param {function({x: number, y: number}, {x: number, y: number}): ?{points: list<object>, tier: string}} routed
 * @param {{points: list<object>, tier: string}} straight its route from `from` to the threshold
 */
function wayOut(routed, straight, from, start, door, call) {
    const there = call === null ? null : routed(from, call.at);
    const back = there === null ? null : routed(call.at, door);

    if (back === null) {
        return Object.freeze({ press: null, walk: walkLeg(start, straight.points), tier: straight.tier });
    }

    const walk = walkLeg(start, there.points);
    const stand = Object.freeze({ kind: 'stand', start: walk.start + walk.frames, frames: CALL_PRESS_FRAMES, at: call.at, why: 'press', plate: call.plate });

    return Object.freeze({
        press: Object.freeze({ walk, stand, plate: call.plate, gap: call.gap, line: 0 }),
        walk: walkLeg(stand.start + stand.frames, back.points),
        tier: worstTier(there.tier, back.tier),
    });
}

/**
 * A departure's queue part with its way to the plates `frames` later: it stands where it set off for those frames. For a
 * departure no frame of which has been drawn (the holder's `#call()`).
 */
export function queueLater(queue, frames) {
    const p = queue.press;
    const later = (leg) => Object.freeze({ ...leg, start: leg.start + frames });

    return Object.freeze({
        ...queue,
        press: Object.freeze({ ...p, line: p.line + frames, walk: later(p.walk), stand: later(p.stand) }),
        walk: later(queue.walk),
    });
}

/**
 * The frame a departure's seeded wait is counted from: the end of its press, which called the elevator it waits for, or
 * its reaching its spot where it pressed none.
 */
export function waitFrom(queue, shape) {
    return queue.press === null ? shape.arrive : queue.walk.start;
}

/**
 * WHERE A DEPARTURE STANDS AND HOW IT BOARDS, for one waiting spot (walk note item 9): its walk to the spot, the frame it
 * arrives (`arrive`) and its walk to the threshold when it boards (`board`; `null` on the threshold itself). `queue` is the
 * departure's own part, from the render that applied its row: `lead` (its legs before it walks), `press` (`wayOut()`'s),
 * `walk`, `wait` (its seeded draw, frames) and `threshold`. `spot` is `{index, at, path}`, `spotsNear()`'s.
 */
export function queueShape(queue, spot) {
    const walk = spotWalk(queue.walk, spot);

    return Object.freeze({
        spot,
        walk,
        arrive: walk.start + walk.frames,
        board: spot.path.length === 1 ? null : walkLeg(0, spot.path),
    });
}

/**
 * The timing a departure ALONE at the elevator keeps (walk note item 5), in frames from its start: the leaves open on it
 * once it has waited its draw and is at its spot, it steps in once they are open, and they close behind it.
 */
export function loneTiming(queue, shape) {
    const D = ELEVATOR_DOOR;
    const open = Math.max(shape.arrive, waitFrom(queue, shape) + queue.wait);
    const step = Math.max(open + (shape.board?.frames ?? 0), open + D.open);

    return Object.freeze({ open, approach: open, step, close: step + D.step + D.close });
}

/**
 * A departure's legs and door span for one timing (walk note items 5 and 9): its lead; its wait for the plates (`line`), its
 * walk to its plate and its press; its walk to its spot and its wait there until `approach`; its walk to the threshold and
 * its stand there until `step`; and the `cab` behind the leaves until `close`, drawn at the threshold — the holder stands it
 * at its rider spot (`seatInCab()`).
 */
export function departureLegs(queue, shape, timing) {
    const at = queue.threshold;
    const stand = (start, frames, where, why) => Object.freeze({ kind: 'stand', start, frames, at: where, why });
    const board = shape.board === null ? null : Object.freeze({ ...shape.board, start: timing.approach });
    const atDoor = timing.approach + (board?.frames ?? 0);
    const p = queue.press;
    const called = p === null ? [] : [...(p.line > 0 ? [stand(p.walk.start - p.line, p.line, p.walk.points[0], 'line')] : []), p.walk, p.stand];
    const legs = Object.freeze([
        ...queue.lead,
        ...called,
        shape.walk,
        stand(shape.arrive, timing.approach - shape.arrive, shape.spot.at, 'wait'),
        ...(board === null ? [] : [board]),
        stand(atDoor, timing.step - atDoor, at, 'door'),
        Object.freeze({ kind: 'cab', start: timing.step, frames: timing.close - timing.step, at }),
    ]);
    const door = Object.freeze({ start: Math.max(0, timing.open), frames: timing.close - Math.max(0, timing.open) });

    return Object.freeze({ legs, door, frames: Math.max(...legs.map((l) => l.start + l.frames), door.start + door.frames) });
}

/**
 * A departure as the render that applies its row draws it: its queue part and, as if alone, its legs at the threshold with
 * its own wait — which the holder replaces when it gives it a spot. `way` is `wayOut()`'s.
 */
function departing(lead, way, wait, at) {
    const queue = Object.freeze({ lead: Object.freeze(lead), press: way.press, walk: way.walk, wait, threshold: at });
    const shape = queueShape(queue, Object.freeze({ index: 0, at, path: Object.freeze([at]) }));

    return { queue, ...departureLegs(queue, shape, loneTiming(queue, shape)) };
}

/**
 * A walker's DEPARTURE FROM WHERE IT STANDS: its `lead` legs — a laptop fading, coming out of a restroom door — then its way
 * out from `from` once they have ended, in the queue: `departing()`'s parts and the route's clearance `tier`, or `null`
 * where no route is open.
 *
 * @param {{door: object, call: ?object, routed: function, wait: function(): number}} via the walker's own threshold, call
 *        point, routes and seeded wait
 */
function departureFrom(via, from, lead) {
    const straight = via.routed(from, via.door);

    if (straight === null) {
        return null;
    }

    const way = wayOut(via.routed, straight, from, Math.max(0, ...lead.map((l) => l.start + l.frames)), via.door, via.call);

    return { ...departing(lead, way, via.wait(), via.door), tier: way.tier };
}

/**
 * The desk side an A1 or A2 row delivers (walk note item 6): A2 leaves the desk drawing the empty chair, A1 a character. A
 * render that draws the seat's desk on another side cancels the walk.
 */
const WALK_SIDE = Object.freeze({ A1: 'staffed', A2: 'empty' });

/**
 * One A1 or A2 WALK (walk note items 3 and 5): a routed path between the desk's anchor and the threshold, as legs. A2 leaves
 * as `departing()` draws it; A1 is revealed in the cab by the opening leaves, steps out, and walks to its desk while they
 * close, sitting on its walk's last frame. `door` is the frames the leaves are not shut in. `start` is where a snack trip or
 * a restroom visit in flight has the character (`tripStart()`): an A2 leaves from there, never from the desk, coming out of
 * the restroom door first. With no motion, desk, band or open route the row is drawn without its walk (item 7).
 */
export function walkEffect(base, id, anchor, door, call, motion, character, box, walking, start = null) {
    const key = keyOf(base);
    const none = (narrate) => noWalk(base, id, walking, narrate);

    if (!motion || anchor === null || door === null) {
        return none(false);
    }

    const [from, to] = id === 'A2' ? [start ?? anchor, door] : [door, anchor];
    const lead = start?.lead ?? 0;
    const routeTo = seatRoutes(walking, key, anchor);
    const routed = routeTo(from, to);

    if (routed === null) {
        return none(walking.inRoom(key));
    }

    const { points } = routed;
    const D = ELEVATOR_DOOR;
    const at = Object.freeze({ x: door.x, y: door.y });
    const cab = (start, frames) => Object.freeze({ kind: 'cab', start, frames, at });
    const way = id !== 'A2' ? null : wayOut(routeTo, routed, from, lead, door, call);
    const drawn = id === 'A2'
        ? departing(lead > 0 ? [Object.freeze({ kind: 'inside', start: 0, frames: lead, at: Object.freeze({ x: from.x, y: from.y }) })] : [], way, walking.wait(key, base.cause), at)
        : {
            queue: null,
            legs: Object.freeze([cab(0, D.open), Object.freeze({ kind: 'stand', start: D.open, frames: D.step, at, why: 'step' }), walkLeg(D.open + D.step, points)]),
            door: Object.freeze({ start: 0, frames: D.open + D.step + D.close }),
        };

    return seatWalk(base, id, walking, character, box, {
        legs: drawn.legs,
        door: drawn.door,
        ...(drawn.queue === null ? {} : { queue: drawn.queue }),
        ...(start === null ? {} : { from_trip: true }),
        clearance: way?.tier ?? routed.tier,
    });
}

/**
 * A seat's ROUTES (walk note item 3), from one point to another for its body, its own desk open on its anchor's row:
 * `{ points, tier }`, or `null` where none exists. One reader for its walk and its turn-round.
 */
function seatRoutes(walking, key, anchor) {
    return (a, b) => {
        const r = walking.route(key, anchor, a, b);

        return r === null ? null : { points: r.points, tier: r.tier };
    };
}

/**
 * A seat's row DRAWN WITHOUT ITS WALK (walk note item 7): no legs, frames 0, no door. `narrate` is § 5.5's line, for a desk
 * inside a room that cannot reach the elevator — a defect of the map, never an overflow desk, which stands on no grid.
 */
function noWalk(base, id, walking, narrate) {
    return Object.freeze({
        ...base,
        route: 'none',
        side: WALK_SIDE[id],
        lattice_key: walking.key,
        frames: 0,
        legs: Object.freeze([]),
        door: null,
        clearance: null,
        size: null,
        frame: null,
        no_route: narrate,
    });
}

/**
 * A seat's ROUTED WALK EFFECT, a walk or a turn-round of one: its legs, its door span (`null` for none), `door_rest` where a
 * turn-round carries leaves still closing from the walk it replaced, its queue part where it departs, and the clearance
 * tier of its route. `size` is the walker's rect, which its route keeps clear; `frame` the size its image is drawn at
 * (§ 10.4), centred on the feet.
 */
function seatWalk(base, id, walking, character, box, parts) {
    const { legs, door, door_rest: rest = null, ...more } = parts;
    const spans = [door, rest].filter((s) => s !== null && s !== undefined);

    return Object.freeze({
        ...base,
        route: 'routed',
        side: WALK_SIDE[id],
        lattice_key: walking.key,
        legs: Object.freeze(legs),
        door: door === null ? null : Object.freeze(door),
        ...(rest === null ? {} : { door_rest: Object.freeze(rest) }),
        ...more,
        no_route: false,
        size: walkerSize(character),
        frame: Object.freeze((({ w, h }) => ({ w, h }))(characterOverdraw(box, character).overdraw)),
        frames: Math.max(...legs.map((l) => l.start + l.frames), ...spans.map((s) => s.start + s.frames)),
    });
}

/**
 * A seat's A1 or A2 that lands WHILE ITS OPPOSITE WALK IS IN FLIGHT turns the walker round (walk note item 6a): `turnRound()`
 * over the seat's geometry — its desk's anchor, the main call plate, its own seeded wait. One already at its desk, or with
 * no open route, is the row drawn without its walk. The holder admits the turn only where nothing but the row itself
 * touched the walk it replaces.
 */
export function seatTurn(base, id, flying, anchor, door, call, character, box, walking) {
    const key = keyOf(base);
    const routeTo = seatRoutes(walking, key, anchor);
    const turned = turnRound(flying, {
        // The row says where the person goes, whatever shape the walk turned from.
        to: id === 'A1' ? 'desk' : 'elevator',
        door,
        anchor,
        lead: [],
        home: (p) => routeTo(p, anchor),
        out: (p, lead) => departureFrom({ door, call, routed: routeTo, wait: () => walking.wait(key, base.cause) }, p, lead),
    });

    if (turned === null || turned.seated === true) {
        return noWalk(base, id, walking, false);
    }

    return seatWalk(base, id, walking, character, box, {
        legs: turned.legs,
        door: turned.door,
        door_rest: turned.door_rest ?? null,
        ...(turned.queue === undefined ? {} : { queue: turned.queue }),
        leg_kind: 'turn',
        turned_in: turned.turned_in,
        turned_at: turned.turned_at,
        clearance: turned.tier,
    });
}

/** Where an envelope or a walk meets a desk: the character's column, at the desk's own mid-height. */
export function anchorOf(desk) {
    return Object.freeze({ x: desk.anchor_x, y: desk.anchor_y });
}

/** A desk's SEAT as the lattice reads it: its anchor, and the furniture its own seat keeps its feet off. */
function seatOf(desk, character) {
    const at = desk.box;

    return Object.freeze({
        anchor: anchorOf(desk),
        solid: Object.freeze(seatSolid({ width: at.w, height: at.h }, character).map((r) => Object.freeze({ x: at.x + r.x, y: at.y + r.y, w: r.w, h: r.h }))),
    });
}

/**
 * A desk's INTERNS as the lattice reads them: each stool's foot, which its intern's walks are routed to and from, with its
 * row's couch footprint and the way the desk declares its seats face, and the furniture an intern keeps its feet off.
 */
export function internsOf(desk, character) {
    const at = desk.box;
    const box = { width: at.w, height: at.h };
    const placed = (r) => Object.freeze({ x: at.x + r.x, y: at.y + r.y, w: r.w, h: r.h });
    const couches = couchFootprints(box, character).map(placed);

    return Object.freeze({
        solid: Object.freeze(internSolid(box, character).map(placed)),
        seats: Object.freeze(stoolSlots(box, character).map((s) => Object.freeze({
            anchor: Object.freeze({ x: at.x + s.x + s.w / 2, y: at.y + s.y + s.h }),
            couch: couches[s.row],
            facing: desk.seat_facing,
        }))),
    });
}

/**
 * The LATTICE KEY (walk note item 6): a fingerprint of exactly what the walkable model reads. A render whose key differs
 * from a walk's cancels it: the walk was routed on a floor no longer drawn. What the painter drew — its failed assets, the
 * theme's `drawn` — is deliberately not in it: the lattice reads the map's cells.
 */
export function latticeKey(frame, input, grids, kinds) {
    const status = (url) => {
        const held = input.tilesets.get(url);

        return held === undefined ? 'absent' : held.pending === true ? 'pending' : held.failure !== undefined ? 'failure' : 'tileset';
    };
    const urls = [...new Set(grids.flatMap((g) => (Array.isArray(g.map.tilesets) ? g.map.tilesets : [])
        .filter((entry) => typeof entry?.source === 'string')
        .map((entry) => tilesetUrl(entry.source))))].sort();

    return JSON.stringify([
        input.layout_version ?? null,
        frame.rooms.map((room) => [room.install_id, room.origin?.x ?? null, room.origin?.y ?? null, room.map?.map_version ?? null, room.mapless === true]),
        grids.some((g) => g.install_id === null),
        kinds,
        urls.map((url) => [url, status(url)]),
    ]);
}

/**
 * The ROUTING one render's walks share (walk note item 3): a lattice per walker body, every route over it, and each
 * departure's seeded wait.
 */
export function walkRouting({ key, extent, cell, obstacles, desks, draw, character }) {
    const grids = new Map();
    const desksByKey = new Map(desks.map((d) => [d.key, d]));
    // Built at the first walk that asks, so a render that carries none builds none.
    const built = (body) => {
        const id = `${body.w}x${body.h}`;

        if (!grids.has(id)) {
            grids.set(id, extent === null || cell === null ? null : lattice({
                extent,
                cell,
                obstacles,
                desks: desks.map((d) => ({ key: d.key, rects: [d.slot_rect, d.box].filter((r) => r !== null), seat: seatOf(d, character), interns: internsOf(d, character) })),
                body,
            }));
        }

        return grids.get(id);
    };
    return {
        key,
        route: (seat, anchor, from, to, body = walkerSize(character)) => {
            const g = built(body);

            return g === null ? null : route(g, from, to, { key: seat, anchor });
        },
        inRoom: (seat) => (desksByKey.get(seat)?.slot_rect ?? null) !== null,
        // The character tree's seeded draw (§ 10.4), so every viewer agrees. With no tree held the walker waits none.
        wait: (seat, cause) => (typeof draw === 'function' ? draw(seat, `elevator-wait:${cause}`) % (WAIT_MAX_FRAMES + 1) : 0),
        get lattice() {
            return built(walkerSize(character));
        },
        // One body's lattice: the snack corner's spots are found on the visitor's own.
        grid: (body) => built(body),
    };
}

/**
 * WHAT ONE RENDER DID TO EACH INTERN (item 19): its gains and losses over the render's A10 rows, folded to the net of them.
 * An intern whose first edge is a loss was in the array before the render, and one whose last edge is a gain is in it
 * after; the edges between draw nothing. `<seat key>~<call_id>` → `{ seat, before, after, first, last, cause, exact }`,
 * `first` and `last` the elements of those two edges, `cause` the last one's row — the row that draws the net — and `exact`
 * whether every one of its deltas was inside the cap (item 15).
 */
export function internNets(rows, frame) {
    const nets = new Map();

    for (const row of rows.filter((r) => r.animation_id === 'A10')) {
        const seat = keyOf(row);
        const move = (frame.desks.interns ?? []).find((m) => m.key === seat && m.cause === row.cause) ?? null;

        for (const [element, after] of [...(move?.gained ?? []).map((s) => [s, true]), ...(move?.lost ?? []).map((s) => [s, false])]) {
            const key = `${seat}~${element.call_id}`;
            const was = nets.get(key) ?? { seat, before: !after, first: element, exact: true };

            nets.set(key, { ...was, after, last: element, cause: row.cause, exact: was.exact && move.exact });
        }
    }

    return nets;
}

/** An intern walk's direction, read off the walk whatever shape it has: heading for its stool, or for the elevator. */
export const headsIn = (effect) => effect.heading === 'stool';

/**
 * ONE A10 ROW's WALKS (§ 6.2's *Interns ride the elevator too*, items 13–16 and 19): an effect per intern whose net over the
 * render (`nets`, `internNets()`) this row is the last edge of, each keyed `<seat key>~<call_id>` and routed for the intern's
 * body between its stool's foot and the threshold. From where it is — its stool, a trip, or a walk in flight — an intern the
 * render gained goes to its stool and one it lost to the elevator; one gained and lost is seen in the cab, or, already on its
 * way out, stays on it; and one that is in the array before and after draws nothing.
 *
 * ⛔ AT THE CAP NOTHING WALKS (item 15): past it the array is a reduction, so a lost `call_id` is not a stop and a gained one
 * not a spawn (`net.exact`).
 */
export function internWalks(row, base, interns, band, moving, character, box, walking, nets) {
    const seat = keyOf(row);

    if (!moving) {
        return [];
    }

    const door = threshold(band);

    if (door === null) {
        return [];
    }

    const desk = interns.desks.get(seat);
    // An intern presses the LOW call plate, at its own reach.
    const call = callPoint(band, character, 'low');
    const shape = (element, kind) => {
        const key = `${seat}~${element.call_id}`;
        const anchor = slotFoot(desk, element.slot, box, character);

        return {
            ...base,
            call_id: element.call_id,
            intern_key: key,
            intern_seat_key: internKey(row.seat_id, element.call_id),
            slot: element.slot,
            anchor,
            leg_kind: kind,
            heading: kind === 'arrive' ? 'stool' : 'elevator',
            activity_state: element.activity_state ?? null,
            // Read off the element, which for a departure is the PREVIOUS seat object's: the frame's desk no longer holds it.
            species: element.species ?? null,
            lattice_key: walking.key,
            size: INTERN_SIZE,
            frame: Object.freeze({ w: STOOL_FRAME, h: STOOL_H }),
            side: null,
        };
    };
    // The wait is drawn over the INTERN's key, so two leaving on one delta wait apart.
    const viaOf = (fx) => ({
        door,
        call,
        routed: (from, to) => (fx.anchor === null ? null : walking.route(seat, fx.anchor, from, to, INTERN_SIZE)),
        wait: () => walking.wait(fx.intern_key, row.cause),
    });
    // An intern gained before it had stood up is on its stool: its laptop comes back from the opacity it had faded to, drawn
    // as A24's fade is, on the stool. The row is still A10's; no A24 row is logged for it.
    const laptopBack = (fx) => laptopFade({ ...base, animation_id: 'A24' }, fx.call_id, fx.intern_key,
        interns.laptop_at(fx.intern_key), fx.activity_state === 'working' ? 1 : 0, moving);
    const out = [];

    for (const [key, net] of nets) {
        if (net.seat !== seat || net.cause !== row.cause || !net.exact || (net.before && net.after)) {
            continue;
        }

        const flying = interns.in_flight.get(key) ?? null;

        if (net.before) {
            // From the stool the render found it on, whatever slot an edge between gave it.
            const fx = shape(net.first, 'leave');

            out.push(internDeparture(fx, viaOf(fx), interns));
        } else if (net.after) {
            const fx = shape(net.last, 'arrive');

            out.push(internArrival(fx, viaOf(fx), flying, laptopBack));
        } else if (flying === null) {
            const fx = shape(net.first, 'arrive');

            out.push(internBlink(internArrival(fx, viaOf(fx), null, laptopBack)));
        }
    }

    return out.filter((fx) => fx !== null);
}

/**
 * An intern's LAPTOP FADE as an effect, over § 12's *Laptop fade* from `from` to `to`, on the stool it sits at: A24's rows
 * (`scene.js`'s `laptopFades()`), and the laptop of an intern that never got up (`internWalks()`). No frames where there is
 * no motion or nothing to fade.
 */
export function laptopFade(base, call_id, intern_key, from, to, moving) {
    return Object.freeze({ ...base, call_id, intern_key, from, to, frames: moving && from !== to ? LAPTOP_FADE : 0 });
}

/** An intern's ROUTED WALK EFFECT, as `seatWalk()` is a seat's; `rest` is a turn-round's `door_rest`. */
function internWalk(fx, legs, door, tier, queue = null, rest = null) {
    return Object.freeze({
        ...fx,
        route: 'routed',
        clearance: tier,
        legs: Object.freeze(legs),
        door: door === null ? null : Object.freeze(door),
        ...(rest === null ? {} : { door_rest: Object.freeze(rest) }),
        ...(queue === null ? {} : { queue }),
        no_route: false,
        frames: Math.max(...legs.map((l) => l.start + l.frames), ...[door, rest].filter((d) => d !== null).map((d) => d.start + d.frames)),
    });
}

/** An arriving walk's legs with its `seat` leg last: the laptop of an intern that arrives working, rising at its stool. */
function seatedWith(fx, legs) {
    const last = legs[legs.length - 1];

    // The painter reads the fade off the intern's HELD state, so one that went idle on the way sits with none; an intern
    // that arrives idle has no `seat` leg at all.
    return fx.activity_state !== 'working' ? legs
        : [...legs, Object.freeze({ ...legAt('seat', last.start + last.frames, LAPTOP_FADE, fx.anchor), laptop_from: 0, laptop_to: 1 })];
}

/**
 * An intern ARRIVES: as a seat does (`walkEffect()`'s A1), its laptop fading in at its stool; or, with its walk out in flight
 * (`flying`), turned back to the stool it left — or, not yet off that stool, its laptop back (`laptopBack()`). `null` with no
 * open route. Given another stool, because another intern has taken the one it left, it is on that one at once: the holder
 * admits no walk in place of one whose anchor moved (`in-flight.js`).
 */
function internArrival(fx, { door, routed }, flying, laptopBack) {
    if (flying !== null) {
        const turned = turnRound(flying, { to: 'desk', door, anchor: fx.anchor, home: (from) => routed(from, fx.anchor) });

        if (turned === null) {
            return null;
        }

        return turned.seated === true ? laptopBack(fx)
            : internWalk({ ...fx, leg_kind: 'turn', turned_in: turned.turned_in, turned_at: turned.turned_at },
                seatedWith(fx, turned.legs), turned.door, turned.tier, null, turned.door_rest ?? null);
    }

    const r = routed(door, fx.anchor);

    if (r === null) {
        return null;
    }

    const D = ELEVATOR_DOOR;
    const w = walkLeg(D.open + D.step, r.points);

    return internWalk(fx, seatedWith(fx, [legAt('cab', 0, D.open, door), legAt('stand', D.open, D.step, door, 'step'), w]),
        { start: 0, frames: D.open + D.step + D.close }, r.tier);
}

/**
 * An intern LEAVES (items 13, 14 and 16): from where a trip in flight has it, out of the restroom door first; turned round
 * from an arrival in flight; or from its stool, once its laptop has faded from the opacity it has reached. `null` where
 * nothing is left to draw.
 */
function internDeparture(fx, via, interns) {
    const trip = interns.trips.get(fx.intern_key) ?? null;

    if (trip !== null) {
        const { lead, ...here } = tripStart(trip);
        const gone = departureFrom(via, here, lead > 0 ? [legAt('inside', 0, lead, Object.freeze(here))] : []);

        return gone === null ? null : internWalk({ ...fx, from_trip: true }, gone.legs, gone.door, gone.tier, gone.queue);
    }

    const flying = interns.in_flight.get(fx.intern_key) ?? null;
    const from = interns.laptop_at(fx.intern_key) ?? (fx.activity_state === 'working' ? 1 : 0);
    const fade = from > 0 ? [Object.freeze({ ...legAt('seat', 0, LAPTOP_FADE, fx.anchor), laptop_from: from, laptop_to: 0 })] : [];

    if (flying !== null && headsIn(flying.effect)) {
        const turned = turnRound(flying, {
            to: 'elevator',
            door: via.door,
            anchor: fx.anchor,
            lead: fade,
            out: (p, lead) => departureFrom(via, p, lead),
        });

        return turned === null ? null : internWalk({ ...fx, leg_kind: 'turn', turned_in: turned.turned_in, turned_at: turned.turned_at },
            turned.legs, turned.door, turned.tier, turned.queue ?? null, turned.door_rest ?? null);
    }

    const gone = departureFrom(via, fx.anchor, fade);

    return gone === null ? null : internWalk(fx, gone.legs, gone.door, gone.tier, gone.queue);
}

/**
 * An intern GAINED AND LOST IN ONE RENDER, nowhere on the floor before it (item 19): the leaves open on it standing in the
 * cab and close over it. The two rows' one drawing, from the `arrival` it would have been; `null` where that has no route.
 */
function internBlink(arrival) {
    if (arrival === null) {
        return null;
    }

    const D = ELEVATOR_DOOR;
    const at = arrival.legs[0].at;

    return Object.freeze({
        ...arrival,
        leg_kind: 'blink',
        heading: 'elevator',
        legs: Object.freeze([Object.freeze({ kind: 'cab', start: 0, frames: D.open + D.close, at })]),
        door: Object.freeze({ start: 0, frames: D.open + D.close }),
        frames: D.open + D.close,
    });
}

/**
 * A walker's POSE, `flying.elapsed_ms` into the walk it is on: the only thing a turn-round reads of that walk. `p` is where
 * its feet are drawn, `where` is `floor`, `cab` or `inside` a restroom door, `inside_left` the frames until it is out of that
 * door, `leaves` what the elevator's leaves are doing now (`leavesNow()`) and `tier` the walk's clearance tier, which a turn
 * that walks no new route keeps.
 */
export function poseOf(flying) {
    const fx = flying.effect;
    const e = flying.elapsed_ms / fx.frame_interval_ms;
    const here = pointAt(fx, flying.elapsed_ms);
    const leg = fx.legs[here.leg];

    return Object.freeze({
        p: Object.freeze({ x: here.x, y: here.y }),
        where: here.where,
        inside_left: here.where === 'inside' ? leg.start + leg.frames - e : 0,
        leaves: leavesNow(fx, e),
        tier: fx.clearance,
    });
}

/**
 * WHAT THE LEAVES ARE DOING `e` frames into a walk, by the spans it carries: `{ state, span }`, `state` `open` while they are
 * opening or open, `closing`, or `shut` with no span moving them now; `span` in frames from this instant, or `null`.
 */
function leavesNow(effect, e) {
    const D = ELEVATOR_DOOR;
    const spans = [effect.door_rest, effect.door]
        .filter((s) => s !== null && s !== undefined)
        .map((s) => Object.freeze({ start: s.start - e, frames: s.frames }));
    const span = spans.find((s) => s.start <= 0 && 0 < s.start + s.frames) ?? null;

    if (span === null) {
        return { state: 'shut', span: null };
    }

    return { state: span.start + span.frames - D.close > 0 ? 'open' : 'closing', span };
}

/** Two points as one where they agree to a millionth of a pixel. */
const atPoint = (a, b) => Math.round(a.x * 1e6) === Math.round(b.x * 1e6) && Math.round(a.y * 1e6) === Math.round(b.y * 1e6);

/**
 * THE TURN-ROUND, one primitive for every walker whose fact reverses while its walk is in flight (walk note items 6a and
 * 16): it turns from where it is drawn at the cancelling render's instant, finishing only what is physically irreversible —
 * a closing or shut cab, coming out of a restroom door — and the new effect replaces the old one in the holder. `flying` is
 * the holder's `{ effect, elapsed_ms }`; `way` the walker's own geometry — `to` (`elevator` or `desk`), `door` (the
 * threshold), `anchor`, `lead` (the legs an intern's departure from its stool begins with), `out(from, lead)`
 * (`departureFrom()`) and `home(from)` (its route to its anchor, or `null`).
 *
 * ⛔ THE TURN READS THE FIGURE's POSE AND THE ROW's DIRECTION, NEVER A LABEL OF THE WALK IT LEAVES: `turn()` is handed
 * nothing else, so a turn-round of a turn-round of any depth is the same reading of the same two facts.
 */
export function turnRound(flying, way) {
    const pose = poseOf(flying);
    const turned = turn(pose, way);

    return turned === null || turned.seated === true ? turned : { ...turned, turned_in: pose.where, turned_at: pose.p };
}

/**
 * The turn itself, from a pose (`poseOf()`). Leaves that have begun to open finish opening before they close, and leaves
 * that have begun to close close as they began to, so nothing drawn is re-timed.
 *
 * @returns {?object} `{ legs, door, door_rest?, queue?, tier }`; `{ seated: true }` for a walker already at its desk;
 *          `null` where no route exists or nothing is left to draw
 */
function turn(pose, way) {
    return way.to === 'elevator' ? turnToElevator(pose, way) : turnToDesk(pose, way);
}

/** The span moving opening or open leaves, finished: they open fully, and close once `after` (frames from now) has passed. */
function finished(span, after) {
    const D = ELEVATOR_DOOR;
    const close = Math.max(after, span.start + D.open);

    return Object.freeze({ start: span.start, frames: close + D.close - span.start });
}

/** Whatever the leaves are doing now, as the `door_rest` of a walker no longer behind them. */
function leavesLeft(leaves) {
    if (leaves.state === 'shut') {
        return {};
    }

    return { door_rest: leaves.state === 'closing' ? leaves.span : finished(leaves.span, 0) };
}

/** The `inside` leg a walker coming out of a restroom door finishes before it walks. */
const comingOut = ({ p, where, inside_left: left }) => (where === 'inside' ? [legAt('inside', 0, left, p)] : []);

/**
 * TURNED TO THE ELEVATOR (an intern's item 16, a seat's A2): in the cab it stays and the leaves close over it, or behind
 * shut leaves it has gone; on the threshold with the leaves open it steps back in; at its anchor it departs from there; and
 * anywhere else it walks out from where it is, a departure the holder queues.
 */
function turnToElevator(pose, way) {
    const D = ELEVATOR_DOOR;
    const at = way.door;
    const { p, where, leaves } = pose;

    if (where === 'cab') {
        if (leaves.state === 'open') {
            const door = finished(leaves.span, 0);

            return { legs: [legAt('cab', 0, door.start + door.frames, at)], door, tier: pose.tier };
        }

        return leaves.state === 'closing'
            ? { legs: [legAt('cab', 0, leaves.span.start + leaves.span.frames, at)], door: null, door_rest: leaves.span, tier: pose.tier }
            : null;
    }

    if (where === 'floor' && atPoint(p, at) && leaves.state === 'open') {
        const door = finished(leaves.span, D.step);

        return { legs: [legAt('stand', 0, D.step, at, 'step'), legAt('cab', D.step, door.start + door.frames - D.step, at)], door, tier: pose.tier };
    }

    const home = where === 'floor' && atPoint(p, way.anchor);
    const gone = home ? way.out(way.anchor, way.lead) : way.out(p, comingOut(pose));

    return gone === null ? null : { legs: gone.legs, door: gone.door, queue: gone.queue, tier: gone.tier, ...leavesLeft(leaves) };
}

/** A walk home from `from` at frame `start`, `{ walk, tier }`, or `null` where no route is open. */
function homeFrom(way, from, start) {
    const r = way.home(from);

    return r === null ? null : { walk: walkLeg(start, r.points), tier: r.tier };
}

/**
 * TURNED TO ITS DESK (a seat's A1, or an intern gained during its walk out): at its anchor it sits at
 * once, in the cab it rides back (`turnInCab()`), and anywhere else it walks home from where it is.
 */
function turnToDesk(pose, way) {
    const { p, where, leaves } = pose;

    if (where === 'floor' && atPoint(p, way.anchor)) {
        return { seated: true };
    }

    if (where === 'cab') {
        return turnInCab(leaves, way);
    }

    const h = homeFrom(way, p, where === 'inside' ? pose.inside_left : 0);

    if (h === null) {
        return null;
    }

    return { legs: [...comingOut(pose), h.walk], door: null, ...leavesLeft(leaves), tier: h.tier };
}

/**
 * Turned to its desk IN THE CAB: with the leaves opening or open it steps out once they are open and walks home; with them
 * closing or shut the ride completes — they stay shut through the next frame and open again on it, as an arrival's do.
 */
function turnInCab(leaves, way) {
    const D = ELEVATOR_DOOR;
    const at = way.door;
    const h = homeFrom(way, at, 0);

    if (h === null) {
        return null;
    }

    if (leaves.state === 'open') {
        const out = Math.max(0, leaves.span.start + D.open) + D.step;

        return { legs: [legAt('cab', 0, out, at), Object.freeze({ ...h.walk, start: out })], door: finished(leaves.span, out), tier: h.tier };
    }

    // The leaves' last closing instant is a whole millisecond — two whole-ms instants apart — so the frame after it is
    // counted in ms.
    const I = 1000 / LOOP_FPS;
    const shut = leaves.state === 'closing' ? Math.round((leaves.span.start + leaves.span.frames) * I) : 0;
    const R = Math.ceil(shut / I) + 1;

    return {
        legs: [legAt('cab', 0, R + D.open, at), legAt('stand', R + D.open, D.step, at, 'step'), Object.freeze({ ...h.walk, start: R + D.open + D.step })],
        door: Object.freeze({ start: R, frames: D.open + D.step + D.close }),
        ...(leaves.state === 'closing' ? { door_rest: leaves.span } : {}),
        tier: h.tier,
    };
}
