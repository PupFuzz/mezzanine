/**
 * The probe `Tests\Feature\Floor\ADeskPropIsDrawnTest` reads a desk's props through (`docs/design/FLOOR.md` § 5.1's *the
 * pennant*, *the padlock* and *the in-tray*, § 6.2 A7): the shipped desk model, layout, painter and 3-D labels over a stand-in page, with the shipped
 * drawings (`resources/floor/acts.js`) and the shipped character tree.
 *
 * For each case — one seat, waiting, stuck or with a context to show, and what the page says of it — it states what the layout answers, and what each
 * floor shows of its first prop over two seconds of a loop:
 * - `props` and `elements`: the layout's prop elements, and all of them;
 * - `two_d`: the frames the 2-D painter's `<image>` showed, one a tick, as indices into the prop's drawing (`null`: no image);
 * - `three_d`: the frames the 3-D label showed at each quarter second, and the wait it asked for each time;
 * - `failed`: every asset each floor reported, by floor.
 *
 * ⚠ WHAT IT DOES NOT SEE: the pictures themselves, and where the label lands on the screen.
 *
 * argv: `--js <tree>` (default: the shipped tree). stdout: `{ cases: { <case>: … }, types, drawings }`: `types` every published
 * `api_error_type`, each with a case of its own, and `drawings` each prop's documents by its name.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from './fake-svg-node.mjs';
import { harnessMeasurer } from '../Support/harness-measurer.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..');
const args = process.argv.slice(2);
const JS = args.includes('--js') ? args[args.indexOf('--js') + 1] : join(REPO, 'server', 'public', 'js');
const mod = (p) => import(pathToFileURL(join(JS, p)).href);
const art = (p) => import(pathToFileURL(join(REPO, 'resources', p)).href);

registerHooks({
    resolve: (specifier, context, next) => (specifier === 'three'
        ? { url: pathToFileURL(join(JS, 'vendor', 'three', 'three.module.js')).href, shortCircuit: true }
        : next(specifier, context)),
});

/** The label layer's element: `Node`, and what `floor3d/floor-labels.js` and `CSS2DObject` touch beside it. */
class Element extends Node {
    get ownerDocument() { return page; }

    get childElementCount() { return this.children.length; }

    get firstElementChild() { return this.children[0] ?? null; }

    toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else delete this.attrs[name]; }

    addEventListener() {}

    remove() { if (this.parentNode !== null) { this.parentNode.children = this.parentNode.children.filter((c) => c !== this); } }
}

const host = new Node('div');
const page = {
    activeElement: null,
    defaultView: { Element },
    getElementById: (id) => (id === 'floor-drawing' ? host : null),
    createElementNS: (ns, name) => new Node(name),
    createElement: (name) => new Element(name),
};
let tick = null;

globalThis.document = page;
globalThis.CSS = { escape: (s) => s };
globalThis.setInterval = (fn) => { tick = fn; return 1; };
globalThis.clearInterval = () => { tick = null; };

const { deskModel } = await mod('desk/desk-render.js');
const { API_ERROR_PHRASE } = await mod('desk/state-words.js');
const { deskAgeReadout } = await mod('wire/age-readout.js');
const { placeDesk } = await mod('floor/scene.js');
const { createPainter } = await mod('floor/painter.js');
const { PIN, floorSlab } = await mod('floor/floor-world.js');
const { floorLabels } = await mod('floor3d/floor-labels.js');
const { Group } = await mod('vendor/three/three.module.js');
const { FURNITURE_BOX } = await art('floor/furniture-box.js');
const characters = await art('characters/index.js');
const props = await art('floor/acts.js');

const { measurer, seats } = JSON.parse(readFileSync(join(HERE, 'desk-leaves', 'fx-desk-leaves-planted.json'), 'utf8'));
const seat = { ...seats[0].seat, render_state: 'blocked', activity_state: 'blocked', link_state: 'live', unknown_reason: null, api_error_type: null, badges: [], blocked_since: '2026-08-23T14:23:00.000Z', context: null };
const TICKS = 8;
const drawings = Object.fromEntries(Object.entries(props.ACT_PROPS).map(([name, drawing]) => [name, drawing.frames.map((_, i) => props.propDocument(drawing, i))]));

/** A desk of `seat` as the scene places it; `away` as the desk whose character is on the floor. */
async function placed(over, facts, options, { away = false, placeholder = false } = {}) {
    const wire = { ...seat, ...over };
    const model = deskModel(wire, deskAgeReadout(wire, Date.parse('2026-08-23T14:23:22.400Z')), facts, options);
    const { awayDesk } = await mod('floor/in-flight.js');
    const ctx = { box: FURNITURE_BOX, measure: harnessMeasurer(measurer), character: { w: 18, h: 32 }, crest: characters.crestTop, headClear: characters.headClear, theme: 'studio', placeholder, failed: new Set() };

    return placeDesk(away ? awayDesk(model) : model, seat.seat_id, seat.install_id, null, { x: 0, y: 0 }, ctx, { overflow: false, slot: null, object_id: null });
}

/** Every image a painted tree holds, by its class. */
const images = (node, cls) => [...(node.name === 'image' && node.getAttribute('class') === cls ? [node] : []), ...node.children.flatMap((c) => images(c, cls))];

/** The frame of the desk's own prop an image shows, read off the document in its URI. */
const shown = (desk, uri) => drawings[desk.elements.find((e) => e.kind === 'prop').prop].indexOf(decodeURIComponent(String(uri).replace(/^data:image\/svg\+xml[^,]*,/, '')));

function painted(desk, tree, failed) {
    host.children = [];
    tick = null;

    const scene = { band: null, band_docs: null, slab: null, scenery: [], planes: [], decorative: [], lines: [], desks: [desk], strip: null, effects: [] };

    createPainter({ ...tree, themes: {}, failed: (ids) => failed.push(...ids), select() {} }).paint(scene, { bounds: null });

    const [image] = images(host, 'prop');

    return Array.from({ length: TICKS }, (_, i) => {
        if (i > 0) {
            tick?.();
        }

        return image === undefined ? null : shown(desk, image.getAttribute('href'));
    });
}

function labelled(desk, tree, failed) {
    const container = new Element('div');
    const labels = floorLabels(container, new Group(), { select() {}, link: () => '', focused() {}, ride() {}, failed: (ids) => failed.push(...ids) }, tree);

    labels.sync({
        slab: floorSlab({ x: 0, y: 160, w: 1200, h: 900 }),
        band: null,
        desks: [{ key: desk.key, seat_id: desk.seat_id, slab: { left: -1, right: 1, back: 0, front: 1, top: 0.75 } }],
        effects: [],
        labels: desk.elements.filter((e) => e.kind === 'prop').map(({ prop, asset, animation }) => ({
            key: desk.key, kind: 'prop', prop, asset, animation, anchor: { x: 0, depth: 0, height: 0, beside: null, pin: PIN.centre },
        })),
    });

    return Array.from({ length: TICKS }, (_, i) => {
        const wait = labels.step(i * 250 + 10);
        const element = container.children.find((e) => e.dataset.kind === 'prop');

        return { frame: element === undefined || element.childElementCount === 0 ? null : shown(desk, element.children[Number(element.dataset.frame)].src), wait, hidden: element?.getAttribute('aria-hidden') ?? null };
    });
}

const loaded = { characters, props };
const stuck = (type) => ({ render_state: 'stalled', activity_state: 'stalled', blocked_since: null, api_error_type: type });
const types = Object.keys(API_ERROR_PHRASE);
const work = { render_state: 'working', activity_state: 'working', blocked_since: null };
const at = (pct) => ({ context: { ...seats[0].seat.context, used_pct: pct } });
/** Each side of every step of § 12's *In-tray steps*, and the gauge's two ends. */
const FILLS = [0, 49.9, 50, 79.9, 80, 94.9, 95, 100];
const CASES = {
    seated: [{}, {}, {}, {}, loaded],
    away: [{}, {}, {}, { away: true }, loaded],
    reduced: [{}, {}, { reduce: true }, {}, loaded],
    lagged: [{ badges: ['fold_lag'] }, {}, {}, {}, loaded],
    unconfirmed: [{}, { missing: true }, {}, {}, loaded],
    working: [{ render_state: 'working', activity_state: 'working', blocked_since: null }, {}, {}, {}, loaded],
    stale: [{ render_state: 'stale', link_state: 'stale' }, {}, {}, {}, loaded],
    'no furniture': [{}, {}, {}, { placeholder: true }, loaded],
    // the character tree is loaded and draws no such body: the paint that finds out draws the desk without its character
    'no such body': [{ character: { species: 'nobody-draws-this' } }, {}, {}, {}, loaded],
    'no characters': [{}, {}, {}, {}, { characters: null, props }],
    'no drawings': [{}, {}, {}, {}, { characters, props: null }],
    ...Object.fromEntries(types.map((type) => [`stuck: ${type}`, [stuck(type), {}, {}, {}, loaded]])),
    'stuck: no type': [stuck(null), {}, {}, {}, loaded],
    'stuck: a type unknown here': [stuck('teapot'), {}, {}, {}, loaded],
    'locked, away': [stuck('billing_error'), {}, {}, { away: true }, loaded],
    'locked, reduced': [stuck('billing_error'), {}, { reduce: true }, {}, loaded],
    'locked, lagged': [{ ...stuck('billing_error'), badges: ['fold_lag'] }, {}, {}, {}, loaded],
    'locked, no furniture': [stuck('billing_error'), {}, {}, { placeholder: true }, loaded],
    'locked, no characters': [stuck('billing_error'), {}, {}, {}, { characters: null, props }],
    'locked, no drawings': [stuck('billing_error'), {}, {}, {}, { characters, props: null }],
    'locked, unconfirmed': [stuck('billing_error'), { missing: true }, {}, {}, loaded],
    // gone quiet over a stall: the wire keeps the activity and its error under the state that hides them
    'locked, stale': [{ ...stuck('billing_error'), render_state: 'stale', link_state: 'stale' }, {}, {}, {}, loaded],
    ...Object.fromEntries(FILLS.map((pct) => [`context at ${pct}`, [{ ...work, ...at(pct) }, {}, {}, {}, loaded]])),
    // a wire object with no readable percentage: the gauge reports nothing, and no tray stands for a 0 %
    'context with no percentage': [{ ...work, ...at(null) }, {}, {}, {}, loaded],
    'tray, away': [{ ...work, ...at(97) }, {}, {}, { away: true }, loaded],
    'tray, reduced': [{ ...work, ...at(97) }, {}, { reduce: true }, {}, loaded],
    'tray, lagged': [{ ...work, ...at(97), badges: ['fold_lag'] }, {}, {}, {}, loaded],
    'tray, no furniture': [{ ...work, ...at(97) }, {}, {}, { placeholder: true }, loaded],
    'tray, no characters': [{ ...work, ...at(97) }, {}, {}, {}, { characters: null, props }],
    'tray, no drawings': [{ ...work, ...at(97) }, {}, {}, {}, { characters, props: null }],
    'tray beside a pennant': [at(97), {}, {}, {}, loaded],
    'tray beside a padlock': [{ ...stuck('billing_error'), ...at(97) }, {}, {}, {}, loaded],
};
const cases = {};

for (const [name, [over, facts, options, place, tree]] of Object.entries(CASES)) {
    const desk = await placed(over, facts, options, place);
    const failed = { two_d: [], three_d: [] };

    cases[name] = {
        props: desk.elements.filter((e) => e.kind === 'prop'),
        elements: desk.elements,
        two_d: painted(desk, tree, failed.two_d),
        three_d: labelled(desk, tree, failed.three_d),
        failed,
    };
}

process.stdout.write(JSON.stringify({ cases, types, drawings }));
