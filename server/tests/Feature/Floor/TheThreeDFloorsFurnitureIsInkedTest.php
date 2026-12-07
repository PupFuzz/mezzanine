<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **The 3-D floor's furniture carries a thin inked edge and a soft rim, and a dimmed desk dims them** —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 14.9's checks, `FLOOR.md` § 12's *Floor 3-D furniture edge* row.
 * `ink-probe.mjs` reads `floor3d/ink.js` under node over geometries whose creases are known, compiles its patch with
 * `floor3d/desk-light.js`'s over Three's own shader source, and stands the furniture through `floor3d/furniture.js` over
 * the floor screen's own scenes of the shipped default.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. That the page stands every piece marked and inked at its own pixel ratio is
 * `tools/design/floor3d.browser.mjs`'s `ink` row; how the edges look is an eye's.
 */
class TheThreeDFloorsFurnitureIsInkedTest extends TestCase
{
    use DrivesTheScene;

    private const RUNS = ['scene_default'];

    public function test_green_creases_are_lines_every_piece_is_inked_and_the_desk_light_acts_after(): void
    {
        $this->assertSceneProbeGreen(__DIR__.'/ink-probe.mjs', self::RUNS);
    }

    /**
     * ⛔ THE REDS — a defect planted in the crease rule (`marks`), in what `furniture.js` marks and inks (`furniture`), in
     * where the rim lands against a desk's treatment (`shader`) or in the line's mix (`rules`), each seen red on its leg.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}> [file, anchor, replacement, leg]
     */
    public static function plants(): array
    {
        $ink = '../floor3d/ink.js';
        $furniture = '../floor3d/furniture.js';

        return [
            'every edge a line (no edge found smooth)' => [$ink,
                'if (smooth(e, shared) || (shared.length === 1 && smooth(e, along(e)))) {', 'if (false) {', 'marks'],
            'a T-junction never met along its length' => [$ink,
                'if (smooth(e, shared) || (shared.length === 1 && smooth(e, along(e)))) {', 'if (smooth(e, shared)) {', 'marks'],
            'a zero-area triangle counted as a neighbour' => [$ink,
                '.length() <= DEGENERATE) {', '.length() < 0) {', 'marks'],
            'a kit primitive stood unmarked' => [$furniture,
                'const geometry = marked(node.geometry.clone().applyMatrix4(node.matrixWorld));',
                'const geometry = node.geometry.clone().applyMatrix4(node.matrixWorld);', 'furniture'],
            'a kit material drawn without its edges' => [$furniture,
                'const material = lined({ color: new Color(colourAt(palette, path)) });',
                'const material = toon({ color: new Color(colourAt(palette, path)) });', 'furniture'],
            'the rim painted after the pixel is shown (past a desk\'s treatment)' => [$ink,
                ".replace('#include <opaque_fragment>', `\${RIM}\\n#include <opaque_fragment>`);",
                ".replace('#include <dithering_fragment>', `#include <dithering_fragment>\\n\${RIM}`);", 'shader'],
            'the line mixed a third of the way to the ink, not halfway' => ['../floor3d/look.js',
                'width: 1.25, ink: 0.5,', 'width: 1.25, ink: 0.33,', 'rules'],
        ];
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $this->assertPlantRedsLeg(__DIR__.'/ink-probe.mjs', self::RUNS, [$file, $anchor, $replacement], $leg);
    }
}
