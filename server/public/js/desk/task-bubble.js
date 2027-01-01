/**
 * The desk's THOUGHT BUBBLE — what the agent is working on, in up to four lines: `docs/design/FLOOR.md
 * § 5.1`'s bubble rules, over the seat object's `task`, `step`, `subagents`, `subagents_open` and
 * `session.project_label`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ EVERY DECISION THE BUBBLE MAKES IS IN THIS FILE. Whether one is drawn at all, what text it
 * holds, where the text is cut, and where a bubble sits when two of them would collide are all
 * decided here and are exercised under `node` by `tests/Feature/Desk`. What is NOT here is a DOM
 * half, and that is deliberate rather than unfinished: the drawing layer is Appendix B row 14's —
 * `floor/scene.js` lays each desk's bubble out through `bubbleLayout` below, and `floor/painter.js`
 * draws it and supplies the MEASURER (`measurer()`), in the harness the fixture's. A DOM half
 * written here would be a second drawing of the one bubble. What the floor page needs from this
 * module is a model it can draw and a measurer it must supply — see `bubbleLayout` below.
 *
 * ⛔ THE BUBBLE REPLACES THE TEXT CHIP; IT DOES NOT JOIN IT (§ 5.1, rule 1). "A chip surviving
 * beside a bubble would be one fact drawn twice", which § 2.4's one-rendered-form-per-fact rule
 * refuses. There is no chip in this tree to delete — the desk is being built with the bubble as
 * its only `task` form — and this line is the next reader's warning not to add one.
 *
 * ⛔ NOTHING HERE MOVES (§ 5.1, rule 6): the bubble "appears, changes and disappears on the frame
 * the delta is applied, with no fade, no drift, no bob and no float", which is why the amendment
 * needed no § 6.2 animation row. So this module holds NO timer, NO interval, NO frame callback
 * and NO transition, and the desk suite re-mints exactly that defect to prove the guard can
 * fail. § 5.1 refuses the upstream bubble's 0.15 / 1.2 / 0.3 s state machine outright and says
 * why: a fade-out on a timer destroys rule 2, because *no bubble* would then mean "there is nothing
 * to say, OR the linger expired", and a null render two different facts produce is not a null
 * render at all.
 *
 * ⛔ IT READS `step`, NEVER `action`. `action` is the newest OPEN call and may be a helper's; `step` is
 * the main agent's latest command, kept by the server after it finishes until the next one or the next
 * prompt (D2 § 4.11), so a line read from it neither blanks between commands nor names a helper's work.
 */

import { taskFacts } from '../wire/task.js';
import { isRenderState } from '../lobby/render-state.js';

/**
 * The `render_state` members whose desk draws NO CHARACTER — read out of § 7.1's **Desk**
 * column, whose cells for these three are "**empty chair**, desk dimmed", "empty chair, desk
 * dark" and "**no desk**". Every other member's cell puts a character at the desk.
 *
 * ⛔ THIS IS A RESTATEMENT OF A MARKDOWN TABLE AND IT IS GUARDED, NOT TRUSTED. A browser cannot
 * read § 7.1, so the set cannot be deleted in favour of a pointer; the desk suite re-derives it
 * from `FLOOR.md` on every run and set-differences it against this array IN BOTH DIRECTIONS,
 * exactly as `LobbyMemberSetMatchesTheDocumentTest` does for § 7.1's member list.
 * ⛔ AND IT IS A DERIVED SET, NOT A PUBLISHED ONE — § 7.1 publishes the cells, not this
 * partition of them — which is why the guard parses the CELLS rather than comparing against a
 * hand-written expected list that would be a third copy free to agree with this one.
 */
export const NO_CHARACTER_STATES = Object.freeze(['stale', 'offline', 'retired']);

/**
 * § 5.1 rule 3: "A desk that draws no character draws no bubble … A bubble floating over an
 * empty chair would draw a thinker who is not there."
 *
 * ⛔ AN UNRECOGNISED `render_state` DRAWS NO CHARACTER EITHER, and this is a reading taken rather
 * than a rule quoted — § 7.1's Desk column is defined over its ten members and says nothing about
 * an eleventh. The bubble is ANCHORED to the character, so a state whose desk this document does
 * not describe is a state with no known anchor, and drawing over it would claim a thinker the
 * page cannot know is there. The fact is not lost: § 5.4's unrecognised render is the DESK's to
 * draw (it carries the raw string and says it is unrecognised) and the drill-down still carries
 * `task` at full fidelity.
 */
export function deskDrawsCharacter(renderState) {
    return isRenderState(renderState) && !NO_CHARACTER_STATES.includes(renderState);
}

/**
 * § 5.1 rule 4's character cap, on each line before it is measured, and the mark that makes a cut
 * visible: "a title too long for the bubble is truncated **with a mark**".
 *
 * ⚠ THE NUMBER IS THIS MODULE'S AND D3 PUBLISHES NONE — deliberately: "The cap's value is a
 * function of the art's type size and the zoom it is read at, neither of which § 10.4 specifies,
 * so a number written here would be a number about a drawing this document does not own", and
 * § 12 carries no row for it. The cut a viewer sees is usually the scene's, at the drawn width; this
 * cap bounds what the scene is handed to measure, and a reference ahead of a long title, or several
 * helpers' titles in one line, pass it.
 */
export const MAX_CHARS = 120;

/** The mark itself — one character, so the cut stays inside the cap rather than beside it. */
export const TRUNCATION_MARK = '…';

/** The separator between a card's reference and its title. */
export const REF_SEPARATOR = ' — ';

/** What stands between two helpers' titles. */
const TITLE_SEPARATOR = ' · ';

/** § 5.1's four slots: the most lines a bubble draws, on either floor. */
export const BUBBLE_SLOTS = 4;

/**
 * § 5.1's slot order, as the number of lines the headline may take over `under` lines below it: its first line is
 * always drawn, every line below it comes next, and its further lines take the slots left, up to `most`.
 */
export function headlineLines(under, most) {
    return Math.min(most, BUBBLE_SLOTS - under);
}

/** The place of the step's file name in a phrase, and what is said there when the wire names none. */
const FILE_SLOT = '<file>';
const NO_FILE = 'a file';

/**
 * § 5.1's phrase table: what a step with no purpose to draw is said to be doing, by its `tool_name`.
 *
 * ⛔ A COPY OF A MARKDOWN TABLE, GUARDED: `TheBubbleSpeaksTheDocumentsStepPhrasesTest` holds it to § 5.1's in both
 * directions. A phrase never carries the command itself, which is the monitor's to show.
 */
export const STEP_PHRASES = Object.freeze({
    Read: `Reading ${FILE_SLOT}`,
    Write: `Writing ${FILE_SLOT}`,
    Edit: `Editing ${FILE_SLOT}`,
    Grep: 'Searching the code',
    Glob: 'Searching the code',
    WebFetch: 'Looking something up online',
    WebSearch: 'Looking something up online',
    TodoWrite: 'Updating its to-do list',
    TaskCreate: 'Updating its to-do list',
    TaskUpdate: 'Updating its to-do list',
    TaskList: 'Updating its to-do list',
    Bash: 'Running a command',
    AskUserQuestion: 'Asking a question',
});

/** The same table's last row: any tool it does not name, every `mcp__*` one included. */
export const ANY_OTHER_TOOL = 'Using a tool';

/** The mark the reporter's redactor leaves where it removed something; no purpose holding one is drawn as words. */
const REDACTION_MARK = '‹';

/** § 5.1's prefixes: when the step was, in one word. */
export const PREFIX = Object.freeze({ now: 'Now: ', last: 'Last: ', asking: 'Asking: ' });

/** A wire string that says something, or `null` — a blank one is no line. */
function words(value) {
    return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * One line's text, cut at `MAX_CHARS` with the mark. By CODE POINT rather than by UTF-16 unit, so a cut never splits an
 * astral character into a replacement glyph; the mark is inside the cap, so the text is never longer than it.
 */
function capped(full) {
    const points = [...full];

    if (points.length <= MAX_CHARS) {
        return { text: full, truncated: false };
    }

    return {
        text: points.slice(0, MAX_CHARS - 1).join('') + TRUNCATION_MARK,
        truncated: true,
    };
}

/**
 * The task as a headline: `card#N — title` for a board card, the title alone for the agent's own to-do, `null` for
 * every other tier. A `telemetry` task is the raw action, which the step says in words.
 *
 * ⛔ THE REFERENCE IS TEXT, never a link (§ 5.2; `wire/task.js`).
 */
function taskHeadline(facts) {
    const title = words(facts?.title);

    if (title === null || !['board_card', 'todo'].includes(facts.source)) {
        return null;
    }

    const ref = facts.source === 'board_card' ? words(facts.ref) : null;

    return ref === null ? title : ref + REF_SEPARATOR + title;
}

/** § 5.1's phrase for a step, its file named when the wire names one. */
function stepPhrase(step) {
    const phrase = Object.hasOwn(STEP_PHRASES, step.tool_name) ? STEP_PHRASES[step.tool_name] : ANY_OTHER_TOOL;

    return phrase.replace(FILE_SLOT, () => words(step.file) ?? NO_FILE);
}

/**
 * The step's text: what the command is for, or its phrase, behind the prefix that says when — `null` with no step.
 *
 * ⛔ THE PREFIX READS THE STEP's OWN CALL AND ITS OWN SESSION's TURN, never the seat's `open_turn` or `open_calls`,
 * which another session or a helper may hold: a command running in a resumed session is running, whatever they say.
 *
 * @param {boolean} headline whether the step is the bubble's first line, where a current step needs no prefix
 */
function stepText(step, headline) {
    if ((step ?? null) === null) {
        return null;
    }

    const said = words(step.purpose);
    const purpose = said === null || said.includes(REDACTION_MARK) ? null : said;
    const text = purpose ?? stepPhrase(step);

    if (step.asked === true && purpose !== null) {
        return PREFIX.asking + text;
    }

    if (step.open !== true && step.turn_open !== true) {
        return PREFIX.last + text;
    }

    return headline ? text : PREFIX.now + text;
}

/** What a seat's current step is said to be doing on a line of its own, `null` with no step: the bubble's own words. */
export function stepLine(step) {
    return stepText(step, true);
}

/** The same words behind the prefix that says when, for a line under a heading of its own; of an agent that is not there, *Last: …*. */
export function stepWhen(step, there) {
    return stepText((step ?? null) === null || there ? step : { ...step, open: false, turn_open: false, asked: false }, false);
}

/**
 * The helpers' text, `null` with none: how many (`subagents_open`, which counts past the array's cap), and the titles
 * the wire carries, in its order.
 */
function helpersText(seat) {
    const open = seat.subagents_open;

    if (!Number.isInteger(open) || open < 1) {
        return null;
    }

    const titles = (seat.subagents ?? []).map((helper) => words(helper.title)).filter((title) => title !== null);
    const count = open === 1 ? '1 helper' : `${open} helpers`;

    if (titles.length === 0) {
        return count;
    }

    return `${open === 1 ? 'Helper' : count}: ${titles.join(TITLE_SEPARATOR)}`;
}

/** The foot line's text: the shared degraded note, else the project the session runs in, else `null`. */
function footText(facts, seat) {
    const project = words(seat.session?.project_label);

    return facts?.degraded_note ?? (project === null ? null : `in ${project}`);
}

/**
 * The bubble for one seat, or `null` for no bubble at all.
 *
 * ⛔ ONE `null` FOR EVERY ABSENCE, ON PURPOSE: a seat with nothing to headline and a desk with no character (rule 3)
 * are different facts with the SAME render, and a caller that could tell them apart is a caller that could draw them
 * apart. The project alone is no bubble: it says where, and never what.
 *
 * What it carries when it is drawn:
 *   - `text` / `truncated` — the headline: the first of the board card, the to-do, the step and the helpers there is.
 *   - `step`, `helpers`, `foot` — one line each under it, in that order, or `null`. A fact that is the headline is
 *     never repeated below it.
 *
 * ⚠ `task.source` AND `task.as_of` ARE NOT CARRIED (§ 5.1): the desk tells a board card by its reference, and the
 * drill-down renders both members at full fidelity.
 */
export function taskBubble(seat) {
    if (!deskDrawsCharacter(seat?.render_state)) {
        return null;
    }

    const facts = taskFacts(seat?.task ?? null);
    const task = taskHeadline(facts);
    const step = stepText(seat.step, task === null);
    const helpers = helpersText(seat);
    const headline = task ?? step ?? helpers;

    if (headline === null) {
        return null;
    }

    const under = (text) => (text === null || text === headline ? null : capped(text).text);

    return {
        ...capped(headline),
        step: under(step),
        helpers: under(helpers),
        foot: under(footText(facts, seat)),
    };
}

/** The lines under a bubble's headline, in § 5.1's slot order. */
export function linesUnder(bubble) {
    return [bubble.step, bubble.helpers, bubble.foot].filter((line) => line !== null);
}

/** The gap left between two bubbles the resolver has to part. Layout, and this module's own. */
export const SEPARATION_GAP_PX = 6;

/**
 * § 5.1 rule 5: "Two bubbles that would overlap are separated DETERMINISTICALLY, and the
 * separation carries no fact. The resolution is a pass over the **base** rects — the desks' own
 * geometry, in a fixed order — rather than over already-displaced ones, so two browsers
 * rendering one fleet place them identically with nothing stored."
 *
 * @param bubbles  the bubbles to place, each `{ install_id, seat_id, anchor, text }` — the
 *                 anchor is the character's own point, in the floor's coordinates, and the box
 *                 is raised from it. Input ORDER is not read: the pass runs in § 3.1's identity
 *                 order, `(install_id, seat_id)`, which is the only fixed order this page has.
 * @param measure  the page's own text measurement, `(text, bubble) => ({ w, h })` — the bubble is
 *                 passed too, so a measurer may size a box of more than one line.
 *
 * ⛔ THE MEASURER IS REQUIRED AND IS NEVER DEFAULTED. Rule 4: "the box is never sized from a
 * guess at the text's width", because "a box of fixed width would meet [the bound] by SILENTLY
 * CLIPPING, and a title clipped with no mark is read as the whole title — a claim about the wire
 * the wire did not make". A default here would be that guess, so a caller with nothing to
 * measure with gets a throw rather than a plausible number.
 *
 * ⛔ EVERY COLLISION IS TESTED BETWEEN BASE RECTS, INCLUDING FOR THE ONES ALREADY LIFTED.
 * Resolving against displaced rects is what makes a layout depend on its own output: a
 * neighbour's title changing would then walk a cascade across the floor, and "a bubble does not
 * jitter when a neighbour's title changes". A bubble's displacement is a function of the BASE
 * geometry alone and carries no fact about its seat.
 */
export function bubbleLayout(bubbles, measure) {
    if (typeof measure !== 'function') {
        throw new TypeError("bubbleLayout needs the page's own text measurer — § 5.1 rule 4 forbids sizing a bubble from a guess");
    }

    const ordered = [...bubbles].sort((a, b) => (identity(a) < identity(b) ? -1 : 1));

    const base = ordered.map((bubble) => {
        // The measurer is handed the bubble as well as its text, so a caller whose bubble carries
        // more than one line measures the box it will draw rather than the first line of it.
        const { w, h } = measure(bubble.text, bubble);

        return {
            install_id: bubble.install_id,
            seat_id: bubble.seat_id,
            // Centred on the character and sitting above it: the anchor is the bubble's own
            // bottom edge, which is the point rule 3 anchors to.
            x: bubble.anchor.x - w / 2,
            y: bubble.anchor.y - h,
            w,
            h,
        };
    });

    return base.map((rect, i) => {
        let lifted = 0;

        for (let j = 0; j < i; j++) {
            if (overlaps(rect, base[j])) {
                lifted++;
            }
        }

        return { ...rect, y: rect.y - lifted * (rect.h + SEPARATION_GAP_PX), lifted };
    });
}

/** § 3.1's key, and the whole of it: the pair, in a form that sorts. */
function identity(bubble) {
    return [bubble.install_id, bubble.seat_id].join(' ');
}

/** Rect intersection, exclusive on the edges: two boxes that merely touch do not overlap. */
function overlaps(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
