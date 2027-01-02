<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\ExpectationFailedException;
use Tests\TestCase;

/**
 * **A turn that finishes bursts once** (`docs/design/FLOOR.md` § 6.2 A27, § 11 AT-D3-39): which delivered change fires the
 * row, how long the floor holds it, and what both floors draw of it, over `fx-burst`'s runs. The same probe's labels carry
 * the 3-D floor's overlap cull, so it also reads § 5.1's rule that the cull keeps every waiting desk's pennant over the words.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ `working → idle` IS NOT A TURN'S END BY ITSELF. The sweeper reaches the same pair when it closes a call left open under a
 * clean `turn.end`, and a late `tool.end` can reach it too, so `turn_ends` carries both beside the one real end.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: that the burst looks like one, plays its steps, or lands clear of the desk's words — those are
 * the stylesheet's and a browser's (`tools/design/floor-ride.browser.mjs` and `floor3d.browser.mjs`, the `burst` rows).
 */
class ATurnThatFinishesBurstsOnceTest extends TestCase
{
    use DrivesTheScene;

    private const RUN = 'turn_ends';

    private const MISSED = 'turn_end_missed';

    private const MOVED = 'turn_end_moved';

    private const RETIRED = 'turn_end_retired';

    private const ELSEWHERE = 'turn_ends_elsewhere';

    private const ENDED_AT = 1000;

    private const PROBE = __DIR__.'/burst-paint-probe.mjs';

    public function test_a_turn_seen_to_end_is_logged_once_and_no_other_way_to_idle_is(): void
    {
        $this->assertSame([], $this->firingDefects());
    }

    public function test_the_burst_is_drawn_over_the_desk_for_its_length_and_then_gone(): void
    {
        $this->assertSame([], $this->lifeDefects($this->floorRun(self::RUN), false));
    }

    public function test_under_reduced_motion_a_still_star_stands_for_the_same_length_and_then_goes(): void
    {
        $this->assertSame([], $this->lifeDefects($this->floorRun(self::RUN, null, ['reduce' => true]), true));
    }

    public function test_both_floors_draw_the_burst_and_a_repaint_carries_it_on(): void
    {
        $this->assertSame([], $this->drawingDefects($this->floorRun(self::RUN), false));
    }

    public function test_both_floors_draw_the_star_alone_under_reduced_motion(): void
    {
        $this->assertSame([], $this->drawingDefects($this->floorRun(self::RUN, null, ['reduce' => true]), true));
    }

    public function test_a_burst_goes_where_its_desk_goes(): void
    {
        $this->assertSame([], $this->movedDefects());
    }

    public function test_a_burst_goes_when_its_desk_goes(): void
    {
        $this->assertSame([], $this->retiredDefects());
    }

    public function test_a_turn_that_ends_on_another_floor_draws_no_burst_here(): void
    {
        $this->assertSame([], $this->elsewhereDefects());
    }

    public function test_the_overlap_cull_keeps_every_waiting_desks_pennant_and_no_words_that_meet_one(): void
    {
        $this->assertSame([], $this->pennantDefects());
    }

    /** ⛔ THE CONTROLS on the pennants: one outside the cull hides no words, and one only first in it hides the next pennant. */
    public function test_the_pennant_check_reds_on_each_defect_planted(): void
    {
        foreach ([
            'a pennant outside the cull' => ["Object.freeze(['pennant', 'name',", "Object.freeze(['name',"],
            'a pennant that is not held' => ["held.get(id).place === 'pennant' }", 'false }'],
        ] as $what => [$anchor, $replacement]) {
            $this->assertNotSame([], $this->pennantDefects($this->mutatedModules(['../floor3d/floor-labels.js', $anchor, $replacement])), "CONTROL ({$what}) did not bite");
        }
    }

    /** ⛔ THE CONTROLS on the desk a burst stands over. */
    public function test_the_desk_checks_red_on_each_defect_planted(): void
    {
        $where = ['../floor/burst.js', 'at: burstPoint(desk, box, character) })', '})'];
        $this->assertNotSame([], $this->movedDefects($this->mutatedModules($where)), 'CONTROL (a burst left at the point it began) did not bite');

        $gone = ['../floor/burst.js', 'desk === undefined ? []', 'desk === undefined ? [fx]'];
        $this->assertNotSame([], $this->retiredDefects($this->mutatedModules($gone)), 'CONTROL (a burst that outlives its desk) did not bite');

        $elsewhere = ['../floor/scene.js', 'if (desk !== undefined) {'."\n                const moving", 'if (true) {'."\n                const moving"];
        $stopped = null;

        // With no desk to ask, the render throws, so the run stops where the page would.
        try {
            $this->elsewhereDefects($this->mutatedModules($elsewhere));
        } catch (ExpectationFailedException $e) {
            $stopped = $e->getMessage();
        }

        $this->assertStringContainsString("reading 'box'", (string) $stopped, 'CONTROL (a seat of another floor asked for its desk here) did not bite');
    }

    /** ⛔ THE CONTROLS on which change fires the row. */
    public function test_the_firing_check_reds_on_each_condition_dropped(): void
    {
        foreach ([
            'the sweeper\'s close' => [" changed.has('activity') &&", ''],
            'a late tool.end' => [" && after.activity?.last_kind === 'turn.end'", ''],
            'an unknown seat gone idle' => ["before.render_state === 'working' && after.render_state === 'idle'\n    && changed", "after.render_state === 'idle'\n    && changed"],
        ] as $what => [$anchor, $replacement]) {
            $this->assertNotSame([], $this->firingDefects($this->mutatedModules(['animation-set.js', $anchor, $replacement])), "CONTROL ({$what} bursting) did not bite");
        }
    }

    /** ⛔ THE CONTROLS on what is drawn, and for how long. */
    public function test_the_drawing_checks_red_on_each_defect_planted(): void
    {
        foreach ([
            'a burst half as long' => ['../floor/burst.js', 'export const FINISH_BURST_FRAMES = 8;', 'export const FINISH_BURST_FRAMES = 4;'],
            'a burst on the floor in front of the desk' => ['../floor/burst.js', 'y: desk.box.y + monitor.y }', 'y: desk.box.y + desk.box.h + 40 }'],
        ] as $what => $edit) {
            $this->assertNotSame([], $this->lifeDefects($this->floorRun(self::RUN, $this->mutatedModules($edit)), false), "CONTROL ({$what}) did not bite");
        }

        $held = $this->mutatedModules(['../floor/scene.js', 'still_frames: moving ? 0 : FINISH_BURST_FRAMES,', 'still_frames: 0,']);
        $this->assertNotSame([], $this->lifeDefects($this->floorRun(self::RUN, $held, ['reduce' => true]), true), 'CONTROL (a still star with no length) did not bite');

        $moving = $this->floorRun(self::RUN);

        foreach ([
            'a burst begun again by a repaint' => ['../floor/burst.js', '${-(fx.elapsed_ms ?? 0)}ms', '0ms'],
            'a burst nothing pins' => ['../floor/painter.js', 'nodes: [g, ...g.children] });', 'nodes: [] });'],
            'a 3-D burst rebuilt at every paint' => ['../floor3d/floor-labels.js', 'label.prop ?? label.effect?.cause ?? null', 'label.prop ?? label.effect?.elapsed_ms ?? null'],
            'a 3-D burst in the accessibility tree' => ['../floor3d/floor-labels.js', "            element.setAttribute('aria-hidden', 'true');\n            shapes(", '            shapes('],
            'a 3-D burst that hides a label' => ['../floor3d/floor-labels.js', 'PRIORITY.includes(held.get(id).place) &&', "held.get(id).kind !== 'prop' &&"],
            'no 3-D burst' => ['../floor/floor-world.js', "scene.effects.filter((e) => e.animation_id === 'A27' &&", "scene.effects.filter((e) => e.animation_id === 'A99' &&"],
        ] as $what => $edit) {
            $this->assertNotSame([], $this->drawingDefects($moving, false, $this->mutatedModules($edit)), "CONTROL ({$what}) did not bite");
        }

        $confetti = $this->mutatedModules(['../floor/burst.js', 'const confetti = !moving ? [] : CONFETTI', 'const confetti = CONFETTI']);
        $this->assertNotSame([], $this->drawingDefects($this->floorRun(self::RUN, null, ['reduce' => true]), true, $confetti), 'CONTROL (a still burst with its confetti) did not bite');
    }

    // ── The checks ─────────────────────────────────────────────────────────────────────────────

    /** @return list<string> every way the log departs from one burst, at `aimla-impl-1`'s turn's end, over both runs */
    private function firingDefects(?string $dir = null): array
    {
        $fired = [];

        foreach ([self::RUN, self::MISSED] as $run) {
            $result = $this->floorRun($run, $dir);

            foreach ($result['animation_log'] as $row) {
                if ($row['animation_id'] === 'A27') {
                    $fired[] = "{$run}: {$row['install_id']}/{$row['seat_id']} v{$row['cause']} {$row['class']}";
                }
            }
        }

        $states = array_column($this->lastFloor($this->floorRun(self::MISSED, $dir))['scene']['desks'], null, 'key');
        $this->assertCount(4, $states, 'the missed run drew other than its four desks — it would show nothing about a turn missed');

        $want = [self::RUN.': aimla/aimla-impl-1 v31108 edge'];

        return $fired === $want ? [] : ['A27 fired at '.json_encode($fired).', not '.json_encode($want)];
    }

    /** @return list<string> every way the burst departs from its desk when that desk moves to another slot inside it */
    private function movedDefects(?string $dir = null): array
    {
        $result = $this->floorRun(self::MOVED, $dir);
        $stood = [];

        foreach ($result['floor_renders'] as $render) {
            foreach ($this->burstsIn($render['frame']['scene'] ?? null) as $ignored) {
                $stood[] = $this->deskOf($render['frame']['scene'], 'aimla-impl-1')['box'];
            }
        }

        $this->assertCount(2, array_unique($stood, SORT_REGULAR), 'the desk did not move inside its burst — the run would show nothing about following it');

        return $this->lifeDefects($result, false);
    }

    /** @return list<string> every way the burst departs from its desk when that desk leaves the floor inside it */
    private function retiredDefects(?string $dir = null): array
    {
        $defects = [];
        $with = 0;
        $without = 0;

        foreach ($this->floorRun(self::RETIRED, $dir)['floor_renders'] as $render) {
            $scene = $render['frame']['scene'] ?? null;

            if ($scene === null || $render['at'] <= self::ENDED_AT || $render['at'] >= self::ENDED_AT + $this->lengthInFrames() * 250) {
                continue;
            }

            $seated = in_array('aimla-impl-1', array_column($scene['desks'], 'key'), true);
            $seated ? $with++ : $without++;
            $bursts = count($this->burstsIn($scene));

            if ($bursts !== (int) $seated) {
                $defects[] = "at {$render['at']} ms {$bursts} bursts are drawn ".($seated ? 'over the desk' : 'where the desk was');
            }
        }

        $this->assertGreaterThan(0, min($with, $without), 'the desk was not drawn both before and after it left, inside the burst');

        return $defects;
    }

    /** @return list<string> every way a turn that ends on another floor shows on this one, beyond its row in the log */
    private function elsewhereDefects(?string $dir = null): array
    {
        $result = $this->floorRun(self::ELSEWHERE, $dir);
        $fired = array_filter($result['animation_log'], static fn (array $r): bool => $r['animation_id'] === 'A27');
        $this->assertSame(['annex-impl-1'], array_values(array_column($fired, 'seat_id')), 'the other floor\'s turn did not end — the run would show nothing');

        $after = array_filter($result['floor_renders'], static fn (array $r): bool => $r['at'] > self::ENDED_AT);
        $scenes = array_filter(array_map(static fn (array $r): ?array => $r['frame']['scene'] ?? null, $after));
        $defects = $scenes === [] ? ['no scene is drawn after the other floor\'s turn ended'] : [];

        foreach ($scenes as $scene) {
            foreach ($this->burstsIn($scene) as $fx) {
                $defects[] = "a burst is drawn for {$fx['seat_id']}";
            }
        }

        return $defects;
    }

    /** @return list<array<string, mixed>> the bursts a scene carries */
    private function burstsIn(?array $scene): array
    {
        return array_values(array_filter($scene['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === 'A27'));
    }

    /** § 12's *Finish burst*, in loop frames. */
    private function lengthInFrames(): int
    {
        $this->assertSame(1, preg_match('/^\| \*\*Finish burst\*\* \| \*\*(\d+)\*\* loop frames/m', $this->floorMd(), $m), '§ 12\'s *Finish burst* row is not in the form this test reads');

        return (int) $m[1];
    }

    /** @return list<string> every way the floor's own burst departs from § 12's length and the desk it stands over */
    private function lifeDefects(array $result, bool $still): array
    {
        $frames = $this->lengthInFrames();
        $end = self::ENDED_AT + $frames * 250;
        $defects = [];
        $drawn = 0;

        foreach ($result['floor_renders'] as $render) {
            $scene = $render['frame']['scene'] ?? null;
            $bursts = $this->burstsIn($scene);
            $drawn += count($bursts);
            $due = $render['at'] > self::ENDED_AT && $render['at'] < $end ? 1 : 0;

            // The instant the delta lands holds the frame before it as well as its own.
            if ($render['at'] !== self::ENDED_AT && count($bursts) !== $due) {
                $defects[] = "at {$render['at']} ms ".count($bursts)." bursts are drawn, not {$due}";
            }

            foreach ($bursts as $fx) {
                $defects = [...$defects, ...$this->effectDefects($fx, $this->deskOf($scene, 'aimla-impl-1')['box'], $still ? [0, $frames] : [$frames, 0])];
            }
        }

        if ($drawn < 2) {
            $defects[] = "{$drawn} frames drew the burst, too few to see it held";
        }

        if (! in_array($end, array_column($result['floor_renders'], 'at'), true)) {
            $defects[] = "nothing repainted the floor at the burst's end, {$end} ms";
        }

        return $defects;
    }

    /**
     * @param  array{int, int}  $lengths  the frames it moves for, and the frames it stands for
     * @return list<string> how one burst effect departs from its form and its desk
     */
    private function effectDefects(array $fx, array $desk, array $lengths): array
    {
        $defects = [];

        if ([$fx['frames'], $fx['still_frames']] !== $lengths) {
            $defects[] = "the burst moves for {$fx['frames']} frames and stands for {$fx['still_frames']}";
        }

        if (! $this->inside($fx['at'] + ['w' => 0, 'h' => 0], $desk)) {
            $defects[] = 'the burst is not over its desk: '.json_encode([$fx['at'], $desk]);
        }

        return $defects;
    }

    /** @return list<string> every way either floor's drawing of the run's burst departs from the row */
    private function drawingDefects(array $result, bool $still, ?string $dir = null): array
    {
        $scenes = $this->scenesRoundTheBurst($result);
        $read = $this->probe(['scenes' => $scenes], $dir, self::PROBE);
        $defects = [];
        $shown = 0;

        foreach ($scenes as $i => ['at' => $at, 'scene' => $scene]) {
            $due = count($this->burstsIn($scene));
            $shown += $due;
            $found = [
                ...$this->formDefects('2-D', $read['two_d'][$i], $due, $still),
                ...$this->formDefects('3-D', $read['three_d'][$i]['bursts'], $due, $still),
                ...$this->startDefects($read['two_d'][$i], $still),
                ...$this->labelDefects($read['three_d'][$i]),
            ];
            $defects = [...$defects, ...array_map(static fn (string $d): string => "at {$at} ms {$d}", $found)];
        }

        $this->assertGreaterThan(1, $shown, 'fewer than two scenes drew the burst — its repaint was not read');

        $elements = count(array_unique(array_column(array_merge(...array_column($read['three_d'], 'bursts')), 'node')));

        return $elements === 1 ? $defects : [...$defects, "the 3-D burst is {$elements} elements over its life, not one"];
    }

    /** @return list<string> every way the cull departs from keeping each pennant, and no words, where they all meet */
    private function pennantDefects(?string $dir = null): array
    {
        $read = $this->probe(['scenes' => $this->scenesRoundTheBurst($this->floorRun(self::RUN))], $dir, self::PROBE)['waiting'];
        $this->assertGreaterThan(1, $read['pennants'] ?? 0, 'fewer than two pennants stood — the run would show nothing about one meeting another');

        return [
            ...($read['culled'] === 0 ? [] : ["the overlap cull hides {$read['culled']} of {$read['pennants']} pennants"]),
            ...($read['kept'] === [] ? [] : ['the overlap cull keeps '.json_encode($read['kept']).' over a pennant']),
        ];
    }

    /** @return list<array{at: int, scene: array<string, mixed>}> the scenes drawn from the turn's end until the burst is long gone */
    private function scenesRoundTheBurst(array $result): array
    {
        $drawn = array_filter($result['floor_renders'], static fn (array $r): bool => isset($r['frame']['scene']) && $r['at'] >= self::ENDED_AT && $r['at'] <= 3500);

        return array_values(array_map(static fn (array $r): array => ['at' => $r['at'], 'scene' => $r['frame']['scene']], $drawn));
    }

    /** @return list<string> how one floor's bursts depart from the `$due` the scene carries, and from their shapes */
    private function formDefects(string $floor, array $bursts, int $due, bool $still): array
    {
        $defects = count($bursts) === $due ? [] : ["the {$floor} floor draws ".count($bursts)." bursts, not {$due}"];
        $form = $still ? ['finish-burst', 1, false] : ['finish-burst moving', 1, true];

        foreach ($bursts as $b) {
            if ([$b['class'], $b['stars'], $b['pieces'] > 0] !== $form) {
                $defects[] = "the {$floor} burst is `{$b['class']}`, {$b['stars']} stars and {$b['pieces']} pieces";
            }
        }

        return $defects;
    }

    /** @return list<string> every 2-D burst that plays from another instant than its start; a still one plays from none */
    private function startDefects(array $bursts, bool $still): array
    {
        $defects = [];

        foreach ($bursts as $b) {
            if ($b['from'] !== [$still ? null : $b['began']]) {
                $defects[] = 'the 2-D burst plays from '.json_encode($b['from']).", not from its start, {$b['began']} ms";
            }
        }

        return $defects;
    }

    /** @return list<string> how a scene's 3-D labels depart from a burst that is a drawing over its desk and hides no words */
    private function labelDefects(array $read): array
    {
        $defects = $read['kept'] === ['name'] ? [] : ['the overlap cull keeps '.json_encode($read['kept']).' where it keeps a name'];

        foreach ($read['bursts'] as $b) {
            $label = ['hidden' => $b['hidden'], 'desk' => $b['desk'], 'culled' => $b['culled']];

            if ($label !== ['hidden' => 'true', 'desk' => 'aimla-impl-1', 'culled' => false]) {
                $defects[] = 'the 3-D burst is '.json_encode($label);
            }
        }

        return $defects;
    }
}
