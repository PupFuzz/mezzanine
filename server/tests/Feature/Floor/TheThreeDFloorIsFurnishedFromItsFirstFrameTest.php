<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's room is furnished from its first frame** — `floor3d/furniture.js` stands a stand-in box at every kit
 * placement before its file answers, so the characters (drawn at once, from code) never stand on bare floor while the
 * models load, and the box gives way to the model when it does (`docs/design/plan-13033-stage2-3d-floor.md` § 6).
 * `furniture-first-probe.mjs` stands the furniture under node over the floor screen's own scenes of the shipped
 * default, once with a fetch that never answers and once with the kit's files.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a page's load order. That the page draws no body before the furniture stands, with the
 * kit's kind map or its files late, is `tools/design/floor3d.browser.mjs`'s `furnished` row; how the boxes look is an
 * eye's.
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
     * ⛔ THE REDS — the stand-ins dropped (the defect this test was written against), and a stand-in left once its model
     * has answered, each seen red on its leg.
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
