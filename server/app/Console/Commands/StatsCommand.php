<?php

namespace App\Console\Commands;

use App\Console\UtcTimeOption;
use App\Fold\Clock;
use App\Stats\StatsJob;
use App\Stats\StatsRefused;
use App\Sweep\PlaneClock;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 2.1`'s **stats** process: a scheduled command, every five minutes
 * (`routes/console.php`). With no option it collects what has passed since the last run, two hours at
 * most, and on a host that has never run it starts at the oldest report held.
 */
class StatsCommand extends Command
{
    protected $signature = 'mezzanine:stats
        {--from= : compute again from this UTC time; needs --to}
        {--to= : compute again up to this UTC time; needs --from}
        {--skip-to= : give up on what is not collected before this UTC time, and record it as a gap}
        {--status : print how far collection has got, and change nothing}';

    protected $description = 'Collect the long-term stats of agents and helpers (docs/design/plan-16028-stats.md § 5)';

    public function handle(StatsJob $job): int
    {
        if ($this->option('status')) {
            return $this->status();
        }

        $times = [];

        foreach (['from', 'to', 'skip-to'] as $name) {
            $given = $this->option($name);
            $times[$name] = $given === null ? null : Clock::toMs(UtcTimeOption::sql($given));

            if ($given !== null && $times[$name] === null) {
                $this->error(UtcTimeOption::refusal('--'.$name));

                return self::INVALID;
            }
        }

        if (($times['from'] === null) !== ($times['to'] === null) || ($times['from'] !== null && $times['skip-to'] !== null)) {
            $this->error('give --from and --to together, or --skip-to alone.');

            return self::INVALID;
        }

        try {
            [$done, $stretch] = match (true) {
                $times['skip-to'] !== null => ['skipped', $job->skipTo($times['skip-to'])],
                $times['from'] !== null => ['computed again', $job->repair($times['from'], $times['to'])],
                default => ['collected', $job->run()],
            };
        } catch (StatsRefused $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info($stretch === null
            ? 'nothing to collect yet'
            : sprintf('%s %s to %s UTC', $done, Clock::fromMs($stretch[0]), Clock::fromMs($stretch[1])));

        return self::SUCCESS;
    }

    private function status(): int
    {
        $this->line('collection         '.PlaneClock::statsHealth(Clock::toMs(Clock::sql(now()))));
        $this->line('last run           '.(PlaneClock::lastRunAt(PlaneClock::STATS) ?? 'never'));
        $this->line('collected from     '.(DB::table('stats_coverage_5m')->min('bucket_start') ?? 'nothing yet'));
        $this->line('collected through  '.(PlaneClock::lastRunAt(PlaneClock::STATS_THROUGH) ?? 'nothing yet'));

        foreach (DB::table('stats_gaps')->orderBy('from_at')->get() as $gap) {
            $this->line(sprintf('not collected      %s to %s (%s)', $gap->from_at, $gap->to_at, $gap->reason));
        }

        return self::SUCCESS;
    }
}
