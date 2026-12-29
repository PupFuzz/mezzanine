/**
 * THE STATUS STRIP — `docs/design/FLOOR.md § 5.5`'s narration rows the floor carries, and § 4.2's
 * "persistent status strip carrying the same fleet indicators the lobby shows". Appendix B row 8,
 * card#7341 step 8.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ EVERY LINE HERE IS THE CLIENT TALKING ABOUT ITSELF (§ 2.1 row 7, § 5.5), and none of them may
 * become a fact about a seat: nothing here reaches a desk's pose, currency label, badge or
 * animation. The one effect the connection has on a desk is F1's — none — and the ages keep ticking.
 *
 * ⛔ PURE: every function reads what it is handed. The feed's words come from `FleetClient#feed` alone: the
 * mode its recovery is in, whether the stream has gone silent for § 9 F1's 45 s, and the counters it keeps.
 * `picture()` reads two more, the last full read's time and the corrected clock, and `healthLine()` reads
 * everything the page knows about its own health. This module decides the WORDS and the TONES and nothing
 * about when to retry — that is the protocol's.
 *
 * ⛔ THE FLEET INDICATORS ARE THE LOBBY'S, NOT A SECOND SET. § 4.2 says "the same fleet indicators
 * the lobby shows", so this reads `lobby/lobby-model.js`'s `indicators()` over the `fleet{}` the
 * protocol holds, and the sweep, stats and ingest instants come out exactly as the lobby draws them —
 * labelled timestamps, which is what § 14 item 17 leaves both screens with until a wording is chosen.
 * The building's totals the floor's header carries (card#11045) are the lobby's `fleetTotals()` for the
 * same reason, never a count of the desks this page holds.
 */

import { clockTime } from '../wire/clock.js';
import { wireMs } from '../wire/duration.js';
import { failureRender, notLiveSince } from '../wire/failure-render.js';
import { CADENCE_MS } from '../wire/backoff.js';
import { SILENCE_MS } from '../wire/fleet-client.js';
import { NOT_REPORTED } from '../wire/null-render.js';
import { fleetTotals, indicators } from '../lobby/lobby-model.js';

/** § 5.5's feed status, and § 9's own words for each failure row it names. */
export const LIVE = 'live';
export const CONNECTING = 'connecting';
export const RECONNECTING = 'reconnecting';
export const RELOAD_REQUIRED = 'reload required';

/** § 9 F1, verbatim. */
export const FEED_DOWN = 'feed down — polling';

/** § 9 F19, verbatim: the strip's words are specific, and addressed to the operator. */
export const NEVER_SPOKE = 'feed down — polling; the stream opened and never spoke (check the proxy: D2 § 8.3 R1)';

/** § 9 F20, verbatim: "This is the console failing, not the feed". */
export const FEED_UNAVAILABLE = 'feed unavailable — polling';

/**
 * § 9 F14, verbatim: the strip's line when any asset the room drawing asked for failed to load
 * (Appendix B row 14). It is the CLIENT's narration about its own page — a statement about which art
 * it could draw, never about a seat — and without it a viewer "cannot tell a placeholder from the
 * ratified look" (AT-D3-19's second RED).
 */
export const ART_FAILED = 'some art failed to load';

/**
 * The feed status, in § 9's words.
 *
 * ⛔ *LIVE* IS THE CONSERVATIVE CLAIM (decision 18): a message newer than 45 s, and no `401` since —
 * a `401` ends the session, so `signed_out` is the second half. Nothing below reads *live* out of
 * the absence of a failure.
 *
 * ⚠ BEFORE THE FIRST MESSAGE OF ANY KIND the strip reads *connecting*, which § 5.5's list does not
 * name: no message is not a live feed, and none of the four words it lists is true of a stream that
 * has not yet spoken. D2 § 8.3's on-connect `fleet.health` is the handler's first byte, so on a
 * healthy feed this lasts one round trip.
 */
export function feedStatus(feed) {
    if (feed.reload_required) {
        return RELOAD_REQUIRED;
    }

    if (feed.signed_out !== null) {
        return notLiveSince(feed.signed_out.since);
    }

    switch (feed.mode) {
        case 'down':
            if (feed.down_cause === 'never-spoke') {
                return NEVER_SPOKE;
            }

            // F20 needs BOTH halves: the stream errors before `open` AND the polls fail. A refused
            // stream over polls that answer is F1's dead feed with a working REST plane.
            return feed.down_cause === 'refused' && feed.refusal !== null ? FEED_UNAVAILABLE : FEED_DOWN;
        case 'grace':
            // § 2.2 clause (2): the grace does not hold the *live* claim — past 45 s it reads
            // *reconnecting*, which is true, and not *feed down — polling*, which is not: no poll is
            // made, and the server said why the stream ended.
            return feed.silent ? RECONNECTING : LIVE;
        case 'reconnecting':
        case 'backoff':
            return RECONNECTING;
        default:
            if (feed.silent) {
                return FEED_DOWN;
            }

            return feed.last_message === null ? CONNECTING : LIVE;
    }
}

/**
 * Whether the floor this page holds is current — what the tab title's count rests on (`docs/design/FLOOR.md § 4.4`):
 *  · `connecting`   no read has landed and nothing has failed;
 *  · `live`         a floor is held, nothing refuses it, and the feed is *live*;
 *  · `polling`      a floor is held, nothing refuses it, and the last full read or the last stream message is under
 *                   `SILENCE_MS` old: with the stream down the client reads a full snapshot every few seconds;
 *  · `not_current`  everything else.
 *
 * ⛔ `feedStatus()` ALONE DOES NOT ANSWER THIS. It says *live* from the last message, and the stream's first message
 * arrives before the first read answers: with no read applied there is no floor to count. For the same reason
 * `connecting` reads the client's mode and its silence, never whether `feedStatus()` still says *connecting*.
 *
 * @param {object} feed   `FleetClient#feed`
 * @param {number|null} lastReadMs  the last full read's server time (`FleetClient#membershipAsOf`)
 * @param {number|null} nowMs  the CORRECTED clock (`wire/duration.js`'s `correctedNowMs()`), `null` before any server
 *        time arrived: `lastReadMs` is the server's time, so an age measured to the browser's own clock would be wrong by
 *        however far the viewer's clock is out
 * @returns {'connecting'|'live'|'polling'|'not_current'}
 */
export function picture(feed, lastReadMs, nowMs) {
    const refused = feed.refusal !== null || feed.store !== null || feed.signed_out !== null || feed.reload_required;

    if (!feed.applied) {
        return !refused && feed.mode === 'normal' && !feed.silent ? 'connecting' : 'not_current';
    }

    if (refused) {
        return 'not_current';
    }

    if (feedStatus(feed) === LIVE) {
        return 'live';
    }

    const heard = [lastReadMs, wireMs(feed.last_message?.server_time)].filter((ms) => ms !== null);

    return nowMs !== null && heard.length > 0 && nowMs - Math.max(...heard) < SILENCE_MS ? 'polling' : 'not_current';
}

/**
 * The strip, as one frozen object.
 *
 * @param {object} feed   `FleetClient#feed`
 * @param {object|null} fleet  `FleetClient#fleet`
 * @param {{reduce?: boolean, art_failed?: boolean}} [options]  § 6.4's condition: under `reduce`,
 *        § 6.2 A14's pulse is replaced by its reduced form, *last message HH:MM:SS*, which is carried
 *        here — the pulse itself is the animation set's; and `art_failed`, the scene's own verdict
 *        that some asset it drew with failed to load (§ 9 F14, `floor/scene.js`)
 */
export function statusStrip(feed, fleet, options = {}) {
    const status = feedStatus(feed);

    return Object.freeze({
        feed: status,
        live: status === LIVE,
        // § 9 F5: "the stream's own indicator no longer reads **connected**, because the stream has
        // ended". The indicator is the stream's; the feed status above is the verdict.
        connection: feed.connected ? 'connected' : 'not connected',
        // § 5.5: a count of THIS CLIENT's own requests, labelled as one — never D2's
        // `feed_gap_detected`, and never a count of applied deltas.
        resyncs: `resyncs: ${feed.resyncs}`,
        last_message: options.reduce === true
            ? `last message ${clockTime(feed.last_message?.server_time ?? null) ?? NOT_REPORTED}`
            : null,
        indicators: Object.freeze(indicators(fleet).map((row) => Object.freeze(row))),
        // § 4.1 row 3 on the floor's header (card#11045): the building's `seats_total` / `seats_live`, the
        // lobby's own words over the same `fleet{}` — read from the wire, never recounted (AT-D3-15).
        totals: fleetTotals(fleet),
        // § 9 F14 — `null` while every asset drawn has loaded, never an empty string.
        art: options.art_failed === true ? ART_FAILED : null,
    });
}

/** The readings panel's names for the indicators that carry a verdict; `components/health-line.blade.php` prints the same words. */
export const PLAIN_LABELS = Object.freeze({ store: 'Database', derivation: 'State calculation', sweep: 'Idle-agent check', stats: 'Stats collection' });

/**
 * What an indicator's value means to a reader, by the indicator's key and the wire's value (D2 § 8.2.4). *ok* needs no
 * entry, `db: "down"` is the client's own `feed.store` before it reaches here, and any other value without an entry is
 * the `unknown` notice, which carries the raw word: a value nobody has worded can never read as *ok*.
 */
const MEANINGS = {
    store: {},
    derivation: {
        stalled: { tone: 'problem', id: 'fold_stalled', text: () => 'The state calculation has stopped. What each agent is shown doing may be out of date.' },
        lagging: { tone: 'notice', id: 'fold_lagging', text: () => 'Live · state is running behind' },
    },
    sweep: {
        stalled: { tone: 'problem', id: 'sweep_stalled', text: (fleet) => `The idle-agent check has stopped${lastRun(clockTime(fleet.sweep_last_run_at))}. An agent that has died may still be shown as working.` },
    },
    stats: {
        stalled: { tone: 'problem', id: 'stats_stalled', text: (fleet) => `Stats collection has stopped${lastRun(clockTime(fleet.stats_last_run_at))}. No history has been recorded since, and old reports are being kept until it resumes.` },
        not_started: { tone: 'notice', id: 'stats_not_started', text: () => 'Live · stats collection has not started' },
    },
};

/** When a check last ran, in brackets, or nothing where it never has. */
function lastRun(at) {
    return at === null ? '' : ` (last run ${at})`;
}

/** The verdict-carrying indicators, each `{ key, tone, id, text }`; `id` and `text` are `null` on an *ok* one. */
function verdicts(strip, fleet) {
    return strip.indicators.filter(({ key }) => Object.hasOwn(MEANINGS, key)).map(({ key, value }) => {
        if (value === 'ok') {
            return { key, tone: 'ok', id: null, text: null };
        }

        if (Object.hasOwn(MEANINGS[key], value)) {
            const { tone, id, text } = MEANINGS[key][value];

            return { key, tone, id, text: text(fleet) };
        }

        return { key, tone: 'notice', id: 'unknown', text: `Live · ${PLAIN_LABELS[key]}: ${value}` };
    });
}

/** Why the floor on the page is not current: § 9's own renders where one stands, else the silence itself. */
function pictureProblems(feed, lastRead) {
    const said = failureRender(feed);
    const found = [];

    if (said.sign_in !== null) {
        found.push({ id: 'signed_out', text: `${said.sign_in.prompt} — ${said.sign_in.label}`, stated: 'signin' });
    }

    if (said.banner !== null) {
        found.push({ id: 'reload', text: said.banner, stated: 'banner' });
    }

    // One element prints one statement, the store's over any other refusal, so the two are one problem.
    if (said.statement !== null) {
        found.push({ id: feed.store === null ? 'refused' : 'store', text: said.statement, stated: 'statement' });
    }

    return found.length > 0 ? found : [{ id: 'silent', text: silence(feed, lastRead), stated: null }];
}

function silence(feed, lastRead) {
    if (!feed.applied) {
        return 'This page has not been able to read the floor yet.';
    }

    const message = feed.last_message?.server_time ?? null;
    const heard = (wireMs(message) ?? 0) > (wireMs(lastRead) ?? 0) ? message : lastRead;

    return `This page has heard nothing from the server since ${clockTime(heard) ?? NOT_REPORTED}. What is shown is the last floor received.`;
}

/** § 5.3's *every seat died* or *our pipe is broken*: the one reading that is wrong while every indicator says *ok*. */
function noneReporting(fleet) {
    if (!(fleet?.seats_total > 0 && fleet.seats_live === 0)) {
        return [];
    }

    const last = clockTime(fleet.ingest_last_receipt_at);
    const when = last === null ? '' : ` The last report from any agent arrived at ${last}.`;

    return [{
        id: 'none_reporting',
        text: `No agent is reporting.${when} Either every agent has stopped, or reports are not reaching this server.`,
        stated: null,
    }];
}

/** How a floor that is current reaches the page while the feed is not *live*. */
function pollingNotice(feed, lastRead) {
    const read = `last read ${clockTime(lastRead) ?? NOT_REPORTED}`;

    switch (feedStatus(feed)) {
        case CONNECTING:
            return { id: 'opening', text: 'Floor loaded — waiting for live updates' };
        case RECONNECTING:
            return { id: 'reconnecting', text: `Reconnecting — ${read}` };
        default:
            return { id: 'polling', text: `Live updates are down — checking every ${CADENCE_MS / 1000} seconds, ${read}` };
    }
}

const counted = (problems) => (problems.length === 1 ? '1 problem' : `${problems.length} problems`);

function pillText(state, problems, notices) {
    if (state === 'connecting') {
        return 'Connecting…';
    }

    if (state === 'not_current') {
        return problems.length > 1 ? `Not current · ${counted(problems)}` : 'Not current';
    }

    if (problems.length > 0) {
        return counted(problems);
    }

    if (notices.length > 0) {
        return notices.length > 1 ? `${notices[0].text} · ${notices.length - 1} more` : notices[0].text;
    }

    return 'Live · all systems normal';
}

/** The pill in a narrow window: always a word, never the tone alone. */
export function pillWord({ picture: state, problems }) {
    if (state === 'connecting' || state === 'not_current') {
        return pillText(state, [], []);
    }

    if (problems.length > 0) {
        return counted(problems);
    }

    return state === 'polling' ? 'Checking' : 'Live';
}

/**
 * Whether this page's picture can be trusted, in one line: the header's pill, every problem as a whole sentence, and the
 * tone of each reading that has one.
 *
 * ⛔ *ALL SYSTEMS NORMAL* IS CLAIMED ONLY WHERE NOTHING IS LEFT TO SAY: the picture is `live`, each indicator is exactly
 * `ok`, an agent is reporting or there is none, and nothing the page counts or draws disagrees.
 *
 * ⛔ WHILE THE PICTURE IS `connecting` NOTHING ELSE IS EVALUATED, and while it is `not_current` only what explains it and
 * the layout are: the fleet's indicators are as old as the picture, so reading them would turn one cause into several.
 *
 * @param {{feed: object, fleet: object|null, strip: object, picture: string, last_read: string|null,
 *        discrepancy: string|null, layout_failure: string|null, map_failed: boolean, undrawn: boolean, art_failed: boolean}} input  `FleetClient#feed`, `#fleet`
 *        and `#membershipAsOf`, `statusStrip()`'s and `picture()`'s answers, and the sentences the page already prints
 * @returns {{picture: string, tone: string, pill: string, problems: Array<{id: string, text: string, stated: string|null}>,
 *        notices: Array<{id: string, text: string}>, rows: Object<string, string>}}  a tone is `ok`, `notice` or `problem`;
 *        `stated` is the id, less the page's prefix, of the element that prints the problem, or `null` where none does
 */
export function healthLine({ feed, fleet, strip, picture: state, last_read, discrepancy, layout_failure, map_failed, undrawn, art_failed }) {
    const current = state === 'live' || state === 'polling';
    const readings = current ? verdicts(strip, fleet) : [];
    const said = (tone, unknown) => readings.filter((r) => r.tone === tone && (r.id === 'unknown') === unknown);
    const problems = [];
    const notices = [];

    if (state === 'not_current') {
        problems.push(...pictureProblems(feed, last_read));
    }

    if (state !== 'connecting' && layout_failure !== null) {
        problems.push({ id: 'layout', text: layout_failure, stated: 'layout-statement' });
    }

    if (current) {
        problems.push(...said('problem', false).map(({ id, text }) => ({ id, text, stated: null })), ...noneReporting(fleet));
        notices.push(
            ...(state === 'polling' ? [pollingNotice(feed, last_read)] : []),
            ...said('notice', false).map(({ id, text }) => ({ id, text })),
            ...(discrepancy === null ? [] : [{ id: 'discrepancy', text: 'Live · the agent count does not match' }]),
            ...(map_failed ? [{ id: 'map', text: 'Live · a room map failed to load' }] : []),
            ...(undrawn ? [{ id: 'undrawn', text: 'Live · the 3-D floor could not be drawn' }] : []),
            ...(art_failed ? [{ id: 'art', text: 'Live · some pictures failed to load' }] : []),
            ...said('notice', true).map(({ id, text }) => ({ id, text })),
        );
    }

    return Object.freeze({
        picture: state,
        tone: lineTone(state, problems, notices),
        pill: pillText(state, problems, notices),
        problems,
        notices,
        rows: {
            feed: { live: 'ok', not_current: 'problem' }[state] ?? 'notice',
            store: feed.store === null ? 'notice' : 'problem',
            derivation: 'notice',
            sweep: 'notice',
            stats: 'notice',
            ...Object.fromEntries(readings.map(({ key, tone }) => [key, tone])),
        },
    });
}

function lineTone(state, problems, notices) {
    if (state === 'not_current' || problems.length > 0) {
        return 'problem';
    }

    return state === 'connecting' || notices.length > 0 ? 'notice' : 'ok';
}
