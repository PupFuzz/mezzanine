/**
 * THE STATS CHART's GESTURES AND KEYS — `docs/design/plan-16028-stats.md` §§ 10.3, 10.5: a drag and a sideways wheel pan, the
 * wheel and a pinch zoom about the pointer, and every chart of the page is one tab stop, moved through by the same keys. When
 * a press becomes a drag, and when a drag is no click, is `wire/camera-gestures.js`'s, as on the floor and the lobby; how far
 * a window goes is `stats-scale.js`'s.
 *
 * ⛔ A WHEEL THAT MOVES NOTHING IS THE PAGE's SCROLL: at either end of the zoom, and at the present, the page scrolls on.
 */

import { cameraGestures, unpressed } from '../wire/camera-gestures.js';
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
function chartGestures(svg, painter, acts) {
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
function stripGestures(svg, acts) {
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
        // The menu a press opens can keep the event that would end it.
        if (unpressed(event)) {
            grip = null;
        }

        if (grip !== null && event.isPrimary && acts.movable()) {
            acts.moveTo(at(event) - grip);
        }
    });
    svg.addEventListener('lostpointercapture', () => { grip = null; });
}

/**
 * A chart as one tab stop, and its keys. Ctrl, Alt and Cmd with any of them stay the browser's, and so does Enter where the
 * chart has nothing to `open`.
 *
 * @param {Element} svg
 * @param {{movable: function(): boolean, step: function(number): void, screen: function(number): void, zoom: function(number): void,
 *          end: function(number): void, open?: function(): void, shut: function(): void}} acts `step(±1)` a bucket, `screen(±1)` a screen, `zoom(factor)`,
 *        `end(0|1)` the first or the last bucket held
 */
function chartKeys(svg, acts) {
    const keys = {
        ArrowLeft: ({ shiftKey }) => (shiftKey ? acts.screen(-1) : acts.step(-1)),
        ArrowRight: ({ shiftKey }) => (shiftKey ? acts.screen(1) : acts.step(1)),
        '+': () => acts.zoom(1 / ZOOM_STEP),
        '=': () => acts.zoom(1 / ZOOM_STEP),
        '-': () => acts.zoom(ZOOM_STEP),
        _: () => acts.zoom(ZOOM_STEP),
        Home: () => acts.end(0),
        End: () => acts.end(1),
        ...acts.open && { Enter: () => acts.open() },
        Escape: () => acts.shut(),
    };

    svg.setAttribute('role', 'group');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-keyshortcuts', `ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight + - Home End${acts.open ? ' Enter' : ''} Escape`);

    svg.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(keys, event.key) || !acts.movable()) {
            return;
        }

        event.preventDefault();
        keys[event.key](event);
    });
}

/**
 * The chart and the strip moved by hand, and every chart by keyboard: each gesture and key above, on the page's own window
 * of buckets.
 *
 * @param {Window} window
 * @param {{chart: SVGElement, overview: SVGElement}} svgs
 * @param {{card: object, drill: object, time: object, strip: object, others: object, coming: function(): ?object}} page `stats-card.js`'s
 *        card, `stats-drill.js`'s, the `timeline()`, the `overviewStrip()`, `stats-panels.js`'s charts, and the view whose answer
 *        is on its way, or `null`
 * @returns {{pressed: function(): boolean}} whether a finger or a button is down on either
 */
export function chartMoves(window, { chart, overview }, { card, drill, time, strip, others, coming }) {
    /** The pointers down on the chart or the strip. */
    const fingers = new Set();

    /**
     * Whether a hand can move the chart: there is one, and no other step or agents are on their way, which a move of the old
     * chart would undo.
     */
    function movable() {
        const [held, next] = [time.holding(), coming()];

        return held !== null && (next === null || (next.step === held.step && next.agents === held.agents));
    }

    /**
     * The keys of a chart drawn over the window's buckets.
     *
     * @param {{svg: Element, told: function(): number|undefined, point: function(number): void, focus: function(object): void, follows?: boolean,
     *          readOut?: function(): void}} on
     *        when the bucket its readout tells begins, which is the one every key acts on; what puts it on another; what gives it the
     *        keyboard; and whether its drawing `follows` a move only once that has ended, with what has it tell its bucket meanwhile
     */
    function bucketKeys(on) {
        /** The number of the bucket told, or `null` where there is none or the page no longer holds it. */
        const number = () => time.numberOf(on.told());

        /** The keyboard's bucket is this one, and no longer the one a card is open on. */
        function ring(start) {
            drill.shut();
            on.point(start);
        }

        /** The keyboard's bucket put on another, which the window follows as far as it must. */
        function pointAt(to) {
            const [first, last] = time.ends();
            const at = Math.min(last, Math.max(first, to));
            const start = time.timeAt(at);

            // A chart that follows tells a bucket of the main chart's, which has it once the window has come to it.
            if (on.follows) {
                time.reach(at);
                ring(start);
            } else {
                ring(start);
                time.reach(at);
            }
        }

        chartKeys(on.svg, {
            movable: () => movable() && number() !== null,
            step: (by) => pointAt(number() + by),
            screen(by) {
                const [at, { count }] = [number(), time.window()];

                time.pan(by);

                const { first } = time.window();

                // Part way across a bar, the one the window comes to rest on.
                ring(time.timeAt(Math.round(Math.min(first + count - 1, Math.max(first, at + by * count)))));
            },
            zoom(factor) {
                const { first, count } = time.window();

                time.zoom((number() + 0.5 - first) / count, factor);

                // A bucket pointed at earlier may have come back into the window, and the main chart has told it already.
                if (on.follows) {
                    on.readOut();
                }
            },
            end: (which) => pointAt(time.ends()[which]),
            open() {
                const at = number();

                // The bar is brought into the window and the move ends, so that the card is put beside a bar at rest.
                pointAt(at);
                time.released();

                const start = time.timeAt(at);

                card.open(start, (seen) => {
                    on.point(start);
                    on.focus({ preventScroll: !seen });
                });
            },
            shut: drill.shut,
        });
    }

    chartGestures(chart, card.painter, { movable, pan: time.pan, zoom: time.zoom });
    bucketKeys({ svg: chart, told: () => card.told()?.start, point: card.point, focus: card.focus });
    others.timed.forEach((panel) => bucketKeys({ ...panel, follows: true }));
    // An hour of the week is no bucket: it has no card, and a zoom has only the window's middle to go about.
    chartKeys(others.hours.svg, { movable, step: others.hours.step, end: others.hours.end, screen: time.pan, zoom: (factor) => time.zoom(0.5, factor), shut: drill.shut });
    stripGestures(overview, { movable, span: time.range, timeAt: strip.timeAt, moveTo: time.panTo });

    for (const svg of [chart, overview]) {
        svg.addEventListener('pointerdown', ({ pointerId, button }) => {
            // Only the button that drags.
            if (button === 0) {
                fingers.add(pointerId);
            }
        });
    }

    function lifted({ pointerId }) {
        if (fingers.delete(pointerId) && fingers.size === 0) {
            time.released();
        }
    }

    // Heard on the window, where a press that ends outside the chart ends too.
    window.addEventListener('pointerup', lifted);
    window.addEventListener('pointercancel', lifted);
    // A menu the press opened, as a Ctrl+click does on a Mac, can keep both of those.
    window.addEventListener('pointermove', (event) => {
        if (unpressed(event)) {
            lifted(event);
        }
    });

    return { pressed: () => fingers.size > 0 };
}
