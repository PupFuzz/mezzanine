<?php

namespace App\Fold;

use App\Read\SeatIdentity;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The facts `docs/design/FLEET-STATE.md § 4.3` and § 4.5 derive from, read once per applied event,
 * inside the fold's own transaction.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHY `T` IS READ SEAT-WIDE AND NOT "THE CURRENT SESSION", WHICH IS A DEVIATION FROM § 4.3's
 * LITERAL TEXT AND IS FLAGGED IN THE PR BODY.
 *
 * § 4.3 defines `T` as "an open turn on the seat's **current** session". Taken literally, a seat
 * running two terminals mints a FALSE IDLE: session X has an open turn (the model is generating,
 * no call open), session Y's clean `turn.end` is the newest turn record on the seat, so `L` is
 * clean, `C == 0`, `T` is false under the literal reading — and rule 4 fires. The desk renders
 * `idle` while it is working, which is the one defect this whole document exists to prevent.
 *
 * § 4.4 already treats the sibling fact `S` seat-wide for exactly this reason: "`stalled` is per
 * **session**, not per seat … and the derivation's precedence takes `stalled` if ANY session of
 * the seat is stalled — because a rate-limited fleet is a thing an operator acts on and hiding it
 * behind a second healthy session would be the same collapse D1 refuses". The same argument
 * applies with more force to `T`, where the collapse produces a false idle rather than a hidden
 * one. So `T` is "any unended session of this seat has `turn_open = 1`", and the divergence is
 * recorded here rather than resolved silently.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * `L` IS SEAT-SCOPED AND OUTLIVES ITS SESSION, which is § 4.3's stated decision and not an
 * accident of this query: it is the row of `sessions` for this seat with the greatest
 * `last_turn_ended_at`, whichever session produced it. A seat that finished a turn cleanly and
 * then exited stays `idle`, because the `session.end` changes no fact rule 4 reads — except
 * `L.background_tasks_open`, which it clears, and that asymmetry is the whole of card #7337.
 */
final class SeatFacts
{
    private function __construct(
        public readonly int $seatRef,
        // § 4.3's five facts.
        public readonly bool $openAttention,      // A
        public readonly bool $stalled,            // S
        public readonly int $openCalls,           // C
        public readonly bool $openTurn,           // T
        public readonly ?string $lastTurnEndReason,           // L …
        public readonly ?int $lastTurnAbortedCount,
        public readonly ?int $lastTurnBackgroundTasksOpen,
        public readonly ?string $stalledClearedBy,
        // § 4.5's inputs.
        public readonly ?int $lastReceiptMs,
        public readonly ?bool $enabled,
        public readonly ?int $oldestUnsentAgeS,
        // § 4.2's input.
        public readonly bool $retired,
    ) {}

    public static function for(int $seatRef): self
    {
        $state = DB::table('seat_state')->where('seat_ref', $seatRef)->first();

        // `L` — the seat's newest turn record, across every session of the seat.
        $l = DB::table('sessions')
            ->where('seat_ref', $seatRef)
            ->whereNotNull('last_turn_ended_at')
            ->orderByDesc('last_turn_ended_at')
            ->orderByDesc('id')
            ->first();

        // `S` — stalled_since set AND that session not ended. BOTH terms, and the second is what
        // makes a `session.end` clear the stall without nulling the record of who cleared it
        // (§ 4.6: "a quiescence that merely marked the session ended would make S false through
        // its second term while leaving stalled_cleared_by null").
        $stalled = DB::table('sessions')
            ->where('seat_ref', $seatRef)
            ->whereNotNull('stalled_since')
            ->whereNull('ended_at')
            ->exists();

        $retiredAt = DB::table('seats')->where('id', $seatRef)->value('retired_at');

        return new self(
            seatRef: $seatRef,
            openAttention: DB::table('attention_requests')
                ->where('seat_ref', $seatRef)->whereNull('resolved_at')->exists(),
            stalled: $stalled,
            openCalls: DB::table('calls')
                ->where('seat_ref', $seatRef)->whereNull('closed_at')->count(),
            openTurn: DB::table('sessions')
                ->where('seat_ref', $seatRef)->whereNull('ended_at')->where('turn_open', true)->exists(),
            lastTurnEndReason: $l->last_turn_end_reason ?? null,
            lastTurnAbortedCount: isset($l->last_turn_aborted_count) ? (int) $l->last_turn_aborted_count : null,
            lastTurnBackgroundTasksOpen: isset($l->last_turn_background_tasks_open)
                ? (int) $l->last_turn_background_tasks_open
                : null,
            stalledClearedBy: $l->stalled_cleared_by ?? null,
            lastReceiptMs: Clock::toMs($state->last_receipt_at ?? null),
            enabled: isset($state->enabled) ? (bool) $state->enabled : null,
            oldestUnsentAgeS: isset($state->oldest_unsent_age_s) ? (int) $state->oldest_unsent_age_s : null,
            retired: $retiredAt !== null,
        );
    }

    /**
     * `docs/design/FLEET-STATE.md § 2.3`'s `fold_lag_ms`, COMPUTED — never read from a stored lag.
     *
     * ⛔ WHY THE BASIS AND NOT THE LAG. "A stored `fold_lag_ms` whose only writer is the fold pass
     * DIES WITH THE THING IT DETECTS: pause the fold and the number freezes at whatever the last
     * pass wrote, the badge can never fire, and AT-D2-21 can never go green." All three operands
     * are columns of the seat's own `seat_state` row and TWO DIFFERENT PROCESSES write them — the
     * ingest writes `head_event_id` and seeds `fold_cursor_received_at` whenever a batch finds the
     * seat caught up, the fold advances the cursor pair — so the quantity keeps rising while the
     * fold is dead.
     *
     * ⛔ AND WHY THIS OPERAND. "The age of the NEWEST unfolded event is near zero on any seat that
     * is still receiving, so a frozen fold on a busy seat would read healthy under that definition
     * however it was stored." What rises is the age of the OLDEST unfolded event, and
     * `server_now − fold_cursor_received_at` is that age, or an upper bound on it: exact from the
     * ingest's seed on, and over by one inter-arrival gap only where the fold has stopped partway
     * through a backlog, until its next pass (§ 2.3). The cursor test pins it to `0` whenever the
     * seat is caught up, so a quiet seat never badges.
     *
     * ⚠ THE NULL BOUNDARY IS CLOSED AT THE WRITE SITE, SO THIS RAISES RATHER THAN COALESCING.
     * § 2.3: `fold_cursor_received_at` is null ONLY for a seat that has never received an event,
     * and such a seat has `head_event_id = 0`, where the cursor test above already pinned the lag
     * to `0`. Reaching the second branch with a null clock therefore means the INGEST's seed
     * did not run — AT-D2-21's fourth RED exactly — and § 2.3 rejects the read-time
     * `COALESCE` for it in terms: "the fallback would have read HEALTHY on the one state the
     * instrument is for". A loud raise on an unreachable state beats a zero that lies.
     *
     * ⚠ SEAM. § 8.2.1's `derivation.fold_lag_ms` wire member and § 8.2.4's `max_fold_lag_ms`
     * aggregate are Part B's; this is the one home of the arithmetic, and Part B composes on it
     * rather than re-deriving it.
     *
     * @param  object  $state  a `seat_state` row
     */
    public static function foldLagMs(object $state, int $nowMs): int
    {
        if ((int) $state->fold_cursor_event_id >= (int) $state->head_event_id) {
            return 0;
        }

        if ($state->fold_cursor_received_at === null) {
            throw new \LogicException(
                'seat_state.fold_cursor_received_at is NULL with head_event_id='
                .$state->head_event_id.' on seat_ref='.$state->seat_ref
                .' — the ingest\'s cursor seed (§ 2.3) did not run, and fold_lag_ms has no'
                .' value. Not COALESCEd: that fallback reads healthy on the one state the'
                .' instrument exists for.'
            );
        }

        return max(0, $nowMs - Clock::toMs($state->fold_cursor_received_at));
    }

    /**
     * The VERSION-BEARING fact set of `docs/design/FLEET-STATE.md § 6.5`, as a comparable array.
     *
     * ─────────────────────────────────────────────────────────────────────────────────────────
     * § 6.5 states the set as a SUBTRACTION, not as "any field": it is § 8.2.1's wire object
     * **less ten bookkeeping members**. That is not a tidy-up — the literal "any field" rule is
     * incompatible with the design's own volume figures, because a heartbeat moves
     * `delivery.last_receipt_at` and would mint 1,440 deltas/seat/day, and every fold pass moves
     * `derivation.computed_at` so the "state-changing events" filter would not exist at all.
     *
     * THE TEN, EXCLUDED HERE AND NAMED SO THE SUBTRACTION IS CHECKABLE:
     *   delivery.last_receipt_at · last_heartbeat_at · last_seq · clock_skew_ms ·
     *   spool_lag_events · oldest_unsent_age_s      (all move on ANY receipt, heartbeats included)
     *   reporter.uptime_s                            (moves on every heartbeat by construction)
     *   derivation.computed_at · derivation.cursor_event_id   (move on every applying pass)
     *   derivation.fold_lag_ms                       (computed at read time; moves with the clock)
     *
     * `activity.*` is on the VERSION-BEARING side and is named in § 6.5 because it is the trio a
     * reader is most tempted to file as bookkeeping. Every event of § 3.2's activity set moves it,
     * so every activity event emits a delta whether or not the rendered state changed — the
     * alternative would freeze the quiet age on every connected client between deltas, which is
     * the false-idle class this document exists to prevent.
     *
     * ⚠ THIS METHOD IS THE ONE HOME OF THE SUBTRACTION. Part B builds § 8.2.1's wire object and
     * must compose on top of this rather than re-deriving the set — two copies of a subtraction
     * are two copies free to disagree, and the first thing they would disagree about is whether a
     * heartbeat mints a delta.
     *
     * @return array<string, mixed>
     */
    public static function versionBearing(int $seatRef): array
    {
        $s = DB::table('seat_state')->where('seat_ref', $seatRef)->first();
        // Through the one seat-identity read (card#13117): it answers the seat's ROOM beside its columns,
        // `unassigned` for none, which an inner join here would drop the roomless seat for.
        $seat = SeatIdentity::byRef($seatRef);

        $action = self::action($s);
        $longest = self::longestOpenCall($s);
        $step = self::step($s);
        $session = self::session($s);
        $stall = self::stall($seatRef, (string) $s->activity_state);
        $blockedSince = self::blockedSince($s);
        $subagents = self::openSubagents($seatRef);

        return [
            'render_state' => $s->render_state,
            'link_state' => $s->link_state,
            'activity_state' => $s->activity_state,
            'unknown_reason' => $s->unknown_reason,
            'api_error_type' => $stall?->api_error_type,
            'stalled_since' => $stall?->stalled_since,
            // § 8.2.1's `blocked_since` is VERSION-BEARING — it is not one of the ten, and § 6.5's
            // subtraction is what decides that, not this list. So the hand going up and the hand
            // coming down are both delivered, on the delta `activity_state` already emits.
            'blocked_since' => $blockedSince,
            // card#9418: § 8.2.1's `idle_since` is version-bearing by the same subtraction, and it
            // moves on the `activity_state` edge that already emits. Its sibling
            // `idle_nudge_after_s` is NOT here: § 6.5 names it as configuration rather than state —
            // no writer moves it, and a delta's shallow merge cannot carry a member's absence.
            'idle_since' => $s->idle_since,
            'action' => $action === null ? null : (array) $action,
            // card#12113: version-bearing by § 6.5's subtraction — not one of the ten. It moves only
            // on a call opening or closing, an edge `open_calls` already emits a delta on.
            'longest_open_call' => $longest === null ? null : (array) $longest,
            // Version-bearing by § 6.5's subtraction, and in the wire's own shape: two calls that read
            // the same on the wire are one step to every client, so they are one step here.
            'step' => $step,
            'open_calls' => (int) $s->open_calls,
            'open_turn' => (bool) $s->open_turn,
            // § 8.2.1 caps the rendered array at 8 with the true count beside it; the cap is a
            // rendering rule, so the FINGERPRINT carries the whole set — a change in the ninth
            // subagent is still a change to the seat's state even when the wire elides it.
            'subagents' => $subagents->map(fn ($c) => (array) $c)->all(),
            'subagents_open' => $subagents->count(),
            // § 6.5: a board card's `as_of` is the poll that last read it, so it moves on every poll of an
            // unchanged card. The other tiers' `as_of` moves only when another event answers.
            'task' => [
                $s->task_title, $s->task_source, $s->task_ref,
                $s->task_source === 'board_card' ? null : $s->task_as_of,
                (bool) $s->task_degraded,
            ],
            'context' => [
                $s->context_used_pct, $s->context_used_tokens, $s->context_total_tokens,
                $s->context_source, $s->context_sampled_at, $s->context_sampled_received_at,
            ],
            'model_label' => $s->model_label,
            'session' => $session === null ? null : (array) $session,
            'activity' => [
                $s->last_activity_event_time, $s->last_activity_received_at, $s->last_activity_kind,
            ],
            // The INPUT, `last_receipt_at`, is excluded (it is one of the ten); a derived value
            // computed from an excluded input is not itself excluded (§ 6.5).
            'no_data_since' => self::noDataSince($s),
            'seq_epoch' => $s->last_event_seq_epoch,
            'badges' => Badges::render($s),
            'badges_since' => Badges::since($s),
            'enabled' => $s->enabled === null ? null : (bool) $s->enabled,
            // § 8.2.1's declared protocol agent name and its check are VERSION-BEARING: neither is
            // one of the ten, and § 6.5's table of what a heartbeat moves outside the ten names
            // both. So a seat editing its declaration, or a roster appearing or vanishing under
            // it, is delivered on the heartbeat that carries the edge — and on no other.
            'protocol_agent_name' => $s->protocol_agent_name,
            'protocol_agent_name_check' => $s->protocol_agent_name_check,
            // card#11144: the relayed role is version-bearing on the same subtraction (§ 6.5's table).
            'protocol_agent_role' => $s->protocol_agent_role,
            // card#12239: the roundtable declaration pair is version-bearing on the same subtraction.
            'roundtable_agent_name' => $s->roundtable_agent_name,
            'roundtable_agent_name_check' => $s->roundtable_agent_name_check,
            'reporter_version' => $s->reporter_version,
            'reporter_platform' => $s->reporter_platform,
            'selftest_failed' => $s->selftest_failed,
            // card#12443 (§ 6.13): version-bearing by the subtraction — not one of the ten. No runtime writer
            // moves it: it is written once, at the seat's creation, and a deploy's migration is the one thing that can.
            'species' => $seat->species,
            // card#13117: the ROOM the seat is drawn in is version-bearing by the subtraction — not one of the
            // ten. One runtime writer moves it, the console's room move (`App\Fleet\SeatMove`), and a desk drawn
            // in another room is a different rendering, so the move is a delta like any other state change.
            'install_id' => $seat->install_id,
            'retired' => $seat->retired_at === null
                ? null
                : [$seat->retired_at, $seat->retired_by, $seat->retired_reason],
        ];
    }

    // ── the reads the FINGERPRINT above and § 8.2.1's WIRE OBJECT both need ───────────────────
    //
    // ⚠ EXTRACTED AT THE SECOND CALLER, NOT THE Nth. `App\Read\SeatObject` (card #7827) serializes
    // the same facts onto the wire. Two copies of "which session's `api_error_type` counts",
    // or of "which call is the action", are two copies free to disagree — and a fingerprint that
    // disagreed with the object it is the fingerprint OF would emit deltas for changes the wire
    // does not carry, or withhold them for changes it does. One home each, here.

    /** § 8.2.1's `action` — the seat's current open call, or null. */
    public static function action(object $state): ?object
    {
        return $state->current_call_ref === null ? null : DB::table('calls')
            ->where('id', $state->current_call_ref)
            ->first(['call_id', 'tool_name', 'descriptor', 'opened_at', 'opened_received_at',
                'agent_scope', 'parent_call_id']);
    }

    /**
     * § 8.2.1's `longest_open_call` — the seat's OLDEST open call, or null (card#12113). The row
     * `StateRecompute` picked into `longest_call_ref`; three members and no more, so the fingerprint
     * moves exactly when the wire member does.
     */
    public static function longestOpenCall(object $state): ?object
    {
        return $state->longest_call_ref === null ? null : DB::table('calls')
            ->where('id', $state->longest_call_ref)
            ->first(['call_id', 'tool_name', 'opened_received_at']);
    }

    /** § 8.2.1's bound on `step.file`, in BYTES. A longer name is not published at all. */
    private const STEP_FILE_MAX_BYTES = 64;

    /**
     * § 8.2.1's `step` — what the main agent's latest command is or was, or null (§ 4.11). The row
     * `StateRecompute::stepCall()` picked into `step_call_ref`, with the two facts beside it that say
     * how to read it: its OWN session's `turn_open`, and whether an open request names this call.
     *
     * @return array{tool_name: string, purpose: ?string, file: ?string, open: bool, turn_open: bool, asked: bool}|null
     */
    public static function step(object $state): ?array
    {
        $call = $state->step_call_ref === null ? null : DB::table('calls')
            ->leftJoin('sessions', 'sessions.id', '=', 'calls.session_ref')
            ->where('calls.id', $state->step_call_ref)
            ->first(['calls.call_id', 'calls.tool_name', 'calls.purpose', 'calls.descriptor',
                'calls.descriptor_truncated', 'calls.closed_at', 'sessions.turn_open']);

        return $call === null ? null : [
            'tool_name' => (string) $call->tool_name,
            'purpose' => $call->purpose,
            'file' => self::stepFile($call),
            'open' => $call->closed_at === null,
            'turn_open' => (bool) $call->turn_open,
            'asked' => DB::table('attention_requests')
                ->where('seat_ref', $state->seat_ref)->whereNull('resolved_at')
                ->where('call_id', $call->call_id)->exists(),
        ];
    }

    /**
     * `step.file`: for the three tools whose descriptor is one file path (D1 § 7.1), the path's last
     * segment. Null when the descriptor carries no whole name: it is absent, it is the bare tool name,
     * it was cut at its byte cap (the name is the end that goes), or the name was redacted or is
     * longer than the bound.
     */
    private static function stepFile(object $call): ?string
    {
        $label = $call->tool_name.': ';

        if (! in_array($call->tool_name, ['Read', 'Write', 'Edit'], true)
            || $call->descriptor_truncated
            || ! str_starts_with((string) $call->descriptor, $label)) {
            return null;
        }

        $segments = preg_split('~[/\\\\]~', substr($call->descriptor, strlen($label)));
        $name = end($segments);

        return $name === '' || strlen($name) > self::STEP_FILE_MAX_BYTES || str_contains($name, '‹') ? null : $name;
    }

    /** § 8.2.1's `session` — the seat's current open session, or null. */
    public static function session(object $state): ?object
    {
        return $state->current_session_ref === null ? null : DB::table('sessions')
            ->where('id', $state->current_session_ref)
            ->first(['session_id', 'started_at', 'start_source', 'project_label', 'harness_label']);
    }

    /**
     * § 8.2.1's `api_error_type` and `stalled_since` — a stall ONLY when the seat is `stalled`, and read
     * from the STALLED session rather than from whichever session happens to be current. One row answers
     * both, so the error and the start are always the same stall's: the newest, where two sessions are
     * stalled.
     */
    public static function stall(int $seatRef, string $activityState): ?object
    {
        if ($activityState !== 'stalled') {
            return null;
        }

        return DB::table('sessions')
            ->where('seat_ref', $seatRef)
            ->whereNotNull('stalled_since')
            ->whereNull('ended_at')
            ->orderByDesc('stalled_since')
            ->first(['api_error_type', 'stalled_since']);
    }

    /**
     * § 8.2.1's `blocked_since` — the open attention request's `opened_at`, the SEAT clock, and
     * non-null ONLY when the seat is `blocked`.
     *
     * ⚠ THE GATE IS THE FIELD'S CONTENT, SO IT IS ENFORCED HERE RATHER THAN ASSUMED OF THE WRITER.
     * § 8.2.1 declares the member non-null only when `activity_state == "blocked"`, and
     * § 4.4 makes that exactly the condition *a request is open*. Those agree while one pass writes
     * both columns — which is what `StateRecompute` does — and a `blocked_since` read off
     * `open_attention_ref` alone would be a claim about a WAIT that outlives any pass ordering the
     * two apart. A stale one is not a cosmetic error: § 8.2.1 promoted this member precisely
     * because nothing else on the object dates the wait, so a desk has nothing to contradict it.
     * `stall()` above gates on its own state for the same reason and this is not a second
     * decision.
     *
     * ⚠ RAW, NOT WIRE-FORMATTED, like every other read here: the caller wraps with `Clock::wire()`
     * and the FINGERPRINT compares the stored value.
     *
     * @param  object  $state  a `seat_state` row
     */
    public static function blockedSince(object $state): ?string
    {
        if ($state->activity_state !== 'blocked') {
            return null;
        }

        return DB::table('attention_requests')
            ->where('id', $state->open_attention_ref)
            ->value('opened_at');
    }

    /**
     * § 8.2.1's `no_data_since` — `last_receipt_at`, and non-null ONLY when the link is `stale` or
     * `offline`. The condition is the whole content of the field: on a live seat it would be a claim
     * that data stopped when it did not. Raw, not wire-formatted, like `blockedSince()` above.
     *
     * @param  object  $state  a `seat_state` row
     */
    public static function noDataSince(object $state): ?string
    {
        return in_array($state->link_state, ['stale', 'offline'], true) ? $state->last_receipt_at : null;
    }

    /**
     * Every open dispatch call, newest first — the WHOLE set, uncapped.
     *
     * § 8.2.1 caps the rendered `subagents` array at 8 with `subagents_open` beside it; that cap is
     * a RENDERING rule and belongs to the renderer. The fingerprint carries the whole set, because
     * a change in the ninth subagent is still a change to the seat's state even when the wire
     * elides it.
     *
     * Each with its intern's `species` (card#13258, § 6.13) by a LEFT JOIN on `intern_species`'s primary key:
     * `null` exactly when the open dispatch row has no row there, which is that section's invariant broken, and
     * the wire says so rather than inventing a body. The species never moves while the call is open, so it rides
     * the delta that announces the intern and is never a delta of its own.
     *
     * @return Collection<int, object>
     */
    public static function openSubagents(int $seatRef): Collection
    {
        return DB::table('calls')
            ->leftJoin('intern_species', function ($join): void {
                $join->on('intern_species.seat_ref', '=', 'calls.seat_ref')->on('intern_species.call_id', '=', 'calls.call_id');
            })
            ->where('calls.seat_ref', $seatRef)
            ->whereNull('calls.closed_at')
            ->where('calls.is_dispatch', true)
            ->orderByDesc('calls.opened_at')
            ->get([
                'calls.call_id', 'calls.title', 'calls.subagent_type', 'calls.activity_state', 'calls.opened_at',
                'intern_species.species',
            ]);
    }
}
