/**
 * THE OTHER CHARTS' DRAWING — `docs/design/plan-16028-stats.md` §§ 10.5–10.7: a stacked chart and a panel of lanes as shapes,
 * decided from their models, and the card any of the page's smaller charts stands in. The colours and the patterns' looks
 * are the sheet's (`.stats-panel`); the dust sheets, the axes and the bands are the main chart's, `stats-view.js`.
 *
 * A drawing is `{height, shapes, at, box}`: `at(x, y)` is what stands under a point, and `box(i)` where the ring round it goes.
 */

import { sayIn } from '../wire/page-element.js';
import { svgShape } from '../wire/svg-shape.js';
import { chartScale } from './stats-scale.js';
import { axisShapes, f, hatch, layout, sheetShapes, timeShapes } from './stats-view.js';

const STACK_HEIGHT = 210;

/** The marks each state's fill carries over its ground, so that no state is told by its colour alone: a tile of 8 pixels. */
const MARKS = {
    working: [],
    idle: [{ el: 'circle', attrs: { cx: 4, cy: 4, r: 1.6 } }],
    blocked: [{ el: 'path', attrs: { d: 'M0 8 L8 0 M-2 2 L2 -2 M6 10 L10 6' } }],
    stalled: [{ el: 'path', attrs: { d: 'M0 8 L8 0 M0 0 L8 8' } }],
    unsure: [{ el: 'path', attrs: { d: 'M0 4 L8 4' } }],
    away: [],
};

/** The states' fills, once in the page: the chart's bars and its legend are both painted with them. */
export const STATE_FILLS = {
    el: 'defs',
    attrs: {},
    children: Object.entries(MARKS).map(([key, marks]) => ({
        el: 'pattern',
        attrs: { id: `stats-state-${key}`, class: `stats-state ${key}`, width: 8, height: 8, patternUnits: 'userSpaceOnUse' },
        children: [{ el: 'rect', attrs: { width: 8, height: 8 } }, ...marks],
    })),
};

/** The room between two bars, a bar's round corners, and its outline, at this width of band: narrow bars stand side by side. */
const barOf = ({ band }) => (band < 8 ? { gap: 0, rx: 0, outline: 0 } : { gap: Math.min(3, band * 0.12), rx: f(Math.min(4, band / 4)), outline: 1 });

/** A ring round a band, the whole height of the drawing's bars. */
const bandBox = (scale, top, height) => (i) => ({ x: f(scale.left(i)), y: top, width: f(scale.band), height });

/** One stacked bar a bucket, the lanes from the foot up in the order the legend lists them. */
export function stackDrawing(chart, width) {
    const ticks = chart.unit === 'share' ? [0, 0.5, 1] : undefined;
    const { area, ticks: values, scale } = layout(chart, { width, height: STACK_HEIGHT }, ticks);
    const { gap, rx, outline } = barOf(scale);
    const bars = chart.buckets.flatMap(({ partial }, i) => {
        let below = 0;

        return chart.lanes.filter(({ values: figures }) => figures[i] > 0).map(({ key, values: figures }) => {
            const [foot, top] = [scale.y(below), scale.y(below + figures[i])];

            below += figures[i];

            return { el: 'rect', attrs: { class: `stats-stack${partial ? ' partial' : ''}`, x: f(scale.left(i) + gap), y: f(top), width: f(scale.band - 2 * gap), height: f(foot - top), rx, 'stroke-width': outline, fill: `url(#stats-state-${key})` } };
        });
    });

    return {
        height: STACK_HEIGHT,
        shapes: [
            hatch('stats-dust-states'),
            STATE_FILLS,
            ...axisShapes(chart, values, scale, area, chart.unit === 'share' ? (value) => String(value * 100) : undefined),
            ...chart.sheets.flatMap((sheet) => sheetShapes(sheet, scale, area, 'stats-dust-states')),
            ...bars,
        ],
        at: scale.at,
        box: bandBox(scale, area.top - 4, area.height + 4),
    };
}

/** A lane: the line that names it, its bars, and the room after it; and the room at the sides and for the times. */
const LANE = { head: 20, bars: 34, after: 12 };
const SIDE = 18;
const FOOT = 24;

/** The room one letter of a lane's words takes. */
const LETTER = 7.5;

/**
 * One lane under another over the same buckets, each with its name and its figure for the whole range over its left end and
 * its tallest bar's over its right, where there is room for both.
 *
 * @param {object} chart a panel of `stats-measures.js`
 * @param {number} width
 * @param {string} dust its dust sheets' hatching, a name of its own in the page
 */
export function laneDrawing(chart, width, dust) {
    const each = LANE.head + LANE.bars + LANE.after;
    const height = chart.lanes.length * each + FOOT;
    const inside = { left: SIDE, width: Math.max(1, width - 2 * SIDE) };
    const across = chartScale(chart.buckets.length, 1, { ...inside, top: 0, height: 0 });
    const { gap, rx } = barOf(across);
    const lanes = chart.lanes.flatMap(({ name, values, whole, most, peak }, at) => {
        const area = { ...inside, top: at * each + LANE.head, height: LANE.bars };
        const scale = chartScale(chart.buckets.length, most || 1, area);
        const foot = area.top + area.height;
        const said = `${name}: ${whole}`;

        return [
            { el: 'text', attrs: { class: 'stats-lane', x: SIDE, y: area.top - 6 }, text: said },
            ...peak === null || (said.length + peak.length + 8) * LETTER > inside.width ? [] : [{ el: 'text', attrs: { x: SIDE + inside.width, y: area.top - 6, 'text-anchor': 'end' }, text: `up to ${peak}` }],
            // The first lane's sheets say why for them all.
            ...chart.sheets.flatMap((sheet) => sheetShapes(sheet, scale, area, dust).slice(0, at === 0 ? 2 : 1)),
            { el: 'line', attrs: { class: 'stats-rule', x1: SIDE, x2: SIDE + inside.width, y1: foot, y2: foot } },
            ...values.flatMap((value, i) => {
                // A bar too short to see is still a bar: what is there is never drawn as nothing.
                const tall = Math.max(1.5, foot - scale.y(value));

                return value > 0
                    ? [{ el: 'rect', attrs: { class: `stats-bar${chart.buckets[i].partial ? ' partial' : ''}`, x: f(scale.left(i) + gap), y: f(foot - tall), width: f(scale.band - 2 * gap), height: f(tall), rx } }]
                    : [];
            }),
        ];
    });

    return {
        height,
        shapes: [hatch(dust), ...lanes, ...timeShapes(chart, across, height - FOOT - LANE.after + 6)],
        at: across.at,
        box: bandBox(across, 0, height - FOOT),
    };
}

/** The headline tiles into their list. */
export function paintTiles(list, tiles) {
    const doc = list.ownerDocument;

    list.replaceChildren(...tiles.map((tile) => {
        const item = doc.createElement('li');

        item.append(...[['strong', 'value'], ['span', 'name'], ['small', 'more']].map(([el, part]) => Object.assign(doc.createElement(el), { textContent: tile[part] })));

        return item;
    }));
}

/** The legend of a stacked chart: each state's own fill, its name, and its share of the range. */
function legendOf(doc, { lanes }) {
    const entries = lanes.map(({ key, name, whole }) => {
        const item = Object.assign(doc.createElement('li'), { className: 'state' });

        item.append(
            svgShape(doc, { el: 'svg', attrs: { class: 'stats-swatch', width: 22, height: 12, 'aria-hidden': 'true' }, children: [{ el: 'rect', attrs: { class: 'stats-stack', width: 22, height: 12, rx: 3, fill: `url(#stats-state-${key})` } }] }),
            Object.assign(doc.createElement('span'), { textContent: `${name} ${whole}` }),
        );

        return item;
    });

    return [...entries, Object.assign(doc.createElement('li'), { className: 'sheet', textContent: 'not collected' })];
}

function paintTable(table, { heads, rows }) {
    const doc = table.ownerDocument;
    const cell = (el, text, scope) => {
        const made = Object.assign(doc.createElement(el), { textContent: text });

        if (scope !== undefined) {
            made.setAttribute('scope', scope);
        }

        return made;
    };
    const row = (cells) => {
        const made = doc.createElement('tr');

        made.append(...cells);

        return made;
    };
    const [head, body] = ['thead', 'tbody'].map((el) => doc.createElement(el));

    head.append(row(heads.map((text) => cell('th', text, 'col'))));
    body.append(...rows.map(([first, ...others]) => row([cell('th', first, 'row'), ...others.map((text) => cell('td', text))])));
    table.replaceChildren(head, body);
}

/** A chart's card, empty and put in `box`, and the parts of it that are written. */
function cardParts(box, title) {
    const doc = box.ownerDocument;
    const make = (el, className = '') => Object.assign(doc.createElement(el), { className });
    const section = make('section', 'stats-card stats-panel');
    const [said, trouble, drawn, reading, legend, plot, held, sheet] = [
        make('p', 'stats-said'), make('p', 'stats-trouble'), make('div'), make('p', 'stats-readout'), make('ul', 'stats-legend'), make('div', 'stats-plot'),
        make('details', 'stats-table'), make('table'),
    ];
    const retry = Object.assign(make('button'), { type: 'button', textContent: 'retry' });
    const svg = svgShape(doc, { el: 'svg', attrs: { class: 'stats-chart', role: 'img' } });
    const ring = svgShape(doc, { el: 'rect', attrs: { class: 'stats-ring', rx: 6 } });
    const scroll = make('div', 'stats-table-box');

    trouble.setAttribute('role', 'status');
    section.setAttribute('aria-label', title);
    sheet.setAttribute('aria-label', title);
    plot.append(svg);
    scroll.append(sheet);
    held.append(Object.assign(make('summary'), { textContent: 'Show as a table' }), scroll);
    drawn.append(reading, legend, plot, held);
    section.append(Object.assign(make('h2'), { textContent: title }), said, trouble, retry, drawn);
    [trouble, retry, drawn].forEach((node) => { node.hidden = true; });
    box.append(section);

    return { said, trouble, retry, drawn, reading, legend, plot, sheet, svg, ring };
}

/**
 * The card of one chart, built into `box`: its heading, the line that says what its figures are, its readout, its legend, its
 * drawing and its table.
 *
 * @param {Element} box what holds it
 * @param {Window} window
 * @param {string} title
 * @param {{draw: function(object, number): object, readout: function(object, number|null): string, table: function(object): object}} kind
 *        what its models are drawn, read out and written down by
 */
export function chartPanel(box, window, title, { draw, readout, table }) {
    const { said, trouble, retry, drawn, reading, legend, plot, sheet, svg, ring } = cardParts(box, title);
    let chart = null;
    let drawing = null;
    let again = null;
    /** What is under the pointer or was last tapped, or `null`. */
    let pointed = null;

    function readOut() {
        sayIn(reading, readout(chart, pointed));
        ring.setAttribute('visibility', pointed === null ? 'hidden' : 'visible');

        for (const [name, value] of Object.entries(pointed === null ? {} : drawing.box(pointed))) {
            ring.setAttribute(name, String(value));
        }
    }

    function redraw() {
        if (drawn.hidden) {
            return;
        }

        const width = plot.clientWidth;

        drawing = draw(chart, width);
        svg.setAttribute('viewBox', `0 0 ${width} ${drawing.height}`);
        svg.setAttribute('height', String(drawing.height));
        svg.setAttribute('aria-label', chart.name);
        svg.replaceChildren(...drawing.shapes.map((shape) => svgShape(box.ownerDocument, shape)), ring);
        readOut();
    }

    function point(event) {
        const { left, top } = svg.getBoundingClientRect();
        const at = event === null ? null : drawing.at(event.clientX - left, event.clientY - top);

        if (at !== pointed) {
            pointed = at;
            readOut();
        }
    }

    svg.addEventListener('pointermove', point);
    svg.addEventListener('pointerdown', point);
    // A finger leaves the moment it lifts, and what it tapped is still being read.
    svg.addEventListener('pointerleave', ({ pointerType }) => (pointerType === 'touch' ? undefined : point(null)));
    retry.addEventListener('click', () => again());
    new window.ResizeObserver(redraw).observe(plot);

    return {
        paint(next) {
            chart = next;
            pointed = null;
            sayIn(said, next.none ?? next.said);
            sayIn(trouble, null);
            retry.hidden = true;
            drawn.hidden = next.none !== null;
            drawn.classList.remove('dimmed');

            if (next.none === null) {
                legend.replaceChildren(...next.unit === undefined ? [] : legendOf(box.ownerDocument, next));
                paintTable(sheet, table(next));
                redraw();
            }
        },
        /** What stands is of another view than the page's, until its own answer comes. */
        dim: () => drawn.classList.add('dimmed'),
        trouble(ask) {
            again = ask;
            sayIn(trouble, 'This chart could not be loaded.');
            retry.hidden = false;

            if (drawn.hidden) {
                sayIn(said, null);
            }
        },
    };
}
