#!/usr/bin/env node
// THE FLOOR PAGE's CHROME, MEASURED ON A RENDERED LAYOUT — card#11045 PR-A, `docs/design/FLOOR.md` § 4.2's
// page chrome. Node, no dependencies — but a real browser, because where a flex column puts the room and
// where the sections below it land are a composition only a renderer produces. It is not wired in CI
// (`tools/design/README.md` says why), so it is run by hand, like `lobby-directory.browser.mjs`.
//
//   node tools/design/floor-chrome.browser.mjs              # judge the shipped view and stylesheet
//   node tools/design/floor-chrome.browser.mjs --selftest   # …and see each check red on its own planted defect
//   node tools/design/floor-chrome.browser.mjs --stats      # the Stats page's rows alone, with or without --selftest
//   node tools/design/floor-chrome.browser.mjs --tables     # the console's pages alone, with or without --selftest
//   node tools/design/floor-chrome.browser.mjs --chrome <path>   # or $CHROME
//
// ⛔ THE PAGE IS THE SERVED MARKUP: `render-floor-view.php` renders `floor.blade.php` through the layout
// (no HTTP request or database), and this file serves it with the shipped
// `server/public/css/mezzanine.css`. The page's module script is dropped: what is measured is the
// stylesheet's layout of the view, and the camera reads that same box (`main.js`'s `surface()`). The person alert's bell,
// which no markup holds, is built in it by the shipped `wire/person-alert.js`, both its switches on.
//
// ⛔ WHAT IS RENDERED — `RUNS` below, every one: viewport heights from a short phone to a tall portrait
// monitor, at a desktop and a phone width, each with no notice and with notices shown (the chrome above
// the room grows), so this sentence is never wider than `RUNS` covers. Each stands the roster (`FLOOR.md` § 4.2) in
// every dock a window that wide may have, a phone's being the stacked list, over the cards of `CARDS`: the dock is
// `floor/floor-page.js`'s to choose, and `TheRosterPutsWhoNeedsAPersonFirstTest` holds which one it chooses.
//
// ⛔ WHAT IS MEASURED, PER RUN, and each is a defect when it fails:
//   **gap** — the gesture hint's row against the drawing's bottom, the roster's dock against that row's bottom, or
//   against the drawing's side beside it, and the first section's top against the lower of the two: each pair must
//   touch, at every height, with no leftover left empty between them.
//   **hint** — the gesture hint's row under the drawing (card#11045 PR-B) is its 24 px, offered or not.
//   **fold** — while the drawing stands above its own `min-height`, the first section starts exactly at the
//   window's bottom edge, or under the whole of a stacked list; at its floor, the drawing is exactly that floor and the section sits lower, which
//   is the floor's purpose (a room too short to use is worse).
//   **dock** — the roster's dock is the size `desk/roster.js`'s `DOCKS` gives it, which is what the page chose it by; it
//   lies inside the window's width; a card under or beside the drawing keeps its lines inside itself and a card's name
//   is never cut to nothing.
//   **stage** — over a stacked list the drawing is 55 % of the window's height, and its own `min-height` in a short one.
//   **card** — the roster's first card ends within the first screen and a half: a stacked list's, and in either window of `PHONES`.
//   **sideways** — the page gains no sideways scroll.
//   **open** — opening the first section does not change the drawing's height.
//   **panel** — the drill-down card, opened, starts at or below the camera row's bottom, so what the page says
//   above the room and the camera's controls stay in view while it is open (review r1 MINOR-2). It is
//   measured holding more than fits, as it is for the two below.
//   **sheet** — over a stacked list the card is a sheet from the window's foot and leaves at least a third of the window
//   over itself, where its desk is brought.
//   **window** — there, and in either window of `PHONES`, the whole card is inside the window.
//   **press** — on an upright phone, every link, button, field and summary of both floor routes and the lobby, all of them
//   shown, is at least 44 × 44 px; a link inside a sentence is not asked, nor is what the scripts draw in the scene.
//   **fill** — the drawing spans the page's width, less a dock beside it.
//   **menu** — the page header's account menu, opened, lies wholly inside the window for every viewer of
//   `MENU_VIEWERS` at every width of `MENU_WIDTHS`. The header wraps where its words stop fitting, so the button the
//   card hangs from lands somewhere else at each; a short address is its own case, since only a button narrower than
//   the card lets it reach past the window's left edge.
//   **health** — the header's health line on both floor routes and the lobby, its readings opened, for every viewer of
//   `HEALTH_VIEWERS` at the same widths: the pill and the panel lie wholly inside the window, neither cuts its text, and
//   the page gains no sideways scroll. The pill carries the longest text and a short one, both from the shipped
//   `floor/status-strip.js`, since its width decides which row of the header it lands on.
//   **attention** — the header's count of who needs a person, its list open, on both floor routes and the lobby at the
//   same widths, beside the longest health line: the count and the list lie wholly inside the window.
//   **alert** — the person alert's bell, its card open, on the same pages at the same widths: both lie wholly inside the
//   window, the card saying what this browser holds back.
//   **nav** — on the same pages at the same widths, no item of the nav but the floor's own name is cut, and the page gains no
//   sideways scroll.
//   **problem** — a problem line under the header, in each window of `PHONES`, is as wide as its text needs: nothing cut.
//   **wall** — both floor routes and the lobby as a wall screen (`FLOOR.md` § 4.4), its lines made by the shipped
//   `wire/wall-mode.js`, at `WALL_WINDOWS`: what is withdrawn takes no room, what stays is inside the window and uncut, and a
//   floor's drawing ends at the window's foot, whichever dock the roster would have had.
//   **surface** — at `docs/design/FLOOR.md` § 12's reference viewport with no notice shown, the drawing's box is
//   the page surface that row states (card#11045 PR-E): the camera's fit there is measured on that surface by
//   `TheCameraMovesTheViewerAndNeverTheFleetTest`'s `camera_page` run, so a chrome change that moves the drawing's
//   height reds here until the row, the run and the fit are re-measured.
//
// ⛔ THE CONSOLE's PAGES — every page `console-table-pages.php` holds and the page an issued token is shown on, each over an
// invented record, at a phone's height and every width of `MENU_WIDTHS`, 390 px among them:
//   **tables** — the page gains no sideways scroll, each of its tables has a row, and a page with no table has a form or a
//   document.
//   **keyboard** — every box of the page that scrolls sideways takes the keyboard (`tabindex="0"`) and has a role and a name.
//
// ⛔ THE STATS PAGE's ROWS (`docs/design/plan-16028-stats.md` § 10.5) are `stats-page.mjs`'s: `/stats` as it is served, with its
// own scripts over an invented record, in both windows of `PHONES` and at every width of `MENU_WIDTHS`:
//   **stats-sideways** — the page gains no sideways scroll, in a phone's window with every table open as well.
//   **stats-letters** — no text of a drawing is cut by its edge or runs into another, in both windows over twelve months too, where
//   the numbers of agents have four figures.
//   **stats-press** — in a phone's window either way up, every button, summary and agent of the page under its header, the
//   filter's and the bar's card's among them, is at least 44 × 44 px.
//   **stats-hint** — the line under the chart tells a finger what a finger does, and a mouse of the wheel and the keyboard.
//   **stats-row** — on an upright phone two tiles stand in a row and one chart, on its side four tiles, with the overview strip.
//   **stats-sheet** — on an upright phone the filter and a bar's card are sheets from the window's foot that leave a third of it.
//   **stats-window** — a bar's card lies inside a phone's window either way up, its presses under nothing.
//   **stats-sight** — on an upright phone the whole chart stands over the card of a bar pressed at the window's foot.
//   **stats-shut** — there, a finger opens the filter, and shuts it by its own button and by a press outside it; Escape shuts
//   it and gives its line the keyboard.
//   **stats-one** — there, the filter opens in the place of a bar's card, and by the keyboard a card in the place of the filter.
//   **stats-keys** — with the keyboard alone, Tab meets every chart once, an arrow moves each one's bucket, and Enter on a smaller
//   chart shows that bucket's card, from which Escape leads back to the chart.
//   **stats-kept** — the browser's Back and Forward keys, and a press that goes with what it mends or is disabled by what it does,
//   leave the keyboard on what shows: the line that says why there is no chart, the sentence in a smaller chart's place, the main
//   chart, the filter's line where the agent the keyboard was on is not in the range, or the step in use at the present.
//   **stats-ring** — the outline of every stop Tab makes in a chart's card, a table's box and a button over the main chart among
//   them, is at least 3:1 against the card.
//   **stats-turned** — a phone turned either way with a bar's card open shuts it and gives the chart the keyboard.
//   **stats-finger** — on the page as it is served, one finger moved up the chart scrolls the page and moves no chart, and moved
//   across it takes the chart as far as it goes and leaves the page; and the chart and the strip leave the browser the upright way
//   alone (`touch-action: pan-y`), which a page with nothing to scroll sideways shows in no other way.
//   **stats-handed** — the same move across under a style the check adds and no user has: it lets the chart's shapes take the press,
//   on an upright phone the ring round a bar, so that the drag is seen to go on after the shape has handed the finger to the chart.
//   **stats-click** — a mouse pressed on a bar and let go after the chart was drawn again in between opens the bar's card.
//   **stats-stands** — on an upright phone the chart stands in one place while the words over it go from short to long, as they do when it is moved.
//
// SELFTEST: each check is planted in a copy of the stylesheet, of a module of the Stats page, or of a console page's markup
// (never in the shipped file), and must red; the shipped files must be green under the same runs.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { figure, referenceViewport, viewportRow } from './fixture-run.mjs';
import { browser, findChrome } from './headless-chromium.mjs';
import { STATS_READY, statsAnswer, statsDefects, statsPlants } from './stats-page.mjs';
import { healthLine, pillWord, statusStrip } from '../../server/public/js/floor/status-strip.js';
import { DOCKS, NARROW_PX } from '../../server/public/js/desk/roster.js';

/** The least size of a control under `NARROW_PX`, each way, and the drawing's share of a window that narrow. */
const PRESS_PX = 44;
const NARROW_STAGE = 0.55;

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(HERE, '..', '..', 'server', 'public');
const ART = join(HERE, '..', '..', 'resources');
const SHEET = join(PUBLIC, 'css', 'mezzanine.css');

/** § 12's reference viewport and the page surface its viewport row states at it. */
function statedSurface() {
  const page = /on the page at this viewport the drawing is \*\*([\d,]+) × ([\d,]+) CSS px\*\*, the roster `([a-z]+)`/.exec(viewportRow());
  if (page === null) {
    console.error('FAIL — § 12\'s viewport row states no page surface in the form this tool reads');
    process.exit(1);
  }

  return { ...referenceViewport(), drawing: { w: figure(page[1]), h: figure(page[2]) }, dock: page[3] };
}

const STATED = statedSurface();

/** A phone held upright and on its side. */
const PHONES = [{ w: 390, h: 844 }, { w: 844, h: 390 }];

const WINDOWS = [
  ...[500, 800, 1000, 1341, 1800, 2400].map((h) => ({ w: 1400, h, notices: 0 })),
  ...[560, 700, 900, 1600].map((h) => ({ w: 390, h, notices: 0 })),
  { w: 1400, h: 1000, notices: 3 },
  { w: 1440, h: 2200, notices: 2 },
  { w: 390, h: 700, notices: 2 },
  ...PHONES.map((phone) => ({ ...phone, notices: 0, phone: true })),
];

/** § 12's viewport in the dock its row names, and every other window in each dock it may have. */
const RUNS = [
  { w: STATED.w, h: STATED.h, notices: 0, dock: STATED.dock, surface: STATED.drawing },
  ...WINDOWS.flatMap((run) => (run.w < NARROW_PX ? [{ ...run, dock: 'under', stacked: true }] : DOCKS.map(({ dock }) => ({ ...run, dock })))),
];

/** The roster's cards as text, the widest of each part first: name, chip, task, doing, age, flags. */
const CARDS = [
  ['a-long-named-agent-of-ops', 'has not reported yet', 'A task title longer than any card is wide, so it is cut', null, null, ''],
  ['aimla-review', 'needs you', 'ingest endpoint', 'needs you since 14:31', 'last activity 1h 12m ago', ''],
  ['aimla-pm', 'working', 'ingest endpoint', 'its step in words that are themselves longer than a card', '40m 12s', '⚑ context 91 % full · ⚑ set-up problem · ⚠ +2'],
  ['aimla-impl', 'reporting off', 'No task reported', 'its reporter is switched off — the agent may still be working', null, ''],
];

/** The widths the header's two cards are opened at, from a small phone to a desktop. */
const MENU_WIDTHS = Array.from({ length: 109 }, (_, i) => 320 + 10 * i);
const MENU_HEIGHT = 800;
const LONG_ADDRESS = 'averyverylongname.surname@some-company.example';
/** Whose header is measured: the page, the address, and on a floor its name and whether *Admin* stands in the nav. */
const MENU_VIEWERS = [
  { path: '/', email: LONG_ADDRESS, floor: 'The long named floor of ops', admin: true },
  { path: '/', email: 'a@b.co', floor: 'The long named floor of ops', admin: true },
  { path: '/', email: 'viewer@example.test', floor: 'aimla', admin: true },
  { path: '/', email: 'viewer@example.test', floor: 'aimla', admin: false },
  { path: '/dashboard', email: LONG_ADDRESS },
  { path: '/dashboard', email: 'viewer@example.test' },
];

/** A page's health line as the shipped module words it: reports stopped, or a floor read by polling with more to say. */
function healthOf(input) {
  const at = '2026-08-23T14:23:14.201Z';
  const feed = { mode: 'normal', down_cause: null, silent: false, connected: true, last_message: { at: 0, server_time: at }, store: null, refusal: null, signed_out: null, reload_required: false, applied: true, resyncs: 0, ...input.feed };
  const fleet = { db: 'ok', fold: 'ok', sweep: 'ok', sweep_last_run_at: at, stats: 'ok', stats_last_run_at: at, ingest_last_receipt_at: at, seats_total: 16, seats_live: 14, ...input.fleet };
  const line = healthLine({ feed, fleet, strip: statusStrip(feed, fleet), last_read: at, discrepancy: null, layout_failure: null, map_failed: false, undrawn: false, art_failed: false, ...input.line });

  return { pill: line.pill, word: pillWord(line), tone: line.tone, problems: line.problems.map(({ text }) => text) };
}

const NORMAL = healthOf({ line: { picture: 'live' } });
const LONGEST = healthOf({ feed: { mode: 'down', down_cause: 'silent', silent: true }, fleet: { fold: 'lagging' }, line: { picture: 'polling', art_failed: true } });
const STOPPED = healthOf({ fleet: { seats_live: 0 }, line: { picture: 'live' } });

/** Whose header the health line stands in: both floor routes, each with a long and a short floor name, and the lobby, all with a long and a short address and pill. */
const HEALTH_VIEWERS = [LONG_ADDRESS, 'a@b.co'].flatMap((email) => [LONGEST, NORMAL].flatMap((health) => [
  ...['/', '/3d'].flatMap((path) => ['The long named floor of ops', 'aimla'].map((floor) => ({ path, email, floor, admin: true, health }))),
  { path: '/dashboard', email, health },
]));

/** One plant per check: [anchor in the sheet, replacement, the windows it must red at, any one where none is named]. */
const PLANTS = {
  gap: ['    min-height: 320px;\n', '    min-height: 320px;\n    max-height: 1200px;\n'],
  hint: ['.floor-hint-row {\n    flex: 0 0 24px;', '.floor-hint-row {\n    flex: 0 0 40px;'],
  fold: ['    flex-direction: column;\n    height: 100dvh;', '    flex-direction: column;\n    height: calc(100dvh - 56px);'],
  dock: ['.floor-shared[data-dock="strip"] {\n    --dock: 64px;', '.floor-shared[data-dock="strip"] {\n    --dock: 80px;'],
  open: ['max(344px, 100% - var(--dock)) var(--dock);\n    grid-auto-rows', 'minmax(344px, 1fr) var(--dock);\n    grid-auto-rows'],
  stage: ['max(320px, 55dvh)', 'max(320px, 70dvh)'],
  card: ['.roster-header {\n    flex: none;', '.roster-header {\n    flex: none;\n    margin-top: 600px;', PHONES],
  sideways: ['.roster-header {\n    flex: none;', '.roster-header {\n    flex: none;\n    min-width: 900px;', PHONES],
  sheet: ['        max-height: 60dvh;\n        border-width: 1px 0 0;', '        max-height: 100dvh;\n        border-width: 1px 0 0;'],
  window: ['.floor-stage > #floor-panel {\n    top: 12px;', '.floor-stage > #floor-panel {\n    margin-bottom: -60px;\n    top: 12px;', PHONES],
  press: ['        --press: 44px;', '        --press: 40px;'],
  panel: ['.floor-stage > #floor-panel {\n    top: 12px;', '.floor-stage > #floor-panel {\n    top: -120px;'],
  fill: ['#floor-drawing {\n    flex: 1 1 0;', '#floor-drawing {\n    width: 60% !important;\n    flex: 1 1 0;'],
  menu: ['    justify-content: flex-end;\n    gap: 6px 16px;', '    gap: 6px 16px;'],
  health: ['.attention {\n    min-width: 0;\n}', '.attention {\n    min-width: 0;\n}\n\n.health {\n    position: relative;\n}'],
  attention: ['    width: min(340px, calc(100% - 2 * var(--gutter)));', '    width: 340px;'],
  alert: ['    width: min(300px, calc(100% - 2 * var(--gutter)));', '    width: 340px;'],
  nav: ['.app-nav a:not(#nav-floor) {\n    flex: none;', '.app-nav a:not(#nav-floor) {\n    flex: 0 1 auto;'],
  problem: ['    line-height: 1.35;\n    overflow-wrap: anywhere;', '    line-height: 1.35;\n    overflow: hidden;\n    text-overflow: ellipsis;\n    white-space: nowrap;', PHONES],
  wall: ['.page-wall .floor-shared[data-dock] {', '.page-wall .floor-shared[data-dock="under"] {'],
  surface: ['.floor-hint-row {\n    flex: 0 0 24px;', '.floor-hint-row {\n    flex: 0 0 24px;\n    margin-bottom: 8px;'],
};

/** The console pages' plants, as `PLANTS`; one of a page's markup names the page where the others name the sheet. */
const TABLES_PLANTS = {
  tables: ['css/mezzanine.css', '.table-box {\n    overflow-x: auto;', '.table-box {\n    overflow-x: visible;', [PHONES[0]]],
  'tables controls': ['css/mezzanine.css', 'textarea {\n    max-width: 100%;', 'textarea {\n    max-width: none;', [PHONES[0]]],
  'tables code': ['css/mezzanine.css', 'code {\n    overflow-wrap: break-word;', 'code {\n    overflow-wrap: normal;', [PHONES[0]]],
  keyboard: ['users', ' tabindex="0"', '', [PHONES[0]]],
  'keyboard role': ['users', ' role="region"', '', [PHONES[0]]],
  'keyboard name': ['users', / aria-label="[^"]*"(?= tabindex="0")/, '', [PHONES[0]]],
};

/** The windows a wall screen is measured in: two televisions, a monitor on its end, a tablet and a phone. */
const WALL_WINDOWS = [[1920, 1080], [3840, 2160], [1080, 1920], [1024, 768], [390, 844]].map(([w, h]) => ({ w, h }));

/** The page's bell, built as `wire/live-page.js` builds it, in a browser whose viewer turned both switches on. */
const BELL = `<script type="module">
  import { personAlert } from '/js/wire/person-alert.js';
  localStorage.setItem('mezzanine.alerts', '{"chime":true,"notify":true}');
  personAlert({ audio: AudioContext, notifications: Notification, storage: () => localStorage, session: () => sessionStorage, locks: navigator.locks, clock: Date, doc: document, view: window });
  document.title = 'ready';
</script>`;

/** A page with no bell, ready once its stylesheet is in. */
const LAID_OUT = `<script>addEventListener('load', () => { document.title = 'ready'; });</script>`;

const rendered = (view) => execFileSync('php', [join(HERE, 'render-floor-view.php'), view], { encoding: 'utf8' });

/** The view as served, its scripts dropped and `script` in their place, which titles the page `ready`. */
function page(view, script = BELL) {
  const html = rendered(view);

  return html
    .replace(/<script type="module"[^>]*><\/script>/g, '')
    .replace(/href="[^"]*\/css\/mezzanine\.css\?v=\d+"/, 'href="/css/mezzanine.css"')
    .replace('</body>', `${script}</body>`);
}

/** The Stats page with its own scripts, its addresses those of this tool's server. */
const statsPage = () => rendered('stats')
  .replace(/https?:(\\?\/){2}[a-z0-9.-]+(:\d+)?/gi, '')
  .replace('</body>', `${STATS_READY}</body>`);

/**
 * @param {Record<string, string>} pages the HTML at each path
 * @param {string} sheet
 * @param {Record<string, string>} planted a module's text at each path, in place of the shipped one's
 */
function serve(pages, sheet, planted = {}) {
  const server = createServer((req, res) => {
    const asked = new URL(req.url, 'http://x');
    const path = asked.pathname;
    const answer = statsAnswer(asked);
    if (answer !== null) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer)); return; }
    if (Object.hasOwn(pages, path)) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(pages[path]); return; }
    if (path === '/css/mezzanine.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end(sheet); return; }
    if (/^\/js\/[a-z]+\/[a-z-]+\.js$/.test(path)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(planted[path] ?? readFileSync(join(PUBLIC, path))); return; }
    if (/^\/art\/characters\/[a-z0-9/-]+\.js$/.test(path)) { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(readFileSync(join(ART, path.slice('/art/'.length)))); return; }
    res.writeHead(404); res.end();
  });

  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// In the page: show `notices` notices, stand the roster in the run's dock, open the drill-down, and read every box the
// checks judge.
const MEASURE = ({ notices, dock, stacked = false }) => `(() => {
  const shared = document.getElementById('floor-shared');
  shared.dataset.dock = '${dock}';
  shared.dataset.stacked = '${stacked}';
  document.getElementById('floor-roster-count').textContent = '2 need a person · 4 on this floor';
  document.getElementById('floor-roster-cards').replaceChildren(...${JSON.stringify(CARDS)}.map(([name, chip, task, doing, age, flags], i) => {
    const part = (what, text, ...inner) => {
      const span = document.createElement('span');
      span.className = 'roster-' + what;
      if (inner.length > 0) span.append(...inner); else span.textContent = text;
      span.hidden = text === null || (text === '' && what === 'flags');
      return span;
    };
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#';
    link.className = 'agent-face';
    link.dataset.state = i === 1 ? 'blocked' : 'working';
    link.dataset.tier = i === 1 ? 'needs' : 'other';
    const face = Object.assign(document.createElement('img'), { className: 'roster-face', alt: '', src: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 92 100%22/%3E' });
    link.append(face, part('dot', ''), part('name', name), part('chip', chip), part('task', task), part('line', '', part('doing', doing), part('age', age)), part('flags', flags));
    item.append(link);
    return item;
  }));
  const list = document.getElementById('floor-notices');
  list.replaceChildren(...Array.from({ length: ${notices} }, (_, i) => Object.assign(document.createElement('li'), { textContent: 'notice ' + i })));
  list.hidden = ${notices} === 0;
  document.getElementById('floor-camera').hidden = false;
  const panel = document.getElementById('floor-panel');
  panel.hidden = false;
  panel.append(Object.assign(document.createElement('div'), { style: 'height: 3000px' }));
  const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, width: r.width, height: r.height }; };
  const drawing = document.getElementById('floor-drawing');
  const section = document.querySelector('.floor-section');
  const cards = [...document.querySelectorAll('#floor-roster-cards a')];
  section.open = true;
  const pushed = box(drawing).height;
  section.open = false;
  return {
    pushed,
    dock: box(document.querySelector('.roster-dock')),
    card: box(cards[0]),
    names: Math.min(...cards.map((card) => box(card.querySelector('.roster-name')).width)),
    spill: Math.max(...cards.map((card) => Math.max(...[...card.children].filter((part) => !part.hidden && getComputedStyle(part).display !== 'none').map((part) => box(part).bottom)) - box(card).bottom)),
    vh: innerHeight,
    vw: document.documentElement.clientWidth,
    needs: document.documentElement.scrollWidth,
    min: parseFloat(getComputedStyle(drawing).minHeight),
    drawing: box(drawing),
    section: box(section),
    hint: box(document.querySelector('.floor-hint-row')),
    camera: box(document.querySelector('.floor-camera-row')),
    panel: box(panel),
  };
})()`;

// In the page: one viewer's words in the header.
const dressHeader = (viewer) => `(({ email, floor, admin, health }) => {
  if (floor !== undefined) {
    const here = document.getElementById('nav-floor');
    here.textContent = floor;
    if (admin) here.after(Object.assign(document.createElement('a'), { href: '/admin', textContent: 'Admin' }));
  }
  const line = document.querySelector('.health');
  line.hidden = false;
  line.querySelector('summary').dataset.tone = health.tone;
  line.querySelector('.health-text').textContent = health.pill;
  line.querySelector('.health-word').textContent = health.word;
  for (const said of line.querySelectorAll('.health-panel [hidden]')) {
    if (said.children.length === 0) said.textContent = health.pill;
    said.hidden = false;
  }
  document.querySelector('.account-menu > summary > span').textContent = email;
  document.getElementById('attention').hidden = false;
  document.getElementById('attention-count').textContent = '12 need you';
  document.getElementById('attention-list').replaceChildren(...Array.from({ length: 12 }, () => {
    const item = document.createElement('li');
    item.append(Object.assign(document.createElement('a'), { href: '#', textContent: 'a-long-named-agent-of-ops — The long named floor of ops' }));
    return item;
  }));
})(${JSON.stringify({ health: NORMAL, ...viewer })})`;

/**
 * Each viewer's page at every width with the header's card `selector` open: what `judge(b, width)` finds wrong there,
 * one string or `null`.
 */
async function sweepDefects(chrome, url, { check, viewers, selector, judge }) {
  const out = [];

  for (const viewer of viewers) {
    const b = await browser(chrome, MENU_WIDTHS[0], MENU_HEIGHT, 'ready');

    try {
      await b.load(new URL(viewer.path, url).href);
      await b.evaluate(dressHeader(viewer));
      await b.evaluate(`document.querySelector('${selector}').open = true`);

      for (const width of MENU_WIDTHS) {
        await b.page('Emulation.setDeviceMetricsOverride', { width, height: MENU_HEIGHT, deviceScaleFactor: 1, mobile: false });
        const wrong = await judge(b, width);

        if (wrong !== null) {
          out.push([check, `${width}x${MENU_HEIGHT} ${JSON.stringify(viewer)}: ${wrong}`]);
        }
      }
    } finally {
      b.close();
    }
  }

  return out;
}

/** An element's box against the window's four edges. */
async function outside(b, selector, width) {
  const { left, top, right, bottom } = await b.evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);

  return left < 0 || top < 0 || right > width || bottom > MENU_HEIGHT || right - left < 1
    ? `${selector} spans x ${left.toFixed(0)}–${right.toFixed(0)}, y ${top.toFixed(0)}–${bottom.toFixed(0)}, not inside the window` : null;
}

const MENU = { check: 'menu', viewers: MENU_VIEWERS, selector: '.account-menu', judge: (b, width) => outside(b, '.account-menu-card', width) };

const HEALTH = {
  check: 'health', viewers: HEALTH_VIEWERS, selector: '.health',
  judge: async (b, width) => await outside(b, '.health > summary', width) ?? await outside(b, '.health-panel', width)
    ?? await b.evaluate(`(() => {
      const cut = ['.health > summary', '.health-panel'].filter((s) => { const e = document.querySelector(s); return e.scrollWidth > e.clientWidth; });
      if (cut.length > 0) return cut.join(' and ') + ' cuts its text';
      return document.documentElement.scrollWidth > innerWidth ? 'the page scrolls sideways' : null;
    })()`),
};

const ATTENTION = {
  check: 'attention', selector: '#attention',
  viewers: HEALTH_VIEWERS.filter(({ health }) => health === LONGEST),
  judge: async (b, width) => await outside(b, '#attention-count', width) ?? await outside(b, '#attention-list', width),
};

const ALERT = {
  check: 'alert', selector: '.person-alert', viewers: ATTENTION.viewers,
  judge: async (b, width) => await outside(b, '.person-alert > summary', width) ?? await outside(b, '.person-alert-card', width)
    ?? await b.evaluate(`document.querySelector('.person-alert-limits').textContent === '' ? 'the card says nothing this browser holds back' : null`),
};

const NAV = {
  check: 'nav', selector: '.person-alert', viewers: ATTENTION.viewers,
  judge: (b) => b.evaluate(`(() => {
    const cut = [...document.querySelectorAll('.app-nav a:not(#nav-floor)')].filter((a) => a.scrollWidth > a.clientWidth);
    if (cut.length > 0) return 'the nav cuts ' + cut.map((a) => a.textContent).join(' and ');
    return document.documentElement.scrollWidth > innerWidth ? 'the page scrolls sideways' : null;
  })()`),
};

/** A problem line in a phone's windows: its text needs no more width than the line has. */
async function problemDefects(chrome, url) {
  return phoneDefects(chrome, [url], PHONES, async (b, at) => {
    const { needs, has } = await b.evaluate(`((lines) => {
      const list = document.getElementById('floor-problems');
      list.replaceChildren(...lines.map((textContent) => Object.assign(document.createElement('li'), { textContent })));
      list.hidden = false;
      return { needs: list.firstChild.scrollWidth, has: list.firstChild.clientWidth };
    })(${JSON.stringify(STOPPED.problems)})`);

    return needs === has ? [] : [['problem', `${at}: a problem line ${has} px wide holds ${needs} px of text`]];
  });
}

/** The console's pages, at each width of the sweep. */
async function tableDefects(chrome, url, paths) {
  const out = [];

  for (const path of paths) {
    const b = await browser(chrome, MENU_WIDTHS[0], PHONES[0].h, 'ready');

    try {
      await b.load(new URL(path, url).href);

      for (const width of MENU_WIDTHS) {
        await b.page('Emulation.setDeviceMetricsOverride', { width, height: PHONES[0].h, deviceScaleFactor: 1, mobile: false });
        const { needs, rows, holds, mute } = await b.evaluate(`({
          needs: document.documentElement.scrollWidth,
          rows: [...document.querySelectorAll('table')].map((table) => table.querySelectorAll('tbody > tr > td:not([colspan])').length),
          holds: document.querySelectorAll('table, form label, pre').length,
          mute: [...document.querySelectorAll('main *')]
            .filter((box) => box.scrollWidth > box.clientWidth && ['auto', 'scroll'].includes(getComputedStyle(box).overflowX) && !box.matches('input, select, textarea'))
            .filter((box) => box.tabIndex !== 0 || !box.hasAttribute('role') || !box.getAttribute('aria-label')).length,
        })`);

        if (needs > width) out.push(['tables', `${width}x${PHONES[0].h} ${path}: the page is ${needs} px wide in a ${width} px window`]);
        if (holds === 0 || rows.includes(0)) out.push(['tables', `${width}x${PHONES[0].h} ${path}: a table with no row, or a page with no table, form or document, was measured`]);
        if (mute > 0) out.push(['keyboard', `${width}x${PHONES[0].h} ${path}: ${mute} of its boxes scroll sideways and take no keyboard, or have no role or name`]);
      }
    } finally {
      b.close();
    }
  }

  return out;
}

/** Every control of the page, shown, its `<details>` open and an empty one given a letter, with the ones the scripts make. */
async function pressDefects(chrome, url) {
  return phoneDefects(chrome, ['/', '/3d', '/dashboard'].map((path) => new URL(path, url).href), PHONES.filter(({ w }) => w < NARROW_PX), async (b, at) => {
    if (!at.endsWith('/dashboard')) await b.evaluate(MEASURE({ notices: 0, dock: 'under', stacked: true }));
    await b.evaluate(dressHeader({ email: LONG_ADDRESS }));

    const small = await b.evaluate(`(() => {
      const made = (parent, html) => document.getElementById(parent)?.insertAdjacentHTML('beforeend', html);
      made('floor-desks', '<li><a href="#">a</a></li>');
      made('lobby-floors', '<li class="lobby-plaque"><div class="lobby-plaque-row"><a class="lobby-plaque-name" href="#">a</a></div></li>');
      const controls = [...document.querySelectorAll('a[href], a[data-panel-console], button, input:not([type="hidden"]), select, textarea, summary')];
      for (const control of controls) {
        for (let node = control; node !== null; node = node.parentElement) { node.hidden = false; if (node.tagName === 'DETAILS') node.open = true; }
        if (control.textContent.trim() === '' && !['INPUT', 'TEXTAREA'].includes(control.tagName)) control.textContent = 'a';
      }
      const inSentence = (a) => a.tagName === 'A' && a.parentElement.tagName === 'P' && a.parentElement.textContent.trim() !== a.textContent.trim();
      const small = controls.filter((control) => !inSentence(control)).map((control) => {
        const { width, height } = control.getBoundingClientRect();
        return { what: control.id || control.className || control.textContent.trim().slice(0, 30), width, height };
      }).filter(({ width, height }) => width < ${PRESS_PX} - 0.5 || height < ${PRESS_PX} - 0.5);
      return controls.length < 10 ? [{ what: 'only ' + controls.length + ' controls', width: 0, height: 0 }] : small;
    })()`);

    return small.map(({ what, width, height }) => ['press', `${at}: ${what} is ${width.toFixed(1)} × ${height.toFixed(1)} px, under ${PRESS_PX}`]);
  });
}

/** A wall screen with every line it can show, its longest names in them. */
async function wallDefects(chrome, url) {
  return phoneDefects(chrome, ['/', '/3d', '/dashboard'].map((path) => new URL(path, url).href), WALL_WINDOWS, async (b, at) => {
    const lobby = at.endsWith('/dashboard');

    if (!lobby) await b.evaluate(MEASURE({ notices: 0, dock: 'beside' }));
    await b.evaluate(dressHeader({ email: LONG_ADDRESS, health: LONGEST }));

    const wrong = await b.evaluate(`(async () => {
      const { wallMode } = await import('/js/wire/wall-mode.js');
      document.body.classList.add('page-wall');
      document.getElementById('floor-panel')?.toggleAttribute('hidden', true);
      const wall = wallMode({ doc: document, view: window, fetch: () => {}, location, health: document.querySelector('.health'), feed: () => ({}), next: () => null });
      const seat = { seat_id: 'a-long-named-agent-of-ops', render_state: 'blocked', blocked_since: '2026-08-23T14:31:00.000Z' };
      wall.after({ picture: 'live', needing: [seat] }, [{ floor: 'The long named floor of ops' }]);
      window.dispatchEvent(new Event('pointermove'));
      const retrying = document.querySelector('.wall-retrying');
      retrying.textContent = 'not live — retrying';
      retrying.hidden = false;
      for (const hint of document.querySelectorAll('.camera-hint, nav [hidden]')) hint.hidden = false;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const out = [];
      const wide = document.documentElement.clientWidth;
      for (const gone of ['.app-nav', '#attention', '.account-menu', 'nav[aria-label="the camera"]', '.camera-hint', '.roster-dock', '#floor-desks']) {
        for (const node of document.querySelectorAll(gone)) if (node.getClientRects().length > 0) out.push(gone + ' is still shown');
      }
      const kept = ['.brand', '.health > summary', '.wall-retrying', '.wall-banner-who', '.wall-banner-since', '.wall-exit', ...(${lobby} ? [] : ['#floor-name'])];
      for (const name of kept) {
        const node = document.querySelector(name);
        const { left, right, top, bottom, width } = node.getBoundingClientRect();
        if (width < 1 || left < 0 || top < 0 || right > wide + 0.5 || bottom > innerHeight || node.scrollWidth > node.clientWidth + 1) out.push(name + ' is not whole inside the window: x ' + left.toFixed(0) + '–' + right.toFixed(0) + ', y ' + top.toFixed(0) + '–' + bottom.toFixed(0));
      }
      if (!${lobby}) {
        for (const dock of ['under', 'strip', 'beside']) for (const stacked of ['false', 'true']) {
          Object.assign(document.getElementById('floor-shared').dataset, { dock, stacked });
          const { bottom, width } = document.getElementById('floor-drawing').getBoundingClientRect();
          if (Math.abs(bottom - innerHeight) > 0.5 || Math.abs(width - wide) > 0.5) out.push('with the roster ' + dock + ', stacked ' + stacked + ', the drawing is ' + width.toFixed(0) + ' px wide and ends at y ' + bottom.toFixed(0) + ' of ' + innerHeight);
        }
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
      return out;
    })()`);

    return wrong.map((line) => ['wall', `${at}: ${line}`]);
  });
}

/** Each of `urls` in each window: the defects `judge(b, at)` finds there. */
async function phoneDefects(chrome, urls, windows, judge) {
  const out = [];

  for (const { w, h } of windows) {
    for (const url of urls) {
      const b = await browser(chrome, w, h, 'ready');

      try {
        await b.load(url);
        out.push(...await judge(b, `${w}x${h} ${new URL(url).pathname}`));
      } finally {
        b.close();
      }
    }
  }

  return out;
}

function defects(m, run) {
  const out = [];
  const at = `${run.w}x${run.h} ${run.stacked ? 'stacked' : run.dock}${run.notices ? ` +${run.notices} notices` : ''}`;
  const beside = run.dock === 'beside';
  const size = DOCKS.find(({ dock }) => dock === run.dock);
  const near = (a, b) => Math.abs(a - b) < 0.5;

  if (!near(m.hint.top, m.drawing.bottom)) {
    out.push(['gap', `${at}: ${(m.hint.top - m.drawing.bottom).toFixed(1)} px between the drawing's bottom and the hint's row`]);
  }

  if (!(beside ? near(m.dock.left, m.drawing.right) && near(m.dock.top, m.drawing.top) && near(m.dock.bottom, m.hint.bottom) : near(m.dock.top, m.hint.bottom))) {
    out.push(['gap', `${at}: the roster's dock, y ${m.dock.top.toFixed(1)}–${m.dock.bottom.toFixed(1)} from x ${m.dock.left.toFixed(1)}, does not meet the drawing and its hint's row`]);
  }

  if (!near(m.section.top, Math.max(m.hint.bottom, m.dock.bottom))) {
    out.push(['gap', `${at}: ${(m.section.top - m.dock.bottom).toFixed(1)} px between the roster's dock and the first section`]);
  }

  if (!run.stacked && !near(beside ? m.dock.width : m.dock.height, beside ? size.w : size.h)) {
    out.push(['dock', `${at}: the dock is ${m.dock.width} × ${m.dock.height} px, not the ${beside ? `${size.w} px wide` : `${size.h} px high`} it was chosen by`]);
  }

  if (m.dock.right > m.vw + 0.5 || m.spill > 0.5 || m.names < 40) {
    out.push(['dock', `${at}: the dock ends at x ${m.dock.right.toFixed(1)} of ${m.vw}, a card's lines run ${m.spill.toFixed(1)} px past it, its narrowest name is ${m.names.toFixed(1)} px`]);
  }

  if (run.stacked && !near(m.drawing.height, Math.max(m.min, NARROW_STAGE * m.vh))) {
    out.push(['stage', `${at}: the drawing is ${m.drawing.height} px, not ${Math.round(NARROW_STAGE * 100)} % of the window's ${m.vh} nor its least ${m.min}`]);
  }

  if ((run.stacked || run.phone) && m.card.bottom > 1.5 * m.vh) {
    out.push(['card', `${at}: the first card ends at y ${m.card.bottom.toFixed(1)}, past a screen and a half of ${m.vh} px`]);
  }

  if (m.needs > m.vw) {
    out.push(['sideways', `${at}: the page is ${m.needs} px wide in a ${m.vw} px window`]);
  }

  if (!near(m.pushed, m.drawing.height)) {
    out.push(['open', `${at}: the drawing is ${m.drawing.height} px, and ${m.pushed} px with the first section open`]);
  }

  if (!near(m.hint.height, 24)) {
    out.push(['hint', `${at}: the hint's row is ${m.hint.height} px, not 24`]);
  }

  if (!run.stacked && m.drawing.height > m.min + 0.5 && !near(m.section.top, m.vh)) {
    out.push(['fold', `${at}: the first section starts ${(m.vh - m.section.top).toFixed(1)} px above the window's bottom, not at it`]);
  }

  if (m.drawing.height < m.min - 0.5) {
    out.push(['fold', `${at}: the drawing is ${m.drawing.height} px, under its own floor ${m.min}`]);
  }

  if ((run.stacked || run.phone) && (m.panel.top < 0 || m.panel.bottom > m.vh + 0.5)) {
    out.push(['window', `${at}: the drill-down spans y ${m.panel.top.toFixed(1)}–${m.panel.bottom.toFixed(1)}, not inside the window`]);
  }

  if (run.stacked && m.panel.top < m.vh / 3) {
    out.push(['sheet', `${at}: the drill-down leaves ${m.panel.top.toFixed(1)} px of the window over it, under a third`]);
  }

  if (!run.stacked && m.panel.top < m.camera.bottom - 0.5) {
    out.push(['panel', `${at}: the drill-down starts ${(m.camera.bottom - m.panel.top).toFixed(1)} px above the camera row's bottom, over the controls`]);
  }

  if (m.panel.left < 0 || m.panel.right > m.vw + 0.5) {
    out.push(['panel', `${at}: the drill-down spans x ${m.panel.left.toFixed(1)}–${m.panel.right.toFixed(1)}, not inside the window`]);
  }

  if (!near(m.drawing.width, m.vw - (beside ? m.dock.width : 0))) {
    out.push(['fill', `${at}: the drawing is ${m.drawing.width} px wide in a ${m.vw} px page`]);
  }

  if (run.surface && !(near(m.drawing.width, run.surface.w) && near(m.drawing.height, run.surface.h))) {
    out.push(['surface', `${at}: the drawing is ${m.drawing.width} × ${m.drawing.height} px and FLOOR.md § 12 states the page surface ${run.surface.w} × ${run.surface.h}`]);
  }

  return out;
}

async function judge(chrome, pages, sheet) {
  const server = await serve(pages, sheet);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const found = [];

  try {
    for (const run of RUNS) {
      const b = await browser(chrome, run.w, run.h, 'ready');

      try {
        await b.load(url);
        const m = await b.evaluate(MEASURE(run));
        found.push(...defects(m, run));
      } finally {
        b.close();
      }
    }

    found.push(...await sweepDefects(chrome, url, MENU), ...await sweepDefects(chrome, url, HEALTH), ...await sweepDefects(chrome, url, ATTENTION), ...await sweepDefects(chrome, url, ALERT), ...await sweepDefects(chrome, url, NAV), ...await problemDefects(chrome, url), ...await pressDefects(chrome, url), ...await wallDefects(chrome, url));
  } finally {
    server.close();
  }

  return found;
}

/** The Stats page's defects, with `planted` modules or another `sheet` in place of the shipped. */
async function judgeStats(chrome, sheet, planted) {
  const server = await serve({ '/stats': STATS }, sheet, planted);

  try {
    return await statsDefects(chrome, `http://127.0.0.1:${server.address().port}/stats`, { phones: PHONES, widths: MENU_WIDTHS, press: PRESS_PX, narrow: NARROW_PX });
  } finally {
    server.close();
  }
}

/** The console pages' defects, under `sheet`. */
async function judgeTables(chrome, pages, sheet) {
  const server = await serve(pages, sheet);

  try {
    return await tableDefects(chrome, `http://127.0.0.1:${server.address().port}/`, Object.keys(pages));
  } finally {
    server.close();
  }
}

const chrome = findChrome();

if (chrome === null) {
  console.error('FAIL — no Chromium: pass --chrome <path>, set $CHROME, or install one under ~/.cache/ms-playwright. A missing browser is a failure, never a skip.');
  process.exit(1);
}

/** The part of this tool a run judges: one of them where its flag is given, each of them otherwise. */
const ALONE = ['stats', 'tables'].find((part) => process.argv.includes(`--${part}`));
const judged = (part) => ALONE === undefined || ALONE === part;
const pages = judged('chrome') ? { '/': page('floor'), '/3d': page('floor3d'), '/dashboard': page('dashboard') } : {};
const tables = judged('tables') ? Object.fromEntries(rendered('tables').split('\n').map((name) => [`/${name}`, page(name, LAID_OUT)])) : {};
const STATS = judged('stats') ? statsPage() : '';
const shipped = readFileSync(SHEET, 'utf8');
const shippedDefects = [
  ...judged('chrome') ? await judge(chrome, pages, shipped) : [],
  ...judged('tables') ? await judgeTables(chrome, tables, shipped) : [],
  ...judged('stats') ? await judgeStats(chrome, shipped) : [],
];

for (const [, line] of shippedDefects) console.log(`DEFECT ${line}`);

let failed = shippedDefects.length > 0;

/** Every check's plant: its file, its anchor there, what takes the anchor's place, the windows it must red at, and what judges it. */
const plants = [
  ...judged('chrome') ? Object.entries(PLANTS).map(([check, plant]) => [check, ['css/mezzanine.css', ...plant], (sheet) => judge(chrome, pages, sheet)]) : [],
  ...judged('tables') ? Object.entries(TABLES_PLANTS).map(([check, plant]) => [check, plant, (sheet, planted) => judgeTables(chrome, { ...tables, ...planted }, sheet)]) : [],
  ...judged('stats') ? Object.entries(statsPlants(PHONES)).map(([check, plant]) => [check, plant, (sheet, planted) => judgeStats(chrome, sheet, planted)]) : [],
];

if (process.argv.includes('--selftest')) {
  for (const [check, [file, anchor, replacement, windows = []], judgeWith] of plants) {
    const text = tables[`/${file}`] ?? readFileSync(join(PUBLIC, file), 'utf8');

    if (text.split(anchor).length !== 2) {
      console.log(`SELFTEST ${check}: the plant's anchor is not in ${file} exactly once — it would plant nothing`);
      failed = true;
      continue;
    }

    const planted = text.replace(anchor, replacement);
    const caught = (await (file.endsWith('.css') ? judgeWith(planted) : judgeWith(shipped, { [`/${file}`]: planted }))).filter(([c]) => c === check.split(' ')[0]);
    const missed = windows.filter(({ w, h }) => !caught.some(([, line]) => line.startsWith(`${w}x${h} `)));
    const bit = caught.length > 0 && missed.length === 0;
    console.log(`SELFTEST ${check}: ${bit ? `caught (${caught[0][1]})` : `NOT CAUGHT${missed.map(({ w, h }) => ` at ${w}x${h}`).join(',')}`}`);
    failed ||= !bit;
  }
}

const passed = [
  ...judged('chrome') ? [`${RUNS.length} runs, the account menu for ${MENU_VIEWERS.length} viewers, the health line for ${HEALTH_VIEWERS.length} and the count of who needs a person, the bell and the nav for ${ATTENTION.viewers.length} at ${MENU_WIDTHS.length} widths, the wall screen in ${WALL_WINDOWS.length} windows`] : [],
  ...judged('tables') ? [`${Object.keys(tables).length} console pages at ${MENU_WIDTHS.length} widths`] : [],
  ...judged('stats') ? [`the Stats page in ${PHONES.length} windows and at ${MENU_WIDTHS.length} widths`] : [],
  ...process.argv.includes('--selftest') ? [`${plants.length} plants caught`] : [],
];

console.log(failed ? 'FAIL' : `PASS — ${passed.join(', ')}`);
process.exit(failed ? 1 : 0);
