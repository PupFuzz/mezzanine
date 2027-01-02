/**
 * THE 3-D FLOOR's INSTRUMENT — what the browser leg reads of a floor as drawn (`tools/design/floor3d.browser.mjs`, through
 * `#floor3d-canvas`'s `inspect()`): the camera, the frames drawn, the walls' heights, the renderer's counters, and the
 * drawn parts' own figures. Diagnostic only: no part of the page calls it, it carries no fact and it moves nothing. Where
 * it renders (`terms`), the last render is of the whole floor, so the canvas is left as it was drawn.
 */

import { Vector3 } from '../vendor/three/three.module.js';
import { LOOK, glowLevel } from './look.js';
import { TERMS } from './terms.js';

/** § 6's figures term by term (`docs/design/plan-13033-stage2-3d-floor.md`), each off a render of that term alone. */
const termFigures = ({ renderer, scene, camera }) => {
    const terms = {};

    for (const [term, layer] of Object.entries(TERMS)) {
        camera.layers.set(layer);
        renderer.render(scene, camera);
        terms[term] = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    }

    camera.layers.enableAll();
    renderer.render(scene, camera);

    return terms;
};

/**
 * Every texture the floor holds: the room's and the screens' maps, and each creature's own (its face atlas open and shut
 * and its paint) with its skeleton's bone texture, which `body-paint.js` answers in `held`.
 */
const textureFigures = (scene, held) => {
    const textures = [...held.textures];

    scene.traverse((o) => {
        if (!held.meshes.has(o) && o.material?.map) {
            textures.push({ width: o.material.map.image.width, height: o.material.map.image.height, float: false });
        }
    });

    return textures;
};

/** The marks over the bodies as their elements stand: what each says, the levels it is lit at, and whether it shows. */
const markFigures = (markLayer) => [...markLayer.children].map((e) => ({
    key: e.dataset.key ?? null,
    kind: e.dataset.kind ?? 'thought',
    levels: [...e.children].map((c) => Number(c.dataset.level ?? -1)),
    text: e.textContent,
    shown: e.style.display !== 'none',
}));

/** The camera's pose, and the limits it is held to. */
const cameraFigures = ({ camera, controls }, view) => ({
    polar: controls.getPolarAngle(),
    azimuth: controls.getAzimuthalAngle(),
    distance: controls.getDistance(),
    limits: view === null ? null : { polar: view.polar, distance: view.distance, near: view.near, far: view.far, bound: view.bound },
    target: controls.target.toArray(),
    eye: camera.position.toArray(),
});

/** Where the elevator is drawn on the stage: the points the browser leg clicks, and the cab's room for its clip check. */
const elevatorFigures = (band, stageAt) => {
    const door = band?.elevator ?? null;
    const r = band?.cab?.room ?? null;
    const onStage = (u, v, w) => stageAt(r.x + u * r.w, r.y + v * r.h, r.z + w * r.d);
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];

    return {
        // the doorway's centre
        doorway: door === null ? null : stageAt(door.x + door.w / 2, door.y + door.h / 2, door.z),
        // each call plate's centre
        callPlates: door === null ? null : Object.fromEntries(Object.entries(band.calls).map(([k, c]) => [k, stageAt(c.x + c.w / 2, c.y + c.h / 2, c.z)])),
        // the opening's corners, and all eight of the box's
        cab: r === null ? null : { opening: corners.map(([u, v]) => onStage(u, v, 1)), box: [0, 1].flatMap((w) => corners.map(([u, v]) => onStage(u, v, w))) },
    };
};

/** Each desk's slab, seat and lighting. */
const deskFigures = (desks, stageAt) => desks.map(({ key, slab, seat_id: seat, lighting }) => ({
    key,
    back: slab.back,
    front: slab.front,
    left: slab.left,
    right: slab.right,
    seat,
    lighting,
    // a point of its top's right front quarter, clear of its monitor, its props and its sitter, on the stage — the browser
    // leg's pixel read of its lighting
    top: stageAt(slab.left + 0.8 * (slab.right - slab.left), slab.top, slab.front - 0.2 * (slab.front - slab.back)),
}));

/** How many of `footprints` each kind has: the placements of it drawn. */
const byKind = (footprints) => footprints.reduce((n, { kind }) => ({ ...n, [kind]: (n[kind] ?? 0) + 1 }), {});

/** The furniture's figures, or those of a floor with none stood. */
const furnitureFigures = (furniture) => ({
    requested: furniture?.requested() ?? [],
    placements: byKind(furniture?.footprints() ?? []),
    swimmers: furniture?.swimmers() ?? [],
    // each desk's furniture as its instances are lit (the bodies' and the screens' are `clock` and `room`)
    lit: furniture?.lit() ?? [],
    // the furniture's edges: each mesh marked and inked, and the figures its materials share
    ink: furniture?.ink() ?? null,
});

/**
 * The world's own counts the ground shade is held to: the still bodies, the walkers, the placements standing on the floor,
 * the area of the wall cells at the floor, the band, the floor lamps.
 */
const populationFigures = (world, { bodies, furniture }) => ({
    still: bodies.still().length,
    walking: bodies.walking().length,
    standing: furniture?.standing() ?? 0,
    wallArea: world.walls.filter((w) => w.box.y === 0).reduce((sum, w) => sum + w.box.w * w.box.d, 0),
    band: world.band === null ? 0 : 1,
    lamps: world.pieces.filter((p) => p.kind === LOOK.shade.pool.kind).length,
});

/** The light, the canvas, the ground shade and what glows after dark. */
const lookFigures = ({ renderer, hemi, sun }, parts, { world, phase, boards }) => ({
    phase,
    boards,
    hemi: { sky: `#${hemi.color.getHexString()}`, ground: `#${hemi.groundColor.getHexString()}`, intensity: hemi.intensity },
    sun: { colour: `#${sun.color.getHexString()}`, intensity: sun.intensity, position: sun.position.toArray() },
    toneMapping: renderer.toneMapping,
    // the canvas's clear, which lets the stage's backdrop through
    clearAlpha: renderer.getClearAlpha(),
    contextAlpha: renderer.getContext().getContextAttributes().alpha,
    pixelRatio: renderer.getPixelRatio(),
    shade: parts.shade.inspect(),
    // the level the phase lights the glow at, and each glowing material
    glow: { level: glowLevel(phase), lit: parts.furniture?.glows() ?? [] },
    population: world === null ? null : populationFigures(world, parts),
});

/**
 * @param {{renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, controls: OrbitControls,
 *          hemi: HemisphereLight, sun: DirectionalLight, markLayer: HTMLElement}} drawing what the floor is drawn with
 * @param {{bodies: object, room: object, rugs: object, shade: object, transients: object, furniture: object|null,
 *          labels: object}} parts the renderer's parts, each asked for its own figures; the furniture is `null` until it
 *        first stands
 * @param {{frames: number, paints: number, paintedAt: number|null, surface: {width: number, height: number},
 *          view: object|null, world: object|null, phase: string, boards: list<number>}} now the renderer's own values at
 *        this read; `view` and `world` are `null` until a stage is measured and a floor painted
 * @param {{terms: boolean}=} options `terms: false` leaves out § 6's figures, each of which is a render: a read
 *        cheap enough to poll
 */
export function inspectFloor(drawing, parts, now, { terms: byTerm = true } = {}) {
    const { renderer, scene, camera, markLayer } = drawing;
    const { bodies, room, rugs, transients, furniture, labels } = parts;
    const { surface, view, world } = now;
    // First, so the renderer's counters read below are the whole floor's last render.
    const terms = byTerm ? termFigures(drawing) : {};
    const held = bodies.inspect(camera, surface);
    /** Where the world point `(x, y, z)` is drawn on the stage, CSS px. */
    const stageAt = (x, y, z) => {
        const q = new Vector3(x, y, z).project(camera);

        return { x: ((q.x + 1) / 2) * surface.width, y: ((1 - q.y) / 2) * surface.height };
    };

    return {
        frames: now.frames,
        paints: now.paints,
        paintedAt: now.paintedAt,
        clock: held.clock,
        marks: markFigures(markLayer),
        ...cameraFigures(drawing, view),
        ...elevatorFigures(world?.band, stageAt),
        walls: room.heights().walls,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        memory: { ...renderer.info.memory },
        terms,
        textures: textureFigures(scene, held),
        bodies: held.bodies,
        seats: held.seats,
        interns: held.interns,
        turns: held.turns,
        desks: deskFigures(world?.desks ?? [], stageAt),
        faces: held.faces,
        room: room.inspect(),
        rugs: rugs.inspect(),
        transient: transients.inspect(),
        ...furnitureFigures(furniture),
        labels: labels.count(),
        look: lookFigures(drawing, parts, now),
    };
}
