/**
 * THE ROSTER ON THE PAGE — `docs/design/FLOOR.md` § 4.2: `desk/roster.js`'s rows as one list of links. It decides no word
 * and no order.
 *
 * A row is one element for as long as its seat is listed, only its changed text is written, and the row the keyboard is on
 * is never moved (`wire/arrange.js`).
 */

import { arrange } from '../wire/arrange.js';
import { grouped } from '../desk/roster.js';

/** A card's parts, in reading order; each but the dot holds the row's member of its name. */
const PARTS = ['dot', 'name', 'chip', 'task', 'doing', 'age', 'flags'];

/** Text into an element, written only when it changed, the element hidden while there is none. */
function write(node, text) {
    if (node.textContent !== (text ?? '')) {
        node.textContent = text ?? '';
    }

    node.hidden = (text ?? '') === '';
}

/**
 * @param {Document} document
 * @param {HTMLElement} list
 * @param {function(string, HTMLElement): void} open  a card's plain press: its seat, and the link to give the keyboard back to
 * @returns {function(Array<object>, boolean): void}  the rows onto the page, under their headings or in one run
 */
export function rosterPaint(document, list, open) {
    let cards = new Map();
    const headings = new Map();

    function card(seatId) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        const parts = Object.fromEntries(PARTS.map((part) => {
            const span = document.createElement('span');

            span.setAttribute('class', `roster-${part}`);

            return [part, span];
        }));
        const line = document.createElement('span');

        line.setAttribute('class', 'roster-line');
        line.append(parts.doing, parts.age);
        parts.dot.setAttribute('aria-hidden', 'true');
        link.append(parts.dot, parts.name, parts.chip, parts.task, line, parts.flags);
        link.addEventListener('click', (event) => {
            event.preventDefault();
            open(seatId, link);
        });
        item.append(link);

        return { item, link, parts };
    }

    function heading(text) {
        if (!headings.has(text)) {
            const item = document.createElement('li');

            item.setAttribute('class', 'roster-heading');
            item.textContent = text;
            headings.set(text, item);
        }

        return headings.get(text);
    }

    return function paint(rows, headed) {
        cards = new Map(rows.map((row) => [row.key, cards.get(row.key) ?? card(row.seat_id)]));

        for (const row of rows) {
            const { link, parts } = cards.get(row.key);

            link.href = row.href;
            link.dataset.tier = row.tier;
            link.dataset.state = row.state;
            write(parts.name, row.name);
            write(parts.chip, row.chip);
            write(parts.task, row.task);
            write(parts.doing, row.doing);
            write(parts.age, row.age);
            write(parts.flags, row.flags.join(' · '));
        }

        const items = (of) => of.map(({ key }) => cards.get(key).item);

        arrange(list, headed ? grouped(rows).flatMap((group) => [heading(group.heading), ...items(group.rows)]) : items(rows));
    };
}
