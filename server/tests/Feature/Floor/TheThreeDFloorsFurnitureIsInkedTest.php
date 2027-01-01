<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's furniture carries a thin inked edge and a soft rim, and a dimmed desk dims them** —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 14.9's checks, `FLOOR.md` § 12's *Floor 3-D furniture edge* row.
 * `ink-probe.mjs` reads `floor3d/ink.js` under node over geometries whose creases are known, compiles its patch with
 * `floor3d/desk-light.js`'s over Three's own shader source, and stands the furniture through `floor3d/furniture.js` over
 * the floor screen's own scenes of the shipped default, each mesh held to the marks of its own positions.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page stands every piece marked and inked at its own pixel ratio is
 * `tools/design/floor3d.browser.mjs`'s `ink` row; how the edges look is an eye's.
 */
class TheThreeDFloorsFurnitureIsInkedTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/ink-probe.mjs';

    public function test_green_creases_are_lines_every_piece_is_inked_and_the_desk_light_acts_after(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
