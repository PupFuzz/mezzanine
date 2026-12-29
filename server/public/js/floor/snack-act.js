/**
 * WHAT A WALKER DOES AT THE SNACK TABLE (`docs/design/FLOOR.md` § 6.6 item 4's *The act at the table*): on its trip's
 * `stand` leg at the table it reaches for its break's item — a cup of coffee or a donut — holds it, and in turn lifts it
 * and sips or takes a bite, then sets the cup down or finishes the donut before it walks back. One timeline, read by both
 * floors: the 2-D painter draws the item over the standing walker from `snackAct()`'s phases, and the 3-D floor's clock
 * (`floor3d/clip-clock.js`'s `walkAt()`) steps the body's pose and shows the prop from `snackActAt()`. Beside it, the CHAT of
 * two idle walkers at one corner's tables: `snackChats()` pairs them and `chatAt()` says what one does in it at an
 * instant. Pure, no DOM.
 */

import { pointAt } from './route.js';

/** What a walker takes from the table; a break's is drawn by `snackBreak()` (`floor/trips.js`). */
export const SNACK_ITEMS = Object.freeze(['coffee', 'donut']);

/** Each phase's length in loop frames — FLOOR.md § 12's *Snack act*, held equal to it by its test. */
export const SNACK_ACT_FRAMES = Object.freeze({ reach: 4, hold: 8, lift: 4, taste: 4, put: 4 });

/** How long each of two chatting walkers has the speech mark before it passes, in loop frames — § 12's *Snack chat*. */
export const SNACK_CHAT_FRAMES = 8;

/** The phases in which the item is in the walker's hand. */
const IN_HAND = new Set(['hold', 'lift', 'sip', 'bite']);

/** `effect`'s stand at a snack table, or `undefined` (a restroom visit, a walk, a recalled walker's walk home). */
const tableStand = (effect) => effect.legs.find((l) => l.kind === 'stand' && l.why === 'snack');

/**
 * The act on `effect`'s table stand, as its phases in order — `{ phase, start, frames, shown }`, `start` in loop frames
 * from the effect's frame 0 — with the break's item; `null` for an effect with no item or no `stand` leg at a snack table (a
 * restroom visit, a walk, a recalled walker's walk home). The round repeats while it fits whole; the frames left over
 * lengthen the last hold, so the set-down always ends with the stand.
 */
export function snackAct(effect) {
    const stand = effect.item === undefined ? undefined : tableStand(effect);

    if (stand === undefined) {
        return null;
    }

    const F = SNACK_ACT_FRAMES;
    const taste = effect.item === 'coffee' ? 'sip' : 'bite';
    const round = F.hold + F.lift + F.taste;
    const rounds = Math.floor((stand.frames - F.reach - F.put) / round);
    const spare = stand.frames - F.reach - F.put - rounds * round;
    const phases = [];
    let at = stand.start;
    const push = (phase, frames) => {
        if (frames > 0) {
            phases.push(Object.freeze({ phase, start: at, frames, shown: IN_HAND.has(phase) }));
            at += frames;
        }
    };

    push('reach', F.reach);

    for (let i = 0; i < rounds; i++) {
        push('hold', F.hold);
        push('lift', F.lift);
        push(taste, F.taste);
    }

    push('hold', spare);
    push('put', F.put);

    return Object.freeze({ item: effect.item, phases: Object.freeze(phases) });
}

/**
 * The act `ms` into `effect`: `{ item, phase, pose, shown }` — `pose` the 3-D body's (`snack-<phase>` of
 * `creatures-3d.js`'s `POSES`), `shown` whether the item is in hand — or `null` off the table stand, and without the
 * effect's motion (`running` false: reduced motion draws no trip, and an ended walk stands at home).
 */
export function snackActAt(effect, ms, running) {
    const act = running ? snackAct(effect) : null;

    if (act === null || effect.legs[pointAt(effect, ms).leg].why !== 'snack') {
        return null;
    }

    const f = Math.floor(ms / effect.frame_interval_ms);
    // The phases tile the stand leg frame for frame, so the frame `pointAt()` placed on it is in exactly one.
    const p = act.phases.find((q) => f >= q.start && f < q.start + q.frames);

    return Object.freeze({ item: act.item, phase: p.phase, pose: `snack-${p.phase}`, shown: p.shown });
}

/**
 * WHO CHATS WITH WHOM (`docs/design/FLOOR.md` § 6.6 item 4's *The chat*): at every instant, the `visitors` standing at one
 * corner's tables pair off in the order they arrived — the first with the second, the third with the fourth — and one
 * left over chats with nobody. Who is paired depends on who stands there at that instant and on nothing earlier, so every
 * paint derives the same chat. A pair's turns are counted from the later one's arrival, the earlier one speaking first.
 *
 * @param {list<{key: string, corner: ?string, effect: object}>} visitors the walkers that may chat — the caller hands in idle
 *        ones only — each with the corner its table stands in and its effect in flight (`started_at`, ms on the page's clock)
 * @returns {Map<string, list<object>>} walker key → its chats in order, `{ toward, from_ms, to_ms, turns }`: the step from its
 *          spot to its partner's (scene px), and when they chat and when it has the speech mark (`turns`, each
 *          `{ from_ms, to_ms }`), in ms into its own effect
 */
export function snackChats(visitors) {
    const corners = new Map();

    for (const { key, corner, effect } of visitors) {
        const stand = tableStand(effect);

        if (stand !== undefined) {
            const from = effect.started_at + stand.start * effect.frame_interval_ms;

            corners.set(corner, [...(corners.get(corner) ?? []), { key, effect, at: stand.at, from, to: from + stand.frames * effect.frame_interval_ms }]);
        }
    }

    const chats = new Map();

    for (const stands of corners.values()) {
        stands.sort((a, b) => a.from - b.from || (a.key < b.key ? -1 : 1));

        const instants = [...new Set(stands.flatMap((s) => [s.from, s.to]))].sort((a, b) => a - b);

        instants.slice(1).forEach((to, i) => {
            const from = instants[i];
            const present = stands.filter((s) => s.from <= from && s.to >= to);

            for (let k = 0; k + 1 < present.length; k += 2) {
                const [first, second] = [present[k], present[k + 1]];

                for (const [me, other, turn] of [[first, second, 0], [second, first, 1]]) {
                    chats.set(me.key, [...(chats.get(me.key) ?? []), chatOf(me, other, turn, second.from, from, to)]);
                }
            }
        });
    }

    return chats;
}

/** One side of a chat over `[from, to)`: `turn` 0 speaks on the even turns counted from `origin`, 1 on the odd ones. */
function chatOf(me, other, turn, origin, from, to) {
    const length = SNACK_CHAT_FRAMES * me.effect.frame_interval_ms;
    const start = me.effect.started_at;
    const turns = [];

    for (let n = Math.floor((from - origin) / length); origin + n * length < to; n++) {
        if (n % 2 === turn) {
            turns.push(Object.freeze({ from_ms: Math.max(from, origin + n * length) - start, to_ms: Math.min(to, origin + (n + 1) * length) - start }));
        }
    }

    return Object.freeze({
        toward: Object.freeze({ x: other.at.x - me.at.x, y: other.at.y - me.at.y }),
        from_ms: from - start,
        to_ms: to - start,
        turns: Object.freeze(turns),
    });
}

/**
 * What `effect`'s walker does in its chat `ms` into the effect: `{ toward, speaking }` — the step to its partner, which it
 * faces, and whether it has the speech mark — or `null` while it chats with nobody.
 */
export function chatAt(effect, ms) {
    const within = (w) => ms >= w.from_ms && ms < w.to_ms;
    const chat = (effect.chats ?? []).find(within);

    return chat === undefined ? null : Object.freeze({ toward: chat.toward, speaking: chat.turns.some(within) });
}
