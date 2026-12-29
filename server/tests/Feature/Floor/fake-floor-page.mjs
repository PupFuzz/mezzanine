/**
 * THE FLOOR PAGE's STAND-IN BROWSER — the document and the window `floor/floor-page.js` is started over by the probes that
 * run the page's own wiring, `floor-art-loss-probe.mjs` and `panel-keyboard-probe.mjs`, and by `desk-overlay-probe.mjs`. An element here is the painter
 * probes' node with the members the page's wiring reads beside them; it lays nothing out and fires nothing by itself.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openStorages } from '../Support/fake-storage.mjs';
import { Node as SvgNode } from './fake-svg-node.mjs';

/** An element of the page: the painter probes' node, with the members the page's wiring reads beside them. */
export class Element extends SvgNode {
    hidden = false;

    clientWidth = 1280;

    clientHeight = 640;

    offsetWidth = 300;

    offsetHeight = 90;

    href = 'http://floor.test/';

    /** Its place in the window, which nothing here lays out. */
    box = { left: 0, top: 0, right: 0, bottom: 0 };

    /** Whether the browser would draw a focus ring on it: a probe says so. */
    focusVisible = false;

    /** The classes a probe puts on it. */
    className = '';

    classList = { replace() {}, toggle() {}, contains: (name) => this.className.split(' ').includes(name) };

    hasAttribute(k) { return Object.hasOwn(this.attrs, k); }

    removeAttribute(k) { delete this.attrs[k]; }

    get ownerDocument() { return document; }

    getBoundingClientRect() {
        return { ...this.box, width: this.box.right - this.box.left, height: this.box.bottom - this.box.top };
    }

    /** The nearest element, itself included, that `wanted` holds of. */
    nearest(wanted) { return wanted(this) ? this : this.parentNode?.nearest?.(wanted) ?? null; }

    closest(selector) { return this.nearest((n) => (selector === '[data-key]' ? n.hasAttribute('data-key') : n.name === selector)); }

    matches(selector) { return selector === ':focus-visible' && this.focusVisible; }

    get parentElement() { return this.parentNode; }

    get firstElementChild() { return this.children[0] ?? null; }

    /** The first element under this one of the class a `.name` selector names; any other selector finds nothing. */
    querySelector(selector) {
        const held = (n) => (selector === `.${n.className}` ? n : n.children.reduce((found, child) => found ?? held(child), null));

        return this.children.reduce((found, child) => found ?? held(child), null);
    }

    after(node) {
        node.parentNode = this.parentNode;
        this.parentNode.children.splice(this.parentNode.children.indexOf(this) + 1, 0, node);
    }

    contains(node) { return node === this || this.children.some((child) => child.contains(node)); }

    remove() {
        if (this.parentNode !== null) {
            this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
            this.parentNode = null;
        }
    }
}

/**
 * The page's own elements put behind `document` and `window`, for `floor/floor-page.js` to be started over.
 *
 * @param {{page: Map<string, Element>, root: object, http: object, resources: string}} given the page's elements by id, its
 *        `#floor` data attributes as `dataset` spells them, each API path's answer (any other is a 404), and the
 *        repository's `resources` directory, which the asset route is answered from
 */
export function openPage({ page, root, http, resources }) {
    const home = new Element('a');
    const bell = new Element('div');

    openStorages();

    Object.assign(page.get('floor').dataset, root);

    if (page.get('floor-drawing').parentNode === null) {
        new Element('div').append(page.get('floor-drawing'));
    }

    globalThis.document = {
        title: 'Mezzanine — floor',
        activeElement: null,
        documentElement: new Element('html'),
        body: new Element('body'),
        getElementById: (id) => page.get(id) ?? null,
        querySelector: (selector) => ({ 'a.floor-home': home, '[data-person-alert]': bell })[selector] ?? null,
        createElement: (name) => Object.assign(new Element(name), {
            // The page's text measurer: six px a character, whatever the font.
            getContext: () => ({ measureText: (text) => ({ width: text.length * 6 }) }),
        }),
    };
    globalThis.window = Object.assign(globalThis, {
        location: { pathname: `/floor/${root.floor}`, replace() {}, assign() {} },
        history: { pushState() {}, replaceState() {} },
        matchMedia: () => ({ matches: true }),
        addEventListener() {},
        ResizeObserver: class { observe() {} },
        EventSource: class extends EventTarget {
            constructor() {
                super();
                setTimeout(() => this.dispatchEvent(new Event('open')), 0);
            }

            close() {}
        },
        fetch: async (path) => {
            const file = join(resources, String(path).replace(/^\/art\//, ''));

            if (String(path).startsWith('/art/') && existsSync(file)) {
                return new Response(readFileSync(file, 'utf8'));
            }

            return Object.hasOwn(http, path) ? new Response(JSON.stringify(http[path])) : new Response('', { status: 404 });
        },
    });
}
