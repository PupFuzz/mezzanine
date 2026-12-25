/**
 * THE FLOOR's BACK WALL — `docs/design/FLOOR.md` § 4.2's band over the floor's top edge: the reserved zone with the elevator,
 * the wall clock and the birdhouse, and the windows past it, as data. `floor/scene.js` puts it in the scene.
 *
 * ⛔ IT NEVER IMPORTS THE SCENE, which re-exports the names its callers read. The band's height and the elevator's place are
 * `floor-layout.js`'s, beside the one threshold formula (`thresholdOf()`).
 */

import { BAND_H, ELEVATOR, thresholdOf } from './floor-layout.js';

/**
 * THE BAND's PARTS, in scene px from its left edge and top. Layout, carrying no fact. FLOOR.md § 12's rows state `ZONE_W` and
 * `WINDOW`'s pitch and glazing too, and `Tests\Feature\Floor\TheFloorDrawsItsFrameTest` holds the two equal.
 * ⛔ THE RESERVED ZONE IS THE BAND's LEFT `ZONE_W` px, AND NO WINDOW EVER ENTERS IT, so the clock is never covered. A band
 * narrower than the zone — a stored map can be that narrow (F21) — is WIDENED to it, so the clock (A17's fact) never hangs
 * past the wall's edge.
 * ⛔ THE WINDOWS FILL WHAT IS LEFT PAST THE ZONE: `n = ⌊(w − ZONE_W − margin) ÷ pitch⌋`, at least one, spread evenly, each
 * centred in its cell and `WINDOW.w` wide — on a band too short for that, its cell less the gap, never under `WINDOW.min_w`.
 * Below `ZONE_W + margin + min_w + gap` THERE ARE NONE: a window there could only be drawn inside the zone.
 */
const ZONE_W = 332;
/** The wall clock, `dy` under the band's top. */
const CLOCK = { dx: 164, size: 64, dy: 4 };
/**
 * THE BIRD PORTAL (COORD-STORE.md § 6.1) — the birdhouse on a bracket, `gap` px right of the clock face. It is the FRAME's and
 * never a map's, so every floor has one and no authored furniture meets it. `ZONE_W` reaches past its roof, clear of windows.
 */
const PORTAL = { gap: 16, roof_w: 44, body: 34, bracket_w: 40, bracket_h: 3, hole_r: 8 };
const WINDOW = { margin: 24, pitch: 360, w: 208, min_w: 96, gap: 24, h: 80, dy: 22 };

/**
 * THE RECTS A FLOOR's THEME DRAWS THE SURROUNDS IN (§ 10.6 item 2, § 12), in px: a window's is its glazing grown by `side`,
 * `above` and `below`; the elevator's is its frame grown to the right, where the call buttons hang. Both stay clear of the
 * clock's face at every width (AT-D3-25's band leg).
 */
export const SURROUND = Object.freeze({ side: 32, above: 16, below: 18, elevator_reach: 18 });

/**
 * THE ELEVATOR's TWO CALL PLATES (§ 12's *Call plates*), in px from its surround's top-left: `main` at a seat's reach, `low`
 * under it on the same centre line at an intern's, so an intern can press its own. The theme draws both at these rects
 * (`scene.js`'s `bandDocuments()`), and the departures press them (`walks.js`'s `callPoint()`).
 */
export const CALL_PLATES = Object.freeze({
    main: Object.freeze({ x: 100, y: 58, w: 11, h: 24 }),
    low: Object.freeze({ x: 101, y: 116, w: 9, h: 17 }),
});

/**
 * § 4.2's back wall over one span (`floor-layout.js`'s `backWallBand()`), widened to the reserved zone where the floor is
 * narrower.
 *
 * ⛔ AT REST NOTHING ON THE BAND MEETS THE CLOCK's FACE (AT-D3-20's clock clause): the elevator ends left of it and every
 * window, sill included, starts right of it.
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
            // The theme draws the frame, mullions, curtains, rod and sill in it; the glazing itself is the painter's (A17).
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
    const plate = (r) => Object.freeze({ x: frameRect.x + r.x, y: frameRect.y + r.y, w: r.w, h: r.h });

    return Object.freeze({
        x: span.x,
        y,
        w,
        h: BAND_H,
        zone: Object.freeze({ x: span.x, y, w: ZONE_W, h: BAND_H }),
        // The leaves are the painter's, in the building's door colours; all the rest is the theme's, in `surround`.
        elevator: Object.freeze({
            ...lift,
            frame: Object.freeze(frameRect),
            surround: Object.freeze({ ...frameRect, w: frameRect.w + SURROUND.elevator_reach }),
            seam: thresholdOf(span).x,
            calls: Object.freeze({ main: plate(CALL_PLATES.main), low: plate(CALL_PLATES.low) }),
        }),
        // § 6.5: a room with no value is drawn as having none — `set: false`, never a plausible time.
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
 * The birdhouse's geometry from the band's `left` and `top`: `x`, `y` is its centre, set so the roof's peak is level with the
 * clock's top. The MOUTH is the hole's centre — where a portal bird enters and leaves, hopping between it and the `perch` under
 * it. `sky` is the room's sky phase, `null` when the room has no value (§ 6.5).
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
        // The peg, seen end-on from the wall (`top`) to its tip nearest the viewer (`tip`), where a bird stands (`perchPoint()`).
        perch: Object.freeze({ x: cx, top: cy + 2 + PORTAL.hole_r + 3, tip: cy + 2 + PORTAL.hole_r + 8 }),
        // The hole shows the windows' own sky (A17's value), so the portal never shows a second time of day.
        sky,
    });
}
