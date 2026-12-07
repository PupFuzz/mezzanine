/**
 * THE 3-D FLOOR's FURNITURE, STOOD UNDER NODE — for the probes that read what `floor3d/furniture.js` stands
 * (`look-probe.mjs`, `desk-light-probe.mjs`). `wire` is the probe's argv[2]: the client's `wire/` directory, shipped or a
 * MUTATED COPY of the tree, whose `floor3d/furniture.js` is the one stood. The kit is the repository's, its files read
 * as the asset route serves them, painted in the house theme. The caller has resolved the bare `three` to the tree's
 * vendored Three (`registerHooks()`), as the page's import map does, before it stands any.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');

/**
 * The furniture stood over `world`, once every kit file it asked for has answered: `{ furniture, complete }`, `complete`
 * false when a file never answered. The caller disposes of it.
 */
export async function standFurniture(wire, world) {
    const { Group } = await import(pathToFileURL(join(wire, '..', 'vendor', 'three', 'three.module.js')).href);
    const { createFurniture } = await import(pathToFileURL(join(wire, '..', 'floor3d', 'furniture.js')).href);
    const KITMAP = await import(pathToFileURL(join(KIT, 'map.js')).href);
    const HOUSE = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'studio', 'theme.js')).href);
    let answered = 0;
    const furniture = createFurniture(new Group(), {
        map: KITMAP,
        theme: 'studio',
        palette: HOUSE.PALETTE,
        piece3d: HOUSE.piece3d,
        dressing3d: HOUSE.dressing3d,
        ready: () => { answered++; },
        fetch: async (url) => {
            const b = readFileSync(join(KIT, url.split('/').pop()));

            return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
        },
    });

    furniture.rebuild(world);

    for (let k = 0; k < 500 && answered < furniture.requested().length; k++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    return { furniture, complete: answered >= furniture.requested().length };
}
