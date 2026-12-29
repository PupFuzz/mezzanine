<?php

namespace App\Stats;

/**
 * A request to `mezzanine:stats` or the stats read API that cannot be carried out. The message is for the person
 * who made it.
 */
final class StatsRefused extends \RuntimeException
{
    /** @param  bool  $longerStep  whether the range is too long, or too old, for its step alone */
    public function __construct(string $message, public readonly bool $longerStep = false)
    {
        parent::__construct($message);
    }
}
