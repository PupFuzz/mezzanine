// THE STATS PAGE STARTED OVER A STAND-IN DOCUMENT — `stats/stats-page.js` as the page runs it, over the ids the served page
// declares, each inside the one the page has it in, and a scripted server. argv[2]: the module directory, shipped or a mutated copy's. stdin:
// `{"ids": [...], "parents": {<id>: <the id of the element round it, or null>}, "hidden": [...], "live": [<the ids the page marks `aria-live`>], "box": <the furniture box>, "search": <the address's query>, "now": <ms>,
//   "answers": [{"on": <text its URL holds>, "status": n, "body": {...}, "wait": <ms>, "gate": <name>, "hourly": <bool>}], "steps": [<step>]}`;
// the last answer that matches a URL is given: an `hourly` one is its body's first bucket over every bucket of the step and the stretch the URL asks for, and any other
// refuses a stretch its body has no bucket in. One with a `gate` comes once a step `{"open": <its name>}` has let it. A step is `{"press": [<id>, <a button's words>|null]}`, `{"tick": <agent's name>}`,
// `{"point": <x>, "on": <id>}` (no button held; `"kind"` as for a tap), `{"leave": <"mouse", or "pen">}`, `{"retry": <a smaller chart's title>}`, `{"tap": <x>, "kind": <"touch", or "pen">}` (these but the retry `"on"` a smaller chart by its title too), `{"drag": [<x>, <to x>, ...], "on": <id>}`, `{"hold": [<x>, <to x>, ...], "on": <id>}` (a drag not let go), `{"menu": <x>, "button": <2, or 0 for a Ctrl+click>, "on": <id>}` (a press whose lift the menu it opens keeps), `{"wheel": {...}}` (a
// `WheelEvent`'s members), `{"focus": <id, or a smaller chart's title>}` (with `"part"` its `retry` button, its table's `summary` or the `box` the table scrolls in; and with `"part": "tick"` an agent's name, for its box in the filter), `{"key": <a key, "Shift+" before it>, "on": <a smaller chart's title, or none for the main chart>}`, `{"card": <a key on the open card>}`, `{"row": <an agent's name on it>}`, `{"tell": true, "on": <as for a key>}` (reads the chart's readout between two acts), `{"lose": true}` (the keyboard goes from its element and nothing is told), `{"back": <query>}` or `{"answers": [...]}`, which puts more in front. A step that is also
// `"soon"` is read, and followed by the next, while a waiting answer is still on its way, and one that is `"late"` waits for a slow one. stdout: a reading of the page
// after its start and after each step: what each written element says while it shows, each smaller chart by its title, the addresses put in the bar,
// the reads made, and as `spoken` each change of the words of an `aria-live` element, by the chart it is the readout of. Any other step's reads have ended by its reading, but for one that waits or stands at a gate.
import { readFileSync } from 'node:fs';
import { Element } from '../Floor/fake-floor-page.mjs';

const { ids, parents, hidden, live, box, search, now, answers, steps } = JSON.parse(readFileSync(0, 'utf8'));
const classes = new Map();
const texts = new Map();
/** The elements brought into sight since the last reading. */
const scrolled = [];
/** What a live region was given to say since the last reading, and by whom. */
const spoken = [];
/** The page's timers that have not run, and how many reads are on their way that neither wait nor stand at a gate. */
const timers = new Set();
let busy = 0;
const gates = new Map();
const gate = (name) => gates.get(name) ?? gates.set(name, Promise.withResolvers()).get(name);

class Part extends Element {
    constructor(name) {
        super(name);
        this.classList = {
            add: (c) => this.classes().add(c),
            remove: (c) => this.classes().delete(c),
            toggle: (c, on) => (on ? this.classes().add(c) : this.classes().delete(c)),
        };
    }

    get textContent() { return texts.get(this) ?? ''; }

    set textContent(text) {
        const changed = text !== this.textContent;

        texts.set(this, text);

        if (changed && this.nearest((node) => node.attrs['aria-live'] !== undefined) !== null) {
            spoken.push([cards().find((card) => card.contains(this))?.attrs['aria-label'] ?? 'stats-chart', text]);
        }
    }

    replaceChildren(...nodes) {
        this.children.forEach((child) => { child.parentNode = null; });
        super.replaceChildren(...nodes);
    }

    /** As a browser does, it takes the keyboard off what it holds. */
    remove() {
        if (this.contains(document.activeElement)) {
            document.activeElement = body;
        }

        super.remove();
    }

    get isConnected() { return this.nearest((node) => node === body) !== null; }

    closest(selector) { return selector === '[hidden]' ? this.nearest((node) => node.hidden) : super.closest(selector); }

    classes() { return classes.get(this) ?? classes.set(this, new Set()).get(this); }

    /** The words of an element and of all it holds. */
    words() { return [this.textContent, ...this.children.map((child) => child.words())].filter((text) => text !== '').join(' '); }

    /** As a browser runs them on their own element: those that asked for the event on its way down first. */
    addEventListener(type, fn, options) { super.addEventListener(options?.capture ? `${type} down` : type, fn); }

    /** An event on it, of a pointer `x` across: a mouse's, or the kind named, with any other member given. */
    fire(type, x = 0, pointerType = 'mouse', more = {}) {
        let going = true;
        const event = {
            type, clientX: x, clientY: 0, pointerType, pointerId: 1, isPrimary: true, button: 0, buttons: 0, preventDefault() { this.prevented = true; }, stopPropagation() { going = false; }, ...more,
        };

        for (const fn of [...this.listeners?.[`${type} down`] ?? [], ...this.listeners?.[type] ?? []]) {
            if (going) {
                fn(event);
            }
        }

        return event;
    }

    setPointerCapture() {}

    focus() {
        if (document.activeElement !== this) {
            document.activeElement.fire('blur');
            document.activeElement = this;
            this.fire('focus');
        }
    }

    scrollIntoView() { scrolled.push(ids.find((id) => page.get(id) === this)); }
}

const body = new Part('body');
const page = new Map(ids.map((id) => [id, new Part(id)]));

ids.forEach((id) => (page.get(parents[id]) ?? body).append(page.get(id)));

hidden.forEach((id) => { page.get(id).hidden = true; });
live.forEach((id) => page.get(id).setAttribute('aria-live', 'polite'));
page.get('stats-body').dataset.furnitureBox = box;
page.get('stats-plot').clientWidth = 1053;
page.get('stats-strip').clientWidth = 1048;

const make = (name) => new Part(name);

globalThis.document = { activeElement: body, getElementById: (id) => page.get(id) ?? null, createElement: make, createElementNS: (ns, name) => make(name) };

const [reads, addresses, listening] = [[], [], {}];
const bar = (state, title, address) => { addresses.push(address); window.location.search = address; };

globalThis.window = {
    Date: { now: () => now },
    location: { search, reload: () => addresses.push('reload') },
    history: { pushState: bar, replaceState: bar },
    // A still moment is a short one here, and ends inside the step that began it.
    setTimeout(fn, ms) {
        const timer = setTimeout(() => { timers.delete(timer); fn(); }, ms / 30);

        timers.add(timer);

        return timer;
    },
    clearTimeout: (timer) => { timers.delete(timer); clearTimeout(timer); },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    ResizeObserver: class { observe() {} },
    addEventListener: (type, fn) => { listening[type] = fn; },
    async fetch(url) {
        reads.push(url);

        const { status, body, wait, gate: shut, hourly } = answers.findLast(({ on }) => url.includes(on));
        const asked = new URL(url, 'http://stats.test').searchParams;
        const [from, to] = ['from', 'to'].map((end) => Date.parse(asked.get(end)));

        if (shut !== undefined) {
            await gate(shut).promise;
        }

        const free = wait === undefined ? 1 : 0;

        busy += free;
        await new Promise((resolve) => setTimeout(resolve, wait ?? 0));
        busy -= free;

        if (status === 0) {
            throw new TypeError('Failed to fetch');
        }

        if (hourly) {
            return { status, ok: true, json: async () => everyBucket(body, from, to, asked.get('step')) };
        }

        if (status === 200 && body?.buckets?.every(({ start, ms }) => Date.parse(start) >= to || Date.parse(start) + ms <= from)) {
            return { status: 422, ok: false, json: async () => ({ message: 'Nothing there.', longer_step: false }) };
        }

        return { status, ok: status === 200, json: async () => body };
    },
};

const [HOUR, DAY] = [3_600_000, 86_400_000];

/** When the bucket of a step that holds a time begins, in UTC: a week's on its Monday. */
const STARTS = {
    '5m': (at) => Math.floor(at / (HOUR / 12)) * (HOUR / 12),
    '1h': (at) => Math.floor(at / HOUR) * HOUR,
    '1d': (at) => Math.floor(at / DAY) * DAY,
    // The epoch was a Thursday.
    '1w': (at) => (Math.floor((at / DAY + 3) / 7) * 7 - 3) * DAY,
    '1mo': (at) => Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth()),
};

/** An answer's first bucket repeated over every bucket of a step between two times, each collected whole. */
function everyBucket(body, from, to, step) {
    const startOf = STARTS[step];
    const buckets = [];

    for (let start = startOf(from); start < to;) {
        // 31 days after a month begins is in the next one.
        const length = { '5m': HOUR / 12, '1h': HOUR, '1d': DAY, '1w': 7 * DAY, '1mo': startOf(start + 31 * DAY) - start }[step];

        buckets.push({ ...body.buckets[0], start: new Date(start).toISOString(), label_date: new Date(start).toISOString().slice(0, 10), ms: length, collected_ms: length });
        start += length;
    }

    return {
        ...body,
        step,
        buckets,
        series: body.series.map(({ key, values }) => ({ key, values: Object.fromEntries(Object.entries(values).map(([name, [first]]) => [name, buckets.map(() => first)])) })),
    };
}

/** The parts of a drawing whose class is `name`. */
const drawnAs = (name, node) => [...(node.attrs.class === name ? [node] : []), ...node.children.flatMap((child) => drawnAs(name, child))];

/** The element the keyboard is on by its id, as a part of a smaller chart's card by its title, or by its kind and words, or `null` where it is on none that shows and can be used. */
function focused() {
    const on = document.activeElement;

    if (on === body || !on.isConnected || on.disabled || on.closest('[hidden]') !== null) {
        return null;
    }

    const card = cards().find((each) => each.contains(on));

    return ids.find((id) => page.get(id) === on) ?? (card === undefined ? `${on.name} ${on.words()}`.trim() : `${card.attrs['aria-label']} ${on.name}`);
}

/** A smaller chart's card: the words over it, whether it is drawn and dimmed, its readout, and its table's rows. */
function panel(card) {
    const [, said, trouble, retry, drawn] = card.children;
    const [readout, , plot, table] = drawn.children;
    const [name, words] = readout.children;
    const [svg] = plot.children;
    const [ring] = drawnAs('stats-ring', svg);
    const shows = (node) => (node.hidden ? null : node.words());

    return { said: shows(said), trouble: shows(trouble), retry: shows(retry), drawn: !drawn.hidden, dimmed: drawn.classes().has('dimmed'), saidDimmed: said.classes().has('dimmed'), readout: words.words(), named: [readout.attrs['aria-atomic'] === 'true', name.className, name.textContent], rows: table.children[1].children[0].children[1]?.children.length ?? 0,
        scrolls: ['tabindex', 'role', 'aria-label'].map((name) => table.children[1].attrs[name] ?? null), stop: [svg.attrs.role, svg.attrs.tabindex, svg.attrs['aria-keyshortcuts']], name: svg.attrs['aria-label'] ?? null, live: readout.attrs['aria-live'] ?? null, ringed: ring?.attrs.visibility === 'visible' };
}

const cards = () => [...page.get('stats-states').children, ...page.get('stats-more').children];
const cardOf = (title) => cards().find((card) => card.attrs['aria-label'] === title);

/** What a pointer is over: an element of the page by its id, or a smaller chart's drawing by its title. */
function target(on) {
    if (page.has(on)) {
        return page.get(on);
    }

    const [, , , , drawn] = cardOf(on).children;
    const [, , plot] = drawn.children;

    return plot.children[0];
}

/** A part of a smaller chart's card beside its drawing. */
function partOf(title, part) {
    const [, , , retry, drawn] = cardOf(title).children;
    const [summary, box] = drawn.children[3].children;

    return { retry, summary, box }[part];
}

const said = ['problem', 'notice', 'trouble', 'offers', 'sign', 'range', 'filter-words', 'agents-trouble', 'agents', 'table'];

function reading() {
    const el = (id) => page.get(`stats-${id}`);
    const shown = (id) => (id === 'sign' ? !el('figure').hidden : id === 'table' ? !el('drawn').hidden : !el(id).hidden);
    const [ring] = drawnAs('stats-ring', el('chart'));
    const answer = {
        ...Object.fromEntries(said.map((id) => [id, shown(id) ? el(id).words() : null])),
        readout: el('drawn').hidden ? null : el('reading').words(),
        drawn: !el('drawn').hidden,
        dimmed: el('drawn').classes().has('dimmed'),
        rows: el('table').children.length,
        tiles: el('tiles').hidden ? null : el('tiles').children.map((tile) => tile.words()),
        panels: el('others').hidden ? null : Object.fromEntries(cards().map((card) => [card.attrs['aria-label'], panel(card)])),
        pressed: [...el('steps').children, ...el('ranges').children].filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.textContent),
        later: !el('later').disabled,
        offered: el('steps').children.filter((b) => b.classes().has('offered')).map((b) => b.textContent),
        name: el('chart').attrs['aria-label'] ?? null,
        busy: el('card').attrs['aria-busy'] === 'true',
        focus: focused(),
        live: el('readout').attrs['aria-live'] ?? null,
        spoken: spoken.splice(0),
        scrolled: scrolled.splice(0),
        // Where the ringed bar's left side is drawn, and what the sheets over the chart say.
        ring: ring?.attrs.visibility === 'visible' ? Number(ring.attrs.x) : null,
        sheets: drawnAs('stats-sheet-words', el('chart')).map((node) => node.textContent),
        cardAt: el('drill').hidden ? null : Number.parseFloat(el('drill').style.left),
        card: el('drill').hidden ? null : { when: el('drill-when').textContent, says: el('drill-words').textContent, agents: el('drill-agents').children.map((item) => item.words()), finer: el('drill-finer').hidden ? null : el('drill-finer').textContent },
        addresses: addresses.splice(0),
        reads: reads.splice(0),
    };

    return answer;
}

const still = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** So long, and then, where the step is not one read early, until the page has nothing left to do: a busy machine runs its timers late. */
async function settled(ms, whole = true) {
    await still(ms);

    while (whole && busy + timers.size > 0) {
        await still(5);
    }
}

const { startStatsPage } = await import(`${process.argv[2]}/stats-page.js`);

startStatsPage(document, window);
await settled(60);

const readings = [reading()];

/** A press on a button, which puts the keyboard on it. */
function click(button) {
    button.focus();
    button.fire('click');
}

/** A pointer moved over an element, which the window hears of after it. */
function move(node, x, buttons, kind) {
    const event = node.fire('pointermove', x, kind, { buttons });

    listening.pointermove(event);
}

/** A mouse pressed at the first place of a path and moved to each of the others, ten moves each, as a hand makes them. */
function press(node, path) {
    node.fire('pointerdown', path[0], 'mouse', { buttons: 1 });
    path.slice(1).forEach((to, leg) => Array.from({ length: 10 }, (_, i) => path[leg] + (to - path[leg]) * (i + 1) / 10)
        .forEach((x) => move(node, x, 1)));
}

/** An agent's box in the filter. */
const tickOf = (name) => page.get('stats-agents').children.map((item) => item.children[0].children).find(([, , said]) => said.textContent === name)[0];

const ACTS = {
    press: ([id, words]) => click(words === null ? page.get(id) : page.get(id).children.find((b) => b.textContent === words)),
    tick: (name) => {
        const box = tickOf(name);

        box.checked = !box.checked;
        box.fire('change');
    },
    retry: (title) => cardOf(title).children[3].fire('click'),
    point: (x, { on = 'stats-chart', kind }) => move(target(on), x, 0, kind),
    leave: (kind, { on = 'stats-chart' }) => target(on).fire('pointerleave', 0, kind),
    // What a browser sends for a finger put down and lifted, and for a pen on a screen that does not see one held over it.
    tap: (x, { on = 'stats-chart', kind = 'touch' }) => ['pointerdown', 'pointerup', 'pointerleave', 'click'].forEach((type) => target(on).fire(type, x, kind)),
    hold: (path, { on = 'stats-chart' }) => press(page.get(on), path),
    drag: (path, { on = 'stats-chart' }) => {
        const [node, to] = [page.get(on), path.at(-1)];

        press(node, path);
        moving.push(reading());
        node.fire('pointerup', to);
        listening.pointerup({ pointerId: 1 });
        node.fire('lostpointercapture', to);
        node.fire('click', to);
    },
    menu: (x, { button = 2, on = 'stats-chart' }) => page.get(on).fire('pointerdown', x, 'mouse', { button, buttons: button === 0 ? 1 : 2, ctrlKey: button === 0 }),
    // What the acts above read beside their own value.
    on: () => {},
    kind: () => {},
    button: () => {},
    part: () => {},
    wheel: ({ x = 0, times = 1, ...delta }) => { moving.push(Array.from({ length: times }, () => page.get('stats-chart').fire('wheel', x, 'mouse', { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...delta }).prevented === true)); },
    focus: (on, { part }) => (part === undefined ? target(on) : part === 'tick' ? tickOf(on) : partOf(on, part)).focus(),
    key: (key, { on = 'stats-chart' }) => target(on).fire('keydown', 0, 'mouse', { key: key.replace('Shift+', ''), shiftKey: key.startsWith('Shift+') }),
    card: (key) => page.get('stats-drill').fire('keydown', 0, 'mouse', { key }),
    tell: (_, { on = 'stats-chart' }) => told.push(on === 'stats-chart' ? page.get('stats-reading').words() : panel(cardOf(on)).readout),
    lose: () => { document.activeElement = body; },
    row: (name) => click(page.get('stats-drill-agents').children.map((item) => item.children[0]).find((button) => button.children[1].textContent === name)),
    back: (query) => { window.location.search = query; listening.popstate(); },
    answers: (more) => answers.push(...more),
    open: (name) => gate(name).resolve(),
};

/** What a drag read before it was let go, or whether each turn of a wheel was taken from the page. */
const moving = [];
/** The readouts read between two acts. */
const told = [];

for (const step of steps) {
    // Every act of one step runs before the page answers any of them.
    const { soon, late, ...acts } = step;

    for (const [act, given] of Object.entries(acts)) {
        ACTS[act.replace(/\d+$/, '')](given, step);
    }

    await settled(soon ? 20 : late ? 500 : 60, soon === undefined);
    readings.push({ ...reading(), moving: moving.splice(0), told: told.splice(0) });
}

process.stdout.write(JSON.stringify(readings));
