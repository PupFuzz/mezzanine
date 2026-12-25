<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's room is furnished from its first frame** — `floor3d/furniture.js` stands a box at every kit placement
 * until its file answers, then the model (plan-13033 § 6); art that cannot be drawn, the furniture's or the room's
 * (`floor3d/room-paint.js`), is reported as `FLOOR.md` § 9 F14's; and a set disposed of stays gone when its files answer
 * late. `furniture-first-probe.mjs` reads them over the floor screen's scenes. The page's load order is
 * `tools/design/floor3d.browser.mjs`'s `furnished` row, not this test.
 */
class TheThreeDFloorIsFurnishedFromItsFirstFrameTest extends TestCase
{
    use HoldsASceneProbeToItsPlants;

    protected const PROBE = 'furniture-first-probe.mjs';

    public function test_green_every_kit_piece_stands_until_its_file_answers_and_failed_art_is_reported(): void
    {
        $this->assertProbeGreen();
    }

    /**
     * The stand-ins dropped, a stand-in left once its model answered, a failure left unreported and a disposed set stood
     * again or left unreleased, each red on its leg.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}> [file, anchor, replacement, leg]
     */
    public static function plants(): array
    {
        $furniture = '../floor3d/furniture.js';
        $room = '../floor3d/room-paint.js';

        return [
            'a waiting kit piece drawn as nothing' => [$furniture,
                '        standIns(waiting);', '', 'waiting'],
            'a loaded kit piece still drawn as its stand-in' => [$furniture,
                'if (model === undefined) {', 'if (model === undefined || true) {', 'answered'],
            'a kit file that failed left unreported' => [$furniture,
                'if (failures.has(file)) {', 'if (false) {', 'failed'],
            'an HTTP error read as the file' => [$furniture,
                'if (!response.ok) {', 'if (false) {', 'failed'],
            'a kind map that did not load left unanswered' => [$furniture,
                'import(KIT_MAP).catch(() => NO_KIT)', 'import(KIT_MAP)', 'failed'],
            'a failure reported again on the next paint' => [$furniture,
                '.filter((id) => !reported.has(id))', '', 'failed'],
            'a disposed set stood again by a late file' => [$furniture,
                '            disposed = true;', '', 'disposed'],
            'a late file\'s geometries never released' => [$furniture,
                "                    if (disposed) {\n                        releaseModels();", '                    if (disposed) {', 'disposed'],
            'a room picture that failed left unreported' => [$room,
                'failed([asset]);', '', 'room'],
        ];
    }
}
