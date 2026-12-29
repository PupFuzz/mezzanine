<?php

namespace Tests\Feature\Stats;

/** `GET /api/stats/series`' answer, written by hand, for the tests that ask what the Stats page makes of one. */
trait AnswersAsTheSeriesRead
{
    protected const HOUR_MS = 3_600_000;

    /**
     * § 9.2's response over buckets of `[start, ms, collected_ms, working_ms, helper_ms, agents_with_working, seen_ms]`.
     *
     * @param  list<list<int|float|string|null>>  $rows
     */
    protected function answer(array $rows, string $through = '2026-12-28T20:00:00.000Z', ?string $heldBy = null): array
    {
        return [
            'step' => '1h', 'tz' => 'UTC',
            'collected' => ['from' => '2026-12-14T09:00:00.000Z', 'through' => $through, 'gaps' => [], 'held_by' => $heldBy, 'as_of' => $through],
            'buckets' => array_map(fn (array $r): array => ['start' => $r[0], 'ms' => $r[1], 'collected_ms' => $r[2]], $rows),
            'series' => [['key' => 'total', 'values' => [
                'working_ms' => array_column($rows, 3), 'helper_ms' => array_column($rows, 4), 'agents_with_working' => array_column($rows, 5), 'seen_ms' => array_column($rows, 6),
            ]]],
        ];
    }
}
