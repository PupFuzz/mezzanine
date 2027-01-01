/**
 * THE STATS PAGE's DRILL-DOWN — `docs/design/plan-16028-stats.md` §§ 9.2, 10.3: one bucket opened up into its agents, on a
 * card beside it. An agent there is a press that filters the page to it, and the card's other press shows the bucket at the
 * next finer step.
 */

import { arrange } from '../wire/arrange.js';
import { formatDuration } from '../wire/duration.js';
import { sayIn } from '../wire/page-element.js';
import { countWords, seriesUrl } from './stats-model.js';
import { neighbourStep, stepOf } from './stats-scale.js';
import { wearFace } from './stats-view.js';

const MEASURES = ['working_ms', 'helper_ms', 'seen_ms'];

/** The room between a bar and the card beside it, in CSS pixels. */
const BESIDE = 8;

/** One bucket's agents, as one read. */
export const bucketRequest = ({ start, end }, step, agents, zone) => seriesUrl({ step, from: start, to: end, agents }, zone, MEASURES, 'agent');

/**
 * The card's rows: every agent of the view, the one that worked longest first and those that were away last.
 *
 * @param {object} answer § 9.2's response for the one bucket, by agent; an agent with no series had nothing there
 * @param {Array<object>} agents `filterRows()`' rows of the agents in view and of those answered
 * @returns {Array<object>} the same rows, each with its `words`
 */
export function drillRows(answer, agents) {
    const [{ collected_ms: collected }] = answer.buckets;
    const series = new Map(answer.series.map(({ key, values }) => [key, values]));

    return agents.map((agent) => {
        const [worked, helped, seen] = MEASURES.map((measure) => series.get(agent.key)?.[measure][0] ?? 0);
        const helpers = helped / collected;
        const words = [`worked ${formatDuration(worked / 1000)}`, ...(helped > 0 ? [`${countWords(helpers)} ${countWords(helpers) === '1' ? 'helper' : 'helpers'}`] : [])];

        // An agent that was away can still have a helper running, which the floor went on showing.
        return { ...agent, worked, helped, seen, words: seen === 0 && helped === 0 ? 'away' : words.join(' · ') };
    }).sort((a, b) => b.worked - a.worked || b.helped - a.helped || b.seen - a.seen || a.name.localeCompare(b.name));
}

/** The words of the press that shows a bucket at the next finer step, or `null` at the finest. */
export function finerWords(step) {
    const finer = neighbourStep(step, -1);

    // One bucket of *1 hour* is an hour.
    return finer === null ? null : `Show this ${stepOf(step).name.replace('1 ', '')} in ${stepOf(finer).name.replace(' ', '-').replace('min', 'minute')} steps`;
}

/**
 * @param {{card: Element, when: Element, words: Element, agents: Element, finer: Element, shut: Element}} el
 * @param {{ask: function(object): Promise<object>, rows: function(Array<string>): Array<object>, picture: function(object): ?string,
 *          choose: function(string): void, finer: function(object): void, opened: function(): void}} page `ask(bucket)` reads one bucket by
 *        agent; `rows(keys)` the agents in view and those keys; `opened` is told when it stands open and again when its
 *        agents have made it taller
 */
export function drillCard(el, page) {
    const doc = el.card.ownerDocument;
    const held = new Map();
    /** The bucket the card is open on, or `null`; an answer to another is dropped. */
    let open = null;
    /** What the keyboard goes back to. */
    let back = null;

    function made(key) {
        const [item, button, face, name, words] = ['li', 'button', 'img', 'span', 'span'].map((tag) => doc.createElement(tag));

        button.type = 'button';
        button.addEventListener('click', () => page.choose(key));
        face.className = 'stats-face';
        face.alt = '';
        words.className = 'stats-drill-figure';
        button.append(face, name, words);
        item.append(button);

        return { item, face, name, words };
    }

    function paint(rows) {
        arrange(el.agents, rows.map((row) => {
            const { item, face, name, words } = held.get(row.key) ?? held.set(row.key, made(row.key)).get(row.key);

            sayIn(name, row.name);
            sayIn(words, row.words);
            wearFace(face, page.picture(row));

            return item;
        }));
    }

    /** @param {boolean} seen whether it was shut from the card itself, so that what gets the keyboard back is to be seen */
    function shut(seen) {
        // Asked before it is hidden, which takes the keyboard off anything in it.
        const inside = el.card.contains(doc.activeElement);

        open = null;
        el.card.hidden = true;

        if (inside) {
            back(seen);
        }
    }

    el.shut.addEventListener('click', () => shut(true));
    el.finer.addEventListener('click', () => page.finer(open));
    el.card.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            shut(true);
        }
    });

    return {
        shut: () => shut(false),
        isOpen: () => open !== null,
        /**
         * Opens it on a bucket of the chart, `band` wide, whose middle stands `x` across a plot `width` wide: on its right
         * in the plot's left half and on its left in the other. `after(seen)` gives the keyboard back where it shuts with the
         * keyboard on it.
         */
        async open(bucket, step, { x, band, width }, after) {
            const card = el.card;

            open = bucket;
            back = after;
            card.hidden = false;
            sayIn(el.when, bucket.when);
            sayIn(el.finer, bucket.absent === null ? finerWords(step) : null);
            sayIn(el.words, bucket.absent === null ? 'Fetching the ledgers…' : bucket.note);
            paint([]);

            const free = width - card.offsetWidth;
            const off = band / 2 + BESIDE;

            card.style.left = `${Math.max(0, Math.min(free, x < width / 2 ? x + off : x - off - card.offsetWidth))}px`;
            card.focus({ preventScroll: true });
            page.opened();

            if (bucket.absent !== null) {
                return;
            }

            const { body, refused, signedOut } = await page.ask(bucket);

            if (open !== bucket) {
                return;
            }

            if (body === undefined) {
                sayIn(el.words, refused ?? (signedOut ? 'You have been signed out.' : 'Could not load the agents of this bar. Press it again to retry.'));

                return;
            }

            sayIn(el.words, bucket.note);
            paint(drillRows(body, page.rows(body.series.map(({ key }) => key))));
            page.opened();
        },
    };
}
