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

/** The record begins this long before now, and nothing of these hours before now was collected. */
const BEGAN = 60 * DAY;
const GAP = [9 * HOUR, 5 * HOUR];

/** What the server answers a read of the Stats page's, `null` for any other address. */
export function statsAnswer({ pathname, searchParams }, now = Date.now()) {
  if (pathname === '/api/stats/agents') return { agents: AGENTS };
  if (pathname !== '/api/stats/series') return null;

  const [step, by] = [searchParams.get('step'), searchParams.get('by')];
  const [from, to] = ['from', 'to'].map((end) => Date.parse(searchParams.get(end)));
  const ms = STEP[step];
  const at = (time) => new Date(time).toISOString();
  const collected = (start) => {
    const missed = Math.max(0, Math.min(start + ms, now - GAP[1]) - Math.max(start, now - GAP[0]));

    return Math.round(Math.max(0, Math.min(start + ms, now) - Math.max(start, now - BEGAN) - missed));
  };
  const buckets = [];

  for (let start = Math.floor(from / ms) * ms; start < to; start += ms) {
    buckets.push({ start: at(start), ms, collected_ms: collected(start) });
  }

  const keys = by === 'total' ? ['total'] : by === 'agent' ? AGENTS.filter((_, i) => i !== 7).map(({ key }) => key) : LABELS[by];
  const measures = [...searchParams.get('measures').split(','), ...by === 'total' ? ['agents_with_working'] : []];
  const figure = (measure, { start, collected_ms: held }, k) => {
    const wave = 1 + 0.6 * Math.sin(Date.parse(start) / (4 * HOUR) + k);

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

/** One plant per check: [the file under `server/public`, its text, what takes that text's place, the windows it must red at]. */
export const statsPlants = ([upright, side]) => {
  const css = 'css/mezzanine.css';

  return {
    'stats-sideways': [css, '.stats-table-box {\n    max-height: 420px;\n    overflow: auto;', '.stats-table-box {\n    max-height: 420px;', [upright]],
    'stats-letters': ['js/stats/stats-hours.js', 'const ROW = 18;', 'const ROW = 0;', [upright]],
    'stats-press': [css, '@media (max-width: 699.98px), (max-height: 440px) {\n    .stats', '@media (max-width: 699.98px) {\n    .stats', [side]],
    'stats-row': [css, '        grid-template-columns: repeat(2, minmax(0, 1fr));', '        grid-template-columns: 1fr;', [upright]],
    'stats-sheet': [css, '        max-height: 60dvh;\n        margin: 0;', '        max-height: 80dvh;\n        margin: 0;', [upright]],
    'stats-window': [css, '        max-height: calc(100dvh - 16px);', '        max-height: none;', [side]],
    'stats-sight': ['js/stats/stats-sheet.js', '[NARROW, plot], ', '', [upright]],
    'stats-shut': ['js/stats/stats-sheet.js', "shut.addEventListener('click', close);", '', [upright]],
    'stats-finger': [css, '    touch-action: pan-y;\n    cursor: grab;', '    touch-action: none;\n    cursor: grab;', [upright, side]],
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

/** One finger put down at the first place, moved to the last, and lifted. */
async function finger(b, from, to = from) {
  const at = (x, y) => [{ x, y }];
  await b.page('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(...from) });
  for (let i = 1; i <= 10 && to !== from; i += 1) {
    await b.page('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(...from.map((v, axis) => v + (to[axis] - v) * i / 10)) });
  }
  await b.page('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** What is wrong with the page in one window, `{ w, h }`: every check of § 10.5 a renderer can answer. */
async function windowDefects(b, { w, h }, { press, narrow }) {
  const out = [];
  const isNarrow = w < narrow;
  const box = (selector) => b.evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);
  const words = (id) => b.evaluate(`document.getElementById('${id}').textContent`);

  out.push(...await b.evaluate(ACROSS));

  // Which charts and tiles share a row.
  const rows = await b.evaluate(`['.stats-tiles > li', '.stats-card'].map((s) => {
    const tops = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0).map((e) => Math.round(e.getBoundingClientRect().top));
    return Math.max(...tops.map((top) => tops.filter((t) => t === top).length));
  })`);
  if (rows[0] !== (isNarrow ? 2 : 4)) out.push(['stats-row', `${rows[0]} tiles stand in a row`]);
  if (isNarrow && rows[1] !== 1) out.push(['stats-row', `${rows[1]} charts stand in a row`]);
  if ((await box('#stats-strip')).height < 1) out.push(['stats-row', 'the overview strip is not shown']);

  // The newest bar's card, which is the tallest, the chart standing at the window's foot when it is pressed.
  await b.evaluate(`window.scrollBy(0, document.getElementById('stats-chart').getBoundingClientRect().bottom - innerHeight)`);
  const low = await box('#stats-chart');
  await finger(b, [low.right - 18, low.top + low.height / 2]);
  await until(b, `document.querySelectorAll('#stats-drill-agents li').length === ${AGENTS.length}`, 'the agents of a bar');
  const card = await box('#stats-drill');
  const plot = await box('#stats-plot');
  const inside = ({ left, top, right, bottom }) => left >= -0.5 && top >= -0.5 && right <= w + 0.5 && bottom <= h + 0.5;
  const sheet = (what, r) => {
    if (Math.abs(r.bottom - h) > 0.5 || r.left > 0.5 || r.right < w - 0.5 || r.top < h / 3) out.push(['stats-sheet', `${what} spans x ${r.left}–${r.right}, y ${r.top.toFixed(0)}–${r.bottom.toFixed(0)}: no sheet from the foot that leaves a third of the window`]);
  };
  if (!inside(card)) out.push(['stats-window', `the bar's card spans y ${card.top.toFixed(0)}–${card.bottom.toFixed(0)}, not inside the window`]);
  if (isNarrow) {
    sheet('the bar\'s card', card);
    if (plot.top < -0.5 || plot.bottom > card.top + 0.5) out.push(['stats-sight', `the chart spans y ${plot.top.toFixed(0)}–${plot.bottom.toFixed(0)}, not whole over its card at ${card.top.toFixed(0)}`]);
  }
  const hits = (id) => b.evaluate(`(() => { const e = document.getElementById('${id}'); const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`);
  for (const id of ['stats-drill-shut', 'stats-drill-finer']) if (!await hits(id)) out.push(['stats-window', `#${id} cannot be pressed`]);

  // Every control, all of them shown.
  const small = (scope) => b.evaluate(`[...document.querySelectorAll('${scope}')].filter((e) => e.getClientRects().length > 0).map((e) => { const { width, height } = e.getBoundingClientRect(); return { what: e.id || e.textContent.trim().slice(0, 30), width, height }; })`)
    .then((all) => {
      if (all.length < 5) out.push(['stats-press', `only ${all.length} controls are shown`]);
      out.push(...all.filter(({ width, height }) => width < press - 0.5 || height < press - 0.5).map(({ what, width, height }) => ['stats-press', `${what} is ${width.toFixed(0)} × ${height.toFixed(0)} px, under ${press}`]));
    });
  await small('#stats-drill button');
  const drill = () => b.evaluate(`!document.getElementById('stats-drill').hidden`);
  if (isNarrow) {
    await b.evaluate(`document.getElementById('stats-filter').open = true`);
    await b.evaluate(DRAWN);
    if (await drill()) out.push(['stats-shut', 'the filter opens under the bar\'s card']);
    await b.evaluate(`document.getElementById('stats-all').focus({ preventScroll: true })`);
    for (const type of ['keyDown', 'keyUp']) await b.page('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    if (await b.evaluate(`document.getElementById('stats-filter').open || document.activeElement.tagName !== 'SUMMARY'`)) out.push(['stats-shut', 'Escape does not shut the filter and give its line the keyboard']);
  } else {
    await b.evaluate(`document.getElementById('stats-drill-shut').click()`);
  }

  // One finger: up scrolls the page and leaves the chart, sideways pans the chart and leaves the page.
  await b.evaluate(`document.getElementById('stats-chart').scrollIntoView({ block: 'center' })`);
  const chart = await box('#stats-chart');
  const middle = [chart.left + chart.width / 2, chart.top + chart.height / 2];
  const scrolled = () => b.evaluate('Math.round(scrollY)');
  let [range, y] = [await words('stats-range'), await scrolled()];
  await finger(b, middle, [middle[0], middle[1] - 90]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (await scrolled() <= y) out.push(['stats-finger', 'a finger moved up the chart does not scroll the page']);
  if (await words('stats-range') !== range) out.push(['stats-finger', 'a finger moved up the chart moves the chart']);
  await b.evaluate(`document.getElementById('stats-chart').scrollIntoView({ block: 'center' })`);
  y = await scrolled();
  await finger(b, middle, [middle[0] + 120, middle[1]]);
  await new Promise((resolve) => setTimeout(resolve, 600));
  if (await words('stats-range') === range) out.push(['stats-finger', 'a finger moved across the chart does not move it']);
  if (await scrolled() !== y) out.push(['stats-finger', 'a finger moved across the chart scrolls the page']);

  // The filter, and its two ways out.
  const open = () => b.evaluate(`document.getElementById('stats-filter').open`);
  const tap = async (selector) => { const r = await box(selector); await finger(b, [r.left + r.width / 2, r.top + r.height / 2]); await b.evaluate(DRAWN); };
  await b.evaluate(`document.getElementById('stats-filter').scrollIntoView()`);
  await tap('#stats-filter > summary');
  if (!await open()) out.push(['stats-shut', 'the filter does not open']);
  await small('#stats-body :is(button, summary, .stats-filter label)');
  if (isNarrow) {
    sheet('the agent filter', await box('.stats-filter-list'));
    if (await hits('stats-filter-shut')) await tap('#stats-filter-shut');
    if (await open()) out.push(['stats-shut', 'the filter\'s button does not shut it']);
    await b.evaluate(`document.getElementById('stats-filter').open = true`);
    await finger(b, [w / 2, h * 0.2]);
    if (await open()) out.push(['stats-shut', 'a press over the sheet does not shut it']);
  }

  // A week of hours, and every table open.
  await b.evaluate(`document.querySelectorAll('#stats-ranges button')[1].click()`);
  await until(b, `document.querySelectorAll('#stats-table tr').length > 150 && document.querySelector('.dimmed') === null`, 'a week');
  await b.evaluate(`document.querySelectorAll('.stats-table').forEach((table) => { table.open = true; })`);
  await b.evaluate(DRAWN);
  out.push(...await b.evaluate(ACROSS));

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
