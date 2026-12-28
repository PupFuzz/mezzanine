<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The control of a test that compares a shipped module's answers with a table of cases: each of `plants()` puts one defect
 * in a copy of the modules, and the case it names must be among the defects that copy shows. The using class drives the
 * modules through `DrivesAShippedClientModule`.
 */
trait PlantsBreakTheirOwnCase
{
    /** @return array<string, array{list<string>, string}> by name: `mutatedModules()`'s edit, and the case it breaks */
    abstract public static function plants(): array;

    /** @return array<string, string> the answers that are not the expected ones, by case; `null` reads the shipped modules */
    abstract private function defects(?string $floorDir = null): array;

    /** @param list<string> $edit */
    #[DataProvider('plants')]
    public function test_red_a_planted_defect_breaks_its_own_case(array $edit, string $broken): void
    {
        $this->assertArrayHasKey($broken, $this->defects($this->mutatedModules($edit)));
    }

    /**
     * `picture()` answering *live* from the last stream message, whether or not a floor has been read.
     *
     * @return list<string>
     */
    private static function liveReadOffTheFeedAlone(): array
    {
        return ['status-strip.js', '    const refused = ', "    if (feedStatus(feed) === LIVE) {\n        return 'live';\n    }\n\n    const refused = "];
    }
}
