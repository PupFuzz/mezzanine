/**
 * WHERE A DESK's SCREEN PICTURE LIES — on the screen face of the monitor `furniture.js` stands at the desk (the kind
 * map's `monitorFrame` file, its `metal` quad), so the picture `desk-screens.js` draws turns, tilts and scales with it.
 * `MONITOR` is that file measured; `floor-world-probe.mjs`'s `screens` leg re-measures it and holds the picture in the
 * face's plane and inside its edges at every desk. `docs/design/plan-13033-stage2-3d-floor.md` § 3.4.
 */

import { Box3, Matrix4, Vector3 } from '../vendor/three/three.module.js';
import { fitted } from './furniture.js';
import { monitorPlacement } from './furniture-placements.js';

/** The file's box and its screen face's corners seen from the front (`+z`), in the file's units; the face leans back. */
export const MONITOR = Object.freeze({
    box: Object.freeze({ min: [-1.44382282e-15, -8.0148267e-32, -0.104003996], max: [0.392688, 0.2942852, -5.41433571e-16] }),
    face: Object.freeze({
        bottomLeft: [0.0067756809294223785, 0.055585701018571854, -0.035811539739370346],
        bottomRight: [0.38591232895851135, 0.055585701018571854, -0.035811539739370346],
        topLeft: [0.0067756809294223785, 0.28697237372398376, -0.06833081692457199],
    }),
});

const BOX = new Box3(new Vector3(...MONITOR.box.min), new Vector3(...MONITOR.box.max));

/** A unit plane (`PlaneGeometry(1, 1)`, facing `+z`) laid on the face, in the file's frame. */
const FACE = (() => {
    const [bl, br, tl] = [MONITOR.face.bottomLeft, MONITOR.face.bottomRight, MONITOR.face.topLeft].map((c) => new Vector3(...c));
    const across = br.clone().sub(bl);
    const up = tl.clone().sub(bl);
    const out = across.clone().cross(up).normalize();
    const centre = bl.clone().addScaledVector(across, 0.5).addScaledVector(up, 0.5);

    return new Matrix4().makeBasis(across, up, out).setPosition(centre);
})();

/** The matrix that lays a unit plane facing `+z` on `desk`'s monitor's screen face, in the world. */
export function screenMatrix(desk) {
    return fitted(BOX, monitorPlacement(desk)).multiply(FACE);
}
