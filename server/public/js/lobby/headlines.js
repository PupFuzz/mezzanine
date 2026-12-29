/**
 * WHAT THE LOBBY's NOTICE BOARD SAYS — `docs/design/FLOOR.md` § 4.1's notes, as pure functions over the seats the page holds.
 * `lobby/notice-board.js` paints them.
 *
 * The notes read `render_state`, `blocked_since`, `subagents_open`, `longest_open_call`, `context.used_pct` and `seat_id`
 * over the confirmed seats, and this page's own count of the deltas it applied (§ 5.5). Which seat's context is the fullest
 * and whose call the longest are `lobby-model.js`'s answers, the plaques' own.
 */

import { DASH, GLANCE_STATE, hourMinute } from '../desk/state-words.js';
import { SEAT_CLOCK } from '../wire/age-readout.js';
import { clockTime, clockTimeAt } from '../wire/clock.js';
import { contextGauge } from '../wire/context-gauge.js';
import { ageFrom } from '../wire/duration.js';
import { countShown, isAsking, needingPerson } from '../wire/needs-person.js';
import { counted, floorOf, fullestContext, longestCall, pick } from './lobby-model.js';

/** The helpers at once from which a desk is worth a note. */
export const BUSY_HELPERS = 2;

/** The tools whose open call is a helper out, and not a command running. */
const DISPATCH_TOOLS = ['Agent', 'Task'];

/**
 * *since 09:12: 7 turns finished · 3 arrivals · 1 departure*, a part per count over zero; `null` with none counted.
 * Arrivals and departures and never agents: one agent that comes and goes is counted each time.
 */
function narrationLine({ since_ms: sinceMs, turns, arrived, left }) {
    const parts = [
        turns === 0 ? null : `${counted(turns, 'turn')} finished`,
        arrived === 0 ? null : counted(arrived, 'arrival'),
        left === 0 ? null : counted(left, 'departure'),
    ].filter((part) => part !== null);

    return parts.length === 0 ? null : `since ${hourMinute(clockTimeAt(sinceMs))}: ${parts.join(' · ')}`;
}

/**
 * § 4.1's notice board: at most one note of each kind, each naming the building's top item. A note with nothing to say is
 * not in the list, and an empty list is never worded as a calm building.
 *
 * ⛔ THE LAST NOTE IS THIS PAGE's NARRATION, NEVER A FACT ABOUT THE FLEET (§ 5.5): its words open with the time the page
 * loaded.
 *
 * @param {Array<object>} seats the held seats this page can confirm: every note but the last says *now*
 * @param {Array<object>|null} floors the composed floors, `null` with no layout held, which is then not said
 * @param {number|null} nowMs the corrected clock
 * @param {{since_ms: number, turns: number, arrived: number, left: number}} narration `lobby-screen.js`'s `narrated()`'s
 * @returns {Array<{note: string, text: string}>}
 */
export function headlines(seats, floors, nowMs, narration) {
    const at = (seat) => {
        const floor = floorOf(seat, floors);

        return floor === null ? '' : `${DASH}${floor.name}`;
    };
    const notes = [];
    const pin = (note, seat, words, after = '') => {
        if (seat !== null) {
            notes.push({ note, text: `${seat.seat_id} ${words(seat)}${at(seat)}${after}` });
        }
    };

    const [needing = null] = needingPerson(seats, () => true);
    const since = needing !== null && isAsking(needing) ? clockTime(needing.blocked_since) : null;

    pin('needs_person', needing, (seat) => (isAsking(seat) ? GLANCE_STATE.blocked : `is ${GLANCE_STATE.stalled}`),
        since === null ? '' : `, since ${hourMinute(since)} (${SEAT_CLOCK})`);

    pin('busiest', pick(
        seats.filter((seat) => seat.render_state === 'working' && seat.subagents_open >= BUSY_HELPERS),
        (a, b) => b.subagents_open - a.subagents_open,
    ), (seat) => `has ${counted(seat.subagents_open, 'helper')} at work`);

    pin('long_call', longestCall(seats, nowMs), ({ longest_open_call: call }) => {
        const what = DISPATCH_TOOLS.includes(call.tool_name) ? 'a helper out' : 'one command running';
        const age = ageFrom(call.started_received_at, nowMs);

        return `has had ${what} for ${age}`;
    });

    pin('context', fullestContext(seats), (seat) => `is at ${contextGauge(seat.context, null).pct} context`);

    const seen = narrationLine(narration);

    return seen === null ? notes : [...notes, { note: 'narration', text: seen }];
}

/**
 * What the board shows now: `headlines()` over the seats the page can confirm, and *not live* in their place while the
 * picture is not current (§ 4.4), as the building line withholds its count.
 *
 * @param {{picture: string, now_ms: number|null, isConfirmed: function(object): boolean}} attention `attentionNow()`'s
 */
export function boardNotes({ picture, now_ms: nowMs, isConfirmed }, seats, floors, narration) {
    return countShown(picture)
        ? headlines([...seats].filter(isConfirmed), floors, nowMs, narration)
        : [{ note: 'not_live', text: 'not live' }];
}
