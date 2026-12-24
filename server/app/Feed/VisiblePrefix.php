<?php

namespace App\Feed;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.3`'s outbox read as a VISIBLE PREFIX. Every read of `feed_outbox` that a
 * stream's cursor moves on goes through here: the connect read (`boundary()`, behind
 * `Outbox::visiblePrefixHead()`) and the tick read (`after()`, behind `Outbox::after()`).
 *
 * THE COMMITTED ROWS ARE THE PREFIX. Every writer holds `Outbox::GATE` from before its ids are assigned
 * until its COMMIT, so in any snapshot every id below a committed id is committed too, or was rolled back
 * or purged and will never appear. A cursor that moves to the highest id it read therefore passes no row
 * that is still to become visible, and a row is readable the moment it commits.
 *
 * NO CLOCK IS IN THE ARGUMENT, so `created_at` is in neither read. A row whose stamp is out of order with
 * its id, or ahead of this process's clock, is read like any other.
 *
 * The property is the writers', and nothing here can check it: a row inserted outside
 * `Outbox::transaction()` takes no gate. `EveryOutboxWriterTakesTheGateTest` holds this application's
 * code to the one insert site; a program outside it that writes this table is beyond that test.
 */
final class VisiblePrefix
{
    /** § 8.3's connect read: the highest committed id — a stream's starting cursor, 0 on an empty outbox. */
    public static function boundary(): int
    {
        return (int) DB::table('feed_outbox')->max('id');
    }

    /**
     * § 8.3's tick read: every committed row past `$cursor`, in `id` order.
     *
     * @return Collection<int, object{id: int, t: string, install_id: ?string, message: string}>
     */
    public static function after(int $cursor): Collection
    {
        return DB::table('feed_outbox')->where('id', '>', $cursor)->orderBy('id')
            ->get(['id', 't', 'install_id', 'message']);
    }
}
