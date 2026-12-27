<?php

use App\Building\Revisions;
use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * THE AUTHORED BUILDING STORE — `docs/design/FLEET-STATE.md § 6.11` and § 6.4's DDL block,
 * card#9208's reversal of 2026-09-12. Two new tables and one new column on `floors`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHAT A ROW IS. `authored_revisions` is the APPEND-ONLY log of everything the console authors —
 * a room's map (`kind = room_map`, subject the room's `install_id`) and the building layout
 * (`kind = building_layout`, subject `''`). `building_layout` is the layout that is CURRENT, and
 * `floors` becomes the same thing for room maps: § 6.11's "the current table is a projection of
 * it". § 6.4's rule over this block is that "names are final; a builder may reorder columns and
 * add nothing", and nothing here adds a column that section does not declare.
 *
 * ⛔ ONE INVARIANT THIS MIGRATION MUST ESTABLISH, NOT JUST DECLARE, and it is about rows that
 * already exist: **no current row without a revision behind it.** § 6.11: "the migration that adds
 * `map_version` seeds one `room_map` revision 1 per `floors` row from the row's own `map`,
 * `updated_by` and `updated_at`, so the invariant holds from the first migration onward." Without
 * it, every map authored before this ran would be a room whose history starts with a hole, and the
 * console's *restore* would have nothing to offer for exactly the rooms an operator has been drawing
 * longest.
 *
 * ⛔ NO LAYOUT IS SEEDED, AND THAT IS A STATEMENT RATHER THAN AN OMISSION. § 8.7:
 * "`layout_version` is `0` with an empty `floors` when no layout was ever saved: today's
 * building, one floor per install." A seeded revision 1 carrying an empty document would claim an
 * operator pressed save, and *undo* would then have a revision to go back to that nobody made.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('authored_revisions', function (Blueprint $table) {
            $table->increments('id');

            // § 6.3 / § 6.4: an ENUM, because "the console is the only writer and it enumerates
            // the set, so an unknown kind is a bug to reject, not a value to record".
            $table->enum('kind', [Revisions::ROOM_MAP, Revisions::LAYOUT]);

            // The room's `install_id` for a `room_map`; `''` for the layout. § 6.4's comment
            // carries the no-collision argument: D1 § 3.1's slug is at least two characters long,
            // so no install can ever be named `''`. Same width and collation as
            // `floors.install_id` so the two compare without a coercion.
            Ddl::ascii($table->string('subject', 32));

            $table->unsignedInteger('revision');

            // NULL = a REMOVAL: the subject went back to its default (§ 6.11). A removed map is
            // as retrievable as an edited one precisely because the row stays and says so.
            $table->mediumText('document')->nullable();

            // The revision this one copies, when it is a restore. § 6.11: "history is never
            // rewritten, and *undo the restore* is itself a restore".
            $table->unsignedInteger('restored_from')->nullable();

            // `users.email` as the console holds it (255), matching `floors.updated_by`.
            $table->string('authored_by', 255);
            $table->dateTime('authored_at', 3);

            // § 6.4's key, and the backstop that makes revision numbering safe: two writers that
            // somehow read the same N cannot both insert N + 1.
            $table->unique(['kind', 'subject', 'revision'], Ddl::index('authored_revisions', 'uq_revision'));
        });

        Schema::create('building_layout', function (Blueprint $table) {
            // § 6.4: "always 1: the building has one layout". Not an auto-increment: the row's
            // identity is the constant, and an increment here would be a second layout waiting to
            // be inserted by a typo.
            $table->unsignedTinyInteger('id')->primary();

            $table->mediumText('document');
            $table->unsignedInteger('layout_version');
            $table->string('updated_by', 255);
            $table->dateTime('updated_at', 3);
        });

        // § 6.4's `CONSTRAINT ck_one_layout CHECK (id = 1)`, where the store has the syntax.
        // The branch dates from when the suite ran on SQLite, which cannot add a check constraint
        // to an existing table. SQLite is no longer a supported configuration (card#9328), so
        // every supported store takes it; the constraint is emitted for the engine production runs
        // — the same shape `App\Support\Ddl` takes for `ascii_bin` and for index names, and for
        // the same reason: the document's DDL is what the deployed store gets.
        if (in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            DB::statement('ALTER TABLE building_layout ADD CONSTRAINT ck_one_layout CHECK (id = 1)');
        }

        // ⛔ NULLABLE FIRST, BACKFILLED, THEN NOT NULL. § 6.4 declares `map_version INT UNSIGNED
        // NOT NULL`, and a NOT NULL column cannot be added to a table with rows without either a
        // default this schema does not declare or a value for every row — and the value for every
        // row is the revision this migration is about to write for it.
        Schema::table('floors', function (Blueprint $table) {
            $table->unsignedInteger('map_version')->nullable()->after('map');
        });

        $this->seedARevisionPerAuthoredMap();

        Schema::table('floors', function (Blueprint $table) {
            $table->unsignedInteger('map_version')->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('floors', function (Blueprint $table) {
            $table->dropColumn('map_version');
        });

        Schema::dropIfExists('building_layout');
        Schema::dropIfExists('authored_revisions');
    }

    /**
     * § 6.11's invariant: one `room_map` revision 1 per existing `floors` row, from that row's
     * own `map`, `updated_by` and `updated_at` — the row's own history, not a new authorship.
     */
    private function seedARevisionPerAuthoredMap(): void
    {
        foreach (DB::table('floors')->orderBy('install_id')->get() as $floor) {
            DB::table('authored_revisions')->insert([
                'kind' => Revisions::ROOM_MAP,
                'subject' => $floor->install_id,
                'revision' => 1,
                'document' => $floor->map,
                'restored_from' => null,
                'authored_by' => $floor->updated_by,
                'authored_at' => $floor->updated_at,
            ]);

            DB::table('floors')->where('id', $floor->id)->update(['map_version' => 1]);
        }
    }
};
