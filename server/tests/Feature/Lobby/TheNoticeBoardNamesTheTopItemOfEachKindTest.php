<?php

namespace Tests\Feature\Lobby;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Floor\PlantsBreakTheirOwnCase;
use Tests\TestCase;

/**
 * **The lobby's notice board names the building's top item of each kind, and pins nothing over nothing** —
 * `docs/design/FLOOR.md` § 4.1's notice board and § 5.5's *since 09:12* line: `lobby-model.js`'s `boardNotes()` over
 * `lobby-screen.js`'s `narrated()`, and then the notes as `lobby/main.js` puts them on the page.
 */
class TheNoticeBoardNamesTheTopItemOfEachKindTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheLobbyPage;

    private const NOW = '2026-08-23T14:45:00.000Z';

    /** The notes of each case's board, in order. */
    private const EXPECTED = [
        'a quiet building' => [],
        'one waits and one is stuck' => ['bramble needs you — The Attic, since 14:31 (seat clock)'],
        'the longest wait first' => ['clover needs you — The Greenhouse, since 14:20 (seat clock)'],
        'a wait with no time' => ['bramble needs you — The Attic'],
        'one is stuck' => ['bramble is stuck — The Attic'],
        'a waiting agent the page has lost' => [],
        'no layout held' => ['bramble needs you, since 14:31 (seat clock)'],
        'helpers at work' => ['juniper has 5 helpers at work — The Greenhouse'],
        'a tie of helpers' => ['clover has 2 helpers at work — The Greenhouse'],
        'one helper, and helpers of an idle agent' => [],
        'a helper out for long' => ['moss has had a helper out for 41m — The Greenhouse'],
        'a long command' => ['moss has had one command running for 12m 30s — The Greenhouse'],
        'the older of two calls' => ['clover has had a helper out for 20m — The Greenhouse'],
        'a call under ten minutes' => [],
        'a full context' => ['thistle is at 91.2 % context — The Attic'],
        'a context under the threshold' => [],
        'everything at once' => [
            'bramble needs you — The Attic, since 14:31 (seat clock)', 'juniper has 5 helpers at work — The Greenhouse',
            'moss has had a helper out for 41m — The Greenhouse', 'thistle is at 91.2 % context — The Attic', 'since 09:12: 1 turn finished',
        ],
        'turns, arrivals and a departure' => ['since 09:12: 2 turns finished · 3 agents arrived · 1 left'],
        'a departure alone' => ['since 09:12: 1 agent left'],
        'a call closed long after its turn' => [],
        'a turn that ended on an error' => [],
        'rows that came in no delta' => [],
        'a retirement' => [],
        'a picture that is not current' => ['not live'],
    ];

    public function test_each_board_pins_what_it_has_to_say(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $model = 'lobby-model.js';
        $set = '../wire/animation-set.js';

        return [
            'a note pinned over nothing' => [[$model, '        if (seat !== null) {', "        if (seat === null) {\n            notes.push({ note, text: 'all quiet' });\n        } else {"], 'a quiet building'],
            'a count pinned over nothing' => [[$model, 'return parts.length === 0 ? null : `since', 'return `since'], 'a quiet building'],
            'an ordinary command worded as a helper' => [[$model, "DISPATCH_TOOLS.includes(call.tool_name) ? 'a helper out' : 'one command running'", "'a helper out'"], 'a long command'],
            'a dispatch worded as a command' => [[$model, "const DISPATCH_TOOLS = ['Agent', 'Task'];", 'const DISPATCH_TOOLS = [];'], 'a helper out for long'],
            'an agent the page has lost' => [[$model, '[...seats].filter(isConfirmed)', '[...seats]'], 'a waiting agent the page has lost'],
            'notes over a picture that is not current' => [[$model, "    return countShown(picture)\n        ? headlines(", "    return true\n        ? headlines("], 'a picture that is not current'],
            'one helper made a note' => [[$model, 'BUSY_HELPERS = 2', 'BUSY_HELPERS = 1'], 'one helper, and helpers of an idle agent'],
            'the least busy desk' => [[$model, 'b.subagents_open - a.subagents_open', 'a.subagents_open - b.subagents_open'], 'helpers at work'],
            'a seat-clock time not said to be one' => [[$model, ' (${SEAT_CLOCK})`', '`'], 'one waits and one is stuck'],
            'a floor claimed with no layout' => [[$model, "return floor === undefined ? '' : `\${DASH}\${floor.name}`;", "return ` — \${floor?.name ?? 'Unassigned'}`;"], 'no layout held'],
            'a count with no time on it' => [[$model, '`since ${hourMinute(clockTime(new Date(sinceMs).toISOString()))}: ${', '`${'], 'a departure alone'],
            'a turn counted off its state alone' => [[$set, "entry.changed.includes('render_state') && entry.changed.includes('activity')", "entry.changed.includes('render_state')"], 'a call closed long after its turn'],
            'a turn counted off a read' => [[$set, "entry.t === 'seat.delta' && entry.outcome === 'applied'", "entry.t !== 'feed.heartbeat' && entry.outcome === 'applied'"], 'rows that came in no delta'],
            'a delta that was not applied' => [[$set, "entry.t === 'seat.delta' && entry.outcome === 'applied'", "entry.t === 'seat.delta'"], 'rows that came in no delta'],
        ];
    }

    /** On the page: the notes of the building it read, then the count of what it saw, then *not live* once it hears nothing. */
    public function test_the_page_pins_the_notes_and_counts_what_it_sees(): void
    {
        $this->assertSame([], $this->pageDefects(null));

        foreach ([
            'notes never painted' => ['main.js', "        renderNoticeBoard(document, el('lobby-notices'), boardNotes(attention, client.seats.values(), composedFloors(frame), frame.narration));\n", ''],
            'a journal never counted' => ['lobby-screen.js', "        this.#narration = narrated(this.#narration, journal);\n", ''],
            'notes left behind' => ['notice-board.js', '    held.slice(notes.length).forEach((item) => item.remove());', ''],
        ] as $what => $edit) {
            $this->assertNotSame([], $this->pageDefects($this->mutatedModules($edit)), "RED ({$what}) did not bite");
        }
    }

    /** A note is written again only when its words change, so nothing is announced or redrawn on a tick that moved no age. */
    public function test_a_note_is_written_once_while_its_words_stand(): void
    {
        $writes = fn (?string $dir): array => $this->page($dir, laterMs: 1000)['says'][1]['notice_writes'];

        $this->assertSame([1, 1], $writes(null));
        $this->assertGreaterThan(1, $writes($this->mutatedModules(['notice-board.js', 'if (item.textContent !== text) {', 'if (true) {']))[0], 'CONTROL: the page painted the note once only');
    }

    /** @return list<string> */
    private function pageDefects(?string $dir): array
    {
        $run = $this->page($dir, laterMs: 60_000);
        $this->assertNull($run['threw']);
        [$first, $later] = $run['says'];
        $defects = [];

        if (count($first['notices']) !== 2 || preg_match('/^aimla-review needs you — .+, since 14:19 \(seat clock\)$/', $first['notices'][0]) !== 1
            || preg_match('/^since \d\d:\d\d: 1 turn finished$/', $first['notices'][1]) !== 1) {
            $defects[] = 'the board says '.json_encode($first['notices'], JSON_UNESCAPED_UNICODE);
        }

        if ($later['notices'] !== ['not live']) {
            $defects[] = 'a minute after the last word from the server the board says '.json_encode($later['notices'], JSON_UNESCAPED_UNICODE);
        }

        return $defects;
    }

    /** The page over `fx-snapshot-4`'s building, one of whose agents then finishes its turn. */
    private function page(?string $dir, int $laterMs): array
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-snapshot-4.json'), true)['runs'];
        $http = array_map(static fn (array $answers): array => $answers[0]['body'], array_intersect_key($run['slots']['http'], ['/api/fleet/snapshot' => 0, '/api/building' => 0]));
        $delta = array_diff_key($run['clean_finish']['messages'][0]['envelope'], ['t' => 0, 'feed_version' => 0]);

        return $this->start(self::SURFACES['laptop'], $http, ['deltas' => [$delta], 'later_ms' => $laterMs], $dir);
    }

    /** @return array<string, string> what each case that is not as expected says instead */
    private function defects(?string $dir = null): array
    {
        $boards = array_map($this->board(...), array_keys(self::EXPECTED));
        $answers = array_combine(array_keys(self::EXPECTED), $this->probe(['boards' => $boards], $dir)['boards']);
        $defects = [];

        foreach (self::EXPECTED as $case => $expected) {
            $said = array_column($answers[$case], 'text');

            if ($said !== $expected) {
                $defects[$case] = json_encode($said, JSON_UNESCAPED_UNICODE);
            }
        }

        return $defects;
    }

    /** @return array<string, mixed> a case's board, as `lobby-probe.mjs`'s `boards` takes it */
    private function board(string $case): array
    {
        $bramble = self::seat('bramble', 'attic', ['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:20.000Z']);
        $clover = fn (array $with): array => self::seat('clover', 'greenhouse', $with);
        $moss = fn (string $tool, string $since): array => self::seat('moss', 'greenhouse', ['longest_open_call' => ['tool_name' => $tool, 'started_received_at' => $since]]);
        $thistle = fn (float $pct): array => self::seat('thistle', 'attic', ['context' => ['used_pct' => $pct]]);
        $juniper = self::seat('juniper', 'greenhouse', ['subagents_open' => 5]);
        $stuck = self::seat('bramble', 'attic', ['render_state' => 'stalled']);
        $long = $moss('Agent', '2026-08-23T14:04:00.000Z');

        $finished = self::delta('working', 'idle', ['render_state', 'activity'], 'turn.end');
        $arrived = self::delta('offline', 'working', ['render_state']);
        $left = self::delta('idle', 'offline', ['render_state']);

        $seats = match ($case) {
            'one waits and one is stuck' => [self::seat('aster', 'attic', ['render_state' => 'stalled']), $bramble],
            'the longest wait first' => [$bramble, $clover(['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:20:00.000Z'])],
            'a wait with no time' => [['blocked_since' => null] + $bramble],
            'one is stuck' => [$stuck],
            'a waiting agent the page has lost', 'no layout held', 'a picture that is not current' => [$bramble],
            'helpers at work' => [$clover(['subagents_open' => 2]), $juniper],
            'a tie of helpers' => [['subagents_open' => 2] + $juniper, $clover(['subagents_open' => 2])],
            'one helper, and helpers of an idle agent' => [['subagents_open' => 1] + $juniper, $clover(['render_state' => 'idle', 'subagents_open' => 4])],
            'a helper out for long' => [$long],
            'a long command' => [$moss('Bash', '2026-08-23T14:32:30.000Z')],
            'the older of two calls' => [$moss('Bash', '2026-08-23T14:33:00.000Z'), $clover(['longest_open_call' => ['tool_name' => 'Task', 'started_received_at' => '2026-08-23T14:25:00.000Z']])],
            'a call under ten minutes' => [$moss('Agent', '2026-08-23T14:35:01.000Z')],
            'a full context' => [self::seat('aster', 'attic', ['context' => ['used_pct' => 84.0]]), $thistle(91.2)],
            'a context under the threshold' => [$thistle(79.9)],
            'everything at once' => [$bramble, $juniper, $long, $thistle(91.2)],
            default => [$clover([])],
        };

        return [
            'picture' => $case === 'a picture that is not current' ? 'not_current' : 'live',
            'now_ms' => strtotime(self::NOW) * 1000,
            'since_ms' => strtotime('2026-08-23T09:12:40.000Z') * 1000,
            'unconfirmed' => $case === 'a waiting agent the page has lost' ? ['bramble'] : [],
            'floors' => $case === 'no layout held' ? null : [
                ['name' => 'The Attic', 'rooms' => [['install_id' => 'attic']]],
                ['name' => 'The Greenhouse', 'rooms' => [['install_id' => 'greenhouse']]],
            ],
            'seats' => $seats,
            'journal' => match ($case) {
                'everything at once' => [$finished],
                'turns, arrivals and a departure' => [$finished, $arrived, $finished, $arrived, $left, $arrived, ['t' => 'feed.heartbeat', 'outcome' => 'applied']],
                'a departure alone' => [$left],
                'a call closed long after its turn' => [['changed' => ['render_state']] + $finished],
                'a turn that ended on an error' => [self::delta('working', 'stalled', ['render_state', 'activity'], 'turn.end')],
                'rows that came in no delta' => [['t' => 'snapshot'] + $finished, ['t' => 'seat.fetch'] + $arrived, ['outcome' => 'buffered'] + $left],
                'a retirement' => [self::delta('working', 'retired', ['render_state'])],
                default => [],
            },
        ];
    }

    /** @return array<string, mixed> a `live`, `working` seat with nothing to say, under what a case gives it */
    private static function seat(string $id, string $install, array $with): array
    {
        return $with + [
            'install_id' => $install, 'seat_id' => $id, 'render_state' => 'working', 'link_state' => 'live', 'blocked_since' => null,
            'subagents_open' => 0, 'longest_open_call' => null, 'context' => null, 'activity' => ['last_received_at' => '2026-08-23T14:40:00.000Z'],
        ];
    }

    /** @return array<string, mixed> an applied delta, as the client's journal holds it */
    private static function delta(string $from, string $to, array $changed, ?string $lastKind = null): array
    {
        return ['t' => 'seat.delta', 'outcome' => 'applied', 'changed' => $changed, 'before' => ['render_state' => $from], 'after' => ['render_state' => $to, 'activity' => ['last_kind' => $lastKind]]];
    }
}
