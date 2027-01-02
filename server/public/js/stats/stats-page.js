/**
 * THE STATS PAGE's WIRING — `docs/design/plan-16028-stats.md` § 10: the controls, the page's address, what is asked of the
 * server, and which of the page's states shows. What a view is and how a press moves it is `stats-scale.js`'s, what an
 * answer means `stats-model.js`'s, and the drawing `stats-view.js`'s. The buckets held and the window on them are
 * `stats-timeline.js`'s, what a hand does to it `stats-moves.js`'s, the card the chart stands in `stats-card.js`'s, and the
 * drill-down and the strip beside it `stats-drill.js`'s and `stats-strip.js`'s.
 *
 * ⛔ THE ADDRESS IS THE VIEW: every press writes it, and so does a pan or a zoom when it ends; a reload, the back button and
 * a shared link read it back.
 *
 * ⛔ WHAT WAS LAST DRAWN STAYS while the next answer is on its way and when it does not come, so a failure is never a chart of
 * zeros: it is dimmed then, under a line that says so (§ 10.4), unless what was read ahead has brought the view whole.
 */

import { agentPictures } from '../floor/agent-picture.js';
import { loadCharacters, svgUri } from '../floor/cab-paint.js';
import { request } from '../wire/building.js';
import { viewerZone } from '../wire/clock.js';
import { wireMs } from '../wire/duration.js';
import { keepKeyboard, pageElement, pictureIn, sayIn } from '../wire/page-element.js';
import { chartCard } from './stats-card.js';
import { bucketRequest, drillCard } from './stats-drill.js';
import { chosenAfter, collectionLine, filterRows, filterWords, rangeWords, requestsOf, seriesUrl } from './stats-model.js';
import { chartMoves } from './stats-moves.js';
import { otherCharts } from './stats-panels.js';
import { RANGES, STEPS, coarserStep, finerView, movedView, presentEnd, rangeOf, rangeView, searchOf, stepOf, stepView, viewFrom, viewOf } from './stats-scale.js';
import { smallWindow } from './stats-sheet.js';
import { overviewStrip, wholeView } from './stats-strip.js';
import { timeline } from './stats-timeline.js';
import { agentList } from './stats-view.js';

/** Who holds the sign while there is no chart: the records room's own keeper, no agent of the fleet. */
const KEEPER = { id: 'records-room', species: 'owl' };

/**
 * One read, as the page tells them apart: an answer, a request the server refused with a sentence of its own and what
 * would be answered in its place (§ 9.3), a session that has ended, or a read that did not come.
 *
 * @returns {Promise<{body: object}|{refused: string, longerStep: boolean, everyAgent: boolean}|{signedOut: true}|{failed: true}>}
 */
async function read(window, url) {
    const { status, ok, body } = await request((...asked) => window.fetch(...asked), url);

    if (status === 401 || status === 403) {
        return { signedOut: true };
    }

    if (status === 422 && body !== null) {
        return { refused: body.message, longerStep: body.longer_step, everyAgent: body.every_agent };
    }

    return ok && body !== null ? { body } : { failed: true };
}

/**
 * A read made once for each address it is given one after another, and again for one that did not come. `got` is told the
 * body, `undefined` where none came, of the last asked for alone.
 */
function askedOnce(window, got) {
    let last = null;

    return async (url) => {
        if (url === last) {
            return;
        }

        last = url;

        const { body } = await read(window, url);

        if (url === last) {
            last = body === undefined ? null : last;
            got(body);
        }
    };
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
        return { text: answer.refused, offers: answer.everyAgent ? everyone : [] };
    }

    const coarser = coarserStep(view);
    const offers = coarser === null ? [] : [[`show it in ${stepOf(coarser).name} steps`, () => go({ ...view, step: coarser })]];

    return { text: answer.refused, offers };
}

/** A row of buttons, one for each choice: `use(key)` says which is in use, `offer(key)` which is worth a press now, or none, and `button(key)` is one's own. */
function choices(doc, box, options, press) {
    const buttons = options.map(({ key, name }) => {
        const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

        button.addEventListener('click', () => press(key));

        return [key, button];
    });

    box.append(...buttons.map(([, button]) => button));

    return {
        button: (chosen) => buttons.find(([key]) => key === chosen)[1],
        use: (chosen) => buttons.forEach(([key, button]) => button.setAttribute('aria-pressed', String(key === chosen))),
        offer: (offered) => buttons.forEach(([key, button], i) => {
            button.classList.toggle('offered', key === offered);
            button.textContent = key === offered ? `switch to ${options[i].name}?` : options[i].name;
        }),
    };
}

/** The agent filter: the list, its line, and the two presses for all of them and none. */
function agentFilter(doc, el, go, box) {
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
        // The filter's own line has the keyboard of an agent that leaves the list.
        keepKeyboard(doc, () => paint(rows, picture), () => el('filter-words').parentElement);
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
        step: choices(doc, el('steps'), STEPS, (key) => {
            // The step in use asks for nothing: `stepView()` would stretch a range of fewer than `FEWEST` buckets.
            if (key !== view.step) {
                go(stepView(view, key, window.Date.now()));
            }
        }),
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
            // The step in use, and not *earlier*: pressed again by a key that is held down, it does nothing.
            keepKeyboard(doc, () => {
                el('later').disabled = view.to >= presentEnd(view.step, now);
            }, () => pressed.step.button(view.step));
            sayIn(el('range'), `${rangeWords(view)} · your local time`);
        },
        view: () => view,
        offer: pressed.step.offer,
    };
}

/** The page's address and the browser's history: `show(view)` is told the view it names as the page opens and at each back or forward. */
function addressBar(window, show) {
    let search = null;

    function named() {
        const view = viewOf(window.location.search, window.Date.now());

        search = searchOf(view);

        return view;
    }

    window.addEventListener('popstate', () => show(named()));

    return {
        begin() {
            const view = named();

            window.history.replaceState(null, '', search);
            show(view);
        },
        /** A view into the address, as an entry of the history where it is another one. */
        write(view) {
            if (searchOf(view) !== search) {
                search = searchOf(view);
                window.history.pushState(null, '', search);
            }
        },
    };
}

/** @param {Document} doc @param {Window} window */
export function startStatsPage(doc, window) {
    const el = (id) => pageElement(doc, 'the stats page', `stats-${id}`);
    const zone = viewerZone();
    const card = chartCard(doc, window, el, { open: openBucket, isOpen: () => drill.isOpen() });
    const filter = agentFilter(doc, el, go, JSON.parse(el('body').dataset.furnitureBox));
    const control = controls(doc, window, el, go);
    const address = addressBar(window, show);
    const others = otherCharts(window, el, (url) => read(window, url), zone, card);
    const strip = overviewStrip(el('overview'), el('strip'));
    const time = timeline(window, { series: (view) => read(window, requestsOf(view, zone).series), moved, settled, landed, offer: control.offer, pressed: () => moves.pressed() });
    const drill = drillCard({ card: el('drill'), when: el('drill-when'), words: el('drill-words'), agents: el('drill-agents'), finer: el('drill-finer'), shut: el('drill-shut') }, {
        ask: (bucket) => read(window, bucketRequest(bucket, time.holding().step, time.holding().agents, zone)),
        rows: filter.counted,
        picture: filter.picture,
        choose: (key) => go({ ...control.view(), agents: [key] }),
        finer: (bucket) => go(finerView(bucket, time.holding().step, time.holding().agents, window.Date.now())),
        opened: () => small.cardOpened(),
    });
    const small = smallWindow(window, { filter: el('filter'), line: el('filter-words'), shut: el('filter-shut'), plot: el('plot'), card: el('drill') }, drill.shut);
    /** The strip is asked for once for each choice of agents, and again once the present has moved on by an hour. */
    const loadWhole = askedOnce(window, (body) => {
        sayIn(el('strip-trouble'), body === undefined ? 'The overview could not be loaded.' : null);
        el('strip').hidden = body === undefined;

        if (body !== undefined) {
            strip.paint(body);
        }
    });
    /** The agents of a range are asked for once: ticking one asks only for the chart. */
    const loadAgents = askedOnce(window, (body) => filter.list(body?.agents ?? null));
    const moves = chartMoves(window, { chart: el('chart'), overview: el('overview') }, { card, drill, time, strip, others, coming: () => pending });
    /** Counts the views asked for, so that an answer to one already left is dropped. */
    let asked = 0;
    /** The view whose answer is on its way, or `null`. */
    let pending = null;
    /** Where the window stood when that view was asked for, as the address of a view, or `null` with no chart. */
    let stood = null;
    /** The view on its way that a move has taken the place of, until the move ends, or `null`. */
    let left = null;
    /**
     * The view every chart of the page is painted from, and the address its window comes to rest at, which names whole buckets
     * where the view need not. `null` while what shows is not all of one view.
     */
    let painted = null;

    function collection(line) {
        sayIn(el('problem'), line?.problem ? line.text : null);
        sayIn(el('notice'), line === null || line.problem ? null : line.text);
    }

    /** @param {boolean} lacked whether not all of the window was held when the view was asked for */
    function answered(answer, view, lacked) {
        if (answer?.failed && lacked && drawnFromHeld()) {
            return;
        }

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
        loadWhole(seriesUrl(wholeView(wireMs(collected.from), view.agents, window.Date.now()), zone, ['working_ms']));
    }

    /** A view at rest: its chart, and the other charts from the same buckets. */
    function paint(view, chart, answer) {
        painted = { view, rest: searchOf(time.view()) };
        card.paint(chart, chart.start === null ? [] : [['go to the start', () => go(viewFrom(view, chart.start, window.Date.now()))]]);
        others.paint(chart, answer, view);
    }

    /** A step of a pan or a zoom. It takes the place of an answer still on its way. */
    function moved(chart, span) {
        left ??= pending;
        [asked, pending] = [asked + 1, null];
        drill.shut();
        card.slide(chart);
        strip.show(span);
        control.show(time.view());
    }

    /**
     * The view a pan or a zoom ended at, and the held buckets it covers: read only where not all of it is held. One that ends
     * where it began leaves the page as it was painted: the main chart, which followed the hand, is drawn again, and the other
     * charts over time, which may have been told of a bar on the way, tell theirs again. Where another view was on its way as
     * it began, that one is still the page's, and is asked for again.
     */
    function settled(rest, chart, answer) {
        const at = searchOf(rest);
        const still = answer !== null && painted?.rest === at;
        const awaited = left !== null && stood === at && searchOf(left) !== at;
        const view = awaited ? left : still ? painted.view : rest;

        left = null;

        address.write(view);
        control.show(view);
        filter.show(view);
        strip.show(time.range());

        if (answer === null) {
            card.slide(chart);
            load(view);

            return;
        }

        if (still || awaited) {
            card.slide(chart);
            others.readOut();
        } else {
            paint(view, chart, answer);
        }

        if (awaited) {
            load(view);
        } else {
            loadAgents(requestsOf(view, zone).agents);
        }
    }

    /**
     * The page's view drawn from what was read ahead, where its own read has failed: with all of its buckets held the window
     * is that view, unless another has been asked for since. Answers whether it was.
     */
    function drawnFromHeld() {
        const whole = time.whole() && searchOf(control.view()) === searchOf(time.view());

        if (whole) {
            drill.shut();
            time.settle();
        }

        return whole;
    }

    /** A read ahead has ended under a chart that lacked some of its buckets. While a read is out its answer is what is drawn next. */
    function landed() {
        if (pending === null && !drawnFromHeld()) {
            card.slide(time.chart());
        }
    }

    function openBucket(bucket, x, band, back) {
        drill.open(bucket, time.holding().step, { x, band, width: el('plot').clientWidth }, back);
    }

    async function load(view) {
        const mine = asked += 1;
        const { series, agents } = requestsOf(view, zone);
        const lacked = !time.whole();

        pending = view;
        stood = time.holding() === null ? null : searchOf(time.view());
        card.wait();
        loadAgents(agents);

        const answer = series === null ? null : await read(window, series);

        if (mine === asked) {
            pending = null;
            answered(answer, view, lacked);
        }
    }

    function show(view) {
        left = null;
        time.drop();
        drill.shut();
        control.offer(null);
        control.show(view);
        filter.show(view);
        load(view);
    }

    function go(view) {
        address.write(view);
        show(view);
    }

    new window.ResizeObserver(strip.draw).observe(el('strip'));
    el('body').hidden = false;
    address.begin();

    loadCharacters().then((characters) => {
        filter.dress(characters);
        pictureIn(el('keeper'), characters === null ? null : svgUri(characters.standingFrame(KEEPER.id, KEEPER.species)));
    });
}
