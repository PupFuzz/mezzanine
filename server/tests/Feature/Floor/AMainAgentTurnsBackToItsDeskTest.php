<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-36 — a main agent that starts working again on its way out turns back to its desk (`docs/design/FLOOR.md § 11`,
 * card#12466): § 6.2's walk note item 6a, over `fx-turn-back`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE TURN-ROUND IS READ OFF WHAT WAS DRAWN: the scene of each render and each paint-only refresh — `frame.scene.effects`
 * (each walk's legs, its `door` and the `door_rest` a turn carries) and the desk's elements — the model the painter draws.
 *
 * ⛔ THE COMMITTED PAST IS READ BETWEEN RENDERS, NEVER FROM THE HOLDER: on every pair of consecutive drawn frames of every
 * run, each seat's walker placed by the earlier frame's legs at the later frame's instant must stand where the later
 * frame's own legs place it (`walkerDefects()`), and the elevator's leaves, read off every walk's spans at their exact
 * elapsed instants, must be as open by the earlier frame as by the later (`leafDefects()`). A turn that starts anywhere but
 * where its walker stands, a walker that vanishes from the floor, and leaves that jump are each a defect there. A run whose end timer re-arms for ever
 * ends its probe with an error, so a floor that stops drawing fails there too.
 */
class AMainAgentTurnsBackToItsDeskTest extends TestCase
{
    use ReadsTheDrawnScenes;
    use ChecksTheCommittedPast;
    use ChecksTheElevatorQueue;
    use DrivesTheFloorScreen;

    private const IMPL_1 = 'aimla-impl-1';

    /** Every run of the fixture, the fixture's own list — so a run added there is read here. */
    private function runs(): array
    {
        return array_keys($this->fixtureFile('fx-turn-back')['runs']);
    }

    // ── reading a run ────────────────────────────────────────────────────────────────────────

    private function keyOf(array $e): string
    {
        return $e['seat_id'];
    }

    /** @return list<array<string, mixed>> the seat walks (A1/A2 effects with frames) a frame draws */
    private function walks(array $frame, ?string $key = null): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], fn (array $e): bool => in_array($e['animation_id'], ['A1', 'A2'], true)
            && ($e['frames'] ?? 0) > 0 && ($key === null || $this->keyOf($e) === $key)));
    }

    private function deskIn(array $frame, string $key): array
    {
        foreach ($frame['scene']['desks'] as $desk) {
            if ($desk['key'] === $key) {
                return $desk;
            }
        }

        $this->fail("the scene draws no desk {$key}");
    }

    /** @return list<string> */
    private function kinds(array $desk): array
    {
        return array_column($desk['elements'], 'kind');
    }

    /** The last frame's instant at which `$key` draws no walk any more — its walk's end. */
    private function settled(array $result, string $key): array
    {
        $drawn = $this->drawn($result);
        $last = end($drawn);

        $this->assertSame([], $this->walks($last['frame'], $key), "the run ends with {$key} still walking — its horizon is too short to see it sit");

        return $last['frame'];
    }

    // ── GREEN — the committed past, and one walk per seat ────────────────────────────────────

    public function test_green_nothing_drawn_moves_between_renders(): void
    {
        $compared = 0;

        foreach ($this->runs() as $run) {
            $drawn = $this->drawn($this->floorRun($run));
            [$walkers, $n] = $this->walkerDefects($drawn);
            $compared += $n;

            $this->assertSame([], $walkers, "[{$run}] a walker jumped or vanished between two renders");
            $this->assertSame([], $this->leafDefects($drawn), "[{$run}] the leaves jumped between two renders");
            $this->assertSame([], $this->oneWalkDefects($drawn), "[{$run}] a seat has two walks");
            $this->assertSame([], $this->continuityDefects($drawn, true)[0], "[{$run}] an intern jumped between two renders");
        }

        $this->assertGreaterThan(0, $compared, 'no walker was compared across two renders — the guard read nothing');
    }

    // ── GREEN — repeated flips ───────────────────────────────────────────────────────────────

    public function test_green_each_flip_turns_the_walker_from_where_it_is(): void
    {
        $result = $this->floorRun('turn-twice');
        $turns = [];

        foreach ($this->drawn($result) as $r) {
            foreach ($this->walks($r['frame'], self::IMPL_1) as $w) {
                if (($w['leg_kind'] ?? null) === 'turn' && $r['trigger'] === 'render' && ! isset($turns[$w['cause']])) {
                    $turns[$w['cause']] = $w['animation_id'];
                }
            }
        }

        $this->assertSame(['A1', 'A2', 'A1'], array_values($turns), 'turn-twice does not turn the walker round on each flip');
        $this->assertContains('character', $this->kinds($this->deskIn($this->settled($result, self::IMPL_1), self::IMPL_1)));
    }
}
