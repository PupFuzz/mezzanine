/**
 * THE STATS PAGE's MODEL — `docs/design/plan-16028-stats.md` § 10.8: `GET /api/stats/series`'s answer (§ 9.2) as what the
 * page draws and says. Pure: no document, no clock of its own.
 *
 * ⛔ A FIGURE HERE IS ONE STORED SUM DIVIDED BY THE TIME THAT WAS COLLECTED. No agents are added up here: the total and the
 * agent filter are the server's sums (§ 9.2).
 */

import { calendarParts, wireAt, zoneLabel } from '../wire/clock.js';
import { formatDuration, wireMs } from '../wire/duration.js';
import { stepOf } from './stats-scale.js';

/**
 * What the page asks of the total, in one read: the main chart's measures, then the ones `stats-measures.js` draws.
 * `agents_with_working` comes with every total.
 */
export const MEASURES = Object.freeze([
    'working_ms', 'helper_ms', 'seen_ms',
    'idle_ms', 'blocked_ms', 'stalled_ms', 'helpers_started', 'turns', 'tool_calls', 'tool_calls_failed',
    'asks', 'asks_answered', 'ask_wait_ms', 'compactions', 'sessions_started', 'late_events',
]);

/** What stands in the place of figures that are on their way, and of an answer to a session that has ended. */
export const LOADING = 'Fetching the ledgers…';
export const SIGNED_OUT = 'You have been signed out.';

/** The one entry an observer is given for the retired agents, whose names are for operators (§ 9.1), and its words. */
export const RETIRED = '_retired';
const UNNAMED = 'a retired agent';

/** The steps whose buckets are days of the viewer's calendar, each named by the date the server gives it. */
const isCalendar = (step) => step !== '5m' && step !== '1h';

const two = (at) => `${at.hour}:${at.minute}`;
const dayOf = (at) => `${at.weekday} ${at.day} ${at.month}`;

/** How far a clock can be put back, in ms: an hour in most zones, half of one on Lord Howe Island, two at Troll in Antarctica. */
const PUT_BACK = [60, 30, 120].map((minutes) => minutes * 60_000);
const NEAR = Math.max(...PUT_BACK);

/** An instant in words: *Sat 27 Dec, 14:00*. */
export function instantWords(ms, zone) {
    const at = calendarParts(ms, zone);

    return `${dayOf(at)}, ${two(at)}`;
}

/** The two ends of a stretch in `words`, each with its offset where the clocks change inside it: *01:00 GMT+1 – 01:00 UTC*. */
function endsWords(ends, words, dash, zone) {
    const [from, to] = ends.map((ms) => ({ said: words(ms, zone), offset: zoneLabel(ms, zone) }));

    return from.offset === to.offset ? `${from.said} ${dash} ${to.said}` : `${from.said} ${from.offset} ${dash} ${to.said} ${to.offset}`;
}

/** A stretch of time in words: *Sat 27 Dec, 14:00 — Sun 28 Dec, 14:00*, with the time of day left out where the bars are days. */
export function rangeWords({ step, from, to }, zone) {
    if (!isCalendar(step)) {
        return endsWords([from, to], instantWords, '—', zone);
    }

    // The day the last bar is, not the midnight it ends at.
    const [start, end] = [from, to - 1].map((ms) => calendarParts(ms, zone));

    return `${dayOf(start)}${start.year === end.year ? '' : ` ${start.year}`} — ${dayOf(end)} ${end.year}`;
}

const timeWords = (ms, zone) => two(calendarParts(ms, zone));

/** Whether another stretch as long has the same two times, as in the hour an autumn night has twice. */
const readsTwice = (start, end, zone) => PUT_BACK.some((by) => [-by, by].some((off) => [start, end].every((ms) => timeWords(ms + off, zone) === timeWords(ms, zone))));

/** The hours a bucket runs between, with their offset where another bucket has the same: *01:05 – 01:10 GMT+1*. */
function hoursWords(start, end, zone, change) {
    // Only a time this near the change can be read twice, and asking costs more than the rest of the row's words.
    const twice = change !== null && Math.abs(start - change) <= NEAR && readsTwice(start, end, zone);

    return `${endsWords([start, end], timeWords, '–', zone)}${twice ? ` ${zoneLabel(end, zone)}` : ''}`;
}

/** When the clocks change among these buckets, or near enough to them that one reads as an hour outside them does, or `null`. */
function clockChange(buckets, zone) {
    let [before, after] = [wireMs(buckets[0].start) - NEAR, wireMs(buckets.at(-1).start) + buckets.at(-1).ms + NEAR];
    const offset = zoneLabel(before, zone);

    if (zoneLabel(after, zone) === offset) {
        return null;
    }

    while (after - before > 1) {
        const middle = Math.floor((before + after) / 2);

        [before, after] = zoneLabel(middle, zone) === offset ? [middle, after] : [before, middle];
    }

    return after;
}

/** A bucket's own words, long for the readout and the table and short for under the chart. `change` is `clockChange()`'s, asked once a chart. */
function bucketWords(bucket, step, zone, change) {
    if (isCalendar(step)) {
        const at = calendarParts(wireMs(`${bucket.label_date}T00:00:00.000Z`), 'UTC');

        if (step === '1mo') {
            return { when: `${at.month} ${at.year}`, label: `${at.month} ${at.year}` };
        }

        return { when: `${step === '1w' ? 'the week of ' : ''}${dayOf(at)} ${at.year}`, label: `${at.day} ${at.month}` };
    }

    const start = wireMs(bucket.start);
    const at = calendarParts(start, zone);
    const minutes = Number(at.hour) * 60 + Number(at.minute);
    const midnight = minutes < bucket.ms / 60_000;

    return {
        when: `${dayOf(at)}, ${hoursWords(start, start + bucket.ms, zone, change)}`,
        label: midnight ? `${at.day} ${at.month}` : two(at),
        minutes,
    };
}

/** An average as a person reads it. */
export function countWords(value) {
    if (value > 0 && value < 0.05) {
        return 'under 0.1';
    }

    return value < 10_000 ? String(Math.round(value * 10) / 10) : new Intl.NumberFormat('en-GB', { notation: 'compact' }).format(value);
}

/** An average of helpers: *1 helper*, *2.5 helpers*. */
export function helperWords(value) {
    const said = countWords(value);

    return `${said} ${said === '1' ? 'helper' : 'helpers'}`;
}

/** Why a bucket has no figures: before the record begins, past where the collection has got, or a stretch it never read. */
function absence(bucket, { from, through }) {
    if (bucket.end <= from) {
        return 'before';
    }

    return bucket.start >= through ? 'yet' : 'gap';
}

const ABSENT = { before: 'not collected', yet: 'not collected yet', gap: 'not collected' };

/** An absence in full: before the record begins, with when it does. */
const absenceWords = (why, { from }, zone) => (why === 'before' ? `${ABSENT.before} — counting began ${instantWords(from, zone)}` : ABSENT[why]);

/** What a reader has to know about a bucket beside its figures, or `null`. */
function noteOf(bucket, { through }, filtered) {
    const said = [];

    if (bucket.collected_ms < bucket.ms) {
        said.push(bucket.end > through ? 'so far' : 'part of this period was not collected');
    }

    if (bucket.seen === 0) {
        said.push(filtered ? 'away' : 'no agent was reporting');
    }

    return said.length === 0 ? null : said.join(' · ');
}

/** The buckets, each with its figures — `null` where nothing was collected — and its words. */
function bucketsOf(answer, collected, filtered, zone) {
    const { values } = answer.series[0];
    const change = clockChange(answer.buckets, zone);

    return answer.buckets.map((given, i) => {
        const start = wireMs(given.start);
        const bucket = { ...bucketWords(given, answer.step, zone, change), start, end: start + given.ms, ms: given.ms, collected_ms: given.collected_ms };

        if (given.collected_ms === 0) {
            const absent = absence(bucket, collected);

            return { ...bucket, absent, working: null, helpers: null, worked: null, note: absenceWords(absent, collected, zone) };
        }

        return {
            ...bucket,
            absent: null,
            partial: given.collected_ms < given.ms,
            working: values.working_ms[i] / given.collected_ms,
            helpers: values.helper_ms[i] / given.collected_ms,
            worked: values.agents_with_working[i],
            note: noteOf({ ...bucket, seen: values.seen_ms[i] }, collected, filtered),
        };
    });
}

/** The stretches with nothing collected, neighbours together, each with what its dust sheet says. */
function sheetsOf(buckets, collected, zone) {
    const sheets = [];

    buckets.forEach(({ absent }, i) => {
        const last = sheets.at(-1);

        if (absent !== null && last?.why === absent && last.to === i) {
            last.to = i + 1;
        } else if (absent !== null) {
            sheets.push({ why: absent, from: i, to: i + 1, words: absenceWords(absent, collected, zone), short: ABSENT[absent] });
        }
    });

    return sheets;
}

/** What the page says over its charts when the collection is behind (§ 5.4), or `null`: a problem, or only a notice. */
export function collectionLine({ through, held_by: heldBy, as_of: asOf }, zone) {
    const [to, now] = [wireMs(through), wireMs(asOf)];

    if (heldBy === null || to === null) {
        return null;
    }

    const [then, today] = [to, now].map((ms) => calendarParts(ms, zone));
    const when = dayOf(then) === dayOf(today) && then.year === today.year ? two(then) : instantWords(to, zone);

    return heldBy === 'job'
        ? { problem: true, text: `Stats have not been collected since ${when} (${formatDuration((now - to) / 1000)} ago). The charts stop there.` }
        : { problem: false, text: `Stats are catching up: collected through ${when}.` };
}

/** The time the charts cover, for their names: from the first bar to the last, by the words the table gives them where the bars are days. */
function coveredWords(step, buckets, zone) {
    const [first, last] = [buckets[0], buckets.at(-1)];

    if (!isCalendar(step)) {
        return rangeWords({ step, from: first.start, to: last.end }, zone);
    }

    return first === last ? first.when : `${first.when} — ${last.when}`;
}

/**
 * The main chart — agents working, the agents that worked, and helpers running — out of one `by=total` answer.
 *
 * `begun` is false until anything at all has been collected, when there is nothing to draw. `start` is the instant
 * counting began where the whole view is before it, and `null` otherwise.
 *
 * @param {object} answer § 9.2's response
 * @param {{filtered: boolean, zone?: string}} asked whether the answer is of chosen agents only
 */
export function mainChart(answer, { filtered, zone }) {
    const collected = { from: wireMs(answer.collected.from), through: wireMs(answer.collected.through) ?? -Infinity };

    if (collected.from === null) {
        return { begun: false };
    }

    const buckets = bucketsOf(answer, collected, filtered, zone);
    const covered = `${coveredWords(answer.step, buckets, zone)}, ${stepOf(answer.step).name} steps`;

    return {
        begun: true,
        step: answer.step,
        covered,
        name: `Agents and helpers, ${covered}`,
        buckets,
        sheets: sheetsOf(buckets, collected, zone),
        most: buckets.reduce((most, { working, helpers, worked }) => Math.max(most, working ?? 0, helpers ?? 0, worked ?? 0), 0),
        start: buckets.every(({ absent }) => absent === 'before') ? collected.from : null,
    };
}

/** One bucket in a line: the readout over the chart, the one place its figures are printed beside the table. */
export function readoutWords(bucket) {
    const figures = bucket.absent === null
        ? [`${countWords(bucket.working)} working on average`, `${bucket.worked} worked`, `${helperWords(bucket.helpers)} running`]
        : [];

    return [bucket.when, ...figures, bucket.note].filter((part) => part !== null).join(' · ');
}

/** The chart's table: one row for each bucket drawn, in the same order. A bucket with nothing collected has no figures. */
export function tableRows({ buckets }) {
    return buckets.map((bucket) => ({
        when: bucket.when,
        figures: bucket.absent === null ? [countWords(bucket.working), String(bucket.worked), countWords(bucket.helpers)] : null,
        note: bucket.note ?? '',
    }));
}

/** What an agent is called in the filter: its own name, said to be retired where it is. */
export function agentWords({ seat_id: seatId, retired }) {
    if (seatId === null) {
        return UNNAMED;
    }

    return retired ? `${seatId} — retired` : seatId;
}

/**
 * The filter's list: the agents with anything recorded in the range, and any the address chose that has nothing there, so
 * that a choice can always be seen and taken back.
 *
 * @param {Array<object>} listed `GET /api/stats/agents`' entries
 * @param {Array<string>|null} chosen the keys the view asks for, `null` for every agent
 * @param {Map<string, object>} known every entry the page has been given, for a chosen agent this range has nothing of
 * @returns {Array<{key: string, name: string, seat_id: string|null, species: string|null, chosen: boolean}>}
 */
export function filterRows(listed, chosen, known) {
    const missing = (chosen ?? []).filter((key) => !listed.some((agent) => agent.key === key))
        .map((key) => known.get(key) ?? { key, seat_id: key === RETIRED ? null : key, species: null, retired: key === RETIRED });

    return [...listed, ...missing].map((agent) => ({
        key: agent.key,
        name: agentWords(agent),
        seat_id: agent.seat_id,
        species: agent.species,
        chosen: chosen === null || chosen.includes(agent.key),
    }));
}

/** The choice after one agent is ticked or unticked — `null`, every agent, once nothing listed is left out. */
export function chosenAfter(rows, key, ticked) {
    const chosen = rows.filter((row) => (row.key === key ? ticked : row.chosen)).map((row) => row.key);

    return chosen.length === rows.length ? null : chosen;
}

/** The filter's own line: *Agents: all 7*, *Agents: 3 of 7*, *Agents: none*, or the one agent's name. */
export function filterWords(rows, chosen) {
    const picked = rows.filter((row) => row.chosen);

    if (chosen === null) {
        return `Agents: all ${rows.length}`;
    }

    if (picked.length === 1) {
        return `Agents: ${picked[0].name}`;
    }

    return picked.length === 0 ? 'Agents: none' : `Agents: ${picked.length} of ${rows.length}`;
}

const between = ({ from, to }) => ({ from: wireAt(from), to: wireAt(to) });

/** The address of one series read of a view, `by` and `measures` being § 9.1's. */
export function seriesUrl({ step, from, to, agents }, zone, measures, by = 'total') {
    const only = agents === null ? {} : { agents: agents.join(',') };

    return `/api/stats/series?${new URLSearchParams({ step, ...between({ from, to }), tz: zone, measures: measures.join(','), by, ...only })}`;
}

/** The queries one view asks first: the total's, or `null` with no agent chosen, and the filter's list. */
export function requestsOf(view, zone) {
    return {
        series: view.agents?.length === 0 ? null : seriesUrl(view, zone, MEASURES),
        agents: `/api/stats/agents?${new URLSearchParams(between(view))}`,
    };
}
