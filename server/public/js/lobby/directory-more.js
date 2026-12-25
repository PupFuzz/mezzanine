/**
 * WHAT THE LOBBY DIRECTORY's LIST HOLDS BELOW ITS LOWER EDGE, SAID IN WORDS — `docs/design/FLOOR.md` § 4.1. On the board
 * the plaques' list scrolls inside its box, and a row that ends at the edge looks like the end of it, so the button under
 * the list reads *3 more floors below, 1 needs attention*, and a press scrolls the list on. It is hidden while the list
 * holds nothing below its edge — docked and with no room drawn included, where the list is as tall as its plaques.
 *
 * ⛔ THIS MODULE DECIDES NO FACT. It reads where the PAINTED rows stand: a floor is below while its name is, and it needs
 * attention when its plaque carries an attention line, which `directory.js` paints from the model's `attention` alone.
 * Where only the rest of a floor already named is below, the words are *More below*.
 *
 * Everything is measured in the list's own layout px (`offsetTop`, `scrollTop`), which the camera's transform and the
 * face's counter-scale leave as they are.
 */

/** Rounding: `offsetTop` is a whole px and `scrollTop` is not. */
const SLACK_PX = 1;

/** The words for `floors` floors below the edge, `needing` of them with an attention line, in a list of `noun`s. */
function moreText(floors, needing, noun) {
    const more = floors === 0 ? 'More below' : `${floors} more ${noun}${floors === 1 ? '' : 's'} below`;

    return needing === 0 ? more : `${more}, ${needing} ${needing === 1 ? 'needs' : 'need'} attention`;
}

/**
 * Keeps `button` true of `list`, and wires its press. The returned function re-reads the list and is the page's to call
 * after it paints the plaques; a scroll of the list and a change of the face's size — a resize, the camera's zoom, the
 * boxes moving on or off the board — call it from here.
 *
 * @param {Window} win the page's window (its `ResizeObserver`)
 * @param {Document} doc the page's document (its `activeElement`)
 * @param {HTMLElement} list the plaques' list, `#lobby-floors`
 * @param {HTMLButtonElement} button the button after it in the same face, `#lobby-floors-more`
 * @returns {function(): void}
 */
export function moreBelow(win, doc, list, button) {
    /** How far down the list's own content `node`'s last px stands. */
    const bottomOf = (node) => node.offsetTop - list.offsetTop + node.offsetHeight;
    /** Whether `node` runs past the edge the list shows down to now. */
    const below = (node) => bottomOf(node) > list.scrollTop + list.clientHeight + SLACK_PX;

    const update = () => {
        // Asked of the list as tall as it is with NO button under it, so showing the button, which takes room from the
        // list, never changes the answer that showed it.
        const taken = button.hidden ? 0 : bottomOf(button) - list.offsetHeight;

        if (list.scrollTop + list.clientHeight + taken >= list.scrollHeight - SLACK_PX) {
            // A press that reaches the end takes its own button away: the keyboard's place goes to the last floor.
            if (doc.activeElement === button) {
                [...list.querySelectorAll('.lobby-plaque-name')].at(-1)?.focus({ preventScroll: true });
            }

            button.hidden = true;

            return;
        }

        button.hidden = false;

        const names = [...list.querySelectorAll('.lobby-plaque-name')].filter(below);
        const needing = names.filter((name) => name.closest('.lobby-plaque').querySelector('.lobby-plaque-attention') !== null);
        const text = moreText(names.length, needing.length, list.querySelector('.unclaimed') === null ? 'floor' : 'room');

        if (button.textContent !== text) {
            button.textContent = text;
        }
    };

    button.addEventListener('click', () => {
        const cut = [...list.children].find(below);
        const top = cut.offsetTop - list.offsetTop;

        // The first plaque not read whole goes to the top; one already there and taller than the list moves by half of it.
        list.scrollTop = top > list.scrollTop + SLACK_PX ? top : list.scrollTop + list.clientHeight / 2;
        update();
    });
    list.addEventListener('scroll', update);
    new win.ResizeObserver(update).observe(list.parentElement);

    return update;
}
