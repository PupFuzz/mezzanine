/**
 * The probe `ATurnThatFinishesBurstsOnceTest` reads the finish burst's drawing through (`docs/design/FLOOR.md` § 6.2 A27):
 * the shipped painter, floor world and 3-D labels over a stand-in page, handed scenes a floor run drew.
 *
 * stdin: `{ scenes }` — the scenes in the order they were drawn, each `{ at, scene }`, `at` ms on the page's clock. Argv: the
 * tree's `wire/` directory (`probe()`'s module directory). Stdout, one entry a scene, `two_d[]` a list of the bursts it shows
 * and `three_d[]` `{ kept, bursts }`, each burst `{ class, stars, pieces }`, and
 * - `two_d` adds `from`, the instants on the timeline its animated nodes play from (each value once; `null` for a node
 *   nothing pinned), and `began`, the instant its effect began there;
 * - `three_d` adds the label's `node` (the same number while it is the same element), whether it is `hidden` from the
 *   accessibility tree and `culled`, and its `desk`; `kept` is the kinds of the worded labels the overlap cull left — one
 *   label, every box being the same. A waiting desk's pennant is left out of the world handed over: it hides every label
 *   its box meets, so on this page it would hide them all, and no word would be left for a burst to hide.
 * Beside them, `waiting` — the last scene with a waiting desk's pennant, that pennant stood at every desk, so that every
 * pennant meets every other and every word: how many `pennants` the labels hold, how many of them the cull hid (`culled`),
 * and the kinds of the worded labels it `kept`; `null` where no scene has one.
 *
 * ⚠ WHAT IT DOES NOT SEE: the stylesheet's motion, and where either drawing lands on the screen —
 * `tools/design/floor-ride.browser.mjs` and `floor3d.browser.mjs`'s `burst` rows read those.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { animationOf } from './fake-svg-node.mjs';
import { Element, openLabels } from './fake-label-page.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const JS = dirname(process.argv[2]);
const mod = (p) => import(pathToFileURL(join(JS, p)).href);
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const { host } = openLabels(JS);
/** How far the document's timeline runs behind the page's clock: a drawing dated by the wrong one of the two is seen. */
const BEHIND = 5000;
let page = 0;

globalThis.document.timeline = { get currentTime() { return page - BEHIND; } };
Object.defineProperty(globalThis, 'performance', { value: { now: () => page - BEHIND }, configurable: true });
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};

const { createPainter } = await mod('floor/painter.js');
const { floorWorld } = await mod('floor/floor-world.js');
const { floorLabels } = await mod('floor3d/floor-labels.js');
const { Group } = await mod('vendor/three/three.module.js');
const props = await import(pathToFileURL(join(REPO, 'resources', 'floor', 'acts.js')).href);

const find = (n, cls) => [
    ...(String(n.attrs?.class ?? '').split(' ').includes(cls) ? [n] : []),
    ...n.children.flatMap((c) => find(c, cls)),
];
const read = (g) => ({ class: g.attrs.class, stars: find(g, 'burst-star').length, pieces: find(g, 'burst-piece').length });

const painter = createPainter({ characters: null, props, themes: {}, failed() {}, select() {}, clock: { now: () => page } });
const two = scenes.map(({ at, scene }) => {
    page = at;
    painter.paint({ ...scene, band: null, band_docs: null, slab: null, scenery: [], planes: [], rugs: [], walls: [], decorative: [], daylight: [], desks: [], doors: [], restroom_doors: [], strip: null, ride: null }, { bounds: null, view: null });

    return find(host, 'finish-burst').map((g, i) => {
        // The stylesheet takes each node's delay from the group's `--burst-ago`, which the stand-in page does not resolve.
        const ago = Number(/--burst-ago:(-?[\d.]+)ms/.exec(g.attrs.style ?? '')?.[1] ?? 0);

        return {
            ...read(g),
            from: [...new Set([g, ...g.children].map((n) => animationOf(n).pinned).map((t) => (t === null ? null : t + ago)))],
            began: scene.effects.filter((e) => e.animation_id === 'A27')[i].started_at - BEHIND,
        };
    });
});

/** The shipped labels over a container of their own. */
const labelled = () => {
    const container = new Element('div');

    return { container, labels: floorLabels(container, new Group(), { select() {}, link: () => '', focused() {}, ride() {}, failed() {} }, { characters: null, props }) };
};
/** The kinds of the worded labels the last cull left. */
const keptIn = (container) => container.children
    .filter((e) => e.dataset.key !== 'elevator' && !['burst', 'prop'].includes(e.dataset.kind) && e.getAttribute('data-culled') === null)
    .map((e) => e.dataset.kind);
const isPennant = (label) => label.member === 'asking';

const { container, labels } = labelled();
const nodes = [];
const three = scenes.map(({ scene }) => {
    const world = floorWorld(scene);

    labels.sync({ ...world, labels: world.labels.filter((label) => !isPennant(label)) });
    labels.cull();

    return {
        kept: keptIn(container),
        bursts: container.children.filter((e) => e.dataset.kind === 'burst').map((e) => {
            if (!nodes.includes(e)) {
                nodes.push(e);
            }

            return { ...read(find(e, 'finish-burst')[0]), node: nodes.indexOf(e), hidden: e.getAttribute('aria-hidden'), culled: e.getAttribute('data-culled') !== null, desk: e.dataset.key };
        }),
    };
});

const waitingAtEveryDesk = () => {
    const world = scenes.map(({ scene }) => floorWorld(scene)).findLast((w) => w.labels.some(isPennant));

    if (world === undefined) {
        return null;
    }

    const page = labelled();
    const pennant = world.labels.find(isPennant);

    page.labels.sync({ ...world, labels: [...world.labels.filter((label) => !isPennant(label)), ...world.desks.map(({ key }) => ({ ...pennant, key }))] });
    page.labels.cull();

    const pennants = page.container.children.filter((e) => e.dataset.member === 'asking');

    return { pennants: pennants.length, culled: pennants.filter((e) => e.getAttribute('data-culled') !== null).length, kept: keptIn(page.container) };
};

process.stdout.write(JSON.stringify({ two_d: two, three_d: three, waiting: waitingAtEveryDesk() }));
