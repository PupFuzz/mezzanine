/**
 * WHICH AGENTS NEED A PERSON, AND THE BROWSER TAB's TITLE THAT COUNTS THEM — `docs/design/FLOOR.md § 4.4`'s *the tab
 * title*, and the `blocked` and `stalled` tests of `§ 4.1`'s attention line. It imports nothing, so any page can load it.
 *
 * ⛔ KEYED ON `render_state`, NEVER `activity_state` (D2 § 4.2): a `stale` seat whose activity is `blocked` renders
 * `stale` and needs nobody here. The collapse is the server's, and nothing below derives it again.
 *
 * ⛔ THE ONE WRITER OF `document.title`. Both pages write their title through `attentionTitle()`, and
 * `Tests\Feature\Floor\TheTabTitleCountsWhoNeedsAPersonTest` reds on an assignment to `.title` in any other module.
 */

/** The agent asked for something and is waiting for the answer. */
export function isAsking(seat) {
    return seat.render_state === 'blocked';
}

/** The agent's turn ended on an API error: it does nothing more until somebody looks. */
export function isStuck(seat) {
    return seat.render_state === 'stalled';
}

/**
 * Whether this seat is counted: asking or stuck, and `confirmed` — the page has not lost it to failed reads
 * (`FleetClient#readStatus()`'s `missing`). A number in a tab title is a claim about now, so a seat the page could not
 * re-read is in no count.
 */
export function needsPerson(seat, confirmed) {
    return confirmed === true && (isAsking(seat) || isStuck(seat));
}

/**
 * How many of `seats` need a person.
 *
 * @param {Iterable<object>} seats D2 § 8.2.1 seat objects
 * @param {function(object): boolean} isConfirmed whether the page's read of a seat stands
 * @returns {number}
 */
export function attentionCount(seats, isConfirmed) {
    let count = 0;

    for (const seat of seats) {
        if (needsPerson(seat, isConfirmed(seat))) {
            count += 1;
        }
    }

    return count;
}

/**
 * The tab title's text: the count while the page's picture is current, and what the picture is instead while it is not.
 *
 * @param {string} base the page's own name
 * @param {number} count `attentionCount()`'s
 * @param {'connecting'|'live'|'polling'|'not_current'} picture `floor/status-strip.js`'s `picture()`
 * @returns {string}
 */
export function titleFor(base, count, picture) {
    if (picture === 'connecting') {
        return `(connecting) ${base}`;
    }

    if (picture === 'not_current') {
        return `(not current) ${base}`;
    }

    return count >= 1 ? `(${count}) ${base}` : base;
}

/**
 * A page's title writer: `write(base, count, picture)` assigns `doc.title` only when the text differs from the last one
 * it wrote, because a page calls it on every paint.
 */
export function attentionTitle(doc) {
    let written = null;

    return function write(base, count, picture) {
        const text = titleFor(base, count, picture);

        if (text !== written) {
            doc.title = text;
            written = text;
        }
    };
}
