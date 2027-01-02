#!/usr/bin/env node
// THE KIND MAP's TOTALITY — `resources/floor/models/kenney-furniture-kit/map.js` held to the population it owes
// (card#13033 stage 2; `docs/design/plan-13033-stage2-3d-floor.md` § 9 slice 1). Node, no dependencies, no network.
//
//   node tools/floor-models/selftest.mjs
//
// It lives outside `resources/` because every file there owes a provenance row, and a test is not an asset.
//
// THE POPULATION IS DERIVED ON THE RUN, never restated: every standing kind is the theme registry's `KINDS` less
// `floor/map-tiles.js`'s `PLANE_KINDS`, and every desk part is the registry's `API` less the members that are not
// furniture (`NOT_FURNITURE` below, each with its reason) — so a kind or a part added to the registry owes the map a
// disposition the day it lands, and an API member nobody classified reds rather than slipping out of the population.
//
// The legs — each answers its defects, `[]` for a clean tree:
// - every member is in EXACTLY ONE of the map's `FILES`, `BUILT`, `PIECE3D` and `MISSING`, and the map names nothing else;
// - every `FILES` value is a `.glb` beside the map, and every `.glb` beside it is a `FILES` value;
// - every `BUILT` kind has a model in `MODELS`, and every model is a `BUILT` kind's; and each model, built with the
//   furniture's own code, has no vertex outside the box it declares, no more triangles than its kind's cap (`CAPS`), at
//   most three materials, and no joint of an `extrude`'s outline that turns as much as the edge rule's crease angle
//   (`LOOK.edge.crease`), which would be inked as an upright line;
// - every `BUILT` model is a closed surface: each edge of its triangles is met from both sides, but where a part's open
//   end stands within the box of a closed part (a chair arm's ends, in its pads) — a face is drawn from its front alone,
//   so an open one is seen through from behind;
// - every theme's `piece3d` and `dressing3d` pieces, at their shipped tiles' sizes, in each pose and with the restroom
//   door in the back wall and in each side wall, show no camera of the floor a face from behind: from a grid of points
//   on each open part, along a grid of views down to the floor's lowest tilt and a little up at a thing standing higher
//   than the eye, either the face is turned to the eye or another face drawn toward the eye stands before it. An opening
//   narrower than the grids' steps passes, and a see-through part hides nothing behind it;
// - a non-empty `PIECE3D` has the house theme exporting `piece3d`, which draws every kind it lists (a part list, each
//   part coloured);
// - every `DRESSED` kind is a `FILES` kind, and every theme of the registry exports its own `dressing3d`, which dresses
//   each at its tile's size: a table top above the floor and under the tile's top, a depth, and a part list of coloured parts standing in
//   the tile's height;
// - the house theme's restroom door set into a side wall (each facing, at the shipped door's size and the side plates of
//   `floor/map-tiles.js`): its flag plate at the near jamb's end, out from the wall face and at the plate's heights, hung
//   on a bracket that runs from inside the wall face out along it, and the pictogram standing proud of both its faces;
// - the house theme's aquarium, at its shipped tile's size, draws see-through water and at least one swimmer; each
//   swimmer cycles no faster than FLOOR.md § 12's *Decorative motion's minimum cycle*, rests at the pose it is drawn in
//   (`floor3d/swim.js`'s pose with no time — the reduced-motion form), moves, and at every sampled pose of two cycles
//   keeps every part inside the water (§ 6.3: motion inside the piece's own body);
// - the house theme's pet, at its shipped tile's size: its mark on the pose that sits up and not on the one at rest, and
//   the sitting one taller (FLOOR.md § 6.8);
// - `PAINT` names, for every `FILES` and `BUILT` kind, exactly the materials its file carries (read off the `.glb`'s own
//   JSON chunk) or its model's parts name, each mapped for every theme of the registry to a `PALETTE` path holding a colour in that theme;
// - the monitor's shell — its `metalDark`, the back a visitor sees over a sitter's desk — wears, in every theme, that
//   theme's colour for a monitor's back (`PALETTE.view.monitor`).

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wireThree } from '../../server/tests/Feature/Floor/stood-furniture.mjs';
import { readGlb } from './glb.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const KIT_DIR = join(REPO, 'resources', 'floor', 'models', 'kenney-furniture-kit');
const load = (...parts) => import(pathToFileURL(join(REPO, ...parts)).href);

// the furniture's own geometry code imports Three by its bare name, as the page's import map resolves it
wireThree(join(REPO, 'server', 'public', 'js', 'wire'));
const { builtModel } = await load('server', 'public', 'js', 'floor3d', 'furniture.js');
const { DETAIL, partGeometry } = await load('server', 'public', 'js', 'floor3d', 'part-geometry.js');
const { Box3, Ray, Sphere, Vector3 } = await load('server', 'public', 'js', 'vendor', 'three', 'three.module.js');
const { LOOK } = await load('server', 'public', 'js', 'floor3d', 'look.js');
/**
 * The most triangles each built kind may cost (`docs/design/plan-15491-rounder-3d-furniture.md` § 6): its slice's share
 * of the furniture's stop figure, over how many of the kind the fullest floor stands.
 */
const CAPS = Object.freeze({ desk: 900, chair: 900, sideTable: 640, armchair: 640, cushion: 240, monitorFrame: 320, deskProps: 320, 'floor-lamp': 320 });
/** The most materials a built model may carry: each is a draw call for its kind. */
const MATERIALS_MAX = 3;

// The theme API members that are NOT furniture a 3-D desk stands: the room's architecture (first-party by the
// operator's answer Q1 A), the scenery dispatcher (its kinds are `KINDS`, counted there), and the two data exports.
/** A tile the dressing leg asks each theme to dress: the tall snack table's, 72 × 96 picture px, in world units. */
const { UNIT } = await load('server', 'public', 'js', 'floor', 'floor-world.js');
const { walkerSize } = await load('server', 'public', 'js', 'floor', 'walk-parts.js');
const { SCENE_H, SCENE_W } = await load('resources', 'characters', 'index.js');
const { swimPose } = await load('server', 'public', 'js', 'floor3d', 'swim.js');
/** FLOOR.md § 12's *Decorative motion's minimum cycle*, ms. */
const DECORATIVE_CYCLE_MS = 2000;
/** The poses the swim leg reads in each of a swimmer's two cycles. */
const SWIM_SAMPLES = 240;
/** The `openViews` leg's grids: how many steps a triangle's side is sampled in, and its views, degrees from straight above and round the piece. */
const SEEN = Object.freeze({ steps: 4, polar: [10, 36, 60, 75, 88, 110], azimuth: [0, 45, 90, 135, 180, 225, 270, 315] });
const TILE = Object.freeze({ w: 72 / UNIT, h: 96 / UNIT, px: 1 / UNIT });

const NOT_FURNITURE = Object.freeze(['band', 'windowSurround', 'elevatorSurround', 'clockCase', 'plane', 'rug', 'scenery', 'PALETTE', 'surfaces']);

/**
 * A side door's `piece3d` inputs (`floor3d/furniture-placements.js`'s `inputsOf()` of the world's piece), derived from
 * the shipped tile and the side plates in the drawing box's px — the doorway strip's foot at the box's foot line and its
 * edge on the wall face — never restated.
 */
function sideInputs({ RESTROOM_DOOR, RESTROOM_PLATES }, facing) {
    const { plate, doorway } = RESTROOM_PLATES.side;
    const foot = doorway.y + doorway.h;

    return {
        w: RESTROOM_DOOR.w / UNIT, h: RESTROOM_DOOR.h / UNIT, px: 1 / UNIT, facing, wall: doorway.w / UNIT,
        flag: { gap: (doorway.x - (plate.x + plate.w)) / UNIT, out: plate.w / UNIT, y: (foot - (plate.y + plate.h)) / UNIT, h: plate.h / UNIT },
    };
}

/** A standing kind's shipped tile size in units, read off `floor-plane.tsx`'s picture for it. */
function tileSize(kind) {
    const tsx = readFileSync(join(REPO, 'resources', 'floor', 'tiles', 'floor-plane.tsx'), 'utf8');
    const [, w, h] = tsx.match(new RegExp(`<image source="floor-plane/${kind}\\.svg" width="(\\d+)" height="(\\d+)"`));

    return { w: Number(w) / UNIT, h: Number(h) / UNIT };
}

let failures = 0;
const check = (cond, what) => { console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${what}`); if (!cond) failures++; };

/** The shipped tree's reading: everything a leg judges, as plain data. */
async function reading() {
    const [registry, tiles, map] = await Promise.all([
        load('resources', 'floor', 'themes', 'index.js'),
        load('server', 'public', 'js', 'floor', 'map-tiles.js'),
        load('resources', 'floor', 'models', 'kenney-furniture-kit', 'map.js'),
    ]);
    const house = await load('resources', 'floor', 'themes', registry.HOUSE_THEME, 'theme.js');
    const modules = Object.fromEntries(await Promise.all(registry.THEMES.map(async (t) => [t, await load('resources', 'floor', 'themes', t, 'theme.js')])));
    const themes = Object.fromEntries(Object.entries(modules).map(([t, m]) => [t, m.PALETTE]));

    /** The inputs beside its tile's size that the floor world hands a kind it stands in more than one way, one for each way. */
    const asked = { 'pet-bed': [{ pose: 'rest' }, { pose: 'watch' }], 'restroom-door': [{}, sideInputs(tiles, 'right'), sideInputs(tiles, 'left')] };

    return {
        kinds: [...registry.KINDS],
        planeKinds: [...tiles.PLANE_KINDS],
        api: [...registry.API],
        houseHasPiece3d: typeof house.piece3d === 'function',
        // what the house theme's `piece3d` answers for each kind PIECE3D lists, at a tile's size
        drawn: Object.fromEntries(map.PIECE3D.map((k) => [k, typeof house.piece3d === 'function' ? house.piece3d(k, { w: 0.6, h: 1 }) : null])),
        // the restroom door set into a side wall, each facing, at the inputs the floor world hands it
        sideDoor: Object.fromEntries(['right', 'left'].map((facing) => [facing, typeof house.piece3d === 'function' ? house.piece3d('restroom-door', sideInputs(tiles, facing)) : null])),
        sideInputs: sideInputs(tiles, 'right'),
        // the aquarium at its shipped tile's size (`floor-plane.tsx`'s picture), the frame its swimmers are held inside
        aquarium: typeof house.piece3d === 'function' ? house.piece3d('aquarium', tileSize('aquarium')) : null,
        // the pet's bed at its shipped tile's size, in each pose the floor world hands it, and the colour of its mark
        pet: Object.fromEntries(['rest', 'watch'].map((pose) => [pose, typeof house.piece3d === 'function' ? house.piece3d('pet-bed', { ...tileSize('pet-bed'), pose }) : null])),
        // what each theme's own `dressing3d` answers for each kind DRESSED lists, at a tall snack table's tile — `null`
        // for a theme that exports none
        dressings: Object.fromEntries(Object.entries(modules).map(([t, m]) => [t, typeof m.dressing3d === 'function'
            ? Object.fromEntries(map.DRESSED.map((k) => [k, m.dressing3d(k, TILE)]))
            : null])),
        dressedKinds: [...map.DRESSED],
        // every part list a theme draws, at the facets the page builds it with: each piece at its shipped tile's size,
        // the pet's bed in both its poses and the restroom door in the back wall and in each side wall
        themePieces: Object.entries(modules).flatMap(([t, m]) => [
            ...(typeof m.piece3d === 'function' ? map.PIECE3D.flatMap((k) => (asked[k] ?? [{}]).map((inputs) => ({ name: [t, k, inputs.pose ?? inputs.facing].filter((x) => x !== undefined).join(' '), parts: m.piece3d(k, { ...tileSize(k), ...inputs }), detail: DETAIL.seat }))) : []),
            ...(typeof m.dressing3d === 'function' ? map.DRESSED.map((k) => ({ name: `${t} ${k}`, parts: m.dressing3d(k, { ...tileSize(k), px: 1 / UNIT }).parts, detail: DETAIL.chibi })) : []),
        ]),
        nearest: walkerSize({ w: SCENE_W, h: SCENE_H }).h / UNIT,
        materials: {
            ...Object.fromEntries(Object.entries(map.FILES).map(([k, f]) => [k, (readGlb(join(KIT_DIR, f)).json.materials ?? []).map((m) => m.name)])),
            ...Object.fromEntries(Object.entries(map.MODELS).map(([k, m]) => [k, [...new Set(m.parts.map((p) => p.material))]])),
        },
        built: [...map.BUILT],
        models: map.MODELS,
        paint: structuredClone(map.PAINT),
        palettes: themes,
        house: registry.HOUSE_THEME,
        files: { ...map.FILES },
        piece3d: [...map.PIECE3D],
        missing: [...map.MISSING],
        beside: readdirSync(KIT_DIR).filter((f) => f.endsWith('.glb')),
    };
}

/** The population the map owes a disposition: every standing kind, then every desk part. */
function population(r) {
    return {
        standing: r.kinds.filter((k) => !r.planeKinds.includes(k)),
        parts: r.api.filter((m) => !NOT_FURNITURE.includes(m)),
    };
}

function totalityDefects(r) {
    const { standing, parts } = population(r);
    const owed = [...standing, ...parts];
    const lists = { FILES: Object.keys(r.files), BUILT: r.built, PIECE3D: r.piece3d, MISSING: r.missing };
    const defects = [];

    for (const member of owed) {
        const homes = Object.entries(lists).filter(([, names]) => names.includes(member)).map(([list]) => list);

        if (homes.length === 0) {
            defects.push(`\`${member}\` is in none of FILES, BUILT, PIECE3D and MISSING — the map owes it a disposition`);
        } else if (homes.length > 1) {
            defects.push(`\`${member}\` is in ${homes.join(' and ')} — one disposition each, or the renderer has to guess`);
        }
    }

    for (const [list, names] of Object.entries(lists)) {
        for (const name of names) {
            if (!owed.includes(name)) {
                defects.push(`${list} names \`${name}\`, which is neither a standing kind nor a desk part of the registry`);
            }
        }
    }

    return defects;
}

function fileDefects(r) {
    const named = Object.values(r.files);
    const defects = [];

    for (const [kind, file] of Object.entries(r.files)) {
        if (!file.endsWith('.glb') || !r.beside.includes(file)) {
            defects.push(`FILES maps \`${kind}\` to \`${file}\`, which is not a .glb beside the map`);
        }
    }

    for (const file of r.beside) {
        if (!named.includes(file)) {
            defects.push(`\`${file}\` ships beside the map and no kind is mapped to it — only the files the map needs are committed`);
        }
    }

    return defects;
}

/** The sharpest turn between two chords of a closed outline, degrees. */
function sharpestTurn(points) {
    const heading = points.map(([x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; return Math.atan2(ny - y, nx - x); });

    return Math.max(...heading.map((a, i) => { const d = heading[(i + 1) % heading.length] - a; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI; }));
}

function builtDefects(r) {
    const E = 1e-6;
    const defects = Object.keys(r.models).filter((k) => !r.built.includes(k)).map((k) => `MODELS holds a model for \`${k}\`, which BUILT does not list`);

    for (const kind of r.built) {
        const model = r.models[kind];

        if (model === undefined) {
            defects.push(`BUILT lists \`${kind}\` and MODELS holds no model for it`);
            continue;
        }

        const { primitives, box } = builtModel(model);
        const triangles = primitives.reduce((n, p) => n + p.geometry.getAttribute('position').count / 3, 0);
        const room = box.clone().expandByScalar(E);
        const outside = primitives.filter((p) => { p.geometry.computeBoundingBox(); return !room.containsBox(p.geometry.boundingBox); });
        const turn = Math.max(0, ...model.parts.filter((p) => p.shape === 'extrude').map((p) => sharpestTurn(p.params.points)));

        if (outside.length > 0) {
            defects.push(`\`${kind}\`'s ${outside.map((p) => `\`${p.material}\``).join(' and ')} reaches outside the box the model declares`);
        }

        if (CAPS[kind] === undefined) {
            defects.push(`\`${kind}\` is built and has no triangle cap`);
        } else if (triangles > CAPS[kind]) {
            defects.push(`\`${kind}\` is ${triangles} triangles, over its cap of ${CAPS[kind]}`);
        }

        if (primitives.length > MATERIALS_MAX) {
            defects.push(`\`${kind}\` carries ${primitives.length} materials, over ${MATERIALS_MAX}`);
        }

        if (turn >= LOOK.edge.crease) {
            defects.push(`\`${kind}\` has a slab whose outline turns ${turn.toFixed(1)}° at a joint — ${LOOK.edge.crease}° or more is inked as an upright line`);
        }
    }

    return defects;
}

/** How close two points are to be one, in a model's units. */
const WELD = 1e-5;

/** The edges of `soups` (each a triangle soup's positions) that as many triangles do not run along one way as the other: a surface's open border, each its two end points. */
function openEdges(soups) {
    const edges = new Map();

    for (const soup of soups) {
        for (let t = 0; t < soup.length; t += 9) {
            const at = [0, 3, 6].map((v) => [...soup.slice(t + v, t + v + 3)]);
            const keys = at.map((p) => p.map((v) => Math.round(v / WELD)).join(','));

            // a triangle with two corners at one point (a lathe's, on its axis) draws nothing: its other two edges cancel
            for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
                const forward = keys[a] < keys[b];
                const key = (forward ? [keys[a], keys[b]] : [keys[b], keys[a]]).join('|');
                const edge = edges.get(key) ?? { net: 0, ends: [at[a], at[b]] };

                edge.net += keys[a] === keys[b] ? 0 : forward ? 1 : -1;
                edges.set(key, edge);
            }
        }
    }

    return [...edges.values()].filter((e) => e.net !== 0).map((e) => e.ends);
}

function closedDefects(r) {
    return Object.entries(r.models).flatMap(([kind, { parts }]) => {
        const soups = parts.map((p) => partGeometry(p).getAttribute('position').array);
        const closed = soups.filter((s) => openEdges([s]).length === 0).map((s) => new Box3().setFromArray(s));
        const seen = openEdges(soups).filter((ends) => !closed.some((box) => ends.every((p) => box.containsPoint(new Vector3(...p)))));

        return seen.length === 0 ? [] : [`\`${kind}\` is open along ${seen.length} edges, ${Math.min(...seen.flat().map((p) => p[1])).toFixed(3)} up — it is seen through from that side`];
    });
}

/** A triangle soup's triangles, each `{ a, b, c, n }` — its corners and its front's unit normal — less those with no area. */
function trianglesOf(soup) {
    return Array.from({ length: soup.length / 9 }, (_, t) => {
        const [a, b, c] = [0, 3, 6].map((v) => new Vector3().fromArray(soup, 9 * t + v));

        return { a, b, c, n: new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize() };
    }).filter(({ n }) => n.lengthSq() > 0);
}

/** Whether a face drawn toward the eye along `ray` stands between its origin and the eye: `solids`' triangles facing away are not drawn. */
function hidden(ray, solids) {
    const at = new Vector3();

    // `intersectTriangle()` with culling on answers only a triangle whose front the ray meets, and this ray runs to the eye
    return solids.some(({ sphere, triangles }) => ray.intersectsSphere(sphere)
        && triangles.some(({ a, b, c }) => ray.intersectTriangle(c, b, a, true, at) !== null && at.distanceTo(ray.origin) > WELD));
}

function openViewDefects(r) {
    const defects = [];

    for (const { name, parts, detail } of r.themePieces) {
        const soups = parts.map((p) => partGeometry(p, detail).getAttribute('position').array);
        const bodies = soups.map((s) => ({ triangles: trianglesOf(s), sphere: new Box3().setFromArray(s).getBoundingSphere(new Sphere()) }));
        const solids = bodies.filter((_, i) => parts[i].glass !== true);
        const open = bodies.map((body, i) => ({ ...body, i })).filter(({ i }) => openEdges([soups[i]]).length > 0);

        for (const { i, triangles } of open) {
            const seen = new Map();

            for (const polar of SEEN.polar) {
                for (const azimuth of SEEN.azimuth) {
                    const eye = new Vector3().setFromSphericalCoords(1, polar * Math.PI / 180, azimuth * Math.PI / 180);

                    for (const { a, b, c, n } of triangles.filter((t) => t.n.dot(eye) < -WELD)) {
                        for (let u = 0; u < SEEN.steps; u++) {
                            for (let v = 0; u + v < SEEN.steps; v++) {
                                const [p, q] = [(u + 1 / 3) / SEEN.steps, (v + 1 / 3) / SEEN.steps];
                                const at = new Vector3().addScaledVector(a, 1 - p - q).addScaledVector(b, p).addScaledVector(c, q);

                                // an eye as near as the floor lets one come, under the floor: no camera stands there
                                if (at.y + eye.y * r.nearest > 0 && !hidden(new Ray(at, eye), solids)) {
                                    seen.set(polar, (seen.get(polar) ?? 0) + 1);
                                }
                            }
                        }
                    }
                }
            }

            if (seen.size > 0) {
                defects.push(`${name}'s ${parts[i].shape} ${i} (${parts[i].colour}) is seen through at ${[...seen].map(([polar, n]) => `${polar}° (${n})`).join(', ')} from above`);
            }
        }
    }

    return defects;
}

function piece3dDefects(r) {
    if (r.piece3d.length > 0 && !r.houseHasPiece3d) {
        return [`PIECE3D lists ${r.piece3d.join(', ')} and the house theme exports no \`piece3d\` to draw them`];
    }

    return r.piece3d.filter((k) => !Array.isArray(r.drawn[k]) || r.drawn[k].length === 0 || !r.drawn[k].every((p) => /^#[0-9a-f]{6}$/i.test(p.colour)))
        .map((k) => `PIECE3D lists \`${k}\` and the house theme's \`piece3d\` draws it as ${JSON.stringify(r.drawn[k])?.slice(0, 60)} — not a part list of coloured parts`);
}

function dressingDefects(r) {
    const defects = r.dressedKinds.filter((k) => !Object.hasOwn(r.files, k)).map((k) => `DRESSED lists \`${k}\`, which FILES does not map to a kit piece to dress`);

    // every theme dresses its own tables: a dressed kind is drawn differently by each theme's 2-D floor
    for (const [theme, dressed] of Object.entries(r.dressings)) {
        if (r.dressedKinds.length > 0 && dressed === null) {
            defects.push(`DRESSED lists ${r.dressedKinds.join(', ')} and ${theme} exports no \`dressing3d\` — its 3-D tables would carry the house theme's things`);
            continue;
        }

        for (const k of r.dressedKinds) {
            const a = dressed[k];
            const parts = a?.parts;

            if (!(a?.top > 0 && a.top < TILE.h) || !(a.d > 0)) {
                defects.push(`DRESSED lists \`${k}\` and ${theme}'s \`dressing3d\` answers top ${a?.top} and depth ${a?.d} — not a table top inside the tile's height, nor a depth`);
            } else if (!Array.isArray(parts) || parts.length === 0 || !parts.every((p) => /^#[0-9a-f]{6}$/i.test(p.colour) && p.at[1] >= 0 && p.at[1] <= TILE.h)) {
                defects.push(`DRESSED lists \`${k}\` and ${theme}'s \`dressing3d\` dresses it with ${JSON.stringify(parts)?.slice(0, 60)} — not a part list of coloured parts inside the tile's height`);
            }
        }
    }

    return defects;
}

/** A `PALETTE` path's colour — `row.key` or `row.key.index` — or `undefined`. */
const colourAt = (palette, path) => path.split('.').reduce((v, step) => (v === undefined || v === null ? undefined : v[step]), palette);

function paintDefects(r) {
    const defects = [];

    for (const [kind, materials] of Object.entries(r.materials)) {
        const mapped = Object.keys(r.paint[kind] ?? {});

        for (const m of materials.filter((x) => !mapped.includes(x))) {
            defects.push(`\`${kind}\`'s file or model carries the material \`${m}\` and PAINT does not recolour it`);
        }

        for (const m of mapped.filter((x) => !materials.includes(x))) {
            defects.push(`PAINT recolours \`${kind}\`'s \`${m}\`, a material its file or model does not carry`);
        }

        for (const m of mapped) {
            for (const [theme, palette] of Object.entries(r.palettes)) {
                const path = r.paint[kind][m][theme];
                const colour = typeof path === 'string' ? colourAt(palette, path) : undefined;

                if (typeof colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(colour)) {
                    defects.push(`PAINT maps \`${kind}\`'s \`${m}\` in ${theme} to ${JSON.stringify(path)}, which is no colour of that theme's PALETTE`);
                }
            }
        }
    }

    for (const kind of Object.keys(r.paint).filter((k) => !Object.hasOwn(r.materials, k))) {
        defects.push(`PAINT recolours \`${kind}\`, which neither FILES nor MODELS draws`);
    }

    return defects;
}

/**
 * A part's box in the piece's frame — `[min, max]` per axis — for the shapes a flag and a fish are drawn with (unturned
 * parts; a cone's box holds it along whichever `dir` it points, its foot at `at`).
 */
function extent(p) {
    const dir = p.shape === 'cone' ? p.params.dir.map((v) => v / Math.hypot(...p.params.dir)) : null;
    const half = p.shape === 'box' ? p.params.size.map((v, k) => v * p.scale[k] / 2)
        : p.shape === 'sphere' ? p.scale.map((v) => v * p.params.r)
            : p.shape === 'cone' ? dir.map((v, k) => (Math.abs(v) * p.params.height / 2 + p.params.radius * Math.sqrt(1 - v * v)) * p.scale[k]) : null;

    if (half === null) {
        return null;
    }

    const centre = p.shape === 'cone' ? p.at.map((c, k) => c + dir[k] * p.params.height / 2) : p.at;

    return centre.map((c, k) => [c - half[k], c + half[k]]);
}

/** `box` (an `extent()`) turned `yaw` about `y` around `centre` and moved `dx` along `x`: the box holding it. */
function posed(box, centre, { dx, yaw }) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const corners = box[0].flatMap((x) => box[2].map((z) => [x - centre[0], z - centre[2]]))
        .map(([x, z]) => [centre[0] + dx + x * c + z * s, centre[2] - x * s + z * c]);

    return [
        [Math.min(...corners.map((q) => q[0])), Math.max(...corners.map((q) => q[0]))],
        box[1],
        [Math.min(...corners.map((q) => q[1])), Math.max(...corners.map((q) => q[1]))],
    ];
}

function swimDefects(r) {
    const parts = r.aquarium ?? [];
    const water = parts.filter((p) => p.glass === true).map(extent);
    const swimmers = new Map();

    for (const p of parts.filter((q) => q.swim !== undefined)) {
        swimmers.set(JSON.stringify(p.swim), [...(swimmers.get(JSON.stringify(p.swim)) ?? []), p]);
    }

    if (water.length === 0) {
        return ['the aquarium draws no see-through water — its fish are hidden in a solid block'];
    }

    if (swimmers.size === 0) {
        return ['the aquarium draws no swimmer'];
    }

    const defects = [];
    const E = 1e-9;
    const inWater = (b) => water.some((w) => b.every(([lo, hi], k) => lo >= w[k][0] - E && hi <= w[k][1] + E));

    for (const [n, fish] of [...swimmers.values()].entries()) {
        const { swim } = fish[0];
        const rest = swimPose(swim, null);

        if (swim.period < DECORATIVE_CYCLE_MS) {
            defects.push(`swimmer ${n} cycles every ${swim.period} ms — faster than the ${DECORATIVE_CYCLE_MS} ms decorative motion is held to`);
        }

        if (rest.dx !== 0 || rest.yaw !== 0) {
            defects.push(`swimmer ${n}'s still pose is not the one it is drawn in (dx ${rest.dx}, yaw ${rest.yaw})`);
        }

        const xs = [];

        for (let i = 0; i <= 2 * SWIM_SAMPLES; i++) {
            const t = (i / SWIM_SAMPLES) * swim.period;
            const pose = swimPose(swim, t);
            const out = fish.map(extent).find((b) => !inWater(posed(b, swim.centre, pose)));

            xs.push(pose.dx);

            if (out !== undefined) {
                defects.push(`swimmer ${n} leaves the water at ${t.toFixed(0)} ms (dx ${pose.dx.toFixed(3)}, yaw ${pose.yaw.toFixed(2)})`);
                break;
            }
        }

        if (Math.max(...xs) - Math.min(...xs) <= E) {
            defects.push(`swimmer ${n} does not swim: it moves ${(Math.max(...xs) - Math.min(...xs)).toFixed(3)} across two cycles`);
        }
    }

    return defects;
}

function flagDefects(r) {
    const { w, flag } = r.sideInputs;
    const E = 1e-9;
    const defects = [];

    for (const [facing, parts] of Object.entries(r.sideDoor)) {
        const end = (facing === 'right' ? 1 : -1) * w / 2;
        const boxes = (parts ?? []).map(extent).filter((b) => b !== null);
        const atEnd = (b) => b[0][0] < end + E && b[0][1] > end - E;
        const [top, bottom] = [flag.y + flag.h, flag.y];
        const plate = boxes.find((b) => atEnd(b) && Math.abs(b[2][0] - flag.gap) < E && Math.abs(b[2][1] - flag.gap - flag.out) < E && Math.abs(b[1][0] - bottom) < E && Math.abs(b[1][1] - top) < E);

        if (plate === undefined) {
            defects.push(`the ${facing} side door draws no flag plate at its near jamb's end (x ${end}), ${flag.gap}–${flag.gap + flag.out} out from the wall face and ${bottom}–${top} up`);
            continue;
        }

        if (!boxes.some((b) => atEnd(b) && b[2][0] < E && b[2][1] > flag.gap + flag.out - E && b[1][0] > bottom - E && b[1][1] < top + E)) {
            defects.push(`the ${facing} side door's flag hangs on no bracket from inside the wall face out along it — it floats ${flag.gap} units off the wall`);
        }

        const proud = boxes.filter((b) => b !== plate && b[0][0] < plate[0][0] - E && b[0][1] > plate[0][1] + E && b[2][0] > flag.gap && b[2][1] < flag.gap + flag.out && b[1][0] > bottom && b[1][1] < top);

        if (proud.length < 2) {
            defects.push(`the ${facing} side door's pictogram stands proud of both the flag's faces in ${proud.length} part(s), not its two figures'`);
        }
    }

    return defects;
}

/** The pet sits up with its mark in one pose and lies down without it in the other, and only then (FLOOR.md § 6.8). */
function petDefects(r) {
    const mark = r.palettes[r.house]['pet-bed'].mark;
    const top = (parts) => Math.max(...parts.map((p) => p.at[1]));
    const marked = Object.fromEntries(Object.entries(r.pet).map(([pose, parts]) => [pose, (parts ?? []).some((p) => p.colour === mark)]));

    return [
        marked.watch ? null : 'the pet sits up with no mark',
        marked.rest ? 'the resting pet carries the mark' : null,
        r.pet.rest !== null && r.pet.watch !== null && top(r.pet.watch) > top(r.pet.rest) ? null : 'the pet sitting up stands no higher than the pet at rest',
    ].filter((d) => d !== null);
}

/** The back of a monitor is one colour wherever a theme's floor shows it: through the lift's doors and on the 3-D floor. */
function monitorBackDefects(r) {
    return Object.entries(r.palettes).map(([theme, palette]) => {
        const worn = colourAt(palette, r.paint.monitorFrame.metalDark[theme] ?? '');

        return worn !== undefined && worn === palette.view.monitor ? null
            : `the monitor's shell wears ${worn} in ${theme}, not its monitor's back ${palette.view.monitor}`;
    }).filter((d) => d !== null);
}

const LEGS = { totality: totalityDefects, files: fileDefects, built: builtDefects, closed: closedDefects, openViews: openViewDefects, piece3d: piece3dDefects, flag: flagDefects, swim: swimDefects, pet: petDefects, dressing: dressingDefects, paint: paintDefects, monitorBack: monitorBackDefects };

const shipped = await reading();
const { standing, parts } = population(shipped);

console.log('the kind map — the shipped tree');
check(standing.length > 0 && parts.length > 0, `the population was read: ${standing.length} standing kind(s), ${parts.length} desk part(s) — derived from the registry`);
for (const [leg, defects] of Object.entries(LEGS)) {
    const found = defects(shipped);

    check(found.length === 0, `${leg}: clean${found.length ? ` — ${found.join('; ')}` : ''}`);
}
console.log(`  MEASURED FILES ${Object.keys(shipped.files).length} · BUILT ${shipped.built.length} · PIECE3D ${shipped.piece3d.length} · MISSING ${shipped.missing.length} (${shipped.missing.join(', ')}) · DRESSED ${shipped.dressedKinds.length} — a MISSING kind is one nothing draws in 3-D`);

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
