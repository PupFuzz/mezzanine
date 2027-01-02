<?php

namespace Tests\Feature\Stats;

use App\Models\User;
use PHPUnit\Framework\AssertionFailedError;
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

    /** The charts a key is pressed on: the main one, one drawn from the total, and one with a read of its own. */
    private const KEYED = ['stats-chart', 'Turns and tool calls', 'Helpers by type'];

    /** A page that leaves the keyboard on what it has hidden. */
    private const UNKEPT = ['../wire/page-element.js', "if (!on.isConnected || on.disabled || on.closest('[hidden]') !== null) {", 'if (false) {'];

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
        $js = implode('', array_map(fn (string $module): string => file_get_contents("{$this->moduleDir()}/{$module}"), ['stats-page.js', 'stats-card.js', 'stats-panels.js']));
        preg_match_all("/\\bel\\('([a-z-]+)'\\)/", $js, $wired);
        $page = $this->page();
        // The ids only a label or a heading points at.
        $labels = array_map(fn (\DOMAttr $a): string => $a->value, iterator_to_array($page['xpath']->query('//*[@id="stats-body"]//@*[name() = "aria-labelledby" or name() = "aria-describedby"]'), false));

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
        $offered = fn (string $address, bool $longerStep, bool $everyAgent, ?string $modules = null): array => array_intersect_key($this->readings([], [
            'on' => '/api/stats/series', 'status' => 422, 'body' => ['message' => 'The server\'s sentence.', 'longer_step' => $longerStep, 'every_agent' => $everyAgent],
        ], $modules, $address)[0], ['trouble' => 0, 'offers' => 0]);
        $of = fn (?string $offers): array => ['trouble' => 'The server\'s sentence.', 'offers' => $offers];

        $this->assertSame($of('show it in 1 day steps'), $offered('', true, false));
        $this->assertSame($of('show it in 1 day steps'), $offered('?agents=pip', true, false));
        $this->assertSame($of('show every agent'), $offered('?agents=nobody', false, true));
        $this->assertSame($of(null), $offered('', false, false));
        $this->assertSame($of(null), $offered('?agents=pip', false, false), 'a refusal that is not about the agents chosen');

        $everyone = $offered('?agents=pip', false, false, $this->mutatedModules(['stats-page.js', 'answer.everyAgent ? everyone : []', 'everyone']));
        $this->assertSame($of('show every agent'), $everyone, 'CONTROL: every agent offered for a refusal that is not about them went unseen');
        $wrong = $offered('?agents=nobody', false, true, $this->mutatedModules(['stats-page.js', 'if (!answer.longerStep)', 'if (false)']));
        $this->assertNotSame($of('show every agent'), $wrong, 'CONTROL: a step offered for a refused agent went unseen');
    }

    public function test_a_failure_keeps_the_last_chart_dimmed_and_a_retry_brings_the_next(): void
    {
        $run = fn (?string $modules = null): array => $this->readings([
            ['answers' => [['on' => '/api/stats/series', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null]],
            ['answers' => [$this->everyHour()], 'press' => ['stats-offers', 'retry']],
        ], modules: $modules);
        [$first, $failed, $again] = $run();

        $this->assertSame([true, true, $first['readout']], [$failed['drawn'], $failed['dimmed'], $failed['readout']]);
        $this->assertSame([true, false, null], [$again['drawn'], $again['dimmed'], $again['trouble']]);
        $this->assertSame([false, true, false], array_map(fn (array $r): bool => $r['panels']['Where the time went']['dimmed'], [$first, $failed, $again]));
        $this->assertFalse($run($this->mutatedModules(['stats-card.js', 'chart = blank ? null : chart;', 'chart = null;']))[1]['drawn'], 'CONTROL: a failure that clears the chart went unseen');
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
            ['answers' => [$this->everyHour()], 'press' => ['stats-offers', 'retry']],
        ], $this->everyHour(), $modules));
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
        ], $this->everyHour(), $modules);
        [, $failed, $again] = $run();

        $this->assertSame(['This chart could not be loaded.', 'retry', true, true], array_map(fn (string $k) => $failed['panels']['Helpers by type'][$k], ['trouble', 'retry', 'drawn', 'dimmed']));
        $this->assertSame([null, null, false], [$failed['trouble'], $failed['panels']['Errors by kind']['trouble'], $failed['panels']['Hours of the day']['dimmed']]);
        $this->assertCount(1, $again['reads']);
        $this->assertSame([null, null, true, false], array_map(fn (string $k) => $again['panels']['Helpers by type'][$k], ['trouble', 'retry', 'drawn', 'dimmed']));
        $this->assertFalse($run($this->mutatedModules(['stats-panels.js', '                panel.card.dim();', '']))[1]['panels']['Helpers by type']['dimmed'],
            'CONTROL: a chart of the view before, undimmed, went unseen');

        $on = 'Helpers by type';
        $moved = [['focus' => $on], ['answers' => [['on' => 'by=helper_type', 'status' => 500, 'body' => []]]] + $this->keys($on, 'Shift+ArrowLeft')];
        $of = fn (array $reading): array => [$reading['panels'][$on]['readout'], $reading['panels'][$on]['ringed']];
        $last = fn (array $more, ?string $modules = null): array => array_last($this->readings([...$moved, ...$more], $this->everyHour(), $modules));

        $this->assertSame(['Tue 25 Aug, 11:00 – 12:00 · not loaded', false], $of($last([])));
        $this->assertSame('Tue 25 Aug, 11:00 – 12:00', $last([$this->keys($on, 'Enter')])['card']['when'] ?? null);
        $this->assertSame(['Tue 25 Aug, 10:00 – 11:00 · not loaded', false], $of($last([$this->keys($on, 'ArrowLeft')])));
        $this->assertSame(['Tue 25 Aug, 10:00 – 11:00 · coder: 1', true], $of($last([$this->keys($on, 'ArrowLeft'), ['answers' => [$this->everyHelper()], 'retry' => $on]])));
        $quiet = $this->mutatedModules(['stats-panel-view.js', "            lost = true;\n            readOut();", '            lost = true;']);
        $this->assertSame('Tue 25 Aug, 11:00 – 12:00 · figures to come', $of($last([], $quiet))[0], 'CONTROL: a readout that still waits for a read that has failed went unseen');
    }

    public function test_a_smaller_charts_answer_to_a_view_already_left_is_dropped(): void
    {
        // The first view's breakdown comes when the second view has all of its own.
        $left = [['answers' => [['gate' => 'left'] + $this->helpers()], 'press' => ['stats-earlier', null]],
            ['answers' => [['on' => 'by=helper_type', 'status' => 500, 'body' => []]], 'press' => ['stats-later', null]], ['open' => 'left']];

        $trouble = fn (?string $modules = null): ?string => $this->readings($left, $this->everyHour(), $modules)[3]['panels']['Helpers by type']['trouble'];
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
        $this->assertNotSame([], $one['reads']);
        $this->assertSame([], preg_grep('#/api/stats/agents#', $one['reads']), 'the list of agents is the same one');
        $this->assertSame($one['reads'], preg_grep('/&agents=pip$/', $one['reads']), 'every chart is of the agents chosen');
        $this->assertSame(['Agents: pip', 'pip quill — retired'], [$one['filter-words'], $one['agents']]);
        $this->assertSame(['No agent is chosen.', false, [], null, null], [$none['trouble'], $none['drawn'], $none['reads'], $none['tiles'], $none['panels']]);
        $this->assertSame([null, true, 'Agents: all 2'], [$all['trouble'], $all['drawn'], $all['filter-words']]);
    }

    public function test_an_answer_to_a_view_already_left_is_dropped(): void
    {
        $late = ['on' => 'step=1d&from=2026-08-02', 'status' => 500, 'body' => [], 'gate' => 'left'];
        $left = [['answers' => [$late], 'press' => ['stats-steps', '1 day'], 'press2' => ['stats-steps', '1 hour']], ['open' => 'left']];
        $of = fn (?string $modules = null): array => array_map(fn (array $r): array => [$r['busy'], $r['trouble'] !== null], array_slice($this->readings($left, $this->everyHour(), $modules), 1));

        $this->assertSame([[false, false], [false, false]], $of(), 'the newer view is drawn before the older answer comes, and after');
        $this->assertSame([false, true], $of($this->mutatedModules(['stats-page.js', 'if (mine === asked)', 'if (mine <= asked)']))[1], 'CONTROL: the older answer painted over the newer went unseen');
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
        $tapped = fn (string $kind, ?string $modules = null): array => array_map(
            fn (array $reading): string => substr($reading['readout'], 0, strlen('Wed 26 Aug, 10:00')),
            $this->readings([['tap' => 100, 'kind' => $kind], ['tap' => 900, 'kind' => $kind], ['tap' => 100, 'kind' => $kind]], modules: $modules),
        );

        foreach (['touch', 'pen'] as $kind) {
            $this->assertSame(['Wed 26 Aug, 11:00', 'Wed 26 Aug, 10:00', 'Wed 26 Aug, 11:00', 'Wed 26 Aug, 10:00'], $tapped($kind), $kind);
            $this->assertSame('Wed 26 Aug, 11:00', $tapped($kind, $this->mutatedModules(['stats-canvas.js', "if (!stays() && (pointerType === 'mouse' || tapped === null))", 'if (true)']))[1],
                "CONTROL: a readout that goes with the {$kind} went unseen");
        }
    }

    public function test_a_pen_held_over_a_chart_takes_its_readout_with_it(): void
    {
        $after = fn (array $steps, ?string $modules = null): string => substr(array_last($this->readings($steps, $this->everyHour(), $modules))['readout'], 0, strlen('Wed 26 Aug, 10:00'));
        $over = fn (int $x): array => ['point' => $x, 'kind' => 'pen'];
        $tap = [['tap' => 100, 'kind' => 'pen'], ['card' => 'Escape']];
        [$newest, $tapped, $other] = ['Wed 26 Aug, 11:00', 'Tue 25 Aug, 13:00', 'Wed 26 Aug, 00:00'];

        $this->assertSame([$other, $newest], [$after([$over(550)]), $after([$over(550), ['leave' => 'pen']])]);
        $this->assertSame($tapped, $after([...$tap, $over(100), ['leave' => 'pen']]), 'what it tapped stays as the pen rises from it');
        $this->assertSame($newest, $after([...$tap, $over(550), ['leave' => 'pen']]), 'until it is held over another');
        $this->assertSame($newest, $after([$over(100), ['leave' => 'pen'], $over(100), ['leave' => 'pen']]), 'and a bar passed over twice was never tapped');

        $this->assertSame($other, $after([$over(550), ['leave' => 'pen']], $this->mutatedModules(['stats-canvas.js', "(pointerType === 'mouse' || tapped === null)", "pointerType === 'mouse'"])),
            'CONTROL: a readout left by a pen that touched nothing went unseen');
        $this->assertSame($newest, $after([...$tap, $over(100), ['leave' => 'pen']], $this->mutatedModules(['stats-canvas.js', 'unpressed(event) && over !== tapped', 'unpressed(event)'])),
            'CONTROL: a tapped bar lost as the pen rises went unseen');
    }

    public function test_a_smaller_chart_forgets_what_was_tapped_on_the_view_before(): void
    {
        // The sixth bar of each view: of 24, and then of 168, across the same 1227 px from x = 39.
        $pen = ['on' => 'Where the time went', 'kind' => 'pen'];
        $steps = [['tap' => 316] + $pen, ['press' => ['stats-ranges', '7 days']], ['point' => 79] + $pen, ['leave' => 'pen'] + $pen];
        $read = fn (?string $modules = null): array => array_map(fn (array $r): string => substr($r['panels']['Where the time went']['readout'], 0, strlen('Wed 26 Aug, 11:00')), $this->readings($steps, $this->everyHour(), $modules));
        $shown = $read();

        $this->assertSame(['Wed 26 Aug, 11:00', 'Tue 25 Aug, 17:00', 'Wed 26 Aug, 11:00', 'Wed 19 Aug, 17:00'], array_slice($shown, 0, 4), 'the sixth bar of each view');
        $this->assertSame('Wed 26 Aug, 11:00', $shown[4], 'a bar only passed over goes with the pen, whatever was tapped in its place before');
        $this->assertSame('Wed 19 Aug, 17:00', $read($this->mutatedModules(['stats-panel-view.js', '            canvas.forget();', '']))[4], 'CONTROL: a bar kept for one tapped on the view before went unseen');
    }

    public function test_a_drag_slides_the_chart_and_ends_as_one_entry_in_the_history(): void
    {
        // The plot is 1000 px wide from x = 39, 24 hours across it: 250 px is six hours.
        $run = fn (?string $modules = null): array => $this->readings([['drag' => [300, 550]], ['back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z']], $this->everyHour(), $modules);
        [$first, $slid, $back] = $run();

        $this->assertSame([[], 24, null, 'Agents and helpers, Tue 25 Aug, 06:00 — Wed 26 Aug, 06:00, 1 hour steps'],
            [$slid['moving'][0]['addresses'], $slid['moving'][0]['rows'], $slid['trouble'], $slid['name']], 'the address waits for the drag to end');
        $this->assertStringStartsWith('Tue 25 Aug, 06:00 — Wed 26 Aug, 06:00', $slid['moving'][0]['range'], 'and the range in words does not');
        $this->assertSame(['?step=1h&from=2026-08-25T06:00:00.000Z&to=2026-08-26T06:00:00.000Z'], $slid['addresses']);
        $this->assertSame([null, true], [$slid['card'], $slid['later']], 'a drag is no press on a bar');
        $this->assertSame([$first['range'], $first['name']], [$back['range'], $back['name']]);

        $each = $run($this->mutatedModules(['stats-timeline.js', '        page.moved(chart(), range());

        if (!sweeping) {', '        settle();

        if (!sweeping) {']))[1];
        $this->assertGreaterThan(1, count($each['moving'][0]['addresses']), 'CONTROL: an entry in the history for every move of a drag went unseen');
    }

    public function test_the_other_charts_follow_a_drag_once_when_it_ends(): void
    {
        $run = fn (?string $modules = null): array => $this->readings([['drag' => [300, 550]]], $this->everyHour(), $modules);
        $of = fn (array $reading): array => [$reading['panels']['Where the time went']['readout'], array_values(preg_grep('/&by=(error|helper_type|model)(&|$)/', $reading['reads']))];
        [$first, $slid] = $run();
        $asked = fn (string $by, string $from, string $to): string => '/api/stats/series?step=1h&from='.urlencode($from).'&to='.urlencode($to).'&tz=UTC&measures='.$by;
        $new = array_map(fn (string $by): string => $asked($by, '2026-08-25T06:00:00.000Z', '2026-08-26T06:00:00.000Z'), ['turns_errored&by=error', 'helpers_started%2Chelper_ms&by=helper_type', 'samples&by=model']);

        $this->assertSame([$of($first)[0], []], $of($slid['moving'][0]), 'nothing of theirs is read or drawn while the hand is down');
        $this->assertStringStartsWith('Wed 26 Aug, 05:00 – 06:00', $slid['panels']['Where the time went']['readout']);
        $this->assertSame([24, $new], [$slid['panels']['Where the time went']['rows'], $of($slid)[1]], 'and each is asked for once, over the view it ended at');

        $still = $run($this->mutatedModules(['stats-page.js', '            paint(view, chart, answer);', '            card.paint(chart, []);']))[1];
        $this->assertSame([$of($first)[0], []], $of($still), 'CONTROL: charts left on the view before went unseen');

        $each = $run($this->mutatedModules(['stats-timeline.js', '        page.moved(chart(), range());

        if (!sweeping) {', '        settle();

        if (!sweeping) {']))[1];
        $this->assertNotSame([$of($first)[0], []], $of($each['moving'][0]), 'CONTROL: charts drawn at every move of a drag went unseen');
    }

    public function test_a_screen_each_side_is_ready_before_it_is_moved_into(): void
    {
        $asked = fn (array $reading): array => array_values(array_filter(array_map(function (string $url): ?string {
            parse_str((string) parse_url($url, PHP_URL_QUERY), $q);

            return ($q['by'] ?? null) === 'total' && $q['measures'] !== 'working_ms' ? substr($q['from'], 5, 8).' '.substr($q['to'], 5, 8) : null;
        }, $reading['reads'])));
        [$first, $slid, $far] = $this->readings([['drag' => [300, 550]], ['drag' => [100, 1000], 'drag2' => [100, 1000], 'drag3' => [100, 1000]]], $this->everyHour());

        $this->assertSame(['08-25T12 08-26T12', '08-24T12 08-25T12'], $asked($first), 'and none past the present');
        $this->assertSame(['08-24T06 08-24T12'], $asked($slid), 'only what was not held');
        $this->assertSame('Agents and helpers, Sat 22 Aug, 12:00 — Sun 23 Aug, 12:00, 1 hour steps', $far['name'], 'a view past all that is held is read when the drag ends');
        $this->assertNull($far['trouble']);

        // Asked for in the middle of a drag, and slow: it comes once the hand has let go, 19 hours of a screen of 24.
        $slow = fn (?string $modules = null): array => $asked($this->readings([['answers' => [['wait' => 400] + $this->everyHour()], 'drag' => [300, 1050], 'soon' => true], ['late' => true]], $this->everyHour(), $modules)[2]);
        $this->assertSame(['08-23T18 08-23T23'], $slow(), 'a whole screen at rest, however its start was asked for');
        $this->assertSame([], $slow($this->mutatedModules(['stats-timeline.js', 'keepReady(timer === null ? READY.resting : READY.moving)', 'keepReady(READY.moving)'])), 'CONTROL: half a screen at rest went unseen');
        $this->assertNotSame([], $asked($this->readings([['drag' => [300, 900]]], $this->everyHour())[1]['moving'][0]), 'and more is asked for before the hand lets go');
    }

    public function test_the_wheel_zooms_and_gives_the_page_its_scroll_back_at_either_end(): void
    {
        [, $in, $out, $most, $aside] = $this->readings([
            ['wheel' => ['deltaY' => -100, 'x' => 534]], ['wheel' => ['deltaY' => 100, 'x' => 534, 'times' => 5]], ['wheel' => ['deltaY' => 100, 'x' => 534, 'times' => 20]],
            ['wheel' => ['deltaX' => -500, 'x' => 534]],
        ], $this->everyHour());

        $this->assertSame([[false], ['switch to 5 min?'], []], [$in['moving'][0], $in['offered'], $in['addresses']], '24 hours is as near as an hour step goes');
        $this->assertSame([[true, true, true, true, true], [], 1], [$out['moving'][0], $out['offered'], count($out['addresses'])], 'a turn of the wheel is one entry');
        $this->assertSame([['switch to 1 day?'], 'Agents and helpers, Fri 14 Aug, 00:00 — Wed 26 Aug, 12:00, 1 hour steps'], [$most['offered'], $most['name']]);
        $this->assertFalse(end($most['moving'][0]));
        $this->assertSame('Agents and helpers, Fri 7 Aug, 18:00 — Thu 20 Aug, 06:00, 1 hour steps', $aside['name'], 'a sideways wheel slides');
    }

    public function test_a_button_pressed_before_a_zoom_has_settled_is_the_view_the_page_stays_on(): void
    {
        $run = fn (?string $modules = null): array => $this->readings([['answers' => [['wait' => 20] + $this->everyHour()], 'wheel' => ['deltaY' => 100, 'x' => 534], 'press' => ['stats-ranges', '7 days']]], $this->everyHour(), $modules)[1];

        $this->assertSame([1, ['1 hour', '7 days']], [count($run()['addresses']), $run()['pressed']]);
        $this->assertCount(2, $run($this->mutatedModules(['stats-page.js', "        time.drop();\n", '']))['addresses'], 'CONTROL: a zoom that settled over the button went unseen');
    }

    public function test_the_keyboard_moves_the_bucket_the_screen_and_the_zoom(): void
    {
        $keys = fn (array $keys): array => $this->readings([array_combine(array_map(fn (int $i): string => "key{$i}", array_keys($keys)), $keys)], $this->everyHour())[1];
        $at = fn (array $reading): array => [substr($reading['readout'], 0, strlen('Wed 26 Aug, 10:00')), $reading['range']];
        $day = 'Tue 25 Aug, 12:00 — Wed 26 Aug, 12:00 · your local time';

        $this->assertSame(['Wed 26 Aug, 09:00', $day], $at($keys(['ArrowLeft', 'ArrowLeft'])));
        $this->assertSame(['Wed 26 Aug, 11:00', $day], $at($keys(['ArrowLeft', 'ArrowRight', 'ArrowRight'])), 'and no farther than the present');
        $this->assertSame(['Tue 25 Aug, 11:00', 'Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00 · your local time'], $at($keys(['Shift+ArrowLeft'])));
        $this->assertSame(['Mon 24 Aug, 12:00', 'Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00 · your local time'], $at($keys(['Home'])));
        $this->assertSame(['Wed 26 Aug, 11:00', $day], $at($keys(['Home', 'End'])));
        $this->assertSame('Tue 25 Aug, 03:00 — Wed 26 Aug, 12:00 · your local time', $keys(['-', '-'])['range'], 'zoomed out about the newest bucket');
        $this->assertSame($day, $keys(['-', '-', '+', '+'])['range']);
    }

    public function test_every_smaller_chart_is_one_tab_stop_with_the_main_charts_keys(): void
    {
        $stops = fn (?string $modules = null): array => array_map(fn (array $panel): array => $panel['stop'], $this->readings([], $this->everyHour(), $modules)[0]['panels']);
        $keys = 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight + - Home End Enter Escape';
        $all = $stops();

        $this->assertCount(9, $all);
        // An hour of the week has no card to open.
        $this->assertSame(['group', '0', str_replace(' Enter', '', $keys)], array_pop($all));
        $this->assertSame([['group', '0', $keys]], array_values(array_unique($all, SORT_REGULAR)));

        $without = $stops($this->mutatedModules(['stats-moves.js', 'others.timed.forEach(', 'others.timed.slice(1).forEach(']));
        $this->assertSame([null, null, null], $without['Where the time went'], 'CONTROL: a smaller chart with no tab stop went unseen');
    }

    public function test_the_keys_of_a_smaller_chart_move_its_bucket_the_screen_and_the_zoom(): void
    {
        $press = fn (string $on, array $keys, ?string $modules = null): array => array_last($this->readings(
            [['focus' => $on], ['on' => $on] + array_combine(array_map(fn (int $i): string => "key{$i}", array_keys($keys)), $keys)], $this->everyHour(), $modules));
        $day = 'Tue 25 Aug, 12:00 — Wed 26 Aug, 12:00 · your local time';
        $before = 'Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00 · your local time';

        // One drawn from the total, and one from a read of its own.
        foreach (['Where the time went', 'Helpers by type'] as $on) {
            $at = fn (array $keys, ?string $modules = null): array => [substr(($r = $press($on, $keys, $modules))['panels'][$on]['readout'], 0, strlen('Wed 26 Aug, 10:00')), $r['range'], $r['panels'][$on]['ringed'], $r['focus']];

            $this->assertSame(['Wed 26 Aug, 09:00', $day, true, "{$on} svg"], $at(['ArrowLeft', 'ArrowLeft']), $on);
            $this->assertSame(['Wed 26 Aug, 11:00', $day, true, "{$on} svg"], $at(['ArrowLeft', 'ArrowRight', 'ArrowRight']), $on);
            $this->assertSame(['Tue 25 Aug, 11:00', $before, true, "{$on} svg"], $at(['Shift+ArrowLeft']), $on);
            $this->assertSame(['Mon 24 Aug, 12:00', $before, true, "{$on} svg"], $at(['Home']), $on);
            $this->assertSame(['Wed 26 Aug, 11:00', $day, true, "{$on} svg"], $at(['Home', 'End']), $on);
            $this->assertSame(['Wed 26 Aug, 10:00', 'Tue 25 Aug, 03:00 — Wed 26 Aug, 12:00 · your local time', true, "{$on} svg"], $at(['ArrowLeft', '-', '-']), $on);
            $this->assertSame(['Wed 26 Aug, 11:00', $day, true, "{$on} svg"], $at(['-', '-', '+', '+']), $on);

            $dead = $at(['ArrowLeft', 'ArrowLeft'], $this->mutatedModules(['stats-moves.js', 'step: (by) => pointAt(number() + by),', 'step: () => {},']));
            $this->assertSame('Wed 26 Aug, 11:00', $dead[0], "CONTROL: keys that do nothing on {$on} went unseen");
        }

        $lost = $press('Where the time went', ['Shift+ArrowLeft'], $this->mutatedModules(['stats-panel-view.js', 'pointed = held || pointed === kept() ? pointed : null;', 'pointed = null;']))['panels']['Where the time went'];
        $this->assertFalse($lost['ringed'], 'CONTROL: a keyboard that loses its bucket as the chart follows went unseen');
    }

    public function test_the_hours_of_the_day_are_walked_through_by_the_keyboard(): void
    {
        $on = 'Hours of the day';
        $at = fn (string ...$keys): string => strstr(array_last($this->readings(
            [['focus' => $on], ...array_map(fn (string $key): array => ['key' => $key, 'on' => $on], $keys)], $this->everyHour()))['panels'][$on]['readout'], ' ·', true);

        // Every hour is as busy as the next: the first is the busiest.
        $this->assertSame('Tue, 12:00 – 13:00', $at('End', 'Home', ...array_fill(0, 36, 'ArrowRight')));
        $this->assertSame(['Mon, 00:00 – 01:00', 'Sun, 23:00 – 00:00', 'Sun, 23:00 – 00:00', 'Sun, 22:00 – 23:00'], [$at('Home', 'ArrowLeft'), $at('End'), $at('End', 'ArrowRight'), $at('End', 'ArrowLeft')]);

        [, , $earlier, $entered] = $this->readings([['focus' => $on], ['key' => 'Shift+ArrowLeft', 'on' => $on], ['key' => 'Enter', 'on' => $on]], $this->everyHour());
        $this->assertStringStartsWith('Mon 24 Aug, 12:00', $earlier['range']);
        $this->assertNull($entered['card']);
    }

    public function test_enter_on_a_smaller_chart_opens_its_bars_card_and_escape_gives_the_keyboard_back(): void
    {
        foreach (['Turns and tool calls', 'Helpers by type'] as $on) {
            [, , $open, $shut, $next] = $this->readings([['focus' => $on], ['key' => 'ArrowLeft', 'key2' => 'Enter', 'on' => $on], ['card' => 'Escape'], ['key' => 'ArrowLeft', 'on' => $on]], $this->everyHour());

            $this->assertSame(['Wed 26 Aug, 10:00 – 11:00', 'stats-drill', ['stats-plot']], [$open['card']['when'] ?? null, $open['focus'], $open['scrolled']], $on);
            $this->assertStringStartsWith('Wed 26 Aug, 10:00 – 11:00', $open['readout'], 'the main chart, which the card stands in, rings the same bar');
            $this->assertEqualsWithDelta($open['ring'] - 308, $open['cardAt'], 0.1);
            $this->assertSame([null, "{$on} svg"], [$shut['card'], $shut['focus']]);
            $this->assertStringStartsWith('Wed 26 Aug, 09:00 – 10:00', $next['panels'][$on]['readout'], 'and the keys go on from the bar that was open');
        }

        // Opened while the window is still on its way, before the smaller chart has followed it.
        [, , $moved] = $this->readings([['focus' => $on], ['key' => 'Shift+ArrowLeft', 'key2' => 'Enter', 'on' => $on]], $this->everyHour());
        $this->assertSame('Tue 25 Aug, 11:00 – 12:00', $moved['card']['when'] ?? null);
    }

    public function test_a_key_acts_on_the_bar_a_smaller_chart_reads_out_after_the_range_has_gone_elsewhere(): void
    {
        $day = '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z';
        $inner = fn (string $on): array => [$this->keys($on, 'ArrowLeft', 'ArrowLeft', 'Enter'), ['press' => ['stats-drill-finer', null]], $this->keys($on, 'ArrowRight')];
        // Each address, the way from it and back, the bar told then, and the one before.
        $routes = [
            'the back button' => [$day, fn (string $on): array => [$this->keys($on, 'Shift+ArrowLeft'), ['back' => $day]], 'Wed 26 Aug, 11:00 – 12:00', 'Wed 26 Aug, 10:00 – 11:00'],
            'a wheel on the main chart' => [$day, fn (string $on): array => [$this->keys($on, 'Home'), ['wheel' => ['deltaX' => 1000, 'x' => 534]]], 'Wed 26 Aug, 11:00 – 12:00', 'Wed 26 Aug, 10:00 – 11:00'],
        ];

        foreach (['1d' => ['2026-08-01', 'Tue 25 Aug 2026', 'Mon 24 Aug 2026'], '1w' => ['2026-02-02', null, null], '1mo' => ['2024-01-01', null, null]] as $step => [$from, $told, $before]) {
            $address = "?step={$step}&from={$from}T00:00:00.000Z&to=2026-08-26T00:00:00.000Z";
            $routes["back to steps of {$step}"] = [$address, fn (string $on): array => [...$inner($on), ['back' => $address]], $told, $before];
        }

        foreach ($routes as $route => [$address, $away, $told, $before]) {
            $ends = [];

            foreach (self::KEYED as $on) {
                $after = fn (string $key, ?string $modules = null): array => array_slice($this->readings([['focus' => $on], ...$away($on), $this->keys($on, $key)], $this->everyHour(), $modules, $address), -2);
                [$rest, $open] = $after('Enter');
                [, $left] = $after('ArrowLeft');
                $ends[] = $end = [$this->told($rest, $on)['when'], $open['card']['when'] ?? null, $this->told($left, $on)['when']];

                $this->assertSame($told ?? $end[0], $end[0], "{$on}, {$route}");
                $this->assertSame($before ?? $end[2], $end[2], "{$on}, {$route}");
                $this->assertSame($end[0], $end[1], "{$on}, {$route}: the card is of the bar told");
                $this->assertNotSame($end[0], $end[2], "{$on}, {$route}: the arrow moved");
                $this->assertSame([$rest['range'], []], [$left['range'], $left['addresses']], "{$on}, {$route}");
            }

            $this->assertSame([$ends[0], $ends[0]], array_slice($ends, 1), "{$route}: every chart goes where the main chart goes");
        }

        // Forward again, to the hours of the day that was opened.
        foreach (self::KEYED as $on) {
            $address = '?step=1d&from=2026-08-01T00:00:00.000Z&to=2026-08-26T00:00:00.000Z';
            [$rest, $open] = array_slice($this->readings([['focus' => $on], ...$inner($on), ['back' => $address], ['back' => '?step=1h&from=2026-08-23T00:00:00.000Z&to=2026-08-24T00:00:00.000Z'], $this->keys($on, 'Enter')], $this->everyHour(), null, $address), -2);
            $this->assertSame([$this->told($rest, $on)['when'], 'Sun 23 Aug, 01:00 – 02:00'], [$open['card']['when'] ?? null, $this->told($rest, $on)['when']], $on);
        }

        $own = $this->mutatedModules(
            ['stats-moves.js', 'const number = () => time.numberOf(on.told());', "let mine = null;\n        const number = () => time.numberOf(mine ?? on.told());"],
            ['stats-moves.js', "            drill.shut();\n            on.point(start);", "            drill.shut();\n            mine = start;\n            on.point(start);"],
        );
        $on = 'Turns and tool calls';
        $steps = [['focus' => $on], $this->keys($on, 'Shift+ArrowLeft'), ['back' => $day], $this->keys($on, 'Enter')];
        $this->assertSame('Tue 25 Aug, 11:00 – 12:00', array_last($this->readings($steps, $this->everyHour(), $own))['card']['when'] ?? null, 'CONTROL: a bar the keys keep for themselves went unseen');
    }

    public function test_a_key_acts_on_the_bar_told_at_the_moment_it_is_pressed(): void
    {
        // The wheel has not come to rest, and the smaller chart still tells its first bar.
        $on = 'Turns and tool calls';
        [, , , $wheeled] = $this->readings([['focus' => $on], $this->keys($on, 'Home'), ['wheel' => ['deltaX' => 1000, 'x' => 534], 'tell' => true] + $this->keys($on, 'Enter')], $this->everyHour());
        $this->assertSame(['Mon 24 Aug, 12:00 – 13:00', 'Mon 24 Aug, 12:00 – 13:00'], [$this->when($wheeled['told'][0]), $wheeled['card']['when'] ?? null]);

        foreach (['Turns and tool calls', 'Helpers by type'] as $on) {
            [, , $open] = $this->readings([['focus' => $on], ['on' => $on, 'key' => 'Shift+ArrowLeft', 'tell' => true, 'key2' => 'Enter']], $this->everyHour());
            $this->assertSame(['Tue 25 Aug, 11:00 – 12:00 · figures to come', 'Tue 25 Aug, 11:00 – 12:00'], [$open['told'][0], $open['card']['when'] ?? null], $on);
        }
    }

    public function test_a_smaller_chart_goes_where_the_main_chart_goes(): void
    {
        $day = '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z';
        // The plot's 1000 px are 24 hours.
        $wheel = fn (int $hours): array => ['wheel' => ['deltaX' => $hours * 1000 / 24, 'x' => 534]];
        $routes = [
            'a wheel away, then End and Enter at once' => fn (string $on): array => [$wheel(-10), $this->keys($on, 'End', 'Enter')],
            'a wheel away, then End and an arrow at once' => fn (string $on): array => [$wheel(-10), $this->keys($on, 'End', 'ArrowLeft')],
            'a screen, back, then a screen and Enter at once' => fn (string $on): array => [$this->keys($on, 'Shift+ArrowLeft'), ['back' => $day], $this->keys($on, 'Shift+ArrowLeft', 'Enter')],
            'an arrow, a wheel away and back, an arrow' => fn (string $on): array => [$this->keys($on, 'ArrowLeft'), $wheel(-10), $wheel(10), $this->keys($on, 'ArrowLeft')],
            'a bar pointed at earlier comes back into the window' => fn (string $on): array => [$this->keys($on, 'Shift+ArrowLeft'), $this->keys($on, ...array_fill(0, 20, 'ArrowLeft')), $wheel(5), $this->keys($on, '-')],
            'the same with Enter at once' => fn (string $on): array => [$this->keys($on, 'Shift+ArrowLeft'), $this->keys($on, ...array_fill(0, 20, 'ArrowLeft')), $wheel(5), $this->keys($on, '-', 'Enter')],
        ];
        $goes = fn (string $route, string $on, ?string $modules = null): array => array_map(fn (array $r): array => $this->told($r, $on), array_slice($this->readings([['focus' => $on], ...$routes[$route]($on)], $this->everyHour(), $modules), 1));
        $ends = [];

        foreach (array_keys($routes) as $route) {
            $main = $goes($route, 'stats-chart');
            $ends[] = [array_last($main)['when'], array_last($main)['card']];

            foreach (array_slice(self::KEYED, 1) as $on) {
                $this->assertSame($main, $goes($route, $on), "{$on}: {$route}");
            }
        }

        $this->assertSame([
            ['Wed 26 Aug, 11:00 – 12:00', 'Wed 26 Aug, 11:00 – 12:00'], ['Wed 26 Aug, 10:00 – 11:00', null], ['Tue 25 Aug, 11:00 – 12:00', 'Tue 25 Aug, 11:00 – 12:00'],
            ['Wed 26 Aug, 09:00 – 10:00', null], ['Mon 24 Aug, 15:00 – 16:00', null], ['Mon 24 Aug, 15:00 – 16:00', 'Mon 24 Aug, 15:00 – 16:00'],
        ], $ends);

        [, $away] = $goes('a wheel away, then End and Enter at once', 'Turns and tool calls');
        $this->assertSame(['Wed 26 Aug, 01:00 – 02:00', false], [$away['when'], $away['ringed']], 'the newest bar, told for one the window lacks, has no ring');

        foreach ([
            'a bar asked for again and not told' => ['a wheel away, then End and Enter at once', ['stats-panel-view.js', "        pointed = name;\n        readOut();", "        if (name !== pointed) {\n            pointed = name;\n            readOut();\n        }"]],
            'a ring round a bar nothing pointed at' => ['a wheel away, then End and Enter at once', ['stats-panel-view.js', 'at === -1 || name !== pointed', 'at === -1 || pointed === null']],
            'a zoom that leaves the readout behind' => ['the same with Enter at once', ['stats-moves.js', "                if (on.follows) {\n                    on.readOut();\n                }\n", '']],
        ] as $defect => [$route, $edit]) {
            $this->assertNotSame($goes($route, 'stats-chart'), $goes($route, 'Turns and tool calls', $this->mutatedModules($edit)), "CONTROL: {$defect} went unseen");
        }
    }

    public function test_a_bar_whose_figures_have_not_come_is_named_and_is_the_keys(): void
    {
        $on = 'Helpers by type';
        $gated = ['answers' => [['gate' => 'figures'] + $this->everyHelper()]];
        $of = fn (array $reading): array => [$reading['panels'][$on]['readout'], $reading['panels'][$on]['ringed']];
        $last = fn (array $steps, ?string $modules = null, string $address = ''): array => array_last($this->readings([['focus' => $on], ...$steps], $this->everyHour(), $modules, $address));
        $moved = $gated + $this->keys($on, 'Shift+ArrowLeft');

        $this->assertSame(['Tue 25 Aug, 11:00 – 12:00 · figures to come', false], $of($last([$moved])));
        $this->assertSame('Tue 25 Aug, 11:00 – 12:00', $last([$moved, $this->keys($on, 'Enter')])['card']['when'] ?? null);
        $this->assertSame(['Tue 25 Aug, 10:00 – 11:00 · figures to come', false], $of($last([$moved, $this->keys($on, 'ArrowLeft')])));
        $this->assertSame(['Tue 25 Aug, 11:00 – 12:00 · coder: 1', true], $of($last([$moved, ['open' => 'figures']])));

        // The answer for the view before comes after a key has gone on, and says nothing.
        $this->assertSame([[$on, 'Mon 24 Aug, 11:00 – 12:00 · figures to come'], [$on, 'Mon 24 Aug, 11:00 – 12:00 · coder: 1']], $last([$moved, $this->keys($on, 'Shift+ArrowLeft') + ['open' => 'figures']])['spoken']);

        // A day and its first hour begin together.
        $days = '?step=1d&from=2026-08-01T00:00:00.000Z&to=2026-08-26T00:00:00.000Z';
        $back = [$this->keys($on, 'ArrowLeft', 'ArrowLeft', 'Enter'), ['press' => ['stats-drill-finer', null]], $gated + ['back' => $days]];
        $this->assertSame(['Sun 23 Aug 2026 · figures to come', false], $of($last($back, null, $days)));
        $beginning = $this->mutatedModules(['stats-panels.js', 'start === bar?.start && end === bar.end', 'start === bar?.start']);
        $this->assertSame(['Sun 23 Aug, 00:00 – 01:00 · coder: 1', true], $of($last($back, $beginning, $days)), 'CONTROL: an hour taken for the day it begins went unseen');
    }

    public function test_with_no_bar_on_the_page_no_key_acts(): void
    {
        foreach (array_slice(self::KEYED, 1) as $on) {
            $run = fn (array $answer, array $more, ?string $modules = null): array => array_slice($this->readings(
                [['answers' => [$this->everyHelper()], 'focus' => $on], ['answers' => [['gate' => 'view'] + $answer]] + $this->keys($on, 'Shift+ArrowLeft', 'Shift+ArrowLeft'), ...$more], $this->everyHour(), $modules), 2);
            $keys = [$this->keys($on, 'Enter'), $this->keys($on, 'ArrowLeft')];
            $failed = ['on' => 'by=total', 'status' => 500, 'body' => []];
            $says = fn (array $reading): array => [$reading['panels'][$on]['readout'], $reading['panels'][$on]['ringed'], $reading['card'], $reading['range']];
            $range = 'Sun 23 Aug, 12:00 — Mon 24 Aug, 12:00 · your local time';

            [$none, $entered, $left, $come] = $run($this->everyHour(), [...$keys, ['open' => 'view']]);
            $this->assertSame(array_fill(0, 3, ['figures to come', false, null, $range]), array_map($says, [$none, $entered, $left]), $on);
            $this->assertMatchesRegularExpression('/^Mon 24 Aug, 11:00 – 12:00 · (turns|coder): /', $come['panels'][$on]['readout']);
            $this->assertTrue($come['panels'][$on]['ringed'], $on);

            $lost = array_slice($run($failed, [['open' => 'view'], ...$keys]), 1);
            $this->assertSame(array_fill(0, 3, ['not loaded', false, null, $range]), array_map($says, $lost), $on);

            $acted = $run($this->everyHour(), $keys, $this->mutatedModules(['stats-moves.js', 'movable: () => movable() && number() !== null,', 'movable,']));
            $this->assertNotSame(array_fill(0, 3, ['figures to come', false, null, $range]), array_map($says, $acted), "CONTROL: a key that acts on no bar went unseen on {$on}");
            $waits = $run($failed, [['open' => 'view']], $this->mutatedModules(['stats-panel-view.js', "            lost = gone;\n            readOut();", '            lost = gone;']));
            $this->assertSame('figures to come', $waits[1]['panels'][$on]['readout'], "CONTROL: a readout that still waits for a view that has failed went unseen on {$on}");
        }
    }

    public function test_a_smaller_chart_tells_its_bar_again_where_a_move_ends_as_it_began(): void
    {
        $on = 'Helpers by type';
        // The answer comes while the window is held more than a screen away.
        $steps = [['answers' => [['gate' => 'figures'] + $this->everyHelper()], 'press' => ['stats-ranges', '24 hours']], ['hold' => [800, 1900]], ['open' => 'figures'], ['drag' => [1900, 800]]];
        $read = fn (?string $modules = null): array => array_map(fn (array $r): string => $r['panels'][$on]['readout'], $this->readings($steps, $this->everyHour(), $modules));
        $newest = 'Wed 26 Aug, 11:00 – 12:00 · coder: 1';
        $said = $read();

        $this->assertStringEndsWith('figures to come', $said[3], 'the answer came while the window was away');
        $this->assertSame($newest, $said[4]);
        $this->assertSame($said[3], $read($this->mutatedModules(['stats-page.js', "            others.readOut();\n", '']))[4], 'CONTROL: a readout left on a bar the window passed went unseen');
    }

    public function test_a_bar_whose_card_is_open_stays_the_charts(): void
    {
        $on = 'Helpers by type';
        $steps = [['focus' => $on], ['answers' => [['gate' => 'figures'] + $this->everyHelper()]] + $this->keys($on, 'Shift+ArrowLeft', 'Enter'), ['open' => 'figures']];
        $open = fn (?string $modules = null): array => $this->told(array_last($this->readings($steps, $this->everyHour(), $modules)), $on);
        $bar = 'Tue 25 Aug, 11:00 – 12:00';
        $stays = ['when' => $bar, 'ringed' => true, 'card' => $bar, 'range' => 'Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00 · your local time'];

        $this->assertSame($stays, $open());
        $this->assertNotSame($stays, $open($this->mutatedModules(['stats-panel-view.js', 'held || pointed === kept()', 'held'])), 'CONTROL: the open bar forgotten by its chart went unseen');
    }

    public function test_a_read_that_fails_on_a_page_with_no_chart_leaves_it_standing(): void
    {
        $steps = [['answers' => [['gate' => 'late', 'on' => 'by=helper_type', 'status' => 500, 'body' => []]], 'press' => ['stats-ranges', '24 hours']], ['press' => ['stats-none', null]], ['open' => 'late']];
        $last = array_last($this->readings($steps, $this->everyHour()));

        $this->assertSame(['No agent is chosen.', false, null], [$last['trouble'], $last['drawn'], $last['panels']]);

        $this->expectException(AssertionFailedError::class);
        $this->expectExceptionMessage('the client probe failed');
        $this->readings($steps, $this->everyHour(), $this->mutatedModules(['stats-card.js', 'chart?.buckets.find(', 'chart.buckets.find(']));
    }

    public function test_a_screen_moved_by_a_key_while_the_window_is_part_way_across_a_bar_lands_on_a_bar(): void
    {
        // 130 of the plot's 1000 px are three bars and a part of one.
        foreach (['stats-chart', 'Turns and tool calls'] as $on) {
            [, , $moved, $open] = $this->readings([['focus' => $on], ['wheel' => ['deltaX' => -130, 'x' => 534], 'key' => 'Shift+ArrowLeft', 'on' => $on], ['key' => 'Enter', 'on' => $on]], $this->everyHour());
            $shown = $on === 'stats-chart' ? ['readout' => $moved['readout'], 'ringed' => $moved['ring'] !== null] : $moved['panels'][$on];

            $this->assertTrue($shown['ringed'], $on);
            $this->assertStringStartsWith($open['card']['when'] ?? 'no card', $shown['readout'], $on);
        }
    }

    public function test_only_the_chart_the_keyboard_is_on_is_read_aloud(): void
    {
        $live = fn (array $reading): array => array_keys(array_filter($reading['panels'], fn (array $panel): bool => $panel['live'] !== null));
        [$first, $on, $off] = $this->readings([['focus' => 'Ways of working'], ['focus' => 'stats-chart']], $this->everyHour());

        $this->assertSame([[], ['Ways of working'], []], [$live($first), $live($on), $live($off)]);
        $this->assertSame(['polite', null, 'polite'], [$first['live'], $on['live'], $off['live']], 'and the main chart\'s is, but for while another has the keyboard');

        $on = 'Turns and tool calls';
        // Twenty-two bars back is one short of the drawing's first.
        $spoken = fn (?string $modules = null): array => array_column(array_slice($this->readings([['focus' => $on], $this->keys($on, 'ArrowLeft'), $this->keys($on, ...array_fill(0, 22, 'ArrowLeft')), $this->keys($on, 'ArrowLeft'), $this->keys($on, 'Shift+ArrowLeft'), $this->keys($on, '-'),
            ['focus' => 'stats-chart'], $this->keys('stats-chart', 'ArrowRight')], $this->everyHour(), $modules), 2), 'spoken');
        [$inside, , $past, $screen, $zoomed, , $main] = $spoken();
        $says = fn (string $when): array => [[$on, "{$when} · figures to come"], [$on, "{$when} · turns: 0 · tool calls: 0"]];

        $this->assertSame([$says('Wed 26 Aug, 10:00 – 11:00')[1]], $inside, 'one key is one write');
        $this->assertSame($says('Tue 25 Aug, 11:00 – 12:00'), $past, 'and its figures one more');
        $this->assertSame([$says('Mon 24 Aug, 11:00 – 12:00'), []], [$screen, $zoomed]);
        $this->assertSame(['stats-chart'], array_values(array_unique(array_column($main, 0))), 'and the main chart speaks again once it has the keyboard');

        $both = $spoken($this->mutatedModules(['stats-panels.js', "svg.addEventListener('focus', () => card.speak(false));", '']));
        $this->assertContains('stats-chart', array_column($both[3], 0), 'CONTROL: two charts that speak at once went unseen');
        $early = $spoken($this->mutatedModules(['stats-moves.js', 'if (on.follows) {
                time.reach(at);
                ring(start);
            } else {
                ring(start);
                time.reach(at);
            }', 'ring(start);
            time.reach(at);']));
        $this->assertNotSame($past, $early[2], 'CONTROL: a bar told before the window has come to it went unseen');

        // A chart hidden with the keyboard on it need not say that it has lost it.
        $hidden = fn (?string $modules = null): array => array_column(array_slice($this->readings([['focus' => $on], ['lose' => true], ['focus' => 'stats-chart']], $this->everyHour(), $modules), 2), 'live');
        $this->assertSame([null, 'polite'], $hidden());
        $this->assertSame([null, null], $hidden($this->mutatedModules(['stats-card.js', "        speak(true);\n", ''])), 'CONTROL: a main chart left silent went unseen');
    }

    /** A region read aloud whole, as `aria-atomic` has it, begins with the name of its chart; to the eye that stands over it. */
    public function test_each_readout_names_its_chart_to_a_screen_reader(): void
    {
        $xpath = $this->page()['xpath'];
        $line = $xpath->query('//*[@id="stats-readout"]')->item(0);
        $this->assertSame(['true', 'visually-hidden', 'Agents and helpers: '], [$line->getAttribute('aria-atomic'), $xpath->evaluate('string(span[1]/@class)', $line), $xpath->evaluate('string(span[1])', $line)]);

        $named = function (?string $modules = null): array {
            $panels = $this->readings([], $this->everyHour(), $modules)[0]['panels'];

            return array_map(fn (array $panel, string $title): bool => $panel['named'] === [true, 'visually-hidden', "{$title}: "], $panels, array_keys($panels));
        };
        $this->assertSame(array_fill(0, 9, true), $named());
        $this->assertSame(array_fill(0, 9, false), $named($this->mutatedModules(['stats-panel-view.js', "reading.setAttribute('aria-atomic', 'true');", ''])), 'CONTROL: a region of which only the changed words are read went unseen');
    }

    public function test_a_chart_that_goes_from_under_the_keyboard_leaves_it_on_the_sentence_in_its_place(): void
    {
        $on = 'Helpers by type';
        $run = fn (?string $modules = null): array => array_map(fn (array $r): ?string => $r['focus'], array_slice($this->readings([['focus' => $on],
            ['answers' => [['body' => ['series' => []]] + $this->helpers()], 'key' => 'Shift+ArrowLeft', 'on' => $on],
            ['answers' => [$this->helpers()], 'back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z'],
        ], $this->everyHour(), $modules), 1));

        $this->assertSame(["{$on} svg", "{$on} p", "{$on} svg"], $run());
        $this->assertNull($run($this->mutatedModules(self::UNKEPT))[1], 'CONTROL: a keyboard lost with its chart went unseen');

        // Away to a range without one, and back to the bar the keyboard was on.
        $wheel = fn (int $x): array => ['wheel' => ['deltaX' => $x, 'x' => 534]];
        $back = fn (?string $modules = null): array => array_slice($this->readings([['focus' => $on], $this->keys($on, 'ArrowLeft'),
            ['answers' => [['body' => ['series' => []]] + $this->helpers()]] + $wheel(-400), ['answers' => [$this->everyHelper()]] + $wheel(400)], $this->everyHour(), $modules), 3);
        [$gone, $again] = $back();
        $this->assertSame([false, "{$on} p"], [$gone['panels'][$on]['drawn'], $gone['focus']]);
        $this->assertSame(['Wed 26 Aug, 10:00 – 11:00', true], [$this->told($again, $on)['when'], $this->told($again, $on)['ringed']]);
        $this->assertSame('Wed 26 Aug, 11:00 – 12:00', $this->told($back($this->mutatedModules(['stats-panel-view.js', 'pointed = held ||', 'pointed = doc.activeElement === svg ||']))[1], $on)['when'], 'CONTROL: a bar forgotten with its chart went unseen');
    }

    public function test_a_chart_drawn_again_under_a_sentence_of_its_own_takes_the_keyboard_back(): void
    {
        $on = 'Where the time went';
        $none = $this->answer([['2026-08-25T12:00:00.000Z', self::HOUR_MS, 0, null, null, null, null]]);
        $none['collected']['from'] = '2026-08-01T00:00:00.000Z';
        $run = fn (?string $modules = null): array => array_slice($this->readings([['focus' => $on],
            ['answers' => [['on' => 'by=total', 'status' => 200, 'body' => $none]], 'back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-25T13:00:00.000Z'],
            ['answers' => [$this->everyHour()], 'back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z']], $this->everyHour(), $modules), 2);
        [$gone, $again] = $run();

        $this->assertSame([false, "{$on} p"], [$gone['panels'][$on]['drawn'], $gone['focus']]);
        $this->assertSame([true, true, "{$on} svg"], [$again['panels'][$on]['drawn'], $again['panels'][$on]['said'] !== null, $again['focus']]);
        $this->assertSame("{$on} p", $run($this->mutatedModules(['stats-panel-view.js', 'if (doc.activeElement === said)', 'if (false)']))[1]['focus'], 'CONTROL: a keyboard left on a sentence over its chart went unseen');
    }

    public function test_a_read_that_fails_while_the_keyboard_is_on_the_sentence_leaves_it_on_the_retry_button_and_then_on_the_chart(): void
    {
        $on = 'Helpers by type';
        $failed = ['on' => 'by=helper_type', 'status' => 500, 'body' => []];
        $run = fn (?string $modules = null): array => array_slice($this->readings([['focus' => $on], $this->keys($on, 'ArrowLeft'),
            ['answers' => [['body' => ['series' => []]] + $this->helpers()], 'wheel' => ['deltaX' => -400, 'x' => 534]],
            ['answers' => [$failed], 'wheel' => ['deltaX' => 400, 'x' => 534]],
            ['retry' => $on], ['answers' => [$this->everyHelper()], 'retry' => $on]], $this->everyHour(), $modules), 3);
        $focus = fn (array $readings): array => array_column($readings, 'focus');
        $readings = $run();

        $this->assertSame(["{$on} p", "{$on} button", "{$on} button", "{$on} svg"], $focus($readings));
        $this->assertSame(['Wed 26 Aug, 10:00 – 11:00', true], array_slice(array_values($this->told($readings[3], $on)), 0, 2));
        $this->assertNull($focus($run($this->mutatedModules(self::UNKEPT)))[1], 'CONTROL: a keyboard lost with the sentence went unseen');
        $this->assertSame('Wed 26 Aug, 11:00 – 12:00', $this->told($run($this->mutatedModules(['stats-panel-view.js', '[svg, said, retry].includes(', '[svg, said].includes(']))[3], $on)['when'], 'CONTROL: a bar forgotten while the keyboard was on the retry button went unseen');

        // From the button to a range with nothing of the kind, whose sentence then stands.
        $this->assertSame("{$on} p", array_last($this->readings([['focus' => $on],
            ['answers' => [['body' => ['series' => []]] + $this->helpers()]] + $this->keys($on, 'Shift+ArrowLeft'),
            ['answers' => [$failed], 'back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z'],
            ['answers' => [['body' => ['series' => []]] + $this->helpers()], 'retry' => $on]], $this->everyHour()))['focus']);
    }

    public function test_a_page_with_nothing_to_draw_takes_the_keyboard_from_the_chart_it_hides_to_the_line_that_says_why(): void
    {
        $day = '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z';
        $focus = fn (array $steps, ?string $modules = null): array => array_column(array_slice($this->readings($steps, $this->everyHour(), $modules), 1), 'focus');

        foreach (['stats-chart', 'Helpers by type', 'Hours of the day'] as $on) {
            $away = [['press' => ['stats-none', null]], ['press' => ['stats-offers', 'show every agent']], ['focus' => $on], ['back' => "{$day}&agents="], ['back' => $day]];

            $this->assertSame(['stats-none', 'stats-chart', $on === 'stats-chart' ? $on : "{$on} svg", 'stats-trouble', 'stats-chart'], $focus($away), $on);
            $this->assertNull($focus($away, $this->mutatedModules(self::UNKEPT))[3], "CONTROL: a keyboard lost with {$on} went unseen");
        }

        $this->assertSame(array_fill(0, 3, 'stats-earlier'), $focus([['focus' => 'stats-earlier'], ['back' => "{$day}&agents="], ['back' => $day]]), 'a keyboard that is elsewhere stays there');

        // The table of a smaller chart goes with it.
        foreach (['summary', 'box'] as $part) {
            $this->assertSame('stats-trouble', $focus([['focus' => 'Helpers by type', 'part' => $part], ['back' => "{$day}&agents="]])[1], $part);
        }

        $never = $this->everyHour();
        $never['body']['collected'] = ['from' => null, 'through' => null] + $never['body']['collected'];
        $this->assertSame('stats-sign', $focus([['focus' => 'Helpers by type'], ['answers' => [$never], 'press' => ['stats-earlier', null], 'focus2' => 'Helpers by type']])[1]);
    }

    public function test_a_press_over_the_main_chart_that_is_taken_away_leaves_the_keyboard_on_what_comes_of_it(): void
    {
        $failed = ['on' => 'by=total', 'status' => 500, 'body' => []];
        $slow = ['gate' => 'view'] + $this->everyHour();
        $run = fn (array $steps, ?string $modules = null): array => array_column(array_slice($this->readings($steps, $failed, $modules), 1), 'focus');

        // The first read fails, and with it nothing is drawn: the sign stands while the next is on its way.
        $steps = [['press' => ['stats-offers', 'retry']], ['answers' => [$slow], 'press' => ['stats-offers', 'retry'], 'soon' => true], ['open' => 'view'],
            ['answers' => [$failed], 'press' => ['stats-earlier', null]], ['press' => ['stats-offers', 'retry']], ['answers' => [$this->everyHour()], 'press' => ['stats-offers', 'retry']]];
        $this->assertSame(['stats-trouble', 'stats-sign', 'stats-chart', 'stats-earlier', 'stats-trouble', 'stats-chart'], $run($steps));
        $this->assertSame([null, null, null, 'stats-earlier', null, null], $run($steps, $this->mutatedModules(self::UNKEPT)), 'CONTROL: a keyboard lost with the button pressed went unseen');
    }

    public function test_the_table_of_a_smaller_chart_that_goes_leaves_the_keyboard_on_the_sentence(): void
    {
        $on = 'Helpers by type';
        $day = ['back' => '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z'];
        $none = ['answers' => [['body' => ['series' => []]] + $this->helpers()], 'back' => '?step=1h&from=2026-08-24T12:00:00.000Z&to=2026-08-25T12:00:00.000Z'];

        foreach (['summary' => 'summary', 'box' => 'div'] as $part => $name) {
            $run = fn (array $after, ?string $modules = null): array => array_column(array_slice($this->readings([['focus' => $on, 'part' => $part], ...$after], $this->everyHour(), $modules), 1), 'focus');

            $this->assertSame(["{$on} {$name}", "{$on} p", "{$on} svg"], $run([$none, ['answers' => [$this->helpers()]] + $day]), $part);
            $this->assertSame(["{$on} {$name}", "{$on} {$name}"], $run([$day]), 'a chart drawn again leaves the keyboard on its table');
            $this->assertNull($run([$none], $this->mutatedModules(self::UNKEPT))[1], "CONTROL: a keyboard lost with the {$part} went unseen");
        }
    }

    public function test_a_press_on_later_that_reaches_the_present_leaves_the_keyboard_on_the_step_in_use(): void
    {
        $day = '?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z';
        $run = fn (array $steps, ?string $modules = null): array => array_slice($this->readings($steps, $this->everyHour(), $modules), 1);
        $focus = fn (array $steps, ?string $modules = null): array => array_column($run($steps, $modules), 'focus');
        $twice = [['press' => ['stats-earlier', null]], ['press' => ['stats-earlier', null]], ['press' => ['stats-later', null]], ['press' => ['stats-later', null]]];
        $back = [['press' => ['stats-earlier', null]], ['focus' => 'stats-later'], ['back' => $day]];

        $this->assertSame(['stats-earlier', 'stats-earlier', 'stats-later', 'button 1 hour'], $focus($twice));
        $this->assertSame(['stats-earlier', 'stats-later', 'button 1 hour'], $focus($back));
        $this->assertSame(['stats-earlier', 'stats-earlier'], $focus([['press' => ['stats-earlier', null]], ['back' => $day]]), 'a keyboard that is elsewhere stays there');

        // A key held down, or pressed once too often, goes on to that button.
        [$there, $again] = array_slice($run([...$twice, ['press' => ['stats-steps', '1 hour']]]), -2);
        $this->assertSame([$there['range'], [], false], [$again['range'], $again['addresses'], $again['later']]);

        $usable = $this->mutatedModules(['../wire/page-element.js', ' || on.disabled', '']);
        $this->assertNull($focus($twice, $usable)[3], 'CONTROL: a keyboard lost with the button that is disabled went unseen');
        $this->assertNull($focus($back, $usable)[2], 'CONTROL: and one lost to the Back key');
    }

    /** Ranges of fewer than 24 buckets, which a step button would otherwise stretch to 24. */
    public function test_a_press_on_the_step_already_in_use_does_nothing(): void
    {
        $unheeded = ['stats-page.js', 'if (key !== view.step) {', 'if (true) {'];

        foreach (['7 days' => '1 day', '12 months' => '1 month'] as $range => $step) {
            $again = ['press' => ['stats-steps', $step]];
            $steps = [['press' => ['stats-steps', $step]], ['press' => ['stats-ranges', $range]], ['press' => ['stats-earlier', null]], ['press' => ['stats-later', null]], $again, $again];
            $run = fn (?string $modules = null): array => array_slice($this->readings($steps, $this->everyHour(), $modules), -3);
            $kept = fn (array $reading): array => array_intersect_key($reading, array_flip(['range', 'pressed', 'focus', 'later', 'busy', 'rows']));

            [$there, $once, $twice] = $run();
            $this->assertSame([[$step, $range], "button {$step}"], [$there['pressed'], $there['focus']]);

            foreach ([$once, $twice] as $reading) {
                $this->assertSame([$kept($there), [], []], [$kept($reading), $reading['addresses'], $reading['reads']], $range);
            }

            [, $stretched] = $run($this->mutatedModules($unheeded));
            $this->assertNotSame($there['range'], $stretched['range'], "CONTROL: {$range} stretched by the press went unseen");
            $this->assertNotSame([], $stretched['addresses'], 'CONTROL: and its entry in the history');
            $this->assertNotSame([], $stretched['reads'], 'CONTROL: and its reads');
        }
    }

    public function test_an_agent_that_leaves_the_filter_under_the_keyboard_leaves_it_on_the_filters_line(): void
    {
        $before = '?step=1h&from=2026-08-24T12:00:00.000Z&to=2026-08-25T12:00:00.000Z';
        $alone = self::AGENTS;
        $alone['body']['agents'] = [$alone['body']['agents'][0]];
        $focus = fn (string $on, array $steps, ?string $modules = null): array => array_column(array_slice($this->readings([['focus' => $on, 'part' => 'tick'], ...$steps], $this->everyHour(), $modules), 1), 'focus');
        $back = [['answers' => [$alone], 'back' => $before]];
        // An agent that is chosen keeps its row in a range without it, until it is chosen no more.
        $chosen = [['answers' => [$alone], 'back' => "{$before}&agents=quill"], ['tick' => 'quill — retired']];

        $this->assertSame(['input', 'stats-filter'], $focus('quill — retired', $back));
        $this->assertSame(['input', 'input', 'stats-filter'], $focus('quill — retired', $chosen));
        $this->assertSame(['input', 'input'], $focus('pip', $back), 'an agent that stays keeps the keyboard');

        $unkept = $this->mutatedModules(self::UNKEPT);
        $this->assertSame([null, null], [$focus('quill — retired', $back, $unkept)[1], $focus('quill — retired', $chosen, $unkept)[2]], 'CONTROL: a keyboard lost with the agent went unseen');
    }

    public function test_each_table_is_a_tab_stop_with_a_name_of_its_own(): void
    {
        $named = fn (?string $modules = null): array => [
            array_map(fn (\DOMElement $box): array => array_map($box->getAttribute(...), ['tabindex', 'role', 'aria-label']), iterator_to_array($this->page()['xpath']->query('//*[@class="stats-table-box"]'), false))[0],
            ...array_values(array_column($this->readings([], $this->everyHour(), $modules)[0]['panels'], 'scrolls')),
        ];
        $boxes = $named();

        $this->assertCount(10, $boxes);
        $this->assertSame([['0', 'region']], array_values(array_unique(array_map(fn (array $box): array => array_slice($box, 0, 2), $boxes), SORT_REGULAR)));
        $this->assertSame(['Agents and helpers, as a table', 'Where the time went, as a table'], array_slice(array_column($boxes, 2), 0, 2));
        $this->assertSame(array_column($boxes, 2), array_values(array_unique(array_column($boxes, 2))));

        $alike = array_column($named($this->mutatedModules(['stats-panel-view.js', '`${title}, as a table`', "'Table'"])), 2);
        $this->assertNotSame($alike, array_values(array_unique($alike)), 'CONTROL: tables of one name went unseen');
    }

    public function test_escape_from_a_card_whose_chart_has_gone_leaves_the_keyboard_on_the_sentence(): void
    {
        $on = 'Helpers by type';
        // The answer that empties the chart comes while the card of its bar is open.
        $run = fn (?string $modules = null): array => array_slice($this->readings([['focus' => $on],
            ['answers' => [['gate' => 'figures', 'body' => ['series' => []]] + $this->helpers()]] + $this->keys($on, 'Shift+ArrowLeft'),
            $this->keys($on, 'Enter'), ['open' => 'figures'], ['card' => 'Escape']], $this->everyHour(), $modules), -2);
        [$open, $shut] = $run();

        $this->assertSame(['stats-drill', false], [$open['focus'], $open['panels'][$on]['drawn']]);
        $this->assertSame([null, "{$on} p"], [$shut['card'], $shut['focus']]);
        $this->assertNull($run($this->mutatedModules(['stats-panel-view.js', 'focus: (options) => standing()', 'focus: (options) => svg']))[1]['focus'], 'CONTROL: a keyboard left on nothing went unseen');
    }

    public function test_an_answer_for_the_view_before_one_that_failed_is_drawn_as_the_old_view_it_is(): void
    {
        $on = 'Helpers by type';
        $failed = ['on' => 'by=total', 'status' => 500, 'body' => []];
        $run = fn (?string $modules = null): array => array_slice($this->readings([['focus' => $on],
            ['answers' => [['gate' => 'figures'] + $this->everyHelper()]] + $this->keys($on, 'Shift+ArrowLeft'),
            ['answers' => [$failed]] + $this->keys($on, 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft'),
            ['open' => 'figures'], ['answers' => [$this->everyHour(), $this->everyHelper()], 'press' => ['stats-offers', 'retry']]], $this->everyHour(), $modules), 3);
        $of = fn (array $r): array => [$r['trouble'] !== null, $r['panels'][$on]['dimmed'], $r['panels'][$on]['readout']];
        [$lost, $late, $again] = $run();

        $this->assertSame([true, true, 'not loaded'], $of($lost));
        $this->assertSame([true, true, 'not loaded'], $of($late));
        $this->assertNotSame($lost['panels'][$on]['name'], $late['panels'][$on]['name'], 'the answer was drawn');
        $this->assertSame([], $late['spoken']);
        $this->assertSame([false, false, 'coder: 1'], [...array_slice($of($again), 0, 2), explode(' · ', $again['panels'][$on]['readout'])[1]]);
        $this->assertSame([true, false, 'figures to come'], $of($run($this->mutatedModules(['stats-panels.js', 'panel.chart(body, view, counts), gone)', 'panel.chart(body, view, counts))']))[1]), 'CONTROL: a view taken for one on its way after it failed went unseen');
    }

    public function test_each_text_the_browser_check_plants_a_defect_in_is_in_its_file_once(): void
    {
        $tool = realpath(__DIR__.'/../../../../tools/design/stats-page.mjs');
        $plants = $this->evaluated("import { statsPlants } from '{$tool}'; console.log(JSON.stringify(statsPlants([{}, {}])));", 'the browser check\'s plants');

        $this->assertNotSame([], $plants);
        $this->assertSame(array_fill_keys(array_keys($plants), 1), array_map(fn (array $plant): int => substr_count((string) file_get_contents(public_path($plant[0])), $plant[1]), $plants));
    }

    public function test_a_press_on_a_bar_opens_its_agents_and_a_press_on_one_filters_to_it(): void
    {
        $h = self::HOUR_MS;
        $bucket = ['step' => '1h', 'buckets' => [['start' => '2026-08-26T10:00:00.000Z', 'ms' => $h, 'collected_ms' => $h]], 'series' => [
            ['key' => 'pip', 'values' => ['working_ms' => [$h / 4], 'helper_ms' => [0], 'seen_ms' => [$h]]],
        ]];
        $agents = ['answers' => [['on' => 'by=agent', 'status' => 200, 'hourly' => true, 'body' => $bucket]]];
        [, $open, $shut, $entered, $one, , $finer] = $this->readings([$agents + ['tap' => 950], ['card' => 'Escape'], ['key' => 'ArrowLeft', 'key2' => 'Enter'], ['row' => 'pip'],
            ['tap' => 950], ['press' => ['stats-drill-finer', null]]], $this->everyHour());
        $card = ['when' => 'Wed 26 Aug, 09:00 – 10:00', 'says' => '', 'agents' => ['pip worked 15m', 'quill — retired away'], 'finer' => 'Show this hour in 5-minute steps'];

        $this->assertSame([$card, null], [$open['card'], $shut['card']]);
        $this->assertStringStartsWith($card['when'], $this->readings([$agents + ['tap' => 950], ['leave' => 'mouse']], $this->everyHour())[2]['readout'], 'the open bar stays the one read out');
        $this->assertStringContainsString('step=1h&from=2026-08-26T09%3A00%3A00.000Z&to=2026-08-26T10%3A00%3A00.000Z&tz=UTC&measures=working_ms%2Chelper_ms%2Cseen_ms&by=agent', $open['reads'][0]);
        $this->assertSame('Wed 26 Aug, 08:00 – 09:00', $entered['card']['when']);
        $this->assertSame(['Agents: pip', null, ['?step=1h&from=2026-08-25T12:00:00.000Z&to=2026-08-26T12:00:00.000Z&agents=pip']], [$one['filter-words'], $one['card'], $one['addresses']]);
        $this->assertSame(['?step=5m&from=2026-08-26T09:00:00.000Z&to=2026-08-26T10:00:00.000Z&agents=pip'], $finer['addresses']);

        [, $lost] = $this->readings([['answers' => [['on' => 'by=agent', 'status' => 500, 'body' => []]], 'tap' => 950]], $this->everyHour());
        $this->assertSame('Could not load the agents of this bar. Press it again to retry.', $lost['card']['says']);
    }

    public function test_the_card_shuts_when_another_chart_is_painted_under_it(): void
    {
        $slow = ['answers' => [['wait' => 400] + $this->everyHour()]];
        // The bar is pressed on the old chart, while the next one is still on its way.
        [, $open, $painted, $still, $lost] = $this->readings([
            $slow + ['press' => ['stats-steps', '1 day'], 'tap' => 950, 'soon' => true], ['late' => true],
            ['answers' => [['wait' => 400, 'on' => 'by=total', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null], 'tap' => 950, 'soon' => true], ['late' => true],
        ], $this->everyHour());

        $this->assertSame(['Wed 26 Aug, 09:00 – 10:00', null], [$open['card']['when'] ?? null, $painted['card']]);
        $this->assertSame([true, true], [$lost['dimmed'], $lost['card'] !== null && $lost['card']['when'] === $still['card']['when']], 'and stays over a chart that no answer replaced');
    }

    public function test_the_card_opened_before_a_move_has_settled_stands_beside_its_bar(): void
    {
        [, $open] = $this->readings([['key' => '-', 'key2' => 'Enter']], $this->everyHour());

        $this->assertSame('Wed 26 Aug, 11:00 – 12:00', $open['card']['when'] ?? null);
        // The card is 300 wide, 8 clear of the bar.
        $this->assertEqualsWithDelta($open['ring'] - 308, $open['cardAt'], 0.1);
    }

    public function test_the_open_bar_stays_the_one_ringed_and_read_out(): void
    {
        [, $open, $crossed, $other, $shut] = $this->readings([['tap' => 950], ['point' => 100], ['tap' => 100], ['key' => 'ArrowRight']], $this->everyHour());
        $of = fn (array $reading): array => [substr($reading['readout'], 0, strlen('Wed 26 Aug, 09:00')), $reading['ring'], substr($reading['card']['when'] ?? '', 0, strlen('Wed 26 Aug, 09:00'))];

        $this->assertSame(['Wed 26 Aug, 09:00', 914.0, 'Wed 26 Aug, 09:00'], array_map(fn ($v) => is_int($v) ? (float) $v : $v, $of($open)));
        $this->assertSame($of($open), $of($crossed), 'whatever bar a pointer crosses');
        $this->assertSame(['Tue 25 Aug, 13:00', 'Tue 25 Aug, 13:00'], [$of($other)[0], $of($other)[2]], 'until another is pressed');
        $this->assertSame(['Tue 25 Aug, 14:00', ''], [$of($shut)[0], $of($shut)[2]], 'and a key that moves off it shuts the card');
    }

    public function test_the_keyboard_is_given_back_to_the_chart_when_the_card_shuts_under_it(): void
    {
        $after = fn (array $act): array => array_map(fn (array $r): ?string => $r['focus'], array_slice($this->readings([['tap' => 950], $act], $this->everyHour()), 1));

        foreach ([['row' => 'pip'], ['press' => ['stats-drill-finer', null]], ['press' => ['stats-drill-shut', null]], ['card' => 'Escape'], ['wheel' => ['deltaY' => 100, 'x' => 534]]] as $act) {
            $this->assertSame(['stats-drill', 'stats-chart'], $after($act), json_encode($act));
        }

        $this->assertSame(['stats-drill', 'stats-earlier'], $after(['press' => ['stats-earlier', null]]), 'and is left where the reader has put it');
    }

    public function test_a_move_that_ends_where_it_began_asks_for_nothing_and_leaves_the_address(): void
    {
        // A finger that starts a scroll of the page on the chart moves it a little, and what is a few pixels off comes to rest where it was.
        foreach (['', '?step=1h&from=2026-08-25T06:30:00.000Z&to=2026-08-26T06:30:00.000Z'] as $address) {
            [$first, $back] = $this->readings([['drag' => [300, 360, 310]]], $this->everyHour(), address: $address);

            $this->assertNotSame($first['range'], $back['moving'][0]['range'], 'CONTROL: the chart was never moved');
            $this->assertSame([[], []], [$back['reads'], $back['addresses']], $address);
            $this->assertSame([$first['range'], $first['name'], $first['pressed'], $first['panels'], $first['tiles']], [$back['range'], $back['name'], $back['pressed'], $back['panels'], $back['tiles']], $address);
            $band = 1000 / $back['rows'];
            $this->assertEqualsWithDelta(0, abs(fmod($back['ring'] - 39 + $band / 2, $band) - $band / 2), 0.1, 'and is drawn at rest, on whole bars');
        }
    }

    public function test_a_move_that_ends_where_it_began_while_a_view_is_loading_leaves_a_whole_page(): void
    {
        $breakdowns = fn (array $reading): int => count(preg_grep('/&by=(error|helper_type|model)(&|$)/', $reading['reads']));

        // The view the second drag ends at is on its way and was never painted, though what was read ahead has come to hold it.
        $whole = ['on' => 'from=2026-08-23T11%3A00%3A00.000Z&to=2026-08-24T11%3A00%3A00.000Z&tz=UTC&measures=working_ms%2Chelper_ms', 'wait' => 400] + $this->everyHour();
        $run = fn (?string $modules = null): array => $this->readings([['drag' => [40, 1030]], ['answers' => [$whole], 'drag' => [40, 1100]], ['drag' => [300, 360, 300]]], $this->everyHour(), $modules);
        $states = fn (array $reading): string => substr($reading['panels']['Where the time went']['readout'], 0, strlen('Mon 24 Aug, 10:00'));
        [, , $loading, $far] = $run();
        $this->assertSame([true, 'Tue 25 Aug, 11:00'], [$loading['busy'], $states($loading)]);
        $this->assertSame([false, 'Mon 24 Aug, 10:00', 3], [$far['busy'], $states($far), $breakdowns($far)]);
        $early = $run($this->mutatedModules(['stats-page.js', "            load(view);\n\n            return;", "            load(view);\n            painted = { view, rest: searchOf(view) };\n\n            return;"]));
        $this->assertNotSame($far['panels']['Where the time went']['name'], $early[3]['panels']['Where the time went']['name'], 'CONTROL: a view counted as painted before it was went unseen');

        // The view before is dimmed under a failure: ending on it again paints it anew.
        $failed = $this->readings([['answers' => [['on' => 'by=total', 'status' => 500, 'body' => []]], 'press' => ['stats-earlier', null]], ['drag' => [300, 360, 300]]], $this->everyHour());
        $dims = fn (array $r): array => [$r['dimmed'], $r['trouble'] !== null, $r['panels']['Where the time went']['dimmed']];
        $this->assertSame([[true, true, true], [false, false, false]], array_map($dims, array_slice($failed, 1)));
    }

    public function test_a_slide_that_goes_nowhere_leaves_the_view_that_is_on_its_way_to_come(): void
    {
        $slow = ['answers' => [['gate' => 'view'] + $this->everyHour()]];
        $slight = ['drag' => [300, 360, 300]];
        $earlier = ['press' => ['stats-earlier', null]];
        $run = fn (array $steps, ?string $modules = null): array => $this->readings([...$steps, ['open' => 'view']], $this->everyHour(), $modules);
        $written = fn (array $r): array => [...array_merge(...array_column(array_filter($r['moving'] ?? [], 'is_array'), 'addresses')), ...$r['addresses']];
        $of = fn (array $r): array => [$r['busy'], $r['range'], $written($r), $r['panels']['Where the time went']['name']];
        $name = fn (string $range): string => "Where the time went, {$range}, 1 hour steps";
        [$day, $before] = ['Tue 25 Aug, 12:00 — Wed 26 Aug, 12:00', 'Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00'];
        $entry = '?step=1h&from=2026-08-24T12:00:00.000Z&to=2026-08-25T12:00:00.000Z';
        $local = ' · your local time';

        [, $slid, $came] = $run([$slow + $earlier + $slight]);
        $this->assertSame([true, $before.$local, [$entry], $name($day)], $of($slid), 'the press stands: its range, its one entry in the history, and its read');
        $this->assertSame([false, $before.$local, [], $name($before)], $of($came));

        // The same after a view that failed, asked for again: what is drawn is neither whole nor the page's.
        $fails = ['answers' => [['on' => 'by=total', 'status' => 500, 'body' => []]]];
        [, , $slid, $came] = $run([$fails + $earlier, $slow + ['press' => ['stats-offers', 'retry']] + $slight]);
        $this->assertSame([[true, $before.$local, [], $name($day)], [false, $before.$local, [], $name($before)]], [$of($slid), $of($came)]);

        [, $moved, $came] = $run([$slow + $earlier + ['drag' => [300, 425]]]);
        $this->assertSame(['Tue 25 Aug, 09:00 — Wed 26 Aug, 09:00'.$local, $name('Tue 25 Aug, 09:00 — Wed 26 Aug, 09:00')], [$moved['range'], $of($moved)[3]], 'and one that goes somewhere takes its place');
        $this->assertSame([$moved['range'], []], [$came['range'], $came['addresses']]);

        $lost = $run([$slow + $earlier + $slight], $this->mutatedModules(['stats-page.js', 'left !== null && stood', 'false && stood']));
        $this->assertSame([$day.$local, 2], [$lost[2]['range'], count($written($lost[1]))], 'CONTROL: a press undone by a slight slide went unseen');
    }

    public function test_a_right_click_whose_lift_the_menu_keeps_leaves_the_next_move_to_settle(): void
    {
        [, $zoomed] = $this->readings([['menu' => 500, 'wheel' => ['deltaY' => 100, 'x' => 534, 'times' => 5]]], $this->everyHour());

        $this->assertCount(1, $zoomed['addresses']);
        $this->assertGreaterThan(24, $zoomed['panels']['Where the time went']['rows']);
    }

    public function test_a_press_whose_lift_the_menu_keeps_ends_when_the_pointer_moves_with_no_button_held(): void
    {
        $wheel = ['wheel' => ['deltaY' => 100, 'x' => 534, 'times' => 5]];
        $press = ['menu' => 500, 'button' => 0];
        $settled = fn (array $steps, ?string $modules = null): array => [count(array_merge(...array_column(array_slice($r = $this->readings($steps, $this->everyHour(), $modules), 1), 'addresses'))), end($r)['panels']['Where the time went']['rows'] > 24];

        $this->assertSame([0, false], $settled([$press + $wheel]), 'the browser has told of nothing yet');
        $this->assertSame([1, true], $settled([$press + ['point' => 600] + $wheel]));
        $this->assertSame([1, true], $settled([$press + $wheel, ['point' => 600]]), 'and a move that has stood still meanwhile ends there');
        $this->assertSame([0, false], $settled([$press + ['point' => 600] + $wheel], $this->mutatedModules(['stats-moves.js', "        if (unpressed(event)) {\n            lifted(event);", "        if (false) {\n            lifted(event);"])), 'CONTROL: a press that never ends went unseen');

        $strip = fn (?string $modules = null): array => array_column($this->readings([['on' => 'stats-overview'] + $press, ['on' => 'stats-overview', 'point' => 100], ['on' => 'stats-overview', 'point' => 700]], $this->everyHour(), $modules), 'range');
        [, , $pressed, $crossed] = $strip();
        $this->assertSame($pressed, $crossed, 'the strip lets go of its window as well');
        [, , $pressed, $crossed] = $strip($this->mutatedModules(['stats-moves.js', "if (unpressed(event)) {\n            grip = null;", "if (false) {\n            grip = null;"]));
        $this->assertNotSame($pressed, $crossed, 'CONTROL: a window that follows a pointer nobody presses went unseen');
    }

    public function test_fetching_is_said_only_while_a_read_is_out(): void
    {
        $fails = ['on' => 'by=total', 'status' => 500, 'body' => []];
        $sheets = fn (array $steps, ?array $series = null): array => array_map(fn (array $r): array => $r['sheets'], $this->readings($steps, $series ?? $this->everyHour()));

        // The strip crosses days in a moment and reads nothing on the way.
        $this->assertSame([], $this->readings([['drag' => [1030, 530], 'on' => 'stats-overview']], $this->everyHour())[1]['moving'][0]['sheets']);
        $far = $this->readings([['hold' => [1030, 530], 'on' => 'stats-overview']], $this->everyHour())[1];
        $this->assertSame([[], 'Not fetched yet.', []], [$far['sheets'], $far['readout'], $far['reads']], 'nor where it is held, too far from what is held to be read ahead');

        // A day back, then a third more than another: what is read ahead is slow, and then does not come.
        $this->assertSame([[], [], ['fetching…'], []], $sheets([['drag' => [40, 1030]], ['answers' => [['wait' => 400] + $fails], 'hold' => [40, 1400], 'soon' => true], ['late' => true]]));

        $this->assertSame([[], [], ['fetching…'], []], $sheets([['drag' => [40, 1030]], ['answers' => [['wait' => 400] + $fails], 'wheel' => ['deltaX' => -1400], 'on' => 'stats-chart', 'hold' => [500, 500], 'soon' => true], ['late' => true]]), 'and where one long step begins it');

        // Where a move ends past what is held the view is read whole, and that read can fail.
        $far = ['drag' => [100, 1000], 'drag2' => [100, 1000], 'drag3' => [100, 1000], 'soon' => true];
        $this->assertSame([[], ['fetching…'], []], $sheets([['answers' => [['wait' => 400] + $this->everyHour()]] + $far, ['late' => true]]));
        $this->assertSame([[], ['fetching…'], []], $sheets([['answers' => [['wait' => 400] + $fails]] + $far, ['late' => true]]));
        $this->assertSame([[], ['fetching…'], []], $sheets([['answers' => [['wait' => 400] + $this->everyHour()], 'drag' => [1030, 530], 'on' => 'stats-overview', 'soon' => true], ['late' => true]]), 'and nothing was read ahead of it');
    }

    public function test_a_read_ahead_that_ends_after_the_view_it_reached_has_failed_is_drawn(): void
    {
        $slow = ['wait' => 400] + $this->everyHour();
        $lost = ['wait' => 400, 'on' => 'by=total', 'status' => 500, 'body' => []];
        // A day back, with the day before it slow to come; then 18 hours more, a view whose own read fails at once.
        $run = fn (array $ahead, array $then = [], ?string $modules = null): array => array_slice($this->readings([
            ['answers' => [$ahead], 'drag' => [40, 1030], 'soon' => true],
            ['answers' => [['on' => 'from=2026-08-23T18%3A00%3A00.000Z&to=2026-08-24T18', 'status' => 500, 'body' => []]], 'drag' => [40, 790], 'soon' => true],
            ...$then, ['late' => true], ['late' => true],
        ], $this->everyHour(), $modules), 2);
        $of = fn (array $r): array => [$r['sheets'], $r['trouble'] !== null, $r['dimmed'], $r['panels']['Where the time went']['name']];
        $drawn = fn (string $range): string => "Where the time went, {$range}, 1 hour steps";

        [$failed, , $never] = $run($lost);
        $this->assertSame([['fetching…'], true, true, $drawn('Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00')], $of($failed));
        $this->assertSame([[], true, true, $drawn('Mon 24 Aug, 12:00 — Tue 25 Aug, 12:00')], $of($never), 'nothing is on its way any more');

        [$failed, , $came] = $run($slow);
        $this->assertSame([['fetching…'], true], array_slice($of($failed), 0, 2));
        $this->assertSame([[], false, false, $drawn('Sun 23 Aug, 18:00 — Mon 24 Aug, 18:00')], $of($came), 'and what has come is the view, on every chart');
        $this->assertSame([$failed['range'], []], [$came['range'], $came['addresses']]);

        // Another view is asked for before it ends, and does not come either: the page stays on that one.
        [, $asked, , $still] = $run($slow, [['answers' => [['on' => 'step=1d', 'status' => 500, 'body' => []]], 'press' => ['stats-steps', '1 day'], 'soon' => true]]);
        $this->assertSame([$asked['range'], $asked['trouble'], []], [$still['range'], $still['trouble'], $still['addresses']]);
        $this->assertSame([], $still['sheets']);

        $this->assertSame(['fetching…'], $run($lost, [], $this->mutatedModules(['stats-timeline.js', '        } else if (lacked) {', '        } else if (false) {']))[1]['sheets'], 'CONTROL: words left on the chart went unseen');
        [, , $jumped, $after] = $run($slow, [['answers' => [['on' => 'step=1d', 'status' => 500, 'body' => []]], 'press' => ['stats-steps', '1 day'], 'soon' => true]], $this->mutatedModules(['stats-page.js', 'time.whole() && searchOf(control.view()) === searchOf(time.view())', 'time.whole()']));
        $this->assertNotSame([], [...$jumped['addresses'], ...$after['addresses']], 'CONTROL: a page taken back to the view before went unseen');
    }

    public function test_a_view_whose_own_read_fails_after_what_was_read_ahead_has_reached_it_is_drawn(): void
    {
        $fails = ['status' => 500, 'body' => []];
        // A day back, then 18 hours more: the day read ahead comes first, and then the view's own read fails.
        $run = fn (?string $modules = null): array => array_slice($this->readings([
            ['answers' => [['gate' => 'ahead'] + $this->everyHour()], 'drag' => [40, 1030]],
            ['answers' => [['on' => 'from=2026-08-23T18%3A00%3A00.000Z&to=2026-08-24T18', 'gate' => 'own'] + $fails], 'drag' => [40, 790]],
            ['open' => 'ahead'], ['open' => 'own'],
        ], $this->everyHour(), $modules), 3);
        $of = fn (array $r): array => [$r['busy'], $r['sheets'], $r['trouble'] !== null, $r['dimmed'], substr($r['panels']['Where the time went']['readout'], 0, strlen('Mon 24 Aug, 17:00'))];

        [$waiting, $drawn] = $run();
        $this->assertSame([true, 'Tue 25 Aug, 11:00'], [$waiting['busy'], $of($waiting)[4]], 'while its own read is out the page waits for it');
        $this->assertSame([false, [], false, false, 'Mon 24 Aug, 17:00'], $of($drawn));
        $this->assertSame([$waiting['range'], []], [$drawn['range'], $drawn['addresses']]);
        $this->assertSame([true, true], array_slice($of($run($this->mutatedModules(['stats-page.js', 'answer?.failed && lacked && drawnFromHeld()', 'false']))[1]), 2, 2), 'CONTROL: a whole view dimmed under a failure went unseen');

        // A view that was all there when it was asked for again says that the read failed, each time.
        $again = fn (array $then, ?string $modules = null): array => array_map(fn (array $r): array => [$r['trouble'] !== null, $r['dimmed']], array_slice($this->readings([
            ['answers' => [['on' => 'by=total'] + $fails], 'press' => ['stats-ranges', '24 hours']], ...$then,
        ], $this->everyHour(), $modules), 1));
        $this->assertSame([[true, true]], $again([]));
        $this->assertSame([[true, true], [true, true]], $again([['press' => ['stats-offers', 'retry']]]));
        $this->assertSame([[false, false]], $again([], $this->mutatedModules(['stats-page.js', '?.failed && lacked', '?.failed'])), 'CONTROL: a failure kept from the reader went unseen');
    }

    public function test_the_overview_strip_is_asked_for_once_and_its_window_moves_the_chart(): void
    {
        $whole = fn (array $reading): array => array_values(array_filter($reading['reads'], fn (string $url): bool => str_contains($url, 'from=2026-08-01T00')));
        [$first, $slid, $filtered] = $this->readings([['drag' => [1030, 530], 'on' => 'stats-overview'], ['tick' => 'quill — retired']], $this->everyHour());

        $this->assertCount(1, $whole($first));
        $this->assertStringContainsString('step=1d&', $whole($first)[0]);
        $this->assertSame([[], 1], [$whole($slid), count($slid['addresses'])]);
        $this->assertSame([], $slid['moving'][0]['reads'], 'and nothing is read on the way');
        // The strip's 1048 px are the 26 days since then: the window's middle is at 530 of them.
        $this->assertSame('Agents and helpers, Thu 13 Aug, 16:00 — Fri 14 Aug, 16:00, 1 hour steps', $slid['name']);
        $this->assertStringContainsString('&agents=pip', $whole($filtered)[0]);
    }

    public function test_the_server_answers_every_read_the_buttons_make(): void
    {
        $steps = ['5 min', '1 hour', '1 day', '1 week', '1 month'];
        $presses = [['drag' => [300, 550]], ['tap' => 950]];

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

        return $this->probe(['ids' => $page['ids'], 'parents' => $page['parents'], 'hidden' => $page['hidden'], 'live' => $page['live'], 'box' => $page['box'], 'search' => $address, 'now' => self::NOW,
            'answers' => [self::AGENTS, ['on' => 'by=', 'status' => 200, 'body' => ['series' => []]], ['hourly' => true, 'on' => 'by=agent', 'status' => 200, 'body' => ['series' => []] + $this->series()['body']], $this->helpers(), $series ?? $this->series()], 'steps' => $steps], $modules);
    }

    /** @return array<string, mixed> two whole hours, up to the page's own */
    private function series(?string $heldBy = null): array
    {
        $h = self::HOUR_MS;
        $body = $this->answer([
            ['2026-08-26T10:00:00.000Z', $h, $h, 2 * $h, 0, 2, $h], ['2026-08-26T11:00:00.000Z', $h, $h, 2 * $h, $h, 3, $h],
        ], '2026-08-26T12:00:00.000Z', $heldBy);
        $body['collected']['from'] = '2026-08-01T00:00:00.000Z';

        return ['on' => 'by=total', 'status' => 200, 'body' => $body];
    }

    /** @return array<string, mixed> an answer to any stretch asked for, in whatever steps it asks for */
    private function everyHour(): array
    {
        return ['hourly' => true] + $this->series();
    }

    /** @return array<string, mixed> one helper of one type in every bucket of any stretch asked for */
    private function everyHelper(): array
    {
        $one = ['series' => [['key' => 'coder', 'values' => ['helpers_started' => [1], 'helper_ms' => [60_000]]]]];

        return ['hourly' => true, 'on' => 'by=helper_type', 'status' => 200, 'body' => $one + $this->series()['body']];
    }

    /** @return array{when: string, ringed: bool, card: string|null, range: string} the bar a chart tells, whether it is ringed, the card that is open, and the range */
    private function told(array $reading, string $on): array
    {
        $main = $on === 'stats-chart';

        return ['when' => $this->when($main ? $reading['readout'] : $reading['panels'][$on]['readout']), 'ringed' => $main ? $reading['ring'] !== null : $reading['panels'][$on]['ringed'],
            'card' => $reading['card']['when'] ?? null, 'range' => $reading['range']];
    }

    /** The bar a readout names, without its figures. */
    private function when(string $readout): string
    {
        return explode(' · ', $readout)[0];
    }

    /** Keys pressed one after another on a chart, as one step. @return array<string, string> */
    private function keys(string $on, string ...$keys): array
    {
        return ['on' => $on] + array_combine(array_map(fn (int $i): string => "key{$i}", array_keys($keys)), $keys);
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

    /** @return array{ids: list<string>, parents: array<string, string|null>, hidden: list<string>, live: list<string>, box: string, xpath: \DOMXPath} the page as it is served, read by a parser */
    private function page(): array
    {
        $dom = new \DOMDocument;
        $this->assertTrue(@$dom->loadHTML('<?xml encoding="utf-8"?>'.$this->actingAs($this->account('observer'))->get('/stats')->getContent()));
        $xpath = new \DOMXPath($dom);
        $ids = fn (string $which): array => array_map(fn (\DOMElement $e): string => $e->getAttribute('id'), iterator_to_array($xpath->query("//*[starts-with(@id, 'stats-')]{$which}"), false));

        $parent = fn (string $id): ?string => $xpath->query("//*[@id='{$id}']/ancestor::*[starts-with(@id, 'stats-')][1]/@id")->item(0)?->nodeValue;

        return ['ids' => $ids(''), 'parents' => array_combine($ids(''), array_map($parent, $ids(''))), 'hidden' => $ids('[@hidden]'), 'live' => $ids('[@aria-live]'), 'box' => $dom->getElementById('stats-body')->getAttribute('data-furniture-box'), 'xpath' => $xpath];
    }
}
