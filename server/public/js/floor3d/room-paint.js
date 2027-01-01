/**
 * THE 3-D FLOOR's ROOM — the floor's planes and the slab under them, its walls and the back wall (the band), drawn with
 * Three.js from the floor world (`floor/floor-world.js`), with the doors (`floor3d/room-doors.js`), the desks' screens
 * (`floor3d/desk-screens.js`) and the desks' straps (`floor3d/desk-straps.js`) that stand in it. One of the renderer's
 * parts, composed by `floor3d/floor-paint.js`, which owns the frame; `docs/design/plan-13033-stage2-3d-floor.md` §§ 3.4, 3.7 and 14.7.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT DECIDES NOTHING ABOUT THE FLOOR: the plane is the theme's `plane()` document and the band the theme's band
 * documents, rasterised as the painter draws them; the clock's hands, the windows' sky and the birdhouse are drawn into
 * the band's picture from the scene, as the painter draws them, so A17's room tick is a cut — the picture drawn again.
 *
 * ⛔ WHAT MOVES IN THE ROOM IS THE SCENE's, STEPPED FROM THE PAINT — but for the elevator's leaves on the viewer's ride,
 * placed at the ride's own clock, read on every frame — AND EACH PART STATES ITS OWN MOTION: the elevator's
 * doorway and the restroom doors are `room-doors.js`'s, the desks' screens `desk-screens.js`'s. Each answers when it next
 * needs a frame, and the soonest is the room's answer.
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
 * ⛔ A RASTERISED PICTURE WAKES THE FRAME when it answers (`wake`), so a room drawn before its pictures is drawn again.
 *
 * ⛔ A PICTURE THAT CANNOT BE DRAWN IS § 9 F14's (`failed`), under the scene's asset for its document (`FLOOR.md` § 10.6
 * item 8): the scene then hands the plane or the band no document, and it is drawn again as its flat fill.
 */

import { BoxGeometry, Color, InstancedMesh, Matrix4, Mesh, PlaneGeometry } from '../vendor/three/three.module.js';
import { toon } from './toon.js';
import { slabBox, wallTrim } from './look.js';
import { CUTAWAY_H, CUTAWAY_MS, cutaway } from './view-limits.js';
import { rasterise, textureOf, textureSize } from './svg-texture.js';
import { onTerm } from './terms.js';
import { roomDoors } from './room-doors.js';
import { deskScreens } from './desk-screens.js';
import { deskStraps } from './desk-straps.js';
import { paintBirdhouse } from '../floor/bird.js';
import { SKY_PAINT } from '../floor/floor-layout.js';
import { skyMarks } from '../floor/window-light.js';

/** A wall's dress, each part an instance after its body's, in this order. */
const TRIM = Object.freeze(['cap', 'skirting', 'rail']);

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
 * @param {object} ctx.room the group the planes, band, doors and screens stand in (the `fixed` term)
 * @param {object} ctx.walls the group the walls stand in
 * @param {function(): object} ctx.art the art modules, once the page has them
 * @param {function(): ({frame: string, lamp: string}|null)} ctx.cabPalette the house theme's elevator palette, or `null`
 * @param {function(): (object|null)} ctx.ride the viewer's ride at the call, or `null` (`wire/ride.js`'s `rideNow()`)
 */
export function floorRoom({ document, renderer, cssColour, reduce, wake, failed, room, walls: wallGroup, art, cabPalette, ride }) {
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
    let paintedAt = 0;
    /** the scene's loop rate, frames a second — the rate the doors' timelines count in */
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
            doors.clipCab(world, eye);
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

                g.save();
                g.scale(k, k);
                g.translate(-b.x, -b.y);
                paintBirdhouse(g, b.portal, b.portal.sky);
                g.restore();
            });
            band.material.alphaTest = 0.5;
            band.position.set(world.band.x, 0, world.band.z);
            // The doorway's cab and leaves stand on the band, in its frame.
            band.add(doors.doorway);
            room.add(band);
            roomParts.push(band);
        }
    };

    const doors = roomDoors({ document, room, colours, cabPalette });
    const screens = deskScreens({ document, room, colours, art });
    const straps = deskStraps({ document, room, maxTexture: renderer.capabilities.maxTextureSize, art, wake, failed });

    return {
        /**
         * The room for a world: the walls and their dress in the theme's colours (`wallColours`, `look.js`'s
         * `wallPaint()`), stood again when the map moves one; the planes and the band, rasterised again when they change;
         * the doors; the screens; the straps.
         */
        paint(worldIn, sceneIn, wallColours, at) {
            world = worldIn;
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
            doors.stand(world);
            screens.stand(world);
            straps.stand(world);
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
            const waits = [screens.place(since), doors.place(world, ride(), since, loopFps)].filter((n) => n !== null);

            return waits.length === 0 ? null : Math.min(...waits);
        },

        /** One frame's cut-away at `now` for the eye and the target; true while a wall is still moving. */
        cutaway: applyCutaway,

        /** Whether a pointer's ray met the elevator's doorway in `object` (`room-doors.js`'s hit area). */
        isDoorway: doors.isDoorway,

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
        inspect() {
            const drawnDoors = doors.inspect(world);
            const drawnScreens = screens.inspect();

            return {
                leaves: drawnDoors.leaves,
                restroom: drawnDoors.restroom,
                // each lintel as drawn: its foot (the instance's translation), its height now and its full height, and whether
                // a wall of its column is lowered
                lintels: [...walls].filter(([, w]) => w.column !== null).map(([id, w]) => {
                    const m = new Matrix4();

                    w.mesh.getMatrixAt(w.index, m);

                    return { id, foot: m.elements[13], y: w.box.y, h: w.h, full: w.box.h, column: w.column.some((c) => walls.get(c)?.column === null && walls.get(c).h < walls.get(c).box.h - 1e-6) };
                }),
                ...drawnScreens,
                straps: straps.inspect(),
                cab: drawnDoors.cab,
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
                members: { planes: world === null ? 0 : world.planes.length, band: band === null ? 0 : 1, slab: slab === null ? 0 : 1, screens: drawnScreens.screens.length, straps: straps.inspect().length, restroom: drawnDoors.restroom.length },
            };
        },
    };
}
