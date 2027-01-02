// THE STATS PAGE IN A PHONE's WINDOW AND ACROSS THE WIDTH SWEEP — `floor-chrome.browser.mjs`'s rows for `/stats`: the served
// page with its own modules, over the invented record below, and what `docs/design/plan-16028-stats.md` § 10.5 asks of it.
// `floor-chrome.browser.mjs`'s header states what each check here measures.

import { browser } from './headless-chromium.mjs';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The steps' buckets, in ms; a month is as good as any thirty days here. */
const STEP = { '5m': HOUR / 12, '1h': HOUR, '1d': DAY, '1w': 7 * DAY, '1mo': 30 * DAY };

/** Labels as long as the wire lets one be (a helper's type 32 letters, a model 48), and the longest words an error has. */
const LABELS = {
  error: ['unrecognised', 'oauth_org_not_allowed', 'rate_limit'],
  helper_type: ['general-purpose', 'a-helper-type-as-long-as-it-gets', 'coder'],
  model: ['a-model-whose-name-is-as-long-as-the-wire-lets-it', 'a-short-one'],
};

const AGENTS = Array.from({ length: 16 }, (_, i) => ({
  key: `agent-${i}`, seat_id: i === 3 ? 'a-long-named-agent-of-operations' : `agent-${i}`, retired: i === 5, species: ['owl', 'fox', 'cat', 'otter'][i % 4],
}));

/** How much of each measure one hour holds, by the bucket's place: enough of everything that no chart is empty. */
const PER_HOUR = {
  seen_ms: 9.5 * HOUR, working_ms: 5 * HOUR, idle_ms: 2 * HOUR, blocked_ms: 1.4 * HOUR, stalled_ms: 0.4 * HOUR, helper_ms: 7 * HOUR,
  helpers_started: 13, turns: 160, turns_errored: 3, tool_calls: 2100, tool_calls_failed: 40, asks: 6, asks_answered: 5, compactions: 2,
  sessions_started: 4, late_events: 1, ask_wait_ms: 0.7 * HOUR, samples: 90, agents_with_working: 11,
};

/** How many times as large the fleet is where it is read by the week: its numbers of agents reach four figures there. */
const BY_THE_WEEK = 120;

/** The record begins this long before now, and nothing of these hours before now was collected. */
const BEGAN = 60 * DAY;
const GAP = [9 * HOUR, 5 * HOUR];

/** What the server answers a read of the Stats page's, `null` for any other address. */
export function statsAnswer({ pathname, searchParams }, now = Date.now()) {
  if (!['/api/stats/agents', '/api/stats/series'].includes(pathname)) return null;

  const [step, by] = [searchParams.get('step'), searchParams.get('by')];
  const [from, to] = ['from', 'to'].map((end) => Date.parse(searchParams.get(end)));
  // The last agent came with the record: a range from before it has none of it.
  if (pathname === '/api/stats/agents') return { agents: to < now - BEGAN ? AGENTS.slice(0, -1) : AGENTS };

  const ms = STEP[step];
  const at = (time) => new Date(time).toISOString();
  const collected = (start) => {
    const missed = Math.max(0, Math.min(start + ms, now - GAP[1]) - Math.max(start, now - GAP[0]));

    return Math.round(Math.max(0, Math.min(start + ms, now) - Math.max(start, now - BEGAN) - missed));
  };
  const buckets = [];

  for (let start = Math.floor(from / ms) * ms; start < to; start += ms) {
    buckets.push({ start: at(start), label_date: at(start).slice(0, 10), ms, collected_ms: collected(start) });
  }

  const keys = by === 'total' ? ['total'] : by === 'agent' ? AGENTS.filter((_, i) => i !== 7).map(({ key }) => key) : LABELS[by];
  const measures = [...searchParams.get('measures').split(','), ...by === 'total' ? ['agents_with_working'] : []];
  const fleet = step === '1w' ? BY_THE_WEEK : 1;
  const figure = (measure, { start, collected_ms: held }, k) => {
    const wave = fleet * (1 + 0.6 * Math.sin(Date.parse(start) / (4 * HOUR) + k));

    return held === 0 ? null : Math.round(measure === 'agents_with_working' ? 8 + 5 * wave : PER_HOUR[measure] * wave * held / HOUR / keys.length);
  };

  return {
    step, tz: searchParams.get('tz'), from: at(from), to: at(to),
    collected: { from: at(now - BEGAN), through: at(now), gaps: [], held_by: null, as_of: at(now) },
    buckets,
    series: keys.map((key, k) => ({ key, values: Object.fromEntries(measures.map((measure) => [measure, buckets.map((bucket) => figure(measure, bucket, k))])) })),
  };
}

/** Put in the page beside its own script: the page is ready once every chart of it is drawn. */
export const STATS_READY = `<script type="module">
  const drawn = () => document.querySelectorAll('.stats-chart text').length > 0 && document.querySelector('.dimmed') === null
    && [...document.querySelectorAll('.stats-panel .stats-plot > svg')].length === 9 && [...document.querySelectorAll('.stats-panel .stats-plot > svg')].every((svg) => svg.children.length > 1)
    && document.querySelector('#stats-overview').children.length > 0 && document.querySelectorAll('#stats-agents img[src]').length > 0;
  const wait = setInterval(() => { if (drawn()) { clearInterval(wait); document.title = 'ready'; } }, 30);
</script>`;

/** The plants, each under its check's name and, for a check's second, a word more: [the file under `server/public`, its text, what takes that text's place, the windows it must red at]. */
export const statsPlants = ([upright, side]) => {
  const css = 'css/mezzanine.css';

  return {
    'stats-sideways': [css, '.stats-table-box {\n    max-height: 420px;\n    overflow: auto;', '.stats-table-box {\n    max-height: 420px;', [upright]],
    'stats-letters': ['js/stats/stats-hours.js', 'const ROW = 18;', 'const ROW = 0;', [upright]],
    'stats-letters figures': ['js/stats/stats-view.js', 'left: Math.ceil(FIGURE_GAP + 4 * FIGURE)', 'left: 34', [upright, side]],
    'stats-press': [css, '@media (max-width: 699.98px), (max-height: 440px) {\n    .stats', '@media (max-width: 699.98px) {\n    .stats', [side]],
    'stats-hint': [css, '@media (pointer: coarse) {\n    .stats-by-mouse', '@media (pointer: none) {\n    .stats-by-mouse', [upright, side]],
    'stats-hint mouse': [css, '@media (pointer: coarse) {\n    .stats-by-mouse', '@media all {\n    .stats-by-mouse'],
    'stats-row': [css, '        grid-template-columns: repeat(2, minmax(0, 1fr));', '        grid-template-columns: 1fr;', [upright]],
    'stats-sheet': [css, '        max-height: 60dvh;\n        margin: 0;', '        max-height: 80dvh;\n        margin: 0;', [upright]],
    'stats-window': [css, '        max-height: calc(100dvh - 16px);', '        max-height: none;', [side]],
    'stats-sight': ['js/stats/stats-sheet.js', '[narrow, plot], ', '', [upright]],
    'stats-shut': ['js/stats/stats-sheet.js', "shut.addEventListener('click', close);", '', [upright]],
    'stats-finger': [css, '    touch-action: pan-y;\n    cursor: grab;', '    touch-action: none;\n    cursor: grab;', [upright, side]],
    'stats-finger auto': [css, '    touch-action: pan-y;\n    cursor: grab;', '    touch-action: auto;\n    cursor: grab;', [upright, side]],
    'stats-finger across': ['js/stats/stats-moves.js', 'drag: (dx) => { acts.pan(across(-dx)); },', 'drag: () => {},', [upright, side]],
    'stats-handed': ['js/wire/camera-gestures.js', 'event.target === element && ', '', [upright]],
    'stats-click': [css, '#stats-chart > * {\n    pointer-events: none;', '#stats-chart > * {\n    pointer-events: auto;'],
    'stats-stands': [css, '        min-height: 2.9em;\n        margin-left: 0;', '        margin-left: 0;', [upright]],
    'stats-stands readout': [css, '        min-height: 4.35em;\n', '', [upright]],
    'stats-one': ['js/stats/stats-sheet.js', '            if (narrow.matches) {\n                filter.open = false;\n            }\n', '', [upright]],
    'stats-keys stop': ['js/stats/stats-moves.js', 'others.timed.forEach(', 'others.timed.slice(1).forEach('],
    'stats-keys': ['js/stats/stats-moves.js', 'step: (by) => pointAt(number() + by),', 'step: (by) => on.svg === chart && pointAt(number() + by),'],
    'stats-keys sight': ['js/stats/stats-card.js', "            el('plot').scrollIntoView({ block: 'nearest' });\n", ''],
    'stats-kept': ['js/wire/page-element.js', "if (!on.isConnected || on.disabled || on.closest('[hidden]') !== null) {", 'if (false) {'],
    'stats-kept disabled': ['js/wire/page-element.js', ' || on.disabled', ''],
    'stats-kept agent': ['js/stats/stats-page.js', "keepKeyboard(doc, () => paint(rows, picture), () => el('filter-words').parentElement);", 'paint(rows, picture);'],
    'stats-ring': [css, '.stats-card :focus-visible {\n    outline-color: var(--stats-helpers);', '.stats-card :focus-visible {'],
    'stats-turned': ['js/stats/stats-sheet.js', "    [narrow, short].forEach((size) => size.addEventListener('change', shutCard));\n", '', [upright, side]],
  };
};

// In the page: what is wrong with the letters of its drawings and with its width, as it stands.
const ACROSS = `(() => {
  const out = [];
  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > wide) out.push(['stats-sideways', 'the page is ' + document.documentElement.scrollWidth + ' px wide']);
  for (const svg of document.querySelectorAll('#stats-body svg:has(text)')) {
    const room = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')].map((text) => ({ said: text.textContent, box: text.getBoundingClientRect() }));
    const name = svg.getAttribute('aria-label');
    texts.forEach(({ said, box }, i) => {
      if (box.left < room.left - 1 || box.right > room.right + 1 || box.top < room.top - 1 || box.bottom > room.bottom + 1) out.push(['stats-letters', name + ': "' + said + '" is cut']);
      for (const other of texts.slice(i + 1)) {
        if (box.left < other.box.right && other.box.left < box.right && box.top < other.box.bottom - 1 && other.box.top < box.bottom - 1) out.push(['stats-letters', name + ': "' + said + '" and "' + other.said + '" overlap']);
      }
    });
  }
  return out;
})()`;

/** Two frames, in which the page draws its charts at a new width. */
const DRAWN = 'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))';

/** Waits until `test` holds in the page. */
async function until(b, test, what) {
  for (let i = 0; i < 100; i += 1) {
    if (await b.evaluate(test)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`the stats page never showed ${what}`);
}

/** One finger put down at the first place, moved to the last, and lifted, once it has stood still for `rest` ms. */
async function finger(b, from, to = from, rest = 0) {
  const at = (x, y) => [{ x, y }];
  await b.page('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...from) });
  for (let i = 1; i <= 10 && to !== from; i += 1) {
    await b.page('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(...from.map((v, axis) => v + (to[axis] - v) * i / 10)) });
  }
  await new Promise((resolve) => setTimeout(resolve, rest));
  await b.page('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The box of the first element a selector finds. */
const boxOf = (b, selector) => b.evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);

/** Whether the middle of an element is what a press there would meet. */
const reachable = (b, id) => b.evaluate(`(() => { const e = document.getElementById('${id}'); const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`);

const setFilter = (b, open) => b.evaluate(`document.getElementById('stats-filter').open = ${open}`).then(() => b.evaluate(DRAWN));
const filterOpen = (b) => b.evaluate(`document.getElementById('stats-filter').open`);
const cardOpen = (b) => b.evaluate(`!document.getElementById('stats-drill').hidden`);
const focusOn = (b, selector) => b.evaluate(`document.querySelector('${selector}').focus({ preventScroll: true })`);

async function tap(b, selector) {
  const { left, top, width, height } = await boxOf(b, selector);
  await finger(b, [left + width / 2, top + height / 2]);
  await b.evaluate(DRAWN);
}

async function key(b, name, text) {
  const code = { key: name, code: name, windowsVirtualKeyCode: { Tab: 9, Enter: 13, Escape: 27, ArrowLeft: 37 }[name] };
  await b.page('Input.dispatchKeyEvent', { type: 'keyDown', ...code, ...(text ? { text } : {}) });
  await b.page('Input.dispatchKeyEvent', { type: 'keyUp', ...code });
  await b.evaluate(DRAWN);
}

/** A tap on the chart `across` pixels from its left side, and its card once the agents are in it. */
async function openCard(b, across) {
  const { left, top, height } = await boxOf(b, '#stats-chart');
  await finger(b, [left + across, top + height / 2]);
  // A card that is shut keeps the list it last had.
  await until(b, `!document.getElementById('stats-drill').hidden && document.querySelectorAll('#stats-drill-agents li').length === ${AGENTS.length}`, 'the agents of a bar');
}

/** A sheet runs across the window's foot and leaves a third of the window over itself. */
function sheetDefects(what, r, { w, h }) {
  return Math.abs(r.bottom - h) > 0.5 || r.left > 0.5 || r.right < w - 0.5 || r.top < h / 3
    ? [['stats-sheet', `${what} spans x ${r.left}–${r.right}, y ${r.top.toFixed(0)}–${r.bottom.toFixed(0)}: no sheet from the foot that leaves a third of the window`]] : [];
}

/** The shown controls a selector finds that are smaller than a finger needs. */
async function pressDefects(b, selector, { press }) {
  const all = await b.evaluate(`[...document.querySelectorAll('${selector}')].filter((e) => e.getClientRects().length > 0).map((e) => { const { width, height } = e.getBoundingClientRect(); return { what: e.id || e.textContent.trim().slice(0, 30), width, height }; })`);
  const small = all.filter(({ width, height }) => width < press - 0.5 || height < press - 0.5)
    .map(({ what, width, height }) => ['stats-press', `${what} is ${width.toFixed(0)} × ${height.toFixed(0)} px, under ${press}`]);

  return all.length < 5 ? [['stats-press', `only ${all.length} controls are shown`], ...small] : small;
}

/** The line under the chart that says how it is moved: a finger's ways to a finger, and the wheel and the keys to a mouse. */
async function hintDefects(b, isTouched) {
  const said = await b.evaluate(`document.getElementById('stats-keys').innerText`);

  return /finger/.test(said) === isTouched && /wheel|keyboard/.test(said) === !isTouched ? [] : [['stats-hint', `${isTouched ? 'a finger' : 'a mouse'} is told "${said}"`]];
}

/** Which charts and tiles share a row. */
async function rowDefects(b, { isNarrow }) {
  const out = [];
  const [tiles, charts] = await b.evaluate(`['.stats-tiles > li', '.stats-card'].map((s) => {
    const tops = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).map((e) => Math.round(e.getBoundingClientRect().top));
    return Math.max(...tops.map((top) => tops.filter((t) => t === top).length));
  })`);
  if (tiles !== (isNarrow ? 2 : 4)) out.push(['stats-row', `${tiles} tiles stand in a row`]);
  if (isNarrow && charts !== 1) out.push(['stats-row', `${charts} charts stand in a row`]);
  if ((await boxOf(b, '#stats-strip')).height < 1) out.push(['stats-row', 'the overview strip is not shown']);

  return out;
}

/** The newest bar's card, which is the tallest, the chart standing at the window's foot when it is pressed. It is left open. */
async function cardDefects(b, at) {
  await b.evaluate(`window.scrollBy(0, document.getElementById('stats-chart').getBoundingClientRect().bottom - innerHeight)`);
  await openCard(b, (await boxOf(b, '#stats-chart')).width - 18);

  const [card, plot] = [await boxOf(b, '#stats-drill'), await boxOf(b, '#stats-plot')];
  const out = await pressDefects(b, '#stats-drill button', at);
  if (card.left < -0.5 || card.top < -0.5 || card.right > at.w + 0.5 || card.bottom > at.h + 0.5) out.push(['stats-window', `the bar's card spans y ${card.top.toFixed(0)}–${card.bottom.toFixed(0)}, not inside the window`]);
  for (const id of ['stats-drill-shut', 'stats-drill-finer']) if (!await reachable(b, id)) out.push(['stats-window', `#${id} cannot be pressed`]);
  if (!at.isNarrow) return out;

  out.push(...sheetDefects('the bar\'s card', card, at));
  if (plot.top < -0.5 || plot.bottom > card.top + 0.5) out.push(['stats-sight', `the chart spans y ${plot.top.toFixed(0)}–${plot.bottom.toFixed(0)}, not whole over its card at ${card.top.toFixed(0)}`]);

  return out;
}

/** With a bar's card open: the filter opened, shut by Escape, and opened again by the keyboard with a card opened after it. */
async function oneSheetDefects(b) {
  const out = [];
  await setFilter(b, true);
  if (await cardOpen(b)) out.push(['stats-one', 'the filter opens under the bar\'s card']);
  await focusOn(b, '#stats-all');
  await key(b, 'Escape');
  if (await filterOpen(b) || await b.evaluate(`document.activeElement.tagName !== 'SUMMARY'`)) out.push(['stats-shut', 'Escape does not shut the filter and give its line the keyboard']);

  await setFilter(b, false);
  await focusOn(b, '#stats-filter > summary');
  await key(b, 'Enter', '\r');
  if (!await filterOpen(b)) out.push(['stats-one', 'Enter does not open the filter']);
  await focusOn(b, '#stats-chart');
  await key(b, 'Enter', '\r');
  if (!await cardOpen(b)) out.push(['stats-one', 'Enter on the chart opens no card']);
  if (await filterOpen(b)) out.push(['stats-one', 'a bar\'s card opens over the filter, which stays open under it']);
  await setFilter(b, false);

  return out;
}

/**
 * One finger: up scrolls the page and leaves the chart, sideways pans the chart and leaves the page, on the page as it is served
 * and again where the chart's shapes take the press. Each move is read once it has ended: a scroll, which runs on after the lift,
 * at its `scrollend`, and a pan when it has written the address.
 */
async function fingerDefects(b) {
  const out = [];
  const centre = () => b.evaluate(`document.getElementById('stats-chart').scrollIntoView({ block: 'center' })`).then(() => b.evaluate(DRAWN));
  const read = () => b.evaluate(`({ range: document.getElementById('stats-range').textContent, y: Math.round(scrollY) })`);
  const ended = (test) => until(b, test, '').then(() => true, () => false);

  await centre();
  const chart = await boxOf(b, '#stats-chart');
  const middle = [chart.left + chart.width / 2, chart.top + chart.height / 2];
  const before = await read();
  await b.evaluate(`window.scrolled = false; addEventListener('scrollend', () => { window.scrolled = true; }, { once: true })`);
  await finger(b, middle, [middle[0], middle[1] - 90]);
  const didScroll = await ended('window.scrolled');
  const up = await read();
  if (!didScroll || up.y <= before.y) out.push(['stats-finger', 'a finger moved up the chart does not scroll the page']);
  if (up.range !== before.range) out.push(['stats-finger', 'a finger moved up the chart moves the chart']);

  /** One finger moved 120 px across the chart, which takes the chart as far and leaves the page, or a defect of `check`'s. */
  async function across(check) {
    await centre();
    const { y } = await read();
    const from = `Date.parse(new URLSearchParams(location.search).get('from'))`;
    await b.evaluate(`window.address = location.search; window.from = ${from}`);
    // Lifted while it moves it would be a flick, and the browser makes no click of a tap that comes soon after one.
    await finger(b, middle, [middle[0] + 120, middle[1]], 100);
    const did = await ended('location.search !== window.address');
    const { hours, band } = await b.evaluate(`({ hours: (window.from - ${from}) / ${HOUR}, band: document.querySelector('#stats-chart .stats-ring').getBBox().width })`);
    if (!did || Math.abs(hours - 120 / band) > 1.5) out.push([check, `a finger moved 120 px across the chart moves it ${hours} bars of ${band} px`]);
    const after = await read();
    if (after.y !== y) out.push([check, `a finger moved across the chart scrolls the page by ${after.y - y} px`]);
  }

  // The stylesheet keeps every press from the shapes. Here they take it, so that on an upright phone the finger comes down on the
  // ring of the press before and what is read is the gesture's own handing over from shape to chart. First of the two, since a
  // drag takes that ring from under the finger's place.
  await b.evaluate(`document.head.append(Object.assign(document.createElement('style'), { id: 'shapes-pressed', textContent: '#stats-chart > * { pointer-events: auto; }' }))`);
  await across('stats-handed');
  await b.evaluate(`document.getElementById('shapes-pressed').remove()`);
  await across('stats-finger');

  for (const id of ['stats-chart', 'stats-overview']) {
    const left = await b.evaluate(`getComputedStyle(document.getElementById('${id}')).touchAction`);
    if (left !== 'pan-y') out.push(['stats-finger', `#${id} leaves the browser "${left}" of a finger's moves, not pan-y`]);
  }

  return out;
}

/** A mouse pressed on the tallest bar and let go after the chart was drawn again in between, as it is when more of the record comes: its card opens. */
async function clickDefects(b) {
  await b.evaluate(`document.getElementById('stats-chart').scrollIntoView({ block: 'center' })`);
  const at = await b.evaluate(`(() => {
    const boxes = [...document.querySelectorAll('#stats-chart > *')].map((shape) => shape.getBoundingClientRect()).filter(({ width }) => width > 4 && width < 60);
    const { left, top, width, height } = boxes.sort((one, other) => other.height - one.height)[0];
    return { x: left + width / 2, y: top + height / 2 };
  })()`);
  const mouse = (type, buttons) => b.page('Input.dispatchMouseEvent', { type, ...at, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });

  await mouse('mouseMoved', 0);
  await mouse('mousePressed', 1);
  await b.evaluate(`window.shape = document.querySelector('#stats-chart > *'); document.getElementById('stats-plot').style.width = document.getElementById('stats-plot').clientWidth - 1 + 'px'`);
  await until(b, '!window.shape.isConnected', 'its chart again at a new width');
  await mouse('mouseReleased', 0);
  await b.evaluate(DRAWN);
  const out = await cardOpen(b) ? [] : [['stats-click', 'a press on a bar that the chart is drawn again under opens no card']];
  await b.evaluate(`document.getElementById('stats-drill-shut').click(); document.getElementById('stats-plot').style.width = ''`);
  await b.evaluate(DRAWN);

  return out;
}

/** The words over the chart that change as it is moved, at their shortest and at their longest for a bar collected up to now. */
const WORDS = {
  'stats-range': ['Fri 1 Jan, 11:11 — Sat 2 Jan, 11:11', 'Wed 30 Sep, 00:00 — Thu 31 Dec, 00:00 · your local time'],
  'stats-reading': ['Fri 1 Jan, 11:11 – 11:16 · not collected', 'Wed 30 Sep, 00:00 – 01:00 · 10.8 working on average · 16 worked · 10.8 helpers running · so far'],
};

/** The chart stands in one place on an upright phone from the one to the other: what moves it moves it under the finger. */
async function standsDefects(b) {
  const heights = await b.evaluate(`Object.entries(${JSON.stringify(WORDS)}).map(([id, texts]) => {
    const line = document.getElementById(id);
    const was = line.textContent;
    const tops = texts.map((text) => { line.textContent = text; return document.getElementById('stats-chart').getBoundingClientRect().top + scrollY; });
    line.textContent = was;
    return [id, Math.round(tops[1] - tops[0])];
  })`);

  return heights.filter(([, moved]) => moved !== 0).map(([id, moved]) => ['stats-stands', `the words of #${id} put the chart ${moved} px lower at their longest`]);
}

/** The filter opened by a finger, and its two ways out by one. */
async function filterDefects(b, at) {
  const out = [];
  await b.evaluate(`document.getElementById('stats-filter').scrollIntoView()`);
  await tap(b, '#stats-filter > summary');
  if (!await filterOpen(b)) out.push(['stats-shut', 'the filter does not open']);
  out.push(...await pressDefects(b, '#stats-body :is(button, summary, .stats-filter label)', at));
  if (!at.isNarrow) return out;

  out.push(...sheetDefects('the agent filter', await boxOf(b, '.stats-filter-list'), at));
  if (await reachable(b, 'stats-filter-shut')) await tap(b, '#stats-filter-shut');
  if (await filterOpen(b)) out.push(['stats-shut', 'the filter\'s button does not shut it']);
  await setFilter(b, true);
  await finger(b, [at.w / 2, at.h * 0.2]);
  if (await filterOpen(b)) out.push(['stats-shut', 'a press over the sheet does not shut it']);

  return out;
}

/** The phone turned with a bar's card open, on its side with the filter open as well, and turned back. */
async function turnedDefects(b, { w, h, isNarrow }) {
  const out = [];
  const turn = async (width, height) => { await b.page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await b.evaluate(DRAWN); };

  await setFilter(b, !isNarrow);
  await b.evaluate(`document.getElementById('stats-chart').scrollIntoView({ block: 'center' })`);
  await openCard(b, (await boxOf(b, '#stats-chart')).width * (isNarrow ? 0.9 : 0.2));
  await turn(h, w);
  if (await cardOpen(b)) out.push(['stats-turned', 'a bar\'s card stays where it was placed when the phone is turned']);
  if (await b.evaluate(`document.activeElement.id`) !== 'stats-chart') out.push(['stats-turned', 'the chart does not get the keyboard back from the card that shut']);
  await turn(w, h);
  await b.evaluate(`document.getElementById('stats-drill-shut').click()`);
  await setFilter(b, false);

  return out;
}

/** The outline of what has the keyboard, where that stands on a card's cream, is at least 3:1 against it. */
async function ringDefects(b) {
  const ring = await b.evaluate(`(() => {
    const e = document.activeElement;
    const card = e.closest('.stats-card');
    if (card === null) return null;
    const { outlineColor, outlineStyle } = getComputedStyle(e);
    const light = (colour) => colour.match(/[\\d.]+/g).slice(0, 3).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const [dark, pale] = [outlineColor, getComputedStyle(card).backgroundColor].map(light).sort((a, z) => a - z);
    return { what: (card.getAttribute('aria-label') ?? card.id) + ' ' + (e.id || e.className.baseVal || e.className || e.localName), outlineStyle, ratio: (pale + 0.05) / (dark + 0.05) };
  })()`);

  return ring === null || (ring.outlineStyle === 'solid' && ring.ratio >= 3) ? [] : [['stats-ring', `${ring.what}: the outline of the keyboard is ${ring.outlineStyle}, ${ring.ratio.toFixed(1)}:1 on its card`]];
}

/**
 * Every chart walked to by Tab from the first: each is met once, ArrowLeft puts its readout on another bucket, and Enter on a
 * smaller one shows the bucket's card, from which Escape leads back to it. What was met is a chart's `aria-label`.
 */
async function keyDefects(b) {
  const out = [];
  const on = () => b.evaluate(`(() => { const e = document.activeElement; const card = e.closest('.stats-card'); return e.matches('svg.stats-chart') ? { name: e.getAttribute('aria-label'), says: card.querySelector('.stats-readout').textContent, seen: e.getBoundingClientRect().top < innerHeight && e.getBoundingClientRect().bottom > 0 } : null; })()`);
  const charts = await b.evaluate(`[...document.querySelectorAll('svg.stats-chart')].map((svg) => svg.getAttribute('aria-label'))`);
  const met = [];

  // A desktop's window, where the card stands beside its bar.
  await b.page('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await b.evaluate(DRAWN);
  await focusOn(b, '#stats-chart');
  // One table open, whose box is then a stop too.
  await b.evaluate(`document.querySelector('.stats-table').open = true`);
  for (let i = 0; i < charts.length * 4; i += 1) {
    const chart = await on();
    out.push(...await ringDefects(b));
    // After the last stop of the page Tab starts again at its first.
    if (met.length > 0 && chart?.name === met[0]) break;
    if (chart !== null) {
      met.push(chart.name);
      await key(b, 'ArrowLeft');
      if ((await on())?.says === chart.says) out.push(['stats-keys', `${chart.name}: an arrow moves nothing`]);
    }
    await key(b, 'Tab');
  }
  await b.evaluate(`document.querySelector('.stats-table').open = false`);
  if (met.join() !== charts.join()) out.push(['stats-keys', `Tab meets ${met.length} charts of ${charts.length}: ${met.join('; ')}`]);

  // The second chart from the end is the last over time: the page is scrolled far below the main chart.
  const name = charts.at(-2);
  await b.evaluate(`document.querySelectorAll('svg.stats-chart')[${charts.length - 2}].focus()`);
  await key(b, 'Enter', '\r');
  const card = await boxOf(b, '#stats-drill');
  if (!await cardOpen(b) || card.top < 0 || card.top > 400) out.push(['stats-keys', `Enter on "${name}" leaves its bar's card at y ${card.top.toFixed(0)}`]);
  await key(b, 'Escape');
  const back = await on();
  if (back?.name !== name || !back.seen) out.push(['stats-keys', `Escape on the card does not lead back to "${name}"`]);

  return out;
}

/**
 * What has the keyboard once the browser's Back and Forward keys, or a press that goes with what it mends, have hidden what had
 * it, disabled it or taken it off the page: the line that says why there is no chart, the sentence in a smaller chart's place,
 * the chart that came, the filter's line where its agent has gone, or the step in use where *later* has come to the present.
 */
async function keptDefects(b) {
  const out = [];
  const nothing = `!document.getElementById('stats-trouble').hidden`;
  const charts = `!document.getElementById('stats-others').hidden && document.querySelector('.dimmed') === null`;
  const helpers = `document.querySelector('.stats-panel[aria-label="Helpers by type"]')`;
  const click = (selector) => b.evaluate(`document.querySelector('${selector}').click()`);
  const expect = async (what, shown, wanted) => {
    await until(b, shown, what);
    await b.evaluate(DRAWN);
    const on = await b.evaluate(`(() => { const e = document.activeElement; return e.matches('${wanted}') ? null : e.id || e.localName; })()`);
    if (on !== null) out.push(['stats-kept', `${what}: the keyboard is on ${on}, not ${wanted}`]);
  };

  await click('#stats-none');
  await until(b, nothing, 'that no agent is chosen');
  await focusOn(b, '#stats-offers button');
  out.push(...await ringDefects(b));
  await key(b, 'Enter', '\r');
  await expect('every agent shown again', charts, '#stats-chart');
  for (const chart of ['#stats-chart', '[aria-label="Helpers by type"] svg.stats-chart']) {
    await b.evaluate(`document.querySelector('${chart}').focus()`);
    await b.evaluate('history.back()');
    await expect(`Back from ${chart} to no agent`, nothing, '#stats-trouble');
    await b.evaluate('history.forward()');
    await expect(`Forward from no agent after ${chart}`, charts, '#stats-chart');
  }

  // A range from before the record began, in which each smaller chart is a sentence.
  const [from, to] = [BEGAN + 40 * DAY, BEGAN + 10 * DAY].map((ago) => new Date(Math.floor(Date.now() / DAY) * DAY - ago).toISOString());
  await b.evaluate(`history.pushState(null, '', '?step=1d&from=${from}&to=${to}'); dispatchEvent(new PopStateEvent('popstate'))`);
  await until(b, `${charts} && ${helpers}.querySelector('.stats-plot').getClientRects().length === 0`, 'a range without a helper');
  await click('#stats-ranges button');
  await until(b, `${charts} && ${helpers}.querySelector('.stats-plot').getClientRects().length > 0`, 'the last day again');
  await focusOn(b, '[aria-label="Helpers by type"] svg.stats-chart');
  await key(b, 'Tab');
  await expect('Tab from a smaller chart', 'true', '[aria-label="Helpers by type"] summary');
  await b.evaluate('history.back()');
  await expect('Back from a chart\'s table to a range without it', `${charts} && ${helpers}.querySelector('.stats-plot').getClientRects().length === 0`, '[aria-label="Helpers by type"] .stats-said');

  // The list of that range lacks the last agent.
  const agents = (count) => `${charts} && document.querySelectorAll('#stats-agents li').length === ${count}`;
  await b.evaluate('history.forward()');
  await until(b, agents(AGENTS.length), 'every agent in the filter');
  await setFilter(b, true);
  await focusOn(b, '#stats-agents li:last-child input');
  await b.evaluate('history.back()');
  await expect('Back from an agent in the filter to a range without it', agents(AGENTS.length - 1), '#stats-filter > summary');
  await setFilter(b, false);

  await click('#stats-ranges button');
  await click('#stats-earlier');
  await focusOn(b, '#stats-later');
  await key(b, 'Enter', '\r');
  await expect('a press on later that reaches the present', `document.getElementById('stats-later').disabled`, '#stats-steps [aria-pressed="true"]');

  return out;
}

/** A week of hours, and every table open. */
async function weekDefects(b) {
  await b.evaluate(`document.querySelectorAll('#stats-ranges button')[1].click()`);
  await until(b, `document.querySelectorAll('#stats-table tr').length > 150 && document.querySelector('.dimmed') === null`, 'a week');
  await b.evaluate(`document.querySelectorAll('.stats-table').forEach((table) => { table.open = true; })`);
  await b.evaluate(DRAWN);

  return b.evaluate(ACROSS);
}

/** The last twelve months, whose numbers of agents have four figures. */
async function yearDefects(b) {
  await b.evaluate(`document.querySelectorAll('#stats-ranges button')[3].click()`);
  await until(b, `document.querySelector('.dimmed') === null && [...document.querySelectorAll('#stats-chart text')].some((text) => /^\\d{4}$/.test(text.textContent))`, 'a label of four figures');
  await b.evaluate(DRAWN);

  return b.evaluate(ACROSS);
}

/** What is wrong with the page in one window, `{ w, h }`: each check leaves the page as the next one needs it. */
async function windowDefects(b, { w, h }, { press, narrow }) {
  const at = { w, h, press, isNarrow: w < narrow };
  const out = [...await b.evaluate(ACROSS), ...await hintDefects(b, true), ...await rowDefects(b, at), ...await cardDefects(b, at)];

  if (at.isNarrow) out.push(...await standsDefects(b), ...await oneSheetDefects(b));
  await b.evaluate(`document.getElementById('stats-drill-shut').click()`);
  out.push(...await turnedDefects(b, at), ...await fingerDefects(b), ...await filterDefects(b, at), ...await weekDefects(b), ...await yearDefects(b));

  return out;
}

/**
 * @param {string} url the served page's
 * @param {{phones: Array<{w: number, h: number}>, widths: Array<number>, press: number, narrow: number}} asked the windows measured whole, the
 *        widths the page's letters and width are measured at, the least size of a control, and the width under which the page is narrow
 * @returns {Promise<Array<[string, string]>>} each defect's check, and the line that says it
 */
export async function statsDefects(chrome, url, { phones, widths, ...sizes }) {
  const out = [];
  const say = (at, found) => out.push(...found.map(([check, line]) => [check, `${at} /stats: ${line}`]));

  for (const { w, h } of phones) {
    const b = await browser(chrome, w, h, 'ready');

    try {
      await b.page('Emulation.setTouchEmulationEnabled', { enabled: true });
      await b.load(url);
      say(`${w}x${h}`, await windowDefects(b, { w, h }, sizes));
    } finally {
      b.close();
    }
  }

  const b = await browser(chrome, widths[0], 800, 'ready');

  try {
    await b.load(url);
    say(`${widths[0]}x800`, await hintDefects(b, false));
    say('1280x800', await keyDefects(b));
    await b.load(url);
    say('1280x800', await keptDefects(b));
    await b.load(url);
    say('1280x800', await clickDefects(b));

    for (const width of widths) {
      await b.page('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await b.evaluate(DRAWN);
      say(`${width}x800`, await b.evaluate(ACROSS));
    }
  } finally {
    b.close();
  }

  return out;
}
