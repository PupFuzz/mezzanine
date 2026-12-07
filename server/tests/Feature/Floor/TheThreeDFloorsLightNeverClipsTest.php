<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **The 3-D floor's light never clips, its ramp parts a top from a front from a side, its ground shade covers the
 * walls once, the room stands on a slab whose drop darkens the backdrop round it, every wall wears its cap, skirting
 * and rail as it stands or lowers, and a walker's shade follows its body** — `docs/design/plan-13033-stage2-3d-floor.md`
 * § 14.5 checks 1, 2 and 5, § 14.7's check, § 14.8's and § 14.9's (card#13033, card#13522, card#13523, card#13526),
 * `FLOOR.md` § 12's *Floor 3-D light*, *Floor 3-D ramp*, *Floor 3-D ground shade*, *Floor 3-D backdrop* and *Floor 3-D
 * wall dress* rows. `look-probe.mjs` reads `floor3d/look.js` and `floor3d/shade-rects.js` under node, builds
 * `floor3d/ground-shade.js`'s decal there to follow two walkers, and reads the wall runs and the slab over the floor
 * screen's own scenes of the shipped default — where it also stands the furniture through
 * `floor3d/furniture.js` and holds each shade, and each lamp's pool, under the body rule W stood (§ 15.3).
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page lights the scene with these figures and draws the shade over its
 * whole population is `tools/design/floor3d.browser.mjs`'s `look` row; that ONE ramp is built is
 * `Floor3dPageWiringTest`'s; how the floor looks is an eye's.
 */
class TheThreeDFloorsLightNeverClipsTest extends TestCase
{
    use DrivesTheScene;

    private const RUNS = ['scene_default'];

    public function test_green_no_face_clips_three_faces_part_and_every_wall_cell_is_in_one_run(): void
    {
        $answer = $this->sceneProbe(__DIR__.'/look-probe.mjs', self::RUNS);

        $this->assertSame([], array_merge(...array_values($answer['legs'])), json_encode($answer['printed']));
    }

    /**
     * ⛔ THE REDS — each plant seen red on the leg that names it. The `band` leg's red is the probe's own control: the scenes
     * are drawn before a plant could reach them, so it plants a wall cell along the band in a copy of each scene itself.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    public static function plants(): array
    {
        $look = '../floor3d/look.js';

        return [
            'the old rig\'s intensities, 2.2 and 1.7 (an up-facing face at 1.24)' => [$look,
                "intensity: 1.1 }),\n    /** The hemisphere light: its intensity and its ground colour, every phase. */\n    hemi: freeze({ intensity: 2.04,",
                "intensity: 2.2 }),\n    /** The hemisphere light: its intensity and its ground colour, every phase. */\n    hemi: freeze({ intensity: 1.7,", 'clip'],
            'the old sun direction, (-4, 8, 6) (a top and a front on one value)' => [$look,
                'direction: freeze([-0.24, 0.8, 0.55])', 'direction: freeze([-4, 8, 6])', 'ramp'],
            'the runs never joined (a run a cell)' => ['../floor3d/shade-rects.js',
                'if (last !== undefined && last.line === line && near(last.end, b[along])) {', 'if (false) {', 'runs'],
            'the pool round a kind the kit map does not stand the floor lamp for' => [$look,
                "pool: freeze({ kind: 'floor-lamp',", "pool: freeze({ kind: 'lamp',", 'pool'],
            'a piece\'s shade centred on its placement\'s `at`, not under its body (rule W\'s back face on the wall)' => ['../floor3d/furniture.js',
                'const centre = new Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2).applyMatrix4(m);',
                'const centre = new Vector3(p.at.x, 0, p.at.z);', 'furniture'],
            'a turned body\'s shade at its unshrunk size (the side-wall plant and armchair shaded past their rects)' => ['../floor3d/furniture.js',
                'const k = inside(plan, w, deep * size.z);', 'const k = 1;', 'furniture'],
            'a lamp\'s pool round its placement\'s `at`, not its body' => ['../floor3d/shade-rects.js',
                'for (const f of footprints.filter((p) => p.kind === S.pool.kind)) {', 'for (const f of world.pieces.filter((p) => p.kind === S.pool.kind)) {', 'furniture'],
            'the slab\'s drop in the floor\'s plum (lighter than the backdrop it lies on)' => [$look,
                "drop: freeze({ colour: '#05060b',", "drop: freeze({ colour: '#3d2b3c',", 'slab'],
            'the slab\'s drop no larger than a point (nothing past the slab\'s edges)' => ['../floor3d/shade-rects.js',
                'hw: slab.w / 2, hd: slab.d / 2,', 'hw: 0, hd: 0,', 'slab'],
            'the slab off the floor\'s slab (as wide as a plane, not the extent)' => [$look,
                'const { x, z, w, d } = world.slab.box;', 'const { x, z, w, d } = { ...world.slab.box, w: world.planes[0].w / 2 };', 'slab'],
            'the rail kept on a wall the cut-away lowered (floating over its foot strip)' => [$look,
                'rail: box.y > rail.y ? null : grown(rail.proud, rail.y, Math.min(rail.y + rail.h, under)),',
                'rail: box.y > rail.y ? null : grown(rail.proud, rail.y, rail.y + rail.h),', 'trim'],
            'the cap left at the wall\'s full height (over a lowered wall\'s foot strip)' => [$look,
                'const top = box.y + h;', 'const top = box.y + box.h;', 'trim'],
            'the skirting flush with the wall (sharing its faces\' planes)' => [$look,
                'skirting: freeze({ h: 0.08, proud: 0.008 }),', 'skirting: freeze({ h: 0.08, proud: 0 }),', 'trim'],
            'the cap in the wall\'s own colour' => [$look,
                'cap: palette.view.partition_cap,', 'cap: palette.view.partition,', 'trim'],
            'no shade laid for a walker (the still bodies\' alone)' => ['../floor3d/shade-rects.js',
                'for (const { key, h } of walking) {', 'for (const { key, h } of []) {', 'walker'],
            'a walker\'s shade left where it was first laid' => ['../floor3d/ground-shade.js',
                "                    slot.set(next);\n", '', 'walker'],
            'a walker\'s shade drawn while its body is not' => ['../floor3d/ground-shade.js',
                'at.copy(HIDDEN);', 'at.identity();', 'walker'],
            'every instance uploaded on a walker\'s move, not the walkers\' run' => ['../floor3d/ground-shade.js',
                "                mesh.instanceMatrix.addUpdateRange(16 * walkers[0].i, 16 * walkers.length);\n", '', 'walker'],
        ];
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $this->assertPlantRedsLeg(__DIR__.'/look-probe.mjs', self::RUNS, [$file, $anchor, $replacement], $leg);
    }
}
