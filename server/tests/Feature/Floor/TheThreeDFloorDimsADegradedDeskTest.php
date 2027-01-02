<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor dims a degraded desk as the 2-D floor does** — `docs/design/FLOOR.md` § 7.3's treatment column,
 * `docs/design/plan-13033-stage2-3d-floor.md` § 7 (card#13527) — **and fades a lagging desk's art under it** (`FLOOR.md` § 7.4,
 * the plan's § 17). `desk-light-probe.mjs` reads `desk/desk-poses.js`'s
 * `LIGHTING`, the 2-D painter's `lighting-*` classes, `floor3d/desk-light.js`'s shader patches and the furniture
 * `floor3d/furniture.js` stands over the floor screen's own scenes of the shipped default, each desk given every
 * lighting in turn and every second one the layout's fold-lag fade, and counts each desk's lit instances against the files and models of the pieces placed at it.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page draws a degraded desk's furniture, screen and bodies under its
 * lighting, and follows the feed when the lighting changes, is `tools/design/floor3d.browser.mjs`'s `lighting` row, and a
 * lagging desk's its `lag` row; how it looks is an eye's.
 */
class TheThreeDFloorDimsADegradedDeskTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-light-probe.mjs';

    public function test_green_both_floors_draw_each_lighting_from_one_table_and_every_desk_piece_carries_its_desks(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
