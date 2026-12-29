/**
 * The probe the PHP suite drives the DESK's thought bubble through — `node`, no dependencies,
 * no network, no DOM.
 *
 * ⛔ IT IMPORTS THE SHIPPED MODULE AND RE-IMPLEMENTS NOTHING. The module directory is argv[2],
 * so the same probe runs against `public/js/desk` and against a MUTATED COPY of it in a temp
 * directory — which is how every planted control in `tests/Feature/Desk` re-mints its defect
 * against the real code rather than against a second copy of the logic.
 *
 * stdin  — JSON: `{ "seat": <a seat object>, "seats": [<a seat object>, …],
 *                   "character_probe": ["working", …],
 *                   "acts": [{ "seat": <a whole seat object>, "missing": false }, …], "now_ms": N,
 *                   "layout": { "bubbles": [...], "char_w": 10, "line_h": 20,
 *                               "no_measurer": false } }`
 * stdout — JSON: `{ "bubble", "bubbles", "characters", "no_character_states", "max_chars",
 *                   "truncation_mark", "acts", "act_of_tool", "layout", "measurer_error", "words" }`, where `words` is
 *          every published string `desk-render.js` restates — § 7.1's state sentences and its
 *          `unknown_reason` sentences, § 7.6's `api_error_type` phrases, the Desk column's pictures,
 *          and the few single words § 7.2, § 7.3 and § 5.6 fix — for the guard that holds them to
 *          the document; `phrases` and `any_other_tool` are the bubble's copy of § 5.1's phrase table.
 *
 * ⚠ THE MEASURER IS THE PROBE'S, AND THAT IS THE POINT. `docs/design/FLOOR.md § 5.1` rule 4
 * requires the box to be sized from MEASURED text and forbids a guess, so the module takes the
 * measurement as an argument and there is nothing about a font on this host to take it from.
 * The stub here is `w = characters × char_w`, which is a measurement of the fixture rather than
 * of a drawing — it exercises the rule that the module never invents one.
 *
 * Any throw exits non-zero with the message on stderr, EXCEPT the measurer refusal, which is a
 * stated outcome and is reported as `measurer_error`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];

if (typeof dir !== 'string' || dir === '') {
    console.error('usage: node desk-probe.mjs <module-dir>  (JSON payload on stdin)');
    process.exit(2);
}

const url = (file) => pathToFileURL(join(dir, file)).href;

const bubble = await import(url('task-bubble.js'));
const render = await import(url('desk-render.js'));
const poses = await import(url('desk-poses.js'));
const work = await import(url('work-act.js'));
const absence = await import(url('../wire/null-render.js'));
const glance = await import(url('state-words.js'));
const { deskAgeReadout } = await import(url('../wire/age-readout.js'));

const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');

let layout = null;
let measurerError = null;

if (payload.layout) {
    const charW = payload.layout.char_w ?? 10;
    const lineH = payload.layout.line_h ?? 20;
    const measure = (text) => ({ w: [...text].length * charW, h: lineH });

    try {
        layout = bubble.bubbleLayout(
            payload.layout.bubbles ?? [],
            payload.layout.no_measurer === true ? null : measure,
        );
    } catch (error) {
        measurerError = error.message;
    }
}

console.log(JSON.stringify({
    bubble: bubble.taskBubble(payload.seat ?? null),
    bubbles: (payload.seats ?? []).map((seat) => bubble.taskBubble(seat)),
    phrases: bubble.STEP_PHRASES,
    any_other_tool: bubble.ANY_OTHER_TOOL,
    // Positional rather than keyed, so a probe of `null` or of a non-string is expressible.
    characters: (payload.character_probe ?? []).map((state) => bubble.deskDrawsCharacter(state)),
    no_character_states: [...bubble.NO_CHARACTER_STATES],
    max_chars: bubble.MAX_CHARS,
    truncation_mark: bubble.TRUNCATION_MARK,
    models: (payload.models ?? []).map(({ seat, missing = false }) => {
        const { chip, desk_label: line, desk_currency: before, lag } = render.deskModel(seat, deskAgeReadout(seat, payload.now_ms), { missing });

        return [chip, line, before, lag?.glance ?? null];
    }),
    // Each seat's act on its desk (§ 6.9), whether the desk moves and on which row, and its monitor's *a helper's call* mark
    // beside the test the act reads.
    acts: (payload.acts ?? []).map(({ seat, missing = false }) => {
        let model;

        try {
            model = render.deskModel(seat, deskAgeReadout(seat, payload.now_ms), { missing });
        } catch {
            // an act the table does not hold has no picture: the answer carries no `act`, which is no act of the table
            return { row: null, motion: null, subagent_call: null, helper_call: null };
        }

        return {
            act: model.act,
            row: model.held?.animation_id ?? null,
            motion: model.held?.motion ?? null,
            subagent_call: model.monitor.subagent_call,
            helper_call: work.isHelperCall(seat.action ?? null),
        };
    }),
    act_of_tool: work.ACT_OF_TOOL,
    layout,
    measurer_error: measurerError,
    words: {
        label: render.LABEL,
        unknown_reason: render.UNKNOWN_REASON,
        api_error_phrase: render.API_ERROR_PHRASE,
        desk: poses.DESK,
        sending_nothing: render.SENDING_NOTHING,
        oldest_badge_since: render.OLDEST_BADGE_SINCE,
        no_data_yet: absence.NO_DATA_YET,
        dash: render.DASH,
        glance_state: glance.GLANCE_STATE,
        glance_badge: glance.GLANCE_BADGE,
        glance_line: glance.GLANCE_LINE,
    },
}, null, 2));
