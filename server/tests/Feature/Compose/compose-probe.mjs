/**
 * The probe AT-C8 drives the shipped compose block through — `node`, no dependencies, no network, no
 * DOM. `docs/design/BOARD-TASK.md § 15.12`, card#9417.
 *
 * ⛔ IT IMPORTS THE SHIPPED MODULES AND RE-IMPLEMENTS NOTHING. The module directory is argv[2]
 * (`public/js/drilldown`, or a MUTATED COPY of the tree), and the three files driven are the ones the
 * page runs: `compose-box.js` (state and the one request), `compose-model.js` (every sentence) and
 * `main.js`'s `renderCompose()` (the slots), over a stub that has exactly the members that function
 * touches.
 *
 * stdin  — JSON: `{ "cases": [ { "name", "seat", "unconfigured"?, "answer"? } ] }` where `answer` is
 *          `{status, body}`, `{status, raw}` (a body that is not JSON), or `"none"` (no response
 *          reached the browser); a case with no `answer` renders the target line only. A case's `later` is the
 *          seat as it is once the message is typed, or the post sent: with no `answer`, `typed` is put in the box,
 *          and the block is drawn over `later` and then over `seat` again. `desks` — `{ <run>: [ <step>, … ] }`, one panel
 *          moved between the `seats` it names, each step one of `["open", seat]`, `["type", text]` (the whole of what the
 *          box then holds), `["press", seat?]` (the seat open, unless one is named), `["answer", seat, answer]` and `["draw"]`.
 * stdout — JSON: `{ name: { target, full, button, button_hidden, enabled, text_readonly, text_hidden, in_flight, receipt,
 *          text_after, request, ended?, back?, settled? } }`, the last three the block as `block()` reads it; and
 *          `__desks`, per run the block after each step and, on a press, the `request` it sent or `null`.
 *
 * Any throw exits non-zero with the message on stderr.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];

if (typeof dir !== 'string' || dir === '') {
    console.error('usage: node compose-probe.mjs <module-dir>  (JSON payload on stdin)');
    process.exit(2);
}

const url = (file) => pathToFileURL(join(dir, file)).href;
const { ComposeBox } = await import(url('compose-box.js'));
const { renderCompose } = await import(url('main.js'));
const { CARD_SAYS, SENTENCES } = await import(url('compose-model.js'));

const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');

/** The DOM calls `renderCompose()` makes, and not one more. */
function stubRoot() {
    const slots = new Map();

    return {
        querySelector(selector) {
            if (!slots.has(selector)) {
                slots.set(selector, { textContent: '', hidden: false, disabled: false, readOnly: false, value: '', dataset: {}, parentElement: { hidden: false } });
            }

            return slots.get(selector);
        },
        slot: (selector) => slots.get(selector) ?? null,
    };
}

// The client's whole sentence map, by key — AT-C8 holds it to exactly the table's keys.
const out = { __sentence_keys: Object.keys(SENTENCES), __card_keys: Object.keys(CARD_SAYS) };

for (const c of payload.cases ?? []) {
    let release = null;
    let sent = null;

    const fetch = (path, init) => {
        sent = { path, method: init.method, redirect: init.redirect, headers: init.headers, body: JSON.parse(init.body) };

        return new Promise((resolve, reject) => {
            release = () => {
                if (c.answer === 'none') {
                    reject(new TypeError('Failed to fetch'));

                    return;
                }

                resolve({
                    status: c.answer.status,
                    ok: c.answer.status >= 200 && c.answer.status < 300,
                    json: async () => (c.answer.raw !== undefined ? JSON.parse(c.answer.raw) : c.answer.body),
                });
            };
        });
    };

    const box = new ComposeBox(fetch, { csrf: 'csrf-probe-token', unconfigured: c.unconfigured ?? null });
    const root = stubRoot();
    const read = () => ({
        target: root.slot('[data-panel-compose-target]')?.textContent ?? null,
        receipt: root.slot('[data-panel-compose-receipt]')?.hidden ? null : root.slot('[data-panel-compose-receipt]')?.textContent ?? null,
        full: Object.fromEntries(['target', 'receipt'].map((line) => {
            const slot = root.slot(`[data-panel-compose-${line}-full]`);

            return [line, slot.hidden || slot.parentElement.hidden ? null : slot.textContent];
        })),
    });

    const block = () => {
        const text = root.slot('[data-panel-compose-text]');

        return {
            target: read().target,
            button_hidden: root.slot('[data-panel-compose-post]').hidden,
            text: text.value,
            text_hidden: text.hidden,
            text_readonly: text.readOnly,
            text_disabled: text.disabled,
        };
    };
    const later = c.later ?? c.seat;

    renderCompose(root, box.view(c.seat));

    const first = read();
    const result = {
        target: first.target,
        full: first.full,
        button: root.slot('[data-panel-compose-post]').textContent,
        button_hidden: root.slot('[data-panel-compose-post]').hidden,
        enabled: !root.slot('[data-panel-compose-post]').disabled,
        text_readonly: root.slot('[data-panel-compose-text]').readOnly,
        text_hidden: root.slot('[data-panel-compose-text]').hidden,
    };

    if (c.answer === undefined && c.later !== undefined) {
        root.slot('[data-panel-compose-text]').value = c.typed;
        renderCompose(root, box.view(later));
        result.ended = block();
        renderCompose(root, box.view(c.seat));
        result.back = block();
    }

    if (c.answer !== undefined) {
        root.slot('[data-panel-compose-text]').value = c.text ?? 'the message';

        const pending = box.post(c.seat, c.text ?? 'the message');

        renderCompose(root, box.view(later));
        result.in_flight = read().receipt;
        result.text_hidden_in_flight = root.slot('[data-panel-compose-text]').hidden;

        // A second press while the first is in flight sends nothing (§ 15.7: no duplicate comment).
        const before = sent;
        box.post(c.seat, 'pressed twice');
        result.second_press_sent = sent !== before;

        release();
        await pending;

        renderCompose(root, box.view(later));
        result.settled = block();
        result.receipt = read().receipt;
        result.full = read().full;
        result.text_after = root.slot('[data-panel-compose-text]').value;

        // A later render (the panel's 1 s tick) leaves both where they are.
        root.slot('[data-panel-compose-text]').value = result.text_after === '' ? 'typed after' : result.text_after;
        renderCompose(root, box.view(c.seat));
        result.receipt_after_tick = read().receipt;
        result.text_after_tick = root.slot('[data-panel-compose-text]').value;
        result.request = sent;
    }

    out[c.name] = result;
}

for (const [name, steps] of Object.entries(payload.desks ?? {})) {
    const root = stubRoot();
    const waiting = new Map();
    let sent = null;
    let open = null;

    const box = new ComposeBox((path, init) => {
        sent = { path, body: JSON.parse(init.body) };

        return new Promise((resolve) => { waiting.set(path, resolve); });
    }, { csrf: 'csrf-probe-token', unconfigured: null });
    const slot = (part) => root.querySelector(`[data-panel-compose-${part}]`);
    const draw = () => renderCompose(root, box.view(payload.seats[open]));

    (out.__desks ??= {})[name] = [];

    for (const [act, ...given] of steps) {
        sent = null;

        if (act === 'open') {
            [open] = given;
            draw();
        } else if (act === 'draw') {
            draw();
        } else if (act === 'type') {
            if (slot('text').hidden || slot('text').readOnly) {
                throw new Error(`${name}: typed in a box the browser would not let anybody type in`);
            }

            [slot('text').value] = given;
        } else if (act === 'press') {
            box.post(payload.seats[given[0] ?? open], slot('text').value);
        } else {
            const [seat, { status, body }] = given;

            waiting.get(`/desk/${payload.seats[seat].seat_id}/compose`)({ status, ok: status === 200, json: async () => body });
            // The answer is held once the promises behind it have run.
            await new Promise((resolve) => { setTimeout(resolve, 0); });
        }

        out.__desks[name].push({
            text: slot('text').value,
            readonly: slot('text').readOnly,
            button: slot('post').hidden ? null : slot('post').textContent,
            receipt: slot('receipt').hidden ? null : slot('receipt').textContent,
            request: sent,
        });
    }
}

console.log(JSON.stringify(out, null, 2));
