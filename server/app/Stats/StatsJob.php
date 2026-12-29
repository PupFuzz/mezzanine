<?php

namespace App\Stats;

use App\Fold\Clock;
use App\Sweep\PlaneClock;
use App\Sweep\Purge;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * The runs of `mezzanine:stats` (`docs/design/plan-16028-stats.md §§ 5.2–5.5`): the scheduled one, which
 * moves the position `stats_collected_through` forward; a repair, which computes a stretch again; and the
 * skip, which moves the position past a stretch that cannot be collected and records it as a gap.
 *
 * A bucket's rows are replaced and never added to, in the transaction that moves the position, so a run
 * that dies leaves nothing half-done and one that computes a bucket again leaves the same rows.
 */
final class StatsJob
{
    /** Two hours: a job that was down catches up over several runs, and no run is long. */
    public const RUN_BUCKETS = 24;

    /** A repair's step. Each is one transaction. */
    private const REPAIR_BUCKETS = 288;

    /** A bucket is collected once it is this far past, so that what arrived in it has been committed. */
    private const SETTLE_MS = 60_000;

    private const HOUR_MS = 3_600_000;

    private const INSERT_ROWS = 500;

    public function __construct(private readonly Collector $collector) {}

    /**
     * One scheduled run.
     *
     * @return array{int, int}|null the stretch collected, or null when there was none
     */
    public function run(): ?array
    {
        return $this->alone(function (): ?array {
            $from = $this->position() ?? $this->firstBucket();
            $to = $from === null ? null : min($this->settled(), $from + self::RUN_BUCKETS * Collector::BUCKET_MS);

            if ($from === null || $from >= $to) {
                $this->stampRun();

                return null;
            }

            $this->store($from, $to, function () use ($to): void {
                PlaneClock::stamp(PlaneClock::STATS_THROUGH, Clock::fromMs($to));
                $this->stampRun();
            });

            return [$from, $to];
        });
    }

    /**
     * Compute `[$fromMs, $toMs)` again, widened to whole buckets and cut at the position: what is after it is
     * the scheduled runs' to collect.
     *
     * @return array{int, int} the stretch computed
     *
     * @throws StatsRefused
     */
    public function repair(int $fromMs, int $toMs): array
    {
        $from = self::floor($fromMs);
        $to = min(self::floor($toMs + Collector::BUCKET_MS - 1), $this->position() ?? 0);

        if ($from >= $to) {
            throw new StatsRefused('nothing to repair: --from must be before --to, and before the time collected so far ('
                .(PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH) ?? 'none').').');
        }

        $earliest = $this->earliestWhole();

        if ($earliest === null || $from < $earliest) {
            throw new StatsRefused('the reports of that time are no longer all held. The earliest --from is '
                .($earliest === null ? 'none: no report is held' : Clock::fromMs($earliest)).'.');
        }

        for ($at = $from; $at < $to; $at = $end) {
            $end = min($to, $at + self::REPAIR_BUCKETS * Collector::BUCKET_MS);
            $this->alone(fn () => $this->store($at, $end, fn () => $this->closeGaps($at, $end)));
        }

        return [$from, $to];
    }

    /**
     * Move the position to `$toMs`, rounded down to a bucket, and record what it passed over as a gap.
     *
     * @return array{int, int} the gap
     *
     * @throws StatsRefused
     */
    public function skipTo(int $toMs): array
    {
        return $this->alone(function () use ($toMs): array {
            $from = $this->position() ?? $this->firstBucket();
            $to = self::floor($toMs);

            if ($from === null || $to <= $from || $to > $this->settled()) {
                throw new StatsRefused(sprintf(
                    'cannot skip to %s: give a time after %s and no later than %s.',
                    Clock::fromMs($to), $from === null ? 'the first report' : Clock::fromMs($from), Clock::fromMs($this->settled()),
                ));
            }

            DB::transaction(function () use ($from, $to): void {
                DB::table('stats_gaps')->insert(['from_at' => self::at($from), 'to_at' => self::at($to), 'reason' => 'skip_to']);
                PlaneClock::stamp(PlaneClock::STATS_THROUGH, Clock::fromMs($to));
            });

            return [$from, $to];
        });
    }

    /** Replace every row of `[$from, $to)`, and of the hours it touches, in one transaction with `$also`. */
    private function store(int $from, int $to, callable $also): void
    {
        $stretch = $this->collector->collect($from, $to);

        DB::transaction(function () use ($stretch, $from, $to, $also): void {
            $coverage = [];

            for ($bucket = $from; $bucket < $to; $bucket += Collector::BUCKET_MS) {
                $coverage[] = ['bucket_start' => self::at($bucket), 'collected_ms' => Collector::BUCKET_MS];
            }

            foreach ([
                'stats_5m' => $stretch->rows(self::at(...)),
                'stats_dim_5m' => $stretch->labelRows(self::at(...)),
                'stats_coverage_5m' => $coverage,
            ] as $table => $rows) {
                $this->within($table, $from, $to)->delete();

                foreach (array_chunk($rows, self::INSERT_ROWS) as $chunk) {
                    DB::table($table)->insert($chunk);
                }
            }

            $this->sumHours($from - $from % self::HOUR_MS, $to + (self::HOUR_MS - $to % self::HOUR_MS) % self::HOUR_MS);

            $also();
        });
    }

    private function sumHours(int $from, int $to): void
    {
        foreach ([
            ['stats_1h', 'stats_5m', ['seat_ref'], Stretch::MEASURES],
            ['stats_dim_1h', 'stats_dim_5m', ['seat_ref', 'dim', 'label'], ['n', 'ms']],
        ] as [$hours, $buckets, $keys, $sums]) {
            $this->within($hours, $from, $to)->delete();

            DB::table($hours)->insertUsing(
                ['bucket_start', ...$keys, ...$sums],
                $this->within($buckets, $from, $to)
                    ->selectRaw("DATE_FORMAT(bucket_start, '%Y-%m-%d %H:00:00') AS hour_start")->addSelect($keys)
                    ->selectRaw(implode(', ', array_map(fn (string $sum): string => "SUM({$sum})", $sums)))
                    ->groupBy('hour_start', ...$keys),
            );
        }
    }

    private function within(string $table, int $from, int $to): Builder
    {
        return DB::table($table)->where('bucket_start', '>=', self::at($from))->where('bucket_start', '<', self::at($to));
    }

    /** Take `[$from, $to)` out of every gap it touches; what is left of one on either side stays a gap. */
    private function closeGaps(int $from, int $to): void
    {
        $gaps = DB::table('stats_gaps')->where('from_at', '<', self::at($to))->where('to_at', '>', self::at($from));

        foreach ((clone $gaps)->get() as $gap) {
            DB::table('stats_gaps')->where('from_at', $gap->from_at)->delete();

            foreach ([[$gap->from_at, self::at($from)], [self::at($to), $gap->to_at]] as [$a, $b]) {
                if ($a < $b) {
                    DB::table('stats_gaps')->insert(['from_at' => $a, 'to_at' => $b, 'reason' => $gap->reason]);
                }
            }
        }
    }

    /** One run at a time, waited for: two would each replace the other's buckets and move the position from the same place. */
    private function alone(callable $work): mixed
    {
        $lock = 'mezzanine_stats:'.DB::connection()->getDatabaseName();

        if ((int) DB::scalar('SELECT GET_LOCK(?, 10)', [$lock]) !== 1) {
            throw new StatsRefused('another mezzanine:stats is running. Try again when it has finished.');
        }

        try {
            return $work();
        } finally {
            DB::scalar('SELECT RELEASE_LOCK(?)', [$lock]);
        }
    }

    private function stampRun(): void
    {
        PlaneClock::stamp(PlaneClock::STATS, Clock::sql(now()));
    }

    private function position(): ?int
    {
        return Clock::toMs(PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH));
    }

    /** The end of the newest bucket that can be collected now. */
    private function settled(): int
    {
        return self::floor(Clock::toMs(Clock::sql(now())) - self::SETTLE_MS);
    }

    /** The bucket of the oldest report held, where the first fill starts. */
    private function firstBucket(): ?int
    {
        $oldest = Clock::toMs(DB::table('events')->min('received_at'));

        return $oldest === null ? null : self::floor($oldest);
    }

    /** The first bucket no purge can have taken a part of. */
    private function earliestWhole(): ?int
    {
        $first = $this->firstBucket();
        $purged = Clock::toMs(Clock::sql(now()->subDays(Purge::RETENTION_DAYS)));

        return $first !== null && $first < $purged ? $first + Collector::BUCKET_MS : $first;
    }

    private static function floor(int $ms): int
    {
        return $ms - $ms % Collector::BUCKET_MS;
    }

    /** A bucket's start as its column holds it. */
    private static function at(int $ms): string
    {
        return substr(Clock::fromMs($ms), 0, 19);
    }
}
