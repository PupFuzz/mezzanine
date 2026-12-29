<?php

namespace App\Stats;

/**
 * A request to `mezzanine:stats` or the stats read API that cannot be carried out. The message is for the person
 * who made it.
 */
final class StatsRefused extends \RuntimeException
{
    /**
     * @param  bool  $longerStep  whether the range is too long, or too old, for its step alone
     * @param  bool  $everyAgent  whether it is the choice of agents that is refused, and every agent would be answered
     */
    public function __construct(string $message, public readonly bool $longerStep = false, public readonly bool $everyAgent = false)
    {
        parent::__construct($message);
    }
}
