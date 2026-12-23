<?php

namespace App\Fold;

use Illuminate\Support\Facades\Log;

/**
 * How a committed batch reaches the fold at once — `docs/design/FLEET-STATE.md § 2.1`'s fold row.
 *
 * The ingest sends one datagram to a local Unix socket the fold daemon is waiting on. A datagram carries
 * nothing but "look now": the fold reads what to do from the store, so losing one costs the rest of one
 * wait and never an event. Neither side ever fails, or waits longer, because of the other.
 *
 * The web workers and the daemon reach the socket by its path and its file mode, so both must run as one
 * account on one host — which is what `bin/deploy.sh` requires of the FPM pool and what the account's own
 * crontab gives the daemon.
 */
class FoldWake
{
    /** @var resource|null */
    private $socket = null;

    /**
     * Bind the socket, replacing the file a stopped daemon left: a bound path outlives its process, and
     * binding over it is refused.
     *
     * ⛔ ONLY THE SUPERVISED DAEMON MAY CALL THIS. It takes the path from whoever holds it, and the daemon is
     * alone only because `bin/supervision.sh` runs it under `flock -n`. A bind that fails is logged and the
     * fold runs on its wait alone.
     */
    public function listen(): void
    {
        $path = self::path();
        @unlink($path);

        $socket = @stream_socket_server('udg://'.$path, $errno, $error, STREAM_SERVER_BIND);

        if ($socket === false) {
            Log::warning("mezzanine.fold: could not bind $path ($error), so the ingest cannot wake the fold; it "
                .'still folds on its own wait.');

            return;
        }

        stream_set_blocking($socket, false);
        $this->socket = $socket;
    }

    /**
     * Return when a signal arrives, or after `$ms`. Every queued signal is taken, so a burst is one wake; a
     * signal sent while the fold was in a pass is still queued and returns at once.
     */
    public function wait(int $ms): void
    {
        if ($this->socket === null) {
            usleep($ms * 1000);

            return;
        }

        $read = [$this->socket];
        $write = $except = null;

        // Silenced because an interrupted wait raises a warning, which the framework would throw out of the daemon.
        @stream_select($read, $write, $except, intdiv($ms, 1000), ($ms % 1000) * 1000);

        while (stream_socket_recvfrom($this->socket, 1) !== false) {
        }
    }

    /**
     * Wake the fold, after the commit that gave it something to read.
     *
     * Silenced and non-blocking, because the caller has already committed and must answer: no daemon is
     * running (no file, or a refused one), or it is mid-pass with a full queue — and then it is about to look
     * anyway. Fleet health reports a fold that is down (`§ 2.3`).
     */
    public static function signal(): void
    {
        $socket = @stream_socket_client('udg://'.self::path());

        if ($socket !== false) {
            stream_set_blocking($socket, false);
            @fwrite($socket, '1');
        }
    }

    public static function path(): string
    {
        return storage_path('framework/fold-wake.sock');
    }
}
