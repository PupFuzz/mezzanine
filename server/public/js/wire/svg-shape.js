const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * A shape held as data — the lobby's room (`lobby/building-scene.js`), a chart (`stats/stats-view.js`) — as an SVG element:
 * its attributes, and its text or the shapes it holds. It decides nothing.
 *
 * @param {Document} doc
 * @param {{el: string, attrs: Object<string, string|number>, text?: string, children?: Array<object>}} shape
 */
export function svgShape(doc, { el, attrs, text, children }) {
    const node = doc.createElementNS(SVG_NS, el);

    for (const [name, value] of Object.entries(attrs)) {
        node.setAttribute(name, String(value));
    }

    if (text !== undefined) {
        node.textContent = text;
    }

    if (children !== undefined) {
        node.append(...children.map((child) => svgShape(doc, child)));
    }

    return node;
}
