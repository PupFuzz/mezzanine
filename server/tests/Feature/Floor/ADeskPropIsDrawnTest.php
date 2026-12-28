<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A waiting desk's pennant, on both floors** (`docs/design/FLOOR.md` § 5.1's *the pennant*, § 6.2 A7, § 10.6's *The desk,
 * re-laid*) — read through `desk-prop-probe.mjs`, which draws the shipped picture through the shipped painter and 3-D labels.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT WAVES WITH THE RAISED HAND AND NEVER ALONE. Its two frames alternate on A7's loop while the character sits there and
 * that loop runs; on an away desk, under reduced motion, on a desk whose treatment stops its loop, and where the character
 * could not be drawn, it is its first frame throughout, on both floors.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: that the picture reads as a pennant, or where the 3-D label falls on the screen.
 */
class ADeskPropIsDrawnTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-prop-probe.mjs';

    private const WAVES = ['seated', 'no furniture'];

    private const STILL = ['away', 'reduced', 'lagged', 'no characters'];

    private const NONE = ['unconfirmed', 'working', 'stale'];

    /** @var array<string, mixed>|null the shipped tree's answer, read once */
    private static ?array $shipped = null;

    /** @return array<string, mixed> */
    private function read(?string $dir = null): array
    {
        return $dir === null ? self::$shipped ??= $this->treeProbe(self::PROBE, 'the desk prop probe') : $this->treeProbe(self::PROBE, 'the desk prop probe', dirname($dir));
    }

    /** @return list<string> every way what the floors show disagrees with the rule */
    private function drawingDefects(array $read): array
    {
        $defects = [];

        foreach (self::WAVES as $case) {
            $c = $read['cases'][$case];
            $three = array_column($c['three_d'], 'frame');

            foreach (['2-D' => $c['two_d'], '3-D' => $three] as $floor => $frames) {
                foreach (array_slice($frames, 1) as $i => $frame) {
                    if ($frame === $frames[$i] || ! in_array($frame, [0, 1], true)) {
                        $defects[] = "[{$case}] the {$floor} pennant shows ".json_encode($frames).', not its two frames in turn';

                        break;
                    }
                }
            }

            if (array_filter(array_column($c['three_d'], 'wait'), static fn ($w): bool => $w === null || $w <= 0 || $w > 250) !== [] || array_column($c['three_d'], 'wait') === []) {
                $defects[] = "[{$case}] the 3-D pennant does not ask for its next frame within a quarter of a second";
            }
        }

        foreach (self::STILL as $case) {
            $c = $read['cases'][$case];

            if (array_unique($c['two_d']) !== [0] || array_unique(array_column($c['three_d'], 'frame')) !== [0]) {
                $defects[] = "[{$case}] the pennant is not its still throughout: ".json_encode([$c['two_d'], array_column($c['three_d'], 'frame')]);
            }

            if (array_filter(array_column($c['three_d'], 'wait'), static fn ($w): bool => $w !== null) !== []) {
                $defects[] = "[{$case}] a still 3-D pennant asks for another frame";
            }
        }

        if (array_unique($read['cases']['no such body']['two_d']) !== [0]) {
            $defects[] = '[no such body] the painter waves a pennant beside a character it could not draw';
        }

        foreach (self::NONE as $case) {
            $c = $read['cases'][$case];

            if ($c['props'] !== [] || $c['two_d'][0] !== null || $c['three_d'][0]['frame'] !== null) {
                $defects[] = "[{$case}] a desk whose agent does not wait, or cannot be confirmed, stands a pennant";
            }
        }

        foreach ([...self::WAVES, ...self::STILL] as $case) {
            if ($read['cases'][$case]['three_d'][0]['hidden'] !== 'true') {
                $defects[] = "[{$case}] the 3-D pennant is in the accessibility tree";
            }
        }

        return $defects;
    }

    /** @return list<string> every element the pennant's rect meets on its own desk, an art element by the viewport it may draw in */
    private function overlapDefects(array $read): array
    {
        $defects = [];

        foreach ([...self::WAVES, ...self::STILL] as $case) {
            $elements = $read['cases'][$case]['elements'];
            $props = array_values(array_filter($elements, static fn (array $e): bool => $e['kind'] === 'prop'));
            $this->assertCount(1, $props, "[{$case}] the waiting desk stands no pennant to measure");

            foreach ($elements as $e) {
                // F14's placeholder stands in for the furniture, the pennant's own ground
                if ($e['kind'] !== 'prop' && $e['kind'] !== 'placeholder' && $this->intersect($props[0], $e['overdraw'] ?? $e)) {
                    $defects[] = "[{$case}] the pennant meets the desk's {$e['kind']}";
                }
            }
        }

        return $defects;
    }

    public function test_green_the_pennant_waves_with_the_raised_hand_and_is_still_without_it(): void
    {
        $this->assertSame([], $this->drawingDefects($this->read()));
    }

    public function test_green_the_pennant_meets_nothing_else_on_its_desk(): void
    {
        $this->assertSame([], $this->overlapDefects($this->read()));
    }

    /** § 9 F14: with no drawing loaded the desk is drawn without its pennant, on both floors, and the asset is named. */
    public function test_green_a_missing_drawing_is_reported_and_costs_the_desk_nothing_else(): void
    {
        $case = $this->read()['cases']['no drawings'];

        $this->assertContains('prop:pennant', $case['failed']);
        $this->assertSame([null], array_values(array_unique($case['two_d'])));
        $this->assertSame([null], array_values(array_unique(array_column($case['three_d'], 'frame'))));
    }

    /** The pennant is the waiting state's colour, which a drawing behind an image cannot read from the page. */
    public function test_green_its_cloth_is_the_waiting_colour(): void
    {
        $css = (string) file_get_contents(__DIR__.'/../../../public/css/mezzanine.css');

        $this->assertSame(1, preg_match('/^\s*--state-blocked:\s*(#[0-9a-f]{6});/m', $css, $token), 'the sheet declares no `--state-blocked` colour');
        $this->assertCount(2, $this->read()['drawings']);
        $this->assertNotSame($this->read()['drawings'][0], $this->read()['drawings'][1], 'the two frames are one picture');

        foreach ($this->read()['drawings'] as $i => $svg) {
            $this->assertStringContainsString('fill="'.$token[1].'"', $svg, "frame {$i}'s cloth is not `--state-blocked`");
        }
    }

    // ── RED ───────────────────────────────────────────────────────────────────────────────────────

    public function test_red_a_pennant_that_waves_with_nobody_beside_it(): void
    {
        $dir = $this->mutatedModules(['../floor/painter.js', 'animation: sat ? e.animation : null', 'animation: characters === null ? null : e.animation']);
        $this->assertStringContainsString('[no such body]', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_a_3d_pennant_that_never_steps(): void
    {
        $dir = $this->mutatedModules(['../floor3d/floor-labels.js', 'const at = animation?.motion === true && characters !== null', 'const at = false && characters !== null']);
        $this->assertStringContainsString('[seated] the 3-D pennant', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_a_pennant_for_a_seat_the_page_cannot_confirm(): void
    {
        $dir = $this->mutatedModules(['../desk/desk-render.js', 'asking: !unconfirmed && isAsking(seat)', 'asking: isAsking(seat)']);
        $this->assertStringContainsString('[unconfirmed]', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_a_pennant_laid_over_the_monitor(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', 'pennant: { x: frame.x + frame.w + 1,', 'pennant: { x: frame.x + frame.w - 1,']);
        $this->assertStringContainsString("meets the desk's monitor-frame", implode("\n", $this->overlapDefects($this->read($dir))));
    }
}
