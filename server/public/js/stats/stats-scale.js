/**
 * THE STATS PAGE's ARITHMETIC — `docs/design/plan-16028-stats.md` § 10.8: which stretch of time a page's address asks for,
 * how the step buttons, the range shortcuts and the arrows move it, and where a bucket or a value stands on a chart. Pure:
 * no document, no clock of its own.
 */

import { wireMs } from '../wire/duration.js';
import { wireAt } from '../wire/clock.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The time steps, finest first. `ms` is a bucket's length — a month's is the average one, used to size a view and never to
 * place a bucket, which is the server's. `longest` is the longest range one request may ask for (§ 9.3), in days: the
 * shortest that many years can be.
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

/**
 * The view a page's address asks for. `agents` is `null` for every agent, and an empty list for none. An address that
 * names no step, or no stretch of time that has begun, is the first view.
 *
 * @param {string} search the address's query, `?` included
 * @param {number} now ms since the epoch
 */
export function viewOf(search, now) {
    const given = new URLSearchParams(search);
    const [step, from, to] = [given.get('step'), wireMs(given.get('from')), wireMs(given.get('to'))];
    const agents = given.has('agents') ? given.get('agents').split(',').filter((key) => key !== '') : null;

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
 * @returns {Array<number>} indexes into `buckets`
 */
export function timeTicks(buckets, step, apart) {
    const strides = STRIDES[step];

    if (strides === undefined) {
        const every = Math.max(1, Math.ceil(apart));

        return buckets.map((_, i) => i).filter((i) => i % every === 0);
    }

    const stride = strides.find((n) => n >= apart) ?? strides.at(-1);
    const size = stepOf(step).ms / MINUTE;
    const round = buckets.map((_, i) => i).filter((i) => Math.floor(buckets[i].minutes / size) % stride === 0);
    const every = Math.max(1, Math.ceil(apart / stride));

    return round.filter((_, i) => i % every === 0);
}

/** A chart's own scales: `count` equal bands across `area`, and values from its foot to `top`. */
export function chartScale(count, top, area) {
    const band = area.width / count;

    return {
        band,
        left: (i) => area.left + i * band,
        middle: (i) => area.left + (i + 0.5) * band,
        y: (value) => area.top + area.height * (1 - value / top),
        /** The bucket at a distance across the drawing, or `null` outside the bands. */
        at: (x) => (x < area.left || x >= area.left + area.width ? null : Math.min(count - 1, Math.floor((x - area.left) / band))),
    };
}
