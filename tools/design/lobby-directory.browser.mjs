#!/usr/bin/env node
// THE LOBBY's DIRECTORY, ITS BUILDING LINE AND ITS NOTICES — WHERE THEY STAND, HOW TALL, THEIR TEXT'S SIZE, LINES, TOUCH AND CONTRAST —
// MEASURED ON A RENDER. The contract this holds is `docs/design/FLOOR.md` § 4.1's directory claims; this header states only
// what this tool checks and how. Node, no dependencies, no network beyond 127.0.0.1 — but a real browser, because where a
// column stands, the size a glyph is drawn at under two nested transforms, where a box lands under the camera, whether a
// line is cut, what `touch-action` an element computes and what a glyph stands on are each a composition only a renderer
// produces.
//
//   node tools/design/lobby-directory.browser.mjs              # judge the shipped lobby modules, sheet and markup
//   node tools/design/lobby-directory.browser.mjs --selftest   # …and see each check red on its own planted defect
//   node tools/design/lobby-directory.browser.mjs --shots <dir>   # …and save each run's whole page for a reader
//   node tools/design/lobby-directory.browser.mjs --chrome <path>   # or $CHROME
//
// ⛔ THE PAGE IS NOT THE SERVED ONE, BUT ITS LAYOUT-RELEVANT SHAPE IS THE SHIPPED MARKUP'S: it links the served sheet
// (`server/public/css/mezzanine.css`, the shipped bytes) and carries `.lobby-columns` as `resources/views/dashboard.blade.php`
// declares it — read out of that file on every run, its Blade comments and includes dropped, `data-home="flow"` and all —
// inside `<main><section class="lobby">`, and draws it with the shipped modules as `lobby/main.js` does. The plaques and the
// building line are the model's over a fixture's snapshot (`fx-lobby.json`'s `lobby_attention`, read from disk); the long
// directory is the same installs repeated under new keys; and a run with `line: 'full'` holds an agent of every state, one
// the page does not know and a disagreement, which is the most the line can say.
//
// ⛔ WHAT IS RENDERED — every run `RUNS` names: BOARD runs (two columns, the line on the board), BESIDE runs (two columns, the
// line above the room because the board is too small to read), STACKED runs (one column) and UN-DRAWN runs, before any room is
// drawn — one with script execution disabled before the module runs at all, one after a fetch that answers no snapshot. And
// one TRANSITION run (`TRANSITION`): resizes across both bounds and a change of the root font size.
//
// ⛔ WHAT IS MEASURED — per run, the checks that apply to its kind:
//   **columns** (drawn runs) — from 900 px the directory stands right of the room, its top level with the room's column, at
//   least 340 px wide; under it the page holds the building line, the room and the plaques in that order, each the full width.
//   **flow** (drawn runs) — a plaque for every floor the model composed, no ancestor of the list holding more than it shows
//   under an overflow that is not `visible`, and the page scrolled to its end showing the last plaque.
//   **size** (every run) — every text of the directory is at the page's `1rem`; every text of the line at its own size times
//   the text share this tool derives on its own from the surface it measures (`owedShare()`), which is 1 off the board.
//   **board** (board runs) — the line carries `data-home="board"`, is in the camera's layer, and its box stands on the board's
//   inner rectangle under the camera (the scene rect through the camera's transform, to a px), its face filling its box.
//   **dock** (beside and stacked runs) — the line carries `data-home="dock"`, stands above the room, and is not counter-scaled.
//   **touch** (every run) — the COMPUTED `touch-action` of the surface, `none` with the line on the board; and of the surface
//   otherwise and of the list always, neither `none` nor `pan-y` (each refused by name) and allowing the browser's pinch-zoom.
//   Synthetic pointers bypass `touch-action`, so this reads the property, never a finger.
//   **notices** (drawn runs) — six notes stand where this tool derives on its own that they must (`owedNotices()`): on the
//   notice board's rectangle under the camera, their text at its share, all inside the face; or under the room and unscaled. A
//   note is cut only on the board, and only in the run whose names are the longest an agent and a floor may have.
//   **tap** (drawn runs) — every plaque link's box is at least 24 × 24 CSS px (WCAG 2.2 SC 2.5.8).
//   **undrawn** (un-drawn runs) — the line carries `data-home="flow"` — with script disabled, from the markup alone — and the
//   placeholders' text meets the contrast check on the page's own ground.
//   **transition** (the transition run) — after each step, the line's `data-home`, the surface's computed `touch-action` and
//   whether the line's face is counter-scaled are the step's owed home's.
//   **clip** (every run) — no element of the line or the directory hides part of what it holds: none is wider than its box
//   under an overflow that is not `visible`, none taller under one that only hides, and the line's face holds all its lines.
//   **contrast** (every run) — each render is captured twice, as drawn and with the text transparent; a pixel that differs is
//   a GLYPH pixel, the second capture is what it stands on, and its WCAG 2.1 ratio (SC 1.4.3) against that pixel and a ring
//   of pixels 1 and 2 px out from it — kept inside the text's own line box and the window — must reach `MIN_RATIO`. What
//   stands below the window's edge is not in the capture.
//
// ⛔ NO BROWSER IS A FAILURE, NEVER A SKIP, AND IT IS NOT WIRED IN CI (`.github/workflows/design-doc-verifiers.yml`
// names the browser tools and why). Run by hand.
//
// ⛔ THE SELFTEST PLANTS AT LEAST ONE DEFECT PER CHECK AND REQUIRES EACH TO RED ON ITS OWN — `PLANTS`, each an edit to
// what is SERVED (a module, the sheet or the markup). Each check's predicate is also run against the shipped render, a
// no-op plant, and must NOT catch there.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, findChrome } from './headless-chromium.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const JS_ROOT = join(HERE, '..', '..', 'server', 'public', 'js');
const CSS = join(JS_ROOT, '..', 'css', 'mezzanine.css');
const BLADE = join(HERE, '..', '..', 'server', 'resources', 'views', 'dashboard.blade.php');
const FIXTURE = join(HERE, '..', '..', 'server', 'tests', 'Feature', 'Floor', 'fixtures', 'fx-lobby.json');

/** WCAG 2.1 SC 1.4.3's figure for normal text. */
const MIN_RATIO = 4.5;

/** WCAG 2.2 SC 2.5.8's least target, in CSS px — § 4.1 declares it for a plaque's link. */
const TAP_PX = 24;

/**
 * The planted defects, at least one per check — the header's SELFTEST paragraph. Each is one edit or several, to a file
 * under `server/public/` (`file`) or to the Blade page (`file: ['blade']`); a plant whose name is not its check's names
 * the check it plants for in `check`.
 */
const js = (anchor, replacement) => [{ file: ['js', 'lobby', 'directory.js'], anchor, replacement }];
const css = (anchor, replacement) => [{ file: ['css', 'mezzanine.css'], anchor, replacement }];
const PLANTS = {
  contrast: { edits: css('    --lobby-plaque-ink: #3b2f2a;', '    --lobby-plaque-ink: #e9dccd;') },
  "contrast (the board's words on the bare board)": { check: 'contrast', edits: css('    background: var(--lobby-sign);\n    color: var(--ink);', '    color: var(--ink);') },
  size: { edits: js('            transform: drawn ? `scale(var(--lobby-scale, 1)) scale(${text})` : \'\',', "            transform: '',") },
  'size (the text never shrunk on a small board)': { check: 'size', edits: js('onBoard ? boardText(surface, rem, scene, board) : null', 'onBoard ? 1 : null') },
  board: { edits: js('            left: drawn ? `${rect.x}px` : \'\',', '            left: drawn ? `${rect.x + 60}px` : \'\',') },
  "board (the floor raised to the page's own size)": { check: 'board', edits: js('export const TEXT_FLOOR = 0.6;', 'export const TEXT_FLOOR = 1;') },
  'dock (the floor set to nothing)': { check: 'dock', edits: js('export const TEXT_FLOOR = 0.6;', 'export const TEXT_FLOOR = 0;') },
  'dock (one column never asked)': { check: 'dock', edits: js('return !beside || ', 'return ') },
  'columns (one column at every width)': { check: 'columns', edits: css('@media (min-width: 900px) {\n    .lobby-columns {', '@media (min-width: 9000px) {\n    .lobby-columns {') },
  'columns (the plaques before the room)': { check: 'columns', edits: css('.lobby-columns {\n    display: grid;', '.lobby-directory {\n    order: -1;\n}\n\n.lobby-columns {\n    display: grid;') },
  'flow (the directory no taller than the window)': { check: 'flow', edits: css('.lobby .lobby-plaques {', '.lobby .lobby-plaques {\n    max-height: 60vh;\n    overflow-y: auto;') },
  'flow (a floor left out)': { check: 'flow', edits: js('...summary.floors.map((plaque, i) =>', '...summary.floors.slice(0, 11).map((plaque, i) =>') },
  'touch (touch-action: none on the list)': { check: 'touch', edits: css('.lobby .lobby-plaques {', '.lobby .lobby-plaques {\n    touch-action: none;') },
  'touch (pan-y on the surface off the board)': { check: 'touch', edits: js("anyOnBoard ? 'none' : 'auto'", "anyOnBoard ? 'none' : 'pan-y'") },
  "touch (the board's surface left to the browser)": { check: 'touch', edits: js("anyOnBoard ? 'none' : 'auto'", "'auto'") },
  'notices (held to the line\'s bound)': { check: 'notices', edits: js('NOTICE_FACE = Object.freeze({ w: 16, h: 28 })', 'NOTICE_FACE = BOARD_FACE') },
  'notices (six long notes taller than the board)': { check: 'notices', edits: css('    -webkit-line-clamp: 3;\n    overflow: hidden;', '    overflow: visible;') },
  'notices (cut at two lines)': { check: 'notices', edits: css('    -webkit-line-clamp: 3;', '    -webkit-line-clamp: 2;') },
  'notices (the last 24 hours cut at three lines)': { check: 'notices', edits: css('    -webkit-line-clamp: 4;', '    -webkit-line-clamp: 3;') },
  "tap (a link's minimum height removed)": { check: 'tap', edits: css('    min-width: 24px;\n    min-height: 24px;\n', '    min-width: 24px;\n    font-size: 14px;\n') },
  'undrawn (the placeholders in the plaque\'s ink)': { check: 'undrawn', edits: css('.lobby .lobby-directory {', '.lobby .lobby-directory {\n    color: var(--lobby-plaque-ink);') },
  'undrawn (the markup\'s data-home="flow" removed)': { check: 'undrawn', edits: [{ file: ['blade'], anchor: '<div id="lobby-line" data-home="flow">', replacement: '<div id="lobby-line">' }] },
  'transition (the ResizeObserver on the 1rem probe removed)': { check: 'transition', edits: js('    new win.ResizeObserver(() => place()).observe(probe);\n', '') },
  "transition (the entry's surface rewrite skipped)": { check: 'transition', edits: js("        building.style.touchAction = anyOnBoard ? 'none' : 'auto';\n", '') },
  clip: { edits: css('.lobby .lobby-plaque-row {\n    display: flex;\n    flex-wrap: wrap;', '.lobby .lobby-plaque-row {\n    white-space: nowrap;\n    text-overflow: ellipsis;\n    display: flex;') },
  "clip (the line's words too large for the board)": { check: 'clip', edits: css('    font-size: 1.5rem;\n    line-height: 1.15;', '    font-size: 5rem;\n    line-height: 1.15;') },
};

/** A file's text with every edit of `plant` that names it applied — each anchor required, or the plant would plant nothing. */
function planted(text, plant, file) {
  let out = text;
  for (const edit of plant?.edits ?? []) {
    if (edit.file.join('/') !== file.join('/')) continue;
    if (!out.includes(edit.anchor)) throw new Error(`the planted defect's anchor is gone from ${file.join('/')} — the selftest would plant nothing`);
    out = out.replace(edit.anchor, edit.replacement);
  }
  return out;
}

/** The snapshot and the layout the plaques are the model's over — `lobby_attention`'s, from disk; `full`, the fullest building line. */
function data(floors, full) {
  const run = JSON.parse(readFileSync(FIXTURE, 'utf8')).runs.lobby_attention;
  const snapshot = run.http['/api/fleet/snapshot'][0].body;
  const layout = run.http['/api/building'][0].body.layout.floors;

  if (full) {
    const [install] = snapshot.installs;
    const states = ['working', 'idle', 'blocked', 'stalled', 'unknown', 'catching_up', 'stale', 'offline', 'disabled', 'napping'];
    const seats = Array.from({ length: 20 }, (_, i) => ({ ...install.seats[0], seat_id: `agent-${i}`, render_state: states[i % states.length] }));

    return { snapshot: { ...snapshot, fleet: { ...snapshot.fleet, seats_total: 22, seats_live: 18 }, installs: [{ ...install, seats }] }, layout, now: Date.parse(snapshot.server_time) + 1000, needing: 4, held: 20 };
  }

  const installs = [...snapshot.installs];

  // The long directory: the fixture's installs repeated under new keys until it holds `floors` floors, each placed on a
  // floor of its own by name — a room no floor places is on the one Unassigned floor (card#13117).
  const placed = [...layout];

  for (let i = 0; installs.length < floors + 1; i += 1) {
    const src = snapshot.installs[i % snapshot.installs.length];
    const id = `${src.install_id}-${String(i).padStart(2, '0')}`;

    installs.push({ ...src, install_id: id, seats: src.seats.map((s) => ({ ...s, install_id: id })) });
    placed.push({ floor: id, name: id, aliases: [], rooms: [{ install: id, form: 'open' }] });
  }

  return { snapshot: { ...snapshot, installs: floors <= 3 ? snapshot.installs : installs }, layout: floors <= 3 ? layout : placed, now: Date.parse(snapshot.server_time) + 1000 };
}

/** The lobby's two columns, as the Blade page declares them — its comments and includes dropped — under `plant`. */
function markup(plant) {
  const blade = planted(readFileSync(BLADE, 'utf8'), plant, ['blade']).replace(/\{\{--[\s\S]*?--\}\}/g, '').replace(/^\s*@include\(.*$/gm, '');
  const from = blade.indexOf('<div class="lobby-columns">');
  const to = blade.indexOf('<details class="floor-section">');
  if (from < 0 || to < from) throw new Error('dashboard.blade.php no longer holds `.lobby-columns` before the event log — the page this tool draws would be a guess');
  return blade.slice(from, to);
}

// The module the page runs — `lobby/main.js`'s drawing, step for step, over the shipped modules.
const SCRIPT = `
import { lobbyScene, surfaceStyle } from './js/lobby/building-scene.js';
import { roomDrawing } from './js/lobby/building-paint.js';
import { chipSpans, dockingEntry, renderDirectory, showDirectory } from './js/lobby/directory.js';
import { renderNoticeBoard } from './js/lobby/notice-board.js';
import { headlines } from './js/lobby/headlines.js';
import { discrepancyNotice, lobbyModel, needPersonLine } from './js/lobby/lobby-model.js';
import { createCamera, frameOn, zoomStep } from './js/wire/camera.js';
window.__ran = true;
const q = new URLSearchParams(location.search);
const scene = lobbyScene();
const el = (id) => document.getElementById(id);
const say = (id, text) => { el(id).textContent = text ?? ''; el(id).hidden = (text ?? null) === null; };
const building = el('lobby-building');
const layer = el('lobby-room');
const dock = dockingEntry(window, document, { building, layer, line: el('lobby-line'), notices: el('lobby-board'), scene });
const answer = await (await fetch('/data.json?' + q)).json();
if (answer.snapshot === null) {
  // A fetch that answers no snapshot: no room is drawn, and the placeholders stand where the markup put them.
  Object.assign(building.style, surfaceStyle(null));
  dock.place(false);
} else {
  const { snapshot, layout, now, needing = 2, held = null } = answer;
  const summary = lobbyModel(snapshot, layout, null, now);
  renderDirectory(document, el('lobby-floors'), summary);
  window.__floors = summary.floors.length;
  say('lobby-counts', summary.building_line.counts);
  say('lobby-needing', needPersonLine({ picture: 'live', needing: Array(needing).fill(null) }));
  el('lobby-chips').replaceChildren(...chipSpans(document, summary.building_line.chips));
  el('lobby-chips').hidden = false;
  say('lobby-reporting', summary.building_line.reporting);
  say('lobby-stamp', summary.stamp);
  // One agent and one floor that give the board its fullest six notes, under ordinary names or the longest there may be.
  const long = q.get('names') === 'long';
  const seat = { install_id: 'noted', seat_id: long ? 'quartermaster-'.repeat(4).slice(0, 48) : 'mezzanine-solo', link_state: 'live', blocked_since: snapshot.server_time,
    render_state: 'working', subagents_open: 12, context: { used_pct: 91.2 }, longest_open_call: { tool_name: 'Bash', started_received_at: new Date(now - 760000).toISOString() } };
  const floor = { name: long ? 'The Observatory Reading Room And '.repeat(2).slice(0, 64) : 'The Greenhouse', rooms: [{ install_id: 'noted' }] };
  renderNoticeBoard(document, el('lobby-notices'), headlines([seat, { ...seat, seat_id: seat.seat_id.slice(0, -1) + 'z', render_state: 'blocked', context: null, longest_open_call: null }], [floor], now, { since_ms: now, turns: 127, arrived: 12, left: 11 },
    { window_hours: 24, turns_finished: { total: 1204, most: { seat_id: seat.seat_id, turns: 187 } }, requests_answered: { total: 24, longest_open_ms: 40080000 } }));
  say('lobby-discrepancy', held === null ? null : discrepancyNotice(held, snapshot.fleet.seats_total));
  Object.assign(building.style, surfaceStyle(scene));
  Object.assign(layer.style, { position: 'relative', width: scene.extent.w + 'px', height: scene.extent.h + 'px', transformOrigin: '0 0' });
  layer.setAttribute('data-drawn', '');
  layer.prepend(roomDrawing(document, () => {}).art);
  dock.place(true);
  let cam = frameOn(createCamera({ width: building.clientWidth, height: building.clientHeight }), scene.extent);
  if (q.get('camera') === 'zoom') cam = zoomStep(cam, 2);
  layer.style.transform = 'scale(' + cam.zoom + ') translate(' + (-cam.x) + 'px, ' + (-cam.y) + 'px)';
  showDirectory(layer, cam);
  window.__camera = cam;
}
document.title = 'drawn';
`;

/** The page: the shipped sheet, the shipped markup and the module; with no script, the title the loader waits on is the markup's. */
const page = (plant, noscript) => `<!doctype html><html><head><meta charset="utf-8">${noscript ? '<title>drawn</title>' : ''}<link rel="stylesheet" href="/css/mezzanine.css"></head><body><main><section id="lobby" class="lobby">
${markup(plant)}</section></main>
<script type="module">${SCRIPT}</script></body></html>`;

/** Serves the page, its data, the (shipped or planted) module tree and sheet on 127.0.0.1. */
function serve(plant) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = decodeURIComponent(url.pathname);
    if (path === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(plant, url.searchParams.get('mode') === 'noscript')); return; }
    if (path === '/data.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(url.searchParams.get('mode') === 'nosnapshot' ? { snapshot: null } : data(Number(url.searchParams.get('floors')), url.searchParams.get('line') === 'full')));
      return;
    }
    const file = path === '/css/mezzanine.css' ? CSS : path.startsWith('/js/') ? normalize(join(JS_ROOT, path.slice(4))) : null;
    if (file === null || !file.startsWith(join(JS_ROOT, '..')) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    const rel = file.slice(join(JS_ROOT, '..').length + 1).split(/[\\/]/);
    const body = planted(readFileSync(file, 'utf8'), plant, rel);
    res.writeHead(200, { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript' });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// In the page: every text-bearing element of the line and the directory with its on-screen font size and colour; the columns;
// the line's box, its home and the board's expected screen rect; every ancestor of the plaques' list that holds more than it
// shows; the computed touch-action a finger meets; and every plaque link's box.
const READ = `(() => {
  const rect = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height });
  const cam = window.__camera ?? null;
  const building = document.getElementById('lobby-building');
  const layer = document.getElementById('lobby-room');
  const surface = building.getBoundingClientRect();
  const box = document.getElementById('lobby-line');
  const face = box.firstElementChild;
  const note = document.getElementById('lobby-board');
  const noteFace = note.firstElementChild;
  const directory = document.querySelector('.lobby-directory');
  const list = document.getElementById('lobby-floors');
  const texts = [];
  const scale = face.getBoundingClientRect().width / face.offsetWidth;
  // Each TEXT NODE on its own — its own rects (a range's), in its parent's colour — so a link's numeral, a span of its
  // own in another ink, is never measured in the link's.
  for (const root of [face, noteFace, directory]) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
      if (n.textContent.trim() === '' || n.parentElement.closest('[hidden]') !== null) continue;
      const cs = getComputedStyle(n.parentElement);
      const range = document.createRange();
      range.selectNodeContents(n);
      // Every ancestor that clips its overflow clips the line too: a glyph past the edge shows nothing there.
      const clip = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
      for (let a = n.parentElement; a !== null && a !== document.body; a = a.parentElement) {
        const ac = getComputedStyle(a);
        if (ac.overflowX === 'visible' && ac.overflowY === 'visible') continue;
        const ar = a.getBoundingClientRect();
        clip.left = Math.max(clip.left, ar.left); clip.top = Math.max(clip.top, ar.top);
        clip.right = Math.min(clip.right, ar.right); clip.bottom = Math.min(clip.bottom, ar.bottom);
      }
      const line = root === face;
      texts.push({ line, note: root === noteFace, text: n.textContent.trim().slice(0, 60), px: parseFloat(cs.fontSize) * (line ? scale : root === noteFace ? noteFace.getBoundingClientRect().width / noteFace.offsetWidth : 1), rem: n.parentElement.id === 'lobby-counts' && box.getAttribute('data-home') === 'board' ? 1.5 : 1, color: cs.color,
        rects: [...range.getClientRects()].map((r) => ({ l: Math.ceil(Math.max(r.left, clip.left)), t: Math.ceil(Math.max(r.top, clip.top)), r: Math.floor(Math.min(r.right, clip.right)), b: Math.floor(Math.min(r.bottom, clip.bottom)) })).filter((r) => r.r > r.l && r.b > r.t) });
    }
  }
  const board = { x: 308, y: 214, w: 488, h: 308 };
  const expected = cam === null ? null : { l: surface.left + (board.x - cam.x) * cam.zoom, t: surface.top + (board.y - cam.y) * cam.zoom, w: board.w * cam.zoom, h: board.h * cam.zoom };
  const held = [];
  for (let a = list; a !== document.documentElement; a = a.parentElement) {
    if (getComputedStyle(a).overflowY !== 'visible' && a.scrollHeight > a.clientHeight + 1) held.push((a.id || a.className || a.tagName) + ' ' + a.scrollHeight + '/' + a.clientHeight);
  }
  // Every element of the line or the directory that hides part of what it holds: wider than its box under an overflow that
  // is not \`visible\`, or taller under one that only hides. The line's box clips its face, so the face is held to its own height.
  const cut = [];
  for (const e of [box, face, ...face.querySelectorAll('*'), directory, ...directory.querySelectorAll('*')]) {
    const cs = getComputedStyle(e);
    const wide = cs.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1;
    const tall = (cs.overflowY === 'hidden' || cs.overflowY === 'clip' || e === face) && e.scrollHeight > e.clientHeight + 1;
    if (e !== box && (wide || tall)) cut.push({ el: e.id ? '#' + e.id : (e.className || e.tagName), text: e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 70), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight });
  }
  const items = [...note.querySelectorAll('li')];
  const at = { x: 1196, y: 181, w: 234, h: 410 };
  const notices = { home: note.getAttribute('data-home'), inLayer: note.parentElement === layer, box: rect(note.getBoundingClientRect()), face: rect(noteFace.getBoundingClientRect()),
    expected: cam === null ? null : { l: surface.left + (at.x - cam.x) * cam.zoom, t: surface.top + (at.y - cam.y) * cam.zoom, w: at.w * cam.zoom, h: at.h * cam.zoom },
    px: items.map((li) => parseFloat(getComputedStyle(li).fontSize) * noteFace.getBoundingClientRect().width / noteFace.offsetWidth),
    count: items.length, over: noteFace.scrollHeight - noteFace.clientHeight, last: items.at(-1)?.getBoundingClientRect().bottom ?? null,
    cut: items.filter((li) => li.scrollHeight > li.clientHeight + 1).map((li) => li.textContent) };
  const ta = (e) => getComputedStyle(e).touchAction;
  const read = { notices, texts, box: rect(box.getBoundingClientRect()), face: rect(face.getBoundingClientRect()), expected, held, cut,
    directory: rect(directory.getBoundingClientRect()), column: rect(building.parentElement.getBoundingClientRect()), columns: rect(document.querySelector('.lobby-columns').getBoundingClientRect()),
    plaques: list.querySelectorAll('.lobby-plaque').length, floors: window.__floors ?? null,
    surface: rect(surface), viewport: { l: 0, t: 0, r: innerWidth, b: innerHeight },
    ran: window.__ran === true,
    home: box.getAttribute('data-home'),
    inLayer: box.parentElement === layer,
    scaled: getComputedStyle(face).transform !== 'none',
    touch: { list: ta(list), surface: ta(building) },
    links: [...list.querySelectorAll('.lobby-plaque-name')].map((a) => rect(a.getBoundingClientRect())) };
  window.scrollTo(0, document.documentElement.scrollHeight);
  read.reachedPage = (list.lastElementChild?.getBoundingClientRect().bottom ?? Infinity) <= innerHeight + 1;
  window.scrollTo(0, 0);
  return read;
})()`;

// What a glyph stands on: every text made transparent, its decoration killed in both captures alike.
const KILL_DECORATION = `(() => { const s = document.createElement('style'); s.textContent = '.lobby-columns a{text-decoration:none!important}'; document.head.append(s); return true; })()`;
const HIDE_TEXT = `(() => { const s = document.createElement('style'); s.textContent = '.lobby-columns :is(#lobby-line, #lobby-board, .lobby-directory) *{color:transparent!important;-webkit-text-fill-color:transparent!important}'; document.head.append(s); return true; })()`;

// In the page: decode both captures and read the ratio at every glyph pixel and a ring of 1 and 2 px around it.
const MEASURE = (a, b, spans, area) => `(async () => {
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const [ia, ib] = await Promise.all([load(${JSON.stringify(a)}), load(${JSON.stringify(b)})]);
  const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height); };
  const A = px(ia), B = px(ib), W = A.width, H = A.height;
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const bgAt = (x, y) => { const i = (y * W + x) * 4; return L(B.data[i], B.data[i + 1], B.data[i + 2]); };
  const RING = []; for (const r of [1, 2]) for (let k = 0; k < 8; k += 1) RING.push([Math.round(r * Math.cos(k * Math.PI / 4)), Math.round(r * Math.sin(k * Math.PI / 4))]);
  const surf = ${JSON.stringify(area)};
  const ratios = []; const under = [];
  for (const span of ${JSON.stringify(spans)}) {
    const [r, g, b] = span.color.match(/\\d+(\\.\\d+)?/g).map(Number);
    const fg = L(r, g, b);
    for (const rect of span.rects) {
      for (let y = Math.max(0, rect.t) + 1; y < Math.min(H, rect.b) - 1; y += 1) {
        for (let x = Math.max(0, rect.l) + 1; x < Math.min(W, rect.r) - 1; x += 1) {
          if (y < surf.t + 2 || y > surf.b - 2 || x < surf.l + 2 || x > surf.r - 2) continue;
          const i = (y * W + x) * 4;
          if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) <= 24) continue;
          let worst = bgAt(x, y);
          // The ring stays inside the glyph's own line box: what the glyph stands on, never a chip's edge or the board.
          for (const [dx, dy] of RING) { const rx = x + dx, ry = y + dy; if (rx < rect.l || ry < rect.t || rx >= rect.r || ry >= rect.b) continue; const bg = bgAt(rx, ry); if (Math.abs(fg - bg) < Math.abs(fg - worst)) worst = bg; }
          const ratio = (Math.max(fg, worst) + 0.05) / (Math.min(fg, worst) + 0.05);
          ratios.push(ratio);
          if (ratio < ${MIN_RATIO} && under.length < 2000) under.push({ text: span.text, y, ratio: +ratio.toFixed(2) });
        }
      }
    }
  }
  ratios.sort((p, q) => p - q);
  return { glyphs: ratios.length, min: ratios[0] ?? null, under };
})()`;

/**
 * The runs: a viewport, a directory's length, a camera, the line's fill (or, for the un-drawn runs, a mode), and its KIND —
 * where the line and the directory must stand there, and so which checks apply. 1,280 × 690 and 1,366 × 657 are two real
 * laptops' PAGE viewports (a screen less the browser's bars); 899 and 900 are the two sides of the one-column bound.
 */
const RUNS = [
  ...[[2048, 1152], [1920, 1080], [1440, 900], [1400, 1000], [1366, 657], [1280, 690]]
    .flatMap(([w, h]) => [undefined, 'full'].map((line) => ({ kind: 'board', w, h, floors: 3, camera: 'fit', line }))),
  { kind: 'board', w: 1440, h: 900, floors: 3, camera: 'zoom' },
  { kind: 'board', w: 1440, h: 900, floors: 12, camera: 'fit' },
  ...[[1100, 700], [932, 430], [900, 700]].flatMap(([w, h]) => [3, 12].map((floors) => ({ kind: 'beside', w, h, floors, camera: 'fit' }))),
  ...[[899, 1000], [768, 1024], [430, 932], [390, 844], [360, 640]].flatMap(([w, h]) => [3, 12].map((floors) => ({ kind: 'stacked', w, h, floors, camera: 'fit' }))),
  // The notices' own bound, and the longest names on the board and off it.
  ...[[1690, 1000], [1650, 1000]].map(([w, h]) => ({ kind: 'board', w, h, floors: 3, camera: 'fit' })),
  { kind: 'board', w: 1920, h: 1080, floors: 3, camera: 'zoom', names: 'long' },
  ...[[1920, 1080], [1690, 1000], [1440, 900]].map(([w, h]) => ({ kind: 'board', w, h, floors: 3, camera: 'fit', names: 'long' })),
  { kind: 'beside', w: 900, h: 700, floors: 3, camera: 'fit', line: 'full' },
  { kind: 'stacked', w: 360, h: 640, floors: 3, camera: 'fit', line: 'full' },
  ...[[1440, 900], [390, 844]].flatMap(([w, h]) => ['noscript', 'nosnapshot'].map((mode) => ({ kind: 'undrawn', w, h, floors: 0, mode }))),
];

/**
 * THE TRANSITION RUN: loaded at a phone, each later step a resize of the window or a change of the root font size, each
 * with the home the line owes. The font size is changed at the desktop window, where a 40 px rem puts the board under the
 * floor — a change the browser fires no `resize` for, so only the entry's `1rem` probe can see it.
 */
const TRANSITION = [
  { act: 'load', w: 390, h: 844, owed: 'dock' },
  { act: 'resize', w: 1440, h: 900, owed: 'board' },
  { act: 'resize', w: 899, h: 1000, owed: 'dock' },
  { act: 'resize', w: 1440, h: 900, owed: 'board' },
  { act: 'resize', w: 1000, h: 700, owed: 'dock' },
  { act: 'resize', w: 1440, h: 900, owed: 'board' },
  { act: 'font', px: 40, owed: 'dock' },
];

/** Off the board: neither `none` nor `pan-y`, and the browser's pinch-zoom allowed. */
const offBoardTouch = (v) => v !== 'none' && !v.includes('pan-y') && (v === 'auto' || v === 'manipulation' || v.includes('pinch-zoom'));

/**
 * § 12's *Board dock width*, derived here from its own figures and the surface the page measured: the share of the page's
 * `1rem` the board's text reads at — `1` where the board's face at the room's fit (the room 1,440 × 772, the face 488 × 308
 * scene px) holds 24 × 15 em at a 16 px rem, the share at which it does otherwise. The camera's zoom never enters it.
 */
const owedShare = (surface) => {
  const zoom = Math.min(surface.w / 1440, surface.h / 772);
  return Math.min(1, (488 * zoom) / (24 * 16), (308 * zoom) / (15 * 16));
};

/** The notices' share on the same terms, from § 12's *Notice board dock width*: 234 × 410 scene px over 16 × 28 em; `null` where they dock. */
const owedNotices = (run, surface) => {
  const zoom = Math.min(surface.w / 1440, surface.h / 772);
  const share = Math.min(1, (234 * zoom) / (16 * 16), (410 * zoom) / (28 * 16));
  return run.w >= 900 && share >= 0.6 ? share : null;
};

const near = (x, y) => Math.abs(x - y) <= 1;

/** Where the directory stands: right of the room in two columns, under it and the line in one. */
function columnsWrong(run, r) {
  if (run.w >= 900) {
    return r.directory.l >= r.column.r && near(r.directory.t, r.column.t) && r.directory.w >= 339.5 ? []
      : [`the directory ${JSON.stringify(r.directory)} is not beside the room's column ${JSON.stringify(r.column)}, at least 340 px wide`];
  }
  return r.box.b <= r.surface.t && r.surface.b <= r.directory.t && near(r.directory.w, r.columns.w) && near(r.surface.w, r.columns.w) ? []
    : [`the line (to ${r.box.b}), the room (${r.surface.t} to ${r.surface.b}) and the directory (from ${r.directory.t}) are not one column in that order`];
}

const sameBox = (a, b) => near(a.l, b.l) && near(a.t, b.t) && near(a.w, b.w) && near(a.h, b.h);

/** The line on the board: its home, its box on the board's inner rectangle under the camera, its face filling the box. */
function boardWrong(r) {
  return [
    ...(r.home === 'board' && r.inLayer ? [] : [`the building line is ${r.home} (in the layer: ${r.inLayer}), not on the board`]),
    ...(r.expected !== null && sameBox(r.box, r.expected) && sameBox(r.face, r.box) ? [] : [`box ${JSON.stringify(r.box)} expected ${JSON.stringify(r.expected)}`]),
  ];
}

const countWrong = (n) => (n.count === 6 ? null : `${n.count} notes, not six`);

const cutWrong = (n, mayCut) => (n.cut.length > 0 && !mayCut ? `cut: ${n.cut.join(' | ')}` : null);

function textWrong(n, owed) {
  return n.px.every((px) => Math.abs(px - owed) <= 0.5) ? null : `text at ${n.px[0].toFixed(2)}px, owed ${owed.toFixed(2)}px`;
}

function underRoomWrong(n, surface) {
  return n.home === 'dock' && !n.inLayer && n.box.t >= surface.b ? null : `the notices are ${n.home}, not under the room`;
}

function onBoardWrong(n) {
  return n.home === 'board' && n.inLayer && sameBox(n.box, n.expected) && sameBox(n.face, n.box)
    ? null : `the notices are ${n.home} at ${JSON.stringify(n.box)}, owed ${JSON.stringify(n.expected)}`;
}

const overrunWrong = (n) => (n.over <= 1 && n.last <= n.box.b + 1 ? null : `the notes run ${n.over}px past the board's foot`);

/** The notices: on their board at their share with every note inside, or under the room; and cut nowhere but there, under the longest names. */
function noticesWrong(run, r) {
  const n = r.notices;
  const share = owedNotices(run, r.surface);
  return [
    countWrong(n),
    cutWrong(n, share !== null && run.names === 'long'),
    textWrong(n, 16 * (share ?? 1)),
    ...(share === null ? [underRoomWrong(n, r.surface)] : [onBoardWrong(n), overrunWrong(n)]),
  ].filter((wrong) => wrong !== null);
}

/** Every check that applies to a run of its kind, over what the page read. Each verdict is a list of what failed. */
function verdicts(run, r, contrastOk) {
  const out = {};
  const share = r.home === 'board' ? owedShare(r.surface) : 1;
  const owed = (t) => 16 * t.rem * (t.line ? share : 1);
  // A note's size is the notices check's.
  out.size = r.texts.filter((t) => !t.note).filter((t) => Math.abs(t.px - owed(t)) > 0.5).map((t) => `${t.text} ${t.px.toFixed(2)}px, owed ${owed(t).toFixed(2)}px`);
  out.clip = r.cut.map((c) => `${c.el} "${c.text}" ${c.sw}/${c.cw}w ${c.sh}/${c.ch}h`);
  out.contrast = contrastOk ? [] : ['under the ratio'];
  out.touch = [
    ...(run.kind === 'board' && r.touch.surface !== 'none' ? [`the surface is touch-action ${r.touch.surface} with the line on the board, not none`] : []),
    ...[['the list', r.touch.list], ...(run.kind === 'board' ? [] : [['the surface', r.touch.surface]])].filter(([, v]) => !offBoardTouch(v)).map(([what, v]) => `${what} is touch-action ${v} — it refuses the page's own scroll or pinch-zoom`),
  ];
  if (run.kind === 'undrawn') {
    out.undrawn = [
      ...(r.home === 'flow' && !r.inLayer ? [] : [`the building line is ${r.home} with no room drawn, not flow`]),
      ...(r.ran === (run.mode !== 'noscript') ? [] : [`the module ${r.ran ? 'ran' : 'did not run'} in the ${run.mode} run`]),
      ...(contrastOk ? [] : ['the placeholders\' text is under the ratio on the page\'s ground']),
    ];
    return out;
  }
  out.columns = columnsWrong(run, r);
  out.notices = noticesWrong(run, r);
  out.flow = [
    ...(r.plaques === r.floors && r.plaques >= run.floors ? [] : [`${r.plaques} plaques for ${r.floors} floors`]),
    ...r.held.map((what) => `${what}: an ancestor of the plaques holds more than it shows`),
    ...(r.reachedPage ? [] : ['the page scrolled to its end does not show the last plaque']),
  ];
  out.tap = r.links.length === 0 ? ['no plaque link was read'] : r.links.filter((l) => l.w < TAP_PX - 0.5 || l.h < TAP_PX - 0.5).map((l) => `a link ${l.w.toFixed(1)} × ${l.h.toFixed(1)} px`);
  if (run.kind === 'board') {
    out.board = boardWrong(r);
  } else {
    out.dock = [
      ...(r.home === 'dock' && !r.inLayer && r.box.b <= r.surface.t ? [] : [`the building line is ${r.home} (in the layer: ${r.inLayer}), not docked above the room`]),
      ...(r.scaled ? ['the docked line is counter-scaled'] : []),
    ];
  }
  return out;
}

/** Until the page's stylesheet has loaded and applied — its `<link>`'s sheet parsed and the document complete — or a throw. */
async function sheetApplied(b) {
  const ready = `(() => { const l = document.querySelector('link[rel="stylesheet"]'); try { return l !== null && l.sheet !== null && l.sheet.cssRules.length > 0 && document.readyState === 'complete'; } catch { return false; } })()`;
  for (let i = 0; i < 200; i += 1) {
    if (await b.evaluate(ready)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the page\'s stylesheet never applied');
}

/** Every run, measured; each result carries each check's verdict and `ok`. */
async function judge(chrome, plant) {
  const server = await serve(plant);
  const results = [];
  try {
    for (const run of RUNS) {
      const b = await browser(chrome, run.w, run.h);
      try {
        if (run.mode === 'noscript') await b.page('Emulation.setScriptExecutionDisabled', { value: true });
        await b.load(`http://127.0.0.1:${server.address().port}/index.html?floors=${run.floors}&camera=${run.camera ?? 'fit'}&line=${run.line ?? ''}&names=${run.names ?? ''}&mode=${run.mode ?? 'drawn'}`);
        // With no script, the title the loader waits on is the markup's, which parses before the stylesheet has applied:
        // the page is read only once its sheet is (card#12187 review N1 — read early, the text measured at the browser's
        // own sizes about one run in eight).
        if (run.mode === 'noscript') await sheetApplied(b);
        await b.evaluate(KILL_DECORATION);
        const r = await b.evaluate(READ);
        const drawn = await b.shot();
        // `--shots <dir>`: each run's whole page, saved for a reader to look at — nothing reads it back.
        if (shots !== null) {
          writeFileSync(join(shots, `lobby-${run.w}x${run.h}-${run.floors}-${run.camera ?? run.mode}${run.line ? `-${run.line}` : ''}${run.names ? `-${run.names}` : ''}.png`), Buffer.from((await fullPage(b, run.w)).split(',')[1], 'base64'));
        }
        // The tool's own measuring runs in the page: with the page's script judged as disabled, it is re-enabled now — the
        // module was skipped at parse and does not run again — so the image decodes the measure waits on can fire.
        if (run.mode === 'noscript') await b.page('Emulation.setScriptExecutionDisabled', { value: false });
        await b.evaluate(HIDE_TEXT);
        const bare = await b.shot();
        const m = await b.evaluate(MEASURE(drawn, bare, r.texts, r.viewport));
        const v = verdicts(run, r, m.under.length === 0);
        const measured = run.kind === 'undrawn'
          ? r.texts.length >= 3 && m.glyphs > 500
          : r.texts.length > 20 && m.glyphs > 2000;
        results.push({ run, v, under: m.under, measured, glyphs: m.glyphs, min: m.min, texts: r.texts.length, r,
          ok: measured && Object.values(v).every((f) => f.length === 0) });
      } finally {
        b.close();
      }
    }
    results.push(await transition(chrome, server));
  } finally {
    server.close();
  }
  return results;
}

/** The whole page as one capture, the window's width wide. */
async function fullPage(b, w) {
  const h = await b.evaluate('document.documentElement.scrollHeight');
  return `data:image/png;base64,${(await b.page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })).data}`;
}

/** The transition run: each step's act, then the line's home, the surface's touch-action and its face's counter-scale. */
async function transition(chrome, server) {
  const run = { kind: 'transition', w: TRANSITION[0].w, h: TRANSITION[0].h, floors: 3, camera: 'fit' };
  const b = await browser(chrome, run.w, run.h);
  const steps = [];
  try {
    const settle = () => b.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80))))');
    const state = () => b.evaluate(`(() => { const box = document.getElementById('lobby-line');
      return { home: box.getAttribute('data-home'), touch: getComputedStyle(document.getElementById('lobby-building')).touchAction,
        scaled: getComputedStyle(box.firstElementChild).transform !== 'none'}; })()`);
    for (const step of TRANSITION) {
      if (step.act === 'load') await b.load(`http://127.0.0.1:${server.address().port}/index.html?floors=3&camera=fit&mode=drawn`);
      if (step.act === 'resize') await b.page('Emulation.setDeviceMetricsOverride', { width: step.w, height: step.h, deviceScaleFactor: 1, mobile: false });
      if (step.act === 'font') await b.evaluate(`document.documentElement.style.fontSize = '${step.px}px'`);
      await settle();
      const s = await state();
      const board = step.owed === 'board';
      const wrong = [
        ...(s.home === step.owed ? [] : [`home ${s.home}`]),
        ...(s.touch === (board ? 'none' : 'auto') ? [] : [`surface touch-action ${s.touch}`]),
        ...(s.scaled === board ? [] : [`counter-scale ${s.scaled}`]),
      ];
      steps.push({ step, s, wrong });
    }
  } finally {
    b.close();
  }
  const v = { transition: steps.filter((x) => x.wrong.length > 0).map((x) => `after ${x.step.act} ${x.step.w ? `${x.step.w}x${x.step.h}` : `${x.step.px}px`} (owed ${x.step.owed}): ${x.wrong.join(', ')}`) };
  return { run, v, under: [], measured: steps.length === TRANSITION.length, steps, ok: steps.length === TRANSITION.length && v.transition.length === 0 };
}

const report = (x) => {
  if (x.run.kind === 'transition') {
    return `${x.ok ? 'PASS' : 'FAIL'}  transition ${x.steps.map((s) => `${s.step.act}${s.step.w ? ` ${s.step.w}x${s.step.h}` : ` ${s.step.px}px`}→${s.s.home}/${s.s.touch}`).join(' · ')}${x.v.transition.length ? `  wrong: ${JSON.stringify(x.v.transition)}` : ''}`;
  }
  const failing = Object.entries(x.v).filter(([, f]) => f.length > 0);
  return `${x.ok ? 'PASS' : 'FAIL'}  ${x.run.kind.padEnd(7)} ${x.run.w}x${x.run.h} ${String(x.run.floors).padStart(2)} floors ${`${x.run.camera ?? x.run.mode}${x.run.line ? `+${x.run.line}` : ''}`.padEnd(10)}  `
    + `${x.texts} texts at ${x.r.texts[0]?.px.toFixed(2)}px, ${x.glyphs} glyph px, min ${x.min?.toFixed(2)}:1; home ${x.r.home}, notices ${x.r.notices.home} at ${x.r.notices.px[0]?.toFixed(2)}px, touch ${x.r.touch.list}/${x.r.touch.surface}; `
    + `checks ${Object.keys(x.v).join(' ')}${x.measured ? '' : '  — NOT MEASURED'}`
    + `${failing.length ? `  failing: ${JSON.stringify(Object.fromEntries(failing.map(([k, f]) => [k, f.slice(0, 4)])))}` : ''}`
    + `${x.under.length ? `  under e.g. ${JSON.stringify(x.under.slice(0, 4))}` : ''}`;
};

const selftest = process.argv.includes('--selftest');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const chrome = findChrome();

if (chrome === null) {
  console.error('FAIL — no Chromium: pass --chrome <path>, set $CHROME, or install one under ~/.cache/ms-playwright. A missing browser is a failure, never a skip.');
  process.exit(1);
}

const shipped = await judge(chrome, null);
console.log('── the shipped lobby directory — columns, flow, size, board, dock, notices, touch, tap, undrawn, transition, clip, contrast');
for (const x of shipped) console.log(report(x));

let failed = shipped.some((x) => !x.ok);

if (selftest) {
  // What each control counts as caught: some run, measured, whose verdict for the check lists a failure. Each predicate is
  // also run against the SHIPPED results — a no-op plant — and must NOT catch there.
  const caught = (rs, check) => rs.some((x) => x.measured && (x.v[check] ?? []).length > 0);
  const bites = {
    contrast: (rs) => caught(rs, 'contrast'),
    size: (rs) => caught(rs, 'size'),
    columns: (rs) => caught(rs, 'columns'),
    board: (rs) => caught(rs, 'board'),
    dock: (rs) => caught(rs, 'dock'),
    flow: (rs) => caught(rs, 'flow'),
    notices: (rs) => caught(rs, 'notices'),
    touch: (rs) => caught(rs, 'touch'),
    tap: (rs) => caught(rs, 'tap'),
    undrawn: (rs) => caught(rs, 'undrawn'),
    transition: (rs) => caught(rs, 'transition'),
    clip: (rs) => caught(rs, 'clip'),
  };

  for (const check of Object.keys(bites)) {
    const vacuous = bites[check](shipped);
    const reached = shipped.some((x) => check in x.v);
    console.log(vacuous ? `CONTROL VACUOUS (${check}) — its predicate already holds on the shipped render` : !reached ? `CONTROL UNREACHED (${check}) — no run applies it` : `CONTROL NOT VACUOUS (${check})`);
    failed = failed || vacuous || !reached;
  }

  for (const [name, plant] of Object.entries(PLANTS)) {
    const check = plant.check ?? name;
    const xs = await judge(chrome, plant);
    console.log(`── CONTROL (${name}): must FAIL its ${check} check`);
    for (const x of xs.filter((y) => (y.v[check] ?? []).length > 0).slice(0, 3)) console.log(report(x));
    const bit = bites[check](xs);
    console.log(bit ? `CONTROL CAUGHT (${name})` : `CONTROL NOT CAUGHT (${name}) — the check cannot tell a correct render from this planted one`);
    failed = failed || !bit;
  }
}

console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
