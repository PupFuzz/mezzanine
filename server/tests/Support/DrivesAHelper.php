<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

/**
 * A helper as the reporter tells of it, on an agent that keeps reporting: its open, the commands it starts, and
 * its stop. For a `Tests\Feature\Sweep\SweepTestCase`.
 */
trait DrivesAHelper
{
    /** @param  list<array<string, mixed>>  $events */
    private function deliverAndFoldNow(array $events): void
    {
        $this->deliver($events, age: false);
        $this->fold();
    }

    /** `$count` minutes of an agent that reports: a heartbeat, the fold and the sweep at the end of each. */
    private function minutes(int $count): void
    {
        for ($i = 0; $i < $count; $i++) {
            $this->advanceServerClock(60);
            $this->deliverAndFoldNow($this->heartbeats(1));
            $this->sweep();
        }
    }

    /** `$count` minutes with nothing from the agent and the server up. Its next event is stamped after them. */
    private function silence(int $count): void
    {
        for ($i = 0; $i < $count; $i++) {
            $this->advanceServerClock(60);
            $this->sweep();
        }

        $this->clockMs = $this->nowMs();
    }

    private function startHelper(bool $turn = true): string
    {
        $call = $this->ulid();
        $this->deliverAndFoldNow([
            ...($turn ? [$this->event('turn.start', ['prompt_chars' => 4])] : []),
            $this->toolStart($call, 'Agent'),
            $this->spawn($call),
        ]);

        return $call;
    }

    /** @return array<string, mixed> */
    private function spawn(string $call, array $over = [], ?string $sessionId = null): array
    {
        return $this->event('subagent.spawn', $over + ['call_id' => $call, 'title' => 't', 'title_truncated' => false, 'subagent_type' => 'coder'], $sessionId);
    }

    /**
     * One command of a helper's, start and end. Its start names the dispatch call the helper runs under.
     *
     * @return list<array<string, mixed>>
     */
    private function command(string $helper, ?string $sessionId = null): array
    {
        $call = $this->ulid();

        return [
            $this->toolStart($call, 'Bash', ['agent_scope' => 'subagent', 'parent_call_id' => $helper], $sessionId),
            $this->toolEnd($call, sessionId: $sessionId),
        ];
    }

    /** The pair the reporter sends when a background helper stops. `$match` is `sole_open` when it lost the helper's binding. @return list<array<string, mixed>> */
    private function stopHelper(string $call, string $match = 'agent_id', ?string $sessionId = null): array
    {
        return [
            $this->toolEnd($call, 'Agent', ['close_source' => 'subagent_stop_hook', 'match' => $match], $sessionId),
            $this->event('subagent.stop', [
                'call_id' => $call, 'outcome' => 'completed', 'abort_reason' => null, 'duration_ms' => 1000, 'close_source' => 'subagent_stop_hook',
            ], $sessionId),
        ];
    }

    /**
     * The pair the reporter sends when it gives a helper's call up.
     *
     * @return list<array<string, mixed>>
     */
    private function reap(string $call, string $closeSource, string $abortReason): array
    {
        $close = ['call_id' => $call, 'outcome' => 'aborted', 'abort_reason' => $abortReason, 'duration_ms' => 1000, 'close_source' => $closeSource];

        return [$this->toolEnd($call, 'Agent', ['match' => 'reap', 'duration_source' => 'index'] + $close), $this->event('subagent.stop', $close)];
    }

    /** `$minutes` minutes of a helper that starts a command every ten; `$each` runs at the end of each minute. */
    private function workFor(int $minutes, string $helper, ?\Closure $each = null, ?string $sessionId = null): void
    {
        for ($i = 1; $i <= $minutes; $i++) {
            $this->minutes(1);
            $i % 10 === 0 && $this->deliverAndFoldNow($this->command($helper, $sessionId));
            $each === null || $each($i);
        }
    }

    private function dispatch(string $call): object
    {
        return DB::table('calls')->where('seat_ref', $this->seatRef)->where('call_id', $call)->first();
    }

    /** A call's whole row, for comparing with what a rebuild makes of it: a rebuilt call and session have new ids. @return array<string, mixed> */
    private function rowWithoutIds(string $call): array
    {
        $row = (array) $this->dispatch($call);
        $row['session_ref'] = DB::table('sessions')->where('id', $row['session_ref'])->value('session_id');

        return array_diff_key($row, ['id' => 0]);
    }
}
