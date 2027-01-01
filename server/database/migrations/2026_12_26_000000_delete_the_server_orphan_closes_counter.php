<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Deletes the stored `server_orphan_closes` rows. The sweeper counts an orphan close under
 * `orphan_timeout_closes` alone, which the same rows already hold with the same value. `seat_counters` is
 * never purged (docs/design/FLEET-STATE.md § 6.7) and the drill-down lists every row, so a row left behind
 * would show a number that never moves again.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('seat_counters')->where('name', 'server_orphan_closes')->delete();
    }

    /** Nothing to restore: the release before this one creates the row again at its next orphan close. */
    public function down(): void {}
};
