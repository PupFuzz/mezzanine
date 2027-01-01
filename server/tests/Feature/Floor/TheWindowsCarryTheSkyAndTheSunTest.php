<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **At night the floor's windows show stars and one moon, each window its own stars; by day each throws a faint patch of
 * sunlight that lies on the floor, over the desks' rugs and under everything standing on them, and stops at a wall** — on both floors, by the
 * windows' own phase, and still. `FLOOR.md` § 10.4's sky bullet, § 10.6 item 3, § 12's *Window stars*, *Floor sunlight*
 * and *Floor 3-D sunlight* rows. `window-light-probe.mjs` reads the client's modules under node, over laid-out floors
 * and over the floor screen's own scenes of the shipped default.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. How the sky and the sunlight look is an eye's.
 */
class TheWindowsCarryTheSkyAndTheSunTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/window-light-probe.mjs';

    public function test_green_the_windows_show_the_night_and_let_in_the_day(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, ['scene_default']);
    }
}
