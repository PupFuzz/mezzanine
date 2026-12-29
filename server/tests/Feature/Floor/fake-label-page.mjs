/**
 * The stand-in page `floor3d/floor-labels.js` writes its labels into, for a probe that reads them: `Element` is
 * `fake-svg-node.mjs`'s `Node` and what the labels and `CSS2DObject` touch beside it, and `openLabels()` puts the page behind
 * `document` and resolves the vendored renderer's bare `three` import. Every element's box is the same one, so every label
 * the overlap cull reads overlaps every other.
 */
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Node } from './fake-svg-node.mjs';

export class Element extends Node {
    get ownerDocument() { return globalThis.document; }

    get childElementCount() { return this.children.length; }

    get firstElementChild() { return this.children[0] ?? null; }

    getBoundingClientRect() { return { left: 0, top: 0, width: 10, height: 10 }; }

    toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else delete this.attrs[name]; }

    addEventListener() {}

    remove() { if (this.parentNode !== null) { this.parentNode.children = this.parentNode.children.filter((c) => c !== this); } }
}

/** @param {string} js the module tree the page's modules are read from @returns {{host: Node}} the 2-D floor's drawing element */
export function openLabels(js) {
    const host = new Node('div');

    registerHooks({
        resolve: (specifier, context, next) => (specifier === 'three'
            ? { url: pathToFileURL(join(js, 'vendor', 'three', 'three.module.js')).href, shortCircuit: true }
            : next(specifier, context)),
    });
    globalThis.document = {
        activeElement: null,
        defaultView: { Element },
        getElementById: (id) => (id === 'floor-drawing' ? host : null),
        createElementNS: (ns, name) => new Node(name),
        createElement: (name) => new Element(name),
    };
    globalThis.CSS = { escape: (s) => s };

    return { host };
}
