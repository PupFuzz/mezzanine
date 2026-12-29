<?php

namespace Tests\Feature\Stats;

use App\Models\User;
use Tests\Feature\Feed\FeedTestCase;
use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\Feature\Support\MeasuresContrast;

/**
 * The Stats page (`docs/design/plan-16028-stats.md` § 10): the page the server sends, and `public/js/stats/stats-page.js`
 * started over that page's own ids against a scripted server — what it says in each state, what it asks for and what it
 * writes in the address. How it looks is a browser's to show: a stand-in document lays nothing out.
 */
class TheStatsPageTest extends FeedTestCase
{
    use AnswersAsTheSeriesRead;
    use DrivesAShippedClientModule;
    use MeasuresContrast;

    /** The server clock `FeedTestCase` sets, which the page's own clock is given too. */
    private const NOW = 1_787_745_600_000;

    private const AGENTS = ['on' => '/api/stats/agents', 'status' => 200, 'body' => ['agents' => [
        ['key' => 'pip', 'seat_id' => 'pip', 'retired' => false, 'species' => 'owl'], ['key' => 'quill', 'seat_id' => 'quill', 'retired' => true, 'species' => 'fox'],
    ]]];

    protected function moduleDir(): string
    {
        return $this->jsRoot().'/stats';
    }

    protected function probeScript(): string
    {
        return __DIR__.'/stats-page-probe.mjs';
    }

    public function test_every_signed_in_account_is_served_the_page_and_nobody_else(): void
    {
        $this->get('/stats')->assertRedirect(route('login'));

        foreach ([$this->account('observer'), $this->account('operator')] as $user) {
            $this->actingAs($user)->get('/stats')->assertOk()->assertSee('<noscript><p class="stats-noscript">The charts need JavaScript.</p></noscript>', false);
        }
    }

    public function test_the_wiring_and_the_page_name_the_same_elements(): void
    {
        $js = file_get_contents($this->moduleDir().'/stats-page.js').file_get_contents($this->moduleDir().'/stats-panels.js');
        preg_match_all("/\\bel\\('([a-z-]+)'\\)/", $js, $wired);
        $page = $this->page();
        // The ids only a label or a heading points at.
        $labels = array_map(fn (\DOMAttr $a): string => $a->value, iterator_to_array($page['xpath']->query('//*[@id="stats-body"]//@aria-labelledby'), false));

        $this->assertEqualsCanonicalizing($page['ids'], array_values(array_unique([...array_map(fn (string $id): string => "stats-{$id}", $wired[1]), ...$labels])));
    }

    public function test_the_page_opens_on_the_last_day_and_draws_what_the_server_answers(): void
    {
        [$first] = $this->readings([]);

        $this->assertSame(['1 hour', '24 hours'], $first['pressed']);
        $this->assertSame(['?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z'], $first['addresses'], 'the address names the whole view');
        $this->assertSame('Tue 25 Aug, 12:00 — Wed 26 Aug, 12:00 · your local time', $first['range']);
        $this->assertSame([2, 'Wed 26 Aug, 11:00 – 12:00 · 2 working on average · 3 worked · 1 helper running'], [$first['rows'], $first['readout']]);
        $this->assertSame(['Agents: all 2', 'pip quill — retired'], [$first['filter-words'], $first['agents']]);
        $this->assertSame([null, null, null, null, null, false], [$first['problem'], $first['notice'], $first['trouble'], $first['offers'], $first['sign'], $first['later']]);
    }

    public function test_each_state_without_a_chart_says_why(): void
    {
        $never = $this->answer([['2026-08-26T10:00:00.000Z', self::HOUR_MS, 0, null, null, null, null]]);
        $never['collected'] = ['from' => null, 'through' => null] + $never['collected'];
        $said = fn (int $status, ?array $body): array => array_filter(array_intersect_key(
            $this->readings([], ['on' => '/api/stats/series', 'status' => $status, 'body' => $body])[0], ['trouble' => 0, 'offers' => 0, 'sign' => 0, 'drawn' => 0],
        ));

        $this->assertSame(['sign' => 'Nothing counted yet. Counting starts when this server\'s stats job first runs.'], $said(200, $never));
        $this->assertSame(['trouble' => 'You have been signed out.', 'offers' => 'sign in again'], $said(401, []));

        foreach ([[0, []], [500, []], [200, null], [503, ['message' => 'down']]] as [$status, $body]) {
            $this->assertSame(['trouble' => 'Could not load Tue 25 Aug, 12:00 — Wed 26 Aug, 12:00.', 'offers' => 'retry'], $said($status, $body), "HTTP {$status}");
        }
    }

    public function test_a_refusal_offers_only_the_press_that_would_be_answered(): void
    {
        $offered = fn (string $address, bool $longerStep, ?string $modules = null): array => array_intersect_key($this->readings([], [
            'on' => '/api/stats/series', 'status' => 422, 'body' => ['message' => 'The server\'s sentence.', 'longer_step' => $longerStep],
        ], $modules, $address)[0], ['trouble' => 0, 'offers' => 0]);
        $of = fn (?string $offers): array => ['trouble' => 'The server\'s sentence.', 'offers' => $offers];

        $this->assertSame($of('show it in 1 day steps'), $offered('', true));
        $this->assertSame($of('show it in 1 day steps'), $offered('?agents=pip', true));
        $this->assertSame($of('show every agent'), $offered('?agents=nobody', false));
        $this->assertSame($of(null), $offered('', false));

        $wrong = $offered('?agents=nobody', false, $this->mutatedModules(['stats-page.js', 'if (!answer.longerStep)', 'if (false)']));
        $this->assertNotSame($of('show every agent'), $wrong, 'CONTROL: a step offered for a refused agent went unseen');
    }

    public function test_a_failure_keeps_the_last_chart_dimmed_and_a_retry_brings_the_next(): void
    {
        $run = fn (?string $modules = null): array => $this->readings([
            ['answers' => [['on' => '/api/stats/series', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null]],
            ['answers' => [$this->series()], 'press' => ['stats-offers', 'retry']],
        ], modules: $modules);
        [$first, $failed, $again] = $run();

        $this->assertSame([true, true, $first['readout']], [$failed['drawn'], $failed['dimmed'], $failed['readout']]);
        $this->assertSame([true, false, null], [$again['drawn'], $again['dimmed'], $again['trouble']]);
        $this->assertSame([false, true, false], array_map(fn (array $r): bool => $r['panels']['Where the time went']['dimmed'], [$first, $failed, $again]));
        $this->assertFalse($run($this->mutatedModules(['stats-page.js', 'chart = blank ? null : chart;', 'chart = null;']))[1]['drawn'], 'CONTROL: a failure that clears the chart went unseen');
    }

    public function test_the_other_charts_are_drawn_from_the_same_view(): void
    {
        [$first] = $this->readings([]);

        $this->assertSame([
            '2 agents working, on average of 1 present', '0 helpers started 0.5 running on average', '0s waiting on a person 0% of the time present',
            'not measured yet tokens Mezzanine does not collect token usage yet',
        ], $first['tiles']);
        $this->assertSame(['Where the time went', 'Turns and tool calls', 'Asking a person', 'Ways of working', 'Compactions, sessions and late reports',
            'Errors by kind', 'Helpers by type', 'Models', 'Hours of the day'], array_keys($first['panels']));
        $this->assertSame([2, 2, 24], array_map(fn (string $title): int => $first['panels'][$title]['rows'], ['Where the time went', 'Helpers by type', 'Hours of the day']));
        $this->assertSame('Wed 26 Aug, 11:00 – 12:00 · coder: 3', $first['panels']['Helpers by type']['readout']);
        $this->assertSame(['No turn ended on an error in this range.', false], [$first['panels']['Errors by kind']['said'], $first['panels']['Errors by kind']['drawn']]);
    }

    public function test_a_view_that_never_loaded_leaves_no_sentence_standing_as_its_own(): void
    {
        $errors = fn (?string $modules = null): array => array_map(fn (array $r): array => [$r['panels']['Errors by kind']['said'], $r['panels']['Errors by kind']['saidDimmed']], $this->readings([
            ['answers' => [['on' => 'by=total', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null]],
            ['answers' => [$this->series()], 'press' => ['stats-offers', 'retry']],
        ], modules: $modules));
        $none = 'No turn ended on an error in this range.';

        $this->assertSame([[$none, false], [$none, true], [$none, false]], $errors());
        $this->assertSame([$none, false], $errors($this->mutatedModules(['stats-panel-view.js', "[said, drawn].forEach((node) => node.classList.add('dimmed'))", "drawn.classList.add('dimmed')"]))[1],
            'CONTROL: the sentence of the view before, undimmed, went unseen');
    }

    public function test_the_hours_are_read_by_the_hour_over_the_last_days_the_server_answers(): void
    {
        $read = function (?string $modules = null): array {
            $reads = $this->readings([['press' => ['stats-ranges', '12 months']]], modules: $modules)[1]['reads'];
            [$hours] = array_values(preg_grep('/&measures=working_ms&by=total$/', $reads));
            parse_str((string) parse_url($hours, PHP_URL_QUERY), $asked);

            return [$asked['step'], (strtotime($asked['to']) - strtotime($asked['from'])) / 86_400];
        };

        $this->assertSame(['1h', 92], $read());
        $this->assertSame(['1w', 365], $read($this->mutatedModules(['stats-panels.js', 'seriesUrl(hoursView(view), zone', 'seriesUrl(view, zone'])), 'CONTROL: the page\'s own view asked for went unseen');
    }

    public function test_a_smaller_chart_that_does_not_come_says_so_alone_and_is_asked_for_again(): void
    {
        $run = fn (?string $modules = null): array => $this->readings([
            ['answers' => [['on' => 'by=helper_type', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null]],
            ['answers' => [$this->helpers()], 'retry' => 'Helpers by type'],
        ], modules: $modules);
        [, $failed, $again] = $run();

        $this->assertSame(['This chart could not be loaded.', 'retry', true, true], array_map(fn (string $k) => $failed['panels']['Helpers by type'][$k], ['trouble', 'retry', 'drawn', 'dimmed']));
        $this->assertSame([null, null, false], [$failed['trouble'], $failed['panels']['Errors by kind']['trouble'], $failed['panels']['Hours of the day']['dimmed']]);
        $this->assertCount(1, $again['reads']);
        $this->assertSame([null, null, true, false], array_map(fn (string $k) => $again['panels']['Helpers by type'][$k], ['trouble', 'retry', 'drawn', 'dimmed']));
        $this->assertFalse($run($this->mutatedModules(['stats-panels.js', '                panel.card.dim();', '']))[1]['panels']['Helpers by type']['dimmed'],
            'CONTROL: a chart of the view before, undimmed, went unseen');
    }

    public function test_a_smaller_charts_answer_to_a_view_already_left_is_dropped(): void
    {
        $late = ['wait' => 30, 'on' => 'by=helper_type'] + $this->helpers();
        // The first view's breakdown is still on its way when the second view has all of its own.
        $left = [['answers' => [$late], 'press' => ['stats-earlier', null], 'soon' => true], ['answers' => [['on' => 'by=helper_type', 'status' => 500, 'body' => []]], 'press' => ['stats-later', null]]];

        $trouble = fn (?string $modules = null): ?string => $this->readings($left, modules: $modules)[2]['panels']['Helpers by type']['trouble'];
        $this->assertNotNull($trouble());
        $this->assertNull($trouble($this->mutatedModules(['stats-panels.js', 'if (mine !== shown)', 'if (false)'])), 'CONTROL: the older answer painted over the newer went unseen');
    }

    public function test_a_stopped_collection_stands_in_the_problem_line_and_a_catching_up_one_does_not(): void
    {
        $first = fn (string $heldBy): array => $this->readings([], $this->series($heldBy))[0];

        $this->assertSame(['Stats have not been collected since 12:00 (0s ago). The charts stop there.', null], [$first('job')['problem'], $first('job')['notice']]);
        $this->assertSame([null, 'Stats are catching up: collected through 12:00.'], [$first('catching_up')['problem'], $first('catching_up')['notice']]);
    }

    public function test_the_filter_asks_the_server_for_the_chosen_agents_and_none_asks_for_nothing(): void
    {
        [, $one, $none, $all] = $this->readings([['tick' => 'quill — retired'], ['press' => ['stats-none', null]], ['press' => ['stats-offers', 'show every agent']]]);

        $this->assertStringContainsString('&agents=pip', $one['addresses'][0]);
        $this->assertSame([], preg_grep('#/api/stats/agents#', $one['reads']), 'the list of agents is the same one');
        $this->assertSame($one['reads'], preg_grep('/&agents=pip$/', $one['reads']), 'every chart is of the agents chosen');
        $this->assertSame(['Agents: pip', 'pip quill — retired'], [$one['filter-words'], $one['agents']]);
        $this->assertSame(['No agent is chosen.', false, [], null, null], [$none['trouble'], $none['drawn'], $none['reads'], $none['tiles'], $none['panels']]);
        $this->assertSame([null, true, 'Agents: all 2'], [$all['trouble'], $all['drawn'], $all['filter-words']]);
    }

    public function test_an_answer_to_a_view_already_left_is_dropped(): void
    {
        $late = ['on' => 'step=1d', 'status' => 500, 'body' => [], 'wait' => 30];
        $left = [['answers' => [$late], 'press' => ['stats-steps', '1 day'], 'press2' => ['stats-steps', '1 hour']]];

        $this->assertNull($this->readings($left)[1]['trouble']);
        $this->assertNotNull($this->readings($left, modules: $this->mutatedModules(['stats-page.js', 'if (mine === asked)', 'if (mine <= asked)']))[1]['trouble'],
            'CONTROL: the older answer painted over the newer went unseen');
    }

    public function test_the_back_button_draws_the_view_the_address_names(): void
    {
        [$first, $week, $back] = $this->readings([['press' => ['stats-ranges', '7 days']], ['back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z']]);

        $this->assertSame(['1 hour', '7 days'], $week['pressed']);
        $this->assertSame([$first['pressed'], $first['range'], []], [$back['pressed'], $back['range'], $back['addresses']], 'and puts no new entry in the history');
    }

    public function test_a_pointer_reads_out_the_bucket_under_it(): void
    {
        [$first, $over, $left] = $this->readings([['point' => 100], ['leave' => 'mouse']]);

        $this->assertStringStartsWith('Wed 26 Aug, 10:00 – 11:00', $over['readout']);
        $this->assertSame($first['readout'], $left['readout'], 'and the newest again once it has left');
    }

    public function test_a_tapped_bucket_stays_read_out_until_another_is_tapped(): void
    {
        $tapped = fn (?string $modules = null): array => array_map(
            fn (array $reading): string => substr($reading['readout'], 0, strlen('Wed 26 Aug, 10:00')),
            $this->readings([['tap' => 100], ['tap' => 900], ['tap' => 100]], modules: $modules),
        );

        $this->assertSame(['Wed 26 Aug, 11:00', 'Wed 26 Aug, 10:00', 'Wed 26 Aug, 11:00', 'Wed 26 Aug, 10:00'], $tapped());
        $this->assertSame('Wed 26 Aug, 11:00', $tapped($this->mutatedModules(['stats-page.js', "if (pointerType !== 'touch')", 'if (true)']))[1],
            'CONTROL: a readout that goes with the finger went unseen');
    }

    public function test_the_server_answers_every_read_the_buttons_make(): void
    {
        $steps = ['5 min', '1 hour', '1 day', '1 week', '1 month'];
        $presses = [];

        // Each range, then every step from it: the longest and the shortest views the buttons reach.
        foreach (['24 hours', '7 days', '30 days', '12 months'] as $range) {
            foreach ($steps as $step) {
                $presses[] = ['press' => ['stats-ranges', $range]];
                $presses[] = ['press' => ['stats-steps', $step]];
                $presses[] = ['press' => ['stats-earlier', null]];
            }
        }

        $reads = array_unique(array_merge(...array_column($this->readings($presses), 'reads')));
        $this->assertGreaterThan(20, count($reads));
        $this->actingAs($this->account('observer'));

        foreach ($reads as $url) {
            $answer = $this->getJson($url);

            // Five-minute rows are kept for a limited time, and the page offers the hour in their place.
            if (! str_contains((string) $answer->json('message'), 'is kept by the hour')) {
                $this->assertSame(200, $answer->status(), $url.' '.$answer->getContent());
            }
        }
    }

    public function test_the_charts_words_and_marks_can_be_told_from_the_paper_they_are_on(): void
    {
        $css = (string) file_get_contents(public_path('css/mezzanine.css'));
        $ratio = function (string $on, string $under) use ($css): float {
            $of = function (string $token) use ($css): array {
                $this->assertSame(1, preg_match("/^    --{$token}: (#[0-9a-f]{6});$/m", $css, $m), "--{$token} is not declared once as a colour");

                return $this->rgbOf($m[1]);
            };

            return $this->contrastRatio($of($on), $of($under));
        };

        foreach (['stats-working', 'stats-helpers', 'stats-worked-edge', 'stats-dust-edge', 'stats-finished', 'stats-waiting', 'stats-stuck', 'stats-unsure'] as $mark) {
            $this->assertGreaterThanOrEqual(3.0, $ratio($mark, 'lobby-plaque'), $mark);
        }

        foreach (['stats-working', 'stats-helpers'] as $line) {
            $this->assertGreaterThanOrEqual(3.0, $ratio($line, 'stats-worked'), "{$line} over a bar");
        }

        $this->assertGreaterThanOrEqual(4.5, $ratio('lobby-plaque-ink', 'stats-dust'), 'the words on a dust sheet');
        $this->assertLessThan(3.0, $ratio('stats-rule', 'lobby-plaque'), 'CONTROL: the faint rule reads as a mark');
    }

    // ── the rig ──────────────────────────────────────────────────────────────────────────────

    /**
     * The page's readings after its start and after each step, its agents' list and its chart answered as `$series` says.
     *
     * @param  list<array<string, mixed>>  $steps
     * @param  array<string, mixed>|null  $series
     * @return list<array<string, mixed>>
     */
    private function readings(array $steps, ?array $series = null, ?string $modules = null, string $address = ''): array
    {
        $page = $this->page();

        return $this->probe(['ids' => $page['ids'], 'hidden' => $page['hidden'], 'box' => $page['box'], 'search' => $address, 'now' => self::NOW,
            'answers' => [self::AGENTS, ['on' => 'by=', 'status' => 200, 'body' => ['series' => []]], $this->helpers(), $series ?? $this->series()], 'steps' => $steps], $modules);
    }

    /** @return array<string, mixed> two whole hours, up to the page's own */
    private function series(?string $heldBy = null): array
    {
        $h = self::HOUR_MS;

        return ['on' => 'by=total', 'status' => 200, 'body' => $this->answer([
            ['2026-08-26T10:00:00.000Z', $h, $h, 2 * $h, 0, 2, $h], ['2026-08-26T11:00:00.000Z', $h, $h, 2 * $h, $h, 3, $h],
        ], '2026-08-26T12:00:00.000Z', $heldBy)];
    }

    /** @return array<string, mixed> one type of helper over the two hours */
    private function helpers(): array
    {
        return ['on' => 'by=helper_type', 'status' => 200, 'body' => ['series' => [['key' => 'coder', 'values' => ['helpers_started' => [1, 3], 'helper_ms' => [60_000, 180_000]]]]]];
    }

    private function account(string $role): User
    {
        return User::factory()->twoFactorConfirmed()->create(['role' => $role]);
    }

    /** @return array{ids: list<string>, hidden: list<string>, box: string, xpath: \DOMXPath} the page as it is served, read by a parser */
    private function page(): array
    {
        $dom = new \DOMDocument;
        $this->assertTrue(@$dom->loadHTML('<?xml encoding="utf-8"?>'.$this->actingAs($this->account('observer'))->get('/stats')->getContent()));
        $xpath = new \DOMXPath($dom);
        $ids = fn (string $which): array => array_map(fn (\DOMElement $e): string => $e->getAttribute('id'), iterator_to_array($xpath->query("//*[starts-with(@id, 'stats-')]{$which}"), false));

        return ['ids' => $ids(''), 'hidden' => $ids('[@hidden]'), 'box' => $dom->getElementById('stats-body')->getAttribute('data-furniture-box'), 'xpath' => $xpath];
    }
}
