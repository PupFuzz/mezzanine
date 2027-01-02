/**
 * What every page's wiring does to its own markup: find an element by id, write a line, a list or a picture that hides itself when empty,
 * and keep the keyboard on something that shows and can be used.
 */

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

/**
 * One `<li>` in `node` per line, as `sayIn` writes it: an item is kept by its place, so a line that has not changed is left as
 * it is, with what the reader selected in it. The list is hidden when there are none.
 *
 * @param {Document} doc
 * @param {HTMLElement} node
 * @param {list<string>} lines
 */
export function linesIn(doc, node, lines) {
    const held = [...node.children];

    lines.forEach((line, i) => {
        const item = held[i] ?? doc.createElement('li');

        sayIn(item, line);

        if (i >= held.length) {
            node.append(item);
        }
    });
    held.slice(lines.length).forEach((item) => item.remove());
    node.hidden = lines.length === 0;
}

/**
 * Runs `change`, and where that hid, removed or disabled what had the keyboard, gives it to the element `standing()` then
 * answers: the browser would drop it to the page's body. A keyboard that is elsewhere stays where it is.
 *
 * @param {Document} doc
 * @param {function(): void} change
 * @param {function(): HTMLElement} standing what shows in the place of what went
 */
export function keepKeyboard(doc, change, standing) {
    const on = doc.activeElement;

    change();

    if (!on.isConnected || on.disabled || on.closest('[hidden]') !== null) {
        standing().focus({ preventScroll: true });
    }
}

/** A picture into an `<img>`, hidden when there is none, and handed to the browser only when it is another one. */
export function pictureIn(img, uri) {
    if (uri !== null && img.src !== uri) {
        img.src = uri;
    }

    img.hidden = uri === null;
}
