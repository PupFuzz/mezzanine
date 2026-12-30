<?php

namespace Tests\Feature\Fold;

use App\Fold\Clock;
use App\Read\Headlines;
use Illuminate\Support\Facades\DB;

/**
 * What a desk reads when a command the reporter had already given up on (A) finishes while something else is still
 * running (`docs/design/EVENT-SCHEMA.md § 8.2`). The reporter sends A's finish as a pair with no known start, and the
 * pair moves nothing that is open.
 *
 * The events are written by hand to the shape `fleet-reporter.selftest.py` § 25c asserts on the reporter's side (L1, L3
 * and L4). `$guessed` is the wire of a seat behind reporter 0.11.13, which takes A's finish for the running command's: the
 * control test shows what the desk then reads, so each other test is over a wire that can fail it.
 */
class ALateCloseEndsNoOtherCommandTest extends FoldTestCase
{
    public function test_the_desk_is_never_idle_under_a_running_command_and_no_turn_is_counted(): void
    {
        [$states, $turns, $b] = $this->turnEndsUnderB(guessed: false);

        $this->assertNotContains('idle', $states);
        $this->assertSame(0, $turns);
        $this->assertSame(['completed', 'tombstone_ref'], [$b->outcome, $b->match_kind]);
    }

    public function test_a_wait_on_a_person_stays_up_until_its_own_command_ends(): void
    {
        [$afterA, $afterB] = $this->bWaitsForAPerson(guessed: false);

        $this->assertSame(['blocked', null], $afterA);
        $this->assertSame(['working', 'granted'], $afterB);
    }

    public function test_a_helper_stays_until_it_stops(): void
    {
        [$open, $afterStop] = $this->helperIsBetweenCommands(guessed: false);

        $this->assertSame([1, 1, 1], $open, 'after A finishes, at the helper\'s next command, and at that command\'s end');
        $this->assertSame(0, $afterStop);
    }

    /** The control: the same three from a seat behind this version. */
    public function test_a_seat_that_guesses_reads_idle_drops_the_wait_and_loses_the_helper(): void
    {
        [$states, $turns] = $this->turnEndsUnderB(guessed: true);
        $this->assertSame('idle', end($states), 'the turn has ended and B still runs');
        $this->assertSame(2, $turns);

        $this->assertSame(['working', 'granted'], $this->bWaitsForAPerson(guessed: true)[0]);
        $this->assertSame([0, 0, 0], $this->helperIsBetweenCommands(guessed: true)[0]);
    }

    /**
     * B runs, A finishes, the turn ends, B finishes.
     *
     * @return array{list<string>, int, object} the desk's state after each event while B runs, the turns the lobby
     *                                          counts once B has finished, and B's row
     */
    private function turnEndsUnderB(bool $guessed): array
    {
        [$a, $b] = [$this->ulid(), $this->ulid()];
        $this->reaped($a);
        $this->deliverAndFold([$this->event('turn.start', ['prompt_chars' => 8])]);

        $states = $this->statesOver([
            $this->toolStart($b),
            ...$this->aFinishes($guessed ? $b : null),
            ...$guessed ? [] : [$this->reap($b)],
            $this->turnEnd($guessed ? [] : ['open_calls_at_end' => 1, 'aborted_call_ids' => [$b]]),
        ]);
        $this->statesOver($guessed ? $this->unknownStart() : [$this->toolEnd($b, over: ['match' => 'tombstone_ref'])]);

        return [$states, Headlines::build(Clock::toMs(Clock::sql(now())))['turns_finished']['total'], $this->row($b)];
    }

    /**
     * B waits for a person, A finishes, B is approved and finishes.
     *
     * @return list<array{string, string|null}> the desk's state and the request's resolution, after A's finish and after B's
     */
    private function bWaitsForAPerson(bool $guessed): array
    {
        [$b, $request] = [$this->ulid(), $this->ulid()];
        $this->deliverAndFold([
            $this->event('turn.start', ['prompt_chars' => 8]),
            $this->toolStart($b),
            $this->event('attention.request', [
                'request_id' => $request, 'source' => 'notification_hook', 'notification_kind' => 'permission_required',
                'call_id' => $b, 'open_calls' => 1,
            ]),
        ]);
        $this->assertSame('blocked', $this->state()->render_state);

        $granted = $this->event('attention.resolved', [
            'request_id' => $request, 'resolution' => 'granted', 'resolution_source' => 'call_close', 'waited_ms' => 1000,
        ]);
        $read = fn (): array => [
            $this->state()->render_state,
            DB::table('attention_requests')->where('request_id', $request)->value('resolution'),
        ];

        $this->statesOver([...$this->aFinishes($guessed ? $b : null), ...$guessed ? [$granted] : []]);
        $afterA = $read();
        $this->statesOver($guessed ? $this->unknownStart() : [$this->toolEnd($b), $granted]);

        return [$afterA, $read()];
    }

    /**
     * A helper is out and between commands, A finishes, the helper runs a command and stops.
     *
     * @return array{list<int>, int} the seat's open helpers after A's finish, at the helper's next command and at its end;
     *                               and after the helper's stop
     */
    private function helperIsBetweenCommands(bool $guessed): array
    {
        [$a, $helper, $command] = [$this->ulid(), $this->ulid(), $this->ulid()];
        $this->deliverAndFold([
            $this->event('turn.start', ['prompt_chars' => 8]),
            $this->toolStart($a),
            $this->toolStart($helper, 'Agent'),
            $this->event('subagent.spawn', ['call_id' => $helper, 'title' => 't', 'title_truncated' => false, 'subagent_type' => 'coder']),
            $this->reap($a),
            $this->turnEnd(['open_calls_at_end' => 1, 'aborted_call_ids' => [$a], 'background_tasks_open' => 1]),
        ]);
        $this->assertSame(1, $this->helpersOpen());

        $leaves = fn (string $source): array => $this->event('subagent.stop', [
            'call_id' => $helper, 'outcome' => 'completed', 'abort_reason' => null, 'duration_ms' => 1000, 'close_source' => $source,
        ]);
        $open = [];
        foreach ([
            [...$this->aFinishes($guessed ? $helper : null, 'Agent'), ...$guessed ? [$leaves('post_tool_use')] : []],
            [$this->toolStart($command, over: ['agent_scope' => 'subagent', 'parent_call_id' => $guessed ? null : $helper])],
            [$this->toolEnd($command)],
        ] as $step) {
            $this->statesOver($step);
            $open[] = $this->helpersOpen();
        }
        // A reporter that lost the helper sends nothing at its stop.
        $this->statesOver($guessed ? [] : [
            $this->toolEnd($helper, 'Agent', ['close_source' => 'subagent_stop_hook', 'match' => 'agent_id']),
            $leaves('subagent_stop_hook'),
        ]);

        return [$open, $this->helpersOpen()];
    }

    /** A turn that ends with `$call` still running: the reporter gives up on it. */
    private function reaped(string $call): void
    {
        $this->deliverAndFold([
            $this->event('turn.start', ['prompt_chars' => 8]),
            $this->toolStart($call),
            $this->reap($call),
            $this->turnEnd(['open_calls_at_end' => 1, 'aborted_call_ids' => [$call]]),
        ]);
    }

    /** @return array<string, mixed> */
    private function reap(string $call): array
    {
        return $this->toolEnd($call, over: [
            'outcome' => 'aborted', 'abort_reason' => 'turn_boundary', 'duration_source' => 'index',
            'close_source' => 'reap_turn_boundary', 'match' => 'reap',
        ]);
    }

    /** A's finish: a pair with no known start, or the end of the call a guessing reporter `$takes` it for. @return list<array<string, mixed>> */
    private function aFinishes(?string $takes, string $tool = 'Bash'): array
    {
        return $takes === null ? $this->unknownStart() : [$this->toolEnd($takes, $tool, ['match' => 'sole_open'])];
    }

    /** @return list<array<string, mixed>> */
    private function unknownStart(): array
    {
        $call = $this->ulid();

        return [$this->toolStart($call, over: ['synthesized' => true]), $this->toolEnd($call, over: ['match' => 'synthesized'])];
    }

    /** The desk's state after each event, each delivered and folded alone. @param  list<array<string, mixed>>  $events @return list<string> */
    private function statesOver(array $events): array
    {
        $states = [];
        foreach ($events as $event) {
            $this->deliverAndFold([$event]);
            $states[] = (string) $this->state()->render_state;
        }

        return $states;
    }

    private function helpersOpen(): int
    {
        return DB::table('calls')->where('seat_ref', $this->seatRef)->where('is_dispatch', 1)->whereNull('closed_at')->count();
    }

    private function row(string $call): object
    {
        return DB::table('calls')->where('seat_ref', $this->seatRef)->where('call_id', $call)->first();
    }
}
