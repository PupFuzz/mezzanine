// THE STATS PAGE STARTED OVER A STAND-IN DOCUMENT — `stats/stats-page.js` as the page runs it, over the ids the served page
// declares and a scripted server. argv[2]: the module directory, shipped or a mutated copy's. stdin:
// `{"ids": [...], "hidden": [...], "box": <the furniture box>, "search": <the address's query>, "now": <ms>,
//   "answers": [{"on": <text its URL holds>, "status": n, "body": {...}, "wait": <ms>}], "steps": [<step>]}`; the last answer
// that matches a URL is given. A step is `{"press": [<id>, <a button's words>|null]}`, `{"tick": <agent's name>}`,
// `{"point": <x>}`, `{"leave": <a mouse's or a pen's>}`, `{"retry": <a smaller chart's title>}`, `{"tap": <x>}`, `{"back": <query>}` or `{"answers": [...]}`, which puts more in front. A step that is also
// `"soon"` is read, and followed by the next, while a waiting answer is still on its way. stdout: a reading of the page
// after its start and after each step: what each written element says while it shows, each smaller chart by its title, the addresses put in the bar, and
// the reads made. Any other step's reads have ended by its reading, a waiting one included.
import { readFileSync } from 'node:fs';
import { Element } from '../Floor/fake-floor-page.mjs';

const { ids, hidden, box, search, now, answers, steps } = JSON.parse(readFileSync(0, 'utf8'));
const classes = new Map();

class Part extends Element {
    constructor(name) {
        super(name);
        this.classList = {
            add: (c) => this.classes().add(c),
            remove: (c) => this.classes().delete(c),
            toggle: (c, on) => (on ? this.classes().add(c) : this.classes().delete(c)),
        };
    }

    classes() { return classes.get(this) ?? classes.set(this, new Set()).get(this); }

    /** The words of an element and of all it holds. */
    words() { return [this.textContent, ...this.children.map((child) => child.words())].filter((text) => text !== '').join(' '); }

    /** An event on it, of a pointer `x` across: a mouse's, or the kind named. */
    fire(type, x = 0, pointerType = 'mouse') { for (const fn of this.listeners?.[type] ?? []) { fn({ type, clientX: x, pointerType }); } }
}

const page = new Map(ids.map((id) => [id, new Part(id)]));

hidden.forEach((id) => { page.get(id).hidden = true; });
page.get('stats-body').dataset.furnitureBox = box;
page.get('stats-plot').clientWidth = 1048;

const make = (name) => new Part(name);

globalThis.document = { activeElement: null, getElementById: (id) => page.get(id) ?? null, createElement: make, createElementNS: (ns, name) => make(name) };

const [reads, addresses, listening] = [[], [], {}];
const bar = (state, title, address) => { addresses.push(address); window.location.search = address; };

globalThis.window = {
    Date: { now: () => now },
    location: { search, reload: () => addresses.push('reload') },
    history: { pushState: bar, replaceState: bar },
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class { observe() {} },
    addEventListener: (type, fn) => { listening[type] = fn; },
    async fetch(url) {
        reads.push(url);

        const { status, body, wait } = answers.findLast(({ on }) => url.includes(on));

        await new Promise((resolve) => setTimeout(resolve, wait ?? 0));

        if (status === 0) {
            throw new TypeError('Failed to fetch');
        }

        return { status, ok: status === 200, json: async () => body };
    },
};

/** A smaller chart's card: the words over it, whether it is drawn and dimmed, its readout, and its table's rows. */
function panel(card) {
    const [, said, trouble, retry, drawn] = card.children;
    const [readout, , , table] = drawn.children;
    const shows = (node) => (node.hidden ? null : node.words());

    return { said: shows(said), trouble: shows(trouble), retry: shows(retry), drawn: !drawn.hidden, dimmed: drawn.classes().has('dimmed'), saidDimmed: said.classes().has('dimmed'), readout: readout.words(), rows: table.children[1].children[0].children[1]?.children.length ?? 0 };
}

const cards = () => [...page.get('stats-states').children, ...page.get('stats-more').children];

const said = ['problem', 'notice', 'trouble', 'offers', 'sign', 'range', 'filter-words', 'agents-trouble', 'readout', 'agents', 'table'];

function reading() {
    const el = (id) => page.get(`stats-${id}`);
    const shown = (id) => (id === 'sign' ? !el('figure').hidden : id === 'readout' || id === 'table' ? !el('drawn').hidden : !el(id).hidden);
    const answer = {
        ...Object.fromEntries(said.map((id) => [id, shown(id) ? el(id).words() : null])),
        drawn: !el('drawn').hidden,
        dimmed: el('drawn').classes().has('dimmed'),
        rows: el('table').children.length,
        tiles: el('tiles').hidden ? null : el('tiles').children.map((tile) => tile.words()),
        panels: el('others').hidden ? null : Object.fromEntries(cards().map((card) => [card.attrs['aria-label'], panel(card)])),
        pressed: [...el('steps').children, ...el('ranges').children].filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.textContent),
        later: !el('later').disabled,
        addresses: addresses.splice(0),
        reads: reads.splice(0),
    };

    return answer;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 60));
const { startStatsPage } = await import(`${process.argv[2]}/stats-page.js`);

startStatsPage(document, window);
await settled();

const readings = [reading()];

const ACTS = {
    press: ([id, words]) => (words === null ? page.get(id) : page.get(id).children.find((b) => b.textContent === words)).fire('click'),
    tick: (name) => {
        const [box] = page.get('stats-agents').children.map((item) => item.children[0].children).find(([, , said]) => said.textContent === name);

        box.checked = !box.checked;
        box.fire('change');
    },
    retry: (title) => cards().find((card) => card.attrs['aria-label'] === title).children[3].fire('click'),
    point: (x) => page.get('stats-chart').fire('pointermove', x),
    leave: (kind) => page.get('stats-chart').fire('pointerleave', 0, kind),
    // What a browser sends for a finger put down and lifted.
    tap: (x) => ['pointerdown', 'pointerup', 'pointerleave'].forEach((type) => page.get('stats-chart').fire(type, x, 'touch')),
    back: (query) => { window.location.search = query; listening.popstate(); },
    answers: (more) => answers.push(...more),
};

for (const step of steps) {
    // Every act of one step runs before the page answers any of them.
    const { soon, ...acts } = step;

    for (const [act, given] of Object.entries(acts)) {
        ACTS[act.replace(/\d+$/, '')](given);
    }

    await (soon ? new Promise((resolve) => setTimeout(resolve, 20)) : settled());
    readings.push(reading());
}

process.stdout.write(JSON.stringify(readings));
