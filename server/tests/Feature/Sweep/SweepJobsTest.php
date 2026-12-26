<?php

namespace Tests\Feature\Sweep;

use App\Fold\Clock;
use App\Read\SeatObject;
use App\Sweep\PlaneClock;
use App\Sweep\Predicates;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Feature\Feed\OutboxWire;

/**
 * `docs/design/FLEET-STATE.md § 2.1`'s time-derived jobs, one section each — and, for job 3, which
 * card#9527 retired, the behaviour its absence must produce.
 *
 * Every test here is written so that it FAILS IF ITS JOB IS REMOVED — that is the card's
 * load-bearing requirement and the reason each one asserts a write the fold provably cannot make.
 * The fold's claim predicate is `fold_cursor_event_id < head_event_id` (§ 6.5), so a seat with no
 * unfolded events is never visited by it at all; every state below is reached by the passage of
 * TIME on a seat that has stopped producing events, which is exactly the population § 2.2 says only
 * a dead sweep can strand ("a dead sweep freezes time-driven ones, and only the second one can
 * leave a dead seat rendering `working`").
 */
class SweepJobsTest extends SweepTestCase
{
    // ── JOB 1: staleness (§ 4.5) ─────────────────────────────────────────────────────────────

    /**
     * The transition a permanently quiet desk exists to produce, and the one no fold pass can make.
     *
     * § 6.5 names the sweeper explicitly among the three version-bearing writers "because its
     * `live → stale` transition is the ONLY DELTA A PERMANENTLY QUIET DESK WILL EVER GET".
     */
    public function test_job_1_a_seat_that_stopped_reporting_reaches_stale_with_no_further_events(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->assertSame('idle', $this->state()->render_state);
        $before = (int) $this->state()->state_version;

        // 400 s of silence, and NOT ONE unfolded event: the fold is running (it is run below and
        // does nothing), the seat is simply not sending. Without the sweep pass the desk stays
        // `idle` for ever — this seat is never claimed.
        $this->advanceServerClock(400);
        $this->fold();
        $this->assertSame('idle', $this->state()->render_state, 'the FOLD cannot make this transition');

        $this->sweep();

        $state = $this->state();
        $this->assertSame('stale', $state->render_state);
        $this->assertSame('stale', $state->link_state);

        // MASKED, NOT CLEARED (§ 4.4): idle is a claim about something that already happened, and
        // staleness does not falsify it.
        $this->assertSame('idle', $state->activity_state);

        // § 6.5's per-writer rule: a pass that moves a version-bearing field bumps `state_version`
        // and enqueues its delta like any other writer.
        $this->assertGreaterThan($before, (int) $state->state_version);
        $this->assertContains('staleness_sweep', $this->causes());

        $row = collect($this->transitions())->last();
        $this->assertSame('idle', $row['from']);
        $this->assertSame('stale', $row['to']);
    }

    public function test_job_1_a_seat_receiving_normally_is_not_marked_by_the_pass(): void
    {
        // The discriminating control § 5 asks for by name: "a fixture seat receiving normally must
        // not [flip]", or the sweep is simply marking everything.
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->sweep();

        $this->assertSame('idle', $this->state()->render_state);
        $this->assertSame('live', $this->state()->link_state);
        $this->assertNotContains('staleness_sweep', $this->causes());
    }

    public function test_job_1_every_pass_stamps_sweep_last_run_at(): void
    {
        // § 8.2.4: "`null` before the sweeper's first pass" — the ABSENCE of the row is that null,
        // so nothing has to remember which sentinel value means "never".
        $this->assertNull(PlaneClock::lastRunAt(PlaneClock::SWEEP));
        $this->assertSame('stalled', PlaneClock::sweepHealth($this->nowMs()));

        $this->sweep();

        $this->assertNotNull(PlaneClock::lastRunAt(PlaneClock::SWEEP));
        $this->assertSame('ok', PlaneClock::sweepHealth($this->nowMs()));

        // § 2.2's dead-sweep rule, with § 8.2.4's threshold: `stalled` past 60 s since the stamp.
        $this->advanceServerClock(61);
        $this->assertSame('stalled', PlaneClock::sweepHealth($this->nowMs()));
    }

    // ── JOB 2: orphan-timeout closes (§ 4.6, § 4.7) ──────────────────────────────────────────

    public function test_job_2_an_open_call_is_closed_at_its_materialized_orphan_due_at(): void
    {
        $this->deliver($this->openCall());
        $this->fold();

        $this->assertSame('working', $this->state()->render_state);
        $this->assertNull($this->callRow()->closed_at);

        // 16 minutes — past the ordinary 15-minute ceiling (D1 § 12.5). The seat keeps heartbeating
        // so this test drives job 2 and not job 6; the interaction between them has its own case.
        $this->advanceServerClock(16 * 60);
        $this->stayAlive();

        $this->assertNull($this->callRow()->closed_at, 'the FOLD does not close an orphan');

        $this->sweep();

        $call = $this->callRow();
        $this->assertNotNull($call->closed_at);
        $this->assertSame('aborted', $call->outcome);
        $this->assertSame('orphan_timeout', $call->abort_reason);
        $this->assertSame('server_orphan', $call->close_source);

        // TWO COUNTERS, one close (§ 7.2): D1's ledger rule and this sweeper's execution of it,
        // "counted separately because a divergence between them means the sweeper is not running".
        $this->assertSame(1, $this->counter('server_orphan_closes'));
        $this->assertSame(1, $this->counter('orphan_timeout_closes'));

        $this->assertContains('orphan_timeout', $this->causes());
    }

    public function test_job_2_a_dispatch_call_gets_sixty_minutes_and_an_ordinary_one_does_not(): void
    {
        // § 4.6's two ceilings, and the discriminating control between them: the SAME elapsed time
        // must close one and not the other, or the test is measuring the sweep pass rather than the
        // materialized due time.
        $this->deliver($this->openCall('Agent'));
        $this->fold();

        $this->advanceServerClock(16 * 60);
        $this->stayAlive();
        $this->sweep();

        $this->assertNull($this->callRow()->closed_at, 'a dispatch call has 60 minutes, not 15');
        $this->assertSame(0, $this->counter('server_orphan_closes'));

        $this->advanceServerClock(45 * 60);
        $this->stayAlive();
        $this->sweep();

        $this->assertSame('orphan_timeout', $this->callRow()->abort_reason);
    }

    // ── JOB 3: retired — an attention request has no ceiling (§ 4.4, card#9527) ─────────────────

    /**
     * The card's first acceptance line: "a request open for 4 h with heartbeats flowing renders
     * blocked with `blocked_since` 4 h ago". The seat clock moves with the server's, so "ago" is
     * measured on one clock.
     *
     * RED on the code before card#9527: the sweeper resolved the request `server_ceiling` at 60
     * minutes and the seat rendered `idle`/`unknown` for the remaining three hours.
     */
    public function test_job_3_is_retired_a_request_open_four_hours_with_heartbeats_still_renders_blocked(): void
    {
        $events = $this->blockedPair(requestOnly: true);
        $openedMs = $this->clockMs;

        $this->deliver($events);
        $this->fold();

        // Four hours of a live seat: a heartbeat every 15 minutes keeps it well inside § 4.5's
        // 300 s, and a sweep after each one gives a ceiling sixteen chances to fire.
        for ($i = 0; $i < 16; $i++) {
            $this->advanceServerClock(15 * 60);
            $this->clockMs += 15 * 60_000 - 60_000;   // heartbeats() adds the last minute
            $this->stayAlive();
            $this->sweep();
        }

        $this->assertNull($this->requestRow()->resolved_at);
        $this->assertSame('blocked', $this->state()->render_state);

        $seat = SeatObject::forSeatRef($this->seatRef, Clock::toMs(Clock::sql(now())));
        $this->assertSame($this->wireTime($openedMs), $seat['blocked_since']);
        $this->assertGreaterThanOrEqual(4 * 3_600_000, $this->clockMs - $openedMs, 'the seat clock is four hours on');
    }

    // ── JOB 4: compaction ceilings (§ 4.6) ───────────────────────────────────────────────────

    public function test_job_4_an_open_compaction_is_closed_fifteen_minutes_after_its_receipt(): void
    {
        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 40]),
            $this->event('compaction.start', ['trigger' => 'auto', 'context_used_pct' => 92.5]),
        ]);
        $this->fold();

        $this->assertNotNull($this->sessionRow()->compaction_open_since);

        $this->advanceServerClock(16 * 60);
        $this->stayAlive();

        $this->assertNotNull($this->sessionRow()->compaction_open_since, 'the FOLD does not fire a ceiling');

        $this->sweep();

        $this->assertNull($this->sessionRow()->compaction_open_since);
        $this->assertNull($this->sessionRow()->compaction_open_received_at);
        $this->assertSame(1, $this->counter('compaction_ceiling_closed'));
    }

    public function test_job_4_closing_a_compaction_mints_no_state_and_no_transition_row(): void
    {
        // § 4.8: "§ 4.3 reads no compaction fact", so nothing version-bearing moves and nothing is
        // announced. The counter is the whole of the signal — "rising ⇒ `compaction.end` is not
        // arriving; `PostCompact` is one of D1's un-driven hook stubs" (§ 7.2).
        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 40]),
            $this->event('compaction.start', ['trigger' => 'auto', 'context_used_pct' => 92.5]),
        ]);
        $this->fold();

        $this->advanceServerClock(16 * 60);
        $this->stayAlive();

        $before = $this->transitions();
        $this->sweep();

        $this->assertSame($before, $this->transitions());
        $this->assertSame('working', $this->state()->render_state);   // the open turn, not the compaction
    }

    // ── JOB 5: the leaving-live clears (§ 4.5) ───────────────────────────────────────────────

    public function test_job_5_a_stalled_flag_is_cleared_when_the_seat_leaves_live(): void
    {
        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 40]),
            $this->event('turn.end', [
                'end_reason' => 'api_error', 'api_error_type' => 'rate_limit', 'duration_ms' => 800,
                'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
                'background_tasks_open' => 0, 'tool_calls' => 0, 'failed_calls' => 0,
            ]),
        ]);
        $this->fold();

        $this->assertSame('stalled', $this->state()->render_state);

        $this->advanceServerClock(400);
        $this->fold();
        $this->assertNotNull($this->sessionRow()->stalled_since, 'the FOLD does not clear a stall on silence');

        $this->sweep();

        $session = $this->sessionRow();

        // `stalled_since` IS NULLED here and only STAMPED on a `session.end`, and the asymmetry is
        // § 4.3's `S` = (stalled_since set AND ended_at null): a seat going quiet ends no session,
        // so the second term is unavailable and the first is the only one that can go false.
        $this->assertNull($session->stalled_since);
        $this->assertSame('left_live', $session->stalled_cleared_by);
        $this->assertSame(1, $this->counter('left_live_cleared_stalls'));

        $state = $this->state();
        $this->assertSame('stale', $state->render_state);
        $this->assertSame('unknown', $state->activity_state);
        $this->assertSame('stalled_left_live', $state->unknown_reason);
    }

    /**
     * The clear is announced: `api_error_type` goes back to null on the feed, whether the seat leaves
     * `live` through `stale` or jumps straight to `offline`, where quiescence settles in between.
     */
    #[TestWith([400, 'stale'])]
    #[TestWith([1000, 'offline'])]
    public function test_job_5_the_cleared_api_error_type_reaches_a_connected_client(int $quietS, string $render): void
    {
        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 40]),
            $this->event('turn.end', [
                'end_reason' => 'api_error', 'api_error_type' => 'rate_limit', 'duration_ms' => 800,
                'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
                'background_tasks_open' => 0, 'tool_calls' => 0, 'failed_calls' => 0,
            ]),
        ]);

        $wire = new OutboxWire;
        $this->fold();

        $client = $this->merged($wire);
        $this->assertSame('rate_limit', $client['api_error_type'], 'the control: the stall announced its error');

        $wire->forget();
        $rows = count($this->transitions());
        $this->advanceServerClock($quietS);
        $this->sweep();

        $client = [...$client, ...$this->merged($wire)];
        $this->assertSame($render, $client['render_state']);
        $this->assertNull($client['api_error_type'], 'the client still holds the error of a stall the sweep cleared');
        $this->assertCount($rows + 1, $this->transitions(), 'one seat going quiet wrote more than one transition row');

        // The clear is announced once: a later pass over the same quiet seat has nothing to say.
        $wire->forget();
        $this->advanceServerClock(15);
        $this->sweep();
        $this->assertSame([], $wire->ofType('seat.delta'));
    }

    /**
     * Every `seat.delta` patch since the wire's mark, shallow-merged in order as a client applies them.
     *
     * @return array<string, mixed>
     */
    private function merged(OutboxWire $wire): array
    {
        return array_merge(...array_map(fn (array $m): array => $m['payload']['patch'], $wire->ofType('seat.delta')));
    }

    /**
     * The card's second acceptance line: "the seat going offline and back with no activity renders
     * offline, then blocked again". The lid closes on a waiting prompt, the seat crosses `stale`
     * and then `offline` — quiescence runs — and the lid opens on the same prompt.
     *
     * RED on the code before card#9527: job 5 resolved the request `seat_left_live` at 300 s, so the
     * seat came back rendering whatever its other facts said, with the wait gone.
     */
    public function test_job_5_a_seat_leaving_live_keeps_its_request_and_renders_blocked_when_it_returns(): void
    {
        $this->deliver($this->blockedPair(requestOnly: true));
        $this->fold();
        $this->assertSame('blocked', $this->state()->render_state);

        // Both clocks move while the lid is shut, so the agent's next event is stamped after the
        // quiescence that closed its session.
        $this->advanceServerClock(400);
        $this->clockMs += 400_000;
        $this->sweep();
        $this->assertSame('stale', $this->state()->render_state);
        $this->assertSame('blocked', $this->state()->activity_state, 'masked by the link state, not cleared');

        $this->advanceServerClock(600);
        $this->clockMs += 600_000;
        $this->sweep();
        $this->assertSame('offline', $this->state()->render_state);
        $this->assertNull($this->requestRow()->resolved_at, 'neither leaving live nor quiescence resolves it');

        // The lid opens: the reporter's heartbeat, and nothing from the agent.
        $this->stayAlive();
        $this->sweep();
        $this->assertSame('blocked', $this->state()->render_state);

        // The third acceptance line, on this path: the agent's next status update resolves it, and
        // re-opens the session quiescence closed (card#11547) — so the seat is working on its
        // turn rather than `unknown` / `session_closed_turn_open` on a session the server ended.
        $this->deliver([$this->event('turn.start', ['prompt_chars' => 4])]);
        $this->fold();
        $this->assertSame('seat_activity', $this->requestRow()->resolution);
        $this->assertSame('working', $this->state()->render_state);
    }

    public function test_job_5_idle_is_deliberately_not_in_this_rule(): void
    {
        // § 4.4 / § 4.5: `blocked` and `stalled` are claims the seat is CURRENTLY waiting or
        // currently refused; `idle` is a claim about something that ALREADY HAPPENED, "which
        // staleness does not falsify". So leaving `live` MASKS idle through § 4.2 and does not
        // clear it — the discriminating control for the two cases above.
        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->advanceServerClock(400);
        $this->sweep();

        $this->assertSame('stale', $this->state()->render_state);
        $this->assertSame('idle', $this->state()->activity_state);
    }

    public function test_job_5_never_overwrites_a_clearer_already_recorded(): void
    {
        // § 4.5's second condition, which "excludes a real write": a session cleared by
        // `session_end` earlier that day must keep that clearer, because `stalled_cleared_by` is an
        // input to § 4.3's reason table and the overwrite would silently change the reason a later
        // derivation reports for a turn that ended long before the seat went quiet.
        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 40]),
            $this->event('turn.end', [
                'end_reason' => 'api_error', 'api_error_type' => 'rate_limit', 'duration_ms' => 800,
                'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
                'background_tasks_open' => 0, 'tool_calls' => 0, 'failed_calls' => 0,
            ]),
            $this->event('session.end', [
                'end_reason' => 'logout', 'duration_ms' => 9000, 'turns' => 1, 'aborted_calls' => 0,
            ]),
        ]);
        $this->fold();

        $this->assertSame('session_end', $this->sessionRow()->stalled_cleared_by);

        $this->advanceServerClock(400);
        $this->sweep();

        $this->assertSame('session_end', $this->sessionRow()->stalled_cleared_by);
        $this->assertSame(0, $this->counter('left_live_cleared_stalls'));
        $this->assertSame('stalled_session_ended', $this->state()->unknown_reason);
    }

    // ── JOB 6: offline quiescence (§ 4.6) ────────────────────────────────────────────────────

    public function test_job_6_an_offline_seat_has_its_open_facts_closed(): void
    {
        // A DISPATCH call, so its own 60-minute ceiling is not due at 900 s and job 6 is the writer
        // under test rather than job 2. § 6.4 keeps `server_offline` on `calls.close_source` and
        // `sessions.closed_by` for exactly this reason: "a 60-min dispatch call is still open at
        // 900 s".
        $this->deliver($this->openCall('Agent'));
        $this->fold();

        $this->advanceServerClock(1000);
        $this->fold();
        $this->assertNull($this->callRow()->closed_at, 'the FOLD does not quiesce');

        $this->sweep();

        $call = $this->callRow();
        $this->assertSame('aborted', $call->outcome);
        $this->assertSame('seat_offline', $call->abort_reason);
        $this->assertSame('server_offline', $call->close_source);

        $session = $this->sessionRow();
        $this->assertNotNull($session->ended_at);
        $this->assertSame('server_offline', $session->closed_by);
        $this->assertFalse((bool) $session->turn_open);
        $this->assertSame('server_offline', $session->turn_close_source);
        $this->assertSame('server_session_close', $session->last_turn_end_reason);

        // ZERO, and § 4.6 says why: "the calls were closed by the step before this one and counted
        // there, so this turn close aborts none of its own". The alternative is one call closed
        // twice and a drill-down left to guess which close was the real one.
        $this->assertSame(0, (int) $session->last_turn_aborted_count);
        $this->assertSame(0, $this->counter('session_close_orphans'));

        $this->assertSame(1, $this->counter('offline_quiesced_calls'));
        $this->assertSame(1, $this->counter('offline_quiesced_sessions'));

        $state = $this->state();
        $this->assertSame('offline', $state->render_state);
        $this->assertSame('unknown', $state->activity_state);
        $this->assertSame('session_closed_turn_open', $state->unknown_reason);
        $this->assertContains('offline_quiesce', $this->causes());

        // ⛔ AND EXACTLY ONE ROW FOR THE ONE PHYSICAL EVENT — added by card #7837, and it is not
        // padding on the `assertContains` above: that assertion is satisfied by a pass that writes
        // the `offline_quiesce` row AND a second `staleness_sweep` row for the same
        // `working → offline` change, which is § 4.6's "one physical event, one set of values, one
        // counter" broken in a way the drill-down cannot repair — two rows, two causes, and a
        // reader left to guess which one is the real diagnosis.
        //
        // ⚠ SEEN TO FAIL, AND THE LEVER IS THE ONE CHANGE A LATER CARD IS MOST LIKELY TO MAKE.
        // `Sweep::seat()` samples JOB 1's version-bearing fingerprint at its own call site, below
        // JOB 6, and carries over from above JOB 5 (`leavingLive`) only the member that job moves.
        // Sampling the whole fingerprint above JOB 2 instead is WRONG: measured, that produces
        //
        //   [{"from":"working","to":"offline","cause":"offline_quiesce"},
        //    {"from":"working","to":"offline","cause":"staleness_sweep"}]
        //
        // where this fixture must produce only the first. Every one of this suite's 68 sweeper
        // tests passed under that mutation before this assertion existed, which is why it exists.
        $quiesceRows = array_values(array_filter(
            $this->transitions(),
            fn ($r) => $r['to'] === 'offline',
        ));

        $this->assertSame(
            [['from' => 'working', 'to' => 'offline', 'cause' => 'offline_quiesce']],
            $quiesceRows,
            'one physical event produced two transition rows (§ 4.6)',
        );
    }

    /**
     * ⚠ THIS TEST MEASURES ONE WRITE-SITE PER FACT, NOT AN EXECUTION ORDER, AND THE DISTINCTION WAS
     * ESTABLISHED BY WATCHING IT FAIL TO FAIL.
     *
     * An earlier revision of this case was titled for § 4.6's ordering, and a mutation that SWAPPED
     * jobs 5 and 6 left every assertion below green — so the test never measured the order and the
     * title was a claim the assertions did not support. That is the right outcome and the wrong
     * name: quiescence writes a set of facts DISJOINT from the leaving-live clear's, so the four
     * ENUM members § 6.4 deleted (`stalled_cleared_by: server_offline`, `resolution: seat_offline`,
     * `resolution_source: server_offline`) have no writer whatever the schedule. What IS asserted
     * here is § 4.6's actual requirement — "ONE QUIET SEAT, ONE WRITE-SITE, ON THE EARLIER EDGE" —
     * on the hardest path for it: a seat silent for more than 900 s between two passes takes
     * `offline` DIRECTLY and never has a pass in which § 4.5 rule 3 matched, so the stall must
     * still be cleared, once, in the LEAVING-LIVE vocabulary. The attention request beside it is
     * the other half since card#9527: written by NEITHER job, it is still open after the pass.
     *
     * The mutation that reds it is a SECOND WRITE-SITE — quiescence resolving the request itself —
     * which is exactly the alternative § 4.6 refuses: "two sweeper jobs racing to record different
     * clearers for it, which § 4.3's reason table would then read as two different diagnoses."
     */
    public function test_job_6_quiescence_adds_no_second_write_site_for_a_seat_going_quiet(): void
    {
        // The stall FIRST and the request after it: since card#9527 a `turn.end` that follows a
        // request is the seat's next status update and resolves it (§ 4.4), so the other order
        // would leave no open request for this test to watch.
        $events = $this->openCall();
        $events[] = $this->event('turn.end', [
            'end_reason' => 'api_error', 'api_error_type' => 'rate_limit', 'duration_ms' => 800,
            'open_calls_at_end' => 1, 'aborted_call_ids' => [], 'stop_hook_active' => false,
            'background_tasks_open' => 0, 'tool_calls' => 1, 'failed_calls' => 0,
        ]);
        $events[] = $this->event('attention.request', [
            'request_id' => $this->ulid(), 'source' => 'permission_request_hook',
            'notification_kind' => 'permission_required', 'call_id' => null, 'open_calls' => 1,
        ]);

        $this->deliver($events);
        $this->fold();

        $this->assertNotNull($this->sessionRow()->stalled_since);
        $this->assertNull($this->requestRow()->resolved_at);

        // ONE jump, straight past both thresholds, and ONE pass.
        $this->advanceServerClock(1000);
        $this->sweep();

        $this->assertSame('left_live', $this->sessionRow()->stalled_cleared_by);
        $this->assertSame(1, $this->counter('left_live_cleared_stalls'));

        // § 7.2: there is no `offline_quiesced_attention` counter because NEITHER job resolves the
        // request (card#9527) — it waits for the seat's next activity event (§ 4.4).
        $this->assertNull($this->requestRow()->resolved_at);
        $this->assertSame(0, $this->counter('offline_quiesced_attention'));
    }

    public function test_job_6_a_quiet_offline_seat_does_not_write_a_row_on_every_pass(): void
    {
        // The level-triggered job's own control. § 2.1 runs 5,760 passes a seat-day; a job that
        // owed a transition row unconditionally would write 5,760 rows and 5,760 deltas for a desk
        // that is doing nothing, which is the noise § 6.5 keeps out of `seat_state_transitions` by
        // sizing it from the RENDER-change rate rather than the delta rate.
        $this->deliver($this->openCall('Agent'));
        $this->fold();

        $this->advanceServerClock(1000);
        $this->sweep();

        $after = $this->transitions();
        $version = (int) $this->state()->state_version;

        $this->advanceServerClock(15);
        $this->sweep();
        $this->advanceServerClock(15);
        $this->sweep();

        $this->assertSame($after, $this->transitions());
        $this->assertSame($version, (int) $this->state()->state_version);
    }

    public function test_job_6_a_quiet_offline_seat_with_nothing_open_is_not_quiesced_again(): void
    {
        $this->deliver($this->openCall('Agent'));
        $this->fold();
        $this->advanceServerClock(1000);

        // The control: the pass that has something to close sends every statement the next one must not.
        $this->assertSame(3, $this->quiescenceStatements(), 'the fragments below match no statement of a real quiescence');

        $this->advanceServerClock(15);
        $this->assertSame(0, $this->quiescenceStatements(), 'a seat with nothing open was quiesced again');
    }

    /** How many of quiescence's own seal read, turn close and session close one pass sends. */
    private function quiescenceStatements(): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();

        try {
            $this->sweep();
        } finally {
            DB::disableQueryLog();
        }

        return count(array_filter(
            array_column(DB::getQueryLog(), 'query'),
            fn (string $sql): bool => str_contains($sql, 'max(`applied_event_time`)')
                || str_starts_with($sql, 'update `sessions` set `turn_open` = ?')
                || str_starts_with($sql, 'update `sessions` set `ended_at` = ?'),
        ));
    }

    /**
     * An open call alone is work, though every session has ended: a `tool.start` stamped before the
     * quiesced session's end opens its call and leaves the session closed.
     */
    public function test_job_6_an_open_call_under_an_ended_session_is_still_closed(): void
    {
        $late = $this->openCall('Agent')[1];
        $this->deliver([$this->event('turn.start', ['prompt_chars' => 40])]);
        $this->fold();
        $this->advanceServerClock(1000);
        $this->sweep();

        $this->deliver([$late]);
        $this->fold();
        $this->assertNull($this->callRow()->closed_at, 'the fixture opened no call');
        $this->assertNotNull($this->sessionRow()->ended_at, 'the fixture re-opened the session');

        $this->advanceServerClock(1000);
        $this->sweep();

        $this->assertSame('server_offline', $this->callRow()->close_source);
    }

    // ── JOB 7: the predicate-constant alarms (§ 5) ───────────────────────────────────────────

    public function test_job_7_every_per_pass_predicate_records_a_branch_on_every_pass(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        // § 5 rule 2: "Every predicate reports BOTH BRANCH COUNTS into `seat_predicates`, ON EVERY
        // EVALUATION." Nothing is recorded before the sweeper runs, which is the whole of job 7's
        // fail-without-it: the alarm pass would have an empty population.
        $this->assertNull($this->predicate('seat_live'));

        $this->sweep();

        $this->assertSame(1, (int) $this->predicate('seat_live')->true_count);
        $this->assertSame(1, (int) $this->predicate('activity_recent')->true_count);
        $this->assertSame(1, (int) $this->predicate('fold_current')->true_count);
        $this->assertSame(
            1,
            (int) $this->predicate('ingest_receiving', Predicates::FLEET)->true_count,
            'the fleet-wide predicate takes § 6.4\'s reserved seat_ref 0 sentinel',
        );
    }

    public function test_job_7_seat_live_and_activity_recent_are_the_discriminating_pair(): void
    {
        // § 5, on `activity_recent`'s control row: "IF THESE TWO PREDICATES EVER MOVE TOGETHER,
        // ACTIVITY IS BEING WRITTEN FROM RECEIPT — that is the discriminating pair, and it is the
        // mechanised form of § 3." A heartbeat-only seat is the fixture that separates them: its
        // receipt age stays near zero while its activity age grows without bound.
        $this->deliver($this->heartbeats(20));
        $this->fold();
        $this->advanceServerClock(950);
        $this->deliver($this->heartbeats(1));
        $this->fold();

        $this->sweep();

        $this->assertSame(1, (int) $this->predicate('seat_live')->true_count, 'the pipe is alive');
        $this->assertSame(0, (int) $this->predicate('seat_live')->false_count);
        $this->assertSame(0, (int) $this->predicate('activity_recent')->true_count);
        $this->assertSame(1, (int) $this->predicate('activity_recent')->false_count, 'the agent is not');
    }

    public function test_job_7_the_consecutive_criterion_alarms_and_clears(): void
    {
        // `fold_current`'s criterion, § 5: "constant-`false` for 2 consecutive passes alarms", with
        // the control "pause the fold daemon → `false` within one pass; resume → `true`".
        $this->deliver($this->cleanTurn(), age: false);

        // ONE pass is not two: the criterion is about consecutiveness and a first `false` has no
        // prior branch to be consecutive with.
        $this->advanceServerClock(120);
        $this->sweep();
        $this->assertSame(1, (int) $this->predicate('fold_current')->false_count);
        $this->assertNull($this->predicate('fold_current')->alarm_since);

        $this->advanceServerClock(15);
        $this->sweep();
        $this->assertNotNull($this->predicate('fold_current')->alarm_since, 'two consecutive falses');

        // Resume the fold → the seat catches up, the lag is pinned to 0 by the cursor test, and the
        // alarm CLEARS. An alarm that cannot clear is one that gets trained away.
        $this->fold();
        $this->advanceServerClock(15);
        $this->sweep();

        $this->assertNull($this->predicate('fold_current')->alarm_since);
        $this->assertGreaterThan(0, (int) $this->predicate('fold_current')->true_count);
    }

    public function test_job_7_the_alarm_pass_covers_predicates_this_process_does_not_evaluate(): void
    {
        // Job 7 iterates the TABLE rather than a list of names it owns, so a predicate recorded
        // elsewhere is still alarmed on. `call_closed_by_wire`'s share is decided by the ALARM pass
        // (unlike a run, which `record()` latches), so it is the predicate that can show it: the
        // FOLD's branch counts below — written with no sweep between them — fire only when a pass
        // evaluates them. (`attention_resolved_by_wire` carried this test until card#9527 retired
        // it with the attention ceiling.)
        Predicates::record($this->seatRef, 'call_closed_by_wire', true, Clock::sql(now()), 950);
        Predicates::record($this->seatRef, 'call_closed_by_wire', false, Clock::sql(now()), 50);
        $this->assertNull($this->predicate('call_closed_by_wire')->alarm_since);

        $this->advanceServerClock(86_400 + 15);
        $this->stayAlive();
        $this->sweep();

        $this->assertNotNull($this->predicate('call_closed_by_wire')->alarm_since);
    }

    public function test_job_7_turn_clean_records_both_branches_from_the_fold(): void
    {
        // § 5's control for `turn_clean`: "AT-D2-2's `/clear` fixture drives `false`; AT-D2-1's
        // ordinary turn drives `true`." Both branches from real fixtures, which is what makes the
        // predicate evidence rather than decoration — "constant-`true` means the abort path is not
        // reaching the derivation, the false-idle defect returning".
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->assertSame(1, (int) $this->predicate('turn_clean')->true_count);

        $this->deliver($this->clearKill());
        $this->fold();
        $this->assertSame(1, (int) $this->predicate('turn_clean')->false_count);

        $this->sweep();

        // AT-D2-13's NEGATIVE CONTROL, and it means what it says again: card #7833 gave § 6.4 the
        // run columns `turn_clean`'s criterion asks for, so a MIXED distribution is now evaluated
        // and does not alarm — one `true` and one `false` is a run of 1, against a floor of 200.
        // `PredicateAlarmsTest` owns the positive half and the 199/200 boundary.
        $this->assertNull($this->predicate('turn_clean')->alarm_since, 'a mixed distribution does not alarm');
        $this->assertSame(1, (int) $this->predicate('turn_clean')->run_length, 'the run broke at the `/clear`');
    }

    public function test_job_7_call_closed_by_wire_separates_the_wire_from_the_server(): void
    {
        // § 5: the two branches are "a call closed by a `tool.end`" / "by a server orphan or
        // quiescence", and "this is the server-side twin of D1's `late_completion` signal".
        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->assertSame(1, (int) $this->predicate('call_closed_by_wire')->true_count);
        $this->assertSame(0, (int) $this->predicate('call_closed_by_wire')->false_count);

        $this->deliver($this->openCall());
        $this->fold();
        $this->advanceServerClock(16 * 60);
        $this->stayAlive();
        $this->sweep();

        $this->assertSame(1, (int) $this->predicate('call_closed_by_wire')->false_count);
    }

    public function test_job_7_ingest_receiving_separates_a_dead_pipe_from_dead_seats(): void
    {
        // § 5: "This is the predicate that separates 'every seat died' from 'our pipe is broken',
        // and without it a fleet-wide ingest outage renders as 40 independently-stale desks."
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->sweep();

        $this->assertTrue((int) $this->predicate('ingest_receiving', Predicates::FLEET)->true_count > 0);

        $this->advanceServerClock(400);
        $this->sweep();
        $this->advanceServerClock(15);
        $this->sweep();

        $fleet = $this->predicate('ingest_receiving', Predicates::FLEET);
        $this->assertSame(2, (int) $fleet->false_count);
        $this->assertNotNull($fleet->alarm_since, 'constant-false for 2 consecutive passes');
    }

    /**
     * § 5's second binding rule, checked as a set rather than one predicate at a time: a predicate
     * declared in § 5 and evaluated nowhere is a branch count that reads zero for ever, which is
     * the 30-day-dark shape this whole section exists to prevent.
     */
    public function test_job_7_every_declared_predicate_has_a_writer(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->advanceServerClock(61 * 60);
        $this->stayAlive();
        $this->sweep();

        $recorded = DB::table('seat_predicates')->pluck('name')->unique()->sort()->values()->all();

        $this->assertSame(
            collect(Predicates::names())->sort()->values()->all(),
            $recorded,
            'every predicate § 5 declares must have an evaluation site that actually runs',
        );
    }

    private function nowMs(): int
    {
        return Clock::toMs(Clock::sql(now()));
    }
}
