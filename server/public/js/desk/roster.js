/**
 * THE ROSTER's MODEL — `docs/design/FLOOR.md` § 4.2: one card per agent on the floor, those that need a person first.
 *
 * Pure, and read off the seat objects alone. ⛔ It imports neither `desk-render.js` nor `wire/animation-set.js`: a card is
 * text about a seat and holds no render of it. The task is the seat's own, never the bubble's headline, which is `null`
 * for an agent that went quiet in the middle of one.
 */

import { NO_ACTIVITY_YET, hasLongCall, isContextFull } from '../lobby/lobby-model.js';
import { lastActivityLine } from '../wire/age-readout.js';
import { clockTime } from '../wire/clock.js';
import { ageFrom } from '../wire/duration.js';
import { countShown, isAsking, needingPerson, needsPerson } from '../wire/needs-person.js';
import { keyOf } from '../wire/seat-key.js';
import { taskFacts } from '../wire/task.js';
import { isThinking } from './desk-poses.js';
import {
    API_ERROR_PHRASE, GLANCE_BADGE, GLANCE_LINE, GLANCE_NEVER_REPORTED, GLANCE_STATE, GLANCE_THINKING, GLANCE_UNCONFIRMED,
    UNKNOWN_REASON, UNRECOGNISED,
} from './state-words.js';
import { stepLine } from './task-bubble.js';

export const NO_TASK = 'No task reported';

/** The docks' sizes beside the drawing and the window width under which there is one, `FLOOR.md` § 12's rows, in CSS px. */
export const DOCKS = Object.freeze([
    Object.freeze({ dock: 'under', w: 0, h: 148 }),
    Object.freeze({ dock: 'strip', w: 0, h: 64 }),
    Object.freeze({ dock: 'beside', w: 300, h: 0 }),
]);
export const NARROW_PX = 700;

/** The headings a list with height for them is grouped under, in order. */
const GROUPS = Object.freeze(['Needs a person', 'Working', 'Resting', 'Away']);

/**
 * Where the roster stands: the dock that leaves the camera the largest fit of the floor, a tie to the earlier.
 *
 * @param {{w: number, h: number}} box  what the drawing and the roster share
 * @param {{w: number, h: number}} extent  the floor's, as the camera frames it
 * @returns {'under'|'strip'|'beside'}
 */
export function dockFor(box, extent) {
    if (box.w < NARROW_PX) {
        return 'under';
    }

    const fits = DOCKS.map(({ w, h }) => Math.min((box.w - w) / extent.w, (box.h - h) / extent.h));

    return DOCKS[fits.indexOf(Math.max(...fits))].dock;
}

/**
 * @param {{seats: Array<object>, isConfirmed: function(object): boolean, nowMs: number|null, picture: string,
 *        composed: boolean, hrefOf: function(string): string}} given  the listed seats in the floor's desk order, and whether
 *        a layout places them on this floor
 * @returns {{header: string, rows: Array<object>}}  a row is `{ key, seat_id, href, tier, group, state, chip, name, task,
 *        doing, age, flags }`; `doing` and `age` are the line's two halves, each `null` where it has nothing to say
 */
export function rosterModel({ seats, isConfirmed, nowMs, picture, composed, hrefOf }) {
    const needing = needingPerson(seats, isConfirmed);
    const first = new Set(needing);
    const place = composed ? `${seats.length} on this floor` : `${seats.length} in the building`;
    const need = `${needing.length} ${needing.length === 1 ? 'needs' : 'need'} a person · `;

    return {
        header: countShown(picture) && needing.length > 0 ? need + place : place,
        rows: [...needing, ...seats.filter((seat) => !first.has(seat))].map((seat) => rosterRow(seat, isConfirmed(seat), nowMs, hrefOf)),
    };
}

/** The rows under their headings, each group in the roster's own order, a group with nobody in it left out. */
export function grouped(rows) {
    return GROUPS.map((heading) => ({ heading, rows: rows.filter(({ group }) => group === heading) })).filter((group) => group.rows.length > 0);
}

function rosterRow(seat, confirmed, nowMs, hrefOf) {
    const needs = needsPerson(seat, confirmed);

    return {
        key: keyOf(seat),
        seat_id: seat.seat_id,
        href: hrefOf(seat.seat_id),
        tier: !needs ? 'other' : isAsking(seat) ? 'needs' : 'stuck',
        group: needs ? GROUPS[0] : groupOf(seat, confirmed),
        state: confirmed ? seat.render_state : 'unconfirmed',
        chip: chipOf(seat, confirmed),
        name: seat.seat_id,
        task: taskFacts(seat.task)?.title ?? NO_TASK,
        ...(confirmed ? lineOf(seat, nowMs) : { doing: GLANCE_LINE.unconfirmed, age: null }),
        flags: flagsOf(seat, confirmed, nowMs),
    };
}

/** What a seat that needs nobody is listed under; *Away* is every one the page cannot say is there now. */
function groupOf(seat, confirmed) {
    return confirmed ? worded({ working: 'Working', idle: 'Resting', unknown: 'Resting' }, seat.render_state, 'Away') : 'Away';
}

/** ⛔ Whether the seat is confirmed is asked first: its `render_state` is only what was last read. */
function chipOf(seat, confirmed) {
    if (!confirmed) {
        return GLANCE_UNCONFIRMED;
    }

    if (isThinking(seat)) {
        return GLANCE_THINKING;
    }

    if (seat.render_state === 'offline' && lastReceipt(seat) === null) {
        return GLANCE_NEVER_REPORTED;
    }

    return Object.hasOwn(GLANCE_STATE, seat.render_state) ? GLANCE_STATE[seat.render_state] : UNRECOGNISED;
}

function lastReceipt(seat) {
    return seat.delivery?.last_receipt_at ?? null;
}

const since = (instant, nowMs) => (nowMs === null ? null : ageFrom(instant, nowMs));

function lastActivity(seat, nowMs) {
    const received = seat.activity?.last_received_at ?? null;

    return received === null ? NO_ACTIVITY_YET : lastActivityLine(received, nowMs);
}

/**
 * What the agent is doing, and for how long. ⛔ `blocked_since` is the seat's own clock: it is shown as a time of day and
 * no duration is taken from it.
 */
function lineOf(seat, nowMs) {
    const said = (doing, age = null) => ({ doing, age });

    switch (seat.render_state) {
        case 'blocked':
            return said(`needs you since ${clockTime(seat.blocked_since).slice(0, 5)}`, lastActivity(seat, nowMs));
        case 'stalled':
            return said(worded(API_ERROR_PHRASE, seat.api_error_type, GLANCE_LINE.stalled), lastActivity(seat, nowMs));
        case 'working':
            return workLine(seat, nowMs);
        case 'idle':
            return said(null, lastActivity(seat, nowMs));
        case 'unknown':
            return said((seat.unknown_reason ?? null) === null
                ? GLANCE_LINE.unknown_no_reason
                : worded(UNKNOWN_REASON, seat.unknown_reason, GLANCE_LINE.unknown_reason));
        case 'stale':
        case 'offline':
            return said(null, quietFor(since(lastReceipt(seat), nowMs)));
        default:
            return said(worded(GLANCE_LINE, seat.render_state, null));
    }
}

/**
 * A `working` seat's open call: its step's words and for how long, or only how long where the step has none. With no call
 * open, when the seat was last active.
 */
function workLine(seat, nowMs) {
    if ((seat.action ?? null) === null) {
        return { doing: null, age: lastActivity(seat, nowMs) };
    }

    const doing = stepLine(seat.step);
    const age = since(seat.action.started_received_at, nowMs);

    return { doing, age: doing === null && age !== null ? `running for ${age}` : age };
}

const quietFor = (age) => (age === null ? null : `not heard from for ${age}`);

const worded = (words, raw, otherwise) => (Object.hasOwn(words, raw) ? words[raw] : otherwise);

/** What is worth a look on a card, whatever its state: a nearly full context, a long call, then the agent's own faults. */
function flagsOf(seat, confirmed, nowMs) {
    const badges = seat.badges ?? [];
    const named = Object.keys(GLANCE_BADGE).filter((id) => badges.includes(id));
    const others = badges.length - named.length;
    const longest = since(seat.longest_open_call?.started_received_at ?? null, nowMs);

    return [
        ...(confirmed && isContextFull(seat) ? [`⚑ context ${Math.floor(seat.context.used_pct)} % full`] : []),
        ...(confirmed && hasLongCall(seat, nowMs) ? [`⚑ a call running ${longest}`] : []),
        ...named.map((id) => `⚑ ${GLANCE_BADGE[id]}`),
        ...(others > 0 ? [`⚠ +${others}`] : []),
    ];
}
