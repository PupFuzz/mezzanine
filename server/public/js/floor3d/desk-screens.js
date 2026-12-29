/**
 * THE DESKS' SCREENS ON THE 3-D FLOOR — each monitor's picture: its glyph line and action, lit or off, the cross-fade when
 * it changes and the replay marker; stood in the room `floor3d/room-paint.js` composes.
 * `docs/design/plan-13033-stage2-3d-floor.md` §§ 3.4 and 3.5's A5 and A15 rows.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT MOVES IS THE SCENE's, STEPPED FROM THE PAINT: a screen cross-fading from what it showed to what it shows over A5's
 * frames (the old picture a second plane, the transient term's); and A15's replay marker sweeping the screen while its held
 * rendering moves (`clip-clock.js`'s `screen`), still at rest otherwise. Under reduced motion a screen is drawn at its end,
 * with no fade.
 *
 * ⛔ A SCREEN LIES ON ITS MONITOR's SCREEN FACE (`monitor-screen.js`'s `screenMatrix()`): in the face's plane and bounds, as
 * the furniture stands the monitor, drawn over the face by a depth offset — never a card in front of it.
 *
 * ⛔ A SCREEN IS LIT AS ITS DESK IS (`docs/design/FLOOR.md` § 7.3's treatment, `floor3d/desk-light.js`), its A5 cross-fade
 * with it, from the desk's `lighting` at each paint.
 */

import { Mesh, MeshBasicMaterial, PlaneGeometry } from '../vendor/three/three.module.js';
import { deskLight } from './desk-light.js';
import { textureOf } from './svg-texture.js';
import { REPLAY_LOOP, heldAt } from './clip-clock.js';
import { onTerm } from './terms.js';
import { screenMatrix } from './monitor-screen.js';

/**
 * A picture's material drawn over the monitor's screen face it is coplanar with (`monitor-screen.js`): pulled `layer`
 * steps toward the eye in depth, so it wins the depth test against the face — and the A5 fade's, a layer more, against
 * the picture — at every distance and angle, with no gap between them that a slanted view would show.
 */
const ON_FACE = (layer) => ({ polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer });

/** The screen's picture, px. */
const SCREEN = Object.freeze({ w: 256, h: 160 });

/**
 * The desks' screens.
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.room the group the screens stand in
 * @param {{monitor: string, monitorOn: string}} ctx.colours the page's colours, resolved
 * @param {function(): object} ctx.art the art modules, once the page has them
 */
export function deskScreens({ document, room, colours, art }) {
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

    const standScreens = (world) => {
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
            const state = held?.animation_id === 'A15' ? heldAt(characters, { key: s.desk.key, pose: 'present', held, act: null }, since) : null;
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
        /** A screen at every desk of the world with a monitor to show one on, its cross-fade begun where it changed. */
        stand: standScreens,
        place: placeScreens,

        /** What the browser leg reads: the screens fading, and each desk's screen with the `[fade, saturation]` it is drawn under. */
        inspect: () => ({
            fading: [...screens.values()].filter((x) => x.fade !== null).length,
            screens: [...screens].map(([desk, x]) => ({ desk, light: x.light.read() })),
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
