/**
 * WHERE A DESK's SLAB STANDS IN ITS FURNITURE BOX — the art column's width, the desk's own rect, its monitor's frame and
 * the rug round what stands at it (§ 2.2, § 10.6), pure and importing nothing, so a page that loads none of the desk's rendering (the lobby's) places a
 * desk where the floor page draws it. `floor/desk-layout.js` reads all three and re-exports `ART_W`.
 */

/** The art column's width — the character, the desk, the monitor, the chip and the plate (§ 2.2: Chosen). */
export const ART_W = 216;

/**
 * THE DESK's SLAB (§ 10.6): 180 × 60 px under the art column's centre, its top 100 px above the furniture box's foot —
 * from the box's BOTTOM-LEFT point `foot`, so the box's height cancels and a reader needs only where the box stands.
 * `deskRects()` reads it box-relative (`{ x: 0, y: box.height }`).
 *
 * @param {{x: number, y: number}} foot the furniture box's bottom-left corner
 * @returns {{x: number, y: number, w: number, h: number}}
 */
export function deskSlab(foot) {
    return { x: foot.x + ART_W / 2 - 90, y: foot.y - 100, w: 180, h: 60 };
}

/**
 * THE MONITOR's FRAME (§ 12's monitor row): 96 × 46 px, its right edge the slab's right edge, standing on the slab's top —
 * so the floor page's monitor and the cab's door view's monitor back (`floor/door-view.js`) are one rect.
 *
 * @param {{x: number, y: number, w: number}} slab `deskSlab()`'s rect
 * @returns {{x: number, y: number, w: number, h: number}}
 */
export function monitorFrame(slab) {
    return { x: slab.x + slab.w - 96, y: slab.y - 46, w: 96, h: 46 };
}

/** How far a desk's rug reaches past what stands on it, scene px: to each side, behind it and in front (§ 10.6's rug row). */
export const RUG_MARGIN = Object.freeze({ side: 16, back: 24, front: 14 });

/**
 * THE RUG's RECT ROUND `stands` (§ 10.6's rug row): their union grown by `RUG_MARGIN` — one rule for both floors, each
 * handing it what it draws standing on the rug: the 2-D floor its art's rects (`floor/scene.js`'s `rugRect()`), the 3-D
 * floor its furniture's footprints (`floor/floor-world.js`).
 *
 * @param {list<{x: number, y: number, w: number, h: number}>} stands
 * @returns {{x: number, y: number, w: number, h: number}}
 */
export function rugAround(stands) {
    const { side, back, front } = RUG_MARGIN;
    const left = Math.min(...stands.map((r) => r.x)) - side;
    const right = Math.max(...stands.map((r) => r.x + r.w)) + side;
    const top = Math.min(...stands.map((r) => r.y)) - back;
    const bottom = Math.max(...stands.map((r) => r.y + r.h)) + front;

    return { x: left, y: top, w: right - left, h: bottom - top };
}
