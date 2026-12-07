<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **The 3-D floor dims a degraded desk as the 2-D floor does** — `docs/design/FLOOR.md` § 7.3's treatment column,
 * `docs/design/plan-13033-stage2-3d-floor.md` § 7 (card#13527). `desk-light-probe.mjs` reads `desk/desk-poses.js`'s
 * `LIGHTING`, the 2-D painter's `lighting-*` classes, `floor3d/desk-light.js`'s shader patches and the furniture
 * `floor3d/furniture.js` stands over the floor screen's own scenes of the shipped default, each desk given every
 * lighting in turn.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page draws a degraded desk's furniture, screen and bodies under its
 * lighting, and follows the feed when the lighting changes, is `tools/design/floor3d.browser.mjs`'s `lighting` row; how
 * it looks is an eye's.
 */
class TheThreeDFloorDimsADegradedDeskTest extends TestCase
{
    use DrivesTheScene;

    private const RUNS = ['scene_default'];

    /** @var list<array<string, mixed>>|null the shipped tree's scenes */
    private static ?array $scenes = null;

    public function test_green_both_floors_draw_each_lighting_from_one_table_and_every_desk_piece_carries_its_desks(): void
    {
        $answer = $this->lighting();

        $this->assertSame([], array_merge(...array_values($answer['legs'])), json_encode($answer['printed']));
    }

    /**
     * ⛔ THE REDS — each plant seen red on the leg that names it.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    public static function plants(): array
    {
        return [
            'the 2-D painter writing its own opacity, not the table\'s' => ['../floor/painter.js',
                'const rules = [fade === 1 ? null : `opacity:${fade}`,', 'const rules = [fade === 1 ? null : `opacity:0.7`,', 'table'],
            'the furniture at a desk placed in full light whatever its desk\'s lighting' => ['../floor3d/furniture-placements.js',
                'desk: desk.key, lighting: desk.lighting', "desk: desk.key, lighting: 'full'", 'furniture'],
            'the treatment applied before the colour-space conversion' => ['../floor3d/desk-light.js',
                "shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>',\n            `#include <colorspace_fragment>\\n",
                "shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',\n            `#include <opaque_fragment>\\n", 'shader'],
            'the uniform never written when a desk\'s lighting is set' => ['../floor3d/desk-light.js',
                'uniform.value.set(...lightOf(lighting));', 'lightOf(lighting);', 'shader'],
        ];
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $legs = $this->lighting($this->mutatedModules([$file, $anchor, $replacement]))['legs'];

        $this->assertNotSame([], $legs[$leg], "the plant did not red the {$leg} leg: ".json_encode(array_filter($legs)));
    }

    /**
     * The probe's answer over the shipped scenes, its client modules `$dir`'s.
     *
     * @return array{legs: array<string, list<string>>, printed: array<string, mixed>}
     */
    private function lighting(?string $dir = null): array
    {
        return $this->probe(['scenes' => $this->scenes()], $dir, __DIR__.'/desk-light-probe.mjs');
    }

    /** @return list<array<string, mixed>> */
    private function scenes(): array
    {
        return self::$scenes ??= $this->lastDrawnScenes(self::RUNS);
    }
}
