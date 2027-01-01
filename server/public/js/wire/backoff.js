/**
 * THE BACKED-OFF CADENCE — `docs/design/FLOOR.md § 2.2`'s one retry rhythm: 10, 20, 40, 80 s, and 80 s thereafter. The
 * stream's recovery against an unreadable store (`wire/fleet-client.js`) and the layout's retry (`wire/building.js`, § 9
 * F17) each hold one of their own, so neither's failures lengthen the other's wait.
 */

/** § 2.2 / § 9 F1: the one cadence the client polls and re-opens at, and a backoff's first interval. */
export const CADENCE_MS = 10000;

/** § 2.2: the backed-off cadence doubles from `CADENCE_MS` to this ceiling. */
export const BACKOFF_CEILING_MS = 80000;

export class Backoff {
    #next = CADENCE_MS;

    /** The interval to wait now; the one after it is twice as long, to the ceiling. */
    next() {
        const delay = this.#next;

        this.#next = Math.min(delay * 2, BACKOFF_CEILING_MS);

        return delay;
    }

    reset() {
        this.#next = CADENCE_MS;
    }
}
