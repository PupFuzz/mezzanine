<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **Every part of the 3-D floor's furniture, characters and birds wears its own colour** — each is many parts merged into
 * one geometry under one material, the colours on the vertices (`floor3d/part-geometry.js`'s `paintVertices()`).
 * `painted-parts-probe.mjs` reads them under node; its header says what it does not see.
 */
class ThePartsOfTheThreeDFloorWearTheirColoursTest extends TestCase
{
    use HoldsASceneProbeToItsPlants;

    protected const PROBE = 'painted-parts-probe.mjs';

    public function test_green_every_merged_part_wears_its_colour(): void
    {
        $this->assertProbeGreen();
    }

    /**
     * The helper painting nothing or leaving what it should drop, and each caller handing it the wrong thing.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}> [file, anchor, replacement, leg]
     */
    public static function plants(): array
    {
        $parts = '../floor3d/part-geometry.js';

        return [
            'the colour never written (every part black)' => [$parts,
                'colours.set([c.r, c.g, c.b], i * 3);', '', 'helper'],
            'the texture coordinates left on a painted part' => [$parts,
                "if (name !== 'position' && name !== 'normal') {", 'if (false) {', 'helper'],
            'every furniture part in one colour' => ['../floor3d/furniture.js',
                'paintVertices(partGeometry(part, detail), part.colour)', 'paintVertices(partGeometry(part, detail), parts[0].colour)', 'furniture'],
            'a creature\'s texture coordinates read after they are dropped (no face on its patch)' => ['../floor3d/creature-paint.js',
                "    const uv = geo.getAttribute('uv');\n    const uvs", "    paintVertices(geo, colour);\n    const uv = geo.getAttribute('uv');\n    const uvs", 'creature'],
            'a creature\'s parts all white' => ['../floor3d/creature-paint.js',
                "    paintVertices(geo, colour);\n", "    paintVertices(geo, '#ffffff');\n", 'creature'],
            'the bird\'s beak in its body\'s colour' => ['../floor3d/transient-paint.js',
                'coloured(beak, PALETTE.beak)', 'coloured(beak, PALETTE.bird_body)', 'bird'],
        ];
    }
}
