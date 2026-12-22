<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's room is furnished from its first frame** — `floor3d/furniture.js` stands a box at every kit placement
 * until its file answers, then the model (plan-13033 § 6). `furniture-first-probe.mjs` reads it over the floor screen's
 * scenes. The page's load order is `tools/design/floor3d.browser.mjs`'s `furnished` row, not this test.
 */
class TheThreeDFloorIsFurnishedFromItsFirstFrameTest extends TestCase
{
    use HoldsASceneProbeToItsPlants;

    protected const PROBE = 'furniture-first-probe.mjs';

    public function test_green_every_kit_piece_stands_before_its_file_answers_and_gives_way_after(): void
    {
        $this->assertProbeGreen();
    }

    /**
     * The stand-ins dropped, and a stand-in left once its model answered, each red on its leg.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}> [file, anchor, replacement, leg]
     */
    public static function plants(): array
    {
        $furniture = '../floor3d/furniture.js';

        return [
            'a waiting kit piece drawn as nothing' => [$furniture,
                '        standIns(waiting);', '', 'waiting'],
            'a loaded kit piece still drawn as its stand-in' => [$furniture,
                'if (model === undefined) {', 'if (model === undefined || true) {', 'answered'],
        ];
    }
}
