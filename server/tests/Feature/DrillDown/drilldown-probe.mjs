/**
 * The probe the PHP suite drives the drill-down panel's client through — `node`, no
 * dependencies, no network, no DOM.
 *
 * ⛔ IT IMPORTS THE SHIPPED MODULES AND RE-IMPLEMENTS NOTHING. The module directory is argv[2],
 * so the same probe runs against `public/js/drilldown` and against a MUTATED COPY of it in a
 * temp directory — which is how every planted control in `tests/Feature/DrillDown` re-mints its
 * defect against the real code rather than against a second copy of the logic.
 *
 * stdin  — JSON: `{ "seat": <a GET /api/fleet/seats/… body>, "timeline": <its body|null>,
 *                   "now_ms": <the corrected clock>, "options": {…} — the model's other options
 *                   (`stamps`, `detail_failure`, `timeline_failure`, `detail_pending`, `floor`),
 *                   "durations": [<seconds>, …], "drive_main": true }`
 * stdout — JSON: `{ "model", "durations", "main" }`
 *
 * ⚠ `main` DRIVES `main.js` OVER A STUB, AND THE STUB IS NOT A BROWSER. It is the smallest
 * object that satisfies the DOM calls that file makes, and it exists for one property: that the
 * strings reaching the page are the MODEL's, so a decision taken in the thin layer — a zero
 * where the model said *not reported*, a title where the model said **untitled** — is visible to
 * a test. Nothing about layout, paint or the shape of an element is tested by it and nothing on
 * this host could be.
 *
 * Any throw exits non-zero with the message on stderr: a probe that swallowed one would turn a
 * client that crashes on an object shape D2 permits into a green test.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];

if (typeof dir !== 'string' || dir === '') {
    console.error('usage: node drilldown-probe.mjs <module-dir>  (JSON payload on stdin)');
    process.exit(2);
}

const url = (file) => pathToFileURL(join(dir, file)).href;

const model = await import(url('drilldown-model.js'));
const duration = await import(url('../wire/duration.js'));

const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');
const seat = payload.seat ?? null;

/** The DOM calls `main.js` makes, and not one more. */
function stubRoot() {
    // `parentElement` is the element a slot shares with its label — `main.js` hides the two together — and its `hidden` is
    // `null` until the module writes it: a slot written alone leaves its line as the page has it.
    const el = () => ({ textContent: '', dataset: {}, children: [], attributes: {}, parentElement: { hidden: null, dataset: {} } });
    const slots = new Map();
    const doc = { createElement: (tag) => Object.assign(el(), { tag }) };

    return {
        ownerDocument: doc,
        querySelector(selector) {
            if (!slots.has(selector)) {
                slots.set(selector, Object.assign(el(), {
                    replaceChildren: (...kids) => { slots.get(selector).children = kids; },
                    setAttribute: (k, v) => { slots.get(selector).attributes[k] = v; },
                    removeAttribute: (k) => { delete slots.get(selector).attributes[k]; },
                }));
            }

            return slots.get(selector);
        },
        read: () => Object.fromEntries([...slots].map(([k, v]) => [k, {
            text: v.textContent,
            hidden: v.hidden === true,
            parent_hidden: v.parentElement.hidden === true,
            parent_written: v.parentElement.hidden !== null,
            parent_state: v.parentElement.dataset.state ?? null,
            src: v.src ?? null,
            attributes: v.attributes,
            rows: v.children.map((c) => ({ text: c.textContent, data: c.dataset })),
        }])),
    };
}

const options = { ...(payload.options ?? {}), now_ms: payload.now_ms };
const drawn = seat === null ? null : model.drillDownModel(seat, payload.timeline ?? null, options);

let main = null;

if (payload.drive_main === true && drawn !== null) {
    const { renderDrillDown } = await import(url('main.js'));
    const root = stubRoot();

    // The page's pictures, each named by the face it is of.
    renderDrillDown(root, drawn, (face) => [face.seat_id, face.species, face.pose, face.glyph].join('/'));

    main = { dom: root.read() };
}

console.log(JSON.stringify({
    main,
    model: drawn,
    // § 2.4's function, sampled on the inputs the caller names — the boundary table's own
    // column, handed in from the document rather than written here.
    durations: (payload.durations ?? []).map((s) => duration.formatDuration(s)),
}, null, 2));
