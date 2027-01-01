<?php

namespace Tests\Unit;

use App\Stats\SeriesQuery;
use App\Stats\Stretch;
use PHPUnit\Framework\TestCase;

/**
 * What `GET /api/stats/series` admits is what `docs/design/plan-16028-stats.md` says it does: § 9.1's table of
 * measures by `by`, § 4.3's columns behind its first row, and § 9.3's longest ranges.
 */
class TheStatsApiMatchesTheDocumentTest extends TestCase
{
    public function test_the_measures_each_by_admits(): void
    {
        $documented = [];

        foreach ($this->rows('9.1', '/^\| (`by=[^|]+) \| ([^|]+) \|/m') as [, $by, $measures]) {
            $documented[$by] = $this->names($measures);
        }

        $this->assertSame([], $documented['`by=total`, `by=agent`'] ?? null, 'the row that points at § 4.3 names no measure of its own');
        unset($documented['`by=total`, `by=agent`']);

        $admitted = [];

        foreach (SeriesQuery::BREAKDOWNS as $by => $measures) {
            $admitted["`by={$by}`"] = array_keys($measures);
        }

        $this->assertSame($admitted, $documented);
    }

    public function test_the_columns_a_total_admits(): void
    {
        $documented = array_merge(...array_map(fn (array $row): array => $this->names($row[1]), $this->rows('4.3', '/^\| (`[a-z_]+`) \| (?:time|count)/m')));

        $this->assertEqualsCanonicalizing(Stretch::MEASURES, $documented);
    }

    public function test_the_longest_range_of_each_step(): void
    {
        $documented = [];

        foreach ($this->rows('9.3', '/^\| `(\w+)` \| (\d+ \w+)/m') as [, $step, $longest]) {
            $documented[$step] = $longest;
        }

        $this->assertSame(SeriesQuery::LONGEST, $documented);
    }

    /** @return list<array<int, string>> every match of `$row` in one section of the document */
    private function rows(string $section, string $row): array
    {
        $doc = (string) file_get_contents(__DIR__.'/../../../docs/design/plan-16028-stats.md');
        $this->assertSame(1, preg_match('/^### '.preg_quote($section, '/').' .*?(?=^##)/ms', $doc, $found), "no § {$section} to read");
        $this->assertNotSame(0, preg_match_all($row, $found[0], $rows, PREG_SET_ORDER), "§ {$section} has no row this test can read");

        return $rows;
    }

    /** @return list<string> */
    private function names(string $cell): array
    {
        preg_match_all('/`([a-z_]+)`/', $cell, $names);

        return $names[1];
    }
}
