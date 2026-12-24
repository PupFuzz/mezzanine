/**
 * A CHARACTER OUTLIVES ITS FURNITURE IN 3-D (FLOOR.md § 9 F14) — read by `AnAssetThatFailsToLoadLeavesEveryFactOnTheDeskTest`.
 * argv[2] is the client's `wire/` directory (shipped or a mutated copy), stdin is `{ "scenes": [{ run, scene }, …] }` — the
 * scenes the harness's floor screen drew with some art failed — and stdout is `{ "legs": { "<leg>": [defect, …] }, … }`.
 *
 * Each scene is painted by the shipped `floor3d/body-paint.js`, its furniture placed by `floor3d/furniture-placements.js`
 * from the chairs those bodies were fitted to. The legs, over the placeholder desks:
 * - `seated`   — a desk whose character the scene draws has its body built and seated, in its seated form.
 * - `block`    — that body has a plain block under it: from the floor up to its seat's top, under its foot's centre, clear of
 *                its desk's slab.
 * - `bodiless` — a desk whose character's own art failed has no body and no block, its slab alone.
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { furnitureKit, wireThree } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = wireThree(wire);
const { Group } = await import(js('vendor/three/three.module.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { floorBodies } = await import(js('floor3d/body-paint.js'));
const { placementsOf } = await import(js('floor3d/furniture-placements.js'));
const { characterAsset } = await import(js('floor/desk-layout.js'));
const C = await import(pathToFileURL(join(import.meta.dirname, '..', '..', '..', '..', 'resources', 'characters', 'index.js')).href);
const { KITMAP, HOUSE } = await furnitureKit();

// A creature's face and paint are rasterised onto canvases; nothing here reads one.
globalThis.Image = class { async decode() {} };
const context = { clearRect() {}, drawImage() {}, fillRect() {} };
const element = () => ({ width: 1, height: 1, dataset: {}, style: {}, getContext: () => context, setAttribute() {}, replaceChildren() {}, append() {}, remove() {} });
const document = { createElement: element };

// A body whose build throws rejects inside `floorBodies()`: a defect of its scene, not the end of the probe.
const thrown = [];

process.on('unhandledRejection', (e) => thrown.push(e.message));

const legs = { seated: [], block: [], bodiless: [] };
const printed = {};
const EPS = 1e-6;

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const failed = [];
    const bodies = floorBodies({ document, creatures: new Group(), marks: new Group(), wake: () => {}, art: () => ({ characters: C }), failed: (ids) => failed.push(...ids), now: () => 0, seated: () => {} });
    const sitters = world.desks.filter((d) => d.placeholder && d.sitter !== null);

    bodies.paint(world, 0);

    for (let k = 0; k < 1000 && bodies.chairs().size < world.desks.filter((d) => d.sitter !== null).length && failed.length + thrown.length === 0; k++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    const chairs = bodies.chairs();
    const plain = placementsOf(world, KITMAP.DRESSED, HOUSE.dressing3d, chairs).get('placeholder') ?? [];

    if (failed.length > 0) legs.seated.push(`[${run}] ${failed.join(', ')} could not be built`);
    legs.seated.push(...thrown.splice(0).map((m) => `[${run}] a body's build threw: ${m}`));

    for (const d of world.desks.filter((x) => x.placeholder)) {
        const blocks = plain.filter((p) => p.desk === d.key && p.h !== d.slab.top);
        const own = scene.failed.includes(characterAsset(d));

        if (own) {
            if (d.sitter !== null || chairs.has(d.key)) legs.bodiless.push(`[${run}] ${d.key}'s character's art failed and its body is drawn`);
            if (blocks.length > 0) legs.bodiless.push(`[${run}] ${d.key} draws a seat with nobody to sit on it`);
        } else if (d.sitter !== null && !chairs.has(d.key)) {
            legs.seated.push(`[${run}] ${d.key}'s body is not seated`);
        } else if (d.sitter !== null) {
            const [b] = blocks;

            if (blocks.length !== 1) legs.block.push(`[${run}] ${d.key}'s body sits on ${blocks.length} blocks`);
            else if (b.at.y !== 0 || b.h < d.sitter.at.y - EPS) legs.block.push(`[${run}] ${d.key}'s block stands from ${b.at.y} to ${b.h}, under a seat at ${d.sitter.at.y}`);
            else if (Math.abs(b.at.x - d.sitter.at.x) > EPS || b.at.z + b.d / 2 > d.slab.back + EPS) legs.block.push(`[${run}] ${d.key}'s block is not under its sitter behind its slab`);
        }
    }

    printed[run] = { placeholders: world.desks.filter((d) => d.placeholder).length, seated: sitters.length };

    if (printed[run].placeholders === 0) legs.seated.push(`CONTROL: [${run}] no desk is a placeholder`);
}

if (!Object.values(printed).some((p) => p.seated > 0)) legs.seated.push('CONTROL: no scene draws a character at a desk whose furniture failed');

process.stdout.write(JSON.stringify({ legs, printed }));
