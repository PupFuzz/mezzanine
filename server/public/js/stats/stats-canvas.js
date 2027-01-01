/**
 * ONE CHART's `<svg>` ON THE STATS PAGE — `docs/design/plan-16028-stats.md` §§ 10.5, 10.6: its drawing put in, the ring round
 * what is read out, and what stands under a pointer. The main chart and every smaller one is drawn on it.
 */

import { unpressed } from '../wire/camera-gestures.js';
import { svgShape } from '../wire/svg-shape.js';

/** @param {SVGElement} svg */
export function chartCanvas(svg) {
    const doc = svg.ownerDocument;
    const ring = svgShape(doc, { el: 'rect', attrs: { class: 'stats-ring', rx: 6, visibility: 'hidden' } });
    /** What was last pressed, while it is what was last told, or `null`. */
    let tapped = null;

    return {
        /** A drawing in place of the last, under the ring: its size in CSS pixels, its name, and `wire/svg-shape.js`'s shapes. */
        draw({ width, height, name, shapes }) {
            svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
            svg.setAttribute('height', String(height));
            svg.setAttribute('aria-label', name);
            svg.replaceChildren(...shapes.map((shape) => svgShape(doc, shape)), ring);
        },
        /** The ring round a box of the drawing, or round nothing for `null`. */
        mark(box) {
            ring.setAttribute('visibility', box === null ? 'hidden' : 'visible');

            for (const [name, value] of Object.entries(box ?? {})) {
                ring.setAttribute(name, String(value));
            }
        },
        /** Nothing is tapped any more: what was belongs to a chart that is no longer drawn. */
        forget() {
            tapped = null;
        },
        /**
         * Tells `point` what a pointer moves over or presses, as `at(x, y)` finds it in the drawing, and `null` once it
         * has left; nothing of either while what was last told `stays()`. A finger leaves the moment it lifts, and so may a
         * pen: what either tapped is still being read, and stays told unless a pen held over the drawing has gone on to
         * something else.
         *
         * @returns {function(PointerEvent): *} what `at` finds under an event
         */
        follow(at, point, stays = () => false) {
            const under = (event) => {
                const { left, top } = svg.getBoundingClientRect();

                return at(event.clientX - left, event.clientY - top);
            };

            svg.addEventListener('pointerdown', (event) => {
                tapped = under(event);

                if (!stays()) {
                    point(tapped);
                }
            });
            svg.addEventListener('pointermove', (event) => {
                if (stays()) {
                    return;
                }

                const over = under(event);

                tapped = unpressed(event) && over !== tapped ? null : over;
                point(over);
            });
            svg.addEventListener('pointerleave', ({ pointerType }) => {
                if (!stays() && (pointerType === 'mouse' || tapped === null)) {
                    tapped = null;
                    point(null);
                }
            });

            return under;
        },
    };
}
