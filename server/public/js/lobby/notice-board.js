/**
 * THE LOBBY's NOTICE BOARD, PAINTED — `docs/design/FLOOR.md` § 4.1: a list of the notes `lobby-model.js`'s `boardNotes()`
 * decided. Where its box stands is `directory.js`'s `dockingEntry()`'s, and the cork behind it `building-scene.js`'s.
 */

/**
 * The notes into their list, an item each. An item is written only when its words change, so the page's 1 s tick rewrites
 * no note but one whose age moved. The whole sentence is its `title` too: on the board a very long one ends in an ellipsis.
 *
 * @param {Document} doc the page's `document`, or a probe's stand-in
 * @param {Element} list `#lobby-notices`
 * @param {Array<{note: string, text: string}>} notes
 */
export function renderNoticeBoard(doc, list, notes) {
    const held = [...list.children];

    notes.forEach(({ note, text }, i) => {
        const item = held[i] ?? doc.createElement('li');

        if (item.textContent !== text) {
            item.textContent = text;
            item.setAttribute('title', text);
        }

        item.dataset.note = note;

        if (held[i] === undefined) {
            list.append(item);
        }
    });
    held.slice(notes.length).forEach((item) => item.remove());
}
