<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * `sessions.turn_opened_at`, the time of the prompt that opened the session's newest turn
 * (`docs/design/FLEET-STATE.md § 4.11`), spelled as § 6.4's DDL declares it.
 *
 * `turn_started_at` is copied into it, because it is the lower bound of every seat's step: left null, every
 * desk would lose its step until its next turn opened, and a turn in flight would never get one, because
 * its next prompt continues it.
 *
 * The last statement gives a turn closed offline, in a session the seat then ended, the mark
 * `Projector::sessionEnd()` writes for it, so the next prompt there opens a turn. The sweeper ends every
 * session whose turn it closes as `closed_by = server_offline`, so `wire` beside its mark is a later
 * `session.end`.
 *
 * `ALGORITHM=INSTANT` is in the SQL: the server adds a nullable column without copying the table, and the
 * statement fails rather than falling back to a copy.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE sessions ADD COLUMN turn_opened_at DATETIME(3) NULL AFTER turn_started_at, ALGORITHM=INSTANT');
        DB::statement('UPDATE sessions SET turn_opened_at = turn_started_at WHERE turn_started_at IS NOT NULL');
        DB::statement("UPDATE sessions SET turn_close_source = 'session_close' WHERE turn_close_source = 'server_offline' AND closed_by = 'wire'");
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE sessions DROP COLUMN turn_opened_at');
    }
};
