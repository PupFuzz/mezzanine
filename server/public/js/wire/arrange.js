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
