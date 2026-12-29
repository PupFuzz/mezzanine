/**
 * card#13521 — A TRIP WALKER's THOUGHT, AS BOTH FLOORS DRAW IT: the probe `ACharacterVisitsTheSnackCornerTest` reads
 * which bubble text a trip's walker carries on each leg through. The
 * 2-D side is `floor/painter.js`'s `paint()` over a fake DOM — per glide (one a walk leg), the frame its walk begins at and
 * the thought text drawn inside it; the 3-D side is `floor/floor-world.js`'s `floorWorld()` handed to
 * `floor3d/body-paint.js`'s `floorBodies()` and placed at the middle frame of each of the walker's legs from the paint
 * on — the thought label's text over the walker there, or `null`.
 *
 * argv[2]: the module tree's root (`server/public/js` or a mutated copy). stdin: `{ paints: [{ scene, effect }] }` — a
 * frame's scene and ONE of its effects, painted alone so each floor draws that one walker; or `effect` null, the scene
 * painted as it is and placed once, at its paint. stdout: one answer per paint, `{ glides: [{ from_frame, texts }],
 * placed: [{ frame, text }], chat }`, a text being the bubble's lines joined by a space. A paint that names instants (`at`, ms
 * into the effect) is asked the walker's chat too (§ 6.6 item 4): `chat.two_d`, when its speech mark (`mark`), each turned
 * gaze (`gazes`, with the image) and its own standing image's absence (`hidden`) are drawn, as spans of ms into the
 * effect read off their animations; and `chat.three_d`, at each instant, the body's turn about `y` and whether the speech
 * mark is over it. `chat.first_turn` is the body's turn as the paint itself placed it, before any instant was asked. A paint
 * that names `cut_at` is painted once more after its instants, that far in and with no chat — the render that finds one of
 * the pair working — over the bodies already standing, and `chat.cut_turn` is the body's turn then.
 *
 * ⚠ WHAT IT DOES NOT SEE: pixels, or the 3-D creature itself — `floor3d/creature-paint.js` is replaced by a stub whose
 * mesh is always visible, since the build stops at a canvas this probe does not have, and `floor3d/seat-fit.js` by one
 * that seats a sitter in its own pose, since the fit measures the built creature's vertices; the label is read off the
 * marks group's objects, never off a renderer.
 */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from './fake-svg-node.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2];
const mod = (path) => import(pathToFileURL(join(root, path)).href);
const THREE = pathToFileURL(join(root, 'vendor', 'three', 'three.module.js')).href;
const STUB = `data:text/javascript,${encodeURIComponent(`export async function createCreature() {
    const mesh = { visible: true, position: { set() {} }, rotation: { y: null }, layers: { enable() {} }, traverse(f) { f(this); } };
    return { mesh, parts: { top: 1, size: 1, tall: 1 }, pose() {}, blink() {}, fade() {}, light() {}, lit: () => [1, 1], hold() {}, holding: () => null, dispose() {}, textures: () => [] };
}`)}`;
const SEAT_STUB = `data:text/javascript,${encodeURIComponent(`export function seatFit() {
    return { chair: null, sleep: { lean: 'forward', pitch: 0, rest: null }, fits: () => true, pose: (name) => name };
}`)}`;
const STUBS = { './creature-paint.js': STUB, './seat-fit.js': SEAT_STUB };

registerHooks({
    resolve: (specifier, context, next) => (specifier === 'three'
        ? { url: THREE, shortCircuit: true }
        : STUBS[specifier] !== undefined && context.parentURL?.endsWith('/floor3d/body-paint.js')
            ? { url: STUBS[specifier], shortCircuit: true }
            : next(specifier, context)),
});

/** A fake element with what the 3-D marks touch beyond the painter's node: its removal. */
class Element extends Node {
    remove() {}

    // What `CSS2DObject` asks of its element when its label leaves the marks group.
    get ownerDocument() { return { defaultView: { Element } }; }
}

const host = new Node('div');

Object.defineProperty(globalThis, 'performance', { value: { now: () => 0 }, configurable: true });
globalThis.document = {
    activeElement: null,
    timeline: { currentTime: 0 },
    getElementById: (id) => (id === 'floor-drawing' ? host : null),
    createElementNS: (ns, name) => new Node(name),
    createElement: (name) => (name === 'canvas' ? { getContext: () => ({ measureText: (t) => ({ width: String(t).length }) }) } : new Element(name)),
};
globalThis.CSS = { escape: (s) => s };
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};

const { paints } = JSON.parse(readFileSync(0, 'utf8'));
const C = await import(pathToFileURL(join(HERE, '..', '..', '..', '..', 'resources', 'characters', 'index.js')).href);
const { createPainter } = await mod('floor/painter.js');
const { floorWorld } = await mod('floor/floor-world.js');
const { floorBodies } = await mod('floor3d/body-paint.js');
const { Group } = await import(THREE);

const classes = (n) => String(n.attrs?.class ?? '').split(' ');
const find = (n, cls) => [...(classes(n).includes(cls) ? [n] : []), ...n.children.flatMap((c) => find(c, cls))];

const out = [];

/** The spans of ms into the effect that `el`'s animations run through, `elapsed` ms in at the paint. */
const spansOf = (el, elapsed) => {
    const list = (name) => (new RegExp(`animation-${name}:([^;]*)`).exec(el.attrs.style ?? '')?.[1] ?? '').split(',').filter((v) => v !== '').map((v) => parseFloat(v) * 1000);
    const lengths = list('duration');

    return list('delay').map((d, i) => [Math.round(d + elapsed), Math.round(d + elapsed + lengths[i])]);
};

for (const { scene, effect, at = [], cut_at = null } of paints) {
    const alone = effect === null ? scene : { ...scene, effects: [effect] };
    const I = effect?.frame_interval_ms ?? 1;
    const elapsed = effect?.elapsed_ms ?? 0;
    const legs = effect?.legs ?? [{ start: 0, frames: 0 }];

    // ---- 2-D: each glide, the frame its walk begins at (its glide's delay, `walk.start × I − elapsed`), and its texts ----
    host.children = [];
    createPainter({ characters: C, themes: {}, failed: () => {}, select: () => {}, clock: { now: () => 0 } }).paint(alone, { bounds: null, view: null });

    const glides = find(host, 'fx-walker').map((g) => {
        const delay = parseFloat(/animation-delay:([^;,]*)/.exec(g.attrs.style ?? '')?.[1] ?? 'NaN');

        return {
            from_frame: Math.round((delay * 1000 + elapsed) / I),
            texts: find(g, 'snack-thought').map((t) => find(t, 'snack-thought-text').map((l) => l.textContent).join(' ')),
        };
    });

    const chat = {
        two_d: {
            mark: find(host, 'snack-chat').flatMap((m) => spansOf(m, elapsed)),
            gazes: find(host, 'snack-gaze').map((g) => ({ href: g.attrs.href, spans: spansOf(g, elapsed) })),
            hidden: find(host, 'fx-walker').flatMap((g) => g.children.filter((c) => c.name === 'image' && !classes(c).includes('snack-gaze')).flatMap((c) => spansOf(c, elapsed))),
        },
        three_d: [],
        first_turn: null,
        cut_turn: null,
    };

    // ---- 3-D: the bodies over the world, placed at the middle frame of each leg the walker has still to walk ----
    const marks = new Group();
    const meshes = [];
    const bodies = floorBodies({
        document: globalThis.document,
        creatures: { add: (m) => meshes.push(m), remove() {} },
        room: new Group(),
        marks,
        wake: () => {},
        art: () => ({ characters: C }),
        failed: () => {},
        now: () => 0,
        seated: () => {},
    });

    bodies.paint(floorWorld(alone), 0);
    await new Promise((resolve) => setImmediate(resolve));

    // The walker's body is the last built: the scene's own characters stand in the order the world lists them, walkers after.
    const turn = () => meshes.at(-1)?.rotation.y ?? null;

    chat.first_turn = turn();

    const placed = [];

    for (const leg of legs) {
        const frame = leg.start + leg.frames / 2;

        if (frame * I < elapsed) {
            continue;
        }

        bodies.place(frame * I - elapsed);

        const labels = marks.children.filter((o) => classes({ attrs: { class: o.element.className } }).includes('floor3d-thought'));

        placed.push({ frame, text: labels.length === 0 ? null : labels.map((o) => o.element.children.map((s) => s.textContent).join(' ')).join(' | ') });
    }

    for (const ms of at) {
        bodies.place(ms - elapsed);
        chat.three_d.push({
            ms,
            turn: turn(),
            mark: marks.children.some((o) => classes({ attrs: { class: o.element.className } }).includes('floor3d-chat')),
        });
    }

    if (cut_at !== null) {
        bodies.paint(floorWorld({ ...alone, effects: [{ ...effect, elapsed_ms: cut_at, chats: [] }] }), 0);
        bodies.place(0);
        chat.cut_turn = turn();
    }

    out.push({ glides, placed, chat });
}

process.stdout.write(JSON.stringify(out));
