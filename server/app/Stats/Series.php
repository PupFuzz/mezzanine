<?php

namespace App\Stats;

use App\Fold\Clock;
use App\Sweep\PlaneClock;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * The answers of the stats read API (`docs/design/plan-16028-stats.md § 9`), from the stored sums. Nothing is
 * divided here: the page divides by `collected_ms`.
 */
final class Series
{
    /** Collection that is this far behind while its runs finish is catching up. */
    private const BEHIND_MS = PlaneClock::STATS_STALLED_AFTER_S * 1000;

    /** @return array<string, mixed> § 9.2's response */
    public static function read(SeriesQuery $query, Agents $agents): array
    {
        $grid = $query->grid;
        $collected = self::collectedMs($grid);

        return [
            'step' => $query->step,
            'tz' => $query->tz,
            'from' => Clock::wireFromMs($grid->starts[0]),
            'to' => Clock::wireFromMs($grid->end),
            'collected' => self::collection($grid),
            'buckets' => array_map(fn (int $start, int $ms, int $collected, ?string $date): array => [
                'start' => Clock::wireFromMs($start), 'ms' => $ms, 'collected_ms' => $collected,
            ] + ($date === null ? [] : ['label_date' => $date]), $grid->starts, $grid->lengths(), $collected, $grid->dates ?? []),
            'series' => self::series($query, $agents, $collected),
        ];
    }

    /** @return list<array{key: string, seat_id: string|null, retired: bool, species: string|null}> the agents with a row in the range */
    public static function agents(Grid $hours, Agents $agents): array
    {
        return $agents->entries(self::within('stats_1h', $hours)->distinct()->pluck('seat_ref')->all());
    }

    /**
     * @param  list<int>  $collected
     * @return list<array{key: string, values: array<string, list<int|float|null>>}>
     */
    private static function series(SeriesQuery $query, Agents $agents, array $collected): array
    {
        // A bucket nothing was collected in has no value; one collected with no row of an agent is a zero.
        $empty = array_map(fn (int $ms): ?int => $ms === 0 ? null : 0, $collected);
        $columns = $query->measures;
        $rows = self::rows($query);

        if ($query->by === 'total') {
            $keyOf = fn (object $row): string => 'total';
            $rows->selectRaw('COUNT(DISTINCT CASE WHEN working_ms > 0 THEN seat_ref END) AS agents_with_working');
            $columns['agents_with_working'] = 'agents_with_working';
        } elseif ($query->by === 'agent') {
            $rows->addSelect('seat_ref')->groupBy('seat_ref');
            $keyOf = fn (object $row): string => $agents->keyOf($row->seat_ref);
        } else {
            $keyOf = fn (object $row): string => $row->shown;
            self::largest($rows, $query);
        }

        [$position, $bindings] = $query->grid->position();
        $rows->selectRaw($position.' AS position', $bindings)->groupBy('position');

        foreach ($query->measures as $measure => $column) {
            $rows->selectRaw("SUM({$column}) AS {$measure}");
        }

        $series = $query->by === 'total' ? ['total' => array_map(fn (): array => $empty, $columns)] : [];

        foreach ($rows->cursor() as $row) {
            $values = &$series[$keyOf($row)];
            $values ??= array_map(fn (): array => $empty, $columns);

            // A sum arrives as a decimal string. Adding it gives an integer, or a float past PHP_INT_MAX, where
            // a cast would hold it at PHP_INT_MAX.
            foreach ($columns as $measure => $column) {
                $values[$measure][$row->position] += $row->{$measure};
            }
        }

        unset($values);
        ksort($series, SORT_STRING);

        return array_map(fn (int|string $key, array $values): array => ['key' => (string) $key, 'values' => $values], array_keys($series), $series);
    }

    /**
     * Each of the largest labels of the range on its own, and the rest as one. One agent's token can put
     * thousands of labels in a range, and each is a list as long as the chart.
     */
    private static function largest(Builder $rows, SeriesQuery $query): void
    {
        $labels = self::rows($query)->groupBy('label')->orderByRaw('SUM(n) DESC')->orderBy('label')
            ->limit(Stretch::LABELS)->pluck('label')->all();

        $rows->selectRaw(
            'IF(label IN ('.(implode(', ', array_fill(0, count($labels), '?')) ?: 'NULL').'), label, ?) AS shown', [...$labels, Stretch::OTHER],
        )->groupBy('shown');
    }

    /** The rows the request reads. */
    private static function rows(SeriesQuery $query): Builder
    {
        $dim = isset(SeriesQuery::BREAKDOWNS[$query->by]);

        return self::within(($dim ? 'stats_dim_' : 'stats_').($query->step === '5m' ? '5m' : '1h'), $query->grid)
            ->when($dim, fn (Builder $q) => $q->where('dim', $query->by))
            ->when($query->seatRefs !== null, fn (Builder $q) => $q->whereIn('seat_ref', $query->seatRefs));
    }

    /** @return list<int> */
    private static function collectedMs(Grid $grid): array
    {
        [$position, $bindings] = $grid->position();
        $sums = self::within('stats_coverage_5m', $grid)->selectRaw($position.' AS position', $bindings)
            ->selectRaw('SUM(collected_ms) AS ms')->groupBy('position')->pluck('ms', 'position');

        return array_map(fn (int $i): int => (int) ($sums[$i] ?? 0), array_keys($grid->starts));
    }

    /** @return array<string, mixed> how far collection has got, and what it gave up on in the range */
    private static function collection(Grid $grid): array
    {
        $nowMs = Clock::toMs(Clock::sql(now()));
        $through = PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH);

        return [
            'from' => Clock::wire(DB::table('stats_coverage_5m')->min('bucket_start')),
            'through' => Clock::wire($through),
            'gaps' => DB::table('stats_gaps')->where('from_at', '<', StatsJob::at($grid->end))->where('to_at', '>', StatsJob::at($grid->starts[0]))
                ->orderBy('from_at')->get()->map(fn (object $gap): array => ['from' => Clock::wire($gap->from_at), 'to' => Clock::wire($gap->to_at)])->all(),
            'held_by' => match (true) {
                PlaneClock::statsHealth($nowMs) === 'stalled' => 'job',
                $through !== null && $nowMs - Clock::toMs($through) > self::BEHIND_MS => 'catching_up',
                default => null,
            },
            'as_of' => Clock::wireFromMs($nowMs),
        ];
    }

    private static function within(string $table, Grid $grid): Builder
    {
        return DB::table($table)->where('bucket_start', '>=', StatsJob::at($grid->starts[0]))->where('bucket_start', '<', StatsJob::at($grid->end));
    }
}
