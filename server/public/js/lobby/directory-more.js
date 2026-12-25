/**
 * The button that says what the lobby directory's list holds below its edge — `docs/design/FLOOR.md` § 4.1.
 *
 * ⛔ THIS MODULE DECIDES NO FACT. It reads where the PAINTED rows stand; the attention row it looks for is the one
 * `directory.js` paints from the model's `attention`.
 *
 * Everything is measured in the list's own layout px (`offsetTop`, `scrollTop`), which the camera's transform and the
 * face's counter-scale leave as they are.
 */

/** Rounding: `offsetTop` is a whole px and `scrollTop` is not. */
const SLACK_PX = 1;

// *alerts on 1 floor*, not *1 needs attention*: that floor may be the half-shown one, which the first count leaves out.
function moreText(floors, alerting, noun) {
    const more = floors === 0 ? 'More below' : `${floors} more ${noun}${floors === 1 ? '' : 's'} below`;

    return alerting === 0 ? more : `${more}, alerts on ${alerting} floor${alerting === 1 ? '' : 's'}`;
}

/**
 * Keeps `button` true of `list`, and wires its press. The page calls the returned function after it paints the plaques,
 * which neither a scroll nor a change of the face's size reports.
 */
export function moreBelow(win, doc, list, button) {
    const bottomOf = (node) => node.offsetTop - list.offsetTop + node.offsetHeight;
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
        const alerting = [...list.children].filter((row) => [...row.querySelectorAll('.lobby-plaque-attention')].some(below));
        const text = moreText(names.length, alerting.length, list.querySelector('.unclaimed') === null ? 'floor' : 'room');

        if (button.textContent !== text) {
            button.textContent = text;
        }
    };

    button.addEventListener('click', () => {
        const cut = [...list.children].find(below);
        const top = cut.offsetTop - list.offsetTop;

        // A plaque already at the top and taller than the list would never move, so it goes by half the list.
        list.scrollTop = top > list.scrollTop + SLACK_PX ? top : list.scrollTop + list.clientHeight / 2;
        update();
    });
    list.addEventListener('scroll', update);
    new win.ResizeObserver(update).observe(list.parentElement);

    return update;
}
