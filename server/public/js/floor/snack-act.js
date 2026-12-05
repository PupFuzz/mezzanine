/**
 * WHAT A WALKER DOES AT THE SNACK TABLE (`docs/design/FLOOR.md` § 6.6 item 4's *The act at the table*): on its trip's
 * `stand` leg at the table it reaches for its break's item — a cup of coffee or a donut — holds it, and in turn lifts it
 * and sips or takes a bite, then sets the cup down or finishes the donut before it walks back. One timeline, read by both
 * floors: the 2-D painter draws the item over the standing walker from `snackAct()`'s phases, and the 3-D floor's clock
 * (`floor3d/clip-clock.js`'s `walkAt()`) steps the body's pose and shows the prop from `snackActAt()`. Pure, no DOM.
 */

import { pointAt } from './route.js';

/** What a walker takes from the table; a break's is drawn by `snackBreak()` (`floor/scene.js`). */
export const SNACK_ITEMS = Object.freeze(['coffee', 'donut']);

/** Each phase's length in loop frames — FLOOR.md § 12's *Snack act*, held equal to it by its test. */
export const SNACK_ACT_FRAMES = Object.freeze({ reach: 4, hold: 8, lift: 4, taste: 4, put: 4 });

/** The phases in which the item is in the walker's hand. */
const IN_HAND = new Set(['hold', 'lift', 'sip', 'bite']);

/**
 * The act on `effect`'s table stand, as its phases in order — `{ phase, start, frames, shown }`, `start` in loop frames
 * from the effect's frame 0 — with the break's item; `null` for an effect with no item or no `stand` leg at a snack table (a
 * restroom visit, a walk, a recalled walker's walk home). The round repeats while it fits whole; the frames left over
 * lengthen the last hold, so the set-down always ends with the stand.
 */
export function snackAct(effect) {
    const stand = effect.item === undefined ? undefined : effect.legs.find((l) => l.kind === 'stand' && l.why === 'snack');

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
