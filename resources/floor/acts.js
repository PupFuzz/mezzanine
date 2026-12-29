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

// The page's `--state-stalled`, held equal by the same test.
const STUCK = '#d97b6c';
const STUCK_SHADE = '#b65a4e';
const STUCK_LIGHT = '#f0a797';
const STEEL = '#dfe5ee';
const STEEL_SHADE = '#a9b4c6';

const SHACKLE = 'M7.6 13V8.6a5.4 5.4 0 0 1 10.8 0V13';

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
    padlock: Object.freeze({
        box: Object.freeze({ w: 26, h: 26 }),
        frames: Object.freeze([
            `<path d="${SHACKLE}" stroke="${LINE}" stroke-width="5.2"/>`
                + `<path d="${SHACKLE}" stroke="${STEEL_SHADE}" stroke-width="3.2"/>`
                + `<path d="M7 13V8.6a6 6 0 0 1 6-6" stroke="${STEEL}" stroke-width="1.6" stroke-linecap="round"/>`
                + `<rect x="2.6" y="11.2" width="20.8" height="14.2" rx="4.6" fill="${STUCK}" stroke="${LINE}" stroke-width="1.1"/>`
                + `<path d="M3.2 20.4C8 22.4 18 22.4 22.8 20.4V20.8A4 4 0 0 1 18.8 24.8H7.2A4 4 0 0 1 3.2 20.8Z" fill="${STUCK_SHADE}"/>`
                + `<path d="M6 13.4H14" stroke="${STUCK_LIGHT}" stroke-width="1.4" stroke-linecap="round"/>`
                + `<path d="M5.6 17.2q1.3 1.3 2.6 0M17.8 17.2q1.3 1.3 2.6 0" stroke="${LINE}" stroke-width="1" stroke-linecap="round"/>`
                + `<path d="M13 14.9a2.3 2.3 0 0 1 1.2 4.3l.7 3H11.1l.7-3A2.3 2.3 0 0 1 13 14.9Z" fill="${LINE}" stroke="${BRASS}" stroke-width=".7" stroke-linejoin="round"/>`,
        ]),
    }),
});

/** One frame of a prop as a standalone SVG document. */
export function propDocument({ box, frames }, frame) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" fill="none">${frames[frame]}</svg>`;
}
