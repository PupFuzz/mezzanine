<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's back wall shows the birdhouse its mail birds fly to** — `birdhouseShapes()`, the 2-D floor's own,
 * painted into the wall's picture (`floor3d/room-paint.js`) with the windows' sky in its hole, where the birds stand and
 * vanish (`FLOOR.md` § 4.2's bird portal, § 6.2 A22). `three-d-birdhouse-probe.mjs` reads the picture under node, over
 * scenes of `fx-coord`'s `coord_portal` run with a bird going to the birdhouse and one coming from it.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. How the birdhouse looks on the wall is an eye's.
 */
class TheThreeDFloorDrawsTheBirdhouseTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/three-d-birdhouse-probe.mjs';

    public function test_green_the_back_wall_shows_the_birdhouse_where_the_birds_land(): void
    {
        $scenes = [];

        foreach (['departure', 'arrival'] as $leg) {
            $flying = array_filter($this->floorRun('coord_portal')['floor_renders'], static fn (array $r): bool => array_filter(
                $r['frame']['scene']['effects'] ?? [],
                static fn (array $e): bool => $e['animation_id'] === 'A22' && $e['leg'] === $leg) !== []);

            $this->assertNotSame([], $flying, "coord_portal draws no bird on its {$leg}");

            $i = array_key_first($flying);
            $scenes[] = ['run' => "coord_portal {$leg}", 'i' => $i, 'scene' => $flying[$i]['frame']['scene']];
        }

        $answer = $this->probe(['scenes' => $scenes], null, self::PROBE);

        $this->assertSame([], array_merge(...array_values($answer['legs'])), json_encode($answer['printed']));
    }
}
