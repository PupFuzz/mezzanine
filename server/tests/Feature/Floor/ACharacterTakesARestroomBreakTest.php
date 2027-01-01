<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-33 — a character takes a restroom break, the sign reads occupied while it is inside, and it comes back to its desk
 * (`docs/design/FLOOR.md § 11`, card#12786): § 6.7's visit, § 6.2's row A26, over `fx-restroom`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A VISIT IS PRESENTATION, NEVER STATE. The rows are the animation log's and are asserted there; the visit is asserted on
 * the scene each render and each paint-only refresh drew — `frame.scene.effects` (each A26 effect with frames), the door's
 * leaf and field as the holder hands them to the painter (`frame.scene.restroom_doors`), the desk's elements and its `held`.
 * The look of the door, the sign and the line is the operator's reading of the preview and of the sandbox, and no clause
 * here asserts it.
 *
 * ⛔ EVERY NUMBER IS RE-DERIVED: the chain of restroom breaks and each break's dwell from § 12's *Restroom anchor*, *Restroom
 * gap* and *Restroom dwell* through this test's own copy of the character tree's seeded draw, the threshold from § 12's
 * *Restroom threshold* over the door the scene read, whether the walker is inside through `route.js`'s own `pointAt()`.
 */
class ACharacterTakesARestroomBreakTest extends TestCase
{
    use FollowsACharactersBreak;
    use DrivesTheFloorScreen;

    private const BREAK = 'restroom';

    private const BREAK_ROW = 'A26';

    private const IMPL_1 = 'aimla-impl-1';

    private const IMPL_2 = 'aimla-impl-2';

    private const IN_FLIGHT = '../floor/in-flight.js';

    private const LINE = 'no open route between its desk and the restroom door — drawn without the trip';

    /** One loop frame, ms (§ 12's loop rate). */
    private const FRAME = 250;

    // ── what a run drew ──────────────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> the effects of one row with frames a frame draws */
    private function effectsOf(array $frame, string $id): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === $id && ($e['frames'] ?? 0) > 0));
    }

    /** The one restroom door the scene hands the painter, or `null`. */
    private function door(array $frame): ?array
    {
        return $frame['scene']['restroom_doors'][0] ?? null;
    }

    /** An effect's start on the run's clock, ms. */
    private function startedAt(array $effect, int $renderAt): float
    {
        return $renderAt - $effect['elapsed_ms'];
    }

    /** The legs of a visit by kind: `out`, `door`, `inside`, `home`. */
    private function legsOf(array $visit): array
    {
        $legs = $visit['legs'];
        $find = static fn (string $kind) => array_values(array_filter($legs, static fn ($l) => $l['kind'] === $kind))[0] ?? null;

        return ['out' => $legs[0], 'door' => $find('stand'), 'inside' => $find('inside'), 'home' => $legs[count($legs) - 1]];
    }

    /** Where effects stand `$ms` after their start, through `route.js`'s own `pointAt()`. @return list<array> */
    private function pointsAt(array $effect, array $ms): array
    {
        return $this->probe(['mode' => 'points', 'cases' => [['effect' => $effect, 'times' => $ms]]], null, __DIR__.'/walk-probe.mjs')[0];
    }

    // ── § 12's rows ──────────────────────────────────────────────────────────────────────────

    /** @var array<string, mixed>|null § 12's figures, read out of the document once per process */
    private static ?array $section12 = null;

    /** @return array<string, mixed> */
    private function section12(): array
    {
        return self::$section12 ??= $this->readSection12();
    }

    /** @return array<string, mixed> */
    private function readSection12(): array
    {
        $md = $this->floorMd();
        $read = function (string $re, string $what) use ($md): array {
            $this->assertSame(1, preg_match($re, $md, $m), "§ 12 carries no {$what} row in the form this test reads");

            return $m;
        };
        $n = static fn (string $v): int => (int) str_replace(',', '', $v);
        $g = $read('/^\| \*\*Restroom gap\*\* \| \*\*([\d,]+) … ([\d,]+) s\*\*/m', '*Restroom gap*');
        $a = $read("/^\\| \\*\\*Restroom anchor\\*\\* \\| one restroom break a day, at `day × ([\\d,]+) \\+ draw\\(key, 'restroom-anchor:' \\+ day\\) mod ([\\d,]+)` s/m", '*Restroom anchor*');
        $d = $read('/^\| \*\*Restroom dwell\*\* \| \*\*(\d+) … (\d+) s\*\* \|/m', '*Restroom dwell*');
        $l = $read('/^\| \*\*Restroom line\*\* \| the one string \*([^*]+)\* \|/m', '*Restroom line*');
        $m = $read('/^\| \*\*Restroom door motion\*\* \| \*Elevator leaves\*\' \*\*(\d+) \/ (\d+) \/ (\d+)\*\* frames/m', '*Restroom door motion*');
        $c = $read('/^\| \*\*Walker clearance\*\* \| \*\*(\d+) px beside; (\d+) px in depth\*\* \|/m', '*Walker clearance*');
        $s = $read('/^\| \*\*Character rect\*\* \| \*\*([\d.]+) × ([\d.]+)\*\* px \|/m', '*Character rect*');

        return [
            'gap' => [$n($g[1]), $n($g[2])],
            'day' => $n($a[1]),
            'anchor' => $n($a[2]),
            'dwell' => [(int) $d[1], (int) $d[2]],
            'line' => $l[1],
            'motion' => ['open' => (int) $m[1], 'step' => (int) $m[2], 'close' => (int) $m[3]],
            'margin' => (int) $c[1],
            'depth' => (int) $c[2],
            'seat_w' => (float) $s[1],
            'seat_h' => (float) $s[2],
        ];
    }

    /**
     * § 12's *Restroom threshold* for the shipped default's door, set into the right wall, on the lattice the scene drew:
     * *Walker clearance*'s depth plus 1 px into the room from the wall face on the doorway's centre line, snapped; else the
     * next cell on that row into the room that is open, no deeper than the seat's drawn height from the face, the search
     * stopping at the first closed cell whose centre lies farther than half the seat's width plus the side margin from the
     * face; none, no threshold. `$open` says which cells are open at `clear` for the seat.
     */
    private function thresholdOf(array $door, callable $open): ?array
    {
        $f = $this->section12();
        $snap = static fn (float $v): float => floor($v / 8) * 8 + 4;
        $face = $door['face'];
        $p = ['x' => $snap($face - ($f['depth'] + 1)), 'y' => $snap($door['doorway']['y'] + $door['doorway']['h'] / 2)];

        for (; $face - $p['x'] <= $f['seat_h']; $p['x'] -= 8) {
            if ($open($p)) {
                return $p;
            }

            if ($face - $p['x'] > $f['seat_w'] / 2 + $f['margin']) {
                return null;
            }
        }

        return null;
    }

    // ── the chain, re-derived ───────────────────────────────────────────────────────────────────────────────────────

    /** § 12's *Restroom dwell* for the break of `$key` beginning at `$start`, or `null` if no restroom break does. */
    private function dwellAt(string $key, int $start): ?int
    {
        $f = $this->section12();
        $day = intdiv($start, $f['day']);

        foreach ([$day - 1, $day] as $d) {
            if (in_array($start, $this->chainOf($key, $d), true)) {
                return $f['dwell'][0] + $this->seedDraw($key, "restroom-dwell:{$start}") % ($f['dwell'][1] - $f['dwell'][0] + 1);
            }
        }

        return null;
    }

    /** @var list<string>|null `return-lines.js`'s restroom list, read out of the shipped module once per process */
    private static ?array $returnLines = null;

    /**
     * card#13521 — the return line of `$key`'s restroom break beginning at `$start`, re-derived: `return-lines.js`'s restroom
     * list at `draw(key, 'restroom-return-line:' + start)` mod its length.
     */
    private function returnLineAt(string $key, int $start): string
    {
        $lines = self::$returnLines ??= $this->probe(['mode' => 'restroom'], null, __DIR__.'/walk-probe.mjs')['return_lines'];

        return $lines[$this->seedDraw($key, "restroom-return-line:{$start}") % count($lines)];
    }

    // ── GREEN — the visit ────────────────────────────────────────────────────────────────────

    /** @return list<string> */
    private function visitDefects(): array
    {
        $defects = [];
        $f = $this->section12();
        $result = $this->breakRun('idle-visit');
        $first = $this->anyTrip($result, self::IMPL_2);

        if ($first === null) {
            return ['idle-visit draws no visit'];
        }

        [$frame, $visit, $at] = $first;
        $start = $this->nextBreak(self::IMPL_2, intdiv($this->clockZero('idle-visit'), 1000) - 1);
        $dwell = $this->dwellAt(self::IMPL_2, $start);
        $M = $f['motion'];

        if ($visit['start_s'] !== $start || $this->clockZero('idle-visit') + $this->startedAt($visit, $at) !== (float) ($start * 1000)) {
            $defects[] = "the visit does not begin at the chain's next break ({$start})";
        }

        if (array_map(static fn ($l) => $l['kind'].($l['kind'] === 'stand' ? '/'.$l['why'] : ''), $visit['legs']) !== ['walk', 'stand/door', 'inside', 'walk']) {
            return [...$defects, 'idle-visit\'s legs are not walk, stand at the door, inside, walk'];
        }

        $end = 0;
        foreach ($visit['legs'] as $i => $leg) {
            if ($leg['start'] !== $end) {
                $defects[] = "leg {$i} does not start where the one before it ends";
            }
            $end = $leg['start'] + $leg['frames'];
        }

        $L = $this->legsOf($visit);
        $anchor = $frame['scene']['anchors'][self::IMPL_2];
        $door = $this->door($frame);
        $threshold = $this->thresholdOf($door, fn (array $p): bool => $this->probe(['mode' => 'restroom', 'open' => [$p], 'desks' => array_map(static fn (array $x): array => [
            'key' => $x['key'],
            'rects' => array_values(array_filter([$x['slot_rect'], $x['box']], static fn ($q) => $q !== null)),
        ], $frame['scene']['desks'])], null, __DIR__.'/walk-probe.mjs')['open'][0]);

        if ($door['threshold'] === null || $threshold != $door['threshold']) {
            $defects[] = "the scene's threshold ".json_encode($door['threshold']).' is not § 12\'s *Restroom threshold* over its door';
        }

        $length = 0.0;
        $pts = $L['out']['points'];
        for ($i = 1; $i < count($pts); $i++) {
            $length += hypot($pts[$i]['x'] - $pts[$i - 1]['x'], $pts[$i]['y'] - $pts[$i - 1]['y']);
        }

        if ($pts[0] != $anchor || end($pts) != $door['threshold'] || $L['out']['frames'] !== max(1, (int) ceil($length / 24))) {
            $defects[] = 'the walk out does not run from the desk anchor to the threshold in ⌈length ÷ walk speed⌉ frames';
        }

        if ($L['door']['frames'] !== $M['open'] || $L['inside']['frames'] !== $M['close'] + $dwell * 4 + $M['open']
            || $L['home']['points'][0] != $door['threshold'] || end($L['home']['points']) != $anchor) {
            $defects[] = "the door stand, the inside leg ({$dwell} s dwell) or the walk home is not § 6.7's";
        }

        $wantLeaf = [
            ['start' => $L['door']['start'], 'frames' => $M['open'], 'from' => 0, 'to' => 1],
            ['start' => $L['inside']['start'], 'frames' => $M['close'], 'from' => 1, 'to' => 0],
            ['start' => $L['inside']['start'] + $M['close'] + $dwell * 4, 'frames' => $M['open'], 'from' => 0, 'to' => 1],
            ['start' => $L['home']['start'] + $M['step'], 'frames' => $M['close'], 'from' => 1, 'to' => 0],
        ];

        if ($visit['leaf'] != $wantLeaf || $visit['occupied'] != ['start' => $L['inside']['start'] + $M['close'], 'frames' => $dwell * 4]) {
            $defects[] = 'the leaf does not open on the arrival, close over the walker, open at the dwell\'s end and close a step after the walk home begins, or the field is not occupied from the closing\'s end through the dwell';
        }

        // Inside, the walker is in the door's recess, never on the floor (`pointAt()`'s `where`).
        $inside = $this->pointsAt($visit, [($L['inside']['start'] + 1) * self::FRAME, ($L['inside']['start'] + $L['inside']['frames'] - 1) * self::FRAME]);

        if (array_column($inside, 'where') !== ['inside', 'inside']) {
            $defects[] = 'the walker inside is drawn on the floor, over the closed leaf';
        }

        // Every frame: the desk's empty chair and its idle facts, the line on the walker, the door's field as the visit has it.
        $started = $this->startedAt($visit, $at);
        $occ = [$started + $visit['occupied']['start'] * self::FRAME, $started + ($visit['occupied']['start'] + $visit['occupied']['frames']) * self::FRAME];
        $ends = null;
        foreach ($this->drawn($result) as $r) {
            $walking = $this->trips($r['frame'], self::IMPL_2) !== [];
            $desk = $this->deskIn($r['frame'], self::IMPL_2);
            $model = $r['frame']['desks']['desks'][self::IMPL_2];
            $d = $this->door($r['frame']);

            if ($walking && ($this->drawsCharacter($r['frame'], self::IMPL_2) || $desk['held'] !== null
                || $model['render_state']['value'] !== 'idle' || ! in_array('chip', array_column($desk['elements'], 'kind'), true))) {
                $defects[] = "at {$r['at']} ms the desk draws its sleeper, or not its idle facts, while its walker is away";
            }

            if ($walking && ($this->trips($r['frame'], self::IMPL_2)[0]['thought']['text'] ?? null) !== $f['line']) {
                $defects[] = "at {$r['at']} ms the walker does not carry *{$f['line']}*";
            }

            // card#13521: and its break's return line for the walk home, beside it.
            if ($walking && ($this->trips($r['frame'], self::IMPL_2)[0]['return_thought']['text'] ?? null) !== $this->returnLineAt(self::IMPL_2, $start)) {
                $defects[] = "at {$r['at']} ms the walker does not carry its break's return line";
            }

            if (($desk['bubble']['text'] ?? null) === $f['line']) {
                $defects[] = "at {$r['at']} ms the desk carries the restroom line";
            }

            $want = $r['at'] >= $occ[0] && $r['at'] < $occ[1];

            if ($d === null || $d['occupied_now'] !== $want || ($want && $d['level'] != 0)) {
                $defects[] = "at {$r['at']} ms the field reads ".json_encode($d['occupied_now'] ?? null).' where the visit has it '.($want ? 'occupied' : 'vacant');
            }

            if (! $walking && $ends === null && $r['at'] > $at) {
                $ends = $r;
            }
        }

        if ($ends === null || $ends['trigger'] !== 'walk end' || ! $this->drawsCharacter($ends['frame'], self::IMPL_2)
            || ($this->deskIn($ends['frame'], self::IMPL_2)['held']['animation_id'] ?? null) !== 'A6') {
            $defects[] = 'no paint-only refresh at the visit\'s end seats the sleeper';
        }

        return $defects;
    }

    public function test_green_the_visit(): void
    {
        $this->assertSame([], $this->visitDefects());
    }

    // ── GREEN — the busy visit ──────────────────────────────────────────────────────────────

    /** @return list<string> */
    private function busyDefects(?string $dir = null): array
    {
        $defects = [];
        $busy = $this->breakRun('busy-visit', $dir);
        $first = $this->anyTrip($busy, self::IMPL_1);
        $line = $this->section12()['line'];

        if ($first === null) {
            return ['busy-visit draws no visit for its working seat'];
        }

        $kinds = [];
        $seen = false;
        $back = null;

        foreach ($this->drawn($busy) as $r) {
            if ($this->trips($r['frame'], self::IMPL_1) === []) {
                $back ??= $seen ? $r : null;
            }

            foreach ($this->trips($r['frame'], self::IMPL_1) as $v) {
                $seen = true;
                $kinds[] = $v['leg_kind'];

                if (($v['thought']['text'] ?? null) !== $line || ($v['return_thought']['text'] ?? null) !== $this->returnLineAt(self::IMPL_1, $v['start_s'])) {
                    $defects[] = "at {$r['at']} ms busy-visit's walker does not carry the line, or its break's return line";
                }

                $desk = $this->deskIn($r['frame'], self::IMPL_1);
                $model = $r['frame']['desks']['desks'][self::IMPL_1];

                if ($model['render_state']['value'] !== 'working' || $model['monitor']['lit'] === 'off' || $this->drawsCharacter($r['frame'], self::IMPL_1)) {
                    $defects[] = "at {$r['at']} ms busy-visit's desk does not draw its working facts, its chair empty";
                }

                // card#12994: a bubble shows only while its agent is at the desk.
                if ($desk['bubble'] !== null) {
                    $defects[] = "at {$r['at']} ms busy-visit's desk draws its task bubble while its walker is away";
                }
            }
        }

        if ($back === null || ($this->deskIn($back['frame'], self::IMPL_1)['bubble']['text'] ?? null) === null
            || ($this->deskIn($back['frame'], self::IMPL_1)['bubble']['trail'] ?? []) === []) {
            $defects[] = 'busy-visit\'s task bubble, with its trail, is not back when its walker sits down again';
        }

        if (array_values(array_unique($kinds)) !== ['restroom']) {
            $defects[] = 'busy-visit\'s working → working delta cut the visit';
        }

        return $defects;
    }

    public function test_green_the_busy_visit(): void
    {
        $this->assertSame([], $this->busyDefects());
    }

    // ── GREEN — a break that begins on the way in ────────────────────────────────────────────

    /**
     * card#12993 (§ 6.6 item 4's *When*): a walker on an elevator walk at its break's second takes no trip for that break —
     * seat-arrives-in-its-break's A1 is in flight when its break begins, so no visit is drawn, and the seat is at its desk
     * once its walk has ended. (The intern's half, a break that began before the intern arrived, is AT-D3-31's.)
     *
     * @return list<string>
     */
    private function arrivalDefects(): array
    {
        $defects = [];
        $walked = false;
        $last = null;

        foreach ($this->drawn($this->breakRun('seat-arrives-in-its-break')) as $r) {
            $walked = $walked || $this->effectsOf($r['frame'], 'A1') !== [];
            $last = $r['frame'];

            if ($this->trips($r['frame'], self::IMPL_2) !== []) {
                $defects[] = "[seat-arrives-in-its-break] a visit at {$r['at']} ms for a break that began while aimla-impl-2 walked in";

                break;
            }
        }

        $walked || $defects[] = '[seat-arrives-in-its-break] no A1 was drawn — the run is not the scenario it says';
        $last === null || $this->drawsCharacter($last, self::IMPL_2) || $defects[] = '[seat-arrives-in-its-break] aimla-impl-2 is not at its desk at the end';

        return $defects;
    }

    public function test_green_a_walker_arriving_at_its_break_takes_no_trip(): void
    {
        $this->assertSame([], $this->arrivalDefects());
    }

    // ── GREEN — no door, no route ──────────────────────────────────────────

    /** @return list<string> */
    private function doorDefects(): array
    {
        $defects = [];
        $none = $this->breakRun('no-door');

        if (array_filter($none['final']['event_log'], static fn ($l) => str_contains($l, 'restroom')) !== []) {
            $defects[] = 'no-door wrote a restroom line';
        }

        if ($this->held($none, self::IMPL_2, 'A26') === []) {
            $defects[] = 'no-door did not keep idle-visit\'s A26 row';
        }

        foreach ($this->drawn($none) as $r) {
            if ($this->trips($r['frame']) !== [] || $this->door($r['frame']) !== null) {
                $defects[] = "no-door draws a door or walks to one at {$r['at']} ms";

                break;
            }
        }

        $route = $this->breakRun('restroom-no-route');
        $lines = array_values(array_filter($route['final']['event_log'], static fn ($l) => str_contains($l, 'restroom door')));

        if (count($lines) !== 1 || ! str_ends_with($lines[0], self::IMPL_2.': '.self::LINE)) {
            $defects[] = 'restroom-no-route did not write its one line: '.json_encode($lines);
        }

        foreach ($this->drawn($route) as $r) {
            if ($this->trips($r['frame']) !== []) {
                $defects[] = "restroom-no-route walks at {$r['at']} ms";

                break;
            }
        }

        return $defects;
    }

    public function test_green_no_door_no_route(): void
    {
        $this->assertSame([], $this->doorDefects());
    }

    // ── GREEN — one at a time; the recall ──────────────────────────────────────────────────

    /** two-at-the-door: at no instant are two characters inside, read off every pair of visits a frame draws. */
    public function test_green_never_two_inside_at_once(): void
    {
        $pairs = 0;

        foreach ($this->drawn($this->breakRun('two-at-the-door')) as $r) {
            $inside = [];

            foreach ($this->trips($r['frame']) as $v) {
                $leg = $this->legsOf($v)['inside'];
                $from = $leg['start'] * self::FRAME - $v['elapsed_ms'];
                $inside[] = [$from, $from + $leg['frames'] * self::FRAME, $v['walker_key']];
            }

            foreach ($inside as $i => $a) {
                foreach (array_slice($inside, $i + 1) as $b) {
                    $pairs++;
                    $this->assertFalse($a[0] < $b[1] && $b[0] < $a[1], "at {$r['at']} ms {$a[2]} and {$b[2]} are inside together");
                }
            }
        }

        $this->assertGreaterThan(0, $pairs, 'no frame draws two visits — the run\'s premise is broken');
    }

    /**
     * recall-inside: the seat goes `blocked` while its character is inside. The character walks home before its dwell would
     * have ended and is drawn at its desk, and the sign, occupied until the recall, reads free from its leaving on.
     */
    public function test_green_a_recalled_character_leaves_and_the_sign_reads_free(): void
    {
        $drawn = $this->drawn($this->breakRun('recall-inside'));
        $dwellEnds = null;
        $occupied = false;
        $home = null;

        foreach ($drawn as $r) {
            $visit = $this->trips($r['frame'], self::IMPL_2)[0] ?? null;

            if ($r['frame']['desks']['desks'][self::IMPL_2]['render_state']['value'] !== 'blocked') {
                $occupied = $occupied || $this->door($r['frame'])['occupied_now'];
                $dwellEnds = $visit === null ? $dwellEnds : $this->startedAt($visit, $r['at']) + ($visit['occupied']['start'] + $visit['occupied']['frames']) * self::FRAME;
            } elseif ($visit !== null && $visit['leg_kind'] !== 'restroom') {
                $home ??= $r['at'];
            }

            if ($home !== null) {
                $this->assertFalse($this->door($r['frame'])['occupied_now'], "at {$r['at']} ms the sign reads occupied after the character left");
            }
        }

        $this->assertTrue($occupied, 'the sign never read occupied before the recall — the run\'s premise is broken');
        $this->assertNotNull($home, 'the recalled character is never drawn walking home');
        $this->assertLessThan($dwellEnds, $home, 'the recalled character stays its whole dwell inside');
        $this->assertSame([], $this->trips(end($drawn)['frame'], self::IMPL_2), 'the recalled character is still away at the run\'s end');
        $this->assertTrue($this->drawsCharacter(end($drawn)['frame'], self::IMPL_2), 'the recalled character is not at its desk at the run\'s end');
    }

    // ── GREEN — reduced motion ───────────────────────────────────────────────────────────────

    public function test_green_reduced_motion(): void
    {
        foreach ($this->floorRuns(['idle-visit', 'busy-visit', 'intern-visit', 'two-at-the-door', 'recall-inside'], null, ['reduce' => true]) as $run => $r) {
            $rows = array_values(array_filter($r['animation_log'], static fn ($x) => $x['animation_id'] === 'A26'));

            $this->assertNotSame([], $rows, "[{$run}] reduced motion wrote no A26 row");

            foreach ($rows as $row) {
                $this->assertFalse($row['motion'], "[{$run}] an A26 row under reduce has motion");
            }

            foreach ($this->drawn($r) as $x) {
                $this->assertSame([], $this->trips($x['frame']), "[{$run}] a visit under reduce");
                $d = $this->door($x['frame']);
                $this->assertNotNull($d, "[{$run}] the door is not read under reduce");
                $this->assertSame([[], false, 0], [$d['leaf'], $d['occupied_now'], $d['level']], "[{$run}] the door moves or reads occupied under reduce");
                $this->assertContains('restroom-door', array_column($x['frame']['scene']['scenery'], 'kind'), "[{$run}] the door's tile is not drawn under reduce");
            }
        }
    }

    // ── RED ───────────────────────────────────────────────

    /** RED — the bubble over the empty chair (card#12994): the away desk drawn keeping its task bubble. */
    public function test_red_the_bubble_over_the_empty_chair(): void
    {
        $dir = $this->mutatedModules([self::IN_FLIGHT, "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', act: null, bubble: null, held: null });",
            "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', act: null, held: null });"]);

        $this->assertNotSame([], array_filter($this->busyDefects($dir), static fn ($d) => str_contains($d, 'draws its task bubble while its walker is away')),
            'a desk drawing its task bubble over its empty chair and the busy guard saw nothing');
    }
}
