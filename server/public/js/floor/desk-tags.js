/** The name tags and the peek card as figures (`docs/design/FLOOR.md` § 4.2 and § 12). Pure; `floor/desk-overlay.js` puts them on the page. */

import { FONT_NAME, deskNameplate } from './desk-layout.js';

/** The screen size, px, under which the drawing's own nameplate is replaced by a tag. */
export const LEGIBLE_PX = 11;

const NAMEPLATE_PX = Number(/(\d+)px/.exec(FONT_NAME)[1]);

/** The zoom, CSS px a scene px, under which every desk wears a tag. */
export const TAG_ZOOM = LEGIBLE_PX / NAMEPLATE_PX;

/** A desk narrower on the screen than this has no room for the state's word. */
export const TIGHT_PX = 150;

/** The tags' form over desks `width` scene px wide: none, all of it, or without the state's word. */
export function tagMode(zoom, width) {
    if (zoom >= TAG_ZOOM) {
        return 'off';
    }

    return width * zoom < TIGHT_PX ? 'tight' : 'full';
}

/** Where a desk's tag is centred, scene px, with how far left of that it may `reach` and how wide it may be. */
export function tagPlace(desk) {
    const plate = deskNameplate({ width: desk.w, height: desk.h });

    return Object.freeze({ x: desk.x + plate.x, y: desk.y + plate.y, reach: plate.x, width: desk.w });
}

/** The gap between a desk and its peek card, and the least between the card and the stage's edge, CSS px. */
export const PEEK_GAP = 8;

/**
 * Where the peek card stands in the stage, CSS px: on the side of the desk with more room, level with its top, and inside
 * the stage — over the desk where neither side holds it.
 */
export function peekPlace(desk, stage, card) {
    const right = stage.width - desk.right >= desk.left;
    const within = (at, span, length) => Math.max(PEEK_GAP, Math.min(at, length - span - PEEK_GAP));

    return {
        left: within(right ? desk.right + PEEK_GAP : desk.left - PEEK_GAP - card.width, card.width, stage.width),
        top: within(desk.top, card.height, stage.height),
    };
}
