// The props a desk stands because of what its agent is doing (`docs/design/FLOOR.md` § 10.6): art and nothing else, one set
// for every theme. Which prop, where, and whether it moves are the scene's (`floor/desk-layout.js`).
//
// ⛔ FRAME 0 IS THE STILL FORM and carries the whole fact: it stands wherever nothing may move.

const LINE = '#3a2420';
const BRASS = '#d4a34f';

// The page's `--state-blocked`, which a document behind an image cannot read: `Tests\Feature\Floor\ADeskPropIsDrawnTest` holds it equal.
const WAITING = '#f0b455';
const WAITING_SHADE = '#cf8a32';

const POLE = `<path d="M2.6 3V45" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M2.6 3V45" stroke="${BRASS}" stroke-width="1" stroke-linecap="round"/>`
    + `<circle cx="2.6" cy="2.4" r="1.9" fill="${BRASS}" stroke="${LINE}" stroke-width=".8"/>`
    + `<rect x=".4" y="40.6" width="5" height="5" rx="1.2" fill="${BRASS}" stroke="${LINE}" stroke-width=".8"/>`;

const cloth = (outline, fold) => `<path d="${outline}" fill="${WAITING}" stroke="${LINE}" stroke-width=".9" stroke-linejoin="round"/>`
    + `<path d="${fold}" fill="${WAITING_SHADE}"/>`;

/** Every prop, by name: `box`, the size of its rect on the desk, and `frames`, SVG fragments drawn in that box. */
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
