<?php

namespace Tests\Feature\Admin;

use App\Building\Layouts;
use App\Building\Rooms;
use App\Floor\Floors;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Support\DrivesTheAccountForms;
use Tests\TestCase;

/**
 * `name[]=x` reaches a console form's controller as an array. Each arm sends every text field and select its form
 * has as a list and follows the refusal back to the form, because the page that shows the refused values again is
 * as able to fail on a list as the write is. The `must be a string` sentence is the field's own rule; the row
 * counts and documents say nothing was written.
 */
class AListInAConsoleFieldIsRefusedTest extends TestCase
{
    use DrivesTheAccountForms;
    use ProvisionsARoom;
    use RefreshDatabase;

    private const ROOM = 'aimla';

    protected function setUp(): void
    {
        parent::setUp();

        $this->actingAs(User::factory()->twoFactorConfirmed()->create(['name' => 'Before', 'email' => 'ops@example.com']));
    }

    /**
     * Submits the form from its own page and lands where the browser does.
     *
     * @param  array<string, mixed>  $fields
     * @param  list<string>  $refused  the fields' names as the messages spell them
     */
    private function refusedOn(string $page, string $method, string $action, array $fields, array $refused): TestResponse
    {
        $response = $this->from($page)->followingRedirects()->{$method}($action, $fields)->assertOk();

        foreach ($refused as $field) {
            $response->assertSee("The {$field} field must be a string.");
        }

        return $response;
    }

    public function test_the_create_user_form(): void
    {
        $this->refusedOn(route('admin.users.create'), 'post', route('admin.users.store'), [
            'name' => ['x'], 'email' => ['x'], 'role' => ['x'], 'password' => ['x'], 'password_confirmation' => ['x'],
        ], ['name', 'email', 'role', 'password'])->assertSee('Create a user');

        $this->assertSame(1, User::query()->count());
    }

    public function test_the_edit_user_form(): void
    {
        $user = User::query()->sole();

        $this->refusedOn(route('admin.users.edit', $user), 'patch', route('admin.users.update', $user), [
            'name' => ['x'], 'email' => ['x'], 'role' => ['x'], 'password' => ['x'], 'password_confirmation' => ['x'],
        ], ['name', 'email', 'role', 'password'])->assertSee('Edit user');

        $this->assertSame('Before', $user->fresh()->name);
    }

    public function test_the_create_room_form(): void
    {
        $this->refusedOn(route('admin.rooms.index'), 'post', route('admin.rooms.store'), [
            'key' => ['x'], 'name' => ['x'], 'floor' => ['x'],
        ], ['key', 'name', 'floor'])->assertSee('Create a room');

        $this->assertSame([], Rooms::live());
    }

    public function test_the_create_floor_form(): void
    {
        Rooms::create(self::ROOM, 'Aimla', null, 'suite');

        $this->refusedOn(route('admin.building.index'), 'post', route('admin.building.floors.store'), [
            'name' => ['x'], 'theme' => ['x'], 'room' => ['x'],
        ], ['name', 'theme', 'room'])->assertSee('Create a floor');

        $this->assertSame(0, Layouts::version());
    }

    public function test_the_issue_token_form(): void
    {
        $this->confirmPassword();
        $page = $this->get(route('admin.tokens.index'))->assertOk();
        preg_match('/name="issue_key" value="([^"]+)"/', (string) $page->getContent(), $key);

        $this->refusedOn(route('admin.tokens.index'), 'post', route('admin.tokens.issue'), [
            'issue_key' => $key[1], 'seat_id' => ['x'],
        ], ['seat id'])->assertSee('Issue a token');

        $this->assertSame(0, DB::table('ingest_tokens')->count());
    }

    public function test_the_building_layout_form(): void
    {
        $this->refusedOn(route('admin.layout.edit'), 'patch', route('admin.layout.update'), [
            'layout' => ['x'], 'base_layout_version' => ['x'],
        ], ['layout'])->assertSee('The base layout version field must be an integer.');

        $this->assertSame(0, Layouts::version());
    }

    /** The hidden revision opens as the current one, and a refusal of the document keeps the one that was sent. */
    public function test_the_building_layout_form_keeps_the_revision_it_was_sent(): void
    {
        $this->get(route('admin.layout.edit'))->assertOk()
            ->assertSee('name="base_layout_version" value="0"', false);

        $this->refusedOn(route('admin.layout.edit'), 'patch', route('admin.layout.update'), [
            'layout' => ['x'], 'base_layout_version' => '7',
        ], ['layout'])->assertSee('name="base_layout_version" value="7"', false);
    }

    public function test_the_author_a_map_form(): void
    {
        $this->provisionTheRoom(self::ROOM);

        $this->refusedOn(route('admin.floors.create'), 'post', route('admin.floors.store'), [
            'install_id' => ['x'], 'map' => ['x'],
        ], ['install id', 'map'])->assertSee('<textarea id="map"', false);

        $this->assertNull(Floors::forInstall(self::ROOM));
    }

    public function test_the_edit_a_map_form(): void
    {
        $this->provisionTheRoom(self::ROOM);
        $map = FloorMapFixture::valid();
        $this->post(route('admin.floors.store'), ['install_id' => self::ROOM, 'map' => $map])->assertSessionHasNoErrors();
        $stored = Floors::forInstall(self::ROOM)->map;

        $this->refusedOn(route('admin.floors.edit', self::ROOM), 'patch', route('admin.floors.update', self::ROOM), [
            'map' => ['x'],
        ], ['map'])->assertSee('<textarea id="map"', false);

        $this->assertSame($stored, Floors::forInstall(self::ROOM)->map);
    }
}
