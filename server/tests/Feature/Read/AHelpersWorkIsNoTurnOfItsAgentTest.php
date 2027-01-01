<?php

namespace Tests\Feature\Read;

use App\Fold\Clock;
use App\Read\Headlines;
use Tests\Feature\Fold\FoldTestCase;

/**
 * The lobby's *turns finished* (`docs/design/FLEET-STATE.md § 8.2.5`) over one turn that ends with a helper still at work,
 * while the seat's reporter is restarted: the helper's commands are its own, and none of them is a turn of its agent.
 *
 * The events are written by hand to the shape the reporter spools, which `fleet-reporter.selftest.py` § 25b asserts for the
 * first two tests (its R1c and R1). The third is a seat behind reporter 0.11.6, whose restart closes the helper.
 */
class AHelpersWorkIsNoTurnOfItsAgentTest extends FoldTestCase
{
    private const NEXT_SESSION = 'c1ea7000-0000-4000-8000-000000000001';

    private const COMMANDS = 3;

    public function test_a_helper_kept_across_a_clear_and_a_restart_leaves_its_agent_one_finished_turn(): void
    {
        $dispatch = $this->turnEndsWithAHelperOut();
        $this->conversationIsCleared($dispatch);
        $this->helperRuns($dispatch, self::NEXT_SESSION);

        $this->assertSame([['from' => 'offline', 'to' => 'working', 'cause' => 'wire_event']], $this->transitions());

        $this->helperStops($dispatch, self::NEXT_SESSION);

        $this->assertSame('idle', $this->state()->activity_state);
        $this->assertSame(1, $this->turnsFinished());
    }

    /** Its last `turn.end` counted a background task, and no session end took the count back: the seat's rest is not known. */
    public function test_with_no_clear_the_desk_works_until_the_helper_stops_and_no_turn_is_counted(): void
    {
        $dispatch = $this->turnEndsWithAHelperOut();
        $this->helperRuns($dispatch, $this->sessionId);

        $this->assertSame([['from' => 'offline', 'to' => 'working', 'cause' => 'wire_event']], $this->transitions());

        $this->helperStops($dispatch, $this->sessionId);

        $this->assertSame('unknown', $this->state()->activity_state);
        $this->assertSame(0, $this->turnsFinished());
    }

    /** The control: the same work from a reporter that closes the helper at its restart reads as a turn for each command. */
    public function test_a_seat_behind_this_version_counts_the_restart_and_every_command(): void
    {
        $dispatch = $this->turnEndsWithAHelperOut();
        $this->conversationIsCleared($dispatch);
        $this->dispatchCloses($dispatch, self::NEXT_SESSION, 'aborted', 'reporter_restart', 'reap_reporter_restart', 'reap');
        $this->helperRuns(null, self::NEXT_SESSION);

        $this->assertSame('idle', $this->state()->activity_state);
        $this->assertSame(1 + self::COMMANDS, $this->turnsFinished());
    }

    private function turnsFinished(): int
    {
        return Headlines::build(Clock::toMs(Clock::sql(now())))['turns_finished']['total'];
    }

    private function turnEndsWithAHelperOut(): string
    {
        $dispatch = $this->ulid();

        $this->deliverAndFold([
            $this->event('turn.start', ['prompt_chars' => 88]),
            $this->toolStart($dispatch, 'Agent'),
            $this->event('subagent.spawn', [
                'call_id' => $dispatch, 'title' => 'check the links', 'title_truncated' => false, 'subagent_type' => 'coder',
            ]),
            $this->turnEnd(['background_tasks_open' => 1]),
        ]);

        return $dispatch;
    }

    private function conversationIsCleared(string $dispatch): void
    {
        $end = $this->sessionEnd('clear');
        $end['data']['carried_call_ids'] = [$dispatch];

        $this->deliverAndFold([$end, $this->sessionStart('clear', self::NEXT_SESSION)]);
    }

    /** Each command is folded at its start and at its end, so a state it only passes through is written down. */
    private function helperRuns(?string $dispatch, string $session): void
    {
        for ($i = 0; $i < self::COMMANDS; $i++) {
            $call = $this->ulid();
            $this->deliverAndFold([$this->toolStart($call, over: ['agent_scope' => 'subagent', 'parent_call_id' => $dispatch], sessionId: $session)]);
            $this->deliverAndFold([$this->toolEnd($call, sessionId: $session)]);
        }
    }

    private function helperStops(string $dispatch, string $session): void
    {
        $this->dispatchCloses($dispatch, $session, 'completed', null, 'subagent_stop_hook', 'agent_id');
    }

    private function dispatchCloses(string $dispatch, string $session, string $outcome, ?string $reason, string $source, string $match): void
    {
        $this->deliverAndFold([
            $this->toolEnd($dispatch, 'Agent', ['outcome' => $outcome, 'abort_reason' => $reason, 'duration_source' => 'index', 'close_source' => $source, 'match' => $match], $session),
            $this->event('subagent.stop', [
                'call_id' => $dispatch, 'outcome' => $outcome, 'abort_reason' => $reason, 'duration_ms' => 1000, 'close_source' => $source,
            ], $session),
        ]);
    }
}
