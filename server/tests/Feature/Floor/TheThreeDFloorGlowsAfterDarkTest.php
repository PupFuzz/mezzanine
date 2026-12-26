<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **After dark the 3-D floor's lamps glow, its tank's water is lit and each lit screen and desk lamp throws a glow on its
 * desk's top — as brightly as the sky's phase is dark, and under its desk's treatment** —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 14.11 (card#13525), `FLOOR.md` § 12's *Floor 3-D night glow* row.
 * `glow-probe.mjs` reads `floor3d/look.js` and `floor3d/shade-rects.js` under node, and over the floor screen's own scenes
 * of the shipped default stands the furniture through `floor3d/furniture.js` and reads what it lights.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page draws the glows at the phase's level is
 * `tools/design/floor3d.browser.mjs`'s `look` row; how the floor looks is an eye's.
 */
class TheThreeDFloorGlowsAfterDarkTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/glow-probe.mjs';

    public function test_green_the_glows_follow_the_phase_and_their_desks(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
