/**
 * THE STATS PAGE's ARITHMETIC — `docs/design/plan-16028-stats.md` § 10.8: which stretch of time a page's address asks for,
 * how the step buttons, the range shortcuts, the arrows, a pan and a zoom move it, and where a bucket or a value stands on a
 * chart. Pure: no document, no clock of its own.
 */

import { wireMs } from '../wire/duration.js';
import { wireAt } from '../wire/clock.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/**
 * The time steps, finest first. `ms` is a bucket's length — a month's is the average one, used to size a view and never to
 * place a bucket, which is the server's. `longest` is the longest range one request may ask for (§ 9.3), in days: for the week
 * and the month that is 5 years and 10, at the fewest days so long a stretch has before 2100.
 */
export const STEPS = Object.freeze([
    { key: '5m', name: '5 min', ms: 5 * MINUTE, longest: 7 },
    { key: '1h', name: '1 hour', ms: HOUR, longest: 92 },
    { key: '1d', name: '1 day', ms: DAY, longest: 800 },
    { key: '1w', name: '1 week', ms: 7 * DAY, longest: 1826 },
    { key: '1mo', name: '1 month', ms: 365.25 / 12 * DAY, longest: 3652 },
]);

/** The range shortcuts, each with the step it is read at when the step in use would draw too few bars or too many. */
export const RANGES = Object.freeze([
    { key: '24h', name: '24 hours', ms: DAY, step: '1h' },
    { key: '7d', name: '7 days', ms: 7 * DAY, step: '1h' },
    { key: '30d', name: '30 days', ms: 30 * DAY, step: '1d' },
    { key: '12mo', name: '12 months', ms: 365 * DAY, step: '1w' },
]);

/** How many buckets a view a button makes holds (§ 10.3), and the fewest a range shortcut keeps the step for. */
export const FEWEST = 24;
export const MOST = 300;
const WORTH_KEEPING = 7;

export const stepOf = (key) => STEPS.find((step) => step.key === key);

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

/** The end of the newest bucket there is: the five minutes or the hour now running, and the hour for a longer step. */
export function presentEnd(step, now) {
    const unit = Math.min(stepOf(step).ms, HOUR);

    return Math.ceil(now / unit) * unit;
}

/** A view of `length` ending at `to`, or at the present where that is earlier. */
function ending(step, to, length, now, agents) {
    const end = Math.min(to, presentEnd(step, now));

    return { step, from: end - length, to: end, agents };
}

/** One shortcut's range, up to the present. The step stays where it draws a readable number of bars over it. */
export function rangeView({ step, agents }, key, now) {
    const range = RANGES.find((each) => each.key === key);
    const bars = range.ms / stepOf(step).ms;

    return ending(bars >= WORTH_KEEPING && bars <= MOST ? step : range.step, Infinity, range.ms, now, agents);
}

/** Which shortcut a view is, or `null`: its length, ending at the present. */
export function rangeOf({ step, from, to }, now) {
    return to === presentEnd(step, now) ? RANGES.find(({ ms }) => ms === to - from)?.key ?? null : null;
}

/** The page as first opened: the last 24 hours by the hour, every agent. */
export const firstView = (now) => rangeView({ step: '1h', agents: null }, '24h', now);

/** The same moment at another step: the middle of the view stays, and its length is what that step can show. */
export function stepView({ from, to, agents }, key, now) {
    const { ms, longest } = stepOf(key);
    const unit = Math.min(ms, HOUR);
    const length = Math.ceil(clamp(to - from, FEWEST * ms, Math.min(MOST * ms, longest * DAY)) / unit) * unit;

    return ending(key, Math.round(((from + to) / 2 + length / 2) / unit) * unit, length, now, agents);
}

/** One screen earlier (`-1`) or later (`1`), and no later than the present. */
export function movedView({ step, from, to, agents }, screens, now) {
    return ending(step, to + screens * (to - from), to - from, now, agents);
}

/** The same length of time, starting at `from`. */
export function viewFrom({ step, from, to, agents }, start, now) {
    return ending(step, start + to - from, to - from, now, agents);
}

/** The finest step after a view's own that one request may cover its range with, or `null` when there is none. */
export function coarserStep({ step, from, to }) {
    const later = STEPS.slice(STEPS.findIndex(({ key }) => key === step) + 1);

    return later.find(({ longest }) => to - from <= longest * DAY)?.key ?? null;
}

/** One bucket at the next finer step, the running one up to the present, or `null` at the finest step. */
export function finerView({ start, end }, step, agents, now) {
    const finer = neighbourStep(step, -1);

    return finer === null ? null : { step: finer, from: start, to: Math.min(end, presentEnd(finer, now)), agents };
}

/** The step one finer (`-1`) or one coarser (`1`), or `null` past either end. */
export const neighbourStep = (key, by) => STEPS[STEPS.findIndex((step) => step.key === key) + by]?.key ?? null;

/** The most buckets a zoom shows at a step: `MOST`, or as many as one request may ask for where that is fewer. */
export function mostShown(key) {
    const { ms, longest } = stepOf(key);

    return Math.min(MOST, Math.floor(longest * DAY / ms));
}

/**
 * A window is the stretch of buckets a chart shows: the number of its first (`stats-held.js`) and how many, either with a
 * fraction while it is being moved. `limit` is the number after the newest bucket there is, which no window passes.
 */
const within = ({ first, count }, limit) => ({ first: Math.min(first, limit - count), count });

/** The window moved by `by` buckets, later for a positive one. */
export const panned = ({ first, count }, by, limit) => within({ first: first + by, count }, limit);

/**
 * The window `factor` times as many buckets wide, with what stands at `share` of its width still there. It holds between
 * `FEWEST` and `mostShown()` buckets; one a button made with fewer, or more, is zoomed only towards those.
 */
export function zoomed({ first, count }, share, factor, step, limit) {
    const next = clamp(count * factor, Math.min(FEWEST, count), Math.max(mostShown(step), count));

    return within({ first: first + share * (count - next), count: next }, limit);
}

/** The window at rest: whole buckets. */
export function rested({ first, count }, limit) {
    return within({ first: Math.round(first), count: Math.round(count) }, limit);
}

/** The step to offer a zoom that has come to its end — one finer going in, one coarser going out — or `null`. */
export function stepOffered({ count }, factor, step) {
    if (factor < 1) {
        return count <= FEWEST ? neighbourStep(step, -1) : null;
    }

    return count >= mostShown(step) ? neighbourStep(step, 1) : null;
}

/**
 * The view a page's address asks for. `agents` is `null` for every agent, and an empty list for none. An address that
 * names no step, or no stretch of time that has begun, is the first view.
 *
 * @param {string} search the address's query, `?` included
 * @param {number} now ms since the epoch
 */
export function viewOf(search, now) {
    const given = Object.fromEntries(new URLSearchParams(search));
    const { step } = given;
    const [from, to] = [given.from, given.to].map((at) => wireMs(at ?? null));
    const agents = given.agents?.split(',').filter((key) => key !== '') ?? null;

    if (stepOf(step) === undefined || from === null || to === null || from >= Math.min(to, presentEnd(step, now))) {
        return { ...firstView(now), agents };
    }

    return { step, from, to: Math.min(to, presentEnd(step, now)), agents };
}

/** A view as the page's address writes it. */
export function searchOf({ step, from, to, agents }) {
    const query = new URLSearchParams({ step, from: wireAt(from), to: wireAt(to) });

    if (agents !== null) {
        query.set('agents', agents.join(','));
    }

    // A comma and a colon stand for themselves in a query, and an address is read by people.
    return `?${String(query).replaceAll('%2C', ',').replaceAll('%3A', ':')}`;
}

/** The value axis: whole numbers from 0 to a round one at or over `max`, five steps at most. */
export function valueTicks(max) {
    const rough = Math.max(max, 1) / 5;
    const power = 10 ** Math.floor(Math.log10(rough));
    const unit = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough));

    return Array.from({ length: Math.ceil(Math.max(max, 1) / unit) + 1 }, (_, i) => i * unit);
}

/** How many buckets apart the time labels may stand, by step: a round number of minutes or hours inside a day. */
const STRIDES = { '5m': [1, 2, 3, 6, 12, 24, 36, 72, 144, 288], '1h': [1, 2, 3, 4, 6, 12, 24] };

/**
 * Which buckets carry a label under a chart, none closer than `apart` buckets. Inside a day they stand on round times of
 * the viewer's own day; past a day apart, on its midnights.
 *
 * @param {Array<{minutes: number|null}>} buckets each bucket's start as minutes into the viewer's day, for the steps
 *        shorter than a day
 * @param {string} step
 * @param {number} apart
 * @param {number} number the first bucket's own (`stats-held.js`): the labels are counted by it, so that each stays on its
 *        bucket while the chart is panned
 * @returns {Array<number>} indexes into `buckets`
 */
export function timeTicks(buckets, step, apart, number = 0) {
    const strides = STRIDES[step];

    if (strides === undefined) {
        const every = Math.max(1, Math.ceil(apart));

        return buckets.map((_, i) => i).filter((i) => (number + i) % every === 0);
    }

    const stride = strides.find((n) => n >= apart) ?? strides.at(-1);
    const size = stepOf(step).ms / MINUTE;
    const round = buckets.map((_, i) => i).filter((i) => Math.floor(buckets[i].minutes / size) % stride === 0);
    const every = Math.max(1, Math.ceil(apart / stride));

    return round.filter((i) => Math.floor((number + i) / stride) % every === 0);
}

/**
 * A chart's own scales: `count` equal bands across `area`, the first of them `lead` buckets into the chart's own, and values
 * from its foot to `top`. `area.right` is the room the drawing leaves to the right of the area, where that is not the room
 * to its left.
 */
export function chartScale(count, top, area, lead = 0) {
    const band = area.width / count;
    const width = area.left + area.width + (area.right ?? area.left);

    return {
        band,
        left: (i) => area.left + (i - lead) * band,
        middle: (i) => area.left + (i - lead + 0.5) * band,
        y: (value) => area.top + area.height * (1 - value / top),
        /** The bucket at a distance across the drawing, or `null` outside the bands. */
        at: (x) => (x < area.left || x >= area.left + area.width ? null : Math.floor(Math.min((x - area.left) / band, count - 1e-6) + lead)),
        /** How far across the plot a distance across the drawing is, as a share of its width. */
        share: (x) => (x - area.left) / area.width,
        /** The nearest place to `x` from which what reaches `half` to each side stays in the drawing. */
        inside: (x, half) => clamp(x, half, width - half),
    };
}
