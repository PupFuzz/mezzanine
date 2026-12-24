<?php

use App\Fold\Clock;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.3`'s commit-order gate: the one `plane_state` row every transaction that
 * publishes to `feed_outbox` locks before its INSERT (`App\Feed\Outbox`).
 *
 * ⛔ IT IS NAMED TO RUN DIRECTLY AFTER `feed_outbox` IS CREATED, because a migration can publish:
 * `2026_11_11_000000_name_every_floor` saves a layout, and a store upgraded across both would stop there
 * if this row came later. Migrations run in name order, so a store that has already run the later ones
 * still runs this one, whenever it arrives.
 *
 * `down()` KEEPS THE ROW for the same reason: that migration's own `down()` publishes too. The row goes
 * with `plane_state`, and no reader of that table asks for it.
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

    public function down(): void {}
};
