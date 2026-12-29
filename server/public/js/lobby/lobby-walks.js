/**
 * WHO IS CROSSING THE LOBBY — `docs/design/FLOOR.md` § 6.2's A28: each walker from the delta that started it to the end of
 * its walk, and where it stands at any instant. `lobby/lobby-screen.js` starts one per arrival or departure the client
 * applied, `lobby/walker-paint.js` draws what `at()` answers.
 *
 * ⛔ NO WALKER IS INVENTED: the one way in is `start()`, called for a fired A28 row. How fast a walker goes and the way it
 * takes are the same for every seat, so neither says anything about one (§ 6.1 rule 2).
 *
 * No clock of its own: every instant is the caller's, on the browser's clock.
 */

import { ELEVATOR_DOOR } from '../floor/cab-paint.js';
import { WALKER_LEGS, onFloor } from './building-scene.js';

/** § 12's *Lobby walkers*: how many cross at once, how far one goes in a loop frame, and the frames between two at the doorway. */
export const LOBBY_WALKERS = Object.freeze({ most: 3, px_per_frame: 42, door_gap: 18 });

/** The frames a walker takes over its legs, and the frame of its timeline it is at the doorway on. */
function timeline(way) {
    const legs = WALKER_LEGS[way];
    const lengths = legs.slice(1).map((p, i) => Math.hypot(p.x - legs[i].x, p.depth - legs[i].depth));
    const length = lengths.reduce((a, b) => a + b, 0);
    const walk = Math.ceil(length / LOBBY_WALKERS.px_per_frame);
    const { open, step, close } = ELEVATOR_DOOR;

    return way === 'arrive'
        ? { legs, lengths, length, walk, from: 0, door: walk, opens: walk - open, closes: walk + step, frames: walk + step + close }
        : { legs, lengths, length, walk, from: open + step, door: open, opens: 0, closes: open + step, frames: open + step + walk };
}

const TIMELINES = Object.freeze({ arrive: timeline('arrive'), depart: timeline('depart') });

const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, depth: a.depth + (b.depth - a.depth) * t });

/** The point `share` of the way along a walk's legs. */
function along({ legs, lengths, length }, share) {
    let left = share * length;
    let i = 0;

    while (i < lengths.length - 1 && left > lengths[i]) {
        left -= lengths[i];
        i += 1;
    }

    return between(legs[i], legs[i + 1], left / lengths[i]);
}

/** Where a walker is at `frame` of its timeline: the point of the room, whether it walks, and whether the doorway frames it. */
function placeAt(way, frame) {
    const line = TIMELINES[way];
    const walked = Math.min(1, Math.max(0, (frame - line.from) / line.walk));
    const stepped = Math.min(1, Math.max(0, (frame - line.door) / ELEVATOR_DOOR.step));
    const inside = way === 'arrive' ? stepped : 1 - stepped;

    return {
        point: inside > 0 ? between(along(line, walked), WALKER_LEGS.cab, inside) : along(line, walked),
        walking: (walked > 0 && walked < 1) || (stepped > 0 && stepped < 1),
        in_cab: inside > 0,
    };
}

/** How far open a walk's leaves stand at `frame`, 0 shut to 1 open, a step a frame as the floor's walk leaves are. */
function leavesAt(way, frame) {
    const { opens, closes } = TIMELINES[way];
    const steps = (from, frames) => Math.min(1, Math.max(0, Math.floor(frame - from) / frames));

    return Math.min(steps(opens, ELEVATOR_DOOR.open), 1 - steps(closes, ELEVATOR_DOOR.close));
}

export class LobbyWalks {
    #frameMs;

    /** The walks not over yet, one yet to set off among them: `{ id, seat_id, floor, species, way, starts_at }`. */
    #walks = [];

    #started = 0;

    /** @param {number} frameMs the length of a loop frame */
    constructor(frameMs) {
        this.#frameMs = frameMs;
    }

    #doorAt({ way, starts_at: at }) {
        return at + TIMELINES[way].door * this.#frameMs;
    }

    #current(now) {
        return this.#walks.filter(({ way, starts_at: at }) => now < at + TIMELINES[way].frames * this.#frameMs);
    }

    /**
     * Starts a walker — or answers `false`, starting none, while `LOBBY_WALKERS.most` are crossing. It sets off at once, or
     * later by what keeps it `door_gap` frames from every other walker at the doorway. A seat already crossing gets a second
     * walker, one for each delta.
     *
     * @param {{seat_id: string, floor: string|null, species: *, way: 'arrive'|'depart'}} walker
     * @param {number} now
     * @returns {boolean}
     */
    start(walker, now) {
        this.#walks = this.#current(now);

        if (this.#walks.length >= LOBBY_WALKERS.most) {
            return false;
        }

        const gap = LOBBY_WALKERS.door_gap * this.#frameMs;
        const walk = { ...walker, id: this.#started += 1, starts_at: now };

        for (const at of this.#walks.map((other) => this.#doorAt(other)).sort((a, b) => a - b)) {
            const door = this.#doorAt(walk);

            if (Math.abs(door - at) < gap) {
                walk.starts_at += at + gap - door;
            }
        }

        this.#walks.push(walk);

        return true;
    }

    /**
     * Every walker that has set off, as it stands at `now` and in the order they are drawn (the farthest first), how far open
     * the walks hold the elevator's leaves, and whether anyone is crossing or about to (`crossing`). `x`, `y` are its feet
     * in scene px, `scale` its size there against the room's near edge, and `step` the loop frame its walk is in, 0 while
     * it stands.
     *
     * @returns {{walkers: Array<{id: number, seat_id: string, floor: string|null, species: *, way: string, x: number, y: number, scale: number, step: number, in_cab: boolean}>, leaves: number, crossing: boolean}}
     */
    at(now) {
        const current = this.#current(now);
        const walks = current.filter((walk) => walk.starts_at <= now).map((walk) => ({ walk, frame: (now - walk.starts_at) / this.#frameMs }));

        return {
            walkers: walks.map(({ walk: { id, seat_id, floor, species, way }, frame }) => {
                const { point, walking, in_cab } = placeAt(way, frame);

                return { id, seat_id, floor, species, way, ...onFloor(point), step: walking ? Math.floor(frame) : 0, in_cab };
            }).sort((a, b) => a.scale - b.scale),
            leaves: Math.max(0, ...walks.map(({ walk, frame }) => leavesAt(walk.way, frame))),
            crossing: current.length > 0,
        };
    }
}
