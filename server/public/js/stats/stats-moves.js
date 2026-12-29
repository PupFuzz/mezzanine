/**
 * THE STATS CHART's GESTURES AND KEYS — `docs/design/plan-16028-stats.md` §§ 10.3, 10.5: a drag and a sideways wheel pan, the
 * wheel and a pinch zoom about the pointer, and the chart's one tab stop is moved through by the keyboard. When a press
 * becomes a drag, and when a drag is no click, is `wire/camera-gestures.js`'s, as on the floor and the lobby; how far a
 * window goes is `stats-scale.js`'s.
 *
 * ⛔ A WHEEL THAT MOVES NOTHING IS THE PAGE's SCROLL: at either end of the zoom, and at the present, the page scrolls on.
 */

import { cameraGestures } from '../wire/camera-gestures.js';
import { LINE_PX, NOTCH_PX, PINCH_GAIN, ZOOM_STEP } from '../wire/camera.js';

/** A wheel's `delta` in CSS pixels, a page of it being `size`. */
const scrolled = (delta, mode, size) => delta * [1, LINE_PX, size][mode];

/** How many times as many buckets a scroll leaves in the window: at most one notch's zoom an event, either way. */
const factorOf = (scroll) => ZOOM_STEP ** (Math.min(NOTCH_PX, Math.max(-NOTCH_PX, scroll)) / NOTCH_PX);

/**
 * @param {SVGElement} svg
 * @param {object} painter `stats-view.js`'s `chartPainter()`
 * @param {{movable: function(): boolean, pan: function(number): boolean, zoom: function(number, number): boolean}} acts each by a
 *        share of the plot's width, answering whether the window moved
 */
export function chartGestures(svg, painter, acts) {
    const across = (px) => painter.share(px) - painter.share(0);
    const answer = (consumed) => ({ camera: null, consumed });

    cameraGestures(svg, {
        camera: () => ({ bounds: acts.movable() ? svg : null }),
        pan({ deltaX, deltaY, deltaMode }, point) {
            const sideways = Math.abs(deltaX) > Math.abs(deltaY);

            return answer(sideways
                ? acts.pan(across(scrolled(deltaX, deltaMode, svg.clientWidth)))
                : acts.zoom(painter.share(point.x), factorOf(scrolled(deltaY, deltaMode, svg.clientHeight))));
        },
        zoom({ x }, { deltaY, deltaMode }) {
            acts.zoom(painter.share(x), factorOf(scrolled(deltaY, deltaMode, svg.clientHeight) * PINCH_GAIN));

            // A browser's own page zoom never starts from the chart.
            return answer(true);
        },
        pinch(from, to, factor) {
            acts.zoom(painter.share(from.x), 1 / factor);
            acts.pan(across(from.x - to.x));
        },
        drag: (dx) => { acts.pan(across(-dx)); },
        // Every act above has drawn what it did.
    }, () => {});
}

/**
 * The overview strip's own gesture: its window follows the pointer, and a press outside it brings its middle there first.
 *
 * @param {SVGElement} svg
 * @param {{movable: function(): boolean, span: function(): {from: number, to: number}, timeAt: function(number): number, moveTo: function(number): void}} acts
 *        `span()` the window's own time, `timeAt(x)` the time at a distance across the strip, `moveTo(time)` puts its left end there
 */
export function stripGestures(svg, acts) {
    /** How far into the window the pointer holds it, in ms, while it is held. */
    let grip = null;
    const at = (event) => acts.timeAt(event.clientX - svg.getBoundingClientRect().left);

    svg.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0 || !acts.movable()) {
            return;
        }

        const { from, to } = acts.span();
        const time = at(event);

        grip = time >= from && time < to ? time - from : (to - from) / 2;
        svg.setPointerCapture(event.pointerId);
        acts.moveTo(time - grip);
    });
    svg.addEventListener('pointermove', (event) => {
        if (grip !== null && event.isPrimary && acts.movable()) {
            acts.moveTo(at(event) - grip);
        }
    });
    svg.addEventListener('lostpointercapture', () => { grip = null; });
}

/**
 * The chart's keys. Ctrl, Alt and Cmd with any of them stay the browser's.
 *
 * @param {Element} svg
 * @param {{movable: function(): boolean, step: function(number): void, screen: function(number): void, zoom: function(number): void,
 *          end: function(number): void, open: function(): void, shut: function(): void}} acts `step(±1)` a bucket, `screen(±1)` a screen, `zoom(factor)`,
 *        `end(0|1)` the first or the last bucket held
 */
export function chartKeys(svg, acts) {
    const keys = {
        ArrowLeft: ({ shiftKey }) => (shiftKey ? acts.screen(-1) : acts.step(-1)),
        ArrowRight: ({ shiftKey }) => (shiftKey ? acts.screen(1) : acts.step(1)),
        '+': () => acts.zoom(1 / ZOOM_STEP),
        '=': () => acts.zoom(1 / ZOOM_STEP),
        '-': () => acts.zoom(ZOOM_STEP),
        _: () => acts.zoom(ZOOM_STEP),
        Home: () => acts.end(0),
        End: () => acts.end(1),
        Enter: () => acts.open(),
        Escape: () => acts.shut(),
    };

    svg.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(keys, event.key) || !acts.movable()) {
            return;
        }

        event.preventDefault();
        keys[event.key](event);
    });
}
