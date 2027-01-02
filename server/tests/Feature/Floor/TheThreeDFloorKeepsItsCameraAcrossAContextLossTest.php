<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A lost and restored WebGL context leaves the 3-D floor's camera where the viewer had it** — `floor3d/floor-paint.js`
 * takes no stage size while the context is lost, when the page has withdrawn the stage to a line
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 7), and it takes its entry pose off a size the page reported, never off a
 * stage not yet measured (§ 3.6). A stage resized, or a floor that changes its own size, is fitted again while the viewer
 * has not moved the view, and leaves a view they have; *Fit the floor* and a desk brought into view end a glide (`FLOOR.md` § 4.5).
 * `context-restore-probe.mjs` drives the renderer through each over the floor screen's scene and reads the camera each frame is drawn with; its header names what it does not see.
 */
class TheThreeDFloorKeepsItsCameraAcrossAContextLossTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/context-restore-probe.mjs';

    public function test_green_the_camera_is_kept_across_the_loss_and_the_stage_followed_after_it(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }

    /** Each way a fit could go wrong, planted in the modules that decide it: the leg that reds, and every case it names. */
    public function test_red_a_fit_taken_from_an_unmoved_view_or_forced_on_a_moved_one(): void
    {
        $scenes = ['scenes' => $this->lastDrawnScenes(['scene_default'])];
        $paint = '../floor3d/floor-paint.js';
        $resized = "        reLimit(fitted);\n        wake();";
        $grown = '                        reLimit(fitted);';
        $heard = '        fitted = fitted && (!steering || tapping());';

        foreach ([
            'nothing fitted again on a resize' => [$paint, $resized, "        reLimit(false);\n        wake();", 'followed', ['as it opened']],
            'every view fitted again on a resize' => [$paint, $resized, "        reLimit(true);\n        wake();", 'moved', ["a key's turn"]],
            'nothing fitted again as the floor grows' => [$paint, $grown, '                        reLimit(false);', 'grown', ['as it opened', 'after a click that slipped']],
            'every view fitted again as the floor grows' => [$paint, $grown, '                        reLimit(true);', 'grown', ['after a drag']],
            'a press alone taken for a move' => [$paint, '        steering = true;', '        steering = true; fitted = false;', 'followed', ['after a press that moved nothing']],
            'a slip taken for a move' => [$paint, $heard, '        fitted = fitted && !steering;', 'followed', ['after a click that slipped', 'after a tap that slipped and glided on']],
            'a glide taken for a move' => [$paint, $heard, '        fitted = fitted && steering && tapping();', 'followed', ['after a tap that slipped and glided on']],
            'Fit not putting the view back at the fit' => [$paint, "        acts.fit();\n        fitted = true;", '        acts.fit();', 'followed', ['after Fit']],
            'a glide going on past Fit' => ['../floor3d/camera-acts.js', "        controls.enableDamping = false;\n", '', 'glided', ['Fit pressed while a turn glided', 'Fit pressed while a walk glided']],
            'a glide going on past a desk brought into view' => ['../floor3d/camera-acts.js', "            endGlide();\n            position.set(", '            position.set(', 'brought',
                ['a card on the right, brought while a turn glided', 'no card, brought while a walk glided', "no card, brought while another desk's slide glided"]],
            "a desk slid under its card along the glide's end" => ['../floor3d/camera-acts.js', "            controls.object.updateMatrix();\n", '', 'brought', ['a card on the right, brought while a turn glided', 'a card at the foot, brought while a turn glided']],
            "the pointer's moves not heard" => [$paint, $heard, '', 'moved', ['a drag', 'a right-drag', 'a wheel', 'a touch pinch']],
            'a second finger leaving the first a tap' => ['camera-gestures.js', 'from = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;', 'from ??= { x: event.clientX, y: event.clientY };', 'moved', ['a touch pinch']],
            'a slip measured from the last step' => ['camera-gestures.js', "            end();\n        }\n", "            end();\n        } else if (from !== null) {\n            from = { x: event.clientX, y: event.clientY };\n        }\n", 'moved', ['a drag begun in steps of a slip']],
            'a tap held on past its release' => ['camera-gestures.js', "    element.addEventListener('pointerup', end);\n", '', 'moved', ['a slipped tap, then a wheel']],
            'a tap held on past its cancel' => ['camera-gestures.js', "    element.addEventListener('pointercancel', end);\n", '', 'moved', ['a touch the browser cancelled, then a wheel']],
            'the keys, the zoom buttons, the rise, a desk and a focus not heard' => [$paint, "        led = byFocus;\n        fitted = false;", '        led = byFocus;', 'moved',
                ["a key's turn", 'Page Up', 'Page Down', 'the zoom-in button', 'the zoom-out button', 'an Alt + drag', 'a desk brought into view', "a name's focus"]],
        ] as $plant => [$file, $from, $to, $leg, $named]) {
            $said = implode("\n", $this->probe($scenes, $this->mutatedModules([$file, $from, $to]), self::PROBE)['legs'][$leg]);

            foreach ($named as $case) {
                $this->assertStringContainsString("] {$case}, ", $said, $plant);
            }
        }
    }
}
