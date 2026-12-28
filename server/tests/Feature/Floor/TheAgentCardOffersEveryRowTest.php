<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **Every row of recent activity stays in reach of the agent card** — `docs/design/FLOOR.md` § 4.3: the newest five, and
 * *Older activity* while there is a row the card does not draw. The page's own wiring over the served page, stepped through
 * by `panel-keyboard-probe.mjs`.
 */
class TheAgentCardOffersEveryRowTest extends TestCase
{
    use RefreshDatabase;
    use StepsThroughTheFloorPage;

    private const OPEN = ['the page loads', 'the desk is opened from the drawing', 'the page repaints'];

    /** By name: the rows the first page holds, whether the server has another of three, and `[rows drawn, offered]` open and after each press. */
    private const PAGES = [
        'twelve rows, all the server has' => [12, false, [[5, true], [12, false]]],
        'twelve rows and a page after them' => [12, true, [[5, true], [12, true], [15, false]]],
        'five rows' => [5, false, [[5, false]]],
        'five rows and a page after them' => [5, true, [[5, true], [8, false]]],
        'none' => [0, false, [[0, false]]],
    ];

    #[DataProvider('pages')]
    public function test_older_activity_reaches_every_row(int $held, bool $next, array $expected): void
    {
        $this->assertSame($expected, $this->drawn($held, $next, count($expected) - 1));
    }

    /** @return array<string, array{int, bool, list<array{int, bool}>}> */
    public static function pages(): array
    {
        return self::PAGES;
    }

    /** Another desk's card, and this one's when it is opened again, starts at the newest rows. */
    public function test_a_card_opened_again_starts_at_the_newest_rows(): void
    {
        $seen = $this->steps([...self::OPEN, 'Older activity is pressed', 'Close is pressed', 'the desk is opened from the drawing', 'the page repaints again'],
            answers: [self::TIMELINE => $this->rows(12, null)]);

        $this->assertSame([12, 5], [count($seen[3]['activity']), count(end($seen)['activity'])]);
    }

    /** Details names a failure of its own readings, and not the activity's, which says its own in the open. */
    public function test_details_is_named_for_its_own_failure_alone(): void
    {
        $detail = ['seat_id' => self::SEAT, 'server_time' => '2026-08-23T14:23:14.400Z', 'detail' => ['open_calls' => [], 'counters' => []]];
        $named = fn (array $answers): string => last($this->steps(self::OPEN, answers: $answers))['details'];

        $this->assertSame('technical readings', $named([self::DETAIL => $detail]));
        $this->assertSame('technical readings', $named([self::DETAIL => $detail, self::TIMELINE => null]));
        $this->assertSame('some readings could not be loaded', $named([self::DETAIL => null]));
    }

    /** ⛔ THE CONTROLS — each plants one defect in the shipped modules and watches its page change. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        foreach ([
            'the button by the server alone' => ['twelve rows, all the server has', ['../drilldown/card-model.js', 'more: shown.length < events.length || next !== null', 'more: next !== null']],
            'the button by the rows held alone' => ['five rows and a page after them', ['../drilldown/card-model.js', 'more: shown.length < events.length || next !== null', 'more: shown.length < events.length']],
            'a first press that skips the rows held' => ['twelve rows and a page after them', ['../drilldown/drilldown-panel.js', "        if (unseen) {\n            return;\n        }\n", '']],
        ] as $name => [$page, $plant]) {
            [$held, $next, $expected] = self::PAGES[$page];

            $this->assertNotSame($expected, $this->drawn($held, $next, count($expected) - 1, $this->mutatedModules($plant)), "CONTROL ({$name}) did not bite");
        }
    }

    /** @return list<array{int, bool}> */
    private function drawn(int $held, bool $next, int $presses, ?string $dir = null): array
    {
        $seen = $this->steps([...self::OPEN, ...array_fill(0, $presses, 'Older activity is pressed')], dir: $dir,
            answers: [self::TIMELINE => $this->rows($held, $next ? 'page-2' : null), self::TIMELINE.'&before=page-2' => $this->rows(3, null)]);

        return array_map(static fn (array $step): array => [count($step['activity']), $step['older']], array_slice($seen, 2));
    }

    /** @return array{events: list<array<string, string>>, next_before: string|null} */
    private function rows(int $count, ?string $next): array
    {
        return ['events' => array_fill(0, $count, ['kind' => 'tool.start', 'event_time' => '2026-08-23T14:23:09.000Z', 'received_at' => '2026-08-23T14:23:10.000Z']), 'next_before' => $next];
    }
}
