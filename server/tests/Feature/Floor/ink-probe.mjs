/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorsFurnitureIsInkedTest` reads the furniture's edges through
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 14.9; `FLOOR.md` § 12's *Floor 3-D furniture edge* row). argv[2] is the
 * client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes": [ … ] }` — scenes
 * the harness's floor screen drew — and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `marks` — `floor3d/ink.js`'s `edgeMarks()` over geometries whose creases are known: a box's twelve edges are lines and
 *   its faces' diagonals are not; a smooth sphere has none; a flat face split by a T-junction, with a zero-area triangle
 *   lying along the junction, has a line round its border and none inside; a leaf (one quad each way round) has a line
 *   round its border and none on its diagonal;
 * - `continued` — a crease's line is carried into the flat triangle that meets it at one end: on a strip of two flat quads,
 *   the other half of a quad holds 0 at that end and its distance at the other two corners. A box's marks hold its creases
 *   alone; and in a fan of three flat triangles round a crease's end, a neighbour the line would cross holds its own
 *   crease's marks alone, and one that runs back along the line holds the fan's other crease's line and not this one's;
 * - `furniture` — over every drawn scene, the shipped `floor3d/furniture.js` stands the world's furniture and every mesh's
 *   geometry carries an `edgeMark` a vertex, every material compiles with the line and the rim (and, at a desk, the
 *   desk's treatment after both), and the figures the materials share are `LOOK.edge`'s in the house theme's colours; and
 *   every mesh carries the marks `edgeMarks()` gives its own positions and normals as it stands, which catches one marked
 *   before its triangles came to stand as they do — parts marked before their merge, a couch marked before it is
 *   lengthened;
 * - `shader` — a toon material inked and then treated as a desk's patches Three's own source: the mark is passed from
 *   the vertex stage, the line is painted once the normal is known, the rim once the light is summed and before the
 *   pixel is written, and a desk's treatment after both, so a dimmed desk dims its edges;
 * - `rules` — the line is the 2-D paint rules' line: `LOOK.edge.ink` mixes a fill toward the theme's line colour as
 *   `themes/paint.js`'s `brushes().line()` does.
 *
 * ⚠ WHAT IT DOES NOT SEE: a GPU — that the page draws the lines and the rim is `tools/design/floor3d.browser.mjs`'s `ink`
 * row and the eye's; how they look is an eye's.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { standFurniture } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = (path) => pathToFileURL(join(wire, '..', path)).href;
const THREE = js('vendor/three/three.module.js');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const THEMES = join(REPO, 'resources', 'floor', 'themes');

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

const { BoxGeometry, ShaderLib, SphereGeometry } = await import(THREE);
const { floorWorld } = await import(js('floor/floor-world.js'));
const { LOOK, linear, srgb } = await import(js('floor3d/look.js'));
const { edgeMarks, inkFigures, inked, marked } = await import(js('floor3d/ink.js'));
const { treatEachInstance, treatment } = await import(js('floor3d/desk-light.js'));
const { toon } = await import(js('floor3d/toon.js'));
const { brushes, mix } = await import(pathToFileURL(join(THEMES, 'paint.js')).href);
const HOUSE = await import(pathToFileURL(join(THEMES, 'studio', 'theme.js')).href);

const legs = { marks: [], continued: [], furniture: [], shader: [], rules: [] };
const printed = { marks: {}, furniture: {}, shader: {}, rules: {} };

// ── marks: known creases ──
/**
 * Each triangle edge's line, `[t, k]` → whether it is drawn along that edge: edge `k` is a line where its mark is 0 at both
 * of its ends. A neighbour's line carried in the component of an edge that is none is 0 at one corner alone.
 */
const lines = (marks) => {
    const out = [];

    for (let t = 0; t < marks.length / 9; t++) {
        for (let k = 0; k < 3; k++) {
            out.push([1, 2].every((v) => marks[9 * t + 3 * ((k + v) % 3) + k] === 0));
        }
    }

    return out;
};
/** A triangle soup from `[[x, y], …]` triangles in the plane `z = 0`, every vertex's normal `n` (or a triangle's own). */
const soup = (triangles, normals) => {
    const position = triangles.flatMap((tri) => tri.flatMap(([x, y]) => [x, y, 0]));
    const normal = triangles.flatMap((tri, t) => tri.flatMap(() => normals[t]));

    return { position: Float32Array.from(position), normal: Float32Array.from(normal) };
};
/** The edge opposite vertex `k` of `tri`, as its two end points. */
const edgeOf = (tri, k) => [tri[(k + 1) % 3], tri[(k + 2) % 3]];
const onX1 = ([[ax], [bx]]) => ax === 1 && bx === 1;
const onBorder = ([[ax, ay], [bx, by]], w, h) => (ax === bx && (ax === 0 || ax === w)) || (ay === by && (ay === 0 || ay === h));

const box = marked(new BoxGeometry(1, 1, 1));
const boxLines = lines(box.getAttribute('edgeMark').array).filter(Boolean).length;

printed.marks.box = boxLines;
// 6 faces × 2 triangles × 3 edges: each face's 4 sides are lines (24), its diagonal on both its triangles is not (12)
if (boxLines !== 24) legs.marks.push(`a box draws ${boxLines} triangle edges as lines — not its twelve edges, once from each face (24)`);

const sphereLines = lines(marked(new SphereGeometry(1, 8, 6)).getAttribute('edgeMark').array).filter(Boolean).length;

printed.marks.sphere = sphereLines;
if (sphereLines !== 0) legs.marks.push(`a smooth sphere draws ${sphereLines} facet edges as lines`);

// a 2 × 1 flat face: its left square two triangles, its right square three meeting the middle line at (1, 0.5) — a
// T-junction — and a zero-area triangle lying along that line, its normals turned away
const tee = [
    [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]],
    [[1, 0], [2, 0], [1, 0.5]], [[1, 0.5], [2, 0], [2, 1]], [[1, 0.5], [2, 1], [1, 1]],
    [[1, 0], [1, 0.5], [1, 1]],
];
const up = [0, 0, 1];
const teeSoup = soup(tee, [up, up, up, up, up, [1, 0, 0]]);
const teeLines = lines(edgeMarks(teeSoup.position, teeSoup.normal));

tee.slice(0, 5).forEach((tri, t) => [0, 1, 2].forEach((k) => {
    const e = edgeOf(tri, k);
    const drawn = teeLines[3 * t + k];

    if (onBorder(e, 2, 1) !== drawn) legs.marks.push(`a T-junctioned face: its edge ${JSON.stringify(e)} is ${drawn ? '' : 'not '}a line — ${onBorder(e, 2, 1) ? 'a border' : onX1(e) ? 'the junction, inside the face' : 'a diagonal, inside the face'}`);
}));
printed.marks.tee = teeLines.filter(Boolean).length;

// a leaf: a unit quad facing +z and the same quad facing −z
const leaf = [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]], [[0, 0], [1, 1], [1, 0]], [[0, 0], [0, 1], [1, 1]]];
const leafSoup = soup(leaf, [up, up, [0, 0, -1], [0, 0, -1]]);
const leafLines = lines(edgeMarks(leafSoup.position, leafSoup.normal));

leaf.forEach((tri, t) => [0, 1, 2].forEach((k) => {
    const e = edgeOf(tri, k);

    if (onBorder(e, 1, 1) !== leafLines[3 * t + k]) legs.marks.push(`a leaf: its edge ${JSON.stringify(e)} is ${leafLines[3 * t + k] ? '' : 'not '}a line`);
}));
printed.marks.leaf = leafLines.filter(Boolean).length;

// ── continued: a crease's line across the diagonal of a flat quad ──
/** Triangle `t`'s nine marks, a corner's three after another's, to three decimals. */
const marksOf = (marks, t) => Array.from(marks.slice(9 * t, 9 * t + 9), (m) => +m.toFixed(3));
/** The marks of a flat sheet of `triangles`, its borders the only creases. */
const flatMarks = (triangles) => {
    const { position, normal } = soup(triangles, triangles.map(() => up));

    return edgeMarks(position, normal);
};

// two unit quads side by side, each cut corner to corner: the middle edge is no crease, so the left quad's lower triangle
// meets the top border at (1, 1) alone, and the right one's upper triangle the bottom border at (1, 0) alone
const strip = flatMarks([[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]], [[1, 0], [2, 0], [2, 1]], [[1, 0], [2, 1], [1, 1]]]);

for (const [t, end, what] of [[0, 2, 'the lower triangle of the left quad carries the top border'], [3, 0, 'the upper triangle of the right quad carries the bottom border']]) {
    const m = marksOf(strip, t);
    const carried = [0, 1, 2].some((c) => [0, 1, 2].every((v) => m[3 * v + c] === (v === end ? 0 : 1)));

    printed.marks[what] = m.join(' ');
    if (!carried) legs.continued.push(`a strip of two flat quads: ${what}'s line from the corner they share — its marks are ${m.join(' ')}`);
}

const boxMarks = box.getAttribute('edgeMark').array;

for (let t = 0; t < boxMarks.length / 9; t++) {
    const m = marksOf(boxMarks, t);
    const own = [0, 1, 2].every((c) => [0, 1, 2].every((v) => m[3 * v + c] === 1) || [0, 1, 2].every((v) => m[3 * v + c] === (v === c ? 1 : 0)));

    if (!own) legs.continued.push(`a box's triangle ${t} carries a line beside its own creases: ${m.join(' ')}`);
}

// three flat triangles round V (0, 0), the end of the crease to (1, 0): the first owns it, the second is its neighbour
// over the edge to (0, 1), with its far corner P, and the third closes V–P
for (const [what, far, close, marks] of [
    ['a neighbour the line would cross', [-0.3, -1], [0.5, -1], [1, 1, 1, 0, 1, 1, 0, 1, 1]],
    ['a neighbour that runs back along the line', [-1, 0.2], [-1, -0.5], [1, 0, 1, 0, 1, 1, 0, 0.7, 1]],
]) {
    const m = marksOf(flatMarks([[[0, 0], [1, 0], [0, 1]], [[0, 0], [0, 1], far], [[0, 0], far, close]]), 1);

    printed.marks[what] = m.join(' ');
    if (m.join(' ') !== marks.join(' ')) legs.continued.push(`${what} is marked ${m.join(' ')}, not ${marks.join(' ')}`);
}

// ── furniture: every mesh marked and inked, at the house theme's figures ──
const compiled = (material, lib) => {
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };

    material.onBeforeCompile(shader, null);

    return shader;
};
const LINE = 'float inked = 1.0 - smoothstep(';
const RIM = 'outgoingLight = mix( outgoingLight, inkRim,';
/** A desk's treatment as the furniture's materials carry it, from each instance's figures. */
const TREAT = treatment('vDeskLight');
/** Where the line, the rim and a desk's treatment fall in a compiled fragment stage, against Three's own chunks. */
const orderDefects = (name, shader, desk) => {
    const f = shader.fragmentShader;
    const at = (s) => f.indexOf(s);
    const out = [];

    const v = shader.vertexShader;

    if (!v.includes('attribute vec3 edgeMark;') || !(v.indexOf('vEdgeMark = edgeMark;') > v.indexOf('#include <begin_vertex>'))) out.push(`${name}: the vertex stage never passes the edge mark on`);
    if (at(LINE) < 0 || at(LINE) < at('#include <normal_fragment_begin>')) out.push(`${name}: the line is not painted once the normal is known`);
    if (at(RIM) < 0 || at(RIM) < at('vec3 outgoingLight =') || at(RIM) > at('#include <opaque_fragment>')) out.push(`${name}: the rim is not painted between the summed light and the written pixel`);
    if (desk && (at(TREAT) < 0 || at(TREAT) < at(RIM) || at(TREAT) < at(LINE))) out.push(`${name}: the desk's treatment does not act after the line and the rim — a dimmed desk would keep its edges bright`);

    return out;
};

const want = {
    line: srgb(HOUSE.RULES.line),
    rim: linear(HOUSE.RULES.highlight),
    shape: [LOOK.edge.width, LOOK.edge.rim.width, LOOK.edge.rim.strength, LOOK.edge.ink],
};
const close = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
/** How far a mark may stand from the one its triangle's own positions give it. */
const MARK_EPS = 1e-5;
/** How many of a stood geometry's triangles carry a mark other than `edgeMarks()` gives its own positions and normals. */
const staleTriangles = (geometry) => {
    const [position, normal, held] = ['position', 'normal', 'edgeMark'].map((name) => geometry.getAttribute(name).array);
    const own = edgeMarks(position, normal);
    const stale = new Set();

    own.forEach((v, i) => {
        if (Math.abs(v - held[i]) > MARK_EPS) stale.add(Math.floor(i / 9));
    });

    return stale.size;
};

for (const { run, scene } of scenes) {
    const world = floorWorld(scene);
    const { furniture, group, complete } = await standFurniture(wire, world);

    if (!complete) legs.furniture.push(`CONTROL: [${run}] a kit file never answered — the furniture was not stood`);

    const { meshes, figures } = furniture.ink();
    const unmarked = meshes.filter((m) => !m.marked).length;
    const uninked = meshes.filter((m) => !m.inked).length;

    printed.furniture[run] = { meshes: meshes.length, unmarked, uninked, figures };
    if (meshes.length === 0) legs.furniture.push(`CONTROL: [${run}] the furniture stood no mesh`);
    if (unmarked > 0) legs.furniture.push(`[${run}] ${unmarked} of ${meshes.length} meshes carry no edge mark a vertex`);
    if (uninked > 0) legs.furniture.push(`[${run}] ${uninked} of ${meshes.length} meshes' materials draw no edges`);

    // a couch is the piece whose shape changes after its file is marked
    if (!world.desks.some((d) => (d.parts.sideTable ?? []).length > 0)) legs.furniture.push(`CONTROL: [${run}] no desk stands a couch — no lengthened piece was read`);

    for (const { geometry, material } of group.children.filter((m) => m.geometry.hasAttribute('edgeMark'))) {
        const stale = staleTriangles(geometry);

        if (stale > 0) legs.furniture.push(`[${run}] ${stale} of ${geometry.getAttribute('position').count / 3} triangles of a mesh drawn in #${material.color.getHexString()} carry marks other than their own positions give them`);
    }

    for (const [name, value] of Object.entries(want)) {
        if (!close(figures[name], value)) legs.furniture.push(`[${run}] the edges' ${name} is [${figures[name]}] — not [${value}] (the house theme's RULES, LOOK.edge at pixel ratio 1)`);
    }

    // every material as the renderer would compile it — one program per material, so each is read once
    for (const material of new Set(group.children.map((m) => m.material))) {
        const key = material.customProgramCacheKey();

        legs.furniture.push(...orderDefects(`[${run}] the material ${key}`, compiled(material, ShaderLib.toon), key.includes('desk-light')));
    }

    furniture.dispose();
}

if (scenes.length === 0) legs.furniture.push('CONTROL: no scene was read');

// ── shader: a toon material inked, then treated as a desk's ──
const figures = inkFigures(HOUSE.RULES, 1);
const both = treatEachInstance(inked(toon({ vertexColors: true }), figures));
const shader = compiled(both, ShaderLib.toon);

legs.shader.push(...orderDefects('an inked material at a desk', shader, true));
for (const name of ['inkLine', 'inkRim', 'inkShape']) {
    if (shader.uniforms[name] !== figures[name]) legs.shader.push(`the compiled material does not read the furniture's shared ${name}`);
}
if (!both.customProgramCacheKey().includes('|furniture-ink') || !both.customProgramCacheKey().includes('desk-light-instance')) legs.shader.push(`the program key ${both.customProgramCacheKey()} does not name both patches — an inked program could be reused for an uninked material`);
printed.shader.key = both.customProgramCacheKey();

// ── rules: the line is the 2-D paint rules' line ──
const { line } = brushes(HOUSE.RULES);

for (const fill of ['#a0522d', '#ffffff', '#7fb3a8']) {
    const twoD = line(fill);
    const threeD = mix(fill, HOUSE.RULES.line, LOOK.edge.ink);

    printed.rules[fill] = [twoD, threeD];
    if (twoD !== threeD) legs.rules.push(`a ${fill} fill's line is ${threeD} on the 3-D floor — not ${twoD}, the 2-D paint rules' line`);
}

process.stdout.write(JSON.stringify({ legs, printed }));
