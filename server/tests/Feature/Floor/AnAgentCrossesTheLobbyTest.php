<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * `docs/design/FLOOR.md` § 6.2's A28 (AT-D3-40): an agent whose arrival or departure the lobby applied crosses the room as
 * its own creature, once, and nobody else does. The walks are read off `fx-lobby-walk`'s runs through the shipped lobby
 * screen, and their drawing through the shipped painter over a fake page.
 */
class AnAgentCrossesTheLobbyTest extends TestCase
{
    use DrivesTheFleetClientModule;
    use PlantsBreakTheirOwnCase;

    private const PROBE = __DIR__.'/../Lobby/lobby-room-probe.mjs';

    private const SCREEN = '../lobby/lobby-screen.js';

    private const WALKS = '../lobby/lobby-walks.js';

    private const PAINT = '../lobby/walker-paint.js';

    private const SET = 'animation-set.js';

    /** When every run's first delta lands, its fixture's `at_ms`. */
    private const STARTS = 1000;

    public function test_agents_that_arrive_or_leave_cross_the_lobby_and_nobody_else_does(): void
    {
        $this->assertSame([], $this->defects());
    }

    public static function plants(): array
    {
        return [
            'the walk from the elevator drawn for an arrival' => [[self::SCREEN, "way: deltaFires('A1', entry) ? 'arrive' : 'depart',", "way: deltaFires('A1', entry) ? 'depart' : 'arrive',"], 'arrival way'],
            'the leaves never opened' => [[self::WALKS, 'return Math.min(steps(opens, ELEVATOR_DOOR.open), 1 - steps(closes, ELEVATOR_DOOR.close));', 'return 0;'], 'arrival leaves'],
            'the leaves left open behind it' => [[self::WALKS, '1 - steps(closes, ELEVATOR_DOOR.close)', '1'], 'departure leaves'],
            'no step into the elevator' => [[self::WALKS, 'in_cab: inside > 0,', 'in_cab: false,'], 'arrival cab'],
            'an arrival that fires no row' => [[self::SET, 'arrives(before, after) || departs(before, after)', 'departs(before, after)'], 'arrival log'],
            'a departure that fires no row' => [[self::SET, 'arrives(before, after) || departs(before, after)', 'arrives(before, after)'], 'departure log'],
            'another floor on the tag' => [[self::SCREEN, 'floor: floorOf(entry, this.#stops())?.name ?? null,', 'floor: entry.install_id,'], 'arrival who'],
            'one creature for everyone' => [[self::SCREEN, 'species: entry.after.character?.species ?? null,', "species: 'fox',"], 'arrival who'],
            'an arrival logged as the floor logs it too' => [[self::SCREEN, "edgeRows: ['A17', 'A28']", "edgeRows: ['A1', 'A17', 'A28']"], 'arrival rows'],
            'a fourth walker' => [[self::WALKS, 'most: 3', 'most: 4'], 'rush log'],
            'a walker held for ever' => [[self::WALKS, '        this.#walks = this.#current(now);', ''], 'rush log'],
            'walkers whose tags cover one another' => [[self::WALKS, 'door_gap: 18', 'door_gap: 9'], 'rush apart'],
            'a walker under reduced motion' => [[self::SCREEN, 'return !this.#reduce && this.#walks', 'return this.#walks'], 'reduced walkers'],
            'a walker for a delta that opened a gap' => [[self::SCREEN, '        this.#narration = narrated(this.#narration, journal);', "        this.#narration = narrated(this.#narration, journal);\n        journal.filter((e) => e.t === 'seat.delta' && e.outcome !== 'applied').forEach((e) => this.#walks.start({ seat_id: e.seat_id, floor: null, species: null, way: 'arrive' }, this.#clock.now()));"], 'resync walkers'],
            'the lobby\'s row on a floor' => [[self::SET, "&& id !== 'A28')", ')'], 'floor log'],
            'three frames at once' => [[self::PAINT, "i === phase ? 'visible' : 'hidden'", "'visible'"], 'paint figure'],
            'a walker in front of the leaves' => [[self::PAINT, 'walker.in_cab ? room.cab_walkers : room.walkers', 'room.walkers'], 'paint cab'],
            'the ride\'s leaves taken from it' => [[self::PAINT, 'if (ride === null) {', 'if (true) {'], 'paint ride'],
            'a tag over the elevator' => [[self::PAINT, "walker.in_cab ? 'none' : ''", "''"], 'paint cab'],
            'a figure left behind' => [[self::PAINT, 'figure.remove();', ''], 'paint end'],
            'a tag left behind' => [[self::PAINT, 'tag.remove();', ''], 'paint end'],
        ];
    }

    /** @return array<string, string> every case's answer that is not the one owed */
    private function defects(?string $dir = null): array
    {
        $arrival = $this->replay('lobby-arrival', $dir);
        $departure = $this->replay('lobby-departure', $dir);
        $rush = $this->replay('lobby-rush', $dir);
        $reduced = $this->replay('lobby-rush', $dir, ['reduce' => true]);
        $resync = $this->replay('lobby-resync', $dir);
        $onAFloor = $this->replay('lobby-arrival', $dir, ['lobby' => false, 'desk_floor' => true]);

        return array_filter([
            'arrival log' => $this->unlike($this->log($arrival), [['aimla-impl-1', true]]),
            'departure log' => $this->unlike($this->log($departure), [['aimla-impl-1', true]]),
            'arrival rows' => $this->unlike(array_column($arrival['animation_log'], 'animation_id'), ['A28']),
            'arrival who' => $this->unlike($this->who($arrival), [['aimla-impl-1', 'The Attic', $this->species('lobby-arrival', 'aimla-impl-1')]]),
            'departure who' => $this->unlike($this->who($departure), [['aimla-impl-1', 'The Attic', $this->species('lobby-departure', 'aimla-impl-1')]]),
            'arrival way' => $this->wayDefect($arrival, true),
            'departure way' => $this->wayDefect($departure, false),
            'arrival cab' => $this->cabDefect($arrival, true),
            'departure cab' => $this->cabDefect($departure, false),
            'arrival leaves' => $this->leavesDefect($arrival),
            'departure leaves' => $this->leavesDefect($departure),
            'rush log' => $this->unlike($this->log($rush), [['aimla-pm', true], ['aimla-impl-1', true], ['aimla-impl-2', true], ['aimla-review', false], ['aimla-review', true]]),
            'rush walkers' => $this->unlike(max(array_map(static fn (array $w): int => count($w['walkers']), $rush['lobby_walks'])), 3),
            'rush apart' => $this->apartDefect($rush),
            'reduced walkers' => $this->unlike($this->who($reduced), []),
            'reduced log' => $this->unlike(array_column($this->log($reduced), 1), array_fill(0, 5, false)),
            'reduced count' => $this->unlike($this->counted($reduced), ['arrived' => 4, 'left' => 1]),
            'resync walkers' => $this->unlike($this->who($resync), []),
            'resync log' => $this->unlike($this->log($resync), []),
            'resync staffed' => $this->unlike($this->finalSeats($resync)['aimla-impl-1']['render_state'] ?? null, 'working'),
            'before any delta' => $this->unlike(array_values(array_filter($rush['lobby_walks'], static fn (array $w): bool => $w['at'] < self::STARTS && $w['crossing'])), []),
            'floor log' => $this->unlike(array_values(array_unique(array_column($onAFloor['animation_log'], 'animation_id'))), array_values(array_diff(array_unique(array_column($onAFloor['animation_log'], 'animation_id')), ['A28']))),
            'floor arrival' => $this->unlike(in_array('A1', array_column($onAFloor['animation_log'], 'animation_id'), true), true),
            ...$this->paintDefects($arrival, $dir),
        ], static fn (?string $defect): bool => $defect !== null);
    }

    private function unlike(mixed $got, mixed $want): ?string
    {
        return $got === $want ? null : json_encode($got).' is not '.json_encode($want);
    }

    /** @return list<array{string, bool}> the seat and the `motion` of each A28 row, each held to be its delta's own edge */
    private function log(array $run): array
    {
        $rows = array_values(array_filter($run['animation_log'], static fn (array $r): bool => $r['animation_id'] === 'A28'));

        foreach ($rows as $row) {
            $this->assertSame(['edge', 'aimla', true], [$row['class'], $row['install_id'], is_int($row['cause'])]);
        }

        return array_map(static fn (array $r): array => [$r['seat_id'], $r['motion']], $rows);
    }

    /** @return list<array{string, ?string, ?string}> each different walker a run drew: its seat, its floor, its creature */
    private function who(array $run): array
    {
        $walkers = array_merge(...array_column($run['lobby_walks'], 'walkers'));

        return array_values(array_unique(array_map(static fn (array $w): array => [$w['seat_id'], $w['floor'], $w['species']], $walkers), SORT_REGULAR));
    }

    /** One walker from the delta on, for an arrival from the room's near edge to its far wall, the way back for a departure. */
    private function wayDefect(array $run, bool $arrives): ?string
    {
        $walks = array_values(array_filter($run['lobby_walks'], static fn (array $w): bool => $w['walkers'] !== []));

        if ($walks === [] || $walks[0]['at'] - self::STARTS > 50) {
            return 'no walker sets off on the delta';
        }

        $scales = array_map(static fn (array $w): float => $w['walkers'][0]['scale'], $arrives ? $walks : array_reverse($walks));
        $ordered = $scales;
        rsort($ordered);
        $gone = array_values(array_filter($run['lobby_walks'], static fn (array $w): bool => $w['at'] > end($walks)['at']));

        return match (true) {
            $scales !== $ordered => 'it does not go one way',
            $scales[0] < 0.95 || end($scales) > 0.63 => "it goes from {$scales[0]} to ".end($scales),
            $gone === [] || $gone[0]['crossing'] => 'its walk never ends',
            default => null,
        };
    }

    /** The doorway frames it at the far end alone, with the leaves fully open while it steps. */
    private function cabDefect(array $run, bool $arrives): ?string
    {
        $walks = array_values(array_filter($run['lobby_walks'], static fn (array $w): bool => $w['walkers'] !== []));
        $inCab = array_map(static fn (array $w): bool => $w['walkers'][0]['in_cab'], $arrives ? $walks : array_reverse($walks));
        $ordered = $inCab;
        sort($ordered);
        $stepping = array_filter($walks, static fn (array $w): bool => $w['walkers'][0]['in_cab'] && $w['walkers'][0]['step'] > 0);

        return match (true) {
            ! in_array(true, $inCab, true) => 'it never stands in the doorway',
            $inCab !== $ordered || $inCab[0] => 'it stands in the doorway out in the room',
            $stepping === [] || min(array_column($stepping, 'leaves')) < 1 => 'it steps through leaves that are not open',
            default => null,
        };
    }

    /** Shut, opening, open, closing, shut — once. */
    private function leavesDefect(array $run): ?string
    {
        $leaves = array_column($run['lobby_walks'], 'leaves');
        $steps = array_values(array_filter($leaves, static fn (float|int $l, int $i): bool => $i === 0 || $l !== $leaves[$i - 1], ARRAY_FILTER_USE_BOTH));

        return $this->unlike(array_map(static fn (float|int $l): float => (float) $l, $steps), [0.0, 0.25, 0.5, 0.75, 1.0, 0.75, 0.5, 0.25, 0.0]);
    }

    /** Any two walkers out in the room stand a tag's width apart across it: 150 scene px, two ordinary names' half-widths. */
    private function apartDefect(array $run): ?string
    {
        foreach ($run['lobby_walks'] as $w) {
            $xs = array_column(array_filter($w['walkers'], static fn (array $x): bool => ! $x['in_cab']), 'x');
            sort($xs);

            foreach (array_slice($xs, 1) as $i => $x) {
                if ($x - $xs[$i] < 150) {
                    return 'two walkers '.($x - $xs[$i])." px apart at {$w['at']} ms";
                }
            }
        }

        return null;
    }

    /** @return array{arrived: int, left: int} what the notice board's last note counts */
    private function counted(array $run): array
    {
        return array_intersect_key(end($run['lobby_renders'])['frame']['narration'], ['arrived' => 0, 'left' => 0]);
    }

    /** The creature the run's snapshot delivers for a seat. */
    private function species(string $run, string $seatId): string
    {
        $seats = $this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'];

        return array_column($seats, null, 'seat_id')[$seatId]['character']['species'];
    }

    /**
     * The arrival's walk painted: before the character tree loads, out in the room, stepping into the elevator, under the
     * viewer's own ride, and once it is over.
     *
     * @return array<string, ?string>
     */
    private function paintDefects(array $arrival, ?string $dir): array
    {
        $reading = static fn (callable $is): array => array_values(array_filter($arrival['lobby_walks'], $is))[0] ?? ['walkers' => [], 'leaves' => 0];
        $out = $reading(static fn (array $w): bool => $w['walkers'] !== [] && $w['walkers'][0]['step'] === 4);
        $in = $reading(static fn (array $w): bool => $w['walkers'] !== [] && $w['walkers'][0]['in_cab']);
        $over = ['walkers' => [], 'leaves' => 0];
        $riding = ['phase' => 'opening', 'elapsed_ms' => 0, 'ms' => 500, 'door_delay_ms' => 0, 'beyond' => 'lobby', 'stop' => null];

        $paints = $this->probe(['walks' => array_map(static fn (array $p): array => ['walks' => $p[0], 'ride' => $p[1], 'characters' => $p[2]], [
            [$out, null, false], [$out, null, true], [$in, null, true], [$over, $riding, true], [$in, $riding, true], [$over, null, true],
        ])], $dir, self::PROBE)['walks'];

        [$unloaded, $walking, $stepping, $ride, $rideWalked, $end] = $paints;
        $shut = [null, null];

        return [
            'paint unloaded' => $this->unlike([count($unloaded['front']), $unloaded['front'][0]['images'] ?? null, count($unloaded['tags'])], [1, 0, 1]),
            'paint figure' => $this->unlike([$walking['front'][0]['images'] ?? null, $walking['front'][0]['shown'] ?? null, $walking['cab'], $walking['leaves']], [3, [1], [], $shut]),
            'paint tag' => $this->unlike($walking['tags'], [['lines' => ['aimla-impl-1', 'The Attic'], 'up' => true]]),
            'paint cab' => $this->unlike([$stepping['front'], count($stepping['cab']), array_column($stepping['tags'], 'up'), $stepping['leaves']], [[], 1, [false], ['transform:scaleX(0.12)', 'transform:scaleX(0.12)']]),
            'paint ride' => $this->unlike($rideWalked['leaves'], $ride['leaves']),
            'paint end' => $this->unlike([$end['front'], $end['cab'], $end['tags'], $end['leaves']], [[], [], [], $shut]),
        ];
    }
}
