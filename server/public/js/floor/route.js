/**
 * THE PATH PRIMITIVE — `docs/design/FLOOR.md § 6.2`'s walk note items 3 and 9 (card#12194): where a walking
 * character may put its FEET, the route it takes between two points, where it is at any instant of its walk, and
 * the order the floor stacks walkers among the desks.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ PURE. No DOM, no clock, no `Map`/`Set` iteration order reaches a route: the same inputs give the same path on
 * every engine, every viewer and every reload. `floor/scene.js` builds the lattice and the routes (the painter
 * decides nothing, `scene.js`'s header), and the painter reads `pointAt()` and `floorStackOrder()` back.
 *
 * ⛔ THE LATTICE IS READ FROM THE MAP, NEVER FROM WHAT WAS DRAWN (walk note item 3). The FEET rule: a cell is
 * blocked iff its half-open rect meets a `wall` tile, a STANDING kind's tile image (the theme registry's kinds minus
 * the plane kinds), another desk's slot or drawn box, or lies outside the floor's extent. A tileset still pending
 * resolves no kind, so its cells are open until it arrives — and the lattice key (`scene.js`'s `latticeKey()`)
 * cancels every walk routed without it then. Other walkers are never obstacles.
 *
 * ⛔ A DESK's SEAT LEAVES ITS CHAIR SIDEWAYS ON ITS ANCHOR's ROW OR FROM BEHIND IT (walk note item 3, card#12513). A
 * desk declares its seat — the chair, its anchor — and the furniture the seat keeps off, the side table and the interns'
 * rows (`desk-layout.js`'s `seatSolid()`). The seat's walk may take the chair's column behind the anchor, where the desk
 * lays out nothing but that chair, and keeps its feet off that furniture; it is routed across it only where no tier
 * connects without (`route()`'s `furniture`), a desk walled in on every side but its side table's.
 *
 * ⛔ AN INTERN GETS ON AND OFF ITS COUCH FROM THE FRONT, AND THE FRONT IS THE SEAT's (walk note item 3, card#13033). A
 * desk declares its interns' seats — each stool's foot, its anchor, with the footprint of its row's couch and the way the
 * seat faces (`facing`, the unit step from the seat to the floor in front of it, one of the lattice's four straight
 * steps: `desk-layout.js`'s `SEAT_FACING`) — and
 * the furniture an intern keeps its feet off: every couch's footprint and the art column's pieces (`desk-layout.js`'s
 * `internSolid()`). Its own desk is open to an intern everywhere else, so it walks the aisle in front of its couches; its
 * seat is entered only from its FRONT CELL, the first lattice cell from the seat's own cell along its facing that its couch's
 * footprint does not meet: a route to or from a point on that step (the stool's foot, or a point between it and the front
 * cell, along the facing) runs to or from the front cell, and its `points` step straight between the seat and the front
 * cell (`route()`). No intern's route crosses another seat, a couch's arm or its own couch anywhere but that step.
 *
 * ⛔ A WALKER KEEPS CLEAR LIKE A PERSON IN A BUILDING (walk note item 3, card#12442). The feet rule alone lets a path
 * hug an obstacle one cell away while the body — the character's drawn rect, centred on the feet — is painted over
 * it. So every obstacle and every OTHER desk is inflated by the body round the feet: a cell is blocked when its
 * centre lies within half the drawn body's width plus `CLEARANCE.margin` of the rect sideways AND within
 * `CLEARANCE.depth` of its depth span. Another desk keeps the bare body without the margins: it is drawn in the
 * floor's depth order with the walker (walk note item 9), where a wall tile and a standing tile are not. A rect wholly above the feet on screen — behind the walker in the
 * three-quarter view — is drawn behind it and does not count; one beside the feet or in front of them does. The
 * width is the scene's drawn character rect (`body.w`), never a constant here, so a taller or wider character moves
 * the inflation with it. Paths prefer the middle of a walkway: a cell near a blocked one costs extra (`CENTRING`).
 *
 * ⛔ THREE TIERS, TRIED IN ORDER, PER WALK (`CLEARANCE_TIERS`): `clear` (the body plus both margins), `snug` (the
 * bare body, no margin), `feet` (the feet rule alone — the lattice before card#12442). Each tier's blocked set holds
 * the next one's, so a route found at one tier is legal at every tier after it. `route()` answers the first tier
 * that connects the two points and names it, so a map too tight for a body still walks, on the best route that fits.
 *
 * ⛔ NOTHING HERE KNOWS ABOUT ELEVATORS. A1 and A2 hand `route()` a desk's anchor and the elevator's threshold; a
 * later destination hands it another point. `spotsNear()` answers where several walkers can stand apart near one point —
 * the scene asks it about the threshold, for the queue there (walk note item 9, card#12705) — over the same step rule
 * and the same blocked sets `route()` searches.
 */

/** § 12's *Route lattice and cost* row: an orthogonal step costs 10, a diagonal one 14 — integers, so no float ties. */
export const STEP_COST = Object.freeze({ straight: 10, diagonal: 14 });

/**
 * § 12's *Walker clearance* row (card#12442): the px a walker's drawn body keeps from an obstacle beside it
 * (`margin`, past half the body's width), and the px its feet keep from an obstacle's depth span (`depth`) — the
 * `clear` tier's; `snug` keeps neither.
 */
export const CLEARANCE = Object.freeze({ margin: 8, depth: 4 });

/**
 * § 12's *Walkway centring* row (card#12442): a cell whose Chebyshev distance to the nearest blocked cell (or the
 * lattice's edge) is `d` cells costs `weight × max(0, ⌈reach ÷ cell⌉ − d)` on entry, on top of its step — so a path
 * keeps to the middle of a walkway up to `reach` px from its edges. Integers, as the step costs are.
 */
export const CENTRING = Object.freeze({ reach: 48, weight: 3 });

/** The clearance tiers, strictest first (the header's *Three tiers*). */
export const CLEARANCE_TIERS = Object.freeze(['clear', 'snug', 'feet']);

/** Whether two half-open rects `{x, y, w, h}` share any area — touching edges do not. */
const meets = (a, b) => a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0
    && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * THE WALKABLE MODEL of one floor (walk note item 3): a grid of lattice cells over the floor's extent, and for each
 * clearance tier the cells blocked for every walker and each desk's cells — because a walker's OWN desk is open to it
 * where the header says (by the feet rule, never inflated: it sits there), and every other desk is blocked whole.
 *
 * @param {{extent: {x: number, y: number, width: number, height: number}, cell: number,
 *          obstacles: list<{x: number, y: number, w: number, h: number}>,
 *          desks: list<{key: string, rects: list<{x: number, y: number, w: number, h: number}>,
 *                       seat?: {anchor: {x: number, y: number}, solid: list<{x: number, y: number, w: number, h: number}>},
 *                       interns?: {solid: list<{x: number, y: number, w: number, h: number}>,
 *                                  seats: list<{anchor: {x: number, y: number}, couch: {x: number, y: number, w: number, h: number},
                                               facing: {x: number, y: number}}>}}>,
 *          body: {w: number}}} parts —
 *        `cell` the smallest tile edge over the floor's grids; `obstacles` the `wall` tiles' and standing tiles' rects;
 *        `desks` each desk's slot and drawn box, its seat — the chair's point and the furniture the seat keeps its feet
 *        off — and its interns' seats — each stool's foot, its row's couch footprint and the way it faces — with the furniture an intern
 *        keeps its feet off; `body` the walker's drawn character rect, whose width is what clears
 * @returns {object} the lattice, read only by `route()` and the tests
 */
export function lattice({ extent, cell, obstacles, desks, body }) {
    const c = cell;
    const cols = Math.ceil(extent.width / c);
    const rows = Math.ceil(extent.height / c);
    const rectOf = (i) => ({ x: extent.x + (i % cols) * c, y: extent.y + Math.floor(i / cols) * c, w: c, h: c });
    // The cells one rect meets, by the half-open test itself over a range one cell wider each side.
    const cellsOf = (r) => {
        const out = [];
        const x0 = Math.max(0, Math.floor((r.x - extent.x) / c) - 1);
        const x1 = Math.min(cols - 1, Math.ceil((r.x + r.w - extent.x) / c));
        const y0 = Math.max(0, Math.floor((r.y - extent.y) / c) - 1);
        const y1 = Math.min(rows - 1, Math.ceil((r.y + r.h - extent.y) / c));

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                if (meets(rectOf(y * cols + x), r)) {
                    out.push(y * cols + x);
                }
            }
        }

        return out;
    };
    // The rect inflated by the body round the feet: the cells whose CENTRE lies strictly within `side` px of it
    // sideways and `depth` px of its depth span — with the cells the feet rule blocks, so each tier holds the next's.
    const haloOf = (r, side, depth) => {
        const out = new Set(cellsOf(r));

        if (r.w <= 0 || r.h <= 0) {
            return [...out];
        }

        const x0 = Math.max(0, Math.floor((r.x - side - extent.x) / c) - 1);
        const x1 = Math.min(cols - 1, Math.ceil((r.x + r.w + side - extent.x) / c));
        const y0 = Math.max(0, Math.floor((r.y - depth - extent.y) / c) - 1);
        const y1 = Math.min(rows - 1, Math.ceil((r.y + r.h + depth - extent.y) / c));

        for (let y = y0; y <= y1; y++) {
            const cy = extent.y + (y + 0.5) * c;

            if (cy > r.y - depth && cy < r.y + r.h + depth) {
                for (let x = x0; x <= x1; x++) {
                    const cx = extent.x + (x + 0.5) * c;

                    if (cx > r.x - side && cx < r.x + r.w + side) {
                        out.add(y * cols + x);
                    }
                }
            }
        }

        return [...out];
    };
    // A cell is inside the extent by construction, save the last column and row where the extent is not a whole
    // number of cells: their part past the extent is not floor.
    const outside = new Uint8Array(cols * rows);

    for (let i = 0; i < outside.length; i++) {
        const r = rectOf(i);

        if (r.x + r.w > extent.x + extent.width || r.y + r.h > extent.y + extent.height) {
            outside[i] = 1;
        }
    }

    // The cell `[x, y]` holding a point, as `cellAt()` reads it — or `null` outside the lattice.
    const cellOf = (p) => {
        const x = Math.floor((p.x - extent.x) / c);
        const y = Math.floor((p.y - extent.y) / c);

        return x < 0 || y < 0 || x >= cols || y >= rows ? null : [x, y];
    };
    // A seat's FRONT CELL: from its anchor's cell along the seat's facing, the first its couch's footprint does not meet
    // — or `null` where the lattice ends first.
    const frontOf = (anchor, couch, facing) => {
        if (anchor === null) {
            return null;
        }

        for (let [x, y] = anchor; x >= 0 && y >= 0 && x < cols && y < rows; x += facing.x, y += facing.y) {
            if (!couch.has(y * cols + x)) {
                return Object.freeze([x, y]);
            }
        }

        return null;
    };
    const half = body.w / 2;
    // What each tier blocks round a wall or standing tile, and round another desk. A desk is drawn in the floor's
    // depth order with the walker (walk note item 9) and its box is its art's own extent, so it keeps the bare body
    // at both body tiers; the margins are the walls' and the standing furniture's.
    const reach = {
        clear: (r) => haloOf(r, half + CLEARANCE.margin, CLEARANCE.depth),
        snug: (r) => haloOf(r, half, 0),
        feet: cellsOf,
    };
    const deskReach = { clear: reach.snug, snug: reach.snug, feet: cellsOf };
    // How far in from the floor's edge each tier's centring counts the edge as reaching — the edge as a wall the
    // tier inflates, so a walkway along the edge is centred on the body and not on the feet. It blocks nothing.
    const edge = { clear: { side: half + CLEARANCE.margin, depth: CLEARANCE.depth }, snug: { side: half, depth: 0 }, feet: { side: 0, depth: 0 } };
    const sorted = (list) => Object.freeze([...new Set(list)].sort((a, b) => a - b));
    const built = new Map();

    return Object.freeze({
        origin: Object.freeze({ x: extent.x, y: extent.y }),
        cell: c,
        cols,
        rows,
        // Each desk's own cells by the feet rule, what its OWN walkers may enter of them (`blockedFor()`): its SEAT's
        // chair cell and the cells of the furniture the seat keeps its feet off (card#12513), and its INTERNS' seats —
        // each stool's foot, the way it faces and its front cell — with the cells of the furniture an intern keeps off.
        desks: Object.freeze(desks.map((d) => Object.freeze({
            key: d.key,
            cells: sorted(d.rects.flatMap(cellsOf)),
            seat: (d.seat ?? null) === null ? null : Object.freeze({
                cell: Object.freeze(cellOf(d.seat.anchor)),
                solid: new Set(d.seat.solid.flatMap(cellsOf)),
            }),
            interns: (d.interns ?? null) === null ? null : Object.freeze({
                solid: new Set(d.interns.solid.flatMap(cellsOf)),
                seats: Object.freeze(d.interns.seats.map((s) => Object.freeze({
                    anchor: Object.freeze({ x: s.anchor.x, y: s.anchor.y }),
                    facing: Object.freeze({ x: s.facing.x, y: s.facing.y }),
                    front: frontOf(cellOf(s.anchor), new Set(cellsOf(s.couch)), s.facing),
                }))),
            }),
        }))),
        // One tier's model, built the first time a route asks for it — a floor whose every walk routes at `clear`
        // never builds the others.
        tier: (name) => {
            if (built.has(name)) {
                return built.get(name);
            }

            const blocked = Uint8Array.from(outside);

            for (const r of obstacles) {
                for (const i of reach[name](r)) {
                    blocked[i] = 1;
                }
            }

            // Each desk as ANOTHER walker meets it: its rects inflated by the tier's desk reach.
            const tierDesks = Object.freeze(desks.map((d) => Object.freeze({ key: d.key, cells: sorted(d.rects.flatMap(deskReach[name])) })));
            const walled = Uint8Array.from(blocked);

            for (const d of tierDesks) {
                for (const i of d.cells) {
                    walled[i] = 1;
                }
            }

            built.set(name, Object.freeze({ name, blocked, desks: tierDesks, centring: centringCost(cols, rows, c, walled, edge[name]) }));

            return built.get(name);
        },
    });
}

/** The lattice cell `[x, y]` holding a point (half-open), or `null` outside the lattice. */
export function cellAt(grid, point) {
    const x = Math.floor((point.x - grid.origin.x) / grid.cell);
    const y = Math.floor((point.y - grid.origin.y) / grid.cell);

    return x < 0 || y < 0 || x >= grid.cols || y >= grid.rows ? null : [x, y];
}

/** A cell's centre. */
export function cellCentre(grid, [x, y]) {
    return { x: grid.origin.x + (x + 0.5) * grid.cell, y: grid.origin.y + (y + 0.5) * grid.cell };
}

/** Two points as one where they agree to a millionth of a pixel. */
const samePoint = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;

/**
 * The walker's desk when the walker is that desk's SEAT (card#12513) — its anchor's cell is the chair's the desk
 * declares — or `null`: an intern's walk, a walker whose desk declares no seat, or a point nobody's desk holds.
 */
function seatDesk(grid, walker) {
    const anchor = cellAt(grid, walker.anchor);
    const desk = grid.desks.find((d) => d.key === walker.key) ?? null;

    return anchor === null || desk === null || desk.seat === null || desk.seat.cell === null
        || desk.seat.cell[0] !== anchor[0] || desk.seat.cell[1] !== anchor[1] ? null : desk;
}

/**
 * The walker's seat when the walker is one of its desk's INTERNS (card#13033) — its anchor is a stool's foot the desk
 * declares — as `{anchor, facing, front}`, the foot, the way the seat faces and its front cell; or `null` for any other
 * walker.
 */
function internSeat(grid, walker) {
    const desk = grid.desks.find((d) => d.key === walker.key) ?? null;

    return desk?.interns?.seats.find((s) => samePoint(s.anchor, walker.anchor)) ?? null;
}

/**
 * The cells blocked for ONE walker at one tier: the tier's obstacles, every other desk whole as the tier inflates it,
 * and its own desk (by the feet rule) where it is not open to that walker (walk note item 3). Its desk's SEAT
 * (card#12513) has its anchor's row — so it leaves and reaches its chair sideways, at its seated depth — and the
 * chair's column behind the anchor, where the desk lays out nothing but that chair, and with `furniture` `kept` never
 * sets foot on what its desk declares solid to it (the side table and the interns' rows) — so it walks round the back
 * of its desk rather than across its couch. Its desk's INTERN (card#13033) has the whole desk but the furniture its
 * desk declares solid to an intern — every couch's footprint, its own seat's included, and the art column's pieces — so
 * it walks the aisles in front of the couches, and its seat is reached only by `route()`'s step from the front cell.
 * Any other walker has none of its own desk.
 *
 * @param {object} grid `lattice()`'s
 * @param {{key: string, anchor: {x: number, y: number}}} walker
 * @param {string} [tier] one of `CLEARANCE_TIERS`, the strictest when absent
 * @param {'kept'|'crossed'} [furniture] whether the seat keeps off its desk's solid furniture (`kept`, when absent)
 * @returns {Uint8Array}
 */
export function blockedFor(grid, walker, tier = CLEARANCE_TIERS[0], furniture = 'kept') {
    const t = grid.tier(tier);
    const out = Uint8Array.from(t.blocked);
    const anchor = cellAt(grid, walker.anchor);

    for (const desk of t.desks) {
        if (desk.key !== walker.key) {
            for (const i of desk.cells) {
                out[i] = 1;
            }
        }
    }

    // The own desk where it is not the walker's. A cell of it that another desk also meets stays blocked, because that
    // desk's cells are blocked whoever's desk it is.
    const seat = seatDesk(grid, walker)?.seat ?? null;
    const intern = seat === null && internSeat(grid, walker) !== null;

    for (const desk of grid.desks) {
        if (desk.key === walker.key) {
            for (const i of desk.cells) {
                const x = i % grid.cols;
                const y = Math.floor(i / grid.cols);
                const open = seat !== null
                    ? (y === anchor[1] || (x === anchor[0] && y < anchor[1])) && (furniture === 'crossed' || !seat.solid.has(i))
                    : intern && !desk.interns.solid.has(i);

                if (!open) {
                    out[i] = 1;
                }
            }
        }
    }

    return out;
}

/**
 * The centring cost of entering each cell at one tier (§ 12's *Walkway centring* row): `weight × max(0, R − d)`, `d`
 * the cell's Chebyshev distance in cells to the nearest cell the tier blocks for its obstacles or any desk, or to the
 * floor's edge inflated as the tier inflates a wall (`edge`, px sideways and in depth), `R = ⌈reach ÷ cell⌉`. One
 * field per tier, shared by every walker: a walker's own desk repels its own walk as it does the others', which only
 * ever adds the same cost round the desk it must leave from.
 */
function centringCost(cols, rows, cell, blocked, edge) {
    const R = Math.ceil(CENTRING.reach / cell);
    // Whole cells from a cell's centre, `at` px from an edge, to that edge's inflation `by` px deep.
    const toEdge = (at, by) => Math.max(0, Math.ceil((at - by) / cell));
    const d = new Int32Array(cols * rows);
    const queue = [];

    for (let i = 0; i < d.length; i++) {
        const x = i % cols;
        const y = Math.floor(i / cols);

        if (blocked[i] === 1) {
            queue.push(i);
        } else {
            d[i] = Math.min(R,
                toEdge((x + 0.5) * cell, edge.side), toEdge((cols - x - 0.5) * cell, edge.side),
                toEdge((y + 0.5) * cell, edge.depth), toEdge((rows - y - 0.5) * cell, edge.depth));
        }
    }

    // A multi-source breadth-first pass, 8-connected: Chebyshev distance from the blocked cells, capped at R.
    for (let k = 0; k < queue.length; k++) {
        const i = queue[k];
        const x = i % cols;
        const y = Math.floor(i / cols);

        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                const n = ny * cols + nx;

                if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && d[n] > d[i] + 1) {
                    d[n] = d[i] + 1;
                    queue.push(n);
                }
            }
        }
    }

    return d.map((v) => CENTRING.weight * Math.max(0, R - v));
}

/**
 * The steps out of cell `(x, y)` over a blocked set, each handed to `visit(cell index, STEP_COST)`: 8-connected, a diagonal refused when
 * either orthogonal neighbour is blocked (no corner is cut) — the one step rule `search()` and `spotsNear()` walk by.
 */
function steps(cols, rows, blocked, x, y, visit) {
    const open = (cx, cy) => cx >= 0 && cy >= 0 && cx < cols && cy < rows && blocked[cy * cols + cx] === 0;

    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if ((dx === 0 && dy === 0) || !open(x + dx, y + dy)) {
                continue;
            }

            const diagonal = dx !== 0 && dy !== 0;

            if (diagonal && (!open(x + dx, y) || !open(x, y + dy))) {
                continue;
            }

            visit((y + dy) * cols + x + dx, diagonal ? STEP_COST.diagonal : STEP_COST.straight);
        }
    }
}

/** A binary heap ordered by `before` (least first) — the open set of `search()` and of `spotsNear()`'s cost field. */
function minHeap(before) {
    const heap = [];
    const push = (e) => {
        heap.push(e);

        for (let k = heap.length - 1; k > 0;) {
            const p = (k - 1) >> 1;

            if (before(heap[k], heap[p]) >= 0) {
                break;
            }

            [heap[k], heap[p]] = [heap[p], heap[k]];
            k = p;
        }
    };
    const pop = () => {
        const top = heap[0];
        const last = heap.pop();

        if (heap.length > 0) {
            heap[0] = last;

            for (let k = 0; ;) {
                const l = 2 * k + 1;
                const r = l + 1;
                let m = k;

                if (l < heap.length && before(heap[l], heap[m]) < 0) {
                    m = l;
                }

                if (r < heap.length && before(heap[r], heap[m]) < 0) {
                    m = r;
                }

                if (m === k) {
                    break;
                }

                [heap[k], heap[m]] = [heap[m], heap[k]];
                k = m;
            }
        }

        return top;
    };

    return { push, pop, size: () => heap.length };
}

/**
 * A* over the lattice (walk note item 3) at ONE tier's blocked set: 8-connected, `STEP_COST` plus the centring cost
 * of the cell entered, a diagonal refused when either orthogonal neighbour is blocked (no corner is cut), the octile
 * heuristic in the step units — never above the true cost, since no centring cost is negative — and the open set
 * ordered by `(f, g descending, y, x)`: a total order, so one path for one set of inputs.
 */
function search(grid, start, goal, blocked, extra) {
    const { cols, rows } = grid;
    const s = start[1] * cols + start[0];
    const t = goal[1] * cols + goal[0];

    if (blocked[s] === 1 || blocked[t] === 1) {
        return null;
    }

    const h = (i) => {
        const dx = Math.abs((i % cols) - goal[0]);
        const dy = Math.abs(Math.floor(i / cols) - goal[1]);

        return STEP_COST.straight * Math.max(dx, dy) + (STEP_COST.diagonal - STEP_COST.straight) * Math.min(dx, dy);
    };
    const g = new Int32Array(cols * rows).fill(-1);
    const parent = new Int32Array(cols * rows).fill(-1);
    const closed = new Uint8Array(cols * rows);
    // The open set: least first by `(f, g desc, y, x)`.
    const before = (a, b) => a[0] - b[0] || b[1] - a[1] || a[2] - b[2] || a[3] - b[3];
    const { push, pop, size } = minHeap(before);

    g[s] = 0;
    push([h(s), 0, start[1], start[0], s]);

    while (size() > 0) {
        const [, gc, y, x, i] = pop();

        if (closed[i] === 1 || gc !== g[i]) {
            continue;
        }

        closed[i] = 1;

        if (i === t) {
            const cells = [];

            for (let k = t; k !== -1; k = parent[k]) {
                cells.push([k % cols, Math.floor(k / cols)]);
            }

            return cells.reverse();
        }

        steps(cols, rows, blocked, x, y, (n, cost) => {
            const gn = gc + cost + extra[n];

            if (closed[n] === 0 && (g[n] === -1 || gn < g[n])) {
                g[n] = gn;
                parent[n] = i;
                push([gn + h(n), gn, Math.floor(n / cols), n % cols, n]);
            }
        });
    }

    return null;
}

/**
 * THE ROUTE between two points for one walker: the first of `CLEARANCE_TIERS` whose blocked set connects them, and
 * that tier's A* path. A desk's SEAT (card#12513) is routed with its desk's solid furniture kept off first, at every
 * tier, and across it only where no tier connects without — a desk walled in on every side but its side table's. An
 * INTERN's end on its seat's step — its stool's foot, or a point from it along the seat's facing no further than its front
 * cell's centre — is routed from or to the FRONT CELL (card#13033), and its `points` step straight between that end and
 * the front cell's centre line across the facing, so it gets on and off its couch from the front; both ends on the step
 * are one straight step.
 *
 * @param {object} grid `lattice()`'s
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {{key: string, anchor: {x: number, y: number}}} walker the walker whose desk is its own
 * @returns {{cells: list<[number, number]>, points: list<{x: number, y: number}>, tier: string,
 *           furniture: 'kept'|'crossed'|null}|null} the cells searched, from the start's to the goal's; the polyline the
 *          walker's feet follow — `from`, the cells' centres and `to`, with an intern's step; the tier they were found at;
 *          and whether a seat's route keeps off its desk's furniture (`null` for any other walker); `null` with no open
 *          route at any tier
 */
export function route(grid, from, to, walker) {
    const own = internSeat(grid, walker);
    const front = own === null || own.front === null ? null : cellCentre(grid, own.front);
    // A point's way from the foot along the seat's facing, and across it.
    const along = (p) => (p.x - own.anchor.x) * own.facing.x + (p.y - own.anchor.y) * own.facing.y;
    const across = (p) => (p.x - own.anchor.x) * own.facing.y - (p.y - own.anchor.y) * own.facing.x;
    // The seat's step: from the foot along its facing, as far as the front cell's centre line across it.
    const reach = front === null ? null : along(front);
    const onStep = (p) => front !== null && Math.abs(across(p)) < 1e-6 && along(p) >= -1e-6 && along(p) <= reach + 1e-6;
    // The step's end: the foot's line along the facing, at the front cell's centre line across it (a facing is one of the
    // lattice's four straight steps, so each coordinate is the foot's or the front cell's).
    const stepPoint = front === null ? null : Object.freeze({ x: own.facing.x === 0 ? own.anchor.x : front.x, y: own.facing.y === 0 ? own.anchor.y : front.y });
    const point = (p) => Object.freeze({ x: p.x, y: p.y });

    // Both ends on the step (a turn while stepping on or off): the step itself, at the first tier its front cell is open at.
    if (onStep(from) && onStep(to)) {
        const tier = CLEARANCE_TIERS.find((t) => blockedFor(grid, walker, t)[own.front[1] * grid.cols + own.front[0]] === 0) ?? null;

        return tier === null ? null : Object.freeze({ cells: Object.freeze([own.front]), points: Object.freeze([point(from), point(to)]), tier, furniture: null });
    }

    const start = onStep(from) ? own.front : cellAt(grid, from);
    const goal = onStep(to) ? own.front : cellAt(grid, to);

    if (start === null || goal === null) {
        return null;
    }

    for (const furniture of seatDesk(grid, walker) === null ? [null] : ['kept', 'crossed']) {
        for (const tier of CLEARANCE_TIERS) {
            const cells = search(grid, start, goal, blockedFor(grid, walker, tier, furniture ?? 'kept'), grid.tier(tier).centring);

            if (cells !== null) {
                const centres = cells.map((c) => cellCentre(grid, c));
                // The step's corner, where the front cell's centre is not straight in front of the foot.
                const corner = (end) => (onStep(end) && !samePoint(stepPoint, end) && !samePoint(stepPoint, front) ? [stepPoint] : []);
                const line = [from, ...corner(from), ...centres, ...corner(to), to];

                return Object.freeze({ cells, points: Object.freeze(line.map(point)), tier, furniture });
            }
        }
    }

    return null;
}

/**
 * SPACED SPOTS NEAR A POINT (walk note item 9, card#12705): where several walkers can stand near one point and never on
 * one another — spot 0 the point itself, each later spot the cheapest open cell, by the route cost FROM the point (`STEP_COST`
 * plus the tier's centring, no corner cut), whose centre is at least `spacing` px from every earlier spot and from every
 * point of `clear` (where something else stands — the scene's call-plate points, card#12747); ties by `(y, x)`. Open means
 * open for NOBODY's walk: every desk blocked as another walker meets it, at the strictest tier the point's own cell is
 * open at. Each spot carries its path back to the point — the cell centres from the spot's down the cost tree to the
 * point's cell, then the point — so a walker standing there walks to the point over open floor.
 *
 * card#12793 — `avoid`, where a caller passes one (the elevator queue: § 12's *Elevator lane*; card#12841, the restroom
 * door: *Restroom lane*), is a predicate over a point that no spot may stand on: the search SKIPS every cell whose centre
 * it holds as it runs, the point itself included, so no spacing is spent on a cell nobody may stand on and spot 0 is the
 * first cell past it. A skipped cell is still walked through — a spot's path back may cross it. With none (the snack
 * corner), spot 0 is the point and the spots are what they were.
 *
 * @param {object} grid `lattice()`'s
 * @param {{x: number, y: number}} point
 * @param {number} spacing the least distance between two spots' centres, px
 * @param {list<{x: number, y: number}>} [clear] points no spot but the point itself comes within `spacing` of
 * @param {?function({x: number, y: number}): boolean} [avoid] where no spot stands, the point included; `null` for none
 * @returns {function(number): ({at: {x: number, y: number}, path: list<{x: number, y: number}>}|null)} spot `k`, built on
 *          first ask; `null` past the last spot the open floor holds
 */
export function spotsNear(grid, point, spacing, clear = [], avoid = null) {
    const start = cellAt(grid, point);
    const tier = start === null ? null : CLEARANCE_TIERS.find((t) => blockedFor(grid, { key: null, anchor: point }, t)[start[1] * grid.cols + start[0]] === 0) ?? null;
    const origin = Object.freeze({ x: point.x, y: point.y });
    const spots = avoid !== null && avoid(origin) ? [] : [Object.freeze({ at: origin, path: Object.freeze([origin]) })];

    if (tier === null) {
        return (k) => spots[k] ?? null;
    }

    const { cols, rows } = grid;
    const blocked = blockedFor(grid, { key: null, anchor: point }, tier);
    const extra = grid.tier(tier).centring;
    const s = start[1] * cols + start[0];
    const g = new Int32Array(cols * rows).fill(-1);
    const parent = new Int32Array(cols * rows).fill(-1);
    const done = new Uint8Array(cols * rows);
    // Dijkstra from the point's cell — a total order `(cost, y, x)` over the settled cells, one answer for one input.
    const order = [];
    const { push, pop, size } = minHeap((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);

    g[s] = 0;
    push([0, start[1], start[0], s]);

    while (size() > 0) {
        const [gc, y, x, i] = pop();

        if (done[i] === 1 || gc !== g[i]) {
            continue;
        }

        done[i] = 1;
        order.push(i);

        steps(cols, rows, blocked, x, y, (n, cost) => {
            const gn = gc + cost + extra[n];

            if (done[n] === 0 && (g[n] === -1 || gn < g[n])) {
                g[n] = gn;
                parent[n] = i;
                push([gn, Math.floor(n / cols), n % cols, n]);
            }
        });
    }

    let next = 0;

    return (k) => {
        while (spots.length <= k && next < order.length) {
            const i = order[next++];
            const at = cellCentre(grid, [i % cols, Math.floor(i / cols)]);

            if ((avoid === null || !avoid(at)) && [...spots.map((p) => p.at), ...clear].every((p) => Math.hypot(p.x - at.x, p.y - at.y) >= spacing)) {
                const path = [];

                for (let c = i; c !== -1; c = parent[c]) {
                    path.push(Object.freeze(cellCentre(grid, [c % cols, Math.floor(c / cols)])));
                }

                path.push(origin);
                spots.push(Object.freeze({ at: Object.freeze(at), path: Object.freeze(path) }));
            }
        }

        return spots[k] ?? null;
    };
}

/** A polyline's length — the sum of its segments. */
export function polylineLength(points) {
    let length = 0;

    for (let i = 1; i < points.length; i++) {
        length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }

    return length;
}

/** The point at arc length `s` along a polyline, clamped to its ends. */
function along(points, s) {
    let left = Math.max(0, s);

    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const seg = Math.hypot(b.x - a.x, b.y - a.y);

        if (left <= seg && seg > 0) {
            return { x: a.x + (b.x - a.x) * (left / seg), y: a.y + (b.y - a.y) * (left / seg) };
        }

        left -= seg;
    }

    const end = points[points.length - 1];

    return { x: end.x, y: end.y };
}

/**
 * A `cab` leg's STEP INSIDE THE CAB (card#12744, walk note item 10): `{from, to, start, frames}` in the walk's frames —
 * a boarder's step from the threshold to its rider spot over the leg's first frames (`enter`), or an arrival's from its
 * spot to the threshold over its last (`leave`) — or `null` for a rider that stands at its `at` the whole leg. The one
 * reading of the leg's step: `pointAt()` and the painter's cab glide both take it from here.
 */
export function cabStep(leg) {
    if (leg.enter !== undefined) {
        return { from: leg.enter.from, to: leg.at, start: leg.start, frames: leg.enter.frames };
    }

    if (leg.leave !== undefined) {
        return { from: leg.at, to: leg.leave.to, start: leg.start + leg.frames - leg.leave.frames, frames: leg.leave.frames };
    }

    return null;
}

/**
 * WHEN A WALKER IS DRAWN IN THE CAB: `{from, to}`, ms after the walk's start, from its first `cab` leg's start to its
 * last one's end — half-open, so a departure is gone the instant its leaves have shut — or `null` for a walk with no
 * `cab` leg. The one reading of that span: the painter's cab element is drawn through it, and the 3-D floor shows a
 * rider in its cab room through it (`floor-world.js`'s `walkerAt()`).
 */
export function cabSpan(effect) {
    const I = effect.frame_interval_ms;
    const legs = (effect.legs ?? []).filter((l) => l.kind === 'cab');

    return legs.length === 0 ? null : {
        from: Math.min(...legs.map((l) => l.start)) * I,
        to: Math.max(...legs.map((l) => l.start + l.frames)) * I,
    };
}

/**
 * WHERE A WALKER IS — a pure function of time (walk note item 5): the feet's point and where they are drawn
 * (`floor`, or `cab` inside the band's cab), `t_ms` after the walk's start. Inside a `walk` leg, the point at arc
 * length `length × (t − start) ÷ duration` along its polyline — uniform speed; inside a `stand` leg, its `at`; inside
 * a `cab` leg, its `at`, or along its step (`cabStep()`, card#12744) at uniform speed while it steps; inside an `inside`
 * leg (card#12786), its `at`, in the restroom door's recess; before the first
 * leg, the first leg's start; past the last leg, the last leg's end. The painter's glide and
 * its depth reconcile both read this one function from one time origin.
 *
 * @param {object} effect an A1 or A2 effect with `legs` and `frame_interval_ms`
 * @param {number} tMs milliseconds since the walk's start
 * @returns {{x: number, y: number, where: 'floor'|'cab'|'inside', leg: number}|null} `null` for an effect with no legs
 */
export function pointAt(effect, tMs) {
    const legs = effect.legs ?? [];

    if (legs.length === 0) {
        return null;
    }

    const I = effect.frame_interval_ms;
    const last = legs.length - 1;
    let k = legs.findIndex((l) => tMs < (l.start + l.frames) * I);

    if (k === -1) {
        k = last;
    }

    const leg = legs[k];
    // card#12786: an `inside` leg stands in the restroom door's recess, under its leaf (§ 6.7 item 4).
    const where = leg.kind === 'cab' ? 'cab' : leg.kind === 'inside' ? 'inside' : 'floor';

    const step = leg.kind === 'cab' ? cabStep(leg) : null;

    if (step !== null) {
        const u = Math.min(1, Math.max(0, (tMs - step.start * I) / (step.frames * I)));

        return { x: step.from.x + (step.to.x - step.from.x) * u, y: step.from.y + (step.to.y - step.from.y) * u, where, leg: k };
    }

    if (leg.kind !== 'walk') {
        return { x: leg.at.x, y: leg.at.y, where, leg: k };
    }

    const fraction = Math.min(1, Math.max(0, (tMs - leg.start * I) / (leg.frames * I)));
    // A finished leg is at its end exactly: `along()` re-sums the segments, and over a path with diagonals that sum can
    // come out a rounding error over `length`, so the last segment is interpolated just short of its end and the walker
    // stands a hair off its anchor — a second viewer then derives a different trip from it (card#12513).
    const p = fraction === 1 ? leg.points[leg.points.length - 1] : along(leg.points, leg.length * fraction);

    return { x: p.x, y: p.y, where, leg: k };
}

/**
 * THE FLOOR STACK's ORDER (walk note item 9): the desks in their own scene order, never re-sorted, and each walker
 * placed before the first desk in that order whose depth key (`depth_y`, its furniture foot line) is greater than the
 * walker's feet `y` — so a desk on a tie is first, and LATER IN THE STACK IS IN FRONT. Walkers awaiting the same place
 * are ordered by `(y, seat key)`, the key compared by code unit (`a < b`, never `localeCompare`), so at equal `y` the
 * key that sorts first is behind.
 *
 * @param {list<{key: string, depth_y: number}>} desks in scene order
 * @param {list<{key: string, y: number}>} walkers each walker's feet `y` at the instant drawn
 * @returns {list<{kind: 'desk'|'walker', key: string, item: object}>}
 */
export function floorStackOrder(desks, walkers) {
    const slotOf = (w) => {
        const i = desks.findIndex((d) => d.depth_y > w.y);

        return i === -1 ? desks.length : i;
    };
    const placed = walkers.map((w) => ({ w, slot: slotOf(w) }))
        .sort((a, b) => a.slot - b.slot || a.w.y - b.w.y || (a.w.key < b.w.key ? -1 : a.w.key > b.w.key ? 1 : 0));
    const out = [];
    let j = 0;

    for (let i = 0; i <= desks.length; i++) {
        while (j < placed.length && placed[j].slot === i) {
            out.push({ kind: 'walker', key: placed[j].w.key, item: placed[j].w });
            j++;
        }

        if (i < desks.length) {
            out.push({ kind: 'desk', key: desks[i].key, item: desks[i] });
        }
    }

    return out;
}
