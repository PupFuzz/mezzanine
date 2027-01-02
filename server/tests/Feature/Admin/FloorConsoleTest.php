<?php

namespace Tests\Feature\Admin;

use App\Admin\ConsoleModules;
use App\Building\Layouts;
use App\Floor\FloorInventory;
use App\Floor\FloorMap;
use App\Floor\Floors;
use App\Sweep\Purge;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * The console's room-maps list: what it says of every room, and that nothing in the module could bind a seat to a desk.
 *
 * ⛔ `docs/design/FLOOR.md § 3.2` assigns a seat to a desk by a pure function of the rendered seat set, "so two
 * browsers, two reloads and two server restarts agree without a stored position and without a server field". A module
 * that stored a desk position would retire that invariant by accident, so
 * `test_the_floors_schema_stores_no_seat_to_desk_binding` asserts the SCHEMA has no column that could carry one.
 *
 * ⚠ THE SEAT COUNT ON THIS PAGE IS `App\Read\Snapshot::seats()`, THE READ THE FLOOR ITSELF USES. A second query would
 * be free to disagree with the floor about which seats exist, and the first thing the two would disagree about is
 * `§ 4.10`'s read filter — which is why
 * `test_the_seat_count_is_the_snapshot_read_and_honours_the_retirement_filter` retires a seat past the window and
 * asserts the console stops counting it.
 */
class FloorConsoleTest extends TestCase
{
    use AuthorsRoomMaps;
    use RefreshDatabase;

    public function test_the_floors_module_is_an_entry_in_the_console_module_list(): void
    {
        $keys = array_column(ConsoleModules::all(), 'key');

        $this->assertContains('floors', $keys);

        // And the shell's nav is generated from that list, so being an entry is being linked.
        $this->actingAs($this->operator())
            ->get(route('admin.index'))
            ->assertOk()
            ->assertSee(route('admin.floors.index'));
    }

    public function test_the_seat_count_is_the_snapshot_read_and_honours_the_retirement_filter(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->provisionSeat('aimla-impl-1');
        // Retired longer ago than the render window: § 4.10 stops selecting it, so the floor no
        // longer draws its desk and this page must not count it either.
        $this->provisionSeat(
            'aimla-gone',
            retiredAt: now()->copy()->subDays(Purge::RETENTION_DAYS + 1)->format('Y-m-d H:i:s.v'),
        );

        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('2 seats')
            ->assertDontSee('3 seats');
    }

    public function test_the_console_says_when_a_map_declares_fewer_slots_than_the_floor_has_seats(): void
    {
        foreach (['aimla-pm', 'aimla-impl-1', 'aimla-impl-2'] as $seat) {
            $this->provisionSeat($seat);
        }

        $this->author(self::INSTALL, FloorMapFixture::valid(1))->assertSessionHasNoErrors();

        // § 3.2's overflow rule: the seats with no slot are rendered in an overflow row and the
        // floor shows *floor map is short N desks*. The operator should see that HERE, on the
        // page where the map can be fixed, rather than on the floor where it is only a symptom.
        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('short 2 desks');
    }

    public function test_an_install_with_no_map_is_listed_as_having_none(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee(self::INSTALL)
            ->assertSee('no map authored');
    }

    public function test_a_map_whose_install_the_snapshot_no_longer_renders_is_surfaced_not_hidden(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid())->assertSessionHasNoErrors();

        // Every seat of the install falls out of the render window. The authored map is now a
        // map for a floor nothing draws — surfaced as a defect, never silently ignored.
        DB::table('seats')->update([
            'retired_at' => now()->copy()->subDays(Purge::RETENTION_DAYS + 1)->format('Y-m-d H:i:s.v'),
        ]);

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee(self::INSTALL)
            ->assertSee('no seat in this room renders');
    }

    /**
     * Two solo installs composed onto one floor (`docs/design/FLOOR.md § 4.6`), on the page an operator reads to
     * see which floor a room is on.
     */
    public function test_two_rooms_composed_onto_one_floor_are_shown_on_that_floor(): void
    {
        $this->provisionSeat('sola-solo', 'sola');
        $this->provisionSeat('zeta-solo', 'zeta');

        $this->composeTheBuilding([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office'], 'zeta' => ['form' => 'office']]]]);

        $rows = collect(FloorInventory::rows(Layouts::layout()))->keyBy('install_id');

        $this->assertSame('sola', $rows['sola']['floor']);
        $this->assertSame('sola', $rows['zeta']['floor']);
        $this->assertSame('office', $rows['zeta']['form']);

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('operator-composed set of rooms', false)
            // The floors page points at the module that owns the composition.
            ->assertSee(route('admin.layout.edit'), false);
    }

    /**
     * A stored layout a later rule refuses (`docs/design/FLOOR.md` § 9 F17) still lets this page list the rooms and
     * their maps; it names the refusal once, links to the editor that repairs it, and says nothing of any room's floor.
     */
    public function test_a_stored_layout_the_reader_refuses_is_named_and_the_maps_are_still_listed(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->provisionSeat('sola-solo', 'sola');
        $this->composeTheBuilding([['name' => 'Ground', 'rooms' => ['aimla' => ['form' => 'open']]]]);
        Floors::save(self::INSTALL, FloorMap::parse(FloorMapFixture::valid(8)), 'ops@example.com');

        $alert = 'The stored building layout cannot be read';
        $page = fn (): TestResponse => $this->actingAs($this->operator())->get(route('admin.floors.index'))->assertOk();

        $page()->assertDontSee($alert);

        // The retired member `label`, which the reader refuses.
        DB::table('building_layout')->where('id', Layouts::ROW_ID)
            ->update(['document' => '{"floors": [{"label": "Ground", "rooms": {"aimla": {"form": "open"}}}]}']);

        $refused = $page()
            ->assertSeeInOrder(['role="alert"', $alert, route('admin.layout.edit'), '</p>', '<table>'], false)
            ->assertSee('8 desk slots')
            ->assertDontSee('the room is retired');

        $this->assertSame(1, substr_count((string) $refused->getContent(), 'role="alert"'));
        $this->assertSame(['aimla' => null, 'sola' => null], array_column($refused->viewData('rows'), 'floor', 'install_id'));

        $this->post(route('admin.floors.remove', self::INSTALL))->assertSessionHasErrors('floor');
        $this->assertNotNull(Floors::forInstall(self::INSTALL), 'the map was removed over a layout nothing could check it against');
    }

    /**
     * § 4.6: a room the layout does not place is drawn on the Unassigned floor, in the `open` form —
     * so provisioning one needs no deploy to be visible, and the console says where it
     * sits rather than leaving the column blank.
     */
    public function test_an_install_the_layout_does_not_place_is_shown_on_the_unassigned_floor(): void
    {
        $this->provisionSeat('aimla-pm');

        // Nothing composed at all — the store holds no layout, which § 8.7 calls every room on the
        // Unassigned floor. It is the state a deployment starts in, so it is asserted by NOT
        // writing one rather than by writing an empty document.

        $rows = collect(FloorInventory::rows(Layouts::layout()))->keyBy('install_id');

        $this->assertSame('unassigned', $rows[self::INSTALL]['floor']);
        $this->assertSame('open', $rows[self::INSTALL]['form']);
    }

    /**
     * § 4.6: "a room the fleet reports no seat for is drawn and labelled, never omitted". On this
     * page that means the room has a ROW at all — the population is the union of the installs the
     * snapshot renders, the installs a map was authored for, and the rooms the layout places.
     * Without the third, an operator who composed a floor and then asked why a room was missing
     * would be told nothing.
     */
    public function test_a_room_the_layout_places_but_the_fleet_does_not_report_still_has_a_row(): void
    {
        $this->provisionSeat('sola-solo', 'sola');

        $this->composeTheBuilding([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office'], 'zeta' => ['form' => 'office']]]]);

        $rows = collect(FloorInventory::rows(Layouts::layout()))->keyBy('install_id');

        $this->assertTrue($rows->has('zeta'), 'the authored room fell off the page');
        $this->assertSame('sola', $rows['zeta']['floor']);
        $this->assertSame(0, $rows['zeta']['seats']);

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('no seats reported for this room');

        // THE CONTROL: report the room and the page stops saying it reports nothing, which is
        // what makes the assertion above about the RULE and not about a sentence that is always
        // on the page.
        $this->provisionSeat('zeta-solo', 'zeta');

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertDontSee('no seats reported for this room');
    }

    /**
     * ⚠ A STORED MAP THIS PARSER REFUSES IS A REACHABLE STATE, AND THE PAGE SAYS SO RATHER THAN
     * DYING. The console validates at the write, so the only way in is a writer that is not the
     * console — a later TIGHTENING of `App\Floor\FloorMap`'s clauses over rows already stored, or
     * a hand-edited row. The row is therefore written directly here, which is exactly the shape
     * the state arrives in.
     *
     * What is asserted is that the whole module does not go down with one bad row, and that the
     * row is NAMED rather than rendered as `0 desk slots` — a floor with no desks is a different
     * claim, and a false one.
     */
    public function test_a_stored_map_the_parser_refuses_is_named_and_does_not_take_the_page_down(): void
    {
        $this->provisionSeat('aimla-pm');

        $now = now()->format('Y-m-d H:i:s.v');

        DB::table('floors')->insert([
            'install_id' => self::INSTALL,
            'map' => FloorMapFixture::base64Layer(),
            // § 6.11: the revision this row IS. The row is planted BY A WRITER THAT IS NOT THE
            // CONSOLE — which is the whole premise of this arm — so it is planted the way such a
            // row actually arrives: pointing at a revision number, with the history behind it
            // being somebody else's problem, which is exactly why the page must not fall over.
            'map_version' => 1,
            'updated_by' => 'ops@example.com',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('this map can no longer be read')
            ->assertSee('base64')
            ->assertDontSee('desk slots');
    }

    public function test_the_floors_schema_stores_no_seat_to_desk_binding(): void
    {
        $columns = Schema::getColumnListing('floors');

        // The control: the table exists and carries the two things it IS for.
        $this->assertContains('install_id', $columns);
        $this->assertContains('map', $columns);

        foreach ($columns as $column) {
            foreach (['seat', 'desk', 'slot', 'pin', 'position'] as $forbidden) {
                $this->assertStringNotContainsString(
                    $forbidden,
                    $column,
                    "`floors.$column` looks like a stored desk position, and "
                    .'docs/design/FLOOR.md § 3.2 derives it',
                );
            }
        }
    }

    public function test_the_floors_module_registers_no_route_that_could_bind_a_seat_to_a_desk(): void
    {
        $floors = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'admin/floors'))
            ->map(fn ($route) => implode('|', $route->methods()).' '.$route->uri());

        $this->assertNotEmpty($floors, 'the floors module registered no routes at all');

        foreach ($floors as $signature) {
            $this->assertStringNotContainsString('seat', $signature);
            $this->assertStringNotContainsString('desk', $signature);
        }
    }
}
