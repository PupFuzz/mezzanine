<?php

namespace Tests\Feature\Sweep;

use App\Read\SeatObject;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\DrivesAWait;

/**
 * AT-D2-38 — while a seat waits for a person its helpers do not leave for silence, if each was launched, or
 * started a command, since the seat's last wait ended (`docs/design/FLEET-STATE.md` § 4.6, § 4.7): the sweep
 * holds them, the end of the wait gives them an hour, and a rebuild agrees.
 * `AHelperStaysForAsLongAsItIsHeardFromTest` has the seat that waits for nobody, and
 * `Tests\Feature\Stats\StatsCollectionTest` what the Stats count.
 *
 * A request opens six seconds after the command it is about. A time is the server's; the agent reports and the
 * sweep runs every minute.
 */
class AHelperStaysWhileItsDeskWaitsTest extends SweepTestCase
{
    use DrivesAWait;

    // ── the hold, and the hour after it ──────────────────────────────────────────────────────

    public function test_a_waiting_helper_stays_for_the_whole_wait(): void
    {
        $helper = $this->launch();
        $this->askAt('12:06:00', $helper);

        $this->eachMinute = function () use ($helper): void {
            $this->assertNull($this->dispatch($helper)->closed_at, 'closed at '.now());
            $this->assertSame(1, SeatObject::forSeatRef($this->seatRef, $this->nowMs())['subagents_open']);
            $this->assertSame('blocked', $this->state()->render_state);
        };
        $this->at('18:06:00');

        $this->assertNeverAway();
    }

    public function test_the_end_of_a_wait_gives_a_helper_one_fresh_hour(): void
    {
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('18:06:30');
        $this->answer($request, $command);
        $this->assertSame('26 19:06:30.000', $this->ceiling($helper));

        $this->at('19:06:00');
        $this->assertOpen($helper);
        $this->at('19:07:00');
        $this->assertSame(['orphan_timeout', 'server_orphan'], [$this->dispatch($helper)->abort_reason, $this->closedBy($helper)]);
    }

    public function test_a_wait_holds_no_other_seats_helper(): void
    {
        [$token, $other] = $this->issueToken(self::INSTALL, 'aimla-impl');
        $elsewhere = $this->ulid();
        $tell = function (array $events) use ($token): void {
            $this->deliver($events, token: $token, seat: 'aimla-impl', age: false);
            $this->fold();
        };
        $tell([$this->toolStart($elsewhere, 'Agent'), $this->spawn($elsewhere)]);
        $this->eachMinute = fn () => $tell($this->heartbeats(1));
        $waiting = $this->launch();
        $this->askAt('12:06:00', $waiting);

        $source = fn (): ?string => DB::table('calls')->where('seat_ref', $other)->where('call_id', $elsewhere)->whereNotNull('closed_at')->value('close_source');
        $this->at('12:59:00');
        $this->assertNull($source());
        $this->at('13:10:00');
        $this->assertSame('server_orphan', $source());
        $this->assertOpen($waiting);
    }

    public function test_a_wait_holds_no_helpers_command(): void
    {
        $helper = $this->launch();
        [, $command] = $this->askAt('12:06:00', $helper);

        $this->at('12:20:00');
        $this->assertOpen($command);
        $this->at('12:21:00');
        $this->assertSame('server_orphan', $this->closedBy($command));
        $this->at('13:10:00');
        $this->assertOpen($helper);
    }

    public function test_every_silent_helper_of_a_waiting_seat_stays_and_one_that_stops_leaves(): void
    {
        [$asks, $works, $silent] = [$this->launch(), $this->launch(), $this->launch()];
        $this->start($works);
        [$request, $command] = $this->askAt('12:06:00', $asks);
        $this->at('12:20:00');
        $this->send(...$this->stopHelper($works));
        $this->assertSame('subagent_stop_hook', $this->closedBy($works));

        $this->at('18:06:30');
        $this->assertOpen($asks, $silent);
        $this->answer($request, $command);
        $this->at('19:06:00');
        $this->assertOpen($silent);
        $this->at('19:07:00');
        $this->assertSame('server_orphan', $this->closedBy($silent));
        $this->assertSame('2026-08-26 12:20:00.000', $this->dispatch($works)->closed_at);
    }

    #[TestWith(['granted'])]
    #[TestWith(['human_input'])]
    #[TestWith(['denied'])]
    #[TestWith(['a context clear'])]
    #[TestWith(['a session starting'])]
    public function test_each_end_of_a_wait_starts_the_hour_and_a_relabel_does_not(string $end): void
    {
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('14:06:30');
        $byServer = in_array($end, ['a context clear', 'a session starting'], true);

        $this->send(match ($end) {
            'a context clear' => $this->event('session.end', [
                'end_reason' => 'clear', 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0, 'carried_call_ids' => [$helper],
            ]),
            'a session starting' => $this->sessionStart('startup', self::SECOND),
            default => $this->resolution($request, $end),
        });

        $this->assertSame($byServer, in_array($this->requestRow()->resolution, ['session_ended', 'seat_activity'], true));
        $this->assertNotNull($this->requestRow()->resolved_at);
        $this->assertSame('26 15:06:30.000', $this->ceiling($helper));

        if ($byServer) {
            $this->at('14:10:00');
            $this->send($this->resolution($request, 'human_input'));
            $this->assertSame(['human_input', '2026-08-26 14:10:00.000'], [$this->requestRow()->resolution, $this->requestRow()->resolved_at], 'the control: the reporter relabelled it');
            $this->assertSame('26 15:06:30.000', $this->ceiling($helper));
        }
    }

    public function test_a_helper_the_server_let_go_during_a_wait_keeps_its_ceiling(): void
    {
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('12:10:00');
        $this->silence(16);
        $this->assertSame('server_offline', $this->closedBy($helper));
        $ceiling = $this->ceiling($helper);

        $this->at('12:40:00');
        $this->assertSame('blocked', $this->state()->render_state, 'the control: it is back, and waits');
        $this->answer($request, $command);

        $this->assertSame(['server_offline', $ceiling], [$this->closedBy($helper), $this->ceiling($helper)]);
    }

    public function test_a_seat_that_is_late_and_not_gone_keeps_its_helper(): void
    {
        $helper = $this->launch();
        $this->askAt('12:01:00', $helper);
        $this->at('12:52:00');
        $this->silence(9);
        $this->assertSame(['13:01', 'stale'], [now()->format('H:i'), $this->state()->link_state], 'the control: its hour is up, and it is late');
        $this->assertOpen($helper);

        $this->silence(1);
        $this->at('13:30:00');
        $this->assertOpen($helper);
        $this->assertNeverAway();
    }

    // ── one sign of life per wait ────────────────────────────────────────────────────────────

    public function test_two_terminals_waiting_at_once_are_one_wait(): void
    {
        [$first, $second] = [$this->launch(), $this->launch(self::SECOND)];
        [$request, $command] = $this->askAt('12:06:00', $first);
        [$later, $its] = $this->askAt('12:16:00', $second, self::SECOND);

        $this->at('14:06:30');
        $this->answer($later, $its, self::SECOND);
        $this->assertSame(['26 15:06:30.000', '26 15:06:30.000'], [$this->ceiling($first), $this->ceiling($second)]);
        $this->assertSame('blocked', $this->state()->render_state);

        $this->at('15:07:00');
        $this->assertOpen($first, $second);
        $this->at('18:06:30');
        $this->answer($request, $command);
        $this->assertSame(['26 19:06:30.000', '26 19:06:30.000'], [$this->ceiling($first), $this->ceiling($second)]);
        $this->assertNeverAway();
    }

    public function test_a_helper_that_died_on_friday_leaves_an_hour_after_mondays_first_session_starts(): void
    {
        [$dead, , $request, $command] = $this->aHelperThatDiedOnFriday(another: false);
        $this->assertSame('31 10:00:00.000', $this->ceiling($dead));
        $this->at('09:31:00');
        $this->answer($request, $command, self::SECOND);
        $this->assertSame('31 10:00:00.000', $this->ceiling($dead));

        $this->at('09:59:00');
        $this->assertOpen($dead);
        $this->at('10:00:00');
        $this->assertSame(['orphan_timeout', 'server_orphan'], [$this->dispatch($dead)->abort_reason, $this->closedBy($dead)]);
    }

    public function test_a_helper_that_died_on_friday_is_not_held_by_mondays_open_request_and_a_rebuild_agrees(): void
    {
        [$dead, $new, $request, $command] = $this->aHelperThatDiedOnFriday(another: true);
        $this->at('10:01:00');
        $this->assertSame('server_orphan', $this->closedBy($dead));
        $this->assertSame('blocked', $this->state()->render_state);
        $this->at('10:59:00');
        $this->assertOpen($new);

        $this->at('11:00:00');
        $this->answer($request, $command, self::SECOND);
        $this->assertSame('31 10:00:00.000', $this->ceiling($dead), 'live');
        $this->rebuild();
        $this->assertSame('31 10:00:00.000', $this->ceiling($dead), 'rebuilt');
    }

    public function test_a_helper_that_asks_twice_is_kept_both_times(): void
    {
        $this->aheadMs = 20 * 60_000;
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('12:11:00');
        $this->answer($request, $command);
        [$request, $command] = $this->askAt('12:16:00', $helper);

        $this->eachMinute = fn () => $this->assertOpen($helper);
        $this->at('15:16:30');
        $this->answer($request, $command);

        $this->assertSame('26 16:16:30.000', $this->ceiling($helper));
        $this->assertNeverAway();
    }

    public function test_a_helper_launched_since_the_last_wait_is_kept_before_its_first_command(): void
    {
        $asks = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $asks);
        $this->at('12:10:00');
        $this->answer($request, $command);
        $this->at('12:15:00');
        $new = $this->launch();
        $this->askAt('12:25:00', $asks);

        $this->eachMinute = fn () => $this->assertOpen($new);
        $this->at('16:25:00');
    }

    public function test_a_helper_silent_across_two_waits_leaves_and_is_kept_from_its_next_command(): void
    {
        $this->at('13:30:00');
        [$asks, $thinks] = [$this->launch(), $this->launch()];
        $this->at('13:50:00');
        $this->send(...$this->command($thinks));
        [$request, $command] = $this->askAt('14:00:00', $asks);
        $this->at('14:31:00');
        $this->answer($request, $command);
        [$request, $command] = $this->askAt('14:40:00', $asks);

        $this->at('15:30:00');
        $this->assertOpen($thinks);
        $this->at('15:31:00');
        $this->assertSame('server_orphan', $this->closedBy($thinks));
        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertOpen($asks);

        $this->at('15:50:00');
        $this->send(...$this->command($thinks));
        $this->assertOpen($thinks);
        $away = DB::table('helper_returns')->sole();
        $this->assertSame([$thinks, '2026-08-26 15:31:00.000'], [$away->call_id, $away->left_at]);

        $this->at('16:51:00');
        $this->assertOpen($thinks);
        $this->at('18:00:00');
        $this->answer($request, $command);
        $this->assertSame(['26 19:00:00.000', '26 19:00:00.000'], [$this->ceiling($asks), $this->ceiling($thinks)]);
    }

    public function test_a_dead_helper_leaves_during_the_second_wait_and_a_live_one_stays(): void
    {
        $this->at('12:50:00');
        [$lives, $dies] = [$this->launch(), $this->launch()];
        $this->at('12:59:00');
        $this->send(...$this->command($dies));
        [$request, $command] = $this->askAt('13:30:00', $lives);
        $this->at('19:59:00');
        $this->assertOpen($dies);
        $this->at('20:00:00');
        $this->answer($request, $command);
        $this->assertSame(['26 21:00:00.000', '26 21:00:00.000'], [$this->ceiling($lives), $this->ceiling($dies)]);

        $this->askAt('20:30:00', $lives);
        $this->at('21:01:00');
        $this->assertSame('server_orphan', $this->closedBy($dies));
        $this->assertOpen($lives);
        $this->at('23:00:00');
        $this->assertOpen($lives);
    }

    // ── a command at work when the last wait ended ───────────────────────────────────────────

    public function test_a_command_that_ran_past_the_last_waits_end_keeps_its_helper(): void
    {
        [$helper, $command, $request] = $this->aCommandAcrossTheEndOfAWait('14:02:00', '14:05:00', '14:06:00', '14:08:00');
        $this->assertSame('26 15:05:00.000', $this->ceiling($helper));

        $this->at('14:17:00');
        $this->assertSame('server_orphan', $this->closedBy($command));
        $this->at('15:06:00');
        $this->assertOpen($helper);
        $this->at('16:59:00');
        $this->assertOpen($helper);
        $this->assertSame('blocked', $this->state()->render_state);
        $this->assertNeverAway();

        $this->at('17:00:00');
        $this->answer($request, $command);
        $this->assertSame('26 18:00:00.000', $this->ceiling($helper));
    }

    public function test_a_command_started_in_a_waits_last_seconds_keeps_its_helper(): void
    {
        [$helper] = $this->aCommandAcrossTheEndOfAWait('14:04:57', '14:05:00', '14:06:00', '14:05:03');
        $this->at('15:06:00');

        $this->assertOpen($helper);
        $this->assertSame('blocked', $this->state()->render_state);
    }

    /** The sweep closes the command before the wait it began in ends, and a replay finds it open. */
    public function test_a_command_the_sweep_closed_before_the_waits_end_keeps_its_helper_and_a_rebuild_agrees(): void
    {
        [$helper, $command, $request] = $this->aCommandAcrossTheEndOfAWait('14:02:00', '16:00:00', '16:01:00', '16:03:00');
        $this->assertSame(['server_orphan', '26 17:00:00.000'], [$this->closedBy($command), $this->ceiling($helper)]);
        $this->at('17:01:00');
        $this->assertOpen($helper);
        $this->at('18:00:00');
        $this->send($this->resolution($request));
        $this->assertSame('26 19:00:00.000', $this->ceiling($helper));

        $this->assertARebuildLeaves($helper);
        $this->assertOpen($command);
    }

    public function test_a_command_still_open_when_the_second_wait_ends_keeps_its_helper(): void
    {
        [$helper, $command, $request] = $this->aCommandAcrossTheEndOfAWait('14:04:57', '14:05:00', '14:06:00', '14:05:03');
        $this->at('14:10:00');
        $this->send($this->resolution($request));

        $this->assertOpen($command);
        $this->assertSame('26 15:10:00.000', $this->ceiling($helper));
    }

    public function test_a_command_counts_for_the_wait_after_the_one_it_began_in_and_for_none_later(): void
    {
        $this->at('13:50:00');
        [$lives, $dies] = [$this->launch(), $this->launch(self::SECOND)];
        [$request, $command] = $this->askAt('14:00:00', $lives);
        $this->at('14:02:00');
        $this->start($dies, self::SECOND);
        $this->at('14:05:00');
        $this->answer($request, $command);
        [$request, $command] = $this->askAt('14:30:00', $lives);

        $this->at('15:06:00');
        $this->assertOpen($dies);
        $this->at('15:30:00');
        $this->answer($request, $command);
        $this->assertSame('26 16:30:00.000', $this->ceiling($dies));

        $this->askAt('15:40:00', $lives);
        $this->at('16:31:00');
        $this->assertSame('server_orphan', $this->closedBy($dies));
        $this->assertOpen($lives);
    }

    // ── a rebuild ────────────────────────────────────────────────────────────────────────────

    #[TestWith(['aLongWaitThenWork', 'subagent_stop_hook', '26 19:50:00.000'])]
    #[TestWith(['aLongWaitEndedByTheTerminal', 'reap_session_boundary', '26 19:06:30.000'])]
    #[TestWith(['aLongWaitThatOutlastsItsHelper', 'subagent_stop_hook', '26 19:10:00.000'])]
    public function test_a_rebuild_leaves_a_helper_as_the_wait_left_it(string $sequence, string $closedBy, string $ceiling): void
    {
        $helper = $this->{$sequence}();
        $this->assertSame([$closedBy, $ceiling], [$this->closedBy($helper), $this->ceiling($helper)]);

        $this->assertARebuildLeaves($helper);
    }

    public function test_a_wait_that_began_after_a_helpers_ceiling_does_not_move_it_on_a_rebuild(): void
    {
        $dead = $this->launch();
        [$request, $command] = $this->askAt('14:00:00', null);
        $this->assertSame(['server_orphan', '26 13:00:00.000'], [$this->closedBy($dead), $this->ceiling($dead)]);
        $this->at('15:00:00');
        $this->answer($request, $command);
        $this->assertSame('26 13:00:00.000', $this->ceiling($dead), 'live');

        $this->rebuild();
        $this->assertOpen($dead);
        $this->assertSame('26 13:00:00.000', $this->ceiling($dead), 'rebuilt');
    }

    /**
     * Two terminals. The second goes quiet and the reporter guesses that its session ended, which closes the
     * helper's command on a replay, where the sweep had closed it live.
     */
    #[TestWith([true])]
    #[TestWith([false])]
    public function test_a_command_its_sessions_end_closed_keeps_its_helper_on_a_rebuild(bool $afterTheAnswer): void
    {
        $this->at('13:50:00');
        [$asks, $helper] = [$this->launch(), $this->launch(self::SECOND)];
        [$request, $its] = $this->askAt('14:00:00', $asks);
        $this->at('14:02:00');
        $command = $this->start($helper, self::SECOND);
        $this->at('15:32:30');
        $this->send($this->sessionEnd('inferred_silence', self::SECOND));
        $this->assertSame('server_orphan', $this->closedBy($command), 'live');
        $this->at('16:00:00');
        $this->answer($request, $its);
        $this->at('16:03:00');
        $request = $this->ask(self::SECOND);

        if ($afterTheAnswer) {
            $this->at('18:00:00');
            $this->send($this->resolution($request, sessionId: self::SECOND));
            $this->assertOpen($helper);
            $this->assertSame('26 19:00:00.000', $this->ceiling($helper), 'live');
            $this->rebuild();
            $this->assertSame('26 19:00:00.000', $this->ceiling($helper), 'rebuilt');
        } else {
            $this->at('17:30:00');
            $this->rebuild();
            $this->at('17:36:00');
            $this->assertSame('blocked', $this->state()->render_state);
        }

        $this->assertOpen($helper);
        $this->assertSame(['server_session_close', '2026-08-26 15:32:30.000'], [$this->closedBy($command), $this->dispatch($command)->closed_at], 'rebuilt');
    }

    // ── driving and reading ──────────────────────────────────────────────────────────────────

    /**
     * One helper asks at 14:00 and is answered at `$answered`, and stops at `$stops`. Another's command starts at
     * `$starts`, during that wait, and needs a person at `$asks`, with nothing started since.
     *
     * @return array{string, string, string} the other helper, its command and the second request
     */
    private function aCommandAcrossTheEndOfAWait(string $starts, string $answered, string $stops, string $asks): array
    {
        $this->at('13:50:00');
        [$first, $helper] = [$this->launch(), $this->launch()];
        [$request, $its] = $this->askAt('14:00:00', $first);
        $this->at($starts);
        $command = $this->start($helper);
        $this->at($answered);
        $this->answer($request, $its);

        $then = [$stops => fn () => $this->send(...$this->stopHelper($first)), $asks => function () use (&$request): void {
            $request = $this->ask();
        }];
        ksort($then);

        foreach ($then as $time => $happens) {
            $this->at($time);
            $happens();
        }

        return [$helper, $command, $request];
    }

    private function closedBy(string $call): ?string
    {
        $row = $this->dispatch($call);

        return $row->closed_at === null ? null : $row->close_source;
    }

    private function assertOpen(string ...$calls): void
    {
        foreach ($calls as $call) {
            $this->assertNull($this->closedBy($call), 'at '.now());
        }
    }

    private function assertNeverAway(): void
    {
        $this->assertSame(0, DB::table('helper_returns')->count());
    }

    private function assertARebuildLeaves(string $helper): void
    {
        $live = $this->rowWithoutIds($helper);
        $this->rebuild();
        $this->assertSame($live, $this->rowWithoutIds($helper));
    }
}
