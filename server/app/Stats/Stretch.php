<?php

namespace App\Stats;

/**
 * The sums `Collector` makes for one stretch: per bucket and agent, and per breakdown label under those.
 * Only what is above zero is held, so a bucket in which an agent was away and nothing arrived has no row.
 */
final class Stretch
{
    /** Every measure of `stats_5m` and `stats_1h`. */
    public const MEASURES = [
        'seen_ms', 'working_ms', 'idle_ms', 'blocked_ms', 'stalled_ms', 'helper_ms',
        'helpers_started', 'turns', 'turns_errored', 'tool_calls', 'tool_calls_failed', 'asks', 'asks_answered',
        'compactions', 'sessions_started', 'late_events', 'ask_wait_ms',
    ];

    /** How many different labels of a capped breakdown one agent keeps in an hour, and how many a chart shows. */
    public const LABELS = 20;

    /** The label that what is past `LABELS` is counted under. */
    public const OTHER = 'other';

    /** @var array<int, array<int, array<string, int>>> bucket start => seat_ref => measure => sum */
    private array $sums = [];

    /** @var array<int, array<int, array<string, array<string, array{n: int, ms: int}>>>> bucket start => seat_ref => dim => label */
    private array $labels = [];

    public function add(int $bucket, int $seatRef, string $measure, int $value): void
    {
        if ($value > 0) {
            $this->sums[$bucket][$seatRef][$measure] = ($this->sums[$bucket][$seatRef][$measure] ?? 0) + $value;
        }
    }

    public function addLabel(int $bucket, int $seatRef, string $dim, string $label, int $n = 0, int $ms = 0): void
    {
        $row = &$this->labels[$bucket][$seatRef][$dim][$label];
        $row = ['n' => ($row['n'] ?? 0) + $n, 'ms' => ($row['ms'] ?? 0) + $ms];
    }

    /**
     * Hold each agent to `LABELS` labels of `$dim` in each clock hour, and count the rest under `OTHER`. An agent
     * keeps the labels it used first, and within one bucket the most used, so an hour collected in one run or in
     * twelve keeps the same ones.
     *
     * @param  array<int, array<int, array<string, true>>>  $held  hour start => seat_ref => the labels already
     *                                                             stored in the rest of that hour
     */
    public function capLabels(string $dim, array $held): void
    {
        ksort($this->labels);

        foreach ($this->labels as $bucket => $seats) {
            foreach ($seats as $seatRef => $dims) {
                $kept = &$held[$bucket - $bucket % Collector::HOUR_MS][$seatRef];
                $labels = $dims[$dim] ?? [];
                uksort($labels, fn ($a, $b): int => $labels[$b]['n'] <=> $labels[$a]['n'] ?: strcmp((string) $a, (string) $b));

                foreach ($labels as $label => $sums) {
                    if ($label === self::OTHER || isset($kept[$label])) {
                        continue;
                    }

                    if (count($kept ?? []) < self::LABELS) {
                        $kept[$label] = true;
                    } else {
                        unset($this->labels[$bucket][$seatRef][$dim][$label]);
                        $this->addLabel($bucket, $seatRef, $dim, self::OTHER, ...$sums);
                    }
                }

                unset($kept);
            }
        }
    }

    /** @return list<array<string, int|string>> rows of `stats_5m`, their `bucket_start` spelled by `$at` */
    public function rows(callable $at): array
    {
        $rows = [];

        foreach ($this->sums as $bucket => $seats) {
            foreach ($seats as $seatRef => $sums) {
                $rows[] = ['bucket_start' => $at($bucket), 'seat_ref' => $seatRef] + $sums + array_fill_keys(self::MEASURES, 0);
            }
        }

        // One insert names one column order, and each row holds its measures in the order they were counted.
        return array_map(function (array $row): array {
            ksort($row);

            return $row;
        }, $rows);
    }

    /** @return list<array<string, int|string>> rows of `stats_dim_5m` */
    public function labelRows(callable $at): array
    {
        $rows = [];

        foreach ($this->labels as $bucket => $seats) {
            foreach ($seats as $seatRef => $dims) {
                foreach ($dims as $dim => $labels) {
                    foreach ($labels as $label => $sums) {
                        $rows[] = ['bucket_start' => $at($bucket), 'seat_ref' => $seatRef, 'dim' => $dim, 'label' => (string) $label] + $sums;
                    }
                }
            }
        }

        return $rows;
    }
}
