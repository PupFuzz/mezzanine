/**
 * THE STRAP ACROSS THE FRONT OF EVERY DESK STUCK ON ITS ACCOUNT, ON THE 3-D FLOOR (`docs/design/FLOOR.md` § 5.1): the band of
 * `resources/floor/acts.js`'s `STRAP_BAND` on a plane on the desk's front face, where `floor/floor-world.js` lays it. Its
 * padlock and its star are the desk's label (`floor3d/floor-labels.js`), so they are seen from every side; the band never moves.
 *
 * ⛔ IT CARRIES NO DESK LIGHTING (`floor3d/desk-light.js`): only a stalled desk has a strap, and § 7.1 lights that one in full.
 */

import { Mesh, PlaneGeometry } from '../vendor/three/three.module.js';
import { rasterise, textureOf, textureSize } from './svg-texture.js';
import { onTerm } from './terms.js';
import { toon } from './toon.js';

/** The band's texture px per scene px, and its anisotropy: it is read slantwise from the entry pose. */
const STRAP_SCALE = 4;
const STRAP_ANISOTROPY = 4;

/** How far off the desk's front the band lies, units: clear of the front's own mouldings. */
const OFF_FRONT = 0.01;

/**
 * The desks' straps.
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.room the group the straps stand in
 * @param {number} ctx.maxTexture the renderer's texture cap
 * @param {function(): object} ctx.art the art modules, once the page has them
 * @param {function(): void} ctx.wake the frame loop's wake, for the picture that has answered
 * @param {function(string[]): void} ctx.failed § 9 F14's report of a strap that could not be drawn
 */
export function deskStraps({ document, room, maxTexture, art, wake, failed }) {
    const plane = new PlaneGeometry(1, 1);
    /** desk key → its strap's mesh, all of one geometry and one material */
    const straps = new Map();
    /** the one material every strap wears, made for the first */
    let material = null;

    const striped = (asset) => {
        const { propDocument, STRAP_BAND } = art().props;
        const { width, height } = textureSize(STRAP_BAND.box, STRAP_SCALE, maxTexture);
        const canvas = document.createElement('canvas');

        canvas.width = width;
        canvas.height = height;

        const texture = textureOf(canvas);

        texture.anisotropy = STRAP_ANISOTROPY;
        rasterise(canvas, propDocument(STRAP_BAND, 0), width, height).then(() => {
            texture.needsUpdate = true;
            wake();
        }, () => failed([asset]));

        return toon({ map: texture, transparent: true, depthWrite: false });
    };

    return {
        /** A strap on the front of every desk of the world that has one; none where the drawings did not load, which the label reports. */
        stand(world) {
            const wanted = new Map(art().props === null ? [] : world.desks.filter((d) => d.strap !== null).map((d) => [d.key, d.strap]));

            for (const [key, mesh] of straps) {
                if (!wanted.has(key)) {
                    room.remove(mesh);
                    straps.delete(key);
                }
            }

            for (const [key, strap] of wanted) {
                material ??= striped(strap.asset);

                if (!straps.has(key)) {
                    straps.set(key, onTerm(new Mesh(plane, material), 'fixed'));
                    room.add(straps.get(key));
                }

                straps.get(key).position.set(strap.at.x, strap.at.y, strap.at.z + OFF_FRONT);
                straps.get(key).scale.set(strap.w, strap.h, 1);
            }
        },

        /** What the browser leg reads: each strap's desk and its centre. */
        inspect: () => [...straps].map(([desk, mesh]) => ({ desk, at: mesh.position.toArray() })),
    };
}
