<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **The floor pages' health line claims *all systems normal* only when nothing contradicts it, and says each problem in a
 * whole sentence** — `docs/design/FLOOR.md § 5.5`: `floor/status-strip.js`'s `healthLine()`, driven through
 * `health-line-probe.mjs`, and both floor routes' own wiring, started by `StartsTheFloorPage`.
 *
 * Each plant puts one defect in a copy of the shipped modules and names the case it breaks.
 */
class TheHealthLineSaysNormalOnlyWhenItIsTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheFloorPage;

    private const PROBE = __DIR__.'/health-line-probe.mjs';

    private const READ = '2026-08-23T14:31:05.000Z';

    private const SWEEP_STALLED = 'The idle-agent check has stopped (last run 13:02:40). An agent that has died may still be shown as working.';

    private const FOLD_STALLED = 'The state calculation has stopped. What each agent is shown doing may be out of date.';

    private const LAYOUT = 'the building layout could not be loaded — HTTP 500';

    /** By case: the pill, its one-word form, the problems' ids and the notices' ids. */
    private const EXPECTED = [
        'normal' => ['Live · all systems normal', 'Live', [], []],
        'an empty building' => ['Live · all systems normal', 'Live', [], []],
        'reports stopped' => ['1 problem', '1 problem', ['none_reporting'], []],
        'reports stopped, none ever received' => ['1 problem', '1 problem', ['none_reporting'], []],
        'the first read refused, the stream speaking' => ['Not current', 'Not current', ['refused'], []],
        'sweep stalled' => ['1 problem', '1 problem', ['sweep_stalled'], []],
        'sweep stalled, never run' => ['1 problem', '1 problem', ['sweep_stalled'], []],
        'stats stalled' => ['1 problem', '1 problem', ['stats_stalled'], []],
        'stats not started' => ['Live · stats collection has not started', 'Live', [], ['stats_not_started']],
        'fold stalled' => ['1 problem', '1 problem', ['fold_stalled'], []],
        'fold and sweep stalled' => ['2 problems', '2 problems', ['fold_stalled', 'sweep_stalled'], []],
        'page load' => ['Connecting…', 'Connecting…', [], []],
        'page load, the stream speaking' => ['Connecting…', 'Connecting…', [], []],
        'store unreadable' => ['Not current', 'Not current', ['store'], []],
        'store unreadable, the layout refused' => ['Not current · 2 problems', 'Not current', ['store', 'layout'], []],
        'signed out' => ['Not current', 'Not current', ['signed_out'], []],
        'reload required' => ['Not current', 'Not current', ['reload'], []],
        'silent' => ['Not current', 'Not current', ['silent'], []],
        'silent, the stream heard last' => ['Not current', 'Not current', ['silent'], []],
        'silent, never read' => ['Not current', 'Not current', ['silent'], []],
        'feed down, just read' => ['Live updates are down — checking every 10 seconds, last read 14:31:05', 'Checking', [], ['polling']],
        'reconnecting, just read' => ['Reconnecting — last read 14:31:05', 'Checking', [], ['reconnecting']],
        'read, the stream not yet speaking' => ['Floor loaded — waiting for live updates', 'Checking', [], ['opening']],
        'fold lagging' => ['Live · state is running behind', 'Live', [], ['fold_lagging']],
        'a discrepancy' => ['Live · the agent count does not match', 'Live', [], ['discrepancy']],
        'art failed' => ['Live · some pictures failed to load', 'Live', [], ['art']],
        'a room map failed' => ['Live · a room map failed to load', 'Live', [], ['map']],
        'no 3-D' => ['Live · the 3-D floor could not be drawn', 'Live', [], ['undrawn']],
        'layout failed' => ['1 problem', '1 problem', ['layout'], []],
        'an unknown value' => ['Live · State calculation: paused', 'Live', [], ['unknown']],
        'a value never sent' => ['Live · Idle-agent check: not reported', 'Live', [], ['unknown']],
        'three notices' => ['Live updates are down — checking every 10 seconds, last read 14:31:05 · 2 more', 'Checking', [], ['polling', 'fold_lagging', 'art']],
    ];

    /** Each problem's sentence, by case and id. */
    private const SENTENCES = [
        'reports stopped' => ['none_reporting' => 'No agent is reporting. The last report from any agent arrived at 09:00:12. Either every agent has stopped, or reports are not reaching this server.'],
        'reports stopped, none ever received' => ['none_reporting' => 'No agent is reporting. Either every agent has stopped, or reports are not reaching this server.'],
        'fold and sweep stalled' => ['fold_stalled' => self::FOLD_STALLED, 'sweep_stalled' => self::SWEEP_STALLED],
        'sweep stalled, never run' => ['sweep_stalled' => 'The idle-agent check has stopped. An agent that has died may still be shown as working.'],
        'stats stalled' => ['stats_stalled' => 'Stats collection has stopped (last run 14:05:03). No history has been recorded since, and old reports are being kept until it resumes.'],
        'silent' => ['silent' => 'This page has heard nothing from the server since 14:31:05. What is shown is the last floor received.'],
        'silent, the stream heard last' => ['silent' => 'This page has heard nothing from the server since 14:31:25. What is shown is the last floor received.'],
        'silent, never read' => ['silent' => 'This page has not been able to read the floor yet.'],
        'store unreadable, the layout refused' => ['store' => 'fleet state is unavailable — the store could not be read at 14:31:05', 'layout' => self::LAYOUT],
    ];

    /** The tone of every reading that has one, by case. */
    private const ROWS = [
        'normal' => ['feed' => 'ok', 'store' => 'ok', 'derivation' => 'ok', 'sweep' => 'ok', 'stats' => 'ok'],
        'fold and sweep stalled' => ['feed' => 'ok', 'store' => 'ok', 'derivation' => 'problem', 'sweep' => 'problem', 'stats' => 'ok'],
        'stats stalled' => ['feed' => 'ok', 'store' => 'ok', 'derivation' => 'ok', 'sweep' => 'ok', 'stats' => 'problem'],
        'page load, the stream speaking' => ['feed' => 'notice', 'store' => 'notice', 'derivation' => 'notice', 'sweep' => 'notice', 'stats' => 'notice'],
        'store unreadable' => ['feed' => 'problem', 'store' => 'problem', 'derivation' => 'notice', 'sweep' => 'notice', 'stats' => 'notice'],
        'the first read refused, the stream speaking' => ['feed' => 'problem', 'store' => 'notice', 'derivation' => 'notice', 'sweep' => 'notice', 'stats' => 'notice'],
        'feed down, just read' => ['feed' => 'notice', 'store' => 'ok', 'derivation' => 'ok', 'sweep' => 'ok', 'stats' => 'ok'],
        'an unknown value' => ['feed' => 'ok', 'store' => 'ok', 'derivation' => 'notice', 'sweep' => 'ok', 'stats' => 'ok'],
    ];

    public function test_the_line_says_what_each_state_of_the_page_deserves(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $module = 'status-strip.js';

        return [
            'no row for *nobody is reporting*' => [[$module, ', ...noneReporting(fleet));', ');'], 'reports stopped'],
            'live read off feedStatus() alone' => [
                self::liveReadOffTheFeedAlone(),
                'the first read refused, the stream speaking'],
            'a stalled sweep a notice' => [[$module, "tone: 'problem', id: 'sweep_stalled'", "tone: 'notice', id: 'sweep_stalled'"], 'sweep stalled'],
            'stopped stats a notice' => [[$module, "tone: 'problem', id: 'stats_stalled'", "tone: 'notice', id: 'stats_stalled'"], 'stats stalled'],
            'a stalled fold a notice' => [[$module, "tone: 'problem', id: 'fold_stalled'", "tone: 'notice', id: 'fold_stalled'"], 'fold stalled'],
            'the indicators evaluated while connecting' => [
                [$module, "const current = state === 'live' || state === 'polling';", "const current = state !== 'not_current';"], 'page load, the stream speaking'],
            'the indicators evaluated over a floor that is not current' => [
                [$module, "const current = state === 'live' || state === 'polling';", "const current = state !== 'connecting';"], 'store unreadable'],
            'no row for a feed that is down' => [[$module, "...(state === 'polling' ? [pollingNotice(feed, last_read)] : []),", ''], 'feed down, just read'],
            'no row for a stream not yet speaking' => [
                [$module, "...(state === 'polling' ? [", "...(state === 'polling' && feedStatus(feed) !== CONNECTING ? ["], 'read, the stream not yet speaking'],
            'a discrepancy not said' => [[$module, '...(discrepancy === null ? [] :', '...(true ? [] :'], 'a discrepancy'],
            'a layout failure not said' => [[$module, "state !== 'connecting' && layout_failure !== null", 'false'], 'layout failed'],
            'failed art not said' => [[$module, '...(art_failed ? [', '...(false ? ['], 'art failed'],
            'a failed room map not said' => [[$module, '...(map_failed ? [', '...(false ? ['], 'a room map failed'],
            'a 3-D floor not drawn not said' => [[$module, '...(undrawn ? [', '...(false ? ['], 'no 3-D'],
            'an unknown value read as ok' => [[$module, "if (value === 'ok') {", "if (value === 'ok' || !Object.hasOwn(MEANINGS[key], value)) {"], 'an unknown value'],
            'a sentence cut short' => [[$module, 'may be out of date.', 'may be…'], 'fold and sweep stalled: fold_stalled'],
            'the silence dated by the read alone' => [[$module, '? message : lastRead', '? lastRead : lastRead'], 'silent, the stream heard last: silent'],
            'a tone lost' => [[$module, 'readings.map(({ key, tone }) => [key, tone])', 'readings.map(({ key }) => [key, \'ok\'])'], 'fold and sweep stalled: rows'],
        ];
    }

    /** Every value D2 § 8.2.4 gives an indicator is worded here: none falls to the notice for a value the page does not know. */
    public function test_every_documented_indicator_value_has_its_own_row(): void
    {
        $this->assertSame([], $this->unwordedValues($this->fleetStateMd()));
    }

    public function test_red_a_value_the_document_gains_is_named_until_it_has_a_row(): void
    {
        $md = str_replace('| `fold` | enum | no | `ok` · `lagging`', '| `fold` | enum | no | `ok` · `paused` · `lagging`', $this->fleetStateMd());

        $this->assertSame(['fold: paused'], $this->unwordedValues($md));
    }

    /** The readings panel and the notice for an unknown value call an indicator by one name. */
    public function test_the_panel_prints_the_modules_names(): void
    {
        $html = $this->page('/floor/aimla');

        foreach ($this->probe(['cases' => (object) []], null, self::PROBE)['labels'] as $key => $label) {
            $this->assertMatchesRegularExpression('#<dt>'.preg_quote($label, '#').'</dt>\s*<dd id="floor-'.$key.'"#', $html);
        }
    }

    /** Both routes paint it: the pill, the new problem lines, the tones and the readings, over a floor read a moment ago. */
    public function test_both_floor_routes_paint_the_line(): void
    {
        $http = $this->snapshotHttp();
        $fleet = &$http['/api/fleet/snapshot']['fleet'];
        $fleet = ['fold' => 'lagging', 'sweep' => 'stalled', 'sweep_last_run_at' => '2026-08-23T13:02:40.000Z', 'seats_total' => $fleet['seats_total'] + 1] + $fleet;

        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            $health = $this->startedPage($path, $http)['health'];

            $this->assertSame('1 problem', $health['pill'], $path);
            $this->assertSame('1 problem', $health['word'], $path);
            $this->assertSame([self::SWEEP_STALLED], $health['problems'], $path);
            $this->assertSame(['pill' => 'problem', 'feed' => 'notice', 'store' => 'ok', 'derivation' => 'notice', 'sweep' => 'problem', 'stats' => 'ok'], $health['tones'], $path);
            $this->assertSame('last read 14:23:14', $health['last_read'], $path);
            $this->assertSame('showing 4 of 5 desks — one desk could not be read', $health['discrepancy'], $path);
        }
    }

    /** A problem's line is an alert: written again with the words it has, a screen reader would say it on every paint. */
    public function test_a_problem_line_is_written_once_while_its_words_stand(): void
    {
        $http = $this->snapshotHttp();
        $http['/api/fleet/snapshot']['fleet']['fold'] = 'stalled';
        $always = $this->mutatedModules(['../wire/page-element.js', "if (node.textContent !== (text ?? '')) {", 'if (true) {']);

        $this->assertSame([1], $this->startedPage('/floor/aimla', $http)['health']['problem_writes']);
        $this->assertGreaterThan(1, $this->startedPage('/floor/aimla', $http, dir: $always)['health']['problem_writes'][0], 'CONTROL: the page painted the line once only');
    }

    /** Beside a page's own statement of what it could not draw, the pill does not say that all is well. */
    public function test_the_pill_owns_up_to_a_room_or_a_floor_that_is_not_drawn(): void
    {
        $http = $this->snapshotHttp();
        $mapless = array_diff_key($http, ['/api/building/rooms/aimla/map' => true]);
        $this->assertNotSame($http, $mapless);
        $live = 'Floor loaded — waiting for live updates';

        $this->assertSame($live, $this->startedPage('/floor/aimla', $http)['health']['pill']);
        $this->assertSame("{$live} · 1 more", $this->startedPage('/floor/aimla', $mapless)['health']['pill']);
        $this->assertSame("{$live} · 1 more", $this->startedPage('/floor/aimla/3d', $http, root: ['webgl' => 'none'])['health']['pill']);
    }

    /** A room whose map has not been asked for yet has no map either, and nothing failed. */
    public function test_a_room_still_waiting_for_its_map_has_not_failed(): void
    {
        $held = ['refused' => ['held' => null, 'failure' => ['status' => 503]], 'unreached' => ['held' => null, 'failure' => ['status' => null]], 'waiting' => null];
        $said = ['refused' => true, 'unreached' => true, 'waiting' => false];
        $anyMapless = $this->mutatedModules(['floor-compose.js', 'map_failed: (state.state?.failure ?? null) !== null', 'map_failed: mapless']);

        $this->assertSame($said, $this->probe($held, null, __DIR__.'/compose-probe.mjs'));
        $this->assertNotSame($said, $this->probe($held, $anyMapless, __DIR__.'/compose-probe.mjs'), 'CONTROL: the planted room did not fail');
    }

    /** A problem an element of the page already prints is counted by the pill and not printed twice. */
    public function test_a_problem_with_an_element_of_its_own_is_not_repeated(): void
    {
        $http = $this->snapshotHttp();
        unset($http['/api/building']);
        $page = $this->startedPage('/floor/aimla', $http);

        $this->assertNotSame('', $page['statement']);
        $this->assertSame('1 problem', $page['health']['pill']);
        $this->assertSame([], $page['health']['problems']);
    }

    /** @return list<string> each `field: value` of § 8.2.4's enums that is only the unknown value's notice */
    private function unwordedValues(string $md): array
    {
        $cases = [];

        foreach (['db', 'fold', 'sweep', 'stats'] as $field) {
            $this->assertSame(1, preg_match('/^\| `'.$field.'` \| enum \| no \| ((?:`[a-z_]+`(?: \([^)]*\))?(?: · )?)+)/m', $md, $row), "§ 8.2.4 has no {$field} row this test can read");
            preg_match_all('/`([a-z_]+)`(?: \(|(?= · | — |,|$))/', $row[1], $values);
            $this->assertContains('ok', $values[1], "§ 8.2.4's {$field} row did not parse to its values");
            $this->assertGreaterThan(1, count($values[1]), "§ 8.2.4's {$field} row did not parse to its values");

            foreach ($values[1] as $value) {
                // The client holds `db: "down"` as its own `feed.store`, wherever it arrives.
                $feed = $field === 'db' && $value === 'down' ? ['store' => ['server_time' => self::READ]] : [];
                $cases["{$field}: {$value}"] = $this->given($feed, [$field => $value]);
            }
        }

        $lines = $this->probe(['cases' => $cases], null, self::PROBE)['lines'];

        return array_values(array_filter(array_keys($cases), static fn (string $name): bool => in_array('unknown', array_column($lines[$name]['notices'], 'id'), true)
            || (! str_ends_with($name, ': ok') && $lines[$name]['tone'] === 'ok')));
    }

    /** @return array<string, string> what each case that is not as expected says instead */
    private function defects(?string $floorDir = null): array
    {
        $lines = $this->probe(['cases' => $this->cases()], $floorDir, self::PROBE)['lines'];
        $this->assertSame(array_keys(self::EXPECTED), array_keys($lines));

        $defects = [];

        foreach (self::EXPECTED as $name => $expected) {
            $line = $lines[$name];
            $got = [$line['pill'], $line['word'], array_column($line['problems'], 'id'), array_column($line['notices'], 'id')];

            if ($got !== $expected) {
                $defects[$name] = json_encode($got, JSON_UNESCAPED_UNICODE);
            }

            $texts = array_column($line['problems'], 'text', 'id');

            foreach ($texts as $id => $text) {
                if (str_contains($text, '…') || str_contains($text, '...') || $text !== (self::SENTENCES[$name][$id] ?? $text)) {
                    $defects["{$name}: {$id}"] = $text;
                }
            }

            foreach (array_diff_key(self::SENTENCES[$name] ?? [], $texts) as $id => $text) {
                $defects["{$name}: {$id}"] = 'not said';
            }

            if (isset(self::ROWS[$name]) && $line['rows'] !== self::ROWS[$name]) {
                $defects["{$name}: rows"] = json_encode($line['rows']);
            }
        }

        return $defects;
    }

    /** @return array<string, array<string, mixed>> */
    private function cases(): array
    {
        $unread = ['applied' => false];
        $down = ['mode' => 'down', 'down_cause' => 'silent', 'silent' => true, 'connected' => false];
        $refusal = ['refusal' => ['status' => 500, 'error' => null]];
        $store = ['store' => ['server_time' => self::READ]];
        $stalledSweep = ['sweep' => 'stalled', 'sweep_last_run_at' => '2026-08-23T13:02:40.000Z'];
        $stopped = ['seats_live' => 0, 'ingest_last_receipt_at' => '2026-08-23T09:00:12.000Z'];
        $late = 60_000;

        return [
            'normal' => $this->given(),
            'an empty building' => $this->given([], ['seats_total' => 0, 'seats_live' => 0]),
            'reports stopped' => $this->given([], $stopped),
            'reports stopped, none ever received' => $this->given([], ['ingest_last_receipt_at' => null] + $stopped),
            'the first read refused, the stream speaking' => $this->given($unread + $refusal, $stalledSweep, ['last_read' => null]),
            'sweep stalled' => $this->given([], $stalledSweep),
            'sweep stalled, never run' => $this->given([], ['sweep' => 'stalled', 'sweep_last_run_at' => null]),
            'stats stalled' => $this->given([], ['stats' => 'stalled', 'stats_last_run_at' => '2026-08-23T14:05:03.000Z']),
            'stats not started' => $this->given([], ['stats' => 'not_started', 'stats_last_run_at' => null]),
            'fold stalled' => $this->given([], ['fold' => 'stalled']),
            'fold and sweep stalled' => $this->given([], ['fold' => 'stalled'] + $stalledSweep),
            'page load' => $this->given($unread + ['last_message' => null], null, ['last_read' => null, 'now_ms' => null]),
            'page load, the stream speaking' => $this->given($unread, $stalledSweep + $stopped, ['last_read' => null]),
            'store unreadable' => $this->given($store + $refusal, ['db' => 'down', 'fold' => 'stalled'] + $stopped),
            'store unreadable, the layout refused' => $this->given($store, [], ['layout_failure' => self::LAYOUT]),
            'signed out' => $this->given(['signed_out' => ['since' => self::READ]]),
            'reload required' => $this->given(['mode' => 'reload-required', 'reload_required' => true]),
            'silent' => $this->given($down, $stalledSweep, [], $late),
            'silent, the stream heard last' => $this->given($down + ['last_message' => ['at' => 0, 'server_time' => '2026-08-23T14:31:25.000Z']], [], [], 2 * $late),
            'silent, never read' => $this->given($unread + $down, null, ['last_read' => null]),
            'feed down, just read' => $this->given($down),
            'reconnecting, just read' => $this->given(['mode' => 'reconnecting', 'connected' => false]),
            'read, the stream not yet speaking' => $this->given(['last_message' => null]),
            'fold lagging' => $this->given([], ['fold' => 'lagging']),
            'a discrepancy' => $this->given([], [], ['discrepancy' => 'showing 4 of 5 desks — one desk could not be read']),
            'art failed' => $this->given([], [], ['art_failed' => true]),
            'a room map failed' => $this->given([], [], ['map_failed' => true]),
            'no 3-D' => $this->given([], [], ['undrawn' => true]),
            'layout failed' => $this->given([], [], ['layout_failure' => self::LAYOUT]),
            'an unknown value' => $this->given([], ['fold' => 'paused']),
            'a value never sent' => $this->given([], ['sweep' => null]),
            'three notices' => $this->given($down, ['fold' => 'lagging'], ['art_failed' => true]),
        ];
    }

    /**
     * A page that has read its floor and whose stream has spoken, five seconds on, with the case's members over it.
     *
     * @param  array<string, mixed>  $feed
     * @param  array<string, mixed>|null  $fleet  `null` before any has been received
     * @param  array<string, mixed>  $page
     * @return array<string, mixed>
     */
    private function given(array $feed = [], ?array $fleet = [], array $page = [], int $afterMs = 5_000): array
    {
        return $page + [
            'feed' => $feed + [
                'mode' => 'normal', 'down_cause' => null, 'silent' => false, 'connected' => true,
                'last_message' => ['at' => 0, 'server_time' => self::READ], 'store' => null, 'refusal' => null,
                'signed_out' => null, 'reload_required' => false, 'applied' => true, 'resyncs' => 0,
            ],
            'fleet' => $fleet === null ? null : $fleet + [
                'db' => 'ok', 'fold' => 'ok', 'sweep' => 'ok', 'sweep_last_run_at' => self::READ,
                'stats' => 'ok', 'stats_last_run_at' => self::READ, 'ingest_last_receipt_at' => self::READ,
                'max_fold_lag_ms' => 0, 'seats_total' => 16, 'seats_live' => 14,
            ],
            'last_read' => self::READ,
            'now_ms' => strtotime(self::READ) * 1000 + $afterMs,
            'discrepancy' => null,
            'layout_failure' => null,
            'map_failed' => false,
            'undrawn' => false,
            'art_failed' => false,
        ];
    }
}
