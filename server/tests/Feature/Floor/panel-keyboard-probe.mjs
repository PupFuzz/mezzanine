/**
 * A READER ON A FLOOR PAGE — `floor/floor-page.js`, the wiring both floor routes run, started over a stand-in
 * document that keeps focus as a browser does, with a stand-in renderer that stands one control per desk and, as the 2-D
 * painter does, rebuilds them on every paint and puts focus back on the one that had it. `node`, no dependencies. Driven
 * by `Tests\Feature\Floor\ThePanelTakesAndGivesBackTheKeyboardTest` and `Tests\Feature\Floor\TheFloorPageHoldsStillAndSaysOneThingTest`.
 *
 * argv: the floor's module directory (the shipped `public/js/floor`, or a mutated copy's). stdin: JSON
 * `{ "ids": [<every id the page declares>], "root": {<the page's `#floor` data attributes>}, "http": {<path>: <body>},
 *    "route": "2d" | "3d", "seat": <the desk the panel is opened on>, "other": <another desk>, "steps": [<step>, …] }`.
 * stdout: JSON `[{ "step", "focus", "open", "text", "unsendable", "rows", "scrolled", "moves", "dock", "peek", "tags", "activity", "older", "details", "pictures", "said", "helpers", "helpers_note", "detail_reads", "flags", "selected" }, …]` — after each step, where focus is (`body`, an element's id,
 * `desk:<seat>` in the drawing, `card:<seat>` in the roster, `row:<seat>` or `summary` in the list, or a panel slot's name), whether the panel is open,
 * what the message box holds, whether it is read-only with no button beside it, and the Desks list's rows in order, each
 * `[<its first line>, <its link>, <its other lines>]`; whether a `focus()` in the step let the browser scroll to it; and the moves the page asked the camera for in the step, each
 * `[<desk key>, <inset>]`, `uncover` once however often it was asked, or `the drawing` where the page scrolled to it; where the roster stands; the agent the peek card
 * shows, or `null`; the form of the name tags, `null` where the page has none; the card's rows of recent activity, whether it
 * offers older ones, and what its Details are called; the size of the picture shown on each roster card, by agent, and on the open card, by
 * `card`, `null` where none is; and every different
 * `[<tab title>, <the header's count>, <the roster's header>, <the health pill>]` that stood on the page as the step began, where it was read in
 * the step and at its end, in order; the card's helpers, a line each, and the note over them; how often its detail was asked for since the page loaded; its warnings, each `[<its text>, <its data attributes>]`; and whether what the
 * reader selected on the card is selected still, `null` before anything is: a browser drops a selection whose text is written again or taken out.
 *
 * ⛔ WHAT THE STAND-IN DOES WITH FOCUS is a browser's rule and no more: `focus()` does nothing on an element that is
 * hidden, disabled, out of the document or no tab stop, and an element that stops being one of those, with focus on it, drops
 * it to the body. Selectors are answered by hand; that a browser's own agree is not modelled.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Element as PageElement, openPage } from './fake-floor-page.mjs';

const dir = process.argv[2];
const { ids, root, http, route, seat, other, steps } = JSON.parse(readFileSync(0, 'utf8'));
const resources = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'resources');

registerHooks({
    resolve: (specifier, context, next) => (specifier.startsWith('/art/')
        ? { url: pathToFileURL(join(resources, specifier.split('?')[0].slice('/art/'.length))).href, shortCircuit: true }
        : next(specifier, context)),
});

const CONTROLS = ['a', 'button', 'textarea', 'summary'];
const ancestry = (node) => (node === null ? [] : [node, ...ancestry(node.parentNode)]);

let scrolled = false;

class Element extends PageElement {
    disabled = false;

    open = false;

    value = '';

    /** A node that is moved is taken out of the document on the way, and focus in it goes to the body. */
    insertBefore(node, before) {
        if (node.contains(document.activeElement)) {
            document.activeElement = body;
        }

        return super.insertBefore(node, before);
    }

    replaceChildren(...nodes) {
        for (const child of this.children) {
            child.parentNode = null;
        }

        super.replaceChildren(...nodes);
    }

    get isConnected() { return ancestry(this).at(-1) === body; }

    /** A browser's `focus()` on this element would take. */
    get focusable() {
        return this.isConnected && !this.disabled && ancestry(this).every((n) => n.hidden !== true)
            && (CONTROLS.includes(this.name) || this.hasAttribute('tabindex'));
    }

    focus({ preventScroll = false } = {}) {
        if (this.focusable) {
            const from = document.activeElement;

            document.activeElement = this;
            scrolled ||= !preventScroll;
            moved('focusout', from, this);
            moved('focusin', this, from);
        }
    }

    closest(selector) {
        const wanted = { '[hidden]': (n) => n.hidden === true, details: (n) => n.name === 'details' }[selector];

        return wanted === undefined ? super.closest(selector) : this.nearest(wanted);
    }

    querySelector(selector) {
        const all = (n) => [n, ...n.children.flatMap(all)];
        const key = selector.match(/\[data-key="([^"]*)"\]$/);

        if (selector === 'summary') {
            return all(this).find((n) => n.name === 'summary') ?? null;
        }

        if (key !== null) {
            return all(this).find((n) => n.getAttribute('data-key') === key[1]) ?? null;
        }

        return slot(selector);
    }
}

/** A move of focus told to the drawing, where it is out of or into something in it. */
function moved(type, target, relatedTarget) {
    if (target !== relatedTarget && drawing.contains(target)) {
        for (const fire of drawing.listeners[type] ?? []) { fire({ target, relatedTarget }); }
    }
}

const body = new Element('body');
const page = new Map(ids.map((id) => [id, new Element(id)]));
const drawing = page.get('floor-drawing');
const slots = new Map();

/** A `[data-panel-*]` slot, in the panel, made when it is first asked for; any other selector finds nothing. */
function slot(selector) {
    const name = selector.match(/^\[data-panel-([a-z-]+)\]$/)?.[1];

    if (name === undefined) {
        return null;
    }

    if (!slots.has(name)) {
        const line = new Element('p');
        const element = new Element({ 'compose-text': 'textarea', 'compose-post': 'button' }[name] ?? 'span');

        element.slot = name;
        line.append(element);
        page.get('floor-panel').append(line);
        slots.set(name, element);
    }

    return slots.get(name);
}

for (const [id, element] of page) {
    element.id = id;
}

// As the view declares it.
page.get('floor-peek').hidden = true;

for (const id of ['floor-panel-close', 'floor-panel-retry', 'floor-panel-more']) {
    page.get(id).name = 'button';
    page.get('floor-panel').append(page.get(id));
}

const list = new Element('details');

list.append(new Element('summary'), page.get('floor-desks'));
body.append(page.get('floor-drawing'), page.get('floor-panel'), page.get('floor-roster-cards'), list);
// The drill-down stands over the drawing's right-hand 476 px.
page.get('floor-drawing').box = { left: 0, top: 100, right: 1280, bottom: 740 };
page.get('floor-panel').box = { left: 804, top: 112, right: 1264, bottom: 728 };
// As the view declares it.
page.get('floor-panel').setAttribute('tabindex', '-1');
page.get('floor-panel').hidden = true;

openPage({ page, root, http, resources });

/** The seat *an agent arrives* brings, which `http` answers for. */
const ARRIVAL = 'aimla-arrival';

const keys = [];
const cab = page.get('floor-cab');

Object.assign(document, {
    activeElement: body,
    querySelector: ((served) => (selector) => served(selector) ?? slot(selector))(document.querySelector),
    createElement: ((make) => (name) => Object.assign(new Element(name), { getContext: make(name).getContext }))(document.createElement),
});
globalThis.addEventListener = (type, fire) => { if (type === 'keydown') { keys.push(fire); } };

let stream = null;

globalThis.EventSource = class extends EventSource {
    constructor() {
        super();
        stream = this;
    }
};
globalThis.CSS = { escape: (text) => text };

/** The page's `ResizeObserver`s' callbacks, called as a browser would once a box has changed. */
const resized = [];

globalThis.ResizeObserver = class {
    constructor(fire) { resized.push(fire); }

    observe() {}
};

/** The browser's focus fix-up: an element that no longer takes focus has lost it. */
function settle() {
    if (document.activeElement !== body && !document.activeElement.focusable) {
        document.activeElement = body;
    }
}

/** The line of the card the reader selected, or `null`, and whether its text has been written since. */
let selected = null;
let rewritten = false;

function select(line) {
    const text = line.textContent;

    selected = line;
    Object.defineProperty(line, 'textContent', { get: () => text, set: () => { rewritten = true; } });
}

let hooks = null;
let moves = [];
let gone = false;
const renderer = {
    camera: (screen) => ({
        show() {},
        current: (camera) => camera,
        fit() {},
        focus: (key, inset) => { moves.push([key, inset]); },
        uncover: () => { if (!moves.includes('uncover')) { moves.push('uncover'); } },
        resize: (surface) => screen.resize(surface),
        gestures() {},
        keys: { acts: {} },
    }),
    create: (art, given) => {
        hooks = given;

        return {
            paint: (scene) => {
                const on = drawing.contains(document.activeElement) ? document.activeElement.getAttribute('data-key') : null;

                drawing.replaceChildren(...(scene?.desks ?? []).filter((desk) => !gone || desk.seat_id !== seat).map((desk) => {
                    const control = new Element('g');

                    control.setAttribute('data-key', desk.key);
                    control.setAttribute('tabindex', '0');
                    control.press = () => hooks.select(desk.seat_id);

                    return control;
                }));

                if (on !== null) {
                    (drawing.children.find((n) => n.getAttribute('data-key') === on) ?? drawing).focus({ preventScroll: true });
                }
            },
            refresh() {},
            paintCab() {},
            cabTheme() {},
        };
    },
};

/** What stood on the page as the step began, and wherever the step read it. */
let shown = [];
/** The page's own ticks, each of which a step may bring on before anything else has run. */
const ticks = [];

globalThis.setInterval = ((every) => (fire, ms) => { ticks.push(fire); return every(fire, ms); })(globalThis.setInterval);

const { FEED_VERSION } = await import(pathToFileURL(join(dir, '..', 'wire', 'fleet-client.js')).href);
const { startFloorPage } = await import(pathToFileURL(join(dir, 'floor-page.js')).href);

startFloorPage(document, window, { renderer, route });

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const desk = (id) => drawing.children.find((n) => n.getAttribute('data-key') === id);
const row = (id) => page.get('floor-desks').children.flatMap((li) => li.children).find((n) => n.name === 'a' && n.href.endsWith(`/${id}`));
const card = (id) => page.get('floor-roster-cards').children.flatMap((li) => li.children).find((n) => n.name === 'a' && n.href.endsWith(`/${id}`));
const click = (element) => { for (const fire of element.listeners.click) { fire({ preventDefault() {} }); } };
const press = (key, more = {}) => { for (const fire of keys) { fire({ key, isComposing: false, ...more }); } };
const opened = () => !page.get('floor-panel').hidden;

/** The box the drawing and the roster share, and the window around it: `window` px high, `chrome` px of it above that box. */
const height = { window: 1000, chrome: 0 };
const shared = page.get('floor-shared');

async function sized(change) {
    Object.assign(height, change);
    globalThis.innerWidth = shared.clientWidth;
    globalThis.innerHeight = height.window;
    shared.clientHeight = height.window - height.chrome;
    resized.forEach((fire) => fire());
    await sleep(20);
}

/** A phone's window: the drawing `stage` px high under 180 px of header, and a panel held to the window. */
async function onPhone({ w, h, stage, panel }) {
    const standing = (top) => ({ left: 0, top, right: w, bottom: top + stage });

    shared.clientWidth = w;
    drawing.box = standing(180);
    drawing.scrollIntoView = () => { drawing.box = standing(0); moves.push('the drawing'); };
    page.get('floor-panel').box = panel;
    await sized({ window: h });
}

/** The lowest window whose roster stands in a row of cards under the room. */
async function lowestUnder() {
    for (await sized({ window: 1600 }); shared.dataset.dock === 'under' && height.window > 100;) {
        await sized({ window: height.window - 1 });
    }

    await sized({ window: height.window + 1 });
}

const pointer = (type, target) => { for (const fire of drawing.listeners[type]) { fire({ target, pointerType: 'mouse', buttons: 0, relatedTarget: null }); } };

/** Waits, at most four seconds, for what the page does on its own timers. */
async function until(done) {
    for (const end = Date.now() + 4000; Date.now() < end && !done();) {
        await sleep(20);
    }
}

/** One message of the live feed about a seat, `more` beside the members every message has. */
function said(t, held, more) {
    const { server_time } = http['/api/fleet/snapshot'];

    stream.dispatchEvent(Object.assign(new Event('mezzanine'), { data: JSON.stringify({
        t, feed_version: FEED_VERSION, server_time, install_id: held.install_id, seat_id: held.seat_id, ...more,
    }) }));
}

const heldSeat = (id) => http['/api/fleet/snapshot'].installs.flatMap((install) => install.seats).find((s) => s.seat_id === id);

/** A delta of the open desk's, each at the version after the last. */
function patched(patch) {
    const held = Object.assign(heldSeat(seat), patch);

    held.state_version += 1;
    said('seat.delta', held, { state_version: held.state_version, patch });
}

const DETAIL = `/api/fleet/seats/${seat}`;

/** Every helper the open desk's agent has, newest first. */
let helpers = heldSeat(seat).subagents;

/**
 * The open desk's helpers after `change`: the feed carries the newest eight of them and how many there are, and the detail
 * answer, where the run has one, every one of them.
 */
async function helpersBecome(change) {
    helpers = change(helpers);
    patched({ subagents: helpers.slice(0, 8), subagents_open: helpers.length });

    if (http[DETAIL] !== undefined) {
        http[DETAIL] = { ...http[DETAIL], ...heldSeat(seat), detail: {
            ...http[DETAIL].detail, open_calls: helpers.map((helper) => ({ ...helper, is_dispatch: 1, opened_at: helper.started_at })),
        } };
    }

    await sleep(150);
}

const named = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => ({ ...heldSeat(seat).subagents[0], call_id: `call-${from - i}`, title: `helper ${from - i}` }));

/** How often the open desk's detail was asked for, and what its answer waits for, `null` for nothing. */
let detailReads = 0;
let detailHeld = null;

globalThis.fetch = ((served) => async (path, options) => {
    if (path === DETAIL) {
        detailReads += 1;
        await detailHeld;
    }

    return served(path, options);
})(globalThis.fetch);

const STEPS = {
    'the page loads': () => until(() => desk(seat) !== undefined && row(seat) !== undefined),
    'the desk is opened from the drawing': async () => { desk(seat).focus(); desk(seat).press(); await until(opened); },
    'the desk is opened from the list': async () => { row(seat).focus(); click(row(seat)); await until(opened); },
    'the desk is opened from the roster': async () => { card(seat).focus(); click(card(seat)); await until(opened); },
    'another desk is opened from the drawing': async () => { desk(other).focus(); desk(other).press(); await sleep(100); },
    'a message is being typed': () => { slot('[data-panel-compose-text]').focus(); slot('[data-panel-compose-text]').value = 'half a sen'; },
    'the reader goes to the message box': () => slot('[data-panel-compose-text]').focus(),
    // The answer never comes: what the page shows is what stands while the post is out.
    'Post is pressed and the answer is out': async () => {
        const post = slot('[data-panel-compose-post]');
        const answered = globalThis.fetch;

        globalThis.fetch = (path, options) => (options?.method === 'POST' ? new Promise(() => {}) : answered(path, options));
        post.focus();
        click(post);
        await until(() => post.disabled);
    },
    "the desk's card ends": async () => {
        const held = heldSeat(seat);

        said('seat.delta', held, { state_version: held.state_version + 1, patch: { task: null } });
        await until(() => slot('[data-panel-compose-post]').hidden);
    },
    'a helper is dispatched': () => helpersBecome((held) => [{ ...held[0], call_id: 'call-new', title: 'check the changelog' }, ...held]),
    'eight more helpers are dispatched': () => helpersBecome((held) => [...named(8, 1), ...held]),
    'the agent has twelve helpers': () => helpersBecome(() => named(12, 1)),
    'a thirteenth helper is dispatched': () => helpersBecome((held) => [...named(13, 13), ...held]),
    'the newest helper finishes': () => helpersBecome((held) => held.slice(1)),
    'the two oldest helpers finish': () => helpersBecome((held) => held.slice(0, -2)),
    'the oldest helper finishes as another is dispatched': () => helpersBecome((held) => [...named(20, 20), ...held.slice(0, -1)]),
    'the newest helper falls idle': () => helpersBecome(([newest, ...others]) => [{ ...newest, activity_state: 'idle' }, ...others]),
    'the detail stops answering': () => { delete http[DETAIL]; },
    // The stream's last two messages, with no paint between them.
    'two helpers finish as the server deploys': async () => {
        const done = helpersBecome((held) => held.slice(0, -2));

        said('feed.close', heldSeat(seat), { reason: 'reload' });
        await done;
    },
    'the next detail answer is held': () => { let go; detailHeld = Object.assign(new Promise((resolve) => { go = resolve; }), { go: () => go() }); },
    'the held answer comes': async () => { detailHeld.go(); detailHeld = null; await sleep(150); },
    'every helper finishes': () => helpersBecome(() => []),
    "the agent's reporter is switched off": async () => {
        patched({ enabled: false });
        await sleep(150);
    },
    'the reader selects a helper': () => select(slot('[data-panel-interns]').children[0]),
    "the reader goes to the desk's row": () => row(seat).focus(),
    'another agent is retired': async () => {
        const held = heldSeat(other);

        said('seat.retired', held, { state_version: held.state_version + 1, reason: 'operator', at: http['/api/fleet/snapshot'].server_time });
        await until(() => row(other) === undefined);
    },
    'an agent arrives': async () => {
        said('seat.delta', { ...heldSeat(seat), seat_id: ARRIVAL }, { state_version: 2, patch: {} });
        await until(() => row(ARRIVAL) !== undefined);
    },
    // The list's own ordering, over the rows as they stand turned round.
    'the rows are turned round': async () => {
        const { arrange } = await import(pathToFileURL(join(dir, '..', 'wire', 'arrange.js')).href);

        arrange(page.get('floor-desks'), [...page.get('floor-desks').children].reverse());
    },
    'the reader goes to another desk': () => desk(other).focus(),
    'the reader goes to Older activity': async () => { await until(() => !page.get('floor-panel-more').hidden); page.get('floor-panel-more').focus(); },
    'Older activity is pressed on the last page': async () => { click(page.get('floor-panel-more')); await until(() => page.get('floor-panel-more').hidden); },
    // The 1 s tick, and the render a resize or a delta asks for.
    'the page repaints': () => sleep(1300),
    'the page repaints again': () => sleep(1300),
    // The 2-D drawing makes its desks again, and the browser says which one the mouse is now over.
    'the page repaints under the mouse': async () => { await sleep(1300); pointer('pointerover', desk(seat)); },
    'Older activity is pressed': async () => { click(page.get('floor-panel-more')); await sleep(150); },
    'the mouse comes onto the desk': () => pointer('pointerover', desk(seat)),
    'the window is just tall enough for cards under the room': lowestUnder,
    'a notice takes 35 px': () => sized({ chrome: height.chrome + 35 }),
    'the notice goes': () => sized({ chrome: height.chrome - 35 }),
    "the window is a phone's": () => onPhone({ w: 390, h: 844, stage: 464, panel: { left: 0, top: 338, right: 390, bottom: 844 } }),
    "the window is a phone's, its card a short one": () => onPhone({ w: 390, h: 844, stage: 464, panel: { left: 0, top: 640, right: 390, bottom: 844 } }),
    "the window is a phone's on its side": () => onPhone({ w: 844, h: 390, stage: 320, panel: { left: 388, top: 109, right: 828, bottom: 382 } }),
    'the page can draw no 3-D floor': () => {
        document.getElementById('floor').dataset.webgl = 'none';
        drawing.scrollIntoView = () => moves.push('the drawing');
    },
    'the window is 35 px lower': () => sized({ window: height.window - 35 }),
    'the window is 35 px taller': () => sized({ window: height.window + 35 }),
    // The clocks 46 s on with nothing said by the server, read as the page's own tick leaves it, before any render.
    'nothing is heard for 45 s': async () => {
        const now = Date.now;

        Date.now = () => now() + 46000;
        ticks.forEach((tick) => tick());
        shown.push(says());
        await sleep(1300);
    },
    'the desk goes': async () => { gone = true; await sleep(1300); },
    'Escape is pressed': async () => { press('Escape'); await sleep(150); },
    'Escape is pressed in a composition': async () => { press('Escape', { isComposing: true }); await sleep(150); },
    'Escape is pressed in the cab': async () => { cab.open = true; press('Escape'); await sleep(150); cab.open = false; },
    'Close is pressed': async () => { page.get('floor-panel-close').focus(); click(page.get('floor-panel-close')); await sleep(150); },
};

/** The Desks list as it reads: each row's first line, its link's address and its other lines. */
function lines() {
    return page.get('floor-desks').children.map(({ children: [link, rest] }) => [
        link.textContent, link.href, rest === undefined || rest.hidden ? [] : rest.children.map((line) => line.textContent),
    ]);
}

function focused() {
    const on = document.activeElement;

    if (on === body) {
        return 'body';
    }

    return on.id ?? on.slot ?? (on.name === 'a' ? `${page.get('floor-roster-cards').contains(on) ? 'card' : 'row'}:${on.href.split('/').at(-1)}` : on.name === 'g' ? `desk:${on.getAttribute('data-key')}` : on.name);
}

/** The drawn size of a shown `<img>`'s picture, or `null`: a character's and an empty chair's differ. */
function pictured(img) {
    const size = img?.hidden === false && decodeURIComponent(img.src ?? '').match(/ width="([^"]*)" height="([^"]*)"/);

    return size ? `${size[1]}x${size[2]}` : null;
}

function pictures() {
    const cards = page.get('floor-roster-cards').children.flatMap((li) => li.children).filter((n) => n.name === 'a');

    return Object.fromEntries([
        ...cards.map((link) => [link.href.split('/').at(-1), pictured(link.children.find((n) => n.name === 'img'))]),
        ['card', opened() ? pictured(slots.get('portrait')) : null],
    ]);
}

/** What stands on the page in the four places that say who needs a person, or whether that can be said. */
const says = () => JSON.stringify([document.title, ...['attention-count', 'floor-roster-count', 'floor-health-text'].map((id) => page.get(id).textContent)]);
const shownLines = (name) => (slots.get(name)?.hidden === false ? slots.get(name).children : []);
const seen = [];

for (const step of steps) {
    scrolled = false;
    moves = [];
    shown = [says()];
    await STEPS[step]();
    settle();
    seen.push({ step, focus: focused(), open: opened(), text: slots.get('compose-text')?.value ?? null,
        unsendable: slots.get('compose-text')?.readOnly === true && slots.get('compose-post').hidden, rows: lines(), scrolled, moves,
        dock: shared.dataset.dock, peek: page.get('floor-peek').hidden ? null : page.get('floor-peek').children.find((part) => part.getAttribute('class') === 'roster-name').textContent,
        tags: page.get('floor2d-tags')?.dataset.mode ?? null, activity: (slots.get('activity-plain')?.children ?? []).map((line) => line.textContent),
        older: !page.get('floor-panel-more').hidden, details: slots.get('details-note')?.textContent ?? null, pictures: pictures(),
        helpers: shownLines('interns').map((line) => line.textContent), helpers_note: slot('[data-panel-interns-statement]').textContent, detail_reads: detailReads, flags: shownLines('flags').map((line) => [line.textContent, { ...line.dataset }]),
        selected: selected === null ? null : selected.isConnected && !rewritten, said: [...shown, says()].filter((line, i, all) => all.indexOf(line) === i).map((line) => JSON.parse(line)) });
}

console.log(JSON.stringify(seen));
process.exit(0);
