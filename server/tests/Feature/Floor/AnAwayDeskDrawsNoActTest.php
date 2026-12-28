<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **What stands on a desk while its character is away** (`docs/design/FLOOR.md` § 5.1's *the pennant*): an away desk keeps
 * what says its agent waits on a person, and moves nothing.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE PENNANT IS THE SEAT'S, NOT THE CHARACTER'S. A seat that turns `blocked` while its walker is at the snack corner
 * stands the pennant for the whole walk home, and a seat that arrives `blocked` stands it while its walker is on its way in
 * from the elevator: still in both, because the held loop it waves on is the raised hand's, and nobody sits there to raise
 * one. The refresh that seats the walker draws the raised hand and the waving pennant together.
 */
class AnAwayDeskDrawsNoActTest extends TestCase
{
    use DrivesTheFloorScreen;
    use ReadsTheDrawnScenes;

    private const VISITOR = 'aimla-impl-2';

    private const ARRIVAL = 'aimla-impl-1';

    /** When `recall-mid-trip` turns its visitor `blocked`, and when `return-from-stale` brings its seat back. */
    private const RECALLED = 35000;

    private const RETURNED = 1000;

    /**
     * Every way one seat's drawn desk disagrees with the rule from `$from` on: the pennant always, still while the desk is
     * empty, moving with the raised hand once its character sits.
     *
     * @return array{defects: list<string>, away: int, seated: int}
     */
    private function pennant(array $result, string $key, int $from): array
    {
        $defects = [];
        $away = $seated = 0;

        foreach ($this->drawn($result) as $r) {
            $desk = $this->deskIn($r['frame'], $key);
            $props = array_values(array_filter($desk['elements'], static fn (array $e): bool => $e['kind'] === 'prop'));

            // the first drawing at or after the change that shows it: a drawing at that same instant may come before it
            if ($r['at'] < $from || ($r['at'] === $from && $r['frame']['desks']['desks'][$key]['render_state']['value'] !== 'blocked')) {
                if ($props !== []) {
                    $defects[] = "at {$r['at']} ms the desk stands a pennant before its agent waits on anybody";
                }

                continue;
            }

            $sits = in_array('character', $this->kinds($desk), true);
            $sits ? $seated++ : $away++;

            if (count($props) !== 1 || $props[0]['prop'] !== 'pennant') {
                $defects[] = "at {$r['at']} ms the waiting desk stands ".count($props).' pennants, not one';
            } elseif (($props[0]['animation']['motion'] ?? false) !== $sits) {
                $defects[] = "at {$r['at']} ms the pennant is ".($sits ? 'still beside a raised hand' : 'waving over an empty chair');
            } elseif ($sits && $props[0]['animation']['animation_id'] !== 'A7') {
                $defects[] = "at {$r['at']} ms the pennant waves on {$props[0]['animation']['animation_id']}, not A7";
            }
        }

        return ['defects' => array_values(array_unique($defects)), 'away' => $away, 'seated' => $seated];
    }

    private function assertStandsThroughout(array $read): void
    {
        $this->assertGreaterThan(0, $read['away'], 'no drawing showed the waiting desk empty — the away half read nothing');
        $this->assertGreaterThan(0, $read['seated'], 'no drawing showed the waiting character at its desk — the seated half read nothing');
        $this->assertSame([], $read['defects']);
    }

    public function test_green_a_seat_asking_from_the_snack_corner_stands_its_pennant_for_the_walk_home(): void
    {
        $this->assertStandsThroughout($this->pennant($this->floorRun('recall-mid-trip'), self::VISITOR, self::RECALLED));
    }

    public function test_green_a_seat_arriving_blocked_stands_its_pennant_while_its_walker_comes_in(): void
    {
        $this->assertStandsThroughout($this->pennant($this->arrivingBlocked(), self::ARRIVAL, self::RETURNED));
    }

    /** `return-from-stale`, its seat coming back `blocked` where the run brings it back `working`. */
    private function arrivingBlocked(?string $dir = null): array
    {
        $messages = $this->fixture('return-from-stale')['messages'];
        $turned = 0;

        foreach ($messages as &$m) {
            if (($m['envelope']['patch']['render_state'] ?? null) === 'working' && $m['envelope']['seat_id'] === self::ARRIVAL) {
                $m['envelope']['patch'] = [...$m['envelope']['patch'], 'render_state' => 'blocked', 'activity_state' => 'blocked', 'blocked_since' => '2026-08-23T14:23:10.000Z'];
                $m['envelope']['changed'][] = 'blocked_since';
                $turned++;
            }
        }

        $this->assertSame(1, $turned, 'the run no longer brings its seat back with one `working` delta');

        return $this->floorRun('return-from-stale', $dir, ['messages' => $messages]);
    }

    /** The planted defect: the pennant drawn from the held rendering, which an away desk has none of. */
    public function test_red_a_pennant_taken_from_the_held_rendering(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', 'if (desk.asking) {', "if (desk.held?.animation_id === 'A7') {"]);

        $this->assertNotSame([], $this->pennant($this->floorRun('recall-mid-trip', $dir), self::VISITOR, self::RECALLED)['defects']);
        $this->assertNotSame([], $this->pennant($this->arrivingBlocked($dir), self::ARRIVAL, self::RETURNED)['defects']);
    }
}
