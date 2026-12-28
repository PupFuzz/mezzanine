<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **The floor page shows each agent's picture** — `docs/design/FLOOR.md` § 4.2, § 4.3: on its roster card and on its agent
 * card, its own character, or the house theme's empty chair for an agent that is not there. The page's own wiring
 * (`floor/floor-page.js`) over the served page, stepped through by `panel-keyboard-probe.mjs`; what a picture is of is
 * `AnAgentsPictureIsItsOwnTest`'s.
 */
class TheFloorPagePicturesItsAgentsTest extends TestCase
{
    use RefreshDatabase;
    use StepsThroughTheFloorPage;

    private const CHARACTER = '101.2x110';

    public function test_every_agent_is_pictured_in_the_roster_and_on_its_card(): void
    {
        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            ['card' => $card, self::OTHER => $away] = $pictures = $this->pictures($path);

            $this->assertCount(5, $pictures, $path);
            $this->assertNotContains(null, $pictures, $path);
            $this->assertSame([self::CHARACTER, self::CHARACTER], [$pictures[self::SEAT], $card], $path);
            $this->assertNotSame(self::CHARACTER, $away, 'an agent that has gone quiet is drawn at its desk');
        }
    }

    /** ⛔ THE CONTROLS — each plants one defect in the page's wiring, and the pictures it loses are gone from the page. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $connected = 'pictures = agentPictures({ characters, chair: themes[registry?.HOUSE_THEME]?.chair ?? null, box: furnitureBox });';

        $this->assertSame([null], array_values(array_unique($this->pictures('/floor/aimla', ['floor-page.js', $connected, '']))), 'CONTROL (the pictures not connected) did not bite');
        $this->assertSame([self::OTHER], array_keys($this->pictures('/floor/aimla', ['floor-page.js', 'themes[registry?.HOUSE_THEME]?.chair ?? null', 'null']), null, true),
            'CONTROL (no chair from the house theme) did not bite');
    }

    /**
     * The pictures with one agent's card open and another agent gone quiet.
     *
     * @param  list<string>|null  $plant
     * @return array<string, string|null> each one's drawn size, by agent, and `card` for the open card's
     */
    private function pictures(string $path, ?array $plant = null): array
    {
        $snapshot = $this->snapshotHttp()['/api/fleet/snapshot'];

        foreach ($snapshot['installs'][0]['seats'] as &$seat) {
            if ($seat['seat_id'] === self::OTHER) {
                $seat['render_state'] = 'stale';
            }
        }

        return last($this->steps(['the page loads', 'the desk is opened from the drawing', 'the page repaints'], $path,
            $plant === null ? null : $this->mutatedModules($plant), ['/api/fleet/snapshot' => $snapshot]))['pictures'];
    }
}
