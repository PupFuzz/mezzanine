/**
 * THE 3-D FLOOR's ROOM IS FURNISHED FROM ITS FIRST FRAME — `floor3d/furniture.js` stands every kit piece the world places
 * on its first rebuild, before any kit file has answered: a stand-in box until its file does, then the model. argv[2] is
 * the client's `wire/` directory (shipped or a mutated copy), stdin is `{ "scenes": [{ run, scene }, …] }` — the scenes
 * the harness's floor screen drew — and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `waiting` — over every drawn scene, with a fetch that never answers, the first rebuild covers each kit placement
 *   with a footprint (the characters are drawn at once, from code; a placement with nothing drawn is bare floor under
 *   them), in at most two draw calls for the waiting pieces.
 * - `answered` — once every file has answered, no stand-in is left: every mesh draws a model's geometry, not the box.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { standFurniture } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = (path) => pathToFileURL(join(wire, '..', path)).href;
const THREE = js('vendor/three/three.module.js');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const KIT = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

const { BoxGeometry, Group } = await import(THREE);
const { marked } = await import(js('floor3d/ink.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { createFurniture } = await import(js('floor3d/furniture.js'));
const { placementsOf } = await import(js('floor3d/furniture-placements.js'));
const KITMAP = await import(pathToFileURL(join(KIT, 'map.js')).href);
const HOUSE = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'studio', 'theme.js')).href);

const legs = { waiting: [], answered: [] };
const printed = {};
/** a box's vertex count as the furniture draws it, its edges marked: what a stand-in's geometry holds */
const BOX_VERTICES = marked(new BoxGeometry(1, 1, 1)).getAttribute('position').count;
/** the stand-ins' and a placeholder desk's trim (`furniture.js`'s `PLACEHOLDER`) */
const PLACEHOLDER = 'c9bfb0';
/** How many of `group`'s meshes draw a box in the placeholder's trim. */
const boxesIn = (group) => group.children.filter((m) => m.material.color?.getHexString() === PLACEHOLDER
    && m.geometry.getAttribute('position').count === BOX_VERTICES).length;

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const kit = [...placementsOf(world, KITMAP.DRESSED, HOUSE.dressing3d)].filter(([kind]) => KITMAP.FILES[kind] !== undefined);
    const wanted = kit.reduce((n, [, placements]) => n + placements.length, 0);

    if (wanted === 0) legs.waiting.push(`CONTROL: [${run}] the world places no kit piece`);

    const group = new Group();
    const pending = createFurniture(group, {
        map: KITMAP,
        theme: 'studio',
        palette: HOUSE.PALETTE,
        rules: HOUSE.RULES,
        pixelRatio: 1,
        piece3d: HOUSE.piece3d,
        dressing3d: HOUSE.dressing3d,
        reduce: false,
        ready: () => {},
        fetch: () => new Promise(() => {}),
    });

    pending.rebuild(world);

    const kinds = new Set(kit.map(([kind]) => kind));
    const covered = pending.footprints().filter((f) => kinds.has(f.kind)).length;
    // a placeholder desk (§ 9 F14) is the one box that is no stand-in
    const slabs = world.desks.some((d) => d.placeholder) ? 1 : 0;
    const boxes = boxesIn(group) - slabs;

    printed[run] = { kitPlacements: wanted, coveredWaiting: covered, waitingMeshes: group.children.length };

    if (covered !== wanted) legs.waiting.push(`[${run}] ${covered} of ${wanted} kit placements are drawn before their files answer — the rest is bare floor under the characters`);
    if (boxes > 2) legs.waiting.push(`[${run}] the waiting pieces cost ${boxes} draw calls — over the two the stand-ins are budgeted`);

    pending.dispose();

    const { furniture, group: loaded, complete } = await standFurniture(wire, world);

    if (!complete) legs.answered.push(`CONTROL: [${run}] a kit file never answered`);

    const left = furniture.footprints().filter((f) => kinds.has(f.kind)).length;
    const stillBoxes = boxesIn(loaded) - slabs;

    if (left !== wanted) legs.answered.push(`[${run}] ${left} of ${wanted} kit placements stand once their files answered`);
    if (stillBoxes > 0) legs.answered.push(`[${run}] ${stillBoxes} stand-in meshes are left once every file answered`);

    furniture.dispose();
}

if (scenes.length === 0) legs.waiting.push('CONTROL: no scene was read');

process.stdout.write(JSON.stringify({ legs, printed }));
