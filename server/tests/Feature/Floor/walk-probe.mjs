/**
 * card#12194 — THE ROUTED WALK, HEADLESS: what `floor/route.js` answers, read back for AT-D3-23
 * (`ASeatLeavesByTheElevatorAndReturnsByItTest`). `node`, no dependencies.
 *
 * Modes (stdin JSON `{ mode, … }`):
 *
 *   `shipped`  — the shipped default (`resources/floor/default.tmj`, or the map at `map`; its tileset, the theme
 *                registry's kinds) as the scene reads it: the lattice's cell and extent, the threshold, the walker's
 *                drawn body (`walkerSize()`), each desk's route and the clearance tier it was found at (card#12442),
 *                the furniture its seat keeps off (`solid`) and whether its route did (`furniture`, card#12513),
 *                the walkable model's obstacles — `map-tiles.js`'s `obstaclesOf()`, every `wall` and standing tile's
 *                rect but a door set into a side wall's (card#13033), resolved through `scene.js`'s `mapTiles()` and
 *                `tileset.js`'s reader — the obstacles H1 and H15 hold a path to — and EVERY `desks` object routed to the threshold (H17), with the cost of the lattice and
 *                every route together, measured `repeat` times (H9). `walls` paints extra `wall` tiles into a COPY of
 *                the map first (`[[col, row], …]`, H17's plant), and `lift` empties those `furniture` cells in it.
 *   `walks`    — card#12846: every walk a map routes, both ways, each on its walker's own body's lattice — every seat's
 *                to the elevator's threshold, the tall snack table's spot 0 and the restroom door's threshold, and every
 *                intern stool's to the threshold, the low table's spot 0 and the door's — with its tier, a seat's
 *                `furniture` and its drawn polyline, and the door's `facing`; the map at `map`, mirrored in x where `mirror`
 *                is set (card#13033), `walls` as `shipped`'s.
 *   `seat-facing` — plan § 15.7 slice 1: a FIXTURE desk whose one intern seat faces `facing` (`{x, y}`, one of the
 *                lattice's straight steps), its couch footprint `COUCH_FOOTPRINT` laid along that facing round the stool's
 *                foot, on an open floor; the intern's walk out to a far corner and back, each with its cells and drawn
 *                polyline, the seat's front cell as the lattice reads it, the foot, the facing and the couch.
 *   `points`   — `pointAt(effect, t)` for each `{ effect, times }` (H8, H15, H20).
 *   `stack`    — `floorStackOrder(desks, walkers)` for each `{ desks, walkers }` (H11, H16, H18).
 *   `draw`     — `resources/characters/seed.js`'s `draw(key, field)` for each `[key, field]` — the seeded draw H4 re-derives
 *                a departure's wait from, read from the character tree itself.
 *   `snack-chain` — card#12785: each key's chain of snack breaks as `trips.js`'s `snackBreaks()` derives it, over whole
 *                days and over the window a page at each given instant reads (AT-D3-32).
 *   `restroom` / `restroom-chain` — card#12786: the restroom's constants and the waiting spots from a given threshold
 *                (card#12841: none in a given `lane`, as the scene calls it); each key's restroom chain and snack chain
 *                over whole days (AT-D3-33, AT-D3-35). card#13033: each door placed, with its geometry (`facing`, `face`,
 *                `draw`) and its threshold by the test's restatement of § 12's rule, and the obstacle list's length — the
 *                map at `map` (a repo path), mirrored in x where `mirror` is set, the door's tile carrying
 *                `door_properties` where given, its doors on a layer of their own dragged by `door_offset` ([dx, dy] px)
 *                where given; each door's `doorway` and the rows of the wall bodies in its column (`walls`), and the flag's
 *                `plate` and `sign` the theme's `plan` document is handed (`map-tiles.js`'s `sceneryInput()`, `plan`).
 *   `spots`    — card#12793: the elevator lane and the elevator queue's spots on the shipped default with the slots
 *                `open` names left open, with the lane and without it, and the lattice they were searched on (AT-D3-34).
 *   `lattice`  — H6's tileset and registry legs at the scene: `buildScene()` over one drawn frame and its rows twice —
 *                a tileset `pending` then held, the theme registry absent then held — each pair's lattice keys, and
 *                whether `EffectsInFlight` cancels the first scene's walk at a render carrying the second's key.
 *   `turn-touched` — card#12466 (AT-D3-36): a seat's walk and the turn-round a later scene drew from it, handed to
 *                `EffectsInFlight` over a render touching the seat by its row and side alone and by each other clause of
 *                the walk note's item 6 as well — whether the turn is held, per clause.
 *   `turn-blind` — card#12466 (AT-D3-36): each case's walk handed to `walks.js`'s `turnRound()` at each of its instants, both
 *                ways, as drawn and with every label stripped (each leg's `why` and `plate`, the queue part, `leg_kind`, the
 *                animation id, the cause), over stand-in straight routes — every pair of answers that differ, and how many
 *                cases turned a figure on the floor, in the cab and inside a restroom door.
 *
 * argv: `<module-dir>` — the client tree's `wire/` (a mutated copy's, for a plant). stdout: the mode's answer.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = process.argv[2];
const mod = async (p) => import(pathToFileURL(join(dir, '..', p)).href);
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const input = JSON.parse(readFileSync(0, 'utf8'));

const routeModule = await mod('floor/route.js');
const { floorStackOrder, lattice, pointAt, route, cellCentre, polylineLength } = routeModule;

/** The answer, written whole: `process.exit()` straight after a write to a pipe can cut a long answer short. */
const answer = (value) => {
    process.stdout.write(JSON.stringify(value));
};

if (input.mode === 'points') {
    answer(input.cases.map(({ effect, times }) => times.map((t) => pointAt(effect, t))));
}

if (input.mode === 'draw') {
    const { draw } = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);

    answer(input.cases.map(([key, field]) => draw(key, field)));
}

if (input.mode === 'stack') {
    answer(input.cases.map(({ desks, walkers }) => floorStackOrder(desks, walkers).map((o) => ({ kind: o.kind, key: o.key }))));
}

const { PLANE_KINDS, backWall, internsOf, mapTiles, slotOrigin, threshold, buildScene, walkerSize } = await mod('floor/scene.js');
const { backWallBand, mapDesks, mapGrid } = await mod('floor/floor-layout.js');
const { readTileset, tilesetUrl } = await mod('floor/tileset.js');
const { SEAT_FACING, characterCentre, deskAnchor, seatSolid } = await mod('floor/desk-layout.js');
const registry = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'themes', 'index.js')).href);
const { FURNITURE_BOX } = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'furniture-box.js')).href);
const characters = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);
const CHARACTER = { w: characters.SCENE_W, h: characters.SCENE_H };
const TSX = readFileSync(join(REPO, 'resources', 'floor', 'tiles', 'floor-plane.tsx'), 'utf8');
const { obstaclesOf } = await mod('floor/map-tiles.js');
const { deskSlabs, floorCell, restroomDoorGeometry, wallBodies } = await mod('floor/floor-walls.js');
const STANDING = registry.KINDS.filter((k) => !PLANE_KINDS.includes(k));

/**
 * card#13033 — a map document mirrored in x, every tile and every `desks` object, each at its own drawn width: the lounge
 * floor turned so its restroom door is set into the LEFT wall, which no committed map has (`mirror: true`). A tile whose
 * mirrored cell would leave the cell grid is refused rather than moved.
 */
const mirrored = (map) => {
    const tileset = readTileset(TSX, tilesetUrl(map.tilesets[0].source));
    const T = map.tilewidth;
    const width = map.width * T;
    const out = JSON.parse(JSON.stringify(map));

    for (const l of out.layers) {
        if (l.type === 'tilelayer') {
            const data = new Array(l.data.length).fill(0);

            l.data.forEach((gid, i) => {
                if (gid === 0) {
                    return;
                }

                const w = tileset.tile(gid - map.tilesets[0].firstgid)?.sw ?? T;
                const x = width - (i % map.width) * T - w;

                if (x % T !== 0) {
                    throw new Error(`gid ${gid} mirrors off the cell grid`);
                }

                data[Math.floor(i / map.width) * map.width + x / T] = gid;
            });
            l.data = data;
        } else {
            for (const o of l.objects ?? []) {
                o.x = width - o.x - o.width;
            }
        }
    }

    return out;
};

/** A map document at a repo-relative or absolute path, the shipped default where none is named, mirrored on request. */
const loadMap = (path, mirror = false) => {
    const map = JSON.parse(readFileSync(path === undefined || path === null ? join(REPO, 'resources', 'floor', 'default.tmj') : path.startsWith('/') ? path : join(REPO, path), 'utf8'));

    return mirror ? mirrored(map) : map;
};

/**
 * card#13033 — a map read as the scene reads it: its cells, its walls as BODIES (`floor-walls.js`'s `wallBodies()` over the
 * map as one room at the origin), each restroom door's geometry from them (`restroomDoorGeometry()`) and the walkable
 * model's obstacles (`map-tiles.js`'s `obstaclesOf()` — the rule itself, never a copy of it).
 */
const read = (map) => {
    const grid = mapGrid(map);
    const tileset = readTileset(TSX, tilesetUrl(map.tilesets[0].source));
    const cells = mapTiles(map, { x: 0, y: 0 }, (url) => (url === tilesetUrl(map.tilesets[0].source) ? tileset : null), null);
    const extent = { x: 0, y: 0, width: grid.width * grid.tilewidth, height: grid.height * grid.tileheight };
    const g = { map, origin: { x: 0, y: 0 }, footprint: extent, room: true, seed: null };
    const T = floorCell([g]);
    const walls = wallBodies([g], () => cells, T, deskSlabs([g], T));
    const geometryOf = (c) => restroomDoorGeometry(c, g, walls, T);

    return { grid, extent, cells, walls, geometryOf, obstacles: obstaclesOf(cells, STANDING, geometryOf) };
};

/**
 * card#13033 — a COPY of `map` whose restroom doors stand on a tile layer of their own dragged by `[dx, dy]` px (Tiled's
 * `offsetx` / `offsety`), every other tile where it was: an author's door layer moved off the cell grid.
 */
const doorDragged = (map, [dx, dy]) => {
    const copy = structuredClone(map);
    const doors = read(map).cells.filter((c) => c.kind === 'restroom-door');
    const layer = { type: 'tilelayer', name: 'door-dragged', width: copy.width, height: copy.height, opacity: 1, visible: true, offsetx: dx, offsety: dy, data: new Array(copy.width * copy.height).fill(0) };

    for (const c of doors) {
        const from = copy.layers.find((l) => l.name === c.layer);

        layer.data[c.index] = from.data[c.index];
        from.data[c.index] = 0;
    }

    copy.layers.push(layer);

    return copy;
};

/**
 * § 12's *Restroom threshold*, the TEST's restatement over the seat's lattice `g` (`open(c)`: the cell is open at `clear`
 * for nobody's walk). A `back` door: under its centre, *Walker clearance*'s depth plus 1 px below its foot, snapped; else
 * the nearest cell on that row open at `clear`, its centre within the door's width, ties to the left. A side door
 * (card#13033): *Walker clearance*'s depth plus 1 px into the room from the wall face on the doorway's centre line, snapped;
 * else the next cell on that row into the room, no deeper than one drawn body's height from the face, the search stopping
 * at the first blocked cell whose centre lies farther than half the body plus the side margin from the face.
 */
const thresholdOn = (g, d, geometry, open) => {
    const { CLEARANCE, cellAt } = routeModule;
    const body = walkerSize(CHARACTER);

    if (geometry.facing !== 'back') {
        const inward = geometry.facing === 'right' ? -1 : 1;
        const start = cellAt(g, { x: geometry.face + inward * (CLEARANCE.depth + 1), y: geometry.doorway.y + geometry.doorway.h / 2 });

        for (let col = start?.[0]; start !== null && col >= 0 && col < g.cols; col += inward) {
            const centre = cellCentre(g, [col, start[1]]);
            const from = Math.abs(centre.x - geometry.face);

            if (from > body.h) {
                break;
            }

            if (open([col, start[1]])) {
                return centre;
            }

            if (from > body.w / 2 + CLEARANCE.margin) {
                break;
            }
        }

        return null;
    }

    const under = cellAt(g, { x: d.x + d.w / 2, y: d.y + d.h + CLEARANCE.depth + 1 });

    if (under === null) {
        return null;
    }

    const mid = d.x + d.w / 2;
    const row = [];

    for (let col = 0; col < g.cols; col++) {
        const centre = cellCentre(g, [col, under[1]]);

        if (centre.x >= d.x && centre.x < d.x + d.w) {
            row.push({ c: [col, under[1]], centre });
        }
    }

    row.sort((a, b) => Math.abs(a.centre.x - mid) - Math.abs(b.centre.x - mid) || a.centre.x - b.centre.x);

    return open(under) ? cellCentre(g, under) : row.find((r) => open(r.c))?.centre ?? null;
};

/**
 * A floor as the scene reads it — the map at `path` (the shipped default when absent), its tileset and the registry's
 * kinds, `walls` painted into a COPY of it first and the `furniture` cells at `lift` emptied in it — for the `shipped` and
 * `walks` modes: the grid, the threshold, every `desks` object placed as the scene places it, every `wall` and standing
 * tile's rect, and the lattice for one body.
 */
const floorOf = (path, extraWalls = [], mirror = false, lift = []) => {
    const map = loadMap(path, mirror);
    const grid = mapGrid(map);

    if (extraWalls.length > 0) {
        const walls = map.layers.find((l) => l.name === 'walls');

        for (const [col, row] of extraWalls) {
            walls.data[row * grid.width + col] = 3;
        }
    }

    for (const [col, row] of lift) {
        map.layers.find((l) => l.name === 'furniture').data[row * grid.width + col] = 0;
    }

    const seen = read(map);
    const extent = seen.extent;
    const door = threshold(backWall(backWallBand(extent), null));
    const box = FURNITURE_BOX;
    const desks = mapDesks(map).map((o) => {
        const slot = { x: o.x, y: o.y, w: o.width, h: o.height };
        const at = slotOrigin(slot, box);

        return {
            id: o.id,
            key: `desk-${o.id}`,
            reserved_for: o.reserved_for ?? null,
            slot,
            box: { x: at.x, y: at.y, w: box.width, h: box.height },
            anchor: { x: at.x + characterCentre(box, CHARACTER), y: at.y + deskAnchor(box, CHARACTER).y },
            // card#12513: the furniture the desk's own seat keeps off (`seatSolid()`), which the couch guard reads
            solid: seatSolid(box, CHARACTER).map((r) => ({ x: at.x + r.x, y: at.y + r.y, w: r.w, h: r.h })),
            // the way its interns' seats face, as the scene's placed desk declares it
            seat_facing: SEAT_FACING,
        };
    });
    const tiles = () => seen.cells;
    const obstacles = () => seen.obstacles;
    const latticeFor = (body) => lattice({
        extent,
        cell: Math.min(grid.tilewidth, grid.tileheight),
        obstacles: obstacles(),
        desks: desks.map((d) => ({ key: d.key, rects: [d.slot, d.box], seat: { anchor: d.anchor, solid: d.solid }, interns: internsOf(d, CHARACTER) })),
        body,
    });

    return { map, extent, door, box, desks, tiles, obstacles, latticeFor, geometryOf: seen.geometryOf };
};

if (input.mode === 'shipped') {
    const { extent, door, desks, obstacles, latticeFor } = floorOf(input.map, input.walls ?? [], false, input.lift ?? []);
    const once = () => {
        const g = latticeFor(walkerSize(CHARACTER));

        return { g, routes: desks.map((d) => route(g, d.anchor, door, { key: d.key, anchor: d.anchor })) };
    };
    const costs = [];
    let last = null;

    for (let i = 0; i < (input.repeat ?? 1); i++) {
        const t0 = performance.now();

        last = once();
        costs.push(performance.now() - t0);
    }

    const { g, routes } = last;

    answer({
        cell: g.cell,
        extent,
        threshold: door,
        obstacles: obstacles(),
        body: walkerSize(CHARACTER),
        desks: desks.map((d, i) => {
            const cells = routes[i]?.cells ?? null;
            const points = routes[i]?.points ?? null;

            return { ...d, cells, clearance: routes[i]?.tier ?? null, furniture: routes[i]?.furniture ?? null, points, length: points === null ? null : polylineLength(points) };
        }),
        cost_ms: costs,
    });
}

// card#12846: EVERY WALK a floor's map routes, both ways, on the walker's own body's lattice — each seat's to and from the
// elevator's threshold (A2, A1), the tall snack table's spot 0 (A25) and the restroom door's threshold (A26), and each of
// its interns' stools to and from the same threshold (A10), the low table's spot 0 (A25) and the door's threshold (A26).
// Spot 0 and the threshold are § 12's *Snack spot* and *Restroom threshold* as `trips.js`'s `snackCorner()` and
// `restroomDoor()` derive them — the front-left corner or its mirror, the first cell open at any tier; under the door's
// centre or the nearest cell on its row open at `clear`, ties to the left — through the same `route.js` primitives.
// Every walk carries its tier and, for a seat, whether it kept off its own couch (`furniture`, card#12513), and its drawn
// polyline. `walls` as the `shipped` mode's.
if (input.mode === 'walks') {
    const scene = await mod('floor/scene.js');
    const { CLEARANCE_TIERS, blockedFor, cellAt } = await mod('floor/route.js');
    const { stoolSlots } = await mod('floor/desk-layout.js');
    const f = floorOf(input.map, input.walls ?? [], input.mirror === true);
    const bodies = { seat: walkerSize(CHARACTER), intern: scene.INTERN_SIZE };
    const grids = { seat: f.latticeFor(bodies.seat), intern: f.latticeFor(bodies.intern) };
    const pieces = f.tiles();
    const openAt = (g, p) => {
        const c = cellAt(g, p);

        if (c === null) {
            return null;
        }

        const at = cellCentre(g, c);

        return CLEARANCE_TIERS.some((tier) => blockedFor(g, { key: null, anchor: at }, tier)[c[1] * g.cols + c[0]] === 0) ? at : null;
    };
    const spot0 = (kind) => {
        const t = pieces.find((c) => c.kind === kind) ?? null;

        if (t === null) {
            return null;
        }

        const visitor = scene.SNACK_TABLES[kind].visitor;
        const o = scene.snackSpotOffset(bodies[visitor]);

        return openAt(grids[visitor], { x: t.x + o.dx, y: t.y + t.h + o.dy }) ?? openAt(grids[visitor], { x: t.x + t.w + o.mirror, y: t.y + t.h + o.dy });
    };
    const doorThreshold = () => {
        const d = pieces.find((c) => c.kind === scene.RESTROOM_DOOR.kind) ?? null;
        const g = grids.seat;

        return d === null ? null : thresholdOn(g, d, f.geometryOf(d), (c) => blockedFor(g, { key: null, anchor: cellCentre(g, c) }, CLEARANCE_TIERS[0])[c[1] * g.cols + c[0]] === 0);
    };
    const spots = { 'snack-table': spot0('snack-table'), 'snack-table-low': spot0('snack-table-low'), 'restroom-door': doorThreshold() };
    const walks = [];
    const walk = (who, desk, stool, kind, from, to, anchor) => {
        const g = grids[who];
        const r = from === null || to === null ? null : route(g, from, to, { key: desk.key, anchor });
        const points = r?.points ?? null;

        walks.push({ who, desk: desk.key, stool, kind, from, to, foot: who === 'intern' ? anchor : null, facing: who === 'intern' ? desk.seat_facing : null, tier: r?.tier ?? null, furniture: r?.furniture ?? null, points });
    };

    for (const d of f.desks) {
        walk('seat', d, null, 'A2', d.anchor, f.door, d.anchor);
        walk('seat', d, null, 'A1', f.door, d.anchor, d.anchor);
        walk('seat', d, null, 'A25 there', d.anchor, spots['snack-table'], d.anchor);
        walk('seat', d, null, 'A25 home', spots['snack-table'], d.anchor, d.anchor);
        walk('seat', d, null, 'A26 there', d.anchor, spots['restroom-door'], d.anchor);
        walk('seat', d, null, 'A26 home', spots['restroom-door'], d.anchor, d.anchor);

        for (const s of stoolSlots(f.box, CHARACTER)) {
            // the intern's stool foot (`walk-parts.js`'s `slotFoot()`): its slot's bottom-centre in the desk's box
            const foot = { x: d.box.x + s.x + s.w / 2, y: d.box.y + s.y + s.h };

            walk('intern', d, s.index, 'A10 out', foot, f.door, foot);
            walk('intern', d, s.index, 'A10 in', f.door, foot, foot);
            walk('intern', d, s.index, 'A25 there', foot, spots['snack-table-low'], foot);
            walk('intern', d, s.index, 'A25 home', spots['snack-table-low'], foot, foot);
            walk('intern', d, s.index, 'A26 there', foot, spots['restroom-door'], foot);
            walk('intern', d, s.index, 'A26 home', spots['restroom-door'], foot, foot);
        }
    }

    // card#13033: each desk's couch footprints, one a row (`couchFootprints()`, as the lattice reads them), for the couch-step guard
    const desks = f.desks.map((d) => ({ ...d, couches: [...new Map(internsOf(d, CHARACTER).seats.map((s) => [JSON.stringify(s.couch), s.couch])).values()] }));

    const door = pieces.find((c) => c.kind === scene.RESTROOM_DOOR.kind) ?? null;

    answer({ cell: grids.seat.cell, extent: f.extent, threshold: f.door, bodies, obstacles: f.obstacles(), desks, spots, facing: door === null ? null : f.geometryOf(door).facing, walks });
}

if (input.mode === 'seat-facing') {
    const { COUCH_FOOTPRINT, STOOL_H, STOOL_W } = await mod('floor/desk-layout.js');
    const { depth, front, arm } = COUCH_FOOTPRINT;
    const f = input.facing;
    const foot = { x: 204, y: 124 };
    // The couch round the foot: its front edge `front` along the facing from the foot, its back `depth` behind that, and
    // across the facing a stool and an arm each side — `couchFootprint()`'s shape, laid along the facing.
    const half = STOOL_W / 2 + arm;
    const corners = [front, front - depth].flatMap((a) => [-half, half].map((c) => ({ x: foot.x + f.x * a + f.y * c, y: foot.y + f.y * a - f.x * c })));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const couch = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    const desk = { key: 'fixture', rects: [{ x: 120, y: 40, w: 160, h: 160 }], interns: { solid: [couch], seats: [{ anchor: foot, couch, facing: f }] } };
    const g = lattice({ extent: { x: 0, y: 0, width: 320, height: 240 }, cell: 8, obstacles: [], desks: [desk], body: { w: STOOL_W, h: STOOL_H } });
    const far = { x: 20, y: 220 };
    const walker = { key: desk.key, anchor: foot };
    const walk = (kind, from, to) => {
        const r = route(g, from, to, walker);

        return { kind, tier: r?.tier ?? null, cells: r?.cells.map((c) => cellCentre(g, c)) ?? null, points: r?.points ?? null };
    };
    const seat = g.desks[0].interns.seats[0];

    answer({ foot, facing: f, couch, front: seat.front === null ? null : cellCentre(g, seat.front), cell: g.cell, walks: [walk('out', foot, far), walk('in', far, foot)] });
}

if (input.mode === 'lattice') {
    const { EffectsInFlight, walkSide } = await mod('floor/in-flight.js');
    const { themeInputs } = await mod('floor/painter.js');
    const { harnessMeasurer } = await import(pathToFileURL(join(REPO, 'server', 'tests', 'Feature', 'Support', 'harness-measurer.mjs')).href);
    const map = JSON.parse(readFileSync(join(REPO, 'resources', 'floor', 'default.tmj'), 'utf8'));
    const url = tilesetUrl(map.tilesets[0].source);
    const themes = Object.fromEntries(registry.THEMES.map((name) => [name, {}]));
    const frame = input.frame;
    const sceneOf = ({ tileset, withRegistry }) => buildScene(frame, {
        box: FURNITURE_BOX,
        measure: harnessMeasurer(input.measurer),
        character: CHARACTER,
        draw: characters.draw,
        themes: themeInputs(withRegistry ? registry : null, withRegistry ? themes : {}),
        maps: new Map(frame.rooms.map((room) => [room.install_id, map])),
        hallway: null,
        tilesets: new Map([[url, tileset ? { tileset: readTileset(TSX, url) } : { pending: true }]]),
        layout_version: input.layout_version ?? 0,
        failed: new Set(),
        reduce: false,
        effects: input.rows,
        previous: new Map(),
    });
    const leg = (before, after) => {
        const a = sceneOf(before);
        const b = sceneOf(after);
        const walk = a.effects.find((e) => e.animation_id === 'A1' || e.animation_id === 'A2');
        const holder = new EffectsInFlight(1000 / 4);
        const ctx = (scene) => ({
            journal: [],
            anchors: new Map(Object.entries(scene.anchors)),
            threshold: threshold(scene.band),
            unconfirmed: () => false,
            stilled: false,
            side: (key) => walkSide(frame.desks.desks[key]?.render_state?.value),
            lattice_key: scene.lattice_key,
        });

        holder.render(a.effects, 0, ctx(a));

        return {
            keys_differ: a.lattice_key !== b.lattice_key,
            walk_routed: walk?.route ?? null,
            cancelled: holder.render([], 500, ctx(b)),
        };
    };

    answer({
        tileset: leg({ tileset: false, withRegistry: true }, { tileset: true, withRegistry: true }),
        registry: leg({ tileset: true, withRegistry: false }, { tileset: true, withRegistry: true }),
    });
}

// card#12466 (AT-D3-36): which touches let a seat's turn-round replace the walk it turns from. The holder is handed the walk
// a run's scene drew and, `at` ms later, the turn the next scene drew, over a render that touches the seat by its row and
// its side alone (`none`) or by one more of item 6's clauses as well — and answers, per clause, whether the turn is held.
if (input.mode === 'turn-touched') {
    const { EffectsInFlight } = await mod('floor/in-flight.js');
    const { walk, turn, key, anchor, door, lattice_key: latticeKey, at } = input;
    const base = (side) => ({
        journal: [],
        anchors: new Map([[key, anchor]]),
        threshold: door,
        unconfirmed: () => false,
        stilled: false,
        side: () => side,
        lattice_key: latticeKey,
    });
    const clauses = {
        none: (c) => c,
        journal: (c) => ({ ...c, journal: [{ outcome: 'applied', t: 'seat.insert', install_id: walk.install_id, seat_id: key }] }),
        lattice: (c) => ({ ...c, lattice_key: `${latticeKey} moved` }),
        stilled: (c) => ({ ...c, stilled: true }),
        unconfirmed: (c) => ({ ...c, unconfirmed: () => true }),
        anchor: (c) => ({ ...c, anchors: new Map([[key, { x: anchor.x + 1, y: anchor.y }]]) }),
        threshold: (c) => ({ ...c, threshold: { x: door.x + 1, y: door.y } }),
    };

    answer(Object.fromEntries(Object.entries(clauses).map(([name, touch]) => {
        const holder = new EffectsInFlight(1000 / 4);

        holder.render([walk], 0, base(walk.side));
        holder.render([turn], at, touch(base(turn.side)));

        return [name, holder.walks(at).get(key)?.effect.leg_kind === 'turn'];
    })));
}

// card#12466 (AT-D3-36): THE TURN READS NO LABEL. Each case is a walk a run drew, its anchor and the threshold; at each of its
// instants, both ways (an intern only to the elevator), `turnRound()` is handed the walk as drawn and the same walk with every
// label stripped — each leg's `why` and `plate`, the queue part, `leg_kind`, the animation id, the cause — over one stand-in
// geometry whose routes are straight lines, and the two answers must be the same bytes. The stand-in routes answer for any
// point, so a case turns wherever the real map would; what is compared is only what the turn decided from the walk.
if (input.mode === 'turn-blind') {
    const { turnRound } = await mod('floor/scene.js');
    const strip = (fx) => {
        const { queue, leg_kind: legKind, animation_id: id, cause, turned_in: turnedIn, turned_at: turnedAt, from_trip: fromTrip, ...rest } = fx;

        return { ...rest, legs: fx.legs.map(({ why, plate, ...leg }) => leg) };
    };
    const differ = [];
    const turned = { floor: 0, cab: 0, inside: 0 };
    let compared = 0;

    for (const c of input.cases) {
        const lead = c.intern ? [{ kind: 'seat', start: 0, frames: 2, at: c.anchor, laptop_from: 1, laptop_to: 0 }] : [];

        for (const to of c.intern ? ['elevator'] : ['desk', 'elevator']) {
            const way = {
                to,
                door: c.door,
                anchor: c.anchor,
                lead,
                home: (p) => ({ points: [p, c.anchor], tier: 'probe' }),
                out: (p, legs) => ({
                    legs: [...legs, { kind: 'walk', start: Math.max(0, ...legs.map((l) => l.start + l.frames)), frames: 1, points: [p, c.door], length: 0 }],
                    door: { start: 0, frames: 1 },
                    queue: { from: p },
                    tier: 'probe',
                }),
            };

            for (const t of c.times) {
                const drawn = JSON.stringify(turnRound({ effect: c.effect, elapsed_ms: t }, way));
                const blind = JSON.stringify(turnRound({ effect: strip(c.effect), elapsed_ms: t }, way));

                compared++;

                if (drawn !== blind) {
                    differ.push(`${c.name} to the ${to} at ${t} ms: ${drawn.slice(0, 160)} — stripped: ${blind.slice(0, 160)}`);
                } else if (drawn !== 'null') {
                    turned[pointAt(c.effect, t).where]++;
                }
            }
        }
    }

    answer({ compared, turned, differ: differ.slice(0, 20), differ_count: differ.length });
}

// card#12749 (AT-D3-32): the snack corner's constants as the scene declares them, and the spots `spotsNear()` finds on a
// visitor's own lattice from a spot 0 the TEST derived from § 12's rule — so the test holds the scene's trips to both.
if (input.mode === 'snack') {
    const scene = await mod('floor/scene.js');
    const { CLEARANCE, spotsNear } = await mod('floor/route.js');
    const map = loadMap(input.map);
    const { grid, extent, cells, obstacles } = read(map);
    const box = FURNITURE_BOX;
    // The desks the scene drew (`input.desks`, each `{key, rects}`) — a slot nobody holds is open floor — else every slot.
    const desks = input.desks ?? mapDesks(map).map((o) => {
        const slot = { x: o.x, y: o.y, w: o.width, h: o.height };
        const at = slotOrigin(slot, box);

        return { key: `desk-${o.id}`, rects: [slot, { x: at.x, y: at.y, w: box.width, h: box.height }] };
    });
    const bodies = { seat: walkerSize(CHARACTER), intern: scene.INTERN_SIZE };

    const { SNACK_LINES } = await mod('floor/snack-lines.js');
    const { SNACK_RETURN_LINES } = await mod('floor/return-lines.js');

    answer({
        gap_s: scene.SNACK_GAP_S,
        day_s: scene.SNACK_DAY_S,
        dwell_s: scene.SNACK_DWELL_S,
        lines: SNACK_LINES,
        return_lines: SNACK_RETURN_LINES,
        items: (await mod('floor/snack-act.js')).SNACK_ITEMS,
        act_frames: (await mod('floor/snack-act.js')).SNACK_ACT_FRAMES,
        tables: scene.SNACK_TABLES,
        clearance: CLEARANCE,
        bodies,
        offset: Object.fromEntries(Object.entries(bodies).map(([k, b]) => [k, scene.snackSpotOffset(b)])),
        spacing: Object.fromEntries(Object.entries(bodies).map(([k, b]) => [k, scene.snackSpacing(b)])),
        placed: cells.filter((c) => scene.SNACK_TABLES[c.kind] !== undefined).map((c) => ({ kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.h })),
        spots: (input.spots ?? []).map(({ visitor, from, count }) => {
            const g = lattice({ extent, cell: Math.min(grid.tilewidth, grid.tileheight), obstacles, desks, body: bodies[visitor] });
            const at = spotsNear(g, from, scene.snackSpacing(bodies[visitor]));

            return Array.from({ length: count }, (_, k) => at(k)?.at ?? null);
        }),
    });
}

// card#12785 (AT-D3-32): each key's chain of breaks as the scene derives it — `snackBreaks()` over whole days from
// `from_day`, and over the window a page at each instant of `at` reads (`snackBreaks(key, t − gap max, t + gap max)`), so
// the test holds the chain's gaps to § 12 and a page loaded at any instant to the same breaks.
if (input.mode === 'snack-chain') {
    const scene = await mod('floor/scene.js');
    const { draw } = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);
    const D = scene.SNACK_DAY_S;
    const G = scene.SNACK_GAP_S.max;

    answer(Object.fromEntries(input.keys.map((key) => [key, {
        days: scene.snackBreaks(draw, key, input.from_day * D, (input.from_day + input.days) * D - 1),
        at: (input.at ?? []).map((t) => scene.snackBreaks(draw, key, t - G, t + G)),
    }])));
}

// card#12786 (AT-D3-33): the restroom's constants as the scene declares them, and the waiting spots `spotsNear()` finds on the
// seat's lattice from a threshold the TEST derived from § 12's rule, clear of the snack spot 0s it names — so the test holds
// the scene's visits to both. `desks` as the `snack` mode's. card#12841: with a `lane` (the test's § 12 *Restroom lane*),
// `spotsNear()` is called as the scene calls it — the lane its `avoid`, the threshold one of its `clear` points — and the
// answer is the threshold then those spots, so index `k` is the scene's spot `k` either way.
if (input.mode === 'restroom') {
    const scene = await mod('floor/scene.js');
    const { sceneryInput } = await mod('floor/map-tiles.js');
    const { CLEARANCE, spotsNear, cellAt, blockedFor } = await mod('floor/route.js');
    const loaded = loadMap(input.map, input.mirror === true);
    const map = input.door_offset === undefined ? loaded : doorDragged(loaded, input.door_offset);
    const { grid, extent, cells, walls, geometryOf, obstacles } = read(map);
    const desks = input.desks ?? mapDesks(map).map((o) => {
        const slot = { x: o.x, y: o.y, w: o.width, h: o.height };
        const at = slotOrigin(slot, FURNITURE_BOX);

        return { key: `desk-${o.id}`, rects: [slot, { x: at.x, y: at.y, w: FURNITURE_BOX.width, h: FURNITURE_BOX.height }] };
    });
    const seat = walkerSize(CHARACTER);
    const { ELEVATOR_DOOR } = scene;
    const g = lattice({ extent, cell: Math.min(grid.tilewidth, grid.tileheight), obstacles, desks, body: seat });
    const openAt = (c) => blockedFor(g, { key: null, anchor: cellCentre(g, c) }, 'clear')[c[1] * g.cols + c[0]] === 0;

    answer({
        gap_s: scene.RESTROOM_GAP_S,
        day_s: scene.SNACK_DAY_S,
        dwell_s: scene.RESTROOM_DWELL_S,
        door: scene.RESTROOM_DOOR,
        plates: scene.RESTROOM_PLATES,
        line: scene.RESTROOM_LINE,
        return_lines: (await mod('floor/return-lines.js')).RESTROOM_RETURN_LINES,
        door_motion: ELEVATOR_DOOR,
        queue_spacing: scene.queueSpacing(CHARACTER),
        clearance: CLEARANCE,
        seat,
        obstacles: obstacles.length,
        // card#13033: each door, its geometry (the scene's primitive) and its threshold by the TEST's restatement of § 12's
        // rule over the lattice above (`thresholdOn()`)
        placed: cells.filter((c) => c.kind === scene.RESTROOM_DOOR.kind).map((c) => {
            // `door_properties`: tile properties laid over the door's cell first — the facing is the wall's, never a property
            const geometry = geometryOf(input.door_properties === undefined ? c : Object.freeze({ ...c, properties: { ...c.properties, ...input.door_properties } }));

            // `walls`: the rows of the wall bodies in the doorway's column, which its doorway must be cut from
            const column = geometry.doorway === null ? [] : walls.filter((w) => w.x === geometry.doorway.x).map((w) => w.y);
            const plan = sceneryInput(c, 'probe', geometry, 'plan');

            return { x: c.x, y: c.y, w: c.w, h: c.h, facing: geometry.facing, face: geometry.face, doorway: geometry.doorway, draw: geometry.draw, walls: [...new Set(column)].sort((a, b) => a - b), threshold: thresholdOn(g, c, geometry, openAt), plan: { plate: plan.plate, sign: plan.sign } };
        }),
        spots: input.from === undefined ? null : (() => {
            const lane = input.lane ?? null;

            if (lane === null) {
                const at = spotsNear(g, input.from, scene.queueSpacing(CHARACTER), input.clear ?? []);

                return Array.from({ length: input.count ?? 3 }, (_, k) => at(k)?.at ?? null);
            }

            const at = spotsNear(g, input.from, scene.queueSpacing(CHARACTER), [input.from, ...(input.clear ?? [])], (p) => scene.inLane(lane, p));

            return Array.from({ length: input.count ?? 3 }, (_, k) => (k === 0 ? input.from : at(k - 1)?.at ?? null));
        })(),
        // whether each point's cell is open at `clear` for the seat's body, as nobody's walk (the threshold's test)
        open: (input.open ?? []).map((p) => {
            const c = cellAt(g, p);

            return c !== null && blockedFor(g, { key: null, anchor: p }, 'clear')[c[1] * g.cols + c[0]] === 0;
        }),
    });
}

// card#12786 (AT-D3-33): each key's chain of restroom breaks as the scene derives it — `snackBreaks()` under `RESTROOM_CHAIN`
// over whole days from `from_day` — and its snack chain over the same days, so the test holds the two apart.
if (input.mode === 'restroom-chain') {
    const scene = await mod('floor/scene.js');
    const { draw } = await import(pathToFileURL(join(REPO, 'resources', 'characters', 'index.js')).href);
    const D = scene.SNACK_DAY_S;

    answer(Object.fromEntries(input.keys.map((key) => [key, {
        days: scene.snackBreaks(draw, key, input.from_day * D, (input.from_day + input.days) * D - 1, scene.RESTROOM_CHAIN),
        snack: scene.snackBreaks(draw, key, input.from_day * D, (input.from_day + input.days) * D - 1),
    }])));
}

// card#12793 (AT-D3-34): the elevator queue's spots on the shipped default for a stated set of OPEN slots (`open`, slot
// indices of `mapDesks()`; every other slot held), on the seat's lattice as the scene builds it — the scene's
// `elevatorLane()`, and `spotsNear()` from the threshold clear of both call points, with the lane as `avoid` (the
// scene's call) and without it (as the snack corner calls it) — and the lattice those spots were searched on: its cells,
// the tier the threshold's cell is open at, which cells are blocked at that tier and each cell's centring, so the test
// restates the search itself.
if (input.mode === 'spots') {
    const scene = await mod('floor/scene.js');
    const { CLEARANCE, CLEARANCE_TIERS, spotsNear, cellAt, blockedFor } = await mod('floor/route.js');
    const map = loadMap(null);
    const { grid, extent, obstacles } = read(map);
    const box = FURNITURE_BOX;
    const open = input.open ?? [];
    const desks = mapDesks(map).filter((_, slot) => !open.includes(slot)).map((o) => {
        const slot = { x: o.x, y: o.y, w: o.width, h: o.height };
        const at = slotOrigin(slot, box);

        return {
            key: `desk-${o.id}`,
            rects: [slot, { x: at.x, y: at.y, w: box.width, h: box.height }],
            seat: {
                anchor: { x: at.x + characterCentre(box, CHARACTER), y: at.y + deskAnchor(box, CHARACTER).y },
                solid: seatSolid(box, CHARACTER).map((r) => ({ x: at.x + r.x, y: at.y + r.y, w: r.w, h: r.h })),
            },
        };
    });
    const body = walkerSize(CHARACTER);
    const g = lattice({ extent, cell: Math.min(grid.tilewidth, grid.tileheight), obstacles, desks, body });
    const band = backWall(backWallBand(extent), null);
    const door = threshold(band);
    const lane = scene.elevatorLane(band, CHARACTER);
    const calls = ['main', 'low'].map((plate) => scene.callPoint(band, CHARACTER, plate).at);
    const spacing = scene.queueSpacing(CHARACTER);
    const count = input.count ?? 6;
    const first = (avoid) => {
        const at = spotsNear(g, door, spacing, calls, avoid);

        return Array.from({ length: count }, (_, k) => at(k)?.at ?? null);
    };
    const start = cellAt(g, door);
    const tier = CLEARANCE_TIERS.find((t) => blockedFor(g, { key: null, anchor: door }, t)[start[1] * g.cols + start[0]] === 0) ?? null;

    answer({
        threshold: door,
        elevator: band.elevator,
        body,
        margin: CLEARANCE.margin,
        lane,
        calls,
        spacing,
        spots: { lane: first((p) => scene.inLane(lane, p)), none: first(null) },
        lattice: tier === null ? null : {
            cols: g.cols,
            rows: g.rows,
            origin: g.origin,
            cell: g.cell,
            tier,
            blocked: [...blockedFor(g, { key: null, anchor: door }, tier)],
            extra: [...g.tier(tier).centring],
        },
    });
}

if (!['points', 'draw', 'stack', 'shipped', 'walks', 'seat-facing', 'lattice', 'turn-touched', 'turn-blind', 'snack', 'snack-chain', 'restroom', 'restroom-chain', 'spots'].includes(input.mode)) {
    throw new Error(`unknown mode ${input.mode}`);
}
