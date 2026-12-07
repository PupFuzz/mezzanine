<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **After dark the 3-D floor's lamps glow, its tank's water is lit and each lit screen and desk lamp throws a glow on its
 * desk's top — as brightly as the sky's phase is dark, and under its desk's treatment** —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 14.10 (card#13525), `FLOOR.md` § 12's *Floor 3-D night glow* row.
 * `glow-probe.mjs` reads `floor3d/look.js` and `floor3d/shade-rects.js` under node, and over the floor screen's own scenes
 * of the shipped default stands the furniture through `floor3d/furniture.js` and reads what it lights.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page draws the glows at the phase's level is
 * `tools/design/floor3d.browser.mjs`'s `look` row; how the floor looks is an eye's.
 */
class TheThreeDFloorGlowsAfterDarkTest extends TestCase
{
    use DrivesTheScene;

    private const RUNS = ['scene_default'];

    public function test_green_the_glows_follow_the_phase_and_their_desks(): void
    {
        $this->assertSceneProbeGreen(__DIR__.'/glow-probe.mjs', self::RUNS);
    }

    /**
     * ⛔ THE REDS — each plant seen red on the leg that names it.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    public static function plants(): array
    {
        $look = '../floor3d/look.js';
        $rects = '../floor3d/shade-rects.js';
        $furniture = '../floor3d/furniture.js';

        return [
            'every phase that lights a window glows at full (dawn as bright as night)' => [$look,
                'return SKY_PAINT[phase].city_lit / DARKEST;', 'return SKY_PAINT[phase].city_lit > 0 ? 1 : 0;', 'level'],
            'a floor lamp\'s pool at its full strength in every dark phase' => [$rects,
                'strength: S.pool.strength * glowLevel(phase),', 'strength: S.pool.strength,', 'level'],
            'a screen that is off still glows' => [$rects,
                "d.screen !== null && d.screen.lit !== 'off'", 'd.screen !== null', 'desks'],
            'a dimmed or dark desk\'s glow at a live desk\'s strength' => [$rects,
                'strength: figures.strength * level * LIGHTING[d.lighting].fade,', 'strength: figures.strength * level,', 'desks'],
            'a catching-up desk\'s glow in its full colour' => [$rects,
                'colour: treated(figures.colour, d.lighting),', 'colour: figures.colour,', 'desks'],
            'a screen\'s glow reaching past its desk\'s top at the sitter' => [$rects,
                'Math.min(right, f.at.x + f.hw), back, f.at.z - f.hd);', 'Math.min(right, f.at.x + f.hw), back - 0.2, f.at.z - f.hd);', 'desks'],
            'the desks glowing by day' => [$rects,
                "    if (level === 0) {\n        return out;\n    }\n", '', 'desks'],
            'the tank\'s water drawn in the shared see-through material' => [$furniture,
                'instanced(pane, kind === null ? seeThrough : paneOf(kind), matrices);', 'instanced(pane, seeThrough, matrices);', 'lit'],
            'the glow never given its level' => [$furniture,
                "        glow(next) {\n            level = next;", "        glow(next) {\n            level = 1;", 'lit'],
            'a lit kind naming a material the kind map does not paint' => [$look,
                "'floor-lamp/lamp': freeze({", "'floor-lamp/shade': freeze({", 'lit'],
        ];
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $this->assertPlantRedsLeg(__DIR__.'/glow-probe.mjs', self::RUNS, [$file, $anchor, $replacement], $leg);
    }
}
