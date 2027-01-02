/**
 * THE STATS PAGE's HELD BUCKETS — `docs/design/plan-16028-stats.md` § 10.8: the buckets the page has been given for one step
 * and one choice of agents, kept as the server answered them, so that a pan or a zoom draws at once and only what comes
 * into view is asked for. Pure: no document, no clock of its own.
 *
 * ⛔ A BUCKET IS NAMED BY ITS NUMBER, counted from 0 at the first bucket of the answer the hold began with, and a number
 * never moves: buckets put in front of it are −1, −2 and so on. The window a chart shows is two numbers, and buckets that
 * arrive while a finger is down leave it where it is.
 */

import { wireMs } from '../wire/duration.js';
import { stepOf } from './stats-scale.js';

/** The `why` of a sheet over buckets that are not held, whether or not a read is out for them. */
export const WAITING = 'waiting';

/** One answer's buckets, each with where it stands in time and its own figure of every measure. */
function cellsOf({ buckets, series: [{ values }] }) {
    return buckets.map((bucket, i) => {
        const start = wireMs(bucket.start);

        return { start, end: start + bucket.ms, bucket, values: Object.fromEntries(Object.entries(values).map(([measure, of]) => [measure, of[i]])) };
    });
}

/**
 * The hold one `by=total` answer begins. `collected` stays that answer's: what a bucket without figures is called is
 * judged by how far the collection had got when the hold began.
 */
export function heldOf(answer, agents) {
    return { step: answer.step, agents, collected: answer.collected, first: 0, cells: cellsOf(answer) };
}

/** The number after the last bucket held. */
export const endOf = ({ first, cells }) => first + cells.length;

/** The hold with a neighbouring answer's buckets put before or after its own, or as it is where the two do not touch. */
export function joined(held, answer) {
    const more = cellsOf(answer);
    const [start, end] = [held.cells[0].start, held.cells.at(-1).end];
    const before = more.filter((cell) => cell.start < start);
    const after = more.filter((cell) => cell.start >= end);

    return {
        ...held,
        first: before.at(-1)?.end === start ? held.first - before.length : held.first,
        cells: [...(before.at(-1)?.end === start ? before : []), ...held.cells, ...(after[0]?.start === end ? after : [])],
    };
}

/** The hold with nothing farther than two screens from the window, so that a long pan does not grow it without end. */
export function trimmed(held, { first, count }) {
    const from = Math.max(held.first, Math.floor(first - 2 * count));
    const to = Math.min(endOf(held), Math.ceil(first + 3 * count));

    return from < to ? { ...held, first: from, cells: held.cells.slice(from - held.first, to - held.first) } : held;
}

/** The buckets numbered `from` up to `to`, as one answer of the server's. */
export function answerOf(held, from, to) {
    const cells = held.cells.slice(from - held.first, to - held.first);

    return {
        step: held.step,
        collected: held.collected,
        buckets: cells.map(({ bucket }) => bucket),
        series: [{ key: 'total', values: Object.fromEntries(Object.keys(cells[0].values).map((measure) => [measure, cells.map(({ values }) => values[measure])])) }],
    };
}

/** When the bucket numbered `number` begins, a fraction being that far into it; past what is held, by the step's length. */
export function timeAt(held, number) {
    const { ms } = stepOf(held.step);
    const [at, last] = [number - held.first, held.cells.length];

    if (at < 0 || at >= last) {
        return Math.round(at < 0 ? held.cells[0].start + at * ms : held.cells.at(-1).end + (at - last) * ms);
    }

    const { start, end } = held.cells[Math.floor(at)];

    return Math.round(start + (at - Math.floor(at)) * (end - start));
}

/** The number at an instant, its fraction being how far into the bucket the instant is: `timeAt()` read the other way. */
export function numberAt(held, time) {
    const { ms } = stepOf(held.step);
    const [start, end] = [held.cells[0].start, held.cells.at(-1).end];

    if (time < start || time >= end) {
        return time < start ? held.first + (time - start) / ms : endOf(held) + (time - end) / ms;
    }

    const i = held.cells.findIndex((cell) => time < cell.end);
    const cell = held.cells[i];

    return held.first + i + (time - cell.start) / (cell.end - cell.start);
}
