<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **What stands on a desk while its character is away** (`docs/design/FLOOR.md` § 5.1's *the pennant* and *the
 * strap*, § 6.9): an away desk keeps what says its agent needs a person, moves nothing, and draws no work act.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE PENNANT IS THE SEAT'S, NOT THE CHARACTER'S. A seat that turns `blocked` while its walker is at the snack corner
 * stands the pennant for the whole walk home, and a seat that arrives `blocked` stands it while its walker is on its way in
 * from the elevator: still in both, because the held loop it waves on is the raised hand's, and nobody sits there to raise
 * one. The refresh that seats the walker draws the raised hand and the waving pennant together. The strap of a seat stuck
 * on its account lies on the same terms: its star shines still over an empty chair, and twinkles on A8's loop once the character sits.
 *
 * ⛔ A WORK ACT IS THE CHARACTER'S. A working seat on its snack break draws an empty chair and nothing in the act slot, although
 * its command is still open on the wire: a pencil would write by itself.
 */
class AnAwayDeskDrawsNoActTest extends TestCase
{
    use DrivesTheFloorScreen;
    use ReadsTheDrawnScenes;

    private const VISITOR = 'aimla-impl-2';

    private const ARRIVAL = 'aimla-impl-1';

    /** The seat that goes on its break in `busy-trip`, and when its command closes. */
    private const BUSY = 'aimla-impl-1';

    private const CLOSED = 35000;

    /** When `recall-mid-trip` turns its visitor `blocked`, and when `return-from-stale` brings its seat back. */
    private const RECALLED = 35000;

    private const RETURNED = 1000;

    private const STUCK = ['render_state' => 'stalled', 'activity_state' => 'stalled', 'api_error_type' => 'billing_error'];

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
            $props = $this->attentionProps($desk);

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

    /** @return list<array<string, mixed>> the props a desk stands because its agent needs a person: every one but the in-tray, which is the gauge's, and a work act's, which is the character's */
    private function attentionProps(array $desk): array
    {
        return array_values(array_filter($desk['elements'], static fn (array $e): bool => $e['kind'] === 'prop' && ! in_array($e['member'], ['in_tray', 'act'], true)));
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

    /** @return array{defects: list<string>, away: int, seated: int} as `pennant()`, of the strap of a seat that arrives stuck */
    private function strap(array $result): array
    {
        $defects = [];
        $away = $seated = 0;

        foreach ($this->drawn($result) as $r) {
            if ($r['frame']['desks']['desks'][self::ARRIVAL]['render_state']['value'] !== 'stalled') {
                continue;
            }

            $desk = $this->deskIn($r['frame'], self::ARRIVAL);
            $props = $this->attentionProps($desk);
            $sits = in_array('character', $this->kinds($desk), true);
            $sits ? $seated++ : $away++;

            if (array_column($props, 'prop') !== ['strap'] || ($sits ? [$props[0]['animation']['animation_id'], $props[0]['animation']['motion']] !== ['A8', true] : $props[0]['animation'] !== null)) {
                $defects[] = "at {$r['at']} ms the desk stuck on its account wears no strap, or one that is ".($sits ? 'still beside its character' : 'moving over an empty chair');
            }
        }

        return ['defects' => $defects, 'away' => $away, 'seated' => $seated];
    }

    public function test_green_a_seat_arriving_stuck_on_its_account_is_strapped_shut_while_its_walker_comes_in(): void
    {
        $this->assertStandsThroughout($this->strap($this->arriving(self::STUCK)));
    }

    public function test_red_a_strap_taken_from_the_held_rendering(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', 'if (desk.account_stuck) {', "if (desk.account_stuck && desk.held?.animation_id === 'A8') {"]);

        $this->assertNotSame([], $this->strap($this->arriving(self::STUCK, $dir))['defects']);
    }

    /**
     * `busy-trip`: `aimla-impl-1` through a break that starts with its `Edit` open, until the run closes it.
     *
     * @return array{defects: list<string>, away: int, seated: int}
     */
    private function actOnABreak(?string $dir = null): array
    {
        $defects = [];
        $away = $seated = 0;

        foreach ($this->drawn($this->floorRun('busy-trip', $dir)) as $r) {
            $desk = $this->deskIn($r['frame'], self::BUSY);
            $slots = array_values(array_filter($desk['elements'], static fn (array $e): bool => $e['member'] === 'act'));

            if ($r['at'] < self::CLOSED && in_array('character', $this->kinds($desk), true)) {
                $seated++;

                if (array_column($slots, 'prop') !== ['write']) {
                    $defects[] = "at {$r['at']} ms the agent editing at its desk stands no pencil";
                }
            } elseif ($r['at'] < self::CLOSED) {
                $away++;

                if ($slots !== []) {
                    $defects[] = "at {$r['at']} ms an empty chair stands ".json_encode(array_column($slots, 'prop'));
                }
            }
        }

        return ['defects' => $defects, 'away' => $away, 'seated' => $seated];
    }

    public function test_green_a_working_seat_on_its_break_draws_no_act(): void
    {
        $this->assertStandsThroughout($this->actOnABreak());
    }

    public function test_red_an_act_that_survives_the_desk_emptying(): void
    {
        $dir = $this->mutatedModules(['../floor/in-flight.js', "pose: 'empty-chair', act: null, bubble", "pose: 'empty-chair', bubble"]);

        $this->assertStringContainsString('an empty chair stands ["write"]', implode("\n", $this->actOnABreak($dir)['defects']));
    }

    private function arrivingBlocked(?string $dir = null): array
    {
        return $this->arriving(['render_state' => 'blocked', 'activity_state' => 'blocked', 'blocked_since' => '2026-08-23T14:23:10.000Z'], $dir);
    }

    /** `return-from-stale`, its seat coming back as `$as` says where the run brings it back `working`. */
    private function arriving(array $as, ?string $dir = null): array
    {
        $messages = $this->fixture('return-from-stale')['messages'];
        $turned = 0;

        foreach ($messages as &$m) {
            if (($m['envelope']['patch']['render_state'] ?? null) === 'working' && $m['envelope']['seat_id'] === self::ARRIVAL) {
                $m['envelope']['patch'] = [...$m['envelope']['patch'], ...$as];
                $m['envelope']['changed'] = array_values(array_unique([...$m['envelope']['changed'], ...array_keys($as)]));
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
