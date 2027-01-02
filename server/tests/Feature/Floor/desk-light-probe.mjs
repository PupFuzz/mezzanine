/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorDimsADegradedDeskTest` reads a desk's lighting through on both floors
 * (`docs/design/FLOOR.md` § 7.3's treatment; `docs/design/plan-13033-stage2-3d-floor.md` § 7). argv[2] is the client's
 * `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdin carries `{ "scenes": [ { "run", "i", "scene" } ] }`
 * — scenes the harness's floor screen drew — and stdout is `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * The legs:
 * - `table` — every lighting the desk model draws (`desk/desk-poses.js`'s `DESK`, and the `dimmed` of a desk it cannot
 *   confirm) has its figures in `LIGHTING`, and the 2-D painter's `lighting-*` classes say exactly those figures: an
 *   opacity of the member's `fade` and a `saturate()` of its `saturation`, and no class for a member that changes nothing;
 *   `lightOf()` answers every member's figures with the fade times a desk's `art_fade`, unfaded and at the layout's
 *   fold-lag fade;
 * - `world` — over the same desks, `floor/floor-world.js`'s `art_fade` is the opacity the layout gave the desk's art, and 1
 *   at a desk whose art carries none;
 * - `furniture` — over every drawn scene, its desks given every lighting in turn and every second one the layout's
 *   fold-lag fade on its art, the shipped `floor3d/furniture.js`
 *   stands the world's furniture and every instance standing at a desk carries that desk's figures in its `deskLight`
 *   attribute, a desk's lighting and fade changed and painted again are carried too, one drawn as a placeholder (§ 9 F14) as well, and
 *   each desk has as many such instances as the pieces placed at it — desk, chair, monitor, lamp, couches, or a
 *   placeholder's slab and seat — are drawn in: one a primitive of a kit file, one a material of a built model;
 * - `shader` — a toon material treated per instance and a basic material under one desk's uniform each patch Three's own
 *   shader source: the treatment is applied after the colour-space conversion (on the pixel as shown, where the 2-D
 *   floor's opacity and `saturate()` act), from the attribute or the uniform the material was patched for, and found by
 *   `treatment()`'s statement, which run over sample colours under every lighting's figures, lagging and not, draws each as
 *   the 2-D floor does — saturated by Filter Effects' `saturate()` and faded (the desk's opacity, and its art's) toward the floor's colour (the shared `deskFloor` uniform
 *   `showFloor()` sets), not toward black; and each variant compiles to a program of its own.
 *
 * ⚠ WHAT IT DOES NOT SEE: a GPU — that the page draws a dimmed desk faded toward the floor, and its bodies and screen with it, is
 * `tools/design/floor3d.browser.mjs`'s `lighting` row; how it looks is an eye's.
 */

import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { drawnIn, furnitureKit, standFurniture } from './stood-furniture.mjs';

const wire = process.argv[2];
const { scenes } = JSON.parse(readFileSync(0, 'utf8'));
const js = (path) => pathToFileURL(join(wire, '..', path)).href;
const THREE = js('vendor/three/three.module.js');

registerHooks({ resolve: (specifier, context, next) => (specifier === 'three' ? { url: THREE, shortCircuit: true } : next(specifier, context)) });

const { MeshBasicMaterial, ShaderLib } = await import(THREE);
const { DESK, LIGHTING } = await import(js('desk/desk-poses.js'));
const { STYLE } = await import(js('floor/painter.js'));
const { FOLD_LAG_OPACITY } = await import(js('floor/desk-layout.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { deskLight, lightOf, showFloor, treatEachInstance, treatment } = await import(js('floor3d/desk-light.js'));
const { placementsOf } = await import(js('floor3d/furniture-placements.js'));
const { toon } = await import(js('floor3d/toon.js'));

const legs = { table: [], world: [], furniture: [], shader: [] };
const printed = { classes: {}, furniture: {}, shader: {} };
const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);

// ── table: the desk model's lightings, and the 2-D classes, against the one table ──
const drawn = new Set([...Object.values(DESK).map((d) => d.lighting), 'dimmed']);

for (const lighting of drawn) {
    try {
        lightOf(lighting);
    } catch (e) {
        legs.table.push(`the desk model draws lighting "${lighting}", which has no treatment: ${e.message}`);
    }
}

for (const [lighting, { fade, saturation }] of Object.entries(LIGHTING)) {
    const rule = STYLE.match(new RegExp(`\\.lighting-${lighting}\\{([^}]*)\\}`));
    const css = rule === null ? null : rule[1];

    printed.classes[lighting] = css;

    if (fade === 1 && saturation === 1) {
        if (css !== null) legs.table.push(`the painter draws "${lighting}", which changes nothing, with a class: ${css}`);
        continue;
    }

    const opacity = css?.match(/opacity:([\d.]+)/)?.[1] ?? null;
    const saturate = css?.match(/saturate\(([\d.]+)\)/)?.[1] ?? null;

    if ((opacity === null ? 1 : Number(opacity)) !== fade || (saturate === null ? 1 : Number(saturate)) !== saturation) {
        legs.table.push(`the painter draws "${lighting}" as {${css}} — not the table's fade ${fade} and saturation ${saturation}`);
    }

    if (!same(lightOf(lighting), [fade, saturation])) legs.table.push(`the 3-D floor's figures for "${lighting}" are [${lightOf(lighting)}] — not the table's`);
}

/** A desk's `art_fade`: unfaded, and the layout's fold-lag fade. */
const ART_FADES = [1, FOLD_LAG_OPACITY];
/** The figures art at `artFade` is owed under `lighting`, from the table. */
const owed = (lighting, artFade) => [LIGHTING[lighting].fade * artFade, LIGHTING[lighting].saturation];

for (const lighting of Object.keys(LIGHTING)) {
    for (const f of ART_FADES) {
        if (!same(lightOf(lighting, f), owed(lighting, f))) legs.table.push(`the 3-D floor's figures for art at ${f} under "${lighting}" are [${lightOf(lighting, f)}] — not [${owed(lighting, f)}]`);
    }
}

if (Object.keys(printed.classes).length === 0) legs.table.push('CONTROL: no lighting was read');

// ── furniture: every instance at a desk carries its desk's figures ──
const members = Object.keys(LIGHTING);
const { KITMAP } = await furnitureKit();
/** desk key → how many instances its furniture is drawn in (`drawnIn()`), over each piece placed at it. */
const instancesAt = (world) => {
    const out = new Map(world.desks.map((d) => [d.key, 0]));

    for (const [kind, placements] of placementsOf(world, [], null)) {
        for (const { desk } of placements.filter((p) => p.desk !== undefined)) {
            out.set(desk, out.get(desk) + drawnIn(KITMAP, kind));
        }
    }

    return out;
};
/** What § 7.4 fades at a desk, by element kind, written here from the document. */
const ART = ['chair', 'character', 'desk-sprite', 'monitor-frame', 'desk-props', 'side-table', 'prop', 'placeholder'];
/** The fade of desk `i`'s art on the paint `shift`: every second desk's is the layout's. */
const fadeAt = (i, shift) => ART_FADES[(i + shift) % 2];
/** `scene` with its desks lit in turn through every member, starting at `shift`, and every second one's art faded as the layout fades it. */
const lit = (scene, shift) => ({ ...scene, desks: scene.desks.map((d, i) => ({
    ...d,
    lighting: members[(i + shift) % members.length],
    elements: d.elements.map((e) => (fadeAt(i, shift) !== 1 && ART.includes(e.kind) ? { ...e, opacity: fadeAt(i, shift) } : e)),
})) });
/** `scene` with its first desk drawn as a placeholder, as the page draws one whose art failed. */
const firstPlain = (scene) => ({ ...scene, desks: scene.desks.map((d, i) => (i === 0 ? { ...d, placeholder: true } : d)) });

for (const { run, scene } of scenes) {
    const { furniture, complete } = await standFurniture(wire, floorWorld(lit(scene, 0)));

    if (!complete) legs.furniture.push(`CONTROL: [${run}] a kit file never answered — the furniture was not stood`);

    // a second paint, every desk's lighting and fade moved on by one, and a third with a placeholder desk: the furniture is stood
    // again under the new figures
    for (const [shift, as] of [[0, (s) => s], [1, (s) => s], [2, firstPlain]]) {
        const world = floorWorld(as(lit(scene, shift)));

        const fades = new Map(scene.desks.map((d, i) => [d.key, fadeAt(i, shift)]));

        for (const d of world.desks) {
            if (d.art_fade !== fades.get(d.key)) legs.world.push(`[${run}] paint ${shift + 1}: desk ${d.key}'s art_fade is ${d.art_fade} — not the ${fades.get(d.key)} its art is laid out at`);
        }
        for (const f of ART_FADES) if (![...fades.values()].includes(f)) legs.world.push(`CONTROL: [${run}] no desk's art was laid out at ${f}`);

        furniture.rebuild(world);

        const instances = furniture.lit();
        const byKey = new Map(world.desks.map((d) => [d.key, d]));

        printed.furniture[`${run}/${shift}`] = instances.length;

        for (const { desk, light } of instances) {
            const d = byKey.get(desk);

            if (d === undefined) {
                legs.furniture.push(`[${run}] an instance is lit as desk ${desk}, which the world does not hold`);
            } else if (!same(light, owed(d.lighting, fades.get(desk)))) {
                legs.furniture.push(`[${run}] paint ${shift + 1}: an instance at ${desk} (lighting ${d.lighting}, art at ${fades.get(desk)}) is drawn under [${light}] — not [${owed(d.lighting, fades.get(desk))}]`);
            }
        }

        for (const [key, want] of instancesAt(world)) {
            const got = instances.filter((x) => x.desk === key).length;

            if (want === 0) legs.furniture.push(`CONTROL: [${run}] no piece is placed at desk ${key}`);
            if (got !== want) legs.furniture.push(`[${run}] paint ${shift + 1}: desk ${key} stands ${got} instances lit as it is — not the ${want} its furniture is drawn in`);
        }

        if (world.desks.length === 0) legs.furniture.push(`CONTROL: [${run}] the scene holds no desk`);
    }

    furniture.dispose();
}

if (scenes.length === 0) legs.furniture.push('CONTROL: no scene was read');

// ── shader: both variants patch Three's own source, after the colour-space conversion ──
/** `material`'s shader as the renderer would compile it from `lib` — its own patches run over a copy of the source. */
const compiled = (material, lib) => {
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };

    material.onBeforeCompile(shader, null);

    return shader;
};
const after = (source, statement) => source.indexOf(statement) > source.indexOf('#include <colorspace_fragment>');
const perInstance = compiled(treatEachInstance(toon({ vertexColors: true })), ShaderLib.toon);
const light = deskLight();
const uniformMaterial = light.treat(new MeshBasicMaterial());
const uniform = compiled(uniformMaterial, ShaderLib.basic);

/** Filter Effects Level 1's `saturate()` matrix mixes a colour toward its luminance under these weights. */
const SATURATE = [0.213, 0.715, 0.072];
/** `rgb` as the 2-D floor shows art at the opacity `artFade` in a desk lit `[fade, saturation]` over a floor coloured `floorRgb`: saturated, then faded by both. */
const twoD = (rgb, [fade, saturation], artFade, floorRgb) => {
    const y = rgb.reduce((sum, v, i) => sum + v * SATURATE[i], 0);

    return rgb.map((v, i) => floorRgb[i] + fade * artFade * (y + saturation * (v - y) - floorRgb[i]));
};
/** GLSL's `vec3`, `dot` and `mix` over arrays, enough to run the treatment's statement as JavaScript. */
const glsl = {
    vec3: (...v) => (v.length === 1 ? [v[0], v[0], v[0]] : v),
    dot: (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0),
    mix: (a, b, t) => a.map((v, i) => v + (Array.isArray(t) ? t[i] : t) * (b[i] - v)),
};
/** The pixel `statement` writes from `rgb`, its figures `[fade, saturation]` read from `symbol`, over a floor coloured `floorRgb`. */
const pixelOf = (statement, symbol, rgb, [fade, saturation], floorRgb) => {
    const pixel = { rgb };

    new Function('vec3', 'dot', 'mix', 'deskFloor', 'gl_FragColor', symbol, statement)(glsl.vec3, glsl.dot, glsl.mix, floorRgb, pixel, { x: fade, y: saturation });

    return pixel.rgb;
};
const under = [0.25, 0.5, 0.75];
/** Every lighting's figures, lagging and not, over a few colours, the treatment's inputs it is held to the 2-D floor over. */
const cases = Object.entries(LIGHTING).flatMap(([lighting, { fade, saturation }]) => ART_FADES.flatMap((artFade) =>
    [[0.8, 0.3, 0.1], [0.1, 0.6, 0.9], [1, 1, 1]].map((rgb) => ({ lighting, figures: [fade, saturation], artFade, rgb }))));

for (const [name, shader, symbol] of [['per instance', perInstance, 'vDeskLight'], ['uniform', uniform, 'deskLight']]) {
    const statement = treatment(symbol);
    const at = shader.fragmentShader.indexOf(statement);

    printed.shader[name] = at < 0 ? null : statement;

    if (at < 0) {
        legs.shader.push(`the ${name} shader carries no treatment of the shown pixel read from ${symbol}`);
        continue;
    }

    if (!after(shader.fragmentShader, statement)) legs.shader.push(`the ${name} shader treats the pixel before its colour-space conversion — not as the 2-D floor's opacity and saturate() act`);

    // the first sample drawn otherwise than the 2-D floor draws it, one defect a shader
    for (const { lighting, figures, artFade, rgb } of cases) {
        const want = twoD(rgb, figures, artFade, under);
        let got;

        try {
            got = pixelOf(statement, symbol, rgb, lightOf(lighting, artFade), under);
        } catch (e) {
            got = e;
        }

        if (!(Array.isArray(got) && got.length === 3 && got.every(Number.isFinite))) {
            legs.shader.push(`the ${name} shader's treatment is not one this probe can run (GLSL's vec3, dot and mix over the pixel, deskFloor and ${symbol}), so it cannot be held to the 2-D floor: ${got}`);
            break;
        }

        if (!same(got, want)) {
            legs.shader.push(`the ${name} shader draws [${rgb}] lit "${lighting}", its art at ${artFade}, as [${got}] — not [${want.map((v) => v.toFixed(4))}], saturated and faded toward the floor's colour [${under}] as the 2-D floor does`);
            break;
        }
    }
}

if (!/attribute vec2 deskLight;[\s\S]*vDeskLight = deskLight;/.test(perInstance.vertexShader)) legs.shader.push('the per-instance vertex shader does not hand its deskLight attribute on');
if (!/varying vec2 vDeskLight;/.test(perInstance.fragmentShader)) legs.shader.push('the per-instance fragment shader declares no vDeskLight');
if (!/uniform vec2 deskLight;/.test(uniform.fragmentShader)) legs.shader.push('the uniform shader declares no deskLight uniform');

for (const [name, shader] of [['per instance', perInstance], ['uniform', uniform]]) {
    if (!/uniform vec3 deskFloor;/.test(shader.fragmentShader)) legs.shader.push(`the ${name} fragment shader declares no deskFloor uniform`);
}

const boards = [0.25, 0.5, 0.75];

showFloor(boards);
for (const [name, shader] of [['per instance', perInstance], ['uniform', uniform]]) {
    if (!same(shader.uniforms.deskFloor?.value.toArray() ?? [], boards)) legs.shader.push(`the floor's colour shown is not the deskFloor the ${name} material is drawn with`);
}

for (const artFade of ART_FADES) {
    light.set('dark', artFade);
    if (!same(uniform.uniforms.deskLight?.value.toArray() ?? [], owed('dark', artFade))) legs.shader.push(`a desk's lighting set, its art at ${artFade}, is not the uniform its material is drawn with`);
}

const keys = new Set([treatEachInstance(toon()).customProgramCacheKey(), deskLight().treat(toon()).customProgramCacheKey(), toon().customProgramCacheKey()]);

if (keys.size !== 3) legs.shader.push('an untreated, a per-instance and a uniform toon material share a program cache key');

process.stdout.write(JSON.stringify({ legs, printed }));
