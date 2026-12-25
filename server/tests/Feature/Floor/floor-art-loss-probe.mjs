/**
 * THE FLOOR PAGE STARTED OVER A STAND-IN DOCUMENT — `floor/floor-page.js`, the wiring both floor routes run, with a
 * stand-in renderer that keeps the scenes it is handed, and with one request to the asset route refused where the input
 * names one. `node`, no dependencies. Driven by `Tests\Feature\Floor\StartsTheFloorPage`.
 *
 * argv: the floor's module directory (the shipped `public/js/floor`, or a mutated copy's). stdin: JSON
 * `{ "ids": [<every id the page declares>], "root": {<the page's `#floor` data attributes, as `dataset` spells them>},
 *    "route": "2d" | "3d", "http": {<path>: <body>}, "refuse": <an `/art/…` path> | null, "times": <how many of its requests are refused> | null for all }`.
 * stdout: JSON `{ "desks": <how many the last scene painted holds, `null` with no scene>,
 * "asked": [<every `/art/…` module path imported by address, in order>], "listed": [<each row's link in the Desks list>],
 * "overflow": [<each line of the overflow list>], "statement": <the layout statement>, "notices": [<each notice>] }`.
 *
 * ⛔ A REFUSED IMPORT IS A REJECTED `import()`, as a dropped request is in a browser; how a browser answers a SECOND
 * `import()` of an address that failed is not modelled.
 */

import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node as SvgNode } from './fake-svg-node.mjs';

const dir = process.argv[2];
const { ids, root, route, http, refuse, times } = JSON.parse(readFileSync(0, 'utf8'));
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

/** An element of the page: the painter probes' node, with the members the page's wiring reads beside them. */
class Element extends SvgNode {
    hidden = false;

    clientWidth = 1280;

    clientHeight = 640;

    href = 'http://floor.test/';

    classList = { replace() {} };

    hasAttribute(k) { return Object.hasOwn(this.attrs, k); }

    removeAttribute(k) { delete this.attrs[k]; }
}

const page = new Map(ids.map((id) => [id, new Element(id)]));
const home = new Element('a');

Object.assign(page.get('floor').dataset, root);

globalThis.document = {
    documentElement: new Element('html'),
    getElementById: (id) => page.get(id) ?? null,
    querySelector: (selector) => (selector === 'a.floor-home' ? home : null),
    createElement: (name) => Object.assign(new Element(name), {
        // The page's text measurer: six px a character, whatever the font.
        getContext: () => ({ measureText: (text) => ({ width: text.length * 6 }) }),
    }),
};
globalThis.window = Object.assign(globalThis, {
    location: { pathname: `/floor/${root.floor}`, replace() {}, assign() {} },
    history: { pushState() {}, replaceState() {} },
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    ResizeObserver: class { observe() {} },
    EventSource: class extends EventTarget {
        constructor() {
            super();
            setTimeout(() => this.dispatchEvent(new Event('open')), 0);
        }

        close() {}
    },
    fetch: async (path) => {
        const file = join(resources, String(path).replace(/^\/art\//, ''));

        if (String(path).startsWith('/art/') && existsSync(file)) {
            return new Response(readFileSync(file, 'utf8'));
        }

        return Object.hasOwn(http, path) ? new Response(JSON.stringify(http[path])) : new Response('', { status: 404 });
    },
});

let scene = null;
const renderer = {
    camera: (screen) => ({
        show() {},
        current: (camera) => camera,
        fit() {},
        resize: (surface) => screen.resize(surface),
        gestures() {},
        keys: { acts: {} },
    }),
    create: () => ({ paint: (painted) => { scene = painted; }, refresh() {}, paintCab() {}, cabTheme() {} }),
};

const { startFloorPage } = await import(pathToFileURL(join(dir, 'floor-page.js')).href);

startFloorPage(document, window, { renderer, route });

// Until the desks are in the scene, or four seconds with none: everything the page waits on here answers at once.
for (const until = Date.now() + 4000; Date.now() < until && (scene?.desks.length ?? 0) === 0;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
}

const lines = (id) => page.get(id).children.map((item) => item.textContent);

console.log(JSON.stringify({
    desks: scene?.desks.length ?? null,
    asked,
    listed: page.get('floor-desks').children.map((item) => item.children[0].href),
    overflow: lines('floor-overflow'),
    statement: page.get('floor-layout-statement').textContent,
    notices: lines('floor-notices'),
}));
process.exit(0);
