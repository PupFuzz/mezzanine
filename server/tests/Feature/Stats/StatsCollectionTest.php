<?php

namespace Tests\Feature\Stats;

use App\Fold\Clock;
use App\Stats\StatsJob;
use App\Sweep\PlaneClock;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Feature\Sweep\SweepTestCase;
use Tests\Support\DrivesAWait;

/**
 * `mezzanine:stats` (`docs/design/plan-16028-stats.md § 5`): what a bucket holds, and that a scheduled run, a
 * first fill and a repair of one stretch hold the same.
 *
 * Every row the job reads is written by the ingest, the fold and the sweep over fixture events. The server
 * clock starts at 12:00:00, a bucket boundary.
 */
class StatsCollectionTest extends SweepTestCase
{
    use DrivesAWait;

    private const TABLES = ['stats_5m', 'stats_1h', 'stats_dim_5m', 'stats_dim_1h', 'stats_coverage_5m'];

    // ── time ─────────────────────────────────────────────────────────────────────────────────

    public function test_a_state_and_a_helper_last_through_every_bucket_they_cross(): void
    {
        $helper = $this->startHelper();
        $this->minutes(12);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(4);
        $this->collect();

        $this->assertSame([300_000, 300_000, 120_000], $this->column('helper_ms'));
        $this->assertSame([300_000, 300_000, 300_000], $this->column('working_ms'), 'the turn stayed open, with no event of its own');
        $this->assertSame([1, 0, 0], $this->column('helpers_started'));
        $this->assertSame([[1, 300_000], [0, 300_000], [0, 120_000]], $this->label('helper_type', 'coder'));
        $this->assertTimesAddUp();
    }

    public function test_time_present_in_no_named_state_is_seen_and_nothing_else(): void
    {
        // The turn ended with a background task still running, so the server cannot say it is finished.
        $this->deliverAndFoldNow([
            $this->event('turn.start', ['prompt_chars' => 4]),
            $this->turnEnd(['background_tasks_open' => 1]),
        ]);
        $this->assertSame('unknown', $this->state()->render_state);
        $this->minutes(11);
        $this->collect();

        $this->assertSame([300_000, 300_000], $this->column('seen_ms'));

        foreach (['working_ms', 'idle_ms', 'blocked_ms', 'stalled_ms'] as $named) {
            $this->assertSame([0, 0], $this->column($named), $named);
        }
    }

    public function test_a_server_outage_is_not_work_by_an_agent_or_its_helpers(): void
    {
        $helpers = [$this->startHelper(), $this->startHelper(turn: false), $this->startHelper(turn: false)];
        $this->minutes(2);
        $this->advanceServerClock(5 * 3600);          // no batch arrives and no sweep runs

        foreach ($helpers as $helper) {
            $this->deliverAndFoldNow($this->stopHelper($helper));
        }

        $this->minutes(6);
        $this->collect();

        // The last batch arrived at 12:02:00, so everything stops at 12:07:00.
        $this->assertSame(420_000, (int) $this->before('17:00:00')->sum('seen_ms'));
        $this->assertSame(420_000, (int) $this->before('17:00:00')->sum('working_ms'));
        $this->assertSame(3 * 420_000, (int) $this->before('17:00:00')->sum('helper_ms'));
    }

    public function test_a_stuck_fold_holds_nothing_back_and_reads_as_the_state_it_froze(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);

        $this->minutes(1);
        $this->deliver([$this->turnEnd()], age: false);

        for ($i = 0; $i < 60; $i++) {
            $this->advanceServerClock(60);
            $this->deliver($this->heartbeats(1), age: false);
            $this->sweep();
        }

        $this->collect();

        $this->assertSame('2026-08-26 13:00:00.000', PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH));
        $this->assertSame(3_600_000, (int) DB::table('stats_5m')->sum('working_ms'));
    }

    public function test_an_agent_whose_earlier_transitions_are_gone_gets_the_state_the_next_one_says_it_left(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->minutes(7);
        DB::table('seat_state_transitions')->delete();
        $this->deliverAndFoldNow([$this->turnEnd()]);
        $this->minutes(4);
        $this->collect();

        $this->assertSame([300_000, 120_000], $this->column('working_ms'));
        $this->assertSame([0, 180_000], $this->column('idle_ms'));
    }

    public function test_an_agent_with_no_transition_held_keeps_the_state_it_has(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->minutes(11);
        DB::table('seat_state_transitions')->delete();
        $this->collect();

        $this->assertSame([300_000, 300_000], $this->column('working_ms'));
    }

    // ── helpers: every path agrees ───────────────────────────────────────────────────────────

    public function test_a_helper_counts_to_its_ceiling_by_every_path(): void
    {
        $helper = $this->startHelper();

        for ($i = 0; $i < 180; $i++) {
            $this->minutes(1);
            $i % 5 === 0 && $this->collect();
        }

        $this->assertSame('server_orphan', $this->callRow()->close_source, 'the sweep closed it at the ceiling');
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame('2026-08-26 15:00:00.000', $this->callRow()->closed_received_at, 'its stop moved the close');
        $this->minutes(6);

        $this->assertEveryPathHolds(3_600_000);
    }

    public function test_a_helper_the_server_closed_early_counts_to_that_close_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->minutes(2);

        // Silent for twenty minutes with the server up: the sweep closes the helper, and the agent comes back.
        for ($i = 0; $i < 20; $i++) {
            $this->advanceServerClock(60);
            $this->sweep();
            $i % 5 === 0 && $this->collect();
        }

        $this->assertSame('server_offline', $this->callRow()->close_source);
        $this->minutes(10);
        $this->collect();
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame('2026-08-26 12:32:00.000', $this->callRow()->closed_received_at, 'its stop moved the close');
        $this->minutes(6);

        // It left the figures when its agent went quiet, five minutes after the last batch.
        $this->assertEveryPathHolds(420_000);
    }

    public function test_a_working_helper_counts_for_as_long_as_it_worked_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->workAndCollect($helper, 180);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(6);

        $this->assertEveryPathHolds(3 * 3_600_000);
    }

    public function test_a_helper_that_comes_back_after_its_ceiling_counts_for_the_time_the_floor_had_it_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->workAndCollect($helper, 10);
        $this->silentAndCollect(61);
        $this->assertSame('server_orphan', $this->callRow()->close_source, 'the sweep closed it at the ceiling');
        $this->deliverAndFoldNow($this->command($helper));
        $this->workAndCollect($helper, 170);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(6);

        // Ten minutes of work, the sixty the floor waits for a helper that says nothing, and 170 from its return.
        $this->assertEveryPathHolds((10 + 60 + 170) * 60_000);
    }

    public function test_a_helper_that_comes_back_after_an_early_close_counts_for_the_time_the_floor_had_it_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->minutes(2);
        $this->agentQuietAndCollect(16);
        $this->assertSame('server_offline', $this->callRow()->close_source);
        $this->assertSame('2026-08-26 13:00:00.000', $this->callRow()->orphan_due_at);

        // Its first command arrives ten minutes after its agent did, inside the ceiling of the closed call.
        $this->workAndCollect($helper, 30);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame('2026-08-26 13:48:00.000', $this->callRow()->orphan_due_at, 'live');
        $this->minutes(6);

        // To five minutes after its agent's last batch, when the agent left the figures; then 12:28 to 12:48.
        $this->assertEveryPathHolds((7 + 20) * 60_000);
        $this->assertSame('2026-08-26 13:48:00.000', $this->callRow()->orphan_due_at, 'rebuilt');
    }

    public function test_a_helper_that_leaves_and_comes_back_twice_is_not_counted_while_it_was_away_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->silentAndCollect(65);
        $this->deliverAndFoldNow($this->command($helper));
        $this->silentAndCollect(65);
        $this->deliverAndFoldNow($this->command($helper));
        $this->workAndCollect($helper, 5);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(6);

        $this->assertSame(2, DB::table('helper_returns')->count());
        $this->assertEveryPathHolds((60 + 60 + 5) * 60_000);
    }

    public function test_a_helper_that_comes_back_after_its_session_went_silent_counts_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->workAndCollect($helper, 10);
        $this->silentAndCollect(90);
        $this->deliverAndFoldNow([$this->sessionEnd('inferred_silence')]);
        $this->silentAndCollect(5);
        $this->deliverAndFoldNow($this->command($helper));
        $this->workAndCollect($helper, 10);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(6);

        $this->assertEveryPathHolds((10 + 60 + 10) * 60_000);
    }

    /**
     * The fold stops before a helper's command, and its agent then goes quiet: the sweep, which runs, drops the
     * helper after the command was received. The floor gets it back when the fold does, not at that receipt.
     */
    public function test_a_command_that_waited_for_the_fold_through_an_early_close_counts_from_the_fold_by_every_path(): void
    {
        $helper = $this->startHelper();
        $this->minutes(2);
        $this->deliver($this->command($helper), age: false);
        $this->agentQuietAndCollect(17);
        $this->assertSame(['server_offline', null], [$this->callRow()->close_source, DB::table('calls')->where('parent_call_id', $helper)->value('id')], 'closed, with the command not folded');

        $this->fold();
        $this->workAndCollect($helper, 10);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(6);

        $away = DB::table('helper_returns')->sole();
        $this->assertSame(['2026-08-26 12:18:00.000', '2026-08-26 12:19:00.000'], [$away->left_at, $away->returned_at]);
        // As the early close above, then from its agent's first batch at 12:20 to the stop at 12:29.
        $this->assertEveryPathHolds((7 + 9) * 60_000);
    }

    /** The helper launched at 12:00, on the floor to its stop or its reap. */
    #[TestWith(['aLongWaitThenWork', 430 * 60_000])]
    #[TestWith(['aLongWaitEndedByTheTerminal', 366 * 60_000 + 30_000])]
    #[TestWith(['aLongWaitThatOutlastsItsHelper', 366 * 60_000 + 30_000])]
    public function test_a_helper_that_waited_for_a_person_counts_for_the_whole_wait_by_every_path(string $sequence, int $ms): void
    {
        $this->collectEveryFiveMinutes();
        $this->{$sequence}();
        $this->at(now()->addMinutes(6)->format('H:i:s'));

        $this->assertEveryPathHolds($ms);
    }

    public function test_a_helper_that_came_back_with_its_waiting_desk_counts_for_the_time_the_floor_had_it_by_every_path(): void
    {
        $this->collectEveryFiveMinutes();
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('12:10:00');
        $this->agentQuietAndCollect(16);
        $this->assertSame('server_offline', $this->closedBy($helper));

        $this->at('14:00:00');
        $this->answer($request, $command);
        $this->at('14:10:00');
        $this->send(...$this->stopHelper($helper));
        $this->at('14:16:00');

        // To five minutes after its agent's last batch, when the agent left the figures; then 12:27 to 14:10.
        $this->assertEveryPathHolds((15 + 103) * 60_000);
    }

    public function test_a_helper_that_died_in_a_wait_counts_to_an_hour_after_it_by_every_path(): void
    {
        $this->collectEveryFiveMinutes();
        $this->deliverAndFoldNow($this->heartbeats(1)); // the first report, where `repairAll()` starts
        [, $new, $request, $command] = $this->aHelperThatDiedOnFriday(another: true);
        $this->at('11:00:00');
        $this->answer($request, $command, self::SECOND);
        $this->at('11:05:00');
        $this->send(...$this->stopHelper($new, sessionId: self::SECOND));
        $this->at('11:11:00');

        // Friday 16:30 to Monday 10:00, and the new session's helper from 09:20 to 11:05.
        $this->assertEveryPathHolds((65 * 60 + 30 + 105) * 60_000);
    }

    /** The scheduled runs, for a sequence `at()` drives. */
    private function collectEveryFiveMinutes(): void
    {
        $this->eachMinute = fn () => $this->nowMs() % 300_000 === 0 && $this->collect();
    }

    /** `$minutes` minutes of an agent that reports and a helper that starts nothing, with the scheduled runs. */
    private function silentAndCollect(int $minutes): void
    {
        for ($i = 1; $i <= $minutes; $i++) {
            $this->minutes(1);
            $i % 5 === 0 && $this->collect();
        }
    }

    /** `$minutes` minutes with nothing from the agent and the server up, with the scheduled runs. */
    private function agentQuietAndCollect(int $minutes): void
    {
        for ($i = 1; $i <= $minutes; $i++) {
            $this->silence(1);
            $i % 5 === 0 && $this->collect();
        }
    }

    /** `$minutes` minutes of a helper at work, with the scheduled runs. */
    private function workAndCollect(string $helper, int $minutes): void
    {
        for ($i = 1; $i <= $minutes; $i++) {
            $this->minutes(1);
            $i % 10 === 0 && $this->deliverAndFoldNow($this->command($helper));
            $i % 5 === 0 && $this->collect();
        }
    }

    /** `helper_ms` is `$ms`, and every table the same, after the scheduled runs, a repair, a rebuild with a repair, and a first fill. */
    private function assertEveryPathHolds(int $ms): void
    {
        $this->collect();
        $this->assertSame($ms, (int) DB::table('stats_5m')->sum('helper_ms'), 'the scheduled runs');
        $scheduled = $this->tables();

        $this->repairAll();
        $this->assertSame($scheduled, $this->tables(), 'a repair');

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
        $this->repairAll();
        $this->assertSame($ms, (int) DB::table('stats_5m')->sum('helper_ms'), 'a rebuild, then a repair');

        DB::table('plane_state')->where('name', PlaneClock::STATS_THROUGH)->delete();
        array_map(fn (string $table) => DB::table($table)->delete(), self::TABLES);
        $this->collect();
        $this->assertSame($scheduled, $this->tables(), 'a first fill');
    }

    // ── counts ───────────────────────────────────────────────────────────────────────────────

    public function test_each_event_moves_its_own_count(): void
    {
        [$ok, $failed] = [$this->ulid(), $this->ulid()];
        $resolved = fn (string $resolution, mixed $waited): array => $this->event('attention.resolved', [
            'request_id' => $this->ulid(), 'resolution' => $resolution, 'resolution_source' => 'call_close', 'waited_ms' => $waited,
        ]);
        $this->deliverAndFoldNow([
            $this->event('session.start', ['source' => 'startup']),
            $this->event('turn.start', ['prompt_chars' => 4]),
            $this->toolStart($ok), $this->toolEnd($ok),
            $this->toolStart($failed), $this->toolEnd($failed, 'Bash', ['outcome' => 'failed']),
            $this->event('compaction.start', ['trigger' => 'auto']),
            $this->turnEnd(),
            $this->turnEnd(['end_reason' => 'api_error', 'api_error_type' => 'rate_limit']),
            $this->event('attention.request', ['request_id' => $this->ulid(), 'source' => 'notification_hook', 'notification_kind' => 'input_awaited', 'call_id' => null]),
            $resolved('granted', 4_000), $resolved('human_input', 9_999_999_999),
            $resolved('session_ended', 50_000),
            // Not a wait any person's answer took: a clock set from 1970 mid-request, and no number at all.
            $resolved('denied', 1_767_225_600_000), $resolved('denied', 'soon'),
            $this->sample('Opus'), $this->sample('opus'), $this->sample('opus '),
        ]);
        $this->minutes(6);
        $this->collect();

        foreach ([
            'sessions_started' => 1, 'turns' => 1, 'turns_errored' => 1, 'tool_calls' => 2, 'tool_calls_failed' => 1,
            'compactions' => 1, 'asks' => 1, 'asks_answered' => 4, 'ask_wait_ms' => 10_000_003_999, 'late_events' => 0,
        ] as $measure => $count) {
            $this->assertSame([$count], $this->column($measure), $measure);
        }

        $this->assertSame([[1, 0]], $this->label('error', 'rate_limit'));
        $this->assertSame([[1, 0]], $this->label('model', 'Opus'));
        $this->assertSame([[2, 0]], $this->label('model', 'opus'));
    }

    public function test_a_helper_started_while_the_fold_was_behind_is_counted_when_its_report_arrived(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $call = $this->ulid();
        $this->deliver([$this->toolStart($call, 'Agent'), $this->spawn($call)], age: false);

        for ($i = 0; $i < 6; $i++) {
            $this->advanceServerClock(60);
            $this->deliver($this->heartbeats(1), age: false);
        }

        $this->collect();
        $this->fold();
        $this->minutes(5);
        $this->collect();

        $this->assertSame([1, 0], $this->column('helpers_started'));
        $this->assertSame(1, (int) DB::table('stats_dim_5m')->where('dim', 'helper_type')->sum('n'));
    }

    public function test_a_bucket_of_seventy_thousand_late_events_is_written(): void
    {
        $this->deliver([$this->event('turn.start', ['prompt_chars' => 4], seatClockMs: $this->nowMs() - 600_000)], age: false);
        $columns = array_values(array_diff(DB::getSchemaBuilder()->getColumnListing('events'), ['id', 'event_id', 'seq']));
        DB::statement(sprintf(
            "INSERT INTO events (event_id, seq, `%1\$s`) SELECT LPAD(s.seq, 26, '0'), 900000 + s.seq, `%1\$s` FROM (SELECT * FROM events LIMIT 1) e JOIN seq_2_to_70000 s",
            implode('`, `', $columns),
        ));
        $this->advanceServerClock(600);
        $this->collect();

        $this->assertSame([70_000], $this->column('late_events'));
        $this->assertSame([70_000], $this->column('turns'));
    }

    public function test_an_hour_of_twelve_hundred_helpers_that_never_stop_is_written(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);

        foreach (array_chunk(range(1, 1_200), 200) as $batch) {
            $this->deliverAndFoldNow(array_map(fn (): array => $this->spawn($this->ulid()), $batch));
        }

        $this->minutes(66);
        $this->collect();

        // 1,200 hours, more than the 4,294,967,295 ms that four bytes hold.
        $this->assertSame([4_320_000_000], $this->hour('stats_1h', 'helper_ms'));
        $this->assertSame([4_320_000_000], $this->hour('stats_dim_1h', 'ms'));
    }

    public function test_a_bucket_of_fifteen_thousand_open_helpers_is_written(): void
    {
        $this->startHelper();
        $columns = array_values(array_diff(DB::getSchemaBuilder()->getColumnListing('calls'), ['id', 'call_id']));
        DB::statement(sprintf(
            "INSERT INTO calls (call_id, `%1\$s`) SELECT LPAD(s.seq, 26, '0'), `%1\$s` FROM (SELECT * FROM calls LIMIT 1) c JOIN seq_2_to_15000 s",
            implode('`, `', $columns),
        ));
        $this->advanceServerClock(360);
        $this->collect();

        $this->assertSame([4_500_000_000], $this->column('helper_ms'));
        $this->assertSame([[1, 4_500_000_000]], $this->label('helper_type', 'coder'));
    }

    public function test_an_agent_keeps_twenty_model_labels_an_hour_and_the_rest_are_counted_together(): void
    {
        $this->deliverAndFoldNow([$this->sample('steady'), $this->sample('other '), ...array_map(fn (int $i): array => $this->sample("a{$i}"), range(1, 14))]);
        $this->minutes(5);
        $this->collect();
        $this->minutes(1);
        // Fifteen are held, so five more are kept: the most used first, then by name.
        $this->deliverAndFoldNow([
            $this->sample('steady'), $this->sample('z9'), $this->sample('z9'),
            ...array_map(fn (int $i): array => $this->sample("b{$i}"), range(1, 9)),
        ]);
        $this->minutes(5);
        $this->collect();
        $this->minutes(1);
        $this->deliverAndFoldNow([$this->sample('z9'), $this->sample('late')]);
        $this->minutes(48);
        $this->deliverAndFoldNow([$this->sample('next hour')]);
        $this->minutes(6);
        $this->collect();

        $labels = fn (string $table, string $from, string $to): array => DB::table($table)->where('dim', 'model')
            ->where('bucket_start', '>=', "2026-08-26 {$from}")->where('bucket_start', '<', "2026-08-26 {$to}")
            ->selectRaw('label, SUM(n) AS n')->groupBy('label')->pluck('n', 'label')->map(fn ($n): int => (int) $n)->sortKeys()->all();
        $first = array_fill_keys(array_map(fn (int $i): string => "a{$i}", range(1, 14)), 1);
        $kept = $first + ['b1' => 1, 'b2' => 1, 'b3' => 1, 'b4' => 1, 'other' => 1 + 5 + 1, 'steady' => 2, 'z9' => 3];
        ksort($kept);

        $this->assertSame($kept, $labels('stats_dim_1h', '12:00', '13:00'));
        $this->assertSame(['next hour' => 1], $labels('stats_dim_1h', '13:00', '14:00'), 'each hour has its own twenty');

        // One bucket again, with the labels before and after it held; then every bucket in one run.
        $scheduled = $this->tables();
        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:05', '--to' => '2026-08-26 12:10'])->assertSuccessful();
        $this->assertSame($scheduled, $this->tables(), 'one bucket repaired');
        $this->repairAll();
        $this->assertSame($scheduled, $this->tables(), 'the whole stretch repaired');
    }

    public function test_a_gap_repaired_later_still_leaves_an_hour_twenty_model_labels(): void
    {
        $this->assertAGapRepairedLaterLeavesTwentyLabels('model', $this->sample(...));
    }

    public function test_an_agent_keeps_twenty_helper_types_an_hour_whether_they_stop_at_once_or_run_into_the_next(): void
    {
        $types = fn (string $name): array => array_map(fn (int $i): string => sprintf('%s%02d', $name, $i), range(1, 30));
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);

        foreach ($types('brief') as $type) {
            $call = $this->ulid();
            $this->deliverAndFoldNow([$this->toolStart($call, 'Agent'), $this->spawn($call, ['subagent_type' => $type]), ...$this->stopHelper($call)]);
        }

        $this->minutes(52);
        $this->deliverAndFoldNow(array_map(fn (string $type): array => $this->spawn($this->ulid(), ['subagent_type' => $type]), [...$types('open'), 'other']));

        for ($i = 0; $i < 20; $i++) {
            $this->minutes(1);
            $i % 5 === 0 && $this->collect();
        }

        $this->collect();

        $kept = fn (string $table, string $hour): array => DB::table($table)->where('dim', 'helper_type')->whereRaw('HOUR(bucket_start) = ?', [$hour])
            ->orderBy('label')->distinct()->pluck('label')->all();

        foreach (['stats_dim_5m', 'stats_dim_1h'] as $table) {
            $this->assertSame([...array_slice($types('brief'), 0, 20), 'other'], $kept($table, '12'), "{$table} at 12:00");
            $this->assertSame([...array_slice($types('open'), 0, 20), 'other'], $kept($table, '13'), "{$table} at 13:00");
        }

        $this->assertSame(61, (int) DB::table('stats_1h')->sum('helpers_started'), 'the control: every helper is counted');
        $this->assertHelperTypesAddUp();

        $scheduled = $this->tables();
        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:55', '--to' => '2026-08-26 13:05'])->assertSuccessful();
        $this->assertSame($scheduled, $this->tables(), 'a stretch across the hour repaired');
        $this->repairAll();
        $this->assertSame($scheduled, $this->tables(), 'the whole stretch repaired');
    }

    public function test_a_gap_repaired_later_still_leaves_an_hour_twenty_helper_types(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);

        $this->assertAGapRepairedLaterLeavesTwentyLabels('helper_type', fn (string $type): array => $this->spawn($this->ulid(), ['subagent_type' => $type]));
        $this->assertHelperTypesAddUp();
    }

    public function test_a_helper_type_that_is_other_shares_the_row_of_the_rest_and_one_with_a_space_has_none(): void
    {
        $this->deliverAndFoldNow([
            $this->event('turn.start', ['prompt_chars' => 4]),
            ...array_map(fn (string $type): array => $this->spawn($this->ulid(), ['subagent_type' => $type]), ['other', ...array_map(fn (int $i): string => "t{$i}", range(1, 21))]),
        ]);
        $this->minutes(5);
        $this->deliverAndFoldNow([$this->spawn($this->ulid(), ['subagent_type' => 'other '])]);
        $this->minutes(6);
        $this->collect();

        $this->assertSame([22, 1], $this->column('helpers_started'), 'the control: both buckets are collected');
        $this->assertSame([[2, 600_000], [0, 600_000]], $this->label('helper_type', 'other'));
        $this->assertSame(21, DB::table('stats_dim_1h')->where('dim', 'helper_type')->count());
    }

    public function test_no_text_of_an_agents_work_reaches_a_stats_table(): void
    {
        $call = $this->ulid();
        $this->deliverAndFoldNow([
            $this->event('turn.start', ['prompt_chars' => 4]),
            $this->toolStart($call, 'Agent', ['descriptor' => 'SECRET-descriptor']),
            $this->spawn($call, ['title' => 'SECRET-title', 'subagent_type' => 'SECRET type with spaces']),
            $this->toolStart($this->ulid(), 'mcp__SECRET__tool', ['descriptor' => 'SECRET-command']),
        ]);
        $this->minutes(6);
        $this->collect();

        $this->assertSame(1, (int) DB::table('stats_5m')->sum('helpers_started'), 'the control: the helper is counted');
        $this->assertStringNotContainsString('SECRET', json_encode($this->tables()));
    }

    // ── the runs ─────────────────────────────────────────────────────────────────────────────

    public function test_a_bucket_computed_again_is_the_same_rows_and_an_hour_is_its_buckets(): void
    {
        $helper = $this->startHelper();
        $this->minutes(70);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->minutes(5);
        $this->collect();

        $once = $this->tables();
        $this->assertNotSame([], $once['stats_dim_1h']);
        $this->repairAll();
        $this->assertSame($once, $this->tables());

        // From the middle of an hour: the hour keeps the buckets before it.
        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:31', '--to' => '2026-08-26 12:39'])
            ->expectsOutputToContain('computed again 2026-08-26 12:30:00.000 to 2026-08-26 12:40:00.000')->assertSuccessful();
        $this->assertSame($once, $this->tables());

        foreach (['stats' => ['seen_ms', 'working_ms', 'helper_ms', 'helpers_started', 'turns', 'tool_calls'], 'stats_dim' => ['n', 'ms']] as $table => $sums) {
            foreach ($sums as $sum) {
                foreach (['12', '13'] as $hour) {
                    $in = fn (string $name) => (int) DB::table($name)->whereRaw('HOUR(bucket_start) = ?', [$hour])->sum($sum);
                    $this->assertSame($in($table.'_5m'), $in($table.'_1h'), "{$table} {$sum} at {$hour}:00");
                }
            }
        }
    }

    public function test_the_first_fill_starts_at_the_oldest_report_and_takes_two_hours_a_run(): void
    {
        $this->assertNull(app(StatsJob::class)->run());
        $this->assertNull(PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH), 'nothing is held, so there is no position');

        $this->advanceServerClock(5 * 60 + 30);
        $this->deliverAndFoldNow($this->heartbeats(1));
        $this->advanceServerClock(5 * 3600);

        $this->artisan('mezzanine:stats')->assertSuccessful();
        $this->assertSame('2026-08-26 14:05:00.000', PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH));
        $this->assertSame(['2026-08-26 12:05:00', 24, 300_000], [
            DB::table('stats_coverage_5m')->min('bucket_start'), DB::table('stats_coverage_5m')->count(), (int) DB::table('stats_coverage_5m')->min('collected_ms'),
        ]);

        $this->collect();
        $this->assertSame('2026-08-26 17:00:00.000', PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH), 'at 17:05:30 the bucket that ended at 17:05 is still settling');
    }

    public function test_a_skipped_stretch_is_a_gap_until_it_is_repaired(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->minutes(45);

        $this->artisan('mezzanine:stats', ['--skip-to' => '2026-08-26 12:32'])->assertSuccessful();
        $this->collect();
        $this->assertSame([['2026-08-26 12:00:00', '2026-08-26 12:30:00']], $this->gaps());
        $this->assertSame('2026-08-26 12:30:00', DB::table('stats_coverage_5m')->min('bucket_start'), 'the gap is not collected');
        $this->artisan('mezzanine:stats', ['--status' => true])
            ->expectsOutputToContain('not collected      2026-08-26 12:00:00 to 2026-08-26 12:30:00')->assertSuccessful();

        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:10', '--to' => '2026-08-26 12:15'])->assertSuccessful();
        $this->assertSame([['2026-08-26 12:00:00', '2026-08-26 12:10:00'], ['2026-08-26 12:15:00', '2026-08-26 12:30:00']], $this->gaps());

        $this->repairAll();
        $this->assertSame([], $this->gaps());
        $this->assertSame(8, DB::table('stats_coverage_5m')->count());
    }

    public function test_a_request_that_cannot_be_carried_out_is_refused_and_changes_nothing(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->minutes(20);
        $this->collect();
        $before = $this->tables();

        foreach ([
            [['--skip-to' => '2026-08-26 12:10'], 'cannot skip to'],                     // behind the position
            [['--skip-to' => '2026-08-26 13:00'], 'cannot skip to'],                     // not past yet
            [['--from' => '2026-08-26 12:10', '--to' => '2026-08-26 12:05'], 'nothing to repair'],
            [['--from' => '2026-08-26 11:00', '--to' => '2026-08-26 12:05'], 'no longer all held'],
            [['--from' => '2026-08-26 12:05'], 'together'],
            [['--from' => 'yesterday', '--to' => '2026-08-26 12:05'], '--from is not a date and time'],
        ] as [$options, $says]) {
            $this->artisan('mezzanine:stats', $options)->expectsOutputToContain($says)->assertFailed();
        }

        $this->assertSame($before, $this->tables());
        $this->assertSame([], $this->gaps());
    }

    public function test_a_repair_leaves_a_bucket_the_purge_may_have_taken_part_of(): void
    {
        $this->deliverAndFoldNow([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->minutes(20);
        $this->collect();
        $this->advanceServerClock(15 * 86400);

        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:00', '--to' => '2026-08-26 12:10'])
            ->expectsOutputToContain('The earliest --from is 2026-08-26 12:05:00.000')->assertFailed();
    }

    public function test_the_schedule_runs_it_every_five_minutes(): void
    {
        $event = collect(app(Schedule::class)->events())->first(fn ($event) => str_contains((string) $event->command, 'mezzanine:stats'));

        $this->assertSame(['*/5 * * * *', true, 10], [$event?->expression, $event?->withoutOverlapping, $event?->expiresAt]);
    }

    // ── driving ──────────────────────────────────────────────────────────────────────────────

    /** @return array<string, mixed> */
    private function sample(string $model): array
    {
        return $this->event('context.sample', [
            'used_pct' => 1.0, 'used_tokens' => 10, 'total_tokens' => 1000, 'source' => 'harness', 'model_label' => $model,
        ]);
    }

    /** Scheduled runs until nothing is left to collect. */
    private function collect(): void
    {
        while (app(StatsJob::class)->run() !== null);
    }

    private function repairAll(): void
    {
        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:00', '--to' => Clock::sql(now())])->assertSuccessful();
    }

    // ── reading ──────────────────────────────────────────────────────────────────────────────

    /** @return list<int> one measure, by bucket */
    private function column(string $measure): array
    {
        return DB::table('stats_5m')->orderBy('bucket_start')->pluck($measure)->map(fn ($v) => (int) $v)->all();
    }

    /** @return list<int> one column of the 12:00 hour */
    private function hour(string $table, string $column): array
    {
        return DB::table($table)->where('bucket_start', '2026-08-26 12:00:00')->pluck($column)->map(fn ($v) => (int) $v)->all();
    }

    /** @return list<array{int, int}> a label's `n` and `ms`, by bucket */
    private function label(string $dim, string $label): array
    {
        return DB::table('stats_dim_5m')->where('dim', $dim)->where('label', $label)->orderBy('bucket_start')
            ->get()->map(fn ($row) => [(int) $row->n, (int) $row->ms])->all();
    }

    private function before(string $time): Builder
    {
        return DB::table('stats_5m')->where('bucket_start', '<', '2026-08-26 '.$time);
    }

    /** @return list<array{string, string}> */
    private function gaps(): array
    {
        return DB::table('stats_gaps')->orderBy('from_at')->get()->map(fn ($gap) => [$gap->from_at, $gap->to_at])->all();
    }

    /** @return array<string, list<array<string, mixed>>> every row of every table */
    private function tables(): array
    {
        return array_combine(self::TABLES, array_map(
            fn (string $table): array => DB::table($table)->get()->map(fn ($row) => (array) $row)->sort()->values()->all(),
            self::TABLES,
        ));
    }

    /**
     * Twenty labels in a skipped bucket and twenty others in the next: the later ones are collected first and
     * kept, so the repaired bucket holds `other` alone.
     *
     * @param  \Closure(string): array<string, mixed>  $event  the event that carries a label
     */
    private function assertAGapRepairedLaterLeavesTwentyLabels(string $dim, \Closure $event): void
    {
        foreach (['early', 'later'] as $i => $name) {
            $this->deliverAndFoldNow(array_map(fn (int $n): array => $event("{$name}{$n}"), range(1, 20)));
            $this->minutes(6);
            $i === 0 && $this->artisan('mezzanine:stats', ['--skip-to' => '2026-08-26 12:05'])->assertSuccessful();
        }

        $this->collect();
        $this->artisan('mezzanine:stats', ['--from' => '2026-08-26 12:00', '--to' => '2026-08-26 12:05'])->assertSuccessful();

        $this->assertSame(['other' => 20], DB::table('stats_dim_5m')->where('bucket_start', '2026-08-26 12:00:00')->pluck('n', 'label')->all());
        $this->assertSame(21, DB::table('stats_dim_1h')->where('dim', $dim)->count());
    }

    /** In every bucket and every hour, the helper types hold what the agent's own row does. */
    private function assertHelperTypesAddUp(): void
    {
        foreach (['5m', '1h'] as $step) {
            $sums = fn (string $table, string $n, string $ms): array => DB::table($table)->selectRaw("bucket_start, SUM({$n}) AS n, SUM({$ms}) AS ms")
                ->groupBy('bucket_start')->havingRaw('n + ms > 0')->orderBy('bucket_start')->get()->map(fn ($row): array => (array) $row)->all();

            $this->assertNotSame([], $sums("stats_{$step}", 'helpers_started', 'helper_ms'));
            $this->assertSame($sums("stats_{$step}", 'helpers_started', 'helper_ms'), $sums("stats_dim_{$step}", 'n', 'ms'), $step);
        }
    }

    private function assertTimesAddUp(): void
    {
        $this->assertGreaterThan(0, DB::table('stats_5m')->count());
        $this->assertSame(0, DB::table('stats_5m')
            ->whereRaw('seen_ms > 300000 OR working_ms + idle_ms + blocked_ms + stalled_ms > seen_ms')->count());
    }
}
