<?php

namespace Tests\Feature\Sweep;

use PHPUnit\Framework\Attributes\TestWith;
use Tests\Feature\Feed\OutboxWire;
use Tests\Support\DrivesAWait;

/**
 * AT-D2-39 — a seat that was out of contact and is back still waiting for a person has its helpers back at its
 * first heartbeat (`docs/design/FLEET-STATE.md` § 4.6, § 6.5). `AHelperTheServerLetGoComesBackTest` has the seat
 * that waits for nobody, and `Tests\Feature\Stats\StatsCollectionTest` what the Stats count.
 *
 * The heartbeat leads a returning seat's backlog, so each test folds it first.
 */
class AHelperComesBackWithItsWaitingDeskTest extends SweepTestCase
{
    use DrivesAWait;

    public function test_a_waiting_helper_is_back_at_its_seats_first_heartbeat(): void
    {
        [$helper] = $this->aHelperLostDuringItsWait();
        $mark = (new OutboxWire)->mark();
        $this->assertSame([], $this->shown());

        $this->backInContact('12:40:00');

        $this->assertSame([null, 'post_tool_use', '26 13:40:00.000'], [$this->dispatch($helper)->closed_at, $this->dispatch($helper)->close_source, $this->ceiling($helper)]);
        $this->assertSame([$helper], $this->shown());
        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertSame([['2026-08-26 12:26:00.000', '2026-08-26 12:40:07.000']], $this->absences($helper), 'away from the close to the fold of the heartbeat');
        $this->assertSame([[$helper]], $this->announced($mark), 'one delta, and it holds the helper');

        $this->at('13:41:00', everyMinutes: 4);
        $this->sweep();
        $this->assertOpen($helper);
    }

    public function test_an_outage_with_no_wait_brings_nobody_back(): void
    {
        $helper = $this->launch();
        $this->at('12:10:00');
        $this->silence(16);
        $this->backInContact('12:40:00');

        $this->assertSame('server_offline', $this->closedBy($helper));
    }

    public function test_a_helper_lost_before_the_wait_began_stays_away(): void
    {
        $helper = $this->launch();
        $this->silence(16);
        $this->askAt('12:30:00', null);
        $this->backInContact('12:31:00');

        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertSame('server_offline', $this->closedBy($helper));
    }

    /** The request is another agent's too, so it outlasts the helper. */
    public function test_a_helper_that_stopped_during_the_outage_is_closed_by_its_stop_and_stays_closed(): void
    {
        [$helper] = $this->aHelperLostDuringItsWait();

        $this->backInContact('12:40:00');
        $this->assertOpen($helper);
        $this->send(...$this->stopHelper($helper));
        $this->backInContact('12:41:00');

        $this->assertNull($this->requestRow()->resolved_at);
        $this->assertSame(['subagent_stop_hook', 1], [$this->closedBy($helper), count($this->absences($helper))]);
    }

    public function test_a_wait_answered_during_the_outage_shows_the_helper_until_its_stop_is_folded(): void
    {
        [$helper, $request, $command] = $this->aHelperLostDuringItsWait();

        $this->backInContact('12:40:00');
        $this->assertSame([$helper], $this->shown());
        $this->answer($request, $command);
        $this->advanceServerClock(5);
        $this->send(...$this->command($helper), ...$this->stopHelper($helper));
        $this->backInContact('12:41:00');

        $this->assertSame([], $this->shown());
        $this->assertSame(['subagent_stop_hook', 1], [$this->closedBy($helper), count($this->absences($helper))]);
    }

    public function test_a_machine_that_restarted_takes_its_dead_helper_off_again(): void
    {
        [$helper] = $this->aHelperLostDuringItsWait();

        $this->backInContact('12:40:00');
        $this->send(...$this->reap($helper, 'reap_reporter_restart', 'reporter_restart'));
        $this->backInContact('12:41:00');

        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertSame(['reap_reporter_restart', 1], [$this->closedBy($helper), count($this->absences($helper))]);
    }

    public function test_a_seat_back_with_its_reporting_off_has_no_helper_back(): void
    {
        [$helper] = $this->aHelperLostDuringItsWait();
        $this->reports = false;
        $this->backInContact('12:40:00');

        $this->assertSame('disabled', $this->state()->render_state);
        $this->assertSame('server_offline', $this->closedBy($helper));
    }

    public function test_a_helper_that_died_on_friday_is_not_back_on_monday_and_the_new_sessions_is(): void
    {
        [$dead, $new] = $this->aHelperThatDiedOnFriday(another: true);
        $this->at('09:35:00');
        $this->silence(16);
        $this->assertSame(['server_offline', 'server_offline'], [$this->closedBy($dead), $this->closedBy($new)]);

        $this->backInContact('09:55:00');

        $this->assertSame([$new], $this->shown());
        $this->assertSame([1, 0], [count($this->absences($new)), count($this->absences($dead))]);
        $this->assertSame('server_offline', $this->closedBy($dead));
    }

    public function test_a_helper_whose_command_ran_past_the_last_waits_end_is_back(): void
    {
        [$helper] = $this->aCommandAcrossTheEndOfAWait('14:02:00', '14:05:00', '14:06:00', '14:08:00');
        $this->at('14:10:00');
        $this->silence(16);
        $this->assertSame('server_offline', $this->closedBy($helper));

        $this->backInContact('14:30:00');

        $this->assertOpen($helper);
        $this->assertSame('26 15:30:00.000', $this->ceiling($helper));
        $this->assertCount(1, $this->absences($helper));
    }

    /** The sweep keeps time while the fold is stopped, so it lets the helper go before the fold has read that it waits. */
    #[TestWith(['12:58:00', '13:30:00', '13:58:00'])]
    #[TestWith(['12:00:30', '12:30:00', '13:00:30'], 'let go before the request was received')]
    public function test_a_helper_that_began_to_wait_while_the_fold_was_stopped_is_back_and_stays(string $lastFolded, string $stops, string $left): void
    {
        $helper = $this->launch();
        $this->at($lastFolded);
        $this->send(...$this->command($helper));
        $this->at($stops);
        $this->folding = false;
        $this->at('13:20:00');
        $this->send(...$this->command($helper));
        [$request, $command] = $this->askAt('13:55:06', $helper);
        $this->at('16:00:00');
        $this->assertSame('server_orphan', $this->closedBy($helper));

        $this->foldOneByOne();
        $this->assertSame([$helper], $this->shown());
        $this->at('18:00:00');

        $this->assertSame([$helper], $this->shown());
        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertSame(["2026-08-26 {$left}.000"], array_column($this->absences($helper), 0));
        $this->answer($request, $command);
        $live = $this->rowWithoutIds($helper);
        $this->rebuild();
        $this->assertSame($live, $this->rowWithoutIds($helper));
    }

    public function test_a_helper_answered_before_the_fold_caught_up_is_back_for_the_hour_after_the_answer(): void
    {
        $helper = $this->launch();
        $this->at('12:30:00');
        $this->folding = false;
        [$request, $command] = $this->askAt('12:50:00', $helper);
        $this->at('14:30:30');
        $this->answer($request, $command);
        $this->at('15:00:00');

        $this->foldOneByOne();

        $this->assertSame([$helper], $this->shown());
        $this->assertSame('26 15:30:30.000', $this->ceiling($helper));
        $this->assertCount(1, $this->absences($helper));
    }

    public function test_a_helper_silent_for_an_hour_when_the_wait_began_stays_away(): void
    {
        $helper = $this->launch();
        $this->at('13:30:00');
        $this->assertSame('server_orphan', $this->closedBy($helper));
        $this->askAt('13:31:00', null);
        $this->at('13:40:00');

        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertSame([], $this->shown());
    }

    public function test_heartbeats_that_waited_hours_for_the_fold_bring_nobody_back(): void
    {
        $helper = $this->launch();
        $this->askAt('12:06:00', $helper);
        $this->folding = false;
        $this->at('12:30:00');
        $this->silence(90);
        $this->assertSame('server_offline', $this->closedBy($helper));

        $this->foldOneByOne();
        $this->assertSame([], $this->absences($helper));

        $this->backInContact('14:10:00');
        $this->assertOpen($helper);
        $this->assertCount(1, $this->absences($helper));
    }

    /** @return array{string, string, string} the helper, closed at 12:26, its request and its command */
    private function aHelperLostDuringItsWait(): array
    {
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('12:10:00');
        $this->silence(16);
        $this->assertSame('server_offline', $this->closedBy($helper));

        return [$helper, $request, $command];
    }
}
