<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * `docs/design/FLOOR.md` § 8's *Working and idle interns* on the 3-D floor: an intern whose `activity_state` is `idle` sits
 * in one still pose at every loop frame, and a working one beside it sways as it types (§ 6.2 A23, whose rendering is held
 * once for the whole side table). `intern-stillness-probe.mjs` reads the pose the 3-D bodies are set to; what it does not
 * see is in its docstring.
 */
class AnIdleInternSitsStillOnTheThreeDFloorTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/intern-stillness-probe.mjs';

    public function test_an_idle_intern_sits_still_beside_a_working_one(): void
    {
        $interns = $this->probe(['scene' => $this->sceneOf('snapshot-seated')], null, self::PROBE);
        $activities = array_column($interns, 'activity');
        sort($activities);

        $this->assertSame(['idle', 'working', 'working'], $activities, 'the desk does not seat an idle intern beside working ones');

        foreach ($interns as $intern) {
            $intern['activity'] === 'idle' ? $this->assertSitsStill($intern) : $this->assertTypes($intern);
        }
    }

    /** The side table's typing row, planted held while every intern at it is idle, moves none of them. */
    public function test_a_typing_row_held_over_idle_interns_moves_none_of_them(): void
    {
        $dir = $this->mutatedModules(['../desk/desk-render.js', "internsHeld('A23', ['working'], table,", "internsHeld('A23', ['working', 'idle'], table,"]);
        $result = $this->floorRun('intern-visit', $dir);
        $held = array_values(array_filter(array_column($this->lastScene($result, 'intern-visit')['desks'], 'interns_held')));

        $this->assertSame([['A23', true]], array_map(static fn (array $h): array => [$h['animation_id'], $h['motion']], $held),
            'the plant did not hold the typing row, moving, over the idle intern');

        $interns = $this->probe(['scene' => $this->lastScene($result, 'intern-visit')], $dir, self::PROBE);

        $this->assertSame(['idle'], array_column($interns, 'activity'), 'the desk does not seat its idle intern alone');
        $this->assertSitsStill($interns[0]);
    }

    /** @param  array{key: string, activity: string, poses: list<string>}  $intern */
    private function assertSitsStill(array $intern): void
    {
        $this->assertSame(['present'], array_values(array_unique($intern['poses'])),
            "the idle intern {$intern['key']} does not sit still: ".implode(', ', $intern['poses']));
    }

    /** @param  array{key: string, activity: string, poses: list<string>}  $intern */
    private function assertTypes(array $intern): void
    {
        $this->assertContains('sway-l', $intern['poses'], "the working intern {$intern['key']} never sways left");
        $this->assertContains('sway-r', $intern['poses'], "the working intern {$intern['key']} never sways right");
    }
}
