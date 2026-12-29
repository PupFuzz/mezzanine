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

// The in-tray (§ 5.1): a tray on a stand, the sheets piled in it, and the tab a full pile wears in the page's `--warn` or
// `--alarm`, held equal by the same test. A sheet is `[left, bottom, turn in degrees]`, the lowest first.
const PAPER = '#fbf6e9';
const PAPER_SHADE = '#c9bda5';
const WOOD = '#a97c50';
const WOOD_LIGHT = '#d3a877';
const WARN = '#f0b455';
const ALARM = '#d97b6c';

const STAND = `<path d="M3.4 32V41.8M12.6 32V41.8M3.4 38H12.6" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M3.4 32V41.8M12.6 32V41.8M3.4 38H12.6" stroke="${WOOD}" stroke-width="1.1" stroke-linecap="round"/>`
    + `<rect x="1" y="25" width="14" height="7" rx="1.2" fill="${WOOD}" stroke="${LINE}" stroke-width=".8"/>`;
const LIP = `<rect x=".6" y="28.6" width="14.8" height="4.4" rx="1.4" fill="${WOOD_LIGHT}" stroke="${LINE}" stroke-width=".8"/>`;

const sheet = ([x, foot, turn]) => `<rect x="${x}" y="${foot - 2.2}" width="11.4" height="2.2" rx=".5" transform="rotate(${turn} ${x + 5.7} ${foot - 1.1})" fill="${PAPER}" stroke="${PAPER_SHADE}" stroke-width=".5"/>`;
const tab = (colour, x, y) => `<path d="M${x} ${y}h6.6v5.4l-3.3-1.7l-3.3 1.7Z" fill="${colour}" stroke="${LINE}" stroke-width=".8" stroke-linejoin="round"/>`;

const inTray = (sheets, mark = '') => Object.freeze({
    box: Object.freeze({ w: 16, h: 43 }),
    frames: Object.freeze([STAND + sheets.map(sheet).join('') + mark + LIP]),
});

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
    'tray-empty': inTray([]),
    'tray-few': inTray([[2.3, 29, 0], [2.6, 26.8, -2], [2, 24.6, 3]]),
    'tray-pile': inTray(
        [[2.3, 29, 0], [2.7, 26.9, -2], [1.9, 24.8, 2], [2.5, 22.7, 0], [2.1, 20.6, -3], [2.7, 18.5, 1], [2.2, 16.4, -1]],
        tab(WARN, 8, 14.4),
    ),
    'tray-full': inTray(
        [[2.3, 29, 0], [2.8, 26.9, -3], [1.8, 24.8, 3], [2.7, 22.7, -2], [3.2, 20.6, 4], [2.4, 18.5, -4], [1.6, 16.4, 3], [1.2, 14.3, -5],
            [1.9, 12.2, 4], [2.9, 10, -6], [3.5, 7.8, 7], [2.7, 5.2, -9]],
        tab(ALARM, 8.4, 4.4),
    ),
});

/** One frame of a prop as a standalone SVG document. */
export function propDocument({ box, frames }, frame) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" fill="none">${frames[frame]}</svg>`;
}
