<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * The pet (`docs/design/FLOOR.md § 6.8`, § 6.2's A29): a small dog in a basket that sits up and faces the desk of whoever in its
 * room needs a person. `fx-pet` is `aimla-review` waiting from the start, `aimla-impl-2` from 1 s, then each working again at
 * 2 s and 3 s, over the shipped default (**pet-waits**) and the default without its bed (**pet-no-bed**).
 */
class ThePetFacesWhoeverNeedsAPersonTest extends TestCase
{
    use DrivesTheScene;
    use ReadsTheAnimationTable;

    /** One bed at the middle of a floor, and desks round it. */
    private const BED = ['kind' => 'pet-bed', 'room' => 'aimla', 'x' => 72, 'y' => 36, 'w' => 56, 'h' => 64];

    private const ANCHORS = ['left' => ['x' => 0, 'y' => 100], 'right' => ['x' => 200, 'y' => 100], 'front' => ['x' => 101, 'y' => 200], 'other' => ['x' => 0, 'y' => 0]];

    /**
     * @return array<string, array{0: list<array<string, mixed>>, 1: list<string>, 2: string|null}> the seats, those the page lost, whom the pet faces
     */
    public static function rooms(): array
    {
        $waiting = static fn (string $id, string $since): array => self::seat($id, ['render_state' => 'blocked', 'blocked_since' => $since]);
        $stuck = static fn (string $id, string $since): array => self::seat($id, ['render_state' => 'stalled', 'activity' => ['last_received_at' => $since]]);

        return [
            'nobody needs a person' => [[self::seat('left', ['render_state' => 'working']), self::seat('right', ['render_state' => 'idle'])], [], null],
            'one waits' => [[$waiting('left', '2026-01-01T10:00:00.000Z')], [], 'left'],
            'the one that has waited longest' => [[$waiting('left', '2026-01-01T10:05:00.000Z'), $waiting('right', '2026-01-01T10:00:00.000Z')], [], 'right'],
            'a waiting one before a stuck one that began first' => [[$stuck('left', '2026-01-01T09:00:00.000Z'), $waiting('right', '2026-01-01T10:00:00.000Z')], [], 'right'],
            'a stuck one' => [[$stuck('left', '2026-01-01T09:00:00.000Z')], [], 'left'],
            'one the page has lost is no claim' => [[$waiting('left', '2026-01-01T10:00:00.000Z')], ['left'], null],
            'one lost, the next faced' => [[$waiting('left', '2026-01-01T10:00:00.000Z'), $waiting('right', '2026-01-01T10:05:00.000Z')], ['left'], 'right'],
            'a stale seat whose activity is blocked is not waiting' => [[self::seat('left', ['render_state' => 'stale', 'activity_state' => 'blocked'])], [], null],
        ];
    }

    #[DataProvider('rooms')]
    public function test_the_pet_faces_the_first_of_its_rooms_seats_that_needs_a_person(array $seats, array $lost, ?string $faces): void
    {
        $answer = $this->pets($seats, $lost, [self::BED]);

        $this->assertSame($faces, $answer['pets']['aimla']['faces'] ?? null);
        $this->assertSame($faces === null ? 'rest' : 'watch', $answer['drawn'][0]['pose']);
        $this->assertSame($faces === null ? [null] : ['watch'], $answer['poses_3d'], 'the 3-D floor is handed another drawing than the 2-D one');
    }

    public function test_the_bed_turns_to_the_desk_and_only_in_the_seats_own_room(): void
    {
        $facing = fn (string $desk): array => $this->pets([self::seat($desk, ['render_state' => 'blocked'])], [], [self::BED])['drawn'][0];

        $this->assertSame('left', $facing('left')['facing']);
        $this->assertSame('right', $facing('right')['facing']);
        $this->assertEqualsWithDelta(-M_PI / 2, $facing('left')['turn'], 1e-9);
        $this->assertEqualsWithDelta(M_PI / 2, $facing('right')['turn'], 1e-9);
        $this->assertEqualsWithDelta(0.0, $facing('front')['turn'], 0.02, 'a desk in front of the bed is not faced on the 3-D floor');

        // Each room's pet watches its own seats; a hallway's bed is in no room, and another piece is never touched.
        $beds = [self::BED, ['room' => 'beta'] + self::BED, ['room' => null] + self::BED, ['kind' => 'globe'] + self::BED];
        $drawn = $this->pets([self::seat('left', ['render_state' => 'blocked'])], [], $beds)['drawn'];

        $this->assertSame(['watch', 'rest', 'rest', null], array_column($drawn, 'pose'));
    }

    /** The whole floor: the log's one episode over two waits, and the piece the scene draws at each apply. */
    public function test_the_floor_draws_and_logs_the_pet_as_the_waits_come_and_go(): void
    {
        $result = $this->floorRun('pet-waits');
        $rows = $this->rowsFor($result, 'A29');
        $room = $this->documentRoomRow();

        $this->assertSame('A29', $room[0] ?? null);
        $this->assertSame(['blocked', 'stalled'], $room[1], '§ 6.2\'s room row names other states than the ones driven here');
        $this->assertSame([['entered', 15032], ['left', 20546]], array_map(static fn (array $r): array => [$r['phase'], $r['cause']], $rows),
            'the pet\'s episode is not one, entered on the first seat faced and left on the last');
        $this->assertSame([['aimla', null, false]], array_values(array_unique(array_map(static fn (array $r): array => [$r['install_id'], $r['seat_id'], $r['motion']], $rows), SORT_REGULAR)));
        $this->assertSame($rows[0]['episode_id'], $rows[1]['episode_id']);

        $drawn = [];

        foreach ($result['floor_renders'] as $render) {
            $beds = array_values(array_filter($render['frame']['scene']['scenery'] ?? [], static fn (array $s): bool => $s['kind'] === 'pet-bed'));

            if ($beds === [] || $render['frame']['scene']['desks'] === []) {
                continue;
            }

            $this->assertCount(1, $beds);
            $faced = $render['frame']['desks']['pets']['aimla']['faces'] ?? null;
            $input = $beds[0]['doc']['input'];
            $desk = $faced === null ? null : collect($render['frame']['scene']['desks'])->firstWhere('key', $faced);

            $this->assertSame($desk === null ? 'rest' : 'watch', $input['pose']);

            if ($desk !== null) {
                $this->assertSame($desk['anchor_x'] < $beds[0]['x'] + $beds[0]['w'] / 2 ? 'left' : 'right', $input['facing']);
            }

            if ($drawn === [] || end($drawn) !== $faced) {
                $drawn[] = $faced;
                $stood = $this->pets([], [], [], $render['frame']['scene'])['world'];

                $this->assertCount(1, $stood);
                $this->assertSame($input['pose'], $stood[0]['pose'], 'the 3-D floor stands the other pose');
                $this->assertEqualsWithDelta($beds[0]['turn'] ?? 0, $stood[0]['turn'], 1e-9, 'the 3-D bed is turned another way');
                $this->assertEqualsWithDelta(0, $stood[0]['off'], 1e-9, 'the round bed does not stand inside its tile\'s foot');
                $this->assertNull($stood[0]['wall'], 'the bed was turned to a wall');
            }
        }

        $this->assertSame(['aimla-review', 'aimla-impl-2', null], $drawn, 'the pet did not turn from the first wait to the second and lie down after');
    }

    public function test_a_map_with_no_bed_has_no_pet(): void
    {
        $result = $this->floorRun('pet-no-bed');

        foreach ($result['floor_renders'] as $render) {
            $this->assertNotContains('pet-bed', array_column($render['frame']['scene']['scenery'] ?? [], 'kind'));
        }

        // § 6.8 item 5: the log records the room's condition, bed or none.
        $this->assertCount(2, $this->rowsFor($result, 'A29'));
    }

    /**
     * § 11's precedence, asked of the seat last faced.
     *
     * @return array<string, array{0: array<string, mixed>, 1: int|string}>
     */
    public static function exits(): array
    {
        $prior = ['animation_id' => 'A29', 'motion' => false];
        $conditions = ['prior_pet' => $prior, 'unconfirmed' => false, 'stilled' => false];

        return [
            '(1) the seat faced is removed' => [['seats' => [], 'removed' => ['b' => 'snapshot']], 'snapshot'],
            '(2a) it no longer needs a person' => [['seats' => ['b' => ['state_version' => 9, 'install_id' => 'aimla']], 'conditions' => ['b' => ['prior_pet' => null] + $conditions]], 9],
            '(2a) it was moved to another room, still waiting' => [['seats' => ['b' => ['state_version' => 9, 'install_id' => 'beta']], 'conditions' => ['b' => $conditions]], 9],
            '(3) the page lost it' => [['seats' => ['b' => ['state_version' => 9, 'install_id' => 'aimla']], 'conditions' => ['b' => ['unconfirmed' => true] + $conditions]], 'unconfirmed'],
        ];
    }

    #[DataProvider('exits')]
    public function test_the_pets_exit_names_the_seat_it_last_faced(array $last, int|string $cause): void
    {
        $pet = static fn (string $seat): array => ['aimla' => ['faces' => $seat, 'held' => ['animation_id' => 'A29', 'motion' => false]]];
        $seats = ['a' => ['state_version' => 3], 'b' => ['state_version' => 8]];
        $answer = $this->probe(['ops' => [
            ['op' => 'held', 'at' => 1000, 'seats' => $seats, 'rooms' => $pet('a')],
            ['op' => 'held', 'at' => 2000, 'seats' => $seats, 'rooms' => $pet('b')],
            ['op' => 'held', 'at' => 3000, 'rooms' => []] + $last,
        ]], null, __DIR__.'/animation-set-probe.mjs');

        $this->assertSame([], $answer['errors']);
        $this->assertSame([['entered', 3], ['left', $cause]], array_map(static fn (array $r): array => [$r['phase'], $r['cause']], $answer['rows']));
    }

    /** The mark is the raised hand's colour, in every theme. */
    public function test_the_mark_is_the_colour_of_a_waiting_desk(): void
    {
        $this->assertSame(1, preg_match('/^\s*--state-blocked:\s*(#[0-9a-f]{6});/m', (string) file_get_contents(public_path('css/mezzanine.css')), $token));

        foreach (glob(base_path('../resources/floor/themes/*/theme.js')) as $theme) {
            $this->assertSame(1, preg_match("/'pet-bed': Object\.freeze\(\{.*mark: '(#[0-9a-f]{6})'/", (string) file_get_contents($theme), $mark), $theme);
            $this->assertSame($token[1], $mark[1], $theme);
        }
    }

    private static function seat(string $id, array $state): array
    {
        return $state + ['install_id' => 'aimla', 'seat_id' => $id];
    }

    private function pets(array $seats, array $lost, array $beds, ?array $scene = null): array
    {
        return $this->probe(($scene === null ? [] : ['scene' => $scene]) + ['seats' => $seats, 'unconfirmed' => $lost, 'beds' => $beds, 'anchors' => self::ANCHORS], null, __DIR__.'/pet-probe.mjs');
    }
}
