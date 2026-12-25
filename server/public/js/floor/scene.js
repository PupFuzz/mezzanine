/**
 * THE SCENE — `docs/design/FLOOR.md` Appendix B row 14's model: what is drawn where on the floor,
 * as data. It reads step 7's frame (`floor/floor-screen.js` — each room's placement, the floor's
 * extent, the back-wall band and every desk's slot) and the documents the client holds (each room's
 * map, the floor's hallway, the decoded tilesets), and emits every tile, every desk's elements, the
 * floor's frame (§ 4.2: the band with its elevator, clock and windows, the slab, each room's plane),
 * the overflow strip, the coordination line and the § 6.2 forms to draw, and § 9 F21's notices.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A MODEL AND NOT A PAGE (row 14: "a model no browser is needed for, and a DOM half no check
 * exercises"). There is no browser on the build host, so every decision about where a thing lands
 * is made here and read headlessly — AT-D3-19 and AT-D3-20 read this module's output — and
 * `floor/painter.js` draws what this says and decides nothing.
 *
 * ⛔ WHAT IT READS IS § 10.3's READ MEMBERS AND NOTHING BEYOND THEM: the grid, `tilesets[]`, the
 * tile layers in document order bottom first, and the one `desks` object group. It reads no field
 * steps 5 and 7 do not already hold and adds no § 6.2 row.
 *
 * ⛔ THE INPUTS A MODULE CANNOT IMPORT ARRIVE AS INPUTS: the furniture box and the desk sprite
 * (`resources/floor/furniture-box.js`), the page's text measurer, and the character's size
 * (`resources/characters/index.js`'s `SCENE_W`/`SCENE_H`). Both trees are served at the asset
 * route's absolute URLs, which resolve under no `node` harness, so a scene that imported them would
 * be a model no gate can load (row 14). The painter supplies them on the page and the fixture in the
 * harness.
 *
 * ⛔ THE SCENE STARTS NO CLAIM-BEARING MOTION. Every § 6.2 form below is the drawing of a row the
 * animation set already logged or a held render the desk model already selected; decorative motion
 * (§ 6.3) is emitted as data too — which element, where, that it is decoration — so the painter
 * draws it without deciding it and § 11's review question has a list to read.
 */

import { LOOP_FPS } from '../wire/animation-set.js';
import { BAND_H, ELEVATOR, footprintsIntersect, mapDesks, mapGrid, thresholdOf } from './floor-layout.js';
import { floorTheme } from './floor-theme.js';
import { rugAround } from './desk-geometry.js';
import { PLANE_KINDS, RESTROOM_DOOR, mapTiles, obstaclesOf, sceneryInput } from './map-tiles.js';
import { daylight } from './window-light.js';
import { deskSlabs, floorCell, restroomDoorGeometry, standingAgainst, wallBodies, wallKeys } from './floor-walls.js';
import { BUBBLE_MAX_W, BUBBLE_PAD, BUBBLE_TITLE_LINES, LINE, SEAT_FACING, bubbleSeat, characterCentre, cloudOutline, deskAnchor, deskLayout, characterAsset, deskRects, fit, furnitureAsset, stoolSlots, trailCircles, trailFoot, union, wrap } from './desk-layout.js';
import { bubbleLayout, headlineLines, linesUnder } from '../desk/task-bubble.js';
import { spotsNear } from './route.js';
import { perchPoint } from './bird.js';
import { keyOf } from '../wire/seat-key.js';
import { SNACK_TABLES, restroomDoor, snackCorner, tripStart } from './trips.js';
import { WALK_PX_PER_FRAME, form, inLane, queueSpacing, slotFoot } from './walk-parts.js';
import { LAPTOP_FADE, anchorOf, callPoint, elevatorLane, internBlink, internWalks, latticeKey, seatTurn, threshold, walkEffect, walkRouting } from './walks.js';

// The pure readers a page without this module's scene machinery also needs (the cab's door view, card#12987) live
// in modules that import no animation; each name stays readable from here.
export { BAND_H } from './floor-layout.js';
export { floorTheme, unshippedThemeNotice } from './floor-theme.js';
export { PLANE_KINDS, RESTROOM_DOOR, RESTROOM_PLATES, mapTiles } from './map-tiles.js';

// The breaks and trips, the walks, and the parts the two share: each name a caller of the scene reads stays readable from here.
export { RESTROOM_CHAIN, RESTROOM_DWELL_S, RESTROOM_GAP_S, RESTROOM_LINE, RESTROOM_RECESS, SNACK_CHAIN, SNACK_DAY_S, SNACK_DWELL_S, SNACK_GAP_S, SNACK_TABLES, leafLevel, restroomBreak, restroomExit, restroomHome, restroomLane, snackAnchor, snackBreak, snackBreaks, snackDay, snackHome, snackSpacing, snackSpotOffset, snackThought, thoughtAt, tripStart } from './trips.js';
export { ELEVATOR_DOOR, INTERN_SIZE, WALK_PX_PER_FRAME, doorLane, inLane, laneFrame, queueSpacing, walkerSize } from './walk-parts.js';
export { CAB_SPOTS, CALL_PRESS_FRAMES, ELEVATOR_WAIT_S, LAPTOP_FADE, WAIT_MAX_FRAMES, cabSpot, callPoint, departureLegs, elevatorLane, internsOf, loneTiming, poseOf, queueLater, queueShape, seatInCab, threshold, turnRound, waitFrom } from './walks.js';

/**
 * THE FLOOR's FRAME (§ 4.2's frame list, card#11045 PR-D) — the band's parts, in scene px from the
 * band's left edge and top. Layout, carrying no fact, and this module's own — but for the band's height and the
 * elevator's place (`BAND_H`, `ELEVATOR`), which `floor-layout.js` holds beside the one threshold formula
 * (`thresholdOf()`). `Tests\Feature\Floor\TheFloorDrawsItsFrameTest` holds `ZONE_W` and `WINDOW`'s pitch and glazing
 * equal to FLOOR.md § 12's rows, as it does `BAND_H`.
 *
 * ⛔ THE RESERVED ZONE IS THE BAND's LEFT `ZONE_W` px, AND NO WINDOW EVER ENTERS IT: the two-door
 * elevator and the wall clock hang there, so the clock is never covered whatever the floor's width.
 * A band narrower than the zone — a stored map can be that narrow (F21) — is WIDENED to it, so the
 * clock (A17's fact) is always on the wall and never hanging past its edge over the exterior.
 *
 * ⛔ THE ELEVATOR IS WHERE A SEAT LEAVES AND RETURNS (§ 4.2, card#9566). It is the lobby cab's form — two
 * leaves meeting at a seam, a lamp over them — in the lobby's own door colours (`--door` / `--door-edge`),
 * so the floor and the lobby read as one building. Its leaves open and close inside an A1 or A2 walk, and
 * on the viewer's own ride (§ 4.5, card#11795: `scene.ride`, which the painter draws instead of the walks'
 * door spans while it is set — § 6.3's exception); it takes no § 6.2 row of its own. It IS the floor's
 * ride control: the painter draws it as a button that asks the floor screen for a ride to another floor
 * or the lobby, and the ride ends in a real navigation (`floor/floor-screen.js`'s `ride()` and its phases).
 *
 * ⛔ THE WINDOWS FILL WHAT IS LEFT, PAST THE ZONE: `n = ⌊(w − ZONE_W − margin) ÷ pitch⌋`, at least
 * one, spread evenly, each centred in its cell and `WINDOW.w` wide — narrowed to its cell less the gap
 * on a band too short for a full one, never under `WINDOW.min_w`. BELOW THE WIDTH THAT HOLDS THE ZONE,
 * THE MARGIN AND ONE MINIMUM WINDOW WITH ITS GAP (`ZONE_W + margin + min_w + gap`) THERE ARE NONE
 * (design review r3 MINOR-1): the formula's *at least one* holds from that width up, and under it a
 * window — or its sill — could only be drawn inside the zone. A stored map can be that narrow (F21).
 */
const ZONE_W = 332;
/**
 * The wall clock, RAISED 44 px to the top of the band (card#12241, the operator's ruling of 2026-10-23:
 * *"I want the clock raised to the height of the current birdhouse"*): its rect's top is `dy` under the
 * band's top, where it was centred in the band's 160 px.
 */
const CLOCK = { dx: 164, size: 64, dy: 4 };
/**
 * THE BIRD PORTAL (card#12241, COORD-STORE.md § 6.1) — the birdhouse on a bracket to the RIGHT of the clock,
 * with `gap` px of clear wall between the clock face and the roof, the roof's peak level with the clock's
 * top. A fixture of the FRAME, on every floor and never of a map, so no authored furniture meets it and a
 * floor without one cannot occur. `ZONE_W` grows by the gap and the roof's width (272 → 332), so the first
 * window keeps from the birdhouse the clearance it kept from the clock.
 */
const PORTAL = { gap: 16, roof_w: 44, body: 34, bracket_w: 40, bracket_h: 3, hole_r: 8 };
const WINDOW = { margin: 24, pitch: 360, w: 208, min_w: 96, gap: 24, h: 80, dy: 22 };

/**
 * THE RECTS A FLOOR's THEME DRAWS THE BAND's SURROUNDS IN (FLOOR.md § 10.6 item 2, § 12): a window's surround
 * is its glazing grown by the surround margin — 32 px each side, 16 above, 18 below — and the elevator's is
 * its frame grown 18 px to the right, where the call buttons hang. Both stay clear of the clock's face at
 * every width (AT-D3-25's band leg).
 */
export const SURROUND = Object.freeze({ side: 32, above: 16, below: 18, elevator_reach: 18 });

/**
 * card#12747 — THE ELEVATOR's TWO CALL PLATES (§ 12's *Call plates*; the operator, 2026-11-01: *"There also needs to be a
 * set of smaller elevator buttons below the main ones at the subagent's height so that they can reach their buttons"*):
 * each plate's rect in the elevator surround's px from its top-left, in the reach the surround grows right of the frame.
 * `main` is the plate the surround has always carried, at a seat's reach; `low` is a smaller one under it, centred on the
 * same line, at an intern's (`INTERN_SIZE`'s height). The floor's theme draws both at these rects (`bandDocuments()`), and
 * the departures press them (`callPoint()`). Chosen; they carry no fact.
 */
export const CALL_PLATES = Object.freeze({
    main: Object.freeze({ x: 100, y: 58, w: 11, h: 24 }),
    low: Object.freeze({ x: 101, y: 116, w: 9, h: 17 }),
});

/** The slab under the floor's rooms — the front wall's top edge, scenery, outside every grid (§ 4.2). */
export const SLAB_H = 8;

/** The overflow strip's gap below the floor's extent, and its header — § 3.2's labelled row. */
export const STRIP_GAP = 24;

/**
 * The strip's header — the heading the floor page already carries for the same row
 * (`resources/views/floor.blade.php`), now drawn on the floor where the row is.
 *
 * § 3.2's label for the row, in the wording the operator ratified (card#7342, 2026-09-25).
 */
export const STRIP_HEADER = "Overflow — seats past the map's desks";

/**
 * § 6.3's bound on decorative motion: a cycle of at least § 12's *Decorative motion's minimum
 * cycle* (2 s). The glow runs at the 2.4 s the operator ratified in `docs/design/floor-preview/`.
 */
export const DECORATIVE_CYCLE_MS = 2400;

/**
 * A decoration's glow (§ 6.3): the ellipse the painter fills, INSIDE ITS TILE — at the tile's top, where
 * the kit's floor and table lamps carry their shade, the tile's full width across and as tall as it is
 * wide (no taller than the tile). The scene decides it, so a glow reaches no further than its own tile:
 * a lamp the author keeps inside the room's grid glows inside it (card#11045: the glow was drawn about
 * twice its tile, centred on its foot, and a lamp at the room's front edge glowed below the floor).
 */
function glowOf(cell) {
    const ry = Math.min(cell.w, cell.h) / 2;

    return Object.freeze({ cx: cell.x + cell.w / 2, cy: cell.y + ry, rx: cell.w / 2, ry });
}

/**
 * § 9 F21's two notices, in § 5.5's words: the objects by Tiled `id` in `id` order, the room, and
 * after the colon the `seat_id` at each object — omitted for an empty one.
 */
export function intersectNotice(a, b, installId, seats) {
    return `desk objects \`${a}\` and \`${b}\` intersect — ${roomSuffix(installId, seats)}`;
}

/**
 * THE FLOOR's THEME, AND WHETHER IT CAN DRAW (FLOOR.md § 10.6 items 5 and 8): the registry the page loaded
 * (`themes.registry`, or `null` where its import was rejected), the theme module of each name it holds
 * (`themes.modules`, a name's `null` where that import was rejected) and what has failed. A floor whose theme
 * cannot draw — no registry, its module rejected or reported failed — draws every desk's placeholder and the
 * band's and every plane's flat fallback fills, and § 9 F14's strip names what failed: the registry by its
 * asset id, the module as `theme:<name>`. Each is added to `used` so the strip can name it.
 *
 * @returns {{name: string|null, resolved: string|null, drawn: boolean, kinds: list<string>, notice: string|null}}
 */
function themeOf(floor, themes, failed, used) {
    if (themes === null || themes === undefined) {
        return { name: null, resolved: null, drawn: false, kinds: [], notice: null };
    }

    if (themes.registry === null) {
        used.add(themes.asset);

        return { name: null, resolved: null, drawn: false, kinds: [], notice: null };
    }

    const resolved = floorTheme(floor, themes.registry);
    const asset = `theme:${resolved.theme}`;
    const held = (themes.modules?.[resolved.theme] ?? null) !== null && !failed.has(asset);

    if (!held) {
        used.add(asset);
    }

    return { name: resolved.theme, resolved: resolved.theme, drawn: held, kinds: [...themes.registry.kinds], notice: resolved.notice };
}

/**
 * The band's theme documents, each at the rect the scene decides (§ 10.6 item 2): the wall at the band, a
 * surround per window, the elevator's surround and the clock's case — band-relative inputs, scene rects.
 * Exported for the theme gates (`tools/floor-themes/selftest.mjs`), which draw them over every band width.
 */
export function bandDocuments(band) {
    const rel = (r) => Object.freeze({ x: r.x - band.x, y: r.y - band.y, w: r.w, h: r.h });
    const docs = [
        {
            fn: 'band',
            rect: { x: band.x, y: band.y, w: band.w, h: band.h },
            input: {
                w: band.w,
                h: band.h,
                zone: Object.freeze({ x: band.zone.x - band.x, w: band.zone.w }),
                elevator: rel(band.elevator.frame),
                clock: rel(band.clock),
                windows: Object.freeze(band.windows.map(rel)),
            },
        },
        ...band.windows.map((w, index) => ({ fn: 'windowSurround', rect: w.surround, input: { index, glazing: Object.freeze({ w: w.w, h: w.h }) } })),
        // card#12747: the call plates, in the surround's own px — the rects the scene decides and the departures press.
        { fn: 'elevatorSurround', rect: band.elevator.surround, input: { calls: CALL_PLATES } },
        { fn: 'clockCase', rect: { x: band.clock.x, y: band.clock.y, w: band.clock.w, h: band.clock.h }, input: {} },
    ];

    return Object.freeze(docs.map((d) => Object.freeze({ fn: d.fn, rect: Object.freeze(d.rect), input: Object.freeze(d.input) })));
}

export function undersizedNotice(id, installId, seats) {
    return `desk object \`${id}\` is smaller than the furniture box — ${roomSuffix(installId, seats)}`;
}

function roomSuffix(installId, seats) {
    const named = seats.filter((seat) => seat !== null);

    return named.length === 0 ? installId : `${installId}: ${named.join(', ')}`;
}

/**
 * The travel speed a flight's frames are counted from, in scene pixels per frame at § 12's loop rate (§ 12's
 * *Envelope speed* row). It decides how many frames a flight takes and carries no fact: every flight of one
 * length takes the same number of frames, whatever the seat.
 */
const ENVELOPE_PX_PER_FRAME = 48;

/**
 * card#12241's arrival, RULED (the operator's "A"): from touchdown the bird sets the envelope on the desk and
 * lifts away, and the envelope RESTS for eight frames, is drawn at half opacity for one, and is gone —
 * eleven frames from touchdown, so nothing persists. Reduced motion draws the still envelope for the moving
 * form's whole duration, flight and rest (§ 6.2 A19's reduced cell).
 */
const ARRIVAL_REST_FRAMES = 11;

/**
 * card#12445's ledge dwell, RULED (the operator, 2026-10-26: *"When the bird reaches the birdhouse, it should stop there
 * on the birdhouse ledge for a second before hopping into the hole. When it arrives, it should come out of the hole and
 * wait on the ledge for 1 second before flying."*): the portal bird stands on the birdhouse's perch this long going out
 * and coming in — FLOOR.md § 12's *Ledge dwell* row — in seconds, and in loop frames at § 12's rate.
 */
export const LEDGE_DWELL_S = 1;
export const LEDGE_DWELL_FRAMES = LEDGE_DWELL_S * LOOP_FPS;

/** card#12445: the hop between the perch and the hole, in loop frames (§ 12's *Hole hop* row). Chosen; it carries no fact. */
export const HOLE_HOP_FRAMES = 2;

const RING_PX_PER_FRAME = 240;
const RING_FADE_FRAMES = 2;

/** A § 6.2 edge row's single-frame forms — the 250 ms fades and eases, one loop frame each. */
const ONE_FRAME = new Set(['A5', 'A11', 'A12', 'A14', 'A17']);

/**
 * The scene for one floor frame, or `null` when the frame composed no floor.
 *
 * @param {object} frame `FloorScreen#draw()`'s frame
 * @param {object} input `{ box, measure, character, draw, themes, maps, hallway, tilesets, layout_version,
 *        failed, reduce, effects, previous }` — `draw` the character tree's seeded draw (`seed.js`'s `draw()`, or
 *        `null` where the tree failed to load); `themes` is `cab-paint.js`'s `themeInputs()` (re-exported by `painter.js`); `maps` is
 *        install_id → the held map document or `null`; `tilesets` is `TilesetLoader#held`; `layout_version` the
 *        building layout's version held; `failed` the asset ids the painter reported; `effects` the animation-log
 *        rows this render wrote; `previous` key → the box the last scene drew; `interns_in_flight`, `laptop_at`,
 *        `trips_in_flight` and `walks_in_flight` the holder's intern walks, laptop opacities, snack trips and seat walks
 *        going into this render (card#12450, card#12749, card#12466)
 */
export function buildScene(frame, input) {
    if (frame.floor === null || frame.floor === undefined || frame.rooms.length === 0) {
        return null;
    }

    const failed = new Set(input.failed ?? []);
    const used = new Set();
    const tilesetFailures = new Set();
    const decorative = [];
    const box = input.box;
    const W = box.width;
    const H = box.height;

    const tilesetFor = (url) => {
        const held = input.tilesets.get(url);

        if (held === undefined || held.pending === true) {
            return null;
        }

        if (held.failure !== undefined) {
            tilesetFailures.add(url);

            return null;
        }

        return held.tileset;
    };

    // ── The floor's theme (FLOOR.md § 10.6 item 5, § 9 F23), and whether it can draw (§ 10.6 item 8) ──
    const theme = themeOf(frame.floor, input.themes, failed, used);

    /**
     * One theme document the painter is to draw — the asset it is reported under, the API function, and
     * the inputs the scene hands it (§ 10.6 item 2) — or `null` where the theme cannot draw it: none held,
     * or that asset already reported failed. The painter's flat fallback is drawn under it either way.
     */
    const docOf = (asset, fn, docInput) => {
        if (!theme.drawn) {
            return null;
        }

        used.add(asset);

        return failed.has(asset) ? null : Object.freeze({ asset, theme: theme.name, fn, input: Object.freeze(docInput) });
    };

    // ── Each grid in draw order — the hallway's, then each room's: its plane, its scenery ─────────
    const grids = [];

    if (frame.planned && input.hallway !== null && input.hallway !== undefined) {
        grids.push({ install_id: null, map: input.hallway, origin: { x: 0, y: 0 }, seed: frame.floor.key });
    }

    const byRoom = new Map(frame.rooms.map((room) => [room.install_id, room]));

    for (const installId of frame.draw_order) {
        const room = byRoom.get(installId);
        const map = input.maps.get(installId) ?? null;

        // F16: a room whose map is not drawn has no plane — "every fact, no room".
        if (!room.mapless && map !== null && room.footprint !== null) {
            grids.push({ install_id: installId, map, origin: room.origin, seed: installId, footprint: room.footprint });
        }
    }

    // ⛔ THE FRAME's ONE PER-GRID PRIMITIVE: a plane under the grid's whole extent, opaque over the hallway as
    // a room is (§ 4.2), drawn before that grid's scenery — so it is under everything the author placed. Its
    // flat `--scene-floor` fill is drawn on every paint, and the theme's plane document over it.
    const band = frame.band === null ? null : backWall(frame.band, frame.room);
    const door = threshold(band);
    const planes = [];
    const scenery = [];
    const standing = theme.kinds.filter((kind) => !PLANE_KINDS.includes(kind));
    // The landing is drawn on the plane of the TOPMOST grid in draw order that holds the threshold (§ 10.6 item 7).
    const holds = (g, extent) => door !== null && door.x >= extent.x && door.x < extent.x + extent.w && door.y >= extent.y && door.y < extent.y + extent.h;
    // A room's extent is its footprint (`floor-layout.js`'s `placeRooms()`); the hallway's, its grid at the origin.
    const extents = grids.map((g) => {
        const grid = mapGrid(g.map);
        const f = g.footprint ?? (grid === null ? null : { x: g.origin.x, y: g.origin.y, width: grid.width * grid.tilewidth, height: grid.height * grid.tileheight });

        return grid === null || f === null ? null : { x: f.x, y: f.y, w: f.width, h: f.height, cell: { w: grid.tilewidth, h: grid.tileheight } };
    });
    const landingAt = extents.findLastIndex((e, i) => e !== null && holds(grids[i], e));
    // Each drawn grid's cells, in tile order — read once, for the walls, the obstacles and the scenery alike.
    const cellsByGrid = new Map(grids.flatMap((g, i) => (extents[i] === null ? [] : [[g, mapTiles(g.map, g.origin, tilesetFor, g.install_id)]])));

    // ── The standing walls (`floor-walls.js`): every `wall` cell an `edge` or a `partition` of its footprint, as the cab's
    // door view stands them — what the 3-D floor's world lifts (`floor-world.js`), and what a restroom door's facing is read
    // off (card#13033) before any scenery is drawn. A floor whose every room is mapless draws no room grid (F16), and so no
    // wall.
    const wallGridOf = new Map(grids.flatMap((g, i) => (extents[i] === null ? [] : [[g, {
        map: g.map,
        origin: g.origin,
        footprint: { x: extents[i].x, y: extents[i].y, width: extents[i].w, height: extents[i].h },
        room: g.install_id !== null,
        seed: g.seed,
        cells: cellsByGrid.get(g),
    }]])));
    const wallGrids = [...wallGridOf.values()];
    const wallCell = wallGrids.some((g) => g.room) ? floorCell(wallGrids) : null;
    const walls = wallCell === null ? [] : wallBodies(wallGrids, (g) => g.cells, wallCell, deskSlabs(wallGrids, wallCell));
    // The same bodies as keys, which rule W reads each standing piece's wall off (`standingAgainst()`).
    const wallSet = wallKeys(walls);
    // card#13033 (§ 6.7 item 2): each restroom door's geometry from the wall it is set into, once per door, read by the
    // obstacles, the door, its scenery and the painter. A floor with no room grid stands no wall, so its doors face `back`.
    const doorGeometry = new Map(grids.flatMap((g) => (cellsByGrid.get(g) ?? []).filter((c) => c.kind === RESTROOM_DOOR.kind).map((c) => {
        const wg = wallGridOf.get(g);

        return [c, restroomDoorGeometry(c, wg, walls, wallCell ?? mapGrid(wg.map).tileheight)];
    })));
    const geometryOf = (cell) => doorGeometry.get(cell);
    // The walkable model's obstacles (§ 6.2's walk note item 3): `obstaclesOf()`'s, over every drawn grid's cells.
    const obstacles = [];
    // card#12749 (§ 6.6 items 2 and 3): the snack corner's tables, read off the map by kind like every standing tile —
    // the client never finds a place for one — whether or not the theme draws them.
    const snackTables = [];
    // card#12786 (§ 6.7 items 2 and 3): the restroom doors, read off the map by kind the same way, each with its geometry.
    const restroomDoors = [];

    grids.forEach((g, i) => {
        const extent = extents[i];

        if (extent === null) {
            return;
        }

        const cells = cellsByGrid.get(g);

        obstacles.push(...obstaclesOf(cells, standing, geometryOf));

        for (const c of cells) {
            if (SNACK_TABLES[c.kind] !== undefined && standing.includes(c.kind)) {
                snackTables.push(Object.freeze({ id: `${g.install_id ?? ''}#${c.layer ?? ''}#${c.index}`, room: g.install_id, kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.h, index: c.index }));
            }

            if (c.kind === RESTROOM_DOOR.kind && standing.includes(c.kind)) {
                restroomDoors.push(Object.freeze({ id: `${g.install_id ?? ''}#${c.layer ?? ''}#${c.index}`, room: g.install_id, kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.h, index: c.index, geometry: geometryOf(c) }));
            }
        }
        const of = (kind) => tileRegions(cells.filter((c) => c.kind === kind))
            .flatMap((region) => region.rects)
            .map((r) => Object.freeze({ x: r.x - extent.x, y: r.y - extent.y, w: r.w, h: r.h }));
        const desksOn = mapDesks(g.map).map((o) => Object.freeze({ x: o.x, y: o.y, w: o.width, h: o.height }));
        const asset = `theme:${theme.name}/plane:${g.install_id ?? 'hallway'}`;

        planes.push(Object.freeze({
            install_id: g.install_id,
            x: extent.x,
            y: extent.y,
            w: extent.w,
            h: extent.h,
            doc: docOf(asset, 'plane', {
                w: extent.w,
                h: extent.h,
                seed: g.seed,
                desks: Object.freeze(desksOn),
                walls: Object.freeze(of('wall')),
                accents: Object.freeze(of('accent')),
                cell: Object.freeze(extent.cell),
                band_foot: band !== null && band.y + band.h === extent.y,
                threshold: i === landingAt ? Object.freeze({ x: door.x - extent.x, y: door.y - extent.y }) : null,
            }),
        }));

        // § 10.6 item 6: every standing kind at its tile's cell rect, in tile order (the row-major y-sort).
        for (const cell of cells) {
            if (!standing.includes(cell.kind)) {
                continue;
            }

            const door = cell.kind === RESTROOM_DOOR.kind ? geometryOf(cell) : null;
            const doc = docOf(`theme:${theme.name}/scenery:${cell.kind}`, 'scenery', sceneryInput(cell, g.seed, door));

            if (doc === null) {
                continue;
            }

            const decoration = typeof cell.properties?.decoration === 'string' ? cell.properties.decoration : null;
            // card#13033: a side door's document is drawn at its drawing box over the wall (`draw`); the cell rect stays the
            // piece's, which the 3-D floor stands.
            const side = door !== null && door.facing !== 'back' ? { facing: door.facing, draw: door.draw } : {};
            // Rule W (plan § 15.3): the wall a piece stands against, which the 3-D floor turns and stands it by; the snack
            // tables (their visitors stand at the tile's corners) and the door (its own geometry) keep their placement.
            const standsBy = cell.kind !== RESTROOM_DOOR.kind && SNACK_TABLES[cell.kind] === undefined
                ? standingAgainst(cell, wallGridOf.get(g), wallSet, wallCell ?? mapGrid(g.map).tileheight)
                : {};

            scenery.push(Object.freeze({ room: g.install_id, kind: cell.kind, x: cell.x, y: cell.y, w: cell.w, h: cell.h, decoration, doc, ...side, ...standsBy }));

            // § 6.3's decorative glow — a floor lamp's — the painter's, inside the tile of the piece it lights.
            if (decoration !== null) {
                decorative.push(Object.freeze({
                    decoration: cell.properties.decoration,
                    x: cell.x,
                    y: cell.y,
                    w: cell.w,
                    h: cell.h,
                    glow: glowOf(cell),
                    // § 6.3: claims nothing — no test reads it, it keeps glowing on a dead feed and
                    // asserts nothing by it, and it is on no element a § 6.2 row draws.
                    bound: '§ 6.3',
                    cycle_ms: DECORATIVE_CYCLE_MS,
                    motion: input.reduce !== true,
                }));
            }
        }
    });

    // ── Desks: inside their slots, the later `id` on top; F21's notices per room ──────────────
    const desks = [];
    const notices = [];
    const models = frame.desks.desks;

    // § 9 F14: a desk draws its placeholder when its art cannot be drawn — the floor's theme held by
    // nothing, its furniture set reported failed (all or nothing, § 10.6 item 8), or its character's — which alone
    // leaves it with no character (`deskLayout()`).
    const artFor = (desk) => {
        const character = characterAsset(desk);
        const set = theme.drawn ? furnitureAsset(theme.name, desk) : null;

        if (desk.character) {
            used.add(character);
        }

        if (set !== null) {
            used.add(set);
        }

        return set === null || failed.has(set) || (desk.character && failed.has(character));
    };

    for (const installId of frame.draw_order) {
        const room = byRoom.get(installId);
        const map = input.maps.get(installId) ?? null;
        const objects = room.mapless || map === null ? [] : mapDesks(map);
        const seatAt = new Map(room.desks.filter((d) => d.slot !== null).map((d) => [d.slot, d.key]));

        if (!room.mapless && map !== null) {
            notices.push(...f21(installId, objects, seatAt, box, models));
        }

        const placed = room.desks
            .map((d) => ({ d, object: d.slot === null ? null : objects[d.slot] }))
            .sort((a, b) => (a.object?.id ?? 0) - (b.object?.id ?? 0) || a.d.key.localeCompare(b.d.key));

        for (const { d, object } of placed) {
            const model = models[d.key];

            if (model === undefined) {
                continue;
            }

            const slot = object === null ? null : {
                x: room.origin.x + object.x,
                y: room.origin.y + object.y,
                w: object.width,
                h: object.height,
            };
            // The box's anchor is the slot's bottom-left — the floor line its author drew — so a
            // slot at least the box's size holds it, and an undersized one's desk is drawn at
            // native size from that anchor, past the slot's edge (F21), neither scaled nor clipped.
            const at = slot === null
                ? { x: room.origin.x + d.grid_index * W, y: room.origin.y }
                : slotOrigin(slot, box);

            desks.push(placeDesk(model, d.key, installId, slot, at, {
                box,
                measure: input.measure,
                character: input.character,
                crest: input.crest ?? null,
                headClear: input.headClear ?? null,
                theme: theme.drawn ? theme.name : null,
                // F16: a mapless room's every desk is the placeholder, in a plain grid.
                placeholder: artFor(model) || room.mapless,
                failed,
            }, { overflow: false, slot: d.slot, object_id: object?.id ?? null }));
        }
    }

    // § 9 F23: an unshipped name draws the house theme, and says so.
    if (theme.notice !== null) {
        notices.push(theme.notice);
    }

    // ── § 3.2's overflow row: the strip below the floor, each desk at the box, no slot ────────
    const extent = frame.extent;
    let strip = null;

    if (frame.overflow.length > 0 && extent !== null) {
        const top = extent.y + extent.height + STRIP_GAP;
        const header = fit(STRIP_HEADER, Math.max(W, extent.width), input.measure);
        const headerRect = { x: extent.x, y: top, w: header.w, h: header.h, text: header.text, truncated: header.truncated };
        // § 9 F13 (card#11045): the bench WRAPS — as many boxes to a row as the floor is wide, at least
        // one, and further rows below — so it never runs past the floor's width however many seats it holds.
        const perRow = Math.max(1, Math.floor(extent.width / W));
        const rows = Math.ceil(frame.overflow.length / perRow);

        frame.overflow.forEach((key, i) => {
            const model = models[key];

            if (model === undefined) {
                return;
            }

            const at = { x: extent.x + (i % perRow) * W, y: top + LINE + 4 + Math.floor(i / perRow) * H };

            desks.push(placeDesk(model, key, model.install_id, null, at, {
                box,
                measure: input.measure,
                character: input.character,
                crest: input.crest ?? null,
                headClear: input.headClear ?? null,
                theme: theme.drawn ? theme.name : null,
                placeholder: artFor(model),
                failed,
            }, { overflow: true, slot: null, object_id: null }));
        });

        strip = Object.freeze({
            x: extent.x,
            y: top,
            w: Math.max(extent.width, Math.min(frame.overflow.length, perRow) * W),
            h: LINE + 4 + rows * H,
            header: Object.freeze(headerRect),
        });
    }

    // ── The rugs (§ 10.6's rug row): each over its room's plane, under everything standing ─────────
    const rugAsset = `theme:${theme.name}/rug`;
    const rugs = desks.flatMap((desk) => {
        const rect = rugRect(desk, desks, walls);
        const doc = rect === null ? null : docOf(rugAsset, 'rug', { w: rect.w, h: rect.h });

        return doc === null ? [] : [Object.freeze({ key: desk.key, room: desk.install_id, ...rect, doc })];
    });

    // § 9 F14: each intern's sprite is an asset of its own — a failure falls back for that stool alone
    // (`deskLayout()`), and is named on the strip like any other.
    for (const desk of desks) {
        for (const e of desk.elements) {
            if (e.kind === 'stool') {
                used.add(e.asset);
            }
        }
    }

    // ── The bubbles: § 5.1 rule 5's pass over the base rects, each set on its character ───────────
    placeBubbles(desks, input.measure, W, Object.keys(models));

    // ── The frame: the band over the floor's whole extent (§ 4.2) and the slab under it ────────
    // The band's documents are ONE failure unit (§ 10.6 item 8): the wall and every surround, drawn all or
    // none over the band's flat fallback fill.
    const bandAsset = `theme:${theme.name}/band`;

    if (band !== null && theme.drawn) {
        used.add(bandAsset);
    }

    const bandDocs = band === null || !theme.drawn || failed.has(bandAsset) ? null : Object.freeze({ asset: bandAsset, theme: theme.name, docs: bandDocuments(band) });
    const slab = band === null || extent === null ? null : Object.freeze({
        x: band.x,
        y: extent.y + extent.height,
        w: band.w,
        h: SLAB_H,
    });

    // ── The § 6.2 forms this render draws ──────────────────────────────────────────────────────
    const anchors = new Map(desks.map((desk) => [desk.key, anchorOf(desk)]));
    // The lattice's cell: the smallest tile edge over the floor's grids, the hallway's included (walk note item 3).
    const sizes = extents.filter((e) => e !== null).flatMap((e) => [e.cell.w, e.cell.h]);
    const walking = walkRouting({
        key: latticeKey(frame, input, grids, theme.kinds),
        extent: extent === null ? null : { x: extent.x, y: extent.y, width: extent.width, height: extent.height },
        cell: sizes.length === 0 ? null : Math.min(...sizes),
        obstacles,
        desks,
        draw: input.draw ?? null,
        character: input.character,
    });
    // card#12705: the spaced spots walkers wait at by the elevator (walk note item 9) — on the seat walker's lattice, whose
    // body is the widest, so a spot open to it is open to an intern — built on the holder's first ask, never otherwise.
    // card#12793: none in the lane in front of the doors, the threshold included (`elevatorLane()`).
    const lane = elevatorLane(band, input.character);
    let spots = null;
    const queueSpot = (k) => {
        const door = threshold(band);
        const grid = door === null ? null : walking.lattice;

        if (grid === null) {
            return null;
        }

        // card#12747: no spot within the spacing of where a departure presses a call plate.
        spots ??= spotsNear(grid, door, queueSpacing(input.character), ['main', 'low'].map((plate) => callPoint(band, input.character, plate).at),
            (p) => inLane(lane, p));

        return spots(k);
    };
    const effects = buildEffects(input.effects ?? [], frame, anchors, input.previous ?? new Map(), extent, band, input.reduce === true, input.character, box, walking, {
        desks: new Map(desks.map((d) => [d.key, d])),
        // card#12450: the intern walks the holder carries into this render, and each intern's laptop opacity there
        // (`floor/in-flight.js`) — what a turn-round turns from and a departure fades from.
        in_flight: input.interns_in_flight ?? new Map(),
        laptop_at: input.laptop_at ?? (() => null),
        // card#12749: the snack trips in flight going into this render, walker key → `{ effect, elapsed_ms }` — where an A2
        // or an A10 that lands mid-trip walks from (§ 6.6 item 5).
        trips: input.trips_in_flight ?? new Map(),
        // card#12466: the seats' A1 and A2 walks in flight going into this render, seat key → `{ effect, elapsed_ms }` — what
        // a seat's turn-round turns from (§ 6.2's walk note item 6a).
        walks: input.walks_in_flight ?? new Map(),
    });
    const snack = snackCorner(snackTables, desks, models, anchors, walking, input, box);
    // card#12786: the restroom door, beside the corner whose walkers and spot 0s it reads.
    const restroom = restroomDoor(restroomDoors, snack, walking, input, box);

    // § 9 F14: every asset the scene asked to be drawn that the painter reported failed, and every
    // tileset that could not be fetched or read.
    const failedAssets = [...new Set([...[...used].filter((id) => failed.has(id)), ...tilesetFailures])].sort();

    const all = [
        ...(band === null ? [] : [{ x: band.x, y: band.y, w: band.w, h: band.h }]),
        ...(extent === null ? [] : [{ x: extent.x, y: extent.y, w: extent.width, h: extent.height }]),
        ...(slab === null ? [] : [slab]),
        ...desks.map((desk) => desk.box),
        ...(strip === null ? [] : [strip]),
    ];

    return Object.freeze({
        extent: union(all),
        band,
        slab,
        band_docs: bandDocs,
        planes: Object.freeze(planes),
        rugs: Object.freeze(rugs),
        scenery: Object.freeze(scenery),
        walls: Object.freeze(walls),
        // The sunlight the windows throw on the floor by day (`window-light.js`), each patch on its plane.
        daylight: Object.freeze(daylight(band, planes, walls)),
        desks: Object.freeze(desks),
        strip,
        effects,
        decorative: Object.freeze(decorative),
        notices: Object.freeze(notices),
        theme: theme.resolved,
        failed: Object.freeze(failedAssets),
        art_failed: failedAssets.length > 0,
        // Where each desk's travellers and walks meet it — what the NEXT render's walks start from.
        anchors: Object.freeze(Object.fromEntries(anchors)),
        // card#12450: each desk's interns' slot feet, in slot order — what an intern's walk is routed to and from, and the
        // anchor the holder's item 17 compares a walk in flight against.
        slot_feet: Object.freeze(Object.fromEntries(desks.map((d) => [d.key,
            Object.freeze(stoolSlots(box, input.character).map((_, slot) => slotFoot(d, slot, box, input.character)))]))),
        // What the walkable model reads, fingerprinted — every render's, so the holder can cancel a walk routed on another.
        lattice_key: walking.key,
        // card#12705: spot `k` by the elevator, `{at, path}` (`spotsNear()`'s), or `null` past the last the floor holds — what the holder
        // (`floor/in-flight.js`) stands each waiting departure at. A function, so a render that queues nobody builds none.
        queue_spot: queueSpot,
        // card#12793: § 12's *Elevator lane* (`elevatorLane()`), `null` with no band — what the holder releases the first
        // boarder of a rider's opening against: once every rider has stepped out of it.
        lane,
        // card#12749: the snack corner — its tables, every walker this scene could send to one, and the trip a walker
        // takes (`snackCorner()`); the holder (`floor/in-flight.js`) decides when, and keeps each trip it starts.
        snack,
        // card#12786: the restroom — its doors, each with its threshold, and the visit a walker takes (`restroomDoor()`);
        // the holder decides when, keeps each visit, and keeps each door's leaf and field.
        restroom,
        loop_fps: LOOP_FPS,
    });
}

/**
 * Where a desk's box stands in its slot: the slot's bottom-left — the floor line its author drew — so a slot at least
 * the box's size holds it, and an undersized one's desk is drawn at native size from that anchor, past the slot's
 * edge (F21). Exported for the route probe, which places the shipped default's desks by the same rule.
 */
export function slotOrigin(slot, box) {
    return { x: slot.x, y: slot.y + slot.h - box.height };
}

/** How much of the side table counts as standing on the 2-D floor's rug, px from its left edge: with the rug's own margin it
 *  ends under the couch's last arm, short of the plant beside it. */
const RUG_COUCH_W = 144;

/**
 * WHERE A DESK's RUG LIES ON THE 2-D FLOOR (§ 10.6's rug row): round its desk's art and its front couch (`rugAround()`) —
 * always inside the furniture box — or `null` for a desk with none: a placeholder, which draws no furniture; a desk on the
 * overflow bench, which stands on no floor; and a desk whose box is not its own floor, so no rug runs under a wall or meets
 * another — drawn past an undersized slot, over another slot's desk (F21), or with a `wall` cell in it (an authored map's).
 * Exported for the rug's probe.
 */
export function rugRect(desk, desks, walls) {
    const { box, slot_rect: slot } = desk;
    const shares = (r) => r.x < box.x + box.w && box.x < r.x + r.w && r.y < box.y + box.h && box.y < r.y + r.h;

    if (desk.placeholder || slot === null || slot.w < box.w || slot.h < box.h
        || desks.some((d) => d !== desk && shares(d.box)) || walls.some((w) => shares({ x: w.x, y: w.y, w: w.size, h: w.size }))) {
        return null;
    }

    const [sprite, table] = ['desk-sprite', 'side-table'].map((kind) => desk.elements.find((e) => e.kind === kind));

    return rugAround([sprite, { ...sprite, w: table.x + RUG_COUCH_W - sprite.x }]);
}

/**
 * WHERE A DESK's CHARACTER's DRAWN HEAD IS (§ 5.1, the seat's ruling of 2026-10-27 on card#12444: the thought trail reaches
 * each character's drawn head): its topmost ink, in the tree's frame units under the character rect's top — the tree's
 * `crestTop()` for the seat's key, its delivered species and its pose, which the page hands the scene as `crest` once the
 * tree has loaded — and what its bubble must leave uncovered, the tree's `headClear()` (card#12446), handed as
 * `headClear`. With no tree, no drawn character, or a species the tree does not hold (§ 9 F14, which the painter draws
 * as the placeholder), `{ crest: 0, clear: null }`: the rect's top, the line the tallest crest reaches, and a bubble set
 * as high as any seat's (`bubbleSeat()`).
 */
function headOf(model, elements, ctx) {
    const character = elements.find((e) => e.kind === 'character');
    const none = { crest: 0, clear: null };

    if (character === undefined || typeof ctx.crest !== 'function' || typeof ctx.headClear !== 'function' || typeof character.species !== 'string') {
        return none;
    }

    const at = { pose: character.pose, glyph: character.glyph, species: character.species, clear: character.clear };

    try {
        return { crest: ctx.crest(model.seat_id, at), clear: ctx.headClear(model.seat_id, at) };
    } catch {
        return none;
    }
}

/**
 * One desk placed at `at`: its box, its elements in scene coordinates, and their union. Exported for
 * the desk leaf guard (`TheNewDeskKeepsEveryLeafTest`), which reads a desk as the painter is handed it.
 */
export function placeDesk(model, key, installId, slot, at, ctx, extra) {
    const { elements, bubble } = deskLayout(model, ctx);
    const head = headOf(model, elements, ctx);
    const seat = bubbleSeat(ctx.box, ctx.character, head.clear, head.crest);
    // A character's or an intern's overdraw (§ 10.4's frame contract) moves with its element; a sleeper's clear rects are frame units and do not.
    const moved = elements.map((e) => Object.freeze({
        ...e,
        x: at.x + e.x,
        y: at.y + e.y,
        ...(e.overdraw === undefined ? {} : { overdraw: Object.freeze({ ...e.overdraw, x: at.x + e.overdraw.x, y: at.y + e.overdraw.y }) }),
    }));

    return {
        key,
        install_id: installId,
        seat_id: model.seat_id,
        ...extra,
        slot_rect: slot === null ? null : Object.freeze(slot),
        box: Object.freeze({ x: at.x, y: at.y, w: ctx.box.width, h: ctx.box.height }),
        // The desk's DEPTH KEY (§ 6.2's walk note item 9, § 12's *Depth key*): its furniture foot line — the line the
        // side table and the interns stand on — which a walker's feet are compared with to stack it in front or behind.
        depth_y: at.y + (({ y, h }) => y + h)(deskRects(ctx.box, ctx.character)['desk-sprite']),
        // FLOOR.md § 10.6: where the bubble, the coordination birds and the walks meet this desk — its sitter's
        // centre line, through the one primitive (`characterCentre()`), and the height the birds and the walks
        // meet it at, the desk's own mid-height, below every facts plate (`deskAnchor()`, card#11468).
        anchor_x: at.x + characterCentre(ctx.box, ctx.character),
        anchor_y: at.y + deskAnchor(ctx.box, ctx.character).y,
        // Which way its interns' seats face (`SEAT_FACING`): what the router steps a seat's front along, and the 3-D floor
        // turns its couches and interns to.
        seat_facing: SEAT_FACING,
        // § 5.1: where the bubble is set on its character and where its thought trail starts, in scene coordinates —
        // drawn only with a bubble (`bubbleSeat()`: as low as the face and the pose's mark allow, card#12446).
        bubble_bottom: at.y + seat.bottom,
        trail_foot: Object.freeze({ x: at.x + trailFoot(ctx.box, ctx.character).x, y: at.y + seat.foot }),
        placeholder: ctx.placeholder,
        elements: Object.freeze(moved),
        furniture: Object.freeze(union(moved)),
        held: model.held,
        // § 6.2 A23 (card#12448): the side table's held rendering, beside the desk's own.
        interns_held: model.interns_held,
        lighting: model.lighting,
        bubble_model: bubble,
        bubble: null,
    };
}

/**
 * § 5.1 rules 4 and 5: each bubble's headline wrapped to the lines its slots leave it (`headlineLines()`, at most
 * `BUBBLE_TITLE_LINES`) through the one wrap and each line under it cut through the one primitive, at most
 * `BUBBLE_MAX_W` wide, its box sized from the MEASURED lines, and overlapping bubbles parted by `desk/task-bubble.js`'s own pass over the base rects. THE BASE RECT IS SET ON ITS CHARACTER (the
 * operator's ruling of 2026-10-27 on card#12444, *"anchor the bubble to the character"*), as low as its face and its
 * pose's mark allow (card#12446, `bubbleSeat()`), and the trail drawn from where `bubbleSeat()` starts it up to wherever
 * the bubble ends (`trailCircles()`). A bubble no wider than the art column never reaches the facts plate, and
 * `leastBoxHeight()` keeps the tallest inside the box. Exported, with `placeDesk()`, for the desk leaf guard.
 */
export function placeBubbles(desks, measure, W, delivered) {
    const inner = Math.min(W, BUBBLE_MAX_W) - 2 * BUBBLE_PAD;
    const wanted = [];
    // ⛔ HANDED OVER IN THE ORDER THE CLIENT HOLDS THE SEATS, which is the order they were DELIVERED
    // — deliberately not an order this module fixes, because rule 5's determinism is
    // `bubbleLayout()`'s own sort and must not rest on a caller that happened to sort first
    // (AT-D3-20's sixth RED plants exactly that sort away).
    const order = new Map(delivered.map((key, i) => [key, i]));
    const byDelivery = [...desks].sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));

    for (const desk of byDelivery) {
        const b = desk.bubble_model;

        delete desk.bubble_model;

        if (b === null || b === undefined) {
            continue;
        }

        const under = linesUnder(b).map((line) => fit(line, inner, measure));
        const title = wrap(b.text, inner, measure, 'fact', headlineLines(under.length, BUBBLE_TITLE_LINES));
        const w = Math.max(title.w, ...under.map((line) => line.w)) + 2 * BUBBLE_PAD;
        const h = title.h + under.length * LINE + 2 * BUBBLE_PAD;
        // Above the character's column, kept inside the box: the anchor is the character's centre
        // line, moved only as far as the bubble's own width needs to stay within the box.
        const centre = Math.min(Math.max(desk.anchor_x, desk.box.x + w / 2), desk.box.x + W - w / 2);

        wanted.push({
            install_id: desk.install_id,
            seat_id: desk.seat_id,
            text: title.text,
            anchor: { x: centre, y: desk.bubble_bottom },
            title,
            under,
            size: { w, h },
            truncated: b.truncated || title.truncated,
        });
    }

    const placed = bubbleLayout(wanted, (text, bubble) => bubble.size);
    const bySeat = new Map(placed.map((rect) => [keyOf(rect), rect]));

    for (const desk of desks) {
        // The trail is the bubble's: a desk with no bubble draws none, and keeps no copy of where it would start.
        const foot = desk.trail_foot;

        delete desk.trail_foot;
        delete desk.bubble_bottom;

        const want = wanted.find((b) => keyOf(b) === keyOf(desk));

        if (want === undefined) {
            continue;
        }

        const rect = bySeat.get(keyOf(desk));

        desk.bubble = Object.freeze({
            x: rect.x,
            y: rect.y,
            w: rect.w,
            h: rect.h,
            lifted: rect.lifted,
            text: want.title.text,
            text_w: want.title.w,
            // The headline's lines, top first, each as measured; the lines under it follow the last, one line each.
            lines: Object.freeze(want.title.lines.map((l) => Object.freeze({ ...l }))),
            truncated: want.truncated,
            under: Object.freeze(want.under.map((line) => line.text)),
            // § 5.1 (card#11468): the cloud round the measured rect, and the trail of growing circles from just
            // above the creature to the cloud, on the anchor's line — to the bubble where it was set, parted or not.
            cloud: cloudOutline(rect),
            trail: trailCircles(foot.x, foot.y, rect.y + rect.h),
        });
    }

    for (const desk of desks) {
        Object.freeze(desk);
    }
}

/**
 * WHAT A TILE IS, TO THE FLOOR — its KIND and its cell's size, and nothing about its image (FLOOR.md § 10.6
 * item 6: the floor draws a placed tile by its kind in the floor's theme and never draws the tile's image).
 * Tiles of one look are one kind at one size, so `tileRegions()` joins them on it into the runs a plane
 * document draws.
 */
export function tileLook(t) {
    return Object.freeze({ kind: t.kind, w: t.w, h: t.h });
}

/**
 * The tiles of one grid as REGIONS — THE SCENE's ONE REGION PASS (§ 10.6 item 6): a region is one tile and
 * every tile of the same look (`tileLook()`) joined to it edge to edge on its lattice — its copies at
 * `x + c·w`, `y + r·h`. Every tile is in exactly one region; a tile with no neighbour of its look is a region
 * of one. `rects` is the region's area, row by row: each run of copies side by side in a row is one rect,
 * and the rects never overlap. A grid's `wall` and `accent` cells reach its plane document as these rects.
 *
 * ⛔ WHY ONE AREA AND NOT ITS CELLS: a run drawn cell by cell has an edge of its own at every cell, and where
 * that edge lands on a fractional device pixel the pair leaves a hairline of whatever is under them (a dotted
 * ladder down a wall). The plane document draws a run as one shape, so its cells meet at no edge of their own.
 *
 * ⛔ A NEIGHBOUR IS FOUND BY ITS PLACE TO 1/1024 px, NEVER BY ITS EXACT COORDINATES. `mapTiles()` places a
 * cell at `origin + offsets + col·w`, and a group or tileset offset such as 0.1 or 1/3 makes that differ in
 * its last bits from the `x + w` the lookup computes, so an exact match misses identical neighbours. A dyadic
 * coordinate of ten fractional bits or fewer is exact at that quantum, and one of up to six decimal places
 * (or a third) lies at least 10⁻⁶ of a quantum from a rounding edge, where a sum's drift on a floor-sized
 * coordinate is orders of magnitude smaller. Inside a region a copy's place is its whole-number column and
 * row on the region's lattice, so `rects` are on that lattice exactly.
 *
 * ⛔ THE DRAW ORDER IS KEPT WHERE IT IS VISIBLE. A region is drawn where its first tile was, which moves
 * its later copies earlier; that is only allowed past tiles they do not overlap. A copy that would move
 * past a tile it overlaps — so that tile would now be drawn over a copy it used to be under — is held out
 * of the region and starts one of its own at its own place, and the regions are found again until the
 * order holds for every copy.
 *
 * @param {list<object>} tiles one pass's tiles, in draw order (`mapTiles()`'s cells)
 * @returns {list<{look: object, x: number, y: number, rects: list<{x: number, y: number, w: number, h: number}>}>}
 *          in draw order; `look` is the region's (`tileLook()`), and `x`, `y` its first tile's place — the
 *          origin of its lattice
 */
export function tileRegions(tiles) {
    const spot = (x, y) => `${Math.round(x * 1024)},${Math.round(y * 1024)}`;

    // Each look by a small number, so a place is looked up by a short key.
    const kinds = new Map();
    const looks = [];
    const keys = tiles.map((t) => {
        const look = tileLook(t);
        const kind = JSON.stringify(look);

        if (!kinds.has(kind)) {
            kinds.set(kind, kinds.size);
            looks.push(look);
        }

        return kinds.get(kind);
    });
    const at = new Map();

    tiles.forEach((t, i) => {
        const k = `${keys[i]}@${spot(t.x, t.y)}`;

        // Two identical tiles at one place (two layers) stay apart: the later one is a region of its own.
        if (!at.has(k)) {
            at.set(k, i);
        }
    });

    const heldOut = new Set();
    const regionOf = new Array(tiles.length);
    let regions;

    for (;;) {
        regionOf.fill(-1);
        regions = [];

        tiles.forEach((t, first) => {
            if (regionOf[first] !== -1) {
                return;
            }

            const { w, h } = looks[keys[first]];
            const id = regions.length;
            const members = [first];
            const cells = [[0, 0]];

            regionOf[first] = id;

            // Every tile of its look reachable edge to edge — a held-out tile joins no region but its own.
            for (let m = 0; m < members.length && !heldOut.has(first); m++) {
                const here = tiles[members[m]];

                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const i = at.get(`${keys[first]}@${spot(here.x + dx * w, here.y + dy * h)}`);

                    // Later than `first` (an earlier tile is already in a region), and never `first` itself —
                    // which a tile of no width or height would otherwise find at every step.
                    if (i !== undefined && i > first && regionOf[i] === -1 && !heldOut.has(i)) {
                        regionOf[i] = id;
                        members.push(i);
                        cells.push([cells[m][0] + dx, cells[m][1] + dy]);
                    }
                }
            }

            regions.push({ first, members, cells });
        });

        const late = misordered(tiles, regions, regionOf);

        if (late.length === 0) {
            break;
        }

        for (const m of late) {
            heldOut.add(m);
        }
    }

    return regions.map(({ first, cells }) => {
        const look = looks[keys[first]];
        const { x, y } = tiles[first];
        const runs = [];

        // Row by row, each run of whole-number columns side by side one rect.
        for (const [c, r] of [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
            const last = runs[runs.length - 1];

            if (last !== undefined && last.r === r && last.c + last.n === c) {
                last.n += 1;
            } else {
                runs.push({ c, r, n: 1 });
            }
        }

        const rects = runs.map(({ c, r, n }) => Object.freeze({ x: x + c * look.w, y: y + r * look.h, w: n * look.w, h: look.h }));

        return Object.freeze({ look, x, y, rects: Object.freeze(rects) });
    });
}

/**
 * The copies a region draws too early: a member `m` of region `R` is now drawn at `R`'s first tile, so
 * every tile between the two in the old order that `m` overlaps must still be drawn before it — in a
 * region that starts before `R` does. Each such member is returned, to be held out of `R`.
 */
function misordered(tiles, regions, regionOf) {
    const CELL = 64;
    const span = (t) => [Math.floor(t.x / CELL), Math.floor((t.x + t.w) / CELL), Math.floor(t.y / CELL), Math.floor((t.y + t.h) / CELL)];
    const grid = new Map();

    tiles.forEach((t, i) => {
        const [x0, x1, y0, y1] = span(t);

        for (let gx = x0; gx <= x1; gx++) {
            for (let gy = y0; gy <= y1; gy++) {
                const k = `${gx},${gy}`;

                if (!grid.has(k)) {
                    grid.set(k, []);
                }

                grid.get(k).push(i);
            }
        }
    });

    const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const late = [];

    regions.forEach(({ first, members }, r) => {
        for (const m of members) {
            const [x0, x1, y0, y1] = span(tiles[m]);
            let crossed = false;

            for (let gx = x0; gx <= x1 && !crossed; gx++) {
                for (let gy = y0; gy <= y1 && !crossed; gy++) {
                    crossed = (grid.get(`${gx},${gy}`) ?? []).some((a) => a > first && a < m && regionOf[a] !== r
                        && regions[regionOf[a]].first > first && overlap(tiles[a], tiles[m]));
                }
            }

            if (crossed) {
                late.push(m);
            }
        }
    });

    return late;
}

/**
 * § 9 F21 for one room, from the map alone: its `desks` objects pairwise on step 7's half-open
 * footprint test (`floor/floor-layout.js`'s own, F18's), and each against the furniture box.
 */
function f21(installId, objects, seatAt, box, models) {
    const seat = (index) => {
        const key = seatAt.get(index);

        return key === undefined ? null : (models[key]?.seat_id ?? null);
    };
    const rect = (o) => ({ x: o.x, y: o.y, width: o.width, height: o.height });
    const notices = [];

    for (let i = 0; i < objects.length; i++) {
        for (let j = i + 1; j < objects.length; j++) {
            if (footprintsIntersect(rect(objects[i]), rect(objects[j]))) {
                notices.push(intersectNotice(objects[i].id, objects[j].id, installId, [seat(i), seat(j)]));
            }
        }
    }

    objects.forEach((o, i) => {
        if (o.width < box.width || o.height < box.height) {
            notices.push(undersizedNotice(o.id, installId, [seat(i)]));
        }
    });

    return notices;
}

/**
 * § 4.2's back wall over one span (`floor-layout.js`'s `backWallBand()`): the wall, its skirting, the
 * two-door elevator and the wall clock in the reserved zone, and the windows past it. Its height is
 * this layer's; its span is the frame's, widened to the reserved zone where the floor is narrower.
 *
 * ⛔ AT REST NOTHING ON THE BAND MEETS THE CLOCK's FACE (AT-D3-20's clock clause): the elevator ends left
 * of it and every window, sill included, starts right of the zone. `Tests\Feature\Floor\TheFloorDrawsItsFrameTest`
 * sweeps every width from 1 px.
 *
 * @param {{x: number, y: number, width: number}} span where the band stands: its left, the slab's top, its width
 * @param {object|null} room `roomTick()`'s value — the clock's hands and the windows' sky — or `null`
 */
export function backWall(span, room) {
    const w = Math.max(span.width, ZONE_W);
    const y = span.y - BAND_H;
    const floor = span.y;
    const windows = [];
    const remaining = w - ZONE_W - WINDOW.margin;
    const n = remaining < WINDOW.min_w + WINDOW.gap ? 0 : Math.max(1, Math.floor(remaining / WINDOW.pitch));

    for (let i = 0; i < n; i++) {
        const cell = remaining / n;
        // At least `min_w`: the threshold above holds one minimum window and its gap in a cell.
        const ww = Math.min(WINDOW.w, cell - WINDOW.gap);
        const x = span.x + ZONE_W + cell * (i + 0.5) - ww / 2;
        const top = y + WINDOW.dy;

        windows.push(Object.freeze({
            x,
            y: top,
            w: ww,
            h: WINDOW.h,
            sky: room?.sky ?? null,
            // The rect the floor's theme draws the window's frame, mullions, curtains, rod and sill in (§ 10.6
            // item 2): the glazing grown by the surround margin. The glazing itself is the painter's (A17).
            surround: Object.freeze({
                x: x - SURROUND.side,
                y: top - SURROUND.above,
                w: ww + 2 * SURROUND.side,
                h: WINDOW.h + SURROUND.above + SURROUND.below,
            }),
        }));
    }

    const lift = { x: span.x + ELEVATOR.dx, y: floor - ELEVATOR.h, w: ELEVATOR.w, h: ELEVATOR.h };
    const frameRect = { x: lift.x - ELEVATOR.frame, y: lift.y - ELEVATOR.header, w: lift.w + 2 * ELEVATOR.frame, h: lift.h + ELEVATOR.header };
    // card#12747: the call plates in scene px, from the surround's top-left (`CALL_PLATES`).
    const plate = (r) => Object.freeze({ x: frameRect.x + r.x, y: frameRect.y + r.y, w: r.w, h: r.h });

    return Object.freeze({
        x: span.x,
        y,
        w,
        h: BAND_H,
        // The reserved zone the elevator and the clock hang in — no window enters it.
        zone: Object.freeze({ x: span.x, y, w: ZONE_W, h: BAND_H }),
        // The two-door elevator: its two leaves (the painter's, in the building's door colours), its frame,
        // and the surround the floor's theme draws the frame, the header plate, the lamp, the recess and the
        // call buttons in — the frame grown 18 px to the right (§ 10.6 item 2).
        elevator: Object.freeze({
            ...lift,
            frame: Object.freeze(frameRect),
            surround: Object.freeze({ ...frameRect, w: frameRect.w + SURROUND.elevator_reach }),
            seam: thresholdOf(span).x,
            // card#12747: the two call plates the theme draws in the surround — `main` at a seat's reach, `low` an intern's.
            calls: Object.freeze({ main: plate(CALL_PLATES.main), low: plate(CALL_PLATES.low) }),
        }),
        // § 6.5: a room with no value is drawn as having none — `set: false`, never a plausible time.
        // Hung in the zone right of the elevator, raised to the band's top (card#12241).
        clock: Object.freeze({
            x: span.x + CLOCK.dx,
            y: y + CLOCK.dy,
            w: CLOCK.size,
            h: CLOCK.size,
            set: room !== null,
            hour_angle_deg: room?.hour_angle_deg ?? null,
            minute_angle_deg: room?.minute_angle_deg ?? null,
            text: room?.text ?? null,
            label: room?.label ?? null,
        }),
        portal: birdPortal(span.x, y, room?.sky ?? null),
        windows: Object.freeze(windows),
    });
}

/**
 * The birdhouse's geometry, band-relative to `left` and the band's top `top` (card#12241's measured layout):
 * its centre `c` is 22 px right of the roof's left edge, the roof's left edge `PORTAL.gap` px right of the
 * clock face; `c.y` is 28 px under the clock's top, so the roof's 28 px gable peaks level with it. The MOUTH
 * is the hole's centre — where a portal bird enters and leaves (COORD-STORE.md § 6.1), hopping between it and the
 * `perch` under it (card#12445). `sky` is the room's sky phase, `null` when the room has no value (§ 6.5).
 */
function birdPortal(left, top, sky) {
    const cx = left + CLOCK.dx + CLOCK.size + PORTAL.gap + PORTAL.roof_w / 2;
    const cy = top + CLOCK.dy + 28;

    return Object.freeze({
        x: cx,
        y: cy,
        roof: Object.freeze({ x: cx - PORTAL.roof_w / 2, w: PORTAL.roof_w, peak_y: cy - 28, eave_y: cy - 12 }),
        body: Object.freeze({ x: cx - PORTAL.body / 2, y: cy - 12, w: PORTAL.body, h: PORTAL.body }),
        bracket: Object.freeze({ x: cx - PORTAL.bracket_w / 2, y: cy + 22, w: PORTAL.bracket_w, h: PORTAL.bracket_h }),
        mouth: Object.freeze({ x: cx, y: cy + 2, r: PORTAL.hole_r }),
        // The peg perch under the hole, seen end-on: from the wall (`top`) to its tip nearest the viewer (`tip`), where a
        // portal bird stands (card#12445, `bird.js`'s `perchPoint()`).
        perch: Object.freeze({ x: cx, top: cy + 2 + PORTAL.hole_r + 3, tip: cy + 2 + PORTAL.hole_r + 8 }),
        // The hole shows the windows' own sky (A17's value), so the portal never shows a second time of day.
        sky,
    });
}

/**
 * One bird's flight from `from` to `to` carrying an envelope — A19's traveller and both halves of A22's
 * portal bird share it, so the two forms cannot drift apart. `rest` is how many frames the envelope rests
 * where the bird set it down (none when it flies into the birdhouse). With no motion it is the still
 * envelope at `to`, shown for the moving form's own duration (§ 6.2's reduced cells).
 *
 * card#12445: `portal` — `{ ledge, hole, leg }` for A22's bird, `null` for A19's — puts the bird on the birdhouse's
 * perch for § 12's *Ledge dwell* and hops it between the perch and the hole: going out it flies to the perch, stands,
 * and hops in (flight → dwell → hop); coming in it hops out onto the perch, stands, and flies (hop → dwell → flight).
 * `perch` carries each part's first frame from the effect's start, so the painter draws the timeline and decides
 * none of it; `span_frames` is the whole moving form. `wait_frames` is the in-flight holder's — the frames the bird
 * waits for the ledge another bird holds (`EffectsInFlight`) — and every part starts that much later.
 */
function travel(base, from, to, moving, rest, portal = null) {
    const flight = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / ENVELOPE_PX_PER_FRAME));
    const out = portal?.leg === 'departure';
    const perch = portal === null ? null : Object.freeze({
        point: portal.ledge,
        hole: portal.hole,
        hop: out ? 'in' : 'out',
        dwell_start: out ? flight : HOLE_HOP_FRAMES,
        dwell_frames: LEDGE_DWELL_FRAMES,
        hop_start: out ? flight + LEDGE_DWELL_FRAMES : 0,
        hop_frames: HOLE_HOP_FRAMES,
    });
    const atPerch = perch === null ? 0 : LEDGE_DWELL_FRAMES + HOLE_HOP_FRAMES;

    return Object.freeze({
        ...base,
        from,
        to,
        // The operator's QA ruling (card#7341 scope addition 3): the traveller faces its direction of
        // travel — card#12241's bird flips to it.
        heading_deg: Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI,
        frames: moving ? flight : 0,
        flight_start: moving && portal !== null && !out ? atPerch : 0,
        rest_frames: moving ? rest : 0,
        perch: moving ? perch : null,
        wait_frames: 0,
        span_frames: moving ? flight + rest + atPerch : 0,
        // The reduced form is transient too: shown for the moving form's own duration.
        still_frames: moving ? 0 : flight + rest + atPerch,
    });
}

/**
 * ONE A24 ROW's FADES (§ 8's *Working and idle interns*; card#12451): for each intern of the delta present on both sides
 * whose `activity_state` changed, its laptop's fade over § 12's *Laptop fade* — from the opacity it has reached (a fade
 * interrupted by the opposite flip reverses from there, never from 0) to 1 for `working` and 0 for `idle`. An intern
 * whose arrival is still in flight is the arrival's to draw: its `seat` leg reads the held state at each paint. Reduced
 * motion and a row drawn without motion draw no fade: the laptop is simply present or absent on the applying render.
 */
function laptopFades(row, base, frame, interns, moving) {
    const seat = keyOf(row);
    const flip = (frame.desks.flips ?? []).find((f) => f.key === seat && f.cause === row.cause) ?? null;
    const opacity = (state) => (state === 'working' ? 1 : 0);
    const out = [];

    for (const call of flip?.calls ?? []) {
        const key = `${seat}~${call.call_id}`;

        // An intern whose arrival is still in flight is the arrival's to draw: its `seat` leg reads the held state. One on
        // a snack trip is the trip's (card#12749): it has no laptop with it, and a recall's walk home sits it down to work.
        if (interns.in_flight.has(key) || interns.trips.has(key)) {
            continue;
        }

        const from = interns.laptop_at(key) ?? opacity(call.from);
        const to = opacity(call.to);

        out.push(Object.freeze({
            ...base,
            call_id: call.call_id,
            intern_key: key,
            from,
            to,
            frames: moving && from !== to ? LAPTOP_FADE : 0,
        }));
    }

    return out;
}

/**
 * Every § 6.2 edge row this render WROTE, as the frames to draw — at § 12's loop rate, from where
 * the fact happened to where it ends. Rows are the animation set's; nothing here fires one.
 */
function buildEffects(rows, frame, anchors, previous, extent, band, reduce, character, box, walking, interns) {
    const interval = 1000 / LOOP_FPS;
    const effects = [];
    const seen = new Set();
    // card#12450: the interns this render's A10 rows gained, by intern key → index into `effects`, so a loss in the same
    // render redraws that arrival as item 19's cab-leg blink rather than drawing nothing.
    const arrivedHere = new Map();
    // card#12451: each intern's A24 fades in this render, folded to ONE from the first's start to the last's end (item 19).
    const fadedHere = new Map();

    for (const row of rows) {
        if (row.class !== 'edge') {
            continue;
        }

        const id = row.animation_id;
        const motion = row.motion === true;
        const key = row.seat_id === null ? null : keyOf(row);
        const base = {
            animation_id: id,
            cause: row.cause,
            install_id: row.install_id,
            seat_id: row.seat_id,
            ...form(id, !motion || reduce),
            frame_interval_ms: interval,
        };

        if (id === 'A19' || id === 'A20') {
            // One drawing per post: A19 is logged once per destination and drawn as that many
            // envelopes; A20 is one ring.
            const tag = `${id} ${row.install_id} ${row.cause}`;

            if (seen.has(tag)) {
                continue;
            }

            seen.add(tag);

            // An install-scope post is its room's; a fleet-scope one (card#12239) is the floor's. Either arm's ends
            // are `keyOf()` keys, which `anchors` is keyed by; a fleet round's travellers are the destinations drawn here.
            const local = frame.coord?.[row.install_id]?.rounds.find((r) => r.post_ref === row.cause) ?? null;
            const fleet = local === null ? (frame.coord_fleet?.rounds.find((r) => r.post_ref === row.cause) ?? null) : null;
            const round = local ?? fleet;
            const origin = round?.origin.agent?.resolved ? anchors.get(round.origin.agent.seat_id) ?? null : null;
            const destinations = round === null ? [] : fleet === null ? round.targets.desks.map((d) => d.seat_id) : round.travellers;

            if (id === 'A19' && round !== null && origin !== null) {
                for (const target of destinations) {
                    const to = anchors.get(target) ?? null;

                    if (to === null) {
                        continue;
                    }

                    effects.push(travel(base, origin, to, motion && !reduce, ARRIVAL_REST_FRAMES));
                }
            }

            if (id === 'A20' && origin !== null && extent !== null) {
                // The operator's QA ruling: the ring spans the whole floor BEFORE it fades — reach
                // first, fade after, never dissipating mid-office. Its reach is the floor's farthest
                // corner from the origin desk.
                const reach = Math.max(...[
                    [extent.x, extent.y],
                    [extent.x + extent.width, extent.y],
                    [extent.x, extent.y + extent.height],
                    [extent.x + extent.width, extent.y + extent.height],
                ].map(([x, y]) => Math.hypot(x - origin.x, y - origin.y)));
                const reachFrames = Math.max(1, Math.ceil(reach / RING_PX_PER_FRAME));

                effects.push(Object.freeze({
                    ...base,
                    at: origin,
                    radius: reach,
                    reach_frames: motion && !reduce ? reachFrames : 0,
                    fade_frames: motion && !reduce ? RING_FADE_FRAMES : 0,
                    frames: motion && !reduce ? reachFrames + RING_FADE_FRAMES : 0,
                }));
            }

            continue;
        }

        if (id === 'A22') {
            // § 6.2 A22, the portal bird (COORD-STORE.md § 6.1 rule 4): the set logs one row for a post's
            // departure and one per arrival here, and the scene draws the post's whole crossing once —
            // the bird leaving its origin desk for THIS floor's birdhouse and going in, and a bird arriving
            // from it at each destination desk here, setting its envelope down. Nothing is drawn toward
            // another floor's birdhouse: the far floor draws its own half.
            const tag = `${id} ${row.cause}`;
            const round = frame.coord_fleet?.rounds.find((r) => r.post_ref === row.cause) ?? null;
            const mouth = band?.portal?.mouth ?? null;

            if (seen.has(tag) || round === null || mouth === null) {
                continue;
            }

            seen.add(tag);

            // card#12445: the bird flies to and from the birdhouse's perch, and hops between it and the hole.
            const ledge = perchPoint(band.portal.perch);
            const hole = Object.freeze({ x: mouth.x, y: mouth.y });
            const moving = motion && !reduce;

            if (round.portal.departure) {
                const from = anchors.get(round.origin.agent.seat_id) ?? null;

                if (from !== null) {
                    // It goes in: no envelope is left at the hole, so it has no rest.
                    effects.push(Object.freeze({ ...travel(base, from, ledge, moving, 0, { ledge, hole, leg: 'departure' }), leg: 'departure' }));
                }
            }

            for (const key of round.portal.arrivals) {
                const to = anchors.get(key) ?? null;

                if (to !== null) {
                    effects.push(Object.freeze({ ...travel(base, ledge, to, moving, ARRIVAL_REST_FRAMES, { ledge, hole, leg: 'arrival' }), leg: 'arrival' }));
                }
            }

            continue;
        }

        if (id === 'A14') {
            effects.push(Object.freeze({ ...base, target: 'strip', frames: motion ? 1 : 0 }));

            continue;
        }

        if (id === 'A17') {
            // Its form is the clock's hands and the windows' sky, which the band carries (`backWall()`), so it names no
            // point.
            effects.push(Object.freeze({ ...base, target: 'band', frames: motion ? 1 : 0 }));

            continue;
        }

        // A desk row: at the desk the row names — where it is now, and for a walk where it was.
        const now = key === null ? null : anchors.get(key) ?? null;
        const before = key === null ? null : previous.get(key) ?? null;

        if (id === 'A10') {
            for (const fx of internWalks(row, base, frame, interns, band, motion && !reduce, character, box, walking)) {
                const at = arrivedHere.get(fx.intern_key);

                if (fx.leg_kind === 'leave' && at !== undefined) {
                    // Item 19: gained and lost in one render — the doors open on the intern and close over it.
                    effects[at] = internBlink(effects[at], fx);
                    arrivedHere.delete(fx.intern_key);

                    continue;
                }

                if (fx.leg_kind === 'arrive') {
                    arrivedHere.set(fx.intern_key, effects.length);
                }

                effects.push(fx);
            }

            continue;
        }

        if (id === 'A24') {
            for (const fx of laptopFades(row, base, frame, interns, motion && !reduce)) {
                const held = fadedHere.get(fx.intern_key);

                if (held !== undefined) {
                    // Item 19: two flips the page applies in one render are one fade, from where the first began to where
                    // the second ends — none at all where it ends where it began.
                    effects[held] = Object.freeze({ ...effects[held], to: fx.to, frames: motion && !reduce && effects[held].from !== fx.to ? LAPTOP_FADE : 0, cause: fx.cause });

                    continue;
                }

                fadedHere.set(fx.intern_key, effects.length);
                effects.push(fx);
            }

            continue;
        }

        if (id === 'A1' || id === 'A2') {
            // card#12443: the walker wears the seat's delivered body, read off the desk model this render holds.
            const species = key === null ? null : frame.desks.desks[key]?.species ?? null;

            // card#12749: an A2 over a snack trip in flight starts where the trip has the character now — card#12786: or
            // over a restroom visit at the door, at the threshold once the leaf has opened (`tripStart()`).
            const trip = id === 'A2' && key !== null ? interns.trips.get(key) ?? null : null;
            // card#12466: the seat's opposite walk in flight going into this render — an A1 over a departure, an A2 over an
            // arrival — is turned round from where its walker is (§ 6.2's walk note item 6a).
            const flying = key === null ? null : interns.walks.get(key) ?? null;

            if (flying !== null && flying.effect.animation_id !== id && motion && !reduce && now !== null && band !== null) {
                effects.push(seatTurn({ ...base, species }, id, flying, now, threshold(band), callPoint(band, character, 'main'), character, box, walking));

                continue;
            }

            effects.push(walkEffect({ ...base, species }, id, now, threshold(band), callPoint(band, character, 'main'), motion && !reduce, character, box, walking,
                trip === null ? null : tripStart(trip)));

            continue;
        }

        if (id === 'A13' || id === 'A16') {
            const from = before ?? now;
            const to = id === 'A16' ? now : (from === null ? null : { x: from.x, y: (extent?.y ?? from.y) + (extent?.height ?? 0) });
            const length = from === null || to === null ? 0 : Math.hypot(to.x - from.x, to.y - from.y);

            effects.push(Object.freeze({
                ...base,
                from,
                to,
                frames: motion && !reduce ? Math.max(1, Math.ceil(length / WALK_PX_PER_FRAME)) : 0,
            }));

            continue;
        }

        effects.push(Object.freeze({
            ...base,
            at: now,
            frames: motion && !reduce && (ONE_FRAME.has(id) || id === 'A10') ? 1 : 0,
        }));
    }

    return Object.freeze(effects);
}
