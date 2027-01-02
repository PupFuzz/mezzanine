/**
 * THE 3-D FLOOR's FURNITURE EDGES — a thin inked line on every crease and silhouette of a piece, and a soft rim in the
 * theme's highlight just inside it: the 2-D paint rules' line (*every line its fill mixed halfway to the ink*) and cream
 * rim, drawn on the furniture's own materials (`docs/design/plan-13033-stage2-3d-floor.md` § 14.9; the figures are
 * `look.js`'s `LOOK.edge`, the colours the floor's theme's `RULES`).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ NO DRAW CALL IS ADDED. The edges are drawn in the same pass as the faces, by the fragment stage: each triangle's
 * vertices carry `edgeMark` — their barycentric coordinates, with the component of each edge that is NOT a crease held
 * at 1, or given to a neighbour's line — so the distance to the nearest crease, in pixels, is
 * `min(edgeMark / fwidth(edgeMark))`. A smooth surface's silhouette, which no edge marks, is found the same way from `dot(N, V)` (0 at the silhouette). An outline pass or an
 * inverted hull would draw the furniture twice (§ 6's furniture term).
 *
 * ⛔ A CREASE IS THE AUTHOR's: an edge is one unless another triangle along it (sharing it, or lying along part of it —
 * the kit's files carry T-junctions) has a shading normal there within `LOOK.edge.crease` of this one's. So a flat-shaded
 * box's corners are creases, a smooth-shaded sphere's facets are not, and a seam inside a flat face is not; an open
 * border (a leaf's) is one. A zero-area triangle draws no pixel and is no one's neighbour.
 *
 * ⛔ A CREASE's LINE IS DRAWN IN BOTH HALVES OF A FLAT QUAD BESIDE IT. The triangle that owns a crease narrows to nothing
 * at one of the crease's ends, and its line with it; the quad's other triangle meets the crease at that end alone. So the
 * other triangle carries the line too (`continueLines()`), as distances from it. Marks hold for the positions they were
 * made from: code that moves a marked geometry's vertices marks it again.
 *
 * ⛔ THE LINE AND THE RIM ARE PAINTED BEFORE A DESK's LIGHTING: both land before the shader's colour-space conversion,
 * and `desk-light.js`'s treatment acts after it, on the pixel as shown — so a dimmed desk dims its edges with its faces,
 * whichever patch a material was given first.
 */

import { BufferAttribute, Vector3 } from '../vendor/three/three.module.js';
import { LOOK, linear, srgb } from './look.js';

/** How close two positions are to be one point, in the geometry's own units (the kit's files are about a unit across). */
const WELD = 1e-5;

/** A zero-area triangle: its doubled area at most this, in the geometry's units squared. */
const DEGENERATE = 1e-10;

/** Two triangles lie in one plane where the cosine between their faces' normals is over this. */
const FLAT = 0.9999;

/** A triangle runs back along a line past its end where the cosine between the two is under this: over 30° from square. */
const BEHIND = -0.5;

/**
 * Each vertex's `edgeMark` for a triangle soup (`position` and `normal`, 9 floats a triangle): the vertex's barycentric
 * corner, with the component of every edge that is not a crease (`LOOK.edge.crease`) set to 1 on all three of its
 * triangle's vertices, then each crease's line continued into its flat neighbours (`continueLines()`).
 */
export function edgeMarks(position, normal) {
    const triangles = position.length / 9;
    const cos = Math.cos((LOOK.edge.crease * Math.PI) / 180);
    const marks = new Float32Array(position.length);
    const point = (i) => [position[3 * i], position[3 * i + 1], position[3 * i + 2]];
    const key = (i) => point(i).map((v) => Math.round(v / WELD)).join(',');
    /**
     * every edge of every drawn triangle: `{ t, k, a, b, n, ends }` — edge `k` lies opposite vertex `k`, `n` its shading
     * normal, `ends` its two welded end points
     */
    const edges = [];
    const byEnds = new Map();
    /** each triangle's `{ at, keys, n }` — its corners, their welded keys and its face's normal — or `null` for a zero-area one */
    const faces = [];

    for (let t = 0; t < triangles; t++) {
        marks.set([1, 0, 0, 0, 1, 0, 0, 0, 1], 9 * t);

        const at = [0, 1, 2].map((k) => new Vector3(...point(3 * t + k)));
        const across = new Vector3().crossVectors(at[1].clone().sub(at[0]), at[2].clone().sub(at[0]));

        if (across.length() <= DEGENERATE) {
            marks.fill(1, 9 * t, 9 * t + 9);
            faces.push(null);
            continue;
        }

        faces.push({ at, keys: [0, 1, 2].map((k) => key(3 * t + k)), n: across.normalize() });

        for (let k = 0; k < 3; k++) {
            const a = 3 * t + ((k + 1) % 3);
            const b = 3 * t + ((k + 2) % 3);
            const n = new Vector3(...point(a).map((_, c) => normal[3 * a + c] + normal[3 * b + c])).normalize();
            const edge = { t, k, a: new Vector3(...point(a)), b: new Vector3(...point(b)), n, ends: [key(a), key(b)].sort().join('|') };

            edges.push(edge);
            byEnds.set(edge.ends, [...(byEnds.get(edge.ends) ?? []), edge]);
        }
    }

    const smooth = (e, others) => others.some((o) => o !== e && o.n.dot(e.n) >= cos);
    // an edge no other triangle shares end to end: a border, or one side of a T-junction, met along part of its length
    const unshared = [...byEnds.values()].filter((list) => list.length === 1).map(([e]) => e);
    const along = (e) => unshared.filter((o) => o !== e && overlaps(e, o));

    for (const e of edges) {
        const shared = byEnds.get(e.ends);

        if (smooth(e, shared) || (shared.length === 1 && smooth(e, along(e)))) {
            for (let v = 0; v < 3; v++) {
                marks[9 * e.t + 3 * v + e.k] = 1;
            }
        }
    }

    continueLines(marks, faces, byEnds);

    return marks;
}

/**
 * `marks` with each crease's line continued across the diagonal of a flat quad, in place. A triangle that owns a crease
 * has, over each of its two edges from the crease's ends, perhaps a flat neighbour that meets the crease at that end
 * only. The neighbour carries the line in a component it has free — one of its own edges that is no crease: 0 at the
 * shared end and, at its other two corners, their distances from the line (over the farther one's), so the component's
 * slope measures pixels from that line as a crease's own does.
 *
 * Two neighbours are left alone: one the line would cross, and one that runs back past the crease's end (`BEHIND`).
 * Either would draw a stroke where there is no crease.
 */
function continueLines(marks, faces, byEnds) {
    /** each triangle's edges that are creases, as its marks say before any line is continued */
    const crease = faces.map((_, t) => [0, 1, 2].map((k) => marks[9 * t + 3 * ((k + 1) % 3) + k] !== 1));
    /** each triangle's components that hold a line, its own or a neighbour's */
    const held = crease.map((own) => [...own]);

    crease.forEach((own, u) => own.forEach((is, k) => {
        if (!is) {
            return;
        }

        // the crease lies opposite corner `k`; from each of its ends, `v`, the edge on to `k` may be shared with a flat neighbour
        for (const [v, far] of [[(k + 1) % 3, (k + 2) % 3], [(k + 2) % 3, (k + 1) % 3]]) {
            const { at, keys, n } = faces[u];
            const across = own[far] ? undefined : byEnds.get([keys[v], keys[k]].sort().join('|')).find((e) => e.t !== u && faces[e.t].n.dot(n) > FLAT);

            if (across === undefined) {
                continue;
            }

            const { t } = across;
            const end = at[v];
            const along = at[far].clone().sub(end).normalize();
            const i = faces[t].keys.indexOf(keys[v]);
            const others = [(i + 1) % 3, (i + 2) % 3];
            const free = others.find((c) => !held[t][c]);

            // an edge of the neighbour's from this end that is a crease draws its own line from it
            if (free === undefined || others.some((c) => crease[t][c])) {
                continue;
            }

            /** from the crease's line out to a point, square to it */
            const off = (p) => p.clone().sub(end).cross(along);
            const side = off(at[k]);
            const reach = others.map((c) => off(faces[t].at[c]));
            const widest = Math.max(...reach.map((o) => o.length()));
            const crosses = reach.some((o) => o.dot(side) < -WELD * side.length());
            const behind = others.some((c) => faces[t].at[c].clone().sub(end).normalize().dot(along) < BEHIND);

            if (crosses || behind) {
                continue;
            }

            held[t][free] = true;
            marks[9 * t + 3 * i + free] = 0;
            others.forEach((c, o) => {
                marks[9 * t + 3 * c + free] = reach[o].length() / widest;
            });
        }
    }));
}

/** Whether edge `o` lies on edge `e`'s line and along part of its length. */
function overlaps(e, o) {
    const dir = e.b.clone().sub(e.a);
    const length = dir.length();

    dir.divideScalar(length);

    const off = (p) => p.clone().sub(e.a).sub(dir.clone().multiplyScalar(p.clone().sub(e.a).dot(dir))).length();

    if (off(o.a) > WELD || off(o.b) > WELD) {
        return false;
    }

    const [s, u] = [o.a, o.b].map((p) => p.clone().sub(e.a).dot(dir));

    return Math.min(Math.max(s, u), length) - Math.max(Math.min(s, u), 0) > WELD;
}

/** `geometry` as a triangle soup carrying its `edgeMark` attribute — a new geometry where it was indexed. */
export function marked(geometry) {
    const soup = geometry.index === null ? geometry : geometry.toNonIndexed();

    soup.setAttribute('edgeMark', new BufferAttribute(edgeMarks(soup.getAttribute('position').array, soup.getAttribute('normal').array), 3));

    return soup;
}

/**
 * The uniforms every inked material of one floor shares: the theme's line colour (sRGB, where the 2-D paint mixes it),
 * its highlight (linear, where the light is summed), and the line's and the rim's widths in device pixels at
 * `pixelRatio`.
 */
export function inkFigures(rules, pixelRatio) {
    const { width, ink, rim } = LOOK.edge;

    return {
        inkLine: { value: new Vector3(...srgb(rules.line)) },
        inkRim: { value: new Vector3(...linear(rules.highlight)) },
        inkShape: { value: [width * pixelRatio, rim.width * pixelRatio, rim.strength, ink] },
    };
}

/** What the patch adds to the fragment stage's declarations. */
const DECLARE = `
varying vec3 vEdgeMark;
uniform vec3 inkLine;
uniform vec3 inkRim;
uniform vec4 inkShape;
float inkDistance( vec3 n, vec3 v ) {
	vec3 crease = vEdgeMark / max( fwidth( vEdgeMark ), vec3( 1e-6 ) );
	float facing = abs( dot( n, v ) );
	return min( min( min( crease.x, crease.y ), crease.z ), facing / max( fwidth( facing ), 1e-6 ) );
}`;

/** After the normal is known: the line, its fill mixed toward the ink in sRGB, as the 2-D paint mixes it. */
const LINE = `
float inkAt = inkDistance( normal, normalize( vViewPosition ) );
float inked = 1.0 - smoothstep( inkShape.x - 0.5, inkShape.x + 0.5, inkAt );
vec3 inkFill = sRGBTransferOETF( vec4( diffuseColor.rgb, 1.0 ) ).rgb;
diffuseColor.rgb = mix( diffuseColor.rgb, sRGBTransferEOTF( vec4( mix( inkFill, inkLine, inkShape.w ), 1.0 ) ).rgb, inked );`;

/** After the light is summed: the rim, a soft band past the line toward the highlight. */
const RIM = `
outgoingLight = mix( outgoingLight, inkRim, inkShape.z * ( 1.0 - smoothstep( inkShape.x, inkShape.x + inkShape.y, inkAt ) ) * ( 1.0 - inked ) );`;

/**
 * `material` (a toon material, `toon.js`'s) drawn with the furniture's edges, from `figures` (`inkFigures()`), on a
 * geometry `marked()`. Any patch the material already carries runs first. Each edit follows one of Three's chunk
 * includes; `ink-probe.mjs`'s `shader` leg reds when one is gone.
 */
export function inked(material, figures) {
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();

    material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer);
        Object.assign(shader.uniforms, figures);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec3 edgeMark;\nvarying vec3 vEdgeMark;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdgeMark = edgeMark;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>${DECLARE}`)
            .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>${LINE}`)
            .replace('#include <opaque_fragment>', `${RIM}\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `${key}|furniture-ink`;

    return material;
}
