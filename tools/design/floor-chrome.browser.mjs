#!/usr/bin/env node
// THE FLOOR PAGE's CHROME, MEASURED ON A RENDERED LAYOUT — card#11045 PR-A, `docs/design/FLOOR.md` § 4.2's
// page chrome. Node, no dependencies — but a real browser, because where a flex column puts the room and
// where the sections below it land are a composition only a renderer produces. It is not wired in CI
// (`tools/design/README.md` says why), so it is run by hand, like `lobby-directory.browser.mjs`.
//
//   node tools/design/floor-chrome.browser.mjs              # judge the shipped view and stylesheet
//   node tools/design/floor-chrome.browser.mjs --selftest   # …and see each check red on its own planted defect
//   node tools/design/floor-chrome.browser.mjs --chrome <path>   # or $CHROME
//
// ⛔ THE PAGE IS THE SERVED MARKUP: `render-floor-view.php` renders `floor.blade.php` through the layout
// (no HTTP request or database), and this file serves it with the shipped
// `server/public/css/mezzanine.css`. The page's module script is dropped: what is measured is the
// stylesheet's layout of the view, and the camera reads that same box (`main.js`'s `surface()`).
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
//   is never cut to nothing; and a stacked list shows its first card in the window.
//   **open** — opening the first section does not change the drawing's height.
//   **panel** — the drill-down card, opened, starts at or below the camera row's bottom, so what the page says
//   above the room and the camera's controls stay in view while it is open (review r1 MINOR-2).
//   **fill** — the drawing spans the page's width, less a dock beside it.
//   **menu** — the page header's account menu, opened, lies wholly inside the window for every viewer of
//   `MENU_VIEWERS` at every width of `MENU_WIDTHS`. The header wraps where its words stop fitting, so the button the
//   card hangs from lands somewhere else at each; a short address is its own case, since only a button narrower than
//   the card lets it reach past the window's left edge.
//   **health** — the header's health line on both floor routes, its readings opened, for every viewer of
//   `HEALTH_VIEWERS` at the same widths: the pill and the panel lie wholly inside the window, neither cuts its text, and
//   the page gains no sideways scroll. The pill carries the longest text and a short one, both from the shipped
//   `floor/status-strip.js`, since its width decides which row of the header it lands on.
//   **attention** — the header's count of who needs a person, its list open, on both floor routes and the lobby at the
//   same widths, beside the longest health line: the count and the list lie wholly inside the window.
//   **problem** — a problem line under the header, on a 390 × 844 window, is as wide as its text needs: nothing cut.
//   **surface** — at `docs/design/FLOOR.md` § 12's reference viewport with no notice shown, the drawing's box is
//   the page surface that row states (card#11045 PR-E): the camera's fit there is measured on that surface by
//   `TheCameraMovesTheViewerAndNeverTheFleetTest`'s `camera_page` run, so a chrome change that moves the drawing's
//   height reds here until the row, the run and the fit are re-measured.
//
// SELFTEST: each check is planted in a copy of the stylesheet (never in the shipped file) and must red;
// the shipped sheet must be green under the same runs.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { figure, referenceViewport, viewportRow } from './fixture-run.mjs';
import { browser, findChrome } from './headless-chromium.mjs';
import { healthLine, pillWord, statusStrip } from '../../server/public/js/floor/status-strip.js';
import { DOCKS, NARROW_PX } from '../../server/public/js/desk/roster.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SHEET = join(HERE, '..', '..', 'server', 'public', 'css', 'mezzanine.css');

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

const WINDOWS = [
  ...[500, 800, 1000, 1341, 1800, 2400].map((h) => ({ w: 1400, h, notices: 0 })),
  ...[560, 700, 900, 1600].map((h) => ({ w: 390, h, notices: 0 })),
  { w: 1400, h: 1000, notices: 3 },
  { w: 1440, h: 2200, notices: 2 },
  { w: 390, h: 700, notices: 2 },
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
  const fleet = { db: 'ok', fold: 'ok', sweep: 'ok', sweep_last_run_at: at, ingest_last_receipt_at: at, seats_total: 16, seats_live: 14, ...input.fleet };
  const line = healthLine({ feed, fleet, strip: statusStrip(feed, fleet), last_read: at, discrepancy: null, layout_failure: null, map_failed: false, undrawn: false, art_failed: false, ...input.line });

  return { pill: line.pill, word: pillWord(line), tone: line.tone, problems: line.problems.map(({ text }) => text) };
}

const NORMAL = healthOf({ line: { picture: 'live' } });
const LONGEST = healthOf({ feed: { mode: 'down', down_cause: 'silent', silent: true }, fleet: { fold: 'lagging' }, line: { picture: 'polling', art_failed: true } });
const STOPPED = healthOf({ fleet: { seats_live: 0 }, line: { picture: 'live' } });

/** Whose floor header the health line stands in: both routes, a long and a short address, floor name and pill. */
const HEALTH_VIEWERS = ['/', '/3d'].flatMap((path) => [LONG_ADDRESS, 'a@b.co'].flatMap((email) =>
  ['The long named floor of ops', 'aimla'].flatMap((floor) => [LONGEST, NORMAL].map((health) => ({ path, email, floor, admin: true, health })))));

/** One plant per check: [anchor in the sheet, replacement]. */
const PLANTS = {
  gap: ['    min-height: 320px;\n', '    min-height: 320px;\n    max-height: 1200px;\n'],
  hint: ['.floor-hint-row {\n    flex: 0 0 24px;', '.floor-hint-row {\n    flex: 0 0 40px;'],
  fold: ['    flex-direction: column;\n    height: 100dvh;', '    flex-direction: column;\n    height: calc(100dvh - 56px);'],
  dock: ['.floor-shared[data-dock="strip"] {\n    --dock: 64px;', '.floor-shared[data-dock="strip"] {\n    --dock: 80px;'],
  open: ['max(344px, 100% - var(--dock)) var(--dock);\n    grid-auto-rows', 'minmax(344px, 1fr) var(--dock);\n    grid-auto-rows'],
  panel: ['.floor-stage > #floor-panel {\n    top: 12px;', '.floor-stage > #floor-panel {\n    top: -120px;'],
  fill: ['#floor-drawing {\n    flex: 1 1 0;', '#floor-drawing {\n    width: 60% !important;\n    flex: 1 1 0;'],
  menu: ['    justify-content: flex-end;\n    gap: 6px 16px;', '    gap: 6px 16px;'],
  health: ['.attention {\n    min-width: 0;\n}', '.attention {\n    min-width: 0;\n}\n\n.health {\n    position: relative;\n}'],
  attention: ['    width: min(340px, calc(100% - 2 * var(--gutter)));', '    width: 340px;'],
  problem: ['    line-height: 1.35;\n    overflow-wrap: anywhere;', '    line-height: 1.35;\n    overflow: hidden;\n    text-overflow: ellipsis;\n    white-space: nowrap;'],
  surface: ['.floor-hint-row {\n    flex: 0 0 24px;', '.floor-hint-row {\n    flex: 0 0 24px;\n    margin-bottom: 8px;'],
};

function page(view) {
  const html = execFileSync('php', [join(HERE, 'render-floor-view.php'), view], { encoding: 'utf8' });

  return html
    .replace(/<script type="module"[^>]*><\/script>/g, '')
    .replace(/href="[^"]*\/css\/mezzanine\.css\?v=\d+"/, 'href="/css/mezzanine.css"')
    .replace('</body>', '<script>document.title = "ready";</script></body>');
}

/** @param {Record<string, string>} pages the HTML at each path */
function serve(pages, sheet) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (Object.hasOwn(pages, path)) { res.writeHead(200, { 'content-type': 'text/html' }); res.end(pages[path]); return; }
    if (path === '/css/mezzanine.css') { res.writeHead(200, { 'content-type': 'text/css' }); res.end(sheet); return; }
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
    document.getElementById('floor-health').hidden = false;
    document.getElementById('floor-health-pill').dataset.tone = health.tone;
    document.getElementById('floor-health-text').textContent = health.pill;
    document.getElementById('floor-health-word').textContent = health.word;
    for (const id of ['floor-health-notice', 'floor-discrepancy', 'floor-art', 'floor-last-message']) {
      document.getElementById(id).textContent = health.pill;
      document.getElementById(id).hidden = false;
    }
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
  check: 'health', viewers: HEALTH_VIEWERS, selector: '#floor-health',
  judge: async (b, width) => await outside(b, '#floor-health-pill', width) ?? await outside(b, '.health-panel', width)
    ?? await b.evaluate(`(() => {
      const cut = ['#floor-health-pill', '.health-panel'].filter((s) => { const e = document.querySelector(s); return e.scrollWidth > e.clientWidth; });
      if (cut.length > 0) return cut.join(' and ') + ' cuts its text';
      return document.documentElement.scrollWidth > innerWidth ? 'the page scrolls sideways' : null;
    })()`),
};

const ATTENTION = {
  check: 'attention', selector: '#attention',
  viewers: [...HEALTH_VIEWERS.filter(({ health }) => health === LONGEST), ...MENU_VIEWERS.filter(({ path }) => path === '/dashboard')],
  judge: async (b, width) => await outside(b, '#attention-count', width) ?? await outside(b, '#attention-list', width),
};

/** A problem line on a phone's window: its text needs no more width than the line has. */
async function problemDefects(chrome, url) {
  const b = await browser(chrome, 390, 844, 'ready');

  try {
    await b.load(url);
    const { needs, has } = await b.evaluate(`((lines) => {
      const list = document.getElementById('floor-problems');
      list.replaceChildren(...lines.map((textContent) => Object.assign(document.createElement('li'), { textContent })));
      list.hidden = false;
      return { needs: list.firstChild.scrollWidth, has: list.firstChild.clientWidth };
    })(${JSON.stringify(STOPPED.problems)})`);

    return needs === has ? [] : [['problem', `390x844: a problem line ${has} px wide holds ${needs} px of text`]];
  } finally {
    b.close();
  }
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

  if (run.stacked && m.drawing.height > m.min + 0.5 && m.card.bottom > m.vh) {
    out.push(['dock', `${at}: the first card ends ${(m.card.bottom - m.vh).toFixed(1)} px below the window`]);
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

  if (m.panel.top < m.camera.bottom - 0.5) {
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

    found.push(...await sweepDefects(chrome, url, MENU), ...await sweepDefects(chrome, url, HEALTH), ...await sweepDefects(chrome, url, ATTENTION), ...await problemDefects(chrome, url));
  } finally {
    server.close();
  }

  return found;
}

const chrome = findChrome();

if (chrome === null) {
  console.error('FAIL — no Chromium: pass --chrome <path>, set $CHROME, or install one under ~/.cache/ms-playwright. A missing browser is a failure, never a skip.');
  process.exit(1);
}

const pages = { '/': page('floor'), '/3d': page('floor3d'), '/dashboard': page('dashboard') };
const shipped = readFileSync(SHEET, 'utf8');
const shippedDefects = await judge(chrome, pages, shipped);

for (const [, line] of shippedDefects) console.log(`DEFECT ${line}`);

let failed = shippedDefects.length > 0;

if (process.argv.includes('--selftest')) {
  for (const [check, [anchor, replacement]] of Object.entries(PLANTS)) {
    if (shipped.split(anchor).length !== 2) {
      console.log(`SELFTEST ${check}: the plant's anchor is not in the sheet exactly once — it would plant nothing`);
      failed = true;
      continue;
    }

    const caught = (await judge(chrome, pages, shipped.replace(anchor, replacement))).filter(([c]) => c === check);
    console.log(`SELFTEST ${check}: ${caught.length > 0 ? `caught (${caught[0][1]})` : 'NOT CAUGHT'}`);
    failed ||= caught.length === 0;
  }
}

console.log(failed ? 'FAIL' : `PASS — ${RUNS.length} runs, the account menu for ${MENU_VIEWERS.length} viewers, the health line for ${HEALTH_VIEWERS.length} and the count of who needs a person for ${ATTENTION.viewers.length} at ${MENU_WIDTHS.length} widths${process.argv.includes('--selftest') ? `, ${Object.keys(PLANTS).length} plants caught` : ''}`);
process.exit(failed ? 1 : 0);
