<?php

namespace Tests\Feature\Floor;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **AT-D3-26 — the floor's ride is navigation** (`docs/design/FLOOR.md` § 4.5, card#11795; Appendix B row 23).
 *
 * The floor's drawn elevator is a control. Pressing it runs a ride the floor SCREEN decides: the floor's leaves
 * open, the viewer steps into the cab, the doors shut, the buttons answer, a stop is chosen, the doors open — and
 * the ride ends in a real navigation to the stop's own route with `#ride`, a stay on the current floor, or, on
 * the page the ride arrives at, the destination's leaves drawn open on its first scene and closing. The page only
 * performs what each frame says; every decision is the screen's, so it is asserted here, headlessly, through
 * `fleet-client-probe.mjs`'s `floor.ride` acts (each the screen's method of that name, its answer recorded, and
 * the frame the page paints after it — `rideView()`).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ EVERY EXPECTATION IS RE-DERIVED, NEVER TRANSCRIBED: the stops from the fixture's own layout through § 4.6's
 * rule (the name, `/floor/{key}`, key order) — so a stop list captured at the press reds here.
 *
 * ⛔ A RIDE ALWAYS ENDS, SO THE ELEVATOR ANSWERS THE NEXT PRESS: a stay, an arrival, a cab the browser closes, a page
 * that comes back, a redirect and the sign-in prompt each have a run that reads the ride gone. Each phase's length is held
 * on the lobby's ride, the same state machine (`TheLobbysElevatorIsTheFloorsRideTest`).
 *
 * ⛔ THE VIEW BEHIND THE CAB's DOORS IS THE RIDE's `beyond`, ON `scene.ride` (card#12113): the stop the doors open
 * on — the page's own before the choice, the chosen one from `chosen` on — `office` for a floor and `lobby` for the
 * lobby. The run's rides choose floors, the current floor and the lobby, so every value is met on this page.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence that a browser performs the ride — the dialog, the view transition, the
 * pixels. That is `tools/design/floor-ride.browser.mjs`'s, hand-run (`tools/design/README.md`).
 */
class TheFloorsRideIsNavigationTest extends TestCase
{
    use DrivesTheFloorScreen;
    use RefreshDatabase;

    private const RIDES = 'floor_rides';

    private const IN_FLIGHT = 'floor_ride_in_flight';

    private const REMOVED = 'floor_ride_floor_removed';

    private const SIGNIN = 'floor_ride_signin';

    private const ARRIVAL = 'floor_ride_arrival';

    private const ARRIVAL_SIGNIN = 'floor_ride_arrival_signin';

    private const LOBBY_HREF = 'http://localhost/dashboard';

    // ── What a run did ───────────────────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> */
    private function acts(array $result): array
    {
        return $result['ride_acts'];
    }

    /**
     * The stops § 4.6 composes from the run's own layout and snapshot: every layout floor and every install no
     * floor places (its own floor), in key order, `name` the label else the key, `href` the key's route; then
     * the lobby, keyless, at the page's link.
     *
     * @return list<array{key: string|null, name: string, href: string|null}>
     */
    private function expectedStops(array $layout, array $snapshot): array
    {
        $floors = [];
        $placed = [];

        foreach ($layout as $floor) {
            $floors[$floor['floor']] = $floor['name'];

            foreach ($floor['rooms'] as $room) {
                $placed[] = $room['install'];
            }
        }

        ksort($floors, SORT_STRING);

        // card#13117: every reported room no floor places is on the one Unassigned floor, after the named ones.
        if (array_diff(array_column($snapshot['installs'], 'install_id'), $placed) !== []) {
            $floors['unassigned'] = 'Unassigned';
        }
        $stops = [];

        foreach ($floors as $key => $name) {
            $stops[] = ['key' => (string) $key, 'name' => $name, 'href' => '/floor/'.rawurlencode((string) $key)];
        }

        $stops[] = ['key' => null, 'name' => 'Lobby', 'href' => self::LOBBY_HREF];

        return $stops;
    }

    /** @return list<array{key: string|null, name: string, href: string|null}> */
    private function stopsOf(array $ride): array
    {
        return array_map(static fn (array $s): array => ['key' => $s['key'], 'name' => $s['name'], 'href' => $s['href']], $ride['stops']);
    }

    /** @return list<array<string, mixed>> the frames whose `ride` is not null */
    private function rideFrames(array $result): array
    {
        return array_values(array_filter($result['floor_renders'], static fn (array $r): bool => ($r['frame']['ride'] ?? null) !== null));
    }

    // ── GREEN ────────────────────────────────────────────────────────────────────────────────────

    /** The stops are § 4.1's plates of the composed floors, re-derived on every frame, then the lobby. */
    public function test_green_the_stops_are_the_composed_floors_then_the_lobby(): void
    {
        $fixture = $this->fixture(self::RIDES);
        $expected = $this->expectedStops($fixture['http']['/api/building'][0]['body']['layout']['floors'], $fixture['http']['/api/fleet/snapshot'][0]['body']);
        $result = $this->floorRun(self::RIDES);
        $frames = $this->rideFrames($result);

        $this->assertNotSame([], $frames, 'no frame carried a ride');
        $this->assertSame(['aimla', 'kappa', 'the-annex', null], array_column($expected, 'key'), 'the fixture no longer composes the three floors this test was written over');

        foreach ($frames as $render) {
            $ride = $render['frame']['ride'];

            $this->assertSame($expected, $this->stopsOf($ride), "[{$render['at']}] the stops are not the composed floors in key order, then the lobby");
            $this->assertSame(['aimla'], array_column(array_filter($ride['stops'], static fn ($s) => $s['current']), 'key'), "[{$render['at']}] the current floor is not the one marked");
        }
    }

    /**
     * `scene.ride.beyond` (card#12113, § 4.5's *Through the open doors at the LOBBY is the lobby*): the floor's own stop —
     * `office` — until the choice, and the chosen stop's view from `chosen` on: `lobby` for the lobby, `office` for a
     * floor, the current floor's own (`office`) for a stay. Read on every frame of the run that drew a scene under a ride.
     */
    public function test_green_the_view_behind_the_doors_is_the_stop_they_open_on(): void
    {
        $this->assertSame([], $this->beyondDefects($this->floorRun(self::RIDES)));
    }

    /**
     * `scene.ride.stop` (card#12987, § 4.5's *Through the open doors at a FLOOR is that floor*): the key of the stop the
     * doors open on — the floor's own until the choice, the chosen stop's from `chosen` on, `null` for the lobby — so the
     * screen resolves the floor behind the doors from the ride, never from the page. Read on every frame of the run that
     * drew a scene under a ride.
     */
    public function test_green_the_stop_behind_the_doors_is_the_stop_they_open_on(): void
    {
        $this->assertSame([], $this->stopDefects($this->floorRun(self::RIDES)));
    }

    /**
     * THE PRESS FETCHES EACH STOP'S ROOM, AND NO LAYOUT (card#12987; the plan's § 4, cut 2): against the same run with no
     * ride, the rides add exactly the other stops' room maps — `kappa`'s and `zeta`'s, each once, held by version so no later
     * press asks again — and no `GET /api/building`, whose failure both screens state as a fact. And every frame drawn under a
     * ride carries the view of the stop its doors open on: the floor's model for that stop at a floor's stop, none at the
     * lobby's.
     */
    public function test_green_the_press_fetches_each_stops_room_and_no_layout(): void
    {
        [$with, $without] = $this->withAndWithoutRide(self::RIDES);

        $this->assertSame([], $this->pressFetchDefects($with, $without));
        $this->assertSame([], $this->viewDefects($with));
    }

    /** @return list<string> the requests the rides add to the run, against what the press owes */
    private function pressFetchDefects(array $with, array $without): array
    {
        $count = static fn (array $requests): array => array_count_values($requests);
        $added = $count($with['final']['requests']);

        foreach ($count($without['final']['requests']) as $path => $n) {
            $added[$path] = ($added[$path] ?? 0) - $n;
        }

        $added = array_filter($added, static fn (int $n): bool => $n !== 0);
        ksort($added);
        $owed = ['/api/building/rooms/kappa/map' => 1, '/api/building/rooms/zeta/map' => 1];

        return $added === $owed ? [] : ['the rides added the requests '.json_encode($added).' — each other stop\'s room once and nothing else is owed: '.json_encode($owed)];
    }

    /** @return list<string> every frame drawn under a ride whose view is not the stop its doors open on */
    private function viewDefects(array $result): array
    {
        $defects = [];
        $floors = 0;

        foreach ($this->rideFrames($result) as $render) {
            $scene = $render['frame']['scene']['ride'] ?? null;

            if ($scene === null) {
                continue;
            }

            $view = array_key_exists('view', $scene) ? $scene['view'] : '(absent)';

            if ($scene['beyond'] === 'lobby' ? $view !== null : ($view['stop'] ?? null) !== $scene['stop']) {
                $defects[] = "[{$render['at']} {$render['frame']['ride']['phase']}] the view behind the doors is ".json_encode($view).' where the doors open on '.json_encode($scene['stop']);
            }

            $floors += $scene['beyond'] === 'office' ? 1 : 0;
        }

        return $floors === 0 ? ['the run drew no frame whose doors open on a floor — the view was never read'] : $defects;
    }

    /** @return list<string> every frame whose `scene.ride.stop` is not the key of the stop its doors open on */
    private function stopDefects(array $result): array
    {
        $defects = [];
        $seen = [];

        foreach ($this->rideFrames($result) as $render) {
            $ride = $render['frame']['ride'];
            $scene = $render['frame']['scene']['ride'] ?? null;

            if ($scene === null) {
                continue;
            }

            $chosen = in_array($ride['phase'], ['chosen', 'leaving', 'staying'], true);
            $expected = $chosen ? $ride['chosen']['key'] : $ride['current'];
            $seen[$ride['phase'].':'.($expected === $ride['current'] ? 'own' : 'other')] = true;

            if (! array_key_exists('stop', $scene) || $scene['stop'] !== $expected) {
                $defects[] = "[{$render['at']} {$ride['phase']}] stop is ".json_encode($scene['stop'] ?? '(absent)').' where the doors open on '.json_encode($expected);
            }
        }

        // The run must meet the page's own stop before the choice and another stop after it, or a `stop` that never
        // followed the choice would read clean.
        foreach (['entering:own', 'chosen:other', 'leaving:other', 'staying:own'] as $case) {
            if (! isset($seen[$case])) {
                $defects[] = "the run drew no {$case} frame — the stop behind the doors was never read there";
            }
        }

        return $defects;
    }

    /** @return list<string> every frame whose `scene.ride.beyond` is not the view of the stop its doors open on */
    private function beyondDefects(array $result): array
    {
        $defects = [];
        $seen = [];

        foreach ($this->rideFrames($result) as $render) {
            $ride = $render['frame']['ride'];
            $scene = $render['frame']['scene']['ride'] ?? null;

            if ($scene === null) {
                continue;
            }

            $chosen = in_array($ride['phase'], ['chosen', 'leaving', 'staying'], true);
            $stop = $chosen ? $ride['chosen']['key'] : $ride['current'];
            $expected = $stop === null ? 'lobby' : 'office';
            $actual = $scene['beyond'] ?? null;
            $seen["{$ride['phase']}:{$expected}"] = true;

            if ($actual !== $expected) {
                $defects[] = "[{$render['at']} {$ride['phase']}] beyond is ".json_encode($actual)." where the doors open on {$expected}";
            }
        }

        // The run must meet both views on the choice, and the floor's own before it, or the reading measured nothing.
        foreach (['entering:office', 'chosen:lobby', 'leaving:lobby', 'chosen:office', 'staying:office'] as $case) {
            if (! isset($seen[$case])) {
                $defects[] = "the run drew no {$case} frame — the view behind the doors was never read there";
            }
        }

        return $defects;
    }

    /** `opened()` routes a floor to its own `href` and the lobby to the page's link, each with `#ride`; the current floor stays. */
    public function test_green_opened_routes_by_the_stops_href_and_stays_on_the_current_floor(): void
    {
        $opened = array_values(array_filter($this->acts($this->floorRun(self::RIDES)), static fn ($a) => $a['act']['act'] === 'opened'));

        $this->assertSame([
            ['phase' => 'leaving', 'route' => '/floor/the-annex#ride'],
            ['phase' => 'leaving', 'route' => '/floor/kappa#ride'],
            ['phase' => 'staying', 'route' => null],
            ['phase' => 'leaving', 'route' => self::LOBBY_HREF.'#ride'],
        ], array_column($opened, 'answer'));

        foreach ($opened as $act) {
            $this->assertSame($act['answer']['route'], $act['ride']['route'], 'the frame painted after `opened()` does not carry the route it answered');
        }
    }

    /** Each floor route the cab offers deep-links to that floor's page (§ 4.4). */
    public function test_green_each_floor_route_deep_links(): void
    {
        $user = User::factory()->twoFactorConfirmed()->create();

        foreach (['/floor/the-annex', '/floor/kappa', '/floor/aimla'] as $route) {
            $this->actingAs($user)->get($route)->assertOk()->assertSee('data-floor="'.substr($route, 7).'"', false);
        }
    }

    /** A stay ends with no ride, the drill-down and the seat segment as they were; the status says where. */
    public function test_green_a_stay_ends_with_no_ride_and_leaves_the_drill_down_alone(): void
    {
        $result = $this->floorRun(self::RIDES);
        $staying = array_values(array_filter($this->rideFrames($result), static fn ($r) => $r['frame']['ride']['phase'] === 'staying'));

        $this->assertNotSame([], $staying);
        $this->assertSame('staying on aimla', $staying[0]['frame']['ride']['status']);

        $end = array_values(array_filter($this->acts($result), static fn ($a) => $a['act']['act'] === 'arrived'));

        $this->assertSame([['phase' => null]], array_column($end, 'answer'));

        foreach ($result['floor_renders'] as $render) {
            if ($render['at'] < 1000) {
                continue;
            }

            $this->assertSame('aimla-pm', $render['frame']['seat'], "[{$render['at']}] the ride moved the seat segment");
            $this->assertNotNull($render['frame']['panel'], "[{$render['at']}] the ride closed the drill-down");
        }
    }

    /** A floor the layout removes leaves the cab's stops; a floor re-keyed under the ride ends it. */
    public function test_green_the_stops_follow_the_building_and_a_redirect_ends_the_ride(): void
    {
        $result = $this->floorRun(self::REMOVED);
        $keys = static fn (array $render): array => array_column($render['frame']['ride']['stops'], 'key');
        $before = array_values(array_filter($this->rideFrames($result), static fn ($r) => $r['at'] < 1500));
        $after = array_values(array_filter($this->rideFrames($result), static fn ($r) => $r['at'] >= 1500 && $r['at'] < 3000));

        $this->assertNotSame([], $before);
        $this->assertNotSame([], $after, 'no frame carried the ride after the layout moved');
        $this->assertContains('kappa', $keys($before[0]));
        $this->assertSame(['aimla', 'the-annex', null], $keys($after[count($after) - 1]), 'a floor the layout removed is still a stop');

        $redirect = array_values(array_filter($result['floor_renders'], static fn ($r) => ($r['frame']['redirect'] ?? null) !== null));

        $this->assertNotSame([], $redirect, 'the re-keyed floor drew no redirect');
        $this->assertNull($redirect[0]['frame']['ride'], 'a frame that redirects the route still carries the ride');
    }

    /** The sign-in prompt ends a ride, and the elevator refuses a press under it (§ 9 F6). */
    public function test_green_the_sign_in_prompt_ends_the_ride_and_refuses_the_press(): void
    {
        $result = $this->floorRun(self::SIGNIN);
        $prompt = array_values(array_filter($result['floor_renders'], static fn ($r) => $r['frame']['failure']['sign_in'] !== null));

        $this->assertNotSame([], $prompt, 'the run never drew the sign-in prompt');
        $this->assertNotNull($prompt[0]['frame']['scene'], 'the prompt\'s frame drew no scene — the dimmed drawing the press lands on');

        foreach ($prompt as $render) {
            $this->assertNull($render['frame']['ride'], "[{$render['at']}] a frame under the sign-in prompt carries a ride");
        }

        $late = array_values(array_filter($this->acts($result), static fn ($a) => $a['act']['under_prompt'] ?? false));

        $this->assertCount(1, $late, 'the run presses the elevator under the prompt once');
        $this->assertNull($late[0]['answer'], 'the elevator answered a press under the sign-in prompt');
    }

    /**
     * `cabClosed()`: the ride ends in `entering`, the cab is recorded closed in `chosen` and carried into `leaving`, and
     * nothing elsewhere. The page coming back (`returned()`) ends the ride in every phase, so the elevator answers again.
     */
    public function test_green_a_cab_the_browser_closes(): void
    {
        $this->assertCabCloses($this->floorRun(self::IN_FLIGHT));
    }

    private function assertCabCloses(array $result): void
    {
        $closed = [];

        foreach ($this->acts($result) as $act) {
            if ($act['act']['act'] === 'cab_closed' && isset($act['act']['probe'])) {
                $closed[$act['act']['probe']] = $act;
            }

            if ($act['act']['act'] === 'ride' && isset($act['act']['setup'])) {
                $this->assertSame(['phase' => 'opening'], $act['answer'], "[{$act['at']}] the elevator refuses the press after the page came back");
            }
        }

        $this->assertSame(['phase' => null], $closed['entering']['answer'], 'a cab closed in `entering` did not end the ride');
        $this->assertNull($closed['entering']['ride']);
        $this->assertSame('closed', $closed['chosen']['ride']['cab'] ?? null, 'a cab closed in `chosen` was not recorded');
        $this->assertSame('closed', $closed['leaving']['ride']['cab'] ?? null, 'a cab closed in `leaving` was not recorded');

        foreach (['none', 'opening', 'inside', 'staying'] as $phase) {
            $this->assertNull($closed[$phase]['answer'], "cabClosed() answered in {$phase}");
        }

        // Carried: a cab closed in `chosen` is still closed in the `leaving` that `opened()` enters.
        $opened = array_values(array_filter($this->acts($result), static fn ($a) => ($a['act']['carried'] ?? false) && $a['act']['act'] === 'opened'));

        $this->assertCount(1, $opened, 'the in-flight run carries no `carried` ride');
        $this->assertSame('closed', $opened[0]['ride']['cab'] ?? null, 'the cab closed in `chosen` reads open again in `leaving`');
    }

    /** The arrival: the first scene enters `arriving` with its clock at that render, the leaves drawn open, and `arrived()` ends it. */
    public function test_green_the_first_scene_arrives(): void
    {
        $result = $this->floorRun(self::ARRIVAL);
        $first = $this->firstScene($result);

        $this->assertSame('arriving', $first['frame']['ride']['phase'], 'the first scene did not arrive');
        $this->assertSame(['phase' => 'arriving', 'elapsed_ms' => 0], ['phase' => $first['frame']['scene']['ride']['phase'], 'elapsed_ms' => $first['frame']['scene']['ride']['elapsed_ms']],
            'the first scene\'s leaves are not drawn at the start of `arriving`');
        $this->assertSame($first['at'], $first['frame']['ride']['started_at'], '`arriving`\'s clock is not the first scene\'s render');

        foreach ($this->acts($result) as $act) {
            if (($act['act']['probe'] ?? null) === 'arriving') {
                $this->assertNull($act['answer'], "{$act['act']['act']} was accepted in `arriving`");
            }
        }

        $end = array_values(array_filter($this->acts($result), static fn ($a) => $a['act']['act'] === 'arrived'));

        $this->assertSame(['phase' => null], $end[0]['answer'], '`arrived()` did not end the arrival');
        $this->assertNull($this->lastFloor($result)['ride']);
    }

    /** A first scene under the sign-in prompt ends the arrival: the flag is cleared, nothing is entered. */
    public function test_green_a_first_scene_under_the_prompt_enters_nothing(): void
    {
        $result = $this->floorRun(self::ARRIVAL_SIGNIN);
        $first = $this->firstScene($result);

        $this->assertNotNull($first['frame']['failure']['sign_in'], 'the first scene is not under the sign-in prompt');
        $this->assertNull($first['frame']['ride']);

        foreach ($result['floor_renders'] as $render) {
            $this->assertNull($render['frame']['ride'], "[{$render['at']}] a frame under the prompt arrived");
        }
    }

    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────

    /** @return array{0: array<string, mixed>, 1: array<string, mixed>} the run with its ride acts, and without them */
    private function withAndWithoutRide(string $run): array
    {
        $floor = $this->fixture($run)['floor'];

        return [$this->floorRun($run), $this->floorRun($run, null, ['floor' => ['ride' => []] + $floor])];
    }

    /** @return array<string, mixed> the first render that drew a scene */
    private function firstScene(array $result): array
    {
        foreach ($result['floor_renders'] as $render) {
            if ($render['frame']['scene'] !== null) {
                return $render;
            }
        }

        $this->fail('the run drew no scene');
    }
}
