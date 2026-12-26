<?php

namespace Tests\Feature\Sweep;

use App\Fold\Clock;
use Illuminate\Support\Facades\DB;

/**
 * What the server writes on an open call it closes itself, at each place it does so: the session's
 * end with its turn open, the session's end with its turn already ended, the orphan ceiling and
 * offline quiescence (`docs/design/FLEET-STATE.md § 4.6`, `§ 4.6.1`).
 *
 * The seat clock and the server clock stand apart in every case, so a close stamped from the wrong
 * one does not match.
 */
class EveryServerCloseWritesItsOwnValuesTest extends SweepTestCase
{
    public function test_a_session_end_with_its_turn_open(): void
    {
        $this->deliver($this->twoOpenCalls());
        [$eventTime, $receivedAt] = $this->endSession();

        $this->assertClosed($eventTime, $receivedAt, 'session_close', 'server_session_close');
        $this->assertPredicate($receivedAt);
        $this->assertSame(2, $this->counter('session_close_orphans'));

        $session = $this->sessionRow();
        $this->assertFalse((bool) $session->turn_open);
        $this->assertSame('session_close', $session->turn_close_source);
        $this->assertSame(2, (int) $session->last_turn_aborted_count);
    }

    public function test_a_session_end_after_its_turn_ended(): void
    {
        $this->deliver([...$this->twoOpenCalls(), $this->event('turn.end', [
            'end_reason' => 'stop_hook', 'api_error_type' => null, 'duration_ms' => 9000,
            'open_calls_at_end' => 2, 'aborted_call_ids' => [], 'stop_hook_active' => false,
            'background_tasks_open' => 0, 'tool_calls' => 2, 'failed_calls' => 0,
        ])]);
        [$eventTime, $receivedAt] = $this->endSession();

        $this->assertClosed($eventTime, $receivedAt, 'session_close', 'server_session_close');
        $this->assertPredicate($receivedAt);
        $this->assertSame(2, $this->counter('session_close_orphans'));

        // The turn keeps the record its own `turn.end` wrote.
        $session = $this->sessionRow();
        $this->assertSame('stop_hook', $session->last_turn_end_reason);
        $this->assertSame(0, (int) $session->last_turn_aborted_count);
        $this->assertSame(2, (int) $session->last_turn_tool_calls);
    }

    public function test_the_orphan_ceiling(): void
    {
        $this->deliver($this->twoOpenCalls());
        $this->fold();
        $this->advanceServerClock(16 * 60);
        $this->stayAlive();
        $this->sweep();

        $now = Clock::sql(now());
        $this->assertClosed($now, $now, 'orphan_timeout', 'server_orphan');
        $this->assertPredicate($now);
        $this->assertSame(2, $this->counter('server_orphan_closes'));
        $this->assertSame(2, $this->counter('orphan_timeout_closes'));
    }

    public function test_offline_quiescence(): void
    {
        // Dispatch calls: their own ceiling is not due when the seat crosses `offline`.
        $this->deliver($this->twoOpenCalls('Agent'));
        $this->fold();
        $this->advanceServerClock(1000);
        $this->sweep();

        $now = Clock::sql(now());
        $this->assertClosed($now, $now, 'seat_offline', 'server_offline');
        $this->assertPredicate($now);
        $this->assertSame(2, $this->counter('offline_quiesced_calls'));
        $this->assertSame(0, $this->counter('session_close_orphans'));
    }

    /** @return list<array<string, mixed>> */
    private function twoOpenCalls(string $tool = 'Bash'): array
    {
        return [...$this->openCall($tool), $this->openCall($tool)[1]];
    }

    /** @return array{string, string} the `session.end`'s own `event_time` and `received_at` */
    private function endSession(): array
    {
        $this->deliver([$this->event('session.end', [
            'end_reason' => 'logout', 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0,
        ])]);
        $this->fold();

        $end = DB::table('events')->where('seat_ref', $this->seatRef)->where('kind', 'session.end')->first();
        $this->assertNotSame($end->event_time, $end->received_at, 'the fixture cannot tell the two clocks apart');

        return [$end->event_time, $end->received_at];
    }

    private function assertClosed(string $closedAt, string $receivedAt, string $abortReason, string $closeSource): void
    {
        $columns = ['closed_at', 'closed_received_at', 'outcome', 'abort_reason', 'close_source'];
        $expected = array_combine($columns, [$closedAt, $receivedAt, 'aborted', $abortReason, $closeSource]);

        $this->assertSame([$expected, $expected], DB::table('calls')->where('seat_ref', $this->seatRef)
            ->orderBy('id')->get($columns)->map(fn (object $call) => (array) $call)->all());
    }

    private function assertPredicate(string $at): void
    {
        $row = $this->predicate('call_closed_by_wire');
        $this->assertSame([0, 2, $at], [(int) $row->true_count, (int) $row->false_count, $row->last_false_at]);
    }
}
