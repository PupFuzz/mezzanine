/** What every page's wiring does to its own markup: find an element by id, and write a line that hides itself when empty. */

/**
 * The page's element `id`. ⛔ A MISSING ELEMENT THROWS RATHER THAN BEING GUARDED PAST: a guarded lookup is a silent no-op
 * — the page renders, the fetch runs, and one fact is written nowhere at all. A throw leaves the page's own placeholders
 * standing and puts the cause in the console.
 *
 * @param {Document} document
 * @param {string} page what the error calls the page: `the floor page`
 * @param {string} id
 */
export function pageElement(document, page, id) {
    const node = document.getElementById(id);

    if (node === null) {
        throw new Error(`${page} has no #${id}`);
    }

    return node;
}

/** Text into an element, hidden when there is none. */
export function sayIn(node, text) {
    node.textContent = text ?? '';
    node.hidden = text === null || text === undefined || text === '';
}

/** `sayIn()` for an element written on every paint and every tick: the same text again writes nothing, so nothing re-reads it aloud. */
export function sayChanged(node, text) {
    if (node.textContent !== (text ?? '')) {
        sayIn(node, text);
    }
}
