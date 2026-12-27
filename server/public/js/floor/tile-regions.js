/**
 * THE FLOOR's ONE REGION PASS — `docs/design/FLOOR.md` § 10.6 item 6: a grid's `wall` and `accent` cells, joined into the
 * runs its plane document draws. `floor/scene.js`'s `buildScene()` runs it over `mapTiles()`'s cells, one kind at a time.
 *
 * ⛔ IT IMPORTS NOTHING, the scene included. `floor/scene.js` re-exports the names a caller of the scene reads.
 */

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
 * @param {list<object>} tiles one pass's tiles (`mapTiles()`'s cells)
 * @returns {list<{look: object, x: number, y: number, rects: list<{x: number, y: number, w: number, h: number}>}>}
 *          in the order of each region's first tile; `look` is the region's (`tileLook()`), and `x`, `y` its
 *          first tile's place — the origin of its lattice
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

    const joined = new Set();
    const regions = [];

    tiles.forEach((t, first) => {
        if (joined.has(first)) {
            return;
        }

        const { w, h } = looks[keys[first]];
        const members = [first];
        const cells = [[0, 0]];

        joined.add(first);

        // Every tile of its look reachable edge to edge.
        for (let m = 0; m < members.length; m++) {
            const here = tiles[members[m]];

            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const i = at.get(`${keys[first]}@${spot(here.x + dx * w, here.y + dy * h)}`);

                // Later than `first` (an earlier tile is already in a region), and never `first` itself —
                // which a tile of no width or height would otherwise find at every step.
                if (i !== undefined && i > first && !joined.has(i)) {
                    joined.add(i);
                    members.push(i);
                    cells.push([cells[m][0] + dx, cells[m][1] + dy]);
                }
            }
        }

        regions.push({ first, cells });
    });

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
