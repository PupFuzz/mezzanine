/**
 * WHICH ROOMS OF A FLOOR SAY THEIR MAP FAILED — `floor/floor-compose.js`'s `composeFloor()` over rooms with no map held.
 * `node`, no dependencies. Driven by `Tests\Feature\Floor\TheHealthLineSaysNormalOnlyWhenItIsTest`.
 *
 * argv: the floor's module directory (the shipped `public/js/floor`, or a mutated copy's). stdin: JSON `{<install_id>:
 * <what the building holds for the room, `Building#room()`'s answer>}`. stdout: JSON `{<install_id>: <`map_failed`>}`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const held = JSON.parse(readFileSync(0, 'utf8'));
const { composeFloor } = await import(pathToFileURL(join(process.argv[2], 'floor-compose.js')).href);
const { Building } = await import(pathToFileURL(join(process.argv[2], '..', 'wire', 'building.js')).href);

const building = { room: (id) => held[id], mapless: Building.prototype.mapless };
const floor = { floor: 'attic', name: 'Attic', hallway: null, rooms: Object.keys(held).map((install_id) => ({ install_id, placement: null })) };

process.stdout.write(JSON.stringify(Object.fromEntries(
    composeFloor(floor, building, new Map()).rooms.map((room) => [room.install_id, room.map_failed]),
)));
