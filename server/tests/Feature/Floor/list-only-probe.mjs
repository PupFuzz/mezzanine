/**
 * THE 3-D FLOOR's PAGE WHERE THE BROWSER HAS NO WebGL 2 — the shipped `floor3d/main.js` run whole, the hoisted page it starts
 * (`floor/floor-page.js`) a stand-in that keeps the renderer it is handed. argv[2] is the client's `wire/` directory
 * (shipped or a mutated copy); stdout is `{ "route", "swapped": "taken" | <the error's message> }`: what the page's
 * drawing does with a work act's prop put in at its dwell's end (`docs/design/FLOOR.md` § 6.9).
 */

import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const main = pathToFileURL(join(process.argv[2], '..', 'floor3d', 'main.js')).href;
/** The vendored library's own bare import of itself, which a page's import map answers. */
const THREE = pathToFileURL(join(process.argv[2], '..', 'vendor', 'three', 'three.module.js')).href;
const page = `data:text/javascript,${encodeURIComponent('export const startFloorPage = (document, window, handed) => { globalThis.handed = handed; };')}`;

registerHooks({
    resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true }
        : context.parentURL === main && specifier === '../floor/floor-page.js' ? { url: page, shortCircuit: true }
            : next(specifier, context)),
});

const element = () => ({ dataset: {}, getContext: () => null });

globalThis.window = globalThis;
globalThis.document = { getElementById: element, createElement: element };

await import(main);

const { renderer, route } = globalThis.handed;
let swapped = 'taken';

try {
    renderer.create({}, {}).swapProps([{ key: 'a-desk', element: {} }]);
} catch (error) {
    swapped = error.message;
}

process.stdout.write(JSON.stringify({ route, swapped }));
