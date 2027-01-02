/**
 * THE STATS PAGE's DRAWING — `docs/design/plan-16028-stats.md` §§ 10.6–10.8: one chart as shapes, decided from its model,
 * and the elements it, its table and the lists of agents are put into. The colours are the sheet's (`.stats-chart`): a shape
 * here carries a class and never a colour.
 *
 * ⛔ WHERE NOTHING WAS COLLECTED THERE IS A DUST SHEET AND NO MARK (§ 5.4): a line stops at its edge and starts again
 * after it.
 */

import { arrange } from '../wire/arrange.js';
import { sayIn } from '../wire/page-element.js';
import { chartCanvas } from './stats-canvas.js';
import { WAITING } from './stats-held.js';
import { countWords, tableRows } from './stats-model.js';
import { chartScale, timeTicks, valueTicks } from './stats-scale.js';

/** The room one digit of a value label takes, in CSS pixels: a little over what it takes in DejaVu Sans, where an *m* takes 11.7. And the room from the label to the plot. */
const FIGURE = 7.7;
const FIGURE_GAP = 8;

/**
 * The room round the plot, in CSS pixels: the value labels, the topmost one's half, the end labels', and the time labels.
 * The left is four digits' for every chart, and not a chart's own labels': the bands of charts one over another stand in
 * line, and keep still while one is moved. It holds every label of an axis up to about 80 million (`1000`, `150k`, `80m`);
 * past that, `100m` is cut.
 */
const ROOM = { left: Math.ceil(FIGURE_GAP + 4 * FIGURE), top: 12, right: 14, bottom: 26 };

/**
 * The least room from one time label to the next: a month's has a year in it. Each leaves the label beside the drawing's
 * edge clear of its neighbour, towards which it is moved.
 */
const LABEL_WIDTH = 64;
const MONTH_WIDTH = 80;

/** The room one letter of a time label takes, and one of a dust sheet's words: a little over what they take in DejaVu Sans. */
const LABEL_LETTER = 7.5;
const SHEET_LETTER = 7.2;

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

/** The narrowest band, in CSS pixels, whose bar stands apart from its neighbours, and the room it leaves on each side. */
export const BAR = 8;
export const barGap = (band) => Math.min(3, band * 0.12);

/**
 * The agents that worked: a bar for each bucket, or, where the bands are too narrow to stand apart, one stepped outline
 * over each run of neighbours.
 */
function workedShapes(buckets, scale, foot) {
    const gap = barGap(scale.band);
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

/**
 * A dust sheet over what was not collected, or a bare one over what the page does not hold, with as many of its words as
 * fit it, if it has any. `dust` is its drawing's own hatching.
 */
export function sheetShapes({ why, from, to, words, short }, scale, area, dust = 'stats-dust') {
    const width = (to - from) * scale.band;
    const said = [words, short].find((text) => text.length * SHEET_LETTER < width - 6);
    const dress = why === WAITING ? { class: 'stats-sheet-waiting' } : { class: 'stats-sheet', fill: `url(#${dust})` };
    const sheet = { el: 'rect', attrs: { ...dress, x: f(scale.left(from)), y: area.top, width: f(width), height: area.height, rx: Math.min(8, f(width / 2)) } };

    return !said ? [sheet] : [sheet, {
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

/**
 * The times under a plot whose foot is at `foot`, of the buckets whose middle is in view: each under its bucket's middle, or
 * as near it as the whole label stays in the drawing.
 */
export function timeShapes({ buckets, step, number }, scale, foot) {
    const apart = (step === '1mo' ? MONTH_WIDTH : LABEL_WIDTH) / scale.band;

    return timeTicks(buckets, step, apart, number).filter((i) => scale.at(scale.middle(i)) !== null).map((i) => ({
        el: 'text',
        attrs: { x: f(scale.inside(scale.middle(i), buckets[i].label.length * LABEL_LETTER / 2)), y: foot + 18, 'text-anchor': 'middle' },
        text: buckets[i].label,
    }));
}

/** The value lines and their figures, and the times under the plot. */
export function axisShapes(chart, ticks, scale, area, words = countWords) {
    return [
        ...ticks.flatMap((value) => [
            { el: 'line', attrs: { class: 'stats-rule', x1: area.left, x2: area.left + area.width, y1: f(scale.y(value)), y2: f(scale.y(value)) } },
            { el: 'text', attrs: { x: area.left - FIGURE_GAP, y: f(scale.y(value) + 4), 'text-anchor': 'end' }, text: words(value) },
        ]),
        ...timeShapes(chart, scale, area.top + area.height),
    ];
}

/** Where a chart's bands and values stand in a drawing of this size: the same bands across for every chart as wide. */
export function layout(chart, { width, height }, ticks = valueTicks(chart.most)) {
    const area = { left: ROOM.left, right: ROOM.right, top: ROOM.top, width: Math.max(1, width - ROOM.left - ROOM.right), height: height - ROOM.top - ROOM.bottom };

    return { area, ticks, scale: chartScale(chart.shown ?? chart.buckets.length, ticks.at(-1), area, chart.lead) };
}

/** The marks of a chart whose first or last bucket is only partly in view, cut off at the plot's sides. */
function cutShapes(marks, { left, width }, height) {
    return [
        { el: 'defs', attrs: {}, children: [{ el: 'clipPath', attrs: { id: 'stats-cut' }, children: [{ el: 'rect', attrs: { x: left, y: 0, width, height } }] }] },
        { el: 'g', attrs: { 'clip-path': 'url(#stats-cut)' }, children: marks },
    ];
}

/**
 * The main chart as shapes, back to front: the rules, the agents that worked as pale bars, the dust sheets, and the two
 * lines — agents working solid over a soft fill, helpers dotted, so that neither is told by its colour alone.
 *
 * @param {object} chart `stats-model.js`'s `mainChart()`; the timeline's also says how many buckets it shows (`shown`), how far
 *        into its own the first of them is (`lead`), and the number of its own first
 * @param {{width: number, height: number}} size the drawing's, in CSS pixels
 * @returns {Array<object>} `wire/svg-shape.js`'s shapes
 */
export function chartShapes(chart, size) {
    const { area, ticks, scale } = layout(chart, size);
    const foot = area.top + area.height;
    const working = lineOf(chart.buckets, 'working', scale);
    const marks = [
        ...workedShapes(chart.buckets, scale, foot),
        ...chart.sheets.flatMap((sheet) => sheetShapes(sheet, scale, area)),
        ...fillShapes(working, foot),
        ...lineShapes(lineOf(chart.buckets, 'helpers', scale), 'helpers'),
        ...lineShapes(working, 'working'),
    ];
    const whole = (chart.lead ?? 0) === 0 && (chart.shown ?? chart.buckets.length) === chart.buckets.length;

    return [hatch('stats-dust'), ...axisShapes(chart, ticks, scale, area), ...(whole ? marks : cutShapes(marks, area, size.height))];
}

/** A band of a scale as the box a ring goes round, from `top` down. */
export const bandBox = (scale, top, height) => (i) => ({ x: f(scale.left(i)), y: top, width: f(scale.band), height });

/** A bar's box in a chart whose plot is `area`: the plot's height and a little over it. */
export const barBox = (scale, { top, height }) => bandBox(scale, top - 4, height + 4);

/**
 * The painter of the main chart's `<svg>`. `paint(chart, size)` draws a chart; `mark(i)` rings a bucket, or none for `null`;
 * `at(x)` is the bucket at a distance across the drawing, `share(x)` how much of the plot's width that is, and `middle(i)`
 * how far across a bucket's middle stands. `follow` is the canvas's own.
 */
export function chartPainter(svg) {
    const canvas = chartCanvas(svg);
    let held = null;

    return {
        paint(chart, size) {
            held = layout(chart, size);
            canvas.draw({ ...size, name: chart.name, shapes: chartShapes(chart, size) });
        },
        mark: (i) => canvas.mark(i === null ? null : barBox(held.scale, held.area)(i)),
        follow: canvas.follow,
        at: (x) => held.scale.at(x),
        share: (x) => held.scale.share(x),
        middle: (i) => held.scale.middle(i),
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

/** A button that says `name`, and what a press on it does. */
export function pressButton(doc, name, press) {
    const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

    button.addEventListener('click', press);

    return button;
}

/** An agent's `<img>` before it has a picture. Its name stands beside it, so it has no words of its own. */
export const blankFace = (doc) => Object.assign(doc.createElement('img'), { className: 'stats-face', alt: '' });

/** An agent's picture into its `<img>`. One with no picture keeps the face's place, so the names stay in line. */
export function wearFace(face, picture) {
    face.classList.toggle('blank', picture === null);

    if (picture !== null && face.src !== picture) {
        face.src = picture;
    }
}

/**
 * A list whose items are kept by their row's `key` from one paint to the next, so that the keyboard stays on the one it is on.
 *
 * @param {Element} list
 * @param {function(string): {item: Element}} made an item for a key, and the parts of it that are written
 * @param {function(object, object): void} write a row into its item's parts
 * @returns {function(Array<object>): void} takes the rows, in the order they stand
 */
export function keptList(list, made, write) {
    const held = new Map();

    return (rows) => arrange(list, rows.map((row) => {
        const parts = held.get(row.key) ?? held.set(row.key, made(row.key)).get(row.key);

        write(parts, row);

        return parts.item;
    }));
}

/**
 * The filter's list of agents, each a tick box with its face and its name.
 *
 * @param {Element} list
 * @param {function(string, boolean): void} choose told the agent ticked or unticked
 * @returns {function(Array<object>, function(object): (string|null)): void} takes `filterRows()`' rows and an agent's picture
 */
export function agentList(list, choose) {
    const doc = list.ownerDocument;

    function made(key) {
        const [item, label, tick, name] = ['li', 'label', 'input', 'span'].map((el) => doc.createElement(el));
        const face = blankFace(doc);

        tick.type = 'checkbox';
        tick.addEventListener('change', () => choose(key, tick.checked));
        label.append(tick, face, name);
        item.append(label);

        return { item, tick, face, name };
    }

    const paint = keptList(list, made, ({ tick, face, name }, { row, picture }) => {
        tick.checked = row.chosen;
        sayIn(name, row.name);
        wearFace(face, picture);
    });

    return (rows, pictureOf) => paint(rows.map((row) => ({ key: row.key, row, picture: pictureOf(row) })));
}
