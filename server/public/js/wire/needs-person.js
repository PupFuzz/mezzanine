/**
 * Which agents need a person, and the one writer of the count of them: the browser tab's title and the header's list
 * (`docs/design/FLOOR.md § 4.4`).
 *
 * ⛔ KEYED ON `render_state`, NEVER `activity_state` (D2 § 4.2): a `stale` seat whose activity is `blocked` renders
 * `stale`, and nobody can answer it.
 */

import { pageElement } from './page-element.js';
import { wireMs } from './duration.js';
import { keyOf } from './seat-key.js';

export function isAsking(seat) {
    return seat.render_state === 'blocked';
}

export function isStuck(seat) {
    return seat.render_state === 'stalled';
}

/** `confirmed`: the page has not lost the seat to failed reads. The count is a claim about now, so a lost seat is not in it. */
export function needsPerson(seat, confirmed) {
    return confirmed === true && (isAsking(seat) || isStuck(seat));
}

/** When a seat that needs a person began to, as the wire sent it: the seat's own clock, so compared and never made an age. */
export function neededSince(seat) {
    return isAsking(seat) ? seat.blocked_since : seat.stalled_since;
}

/** The order the agents that need a person are listed in: asking before stuck, then the earliest `neededSince()` first, ties on the key. One with no time comes last. */
function byNeed(a, b) {
    if (isAsking(a) !== isAsking(b)) {
        return isAsking(a) ? -1 : 1;
    }

    const [sinceA, sinceB] = [a, b].map((seat) => wireMs(neededSince(seat)) ?? Infinity);

    if (sinceA !== sinceB) {
        return sinceA < sinceB ? -1 : 1;
    }

    return keyOf(a) < keyOf(b) ? -1 : 1;
}

/** Those of `seats` that need a person, in the order every list of them is in. */
export function needingPerson(seats, isConfirmed) {
    return [...seats].filter((seat) => needsPerson(seat, isConfirmed(seat))).sort(byNeed);
}

/** Whether a count of agents may be shown over this picture (`floor/status-strip.js`'s `picture()`): it says *now*. */
export function countShown(picture) {
    return picture === 'live' || picture === 'polling';
}

export function titleFor(base, count, picture) {
    if (picture === 'connecting') {
        return `(connecting) ${base}`;
    }

    if (!countShown(picture)) {
        return `(not current) ${base}`;
    }

    return count >= 1 ? `(${count}) ${base}` : base;
}

/**
 * The one writer of `document.title` and of the header's `#attention`. Both take their number from the one list, so they
 * cannot disagree. A page calls it on every paint, so what has not changed is not written again.
 *
 * @returns {function(string, string, Array<{text: string, href: string|null}>): void} an entry with no `href` is listed as
 *          text: the page cannot say where that agent's desk is
 */
export function attentionTitle(doc) {
    const [box, pill, list] = ['attention', 'attention-count', 'attention-list'].map((id) => pageElement(doc, 'the page', id));
    const written = { title: null, list: null };

    return function write(base, picture, entries) {
        const title = titleFor(base, entries.length, picture);
        const shown = countShown(picture) ? entries : [];
        const listed = JSON.stringify(shown);

        if (title !== written.title) {
            doc.title = title;
            written.title = title;
        }

        if (listed !== written.list) {
            pill.textContent = shown.length === 0 ? '' : `${shown.length} ${shown.length === 1 ? 'needs' : 'need'} you`;
            // The figure alone, which is all of the pill a narrow window's sheet draws.
            pill.dataset.count = shown.length;
            writeEntries(doc, list, shown);
            box.hidden = shown.length === 0;
            written.list = listed;
        }
    };
}

/** One link per entry, each element reused by its place, so the keyboard is not dropped off a list that changed. */
function writeEntries(doc, list, entries) {
    const held = [...list.children];

    entries.forEach(({ text, href }, i) => {
        const item = held[i] ?? doc.createElement('li');
        const link = item.children[0] ?? doc.createElement('a');

        link.textContent = text;

        if (href === null) {
            link.removeAttribute('href');
        } else {
            link.setAttribute('href', href);
        }

        if (held[i] === undefined) {
            item.append(link);
            list.append(item);
        }
    });
    held.slice(entries.length).forEach((item) => item.remove());
}
