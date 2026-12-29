<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A turn that finishes bursts once** (`docs/design/FLOOR.md` § 6.2 A27, § 11 AT-D3-39): which delivered change fires the
 * row, how long the floor holds it, and what both floors draw of it, over `fx-burst`'s two runs.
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
            'a 3-D burst that hides a label' => ['../floor3d/floor-labels.js', '!DRAWINGS.includes(held.get(id).kind) &&', "held.get(id).kind !== 'prop' &&"],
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

    /** @return list<string> every way the floor's own burst departs from § 12's length and the desk it stands over */
    private function lifeDefects(array $result, bool $still): array
    {
        $this->assertSame(1, preg_match('/^\| \*\*Finish burst\*\* \| \*\*(\d+)\*\* loop frames/m', $this->floorMd(), $m), '§ 12\'s *Finish burst* row is not in the form this test reads');

        $frames = (int) $m[1];
        $end = self::ENDED_AT + $frames * 250;
        $defects = [];
        $drawn = 0;
        $ended = false;

        foreach ($result['floor_renders'] as $render) {
            $scene = $render['frame']['scene'] ?? null;
            $bursts = array_values(array_filter($scene['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === 'A27'));
            $due = $render['at'] > self::ENDED_AT && $render['at'] < $end ? 1 : 0;
            $ended = $ended || $render['at'] === $end;

            // The instant the delta lands holds the frame before it as well as its own.
            if ($render['at'] !== self::ENDED_AT && count($bursts) !== $due) {
                $defects[] = "at {$render['at']} ms ".count($bursts)." bursts are drawn, not {$due}";
            }

            foreach ($bursts as $fx) {
                $drawn++;
                $desk = $this->deskOf($scene, 'aimla-impl-1')['box'];

                if ([$fx['frames'], $fx['still_frames']] !== ($still ? [0, $frames] : [$frames, 0])) {
                    $defects[] = "at {$render['at']} ms the burst moves for {$fx['frames']} frames and stands for {$fx['still_frames']}";
                }

                if ($fx['at']['x'] < $desk['x'] || $fx['at']['x'] > $desk['x'] + $desk['w'] || $fx['at']['y'] < $desk['y'] || $fx['at']['y'] > $desk['y'] + $desk['h']) {
                    $defects[] = 'the burst is not over its desk: '.json_encode([$fx['at'], $desk]);
                }
            }
        }

        if ($drawn < 2 || ! $ended) {
            $defects[] = "{$drawn} frames drew the burst, and ".($ended ? 'one' : 'none')." repainted the floor at its end, {$end} ms";
        }

        return $defects;
    }

    /** @return list<string> every way either floor's drawing of the run's burst departs from the row */
    private function drawingDefects(array $result, bool $still, ?string $dir = null): array
    {
        $scenes = [];

        foreach ($result['floor_renders'] as $render) {
            if (($render['frame']['scene'] ?? null) !== null && $render['at'] >= self::ENDED_AT && $render['at'] <= 3500) {
                $scenes[] = ['at' => $render['at'], 'scene' => $render['frame']['scene']];
            }
        }

        $read = $this->probe(['scenes' => $scenes], $dir, self::PROBE);
        $defects = [];
        $nodes = [];
        $shown = 0;

        foreach ($scenes as $i => ['at' => $at, 'scene' => $scene]) {
            $due = count(array_filter($scene['effects'], static fn (array $e): bool => $e['animation_id'] === 'A27'));
            $shown += $due;

            foreach (['2-D' => $read['two_d'][$i], '3-D' => $read['three_d'][$i]['bursts']] as $floor => $bursts) {
                if (count($bursts) !== $due) {
                    $defects[] = "at {$at} ms the {$floor} floor draws ".count($bursts)." bursts, not {$due}";
                }

                foreach ($bursts as $b) {
                    if ([$b['class'], $b['stars'], $b['pieces'] > 0] !== ($still ? ['finish-burst', 1, false] : ['finish-burst moving', 1, true])) {
                        $defects[] = "at {$at} ms the {$floor} burst is `{$b['class']}`, {$b['stars']} stars and {$b['pieces']} pieces";
                    }
                }
            }

            foreach ($read['two_d'][$i] as $b) {
                if ($b['from'] !== [$still ? null : $b['began']]) {
                    $defects[] = "at {$at} ms the 2-D burst plays from ".json_encode($b['from']).", not from its start, {$b['began']} ms";
                }
            }

            if ($read['three_d'][$i]['kept'] !== ['name']) {
                $defects[] = "at {$at} ms the overlap cull keeps ".json_encode($read['three_d'][$i]['kept']).' where it keeps a name';
            }

            foreach ($read['three_d'][$i]['bursts'] as $b) {
                $nodes[] = $b['node'];

                if ($b['hidden'] !== 'true' || $b['desk'] !== 'aimla-impl-1') {
                    $defects[] = "at {$at} ms the 3-D burst over {$b['desk']} is in the accessibility tree, or over another desk";
                }

                if ($b['culled']) {
                    $defects[] = "at {$at} ms the overlap cull took the 3-D burst";
                }
            }
        }

        $this->assertGreaterThan(1, $shown, 'fewer than two scenes drew the burst — its repaint was not read');

        if (count(array_unique($nodes)) !== 1) {
            $defects[] = 'the 3-D burst is '.count(array_unique($nodes)).' elements over its life, not one';
        }

        return $defects;
    }
}
