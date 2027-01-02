/**
 * THE 3-D FLOOR's ROOM IS FURNISHED FROM ITS FIRST FRAME — `floor3d/furniture.js` stands every kit piece the world places
 * on its first rebuild, before any kit file has answered: a stand-in box until its file does, then the model; and every
 * built piece as its model at once, with nothing asked for. argv[2] is the client's `wire/` directory (shipped or a mutated copy), stdin is `{ "scenes": [{ run, scene }, …] }` — the scenes
 * the harness's floor screen drew — and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `waiting` — over every drawn scene, with a fetch that never answers, the first rebuild covers each kit placement
 *   with a footprint (the characters are drawn at once, from code; a placement with nothing drawn is bare floor under
 *   them), in at most two draw calls for the waiting pieces — and those boxes stand for the kit placements alone: each
 *   placement of a `BUILT` kind is drawn as its model on that first rebuild.
 * - `answered` — once every file has answered, no stand-in is left: every mesh draws a model's geometry, not the box.
 * - `failed` — art the furniture cannot draw is reported under the scene's own asset ids (FLOOR.md § 10.6 item 8), which
 *   are the ones its strip's § 9 F14 line is raised for: a kit file answered with an HTTP error, one that does not parse,
 *   and the kit's kind map not loading; each id once, and nothing where every file answers.
 * - `disposed` — a set disposed of while its files are on their way stands nothing, asks for no frame and reports nothing
 *   when they answer, and every geometry made for it is disposed of.
 * - `room` — a plane or band document the theme does not hold, throws from or gives undecodable is reported under its
 *   scene's asset id, and nothing where every document draws.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { InertPath2D, furnitureKit, furnitureOptions, inertPage, standFurniture, wireThree } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = wireThree(wire);
const { BoxGeometry, BufferGeometry, Group } = await import(js('vendor/three/three.module.js'));
const { GLTFLoader } = await import(js('vendor/three/examples/jsm/loaders/GLTFLoader.js'));
const { marked } = await import(js('floor3d/ink.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { PLACEHOLDER, createFurniture, loadKitMap } = await import(js('floor3d/furniture.js'));
const { placementsOf } = await import(js('floor3d/furniture-placements.js'));
const { floorRoom } = await import(js('floor3d/room-paint.js'));
const { wallPaint } = await import(js('floor3d/look.js'));
const { furnitureAsset } = await import(js('floor/desk-layout.js'));
const KIT = await furnitureKit();
const { KITMAP, HOUSE } = KIT;
const { KINDS } = await import('../../../../resources/floor/themes/index.js');

const legs = { waiting: [], answered: [], failed: [], disposed: [], room: [] };
const printed = {};

// a file's failure no one handles is one no one reports
process.on('unhandledRejection', (e) => legs.failed.push(`unhandled: ${e?.message}`));

/** a box's vertex count as the furniture draws it, its edges marked: what a stand-in's geometry holds */
const BOX_VERTICES = marked(new BoxGeometry(1, 1, 1)).getAttribute('position').count;
/** `group`'s meshes that draw a box in the placeholder's trim. */
const boxesIn = (group) => group.children.filter((m) => `#${m.material.color?.getHexString()}` === PLACEHOLDER
    && m.geometry.getAttribute('position').count === BOX_VERTICES);

/** Long enough for every promise already able to settle to have settled. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));
/** Whether `check` came true within 5 s. */
const until = async (check) => {
    for (let k = 0; k < 500 && !check(); k++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    return check();
};
/** A kit file's bytes, as the asset route answers them. */
const bytesOf = (url) => {
    const b = readFileSync(fileURLToPath(new URL(`../../../../resources/floor/models/kenney-furniture-kit/${url.split('/').pop()}`, import.meta.url)));

    return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
/** `got` against `want` as sets of ids, `got` naming none twice. */
const idDefects = (what, got, want) => (JSON.stringify([...got].sort()) === JSON.stringify([...new Set(want)].sort()) ? [] : [`${what}: reported [${[...got].sort().join(', ')}], not [${[...new Set(want)].sort().join(', ')}]`]);

let decodes = true;

globalThis.Path2D = InertPath2D;
globalThis.Image = class {
    decode() {
        return decodes ? Promise.resolve() : Promise.reject(new Error('undecodable'));
    }
};

/** What the room reports over `scene` with its theme's module as `module`. */
const roomReports = async (scene, module) => {
    const reported = [];
    const room = floorRoom({
        document: inertPage,
        renderer: { capabilities: { maxTextureSize: 4096 } },
        cssColour: () => '#808080',
        reduce: true,
        wake: () => {},
        failed: (ids) => reported.push(...ids),
        room: new Group(),
        walls: new Group(),
        art: () => ({ themes: { [scene.theme]: module } }),
        cabPalette: () => null,
    });

    room.paint(floorWorld(scene), scene, wallPaint(HOUSE.PALETTE, '#000000'), 0);
    await settled();

    return reported;
};

/** `world` with every built standing kind in it: one its map lacks stands where its first free piece does. */
const withEveryBuilt = (world) => ({
    ...world,
    pieces: [...world.pieces, ...KITMAP.BUILT.filter((kind) => KINDS.includes(kind) && !world.pieces.some((p) => p.kind === kind))
        .map((kind) => ({ ...world.pieces.find((p) => p.facing === undefined), kind, doc: { asset: `theme:studio/scenery:${kind}` } }))],
});

for (const { run, scene } of scenes) {
    const world = withEveryBuilt(floorWorld(scene));
    const placed = [...placementsOf(world, KITMAP.DRESSED, HOUSE.dressing3d)];
    const kit = placed.filter(([kind]) => KITMAP.FILES[kind] !== undefined);
    const wanted = kit.reduce((n, [, placements]) => n + placements.length, 0);

    if (wanted === 0) legs.waiting.push(`CONTROL: [${run}] the world places no kit piece`);

    const group = new Group();
    const pending = createFurniture(group, furnitureOptions(KIT, { ready: () => {}, fetch: () => new Promise(() => {}) }));

    pending.rebuild(world);

    const kinds = new Set(kit.map(([kind]) => kind));
    const covered = pending.footprints().filter((f) => kinds.has(f.kind)).length;
    // a placeholder desk (§ 9 F14) is the one box that is no stand-in
    const slabs = world.desks.some((d) => d.placeholder) ? 1 : 0;
    const boxes = boxesIn(group).length - slabs;
    /** how many pieces the boxes stand for, a placeholder desk's own (its slab and seat) left out */
    const boxed = boxesIn(group).reduce((n, m) => n + m.count, 0) - (new Map(placed).get('placeholder')?.length ?? 0);

    printed[run] = { kitPlacements: wanted, coveredWaiting: covered, waitingMeshes: group.children.length };

    if (covered !== wanted) legs.waiting.push(`[${run}] ${covered} of ${wanted} kit placements are drawn before their files answer — the rest is bare floor under the characters`);
    if (boxes > 2) legs.waiting.push(`[${run}] the waiting pieces cost ${boxes} draw calls — over the two the stand-ins are budgeted`);

    for (const kind of KITMAP.BUILT) {
        const want = new Map(placed).get(kind)?.length ?? 0;
        const drawn = pending.footprints().filter((f) => f.kind === kind).length;

        if (want === 0) legs.waiting.push(`CONTROL: [${run}] the world places no built ${kind}`);
        if (drawn !== want) legs.waiting.push(`[${run}] ${drawn} of ${want} built ${kind} placements are drawn before any file answers`);
    }

    if (boxed !== wanted) legs.waiting.push(`[${run}] the stand-in boxes stand for ${boxed} pieces, not the ${wanted} whose file has not answered — a built piece waits for no file`);

    pending.dispose();

    const { furniture, group: loaded, complete } = await standFurniture(wire, world);

    if (!complete) legs.answered.push(`CONTROL: [${run}] a kit file never answered`);

    const left = furniture.footprints().filter((f) => kinds.has(f.kind)).length;
    const stillBoxes = boxesIn(loaded).length - slabs;

    if (left !== wanted) legs.answered.push(`[${run}] ${left} of ${wanted} kit placements stand once their files answered`);
    if (stillBoxes > 0) legs.answered.push(`[${run}] ${stillBoxes} stand-in meshes are left once every file answered`);

    furniture.dispose();

    // ── failed ────────────────────────────────────────────────────────────────────────────────
    const desksOf = world.desks.filter((d) => !d.placeholder).map((d) => furnitureAsset('studio', d));
    const pieceAsset = (kind) => world.pieces.filter((p) => p.kind === kind).map((p) => p.doc.asset);
    /** What a set over `map`, its files answered by `fetch` (or the page's own), reports once every file has settled. */
    const reportsOf = async (map, fetch) => {
        const reported = [];
        let answers = 0;
        const { fetch: _, ...options } = furnitureOptions({ ...KIT, KITMAP: map }, { ready: () => { answers++; } });
        const stood = createFurniture(new Group(), { ...options, ...(fetch === undefined ? {} : { fetch }), failed: (ids) => reported.push(...ids) });

        stood.rebuild(world);

        if (!await until(() => answers >= stood.requested().length)) legs.failed.push(`[${run}] ${answers} of ${stood.requested().length} files settled the set, so a failed one draws no frame`);

        // the same world with a desk gone: stood again, and nothing reported again
        stood.rebuild({ ...world, desks: world.desks.slice(1) });
        stood.dispose();

        return reported;
    };
    // two kinds that stand as a kit file: one fails to parse, one fails to answer
    const [unparseable, refused] = ['bookcase', 'plant'];

    if (desksOf.length === 0 || [unparseable, refused].some((kind) => pieceAsset(kind).length === 0)) legs.failed.push(`CONTROL: [${run}] the world places no desk's set, no ${unparseable} or no ${refused}`);

    legs.failed.push(...idDefects(`[${run}] every file answering`, await reportsOf(KITMAP, async (url) => bytesOf(url)), []));
    legs.failed.push(...idDefects(`[${run}] the ${unparseable}'s file unparseable`, await reportsOf(KITMAP, async (url) => (url.endsWith(KITMAP.FILES[unparseable]) ? new ArrayBuffer(8) : bytesOf(url))), pieceAsset(unparseable)));

    globalThis.window = { fetch: async (url) => ({ ok: !url.endsWith(KITMAP.FILES[refused]), arrayBuffer: async () => bytesOf(url) }) };
    legs.failed.push(...idDefects(`[${run}] the ${refused}'s file answered with an HTTP error`, await reportsOf(KITMAP), pieceAsset(refused)));

    // under node the asset route's path names no file, so the page's own load of the kind map is refused
    const noMap = await loadKitMap().catch(() => null);

    if (noMap === null) legs.failed.push(`[${run}] the kind map did not load and no furniture stands or reports for it`);
    else legs.failed.push(...idDefects(`[${run}] the kind map not loaded`, await reportsOf(noMap, async (url) => bytesOf(url)), [...desksOf, ...world.pieces.map((p) => p.doc.asset)]));

    // ── disposed ──────────────────────────────────────────────────────────────────────────────
    const answers = [];
    const stale = new Group();
    let frames = 0;
    const reports = [];
    const old = createFurniture(stale, {
        ...furnitureOptions(KIT, { ready: () => { frames++; }, fetch: (url) => new Promise((resolve, reject) => { answers.push({ url, resolve, reject }); }) }),
        failed: (ids) => reports.push(...ids),
    });

    // a geometry kept to draw from carries its edges' marks (`marked()`); its `dispose` is what releases its GPU buffers
    const { setAttribute, dispose } = BufferGeometry.prototype;
    const { parseAsync } = GLTFLoader.prototype;
    const kept = new Set();
    let parses = 0;

    GLTFLoader.prototype.parseAsync = function (...args) {
        return parseAsync.apply(this, args).finally(() => { parses++; });
    };

    BufferGeometry.prototype.setAttribute = function (name, attribute) {
        if (name === 'edgeMark') kept.add(this);

        return setAttribute.call(this, name, attribute);
    };
    BufferGeometry.prototype.dispose = function () {
        kept.delete(this);
        dispose.call(this);
    };

    old.rebuild(world);

    // one file answers before the set is disposed of, one fails after it and the rest answer after it
    const [early, lost, ...late] = answers;

    early.resolve(bytesOf(early.url));

    if (!await until(() => frames === 1) || kept.size === 0) legs.disposed.push(`CONTROL: [${run}] no file answered before the set was disposed of`);

    old.dispose();
    lost.reject(new Error('refused'));

    const parsed = kept.size;

    for (const { url, resolve } of late) resolve(bytesOf(url));

    if (!await until(() => parses === 1 + late.length)) legs.disposed.push(`CONTROL: [${run}] ${parses} files were parsed, not the early one and the ${late.length} late`);

    await settled();
    Object.assign(BufferGeometry.prototype, { setAttribute, dispose });
    GLTFLoader.prototype.parseAsync = parseAsync;

    if (late.length === 0) legs.disposed.push(`CONTROL: [${run}] no file was left to answer after the set was disposed of`);
    if (parsed > 0) legs.disposed.push(`[${run}] ${parsed} geometries were left when the set was disposed of`);
    if (stale.children.length > 0) legs.disposed.push(`[${run}] ${stale.children.length} meshes of a disposed set stand once its files answer`);
    if (kept.size > 0) legs.disposed.push(`[${run}] ${kept.size} geometries a disposed set's late files made are never disposed of`);
    if (frames !== 1) legs.disposed.push(`[${run}] a disposed set asked for ${frames - 1} frames`);
    if (reports.length > 0) legs.disposed.push(`[${run}] a disposed set reported [${reports.join(', ')}]`);

    // ── room ──────────────────────────────────────────────────────────────────────────────────
    const planes = scene.planes.map((p) => p.doc.asset);
    const band = scene.band_docs.asset;
    const thrower = () => { throw new Error('the document throws'); };

    legs.room.push(...idDefects(`[${run}] every document drawing`, await roomReports(scene, HOUSE), []));
    legs.room.push(...idDefects(`[${run}] a theme with no plane()`, await roomReports(scene, { ...HOUSE, plane: undefined }), planes));
    legs.room.push(...idDefects(`[${run}] a band document throwing`, await roomReports(scene, { ...HOUSE, [scene.band_docs.docs[0].fn]: thrower }), [band]));
    decodes = false;
    legs.room.push(...idDefects(`[${run}] no document decoding`, await roomReports(scene, HOUSE), [...planes, band]));
    decodes = true;
}

if (scenes.length === 0) legs.waiting.push('CONTROL: no scene was read');

process.stdout.write(JSON.stringify({ legs, printed }));
