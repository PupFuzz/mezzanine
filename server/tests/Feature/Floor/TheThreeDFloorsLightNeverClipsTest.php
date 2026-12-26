<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's light never clips, its ramp parts a top from a front from a side, its ground shade covers the
 * walls once, the room stands on a slab whose drop darkens the backdrop round it, every wall wears its cap, skirting
 * and rail as it stands or lowers, and a walker's shade follows its body** — `docs/design/plan-13033-stage2-3d-floor.md`
 * § 14.5 checks 1, 2 and 5, § 14.7's check, § 14.8's and § 14.10's (card#13033, card#13522, card#13523, card#13526),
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

    private const PROBE = __DIR__.'/look-probe.mjs';

    public function test_green_no_face_clips_three_faces_part_and_every_wall_cell_is_in_one_run(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
