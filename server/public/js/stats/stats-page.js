/**
 * THE STATS PAGE's WIRING — `docs/design/plan-16028-stats.md` § 10: the controls, the page's address, what is asked of the
 * server, and which of the page's states shows. What a view is and how a press moves it is `stats-scale.js`'s, what an
 * answer means `stats-model.js`'s, and the drawing `stats-view.js`'s.
 *
 * ⛔ THE ADDRESS IS THE VIEW: every press writes it, and a reload, the back button and a shared link read it back.
 *
 * ⛔ WHAT WAS LAST DRAWN STAYS while the next answer is on its way and when it does not come — dimmed then, under a line
 * that says so (§ 10.4) — so a failure is never a chart of zeros.
 */

import { agentPictures } from '../floor/agent-picture.js';
import { loadCharacters, svgUri } from '../floor/cab-paint.js';
import { request } from '../wire/building.js';
import { viewerZone } from '../wire/clock.js';
import { pageElement, pictureIn, sayIn } from '../wire/page-element.js';
import { chosenAfter, collectionLine, filterRows, filterWords, mainChart, rangeWords, readoutWords, requestsOf } from './stats-model.js';
import { RANGES, STEPS, coarserStep, movedView, presentEnd, rangeOf, rangeView, searchOf, stepOf, stepView, viewFrom, viewOf } from './stats-scale.js';
import { otherCharts } from './stats-panels.js';
import { agentList, chartPainter, paintTable } from './stats-view.js';

/** The chart's height in CSS pixels, and in a window under 700 px. */
const HEIGHT = 280;
const NARROW_HEIGHT = 220;
const NARROW = '(max-width: 699.98px)';

/** Who holds the sign while there is no chart: the records room's own keeper, no agent of the fleet. */
const KEEPER = { id: 'records-room', species: 'owl' };

const LOADING = 'Fetching the ledgers…';
const EMPTY = 'Nothing counted yet. Counting starts when this server\'s stats job first runs.';

/**
 * One read, as the page tells them apart: an answer, a request the server refused with a sentence of its own and whether
 * it was for the step alone (§ 9.3), a session that has ended, or a read that did not come.
 *
 * @returns {Promise<{body: object}|{refused: string, longerStep: boolean}|{signedOut: true}|{failed: true}>}
 */
async function read(window, url) {
    const { status, ok, body } = await request((...asked) => window.fetch(...asked), url);

    if (status === 401 || status === 403) {
        return { signedOut: true };
    }

    if (status === 422 && body !== null) {
        return { refused: body.message, longerStep: body.longer_step };
    }

    return ok && body !== null ? { body } : { failed: true };
}

/** What stands over the chart when the last read brought nothing to draw: a line, and the presses that would help. */
function troubleOf(answer, view, go, again, window) {
    const everyone = view.agents === null ? [] : [['show every agent', () => go({ ...view, agents: null })]];

    if (answer === null) {
        return { text: 'No agent is chosen.', offers: everyone, blank: true };
    }

    if (answer.signedOut) {
        return { text: 'You have been signed out.', offers: [['sign in again', () => window.location.reload()]] };
    }

    if (answer.refused === undefined) {
        return { text: `Could not load ${rangeWords(view)}.`, offers: [['retry', again]] };
    }

    if (!answer.longerStep) {
        return { text: answer.refused, offers: everyone };
    }

    const coarser = coarserStep(view);
    const offers = coarser === null ? [] : [[`show it in ${stepOf(coarser).name} steps`, () => go({ ...view, step: coarser })]];

    return { text: answer.refused, offers };
}

/** A row of buttons, one for each choice, and the function that says which is the one in use. */
function choices(doc, box, options, press) {
    const buttons = options.map(({ key, name }) => {
        const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

        button.addEventListener('click', () => press(key));

        return [key, button];
    });

    box.append(...buttons.map(([, button]) => button));

    return (chosen) => buttons.forEach(([key, button]) => button.setAttribute('aria-pressed', String(key === chosen)));
}

/**
 * The card the chart stands in: the drawing, its readout and its table, and what stands there instead while there is
 * nothing to draw. Given an answer it paints it; given trouble it dims what it last drew and says what is wrong.
 */
function chartCard(doc, window, el) {
    const svg = el('chart');
    const painter = chartPainter(svg);
    const narrow = window.matchMedia(NARROW);
    let chart = null;
    /** The bucket under the pointer or last tapped, or `null`: the readout then tells the newest one with figures. */
    let pointed = null;

    function readOut() {
        const newest = chart.buckets.findLast(({ absent }) => absent === null) ?? chart.buckets.at(-1);

        painter.mark(pointed);
        sayIn(el('readout'), readoutWords(pointed === null ? newest : chart.buckets[pointed]));
    }

    function draw() {
        if (chart === null) {
            return;
        }

        painter.paint(chart, { width: el('plot').clientWidth, height: narrow.matches ? NARROW_HEIGHT : HEIGHT });
        readOut();
    }

    function point(at) {
        if (chart !== null && at !== pointed) {
            pointed = at;
            readOut();
        }
    }

    svg.addEventListener('pointermove', (event) => point(painter.at(event.clientX - svg.getBoundingClientRect().left)));
    svg.addEventListener('pointerdown', (event) => point(painter.at(event.clientX - svg.getBoundingClientRect().left)));
    svg.addEventListener('pointerleave', ({ pointerType }) => {
        // A finger leaves the moment it lifts, and what it tapped is still being read.
        if (pointerType !== 'touch') {
            point(null);
        }
    });
    new window.ResizeObserver(draw).observe(el('plot'));

    /** The sign its keeper holds up, or the chart in its place. */
    function show(sign) {
        el('figure').hidden = sign === null;
        el('drawn').hidden = sign !== null || chart === null;
        sayIn(el('sign'), sign);
    }

    function offer(offers) {
        el('offers').replaceChildren(...offers.map(([name, press]) => {
            const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

            button.addEventListener('click', press);

            return button;
        }));
        el('offers').hidden = offers.length === 0;
    }

    return {
        wait() {
            if (chart === null) {
                sayIn(el('trouble'), null);
                offer([]);
                show(LOADING);
            }

            el('card').setAttribute('aria-busy', 'true');
        },
        paint(next, offers) {
            chart = next.begun ? next : null;
            pointed = null;
            el('card').setAttribute('aria-busy', 'false');
            el('drawn').classList.remove('dimmed');
            sayIn(el('trouble'), null);
            offer(offers);
            show(chart === null ? EMPTY : null);
            draw();

            if (chart !== null) {
                paintTable(el('table'), chart);
            }
        },
        /** `blank` where what was drawn answers another question than the one now asked. */
        trouble({ text, offers, blank = false }) {
            chart = blank ? null : chart;
            el('card').setAttribute('aria-busy', 'false');
            el('drawn').classList.add('dimmed');
            sayIn(el('trouble'), text);
            offer(offers);
            show(null);
        },
    };
}

/** The agent filter: the list, its line, and the two presses for all of them and none. */
function agentFilter(el, go, box) {
    const known = new Map();
    let pictures = () => null;
    let [listed, view, rows] = [[], null, []];
    const paint = agentList(el('agents'), (key, ticked) => go({ ...view, agents: chosenAfter(rows, key, ticked) }));

    el('all').addEventListener('click', () => go({ ...view, agents: null }));
    el('none').addEventListener('click', () => go({ ...view, agents: [] }));

    function draw() {
        rows = filterRows(listed, view.agents, known);
        sayIn(el('filter-words'), listed.length === 0 && view.agents === null ? 'Agents: all' : filterWords(rows, view.agents));
        paint(rows, ({ seat_id: seatId, species }) => (species === null ? null : pictures({ seat_id: seatId, species, pose: 'present', glyph: null })));
    }

    return {
        show(next) {
            view = next;
            draw();
        },
        /** The range's agents, or `null` where they could not be read: the last list then stands. */
        list(agents) {
            sayIn(el('agents-trouble'), agents === null ? 'The list of agents could not be loaded.' : null);
            listed = agents ?? listed;
            listed.forEach((agent) => known.set(agent.key, agent));
            draw();
        },
        dress(characters) {
            pictures = agentPictures({ characters, chair: null, box });
            draw();
        },
    };
}

/** The step, range and move buttons, and the range in words: what is pressed, and what each press asks for. */
function controls(doc, window, el, go) {
    let view = null;
    const pressed = {
        step: choices(doc, el('steps'), STEPS, (key) => go(stepView(view, key, window.Date.now()))),
        range: choices(doc, el('ranges'), RANGES, (key) => go(rangeView(view, key, window.Date.now()))),
    };

    el('earlier').addEventListener('click', () => go(movedView(view, -1, window.Date.now())));
    el('later').addEventListener('click', () => go(movedView(view, 1, window.Date.now())));

    return (next) => {
        const now = window.Date.now();

        view = next;
        pressed.step(view.step);
        pressed.range(rangeOf(view, now));
        el('later').disabled = view.to >= presentEnd(view.step, now);
        sayIn(el('range'), `${rangeWords(view)} · your local time`);
    };
}

/** @param {Document} doc @param {Window} window */
export function startStatsPage(doc, window) {
    const el = (id) => pageElement(doc, 'the stats page', `stats-${id}`);
    const zone = viewerZone();
    const card = chartCard(doc, window, el);
    const filter = agentFilter(el, go, JSON.parse(el('body').dataset.furnitureBox));
    const control = controls(doc, window, el, go);
    const others = otherCharts(window, el, (url) => read(window, url), zone);
    /** Counts the views asked for, so that an answer to one already left is dropped. */
    let asked = 0;
    let range = null;

    function collection(line) {
        sayIn(el('problem'), line?.problem ? line.text : null);
        sayIn(el('notice'), line === null || line.problem ? null : line.text);
    }

    function answered(answer, view) {
        if (answer?.body === undefined) {
            const trouble = troubleOf(answer, view, go, () => load(view), window);

            card.trouble(trouble);
            others[trouble.blank ? 'hide' : 'dim']();

            return;
        }

        const chart = mainChart(answer.body, { filtered: view.agents !== null });

        collection(collectionLine(answer.body.collected));
        card.paint(chart, (chart.start ?? null) === null ? [] : [['go to the start', () => go(viewFrom(view, chart.start, window.Date.now()))]]);

        if (chart.begun) {
            others.paint(chart, answer.body, view);
        } else {
            others.hide();
        }
    }

    /** The agents of a range are asked for once: ticking one asks only for the chart. */
    async function loadAgents(url) {
        if (url === range) {
            return;
        }

        range = url;

        const { body } = await read(window, url);

        if (url === range) {
            filter.list(body?.agents ?? null);
            range = body === undefined ? null : range;
        }
    }

    async function load(view) {
        const mine = asked += 1;
        const { series, agents } = requestsOf(view, zone);

        card.wait();
        loadAgents(agents);

        const answer = series === null ? null : await read(window, series);

        if (mine === asked) {
            answered(answer, view);
        }
    }

    function show(view) {
        control(view);
        filter.show(view);
        load(view);
    }

    function go(view) {
        window.history.pushState(null, '', searchOf(view));
        show(view);
    }

    const readAddress = () => viewOf(window.location.search, window.Date.now());

    window.addEventListener('popstate', () => show(readAddress()));
    el('body').hidden = false;

    const first = readAddress();

    window.history.replaceState(null, '', searchOf(first));
    show(first);

    loadCharacters().then((characters) => {
        filter.dress(characters);
        pictureIn(el('keeper'), characters === null ? null : svgUri(characters.standingFrame(KEEPER.id, KEEPER.species)));
    });
}
