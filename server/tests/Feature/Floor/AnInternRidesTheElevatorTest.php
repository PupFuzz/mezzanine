<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-31 — an intern arrives by the elevator, works or rests at its laptop, and leaves by it (`docs/design/FLOOR.md
 * § 11`, card#12450, card#12451): § 6.2's *Interns ride the elevator too* block, items 13–19, and § 8's *Working and idle
 * interns*, over `fx-intern-walk`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A WALK IS PRESENTATION, NEVER STATE. The rows are the animation log's and are asserted there; an intern's walk and its
 * laptop's fade are asserted on the scene each render (and each paint-only refresh) drew — `frame.scene.effects`,
 * `frame.scene.doors`, `frame.scene.slot_feet` and the desk's stool elements — the model the painter draws. The painter's
 * own half (the cab clip, the chibi image, the fade on the node) is the browser's, recorded as frame strips on the card.
 *
 * ⛔ WHAT THESE TESTS HOLD is what a person at the floor would report: an intern that vanishes, blinks, jumps, sits at the
 * wrong stool, is drawn twice, wears another intern's body or types when it rests. The waits, the fades and the order at the
 * call plate are read by eye.
 *
 * ⛔ EVERY NUMBER IS RE-DERIVED: a walk's ends are read off the scene that drew it (the slot's foot, the elevator's seam and
 * foot), and the door's frames and the laptop fade out of § 12's own rows.
 */
class AnInternRidesTheElevatorTest extends TestCase
{
    use ReadsTheDrawnScenes;
    use ChecksTheCommittedPast;
    use ChecksTheElevatorQueue;
    use DrivesTheFloorScreen;

    private const IMPL_1 = 'aimla-impl-1';

    private const IMPL_2 = 'aimla-impl-2';

    private const PM = 'aimla-pm';

    private const LAYOUT = '../floor/desk-layout.js';

    // ── § 12's rows ──────────────────────────────────────────────────────────────────────────

    /** @return array{open: int, step: int, close: int} */
    private function door(): array
    {
        $this->assertSame(1, preg_match('/^\| \*\*Elevator leaves: opening \/ step \/ closing\*\* \| \*\*(\d+) \/ (\d+) \/ (\d+) frames\*\* \|/m', $this->floorMd(), $m));

        return ['open' => (int) $m[1], 'step' => (int) $m[2], 'close' => (int) $m[3]];
    }

    private function laptopFade(): int
    {
        $this->assertSame(1, preg_match('/^\| \*\*Laptop fade\*\* \| \*\*(\d+)\*\* loop frames \|/m', $this->floorMd(), $m),
            '§ 12 carries no *Laptop fade* row in the form this test reads');

        return (int) $m[1];
    }

    /** card#13033: how far in front of its row's foot line a couch's front edge stands (`desk-layout.js`'s `COUCH_FOOTPRINT`). */
    private function couchFront(): int
    {
        $this->assertSame(1, preg_match('/^export const COUCH_FOOTPRINT = Object\.freeze\(\{ depth: \d+, front: (\d+), arm: \d+ \}\);$/m',
            (string) file_get_contents($this->moduleDir().'/'.self::LAYOUT), $m), 'desk-layout.js declares no COUCH_FOOTPRINT in the form this test reads');

        return (int) $m[1];
    }

    /** The way `IMPL_1`'s desk declares its interns' seats face in a frame's scene (`seat_facing`, plan-13033 § 15.7). */
    private function seatFacing(array $frame): array
    {
        $desks = array_values(array_filter($frame['scene']['desks'], static fn (array $d): bool => $d['key'] === self::IMPL_1));
        $this->assertCount(1, $desks, 'the frame draws no desk for '.self::IMPL_1);

        return $desks[0]['seat_facing'];
    }

    /**
     * card#13033: whether the point next to a stool's foot on a walk's polyline is straight in front of the foot — along
     * the way its seat faces (`$facing`) — past its couch's front edge: the step on or off the couch from the front.
     *
     * @param  array{x: float|int, y: float|int}  $foot
     * @param  array{x: float|int, y: float|int}  $next
     * @param  array{x: int, y: int}  $facing
     */
    private function offTheFront(array $foot, array $next, array $facing): bool
    {
        $along = ($next['x'] - $foot['x']) * $facing['x'] + ($next['y'] - $foot['y']) * $facing['y'];
        $across = ($next['x'] - $foot['x']) * $facing['y'] - ($next['y'] - $foot['y']) * $facing['x'];

        return abs($across) < 1e-6 && $along >= $this->couchFront();
    }

    /** card#13033: a walk's polyline steps between its stool's foot and the point next to it only off its seat's front. */
    private function assertFrontStep(array $foot, array $next, array $facing, string $how): void
    {
        $this->assertTrue($this->offTheFront($foot, $next, $facing),
            "the intern {$how} its seat by ".json_encode($next).' — not straight off the front of its couch from its foot '.json_encode($foot).' along '.json_encode($facing));
    }

    private function walkSpeed(): int
    {
        $this->assertSame(1, preg_match('/^\| \*\*Walk speed\*\* \| \*\*(\d+) px per frame\*\* \|/m', $this->floorMd(), $m));

        return (int) $m[1];
    }

    // ── what a run drew ──────────────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> the edge rows one seat wrote, of the given ids */
    private function rows(array $result, string $key, array $ids): array
    {
        return array_values(array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'edge'
            && in_array($r['animation_id'], $ids, true) && $r['seat_id'] === $key));
    }

    /** @return list<array<string, mixed>> the held rows of one id for one seat */
    private function heldRows(array $result, string $key, string $id): array
    {
        return array_values(array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'held'
            && $r['animation_id'] === $id && $r['seat_id'] === $key));
    }

    /** @return list<array<string, mixed>> the intern walks (A10 effects with a key) a frame draws, with frames */
    private function internWalks(array $frame, ?string $internKey = null): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === 'A10'
            && isset($e['intern_key']) && ($e['frames'] ?? 0) > 0 && ($internKey === null || $e['intern_key'] === $internKey)));
    }

    /** @return list<array<string, mixed>> the laptop fades (A24 effects with frames) a frame draws */
    private function fades(array $frame): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === 'A24'
            && ($e['frames'] ?? 0) > 0));
    }

    /** Each distinct intern walk a run drew, at the frame that first drew it: `[frame, effect]`. */
    private function firstWalks(array $result): array
    {
        $out = [];

        foreach ($this->drawn($result) as $r) {
            foreach ($this->internWalks($r['frame']) as $w) {
                $id = "{$w['intern_key']} {$w['cause']} {$w['leg_kind']}";

                if (! isset($out[$id])) {
                    $out[$id] = [$r['frame'], $w, $r['at']];
                }
            }
        }

        return array_values($out);
    }

    private function firstWalk(array $result, string $legKind): array
    {
        foreach ($this->firstWalks($result) as $hit) {
            if ($hit[1]['leg_kind'] === $legKind) {
                return $hit;
            }
        }

        $this->fail("the run drew no `{$legKind}` intern walk");
    }

    /**
     * `paintedWalk()`'s paints. The render that starts the walk paints at its own instant (`doors_at` the walk's start, 0
     * on the page's clock); a later paint carries spans read 100 ms before it, as a render's are read before its scene
     * is built. `frame_ms`, the last frame's time, trails the live timeline as it does at the end of a task.
     */
    private const WALK_PAINTS = [
        ['timeline_ms' => 1000, 'frame_ms' => 990, 'clock_ms' => 0, 'elapsed_ms' => 0, 'doors_at' => 0],
        ['timeline_ms' => 4000, 'frame_ms' => 3990, 'clock_ms' => 3000, 'elapsed_ms' => 3000, 'doors_at' => 2900],
    ];

    /**
     * card#12457: every pinned node of each paint started no later than that paint's frame (`frame_ms`, which no later
     * frame precedes) — an animation started after the frame it is drawn in is in its before phase there, and a node
     * drawn only by its animation is not drawn for that frame. Every paint must draw and pin all three parts.
     */
    private function aheadOfTheFrameDefects(array $paints): array
    {
        $defects = [];
        foreach ($paints as $i => $p) {
            foreach (['glide' => [$p['glide']], 'laptop' => [$p['laptop']], 'leaf' => $p['leaves']] as $part => $nodes) {
                foreach ($nodes === [] ? [null] : $nodes as $n) {
                    if (($n['start'] ?? null) === null) {
                        $defects[] = "paint {$i}: no {$part} is drawn and pinned";
                    } elseif ($n['start'] > self::WALK_PAINTS[$i]['frame_ms']) {
                        $defects[] = "paint {$i}: a {$part} starts at {$n['start']} on the timeline, after the frame it is drawn in at ".self::WALK_PAINTS[$i]['frame_ms'];
                    }
                }
            }
        }

        return $defects;
    }

    /**
     * The arrival's walker painted at its first frame and again at a repaint further on (`intern-paint-probe.mjs`):
     * the instant the painter pinned the walker's glide and the laptop over it to, per paint (`pinned` — card#12457:
     * `pin()` starts each animation at the frame's time and carries the rest of the instant in its delay, so a node's
     * `start` is the frame's and `pinned` is the instant its authored delay is counted from).
     */
    private function paintedWalk(): array
    {
        [$frame, $walk] = $this->firstWalk($this->floorRun('arrive'), 'arrive');
        unset($walk['elapsed_frames'], $walk['elapsed_ms'], $walk['started_at']);
        return $this->probe(['effect' => $walk, 'paints' => self::WALK_PAINTS, 'doors' => $frame['scene']['doors']],
            dirname($this->moduleDir()), __DIR__.'/intern-paint-probe.mjs');
    }

    /**
     * What is wrong with the painter's hold on departed interns' frames, over three interns walked out in turn by one
     * painter (`intern-paint-probe.mjs`'s `departures`): each one's frames made on its walk's first paint and held through
     * the walk, and dropped once it has left the floor — so its walk painted afresh makes every one of them again.
     */
    private function departedFrameDefects(): array
    {
        [, $walk] = $this->firstWalk($this->floorRun('leave-working'), 'leave');
        $departed = $this->probe(['effect' => $walk, 'paints' => self::WALK_PAINTS, 'departures' => 3],
            dirname($this->moduleDir()), __DIR__.'/intern-paint-probe.mjs');
        $defects = count($departed) === 3 ? [] : ['the probe walked '.count($departed).' interns out, not 3'];
        foreach ($departed as $i => $d) {
            [$first, $second] = $d['walking'];
            if ($first === 0) {
                $defects[] = "departure {$i} asked the tree for no frame — nothing is read";
            }
            if ($second !== 0) {
                $defects[] = "departure {$i} asked the tree for {$second} frame(s) again on a repaint of its walk";
            }
            if ($d['again'] !== $first) {
                $defects[] = "departure {$i} left the floor and the painter still held ".($first - $d['again'])." of its {$first} drawing(s)";
            }
        }

        return $defects;
    }

    /** @return list<array<string, mixed>> the stool elements a frame's desk draws */
    private function stools(array $frame, string $key): array
    {
        foreach ($frame['scene']['desks'] as $desk) {
            if ($desk['key'] === $key) {
                return array_values(array_filter($desk['elements'], static fn (array $e): bool => $e['kind'] === 'stool'));
            }
        }

        $this->fail("the scene draws no desk {$key}");
    }

    private function deskModel(array $frame, string $key): array
    {
        return $frame['desks']['desks'][$key];
    }

    private function lastFrame(array $result): array
    {
        $drawn = $this->drawn($result);

        return $drawn[count($drawn) - 1]['frame'];
    }

    private function threshold(array $frame): array
    {
        $e = $frame['scene']['band']['elevator'];

        return ['x' => $e['seam'], 'y' => $e['y'] + $e['h']];
    }

    private function kinds(array $walk): array
    {
        return array_column($walk['legs'], 'kind');
    }

    /** Every leg starts where the one before it ends. */
    private function assertContiguous(array $walk, string $what): void
    {
        $at = 0;

        foreach ($walk['legs'] as $i => $leg) {
            $this->assertSame($at, $leg['start'], "{$what}: leg {$i} does not start where the one before it ends");
            $at = $leg['start'] + $leg['frames'];
        }
    }

    // ── GREEN — the painted walk ─────────────────────────────────────────────────────────────

    /** An intern's key is minted per dispatch, so the frames of one that has walked out are held by nothing. */
    public function test_green_a_departed_interns_frames_are_dropped(): void
    {
        $this->assertSame([], $this->departedFrameDefects());
    }

    public function test_green_no_pinned_node_starts_after_its_frame(): void
    {
        $this->assertSame([], $this->aheadOfTheFrameDefects($this->paintedWalk()));
    }

    // ── GREEN — the arrival ──────────────────────────────────────────────────────────────────

    public function test_green_an_arrival_is_cab_stand_walk_seat_from_the_threshold_to_its_slot(): void
    {
        $d = $this->door();
        $run = $this->floorRun('arrive');
        [$frame, $walk] = $this->firstWalk($run, 'arrive');

        $this->assertSame(['cab', 'stand', 'walk', 'seat'], $this->kinds($walk));
        $this->assertContiguous($walk, 'arrive');
        $this->assertSame([$d['open'], $d['step']], [$walk['legs'][0]['frames'], $walk['legs'][1]['frames']]);

        $points = $walk['legs'][2]['points'];
        $foot = $frame['scene']['slot_feet'][self::IMPL_1][$walk['slot']];
        $this->assertEquals($this->threshold($frame), $points[0], 'the walk does not start at the threshold');
        $this->assertEquals($foot, end($points), 'the walk does not end at its slot\'s foot read off the scene');
        $this->assertFrontStep($foot, $points[count($points) - 2], $this->seatFacing($frame), 'reaches');
        // card#13033: a back-row seat (`capped-gain`'s eighth intern, at the last slot) is reached the same way, from the
        // aisle in front of its couch.
        [$capFrame, $back] = $this->firstWalk($this->floorRun('capped-gain'), 'arrive');
        $backPoints = $back['legs'][2]['points'];
        $feet = $capFrame['scene']['slot_feet'][self::IMPL_1];
        $this->assertLessThan($feet[0]['y'], $feet[$back['slot']]['y'], 'capped-gain\'s arrival is not to a back-row slot');
        $this->assertEquals($feet[$back['slot']], end($backPoints), 'the back-row walk does not end at its slot\'s foot');
        $this->assertFrontStep(end($backPoints), $backPoints[count($backPoints) - 2], $this->seatFacing($capFrame), 'reaches');
        $length = 0.0;
        for ($i = 1; $i < count($points); $i++) {
            $length += hypot($points[$i]['x'] - $points[$i - 1]['x'], $points[$i]['y'] - $points[$i - 1]['y']);
        }
        $this->assertSame(max(1, (int) ceil($length / $this->walkSpeed())), $walk['legs'][2]['frames'], 'the walk is not ⌈length ÷ speed⌉ frames');
        $this->assertSame(['w' => 35, 'h' => 56], $walk['size'], 'the walker is not the intern at its drawn size');

        $seat = $walk['legs'][3];
        $this->assertSame([$this->laptopFade(), 0, 1], [$seat['frames'], $seat['laptop_from'], $seat['laptop_to']],
            'the seat leg is not § 12\'s Laptop fade, rising from 0 to 1');

        // The stool is drawn empty while the arrival is in flight, and seated from the paint-only refresh at its end.
        $call = explode('~', $walk['intern_key'])[1];
        foreach ($this->drawn($run) as $r) {
            $inFlight = $this->internWalks($r['frame'], $walk['intern_key']) !== [];
            $seated = in_array($call, array_column($this->stools($r['frame'], self::IMPL_1), 'call_id'), true);

            if ($r['at'] >= 1000 && $inFlight) {
                $this->assertFalse($seated, "at {$r['at']} ms the stool is drawn while its intern walks");
            }
        }
        $refresh = array_values(array_filter($this->drawn($run), static fn ($r) => $r['trigger'] === 'walk end'));
        $this->assertNotSame([], $refresh, 'no paint-only refresh ended the arrival');
        $this->assertContains($call, array_column($this->stools($refresh[count($refresh) - 1]['frame'], self::IMPL_1), 'call_id'),
            'the intern is not seated at the arrival\'s end');

        [, $idle] = $this->firstWalk($this->floorRun('arrive-idle'), 'arrive');
        $this->assertSame(['cab', 'stand', 'walk'], $this->kinds($idle), 'an idle arrival has a seat leg');
        $this->assertSame(['idle'], array_column($this->stools($this->lastFrame($this->floorRun('arrive-idle')), self::IMPL_1), 'activity'),
            'the idle intern does not sit with no laptop');
    }

    // ── GREEN — the walker's body (card#13258) ───────────────────────────────────────────────

    /**
     * Each intern walks in its OWN delivered `subagents[].species` — the arrival in the gained element's, the departure in
     * the departed element's, which the frame's desk no longer holds — never its seat's body. The fixture delivers each
     * intern a species apart from its seat's, which the first assertion holds, so a walk in the seat's body is seen.
     */
    public function test_green_an_intern_walks_in_its_own_delivered_body(): void
    {
        foreach ($this->bodyDefects() as $what => $defect) {
            $this->assertNull($defect, $what);
        }
    }

    /** @return array<string, string|null> the arrival's and the departure's defect, `null` where it walks in its body */
    private function bodyDefects(): array
    {
        $defects = [];

        foreach (['arrive' => 'arrive', 'leave-working' => 'leave'] as $run => $kind) {
            [, $walk] = $this->firstWalk($this->floorRun($run), $kind);
            $call = explode('~', $walk['intern_key'])[1];
            $owed = array_values(array_unique($this->deliveredSpecies($this->fixture($run), $call)));
            $seat = array_values(array_unique($this->seatSpecies($this->fixture($run), self::IMPL_1)));

            $this->assertCount(1, $owed, "[{$run}] the fixture delivers the intern {$call} no one species: ".json_encode($owed));
            $this->assertNotContains($owed[0], $seat, "[{$run}] the fixture delivers the intern its seat's body — a walk in the seat's body would read clean");
            $defects[$run] = ($walk['species'] ?? null) === $owed[0] ? null
                : "[{$run}] the {$kind} walks in ".json_encode($walk['species'] ?? null).", not its delivered {$owed[0]}";
        }

        return $defects;
    }

    /** @return list<string|null> every `species` the run's seat objects deliver for the intern `$call` */
    private function deliveredSpecies(array $node, string $call): array
    {
        $found = [];

        foreach ($node as $k => $v) {
            if ($k === 'subagents' && is_array($v)) {
                foreach ($v as $e) {
                    if (($e['call_id'] ?? null) === $call) {
                        $found[] = $e['species'] ?? null;
                    }
                }
            } elseif (is_array($v)) {
                array_push($found, ...$this->deliveredSpecies($v, $call));
            }
        }

        return $found;
    }

    /** @return list<string> every `character.species` the run delivers for the seat `$seatId` */
    private function seatSpecies(array $node, string $seatId): array
    {
        $found = ($node['seat_id'] ?? null) === $seatId && is_string($node['character']['species'] ?? null) ? [$node['character']['species']] : [];

        foreach ($node as $v) {
            if (is_array($v)) {
                array_push($found, ...$this->seatSpecies($v, $seatId));
            }
        }

        return $found;
    }

    // ── GREEN — the turn-round (item 16) ─────────────────────────────────────────────────────

    /**
     * card#12744: item 16's turn-round in the cab starts where the arrival it replaces stood — two-stop-mid-step's intern 2
     * is lost while it steps from its spot to the threshold, and stop-in-cab's while it stands — so no intern jumps
     * between the render before the loss and the render that applies it.
     */
    public function test_green_an_intern_turns_round_in_the_cab_from_where_it_stands(): void
    {
        $compared = 0;

        foreach (['stop-in-cab', 'two-stop-mid-step'] as $run) {
            [$jumps, $n] = $this->continuityDefects($this->drawn($this->floorRun($run)), true);
            $this->assertSame([], $jumps, "[{$run}]");
            $compared += $n;
        }

        $this->assertGreaterThan(0, $compared, 'no intern walk was drawn on two renders — the runs\' premise is broken');
    }

    // ── GREEN — several at once (item 14); reduced motion ────────────────────────────────────

    /** two-interns: the interns leaving together wait apart, clear of the doors, and stand apart in the cab. */
    public function test_green_interns_leaving_together_keep_their_places(): void
    {
        [$defects, $pairs] = $this->elevatorDefects($this->drawn($this->floorRun('two-interns')));

        $this->assertSame([], $defects);
        $this->assertGreaterThan(0, min($pairs['waiting'], $pairs['riding']), 'no two interns waited, or rode, together — the run\'s premise is broken');
    }

    public function test_green_reduced_motion(): void
    {
        $result = $this->floorRun('two-interns', null, ['reduce' => true]);
        $rows = $this->rows($result, self::IMPL_1, ['A10']);

        $this->assertNotSame([], $rows, 'the reduced replay wrote no A10 row');
        $this->assertSame([false], array_values(array_unique(array_column($rows, 'motion'))), 'an A10 row under reduce has motion');

        foreach ($this->drawn($result) as $r) {
            $this->assertSame([], [...$this->internWalks($r['frame']), ...$r['frame']['scene']['doors']], "at {$r['at']} ms the reduced replay draws an intern walking or the leaves opening");
        }
    }

    // ── GREEN — the slots (item 13) ──────────────────────────────────────────────────────────

    public function test_green_each_intern_keeps_its_slot(): void
    {
        $g = $this->floorRun('gain-during-arrival');
        [, $first, $firstAt] = $this->firstWalk($g, 'arrive');
        $second = array_values(array_filter($this->firstWalks($g), static fn ($h) => $h[1]['leg_kind'] === 'arrive' && $h[1]['intern_key'] !== $first['intern_key']));
        $this->assertCount(1, $second, 'the second intern did not walk in by its own walk');
        $this->assertSame(1, $second[0][1]['slot'], 'the second intern is not at slot 1');
        $this->assertNotSame([], $this->internWalks($second[0][0], $first['intern_key']), 'the first walk did not stay in flight on the second\'s render');
        $this->assertSame(0, $this->internWalks($second[0][0], $first['intern_key'])[0]['slot']);

        // middle-leaves: on the render that applies the slot-1 departure, the survivors stay at slots 0 and 2.
        $m = $this->floorRun('middle-leaves');
        [$departed] = $this->firstWalk($m, 'leave');
        $kept = array_column($this->stools($departed, self::IMPL_1), 'index');
        sort($kept);
        $this->assertSame([0, 2], $kept, 'the survivors did not keep slots 0 and 2');
        $this->assertSame(3, $this->deskModel($departed, self::IMPL_1)['side_table']['seats'], 'the side table is not seated for three');
        $final = array_column($this->stools($this->lastFrame($m), self::IMPL_1), 'index');
        sort($final);
        $this->assertSame([0, 1, 2], $final, 'the fourth intern did not take slot 1');

        // reload-holes: the snapshot rebuilds the map in `started_at` ascending order — the older survivor at slot 0.
        $reload = $this->floorRun('reload-holes');
        $stools = $this->deskModel($this->lastFrame($reload), self::IMPL_1)['side_table']['stools'];
        usort($stools, static fn ($a, $b) => strcmp($a['started_at'], $b['started_at']));
        $this->assertSame([0, 1], array_column($stools, 'slot'), 'the snapshot did not rebuild the slots oldest-first at 0 and 1');
        $this->assertSame([], $this->firstWalks($reload), 'the snapshot drew a walker');

        // The intern-type episode is the seat's, beside the desk's own: impl-1's A3 is never left by an intern render.
        $arrive = $this->floorRun('arrive');
        $a3 = $this->heldRows($arrive, self::IMPL_1, 'A3');
        $this->assertSame(['entered'], array_column($a3, 'phase'), 'an intern render left or re-entered the seat\'s own A3');
        $this->assertNotSame([], $this->heldRows($arrive, self::IMPL_1, 'A23'), 'no intern-type episode was entered');
    }

    // ── GREEN — the seat and its interns (item 17), the default and the snapshot (§ 8, item 18) ──

    public function test_green_the_seat_leaving_moves_no_intern_and_a_desk_move_cancels_the_walk(): void
    {
        $r = $this->floorRun('seat-leaves');
        foreach ($this->drawn($r) as $x) {
            $held = array_column($this->stools($x['frame'], self::IMPL_1), 'activity');
            sort($held);
            $this->assertSame(['idle', 'working'], $held, "at {$x['at']} ms the interns are not on their stools as held");
            $this->assertSame([], $this->internWalks($x['frame']), "at {$x['at']} ms an intern walks with its seat");
        }

        // reslot-interns: the render whose scene first draws `aimla-impl-2`'s desk somewhere else — `fx-collision`'s
        // displacement, applied when the discovered seat's fetch lands — cancels the arrival and seats the intern there.
        $re = $this->floorRun('reslot-interns');
        [, $arrival] = $this->firstWalk($re, 'arrive');
        $boxOf = fn (array $frame): array => array_values(array_filter($frame['scene']['desks'], static fn ($d) => $d['key'] === self::IMPL_2))[0]['box'];
        $moved = null;
        $prev = null;
        foreach ($this->drawn($re) as $x) {
            if ($prev !== null && $boxOf($x['frame']) != $prev && $x['trigger'] === 'render') {
                $moved = $x['frame'];
                break;
            }
            $prev = $boxOf($x['frame']);
        }
        $this->assertNotNull($moved, 'no render moved `aimla-impl-2`\'s desk — the run is not the scenario it says');
        $this->assertSame([], $this->internWalks($moved, $arrival['intern_key']), 'the desk moved and the intern still walks');
        $this->assertContains(explode('~', $arrival['intern_key'])[1], array_column($this->stools($moved, self::IMPL_2), 'call_id'),
            'the cancelled intern is not drawn seated at the desk\'s new place');
    }

    /** The runs card#12993's rule is read over: a close at every point of an arrival, a seated leave, a pair, a hole, a close inside a restroom visit, a gain inside a break, and a resync under a leave. */
    private const NEVER_VANISHES = ['stop-in-cab', 'stop-at-door', 'stop-mid-walk', 'leave-working', 'two-interns', 'middle-leaves',
        'intern-stop-inside', 'intern-arrives-in-its-break', 'intern-leave-resync'];

    /**
     * card#12993 — every frame of a run that draws an intern once draws it on until the elevator has closed over it: at its
     * stool, by its own A10 walk or by a trip (§ 6.6, § 6.7), and gone only once a walk out — whose last leg is the cab —
     * has run its frames. A trip that began before the intern's arrival ended is a defect too: the arrival walks to a stool
     * that then draws empty while the intern is somewhere the floor never walked it. Each defect names the run, the intern
     * and the instant.
     *
     * @return list<string>
     */
    private function vanishDefects(array $runs): array
    {
        $defects = [];

        foreach ($runs as $run) {
            $seen = [];
            $gone = [];
            $arrived = [];

            foreach ($this->drawn($this->floorRun($run)) as $x) {
                $here = [];

                foreach ($x['frame']['scene']['desks'] as $desk) {
                    foreach ($desk['elements'] as $e) {
                        if ($e['kind'] === 'stool' && isset($e['call_id'])) {
                            $here["{$desk['key']}~{$e['call_id']}"] = true;
                        }
                    }
                }

                foreach ($this->internWalks($x['frame']) as $w) {
                    $here[$w['intern_key']] = true;

                    if ($w['leg_kind'] === 'arrive') {
                        $arrived[$w['intern_key']] = $w['started_at'] + $w['frames'] * $w['frame_interval_ms'];
                    } else {
                        $last = $w['legs'][count($w['legs']) - 1]['kind'];
                        $last === 'cab' || $defects[] = "[{$run}] {$w['intern_key']}'s walk out at {$x['at']} ms ends in a {$last} leg, not the cab";
                        $gone[$w['intern_key']] = $w['started_at'] + $w['frames'] * $w['frame_interval_ms'];
                    }
                }

                // A snack trip or a restroom visit draws the intern too (inside the restroom, behind its door) — but only one
                // that began once its arrival had ended: one begun before is a figure the floor never walked there.
                foreach ($x['frame']['scene']['effects'] ?? [] as $t) {
                    if (! in_array($t['animation_id'], ['A25', 'A26'], true) || ($t['frames'] ?? 0) <= 0 || ! str_contains($t['walker_key'] ?? '', '~')) {
                        continue;
                    }

                    $here[$t['walker_key']] = true;

                    if (isset($arrived[$t['walker_key']]) && $t['started_at'] + 1 < $arrived[$t['walker_key']]) {
                        $defects[] = "[{$run}] {$t['walker_key']}'s {$t['animation_id']} trip began at {$t['started_at']} ms, before its arrival ended at {$arrived[$t['walker_key']]} ms";
                    }
                }

                foreach (array_keys($seen) as $key) {
                    if (! isset($here[$key]) && ! (isset($gone[$key]) && $x['at'] >= $gone[$key] - 1)) {
                        $defects[] = "[{$run}] {$key} is drawn nowhere at {$x['at']} ms ({$x['trigger']}) with no walk out run to the cab";
                        unset($seen[$key]);
                    }
                }

                $seen = array_merge($seen, array_diff_key($here, $gone));
            }
        }

        return $defects;
    }

    public function test_green_an_intern_is_drawn_from_its_arrival_until_the_elevator_closes_over_it(): void
    {
        $this->assertSame([], $this->vanishDefects(self::NEVER_VANISHES));
    }

    public function test_green_an_old_reporter_types_and_a_snapshot_draws_every_intern_seated(): void
    {
        $old = $this->lastFrame($this->floorRun('old-reporter'));
        $this->assertSame(['working', 'working'], array_column($this->stools($old, self::IMPL_1), 'activity'));
        $this->assertContains('update_required', $this->deskModel($old, self::IMPL_1)['badges']);
        $this->assertSame('A23', $this->deskModel($old, self::IMPL_1)['interns_held']['animation_id'] ?? null, 'the old reporter\'s interns do not type');

        $snap = $this->floorRun('snapshot-seated');
        $acts = array_column($this->stools($this->lastFrame($snap), self::IMPL_1), 'activity');
        sort($acts);
        $this->assertSame(['idle', 'working', 'working'], $acts, 'the snapshot does not draw two laptops and one without');
        $this->assertSame([], $this->firstWalks($snap));
        foreach ($this->drawn($snap) as $x) {
            $this->assertSame([], $this->fades($x['frame']));
        }

        // The words beside the labels: the desk model's stools carry them, in the wire's order.
        $words = array_column($this->deskModel($this->lastFrame($snap), self::IMPL_1)['side_table']['stools'], 'activity');
        $this->assertSame(['idle', 'working', 'working'], $words, 'the list does not read idle, working, working, newest first');

        // The control: `aimla-pm`, with no interns, on every run.
        foreach (['arrive', 'two-interns', 'flip'] as $run) {
            $x = $this->floorRun($run);
            $this->assertSame([], $this->rows($x, self::PM, ['A10', 'A24']), "[{$run}] the control wrote an intern row");
            $this->assertSame([], $this->heldRows($x, self::PM, 'A23'), "[{$run}] the control entered intern-type");
        }
    }
}
