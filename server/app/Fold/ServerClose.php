<?php

namespace App\Fold;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The one write-site for a call the SERVER closes, with no `tool.end` behind it: the session's end
 * (`Projector::sessionEnd()`), the orphan ceiling and offline quiescence (`Sweep`).
 *
 * The call's `applied_*` triple is left alone: it orders the seat's own events, and this close is an
 * inference the seat's late `tool.end` may still override (D1 § 12.5).
 *
 * It writes the ledger rows and nothing else. Each caller records its own counters and the
 * `call_closed_by_wire` predicate.
 */
final class ServerClose
{
    /**
     * @param  Collection<int, int>  $ids  `calls.id` of the open calls to close
     * @param  string  $closedAt  the seat's clock where an event closed the call, the server's where
     *                            only time did
     * @param  string  $receivedAt  the server's clock, always
     */
    public static function calls(
        Collection $ids,
        string $closedAt,
        string $receivedAt,
        string $abortReason,
        string $closeSource,
    ): void {
        DB::table('calls')->whereIn('id', $ids)->update([
            'closed_at' => $closedAt,
            'closed_received_at' => $receivedAt,
            'outcome' => 'aborted',
            'abort_reason' => $abortReason,
            'close_source' => $closeSource,
        ]);
    }
}
