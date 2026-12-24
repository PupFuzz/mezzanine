<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **Each desk stands on one rug, the same on both floors** — `docs/design/FLOOR.md` § 10.6's rug row. `desk-rug-probe.mjs`
 * reads it off the floor screen's own scenes: the shipped default with every seat held, the same with one desk's
 * art failed, a small room whose other seats are on the overflow bench, and a floor with a mapless room.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. Whether the rug reads as a rug, and as one with the 2-D floor's in 3-D, is an eye's.
 */
class EachDeskStandsOnItsRugTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-rug-probe.mjs';

    private const RUNS = ['scene_default', 'scene_default_desk_set_fails', 'frame_one_desk', 'frame_mapless'];

    public function test_green_each_desk_stands_on_its_own_rug_on_both_floors(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, self::RUNS);
    }

    /**
     * ⛔ THE REDS — each plant seen red on the leg that names it, over the shipped default.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    public static function plants(): array
    {
        $scene = '../floor/scene.js';
        $world = '../floor/floor-world.js';
        $rugs = '../floor3d/ground-shade.js';

        return [
            'a rug under the desk alone, its couch on the boards' => [$scene, 'const RUG_COUCH_W = 144;', 'const RUG_COUCH_W = 0;', 'laid'],
            'a rug running on under the plant' => [$scene, 'const RUG_COUCH_W = 144;', 'const RUG_COUCH_W = 228;', 'laid'],
            'the 3-D chair standing off its rug' => [$world, 'footprint(chair), ...parts.sideTable.map(footprint)]', '...parts.sideTable.map(footprint)]', 'laid'],
            'a rug reaching out of its desk\'s box' => ['../floor/desk-geometry.js', 'side: 16, back: 24, front: 14', 'side: 24, back: 24, front: 14', 'apart'],
            'a rug reaching under the state chip' => ['../floor/desk-geometry.js', 'side: 16, back: 24, front: 14', 'side: 16, back: 24, front: 30', 'laid'],
            'a rug run under a wall' => [$scene, ' || walls.some((w) => shares({ x: w.x, y: w.y, w: w.size, h: w.size }))', '', 'apart'],
            'a rug met by another desk\'s' => [$scene, 'desks.some((d) => d !== desk && shares(d.box))', 'false', 'apart'],
            'a rug past an undersized slot' => [$scene, ' || slot.w < box.w || slot.h < box.h', '', 'apart'],
            'a rug handed its desk\'s seat' => [$scene, "docOf(rugAsset, 'rug', { w: rect.w, h: rect.h })", "docOf(rugAsset, 'rug', { w: rect.w, h: rect.h, seat_id: desk.seat_id })", 'one'],
            'a rug drawn over the scenery' => ['../floor/painter.js', "art(tiles, uris[0], rug, rug.doc.asset, 'theme-rug');", "art(svg, uris[0], rug, rug.doc.asset, 'theme-rug');", 'under'],
            'a picture made again for every move' => [$rugs, 'was?.material ?? drawing(', 'drawing(', 'freed'],
            'a rug\'s texture never freed' => [$rugs, "                    mesh.material.map.dispose();\n", '', 'freed'],
            'a rug left behind by its desk' => [$rugs, "                group.remove(mesh);\n                mesh.dispose();\n\n                if (!wanted", "                mesh.dispose();\n\n                if (!wanted", 'freed'],
        ];
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        // the planted tree draws the scene as well as reading it: a rug's rect is the scene's
        $dir = $this->mutatedModules([$file, $anchor, $replacement]);
        $legs = $this->probe(['scenes' => $this->lastDrawnScenes(['scene_default'], $dir)], $dir, self::PROBE)['legs'];

        $this->assertNotSame([], $legs[$leg], "the plant did not red the {$leg} leg: ".json_encode(array_filter($legs)));
    }
}
