<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The 3-D floor's snack tables carry what the 2-D floor draws on them** — `docs/design/FLOOR.md` § 6.6 item 2 and § 10.6
 * item 1's `dressing3d` (card#13033): each kind the kit map lists as `DRESSED` stands the kit's table at the 2-D
 * table's top, waist-high to its visitor, and on it the floor's own theme's dressing, in that theme's snack-table
 * colours — the house theme's cloth, coffee maker, donut box and cups, the `cottage` theme's gingham, teapot, cake stand
 * and teacups. `snack-dressing-probe.mjs` reads it, for every theme of the registry, off the floor screen's own scenes
 * over the shipped default (both tables, the seats) and the interns' cap (the interns, the low table's visitors).
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. `tools/design/floor3d.browser.mjs` draws the page and counts its draw calls and
 * triangles; whether the things on the table read as a coffee maker and donuts is an eye's.
 */
class TheSnackTablesAreDressedIn3dTest extends TestCase
{
    use DrivesTheScene;

    private const RUNS = ['scene_default', 'interns_cap'];

    /** @var list<array<string, mixed>>|null the shipped tree's scenes */
    private static ?array $scenes = null;

    public function test_green_every_snack_table_is_dressed_on_its_top(): void
    {
        $answer = $this->dressing();

        $this->assertSame([], array_merge(...array_values($answer['legs'])), json_encode($answer['printed']));
    }

    /**
     * The probe's answer over the shipped scenes.
     *
     * @return array{legs: array<string, list<string>>, printed: array<string, mixed>}
     */
    private function dressing(): array
    {
        return $this->probe(['scenes' => $this->scenes()], null, __DIR__.'/snack-dressing-probe.mjs');
    }

    /** @return list<array<string, mixed>> */
    private function scenes(): array
    {
        return self::$scenes ??= $this->lastDrawnScenes(self::RUNS);
    }
}
