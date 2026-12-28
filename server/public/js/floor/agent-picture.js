/**
 * AN AGENT's PICTURE — its own character in the pose its desk draws, for the agent card and the roster (`docs/design/FLOOR.md`
 * § 4.2, § 4.3): one still drawing cropped to the head and shoulders, or the chair with nobody in it.
 */

import { EMPTY_CHAIR } from '../desk/desk-poses.js';
import { svgUri } from './cab-paint.js';
import { characterOverdraw, deskTopShare } from './desk-layout.js';

/** The crop, in the frame's units: its size, which has the shape of every `<img>` that shows it, and the room over the head. */
const WIDTH = 101.2;
const HEIGHT = 110;
const ABOVE = 6;

/** The frame's own size and view, which the crop replaces. */
const FRAME_VIEW = /viewBox="[^"]*" width="[^"]*" height="[^"]*"/;

/**
 * The pictures of one page, each agent's held until it is drawn another way. A face is `desk/desk-poses.js`'s `faceOf()`.
 * One the tree cannot draw has no picture; the drawing reports that loss (§ 9 F14), and the card's words stand alone.
 *
 * @param {{characters: object|null, chair: (function({seat_id: string}): string)|null, box: object}} art the character tree,
 *        a theme's chair, and the furniture box
 * @returns {function({seat_id: string, species: string|null, pose: string, glyph: string|null}): (string|null)}
 */
export function agentPictures({ characters, chair, box }) {
    const held = new Map();
    const size = { w: characters?.SCENE_W ?? 0, h: characters?.SCENE_H ?? 0 };

    function drawn({ seat_id: seatId, species, pose, glyph }) {
        if (pose === EMPTY_CHAIR) {
            return chair === null ? null : chair({ seat_id: seatId });
        }

        if (characters === null || species === null) {
            return null;
        }

        const { clear } = characterOverdraw(box, size);
        // The mark a pose draws over the head is left out where it stands clear of it: the chip beside the picture says it.
        const top = characters.crestTop(seatId, { pose, species }) - ABOVE;
        const { x, w } = characters.SEAT_RECT;
        const [still] = characters.poseFrames(seatId, { pose, glyph, deskTop: deskTopShare(box, size), clear, species }).frames;

        return still.replace(FRAME_VIEW, `viewBox="${x + w / 2 - WIDTH / 2} ${top} ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}"`);
    }

    return (face) => {
        const key = `${face.species}/${face.pose}/${face.glyph}`;
        const last = held.get(face.seat_id);

        if (last?.key === key) {
            return last.uri;
        }

        let uri = null;

        try {
            const doc = drawn(face);

            uri = doc === null ? null : svgUri(doc);
        } catch {
            uri = null;
        }

        held.set(face.seat_id, { key, uri });

        return uri;
    };
}
