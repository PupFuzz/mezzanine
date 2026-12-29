/**
 * THE STATS PAGE IN A SMALL WINDOW — `docs/design/plan-16028-stats.md` § 10.5: the agent filter and a bar's card as sheets from
 * the window's foot, one at a time, and the chart or its card kept in sight when a bar is opened. Where the two sheets stand
 * and how tall they are is the stylesheet's (*The Stats page in a small window*), under the same two sizes.
 */

export const NARROW = '(max-width: 699.98px)';
const SHORT = '(max-height: 440px)';

/**
 * The filter is shut by its own button, by Escape, and in a narrow window by a press anywhere else or by a bar's card. The card
 * is shut by the filter opening in a narrow window, and by the window becoming narrow or short or ceasing to be, as when a
 * phone is turned: it was placed for the window it opened in.
 *
 * @param {Window} window
 * @param {{filter: HTMLDetailsElement, line: Element, shut: Element, plot: Element, card: Element}} el the filter's disclosure, its
 *        `<summary>`'s words and its sheet's button, and the chart's box and the card a bar opens
 * @param {function(): void} shutCard
 * @returns {{cardOpened: function(): void}} to be told that the card stands open, and again when it has grown
 */
export function smallWindow(window, { filter, line, shut, plot, card }, shutCard) {
    const [narrow, short] = [NARROW, SHORT].map((size) => window.matchMedia(size));

    function close() {
        filter.open = false;
        line.parentElement.focus({ preventScroll: true });
    }

    shut.addEventListener('click', close);
    filter.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && filter.open) {
            close();
        }
    });
    filter.addEventListener('toggle', () => {
        if (filter.open && narrow.matches) {
            shutCard();
        }
    });
    // On its way down: the chart keeps some presses from the window.
    window.addEventListener('pointerdown', ({ target }) => {
        if (filter.open && narrow.matches && !filter.contains(target)) {
            filter.open = false;
        }
    }, { capture: true });
    [narrow, short].forEach((size) => size.addEventListener('change', shutCard));

    return {
        cardOpened() {
            if (narrow.matches) {
                filter.open = false;
            }

            // As little of a scroll as shows the opened bar: the chart over its sheet, or in a short window the card itself.
            const hidden = [[narrow, plot], [short, card]].find(([size]) => size.matches);

            hidden?.[1].scrollIntoView({ block: 'nearest' });
        },
    };
}
