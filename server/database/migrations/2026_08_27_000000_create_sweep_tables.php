<?php

use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The store tables and columns the SWEEPER writes — `docs/design/FLEET-STATE.md § 2.1`'s third
 * process — as § 6.4 declares them: `seat_predicates`, `plane_state` and
 * `sessions.compaction_open_received_at`. The block comment on each of the last two says which
 * section REQUIRES the fact and why no other column can carry it.
 */
return new class extends Migration
{
    public function up(): void
    {
        // ── § 6.4's verbatim DDL ─────────────────────────────────────────────────────────────
        Schema::create('seat_predicates', function (Blueprint $table) {
            // seat_ref 0 is a RESERVED SENTINEL for the fleet-wide row, NOT a real row in `seats`,
            // and there is deliberately no FK, because the population is "predicates", not "seats".
            // A fleet-wide predicate has no seat and inventing a fake seat row for it would put a
            // non-existent desk on the floor (§ 6.4).
            $table->unsignedInteger('seat_ref');
            Ddl::ascii($table->string('name', 48));
            $table->unsignedBigInteger('true_count')->default(0);
            $table->unsignedBigInteger('false_count')->default(0);
            $table->dateTime('last_true_at', 3)->nullable();
            $table->dateTime('last_false_at', 3)->nullable();
            $table->dateTime('alarm_since', 3)->nullable();

            /*
             * § 5 states four of its criteria over a window — "across ≥ 5,760 evaluations in a
             * rolling 7 days" (two of them), "0 % or 100 % across ≥ 200 in a rolling 24 h", "≥ 5 %
             * server-closed across ≥ 1,000 in 24 h" — and the five columns above cannot express any
             * of them: two histories with opposite truth values produce a BYTE-IDENTICAL row (250
             * clean turns inside a day, versus 249 spread over a month plus one an hour ago). The
             * columns below carry that evidence, and `App\Sweep\Predicates` reads them.
             */

            // THE CONSTANCY EVIDENCE. The run's BRANCH is deliberately NOT a column: it is derived
            // from the two `last_*_at` timestamps by `Predicates::priorBranch()`, and a stored
            // copy would be a second spelling of one fact, free to disagree with the first.
            $table->unsignedBigInteger('run_length')->default(0);
            $table->dateTime('run_started_at', 3)->nullable();

            // THE SHARE EVIDENCE — a TUMBLING window and the last COMPLETED one. Written for
            // `call_closed_by_wire` alone: it is § 5's only criterion whose evidence is a windowed
            // COUNT rather than a run, and maintaining a window for the other five would be stored
            // state nothing reads. `prev_start` is what lets a READER tell a completed window from
            // a stale one without writing (`Predicates::rolled()`).
            $table->dateTime('window_start', 3)->nullable();
            $table->unsignedBigInteger('window_true')->default(0);
            $table->unsignedBigInteger('window_false')->default(0);
            $table->dateTime('prev_start', 3)->nullable();
            $table->unsignedBigInteger('prev_true')->default(0);
            $table->unsignedBigInteger('prev_false')->default(0);

            $table->primary(['seat_ref', 'name']);
        });

        /*
         * § 8.2.4 declares `sweep_last_run_at` as a field of the fleet health object — "server
         * clock; `null` before the sweeper's first pass" — and § 6.7 makes a dead purge visible in
         * `purge_last_run_at`. Both are fleet-scoped, and no other table is a home for them:
         * `global_counters` is fleet-scoped but its payload column is a `BIGINT UNSIGNED` the whole
         * of § 7.2 defines as a MONOTONIC COUNTER, and putting a millisecond epoch in it would be
         * one column answering two different questions.
         *
         * So the fact gets the smallest home that stores a timestamp AS a timestamp. Absence of a
         * row IS the `null` § 8.2.4 declares for "before the sweeper's first pass", so the null has
         * one meaning and no sentinel value carries it.
         */
        Schema::create('plane_state', function (Blueprint $table) {
            Ddl::ascii($table->string('name', 48))->primary();
            $table->dateTime('at', 3);
        });

        /*
         * § 4.6 bounds an open compaction at "**15 min** after the `compaction.start` RECEIPT — the
         * ordinary orphan ceiling reused", and § 4.7's whole table exists to say that a TIMEOUT is
         * measured on the server clock: "a timeout is a statement about how long *we* have waited.
         * Measuring it on the seat's clock makes a +10-minute skewed seat's calls expire on arrival
         * and a −10-minute one's expire ten minutes late."
         *
         * `compaction_open_since` holds the `compaction.start`'s `event_time`, because that column
         * is the NARRATIVE fact ("this session has been compacting since 14:23:09.882" is the
         * seat's own claim) and § 4.7's last row keeps `event_time` for the narrative. This column
         * carries the receipt the ceiling is measured from.
         *
         * IT CANNOT BE WORKED AROUND. Re-deriving the receipt from `events` would put a per-seat
         * query for the seat's newest `compaction.start` on the sweeper's per-pass path, and it
         * would answer the wrong question after a re-open; reusing `compaction_open_since` would
         * silently switch the ceiling onto the SEAT's clock, which is the defect § 4.7 is a whole
         * table about. § 4.7 also explains why this is a plain receipt column and not a third
         * materialized `*_due_at`: it names the two due-times it materializes
         * (`calls.orphan_due_at`, `attention_requests.ceiling_at`) and this ceiling is not among
         * them.
         */
        Schema::table('sessions', function (Blueprint $table) {
            $table->dateTime('compaction_open_received_at', 3)->nullable()->after('compaction_open_since');
        });
    }

    public function down(): void
    {
        Schema::table('sessions', function (Blueprint $table) {
            $table->dropColumn('compaction_open_received_at');
        });

        Schema::dropIfExists('plane_state');
        Schema::dropIfExists('seat_predicates');
    }
};
