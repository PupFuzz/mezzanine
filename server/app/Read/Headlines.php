<?php

namespace App\Read;

use App\Fold\Clock;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.2.5`'s answer: what the building did over the trailing 24 hours.
 *
 * It is a query over two tables the fold already keeps (§ 6.4), each on the index of the column it ranges over, and it
 * stores nothing. A retired seat's rows are left out, as every read surface leaves the seat out (§ 4.10).
 *
 * `seat_state_transitions` is a record of what the fold did and when, and a rebuild (§ 6.6) adds a row, at the instant it
 * runs, for every turn it replays. So a turn is known by the event that ended it and dated by that event's receipt; a row
 * with no event, one the sweeper wrote, is dated by its own `at`.
 */
final class Headlines
{
    public const WINDOW_HOURS = 24;

    /** The resolutions that are a person's answer; every other member of the column is a request that ended without one. */
    public const ANSWERED = ['granted', 'denied', 'human_input'];

    /** @return array{window_hours: int, turns_finished: array<string, mixed>, requests_answered: array<string, mixed>} */
    public static function build(int $nowMs): array
    {
        $since = Clock::fromMs($nowMs - self::WINDOW_HOURS * 3_600_000);

        // The seat with the most first; of two alike, the lower `seat_id`, which is the lobby's own tie-break.
        $turns = RetirementFilter::renderable(
            DB::table('seat_state_transitions')->join('seats', 'seats.id', '=', 'seat_state_transitions.seat_ref')
                ->leftJoin('events', 'events.id', '=', 'seat_state_transitions.cause_event_ref'),
        )
            // A row is never older than the event behind it, so this leaves out no turn and keeps the read to the index's range.
            ->where('seat_state_transitions.at', '>=', $since)
            ->where(fn (Builder $q) => $q->whereNull('cause_event_ref')->orWhere('events.received_at', '>=', $since))
            ->where('from_render_state', 'working')
            ->where('to_render_state', 'idle')
            ->groupBy('seats.id', 'seats.seat_id')
            ->orderByDesc('turns')
            ->orderBy('seats.seat_id')
            ->get(['seats.seat_id', DB::raw('COUNT(DISTINCT cause_event_ref) + COUNT(IF(cause_event_ref IS NULL, 1, NULL)) AS turns')]);

        $most = $turns->first();

        $answered = RetirementFilter::renderable(
            DB::table('attention_requests')->join('seats', 'seats.id', '=', 'attention_requests.seat_ref'),
        )
            ->where('resolved_at', '>=', $since)
            ->whereIn('resolution', self::ANSWERED)
            ->first([DB::raw('COUNT(*) AS total'), DB::raw('MAX(waited_ms) AS longest_open_ms')]);

        return [
            'window_hours' => self::WINDOW_HOURS,
            'turns_finished' => [
                'total' => (int) $turns->sum('turns'),
                'most' => $most === null ? null : ['seat_id' => (string) $most->seat_id, 'turns' => (int) $most->turns],
            ],
            'requests_answered' => [
                'total' => (int) $answered->total,
                'longest_open_ms' => $answered->longest_open_ms === null ? null : (int) $answered->longest_open_ms,
            ],
        ];
    }
}
