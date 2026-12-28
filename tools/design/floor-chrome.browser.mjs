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
// the room grows), so this sentence is never wider than `RUNS` covers.
//
// ⛔ WHAT IS MEASURED, PER RUN, and each is a defect when it fails:
//   **gap** — the first section's top against the bottom of the gesture hint's row, and that row's top
//   against the drawing's bottom: each pair must touch, at every height (the tall-viewport gap card#11045's
//   review r1 found: a capped drawing left the leftover height empty).
//   **hint** — the gesture hint's row under the drawing (card#11045 PR-B) is its 24 px, offered or not.
//   **fold** — while the drawing stands above its own `min-height`, the first section starts exactly at the
//   window's bottom edge; at its floor, the drawing is exactly that floor and the section sits lower, which
//   is the floor's purpose (a room too short to use is worse).
//   **panel** — the drill-down card, opened, starts at or below the camera row's bottom, so the strip and
//   the camera's controls stay in view while it is open (review r1 MINOR-2).
//   **fill** — the drawing spans the page's width.
//   **menu** — the page header's account menu, opened, lies wholly inside the window for every viewer of
//   `MENU_VIEWERS` at every width of `MENU_WIDTHS`. The header wraps where its words stop fitting, so the button the
//   card hangs from lands somewhere else at each; a short address is its own case, since only a button narrower than
//   the card lets it reach past the window's left edge.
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

const HERE = dirname(fileURLToPath(import.meta.url));
const SHEET = join(HERE, '..', '..', 'server', 'public', 'css', 'mezzanine.css');

/** § 12's reference viewport and the page surface its viewport row states at it. */
function statedSurface() {
  const page = /on the page at this viewport the drawing is \*\*([\d,]+) × ([\d,]+) CSS px\*\*/.exec(viewportRow());
  if (page === null) {
    console.error('FAIL — § 12\'s viewport row states no page surface in the form this tool reads');
    process.exit(1);
  }

  return { ...referenceViewport(), drawing: { w: figure(page[1]), h: figure(page[2]) } };
}

const STATED = statedSurface();

const RUNS = [
  { w: STATED.w, h: STATED.h, notices: 0, surface: STATED.drawing },
  ...[500, 800, 1000, 1341, 1800, 2400].map((h) => ({ w: 1400, h, notices: 0 })),
  ...[560, 700, 900, 1600].map((h) => ({ w: 390, h, notices: 0 })),
  { w: 1400, h: 1000, notices: 3 },
  { w: 1440, h: 2200, notices: 2 },
  { w: 390, h: 700, notices: 2 },
];

/** The widths the account menu is opened at, from a small phone to a desktop. */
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

/** One plant per check: [anchor in the sheet, replacement]. */
const PLANTS = {
  gap: ['    min-height: 320px;\n', '    min-height: 320px;\n    max-height: 1200px;\n'],
  hint: ['.floor-hint-row {\n    flex: 0 0 24px;', '.floor-hint-row {\n    flex: 0 0 40px;'],
  fold: ['    min-height: 100dvh;', '    min-height: calc(100dvh - 56px);'],
  panel: ['.floor-stage > #floor-panel {\n    top: 12px;', '.floor-stage > #floor-panel {\n    top: -120px;'],
  fill: ['#floor-drawing {\n    flex: 1 1 0;', '#floor-drawing {\n    width: 60% !important;\n    flex: 1 1 0;'],
  menu: ['    justify-content: flex-end;\n    gap: 6px 16px;', '    gap: 6px 16px;'],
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

// In the page: show `notices` notices, open the drill-down, and read every box the checks judge.
const MEASURE = (notices) => `(() => {
  const list = document.getElementById('floor-notices');
  list.replaceChildren(...Array.from({ length: ${notices} }, (_, i) => Object.assign(document.createElement('li'), { textContent: 'notice ' + i })));
  list.hidden = ${notices} === 0;
  document.getElementById('floor-camera').hidden = false;
  const panel = document.getElementById('floor-panel');
  panel.hidden = false;
  const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, width: r.width, height: r.height }; };
  const drawing = document.getElementById('floor-drawing');
  return {
    vh: innerHeight,
    vw: document.documentElement.clientWidth,
    min: parseFloat(getComputedStyle(drawing).minHeight),
    drawing: box(drawing),
    section: box(document.querySelector('.floor-section')),
    hint: box(document.querySelector('.floor-hint-row')),
    camera: box(document.querySelector('.floor-camera-row')),
    panel: box(panel),
  };
})()`;

// In the page: one viewer's words in the header, with the menu open.
const openMenu = (viewer) => `(({ email, floor, admin }) => {
  if (floor !== undefined) {
    const here = document.getElementById('nav-floor');
    here.textContent = floor;
    if (admin) here.after(Object.assign(document.createElement('a'), { href: '/admin', textContent: 'Admin' }));
    document.getElementById('floor-fleet-counts').textContent = 'building: 12 seats · 9 live';
  }
  document.querySelector('.account-menu > summary > span').textContent = email;
  document.querySelector('.account-menu').open = true;
})(${JSON.stringify(viewer)})`;

/** Each viewer's open account menu at every width, against the window's four edges. */
async function menuDefects(chrome, url) {
  const out = [];

  for (const viewer of MENU_VIEWERS) {
    const b = await browser(chrome, MENU_WIDTHS[0], MENU_HEIGHT, 'ready');

    try {
      await b.load(new URL(viewer.path, url).href);
      await b.evaluate(openMenu(viewer));

      for (const width of MENU_WIDTHS) {
        await b.page('Emulation.setDeviceMetricsOverride', { width, height: MENU_HEIGHT, deviceScaleFactor: 1, mobile: false });
        const { left, top, right, bottom } = await b.evaluate("document.querySelector('.account-menu-card').getBoundingClientRect().toJSON()");

        if (left < 0 || top < 0 || right > width || bottom > MENU_HEIGHT) {
          out.push(['menu', `${width}x${MENU_HEIGHT} ${JSON.stringify(viewer)}: the open account menu spans x ${left.toFixed(0)}–${right.toFixed(0)}, y ${top.toFixed(0)}–${bottom.toFixed(0)}, past the window's edge`]);
        }
      }
    } finally {
      b.close();
    }
  }

  return out;
}

function defects(m, run) {
  const out = [];
  const at = `${run.w}x${run.h}${run.notices ? ` +${run.notices} notices` : ''}`;
  const near = (a, b) => Math.abs(a - b) < 0.5;

  if (!near(m.hint.top, m.drawing.bottom)) {
    out.push(['gap', `${at}: ${(m.hint.top - m.drawing.bottom).toFixed(1)} px between the drawing's bottom and the hint's row`]);
  }

  if (!near(m.section.top, m.hint.bottom)) {
    out.push(['gap', `${at}: ${(m.section.top - m.hint.bottom).toFixed(1)} px between the hint's row and the first section`]);
  }

  if (!near(m.hint.height, 24)) {
    out.push(['hint', `${at}: the hint's row is ${m.hint.height} px, not 24`]);
  }

  if (m.drawing.height > m.min + 0.5 && !near(m.section.top, m.vh)) {
    out.push(['fold', `${at}: the first section starts ${(m.vh - m.section.top).toFixed(1)} px above the window's bottom, not at it`]);
  }

  if (m.drawing.height < m.min - 0.5) {
    out.push(['fold', `${at}: the drawing is ${m.drawing.height} px, under its own floor ${m.min}`]);
  }

  if (m.panel.top < m.camera.bottom - 0.5) {
    out.push(['panel', `${at}: the drill-down starts ${(m.camera.bottom - m.panel.top).toFixed(1)} px above the camera row's bottom, over the strip and the controls`]);
  }

  if (!near(m.drawing.width, m.vw)) {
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
        const m = await b.evaluate(MEASURE(run.notices));
        found.push(...defects(m, run));
      } finally {
        b.close();
      }
    }

    found.push(...await menuDefects(chrome, url));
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

const pages = { '/': page('floor'), '/dashboard': page('dashboard') };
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

console.log(failed ? 'FAIL' : `PASS — ${RUNS.length} runs, the account menu at ${MENU_WIDTHS.length} widths for ${MENU_VIEWERS.length} viewers${process.argv.includes('--selftest') ? `, ${Object.keys(PLANTS).length} plants caught` : ''}`);
process.exit(failed ? 1 : 0);
