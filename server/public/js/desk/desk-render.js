/**
 * The DESK RENDER — `docs/design/FLOOR.md` Appendix B row 5: § 5.1's render map, § 7.1's ten state
 * renders with § 7.3's currency treatment and § 7.4's frozen-fold render, § 5.6's null render for
 * every member the desk draws, and § 8's side table. Gated by AT-D3-5 and AT-D3-14's desk half.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE DESK SWITCHES ON `render_state` AND ON NOTHING ELSE (§ 5.1: "The one field the desk's
 * appearance is switched on"). `activity_state` is drawn only UNDER a currency label on a desk that
 * is not `live` (§ 7.3, § 7.6). Switching on it instead is AT-D3-5's first RED: a `stale` seat
 * whose activity underneath is `idle` would draw a character peacefully asleep at a desk nobody
 * has heard from in eleven minutes — `D2-MUST` #2 broken at the last layer after two documents
 * held it.
 *
 * ⛔ EVERY DECISION IS HERE, AND THIS FILE IS PURE. It reads no clock, sets no timer and draws no
 * pixel: it turns one held seat object, the ages the 1 s tick already rendered for it
 * (`wire/age-readout.js`), and two facts only the client protocol holds — whether it can still
 * confirm the seat (§ 2.3 row 5) and when the seat's `derivation` block was delivered (§ 2.4's
 * stamp rule) — into a model of one desk. `desk/desk-floor.js` is what runs it over the floor and
 * records its held renders; a drawing layer draws what the model says and decides nothing.
 * There is no browser on the build host, so a decision made in a drawing layer is a decision no
 * test reaches.
 *
 * ⛔ THE STRINGS BELOW RESTATE PUBLISHED TABLES AND ARE GUARDED, NOT TRUSTED. A browser cannot read
 * FLOOR.md, so § 7.1's state sentences and seven `unknown_reason` sentences and § 7.6's twelve
 * `api_error_type` phrases are copies in `./state-words.js`, which this module re-exports — and
 * `Tests\Feature\Desk\TheDeskSpeaksTheDocumentsWordsTest` re-derives each of them from the
 * document on every run and set-differences both directions. § 7.1's cells are WORKED INSTANCES
 * (its own convention: "never a rule"), so what is copied is each cell's fixed words — the values
 * spliced into them come from the fields § 5.1 names, through § 2.4's formats.
 *
 * ⚠ WHAT IS NOT HERE, named rather than left as a silence:
 *   · WHICH § 6.2 ROW A HELD RENDER IS, AND WHAT IT LOOKS LIKE. `wire/animation-set.js` holds
 *     the closed set — each row's class, its § 6.4 form and whether it loops at all — and
 *     `heldRendering()` below is what turns this file's one input into that row's rendering. What
 *     is THIS file's is the § 7.3 TREATMENT: whether a lag, a `config_invalid` reporter, an
 *     unrecognised state or a desk with nobody at it permits the render's loop to run. The edge
 *     animations and the frames a loop is actually drawn at are the set's and a drawing layer's.
 *   · (Since Appendix B step 8, every one of § 7.6's six member sets is membership-tested here —
 *     `unrecognisedValues()` below — and a desk carrying any value outside its set is treated as
 *     not-current: its loop stops and the value is listed, raw, as unrecognised. AT-D3-11.)
 *   · The DRILL-DOWN's fidelity — the uncapped intern list, the transport, derivation and
 *     reporter blocks, the session — which is `drilldown/drilldown-model.js`'s (Appendix B step 10).
 *     The panel's header draws this file's label line and currency label rather than a copy of them
 *     (`deskModel`, `wasLabel`).
 */

import { isRenderState } from '../lobby/render-state.js';
import { clockTime } from '../wire/clock.js';
import { contextGauge, inTrayLevel } from '../wire/context-gauge.js';
import { SNACK_HELD, heldRendering } from '../wire/animation-set.js';
import { rebuildSlots } from './intern-slots.js';
import { ACTIVITY_STATES, BADGES, LINK_STATES } from '../wire/member-sets.js';
import { NO_DATA_YET, UNTITLED } from '../wire/null-render.js';
import { SEAT_CLOCK, derivationLagLine, pictureLagLine, seatClock } from '../wire/age-readout.js';
import { isAsking, isStuck } from '../wire/needs-person.js';
import { deskDrawsCharacter, taskBubble } from './task-bubble.js';
import { DESK, THINKING, isThinking } from './desk-poses.js';
import { PICTURE_OF_ACT, isHelperCall, workAct } from './work-act.js';
import {
    ACCOUNT_ERRORS, API_ERROR_PHRASE, DASH, GLANCE_LINE, GLANCE_NEVER_REPORTED, GLANCE_STATE, LABEL, UNKNOWN_REASON, UNRECOGNISED,
    apiErrorLine, blockedLine, chipOf, glanceReason, hourMinute, needsYouLine,
} from './state-words.js';

/**
 * § 7.1's Label stems and its seven `unknown_reason` sentences, § 7.6's twelve `api_error_type` phrases, the separator
 * and the unrecognised word, re-exported from `./state-words.js`, which the lobby and the roster read them from without
 * importing this module — so this module stays the desk's one import.
 */
export { API_ERROR_PHRASE, DASH, LABEL, UNKNOWN_REASON, UNRECOGNISED };

/** § 7.3's `config_invalid` row: "its activity render, with the badge and *sending nothing*". */
export const SENDING_NOTHING = 'sending nothing';

/** § 7.2's cluster line for `badges_since` — one line for the whole cluster, never per badge. */
export const OLDEST_BADGE_SINCE = 'oldest badge since';

/**
 * § 6.2's `held` rows, by the `render_state` each row's own condition names (and A4's, which adds
 * two more members). `null` is a state whose desk holds no render at all — § 7.1's Animation
 * column reads *none* for it.
 *
 * ⛔ WHICH OF THESE HOLDS MOTION IS NOT HERE. `wire/animation-set.js` answers that from each row's own § 6.2 Animation
 * cell, never from a list of ids kept beside this map.
 * `Tests\Feature\Floor\TheAnimationSetIsTheDocumentsClosedSetTest` re-derives this map itself
 * from § 6.2's held conditions.
 */
const HELD = Object.freeze({
    // A4 when the THINKING pose is drawn instead — the two are exclusive (§ 6.2's A3 row).
    working: 'A3',
    idle: 'A6',
    blocked: 'A7',
    stalled: 'A8',
    unknown: 'A9',
    catching_up: 'A15',
});

/**
 * § 7.1's Label line for one member, completed from the fields and ages its cell names.
 *
 * ⛔ A VALUE THE WIRE LEFT NULL IS NEVER SPLICED IN AS A WORD. `stale`/`offline` with a null
 * `delivery.no_data_since` read ***no data yet*** alone (§ 5.6, § 7.1's `offline` row) — never
 * *no data since null*, and never an age beside it. A `blocked` seat's `blocked_since` cannot be
 * null by D2 § 8.2.1's own tie, so no case is written for it beyond the bare state word § 7.1's
 * `working` row argues is "the only string that renders `render_state` and no second fact".
 */
function labelLine(state, seat, ages, dark) {
    switch (state) {
        case 'working':
        case 'catching_up':
        case 'disabled':
            return LABEL[state];
        case 'idle':
            // "the same readout under the state's own sentence, never a second wording" (§ 2.4).
            return ages.quiet_age === null ? LABEL.idle : LABEL.idle + DASH + ages.quiet_age;
        case 'blocked':
            return blockedLine(seat.blocked_since ?? null) ?? state;
        case 'stalled':
            return apiErrorLine(seat.api_error_type ?? null);
        case 'unknown':
            return unknownLine(seat.unknown_reason ?? null);
        case 'stale':
        case 'offline':
            return dark.age === null ? dark.since : dark.since + DASH + dark.age;
        default:
            return null;
    }
}

/** § 7.1's `unknown` row: "one sentence per `unknown_reason`" — raw and marked when unknown to us. */
function unknownLine(raw) {
    if (raw === null) {
        return 'unknown';
    }

    return Object.hasOwn(UNKNOWN_REASON, raw) ? UNKNOWN_REASON[raw] : `${raw} (${UNRECOGNISED})`;
}

/**
 * The dark desk's pair (§ 2.4's `dark-only` row): *no data since HH:MM:SS* from the version-bearing
 * `delivery.no_data_since`, a SERVER-clock timestamp that never ticks, and beside it the receipt
 * age the 1 s tick already rendered from `delivery.last_receipt_at`. On D2's word the two are one
 * instant on these two states, delivered twice — "once version-bearing and once not".
 */
function darkPair(seat, ages) {
    const since = clockTime(seat.delivery?.no_data_since ?? null);

    return {
        since: since === null ? NO_DATA_YET : `${LABEL.stale} ${since}`,
        // § 5.6: a never-reported seat's age "has nothing to draw and is not drawn".
        age: since === null ? null : ages.receipt_age,
    };
}

/**
 * § 7.3's *was:* currency label — § 7.6 owns the form: *was: working (last event 12:47, seat
 * clock)*. The parenthetical is `activity.last_event_time` as a labelled seat-clock TIMESTAMP and
 * never an elapsed time; with no last event it is not drawn (§ 5.6).
 */
export function wasLabel(seat) {
    const activity = seat.activity_state ?? null;
    const at = clockTime(seat.activity?.last_event_time ?? null);

    return at === null ? `was: ${activity}` : `was: ${activity} (last event ${at}, ${SEAT_CLOCK})`;
}

/**
 * THE DESK's STATE LINE (§ 7.1) — the label line in the words the desk DRAWS. The raw members stay on the label line, which
 * the drill-down and the desk list print (§ 5.4). A `blocked` seat's line leaves its last activity to the quiet age, the
 * row below it on the desk.
 */
function deskLabel(seat, ages, unconfirmed) {
    if (unconfirmed) {
        return GLANCE_LINE.unconfirmed;
    }

    switch (seat.render_state) {
        case 'working':
            return GLANCE_STATE.working;
        case 'idle':
            return glanceJoin(GLANCE_STATE.idle, ages.quiet_age);
        case 'blocked':
            return needsYouLine(seat);
        case 'stalled':
            return `${GLANCE_STATE.stalled}${DASH}${glanceReason(seat)}`;
        case 'unknown':
            return Object.hasOwn(UNKNOWN_REASON, seat.unknown_reason)
                ? UNKNOWN_REASON[seat.unknown_reason]
                : `${GLANCE_STATE.unknown}${DASH}${glanceReason(seat)}`;
        case 'catching_up':
        case 'disabled':
            return GLANCE_LINE[seat.render_state];
        case 'stale':
        case 'offline':
            return notHeardFrom(seat, ages);
        default:
            return UNRECOGNISED;
    }
}

/** § 7.5's dark desk: *not heard from since 14:18 · 11m*, the server's clock at both ends. */
function notHeardFrom(seat, ages) {
    const since = clockTime(seat.delivery?.no_data_since ?? null);

    return since === null ? GLANCE_NEVER_REPORTED : glanceJoin(`not heard from since ${hourMinute(since)}`, ages.silent_for);
}

const glanceJoin = (...parts) => parts.filter((part) => part !== null).join(' · ');

/**
 * The desk's CURRENCY LABEL (§ 7.3): *before that: working (12:47, agent's clock)*, a state the page does not know as
 * *unrecognised*. The *was:* label with the raw member is the drill-down's and the desk list's.
 */
export function deskCurrency(seat) {
    const word = ACTIVITY_STATES.has(seat.activity_state) ? GLANCE_STATE[seat.activity_state] : UNRECOGNISED;
    const at = clockTime(seat.activity?.last_event_time ?? null);

    return at === null ? `before that: ${word}` : `before that: ${word} (${hourMinute(at)}, agent's clock)`;
}

/**
 * § 7.4's lag line: *this state is N behind — as of HH:MM:SS*. The words before the dash are
 * § 2.4's wording table's (*this state is 1m 57s behind*), N is § 2.4's duration format over
 * `derivation.fold_lag_ms`, and the stamp is the `server_time` that DELIVERED the `derivation`
 * block (§ 2.4's stamp rule), because the number is `fetch-fresh` and the desk has no block whose
 * stamp it could borrow.
 *
 * ⛔ THE NUMBER IS NEVER TICKED. A client's copy of `fold_lag_ms` froze with the fold that wrote
 * it; nothing here adds the time since it arrived, because nothing has delivered a new one.
 */
function lagLine(seat, stamp) {
    const words = derivationLagLine(seat.derivation?.fold_lag_ms);
    const asOf = clockTime(stamp);

    return words === null || asOf === null ? null : `${words}${DASH}as of ${asOf}`;
}

/**
 * § 8's side table, the DESK's half: one stool per element of the capped `subagents[]`, newest
 * first as the wire orders it, and *+N more* from the wire's own count.
 *
 * ⛔ THE COUNT IS `subagents_open`, NEVER THE ARRAY'S LENGTH, and an empty array is NO stools —
 * not a stool count of zero (AT-D3-14: "the side table shows no stools rather than zero stools").
 *
 * ⛔ EACH STOOL STANDS AT ITS INTERN's KEPT SLOT (§ 6.2's *Interns ride the elevator too*, item 13; card#12450), the
 * map `desk/desk-floor.js` holds across deltas and hands in as `slots` — never its index in the newest-first array,
 * which a gain would shift. A caller holding no map (the drill-down's panel) gets the map a fresh replace delivers
 * (`rebuildSlots()`), the same assignment a reload draws. `seats` is the highest held slot plus one, so a hole a
 * departure left is an empty seat between interns.
 *
 * `activity` is the intern's own `subagents[].activity_state` (§ 8's *Working and idle interns*, card#12451): `working`
 * draws its laptop, `idle` none. `species` is its own `subagents[].species`, the body it is drawn in (card#13258).
 */
function sideTable(seat, slots = null) {
    const subagents = Array.isArray(seat.subagents) ? seat.subagents : [];
    const open = Number.isInteger(seat.subagents_open) ? seat.subagents_open : null;
    const more = open === null ? 0 : open - subagents.length;
    const held = slots ?? rebuildSlots(seat);
    const stools = subagents.filter((s) => held.has(s.call_id)).map((s) => ({
            call_id: s.call_id ?? null,
            slot: held.get(s.call_id),
            activity: s.activity_state ?? null,
            // card#13258: the intern's own body, D2's delivered `subagents[].species`; `null` where the wire carries none,
            // which the floor draws as § 9 F14's placeholder and never as another body.
            species: s.species ?? null,
            // § 5.6: **untitled**, never an invented title and never the type standing in for one.
            label: s.title ?? UNTITLED,
            untitled: (s.title ?? null) === null,
            // § 5.6: a null type draws no tag; the stool and its label are unaffected.
            type: s.subagent_type ?? null,
            // § 8: "a seat-clock claim, rendered as a labelled timestamp and never as *how long it
            // has been running*".
            started_at: seatClock(s.started_at ?? null),
        }));

    return {
        stools,
        seats: stools.length === 0 ? 0 : Math.max(...stools.map((s) => s.slot)) + 1,
        more: more > 0 ? more : null,
    };
}

/**
 * § 5.1's monitor: what the seat is doing right now, or the desk's state line when no call is
 * open — "never a stale last action". `disabled`'s monitor is off (§ 7.1).
 *
 * `text` is the held object's own, for the desk list. `glance` is what the desk's screen draws: on a desk that draws
 * nobody (`character` false) an open call is the last thing the page was told and not known to be running, so the screen
 * draws the state line, `deskLine`, over it (§ 7.5).
 */
function monitor(desk, seat, label, deskLine, character) {
    if (desk.monitor === 'off') {
        return { lit: 'off', text: null, glance: null, subagent_call: false };
    }

    const action = seat.action ?? null;

    if (action === null) {
        return { lit: desk.monitor, text: label, glance: deskLine, subagent_call: false };
    }

    // § 5.6: a null descriptor shows `tool_name` alone — "never a descriptor synthesized from
    // the tool name".
    const text = action.descriptor ?? action.tool_name ?? null;

    return {
        lit: desk.monitor,
        text,
        glance: character ? text : deskLine,
        // § 5.1's *this is a subagent's call* marker. § 5.6: a null scope is never defaulted to
        // `main`, and a missing parent names none — the marker is drawn on a field the wire SENT.
        subagent_call: isHelperCall(action),
    };
}

/**
 * § 5.4 / § 9 F9: every value on this seat that is NOT a member of the set § 7.1, § 7.2 or § 7.6
 * publishes for its field, as `{ field, value }` with the raw string. A `null` is not a member and
 * is not unrecognised either — it is § 5.6's null render — so it is never listed.
 *
 * ⛔ A MEMBERSHIP TEST, NEVER A NEAREST MATCH. A value this returns is rendered as unrecognised
 * carrying the raw string; it is never mapped to the closest member and never defaulted to a
 * healthy-looking one (AT-D3-11's two REDs).
 */
export function unrecognisedValues(seat) {
    const found = [];
    const check = (field, value, known) => {
        if (value !== null && value !== undefined && !known(value)) {
            found.push({ field, value: String(value) });
        }
    };

    check('render_state', seat.render_state, isRenderState);
    check('link_state', seat.link_state, (v) => LINK_STATES.has(v));
    check('activity_state', seat.activity_state, (v) => ACTIVITY_STATES.has(v));
    check('unknown_reason', seat.unknown_reason, (v) => Object.hasOwn(UNKNOWN_REASON, v));
    check('api_error_type', seat.api_error_type, (v) => Object.hasOwn(API_ERROR_PHRASE, v));

    for (const badge of Array.isArray(seat.badges) ? seat.badges : []) {
        check('badges', badge, (v) => BADGES.has(v));
    }

    return found;
}

/**
 * One desk, or `null` for a seat with no desk at all (`retired`, § 7.1: "the instruction to stop
 * rendering one").
 *
 * @param {object} seat         the held seat object (D2 § 8.2.1)
 * @param {object} ages         this seat's readouts from `wire/age-readout.js`'s `deskAgeReadout`
 * @param {object} [facts]      what only the client protocol knows:
 *   `missing` — § 2.3 row 5: the client can no longer confirm the seat;
 *   `derivation_stamp` — the `server_time` that delivered the held `derivation` block;
 *   `stilled` — § 9 F6: the session is gone, so the floor beneath the sign-in prompt is dimmed and
 *   moves nothing ("a frozen floor that still animates is the lie this whole document is written
 *   against").
 * @param {object} [options]    `{ reduce }` — § 6.4's `prefers-reduced-motion`, which selects each § 6.2 row's reduced-motion
 *   FORM. It is not a degradation: the same fact, carried without motion.
 */
export function deskModel(seat, ages, facts = {}, options = {}) {
    const state = seat.render_state;

    if (state === 'retired') {
        return null;
    }

    const recognised = isRenderState(state);
    const badges = Array.isArray(seat.badges) ? seat.badges : [];

    // § 7.4: the treatment is driven by the BADGE — version-bearing, delivered by the sweeper —
    // and never by a held `fold_lag_ms`, which froze with the fold and "can never cross 60 s".
    const lagged = badges.includes('fold_lag');
    const configInvalid = badges.includes('config_invalid');

    // § 2.3 row 5 / § 7.5's *Confirmed* bullet: a seat the client cannot confirm is the empty
    // chair, "never a character, however recently the held object was accurate".
    const unconfirmed = facts.missing === true;

    let desk = recognised ? DESK[state] : null;

    if (isThinking(seat)) {
        desk = THINKING;
    }

    if (desk === null) {
        // § 5.4: the model's glyph carries the raw string (the drill-down and the desk list print it;
        // the desk's chip draws the fixed word), and the desk is not-current.
        desk = { pose: 'empty-chair', glyph: UNRECOGNISED, lighting: 'dimmed', monitor: 'on' };
    }

    if (unconfirmed) {
        desk = { ...desk, pose: 'empty-chair', glyph: 'empty-chair', lighting: 'dimmed' };
    }

    const character = recognised && !unconfirmed && deskDrawsCharacter(state);
    const currency = state === 'catching_up' || state === 'disabled' ? wasLabel(seat) : null;
    const dark = state === 'stale' || state === 'offline' ? darkPair(seat, ages) : null;
    const label = recognised ? labelLine(state, seat, ages, dark) : `${state} (${UNRECOGNISED})`;
    const deskLine = deskLabel(seat, ages, unconfirmed);

    // § 6.2's held render, and § 7.3's TREATMENT of whether its loop may run: a lag, a
    // `config_invalid` reporter, an unrecognised value and a stilled floor all stop it; a desk with
    // nobody at it holds no render at all.
    // Whether the row loops at all, and § 6.4's form, are the animation set's answer.
    const heldId = character ? (desk === THINKING ? 'A4' : (HELD[state] ?? null)) : null;
    // § 9 F9: "treated as not-current" — a desk carrying a value this client does not know draws
    // no loop, exactly as a lag does, because motion would claim a currency nothing supports.
    const unrecognised = unrecognisedValues(seat);
    const permitted = !lagged && !configInvalid && unrecognised.length === 0 && facts.stilled !== true;
    // § 6.9: what the character is seen doing. One that has asked its user something sits still, because motion would say
    // *busy* over an agent that is waiting.
    const act = character ? workAct(seat) : null;
    const picture = act === null ? desk : PICTURE_OF_ACT[act];
    // § 5.1's strap: the seat is stuck on its account, whether or not its character is at the desk.
    const accountStuck = !unconfirmed && isStuck(seat) && ACCOUNT_ERRORS.includes(seat.api_error_type);
    // A stall moves nothing but the strap's star (A8), so one that stands no strap is still.
    const moves = act !== 'question' && (state !== 'stalled' || accountStuck);
    const held = heldId === null ? null : heldRendering(heldId, permitted && moves, options.reduce === true);
    // The interns' states are as old as the last read of their seat, so theirs move only beside a character too (§ 6.3).
    const internsMove = permitted && character;
    const table = sideTable(seat, facts.slots ?? null);
    const gauge = contextGauge(seat.context ?? null, ages.context_age);

    return {
        install_id: seat.install_id,
        seat_id: seat.seat_id,
        // card#12443 (D2 § 6.13): the body D2 allocated this seat — the character tree draws exactly it, and its
        // interns never wear it. D2 never sends a seat without it (`NOT NULL`, backfilled); an object that lacks it
        // carries `null`, which the painter draws as § 9 F14's placeholder and never as the key's own body.
        species: seat.character?.species ?? null,
        nameplate: seat.seat_id,
        render_state: { value: state, recognised },
        character,
        unconfirmed,
        // § 5.1's pennant: the seat waits on a person, whether or not its character is at the desk (`awayDesk()` keeps it).
        asking: !unconfirmed && isAsking(seat),
        account_stuck: accountStuck,
        act,
        pose: picture.pose,
        glyph: recognised ? picture.glyph : `${UNRECOGNISED}: ${state}`,
        lighting: desk.lighting,
        label_line: label,
        // The chip's word and the label line as the desk draws them (`chipOf`, `deskLabel`): no raw member.
        chip: chipOf(seat, !unconfirmed),
        desk_label: deskLine,
        // § 7.3: the activity state UNDER the label, on `catching_up` and `disabled`; on a dark
        // desk it is "in the drill-down only, under *when it went dark*", so the desk draws none.
        currency_label: currency,
        desk_currency: currency === null ? null : deskCurrency(seat),
        dark,
        // § 7.4: non-null exactly while the badge is up — the layout fades the desk's art on it (card#12346).
        lag: lagged
            ? { line: lagLine(seat, facts.derivation_stamp ?? null), glance: pictureLagLine(seat.derivation?.fold_lag_ms) }
            : null,
        config_note: configInvalid ? SENDING_NOTHING : null,
        monitor: monitor(desk, seat, label, deskLine, character),
        // § 5.1: "`0` renders nothing rather than a zero" — the count appears past one.
        open_calls: Number.isInteger(seat.open_calls) && seat.open_calls > 1 ? seat.open_calls : null,
        action: seat.action === null || seat.action === undefined ? null : {
            started_at: seatClock(seat.action.started_at ?? null),
            elapsed: ages.action_elapsed,
        },
        // § 2.4: the quiet age, ticking. On `idle` it is inside the Label line — "the same
        // readout under the state's own sentence, never a second wording".
        quiet_age: state === 'idle' ? null : ages.quiet_age,
        last_kind: seat.activity?.last_kind ?? null,
        last_event_time: seatClock(seat.activity?.last_event_time ?? null),
        gauge,
        // § 5.1's in-tray, the gauge's level as a picture: it stands wherever the gauge reports, and nowhere else.
        in_tray: inTrayLevel(gauge),
        // § 5.6: a null model label is omitted — no label, no *(unknown model)*.
        model_label: seat.model_label ?? null,
        badges: [...badges],
        // § 5.4 / F9: every value outside its published set, raw, as `field: value` — the drill-down
        // and the desk list print each line; the desk counts each into its flag and draws none raw,
        // and its badge row never draws a badge listed here (`floor/desk-layout.js`).
        unrecognised: unrecognised.map((u) => `${u.field}: ${u.value}`),
        oldest_badge_since: (seat.badges_since ?? null) === null
            ? null
            : `${OLDEST_BADGE_SINCE} ${clockTime(seat.badges_since)}`,
        side_table: table,
        // § 5.1 rule 3: "A desk that draws no character draws no bubble", which covers the
        // unconfirmed seat too — the bubble module reads `render_state` alone and cannot know.
        bubble: character ? taskBubble(seat) : null,
        held,
        interns_held: internsHeld('A23', ['working'], table, internsMove, options.reduce === true),
        // § 6.2 A25 (card#12749, card#12785): the snack break's two halves — the seat's, held by its own `idle` or
        // `working` (`SNACK_HELD`), and its interns'.
        snack_held: character && SNACK_HELD.includes(state) ? heldRendering('A25', permitted, options.reduce === true) : null,
        snack_interns_held: internsHeld('A25', SNACK_HELD, table, internsMove, options.reduce === true),
        // § 6.2 A26 (card#12786): the restroom break's two halves, held by the same values (`SNACK_HELD`).
        restroom_held: character && SNACK_HELD.includes(state) ? heldRendering('A26', permitted, options.reduce === true) : null,
        restroom_interns_held: internsHeld('A26', SNACK_HELD, table, internsMove, options.reduce === true),
    };
}

/**
 * The INTERNS' HALF of a held rendering, `id`: held while an intern the desk draws reads a
 * `subagents[].activity_state` in `states`, `null` while none does, whatever the seat's own state, since the field is
 * the intern's. An element with no `activity_state`, or an unrecognised one, holds nothing. The rows:
 *  · § 6.2 A23 `intern-type` (card#12448, card#12451) while one is `working` (FLOOR.md § 8's *Working and idle
 *    interns*). The driving fact is the reporter's word on the intern (D1 § 6.15): a working intern types at its laptop,
 *    an idle one sits still with no laptop, and a reporter that never says either leaves every open dispatch `working`
 *    (D2 § 8.2.1).
 *  · § 6.2 A25 `snack` (card#12749, card#12785; FLOOR.md § 6.6 item 1) and A26 `restroom` (card#12786, § 6.7 item 1)
 *    while one is in `SNACK_HELD` — `idle` or `working` (the operator's ruling of 2026-11-02, *"5. Yes, it goes"*, and
 *    its widening the same day to busy subagents).
 *
 * Whether it draws MOTION is the desk's treatment verdict, `permitted` — no lag, no `config_invalid`, no unrecognised
 * value, the floor not stilled — on a desk that draws its character: the facts of a dark desk (`stale`, `offline`) are as
 * old as its last delivery and those of an unconfirmed one as old as its last good read, and a loop there would be motion
 * no current fact holds (§ 6.3's first form). Otherwise the working interns keep their laptops and sit still, which is
 * A23's reduced form.
 */
function internsHeld(id, states, table, permitted, reduce) {
    if (!table.stools.some((s) => states.includes(s.activity))) {
        return null;
    }

    return heldRendering(id, permitted, reduce);
}
