<?php

namespace Tests\Feature\DrillDown;

use Tests\Feature\Floor\PlantsBreakTheirOwnCase;
use Tests\TestCase;

/**
 * **What the agent card says before its Details are opened** — `docs/design/FLOOR.md` § 4.3: the shipped model through the
 * shipped `drilldown/main.js`, over D2's worked seat with one or two of its members changed; and where the floor page puts
 * each slot.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence that anything lays out, or of a picture — the page's are named here, not drawn.
 */
class TheAgentCardSaysItPlainlyTest extends TestCase
{
    use DrivesTheDrillDownClient;
    use PlantsBreakTheirOwnCase;

    /**
     * Every slot the panel had before it was a card, frozen from the partial at commit 00021d54: a reading may move into
     * Details, and none may go.
     */
    private const KEPT = 'action action-elapsed action-scope action-started activity activity-statement badges badges-since clock compose '
        .'compose-post compose-receipt compose-target compose-text computed-at console context context-age context-bar '
        .'context-source context-tokens counters counters-asof currency cursor derivation-asof desk enabled floor heartbeat '
        .'interns interns-open interns-statement lag last-kind last-seq line model monitor no-data-since note oldest-unsent '
        .'open-calls predicates predicates-statement quiet raw-last-seq raw-seq-epoch receipt reporter-asof reporter-counters '
        .'reporter-counters-since reporter-counters-statement reporter-platform reporter-version seat selftest seq-epoch session '
        .'session-harness session-project session-source session-started skew spool state state-version step step-file '
        .'step-purpose task task-asof task-degraded task-ref task-source transport-asof unrecognised unrecognised-heading uptime';

    /** Each case: what is changed on the worked seat, what else the panel knows, and the slots it then reads, in order. */
    private const CASES = [
        'working' => [[], [], ['chip' => 'working', 'plain-line' => 'last activity 19m 55s ago']],
        'thinking' => [['action' => null, 'open_calls' => 0], [], ['chip' => 'thinking', 'portrait' => 'aimla-pm/fox/leaning-back/thinking']],
        'asking, a call open' => [['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:00.000Z'], [],
            ['chip' => 'needs you', 'plain-line' => "needs you since 14:31 (agent's clock) — it may already be answered · last activity 19m 55s ago"]],
        'asking, no call open' => [['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:00.000Z', 'open_calls' => 0], [],
            ['plain-line' => "needs you since 14:31 (agent's clock) · last activity 19m 55s ago"]],
        'stuck' => [['render_state' => 'stalled', 'api_error_type' => 'teapot'], [], ['chip' => 'stuck', 'plain-line' => 'an error this page does not know · last activity 19m 55s ago']],
        'one the page could not re-read' => [['step' => self::STEP, 'open_calls' => 3], ['missing' => true], [
            'chip' => "can't confirm", 'plain-line' => 'this page could not re-read this agent', 'portrait' => 'aimla-pm/fox/empty-chair/', 'state' => 'unconfirmed', 'doing' => 'Last: Run the suite', 'action-elapsed' => null, 'open-calls' => null,
        ]],
        'gone quiet' => [['render_state' => 'stale', 'step' => self::STEP, 'open_calls' => 3], [], ['chip' => 'gone quiet', 'portrait' => 'aimla-pm/fox/empty-chair/empty-chair',
            'flags' => ["before that: working (14:23, agent's clock)", 'reports lost'], 'currency' => "was: working (last event 14:23:09, seat clock) — seat clock is +412 ms from the server's", 'doing' => 'Last: Run the suite', 'action-elapsed' => null, 'open-calls' => null]],
        'its reporter switched off' => [['enabled' => false], [], ['flags' => ['its reporter is switched off — the agent may still be working', 'reports lost'], 'enabled' => 'reporting disabled']],
        'reporting off' => [['render_state' => 'disabled', 'enabled' => false, 'badges' => []], [], ['chip' => 'reporting off', 'plain-line' => 'last activity 19m 55s ago',
            'flags' => ["before that: working (14:23, agent's clock)", 'its reporter is switched off — the agent may still be working']]],
        'a failed self-test' => [['reporter' => ['version' => '0.1.0', 'selftest_failed' => ['spool_writable', 'clock']], 'badges' => []], [],
            ['flags' => ['Reporter self-test failed: spool_writable', 'Reporter self-test failed: clock'], 'selftest' => ['spool_writable', 'clock']]],
        'badges' => [['badges' => ['config_invalid', 'fold_lag', 'sparkle'], 'derivation' => ['fold_lag_ms' => 117000]], [],
            ['flags' => ['this picture is 1m 57s behind', 'set-up problem', 'running behind'], 'note' => 'reporter set-up problem — sending nothing', 'unrecognised' => ['badges: sparkle']]],
        'nothing to warn of' => [['badges' => []], [], ['flags' => null, 'note' => null]],
        'a step' => [['step' => self::STEP, 'open_calls' => 3], [], ['doing' => 'Now: Run the suite', 'step' => 'Bash', 'action-elapsed' => 'running for 19m 55s', 'open-calls' => '3 open calls']],
        'a finished step, another call open' => [['step' => ['open' => false] + self::STEP], [], ['doing' => 'Now: Run the suite', 'action-elapsed' => null, 'action' => 'Bash: composer test', 'action-started' => "14:23:09 (seat clock) — seat clock is +412 ms from the server's"]],
        'no step' => [[], [], ['doing' => 'not reported', 'action-elapsed' => 'running for 19m 55s']],
        'a to-do' => [['task' => ['title' => 'x', 'source' => 'todo', 'ref' => null]], [], ['task-from' => 'from its to-do list', 'task-source' => 'todo']],
        'the newest call as its task' => [['task' => ['title' => 'x', 'source' => 'telemetry', 'ref' => null]], [], ['task-from' => 'from what it is doing now']],
        'a tier the page does not know' => [['task' => ['title' => 'x', 'source' => 'oracle', 'ref' => null]], [], ['task-from' => null, 'task-source' => 'oracle']],
        'the detail failed' => [[], ['detail_failure' => ['status' => 503]], ['details-note' => 'some readings could not be loaded']],
        'the activity alone failed' => [[], ['timeline_failure' => ['status' => 503]], ['details-note' => 'technical readings', 'activity-statement' => 'could not load recent activity — HTTP 503']],
    ];

    private const STEP = ['tool_name' => 'Bash', 'purpose' => 'Run the suite', 'file' => null, 'open' => true, 'turn_open' => true, 'asked' => false];

    /** Each kind D1 stores, and what the card says for it: no more than the kind does. */
    private const KINDS = [
        'turn.start' => 'Started a turn', 'turn.end' => 'Turn ended', 'tool.start' => 'Started a tool', 'tool.end' => 'A tool ended',
        'subagent.spawn' => 'A helper started', 'subagent.stop' => 'A helper stopped',
        'compaction.start' => 'Began tidying its memory', 'compaction.end' => 'Finished tidying its memory',
        'attention.request' => 'Asked for a person', 'attention.resolved' => 'No longer waiting',
        'session.start' => 'Session started', 'session.end' => 'Session ended', 'context.sample' => 'context.sample',
    ];

    public function test_the_card_says_each_case_in_plain_words(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $card = 'card-model.js';

        return [
            'an answer the page cannot see, not said' => [[$card, 'seat.open_calls > 0', 'false'], 'asking, a call open'],
            'an answer supposed with no call open' => [[$card, 'seat.open_calls > 0', 'true'], 'asking, no call open'],
            'an agent nobody can confirm drawn as working' => [[$card, 'const confirmed = !desk.unconfirmed;', 'const confirmed = true;'], 'one the page could not re-read'],
            'a step still running for an agent that is not there' => [[$card, 'const there = confirmed && deskDrawsCharacter(seat.render_state);', 'const there = true;'], 'gone quiet'],
            'a time still running for an agent that is not there' => [['main.js', 'card?.there && action.present', 'action.present'], 'gone quiet'],
            'a finished step timed by the call that is open' => [['main.js', ' && card.step_timed', ''], 'a finished step, another call open'],
            'calls still open for an agent that is not there' => [['main.js', 'card?.there ? desk.open_calls : null', 'desk.open_calls'], 'one the page could not re-read'],
            'a reporter switched off, in Details alone' => [[$card, 'seat.enabled === false ? GLANCE_LINE.disabled : null', 'null'], 'its reporter switched off'],
            'a failed self-test in Details alone' => [[$card, '...selftest.map(', '...[].map('], 'a failed self-test'],
            'the sentence for an unknown error made the raw one' => [['../desk/state-words.js', "stalled: 'an error this page does not know'", "stalled: 'API error — unrecognised'"], 'stuck'],
            'any failure said of Details' => [['drilldown-model.js', 'details_note: detailFailed ?', 'details_note: detailFailed || options.timeline_failure ?'], 'the activity alone failed'],
            'a failed detail not said' => [['drilldown-model.js', 'details_note: detailFailed ?', 'details_note: false ?'], 'the detail failed'],
        ];
    }

    /** Every reading the panel had still has its place, and no warning's place can be folded. */
    public function test_no_slot_is_lost_and_no_warning_is_inside_details(): void
    {
        $page = (string) file_get_contents(resource_path('views/partials/floor-page.blade.php'));
        $slots = static fn (string $html): array => preg_match_all('/\sdata-panel-([a-z-]+)[\s>]/', $html, $found) > 0 ? $found[1] : [];
        $lost = static fn (string $html): array => array_values(array_diff(explode(' ', self::KEPT), $slots($html)));

        $this->assertSame([], $lost($page));
        $this->assertSame(['task-asof'], $lost(str_replace('data-panel-task-asof', '', $page)), 'CONTROL (a slot taken off the page) did not bite');

        $folded = $slots((string) strstr((string) strstr($page, '<details class="panel-details">'), '</details>', true));

        $this->assertContains('selftest', $folded);
        $this->assertSame([], array_values(array_intersect(['flags', 'note', 'clock', 'unrecognised-heading', 'unrecognised', 'activity-statement', 'interns-statement'], $folded)));
    }

    public function test_each_kind_of_activity_is_said_in_plain_words_at_its_time(): void
    {
        $events = array_map(static fn (string $kind): array => ['kind' => $kind, 'event_time' => '2026-08-23T14:38:53.000Z', 'received_at' => '2026-08-23T14:38:57.000Z'], array_keys(self::KINDS));
        $dom = $this->dom([], ['all_activity' => true], $events);

        $this->assertSame(array_map(static fn (string $said): string => "14:38:53  {$said}", array_values(self::KINDS)), $this->read($dom, 'activity-plain'));
        $this->assertSame("times by the agent's clock", $this->read($dom, 'activity-clock'));
        $this->assertCount(count(self::KINDS), $this->read($dom, 'activity'), 'a full row is not in Details');
        $this->assertNull($this->read($this->dom([], [], []), 'activity-clock'), 'a clock is named over no times');
    }

    /** @return array<string, string> each case whose slots do not read as they should, with what they read */
    private function defects(?string $drilldownDir = null): array
    {
        $defects = [];

        foreach (self::CASES as $name => [$members, $options, $expected]) {
            $dom = $this->dom($members + ['character' => ['species' => 'fox'], 'step' => null], $options, [], $drilldownDir);
            $got = array_combine(array_keys($expected), array_map(fn (string $slot): mixed => $this->read($dom, $slot), array_keys($expected)));

            if ($got !== $expected) {
                $defects[$name] = (string) json_encode($got, JSON_UNESCAPED_UNICODE);
            }
        }

        return $defects;
    }

    /** @return array<string, array<string, mixed>> the panel's slots as `main.js` leaves them */
    private function dom(array $members, array $options, array $events, ?string $dir = null): array
    {
        return $this->probe(['seat' => $this->seatBody($members), 'timeline' => $this->timelineBody($events), 'now_ms' => $this->nowMs(),
            'options' => $options, 'drive_main' => true], $dir)['main']['dom'];
    }

    /** A slot's text, a list's lines, or `null` where it is hidden; `portrait`, the face drawn; `state` read off the chip. */
    private function read(array $dom, string $slot): mixed
    {
        if ($slot === 'state') {
            return $dom['[data-panel-chip]']['parent_state'];
        }

        $held = $dom["[data-panel-{$slot}]"];

        return $held['hidden'] ? null : ($slot === 'portrait' ? $held['src'] : ($held['rows'] === [] ? $held['text'] : array_column($held['rows'], 'text')));
    }
}
