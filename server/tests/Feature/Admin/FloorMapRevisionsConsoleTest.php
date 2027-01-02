<?php

namespace Tests\Feature\Admin;

use App\Building\Revisions;
use App\Floor\FloorMap;
use App\Floor\Floors;
use App\Fold\Clock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * ⛔ THE MODULE THAT STANDS IN FOR VERSION CONTROL, driven through the pages rather than through the store
 * (`Tests\Feature\Building\TheAuthoredStoreKeepsEveryRevisionTest` holds the store's own properties). What this class
 * proves is that the three things `docs/design/FLEET-STATE.md § 6.11` says an operator gets back — blame, diff, revert —
 * are actually REACHABLE, and that a removal is one more revision: a store with perfect history behind a page nobody
 * can open gives back none of them.
 */
class FloorMapRevisionsConsoleTest extends TestCase
{
    use AuthorsRoomMaps;
    use RefreshDatabase;
    use SeesAConvertedInstant;

    /** A restore runs the reservation refusals a save does. */
    public function test_restoring_a_revision_with_two_reserved_desks_is_refused_naming_both(): void
    {
        $this->provisionSeat('aimla-pm');

        // A revision the console would now refuse can only exist one way — written before the
        // rule — so it is planted in the log as the store holds one, beside a passing one of the
        // same shape, and then the room is given a current map.
        $plant = fn (int $revision, string $document) => DB::table('authored_revisions')->insert([
            'kind' => Revisions::ROOM_MAP,
            'subject' => self::INSTALL,
            'revision' => $revision,
            'document' => $document,
            'restored_from' => null,
            'authored_by' => 'an operator before the rule',
            'authored_at' => Clock::sql(now()),
            'furniture_box' => null,
        ]);
        $plant(1, FloorMapFixture::twoReservedDesks());
        $plant(2, FloorMapFixture::reservedDesk());
        $this->author(self::INSTALL, FloorMapFixture::valid(8))->assertSessionHasNoErrors();
        $this->assertSame(3, (int) Floors::forInstall(self::INSTALL)->map_version);

        $this->actingAs($this->operator())
            ->post(route('admin.floors.restore', [self::INSTALL, 1]))
            ->assertRedirect(route('admin.floors.revisions', self::INSTALL))
            ->assertSessionHasErrors('revision');

        $this->assertStringContainsString(
            'Desk slots id 3 and id 6 are both reserved; a room has one reserved desk.',
            (string) session('errors')->first('revision'),
        );
        $this->assertSame(3, (int) Floors::forInstall(self::INSTALL)->map_version);

        // THE CONTROL: the planted revision with ONE reservation restores.
        $this->actingAs($this->operator())
            ->post(route('admin.floors.restore', [self::INSTALL, 2]))
            ->assertSessionHasNoErrors();
        $this->assertSame(4, (int) Floors::forInstall(self::INSTALL)->map_version);
        $this->assertSame(['name' => 'id 3', 'role' => 'pm'], FloorMap::parse(Floors::forInstall(self::INSTALL)->map)->reserved);
    }

    public function test_removing_a_floor_removes_the_authored_map_and_touches_nothing_else(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid())->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->post(route('admin.floors.remove', self::INSTALL))
            ->assertRedirect(route('admin.floors.index'))
            ->assertSessionHasNoErrors();

        $this->assertSame(0, DB::table('floors')->count());
        $this->assertSame('ops@example.com', Revisions::get(Revisions::ROOM_MAP, self::INSTALL, 2)->authored_by);

        // The install and its seats are the fleet's, not the console's: removing an authored map
        // removes an authored artifact and no fleet state at all.
        $this->assertSame(1, DB::table('installs')->where('install_id', self::INSTALL)->count());
        $this->assertSame(1, DB::table('seats')->whereNull('retired_at')->count());
    }

    public function test_removing_a_floor_that_has_no_map_is_a_named_refusal_not_a_silent_ok(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->actingAs($this->operator())
            ->post(route('admin.floors.remove', self::INSTALL))
            ->assertRedirect(route('admin.floors.index'))
            ->assertSessionHasErrors('floor');
    }

    public function test_the_revisions_page_lists_every_save_with_its_author_and_its_slot_count(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $this->author(self::INSTALL, FloorMapFixture::valid(8))->assertSessionHasNoErrors();

        $page = $this->actingAs($this->operator())
            ->get(route('admin.floors.revisions', self::INSTALL))
            ->assertOk()
            ->assertSee('ops@example.com')
            ->assertSee('current')
            // `S` before and after, which is what re-slots every desk in the room (§ 10.3).
            ->assertSee('12')
            ->assertSee('8');

        // The current map's save and every revision's, through the one converter.
        $this->assertSeesConvertedInstant($page, DB::table('floors')->where('install_id', self::INSTALL)->value('updated_at'));

        foreach ([1, 2] as $revision) {
            $this->assertSeesConvertedInstant($page, Revisions::get(Revisions::ROOM_MAP, self::INSTALL, $revision)->authored_at);
        }
    }

    public function test_the_diff_page_names_the_layer_that_moved_and_the_slot_count_on_both_sides(): void
    {
        $this->provisionSeat('aimla-pm');

        $repainted = FloorMapFixture::decoded(12);
        $repainted['layers'][0]['data'][0] = 7;

        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $this->author(self::INSTALL, FloorMapFixture::encode($repainted))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->get(route('admin.floors.diff', self::INSTALL).'?from=1&to=2')
            ->assertOk()
            ->assertSee('room')
            ->assertSee('changed');
    }

    public function test_a_revision_is_exported_as_the_document_that_was_authored(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();

        $response = $this->actingAs($this->operator())
            ->get(route('admin.floors.export', [self::INSTALL, 1]))
            ->assertOk()
            ->assertHeader('Content-Disposition', 'attachment; filename="aimla-r1.tmj"')
            ->assertHeader('Content-Type', 'application/json; charset=utf-8');

        // § 6.11: the export is "the operator's own copy against a lost store", so it is the
        // document BYTE FOR BYTE and not a re-encoding of what this application parsed out of it.
        $this->assertSame(FloorMapFixture::valid(12), $response->getContent());
    }

    public function test_a_diff_naming_a_revision_this_room_never_had_is_a_404_and_one_naming_none_is_refused(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();

        $diff = route('admin.floors.diff', self::INSTALL);

        $this->actingAs($this->operator())->get($diff.'?from=1&to=9')->assertNotFound();
        $this->actingAs($this->operator())->get($diff.'?from=9&to=1')->assertNotFound();
        $this->actingAs($this->operator())->get($diff.'?from=1')->assertSessionHasErrors('to');
    }

    public function test_the_revisions_page_offers_the_first_revision_against_the_latest_once_there_are_two(): void
    {
        $this->provisionSeat('aimla-pm');
        $page = fn (): TestResponse => $this->actingAs($this->operator())->get(route('admin.floors.revisions', self::INSTALL));

        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $page()->assertOk()->assertDontSee('Compare two revisions');

        $this->author(self::INSTALL, FloorMapFixture::valid(8))->assertSessionHasNoErrors();
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $page()->assertOk()
            ->assertSee('action="'.route('admin.floors.diff', self::INSTALL).'"', false)
            ->assertSeeInOrder(['name="from"', 'value="1"', 'name="to"', 'value="3"'], false);
    }

    public function test_restoring_from_the_page_writes_a_forward_revision_and_says_so(): void
    {
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $this->author(self::INSTALL, FloorMapFixture::valid(8))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->post(route('admin.floors.restore', [self::INSTALL, 1]))
            ->assertRedirect(route('admin.floors.revisions', self::INSTALL))
            ->assertSessionHas('status');

        $this->assertSame(3, (int) Floors::forInstall(self::INSTALL)->map_version);
        $this->assertSame('ops@example.com', Revisions::get(Revisions::ROOM_MAP, self::INSTALL, 3)->authored_by);
        $this->assertSame(12, FloorMap::parse(Floors::forInstall(self::INSTALL)->map)->slots);
    }
}
