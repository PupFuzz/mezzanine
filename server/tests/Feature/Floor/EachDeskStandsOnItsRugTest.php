<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **Each desk stands on one rug, the same on both floors** — `docs/design/FLOOR.md` § 10.6's rug row. `desk-rug-probe.mjs`
 * reads it off the floor screen's own scenes: the shipped default with every seat held, the same with one desk's
 * art failed, a small room whose other seats are on the overflow bench, and a floor with a mapless room.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. Whether the rug reads as a rug, and as one with the 2-D floor's in 3-D, is an eye's.
 */
class EachDeskStandsOnItsRugTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-rug-probe.mjs';

    private const RUNS = ['scene_default', 'scene_default_desk_set_fails', 'frame_one_desk', 'frame_mapless'];

    public function test_green_each_desk_stands_on_its_own_rug_on_both_floors(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, self::RUNS);
    }
}
