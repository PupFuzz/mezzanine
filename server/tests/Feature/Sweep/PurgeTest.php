<?php

namespace Tests\Feature\Sweep;

use App\Fold\Clock;
use App\Support\FixedWindow;
use App\Sweep\PlaneClock;
use App\Sweep\Purge;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 6.7` — retention, the purge, and THE CHAIN BETWEEN THEM.
 *
 * The chain is one inequality because all three numbers move together:
 *
 *     spool residency 8 days < dedup window 10 days < event retention 14 days
 *
 * and the test that matters most here is the one that watches the purge REFUSE rather than the ones
 * that watch it delete. AT-D2-17's RED is "set event retention to 7 days, purge, then re-deliver an
 * 8-day-old event → it inserts as new, the timeline double-counts it, and the ledger gains a second
 * open for a call that closed a week ago" — and § 2.2's posture for this path is why the refusal is
 * the correct direction: "Retaining too much costs disk; deleting on a broken assumption costs the
 * dedup guarantee. THE SAFE DIRECTION IS TO KEEP."
 */
class PurgeTest extends SweepTestCase
{
    /**
     * Every `Purge::PLAN` table has an index whose LEADING column is its retention column — card#9466.
     *
     * The purge's `DELETE … WHERE <column> < ? ORDER BY … LIMIT …` carries no `seat_ref`, so an index
     * that leads with `seat_ref` does not serve it, and without a leading one the steady-state pass
     * scans the table to find the few expired rows.
     *
     * ⛔ ASKED OF THE SCHEMA, NOT OF A QUERY PLAN. `EXPLAIN`'s chosen plan depends on the rows present
     * — on MariaDB 11.8.6, the drain's `DELETE` on `calls` with half its rows expired read `ix_orphan`
     * as a range at 20 rows and at 200,000, and at 2,000 rows walked `PRIMARY` in `id` order or
     * scanned the whole table, depending on the `ORDER BY` (card#9466 round 1) — so an `EXPLAIN`
     * assertion would answer about the fixture's row count rather than the schema. The index's existence is a fact about the schema alone. The table list
     * is `Purge::PLAN` itself, so a table added to the plan without an index reds here.
     */
    public function test_every_purge_plan_table_has_a_retention_leading_index(): void
    {
        $plan = $this->plan();

        $this->assertNotEmpty($plan);

        foreach ($plan as $table => $column) {
            $this->assertNotSame([], $this->retentionIndexKeys($table, $column), sprintf(
                '%s has no index whose leading column is its retention column (%s): the purge\'s '
                .'DELETE on that column has no index to seek through in the steady state.',
                $table,
                $column,
            ));
        }
    }

    /**
     * The drain deletes each plan table in the order of its retention index's own key — card#9466.
     *
     * Ordered by `id`, a batch's `ORDER BY` does not match the order of the index its `WHERE` ranges
     * over, so with a backlog each 5,000-row batch either sorted the expired range or walked `PRIMARY`
     * from the start of the table. Ordered by the index's full key, a batch is read off the index in
     * order and stops at the `LIMIT`.
     *
     * ⛔ ASKED OF THE STATEMENT THE PASS SENDS AND OF THE SCHEMA, NOT OF A QUERY PLAN — for the reason
     * the test above gives: which plan `ORDER BY id` gets depends on how many rows have expired, so an
     * `EXPLAIN` assertion at the suite's row counts could not red on it reliably. The expected key is
     * derived here from `information_schema.STATISTICS` — the index's columns, then the primary key,
     * which InnoDB carries at the end of every secondary index entry — so this test holds no copy of
     * the order `Purge` declares.
     */
    public function test_the_drain_orders_each_table_by_its_retention_index_key(): void
    {
        config(['cache.default' => 'database']);      // the `cache` drain runs for that store alone

        DB::flushQueryLog();
        DB::enableQueryLog();

        try {
            app(Purge::class)->pass();
        } finally {
            DB::disableQueryLog();
        }

        $sent = [];

        foreach (DB::getQueryLog() as $entry) {
            if (preg_match('/^delete from `(\w+)` where .+ order by (.+) limit \d+$/', $entry['query'], $m) === 1) {
                $sent[$m[1]] = array_map(
                    fn (string $term): string => preg_replace('/^`(\w+)` asc$/', '$1', trim($term)),
                    explode(',', $m[2]),
                );
            }
        }

        foreach ([...$this->plan(), 'cache' => 'expiration'] as $table => $column) {
            $this->assertArrayHasKey($table, $sent, "the pass sent no ordered, bounded DELETE for {$table}");
            $this->assertContains($sent[$table], $this->retentionIndexKeys($table, $column), sprintf(
                '%s is drained in the order (%s), which is not the full key of an index leading with %s: '
                .'each batch then sorts the expired range, or walks PRIMARY, instead of reading the index in order.',
                $table,
                implode(', ', $sent[$table]),
                $column,
            ));
        }
    }

    /** @return array<string, string> */
    private function plan(): array
    {
        return (new \ReflectionClassConstant(Purge::class, 'PLAN'))->getValue();
    }

    /**
     * The full key of every index on `$table` whose leading column is `$column`: the index's own
     * columns in order, then each primary-key column the index does not already carry.
     *
     * @return list<list<string>>
     */
    private function retentionIndexKeys(string $table, string $column): array
    {
        $columnsOf = fn (string $index): array => DB::table('information_schema.STATISTICS')
            ->where('TABLE_SCHEMA', DB::raw('DATABASE()'))
            ->where('TABLE_NAME', $table)
            ->where('INDEX_NAME', $index)
            ->orderBy('SEQ_IN_INDEX')
            ->pluck('COLUMN_NAME')
            ->all();

        $primary = $columnsOf('PRIMARY');

        return DB::table('information_schema.STATISTICS')
            ->where('TABLE_SCHEMA', DB::raw('DATABASE()'))
            ->where('TABLE_NAME', $table)
            ->where('SEQ_IN_INDEX', 1)
            ->where('COLUMN_NAME', $column)
            ->pluck('INDEX_NAME')
            ->map(function (string $index) use ($columnsOf, $primary): array {
                $key = $columnsOf($index);

                return [...$key, ...array_values(array_diff($primary, $key))];
            })
            ->all();
    }

    public function test_events_and_batches_past_fourteen_days_are_deleted_and_recent_ones_are_not(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $old = DB::table('events')->count();
        $this->assertGreaterThan(0, $old);

        // 15 days of server clock, then a fresh batch. Ageing by moving the CLOCK rather than by
        // back-dating `received_at` is the rig's standing rule: `received_at` is the ingest's
        // column, and a suite that writes it is a suite proving the purge reads its own writes.
        $this->advanceServerClock(15 * 86400);
        $this->deliver($this->heartbeats(1));
        $this->fold();

        $fresh = DB::table('events')->count() - $old;

        app(Purge::class)->pass();

        $this->assertSame($fresh, DB::table('events')->count());
        $this->assertSame(1, DB::table('batches')->count());
    }

    /**
     * § 6.7's `intern_species` row (card#13258): purged on `allocated_at` against the event retention and on nothing
     * else. A row older than the boundary goes whether its call row is open or gone; a younger row stays even when its
     * `calls` row has been deleted — the shape a `--since` rebuild leaves, whose events a later full rebuild replays.
     */
    public function test_intern_species_rows_go_on_allocated_at_and_never_on_their_calls_row(): void
    {
        $dispatch = fn (string $call): array => $this->event('tool.start', [
            'call_id' => $call, 'tool_name' => 'Agent', 'descriptor' => null, 'descriptor_truncated' => false,
            'agent_scope' => 'main', 'parent_call_id' => null, 'harness_call_ref' => 'toolu_d', 'open_calls_before' => 0,
        ]);
        $end = fn (string $call): array => $this->event('tool.end', [
            'call_id' => $call, 'tool_name' => 'Agent', 'outcome' => 'completed', 'abort_reason' => null,
            'duration_ms' => 1000, 'duration_source' => 'harness', 'close_source' => 'post_tool_use', 'match' => 'harness_ref',
        ]);
        $rowOf = fn (string $call): bool => DB::table('intern_species')->where('call_id', $call)->exists();

        [$openOld, $closedOld, $young] = [$this->ulid(), $this->ulid(), $this->ulid()];

        $this->deliver([$dispatch($openOld), $dispatch($closedOld), $end($closedOld)]);
        $this->fold();
        $this->advanceServerClock(15 * 86400);
        $this->deliver([$dispatch($young)]);
        $this->fold();
        DB::table('calls')->where('call_id', $young)->delete();

        $this->assertTrue($rowOf($openOld) && $rowOf($closedOld) && $rowOf($young), 'the control: every call has its row');

        app(Purge::class)->pass();

        $this->assertFalse($rowOf($openOld), 'an expired row whose call is still in calls was kept');
        $this->assertFalse($rowOf($closedOld), 'an expired row was kept');
        $this->assertTrue($rowOf($young), 'a row inside the retention window went with its calls row');
    }

    /**
     * § 6.7: `feed_outbox` is retained **60 s** after `created_at` — the stall bound plus one heartbeat —
     * and folded into the same pass (card#9300). A row a stream may still deliver is kept; a row no
     * stream inside its bound can still read is deleted; and the event retention's diagnostic
     * override does not move it, because 60 s is not a retention of history.
     */
    public function test_the_feed_outbox_keeps_sixty_seconds_and_no_more(): void
    {
        $this->assertSame(60, Purge::FEED_OUTBOX_RETENTION_S);

        $this->deliver($this->cleanTurn());
        $this->fold();                                        // the fold writes its deltas
        $old = DB::table('feed_outbox')->count();
        $this->assertGreaterThan(0, $old, 'the fixture wrote no outbox row to purge');

        $this->advanceServerClock(Purge::FEED_OUTBOX_RETENTION_S - 5);
        app(Purge::class)->pass();
        $this->assertSame($old, DB::table('feed_outbox')->count(), 'a row still inside the retention was purged');

        $this->advanceServerClock(10);
        $this->deliver($this->blockedPair(requestOnly: true));
        $this->fold();                                        // fresh rows, seconds old
        $fresh = DB::table('feed_outbox')->count() - $old;
        $this->assertGreaterThan(0, $fresh);

        app(Purge::class)->pass(retentionDays: 30);           // the event retention's override: 30 days
        $this->assertSame($fresh, DB::table('feed_outbox')->count(),
            'the 60 s rows survived — or the fresh ones went — so the override reached the outbox');
    }

    /**
     * § 6.7's `cache` row: every rate-limit window mints a key nothing reads again, so the pass deletes
     * the rows past their own `expiration` — and only those, so a limit still running keeps its count.
     */
    public function test_expired_cache_rows_are_deleted_in_batches_and_a_running_limit_keeps_its_count(): void
    {
        config(['cache.default' => 'database']);
        $hit = fn (string $key, int $windowS): int => FixedWindow::hit(Cache::store(), $key, $windowS, 1);

        $hit('short', 60);
        $this->assertSame(1, $hit('long', 86400));

        DB::table('cache')->insert(array_map(
            fn (int $i): array => ['key' => 'window:'.$i, 'value' => 'i:0;', 'expiration' => now()->getTimestamp()],
            range(1, Purge::BATCH),
        ));

        $this->advanceServerClock(119);
        app(Purge::class)->pass(budgetSeconds: 0);
        $this->assertSame(Purge::BATCH, $this->purgeBacklog(), 'the expired rows were not counted, or a live one was');

        // The key's lifetime is two windows, so at 120 s the short one expires exactly now.
        $this->advanceServerClock(1);
        $deleted = app(Purge::class)->pass();

        $this->assertSame(Purge::BATCH + 1, $deleted['cache']);
        $this->assertSame(1, DB::table('cache')->count());
        $this->assertSame(2, $hit('long', 86400), 'the purge reset a limit still running');
    }

    public function test_a_cache_held_anywhere_but_the_database_store_is_left_alone(): void
    {
        DB::table('cache')->insert(['key' => 'k', 'value' => 'i:0;', 'expiration' => now()->getTimestamp() - 60]);

        $this->assertSame('array', config('cache.default'));
        $this->assertArrayNotHasKey('cache', app(Purge::class)->pass());
        $this->assertSame(1, DB::table('cache')->count());
    }

    /**
     * § 6.7: rows the stats job has not collected are kept past retention, in every table a rebuild replays
     * together, counted as backlog, and let go once the job has passed them.
     */
    public function test_what_the_stats_job_has_not_collected_is_kept_and_counted(): void
    {
        $rows = fn (): array => array_combine(
            $tables = ['events', 'intern_species', 'batches', 'sessions', 'calls', 'attention_requests', 'seat_state_transitions', 'helper_returns'],
            array_map(fn (string $table): int => DB::table($table)->count(), $tables),
        );
        $traffic = function (): void {
            $this->clockMs = $this->nowMs();
            $call = $this->ulid();
            // Opened and stopped nine days ago by the agent's clock, and delivered now.
            $then = $this->clockMs - 9 * 86_400_000;
            $this->deliver([
                ...$this->blockedPair(),
                $this->toolStart($call, 'Agent', seatClockMs: $then), $this->toolEnd($call, 'Agent', seatClockMs: $then),
                $this->event('session.end', ['end_reason' => 'clear', 'duration_ms' => 9, 'turns' => 1, 'aborted_calls' => 0]),
            ]);
            $this->fold();
            $away = Clock::sql(now());
            DB::table('helper_returns')->insert(['seat_ref' => $this->seatRef, 'call_id' => $call, 'left_at' => $away, 'returned_at' => $away]);
            $this->sessionId = (string) $this->ulid();
        };

        $traffic();
        $old = $rows();
        $this->assertNotContains(0, $old, 'the control: every table has a row to purge');

        // The job stops six days later, and fifteen more pass before anyone looks: both lots are past retention.
        $this->advanceServerClock(6 * 86400);
        PlaneClock::stamp(PlaneClock::STATS_THROUGH, $position = Clock::sql(now()));
        PlaneClock::stamp(PlaneClock::STATS, $position);
        $this->advanceServerClock(60);
        $traffic();
        $both = $rows();
        $this->advanceServerClock(15 * 86400);

        app(Purge::class)->pass();

        $held = $rows();

        foreach ($both as $table => $count) {
            $this->assertSame($count - $old[$table], $held[$table], $table);
        }

        $this->assertSame(array_sum($held), $this->purgeBacklog(), 'the rows held back are backlog');
        $this->assertSame('stalled', PlaneClock::statsHealth(Clock::toMs(Clock::sql(now()))));

        PlaneClock::stamp(PlaneClock::STATS_THROUGH, Clock::sql(now()));
        app(Purge::class)->pass();
        $this->assertSame([0], array_values(array_unique($rows())), 'the job has passed them all');
    }

    public function test_the_five_minute_stats_go_at_ninety_days_and_the_hourly_ones_and_the_coverage_stay(): void
    {
        $insert = function (string $at): void {
            foreach (['stats_5m', 'stats_1h'] as $table) {
                DB::table($table)->insert(['bucket_start' => $at, 'seat_ref' => $this->seatRef]);
            }

            foreach (['stats_dim_5m', 'stats_dim_1h'] as $table) {
                DB::table($table)->insert(['bucket_start' => $at, 'seat_ref' => $this->seatRef, 'dim' => 'model', 'label' => 'm']);
            }

            DB::table('stats_coverage_5m')->insert(['bucket_start' => $at, 'collected_ms' => 300_000]);
        };

        $insert('2026-05-28 11:55:00');       // 90 days and five minutes before the clock's 12:00:00
        $insert('2026-05-28 12:00:00');

        app(Purge::class)->pass(retentionDays: 10);

        foreach (['stats_5m' => 1, 'stats_dim_5m' => 1, 'stats_1h' => 2, 'stats_dim_1h' => 2, 'stats_coverage_5m' => 2] as $table => $left) {
            $this->assertSame($left, DB::table($table)->count(), $table);
        }
    }

    private function purgeBacklog(): int
    {
        return (int) DB::table('global_counters')->where('name', 'purge_backlog_rows')->value('value');
    }

    public function test_the_purge_refuses_a_retention_below_the_dedup_window(): void
    {
        // `D2-MUST` #3's floor, checked rather than assumed. Without this refusal the same call
        // deletes an 8-day-old event, a re-send re-inserts it as new, and NOTHING ANYWHERE SAYS SO
        // — "the single most confusing possible corruption of a timeline".
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->advanceServerClock(9 * 86400);

        $before = DB::table('events')->count();

        try {
            app(Purge::class)->pass(retentionDays: 7);
            $this->fail('the purge accepted a retention inside the dedup window');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('dedup window', $e->getMessage());
        }

        $this->assertSame($before, DB::table('events')->count(), 'nothing was deleted');

        // The floor itself is exactly 10 days, not "about 10": a retention EQUAL to the window is
        // ACCEPTED, one day under it is not. Asserting only the refusal would pass on a guard that
        // refused everything, which is the shape of a check that cannot answer the other way.
        $this->advanceServerClock(2 * 86400);
        app(Purge::class)->pass(retentionDays: Purge::DEDUP_WINDOW_DAYS);
        $this->assertSame(0, DB::table('events')->count());
    }

    public function test_the_command_reports_the_refusal_rather_than_a_stack_trace(): void
    {
        $this->artisan('mezzanine:purge', ['--retention-days' => 3])
            ->expectsOutputToContain('dedup window')
            ->assertFailed();
    }

    public function test_open_rows_are_never_purged_and_closed_ones_are(): void
    {
        // § 6.7: `sessions`, `calls`, `attention_requests` are retained "14 days AFTER THE ROW
        // CLOSED; OPEN ROWS ARE NEVER PURGED", because "a closed fact older than the log it was
        // derived from cannot be re-derived, so purging it early would make a rebuild produce a
        // DIFFERENT answer than the live fold — breaking AT-D2-10's equality for a reason that is
        // not a defect".
        $this->deliver($this->cleanTurn());       // one call, closed
        $this->deliver($this->openCall());        // one call, still open
        $this->fold();

        $this->assertSame(2, DB::table('calls')->count());

        $this->advanceServerClock(15 * 86400);
        $this->deliver($this->heartbeats(1));
        $this->fold();

        app(Purge::class)->pass();

        $remaining = DB::table('calls')->get();
        $this->assertCount(1, $remaining);
        $this->assertNull($remaining->first()->closed_at, 'the OPEN call is the survivor');
    }

    public function test_current_state_and_counters_are_never_purged(): void
    {
        // § 6.7's "never" row, and § 4.10's reason for the most important member of it: "`seats` is
        // retained forever; the disappearance is a READ FILTER, not a deletion, so an operator query
        // can still find the row and its reason." A seat row also outlives its events deliberately —
        // "a provisioned seat that has never reported must render, not vanish."
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->sweep();

        $this->advanceServerClock(60 * 86400);

        app(Purge::class)->pass();

        $this->assertSame(1, DB::table('seats')->count());
        $this->assertSame(1, DB::table('installs')->count());
        $this->assertSame(1, DB::table('seat_state')->count());
        $this->assertGreaterThan(0, DB::table('seat_counters')->count());
        $this->assertGreaterThan(0, DB::table('seat_predicates')->count());
    }

    public function test_the_pass_stamps_purge_last_run_at(): void
    {
        // § 6.7: "a four-day outage of an hourly job is visible in `purge_last_run_at` ~96 times
        // over" — which is only true if a completed pass stamps it and a refused one does not.
        $this->assertNull(PlaneClock::lastRunAt(PlaneClock::PURGE));

        try {
            app(Purge::class)->pass(retentionDays: 3);
        } catch (\InvalidArgumentException) {
            // expected
        }

        $this->assertNull(PlaneClock::lastRunAt(PlaneClock::PURGE), 'a refused pass is not a pass');

        app(Purge::class)->pass();

        $this->assertNotNull(PlaneClock::lastRunAt(PlaneClock::PURGE));
    }

    public function test_a_pass_that_runs_out_of_budget_counts_the_backlog_rather_than_holding_a_transaction(): void
    {
        // § 6.7: "the budget means a purge that cannot keep up FALLS BEHIND VISIBLY
        // (`purge_backlog_rows` is counted) rather than holding a long transaction."
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->advanceServerClock(15 * 86400);

        $expired = DB::table('events')->count() + DB::table('batches')->count()
            + DB::table('calls')->whereNotNull('closed_at')->count()
            + DB::table('seat_state_transitions')->count()
            + DB::table('feed_outbox')->count();    // § 6.7's transient table, on its own 60 s (card#9300)

        app(Purge::class)->pass(budgetSeconds: 0);

        $this->assertGreaterThan(0, DB::table('events')->count(), 'the budget stopped it');
        $this->assertSame(
            $expired,
            (int) DB::table('global_counters')->where('name', 'purge_backlog_rows')->value('value'),
        );

        // The discriminating control: with a budget, the same fixture drains and the counter does
        // not move again — so the counter is known to be capable of reporting "kept up".
        app(Purge::class)->pass();
        $this->assertSame(0, DB::table('events')->count());
        $this->assertSame(
            $expired,
            (int) DB::table('global_counters')->where('name', 'purge_backlog_rows')->value('value'),
        );
    }

    public function test_the_delete_is_bounded_and_loops_until_the_table_is_drained(): void
    {
        // § 6.7's mechanics: `LIMIT 5000`, "looped until it deletes fewer than the limit". A fixture
        // one row over the bound is what separates "the loop runs" from "one statement happened to
        // be big enough" — at exactly `BATCH` rows a single statement would look identical.
        $this->deliver($this->cleanTurn());
        $this->fold();

        $seed = DB::table('events')->first();
        $rows = [];

        for ($i = 0; $i < Purge::BATCH + 1; $i++) {
            $rows[] = (array) $seed + [];
            $rows[$i]['id'] = 1000 + $i;
            $rows[$i]['event_id'] = str_pad((string) $i, 26, 'A', STR_PAD_LEFT);
            $rows[$i]['seq'] = 500_000 + $i;
        }

        DB::table('events')->insert($rows);
        $this->advanceServerClock(15 * 86400);

        $deleted = app(Purge::class)->pass();

        $this->assertSame(0, DB::table('events')->count());
        $this->assertGreaterThan(Purge::BATCH, $deleted['events']);
    }

    public function test_the_scheduler_carries_the_hourly_purge_and_neither_daemon(): void
    {
        // § 2.1 gives `mezzanine:purge` a SCHEDULE and gives the fold and the sweep a SUPERVISOR.
        // A scheduler entry for either daemon would start a second copy every minute of a process
        // that is already running, so the absence is asserted rather than assumed.
        $commands = collect(app(Schedule::class)->events())
            ->map(fn ($event) => $event->command)
            ->implode("\n");

        $this->assertStringContainsString('mezzanine:purge', $commands);
        $this->assertStringNotContainsString('mezzanine:fold', $commands);
        $this->assertStringNotContainsString('mezzanine:sweep', $commands);
    }
}
