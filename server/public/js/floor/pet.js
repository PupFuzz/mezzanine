/**
 * THE PET's PICTURE (FLOOR.md § 6.8, § 6.2's A29): which of its two drawings each pet bed on the floor is drawn in, and
 * which way. Pure and DOM-free. What the pet knows is `frame.desks.pets` alone (`wire/animation-set.js`'s `roomPets()`):
 * the rooms whose pet sits up, each with the key of the seat it faces.
 */

/** The kind a map places the pet's bed as. */
export const PET_BED = 'pet-bed';

/** Curled up in its bed, the drawing of a pet nobody in its room needs. */
export const PET_AT_REST = Object.freeze({ pose: 'rest', facing: 'right' });

/**
 * `scenery` with every pet bed whose room's pet sits up drawn sitting up, facing its seat's desk: on the 2-D floor by
 * the side of the bed that desk is on (`facing`), on the 3-D floor turned to it (`turn`, radians about `y`). A bed in a
 * room no seat of which needs a person, and one in the hallway, which is no room, keeps the resting drawing it came with.
 *
 * @param {list<object>} scenery the scene's standing pieces, a bed's document asked for with `PET_AT_REST`
 * @param {Record<string, {faces: string}>} pets the frame's rooms, by `install_id`
 * @param {Map<string, {x: number, y: number}>} anchors desk key → where its character stands
 */
export function withPets(scenery, pets, anchors) {
    return scenery.map((piece) => {
        const pet = piece.kind === PET_BED ? pets[piece.room] : undefined;

        if (pet === undefined) {
            return piece;
        }

        const desk = anchors.get(pet.faces);
        const [dx, dy] = [desk.x - (piece.x + piece.w / 2), desk.y - (piece.y + piece.h)];
        const drawn = { pose: 'watch', facing: dx < 0 ? 'left' : 'right' };

        return Object.freeze({ ...piece, pose: drawn.pose, turn: Math.atan2(dx, dy), doc: Object.freeze({ ...piece.doc, input: Object.freeze({ ...piece.doc.input, ...drawn }) }) });
    });
}
