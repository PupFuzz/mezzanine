<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **The 3-D floor's view limits, its near plane, the eye held in the office, its cut-away and its keys** —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 8 item 3, over `floor3d/view-limits.js` (`view-limits-probe.mjs`, which
 * drives its confinement through the vendored `OrbitControls` and the keys' acts) and `floor3d/camera-acts.js` through
 * the house keys wire (`camera-acts-probe.mjs`). The figures are `docs/design/FLOOR.md` § 12's *Floor 3-D camera* and
 * *Floor 3-D cut-away* rows; the keyboard map is the plan's § 12 item 3.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a camera on a page. The pointer's own events, the wheel at the dolly limit and the
 * renderer's frame calling the clamp are `tools/design/floor3d.browser.mjs`'s `camera` row (plan § 10's residual risks);
 * here a drag, a turn and the wheel are the library's public `pan()`, `rotateLeft()` and `dolly…()`.
 */
class TheThreeDFloorsCameraStaysAboveTheFloorTest extends TestCase
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/wire')
            ?: $this->fail('server/public/js/wire does not exist — the module this suite tests is not there');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/view-limits-probe.mjs';
    }

    public function test_green_the_limits_keep_the_camera_above_the_floor_and_in_the_office_and_the_cutaway_names_what_it_meets(): void
    {
        $this->assertSame([], $this->defects($this->probe([])));
    }

    public function test_green_each_key_reaches_the_controls_call_the_map_names(): void
    {
        $this->assertSame([], $this->defects($this->probe([], null, __DIR__.'/camera-acts-probe.mjs')));
    }

    /**
     * @param  array{legs: array<string, list<string>>}  $out
     * @return list<string>
     */
    private function defects(array $out): array
    {
        return array_merge(...array_values($out['legs']));
    }
}
