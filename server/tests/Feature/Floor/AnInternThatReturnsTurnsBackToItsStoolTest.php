<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * AT-D3-45 — a helper's stool is kept while it walks out, a helper is drawn by what changed for it in a render, and one that
 * returns while it is leaving turns back to the stool it left (`docs/design/FLOOR.md § 11`): § 6.2's *Interns ride the
 * elevator too* block, items 13, 16, 17, 19 and 20, over `fx-helper-returns`.
 *
 * ⛔ WHAT THESE TESTS HOLD is what a person at the floor would report: a helper that vanishes, jumps, is drawn twice, sits at
 * another stool than the one it left, or whose laptop snaps. Each is read off the scene every render and every paint-only
 * refresh drew, a walker placed by its own legs (`ChecksTheElevatorQueue::queuedAt()`).
 */
class AnInternThatReturnsTurnsBackToItsStoolTest extends TestCase
{
    use ChecksTheCommittedPast;
    use ChecksTheElevatorQueue;
    use DrivesTheScene;
    use ReadsTheDrawnScenes;

    /**
     * Each run: the stool every helper of the desk sits at once the run has ended, by the last two characters of its
     * `call_id`; and every jump, by the run's own delta it lands on (counted from the first), of a helper the floor puts
     * on a stool, or takes off one, with no walk — item 20's named cases.
     *
     * @return array<string, array{0: string, 1: array<string, int>, 2?: list<array{0: int, 1: string}>}>
     */
    public static function runs(): array
    {
        $eight = ['00' => 0, '01' => 1, '02' => 2, '03' => 3, '04' => 4, '05' => 5, '06' => 6, '07' => 7];

        return [
            'its laptop still fading' => ['back-while-fading', ['00' => 0]],
            'the same, and gone again' => ['back-while-fading-then-gone', []],
            'waiting its turn at the plates beside its stool' => ['back-while-in-line', ['01' => 1]],
            'walking, two let go together and the second back first' => ['back-mid-floor', ['00' => 0, '01' => 1]],
            'two leave and neither returns' => ['pair-leaves', []],
            'waiting at the elevator' => ['back-at-the-elevator', ['00' => 0]],
            'in the open cab' => ['back-in-the-open-cab', ['00' => 0]],
            'in the closing cab' => ['back-in-the-closing-cab', ['00' => 0]],
            'lost and back in one render' => ['back-in-one-render', ['01' => 1]],
            'the same on a snack trip' => ['back-in-one-render-on-a-trip', ['5T' => 1]],
            'a reconnect that holds it' => ['resync-with-it', ['00' => 0], [[1, '00 jumped']]],
            'a reconnect that does not' => ['resync-without-it', ['00' => 0, '01' => 1]],
            'back, and gone from the reconnect behind it' => ['resync-behind-its-return', []],
            'back and gone in one render, walking' => ['back-and-gone-mid-floor', ['01' => 1]],
            'back and gone in one render, at the elevator' => ['back-and-gone-at-the-elevator', ['01' => 1]],
            'back and gone in one render, after its ride' => ['back-and-gone-after-the-ride', []],
            'lost, back and lost in one render' => ['gone-back-and-gone', []],
            'turned back, then lost' => ['back-then-gone', []],
            'newcomers while the stool is kept and after' => ['newcomers', ['03' => 0, '01' => 1, '02' => 2]],
            'its stool taken at a full table' => ['full-table', array_diff_key(['08' => 3, '03' => 5] + $eight, ['05' => 5]), [[3, '03 jumped']]],
            'back as one of nine' => ['nine-out', array_diff_key(['08' => 3, '03' => 0] + $eight, ['00' => 0]), [[2, '03 jumped'], [2, '00 vanished']]],
        ];
    }

    /** @var array<string, array<string, mixed>> each run's replay */
    private static array $replayed = [];

    public static function tearDownAfterClass(): void
    {
        self::$replayed = [];

        parent::tearDownAfterClass();
    }

    private function replayed(string $run): array
    {
        return self::$replayed[$run] ??= $this->floorRun($run);
    }

    // ── every return ─────────────────────────────────────────────────────────────────────────

    #[DataProvider('runs')]
    public function test_each_helper_is_drawn_once_moves_without_a_jump_and_ends_at_the_stool_it_left(string $run, array $stools, array $jumps = []): void
    {
        $drawn = $this->drawn($this->replayed($run));
        $deltas = array_values(array_filter($this->fixture($run)['messages'], static fn (array $m): bool => $m['envelope']['t'] === 'seat.delta'));

        $this->assertSame(array_map(static fn (array $j): string => "{$deltas[$j[0]]['at_ms']} {$j[1]}", $jumps), $this->placeDefects($drawn));
        $this->assertSame([], $this->leafDefects($drawn), 'the elevator\'s leaves jump');
        $this->assertSame([], $this->elevatorDefects($drawn)[0], 'the walkers at the elevator do not keep their places');

        $this->assertEquals($stools, $this->stoolsIn(end($drawn)['frame']));
    }

    /**
     * Every instant a helper is drawn twice, moves more than a pixel and a half between two frames, vanishes from anywhere
     * but behind the cab's shut leaves, appears anywhere but in the cab, or steps out of the cab through leaves that are not
     * fully open: `<at> <helper> <what>`.
     *
     * @return list<string>
     */
    private function placeDefects(array $drawn): array
    {
        $defects = [];
        $before = null;

        foreach ($drawn as $r) {
            $now = $this->helpers($r['frame']);
            $defects = [...$defects, ...$this->drawnDefects($r, $now, $before), ...$this->carriedDefects($r, $now, $before)];
            $before = ['at' => $r['at'], 'frame' => $r['frame'], 'helpers' => $now];
        }

        return $defects;
    }

    /** What is wrong with the helpers one frame draws: one drawn twice, one that appeared outside the cab, one that leaves the cab through leaves not fully open. */
    private function drawnDefects(array $r, array $now, ?array $before): array
    {
        $defects = [];

        foreach ($now as $helper => $drawings) {
            if (count($drawings) > 1) {
                $defects[] = "{$r['at']} {$helper} twice";
            }

            if ($before !== null && ! isset($before['helpers'][$helper]) && $this->standing($drawings[0], 0)['leg'] !== 'cab') {
                $defects[] = "{$r['at']} {$helper} appeared";
            }

            foreach ($this->stepsOut($drawings[0]) as $t) {
                if ($this->leafLevel($r['frame'], $t) < 1.0) {
                    $defects[] = "{$r['at']} {$helper} through the leaves";
                }
            }
        }

        return $defects;
    }

    /** What is wrong with how the frame before carries into this one: a helper that vanished outside a closed cab, jumped, or left the cab through leaves not fully open. */
    private function carriedDefects(array $r, array $now, ?array $before): array
    {
        $defects = [];

        foreach ($before['helpers'] ?? [] as $helper => $drawings) {
            $dt = $r['at'] - $before['at'];
            $was = $this->standing($drawings[0], $dt);

            if (! isset($now[$helper])) {
                if ($was['leg'] !== 'cab' || $this->leafLevel($before['frame'], $dt) > 0.0) {
                    $defects[] = "{$r['at']} {$helper} vanished";
                }

                continue;
            }

            $is = $this->standing($now[$helper][0], 0);

            if (hypot($was['x'] - $is['x'], $was['y'] - $is['y']) > 1.5) {
                $defects[] = "{$r['at']} {$helper} jumped";
            }

            if ($was['leg'] === 'cab' && $is['leg'] === 'walk' && $this->leafLevel($r['frame'], 0) < 1.0) {
                $defects[] = "{$r['at']} {$helper} through the leaves";
            }
        }

        return $defects;
    }

    /** Every drawing of each helper a frame holds, by the last two characters of its `call_id`: its walk or trip, or its stool's foot. */
    private function helpers(array $frame): array
    {
        $helpers = [];

        foreach ($frame['scene']['effects'] as $e) {
            if (isset($e['intern_key'], $e['legs']) && $e['frames'] > 0) {
                $helpers[substr($e['intern_key'], -2)][] = $e;
            }
        }

        foreach ($frame['scene']['desks'] as $desk) {
            foreach ($desk['elements'] as $e) {
                if ($e['kind'] === 'stool' && isset($e['call_id'])) {
                    $helpers[substr($e['call_id'], -2)][] = $frame['scene']['slot_feet'][$desk['key']][$e['index']];
                }
            }
        }

        return $helpers;
    }

    /** @return list<float> the instants, ms on, at which a drawing of `helpers()` ends a cab leg that another leg follows */
    private function stepsOut(array $drawing): array
    {
        $legs = $drawing['legs'] ?? [];
        $out = [];

        foreach (array_slice($legs, 0, -1) as $leg) {
            $t = ($leg['start'] + $leg['frames']) * $drawing['frame_interval_ms'] - $drawing['elapsed_ms'];

            if ($leg['kind'] === 'cab' && $t >= 0) {
                $out[] = $t;
            }
        }

        return $out;
    }

    /** Where a drawing of `helpers()` has the helper `$t` ms on, and the kind of leg it is in (`null` on its stool). */
    private function standing(array $drawing, float $t): array
    {
        if (! isset($drawing['legs'])) {
            return ['leg' => null, ...$drawing];
        }

        $at = $this->queuedAt($drawing, $t);

        return ['leg' => $at['leg']['kind'], 'x' => $at['x'], 'y' => $at['y']];
    }

    /** @return array<string, int> the stool each helper is drawn on in a frame */
    private function stoolsIn(array $frame): array
    {
        $stools = [];

        foreach ($frame['scene']['desks'] as $desk) {
            foreach ($desk['elements'] as $e) {
                if ($e['kind'] === 'stool' && isset($e['call_id'])) {
                    $stools[substr($e['call_id'], -2)] = $e['index'];
                }
            }
        }

        return $stools;
    }

    // ── one drawing for a render's edges ─────────────────────────────────────────────────────

    /** The walk or trip that a render holding a loss and a gain of its helper leaves as it was: run, helper, its delta. */
    public static function untouched(): array
    {
        return [
            'gained and lost, walking out' => ['back-and-gone-mid-floor', '00', 1],
            'gained and lost, waiting at the elevator' => ['back-and-gone-at-the-elevator', '00', 1],
            'lost and gained, on a snack trip' => ['back-in-one-render-on-a-trip', '5T', 1],
            'not in the array a reconnect delivers' => ['resync-without-it', '00', 1],
            'gained, and not in the array a reconnect delivers with it' => ['resync-behind-its-return', '00', 1],
        ];
    }

    #[DataProvider('untouched')]
    public function test_a_render_that_changes_nothing_for_a_helper_leaves_its_walk_as_it_was(string $run, string $helper, int $delta): void
    {
        $deltas = array_values(array_filter($this->fixture($run)['messages'], static fn (array $m): bool => $m['envelope']['t'] === 'seat.delta'));
        $at = $deltas[$delta]['at_ms'];
        $drawn = $this->drawn($this->replayed($run));
        $walk = fn (array $frames): array => array_intersect_key($this->helpers(end($frames)['frame'])[$helper][0], ['legs' => 0, 'started_at' => 0, 'door' => 0]);

        $this->assertEquals($walk(array_filter($drawn, static fn (array $r): bool => $r['at'] < $at)), $walk(array_filter($drawn, static fn (array $r): bool => $r['at'] === $at)));
    }

    /** Every edge is logged, one row a delta, whatever is drawn for them. */
    public function test_every_delta_logs_its_own_row(): void
    {
        foreach (['back-in-one-render' => 2, 'back-and-gone-mid-floor' => 4, 'gone-back-and-gone' => 3, 'back-and-gone-after-the-ride' => 3] as $run => $rows) {
            $this->assertCount($rows, $this->rowsFor($this->replayed($run), 'A10'), $run);
        }
    }

    /** The control: with nothing of the helper on the floor, the elevator opens on it in the cab and closes over it. */
    public function test_a_helper_gained_and_lost_after_its_ride_is_seen_in_the_cab(): void
    {
        $run = $this->fixture('back-and-gone-after-the-ride');
        $at = end($run['messages'])['at_ms'];
        $frame = array_values(array_filter($this->drawn($this->replayed('back-and-gone-after-the-ride')), static fn (array $r): bool => $r['at'] === $at))[0]['frame'];

        $this->assertSame(['cab'], array_column($this->helpers($frame)['00'][0]['legs'] ?? [], 'kind'));
        $this->assertNotSame([], $frame['scene']['doors']);
    }

    // ── a stool is kept, and drawn empty ─────────────────────────────────────────────────────

    public function test_a_newcomer_leaves_the_stool_of_a_helper_walking_out_empty(): void
    {
        $at = array_column($this->fixture('newcomers')['messages'], 'at_ms');
        $kept = array_filter($this->drawn($this->replayed('newcomers')), static fn (array $r): bool => $r['at'] > $at[1] && $r['at'] < $at[2]);
        $stools = array_map(fn (array $r): array => $this->stoolsIn($r['frame']), array_values($kept));

        $this->assertNotSame([], $stools);
        $this->assertEquals([['01' => 1, '02' => 2]], array_values(array_unique($stools, SORT_REGULAR)));
    }

    // ── the laptop ───────────────────────────────────────────────────────────────────────────

    /** The laptop of a helper that never got up comes back from where it had faded to, on both floors, and fades out again from there. */
    public function test_the_laptop_of_a_helper_that_never_got_up_never_snaps(): void
    {
        $drawn = $this->drawn($this->replayed('back-while-fading-then-gone'));
        $at = array_column($this->fixture('back-while-fading-then-gone')['messages'], 'at_ms');
        $frame = static fn (int $t): array => array_values(array_filter($drawn, static fn (array $r): bool => $r['at'] === $t))[0]['frame'];
        [$back, $gone] = [$frame($at[1]), $frame($at[2])];
        $fade = array_values(array_filter($back['scene']['effects'], static fn (array $e): bool => $e['animation_id'] === 'A24' && $e['frames'] > 0))[0] ?? null;
        $out = $this->helpers($gone)['00'][0]['legs'][0];

        $this->assertSame([0.5, 1, 0.75, 0], [$fade['from'] ?? null, $fade['to'] ?? null, $out['laptop_from'] ?? null, $out['laptop_to'] ?? null]);

        foreach ([[$back, 0.5, 1.0], [$gone, 0.75, 0.0]] as [$drawing, $first, $last]) {
            $laptop = $this->probe(['scene' => $drawing['scene']], null, __DIR__.'/intern-stillness-probe.mjs')[0]['laptop'];
            $this->assertEquals([$first, $last], [$laptop[0], end($laptop)], 'on the 3-D floor the laptop '.json_encode($laptop));
        }
    }

    // ── the way back ─────────────────────────────────────────────────────────────────────────

    public function test_a_route_home_is_open_from_every_place_a_walk_out_reaches(): void
    {
        $read = $this->probe(['mode' => 'stool-returns'], null, __DIR__.'/walk-probe.mjs');

        $this->assertSame([], $read['missing']);
        $this->assertGreaterThan($read['stools'] * $read['spots'], $read['starts'], 'the probe crossed fewer cells than it has walks');
    }
}
