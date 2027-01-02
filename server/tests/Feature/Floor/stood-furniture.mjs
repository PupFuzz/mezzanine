/**
 * THE 3-D FLOOR's FURNITURE, STOOD UNDER NODE — for the probes that read what `floor3d/furniture.js` stands
 * (`look-probe.mjs`, `desk-light-probe.mjs`, `ink-probe.mjs`). `wire` is the probe's argv[2]: the client's `wire/`
 * directory, shipped or a MUTATED COPY of the tree, whose `floor3d/furniture.js` is the one stood. The kit is the
 * repository's, its files read as the asset route serves them, painted in the house theme. The caller has resolved the bare `three` to the tree's
 * vendored Three (`wireThree()`, or its own `registerHooks()`) before it stands any.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { primitivesIn } from '../../../../tools/floor-models/glb.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');

/** An object any member of which is itself, called or read: the drawing surface a picture is painted on and thrown away. */
const inert = new Proxy(function () {}, { get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : inert), set: () => true, apply: () => inert });
const pixel = new Proxy({}, { get: (_, name) => (name === 'getImageData' ? () => ({ data: [0, 0, 0, 255] }) : inert), set: () => true });
const canvas = () => ({ width: 1, height: 1, getContext: () => pixel });

/** The browser's `Path2D` for a room painted on `inertPage`'s canvases, its back wall's birdhouse included: it holds nothing. */
export class InertPath2D {
    roundRect() {}

    arc() {}
}

/** The document a room is made over (`floor3d/room-paint.js`): its canvases and its styles draw nothing. */
export const inertPage = {
    createElement: (name) => (name === 'canvas' ? canvas() : inert),
    body: inert,
    defaultView: { getComputedStyle: () => ({}) },
};

/**
 * Resolve the bare `three` to `wire`'s vendored Three, as the page's import map does, and return the URL of a path under
 * the client's `js/` directory (`wire`'s parent).
 */
export function wireThree(wire) {
    const js = (path) => pathToFileURL(join(wire, '..', path)).href;
    const THREE = js('vendor/three/three.module.js');

    registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

    return js;
}

/** The repository's kit kind map and house theme: `{ KITMAP, HOUSE }`. */
export async function furnitureKit() {
    return {
        KITMAP: await import(pathToFileURL(join(KIT, 'map.js')).href),
        HOUSE: await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'studio', 'theme.js')).href),
    };
}

/**
 * How many instances a placement of `kind` at a desk is drawn in: a primitive each of its kit file, a material each of its
 * built model, or the one box a placeholder desk's slab and seat each are (`furniture-placements.js`'s `placeholder`).
 */
export function drawnIn({ FILES, BUILT, MODELS }, kind) {
    if (kind === 'placeholder') {
        return 1;
    }

    return BUILT.includes(kind) ? new Set(MODELS[kind].parts.map((p) => p.material)).size : primitivesIn(join(KIT, FILES[kind]));
}

/** `createFurniture()`'s options for the house theme over `kit` (`furnitureKit()`), with `ready` and `fetch` the caller's. */
export function furnitureOptions({ KITMAP, HOUSE }, { ready, fetch }) {
    return {
        map: KITMAP,
        theme: 'studio',
        palette: HOUSE.PALETTE,
        rules: HOUSE.RULES,
        pixelRatio: 1,
        piece3d: HOUSE.piece3d,
        dressing3d: HOUSE.dressing3d,
        ready,
        fetch,
    };
}

/**
 * The furniture stood over `world`, once every kit file it asked for has answered: `{ furniture, group, complete }`,
 * `group` the scene graph group its meshes stand in, `complete` false when a file never answered. The caller disposes of it.
 */
export async function standFurniture(wire, world) {
    const { Group } = await import(pathToFileURL(join(wire, '..', 'vendor', 'three', 'three.module.js')).href);
    const { createFurniture } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'furniture.js')).href);
    let answered = 0;
    const group = new Group();
    const furniture = createFurniture(group, furnitureOptions(await furnitureKit(), {
        ready: () => { answered++; },
        fetch: async (url) => {
            const b = readFileSync(join(KIT, url.split('/').pop()));

            return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
        },
    }));

    furniture.rebuild(world);

    for (let k = 0; k < 500 && answered < furniture.requested().length; k++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    return { furniture, group, complete: answered >= furniture.requested().length };
}
