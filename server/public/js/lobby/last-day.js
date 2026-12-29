/**
 * THE BUILDING's LAST 24 HOURS, AS THE LOBBY HOLDS THEM — `GET /api/fleet/headlines` (`docs/design/FLEET-STATE.md` § 8.2.5),
 * asked for once a fleet snapshot has applied and every § 12 *Last-day refresh* after, for the notice board's note
 * (`headlines.js`).
 *
 * ⛔ A REQUEST THAT FAILS LEAVES NOTHING HELD. The answer is about the hours before it was asked, so one kept past a failure
 * would go on being read as the last 24 hours; the board then has no such note until the next request answers.
 */

import { request } from '../wire/building.js';

export const LAST_DAY_PATH = '/api/fleet/headlines';

/** § 12's *Last-day refresh*. */
export const LAST_DAY_REFRESH_MS = 5 * 60 * 1000;

/** A `200` that is not § 8.2.5's body — a proxy's page — is a failed request. */
function isAnswer(body) {
    return Number.isInteger(body?.window_hours)
        && Number.isInteger(body.turns_finished?.total)
        && Number.isInteger(body.requests_answered?.total);
}

export class LastDay {
    #fetch;

    #refused;

    /** When the last request was made, on the browser's own clock; `null` before one. */
    #askedAt = null;

    /** The last request's answer, or `null` where it failed or none has answered. */
    held = null;

    /**
     * @param {Function} fetchImpl the page's `fetch` (`wire/live-page.js`), which asks for a render as each answer lands
     * @param {function(number|null): void} refused told the status of a request that was not answered (§ 9 F6 reads a `401`)
     */
    constructor(fetchImpl, refused) {
        this.#fetch = fetchImpl;
        this.#refused = refused;
    }

    /** Asks where a request is due at `nowMs`. The render that calls it does not wait for the answer. */
    async ask(nowMs) {
        if (this.#askedAt !== null && nowMs - this.#askedAt < LAST_DAY_REFRESH_MS) {
            return;
        }

        this.#askedAt = nowMs;

        const { status, ok, body } = await request(this.#fetch, LAST_DAY_PATH);

        this.held = ok && isAnswer(body) ? body : null;

        if (!ok) {
            this.#refused(status);
        }
    }
}
