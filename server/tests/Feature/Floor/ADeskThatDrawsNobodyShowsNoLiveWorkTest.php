<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * `docs/design/FLOOR.md` § 7.5 and § 5.1: a desk that draws nobody — one the page cannot confirm (§ 2.3 row 5) or a `stale`
 * one — names no open call on its screen as what its agent is doing now, and its interns neither type nor leave for a break.
 *
 * The busy agent is `fx-confirm`'s `missing_persistent` seat with a command and a working helper open. Its
 * scene is drawn in `fx-scene`'s `scene_default` room. An `offline` desk is not among the cases: the server closes every
 * open call of a seat that goes offline, so none reaches the page with one (FLEET-STATE.md § 4.6).
 */
class ADeskThatDrawsNobodyShowsNoLiveWorkTest extends TestCase
{
    use DrivesTheScene;

    private const RUN = 'missing_persistent';

    private const KEY = 'win-1';

    private const READ = '/api/fleet/seats/'.self::KEY;

    private const COMMAND = 'Bash: composer test';

    /** The holds of the interns: their typing, and the two breaks that take them from their stools. */
    private const INTERN_HOLDS = ['interns_held', 'snack_interns_held', 'restroom_interns_held'];

    /** What the desk's screen reads in the place of the command. */
    private const SCREEN = [
        'unconfirmed' => 'this page could not re-read this agent',
        'stale' => 'not heard from since 14:16 · 7m 20s',
    ];

    /** The control: while the page can confirm it, the same agent's desk names the command and its helper moves. */
    public function test_a_confirmed_busy_desk_shows_its_work(): void
    {
        $frames = $this->frames($this->busyRun());
        $first = $frames[0];

        $this->assertFalse($first['desk']['unconfirmed']);
        $this->assertSame(self::COMMAND, $first['screen']);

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

    /**
     * § 11's precedence over the interns' rows, through the page losing the agent and reading it again: each hold is left
     * `unconfirmed` and entered still, then left `confirmed` and entered moving.
     */
    public function test_the_interns_rows_name_why_they_stopped_and_why_they_moved_again(): void
    {
        $result = $this->recoveredRun();
        $frames = $this->frames($result);

        $this->assertSame([false, true], [end($frames)['desk']['unconfirmed'], end($frames)['desk']['interns_held']['motion']],
            'the run does not end with the agent confirmed and its helper moving');

        $rows = array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'held' && $r['seat_id'] === self::KEY);
        $left = array_filter($rows, static fn (array $r): bool => $r['phase'] === 'left');

        $this->assertNotContains(null, array_column($left, 'cause'), 'a row was left with no cause');

        foreach (['A23', 'A25', 'A26'] as $id) {
            $causes = array_column(array_filter($left, static fn (array $r): bool => $r['animation_id'] === $id), 'cause');

            $this->assertSame(1, count(array_keys($causes, 'confirmed', true)), "{$id} was not left once for the recovery: ".json_encode($causes));
            $this->assertContains('unconfirmed', $causes, "{$id} was not left when the page lost the agent");
        }
    }

    /** Each rule dropped from the desk model, and seen on the desk it is for. */
    public function test_each_rule_goes_red_when_it_is_dropped(): void
    {
        foreach ([
            'the interns of an unconfirmed desk' => ['const internsMove = permitted && character;', 'const internsMove = permitted && dark === null;', 'unconfirmed', 'interns_held'],
            'the interns of a stale desk' => ['const internsMove = permitted && character;', 'const internsMove = permitted && !unconfirmed;', 'stale', 'interns_held'],
            'the open call of an unconfirmed desk' => ['label, deskLine, character),', 'label, deskLine, dark === null),', 'unconfirmed', 'screen'],
            'the open call of a stale desk' => ['label, deskLine, character),', 'label, deskLine, !unconfirmed),', 'stale', 'screen'],
        ] as $rule => [$anchor, $plant, $why, $caught]) {
            $this->assertArrayHasKey($caught, $this->defects($why, $this->mutatedModules(['../desk/desk-render.js', $anchor, $plant])),
                "{$rule} was let through");
        }
    }

    /**
     * What the last frame of the run still shows as live: each hold that moves, and the screen's text where it is not the state line.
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

        return $screen === self::SCREEN[$why] ? $defects : [...$defects, 'screen' => $screen];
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
    private function busyRun(bool $stale = false, ?string $dir = null, ?array $reads = null): array
    {
        $run = $this->fixture(self::RUN);
        $run['http'][self::READ] = $reads ?? $run['http'][self::READ];
        $confirm = json_decode(str_replace('aimla-win', 'aimla', json_encode($run)), true);
        $room = $this->fixture('scene_default');

        return $this->floorRun(self::RUN, $dir, [
            'http' => $this->busy([...$room['http'], ...$confirm['http']], $stale),
            'messages' => $stale ? [] : $confirm['messages'],
            'floor' => $room['floor'],
        ]);
    }

    /** The busy run whose third read of the agent answers, `missing_repair`'s answer at a version past every message of the run. */
    private function recoveredRun(): array
    {
        $refused = $this->fixture(self::RUN)['http'][self::READ][0];
        $answers = $this->fixture('missing_repair')['http'][self::READ];
        $answer = end($answers);
        $answer['body']['state_version'] = 1000;

        return $this->busyRun(reads: [$refused, $refused, $answer]);
    }

    /** What a run's `http` serves, the agent of it busy. */
    private function busy(array $node, bool $stale): array
    {
        if (($node['seat_id'] ?? null) === self::KEY && isset($node['render_state'])) {
            $at = '2025-08-23T14:16:00.000Z';
            $node = [...$node,
                'render_state' => $stale ? 'stale' : 'working', 'link_state' => $stale ? 'stale' : 'live', 'activity_state' => 'working',
                'open_calls' => 1, 'open_turn' => true,
                'action' => ['call_id' => '01K3TA4E5F6G7H8J9K0M1N2P3Q', 'tool_name' => 'Bash', 'descriptor' => self::COMMAND, 'started_at' => $at, 'started_received_at' => $at, 'agent_scope' => 'main', 'parent_call_id' => null],
                'subagents' => [['call_id' => '01K3TA4E5F6G7H8J9K0M1N2P3R', 'title' => 'draft the schema', 'subagent_type' => 'coder', 'activity_state' => 'working', 'species' => 'mole', 'started_at' => $at]],
                'subagents_open' => 1,
                'delivery' => [...$node['delivery'], ...($stale ? ['last_receipt_at' => $at, 'no_data_since' => $at] : [])],
            ];
        }

        return array_map(fn (mixed $v): mixed => is_array($v) ? $this->busy($v, $stale) : $v, $node);
    }
}
