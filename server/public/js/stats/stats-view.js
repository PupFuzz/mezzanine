/**
 * THE STATS PAGE's DRAWING — `docs/design/plan-16028-stats.md` §§ 10.6–10.8: one chart as shapes, decided from its model,
 * and the elements it, its table and its legend are put into. The colours are the sheet's (`.stats-chart`): a shape here
 * carries a class and never a colour.
 *
 * ⛔ WHERE NOTHING WAS COLLECTED THERE IS A DUST SHEET AND NO MARK (§ 5.4): a line stops at its edge and starts again
 * after it.
 */

import { arrange } from '../wire/arrange.js';
import { sayIn } from '../wire/page-element.js';
import { svgShape } from '../wire/svg-shape.js';
import { countWords, tableRows } from './stats-model.js';
import { chartScale, timeTicks, valueTicks } from './stats-scale.js';

/** The room round the plot, in CSS pixels: the value labels, the topmost one's half, the end labels', and the time labels. */
const ROOM = { left: 34, top: 12, right: 14, bottom: 26 };

/** The least room one time label takes, and one letter of a dust sheet's words. */
const LABEL_WIDTH = 64;
const LETTER_WIDTH = 6.2;

/** A place in a drawing, to a tenth of a pixel. */
export const f = (n) => Math.round(n * 10) / 10;

/**
 * One series as the strokes it is drawn in: a run of neighbouring points, broken where nothing was collected, and split
 * where it reaches a bucket that is only partly collected, whose stretch is drawn lighter.
 *
 * @returns {{strokes: Array<{partial: boolean, points: Array<[number, number]>}>, dots: Array<{partial: boolean, at: [number, number]}>}}
 *          `dots` a point the strokes leave unmarked: one with no neighbour, or one partly collected
 */
function lineOf(buckets, key, scale) {
    const strokes = [];
    const dots = [];
    const at = (i) => [f(scale.middle(i)), f(scale.y(buckets[i][key]))];
    const drawn = (i) => buckets[i]?.absent === null;

    buckets.forEach((bucket, i) => {
        if (!drawn(i)) {
            return;
        }

        if (bucket.partial || (!drawn(i - 1) && !drawn(i + 1))) {
            dots.push({ partial: bucket.partial, at: at(i) });
        }

        if (!drawn(i - 1)) {
            return;
        }

        const partial = bucket.partial || buckets[i - 1].partial;
        const last = strokes.at(-1);

        if (last?.to === i - 1 && last.partial === partial) {
            last.points.push(at(i));
            last.to = i;
        } else {
            strokes.push({ partial, points: [at(i - 1), at(i)], to: i });
        }
    });

    return { strokes, dots };
}

const pathOf = (points) => `M${points.map(([x, y]) => `${x} ${y}`).join(' L')}`;

/** A series' marks: its strokes, then its dots. */
function lineShapes({ strokes, dots }, name) {
    const dress = (partial) => `stats-line ${name}${partial ? ' partial' : ''}`;

    return [
        ...strokes.map(({ partial, points }) => ({ el: 'path', attrs: { class: dress(partial), d: pathOf(points) } })),
        ...dots.map(({ partial, at: [cx, cy] }) => ({ el: 'circle', attrs: { class: `${dress(partial)} dot`, cx, cy, r: 4 } })),
    ];
}

/** The soft fill under a line, down to the foot of the plot. */
function fillShapes({ strokes }, foot) {
    return strokes.map(({ points }) => {
        const [[left], [right]] = [points[0], points[points.length - 1]];

        return { el: 'path', attrs: { class: 'stats-fill', d: `${pathOf(points)} L${right} ${foot} L${left} ${foot}Z` } };
    });
}

/** The narrowest band, in CSS pixels, that shows its agents as a bar of its own. */
const BAR = 8;

/**
 * The agents that worked: a bar for each bucket, or, where the bands are too narrow to stand apart, one stepped outline
 * over each run of neighbours.
 */
function workedShapes(buckets, scale, foot) {
    const gap = Math.min(3, scale.band * 0.12);
    const bars = scale.band >= BAR;
    const shapes = [];
    let steps = null;

    buckets.forEach(({ worked }, i) => {
        const [left, right, top] = [scale.left(i), scale.left(i) + scale.band, scale.y(worked ?? 0)].map(f);

        if (!(worked > 0)) {
            steps = null;
        } else if (bars) {
            shapes.push({ el: 'rect', attrs: { class: 'stats-worked', x: f(left + gap), y: top, width: f(scale.band - 2 * gap), height: f(foot - top), rx: f(Math.min(5, scale.band / 4)) } });
        } else {
            if (steps === null) {
                steps = { el: 'path', attrs: { class: 'stats-worked', d: `M${left} ${foot}` } };
                shapes.push(steps);
            }

            steps.attrs.d += ` L${left} ${top} L${right} ${top}`;

            if (!(buckets[i + 1]?.worked > 0)) {
                steps.attrs.d += ` L${right} ${foot}Z`;
            }
        }
    });

    return shapes;
}

/** A dust sheet over what was not collected, with as many of its words as fit it. `dust` is its drawing's own hatching. */
export function sheetShapes({ from, to, words, short }, scale, area, dust = 'stats-dust') {
    const width = (to - from) * scale.band;
    const said = [words, short].find((text) => text.length * LETTER_WIDTH < width - 12);
    const sheet = { el: 'rect', attrs: { class: 'stats-sheet', x: f(scale.left(from)), y: area.top, width: f(width), height: area.height, rx: Math.min(8, f(width / 2)), fill: `url(#${dust})` } };

    return said === undefined ? [sheet] : [sheet, {
        el: 'text',
        attrs: { class: 'stats-sheet-words', x: f(scale.left(from) + width / 2), y: area.top + area.height / 2, 'text-anchor': 'middle' },
        text: said,
    }];
}

/** The hatching a dust sheet is filled with, under the name its drawing gives it. */
export const hatch = (id) => ({
    el: 'defs',
    attrs: {},
    children: [{
        el: 'pattern',
        attrs: { id, width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
        children: [
            { el: 'rect', attrs: { class: 'stats-dust-ground', width: 9, height: 9 } },
            { el: 'rect', attrs: { class: 'stats-dust-stripe', width: 4, height: 9 } },
        ],
    }],
});

/** The times under a plot whose foot is at `foot`. */
export function timeShapes({ buckets, step }, scale, foot) {
    return timeTicks(buckets, step, LABEL_WIDTH / scale.band).map((i) => ({
        el: 'text', attrs: { x: f(scale.middle(i)), y: foot + 18, 'text-anchor': 'middle' }, text: buckets[i].label,
    }));
}

/** The value lines and their figures, and the times under the plot. */
export function axisShapes(chart, ticks, scale, area, words = countWords) {
    return [
        ...ticks.flatMap((value) => [
            { el: 'line', attrs: { class: 'stats-rule', x1: area.left, x2: area.left + area.width, y1: f(scale.y(value)), y2: f(scale.y(value)) } },
            { el: 'text', attrs: { x: area.left - 8, y: f(scale.y(value) + 4), 'text-anchor': 'end' }, text: words(value) },
        ]),
        ...timeShapes(chart, scale, area.top + area.height),
    ];
}

/** Where a chart's bands and values stand in a drawing of this size: the same bands across for every chart as wide. */
export function layout(chart, { width, height }, ticks = valueTicks(chart.most)) {
    const area = { left: ROOM.left, top: ROOM.top, width: Math.max(1, width - ROOM.left - ROOM.right), height: height - ROOM.top - ROOM.bottom };

    return { area, ticks, scale: chartScale(chart.buckets.length, ticks.at(-1), area) };
}

/**
 * The main chart as shapes, back to front: the rules, the agents that worked as pale bars, the dust sheets, and the two
 * lines — agents working solid over a soft fill, helpers dotted, so that neither is told by its colour alone.
 *
 * @param {object} chart `stats-model.js`'s `mainChart()`
 * @param {{width: number, height: number}} size the drawing's, in CSS pixels
 * @returns {Array<object>} `wire/svg-shape.js`'s shapes
 */
export function chartShapes(chart, size) {
    const { area, ticks, scale } = layout(chart, size);
    const foot = area.top + area.height;
    const working = lineOf(chart.buckets, 'working', scale);

    return [
        hatch('stats-dust'),
        ...axisShapes(chart, ticks, scale, area),
        ...workedShapes(chart.buckets, scale, foot),
        ...chart.sheets.flatMap((sheet) => sheetShapes(sheet, scale, area)),
        ...fillShapes(working, foot),
        ...lineShapes(lineOf(chart.buckets, 'helpers', scale), 'helpers'),
        ...lineShapes(working, 'working'),
    ];
}

/**
 * The painter of one chart's `<svg>`. `paint(chart, size)` draws a chart; `mark(i)` rings a bucket, or none for `null`;
 * `at(x)` is the bucket at a distance across the drawing.
 */
export function chartPainter(svg) {
    const doc = svg.ownerDocument;
    const ring = svgShape(doc, { el: 'rect', attrs: { class: 'stats-ring', rx: 6, visibility: 'hidden' } });
    let held = null;

    return {
        paint(chart, size) {
            held = layout(chart, size);
            svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
            svg.setAttribute('height', String(size.height));
            svg.setAttribute('aria-label', chart.name);
            svg.replaceChildren(...chartShapes(chart, size).map((shape) => svgShape(doc, shape)), ring);
        },
        mark(i) {
            ring.setAttribute('visibility', i === null ? 'hidden' : 'visible');

            if (i !== null) {
                const { scale, area } = held;

                for (const [name, value] of Object.entries({ x: f(scale.left(i)), y: area.top - 4, width: f(scale.band), height: area.height + 4 })) {
                    ring.setAttribute(name, String(value));
                }
            }
        },
        at: (x) => held?.scale.at(x) ?? null,
    };
}

/** Rows of a real table into its `<tbody>`, the first cell of each its head. */
export function paintRows(body, rows) {
    const doc = body.ownerDocument;
    const cell = (name, text) => Object.assign(doc.createElement(name), { textContent: text });

    body.replaceChildren(...rows.map(([first, ...others]) => {
        const row = doc.createElement('tr');
        const head = cell('th', first);

        head.setAttribute('scope', 'row');
        row.append(head, ...others.map((text) => cell('td', text)));

        return row;
    }));
}

/** The main chart's buckets and figures as its table's rows. Where there are no figures the note says why. */
export function paintTable(body, chart) {
    paintRows(body, tableRows(chart).map(({ when, figures, note }) => [when, ...(figures ?? ['—', '—', '—']), note]));
}

/**
 * The filter's list of agents, each a tick box with its face and its name, kept from one paint to the next so that the
 * keyboard stays on the one it is on.
 *
 * @param {Element} list
 * @param {function(string, boolean): void} choose told the agent ticked or unticked
 * @returns {function(Array<object>, function(object): (string|null)): void} takes `filterRows()`' rows and an agent's picture
 */
export function agentList(list, choose) {
    const doc = list.ownerDocument;
    const held = new Map();

    function made(key) {
        const [item, label, tick, face, name] = ['li', 'label', 'input', 'img', 'span'].map((el) => doc.createElement(el));

        tick.type = 'checkbox';
        tick.addEventListener('change', () => choose(key, tick.checked));
        face.className = 'stats-face';
        face.alt = '';
        label.append(tick, face, name);
        item.append(label);

        return { item, tick, face, name };
    }

    return (rows, pictureOf) => {
        const items = rows.map((row) => {
            const { item, tick, face, name } = held.get(row.key) ?? held.set(row.key, made(row.key)).get(row.key);
            const picture = pictureOf(row);

            tick.checked = row.chosen;
            sayIn(name, row.name);
            // An agent with no picture keeps the face's place, so the names stay in line.
            face.classList.toggle('blank', picture === null);

            if (picture !== null && face.src !== picture) {
                face.src = picture;
            }

            return item;
        });

        arrange(list, items);
    };
}
