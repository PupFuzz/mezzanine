<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **A page left on a screen nobody attends tours the floors, stays where a person is needed, and never strands itself** —
 * `docs/design/FLOOR.md § 4.4`, AT-D3-42: `wire/wall-mode.js` driven through `wall-mode-probe.mjs`; the parameter on the
 * served pages; and both floor routes started on it, by `StartsTheFloorPage`. The lobby starting it is
 * `Tests\Feature\Lobby\TheLobbyStartsBeforeItsRoomIsDrawnTest`'s, and its look `tools/design/floor-chrome.browser.mjs`'s.
 *
 * Each control plants one defect in a copy of the shipped modules and names a case it breaks. ⚠ The browser here is a
 * stand-in: that a page kept on a wall for a day is still touring is seen on a real one.
 */
class TheWallScreenToursTheFloorsItReachesTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheFloorPage;

    private const PROBE = __DIR__.'/wall-mode-probe.mjs';

    private const NEXT = '/floor/loft?wall=1';

    private const RETRYING = 'not live — retrying';

    /** A page that asked for nothing and did nothing. */
    private const STAYED = [0, [], 0, null];

    /** @var array<string, mixed> each case's answer; a step's is `[<pages asked for>, [<addresses gone to>], <reloads>, <the line shown>]` */
    private const CASES = [
        'the tour in the building\'s order' => ['greenhouse', 'loft', 'attic', 'greenhouse'],
        'from the lobby' => ['attic'],
        'from a floor with nobody on it' => ['greenhouse'],
        'one floor with somebody on it' => [null, null],
        'nobody anywhere' => [null],
        'no layout held' => [null],
        'one floor needs a person' => [null, null],
        'another floor needs a person' => ['attic', null],
        'two floors need a person' => ['loft', 'attic', 'loft'],
        'the wait is over' => [null, 'attic', 'greenhouse', 'loft'],
        'a waiting agent the page lost' => ['attic'],
        'a step' => [1, [self::NEXT], 0, null],
        'nowhere to go' => self::STAYED,
        'the feed is not live' => [self::STAYED, self::STAYED, self::STAYED, self::STAYED, self::STAYED, self::STAYED],
        'the next page is a network error' => [1, [], 0, self::RETRYING],
        'the next page is a server error' => [1, [], 0, self::RETRYING],
        'the next page is the sign-in page' => [1, [], 0, self::RETRYING],
        'the next page answers at the second step' => [2, [self::NEXT], 0, null],
        'the server answers and there is nowhere to go' => null,
        'somebody comes to need a person here while the next page is fetched' => [],
        'a new version' => [1, [], 1, null],
        'a new version the server does not serve yet' => [1, [], 0, self::RETRYING],
        'the banner' => [
            null,
            ['loft-blocked needs you — The loft', 'since 14:31 (seat clock)'],
            ['attic-stalled is stuck — The attic'],
            ['loft-blocked needs you', 'since 14:31 (seat clock)'],
            null,
            null,
        ],
        'the way out' => [[true, false, true, false, true, false, true], ['/floor/attic', '/floor/attic']],
    ];

    protected function probeZone(): string
    {
        return 'UTC';
    }

    public function test_the_screen_does_what_each_case_says(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $plant = static fn (string $anchor, string $replacement, string $case): array => [['../wire/wall-mode.js', $anchor, $replacement], $case];

        return [
            'an empty floor visited' => $plant('.pose !== EMPTY_CHAIR', '.pose !== null', 'the tour in the building\'s order'),
            'the tour back to the first floor at every step' => $plant('stops.find((floor) => floors.indexOf(floor) > at) ?? stops[0]', 'stops[0]', 'the tour in the building\'s order'),
            'the tour ending at the last floor' => $plant(' ?? stops[0];', ';', 'the tour in the building\'s order'),
            'the one floor loaded again and again' => $plant('next === undefined || next.floor === currentKey', 'next === undefined', 'one floor with somebody on it'),
            'a tour that leaves a floor that needs a person' => $plant('needing.length > 0 ? needing', 'false ? needing', 'one floor needs a person'),
            'a tour that never comes to one' => $plant('needing.length > 0 ? needing', 'needing.length > 1 ? needing', 'another floor needs a person'),
            'an agent the page lost holding the tour' => $plant('needsPerson(seat, confirmed(seat))', 'needsPerson(seat, true)', 'a waiting agent the page lost'),
            'a building with no layout toured' => $plant('if (floors === null) {', 'if (false) {', 'no layout held'),
            'a step over a feed that is not normal' => $plant("feed.mode === 'normal' && feed.connected", 'feed.connected', 'the feed is not live'),
            'a step over a stream that is not connected' => $plant("feed.mode === 'normal' && feed.connected", "feed.mode === 'normal'", 'the feed is not live'),
            'a page gone to that did not answer' => $plant("        } catch {\n            return false;", "        } catch {\n            return true;", 'the next page is a network error'),
            'a page gone to that answered an error' => $plant('return ok && !redirected;', 'return !redirected;', 'the next page is a server error'),
            'the sign-in page gone to' => $plant('return ok && !redirected;', 'return ok;', 'the next page is the sign-in page'),
            'a failed page not said' => $plant('answered ? null : NOT_REACHED', 'null', 'the next page is a network error'),
            'one try and no more' => $plant("            sayIn(retrying, null);\n        }\n\n        view.setTimeout(step, WALL_STEP_MS);", "            sayIn(retrying, null);\n        }", 'the next page answers at the second step'),
            'the retrying line left up' => $plant("        } else if (mayStep(feed())) {\n            sayIn(retrying, null);\n        }", '        }', 'the server answers and there is nowhere to go'),
            'a tour that goes where it was going' => $plant('answered && address === target()', 'answered', 'somebody comes to need a person here while the next page is fetched'),
            'a new version left waiting for a person' => $plant('if (now.reload_required) {', 'if (false) {', 'a new version'),
            'a new version loaded before the server serves it' => $plant('answered && address === target()', 'address === target()', 'a new version the server does not serve yet'),
            'a banner over a picture that is not current' => $plant('seat !== undefined && countShown(picture)', 'seat !== undefined', 'the banner'),
            'a way out that stays' => $plant('                exit.hidden = true;', '', 'the way out'),
            'a way out a touch does not show' => $plant("['keydown', 'pointermove', 'pointerdown']", "['keydown', 'pointermove']", 'the way out'),
            'an Escape that does not leave' => $plant("event.key === 'Escape'", 'false', 'the way out'),
        ];
    }

    /** The parameter puts the class on the body of the lobby and of both floor routes, and nothing else does. */
    public function test_the_parameter_makes_each_live_page_a_wall_screen(): void
    {
        foreach (['/dashboard' => 'page-wall', '/floor/aimla' => 'page-floor page-wall', '/floor/aimla/3d' => 'page-floor page-floor3d page-wall'] as $path => $class) {
            $this->assertStringContainsString("<body class=\"{$class}\">", $this->page("{$path}?wall=1"), $path);

            foreach (['', '?wall=0', '?wall', '?wall[]=1'] as $query) {
                $this->assertDoesNotMatchRegularExpression('/<body class="[^"]*page-wall/', $this->page($path.$query), $path.$query);
            }
        }
    }

    /** Each floor route goes on to the building's floors on its own kind of route, and stays a wall screen in the address bar. */
    public function test_both_floor_routes_tour_on_their_own_route(): void
    {
        foreach (['' => '2-D', '/3d' => '3-D'] as $kind => $name) {
            $http = $this->snapshotHttp() + ["/floor/aimla{$kind}?wall=1" => []];

            // A floor the building has not: the first step leads to the one it has.
            $lost = $this->startedPage("/floor/nowhere{$kind}", $http, wall: true)['wall'];
            $this->assertSame(["/floor/aimla{$kind}?wall=1"], $lost['went'], $name);

            // The building's one floor, typed in another case: nowhere to go, and a drawing that is fitted when it is resized.
            $home = $this->startedPage("/floor/AIMLA{$kind}", $http, wall: true)['wall'];
            $this->assertSame([[], 1], [$home['went'], $home['fits']], $name);
            $this->assertNotSame([], $home['addresses'], $name);
            $this->assertSame([], array_filter($home['addresses'], static fn (string $address): bool => ! str_ends_with($address, '?wall=1')), $name);
        }

        // CONTROLS — an address that drops the parameter, a drawing left as it was, and a page that never starts the tour.
        $http = $this->snapshotHttp() + ['/floor/aimla?wall=1' => []];
        $dropped = $this->mutatedModules(['floor-page.js', "(onWall ? WALL_QUERY : '')", "''"]);
        $this->assertNotContains('/floor/aimla?wall=1', $this->startedPage('/floor/AIMLA', $http, dir: $dropped, wall: true)['wall']['addresses']);
        $unfitted = $this->mutatedModules(['floor-page.js', "        if (onWall) {\n            view.fit();\n        }\n", '']);
        $this->assertSame(0, $this->startedPage('/floor/AIMLA', $http, dir: $unfitted, wall: true)['wall']['fits']);
        $this->assertSame([[], 0], array_values(array_intersect_key($this->startedPage('/floor/AIMLA', $http)['wall'], ['went' => 0, 'fits' => 0])), 'a page a person attends');
    }

    /** § 12 states the two times the module keeps. */
    public function test_the_times_are_the_documents(): void
    {
        foreach (['Wall screen step' => 'WALL_STEP_MS', 'Wall screen exit' => 'WALL_EXIT_MS'] as $row => $name) {
            $this->assertSame(1, preg_match("/^\\| {$row} \\| \\*\\*(\\d+) s\\*\\*/m", $this->floorMd(), $stated), "§ 12's {$row} row did not parse");
            $this->assertSame(1, preg_match("/^export const {$name} = ([\\d_]+);$/m", (string) file_get_contents($this->jsRoot().'/wire/wall-mode.js'), $kept));
            $this->assertSame((int) $stated[1] * 1000, (int) str_replace('_', '', $kept[1]));
        }
    }

    /** @return array<string, string> the answers that are not the expected ones, by case */
    private function defects(?string $floorDir = null): array
    {
        $said = $this->probe([], ($floorDir ?? $this->moduleDir()).'/../wire', self::PROBE);

        $this->assertSame(array_keys(self::CASES), array_keys($said), 'the probe ran other cases than the ones expected');

        $wrong = array_filter(self::CASES, static fn (mixed $answer, string $name): bool => $said[$name] !== $answer, ARRAY_FILTER_USE_BOTH);

        return array_map(static fn (string $name): string => (string) json_encode($said[$name], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), array_combine(array_keys($wrong), array_keys($wrong)));
    }
}
