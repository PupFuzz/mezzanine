/**
 * THE STATS PAGE's WIRING — `docs/design/plan-16028-stats.md` § 10: the controls, the page's address, what is asked of the
 * server, and which of the page's states shows. What a view is and how a press moves it is `stats-scale.js`'s, what an
 * answer means `stats-model.js`'s, and the drawing `stats-view.js`'s. The buckets held and the window on them are
 * `stats-timeline.js`'s, what a hand does to it `stats-moves.js`'s, and the card and the strip beside the chart
 * `stats-drill.js`'s and `stats-strip.js`'s.
 *
 * ⛔ THE ADDRESS IS THE VIEW: every press writes it, and so does a pan or a zoom when it ends; a reload, the back button and
 * a shared link read it back.
 *
 * ⛔ WHAT WAS LAST DRAWN STAYS while the next answer is on its way and when it does not come — dimmed then, under a line
 * that says so (§ 10.4) — so a failure is never a chart of zeros.
 */

import { agentPictures } from '../floor/agent-picture.js';
import { loadCharacters, svgUri } from '../floor/cab-paint.js';
import { request } from '../wire/building.js';
import { viewerZone } from '../wire/clock.js';
import { wireMs } from '../wire/duration.js';
import { pageElement, pictureIn, sayIn } from '../wire/page-element.js';
import { bucketRequest, drillCard } from './stats-drill.js';
import { chosenAfter, collectionLine, filterRows, filterWords, rangeWords, readoutWords, requestsOf, seriesUrl } from './stats-model.js';
import { chartGestures, chartKeys, stripGestures } from './stats-moves.js';
import { otherCharts } from './stats-panels.js';
import { RANGES, STEPS, coarserStep, finerView, movedView, presentEnd, rangeOf, rangeView, searchOf, stepOf, stepView, viewFrom, viewOf } from './stats-scale.js';
import { overviewStrip, wholeView } from './stats-strip.js';
import { timeline } from './stats-timeline.js';
import { agentList, chartPainter, paintTable } from './stats-view.js';

/** The chart's height in CSS pixels, and in a window under 700 px. */
const HEIGHT = 280;
const NARROW_HEIGHT = 220;
const NARROW = '(max-width: 699.98px)';

/** Who holds the sign while there is no chart: the records room's own keeper, no agent of the fleet. */
const KEEPER = { id: 'records-room', species: 'owl' };

const LOADING = 'Fetching the ledgers…';
const UNREAD = 'Not fetched yet.';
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

/** A row of buttons, one for each choice: `use(key)` says which is in use, and `offer(key)` which is worth a press now, or none. */
function choices(doc, box, options, press) {
    const buttons = options.map(({ key, name }) => {
        const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

        button.addEventListener('click', () => press(key));

        return [key, button];
    });

    box.append(...buttons.map(([, button]) => button));

    return {
        use: (chosen) => buttons.forEach(([key, button]) => button.setAttribute('aria-pressed', String(key === chosen))),
        offer: (offered) => buttons.forEach(([key, button], i) => {
            button.classList.toggle('offered', key === offered);
            button.textContent = key === offered ? `switch to ${options[i].name}?` : options[i].name;
        }),
    };
}

/**
 * The card the chart stands in: the drawing, its readout and its table, and what stands there instead while there is
 * nothing to draw. Given an answer it paints it; given trouble it dims what it last drew and says what is wrong.
 * `card` is the drill-down: `open(bucket, x, band)` is told of a bar pressed, how far across the plot its middle stands and how
 * wide it is, and while it `isOpen()` its bar stays the one ringed and read out, whatever a pointer crosses.
 */
function chartCard(doc, window, el, card) {
    const svg = el('chart');
    const painter = chartPainter(svg);
    const narrow = window.matchMedia(NARROW);
    let chart = null;
    /**
     * When the bucket under the pointer, last tapped or moved to by the keyboard begins, or `null`. It is a time, so that it
     * stays the same bucket while the chart moves under it.
     */
    let pointed = null;

    const place = () => chart.buckets.findIndex(({ start }) => start === pointed);

    /** The bucket the readout tells: the one pointed at, or else the newest with figures. `undefined` while none has come. */
    const told = () => chart.buckets[place()] ?? chart.buckets.findLast(({ absent }) => absent === null) ?? chart.buckets.at(-1);

    function readOut() {
        const [at, bucket] = [place(), told()];
        // A window past every bucket held is one bare sheet, which has words while a read is out for it.
        const without = () => (chart.sheets[0].words === '' ? UNREAD : LOADING);

        painter.mark(at === -1 ? null : at);
        sayIn(el('readout'), bucket === undefined ? without() : readoutWords(bucket));
    }

    function draw() {
        if (chart === null) {
            return;
        }

        painter.paint(chart, { width: el('plot').clientWidth, height: narrow.matches ? NARROW_HEIGHT : HEIGHT });
        readOut();
    }

    function point(time) {
        if (chart !== null && time !== pointed) {
            pointed = time;
            readOut();
        }
    }

    const under = painter.follow((x) => chart?.buckets[painter.at(x)], (bucket) => point(bucket?.start ?? null), card.isOpen);

    function open(bucket) {
        if (bucket !== undefined) {
            if (card.isOpen()) {
                // The press on this bar was kept from the readout, which was the open one's.
                point(bucket.start);
            }

            card.open(bucket, painter.middle(chart.buckets.indexOf(bucket)), painter.middle(1) - painter.middle(0));
        }
    }

    svg.addEventListener('click', (event) => open(under(event)));
    svg.addEventListener('focus', () => point(chart === null ? null : told()?.start ?? null));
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
        painter,
        point,
        told,
        /** Opens the bar the readout tells. */
        open() {
            const bucket = told();

            point(bucket.start);
            open(bucket);
        },
        focus: () => svg.focus({ preventScroll: true }),
        /** The chart while it is being moved: the drawing and its readout alone. */
        slide(next) {
            chart = next;
            el('card').setAttribute('aria-busy', 'false');
            draw();
        },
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
    const picture = ({ seat_id: seatId, species }) => (species === null ? null : pictures({ seat_id: seatId, species, pose: 'present', glyph: null }));
    const paint = agentList(el('agents'), (key, ticked) => go({ ...view, agents: chosenAfter(rows, key, ticked) }));

    el('all').addEventListener('click', () => go({ ...view, agents: null }));
    el('none').addEventListener('click', () => go({ ...view, agents: [] }));

    function draw() {
        rows = filterRows(listed, view.agents, known);
        sayIn(el('filter-words'), listed.length === 0 && view.agents === null ? 'Agents: all' : filterWords(rows, view.agents));
        paint(rows, picture);
    }

    return {
        picture,
        /** The agents the view counts, and any of `keys` beside them, as the list's own rows. */
        counted(keys) {
            const chosen = rows.filter((row) => row.chosen).map((row) => row.key);

            return filterRows([], [...new Set([...chosen, ...keys])], known);
        },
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

    return {
        show(next) {
            const now = window.Date.now();

            view = next;
            pressed.step.use(view.step);
            pressed.range.use(rangeOf(view, now));
            el('later').disabled = view.to >= presentEnd(view.step, now);
            sayIn(el('range'), `${rangeWords(view)} · your local time`);
        },
        view: () => view,
        offer: pressed.step.offer,
    };
}

/** @param {Document} doc @param {Window} window */
export function startStatsPage(doc, window) {
    const el = (id) => pageElement(doc, 'the stats page', `stats-${id}`);
    const zone = viewerZone();
    const card = chartCard(doc, window, el, { open: openBucket, isOpen: () => drill.isOpen() });
    const filter = agentFilter(el, go, JSON.parse(el('body').dataset.furnitureBox));
    const control = controls(doc, window, el, go);
    const others = otherCharts(window, el, (url) => read(window, url), zone);
    const strip = overviewStrip(el('overview'), el('strip'));
    /** The pointers down on the chart or the strip. */
    const fingers = new Set();
    const time = timeline(window, { series: (view) => read(window, requestsOf(view, zone).series), moved, settled, offer: control.offer, pressed: () => fingers.size > 0 });
    const drill = drillCard({ card: el('drill'), when: el('drill-when'), words: el('drill-words'), agents: el('drill-agents'), finer: el('drill-finer'), shut: el('drill-shut') }, {
        ask: (bucket) => read(window, bucketRequest(bucket, time.holding().step, time.holding().agents, zone)),
        rows: filter.counted,
        picture: filter.picture,
        choose: (key) => go({ ...control.view(), agents: [key] }),
        finer: (bucket) => go(finerView(bucket, time.holding().step, time.holding().agents, window.Date.now())),
        shut: card.focus,
    });
    /** Counts the views asked for, so that an answer to one already left is dropped. */
    let asked = 0;
    /** The view whose answer is on its way, or `null`. */
    let pending = null;
    let [range, whole, address] = [null, null, null];
    /**
     * The view every chart of the page is painted from, and the address its window comes to rest at, which names whole buckets
     * where the view need not. `null` while what shows is not all of one view.
     */
    let painted = null;

    function collection(line) {
        sayIn(el('problem'), line?.problem ? line.text : null);
        sayIn(el('notice'), line === null || line.problem ? null : line.text);
    }

    function answered(answer, view) {
        if (answer?.body === undefined) {
            if (answer === null) {
                time.clear();
            }

            const trouble = troubleOf(answer, view, go, () => load(view), window);

            painted = null;

            if (time.holding() !== null) {
                // A stretch of it that was to come with this answer is on its way no more.
                card.slide(time.chart());
            }

            card.trouble(trouble);
            others[trouble.blank ? 'hide' : 'dim']();

            return;
        }

        const { collected } = answer.body;

        drill.shut();
        collection(collectionLine(collected));

        if (collected.from === null) {
            time.clear();
            card.paint({ begun: false }, []);
            others.hide();

            return;
        }

        paint(view, time.begin(answer.body, view.agents), answer.body);
        strip.show(time.range());
        loadWhole(wholeView(wireMs(collected.from), view.agents, window.Date.now()));
    }

    /** A view at rest: its chart, and the other charts from the same buckets. */
    function paint(view, chart, answer) {
        painted = { view, rest: searchOf(time.view()) };
        card.paint(chart, chart.start === null ? [] : [['go to the start', () => go(viewFrom(view, chart.start, window.Date.now()))]]);
        others.paint(chart, answer, view);
    }

    /** The strip is asked for once for each choice of agents, and again once the present has moved on by an hour. */
    async function loadWhole(view) {
        const series = seriesUrl(view, zone, ['working_ms']);

        if (series === whole) {
            return;
        }

        whole = series;

        const { body } = await read(window, series);

        if (series === whole) {
            sayIn(el('strip-trouble'), body === undefined ? 'The overview could not be loaded.' : null);
            whole = body === undefined ? null : whole;
            el('strip').hidden = body === undefined;

            if (body !== undefined) {
                strip.paint(body);
            }
        }
    }

    /** A step of a pan or a zoom. It takes the place of an answer still on its way. */
    function moved(chart, span) {
        [asked, pending] = [asked + 1, null];
        drill.shut();
        card.slide(chart);
        strip.show(span);
        control.show(time.view());
    }

    /**
     * The view a pan or a zoom ended at, and the held buckets it covers: read only where not all of it is held. One that ends
     * where it began leaves the page as it was painted, and only the main chart, which followed the hand, is drawn again.
     */
    function settled(rest, chart, answer) {
        const still = answer !== null && painted?.rest === searchOf(rest);
        const view = still ? painted.view : rest;

        write(view);
        control.show(view);
        filter.show(view);
        strip.show(time.range());

        if (answer === null) {
            card.slide(chart);
            load(view);

            return;
        }

        if (still) {
            card.slide(chart);
        } else {
            paint(view, chart, answer);
        }

        loadAgents(requestsOf(view, zone).agents);
    }

    function openBucket(bucket, x, band) {
        drill.open(bucket, time.holding().step, { x, band, width: el('plot').clientWidth });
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

        pending = view;
        card.wait();
        loadAgents(agents);

        const answer = series === null ? null : await read(window, series);

        if (mine === asked) {
            pending = null;
            answered(answer, view);
        }
    }

    function show(view) {
        time.drop();
        drill.shut();
        control.offer(null);
        control.show(view);
        filter.show(view);
        load(view);
    }

    /** The view into the address, as an entry of the browser's history where it is another one. */
    function write(view) {
        if (searchOf(view) !== address) {
            address = searchOf(view);
            window.history.pushState(null, '', address);
        }
    }

    function go(view) {
        write(view);
        show(view);
    }

    /**
     * Whether a hand can move the chart: there is one, and no other step or agents are on their way, which a move of the old
     * chart would undo.
     */
    function movable() {
        const held = time.holding();

        return held !== null && (pending === null || (pending.step === held.step && pending.agents === held.agents));
    }

    /** The keyboard's bucket put on another, which the window follows as far as it must. */
    function pointAt(number) {
        const [first, last] = time.ends();
        const at = Math.min(last, Math.max(first, number));

        ring(time.timeAt(at));
        time.reach(at);
    }

    /** The keyboard's bucket is this one, and no longer the one a card is open on. */
    function ring(start) {
        drill.shut();
        card.point(start);
    }

    /** The keyboard's bucket, by number. */
    const pointedAt = () => time.numberAt(card.told().start);

    function wireMoves() {
        const acts = { movable, pan: time.pan, zoom: time.zoom };

        chartGestures(el('chart'), card.painter, acts);
        chartKeys(el('chart'), {
            movable: () => movable() && card.told() !== undefined,
            step: (by) => pointAt(pointedAt() + by),
            screen(by) {
                const [at, { count }] = [pointedAt(), time.window()];

                time.pan(by);

                const { first } = time.window();

                ring(time.timeAt(Math.min(first + count - 1, Math.max(first, at + by * count))));
            },
            zoom(factor) {
                const { first, count } = time.window();

                time.zoom((pointedAt() + 0.5 - first) / count, factor);
            },
            end: (which) => pointAt(time.ends()[which]),
            open() {
                // A move still under way ends here, so that the card is put beside a bar at rest.
                time.released();
                card.open();
            },
            shut: drill.shut,
        });
        stripGestures(el('overview'), { movable, span: time.range, timeAt: strip.timeAt, moveTo: time.panTo });

        for (const svg of [el('chart'), el('overview')]) {
            svg.addEventListener('pointerdown', ({ pointerId, button }) => {
                // Only the button that drags: the menu another one opens can keep the event that would end its press.
                if (button === 0) {
                    fingers.add(pointerId);
                }
            });
        }

        for (const type of ['pointerup', 'pointercancel']) {
            // Heard on the window, where a press that ends outside the chart ends too.
            window.addEventListener(type, ({ pointerId }) => {
                if (fingers.delete(pointerId) && fingers.size === 0) {
                    time.released();
                }
            });
        }

        new window.ResizeObserver(strip.draw).observe(el('strip'));
    }

    const readAddress = () => viewOf(window.location.search, window.Date.now());

    window.addEventListener('popstate', () => {
        const view = readAddress();

        address = searchOf(view);
        show(view);
    });
    wireMoves();
    el('body').hidden = false;

    const first = readAddress();

    address = searchOf(first);
    window.history.replaceState(null, '', address);
    show(first);

    loadCharacters().then((characters) => {
        filter.dress(characters);
        pictureIn(el('keeper'), characters === null ? null : svgUri(characters.standingFrame(KEEPER.id, KEEPER.species)));
    });
}
