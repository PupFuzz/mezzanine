// The props a desk stands because of what its agent is doing (`docs/design/FLOOR.md` § 10.6, § 6.9): art and nothing else, one
// set for every theme. Which prop, where, and whether it moves are the scene's (`floor/desk-layout.js`).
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

const CREAM = '#fffaf0';

const SHACKLE = 'M7.6 13V8.6a5.4 5.4 0 0 1 10.8 0V13';

// The padlock in its pale rim, which keeps it off whatever wood or stripe is behind it.
const PADLOCK = `<path d="${SHACKLE}" stroke="${CREAM}" stroke-width="8.6" stroke-linecap="round"/>`
    + `<rect x="1" y="9.6" width="24" height="17.4" rx="6" fill="${CREAM}"/>`
    + `<path d="${SHACKLE}" stroke="${LINE}" stroke-width="5.2"/>`
    + `<path d="${SHACKLE}" stroke="${STEEL_SHADE}" stroke-width="3.2"/>`
    + `<path d="M7 13V8.6a6 6 0 0 1 6-6" stroke="${STEEL}" stroke-width="1.6" stroke-linecap="round"/>`
    + `<rect x="2.6" y="11.2" width="20.8" height="14.2" rx="4.6" fill="${STUCK}" stroke="${LINE}" stroke-width="1.1"/>`
    + `<path d="M3.2 20.4C8 22.4 18 22.4 22.8 20.4V20.8A4 4 0 0 1 18.8 24.8H7.2A4 4 0 0 1 3.2 20.8Z" fill="${STUCK_SHADE}"/>`
    + `<path d="M6 13.4H14" stroke="${STUCK_LIGHT}" stroke-width="1.4" stroke-linecap="round"/>`
    + `<path d="M5.6 17.2q1.3 1.3 2.6 0M17.8 17.2q1.3 1.3 2.6 0" stroke="${LINE}" stroke-width="1" stroke-linecap="round"/>`
    + `<path d="M13 14.9a2.3 2.3 0 0 1 1.2 4.3l.7 3H11.1l.7-3A2.3 2.3 0 0 1 13 14.9Z" fill="${LINE}" stroke="${BRASS}" stroke-width=".7" stroke-linejoin="round"/>`;

/** The star's opacity at each loop frame of its twinkle (§ 12's *Strap twinkle*): bright on the first, its still. */
const TWINKLE = Object.freeze(Array.from({ length: 10 }, (_, i) => Number((0.625 + 0.375 * Math.cos((2 * Math.PI * i) / 10)).toFixed(3))));

// The strap's buckle: the padlock at 1.66 times its own size, and the star at its shoulder.
const buckle = (level) => `<g transform="translate(0 2) scale(1.66)">${PADLOCK}</g>`
    + `<path d="M51.6 9.5L53.42 14.18L58.1 16L53.42 17.82L51.6 22.5L49.78 17.82L45.1 16L49.78 14.18Z" fill="${CREAM}" stroke="${LINE}" stroke-width=".8" stroke-linejoin="round" opacity="${level}"/>`;

// The strap across the desk's front (§ 5.1), in the box of the desk's width it is drawn in. The stripes are wide and at a
// ribbon's slant, so they read as candy and not as hazard tape, and the band ends on the desk's front, inside its top's overhang.
const STRAP_BOX = Object.freeze({ w: 180, h: 47 });
const BUCKLE_X = 68.4;
const STRIPES = `<defs><pattern id="candy" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="9" height="9" fill="${STUCK}"/><rect width="4" height="9" fill="${CREAM}"/></pattern></defs>`;
const BAND = `${STRIPES}<rect x="4.05" y="23.55" width="171.9" height="13.9" fill="url(#candy)" stroke="${LINE}" stroke-width="1.1"/>`;

/** The strap with no buckle, where it lies in the whole strap's box: what the 3-D floor lays on a desk's front, its padlock standing there as a label. */
export const STRAP_BAND = Object.freeze({ box: STRAP_BOX, frames: Object.freeze([BAND]) });

// The in-tray (§ 5.1): a tray on a stand, the sheets piled in it, and the tab a full pile wears in the page's `--warn` or
// `--alarm`, held equal by the same test. A sheet is `[left, bottom, turn in degrees]`, the lowest first.
const TRAY_PAPER = '#fbf6e9';
const TRAY_PAPER_SHADE = '#c9bda5';
const WOOD = '#a97c50';
const WOOD_LIGHT = '#d3a877';
const WARN = '#f0b455';
const ALARM = '#d97b6c';

const STAND = `<path d="M3.4 32V41.8M12.6 32V41.8M3.4 38H12.6" stroke="${LINE}" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M3.4 32V41.8M12.6 32V41.8M3.4 38H12.6" stroke="${WOOD}" stroke-width="1.1" stroke-linecap="round"/>`
    + `<rect x="1" y="25" width="14" height="7" rx="1.2" fill="${WOOD}" stroke="${LINE}" stroke-width=".8"/>`;
const LIP = `<rect x=".6" y="28.6" width="14.8" height="4.4" rx="1.4" fill="${WOOD_LIGHT}" stroke="${LINE}" stroke-width=".8"/>`;

const sheet = ([x, foot, turn]) => `<rect x="${x}" y="${foot - 2.2}" width="11.4" height="2.2" rx=".5" transform="rotate(${turn} ${x + 5.7} ${foot - 1.1})" fill="${TRAY_PAPER}" stroke="${TRAY_PAPER_SHADE}" stroke-width=".5"/>`;
const tab = (colour, x, y) => `<path d="M${x} ${y}h6.6v5.4l-3.3-1.7l-3.3 1.7Z" fill="${colour}" stroke="${LINE}" stroke-width=".8" stroke-linejoin="round"/>`;

const inTray = (sheets, mark = '') => Object.freeze({
    box: Object.freeze({ w: 16, h: 43 }),
    frames: Object.freeze([STAND + sheets.map(sheet).join('') + mark + LIP]),
});

const cloth = (outline, fold) => `<path d="${outline}" fill="${WAITING}" stroke="${LINE}" stroke-width=".9" stroke-linejoin="round"/>`
    + `<path d="${fold}" fill="${WAITING_SHADE}"/>`;

const PAPER = CREAM;
const PAPER_SHADE = '#e9dcc4';
const INK = '#9a8f80';
const TEAL = '#74d1c6';
const AMBER = '#f2c44a';
const AMBER_SHADE = '#d39c2b';
const LEAF = '#4fae72';
const ROSE = '#e58b8b';

/** The square every work act's prop is drawn in. */
const ACT_BOX = Object.freeze({ w: 26, h: 26 });

const edged = (d, fill, width = 1.1) => `<path d="${d}" fill="${fill}" stroke="${LINE}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const drawnLine = (d, colour, width) => `<path d="${d}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const act = (...frames) => Object.freeze({ box: ACT_BOX, frames: Object.freeze(frames) });

// A pencil by its tip, leaning to the right.
const pencil = (x, y) => `<g transform="translate(${x} ${y}) rotate(28)">`
    + edged('M-2.1 -5V-15.4A2.1 2.1 0 0 1 2.1 -15.4V-5L0 0Z', AMBER, 1)
    + `<path d="M.5 -5V-13.4H2.1V-5Z" fill="${AMBER_SHADE}"/>`
    + `<path d="M-2.1 -5L0 0L2.1 -5Z" fill="${PAPER}" stroke="${LINE}" stroke-width=".8" stroke-linejoin="round"/>`
    + `<path d="M-.8 -1.9L0 0L.8 -1.9Z" fill="${LINE}"/>`
    + `<path d="M-2.1 -13.4V-15.4A2.1 2.1 0 0 1 2.1 -15.4V-13.4Z" fill="${ROSE}" stroke="${LINE}" stroke-width=".8"/></g>`;

const SHEET = edged('M2.4 7.4H14.6L18.6 11.4V23.6A1.4 1.4 0 0 1 17.2 25H3.8A1.4 1.4 0 0 1 2.4 23.6Z', PAPER)
    + edged('M14.6 7.4V11.4H18.6Z', PAPER_SHADE, 0.8)
    + drawnLine('M5.2 12.6H12M5.2 16.2H15.4', INK, 1.3);

const BOOK = edged('M1 11.4Q1 10.2 2.4 10.2H23.6Q25 10.2 25 11.4V24Q25 25.2 23.6 25.2H2.4Q1 25.2 1 24Z', ROSE)
    + edged('M2.8 9.4Q8.6 6.8 13 9.8V23.8Q8.6 21 2.8 23.2Z', PAPER)
    + edged('M23.2 9.4Q17.4 6.8 13 9.8V23.8Q17.4 21 23.2 23.2Z', PAPER)
    + drawnLine('M5.2 12.4q2.8 -1 5.4 .1M5.2 15.6q2.8 -1 5.4 .1M5.2 18.8q2.8 -1 5.4 .1', INK, 1.1);

const PAGE = edged('M2.4 5.8A1.4 1.4 0 0 1 3.8 4.4H20.2A1.4 1.4 0 0 1 21.6 5.8V23.6A1.4 1.4 0 0 1 20.2 25H3.8A1.4 1.4 0 0 1 2.4 23.6Z', PAPER)
    + drawnLine('M5.4 8.4H18.6M5.4 12.2H18.6M5.4 16H18.6M5.4 19.8H14', INK, 1.2);

// A magnifier by the middle of its lens.
const magnifier = (x, y) => drawnLine(`M${x + 3.6} ${y + 3.6}L${x + 8} ${y + 8}`, LINE, 4)
    + drawnLine(`M${x + 4.4} ${y + 4.4}L${x + 7.8} ${y + 7.8}`, BRASS, 1.9)
    + `<circle cx="${x}" cy="${y}" r="5.4" fill="#d6eef5" fill-opacity=".72" stroke="${LINE}" stroke-width="2.6"/>`
    + `<circle cx="${x}" cy="${y}" r="5.4" stroke="${STEEL}" stroke-width="1"/>`
    + drawnLine(`M${x - 2.6} ${y - .6}A2.8 2.8 0 0 1 ${x - .4} ${y - 2.6}`, '#ffffff', 1.2);

const globe = (meridian, land) => edged('M7.4 25L9 22.6H17L18.6 25Z', BRASS)
    + drawnLine('M20.4 4.2A11 11 0 0 1 13 22.4', LINE, 2.8) + drawnLine('M20.4 4.2A11 11 0 0 1 13 22.4', BRASS, 1.3)
    + `<circle cx="12.2" cy="11.4" r="9.4" fill="#8ccbe6" stroke="${LINE}" stroke-width="1.1"/>`
    + `<path d="${land}" fill="${LEAF}"/>`
    + `<ellipse cx="12.2" cy="11.4" rx="${meridian}" ry="9.4" stroke="#ffffff" stroke-opacity=".75" stroke-width=".9"/>`
    + drawnLine('M2.9 11.4H21.5', '#ffffff', 0.7)
    + `<circle cx="12.2" cy="11.4" r="9.4" stroke="${LINE}" stroke-width="1.1"/>`
    + drawnLine('M5.8 7.6A7.4 7.4 0 0 1 9 4.8', '#ffffff', 1.4);

const cog = (turn) => {
    const teeth = (reach) => [0, 45, 90, 135].map((a) => `<path d="M0 -${reach}V${reach}" transform="rotate(${a + turn})"/>`).join('');

    return `<g transform="translate(18.6 8)"><g stroke="${LINE}" stroke-width="4">${teeth(6.4)}</g><g stroke="${AMBER}" stroke-width="2.2">${teeth(5.5)}</g>`
        + `<circle r="4.7" fill="${AMBER}"/><circle r="1.9" fill="${PAPER}" stroke="${LINE}" stroke-width="1"/></g>`;
};

const TERMINAL = edged('M1.4 11.2A2.2 2.2 0 0 1 3.6 9H20.4A2.2 2.2 0 0 1 22.6 11.2V22.8A2.2 2.2 0 0 1 20.4 25H3.6A2.2 2.2 0 0 1 1.4 22.8Z', '#2c3850')
    + `<path d="M2 11.4A1.8 1.8 0 0 1 3.8 9.6H20.2A1.8 1.8 0 0 1 22 11.4V12.6H2Z" fill="#4b5c7e"/>`
    + drawnLine('M5 15.8L8.2 18.6L5 21.4', TEAL, 1.9);

const tick = (y) => drawnLine(`M6.8 ${y}l1.6 1.7l2.8 -3.4`, LEAF, 1.9);

const CLIPBOARD = edged('M3.2 5.6A1.8 1.8 0 0 1 5 3.8H20.4A1.8 1.8 0 0 1 22.2 5.6V23.4A1.8 1.8 0 0 1 20.4 25.2H5A1.8 1.8 0 0 1 3.2 23.4Z', '#c98f5a')
    + `<path d="M5.2 6.4H20.2V23.2H5.2Z" fill="${PAPER}"/>`
    + edged('M8.8 6.8V3.6A1 1 0 0 1 9.8 2.6H10.8A2 2 0 0 1 14.6 2.6H15.6A1 1 0 0 1 16.6 3.6V6.8Z', STEEL_SHADE, 1)
    + drawnLine('M13.4 11H17.8M13.4 15.6H17.8M13.4 20.2H17.8', INK, 1.3)
    + tick(10.8);

const QUESTION_CARD = edged('M4 25.2L6 4.6A1.8 1.8 0 0 1 7.8 3H18.2A1.8 1.8 0 0 1 20 4.6L22 25.2Z', PAPER)
    + `<path d="M4.6 22.4H21.2L21.4 24.6H4.4Z" fill="${PAPER_SHADE}"/>`
    + drawnLine('M9.6 10A3.5 3.5 0 1 1 14.6 13.1Q13 13.9 13 15.8', '#5b6fb5', 2.6)
    + '<circle cx="13" cy="19.6" r="1.6" fill="#5b6fb5"/>';

// A wrench by the middle of its handle.
const wrench = (x, y, turn) => {
    const shape = 'M-1.5 6.4V-3.2A3.9 3.9 0 0 1 -2.4 -9.2V-6.2L0 -4.9L2.4 -6.2V-9.2A3.9 3.9 0 0 1 1.5 -3.2V6.4A1.5 1.5 0 0 1 -1.5 6.4Z';

    return `<g transform="translate(${x} ${y}) rotate(${turn})">${edged(shape, STEEL, 1)}${drawnLine('M.6 -2.4V5.8', STEEL_SHADE, 0.9)}</g>`;
};

const TOOLBOX = edged('M1.6 14.4A1.6 1.6 0 0 1 3.2 12.8H22.8A1.6 1.6 0 0 1 24.4 14.4V23.6A1.6 1.6 0 0 1 22.8 25.2H3.2A1.6 1.6 0 0 1 1.6 23.6Z', '#cf5f4d')
    + '<path d="M2.2 14.5A1 1 0 0 1 3.2 13.4H22.8A1 1 0 0 1 23.8 14.5V17H2.2Z" fill="#e98370"/>'
    + drawnLine('M1.9 17.2H24.1', LINE, 1)
    + edged('M10.8 15.6H15.2V19.4H10.8Z', AMBER, 1);

const folder = (x) => `<g transform="translate(${x} 0)">${edged('M1.6 10.4A1.4 1.4 0 0 1 3 9H8.4L10.4 11.2H18.4A1.4 1.4 0 0 1 19.8 12.6V23.6A1.4 1.4 0 0 1 18.4 25H3A1.4 1.4 0 0 1 1.6 23.6Z', AMBER_SHADE)}`
    + edged('M4.2 12.4H17.2V22H4.2Z', PAPER, 0.8)
    + `${edged('M1.6 15.4A1.2 1.2 0 0 1 2.8 14.2H18.6A1.2 1.2 0 0 1 19.8 15.4V23.6A1.4 1.4 0 0 1 18.4 25H3A1.4 1.4 0 0 1 1.6 23.6Z', AMBER)}`
    + `${drawnLine('M4 16.8H10', '#fff0b8', 1.4)}</g>`;

/** Every prop, by name (`strap` the 2-D floor's, `padlock` its buckle alone, the 3-D floor's label): `box`, the size of its rect on the desk, and `frames`, SVG fragments drawn in that box. */
export const ACT_PROPS = Object.freeze({
    pennant: Object.freeze({
        box: Object.freeze({ w: 12, h: 46 }),
        frames: Object.freeze([
            cloth('M3.2 4.6C5.6 3 8 6.2 11.4 9.6C8.6 12.4 6.4 18.6 3.2 21Z', 'M3.8 14.6C6 13.6 8 11.4 10.4 9.8C8.2 12.4 6.2 17.6 3.8 19.8Z') + POLE,
            cloth('M3.2 4.6C5.4 7.2 8.2 7.8 11.4 15.6C8.4 13.8 5.8 18.2 3.2 21Z', 'M3.8 15.8C6 14.2 8 13 10.4 14.4C8 13.6 5.8 17.2 3.8 19.6Z') + POLE,
        ]),
    }),
    strap: Object.freeze({ box: STRAP_BOX, frames: Object.freeze(TWINKLE.map((level) => `${BAND}<g transform="translate(${BUCKLE_X} 0)">${buckle(level)}</g>`)) }),
    padlock: Object.freeze({ box: Object.freeze({ w: 60, h: 47 }), frames: Object.freeze(TWINKLE.map(buckle)) }),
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
    write: act(SHEET + pencil(13.6, 21), SHEET + drawnLine('M5.2 19.8H14', INK, 1.3) + pencil(15.4, 21)),
    read: act(
        BOOK + drawnLine('M15.4 12.5q2.8 -1.1 5.4 -.1M15.4 15.7q2.8 -1.1 5.4 -.1M15.4 18.9q2.8 -1.1 5.4 -.1', INK, 1.1),
        BOOK + drawnLine('M19 15.4q1 -.2 1.8 .2M18.4 18.6q1.4 -.3 2.4 .2', INK, 1.1) + edged('M13 9.8Q14.4 2.4 20.8 3.4V17.4Q15.4 17 13 23.8Z', PAPER_SHADE),
    ),
    search: act(
        PAGE + drawnLine('M5.4 12.2H12.6', AMBER, 2.8) + magnifier(9.4, 10.8),
        PAGE + drawnLine('M10 16H18.6', AMBER, 2.8) + magnifier(16, 15.4),
    ),
    browse: act(
        globe(3.6, 'M4.6 8.2Q7 4.2 10.4 5.4Q11.4 8 8.8 9.4Q7.4 12.4 5.4 11.4ZM14 12.8Q17.6 11.6 19.4 13.6Q17.6 18 14.6 18.4Q12.8 15.6 14 12.8Z'),
        globe(7, 'M8.4 7.4Q11 3.2 15 4.6Q16.4 7.6 13.4 9.2Q11.6 12.2 9 11.2ZM17.6 12.4Q19.8 11.4 21 12.4Q19.8 16.4 18 17.6Q16.4 15.2 17.6 12.4ZM4 13.6Q6.2 13 7 15Q6.8 17 6 17.6Q4.4 15.8 4 13.6Z'),
    ),
    run: act(TERMINAL + drawnLine('M10.6 21.6H14.8', TEAL, 1.9) + cog(0), TERMINAL + cog(22.5)),
    plan: act(CLIPBOARD, CLIPBOARD + tick(15.4)),
    question: act(QUESTION_CARD),
    tool: act(wrench(14.6, 10.6, 64) + TOOLBOX, wrench(15.4, 10.9, 28) + TOOLBOX),
    delegate: act(folder(0), folder(4.6) + drawnLine('M.9 14.4H3.4M.9 19.4H4', LINE, 1.3)),
});

/** One frame of a prop as a standalone SVG document. */
export function propDocument({ box, frames }, frame) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" fill="none">${frames[frame]}</svg>`;
}
