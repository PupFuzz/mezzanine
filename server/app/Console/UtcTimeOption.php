<?php

namespace App\Console;

use App\Fold\Clock;

/** A time typed as a command's option, read as UTC. */
final class UtcTimeOption
{
    /**
     * A day, a time to the minute, second or millisecond, and RFC 3339 with or without milliseconds, which is
     * how the read API writes a receipt.
     */
    private const FORMATS = [
        'Y-m-d', 'Y-m-d H:i', 'Y-m-d H:i:s', Clock::FORMAT, 'Y-m-d\TH:i:s\Z', 'Y-m-d\TH:i:s.v\Z',
    ];

    /** The stored form of a time in one of `FORMATS`, or null for anything else. */
    public static function sql(string $given): ?string
    {
        foreach (self::FORMATS as $format) {
            $at = \DateTimeImmutable::createFromFormat('!'.$format, $given, new \DateTimeZone('UTC'));

            // PHP rolls 2026-02-30 over to a day in March; only a value that reads back the same is a real one.
            if ($at !== false && $at->format($format) === $given) {
                return Clock::sql($at);
            }
        }

        return null;
    }

    public static function refusal(string $option): string
    {
        return $option.' is not a date and time this command reads: give a UTC one, such as 2026-08-23 or "2026-08-23 14:23:14".';
    }
}
