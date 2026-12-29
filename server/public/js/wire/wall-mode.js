/**
 * THE WALL SCREEN — a live page left on a screen nobody attends (`docs/design/FLOOR.md § 4.4`, `?wall=1`): the tour of the
 * building's floors, the banner that names who needs a person, the line that says a page could not be reached, and the way out.
 *
 * ⛔ IT NEVER LEAVES THE PAGE IT IS ON FOR ONE IT HAS NOT JUST FETCHED. A live page reconnects by itself; the browser's error
 * page and the sign-in page wait for a person, and nobody is there.
 *
 * The server decides that a page is a wall screen (`App\Support\WallScreen`), and the page reads it off the body's class.
 */

import { EMPTY_CHAIR, faceOf } from '../desk/desk-poses.js';
import { hourMinute } from '../desk/state-words.js';
import { attentionNow } from '../floor/attention.js';
import { floorOf } from '../lobby/lobby-model.js';
import { SEAT_CLOCK } from './age-readout.js';
import { clockTime } from './clock.js';
import { countShown, needsPerson } from './needs-person.js';
import { sayIn } from './page-element.js';
import { alertText } from './person-alert.js';

/** § 12's *Wall screen step*: how long the tour stands on a floor, and how long until a page that failed is asked for again. */
export const WALL_STEP_MS = 30_000;

/** § 12's *Wall screen exit*: how long the way out is shown after a key or a pointer. */
export const WALL_EXIT_MS = 5_000;

/** What keeps the next page a wall screen. */
export const WALL_QUERY = '?wall=1';

const NOT_REACHED = 'not live — retrying';

export function isWall(document) {
    return document.body.classList.contains('page-wall');
}

/** Whether the tour may move on: only over a feed that is live, since the floor it would leave may be out of date. */
export function mayStep(feed) {
    return feed.mode === 'normal' && feed.connected;
}

/**
 * The floor the tour goes to from `currentKey`, the next in the building's order; `null` where it stays. It visits the
 * floors holding an agent that needs a person while there are any, else those that draw a character.
 *
 * @param {Array<object>|null} floors the composed building (`lobby/lobby-model.js`'s `floors()`), `null` with no layout held
 * @param {Iterable<object>} seats the building's held seats
 * @param {function(object): boolean} confirmed whether the page has not lost a seat to failed reads
 * @param {string|null} currentKey the floor the page draws; `null` on the lobby, whose next floor is the first
 */
export function nextStop(floors, seats, confirmed, currentKey) {
    if (floors === null) {
        return null;
    }

    const held = [...seats];
    const holding = (wanted) => {
        const found = held.filter(wanted).map((seat) => floorOf(seat, floors));

        return floors.filter((floor) => found.includes(floor));
    };
    const needing = holding((seat) => needsPerson(seat, confirmed(seat)));
    const stops = needing.length > 0 ? needing : holding((seat) => faceOf(seat, confirmed(seat)).pose !== EMPTY_CHAIR);
    const at = floors.findIndex(({ floor }) => floor === currentKey);
    const next = stops.find((floor) => floors.indexOf(floor) > at) ?? stops[0];

    return next === undefined || next.floor === currentKey ? null : next;
}

/**
 * The page's wall screen, started: its elements put in the page, and the tour's one timer armed.
 *
 * @param {{doc: Document, view: Window, fetch: function(string): Promise<Response>, location: Location, health: HTMLElement,
 *         feed: function(): object, next: function(): (string|null)}} page
 *        `health` the header's health line; `feed` the client's `feed` as it stands; `next` the address of `nextStop()`'s floor
 * @returns {{after: function(object, Array<object>): void}} `after(attention, entries)`: called on every paint, as the person
 *          alert's is (`wire/person-alert.js`)
 */
export function wallMode({ doc, view, fetch, location, health, feed, next }) {
    const make = (tag, className) => Object.assign(doc.createElement(tag), { className, hidden: true });
    const banner = make('div', 'wall-banner');
    const [who, since] = [make('p', 'wall-banner-who'), make('p', 'wall-banner-since')];
    const retrying = make('p', 'wall-retrying');
    const exit = make('button', 'wall-exit');

    banner.setAttribute('role', 'status');
    banner.append(who, since);
    retrying.setAttribute('role', 'status');
    exit.setAttribute('type', 'button');
    exit.textContent = 'Exit wall screen';
    health.after(retrying);
    health.closest('header').after(banner);
    doc.body.append(exit);

    const leave = () => location.assign(location.pathname);
    let hiding = null;

    exit.addEventListener('click', leave);

    for (const type of ['keydown', 'pointermove', 'pointerdown']) {
        view.addEventListener(type, (event) => {
            if (event.key === 'Escape') {
                leave();

                return;
            }

            exit.hidden = false;
            view.clearTimeout(hiding);
            hiding = view.setTimeout(() => {
                exit.hidden = true;
            }, WALL_EXIT_MS);
        }, true);
    }

    /** Where the page would go now, or `null`: its own address after a deploy, which it re-opens nothing without. */
    function target() {
        const now = feed();

        if (now.reload_required) {
            return location.href;
        }

        return mayStep(now) ? next() : null;
    }

    /** Whether `address` answers with the page itself: a redirect is the sign-in page. */
    async function answers(address) {
        try {
            const { ok, redirected } = await fetch(address);

            return ok && !redirected;
        } catch {
            return false;
        }
    }

    async function step() {
        const address = target();

        if (address !== null) {
            const answered = await answers(address);

            sayIn(retrying, answered ? null : NOT_REACHED);

            // Asked again: while the page was being fetched, somebody may have come to need a person here.
            if (answered && address === target()) {
                if (feed().reload_required) {
                    location.reload();
                } else {
                    location.assign(address);
                }
            }
        } else if (mayStep(feed())) {
            sayIn(retrying, null);
        }

        view.setTimeout(step, WALL_STEP_MS);
    }

    view.setTimeout(step, WALL_STEP_MS);

    return {
        after({ picture, needing: [seat] }, [entry]) {
            const named = seat !== undefined && countShown(picture);
            const at = named ? clockTime(seat.blocked_since ?? null) : null;

            sayIn(who, named ? alertText(seat, entry.floor) : null);
            sayIn(since, at === null ? null : `since ${hourMinute(at)} (${SEAT_CLOCK})`);
            banner.hidden = !named;
        },
    };
}

/**
 * The wall screen of a page that runs the client protocol, started; `null` on a page a person attends.
 *
 * @param {{document: Document, window: Window, client: object, clock: {now: function(): number}, health: HTMLElement,
 *         floors: function(): (Array<object>|null), currentKey: function(): (string|null), addressOf: function(object): string}} page
 *        `floors` and `currentKey` as `nextStop()` reads them; `addressOf` a floor's wall-screen address, on the kind of
 *        route the page tours
 */
export function wallOf({ document, window, client, clock, health, floors, currentKey, addressOf }) {
    if (!isWall(document)) {
        return null;
    }

    return wallMode({
        doc: document,
        view: window,
        fetch: (address) => window.fetch(address),
        location: window.location,
        health,
        feed: () => client.feed,
        next: () => {
            const { isConfirmed } = attentionNow(client, clock.now());
            const stop = nextStop(floors(), client.seats.values(), isConfirmed, currentKey());

            return stop === null ? null : addressOf(stop);
        },
    });
}
