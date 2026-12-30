<?php

namespace App\Fold;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Which of a seat's helpers a wait for a person keeps on the floor: those with a sign of life since the seat's
 * last wait (`docs/design/FLEET-STATE.md § 4.6`). Nothing the server receives says which helper asked, so the
 * rule is the seat's. The sweep's hold and the fold's fresh hour at a wait's end both ask here.
 *
 * Every instant compared is the seat's clock. A close the sweep made holds the server's, so this reads whose
 * close it is and never its time.
 */
final class SignOfLife
{
    /**
     * The `close_source` of each close that does not say a command finished. A replay runs no sweep, so there a
     * command is open, or closed by its session's end, where the live row has one of `ServerClose::GUESSES`:
     * all of them read alike, and a rebuild picks the helpers the live fold picked (§ 6.6). It is not
     * `GUESSES`, which decides which helper a command brings back.
     */
    private const UNFINISHED = ['server_orphan', 'server_offline', 'server_session_close'];

    /**
     * When the seat's last wait began and ended, or null when it has had none. A wait is the seat's: it ends at
     * a resolution that leaves no other request of the seat open.
     *
     * Asked while a request is open, so the wait in progress is not the answer. It reads newest first and stops
     * at the first that qualifies; breaking a tie on `opened_at` in the `ORDER BY` instead would test every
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
     * Of `$dispatches`, the helpers launched after `$lastWait` ended, or that started a command after it ended,
     * or that had one at work when it ended: started after it began, and not closed by the seat by its end.
     *
     * A command started before the wait began does not count, however long it runs: a helper that died in it
     * would then be kept by every later wait.
     *
     * @param  Collection<int, object>  $dispatches  `calls` rows, with `id`, `call_id` and `opened_at`
     * @param  object{began: string, ended: string}|null  $lastWait
     * @return Collection<int, int> the `calls.id` of each
     */
    public static function since(?object $lastWait, int $seatRef, Collection $dispatches): Collection
    {
        // A seat's first wait keeps every helper: nothing is later than null in SQL.
        if ($lastWait === null) {
            return $dispatches->pluck('id');
        }

        [$launched, $rest] = $dispatches->partition(fn (object $call): bool => $call->opened_at > $lastWait->ended);

        if ($rest->isEmpty()) {
            return $launched->pluck('id');
        }

        // Its own query, not an `EXISTS` under the dispatches: that one reads every call of the seat, and this
        // one reads those started since the wait began (`ix_step`).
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
