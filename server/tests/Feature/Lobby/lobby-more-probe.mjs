/**
 * THE BUTTON UNDER THE DIRECTORY's LIST, DRIVEN — `lobby/directory-more.js` over a stand-in face laid out as the sheet
 * lays it out: a title 40 px tall, the list in what is left, and, while the button is shown, a 6 px gap and its 30 px
 * taken from the list. `node`, no dependencies. Driven by `Tests\Feature\Lobby\TheDirectorySaysWhatIsBelowTest`.
 *
 * argv: the lobby's module directory (the shipped `public/js/lobby`, or a mutated copy's). stdin: JSON `{ "face": <px>,
 * "rows": [{ "h": <px>, "attention": <bool>, "unclaimed": <bool> }], "steps": [<step>] }`. A row's name ends 25 px down
 * it and its attention row at its foot. A step is `paint`, `press`, `focus` (the button), `wheel:<px>`, `face:<px>` (a resize or a zoom), `dock` (the face as
 * tall as what it holds) or `rows:<n>` (a paint of the first n rows). stdout: JSON, the state after each step, and how
 * many times the button's text was written in it.
 *
 * ⚠ It is a model of the layout, not the browser: `tools/design/lobby-directory.browser.mjs`'s `more` check is the render's.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { moreBelow } = await import(pathToFileURL(join(process.argv[2], 'directory-more.js')).href);
const payload = JSON.parse(readFileSync(0, 'utf8'));

const TITLE = 40;
const GAP = 6;
const BUTTON = 30;
let face = payload.face;
let shown = payload.rows.length;
let scrollTop = 0;
let writes = 0;
let resized = null;
const listeners = {};
const doc = { activeElement: null };

const node = (top, height, more = {}) => ({ get offsetTop() { return TITLE + top(); }, offsetHeight: height, ...more });
const rows = payload.rows.map((row, i) => {
    const top = () => payload.rows.slice(0, i).reduce((sum, r) => sum + r.h + GAP, 0);
    const plaque = { querySelector: (q) => (q === '.lobby-plaque-attention' && row.attention ? {} : null) };
    const name = node(top, 25, { focus() { doc.activeElement = name; }, floor: i + 1, closest: () => plaque });
    const attention = node(() => top() + row.h - 20, 20);

    return node(top, row.h, { name, querySelectorAll: (q) => (q === '.lobby-plaque-attention' && row.attention ? [attention] : []) });
});
const content = () => payload.rows.slice(0, shown).reduce((sum, r) => sum + r.h + GAP, -GAP);
const height = () => (face === null ? content() : face - TITLE - (button.hidden ? 0 : GAP + BUTTON));
const clamped = () => Math.max(0, Math.min(scrollTop, content() - height()));

const list = {
    parentElement: {},
    get children() { return rows.slice(0, shown); },
    get offsetTop() { return TITLE; },
    get offsetHeight() { return height(); },
    get clientHeight() { return height(); },
    get scrollHeight() { return Math.max(content(), height()); },
    get scrollTop() { scrollTop = clamped(); return scrollTop; },
    set scrollTop(v) { scrollTop = v; scrollTop = clamped(); },
    addEventListener(type, fn) { listeners[type] = fn; },
    querySelector: (q) => (q === '.unclaimed' && payload.rows[0].unclaimed ? rows[0] : null),
    querySelectorAll: (q) => (q === '.lobby-plaque-name' ? rows.slice(0, shown).map((r) => r.name) : []),
};
let text = 'More below';
let press = null;
const button = {
    hidden: true,
    get offsetTop() { return TITLE + height() + GAP; },
    get offsetHeight() { return BUTTON; },
    get textContent() { return text; },
    set textContent(v) { text = v; writes += 1; },
    addEventListener(type, fn) { press = fn; },
};
const win = { ResizeObserver: class { constructor(fn) { resized = fn; } observe(target) { if (target !== list.parentElement) { resized = null; } } } };
const update = moreBelow(win, doc, list, button);

const act = (step) => {
    const [what, n] = step.split(':');

    if (what === 'paint') update();
    if (what === 'rows') { shown = Number(n); update(); }
    if (what === 'press') { press(); listeners.scroll?.(); }
    if (what === 'focus') doc.activeElement = button;
    if (what === 'wheel') { list.scrollTop += Number(n); listeners.scroll?.(); }
    if (what === 'face') { face = Number(n); resized?.(); }
    if (what === 'dock') { face = null; resized?.(); }
};

process.stdout.write(JSON.stringify(payload.steps.map((step) => {
    writes = 0;
    act(step);

    return { step, says: button.hidden ? null : text, writes, top: list.scrollTop, focus: doc.activeElement === button ? 'button' : doc.activeElement?.floor ?? null };
})));
