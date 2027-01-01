/**
 * THE POSE AND THE LAPTOP EACH INTERN HOLDS ON THE 3-D FLOOR, FRAME BY FRAME: the probe
 * `AnIdleInternSitsStillOnTheThreeDFloorTest` and `AnInternThatReturnsTurnsBackToItsStoolTest` read
 * `floor/floor-world.js`'s `floorWorld()` handed to `floor3d/body-paint.js`'s `floorBodies()` through, every body placed at the paint and at each loop frame after it for
 * two of the intern's typing loops.
 *
 * argv[2]: the client's `wire/` directory (the shipped one or a mutated copy of the tree). stdin: `{ scene }`, a scene the
 * floor screen drew. stdout: a list, one per intern the scene seats and then one per intern walking on it —
 * `{ key, activity, poses, laptop }`, `activity` its stool's (`null` for a walker), `poses` the pose and `laptop` the
 * opacity set on its body at each instant.
 *
 * ⚠ WHAT IT DOES NOT SEE: pixels, or the 3-D creature itself — `floor3d/creature-paint.js` is replaced by a stub that
 * records what it is set to, since the build stops at a canvas this probe does not have, and `floor3d/seat-fit.js`
 * by one that seats a sitter in its own pose, since the fit measures the built creature's vertices.
 */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(process.argv[2], '..');
const mod = (path) => import(pathToFileURL(join(root, path)).href);
const THREE = pathToFileURL(join(root, 'vendor', 'three', 'three.module.js')).href;
const STUBS = {
    './creature-paint.js': `export async function createCreature(document, characters, key) {
        const poses = [];
        const laptop = [];
        const mesh = { visible: true, position: { set() {} }, rotation: { y: 0 }, layers: { enable() {} }, traverse(f) { f(this); } };

        globalThis.posesOf.set(key, { poses, laptop });

        return { mesh, pose: (name) => poses.push(name), blink() {}, fade: (opacity) => laptop.push(opacity), light() {}, lit: () => [1, 1], hold() {}, holding: () => null, dispose() {}, textures: () => [] };
    }`,
    './seat-fit.js': `export function seatFit() {
        return { chair: null, sleep: { lean: 'forward', pitch: 0, rest: null }, pose: (name) => name };
    }`,
};

registerHooks({
    resolve: (specifier, context, next) => (specifier === 'three'
        ? { url: THREE, shortCircuit: true }
        : STUBS[specifier] !== undefined && context.parentURL?.endsWith('/floor3d/body-paint.js')
            ? { url: `data:text/javascript,${encodeURIComponent(STUBS[specifier])}`, shortCircuit: true }
            : next(specifier, context)),
});

globalThis.posesOf = new Map();
globalThis.document = { createElement: () => ({ dataset: {}, style: {}, setAttribute() {}, replaceChildren() {}, remove() {} }) };

const { scene } = JSON.parse(readFileSync(0, 'utf8'));
const characters = await import(pathToFileURL(join(HERE, '..', '..', '..', '..', 'resources', 'characters', 'index.js')).href);
const { LOOP_FPS } = await mod('wire/animation-set.js');
const { floorWorld } = await mod('floor/floor-world.js');
const { floorBodies } = await mod('floor3d/body-paint.js');
const { Group } = await import(THREE);

const bodies = floorBodies({
    document: globalThis.document,
    creatures: { add() {}, remove() {} },
    marks: new Group(),
    wake: () => {},
    art: () => ({ characters }),
    failed: () => {},
    now: () => 0,
    seated: () => {},
});

bodies.paint(floorWorld(scene), 0);
await new Promise((resolve) => setImmediate(resolve));

// A body is placed once as it is built; only the instants below are read.
globalThis.posesOf.forEach(({ poses, laptop }) => [poses, laptop].forEach((read) => read.splice(0)));

for (let frame = 0; frame < 2 * characters.CLIPS['intern-type'].length; frame++) {
    bodies.place((frame * 1000) / LOOP_FPS);
}

const seated = scene.desks.flatMap((d) => d.elements.filter((e) => e.kind === 'stool'));
const walking = scene.effects.filter((fx) => typeof fx.intern_key === 'string' && fx.legs !== undefined);

process.stdout.write(JSON.stringify([...seated, ...walking.map((fx) => ({ key: fx.intern_seat_key, activity: null }))]
    .map(({ key, activity }) => ({ key, activity, poses: [], laptop: [], ...globalThis.posesOf.get(key) }))));
