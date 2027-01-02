<?php

use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * `calls` gains `ix_step (seat_ref, opened_at)`, the index `StateRecompute::stepCall()` reads through
 * (`docs/design/FLEET-STATE.md § 4.11`, § 6.4).
 *
 * That read runs on every fold of a seat and for every seat on every sweeper pass. The index bounds it
 * to the calls since the seat's newest turn opened and hands them over newest first; no other index orders a
 * seat's calls by `opened_at`, so without it the read sorts the seat's whole history.
 *
 * `ALGORITHM=INPLACE, LOCK=NONE` is in the SQL (§ 6.9 rule 1: `INPLACE` for a secondary index): the
 * server builds the index without copying the table and without blocking the fold's writes, and fails
 * the migration if it cannot. `LOCK=NONE` still takes a brief exclusive metadata lock at the start and
 * at the end, so it waits there for any open transaction on `calls`.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(sprintf(
            'ALTER TABLE calls ADD INDEX %s (seat_ref, opened_at), ALGORITHM=INPLACE, LOCK=NONE',
            Ddl::index('calls', 'ix_step'),
        ));
    }

    public function down(): void
    {
        DB::statement(sprintf('ALTER TABLE calls DROP INDEX %s', Ddl::index('calls', 'ix_step')));
    }
};
