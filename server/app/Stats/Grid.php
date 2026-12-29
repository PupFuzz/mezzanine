<?php

namespace App\Stats;

/**
 * The buckets of one chart: consecutive spans of one step, from the boundary at or before `from` to the one at
 * or after `to` (`docs/design/plan-16028-stats.md §§ 4.5, 9.1`).
 *
 * A day, week or month is the viewer's own, so its boundaries come from the zone database PHP ships. Each is
 * rounded down to the hour, because the rows it adds up are hours.
 */
final class Grid
{
    /** Step => its length in ms, for the steps that are the same length everywhere. */
    private const FIXED = ['5m' => Collector::BUCKET_MS, '1h' => Collector::HOUR_MS];

    /** Step => the first day of the one a date is in, and how far the next one is. */
    private const CALENDAR = [
        '1d' => ['today', '+1 day'],
        '1w' => ['monday this week', '+7 days'],
        '1mo' => ['first day of this month', '+1 month'],
    ];

    /**
     * @param  non-empty-list<int>  $starts  each bucket's start, in ms
     * @param  list<string>|null  $dates  the local date each bucket stands for, for a calendar step
     */
    private function __construct(
        public readonly array $starts,
        public readonly int $end,
        public readonly ?array $dates,
        private readonly ?int $size,
    ) {}

    public static function of(string $step, int $fromMs, int $toMs, \DateTimeZone $zone): self
    {
        return isset(self::FIXED[$step])
            ? self::fixed(self::FIXED[$step], $fromMs, $toMs)
            : self::calendar(self::CALENDAR[$step], $fromMs, $toMs, $zone);
    }

    /** @return list<int> how long each bucket is, in ms: a day with a clock change is 23 or 25 hours */
    public function lengths(): array
    {
        $ends = [...array_slice($this->starts, 1), $this->end];

        return array_map(fn (int $start, int $end): int => $end - $start, $this->starts, $ends);
    }

    /**
     * An SQL expression for the place in `$starts` of the bucket that holds a row's `bucket_start`.
     *
     * @return array{string, list<int|string>} the expression and its bindings
     */
    public function position(): array
    {
        if ($this->size !== null) {
            return ['TIMESTAMPDIFF(SECOND, ?, bucket_start) DIV ?', [StatsJob::at($this->starts[0]), intdiv($this->size, 1000)]];
        }

        // `INTERVAL(n, a, b, …)` answers how many of the ascending a, b, … are at or below n.
        $hours = array_map(fn (int $start): int => intdiv($start - $this->starts[0], Collector::HOUR_MS), $this->starts);

        return [
            'INTERVAL(TIMESTAMPDIFF(HOUR, ?, bucket_start), '.implode(', ', array_fill(0, count($hours), '?')).') - 1',
            [StatsJob::at($this->starts[0]), ...$hours],
        ];
    }

    private static function fixed(int $size, int $fromMs, int $toMs): self
    {
        $first = self::floor($fromMs, $size);
        $end = -self::floor(-$toMs, $size);

        return new self(array_map(fn (int $i): int => $first + $i * $size, range(0, intdiv($end - $first, $size) - 1)), $end, null, $size);
    }

    /** @param  array{string, string}  $step */
    private static function calendar(array $step, int $fromMs, int $toMs, \DateTimeZone $zone): self
    {
        [$first, $next] = $step;

        // The dates are walked in UTC, where every day is 24 hours, and each is then placed in the zone.
        $begins = fn (\DateTimeImmutable $date): int => self::floor(
            (new \DateTimeImmutable('today', $zone))->setDate(...array_map(intval(...), explode('-', $date->format('Y-n-j'))))
                ->setTime(0, 0)->getTimestamp() * 1000, Collector::HOUR_MS,
        );
        $local = (new \DateTimeImmutable('@'.self::floor($fromMs, 1000) / 1000))->setTimezone($zone)->format('Y-m-d');
        $date = (new \DateTimeImmutable($local, new \DateTimeZone('UTC')))->modify($first);

        // In a half-hour zone the next day's rounded start can come before its local midnight, and `from` between.
        while ($begins($date->modify($next)) <= $fromMs) {
            $date = $date->modify($next);
        }

        $starts = $dates = [];

        for (; $begins($date) < $toMs; $date = $date->modify($next)) {
            $starts[] = $begins($date);
            $dates[] = $date->format('Y-m-d');
        }

        return new self($starts, $begins($date), $dates, null);
    }

    private static function floor(int $ms, int $size): int
    {
        return (int) floor($ms / $size) * $size;
    }
}
