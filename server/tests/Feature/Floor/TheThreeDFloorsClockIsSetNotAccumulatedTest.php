<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **AT-D3-38's clock** — `docs/design/plan-13033-stage2-3d-floor.md` § 3.5 and § 8 item 2 (card#13033 stage 2 slice 5),
 * `docs/design/FLOOR.md` § 6.3's timer bullet: the 3-D floor's clock (`floor3d/clip-clock.js`) names, for every held row
 * the 3-D floor steps, the loop frame the arithmetic names at an instant — `⌊T ÷ frame_interval_ms⌋` plus the key's own
 * loop offset — with its clip's pose — a working desk's its work act's (FLOOR.md § 6.9) — its blink and its marks' pulse; two keys in one state step apart; a held rendering
 * without motion is its still at every instant and asks for no step; a walker steps its walk clip only on a `walk`
 * leg, acts out its break's coffee or donut on a `stand` at a snack table (FLOOR.md § 6.6 item 4, the `snack` leg), and
 * stands on every other leg (a `stand` at a door or a call button, a cab, an `inside` wait, a `seat`), after its walk has
 * ended, and on every leg under reduced motion. `clip-clock-probe.mjs` drives it over the
 * shipped character tree and the animation set's own renderings.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the renderer SETS what this answers on every frame from the paint's
 * instant — and that a long task between frames moves nothing — is the browser leg's `clips` row
 * (`tools/design/floor3d.browser.mjs`), which reads the pose a page drew against the time it drew it at.
 */
class TheThreeDFloorsClockIsSetNotAccumulatedTest extends TestCase
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/wire')
            ?: $this->fail('server/public/js/wire does not exist — the module this suite tests is not there');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/clip-clock-probe.mjs';
    }

    public function test_green_every_held_form_is_the_frame_its_time_and_offset_name(): void
    {
        $out = $this->probe([]);

        $this->assertSame([], array_merge(...array_values($out['legs'])));
        $this->assertGreaterThan(0, $out['printed']['reads'], 'the probe read no form');
    }

    public function test_red_a_body_that_does_not_act_out_its_desks_act(): void
    {
        foreach ([
            'every act typed' => [['../floor3d/clip-clock.js', '{ ...form, clip: PICTURE_OF_ACT[act].clip }', "{ ...form, clip: 'work' }"], 'pose', 'A3 read'],
            'a reader typing' => [['../desk/work-act.js', "read: reading('read'),", "read: reading('work'),"], 'pose', 'A3 read'],
            'a question asked while typing' => [['../desk/work-act.js', "'asking', 'present'),", "'asking', 'work'),"], 'still', 'A3 question'],
        ] as $name => [$plant, $leg, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->probe([], $this->mutatedModules($plant))['legs'][$leg]), $name);
        }
    }
}
