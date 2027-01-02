/**
 * A DESK's LIGHTING ON THE 3-D FLOOR — § 7.3's treatment (`docs/design/FLOOR.md`), the 2-D floor's `lighting-*` classes,
 * drawn on the materials of what stands at the desk: its furniture, its screen, and the bodies seated at it. A desk is
 * drawn as the 2-D floor draws it, from the same member (`floor/floor-world.js`'s `desk.lighting`, the desk model's) and
 * the same figures (`desk/desk-poses.js`'s `LIGHTING`). `docs/design/plan-13033-stage2-3d-floor.md` § 7.
 *
 * ⛔ THE TREATMENT IS APPLIED TO THE PIXEL AS SHOWN, after the colour-space conversion, where the 2-D floor's opacity and
 * `saturate()` act: the colour kept at `saturation`, by the matrix Filter Effects Level 1 gives `saturate()` — a mix
 * toward its luminance — then mixed `fade` of the way from the floor's colour (`showFloor()`). The 2-D desk fades into
 * the floor under it by its opacity; a 3-D desk stands over a floor, a wall and other furniture, so it takes on the
 * floor's colour instead of showing what is behind it — faded and quiet, never see-through and never darker than lit.
 * A `fold_lag` desk's art is drawn under its lighting's `fade` times the layout's fold-lag fade (§ 7.4; `floor-world.js`'s
 * `art_fade`), as the 2-D floor's two opacities multiply; its facts under its lighting alone.
 *
 * ⛔ TWO SOURCES OF THE FIGURES, ONE PATCH: the furniture is instanced across desks, so each instance carries its desk's
 * figures in a `deskLight` attribute (`lightAttribute()`); a screen and a body belong to one desk, so their materials
 * read one uniform (`deskLight()`).
 */

import { InstancedBufferAttribute, Vector2, Vector3 } from '../vendor/three/three.module.js';
import { LIGHTING } from '../desk/desk-poses.js';
import { LUMA as WEIGHTS } from './look.js';

/** Filter Effects Level 1's luminance weights (`look.js`'s `LUMA`), which its `saturate()` matrix mixes toward. */
const LUMA = `vec3( ${WEIGHTS.join(', ')} )`;

/**
 * The colour a faded desk fades toward, as shown (sRGB): the floor's boards as the floor shows them (`look.js`'s
 * `boardsShown()`), which `showFloor()` sets on every paint. One uniform every treated material shares, so a change of
 * theme or of light reaches every desk from the next frame.
 */
const floor = { value: new Vector3(1, 1, 1) };

/** Fade every desk toward `rgb`, the floor's colour as shown, sRGB channels 0–1. */
export function showFloor(rgb) {
    floor.value.set(...rgb);
}

/** `lighting`'s figures, `[fade, saturation]` — for a desk's art, its `fade` times the desk's `art_fade`. */
export function lightOf(lighting, artFade = 1) {
    const { fade, saturation } = LIGHTING[lighting];

    return [fade * artFade, saturation];
}

/**
 * The statement that treats the pixel as shown, reading a desk's figures from the GLSL `vec2` named `light`
 * (`[fade, saturation]`): the colour kept at the saturation, then mixed the fade of the way from the floor's colour.
 * The probes find the treatment in a compiled shader by this statement, so it is written here alone.
 */
export const treatment = (light) => `gl_FragColor.rgb = mix( deskFloor, mix( vec3( dot( gl_FragColor.rgb, ${LUMA} ) ), gl_FragColor.rgb, ${light}.y ), ${light}.x );`;

/**
 * `material` drawn under a desk's lighting: from `uniform` (`{ value: Vector2 }`) or, with none, from the instance's
 * `deskLight` attribute. Any shader patch the material already carries runs first, and the program cache key keeps it.
 * Each edit follows one of Three's chunk includes; `desk-light-probe.mjs`'s `shader` leg reds when one is gone.
 */
function treat(material, uniform) {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();

    material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);

        shader.uniforms.deskFloor = floor;
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 deskFloor;');

        if (uniform === null) {
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 deskLight;\nvarying vec2 vDeskLight;');
            shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeskLight = deskLight;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDeskLight;');
        } else {
            shader.uniforms.deskLight = uniform;
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 deskLight;');
        }

        const light = uniform === null ? 'vDeskLight' : 'deskLight';

        shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>\n${treatment(light)}`);
    };
    material.customProgramCacheKey = () => `${key}|desk-light-${uniform === null ? 'instance' : 'uniform'}`;

    return material;
}

/** `material` (an instanced mesh's) drawn under each instance's lighting, read from its geometry's `deskLight` attribute. */
export function treatEachInstance(material) {
    return treat(material, null);
}

/** The `deskLight` attribute of an instanced mesh drawn under `figures`, one `lightOf()` pair an instance. */
export function lightAttribute(figures) {
    return new InstancedBufferAttribute(Float32Array.from(figures.flat()), 2);
}

/**
 * One desk's lighting, for the materials of the things that belong to it alone: `treat(material)` draws a material under
 * it, `set(lighting, artFade)` changes it for every one from the next frame, and `read()` is what they are drawn with.
 */
export function deskLight() {
    const uniform = { value: new Vector2(1, 1) };

    return {
        treat: (material) => treat(material, uniform),
        set: (lighting, artFade = 1) => {
            uniform.value.set(...lightOf(lighting, artFade));
        },
        read: () => uniform.value.toArray(),
    };
}
