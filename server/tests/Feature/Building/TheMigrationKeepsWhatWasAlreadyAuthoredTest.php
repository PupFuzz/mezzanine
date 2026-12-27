<?php

namespace Tests\Feature\Building;

use App\Building\Revisions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Admin\FloorMapFixture;
use Tests\TestCase;

/**
 * ⛔ WHAT card#9208's MIGRATION MUST NOT SILENTLY DROP, exercised against the migration
 * itself rather than against a description of it.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * **Every `floors` row that already existed gets a revision behind it.**
 * `docs/design/FLEET-STATE.md § 6.11`: "the migration that adds `map_version` seeds one `room_map`
 * revision 1 per `floors` row from the row's own `map`, `updated_by` and `updated_at`, so the
 * invariant *no current row without a revision behind it* holds from the first migration onward."
 * Without it the console's RESTORE has nothing to offer for exactly the rooms an operator has been
 * drawing longest.
 *
 * ⚠ WHY IT RUNS THE MIGRATION BY HAND. `RefreshDatabase` has already applied it to an EMPTY
 * database, where the seed has nothing to do — which is the state every other test sees and is
 * exactly the state in which this migration's interesting half is unreachable. So the test takes
 * the schema back down, puts the *before* state in place, and brings it up again.
 *
 * ⚠ AND WHY IT CLEANS UP EXPLICITLY. DDL implicitly commits on MySQL/MariaDB, so the transaction
 * `RefreshDatabase` wraps a test in cannot roll this one back — and MariaDB, the store production
 * runs, is the only store this suite runs on (card#9328). The rows are therefore removed here
 * rather than left to a rollback that does not happen.
 */
class TheMigrationKeepsWhatWasAlreadyAuthoredTest extends TestCase
{
    use RefreshDatabase;

    private function migration(): object
    {
        return require database_path('migrations/2026_09_12_000100_create_the_authored_building_store.php');
    }

    protected function tearDown(): void
    {
        DB::table('authored_revisions')->delete();
        DB::table('building_layout')->delete();
        DB::table('floors')->delete();

        parent::tearDown();
    }

    public function test_a_map_authored_before_the_store_existed_gains_revision_one_from_its_own_row(): void
    {
        $migration = $this->migration();
        $migration->down();

        DB::table('floors')->insert([
            'install_id' => 'aimla',
            'map' => FloorMapFixture::valid(12),
            'updated_by' => 'someone-else@example.com',
            'created_at' => '2026-09-01 10:00:00.000',
            'updated_at' => '2026-09-02 11:30:00.000',
        ]);

        $migration->up();

        $revision = Revisions::get(Revisions::ROOM_MAP, 'aimla', 1);

        $this->assertNotNull($revision, 'the pre-existing map has no revision behind it');
        $this->assertSame(FloorMapFixture::valid(12), $revision->document);

        // ⛔ FROM THE ROW'S OWN VALUES, not from the migration's clock or from the operator running
        // it: the revision records what actually happened, and a *blame* that named whoever
        // deployed would be worse than no blame at all.
        $this->assertSame('someone-else@example.com', $revision->authored_by);
        $this->assertStringStartsWith('2026-09-02 11:30:00', (string) $revision->authored_at);

        // And the current row points at it — § 6.4: "`map_version` = authored_revisions.revision
        // of the row this IS".
        $this->assertSame(1, (int) DB::table('floors')->where('install_id', 'aimla')->value('map_version'));
    }
}
