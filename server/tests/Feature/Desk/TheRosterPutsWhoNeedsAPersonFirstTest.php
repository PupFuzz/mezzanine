<?php

namespace Tests\Feature\Desk;

use Tests\Feature\Floor\PlantsBreakTheirOwnCase;
use Tests\TestCase;

/**
 * **The roster lists every agent on the floor, those that need a person first, in words a glance reads** —
 * `docs/design/FLOOR.md § 4.2`: `desk/roster.js`, driven through `roster-probe.mjs` over seats of the lobby fixture with the
 * case's own members on them; and the camera move a card's press makes, `wire/camera.js`'s `bringIntoView()` (§ 4.5).
 *
 * Each plant puts one defect in a copy of the shipped modules and names the case it breaks.
 */
class TheRosterPutsWhoNeedsAPersonFirstTest extends TestCase
{
    use DrivesTheDeskClient;
    use PlantsBreakTheirOwnCase;

    private const NOW = '2026-08-23T14:41:10.000Z';

    /** The shipped default floor's extent, `docs/design/FLOOR.md` § 12's *Roster docks* row. */
    private const EXTENT = ['x' => 0, 'y' => 0, 'w' => 1784, 'h' => 864];

    /** Each one-seat case's chip, task, line's two halves and flags. */
    private const CARDS = [
        'asking' => ['needs you', 'ingest endpoint', 'needs you since 14:31', 'last activity 1m 10s ago', []],
        'stuck on a known error' => ['stuck', 'ingest endpoint', 'rate limit', 'last activity 1m 10s ago', []],
        'stuck on an unknown error' => ['stuck', 'ingest endpoint', 'an error this page does not know', 'last activity 1m 10s ago', []],
        'working, a call open' => ['working', 'ingest endpoint', 'run the tests', '2m 05s', []],
        'working, a call open and no step' => ['working', 'ingest endpoint', null, 'running for 2m 05s', []],
        'its command finished, a helper sent out' => ['working', 'ingest endpoint', 'run the tests', null, []],
        "its command finished, the helper's own open" => ['working', 'ingest endpoint', 'run the tests', null, []],
        "its command open, the helper's newer" => ['working', 'ingest endpoint', 'run the tests', null, []],
        'its command open, a helper sent out beside it' => ['working', 'ingest endpoint', 'run the tests', null, []],
        'its command finished, an older one open' => ['working', 'ingest endpoint', 'run the tests', null, []],
        'thinking' => ['thinking', 'ingest endpoint', null, 'last activity 1m 10s ago', []],
        'finished, never active' => ['finished', 'ingest endpoint', null, 'no activity yet', []],
        'unsure' => ['unsure', 'ingest endpoint', 'no reason was given', null, []],
        'unsure, a known reason' => ['unsure', 'ingest endpoint', 'the last turn ended with calls aborted', null, []],
        'catching up' => ['catching up', 'ingest endpoint', 'catching up on older reports', null, []],
        'gone quiet, holding a card' => ['gone quiet', 'ingest endpoint', null, 'not heard from for 2h 06m', []],
        'never reported' => ['has not reported yet', 'No task reported', null, null, []],
        'away' => ['away', 'ingest endpoint', null, 'not heard from for 2h 06m', []],
        'reporting off' => ['reporting off', 'ingest endpoint', 'its reporter is switched off — the agent may still be working', null, []],
        'a state the page does not know' => ['unrecognised', 'ingest endpoint', null, null, []],
        'working, the page lost it' => ["can't confirm", 'ingest endpoint', 'this page could not re-read this agent', null, []],
        'a broken set-up' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago', ['⚑ set-up problem']],
        'every kind of badge' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago',
            ['⚑ set-up problem', '⚑ running behind', '⚑ update needed', '⚠ +2']],
        'context nearly full' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago', ['⚑ context 91 % full']],
        'context under the threshold' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago', []],
        'a long call' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago', ['⚑ a call running 10m']],
        'a call just under long' => ['working', 'ingest endpoint', null, 'last activity 1m 10s ago', []],
    ];

    /** Each list's header, its seats in order, and the headings it is grouped under. */
    private const LISTS = [
        'asking, then stuck, then desk order' => ['4 need a person · 7 on this floor', ['ask-b', 'ask-a', 'stuck-b', 'stuck-a', 'quiet', 'works', 'done'],
            [['Needs a person', ['ask-b', 'ask-a', 'stuck-b', 'stuck-a']], ['Working', ['works']], ['Resting', ['done']], ['Away', ['quiet']]]],
        'the same agents, no layout' => ['4 need a person · 7 in the building', ['ask-b', 'ask-a', 'stuck-b', 'stuck-a', 'quiet', 'works', 'done'], null],
        'not current' => ['7 on this floor', ['ask-b', 'ask-a', 'stuck-b', 'stuck-a', 'quiet', 'works', 'done'], null],
        'one asking' => ['1 needs a person · 2 on this floor', ['ask-a', 'works'], null],
        'the asking agent lost' => ['2 on this floor', ['ask-a', 'works'], [['Working', ['works']], ['Away', ['ask-a']]]],
        'nobody asking' => ['1 on this floor', ['works'], null],
        'asking at one moment' => ['2 need a person · 2 on this floor', ['ask-a', 'ask-z'], null],
    ];

    private const DOCKS = [
        '1400 x 1000' => 'under', '1440 x 900' => 'strip', '1280 x 800' => 'strip', '1366 x 657' => 'beside', '600 wide' => 'under', '699 wide, and short' => 'under', '700 wide, and short' => 'strip',
    ];

    /** Whether the camera came back itself, whether its zoom changed, where the rect's middle went, whether a later render keeps it, and the fit once uncovered. */
    private const MOVES = [
        'in view already' => ['same' => true, 'zoomed' => false, 'centre' => [133, 287], 'held' => true, 'back' => true],
        'behind the card on the right, zoomed in' => ['same' => false, 'zoomed' => false, 'centre' => [480, 364], 'held' => true, 'back' => false],
        'behind the card on the right' => ['same' => false, 'zoomed' => false, 'centre' => [855, 589], 'held' => true, 'back' => true],
        'behind the card at the foot' => ['same' => false, 'zoomed' => false, 'centre' => [667, 255], 'held' => true, 'back' => true],
        'a drawing that shrank under the card' => ['same' => false, 'zoomed' => false, 'centre' => [855, 589], 'held' => true, 'back' => true],
        'a drawing that shrank, moved by the viewer' => ['same' => false, 'zoomed' => false, 'centre' => [855, 589], 'held' => true, 'back' => false],
    ];

    public function test_every_card_list_dock_and_move_is_the_one_the_document_gives(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $roster = 'roster.js';
        $need = '../wire/needs-person.js';
        $camera = '../wire/camera.js';

        return [
            'the state read before whether the seat is held' => [['state-words.js', "    if (!confirmed) {\n        return GLANCE_UNCONFIRMED;\n    }\n\n", ''], 'working, the page lost it'],
            'the task read off the bubble' => [[$roster, 'taskFacts(seat.task)?.title ?? NO_TASK', "(seat.render_state === 'stale' ? null : taskFacts(seat.task)?.title) ?? NO_TASK"], 'gone quiet, holding a card'],
            'a wrong word for a reporter switched off' => [['state-words.js', "disabled: 'reporting off'", "disabled: 'paused'"], 'reporting off'],
            'away for an agent never heard from' => [['state-words.js', "seat.render_state === 'offline' && (seat.delivery?.last_receipt_at ?? null) === null", 'false'], 'never reported'],
            'a set-up problem only counted' => [['state-words.js', "    config_invalid: 'set-up problem',\n", ''], 'a broken set-up'],
            'a long call read off the newest call' => [['../lobby/lobby-model.js', 'wireMs(seat.longest_open_call?.started_received_at)', 'wireMs(seat.action?.started_received_at)'], 'a long call'],
            'context flagged at any level' => [['../lobby/lobby-model.js', '&& seat.context.used_pct >= CONTEXT_ATTENTION_PCT', ''], 'context under the threshold'],
            'a badge counted that is named' => [[$roster, 'badges.length - named.length', 'badges.length'], 'every kind of badge'],
            'thinking not told from working' => [['desk-poses.js', "seat.render_state === 'working' && seat.open_calls === 0", 'false'], 'thinking'],
            'an open call with no words given none for its time' => [[$roster, '`running for ${age}`', 'age'], 'working, a call open and no step'],
            "a finished command timed by another of the agent's own" => [['work-act.js', 'step.open === true && ', ''], 'its command finished, an older one open'],
            "a helper's command timed as the agent's own" => [['work-act.js', ' && !isHelperCall(seat.action)', ''], "its command open, the helper's newer"],
            'a dispatch timed as the command beside it' => [['work-act.js', ' && seat.action?.tool_name === step.tool_name', ''], 'its command open, a helper sent out beside it'],
            'stuck before asking' => [[$need, 'return isAsking(a) ? -1 : 1;', 'return isAsking(a) ? 1 : -1;'], 'asking, then stuck, then desk order'],
            'the newest first' => [[$need, 'return sinceA < sinceB ? -1 : 1;', 'return sinceA < sinceB ? 1 : -1;'], 'asking, then stuck, then desk order'],
            'a stall dated by the last thing the agent did' => [[$need, ': seat.stalled_since', ': seat.activity.last_received_at'], 'asking, then stuck, then desk order'],
            'a tie left to the desk order' => [[$need, 'return keyOf(a) < keyOf(b) ? -1 : 1;', 'return 0;'], 'asking at one moment'],
            'a count over a floor that is not current' => [[$roster, 'countShown(picture) && ', ''], 'not current'],
            'an agent the page lost counted' => [[$need, 'confirmed === true && ', ''], 'the asking agent lost'],
            'the strip measured as tall as the dock' => [[$roster, "dock: 'strip', w: 0, h: 64", "dock: 'strip', w: 0, h: 148"], '1440 x 900'],
            'the narrow bound moved' => [[$roster, 'NARROW_PX = 700', 'NARROW_PX = 701'], '700 wide, and short'],
            'no narrow bound' => [[$roster, 'box.w < NARROW_PX', 'false'], '699 wide, and short'],
            'the camera moved for a desk in view' => [[$camera, 'if (within(seen, rect)) {', 'if (false) {'], 'in view already'],
            'the inset forgotten' => [[$camera, '(camera.surface.width - right) / camera.zoom', 'camera.surface.width / camera.zoom'], 'behind the card on the right'],
            'a later render pulling the desk back' => [[$camera, "        inset: { right, bottom, refit: camera.fitted || camera.inset?.refit === true },\n", ''], 'behind the card on the right'],
            'the foot forgotten' => [[$camera, 'Math.max(a, c + covered / camera.zoom)', 'Math.max(a, c + (length === b.h ? 0 : covered) / camera.zoom)'], 'behind the card at the foot'],
            'the fit before the card forgotten' => [[$camera, 'inset.refit || ', ''], 'a drawing that shrank under the card'],
            'the viewer\'s own move thrown away' => [[$camera, 'refit: false', 'refit: true'], 'a drawing that shrank, moved by the viewer'],
        ];
    }

    /** @return array<string, string> what each case that is not as expected says instead */
    private function defects(?string $floorDir = null): array
    {
        $said = $this->probe(['lists' => $this->lists(), 'docks' => $this->docks(), 'moves' => $this->moves()], $floorDir, __DIR__.'/roster-probe.mjs');
        $cards = array_map(static function (array $list): array {
            $row = $list['rows'][0];

            return [$row['chip'], $row['task'], $row['doing'], $row['age'], $row['flags']];
        }, array_intersect_key($said['lists'], self::CARDS));
        $lists = array_map(static fn (array $list): array => [$list['header'], array_column($list['rows'], 'seat_id'), $list['groups']],
            array_intersect_key($said['lists'], self::LISTS));
        $defects = [];

        foreach ([[self::CARDS, $cards], [self::LISTS, $lists], [self::DOCKS, $said['docks']], [self::MOVES, $said['moves']]] as [$expected, $got]) {
            $this->assertSame(array_keys($expected), array_keys($got));

            foreach ($expected as $name => $answer) {
                if (is_array($answer) && array_key_exists(2, $answer) && $answer[2] === null && isset(self::LISTS[$name])) {
                    $answer[2] = $got[$name][2];
                }

                if ($got[$name] !== $answer) {
                    $defects[$name] = (string) json_encode($got[$name], JSON_UNESCAPED_UNICODE);
                }
            }
        }

        return $defects;
    }

    /** @return array<string, array<string, mixed>> */
    private function lists(): array
    {
        $one = fn (array $members, array $lost = []): array => $this->listed([$this->seat('one', $members)], $lost);
        $working = ['render_state' => 'working', 'open_turn' => true];
        $call = static fn (string $since): array => ['call_id' => 'c-1', 'tool_name' => 'Bash', 'started_received_at' => $since];
        $running = $working + ['open_calls' => 1, 'action' => $call('2026-08-23T14:39:05.000Z') + ['descriptor' => 'Bash: composer test']];
        $step = ['tool_name' => 'Bash', 'verb' => null, 'purpose' => 'run the tests', 'file' => null, 'asked' => false, 'open' => true, 'turn_open' => true];
        $finished = ['open' => false] + $step;
        $calling = static fn (array $members): array => ['action' => $members + $running['action']] + $running;
        $silent = ['delivery' => ['last_receipt_at' => '2026-08-23T12:35:10.000Z']];
        $context = static fn (float $pct): array => ['context' => ['used_pct' => $pct, 'used_tokens' => null, 'total_tokens' => null, 'source' => 'harness', 'sampled_at' => self::NOW]];
        $floor = [
            $this->seat('quiet', ['render_state' => 'stale', 'activity_state' => 'blocked']),
            $this->seat('stuck-a', ['render_state' => 'stalled', 'stalled_since' => '2026-08-23T14:20:00.000Z', 'activity' => ['last_received_at' => '2026-08-23T14:25:00.000Z']]),
            $this->seat('works', $working),
            $this->seat('ask-a', ['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:33:00.000Z']),
            $this->seat('done', ['render_state' => 'idle']),
            $this->seat('stuck-b', ['render_state' => 'stalled', 'stalled_since' => '2026-08-23T14:10:00.000Z', 'activity' => ['last_received_at' => '2026-08-23T14:40:00.000Z']]),
            $this->seat('ask-b', ['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:00.000Z']),
        ];
        $ask = [$this->seat('ask-a', ['render_state' => 'blocked', 'blocked_since' => self::NOW]), $this->seat('works', $working)];

        return [
            'asking' => $one(['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:00.000Z']),
            'stuck on a known error' => $one(['render_state' => 'stalled', 'api_error_type' => 'rate_limit']),
            'stuck on an unknown error' => $one(['render_state' => 'stalled', 'api_error_type' => 'overheated']),
            'working, a call open' => $one($running + ['step' => $step]),
            'working, a call open and no step' => $one($running),
            'its command finished, a helper sent out' => $one($calling(['tool_name' => 'Agent']) + ['step' => $finished]),
            "its command finished, the helper's own open" => $one($calling(['agent_scope' => 'subagent', 'parent_call_id' => 'c-0']) + ['step' => $finished]),
            "its command open, the helper's newer" => $one($calling(['agent_scope' => 'subagent', 'parent_call_id' => 'c-0']) + ['step' => $step]),
            'its command open, a helper sent out beside it' => $one($calling(['tool_name' => 'Agent']) + ['step' => $step]),
            'its command finished, an older one open' => $one($running + ['step' => $finished]),
            'thinking' => $one($working),
            'finished, never active' => $one(['render_state' => 'idle', 'activity' => ['last_received_at' => null]]),
            'unsure' => $one(['render_state' => 'unknown']),
            'unsure, a known reason' => $one(['render_state' => 'unknown', 'unknown_reason' => 'turn_aborted_calls']),
            'catching up' => $one(['render_state' => 'catching_up']),
            'gone quiet, holding a card' => $one(['render_state' => 'stale'] + $silent),
            'never reported' => $one(['render_state' => 'offline', 'task' => null, 'delivery' => ['last_receipt_at' => null]]),
            'away' => $one(['render_state' => 'offline'] + $silent),
            'reporting off' => $one(['render_state' => 'disabled']),
            'a state the page does not know' => $one(['render_state' => 'napping']),
            'working, the page lost it' => $one($working + $context(95.0), ['one']),
            'a broken set-up' => $one(['open_turn' => false, 'badges' => ['config_invalid']] + $working),
            'every kind of badge' => $one(['open_turn' => false, 'badges' => ['lossy', 'update_required', 'fold_lag', 'config_invalid', 'clock_skew']] + $working),
            'context nearly full' => $one(['open_turn' => false] + $working + $context(91.7)),
            'context under the threshold' => $one(['open_turn' => false] + $working + $context(60.0)),
            'a long call' => $one(['open_turn' => false] + $working + ['longest_open_call' => $call('2026-08-23T14:31:10.000Z')]),
            'a call just under long' => $one(['open_turn' => false] + $working + ['longest_open_call' => $call('2026-08-23T14:31:11.000Z')]),
            'asking, then stuck, then desk order' => $this->listed($floor),
            'the same agents, no layout' => ['composed' => false] + $this->listed($floor),
            'not current' => ['picture' => 'not_current'] + $this->listed($floor),
            'one asking' => $this->listed($ask),
            'the asking agent lost' => $this->listed($ask, ['ask-a']),
            'nobody asking' => $this->listed([$ask[1]]),
            'asking at one moment' => $this->listed([['seat_id' => 'ask-z'] + $ask[0], $ask[0]]),
        ];
    }

    /**
     * The lobby fixture's first seat with a quiet working day behind it, and the case's members over that.
     *
     * @param  array<string, mixed>  $members
     * @return array<string, mixed>
     */
    private function seat(string $id, array $members): array
    {
        $fixture = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-lobby.json'), true);
        $held = $fixture['runs']['lobby_plaque']['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'][0];

        return $members + [
            'seat_id' => $id, 'action' => null, 'longest_open_call' => null, 'step' => null, 'open_calls' => 0, 'open_turn' => false,
            'badges' => [], 'context' => null, 'activity' => ['last_received_at' => '2026-08-23T14:40:00.000Z'],
        ] + $held;
    }

    /**
     * @param  list<array<string, mixed>>  $seats
     * @param  list<string>  $lost
     * @return array<string, mixed>
     */
    private function listed(array $seats, array $lost = []): array
    {
        return ['seats' => $seats, 'lost' => $lost, 'now_ms' => strtotime(self::NOW) * 1000, 'picture' => 'live', 'composed' => true];
    }

    /** The windows of `docs/design/FLOOR.md` § 12's dock rows, less the header, the camera row and the hint's row (124 px). */
    private function docks(): array
    {
        $box = static fn (int $w, int $h): array => [['w' => $w, 'h' => $h - 124], self::EXTENT];

        return [
            '1400 x 1000' => $box(1400, 1000), '1440 x 900' => $box(1440, 900), '1280 x 800' => $box(1280, 800), '1366 x 657' => $box(1366, 657), '600 wide' => $box(600, 1000),
            '699 wide, and short' => $box(699, 400), '700 wide, and short' => $box(700, 400),
        ];
    }

    /** @return array<string, array<string, mixed>> a 1,400 × 728 surface, which the floor fits by its width */
    private function moves(): array
    {
        $rect = static fn (int $x, int $y): array => ['x' => $x, 'y' => $y, 'w' => 100, 'h' => 100];
        $case = static fn (array $rect, array $inset, int $steps = 0): array => ['steps' => $steps, 'surface' => ['width' => 1400, 'height' => 728], 'bounds' => self::EXTENT, 'rect' => $rect, 'inset' => $inset];
        $shrunk = ['width' => 1400, 'height' => 560];

        return [
            'in view already' => $case($rect(120, 284), ['right' => 440]),
            'behind the card on the right, zoomed in' => $case($rect(1200, 400), ['right' => 440], 4),
            'behind the card on the right' => $case($rect(1600, 700), ['right' => 440]),
            'behind the card at the foot' => $case($rect(800, 700), ['bottom' => 384]),
            'a drawing that shrank under the card' => ['shrunk' => $shrunk] + $case($rect(1600, 700), ['right' => 440]),
            'a drawing that shrank, moved by the viewer' => ['shrunk' => $shrunk, 'dragged' => 40] + $case($rect(1600, 700), ['right' => 440]),
        ];
    }
}
