/**
 * WHAT LIES FLAT ON THE 3-D FLOOR — the desks' rugs (`floorRugs()`) and, over them, the ground shade (`groundShade()`).
 *
 * THE GROUND SHADE — `floor3d/shade-rects.js`'s rects drawn as ONE instanced decal on the `fixed` term: a
 * soft plum shade under the bodies, still and walking, the furniture and the walls' feet, after dark a warm pool round
 * each floor lamp and a glow on each desk's top, and the slab's dropped shade round its foot (`FLOOR.md` § 12's *Floor 3-D
 * ground shade*, *Floor 3-D backdrop* and *Floor 3-D night glow* rows; `docs/design/plan-13033-stage2-3d-floor.md`
 * § 14.3 (d), § 14.7, § 14.10 and § 14.11). One of the renderer's parts, composed by `floor3d/floor-paint.js`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE DRAW, THREE BLENDS (`shade-rects.js`'s `BLEND`), EACH RECT IN ITS OWN COLOUR: the material blends premultiplied
 * (`ONE, ONE_MINUS_SRC_ALPHA`), so a shade writes `(colour · a, a)` and darkens what is under it, a glow writes
 * `(colour · a, 0)` and adds to it, and the drop writes `(colour · a, a)` — over the transparent canvas's clear, the
 * stage's backdrop darkened behind it. The colour
 * is brought to the output space before it is multiplied by `a` — the sRGB transfer of a premultiplied colour would
 * lighten the shade. `a = strength · (1 − smoothstep(−soft / 2, soft, d))`, `d` the rounded box's signed distance.
 *
 * ⛔ A SHADE AND A POOL STAY ON THE FLOOR: their fragments outside the planes' union box are discarded, so a side wall's
 * or the band's shade never hangs past the floor's edge; a rect's own `within` — a patch of sunlight's — is its box instead. The drop alone is drawn past it — round the slab is where it
 * lies. The quad is scaled in the vertex stage, so the mesh is never frustum-culled by the unit quad's bounds.
 *
 * ⛔ IT REBUILDS ONLY WHEN THE RECTS CHANGE (their JSON, as `room-paint.js` keys the room). WHAT MOVES IS A WALKER's
 * SHADE: its rect names the body it follows, not a place, so the list — and the mesh — holds while the walker walks, and
 * `follow()` sets that instance's matrix under the body each frame the frame loop draws (hidden, a zero scale, while the
 * body is not drawn). The walkers' instances are one run after the still bodies', and only that run is uploaded, only on
 * a frame one of them moved: sixteen floats a walker. No call, mesh or geometry is added.
 *
 * ⛔ A RUG IS THE THEME's DRAWING, THE ONE THE 2-D FLOOR SHOWS (`FLOOR.md` § 10.6's rug row), rasterised onto a texture and
 * lit as the boards under it are, so its wool and its stitched border stand against the floor as they do in 2-D. One draw
 * for every rug of a size; a rug no longer in the world is dropped, and with the last of a size its texture freed. It
 * writes no depth and is drawn before the shade, pulled toward the eye in depth, so it never fights the plane it lies on.
 */

import {
    CanvasTexture,
    Color,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    PlaneGeometry,
    SRGBColorSpace,
    ShaderMaterial,
} from '../vendor/three/three.module.js';
import { LOOK } from './look.js';
import { BLEND } from './shade-rects.js';
import { rasterise, textureSize } from './svg-texture.js';
import { onTerm } from './terms.js';
import { toon } from './toon.js';

/** A rug's texture, px a scene px: twice the plane's, so its two-px stitches stay crisp from a close view. */
const RUG_SCALE = 2;
/** How finely a rug's texture is read at a slant (three caps it at the GPU's own). */
const RUG_ANISOTROPY = 4;

/** A walker's instance while its body is not drawn: every corner of the quad on one point, so no fragment is drawn. */
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

const VERTEX = `
attribute vec3 extent;
attribute vec3 falloff;
attribute vec3 tint;
attribute vec4 within;
varying vec2 vLocal;
varying vec2 vFloor;
varying vec3 vExtent;
varying vec3 vFalloff;
varying vec3 vTint;
varying vec4 vWithin;

void main() {
    vec3 local = vec3(position.x * (extent.x + falloff.x), 0.0, position.z * (extent.y + falloff.x));
    vec4 world = modelMatrix * instanceMatrix * vec4(local, 1.0);

    vLocal = local.xz;
    vFloor = world.xz;
    vExtent = extent;
    vFalloff = falloff;
    vTint = tint;
    vWithin = within;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `
varying vec2 vLocal;
varying vec2 vFloor;
varying vec3 vExtent;
varying vec3 vFalloff;
varying vec3 vTint;
varying vec4 vWithin;

void main() {
    bool glow = vFalloff.z > 0.5 && vFalloff.z < 1.5;
    bool drop = vFalloff.z > 1.5;

    if (!drop && (vFloor.x < vWithin.x || vFloor.y < vWithin.y || vFloor.x > vWithin.z || vFloor.y > vWithin.w)) discard;

    float r = vExtent.z * min(vExtent.x, vExtent.y);
    vec2 q = abs(vLocal) - (vExtent.xy - r);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float a = vFalloff.y * (1.0 - smoothstep(-0.5 * vFalloff.x, vFalloff.x, d));

    gl_FragColor = vec4(vTint, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, glow ? 0.0 : a);
}`;

/**
 * The ground shade in `group` (the room's, on the `fixed` term).
 *
 * @returns {{stand: function(list<object>, list<object>): void, follow: function(function(string): ?object): void,
 *            inspect: function(): object}}
 */
export function groundShade({ group }) {
    const quad = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const material = new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
    });
    let mesh = null;
    let key = null;
    let drawn = [];
    /** each walker's rect: the key of the body it follows and its instance — one run, in the rects' order */
    let walkers = [];
    const at = new Matrix4();
    const next = new Float32Array(16);

    return {
        /** The decal over `rects`, kept within the union box of `planes` (`world.planes`); nothing when neither changed. */
        stand(rects, planes) {
            const next = JSON.stringify([rects, planes.map((p) => [p.at.x, p.at.z, p.w, p.d])]);

            if (next === key) {
                return;
            }

            key = next;
            drawn = rects;

            if (mesh !== null) {
                group.remove(mesh);
                mesh.geometry.dispose();
                mesh.dispose();
            }

            const floor = [
                Math.min(...planes.map((p) => p.at.x)),
                Math.min(...planes.map((p) => p.at.z)),
                Math.max(...planes.map((p) => p.at.x + p.w)),
                Math.max(...planes.map((p) => p.at.z + p.d)),
            ];

            // An instanced mesh holds at least one instance; `count` draws the rects there are.
            const geometry = quad.clone();
            const n = Math.max(1, rects.length);
            const extent = new Float32Array(3 * n);
            const falloff = new Float32Array(3 * n);
            const tint = new Float32Array(3 * n);
            const within = new Float32Array(4 * n);
            const colour = new Color();

            rects.forEach((r, i) => {
                extent.set([r.hw, r.hd, r.round], 3 * i);
                falloff.set([r.soft, r.strength, BLEND[r.blend]], 3 * i);
                // `Color` brings the sRGB hex to the working (linear) space, as a colour uniform's value is
                tint.set(colour.set(r.colour).toArray(), 3 * i);
                within.set(r.within === undefined ? floor : [r.within.x0, r.within.z0, r.within.x1, r.within.z1], 4 * i);
            });
            geometry.setAttribute('extent', new InstancedBufferAttribute(extent, 3));
            geometry.setAttribute('falloff', new InstancedBufferAttribute(falloff, 3));
            geometry.setAttribute('tint', new InstancedBufferAttribute(tint, 3));
            geometry.setAttribute('within', new InstancedBufferAttribute(within, 4));
            mesh = onTerm(new InstancedMesh(geometry, material, n), 'fixed');
            mesh.count = rects.length;
            mesh.frustumCulled = false;
            walkers = rects.flatMap((r, i) => (r.follow === undefined ? [] : [{ key: r.follow, i }]));
            rects.forEach((r, i) => {
                mesh.setMatrixAt(i, r.follow !== undefined ? HIDDEN : new Matrix4().makeTranslation(r.x, r.y + LOOK.shade.lift, r.z).multiply(new Matrix4().makeRotationY(r.turn)).multiply(new Matrix4().makeShear(0, 0, 0, 0, r.shear ?? 0, 0)));
            });
            mesh.instanceMatrix.needsUpdate = true;
            group.add(mesh);
        },

        /**
         * Each walker's shade under its body as drawn now: `foot(key)` is the body's foot (`{ x, y, z }`), or `null` while
         * it is not drawn. Uploads the walkers' run of instances when one of them moved, and nothing else.
         */
        follow(foot) {
            let moved = false;

            for (const { key: body, i } of walkers) {
                const p = foot(body);

                if (p === null) {
                    at.copy(HIDDEN);
                } else {
                    at.makeTranslation(p.x, p.y + LOOK.shade.lift, p.z);
                }

                // compared as stored: the instance buffer is single precision, so a double never equals what it wrote
                const slot = mesh.instanceMatrix.array.subarray(16 * i, 16 * i + 16);

                at.toArray(next);
                if (next.some((v, k) => v !== slot[k])) {
                    slot.set(next);
                    moved = true;
                }
            }

            if (moved) {
                mesh.instanceMatrix.addUpdateRange(16 * walkers[0].i, 16 * walkers.length);
                mesh.instanceMatrix.needsUpdate = true;
            }
        },

        /**
         * The rects drawn, counted by kind — what the browser leg reads against the world's own counts — where each
         * walker's shade lies as last followed: its body's key, whether it is drawn, and its centre on the floor — and the
         * glows on the desks' tops, each `{ kind, strength, colour }`.
         */
        inspect() {
            const by = { body: 0, walker: 0, furniture: 0, wall: 0, band: 0, pool: 0, sun: 0, screen: 0, lamp: 0, drop: 0 };

            for (const r of drawn) {
                by[r.kind]++;
            }

            const lying = walkers.map(({ key: body, i }) => {
                const e = mesh.instanceMatrix.array.subarray(16 * i, 16 * i + 16);

                return { key: body, shown: e[0] !== 0, x: e[12], y: e[13] - LOOK.shade.lift, z: e[14] };
            });

            return { ...by, drawn: mesh?.count ?? 0, desks: drawn.filter((r) => r.kind === 'screen' || r.kind === 'lamp').map(({ kind, strength, colour }) => ({ kind, strength, colour })), wallArea: drawn.filter((r) => r.kind === 'wall').reduce((s, r) => s + 4 * r.hw * r.hd, 0), walkers: lying };
        },
    };
}

/**
 * The desks' rugs in `group` (the room's, on the `fixed` term).
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.group
 * @param {number} ctx.maxTexture the renderer's texture cap
 * @param {function(): object} ctx.art the art modules, once the page has them
 * @param {function(): void} ctx.wake the frame loop's wake, for a picture that has answered
 * @param {function(string[]): void} ctx.failed § 9 F14's report of a rug that could not be drawn
 * @returns {{stand: function(list<object>): void, inspect: function(): object}}
 */
export function floorRugs({ document, group, maxTexture, art, wake, failed }) {
    /** a drawing's document → its mesh, every rug of that drawing an instance */
    const held = new Map();
    let key = null;

    /** The material of one drawing: its texture blank until the document is drawn onto it. */
    const drawing = ({ asset, theme, fn, input }) => {
        const canvas = document.createElement('canvas');
        const size = textureSize(input, RUG_SCALE, maxTexture);

        canvas.width = size.width;
        canvas.height = size.height;

        const texture = new CanvasTexture(canvas);

        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = RUG_ANISOTROPY;
        (async () => rasterise(canvas, art().themes[theme][fn](input), size.width, size.height))().then(() => {
            texture.needsUpdate = true;
            wake();
        }, () => failed([asset]));

        return toon({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    };

    return {
        /** The rugs as the world lays them (`world.rugs`); nothing when none changed. */
        stand(rugs) {
            const next = JSON.stringify(rugs);

            if (next === key) {
                return;
            }

            key = next;

            const wanted = new Map();

            for (const r of rugs) {
                const id = JSON.stringify(r.doc);

                wanted.set(id, [...(wanted.get(id) ?? []), r]);
            }

            for (const [id, mesh] of held) {
                group.remove(mesh);
                mesh.dispose();

                if (!wanted.has(id)) {
                    mesh.geometry.dispose();
                    mesh.material.map.dispose();
                    mesh.material.dispose();
                    held.delete(id);
                }
            }

            for (const [id, alike] of wanted) {
                const was = held.get(id);
                const geometry = was?.geometry ?? new PlaneGeometry(alike[0].w, alike[0].d).rotateX(-Math.PI / 2);
                const mesh = onTerm(new InstancedMesh(geometry, was?.material ?? drawing(alike[0].doc), alike.length), 'fixed');

                alike.forEach((r, i) => mesh.setMatrixAt(i, new Matrix4().makeTranslation(r.at.x, LOOK.shade.lift, r.at.z)));
                // drawn before the shade, which lies over it: neither writes depth
                mesh.renderOrder = -1;
                held.set(id, mesh);
                group.add(mesh);
            }
        },

        /** What the browser leg reads: the draws the rugs take, and each rug's centre on the floor. */
        inspect() {
            const m = new Matrix4();

            return {
                draws: held.size,
                at: [...held.values()].flatMap((mesh) => Array.from({ length: mesh.count }, (_, i) => {
                    mesh.getMatrixAt(i, m);

                    return [m.elements[12], m.elements[14]];
                })),
            };
        },
    };
}
