<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **The floor's walls and accents draw without seams at any zoom** — `docs/design/FLOOR.md` Appendix B row
 * 14's region pass, which since card#11046's row 22 feeds the floor's theme (§ 10.6 item 6). A run drawn cell
 * by cell has an edge at every cell, and wherever that edge fell on a fractional device pixel the antialiased
 * edges let what is under it through: a dotted ladder down an 8 px wall strip.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ NO BROWSER RUNS HERE, SO THE CHECK READS THE CAUSE, NOT THE PIXELS. `tile-seams-probe.mjs` runs the
 * SHIPPED default room's `wall` and `accent` cells and planted cases through `tile-regions.js`'s `tileRegions()` and
 * reads back the regions the plane document is handed: they are exactly the cells — none missing, none extra,
 * no rect twice — two cells of one kind and size sharing an edge are ONE region, and a cell listed after one
 * it overlaps is never drawn ahead of it. It also paints a scene of the shipped room's plane and standing
 * pieces and holds the painter to drawing no tile's image: every image a theme's document, and no pattern
 * at all. Whether a strip is rasterised without a seam is the browser's, and is looked at on the
 * screenshots at review, not here.
 *
 * ⛔ WHAT A TILE IS, TO THE FLOOR, IS WRITTEN ONCE, in `tile-regions.js`'s `tileLook()` — its kind and its cell's
 * size — and the regions are joined on it.
 *
 * ⛔ EACH CHECK IS SEEN TO FAIL: the controls below re-mint one defect each in a copy of the shipped modules
 * and watch the probe name it.
 */
class TheFloorsTilesDrawWithoutSeamsTest extends TestCase
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/floor') ?: $this->fail('server/public/js/floor does not exist');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/tile-seams-probe.mjs';
    }

    public function test_every_run_reaches_the_plane_as_itself_in_order_and_identical_neighbours_are_one_region(): void
    {
        $result = $this->probe([]);

        foreach ($result['cases'] as $name => $case) {
            $this->assertGreaterThan(0, $case['cells'], "[{$name}] the case has no cell — every check below would read nothing");
        }

        $this->assertSame([], $result['defects']);
        $this->assertGreaterThan(1, $result['images'], 'the painter drew no standing piece — the no-tile-image check read nothing');

        $walls = $result['cases']['the shipped default room\'s walls'];

        $this->assertLessThan($walls['cells'], $walls['regions'],
            'the shipped room\'s walls are a region per cell — their identical neighbours were never joined');
    }
}
