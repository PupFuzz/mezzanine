<?php

use App\Fold\Clock;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.3`'s commit-order gate: the one `plane_state` row every transaction that
 * publishes to `feed_outbox` locks before its INSERT (`App\Feed\Outbox`).
 *
 * `at` is the instant this ran, because the column is NOT NULL; nothing reads it. An existing row is kept,
 * so a re-run changes nothing.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('plane_state')->insertOrIgnore(['name' => 'feed_outbox_gate', 'at' => Clock::sql(now())]);
    }

    public function down(): void
    {
        DB::table('plane_state')->where('name', 'feed_outbox_gate')->delete();
    }
};
