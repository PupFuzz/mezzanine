/** What every page's wiring does to its own markup: find an element by id, and write a line or a picture that hides itself when empty. */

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

/**
 * Text into an element, written only when it changed, so an element painted on every tick is not read aloud again; the
 * element is hidden when there is none.
 */
export function sayIn(node, text) {
    if (node.textContent !== (text ?? '')) {
        node.textContent = text ?? '';
    }

    node.hidden = text === null || text === undefined || text === '';
}

/** A picture into an `<img>`, hidden when there is none, and handed to the browser only when it is another one. */
export function pictureIn(img, uri) {
    if (uri !== null && img.src !== uri) {
        img.src = uri;
    }

    img.hidden = uri === null;
}
