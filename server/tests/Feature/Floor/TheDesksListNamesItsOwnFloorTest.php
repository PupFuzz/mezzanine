<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **The Desks list holds the seats of the floor the page draws** — `docs/design/FLOOR.md` § 4.5's list view: the seats at
 * a drawn desk and those in the overflow row, and no seat of another floor. Read off the rows `floor/floor-page.js`'s own
 * wiring writes, on both floor routes.
 *
 * The building is two floors: `aimla`, whose room of that name is given more seats than its map has desks and whose room
 * `annex` has no map, and `upstairs`, which holds the room `other`.
 */
class TheDesksListNamesItsOwnFloorTest extends TestCase
{
    use RefreshDatabase;
    use StartsTheFloorPage;

    /** @return array<string, array{0: string}> */
    public static function suffixes(): array
    {
        return ['the 2-D page' => [''], 'the 3-D page' => ['/3d']];
    }

    #[DataProvider('suffixes')]
    public function test_the_list_holds_this_floors_seats_and_no_others(string $suffix): void
    {
        $http = $this->twoFloors();
        $page = $this->startedPage("/floor/aimla{$suffix}", $http);

        $this->assertNotSame([], $page['overflow'], 'the floor has no overflowed seat, so the list was not read over one');
        $this->assertListed([...$this->seatIds($http, 'aimla'), ...$this->seatIds($http, 'annex')], "/floor/aimla{$suffix}", $page);

        $this->assertListed($this->seatIds($http, 'other'), "/floor/upstairs{$suffix}",
            $this->startedPage("/floor/upstairs{$suffix}", $http));
    }

    /** With no layout held, which seats are this floor's is not known: every held seat stays reachable (§ 9 F17). */
    public function test_with_no_layout_held_the_list_holds_every_seat(): void
    {
        $http = $this->twoFloors();
        unset($http['/api/building']);
        $page = $this->startedPage('/floor/aimla', $http);

        $this->assertNotSame('', $page['statement'], 'the layout request did not fail');
        $this->assertListed($this->everySeatId($http), '/floor/aimla', $page);
    }

    public function test_a_floor_the_building_does_not_have_lists_no_seat(): void
    {
        $page = $this->startedPage('/floor/nowhere', $this->twoFloors());

        $this->assertSame(['the floor nowhere is not in the building'], $page['notices']);
        $this->assertSame([], $page['listed']);
    }

    /** RED: the list painted over every seat the client holds, and over the seats at a drawn desk alone. */
    public function test_red_a_list_of_every_seat_or_of_the_drawn_desks_alone_fails(): void
    {
        $http = $this->twoFloors();
        $shipped = $this->startedPage('/floor/aimla', $http);
        $floor = count($shipped['listed']);

        foreach ([
            'every seat held' => ['!frame.composed || onFloor.has(key)', 'true', count($this->everySeatId($http))],
            'no overflowed seat' => [', ...(frame.overflow ?? [])]);', ']);', $floor - count($shipped['overflow'])],
        ] as $what => [$from, $to, $rows]) {
            $listed = $this->startedPage('/floor/aimla', $http, dir: $this->mutatedModules(['floor-page.js', $from, $to]))['listed'];

            $this->assertNotSame($floor, $rows);
            $this->assertCount($rows, $listed, "RED ({$what}) did not list what it was planted to");
        }
    }

    /**
     * @param  list<string>  $seatIds
     * @param  array<string, mixed>  $page
     */
    private function assertListed(array $seatIds, string $route, array $page): void
    {
        $this->assertEqualsCanonicalizing(array_map(static fn (string $id): string => "{$route}/{$id}", $seatIds), $page['listed']);
    }

    /** @return array<string, array<string, mixed>> */
    private function twoFloors(): array
    {
        $http = $this->snapshotHttp();
        $room = $http['/api/fleet/snapshot']['installs'][0];
        $desks = collect($http['/api/building/rooms/aimla/map']['map']['layers'])->firstWhere('name', 'desks')['objects'];
        $seat = static fn (string $install, string $id): array => ['install_id' => $install, 'seat_id' => $id] + $room['seats'][0];

        for ($n = count($room['seats']); $n <= count($desks); $n++) {
            $room['seats'][] = $seat('aimla', "aimla-extra-{$n}");
        }

        $http['/api/fleet/snapshot']['installs'] = [
            $room,
            ['install_id' => 'annex', 'seats' => [$seat('annex', 'annex-1')]] + $room,
            ['install_id' => 'other', 'seats' => [$seat('other', 'other-1'), $seat('other', 'other-2')]] + $room,
        ];
        $http['/api/building']['layout']['floors'] = [
            ['floor' => 'aimla', 'name' => 'aimla', 'aliases' => [], 'rooms' => [
                ['install' => 'aimla', 'form' => 'open'], ['install' => 'annex', 'form' => 'open'],
            ]],
            ['floor' => 'upstairs', 'name' => 'upstairs', 'aliases' => [], 'rooms' => [['install' => 'other', 'form' => 'open']]],
        ];

        return $http;
    }

    /**
     * @param  array<string, array<string, mixed>>  $http
     * @return list<string>
     */
    private function seatIds(array $http, string $install): array
    {
        return array_column(collect($http['/api/fleet/snapshot']['installs'])->firstWhere('install_id', $install)['seats'], 'seat_id');
    }

    /**
     * @param  array<string, array<string, mixed>>  $http
     * @return list<string>
     */
    private function everySeatId(array $http): array
    {
        return array_merge(...array_map(fn (string $install): array => $this->seatIds($http, $install), ['aimla', 'annex', 'other']));
    }
}
