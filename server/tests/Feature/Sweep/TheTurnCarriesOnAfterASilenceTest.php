<?php

namespace Tests\Feature\Sweep;

use PHPUnit\Framework\Attributes\DataProvider;

/**
 * A turn the SERVER closed on silence opens again when a tool runs in it (FLEET-STATE.md § 4.6.1).
 *
 * Every test here sends no second `turn.start`: the agent carries on with the turn it was in, and the
 * harness reports a prompt only when there is one.
 */
class TheTurnCarriesOnAfterASilenceTest extends SweepTestCase
{
    private function command(string $callId): array
    {
        return $this->event('tool.start', [
            'call_id' => $callId, 'tool_name' => 'Bash', 'descriptor' => 'Bash: ls',
            'descriptor_truncated' => false, 'agent_scope' => 'main', 'parent_call_id' => null,
            'harness_call_ref' => null, 'open_calls_before' => 0,
        ]);
    }

    private function commandEnd(string $callId, array $with = []): array
    {
        return $this->event('tool.end', $with + [
            'call_id' => $callId, 'tool_name' => 'Bash', 'outcome' => 'completed',
            'abort_reason' => null, 'duration_ms' => 900, 'duration_source' => 'harness',
            'close_source' => 'post_tool_use', 'match' => 'harness_ref',
        ]);
    }

    private function turnEnd(): array
    {
        return $this->event('turn.end', [
            'end_reason' => 'stop_hook', 'api_error_type' => null, 'duration_ms' => 9000,
            'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
            'background_tasks_open' => 0, 'tool_calls' => 1, 'failed_calls' => 0,
        ]);
    }

    private function sessionEnd(string $reason): array
    {
        return $this->event('session.end', [
            'end_reason' => $reason, 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0,
        ]);
    }

    private function sessionStart(string $source): array
    {
        return $this->event('session.start', [
            'source' => $source, 'project_label' => 'mezzanine',
            'harness_label' => 'claude-code/2.1.240', 'previous_session_id' => null,
        ]);
    }

    private function send(array ...$events): void
    {
        $this->deliver($events);
        $this->fold();
    }

    /** The lid closes for longer than the offline threshold: both clocks move and nothing is sent. */
    private function lidShut(): void
    {
        $this->advanceServerClock(1000);
        $this->clockMs += 1_000_000;
        $this->sweep();

        $this->assertSame('server_offline', $this->sessionRow()->turn_close_source, 'the control: the silence closed the turn');
        $this->assertSame('offline', $this->state()->render_state);
    }

    private function lidShutMidCommand(): string
    {
        $this->deliver($this->openCall());
        $this->fold();
        $this->lidShut();

        return $this->lastOpenCallId;
    }

    private function assertWorkingBetweenCommands(): void
    {
        $this->sweep();
        $this->assertSame(0, (int) $this->state()->open_calls, 'the control: no command is running');
        $this->assertNull($this->sessionRow()->ended_at);
        $this->assertTrue((bool) $this->sessionRow()->turn_open, 'the turn that carried on is not open');
        $this->assertSame('working', $this->state()->render_state);
    }

    public function test_the_command_that_ran_through_the_silence_finishes_and_the_agent_is_working(): void
    {
        $callId = $this->lidShutMidCommand();

        $this->send($this->commandEnd($callId));

        $this->assertWorkingBetweenCommands();
    }

    public function test_a_command_started_after_the_silence_leaves_the_agent_working_once_it_finishes(): void
    {
        $this->send($this->event('turn.start', ['prompt_chars' => 40]));
        $this->lidShut();

        $next = $this->ulid();
        $this->send($this->command($next));
        $this->assertTrue((bool) $this->sessionRow()->turn_open);

        // Its close is a reap, which opens nothing: the start is what this test measures.
        $this->send($this->commandEnd($next, [
            'outcome' => 'aborted', 'abort_reason' => 'reporter_restart',
            'close_source' => 'reap_reporter_restart', 'match' => 'reap',
        ]));
        $this->assertWorkingBetweenCommands();
    }

    /** A sleep past 90 minutes: on waking, the flusher closes the session for silence as well. */
    public function test_a_turn_closed_by_the_reporters_silence_close_carries_on_too(): void
    {
        $this->send($this->event('turn.start', ['prompt_chars' => 40]));
        $this->send($this->sessionEnd('inferred_silence'));
        $this->assertSame('session_close', $this->sessionRow()->turn_close_source, 'the control');

        $next = $this->ulid();
        $this->send($this->command($next), $this->commandEnd($next));

        $this->assertWorkingBetweenCommands();
    }

    /** What ends the reopened turn, and what the seat then is. */
    public static function endings(): array
    {
        return [
            'the turn ends' => ['turn', 'idle', 'idle'],
            'the session exits' => ['exit', 'unknown', 'unknown'],
            'the reporter closes the session for silence' => ['silence', 'unknown', 'unknown'],
            'the seat goes offline again' => ['offline', 'offline', 'unknown'],
        ];
    }

    #[DataProvider('endings')]
    public function test_the_turn_that_carried_on_ends_like_any_other(string $how, string $render, string $activity): void
    {
        $this->send($this->commandEnd($this->lidShutMidCommand()));
        $this->assertWorkingBetweenCommands();

        match ($how) {
            'turn' => $this->send($this->turnEnd()),
            'exit' => $this->send($this->sessionEnd('prompt_input_exit')),
            'silence' => $this->send($this->sessionEnd('inferred_silence')),
            'offline' => $this->lidShut(),
        };
        $this->sweep();

        $this->assertFalse((bool) $this->sessionRow()->turn_open);
        $this->assertSame([$render, $activity], [$this->state()->render_state, $this->state()->activity_state]);
    }

    /** The turn finished while the network was down: its whole spool lands at once and it is over. */
    public function test_a_turn_that_finished_during_the_silence_is_idle(): void
    {
        $this->deliver($this->openCall());
        $this->fold();
        $spooled = [$this->commandEnd($this->lastOpenCallId), $this->turnEnd()];
        $this->advanceServerClock(1000);
        $this->sweep();

        $this->send(...$spooled);
        $this->sweep();

        $this->assertSame('idle', $this->state()->render_state);

        // A tool event after the turn's own end is not the turn carrying on.
        $this->send($this->commandEnd($this->ulid(), ['match' => 'synthesized']));
        $this->assertSame('idle', $this->state()->render_state);
    }

    /** Events that say nothing about the turn: the harness may be gone, or the person stopped it. */
    public static function notTheTurn(): array
    {
        return [
            'the reporter restarted and reaped the call' => [
                ['abort_reason' => 'reporter_restart', 'close_source' => 'reap_reporter_restart', 'match' => 'reap'],
            ],
            'the person interrupted the command' => [
                ['abort_reason' => 'interrupted', 'close_source' => 'post_tool_use_failure'],
            ],
        ];
    }

    #[DataProvider('notTheTurn')]
    public function test_an_aborted_command_does_not_reopen_the_turn(array $close): void
    {
        $this->send($this->commandEnd($this->lidShutMidCommand(), ['outcome' => 'aborted'] + $close));
        $this->sweep();

        $this->assertFalse((bool) $this->sessionRow()->turn_open);
        $this->assertSame('unknown', $this->state()->render_state);
    }

    /** The machine restarted during the silence and the session was resumed, with no prompt yet. */
    public function test_a_resume_after_the_silence_does_not_reopen_the_turn(): void
    {
        $this->lidShutMidCommand();

        $this->send($this->sessionStart('resume'));
        $this->sweep();

        $this->assertNull($this->sessionRow()->ended_at, 'the control: the resume reopened the session');
        $this->assertFalse((bool) $this->sessionRow()->turn_open);
        $this->assertSame('unknown', $this->state()->render_state);
    }

    /** A hook that outlives the session it ran in opens nothing there, now or at the next resume. */
    public function test_a_command_finishing_after_an_exit_leaves_the_turn_closed(): void
    {
        $this->deliver($this->openCall());
        $this->send($this->sessionEnd('prompt_input_exit'));
        $this->send($this->commandEnd($this->lastOpenCallId, ['outcome' => 'failed', 'close_source' => 'post_tool_use_failure']));
        $this->assertFalse((bool) $this->sessionRow()->turn_open);

        $this->send($this->sessionStart('resume'));
        $this->sweep();
        $this->assertFalse((bool) $this->sessionRow()->turn_open);
        $this->assertSame('unknown', $this->state()->render_state);
    }

    /** A tool of the run that exited, delivered behind the resume that followed it. */
    public function test_a_command_older_than_the_close_does_not_reopen_the_turn_of_a_resumed_session(): void
    {
        $this->deliver($this->openCall());
        $late = $this->commandEnd($this->lastOpenCallId);
        $this->send($this->sessionEnd('prompt_input_exit'), $this->sessionStart('resume'));
        $this->assertNull($this->sessionRow()->ended_at, 'the control: the session is open');

        $this->send($late);

        $this->assertFalse((bool) $this->sessionRow()->turn_open);
        $this->assertSame('unknown', $this->state()->activity_state);
    }

    /** The replay never sees the sweeper's close, so its turn never closed: both read the same. */
    public function test_a_rebuild_agrees_with_the_live_fold(): void
    {
        $this->send($this->commandEnd($this->lidShutMidCommand()));
        $this->assertWorkingBetweenCommands();

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
        $this->assertWorkingBetweenCommands();

        $this->send($this->turnEnd());
        $live = $this->turnAndState();
        $this->assertSame('idle', $live['activity_state']);

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
        $this->assertSame($live, $this->turnAndState());
    }

    private function turnAndState(): array
    {
        $session = $this->sessionRow();

        return [
            'activity_state' => $this->state()->activity_state,
            'ended_at' => $session->ended_at,
            'turn_open' => $session->turn_open,
            'turn_close_source' => $session->turn_close_source,
            'last_turn_end_reason' => $session->last_turn_end_reason,
            'last_turn_ended_at' => $session->last_turn_ended_at,
        ];
    }
}
