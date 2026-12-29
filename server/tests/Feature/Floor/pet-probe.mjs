/**
 * THE PET's PURE HALF (`docs/design/FLOOR.md § 6.8`), read off the shipped modules: which rooms' pets sit up and whom each
 * faces (`wire/animation-set.js`'s `roomPets()`), the drawing each bed gets (`floor/pet.js`'s `withPets()`), and what the
 * 3-D floor is handed for it (`floor3d/furniture-placements.js`). Given a `scene`, where the floor's world stands its beds.
 *
 * node pet-probe.mjs <wire-dir>  ({ seats, unconfirmed, beds, anchors, scene } on stdin)
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const load = (path) => import(pathToFileURL(join(process.argv[2], '..', path)).href);
const { roomPets } = await load('wire/animation-set.js');
const { withPets } = await load('floor/pet.js');
const { sceneryInput } = await load('floor/map-tiles.js');
const { placementsOf, inputsOf } = await load('floor3d/furniture-placements.js');
const { floorWorld, worldOf } = await load('floor/floor-world.js');

/** Each bed as the floor's world stands it: its pose, its turn, and how far its foot is from its tile's middle line and from half its width inside the tile's front. */
function standing(world) {
    const cells = scene.scenery.filter((s) => s.kind === 'pet-bed');

    return world.pieces.filter((p) => p.kind === 'pet-bed').map((p, i) => {
        const { x, y, w, h } = cells[i];
        const want = worldOf(world.slab, { x: x + w / 2, y: y + h - w / 2 });

        return { pose: p.pose, turn: p.turn, off: Math.hypot(p.at.x - want.x, p.at.z - want.z), wall: p.anchor ?? null };
    });
}

const { seats, unconfirmed, beds, anchors, scene } = JSON.parse(readFileSync(0, 'utf8'));

const pets = roomPets(seats, (seat) => !unconfirmed.includes(seat.seat_id), false);
const pieces = beds.map((bed) => ({ ...bed, doc: { asset: `theme:studio/scenery:${bed.kind}`, input: sceneryInput({ ...bed, index: 0 }, 'seed') } }));
const drawn = withPets(pieces, pets, new Map(Object.entries(anchors)));
const placed = placementsOf({ pieces: drawn.map((p) => ({ at: { x: 0, y: 0, z: 0 }, ...p })), desks: [] }, [], null);

console.log(JSON.stringify({
    pets,
    drawn: drawn.map((p) => ({ kind: p.kind, room: p.room, turn: p.turn ?? null, pose: p.doc.input.pose ?? null, facing: p.doc.input.facing ?? null })),
    world: scene === undefined ? null : standing(floorWorld(scene)),
    poses_3d: [...placed.values()].flat().map((p) => inputsOf(p).pose ?? null),
}));
