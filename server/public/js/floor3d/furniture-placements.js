/**
 * WHERE THE 3-D FLOOR's FURNITURE STANDS — the world's pieces and desks (`floor/floor-world.js`) read into placements, by
 * kind, for `floor3d/furniture.js` to instance. Pure, no DOM and no Three, so `snack-dressing-probe.mjs` reads it under
 * node. `docs/design/plan-13033-stage2-3d-floor.md` § 3.4.
 *
 * A placement is `{ at, w, h, d?, turn?, anchor?, plan? }`: centred across on `at`, its foot at `at.y`, `w` across and
 * `h` up (`d` deep, or as deep as its model's plan keeps it at `w`), turned `turn` radians about `y`; in depth its back
 * (`anchor: 'back'`) or its front (`'front'`) on `at`, or centred on it with no `anchor`; and with an anchor, its body
 * shrunk in plan, never in height, to fit inside `plan` (`{ w, d }`, across and deep in its own frame) where it would
 * not — rule W's placement (`floor-world.js`'s piece; plan § 15.3). A restroom door set into a side wall also carries
 * its `facing`, the wall's thickness (`wall`) and its `flag`, which its theme's part list is drawn from.
 * A desk's chair is the one fitted round the body drawn on it where there is one (`chairs`, each measured from the desk's
 * own chair, so it stands where its desk does), else the world's.
 * A placement at a desk also carries the desk's key (`desk`), its `lighting` and its `art_fade` (`floor/floor-world.js`'s
 * desk), which `furniture.js` draws it under; a standing piece carries none of them.
 *
 * ⛔ A DRESSED PIECE STANDS AS TWO PLACEMENTS: the kit's piece fitted to the height and depth its dressing gives — the
 * theme's 2-D table top, not the tile's height, which holds what stands on it too — and the dressing under
 * `dressingOf(kind)` at the piece's own foot and size, which the theme lays out on that top.
 */

import { CHAIR, UNIT } from '../floor/floor-world.js';

/** The key a dressed kind's dressing is placed under. */
export function dressingOf(kind) {
    return `${kind}+dressing`;
}

/**
 * The inputs a theme's `piece3d()` and `dressing3d()` are called with for a placement: its size, and a picture px's — and
 * a side door's `facing`, `wall` and `flag`, and the pet's `pose`. A part list is a function of these alone, so placements with equal inputs
 * share one geometry.
 */
export function inputsOf(p) {
    return { w: p.w, h: p.h, px: 1 / UNIT, ...(p.facing === undefined ? {} : { facing: p.facing, wall: p.wall, flag: p.flag }), ...(p.pose === undefined ? {} : { pose: p.pose }) };
}

/**
 * A desk's monitor (its `parts.monitor`, not `null`): on the desk's top, facing its sitter (the operator's Q4 answer) —
 * the placement `monitor-screen.js` lays the desk's screen picture on as well.
 */
export function monitorPlacement({ slab, parts }) {
    return { at: { ...parts.monitor.at, y: slab.top }, w: parts.monitor.w, h: parts.monitor.h * 0.6, turn: Math.PI };
}

/**
 * How deep each piece on a desk's top stands, over how wide — its model's box (the kind map's `MODELS`), which `fitted()`
 * keeps when it fits the piece to its width. `seated-body-probe.mjs` re-measures the models and reds when one drifts.
 */
export const ON_DESK_DEPTH = Object.freeze({ monitorFrame: 0.264851, deskProps: 1.154701 });

/**
 * What stands on a desk's top, by kind — its monitor (`monitorPlacement()`) and its lamp at the left — each a
 * placement, or `null` where the scene draws the desk without it.
 */
export function onDesk(desk) {
    const { slab, parts } = desk;

    return {
        monitorFrame: parts.monitor === null ? null : monitorPlacement(desk),
        deskProps: parts.props === null ? null : { at: { ...parts.props.at, x: slab.left + parts.props.w * 0.35, y: slab.top }, w: parts.props.w * 0.4, h: parts.props.h * 0.8 },
    };
}

/**
 * What the world places: kind → `[placement]`.
 *
 * @param {object} world the floor's world
 * @param {list<string>} dressed the kind map's `DRESSED`
 * @param {function|null} dressing the theme's `dressing3d()`, or `null` where no theme exports one
 * @param {Map<string, object>} [chairs] desk key → its chair fitted round the body drawn on it (`floor3d/seat-fit.js`'s
 *        `chair`, its `at` from the desk's own chair's); a desk not in it stands the world's chair (`desk.chair`)
 * @returns {Map<string, list<object>>}
 */
export function placementsOf(world, dressed, dressing, chairs = new Map()) {
    const by = new Map();
    const add = (kind, p) => by.set(kind, [...(by.get(kind) ?? []), p]);

    for (const piece of world.pieces) {
        const p = {
            at: piece.at,
            w: piece.w,
            h: piece.h,
            ...(piece.turn === undefined ? {} : { turn: piece.turn }),
            ...(piece.anchor === undefined ? {} : { anchor: piece.anchor, plan: piece.plan }),
            ...(piece.facing === undefined ? {} : { facing: piece.facing, wall: piece.wall, flag: piece.flag }),
            ...(piece.pose === undefined ? {} : { pose: piece.pose }),
        };
        const dress = dressed.includes(piece.kind) && dressing !== null ? dressing(piece.kind, inputsOf(p)) : null;

        if (dress === null) {
            add(piece.kind, p);
        } else {
            add(piece.kind, { ...p, h: dress.top, d: dress.d });
            add(dressingOf(piece.kind), p);
        }
    }

    for (const desk of world.desks) {
        const { slab, parts } = desk;
        // Every piece at a desk is art, lit as its desk's is (§ 7.3's treatment and § 7.4's fade, `desk-light.js`), and says which desk it is.
        const atDesk = (kind, p) => add(kind, { ...p, desk: desk.key, lighting: desk.lighting, art_fade: desk.art_fade });
        const centre = { x: (slab.left + slab.right) / 2, y: 0, z: (slab.back + slab.front) / 2 };
        const depth = slab.front - slab.back;

        // The chair under its sitter: fitted round the body drawn on it, or round its frame (the world's).
        const fitted = chairs.get(desk.key);
        const chair = desk.chair === null || fitted === undefined ? desk.chair : {
            ...fitted,
            at: { x: desk.chair.at.x + fitted.at.x, y: desk.chair.at.y + fitted.at.y, z: desk.chair.at.z + fitted.at.z },
        };

        if (desk.placeholder) {
            atDesk('placeholder', { at: centre, w: slab.right - slab.left, h: slab.top, d: depth });

            // its character's seat (§ 9 F14): a plain block, as wide and deep as its chair, up to its cushion's top
            if (chair !== null) {
                atDesk('placeholder', { ...chair, h: (chair.h * CHAIR.seat.y) / CHAIR.h });
            }

            continue;
        }

        // The drawers toward the sitter: the desk's model, whose front they are, is turned to face the band.
        atDesk('desk', { at: centre, w: slab.right - slab.left, h: slab.top, d: depth, turn: Math.PI });

        if (chair !== null) {
            atDesk('chair', chair);
        }

        for (const [kind, p] of Object.entries(onDesk(desk))) {
            if (p !== null) {
                atDesk(kind, p);
            }
        }

        // A couch a row of the side table's seats, each as long and turned as the world lays it.
        for (const couch of parts.sideTable ?? []) {
            atDesk('sideTable', { at: couch.at, w: couch.w, h: couch.h, d: couch.d, turn: couch.turn });
        }
    }

    return by;
}
