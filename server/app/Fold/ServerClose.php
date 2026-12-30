<?php

namespace App\Fold;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The one write-site for a call the SERVER closes, with no `tool.end` behind it, for undoing such a close, and
 * for putting one off while the seat waits for a person. Each caller of `calls()` records its own counters and
 * the `call_closed_by_wire` predicate.
 *
 * The call's `applied_*` triple is left alone: it orders the seat's own events, and this close is an
 * inference the seat's late `tool.end` may still override (D1 § 12.5).
 */
final class ServerClose
{
    /**
     * The `close_source` of each close the server makes with nothing from the seat behind it. A helper's next
     * command undoes one. `server_session_close` is not here: it follows a `session.end` the seat sent.
     * `SignOfLife` has a list of its own, for a helper's commands.
     */
    public const GUESSES = ['server_orphan', 'server_offline'];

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

    /**
     * Give helpers a new ceiling that no command of theirs earned: the sweep's hold while the seat waits for a
     * person, and the fold's fresh hour when that wait ends. The floor has a helper until its ceiling, and the
     * Stats read it as that, so a hold moves it and does not only skip the close.
     *
     * No client reads the column, so this moves no member of the seat object and sends no delta.
     *
     * @param  Collection<int, int>  $ids  `calls.id` of the dispatch calls
     */
    public static function putOff(Collection $ids, string $orphanDueAt): void
    {
        DB::table('calls')->whereIn('id', $ids)->update(['orphan_due_at' => $orphanDueAt]);
    }

    /** Put back what `calls()` wrote, so the row is an open call again, with a ceiling of its own. */
    public static function reopen(int $id, string $orphanDueAt): void
    {
        DB::table('calls')->where('id', $id)->update([
            'closed_at' => null,
            'closed_received_at' => null,
            'outcome' => null,
            'abort_reason' => null,
            'close_source' => 'post_tool_use',   // the column's default, which an open row holds
            'orphan_due_at' => $orphanDueAt,
        ]);
    }
}
