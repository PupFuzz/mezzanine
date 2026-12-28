/**
 * Which agents need a person, and the browser tab's title that counts them (`docs/design/FLOOR.md § 4.4`).
 *
 * ⛔ KEYED ON `render_state`, NEVER `activity_state` (D2 § 4.2): a `stale` seat whose activity is `blocked` renders
 * `stale`, and nobody can answer it.
 */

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

export function attentionCount(seats, isConfirmed) {
    let count = 0;

    for (const seat of seats) {
        if (needsPerson(seat, isConfirmed(seat))) {
            count += 1;
        }
    }

    return count;
}

/** `picture` is the answer of `floor/status-strip.js`'s `picture()`. */
export function titleFor(base, count, picture) {
    if (picture === 'connecting') {
        return `(connecting) ${base}`;
    }

    if (picture === 'not_current') {
        return `(not current) ${base}`;
    }

    return count >= 1 ? `(${count}) ${base}` : base;
}

/** The one writer of `document.title`. A page calls it on every paint, so an unchanged text is not assigned again. */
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
