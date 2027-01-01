// THE 3-D CREATURES' STAGE — a browser module the character tools share (card#13033 stage 2 slice 3): one WebGL renderer
// over a transparent ground, the floor's light rig (`floor3d/look.js`'s figures, in the windowless `unset` phase, as
// `floor3d/floor-paint.js` lights a room without windows, unless a caller names another), and a camera that frames a creature's frame rect from a named
// view — so the tools judge a body under the light it is seen in.
// `sheet3d.browser.mjs` captures the operator's reading sheet and the draw-call leg through it, and
// `distinct.browser.mjs --source 3d` its front silhouettes, so the three read one drawing;
// `tools/floor-models/sheet3d.browser.mjs` draws the furniture on it, through a camera of its own.
//
// It renders what `server/public/js/floor3d/creature-paint.js` builds and decides nothing about a creature. Loaded from
// the repository root by a static server, with an import map naming `three` (the vendored add-ons import it bare).

import {
  Color, DirectionalLight, HemisphereLight, OrthographicCamera, Scene, Vector3, WebGLRenderer,
} from '/server/public/js/vendor/three/three.module.js';
import { LOOK } from '/server/public/js/floor3d/look.js';

/** The views a creature is read from: the camera's direction toward the creature, and which way is up in the picture. */
export const VIEWS = Object.freeze({
  front: { dir: [0, 0, 1], up: [0, 1, 0] },
  side: { dir: [1, 0, 0], up: [0, 1, 0] },
  above: { dir: [0, 1, 0.0001], up: [0, 0, -1] },
  'three-quarter': { dir: [0.57, 0.42, 0.82], up: [0, 1, 0] },
});

/**
 * A stage of `width × height` px: its renderer (drawing buffer kept, so a picture can be copied off it after a render),
 * its scene with the floor's hemisphere and sun in the sky `phase` (`LOOK.phases`), and `shoot()`.
 */
export function stage(width, height, { canvas = document.createElement('canvas'), phase = 'unset' } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(new Color(0, 0, 0), 0);
  const scene = new Scene();
  scene.add(new HemisphereLight(LOOK.phases[phase].sky, LOOK.hemi.ground, LOOK.hemi.intensity));
  const sun = new DirectionalLight(LOOK.phases[phase].sun, LOOK.sun.intensity);
  sun.position.set(...LOOK.sun.direction);
  scene.add(sun);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);

  return {
    renderer, scene, camera, canvas,
    /**
     * Render `object` from `view`, the camera's box `frame` (`{ x0, x1, y0, y1 }`, the units across and up the picture)
     * centred on `centre`. The picture's aspect is the stage's; the frame is fitted inside it.
     */
    shoot(object, view, frame, centre = [0, (frame.y0 + frame.y1) / 2, 0]) {
      const V = VIEWS[view];
      const w = frame.x1 - frame.x0, h = frame.y1 - frame.y0, aspect = width / height;
      const fw = Math.max(w, h * aspect), fh = fw / aspect;
      camera.left = -fw / 2; camera.right = fw / 2; camera.top = fh / 2; camera.bottom = -fh / 2;
      const c = new Vector3(...centre), d = new Vector3(...V.dir).normalize();
      camera.position.copy(c).addScaledVector(d, 1000);
      camera.up.set(...V.up);
      camera.lookAt(c);
      camera.updateProjectionMatrix();
      scene.add(object);
      renderer.render(scene, camera);
      scene.remove(object);
      return renderer.info.render.calls;
    },
  };
}
