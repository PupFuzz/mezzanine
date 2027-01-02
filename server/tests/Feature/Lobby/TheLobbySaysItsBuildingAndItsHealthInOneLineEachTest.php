<?php

namespace Tests\Feature\Lobby;

use DOMDocument;
use DOMXPath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Floor\PlantsBreakTheirOwnCase;
use Tests\TestCase;

/**
 * **The lobby says the whole building in one line, and whether its picture can be trusted in another** —
 * `docs/design/FLOOR.md` § 4.1's building line and § 5.5's health line, as `lobby/main.js` puts them on the page: the
 * script runs over the served page's elements (`StartsTheLobbyPage`) and a snapshot that has just been read.
 *
 * What the health line answers for each state of the feed is `TheHealthLineSaysNormalOnlyWhenItIsTest`'s; the cases here
 * are the inputs the lobby hands it.
 */
class TheLobbySaysItsBuildingAndItsHealthInOneLineEachTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheLobbyPage;

    private const SWEEP_STALLED = 'The idle-agent check has stopped (last run 13:02:40). An agent that has died may still be shown as working.';

    private const SILENT = 'This page has heard nothing from the server since 14:23:14. What is shown is the last floor received.';

    private const LOADED = 'Floor loaded — waiting for live updates';

    /** What the page says, by case: the members named, each as `lobby-page-probe.mjs`'s `says` has them. */
    private const EXPECTED = [
        'a building read' => [
            'title' => '(1) Mezzanine', 'attention' => '1 needs you',
            'counts' => '1 floor · 4 agents', 'needing' => '1 needs a person',
            'chips' => [['1 working', 'var(--state-working)'], ['1 finished', 'var(--state-idle)'], ['1 needs you', 'var(--state-blocked)'], ['1 gone quiet', 'var(--state-stale)']],
            'reporting' => '3 of 4 reporting · last activity 0s ago', 'stamp' => 'membership as of 14:23:14', 'discrepancy' => null,
            'pill' => self::LOADED, 'word' => 'Checking', 'notice' => self::LOADED, 'problems' => [],
            'tones' => ['health-pill' => 'notice', 'feed' => 'notice', 'store' => 'ok', 'derivation' => 'ok', 'sweep' => 'ok', 'stats' => 'ok'],
        ],
        'nobody needs a person' => ['title' => 'Mezzanine', 'needing' => null, 'chips' => [['2 working', 'var(--state-working)'], ['1 finished', 'var(--state-idle)'], ['1 gone quiet', 'var(--state-stale)']]],
        'two need a person' => [
            'title' => '(2) Mezzanine', 'attention' => '2 need you', 'needing' => '2 need a person',
            'chips' => [['1 working', 'var(--state-working)'], ['2 need you', 'var(--state-blocked)'], ['1 gone quiet', 'var(--state-stale)']],
        ],
        'a building that lists one more' => [
            'counts' => '1 floor · 5 agents', 'reporting' => '3 of 5 reporting · last activity 0s ago',
            'discrepancy' => 'showing 4 of 5 desks — one desk could not be read', 'pill' => self::LOADED.' · 1 more', 'problems' => [],
        ],
        'the idle-agent check stopped' => [
            'pill' => '1 problem', 'word' => '1 problem', 'notice' => null, 'problems' => [self::SWEEP_STALLED],
            'tones' => ['health-pill' => 'problem', 'feed' => 'notice', 'store' => 'ok', 'derivation' => 'ok', 'sweep' => 'problem', 'stats' => 'ok'],
        ],
        // The layout's own statement is on the page, so the problem is counted and not printed twice; no floor is claimed.
        'no layout' => ['pill' => '1 problem', 'problems' => [], 'counts' => '4 agents'],
        'no counts sent' => ['counts' => '1 floor · agents: not reported', 'reporting' => 'last activity 0s ago'],
        // A minute later with nothing heard, on the 1 s tick alone: everything that says *now* changes together.
        'a minute of silence' => [
            'title' => '(not current) Mezzanine', 'attention' => null, 'needing' => null,
            'counts' => '1 floor · 4 agents', 'reporting' => '3 of 4 reporting · last activity 1m ago',
            'pill' => 'Not current', 'word' => 'Not current', 'notice' => null, 'problems' => [self::SILENT],
        ],
    ];

    public function test_the_page_says_what_each_building_deserves(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $counted = "            snapshot?.fleet ?? null,\n            nowMs,";

        return [
            'the agents recounted from the seats held' => [['lobby-model.js', $counted, "            { seats_total: snapshot.installs[0].seats.length, seats_live: 4 },\n            nowMs,"], 'a building that lists one more'],
            'an all-quiet count' => [['lobby-model.js', '!countShown(picture) || needing.length === 0', '!countShown(picture)'], 'nobody needs a person'],
            'a count over a picture that is not current' => [['lobby-model.js', '!countShown(picture) || needing.length === 0', 'needing.length === 0'], 'a minute of silence'],
            'the chips in the wire\'s words' => [['lobby-model.js', 'recognised ? glanceWord(state, seen[state])', 'recognised ? state'], 'a building read'],
            'a verb that does not agree' => [['lobby-model.js', "word.replace(/^needs /, 'need ')", 'word'], 'two need a person'],
            'a floor claimed with no layout' => [['lobby-model.js', 'composed === null ? null : composed.length', '(composed ?? []).length'], 'no layout'],
            'a count nobody sent' => [['lobby-model.js', 'Number.isInteger(total) ? counted(total, \'agent\') : `agents: ${NOT_REPORTED}`', "counted(total ?? 0, 'agent')"], 'no counts sent'],
            'a tick that re-reads the directory alone' => [['main.js', "        lastFrame = frame;\n        paintNow(frame);\n", "        lastFrame = frame;\n"], 'a minute of silence'],
            'a health line that never hears of a disagreement' => [['main.js', 'discrepancy: frame.discrepancy,', 'discrepancy: null,'], 'a building that lists one more'],
            'a health line that never hears of the layout' => [['main.js', 'layout_failure: frame.summary?.layout_statement ?? null', 'layout_failure: null'], 'no layout'],
            'a problem printed beside its own statement' => [['../floor/health-paint.js', 'stated === null', 'true'], 'no layout'],
            'problems never listed' => [['../floor/health-paint.js', '        arrange(list, [...lines.values()]);', ''], 'the idle-agent check stopped'],
            'a reading with no tone' => [['../floor/health-paint.js', '            tone(node, line.rows[key]);', ''], 'the idle-agent check stopped'],
        ];
    }

    /** A problem's line is an alert: written again with the words it has, a screen reader would say it on every tick. */
    public function test_a_problem_line_is_written_once_while_its_words_stand(): void
    {
        $always = $this->mutatedModules(['../wire/page-element.js', "if (node.textContent !== (text ?? '')) {", 'if (true) {']);
        $writes = fn (?string $dir): array => $this->said('the idle-agent check stopped', $dir, laterMs: 1000)['problem_writes'];

        $this->assertSame([1], $writes(null));
        $this->assertGreaterThan(1, $writes($always)[0], 'CONTROL: the page painted the line once only');
    }

    /** The event log's link stands once the log holds a line. */
    public function test_the_readings_link_to_the_event_log_once_it_holds_a_line(): void
    {
        $http = $this->readBuilding();
        $linked = fn (array $more): bool => $this->start(self::SURFACES['laptop'], $http, $more)['says'][0]['log_link'];

        $this->assertFalse($linked([]));
        $this->assertTrue($linked($this->losing($http['/api/fleet/snapshot'], 0)));
    }

    /**
     * The panel of readings ships closed, so nothing the reader must see without opening it may stand inside: the
     * start failure, the problems, the discrepancy and the building line.
     */
    public function test_what_the_page_must_say_stands_outside_every_closed_section(): void
    {
        $html = $this->servedLobby();

        $this->assertSame([], $this->closedAway($html));

        $moved = str_replace('<p id="lobby-start-failure" role="alert" hidden></p>', '', $html);
        $moved = str_replace('<dl class="health-readings">', '<p id="lobby-start-failure" role="alert" hidden></p><dl class="health-readings">', $moved);
        $this->assertSame(['lobby-start-failure'], $this->closedAway($moved), 'CONTROL: the start failure inside the panel went unseen');
    }

    /** @return list<string> the ids that are missing, or stand inside a `<details>` */
    private function closedAway(string $html): array
    {
        $document = new DOMDocument;
        $document->loadHTML('<?xml encoding="utf-8"?>'.$html, LIBXML_NOERROR);
        $xpath = new DOMXPath($document);
        $ids = ['lobby-start-failure', 'lobby-problems', 'lobby-discrepancy', 'lobby-counts', 'lobby-needing'];

        return array_values(array_filter($ids, static fn (string $id): bool => $xpath->query("//*[@id='{$id}'][not(ancestor::details)]")->length !== 1));
    }

    /** @return array<string, string> what each case that is not as expected says instead */
    private function defects(?string $dir = null): array
    {
        $defects = [];

        foreach (self::EXPECTED as $name => $expected) {
            $got = array_intersect_key($this->said($name, $dir), $expected);
            ksort($got);
            ksort($expected);

            if ($got !== $expected) {
                $defects[$name] = json_encode(array_filter($got, static fn ($value, string $key): bool => $value !== $expected[$key], ARRAY_FILTER_USE_BOTH), JSON_UNESCAPED_UNICODE);
            }
        }

        return $defects;
    }

    /** @return array<string, mixed> what the page says last, over the case's building */
    private function said(string $case, ?string $dir = null, ?int $laterMs = null): array
    {
        $http = $this->readBuilding();
        $snapshot = &$http['/api/fleet/snapshot'];
        $states = static function (string $from, string $to) use (&$snapshot): void {
            foreach ($snapshot['installs'][0]['seats'] as &$seat) {
                $seat['render_state'] = $seat['render_state'] === $from ? $to : $seat['render_state'];
            }
        };

        match ($case) {
            'nobody needs a person' => $states('blocked', 'working'),
            'two need a person' => $states('idle', 'blocked'),
            'a building that lists one more' => $snapshot['fleet']['seats_total'] = 5,
            'the idle-agent check stopped' => $snapshot['fleet'] = ['sweep' => 'stalled', 'sweep_last_run_at' => '2026-08-23T13:02:40.000Z'] + $snapshot['fleet'],
            'no layout' => $http['/api/building'] = null,
            'no counts sent' => $snapshot['fleet'] = array_diff_key($snapshot['fleet'], ['seats_total' => 0, 'seats_live' => 0]),
            'a minute of silence' => $laterMs = 60_000,
            default => null,
        };

        $run = $this->start(self::SURFACES['laptop'], $http, $laterMs === null ? [] : ['later_ms' => $laterMs], $dir);
        $this->assertNull($run['threw'], $case);

        return end($run['says']);
    }

    /**
     * Four seats on one floor — one working, one finished, one asking, one gone quiet — and the layout that places them.
     *
     * @return array<string, array<string, mixed>>
     */
    private function readBuilding(): array
    {
        $http = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-snapshot-4.json'), true)['runs']['slots']['http'];
        $snapshot = $http['/api/fleet/snapshot'][0]['body'];
        $working = array_search('working', array_column($snapshot['installs'][0]['seats'], 'render_state'), true);
        $snapshot['installs'][0]['seats'][$working]['render_state'] = 'stale';
        $snapshot['fleet']['seats_live'] = 3;

        return ['/api/fleet/snapshot' => $snapshot, '/api/building' => $http['/api/building'][0]['body']];
    }
}
