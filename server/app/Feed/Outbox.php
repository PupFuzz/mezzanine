<?php

namespace App\Feed;

use App\Fold\Clock;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 6.4`'s `feed_outbox`, written and read in ONE place.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE WRITE RULE: IDS COMMIT IN ID ORDER, BECAUSE EVERY WRITER TAKES THE GATE BEFORE ITS INSERT (§ 8.3).
 *
 * `feed_outbox.id` is assigned at INSERT and becomes visible at COMMIT. Left alone, two writers can
 * commit in the opposite order to their ids, and a stream whose cursor has moved to the higher id never
 * delivers the lower one. So `transaction()` locks one row, `GATE` in `plane_state`, immediately before
 * its INSERT, and holds it until the COMMIT releases it. A writer is assigned its ids only after the
 * previous holder committed or rolled back, so every id below a committed id is itself committed or will
 * never appear — which is what lets the reads (`App\Feed\VisiblePrefix`) be plain range reads.
 *
 * THE GATE IS THE LAST LOCK A WRITER TAKES, AND THE INSERT IS ITS LAST STATEMENT. A writer ENQUEUES a
 * message wherever in its transaction it learns of it, and `transaction()` takes the gate and inserts
 * every enqueued row, in enqueue order, in ONE statement immediately before the COMMIT. So the gate is
 * held for two round trips however long the transaction was, and its holder needs nothing a waiter
 * holds, which is why it cannot deadlock. A transaction that enqueued nothing does not take it.
 * `enqueue()` outside `transaction()` is refused loudly — a message with no transaction to end is one no
 * rule above can place.
 *
 * WHAT THIS BUYS BEYOND THE CURSOR. A delta and the state it announces commit together or not at
 * all (§ 8.3: "a property the broadcast-after-commit shape of the previous transport could not
 * offer"): a rolled-back transaction leaves no row, and a failed INSERT — an 8 KiB `CHECK` breach
 * included — rolls back the state change with it.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE READ SIDE: the two statements § 8.3's handler runs — `visiblePrefixHead()` at connect and
 * `after()` on each tick. Both are `App\Feed\VisiblePrefix`'s.
 */
final class Outbox
{
    /**
     * The `plane_state` row every publishing transaction locks. A migration inserts it; nothing reads its
     * `at`, and nothing updates or deletes it.
     */
    public const GATE = 'feed_outbox_gate';

    /** @var list<array{t: string, install_id: ?string, message: string}> */
    private static array $pending = [];

    private static int $depth = 0;

    /**
     * Run `$work` in one database transaction whose LAST statement inserts every message enqueued
     * inside it. Nested calls join the outermost one (a savepoint for the writes, one flush at the
     * outer end); a nested call that throws discards what it enqueued.
     *
     * `$attempts` is `DB::transaction()`'s own: the outermost call re-runs `$work` from a clean
     * rollback when it throws a concurrency error (`1020`/`1205`/`1213`), up to that many times in
     * all (card#9466). A NESTED call takes no `$attempts`, because Laravel never retries below the
     * outermost transaction: at depth > 1 it rethrows a concurrency error at once as a
     * `DeadlockException` (`ManagesTransactions::handleTransactionException()`), so a count passed
     * there could only be silently inert.
     *
     * @template T
     *
     * @param  callable(): T  $work
     * @return T
     */
    public static function transaction(callable $work, int $attempts = 1): mixed
    {
        if (self::$depth > 0) {
            $mark = count(self::$pending);
            self::$depth++;

            try {
                return DB::transaction($work);
            } catch (\Throwable $e) {
                array_splice(self::$pending, $mark);

                throw $e;
            } finally {
                self::$depth--;
            }
        }

        self::$depth = 1;

        try {
            return DB::transaction(function () use ($work) {
                // ⛔ RESET ON EVERY ATTEMPT, NOT ONCE BEFORE THEM — card#9466. `DB::transaction()`
                // runs THIS closure once per attempt, and an attempt that enqueued a message before
                // it hit a concurrency error leaves that message here while its rows roll back. The
                // next attempt would then insert it a second time beside its own. The one retrying
                // caller reaches it: `SeatRetirement::retire()`'s recompute enqueues the seat's
                // delta (`StateRecompute::settle()` → `Publisher::seatDelta()`) before the
                // statements that follow it in the same attempt can still fail.
                self::$pending = [];

                $result = $work();

                if (self::$pending !== []) {
                    self::takeGate();

                    // Stamped at the INSERT, not when the message was enqueued: § 6.7's purge measures
                    // a row's retention from it.
                    $createdAt = Clock::sql(now());

                    DB::table('feed_outbox')->insert(array_map(
                        fn (array $row) => ['created_at' => $createdAt] + $row,
                        self::$pending,
                    ));
                }

                return $result;
            }, $attempts);
        } finally {
            self::$depth = 0;
            self::$pending = [];
        }
    }

    /**
     * Lock the gate row until this transaction ends.
     *
     * ⛔ A MISSING ROW THROWS. A locking read of an absent row makes no writer wait for another, so a store
     * restored without it would run with the commit order unprotected and nothing showing it. The throw
     * rolls the transaction back: the state change is not written without the message that announces it.
     */
    private static function takeGate(): void
    {
        $held = DB::selectOne('SELECT name FROM plane_state WHERE name = ? FOR UPDATE', [self::GATE]);

        if ($held === null) {
            throw new \LogicException(sprintf(
                "the plane_state row '%s' is missing, so feed_outbox writers cannot commit in id order "
                .'(docs/design/FLEET-STATE.md § 8.3). The migration that creates it has not run on this store, '
                .'or the row was lost from it: restore the row.',
                self::GATE,
            ));
        }
    }

    /** Serialize `$message` ONCE (§ 6.4) and queue it for the enclosing `transaction()`'s last statement. */
    public static function enqueue(FeedMessage $message): void
    {
        if (self::$depth === 0) {
            throw new \LogicException(sprintf(
                'a %s message was enqueued outside Outbox::transaction(). docs/design/FLEET-STATE.md '
                .'§ 8.3 puts every outbox row as the LAST statement before its writer\'s COMMIT, and a '
                .'message with no transaction around it has no commit to precede.',
                $message->type(),
            ));
        }

        self::$pending[] = [
            't' => $message->type(),
            'install_id' => $message->installId(),
            'message' => json_encode($message->envelope(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ];
    }

    /** § 8.3's connect read: the highest committed id. A stream starts here and never below it. */
    public static function visiblePrefixHead(): int
    {
        return VisiblePrefix::boundary();
    }

    /**
     * § 8.3's tick read: every committed row past `$cursor`, in `id` order.
     *
     * @return Collection<int, object{id: int, t: string, install_id: ?string, message: string}>
     */
    public static function after(int $cursor): Collection
    {
        return VisiblePrefix::after($cursor);
    }
}
