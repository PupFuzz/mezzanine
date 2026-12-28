// WHAT STANDS ON A DESK BECAUSE OF WHAT ITS AGENT IS DOING — `docs/design/FLOOR.md § 10.6` (*The desk, re-laid*): each
// prop's drawings, hand-authored vector, one set for every theme. It is art and nothing else: which prop a desk stands,
// where, and whether it moves are the scene's (`floor/desk-layout.js`); the 2-D painter draws a document an `<image>`
// and the 3-D floor one an `<img>` in the prop's label.
//
// ⛔ FRAME 0 IS THE STILL FORM, and carries the whole fact: it is what stands wherever nothing may move. Every frame of a
// prop is drawn in the prop's one `box`, so a step moves nothing but the drawing inside it.
//
// ⛔ NO TEXT, NO REFERENCE OUT OF THE DOCUMENT. A document behind an image reads no custom property of the page, so a
// colour that means a state is written here and held equal to its token by `Tests\Feature\Floor\ADeskPropIsDrawnTest`.

/** The line every prop is outlined in, and the props' brass. */
const LINE = '#3a2420';
const BRASS = '#d4a34f';

/** The waiting state's colour — the page's `--state-blocked` — and its fold in shade. */
const WAITING = '#f0b455';
const WAITING_SHADE = '#cf8a32';

/** The pennant's pole: a finial, the staff, and the clamp that holds its foot at the desk's end. */
const POLE = `<path d="M2.6 3V45" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M2.6 3V45" stroke="${BRASS}" stroke-width="1" stroke-linecap="round"/>`
    + `<circle cx="2.6" cy="2.4" r="1.9" fill="${BRASS}" stroke="${LINE}" stroke-width=".8"/>`
    + `<rect x=".4" y="40.6" width="5" height="5" rx="1.2" fill="${BRASS}" stroke="${LINE}" stroke-width=".8"/>`;

/** The pennant's cloth: its outline, and the fold the wave puts in shade. */
const cloth = (outline, fold) => `<path d="${outline}" fill="${WAITING}" stroke="${LINE}" stroke-width=".9" stroke-linejoin="round"/>`
    + `<path d="${fold}" fill="${WAITING_SHADE}"/>`;

/**
 * Every prop, by name: `box`, the size its drawings are made in — the size of its rect on the desk — and `frames`, each a
 * drawing's SVG fragments, the still form first.
 */
export const ACT_PROPS = Object.freeze({
    pennant: Object.freeze({
        box: Object.freeze({ w: 12, h: 46 }),
        frames: Object.freeze([
            cloth('M3.2 4.6C5.6 3 8 6.2 11.4 9.6C8.6 12.4 6.4 18.6 3.2 21Z', 'M3.8 14.6C6 13.6 8 11.4 10.4 9.8C8.2 12.4 6.2 17.6 3.8 19.8Z') + POLE,
            cloth('M3.2 4.6C5.4 7.2 8.2 7.8 11.4 15.6C8.4 13.8 5.8 18.2 3.2 21Z', 'M3.8 15.8C6 14.2 8 13 10.4 14.4C8 13.6 5.8 17.2 3.8 19.6Z') + POLE,
        ]),
    }),
});

/** One frame of a prop as a standalone SVG document. */
export function propDocument({ box, frames }, frame) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" fill="none">${frames[frame]}</svg>`;
}
