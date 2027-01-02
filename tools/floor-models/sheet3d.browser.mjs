#!/usr/bin/env node
// THE 3-D FURNITURE SHEET, AS PNGS — one desk with its chair, monitor and lamp and a seated character, stood by the 3-D
// floor's own modules on a plain floor under the floor's own light, ground shade and edge rules, and photographed in
// headless Chromium: the pieces as a base commit draws them (*today*) over the pieces as this tree draws them (*new*).
// `docs/design/plan-15491-rounder-3d-furniture.md` § 10 item 1 is what it is for: an eye's reading before a merge. It
// gates nothing.
//
//   node tools/floor-models/sheet3d.browser.mjs --out <dir>                  every sheet
//   node tools/floor-models/sheet3d.browser.mjs --out <dir> --base <commit>  *today* from that commit (default: where this
//                                                                            branch left origin/dev)
//   …and --chrome <path> or $CHROME, as every browser tool here.
//
// The sheets:
//   furniture-<theme>-<phase>.png  each theme of the registry by day and at night: the desk from the front at the floor's
//                                  home tilt, close from the room's side, and from the sitter's side
//   furniture-chair-fit.png        the chair fitted round bodies of different build
//   lounge-<theme>-<phase>.png     each theme by day and at night: a couch at each length a row of interns makes it, two
//                                  interns on the longest, the armchair, the loose cushion and the standing lamp
//   lamp-low-<theme>-<phase>.png   each theme by day and at night: the standing lamp and the desk lamp from as low as the
//                                  floor's camera goes, where the underside of a shade shows
//   snack-<theme>-<phase>.png      each theme by day and at night: the tall snack table as the theme dresses it, from the
//                                  front, then its carafe or teapot and a cup close, where an open vessel shows
//   pet-<phase>.png                the pet's bed by day and at night, the dog lying and sitting up, from its front and
//                                  from behind
//   furniture-edge-close.png       the edge line close: a corner of an empty chair's cushion, the desk's long edge, and a
//                                  couch's corner from above and from the side
//   monitor-lamp-close.png         the edge line close: the monitor's corner from the room's side, its screen from the
//                                  sitter's, the desk lamp and the standing lamp's shade
//
// THE ROWS ARE TREES. *Today* is every module, model and theme read out of the base commit by git; *new* is the same read
// from this checkout. The *new* row is drawn when `resources/floor/models` or `resources/floor/themes` differs from the base. The close sheet has one
// more, *today, lines as marked here* — the base commit with this checkout's `floor3d/ink.js` — drawn when that file
// differs. A row not drawn is left off the sheets and the tool prints a line saying so.
//
// ⚠ THE DESK IS BUILT HERE, NOT SERVED: one desk at the scene's own measures (`desk-layout.js`'s `deskRects()` through
// `floorWorld()`), with no interns, walls or labels, each view framed on it — so a piece stands larger than on a whole
// floor. `tools/design/floor3d.browser.mjs --row look` photographs the whole floor.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, findChrome } from '../design/headless-chromium.mjs';
import { HOUSE_THEME, THEMES } from '../../resources/floor/themes/index.js';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INK = 'server/public/js/floor3d/ink.js';
/** The art a sheet draws: the models and the themes' pieces. */
const ART = ['resources/floor/models', 'resources/floor/themes'];
const argv = process.argv.slice(2);
const argOf = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : null; };
const out = argOf('--out');
if (!out) { console.error('usage: sheet3d.browser.mjs --out <dir> [--base <commit>] [--chrome path]'); process.exit(2); }

const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const base = argOf('--base') === null ? git('merge-base', 'HEAD', 'origin/dev') : git('rev-parse', '--verify', `${argOf('--base')}^{commit}`);
/** Whether any of `paths` in this checkout differs from the base commit's. */
const differs = (...paths) => git('diff', '--name-only', base, '--', ...paths) !== '';

// ── the trees: each a reader of a repository path, its bytes or `null` ──
const here = (path) => (existsSync(join(REPO, path)) ? readFileSync(join(REPO, path)) : null);
const held = new Map();
const atBase = (path) => {
  if (!held.has(path)) {
    const r = spawnSync('git', ['-C', REPO, 'show', `${base}:${path}`], { maxBuffer: 1 << 28 });
    held.set(path, r.status === 0 ? r.stdout : null);
  }
  return held.get(path);
};
const TODAY = { id: 'today', label: 'today', note: base.slice(0, 8), read: atBase };
const NEW = { id: 'new', label: 'new', note: 'this tree', read: here };
const MARKED = { id: 'marked', label: 'today, lines', note: 'as marked here', read: (path) => (path === INK ? here(path) : atBase(path)) };
const rows = [TODAY, ...(differs(...ART) ? [NEW] : [])];
const closeRows = [TODAY, ...(differs(INK) ? [MARKED] : []), ...rows.slice(1)];

// ── the page a tree is drawn on ──
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>loading</title>
<link rel="stylesheet" href="/server/public/css/mezzanine.css">
<script type="importmap">{"imports":{"three":"/server/public/js/vendor/three/three.module.js"}}</script></head><body>
<script type="module">
  const js = (path) => import('/server/public/js/' + path);
  const { Color, Group, Mesh, PerspectiveCamera, PlaneGeometry } = await js('vendor/three/three.module.js');
  const { stage } = await import('/tools/characters/stage3d.js');
  const C = await import('/art/characters/index.js');
  const { FURNITURE_BOX } = await import('/art/floor/furniture-box.js');
  const { STOOL_CAP, STOOL_H, STOOL_PITCH, STOOL_ROWS, STOOL_W, deskRects } = await js('floor/desk-layout.js');
  const { ART_W, deskSlab } = await js('floor/desk-geometry.js');
  const { UNIT, chairSolids, floorWorld } = await js('floor/floor-world.js');
  const { createFurniture, loadKitMap } = await js('floor3d/furniture.js');
  const { onDesk } = await js('floor3d/furniture-placements.js');
  const { floorBodies } = await js('floor3d/body-paint.js');
  const { deskScreens } = await js('floor3d/desk-screens.js');
  const { groundShade } = await js('floor3d/ground-shade.js');
  const { shadeRects } = await js('floor3d/shade-rects.js');
  const { LOOK, boardsShown, glowLevel } = await js('floor3d/look.js');
  const { showFloor } = await js('floor3d/desk-light.js');
  const { toon } = await js('floor3d/toon.js');
  const { FOV, HOME_POLAR, framingDistance, orbitCamera } = await js('floor3d/camera-frame.js');
  const { MAX_POLAR } = await js('floor3d/view-limits.js');
  const { HOUSE_THEME } = await import('/art/floor/themes/index.js');
  const { piece3d } = await import('/art/floor/themes/' + HOUSE_THEME + '/theme.js');
  const map = await loadKitMap();
  const css = getComputedStyle(document.documentElement);
  const colours = { monitor: css.getPropertyValue('--scene-monitor').trim(), monitorOn: css.getPropertyValue('--scene-monitor-on').trim() };

  /** How far the plain floor reaches each way from the desk's middle, scene px: past every view's edge. */
  const REACH = 5000;

  /**
   * A lounge's elements and standing pieces in front of the desk, scene px from its box's foot: a couch of each length,
   * the longest nearest with two interns on it, and the armchair, the cushion and the standing lamp beside the shortest.
   */
  const LOUNGE = (() => {
    const [per, gap, left] = [STOOL_CAP / STOOL_ROWS, 90, 0];
    const table = { x: left, y: FURNITURE_BOX.height + 200, w: 400, h: gap * per };
    const seat = { w: STOOL_W, h: 6 };
    const rows = Array.from({ length: per }, (_, n) => Array.from({ length: n + 1 }, (_, i) => ({ dx: i * STOOL_PITCH, dy: n * gap }))).flat();
    const stool = (species, i) => ({ kind: 'stool', key: 'sheet/' + species, call_id: species, species, activity: 'working', animation: null, x: left + i * STOOL_PITCH, y: table.y + (per - 1) * gap + seat.h - STOOL_H, w: STOOL_W, h: STOOL_H });
    const piece = (kind, x, foot, w, h) => ({ kind, room: 'sheet', x, y: foot - h, w, h, decoration: null, doc: { asset: kind } });
    return {
      elements: [{ kind: 'side-table', ...table, seat, seat_at: rows }, stool('fox', 0), stool('owl', per - 1)],
      scenery: [piece('armchair', left + 130, table.y + 20, 72, 64), piece('cushion', left + 145, table.y + 75, 24, 16), piece('floor-lamp', left + 225, table.y + 20, 40, 128)],
    };
  })();

  /** The tall snack table and the pet's bed in each of its poses, well in front of the desk, each at its shipped tile's size, scene px. */
  const PIECES = [['snack-table', 0, 72, 96], ['pet-bed', 200, 56, 64, 'rest'], ['pet-bed', 400, 56, 64, 'watch']]
    .map(([kind, x, w, h, pose]) => ({ kind, room: 'sheet', x, y: FURNITURE_BOX.height + 1000 - h, w, h, decoration: null, doc: { asset: kind }, ...(pose === undefined ? {} : { pose }) }));

  /** A world of one desk in the middle of a plain floor, its sitter's species, or nobody's (null), with the lounge's elements before it where asked, and \`scenery\`. */
  const worldOf = (species, lounge, scenery) => {
    const R = deskRects(FURNITURE_BOX, { w: C.SCENE_W, h: C.SCENE_H });
    const plan = deskSlab({ x: 0, y: FURNITURE_BOX.height });
    const at = (kind, rect, fields = {}) => ({ kind, ...R[rect], ...fields });
    const extent = { x: plan.x + plan.w / 2 - REACH, y: plan.y + plan.h / 2 - REACH, w: 2 * REACH, h: 2 * REACH };
    return floorWorld({
      band: null, extent, walls: [], rugs: [], daylight: [], scenery, effects: [], slot_feet: {},
      planes: [{ install_id: 'sheet', ...extent, doc: null }],
      desks: [{
        key: 'sheet/desk', seat_id: 'desk', install_id: 'sheet', overflow: false, placeholder: false, lighting: 'full',
        box: { x: 0, y: 0, w: FURNITURE_BOX.width, h: FURNITURE_BOX.height }, anchor_x: R.character.x + R.character.w / 2, depth_y: plan.y + plan.h, seat_facing: { x: 0, y: 1 }, bubble: null,
        elements: [
          at('chair', 'chair'), at('monitor-frame', 'monitor-frame'), at('desk-props', 'desk-props'), at('monitor', 'monitor', { lit: 'on' }), at('monitor-text', 'monitor-text', { text: 'Bash: run the tests' }),
          ...(lounge ? LOUNGE.elements : []),
          ...(species === null ? [] : [at('character', 'character', { species, pose: 'at-keyboard', glyph: null, act: null, animation: null })]),
        ],
      }],
    });
  };

  /** The world stood on the stage \`st\` in its theme and phase: \`{ world, chair, shoot(camera), clear() }\`, each picture a PNG's data URL. */
  const stood = async (st, { theme, phase, species, lounge = false, scenery = lounge ? LOUNGE.scenery : [], edit = (w) => w }) => {
    const world = edit(worldOf(species, lounge, scenery));
    const { PALETTE, RULES, dressing3d } = await import('/art/floor/themes/' + theme + '/theme.js');
    const failures = [];
    const failed = (ids) => failures.push(...ids);
    const [room, creatures, pieces] = [new Group(), new Group(), new Group()];
    const art = () => ({ characters: C });
    const floor = new Mesh(new PlaneGeometry(2 * REACH / UNIT, 2 * REACH / UNIT).rotateX(-Math.PI / 2), toon({ color: new Color(PALETTE.floor.boards) }));
    room.add(floor);
    showFloor(boardsShown(PALETTE, null, phase));
    // every body built, the sitter fitted on its chair, or one reported as art that failed
    const people = world.desks[0].interns.length + (species === null ? 0 : 1);
    const bodies = await new Promise((resolve) => {
      const b = floorBodies({ document, creatures, wake: () => { if (creatures.children.length === people) resolve(b); }, art, failed: (ids) => { failed(ids); resolve(b); }, now: () => 0, marks: new Group(), seated() {} });
      b.paint(world, 0);
      if (people === 0) resolve(b);
    });
    bodies.place(0);
    const chairs = bodies.chairs();
    // the furniture once every file it asked for has answered
    const furniture = await new Promise((resolve) => {
      let answered = 0;
      const f = createFurniture(pieces, { map, theme, palette: PALETTE, rules: RULES, pixelRatio: 1, piece3d, dressing3d, reduce: true, failed, ready: () => { if (++answered === f.requested().length) resolve(f); } });
      f.rebuild(world, chairs);
      if (f.requested().length === 0) resolve(f);
    });
    if (failures.length > 0) throw new Error('art that could not be drawn: ' + failures.join(', '));
    furniture.glow(glowLevel(phase));
    const screens = deskScreens({ document, room, colours, art });
    screens.stand(world);
    screens.place(0);
    groundShade({ group: room }).stand(shadeRects(world, furniture.footprints(), bodies.still(), [], phase), world.planes);
    st.scene.add(room, creatures, pieces);
    return {
      world,
      chair: chairs.get('sheet/desk') ?? world.desks[0].chair,
      shoot({ position, target }) {
        const camera = new PerspectiveCamera((FOV * 180) / Math.PI, st.canvas.width / st.canvas.height, 0.05, 1000);
        camera.position.set(position.x, position.y, position.z);
        camera.lookAt(target.x, target.y, target.z);
        camera.layers.enableAll();
        st.renderer.render(st.scene, camera);
        return st.canvas.toDataURL('image/png');
      },
      clear() { st.scene.remove(room, creatures, pieces); furniture.dispose(); },
    };
  };

  const DEG = Math.PI / 180;
  /** A camera \`polar\` from vertical and \`azimuth\` from the room's side, at the least distance that frames the desk and its sitter. */
  const framed = (world, size, polar, azimuth, share = 1) => {
    const { slab, chair, sitter } = world.desks[0];
    const box = [[slab.left, slab.right], [0, sitter.at.y + sitter.h], [chair.at.z - chair.d / 2, slab.front]];
    const target = { x: (slab.left + slab.right) / 2, y: box[1][1] * 0.45, z: (box[2][0] + box[2][1]) / 2 };
    const corners = box[0].flatMap((x) => box[1].flatMap((y) => box[2].map((z) => ({ x, y, z }))));
    // \`framingDistance()\` frames from azimuth 0, so the corners are turned to it
    const turned = corners.map((c) => { const [x, z] = [c.x - target.x, c.z - target.z]; return { x: target.x + x * Math.cos(azimuth) - z * Math.sin(azimuth), y: c.y, z: target.z + x * Math.sin(azimuth) + z * Math.cos(azimuth) }; });
    return orbitCamera(target, polar, azimuth, share * framingDistance(target, polar, turned, size, { x: 24, y: 24 }));
  };

  /** One theme and phase's three views. */
  window.desk = async (size, theme, phase) => {
    const s = await stood(stage(size.width, size.height, { phase }), { theme, phase, species: 'fox' });
    return [framed(s.world, size, HOME_POLAR, 0), framed(s.world, size, 60 * DEG, 24 * DEG, 0.75), framed(s.world, size, 58 * DEG, 152 * DEG, 0.8)].map((camera) => s.shoot(camera));
  };
  /** The chair fitted round each species' body, seen from behind it and to its side; and how wide each chair came out. */
  window.fitted = async (size, species) => {
    const st = stage(size.width, size.height, { phase: 'day' });
    const pictures = [];
    for (const one of species) {
      const s = await stood(st, { theme: 'studio', phase: 'day', species: one });
      pictures.push({ picture: s.shoot(framed(s.world, size, 60 * DEG, 140 * DEG, 0.8)), w: s.chair.w, label: C.SPECIES[one].label });
      s.clear();
    }
    return pictures;
  };
  /** One theme and phase's lounge: every length of couch from the front at the floor's home tilt, close from one side, and the armchair, the cushion and the standing lamp; then the standing lamp and the desk lamp from the lowest tilt the floor's camera has, the eye below each shade. */
  window.lounge = async (size, theme, phase) => {
    const s = await stood(stage(size.width, size.height, { phase }), { theme, phase, species: null, lounge: true });
    const couches = s.world.desks[0].parts.sideTable;
    const [chair, cushion, lamp] = s.world.pieces;
    const { deskProps } = onDesk(s.world.desks[0]);
    const longest = couches.reduce((a, b) => (b.w > a.w ? b : a));
    const middle = { x: longest.at.x + 0.1, y: 0.2, z: (Math.min(...couches.map((c) => c.at.z)) + longest.at.z) / 2 };
    return [
      orbitCamera(middle, HOME_POLAR, 0, 4.6),
      orbitCamera({ ...middle, z: middle.z + 0.5 }, 62 * DEG, 32 * DEG, 3.6),
      orbitCamera({ x: (chair.at.x + lamp.at.x) / 2, y: 0.5, z: (chair.at.z + cushion.at.z) / 2 }, 60 * DEG, 28 * DEG, 3),
      orbitCamera({ ...lamp.at, y: 0.3 }, MAX_POLAR, 0, 3),
      orbitCamera({ ...deskProps.at, y: 0.3 }, MAX_POLAR, 180 * DEG, 2.2),
    ].map((camera) => s.shoot(camera));
  };
  /** One theme and phase's snack table: from the front at the floor's home tilt, 3 units away; its carafe or teapot close from there, from above and from a low tilt; and its back cup from there and from a low tilt. Then the pet's bed, lying and sitting, each from the front and from behind. */
  window.pieces = async (size, theme, phase) => {
    const s = await stood(stage(size.width, size.height, { phase }), { theme, phase, species: null, scenery: PIECES });
    const [table, lying, sitting] = s.world.pieces;
    // where both themes stand their vessel and their first cup on the table, off its foot
    const on = (x, y, z) => ({ x: table.at.x + x * table.w, y: y * table.h, z: table.at.z + z * table.w });
    const [vessel, cup] = [on(-0.33, 0.73, -0.13), on(0.36, 0.67, -0.17)];
    const dog = ({ at, h }) => ({ x: at.x, y: h * 0.4, z: at.z });
    return [
      orbitCamera({ x: table.at.x, y: table.h * 0.6, z: table.at.z }, HOME_POLAR, 0, 3),
      orbitCamera(vessel, HOME_POLAR, 0, 0.6), orbitCamera(vessel, 15 * DEG, 0, 0.6), orbitCamera(vessel, 72 * DEG, 0, 0.6),
      orbitCamera(cup, HOME_POLAR, 0, 0.35), orbitCamera(cup, 72 * DEG, 0, 0.35),
      orbitCamera(dog(lying), HOME_POLAR, 0, 1.4), orbitCamera(dog(lying), HOME_POLAR, 180 * DEG, 1.4),
      orbitCamera(dog(sitting), HOME_POLAR, 0, 1.4), orbitCamera(dog(sitting), HOME_POLAR, 200 * DEG, 1.4),
    ].map((camera) => s.shoot(camera));
  };
  /** The edge line close: a front corner of an empty chair's cushion, its chair drawn back from its desk, the desk's long edge on the room's side, and a couch's end from above and from the side; then the monitor from the room's side and the sitter's, the desk lamp and the standing lamp's shade. */
  window.close = async (size) => {
    const back = (w) => ({ ...w, desks: w.desks.map((d) => ({ ...d, chair: { ...d.chair, at: { ...d.chair.at, z: d.chair.at.z - 1.5 } } })) });
    const s = await stood(stage(size.width, size.height, { phase: 'day' }), { theme: 'studio', phase: 'day', species: null, lounge: true, edit: back });
    const couch = s.world.desks[0].parts.sideTable[1];
    const end = { x: couch.at.x + couch.w / 2 - 0.1, y: couch.h * 0.6, z: couch.at.z };
    const { chair, slab } = s.world.desks[0];
    const { max } = chairSolids(chair).seat;
    const { monitorFrame: monitor, deskProps: lamp } = onDesk(s.world.desks[0]);
    const standing = s.world.pieces.find((p) => p.kind === 'floor-lamp');
    return [
      orbitCamera({ x: max.x - 0.06, y: max.y - 0.02, z: max.z - 0.04 }, 52 * DEG, 30 * DEG, 0.45),
      orbitCamera({ x: slab.left + (slab.right - slab.left) * 0.6, y: slab.top, z: slab.front }, 55 * DEG, 30 * DEG, 0.6),
      orbitCamera(end, 22 * DEG, 20 * DEG, 1),
      orbitCamera(end, 72 * DEG, 40 * DEG, 1),
      orbitCamera({ x: monitor.at.x + monitor.w * 0.3, y: monitor.at.y + monitor.h * 0.65, z: monitor.at.z }, 58 * DEG, 30 * DEG, 0.75),
      orbitCamera({ x: monitor.at.x, y: monitor.at.y + monitor.h / 2, z: monitor.at.z }, 62 * DEG, 155 * DEG, 1.3),
      orbitCamera({ x: lamp.at.x, y: lamp.at.y + lamp.h / 2, z: lamp.at.z }, 62 * DEG, 30 * DEG, 0.75),
      orbitCamera({ x: standing.at.x, y: standing.at.y + standing.h * 0.85, z: standing.at.z }, 62 * DEG, 30 * DEG, 0.85),
    ].map((camera) => s.shoot(camera));
  };

  /** A sheet: a title and a note over a grid, \`rows\` each \`{ label, note, cells }\` of data URLs under \`heads\`. */
  window.sheet = async (size, title, note, heads, rows) => {
    const [LEFT, TOP, GAP] = [130, 84, 8];
    const g = Object.assign(document.createElement('canvas'), { width: LEFT + heads.length * (size.width + GAP), height: TOP + rows.length * (size.height + GAP) }).getContext('2d');
    const write = (font, colour, text, x, y) => { g.font = font; g.fillStyle = colour; g.fillText(text, x, y); };
    g.fillStyle = '#f3ece2'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    write('600 18px sans-serif', '#3b2f2a', title, 12, 26);
    write('13px sans-serif', '#7a6a5e', note, 12, 47);
    heads.forEach((h, i) => write('600 13px sans-serif', '#3b2f2a', h, LEFT + i * (size.width + GAP) + 4, TOP - 10));
    for (const [r, row] of rows.entries()) {
      const y = TOP + r * (size.height + GAP);
      write('600 15px sans-serif', '#3b2f2a', row.label, 12, y + size.height / 2);
      write('12px sans-serif', '#7a6a5e', row.note, 12, y + size.height / 2 + 18);
      for (const [i, cell] of row.cells.entries()) {
        const img = new Image(); img.src = cell; await img.decode();
        g.drawImage(img, LEFT + i * (size.width + GAP), y);
      }
    }
    return g.canvas.toDataURL('image/png');
  };
  document.title = 'ready';
</script></body></html>`;

// ── a tree served: the client at its repository path, its art at the asset route's, and the tools from this checkout ──
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary' };
const serveTree = async ({ read }) => {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).slice(1);
    if (path === 'sheet.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); return; }
    const body = path.startsWith('tools/') ? here(path) : read(path.startsWith('art/') ? `resources/${path.slice('art/'.length)}` : path);
    if (body === null) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
};

const chrome = findChrome();
if (chrome === null) { console.error('no Chromium found: pass --chrome <path> or set $CHROME'); process.exit(1); }

/** What `draw` answers of a page on `tree`. */
const onTree = async (tree, draw) => {
  const server = await serveTree(tree);
  const b = await browser(chrome, 1200, 800, 'ready');
  try {
    await b.load(`http://127.0.0.1:${server.address().port}/sheet.html`);
    return await draw((fn, ...args) => b.evaluate(`window.${fn}(...${JSON.stringify(args)})`));
  } finally { b.close(); server.close(); }
};

const CELL = { width: 560, height: 420 };
const CLOSE = { width: 720, height: 540 };
const PHASES = ['day', 'night'];
/** Bodies from narrow to wide, as the chair is fitted round them. */
const BUILDS = ['radish', 'fox', 'owl', 'pumpkin'];

try {
  const drawn = new Map();
  for (const tree of closeRows) {
    drawn.set(tree.id, await onTree(tree, async (call) => {
      const cells = { close: await call('close', CLOSE) };
      if (!rows.includes(tree)) return cells;
      for (const theme of THEMES) for (const phase of PHASES) {
        cells[`${theme}-${phase}`] = await call('desk', CELL, theme, phase);
        cells[`lounge-${theme}-${phase}`] = await call('lounge', CELL, theme, phase);
        cells[`pieces-${theme}-${phase}`] = await call('pieces', CELL, theme, phase);
      }
      cells.fitted = await call('fitted', CELL, BUILDS);
      return cells;
    }));
  }
  const row = (key, from = 0, to = undefined) => (tree) => ({ label: tree.label, note: tree.note, cells: drawn.get(tree.id)[key].slice(from, to) });
  const sheets = THEMES.flatMap((theme) => PHASES.map((phase) => [`furniture-${theme}-${phase}.png`, CELL, `The desk, its chair, its monitor and its lamp — the ${theme} theme, ${phase}`,
    'Each view framed on the desk, so the pieces stand larger than on a whole floor.', ['from the front, at the floor\'s home tilt', 'close, from the room\'s side', 'from the sitter\'s side'], rows.map(row(`${theme}-${phase}`))]));
  sheets.push(...THEMES.flatMap((theme) => PHASES.map((phase) => [`lounge-${theme}-${phase}.png`, CELL, `A couch at each length, the armchair, the cushion and the standing lamp — the ${theme} theme, ${phase}`,
    'Couches of one to four places; two interns on the longest.', ['from the front, at the floor\'s home tilt', 'close, from one side', 'the armchair, the cushion and the standing lamp'], rows.map(row(`lounge-${theme}-${phase}`, 0, 3))])));
  sheets.push(...THEMES.flatMap((theme) => PHASES.map((phase) => [`lamp-low-${theme}-${phase}.png`, CELL, `The lamps from the floor camera's lowest tilt — the ${theme} theme, ${phase}`,
    'The eye stands below each shade.', ['the standing lamp', 'the desk lamp, from the sitter\'s side'], rows.map(row(`lounge-${theme}-${phase}`, 3))])));
  sheets.push(...THEMES.flatMap((theme) => PHASES.map((phase) => [`snack-${theme}-${phase}.png`, CELL, `The tall snack table — the ${theme} theme, ${phase}`,
    'The close views stand nearer than the floor\'s camera goes.', ['from the front, at the floor\'s home tilt', 'its carafe or teapot, close', 'from above', 'from a low tilt', 'its back cup, close', 'from a low tilt'], rows.map(row(`pieces-${theme}-${phase}`, 0, 6))])));
  sheets.push(...PHASES.map((phase) => [`pet-${phase}.png`, CELL, `The pet's bed — ${phase}`, 'The house theme draws it on every floor.',
    ['lying, from the front', 'from behind', 'sitting up, from the front', 'from behind'], rows.map(row(`pieces-${HOUSE_THEME}-${phase}`, 6))]));
  const fits = rows.map((tree) => drawn.get(tree.id).fitted);
  sheets.push(['furniture-chair-fit.png', CELL, 'The chair fitted round bodies of different build — the studio theme, day', 'Each column names the width of its chair, in world units.',
    fits[0].map(({ label, w }) => `${label} — chair ${w.toFixed(2)} wide`), rows.map((tree, k) => ({ label: tree.label, note: tree.note, cells: fits[k].map((f) => f.picture) }))]);
  sheets.push(['furniture-edge-close.png', CLOSE, 'The edge line close — the studio theme, day', 'The chair stands empty and drawn back from its desk.',
    ['a corner of the chair\'s cushion', 'the desk\'s long edge, on the room\'s side', 'a couch\'s end, from above', 'a couch\'s end, from the side'], closeRows.map(row('close', 0, 4))]);
  sheets.push(['monitor-lamp-close.png', CLOSE, 'The edge line close, the monitor and the lamps — the studio theme, day', 'The desk stands empty.',
    ['the monitor\'s corner, from the room\'s side', 'its screen, from the sitter\'s side', 'the desk lamp', 'the standing lamp\'s shade'], closeRows.map(row('close', 4))]);

  mkdirSync(out, { recursive: true });
  await onTree(TODAY, async (call) => {
    for (const [file, ...args] of sheets) {
      writeFileSync(join(out, file), Buffer.from((await call('sheet', ...args)).split(',')[1], 'base64'));
      console.log(join(out, file));
    }
  });
  if (!rows.includes(NEW)) console.log(`no "new" row: ${ART.join(' and ')} are as ${base.slice(0, 8)} has it`);
  if (!closeRows.includes(MARKED)) console.log(`no "today, lines as marked here" row: ${INK} is as ${base.slice(0, 8)} has it`);
} catch (e) {
  console.error(`FAIL — ${e.message.split('\n')[0]}`);
  process.exit(1);
}
