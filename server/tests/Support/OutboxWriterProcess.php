<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * A `feed_outbox` writer running in its own PHP process on its own database connection — the parent's
 * half of `outbox-writer.php`, which states the protocol.
 *
 * Every wait is on an event the writer reports or a lock wait the store shows, with a bound that fails
 * rather than hangs; nothing here sleeps for a fixed time and hopes.
 */
final class OutboxWriterProcess
{
    private const BOUND_S = 60;

    /** @var resource */
    private $process;

    /** @var array<int, resource> */
    private array $pipes = [];

    private string $buffer = '';

    /** Start a writer on the store `$connection` resolves to, and wait until it is connected. */
    public function __construct(string $connection)
    {
        $db = DB::connection($connection)->getConfig();

        $process = proc_open(
            [PHP_BINARY, __DIR__.'/outbox-writer.php'],
            [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['file', 'php://stderr', 'w']],
            $this->pipes,
            base_path(),
            array_merge(getenv(), [
                'APP_ENV' => 'testing',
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

        if (! is_resource($process)) {
            throw new RuntimeException('could not start an outbox writer process');
        }

        $this->process = $process;
        stream_set_blocking($this->pipes[1], false);

        $this->await('ready');
    }

    /** Ask for one `coord.round` marked `$mark`, pausing at `working` or `inserted` when named. */
    public function publish(string $mark, ?string $pause = null): void
    {
        $this->send(json_encode(['mark' => $mark, 'pause' => $pause], JSON_THROW_ON_ERROR));
    }

    /** Let a paused writer go on. */
    public function resume(): void
    {
        $this->send('go');
    }

    /** Wait for the writer's next event and hold it to `$event`. */
    public function await(string $event): void
    {
        $deadline = microtime(true) + self::BOUND_S;

        while (($got = $this->poll()) === null) {
            if (microtime(true) > $deadline) {
                throw new RuntimeException("the outbox writer did not report '$event' within ".self::BOUND_S.' s');
            }
        }

        if ($got !== $event) {
            throw new RuntimeException("the outbox writer reported '$got', not '$event'");
        }
    }

    /**
     * Wait until the writer either has committed (`committed`) or is held at the gate's row lock
     * (`waiting`), which the store itself reports to `$probe`.
     */
    public function committedOrWaiting(string $probe): string
    {
        $deadline = microtime(true) + self::BOUND_S;

        while (microtime(true) < $deadline) {
            if (($event = $this->poll()) !== null) {
                return $event;
            }

            $waiting = DB::connection($probe)->selectOne(
                "SELECT COUNT(*) AS n FROM information_schema.INNODB_TRX
                 WHERE trx_state = 'LOCK WAIT' AND trx_query LIKE '%plane_state%'",
            )->n;

            if ((int) $waiting > 0) {
                return 'waiting';
            }
        }

        throw new RuntimeException('the outbox writer neither committed nor waited within '.self::BOUND_S.' s');
    }

    public function stop(): void
    {
        foreach ($this->pipes as $pipe) {
            fclose($pipe);
        }

        proc_terminate($this->process);
        proc_close($this->process);
    }

    private function send(string $line): void
    {
        fwrite($this->pipes[0], $line."\n");
    }

    /** The writer's next event, waiting at most 20 ms for one; throws when the writer has died. */
    private function poll(): ?string
    {
        if (! str_contains($this->buffer, "\n")) {
            $read = [$this->pipes[1]];
            $none = null;
            stream_select($read, $none, $none, 0, 20_000);
            $this->buffer .= (string) stream_get_contents($this->pipes[1]);
        }

        if (str_contains($this->buffer, "\n")) {
            [$event, $this->buffer] = explode("\n", $this->buffer, 2);

            return $event;
        }

        if (feof($this->pipes[1])) {
            throw new RuntimeException("the outbox writer process died; its error is on this run's stderr");
        }

        return null;
    }
}
