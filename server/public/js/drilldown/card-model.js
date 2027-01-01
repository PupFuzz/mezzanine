/**
 * WHAT THE AGENT CARD SAYS BEFORE ITS DETAILS ARE OPENED — `docs/design/FLOOR.md` § 4.3: the head, the warnings, the plain
 * words beside the task, what the agent is doing now, and the newest activity. Pure, and read off the seat object, its desk
 * model and the timeline's rows; `drilldown-model.js` carries it as `card`, beside the readings in their raw form.
 */

import { deskCurrency } from '../desk/desk-render.js';
import { faceOf } from '../desk/desk-poses.js';
import { agentLine } from '../desk/roster.js';
import { GLANCE_BADGE, GLANCE_LINE, chipOf, worded } from '../desk/state-words.js';
import { deskDrawsCharacter, stepWhen } from '../desk/task-bubble.js';
import { timesStep } from '../desk/work-act.js';
import { quietAgeLine } from '../wire/age-readout.js';
import { clockTime } from '../wire/clock.js';
import { isAsking } from '../wire/needs-person.js';
import { NOT_REPORTED } from '../wire/null-render.js';

/** Where the task came from, by `task.source`; a tier the page does not know has no words here and is raw in Details. */
export const TASK_FROM = Object.freeze({
    board_card: 'from the task board',
    todo: 'from its to-do list',
    telemetry: 'from what it is doing now',
});

/** An event's kind in plain words, which say no more than the kind does; any other kind is its raw value. */
export const PLAIN_KIND = Object.freeze({
    'turn.start': 'Started a turn',
    'turn.end': 'Turn ended',
    'tool.start': 'Started a tool',
    'tool.end': 'A tool ended',
    'subagent.spawn': 'A helper started',
    'subagent.stop': 'A helper stopped',
    'compaction.start': 'Began tidying its memory',
    'compaction.end': 'Finished tidying its memory',
    'attention.request': 'Asked for a person',
    'attention.resolved': 'No longer waiting',
    'session.start': 'Session started',
    'session.end': 'Session ended',
});

/** How many of the newest activity rows the card shows until *Older activity* is pressed. */
export const NEWEST_ROWS = 5;

/** Whose clock the activity's times are read on, said once over the list. */
export const AGENT_CLOCK = "times by the agent's clock";

/** The summary of Details, after its dash. */
export const DETAILS = 'technical readings';
export const DETAILS_FAILED = 'some readings could not be loaded';

const join = (parts) => parts.filter((part) => part !== null).join(' · ') || null;

/**
 * @param {object} seat  the composed seat
 * @param {object} desk  its desk model (`desk/desk-render.js`)
 * @param {{nowMs: number|null, currency: string|null, selftest: list<string>}} read  the panel's clock, the raw currency
 *        line where the state has one, and the self-tests that failed
 */
export function cardModel(seat, desk, { nowMs, currency, selftest }) {
    const confirmed = !desk.unconfirmed;
    const there = confirmed && deskDrawsCharacter(seat.render_state);

    return {
        there,
        face: faceOf(seat, confirmed),
        state: confirmed ? seat.render_state : 'unconfirmed',
        chip: chipOf(seat, confirmed),
        line: headLine(seat, confirmed, nowMs),
        warnings: [
            currency === null ? null : deskCurrency(seat),
            desk.lag?.glance ?? null,
            seat.enabled === false ? GLANCE_LINE.disabled : null,
            ...selftest.map((name) => `Reporter self-test failed: ${name}`),
        ].filter((line) => line !== null),
        // An id the page does not know is listed raw among the unrecognised values.
        badges: (seat.badges ?? []).filter((id) => Object.hasOwn(GLANCE_BADGE, id)).map((id) => ({ id, text: GLANCE_BADGE[id] })),
        task_from: worded(TASK_FROM, seat.task?.source, null),
        doing: stepWhen(seat.step, there) ?? NOT_REPORTED,
        step_timed: timesStep(seat),
    };
}

/**
 * The line beside the chip: the roster's, but for what the card says on a line of its own — a working agent's step and
 * the sentence for a reporter that is off — where it is only when the agent was last active. An agent that is asking while a
 * call is open may have had its answer: nothing on the wire says so until the call ends.
 */
function headLine(seat, confirmed, nowMs) {
    if (confirmed && (seat.render_state === 'working' || seat.render_state === 'disabled')) {
        return quietAgeLine(seat.activity ?? null, nowMs);
    }

    const { doing, age } = agentLine(seat, confirmed, nowMs);

    if (!confirmed || !isAsking(seat)) {
        return join([doing, age]);
    }

    const clock = clockTime(seat.blocked_since ?? null) === null ? '' : " (agent's clock)";
    const answered = seat.open_calls > 0 ? ' — it may already be answered' : '';

    return join([`${doing}${clock}${answered}`, age]);
}

/**
 * The activity as the card draws it, over every row held.
 *
 * @param {list<object>} events  newest first, as the timeline sends them
 * @param {boolean} all  whether the viewer has asked for more than the newest
 * @param {string|null} next  the server's cursor for the page after them
 */
export function plainActivity(events, all, next) {
    const shown = all ? events : events.slice(0, NEWEST_ROWS);

    return {
        plain: shown.map(({ kind, event_time: at }) => ({ time: clockTime(at ?? null), text: worded(PLAIN_KIND, kind, kind ?? NOT_REPORTED) })),
        more: shown.length < events.length || next !== null,
    };
}
