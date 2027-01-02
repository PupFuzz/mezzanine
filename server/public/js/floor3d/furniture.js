/**
 * THE 3-D FLOOR's FURNITURE — every standing piece and every desk's furniture set the floor world places
 * (`floor/floor-world.js`'s `pieces` and each desk's `slab` and `parts`), drawn from Kenney's Furniture Kit where the kind
 * map gives a file, from the house's own models where it lists the kind as `BUILT` (the whole desk set, the armchair, the
 * cushion and the standing lamp), and from the theme's `piece3d()` part lists where it lists the kind as `PIECE3D`, and a kit piece the map lists as `DRESSED` carrying
 * the theme's `dressing3d()` part list on its top (the snack tables' coffee maker, donuts and cups). Where each placement stands is `floor3d/furniture-placements.js`'s.
 * `docs/design/plan-13033-stage2-3d-floor.md` § 3.4 and § 6 (card#13033 stage 2 slice 4).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE INSTANCED MESH PER (PRIMITIVE, MATERIAL) PAIR — § 6's furniture term: a kit file is loaded once and each of its
 * primitives is one `InstancedMesh` holding every placement of its kind on the floor; a built model is made once from its
 * part list, one primitive a material, and stood by the same code (`builtModel()`); a theme's piece, and a
 * dressing, is one merged geometry of its parts per kind and drawn size, instanced the same way; the side table's couch
 * is its model lengthened once per couch length, instanced the same way (`shapesOf()`). So the floor's furniture costs a draw call per primitive
 * of each kind it places — the couch's per length it stands, a dressed kind's one more for its dressing — whatever the
 * number of placements.
 *
 * ⛔ THE KIT IS RECOLOURED BY REPLACING ITS MATERIALS, NEVER BY TINTING THEM. Its files declare `KHR_materials_unlit`,
 * so `GLTFLoader` builds a `MeshBasicMaterial` for each — unshaded. Every primitive is drawn in a toon material
 * (`toon.js`) of the colour the kind map's `PAINT` gives its material in the floor's theme — a built model's too — the
 * creatures' material, so the sources shade alike under the room's lights; the loaded materials and textures are
 * disposed of at once.
 *
 * ⛔ EVERY PIECE IS DRAWN WITH ITS EDGES (`ink.js`): each geometry — a kit primitive as loaded, a couch as lengthened, a
 * built model's primitive, a first-party merge, the placeholder's slab — carries its creases (`marked()`), and every
 * material draws them (`inked()`) in the floor theme's line and highlight, in the same draw call as the faces.
 *
 * ⛔ EACH PIECE STANDS WHERE THE WORLD PUTS IT AND AS BIG AS ITS 2-D PICTURE: a kit model is fitted to the drawn width
 * across and the drawn height up (its depth follows its width, so it keeps its plan), its foot on the floor, its front
 * toward `+z` — the side the 2-D floor draws — or turned as its placement says, and in depth centred on its placement or
 * with the face its `anchor` names on it: a piece against a wall turned to face the room, its back on the wall's face,
 * and a free one behind its foot line, each shrunk in plan where its model would not fit its tile (rule W,
 * `floor-world.js`); a restroom door set into a side wall faces the room from the wall's plane; a desk is fitted to its
 * slab, its drawers toward its sitter; a monitor faces its sitter (plan § 3.4, the operator's Q4 answer); a couch is
 * fitted to the box the world lays it in, at one scale up and across, as deep as that box (its row's footprint),
 * lengthened between its arms (`lengthened()`), so its seat is where the world seats its interns; a dressed piece is
 * fitted to its dressing's top and depth, and the dressing stands on it at the piece's foot.
 *
 * ⛔ A FIRST-PARTY PIECE MAY CARRY SEE-THROUGH PARTS AND SWIMMERS (`resources/floor/themes/parts-3d.js`'s `glass()` and
 * `swimmer()`: the aquarium's water and fish). Its glass is one more merged geometry, drawn in a translucent material
 * after the solid ones; each swimmer is one more, instanced over the placements and moved inside its piece by
 * `place(now)` (`swim.js`'s pose) — so a piece costs a call more for its glass and one per swimmer. Under reduced
 * motion a swimmer is merged into the solid geometry at its rest pose and nothing moves (`FLOOR.md` § 6.3).
 *
 * ⛔ AFTER DARK THE LAMPS' SHADES AND THE TANK's WATER GLOW (`look.js`'s `LOOK.glow.lit`): each material it names — a built
 * kind's by its name in the kind map, a first-party piece's see-through parts as `glass`, drawn in a material of that kind's
 * own — is lit from within, its emissive the figure's colour at its strength times `glow()`'s level, set on every paint
 * from the sky's phase; a cut, as the light is. A lamp at a desk dims with its desk, since the treatment acts after it.
 *
 * ⛔ A DESK's FURNITURE IS LIT AS ITS DESK IS (§ 7.3's treatment, `floor3d/desk-light.js`): a kind placed at desks — the
 * desk, its chair, monitor, props and couches, and a placeholder's slab — is drawn in materials that read each instance's
 * desk lighting from its mesh's own `deskLight` attribute, one entry a placement, so a dimmed desk costs no draw call.
 * The placements carry the lighting, so a desk whose lighting changes stands the furniture again on the next paint.
 *
 * ⛔ IT DECIDES NOTHING ABOUT WHAT STANDS WHERE: `rebuild(world)` places what the world carries, and a kit piece whose file
 * has not answered yet stands as a plain box in the placeholder's trim, as big as its drawing (`standIns()`: one instanced
 * mesh for the waiting pieces at desks and one for the rest, at most two calls where the loaded files cost one a
 * primitive), so the room is never drawn bare while its models load; when the file answers the box is replaced by the
 * model and `ready()` is called, so the page draws the floor again (plan § 3.5's restart on a late resource).
 *
 * ⛔ ART IT CANNOT DRAW IS § 9 F14's, REPORTED UNDER THE SCENE's OWN ASSET IDS (`FLOOR.md` § 10.6 item 8): a kind whose file
 * failed, or every kind where the kind map did (`NO_KIT`), is reported to `failed` as each of its pieces' scenery asset, or
 * as the furniture set of each desk it stands at. The scene draws those as the 2-D floor does — the piece left undrawn, the
 * desk its placeholder with its character on a plain block (`furniture-placements.js`) — and raises the strip's line;
 * until that paint they stand as boxes.
 *
 * ⛔ A SET DISPOSED OF STAYS GONE: a file that answers after `dispose()` stands nothing and calls nothing, and what was
 * parsed from it is disposed of.
 */

import {
    Box3,
    BoxGeometry,
    BufferGeometry,
    Color,
    InstancedMesh,
    Matrix4,
    Quaternion,
    Vector3,
} from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { DETAIL, paintVertices, partGeometry } from './part-geometry.js';
import { standsOnFloor } from './shade-rects.js';
import { swimPose } from './swim.js';
import { toon } from './toon.js';
import { LOOK } from './look.js';
import { inkFigures, inked, marked } from './ink.js';
import { lightAttribute, lightOf, treatEachInstance } from './desk-light.js';
import { dressingOf, inputsOf, placementsOf } from './furniture-placements.js';
import { furnitureAsset } from '../floor/desk-layout.js';

/** Where the kit's files are served — the asset route (`FloorAssets::SERVED`'s `.glb`). */
export const KIT = '/art/floor/models/kenney-furniture-kit/';

/** The kind map, by the same route. */
export const KIT_MAP = '/art/floor/models/kenney-furniture-kit/map.js';

/** The kind map of a page whose own did not load: it draws no kind, so each one placed is reported. */
const NO_KIT = Object.freeze({ FILES: Object.freeze({}), BUILT: Object.freeze([]), MODELS: Object.freeze({}), PIECE3D: Object.freeze([]), DRESSED: Object.freeze([]), PAINT: Object.freeze({}) });

/**
 * The kind map module (`FILES`, `BUILT` and its `MODELS`, `PIECE3D`, `DRESSED`, `PAINT`), loaded by the asset route as the
 * other art modules are, or `NO_KIT`.
 */
export function loadKitMap() {
    return import(KIT_MAP).catch(() => NO_KIT);
}

/** A kit file's bytes; an HTTP error is a failure, as no answer is. */
async function fetchFile(url) {
    const response = await window.fetch(url);

    if (!response.ok) {
        throw new Error(`${url} answered ${response.status}`);
    }

    return response.arrayBuffer();
}

/** A placeholder desk's box: the slab the 2-D floor draws as a plain rectangle (§ 9 F14), in the house's trim. */
export const PLACEHOLDER = '#c9bfb0';

const Y = new Vector3(0, 1, 0);

/** How much of what is behind a see-through part shows through it: its material's opacity. Chosen, by eye. */
const GLASS_OPACITY = 0.35;

/** A unit box's extent, its foot centre at the origin — what a placeholder slab is fitted from. */
const SLAB_BOX = new Box3(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1, 0.5));

/** A `PALETTE` path's colour — `row.key` or `row.key.index`. */
function colourAt(palette, path) {
    return path.split('.').reduce((v, step) => (v === undefined || v === null ? undefined : v[step]), palette);
}

/** A kit file's primitives, each its geometry in the file's own frame and its material's name, and their box. */
function primitivesOf(gltf) {
    const out = [];

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((node) => {
        if (node.isMesh) {
            const geometry = marked(node.geometry.clone().applyMatrix4(node.matrixWorld));

            out.push({ geometry, material: node.material.name });
            node.geometry.dispose();
            node.material.map?.dispose();
            node.material.dispose();
        }
    });

    const box = new Box3();

    for (const p of out) {
        p.geometry.computeBoundingBox();
        box.union(p.geometry.boundingBox);
    }

    return { primitives: out, box };
}

/**
 * A built model (the kind map's `MODELS`: `{ box, parts }`) as `primitivesOf()` answers a file: one geometry a material, its
 * edges marked, and the box it declares. Exported for the checks that measure a model as the floor draws it.
 */
export function builtModel({ box: { w, h, d }, parts }) {
    const primitives = [...new Set(parts.map((p) => p.material))].map((material) => {
        const geometry = mergeGeometries(parts.filter((p) => p.material === material).map((p) => partGeometry(p, DETAIL.seat)), false);

        // a flat colour reads no texture coordinate
        geometry.deleteAttribute('uv');

        return { geometry: marked(geometry), material };
    });

    return { primitives, box: new Box3(new Vector3(-w / 2, 0, -d / 2), new Vector3(w / 2, h, d / 2)) };
}

/**
 * Where a placement's `anchor` puts a model's box in depth (`furniture-placements.js`): the shift in `z`, in the box's own
 * frame, that brings its back (`'back'`, `−z`) or its front (`'front'`) to the origin — or `null` for no anchor.
 */
function anchored(box, anchor) {
    return anchor === 'back' ? -box.min.z : anchor === 'front' ? -box.max.z : null;
}

/**
 * How much a body `w` across and `d` deep shrinks in plan to fit inside a placement's `plan` (`{ w, d }`): 1 where it
 * fits, or where there is no plan.
 */
function inside(plan, w, d) {
    return plan === null ? 1 : Math.min(1, plan.w / w, plan.d / d);
}

/**
 * The matrix that fits a model's box to a placement: centred across on `at`, its foot at `at.y`, in depth centred on it
 * or its `anchor`'s face on it, `w` across and `h` up (`d` deep, or as deep as `w` scales it) — shrunk in plan to its
 * `plan` where it would not fit — turned `turn` radians about `y`. Exported for `floor-world-probe.mjs`'s `standing` leg,
 * which reads a kit piece's plan through it.
 */
export function fitted(box, { at, w, h, d = null, turn = 0, anchor, plan = null }) {
    const { size, sx, sz } = fitScale(box, { w, d, plan });
    const centre = new Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, anchored(box, anchor) ?? -(box.min.z + box.max.z) / 2);
    const place = new Matrix4().compose(new Vector3(at.x, at.y, at.z), new Quaternion().setFromAxisAngle(Y, turn), new Vector3(sx, h / size.y, sz));

    return place.multiply(centre);
}

/** The scale `fitted()` applies across (`sx`) and in depth (`sz`) — shrunk to its `plan` where given — and the box's size. */
function fitScale(box, { w, d = null, plan = null }) {
    const size = box.getSize(new Vector3());
    const deep = d === null ? w / size.x : d / size.z;
    const k = inside(plan, w, deep * size.z);

    return { size, sx: (w / size.x) * k, sz: deep * k };
}

/**
 * What a placement covers of the floor, read off the matrix that stands its mesh (`fitted()`'s or `placedParts()`'s) —
 * so the ground shade lies under the body wherever its anchor, turn and plan put it: the plan centre of `box` through
 * `m`, its half width and half depth at `m`'s scale across and in depth, turned `turn`; `facing` a side door's, and
 * `desk` the key of the desk a placement at one stands at.
 */
function footprintOf(kind, box, m, p) {
    const e = m.elements;
    const centre = new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2).applyMatrix4(m);
    const size = box.getSize(new Vector3());

    return {
        kind,
        at: { x: centre.x, y: p.at.y, z: centre.z },
        hw: (Math.hypot(e[0], e[1], e[2]) * size.x) / 2,
        hd: (Math.hypot(e[8], e[9], e[10]) * size.z) / 2,
        turn: p.turn ?? 0,
        ...(p.facing === undefined ? {} : { facing: p.facing }),
        ...(p.desk === undefined ? {} : { desk: p.desk }),
    };
}

/**
 * The couch's model lengthened by `stretch` of its own units between its arms: every vertex right of its middle moves out
 * by that much — the whole right arm, and the right ends of its base, its seat and its back — so the arms and the slabs'
 * corners keep their shape at every length (every vertex stands at one arm or the other, as the world probe's `seating`
 * leg holds). Its edges are marked again as it then stands: a continued line's marks are distances (`ink.js`), which the
 * move changes.
 */
function lengthened(model, stretch) {
    const middle = (model.box.min.x + model.box.max.x) / 2;
    const primitives = model.primitives.map(({ geometry, material }) => {
        const out = geometry.clone();
        const position = out.getAttribute('position');

        for (let i = 0; i < position.count; i++) {
            if (position.getX(i) > middle) {
                position.setX(i, position.getX(i) + stretch);
            }
        }

        return { geometry: marked(out), material };
    });
    const box = model.box.clone();

    box.max.x += stretch;

    return { primitives, box };
}

/**
 * The matrix that stands a first-party part list (`piece3d()`'s frame: units, its foot centre at the origin, its front
 * toward `+z`) at a placement: turned `turn` about `y` and moved to `at`, its `anchor`'s face — read off the merged
 * geometry's `box` — on `at` where it has one, shrunk in plan to its `plan` as `fitted()` shrinks a kit piece. Exported
 * for `floor-world-probe.mjs`'s `standing` leg.
 */
export function placedParts(box, { at, turn = 0, anchor, plan = null }) {
    const k = inside(plan, box.max.x - box.min.x, box.max.z - box.min.z);

    return new Matrix4().makeTranslation(at.x, at.y, at.z)
        .multiply(new Matrix4().makeRotationY(turn))
        .multiply(new Matrix4().makeScale(k, 1, k))
        .multiply(new Matrix4().makeTranslation(0, 0, anchored(box, anchor) ?? 0));
}

/**
 * A first-party part list split by how it is drawn: its `solid` parts, its see-through `glass` and its `swimmers` — each
 * swimmer's parts with the `swim` they share, in the order the list first names them. Under `reduce` a swimmer is solid.
 */
function partsByDraw(parts, reduce) {
    const solid = [];
    const glassy = [];
    const swimmers = new Map();

    for (const p of parts) {
        if (p.glass === true) {
            glassy.push(p);
        } else if (p.swim !== undefined && !reduce) {
            const key = JSON.stringify(p.swim);

            swimmers.set(key, { swim: p.swim, parts: [...(swimmers.get(key)?.parts ?? []), p] });
        } else {
            solid.push(p);
        }
    }

    return { solid, glass: glassy, swimmers: [...swimmers.values()] };
}

/** A part list merged into one geometry at `detail`'s facets, each part's colour on its vertices, its edges marked. */
function mergedParts(parts, detail) {
    return marked(mergeGeometries(parts.map((part) => paintVertices(partGeometry(part, detail), part.colour)), false));
}

/**
 * The furniture over a scene graph `group`.
 *
 * @param {object} group the `Group` every mesh is added to
 * @param {{map: object, theme: string, palette: object, rules: object, pixelRatio: number, piece3d: function|null,
 *          dressing3d: function|null, reduce: boolean, ready: function(): void,
 *          failed: function(list<string>): void, fetch?: function(string): Promise<ArrayBuffer>}}
 *        options the kind map module (`FILES`, `BUILT`, `MODELS`, `PIECE3D`, `DRESSED`, `PAINT`), the floor's theme, its
 *        `PALETTE` and its paint `RULES` (the edges' line and rim colours), the renderer's pixel ratio (the edges' widths), the `piece3d()`
 *        that draws the first-party kinds and the `dressing3d()` that dresses the `DRESSED` ones (each the theme's, or the
 *        house theme's), reduced motion (swimmers drawn still), what is called when a kit file has answered or
 *        failed, § 9 F14's report of the assets that could not be drawn, and how a file's bytes are fetched
 * @returns {{rebuild: function(object): void, place: function(number): boolean, swimmers: function(): list<list<number>>,
 *           footprints: function(): list<object>, glow: function(number): void, glows: function(): list<object>,
 *           requested: function(): list<string>, dispose: function(): void}}
 */
export function createFurniture(group, { map, theme, palette, rules, pixelRatio, piece3d, dressing3d, reduce, ready, failed, fetch = fetchFile }) {
    const loader = new GLTFLoader();
    /** file → `{ primitives, box }` once parsed */
    const models = new Map();
    /** a `BUILT` kind → its model, made when it is first stood */
    const house = new Map();
    /** the couch's model at each length stood so far, by the length it was stretched: kept, as a model is */
    const couches = new Map();
    /** the files requested, each once */
    const requests = new Set();
    /** the files that could not be fetched or parsed */
    const failures = new Set();
    /** the asset ids handed to `failed`, each once */
    const reported = new Set();
    let disposed = false;
    /** `kind/material` → its toon material in the floor's theme */
    const materials = new Map();
    /** a dressing's placement key → the kind it dresses (placed only where `dressing3d` is given) */
    const dressings = new Map(map.DRESSED.map((kind) => [dressingOf(kind), kind]));
    const figures = inkFigures(rules, pixelRatio);
    /** A toon material of `params` drawn with the furniture's edges. */
    const lined = (params) => inked(toon(params), figures);
    const vertexColoured = lined({ vertexColors: true });
    const seeThrough = lined({ vertexColors: true, transparent: true, opacity: GLASS_OPACITY, depthWrite: false });
    const placeholder = treatEachInstance(lined({ color: new Color(PLACEHOLDER) }));
    /** a waiting kit piece's stand-in away from the desks (`standIns()`), in the placeholder's trim */
    const standIn = lined({ color: new Color(PLACEHOLDER) });
    /** each material lit from within after dark → its `kind/material` key in `LOOK.glow.lit` */
    const glowing = new Map();
    /** how brightly they glow, 0 to 1: `glow()`'s level */
    let level = 0;
    const shine = (material, key) => {
        const { colour, strength } = LOOK.glow.lit[key];

        material.emissive.set(colour).multiplyScalar(strength * level);
    };
    /** `material`, lit from within after dark where `LOOK.glow.lit` names its `key` (`kind/material`). */
    const glowsAs = (key, material) => {
        if (Object.hasOwn(LOOK.glow.lit, key)) {
            glowing.set(material, key);
            shine(material, key);
        }

        return material;
    };
    /** a first-party kind → the see-through material its glass is drawn in where `LOOK.glow.lit` lights it */
    const panes = new Map();
    /** The material a first-party `kind`'s see-through parts are drawn in: its own where they glow, else the shared one. */
    const paneOf = (kind) => {
        const key = `${kind}/glass`;

        if (!Object.hasOwn(LOOK.glow.lit, key)) {
            return seeThrough;
        }

        if (!panes.has(kind)) {
            panes.set(kind, glowsAs(key, lined({ vertexColors: true, transparent: true, opacity: GLASS_OPACITY, depthWrite: false })));
        }

        return panes.get(kind);
    };
    const slabGeometry = marked(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    /** the meshes the last rebuild stood, and the first-party geometries it built */
    let meshes = [];
    let built = [];
    /** the meshes the last rebuild lit as their desks are: `{ mesh, desks }`, `desks` each instance's desk key */
    let lit = [];
    /** the geometry views the last rebuild drew its desks' meshes through (`instanced()`) */
    let views = [];
    /** the swimmers the last rebuild stood: `{ mesh, swim, matrices }`, `matrices` each placement's piece matrix */
    let swimming = [];
    /** what the last stand covers of the floor: `{ kind, at, hw, hd, turn, facing? }` a placement drawn */
    let footprints = [];
    let last = null;
    /** desk key → its chair fitted round the body drawn on it, as the last rebuild was handed them */
    let chairs = new Map();
    /** what the last stand placed, and how many files had answered or failed — a paint that changes neither rebuilds nothing */
    let stood = null;

    /** A kit or built kind's material `name` in the floor's theme — lit as each instance's desk is where `atDesks`. */
    const materialOf = (kind, name, atDesks) => {
        const key = `${kind}/${name}`;

        if (!materials.has(key)) {
            const path = map.PAINT[kind]?.[name]?.[theme];
            const material = lined({ color: new Color(colourAt(palette, path)) });

            materials.set(key, glowsAs(key, atDesks ? treatEachInstance(material) : material));
        }

        return materials.get(key);
    };

    const request = (file) => {
        if (!requests.has(file)) {
            requests.add(file);
            fetch(KIT + file)
                .then((bytes) => loader.parseAsync(bytes, KIT))
                .then((gltf) => {
                    models.set(file, primitivesOf(gltf));
                }, () => {
                    failures.add(file);
                })
                .then(() => {
                    if (disposed) {
                        releaseModels();
                    } else {
                        stand(last);
                        ready();
                    }
                });
        }
    };

    /** Every parsed file's, built model's and lengthened couch's geometries disposed of, and none held. */
    const releaseModels = () => {
        for (const held of [models, house, couches]) {
            for (const model of held.values()) {
                for (const p of model.primitives) {
                    p.geometry.dispose();
                }
            }

            held.clear();
        }
    };

    /** A `BUILT` kind's model, made the first time it is asked for. */
    const houseModel = (kind) => {
        if (!house.has(kind)) {
            house.set(kind, builtModel(map.MODELS[kind]));
        }

        return house.get(kind);
    };

    /** § 9 F14: `kind`, which cannot be drawn, reported under the scene's asset for each of its `placements` in `world`. */
    const report = (world, kind, placements) => {
        const desks = new Set(placements.map((p) => p.desk));
        const ids = [...new Set([
            ...world.pieces.filter((piece) => piece.kind === kind).map((piece) => piece.doc.asset),
            ...world.desks.filter((desk) => desks.has(desk.key)).map((desk) => furnitureAsset(theme, desk)),
        ])].filter((id) => !reported.has(id));

        if (ids.length > 0) {
            ids.forEach((id) => reported.add(id));
            failed(ids);
        }
    };

    /**
     * One instanced mesh of `geometry` and `material` over `matrices`, one an instance. Given `atDesks`, the placements at
     * desks the matrices were fitted from, it draws a view of `geometry` — the same attributes, shared — that also carries
     * each instance's `deskLight`, so a kit geometry every rebuild draws again never holds a past rebuild's lighting.
     */
    const instanced = (geometry, material, matrices, atDesks = null) => {
        let drawn = geometry;

        if (atDesks !== null) {
            drawn = new BufferGeometry();
            drawn.setIndex(geometry.index);

            for (const [name, attribute] of Object.entries(geometry.attributes)) {
                drawn.setAttribute(name, attribute);
            }

            drawn.setAttribute('deskLight', lightAttribute(atDesks.map((p) => lightOf(p.lighting, p.art_fade))));
            views.push(drawn);
        }

        const mesh = new InstancedMesh(drawn, material, matrices.length);

        if (atDesks !== null) {
            lit.push({ mesh, desks: atDesks.map((p) => p.desk) });
        }

        matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
        meshes.push(mesh);

        return mesh;
    };

    /** Each swimmer at `t` (ms): every placement's matrix times the swimmer's pose — before every frame (`place()`). */
    const swim = (t) => {
        const pose = new Matrix4();

        for (const s of swimming) {
            const { dx, yaw } = swimPose(s.swim, t);
            const [x, y, z] = s.swim.centre;

            pose.makeRotationY(yaw).setPosition(x + dx, y, z);
            s.matrices.forEach((m, i) => s.mesh.setMatrixAt(i, new Matrix4().multiplyMatrices(m, pose)));
            s.mesh.instanceMatrix.needsUpdate = true;
            // the culling sphere follows the swimmer, so one swimming out past its rest is never culled at the view's edge
            s.mesh.computeBoundingSphere();
        }
    };

    /**
     * The model each placement of a kind is fitted from, with the placements it serves: the kind's own, or — the side
     * table's couch — the model lengthened to each couch's length at its scale (`h` over the model's height), one shape a
     * length, made the first time that length is stood. A row of interns has few lengths, so few are ever kept.
     */
    const shapesOf = (kind, model, placements) => {
        if (kind !== 'sideTable') {
            return [[model, placements]];
        }

        const size = model.box.getSize(new Vector3());
        const lengths = new Map();

        for (const q of placements) {
            const stretch = q.w / (q.h / size.y) - size.x;
            const key = stretch.toFixed(6);

            lengths.set(key, { stretch, same: [...(lengths.get(key)?.same ?? []), q] });
        }

        return [...lengths].map(([key, { stretch, same }]) => {
            if (!couches.has(key)) {
                couches.set(key, lengthened(model, stretch));
            }

            return [couches.get(key), same];
        });
    };

    const clear = () => {
        for (const mesh of meshes) {
            group.remove(mesh);
            mesh.dispose();
        }

        for (const geometry of built) {
            geometry.dispose();
        }

        // a view's dispose releases its attributes' buffers as well; the next draw of a kit geometry uploads them again
        for (const view of views) {
            view.dispose();
        }

        meshes = [];
        built = [];
        views = [];
        lit = [];
        swimming = [];
        footprints = [];
    };

    /**
     * A first-party part list over `placements`: one merged geometry per distinct inputs (`inputsOf()` — the drawn size,
     * and a side door's facing and flag), its parts already in units, stood by `placedParts()` — `partsOf(inputs)` the
     * list, or `null` for none. A standing piece's (`kind`) footprint is its merged geometry's plan through that same
     * matrix; a dressing has none.
     */
    const firstParty = (placements, partsOf, detail, kind = null) => {
        const shapes = new Map();

        for (const p of placements) {
            const key = JSON.stringify(inputsOf(p));

            shapes.set(key, [...(shapes.get(key) ?? []), p]);
        }

        for (const same of shapes.values()) {
            const parts = partsOf(inputsOf(same[0]));

            if (parts !== null) {
                const drawn = partsByDraw(parts, reduce);
                const geometry = mergedParts(drawn.solid, detail);
                const pane = drawn.glass.length === 0 ? null : mergedParts(drawn.glass, detail);
                const fish = drawn.swimmers.map((s) => mergedParts(s.parts, detail));
                // the piece stands by the box of every part, drawn where the part list puts it, however it is drawn
                const box = new Box3();

                for (const g of [geometry, pane, ...fish].filter((x) => x !== null)) {
                    g.computeBoundingBox();
                    box.union(g.boundingBox);
                    built.push(g);
                }

                const matrices = same.map((p) => placedParts(box, p));

                if (kind !== null) {
                    footprints.push(...same.map((p, i) => footprintOf(kind, box, matrices[i], p)));
                }

                instanced(geometry, vertexColoured, matrices);

                drawn.swimmers.forEach((s, i) => {
                    // a swimmer's geometry about its own centre, which its pose turns it about
                    fish[i].translate(...s.swim.centre.map((v) => -v));
                    swimming.push({ mesh: instanced(fish[i], vertexColoured, matrices), swim: s.swim, matrices });
                });

                if (pane !== null) {
                    instanced(pane, kind === null ? seeThrough : paneOf(kind), matrices);
                }
            }
        }
    };

    /**
     * A plain box in the placeholder's trim at each placement of `waiting` (`[kind, placement]`), as big as the piece's
     * drawing, until its kit file answers or the scene draws it as failed: one instanced mesh for those at desks (lit as
     * their desks are) and one for the rest, so the room never shows bare floor where its furniture will stand.
     */
    const standIns = (waiting) => {
        for (const atDesks of [true, false]) {
            const these = waiting.filter(([, p]) => (p.desk !== undefined) === atDesks);

            if (these.length > 0) {
                const matrices = these.map(([, p]) => fitted(SLAB_BOX, p));

                instanced(slabGeometry, atDesks ? placeholder : standIn, matrices, atDesks ? these.map(([, p]) => p) : null);
                footprints.push(...these.map(([kind, p], i) => footprintOf(kind, SLAB_BOX, matrices[i], p)));
            }
        }
    };

    /** A kind's `model` — a file's or a built one — at each of its `placements`: an instanced mesh a primitive. */
    const standModel = (kind, model, placements) => {
        // a kind is placed at desks or never (`placementsOf()`), so its first placement says which
        const atDesks = placements[0].desk !== undefined;

        for (const [shape, same] of shapesOf(kind, model, placements)) {
            const matrices = same.map((q) => fitted(shape.box, q));

            for (const p of shape.primitives) {
                instanced(p.geometry, materialOf(kind, p.material, atDesks), matrices, atDesks ? same : null);
            }

            footprints.push(...same.map((q, i) => footprintOf(kind, shape.box, matrices[i], q)));
        }
    };

    const stand = (world) => {
        const placed = placementsOf(world, map.DRESSED, dressing3d, chairs);
        const signature = `${models.size}|${failures.size}|${JSON.stringify([...placed])}`;

        if (signature === stood) {
            return;
        }

        stood = signature;
        clear();
        /** each placement of a kind with no model to draw, its file not answered yet or failed: `[kind, placement]` */
        const waiting = [];

        for (const [kind, placements] of placed) {
            const file = map.FILES[kind];

            if (kind === 'placeholder') {
                const matrices = placements.map((p) => fitted(SLAB_BOX, p));

                instanced(slabGeometry, placeholder, matrices, placements);
                footprints.push(...placements.map((p, i) => footprintOf(kind, SLAB_BOX, matrices[i], p)));
            } else if (file !== undefined) {
                request(file);
                const model = models.get(file);

                if (model === undefined) {
                    waiting.push(...placements.map((p) => [kind, p]));

                    if (failures.has(file)) {
                        report(world, kind, placements);
                    }
                } else {
                    standModel(kind, model, placements);
                }
            } else if (map.BUILT.includes(kind)) {
                standModel(kind, houseModel(kind), placements);
            } else if (map.PIECE3D.includes(kind) && piece3d !== null) {
                firstParty(placements, (size) => piece3d(kind, size), DETAIL.seat, kind);
            } else if (dressings.has(kind)) {
                // What a theme stands on a kit piece: small things, drawn at an intern's facets.
                firstParty(placements, (size) => dressing3d(dressings.get(kind), size)?.parts ?? null, DETAIL.chibi);
            } else {
                waiting.push(...placements.map((p) => [kind, p]));
                report(world, kind, placements);
            }
        }

        standIns(waiting);
    };

    return {
        /**
         * Stand the world's furniture, replacing the last; a kit file not yet answered is requested, its pieces boxes until
         * it does. `seated` maps a desk's key to its chair fitted round the body drawn on it (`placementsOf()`'s `chairs`).
         */
        rebuild(world, seated = new Map()) {
            last = world;
            chairs = seated;
            stand(world);
        },

        /**
         * Every swimmer at `now` (ms, `performance.now()`, the floor's clock — a repaint does not restart a swim): whether
         * anything moved, so the frame loop steps while a swimmer is drawn and rests when none is.
         */
        place(now) {
            swim(now);

            return swimming.length > 0;
        },

        /** Where each swimmer's first placement stands now, `[x, y, z]` in world units — the browser leg's read of the fish. */
        swimmers: () => swimming.map((s) => {
            const m = new Matrix4();

            s.mesh.getMatrixAt(0, m);

            return new Vector3().setFromMatrixPosition(m).toArray();
        }),

        /** What the last stand covers of the floor, a footprint a placement drawn (a dressing's none). */
        footprints: () => footprints,

        /**
         * How many placements the world stands on the floor — at `y` 0 and not set into a wall, a dressing not one —
         * whether drawn yet or not: the population the browser leg holds the ground shade's furniture rects to.
         */
        standing: () => (last === null ? 0 : [...placementsOf(last, map.DRESSED, dressing3d, chairs)].filter(([kind]) => !dressings.has(kind))
            .flatMap(([, placements]) => placements).filter(standsOnFloor).length),

        /**
         * Each instance the last stand lit as its desk, `{ desk, light }` — `light` the `[fade, saturation]` its mesh's
         * `deskLight` attribute holds for it, what the shader draws it with: the browser leg's read of a dimmed desk.
         */
        lit: () => lit.flatMap(({ mesh, desks }) => {
            const a = mesh.geometry.getAttribute('deskLight');

            return desks.map((desk, i) => ({ desk, light: [a.getX(i), a.getY(i)] }));
        }),

        /**
         * The edges as the last stand draws them: each mesh's `{ marked, inked }` — its geometry carrying an `edgeMark` a
         * vertex, its material the edges' patch — and, in the floor's `theme`, the figures every material shares
         * (`ink.js`'s `inkFigures()`).
         */
        ink: () => ({
            theme,
            meshes: meshes.map((m) => ({
                marked: m.geometry.getAttribute('edgeMark')?.count === m.geometry.getAttribute('position').count,
                inked: m.material.customProgramCacheKey().includes('|furniture-ink'),
            })),
            figures: { line: figures.inkLine.value.toArray(), rim: figures.inkRim.value.toArray(), shape: [...figures.inkShape.value] },
        }),

        /** Light every glowing material at `next` (0 to 1, `look.js`'s `glowLevel()` of the sky's phase). */
        glow(next) {
            level = next;

            for (const [material, key] of glowing) {
                shine(material, key);
            }
        },

        /** Each glowing material made so far: its `kind/material` key and its emissive, linear RGB — what it is drawn with. */
        glows: () => [...glowing].map(([material, key]) => ({ key, emissive: material.emissive.toArray() })),

        /** The kit files requested so far — each once (the browser leg's *requested once each*). */
        requested: () => [...requests],

        dispose() {
            disposed = true;
            clear();

            slabGeometry.dispose();

            for (const m of [...materials.values(), ...panes.values(), vertexColoured, seeThrough, placeholder, standIn]) {
                m.dispose();
            }

            releaseModels();
        },
    };
}

