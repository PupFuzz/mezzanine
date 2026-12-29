/**
 * THE WALL SCREEN, DRIVEN — `wire/wall-mode.js`'s choice of the next floor over held seats, and its controller over a stand-in
 * window whose timers are run by hand, a stand-in `fetch` and a stand-in address bar. `node`, no dependencies. Driven by
 * `Tests\Feature\Floor\TheWallScreenToursTheFloorsItReachesTest`.
 *
 * argv[2]: the `wire/` module directory (the shipped one, or a mutated copy's). stdin: ignored. stdout: JSON, each case of
 * `CASES` by its name with what it answered.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Element } from './fake-floor-page.mjs';

const { WALL_EXIT_MS, WALL_STEP_MS, nextStop, wallMode } = await import(pathToFileURL(join(process.argv[2], 'wall-mode.js')).href);

const FLOORS = ['attic', 'cellar', 'greenhouse', 'loft'].map((floor) => ({ floor, name: `The ${floor}`, rooms: [{ install_id: `${floor}-room` }] }));
const seat = (floor, render_state = 'working', more = {}) => ({ seat_id: `${floor}-${render_state}`, install_id: `${floor}-room`, render_state, ...more });
/** Somebody in the attic, the greenhouse and the loft; the cellar's one desk is an empty chair. */
const BUSY = [seat('attic'), seat('cellar', 'offline'), seat('greenhouse', 'idle'), seat('loft')];

const confirmed = () => true;

/** The floors a tour of `steps` steps visits from `from`; `null` where it stays. */
function tour(seats, from, steps, isConfirmed = confirmed, floors = FLOORS) {
    const visited = [];
    let at = from;

    for (let i = 0; i < steps; i += 1) {
        const next = nextStop(floors, seats, isConfirmed, at);

        visited.push(next?.floor ?? null);
        at = next?.floor ?? at;
    }

    return visited;
}

const LIVE = { mode: 'normal', connected: true, reload_required: false };
const PAGE = { ok: true, redirected: false };

/** A wall screen's page. `answers` is what each address answers in turn, the last one for good; a string is a network error. */
function screen({ feed = LIVE, next = () => '/floor/loft?wall=1', answers = [PAGE] } = {}) {
    const main = new Element('main');
    const header = new Element('header');
    const health = new Element('details');
    const listeners = {};
    const timers = [];
    const said = { asked: [], went: [], reloads: 0 };
    const page = {
        feed,
        next,
        said,
        body: new Element('body'),
        async step() { await timers.find(({ ms }) => ms === WALL_STEP_MS).fire(); },
        press(type, event = {}) { listeners[type]?.(event); },
        lapse() { timers.filter(({ ms }) => ms === WALL_EXIT_MS).forEach(({ fire }) => fire()); },
        get retrying() { return health.parentNode.children[1].hidden ? null : health.parentNode.children[1].textContent; },
        get banner() {
            const [, banner] = main.children;

            return banner.hidden ? null : banner.children.filter((line) => !line.hidden).map((line) => line.textContent);
        },
    };

    main.append(header);
    header.append(health);

    page.mode = wallMode({
        doc: { createElement: (name) => new Element(name), body: page.body },
        view: {
            addEventListener: (type, fn) => { listeners[type] = fn; },
            setTimeout: (fire, ms) => {
                const timer = { ms, fire: () => { timers.splice(timers.indexOf(timer), 1); return fire(); } };

                timers.push(timer);

                return timer;
            },
            clearTimeout: (timer) => { if (timer !== null) { timers.splice(timers.indexOf(timer), 1); } },
        },
        fetch: async (address) => {
            const answer = answers.length > 1 ? answers.shift() : answers[0];

            said.asked.push(address);
            page.during?.();

            if (typeof answer === 'string') {
                throw new TypeError(answer);
            }

            return answer;
        },
        location: {
            href: 'http://floor.test/floor/attic?wall=1',
            pathname: '/floor/attic',
            assign: (address) => said.went.push(address),
            reload: () => { said.reloads += 1; },
        },
        health,
        feed: () => page.feed,
        next: () => page.next(),
    });

    return page;
}

/** What a page did over `steps` steps: what it asked for, where it went, how often it reloaded, and the line it shows after. */
async function stepped(given, steps = 1) {
    const page = screen(given);

    for (let i = 0; i < steps; i += 1) {
        await page.step();
    }

    return [page.said.asked.length, page.said.went, page.said.reloads, page.retrying];
}

const asking = seat('loft', 'blocked', { blocked_since: '2026-08-23T14:31:00.000Z' });
const stuck = seat('attic', 'stalled');

const CASES = {
    'the tour in the building\'s order': () => tour(BUSY, 'attic', 4),
    'from the lobby': () => tour(BUSY, null, 1),
    'from a floor with nobody on it': () => tour(BUSY, 'cellar', 1),
    'one floor with somebody on it': () => tour([seat('attic'), seat('cellar', 'stale')], 'attic', 2),
    'nobody anywhere': () => tour([seat('cellar', 'offline')], 'attic', 1),
    'no layout held': () => tour(BUSY, 'attic', 1, confirmed, null),
    'one floor needs a person': () => tour([...BUSY, asking], 'loft', 2),
    'another floor needs a person': () => tour([...BUSY, stuck], 'greenhouse', 2),
    'two floors need a person': () => tour([...BUSY, asking, stuck], 'attic', 3),
    'the wait is over': () => [...tour([...BUSY, asking], 'loft', 1), ...tour(BUSY, 'loft', 3)],
    'a waiting agent the page lost': () => tour([...BUSY, asking], 'loft', 1, (held) => held !== asking),
    'a step': () => stepped({}),
    'nowhere to go': () => stepped({ next: () => null }),
    'the feed is not live': () => Promise.all([
        ...['down', 'reconnecting', 'backoff', 'grace', 'signed-out'].map((mode) => stepped({ feed: { ...LIVE, mode } })),
        stepped({ feed: { ...LIVE, connected: false } }),
    ]),
    'the next page is a network error': () => stepped({ answers: ['Failed to fetch'] }),
    'the next page is a server error': () => stepped({ answers: [{ ok: false, redirected: false }] }),
    'the next page is the sign-in page': () => stepped({ answers: [{ ok: true, redirected: true }] }),
    'the next page answers at the second step': () => stepped({ answers: [{ ok: false, redirected: false }, PAGE] }, 2),
    'the server answers and there is nowhere to go': async () => {
        const page = screen({ answers: ['Failed to fetch'] });

        await page.step();
        page.next = () => null;
        await page.step();

        return page.retrying;
    },
    'somebody comes to need a person here while the next page is fetched': async () => {
        const page = screen();

        page.during = () => { page.next = () => null; };
        await page.step();

        return page.said.went;
    },
    'a new version': () => stepped({ feed: { mode: 'reload-required', connected: false, reload_required: true } }),
    'a new version the server does not serve yet': () => stepped({
        feed: { mode: 'reload-required', connected: false, reload_required: true }, answers: [{ ok: false, redirected: false }],
    }),
    'the banner': () => {
        const page = screen();
        const shown = (needing, floor, picture = 'live') => {
            page.mode.after({ picture, needing }, needing.map(() => ({ floor })));

            return page.banner;
        };

        return [page.banner, shown([asking, stuck], 'The loft'), shown([stuck], 'The attic'), shown([asking], null), shown([asking], 'The loft', 'not_current'), shown([], null)];
    },
    'the way out': () => {
        const page = screen();
        const [exit] = page.body.children;
        const seen = [exit.hidden];

        for (const type of ['keydown', 'pointermove', 'pointerdown']) {
            page.press(type);
            page.press(type);
            seen.push(exit.hidden);
            page.lapse();
            seen.push(exit.hidden);
        }

        exit.dispatch('click');
        page.press('keydown', { key: 'Escape' });

        return [seen, page.said.went];
    },
};

const said = {};

for (const [name, run] of Object.entries(CASES)) {
    try {
        said[name] = await run();
    } catch (error) {
        said[name] = { threw: error.message };
    }
}

console.log(JSON.stringify(said));
