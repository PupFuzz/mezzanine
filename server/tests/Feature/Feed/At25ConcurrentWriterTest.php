<?php

namespace Tests\Feature\Feed;

use App\Feed\BuildingLayoutChanged;
use App\Feed\Outbox;
use App\Ingest\Counters;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Tests\Support\OutboxWriterProcess;

/**
 * **AT-D2-25 — a concurrent writer cannot strand a message behind a stream's cursor**
 * (`docs/design/FLEET-STATE.md § 11`, § 8.3's commit-order gate and its two reads).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⭐ THE RACE IS DRIVEN, ON REAL CONNECTIONS AND IN REAL PROCESSES. The suite's own connection is inside
 * `RefreshDatabase`'s transaction, where a commit is a savepoint and every read sees every write. So each
 * writer is a PHP process with its own connection, publishing through `Outbox::transaction()`
 * (`OutboxWriterProcess`), and each stream has its own connection here: a row one writer holds uncommitted
 * is invisible to a stream exactly as MariaDB makes it, and a writer that waits for the gate waits in the
 * store. Every step waits for an event a writer reports or a lock wait the store reports, never for time.
 *
 * The rows these connections commit are outside the suite's transaction, so the test deletes them. It
 * publishes nothing on the suite's own connection, which would hold the gate until the test ended.
 */
class At25ConcurrentWriterTest extends FeedTestCase
{
    private const CONNECTIONS = ['feed_here', 'feed_probe', 'feed_stream_a', 'feed_stream_b'];

    private const ITERATIONS = 20;

    private int $floor = 0;

    /** @var list<OutboxWriterProcess> */
    private array $writers = [];

    protected function setUp(): void
    {
        parent::setUp();

        foreach (self::CONNECTIONS as $name) {
            config(["database.connections.$name" => config('database.connections.mysql')]);
        }

        $this->floor = (int) DB::connection('feed_probe')->table('feed_outbox')->max('id');
    }

    protected function tearDown(): void
    {
        // The writers first: one still holding its transaction would hold the rows below too.
        foreach ($this->writers as $writer) {
            $writer->stop();
        }

        DB::connection('feed_probe')->table('plane_state')->insertOrIgnore(['name' => Outbox::GATE, 'at' => '2026-01-01 00:00:00.000']);
        DB::connection('feed_probe')->table('feed_outbox')->where('id', '>', $this->floor)->delete();

        foreach (self::CONNECTIONS as $name) {
            DB::purge($name);
        }

        parent::tearDown();
    }

    /**
     * Writer 1 inserts and holds its transaction open; writer 2 publishes; a stream that was already open
     * reads, and a second stream CONNECTS, while writer 1 still holds; writer 1 commits. Both streams must
     * deliver both messages, in id order.
     *
     * Without the gate writer 2 commits the HIGHER id first: the open stream delivers it and moves its cursor
     * past writer 1's id, the connecting stream starts above it, and writer 1's message — a `coord.round`,
     * the one class no gap check can recover — reaches neither.
     */
    public function test_both_writers_messages_reach_a_stream_open_before_them_and_one_that_connected_between_their_commits(): void
    {
        $user = $this->enrolled();
        [$one, $two] = [$this->writer(), $this->writer()];

        for ($iteration = 1; $iteration <= self::ITERATIONS; $iteration++) {
            $t0 = $this->nowMs();
            $processes = new Processes;
            [$first, $second] = ["it$iteration-writer-1", "it$iteration-writer-2"];
            $whileHeld = null;

            $processes->spawn('stream_a', $this->streamProcess($user), $t0, 'feed_stream_a');

            $processes->spawn('writers', function (Processes $p) use ($one, $two, $first, $second, &$whileHeld) {
                $one->publish($first, 'inserted');
                $one->await('inserted');

                $two->publish($second);
                $whileHeld = $two->committedOrWaiting('feed_probe');

                $p->waitMs(1000);           // stream A ticks and stream B connects here

                $one->resume();
                $one->await('committed');

                if ($whileHeld === 'waiting') {
                    $two->await('committed');
                }
            }, $t0 + 500, 'feed_here');

            $processes->spawn('stream_b', $this->streamProcess($user), $t0 + 1000, 'feed_stream_b');
            $processes->spawn('reload', fn () => $this->writeReload(), $t0 + 3000, 'feed_here');

            $processes->run($t0 + 20_000);

            foreach (['stream_a', 'stream_b'] as $stream) {
                $this->assertTrue($processes->finished($stream), "iteration $iteration: $stream never ended");

                $frames = $processes->results[$stream];

                $this->assertSame([$first, $second], $this->marks($frames),
                    "iteration $iteration: $stream did not receive both messages, in id order");
                $this->assertSame('reload', end($frames)['reason']);
            }

            $this->assertSame('waiting', $whileHeld, "iteration $iteration: writer 2 did not wait for writer 1's commit");
        }
    }

    /**
     * ⛔ THE GATE IS NOT HELD FOR THE LENGTH OF A TRANSACTION. A writer that enqueued its message and is
     * still working blocks nobody: another writer publishes and commits meanwhile, and both messages are
     * delivered. Taking the gate at the enqueue, or at the transaction's start, stops the quick writer.
     */
    public function test_a_writer_still_working_after_it_enqueued_blocks_no_other_writer(): void
    {
        [$slow, $quick] = [$this->writer(), $this->writer()];

        $slow->publish('slow', 'working');
        $slow->await('working');

        $quick->publish('quick');
        $this->assertSame('committed', $quick->committedOrWaiting('feed_probe'), 'a writer waited behind one that was not yet publishing');

        $slow->resume();
        $slow->await('committed');

        $this->assertSame(['quick', 'slow'], $this->committedMarks());
    }

    /**
     * The gate is the LAST lock taken: a publishing transaction ends with exactly the locking read and the one
     * INSERT, and a transaction that publishes nothing does not touch the gate.
     */
    public function test_the_gate_and_the_insert_are_a_publishing_transactions_last_two_statements(): void
    {
        $statements = [];
        Event::listen(QueryExecuted::class, function (QueryExecuted $q) use (&$statements) {
            $statements[] = $q->sql;
        });

        $this->here(function () {
            Outbox::transaction(function () {
                Outbox::enqueue(new BuildingLayoutChanged(1, 'one'));
                Outbox::enqueue(new BuildingLayoutChanged(2, 'two'));
                DB::select('SELECT 1');
            });
        });

        $this->assertCount(3, $statements, implode("\n", $statements));
        $this->assertSame('SELECT 1', $statements[0]);
        $this->assertStringContainsString('FROM plane_state WHERE name = ? FOR UPDATE', $statements[1]);
        $this->assertStringStartsWith('insert into `feed_outbox`', $statements[2]);

        $statements = [];
        $this->here(fn () => Outbox::transaction(fn () => DB::select('SELECT 1')));

        $this->assertSame(['SELECT 1'], $statements, 'a transaction that published nothing took the gate');
    }

    /**
     * ⛔ A MISSING GATE ROW IS LOUD. A locking read of an absent row serializes nobody, so the transaction must
     * fail and leave nothing behind — neither its message nor the state change the message announces.
     */
    public function test_a_store_without_the_gate_row_refuses_to_publish_and_writes_nothing(): void
    {
        DB::connection('feed_probe')->table('plane_state')->where('name', Outbox::GATE)->delete();

        $thrown = null;

        try {
            $this->here(fn () => Outbox::transaction(function () {
                Counters::global('at25_state_change');
                Outbox::enqueue(new BuildingLayoutChanged(1, 'one'));
            }));
        } catch (\LogicException $e) {
            $thrown = $e;
        }

        $left = DB::connection('feed_probe')->table('global_counters')->where('name', 'at25_state_change')->delete();

        $this->assertNotNull($thrown, 'a writer published with no gate to hold');
        $this->assertStringContainsString(Outbox::GATE, $thrown->getMessage());
        $this->assertSame(0, DB::connection('feed_probe')->table('feed_outbox')->where('id', '>', $this->floor)->count());
        $this->assertSame(0, $left, 'the state change was committed without its message');
    }

    private function writer(): OutboxWriterProcess
    {
        return $this->writers[] = new OutboxWriterProcess('feed_probe');
    }

    /** Run `$work` with this test's own committing connection as the default. */
    private function here(callable $work): void
    {
        $previous = DB::getDefaultConnection();
        DB::setDefaultConnection('feed_here');

        try {
            $work();
        } finally {
            DB::setDefaultConnection($previous);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $envelopes
     * @return list<string> the writers' marks, in the order they arrived
     */
    private function marks(array $envelopes): array
    {
        return array_values(array_filter(array_map(fn (array $e) => $e['coord_round']['post_ref'] ?? null, $envelopes)));
    }

    /** @return list<string> the marks of every row this test committed, in id order */
    private function committedMarks(): array
    {
        return $this->marks(DB::connection('feed_probe')->table('feed_outbox')->where('id', '>', $this->floor)->orderBy('id')
            ->pluck('message')->map(fn (string $m) => json_decode($m, true, flags: JSON_THROW_ON_ERROR))->all());
    }
}
