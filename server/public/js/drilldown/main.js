/**
 * The drill-down panel's thin DOM half — `docs/design/FLOOR.md § 4.3`, on the floor page.
 * Appendix B row 10, card#7342.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS FILE DECIDES NOTHING, and that is the whole reason it is separate. There is no browser
 * on the build host, so nothing here is exercised by any check in this repository beyond a stub;
 * every string, every absence render and every selection is `drilldown-model.js`'s, which is pure
 * and is driven directly. If a rule appears below that is not in that module, it is in the wrong
 * file. What it does is put the model's strings into the `[data-panel-*]` slots the floor page
 * declares (`resources/views/floor.blade.php`), and hide a slot the model left empty — an absence
 * the model decided, drawn as an absence.
 *
 * ⛔ NO FETCH AND NO CLOCK LIVE HERE. The panel's two requests, its live patching and its stamps are
 * `drilldown-panel.js`'s, over the floor page's one client protocol; the floor page hands this file
 * the model the floor screen composed. `Tests\Feature\DrillDown\DrillDownModuleWiringTest` holds the
 * slot contract both ways against the floor page.
 *
 * ⛔ NO ANIMATION. § 6.2 A12 eases the context bar over 250 ms on a delta whose `changed[]` carries
 * `context`, on the DESK's gauge; the panel writes the bar at its value, which is A12's own
 * reduced-motion form, and § 6.5's "a snapshot never animates" covers the fetch it opened on.
 */

import { pictureIn, sayIn } from '../wire/page-element.js';

/** Text into a slot — hidden when the model left it empty — or nothing when the page has no such slot. */
function put(root, selector, text) {
    const el = root.querySelector(selector);

    if (el !== null) {
        sayIn(el, text);
    }

    return el;
}

/**
 * Text into a slot whose LABEL shares its element (`<p>Desk: <span data-panel-desk>`, or one part of a line of
 * several): that element is hidden with the slot, so an absence the model decided draws no bare label either.
 */
function putLabelled(root, selector, text) {
    const el = put(root, selector, text);

    if (el?.parentElement) {
        el.parentElement.hidden = el.hidden;
    }

    return el;
}

/** A list slot, rebuilt from rows the model has already decided the text of; hidden when empty. */
function putRows(root, selector, rows) {
    const list = root.querySelector(selector);

    if (list === null) {
        return;
    }

    list.replaceChildren(...rows.map((row) => {
        const li = root.ownerDocument.createElement('li');

        for (const [key, value] of Object.entries(row.data ?? {})) {
            li.dataset[key] = value === null || value === undefined ? '' : String(value);
        }

        li.textContent = row.text;

        return li;
    }));
    list.hidden = rows.length === 0;
}

/** The model's own parts of one line, joined; a part the model left null is not drawn. */
function joined(parts) {
    return parts.filter((v) => v !== null && v !== undefined && v !== '').join(' · ');
}

/** `name: value` rows, or the model's statement for a list it could not source. */
function counterRows(rows) {
    return Array.isArray(rows) ? rows.map((row) => ({ data: { name: row.name }, text: `${row.name}: ${row.value}` })) : [];
}

/**
 * Render one open panel's model into `root`. The model is `drilldown-panel.js`'s `view()` —
 * `drilldown-model.js`'s `drillDownModel()` over the composed seat; `pictureOf` is the page's `floor/agent-picture.js`.
 */
export function renderDrillDown(root, model, pictureOf) {
    const card = model.card;
    const portrait = root.querySelector('[data-panel-portrait]');

    if (portrait !== null) {
        pictureIn(portrait, card === null ? null : pictureOf(card.face));
    }

    const chip = put(root, '[data-panel-chip]', card?.chip ?? null);

    if (chip !== null) {
        chip.parentElement.dataset.state = card?.state ?? '';
    }

    put(root, '[data-panel-plain-line]', card?.line ?? null);
    putRows(root, '[data-panel-flags]', [
        ...(card?.warnings ?? []).map((text) => ({ text })),
        ...(card?.badges ?? []).map(({ id, text }) => ({ data: { badge: id }, text })),
    ]);
    put(root, '[data-panel-task-from]', card?.task_from ?? null);
    put(root, '[data-panel-doing]', card?.doing ?? null);
    put(root, '[data-panel-details-note]', model.details_note);

    put(root, '[data-panel-seat]', model.header.seat_id ?? model.seat.seat_id);
    put(root, '[data-panel-floor]', model.header.floor);
    put(root, '[data-panel-state]', model.render_state.label);
    put(root, '[data-panel-line]', model.header.line);
    put(root, '[data-panel-currency]', model.header.currency);
    put(root, '[data-panel-clock]', model.no_clock_statement);

    // What the desk draws, carried here too (card#11058) — every one from the seat object, so each is
    // drawn whether or not the detail request answered (§ 9 F11).
    const desk = model.desk;

    putLabelled(root, '[data-panel-desk]', joined(desk.render));
    put(root, '[data-panel-note]', desk.note);
    put(root, '[data-panel-unrecognised-heading]', desk.unrecognised_heading);
    putRows(root, '[data-panel-unrecognised]', desk.unrecognised.map((line) => ({ text: line })));

    const task = model.task;

    put(root, '[data-panel-task]', task.present ? task.title : task.statement);
    putLabelled(root, '[data-panel-task-source]', task.present ? task.source : null);
    // § 5.2: the reference is PLAIN TEXT, never a link — the slot is not an anchor.
    put(root, '[data-panel-task-ref]', task.present ? task.ref : null);
    put(root, '[data-panel-task-degraded]', task.present ? task.degraded_note : null);
    putLabelled(root, '[data-panel-task-asof]', task.present ? task.as_of : null);

    const step = model.step;

    put(root, '[data-panel-step]', step.present ? step.tool_name : step.statement);
    putLabelled(root, '[data-panel-step-purpose]', step.present ? step.purpose : null);
    putLabelled(root, '[data-panel-step-file]', step.present ? step.file : null);

    const action = model.action;

    put(root, '[data-panel-action]', action.present ? (action.descriptor ?? action.tool_name) : action.statement);
    putLabelled(root, '[data-panel-action-started]', action.present ? action.started_at : null);
    // Drawn under the step's words. A call left open by an agent that is not there is its last step, and nothing is running.
    put(root, '[data-panel-action-elapsed]', card?.there && action.present && card.step_timed ? action.elapsed : null);
    putLabelled(root, '[data-panel-action-scope]', action.present ? action.agent_scope : null);
    put(root, '[data-panel-open-calls]', card?.there ? desk.open_calls : null);
    put(root, '[data-panel-monitor]', joined([desk.monitor, desk.subagent_call]));

    putLabelled(root, '[data-panel-last-kind]', joined([model.quiet_age.last_kind, model.quiet_age.last_event_time]));

    const context = model.context;

    put(root, '[data-panel-context]', context.reported ? context.pct : context.statement);
    put(root, '[data-panel-context-tokens]', context.reported ? context.numerals : null);
    put(root, '[data-panel-context-source]', context.reported ? context.source : null);
    put(root, '[data-panel-context-age]', context.reported ? joined([context.sampled_at, context.age]) : null);

    // ⛔ THE BAR IS ABSENT WHEN THE SAMPLE IS (§ 5.6, § 7.5): a bar at 0 % is the one thing this
    // gauge may never draw, so the element's own value is removed rather than set to zero.
    const bar = root.querySelector('[data-panel-context-bar]');

    if (bar !== null) {
        if (context.bar === null) {
            bar.removeAttribute('value');
            bar.hidden = true;
        } else {
            bar.setAttribute('value', String(context.bar));
            bar.hidden = false;
        }
    }

    // § 8: the count is the wire's `subagents_open`, drawn beside the uncapped list and never
    // computed from it; an empty list is absent (AT-D3-14's panel half), not drawn empty.
    const interns = model.interns;

    putLabelled(root, '[data-panel-interns-open]', interns.listed && interns.open !== null ? String(interns.open) : null);
    put(root, '[data-panel-interns-statement]', interns.statement);
    putRows(root, '[data-panel-interns]', interns.rows.map((intern) => ({
        data: { callId: intern.call_id, untitled: intern.untitled, type: intern.type, activity: intern.activity },
        // card#12451: `working` or `idle` beside the intern's label — the one place the value is spelled out.
        text: joined([intern.label, intern.type, intern.activity, intern.untitled ? intern.call_id : null, intern.started_at]),
    })));

    const activity = model.activity;

    put(root, '[data-panel-activity-clock]', activity.clock);
    putRows(root, '[data-panel-activity-plain]', activity.plain.map((row) => ({ text: [row.time, row.text].filter((v) => v !== null).join('  ') })));

    put(root, '[data-panel-activity-statement]', activity.statement);
    putRows(root, '[data-panel-activity]', activity.rows.map((row) => ({
        data: { kind: row.kind },
        text: joined([row.kind, row.event_time, row.received_at, row.age]),
    })));

    const transport = model.transport;

    put(root, '[data-panel-transport-asof]', transport.as_of);
    putLabelled(root, '[data-panel-receipt]', transport.receipt_age);
    putLabelled(root, '[data-panel-quiet]', transport.quiet_age);
    putLabelled(root, '[data-panel-heartbeat]', transport.heartbeat);
    putLabelled(root, '[data-panel-no-data-since]', transport.no_data_since);
    put(root, '[data-panel-skew]', transport.clock_skew);
    put(root, '[data-panel-spool]', transport.spool_lag_events);
    put(root, '[data-panel-oldest-unsent]', transport.oldest_unsent);
    putLabelled(root, '[data-panel-seq-epoch]', transport.seq_epoch);
    putLabelled(root, '[data-panel-last-seq]', transport.last_seq);

    const derivation = model.derivation;

    put(root, '[data-panel-derivation-asof]', derivation.as_of);
    put(root, '[data-panel-lag]', derivation.lag_line);
    putLabelled(root, '[data-panel-computed-at]', derivation.computed_at);
    putLabelled(root, '[data-panel-cursor]', derivation.cursor_event_id);

    const reporter = model.reporter;

    put(root, '[data-panel-reporter-asof]', reporter.as_of);
    put(root, '[data-panel-reporter-version]', reporter.version);
    put(root, '[data-panel-reporter-platform]', reporter.platform);
    put(root, '[data-panel-uptime]', reporter.uptime);
    put(root, '[data-panel-enabled]', reporter.enabled);
    putRows(root, '[data-panel-selftest]', reporter.selftest_failed.map((check) => ({ data: { check }, text: check })));

    const badges = model.badges;

    put(root, '[data-panel-badges-since]', badges.since);
    putRows(root, '[data-panel-badges]', badges.rows.map((badge) => ({
        data: { badge: badge.badge, recognised: badge.recognised },
        // The badge's id is the row's own visible text, ahead of its line (card#11058).
        text: joined([
            badge.badge,
            badge.line,
            Array.isArray(badge.counters) ? badge.counters.map((c) => `${c.name}: ${c.value}`).join(', ') : badge.counters,
            badge.window,
        ]),
    })));

    const session = model.session;

    put(root, '[data-panel-session]', session.present ? session.session_id : session.statement);
    putLabelled(root, '[data-panel-session-started]', session.present ? session.started_at : null);
    putLabelled(root, '[data-panel-session-source]', session.present ? session.source : null);
    putLabelled(root, '[data-panel-session-project]', session.present ? session.project_label : null);
    putLabelled(root, '[data-panel-session-harness]', session.present ? session.harness_label : null);
    putLabelled(root, '[data-panel-model]', session.model_label);

    // § 4.3's console row (card#9416): a link the model gave a URL for, opening in a new tab, and NO
    // LINE when it gave none — the paragraph hides with the link, so no bare label is left behind.
    const link = root.querySelector('[data-panel-console]');

    if (link !== null) {
        if (model.console === null) {
            link.removeAttribute('href');
            link.textContent = '';
        } else {
            link.setAttribute('href', model.console.url);
            link.textContent = model.console.text;
        }

        link.hidden = model.console === null;

        if (link.parentElement) {
            link.parentElement.hidden = link.hidden;
        }
    }

    const counters = model.counters;

    put(root, '[data-panel-counters-asof]', counters.available ? counters.as_of : counters.statement);
    putRows(root, '[data-panel-counters]', counterRows(counters.server));
    put(root, '[data-panel-reporter-counters-since]', counters.reporter?.since ?? null);
    put(root, '[data-panel-reporter-counters-statement]', typeof counters.reporter?.rows === 'string' ? counters.reporter.rows : null);
    putRows(root, '[data-panel-reporter-counters]', counterRows(counters.reporter?.rows));
    put(root, '[data-panel-predicates-statement]', typeof counters.predicates === 'string' ? counters.predicates : null);
    putRows(root, '[data-panel-predicates]', counterRows(counters.predicates));

    putLabelled(root, '[data-panel-state-version]', model.raw.state_version);
    putLabelled(root, '[data-panel-raw-seq-epoch]', model.raw.seq_epoch);
    putLabelled(root, '[data-panel-raw-last-seq]', model.raw.last_seq);

    return model;
}

/**
 * § 15.10's compose block (card#9417) — an OPERATOR's panel only: the floor page renders the block
 * under `@can('operate')`, so on an observer's page every selector below answers `null` and nothing is
 * drawn. The view is `compose-box.js`'s, every sentence in it `compose-model.js`'s (BOARD-TASK § 15.11).
 *
 * ⛔ NO BOX TO TYPE IN IS OFFERED BESIDE A REFUSAL, AND NO MESSAGE IS TAKEN AWAY BY ONE. A target line that is a refusal
 * carries no button (`compose-model.js`), and an empty box goes with it. A box that holds a message stays, read-only: the
 * agent's card can end while the operator is typing. Read-only rather than disabled, so that focus and the caret stay in
 * it and the message can be selected and copied.
 *
 * ⛔ THE TEXT BOX IS WRITTEN ONLY WHEN ANOTHER DESK's MESSAGE BELONGS IN IT, OR ON `posted` TO CLEAR IT. Every other
 * render leaves what the operator typed where it is, so a refusal keeps the message ready to edit or resend, and the 1 s
 * age tick that re-renders the panel never erases a sentence half-written.
 */
export function renderCompose(root, view) {
    const block = root.querySelector('[data-panel-compose]');

    if (block === null || view === null) {
        return;
    }

    block.dataset.enabled = String(view.enabled);
    put(root, '[data-panel-compose-target]', view.target);
    put(root, '[data-panel-compose-receipt]', view.receipt);
    putLabelled(root, '[data-panel-compose-target-full]', view.target_full);
    putLabelled(root, '[data-panel-compose-receipt-full]', view.receipt_full);

    const text = root.querySelector('[data-panel-compose-text]');

    if (text !== null) {
        const held = text.value;
        const shown = view.text(held);

        if (shown !== held) {
            text.value = shown;
        }

        text.hidden = view.button === null && text.value.trim() === '';
        text.readOnly = !view.enabled;
    }

    const post = root.querySelector('[data-panel-compose-post]');

    if (post !== null) {
        post.textContent = view.button ?? '';
        post.hidden = view.button === null;
        post.disabled = !view.enabled;
    }
}
