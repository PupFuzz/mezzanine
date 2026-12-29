<?php

namespace App\Stats;

use App\Fold\Clock;
use App\Sweep\Purge;

/**
 * One request for `GET /api/stats/series`, checked (`docs/design/plan-16028-stats.md §§ 9.1, 9.3`).
 *
 * ⛔ WHAT LEAVES HERE FOR A QUERY IS A NUMBER THIS SERVER COMPUTED OR A NAME FROM A LIST BELOW, never a string
 * the request carried. A refusal repeats nothing the request said, so the one for an agent an observer may not
 * see reads the same as the one for an agent that never was.
 */
final class SeriesQuery
{
    /**
     * `by` => the measures it admits, each with the column that holds it. `docs/design/plan-16028-stats.md § 9.1`
     * carries the same table and `TheStatsApiMatchesTheDocumentTest` compares the two.
     */
    public const BREAKDOWNS = [
        'error' => ['turns_errored' => 'n'],
        'helper_type' => ['helpers_started' => 'n', 'helper_ms' => 'ms'],
        'model' => ['samples' => 'n'],
    ];

    /** Step => the longest range one request may ask for. */
    public const LONGEST = ['5m' => '7 days', '1h' => '92 days', '1d' => '800 days', '1w' => '5 years', '1mo' => '10 years'];

    /**
     * @param  array<string, string>  $measures  measure => the column that holds it
     * @param  list<int>|null  $seatRefs  null for every agent
     */
    private function __construct(
        public readonly string $step,
        public readonly string $tz,
        public readonly Grid $grid,
        public readonly string $by,
        public readonly array $measures,
        public readonly ?array $seatRefs,
    ) {}

    /**
     * @param  array<string, mixed>  $given  the query string
     *
     * @throws StatsRefused
     */
    public static function from(array $given, Agents $agents): self
    {
        $step = self::oneOf($given, 'step', array_keys(self::LONGEST));
        $by = self::oneOf(['by' => 'total', ...$given], 'by', ['total', 'agent', ...array_keys(self::BREAKDOWNS)]);
        $measures = self::measures($given, $by);

        $tz = $given['tz'] ?? 'UTC';
        $zone = self::zone($tz);

        [$fromMs, $toMs] = self::range($given);

        if ($toMs > self::later($fromMs, self::LONGEST[$step])) {
            throw new StatsRefused(sprintf('A `%s` request covers at most %s. Ask for a shorter range or a longer step.', $step, self::LONGEST[$step]), longerStep: true);
        }

        $grid = Grid::of($step, $fromMs, $toMs, $zone);
        $kept = now()->subDays(Purge::STATS_5M_RETENTION_DAYS);

        if ($step === '5m' && $grid->starts[0] < Clock::toMs(Clock::sql($kept))) {
            throw new StatsRefused('Detail before '.$kept->format('Y-m-d H:i').' UTC is kept by the hour. Ask for a later range or the `1h` step.', longerStep: true);
        }

        return new self($step, $tz, $grid, $by, $measures, self::seatRefs($given, $agents));
    }

    /** @throws StatsRefused */
    private static function zone(mixed $tz): \DateTimeZone
    {
        try {
            // Old names too, where this host's zone database has them: a browser may answer one (Asia/Calcutta).
            if (in_array($tz, \DateTimeZone::listIdentifiers(\DateTimeZone::ALL_WITH_BC), true)) {
                return new \DateTimeZone($tz);
            }
        } catch (\DateInvalidTimeZoneException) {
            // PHP lists every file of the host's zone database, and `leapseconds` is one that holds no zone.
        }

        throw new StatsRefused('`tz` must be an IANA time zone name this server knows, such as Europe/London.');
    }

    /**
     * `from` and `to`, in ms.
     *
     * @param  array<string, mixed>  $given
     * @return array{int, int}
     *
     * @throws StatsRefused
     */
    public static function range(array $given): array
    {
        try {
            [$from, $to] = array_map(
                fn (string $name): int => Clock::toMs(Clock::fromWire(is_string($given[$name] ?? null) ? $given[$name] : '')),
                ['from', 'to'],
            );
        } catch (\InvalidArgumentException) {
            throw new StatsRefused('`from` and `to` must be UTC times written like 2026-12-28T14:00:00.000Z.');
        }

        return $from < $to ? [$from, $to] : throw new StatsRefused('`from` must be before `to`.');
    }

    /**
     * @param  array<string, mixed>  $given
     * @param  list<string>  $allowed
     */
    private static function oneOf(array $given, string $name, array $allowed): string
    {
        $value = $given[$name] ?? null;

        return in_array($value, $allowed, true) ? $value : throw new StatsRefused("`{$name}` must be one of: ".implode(', ', $allowed).'.');
    }

    /**
     * @param  array<string, mixed>  $given
     * @return array<string, string>
     */
    private static function measures(array $given, string $by): array
    {
        $admitted = self::BREAKDOWNS[$by] ?? array_combine(Stretch::MEASURES, Stretch::MEASURES);
        $names = is_string($given['measures'] ?? null) ? explode(',', $given['measures']) : [];

        if ($names === [] || array_diff($names, array_keys($admitted)) !== []) {
            throw new StatsRefused("With `by={$by}`, `measures` must be a comma-separated list of: ".implode(', ', array_keys($admitted)).'.');
        }

        return array_intersect_key($admitted, array_flip($names));
    }

    /**
     * @param  array<string, mixed>  $given
     * @return list<int>|null
     */
    private static function seatRefs(array $given, Agents $agents): ?array
    {
        if (! array_key_exists('agents', $given)) {
            return null;
        }

        return (is_string($given['agents']) ? $agents->refs(explode(',', $given['agents'])) : null)
            ?? throw new StatsRefused('`agents` must be a comma-separated list of agents that `GET /api/stats/agents` lists.', everyAgent: true);
    }

    /** The time `$length` after `$ms`, by the calendar. */
    private static function later(int $ms, string $length): int
    {
        return (int) (new \DateTimeImmutable(Clock::fromMs($ms), new \DateTimeZone('UTC')))->modify('+'.$length)->format('Uv');
    }
}
