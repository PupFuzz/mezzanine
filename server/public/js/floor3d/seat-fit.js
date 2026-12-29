/**
 * A SITTER ON ITS CHAIR — how the 3-D floor seats a desk's character (`docs/design/plan-13033-stage2-3d-floor.md`
 * § 16): its body on its chair's seat with its legs forward (`SEATED`), in every pose it shows at its
 * desk; its chair fitted round it; and how it sleeps — slumped forward onto the desk or leaning back in the chair.
 * Measured off the creature as built (`floor3d/creature-paint.js`), once per body and desk shape, so a big-headed or a wide species
 * is fitted as it is drawn rather than by a figure kept for it. A fit is measured from its desk's own chair (`deskFrame()`),
 * so it holds wherever that desk stands on the floor, until the desk itself changes (`fits()`).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ NOTHING OF A SEATED BODY IS INSIDE ITS DESK OR ITS CHAIR, AWAKE OR ASLEEP. Awake, in every pose of `awakePoses()`: its
 * lowest point on the seat's top; moved back from the desk's back edge where it would reach past it; and its chair as
 * wide as puts each arm `CLEARANCE` outside it, its back pad `CLEARANCE` behind it (`chairAt()`). Asleep: the largest
 * pitch, in whole degrees, at which no point is inside the desk's box, the chair's boxes (`chairSolids()`) or what stands
 * on the desk, forward and back.
 *
 * ⛔ ITS WHOLE FACE IS OVER ITS DESK, AWAKE: the seat stands at the 2-D floor's height (`SEAT_Y_U`), raised for a body
 * whose face patch would sit lower than `FACE_CLEAR` over the desk's top in any pose of `awakePoses()`. `tests/Feature/Floor/seated-body-probe.mjs` holds every species to it against the furniture as stood.
 *
 * ⛔ WHICH WAY A SITTER SLEEPS IS ONE RULE (`chooseLean()`): forward onto the desk where the forward lean brings the head
 * down onto the desk's top — its lowest point over the desk within `REST` of it — and leaning back in the chair
 * otherwise, as a head that cannot reach the desk would hang over it.
 */

import { Matrix4, Vector3 } from '../vendor/three/three.module.js';
import { PICTURE_OF_ACT } from '../desk/work-act.js';
import { SEAT_Y_U, chairAt, chairSolids } from '../floor/floor-world.js';
import { ON_DESK_DEPTH, onDesk } from './furniture-placements.js';

/**
 * The poses a sitter shows awake: its states' (`desk/desk-poses.js`'s, `stand` for one the tree has no pose of) and every
 * pose of every work act's clip. Each is seated clear of its furniture.
 */
export const awakePoses = (C) => [...new Set(['stand', 'present', 'at-keyboard', 'raised-hand', 'head-in-hands', ...Object.values(PICTURE_OF_ACT).flatMap(({ clip }) => C.CLIPS[clip])])];

/** The gap left between a seated body and its chair's arms and back pad, and the desk's back edge, units. */
export const CLEARANCE = 0.01;

/** How far above the desk's top a sitter's whole face stands, awake, units: its chair is raised where it would not. */
export const FACE_CLEAR = 0.02;

/** How far above the desk's top the forward sleeper's head may stop and still read as resting on it, units. */
export const REST = 0.03;

/** The largest pitch tried for each lean, degrees: past it a body is folded, not slumped. */
const MAX_PITCH = Object.freeze({ forward: 70, back: 30 });

/** The pitch step a lean is first tried at, degrees, before it is refined by single degrees. */
const STRIDE = 5;

/** How far inside a box a point must be to count as inside it, units — a point on a face is not. */
const EPS = 1e-4;

const HEAD = Object.freeze(['head', 'featureL', 'featureR']);

/**
 * The creature's points as its bones carry them: each vertex of its body (the first material group — never a snack prop,
 * drawn only in hand) in its bone's own frame, so a pose's points are its bones' matrices applied (every vertex is bound
 * to one bone at full weight).
 */
function bodyPoints(creature, C) {
    const { mesh } = creature;
    const g = mesh.geometry;
    const position = g.getAttribute('position');
    const skin = g.getAttribute('skinIndex');
    const [first] = g.groups;
    const count = first === undefined ? position.count : first.count;
    const start = first === undefined ? 0 : first.start;
    const local = new Float32Array(count * 3);
    const bone = new Uint8Array(count);
    const v = new Vector3();
    const to = C.BONES.map((_, b) => new Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[b], mesh.bindMatrix));

    for (let i = 0; i < count; i++) {
        const b = skin.getX(start + i);

        v.fromBufferAttribute(position, start + i).applyMatrix4(to[b]);
        local.set([v.x, v.y, v.z], i * 3);
        bone[i] = b;
    }

    return { local, bone, count, head: new Set(HEAD.map((n) => C.BONES.indexOf(n))) };
}

/** Whether `p` is inside the box `{ min, max }` by more than `EPS` on every axis. */
const inside = (b, x, y, z) => x > b.min.x + EPS && x < b.max.x - EPS && y > b.min.y + EPS && y < b.max.y - EPS && z > b.min.z + EPS && z < b.max.z - EPS;

/** A length to the millionth of a unit: the same desk elsewhere on the floor reads the same, whatever its sums rounded to. */
const settled = (n) => Math.round(n * 1e6) / 1e6;

/**
 * All a fit reads of a desk in the world (`floor/floor-world.js`'s), across and in depth from its own chair's foot
 * (`chair.at`): its slab, its chair's room, its sitter's foot, and the box of each thing on its top, as fitted to its placement.
 */
function deskFrame(placed) {
    const [x0, z0] = [placed.chair.at.x, placed.chair.at.z];
    const x = (n) => settled(n - x0);
    const z = (n) => settled(n - z0);
    const { slab, seat, sitter } = placed;

    return {
        slab: { left: x(slab.left), right: x(slab.right), back: z(slab.back), front: z(slab.front), top: slab.top },
        seat: { half: settled(seat.half), padFront: z(seat.padFront) },
        at: { x: x(sitter.at.x), y: sitter.at.y, z: z(sitter.at.z) },
        items: Object.entries(onDesk(placed)).filter(([, p]) => p !== null).map(([kind, p]) => {
            const d = (p.w * ON_DESK_DEPTH[kind]) / 2;

            return { min: { x: x(p.at.x - p.w / 2), y: p.at.y, z: z(p.at.z - d) }, max: { x: x(p.at.x + p.w / 2), y: p.at.y + p.h, z: z(p.at.z + d) } };
        }),
    };
}

/**
 * The fit of one sitter: its creature (built, not yet placed), the character tree, and its desk in the world
 * (`floor/floor-world.js`'s), read through `deskFrame()` alone.
 *
 * @returns {{seat: number, lift: number, shift: number, chair: object, sleep: {lean: string, pitch: number, rest: number|null},
 *          fits: function(object): boolean, pose: function(string): object}} `seat` its seat's top, units; `lift` and
 *          `shift` the root's move, units, up onto the seat and back from the desk; `chair` its chair's placement, its
 *          `at` measured from the desk's own chair's (`placementsOf()` stands it); `sleep` the lean chosen, its pitch
 *          and, forward, how far its head stops above the desk's top; `fits(desk)` whether the world's `desk` reads as
 *          the one measured; `pose(name)` the seated form of a pose `name` — `asleep` the lean chosen
 */
export function seatFit(creature, C, placed) {
    const { mesh } = creature;
    const desk = deskFrame(placed);
    const { slab, at, items } = desk;
    const measured = JSON.stringify(desk);
    const k = mesh.scale.y;
    const pts = bodyPoints(creature, C);
    const world = new Float32Array(pts.count * 3);

    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.set(0, 0, 0);

    /** The points of the pose map `P`, world units, into `world`. */
    const read = (P) => {
        creature.pose(P);
        mesh.updateMatrixWorld(true);
        const e = mesh.skeleton.bones.map((b) => b.matrixWorld.elements.slice());

        for (let i = 0; i < pts.count; i++) {
            const [x, y, z] = [pts.local[i * 3], pts.local[i * 3 + 1], pts.local[i * 3 + 2]];
            const a = e[pts.bone[i]];

            world[i * 3] = a[0] * x + a[4] * y + a[8] * z + a[12];
            world[i * 3 + 1] = a[1] * x + a[5] * y + a[9] * z + a[13];
            world[i * 3 + 2] = a[2] * x + a[6] * y + a[10] * z + a[14];
        }

        return world;
    };

    /** The seated form of the pose map `P`: the legs forward, the root moved `lift` up and `shift` back. */
    const seated = (P, lift, shift) => ({ ...P, ...C.SEATED, root: { ...(P.root ?? {}), at: [0, lift / k, shift / k] } });

    // ── awake: on the seat, clear of the desk, and the chair round it ──
    const awake = awakePoses(C).map((name) => read(seated(C.POSES[name], 0, 0)).slice());
    const each = (f) => {
        for (const w of awake) {
            for (let i = 0; i < pts.count; i++) {
                f(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]);
            }
        }
    };
    let low = Infinity;
    let faceLow = Infinity;
    const face = creature.facePatch;

    each((x, y) => { low = Math.min(low, y); });

    for (const w of awake) {
        for (let i = face.start; i < face.start + face.count; i++) {
            faceLow = Math.min(faceLow, w[i * 3 + 1]);
        }
    }

    // the seat at the 2-D floor's height, or raised as far as puts the whole face `FACE_CLEAR` over the desk's top
    const seat = Math.max(SEAT_Y_U, slab.top + FACE_CLEAR - (faceLow - low));
    const lift = seat - low;
    const { armL, back: pad } = chairSolids(chairAt(at.x, 0, 1, seat));
    const [armTop, padFoot] = [armL.max.y, pad.min.y];
    let front = -Infinity, back = Infinity, half = 0;

    each((x, y0, z) => {
        const y = y0 + lift;

        front = y < slab.top ? Math.max(front, z) : front;
        back = y > padFoot ? Math.min(back, z) : back;
        half = y < armTop ? Math.max(half, Math.abs(x - at.x)) : half;
    });

    const shift = Math.min(0, slab.back - CLEARANCE - front);
    // the desk's own chair (the world's `seat`), widened and moved back only as far as this body needs
    const chair = chairAt(at.x, Math.min(desk.seat.padFront, back + shift - CLEARANCE), Math.max(desk.seat.half, half + CLEARANCE), seat);

    // ── asleep: each lean's largest clean pitch, and the one chosen ──
    // the desk, its chair, and what stands on the desk
    const solids = [{ min: { x: slab.left, y: -Infinity, z: slab.back }, max: { x: slab.right, y: slab.top, z: slab.front } }, ...Object.values(chairSolids(chair)), ...items];
    const leans = {
        forward: (t) => ({ ...C.POSES.asleep, body: { rotate: [t, 0, 0] } }),
        back: (t) => ({ ...C.POSES['asleep-back'], body: { rotate: [-t, 0, 0] } }),
    };
    const clean = (w) => {
        for (let i = 0; i < pts.count; i++) {
            for (const b of solids) {
                if (inside(b, w[i * 3], w[i * 3 + 1], w[i * 3 + 2])) {
                    return false;
                }
            }
        }

        return true;
    };
    const cleanAt = (lean, t) => clean(read(seated(leans[lean](t), lift, shift)));
    // the largest whole-degree pitch reached from upright with every pitch on the way clean: in `STRIDE` steps, then by
    // single degrees past the last clean step (`null` where upright is not clean)
    const pitchOf = (lean) => {
        if (!cleanAt(lean, 0)) {
            return null;
        }

        let t = 0;

        while (t + STRIDE <= MAX_PITCH[lean] && cleanAt(lean, t + STRIDE)) {
            t += STRIDE;
        }

        while (t + 1 <= MAX_PITCH[lean] && cleanAt(lean, t + 1)) {
            t += 1;
        }

        return t;
    };
    const forward = pitchOf('forward');
    // the forward sleeper's head over the desk: its lowest point above the desk's top (`null` where it is not over it)
    let rest = null;

    if (forward !== null) {
        const w = read(seated(leans.forward(forward), lift, shift));
        let headLow = Infinity;

        for (let i = 0; i < pts.count; i++) {
            if (pts.head.has(pts.bone[i]) && w[i * 3 + 2] > slab.back && w[i * 3] > slab.left && w[i * 3] < slab.right) {
                headLow = Math.min(headLow, w[i * 3 + 1]);
            }
        }

        rest = Number.isFinite(headLow) ? headLow - slab.top : null;
    }

    const lean = chooseLean(rest);
    const pitch = lean === 'forward' ? forward : pitchOf('back') ?? 0;
    const sleep = Object.freeze({ lean, pitch, rest });

    return Object.freeze({
        seat,
        lift,
        shift,
        chair,
        sleep,
        fits: (other) => JSON.stringify(deskFrame(other)) === measured,
        pose: (name) => seated(name === 'asleep' ? leans[lean](pitch) : C.POSES[name], lift, shift),
    });
}

/** Forward onto the desk where the forward lean's head stops within `REST` above its top; back in the chair otherwise. */
export function chooseLean(rest) {
    return rest !== null && rest <= REST ? 'forward' : 'back';
}
