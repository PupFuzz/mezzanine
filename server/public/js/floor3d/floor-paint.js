/**
 * THE 3-D FLOOR's RENDERER — the floor world (`floor/floor-world.js`) drawn with Three.js over `#floor3d-canvas`, behind
 * the renderer contract the floor page is written against (`floor/floor-page.js`'s header). The one module of the 3-D
 * floor that constructs the WebGL renderer, `OrbitControls` and `CSS2DRenderer`. `docs/design/plan-13033-stage2-3d-floor.md` §§ 3.4–3.9
 * and § 4 (card#13033 stage 2 slice 4).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT DECIDES NOTHING ABOUT THE FLOOR, AND IT IS THE COMPOSER. What stands where is the world's (a projection of the
 * scene), the camera's limits and the cut-away are `floor3d/view-limits.js`'s, the keys' acts `floor3d/camera-acts.js`'s,
 * the furniture `floor3d/furniture.js`'s, the labels `floor3d/floor-labels.js`'s; the room — planes, walls, band, the
 * elevator's and the restroom's leaves, screens — is `floor3d/room-paint.js`'s, the bodies, their marks and their clock
 * `floor3d/body-paint.js`'s (over `floor3d/clip-clock.js`), the birds and the ring `floor3d/transient-paint.js`'s, the
 * ground shade `floor3d/ground-shade.js`'s (over `floor3d/shade-rects.js`), the light's figures `floor3d/look.js`'s, a
 * degraded desk's dimming `floor3d/desk-light.js`'s (drawn by the furniture, the screens and the bodies), and the one
 * frame queue `floor3d/frame-loop.js`'s. This file holds the camera and its controls, builds the parts, and draws a
 * frame: each part says when it next needs one, and the soonest is the frame's answer.
 *
 * ⛔ THE CAMERA IS `OrbitControls`, READING THE POINTER ITSELF (the operator's Q2 answer; `FLOOR.md` § 4.5): left-drag or
 * one finger turns, right-drag or two fingers pan ALONG THE FLOOR, the wheel and a pinch dolly, within `limits()` as
 * `view-limits.js`'s `configureControls()` sets them — recomputed on a resize. An Alt +
 * left-drag is taken from the controls before they see it: its vertical movement raises or lowers the eye
 * (`camera-acts.js`'s `rise()`). After every update the camera is held in the office by `view-limits.js`'s
 * `confineControls()` — the one clamp, which the keys' acts, the rise and a label's focus reach through the same
 * controls, and after which nothing updates the controls before the frame is drawn. A wheel that would
 * dolly past a limit is the page's: it scrolls the page. The controls' own key listener is never connected; the keys
 * are the house wire's, over `camera-acts.js`. Under `prefers-reduced-motion` damping is off, so every move is a cut.
 *
 * ⛔ THE FRAME LOOP RUNS ONLY WHILE SOMETHING MOVES (plan § 3.5): a walker or a bird in flight, a screen cross-fading,
 * the camera settling under damping, or a cut-away lowering or rising — a frame each display refresh and never more, since one frame is pending at a time
 * (`frame-loop.js`); and with only held loops moving (a held rendering whose `motion` is true), one frame per step of the
 * loop at its `frame_interval_ms` — a body's, a mark's, a screen's, a leaf's, a ring's step — never the display's rate. It stops the first frame none of those holds, and restarts
 * on a paint, on the controls' change (a drag, a key, a wheel), and on a resource becoming ready — a kit file parsed, a
 * creature built, the plane or the band rasterised — so a floor drawn before its models arrived is drawn again when they
 * do.
 *
 * ⛔ NO CHARACTER IS DRAWN ON BARE FLOOR: a paint asked for before the kit's kind map has answered is held and drawn when
 * it answers, or fails (`create()`'s `held`), so the bodies first appear in the frame that stands the furniture —
 * each kit piece as its model, or as a box until its file answers (`furniture.js`'s stand-ins).
 *
 * ⛔ THE ELEVATOR's DOORWAY IS A CONTROL (`FLOOR.md` § 4.5; plan § 3.8): a primary press and release on the stage that
 * moved less than `DRAG_SLOP_PX` — a click, not a turn — whose ray meets the doorway (`room-paint.js`'s hit area over its
 * surround: frame, leaves, opening and call plates) before any wall, piece of furniture or part of the room calls the page's `ride` once; a
 * body or a bird in front of it does not stand in the way, as the 2-D floor's walkers let the pointer through. Its
 * keyboard route is `floor-labels.js`'s button. The ride's cab is the 2-D floor's — `floor/cab-paint.js`'s `paintCab()`,
 * handed on as the 2-D painter hands it — and the ride's leaves are drawn by `room-paint.js` from `scene.ride`.
 *
 * ⛔ THE CLOCK (plan § 3.5) is `body-paint.js`'s and the CUT-AWAY (plan § 3.7) `room-paint.js`'s; each states its rule.
 *
 * ⛔ THE ROOM STANDS ON A SLAB IN THE STAGE's BACKDROP (`FLOOR.md` § 12's *Floor 3-D backdrop* row; plan § 14.7): the
 * canvas is cleared transparent, so the stage's own background (a gradient, `mezzanine.css`'s 3-D stage rule) is the
 * space round the room; the slab is `room-paint.js`'s and its drop shade `ground-shade.js`'s.
 *
 * ⛔ THE LIGHT NEVER CLIPS AND FOLLOWS THE WINDOWS (`FLOOR.md` § 12's *Floor 3-D light* row; plan § 14): a sun and a
 * hemisphere whose intensities sum to π, no tone curve, sRGB out; their colours are set on each paint from the phase the
 * windows' sky shows (A17's), a cut — nothing tweens, so reduced motion has nothing to turn off. After dark, by the same
 * phase and as a cut, the lamps' shades and the tank's water glow (the furniture's `glow()`), and the ground shade lays a
 * glow on each desk's top in front of its lit screen and round its lamp (`shade-rects.js`'s `deskGlows()`).
 *
 * ⛔ A LOST CONTEXT STOPS THE DRAWING AND SAYS SO (§ 7, `floor3d/main.js`'s statement), and no stage size is taken while
 * it is lost; a restored one re-uploads every texture from the canvas it is kept as and draws from the camera the viewer
 * left.
 */

import {
    Color,
    DirectionalLight,
    Group,
    HemisphereLight,
    NoToneMapping,
    PerspectiveCamera,
    Raycaster,
    SRGBColorSpace,
    Scene,
    Vector2,
    Vector3,
    WebGLRenderer,
} from '../vendor/three/three.module.js';
import { OrbitControls } from '../vendor/three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer } from '../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { configureControls, confineControls, limits } from './view-limits.js';
import { SHORTCUTS, cameraActs } from './camera-acts.js';
import { PLACEHOLDER, createFurniture, loadKitMap } from './furniture.js';
import { floorLabels } from './floor-labels.js';
import { frameLoop } from './frame-loop.js';
import { floorRoom } from './room-paint.js';
import { floorBodies } from './body-paint.js';
import { floorTransients } from './transient-paint.js';
import { floorRugs, groundShade } from './ground-shade.js';
import { LOOK, boardsShown, glowLevel, phaseOf, wallPaint } from './look.js';
import { showFloor } from './desk-light.js';
import { shadeRects } from './shade-rects.js';
import { TERMS, onTerm } from './terms.js';
import { floorWorld } from '../floor/floor-world.js';
import { cabTheme, paintCab } from '../floor/cab-paint.js';
import { DRAG_SLOP_PX } from '../wire/camera-gestures.js';

/**
 * The 3-D floor's renderer.
 *
 * @param {Document} document
 * @param {Window} window
 * @param {{reduce: boolean, lost: function(): void, restored: function(): void}} options reduced motion, read once, and
 *        what the page does when the WebGL context is lost and when it is back
 * @throws {Error} where the page's stylesheet lacks a colour the floor is painted in — before anything is drawn
 */
export function worldRenderer(document, window, { reduce, lost, restored }) {
    const canvas = document.getElementById('floor3d-canvas');
    const labelLayer = document.getElementById('floor3d-labels');
    const markLayer = document.getElementById('floor3d-marks');
    const focusLine = document.getElementById('floor3d-focus');
    const css = window.getComputedStyle(document.documentElement);
    /** The page's colour `name`, a custom property of its stylesheet — a throw naming it where the sheet defines none. */
    const cssColour = (name) => {
        const colour = css.getPropertyValue(name).trim();

        if (colour === '') {
            throw new Error(`The page's stylesheet defines no ${name} colour`);
        }

        return colour;
    };
    /** The house's trim: the walls' and the boards' colour, and the line round a placeholder, where no theme gives one. */
    const trim = cssColour('--house-trim');

    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    const scene = new Scene();
    const camera = new PerspectiveCamera(45, 1, 0.05, 1000);
    const controls = new OrbitControls(camera);
    const labelRenderer = new CSS2DRenderer({ element: labelLayer });
    /** the camera's right, re-read each frame for the labels that stand beside their sitters */
    const right = new Vector3();
    // The marks over the bodies — z's, markers, a walker's thought — in a layer and a scene of their own, apart from the
    // desks' labels, whose layer is in reading order (`floor-labels.js`).
    const markScene = new Scene();
    const markRenderer = new CSS2DRenderer({ element: markLayer });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOOK.pixelRatio));
    // The library's defaults, stated: the light never exceeds 1 on a face, so no tone curve moves the palette.
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = SRGBColorSpace;
    // The cab's clipping planes (`room-paint.js`'s `clipCab()`): a material's own planes, which no other material carries.
    renderer.localClippingEnabled = true;
    // Cleared transparent: the stage's own background gradient is the space round the room, and the slab's drop shade
    // darkens it (plan § 14.7).
    renderer.setClearColor(new Color(0, 0, 0), 0);
    // Every term's layer drawn: the budget leg narrows the camera to one at a time.
    for (const layer of Object.values(TERMS)) {
        camera.layers.enable(layer);
    }

    controls.enableDamping = !reduce;

    /** the stage's size as last reported, 0 × 0 until it first is: a hidden tab paints the floor and measures nothing */
    let surface = { width: 0, height: 0 };
    let bounds = null;
    let view = null;
    let world = null;
    let alive = true;
    let frames = 0;
    let paints = 0;
    /** when the last paint ran (`performance.now()`) — handed to every part as the instant it steps from */
    let paintAt = null;
    /** the scene's loop rate, frames a second, as the last paint carried it — the rate the furniture's swimmers step at */
    let loopFps = null;
    let screen = null;
    /** the character tree's frame (`SCENE_W` × `SCENE_H`), which the distance limit is one character's height of */
    let character = null;
    /** the pose the clamp last held the camera at — the confinement's `prev` */
    let pose = null;

    /**
     * The world's limits over the stage, re-derived on every resize and every change of the floor's extent. The first
     * stand the camera at the entry, so none are taken before the stage's size is reported; later ones leave it.
     */
    const reLimit = () => {
        if (world === null || character === null || surface.width === 0) {
            return;
        }

        const fresh = view === null;

        view = limits(world.extent, surface, character);
        configureControls(controls, view);

        if (fresh) {
            const { position, target } = view.entry;

            controls.target.set(target.x, target.y, target.z);
            camera.position.set(position.x, position.y, position.z);
            controls.update();
            pose = { eye: position, target };
        }
    };

    /** THE ONE CLAMP (plan § 3.6): the camera held in the office (`confine()`'s rule). */
    const clamp = () => {
        if (view !== null) {
            pose = confineControls(controls, view.bound, pose);
        }
    };

    const acts = cameraActs(controls, {
        surface: () => surface,
        entry: () => view.entry,
        clamp,
        bounds: () => bounds,
    });

    // ── the scene graph ────────────────────────────────────────────────────────────────────────
    const roomGroup = onTerm(new Group(), 'fixed');
    const wallGroup = new Group();
    const furnitureGroup = new Group();
    const creatures = new Group();
    const labelGroup = new Group();
    const transientGroup = new Group();

    scene.add(roomGroup, wallGroup, furnitureGroup, creatures, labelGroup, transientGroup);

    const hemi = new HemisphereLight(LOOK.phases.unset.sky, LOOK.hemi.ground, LOOK.hemi.intensity);
    const sun = new DirectionalLight(LOOK.phases.unset.sun, LOOK.sun.intensity);

    // § 10.4 item 5's one light, from the top-left of the 2-D viewer's room.
    sun.position.set(...LOOK.sun.direction.map((c) => c * 10));
    scene.add(hemi, sun);

    /** the sky phase the light was last tinted for */
    let phase = 'unset';
    /** the floor's boards as shown, sRGB 0–1: the colour a faded desk fades toward (`desk-light.js`'s `showFloor()`) */
    let boards = [1, 1, 1];
    /** The light in the phase a scene's windows show. */
    const tint = (sceneIn) => {
        phase = phaseOf(sceneIn);
        hemi.color.set(LOOK.phases[phase].sky);
        sun.color.set(LOOK.phases[phase].sun);
    };

    let art = null;
    let hooks = null;
    let furniture = null;
    let furnitureTheme = null;
    let kitMap = null;
    let labels = null;
    /** The house theme's elevator palette — the cab dialog's and the cab's room's — or `null` when that theme did not load. */
    const cabPalette = () => art.themes[art.registry?.HOUSE_THEME]?.PALETTE?.elevator ?? null;

    // ── the parts, and the one frame ───────────────────────────────────────────────────────────
    const room = floorRoom({ document, renderer, cssColour, reduce, wake: () => loop.wake(), failed: (ids) => hooks.failed(ids), room: roomGroup, walls: wallGroup, art: () => art, cabPalette });
    const bodies = floorBodies({
        document,
        creatures,
        wake: () => loop.wake(),
        art: () => art,
        failed: (ids) => hooks.failed(ids),
        now: () => window.performance.now(),
        marks: markScene,
        // a sitter fitted between paints: its chair, and the shade under it
        seated: () => {
            standFurniture();
            standShade();
        },
    });
    const transients = floorTransients({ group: transientGroup });
    const shade = groundShade({ group: roomGroup });
    const rugs = floorRugs({ document, group: roomGroup, maxTexture: renderer.capabilities.maxTextureSize, art: () => art, wake: () => loop.wake(), failed: (ids) => hooks.failed(ids) });
    /** The ground shade under what the world, the furniture and the bodies stand, in the phase the light is in; a walker's
     *  follows its body on every frame (`draw()`). */
    const standShade = () => {
        if (world !== null) {
            shade.stand(shadeRects(world, furniture?.footprints() ?? [], bodies.still(), bodies.walking(), phase), world.planes);
        }
    };

    // The pointer's ray, through every term's layer; what it may meet first is the room's structure and the furniture.
    const raycaster = new Raycaster();

    raycaster.layers.enableAll();

    /** Whether a pointer at `(clientX, clientY)` points at the elevator's doorway first (the header's rule). */
    const atDoorway = (clientX, clientY) => {
        const r = canvas.getBoundingClientRect();

        raycaster.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);

        const [first] = raycaster.intersectObjects([roomGroup, wallGroup, furnitureGroup], true);

        return first !== undefined && room.isDoorway(first.object);
    };

    /**
     * The furniture's swimmers at `now`, and when they next step — at the scene's loop rate, on the held loops' steps from
     * the last paint, so a floor whose characters loop draws no frame more for its fish — or `null` when none swims.
     */
    const swimStep = (now) => {
        if (furniture === null || !furniture.place(now)) {
            return null;
        }

        const tick = 1000 / loopFps;

        return tick - ((now - paintAt) % tick);
    };

    /**
     * One frame at `now`: the controls, the clamp, the cut-away, the bodies and their walkers' shade, the room's moving
     * parts, the birds and the fish, drawn; when the next one is needed — the soonest any of them asks for.
     */
    const draw = (now) => {
        if (!alive) {
            return null;
        }

        frames++;
        const settling = controls.update();

        clamp();

        const tweening = room.cutaway(now, camera.position, controls.target);
        const waits = [bodies.place(now), room.place(now), transients.place(now), swimStep(now)].filter((n) => n !== null);

        // a walker's shade under its body where this frame placed it
        shade.follow(bodies.foot);

        renderer.render(scene, camera);
        // the camera's right, its matrix's first column — the render above brought the matrix up to this frame's pose
        labels?.place(right.setFromMatrixColumn(camera.matrixWorld, 0));
        labelRenderer.render(scene, camera);
        markRenderer.render(markScene, camera);
        labels?.cull();

        return settling || tweening ? 0 : waits.length === 0 ? null : Math.min(...waits);
    };

    const loop = frameLoop(window, draw, { rested: () => room.rested() });
    const wake = loop.wake;

    controls.addEventListener('change', wake);

    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        alive = false;
        lost();
    });
    canvas.addEventListener('webglcontextrestored', () => {
        alive = true;
        scene.traverse((o) => {
            for (const m of [o.material].flat()) {
                if (m?.map) {
                    m.map.needsUpdate = true;
                }

                if (m?.gradientMap) {
                    m.gradientMap.needsUpdate = true;
                }
            }
        });
        restored();
        wake();
    });

    /**
     * The furniture in the floor's theme — its `PALETTE` and paint `RULES`, and its `piece3d()` and `dressing3d()`, each
     * or else the house theme's (`FLOOR.md` § 10.6 item 1) — made once the kind map has answered and a world is drawn,
     * and made again if the floor's theme changes.
     */
    const standFurniture = () => {
        if (kitMap === null || world === null) {
            return;
        }

        const own = art.themes[world.theme] ?? null;
        const house = art.themes[art.registry?.HOUSE_THEME] ?? null;

        // A floor whose theme module and house theme both failed to load (§ 9 F14) draws its desks' placeholders alone,
        // which need no palette, only the edges' colours.
        const { PALETTE, RULES } = own ?? house ?? { PALETTE: null, RULES: { line: trim, highlight: PLACEHOLDER } };

        if (furniture === null || furnitureTheme !== world.theme) {

            furniture?.dispose();
            furnitureTheme = world.theme;
            furniture = createFurniture(furnitureGroup, {
                map: kitMap,
                theme: world.theme,
                palette: PALETTE,
                rules: RULES,
                pixelRatio: renderer.getPixelRatio(),
                piece3d: typeof own?.piece3d === 'function' ? own.piece3d : typeof house?.piece3d === 'function' ? house.piece3d : null,
                dressing3d: typeof own?.dressing3d === 'function' ? own.dressing3d : typeof house?.dressing3d === 'function' ? house.dressing3d : null,
                reduce,
                ready: () => {
                    onTerm(furnitureGroup, 'furniture');
                    standShade();
                    wake();
                },
                failed: (ids) => hooks.failed(ids),
            });
        }

        furniture.rebuild(world, bodies.chairs());
        furniture.glow(glowLevel(phase));
        onTerm(furnitureGroup, 'furniture');
        wake();
    };

    const resize = (s) => {
        // While the context is lost the stage is withdrawn to a line, not a size to frame the floor over: limits read off
        // it would hold no pose, and the restore's first frame, drawn before the box is reported whole, would move the
        // camera to them.
        if (!alive) {
            return;
        }

        surface = s;
        renderer.setSize(s.width, s.height, false);
        labelRenderer.setSize(s.width, s.height);
        markRenderer.setSize(s.width, s.height);
        camera.aspect = s.width / s.height;
        camera.updateProjectionMatrix();
        reLimit();
        wake();
    };

    return {
        camera(screenIn) {
            screen = screenIn;

            return {
                /** The camera an act left: the 3-D camera is the controls', so showing one is drawing a frame. */
                show: () => {
                    wake();
                },
                /** The camera a paint draws at: the controls' own, so the frame's is passed through untouched. */
                current: (frameCamera) => frameCamera,
                /** *Fit the floor*: the entry pose, re-derived for the stage as it stands. */
                fit: () => {
                    if (view !== null) {
                        acts.fit();
                    }

                    wake();
                },
                resize: (s) => {
                    screen.resize(s);
                    resize(s);
                },
                /**
                 * The pointer is the controls': connected to the stage, its wheel released to the page at a dolly limit.
                 * The stage's context menu is the controls' to suppress (right-drag pans). An Alt + left press is the
                 * rise's: its listener is added before the controls' and stops the event there, so they neither turn
                 * nor pan for it, and the drag's vertical movement raises or lowers the eye until it is released.
                 */
                gestures(stage) {
                    let rising = null;

                    stage.addEventListener('pointerdown', (event) => {
                        if (!event.altKey || event.button !== 0 || view === null) {
                            return;
                        }

                        event.stopImmediatePropagation();
                        event.preventDefault();
                        stage.setPointerCapture(event.pointerId);
                        rising = { id: event.pointerId, y: event.clientY };
                    });
                    stage.addEventListener('pointermove', (event) => {
                        if (rising?.id !== event.pointerId) {
                            return;
                        }

                        acts.rise(event.clientY - rising.y);
                        rising.y = event.clientY;
                        wake();
                    });

                    for (const type of ['pointerup', 'pointercancel']) {
                        stage.addEventListener(type, (event) => {
                            if (rising?.id === event.pointerId) {
                                rising = null;
                            }
                        });
                    }

                    // A click on the doorway rides (the header's rule): a primary press that comes up where it went down.
                    let press = null;

                    stage.addEventListener('pointerdown', (event) => {
                        press = event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
                    });
                    stage.addEventListener('pointerup', (event) => {
                        const was = press;

                        press = null;

                        if (was?.id === event.pointerId && hooks !== null && Math.hypot(event.clientX - was.x, event.clientY - was.y) < DRAG_SLOP_PX
                            && atDoorway(event.clientX, event.clientY)) {
                            hooks.ride();
                        }
                    });

                    controls.connect(stage);
                    stage.addEventListener('wheel', (event) => {
                        const d = controls.getDistance();
                        const atLimit = event.deltaY < 0 ? d <= controls.minDistance + 1e-6 : d >= controls.maxDistance - 1e-6;

                        controls.enableZoom = !(view !== null && event.deltaY !== 0 && atLimit);
                    }, { capture: true, passive: true });
                },
                keys: { acts, shortcuts: SHORTCUTS },
            };
        },

        create(artIn, hooksIn) {
            art = artIn;
            hooks = hooksIn;
            labels = floorLabels(labelLayer, labelGroup, {
                select: hooks.select,
                link: hooks.link,
                focused: (point, what) => {
                    // Keyboard focus on a desk's name or the elevator: the target to it, the eye moved by the same vector
                    // — the angles and the distance left as they are (plan § 3.6).
                    const to = new Vector3(point.x, 0, point.z);

                    camera.position.add(to.clone().sub(controls.target));
                    controls.target.copy(to);
                    controls.update();
                    clamp();
                    focusLine.textContent = `looking at ${what}`;
                    wake();
                },
                ride: hooks.ride,
            });

            /**
             * The scene a paint was asked for before the kit's kind map answered: the room is drawn whole, so until the
             * map has answered — or failed, when every kind is art that cannot be drawn — nothing is drawn, and the last scene asked for
             * is painted then. Without it the bodies would be drawn on a floor whose furniture cannot be stood yet.
             */
            let held = null;
            let kitAnswered = false;

            loadKitMap().then((map) => {
                kitMap = map;
                kitAnswered = true;

                if (held !== null) {
                    const sceneIn = held;

                    held = null;
                    drawing.paint(sceneIn);
                }
            });

            const drawing = {
                paint(sceneIn) {
                    if (sceneIn === null) {
                        return;
                    }

                    if (!kitAnswered) {
                        held = sceneIn;

                        return;
                    }

                    const extent = world?.extent ?? null;

                    world = { ...floorWorld(sceneIn), theme: sceneIn.theme };
                    bounds = screen.camera().bounds;

                    const palette = (art.themes[sceneIn.theme] ?? art.themes[art.registry?.HOUSE_THEME])?.PALETTE;

                    if (extent === null || extent.w !== world.extent.w || extent.d !== world.extent.d) {
                        character = { w: art.characters.SCENE_W, h: art.characters.SCENE_H };
                        reLimit();
                    }

                    const at = window.performance.now();

                    paints++;
                    paintAt = at;
                    loopFps = sceneIn.loop_fps;
                    tint(sceneIn);
                    boards = boardsShown(palette, trim, phase);
                    showFloor(boards);
                    room.paint(world, sceneIn, wallPaint(palette, trim), at);
                    rugs.stand(world.rugs);
                    // the bodies first: a sitter fitted on its chair stands that chair (`bodies.chairs()`)
                    bodies.paint(world, at);
                    standFurniture();
                    standShade();
                    transients.paint(world, at);
                    labels.sync(world);
                    labels.riding((sceneIn.ride ?? null) !== null);
                    wake();
                },

                /**
                 * The 1 s age tick: the desks' strings again, written into the labels — nothing moves, so no frame is drawn
                 * for it (a label is DOM, and its new text shows as it is written).
                 */
                refresh(sceneView) {
                    if (sceneView === null || world === null) {
                        return;
                    }

                    world = { ...floorWorld(sceneView), theme: sceneView.theme };
                    labels.sync(world);
                },

                /** The ride's cab drawing (§ 4.5): the 2-D floor's, one cab for every page. */
                paintCab,

                /** The page's cab dialog in the house theme's elevator palette, as the 2-D floor's (card#12039). */
                cabTheme: (dialog) => cabTheme(dialog, cabPalette()),

                /**
                 * What the browser leg reads (`tools/design/floor3d.browser.mjs`): the camera, the frames drawn, the
                 * walls' heights, the renderer's counters, and § 6's figures term by term after a render of each alone —
                 * or, with `{ terms: false }`, everything but those renders, a read cheap enough to poll. It carries no
                 * fact and moves nothing.
                 */
                inspect({ terms: byTerm = true } = {}) {
                    const terms = {};

                    if (byTerm) {
                        for (const [term, layer] of Object.entries(TERMS)) {
                            camera.layers.set(layer);
                            renderer.render(scene, camera);
                            terms[term] = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
                        }

                        camera.layers.enableAll();
                        renderer.render(scene, camera);
                    }

                    // Every texture the floor holds: the room's and the screens' maps, and each creature's own (its face
                    // atlas open and shut and its paint) with its skeleton's bone texture (`body-paint.js`'s).
                    const held = bodies.inspect(camera, surface);
                    const textures = [...held.textures];

                    scene.traverse((o) => {
                        if (!held.meshes.has(o) && o.material?.map) {
                            textures.push({ width: o.material.map.image.width, height: o.material.map.image.height, float: false });
                        }
                    });

                    const heights = room.heights();
                    /** Where the world point `(x, y, z)` is drawn on the stage, CSS px. */
                    const stageAt = (x, y, z) => {
                        const q = new Vector3(x, y, z).project(camera);

                        return { x: ((q.x + 1) / 2) * surface.width, y: ((1 - q.y) / 2) * surface.height };
                    };
                    // where the doorway's centre is drawn on the stage — what the browser leg clicks
                    const door = world?.band?.elevator ?? null;
                    // the cab's room on the stage: its opening's corners and all eight of its box's — what the cab row's
                    // clip check reads
                    const r = world?.band?.cab?.room ?? null;
                    const onStage = (u, v, w) => stageAt(r.x + u * r.w, r.y + v * r.h, r.z + w * r.d);
                    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
                    const cabSeen = r === null ? null : { opening: corners.map(([u, v]) => onStage(u, v, 1)), box: [0, 1].flatMap((w) => corners.map(([u, v]) => onStage(u, v, w))) };

                    return {
                        frames,
                        paints,
                        paintedAt: paintAt,
                        clock: held.clock,
                        marks: [...markLayer.children].map((e) => ({ key: e.dataset.key ?? null, kind: e.dataset.kind ?? 'thought', levels: [...e.children].map((c) => Number(c.dataset.level ?? -1)), text: e.textContent, shown: e.style.display !== 'none' })),
                        polar: controls.getPolarAngle(),
                        azimuth: controls.getAzimuthalAngle(),
                        distance: controls.getDistance(),
                        limits: view === null ? null : { polar: view.polar, distance: view.distance, near: view.near, far: view.far, bound: view.bound },
                        target: controls.target.toArray(),
                        eye: camera.position.toArray(),
                        doorway: door === null ? null : stageAt(door.x + door.w / 2, door.y + door.h / 2, door.z),
                        // where each call plate's centre is drawn on the stage — what the call-plate row clicks
                        callPlates: door === null ? null : Object.fromEntries(Object.entries(world.band.calls).map(([k, c]) => [k, stageAt(c.x + c.w / 2, c.y + c.h / 2, c.z)])),
                        cab: cabSeen,
                        walls: heights.walls,
                        calls: renderer.info.render.calls,
                        triangles: renderer.info.render.triangles,
                        memory: { ...renderer.info.memory },
                        terms,
                        textures,
                        bodies: held.bodies,
                        seats: held.seats,
                        interns: held.interns,
                        turns: held.turns,
                        desks: world === null ? [] : world.desks.map((d) => ({ key: d.key, back: d.slab.back, front: d.slab.front, left: d.slab.left, right: d.slab.right, seat: d.seat_id, lighting: d.lighting,
                            // a point of its top's right front quarter, clear of its monitor, its props and its sitter, on
                            // the stage — the browser leg's pixel read of its lighting
                            top: stageAt(d.slab.left + 0.8 * (d.slab.right - d.slab.left), d.slab.top, d.slab.front - 0.2 * (d.slab.front - d.slab.back)) })),
                        faces: held.faces,
                        room: room.inspect(),
                        rugs: rugs.inspect(),
                        transient: transients.inspect(),
                        requested: furniture?.requested() ?? [],
                        swimmers: furniture?.swimmers() ?? [],
                        // each desk's furniture as its instances are lit (the bodies' and the screens' are `clock` and `room`)
                        lit: furniture?.lit() ?? [],
                        // the furniture's edges: each mesh marked and inked, and the figures its materials share
                        ink: furniture?.ink() ?? null,
                        labels: labels.count(),
                        look: {
                            phase,
                            boards,
                            hemi: { sky: `#${hemi.color.getHexString()}`, ground: `#${hemi.groundColor.getHexString()}`, intensity: hemi.intensity },
                            sun: { colour: `#${sun.color.getHexString()}`, intensity: sun.intensity, position: sun.position.toArray() },
                            toneMapping: renderer.toneMapping,
                            // the canvas's clear, which lets the stage's backdrop through
                            clearAlpha: renderer.getClearAlpha(),
                            contextAlpha: renderer.getContext().getContextAttributes().alpha,
                            pixelRatio: renderer.getPixelRatio(),
                            shade: shade.inspect(),
                            // what glows after dark: the level the phase lights it at, and each glowing material
                            glow: { level: glowLevel(phase), lit: furniture?.glows() ?? [] },
                            // the world's own counts the shade is held to: the still bodies, the walkers, the placements
                            // standing on the floor, the area of the wall cells at the floor, the band, the floor lamps
                            population: world === null ? null : {
                                still: bodies.still().length,
                                walking: bodies.walking().length,
                                standing: furniture?.standing() ?? 0,
                                wallArea: world.walls.filter((w) => w.box.y === 0).reduce((s, w) => s + w.box.w * w.box.d, 0),
                                band: world.band === null ? 0 : 1,
                                lamps: world.pieces.filter((p) => p.kind === LOOK.shade.pool.kind).length,
                            },
                        },
                    };
                },
            };

            return drawing;
        },
    };
}
