<?php

namespace Tests\Feature\Fold;

use App\Fold\FoldWake;
use Illuminate\Database\Events\TransactionCommitting;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\File;
use Illuminate\Testing\TestResponse;

/**
 * The fold's wake (`docs/design/FLEET-STATE.md § 2.1`): a committed batch is folded at once, a lost signal
 * costs one wait, and no socket state driven here reaches the ingest's answer or stops the fold.
 *
 * The daemon is a real second process (`tests/Support/fold-daemon.php`), because a fold waiting on this
 * test's own thread could be woken by nothing. Every process here uses a storage directory made for the
 * test, so the socket is never a running site's.
 */
class TheIngestWakesTheFoldTest extends CommittedSeatTestCase
{
    /** Longer than `PROMPT_S`, so a fold that acts inside that was woken and did not time out. */
    private const STRETCHED_WAIT_MS = 60_000;

    /** Room for one pass on a loaded machine. */
    private const PROMPT_S = 15;

    private string $token;

    private string $storage;

    /** @var resource|null */
    private $daemon = null;

    protected function install(): string
    {
        return 'fold-wake';
    }

    protected function setUp(): void
    {
        parent::setUp();

        // Short, because a socket's path is limited to 107 bytes.
        $this->storage = sys_get_temp_dir().'/mezz-wake-'.bin2hex(random_bytes(4));
        File::makeDirectory($this->storage.'/framework/views', recursive: true);
        File::makeDirectory($this->storage.'/logs');
        $this->app->useStoragePath($this->storage);

        $this->token = 'mzn_'.rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');

        DB::connection(self::FIXTURE)->table('ingest_tokens')->insert([
            'token_hash' => hash('sha256', $this->token),
            'prefix' => substr($this->token, 0, 12),
            'seat_ref' => $this->seatRef,
            'created_at' => now()->format('Y-m-d H:i:s.v'),
            'created_by' => 'suite',
        ]);
    }

    protected function tearDown(): void
    {
        if ($this->daemon !== null) {
            proc_terminate($this->daemon, SIGKILL);
            proc_close($this->daemon);
        }

        File::deleteDirectory($this->storage);

        parent::tearDown();
    }

    public function test_an_accepted_batch_is_folded_without_waiting_out_the_wait(): void
    {
        $this->startDaemon(self::STRETCHED_WAIT_MS);

        $this->ingest()->assertStatus(202);

        $this->assertTrue($this->foldedPromptly(), 'the fold was still asleep after an accepted batch');
    }

    public function test_the_signal_follows_the_commit(): void
    {
        $socket = $this->bindInPlaceOfTheDaemon();
        $signalledBefore = [];

        Event::listen(TransactionCommitting::class, function () use ($socket, &$signalledBefore) {
            $signalledBefore[] = $this->takeSignal($socket);
        });

        $this->ingest()->assertStatus(202);

        $this->assertNotSame([], $signalledBefore, 'the write committed nothing');
        $this->assertNotContains(true, $signalledBefore, 'the fold was signalled before the batch was committed');
        $this->assertTrue($this->takeSignal($socket), 'the accepted batch signalled nobody');
    }

    public function test_a_burst_of_signals_is_one_wake(): void
    {
        $wake = new FoldWake;
        $wake->listen();

        foreach (range(1, 3) as $ignored) {
            FoldWake::signal();
        }

        $started = microtime(true);
        $wake->wait(self::STRETCHED_WAIT_MS);
        $this->assertLessThan(self::PROMPT_S, microtime(true) - $started, 'signals sent before the wait did not end it');

        $started = microtime(true);
        $wake->wait(300);
        $this->assertGreaterThan(0.25, microtime(true) - $started, 'the fold was woken again by a signal it had already answered');
    }

    public function test_an_event_nobody_signalled_is_folded_after_one_wait(): void
    {
        $this->startDaemon();

        $this->write(self::WRITER_1, $this->batch([$this->turnStart()]));

        $this->assertTrue($this->foldedPromptly(), 'a fold whose signal was lost never looked for itself');
    }

    public function test_a_fold_that_cannot_bind_its_socket_still_folds(): void
    {
        File::makeDirectory(FoldWake::path());

        $this->startDaemon();
        $this->ingest()->assertStatus(202);

        $this->assertTrue($this->foldedPromptly(), 'a fold without its socket stopped folding');
        $this->assertStringContainsString('could not bind '.FoldWake::path(), File::get($this->storage.'/logs/laravel.log'));
    }

    public function test_a_bounded_run_leaves_the_daemons_socket_alone(): void
    {
        $this->startDaemon(self::STRETCHED_WAIT_MS);
        $inode = fileinode(FoldWake::path());

        foreach ([['--once' => true], ['--max-passes' => 1]] as $options) {
            $this->on(self::FOLD, fn () => Artisan::call('mezzanine:fold', $options));

            clearstatcache();
            $this->assertSame($inode, fileinode(FoldWake::path()), key($options)." took the running daemon's socket");
        }

        $this->ingest()->assertStatus(202);
        $this->assertTrue($this->foldedPromptly(), 'the daemon no longer hears the ingest');
    }

    public function test_a_daemon_takes_over_the_socket_file_a_stopped_one_left(): void
    {
        fclose($this->bindInPlaceOfTheDaemon());
        $this->assertFileExists(FoldWake::path());

        $this->startDaemon(self::STRETCHED_WAIT_MS);
        $this->ingest()->assertStatus(202);

        $this->assertTrue($this->foldedPromptly(), 'the new daemon cannot be signalled');
    }

    public function test_an_absent_a_stale_and_a_full_socket_neither_fail_nor_hold_an_ingest(): void
    {
        $this->assertFileDoesNotExist(FoldWake::path());
        $this->assertAcceptedPromptly('an absent socket');

        fclose($this->bindInPlaceOfTheDaemon());
        $this->assertFileExists(FoldWake::path());
        $this->assertAcceptedPromptly("a stopped daemon's socket");

        unlink(FoldWake::path());
        $unread = $this->bindInPlaceOfTheDaemon();
        $this->fillTheQueue();
        $this->assertAcceptedPromptly('a full queue');
        fclose($unread);
    }

    private function assertAcceptedPromptly(string $state): void
    {
        $started = microtime(true);
        $this->ingest()->assertStatus(202);
        $this->assertLessThan(self::PROMPT_S, microtime(true) - $started, "an ingest waited on $state");
    }

    private function fillTheQueue(): void
    {
        for ($sent = 0; $sent < 100_000; $sent++) {
            // A socket for each, as each ingest has: one sender's own send buffer fills before the queue does.
            $client = stream_socket_client('udg://'.FoldWake::path());
            stream_set_blocking($client, false);

            if (! @fwrite($client, '1')) {
                return;
            }
        }

        $this->fail("the socket took $sent unread signals and never filled");
    }

    /** @return resource */
    private function bindInPlaceOfTheDaemon()
    {
        $socket = stream_socket_server('udg://'.FoldWake::path(), $errno, $error, STREAM_SERVER_BIND);
        stream_set_blocking($socket, false);

        return $socket;
    }

    /** @param  resource  $socket */
    private function takeSignal($socket): bool
    {
        return stream_socket_recvfrom($socket, 1) !== false;
    }

    /** Start the daemon and return once it is waiting; `$waitMs` replaces its wait, null keeps the shipped one. */
    private function startDaemon(?int $waitMs = null): void
    {
        $db = DB::connection(self::FIXTURE)->getConfig();
        $stderr = $this->storage.'/logs/stderr';

        $process = proc_open(
            [PHP_BINARY, base_path('tests/Support/fold-daemon.php'), ...($waitMs === null ? [] : [(string) $waitMs])],
            [0 => ['file', '/dev/null', 'r'], 1 => ['pipe', 'w'], 2 => ['file', $stderr, 'w']],
            $pipes,
            base_path(),
            array_merge(getenv(), [
                'APP_ENV' => 'testing',
                'LOG_CHANNEL' => 'single',
                'LARAVEL_STORAGE_PATH' => $this->storage,
                'DB_CONNECTION' => 'mysql',
                'DB_URL' => '',
                'DB_HOST' => (string) ($db['host'] ?? ''),
                'DB_PORT' => (string) ($db['port'] ?? ''),
                'DB_SOCKET' => (string) ($db['unix_socket'] ?? ''),
                'DB_DATABASE' => (string) $db['database'],
                'DB_USERNAME' => (string) $db['username'],
                'DB_PASSWORD' => (string) ($db['password'] ?? ''),
            ]),
        );

        $this->assertIsResource($process, 'could not start the fold daemon');
        $this->daemon = $process;

        $read = [$pipes[1]];
        $write = $except = null;
        $idle = stream_select($read, $write, $except, 60) === 1 ? fgets($pipes[1]) : false;
        $this->assertSame("waiting\n", $idle, 'the fold daemon never became idle: '.File::get($stderr));
    }

    private function foldedPromptly(): bool
    {
        $this->assertGreaterThan(0, (int) $this->state()->head_event_id, 'no event was ingested');
        $deadline = microtime(true) + self::PROMPT_S;

        while ($this->behind()) {
            if (microtime(true) > $deadline) {
                return false;
            }

            usleep(10_000);
        }

        return true;
    }

    private function ingest(): TestResponse
    {
        return $this->on(self::WRITER_1, fn () => $this->call(
            'POST',
            '/api/ingest/events',
            server: [
                'REMOTE_ADDR' => '203.0.113.10',
                'CONTENT_TYPE' => 'application/json; charset=utf-8',
                'HTTP_AUTHORIZATION' => 'Bearer '.$this->token,
            ],
            content: json_encode($this->body([$this->turnStart()]), JSON_UNESCAPED_SLASHES),
        ));
    }
}
