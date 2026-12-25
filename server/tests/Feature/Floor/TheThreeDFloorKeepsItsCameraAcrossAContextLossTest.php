<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A lost and restored WebGL context leaves the 3-D floor's camera where the viewer had it** — `floor3d/floor-paint.js`
 * takes no stage size while the context is lost, when the page has withdrawn the stage to a line
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 7), and it takes its entry pose off a size the page reported, never off a
 * stage not yet measured (§ 3.6). `context-restore-probe.mjs` drives the renderer through both over the floor screen's
 * scene and reads the camera each frame is drawn with; its header names what it does not see.
 */
class TheThreeDFloorKeepsItsCameraAcrossAContextLossTest extends TestCase
{
    use HoldsASceneProbeToItsPlants;

    protected const PROBE = 'context-restore-probe.mjs';

    public function test_green_the_camera_is_kept_across_the_loss_and_the_stage_followed_after_it(): void
    {
        $this->assertProbeGreen();
    }

    /** @return array<string, array{0: string, 1: string, 2: string, 3: string}> [file, anchor, replacement, leg] */
    public static function plants(): array
    {
        $paint = '../floor3d/floor-paint.js';

        return [
            'the withdrawn stage\'s line taken as the stage' => [$paint,
                "        if (!alive) {\n            return;\n        }\n\n        surface = s;", '        surface = s;', 'kept'],
            'the restored context left reading as lost' => [$paint,
                "        alive = true;\n        scene.traverse", '        scene.traverse', 'resized'],
            'the entry taken before the stage is measured' => [$paint,
                'let surface = { width: 0, height: 0 };', 'let surface = { width: 1, height: 1 };', 'unsized'],
            'the entry taken again on every report of the stage' => [$paint,
                'const fresh = view === null;', 'const fresh = true;', 'unsized'],
        ];
    }
}
