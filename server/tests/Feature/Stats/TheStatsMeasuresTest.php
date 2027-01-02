<?php

namespace Tests\Feature\Stats;

use App\Stats\SeriesQuery;
use App\Stats\Stretch;
use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * What the Stats page's other charts make of the answers they are drawn from — `public/js/stats/stats-measures.js`,
 * `stats-hours.js` and the shapes of `stats-panel-view.js` (`docs/design/plan-16028-stats.md` §§ 4.3, 8, 10.2).
 */
class TheStatsMeasuresTest extends TestCase
{
    use AnswersAsTheSeriesRead;
    use DrivesAShippedClientModule;

    private string $zone = 'UTC';

    protected function moduleDir(): string
    {
        return $this->jsRoot().'/stats';
    }

    protected function probeScript(): string
    {
        return __DIR__.'/stats-probe.mjs';
    }

    protected function probeZone(): ?string
    {
        return $this->zone;
    }

    public function test_the_page_asks_for_measures_the_server_admits(): void
    {
        $out = $this->probe(['total' => ['MEASURES'], 'breakdowns' => ['BREAKDOWNS']]);

        $this->assertSame([], array_diff($out['total'], Stretch::MEASURES));

        foreach ($out['breakdowns'] as ['by' => $by, 'measures' => $measures]) {
            $this->assertSame([], array_diff($measures, array_keys(SeriesQuery::BREAKDOWNS[$by])), $by);
        }
    }

    // ── where the time went ──────────────────────────────────────────────────────────────────

    public function test_present_time_that_is_no_named_state_is_unsure(): void
    {
        $h = self::HOUR_MS;
        $states = fn (?string $modules = null): array => array_column(
            $this->charts($this->answer([['2026-12-28T14:00:00.000Z', $h, $h, 0, 0, 0, $h]]), modules: $modules)['states']['lanes'], 'values', 'key',
        );

        $this->assertSame(['working' => [0], 'idle' => [0], 'blocked' => [0], 'stalled' => [0], 'unsure' => [1]], $states());
        $this->assertNotSame([1], $states($this->mutatedModules(['stats-measures.js', '=> seen - sums.working_ms[i]', '=> 0 * seen - sums.working_ms[i]']))['unsure'],
            'CONTROL: present time in no state went unseen');
    }

    public function test_away_is_drawn_for_one_agent_and_never_for_a_fleet(): void
    {
        $h = self::HOUR_MS;
        $answer = $this->answer([
            ['2026-12-28T14:00:00.000Z', $h, $h, $h / 2, 0, 1, $h / 2], ['2026-12-28T15:00:00.000Z', $h, 0, null, null, null, null], ['2026-12-28T16:00:00.000Z', $h, $h / 2, $h / 2, 0, 1, $h / 2],
        ]);
        $lanes = fn (?array $agents): array => $this->charts($answer, $agents)['states']['lanes'];
        $one = array_column($lanes(['pip']), null, 'name');

        $this->assertSame([0.5, null, 0], $one['away']['values'], 'of the time that was collected, and of the last hour only half was');
        $this->assertSame(['share', '33%', '67%'], [$one['away']['unit'], $one['away']['whole'], $one['working']['whole']]);

        foreach ([null, ['pip', 'quill'], ['_retired']] as $several) {
            $this->assertNotContains('away', array_column($lanes($several), 'name'));
        }
    }

    public function test_the_stack_stands_on_the_foot_in_the_legends_order_and_leaves_out_what_was_not_collected(): void
    {
        $h = self::HOUR_MS;
        $answer = $this->answer([
            ['2026-12-28T14:00:00.000Z', $h, $h, $h / 2, 0, 1, $h], ['2026-12-28T15:00:00.000Z', $h, 0, null, null, null, null], ['2026-12-28T16:00:00.000Z', $h, $h / 2, $h, 0, 2, $h],
        ]);
        $shapes = $this->probe($this->calls($answer) + ['stack' => ['stackDrawing', ['$' => 'charts', 'at' => 'states'], 353]])['stack']['shapes'];
        $bars = array_values(array_filter($shapes, fn (array $s): bool => str_starts_with($s['attrs']['class'] ?? '', 'stats-stack')));

        // Bands of 100 px from x = 39, and a value axis of 172 px from 0 to 2: half an agent working and half unsure; then two working.
        $this->assertSame([
            ['stats-stack', 42, 141, 43, 'url(#stats-state-working)'],
            ['stats-stack', 42, 98, 43, 'url(#stats-state-unsure)'],
            ['stats-stack partial', 242, 12, 172, 'url(#stats-state-working)'],
        ], array_map(fn (array $s): array => [$s['attrs']['class'], $s['attrs']['x'], $s['attrs']['y'], $s['attrs']['height'], $s['attrs']['fill']], $bars));
        $this->assertCount(1, array_filter($shapes, fn (array $s): bool => ($s['attrs']['class'] ?? '') === 'stats-sheet'));
    }

    public function test_the_time_labels_stand_on_the_main_charts_buckets_after_it_was_panned(): void
    {
        $day = 24 * self::HOUR_MS;
        $answer = ['step' => '1d'] + $this->answer(array_map(fn (int $d): array => [sprintf('2026-12-%02dT00:00:00.000Z', $d), $day, $day, $day, 0, 1, $day], range(15, 26)));
        $answer['buckets'] = array_map(fn (array $b): array => $b + ['label_date' => substr($b['start'], 0, 10)], $answer['buckets']);
        $labels = function (?string $modules = null) use ($answer): array {
            // A bucket after the first one held, as a pan leaves the window.
            $panned = ['number' => 1] + $this->probe(['chart' => ['mainChart', $answer, ['filtered' => false]]])['chart'];
            $out = $this->probe(['charts' => ['totalCharts', $panned, $answer, null], 'main' => ['chartShapes', $panned, ['width' => 248, 'height' => 280]], 'stack' => ['stackDrawing', ['$' => 'charts', 'at' => 'states'], 248]], $modules);

            return array_map(fn (array $shapes): array => array_column(array_filter($shapes, fn (array $s): bool => ($s['attrs']['text-anchor'] ?? '') === 'middle'), 'text'), [$out['main'], $out['stack']['shapes']]);
        };

        $this->assertSame([['18 Dec', '22 Dec', '26 Dec'], ['18 Dec', '22 Dec', '26 Dec']], $labels());
        $this->assertNotSame(...[...$labels($this->mutatedModules(['stats-measures.js', 'step, number, buckets, sheets, none', 'step, buckets, sheets, none'])), 'CONTROL: labels on other buckets than the main chart\'s went unseen']);
    }

    public function test_a_time_label_at_either_edge_of_a_chart_stands_whole_in_it_and_clear_of_the_next(): void
    {
        // 7.4 px a letter is "May 2026" at 12 px in DejaVu Sans, a wide face the browser may fall back to.
        $cutOrMet = function (array $chart, int $width, ?string $modules = null): array {
            $drawn = $this->probe(['main' => ['chartShapes', $chart, ['width' => $width, 'height' => 280]], 'stack' => ['stackDrawing', $chart, $width], 'lanes' => ['laneDrawing', $chart, $width, 'dust']], $modules);
            $wrong = [];

            foreach (['main' => $drawn['main'], 'stack' => $drawn['stack']['shapes'], 'lanes' => $drawn['lanes']['shapes']] as $which => $shapes) {
                $labels = array_filter($shapes, fn (array $s): bool => ($s['attrs']['text-anchor'] ?? '') === 'middle' && ! isset($s['attrs']['class']));
                $this->assertGreaterThan(1, count($labels));
                $end = 0;

                foreach ($labels as ['text' => $text, 'attrs' => ['x' => $x]]) {
                    $half = strlen($text) * 7.4 / 2;
                    $wrong = [...$wrong, ...$x - $half < $end || $x + $half > $width ? ["{$which}: {$text}"] : []];
                    $end = $x + $half;
                }
            }

            return $wrong;
        };
        $chart = fn (string $step, array $labels): array => ['step' => $step, 'number' => 0, 'most' => 1, 'unit' => 'agents', 'sheets' => [], 'name' => '',
            'lanes' => [['key' => 'working', 'name' => 'a', 'values' => array_fill(0, count($labels), 1), 'whole' => '1', 'most' => 1, 'peak' => null]],
            'buckets' => array_map(fn (string $label, int $i): array => ['label' => $label, 'minutes' => $i % 24 * 60, 'working' => 1, 'helpers' => 1, 'worked' => 1, 'partial' => false, 'absent' => null], $labels, array_keys($labels))];
        // On a phone: a week of hours from a midnight; 19 months, whose last bucket has a label; two years of months, and ten.
        $week = $chart('1h', array_map(fn (int $i): string => sprintf('%d Dec', 24 + intdiv($i, 24)), range(0, 168)));
        $months = fn (int $count): array => $chart('1mo', array_map(fn (int $i): string => ($i % 12 === 9 ? 'Sept' : 'Dec').' '.(2016 + intdiv($i, 12)), range(0, $count - 1)));

        foreach ([342, 382] as $width) {
            $this->assertSame([], [...$cutOrMet($week, $width), ...$cutOrMet($months(19), $width), ...$cutOrMet($months(25), $width), ...$cutOrMet($months(119), $width)]);
        }

        // Being moved, the last label's bucket about to leave at the right.
        $this->assertSame([], $cutOrMet(['lead' => 0, 'shown' => 18.6] + $months(19), 342));

        $centred = $this->mutatedModules(['stats-scale.js', 'inside: (x, half) => clamp(x, half, width - half)', 'inside: (x) => x']);
        $this->assertSame(['lanes: 24 Dec'], $cutOrMet($week, 342, $centred), 'CONTROL: a label cut at the left edge went unseen');
        $this->assertContains('main: Dec 2017', $cutOrMet($months(19), 342, $centred), 'CONTROL: a label cut at the right edge went unseen');
        $this->assertNotSame([], $cutOrMet($months(119), 342, $this->mutatedModules(['stats-view.js', 'MONTH_WIDTH = 80', 'MONTH_WIDTH = 64'])), 'CONTROL: two labels that meet went unseen');
    }

    public function test_a_value_figure_is_whole_in_its_drawing_and_every_charts_bands_begin_at_one_place(): void
    {
        $chart = fn (int $most): array => ['step' => '1d', 'number' => 0, 'most' => $most, 'unit' => 'agents', 'sheets' => [], 'name' => '', 'buckets' => [], 'lanes' => []];
        $drawn = fn (?string $modules = null): array => $this->probe(array_merge(...array_map(fn (int $most): array => [
            "main {$most}" => ['chartShapes', $chart($most), ['width' => 342, 'height' => 280]], "stack {$most}" => ['stackDrawing', $chart($most), 342],
        ], [3, 1000, 8000, 120_000])), $modules);
        $shapesOf = fn (array $drawing): array => $drawing['shapes'] ?? $drawing;
        // 7.64 px is a digit at 12 px in DejaVu Sans, a wide face the browser may fall back to; its "k" is narrower.
        $long = fn (string $text): float => strlen($text) * 7.64;
        $cut = fn (array $drawings): array => array_values(array_unique(array_merge(...array_map(fn (array $d): array => array_column(array_filter($shapesOf($d),
            fn (array $s): bool => ($s['attrs']['text-anchor'] ?? '') === 'end' && $s['attrs']['x'] < $long($s['text'])), 'text'), array_values($drawings)))));
        $shipped = $drawn();

        $this->assertContains('150k', array_column($shapesOf($shipped['main 120000']), 'text'));
        $this->assertSame([], $cut($shipped));
        $this->assertCount(1, array_unique(array_merge(...array_map(fn (array $d): array => array_column(array_column(array_filter($shapesOf($d), fn (array $s): bool => ($s['attrs']['class'] ?? '') === 'stats-rule'), 'attrs'), 'x1'), array_values($shipped)))));
        $this->assertContains('1000', $cut($drawn($this->mutatedModules(['stats-view.js', 'left: Math.ceil(FIGURE_GAP + 4 * FIGURE)', 'left: 34']))), 'CONTROL: a figure cut at the edge went unseen');
    }

    public function test_a_dust_sheet_says_its_short_words_where_its_long_ones_would_run_over_its_neighbour(): void
    {
        $words = 'not collected — counting began Tue 15 Dec, 01:00';
        $said = fn (int $width, ?string $modules = null): string => $this->probe([
            'scale' => ['chartScale', 1, 1, ['left' => 18, 'top' => 0, 'width' => $width, 'height' => 34]],
            'sheet' => ['sheetShapes', ['why' => 'before', 'from' => 0, 'to' => 1, 'words' => $words, 'short' => 'not collected'], ['$' => 'scale'], ['top' => 0, 'height' => 34]],
        ], $modules)['sheet'][1]['text'];

        // The words are some 340 px long in DejaVu Sans Bold at 12 px.
        $this->assertSame(['not collected', $words], [$said(333), $said(390)]);
        $this->assertSame($words, $said(333, $this->mutatedModules(['stats-view.js', 'SHEET_LETTER = 7.2', 'SHEET_LETTER = 6.2'])), 'CONTROL: words longer than their sheet went unseen');
    }

    // ── the tiles and the panels ─────────────────────────────────────────────────────────────

    public function test_the_tiles_are_the_ranges_own_figures(): void
    {
        $answer = $this->threeHours(['helpers_started' => [4, null, 3], 'blocked_ms' => [1_800_000, null, 0], 'asks_answered' => [3, null, 0], 'ask_wait_ms' => [540_000, null, 0]]);
        $tiles = fn (?string $modules = null): array => array_map(fn (array $t): string => "{$t['value']} | {$t['more']}", $this->charts($answer, modules: $modules)['tiles']);

        $this->assertSame([
            '1 | of 1 present', '7 | 0 running on average', '30m | 33% of the time present · 3m per ask answered', 'not measured yet | Mezzanine does not collect token usage yet',
        ], $tiles());
        $this->assertSame('— | not collected', array_map(fn (array $t): string => "{$t['value']} | {$t['more']}",
            $this->charts($this->answer([['2026-12-28T14:00:00.000Z', self::HOUR_MS, 0, null, null, null, null]]))['tiles'])[1]);
        $this->assertNotSame($tiles()[0], $tiles($this->mutatedModules(['stats-measures.js', 'const collected = sum(buckets.map(({ collected_ms: ms }) => ms));', 'const collected = sum(buckets.map(({ ms }) => ms));']))[0],
            'CONTROL: an average over time nothing was collected in went unseen');
    }

    public function test_each_share_is_of_the_time_it_names(): void
    {
        $h = self::HOUR_MS;
        // Two hours collected: an hour worked and half an hour waiting on a person out of four present, and three of helpers.
        $answer = $this->answer([['2026-12-28T14:00:00.000Z', $h, $h, $h, 3 * $h, 2, 2 * $h], ['2026-12-28T15:00:00.000Z', $h, $h, 0, 0, 0, 2 * $h]],
            more: ['idle_ms' => [$h / 2, 2 * $h], 'blocked_ms' => [$h / 2, 0]]);
        $figures = function (?string $modules = null) use ($answer): array {
            $charts = $this->charts($answer, modules: $modules);
            $ways = array_column($charts['panels'][2]['lanes'], 'whole', 'name');

            return ['legend' => array_column($charts['states']['lanes'], 'whole', 'name'), 'waiting' => $charts['tiles'][2]['more'],
                'working' => $ways['time present spent working'], 'helpers' => $ways['helper hours per agent hour worked']];
        };
        $right = $figures();

        $this->assertSame(['legend' => ['working' => '25%', 'finished' => '63%', 'waiting on a person' => '13%', 'stuck' => '0%', 'unsure' => '0%'],
            'waiting' => '13% of the time present', 'working' => '25%', 'helpers' => '3'], $right);

        foreach ([
            'helpers' => ["'ratio', 'helper_ms', 'working_ms'", "'ratio', 'helper_ms', 'seen_ms'"],
            'legend' => ['sum(one ? collected : sums.seen_ms)', 'sum(collected)'],
            'waiting' => ['over(whole.blocked_ms, whole.seen_ms)', 'over(whole.blocked_ms, collected)'],
        ] as $figure => [$from, $to]) {
            $this->assertNotSame($right[$figure], $figures($this->mutatedModules(['stats-measures.js', $from, $to]))[$figure], "CONTROL: {$figure} over another time went unseen");
        }
    }

    public function test_every_measure_of_the_first_build_is_in_a_panel_with_its_figure(): void
    {
        $panels = $this->charts($this->threeHours([
            'turns' => [8, null, 2], 'tool_calls' => [100, null, 0], 'tool_calls_failed' => [5, null, 0], 'asks' => [1, null, 0], 'asks_answered' => [1, null, 0], 'ask_wait_ms' => [90_000, null, 0],
            'helpers_started' => [4, null, 1], 'compactions' => [2, null, 0], 'sessions_started' => [1, null, 0], 'late_events' => [0, null, 3],
        ]))['panels'];

        $this->assertSame([
            'Turns and tool calls' => ['turns' => '10', 'tool calls' => '100', 'tool calls that failed' => '5%'],
            'Asking a person' => ['asks' => '1', 'average wait for an answer' => '1m 30s'],
            'Ways of working' => ['time present spent working' => '100%', 'helpers started per turn' => '0.5', 'helper hours per agent hour worked' => '0', 'asks per turn' => '0.1'],
            'Compactions, sessions and late reports' => ['compactions' => '2', 'sessions started' => '1', 'reports that arrived late' => '3'],
        ], array_combine(array_column($panels, 'title'), array_map(fn (array $p): array => array_column($p['lanes'], 'whole', 'name'), $panels)));
        $this->assertSame([0.05, null, null], $panels[0]['lanes'][2]['values'], 'an hour with no tool call has no share of them that failed');
        $this->assertSame([null, 'not collected', 'so far · reports arrived late — the counts include earlier work'], array_column($panels[0]['buckets'], 'note'));
    }

    public function test_a_panels_table_and_readout_say_every_bucket_drawn(): void
    {
        $charts = $this->charts($this->threeHours(['turns' => [8, null, 2], 'tool_calls' => [100, null, 0], 'tool_calls_failed' => [5, null, 0]]));
        $out = $this->probe(['table' => ['panelTable', $charts['panels'][0]], 'newest' => ['panelReadout', $charts['panels'][0], 2], 'gap' => ['panelReadout', $charts['panels'][0], 1]]);

        $this->assertSame(['Time', 'turns', 'tool calls', 'tool calls that failed', 'Note'], $out['table']['heads']);
        $this->assertSame([
            ['Mon 28 Dec, 14:00 – 15:00', '8', '100', '5%', ''], ['Mon 28 Dec, 15:00 – 16:00', '—', '—', '—', 'not collected'], ['Mon 28 Dec, 16:00 – 17:00', '2', '0', '—', 'so far'],
        ], $out['table']['rows']);
        $this->assertSame(['Mon 28 Dec, 16:00 – 17:00 · turns: 2 · tool calls: 0 · so far', 'Mon 28 Dec, 15:00 – 16:00 · not collected'], [$out['newest'], $out['gap']]);
    }

    public function test_a_lane_draws_a_small_figure_as_a_bar_and_nothing_as_none(): void
    {
        $charts = $this->charts($this->threeHours(['turns' => [1000, null, 1]]));
        $shapes = $this->probe(['lanes' => ['laneDrawing', $charts['panels'][0], 336, 'dust']])['lanes']['shapes'];
        $of = fn (string $class): array => array_values(array_filter($shapes, fn (array $s): bool => str_starts_with($s['attrs']['class'] ?? '', $class)));

        $this->assertSame([[21, 34], [221, 1.5]], array_map(fn (array $s): array => [$s['attrs']['x'], $s['attrs']['height']], $of('stats-bar')));
        $this->assertSame([4, 1], [count($of('stats-sheet')), count($of('stats-sheet-words'))], 'a dust sheet in each lane, and its words in the first');
    }

    public function test_a_lanes_name_too_long_for_its_chart_loses_its_end_and_never_its_figure(): void
    {
        $chart = $this->breakdown('model', [['key' => str_repeat('m', 48), 'values' => ['samples' => [30, null, 0]]]]);
        $said = fn (int $width, ?string $modules = null): string => array_column(array_filter(
            $this->probe(['lanes' => ['laneDrawing', $chart, $width, 'dust']], $modules)['lanes']['shapes'], fn (array $s): bool => ($s['attrs']['class'] ?? '') === 'stats-lane'), 'text')[0];

        $this->assertSame(str_repeat('m', 48).': 100%', $said(600));
        $this->assertSame(str_repeat('m', 28).'…: 100%', $said(336));
        $this->assertSame($said(600), $said(336, $this->mutatedModules(['stats-panel-view.js', 'name.length > letters', 'false'])), 'CONTROL: a name cut by its chart went unseen');
    }

    // ── the breakdowns ───────────────────────────────────────────────────────────────────────

    public function test_a_breakdown_is_a_lane_a_label_largest_first_on_one_scale(): void
    {
        $series = fn (string $key, array $n, array $ms): array => ['key' => $key, 'values' => ['helpers_started' => $n, 'helper_ms' => $ms]];
        $out = $this->breakdown('helper_type', [$series('coder', [2, null, 1], [60_000, null, 120_000]), $series('left-open', [0, null, 0], [60_000, null, 0]), $series('other', [9, null, 0], [0, null, 0]), $series('reviewer', [4, null, 1], [0, null, 0])]);

        $this->assertSame(['reviewer' => '5 · 0s each', 'coder' => '3 · 1m each', 'any other' => '9 · 0s each'], array_column($out['lanes'], 'whole', 'name'));
        $this->assertSame([9, 9, 9], array_column($out['lanes'], 'most'));
        $this->assertSame('Mon 28 Dec, 14:00 – 15:00 · reviewer: 4 · coder: 2 · any other: 9', $this->probe(['line' => ['panelReadout', $out, 0]])['line']);
    }

    public function test_a_model_is_its_share_of_what_was_reported(): void
    {
        $out = $this->breakdown('model', [['key' => 'a', 'values' => ['samples' => [30, null, 0]]], ['key' => 'b', 'values' => ['samples' => [10, null, 0]]]]);

        $this->assertSame([[0.75, null, null], [0.25, null, null]], array_column($out['lanes'], 'values'));
        $this->assertSame('Mon 28 Dec, 16:00 – 17:00 · none · so far', $this->probe(['line' => ['panelReadout', $out, 2]])['line']);
    }

    public function test_an_error_is_in_the_floors_words(): void
    {
        $names = fn (?string $modules = null): array => array_column($this->breakdown('error', [
            ['key' => 'overloaded', 'values' => ['turns_errored' => [2, null, 0]]], ['key' => 'rate_limit', 'values' => ['turns_errored' => [3, null, 1]]],
        ], $modules)['lanes'], 'whole', 'name');

        $this->assertSame(['rate limit' => '4', 'the API was overloaded' => '2'], $names());
        $this->assertArrayHasKey('rate_limit', $names($this->mutatedModules(['stats-measures.js', 'return API_ERROR_PHRASE[label];', 'return label;'])), 'CONTROL: the raw label went unseen');
    }

    public function test_nothing_of_a_kind_and_nothing_collected_are_two_sentences(): void
    {
        $this->assertSame('No turn ended on an error in this range.', $this->breakdown('error', [])['none']);

        $gone = $this->charts($this->answer([['2026-12-28T14:00:00.000Z', self::HOUR_MS, 0, null, null, null, null]]));
        $this->assertSame(['Not collected.'], array_values(array_unique(array_column([$gone['states'], ...$gone['panels']], 'none'))));
    }

    // ── hours of the day ─────────────────────────────────────────────────────────────────────

    public function test_an_hour_of_the_week_is_its_average_over_the_weeks_in_the_viewers_zone(): void
    {
        $this->zone = 'Asia/Tokyo';
        $h = self::HOUR_MS;
        // Mondays 23:00 there, the second only half collected; and an hour of a Tuesday that was not collected.
        $answer = $this->answer([['2026-12-14T14:00:00.000Z', $h, $h, 3 * $h, 0, 0, 0], ['2026-12-21T14:00:00.000Z', $h, $h / 2, 0, 0, 0, 0], ['2026-12-21T15:00:00.000Z', $h, 0, null, null, null, null]]);
        $grid = fn (?string $modules = null): array => $this->probe(['grid' => ['hoursGrid', $answer, ['from' => 0, 'to' => 7 * 24 * $h]],
            'read' => ['hoursReadout', ['$' => 'grid'], null], 'table' => ['hoursTable', ['$' => 'grid']]], $modules);
        $out = $grid();

        $this->assertSame('Busiest: Mon, 23:00 – 00:00 · 2 working on average', $out['read']);
        $this->assertSame(['23:00', '2', ...array_fill(0, 6, 'not in this range')], $out['table']['rows'][23]);
        $this->assertSame('not collected', $out['table']['rows'][0][2]);
        $this->assertStringNotContainsString('92', $out['grid']['said']);
        $this->assertNotSame($out['read'], $grid($this->mutatedModules(['stats-hours.js', 'worked / collected', 'worked / 7_200_000']))['read'], 'CONTROL: an average over time nothing was collected in went unseen');
    }

    public function test_the_grid_reads_at_most_what_the_hourly_step_answers_and_says_so(): void
    {
        $day = 24 * self::HOUR_MS;
        $long = ['step' => '1w', 'from' => 0, 'to' => 365 * $day, 'agents' => ['pip']];
        $out = $this->probe(['view' => ['hoursView', $long], 'short' => ['hoursView', ['from' => 300 * $day] + $long],
            'grid' => ['hoursGrid', $this->answer([['2026-12-28T14:00:00.000Z', self::HOUR_MS, self::HOUR_MS, 0, 0, 0, 0]]), $long]]);

        $this->assertSame(['step' => '1h', 'from' => 273 * $day, 'to' => 365 * $day, 'agents' => ['pip']], $out['view']);
        $this->assertSame(300 * $day, $out['short']['from']);
        $this->assertStringEndsWith('Last 92 days of this range.', $out['grid']['said']);
    }

    public function test_a_day_of_the_grid_is_a_row_its_name_fits_however_narrow_the_grid(): void
    {
        $grid = ['cells' => array_fill(0, 168, ['when' => '', 'collected' => 1, 'value' => 1]), 'most' => 1];
        // The height of the drawing and where its first three days are named, in a phone and in a wide window.
        $read = function (int $width) use ($grid): array {
            $drawn = $this->probe(['grid' => ['hoursDrawing', $grid, $width]])['grid'];

            return [$drawn['height'], array_column(array_column(array_slice($drawn['shapes'], 1, 3), 'attrs'), 'y')];
        };

        $this->assertSame([148, [13, 31, 49]], $read(342));
        $this->assertSame([232, [19, 49, 79]], $read(1000));
    }

    // ── fixtures ─────────────────────────────────────────────────────────────────────────────

    /** @return array<string, mixed> `totalCharts()` of an answer */
    private function charts(array $answer, ?array $agents = null, ?string $modules = null): array
    {
        return $this->probe($this->calls($answer, $agents), $modules)['charts'];
    }

    /** @return array<string, list<mixed>> */
    private function calls(array $answer, ?array $agents = null): array
    {
        return ['chart' => ['mainChart', $answer, ['filtered' => $agents !== null]], 'charts' => ['totalCharts', ['$' => 'chart'], $answer, $agents]];
    }

    private function breakdown(string $by, array $series, ?string $modules = null): array
    {
        $kinds = array_column($this->probe(['all' => ['BREAKDOWNS']])['all'], null, 'by');

        return $this->probe($this->calls($this->threeHours()) + ['panel' => ['breakdownChart', ['$' => 'charts', 'at' => 'counts'], ['series' => $series], $kinds[$by]]], $modules)['panel'];
    }

    /** An hour half worked and half away, one not collected, and the running one: half collected, worked throughout by two. */
    private function threeHours(array $more = []): array
    {
        $h = self::HOUR_MS;

        return $this->answer([
            ['2026-12-28T14:00:00.000Z', $h, $h, $h / 2, 0, 1, $h / 2], ['2026-12-28T15:00:00.000Z', $h, 0, null, null, null, null], ['2026-12-28T16:00:00.000Z', $h, $h / 2, $h, 0, 2, $h],
        ], '2026-12-28T16:30:00.000Z', more: $more);
    }
}
