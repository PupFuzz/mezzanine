<?php

namespace Tests\Feature\Fleet;

use App\Fleet\SeatRetirement;
use App\Fleet\SeatRetirementOutcome;
use App\Fleet\SeatTokenIssued;
use App\Fleet\SeatTokenRevocation;
use App\Fleet\SeatTokens;
use Illuminate\Database\Connection;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Fold\CommittedSeatTestCase;
use Tests\Support\ChildProcessEnv;

/**
 * Re-issuing a seat's token while the same seat is being retired does not deadlock — card#12461,
 * `App\Fleet\SeatLock`'s order (`seat_state` row, then `seats` row, then the seat's `ingest_tokens` rows).
 * The first test and the interleaving below are that race; the others race the retirement's revocation of
 * the seat's tokens against an issue, a revocation and a post's `last_used_at` stamp.
 *
 * ⛔ TWO REAL TRANSACTIONS IN FLIGHT AT ONCE, SO ONE OF THEM RUNS IN ANOTHER PROCESS. A deadlock needs
 * each transaction blocked on a lock the other holds, and a statement that blocks on this test's own
 * thread blocks the thread: it times out (`1205`) and never closes a cycle. So the retirement runs here,
 * on the rig's `WRITER_2`, and the re-issue runs as the operator runs it — `php artisan
 * mezzanine:ingest-token:issue` — in a child process on the same store.
 *
 * THE INTERLEAVING, at `SeatRetirement::$afterBefore` (the retirement holds the seat's `seat_state`
 * row and has not yet written `seats`): the child is started and the test waits until the store shows a
 * transaction in `LOCK WAIT`, i.e. until the re-issue is blocked on the retirement. Then the retirement
 * goes on to its `UPDATE seats`.
 *   · Re-issue taking `seats` before `seat_state` (dev before card#12461): it is blocked on `seat_state`
 *     HOLDING the `seats` row, so the retirement's UPDATE closes the cycle and the engine kills one side
 *     with `1213` — the retirement (which then retries) or the re-issue (which fails the command).
 *   · Re-issue taking `seat_state` first: it is blocked holding nothing the retirement needs; the
 *     retirement commits on its first attempt, and the re-issue then reads the seat retired and is
 *     refused — the documented answer for a retired seat, with no token written.
 *
 * The outcome is read three ways, each of which the deadlock moves: the engine's own `Innodb_deadlocks`
 * counter (a server-global; the suite runs one test at a time), the retirement's attempt count, and the
 * child's exit and the seat's token rows.
 */
class SeatTokenReissueRetirementLockOrderTest extends CommittedSeatTestCase
{
    /** How long the child may take to reach its lock wait, and then to finish — a wedge fails, never hangs. */
    private const BOUND_S = 30;

    protected function install(): string
    {
        return 'reissue-retire-order';
    }

    public function test_a_re_issue_racing_a_retirement_of_the_same_seat_does_not_deadlock(): void
    {
        $deadlocksBefore = $this->deadlocks();
        $attempts = 0;
        $child = null;

        SeatRetirement::$beforeRetire = function () use (&$attempts) {
            $attempts++;
        };

        SeatRetirement::$afterBefore = function () use (&$child) {
            if ($child === null) {
                $child = $this->startReissue();
                $this->awaitLockWait($child);
            }
        };

        $outcome = $this->on(self::WRITER_2, fn () => app(SeatRetirement::class)->retire(
            $this->seat(), 'operator@example.com', 'lock order',
        ));

        $this->assertNotNull($child, 'the seam after $before never ran, so nothing raced the retirement');
        [$exit, $stderr] = $this->finish($child);

        $deadlocks = $this->deadlocks() - $deadlocksBefore;

        $this->assertSame(0, $deadlocks, sprintf(
            'the store detected %d deadlock(s) between the re-issue and the retirement; retirement attempts: %d, '
            .'re-issue exit: %d, re-issue stderr: %s',
            $deadlocks, $attempts, $exit, $stderr === '' ? '(empty)' : $stderr,
        ));
        $this->assertSame(1, $attempts, 'the retirement needed a second attempt — its first met a concurrency error');
        $this->assertSame(SeatRetirementOutcome::RETIRED, $outcome->outcome);
        $this->assertSame(1, $exit, 'the re-issue did not end in the command\'s refusal (FAILURE) for a retired seat');
        $this->assertSame(1, DB::connection(self::FIXTURE)->table('ingest_tokens')->where('seat_ref', $this->seatRef)->count(),
            'a token was written for a seat retired before the re-issue read it');
    }

    /**
     * The re-issue holds the seat's rows when the retirement starts: the retirement waits for it, then revokes
     * the token it wrote.
     */
    public function test_a_token_issued_while_the_retirement_waits_is_revoked_by_it(): void
    {
        $deadlocksBefore = $this->deadlocks();
        $issuer = DB::connection(self::WRITER_1);
        $issuer->beginTransaction();

        try {
            $issued = $this->on(self::WRITER_1, fn () => SeatTokens::issue($this->seat(), 'suite'));
            $this->assertInstanceOf(SeatTokenIssued::class, $issued);

            $child = $this->startRetirement();
            $this->awaitLockWait($child);
            $issuer->commit();
        } finally {
            $this->release($issuer);
        }

        [$exit, $stderr] = $this->finish($child);

        $this->assertSame(0, $exit, "the retirement did not succeed: $stderr");
        $this->assertSame(0, $this->deadlocks() - $deadlocksBefore);
        $this->assertSame(['operator', 'operator'], $this->revokedBy());
    }

    /**
     * The retirement holds the seat when a revocation of its token starts: the revocation waits for the seat
     * holding nothing the retirement needs, then finds the token revoked. One that locked the token's row first
     * would hold it while the foreign key check on its write waited for the seat, and the retirement's own
     * revocation would close the cycle.
     */
    public function test_a_revocation_that_starts_under_the_retirement_does_not_deadlock(): void
    {
        $deadlocksBefore = $this->deadlocks();
        $attempts = 0;
        $child = null;

        SeatRetirement::$beforeRetire = function () use (&$attempts) {
            $attempts++;
        };

        SeatRetirement::$afterBefore = function () use (&$child) {
            if ($child === null) {
                $child = $this->startCommand('mezzanine:ingest-token:revoke', $this->token()->prefix, '--by=late');
                $this->awaitLockWait($child);
            }
        };

        $outcome = $this->on(self::WRITER_2, fn () => app(SeatRetirement::class)->retire(
            $this->seat(), 'operator', 'lock order',
        ));

        $this->assertNotNull($child, 'the seam after $before never ran, so nothing raced the retirement');
        [$exit, $stderr] = $this->finish($child);

        $this->assertSame(0, $this->deadlocks() - $deadlocksBefore, 'the revocation and the retirement deadlocked');
        $this->assertSame(1, $attempts, 'the retirement needed a second attempt — its first met a concurrency error');
        $this->assertSame(SeatRetirementOutcome::RETIRED, $outcome->outcome);
        $this->assertSame(0, $exit, "the revocation did not succeed: $stderr");
        $this->assertSame(['operator'], $this->revokedBy());
    }

    /** The other way round: the revocation is in flight when the retirement starts, and its record stands. */
    public function test_a_retirement_that_starts_under_a_revocation_keeps_the_revocations_author(): void
    {
        $deadlocksBefore = $this->deadlocks();
        $revoker = DB::connection(self::WRITER_1);
        $revoker->beginTransaction();

        try {
            $this->on(self::WRITER_1, fn () => SeatTokens::revoke($this->token()->prefix, 'first'));

            $child = $this->startRetirement();
            $this->awaitLockWait($child);
            $revoker->commit();
        } finally {
            $this->release($revoker);
        }

        [$exit, $stderr] = $this->finish($child);

        $this->assertSame(0, $exit, "the retirement did not succeed: $stderr");
        $this->assertSame(0, $this->deadlocks() - $deadlocksBefore, 'the revocation and the retirement deadlocked');
        $this->assertSame(['first'], $this->revokedBy());
    }

    /**
     * A fold window, an ingest write or a rebuild holds the seat's `seat_state` row, a rebuild for its whole
     * replay. A leaked token is revoked meanwhile: the revocation needs the `seats` row alone.
     */
    public function test_a_revocation_does_not_wait_for_a_writer_holding_the_seats_state(): void
    {
        $holder = DB::connection(self::WRITER_1);
        $holder->beginTransaction();

        try {
            $held = $holder->table('seat_state')->where('seat_ref', $this->seatRef)->lockForUpdate()->value('seat_ref');
            $this->assertSame($this->seatRef, (int) $held, 'the seat_state row is not held, so nothing could block');

            DB::connection(self::WRITER_2)->statement('SET SESSION innodb_lock_wait_timeout = 1');
            $result = $this->on(self::WRITER_2, fn () => SeatTokens::revoke($this->token()->prefix, 'urgent'));

            $this->assertSame(SeatTokenRevocation::REVOKED, $result->outcome);
            $this->assertSame(['urgent'], $this->revokedBy());
        } finally {
            $this->release($holder);
        }
    }

    /**
     * The ingest stamps `last_used_at` on the token's row outside any transaction, so a post can commit that
     * write between the retirement's first read and its revocation. The retirement still revokes the token.
     */
    public function test_a_post_that_stamps_the_token_under_the_retirement_does_not_save_it(): void
    {
        $stamped = false;

        SeatRetirement::$afterBefore = function () use (&$stamped) {
            if (! $stamped) {
                $stamped = DB::connection(self::WRITER_1)->table('ingest_tokens')
                    ->where('id', $this->token()->id)->update(['last_used_at' => '2026-08-26 11:59:59.000']) === 1;
            }
        };

        $outcome = $this->on(self::WRITER_2, fn () => app(SeatRetirement::class)->retire(
            $this->seat(), 'operator', 'lock order',
        ));

        $this->assertTrue($stamped, 'nothing was written to the token under the retirement');
        $this->assertSame(SeatRetirementOutcome::RETIRED, $outcome->outcome);
        $this->assertSame(['operator'], $this->revokedBy());
    }

    /** The one token row the fixture issued the seat, read outside the writers' transactions. */
    private function token(): object
    {
        return DB::connection(self::FIXTURE)->table('ingest_tokens')->where('seat_ref', $this->seatRef)->sole(['id', 'prefix']);
    }

    /** @return list<string|null> who revoked each of the seat's tokens, null for an active one */
    private function revokedBy(): array
    {
        return DB::connection(self::FIXTURE)->table('ingest_tokens')->where('seat_ref', $this->seatRef)
            ->orderBy('id')->pluck('revoked_by')->all();
    }

    private function release(Connection $holder): void
    {
        if ($holder->transactionLevel() > 0) {
            $holder->rollBack();
        }
    }

    private function deadlocks(): int
    {
        return (int) DB::connection(self::PROBE)->selectOne("SHOW GLOBAL STATUS LIKE 'Innodb_deadlocks'")->Value;
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startReissue(): array
    {
        return $this->startCommand('mezzanine:ingest-token:issue', $this->seat(), '--by=suite');
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startRetirement(): array
    {
        return $this->startCommand('mezzanine:retire', '--seat='.$this->seat(), '--by=operator', '--reason=lock order');
    }

    /**
     * An act as an operator runs it, against the store this test's connections use: the child gets
     * the resolved connection settings in its environment, which beat its `.env`.
     *
     * @return array{process: resource, pipes: array<int, resource>}
     */
    private function startCommand(string ...$command): array
    {
        // A re-issue prints the plaintext token to stdout on success; it is discarded unread.
        $process = proc_open(
            [PHP_BINARY, base_path('artisan'), ...$command],
            [0 => ['file', '/dev/null', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['pipe', 'w']],
            $pipes,
            base_path(),
            ChildProcessEnv::on(self::FIXTURE),
        );

        $this->assertIsResource($process, 'could not start '.$command[0]);

        return ['process' => $process, 'pipes' => $pipes];
    }

    /**
     * Wait until the child's transaction is blocked. Only a connection newer than the probe's own counts: the first
     * read of `INNODB_TRX` can still answer with an earlier test's wait, and the act under test would then go on
     * before its rival had connected. `deadlocks()`, which every caller reads first, opens the probe.
     *
     * @param  array{process: resource, pipes: array<int, resource>}  $child
     */
    private function awaitLockWait(array $child): void
    {
        $deadline = microtime(true) + self::BOUND_S;

        while (microtime(true) < $deadline) {
            $waiting = (int) DB::connection(self::PROBE)->selectOne(
                "SELECT COUNT(*) AS n FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT' AND trx_mysql_thread_id > CONNECTION_ID()",
            )->n;

            if ($waiting > 0) {
                return;
            }

            if (! proc_get_status($child['process'])['running']) {
                [$exit, $stderr] = $this->finish($child);
                $this->fail("the child process finished (exit $exit) without ever waiting on a lock: $stderr");
            }

            // ⚠ NOT FASTER: `INNODB_TRX` answers from a cache the engine refreshes only once it has gone
            // unread for a short idle time, so a tight poll keeps reading the snapshot taken before the
            // child arrived. Measured on MariaDB 11.8.6: a 20 ms poll never saw the wait in 30 s.
            usleep(250_000);
        }

        $this->fail('the child process never reached a lock wait within '.self::BOUND_S.' s');
    }

    /**
     * @param  array{process: resource, pipes: array<int, resource>}  $child
     * @return array{int, string}
     */
    private function finish(array $child): array
    {
        $deadline = microtime(true) + self::BOUND_S;

        while (($status = proc_get_status($child['process']))['running']) {
            if (microtime(true) > $deadline) {
                proc_terminate($child['process']);
                $this->fail('the child process did not finish within '.self::BOUND_S.' s');
            }

            usleep(20_000);
        }

        $stderr = trim((string) stream_get_contents($child['pipes'][2]));
        fclose($child['pipes'][2]);
        proc_close($child['process']);

        return [(int) $status['exitcode'], $stderr];
    }
}
