<?php

namespace App\Stats;

/**
 * A request to `mezzanine:stats` or the stats read API that cannot be carried out. The message is for the person
 * who made it.
 */
final class StatsRefused extends \RuntimeException {}
