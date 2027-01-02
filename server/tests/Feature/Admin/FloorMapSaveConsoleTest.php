<?php

namespace Tests\Feature\Admin;

use App\Floor\FloorMap;
use App\Floor\Floors;
use App\Floor\InvalidFloorMap;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Saving a room's map through the console's form: what is stored, what each refusal says, and what the save tells the
 * operator about the desks (`docs/design/FLOOR.md § 10.1`, § 10.3).
 */
class FloorMapSaveConsoleTest extends TestCase
{
    use AuthorsRoomMaps;
    use RefreshDatabase;
    use SeesAConvertedInstant;

    public function test_a_map_is_authored_for_an_install_the_snapshot_renders(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->author(self::INSTALL, FloorMapFixture::valid(12))
            ->assertRedirect(route('admin.floors.index'))
            ->assertSessionHasNoErrors();

        $row = DB::table('floors')->where('install_id', self::INSTALL)->first();

        $this->assertNotNull($row);
        $this->assertSame('ops@example.com', $row->updated_by);

        // Stored VERBATIM: the bytes an operator authored are the bytes the store holds, so the
        // desk slots the renderer reads are the ones Tiled exported and not a re-encoding of them.
        $this->assertSame(FloorMapFixture::valid(12), $row->map);

        // The floors list says when, through the one converter.
        $this->assertSeesConvertedInstant(
            $this->actingAs($this->operator())->get(route('admin.floors.index'))->assertOk(),
            $row->updated_at,
        );
    }

    public function test_authoring_is_refused_for_an_install_the_snapshot_does_not_render(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->author('no-such-install', FloorMapFixture::valid())
            ->assertSessionHasErrors('install_id');

        $this->assertSame(0, DB::table('floors')->count());
    }

    public function test_authoring_twice_replaces_the_map_rather_than_adding_a_second_floor(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();
        $this->author(self::INSTALL, FloorMapFixture::valid(20))->assertSessionHasNoErrors();

        $this->assertSame(1, DB::table('floors')->where('install_id', self::INSTALL)->count());
        $this->assertSame(20, FloorMap::parse(DB::table('floors')->value('map'))->slots);
    }

    public function test_the_slot_count_is_derived_from_the_map_and_never_stored(): void
    {
        // The derivation, over two maps that differ in nothing but their desk objects.
        $this->assertSame(12, FloorMap::parse(FloorMapFixture::valid(12))->slots);
        $this->assertSame(7, FloorMap::parse(FloorMapFixture::valid(7))->slots);

        // And no column carries it, so the number on the page cannot drift from the map it
        // describes: there is one home for `S` and it is the map itself.
        $this->assertNotContains('slot_count', Schema::getColumnListing('floors'));
        $this->assertNotContains('slots', Schema::getColumnListing('floors'));

        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(7))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->get(route('admin.floors.index'))
            ->assertOk()
            ->assertSee('7 desk slots');
    }

    /**
     * @return array<string, array{0: string, 1: string}> name => [document, the phrase the
     *                                                    refusal must name]
     */
    public static function refusedMaps(): array
    {
        return [
            'base64 tile layer' => [FloorMapFixture::base64Layer(), 'base64'],
            'base64 layer inside a group' => [FloorMapFixture::base64LayerInsideAGroup(), 'base64'],
            'compressed tile layer' => [FloorMapFixture::compressedLayer(), 'zlib'],
            'embedded tileset image' => [FloorMapFixture::embeddedTilesetImage(), 'data:'],
            'no desks layer' => [FloorMapFixture::noDesksLayer(), 'desks'],
            'two desks layers' => [FloorMapFixture::twoDesksLayers(), 'desks'],
            'empty desks layer' => [FloorMapFixture::emptyDesksLayer(), 'desks'],
            'infinite map' => [FloorMapFixture::infinite(), 'infinite'],
            'the .tmx spelling' => [FloorMapFixture::tmx(), 'JSON'],
            'not a map at all' => ['{"type":"tileset"}', 'map'],
            'not json' => ['not json at all', 'JSON'],

            // § 10.3's table names THIS suite as the one that "watches each refusal go red against the
            // same map with one property changed", so a row of that table with no case here is a rule the
            // console claims and nobody has watched refuse.
            'a grid with no tile width' => [FloorMapFixture::noTileWidth(), 'tilewidth'],
            'a projection the floor does not draw' => [FloorMapFixture::isometric(), 'isometric'],
            'a desk slot past the grid' => [FloorMapFixture::deskOutsideTheGrid(), 'wholly inside'],
            'a desk slot carrying a property' => [FloorMapFixture::deskWithProperties(), 'may carry only `reserved_for`'],

            // `reserved_for`, the allowlist's one name, and the ways to misuse it.
            // The control they mutate is `test_a_map_reserving_one_desk_for_a_role_is_saved_and_listed`.
            'two reserved desks' => [FloorMapFixture::twoReservedDesks(), 'id 3 and id 6 are both reserved'],
            'a reservation that is not a string' => [FloorMapFixture::reservedForAsABool(), 'is a Tiled `bool` property'],
            'a reservation that is not a role name' => [FloorMapFixture::reservedForNotARoleName(), 'it must be a role name such as `pm`'],
            'a reserved desk with no id' => [FloorMapFixture::reservedDeskWithNoId(), 'is reserved and declares no `id`'],
            'a reserved desk whose id is not its own' => [FloorMapFixture::reservedDeskWithADuplicateId(), 'another desk slot declares `id` 3 too'],
            'a tileset the repository does not ship' => [FloorMapFixture::unshippedTileset(), 'does not ship'],
        ];
    }

    /**
     * ⛔ THE CONTROL IS `test_a_map_is_authored_for_an_install_the_snapshot_renders` ABOVE: every
     * document below is the valid map with ONE property changed, so a refusal here is a refusal of
     * that property and not of a document the validator never liked.
     */
    #[DataProvider('refusedMaps')]
    public function test_a_map_that_breaks_a_clause_is_refused_and_nothing_is_stored(string $document, string $phrase): void
    {
        $this->provisionSeat('aimla-pm');

        $this->author(self::INSTALL, $document)->assertSessionHasErrors('map');

        $this->assertSame(0, DB::table('floors')->count(), 'a refused map was stored anyway');

        // The refusal NAMES what it refused. A generic "invalid map" leaves an operator with a
        // Tiled export and no idea which setting to change.
        try {
            FloorMap::parse($document);
            $this->fail('the parser accepted a document the route refused');
        } catch (InvalidFloorMap $e) {
            $this->assertStringContainsStringIgnoringCase($phrase, $e->getMessage());
        }
    }

    /**
     * THE CONTROL for the reservation refusals above — the valid map with `id 3`
     * reserved for `pm`, saved through the form, then named on the revisions page and in the save
     * result beside `S`, before and after.
     */
    public function test_a_map_reserving_one_desk_for_a_role_is_saved_and_listed(): void
    {
        $this->provisionSeat('aimla-pm');

        $this->author(self::INSTALL, FloorMapFixture::valid())->assertSessionHasNoErrors();
        $this->assertStringContainsString('Reserved desk: none.', (string) session('status'));

        $this->author(self::INSTALL, FloorMapFixture::reservedDesk())
            ->assertRedirect(route('admin.floors.index'))
            ->assertSessionHasNoErrors();
        $this->assertSame(FloorMapFixture::reservedDesk(), Floors::forInstall(self::INSTALL)->map);
        $this->assertStringContainsString('Reserved desk: id 3 for pm; it was none before.', (string) session('status'));

        $moved = FloorMapFixture::encode(FloorMapFixture::decodedReserved(index: 5));
        $this->author(self::INSTALL, $moved)->assertSessionHasNoErrors();
        $this->assertStringContainsString('Reserved desk: id 6 for pm; it was id 3 for pm before.', (string) session('status'));

        $repainted = FloorMapFixture::decodedReserved(index: 5);
        $repainted['layers'][0]['data'][0] = 7;
        $this->author(self::INSTALL, FloorMapFixture::encode($repainted))->assertSessionHasNoErrors();
        $this->assertStringContainsString('Reserved desk: id 6 for pm, unchanged.', (string) session('status'));

        $this->actingAs($this->operator())
            ->get(route('admin.floors.revisions', self::INSTALL))
            ->assertOk()
            ->assertSee('Reserved desk')
            ->assertSee('reserved: id 6 for pm')
            ->assertSee('reserved: id 3 for pm')
            ->assertSee('reserved: none');
    }

    public function test_a_map_over_the_size_cap_is_refused_by_its_measured_size(): void
    {
        $map = FloorMapFixture::decoded();
        $map['layers'][0]['data'] = array_fill(0, FloorMap::MAX_BYTES, 1);

        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::encode($map))->assertSessionHasErrors('map');

        $this->assertSame(0, DB::table('floors')->count());
    }

    public function test_a_save_that_changes_the_slot_count_says_every_desk_in_the_room_has_moved(): void
    {
        // § 10.3: "a save that changes `S` re-slots EVERY desk in that room — the slot function is
        // `h mod S` — and the console shows `S` before and after a save for exactly that reason; a
        // save that keeps `S` moves no desk." Both halves, because the second is what makes the
        // first a measurement rather than a sentence that is always on the page.
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();

        $this->author(self::INSTALL, FloorMapFixture::valid(8));

        $this->assertStringContainsString('declared 12 before', (string) session('status'));
        $this->assertStringContainsString('EVERY desk', (string) session('status'));

        // A save that keeps `S`: same count, different tiles.
        $repainted = FloorMapFixture::decoded(8);
        $repainted['layers'][0]['data'][0] = 7;

        $this->author(self::INSTALL, FloorMapFixture::encode($repainted));

        $this->assertStringContainsString('no desk moved', (string) session('status'));
    }

    public function test_a_no_op_save_comes_back_on_the_form_rather_than_as_a_five_hundred(): void
    {
        // § 6.11's no-op refusal is thrown by the STORE, not by the form's validation rule — it is
        // a fact about what is already current and not about the document. It still has to reach
        // the operator the way every other refusal does.
        $this->provisionSeat('aimla-pm');
        $this->author(self::INSTALL, FloorMapFixture::valid(12))->assertSessionHasNoErrors();

        $this->author(self::INSTALL, FloorMapFixture::valid(12))
            ->assertRedirect()
            ->assertSessionHasErrors('map');

        $this->assertSame(1, (int) Floors::forInstall(self::INSTALL)->map_version);
    }

    public function test_an_overlap_refused_at_a_maps_write_comes_back_on_the_form_naming_both_rooms(): void
    {
        // ⛔ § 6.11's SECOND WRITE SITE, at the surface: the operator is editing a ROOM and the
        // refusal is about the FLOOR it sits on, so the message has to name the other room or
        // there is nothing to act on.
        $this->provisionSeat('sola-solo', 'sola');
        $this->provisionSeat('zeta-solo', 'zeta');

        $this->author('sola', FloorMapFixture::sized(15, FloorMapFixture::boxRows()))->assertSessionHasNoErrors();
        $this->author('zeta', FloorMapFixture::sized(15, FloorMapFixture::boxRows()))->assertSessionHasNoErrors();

        $this->composeTheBuilding([['name' => 'sola', 'rooms' => [
            'sola' => ['form' => 'office', 'origin' => ['x' => 0, 'y' => 0]],
            'zeta' => ['form' => 'office', 'origin' => ['x' => 480, 'y' => 0]],
        ]]]);

        $this->actingAs($this->operator())
            ->patch(route('admin.floors.update', 'sola'), ['map' => FloorMapFixture::sized(16, FloorMapFixture::boxRows())])
            ->assertRedirect()
            ->assertSessionHasErrors('map');

        $this->assertStringContainsString(
            'zeta',
            (string) session('errors')->first('map'),
            'the refusal did not name the room the save would have overlapped',
        );
    }
}
