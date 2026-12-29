/**
 * The words § 7.1's Label cells and § 7.6's `api_error_type` table fix — `docs/design/FLOOR.md` — and the
 * two lines composed from them that more than one surface speaks: the `blocked` sentence and § 7.6's
 * composed API-error line.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠ HOISTED OUT OF `desk/desk-render.js` AT ITS SECOND CALLER (card#12113). The lobby's directory
 * plaque names a seat that needs a look in the desk's own words (§ 4.1's attention line: "*waiting on a
 * human since 14:31 (seat clock)*", and § 7.6's composed line "by reference"), and the lobby may not
 * import the desk render: that module reaches `wire/animation-set.js`, and the lobby page's import graph
 * admits the set by one path alone (`Tests\Feature\Floor\TheBuildingCameraMovesTheViewerAndNeverTheFleetTest`).
 * So the words moved here, a module that imports no animation, and `desk-render.js` imports and
 * re-exports them — one copy, read by both surfaces.
 *
 * ⛔ THE STRINGS RESTATE PUBLISHED TABLES AND ARE GUARDED, NOT TRUSTED — by
 * `Tests\Feature\Desk\TheDeskSpeaksTheDocumentsWordsTest`, which re-derives each from the document on
 * every run, reading them through `desk-render.js`'s re-exports.
 */

import { seatClock } from '../wire/age-readout.js';
import { clockTime } from '../wire/clock.js';
import { isThinking } from './desk-poses.js';

/** § 5.4 / AT-D3-11: an unrecognised member renders as unrecognised, carrying the raw string. */
export const UNRECOGNISED = 'unrecognised';

/** The separator § 7.1's cells put between a state's sentence and the value that completes it. */
export const DASH = ' — ';

/**
 * § 7.1's Label line, per member — the FIXED words of each cell. A cell that completes its
 * sentence with a value (an age, a timestamp, an error) has only its stem here; `desk-render.js`'s
 * `labelLine()` splices the value in by the rule the cell is a worked instance of. `retired` has no
 * entry: its desk is removed, and it renders no label line on the floor (§ 7.1, § 3.5).
 */
export const LABEL = Object.freeze({
    working: 'working',
    idle: 'finished',
    blocked: 'waiting on a human since',
    stalled: 'API error',
    catching_up: 'replaying history',
    stale: 'no data since',
    offline: 'no data since',
    disabled: 'reporting disabled',
});

/** § 7.1's seven `unknown_reason` sentences — "one glyph, seven explanations". */
export const UNKNOWN_REASON = Object.freeze({
    no_data_yet: 'no data yet — this seat has never reported',
    turn_aborted_calls: 'the last turn ended with calls aborted',
    turn_killed_by_clear: 'the last turn was killed by a /clear',
    turn_ended_with_session: 'the last turn ended with its session',
    stalled_left_live: 'rate-limited, then the seat went quiet',
    stalled_session_ended: 'rate-limited, then the session ended',
    session_closed_turn_open: 'the session closed with a turn still open',
});

/** § 7.6's twelve `api_error_type` phrases — the plain words beside the raw value, never for it. */
export const API_ERROR_PHRASE = Object.freeze({
    rate_limit: 'rate limit',
    overloaded: 'the API was overloaded',
    server_error: 'the API returned a server error',
    authentication_failed: 'authentication failed',
    billing_error: 'a billing error',
    invalid_request: 'the request was rejected as invalid',
    model_not_found: 'the model was not found',
    max_output_tokens: 'the turn hit its output-token ceiling',
    oauth_org_not_allowed: 'this organisation is not permitted',
    account_on_hold: 'the account is on hold',
    unknown: 'the harness reported the error as unknown',
    unrecognised: "this reporter did not recognise the harness's error member",
});

/** § 7.6's four `api_error_type` members an account causes: the agent stalls again until someone fixes the account. */
export const ACCOUNT_ERRORS = Object.freeze(['authentication_failed', 'billing_error', 'account_on_hold', 'oauth_org_not_allowed']);

/**
 * § 7.6's composed line, "published here ONCE": **API error — *the raw value* (*the phrase*)**.
 * An unrecognised value keeps its raw string with *(unrecognised)* in place of the phrase; a null
 * one reads **API error** alone.
 */
export function apiErrorLine(raw) {
    if (raw === null) {
        return LABEL.stalled;
    }

    const phrase = Object.hasOwn(API_ERROR_PHRASE, raw) ? API_ERROR_PHRASE[raw] : UNRECOGNISED;

    return `${LABEL.stalled}${DASH}${raw} (${phrase})`;
}

/**
 * § 7.1's `blocked` cell completed — *waiting on a human since 14:31:00 (seat clock)* — from
 * `blocked_since`, a SEAT-CLOCK claim drawn as one and subtracted from nothing (§ 2.4). `null` for a
 * null instant; the caller draws that absence.
 */
export function blockedLine(blockedSince) {
    const since = seatClock(blockedSince);

    return since === null ? null : `${LABEL.blocked} ${since}`;
}

/**
 * THE GLANCE WORDS (§ 7.1, § 7.2) — what the desk's chip, its name tag, the peek card and the roster say in place of the wire's
 * own members. The drill-down and the desk list print the Label lines above and the raw members.
 */
export const GLANCE_STATE = Object.freeze({
    working: 'working',
    idle: 'finished',
    blocked: 'needs you',
    stalled: 'stuck',
    unknown: 'unsure',
    catching_up: 'catching up',
    stale: 'gone quiet',
    offline: 'away',
    disabled: 'reporting off',
});

/** The words that `render_state` alone does not decide. */
export const GLANCE_UNCONFIRMED = "can't confirm";
export const GLANCE_THINKING = 'thinking';
export const GLANCE_NEVER_REPORTED = 'has not reported yet';

/** The line for each state whose words name no time. */
export const GLANCE_LINE = Object.freeze({
    unconfirmed: 'this page could not re-read this agent',
    stalled: 'an error this page does not know',
    unknown_no_reason: 'no reason was given',
    unknown_reason: 'a reason this page does not know',
    catching_up: 'catching up on older reports',
    disabled: 'its reporter is switched off — the agent may still be working',
});

/** § 7.2's glance word for each badge; one the page does not know has none and is counted. */
export const GLANCE_BADGE = Object.freeze({
    update_required: 'update needed',
    config_invalid: 'set-up problem',
    fold_lag: 'running behind',
    lossy: 'reports lost',
    batches_rejected: 'reports refused',
    harness_contract_moved: 'tool changed',
    reporter_behind: 'reporter is older',
    value_clamped: 'value out of range',
    counters_omitted: 'counters cut',
    bad_session_id: 'bad session id',
    epoch_reset: 'counter restarted',
    seq_gap: 'reports missing',
    seq_collision: 'reports clashed',
    clock_skew: 'clock is off',
    reporter_ahead: 'newer than server',
    derivation_error: 'state incomplete',
    statusline_degraded: 'status line failing',
    index_overflow: 'too much at once',
    invalid_tool_name: 'bad tool name',
});

/** The entry of `words` under a member of the wire, or `otherwise` for one the page does not know. */
export const worded = (words, raw, otherwise) => (Object.hasOwn(words, raw) ? words[raw] : otherwise);

/**
 * The chip's word. ⛔ Whether the seat is confirmed is asked first: its `render_state` is only what was last read.
 *
 * @param {object} seat  the held seat object
 * @param {boolean} confirmed  whether the page could still read it
 */
export function chipOf(seat, confirmed) {
    if (!confirmed) {
        return GLANCE_UNCONFIRMED;
    }

    if (isThinking(seat)) {
        return GLANCE_THINKING;
    }

    if (seat.render_state === 'offline' && (seat.delivery?.last_receipt_at ?? null) === null) {
        return GLANCE_NEVER_REPORTED;
    }

    return worded(GLANCE_STATE, seat.render_state, UNRECOGNISED);
}

/** Why a `stalled` or an `unknown` seat is in its state, as a glance says it. */
export function glanceReason(seat) {
    if (seat.render_state === 'stalled') {
        return worded(API_ERROR_PHRASE, seat.api_error_type, GLANCE_LINE.stalled);
    }

    return (seat.unknown_reason ?? null) === null
        ? GLANCE_LINE.unknown_no_reason
        : worded(UNKNOWN_REASON, seat.unknown_reason, GLANCE_LINE.unknown_reason);
}

/** *needs you since 14:31* — the seat's own clock, so a time of day and never a duration; the bare words with no time. */
export function needsYouLine(seat) {
    const since = clockTime(seat.blocked_since ?? null);

    return since === null ? GLANCE_STATE.blocked : `${GLANCE_STATE.blocked} since ${hourMinute(since)}`;
}

/** A glance's time of day, to the minute: the seconds are the drill-down's and the desk list's. */
export const hourMinute = (time) => time.slice(0, 5);
