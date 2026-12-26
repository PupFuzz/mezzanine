<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **Every part of the 3-D floor's furniture, characters and birds wears its own colour** — each is many parts merged into
 * one geometry under one material, the colours on the vertices (`floor3d/part-geometry.js`'s `paintVertices()`).
 * `painted-parts-probe.mjs` reads them under node; its header says what it does not see.
 */
class ThePartsOfTheThreeDFloorWearTheirColoursTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/painted-parts-probe.mjs';

    public function test_green_every_merged_part_wears_its_colour(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
