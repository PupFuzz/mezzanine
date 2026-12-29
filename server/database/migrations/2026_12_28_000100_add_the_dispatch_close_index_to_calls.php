<?php

use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * `calls` gains `ix_dispatch_closed (is_dispatch, closed_received_at)`, the index `App\Stats\Collector`
 * finds helpers through (`docs/design/FLEET-STATE.md § 6.4`): those still open, and those the server saw
 * close at or after a given time. No other index finds a call by when the server saw it close, and
 * without `is_dispatch` leading it the read would walk every ordinary tool call closed since.
 *
 * `ALGORITHM=INPLACE, LOCK=NONE` is in the SQL (§ 6.9 rule 1): the server builds the index without copying
 * the table and without blocking the fold's writes, and fails the migration if it cannot. `LOCK=NONE` still
 * waits, briefly at the start and at the end, for any open transaction on `calls`.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(sprintf(
            'ALTER TABLE calls ADD INDEX %s (is_dispatch, closed_received_at), ALGORITHM=INPLACE, LOCK=NONE',
            Ddl::index('calls', 'ix_dispatch_closed'),
        ));
    }

    public function down(): void
    {
        DB::statement(sprintf('ALTER TABLE calls DROP INDEX %s', Ddl::index('calls', 'ix_dispatch_closed')));
    }
};
