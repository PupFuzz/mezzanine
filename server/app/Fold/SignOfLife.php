<?php

namespace App\Fold;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Which of a seat's helpers a wait for a person keeps on the floor (`docs/design/FLEET-STATE.md § 4.6`).
 *
 * Every instant compared is the seat's clock. A close the sweep made holds the server's, so its time is not read.
 */
final class SignOfLife
{
    /** Closes that do not say a command finished. A rebuild can hold one of these, or an open row, where the live row has another. */
    private const UNFINISHED = [...ServerClose::GUESSES, 'server_session_close'];

    /**
     * The seat's last ended wait, or null. A tie broken on `opened_at` in the `ORDER BY` would test every
     * resolved request of the seat.
     *
     * @return object{began: string, ended: string}|null
     */
    public static function lastWait(int $seatRef): ?object
    {
        return DB::selectOne(<<<'SQL'
            SELECT r.resolved_at AS ended,
                   (SELECT MIN(m.opened_at) FROM attention_requests m
                     WHERE m.seat_ref = r.seat_ref AND m.resolved_at = r.resolved_at) AS began
              FROM attention_requests r
             WHERE r.seat_ref = ? AND r.resolved_at IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM attention_requests o
                                WHERE o.seat_ref = r.seat_ref AND o.id <> r.id
                                  AND o.opened_at <= r.resolved_at
                                  AND (o.resolved_at IS NULL OR o.resolved_at > r.resolved_at))
             ORDER BY r.resolved_at DESC LIMIT 1
            SQL, [$seatRef]);
    }

    /**
     * A command started before `$lastWait` began does not count, however long it runs: a helper that died in it
     * would then be kept by every later wait.
     *
     * None is kept while the seat's reporting is off: neither the answer nor a helper's stop would be sent, so
     * the wait could not end. Read from the last heartbeat's flag, which a rebuild replays, and not from
     * `link_state`, which depends on the clock.
     *
     * @param  Collection<int, object>  $dispatches  `calls` rows, with `id`, `call_id` and `opened_at`
     * @param  object{began: string, ended: string}|null  $lastWait
     * @return Collection<int, int> the `calls.id` of each
     */
    public static function since(?object $lastWait, int $seatRef, Collection $dispatches): Collection
    {
        if (DB::table('seat_state')->where('seat_ref', $seatRef)->where('enabled', false)->exists()) {
            return collect();
        }

        if ($lastWait === null) {
            return $dispatches->pluck('id');
        }

        [$launched, $rest] = $dispatches->partition(fn (object $call): bool => $call->opened_at > $lastWait->ended);

        if ($rest->isEmpty()) {
            return $launched->pluck('id');
        }

        // Its own query: an `EXISTS` under the dispatches would read every call of the seat.
        $working = DB::table('calls')
            ->where('seat_ref', $seatRef)
            ->where('opened_at', '>', $lastWait->began)
            ->whereIn('parent_call_id', $rest->pluck('call_id'))
            ->where(fn (Builder $sign) => $sign
                ->where('opened_at', '>', $lastWait->ended)
                ->orWhereNull('closed_at')
                ->orWhereIn('close_source', self::UNFINISHED)
                ->orWhere('closed_at', '>', $lastWait->ended))
            ->distinct()->pluck('parent_call_id');

        return $launched->concat($rest->whereIn('call_id', $working))->pluck('id');
    }
}
