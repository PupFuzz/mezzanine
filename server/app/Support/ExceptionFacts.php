<?php

namespace App\Support;

/**
 * What a log line says about an exception this application caught: its class, its code and its place.
 *
 * ⛔ THE EXCEPTION'S MESSAGE IS LEFT OUT, and so is the exception itself, whose rendering includes it.
 * A `QueryException`'s message carries the statement with its bound values — descriptors, titles —
 * and the connection's host, port and database. The class, the code (the SQLSTATE of a store error, or
 * the driver's number when the connection failed) and the place carry none of that.
 */
final class ExceptionFacts
{
    /** @return array{exception: class-string<\Throwable>, code: int|string, at: string} */
    public static function of(\Throwable $e): array
    {
        // The innermost line of this application's own code: a store error is thrown from the
        // framework's connection class whatever statement caused it. The code that caught `$e` made
        // the call that raised it, so there is always one.
        $frame = collect([['file' => $e->getFile(), 'line' => $e->getLine()], ...$e->getTrace()])
            ->first(fn (array $frame) => str_starts_with($frame['file'] ?? '', app_path().'/'));

        return [
            'exception' => $e::class,
            'code' => $e->getCode(),
            'at' => substr($frame['file'], strlen(base_path()) + 1).':'.$frame['line'],
        ];
    }
}
