<?php

use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The long-term record `mezzanine:stats` keeps (`docs/design/FLEET-STATE.md § 6.4`,
 * `docs/design/plan-16028-stats.md § 4`): counts and milliseconds per agent, in five-minute buckets and
 * in hours, and how much of each bucket was collected.
 *
 * Every measure is a sum, so an hour is its twelve buckets added up. A bucket start is a UTC `DATETIME`
 * on its boundary. The keys lead with it, which is the order the purge deletes in and a chart reads in.
 *
 * A sum over its column's range fails the insert, and with it every later run. A time added up over helpers
 * or asks has eight bytes; what bounds each four-byte column is in the plan's § 4.3.
 */
return new class extends Migration
{
    private const TIMES = ['seen_ms', 'working_ms', 'idle_ms', 'blocked_ms', 'stalled_ms'];

    private const COUNTS = [
        'helpers_started', 'turns', 'turns_errored', 'tool_calls', 'tool_calls_failed', 'asks', 'asks_answered',
        'compactions', 'sessions_started', 'late_events',
    ];

    public function up(): void
    {
        foreach (['stats_5m', 'stats_1h'] as $name) {
            Schema::create($name, function (Blueprint $table) {
                $table->dateTime('bucket_start');
                $table->unsignedInteger('seat_ref');

                foreach (self::TIMES as $column) {
                    $table->unsignedInteger($column)->default(0);
                }

                $table->unsignedBigInteger('helper_ms')->default(0);

                foreach (self::COUNTS as $column) {
                    $table->unsignedInteger($column)->default(0);
                }

                $table->unsignedBigInteger('ask_wait_ms')->default(0);

                $table->primary(['bucket_start', 'seat_ref']);
            });
        }

        foreach (['stats_dim_5m', 'stats_dim_1h'] as $name) {
            Schema::create($name, function (Blueprint $table) {
                $table->dateTime('bucket_start');
                $table->unsignedInteger('seat_ref');
                Ddl::ascii($table->string('dim', 16));
                // Compared byte for byte: under the store's case-insensitive collation two model labels that
                // differ only in case would be one key, and the second insert would fail.
                $table->string('label', 48)->collation('utf8mb4_bin');
                $table->unsignedInteger('n')->default(0);
                $table->unsignedBigInteger('ms')->default(0);

                $table->primary(['bucket_start', 'seat_ref', 'dim', 'label']);
            });
        }

        Schema::create('stats_coverage_5m', function (Blueprint $table) {
            $table->dateTime('bucket_start')->primary();
            $table->unsignedInteger('collected_ms');
        });

        Schema::create('stats_gaps', function (Blueprint $table) {
            $table->dateTime('from_at')->primary();
            $table->dateTime('to_at');
            Ddl::ascii($table->string('reason', 32));
        });
    }

    public function down(): void
    {
        foreach (['stats_gaps', 'stats_coverage_5m', 'stats_dim_1h', 'stats_dim_5m', 'stats_1h', 'stats_5m'] as $name) {
            Schema::dropIfExists($name);
        }
    }
};
