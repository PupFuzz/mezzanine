<?php

namespace Tests\Feature\Fold;

use App\Fold\Clock;
use App\Fold\SeatFacts;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * AT-D2-11 — out-of-order batches converge.
 *
 * `D2-MUST` #4: state transitions are ordered by `(event_time, seq_epoch, seq)`, NEVER by arrival
 * order. Arrival order decides WHEN work happens and never WHICH VALUE WINS.
 */
class At11OutOfOrderTest extends FoldTestCase
{
    public function test_three_batches_delivered_3_1_2_converge_on_the_in_order_state(): void
    {
        $events = $this->clearKill();
        $batches = [array_slice($events, 0, 4), array_slice($events, 4, 3), array_slice($events, 7)];

        // A control run on its own seat, delivered in order.
        [$controlToken, $controlSeat] = $this->issueToken('aimla', 'control-seat');

        $this->deliver($batches[2]);
        $this->deliver($batches[0]);
        $this->deliver($batches[1]);
        $this->fold();

        $out = $this->comparable($this->seatRef);

        // The same events, IN ORDER, through a second seat — re-addressed to it, because D1
        // § 12.1's identity-binding rule refuses a body naming a seat the token is not bound to.
        $this->deliverAs($controlToken, $batches[0]);
        $this->deliverAs($controlToken, $batches[1]);
        $this->deliverAs($controlToken, $batches[2]);
        $this->fold();

        $this->assertSame($this->comparable($controlSeat), $out);
    }

    public function test_a_tool_end_before_its_tool_start_creates_the_call_closed_and_the_late_open_does_not_reopen_it(): void
    {
        // D1 § 8.6: "create the entry already closed; a later `tool.start` for it DOES NOT REOPEN
        // it, and counts `late_open`". A reopened call renders the seat `working` forever.
        $call = $this->ulid();

        $start = $this->event('tool.start', [
            'call_id' => $call, 'tool_name' => 'Bash', 'descriptor' => 'Bash: composer test',
            'descriptor_truncated' => false, 'agent_scope' => 'main', 'parent_call_id' => null,
            'harness_call_ref' => null, 'open_calls_before' => 0,
        ]);
        $end = $this->event('tool.end', [
            'call_id' => $call, 'tool_name' => 'Bash', 'outcome' => 'completed', 'abort_reason' => null,
            'duration_ms' => 251, 'duration_source' => 'harness', 'close_source' => 'post_tool_use',
            'match' => 'harness_ref',
        ]);

        $this->deliver([$end]);
        $this->fold();

        $this->assertSame(0, (int) $this->state()->open_calls);

        $this->deliver([$start]);
        $this->fold();

        $this->assertSame(1, $this->counter('late_open'));
        $this->assertSame(0, (int) $this->state()->open_calls, 'the late tool.start reopened a closed call');

        // The non-close fields ARE filled, because in-order delivery would have carried them and
        // this test's whole claim is that the two orders converge.
        $row = DB::table('calls')->where('seat_ref', $this->seatRef)->first();
        $this->assertSame('Bash: composer test', $row->descriptor);
        $this->assertSame('completed', $row->outcome);
    }

    public function test_a_superseded_turn_end_does_not_overwrite_a_newer_one(): void
    {
        $newerAt = $this->clockMs + 600_000;

        $newer = $this->event('turn.end', [
            'end_reason' => 'session_cleared', 'api_error_type' => null, 'duration_ms' => 10,
            'open_calls_at_end' => 1, 'aborted_call_ids' => [$this->ulid()],
            'stop_hook_active' => false, 'background_tasks_open' => 0, 'tool_calls' => 1,
            'failed_calls' => 0,
        ], seatClockMs: $newerAt);

        $older = $this->event('turn.end', [
            'end_reason' => 'stop_hook', 'api_error_type' => null, 'duration_ms' => 10,
            'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
            'background_tasks_open' => 0, 'tool_calls' => 1, 'failed_calls' => 0,
        ], seatClockMs: $newerAt - 300_000);

        $this->deliver([$newer]);
        $this->fold();
        $this->assertSame('unknown', $this->state()->activity_state);

        // The older, CLEAN turn.end arrives late. Applying by arrival order would let it win, the
        // seat's last-turn record would REGRESS, and a killed turn would render `idle` — the false
        // idle arriving through the comparator instead of through the rule.
        $this->deliver([$older]);
        $this->fold();

        $this->assertSame('unknown', $this->state()->activity_state);
        $this->assertSame('turn_killed_by_clear', $this->state()->unknown_reason);
        $this->assertSame('session_cleared', DB::table('sessions')
            ->where('seat_ref', $this->seatRef)->value('last_turn_end_reason'));
    }

    public function test_an_out_of_order_session_start_still_lands_its_labels(): void
    {
        // The case that decides § 6.5's guards must be PER FIELD GROUP and not one triple per row:
        // a `session.start` arriving after that session's `turn.end` is older on the comparator, so
        // a row-level guard would refuse it wholesale and `project_label` / `start_source` would be
        // lost — and the final state would not equal in-order delivery, which is this test's GREEN.
        $sessionStart = $this->event('session.start', [
            'source' => 'startup', 'project_label' => 'mezzanine',
            'harness_label' => 'claude-code/2.1.240', 'previous_session_id' => null,
        ]);

        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->deliver([$sessionStart]);
        $this->fold();

        $session = DB::table('sessions')->where('seat_ref', $this->seatRef)->first();
        $this->assertSame('mezzanine', $session->project_label);
        $this->assertSame('startup', $session->start_source);
        $this->assertSame('claude-code/2.1.240', $session->harness_label);

        // …and it did not un-end the turn.
        $this->assertSame('idle', $this->state()->activity_state);
        $this->assertFalse((bool) $session->turn_open);
    }

    public function test_the_epoch_is_part_of_the_comparator(): void
    {
        // § 11's SECOND RED, driven as a green: an event from a NEW `seq_epoch` with a LOWER `seq`
        // than the previous epoch's newest, IN THE SAME MILLISECOND. With a `(event_time, seq)`
        // comparator the newer event loses; with `(event_time, seq_epoch, seq)` it wins. This is
        // the only way to see the refinement `D2-MUST` #4 names.
        $at = $this->clockMs + 60_000;

        $old = $this->event('turn.end', [
            'end_reason' => 'stop_hook', 'api_error_type' => null, 'duration_ms' => 1,
            'open_calls_at_end' => 0, 'aborted_call_ids' => [], 'stop_hook_active' => false,
            'background_tasks_open' => 0, 'tool_calls' => 0, 'failed_calls' => 0,
        ], seatClockMs: $at);
        $old['seq'] = 90_000;

        $new = $this->event('turn.end', [
            'end_reason' => 'session_cleared', 'api_error_type' => null, 'duration_ms' => 1,
            'open_calls_at_end' => 1, 'aborted_call_ids' => [$this->ulid()],
            'stop_hook_active' => false, 'background_tasks_open' => 0, 'tool_calls' => 0,
            'failed_calls' => 0,
        ], seatClockMs: $at);
        $new['seq'] = 5;   // a LOWER seq — the epoch restarted the counter

        $this->deliver([$old], ['seq_epoch' => '01K3T0000A5N7M2X9V4B6D0FGH']);
        $this->fold();
        $this->assertSame('idle', $this->state()->activity_state);

        // A ULID sorts by mint time, so the newer epoch sorts above the older one — which is what
        // makes the three-part key total across a reset.
        $this->deliver([$new], ['seq_epoch' => '01K9ZZZZZA5N7M2X9V4B6D0FGH']);
        $this->fold();

        $this->assertSame('unknown', $this->state()->activity_state);
        $this->assertSame('turn_killed_by_clear', $this->state()->unknown_reason);

        // D1 § 10.2: a new epoch is a RE-NUMBERING, not a loss — counted, badged `epoch_reset`,
        // and deliberately not alarmed. Without a new epoch a reset counter would look like a
        // 48,000-event gap.
        $this->assertSame(1, $this->counter('seq_epoch_change'));
        $this->assertContains('epoch_reset', json_decode($this->state()->server_badges, true));
        $this->assertSame(0, $this->counter('seq_gap'), 'the epoch reset was counted as a gap');
    }

    /**
     * card#11561 member 1. A `session.end` closing a session whose turn is still open closes the
     * turn too (§ 4.6.1) — an INFERENCE stamped with the session close's seat time. The seat's real
     * `turn.end` for that turn, stamped EARLIER, can still arrive after it: the reporter's flusher
     * emits `session.end(inferred_silence)` from its own process while a `Stop` hook that read its
     * clock first is still on its way to the spool (measured on card#11561). In order, the real
     * `turn.end` closes the turn and the session close finds it closed; out of order it was refused
     * as older than the inference, and the seat rendered *unknown* where in-order delivery renders
     * *idle*.
     *
     * @return array<string, array{string, string, int}>
     */
    public static function turnEndAgainstSessionEnd(): array
    {
        return [
            'the flusher\'s silence close (the measured route)' => ['inferred_silence', 'stop_hook', 0],
            'a wire close, background tasks still open at the turn end' => ['logout', 'stop_hook', 1],
            'a wire close after an api_error turn end' => ['other', 'api_error', 0],
        ];
    }

    #[DataProvider('turnEndAgainstSessionEnd')]
    public function test_a_turn_end_older_than_its_session_end_converges_in_both_orders(
        string $sessionEndReason, string $turnEndReason, int $backgroundTasks,
    ): void {
        $prefix = [
            $this->event('session.start', [
                'source' => 'startup', 'project_label' => 'mezzanine',
                'harness_label' => 'claude-code/2.1.240', 'previous_session_id' => null,
            ]),
            $this->event('turn.start', ['prompt_chars' => 412]),
        ];

        $turnEndAt = $this->clockMs + 60_000;

        $turnEnd = $this->event('turn.end', [
            'end_reason' => $turnEndReason,
            'api_error_type' => $turnEndReason === 'api_error' ? 'rate_limit' : null,
            'duration_ms' => 60_000, 'open_calls_at_end' => 0, 'aborted_call_ids' => [],
            'stop_hook_active' => false, 'background_tasks_open' => $backgroundTasks,
            'tool_calls' => 0, 'failed_calls' => 0,
        ], seatClockMs: $turnEndAt);

        // Two milliseconds later on the same seat clock — the measured gap.
        $sessionEnd = $this->event('session.end', [
            'end_reason' => $sessionEndReason, 'duration_ms' => 120_000, 'turns' => 1, 'aborted_calls' => 0,
        ], seatClockMs: $turnEndAt + 2);

        $out = $this->assertArrivalOrderIsIrrelevant($prefix, $turnEnd, $sessionEnd);

        $session = $out['sessions'][0];
        $this->assertSame('wire', $session['turn_close_source'], 'the real turn.end lost to the inferred close');
        $this->assertSame($turnEndReason, $session['last_turn_end_reason']);
        $this->assertNotNull($session['ended_at'], 'the late turn.end re-opened a session that ended after it');
        $this->assertSame(0, (int) $session['reopened']);
    }

    /**
     * card#11561 member 2. `turn.start` wrote `turn_started_at` and `turn_prompt_chars` whatever
     * the event's age, so an older `turn.start` arriving after a newer one overwrote the
     * drill-down's turn narrative with the earlier prompt's.
     */
    public function test_an_older_turn_start_arriving_late_does_not_overwrite_the_turn_narrative(): void
    {
        $prefix = [$this->event('session.start', [
            'source' => 'startup', 'project_label' => 'mezzanine',
            'harness_label' => 'claude-code/2.1.240', 'previous_session_id' => null,
        ])];

        $older = $this->event('turn.start', ['prompt_chars' => 100]);
        $olderAt = $this->clockMs;
        $newer = $this->event('turn.start', ['prompt_chars' => 200]);
        $newerAt = $this->clockMs;

        $out = $this->assertArrivalOrderIsIrrelevant($prefix, $older, $newer);

        $this->assertSame(200, (int) $out['sessions'][0]['turn_prompt_chars']);
        $this->assertSame(Clock::fromMs($newerAt), $out['sessions'][0]['turn_started_at']);
        $this->assertSame(Clock::fromMs($olderAt), $out['sessions'][0]['turn_opened_at'], 'the turn began at its first prompt');
    }

    /** The first turn a session is known by, its end delivered before the prompt that opened it. */
    public function test_a_first_turns_opener_arriving_after_its_end_is_still_its_opener(): void
    {
        $opener = $this->event('turn.start', ['prompt_chars' => 100]);
        $openedAt = $this->clockMs;

        $out = $this->assertArrivalOrderIsIrrelevant([], $opener, $this->turnEnd());

        $this->assertSame(Clock::fromMs($openedAt), $out['sessions'][0]['turn_opened_at']);
        $this->assertFalse((bool) $out['sessions'][0]['turn_open']);
    }

    /** A prompt inside a turn, delivered after that turn's end, began no turn. */
    public function test_a_prompt_inside_a_turn_arriving_after_its_end_opens_no_turn(): void
    {
        $opener = $this->event('turn.start', ['prompt_chars' => 100]);
        $openedAt = $this->clockMs;

        $inside = $this->event('turn.start', ['prompt_chars' => 200]);
        $end = $this->turnEnd();

        $out = $this->assertArrivalOrderIsIrrelevant([$opener], $inside, $end);

        $this->assertSame(Clock::fromMs($openedAt), $out['sessions'][0]['turn_opened_at']);
        $this->assertFalse((bool) $out['sessions'][0]['turn_open']);
    }

    /** A start the seat stamped before its session ended is history: it lands its labels and re-opens nothing. */
    public function test_a_session_start_older_than_its_sessions_end_does_not_reopen_it(): void
    {
        $prefix = [$this->sessionStart('startup'), ...$this->cleanTurn(), $this->sessionEnd('prompt_input_exit')];

        $resume = $this->sessionStart('resume');
        $secondExit = $this->sessionEnd('logout');
        $endedAt = Clock::fromMs($this->clockMs);

        $out = $this->assertArrivalOrderIsIrrelevant($prefix, $resume, $secondExit);

        $session = $out['sessions'][0];
        $this->assertSame([$endedAt, 'logout'], [$session['ended_at'], $session['end_reason']]);
        $this->assertSame('resume', $session['start_source']);
        $this->assertFalse((bool) $out['facts']['open_turn']);
    }

    public function test_a_session_start_older_than_its_resume_does_not_re_date_it(): void
    {
        $first = $this->sessionStart('startup');
        $turn = $this->cleanTurn();
        $resume = $this->sessionStart('resume');
        $resumedAt = Clock::fromMs($this->clockMs);

        $out = $this->assertArrivalOrderIsIrrelevant($turn, $first, $resume);

        $this->assertSame([$resumedAt, 'resume'], [$out['sessions'][0]['started_at'], $out['sessions'][0]['start_source']]);
    }

    /**
     * What the exit found, and what the resumed session did before the exit arrived.
     *
     * @return array<string, array{string, string}>
     */
    public static function whatAnExitFinds(): array
    {
        return [
            'a finished turn' => ['clean', 'nothing'],
            'a finished turn, and the resumed session is already working' => ['clean', 'working'],
            'a finished turn, and the resumed session has finished one that left a background task' => ['clean', 'finished'],
            'a finished turn, and the resumed session has stalled' => ['clean', 'stalled'],
            'a turn and a call still open' => ['open', 'nothing'],
            'a finished turn with a background task running' => ['background', 'nothing'],
            'a stall' => ['stall', 'nothing'],
        ];
    }

    /**
     * An exit the seat stamped before its session was resumed ended the run before the resume: it
     * acts on what that run left and never on the one now going.
     */
    #[DataProvider('whatAnExitFinds')]
    public function test_a_session_end_older_than_its_sessions_resume_does_not_end_it(string $found, string $sinceResume): void
    {
        $turn = $this->cleanTurn();

        $stall = ['end_reason' => 'api_error', 'api_error_type' => 'rate_limit'];

        if ($found === 'open') {
            $turn = array_slice($turn, 0, 2);
        } elseif ($found === 'background') {
            $turn[3]['data']['background_tasks_open'] = 1;
        } elseif ($found === 'stall') {
            $turn[3]['data'] = $stall + $turn[3]['data'];
        }

        $prefix = [$this->sessionStart('startup'), ...$turn];
        $exit = $this->sessionEnd('prompt_input_exit');
        $resume = $this->sessionStart('resume');
        $working = $sinceResume === 'working';
        $next = $sinceResume === 'nothing' ? [] : $this->cleanTurn();

        if ($sinceResume === 'finished') {
            $next[3]['data']['background_tasks_open'] = 1;
        } elseif ($sinceResume === 'stalled') {
            $next[3]['data'] = $stall + $next[3]['data'];
        }

        $since = ! $working ? $next : [
            ...array_slice($next, 0, 2),
            $this->event('compaction.start', ['trigger' => 'auto']),
            $this->event('attention.request', [
                'request_id' => $this->ulid(), 'source' => 'permission_request_hook',
                'notification_kind' => 'permission_required', 'call_id' => null, 'open_calls' => 1,
            ]),
        ];

        $out = $this->assertArrivalOrderIsIrrelevant($prefix, $exit, $resume, $since);

        $this->assertNull($out['sessions'][0]['ended_at'], 'the late exit ended the session it was resumed in');
        $this->assertSame($working, (bool) $out['facts']['open_turn']);
        $this->assertSame($working ? 1 : 0, $out['facts']['open_calls']);
        $this->assertSame(
            match (true) {
                $working => 'blocked',
                $sinceResume === 'stalled' => 'stalled',
                $sinceResume === 'finished', $found === 'open', $found === 'stall' => 'unknown',
                default => 'idle',
            },
            $out['facts']['activity_state'],
        );
    }

    /**
     * Deliver `$prefix`, then the pair NEWER-FIRST on this suite's seat and OLDER-FIRST on a control
     * seat, one batch and one fold per event so each is projected in its arrival order, and assert
     * the two seats end in the same state. Returns the out-of-order seat's state.
     *
     * `seq` is numbered in ARRIVAL order on each seat, because that is what a real seat sends: the
     * flusher assigns `seq` as it sends, in spool order (D1 § 10.2), so a pair that reaches the
     * ingest newer-first carries ascending seqs and no `seq_gap`. Keeping the fixture's
     * creation-order seqs would badge a gap on the out-of-order seat that no reporter produces.
     *
     * @param  list<array<string, mixed>>  $prefix
     * @param  array<string, mixed>  $older
     * @param  array<string, mixed>  $newer
     * @param  list<array<string, mixed>>  $since  events newer than both, delivered straight after `$newer`
     * @return array<string, mixed>
     */
    private function assertArrivalOrderIsIrrelevant(array $prefix, array $older, array $newer, array $since = []): array
    {
        [$controlToken, $controlSeat] = $this->issueToken('aimla', 'control-seat');

        $run = function (array $arrivals, ?string $token) {
            $seq = 1;

            foreach ($arrivals as $batch) {
                $batch = array_map(function (array $event) use (&$seq) {
                    $event['seq'] = $seq++;

                    return $event;
                }, $batch);

                $token === null ? $this->deliver($batch) : $this->deliverAs($token, $batch);
                $this->fold();
            }
        };

        // `idle_since` is a SERVER-clock receipt instant (§ 8.2.1, card#9418): the seat entered
        // `idle` on the arrival that made it idle, which is a different arrival in the two orders
        // and a different server time on the two seats. Whether the seat is idle is the claim,
        // and `activity_state` carries it; the instant is compared as present or absent.
        $comparable = function (int $seatRef): array {
            $out = $this->comparable($seatRef);
            $out['facts']['idle_since'] = $out['facts']['idle_since'] !== null;

            // A server-clock receipt too, stripped from the `calls` rows below for the same reason.
            unset($out['facts']['longest_open_call']['opened_received_at']);

            return $out;
        };

        $run(array_filter([$prefix, [$newer], $since, [$older]]), null);
        $out = $comparable($this->seatRef);

        $run(array_filter([$prefix, [$older], [$newer], $since]), $controlToken);

        $this->assertSame($comparable($controlSeat), $out, 'out-of-order delivery diverged from in-order');

        return $out;
    }

    /**
     * @param  list<array<string, mixed>>  $events
     */
    private function deliverAs(string $token, array $events): void
    {
        $this->deliver($events, token: $token, install: 'aimla', seat: 'control-seat');
    }

    /**
     * The projections, less the identifiers and the bookkeeping that legitimately differ between
     * two seats and two runs.
     *
     * @return array<string, mixed>
     */
    private function comparable(int $seatRef): array
    {
        $strip = ['id', 'seat_ref', 'session_ref', 'applied_seq', 'opened_received_at',
            'closed_received_at', 'orphan_due_at', 'started_received_at', 'compaction_open_received_at',
            'updated_at'];

        $rows = fn (string $table, string $order) => DB::table($table)->where('seat_ref', $seatRef)
            ->orderBy($order)->get()
            ->map(fn ($r) => array_diff_key((array) $r, array_flip($strip)))->all();

        $facts = SeatFacts::versionBearing($seatRef);
        unset($facts['action'], $facts['subagents'], $facts['session'], $facts['task']);

        // `species` (card#12443) is the seat's character, allocated at its creation and never written by the fold:
        // the two seats here are live at once, so the second is allocated around the first by design. It is a seat
        // identity input like `seat_ref`, not a fact delivery order could move.
        unset($facts['species']);

        // `activity.last_received_at` is a SERVER-clock receipt and the two runs were delivered at
        // different server times, so it legitimately differs. The seat-clock member and the kind
        // are what convergence is a claim about, and they stay in.
        $facts['activity'] = [$facts['activity'][0], $facts['activity'][2]];

        return [
            'facts' => $facts,
            'sessions' => $rows('sessions', 'session_id'),
            'calls' => $rows('calls', 'call_id'),
            'attention' => $rows('attention_requests', 'request_id'),
        ];
    }
}
