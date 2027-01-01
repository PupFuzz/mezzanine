<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * `docs/design/FLOOR.md` § 7.5 and § 5.1: a desk that draws nobody — one the page cannot confirm (§ 2.3 row 5) or a `stale`
 * one — shows no open call as work in progress, and its interns neither type nor leave for a break.
 *
 * The busy agent is `fx-confirm`'s `missing_persistent` seat with a command, a second call and a working helper open. Its
 * scene is drawn in `fx-scene`'s `scene_default` room. An `offline` desk is not among the cases: the server closes every
 * open call of a seat that goes offline, so none reaches the page with one (FLEET-STATE.md § 4.6).
 */
class ADeskThatDrawsNobodyShowsNoLiveWorkTest extends TestCase
{
    use DrivesTheScene;

    private const RUN = 'missing_persistent';

    private const KEY = 'win-1';

    private const COMMAND = 'Bash: composer test';

    /** The holds of the interns: their typing, and the two breaks that take them from their stools. */
    private const INTERN_HOLDS = ['interns_held', 'snack_interns_held', 'restroom_interns_held'];

    /** What the desk's screen reads in the place of the command. */
    private const SCREEN = [
        'unconfirmed' => 'this page could not re-read this agent',
        'stale' => 'not heard from since 14:16 · 7m 20s',
    ];

    /** The control: while the page can confirm it, the same agent's desk shows all of it. */
    public function test_a_confirmed_busy_desk_shows_its_work(): void
    {
        $frames = $this->frames($this->busyRun());
        $first = $frames[0];

        $this->assertFalse($first['desk']['unconfirmed']);
        $this->assertStringContainsString(self::COMMAND, $first['screen']);
        $this->assertSame(2, $first['desk']['open_calls']);
        $this->assertNotNull($first['desk']['action']);

        foreach (self::INTERN_HOLDS as $hold) {
            $this->assertTrue($first['desk'][$hold]['motion'], "{$hold} does not move on a confirmed desk");
        }
    }

    #[DataProvider('emptyDesks')]
    public function test_a_desk_that_draws_nobody_shows_none(string $why): void
    {
        $this->assertSame([], $this->defects($why));
    }

    /** @return array<string, array{string}> */
    public static function emptyDesks(): array
    {
        return ['the page cannot confirm it' => ['unconfirmed'], 'it went stale' => ['stale']];
    }

    /** Each rule dropped from the desk model, and seen on the desk it is for. */
    public function test_each_rule_goes_red_when_it_is_dropped(): void
    {
        foreach ([
            'the interns of an unconfirmed desk' => ['const internsMove = permitted && character;', 'const internsMove = permitted && dark === null;', 'unconfirmed', 'interns_held'],
            'the interns of a stale desk' => ['const internsMove = permitted && character;', 'const internsMove = permitted && !unconfirmed;', 'stale', 'interns_held'],
            'the open call of an unconfirmed desk' => ['const action = character ? (seat.action ?? null) : null;', "const action = state === 'stale' ? null : (seat.action ?? null);", 'unconfirmed', 'screen'],
            'the open call of a stale desk' => ['const action = character ? (seat.action ?? null) : null;', 'const action = unconfirmed ? null : (seat.action ?? null);', 'stale', 'screen'],
            'the count of open calls' => ['open_calls: character && Number.isInteger', 'open_calls: Number.isInteger', 'stale', 'open_calls'],
        ] as $rule => [$anchor, $plant, $why, $caught]) {
            $this->assertArrayHasKey($caught, $this->defects($why, $this->mutatedModules(['../desk/desk-render.js', $anchor, $plant])),
                "{$rule} was let through");
        }
    }

    /**
     * What the last frame of the run still shows as live, by the member that shows it.
     *
     * @return array<string, mixed>
     */
    private function defects(string $why, ?string $dir = null): array
    {
        $frames = $this->frames($this->busyRun($why === 'stale', $dir));
        ['desk' => $desk, 'screen' => $screen] = end($frames);

        $this->assertSame([$why === 'unconfirmed', $why === 'stale' ? 'stale' : 'working', false],
            [$desk['unconfirmed'], $desk['render_state']['value'], $desk['character']], "the run's last desk is not the {$why} one");

        $defects = [];

        foreach (self::INTERN_HOLDS as $hold) {
            $this->assertNotNull($desk[$hold], "{$hold} is held by no intern, so its stillness says nothing");

            if ($desk[$hold]['motion']) {
                $defects[$hold] = $desk[$hold];
            }
        }

        return $defects + array_filter([
            'screen' => $screen === self::SCREEN[$why] ? null : $screen,
            'monitor' => str_contains((string) $desk['monitor']['text'], self::COMMAND) ? $desk['monitor'] : null,
            'action' => $desk['action'],
            'open_calls' => $desk['open_calls'],
        ], static fn (mixed $shown): bool => $shown !== null);
    }

    /**
     * Each frame that drew the agent's desk: its model, and its screen's text.
     *
     * @param  array<string, mixed>  $result
     * @return non-empty-list<array{desk: array<string, mixed>, screen: string}>
     */
    private function frames(array $result): array
    {
        $frames = [];

        foreach ($result['floor_renders'] as ['frame' => $frame]) {
            $desk = $frame['desks']['desks'][self::KEY] ?? null;

            if ($desk === null || ! is_array($frame['scene'] ?? null)) {
                continue;
            }

            $text = $this->elementsOf($this->deskOf($frame['scene'], self::KEY), 'monitor-text');
            $this->assertCount(1, $text, 'the desk draws no screen text, or more than one');
            $frames[] = ['desk' => $desk, 'screen' => $text[0]['text']];
        }

        $this->assertNotSame([], $frames, 'the run never drew the desk in its room');

        return $frames;
    }

    /** @return array<string, mixed> */
    private function busyRun(bool $stale = false, ?string $dir = null): array
    {
        $confirm = json_decode(str_replace('aimla-win', 'aimla', json_encode($this->fixture(self::RUN))), true);
        $room = $this->fixture('scene_default');

        return $this->floorRun(self::RUN, $dir, [
            'http' => $this->busy([...$room['http'], ...$confirm['http']], $stale),
            'messages' => $stale ? [] : $confirm['messages'],
            'floor' => $room['floor'],
        ]);
    }

    /** What a run's `http` serves, the agent of it busy. */
    private function busy(array $node, bool $stale): array
    {
        if (($node['seat_id'] ?? null) === self::KEY && isset($node['render_state'])) {
            $at = '2025-08-23T14:16:00.000Z';
            $node = [...$node,
                'render_state' => $stale ? 'stale' : 'working', 'link_state' => $stale ? 'stale' : 'live', 'activity_state' => 'working',
                'open_calls' => 2, 'open_turn' => true,
                'action' => ['call_id' => '01K3TA4E5F6G7H8J9K0M1N2P3Q', 'tool_name' => 'Bash', 'descriptor' => self::COMMAND, 'started_at' => $at, 'started_received_at' => $at, 'agent_scope' => 'main', 'parent_call_id' => null],
                'subagents' => [['call_id' => '01K3TA4E5F6G7H8J9K0M1N2P3R', 'title' => 'draft the schema', 'subagent_type' => 'coder', 'activity_state' => 'working', 'species' => 'mole', 'started_at' => $at]],
                'subagents_open' => 1,
                'delivery' => [...$node['delivery'], ...($stale ? ['last_receipt_at' => $at, 'no_data_since' => $at] : [])],
            ];
        }

        return array_map(fn (mixed $v): mixed => is_array($v) ? $this->busy($v, $stale) : $v, $node);
    }
}
