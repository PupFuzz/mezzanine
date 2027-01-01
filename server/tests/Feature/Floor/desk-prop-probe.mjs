/**
 * The probe `Tests\Feature\Floor\ADeskPropIsDrawnTest` reads a desk's props through (`docs/design/FLOOR.md` § 5.1's *the
 * pennant*, *the strap* and *the in-tray*, § 6.2 A7, § 6.9's acts): the shipped desk model, layout, painter and 3-D labels over a stand-in page, with the shipped
 * drawings (`resources/floor/acts.js`) and the shipped character tree.
 *
 * For each case — one seat, waiting, stuck, working or with a context to show, and what the page says of it — it states what the layout answers, and what each
 * floor shows of its first prop over two seconds of a loop:
 * - `props` and `elements`: the layout's elements that name a prop, and all of them;
 * - `two_d`: the frames the 2-D painter's `<image>` showed, one a tick, as indices into the prop's drawing (`null`: no image);
 * - `three_d`: the frames the 3-D label showed at each quarter second, and the wait it asked for each time;
 * - `body`: how many drawings the 2-D painter's image of the character showed over those ticks (0: no character);
 * - `layers` (but for a working desk's act): the class of each `<image>` the 2-D painter drew, bottom first;
 * - `light`: the treatment each floor draws that prop under — `two_d` the painter's own rule for its desk's group, its
 *   opacity times the `g.fold-lag`'s the prop lies in, `three_d` what the
 *   label's element carries, written over a held label whose desk stood in another lighting before;
 * - `swapped` (the acts alone): the frames `two_d` reads, after `swapProps()` put each other prop in turn in the slot the
 *   case was painted with, by that prop's name, and `none` for an act with no prop;
 * - `failed`: every asset each floor reported, by floor.
 *
 * And of a working seat at each act in turn, painted by ONE painter, as a page draws a desk whose agent changes tools:
 * - `faces`: by act, the character tree's expression whose drawing the character's `<image>` shows (`null`: none of them).
 *
 * ⚠ WHAT IT DOES NOT SEE: the pictures themselves, and where the label lands on the screen.
 *
 * argv: `--js <tree>` (default: the shipped tree). stdout: `{ cases: { <case>: … }, faces, types, acts, drawings }`: `types` every published
 * `api_error_type`, each with a case of its own, `acts` every act's prop, and `drawings` each prop's documents by its name.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Element, openLabels } from './fake-label-page.mjs';
import { harnessMeasurer } from '../Support/harness-measurer.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..');
const args = process.argv.slice(2);
const JS = args.includes('--js') ? args[args.indexOf('--js') + 1] : join(REPO, 'server', 'public', 'js');
const mod = (p) => import(pathToFileURL(join(JS, p)).href);
const art = (p) => import(pathToFileURL(join(REPO, 'resources', p)).href);

const { host } = openLabels(JS);
let tick = null;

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
const TICKS = 10;
/** The props an act stands: every drawing but the pennant, the strap, its padlock and the in-tray's levels. */
const ACTS = Object.keys(props.ACT_PROPS).filter((name) => !['pennant', 'strap', 'padlock'].includes(name) && !name.startsWith('tray-'));
const drawings = Object.fromEntries(Object.entries(props.ACT_PROPS).map(([name, drawing]) => [name, drawing.frames.map((_, i) => props.propDocument(drawing, i))]));

/** A desk of `seat` as the scene places it; `away` as the desk whose character is on the floor. */
async function placed(over, facts, options, { away = false, placeholder = false } = {}) {
    const wire = { ...seat, ...over };
    const model = deskModel(wire, deskAgeReadout(wire, Date.parse('2026-08-23T14:23:22.400Z')), facts, options);
    const { awayDesk } = await mod('floor/in-flight.js');
    const ctx = { box: FURNITURE_BOX, measure: harnessMeasurer(measurer), character: { w: 18, h: 32 }, crest: characters.crestTop, headClear: characters.headClear, theme: 'studio', placeholder, failed: new Set() };

    return placeDesk(away ? awayDesk(model) : model, seat.seat_id, seat.install_id, null, { x: 0, y: 0 }, ctx, { overflow: false, slot: null, object_id: null });
}

/** Every image a painted tree holds, bottom first; `cls` for those of one class. */
const images = (node, cls = null) => [...(node.name === 'image' && (cls === null || node.getAttribute('class') === cls) ? [node] : []), ...node.children.flatMap((c) => images(c, cls))];

/**
 * What a desk's prop is drawn under: the painter's style sheet's rule for the class its desk group wears, the opacity times
 * that of the `g.fold-lag` the prop lies in — `{ opacity, filter }`, `''` for one left alone.
 */
function treatment(node) {
    const all = (n) => [n, ...n.children.flatMap(all)];
    const nodes = all(node);
    const group = nodes.find((n) => n.name === 'g' && /(^| )desk( |$)/.test(n.getAttribute('class') ?? ''));
    const css = nodes.filter((n) => n.name === 'style').map((n) => n.textContent).join('');
    const rule = new RegExp(`\\.${/lighting-[a-z]+/.exec(group.getAttribute('class'))[0]}\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    const of = (property) => new RegExp(`(?:^|;)${property}:([^;]+)`).exec(rule)?.[1] ?? '';

    const faded = nodes.find((n) => n.name === 'g' && n.getAttribute('class') === 'fold-lag' && images(n, 'prop').length > 0);
    const opacity = Number(of('opacity') || 1) * Number(faded?.getAttribute('opacity') ?? 1);

    return { opacity: opacity === 1 ? '' : String(opacity), filter: of('filter') };
}

/** The frame of the desk's own prop an image shows, read off the document in its URI. */
const shown = (desk, uri, name = desk.elements.find((e) => e.kind === 'prop' && e.prop !== null).prop) => drawings[name]?.indexOf(decodeURIComponent(String(uri).replace(/^data:image\/svg\+xml[^,]*,/, ''))) ?? 'a picture';

function painted(desk, tree, failed) {
    host.children = [];
    tick = null;

    const scene = { band: null, band_docs: null, slab: null, scenery: [], planes: [], decorative: [], lines: [], desks: [desk], strip: null, effects: [] };

    const painter = createPainter({ ...tree, themes: {}, failed: (ids) => failed.push(...ids), select() {} });

    painter.paint(scene, { bounds: null });

    const light = treatment(host);
    const [body] = images(host, 'character');
    const bodies = new Set();
    const frames = looped(desk, undefined, () => body !== undefined && bodies.add(body.getAttribute('href')));

    if (!desk.elements.some((e) => e.member === 'act')) {
        return { frames, light, body: bodies.size, layers: images(host).map((image) => image.getAttribute('class')) };
    }

    const slot = desk.elements.find((e) => e.member === 'act');
    const drawn = host.children[0];
    const swapped = Object.fromEntries([...ACTS, null].map((prop) => {
        painter.swapProps([{ key: desk.key, element: { ...slot, prop, asset: `prop:${prop}` } }]);

        return [prop ?? 'none', looped(desk, prop)];
    }));

    // a second paint would have built another drawing
    return { frames, light, swapped, repainted: host.children[0] !== drawn };
}

/** The frames the painted desk's prop shows over the ticks of its loop; `each` is called at every one. */
function looped(desk, name = undefined, each = () => {}) {
    const [image, ...others] = images(host, 'prop');

    if (others.length > 0) {
        return ['two props at once'];
    }

    return Array.from({ length: TICKS }, (_, i) => {
        if (i > 0) {
            tick?.();
        }

        each();

        return image === undefined ? null : shown(desk, image.getAttribute('href'), name ?? undefined);
    });
}

/** The one picture of a label's prop that is not hidden, which is the one its frame names. */
function pictureShown(element) {
    const seen = element.children.filter((img) => !img.hidden);

    if (seen.length !== 1 || seen[0] !== element.children[Number(element.dataset.frame)]) {
        throw new Error(`a label shows ${seen.length} pictures on frame ${element.dataset.frame}`);
    }

    return seen[0];
}

function labelled(desk, tree, failed) {
    const container = new Element('div');
    const labels = floorLabels(container, new Group(), { select() {}, link: () => '', focused() {}, ride() {}, failed: (ids) => failed.push(...ids) }, tree);
    const artFade = desk.elements.find((e) => e.opacity !== undefined)?.opacity ?? 1;
    const sync = (lighting, art_fade) => labels.sync({
        slab: floorSlab({ x: 0, y: 160, w: 1200, h: 900 }),
        band: null,
        desks: [{ key: desk.key, seat_id: desk.seat_id, lighting, art_fade, slab: { left: -1, right: 1, back: 0, front: 1, top: 0.75 } }],
        effects: [],
        labels: desk.elements.filter((e) => e.kind === 'prop').map(({ member, prop, asset, animation }) => ({
            // the 3-D floor's label of a strap is its padlock (`floor/floor-world.js`)
            key: desk.key, kind: 'prop', member, prop: prop === 'strap' ? 'padlock' : prop, asset, animation, anchor: { x: 0, depth: 0, height: 0, beside: null, pin: PIN.centre },
        })),
    });

    sync(desk.lighting === 'dark' ? 'desaturated' : 'dark', artFade === 1 ? 0.5 : 1);
    sync(desk.lighting, artFade);

    // the first prop with a picture, an act's slot standing empty for one with none
    const stood = container.children.filter((e) => e.dataset.kind === 'prop');
    const element = stood.find((e) => e.childElementCount > 0) ?? stood[0];
    const stepped = (drawn, name = undefined) => Array.from({ length: TICKS }, (_, i) => {
        const wait = labels.step(i * 250 + 10);

        return { frame: drawn === undefined || drawn.childElementCount === 0 ? null : shown(desk, pictureShown(drawn).src, name ?? drawn.dataset.prop), wait, hidden: drawn?.getAttribute('aria-hidden') ?? null };
    });
    const frames = stepped(element);
    const slot = desk.elements.find((e) => e.member === 'act');
    const layer = [...container.children];
    // each act's prop put in at a dwell's end, in the one element the act has
    const swapped = slot === undefined || tree.props === null ? undefined : Object.fromEntries([...ACTS, null].map((prop) => {
        labels.swap([{ key: desk.key, element: { ...slot, prop, asset: `prop:${prop}` } }]);

        return [prop ?? 'none', stepped(container.children.find((e) => e.dataset.member === 'act'), prop ?? 'none').map((s) => s.frame)];
    }));

    return { frames, swapped, relaid: layer.length !== container.children.length || layer.some((e, i) => container.children[i] !== e), light: element === undefined ? null : { opacity: element.style.opacity, filter: element.style.filter } };
}

const loaded = { characters, props };
const stuck = (type) => ({ render_state: 'stalled', activity_state: 'stalled', blocked_since: null, api_error_type: type });
const types = Object.keys(API_ERROR_PHRASE);
/** A working seat whose own newest command, still running, is `tool`; with none, one call is open that the seat does not name. */
const working = (tool) => ({
    render_state: 'working', activity_state: 'working', blocked_since: null, open_calls: 1, open_turn: true, action: null, subagents: [], subagents_open: 0,
    step: tool === null ? null : { tool_name: tool, purpose: null, file: null, open: true, turn_open: true, asked: false },
});
const waiting = { ...working(null), subagents_open: 1 };
/** A tool of each act that has one. */
const TOOLS = { write: 'Edit', read: 'Read', search: 'Grep', browse: 'WebFetch', run: 'Bash', plan: 'TodoWrite', question: 'AskUserQuestion', tool: 'mcp__board__move' };
/** At work with nothing on the desk for it (§ 6.9), so a tray is the first prop there. */
const work = { ...working(null), open_calls: 0 };
const at = (pct) => ({ context: { ...seats[0].seat.context, used_pct: pct } });
/** Each side of every step of § 12's *In-tray steps*, and the gauge's two ends. */
const FILLS = [0, 49.9, 50, 79.9, 80, 94.9, 95, 100];
const CASES = {
    seated: [{}, {}, {}, {}, loaded],
    away: [{}, {}, {}, { away: true }, loaded],
    reduced: [{}, {}, { reduce: true }, {}, loaded],
    lagged: [{ badges: ['fold_lag'] }, {}, {}, {}, loaded],
    unconfirmed: [{}, { missing: true }, {}, {}, loaded],
    working: [{ ...working(null), open_calls: 0, open_turn: true }, {}, {}, {}, loaded],
    'working at nothing named': [working(null), {}, {}, {}, loaded],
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
    ...Object.fromEntries(Object.entries(TOOLS)
        .map(([act, tool]) => [`act: ${act}`, [working(tool), {}, {}, {}, loaded]])),
    'act: delegate': [waiting, {}, {}, {}, loaded],
    'act, away': [working('Bash'), {}, {}, { away: true }, loaded],
    'act, reduced': [working('Bash'), {}, { reduce: true }, {}, loaded],
    'act, lagged': [{ ...working('Bash'), badges: ['fold_lag'] }, {}, {}, {}, loaded],
    'act, no furniture': [working('Bash'), {}, {}, { placeholder: true }, loaded],
    'act, no such body': [{ ...working('Bash'), character: { species: 'nobody-draws-this' } }, {}, {}, {}, loaded],
    'act, no drawings': [working('Bash'), {}, {}, {}, { characters, props: null }],
    'act, unconfirmed': [working('Bash'), { missing: true }, {}, {}, loaded],
    // gone quiet over a stall: the wire keeps the activity and its error under the state that hides them
    'locked, stale': [{ ...stuck('billing_error'), render_state: 'stale', link_state: 'stale' }, {}, {}, {}, loaded],
    ...Object.fromEntries(FILLS.map((pct) => [`context at ${pct}`, [{ ...work, ...at(pct) }, {}, {}, {}, loaded]])),
    // a wire object with no readable percentage: the gauge reports nothing, and no tray stands for a 0 %
    'context with no percentage': [{ ...work, ...at(null) }, {}, {}, {}, loaded],
    'tray, away': [{ ...work, ...at(97) }, {}, {}, { away: true }, loaded],
    'tray, reduced': [{ ...work, ...at(97) }, {}, { reduce: true }, {}, loaded],
    'tray, lagged': [{ ...work, ...at(97), badges: ['fold_lag'] }, {}, {}, {}, loaded],
    'tray, catching up': [{ ...work, ...at(97), render_state: 'catching_up', link_state: 'catching_up' }, {}, {}, {}, loaded],
    'tray, stale': [{ ...work, ...at(97), render_state: 'stale', link_state: 'stale' }, {}, {}, {}, loaded],
    'tray, offline': [{ ...work, ...at(97), render_state: 'offline', link_state: 'offline' }, {}, {}, {}, loaded],
    'tray, stale, lagged': [{ ...work, ...at(97), render_state: 'stale', link_state: 'stale', badges: ['fold_lag'] }, {}, {}, {}, loaded],
    'tray, no furniture': [{ ...work, ...at(97) }, {}, {}, { placeholder: true }, loaded],
    'tray, no characters': [{ ...work, ...at(97) }, {}, {}, {}, { characters: null, props }],
    'tray, no drawings': [{ ...work, ...at(97) }, {}, {}, {}, { characters, props: null }],
    'tray beside a pennant': [at(97), {}, {}, {}, loaded],
    'tray beside a strap': [{ ...stuck('billing_error'), ...at(97) }, {}, {}, {}, loaded],
    'tray beside an act': [{ ...working('Bash'), ...at(97) }, {}, {}, {}, loaded],
};
const cases = {};

for (const [name, [over, facts, options, place, tree]] of Object.entries(CASES)) {
    const desk = await placed(over, facts, options, place);
    const failed = { two_d: [], three_d: [] };
    const { frames: two_d, light, ...swap } = painted(desk, tree, failed.two_d);
    const threeD = labelled(desk, tree, failed.three_d);

    cases[name] = {
        props: desk.elements.filter((e) => e.kind === 'prop' && e.prop !== null),
        elements: desk.elements,
        two_d,
        three_d: threeD.frames,
        swapped_3d: threeD.swapped,
        relaid_3d: threeD.relaid,
        light: { two_d: light, three_d: threeD.light },
        ...swap,
        failed,
    };
}

/** The expression whose walk frames, for this seat's body, hold the document an image shows. */
const expressionShown = (uri) => Object.keys(characters.EXPRESSIONS).filter((x) => !characters.EXPRESSIONS[x].marker)
    .find((expression) => [0, 1, 2].some((phase) => decodeURIComponent(String(uri)).endsWith(characters.frameDocument(characters.seatKey(seat.seat_id), { species: seat.character.species, phase, expression })))) ?? null;
const onePainter = createPainter({ ...loaded, themes: {}, failed() {}, select() {} });
const faces = {};

for (const [act, over] of Object.entries({ ...Object.fromEntries(Object.entries(TOOLS).map(([name, tool]) => [name, working(tool)])), delegate: waiting, work: working(null), think: CASES.working[0] })) {
    host.children = [];
    onePainter.paint({ band: null, band_docs: null, slab: null, scenery: [], planes: [], decorative: [], lines: [], desks: [await placed(over, {}, {})], strip: null, effects: [] }, { bounds: null });
    faces[act] = expressionShown(images(host, 'character')[0]?.getAttribute('href'));
}

process.stdout.write(JSON.stringify({ cases, faces, types, acts: ACTS, drawings }));
