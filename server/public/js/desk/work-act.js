/**
 * THE WORK ACTS — `docs/design/FLOOR.md § 6.9`: what a working agent is seen doing, chosen from one held seat object.
 * Pure: it reads no clock and draws nothing. The desk render puts the answer on its model, the layout stands the act's
 * prop on the desk, and `./act-dwell.js` says how long a prop stands.
 *
 * ⛔ AN ACT IS THE AGENT'S OWN TOOL, AND A HELPER'S COMMAND IS NEVER DRAWN AS ONE. An agent with no command of its own
 * open that waits on helpers acts out the waiting (`delegate`), whatever the helpers are running.
 */

import { DESK, THINKING, isThinking } from './desk-poses.js';

/** The act of every tool § 5.1's phrase table names, by its `tool_name` — the bubble's own list (`./task-bubble.js`'s `STEP_PHRASES`). */
export const ACT_OF_TOOL = Object.freeze({
    Read: 'read',
    Write: 'write',
    Edit: 'write',
    Grep: 'search',
    Glob: 'search',
    WebFetch: 'browse',
    WebSearch: 'browse',
    TodoWrite: 'plan',
    TaskCreate: 'plan',
    TaskUpdate: 'plan',
    TaskList: 'plan',
    Bash: 'run',
    AskUserQuestion: 'question',
});

/** Any tool that table does not name, every `mcp__*` one included. */
export const ANY_OTHER_ACT = 'tool';

/** The tools that hand work to a helper: calling one is waiting on it. */
export const DISPATCH_TOOLS = Object.freeze(['Agent', 'Task']);

/** The acts with nothing on the desk: the character's pose is the whole of them. */
const BARE_ACTS = Object.freeze(['think', 'work']);

const pictured = ({ pose }, glyph, clip) => Object.freeze({ pose, glyph, clip });
const TYPING = pictured(DESK.working, DESK.working.glyph, 'work');
const reading = (clip) => pictured(DESK.working, 'reading', clip);

/**
 * How each act is drawn. On the 2-D floor, its pose and glyph: the character tree draws the face from the two
 * (`expressionOf()`). On the 3-D floor, its `clip`: the poses the body steps through (`resources/characters/creatures-3d.js`'s
 * `CLIPS`).
 */
export const PICTURE_OF_ACT = Object.freeze({
    think: pictured(THINKING, THINKING.glyph, 'think'),
    write: TYPING,
    read: reading('read'),
    search: reading('search'),
    browse: reading('consult'),
    run: TYPING,
    plan: reading('consult'),
    question: pictured(DESK.working, 'asking', 'present'),
    [ANY_OTHER_ACT]: TYPING,
    delegate: pictured(DESK.working, 'watching', 'delegate'),
    work: TYPING,
});

/** § 7.1's glyph of a desk by the glyph it is drawn with: an act's is its face's name, and what a desk prints is its state's. */
export function stateGlyph(drawn) {
    return Object.values(PICTURE_OF_ACT).some(({ pose, glyph }) => pose === DESK.working.pose && glyph === drawn) ? DESK.working.glyph : drawn;
}

/** Whether an open call is a helper's and not the agent's own: either label the wire sends for one is enough (§ 5.6). */
export function isHelperCall(action) {
    return action !== null && (action.agent_scope === 'subagent' || (action.parent_call_id ?? null) !== null);
}

/**
 * The tool of a command the agent itself has open, or `null`. Its newest command is `step`; one that is still running after
 * a newer one finished is the open call, when that call is neither a helper's nor the call that waits on one.
 */
export function ownTool(seat) {
    if (seat.step?.open === true) {
        return seat.step.tool_name;
    }

    const action = seat.action ?? null;

    return action === null || isHelperCall(action) || DISPATCH_TOOLS.includes(action.tool_name) ? null : action.tool_name;
}

/**
 * Whether the time of the seat's open call may stand beside its step's words: the step is that call, or there is no step.
 * The wire gives the step no start time and no call id. Its newest own command is `step`, so an open call that is the
 * agent's own and has the open step's tool is that command.
 */
export function timesStep(seat) {
    const step = seat.step ?? null;

    return step === null || (step.open === true && seat.action?.tool_name === step.tool_name && !isHelperCall(seat.action));
}

/** The act of a seat (§ 6.9's table), or `null` for one that is not `working`. */
export function workAct(seat) {
    if (seat.render_state !== 'working') {
        return null;
    }

    if (isThinking(seat)) {
        return 'think';
    }

    const tool = ownTool(seat);

    if (tool !== null) {
        return Object.hasOwn(ACT_OF_TOOL, tool) ? ACT_OF_TOOL[tool] : ANY_OTHER_ACT;
    }

    return isHelperCall(seat.action ?? null) || seat.subagents_open >= 1 ? 'delegate' : 'work';
}

/** The prop an act stands on the desk — its own name in `resources/floor/acts.js` — or `null` for one with none, and for no act. */
export function propOfAct(act) {
    return act === null || BARE_ACTS.includes(act) ? null : act;
}
