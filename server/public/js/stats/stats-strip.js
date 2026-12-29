/**
 * THE STATS PAGE's OVERVIEW STRIP — `docs/design/plan-16028-stats.md` § 10.2, 7: everything collected so far, small, with a
 * window on it that is the range in view.
 */

import { calendarParts } from '../wire/clock.js';
import { wireMs } from '../wire/duration.js';
import { svgShape } from '../wire/svg-shape.js';
import { coarserStep, presentEnd } from './stats-scale.js';

/** The strip's height in CSS pixels, and the narrowest its window is drawn. */
const HEIGHT = 48;
const NARROWEST = 12;

const f = (n) => Math.round(n * 10) / 10;
const dateWords = (ms, zone) => (({ day, month, year }) => `${day} ${month} ${year}`)(calendarParts(ms, zone));

/** The view the strip is asked for as: from where counting began to the present, at the finest of day, week and month that reaches. */
export function wholeView(from, agents, now) {
    const to = presentEnd('1h', now);

    return { step: coarserStep({ step: '1h', from, to }) ?? '1mo', from, to, agents };
}

/** Where a time stands across a strip `width` wide that covers `from` to `to`, and the time at a distance across it. */
export const stripScale = ({ from, to }, width) => ({
    x: (time) => (time - from) / (to - from) * width,
    timeAt: (x) => from + x / width * (to - from),
});

/** The window on the strip, never too narrow to be seen, nor outside it. */
export function stripWindow({ from, to }, scale, width) {
    const [left, right] = [Math.max(0, scale.x(from)), Math.min(width, scale.x(to))];
    const wide = Math.max(NARROWEST, right - left);

    return { x: f(Math.max(0, Math.min(width - wide, (left + right - wide) / 2))), width: f(wide) };
}

/** The strip's drawing: how many agents were working, as one filled shape that is absent where nothing was collected. */
export function stripShapes(answer, width, zone) {
    const buckets = answer.buckets.map(({ start, ms, collected_ms: collected }, i) => {
        const from = wireMs(start);

        return { from, to: from + ms, working: collected === 0 ? null : answer.series[0].values.working_ms[i] / collected };
    });
    const covers = { from: buckets[0].from, to: buckets.at(-1).to };
    const scale = stripScale(covers, width);
    const most = Math.max(1, ...buckets.map(({ working }) => working ?? 0));
    const y = (working) => f(HEIGHT - 2 - (HEIGHT - 20) * working / most);
    const bars = buckets.filter(({ working }) => working !== null)
        .map(({ from, to, working }) => `M${f(scale.x(from))} ${HEIGHT} V${y(working)} H${f(scale.x(to))} V${HEIGHT}Z`);

    return {
        covers,
        shapes: [
            { el: 'path', attrs: { class: 'stats-strip-working', d: bars.join(' ') } },
            { el: 'text', attrs: { class: 'stats-strip-words', x: 8, y: 14 }, text: dateWords(wireMs(answer.collected.from), zone) },
            { el: 'text', attrs: { class: 'stats-strip-words', x: width - 8, y: 14, 'text-anchor': 'end' }, text: 'now' },
        ],
    };
}

/**
 * The strip's `<svg>`: `paint(answer)` draws the record, `show(range)` puts the window on it, and `timeAt(x)` is the time at a
 * distance across it.
 */
export function overviewStrip(svg, box) {
    const doc = svg.ownerDocument;
    const glass = svgShape(doc, { el: 'rect', attrs: { class: 'stats-strip-window', y: 1.5, height: HEIGHT - 3, rx: 7 } });
    let [answer, covers, range] = [null, null, null];

    function place() {
        if (covers === null || range === null) {
            return;
        }

        const width = box.clientWidth;
        const at = stripWindow(range, stripScale(covers, width), width);

        glass.setAttribute('x', String(at.x));
        glass.setAttribute('width', String(at.width));
    }

    function draw() {
        if (answer === null) {
            return;
        }

        const width = box.clientWidth;
        const drawn = stripShapes(answer, width);

        covers = drawn.covers;
        svg.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
        svg.setAttribute('height', String(HEIGHT));
        svg.replaceChildren(...drawn.shapes.map((shape) => svgShape(doc, shape)), glass);
        place();
    }

    return {
        draw,
        paint(next) {
            answer = next;
            draw();
        },
        show(next) {
            range = next;
            place();
        },
        timeAt: (x) => stripScale(covers, box.clientWidth).timeAt(x),
    };
}
