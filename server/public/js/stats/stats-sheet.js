/**
 * THE STATS PAGE IN A SMALL WINDOW — `docs/design/plan-16028-stats.md` § 10.5: the agent filter as a sheet from the window's
 * foot, which must be closed from the sheet itself, and the chart or its card kept in sight when a bar is opened. Where the
 * two sheets stand and how tall they are is the stylesheet's (*The Stats page in a small window*), under the same two sizes.
 */

const NARROW = '(max-width: 699.98px)';
const SHORT = '(max-height: 440px)';

/**
 * The filter's sheet: shut by its own button, by Escape, and in a narrow window by a press anywhere else.
 *
 * @param {Window} window
 * @param {{filter: HTMLDetailsElement, line: Element, shut: Element}} el the disclosure, its `<summary>`'s words, and the sheet's button
 * @param {function(): void} opened told that the sheet has opened over the window's foot
 */
export function filterSheet(window, { filter, line, shut }, opened) {
    const narrow = window.matchMedia(NARROW);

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
            opened();
        }
    });
    // On its way down: the chart keeps some presses from the window.
    window.addEventListener('pointerdown', ({ target }) => {
        if (filter.open && narrow.matches && !filter.contains(target)) {
            filter.open = false;
        }
    }, { capture: true });
}

/** Scrolls as little as shows the opened bar: the chart over its sheet in a narrow window, the card itself in a short one. */
export function keepInSight(window, { plot, card }) {
    const hidden = [[NARROW, plot], [SHORT, card]].find(([size]) => window.matchMedia(size).matches);

    hidden?.[1].scrollIntoView({ block: 'nearest' });
}
