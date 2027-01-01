/**
 * THE FLOOR PAGE STARTED OVER A STAND-IN DOCUMENT — `floor/floor-page.js`, the wiring both floor routes run, with a
 * stand-in renderer that keeps the scenes it is handed, and with one request to the asset route refused where the input
 * names one. `node`, no dependencies. Driven by `Tests\Feature\Floor\StartsTheFloorPage`.
 *
 * argv: the floor's module directory (the shipped `public/js/floor`, or a mutated copy's). stdin: JSON
 * `{ "ids": [<every id the page declares>], "root": {<the page's `#floor` data attributes, as `dataset` spells them>},
 *    "route": "2d" | "3d", "http": {<path>: <body>}, "refuse": <an `/art/…` path> | null, "times": <how many of its requests are refused> | null for all, "ride": <whether the page was entered by a ride>, "wall": <whether it is a wall screen> }`.
 * The page is painted once more after its desks are drawn. stdout: JSON `{ "desks": <how many the last scene painted holds, `null` with no scene>,
 * "asked": [<every `/art/…` module path imported by address, in order>], "listed": [<each row's link in the Desks list>],
 * "overflow": [<each line of the overflow list>], "statement": <the layout statement>, "notices": [<each notice>],
 * "title": <the browser tab's title>, "attention": <the header's count of who needs a person>, "alert_seen": <who the person alert has seen need one, as the tab stores it>, "roster": [<each card's link, or a heading's text>],
 * "roster_count": <the roster's header>, "name": <the floor's heading>, "nav": <the page header's nav item for this page>,
 * "health": { "pill", "word", "problems": [<each line under the header>], "problem_writes": [<how many times each one's text was written>], "tones": {<pill and toned reading>: tone}, "last_read", "discrepancy" },
 * "wall": { "went": [<each address a wall screen's first step went to>], "addresses": [<each one it put in the address bar>], "fits": <how often the drawing's resize fitted the floor> },
 * "ride": { "at_reveal": <the ride's phase as the page first ended the arrival's hold, or `null`>, "after": <its phase once the desks are drawn, or `null`> } }`.
 * Reduced motion is on here, so an arrival is over as soon as the page performs it.
 *
 * ⛔ A REFUSED IMPORT IS A REJECTED `import()`, as a dropped request is in a browser; how a browser answers a SECOND
 * `import()` of an address that failed is not modelled.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Element, openPage } from './fake-floor-page.mjs';

const dir = process.argv[2];
const { ids, root, route, http, refuse, times, ride, wall } = JSON.parse(readFileSync(0, 'utf8'));
const resources = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'resources');
const asked = [];
let refused = 0;

registerHooks({
    resolve(specifier, context, next) {
        if (!specifier.startsWith('/art/')) {
            return next(specifier, context);
        }

        const path = specifier.split('?')[0];

        asked.push(path);

        if (path === refuse && (times === null || refused < times)) {
            refused += 1;

            throw new TypeError(`Failed to fetch dynamically imported module: ${specifier}`);
        }

        return { url: pathToFileURL(join(resources, path.slice('/art/'.length))).href, shortCircuit: true };
    },
});

const page = new Map(ids.map((id) => [id, new Element(id)]));

openPage({ page, root, http, resources });

/** A wall screen's page (§ 4.4): what it did, and its step and its drawing's resize, each run by hand below. */
const onWall = { went: [], addresses: [], fits: 0 };
const steps = [];
const resizes = [];

if (wall) {
    const { setTimeout: arm } = globalThis;
    const header = new Element('header');

    document.body.className = 'page-wall';
    new Element('main').append(header);
    header.append(page.get('floor-health'));
    window.location.assign = (address) => onWall.went.push(address);
    window.history.pushState = window.history.replaceState = (state, title, address) => onWall.addresses.push(address);
    window.ResizeObserver = class {
        constructor(resized) { this.resized = resized; }

        observe(element) { if (element === page.get('floor-drawing')) { resizes.push(this.resized); } }
    };
    window.setTimeout = (fire, ms, ...rest) => (ms === 30_000 ? steps.push(fire) : arm(fire, ms, ...rest));
}

/** By element, how many times its text was written. */
const written = new Map();
const make = document.createElement;

document.createElement = (name) => {
    const element = make(name);
    let held = element.textContent;

    return Object.defineProperty(element, 'textContent', {
        get: () => held,
        set: (text) => { held = text; written.set(element, (written.get(element) ?? 0) + 1); },
    });
};

let scene = null;
let hooks = null;

/** The ride's phase each time the page ended the arrival's hold. */
const reveals = [];

document.documentElement.classList = { replace: () => reveals.push(hooks.rideNow()?.phase ?? null) };

if (ride) {
    // the arrival's record as the layout's head script writes it, far enough ahead that a slow start never outlasts it
    Object.assign(document.documentElement.dataset, { rideArrival: 'ride', rideArrivalAt: String(performance.now() + 60000) });
}

const renderer = {
    camera: (screen) => ({
        show() {},
        current: (camera) => camera,
        fit() { onWall.fits += 1; },
        focus() {},
        uncover() {},
        resize: (surface) => screen.resize(surface),
        gestures() {},
        keys: { acts: {} },
    }),
    create: (art, given) => {
        hooks = given;

        return { paint: (painted) => { scene = painted; }, refresh() {}, paintCab() {}, cabTheme() {} };
    },
};

const { startFloorPage } = await import(pathToFileURL(join(dir, 'floor-page.js')).href);

startFloorPage(document, window, { renderer, route });

// Until the desks are in the scene, or four seconds with none: everything the page waits on here answers at once.
for (const until = Date.now() + 4000; Date.now() < until && (scene?.desks.length ?? 0) === 0;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
}

// One paint more, over the same fleet: a desk's press asks for one.
if (scene !== null && scene.desks.length > 0) {
    hooks.select(scene.desks[0].seat_id);
    await new Promise((resolve) => setTimeout(resolve, 50));
}

if (wall) {
    resizes.forEach((resized) => resized());
    await steps.shift()();
}

const lines = (id) => page.get(id).children.map((item) => item.textContent);
const text = (id) => page.get(id).textContent;

console.log(JSON.stringify({
    desks: scene?.desks.length ?? null,
    asked,
    listed: page.get('floor-desks').children.map((item) => item.children[0].href),
    overflow: lines('floor-overflow'),
    statement: page.get('floor-layout-statement').textContent,
    notices: lines('floor-notices'),
    title: document.title,
    attention: text('attention-count'),
    alert_seen: sessionStorage.getItem('mezzanine.alerts.seen'),
    roster: page.get('floor-roster-cards').children.map((item) => item.children[0]?.href ?? item.textContent),
    roster_count: text('floor-roster-count'),
    name: page.get('floor-name').textContent,
    nav: page.get('nav-floor').textContent,
    health: {
        pill: text('floor-health-text'),
        word: text('floor-health-word'),
        problems: lines('floor-problems'),
        problem_writes: page.get('floor-problems').children.map((line) => written.get(line)),
        tones: Object.fromEntries(['pill', 'feed', 'store', 'derivation', 'sweep', 'stats']
            .map((key) => [key, page.get(key === 'pill' ? 'floor-health-pill' : `floor-${key}`).dataset.tone])),
        last_read: text('floor-last-read'),
        discrepancy: text('floor-discrepancy'),
    },
    wall: onWall,
    ride: { at_reveal: reveals[0] ?? null, after: hooks?.rideNow()?.phase ?? null },
}));
process.exit(0);
