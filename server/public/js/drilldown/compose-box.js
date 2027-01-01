/**
 * THE COMPOSE BLOCK, HELD — `docs/design/BOARD-TASK.md § 15.10`, card#9417: the one post a press
 * issues, and per desk the unsent message, the in-flight state and the receipt the answer left. Every
 * sentence and every decision is `compose-model.js`'s; this file holds state and sends one request.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE PRESS, ONE REQUEST, AND NO RETRY. A retried comment is a duplicate comment (§ 15.7), so a
 * press while that desk's post is in flight does nothing, and a failed post is resent only by the operator
 * pressing again — the text stays in the box on every row but `posted` (§ 15.10).
 *
 * ⛔ THE POST CARRIES THE LABEL THE OPERATOR WAS SHOWN (`expected_ref`), not a target. The server
 * re-resolves and refuses `target_moved` when the two differ (§ 15.6), so a delta that moved the desk
 * between render and press cannot land a message on a card nobody saw.
 *
 * ⛔ REDIRECTS ARE NOT FOLLOWED. A signed-out post is answered with the login redirect; followed, that
 * is a `200` HTML page the client would have to guess about. Unfollowed it is status `0`, which
 * § 15.11's `client_401` row names.
 *
 * The request is the page's `fetch` (`wire/live-page.js`'s, `{status, ok, json()}`), handed in, so the
 * probe drives this file over scripted answers exactly as the page drives it over real ones.
 */

import { composeTarget, receipt, said } from './compose-model.js';
import { keyOf } from '../wire/seat-key.js';

export class ComposeBox {
    #fetch;

    #csrf;

    #unconfigured;

    /**
     * Per `keyOf()` key, one desk's side of the block: `text`, what the box held when the panel left the desk;
     * `inFlight`; `receipt`, the last answer's row or `null`; and `sent`, the message a `posted` answer accepted, until
     * the render that takes it out of the box.
     */
    #desks = new Map();

    /** The desk the page's one text box was last drawn over: what the box holds now is that desk's. */
    #shown = null;

    /**
     * @param {(path: string, init: object) => Promise<{status: number, ok: boolean, json: () => Promise<any>}>} fetch
     * @param {{csrf: string, unconfigured: {class: string, key: string|null}|null}} page what the server rendered
     */
    constructor(fetch, page) {
        this.#fetch = fetch;
        this.#csrf = page.csrf;
        this.#unconfigured = page.unconfigured ?? null;
    }

    #desk(seat) {
        const key = keyOf(seat);

        if (!this.#desks.has(key)) {
            this.#desks.set(key, { text: '', inFlight: false, receipt: null, sent: null });
        }

        return this.#desks.get(key);
    }

    /**
     * The block's view for the open seat: the target line, the button, the receipt line, each line's own sentence where the
     * card says it another way, and `text`, which the render
     * hands what the box holds and is given what the box shows over this seat.
     */
    view(seat) {
        const target = composeTarget(seat, this.#unconfigured);
        const desk = this.#desk(seat);
        const answered = desk.inFlight ? said('in_flight') : desk.receipt?.sentence ?? { shown: null, full: null };

        return {
            target: target.line.shown,
            target_full: target.line.full,
            button: target.button,
            enabled: target.enabled && !desk.inFlight,
            receipt: answered.shown,
            receipt_full: answered.full,
            text: (held) => this.#text(desk, held),
        };
    }

    #text(desk, held) {
        let text = held;

        if (desk !== this.#shown) {
            if (this.#shown !== null) {
                this.#shown.text = held;
            }

            this.#shown = desk;
            text = desk.text;
        }

        // A box edited between the press and the render that made it read-only no longer holds the message sent: it is kept.
        if (desk.sent === text) {
            text = '';
        }

        desk.sent = null;

        return text;
    }

    /**
     * Post `text` to the open seat's target. Resolves once the answer is held; a press the block does
     * not allow sends nothing: one in flight, a target the client already knows is a refusal, or a seat the box is not
     * drawn over — the page's tick can draw the next desk before the render that makes it the page's open seat.
     */
    async post(seat, text) {
        const target = composeTarget(seat, this.#unconfigured);
        const desk = this.#desk(seat);

        // `enabled` is a card target only (`composeTarget()`), so `label` is the `card#N` shown.
        if (desk !== this.#shown || desk.inFlight || !target.enabled) {
            return;
        }

        const shown = target.label;

        desk.receipt = null;
        desk.sent = null;
        desk.inFlight = true;

        let answer = null;

        try {
            const res = await this.#fetch(
                `/desk/${encodeURIComponent(seat.seat_id)}/compose`,
                {
                    method: 'POST',
                    redirect: 'manual',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-CSRF-TOKEN': this.#csrf,
                    },
                    body: JSON.stringify({ text, expected_ref: shown }),
                },
            );

            let body = null;

            try {
                body = await res.json();
            } catch {
                body = null;
            }

            answer = { status: res.status, body };
        } catch {
            answer = null;
        }

        desk.inFlight = false;
        desk.receipt = receipt(answer, shown);
        desk.sent = desk.receipt.posted ? text : null;
    }
}
