// THE THEMES' SHARED PET — the small dog of the `pet-bed` kind (`docs/design/FLOOR.md § 6.8`), drawn once for every
// theme: its two pictures, in the colours of the theme that asks. A theme draws the basket it lies in, and hands its
// colours, its brushes (`paint.js`'s `brushes()`) and its basket's front.
//
// ⛔ A PICTURE IS ASKED FOR BY NAME AND SAYS NOTHING ABOUT WHY: `pose` is `rest`, curled up asleep, or `watch`, sitting up
// with its ears up and a small exclamation mark beside its head, and `facing` is the side it looks to. Which one is
// drawn is the scene's (`server/public/js/floor/pet.js`).
//
// ⛔ PURE, NO I/O, NO COLOUR OF ITS OWN (`paint.js`'s rules). The frame is the kind's own tile, 56 × 64 px, its foot
// centre at the origin and `y` down.

/** The tile the drawing is made for, px. A cell of another size draws it at the scale that fits. */
const TILE = Object.freeze({ w: 56, h: 64 });

/** Curled up, its nose on its paws at the right and its tail round its front. */
function atRest(pen, { line, shade, tint }, P) {
    const coat = `fill="${pen.paint(P.coat, 0.35)}" stroke="${line(P.coat)}" stroke-width=".8"`;

    return `<path d="M-20 -13C-22 -26 -11 -33 0 -32C10 -31 17 -25 17 -14C12 -8 -14 -7 -20 -13Z" ${coat}/>`
        + `<path d="M-12 -29C-4 -33 5 -31 10 -25C4 -22 -7 -23 -12 -29Z" fill="${P.ear}" opacity=".45"/>`
        + `<path d="M-15 -20C-13 -26 -9 -28 -5 -28" fill="none" stroke="${tint(P.coat, 0.55)}" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`
        // the head, laid on its paws
        + `<path d="M2 -17C1 -24 7 -28 13 -26C18 -25 21 -20 22 -16C22 -12 18 -10 13 -10C6 -10 3 -12 2 -17Z" ${coat}/>`
        + `<path d="M13 -17C17 -19 22 -17 22 -14C21 -11 17 -10 13 -11C11 -13 11 -15 13 -17Z" fill="${P.muzzle}"/>`
        + `<ellipse cx="21" cy="-16.4" rx="1.9" ry="1.5" fill="${P.nose}"/>`
        + `<path d="M11.5 -19.5q2 1.7 4.2 .2" fill="none" stroke="${P.nose}" stroke-width="1.1" stroke-linecap="round"/>`
        + `<path d="M3 -23C0 -22 -2 -16 0 -12C4 -11 7 -15 8 -20C8 -23 6 -25 3 -23Z" fill="${pen.paint(P.ear, 0.25)}" stroke="${line(P.ear)}" stroke-width=".7"/>`
        // the tail, brought round to its nose
        + `<path d="M-18 -12C-12 -7 -2 -6 7 -8.5" fill="none" stroke="${line(P.coat)}" stroke-width="6.4" stroke-linecap="round"/>`
        + `<path d="M-18 -12C-12 -7 -2 -6 7 -8.5" fill="none" stroke="${P.coat}" stroke-width="5" stroke-linecap="round"/>`
        + `<path d="M4 -8L7 -8.6" stroke="${P.muzzle}" stroke-width="4.6" stroke-linecap="round"/>`
        + `<path d="M-14 -11Q-8 -8.4 -2 -8.6" fill="none" stroke="${shade(P.coat, 0.18)}" stroke-width=".8" stroke-linecap="round" opacity=".6"/>`;
}

/** Sitting up, ears up, looking right, the mark beside its head. */
function watching(pen, { line, shade, tint }, P) {
    const coat = `fill="${pen.paint(P.coat, 0.35)}" stroke="${line(P.coat)}" stroke-width=".8" stroke-linejoin="round"`;
    const ear = (d, inner) => `<path d="${d}" fill="${pen.paint(P.ear, 0.25)}" stroke="${line(P.ear)}" stroke-width=".8" stroke-linejoin="round"/><path d="${inner}" fill="${tint(P.ear, 0.35)}"/>`;

    return `<path d="M-10 -12C-17 -14 -19 -21 -16 -26" fill="none" stroke="${line(P.coat)}" stroke-width="5.4" stroke-linecap="round"/>`
        + `<path d="M-10 -12C-17 -14 -19 -21 -16 -26" fill="none" stroke="${P.coat}" stroke-width="4" stroke-linecap="round"/>`
        + `<path d="M-16.4 -24L-16 -26" stroke="${P.muzzle}" stroke-width="3.6" stroke-linecap="round"/>`
        // haunches, chest and front legs
        + `<path d="M-12 -8C-15 -18 -9 -30 -3 -35L8 -34C11 -27 10 -16 10 -8Z" ${coat}/>`
        + `<path d="M1 -31C5 -33 8 -32 8.6 -28C9 -23 7 -18 4 -17C1 -20 -1 -27 1 -31Z" fill="${P.muzzle}"/>`
        + `<path d="M2.5 -8V-17M8 -8V-16" fill="none" stroke="${shade(P.coat, 0.3)}" stroke-width=".9" stroke-linecap="round"/>`
        + `<path d="M-9 -9C-9 -15 -4 -17 -1 -13" fill="none" stroke="${shade(P.coat, 0.3)}" stroke-width=".9" stroke-linecap="round"/>`
        + `<path d="M-3.5 -32.6Q3 -29.2 9 -32" fill="none" stroke="${line(P.collar)}" stroke-width="3.4" stroke-linecap="round"/>`
        + `<path d="M-3.5 -32.6Q3 -29.2 9 -32" fill="none" stroke="${P.collar}" stroke-width="2.2" stroke-linecap="round"/>`
        // the head, ears up
        + ear('M-6 -43C-8 -49 -8 -55 -6 -58C-1 -56 2 -52 3 -48Z', 'M-4.8 -46C-6 -50 -6 -53 -5.2 -55C-2.4 -53.4 -.6 -51 .2 -48.4Z')
        + ear('M7 -48C8 -53 11 -57 14 -58C15.6 -54 15 -48 13 -43.6Z', 'M9 -48.4C10 -51.6 11.6 -54 13 -55C13.6 -52 13 -48.8 12 -46Z')
        + `<path d="M-7.6 -41C-7.6 -48 -1.6 -51.4 4.4 -51C11 -50.8 15.4 -46.6 15.4 -40.6C15.4 -35 10.6 -31.4 4.4 -31.6C-2 -31.6 -7.6 -35 -7.6 -41Z" ${coat}/>`
        + `<path d="M3 -38.6C4 -42 7 -42.6 9 -42.4C13 -42.6 15.6 -40 15.4 -37.4C15 -33.6 11 -32 7.6 -32.4C4 -32.8 2.4 -35.6 3 -38.6Z" fill="${P.muzzle}"/>`
        + `<path d="M7.6 -50.6C7 -47 7.6 -44.6 8.8 -42.2C10 -44.8 10 -48 9.2 -50.2Z" fill="${P.muzzle}"/>`
        + `<ellipse cx="11" cy="-39.6" rx="2.3" ry="1.7" fill="${P.nose}"/>`
        + `<path d="M11 -38V-36.4M11 -36.4Q8.6 -34.4 6.8 -36M11 -36.4Q12.8 -34.8 14.2 -36.2" fill="none" stroke="${P.nose}" stroke-width=".9" stroke-linecap="round"/>`
        + [[3.4, -43.4], [13, -43.6]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.7" ry="2.1" fill="${P.nose}"/><circle cx="${x + 0.6}" cy="${y - 0.8}" r=".6" fill="${tint(P.muzzle, 0.6)}"/>`).join('')
        // the mark
        + ['stroke', 'fill'].map((part) => {
            const paint = part === 'stroke' ? `fill="none" stroke="${P.nose}" stroke-width="2.2" stroke-linejoin="round"` : `fill="${P.mark}"`;

            return `<path d="M20.4 -60.5H25L24.2 -50.5H21.2Z" ${paint}/><circle cx="22.7" cy="-46.6" r="1.9" ${paint}/>`;
        }).join('');
}

const POSES = Object.freeze({ rest: atRest, watch: watching });

/**
 * The bed and the dog in it, standing with its foot centre at `(cx, foot)` in a cell of `w × h`.
 *
 * @param {object} brush the theme's brushes: `line`, `shade`, `tint`, `rimmed` and `shadow`
 * @param {object} P the theme's `PALETTE['pet-bed']`: `coat`, `ear`, `muzzle`, `nose`, `collar`, `mark`, `cushion` and
 *        `basket`
 * @param {string} front the theme's basket front, drawn over the dog in the frame above, its rim from (−26, −15) to (26, −15)
 */
export function petBed(pen, brush, P, { w, h, cx, foot, pose, facing }, front) {
    const { line, shade, rimmed, shadow } = brush;
    const k = Math.min(w / TILE.w, h / TILE.h);
    const at = `translate(${cx} ${foot})`;
    const inside = `<ellipse cx="0" cy="-15" rx="26" ry="7.5" fill="${shade(P.basket, 0.42)}" stroke="${line(P.basket)}" stroke-width=".9"/>`
        + `<ellipse cx="0" cy="-13" rx="22.5" ry="6" fill="${pen.paint(P.cushion, 0.3)}" stroke="${line(P.cushion)}" stroke-width=".7"/>`;

    return shadow(pen, cx + 2 * k, foot, 27 * k, 4 * k, 0.32)
        + `<g transform="${at} scale(${k})">${rimmed(inside)}</g>`
        + `<g transform="${at} scale(${facing === 'left' ? -k : k} ${k})">${rimmed(POSES[pose](pen, brush, P))}</g>`
        + `<g transform="${at} scale(${k})">${rimmed(front)}</g>`;
}
