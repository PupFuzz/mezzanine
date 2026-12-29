/**
 * BREAKS AND TRIPS — `docs/design/FLOOR.md` § 6.6's snack break and § 6.7's restroom break, as data: each walker's two
 * chains of breaks, the snack tables' spots and the restroom doors' thresholds, leaves and lanes, the trip a break plans
 * over the scene's routes, the walk home when a trip is cut short, and the thought its walker carries.
 *
 * ⛔ A MODEL, AS THE SCENE IS: `floor/scene.js`'s `buildScene()` hands `snackCorner()` and `restroomDoor()` its desks,
 * tiles, routing and input, and `floor/in-flight.js` decides when a planned trip starts and holds it. Every break is a
 * pure function of a walker's key and the clock, through the character tree's seeded draw, which arrives as an input.
 *
 * ⛔ IT NEVER IMPORTS THE SCENE: what it shares with the elevator walks (`floor/walks.js`) is `floor/walk-parts.js`'s. `floor/scene.js`
 * re-exports the names a caller of the scene reads.
 */

import { LOOP_FPS, SNACK_HELD } from '../wire/animation-set.js';
import { planPlates } from './map-tiles.js';
import { BUBBLE_GAP, BUBBLE_MAX_W, BUBBLE_PAD, LINE, STOOL_FRAME, STOOL_H, characterOverdraw, cloudOutline, internKey, TRAIL_REACH, trailCircles, wrap } from './desk-layout.js';
import { CLEARANCE, CLEARANCE_TIERS, blockedFor, cellAt, cellCentre, pointAt, polylineLength, spotsNear } from './route.js';
import { SNACK_LINES } from './snack-lines.js';
import { RESTROOM_RETURN_LINES, SNACK_RETURN_LINES } from './return-lines.js';
import { SNACK_ITEMS, snackChats } from './snack-act.js';
import { ELEVATOR_DOOR, INTERN_SIZE, doorLane, form, inLane, laneFrame, queueSpacing, samePoint, slotFoot, walkLeg, walkerSize, worstTier } from './walk-parts.js';

/**
 * THE SNACK GAP (§ 12's *Snack gap*, § 6.6 item 4): a walker's next break begins a seeded number of seconds
 * after its previous break BEGAN, uniform over this range — one to two hours. Chosen; it carries no fact.
 */
export const SNACK_GAP_S = Object.freeze({ min: 3600, max: 7200 });

/**
 * THE CHAIN's DAILY ANCHOR (§ 12's *Snack anchor*, § 6.6 item 4): the chain of breaks restarts once a day of
 * the corrected server clock (`⌊t ÷ 86,400⌋`, a UTC day), at a seeded second under one minimum gap into it — so a page
 * derives any instant's breaks from at most the day before's anchor and never replays the walker's history.
 */
export const SNACK_DAY_S = 86400;

/** § 12's *Snack dwell*: how long a visitor stands at its table, seeded per key and break. Chosen. */
export const SNACK_DWELL_S = Object.freeze({ min: 45, max: 75 });

/**
 * § 12's *Snack tables* (§ 6.6 item 2): the two standing kinds of the snack corner, the size of each kind's
 * tile, and whose body each serves — the seat's (`walkerSize()`) at the tall table, the intern's (`INTERN_SIZE`) at the
 * low one. The tile's rect is the obstacle the lattice blocks, read off the map like every standing tile's.
 */
export const SNACK_TABLES = Object.freeze({
    'snack-table': Object.freeze({ w: 72, h: 96, visitor: 'seat' }),
    'snack-table-low': Object.freeze({ w: 48, h: 64, visitor: 'intern' }),
});

/**
 * § 12's *Snack spacing*: the least distance between two visitors' spots, centre to centre — the visitor's
 * drawn width plus the `clear` tier's side margin, *Queue spacing*'s formula over the visitor's own body.
 */
export function snackSpacing(body) {
    return body.w + CLEARANCE.margin;
}

/**
 * § 12's *Snack spot* (§ 6.6 item 3): spot 0's offset from the table tile's bottom-left corner for a visitor
 * of `body` — half its width beside the table's front-left corner, *Walker clearance*'s depth plus 1 px below the foot,
 * before the snap to its lattice cell's centre; `mirror` is the front-right corner's, `dx` from the tile's right edge.
 */
export function snackSpotOffset(body) {
    return Object.freeze({ dx: -body.w / 2, mirror: body.w / 2, dy: CLEARANCE.depth + 1 });
}

/**
 * THE RECESS the painter clips an occupant to and draws the leaf over (§ 6.7 item 2): the door frame's opening,
 * inside its jambs and under its head, down to the sill, in the tile's px — the house theme's frame (6 px jambs, a 10 px
 * head under the sign plate, a 4 px sill), so the leaf fills what the frame leaves open.
 */
export const RESTROOM_RECESS = Object.freeze({ x: 6, y: 32, w: 52, h: 107 });

/**
 * § 12's *Restroom line* (§ 6.7 item 4): the one string every restroom walker carries in its thought bubble. One string,
 * no list, no seeded pick; [§ 5.4] records it by name as text the wire did not send.
 */
export const RESTROOM_LINE = 'Taking a restroom break';

/**
 * THE RESTROOM GAP (§ 12's *Restroom gap*, § 6.7 item 4): a walker's next restroom break begins a seeded
 * number of seconds after its previous one BEGAN, uniform over this range — one to five hours. Chosen; it carries no fact.
 */
export const RESTROOM_GAP_S = Object.freeze({ min: 3600, max: 18000 });

/** § 12's *Restroom dwell*: how long a visitor is inside, seeded per key and break. Chosen. */
export const RESTROOM_DWELL_S = Object.freeze({ min: 90, max: 150 });

/**
 * THE DAY's ANCHOR BREAK of walker `key` (§ 6.6 item 4): `day × 86,400 + draw(key, '<prefix>-anchor:' + day)
 * mod <the chain's minimum gap>` — a seeded second in the first hour of UTC day `day` of the corrected server clock, under
 * one minimum gap, so the walkers of one floor do not all break at midnight. Absolute seconds. `chain` is the chain's
 * field prefix and gap range — the snack chain's (`SNACK_CHAIN`, § 12's *Snack anchor*) unless named; the
 * restroom chain is the same rule under `RESTROOM_CHAIN` (§ 12's *Restroom anchor*), one scheduler for both.
 *
 * @param {function(string, string): number} draw `resources/characters/seed.js`'s `draw()`
 */
export function snackAnchor(draw, key, day, chain = SNACK_CHAIN) {
    return day * SNACK_DAY_S + (draw(key, `${chain.prefix}-anchor:${day}`) % chain.gap.min);
}

/** The chains already derived, per draw function and `<prefix> <key> <day>` — a pure function's answers, kept small. */
const CHAINS = new WeakMap();

/**
 * ONE WALKER's BREAKS IN ONE DAY OF THE CHAIN (§ 6.6 item 4): the start seconds from the day's anchor break
 * up to, and not including, the next day's — each the one before it plus a gap `gap.min + draw(key, '<prefix>-gap:' + s)
 * mod (hi − gap.min + 1)`, where `hi` is the least of `gap.max` and what still leaves one minimum gap before the next
 * anchor. So EVERY gap — inside a day and across the anchor into the next — lies in the chain's range: the steps far from
 * the next anchor are uniform over the whole range, and only the last one or two of a day are narrowed so the chain lands
 * on the next day's anchor a whole gap later. One draw per break and two anchors a day, whatever the hour asked about.
 * `chain` as `snackAnchor()`'s.
 */
export function snackDay(draw, key, day, chain = SNACK_CHAIN) {
    let cache = CHAINS.get(draw);

    if (cache === undefined || cache.size > 512) {
        cache = new Map();
        CHAINS.set(draw, cache);
    }

    const id = `${chain.prefix} ${key} ${day}`;

    if (!cache.has(id)) {
        const next = snackAnchor(draw, key, day + 1, chain);
        const starts = [snackAnchor(draw, key, day, chain)];

        for (let s = starts[0]; next - s > chain.gap.max;) {
            const hi = Math.min(chain.gap.max, next - s - chain.gap.min);

            s += chain.gap.min + (draw(key, `${chain.prefix}-gap:${s}`) % (hi - chain.gap.min + 1));
            starts.push(s);
        }

        cache.set(id, Object.freeze(starts));
    }

    return cache.get(id);
}

/**
 * ONE BREAK (§ 6.6 item 4): the break of walker `key` that begins at absolute second `start` — its dwell,
 * `45 + draw(key, 'snack-dwell:' + start) mod 31` seconds, and its food line, `draw(key, 'snack-line:' + start) mod` the
 * length of `snack-lines.js`'s list (drawn only for a busy walker, § 6.6 item 4), its return line,
 * `draw(key, 'snack-return-line:' + start) mod` the length of `return-lines.js`'s snack list, and what it takes from the
 * table, `draw(key, 'snack-item:' + start) mod` the length of `SNACK_ITEMS` — a coffee or a donut (`snack-act.js`) — the
 * character tree's one seeded draw over the walker's key (the seat's, or the intern's `<seat key>~<call_id>`) and the break's own second, so
 * every viewer and every reload draw one break, one dwell, one line each way and one item.
 */
export function snackBreak(draw, key, start) {
    return Object.freeze({
        start_s: start,
        dwell_s: SNACK_DWELL_S.min + (draw(key, `snack-dwell:${start}`) % (SNACK_DWELL_S.max - SNACK_DWELL_S.min + 1)),
        line: draw(key, `snack-line:${start}`) % SNACK_LINES.length,
        return_line: draw(key, `snack-return-line:${start}`) % SNACK_RETURN_LINES.length,
        item: SNACK_ITEMS[draw(key, `snack-item:${start}`) % SNACK_ITEMS.length],
    });
}

/**
 * ONE RESTROOM BREAK (§ 6.7 item 4): the break of walker `key` that begins at absolute second `start` — its
 * dwell inside, `90 + draw(key, 'restroom-dwell:' + start) mod 61` seconds (§ 12's *Restroom dwell*). Its line out is the
 * one fixed string (`RESTROOM_LINE`), so it draws none; its return line is `draw(key, 'restroom-return-line:'
 * + start) mod` the length of `return-lines.js`'s restroom list.
 */
export function restroomBreak(draw, key, start) {
    return Object.freeze({
        start_s: start,
        dwell_s: RESTROOM_DWELL_S.min + (draw(key, `restroom-dwell:${start}`) % (RESTROOM_DWELL_S.max - RESTROOM_DWELL_S.min + 1)),
        return_line: draw(key, `restroom-return-line:${start}`) % RESTROOM_RETURN_LINES.length,
    });
}

/**
 * THE TWO CHAINS OF BREAKS one scheduler derives: each its field prefix, its gap range and its
 * one break's draw. The snack chain is § 12's *Snack anchor* and *Snack gap*; the restroom chain § 12's *Restroom anchor*
 * and *Restroom gap*. A walker's two chains are independent draws over one key.
 */
export const SNACK_CHAIN = Object.freeze({ prefix: 'snack', gap: SNACK_GAP_S, at: snackBreak });

export const RESTROOM_CHAIN = Object.freeze({ prefix: 'restroom', gap: RESTROOM_GAP_S, at: restroomBreak });

/**
 * THE BREAKS of walker `key` whose start second lies in `[fromS, toS]`, oldest first (§ 6.6 item 4). A break
 * of day `d` begins at or after `d × 86,400` and before the next day's anchor, inside its first hour, so the days read are
 * the one before `fromS`'s and every day to `toS`'s — the chain is derived from an anchor at most a day and an hour back,
 * never replayed from a first break. `chain` as `snackAnchor()`'s: the restroom chain's breaks are
 * `restroomBreak()`'s.
 */
export function snackBreaks(draw, key, fromS, toS, chain = SNACK_CHAIN) {
    const out = [];

    for (let day = Math.floor(fromS / SNACK_DAY_S) - 1; day <= Math.floor(toS / SNACK_DAY_S); day++) {
        for (const s of snackDay(draw, key, day, chain)) {
            if (s >= fromS && s <= toS) {
                out.push(chain.at(draw, key, s));
            }
        }
    }

    return out;
}

/**
 * The vertices of a walk `leg` passed `ms` into its effect, whose frames last `I` ms, and the ones still ahead: a vertex
 * the walker stands on exactly is passed, and the leg's first is passed from the start.
 */
function splitLeg(leg, I, ms) {
    const travelled = leg.length * Math.min(1, Math.max(0, (ms - leg.start * I) / (leg.frames * I)));
    let at = 0;
    const passed = [leg.points[0]];
    const ahead = [];

    for (let i = 1; i < leg.points.length; i++) {
        at += Math.hypot(leg.points[i].x - leg.points[i - 1].x, leg.points[i].y - leg.points[i - 1].y);
        (at <= travelled ? passed : ahead).push(leg.points[i]);
    }

    return { passed, ahead };
}

/**
 * The walk along `path` from frame 0, each point that repeats the one before it dropped — a walker standing on a vertex
 * meets that vertex again in its path. A path of one point is a walk from that point to itself: a leg has two ends.
 */
function walkPath(path) {
    const points = Object.freeze(path.filter((q, i) => i === 0 || !samePoint(q, path[i - 1])).map((q) => Object.freeze({ x: q.x, y: q.y })));

    return walkLeg(0, points.length === 1 ? Object.freeze([points[0], points[0]]) : points);
}

/**
 * THE WALK HOME FROM A SNACK TRIP on a recall (§ 6.6 item 5): a visitor recalled while its trip is in flight walks home
 * ALONG ITS ROUTE, from where it is at `elapsedMs` into the trip — back the way it came on its walk out, its route home
 * from its spot while it stands there, or the rest of its route home on its walk back — starting at frame 0 of a new
 * effect the holder starts at that instant, so no frame it has drawn moves; the paint-only refresh at the walk's end seats
 * the character in its new pose. A recall is a seat's change to a held state that is neither `idle` nor `working`
 * (`blocked`, `stalled`, `unknown`, `catching_up`) or an intern's to a value that is neither — never a change to
 * `working`, which keeps the trip — so the walk home carries no laptop.
 */
export function snackHome(effect, elapsedMs) {
    const I = effect.frame_interval_ms;
    const [out, , back] = effect.legs;
    const here = pointAt(effect, elapsedMs);
    const p = Object.freeze({ x: here.x, y: here.y });
    const walk = walkPath(elapsedMs < out.start * I + out.frames * I
        ? [p, ...splitLeg(out, I, elapsedMs).passed.reverse()]
        : elapsedMs < back.start * I
            ? back.points
            : [p, ...splitLeg(back, I, elapsedMs).ahead]);

    return Object.freeze({ ...effect, leg_kind: 'snack-home', legs: Object.freeze([walk]), frames: walk.frames });
}

/**
 * HOW OPEN A RESTROOM DOOR's LEAF IS at frame `f` of a leaf timeline (§ 6.7 item 4): 0 closed, 1 open, each
 * move `{ start, frames, from, to }` stepping from `from` to `to` over its whole frames — the leaves' `steps()` — and the
 * leaf closed before the first. A pure function of the timeline, read by the holder and the painter alike.
 */
export function leafLevel(leaf, f) {
    let level = 0;

    for (const m of leaf) {
        if (f >= m.start + m.frames) {
            level = m.to;
        } else if (f >= m.start) {
            level = m.from + (m.to - m.from) * (Math.floor(f - m.start) / m.frames);
        }
    }

    return level;
}

/**
 * A RESTROOM WALKER COMING OUT EARLY (§ 6.7 item 5): what a recall, or an A2 or A10 that takes the walker over,
 * does at `elapsedMs` into its visit when the walker is AT THE DOOR — `null` while it is still on its way there (its walk
 * out, its wait at a spot, its walk to the threshold) or already on its walk home, where it walks on from where it is. At
 * the threshold while the leaf opens for it, it walks at once (`lead` 0) and the leaf finishes opening and closes behind
 * it; inside, the field turns vacant now and the leaf opens from where it is — reversing a closing leaf from the frame it
 * has reached (A24's precedent) — and the walker leaves the threshold when it is open (`lead` the frames that takes), the
 * leaf closing behind it a step after. Frames from the instant asked about: `{ lead, at, leaf, free }`, `free` the frame
 * the door is closed again and free for the next occupant.
 */
export function restroomExit(effect, elapsedMs) {
    const D = ELEVATOR_DOOR;
    const f = elapsedMs / effect.frame_interval_ms;
    const atDoor = effect.legs.find((l) => l.kind === 'stand' && l.why === 'door');
    const inside = effect.legs.find((l) => l.kind === 'inside');

    if (atDoor === undefined || inside === undefined || f < atDoor.start || f >= inside.start + inside.frames) {
        return null;
    }

    const level = leafLevel(effect.leaf, f);
    const opening = Math.ceil((1 - level) * D.open - 1e-9);
    const moves = (from) => (opening > 0 ? [Object.freeze({ start: 0, frames: opening, from: level, to: 1 })] : []).concat(
        [Object.freeze({ start: from, frames: D.close, from: 1, to: 0 })]);

    if (f < inside.start) {
        const close = Math.max(opening, D.step);

        return Object.freeze({ lead: 0, at: inside.at, leaf: Object.freeze(moves(close)), free: close + D.close });
    }

    return Object.freeze({ lead: opening, at: inside.at, leaf: Object.freeze(moves(opening + D.step)), free: opening + D.step + D.close });
}

/**
 * THE WALK HOME FROM A RESTROOM VISIT on a recall (§ 6.7 item 5): from where the walker is at `elapsedMs` — on its way out
 * or waiting at a spot, back the way it came; at the door, out first (`restroomExit()`), then its route home from the
 * threshold; on its walk home, the rest of that route — as frame 0 of a new effect the holder starts at that instant, so
 * no frame drawn moves. `leaf` is the exit's leaf timeline from that instant, or `null` where the walker was not at the
 * door (its door's own timeline stands).
 */
export function restroomHome(effect, elapsedMs) {
    const I = effect.frame_interval_ms;
    const legs = effect.legs;
    const home = legs[legs.length - 1];
    const exit = restroomExit(effect, elapsedMs);
    const here = pointAt(effect, elapsedMs);
    const p = Object.freeze({ x: here.x, y: here.y });
    let out;

    if (exit !== null) {
        const walk = walkLeg(exit.lead, home.points);

        out = exit.lead > 0 ? [Object.freeze({ kind: 'inside', start: 0, frames: exit.lead, at: exit.at }), walk] : [walk];
    } else if (elapsedMs >= home.start * I) {
        out = [walkPath([p, ...splitLeg(home, I, elapsedMs).ahead])];
    } else {
        // Back the way it came: every walk leg begun by now, the part walked, reversed from where it stands.
        const walked = legs.filter((l) => l.kind === 'walk' && l.start * I <= elapsedMs).flatMap((l) => splitLeg(l, I, elapsedMs).passed);

        out = [walkPath([p, ...walked.reverse()])];
    }

    const last = out[out.length - 1];

    return Object.freeze({ ...effect, leg_kind: 'restroom-home', legs: Object.freeze(out), frames: last.start + last.frames, leaf: exit?.leaf ?? null, occupied: null });
}

/**
 * WHERE A WALK THAT TAKES A TRIP OVER BEGINS (§ 6.6 item 5, § 6.7 item 5): the point the trip's
 * walker is at in this render's instant, and `lead`, the frames it first stands `inside` the restroom door while the leaf
 * opens — 0 but for a restroom visit at the door (`restroomExit()`). `trip` is the holder's `{ effect, elapsed_ms }`.
 */
export function tripStart(trip) {
    const exit = trip.effect.animation_id === 'A26' ? restroomExit(trip.effect, trip.elapsed_ms) : null;
    const p = exit?.at ?? pointAt(trip.effect, trip.elapsed_ms);

    return Object.freeze({ x: p.x, y: p.y, lead: exit?.lead ?? 0 });
}

/**
 * § 12's *RESTROOM LANE* (§ 6.7 item 3 rule 2; the elevator lane's etiquette at the restroom door — whoever comes out goes
 * first): `doorLane()` in front of a restroom door's leaf — its span the leaf's, the recess it
 * fills (`RESTROOM_RECESS`), centred on the leaf at the tile's foot, one body's height deep. The door's threshold lies
 * inside it: its centre is within the door's width and at most one lattice cell below the foot, and the lane is wider than
 * the door.
 *
 * A door set into a SIDE wall: its span the doorway's, centred on the doorway's centre line along the wall,
 * from the wall face into the room to one body's height PAST THE THRESHOLD's line (*Elevator lane*'s *from the threshold's
 * floor line*, which at a back door is the doorway's own line and at a side door lies the wall's halo into the room). A
 * side door with no threshold serves nobody and has no lane.
 *
 * @param {{x: number, y: number, w: number, h: number, facing: string, face: ?number, doorway: ?object}} door the door's
 *        tile rect, scene px, and its geometry (`restroomDoorGeometry()`)
 * @param {?{x: number, y: number}} threshold the door's threshold
 * @param {{w: number, h: number}} character the seat character's rect
 */
export function restroomLane(door, threshold, character) {
    if (door.facing === 'back') {
        return doorLane({ x: door.x + RESTROOM_RECESS.x + RESTROOM_RECESS.w / 2, y: door.y + door.h }, RESTROOM_RECESS.w, character);
    }

    if (threshold === null) {
        return null;
    }

    return doorLane({ x: door.face, y: door.doorway.y + door.doorway.h / 2 }, door.doorway.h, character, door.facing, Math.abs(door.face - threshold.x));
}

/** The order a floor's tables and doors are held in: by their room's `install_id`, then their tile's index. */
const byRoomThenTile = (a, b) => ((a.room ?? '') < (b.room ?? '') ? -1 : (a.room ?? '') > (b.room ?? '') ? 1 : a.index - b.index);

/** Walker `w`'s routes on the lattice of its own `body`: from one point to another, or `null` where none connects them. */
function tripRoutes(walking, w, body) {
    return (from, to) => {
        const r = walking.route(w.seat_key, w.anchor, from, to, body);

        return r === null ? null : { points: r.points, tier: r.tier };
    };
}

/**
 * The target `t` of `targets` with the shortest route `r = routeTo(t)`, as `{ t, r }` — the first of equals, so a tie
 * falls by the targets' own order — or `null` where `routeTo` answers `null` for every one.
 */
function nearestBy(targets, routeTo) {
    let best = null;

    for (const t of targets) {
        const r = routeTo(t);

        if (r !== null && (best === null || polylineLength(r.points) < polylineLength(best.r.points))) {
            best = { t, r };
        }
    }

    return best;
}

/**
 * THE EFFECT RECORD EVERY TRIP SHARES — a snack trip's and a restroom visit's: walker `w`'s identity, its break's second and
 * dwell, its spot, its drawn frame and its legs. `own` is the members of its kind alone, laid between the break's and the
 * spot's; each kind adds after these what it times off its legs, its `frames` last.
 */
function tripBase(w, brk, { animation_id, leg_kind, own, spot, clearance, lattice_key, size, box, character, legs }) {
    const intern = w.kind === 'intern';

    return {
        animation_id,
        ...form(animation_id, false),
        cause: null,
        install_id: w.install_id,
        seat_id: w.seat_id,
        species: w.species,
        ...(intern ? { intern_key: w.key, call_id: w.call_id, intern_seat_key: w.intern_seat_key, slot: w.slot } : {}),
        walker_key: w.key,
        leg_kind,
        start_s: brk.start_s,
        dwell_s: brk.dwell_s,
        ...own,
        spot,
        anchor: w.anchor,
        route: 'routed',
        clearance,
        lattice_key,
        size,
        frame: intern ? Object.freeze({ w: STOOL_FRAME, h: STOOL_H }) : Object.freeze((({ w: fw, h: fh }) => ({ w: fw, h: fh }))(characterOverdraw(box, character).overdraw)),
        frame_interval_ms: 1000 / LOOP_FPS,
        door: null,
        side: null,
        legs,
    };
}

/**
 * THE SNACK CORNER OF ONE SCENE (FLOOR.md § 6.6 items 3 and 4): `tables`, the map's snack tables; `walkers`, every
 * character this scene draws at a desk or a stool that a trip could take — each with its anchor, its body, whether its
 * hold permits a trip now (`eligible`: A25's held rendering draws motion), whether its hold has ended while it is still
 * drawn at its desk (`recalled`: the held field left `SNACK_HELD` — a recall walks it home, § 6.6 item 5), and whether
 * it is BUSY (`busy`: its held state is `working` — the seat's `render_state`, the intern's `activity_state` — whose
 * walker carries a food thought); `schedule(key, fromS, toS)`, `snackBreaks()` over the scene's seeded draw;
 * `thoughts(effect)`, a trip's two bubbles over its walker (`tripThoughts()`) — its food line from `snack-lines.js` and
 * its return line from `return-lines.js`; `chats(effects)`, `snackChats()` over the trips in flight of the walkers held
 * `idle` now, a room's tables being one corner; and `plan(walker, break, taken, from)`, the trip itself.
 *
 * `plan()` answers `null` where the floor holds no table of the walker's height (a plain floor, nothing to narrate),
 * `{ no_route }` where no such table can be reached (narrated once by the screen for a desk inside a room's grid),
 * `{ full }` past the last spot, and otherwise the trip's effect: the table nearest by route length from the walker's
 * anchor — from `from`, where it is given — to its spot 0 (ties by room, then tile), the lowest spot of it that no trip
 * in `taken` stands on, walks to or stands within the spacing of, and three legs from the trip's own start — `walk` from
 * that same point to the spot, `stand` for the dwell, `walk` home to the anchor — on `route()`, at § 12's *Walk speed*.
 * Spot 0 is § 12's *Snack spot*; the rest are `spotsNear()`'s from it at *Snack spacing* on the visitor's own lattice.
 * Nothing here starts a trip, and nothing here decides whether a trip draws its thought: the screen reads `busy` off the
 * walker each render (§ 6.6 item 4).
 */
export function snackCorner(tables, desks, models, anchors, walking, input, box) {
    const draw = typeof input.draw === 'function' ? input.draw : null;
    const reduce = input.reduce === true;
    const character = input.character;
    const bodyOf = (visitor) => (visitor === 'seat' ? walkerSize(character) : INTERN_SIZE);
    const ordered = [...tables].sort(byRoomThenTile);
    // Each table's spots on its visitor's lattice, built on the first ask.
    const spotsOf = new Map();
    const spots = (t) => {
        if (!spotsOf.has(t.id)) {
            const body = bodyOf(SNACK_TABLES[t.kind].visitor);
            // The visitor's own body's lattice — the one its routes are found on.
            const grid = walking.grid(body);
            const o = snackSpotOffset(body);
            const open = (p) => {
                const c = grid === null ? null : cellAt(grid, p);

                if (c === null) {
                    return null;
                }

                const snapped = cellCentre(grid, c);

                return CLEARANCE_TIERS.some((tier) => blockedFor(grid, { key: null, anchor: snapped }, tier)[c[1] * grid.cols + c[0]] === 0) ? snapped : null;
            };
            const spot0 = open({ x: t.x + o.dx, y: t.y + t.h + o.dy }) ?? open({ x: t.x + t.w + o.mirror, y: t.y + t.h + o.dy });

            spotsOf.set(t.id, spot0 === null ? () => null : spotsNear(grid, spot0, snackSpacing(body)));
        }

        return spotsOf.get(t.id);
    };
    const walkers = [];

    for (const desk of desks) {
        const model = models[desk.key];
        const anchor = anchors.get(desk.key) ?? null;

        if (model === undefined || anchor === null) {
            continue;
        }

        walkers.push(Object.freeze({
            key: desk.key,
            seat_key: desk.key,
            kind: 'seat',
            install_id: desk.install_id,
            seat_id: desk.seat_id,
            anchor,
            in_room: desk.slot_rect !== null,
            species: model.species ?? null,
            eligible: model.snack_held?.motion === true,
            // The held field left A25's values and the desk still draws its character: a trip in flight walks it home.
            recalled: model.character === true && (model.snack_held ?? null) === null,
            busy: model.render_state?.value === 'working',
            // The restroom break's hold (A26), read off its own half as `eligible` is off A25's.
            restroom_eligible: model.restroom_held?.motion === true,
        }));

        for (const stool of model.side_table?.stools ?? []) {
            walkers.push(Object.freeze({
                key: `${desk.key}~${stool.call_id}`,
                seat_key: desk.key,
                kind: 'intern',
                install_id: desk.install_id,
                seat_id: desk.seat_id,
                call_id: stool.call_id,
                slot: stool.slot,
                intern_seat_key: internKey(desk.seat_id, stool.call_id),
                species: stool.species ?? null,
                activity_state: stool.activity,
                anchor: slotFoot(desk, stool.slot, box, character),
                in_room: desk.slot_rect !== null,
                eligible: SNACK_HELD.includes(stool.activity) && model.snack_interns_held?.motion === true,
                recalled: !SNACK_HELD.includes(stool.activity),
                busy: stool.activity === 'working',
                restroom_eligible: SNACK_HELD.includes(stool.activity) && model.restroom_interns_held?.motion === true,
            }));
        }
    }

    // `from` (§ 6.7 item 7): a break handed over from the walker's restroom visit walks from the threshold,
    // not from the anchor; its walk home is to the anchor all the same.
    const plan = (w, schedule, taken, from = null) => {
        const visitor = w.kind;
        const start = from ?? w.anchor;
        const mine = ordered.filter((t) => SNACK_TABLES[t.kind].visitor === visitor);

        if (mine.length === 0 || reduce || draw === null || w.anchor === null) {
            return null;
        }

        const body = bodyOf(visitor);
        const spacing = snackSpacing(body);
        const routed = tripRoutes(walking, w, body);
        const best = nearestBy(mine, (t) => {
            const s0 = spots(t)(0);

            return s0 === null ? null : routed(start, s0.at);
        });

        if (best === null) {
            return Object.freeze({ no_route: true });
        }

        for (let k = 0; ; k++) {
            const s = spots(best.t)(k);

            if (s === null) {
                return Object.freeze({ full: true });
            }

            if (spotTaken(taken, best.t.id, k, s.at, spacing)) {
                continue;
            }

            const there = k === 0 ? best.r : routed(start, s.at);
            const home = there === null ? null : routed(s.at, w.anchor);

            if (home === null) {
                continue;
            }

            const out = walkLeg(0, there.points);
            const stand = Object.freeze({ kind: 'stand', start: out.frames, frames: schedule.dwell_s * LOOP_FPS, at: s.at, why: 'snack' });
            const back = walkLeg(stand.start + stand.frames, home.points);
            const legs = Object.freeze([out, stand, back]);

            return Object.freeze({
                ...tripBase(w, schedule, {
                    animation_id: 'A25',
                    leg_kind: 'snack',
                    own: {
                        // The break's food line and return line, indexes into `snack-lines.js`'s list and `return-lines.js`'s
                        // snack list — drawn only while the walker is busy, which the screen reads off the walker each render
                        // (`thought` on the effect it hands the painter).
                        line: schedule.line,
                        return_line: schedule.return_line,
                        // What the walker takes at the table and acts out on its stand there (`snack-act.js`).
                        item: schedule.item,
                        table: best.t.id,
                    },
                    spot: Object.freeze({ table: best.t.id, index: k, at: s.at, spacing }),
                    clearance: worstTier(there.tier, home.tier),
                    lattice_key: walking.key,
                    size: body,
                    box,
                    character,
                    legs,
                }),
                frames: back.start + back.frames,
            });
        }
    };

    // A walker that may trip and is not busy is held `idle` — the other value of `SNACK_HELD`.
    const idle = new Set(walkers.filter((w) => w.eligible && !w.busy).map((w) => w.key));
    const roomOf = new Map(ordered.map((t) => [t.id, t.room]));

    return Object.freeze({
        tables: Object.freeze(ordered),
        walkers: Object.freeze(walkers),
        schedule: (key, fromS, toS) => (draw === null ? [] : snackBreaks(draw, key, fromS, toS)),
        thoughts: (effect) => tripThoughts(SNACK_LINES[effect.line], SNACK_RETURN_LINES[effect.return_line], input.measure, effect),
        chats: (effects) => snackChats(effects.filter((fx) => fx.animation_id === 'A25' && idle.has(fx.walker_key))
            .map((fx) => ({ key: fx.walker_key, corner: roomOf.get(fx.table), effect: fx }))),
        plan,
        spot: (tableId, k) => {
            const t = ordered.find((x) => x.id === tableId);

            return t === undefined ? null : spots(t)(k);
        },
    });
}

/**
 * WHETHER SPOT `k` OF CORNER `id`, standing at `at` for a visitor whose spacing is `spacing`, is TAKEN by a trip in flight
 * (one `taken` set across the snack corner and the restroom door, § 6.7 item 3 rule 2): another
 * visitor stands on it, walks to it, or stands within the larger of the two spacings of it.
 */
function spotTaken(taken, id, k, at, spacing) {
    return taken.some((o) => (o.table === id && o.index === k) || Math.hypot(o.at.x - at.x, o.at.y - at.y) < Math.max(o.spacing, spacing));
}

/** A plan's answer past the last waiting spot the floor holds: no visit for that break. */
const NO_SPOT = Object.freeze({ full: true });

/**
 * The door a visit takes and its routes: of `doors`, the nearest to the walker's `anchor` even where the visit sets off from
 * another point (`from`); `direct` to its threshold and `back` from it — or `null` where one of them does not connect.
 */
function visitRoutes(doors, anchor, from, routed) {
    const best = nearestBy(doors, (d) => routed(anchor, d.threshold));

    if (best === null) {
        return null;
    }

    const direct = from === null ? best.r : routed(from, best.t.threshold);
    const back = routed(best.t.threshold, anchor);

    return direct === null || back === null ? null : { d: best.t, direct, back };
}

/** A walker standing `frames` at `at` from frame `start`, for the reason `why`. */
const standLeg = (start, frames, at, why) => Object.freeze({ kind: 'stand', start, frames, at, why });

/**
 * A VISIT FROM THE THRESHOLD ON (§ 6.7 item 4): its last legs — the stand while the leaf opens, the stay `inside` for
 * `dwell` frames, the walk home along `homePoints` — once the leg `reached` has brought the walker to `at`, with the
 * door's own timeline over them: `leaf`, `occupied` and `claim`, and the visit's whole `frames`.
 */
function doorTimeline(reached, at, dwell, homePoints) {
    const D = ELEVATOR_DOOR;
    const atDoor = standLeg(reached.start + reached.frames, D.open, at, 'door');
    const inside = Object.freeze({ kind: 'inside', start: atDoor.start + D.open, frames: D.close + dwell + D.open, at });
    const home = walkLeg(inside.start + inside.frames, homePoints);

    return {
        legs: [atDoor, inside, home],
        // The door's leaf (§ 12's *Restroom door motion*, the elevator's leaves' frames): opening as the walker
        // arrives at the threshold, closing over it, opening when the dwell ends, closing a step after it walks away.
        leaf: Object.freeze([
            Object.freeze({ start: atDoor.start, frames: D.open, from: 0, to: 1 }),
            Object.freeze({ start: inside.start, frames: D.close, from: 1, to: 0 }),
            Object.freeze({ start: inside.start + D.close + dwell, frames: D.open, from: 0, to: 1 }),
            Object.freeze({ start: home.start + D.step, frames: D.close, from: 1, to: 0 }),
        ]),
        // The field reads occupied from the closing's end through the dwell (§ 6.7 item 4).
        occupied: Object.freeze({ start: inside.start + D.close, frames: dwell }),
        // The door is held from the threshold stand's first frame to the leaf's close behind the walker.
        claim: Object.freeze({ start: atDoor.start, end: home.start + D.step + D.close }),
        frames: home.start + home.frames,
    };
}

/**
 * THE RESTROOM DOOR OF ONE SCENE (FLOOR.md § 6.7 items 2–5): `doors`, the map's restroom doors, each with its
 * threshold (`null` where none is open) and the rects the painter draws its leaf, its field and its occupant at; `schedule
 * (key, fromS, toS)`, the walker's restroom chain (`snackBreaks()` under `RESTROOM_CHAIN`); `thoughts(effect)`, a visit's
 * two bubbles over its walker (`tripThoughts()`) — the restroom line and its return line; `spot(doorId, k)`;
 * and `plan(walker, break, { from, taken, turn, clear })`, the visit — `turn(doorId)` the frame, from the visit's start,
 * the door is free for it, and `clear(doorId)` the frame every walker who came out of it before is clear of
 * its lane (§ 12's *Restroom lane*, each door's `lane`).
 *
 * The walkers are the snack corner's (`snack.walkers`), each with its `restroom_eligible` hold. `plan()` answers `null`
 * where the floor holds no door (or reduced motion, or no seeded draw), `{ no_route }` where no door's threshold can be
 * reached, `{ full }` where the walker must wait and no waiting spot is free, and otherwise the visit's effect: the
 * door nearest by route length from the walker's anchor, wherever it sets off from (ties by room, then tile); and its
 * legs from the visit's own start — `walk` to the threshold where the door is free when it arrives (`turn()`, the frame
 * the door frees, at or before its arrival) and the lane is clear when its feet enter it (`clear()`, at or before that
 * frame), else `walk` to the lowest waiting spot no trip in `taken` holds, `stand` there (`wait`) until the later of
 * the two, and `walk` the spot's path to the threshold; then `stand` at the threshold while the leaf opens (`door`),
 * `inside` through the closing, the dwell and the opening, and `walk` home. With it, the door's leaf timeline (`leaf`),
 * the field's occupied frames (`occupied`) and the frames the door is held (`claim`), all in the visit's frames, and
 * the door's `lane`. Spots past the threshold are `spotsNear()`'s at § 12's *Queue spacing* on the SEAT's lattice,
 * clear of both snack spot 0s and of the threshold, and none in the door's lane: the lane is `spotsNear()`'s `avoid`,
 * as the elevator's.
 */
export function restroomDoor(doors, snack, walking, input, box) {
    const draw = typeof input.draw === 'function' ? input.draw : null;
    const reduce = input.reduce === true;
    const character = input.character;
    const seat = walkerSize(character);
    const grid = doors.length === 0 ? null : walking.grid(seat);
    const spacing = queueSpacing(character);
    const ordered = [...doors].sort(byRoomThenTile);
    // § 12's *Restroom threshold*: under the door's centre, *Walker clearance*'s depth plus 1 px below its foot, snapped to
    // its cell on the seat's lattice; where that cell is not open at `clear`, the nearest cell on its row that is, its
    // centre within the door's width, ties to the left; none, no threshold.
    const clearAt = (c) => {
        const centre = cellCentre(grid, c);

        return blockedFor(grid, { key: null, anchor: centre }, CLEARANCE_TIERS[0])[c[1] * grid.cols + c[0]] === 0;
    };
    // A SIDE door's: beside the doorway's centre line, *Walker clearance*'s depth plus 1 px into the room from
    // the wall face, snapped; where that cell is not open at `clear`, the next cell on its row into the room that is, no
    // deeper than one drawn body's height from the face — the search STOPPING at the first blocked cell past the wall's own
    // halo (centre farther than half the body plus the side margin from the face), which is another piece's or a desk's:
    // a visitor never stands on the far side of it. None, no threshold.
    const sideThresholdOf = (d) => {
        const g = d.geometry;
        const inward = g.facing === 'right' ? -1 : 1;
        const yc = g.doorway.y + g.doorway.h / 2;
        const start = cellAt(grid, { x: g.face + inward * (CLEARANCE.depth + 1), y: yc });

        if (start === null) {
            return null;
        }

        for (let col = start[0]; col >= 0 && col < grid.cols; col += inward) {
            const c = [col, start[1]];
            const from = Math.abs(cellCentre(grid, c).x - g.face);

            if (from > seat.h) {
                return null;
            }

            if (clearAt(c)) {
                return Object.freeze(cellCentre(grid, c));
            }

            if (from > seat.w / 2 + CLEARANCE.margin) {
                return null;
            }
        }

        return null;
    };
    const thresholdOf = (d) => {
        if (grid === null) {
            return null;
        }

        if (d.geometry.facing !== 'back') {
            return sideThresholdOf(d);
        }

        const under = cellAt(grid, { x: d.x + d.w / 2, y: d.y + d.h + CLEARANCE.depth + 1 });

        if (under === null) {
            return null;
        }

        const mid = d.x + d.w / 2;
        const row = [];

        for (let col = 0; col < grid.cols; col++) {
            const centre = cellCentre(grid, [col, under[1]]);

            if (centre.x >= d.x && centre.x < d.x + d.w) {
                row.push({ c: [col, under[1]], centre });
            }
        }

        row.sort((a, b) => Math.abs(a.centre.x - mid) - Math.abs(b.centre.x - mid) || a.centre.x - b.centre.x);

        const first = clearAt(under) ? { centre: cellCentre(grid, under) } : row.find((r) => clearAt(r.c)) ?? null;

        return first === null ? null : Object.freeze({ x: first.centre.x, y: first.centre.y });
    };
    const clear = snack.tables.map((t) => snack.spot(t.id, 0)?.at ?? null).filter((p) => p !== null);
    const at = (o, r) => Object.freeze({ x: o.x + r.x, y: o.y + r.y, w: r.w, h: r.h });
    // Each door's rects in scene px: a `back` door's on its tile; a side door's on its drawing box (§ 12's *Restroom
    // plates*), its leaf the painter's bar over the doorway. `recess` is the tile's face-on recess on every door: a back
    // door's leaf stands in it, and a side door's leaf in 3-D takes its heights (`floor-world.js`). A side door's `sign`
    // and `plate` stand its flag at its heights over the foot line, which the 3-D floor lifts; `field` is where this page's
    // painter draws the slider's field, on the plan's flag lowered onto the doorway (`planPlates()`) — a back door's `sign`.
    const placed = ordered.map(({ geometry, ...d }) => {
        const p = geometry.plates;
        const box = geometry.draw ?? d;
        const threshold = thresholdOf({ ...d, geometry });

        return Object.freeze({
            ...d,
            facing: geometry.facing,
            threshold,
            sign: at(box, p.sign),
            plate: at(box, p.plate),
            field: at(box, geometry.facing === 'back' ? p.sign : planPlates(p).sign),
            recess: at(d, RESTROOM_RECESS),
            ...(geometry.facing === 'back' ? {} : { face: geometry.face, doorway: geometry.doorway, bar: at(box, p.leaf) }),
            lane: restroomLane({ ...d, ...geometry }, threshold, character),
        });
    });
    const spotsOf = new Map();
    // Spot 0 is the threshold; spots 1, 2, … are `spotsNear()`'s from it — which skips the threshold, inside the lane, so
    // it is passed as a `clear` point to keep the waiting spots *Queue spacing* from the walker standing there.
    const spots = (d) => {
        if (!spotsOf.has(d.id)) {
            const near = d.threshold === null ? null : spotsNear(grid, d.threshold, spacing, [d.threshold, ...clear], (p) => inLane(d.lane, p));
            const door = d.threshold === null ? null : Object.freeze({ at: d.threshold, path: Object.freeze([d.threshold]) });

            spotsOf.set(d.id, near === null ? () => null : (k) => (k === 0 ? door : near(k - 1)));
        }

        return spotsOf.get(d.id);
    };

    // The lowest waiting spot of door `d` no trip in `taken` holds and `routeTo` reaches, with its index and the route to
    // it, or `null` past the last the floor holds.
    const waitingSpot = (d, routeTo, taken) => {
        for (let k = 1; ; k++) {
            const s = spots(d)(k);

            if (s === null) {
                return null;
            }

            if (spotTaken(taken, d.id, k, s.at, spacing)) {
                continue;
            }

            const there = routeTo(s.at);

            if (there !== null) {
                return { k, s, there };
            }
        }
    };
    // A visitor's legs to door `d`'s threshold, the spot it holds and the loosest tier of its way: straight there on
    // `direct` where the door is free as it arrives (`free`) and the lane clear as its feet enter it (`cleared`), else by
    // a waiting spot until the later of the two — or `null` where it must wait and no spot is free.
    const wayToDoor = (d, direct, routeTo, taken, free, cleared) => {
        const walkOut = walkLeg(0, direct.points);
        const entry = laneFrame(Object.freeze({ legs: Object.freeze([walkOut]), frames: walkOut.frames, frame_interval_ms: 1000 / LOOP_FPS }), d.lane, 0, true);

        if (free <= walkOut.frames && cleared <= entry) {
            return { lead: [walkOut], spot: Object.freeze({ table: d.id, index: 0, at: d.threshold, spacing }), tier: direct.tier };
        }

        const found = waitingSpot(d, routeTo, taken);

        if (found === null) {
            return null;
        }

        const out = walkLeg(0, found.there.points);
        const leave = Math.max(out.frames, free, cleared);

        return {
            lead: [out, standLeg(out.frames, leave - out.frames, found.s.at, 'wait'), walkLeg(leave, found.s.path)],
            spot: Object.freeze({ table: d.id, index: found.k, at: found.s.at, spacing }),
            tier: worstTier(direct.tier, found.there.tier),
        };
    };

    const plan = (w, brk, { from = null, taken = [], turn = () => 0, clear: laneFree = () => 0 } = {}) => {
        const usable = placed.filter((d) => d.threshold !== null);

        if (placed.length === 0 || reduce || draw === null || w.anchor === null) {
            return null;
        }

        const body = w.kind === 'seat' ? seat : INTERN_SIZE;
        const start = from ?? w.anchor;
        const routed = tripRoutes(walking, w, body);
        const routes = visitRoutes(usable, w.anchor, from, routed);

        if (routes === null) {
            return Object.freeze({ no_route: true });
        }

        const { d, direct, back } = routes;

        // The frame, from the visit's start, the door is free for this visitor (the holder's: every visit admitted to it
        // before this one has freed it), and the frame every walker who came out of it before is clear of its lane.
        const way = wayToDoor(d, direct, (to) => routed(start, to), taken, turn(d.id), laneFree(d.id));

        if (way === null) {
            return NO_SPOT;
        }

        const { legs, ...timeline } = doorTimeline(way.lead[way.lead.length - 1], d.threshold, brk.dwell_s * LOOP_FPS, back.points);

        return Object.freeze({
            ...tripBase(w, brk, {
                animation_id: 'A26',
                leg_kind: 'restroom',
                own: {
                    // The walk back's line, an index into `return-lines.js`'s restroom list.
                    return_line: brk.return_line,
                    restroom: d.id,
                    threshold: d.threshold,
                    // The door's lane, which the holder reads this walker's way out of (`laneFrame()`).
                    lane: d.lane,
                },
                spot: way.spot,
                clearance: worstTier(way.tier, back.tier),
                lattice_key: walking.key,
                size: body,
                box,
                character,
                legs: Object.freeze([...way.lead, ...legs]),
            }),
            ...timeline,
        });
    };

    return Object.freeze({
        doors: Object.freeze(placed),
        schedule: (key, fromS, toS) => (draw === null ? [] : snackBreaks(draw, key, fromS, toS, RESTROOM_CHAIN)),
        thoughts: (effect) => tripThoughts(RESTROOM_LINE, RESTROOM_RETURN_LINES[effect.return_line], input.measure, effect),
        plan,
        spot: (doorId, k) => {
            const d = placed.find((x) => x.id === doorId);

            return d === undefined ? null : spots(d)(k);
        },
    });
}

/**
 * A TRIP's TWO BUBBLES (FLOOR.md § 6.6 item 4, § 6.7 item 4): `thought`, the one its walker carries out and
 * at its spot or door (`out`), and `return_thought`, the one it carries on its walk home (`back`), each laid out by
 * `snackThought()`. The painters choose between them by the walker's time (`thoughtAt()`).
 */
function tripThoughts(out, back, measure, effect) {
    return Object.freeze({ thought: snackThought(out, measure, effect), return_thought: snackThought(back, measure, effect) });
}

/**
 * THE BUBBLE A WALKER CARRIES `ms` INTO ITS EFFECT (FLOOR.md § 6.6 item 4, § 6.7 item 4): its `return_thought`
 * from the first frame of its walk home — a trip's last leg — and its `thought` before it; `null` for an effect that
 * carries neither. The one reading both painters make: the 2-D painter at each glide's walk's first frame, the 3-D floor
 * at the walker's time each frame.
 */
export function thoughtAt(effect, ms) {
    const home = effect.legs[effect.legs.length - 1];

    return (ms >= home.start * effect.frame_interval_ms ? effect.return_thought : effect.thought) ?? null;
}

/**
 * A BUSY WALKER's FOOD THOUGHT (FLOOR.md § 6.6 item 4): `text`'s bubble, laid out RELATIVE TO THE WALKER's
 * FEET so the painter draws it inside each of the walker's glides and it travels with the walker — the cloud
 * (`cloudOutline()`) round the text wrapped through the scene's one wrap on at most two lines of the bubble's widest,
 * centred over the walker, its bottom `BUBBLE_GAP` above the walker's frame and at least the trail's reach above the
 * character's rect, and the thought trail (`trailCircles()`) from the rect's top up to it. The task bubble's primitives,
 * so the form is one; what keeps it apart from the task bubble is that it carries no source line, rides a walker and
 * never a desk, and is classed `snack-thought` (the painter's italic).
 */
export function snackThought(text, measure, effect) {
    const title = wrap(text, BUBBLE_MAX_W - 2 * BUBBLE_PAD, measure, 'fact', 2);
    const w = title.w + 2 * BUBBLE_PAD;
    const h = title.h + 2 * BUBBLE_PAD;
    const top = -effect.size.h;
    const bottom = Math.min(-effect.frame.h - BUBBLE_GAP, top - TRAIL_REACH);
    const rect = Object.freeze({ x: -w / 2, y: bottom - h, w, h });

    return Object.freeze({
        ...rect,
        text: title.text,
        truncated: title.truncated,
        lines: Object.freeze(title.lines.map((l, i) => Object.freeze({ text: l.text, w: l.w, x: rect.x + BUBBLE_PAD, y: rect.y + BUBBLE_PAD + i * LINE }))),
        cloud: cloudOutline(rect),
        trail: trailCircles(0, top, bottom),
    });
}
