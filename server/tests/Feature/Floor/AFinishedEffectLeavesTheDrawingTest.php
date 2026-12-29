<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A finished effect leaves the drawing by the next second, however late the browser runs its end timer** — `FLOOR.md`
 * § 6.2's walk note item 4. The screen is run with the page's 1 s tick over it and every end timer later than that tick,
 * the order a busy tab gives, so the tick meets a refresh that is due and not yet painted. The screen is one for both
 * renderers, so its paints are the 2-D floor's and the 3-D floor's alike.
 *
 * ⚠ WHAT THIS DOES NOT SEE: what a renderer draws from a paint — the 3-D floor's singing bird is read in a browser by the
 * `birds` row of `tools/design/floor3d.browser.mjs`.
 */
class AFinishedEffectLeavesTheDrawingTest extends TestCase
{
    use DrivesTheScene;

    /** Every end timer later than the tick that follows its instant. */
    private const LATE = ['floor_tick' => true, 'walk_end_late_ms' => 1100];

    /** A walk in from the elevator, and a coordination round's birds and ring. */
    private const RUNS = ['return-from-stale' => ['A1'], 'coord' => ['A19', 'A20']];

    public function test_no_finished_effect_is_still_drawn_after_a_tick(): void
    {
        foreach (self::RUNS as $run => $rows) {
            $result = $this->floorRun($run, null, self::LATE);
            $ended = [];
            $stale = [];

            foreach ($this->ticks($result) as $tick) {
                foreach ($this->drawnAt($result, $tick) as [$id, $end]) {
                    if ($end <= $tick) {
                        $stale[] = "{$run}: {$id} ended at {$end} ms and is still drawn at {$tick} ms";
                    }
                }
            }

            foreach ($result['floor_renders'] as $r) {
                foreach ($this->effects($r) as [$id, $end]) {
                    if ($end <= $this->lastTick($result)) {
                        $ended[] = $id;
                    }
                }
            }

            $this->assertSame([], array_values(array_unique($stale)));
            $this->assertSame([], array_values(array_diff($rows, $ended)), "{$run}: a row named here was not drawn to its end");
        }
    }

    public function test_a_break_is_drawn_setting_out_by_the_next_tick(): void
    {
        $starts = fn (array $result): array => array_values(array_unique(array_merge(...array_map(
            static fn (array $r): array => array_map(static fn (array $e): int => $r['at'], array_filter($r['frame']['scene']['effects'] ?? [],
                static fn (array $e): bool => $e['animation_id'] === 'A25' && $e['frames'] > 0)), $result['floor_renders']))));
        $onTime = $starts($this->floorRun('busy-trip'));
        $late = $starts($this->floorRun('busy-trip', null, self::LATE));

        $this->assertNotSame([], $onTime, 'busy-trip draws no snack trip');
        $this->assertNotSame([], $late, 'the trip is never drawn with a late timer');
        $this->assertLessThanOrEqual($onTime[0] + 1000, $late[0]);
    }

    /** A bird that waits for the ledge asks for its last frame when it ends, its wait counted once. */
    public function test_a_waiting_bird_asks_for_no_frame_past_its_end(): void
    {
        $departs = static fn (array $r): bool => array_filter($r['frame']['scene']['effects'] ?? [],
            static fn (array $e): bool => $e['animation_id'] === 'A22' && $e['leg'] === 'departure') !== [];
        $drawn = array_values(array_filter($this->floorRun('coord_portal')['floor_renders'], $departs));

        $this->assertNotSame([], $drawn, 'coord_portal draws no bird going out');

        $out = $this->probe(['scene' => $drawn[0]['frame']['scene']], null, __DIR__.'/transient-end-probe.mjs');

        $this->assertGreaterThan(0, $out['wait_frames'], 'the second bird did not wait, so nothing was read');
        $this->assertSame(0, $out['before'], 'the bird asks for no frame while it is still in flight');
        $this->assertNull($out['after'], 'the bird asks for a frame after it has ended');
    }

    /** @return list<int> the instants the 1 s tick ran at */
    private function ticks(array $result): array
    {
        return array_column(array_filter($result['records'], static fn (array $r): bool => $r['label'] === 'age tick'), 'at');
    }

    private function lastTick(array $result): int
    {
        return max($this->ticks($result));
    }

    /** What the last paint at or before `$at` left on the drawing. @return list<array{0: string, 1: int}> */
    private function drawnAt(array $result, int $at): array
    {
        $paints = array_filter($result['floor_renders'], static fn (array $r): bool => $r['at'] <= $at);

        return $paints === [] ? [] : $this->effects(end($paints));
    }

    /** One paint's effects with frames to run: each one's row and the instant it ends. @return list<array{0: string, 1: int}> */
    private function effects(array $render): array
    {
        $scene = $render['frame']['scene'];
        $moving = array_filter($scene['effects'] ?? [], static fn (array $e): bool => ($e['frames'] ?? 0) > 0);

        // `doors_at` is the paint's instant on the page's clock, which `started_at` is on too.
        return array_values(array_map(static fn (array $e): array => [$e['animation_id'],
            (int) round($render['at'] + $e['started_at'] - $scene['doors_at'] + ($e['span_frames'] ?? $e['frames']) * $e['frame_interval_ms'])], $moving));
    }
}
