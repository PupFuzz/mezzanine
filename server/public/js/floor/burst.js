/**
 * THE FINISH BURST — the drawing of § 6.2's A27: a star with confetti flying out from it, over the desk of a seat whose
 * turn has just ended. One drawing for both floors: `floor/painter.js` stands it in the floor's drawing and
 * `floor3d/floor-labels.js` in a label, and its motion is `mezzanine.css`'s `.finish-burst` rules, which both pages load.
 *
 * Whether it plays is § 6.2's and `wire/animation-set.js`'s, and when it ends is `floor/in-flight.js`'s.
 */

import { deskRects } from './desk-layout.js';
import { keyOf } from '../wire/seat-key.js';

/** § 12's *Finish burst*, in loop frames: how long it plays, and how long its still star stands under reduced motion. */
export const FINISH_BURST_FRAMES = 8;

/** The drawing's own square, its star's centre in the middle: every shape, wherever it flies to, stays inside. */
export const BURST_SIZE = 112;

const STAR = 'M0-15L4.3-5.4L14.3-4.6L6.8 2.1L8.8 12.1L0 6.8L-8.8 12.1L-6.8 2.1L-14.3-4.6L-4.3-5.4Z';

/** Each piece: where it flies to from the star's centre, how far it turns on the way, and its colour's number. */
const CONFETTI = Object.freeze([
    [-44, -14, -120, 1], [-31, -36, 160, 2], [-9, -47, -90, 3], [15, -45, 140, 1],
    [35, -32, -150, 2], [46, -9, 110, 3], [-38, 13, 90, 3], [39, 14, -100, 1],
]);

/** Where a desk's burst stands in the scene: over the middle of its slab, at the height of its monitor's top. */
export function burstPoint(desk, box, character) {
    const { 'desk-sprite': slab, 'monitor-frame': monitor } = deskRects(box, character);

    return Object.freeze({ x: desk.box.x + slab.x + slab.w / 2, y: desk.box.y + monitor.y });
}

/**
 * The effects in flight with every burst stood over its seat's desk among `desks`, the ones being painted: a desk can
 * change slots inside a burst, and one that has left the floor takes its burst with it.
 */
export function burstsOverDesks(effects, desks, box, character) {
    return effects.flatMap((fx) => {
        if (fx.animation_id !== 'A27') {
            return [fx];
        }

        const desk = desks.find((d) => d.key === keyOf(fx));

        return desk === undefined ? [] : [Object.freeze({ ...fx, at: burstPoint(desk, box, character) })];
    });
}

/**
 * The group a burst is drawn in: its attributes, `at` its star's centre. Moving, it carries its row's length and how far
 * into it this drawing lands, which the stylesheet's rules time themselves by; still, neither.
 */
export function burstAttrs(fx, at) {
    const moving = fx.frames > 0;

    return {
        class: moving ? 'finish-burst moving' : 'finish-burst',
        transform: `translate(${at.x} ${at.y})`,
        style: moving
            ? `--burst-frames:${fx.frames};--burst-length:${fx.frames * fx.frame_interval_ms}ms;--burst-ago:${-(fx.elapsed_ms ?? 0)}ms`
            : null,
    };
}

/** The burst's shapes round its star's centre, `bird.js`'s `[tag, attributes, children?]` — the star alone when still. */
export function burstShapes(moving) {
    const confetti = !moving ? [] : CONFETTI.map(([x, y, turn, colour]) => ['g', { class: 'burst-piece', style: `--burst-x:${x}px;--burst-y:${y}px;--burst-turn:${turn}deg` }, [
        ['rect', { x: -3.5, y: -2.2, width: 7, height: 4.4, rx: 1, class: `burst-colour-${colour}` }],
    ]]);

    return [...confetti, ['g', { class: 'burst-star' }, [['path', { d: STAR }]]]];
}
