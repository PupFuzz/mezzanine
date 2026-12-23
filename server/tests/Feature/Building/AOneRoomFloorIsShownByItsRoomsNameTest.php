<?php

namespace Tests\Feature\Building;

use App\Building\Layouts;
use App\Building\Rooms;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Feed\FeedTestCase;

/**
 * A floor holding one room, whose own name is that room's key, is shown by the room's name — on every surface that
 * reads `GET /api/building` (the lobby plaque, the elevator's buttons, the floor screen) and on the console's pages.
 * A floor with a name of its own, or with two or more rooms, is shown by its own name. Placing a second room on a
 * floor shown by its room's name writes that name into the floor, so its label does not change. The Agents page's
 * *Room* control names each room once.
 */
class AOneRoomFloorIsShownByItsRoomsNameTest extends FeedTestCase
{
    use RefreshDatabase;

    private ?User $operator = null;

    private function operator(): User
    {
        return $this->operator ??= User::factory()->twoFactorConfirmed()->create(['email' => 'ops@example.com']);
    }

    /** @param  list<array<string, mixed>>  $floors */
    private function save(array $floors): void
    {
        Layouts::save((string) json_encode(['floors' => $floors], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), 'suite', Layouts::version());
    }

    /** @param  array<string, string|null>  $rooms  live rooms, key => name (null for a room with none) */
    private function rooms(array $rooms): void
    {
        foreach ($rooms as $key => $name) {
            DB::table('installs')->updateOrInsert(['install_id' => $key], ['display_name' => $name, 'created_at' => now()]);
        }
    }

    /** @return array<string, string> each floor `GET /api/building` serves, key => the name it is shown by */
    private function shown(): array
    {
        $floors = $this->actingAs($this->operator())->getJson('/api/building')->assertOk()->json('layout.floors');

        return array_column($floors, 'name', 'floor');
    }

    public function test_a_one_room_floor_named_by_its_rooms_key_is_shown_by_the_rooms_name(): void
    {
        $this->rooms(['aimla' => 'AIMLA']);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        // Shown by the room's name, and still addressed by its own: the key is the slug of the stored name.
        $this->assertSame(['aimla' => 'AIMLA'], $this->shown());
        $this->assertSame('aimla', Layouts::document()->floors[0]->name);
    }

    public function test_a_floor_with_a_name_of_its_own_keeps_it(): void
    {
        $this->rooms(['aimla' => 'AIMLA', 'sola' => 'Sola room']);
        $this->save([
            ['name' => 'The Burrow', 'rooms' => ['aimla' => ['form' => 'open']]],
            // Equal to the key only when the bytes are: a name differing in case is the operator's own.
            ['name' => 'Sola', 'rooms' => ['sola' => ['form' => 'open']]],
        ]);

        $this->assertSame(['sola' => 'Sola', 'the-burrow' => 'The Burrow'], $this->shown());
    }

    public function test_a_one_room_floor_whose_room_has_no_name_is_shown_by_its_own(): void
    {
        $this->rooms(['aimla' => null]);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        $this->assertSame(['aimla' => 'aimla'], $this->shown());
    }

    public function test_a_floor_of_two_rooms_never_borrows_a_name(): void
    {
        $this->rooms(['aimla' => 'AIMLA', 'sola' => 'Sola room']);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open'], 'sola' => ['form' => 'open']]]]);

        $this->assertSame(['aimla' => 'aimla'], $this->shown());
    }

    public function test_placing_a_second_room_writes_the_borrowed_name_into_the_floor(): void
    {
        $this->rooms(['aimla' => 'The Big Room', 'sola' => 'Sola room']);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        $this->actingAs($this->operator())->post(route('admin.building.floors.place', 'aimla'), ['room' => 'sola'])
            ->assertRedirect(route('admin.building.index'))
            ->assertSessionHas('status', fn (string $status) => str_contains($status, 'now has The Big Room as its own name')
                && str_contains($status, '/floor/the-big-room'));

        $floor = Layouts::document()->floors[0];
        $this->assertSame('The Big Room', $floor->name);
        // Its old address redirects, as after any rename.
        $this->assertSame(['aimla'], $floor->aliases);
        $this->assertSame(['the-big-room' => 'The Big Room'], $this->shown());
    }

    public function test_a_room_created_onto_a_borrowing_floor_writes_the_borrowed_name_into_it(): void
    {
        $this->rooms(['aimla' => 'AIMLA']);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        Rooms::create('attic', 'Attic', 'aimla', 'suite');

        $this->assertSame('AIMLA', Layouts::document()->floors[0]->name);
        $this->assertSame(['aimla' => 'AIMLA'], $this->shown());
    }

    public function test_placing_a_room_on_a_floor_with_its_own_name_leaves_the_name(): void
    {
        $this->rooms(['aimla' => 'AIMLA', 'sola' => 'Sola room']);
        $this->save([['name' => 'The Burrow', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        $this->actingAs($this->operator())->post(route('admin.building.floors.place', 'the-burrow'), ['room' => 'sola'])
            ->assertRedirect(route('admin.building.index'))
            ->assertSessionHas('status', fn (string $status) => ! str_contains($status, 'own name'));

        $this->assertSame('The Burrow', Layouts::document()->floors[0]->name);
    }

    public function test_the_agents_room_control_names_each_room_once(): void
    {
        $this->rooms(['solo-agents' => 'The Burrow', 'nameless' => null]);

        $page = $this->actingAs($this->operator())->get(route('admin.agents.index'))->assertOk();

        $page->assertSee('>The Burrow (solo-agents)</option>', false)
            ->assertSee('>nameless</option>', false)
            ->assertDontSee('nameless (nameless)');
    }

    public function test_the_floors_and_rooms_pages_show_a_floor_by_the_name_it_is_shown_by(): void
    {
        $this->rooms(['aimla' => 'AIMLA', 'nameless' => null]);
        $this->save([['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]]]);

        $this->actingAs($this->operator())->get(route('admin.rooms.index'))->assertOk()
            ->assertSee('AIMLA (/floor/aimla)');

        $this->actingAs($this->operator())->get(route('admin.building.index'))->assertOk()
            ->assertSee('Rooms: AIMLA (aimla)')
            // The rename form edits the floor's own name.
            ->assertSee('name="name" type="text" required value="aimla"', false)
            ->assertSee('Shown as <strong>AIMLA</strong>', false)
            ->assertSee('nameless (on no floor)')
            ->assertDontSee('nameless (nameless');
    }

    public function test_the_migration_names_each_unnamed_room_after_its_one_room_floor_and_down_clears_only_those(): void
    {
        $this->rooms(['solo-agents' => null, 'aimla' => null, 'left' => null, 'right' => null, 'kept' => 'Kept', 'loose' => null]);
        $this->save([
            ['name' => 'The Burrow', 'rooms' => ['solo-agents' => ['form' => 'open']]],
            ['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]],
            ['name' => 'Shared', 'rooms' => ['left' => ['form' => 'open'], 'right' => ['form' => 'open']]],
            ['name' => 'Elsewhere', 'rooms' => ['kept' => ['form' => 'open']]],
        ]);
        $version = Layouts::version();
        $migration = require database_path('migrations/2026_12_23_000000_name_each_room_by_its_floor.php');

        $names = fn (): array => DB::table('installs')->whereIn('install_id', ['solo-agents', 'aimla', 'left', 'right', 'kept', 'loose'])
            ->orderBy('install_id')->pluck('display_name', 'install_id')->all();

        $migration->up();
        $this->assertSame(['aimla' => null, 'kept' => 'Kept', 'left' => null, 'loose' => null, 'right' => null, 'solo-agents' => 'The Burrow'], $names());
        // The layout is read and never written.
        $this->assertSame($version, Layouts::version());

        $page = $this->actingAs($this->operator())->get(route('admin.agents.index'))->assertOk();
        $page->assertSee('>The Burrow (solo-agents)</option>', false)->assertDontSee('solo-agents (solo-agents)');

        $migration->up();
        $this->assertSame('The Burrow', $names()['solo-agents']);

        $migration->down();
        $this->assertSame(['aimla' => null, 'kept' => 'Kept', 'left' => null, 'loose' => null, 'right' => null, 'solo-agents' => null], $names());
    }

    public function test_the_migration_runs_on_a_store_with_no_layout(): void
    {
        $this->rooms(['aimla' => null]);
        $migration = require database_path('migrations/2026_12_23_000000_name_each_room_by_its_floor.php');

        $migration->up();
        $migration->down();

        $this->assertNull(DB::table('installs')->where('install_id', 'aimla')->value('display_name'));
    }
}
