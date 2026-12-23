<?php

namespace App\Read;

use App\Fold\Badges;
use App\Fold\Clock;
use App\Fold\SeatFacts;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.2.1`'s seat-state object — "the object the snapshot repeats per
 * seat and the delta patches".
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠ THIS CLASS PUBLISHES STATE; IT DERIVES NONE. Every value below is either a column the fold
 * (card #7339) or the sweeper (card #7712) wrote, or the output of a primitive those cards own:
 *
 *   `derivation.fold_lag_ms`   `SeatFacts::foldLagMs()` — § 2.3's arithmetic has ONE home and
 *                              this is not it. Re-deriving `server_now − fold_cursor_received_at`
 *                              here would be a second copy of the instrument whose whole design
 *                              argument is that it must not be written by anything that can
 *                              freeze with the thing it measures.
 *   `badges` / `badges_since`  `Badges::render()` / `Badges::since()`.
 *   `action` / `step` /        `SeatFacts::action()` / `::step()` / `::longestOpenCall()` / `::session()` /
 *   `longest_open_call` /      `::apiErrorType()` / `::blockedSince()` / `::openSubagents()` —
 *   `session` /                the same reads the fold's own version-bearing FINGERPRINT is
 *   `api_error_type` /         built from, so the wire object and the thing that decides
 *   `blocked_since` /          whether to emit it cannot disagree.
 *   `subagents`
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE TEN BOOKKEEPING MEMBERS RIDE THE OBJECT AND ARE NEVER A REASON TO EMIT.
 *
 * § 6.5: "the ten RIDE THE OBJECT on every snapshot and every detail response and are simply
 * never a *reason* to emit". So this class serializes all of them —
 * `delivery.last_receipt_at`, `last_heartbeat_at`, `last_seq`, `clock_skew_ms`,
 * `spool_lag_events`, `oldest_unsent_age_s`, `reporter.uptime_s`, `derivation.computed_at`,
 * `derivation.cursor_event_id`, `derivation.fold_lag_ms` — and `App\Feed\SeatDelta` is where the
 * subtraction that excludes them from the emit decision lives, reading
 * `SeatFacts::versionBearing()` for it rather than re-listing them.
 *
 * ⚠ `activity`, `delivery`, `reporter` and `derivation` are declared **never null** by § 8.2.1,
 * "with nullable members", and the section says why in terms: § 8.3.1's patch "is a shallow
 * merge that replaces a nested object whole, so an implementer must know whether an unpopulated
 * `activity` is `null` or an object of nulls; it is the second". `action`, `longest_open_call`,
 * `step`, `task`, `context`, `session` and `retired` ARE nullable objects. The asymmetry is § 8.2.1's,
 * not a convenience.
 */
final class SeatObject
{
    /** § 8.2.1: "**0…8 elements**, newest first; `subagents_open` carries the true count". */
    public const SUBAGENT_CAP = 8;

    /**
     * @param  object  $seat  a `seats` row joined to its `installs` row (`install_id`, `seat_id`)
     * @param  object  $state  that seat's `seat_state` row
     * @return array<string, mixed>
     */
    public static function build(object $seat, object $state, int $nowMs): array
    {
        $seatRef = (int) $state->seat_ref;
        $action = SeatFacts::action($state);
        $longest = SeatFacts::longestOpenCall($state);
        $session = SeatFacts::session($state);
        $subagents = SeatFacts::openSubagents($seatRef);
        // § 8.2.1's `idle_nudge_after_s` (card#9418): the horizon this seat resolves to. The contract
        // recorded on the card makes it the RESOLVED per-seat value: a per-seat override where one
        // exists, else the install default, resolved on this side — this install has no per-seat
        // override, so every seat resolves to the configured install value (null when unset or malformed —
        // `IdleHorizon`). CONFIGURATION, not state, so it is read
        // here and never fingerprinted: § 6.5 names why it rides no delta.
        $idleNudgeAfterS = IdleHorizon::seconds();

        return [
            'install_id' => (string) $seat->install_id,
            'seat_id' => (string) $seat->seat_id,
            // card#12443 (§ 6.13): the species this seat was allocated at its creation and keeps for life. An
            // object, so a second server-allocated appearance fact is a member and not a rename.
            'character' => ['species' => (string) $seat->species],
            'state_version' => (int) $state->state_version,
            'render_state' => (string) $state->render_state,
            'link_state' => (string) $state->link_state,
            'activity_state' => (string) $state->activity_state,
            'unknown_reason' => $state->unknown_reason,
            'api_error_type' => SeatFacts::apiErrorType($seatRef, (string) $state->activity_state),
            'blocked_since' => Clock::wire(SeatFacts::blockedSince($state)),
            // card#9418: the server-clock instant the fold entered `idle`, null on every other
            // state — written on the edge by `StateRecompute`, published here as stored.
            'idle_since' => Clock::wire($state->idle_since),
            // ⛔ ABSENT, NOT NULL, WHEN NO HORIZON IS DECLARED (card#9418): a consumer tells a declared
            // horizon from an undeclared one by the key's presence, so no default is ever emitted.
            // Snapshot and detail only — § 6.5 keeps it out of the delta.
            ...($idleNudgeAfterS === null ? [] : ['idle_nudge_after_s' => $idleNudgeAfterS]),

            'action' => $action === null ? null : [
                'call_id' => (string) $action->call_id,
                'tool_name' => (string) $action->tool_name,
                'descriptor' => $action->descriptor,
                'started_at' => Clock::wire($action->opened_at),
                'started_received_at' => Clock::wire($action->opened_received_at),
                'agent_scope' => $action->agent_scope,
                'parent_call_id' => $action->parent_call_id,
            ],
            // card#12113: the OLDEST open call, beside `action` (the newest) — the dispatch an
            // intern's call replaces as `action` while it stays open (§ 10 E3). `StateRecompute`
            // picks it; this publishes the picked row.
            'longest_open_call' => $longest === null ? null : [
                'call_id' => (string) $longest->call_id,
                'tool_name' => (string) $longest->tool_name,
                'started_received_at' => Clock::wire($longest->opened_received_at),
            ],
            // § 4.11: what the main agent's latest command is or was. Read whole from `SeatFacts`, which
            // owns the member's shape for this object and for the fingerprint alike.
            'step' => SeatFacts::step($state),
            'open_calls' => (int) $state->open_calls,
            'open_turn' => (bool) $state->open_turn,

            'subagents' => $subagents->take(self::SUBAGENT_CAP)->map(fn ($c) => [
                'call_id' => (string) $c->call_id,
                'title' => $c->title,
                'subagent_type' => $c->subagent_type,
                // card#12451: the reporter's word on the intern (D1 § 6.15), `working` from the open,
                // so a reporter that never sends `subagent.activity` yields `working` for the life of
                // the dispatch — never null (§ 8.2.1).
                'activity_state' => (string) $c->activity_state,
                'started_at' => Clock::wire($c->opened_at),
                // card#13258: the intern's character (§ 6.13), `null` when its `intern_species` row is missing.
                'species' => $c->species,
            ])->values()->all(),
            'subagents_open' => $subagents->count(),

            'task' => $state->task_title === null ? null : [
                'title' => (string) $state->task_title,
                'source' => (string) $state->task_source,
                'ref' => $state->task_ref,
                'as_of' => Clock::wire($state->task_as_of),
                'degraded' => (bool) $state->task_degraded,
            ],

            // § 8.2.1: "`null` until the first `context.sample`". The discriminator is the
            // SAMPLED-AT column rather than `used_pct`, because a genuine 0.0 % sample is a
            // value and `null` must mean "never sampled" — the same clean-zero distinction
            // § 8.2.4 makes for `counters`.
            'context' => $state->context_sampled_at === null ? null : [
                'used_pct' => (float) $state->context_used_pct,
                'used_tokens' => $state->context_used_tokens === null ? null : (int) $state->context_used_tokens,
                'total_tokens' => $state->context_total_tokens === null ? null : (int) $state->context_total_tokens,
                'source' => (string) $state->context_source,
                'sampled_at' => Clock::wire($state->context_sampled_at),
                'sampled_received_at' => Clock::wire($state->context_sampled_received_at),
            ],

            'model_label' => $state->model_label,

            'session' => $session === null ? null : [
                'session_id' => (string) $session->session_id,
                'started_at' => Clock::wire($session->started_at),
                'source' => $session->start_source,
                'project_label' => $session->project_label,
                'harness_label' => $session->harness_label,
            ],

            'activity' => [
                'last_event_time' => Clock::wire($state->last_activity_event_time),
                'last_received_at' => Clock::wire($state->last_activity_received_at),
                'last_kind' => $state->last_activity_kind,
            ],

            'delivery' => [
                'last_receipt_at' => Clock::wire($state->last_receipt_at),
                'last_heartbeat_at' => Clock::wire($state->last_heartbeat_received_at),
                // § 8.2.1: non-null ONLY when `link_state ∈ {stale, offline}`, and then equal to
                // `last_receipt_at`. The condition is the whole content of the field — a
                // `no_data_since` on a live seat would be a claim that data stopped when it did
                // not.
                'no_data_since' => in_array($state->link_state, ['stale', 'offline'], true)
                    ? Clock::wire($state->last_receipt_at)
                    : null,
                'clock_skew_ms' => $state->clock_skew_ms === null ? null : (int) $state->clock_skew_ms,
                'spool_lag_events' => $state->spool_lag_events === null ? null : (int) $state->spool_lag_events,
                'oldest_unsent_age_s' => $state->oldest_unsent_age_s === null ? null : (int) $state->oldest_unsent_age_s,
                'seq_epoch' => $state->last_event_seq_epoch,
                'last_seq' => $state->last_event_seq === null ? null : (int) $state->last_event_seq,
            ],

            'badges' => Badges::render($state),
            'badges_since' => Clock::wire(Badges::since($state)),
            'enabled' => $state->enabled === null ? null : (bool) $state->enabled,
            // card#12239: the seat's DECLARED roundtable name and its check, verbatim (§ 8.2.1) — the
            // declaration a FLEET-scope coordination object joins through (§ 8.3.3 rule 1's fleet arm).
            'roundtable_agent_name' => $state->roundtable_agent_name,
            'roundtable_agent_name_check' => $state->roundtable_agent_name_check,
            // § 8.2.1: the seat's DECLARATION and its check's outcome, carried VERBATIM — this plane
            // performs no check of its own and re-derives neither. Both are null before the first
            // heartbeat; the name is also null on a seat that declares none, and the check is what
            // tells those two apart (`undeclared` against `null`).
            'protocol_agent_name' => $state->protocol_agent_name,
            'protocol_agent_name_check' => $state->protocol_agent_name_check,
            // card#11144: the roster entry's role the reporter relayed beside the name (D1 § 3.1),
            // verbatim; this plane interprets no role. Null before the first heartbeat and whenever
            // the reporter relays none.
            'protocol_agent_role' => $state->protocol_agent_role,

            'reporter' => [
                'version' => $state->reporter_version,
                'platform' => $state->reporter_platform,
                'uptime_s' => $state->reporter_uptime_s === null ? null : (int) $state->reporter_uptime_s,
                // § 8.2.1 bounds this 0…8 and is explicit that the key set is OPEN AT THE INGEST
                // (D1 § 6.14), so a conforming reporter may send 7 or 8 names. It is never null:
                // "0…8, the failing check names", and an absent array and an empty one are the
                // same wire shape to a consumer while meaning different things.
                'selftest_failed' => json_decode((string) ($state->selftest_failed ?? 'null'), true) ?: [],
            ],

            'retired' => $seat->retired_at === null ? null : [
                'at' => Clock::wire($seat->retired_at),
                'by' => (string) $seat->retired_by,
                'reason' => (string) $seat->retired_reason,
            ],

            'derivation' => [
                'computed_at' => Clock::wire($state->state_computed_at),
                'fold_lag_ms' => SeatFacts::foldLagMs($state, $nowMs),
                'cursor_event_id' => (int) $state->fold_cursor_event_id,
            ],
        ];
    }

    /**
     * The one seat, joined and built — the shape both the delta and the drill-down need.
     *
     * @return array<string, mixed>|null null when the seat row is gone (never for a retired seat:
     *                                   § 4.10's disappearance is a READ FILTER and this is not
     *                                   it — this read is how the retirement's own delta and
     *                                   `seat.retired` still carry the seat they announce)
     */
    public static function forSeatRef(int $seatRef, int $nowMs): ?array
    {
        $seat = SeatIdentity::byRef($seatRef);

        $state = DB::table('seat_state')->where('seat_ref', $seatRef)->first();

        return $seat === null || $state === null ? null : self::build($seat, $state, $nowMs);
    }
}
