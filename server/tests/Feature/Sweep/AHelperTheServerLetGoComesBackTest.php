<?php

namespace Tests\Feature\Sweep;

use App\Fold\Fold;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Feature\Feed\OutboxWire;
use Tests\Support\DrivesAHelper;

/**
 * AT-D2-37 — a helper the server let go comes back at its next command (`docs/design/FLEET-STATE.md` § 4.6,
 * § 6.5): a command undoes a close the server made on a guess and none the seat made, and a rebuild agrees.
 * `Tests\Feature\Stats\StatsCollectionTest` has what the Stats count for one.
 *
 * The server clock starts at 12:00:00.
 */
class AHelperTheServerLetGoComesBackTest extends SweepTestCase
{
    use DrivesAHelper;

    public function test_a_helper_dropped_at_its_ceiling_comes_back_at_its_next_command(): void
    {
        $helper = $this->startHelper();
        $opened = $this->dispatch($helper)->opened_received_at;
        $this->minutes(61);
        $this->assertSame('server_orphan', $this->dispatch($helper)->close_source);
        $this->assertSame(0, (int) $this->state()->open_calls);
        $this->assertSame([], $this->shown());
        $version = (int) $this->state()->state_version;
        $mark = (new OutboxWire)->mark();

        $this->deliverAndFoldNow([$this->toolStart($this->ulid(), 'Bash', ['agent_scope' => 'subagent', 'parent_call_id' => $helper])]);

        $this->assertSame([
            'closed_at' => null, 'closed_received_at' => null, 'outcome' => null, 'abort_reason' => null,
            'close_source' => 'post_tool_use', 'orphan_due_at' => '2026-08-26 14:01:00.000', 'opened_received_at' => $opened,
        ], $this->columns($helper, ['closed_at', 'closed_received_at', 'outcome', 'abort_reason', 'close_source', 'orphan_due_at', 'opened_received_at']));
        $this->assertSame([$helper], $this->shown());
        $this->assertSame('working', $this->state()->render_state);
        $this->assertGreaterThan($version, (int) $this->state()->state_version);
        $this->assertSame([[$helper]], $this->announced($mark), 'one delta, and it holds the helper');
        $this->assertSame([['2026-08-26 13:00:00.000', '2026-08-26 13:01:00.000']], $this->absences($helper), 'away from its ceiling to the fold of the command');

        $this->workFor(180, $helper, fn (int $minute) => $this->assertSame([$helper], $this->shown(), "not shown at minute {$minute}"));
        $this->assertARebuildAgrees($helper);

        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame('completed', $this->dispatch($helper)->outcome);
        $this->assertARebuildAgrees($helper);
    }

    public function test_a_helper_dropped_when_its_agent_went_quiet_comes_back_at_its_next_command(): void
    {
        $helper = $this->startHelper();
        $this->silence(16);
        $closed = $this->dispatch($helper);
        $this->assertSame(['server_offline', '2026-08-26 13:00:00.000'], [$closed->close_source, $closed->orphan_due_at]);

        $this->deliverAndFoldNow($this->heartbeats(1));
        $this->assertSame([], $this->shown(), 'the agent alone brings nobody back');
        $this->deliverAndFoldNow($this->command($helper));

        $this->assertSame([$helper], $this->shown());
        $this->assertSame([[$closed->closed_received_at, '2026-08-26 12:16:00.000']], $this->absences($helper), 'away from the close, not from the ceiling still to come');
        $this->assertLessThan($closed->orphan_due_at, $closed->closed_received_at);
        $this->assertARebuildAgrees($helper);

        $this->workFor(10, $helper);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertARebuildAgrees($helper);
    }

    public function test_a_helper_that_finished_while_its_agent_was_quiet_is_seen_and_gone(): void
    {
        $helper = $this->startHelper();
        $this->silence(16);
        $mark = (new OutboxWire)->mark();

        $this->deliverAndFoldNow([...$this->command($helper), ...$this->stopHelper($helper)]);

        $this->assertSame([[$helper], []], $this->announced($mark));
        $this->assertSame('completed', $this->dispatch($helper)->outcome);
        $this->assertCount(1, $this->absences($helper));
    }

    public function test_a_close_the_seat_made_is_not_undone(): void
    {
        $reaped = $this->startHelper();
        $this->minutes(61);
        $this->assertSame('server_orphan', $this->dispatch($reaped)->close_source, 'the control: a guess, for now');
        $this->deliverAndFoldNow($this->reap($reaped, 'reap_reporter_restart', 'reporter_restart'));

        $stopped = $this->startHelper(turn: false);
        $turnEnded = $this->startHelper(turn: false);
        $loggedOut = $this->startHelper(turn: false);
        $this->deliverAndFoldNow([...$this->stopHelper($stopped), ...$this->reap($turnEnded, 'reap_turn_boundary', 'turn_boundary'), $this->sessionEnd('logout')]);

        $helpers = [$reaped, $stopped, $turnEnded, $loggedOut];
        $rows = fn (): array => array_map(fn (string $helper): array => (array) $this->dispatch($helper), $helpers);
        $before = $rows();
        $this->assertSame(['reap_reporter_restart', 'subagent_stop_hook', 'reap_turn_boundary', 'server_session_close'], array_column($before, 'close_source'));

        $this->minutes(1);
        $this->deliverAndFoldNow(array_merge(...array_map($this->command(...), $helpers)));

        $this->assertSame($before, $rows());
        $this->assertSame(0, DB::table('helper_returns')->count());
    }

    /**
     * The reporter's guess that a silent session ended reaps no call, and it goes on naming the helper. One that
     * arrives in a backlog, behind the command that brought the helper back, leaves it on the floor.
     */
    #[TestWith(['inferred_silence', true])]
    #[TestWith(['logout', false])]
    public function test_a_silent_sessions_end_leaves_a_returned_helper_and_a_real_end_does_not(string $reason, bool $stays): void
    {
        $helper = $this->startHelper();
        $this->silence(16);
        $this->assertSame('server_offline', $this->dispatch($helper)->close_source);
        $orphans = $this->counter('session_close_orphans');
        $command = $this->ulid();

        $this->deliverAndFoldNow([
            $this->toolStart($command, 'Bash', ['agent_scope' => 'subagent', 'parent_call_id' => $helper]),
            $this->event('session.end', ['end_reason' => $reason, 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0, 'carried_call_ids' => []]),
        ]);

        $this->assertSame($reason, $this->sessionRow()->end_reason);
        $this->assertSame('server_session_close', $this->dispatch($command)->close_source, 'an ordinary call closes with its session');
        $this->assertSame($stays ? 1 : 2, $this->counter('session_close_orphans') - $orphans);
        $this->assertSame($stays ? 'post_tool_use' : 'server_session_close', $this->dispatch($helper)->close_source);
        $this->assertSame($stays ? [$helper] : [], $this->shown());

        $this->minutes(10);
        $this->deliverAndFoldNow($this->command($helper));

        $this->assertSame($stays ? [$helper] : [], $this->shown());
        $this->assertSame($stays ? '2026-08-26 13:26:00.000' : '2026-08-26 13:16:00.000', $this->dispatch($helper)->orphan_due_at);
        $this->assertSame($stays, $this->sessionRow()->ended_at === null, 'the command reopens a session that was only guessed to have ended');

        if ($stays) {
            $this->deliverAndFoldNow($this->stopHelper($helper));
            $this->assertSame('completed', $this->dispatch($helper)->outcome);
        }
    }

    public function test_a_rebuild_keeps_a_helper_that_came_back_after_its_session_went_silent(): void
    {
        $helper = $this->startHelper();
        $this->workFor(10, $helper);
        $this->minutes(60);
        $this->assertSame('server_orphan', $this->dispatch($helper)->close_source);
        $this->minutes(30);
        $this->deliverAndFoldNow([$this->sessionEnd('inferred_silence')]);
        $this->assertSame('server_orphan', $this->dispatch($helper)->close_source, 'the session end found it closed');
        $this->minutes(5);
        $this->deliverAndFoldNow($this->command($helper));
        $this->assertSame([$helper], $this->shown());

        $this->assertARebuildAgrees($helper);
        $this->assertSame([$helper], $this->shown(), 'the rebuilt agent has it');
        $this->assertCount(1, $this->absences($helper));

        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertARebuildAgrees($helper);
    }

    public function test_a_helper_that_was_idle_when_it_was_dropped_comes_back_working(): void
    {
        $helper = $this->startHelper();
        $activity = fn (string $state): array => $this->event('subagent.activity', ['call_id' => $helper, 'activity_state' => $state]);
        $this->workFor(10, $helper);
        $this->deliverAndFoldNow([$activity('idle')]);
        $this->minutes(61);
        $this->assertSame(['server_orphan', 'idle'], array_values($this->columns($helper, ['close_source', 'activity_state'])));

        // As the reporter sends them: the report, then the command.
        $this->deliverAndFoldNow([$activity('working'), ...$this->command($helper)]);

        $this->assertSame('working', $this->seat()['subagents'][0]['activity_state']);
        $this->assertARebuildAgrees($helper);
        $this->assertSame('working', $this->seat()['subagents'][0]['activity_state'], 'rebuilt');
    }

    /** The sweep keeps time while the fold is hours behind: a command folded past its own hour is no reason to bring the helper back. */
    public function test_a_helper_whose_commands_waited_hours_for_the_fold_comes_back_once(): void
    {
        $helper = $this->startHelper();
        $this->workUnfolded(200, $helper);
        $this->assertSame(['server_orphan', '2026-08-26 13:00:00.000'], array_values($this->columns($helper, ['close_source', 'orphan_due_at'])));
        $this->assertTrue($this->behind(), 'the control: the commands wait');

        $shown = $this->foldOneByOne(fn (): array => $this->shown());

        $this->assertSame(['2026-08-26 13:00:00.000'], array_column($this->absences($helper), 0), 'one absence, from its ceiling');
        $this->assertSame([[], [$helper]], array_values(array_unique($shown, SORT_REGULAR)), 'gone, then back');
        $this->assertSame([$helper], end($shown), 'and there to stay');
        $this->assertSame('2026-08-26 16:20:00.000', $this->dispatch($helper)->orphan_due_at);
        $this->assertARebuildAgrees($helper);

        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame([], $this->shown());
    }

    public function test_a_helper_that_finished_before_the_fold_caught_up_stays_gone(): void
    {
        $helper = $this->startHelper();
        $this->workUnfolded(90, $helper);
        $this->deliver($this->stopHelper($helper), age: false);
        $this->minutesUnfolded(120);
        $mark = (new OutboxWire)->mark();

        $this->foldOneByOne();

        $this->assertSame([], $this->announced($mark));
        $this->assertSame([], $this->absences($helper));
        $this->assertSame(
            ['subagent_stop_hook', 'completed', '2026-08-26 13:00:00.000'],
            array_values($this->columns($helper, ['close_source', 'outcome', 'orphan_due_at'])),
            'its own stop, and the ceiling the floor let it go at',
        );
    }

    // ── a fold that is behind ────────────────────────────────────────────────────────────────

    /** `$count` minutes of an agent that reports and a sweep that runs, with nothing folded. */
    private function minutesUnfolded(int $count): void
    {
        for ($i = 0; $i < $count; $i++) {
            $this->advanceServerClock(60);
            $this->deliver($this->heartbeats(1), age: false);
            $this->sweep();
        }
    }

    /** The same, with a command of the helper's every ten minutes. */
    private function workUnfolded(int $minutes, string $helper): void
    {
        for ($i = 0; $i < $minutes; $i += 10) {
            $this->minutesUnfolded(10);
            $this->deliver($this->command($helper), age: false);
        }
    }

    /**
     * The backlog, one event a second, with a sweep after each.
     *
     * @template T
     *
     * @param  (\Closure(): T)|null  $read
     * @return list<T> what `$read` gave after each
     */
    private function foldOneByOne(?\Closure $read = null): array
    {
        $fold = new Fold(windowBudgetMs: 0);
        $seen = [];

        while ($this->behind()) {
            $this->assertSame(1, $fold->pass());
            $this->advanceServerClock(1);
            $this->sweep();
            $read === null || $seen[] = $read();
        }

        return $seen;
    }

    // ── reading ──────────────────────────────────────────────────────────────────────────────

    /**
     * @param  list<string>  $names
     * @return array<string, mixed>
     */
    private function columns(string $call, array $names): array
    {
        return array_replace(array_flip($names), array_intersect_key((array) $this->dispatch($call), array_flip($names)));
    }

    /** `mezzanine:rebuild` leaves the helper's row and its absences as they were. */
    private function assertARebuildAgrees(string $helper): void
    {
        $held = fn (): array => [$this->rowWithoutIds($helper), $this->absences($helper)];
        $live = $held();
        $this->assertNotSame([], $live[1], 'the control: it was away');

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();

        $this->assertSame($live, $held());
    }
}
