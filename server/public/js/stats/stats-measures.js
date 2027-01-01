/**
 * WHAT THE OTHER CHARTS HOLD — `docs/design/plan-16028-stats.md` §§ 8, 10.2: the four headline tiles, *Where the time went*
 * and the *More* panels, out of the total the main chart is drawn from and the three breakdowns. Pure: no document, no
 * clock of its own.
 *
 * A panel is one `lane` for each measure over the main chart's own buckets, and its table and its readout are read from the
 * same lanes its marks are. `null` in a lane is a bucket with nothing to say: nothing was collected, or there is nothing
 * to divide by.
 *
 * Sums over a range are made here, in a JavaScript number: past 2^53 one is rounded by about one part in 10^16 (§ 9.2),
 * and no figure is shown to more than a few digits.
 */

import { API_ERROR_PHRASE } from '../desk/state-words.js';
import { formatDuration } from '../wire/duration.js';
import { RETIRED, countWords } from './stats-model.js';

const sum = (values) => values.reduce((total, value) => total + value, 0);

/** One sum over another, or `null` with nothing to divide by. */
const over = (part, whole) => (whole > 0 ? part / whole : null);

/** A figure under ten to two places, since most turns start no helper and ask nobody. */
const hundredths = (value) => (value > 0 && value < 0.005 ? 'under 0.01' : String(Math.round(value * 100) / 100));

/** How each kind of figure is written: a count or an average, a share of a whole, so many per one, a length of time in ms. */
const WORDS = {
    count: countWords,
    share: (value) => (value > 0 && value < 0.005 ? 'under 1%' : `${Math.round(value * 100)}%`),
    ratio: (value) => (value < 10 ? hundredths(value) : countWords(value)),
    time: (value) => formatDuration(value / 1000),
};

export const valueWords = (value, unit) => (value === null ? '—' : WORDS[unit](value));

/**
 * One measure over the buckets: `whole` is its figure for all of them together, `peak` its largest, both in words, and `most`
 * what the lane's full height stands for. Where there is nothing to divide by in any of them, `peak` is `null`.
 */
function lane(name, unit, values, whole) {
    const most = Math.max(0, ...values.map((value) => value ?? 0));

    return { name, unit, values, whole: valueWords(whole, unit), most, peak: values.every((value) => value === null) ? null : valueWords(most, unit) };
}

/** The buckets something was collected in, as what `figure` makes of each, and `null` for the others. */
const drawn = ({ buckets }, figure) => buckets.map((bucket, i) => (bucket.absent === null ? figure(i, bucket) : null));

const counted = (name, measure) => (chart, sums) => lane(name, 'count', drawn(chart, (i) => sums[measure][i]), sum(sums[measure]));

const divided = (name, unit, part, whole) => (chart, sums) => lane(name, unit, drawn(chart, (i) => over(sums[part][i], sums[whole][i])), over(sum(sums[part]), sum(sums[whole])));

/** The panels drawn from the total, in the order they stand in. */
export const TOTALS = Object.freeze([
    { title: 'Turns and tool calls', lanes: [counted('turns', 'turns'), counted('tool calls', 'tool_calls'), divided('tool calls that failed', 'share', 'tool_calls_failed', 'tool_calls')] },
    { title: 'Asking a person', lanes: [counted('asks', 'asks'), divided('average wait for an answer', 'time', 'ask_wait_ms', 'asks_answered')] },
    {
        title: 'Ways of working',
        lanes: [
            divided('time present spent working', 'share', 'working_ms', 'seen_ms'),
            divided('helpers started per turn', 'ratio', 'helpers_started', 'turns'),
            divided('helper hours per agent hour worked', 'ratio', 'helper_ms', 'working_ms'),
            divided('asks per turn', 'ratio', 'asks', 'turns'),
        ],
    },
    { title: 'Compactions, sessions and late reports', lanes: [counted('compactions', 'compactions'), counted('sessions started', 'sessions_started'), counted('reports that arrived late', 'late_events')] },
]);

/** The breakdowns the server is asked for, one read each (§ 9.1), and what a panel says with none of it in the range. */
export const BREAKDOWNS = Object.freeze([
    { by: 'error', title: 'Errors by kind', measures: ['turns_errored'], none: 'No turn ended on an error in this range.' },
    { by: 'helper_type', title: 'Helpers by type', measures: ['helpers_started', 'helper_ms'], none: 'No helper started in this range.' },
    { by: 'model', title: 'Models', measures: ['samples'], none: 'No agent said which model it runs on in this range.' },
]);

/** The label the server counts what is past its longest list under. */
const OTHER = 'other';

/** What a chart says in place of its drawing where the range holds nothing collected. */
export const NOT_COLLECTED = 'Not collected.';

const LATE = 'reports arrived late — the counts include earlier work';

/** The main chart's buckets for a chart of counts: those that took in late reports say so (§ 4.1.2). */
const countedBuckets = ({ buckets }, sums) => buckets.map((bucket, i) => (sums.late_events[i] > 0 ? { ...bucket, note: [bucket.note, LATE].filter(Boolean).join(' · ') } : bucket));

/** One panel over the main chart's buckets. `none` is what stands in its place with nothing to draw, which the main chart's sheet explains. */
function panel({ covered, step, number, buckets, sheets }, title, { none = null, ...more }) {
    const collected = buckets.some(({ absent }) => absent === null);

    return { title, name: `${title}, ${covered}`, step, number, buckets, sheets, none: collected ? none : NOT_COLLECTED, ...more };
}

/** Whether a choice of agents is one agent: an observer's one entry for the retired agents may stand for several. */
const isOne = (agents) => agents?.length === 1 && agents[0] !== RETIRED;

/** The states of § 4.3 in the order they are stacked, and what each is called in the legend and in the readout. */
const STATES = [['working', 'working'], ['idle', 'finished'], ['blocked', 'waiting on a person'], ['stalled', 'stuck'], ['unsure', 'unsure'], ['away', 'away']];

/**
 * *Where the time went*: the agents in each state on average, stacked. For one agent each is a share of the time, and what
 * is left of a bar is the time it was away; a fleet has no such figure (§ 4.3).
 */
function stateChart(chart, sums, agents) {
    const one = isOne(agents);
    const collected = chart.buckets.map(({ collected_ms: ms }) => ms);
    const timeIn = {
        working: sums.working_ms,
        idle: sums.idle_ms,
        blocked: sums.blocked_ms,
        stalled: sums.stalled_ms,
        unsure: sums.seen_ms.map((seen, i) => seen - sums.working_ms[i] - sums.idle_ms[i] - sums.blocked_ms[i] - sums.stalled_ms[i]),
        // A store kept from per-install ids can hold two agents of one name, together present for more than the time there was.
        away: sums.seen_ms.map((seen, i) => Math.max(0, collected[i] - seen)),
    };
    const lanes = STATES.filter(([key]) => one || key !== 'away').map(([key, name]) => ({
        ...lane(name, one ? 'share' : 'count', drawn(chart, (i) => timeIn[key][i] / collected[i]), null),
        key,
        whole: valueWords(over(sum(timeIn[key]), sum(one ? collected : sums.seen_ms)), 'share'),
    }));

    return panel(chart, 'Where the time went', {
        said: one ? 'How much of the time the agent was in each state, in percent.' : 'How many agents were in each state, on average. The percentages are of the time agents were present.',
        lanes,
        unit: one ? 'share' : 'count',
        most: one ? 1 : Math.max(0, ...chart.buckets.map((_, i) => sum(lanes.map(({ values }) => values[i] ?? 0)))),
    });
}

/** The four headline tiles of the range (§ 10.2, 2). */
function tilesOf({ buckets }, sums) {
    const collected = sum(buckets.map(({ collected_ms: ms }) => ms));
    const whole = Object.fromEntries(Object.entries(sums).map(([measure, values]) => [measure, sum(values)]));
    const tile = (name, value, ...more) => (collected === 0
        ? { name, value: '—', more: 'not collected' }
        : { name, value, more: more.filter((part) => part !== null).join(' · ') });
    const average = (ms) => countWords(over(ms, collected) ?? 0);
    const waited = over(whole.blocked_ms, whole.seen_ms);
    const wait = over(whole.ask_wait_ms, whole.asks_answered);

    return [
        tile('agents working, on average', average(whole.working_ms), `of ${average(whole.seen_ms)} present`),
        tile('helpers started', countWords(whole.helpers_started), `${average(whole.helper_ms)} running on average`),
        tile('waiting on a person', valueWords(whole.blocked_ms, 'time'),
            waited === null ? null : `${valueWords(waited, 'share')} of the time present`,
            wait === null ? null : `${valueWords(wait, 'time')} per ask answered`),
        { name: 'tokens', value: 'not measured yet', more: 'Mezzanine does not collect token usage yet' },
    ];
}

/**
 * Everything drawn from the total: the tiles, *Where the time went*, and the panels of counts; and `counts`, the chart a
 * breakdown is drawn over.
 *
 * @param {object} chart `stats-model.js`'s `mainChart()` of the same answer, begun
 * @param {object} answer § 9.2's response, `by=total`
 * @param {Array<string>|null} agents the keys the view asks for, `null` for every agent
 */
export function totalCharts(chart, answer, agents) {
    const sums = answer.series[0].values;
    const counts = { ...chart, buckets: countedBuckets(chart, sums) };

    return {
        tiles: tilesOf(chart, sums),
        states: stateChart(chart, sums, agents),
        panels: TOTALS.map(({ title, lanes }) => panel(counts, title, { lanes: lanes.map((made) => made(chart, sums)) })),
        counts,
    };
}

/** A label as a person reads it: an error in the words the floor uses for it. */
function labelWords(by, label) {
    if (by === 'error') {
        return API_ERROR_PHRASE[label];
    }

    return label === OTHER ? 'any other' : label;
}

/**
 * One breakdown as a panel, a lane for each label, largest first and what the server added up last. The lanes share one
 * height, so that they can be compared. A model's is its share of what the agents reported: how often an agent says which
 * model it runs on is no figure of its own.
 *
 * @param {object} chart `totalCharts()`' `counts` for the same view
 * @param {object} answer § 9.2's response, by `breakdown.by`
 * @param {{by: string, title: string, none: string}} breakdown one of `BREAKDOWNS`
 */
export function breakdownChart(chart, answer, { by, title, measures: [measure], none }) {
    const labels = answer.series.map(({ key, values }) => ({ key, counts: values[measure], total: sum(values[measure]), time: values.helper_ms }))
        // A helper that started before the range has time in it and no start.
        .filter(({ total }) => total > 0)
        .sort((a, b) => (a.key === OTHER) - (b.key === OTHER) || b.total - a.total);
    const all = sum(labels.map(({ total }) => total));
    const lanes = labels.map(({ key, counts, total, time }) => {
        const name = labelWords(by, key);

        if (by === 'model') {
            return lane(name, 'share', drawn(chart, (i) => over(counts[i], sum(labels.map((label) => label.counts[i])))), over(total, all));
        }

        const made = lane(name, 'count', drawn(chart, (i) => counts[i]), total);

        return time === undefined ? made : { ...made, whole: `${made.whole} · ${valueWords(sum(time) / total, 'time')} each` };
    });
    const most = by === 'model' ? 1 : Math.max(0, ...lanes.map((each) => each.most));

    return panel(chart, title, {
        lanes: lanes.map((each) => ({ ...each, most })),
        sparse: true,
        none: lanes.length > 0 ? null : none,
    });
}

/** The place of the newest bucket with figures, which a chart that is drawn has. */
export const newest = ({ buckets }) => buckets.findLastIndex(({ absent }) => absent === null);

/** One bucket of a panel in a line, or the newest with figures for `null`. A breakdown names only what it has some of. */
export function panelReadout({ buckets, lanes, sparse }, at) {
    const i = at ?? newest({ buckets });
    const { when, absent, note } = buckets[i];
    const figures = lanes.filter(({ values }) => values[i] !== null && !(sparse && values[i] === 0))
        .map(({ name, unit, values }) => `${name}: ${valueWords(values[i], unit)}`);

    return [when, ...(sparse && absent === null && figures.length === 0 ? ['none'] : figures), note].filter((part) => part !== null).join(' · ');
}

/** A panel's table: a row for each bucket drawn, in the same order, and a column for each lane. */
export function panelTable({ buckets, lanes }) {
    return {
        heads: ['Time', ...lanes.map(({ name }) => name), 'Note'],
        rows: buckets.map(({ when, note }, i) => [when, ...lanes.map(({ unit, values }) => valueWords(values[i], unit)), note ?? '']),
    };
}
