/**
 * WHAT STANDS OVER THE DRAWING AND IS NOT DRAWN IN IT — `docs/design/FLOOR.md` § 4.2: the 2-D floor's name tags and both
 * floors' peek card, on the page. Every word is a roster row's (`desk/roster.js`), and every figure `floor/desk-tags.js`'s.
 *
 * Both are decoration for the eye: out of the accessibility tree and out of the pointer's way, since the desk under each is
 * a link of its own and the roster carries the same words.
 */

import { sayIn } from '../wire/page-element.js';
import { peekPlace, tagMode, tagPlace } from './desk-tags.js';
import { cardParts, writeCard } from './roster-paint.js';

/**
 * The name tags over the 2-D drawing. A camera writes the layer's transform and one custom property, whatever the number of
 * desks; a tag is written when its desk's rect or its row changes.
 *
 * @param {Document} document
 * @param {HTMLElement} box  clips the tags to the drawing, and holds the mode
 * @returns {{paint: function(Array<object>, Array<{key: string, box: object}>): void, show: function(object): void}}
 */
export function deskTags(document, box) {
    const layer = document.createElement('div');
    let tags = new Map();
    let width = null;

    layer.setAttribute('class', 'floor-tag-layer');
    box.append(layer);

    function tag() {
        const node = document.createElement('div');
        const [, name, chip] = ['dot', 'name', 'word'].map((part) => {
            const span = document.createElement('span');

            span.setAttribute('class', `tag-${part}`);
            node.append(span);

            return span;
        });

        node.setAttribute('class', 'floor-tag agent-face');
        layer.append(node);

        return { node, name, chip };
    }

    return {
        /** One tag for each drawn desk that has a row. */
        paint(rows, desks) {
            const row = new Map(rows.map((r) => [r.key, r]));
            const worn = desks.filter(({ key }) => row.has(key));

            width = worn[0]?.box.w ?? null;

            for (const [key, { node }] of tags) {
                if (!worn.some((desk) => desk.key === key)) {
                    node.remove();
                }
            }

            tags = new Map(worn.map(({ key, box: desk }) => [key, { ...(tags.get(key) ?? tag()), desk }]));

            for (const [key, { node, name, chip, desk }] of tags) {
                const place = tagPlace(desk);
                const placed = JSON.stringify(place);
                const { tier, state } = row.get(key);

                node.dataset.key = key;
                node.dataset.tier = tier;
                node.dataset.state = state;
                sayIn(name, row.get(key).name);
                sayIn(chip, row.get(key).chip);

                if (node.dataset.placed !== placed) {
                    node.dataset.placed = placed;
                    node.style.left = `${place.x}px`;
                    node.style.top = `${place.y}px`;
                    node.style.setProperty('--tag-reach', String(place.reach));
                    node.style.setProperty('--tag-width', String(place.width));
                }
            }
        },

        /** The tags moved with one camera, in the form its zoom gives them; none while nothing is drawn. */
        show(camera) {
            const mode = width === null ? 'off' : tagMode(camera.zoom, width);

            if (box.dataset.mode !== mode) {
                box.dataset.mode = mode;
            }

            if (mode !== 'off') {
                layer.style.transform = `scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)`;
                layer.style.setProperty('--floor-zoom', String(camera.zoom));
            }
        },
    };
}

/** The key of the desk an event's element belongs to, or `null`. */
const deskOf = (node) => node?.closest?.('[data-key]')?.getAttribute('data-key') ?? null;

/**
 * The peek card: what a desk's roster card says, beside the desk the mouse or the keyboard is on. It holds the desk's key
 * and never its element, which the 2-D drawing makes again on every paint; and it listens on the stage alone.
 *
 * @param {Document} document
 * @param {HTMLElement} stage  the drawing
 * @param {HTMLElement} card
 * @param {function(string): (Element|null)} elementOf  the element a desk stands as now
 * @param {function(object): (string|null)} pictureOf  an agent's picture (`floor/agent-picture.js`)
 */
export function deskPeek(document, stage, card, elementOf, pictureOf) {
    const parts = cardParts(document, card);
    let rows = new Map();
    /** The desk shown and whether the mouse or the keyboard is on it, or `null`. */
    let open = null;
    /**
     * The desk whose card was closed while the mouse or the keyboard stayed on it, and which of the two: it opens again once
     * that one has left. The other's leaving says nothing — a pressed desk loses its focus to the panel it opened.
     */
    let dismissed = null;
    /** The drawing is replacing its elements, and moving focus between them, itself. */
    let painting = false;

    function close() {
        open = null;
        card.hidden = true;
    }

    function dismiss() {
        if (open !== null) {
            dismissed = open;
            close();
        }
    }

    function show() {
        const row = open === null ? undefined : rows.get(open.key);
        const element = row === undefined ? null : elementOf(open.key);

        if (element === null) {
            close();

            return;
        }

        const room = stage.getBoundingClientRect();
        const desk = element.getBoundingClientRect();

        writeCard(card, parts, row, pictureOf);
        card.hidden = false;

        const { left, top } = peekPlace(
            { left: desk.left - room.left, right: desk.right - room.left, top: desk.top - room.top },
            { width: room.width, height: room.height },
            { width: card.offsetWidth, height: card.offsetHeight },
        );

        card.style.left = `${left}px`;
        card.style.top = `${top}px`;
    }

    function enter(key, by) {
        if (key === dismissed?.key || !rows.has(key)) {
            return;
        }

        dismissed = null;
        open = { key, by };
        show();
    }

    function leave(key, by) {
        const left = (at) => at !== null && at.key === key && at.by === by;

        if (left(dismissed)) {
            dismissed = null;
        }

        if (left(open)) {
            close();
        }
    }

    stage.addEventListener('pointerover', (event) => {
        const key = deskOf(event.target);

        // A desk's element that was replaced under the mouse gives no `pointerout`, so where the mouse is now decides.
        if (open?.by === 'pointer' && open.key !== key) {
            leave(open.key, 'pointer');
        }

        if (event.pointerType === 'mouse' && event.buttons === 0 && key !== null) {
            enter(key, 'pointer');
        }
    });
    stage.addEventListener('pointerout', (event) => {
        const key = deskOf(event.target) ?? open?.key ?? dismissed?.key ?? null;

        if (key !== null && deskOf(event.relatedTarget) !== key) {
            leave(key, 'pointer');
        }
    });
    stage.addEventListener('focusin', (event) => {
        const key = deskOf(event.target);

        if (!painting && key !== null && event.target.matches(':focus-visible')) {
            enter(key, 'focus');
        }
    });
    stage.addEventListener('focusout', (event) => {
        if (!painting) {
            leave(deskOf(event.target), 'focus');
        }
    });

    return {
        /** The rows as they now read, and the card with them — or gone, with its desk. */
        paint(read) {
            rows = new Map(read.map((row) => [row.key, row]));
            show();
        },

        /** `draw()`, whose own moves of focus open and close nothing. */
        during(draw) {
            painting = true;

            try {
                draw();
            } finally {
                painting = false;
            }
        },

        /** The camera moved: the viewer's own move closes the card, and one that follows the keyboard takes it along. */
        moved(led) {
            if (led) {
                show();
            } else {
                dismiss();
            }
        },

        dismiss,

        /** Escape closes the card, wherever on the page the reader is. */
        escape(window) {
            window.addEventListener('keydown', ({ key }) => {
                if (key === 'Escape') {
                    dismiss();
                }
            });
        },
    };
}
