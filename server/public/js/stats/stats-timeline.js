/**
 * THE STATS PAGE's TIMELINE — `docs/design/plan-16028-stats.md` §§ 10.3, 10.11: the window on the buckets held, what moves
 * it, and what is asked of the server so that a screen each side is ready. The arithmetic is `stats-scale.js`'s and the
 * hold `stats-held.js`'s; the page draws what this hands it.
 *
 * ⛔ A MOVE DRAWS AT ONCE AND SETTLES ONCE. While a finger, a wheel or a key moves the window the main chart, the strip and the
 * controls follow; when it has been still for `STILL_MS`, or the press ends, the window comes to rest on whole buckets and is a
 * view: the address, the table and the other charts are written then, so one gesture is one entry in the browser's history.
 */

import { WAITING, answerOf, endOf, heldOf, joined, numberAt, timeAt, trimmed } from './stats-held.js';
import { mainChart } from './stats-model.js';
import { mostShown, panned, presentEnd, rested, stepOffered, zoomed } from './stats-scale.js';

/** How long the window stands still, in ms, before a wheel or a key press that moved it has ended. */
const STILL_MS = 300;

/** How much of a screen is kept ready on each side: with less than this left there, more is fetched. */
const READY = { resting: 1, moving: 0.5 };

const FETCHING = 'fetching…';

/**
 * @param {Window} window
 * @param {{series: function(object): Promise<{body: ?object}>, moved: function(object, object): void, settled: function(object, object, ?object): void,
 *          landed: function(): void, offer: function(?string): void, pressed: function(): boolean}} page `series(view)` asks for a view's buckets; `moved(chart, range)` is told of every
 *        step of a move; `settled(view, chart, answer)` of the view it ends at, `answer` being its own buckets, or `null` where not all of it is
 *        held and the page reads it; `landed()` that a read ahead has ended under a window at rest that was not all held;
 *        `offer(step)` of the step to offer at the end of a zoom; `pressed()` whether a finger or a button is still down on it
 */
export function timeline(window, page) {
    /** The buckets held, and the window on them; `null` while there is no chart to move. */
    let held = null;
    let shown = null;
    let name = '';
    let timer = null;
    /** The sides a read is out for, and those the server answered nothing for: a move that ends past one is read as a view. */
    let [asking, ended] = [new Set(), new Set()];

    const limit = () => Math.ceil(numberAt(held, presentEnd(held.step, window.Date.now())));
    const holds = ({ first, count }) => first >= held.first && first + count <= endOf(held);
    const range = () => ({ from: timeAt(held, shown.first), to: timeAt(held, shown.first + shown.count) });

    /** What the window comes to rest at, as a view. */
    function view() {
        const { from, to } = range();

        return { step: held.step, agents: held.agents, from, to: Math.min(to, presentEnd(held.step, window.Date.now())) };
    }

    /**
     * The chart of the window: `mainChart()`'s of the buckets in it, and a bare sheet over those that have not come, which says
     * so while a read is out for its side, or for the `whole` window.
     */
    function chart(whole = false) {
        const { first, count } = shown;
        // While a bucket is only partly in view, the one outside it is drawn too, for the line that runs to it.
        const spare = Number.isInteger(first) && Number.isInteger(count) ? 0 : 1;
        const from = Math.max(held.first, Math.floor(first) - spare);
        const to = Math.min(endOf(held), Math.ceil(first + count) + spare);
        const some = from < to;
        const drawn = some ? mainChart(answerOf(held, from, to), { filtered: held.agents !== null }) : { begun: true, step: held.step, name, buckets: [], sheets: [], most: 0, start: null };
        const number = some ? from : first;
        const [left, right] = [first - number, first + count - number];
        const sheet = (side, start, end) => {
            const words = whole || asking.has(side) ? FETCHING : '';

            return start < end ? [{ why: WAITING, from: start, to: end, words, short: words }] : [];
        };
        const waiting = some ? [...sheet(-1, left, 0), ...sheet(1, drawn.buckets.length, right)] : sheet(first < held.first ? -1 : 1, left, right);

        name = drawn.name;

        return { ...drawn, number, lead: left, shown: count, sheets: [...drawn.sheets, ...waiting] };
    }

    /** The chart again, where what is held of it or asked for has changed. At rest it has only where it `lacked` a bucket. */
    function redraw(lacked = !holds(shown)) {
        if (timer !== null) {
            page.moved(chart(), range());
        } else if (lacked) {
            page.landed();
        }
    }

    /** Asks for more on a side where less than `ready` of a screen is left, up to a whole screen past the window. */
    async function fetchMore(side, ready) {
        const { first, count } = shown;
        const left = side < 0 ? first - held.first : endOf(held) - first - count;
        const room = side < 0 ? Infinity : limit() - endOf(held);
        const wanted = Math.min(Math.ceil(count - left), room, mostShown(held.step));

        // A window more than a screen away from the hold is read as a view of its own once it rests.
        if (left >= count * ready || left < -count || wanted <= 0 || asking.has(side) || ended.has(side)) {
            return;
        }

        const [out, over] = [asking, ended];
        const [from, to] = side < 0 ? [held.first - wanted, held.first] : [endOf(held), endOf(held) + wanted];

        out.add(side);

        if (left < 0) {
            redraw();
        }

        const { body } = await page.series({ step: held.step, agents: held.agents, from: timeAt(held, from), to: timeAt(held, to) });

        out.delete(side);

        // The page has begun another hold while this was on its way.
        if (out !== asking) {
            return;
        }

        if (body === undefined) {
            over.add(side);
            redraw();

            return;
        }

        const lacked = !holds(shown);

        held = trimmed(joined(held, body), shown);
        redraw(lacked);
        keepReady(timer === null ? READY.resting : READY.moving);
    }

    function keepReady(ready) {
        fetchMore(-1, ready);
        fetchMore(1, ready);
    }

    /** The move is over: whole buckets, and a view of them. */
    function settle() {
        window.clearTimeout(timer);
        timer = null;
        shown = rested(shown, limit());

        if (holds(shown)) {
            page.settled(view(), chart(), answerOf(held, shown.first, shown.first + shown.count));
            keepReady(READY.resting);
        } else {
            page.settled(view(), chart(true), null);
        }
    }

    /**
     * The window where a move put it. Answers whether it moved at all. With `sweeping` nothing is fetched before it stands
     * still: a hand on the strip crosses months in a moment, and only where it stops is looked at.
     */
    function move(next, { sweeping = false } = {}) {
        if (next.first === shown.first && next.count === shown.count) {
            return false;
        }

        shown = next;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
            if (page.pressed()) {
                keepReady(READY.moving);
            } else {
                settle();
            }
        }, STILL_MS);
        page.moved(chart(), range());

        if (!sweeping) {
            keepReady(READY.moving);
        }

        return true;
    }

    return {
        /** A view's own answer: what is held from now on. Answers its chart. */
        begin(body, agents) {
            window.clearTimeout(timer);
            timer = null;
            held = heldOf(body, agents);
            shown = { first: 0, count: held.cells.length };
            [asking, ended] = [new Set(), new Set()];
            keepReady(READY.resting);

            return chart();
        },
        /** There is no chart to move. */
        clear() {
            window.clearTimeout(timer);
            [held, shown, timer, asking] = [null, null, null, new Set()];
        },
        /** Another view has been asked for: a move not yet settled never will be. */
        drop() {
            window.clearTimeout(timer);
            timer = null;
        },
        /** The step and the agents of the buckets held, or `null`. */
        holding: () => held,
        window: () => shown,
        /** Whether every bucket of the window is held. */
        whole: () => held !== null && holds(shown),
        view,
        chart: () => chart(),
        range,
        /** The buckets held, by number: the first, and the last. */
        ends: () => [held.first, endOf(held) - 1],
        /** The number of the bucket held that begins then, or `null`. */
        numberOf(start) {
            const i = held.cells.findIndex((cell) => cell.start === start);

            return i === -1 ? null : held.first + i;
        },
        timeAt: (number) => timeAt(held, number),
        /** By a share of the window's own width, later for a positive one. */
        pan: (share) => move(panned(shown, share * shown.count, limit())),
        /** So that a time stands at its left end. */
        panTo: (time) => move(panned(shown, numberAt(held, time) - shown.first, limit()), { sweeping: true }),
        /** As little as brings a bucket into it. */
        reach: (number) => move(panned(shown, Math.min(0, number - shown.first) + Math.max(0, number + 1 - shown.first - shown.count), limit())),
        /** About what stands at a share of its width. */
        zoom(share, factor) {
            const next = zoomed(shown, share, factor, held.step, limit());

            page.offer(stepOffered(next, factor, held.step));

            return move(next);
        },
        settle,
        /** The press that moved it has ended. */
        released() {
            if (timer !== null) {
                settle();
            }
        },
    };
}
