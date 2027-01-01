/**
 * The lobby room's and the directory's PAINT, over a fake DOM — `lobby/building-paint.js` (the room, its elevator
 * control and the cab behind its leaves), `lobby/building-scene.js` (the room's shapes and its window) and
 * `lobby/directory.js` (the plaques, their counter-scale and their boxes). `node`, no dependencies. Driven by
 * `Tests\Feature\Lobby\TheLobbyIsADrawnRoomTest`, `Tests\Feature\Lobby\TheLobbysElevatorIsTheFloorsRideTest` and
 * `Tests\Feature\Floor\AnAgentCrossesTheLobbyTest`.
 *
 * argv: `--js <tree>` (default: the shipped tree). stdin: JSON `{ "plaques": [<lobby-model.js plaque>, …], "unclaimed":
 * [<room>, …], "rides": [<scene.ride>|null, …] }` — the plaques painted, the F17 rows painted, and each ride the room's
 * leaves are painted under. stdout: JSON, one member per leg (see the bottom).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Node } from '../Floor/fake-svg-node.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
// A rig that hands a probe its module directory (`DrivesAShippedClientModule::probe()`) names one folder of the tree.
const named = args.includes('--js') ? args[args.indexOf('--js') + 1] : args.length > 0 ? join(args[0], '..') : null;
const JS = named ?? join(HERE, '..', '..', '..', 'public', 'js');
const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');

/** The fake node, with what the lobby's modules touch beside what the painter's do. */
class LobbyNode extends Node {
    constructor(name) {
        super(name);
        this.style = new Proxy({ props: {} }, {
            get: (target, key) => (key === 'props' ? target.props : key === 'setProperty' ? (k, v) => { target.props[k] = v; } : key === 'removeProperty' ? (k) => { delete target.props[k]; } : target.props[key] ?? ''),
            set: (target, key, value) => { target.props[key] = value; return true; },
        });
    }

    removeAttribute(k) { delete this.attrs[k]; }

    // As the DOM's: the element and its attributes, with no parent, no children and none of the animations it was running.
    cloneNode() { return Object.assign(new LobbyNode(this.name), { attrs: { ...this.attrs } }); }

    replaceWith(n) { const p = this.parentNode; p.children.splice(p.children.indexOf(this), 1, n); n.parentNode = p; this.parentNode = null; }

    toggleAttribute(k, on) { if (on) { this.attrs[k] = ''; } else { delete this.attrs[k]; } }

    set className(v) { this.attrs.class = v; }

    get className() { return this.attrs.class ?? ''; }

    set href(v) { this.attrs.href = v; }

    get href() { return this.attrs.href ?? null; }

    prepend(...nodes) { for (const n of nodes.reverse()) { n.parentNode = this; this.children.unshift(n); } }

    // An append moves a node: it leaves the parent it had, this one included.
    append(...nodes) { for (const n of nodes) { n.parentNode?.children && n.parentNode.children.includes(n) && n.parentNode.children.splice(n.parentNode.children.indexOf(n), 1); n.parentNode = this; this.children.push(n); } }

    remove() { const p = this.parentNode; if (p !== null) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }

    get firstElementChild() { return this.children[0] ?? null; }

    get lastChild() { return this.children.at(-1) ?? null; }

    get childNodes() { return [...this.children]; }
}

globalThis.document = {
    createElementNS: (ns, name) => new LobbyNode(name),
    createElement: (name) => new LobbyNode(name),
    createTextNode: (text) => Object.assign(new LobbyNode('#text'), { textContent: text }),
};

const url = (file) => pathToFileURL(join(JS, file)).href;
const { ELEVATOR_NAME } = await import(url('floor/cab-paint.js'));
const { paintRoom, roomDrawing, themeRoomCab } = await import(url('lobby/building-paint.js'));
const { CEILING_GRID, INK, ROOM, lobbyScene, roomArt, surfaceStyle, windowArt } = await import(url('lobby/building-scene.js'));
const { BOARD_FACE, LINE_BOARD, NOTICE_BOARD, NOTICE_FACE, TEXT_FLOOR, boardText, boxStyles, dockingEntry, homeFor, plaqueRow, renderDirectory, showDirectory, unclaimedRow } = await import(url('lobby/directory.js'));
const { createCamera, frameOn, unframe } = await import(url('wire/camera.js'));
const { Ride } = await import(url('wire/ride.js'));

/** Every node under `n`, depth first. */
const nodes = (n, out = []) => { out.push(n); n.children.forEach((c) => nodes(c, out)); return out; };
const classOf = (n) => (n.attrs?.class ?? '').split(' ').filter(Boolean);
const withClass = (root, cls) => nodes(root).filter((n) => classOf(n).includes(cls));

/** A node as data: its name, attributes, style properties, text and children. */
const tree = (n) => ({
    name: n.name,
    attrs: { ...n.attrs },
    style: { ...n.style.props },
    dataset: { ...n.dataset },
    text: n.children.length === 0 ? n.textContent : null,
    children: n.children.map(tree),
});

// ── The room ────────────────────────────────────────────────────────────────────────────────

let presses = 0;
const room = roomDrawing(document, () => { presses += 1; });
const all = nodes(room.art);
const control = room.control;
const key = (k) => ({ key: k, preventDefault() { this.prevented = true; } });

// A click, Enter and Space each press once; another key presses nothing.
for (const type of ['click']) (control.listeners?.[type] ?? []).forEach((fn) => fn({ type }));
const enter = key('Enter');
const space = key(' ');
const other = key('a');
for (const e of [enter, space, other]) (control.listeners?.keydown ?? []).forEach((fn) => fn(e));

const painted = (payload.rides ?? [null]).map((ride) => {
    paintRoom(document, room, ride, 'day', null);

    return {
        ride,
        leaves: room.leaves.map((leaf) => leaf.attrs.style ?? null),
        disabled: control.attrs['aria-disabled'] ?? null,
    };
});

/**
 * An arrival's doors, by the page's order: the first room painted (`PAINT` ms of work), revealed (`shown()`), then the
 * same room painted again `REPAINT` ms later. Each reading is when each leaf in the drawing starts to move, in ms after
 * the reveal, by CSS's rule: an animation runs from the first frame that styled its element with it, and a new delay on
 * that element keeps the start. The fade is the ride's own door delay.
 */
function arrivalDoors() {
    const PAINT = 180;
    const REPAINT = 100;
    let now = 1000;
    const ride = new Ride({
        clock: { now: () => now },
        reduce: false,
        lobby_href: '/dashboard',
        endsRide: () => false,
        currentStop: () => ({ current: null, current_name: 'Lobby' }),
        stops: () => [],
    });
    const drawing = roomDrawing(document, () => {});
    const began = new Map();
    const read = () => withClass(drawing.control, 'elevator-leaf').map((leaf) => {
        const [, name, delay] = /^animation:(\S+) \S+ \S+ (-?[\d.]+)ms/.exec(leaf.attrs.style) ?? [null, null, NaN];

        if (began.get(leaf)?.name !== name) {
            began.set(leaf, { name, at: now });
        }

        return { name, starts: began.get(leaf).at + Number(delay) - revealed };
    });

    ride.arriveByRide({ expires_in_ms: 2000 });
    ride.arrive({}, now);
    paintRoom(document, drawing, ride.sceneRide(now), 'day', null);
    now += PAINT;
    ride.shown();

    const revealed = now;
    const first = read();

    now += REPAINT;

    const { door_delay_ms: fade } = ride.sceneRide(now);

    paintRoom(document, drawing, ride.sceneRide(now), 'day', 'day');

    return { fade, first, again: read() };
}

// The window painted at each phase, then the same phase again (nothing repainted).
const windowPaints = [];
let last = null;
for (const phase of ['night', 'night', 'day', null]) {
    const before = room.windows.children;
    last = paintRoom(document, room, null, phase, last);
    windowPaints.push({ phase, painted: last, repainted: room.windows.children !== before, shapes: room.windows.children.length });
}

themeRoomCab(room.cab, { frame: '#c9a873', lamp: '#f2b84b' });
const themed = room.cab.attrs.style ?? null;
themeRoomCab(room.cab, null);
const unthemed = room.cab.attrs.style ?? null;

const clip = nodes(room.cab).find((n) => n.name === 'clipPath');
const clipped = nodes(room.cab).find((n) => n.attrs['clip-path'] !== undefined);

const roomOut = {
    scene: lobbyScene(),
    room: ROOM,
    ceiling_grid: CEILING_GRID,
    ink: INK,
    art: { name: room.art.name, attrs: { ...room.art.attrs } },
    // Every text node the room's drawing carries, and every attribute name any of its nodes carries.
    texts: all.filter((n) => n.name === 'text').map((n) => n.textContent),
    attribute_names: [...new Set(all.flatMap((n) => Object.keys(n.attrs)))].sort(),
    data_attributes: all.flatMap((n) => Object.keys(n.attrs).filter((k) => k.startsWith('data-')).map((k) => `${n.name}[${k}=${n.attrs[k]}]`)),
    panels: withClass(room.art, 'lobby-ceiling-panel').map((n) => n.attrs.points.split(' ').map((p) => p.split(',').map(Number))),
    cork: withClass(room.art, 'lobby-cork')[0].attrs.points.split(' ').map((p) => p.split(',').map(Number)),
    window_glass: windowArt('day').shapes.filter((s) => String(s.attrs.fill ?? '').startsWith('url(#')).length,
    control: { name: control.name, attrs: { ...control.attrs }, children: control.children.map((c) => ({ name: c.name, attrs: { ...c.attrs } })) },
    control_index: room.art.children.indexOf(control),
    children: room.art.children.map((c) => ({ name: c.name, attrs: { ...c.attrs } })),
    presses,
    keys: { enter: enter.prevented === true, space: space.prevented === true, other: other.prevented === true },
    elevator_name: ELEVATOR_NAME,
    cab: {
        attrs: { ...room.cab.attrs },
        rooms: withClass(room.cab, 'cab-room').length,
        backs: withClass(room.cab, 'cab-back').length,
        clip: clip === undefined ? null : clip.children.map((c) => ({ ...c.attrs })),
        clipped: clipped === undefined ? null : clipped.attrs['clip-path'],
        themed,
        unthemed,
    },
    painted,
    arrival_doors: arrivalDoors(),
    window_paints: windowPaints,
    // `roomArt()` read twice: the same shapes — it takes nothing, so nothing can move it.
    art_stable: JSON.stringify(roomArt()) === JSON.stringify(roomArt()),
    art_shape_count: roomArt().shapes.length,
};

// ── The walkers ─────────────────────────────────────────────────────────────────────────────
//
// `payload.walks` — a list of paints `{ walks, ride, characters }` over one room and one layer: `LobbyWalks#at()`'s
// answer, the frame's ride, and whether the character tree has loaded. After each: every figure, by the group it stands
// in, with the frame it shows as the index of its own seat's `walkFrames()` in its own species; the tags; the leaves.
let walkOut = null;

if (payload.walks !== undefined) {
    const { walkerPainter } = await import(url('lobby/walker-paint.js'));
    const { svgUri } = await import(url('floor/cab-paint.js'));
    const tree = await import(pathToFileURL(join(HERE, '..', '..', '..', '..', 'resources', 'characters', 'index.js')).href);
    const drawing = roomDrawing(document, () => {});
    const layer = new LobbyNode('div');
    const paint = walkerPainter(document, layer, drawing);

    walkOut = payload.walks.map(({ walks, ride, characters }) => {
        paintRoom(document, drawing, ride, 'day', null);
        paint(walks, ride, characters ? tree : null);

        const figures = (group) => group.children.filter((n) => classOf(n).includes('lobby-walker')).map((figure) => {
            const [, x, y, scale] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(figure.attrs.transform).map(Number);
            const shown = figure.children.filter((n) => n.attrs.visibility === 'visible');
            const walker = walks.walkers.find((w) => w.x === x && w.y === y);

            return { seat_id: walker?.seat_id ?? null, scale, images: figure.children.length, shown: shown.map((n) => (walker === undefined ? null : tree.walkFrames(walker.seat_id, walker.species).map(svgUri).indexOf(n.attrs.href))) };
        });

        return {
            front: figures(drawing.walkers),
            cab: figures(drawing.cab_walkers),
            tags: layer.children.map((n) => ({ lines: n.children.map((c) => c.textContent), up: n.style.props.display !== 'none' })),
            leaves: drawing.leaves.map((leaf) => leaf.attrs.style ?? null),
        };
    });
}

// ── The directory ───────────────────────────────────────────────────────────────────────────

const plaques = (payload.plaques ?? []).map((plaque, i) => tree(plaqueRow(document, plaque, i)));
const unclaimed = (payload.unclaimed ?? []).map((r) => tree(unclaimedRow(document, r)));
const emptyList = new LobbyNode('ol');
renderDirectory(document, emptyList, { floors: [], unclaimed: [] });

const framed = frameOn(createCamera({ width: 1280, height: 800 }), lobbyScene().extent);
const scaled = (camera) => {
    const layer = new LobbyNode('div');

    showDirectory(layer, camera);

    return { ...layer.style.props };
};

// A re-render over the same rows (the 1 s tick's, or a render's): the list rendered from the summary `rerender[0]`, its
// first row's link marked, then rendered from `rerender[1]` — whether that link is the same element, and the list as it
// then stands.
let rerendered = null;

if (payload.rerender !== undefined) {
    const list = new LobbyNode('ol');
    const linkOf = (li) => (li?.children[0]?.name === 'a' ? li.children[0] : li?.children[0]?.children[0]) ?? null;

    renderDirectory(document, list, payload.rerender[0]);
    const first = linkOf(list.children[0]);

    if (first !== null) first.marked = true;
    renderDirectory(document, list, payload.rerender[1]);
    rerendered = { kept: linkOf(list.children[0])?.marked === true, list: tree(list) };
}

const directoryOut = {
    rerendered,
    plaques,
    unclaimed,
    empty: tree(emptyList),
    shown: { framed: scaled(framed), zoomed: scaled({ ...framed, zoom: framed.zoom * 2 }), unframed: scaled(unframe(framed)), zoom: framed.zoom },
    boxes: { drawn: boxStyles(lobbyScene().board_face, 1), undrawn: boxStyles(lobbyScene().board_face, null) },
};

// ── The docking entry (§ 4.1, decision 72; card#12187) ───────────────────────────────────────
//
// `payload.dock` — a list of steps, each `{ drawn, beside, surface: {width, height}, rem, via }`: whether the window is
// wide enough for two columns, the surface measured and the page's `1rem` the probe reads at that step, and how the entry is asked — `place` (a paint), `resize` (the window's
// event) or `text` (the `1rem` probe's ResizeObserver, a change of the text size the browser fires no resize for). After
// each step, for the building line and for the notices (`notices`): the box's home as its parent says it (`layer`, `page` —
// the room's column — or elsewhere), whether it stands at its own place in the markup, its `data-home`, its face's
// counter-scale and size; the surface's `touch-action`; and how many moves the entry made.

/** A stand-in element: a parent, ordered children, attributes, a style object, a measured size. */
class Box {
    constructor(name) { this.name = name; this.parentElement = null; this.children = []; this.attrs = {}; this.style = {}; this.listeners = {}; this.size = { width: 0, height: 0 }; }

    get firstElementChild() { return this.children[0] ?? null; }

    get clientWidth() { return this.size.width; }

    get clientHeight() { return this.size.height; }

    getBoundingClientRect() { return { width: this.size.width, height: this.size.height }; }

    setAttribute(k, v) { this.attrs[k] = String(v); }

    getAttribute(k) { return this.attrs[k] ?? null; }

    detach() { if (this.parentElement !== null) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); } }

    append(...nodes) { for (const n of nodes) { n.detach(); n.parentElement = this; this.children.push(n); moves.count++; } }

    insertBefore(n, next) { n.detach(); n.parentElement = this; this.children.splice(this.children.indexOf(next), 0, n); moves.count++; }

    get nextElementSibling() { return this.parentElement.children[this.parentElement.children.indexOf(this) + 1] ?? null; }
}

const moves = { count: 0 };
let dockOut = null;

if (payload.dock !== undefined) {
    const column = new Box('column');
    const building = new Box('building');
    const layer = new Box('layer');
    const line = new Box('line');
    const notices = new Box('notices');
    let probe = null;
    const observed = [];
    const win = {
        listeners: {},
        media: null,
        addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
        matchMedia(query) { this.media = { query, matches: false }; return this.media; },
        ResizeObserver: class { constructor(fn) { this.fn = fn; } observe(el) { observed.push({ el, fn: this.fn }); } },
    };
    const doc = { createElement: (name) => { probe = new Box(name); return probe; } };

    column.append(line, new Box('nav'), building, notices, new Box('refresh'));
    building.append(layer);
    line.append(new Box('face'));
    line.setAttribute('data-home', 'flow');
    notices.append(new Box('face'));
    notices.setAttribute('data-home', 'flow');
    moves.count = 0;

    const scene = lobbyScene();
    const entry = dockingEntry(win, doc, { building, layer, line, notices, scene });
    const homeOf = (box) => (box.parentElement === layer ? 'layer' : box.parentElement === column ? 'page' : 'elsewhere');
    const steps = [];
    let drawn = false;

    for (const step of payload.dock) {
        building.size = step.surface;
        win.media.matches = step.beside;

        if (probe !== null) {
            probe.size = { width: step.rem, height: step.rem };
        }

        const before = moves.count;

        if (step.via === 'resize') {
            (win.listeners.resize ?? []).forEach((fn) => fn({}));
        } else if (step.via === 'text') {
            observed.filter((o) => o.el === probe).forEach((o) => o.fn([]));
        } else {
            drawn = step.drawn;
            entry.place(drawn);
        }

        const boxOf = (box, inPlace) => ({
            stands: homeOf(box),
            in_place: inPlace,
            data_home: box.getAttribute('data-home'),
            face_transform: box.firstElementChild.style.transform ?? null,
            face_size: [box.firstElementChild.style.width ?? null, box.firstElementChild.style.height ?? null],
        });

        steps.push({
            step,
            line: boxOf(line, column.children[0] === line),
            notices: boxOf(notices, building.nextElementSibling === notices && notices.nextElementSibling?.name === 'refresh'),
            touch_action: building.style.touchAction ?? null,
            moves: moves.count - before,
        });
    }

    dockOut = {
        bound: { face: BOARD_FACE, notice_face: NOTICE_FACE, floor: TEXT_FLOOR },
        media: win.media.query,
        probe: probe === null ? null : { parent: probe.parentElement === column, style: { ...probe.style }, hidden: probe.getAttribute('aria-hidden') },
        observes_probe: observed.some((o) => o.el === probe),
        listens_resize: (win.listeners.resize ?? []).length > 0,
        steps,
        // The predicate and a board's text share alone, at the faces the bound is drawn between (`homeFor()`,
        // `boardText()`), for the test to hold against § 12.
        predicate: (payload.dock_faces ?? []).map((f) => {
            const board = f.board === 'notices' ? NOTICE_BOARD : LINE_BOARD;

            return { ...f, home: homeFor(true, f.beside, f.surface, f.rem, lobbyScene(), board), text: boardText(f.surface, f.rem, lobbyScene(), board) };
        }),
        // The surface's own style writes no `touch-action`: the entry is its one writer (review round 1's F9).
        surface_keys: [...new Set([...Object.keys(surfaceStyle(lobbyScene())), ...Object.keys(surfaceStyle(null))])],
    };
}

process.stdout.write(JSON.stringify({ room: roomOut, directory: directoryOut, dock: dockOut, walks: walkOut }, null, 2));
