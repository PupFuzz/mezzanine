<?php

namespace Tests\Feature;

use App\Fleet\InternSpecies;
use App\Fold\Clock;
use App\Fold\Fold;
use App\Fold\FoldEvent;
use App\Fold\FoldWake;
use App\Fold\StateRecompute;
use App\Sweep\SweepPass;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Feature\Feed\FeedTestCase;
use Tests\Feature\Feed\ScriptedStreamClock;

/**
 * A log line about a failure says what failed and where, and nothing the exception's message says
 * (`App\Support\ExceptionFacts`); and a log that cannot be written never ends the fold or the sweep.
 *
 * The failure is a `QueryException` planted on a real statement of the path under test, its message
 * holding a marker as a bound value and a connection's details. What is read back is the log FILE,
 * through the configured channel and its formatter, because that is where an exception handed over
 * whole would be rendered.
 */
class AFailureLogLineCarriesNoPrivateTextTest extends FeedTestCase
{
    private const MARKER = 'planted-private-marker';

    private const HOST = 'db.planted.example';

    private const DATABASE = 'planted_database';

    private string $logFile;

    /** The pattern of the statement that fails, while one is armed. */
    private ?string $failOn = null;

    private string $driverMessage = 'SQLSTATE[HY000] [2002] Connection refused';

    private int $raised = 0;

    protected function setUp(): void
    {
        parent::setUp();

        $this->logFile = tempnam(sys_get_temp_dir(), 'mezzanine-log-lines-');
        $this->logTo($this->logFile);

        DB::connection()->beforeExecuting(function (string $query): void {
            if ($this->failOn !== null && preg_match($this->failOn, $query) === 1) {
                throw $this->planted();
            }
        });
    }

    protected function tearDown(): void
    {
        @unlink($this->logFile);

        parent::tearDown();
    }

    /** @return array<string, array{string, string, string, \Closure(self): void}> */
    public static function paths(): array
    {
        $snapshot = fn (self $t) => $t->asMachine($t->readToken(), '/api/fleet/snapshot');

        return [
            'the read gate\'s token store' => ['the token store could not be read', 'app/Read/ReadTokens.php',
                '#^select .* from `feed_tokens`#', $snapshot],
            'a fleet read' => ['the fleet store could not be read', 'app/',
                '#^select .* from `seat_state`#', $snapshot],
            'the health read' => ['could not be read on /api/fleet/health', 'app/Read/FleetHealth.php',
                '#^select .* from `seat_state`#', fn (self $t) => $t->asMachine($t->readToken(), '/api/fleet/health')],
            'the snapshot counter' => ['could not record snapshot_served', 'app/Ingest/Counters.php',
                '#^INSERT INTO global_counters#', $snapshot],
            'a read token\'s last use' => ['could not record feed token last_used_at', 'app/Ingest/TokenResolver.php',
                '#^update `feed_tokens`#', $snapshot],
            'a seat token\'s last use' => ['could not record token last_used_at', 'app/Ingest/TokenResolver.php',
                '#^update `ingest_tokens`#', fn (self $t) => $t->deliver($t->cleanTurn())],
            'a stream\'s connect' => ['could not be read on stream connect', 'app/Read/FleetHealth.php',
                '#^select .* from `seat_state`#', fn (self $t) => $t->openStream($t->enrolled(), [$t->reloadStep()])],
            'a stream\'s read' => ['a stream read of the store did not answer', 'app/Feed/',
                '#from `feed_outbox`#', fn (self $t) => $t->openStream($t->enrolled(), [])],
            'a stream\'s stall count' => ['could not count feed_resync_required', 'app/Ingest/Counters.php',
                '#^INSERT INTO global_counters#', fn (self $t) => $t->openStream($t->enrolled(), [
                    fn (ScriptedStreamClock $clock) => $clock->advanceMs(60_000),
                ])],
            'the heartbeat\'s read' => ['publishing db=down', 'app/Read/FleetHealth.php',
                '#^select .* from `seat_state`#', fn (self $t) => $t->artisan('mezzanine:feed-heartbeat', ['--once' => true])->run()],
            'the heartbeat\'s write' => ['could not write feed.heartbeat', 'app/Feed/',
                '#^insert into `feed_outbox`#', fn (self $t) => $t->artisan('mezzanine:feed-heartbeat', ['--once' => true])->run()],
            'the fold\'s species seed' => ['the intern species seed failed', 'app/',
                '#^INSERT INTO intern_species#', fn (self $t) => $t->startTheFoldOverABareIntern()],
            'the fold\'s quarantine recompute' => ['the quarantine recompute raised', 'app/Fold/Fold.php',
                '#^never matched$#', fn (self $t) => $t->foldAnEventWhoseRecomputeRaises()],
            'the sweep' => ['sweep: seat pass failed', 'app/',
                '#from `sessions`#', fn (self $t) => $t->sweepASeat()],
        ];
    }

    /** @param  \Closure(self): void  $act */
    #[DataProvider('paths')]
    public function test_the_line_names_the_failure_and_leaves_its_message_out(string $line, string $at, string $failOn, \Closure $act): void
    {
        $this->failOn = $failOn;
        $act($this);
        $this->failOn = null;

        $this->assertGreaterThan(0, $this->raised, 'the planted failure was never reached');

        $log = (string) file_get_contents($this->logFile);
        $lines = array_values(array_filter(explode("\n", $log), fn (string $l): bool => str_contains($l, $line)));

        $this->assertNotSame([], $lines, 'the failure was not logged');
        $this->assertStringContainsString(json_encode(QueryException::class), $lines[0]);
        $this->assertStringContainsString('"code":2002', $lines[0]);
        $this->assertMatchesRegularExpression('#"at":"'.preg_quote($at, '#').'[A-Za-z/.]*:\d+"#', $lines[0]);

        foreach ([self::MARKER, self::HOST, self::DATABASE, 'Connection refused'] as $private) {
            $this->assertStringContainsString($private, $this->planted()->getMessage(), 'the plant does not carry what is looked for');
            $this->assertStringNotContainsString($private, $log);
        }
    }

    public function test_a_log_that_cannot_be_written_does_not_stop_the_fold(): void
    {
        $this->breakTheLog();

        // Both quarantine lines are written on this path: the recompute's and the event's own.
        $this->foldAnEventWhoseRecomputeRaises();

        $this->assertSame(1, $this->counter('fold_error'));
        $this->assertSame(1, $this->counter('fold_quarantine_recompute_error'));
        $this->assertFalse($this->behind(), 'the fold stopped at the event it could not log');
        $this->assertSame('turn.end', $this->state()->last_activity_kind);
    }

    public function test_a_log_that_cannot_be_written_does_not_stop_the_folds_start(): void
    {
        $this->deliver($this->cleanTurn());
        $this->breakTheLog();

        // The seed that gives an intern its species logs what it did; the seed that raises logs why.
        $this->startTheFoldOverABareIntern();
        $this->assertFalse($this->behind());

        $this->failOn = '#^INSERT INTO intern_species#';
        $this->startTheFoldOverABareIntern();
        $this->assertSame(1, $this->globalCounter(InternSpecies::SEED_FAILED));

        // A socket that cannot be bound: its directory is not there.
        $this->app->useStoragePath($this->logFile);
        (new FoldWake)->listen();
    }

    public function test_a_log_that_cannot_be_written_does_not_stop_the_sweep(): void
    {
        $this->breakTheLog();
        $this->failOn = '#from `sessions`#';

        $this->assertSame(1, $this->sweepASeat()->failed);
        $this->assertSame(1, $this->counter('sweep_seat_error'));

        $this->driverMessage = 'Deadlock found when trying to get lock';

        $this->assertSame(0, $this->sweep()->failed);
        $this->assertSame(1, $this->counter('sweep_seat_contended'));
    }

    // ── the rig ──────────────────────────────────────────────────────────────────────────────

    private function planted(): QueryException
    {
        $this->raised++;

        return new QueryException('mysql', 'insert into `calls` (`descriptor`) values (?)', [self::MARKER],
            new \PDOException($this->driverMessage, 2002),
            ['driver' => 'mysql', 'host' => self::HOST, 'port' => 3306, 'database' => self::DATABASE]);
    }

    private function logTo(string $path): void
    {
        config([
            'logging.default' => 'single',
            'logging.channels.single' => ['driver' => 'single', 'path' => $path, 'level' => 'debug'],
        ]);

        Log::forgetChannel();
    }

    /** Point the log below a regular file, where nothing can be created — and show that it throws. */
    private function breakTheLog(): void
    {
        $this->logTo($this->logFile.'/laravel.log');

        try {
            Log::error('control');
        } catch (\Throwable) {
            return;
        }

        $this->fail('the log was still written, so nothing below is a measurement');
    }

    /** `mezzanine:fold`'s start over an open dispatch call that has no species row yet. */
    private function startTheFoldOverABareIntern(): void
    {
        $at = Clock::sql(now());

        DB::table('calls')->insert([
            'seat_ref' => $this->seatRef, 'call_id' => $this->ulid(), 'tool_name' => 'Agent', 'is_dispatch' => true,
            'opened_at' => $at, 'opened_received_at' => $at,
            'applied_event_time' => $at, 'applied_seq_epoch' => '01K3T0000A5N7M2X9V4B6D0FGH', 'applied_seq' => 1,
        ]);

        $this->artisan('mezzanine:fold', ['--once' => true])->assertSuccessful()->run();
    }

    private function sweepASeat(): SweepPass
    {
        [$armed, $this->failOn] = [$this->failOn, null];
        $this->deliver($this->cleanTurn());
        $this->fold();
        $this->failOn = $armed;

        return $this->sweep();
    }

    private function foldAnEventWhoseRecomputeRaises(): void
    {
        $recompute = new class(fn () => $this->planted()) extends StateRecompute
        {
            public function __construct(private readonly \Closure $planted)
            {
                parent::__construct();
            }

            public function after(FoldEvent $e, array $before): bool
            {
                return $e->kind === 'tool.end' ? throw ($this->planted)() : parent::after($e, $before);
            }

            public function forSeat(int $seatRef, array $before, string $cause, array $detail = [], bool $owesRow = false): bool
            {
                throw ($this->planted)();
            }
        };

        $this->deliver($this->cleanTurn());

        for ($i = 0; $i < 3; $i++) {
            app(Fold::class, ['recompute' => $recompute])->pass();
        }
    }
}
