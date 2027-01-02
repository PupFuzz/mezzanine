/**
 * A LIST PUT IN ORDER UNDER THE READER — the children an element keeps from one paint to the next, brought to the order
 * and the membership a paint asks for without taking the keyboard off one of them: the child focus is in is never
 * moved, since an element that is moved loses focus, and the others are placed around it.
 */

/**
 * Make `children` the element children of `parent`, in that order: any other is removed, and of the rest only those out of
 * place are moved.
 *
 * @param {Element} parent
 * @param {Array<Element>} children each at most once; one new to `parent` is put in
 */
export function arrange(parent, children) {
    const wanted = new Set(children);
    const focused = children.find((child) => child.contains(parent.ownerDocument.activeElement));

    for (const child of [...parent.children]) {
        if (!wanted.has(child)) {
            child.remove();
        }
    }

    let next = null;

    for (const child of [...children].reverse()) {
        if (child !== focused && (child.parentNode !== parent || child.nextSibling !== next)) {
            parent.insertBefore(child, next);
        }

        next = child;
    }
}

/**
 * A list whose items are kept by their row's `key` from one paint to the next, so that the keyboard stays on the one it is on.
 *
 * @param {Element} list
 * @param {function(string, object): {item: Element}} made an item for a key and its first row, and the parts of it that are written
 * @param {function(object, object): void} write a row into its item's parts
 * @returns {function(Array<object>): void} takes the rows, in the order they stand
 */
export function keptList(list, made, write) {
    const held = new Map();

    return (rows) => arrange(list, rows.map((row) => {
        const parts = held.get(row.key) ?? held.set(row.key, made(row.key, row)).get(row.key);

        write(parts, row);

        return parts.item;
    }));
}
