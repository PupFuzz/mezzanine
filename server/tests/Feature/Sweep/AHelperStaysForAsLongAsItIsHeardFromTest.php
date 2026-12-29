<?php

namespace Tests\Feature\Sweep;

use App\Read\SeatObject;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\DrivesAHelper;

/**
 * AT-D2-36 — a helper is on the floor for as long as it is heard from (`docs/design/FLEET-STATE.md` § 4.6,
 * § 4.7): each command it starts renews its dispatch call's ceiling, and 60 minutes after the last one the sweep
 * closes the call.
 *
 * The server clock starts at 12:00:00. The agent reports every minute throughout, so no helper here leaves because
 * its agent went away; `Tests\Feature\Stats\StatsCollectionTest` has that one.
 */
class AHelperStaysForAsLongAsItIsHeardFromTest extends SweepTestCase
{
    use DrivesAHelper;

    #[TestWith(['agent_id'])]
    #[TestWith(['sole_open'])]
    public function test_a_working_helper_stays_until_it_stops(string $match): void
    {
        $helper = $this->startHelper();
        $this->deliverAndFoldNow([$this->turnEnd(['background_tasks_open' => 1])]);

        $this->workFor(180, $helper, function (int $minute) use ($helper): void {
            $this->assertNull($this->dispatch($helper)->closed_at, "closed at minute {$minute}");
            $this->assertSame(1, SeatObject::forSeatRef($this->seatRef, $this->nowMs())['subagents_open'], "not shown at minute {$minute}");
            $this->assertSame('working', $this->state()->render_state, "at minute {$minute}");
        });
        $this->assertSame(0, $this->counter('orphan_timeout_closes'));

        $this->deliverAndFoldNow($this->stopHelper($helper, $match));

        $this->assertSame(
            ['completed', '2026-08-26 15:00:00.000'],
            [$this->dispatch($helper)->outcome, $this->dispatch($helper)->closed_received_at],
        );
    }

    public function test_a_helper_that_falls_silent_leaves_sixty_minutes_after_its_last_command(): void
    {
        $helper = $this->startHelper();
        $this->workFor(30, $helper);
        $this->minutes(5);
        $this->deliverAndFoldNow([$this->event('subagent.activity', ['call_id' => $helper, 'activity_state' => 'idle'])]);
        $this->assertSame('idle', $this->dispatch($helper)->activity_state, 'the control: the report was folded');

        $this->assertSame('2026-08-26 13:30:00.000', $this->dispatch($helper)->orphan_due_at);

        $this->minutes(54);
        $this->assertNull($this->dispatch($helper)->closed_at, 'closed before its ceiling');

        $this->minutes(1);
        $this->assertSame('orphan_timeout', $this->dispatch($helper)->abort_reason);
        $this->assertSame('2026-08-26 13:30:00.000', $this->dispatch($helper)->closed_received_at);
    }

    public function test_a_ceiling_that_passed_before_the_command_arrived_is_not_renewed(): void
    {
        $helper = $this->startHelper();

        for ($i = 0; $i < 61; $i++) {              // no sweep runs, so the call is still open at the end
            $this->advanceServerClock(60);
            $this->deliverAndFoldNow($this->heartbeats(1));
        }

        $this->deliverAndFoldNow($this->command($helper));

        $this->assertNull($this->dispatch($helper)->closed_at, 'the control: the call is open');
        $this->assertSame('2026-08-26 13:00:00.000', $this->dispatch($helper)->orphan_due_at);
    }

    public function test_a_rebuild_gives_a_helper_that_worked_again_the_ceiling_it_left_at(): void
    {
        $helper = $this->startHelper();
        $this->workFor(10, $helper);
        $this->minutes(61);
        $this->assertSame('orphan_timeout', $this->dispatch($helper)->abort_reason);

        $this->workFor(180, $helper);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $this->assertSame('2026-08-26 13:10:00.000', $this->dispatch($helper)->orphan_due_at, 'live');

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();

        $this->assertSame('2026-08-26 13:10:00.000', $this->dispatch($helper)->orphan_due_at, 'rebuilt');
    }

    public function test_a_command_that_arrives_after_the_stop_changes_nothing(): void
    {
        $helper = $this->startHelper();
        $this->minutes(5);
        $this->deliverAndFoldNow($this->stopHelper($helper));
        $stopped = $this->leaving($helper);
        $this->assertSame('completed', $stopped['outcome']);

        $this->minutes(1);
        $this->deliverAndFoldNow($this->command($helper));

        $this->assertSame($stopped, $this->leaving($helper));
    }

    public function test_a_helper_carried_across_a_context_clear_is_still_renewed(): void
    {
        $next = 'b8e3d029-5c11-4f88-9a0d-3e72d5c9b024';
        $helper = $this->startHelper();
        $this->minutes(1);
        $this->deliverAndFoldNow([
            $this->turnEnd(['background_tasks_open' => 1]),
            $this->event('session.end', [
                'end_reason' => 'clear', 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0, 'carried_call_ids' => [$helper],
            ]),
            $this->sessionStart('clear', $next),
        ]);

        $this->workFor(120, $helper, fn (int $minute) => $this->assertNull($this->dispatch($helper)->closed_at, "closed at minute {$minute}"), $next);

        $this->deliverAndFoldNow($this->stopHelper($helper, sessionId: $next));
        $this->assertSame('completed', $this->dispatch($helper)->outcome);
    }

    public function test_a_revived_helper_is_renewed_under_its_new_call(): void
    {
        $first = $this->startHelper();
        $this->minutes(5);
        $this->deliverAndFoldNow($this->stopHelper($first));
        $stopped = $this->leaving($first);

        $this->minutes(5);
        $revived = $this->startHelper(turn: false);
        $this->workFor(120, $revived, fn (int $minute) => $this->assertNull($this->dispatch($revived)->closed_at, "closed at minute {$minute}"));

        $this->assertSame($stopped, $this->leaving($first));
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

    /** @return array<string, mixed> the call's ceiling and everything its close wrote */
    private function leaving(string $call): array
    {
        return array_intersect_key((array) $this->dispatch($call), array_flip(['orphan_due_at', 'closed_at', 'closed_received_at', 'outcome', 'close_source']));
    }
}
