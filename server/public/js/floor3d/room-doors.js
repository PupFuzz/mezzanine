/**
 * THE 3-D FLOOR's DOORS — the elevator's doorway in the back wall, its two leaves and the cab's room behind them, and the
 * restroom doors' leaves and fields, stood in the room `floor3d/room-paint.js` composes. `docs/design/FLOOR.md` §§ 4.5 and
 * 6.7; `docs/design/plan-13033-stage2-3d-floor.md` § 3.5's A1, A2 and A26 rows.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT MOVES IS THE SCENE's, STEPPED A FRAME AT A TIME FROM THE PAINT: the elevator's two leaves — boxes over the doorway,
 * as wide as the walks' leaf timeline says (`floorWorld()`'s `doors`, read by `leafLevel()`) or, while the viewer's ride
 * holds them (§ 4.5), as the ride's phase says at the ride's own clock (`cab-paint.js`'s `rideLeafLevel()`, the table the
 * 2-D leaves are drawn from, moving continuously and not at the loop's rate), narrowing toward the frame as the 2-D leaves do, in
 * front of the cab's room, which stands behind the band's open doorway (`cabGeometry()`) and does not move; and each
 * restroom door's leaf over its recess and its slider's field, vacant or occupied, at the scene's rects (§ 6.7 item 2: the
 * leaf and the field are the renderer's, never the theme's) — a door set into a side wall its leaf in the wall's thickness,
 * sliding toward the back jamb, and its field on the flag. Under reduced motion each is drawn at its end.
 *
 * ⛔ THE DOORWAY's HIT AREA (`isDoorway()`): a plane over the elevator's surround — its frame and the call plates beside
 * it — in front of its leaves, that draws nothing: what a pointer's ray meets for the doorway, its leaves, its opening
 * and its call plates alike, open or shut, as the 2-D floor's `.elevator-hit` spans the surround.
 */

import {
    BoxGeometry,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshBasicMaterial,
    Plane,
    PlaneGeometry,
    SRGBColorSpace,
} from '../vendor/three/three.module.js';
import { toon } from './toon.js';
import { doorwayView } from './view-limits.js';
import { onTerm } from './terms.js';
import { leafLevel } from '../floor/trips.js';
import { CAB_SHADE, CAB_STYLE, LEAF_OPEN, cabTheme, rideLeafLevel } from '../floor/cab-paint.js';

/** How deep the elevator's leaves stand in front of the back wall's face, units. */
const LEAF_DEPTH = 0.03;
/** A side restroom door's field's thickness, units: a shade thicker than the theme's flag, so both its faces show it. */
const FIELD_T = 0.012;

/** How far under the cab's ceiling its light's panel hangs, units — clear of the ceiling's own face. */
const LIGHT_DROP = 0.002;

/**
 * Each surface of the cab's room by the `CAB_STYLE` class the 2-D cab paints it with, and how deep its shade is at the far
 * end (`CAB_SHADE`): the side walls' and their kick plates', the floor's, and the ceiling's, which is the far wall's even
 * shade too. The handrails and the light are unshaded, as the 2-D cab draws them.
 */
const CAB_SURFACES = Object.freeze({
    back: ['cab-back', CAB_SHADE.ceiling],
    side: ['cab-side', CAB_SHADE.side],
    kick: ['cab-kick', CAB_SHADE.side],
    floor: ['cab-floor', CAB_SHADE.floor],
    ceiling: ['cab-ceiling', CAB_SHADE.ceiling],
    rail: ['cab-rail', 0],
    light: ['cab-light', 0],
});

/**
 * THE CAB's COLOURS, AS THE 2-D CAB PAINTS THEM: each surface's fill under `CAB_STYLE` (`floor/cab-paint.js`, the colours'
 * one home), with the house theme's elevator palette carried as `cabTheme()` carries it onto the cab dialog — the band
 * cab's fallback (`.band-cab`, the sheet's door frame and lamp) answering with none — and the shade's ink
 * (`.cab-shade-stop`). The page's own style engine computes them, in a hidden shadow tree so the rules reach nothing else
 * on the page, and each is read back as sRGB bytes through a one-pixel canvas, whatever form the engine writes a mixed
 * colour in. Answers `read(palette)`: `{ surface: [r, g, b] }` and `ink`.
 */
function cabColours(document) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const cells = Object.values(CAB_SURFACES).map(([cls]) => `<rect class="${cls}"/>`).join('');

    host.hidden = true;
    root.innerHTML = `<style>${CAB_STYLE}</style><svg><g class="band-cab">${cells}<linearGradient><stop class="cab-shade-stop"/></linearGradient></g></svg>`;
    document.body.append(host);

    const group = root.querySelector('.band-cab');
    const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const bytes = (colour) => {
        pixel.clearRect(0, 0, 1, 1);
        pixel.fillStyle = '#000';
        pixel.fillStyle = colour;
        pixel.fillRect(0, 0, 1, 1);

        return [...pixel.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const style = (cls) => document.defaultView.getComputedStyle(root.querySelector(`.${cls}`));

    return (palette) => {
        cabTheme(group, palette);

        return {
            surfaces: Object.fromEntries(Object.entries(CAB_SURFACES).map(([name, [cls]]) => [name, bytes(style(cls).fill)])),
            ink: bytes(style('cab-shade-stop').stopColor),
        };
    };
}

/**
 * THE CAB's ROOM AS ONE GEOMETRY (one draw call): the world's `cab` (`floorWorld()`'s band) moved by `offset` into the
 * band's frame — the floor, the ceiling, the far wall and the two side walls, each turned to face INTO the room so it is
 * drawn from inside and seen through from outside (the room is open above, as the floor is); the kick plates the side walls'
 * feet; the light's panel just under the ceiling; and the handrails and their posts as boxes. Each vertex carries its
 * surface's colour (`colours`, `cabColours()`'s) shaded toward the ink by its depth into the room, as the 2-D cab's
 * overlays shade each surface from the open front to the far wall.
 */
function cabGeometry(cab, offset, colours) {
    const { room, kick, light } = cab;
    const [x0, x1, y1, z0, z1] = [room.x, room.x + room.w, room.h, room.z, room.z + room.d];
    const positions = [];
    const tints = [];
    const linear = new Color();
    const tint = (surface, z) => {
        const [base, far] = [colours.surfaces[surface], CAB_SURFACES[surface][1]];
        const k = (far * (z1 - z)) / room.d;
        const [r, g, b] = base.map((c, i) => (c + (colours.ink[i] - c) * k) / 255);

        linear.setRGB(r, g, b, SRGBColorSpace);

        return [linear.r, linear.g, linear.b];
    };
    // A quad of `corners` turned to face along `want`, in `surface`'s colour.
    const quad = (surface, corners, want) => {
        const [a, b, c] = corners;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const turned = n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0 ? [...corners].reverse() : corners;

        for (const p of [0, 1, 2, 0, 2, 3].map((i) => turned[i])) {
            positions.push(p[0] - offset.x, p[1], p[2] - offset.z);
            tints.push(...tint(surface, p[2]));
        }
    };
    // A box's six faces, each facing out.
    const box = (surface, { x, y, z, w, h, d }) => {
        const [xa, xb, ya, yb, za, zb] = [x, x + w, y, y + h, z, z + d];

        quad(surface, [[xa, ya, za], [xa, ya, zb], [xa, yb, zb], [xa, yb, za]], [-1, 0, 0]);
        quad(surface, [[xb, ya, za], [xb, ya, zb], [xb, yb, zb], [xb, yb, za]], [1, 0, 0]);
        quad(surface, [[xa, ya, za], [xb, ya, za], [xb, ya, zb], [xa, ya, zb]], [0, -1, 0]);
        quad(surface, [[xa, yb, za], [xb, yb, za], [xb, yb, zb], [xa, yb, zb]], [0, 1, 0]);
        quad(surface, [[xa, ya, za], [xb, ya, za], [xb, yb, za], [xa, yb, za]], [0, 0, -1]);
        quad(surface, [[xa, ya, zb], [xb, ya, zb], [xb, yb, zb], [xa, yb, zb]], [0, 0, 1]);
    };

    quad('floor', [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], [0, 1, 0]);
    quad('ceiling', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, -1, 0]);
    quad('back', [[x0, 0, z0], [x1, 0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, 1]);

    for (const [x, into] of [[x0, 1], [x1, -1]]) {
        quad('kick', [[x, 0, z0], [x, 0, z1], [x, kick, z1], [x, kick, z0]], [into, 0, 0]);
        quad('side', [[x, kick, z0], [x, kick, z1], [x, y1, z1], [x, y1, z0]], [into, 0, 0]);
    }

    const ly = y1 - LIGHT_DROP;

    quad('light', [[light.x, ly, light.z], [light.x + light.w, ly, light.z], [light.x + light.w, ly, light.z + light.d], [light.x, ly, light.z + light.d]], [0, -1, 0]);

    for (const part of [...cab.rails, ...cab.posts]) {
        box('rail', part);
    }

    const geometry = new BufferGeometry();

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(tints, 3));

    return geometry;
}

/**
 * The doors. The elevator's stand on the band (`doorway`, a group in its frame), the restrooms' in the room.
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.room the group the restroom doors stand in
 * @param {{door: string, vacant: string, occupied: string}} ctx.colours the page's colours, resolved
 * @param {function(): ({frame: string, lamp: string}|null)} ctx.cabPalette the house theme's elevator palette, or `null`
 */
export function roomDoors({ document, room, colours, cabPalette }) {
    // ── the elevator's leaves and the cab behind them ─────────────────────────────────────────
    const doorBox = new BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
    const leafMaterial = toon({ color: colours.door });
    // The cab is lit by its own light, not the floor's: unlit, as the 2-D cab's flat fills and overlays are. It is clipped
    // to what its doorway shows (`clipCab()`), so it never stands over or beside the band, which it lies behind.
    const cabClip = [new Plane(), new Plane(), new Plane(), new Plane()];
    const cab = onTerm(new Mesh(new BufferGeometry(), new MeshBasicMaterial({ vertexColors: true, clippingPlanes: cabClip })), 'fixed');
    const doorway = new Group();
    const leaves = [onTerm(new Mesh(doorBox, leafMaterial), 'fixed'), onTerm(new Mesh(doorBox, leafMaterial), 'fixed')];
    // on no term's layer and never drawn: it is the pointer's
    const hit = new Mesh(new PlaneGeometry(1, 1).translate(0.5, 0.5, 0), new MeshBasicMaterial({ visible: false }));
    const readCab = cabColours(document);
    let cabKey = null;
    /** The cab's colours as the page resolved them (`cabColours()`), for the browser leg. */
    let cabRead = null;

    doorway.add(cab, ...leaves, hit);

    /** The doorway's hit area over its surround; and the cab's room for the world's band in the elevator palette, built again when either changes. */
    const standCab = (world) => {
        const surround = world.band.surround;

        hit.position.set(surround.x - world.band.x, surround.y, LEAF_DEPTH * 2);
        hit.scale.set(surround.w, surround.h, 1);

        const palette = cabPalette();
        const key = JSON.stringify([world.band.cab, world.band.x, world.band.z, palette]);

        if (key === cabKey) {
            return;
        }

        cabKey = key;
        cab.geometry.dispose();
        cabRead = readCab(palette);
        cab.geometry = cabGeometry(world.band.cab, world.band, cabRead);
    };

    /** THE CAB SEEN ONLY THROUGH ITS DOORWAY (`doorwayView()`), from `eye`: its open front, the band always standing. */
    const clipCab = (world, eye) => {
        const r = world.band.cab.room;
        const view = doorwayView(eye, { x: r.x, y: r.y, z: r.z + r.d, w: r.w, h: r.h });

        cab.visible = view !== null;

        for (const [k, { normal, constant }] of (view ?? []).entries()) {
            cabClip[k].normal.set(normal.x, normal.y, normal.z);
            cabClip[k].constant = constant;
        }
    };

    /**
     * The doorway's leaves, each as wide as it is shut: `open`, the ride's (0 shut to 1 open), or else at frame `f` of the
     * walks' leaf timeline.
     */
    const placeDoorway = (world, f, open) => {
        const at = (r, z, depth) => [r.x - world.band.x, r.y, z, r.w, r.h, depth];
        const set = (mesh, [x, y, z, w, h, d]) => {
            mesh.position.set(x, y, z);
            mesh.scale.set(w, h, d);
        };
        const shut = 1 - (1 - LEAF_OPEN) * (open ?? leafLevel(world.doors, f));
        const [left, right] = world.band.leaves;

        // the left leaf narrows toward the frame's left, the right toward its right (`.elevator-leaf`'s transform origins)
        set(leaves[0], at({ ...left, w: left.w * shut }, LEAF_DEPTH * 0.5, LEAF_DEPTH));
        set(leaves[1], at({ ...right, x: right.x + right.w * (1 - shut), w: right.w * shut }, LEAF_DEPTH * 0.5, LEAF_DEPTH));
    };

    // ── the restroom doors ─────────────────────────────────────────────────────────────────────
    const vacant = new MeshBasicMaterial({ color: colours.vacant });
    const occupied = new MeshBasicMaterial({ color: colours.occupied });
    /** door id → `{ leaf, field, door }`, `door` the world's */
    let restroom = new Map();

    const standRestroom = (world) => {
        for (const d of restroom.values()) {
            room.remove(d.leaf, d.field);
        }

        restroom = new Map(world.restroom_doors.map((d) => {
            const leaf = onTerm(new Mesh(doorBox, leafMaterial), 'fixed');
            const field = onTerm(new Mesh(doorBox, vacant), 'fixed');

            room.add(leaf, field);

            return [d.id, { leaf, field, door: d }];
        }));
    };

    /**
     * Each restroom door at frame `f` of its timeline: its leaf as long as it is shut and its field, vacant or occupied. A
     * `back` door's leaf narrows from its recess's left; a side door's stands in the wall's thickness and slides into the
     * wall toward the back jamb (its box's least `z`), and its field lies on the flag, a shade thicker than the plate so
     * both faces show it.
     */
    const placeRestroom = (f) => {
        for (const { leaf, field, door } of restroom.values()) {
            const shut = 1 - (1 - LEAF_OPEN) * leafLevel(door.leaf, f);
            const inside = door.occupied.some((o) => f >= o.start && f < o.start + o.frames);
            const s = door.sign;

            if (door.facing === 'back') {
                const r = door.recess;

                leaf.position.set(r.x, r.y, door.at.z + 0.006);
                leaf.scale.set(r.w * shut, r.h, LEAF_DEPTH);
                // in front of the theme's sign plate, which the field is drawn on
                field.position.set(s.x, s.y, door.at.z + 0.034);
                field.scale.set(s.w, s.h, 0.01);
            } else {
                const b = door.bar;

                leaf.position.set(b.x, b.y, b.z);
                leaf.scale.set(b.w, b.h, b.d * shut);
                field.position.set(s.x, s.y, s.z - FIELD_T / 2);
                field.scale.set(s.w, s.h, FIELD_T);
            }

            field.material = inside ? occupied : vacant;
        }
    };

    /** The last frame of every move a timeline holds, or 0 — after it nothing it holds moves again. */
    const endOf = (leaf) => Math.max(0, ...leaf.map((m) => m.start + m.frames));

    return {
        /** The elevator's leaves, cab and hit area, for the band to carry. */
        doorway,

        /** The doors for a world, the elevator's where it has a band. */
        stand(world) {
            if (world.band !== null) {
                standCab(world);
            }

            standRestroom(world);
        },

        /** The cab seen from `eye`; asked only of a world with a band. */
        clipCab,

        /**
         * The leaves and the restroom doors `since` ms after the paint, the timelines' frames `loopFps` a second and `ride`
         * the viewer's at this frame (`wire/ride.js`'s `rideNow()`), or `null`. Answers when they next need a
         * frame — `0`, a delay in ms, or `null`.
         */
        place(world, ride, since, loopFps) {
            const ms = 1000 / loopFps;
            const f = since / ms;
            const step = ms - (since % ms);
            const moves = [world.band === null ? 0 : endOf(world.doors), ...world.restroom_doors.map((d) => endOf(d.leaf))];
            // the ride's leaves move continuously (§ 12's *Ride door motion*): a frame a display refresh while they do
            const riding = world.band === null ? null : rideLeafLevel(ride);

            if (world.band !== null) {
                placeDoorway(world, f, riding?.open ?? null);
            }

            placeRestroom(f);

            if (riding?.moving) {
                return 0;
            }

            // the leaves step a frame at a time until their last move has ended; a field turning occupied or vacant is
            // within the same timeline's span
            const last = Math.max(...moves, ...world.restroom_doors.flatMap((d) => d.occupied.map((o) => o.start + o.frames)));

            return f < last ? step : null;
        },

        /** Whether a pointer's ray met the elevator's doorway (the header's hit area) in `object`. */
        isDoorway: (object) => object === hit,

        /**
         * What the browser leg reads of the doors: each of the elevator's leaves' drawn width against its shut one, each
         * restroom door's, and the cab's resolved colours.
         */
        inspect: (world) => ({
            leaves: world === null || world.band === null ? null : leaves.map((l, k) => [l.scale.x, world.band.leaves[k].w]),
            restroom: [...restroom.values()].map(({ leaf, field, door }) => ({
                id: door.id,
                facing: door.facing,
                at: door.at,
                leaf: door.facing === 'back' ? [leaf.scale.x, door.recess.w] : [leaf.scale.z, door.bar.d],
                // a side door's drawn boxes beside the world's: the leaf's and the field's min corner and size
                drawn: door.facing === 'back' ? null : { leaf: [...leaf.position.toArray(), ...leaf.scale.toArray()], field: [...field.position.toArray(), ...field.scale.toArray()], bar: door.bar, sign: door.sign },
                occupied: field.material === occupied,
            })),
            cab: cabRead,
        }),
    };
}
