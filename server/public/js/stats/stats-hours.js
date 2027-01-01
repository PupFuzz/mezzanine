/**
 * HOURS OF THE DAY — `docs/design/plan-16028-stats.md` § 10.2: the agents working on average at each hour of each weekday of
 * the viewer's own week, out of the hourly series. Its reading, its shapes and its table. Pure: no document, no clock of
 * its own.
 */

import { calendarParts } from '../wire/clock.js';
import { wireMs } from '../wire/duration.js';
import { NOT_COLLECTED } from './stats-measures.js';
import { countWords, rangeWords } from './stats-model.js';
import { stepOf } from './stats-scale.js';
import { f, hatch } from './stats-view.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
const DAY = 86_400_000;

/** The hourly step reaches back this far in one read (§ 9.3). */
const LONGEST = stepOf('1h').longest;

/** The view the grid is read over: the page's own range by the hour, or its last days where that is too long a read. */
export function hoursView({ from, to, agents }) {
    return { step: '1h', from: Math.max(from, to - LONGEST * DAY), to, agents };
}

/**
 * The grid. A square's figure is the time agents worked in its hour over the time that was collected of it, however many
 * weeks the range holds; `null` where none of it was collected. An hour the range does not reach has no `collected`.
 *
 * @param {object} answer § 9.2's response at the hourly step, `by=total`
 * @param {{from: number, to: number}} view the page's own
 */
export function hoursGrid(answer, view, zone) {
    const cells = DAYS.flatMap((day) => HOURS.map((hour) => ({ when: `${day}, ${hour}:00 – ${HOURS[(Number(hour) + 1) % 24]}:00`, worked: 0, collected: null })));
    const { working_ms: working } = answer.series[0].values;

    answer.buckets.forEach(({ start, collected_ms: collected }, i) => {
        const { weekday, hour } = calendarParts(wireMs(start), zone);
        const cell = cells[DAYS.indexOf(weekday) * 24 + Number(hour)];

        cell.worked += working[i] ?? 0;
        cell.collected = (cell.collected ?? 0) + collected;
    });

    const asked = hoursView(view);
    const read = cells.map(({ when, worked, collected }) => ({ when, collected, value: collected > 0 ? worked / collected : null }));

    return {
        title: 'Hours of the day',
        name: `Hours of the day, ${rangeWords(asked, zone)}`,
        said: `Agents working on average, by the hour of your week. A bigger, darker square is more.${asked.from > view.from ? ` Last ${LONGEST} days of this range.` : ''}`,
        cells: read,
        most: Math.max(0, ...read.map(({ value }) => value ?? 0)),
        none: read.some(({ value }) => value !== null) ? null : NOT_COLLECTED,
    };
}

function cellWords({ value, collected }) {
    if (collected === null) {
        return 'not in this range';
    }

    return value === null ? 'not collected' : countWords(value);
}

/** The place of the busiest hour of the week. */
export const busiest = ({ cells, most }) => cells.findIndex(({ value }) => value === most);

/** One square in words, or the busiest hour of the week for `null`. */
export function hoursReadout(grid, at) {
    const cell = grid.cells[at ?? busiest(grid)];

    return `${at === null ? 'Busiest: ' : ''}${cell.when} · ${cellWords(cell)}${cell.value === null ? '' : ' working on average'}`;
}

/** The grid's table: a row for each hour, a column for each day. */
export function hoursTable({ cells }) {
    return {
        heads: ['Hour', ...DAYS],
        rows: HOURS.map((hour, i) => [`${hour}:00`, ...DAYS.map((_, day) => cellWords(cells[day * 24 + i]))]),
    };
}

/**
 * The room for the days' names and, under the grid, the hours; the largest a square's place gets, and
 * the least height of a day's row, which holds its name; in CSS pixels.
 */
const ROOM = { left: 34, bottom: 22 };
const LARGEST = 30;
const ROW = 18;

/** The grid at a width: its shapes, its height, the square under a point, and where a square stands. */
export function hoursDrawing({ cells, most }, width) {
    const size = Math.max(1, Math.min(LARGEST, (width - ROOM.left) / 24));
    const row = Math.max(ROW, size);
    const box = (i) => ({ x: f(ROOM.left + (i % 24) * size), y: f(Math.floor(i / 24) * row), width: f(size), height: f(row) });
    const square = ({ value, collected }, i) => {
        if (collected === null) {
            return [];
        }

        const share = value === null ? 1 : value / (most || 1);
        const side = size * (0.2 + 0.7 * Math.sqrt(share));
        const { x, y } = box(i);
        const look = value === null ? { class: 'stats-sheet', fill: 'url(#stats-dust-hours)' } : { class: 'stats-hour', 'fill-opacity': f(0.4 + 0.6 * share) };

        return [{ el: 'rect', attrs: { ...look, x: f(x + (size - side) / 2), y: f(y + (row - side) / 2), width: f(side), height: f(side), rx: f(side / 4) } }];
    };
    const height = Math.ceil(row * 7 + ROOM.bottom);

    return {
        height,
        shapes: [
            hatch('stats-dust-hours'),
            ...DAYS.map((day, i) => ({ el: 'text', attrs: { x: ROOM.left - 6, y: f((i + 0.5) * row + 4), 'text-anchor': 'end' }, text: day })),
            ...[0, 6, 12, 18].map((hour) => ({ el: 'text', attrs: { x: f(ROOM.left + hour * size), y: height - 6 }, text: `${HOURS[hour]}:00` })),
            ...cells.flatMap(square),
        ],
        at(x, y) {
            const [column, day] = [Math.floor((x - ROOM.left) / size), Math.floor(y / row)];

            return column >= 0 && column < 24 && day >= 0 && day < 7 ? day * 24 + column : null;
        },
        box,
    };
}
