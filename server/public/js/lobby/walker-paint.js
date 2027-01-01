/**
 * THE LOBBY's WALKERS, PAINTED — `docs/design/FLOOR.md` § 6.2's A28: `lobby/lobby-walks.js`'s walkers in the room's drawing,
 * each its seat's own creature under a tag, and the elevator's leaves they hold open. It decides nothing: who walks, where
 * each stands and how far the leaves are open are the walks'.
 *
 * ⛔ THE LEAVES ARE THE RIDE's FIRST: while the viewer's own ride is in flight `paintRoom()` has drawn them and this leaves
 * them alone, as the floor's walks do.
 */

import { LEAF_OPEN, svgUri } from '../floor/cab-paint.js';
import { svgShape } from '../wire/svg-shape.js';
import { WALKER_H } from './building-scene.js';

/**
 * A walker's three walk frames as images standing on the origin, `WALKER_H` tall — none where the wire delivers no species
 * the tree holds, and its tag walks alone.
 */
function frameImages(doc, characters, { seat_id: seatId, species }) {
    if (typeof species !== 'string' || !characters.SPECIES_KEYS.includes(species)) {
        return [];
    }

    const { SEAT_RECT: body, SEAT_VIEWBOX: box, FOOT: foot } = characters;
    const k = WALKER_H / body.h;

    return characters.walkFrames(seatId, species).map((frame) => svgShape(doc, {
        el: 'image',
        attrs: { href: svgUri(frame), x: (box.x - body.x - body.w / 2) * k, y: (box.y - foot) * k, width: box.w * k, height: box.h * k },
    }));
}

/** A walker's tag: its seat, and its floor's name where a layout is held. */
function tagOf(doc, { seat_id: seatId, floor }) {
    const tag = doc.createElement('div');

    tag.className = 'lobby-walker-tag';
    tag.append(...[seatId, floor].filter((line) => line !== null).map((line) => {
        const row = doc.createElement('span');

        row.textContent = line;

        return row;
    }));

    return tag;
}

/**
 * The walkers' painter over one room. A walker's figure is in the drawing (`room.walkers`, or `room.cab_walkers` behind the
 * leaves while the doorway frames it) and its tag in the camera's layer, at the page's own text size at every zoom.
 *
 * @param {Document} doc the page's `document`, or a probe's stand-in
 * @param {Element} layer the camera's layer
 * @param {{walkers: Element, cab_walkers: Element, leaves: Array<Element>}} room `building-paint.js`'s `roomDrawing()`'s
 * @returns {function({walkers: Array<object>, leaves: number}, object|null, object|null): void} paints `LobbyWalks#at()`'s
 *          answer, given the frame's `scene.ride` and the character tree, `null` until it has loaded
 */
export function walkerPainter(doc, layer, room) {
    /** A walker's id → its figure, its images (`null` before the tree has loaded) and its tag. */
    const drawn = new Map();

    return ({ walkers, leaves }, ride, characters) => {
        for (const [id, { figure, tag }] of drawn) {
            if (!walkers.some((walker) => walker.id === id)) {
                figure.remove();
                tag.remove();
                drawn.delete(id);
            }
        }

        for (const walker of walkers) {
            const held = drawn.get(walker.id) ?? { figure: svgShape(doc, { el: 'g', attrs: { class: 'lobby-walker' } }), images: null, tag: tagOf(doc, walker) };

            if (!drawn.has(walker.id)) {
                layer.append(held.tag);
                drawn.set(walker.id, held);
            }

            if (held.images === null && characters !== null) {
                held.images = frameImages(doc, characters, walker);
                held.figure.append(...held.images);
            }

            const phase = walker.step % 3;

            held.figure.setAttribute('transform', `translate(${walker.x} ${walker.y}) scale(${walker.scale})`);
            (held.images ?? []).forEach((image, i) => image.setAttribute('visibility', i === phase ? 'visible' : 'hidden'));
            // Appended in order on every paint, so a nearer walker is drawn over a farther one.
            (walker.in_cab ? room.cab_walkers : room.walkers).append(held.figure);
            // The doorway is where the next walker's tag comes to: a tag is up while its walker is out in the room.
            held.tag.style.display = walker.in_cab ? 'none' : '';
            held.tag.style.left = `${walker.x}px`;
            held.tag.style.top = `${walker.y - WALKER_H * walker.scale}px`;
        }

        if (ride === null) {
            for (const leaf of room.leaves) {
                if (leaves === 0) {
                    leaf.removeAttribute('style');
                } else {
                    leaf.setAttribute('style', `transform:scaleX(${1 - (1 - LEAF_OPEN) * leaves})`);
                }
            }
        }
    };
}
