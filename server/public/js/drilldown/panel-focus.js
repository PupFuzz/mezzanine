/**
 * THE KEYBOARD AND THE DRILL-DOWN — `docs/design/FLOOR.md § 4.3`: where focus goes as the panel opens over the floor, is
 * repainted, and closes back to it.
 *
 * ⛔ THE PANEL IS NOT MODAL. Focus moves into it when a desk opens it and nothing holds it there: the floor stays in the
 * tab order, and a render moves focus only for a press that asked for it or a control the render itself took away.
 *
 * ⛔ FOCUS IS GIVEN BACK, NEVER TAKEN. A panel that closes hands on the focus it held; a reader who had already gone
 * elsewhere on the page — a retirement closes the panel with nobody pressing anything — is left where he is.
 */

export class PanelFocus {
    #document;

    #panel;

    #places;

    /** The seat a press is opening the panel on, until the panel is drawn over it. */
    #entering = null;

    /** The last press: its seat, and the element a close over that seat goes to first, or `null`. */
    #opener = { seatId: null, place: null };

    #seat = null;

    /**
     * @param {Document} document
     * @param {HTMLElement} panel
     * @param {function(string): Array<?Element>} places where focus goes as the panel over a seat closes, best first, each
     *        element as the page has it then — after the one the press that opened it named (`opening()`)
     */
    constructor(document, panel, places) {
        this.#document = document;
        this.#panel = panel;
        this.#places = places;
    }

    /**
     * A desk was pressed: the panel takes focus when it is drawn over this seat, and a close gives it back to `place` —
     * what was pressed, where the page keeps that element — before any of its other places.
     */
    opening(seatId, place = null) {
        this.#entering = seatId;
        this.#opener = { seatId, place };
    }

    /**
     * Escape closes the open panel, wherever on the page the reader is. In the cab it is the dialog's own
     * (`wire/ride-page.js`), and while an input method composes a word in the message box it is the composition's.
     */
    escape(window, cab, close) {
        window.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !event.isComposing && !cab.open && !this.#panel.hidden) {
                close();
            }
        });
    }

    paint(seatId, draw) {
        const focused = this.#document.activeElement;
        const held = this.#panel.contains(focused) ? focused : null;

        this.#seat = seatId;
        this.#panel.hidden = false;
        draw();

        if (this.#entering === seatId) {
            this.#entering = null;
            this.#panel.focus();
        } else if (held !== null && (held.disabled || held.closest('[hidden]') !== null)) {
            // The control the reader was on is one this render withdrew — *Older activity* on the last page, *Post* while
            // its post is out — so the panel keeps the focus the browser would drop to the page's body.
            this.#panel.focus({ preventScroll: true });
        }
    }

    /**
     * The panel closed: the focus it held goes to the first of its places the browser will focus. The panel carries
     * `data-handing-back` meanwhile, for a place that answers a focus: the browser has already dropped the hidden panel's
     * focus by then, so the place's focus event names no `relatedTarget`.
     */
    close() {
        const held = this.#panel.contains(this.#document.activeElement);

        this.#panel.hidden = true;

        if (held) {
            const pressed = this.#opener.seatId === this.#seat ? this.#opener.place : null;

            this.#panel.dataset.handingBack = '';
            // The list is below the drawing, out of the window by then: only its row is scrolled to.
            [pressed, ...this.#places(this.#seat)].some((place) => {
                place?.focus({ preventScroll: place !== pressed });

                return place !== null && this.#document.activeElement === place;
            });
            delete this.#panel.dataset.handingBack;
        }
    }
}
