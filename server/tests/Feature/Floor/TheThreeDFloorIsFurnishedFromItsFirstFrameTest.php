<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's room is furnished from its first frame** — `floor3d/furniture.js` stands a box at every kit placement
 * until its file answers, then the model (plan-13033 § 6), and a built piece as its model at once; art that cannot be drawn, the furniture's or the room's
 * (`floor3d/room-paint.js`), is reported as `FLOOR.md` § 9 F14's; and a set disposed of stays gone when its files answer
 * late. `furniture-first-probe.mjs` reads them over the floor screen's scenes. The page's load order is
 * `tools/design/floor3d.browser.mjs`'s `furnished` row, not this test.
 */
class TheThreeDFloorIsFurnishedFromItsFirstFrameTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/furniture-first-probe.mjs';

    public function test_green_every_kit_piece_stands_until_its_file_answers_and_failed_art_is_reported(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
