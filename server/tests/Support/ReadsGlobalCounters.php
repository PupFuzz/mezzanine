<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

trait ReadsGlobalCounters
{
    protected function globalCounter(string $name): int
    {
        return (int) (DB::table('global_counters')->where('name', $name)->value('value') ?? 0);
    }
}
