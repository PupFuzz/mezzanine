/**
 * THE 3-D FLOOR'S CAMERA BEFORE ITS STAGE IS MEASURED, AS IT IS RESIZED AND ACROSS A LOST WebGL CONTEXT — the shipped
 * `floor3d/floor-paint.js` run whole over a scene, its camera read off every frame it draws. argv[2] is the client's
 * `wire/` directory (shipped or a mutated copy), stdin is
 * `{ "scenes": [{ run, scene }, …] }` — the scenes the harness's floor screen drew — and stdout is
 * `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The order driven is a browser's: the context lost, the stage's box reported collapsed to a line (`mezzanine.css`'s
 * `data-webgl` rule), the context restored, a frame drawn, and only then the box reported whole again — a frame's
 * animation callbacks run before its resize observations. Three's `WebGLRenderer` is a stand-in that keeps the camera it
 * is handed and draws nothing; the camera, its controls and the clamp are the vendored library's and the shipped modules'.
 *
 * The legs:
 * - `kept` — from the opening view, and from a view the viewer turned, slid and zoomed, no frame drawn after the restore
 *   moves the eye or the target, or draws at another aspect.
 * - `resized` — a stage whose size changed while the context was lost is drawn at its new aspect once its box is
 *   reported, and a stage resized with the context live at once, each with the pose the viewer moved the camera to kept.
 * - `followed` — a phone turned from upright to its side and back fits the floor to the stage each time while the viewer has
 *   not moved the view: as it opened, after a press that moved nothing, after *Fit* (a damped turn still coasting then
 *   included), and turned while the context was lost.
 * - `moved` — a view the viewer moved, by each way there is to, stays where it is through the same turn.
 * - `unsized` — a floor painted before its stage's size is first reported, as in a tab opened in the background, where
 *   nothing is measured until the tab is shown, opens at the entry once the size is reported — also where the context was
 *   lost and restored in between — and a view the viewer moves to afterwards is kept when the stage is resized.
 * - `brought` — a desk brought into view stands in the middle of the stage, and with a card over the stage's right or foot in
 *   the middle of the rest of it.
 * - `swapped` — a work act's prop put in at its dwell's end (`docs/design/FLOOR.md` § 6.9): the drawing takes the change
 *   with no paint, puts the prop's pictures in the desk's element and draws one frame; and it takes one before its kit has
 *   answered, with nothing painted yet to put it on.
 *
 * ⚠ WHAT IT DOES NOT SEE: a WebGL context, the stylesheet's collapse or the browser's own event order, which are stated
 * above and driven here by hand.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { furnitureKit } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const url = (path) => pathToFileURL(join(wire, '..', path)).href;
const THREE = url('vendor/three/three.module.js');
const PAINT = url('floor3d/floor-paint.js');
/** Three as `floor-paint.js` imports it, its WebGL renderer the stand-in (a module's own export wins over a star's). */
const STAND_IN = `data:text/javascript,${encodeURIComponent(`export * from ${JSON.stringify(THREE)}; export const WebGLRenderer = globalThis.StandInRenderer;`)}`;

registerHooks({
    resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true }
        : context.parentURL === PAINT && specifier.endsWith('/three.module.js') ? { url: STAND_IN, shortCircuit: true }
            : next(specifier, context)),
});

/** The camera the last frame was drawn with. */
let eye = null;

/** Each frame drawn: the eye, the target's direction (the camera's quaternion) and the aspect it was drawn at. */
let drawn = [];

globalThis.StandInRenderer = class {
    capabilities = { maxTextureSize: 4096 };

    setPixelRatio() {}

    getPixelRatio() { return 1; }

    setClearColor() {}

    setSize() {}

    render(scene, camera) {
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        eye = camera;
        drawn.push({ pose: [...camera.position.toArray(), ...camera.quaternion.toArray()], aspect: camera.aspect });
    }
};

/** Anything a picture or a style is read from or written to, thrown away. */
const inert = new Proxy(function () {}, { get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : inert), set: () => true, apply: () => inert });
const pixel = new Proxy({}, { get: (_, name) => (name === 'getImageData' ? () => ({ data: [0, 0, 0, 255] }) : inert), set: () => true });

/** An element of the page: its children and listeners kept, its box and its pictures nothing. */
class Element extends EventTarget {
    children = [];

    dataset = {};

    style = {};

    ownerDocument = page;

    setAttribute() {}

    removeAttribute() {}

    toggleAttribute() {}

    append(...nodes) { this.children.push(...nodes); }

    appendChild(node) { this.insertBefore(node, null); }

    insertBefore(node, before) {
        this.children = this.children.filter((child) => child !== node);
        const at = this.children.indexOf(before);

        this.children.splice(at === -1 ? this.children.length : at, 0, node);
        node.parentNode = this;
    }

    replaceChildren(...nodes) { this.children = nodes; }

    remove() {}

    setPointerCapture() {}

    releasePointerCapture() {}

    /** Focus here is the keyboard's: the one selector asked for is `:focus-visible`. */
    matches() { return true; }

    attachShadow() { return this; }

    querySelector() { return inert; }

    getContext() { return pixel; }

    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
}

const page = Object.assign(new EventTarget(), { createElement: () => new Element(), querySelector: () => null, body: inert, documentElement: inert, defaultView: { Element, getComputedStyle: () => ({}) } });

globalThis.Image = class {
    decode() { return Promise.resolve(); }
};

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const characters = await import(pathToFileURL(join(repo, 'resources', 'characters', 'index.js')).href);
const props = await import(pathToFileURL(join(repo, 'resources', 'floor', 'acts.js')).href);
const { HOUSE } = await furnitureKit();
const { worldRenderer } = await import(PAINT);
const { Vector3 } = await import(THREE);
const { floorWorld, ROOM_H_U } = await import(url('floor/floor-world.js'));
const { ENTRY_MARGIN } = await import(url('floor3d/view-limits.js'));

const STAGE = { width: 1400, height: 779 };
/** The stage as the page leaves it while the context is lost. */
const WITHDRAWN = { width: 1400, height: 1 };
const legs = { kept: [], resized: [], followed: [], moved: [], unsized: [], brought: [], swapped: [] };
const printed = {};

/**
 * The floor painted over `scene`, its stage's size reported as `size` before the paint, or not before it where `null`: its canvas's events, its
 * stage's box, its label layer, its paints and its frames, each driven by hand. `early` is handed the drawing before its kit answers.
 */
const floor = async (scene, { size = STAGE, reduce = true, early = () => {} } = {}) => {
    const elements = new Map();
    let queued = null;
    let painted = 0;

    drawn = [];
    page.getElementById = (id) => elements.get(id) ?? elements.set(id, new Element()).get(id);

    const window = {
        devicePixelRatio: 1,
        performance,
        getComputedStyle: () => ({ getPropertyValue: () => '#808080' }),
        requestAnimationFrame: (f) => { queued = f; return 1; },
        // a held loop's next step: the frames drawn are the ones asked for here
        setTimeout: () => 1,
        clearTimeout() {},
    };
    const renderer = worldRenderer(page, window, { reduce, lost() {}, restored() {} });
    const view = renderer.camera({ resize() {}, camera: () => { painted += 1; return { bounds: { x: 0, y: 0, w: 1, h: 1 } }; } }, () => {});

    // the controls read a pan's length off the stage they are connected to
    const stage = Object.assign(new Element(), { clientWidth: STAGE.width, clientHeight: STAGE.height });

    view.gestures(stage);
    if (size !== null) view.resize(size);
    const drawing = renderer.create({ themes: { studio: HOUSE }, registry: { HOUSE_THEME: 'studio' }, characters, props }, { select() {}, link: () => '', ride() {}, rideNow: () => null, failed() {} });

    drawing.paint(scene);
    early(drawing);

    /** The frame asked for, if one was, drawn; the last one drawn. */
    const frame = () => {
        const f = queued;

        queued = null;
        f?.();

        return drawn.at(-1);
    };

    // the kit's kind map is no file under node, so its load fails and the scene held for it is painted, which reads the
    // screen's camera
    for (let k = 0; k < 500 && painted === 0; k++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    if (painted === 0) throw new Error('the scene was never painted');
    frame();

    return { view, frame, drawing, stage, canvas: elements.get('floor3d-canvas'), labels: elements.get('floor3d-labels'), paints: () => painted };
};

/** Where `after` parts from `before`: its pose, or an aspect that is not `aspect`. */
const apart = (what, before, after, aspect) => [
    ...(after.pose.every((v, k) => Math.abs(v - before.pose[k]) < 1e-9) ? [] : [`${what}: the camera went from [${before.pose.map((v) => v.toFixed(3))}] to [${after.pose.map((v) => v.toFixed(3))}]`]),
    ...(Math.abs(after.aspect - aspect) < 1e-9 ? [] : [`${what}: drawn at the aspect ${after.aspect}, not the stage's ${aspect}`]),
];
const aspectOf = (s) => s.width / s.height;
const lose = ({ view, canvas }) => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    view.resize(WITHDRAWN);
};

/** A phone held upright and turned on its side, as its stage is then. */
const UPRIGHT = { width: 390, height: 600 };
const SIDEWAYS = { width: 844, height: 240 };

/** Where the floor's room box parts from fitting the stage `size` in the last frame: a corner past the margin, or none at it. */
const unfit = (what, scene, size) => {
    const { extent } = floorWorld(scene);
    const corners = [-1, 1].flatMap((sx) => [0, ROOM_H_U].flatMap((y) => [-1, 1].map((sz) => new Vector3((sx * extent.w) / 2, y, (sz * extent.d) / 2).project(eye))));
    const inside = Math.min(...corners.flatMap(({ x, y }) => [((1 - Math.abs(x)) * size.width) / 2, ((1 - Math.abs(y)) * size.height) / 2]));

    return Math.abs(inside - ENTRY_MARGIN) < 0.01 ? [] : [`${what}: the room's nearest corner to the stage's edge stands ${inside.toFixed(2)} px inside it, not ${ENTRY_MARGIN}`];
};

/** A pointer's event on `stage` at `(x, y)`. */
const point = (stage, type, x, y, members = {}) => stage.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: x, clientY: y, pageX: x, pageY: y, ...members }));

/** A press on the stage carried `dx`, `dy` and let go; the controls hear the moves and the release on the document. */
const press = ({ stage }, dx, dy, members = {}) => {
    point(stage, 'pointerdown', 200, 200, members);
    if (dx !== 0 || dy !== 0) {
        point(stage, 'pointermove', 200 + dx, 200 + dy, members);
        point(page, 'pointermove', 200 + dx, 200 + dy, members);
    }
    point(stage, 'pointerup', 200 + dx, 200 + dy, members);
    point(page, 'pointerup', 200 + dx, 200 + dy, members);
};

/** Every way the viewer moves the view, each on its own. */
const MOVES = {
    'a key\'s turn': ({ view }) => { view.keys.acts.drag(60, 0); view.show(); },
    'a drag': (f) => press(f, 60, 30),
    'a right-drag': (f) => press(f, 60, 0, { button: 2 }),
    'an Alt + drag': (f) => press(f, 0, 60, { altKey: true }),
    'a wheel': ({ stage }) => point(stage, 'wheel', 200, 200, { deltaY: -100, deltaMode: 0 }),
    'a desk brought into view': ({ view }, scene) => view.focus(scene.desks[0].key, {}),
    'a name\'s focus': ({ labels }) => labels.children.find((e) => e.dataset.kind === 'name').dispatchEvent(new Event('focus')),
};

for (const { run, scene } of scenes) {
    const opened = await floor(scene);
    const { view, frame, canvas } = opened;
    const entry = drawn.at(-1);

    if (!(entry?.pose[1] > 0)) {
        legs.kept.push(`CONTROL: [${run}] no frame was drawn from the entry`);
        continue;
    }

    const { acts } = view.keys;

    for (const [what, move] of [['the opening view', () => {}], ['a view turned, slid and zoomed', () => { acts.drag(60, 40); acts.drag(90, 30, { shift: true }); acts.zoomStep(2); }]]) {
        move();
        view.show();

        const before = frame();

        if (what !== 'the opening view' && before.pose.every((v, k) => Math.abs(v - entry.pose[k]) < 1e-3)) legs.kept.push(`CONTROL: [${run}] the viewer's acts moved nothing`);

        lose(opened);
        canvas.dispatchEvent(new Event('webglcontextrestored'));

        const count = drawn.length;

        legs.kept.push(...apart(`[${run}] ${what}, the first frame after the restore`, before, frame(), aspectOf(STAGE)));
        view.resize(STAGE);
        legs.kept.push(...apart(`[${run}] ${what}, once the stage's box is back`, before, frame(), aspectOf(STAGE)));
        if (drawn.length !== count + 2) legs.kept.push(`CONTROL: [${run}] ${drawn.length - count} frames were drawn after the restore, not 2`);
        printed[what] = { before, after: drawn.at(-1) };
    }

    const before = drawn.at(-1);
    const wider = { width: 1600, height: 779 };

    lose(opened);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    frame();
    view.resize(wider);
    legs.resized.push(...apart(`[${run}] the window widened while the context was lost`, before, frame(), aspectOf(wider)));
    view.resize(STAGE);
    legs.resized.push(...apart(`[${run}] the window resized with the context live`, before, frame(), aspectOf(STAGE)));

    for (const [what, reduce, before] of [
        ['as it opened', true, () => {}],
        ['after a press that moved nothing', true, (f) => press(f, 0, 0)],
        ['after Fit', true, (f) => { MOVES['a drag'](f); f.frame(); f.view.fit(); }],
        ['after Fit with a turn still coasting', false, (f) => {
            MOVES['a drag'](f);
            f.frame();
            f.view.fit();
            const count = drawn.length;
            for (let k = 0; k < 600 && f.frame(); k++);
            if (drawn.length < count + 5) legs.followed.push(`CONTROL: [${run}] the turn did not coast past Fit`);
        }],
    ]) {
        const phone = await floor(scene, { size: UPRIGHT, reduce });

        before(phone);
        for (const size of [SIDEWAYS, UPRIGHT]) {
            phone.view.resize(size);
            phone.frame();
            legs.followed.push(...unfit(`[${run}] ${what}, turned to ${size.width} × ${size.height}`, scene, size));
        }
    }

    {
        const phone = await floor(scene, { size: UPRIGHT });

        lose(phone);
        phone.canvas.dispatchEvent(new Event('webglcontextrestored'));
        phone.view.resize(SIDEWAYS);
        phone.frame();
        legs.followed.push(...unfit(`[${run}] turned while the context was lost`, scene, SIDEWAYS));
    }

    // From its side to upright, where the limits open out, so nothing but a refit could move the camera.
    for (const [what, move] of Object.entries(MOVES)) {
        const phone = await floor(scene, { size: SIDEWAYS });
        const stood = drawn.at(-1);

        move(phone, scene);

        const left = phone.frame();

        if (left.pose.every((v, k) => Math.abs(v - stood.pose[k]) < 1e-3)) legs.moved.push(`CONTROL: [${run}] ${what} moved nothing`);
        phone.view.resize(UPRIGHT);
        legs.moved.push(...apart(`[${run}] ${what}, then the phone turned`, left, phone.frame(), aspectOf(UPRIGHT)));
    }

    for (const lost of [false, true]) {
        const what = `[${run}] a floor painted before its stage was measured${lost ? ', its context lost and restored first' : ''}`;
        const late = await floor(scene, { size: null });

        if (lost) {
            lose(late);
            late.canvas.dispatchEvent(new Event('webglcontextrestored'));
            late.frame();
        }

        late.view.resize(STAGE);
        legs.unsized.push(...apart(`${what}, against the entry`, entry, late.frame(), aspectOf(STAGE)));
        late.view.keys.acts.drag(60, 40);
        late.view.keys.acts.zoomStep(2);
        late.view.show();

        const moved = late.frame();

        if (moved.pose.every((v, k) => Math.abs(v - entry.pose[k]) < 1e-3)) legs.unsized.push(`CONTROL: ${what}: the viewer's acts moved nothing`);
        late.view.resize(wider);
        legs.unsized.push(...apart(`${what}, moved by the viewer and then resized`, moved, late.frame(), aspectOf(wider)));
    }

    {
        const count = drawn.length;

        try {
            const desk = scene.desks.find((d) => d.elements.some((e) => e.member === 'act'));
            const slot = desk.elements.find((e) => e.member === 'act');
            const globe = [{ key: desk.key, element: { ...slot, prop: 'browse', asset: 'prop:browse', animation: null } }];
            const standing = ({ labels }) => labels.children.filter((e) => e.dataset.key === desk.key && e.dataset.member === 'act').map((e) => [e.dataset.prop, e.children.length]);

            const paints = opened.paints();

            opened.drawing.swapProps(globe);

            if (JSON.stringify(standing(opened)) !== '[["browse",2]]') legs.swapped.push(`[${run}] ${desk.key} stands ${JSON.stringify(standing(opened))} after a swap to the globe's two pictures`);
            if (opened.paints() !== paints) legs.swapped.push(`[${run}] a swap painted the floor again`);

            frame();
            if (drawn.length !== count + 1) legs.swapped.push(`[${run}] ${drawn.length - count} frames were drawn for a swap, not 1`);

            const early = await floor(scene, { early: (drawing) => drawing.swapProps(globe) });

            if (standing(early)[0]?.[0] !== (slot.prop ?? '')) legs.swapped.push(`[${run}] a swap before the first paint left ${desk.key} with ${JSON.stringify(standing(early))}`);
        } catch (error) {
            legs.swapped.push(`[${run}] ${error.message}`);
        }
    }

    // Close in, so the room's edge holds no view back: the floor's point under the stage's middle, and where a card then puts it.
    // Up the stage is into the room, so a step there is drawn shorter than one across it: the foot's case allows for that.
    {
        const close = await floor(scene);
        const { view: near } = close;
        const { key } = scene.desks[Math.floor(scene.desks.length / 2)];
        const bring = (inset) => {
            near.focus(key, inset);
            close.frame();
        };

        near.keys.acts.zoomStep(8);
        bring({});

        const point = eye.position.clone();
        const along = new Vector3(0, 0, 0.5).unproject(eye).sub(point);

        point.addScaledVector(along, -point.y / along.y);

        for (const [what, inset, at] of [['no card', {}, [0, 0]], ['a card on the right', { right: 440 }, [-440 / STAGE.width, 0]], ['a card at the foot', { bottom: 300 }, [0, 300 / STAGE.height]]]) {
            bring(inset);

            const { x, y } = point.clone().project(eye);

            if (Math.abs(x - at[0]) > 0.02 || Math.abs(y - at[1]) > (at[1] === 0 ? 0.02 : 0.12)) {
                legs.brought.push(`[${run}] ${what}: the desk stands at (${x.toFixed(3)}, ${y.toFixed(3)}) of the stage, not at (${at.map((n) => n.toFixed(3))})`);
            }
        }
    }
}

if (scenes.length === 0) legs.kept.push('CONTROL: no scene was read');

process.stdout.write(JSON.stringify({ legs, printed }));
