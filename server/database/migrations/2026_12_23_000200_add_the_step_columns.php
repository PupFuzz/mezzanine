<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The two columns behind the seat-object member `step` (`docs/design/FLEET-STATE.md § 4.11`), spelled
 * as § 6.4's DDL declares them:
 *
 *   `calls.purpose`             D1 § 6.5's `tool.start.data.purpose`: what the command is for, in the
 *                               words of the agent that ran it; `null` for every reporter that sends none
 *   `seat_state.step_call_ref`  the call that is the seat's step, placed after `longest_call_ref`
 *
 * No backfill. No stored event carries a purpose, and `StateRecompute` writes the pointer on every
 * pass, so the first sweeper pass after the migration fills it for every seat (§ 6.9 rule 2).
 *
 * `ALGORITHM=INSTANT` is in the SQL (§ 6.9 rule 1's posture): the server adds a nullable column without
 * copying the table, and the statement fails rather than falling back to a copy of `calls`.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE calls ADD COLUMN purpose VARCHAR(120) NULL AFTER descriptor_truncated, ALGORITHM=INSTANT');
        DB::statement('ALTER TABLE seat_state ADD COLUMN step_call_ref BIGINT UNSIGNED NULL AFTER longest_call_ref, ALGORITHM=INSTANT');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE seat_state DROP COLUMN step_call_ref');
        DB::statement('ALTER TABLE calls DROP COLUMN purpose');
    }
};
