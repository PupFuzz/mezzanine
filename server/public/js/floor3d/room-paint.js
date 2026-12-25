/**
 * THE 3-D FLOOR's ROOM — the floor's planes and the slab under them, its walls, the back wall (the band) and the desks'
 * screens, drawn with Three.js from the floor world (`floor/floor-world.js`). One of the renderer's parts, composed by
 * `floor3d/floor-paint.js`, which owns the frame; `docs/design/plan-13033-stage2-3d-floor.md` §§ 3.4, 3.7 and 14.7.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT DECIDES NOTHING ABOUT THE FLOOR: the plane is the theme's `plane()` document and the band the theme's band
 * documents, rasterised as the painter draws them; the clock's hands and the windows' sky are drawn into the band's
 * picture from the scene, as the painter draws them, so A17's room tick is a cut — the picture drawn again.
 *
 * ⛔ WHAT MOVES IN THE ROOM IS THE SCENE's, STEPPED A FRAME AT A TIME FROM THE PAINT (plan § 3.5's A1, A2, A5, A15 and A26
 * rows): the elevator's two leaves — boxes over the doorway, as wide as the walks' leaf timeline says (`floorWorld()`'s
 * `doors`, read by `leafLevel()`) or, while the viewer's ride holds them (`scene.ride`, § 4.5), as the ride's phase says
 * (`cab-paint.js`'s `rideLeafLevel()`, the table the 2-D leaves are drawn from, moving continuously and not at the loop's
 * rate), narrowing toward the frame as the 2-D leaves do, in front of the cab's room, which stands behind the band's open
 * doorway (`cabGeometry()`) and does not move;
 * each restroom door's leaf over its recess and its slider's field, vacant or occupied, at the scene's rects (§ 6.7 item
 * 2: the leaf and the field are the renderer's, never the theme's) — a door set into a side wall its leaf in the wall's
 * thickness, sliding toward the back jamb, and its field on the flag; a desk's screen cross-fading from what it showed to
 * what it shows over A5's frames (the old picture a second plane, the transient term's); and A15's replay marker sweeping
 * the screen while its held rendering moves (`clip-clock.js`'s `screen`), still at rest otherwise. Under reduced motion
 * each is drawn at its end: the leaves where the timeline leaves them, the screen with no fade.
 *
 * ⛔ THE CUT-AWAY (plan § 3.7): each frame the segment from the eye to the target is tested against the walls
 * (`cutaway()`); every one it meets is lowered to `CUTAWAY_H` over `CUTAWAY_MS` (a cut under reduced motion), and
 * raised again when clear — each wall on its own, an instance of its height's mesh. A side restroom door's LINTEL (a wall
 * box standing from the door's height, `box.y`) lowers to nothing, and whenever any wall of its column is met. The band
 * always stands: the eye is held in front of its face (`view-limits.js`'s `confine()`). A desk and a character are
 * never cut.
 *
 * ⛔ A WALL's DRESS IS PART OF ITS INSTANCES, NOT A MESH OF ITS OWN (plan § 6's walls term): its cap, skirting and rail
 * (`look.js`'s `wallTrim()`) are three more instances of its kind's mesh beside its body, each in its own instance colour
 * (`wallPaint()`), stood again from the wall's height whenever the cut-away moves it.
 *
 * ⛔ A DESK's SCREEN LIES ON ITS MONITOR's SCREEN FACE (`monitor-screen.js`'s `screenMatrix()`): in the face's plane and
 * bounds, as the furniture stands the monitor, drawn over the face by a depth offset — never a card in front of it.
 *
 * ⛔ A DESK's SCREEN IS LIT AS ITS DESK IS (§ 7.3's treatment, `floor3d/desk-light.js`), its A5 cross-fade with it, from
 * the desk's `lighting` at each paint.
 *
 * ⛔ A RASTERISED PICTURE WAKES THE FRAME when it answers (`wake`), so a room drawn before its pictures is drawn again.
 *
 * ⛔ A PICTURE THAT CANNOT BE DRAWN IS § 9 F14's (`failed`), under the scene's asset for its document (`FLOOR.md` § 10.6
 * item 8): the scene then hands the plane or the band no document, and it is drawn again as its flat fill.
 *
 * ⛔ THE DOORWAY's HIT AREA (`isDoorway()`): a plane over the elevator's surround — its frame and the call plates beside
 * it — in front of its leaves, that draws nothing: what a pointer's ray meets for the doorway, its leaves, its opening
 * and its call plates alike, open or shut, as the 2-D floor's `.elevator-hit` spans the surround.
 */

import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    Color,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    Plane,
    PlaneGeometry,
    SRGBColorSpace,
} from '../vendor/three/three.module.js';
import { toon } from './toon.js';
import { slabBox, wallTrim } from './look.js';
import { deskLight } from './desk-light.js';
import { CUTAWAY_H, CUTAWAY_MS, cutaway, doorwayView } from './view-limits.js';
import { rasterise, textureSize } from './svg-texture.js';
import { REPLAY_LOOP, heldAt } from './clip-clock.js';
import { onTerm } from './terms.js';
import { screenMatrix } from './monitor-screen.js';
import { leafLevel } from '../floor/scene.js';
import { SKY_PAINT } from '../floor/floor-layout.js';
import { skyMarks } from '../floor/window-light.js';
import { CAB_SHADE, CAB_STYLE, LEAF_OPEN, cabTheme, rideLeafLevel } from '../floor/cab-paint.js';

/** A texture over a canvas, in the sheet's colour space. */
function textureOf(canvas) {
    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;

    return texture;
}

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

/** A wall's dress, each part an instance after its body's, in this order. */
const TRIM = Object.freeze(['cap', 'skirting', 'rail']);

/**
 * A picture's material drawn over the monitor's screen face it is coplanar with (`monitor-screen.js`): pulled `layer`
 * steps toward the eye in depth, so it wins the depth test against the face — and the A5 fade's, a layer more, against
 * the picture — at every distance and angle, with no gap between them that a slanted view would show.
 */
const ON_FACE = (layer) => ({ polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer });

/** The screen's picture, px. */
const SCREEN = Object.freeze({ w: 256, h: 160 });

/**
 * The room.
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.renderer the WebGL renderer (its texture cap)
 * @param {function(string): string} ctx.cssColour a colour of the page's stylesheet by its custom property; it throws
 *        where the sheet defines none
 * @param {boolean} ctx.reduce reduced motion, read once: the cut-away is a cut
 * @param {function(): void} ctx.wake the frame loop's wake
 * @param {function(string[]): void} ctx.failed § 9 F14's report of an asset that could not be drawn
 * @param {object} ctx.room the group the planes, band and screens stand in (the `fixed` term)
 * @param {object} ctx.walls the group the walls stand in
 * @param {function(): object} ctx.art the art modules, once the page has them
 * @param {function(): ({frame: string, lamp: string}|null)} ctx.cabPalette the house theme's elevator palette, or `null`
 */
export function floorRoom({ document, renderer, cssColour, reduce, wake, failed, room, walls: wallGroup, art, cabPalette }) {
    // Every page colour the room is painted in, read as the room is made, so one the sheet does not define throws before
    // anything is drawn and never in the middle of a picture.
    const colours = {
        floor: cssColour('--scene-floor'),
        slab: cssColour('--house-trim'),
        wall: cssColour('--house-wall'),
        clockFace: cssColour('--scene-clock-face'),
        ink: cssColour('--scene-ink'),
        door: cssColour('--door'),
        vacant: cssColour('--restroom-vacant'),
        occupied: cssColour('--restroom-occupied'),
        monitor: cssColour('--scene-monitor'),
        monitorOn: cssColour('--scene-monitor-on'),
    };
    let world = null;
    /** the viewer's ride as the last paint read it (`scene.ride`), or `null` */
    let ride = null;
    let paintedAt = 0;
    /** the scene's loop rate, frames a second — the rate every frame count this file reads is in */
    let loopFps = 4;

    // ── the walls and the cut-away ─────────────────────────────────────────────────────────────
    const wallBox = new BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5);
    /** wall id → `{ mesh, index, box, h, column }`, `index` its body's instance (its dress the `TRIM` after it), `h` the
     *  height it is drawn at now, `column` a lintel's door's wall ids */
    let walls = new Map();
    let wallMeshes = [];
    /** the wall ids the walls were last stood for — a map edit that moves a wall stands them again */
    let stoodWalls = null;
    /** the colours the walls were last painted in (`wallPaint()`'s, as JSON) */
    let paintedWalls = null;
    let band = null;
    let lastStep = null;
    // White, so each instance is drawn in its own colour (`colourWalls()`).
    const wallMaterial = toon();
    const boxMatrix = (b) => new Matrix4().makeTranslation(b.x, b.y, b.z).multiply(new Matrix4().makeScale(b.w, b.h, b.d));
    // A part not drawn: no extent, where the wall stands.
    const NONE = { w: 0, h: 0, d: 0 };

    const placeWall = (w) => {
        const trim = wallTrim(w.box, w.h);

        w.mesh.setMatrixAt(w.index, boxMatrix({ ...w.box, h: w.h }));
        TRIM.forEach((part, k) => {
            w.mesh.setMatrixAt(w.index + 1 + k, boxMatrix(trim[part] ?? { ...w.box, ...NONE }));
        });
        w.mesh.instanceMatrix.needsUpdate = true;
    };

    /** Every wall instance in its part's colour of `paint` (`{ body, cap, skirting, rail }`). */
    const colourWalls = (paint) => {
        const colours = ['body', ...TRIM].map((part) => new Color(paint[part]));

        for (const w of walls.values()) {
            colours.forEach((c, k) => w.mesh.setColorAt(w.index + k, c));
            w.mesh.instanceColor.needsUpdate = true;
        }
    };

    /** Lower what the eye→target segment meets and raise what it no longer does; true while any is still moving. */
    const applyCutaway = (now, eye, target) => {
        if (world === null) {
            return false;
        }

        const cut = cutaway(eye, target, world);
        const dt = lastStep === null ? 0 : now - lastStep;
        const rate = reduce ? Infinity : dt / CUTAWAY_MS;
        let moving = false;
        // Toward `full`, or lowered to `low`, at the rate that covers the way between in `CUTAWAY_MS`.
        const toward = (h, full, lowered, low = CUTAWAY_H) => {
            const goal = lowered ? low : full;
            const step = Math.min(Math.abs(goal - h), (full - low) * rate);
            const next = h + Math.sign(goal - h) * step;

            moving ||= next !== goal;

            return next;
        };

        lastStep = now;

        for (const [id, w] of walls) {
            // A lintel stands above `CUTAWAY_H`, so a stub of it would float: it lowers to nothing, and with its whole
            // column, so the eye through any of that wall sees the doorway open and no lintel over a lowered wall.
            const h = w.column === null
                ? toward(w.h, w.box.h, cut.has(id))
                : toward(w.h, w.box.h, cut.has(id) || w.column.some((c) => cut.has(c)), 0);

            if (h !== w.h) {
                w.h = h;
                placeWall(w);
            }
        }

        if (band !== null) {
            clipCab(eye);
        }

        return moving;
    };

    const standWalls = () => {
        for (const mesh of wallMeshes) {
            wallGroup.remove(mesh);
            mesh.dispose();
        }

        wallMeshes = [];
        walls = new Map();

        // each lintel's column: the wall a side door is set into (`floorWorld()`'s `restroom_doors[].wall`)
        const columns = new Map(world.restroom_doors.filter((d) => d.facing !== 'back').flatMap((d) => d.wall.map((id) => [id, d.wall])));

        for (const kind of ['edge', 'partition']) {
            const of = world.walls.filter((w) => w.kind === kind);

            if (of.length === 0) {
                continue;
            }

            const mesh = onTerm(new InstancedMesh(wallBox, wallMaterial, of.length * (1 + TRIM.length)), 'walls');

            of.forEach((w, i) => {
                const index = i * (1 + TRIM.length);
                const held = { mesh, index, box: w.box, h: w.box.h, column: w.box.y > 0 ? columns.get(w.id) ?? null : null };

                walls.set(w.id, held);
                placeWall(held);
            });
            mesh.computeBoundingSphere();
            wallGroup.add(mesh);
            wallMeshes.push(mesh);
        }
    };

    // ── the room: the planes and the band ──────────────────────────────────────────────────────
    let roomKey = null;
    let roomParts = [];
    let slab = null;

    const clearRoom = () => {
        for (const o of roomParts) {
            room.remove(o);
            o.geometry.dispose();
            o.material.map?.dispose();
            o.material.dispose();
        }

        roomParts = [];
        band = null;
        slab = null;
    };

    /**
     * A canvas drawn async, its texture uploaded when it answers, and the frame woken — or, where it cannot be drawn, the
     * scene's `asset` for its document reported (`null` for a picture of no document, which is the fallback itself).
     */
    const canvasMesh = (width, height, geometry, asset, draw) => {
        const picture = document.createElement('canvas');

        picture.width = width;
        picture.height = height;

        const texture = textureOf(picture);
        const mesh = onTerm(new Mesh(geometry, toon({ map: texture })), 'fixed');

        draw(picture).then(() => {
            texture.needsUpdate = true;
            wake();
        }, () => {
            if (asset !== null) {
                failed([asset]);
            }
        });

        return mesh;
    };

    /** The SVG `doc` of a scene's art (`{ theme, fn, input }`) drawn into `g` at `rect`, `k` canvas px a scene px. */
    const drawDoc = async (g, doc, rect, k) => {
        const tile = document.createElement('canvas');
        const w = Math.max(1, Math.round(rect.w * k));
        const h = Math.max(1, Math.round(rect.h * k));

        await rasterise(tile, art().themes[doc.theme][doc.fn](doc.input), w, h);
        g.drawImage(tile, Math.round(rect.x * k), Math.round(rect.y * k), w, h);
    };

    const standRoom = (sceneIn) => {
        const key = JSON.stringify([world.slab.box, world.planes.map((p) => [p.at, p.w, p.d, p.doc]), sceneIn.band, sceneIn.band_docs]);

        if (key === roomKey) {
            return;
        }

        roomKey = key;
        clearRoom();

        const max = renderer.capabilities.maxTextureSize;

        // The slab the room stands on (`look.js`'s `slabBox()`), in the 2-D floor's slab colour. Its top lies in the planes'
        // own plane, pushed back in depth so a plane always draws over it; where no plane lies it is the floor seen.
        const s = slabBox(world);

        slab = onTerm(new Mesh(new BoxGeometry(s.w, s.h, s.d).translate(s.x + s.w / 2, s.y + s.h / 2, s.z + s.d / 2), toon({
            color: colours.slab,
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
        })), 'fixed');
        room.add(slab);
        roomParts.push(slab);

        for (const [i, plane] of world.planes.entries()) {
            const px = sceneIn.planes[i];
            const size = textureSize({ w: px.w, h: px.h }, 1, max);
            const k = size.width / px.w;
            const mesh = canvasMesh(size.width, size.height, new PlaneGeometry(plane.w, plane.d), plane.doc?.asset ?? null, async (c) => {
                const g = c.getContext('2d');

                g.fillStyle = colours.floor;
                g.fillRect(0, 0, c.width, c.height);

                if (plane.doc !== null) {
                    await drawDoc(g, plane.doc, { x: 0, y: 0, w: px.w, h: px.h }, k);
                }
            });

            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(plane.at.x + plane.w / 2, 0, plane.at.z + plane.d / 2);
            room.add(mesh);
            roomParts.push(mesh);
        }

        const b = sceneIn.band;

        if (b !== null && world.band !== null) {
            const size = textureSize({ w: b.w, h: b.h }, 1, max);
            const k = size.width / b.w;
            const at = (r) => ({ x: r.x - b.x, y: r.y - b.y, w: r.w, h: r.h });
            const docs = sceneIn.band_docs;
            const doc = (i) => (docs === null ? null : { theme: docs.theme, fn: docs.docs[i].fn, input: docs.docs[i].input, rect: docs.docs[i].rect });
            const geometry = new PlaneGeometry(world.band.w, world.band.h).translate(world.band.w / 2, world.band.h / 2, 0);

            band = canvasMesh(size.width, size.height, geometry, docs?.asset ?? null, async (c) => {
                const g = c.getContext('2d');
                const put = async (d) => {
                    if (d !== null) {
                        await drawDoc(g, d, at(d.rect), k);
                    }
                };

                g.fillStyle = colours.wall;
                g.fillRect(0, 0, c.width, c.height);
                await put(doc(0));

                for (const [i, w] of b.windows.entries()) {
                    const sky = SKY_PAINT[w.sky ?? 'unset'];
                    const r = at(w);
                    const fill = g.createLinearGradient(0, r.y * k, 0, (r.y + r.h) * k);

                    fill.addColorStop(0, sky.top);
                    fill.addColorStop(1, sky.bot);
                    g.fillStyle = fill;
                    g.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
                    g.save();
                    g.scale(k, k);

                    for (const mark of skyMarks(r, w.sky, i, b.windows.length)) {
                        g.globalAlpha = mark.opacity;
                        g.fillStyle = mark.fill;
                        g.fill(new Path2D(mark.d));
                    }

                    g.restore();
                    await put(doc(1 + i));
                }

                await put(doc(1 + b.windows.length));

                // The doorway through the elevator's surround is open: the cab's room stands behind it (`alphaTest`).
                const e = at(b.elevator);

                g.clearRect(e.x * k, e.y * k, e.w * k, e.h * k);
                await put(doc(2 + b.windows.length));

                const cl = b.clock;
                const cx = (cl.x - b.x + cl.w / 2) * k;
                const cy = (cl.y - b.y + cl.h / 2) * k;

                g.fillStyle = colours.clockFace;
                g.beginPath();
                g.arc(cx, cy, (cl.w / 2) * k * 0.8, 0, 2 * Math.PI);
                g.fill();

                if (cl.set) {
                    g.strokeStyle = colours.ink;
                    g.lineCap = 'round';

                    for (const [deg, len, width] of [[cl.hour_angle_deg, 0.25, 2.2], [cl.minute_angle_deg, 0.4, 1.4]]) {
                        const a = (deg * Math.PI) / 180;

                        g.lineWidth = width * k;
                        g.beginPath();
                        g.moveTo(cx, cy);
                        g.lineTo(cx + Math.sin(a) * cl.w * len * k, cy - Math.cos(a) * cl.w * len * k);
                        g.stroke();
                    }
                }
            });
            band.material.alphaTest = 0.5;
            band.position.set(world.band.x, 0, world.band.z);
            // The doorway's cab and leaves stand on the band, in its frame.
            band.add(doorway);
            room.add(band);
            roomParts.push(band);
        }
    };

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
    const standCab = () => {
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
    const clipCab = (eye) => {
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
    const placeDoorway = (f, open) => {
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

    const standRestroom = () => {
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

    // ── the screens ────────────────────────────────────────────────────────────────────────────
    /** desk key → `{ mesh, canvas, texture, sig, fade, desk, light }`, `fade` A5's old picture while it cross-fades and
     *  `light` the desk's lighting both are drawn under */
    const screens = new Map();
    const screenCanvas = () => {
        const picture = document.createElement('canvas');

        picture.width = SCREEN.w;
        picture.height = SCREEN.h;

        return picture;
    };

    /** A desk's screen picture: its glyph line and action, lit or off, and A15's replay marker at `replay` (a loop frame,
     *  `null` its still), or none. */
    const drawScreen = (g, desk, replay) => {
        const on = desk.screen.lit !== 'off';

        g.fillStyle = colours.monitor;
        g.fillRect(0, 0, SCREEN.w, SCREEN.h);

        if (on && typeof desk.screen.text === 'string') {
            g.fillStyle = colours.monitorOn;
            g.font = '600 22px system-ui, sans-serif';
            g.textBaseline = 'top';
            wrapText(g, desk.screen.text, 14, 16, 228, 26, replay === undefined ? 5 : 4);
        }

        if (replay !== undefined) {
            // the replay marker: a bar along the screen's foot, its lit block swept across it a loop frame at a time, and
            // at rest at the start of the bar
            const track = { x: 14, y: SCREEN.h - 26, w: SCREEN.w - 28, h: 10 };
            const block = track.w / 4;
            const k = replay === null ? 0 : replay / (REPLAY_LOOP - 1);

            g.fillStyle = colours.monitorOn;
            g.globalAlpha = 0.35;
            g.fillRect(track.x, track.y, track.w, track.h);
            g.globalAlpha = 1;
            g.fillRect(track.x + (track.w - block) * k, track.y, block, track.h);
        }
    };

    const removeFade = (s) => {
        if (s.fade !== null) {
            room.remove(s.fade.mesh);
            s.fade.mesh.geometry.dispose();
            s.fade.texture.dispose();
            s.fade.mesh.material.dispose();
            s.fade = null;
        }
    };

    const standScreens = () => {
        const wanted = new Set(world.desks.filter((d) => d.screen !== null && d.parts.monitor !== null).map((d) => d.key));
        const swaps = new Map(world.effects.filter((e) => e.kind === 'desk' && e.effect.animation_id === 'A5' && e.effect.frames > 0).map((e) => [e.key, e.effect]));

        for (const [key, s] of screens) {
            if (!wanted.has(key)) {
                removeFade(s);
                room.remove(s.mesh);
                s.mesh.geometry.dispose();
                s.texture.dispose();
                s.mesh.material.dispose();
                screens.delete(key);
            }
        }

        for (const desk of world.desks) {
            if (!wanted.has(desk.key)) {
                continue;
            }

            if (!screens.has(desk.key)) {
                const picture = screenCanvas();
                const texture = textureOf(picture);
                const light = deskLight();
                const mesh = onTerm(new Mesh(new PlaneGeometry(1, 1), light.treat(new MeshBasicMaterial({ map: texture, ...ON_FACE(1) }))), 'fixed');

                // `screenMatrix()` lays it on the face, and the monitor's fit shears that matrix: no position, turn and
                // scale could hold it
                mesh.matrixAutoUpdate = false;
                room.add(mesh);
                screens.set(desk.key, { mesh, canvas: picture, texture, sig: null, fade: null, desk, light });
            }

            const s = screens.get(desk.key);
            const swap = swaps.get(desk.key);

            s.desk = desk;
            s.light.set(desk.lighting);
            s.mesh.matrix.copy(screenMatrix(desk));
            s.mesh.matrixWorldNeedsUpdate = true;
            removeFade(s);

            if (swap !== undefined && s.sig !== null) {
                // A5: what the screen showed, on a second plane over it on the face, fading out over the row's frames
                const old = screenCanvas();

                old.getContext('2d').drawImage(s.canvas, 0, 0);

                const texture = textureOf(old);
                const mesh = onTerm(new Mesh(new PlaneGeometry(1, 1), s.light.treat(new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, ...ON_FACE(2) }))), 'transient');

                mesh.matrixAutoUpdate = false;
                mesh.matrix.copy(s.mesh.matrix);
                mesh.matrixWorldNeedsUpdate = true;
                room.add(mesh);
                s.fade = { mesh, texture, effect: swap };
            }

            s.sig = null;
        }
    };

    /** Every screen's picture at `since` (its replay marker's step), and A5's fade; when a screen next needs a frame. */
    const placeScreens = (since) => {
        const characters = art().characters;
        let next = null;
        const sooner = (n) => {
            next = n === null ? next : next === null ? n : Math.min(next, n);
        };

        for (const s of screens.values()) {
            const held = s.desk.sitter?.animation ?? null;
            const state = held?.animation_id === 'A15' ? heldAt(characters, { key: s.desk.key, pose: 'present', held }, since) : null;
            const replay = state === null ? undefined : state.screen.frame;
            const sig = JSON.stringify([s.desk.screen.lit, s.desk.screen.text, replay ?? 'none']);

            if (sig !== s.sig) {
                s.sig = sig;
                drawScreen(s.canvas.getContext('2d'), s.desk, replay);
                s.texture.needsUpdate = true;
            }

            sooner(state?.next ?? null);

            if (s.fade !== null) {
                const fx = s.fade.effect;
                const span = fx.frames * fx.frame_interval_ms;
                const t = (fx.elapsed_ms ?? 0) + since;

                if (t >= span) {
                    removeFade(s);
                } else {
                    s.fade.mesh.material.opacity = 1 - t / span;
                    sooner(0);
                }
            }
        }

        return next;
    };

    return {
        /**
         * The room for a world: the walls and their dress in the theme's colours (`wallColours`, `look.js`'s
         * `wallPaint()`), stood again when the map moves one; the planes and the band, rasterised again when they change;
         * the screens.
         */
        paint(worldIn, sceneIn, wallColours, at) {
            world = worldIn;
            ride = sceneIn.ride ?? null;
            paintedAt = at;
            loopFps = sceneIn.loop_fps;

            const wallKey = world.walls.map((w) => `${w.id}@${w.box.y}`).join(' ');
            const paintKey = JSON.stringify(wallColours);

            if (wallKey !== stoodWalls) {
                stoodWalls = wallKey;
                paintedWalls = null;
                standWalls();
            }

            if (paintKey !== paintedWalls) {
                paintedWalls = paintKey;
                colourWalls(wallColours);
            }

            standRoom(sceneIn);

            if (world.band !== null) {
                standCab();
            }

            standRestroom();
            standScreens();
        },

        /**
         * What moves in the room at `now`: the leaves, the restroom doors, the screens. Answers when it next needs a
         * frame — `0`, a delay in ms, or `null` (nothing moves).
         */
        place(now) {
            if (world === null) {
                return null;
            }

            const since = now - paintedAt;
            const ms = 1000 / loopFps;
            const f = since / ms;
            const step = ms - (since % ms);
            const moves = [world.band === null ? 0 : endOf(world.doors), ...world.restroom_doors.map((d) => endOf(d.leaf))];
            const waits = [placeScreens(since)];

            if (world.band !== null) {
                // the ride's leaves move continuously (§ 12's *Ride door motion*): a frame a display refresh while they do
                const riding = rideLeafLevel(ride, since);

                placeDoorway(f, riding?.open ?? null);
                waits.push(riding?.moving ? 0 : null);
            }

            placeRestroom(f);

            // the leaves step a frame at a time until their last move has ended; a field turning occupied or vacant is
            // within the same timeline's span
            const last = Math.max(...moves, ...world.restroom_doors.flatMap((d) => d.occupied.map((o) => o.start + o.frames)));

            waits.push(f < last ? step : null);

            const real = waits.filter((n) => n !== null);

            return real.length === 0 ? null : Math.min(...real);
        },

        /** One frame's cut-away at `now` for the eye and the target; true while a wall is still moving. */
        cutaway: applyCutaway,

        /** Whether a pointer's ray met the elevator's doorway (the header's hit area) in `object`. */
        isDoorway: (object) => object === hit,

        /** The loop has stopped: the next frame's tween starts from rest. */
        rested() {
            lastStep = null;
        },

        /** The walls' heights now, by id — what the browser leg reads. */
        heights: () => ({ walls: [...walls].map(([id, w]) => [id, w.h]) }),

        /**
         * What the browser leg reads of the room's moving parts and its at-rest members: each leaf's drawn width against
         * its shut one, each restroom door's, the screens fading, the cab's resolved colours, each wall's dress, and the
         * members § 6's fixed term is counted from.
         */
        inspect: () => ({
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
            // each lintel as drawn: its foot (the instance's translation), its height now and its full height, and whether
            // a wall of its column is lowered
            lintels: [...walls].filter(([, w]) => w.column !== null).map(([id, w]) => {
                const m = new Matrix4();

                w.mesh.getMatrixAt(w.index, m);

                return { id, foot: m.elements[13], y: w.box.y, h: w.h, full: w.box.h, column: w.column.some((c) => walls.get(c)?.column === null && walls.get(c).h < walls.get(c).box.h - 1e-6) };
            }),
            fading: [...screens.values()].filter((x) => x.fade !== null).length,
            // each desk's screen and the `[fade, saturation]` it is drawn under
            screens: [...screens].map(([desk, x]) => ({ desk, light: x.light.read() })),
            cab: cabRead,
            // each wall's box, its height now and its dress as drawn — each part's instance read back as a box, `null`
            // where it has no extent — for the browser leg to hold to `wallTrim()` at that height
            trim: [...walls].map(([id, w]) => {
                const m = new Matrix4();
                const drawn = TRIM.map((part, k) => {
                    w.mesh.getMatrixAt(w.index + 1 + k, m);

                    const [sx, sy, sz] = [m.elements[0], m.elements[5], m.elements[10]];

                    return [part, sx * sy * sz === 0 ? null : { x: m.elements[12], y: m.elements[13], z: m.elements[14], w: sx, h: sy, d: sz }];
                });

                return { id, box: w.box, h: w.h, drawn: Object.fromEntries(drawn) };
            }),
            members: { planes: world === null ? 0 : world.planes.length, band: band === null ? 0 : 1, slab: slab === null ? 0 : 1, screens: screens.size, restroom: restroom.size },
        }),
    };
}

/** Text wrapped into at most `lines` lines of `width` px from `(x, y)`, `step` px apart, the last cut with a mark. */
function wrapText(g, text, x, y, width, step, lines) {
    const words = String(text).split(/\s+/);
    const out = [];
    let line = '';

    for (const word of words) {
        const next = line === '' ? word : `${line} ${word}`;

        if (g.measureText(next).width > width && line !== '') {
            out.push(line);
            line = word;
        } else {
            line = next;
        }
    }

    out.push(line);

    if (out.length > lines) {
        out.length = lines;
        out[lines - 1] = `${out[lines - 1]}…`;
    }

    out.forEach((l, i) => g.fillText(l, x, y + i * step));
}
