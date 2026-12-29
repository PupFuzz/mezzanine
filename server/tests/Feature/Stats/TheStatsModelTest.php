<?php

namespace Tests\Feature\Stats;

use App\Stats\SeriesQuery;
use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * What the Stats page makes of an answer and of an address — `public/js/stats/stats-model.js`, `stats-scale.js` and the
 * shapes `stats-view.js` draws (`docs/design/plan-16028-stats.md` §§ 5.4, 9.2, 10).
 */
class TheStatsModelTest extends TestCase
{
    use AnswersAsTheSeriesRead;
    use DrivesAShippedClientModule;

    /** 2026-12-29T14:20:00Z, a Tuesday. */
    private const NOW = 1_798_554_000_000;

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

    // ── what an answer means ─────────────────────────────────────────────────────────────────

    public function test_an_average_is_the_sum_over_the_time_collected_and_nothing_collected_is_no_figure(): void
    {
        $buckets = $this->chart()['buckets'];

        $this->assertSame([3, 2, 4, null, 0, 4, null], array_column($buckets, 'working'));
        $this->assertSame([6, 0, 2, null, 0, 8, null], array_column($buckets, 'helpers'));
        $this->assertSame([5, 2, 4, null, 0, 4, null], array_column($buckets, 'worked'));
        $this->assertSame([
            null, null, 'part of this period was not collected', 'not collected', 'no agent was reporting', 'so far', 'not collected yet',
        ], array_column($buckets, 'note'));

        $wrong = $this->chart(modules: $this->mutatedModules(['stats-model.js', 'values.working_ms[i] / given.collected_ms', 'values.working_ms[i] / given.ms']));
        $this->assertNotSame(array_column($buckets, 'working'), array_column($wrong['buckets'], 'working'), 'CONTROL: dividing by the bucket\'s length went unseen');
    }

    public function test_on_the_second_of_a_month_the_month_is_its_two_days(): void
    {
        $two = 2 * 24 * self::HOUR_MS;
        $answer = ['step' => '1mo'] + $this->answer([['2026-12-01T00:00:00.000Z', 31 * 24 * self::HOUR_MS, $two, 3 * $two, 0, 1, $two]], '2026-12-03T00:00:00.000Z');
        $answer['buckets'][0]['label_date'] = '2026-12-01';
        $chart = $this->probe(['chart' => ['mainChart', $answer, ['filtered' => false]]])['chart'];

        $this->assertSame([3, 'Dec 2026', 'so far'], [$chart['buckets'][0]['working'], $chart['buckets'][0]['when'], $chart['buckets'][0]['note']]);
    }

    public function test_a_day_is_named_by_the_date_the_server_gives_it(): void
    {
        $this->zone = 'Asia/Kolkata';
        $answer = ['step' => '1d'] + $this->answer([['2026-12-26T18:00:00.000Z', 24 * self::HOUR_MS, 24 * self::HOUR_MS, 0, 0, 0, 1]]);
        $answer['buckets'][0]['label_date'] = '2026-12-27';

        $this->assertSame(['Sun 27 Dec 2026', '27 Dec'], array_values(array_intersect_key(
            $this->probe(['chart' => ['mainChart', $answer, ['filtered' => false]]])['chart']['buckets'][0], ['when' => 0, 'label' => 0],
        )), 'its first instant is still the 26th there, because a bucket begins on the hour');
    }

    public function test_the_charts_name_begins_and_ends_with_the_tables_first_and_last_days(): void
    {
        $this->zone = 'Asia/Kolkata';
        $day = 24 * self::HOUR_MS;
        $named = function (string $step, array $buckets, ?string $modules = null): string {
            $answer = ['step' => $step] + $this->answer(array_map(fn (array $b): array => [$b[0], $b[1], $b[1], 0, 0, 0, 1], $buckets));

            foreach ($buckets as $i => [, , $date]) {
                $answer['buckets'][$i]['label_date'] = $date;
            }

            return $this->probe(['chart' => ['mainChart', $answer, ['filtered' => false]]], $modules)['chart']['name'];
        };
        $days = [['2026-12-26T18:00:00.000Z', $day, '2026-12-27'], ['2026-12-27T18:00:00.000Z', $day, '2026-12-28']];

        $this->assertSame('Agents and helpers, Sun 27 Dec 2026 — Mon 28 Dec 2026, 1 day steps', $named('1d', $days));
        $this->assertSame('Agents and helpers, Dec 2026, 1 month steps', $named('1mo', [['2026-11-30T18:00:00.000Z', 31 * $day, '2026-12-01']]));
        $this->assertSame('Agents and helpers, Sat 26 Dec, 23:30 — Sun 27 Dec, 00:30, 1 hour steps', $named('1h', [['2026-12-26T18:00:00.000Z', self::HOUR_MS, null]]));

        $wrong = $named('1d', $days, $this->mutatedModules(['stats-model.js', "if (!isCalendar(step)) {\n        return rangeWords({ step, from: first.start", "if (true) {\n        return rangeWords({ step, from: first.start"]));
        $this->assertStringContainsString('Sat 26 Dec', $wrong, 'CONTROL: a name that begins the day before the table went unseen');
    }

    public function test_an_hour_the_clocks_change_in_says_the_offset_at_each_end(): void
    {
        $this->zone = 'Europe/London';
        $h = self::HOUR_MS;
        $when = fn (?string $modules = null): array => array_column($this->probe(['chart' => ['mainChart', $this->answer(array_map(
            fn (string $start): array => [$start, $h, $h, 0, 0, 0, 1],
            ['2026-03-29T00:00:00.000Z', '2026-03-29T01:00:00.000Z', '2026-10-25T00:00:00.000Z', '2026-10-25T01:00:00.000Z'],
        )), ['filtered' => false]]], $modules)['chart']['buckets'], 'when');

        $this->assertSame(['Sun 29 Mar, 00:00 UTC – 02:00 GMT+1', 'Sun 29 Mar, 02:00 – 03:00', 'Sun 25 Oct, 01:00 GMT+1 – 01:00 UTC', 'Sun 25 Oct, 01:00 – 02:00'], $when());
        $this->assertSame('Sun 25 Oct, 01:00 – 01:00', $when($this->mutatedModules(['stats-model.js', 'from.offset === to.offset', 'true']))[2],
            'CONTROL: an hour that ends when it begins went unseen');
    }

    public function test_the_hour_an_autumn_night_has_twice_is_told_apart_at_five_minute_steps(): void
    {
        $five = 300_000;
        $chart = function (string $zone, array $starts, ?string $modules = null) use ($five): array {
            $this->zone = $zone;

            return $this->probe(['chart' => ['mainChart', ['step' => '5m'] + $this->answer(array_map(fn (string $at): array => ["2026-{$at}:00.000Z", $five, $five, 0, 0, 0, 1], $starts)), ['filtered' => false]]], $modules)['chart'];
        };
        $when = fn (string $zone, array $starts, ?string $modules = null): array => array_map(fn (array $b): string => substr($b['when'], strpos($b['when'], ', ') + 2), $chart($zone, $starts, $modules)['buckets']);
        $london = ['10-24T23:55', '10-25T00:05', '10-25T00:55', '10-25T01:05', '10-25T01:55', '10-25T02:00'];

        $this->assertSame(['00:55 – 01:00', '01:05 – 01:10 GMT+1', '01:55 GMT+1 – 01:00 UTC', '01:05 – 01:10 UTC', '01:55 – 02:00', '02:00 – 02:05'], $when('Europe/London', $london));
        $this->assertSame(['01:35 – 01:40 GMT+11', '01:35 – 01:40 GMT+10:30'], $when('Australia/Lord_Howe', ['04-04T14:35', '04-04T15:05']), 'where the clocks go back by half an hour');
        $troll = ['10-24T23:00', '10-25T02:50'];
        $this->assertSame(['01:00 – 01:05 GMT+2', '02:50 – 02:55 UTC'], $when('Antarctica/Troll', $troll), 'and by two hours');
        $this->assertNotSame($when('Antarctica/Troll', $troll), $when('Antarctica/Troll', $troll, $this->mutatedModules(['stats-model.js', 'Math.abs(start - change) <= NEAR', 'Math.abs(start - change) < NEAR'])), 'CONTROL: the first row of the time read twice went unseen');
        $this->assertSame(['02:05 – 02:10'], $when('Europe/London', ['03-29T01:05']), 'the hour a spring night skips is nowhere twice');
        $this->assertCount(5, array_unique($when('Europe/London', $london, $this->mutatedModules(['stats-model.js', '&& readsTwice(start, end, zone)', '&& false']))), 'CONTROL: two rows with the same words went unseen');

        $this->assertSame('Agents and helpers, Sun 25 Oct, 01:55 GMT+1 — Sun 25 Oct, 01:05 UTC, 5 min steps', $chart('Europe/London', ['10-25T00:55', '10-25T01:00'])['name'], 'and a chart that runs over the change does not end before it begins');
    }

    public function test_an_agent_that_was_not_there_is_away(): void
    {
        $this->assertSame('away', $this->chart(filtered: true)['buckets'][4]['note']);
    }

    public function test_the_table_and_the_readout_say_every_bucket_drawn(): void
    {
        $said = fn (?string $modules = null): array => $this->probe([
            'chart' => ['mainChart', $this->sevenHours(), ['filtered' => false]], 'rows' => ['tableRows', ['$' => 'chart']],
        ], $modules);
        ['chart' => $chart, 'rows' => $rows] = $said();

        $this->assertSame(array_column($chart['buckets'], 'when'), array_column($rows, 'when'));
        $this->assertSame([['3', '5', '6'], ['2', '2', '0'], ['4', '4', '2'], null, ['0', '0', '0'], ['4', '4', '8'], null], array_column($rows, 'figures'));
        $this->assertSame('not collected', $rows[3]['note']);
        $this->assertSame('Mon 28 Dec, 19:00 – 20:00 · 4 working on average · 4 worked · 8 helpers running · so far',
            $this->probe(['line' => ['readoutWords', $chart['buckets'][5]]])['line']);

        $wrong = $said($this->mutatedModules(['stats-model.js', 'return buckets.map((bucket) => ({', 'return buckets.slice(0, -1).map((bucket) => ({']));
        $this->assertNotSame(array_column($wrong['chart']['buckets'], 'when'), array_column($wrong['rows'], 'when'), 'CONTROL: a table without its last bucket went unseen');
    }

    public function test_what_was_not_collected_is_a_dust_sheet_and_never_a_mark(): void
    {
        $drawn = function (?string $modules = null): array {
            $shapes = $this->probe(['chart' => ['mainChart', $this->sevenHours(), ['filtered' => false]],
                'shapes' => ['chartShapes', ['$' => 'chart'], ['width' => 748, 'height' => 238]]], $modules)['shapes'];
            $of = fn (string $class): array => array_values(array_filter($shapes, fn (array $s): bool => ($s['attrs']['class'] ?? '') === $class));

            return ['sheets' => array_map(fn (array $s): array => [$s['attrs']['x'], $s['attrs']['width']], $of('stats-sheet')),
                'bars' => array_map(fn (array $s) => $s['attrs']['x'], $of('stats-worked')),
                'lines' => array_map(fn (array $s): string => $s['attrs']['d'], [...$of('stats-line working'), ...$of('stats-line working partial')])];
        };

        // Seven bands of 100 px from x = 34, and a value axis of 200 px from 0 to 8.
        $this->assertSame([
            'sheets' => [[334, 100], [634, 100]],
            'bars' => [37, 137, 237, 537],
            'lines' => ['M84 137 L184 162', 'M184 162 L284 112', 'M484 212 L584 112'],
        ], $drawn());

        $wrong = $drawn($this->mutatedModules(['stats-model.js', 'working: null, helpers: null, worked: null', 'working: 0, helpers: 0, worked: 0'], ['stats-view.js', '=> buckets[i]?.absent === null', '=> buckets[i] !== undefined']));
        $this->assertNotSame($drawn()['lines'], $wrong['lines'], 'CONTROL: a line drawn at zero through a gap went unseen');
    }

    public function test_bands_too_narrow_for_bars_are_one_stepped_outline_a_run(): void
    {
        $shapes = $this->probe(['chart' => ['mainChart', $this->sevenHours(), ['filtered' => false]],
            'shapes' => ['chartShapes', ['$' => 'chart'], ['width' => 83, 'height' => 238]]])['shapes'];
        $bars = array_column(array_column(array_filter($shapes, fn (array $s): bool => ($s['attrs']['class'] ?? '') === 'stats-worked'), 'attrs'), 'd');

        $this->assertSame(['M34 212 L34 87 L39 87 L39 162 L44 162 L44 112 L49 112 L49 212Z', 'M59 212 L59 112 L64 112 L64 212Z'], $bars);
    }

    public function test_a_view_before_the_record_says_when_counting_began_and_nothing_counted_draws_nothing(): void
    {
        $before = $this->answer([['2026-12-01T10:00:00.000Z', self::HOUR_MS, 0, null, null, null, null]]);
        $never = ['collected' => ['from' => null, 'through' => null, 'gaps' => [], 'held_by' => null, 'as_of' => '2026-12-28T20:00:00.000Z']] + $before;
        $out = $this->probe(['before' => ['mainChart', $before, ['filtered' => false]], 'never' => ['mainChart', $never, ['filtered' => false]]]);

        $this->assertSame('not collected — counting began Mon 14 Dec, 09:00', $out['before']['sheets'][0]['words']);
        $this->assertSame(1_797_238_800_000, $out['before']['start']);
        $this->assertSame(['begun' => false], $out['never']);
        $this->assertNull($this->chart()['start']);
    }

    public function test_a_stopped_collection_is_said_in_words_with_the_time(): void
    {
        $line = fn (?string $heldBy, string $through, ?string $modules = null): ?array => $this->probe(['line' => ['collectionLine', [
            'from' => '2026-12-14T09:00:00.000Z', 'through' => $through, 'held_by' => $heldBy, 'as_of' => '2026-12-28T16:15:30.000Z',
        ]]], $modules)['line'];

        $this->assertSame(['problem' => true, 'text' => 'Stats have not been collected since 14:05 (2h 10m ago). The charts stop there.'], $line('job', '2026-12-28T14:05:00.000Z'));
        $this->assertSame(['problem' => true, 'text' => 'Stats have not been collected since Sun 27 Dec, 14:05 (26h 10m ago). The charts stop there.'], $line('job', '2026-12-27T14:05:00.000Z'));
        $this->assertSame(['problem' => false, 'text' => 'Stats are catching up: collected through 14:05.'], $line('catching_up', '2026-12-28T14:05:00.000Z'));
        $this->assertNull($line(null, '2026-12-28T16:05:00.000Z'));
        $this->assertNotTrue($line('job', '2026-12-28T14:05:00.000Z', $this->mutatedModules(['stats-model.js', "heldBy === 'job'", "heldBy === 'stalled'"]))['problem'],
            'CONTROL: a reason the server never gives went unseen');
    }

    // ── whose ────────────────────────────────────────────────────────────────────────────────

    public function test_the_filter_names_each_agent_and_never_loses_a_choice(): void
    {
        $listed = [['key' => '_retired', 'seat_id' => null, 'retired' => true, 'species' => null],
            ['key' => 'pip', 'seat_id' => 'pip', 'retired' => false, 'species' => 'owl'], ['key' => 'quill', 'seat_id' => 'quill', 'retired' => true, 'species' => 'fox']];
        $out = $this->probe([
            'all' => ['filterRows', $listed, null, (object) []],
            'words' => ['filterWords', ['$' => 'all'], null],
            'less' => ['chosenAfter', ['$' => 'all'], 'pip', false],
            'some' => ['filterRows', $listed, ['_retired', 'quill'], (object) []],
            'some_words' => ['filterWords', ['$' => 'some'], ['_retired', 'quill']],
            'again' => ['chosenAfter', ['$' => 'some'], 'pip', true],
            'one' => ['chosenAfter', ['$' => 'some'], 'quill', false],
        ]);

        $this->assertSame(['a retired agent', 'pip', 'quill — retired'], array_column($out['all'], 'name'));
        $this->assertSame(['Agents: all 3', 'Agents: 2 of 3'], [$out['words'], $out['some_words']]);
        $this->assertSame([['_retired', 'quill'], null, ['_retired']], [$out['less'], $out['again'], $out['one']], 'every agent ticked is no filter at all');
    }

    // ── which stretch of time ────────────────────────────────────────────────────────────────

    public function test_the_page_opens_on_the_last_day_by_the_hour_and_an_address_is_read_back_as_written(): void
    {
        $out = $this->probe([
            'first' => ['viewOf', '', self::NOW],
            'address' => ['searchOf', ['$' => 'first']],
            'again' => ['viewOf', '?step=1h&from=2026-12-28T15:00:00.000Z&to=2026-12-29T15:00:00.000Z', self::NOW + 9 * self::HOUR_MS],
            'none' => ['viewOf', '?step=1d&from=2026-12-01T00:00:00.000Z&to=2026-12-20T00:00:00.000Z&agents=', self::NOW],
            'two' => ['viewOf', '?agents=pip,quill', self::NOW],
            'backwards' => ['viewOf', '?step=1h&from=2026-12-02T00:00:00.000Z&to=2026-12-01T00:00:00.000Z', self::NOW],
            'nonsense' => ['viewOf', '?step=2h&from=x&to=y', self::NOW],
            'to_come' => ['viewOf', '?step=1h&from=2027-12-02T00:00:00.000Z&to=2027-12-03T00:00:00.000Z', self::NOW],
        ]);

        $this->assertSame('?step=1h&from=2026-12-28T15:00:00.000Z&to=2026-12-29T15:00:00.000Z', $out['address']);
        $this->assertSame($out['first'], $out['again'], 'a reload hours later is the same picture');
        $this->assertSame([[], ['pip', 'quill']], [$out['none']['agents'], $out['two']['agents']]);

        foreach (['backwards', 'nonsense', 'to_come'] as $unreadable) {
            $this->assertSame($out['first'], $out[$unreadable], $unreadable);
        }
    }

    public function test_a_step_keeps_the_middle_of_the_view_and_shows_what_that_step_can(): void
    {
        $day = 24 * self::HOUR_MS;
        $end = 1_798_556_400_000;
        $old = ['step' => '1d', 'from' => $end - 200 * $day, 'to' => $end - 100 * $day, 'agents' => ['pip']];
        $moved = fn (?string $modules = null): array => $this->probe(['view' => ['stepView', $old, '1h', self::NOW]], $modules)['view'];
        $finer = $moved();

        $this->assertSame([300 * self::HOUR_MS, $end - 150 * $day, ['pip']], [$finer['to'] - $finer['from'], ($finer['from'] + $finer['to']) / 2, $finer['agents']]);

        $late = ['step' => '1h', 'from' => $end - $day, 'to' => $end, 'agents' => null];
        $out = $this->probe([
            'coarser' => ['stepView', $late, '1d', self::NOW],
            'months' => ['stepView', ['from' => $end - 9000 * $day] + $late, '1mo', self::NOW],
            'earlier' => ['movedView', $late, -1, self::NOW],
            'later' => ['movedView', $late, 1, self::NOW],
        ]);
        $this->assertSame([24 * $day, $end], [$out['coarser']['to'] - $out['coarser']['from'], $out['coarser']['to']], 'no view runs past the present');
        $this->assertSame(3652 * $day, $out['months']['to'] - $out['months']['from'], 'nor past what one request may ask for');
        $this->assertSame([$end - 2 * $day, $end - $day], [$out['earlier']['from'], $out['earlier']['to']]);
        $this->assertSame($late, $out['later']);

        $wrong = $moved($this->mutatedModules(['stats-scale.js', '((from + to) / 2 + length / 2)', '(to)']));
        $this->assertNotSame($finer, $wrong, 'CONTROL: a step that keeps the end instead of the middle went unseen');
    }

    public function test_a_range_shortcut_keeps_the_step_while_its_bars_can_be_read(): void
    {
        $view = fn (string $step): array => ['step' => $step, 'agents' => null];
        $calls = [];

        foreach (['24h' => ['5m', '1h', '1d'], '7d' => ['5m', '1h', '1d'], '30d' => ['1h', '1d', '1w'], '12mo' => ['1h', '1d', '1w', '1mo']] as $range => $steps) {
            foreach ($steps as $step) {
                $calls["{$range} from {$step}"] = ['rangeView', $view($step), $range, self::NOW];
            }
        }

        $this->assertSame([
            '24h from 5m' => '5m', '24h from 1h' => '1h', '24h from 1d' => '1h', '7d from 5m' => '1h', '7d from 1h' => '1h', '7d from 1d' => '1d',
            '30d from 1h' => '1d', '30d from 1d' => '1d', '30d from 1w' => '1d', '12mo from 1h' => '1w', '12mo from 1d' => '1w', '12mo from 1w' => '1w', '12mo from 1mo' => '1mo',
        ], array_map(fn (array $answer): string => $answer['step'], $this->probe($calls)));
    }

    public function test_the_steps_and_their_longest_ranges_are_the_servers(): void
    {
        $steps = $this->probe(['steps' => ['STEPS']])['steps'];
        $shortest = [];

        foreach (SeriesQuery::LONGEST as $step => $length) {
            $days = array_map(fn (int $year): int => (new \DateTimeImmutable("{$year}-03-01"))->diff((new \DateTimeImmutable("{$year}-03-01"))->modify('+'.$length))->days, range(2024, 2034));
            $shortest[$step] = min($days);
        }

        $this->assertSame($shortest, array_combine(array_column($steps, 'key'), array_column($steps, 'longest')));
        $this->assertSame(['1h', '1d', null], array_values($this->probe([
            'day' => ['coarserStep', ['step' => '5m', 'from' => 0, 'to' => 24 * self::HOUR_MS]],
            'half a year' => ['coarserStep', ['step' => '5m', 'from' => 0, 'to' => 180 * 24 * self::HOUR_MS]],
            'none' => ['coarserStep', ['step' => '1mo', 'from' => 0, 'to' => self::HOUR_MS]],
        ])));
    }

    public function test_the_value_axis_is_whole_round_numbers_over_the_most_drawn(): void
    {
        $this->assertSame([[0, 1], [0, 1], [0, 2, 4, 6, 8], [0, 5, 10, 15], [0, 50, 100, 150, 200, 250]], array_values($this->probe([
            'none' => ['valueTicks', 0], 'under one' => ['valueTicks', 0.4], 'seven' => ['valueTicks', 7.2], 'eleven' => ['valueTicks', 11], 'many' => ['valueTicks', 250],
        ])));
    }

    public function test_time_labels_stand_on_the_viewers_round_hours_in_a_half_hour_zone_too(): void
    {
        $this->zone = 'Asia/Kolkata';
        // 24 hours from 18:30 there.
        $hours = array_map(fn (int $i): array => [gmdate('Y-m-d\TH:i:s.000\Z', 1_798_376_400 + 3600 * $i), self::HOUR_MS, self::HOUR_MS, 0, 0, 0, 1], range(0, 23));
        ['chart' => $chart, 'at' => $at] = $this->probe(['chart' => ['mainChart', $this->answer($hours), ['filtered' => false]], 'of' => ['tableRows', ['$' => 'chart']],
            'at' => ['timeTicks', array_map(fn (int $i): array => ['minutes' => (18 * 60 + 30 + 60 * $i) % 1440], range(0, 23)), '1h', 5.2]]);

        $this->assertSame(['18:30', '28 Dec', '06:30', '12:30'], array_map(fn (int $i): string => $chart['buckets'][$i]['label'], $at));
    }

    // ── the window a hand moves ──────────────────────────────────────────────────────────────

    public function test_a_zoom_keeps_what_is_under_the_pointer_and_holds_between_24_and_300_buckets(): void
    {
        $window = ['first' => -100, 'count' => 100];
        $under = fn (array $w): float => round($w['first'] + 0.2 * $w['count'], 6);
        $zoom = fn (float $factor, array $of, string $step = '1h', int $limit = 1000, ?string $modules = null): array => $this->probe(['window' => ['zoomed', $of, 0.2, $factor, $step, $limit]], $modules)['window'];

        foreach ([0.5, 1.18, 2] as $factor) {
            $this->assertSame([round(100 * $factor, 6), $under($window)], [round($zoom($factor, $window)['count'], 6), $under($zoom($factor, $window))]);
        }

        $this->assertSame([24, 300], [$zoom(0.001, $window)['count'], $zoom(1000, $window)['count']]);
        $this->assertSame([300, 260, 119], [$zoom(1000, $window, '1d')['count'], $zoom(1000, $window, '1w')['count'], $zoom(1000, $window, '1mo')['count']], 'no more than one request may ask for');
        $this->assertSame([7, 14], [$zoom(0.5, ['first' => 0, 'count' => 7])['count'], $zoom(2, ['first' => 0, 'count' => 7])['count']], 'seven bars stay seven going in');
        $this->assertSame(['first' => -200, 'count' => 200], $zoom(2, $window, limit: 0), 'and nothing passes the present');

        $wrong = $zoom(2, $window, modules: $this->mutatedModules(['stats-scale.js', 'first + share * (count - next)', 'first + 0.5 * (count - next)']));
        $this->assertNotSame($under($window), $under($wrong), 'CONTROL: a zoom about the centre went unseen');
        $this->assertNotSame(24, $zoom(0.001, $window, modules: $this->mutatedModules(['stats-scale.js', 'Math.min(FEWEST, count)', '1']))['count'], 'CONTROL: a zoom past 24 buckets went unseen');
    }

    public function test_the_end_of_a_zoom_offers_the_next_step_that_way(): void
    {
        $offered = fn (float $count, float $factor, string $step): ?string => $this->probe(['step' => ['stepOffered', ['count' => $count], $factor, $step]])['step'];

        $this->assertSame(['5m', '1d', null, null], [$offered(24, 0.8, '1h'), $offered(300, 1.2, '1h'), $offered(24, 1.2, '1h'), $offered(300, 0.8, '1h')]);
        $this->assertSame([null, null, '1w'], [$offered(24, 0.8, '5m'), $offered(119, 1.2, '1mo'), $offered(300, 1.2, '1d')]);
    }

    public function test_buckets_that_come_later_join_the_ones_held_and_no_bucket_changes_its_number(): void
    {
        $h = self::HOUR_MS;
        $hours = fn (int $from, int $to): array => $this->answer(array_map(fn (int $i): array => [gmdate('Y-m-d\TH:i:s.000\Z', 1_798_416_000 + 3600 * $i), $h, $h, $i * $h, 0, 0, 1], range($from, $to - 1)));
        $out = $this->probe([
            'held' => ['heldOf', $hours(10, 13), null],
            'both' => ['joined', ['$' => 'held'], $hours(7, 11)], 'more' => ['joined', ['$' => 'both'], $hours(13, 15)], 'apart' => ['joined', ['$' => 'held'], $hours(1, 5)],
            'answer' => ['answerOf', ['$' => 'more'], -3, 5], 'time' => ['timeAt', ['$' => 'more'], -2.5], 'number' => ['numberAt', ['$' => 'more'], (1_798_416_000 + 3600 * 7.5) * 1000],
            'past' => ['timeAt', ['$' => 'more'], 7], 'near' => ['trimmed', ['$' => 'more'], ['first' => 3, 'count' => 1]],
        ]);

        $this->assertSame([range(7, 14), -3], [array_map(fn (int $ms): int => intdiv($ms, $h), $out['answer']['series'][0]['values']['working_ms']), $out['more']['first']]);
        $this->assertSame($out['held'], $out['apart'], 'a stretch that does not touch is not put beside it');
        $this->assertSame([(1_798_416_000 + 3600 * 7.5) * 1000, -2.5, (1_798_416_000 + 3600 * 17) * 1000.0], [(float) $out['time'], $out['number'], (float) $out['past']]);
        $this->assertSame([1, 4], [$out['near']['first'], count($out['near']['cells'])]);
    }

    public function test_a_chart_half_way_between_two_buckets_is_cut_at_its_sides_and_its_labels_stay_on_theirs(): void
    {
        $chart = $this->chart();
        $shapes = fn (array $more, int $width): array => $this->probe(['shapes' => ['chartShapes', $more + $chart, ['width' => $width, 'height' => 238]]])['shapes'];
        $cut = $shapes(['lead' => 0.5, 'shown' => 6, 'number' => 0], 648);
        [$marks] = array_values(array_filter($cut, fn (array $s): bool => $s['el'] === 'g'));

        $this->assertSame('url(#stats-cut)', $marks['attrs']['clip-path']);
        // Six bands of 100 px from x = 34, the first of them half gone.
        $this->assertSame([-13, 87, 187, 487], array_values(array_map(fn (array $s) => $s['attrs']['x'], array_filter($marks['children'], fn (array $s): bool => $s['attrs']['class'] === 'stats-worked'))));

        $ticks = fn (int $number): array => array_map(fn (int $i): int => $number + $i, $this->probe(['at' => ['timeTicks', array_fill(0, 12, ['minutes' => 0]), '1d', 2.6, $number]])['at']);
        $this->assertSame([[0, 3, 6, 9], [3, 6, 9, 12]], [$ticks(0), $ticks(1)]);
    }

    public function test_a_buckets_agents_are_listed_by_work_with_those_away_last(): void
    {
        $h = self::HOUR_MS;
        $of = fn (int $worked, int $helped, int $seen): array => ['working_ms' => [$worked], 'helper_ms' => [$helped], 'seen_ms' => [$seen]];
        $answer = ['buckets' => [['collected_ms' => $h]], 'series' => [
            ['key' => 'a', 'values' => $of(0, 0, $h)], ['key' => 'b', 'values' => $of($h / 2, 2 * $h, $h)], ['key' => 'd', 'values' => $of($h, $h, $h)],
        ]];
        $rows = $this->probe(['rows' => ['drillRows', $answer, array_map(fn (string $k): array => ['key' => $k, 'name' => $k], ['a', 'b', 'c', 'd'])]])['rows'];

        $this->assertSame(['d' => 'worked 1h · 1 helper', 'b' => 'worked 30m · 2 helpers', 'a' => 'worked 0s', 'c' => 'away'], array_column($rows, 'words', 'key'));
        $this->assertSame([null, 'Show this hour in 5-minute steps', 'Show this day in 1-hour steps', 'Show this month in 1-week steps'],
            array_values($this->probe(['5m' => ['finerWords', '5m'], '1h' => ['finerWords', '1h'], '1d' => ['finerWords', '1d'], '1mo' => ['finerWords', '1mo']])));
    }

    public function test_the_overview_is_asked_for_at_the_finest_step_that_reaches_all_of_it_and_its_window_can_always_be_seen(): void
    {
        $step = fn (int $days): string => $this->probe(['view' => ['wholeView', self::NOW - $days * 24 * self::HOUR_MS, null, self::NOW]])['view']['step'];
        $this->assertSame(['1d', '1d', '1w', '1mo'], [$step(1), $step(790), $step(900), $step(2000)]);

        $answer = $this->sevenHours();
        ['drawn' => $drawn] = $this->probe(['drawn' => ['stripShapes', $answer, 700, 'UTC']]);
        $this->assertSame(5, substr_count($drawn['shapes'][0]['attrs']['d'], 'M'), 'nothing is drawn where nothing was collected');
        $this->assertSame('14 Dec 2026', $drawn['shapes'][1]['text']);
    }

    // ── fixtures ─────────────────────────────────────────────────────────────────────────────

    /** @return array<string, mixed> `mainChart()`'s answer over seven hours */
    private function chart(bool $filtered = false, ?string $modules = null): array
    {
        return $this->probe(['chart' => ['mainChart', $this->sevenHours(), ['filtered' => $filtered]]], $modules)['chart'];
    }

    /** Two whole hours, one half collected, one not, one with nobody there, the running one, and one not begun. */
    private function sevenHours(): array
    {
        $h = self::HOUR_MS;
        $at = fn (int $hour): string => "2026-12-28T{$hour}:00:00.000Z";

        return $this->answer([
            [$at(14), $h, $h, 3 * $h, 6 * $h, 5, $h], [$at(15), $h, $h, 2 * $h, 0, 2, $h], [$at(16), $h, $h / 2, 2 * $h, $h, 4, $h],
            [$at(17), $h, 0, null, null, null, null], [$at(18), $h, $h, 0, 0, 0, 0], [$at(19), $h, $h / 4, $h, 2 * $h, 4, $h], [$at(20), $h, 0, null, null, null, null],
        ], '2026-12-28T19:15:00.000Z');
    }
}
