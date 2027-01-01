<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A lost and restored WebGL context leaves the 3-D floor's camera where the viewer had it** — `floor3d/floor-paint.js`
 * takes no stage size while the context is lost, when the page has withdrawn the stage to a line
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 7), and it takes its entry pose off a size the page reported, never off a
 * stage not yet measured (§ 3.6). A stage resized fits the floor again while the viewer has not moved the view, and leaves
 * a view they have (`FLOOR.md` § 4.5). `context-restore-probe.mjs` drives the renderer through both over the floor screen's
 * scene and reads the camera each frame is drawn with; its header names what it does not see.
 */
class TheThreeDFloorKeepsItsCameraAcrossAContextLossTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/context-restore-probe.mjs';

    public function test_green_the_camera_is_kept_across_the_loss_and_the_stage_followed_after_it(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }

    /** Each way a resize could go wrong, planted in the renderer: the leg that reds, and what it says. */
    public function test_red_a_resize_that_refits_a_moved_view_or_leaves_an_unmoved_one(): void
    {
        $scenes = ['scenes' => $this->lastDrawnScenes(['scene_default'])];

        foreach ([
            'nothing fitted again' => ['        reLimit(fitted);', '        reLimit(false);', 'followed', 'as it opened'],
            'every view fitted again' => ['        reLimit(fitted);', '        reLimit(true);', 'moved', "a key's turn"],
            'a press alone taken for a move' => ['        steering = true;', '        steering = true; fitted = false;', 'followed', 'after a press that moved nothing'],
            'a coast past Fit taken for a move' => ['        fitted = fitted && !steering;', '        fitted = false;', 'followed', 'after Fit with a turn still coasting'],
            'Fit not putting the view back at the fit' => ["        acts.fit();\n        fitted = true;", '        acts.fit();', 'followed', 'after Fit'],
            "the pointer's moves not heard" => ['        fitted = fitted && !steering;', '', 'moved', 'a drag'],
            'the keys, the rise, a desk and a focus not heard' => ["        led = byFocus;\n        fitted = false;", '        led = byFocus;', 'moved', 'an Alt + drag'],
        ] as $plant => [$from, $to, $leg, $says]) {
            $dir = $this->mutatedModules(['../floor3d/floor-paint.js', $from, $to]);

            $this->assertStringContainsString("] {$says}, ", implode("\n", $this->probe($scenes, $dir, self::PROBE)['legs'][$leg]), $plant);
        }
    }
}
