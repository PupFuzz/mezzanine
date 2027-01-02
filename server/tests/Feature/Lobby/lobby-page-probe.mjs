/**
 * THE LOBBY PAGE's OWN SCRIPT, STARTED — `lobby/main.js`, the module the page loads, run as the page runs it, over a
 * stand-in document carrying every element the page declares. `node`, no dependencies. Driven by
 * `Tests\Feature\Lobby\StartsTheLobbyPage`.
 *
 * argv: the lobby's module directory (the shipped `public/js/lobby`, or a mutated copy's). stdin: JSON
 * `{ "ids": [<every id the page declares>], "hidden": [<each id it ships hidden>], "surface": { "width": n, "height": n }, "http": {<path>: <body>}, "refused": [<path>], "signed_out": [<path>], "late": [<path>], "deltas": [<a `seat.delta`'s members>], "later_ms": n, "wall": <whether the page is a wall screen>, "layout_fails_once": <whether the first read of the layout answers 503>, "layout_hangs_once": <whether it never answers>, "refreshed": <whether *Refresh* is then pressed> }` —
 * `http`, which may be left out, is what each API path answers; `refused` the paths that answer 503 and `signed_out` those that answer 401, and `late` those of `http` that answer only once the page has drawn its first frame; `deltas` what the stream then says, one
 * after another; `later_ms`, which may be left out, puts the browser's clock, which stands still, on by that much and has the page's 1 s tick
 * run once more, with nothing arriving; under `layout_fails_once` the wait for
 * the layout's retry is run by hand; and `surface` is what
 * `#lobby-building` measures WHILE THE ROOM's STYLE IS ON IT (`building-scene.js`'s `surfaceStyle()` sets an
 * `aspectRatio`). stdout: JSON — what the script threw at startup, the streams it opened and `#lobby-building`'s
 * `surfaceStyle()` members as each opened (card#12319 review F1: the un-drawn style put back after the startup's
 * measure, read before any render could re-write it), the reads it made, where a wall screen's first step went, the browser tab's title, the header's count of who needs a person (`null` while it is
 * hidden) and its list, each `[<text>, <its link, or null>]`, who the person alert has seen need one, as the tab stores it, and the text the page shows after it. `says` is the
 * building's own lines, its health line and the count of who needs a person — once started, and once more after `later_ms`.
 *
 * ⛔ THE ONE LAYOUT FACT THIS STAND-IN MODELS IS THE ONE card#12319 TURNED ON, AS MEASURED IN CHROMIUM: un-drawn,
 * `#lobby-building` holds only the empty camera's layer and has no height of its own, so it measures ZERO high at its
 * full width (1384 × 0 CSS px in a 1,400 × 1,000 window on the sandbox, read at `DOMContentLoaded` and again after
 * `load`). With the room's style on it, it measures `surface`. Every other element measures nothing, which no startup
 * path reads. ⚠ It is a model of the browser's layout, not the browser: `tools/design/floor-ride.browser.mjs`'s lobby
 * rows load the served page in headless Chromium and are the real-surface check.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStorages } from '../Support/fake-storage.mjs';

const moduleDir = process.argv[2];
const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');
const surface = payload.surface ?? { width: 1384, height: 692 };

class FakeNode {
    constructor(tag, id = null) {
        this.tagName = tag.toUpperCase();
        this.id = id;
        this.children = [];
        this.parentElement = null;
        this.attrs = {};
        this.dataset = {};
        this.hidden = false;
        this.text = '';
        /** How many times the element's text was written: an alert is read aloud on each. */
        this.writes = 0;
        this.listeners = {};
        this.scrollTop = 0;
        this.scrollLeft = 0;
        const props = {};
        this.style = new Proxy(props, {
            get: (t, k) => (k === 'setProperty' ? (n, v) => { t[n] = v; } : k === 'removeProperty' ? (n) => { delete t[n]; } : t[k] ?? ''),
            set: (t, k, v) => { t[k] = v; return true; },
        });
        this.classList = { add() {}, remove() {}, toggle() {}, replace() {}, contains: () => false };
    }

    get clientWidth() {
        return this.id === 'lobby-building' ? surface.width : 0;
    }

    // The layout fact (see the header): the surface's height is the room style's, and nothing without it.
    get clientHeight() {
        return this.id === 'lobby-building' && this.style.aspectRatio !== '' ? surface.height : 0;
    }

    get textContent() { return this.text; }

    set textContent(text) { this.text = text; this.writes += 1; }

    get firstElementChild() { return this.children[0] ?? null; }

    get lastChild() { return this.children.at(-1) ?? null; }

    get childNodes() { return this.children; }

    get parentNode() { return this.parentElement; }

    get nextElementSibling() { return this.nextSibling; }

    get nextSibling() { return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1] ?? null; }

    get ownerDocument() { return globalThis.document; }

    contains(node) { return node === this || this.children.some((child) => child.contains(node)); }

    insertBefore(node, next) { this.#detach(node); this.children.splice(next === null ? this.children.length : this.children.indexOf(next), 0, node); }

    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }; }

    setAttribute(k, v) { this.attrs[k] = String(v); }

    getAttribute(k) { return this.attrs[k] ?? null; }

    removeAttribute(k) { delete this.attrs[k]; }

    hasAttribute(k) { return Object.hasOwn(this.attrs, k); }

    toggleAttribute(k, on) { if (on) { this.attrs[k] = ''; } else { delete this.attrs[k]; } return on; }

    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }

    removeEventListener() {}

    #detach(node) {
        const p = node.parentElement;

        if (p !== null) {
            p.children.splice(p.children.indexOf(node), 1);
        }

        node.parentElement = this;
    }

    append(...nodes) { for (const n of nodes) { if (typeof n === 'object') { this.#detach(n); this.children.push(n); } } }

    appendChild(n) { this.append(n); return n; }

    prepend(...nodes) { for (const n of nodes.reverse()) { this.#detach(n); this.children.unshift(n); } }

    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }

    after(n) { const p = this.parentElement ?? root; p.#detach(n); p.children.splice(p.children.indexOf(this) + 1, 0, n); }

    remove() { this.parentElement?.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; }

    matches() { return false; }

    /** The header, for the health line under test on a wall screen: the document here is flat. */
    closest(selector) { return selector === 'header' ? this : null; }

    querySelector() { return null; }

    querySelectorAll() { return []; }

    focus() {}

    showModal() {}

    close() {}
}

const root = new FakeNode('main', 'page');
const byId = new Map();

for (const id of payload.ids ?? []) {
    const node = new FakeNode('div', id);

    node.hidden = (payload.hidden ?? []).includes(id);
    root.append(node);
    byId.set(id, node);
}

// The document is flat but for what the startup path walks: the building line's box and the notices' each hold a face as the
// first child (`.lobby-line-face`, `.lobby-board-face`, which `directory.js`'s `dockingEntry()` styles), as the page's markup does.
byId.get('lobby-line')?.append(new FakeNode('div'));
byId.get('lobby-board')?.append(new FakeNode('div'));

// The page's `#lobby` carries the lobby's own route, as the Blade page writes it.
byId.get('lobby')?.dataset && (byId.get('lobby').dataset.lobbyHref = '/dashboard');

const html = new FakeNode('html');
/** The page's mount of the person alert's bell. */
const bell = new FakeNode('div');

openStorages();

/** A wall screen's page (§ 4.4): its first step, run by hand below, and where it went. */
const steps = [];
const went = [];

if (payload.wall === true) {
    const arm = globalThis.setTimeout;

    root.classList.contains = (name) => name === 'page-wall';
    globalThis.location = { pathname: '/dashboard', assign: (address) => went.push(address) };
    globalThis.setTimeout = (fire, ms, ...rest) => (ms === 30_000 ? steps.push(fire) : arm(fire, ms, ...rest));
}

/** The layout's first retry (§ 9 F17), a cadence after a read of it failed: held here, and run by hand below. */
const retries = [];
/** The page's renders asked for and not yet done (`wire/live-page.js` runs each on a timer of 0 ms), counted under `layout_fails_once`. */
let renders = 0;
let layoutFails = payload.layout_fails_once === true;
let layoutHangs = payload.layout_hangs_once === true;

if (layoutFails) {
    const arm = globalThis.setTimeout;

    const counted = (fire) => async () => {
        try {
            await fire();
        } finally {
            renders -= 1;
        }
    };

    globalThis.setTimeout = (fire, ms, ...rest) => {
        if (ms === 10_000) {
            return retries.push(fire);
        }

        renders += ms === 0 ? 1 : 0;

        return arm(ms === 0 ? counted(fire) : fire, ms, ...rest);
    };
}

const listeners = {};
const streams = [];
const reads = [];

globalThis.document = {
    title: 'Mezzanine',
    activeElement: root,
    documentElement: html,
    body: root,
    getElementById: (id) => byId.get(id) ?? null,
    createElement: (tag) => new FakeNode(tag),
    createElementNS: (ns, tag) => new FakeNode(tag),
    createTextNode: (text) => Object.assign(new FakeNode('#text'), { textContent: text }),
    querySelector: (selector) => (selector === '[data-person-alert]' ? bell : null),
    querySelectorAll: () => [],
    addEventListener: () => {},
};

globalThis.window = globalThis;
globalThis.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
globalThis.removeEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.innerWidth = 1400;
globalThis.innerHeight = 1000;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
/** The surface's style members `building-scene.js`'s `surfaceStyle()` writes — the room's, or none. */
const SURFACE_MEMBERS = ['aspectRatio', 'maxHeight', 'overflow', 'position', 'cursor', 'backgroundColor'];
const surfaceStyleNow = () => Object.fromEntries(SURFACE_MEMBERS.map((k) => [k, byId.get('lobby-building')?.style[k] ?? null]));
/** `#lobby-building`'s style as each stream opened: after the startup's `surface()` reads, before any render. */
const styleAtStream = [];

/** The page's listener for a message of the stream. */
let hear = null;

globalThis.EventSource = class {
    constructor(url) { streams.push(String(url)); styleAtStream.push(surfaceStyleNow()); this.readyState = 0; }

    addEventListener(type, fn) {
        if (type === 'mezzanine') { hear = fn; }

        // A wall screen steps only over a stream that has opened; in every other run it never does.
        if (type === 'open' && payload.wall === true) { setTimeout(fn, 0); }
    }

    close() {}
};
// A read the input answers is answered at once; every other stays pending, as all do in a run about what the page OPENS.
globalThis.fetch = (path) => {
    reads.push(String(path));

    if ((payload.refused ?? []).some((refused) => String(path).startsWith(refused))) {
        return Promise.resolve(new Response('{}', { status: 503 }));
    }

    if (path === '/api/building' && layoutHangs) {
        layoutHangs = false;

        return new Promise(() => {});
    }

    if (path === '/api/building' && layoutFails) {
        layoutFails = false;

        return Promise.resolve(new Response('{}', { status: 503 }));
    }

    if ((payload.signed_out ?? []).includes(String(path))) {
        return Promise.resolve(new Response('{}', { status: 401 }));
    }

    if (!Object.hasOwn(payload.http ?? {}, path)) {
        return new Promise(() => {});
    }

    const answer = new Response(JSON.stringify(payload.http[path]));

    return (payload.late ?? []).includes(String(path)) ? new Promise((resolve) => setTimeout(() => resolve(answer), 20)) : Promise.resolve(answer);
};

/** The browser's clock stands still, so an age on the page is the snapshot's own at any speed of the host. */
const started = Date.now();

Date.now = () => started;

/** The page's repeating timers — its 1 s tick — run by hand under `later_ms`. */
const ticks = [];

globalThis.setInterval = (fire) => ticks.push(fire);

/** An element's text while it is shown, else `null`. */
const read = (id) => (byId.get(id)?.hidden === false ? byId.get(id).textContent : null);

let threw = null;

try {
    await import(pathToFileURL(join(moduleDir, 'main.js')).href);
} catch (error) {
    threw = error instanceof Error ? error.message : String(error);
}

// The page's first render and every timer the startup set at 0 ms.
await new Promise((resolve) => setTimeout(resolve, 50));

if ((payload.deltas ?? []).length > 0) {
    const { FEED_VERSION } = await import(pathToFileURL(join(moduleDir, '..', 'wire', 'fleet-client.js')).href);

    for (const delta of payload.deltas) {
        hear({ data: JSON.stringify({ t: 'seat.delta', feed_version: FEED_VERSION, ...delta }) });
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
}

/** Waits until `done()`, for 5 s at most; each look lets the page's own timers and answers run first. */
async function until(done) {
    for (let waited = 0; waited < 5000; waited += 50) {
        await new Promise((resolve) => setTimeout(resolve, 50));

        if (done()) {
            return;
        }
    }
}

// A late snapshot is applied once the page has asked for the layout, which it does over an applied snapshot alone.
if ((payload.late ?? []).includes('/api/fleet/snapshot')) {
    await until(() => reads.includes('/api/building'));
}

// The retry is run with no render under way, however slow the host: one still running would be followed by a second, and the
// page would not read what the retry's own render left.
if (payload.layout_fails_once === true) {
    await until(() => retries.length > 0 && renders === 0);
}

if (payload.refreshed === true) {
    byId.get('lobby-refresh').listeners.click.forEach((press) => press());

    await until(() => reads.filter((path) => path === '/api/building').length > 1);

    // The answer's own turn.
    await new Promise((resolve) => setTimeout(resolve, 50));
}

const refusedLayout = read('lobby-layout-statement');

for (const retry of retries.splice(0)) {
    retry();
    await until(() => renders === 0);
}

for (const step of steps.splice(0)) {
    await step();
}

const shown = (id) => {
    const node = byId.get(id);

    return node === undefined ? null : { text: node.textContent, hidden: node.hidden };
};

const says = () => ({
    title: document.title,
    attention: read('attention') === null ? null : read('attention-count'),
    pill: read('lobby-health') === null ? null : read('lobby-health-text'),
    word: read('lobby-health-word'),
    notice: read('lobby-health-notice'),
    tones: Object.fromEntries(['health-pill', 'feed', 'store', 'derivation', 'sweep', 'stats'].map((key) => [key, byId.get(`lobby-${key}`)?.dataset.tone ?? null])),
    problems: byId.get('lobby-problems')?.children.map((line) => line.textContent),
    problem_writes: byId.get('lobby-problems')?.children.map((line) => line.writes),
    counts: read('lobby-counts'),
    needing: read('lobby-needing'),
    chips: read('lobby-chips') === null ? null : byId.get('lobby-chips').children.map((chip) => [chip.textContent, chip.style['--fill']]),
    reporting: read('lobby-reporting'),
    stamp: read('lobby-stamp'),
    discrepancy: read('lobby-discrepancy'),
    notices: byId.get('lobby-notices')?.children.map((note) => note.textContent),
    notice_writes: byId.get('lobby-notices')?.children.map((note) => note.writes),
    log_link: read('lobby-log-link') !== null,
});
const said = [says()];

if (payload.later_ms !== undefined) {
    Date.now = () => started + payload.later_ms;
    ticks.forEach((tick) => tick());
    said.push(says());
}

process.stdout.write(JSON.stringify({
    says: said,
    threw,
    streams,
    style_at_stream: styleAtStream,
    went,
    layout_statements: [refusedLayout, read('lobby-layout-statement')],
    reads,
    start_failure: shown('lobby-start-failure'),
    title: document.title,
    attention: byId.get('attention')?.hidden === false ? byId.get('attention-count').textContent : null,
    alert_seen: sessionStorage.getItem('mezzanine.alerts.seen'),
    attention_list: (byId.get('attention-list')?.children ?? []).map(({ children: [link] }) => [link.textContent, link.getAttribute('href')]),
    feed: shown('lobby-feed'),
    totals: shown('lobby-totals'),
    floors: (byId.get('lobby-floors')?.children ?? []).map((li) => li.firstElementChild?.textContent || li.textContent),
}));

process.exit(0);
